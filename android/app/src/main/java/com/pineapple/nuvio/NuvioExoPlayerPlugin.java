package com.pineapple.nuvio;

import android.content.Intent;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.lang.ref.WeakReference;

/**
 * Capacitor plugin bridge for NuvioExoPlayerActivity & PlaybackManager.
 */
@CapacitorPlugin(name = "NuvioExoPlayer")
public class NuvioExoPlayerPlugin extends Plugin {

    private static volatile WeakReference<NuvioExoPlayerPlugin> instanceRef = new WeakReference<>(null);
    private PlaybackManager playbackManager;

    @Override
    public void load() {
        instanceRef = new WeakReference<>(this);
        CodecCache.init(getContext().getApplicationContext());
        playbackManager = new PlaybackManager(getContext().getApplicationContext());
    }

    public static void emitEvent(String eventName, JSObject data) {
        NuvioExoPlayerPlugin plugin = instanceRef.get();
        if (plugin != null) {
            plugin.notifyListeners(eventName, data != null ? data : new JSObject());
        }
    }

    @PluginMethod
    public void launch(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || url.trim().isEmpty()) {
            JSObject fail = new JSObject();
            fail.put("result", false);
            fail.put("message", "No playable URL provided to NuvioExoPlayer.");
            call.resolve(fail);
            return;
        }

        String playerId = call.getString("playerId", "pineapple-exoplayer");
        String mimeType = call.getString("mimeType", "video/avc");
        boolean isHdr = Boolean.TRUE.equals(call.getBoolean("isHdr", false));
        boolean isAnime = Boolean.TRUE.equals(call.getBoolean("isAnime", false));

        if (playbackManager == null) {
            playbackManager = new PlaybackManager(getContext().getApplicationContext());
        }
        String resolvedEngine = playbackManager.onNewSource(
            new PlaybackManager.MediaSource(playerId, url, mimeType, isHdr, isAnime)
        );

        Intent intent = new Intent(getContext(), NuvioExoPlayerActivity.class);
        intent.putExtra(NuvioExoPlayerActivity.EXTRA_PLAYER_ID, playerId);
        intent.putExtra(NuvioExoPlayerActivity.EXTRA_URL, url.trim());
        intent.putExtra(NuvioExoPlayerActivity.EXTRA_MIME_TYPE, mimeType != null ? mimeType : "video/avc");
        intent.putExtra(NuvioExoPlayerActivity.EXTRA_IS_HDR, isHdr);
        intent.putExtra(NuvioExoPlayerActivity.EXTRA_IS_ANIME, isAnime);
        intent.putExtra(NuvioExoPlayerActivity.EXTRA_TITLE, call.getString("title", "Pineapple Player"));
        intent.putExtra(NuvioExoPlayerActivity.EXTRA_SMALL_TITLE, call.getString("smallTitle", ""));
        intent.putExtra(
            NuvioExoPlayerActivity.EXTRA_EXIT_ON_END,
            Boolean.TRUE.equals(call.getBoolean("exitOnEnd", true))
        );
        intent.putExtra(
            NuvioExoPlayerActivity.EXTRA_PIP_ENABLED,
            Boolean.TRUE.equals(call.getBoolean("pipEnabled", true))
        );
        Double startAt = call.getDouble("startAtSeconds", 0.0);
        intent.putExtra(
            NuvioExoPlayerActivity.EXTRA_START_AT_SECONDS,
            startAt != null ? startAt : 0.0
        );
        Double rate = call.getDouble("rate", 1.0);
        intent.putExtra(
            NuvioExoPlayerActivity.EXTRA_PLAYBACK_RATE,
            rate != null ? rate.floatValue() : 1.0f
        );

        JSObject headers = call.getObject("headers");
        if (headers != null) {
            intent.putExtra(NuvioExoPlayerActivity.EXTRA_HEADERS_JSON, headers.toString());
        }
        JSArray subtitles = call.getArray("subtitles");
        if (subtitles != null) {
            intent.putExtra(NuvioExoPlayerActivity.EXTRA_SUBTITLES_JSON, subtitles.toString());
        }

        if (getActivity() != null) {
            getActivity().startActivity(intent);
        } else {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }

        JSObject res = new JSObject();
        res.put("result", true);
        res.put("engine", resolvedEngine);
        call.resolve(res);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        NuvioExoPlayerActivity.stopActiveInstance();
        JSObject res = new JSObject();
        res.put("result", true);
        call.resolve(res);
    }

    @PluginMethod
    public void seekTo(PluginCall call) {
        Double seektime = call.getDouble("seektime", 0.0);
        NuvioExoPlayerActivity.seekActiveInstance(seektime != null ? seektime : 0.0);
        JSObject res = new JSObject();
        res.put("result", true);
        call.resolve(res);
    }
}
