package com.pineapple.nuvio;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Capacitor plugin exposing embedded NNTP/NNTPS connection testing, NZB parsing,
 * and yEnc segment fetching into app-private storage.
 */
@CapacitorPlugin(name = "NntpUsenet")
public class NntpUsenetPlugin extends Plugin {

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private NntpClient.Config readConfig(PluginCall call) {
        String host = call.getString("host", "");
        boolean ssl = Boolean.TRUE.equals(call.getBoolean("ssl", true));
        int defaultPort = ssl ? 563 : 119;
        int port = call.getInt("port", defaultPort);
        String username = call.getString("username", "");
        String password = call.getString("password", "");
        int timeoutMs = call.getInt("timeoutMs", 12000);
        return new NntpClient.Config(host, port, ssl, username, password, timeoutMs);
    }

    @PluginMethod
    public void testConnection(PluginCall call) {
        final NntpClient.Config cfg = readConfig(call);
        executor.submit(() -> call.resolve(NntpClient.testConnection(cfg)));
    }

    @PluginMethod
    public void parseNzb(PluginCall call) {
        String xml = call.getString("xml", "");
        if (xml == null || xml.trim().isEmpty()) {
            call.reject("NZB XML content is required.");
            return;
        }
        try {
            call.resolve(NntpClient.parseNzbXml(xml));
        } catch (Exception e) {
            JSObject err = new JSObject();
            err.put("ok", false);
            err.put("error", e.getMessage() != null ? e.getMessage() : "Invalid NZB XML.");
            call.resolve(err);
        }
    }

    @PluginMethod
    public void fetchSegment(PluginCall call) {
        final NntpClient.Config cfg = readConfig(call);
        final String messageId = call.getString("messageId", "");
        final String outputName = OfflineDownloadService.sanitizeFilename(call.getString("outputName", "segment.bin"));
        if (messageId == null || messageId.trim().isEmpty()) {
            call.reject("Article messageId is required.");
            return;
        }
        executor.submit(() -> {
            try {
                byte[] rawBody = NntpClient.fetchArticleBody(cfg, messageId);
                byte[] decoded = NntpClient.decodeYenc(rawBody);
                File dir = new File(getContext().getFilesDir(), "usenet_segments");
                if (!dir.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    dir.mkdirs();
                }
                File outFile = new File(dir, outputName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(decoded);
                    fos.flush();
                }
                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("rawBytes", rawBody.length);
                res.put("decodedBytes", decoded.length);
                res.put("path", outFile.getAbsolutePath());
                call.resolve(res);
            } catch (Exception e) {
                JSObject err = new JSObject();
                err.put("ok", false);
                err.put("error", e.getMessage() != null ? e.getMessage() : "Segment fetch failed.");
                call.resolve(err);
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
