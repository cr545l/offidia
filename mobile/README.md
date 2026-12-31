# Offidia for Android

The Capacitor app bundles the Offidia editor. Use **Edit** to edit a document or change a page's favorites status. Open the workspace name in the sidebar, or use **More → Document settings**, to switch documents. Choose **클라우드 / 파일 / WebDAV에 연결…** for connection and sync actions. **파일을 새 문서로 열기…** opens Android's system file picker and accepts Offidia HTML and JSON.

WebDAV accepts a direct HTTPS URL to an Offidia file. Basic authentication is optional. To connect a document already on the device, select it and use **이 문서를 WebDAV에 연결…** with the URL of the same Offidia document. Disconnecting keeps the local copy. Automatic sync checks for updates at startup, on foreground return, and every 30 seconds while the app is visible. Uploads to an existing URL use a strong ETag and conditional PUT. If the server version changes before upload, the app keeps the pending local edits and leaves the server file intact.

A document connected to Dropbox or Google Drive also has a copy on the device (`device-copy.js`). It opens from that copy, also offline, and the app then connects to the cloud file again without asking. Edits that did not reach the cloud stay in the copy and are uploaded on the next connection. If the cloud file changed too, the app asks which one to keep. Files the app writes to the cloud always contain the desktop HTML, not the app's own page.

A document locked with a passphrase is encrypted on the device as well, and the app asks for the passphrase when it opens it. Locked documents have no reminder notifications, because a notification shows their text.

The app stores document snapshots in private files and uses Capacitor Preferences for the library, current page, edit mode, and settings. Android Keystore protects the encryption key for WebDAV credentials. Dropbox and Google Drive appear in the shared Offidia menus. Android file exports and background sync have not been verified.

From `mobile/` on Windows, with the Android SDK and Android CLI available:

```powershell
npm.cmd ci
npm.cmd run sync:android
Set-Location android
.\gradlew.bat :app:assembleDebug
android run --apks=app/build/outputs/apk/debug/app-debug.apk --activity=tc.wo.limdh.offidia.MainActivity
```

The debug build accepts unauthenticated HTTP on `127.0.0.1` for an emulator fixture forwarded with `adb reverse`. Use HTTPS for a real WebDAV connection.

## Reminder notifications

Date reminders arrive as Android notifications, also while the app is closed. There is no server: `viewer.js` hands the reminders of every document on the device to `OffidiaReminders.java`, and `ReminderReceiver.java` stores them, keeps an alarm for the earliest one, and sets the alarms again after a reboot, an app update, or a clock or time zone change. Tapping a notification opens its document, page, and block. Confirming a reminder in the app removes its notification.

The app asks for the notification permission the first time you set a reminder in it. **Settings → General → Notifications** turns the notifications on or off. By default the alarms are inexact and can be some minutes late. Allow **Alarms & reminders** there to get them on time.

## Sign in with ChatGPT

**Settings → AI → ChatGPT** lets the AI chat use the user's ChatGPT plan instead of an API key. It follows OpenAI's flow for [open-source apps that run on the user's device](https://developers.openai.com/siwc/token-sharing-open-source): a public client with PKCE, registered during the first sign-in, so there is no client ID or secret to configure. `OffidiaChatGpt.java` opens the sign-in page in the browser, waits for the redirect on `127.0.0.1` (port 1455, or a free one), and checks the ID token. The page shown at the end returns to the app through `offidia://chatgpt`. The code is exchanged only then: Android 15 and later block the network of an app in the background. `SignInService.java`, a short foreground service, keeps Android from freezing the app while the browser is in front.

The tokens never reach the web side. The plugin keeps them encrypted with an Android Keystore key, refreshes them, and sends the requests itself; `viewer.js` turns the streamed events back into a `Response`. It accepts only `/models` and `/responses`. Signing out revokes the session at OpenAI and keeps the registration, so the next sign-in reuses it.

This is not possible in the browser version: OpenAI answers these tokens without an `Access-Control-Allow-Origin` header (checked 2026-12-30). OpenAI's documents do not mention mobile apps for this use, and they ask paid or remotely hosted apps to apply first.

## Versions and updates

`build.mjs` writes `www/version.json`, and `android/app/build.gradle` reads it: `versionName` is the bundled editor's version (`1.4.<revision count>`) and `versionCode` is the revision count, so each commit raises both.

The editor is part of the app, so the update badge offers a new app rather than a new HTML file (`src/js/app-update.js`, native side `OffidiaUpdate.java`). An install from Google Play asks Google Play for updates and runs its immediate in-app update. If that cannot start, it opens the app's Play Store page. Google Play policy keeps a Play install from updating itself from elsewhere. Any other install, such as a release APK or a debug build, checks GitHub releases and opens the release's `offidia.apk` in the browser.

The Publish command (`tools/release.mjs`) attaches a signed release APK to every GitHub release as `offidia.apk`. From the same build it makes the Google Play bundle and keeps it on your PC as `~/offidia-release/offidia-<version>.aab` (`--aab-dir` to change the folder, `--no-aab` to skip it). The bundle is never uploaded to GitHub; you upload it to the Play Console yourself. Its `versionCode` matches the GitHub release. The Publish log prints the bundle's path. To build either one yourself:

```powershell
$env:OFFIDIA_ANDROID_KEYSTORE = 'C:\path\to\upload.p12'
$env:OFFIDIA_ANDROID_KEY_ALIAS = 'offidia-upload'
$env:OFFIDIA_ANDROID_KEYSTORE_PASSWORD = '...'   # or OFFIDIA_ANDROID_KEYSTORE_PASSWORD_DPAPI = a ConvertFrom-SecureString file
node tools/android-apk.mjs --out offidia.apk     # from the repository root
node tools/android-apk.mjs --aab offidia.aab     # the Play bundle (both flags together build once)
```

The script checks the result before it copies it: the package name, the version, and that the bundle is signed with the same key as the APK. Without these variables, release builds stay unsigned as before. Android installs an APK over the app only when both have the same signature, so an APK signed with the upload key does not replace a Play install that Google Play re-signs.
