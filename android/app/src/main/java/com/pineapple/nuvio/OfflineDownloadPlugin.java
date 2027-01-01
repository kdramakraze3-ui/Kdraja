package com.pineapple.nuvio;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.lang.ref.WeakReference;

/**
 * Capacitor plugin exposing OfflineDownloadService (HTTP + local torrent-stream offline queue).
 */
@CapacitorPlugin(name = "OfflineDownload")
public class OfflineDownloadPlugin extends Plugin {

    private static volatile WeakReference<OfflineDownloadPlugin> instanceRef = new WeakReference<>(null);

    @Override
    public void load() {
        instanceRef = new WeakReference<>(this);
        OfflineDownloadService.ensureLoaded(getContext().getApplicationContext());
    }

    public static void emitEvent(String eventName, JSObject data) {
        OfflineDownloadPlugin plugin = instanceRef.get();
        if (plugin != null) {
            plugin.notifyListeners(eventName, data != null ? data : new JSObject());
        }
    }

    private void dispatchAction(Intent intent) {
        Context ctx = getContext().getApplicationContext();
        String action = intent.getAction();
        if (OfflineDownloadService.ACTION_ENQUEUE.equals(action)
            || OfflineDownloadService.ACTION_RESUME.equals(action)) {
            ContextCompat.startForegroundService(ctx, intent);
        } else {
            ctx.startService(intent);
        }
    }

    @PluginMethod
    public void enqueue(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || url.trim().isEmpty()) {
            call.reject("Download URL is required.");
            return;
        }
        String id = call.getString("id", "dl_" + System.currentTimeMillis());
        Intent intent = new Intent(getContext().getApplicationContext(), OfflineDownloadService.class);
        intent.setAction(OfflineDownloadService.ACTION_ENQUEUE);
        intent.putExtra(OfflineDownloadService.EXTRA_ID, id);
        intent.putExtra(OfflineDownloadService.EXTRA_URL, url.trim());
        intent.putExtra(OfflineDownloadService.EXTRA_TITLE, call.getString("title", "Media Download"));
        intent.putExtra(OfflineDownloadService.EXTRA_FILENAME, call.getString("filename", "media.mkv"));
        intent.putExtra(OfflineDownloadService.EXTRA_KIND, call.getString("kind", "http"));
        JSObject headers = call.getObject("headers");
        if (headers != null) {
            intent.putExtra(OfflineDownloadService.EXTRA_HEADERS_JSON, headers.toString());
        }
        intent.putExtra(OfflineDownloadService.EXTRA_WATCHED_COUNT, call.getInt("watchedEpisodes", 0));
        intent.putExtra(OfflineDownloadService.EXTRA_TOTAL_COUNT, call.getInt("totalEpisodes", 0));

        dispatchAction(intent);
        JSObject res = new JSObject();
        res.put("ok", true);
        res.put("id", id);
        call.resolve(res);
    }

    @PluginMethod
    public void pause(PluginCall call) {
        String id = call.getString("id", "");
        if (id == null || id.isEmpty()) {
            call.reject("Download id is required.");
            return;
        }
        Intent intent = new Intent(getContext().getApplicationContext(), OfflineDownloadService.class);
        intent.setAction(OfflineDownloadService.ACTION_PAUSE);
        intent.putExtra(OfflineDownloadService.EXTRA_ID, id);
        dispatchAction(intent);
        JSObject res = new JSObject();
        res.put("ok", true);
        call.resolve(res);
    }

    @PluginMethod
    public void resume(PluginCall call) {
        String id = call.getString("id", "");
        if (id == null || id.isEmpty()) {
            call.reject("Download id is required.");
            return;
        }
        Intent intent = new Intent(getContext().getApplicationContext(), OfflineDownloadService.class);
        intent.setAction(OfflineDownloadService.ACTION_RESUME);
        intent.putExtra(OfflineDownloadService.EXTRA_ID, id);
        dispatchAction(intent);
        JSObject res = new JSObject();
        res.put("ok", true);
        call.resolve(res);
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        String id = call.getString("id", "");
        if (id == null || id.isEmpty()) {
            call.reject("Download id is required.");
            return;
        }
        Intent intent = new Intent(getContext().getApplicationContext(), OfflineDownloadService.class);
        intent.setAction(OfflineDownloadService.ACTION_CANCEL);
        intent.putExtra(OfflineDownloadService.EXTRA_ID, id);
        dispatchAction(intent);
        JSObject res = new JSObject();
        res.put("ok", true);
        call.resolve(res);
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String id = call.getString("id", "");
        if (id == null || id.isEmpty()) {
            call.reject("Download id is required.");
            return;
        }
        Intent intent = new Intent(getContext().getApplicationContext(), OfflineDownloadService.class);
        intent.setAction(OfflineDownloadService.ACTION_REMOVE);
        intent.putExtra(OfflineDownloadService.EXTRA_ID, id);
        dispatchAction(intent);
        JSObject res = new JSObject();
        res.put("ok", true);
        call.resolve(res);
    }

    @PluginMethod
    public void list(PluginCall call) {
        JSObject res = new JSObject();
        res.put("items", OfflineDownloadService.listQueueAsJs(getContext().getApplicationContext()));
        res.put("stats", OfflineDownloadService.getStatsAsJs(getContext().getApplicationContext()));
        call.resolve(res);
    }

    @PluginMethod
    public void getLocalUri(PluginCall call) {
        String id = call.getString("id", "");
        String path = OfflineDownloadService.findLocalPath(getContext().getApplicationContext(), id);
        if (path == null) {
            JSObject empty = new JSObject();
            empty.put("exists", false);
            call.resolve(empty);
            return;
        }
        File file = new File(path);
        Uri contentUri = FileProvider.getUriForFile(
            getContext(),
            getContext().getPackageName() + ".fileprovider",
            file
        );
        JSObject res = new JSObject();
        res.put("exists", true);
        res.put("path", path);
        res.put("contentUri", contentUri.toString());
        call.resolve(res);
    }
}
