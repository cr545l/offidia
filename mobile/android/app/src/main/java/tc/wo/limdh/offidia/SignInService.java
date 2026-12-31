package tc.wo.limdh.offidia;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/**
 * Keeps the app running while the user signs in to ChatGPT in the browser (OffidiaChatGpt.java). Android freezes an app about a
 * minute after another one covers it, and the redirect to 127.0.0.1 would then hang in the browser. It is a short service, which
 * Android stops after three minutes; a slower sign-in still finishes once the user returns to the app.
 */
public class SignInService extends Service {
    private static final String CHANNEL = "sign-in", TEXT = "text";
    private static final int ID = 1455;

    static void start(Context context, String text) {
        try { // not startForegroundService(): that one crashes the app when the sign-in is canceled before the service is up
            context.startService(new Intent(context, SignInService.class).putExtra(TEXT, text));
        } catch (RuntimeException refused) { /* not allowed right now: the sign-in works without it, unless it takes long */ }
    }

    static void stop(Context context) {
        context.stopService(new Intent(context, SignInService.class));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String text = intent == null ? "" : intent.getStringExtra(TEXT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CHANNEL, "ChatGPT", NotificationManager.IMPORTANCE_LOW));
        }
        Notification notification = new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_reminder)
                .setContentTitle("ChatGPT")
                .setContentText(text)
                .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE))
                .build();
        try {
            ServiceCompat.startForeground(this, ID, notification, Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE : 0);
        } catch (RuntimeException refused) {
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onTimeout(int startId) {
        stopSelf();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
