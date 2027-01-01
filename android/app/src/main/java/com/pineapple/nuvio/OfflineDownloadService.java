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
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Foreground Android download service supporting sequential offline queue,
 * HTTP byte-range resume, custom headers, rolling transfer speed, and torrent-proxy URLs.
 */
public class OfflineDownloadService extends Service {

    public static final String CHANNEL_ID = "pineapple_offline_downloads";
    public static final int NOTIFICATION_ID = 4108;

    public static final String ACTION_ENQUEUE = "com.pineapple.nuvio.download.ENQUEUE";
    public static final String ACTION_PAUSE = "com.pineapple.nuvio.download.PAUSE";
    public static final String ACTION_RESUME = "com.pineapple.nuvio.download.RESUME";
    public static final String ACTION_CANCEL = "com.pineapple.nuvio.download.CANCEL";
    public static final String ACTION_REMOVE = "com.pineapple.nuvio.download.REMOVE";

    public static final String EXTRA_ID = "id";
    public static final String EXTRA_URL = "url";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_FILENAME = "filename";
    public static final String EXTRA_KIND = "kind";
    public static final String EXTRA_HEADERS_JSON = "headersJson";
    public static final String EXTRA_WATCHED_COUNT = "watchedEpisodes";
    public static final String EXTRA_TOTAL_COUNT = "totalEpisodes";

    private static final Object STATE_LOCK = new Object();
    private static final List<DownloadEntry> QUEUE = new ArrayList<>();
    private static final Map<String, Boolean> CANCEL_FLAGS = new ConcurrentHashMap<>();
    private static boolean loadedFromDisk = false;

    private ExecutorService worker;
    private PowerManager.WakeLock wakeLock;
    private volatile boolean processing = false;
    private volatile String activeId = null;

    static final class DownloadEntry {
        String id;
        String url;
        String title;
        String filename;
        String kind; // "http" | "torrent" | "nzb"
        String headersJson;
        String status; // "queued" | "downloading" | "paused" | "completed" | "failed" | "cancelled"
        long downloadedBytes;
        long totalBytes;
        long speedBytesPerSec;
        int watchedEpisodes;
        int totalEpisodes;
        String localPath;
        String errorMessage;
        long updatedAtMs;

        JSONObject toJson() {
            JSONObject obj = new JSONObject();
            try {
                obj.put("id", id);
                obj.put("url", url);
                obj.put("title", title);
                obj.put("filename", filename);
                obj.put("kind", kind != null ? kind : "http");
                obj.put("headersJson", headersJson != null ? headersJson : "");
                obj.put("status", status);
                obj.put("downloadedBytes", downloadedBytes);
                obj.put("totalBytes", totalBytes);
                obj.put("speedBytesPerSec", speedBytesPerSec);
                obj.put("watchedEpisodes", watchedEpisodes);
                obj.put("totalEpisodes", totalEpisodes);
                obj.put("localPath", localPath != null ? localPath : "");
                obj.put("errorMessage", errorMessage != null ? errorMessage : "");
                obj.put("updatedAtMs", updatedAtMs);
            } catch (Exception ignored) {}
            return obj;
        }

        JSObject toJsObject() {
            JSObject obj = new JSObject();
            obj.put("id", id);
            obj.put("url", url);
            obj.put("title", title);
            obj.put("filename", filename);
            obj.put("kind", kind != null ? kind : "http");
            obj.put("status", status);
            obj.put("downloadedBytes", downloadedBytes);
            obj.put("totalBytes", totalBytes);
            obj.put("speedBytesPerSec", speedBytesPerSec);
            obj.put("watchedEpisodes", watchedEpisodes);
            obj.put("totalEpisodes", totalEpisodes);
            obj.put("localPath", localPath != null ? localPath : "");
            obj.put("errorMessage", errorMessage != null ? errorMessage : "");
            obj.put("updatedAtMs", updatedAtMs);
            return obj;
        }

        static DownloadEntry fromJson(JSONObject obj) {
            DownloadEntry e = new DownloadEntry();
            e.id = obj.optString("id", "");
            e.url = obj.optString("url", "");
            e.title = obj.optString("title", "Download");
            e.filename = obj.optString("filename", "video.mkv");
            e.kind = obj.optString("kind", "http");
            e.headersJson = obj.optString("headersJson", "");
            e.status = obj.optString("status", "paused");
            if ("downloading".equals(e.status)) {
                e.status = "paused";
            }
            e.downloadedBytes = obj.optLong("downloadedBytes", 0L);
            e.totalBytes = obj.optLong("totalBytes", -1L);
            e.speedBytesPerSec = 0L;
            e.watchedEpisodes = obj.optInt("watchedEpisodes", 0);
            e.totalEpisodes = obj.optInt("totalEpisodes", 0);
            e.localPath = obj.optString("localPath", "");
            e.errorMessage = obj.optString("errorMessage", "");
            e.updatedAtMs = obj.optLong("updatedAtMs", System.currentTimeMillis());
            return e;
        }
    }

    public static File getDownloadsDir(Context context) {
        File dir = new File(context.getFilesDir(), "offline_downloads");
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return dir;
    }

    private static File getQueueFile(Context context) {
        return new File(context.getFilesDir(), "offline_downloads.json");
    }

    public static String sanitizeFilename(String raw) {
        String base = raw == null ? "download.mp4" : raw.trim();
        base = base.replaceAll("[^a-zA-Z0-9._-]", "_");
        while (base.contains("..")) {
            base = base.replace("..", "_");
        }
        if (base.isEmpty() || base.equals(".")) {
            base = "download_" + System.currentTimeMillis() + ".mp4";
        }
        if (base.length() > 140) {
            base = base.substring(base.length() - 140);
        }
        return base;
    }

    public static void ensureLoaded(Context context) {
        synchronized (STATE_LOCK) {
            if (loadedFromDisk) return;
            loadedFromDisk = true;
            QUEUE.clear();
            File f = getQueueFile(context);
            if (!f.exists()) return;
            try (FileInputStream fis = new FileInputStream(f)) {
                byte[] buf = new byte[(int) Math.min(f.length(), 1024 * 1024 * 2)];
                int read = fis.read(buf);
                if (read > 0) {
                    String raw = new String(buf, 0, read, StandardCharsets.UTF_8);
                    JSONArray arr = new JSONArray(raw);
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject item = arr.optJSONObject(i);
                        if (item != null) {
                            DownloadEntry entry = DownloadEntry.fromJson(item);
                            if (!entry.id.isEmpty()) {
                                QUEUE.add(entry);
                            }
                        }
                    }
                }
            } catch (Exception ignored) {}
        }
    }

    private static void saveQueue(Context context) {
        synchronized (STATE_LOCK) {
            JSONArray arr = new JSONArray();
            for (DownloadEntry e : QUEUE) {
                arr.put(e.toJson());
            }
            File target = getQueueFile(context);
            File temp = new File(context.getFilesDir(), "offline_downloads.json.tmp");
            try (FileOutputStream fos = new FileOutputStream(temp)) {
                fos.write(arr.toString().getBytes(StandardCharsets.UTF_8));
                fos.flush();
            } catch (Exception ignored) {
                return;
            }
            //noinspection ResultOfMethodCallIgnored
            temp.renameTo(target);
        }
    }

    public static JSArray listQueueAsJs(Context context) {
        ensureLoaded(context);
        JSArray arr = new JSArray();
        synchronized (STATE_LOCK) {
            for (DownloadEntry e : QUEUE) {
                arr.put(e.toJsObject());
            }
        }
        return arr;
    }

    public static JSObject getStatsAsJs(Context context) {
        ensureLoaded(context);
        int active = 0;
        int queued = 0;
        int completed = 0;
        int paused = 0;
        long totalSpeed = 0L;
        long totalDownloaded = 0L;
        synchronized (STATE_LOCK) {
            for (DownloadEntry e : QUEUE) {
                totalDownloaded += Math.max(0L, e.downloadedBytes);
                if ("downloading".equals(e.status)) {
                    active++;
                    totalSpeed += Math.max(0L, e.speedBytesPerSec);
                } else if ("queued".equals(e.status)) {
                    queued++;
                } else if ("completed".equals(e.status)) {
                    completed++;
                } else if ("paused".equals(e.status)) {
                    paused++;
                }
            }
        }
        JSObject stats = new JSObject();
        stats.put("activeCount", active);
        stats.put("queuedCount", queued);
        stats.put("completedCount", completed);
        stats.put("pausedCount", paused);
        stats.put("totalSpeedBytesPerSec", totalSpeed);
        stats.put("totalDownloadedBytes", totalDownloaded);
        return stats;
    }

    public static String findLocalPath(Context context, String id) {
        ensureLoaded(context);
        synchronized (STATE_LOCK) {
            for (DownloadEntry e : QUEUE) {
                if (e.id.equals(id) && e.localPath != null && !e.localPath.isEmpty()) {
                    File f = new File(e.localPath);
                    if (f.exists()) return f.getAbsolutePath();
                }
            }
        }
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ensureLoaded(getApplicationContext());
        worker = Executors.newSingleThreadExecutor();
        createNotificationChannel();
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "pineapple:offline-download");
            wakeLock.setReferenceCounted(false);
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        ensureLoaded(getApplicationContext());
        if (intent == null || intent.getAction() == null) {
            maybeStopIfIdle();
            return START_NOT_STICKY;
        }

        String action = intent.getAction();
        if (ACTION_ENQUEUE.equals(action)) {
            String id = intent.getStringExtra(EXTRA_ID);
            String url = intent.getStringExtra(EXTRA_URL);
            if (id != null && !id.isEmpty() && url != null && !url.isEmpty()) {
                synchronized (STATE_LOCK) {
                    DownloadEntry existing = findEntryLocked(id);
                    if (existing == null) {
                        DownloadEntry entry = new DownloadEntry();
                        entry.id = id;
                        entry.url = url;
                        entry.title = intent.getStringExtra(EXTRA_TITLE);
                        if (entry.title == null || entry.title.isEmpty()) entry.title = "Media Download";
                        entry.filename = sanitizeFilename(intent.getStringExtra(EXTRA_FILENAME));
                        entry.kind = intent.getStringExtra(EXTRA_KIND);
                        if (entry.kind == null || entry.kind.isEmpty()) entry.kind = "http";
                        entry.headersJson = intent.getStringExtra(EXTRA_HEADERS_JSON);
                        entry.status = "queued";
                        entry.downloadedBytes = 0L;
                        entry.totalBytes = -1L;
                        entry.watchedEpisodes = intent.getIntExtra(EXTRA_WATCHED_COUNT, 0);
                        entry.totalEpisodes = intent.getIntExtra(EXTRA_TOTAL_COUNT, 0);
                        entry.localPath = new File(getDownloadsDir(this), entry.id + "_" + entry.filename).getAbsolutePath();
                        entry.updatedAtMs = System.currentTimeMillis();
                        QUEUE.add(entry);
                        CANCEL_FLAGS.put(id, false);
                        saveQueue(this);
                        OfflineDownloadPlugin.emitEvent("downloadProgress", entry.toJsObject());
                    } else if (!"completed".equals(existing.status)) {
                        existing.status = "queued";
                        existing.errorMessage = "";
                        existing.updatedAtMs = System.currentTimeMillis();
                        CANCEL_FLAGS.put(id, false);
                        saveQueue(this);
                        OfflineDownloadPlugin.emitEvent("downloadProgress", existing.toJsObject());
                    }
                }
                startForegroundSafe("Preparing offline download...", 0, 0, true);
                ensureWorkerRunning();
            }
        } else if (ACTION_PAUSE.equals(action)) {
            String id = intent.getStringExtra(EXTRA_ID);
            if (id != null) {
                CANCEL_FLAGS.put(id, true);
                synchronized (STATE_LOCK) {
                    DownloadEntry e = findEntryLocked(id);
                    if (e != null && !"completed".equals(e.status)) {
                        e.status = "paused";
                        e.speedBytesPerSec = 0L;
                        e.updatedAtMs = System.currentTimeMillis();
                        saveQueue(this);
                        OfflineDownloadPlugin.emitEvent("downloadProgress", e.toJsObject());
                    }
                }
            }
            maybeStopIfIdle();
        } else if (ACTION_RESUME.equals(action)) {
            String id = intent.getStringExtra(EXTRA_ID);
            if (id != null) {
                CANCEL_FLAGS.put(id, false);
                synchronized (STATE_LOCK) {
                    DownloadEntry e = findEntryLocked(id);
                    if (e != null && !"completed".equals(e.status)) {
                        e.status = "queued";
                        e.errorMessage = "";
                        e.updatedAtMs = System.currentTimeMillis();
                        saveQueue(this);
                        OfflineDownloadPlugin.emitEvent("downloadProgress", e.toJsObject());
                    }
                }
                startForegroundSafe("Resuming offline download...", 0, 0, true);
                ensureWorkerRunning();
            }
        } else if (ACTION_CANCEL.equals(action)) {
            String id = intent.getStringExtra(EXTRA_ID);
            if (id != null) {
                CANCEL_FLAGS.put(id, true);
                synchronized (STATE_LOCK) {
                    DownloadEntry e = findEntryLocked(id);
                    if (e != null) {
                        e.status = "cancelled";
                        e.speedBytesPerSec = 0L;
                        e.updatedAtMs = System.currentTimeMillis();
                        saveQueue(this);
                        OfflineDownloadPlugin.emitEvent("downloadProgress", e.toJsObject());
                    }
                }
            }
            maybeStopIfIdle();
        } else if (ACTION_REMOVE.equals(action)) {
            String id = intent.getStringExtra(EXTRA_ID);
            if (id != null) {
                CANCEL_FLAGS.put(id, true);
                synchronized (STATE_LOCK) {
                    Iterator<DownloadEntry> it = QUEUE.iterator();
                    while (it.hasNext()) {
                        DownloadEntry e = it.next();
                        if (e.id.equals(id)) {
                            if (e.localPath != null && !e.localPath.isEmpty()) {
                                File file = new File(e.localPath);
                                if (file.exists()) {
                                    //noinspection ResultOfMethodCallIgnored
                                    file.delete();
                                }
                            }
                            it.remove();
                            break;
                        }
                    }
                    saveQueue(this);
                }
                JSObject removed = new JSObject();
                removed.put("id", id);
                removed.put("removed", true);
                OfflineDownloadPlugin.emitEvent("downloadRemoved", removed);
            }
            maybeStopIfIdle();
        }
        return START_NOT_STICKY;
    }

    private DownloadEntry findEntryLocked(String id) {
        for (DownloadEntry e : QUEUE) {
            if (e.id.equals(id)) return e;
        }
        return null;
    }

    private DownloadEntry nextQueuedEntry() {
        synchronized (STATE_LOCK) {
            for (DownloadEntry e : QUEUE) {
                if ("queued".equals(e.status)) {
                    return e;
                }
            }
        }
        return null;
    }

    private void ensureWorkerRunning() {
        if (processing) return;
        processing = true;
        worker.submit(() -> {
            try {
                if (wakeLock != null && !wakeLock.isHeld()) {
                    wakeLock.acquire(60 * 60 * 1000L);
                }
                while (true) {
                    DownloadEntry next = nextQueuedEntry();
                    if (next == null) break;
                    activeId = next.id;
                    processEntry(next);
                    activeId = null;
                }
            } finally {
                processing = false;
                activeId = null;
                if (wakeLock != null && wakeLock.isHeld()) {
                    try {
                        wakeLock.release();
                    } catch (Exception ignored) {}
                }
                stopForeground(STOP_FOREGROUND_REMOVE);
                stopSelf();
            }
        });
    }

    private void maybeStopIfIdle() {
        if (!processing && nextQueuedEntry() == null) {
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
        }
    }

    private void processEntry(DownloadEntry entry) {
        File outFile = new File(entry.localPath);
        long existingBytes = outFile.exists() ? outFile.length() : 0L;

        synchronized (STATE_LOCK) {
            entry.status = "downloading";
            entry.downloadedBytes = existingBytes;
            entry.speedBytesPerSec = 0L;
            entry.errorMessage = "";
            entry.updatedAtMs = System.currentTimeMillis();
            saveQueue(this);
            OfflineDownloadPlugin.emitEvent("downloadProgress", entry.toJsObject());
        }

        HttpURLConnection conn = null;
        try {
            URL url = new URL(entry.url);
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("User-Agent", "PineappleNuvio/1.2 (Android)");

            if (entry.headersJson != null && !entry.headersJson.isEmpty()) {
                try {
                    JSONObject headers = new JSONObject(entry.headersJson);
                    Iterator<String> keys = headers.keys();
                    while (keys.hasNext()) {
                        String key = keys.next();
                        String value = headers.optString(key, "");
                        if (!key.isEmpty() && !value.isEmpty()) {
                            conn.setRequestProperty(key, value);
                        }
                    }
                } catch (Exception ignored) {}
            }

            if (existingBytes > 0) {
                conn.setRequestProperty("Range", "bytes=" + existingBytes + "-");
            }

            int code = conn.getResponseCode();
            boolean append = false;
            long totalBytes = -1L;

            if (code == HttpURLConnection.HTTP_PARTIAL && existingBytes > 0) {
                append = true;
                String contentRange = conn.getHeaderField("Content-Range");
                if (contentRange != null && contentRange.contains("/")) {
                    String totalPart = contentRange.substring(contentRange.lastIndexOf('/') + 1).trim();
                    try {
                        totalBytes = Long.parseLong(totalPart);
                    } catch (NumberFormatException ignored) {}
                }
                if (totalBytes <= 0 && conn.getContentLengthLong() > 0) {
                    totalBytes = existingBytes + conn.getContentLengthLong();
                }
            } else if (code >= 200 && code < 300) {
                existingBytes = 0L;
                append = false;
                long len = conn.getContentLengthLong();
                if (len > 0) totalBytes = len;
            } else if (code == 416 && existingBytes > 0) {
                synchronized (STATE_LOCK) {
                    entry.status = "completed";
                    entry.totalBytes = existingBytes;
                    entry.speedBytesPerSec = 0L;
                    entry.updatedAtMs = System.currentTimeMillis();
                    saveQueue(this);
                    OfflineDownloadPlugin.emitEvent("downloadProgress", entry.toJsObject());
                }
                return;
            } else {
                throw new IOException("HTTP " + code + " downloading stream");
            }

            synchronized (STATE_LOCK) {
                entry.downloadedBytes = existingBytes;
                entry.totalBytes = totalBytes;
            }

            byte[] buffer = new byte[32 * 1024];
            long downloaded = existingBytes;
            long windowStartMs = System.currentTimeMillis();
            long windowBytes = 0L;
            long lastEmitMs = 0L;

            try (InputStream in = new BufferedInputStream(conn.getInputStream());
                 BufferedOutputStream out = new BufferedOutputStream(new FileOutputStream(outFile, append))) {
                int read;
                while ((read = in.read(buffer)) != -1) {
                    if (Boolean.TRUE.equals(CANCEL_FLAGS.get(entry.id))) {
                        out.flush();
                        return;
                    }
                    out.write(buffer, 0, read);
                    downloaded += read;
                    windowBytes += read;
                    long now = System.currentTimeMillis();
                    long elapsed = now - windowStartMs;
                    if (elapsed >= 450) {
                        long speed = Math.round((windowBytes * 1000.0) / elapsed);
                        windowStartMs = now;
                        windowBytes = 0L;
                        synchronized (STATE_LOCK) {
                            entry.downloadedBytes = downloaded;
                            entry.speedBytesPerSec = speed;
                            entry.updatedAtMs = now;
                        }
                        if (now - lastEmitMs >= 400) {
                            lastEmitMs = now;
                            saveQueue(this);
                            OfflineDownloadPlugin.emitEvent("downloadProgress", entry.toJsObject());
                            int pct = totalBytes > 0 ? (int) Math.min(100, (downloaded * 100L) / totalBytes) : 0;
                            startForegroundSafe(entry.title, pct, 100, totalBytes <= 0);
                        }
                    }
                }
                out.flush();
            }

            synchronized (STATE_LOCK) {
                entry.status = "completed";
                entry.downloadedBytes = downloaded;
                if (entry.totalBytes <= 0) entry.totalBytes = downloaded;
                entry.speedBytesPerSec = 0L;
                entry.updatedAtMs = System.currentTimeMillis();
                saveQueue(this);
                OfflineDownloadPlugin.emitEvent("downloadProgress", entry.toJsObject());
            }
        } catch (Exception ex) {
            if (Boolean.TRUE.equals(CANCEL_FLAGS.get(entry.id))) {
                return;
            }
            synchronized (STATE_LOCK) {
                entry.status = "failed";
                entry.speedBytesPerSec = 0L;
                entry.errorMessage = ex.getMessage() != null ? ex.getMessage() : "Download error";
                entry.updatedAtMs = System.currentTimeMillis();
                saveQueue(this);
                OfflineDownloadPlugin.emitEvent("downloadProgress", entry.toJsObject());
            }
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private void createNotificationChannel() {
        NotificationManager mgr = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (mgr == null) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "Offline Downloads",
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Background video and torrent offline downloads");
        mgr.createNotificationChannel(channel);
    }

    private void startForegroundSafe(String title, int progress, int max, boolean indeterminate) {
        Intent openIntent = new Intent(this, MainActivity.class);
        PendingIntent pendingIntent = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );
        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle(title != null ? title : "Offline Download")
            .setContentText(indeterminate ? "Downloading..." : progress + "% downloaded")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setProgress(max, progress, indeterminate)
            .setContentIntent(pendingIntent)
            .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    @Override
    public void onDestroy() {
        if (worker != null) {
            worker.shutdownNow();
        }
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {}
        }
        super.onDestroy();
    }
}
