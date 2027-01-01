package com.pineapple.nuvio;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

/**
 * Capacitor plugin exposing Blu-ray BDMV/BDAV disc scanning and MPLS playlist parsing.
 */
@CapacitorPlugin(name = "BluRay")
public class BluRayPlugin extends Plugin {

    @PluginMethod
    public void scanFolder(PluginCall call) {
        String folderPath = call.getString("path", "");
        if (folderPath == null || folderPath.trim().isEmpty()) {
            call.reject("Folder path is required.");
            return;
        }
        JSObject result = BluRayDiscParser.scanDiscFolder(folderPath.trim());
        call.resolve(result);
    }

    @PluginMethod
    public void parsePlaylist(PluginCall call) {
        String mplsPath = call.getString("mplsPath", "");
        String streamDirPath = call.getString("streamDir", "");
        if (mplsPath == null || mplsPath.trim().isEmpty()) {
            call.reject("MPLS file path is required.");
            return;
        }
        File mplsFile = new File(mplsPath.trim());
        File streamDir = streamDirPath != null && !streamDirPath.trim().isEmpty()
            ? new File(streamDirPath.trim())
            : null;
        JSObject parsed = BluRayDiscParser.parseMplsFile(mplsFile, streamDir);
        call.resolve(parsed);
    }
}
