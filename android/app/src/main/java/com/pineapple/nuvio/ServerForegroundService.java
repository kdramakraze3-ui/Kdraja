package com.pineapple.nuvio;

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
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;

/**
 * Keeps the PINEAPPLE+ Server APK alive in the background (with WakeLock and ongoing notification)
 * so the separate PINEAPPLE+ Client APK and LAN browsers stay connected across app switches.
 */
public class ServerForegroundService extends Service {

    public static final String CHANNEL_ID = "pineapple_server_runtime";
    public static final int NOTIFICATION_ID = 4201;

    public static final String ACTION_START = "com.pineapple.nuvio.server.START";
    public static final String ACTION_STOP = "com.pineapple.nuvio.server.STOP";
    public static final String EXTRA_PORT = "port";

    private static volatile boolean running = false;
    private static volatile int currentPort = 3000;

    private PowerManager.WakeLock wakeLock;

    public static boolean isRunning() {
        return running;
    }

    public static int getCurrentPort() {
        return currentPort;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;
        if (ACTION_STOP.equals(action)) {
            stopServerForeground();
            return START_NOT_STICKY;
        }

        if (intent != null && intent.hasExtra(EXTRA_PORT)) {
            currentPort = Math.max(1, intent.getIntExtra(EXTRA_PORT, 3000));
        }
        acquireWakeLock();
        startForegroundSafe(currentPort);
        running = true;
        return START_STICKY;
    }

    private void acquireWakeLock() {
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "pineapple:ServerWakeLock");
                    wakeLock.setReferenceCounted(false);
                }
            }
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire();
            }
        } catch (Exception ignored) {}
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {}
    }

    private void stopServerForeground() {
        running = false;
        releaseWakeLock();
        try {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } catch (Exception ignored) {}
        stopSelf();
    }

    private void createNotificationChannel() {
        NotificationManager mgr = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (mgr == null) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "PINEAPPLE+ Server",
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Keeps the local playback, transmux, proxy, and 1:1 Web App server active");
        mgr.createNotificationChannel(channel);
    }

    private void startForegroundSafe(int port) {
        Intent openIntent = new Intent(this, MainActivity.class);
        PendingIntent pendingOpen = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );

        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setContentTitle("PINEAPPLE+ Server Active")
            .setContentText("Serving 1:1 Web App & Playback on 127.0.0.1:" + port)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(pendingOpen)
            .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    @Override
    public void onDestroy() {
        running = false;
        releaseWakeLock();
        super.onDestroy();
    }
}
