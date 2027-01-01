package com.pineapple.nuvio;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Capacitor plugin used by the PINEAPPLE+ Server APK UI to toggle the Android
 * background foreground service and launch the 1:1 Web App in an external browser.
 */
@CapacitorPlugin(name = "ServerService")
public class ServerServicePlugin extends Plugin {

    @PluginMethod
    public void start(PluginCall call) {
        int port = call.getInt("port", 3000);
        Context ctx = getContext().getApplicationContext();
        Intent intent = new Intent(ctx, ServerForegroundService.class);
        intent.setAction(ServerForegroundService.ACTION_START);
        intent.putExtra(ServerForegroundService.EXTRA_PORT, port);
        ContextCompat.startForegroundService(ctx, intent);

        JSObject res = new JSObject();
        res.put("ok", true);
        res.put("running", true);
        res.put("port", port);
        call.resolve(res);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        Intent intent = new Intent(ctx, ServerForegroundService.class);
        intent.setAction(ServerForegroundService.ACTION_STOP);
        try {
            ctx.startService(intent);
        } catch (Exception ignored) {
            ctx.stopService(new Intent(ctx, ServerForegroundService.class));
        }

        JSObject res = new JSObject();
        res.put("ok", true);
        res.put("running", false);
        call.resolve(res);
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject res = new JSObject();
        res.put("running", ServerForegroundService.isRunning());
        res.put("port", ServerForegroundService.getCurrentPort());
        call.resolve(res);
    }

    @PluginMethod
    public void getRuntimeInfo(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        String nativeLibDir = ctx.getApplicationInfo() != null ? ctx.getApplicationInfo().nativeLibraryDir : "";
        JSObject res = new JSObject();
        res.put("nativeLibraryDir", nativeLibDir != null ? nativeLibDir : "");
        res.put("filesDir", ctx.getFilesDir() != null ? ctx.getFilesDir().getAbsolutePath() : "");
        call.resolve(res);
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || url.trim().isEmpty()) {
            call.reject("URL is required.");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url.trim()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject res = new JSObject();
            res.put("ok", true);
            call.resolve(res);
        } catch (Exception ex) {
            call.reject("Unable to open URL: " + ex.getMessage());
        }
    }
}
