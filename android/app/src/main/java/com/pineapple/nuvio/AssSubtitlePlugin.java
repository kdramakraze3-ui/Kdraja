package com.pineapple.nuvio;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

/**
 * Capacitor plugin exposing native ASS/SSA parsing and runtime libass/libmpv detection.
 */
@CapacitorPlugin(name = "AssSubtitle")
public class AssSubtitlePlugin extends Plugin {

    private boolean hasNativeLibrary(String baseName) {
        try {
            String nativeDir = getContext().getApplicationInfo().nativeLibraryDir;
            if (nativeDir == null || nativeDir.isEmpty()) return false;
            File lib = new File(nativeDir, "lib" + baseName + ".so");
            return lib.exists() && lib.length() > 0;
        } catch (Exception ignored) {
            return false;
        }
    }

    @PluginMethod
    public void getCapabilities(PluginCall call) {
        boolean hasLibass = hasNativeLibrary("ass");
        boolean hasLibmpv = hasNativeLibrary("mpv");
        boolean hasFfmpeg = hasNativeLibrary("ffmpeg");
        JSObject res = new JSObject();
        res.put("nativeAssParser", true);
        res.put("hasLibass", hasLibass);
        res.put("hasLibmpv", hasLibmpv);
        res.put("hasFfmpeg", hasFfmpeg);
        res.put("renderer", hasLibmpv && hasLibass ? "native-libmpv-libass" : hasLibass ? "native-libass" : "native-ass-parser");
        call.resolve(res);
    }

    @PluginMethod
    public void parseScript(PluginCall call) {
        String script = call.getString("script", "");
        int maxCues = call.getInt("maxCues", 500);
        if (maxCues < 1) maxCues = 1;
        if (maxCues > 5000) maxCues = 5000;
        JSObject parsed = AssSubtitleParser.parseToJs(script, maxCues);
        parsed.put("hasLibass", hasNativeLibrary("ass"));
        call.resolve(parsed);
    }
}
