package tc.wo.limdh.offidia;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.math.BigInteger;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.RSAPublicKeySpec;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Sign in with ChatGPT: AI chat on the user's ChatGPT plan instead of an API key (src/js/ai-providers.js through
 * window.offidiaMobile.chatgpt in mobile/viewer.js). Only the Android app has it: OpenAI answers these tokens without CORS
 * headers, so a web page cannot read the responses.
 *
 * The flow is OpenAI's for open-source apps that run on the user's device (developers.openai.com/siwc/token-sharing-open-source):
 * a public client with PKCE, registered during the first sign-in, that returns to a listener on 127.0.0.1.
 * The tokens stay on this side: encrypted with an Android Keystore key, and added to the requests here. The web side only learns the email.
 */
@CapacitorPlugin(name = "OffidiaChatGpt")
public class OffidiaChatGpt extends Plugin {
    private static final String ISSUER = "https://auth.openai.com";
    private static final String AUTHORIZE = ISSUER + "/api/accounts/authorize";
    private static final String TOKEN = ISSUER + "/api/accounts/oauth/token";
    private static final String REVOKE = ISSUER + "/api/accounts/oauth/revoke";
    private static final String JWKS = ISSUER + "/.well-known/jwks.json";
    private static final String API = "https://api.openai.com/v1";
    private static final String FIRST_CLIENT = "dynamic_agent_client"; // registers this app for the account; the callback returns the client ID to keep
    private static final String SCOPE = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
    private static final int PORT = 1455;
    private static final int SIGN_IN_TIMEOUT = 10 * 60 * 1000;
    private static final String ALIAS = "offidia-chatgpt";
    private static final String STORE = "offidia_chatgpt";

    /** An error with a code the web side can tell apart */
    private static class Failure extends Exception {
        final String code;
        Failure(String code, String message) { super(message); this.code = code; }
    }

    private static class Reply {
        int status;
        JSONObject json = new JSONObject();
    }

    private final ExecutorService pool = Executors.newCachedThreadPool();
    private final Map<String, HttpURLConnection> open = new ConcurrentHashMap<>();
    private final Map<String, Boolean> aborted = new ConcurrentHashMap<>();
    private volatile ServerSocket listener;
    private final Object lifecycle = new Object();
    private boolean foreground = true;

    // ---- The saved account: { hostId, clientId, sub, email, access, refresh, idToken, expires } ----
    // Signing out drops the tokens and keeps the registration, so the next sign-in reuses it.

    private SharedPreferences vault() {
        return getContext().getSharedPreferences(STORE, Context.MODE_PRIVATE);
    }

    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey key = (SecretKey) store.getKey(ALIAS, null);
        if (key != null) return key;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }

    /** Empty when nothing is saved or it cannot be decrypted (a backup restored on another device has no key) */
    private synchronized JSONObject account() {
        try {
            String[] fields = vault().getString("account", "").split(":");
            if (fields.length != 2) return new JSONObject();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(fields[0], Base64.NO_WRAP)));
            return new JSONObject(new String(cipher.doFinal(Base64.decode(fields[1], Base64.NO_WRAP)), StandardCharsets.UTF_8));
        } catch (Exception exception) {
            return new JSONObject();
        }
    }

    private synchronized void save(JSONObject account) throws Failure {
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key());
            String text = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":"
                    + Base64.encodeToString(cipher.doFinal(account.toString().getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
            if (!vault().edit().putString("account", text).commit()) throw new IOException();
        } catch (Exception exception) {
            throw new Failure("storage", "The ChatGPT sign-in could not be saved on this device.");
        }
    }

    private synchronized void dropTokens() throws Failure {
        JSONObject account = account();
        for (String name : new String[] { "access", "refresh", "idToken", "expires" }) account.remove(name);
        save(account);
    }

    private JSObject describe() {
        JSONObject account = account();
        JSObject result = new JSObject();
        result.put("signedIn", !account.optString("refresh").isEmpty());
        result.put("email", account.optString("email"));
        return result;
    }

    // ---- HTTP ----

    private static byte[] readAll(InputStream stream) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        if (stream == null) return new byte[0];
        byte[] buffer = new byte[8192];
        for (int count; (count = stream.read(buffer)) >= 0;) out.write(buffer, 0, count);
        return out.toByteArray();
    }

    private static HttpURLConnection connect(String url) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(20000);
        connection.setReadTimeout(30000);
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        return connection;
    }

    private static Reply finish(HttpURLConnection connection) throws IOException {
        try {
            Reply reply = new Reply();
            reply.status = connection.getResponseCode();
            String text = new String(readAll(reply.status < 400 ? connection.getInputStream() : connection.getErrorStream()), StandardCharsets.UTF_8);
            try { reply.json = new JSONObject(text); } catch (JSONException notJson) { /* the status says enough */ }
            return reply;
        } finally {
            connection.disconnect();
        }
    }

    /** Form-encoded POST; the arguments are name, value, name, value … */
    private static Reply post(String url, String... fields) throws IOException {
        Uri.Builder form = new Uri.Builder();
        for (int i = 0; i < fields.length; i += 2) form.appendQueryParameter(fields[i], fields[i + 1]);
        HttpURLConnection connection = connect(url);
        connection.setRequestMethod("POST");
        connection.setDoOutput(true);
        connection.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
        String body = form.build().getEncodedQuery();
        try (OutputStream out = connection.getOutputStream()) {
            out.write((body == null ? "" : body).getBytes(StandardCharsets.UTF_8));
        }
        return finish(connection);
    }

    // ---- Tokens ----

    private static void putTokens(JSONObject account, JSONObject tokens) throws JSONException {
        account.put("access", tokens.getString("access_token"));
        if (!tokens.optString("refresh_token").isEmpty()) account.put("refresh", tokens.getString("refresh_token"));
        if (!tokens.optString("id_token").isEmpty()) account.put("idToken", tokens.getString("id_token"));
        account.put("expires", System.currentTimeMillis() + tokens.optLong("expires_in", 3600) * 1000);
    }

    /**
     * The access token, refreshed shortly before it expires. rejected: a token the API refused, so a stored copy of it is not used again.
     * One at a time: every refresh replaces the refresh token, and using the old one again ends the session.
     */
    private synchronized String accessToken(String rejected) throws Exception {
        JSONObject account = account();
        String access = account.optString("access"), refresh = account.optString("refresh");
        if (refresh.isEmpty()) throw new Failure("signed_out", "Not signed in to ChatGPT.");
        if (!access.isEmpty() && !access.equals(rejected) && System.currentTimeMillis() < account.optLong("expires") - 60000) return access;
        Reply reply = post(TOKEN, "grant_type", "refresh_token", "refresh_token", refresh, "client_id", account.optString("clientId"), "resource", API);
        if (reply.status == 200) {
            putTokens(account, reply.json);
            save(account);
            return account.getString("access");
        }
        if (reply.status == 400 || reply.status == 401) { // expired, revoked or already used: only a new sign-in helps
            dropTokens();
            throw new Failure("signed_out", "The ChatGPT sign-in has expired.");
        }
        throw new Failure("network", "The ChatGPT sign-in could not be refreshed (HTTP " + reply.status + ").");
    }

    private static byte[] unbase64(String text) {
        return Base64.decode(text, Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP);
    }

    /** Checks the ID token (signature, issuer, audience, expiry, nonce) and returns its claims */
    private static JSONObject verify(String token, String clientId, String nonce) throws Exception {
        String[] parts = token.split("\\.");
        if (parts.length != 3) throw new Failure("identity", "The ID token is malformed.");
        JSONObject header = new JSONObject(new String(unbase64(parts[0]), StandardCharsets.UTF_8));
        JSONArray keys = finish(connect(JWKS)).json.optJSONArray("keys");
        boolean valid = false;
        for (int i = 0; keys != null && "RS256".equals(header.optString("alg")) && i < keys.length(); i++) {
            JSONObject key = keys.getJSONObject(i);
            if (!"RSA".equals(key.optString("kty")) || !key.optString("kid").equals(header.optString("kid"))) continue;
            Signature signature = Signature.getInstance("SHA256withRSA");
            signature.initVerify(KeyFactory.getInstance("RSA").generatePublic(
                    new RSAPublicKeySpec(new BigInteger(1, unbase64(key.getString("n"))), new BigInteger(1, unbase64(key.getString("e"))))));
            signature.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
            valid = signature.verify(unbase64(parts[2]));
            break;
        }
        if (!valid) throw new Failure("identity", "The ID token signature could not be verified.");
        JSONObject claims = new JSONObject(new String(unbase64(parts[1]), StandardCharsets.UTF_8));
        JSONArray list = claims.optJSONArray("aud");
        boolean audience = clientId.equals(claims.optString("aud"));
        for (int i = 0; list != null && i < list.length(); i++) audience |= clientId.equals(list.optString(i));
        if (!ISSUER.equals(claims.optString("iss")) || !audience || !nonce.equals(claims.optString("nonce"))
                || claims.optLong("exp") * 1000 < System.currentTimeMillis() - 60000 || claims.optString("sub").isEmpty()) {
            throw new Failure("identity", "The ID token does not belong to this sign-in.");
        }
        return claims;
    }

    // ---- Sign-in ----

    private static String random(int bytes) {
        byte[] value = new byte[bytes];
        new SecureRandom().nextBytes(value);
        return Base64.encodeToString(value, Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP);
    }

    private static ServerSocket listen() throws IOException {
        InetAddress loopback = InetAddress.getByAddress(new byte[] { 127, 0, 0, 1 });
        ServerSocket socket;
        try {
            socket = new ServerSocket(PORT, 20, loopback);
        } catch (IOException taken) {
            socket = new ServerSocket(0, 20, loopback); // only the port of the redirect may differ
        }
        return socket;
    }

    private void stopListening() {
        ServerSocket socket = listener;
        listener = null;
        if (socket != null) try { socket.close(); } catch (IOException ignored) { /* already closed */ }
    }

    @PluginMethod
    public void status(PluginCall call) {
        pool.execute(() -> call.resolve(describe()));
    }

    /**
     * Opens OpenAI's sign-in page in the browser and resolves with { signedIn, email } once it has come back.
     * other: sign in with another account than the saved one. waiting: the text of the notification meanwhile.
     * done, back: the texts of the page shown at the end.
     */
    @PluginMethod
    public void signIn(PluginCall call) {
        stopListening(); // an earlier attempt that was left behind
        ServerSocket socket;
        try {
            socket = listener = listen(); // before returning, so that a cancel right after this finds it
        } catch (IOException exception) {
            call.reject(String.valueOf(exception.getMessage()), "network");
            return;
        }
        pool.execute(() -> {
            try {
                JSONObject saved = account();
                String savedClient = call.getBoolean("other", false) ? "" : saved.optString("clientId");
                String hostId = saved.optString("hostId");
                if (hostId.isEmpty()) hostId = "urn:uuid:" + UUID.randomUUID();
                String redirect = "http://127.0.0.1:" + socket.getLocalPort() + "/auth/callback";
                String verifier = random(48), state = random(24), nonce = random(24);
                String challenge = Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)),
                        Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP);
                Uri.Builder page = Uri.parse(AUTHORIZE).buildUpon()
                        .appendQueryParameter("client_id", savedClient.isEmpty() ? FIRST_CLIENT : savedClient)
                        .appendQueryParameter("ext_agent_host_id", hostId)
                        .appendQueryParameter("response_type", "code")
                        .appendQueryParameter("redirect_uri", redirect)
                        .appendQueryParameter("scope", SCOPE)
                        .appendQueryParameter("resource", API)
                        .appendQueryParameter("state", state)
                        .appendQueryParameter("nonce", nonce)
                        .appendQueryParameter("code_challenge", challenge)
                        .appendQueryParameter("code_challenge_method", "S256");
                if (savedClient.isEmpty()) page.appendQueryParameter("agent_name_hint", "Offidia");
                else if (!saved.optString("email").isEmpty()) page.appendQueryParameter("login_hint", saved.optString("email"));
                SignInService.start(getContext(), call.getString("waiting", ""));
                try {
                    getContext().startActivity(new Intent(Intent.ACTION_VIEW, page.build()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                } catch (ActivityNotFoundException none) {
                    throw new Failure("browser", "No browser could be opened.");
                }

                Uri callback = waitForCallback(socket, state, call.getString("done", ""), call.getString("back", ""));
                if (callback.getQueryParameter("error") != null) {
                    boolean denied = "access_denied".equals(callback.getQueryParameter("error"));
                    throw new Failure(denied ? "canceled" : "denied", String.valueOf(callback.getQueryParameter("error_description")));
                }
                String issued = callback.getQueryParameter("client_id");
                if (issued == null || issued.isEmpty()) issued = savedClient;
                if (issued.isEmpty() || (!savedClient.isEmpty() && !savedClient.equals(issued))) throw new Failure("identity", "The sign-in returned an unexpected client.");
                waitForForeground(socket);
                Reply reply = postOnReturn(TOKEN, "grant_type", "authorization_code", "code", String.valueOf(callback.getQueryParameter("code")), "redirect_uri", redirect,
                        "client_id", issued, "code_verifier", verifier, "resource", API);
                if (reply.status != 200) throw new Failure("denied", "HTTP " + reply.status + " " + reply.json.optString("error_description", reply.json.optString("error")));
                JSONObject claims = verify(reply.json.getString("id_token"), issued, nonce);
                String granted = " " + reply.json.optString("scope", SCOPE) + " ";
                if (!granted.contains(" chatgpt.tokens.use.direct ") || reply.json.optString("refresh_token").isEmpty()) {
                    throw new Failure("plan", "The ChatGPT plan was not shared with this app.");
                }
                if (!savedClient.isEmpty() && !saved.optString("sub").isEmpty() && !saved.optString("sub").equals(claims.getString("sub"))) {
                    throw new Failure("account", "This is another account than the saved one.");
                }
                JSONObject account = new JSONObject();
                account.put("hostId", hostId);
                account.put("clientId", issued);
                account.put("sub", claims.getString("sub"));
                account.put("email", claims.optString("email"));
                putTokens(account, reply.json);
                save(account);
                call.resolve(describe());
            } catch (Failure failure) {
                call.reject(failure.getMessage(), failure.code);
            } catch (Exception exception) {
                call.reject(String.valueOf(exception.getMessage()), "network");
            } finally {
                try { socket.close(); } catch (IOException ignored) { /* already closed */ }
                if (listener == socket || listener == null) { // not when a newer attempt has taken over
                    listener = null;
                    SignInService.stop(getContext());
                }
            }
        });
    }

    /**
     * The redirect arrives while the browser is in front, and Android 15 and later give an app in the background no network
     * (host names do not resolve). So the code is exchanged once the user is back in the app.
     */
    private void waitForForeground(ServerSocket attempt) throws Failure, InterruptedException {
        long until = System.currentTimeMillis() + SIGN_IN_TIMEOUT;
        synchronized (lifecycle) {
            while (!foreground) {
                if (System.currentTimeMillis() > until) throw new Failure("timeout", "The sign-in took too long.");
                if (attempt.isClosed()) throw new Failure("canceled", "The sign-in was canceled.");
                lifecycle.wait(1000);
            }
        }
    }

    /** post(), tried again for a few seconds while the network that Android gives back on return is not there yet */
    private static Reply postOnReturn(String url, String... fields) throws IOException, InterruptedException {
        for (int tries = 0; ; tries++) {
            try {
                return post(url, fields);
            } catch (UnknownHostException notYet) { // nothing was sent, so the one-time code is still good
                if (tries >= 5) throw notYet;
                Thread.sleep(500);
            }
        }
    }

    @Override
    protected void handleOnResume() {
        synchronized (lifecycle) { foreground = true; lifecycle.notifyAll(); }
    }

    @Override
    protected void handleOnPause() {
        synchronized (lifecycle) { foreground = false; }
    }

    @PluginMethod
    public void cancelSignIn(PluginCall call) {
        stopListening();
        call.resolve();
    }

    /** The redirect that carries this attempt's state. Anything else that reaches the port gets a 404 and is ignored. */
    private Uri waitForCallback(ServerSocket server, String state, String done, String back) throws Failure {
        long until = System.currentTimeMillis() + SIGN_IN_TIMEOUT;
        final Uri[] found = new Uri[1];
        while (true) {
            synchronized (found) { if (found[0] != null) return found[0]; }
            if (System.currentTimeMillis() > until) throw new Failure("timeout", "The sign-in took too long.");
            Socket client;
            try {
                server.setSoTimeout(1000);
                client = server.accept();
            } catch (java.net.SocketTimeoutException idle) {
                continue;
            } catch (IOException closed) {
                throw new Failure("canceled", "The sign-in was canceled.");
            }
            pool.execute(() -> { // browsers open spare connections that stay silent, so one connection must not hold up the next
                try (Socket socket = client) {
                    socket.setSoTimeout(10000);
                    Uri uri = requestUri(socket.getInputStream());
                    boolean ours = uri != null && "/auth/callback".equals(uri.getPath()) && state.equals(uri.getQueryParameter("state"))
                            && (uri.getQueryParameter("code") != null || uri.getQueryParameter("error") != null);
                    respond(socket.getOutputStream(), ours, done, back);
                    if (ours) synchronized (found) { if (found[0] == null) found[0] = uri; }
                } catch (IOException ignored) { /* the browser went away */ }
            });
        }
    }

    private static Uri requestUri(InputStream in) throws IOException {
        StringBuilder head = new StringBuilder();
        for (int value; head.length() < 16384 && (value = in.read()) >= 0;) {
            head.append((char) value);
            if (head.length() >= 4 && head.lastIndexOf("\r\n\r\n") == head.length() - 4) break;
        }
        String[] line = head.toString().split("\r\n", 2)[0].split(" ");
        return line.length == 3 && line[0].equals("GET") && line[1].startsWith("/") ? Uri.parse("http://127.0.0.1" + line[1]) : null;
    }

    private static void respond(OutputStream out, boolean ours, String done, String back) throws IOException {
        String body = !ours ? "" : "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><title>Offidia</title>"
                + "<style>body{font:17px/1.6 system-ui;text-align:center;padding:20vh 24px;color-scheme:light dark}"
                + "a{display:inline-block;margin-top:20px;padding:12px 24px;border-radius:10px;background:#2383e2;color:#fff;text-decoration:none}</style>"
                + "<p>" + escape(done) + "</p><a href='offidia://chatgpt'>" + escape(back) + "</a>"
                + "<script>history.replaceState(null,'','/');location.href='offidia://chatgpt'</script>"; // the address held the one-time code
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        out.write(("HTTP/1.1 " + (ours ? "200 OK" : "404 Not Found") + "\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: " + bytes.length
                + "\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        out.write(bytes);
        out.flush();
    }

    private static String escape(String text) {
        return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&#39;");
    }

    /** Ends the session at OpenAI and forgets the tokens. revoked is false when OpenAI could not be told. */
    @PluginMethod
    public void signOut(PluginCall call) {
        pool.execute(() -> {
            try {
                for (String id : open.keySet()) stop(id);
                boolean revoked = false;
                synchronized (this) {
                    JSONObject account = account();
                    if (account.optString("refresh").isEmpty()) revoked = true;
                    for (int tries = 0; tries < 2 && !revoked; tries++) {
                        try {
                            revoked = post(REVOKE, "token", account.optString("refresh"), "token_type_hint", "refresh_token", "client_id", account.optString("clientId")).status == 200;
                        } catch (IOException offline) { /* the tokens are dropped here all the same */ }
                    }
                    dropTokens();
                }
                JSObject result = describe();
                result.put("revoked", revoked);
                call.resolve(result);
            } catch (Failure failure) {
                call.reject(failure.getMessage(), failure.code);
            }
        });
    }

    // ---- Requests to the OpenAI API ----

    private void emit(String id, String type, JSObject event) {
        event.put("id", id);
        event.put("type", type);
        notifyListeners("http", event);
    }

    private void stop(String id) {
        aborted.put(id, true);
        HttpURLConnection connection = open.get(id);
        if (connection != null) connection.disconnect();
    }

    /**
     * One request with the user's token: id, path (/models or /responses) and body (absent for GET). The answer comes as 'http' events:
     * head { status, contentType }, data { data: base64 } as it arrives, then end, or error { code, message }.
     */
    @PluginMethod
    public void request(PluginCall call) {
        String id = call.getString("id", ""), path = call.getString("path", ""), body = call.getString("body");
        if (id.isEmpty() || !(path.equals("/models") || path.equals("/responses"))) {
            call.reject("Unknown request.");
            return;
        }
        call.resolve();
        pool.execute(() -> {
            HttpURLConnection connection = null;
            try {
                String token = accessToken(null);
                for (int tries = 0; ; tries++) {
                    connection = connect(API + path);
                    open.put(id, connection);
                    if (aborted.containsKey(id)) throw new IOException("aborted");
                    connection.setReadTimeout(300000); // a reasoning model can stay silent for minutes
                    connection.setRequestProperty("Authorization", "Bearer " + token);
                    connection.setRequestProperty("Accept-Encoding", "identity"); // unpacking would hold back the stream
                    if (body != null) {
                        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                        connection.setRequestMethod("POST");
                        connection.setDoOutput(true);
                        connection.setFixedLengthStreamingMode(bytes.length);
                        connection.setRequestProperty("Content-Type", "application/json");
                        try (OutputStream out = connection.getOutputStream()) { out.write(bytes); }
                    }
                    if (connection.getResponseCode() != 401 || tries > 0) break;
                    connection.disconnect();
                    token = accessToken(token);
                }
                int status = connection.getResponseCode();
                JSObject head = new JSObject();
                head.put("status", status);
                head.put("contentType", connection.getContentType() == null ? "" : connection.getContentType());
                emit(id, "head", head);
                InputStream in = status < 400 ? connection.getInputStream() : connection.getErrorStream();
                byte[] buffer = new byte[16384];
                for (int count; in != null && (count = in.read(buffer)) >= 0;) {
                    JSObject data = new JSObject();
                    data.put("data", Base64.encodeToString(buffer, 0, count, Base64.NO_WRAP));
                    emit(id, "data", data);
                }
                emit(id, "end", new JSObject());
            } catch (Exception exception) {
                JSObject error = new JSObject();
                error.put("code", aborted.containsKey(id) ? "aborted" : exception instanceof Failure ? ((Failure) exception).code : "network");
                error.put("message", String.valueOf(exception.getMessage()));
                emit(id, "error", error);
            } finally {
                open.remove(id);
                aborted.remove(id);
                if (connection != null) connection.disconnect();
            }
        });
    }

    @PluginMethod
    public void abort(PluginCall call) {
        String id = call.getString("id", "");
        pool.execute(() -> stop(id)); // closing a connection is network work, which the calling thread may not do
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        stopListening();
        for (String id : open.keySet()) stop(id);
        pool.shutdown();
    }
}
