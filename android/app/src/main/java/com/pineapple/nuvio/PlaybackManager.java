package com.pineapple.nuvio;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Deterministic engine resolver & failover controller for Android native playback.
 * Rules (first match wins):
 * 1. HDR / Dolby Vision -> EXOPLAYER
 * 2. Anime content -> LIBMPV
 * 3. AVI / WMV / Theora -> LIBMPV
 * 4. No HW decoder and no SW extension -> LIBMPV
 * 5. Default -> EXOPLAYER
 */
public class PlaybackManager {

    public static final String ENGINE_EXOPLAYER = "EXOPLAYER";
    public static final String ENGINE_LIBMPV = "LIBMPV";

    private static final Set<String> SW_EXTENSION_MIMES = new HashSet<>(
        Arrays.asList("video/hevc", "video/av01", "video/x-vnd.on2.vp9")
    );

    private static final Set<String> LIBMPV_ONLY_MIMES = new HashSet<>(
        Arrays.asList("video/x-avi", "video/x-ms-wmv", "video/x-theora")
    );

    public static class MediaSource {
        public final String sourceKey;
        public final String url;
        public final String mimeType;
        public final boolean isHdr;
        public final boolean isAnime;

        public MediaSource(
            @Nullable String sourceKey,
            @Nullable String url,
            @Nullable String mimeType,
            boolean isHdr,
            boolean isAnime
        ) {
            this.sourceKey = sourceKey != null ? sourceKey : (url != null ? url : "");
            this.url = url != null ? url : "";
            this.mimeType = mimeType != null && !mimeType.trim().isEmpty() ? mimeType.trim() : "video/avc";
            this.isHdr = isHdr;
            this.isAnime = isAnime;
        }
    }

    public interface FailoverListener {
        void replayWithEngine(@NonNull String engine, @NonNull MediaSource source);
        void tryNextSource(@NonNull MediaSource source);
    }

    private final Context context;
    private String activeEngine = ENGINE_EXOPLAYER;
    private boolean failoverUsed = false;
    @Nullable
    private String manualOverride = null;
    @Nullable
    private FailoverListener failoverListener = null;

    public PlaybackManager(@NonNull Context context) {
        this.context = context.getApplicationContext();
        CodecCache.init(this.context);
    }

    public void setFailoverListener(@Nullable FailoverListener listener) {
        this.failoverListener = listener;
    }

    public synchronized String getActiveEngine() {
        return activeEngine;
    }

    public synchronized boolean isFailoverUsed() {
        return failoverUsed;
    }

    @Nullable
    public synchronized String getManualOverride() {
        return manualOverride;
    }

    public synchronized void setManualOverride(@Nullable String overrideEngine) {
        if (overrideEngine == null || overrideEngine.trim().isEmpty()) {
            this.manualOverride = null;
        } else {
            String normalized = overrideEngine.trim().toUpperCase(Locale.US);
            if (ENGINE_EXOPLAYER.equals(normalized) || ENGINE_LIBMPV.equals(normalized)) {
                this.manualOverride = normalized;
                this.activeEngine = normalized;
            }
        }
    }

    public static boolean isSwFallbackOk(@Nullable String mimeType) {
        if (mimeType == null) {
            return false;
        }
        return SW_EXTENSION_MIMES.contains(mimeType.trim().toLowerCase(Locale.US));
    }

    public static String resolveEngine(@Nullable String mimeType, boolean isHdr, boolean isAnime) {
        String mime = mimeType == null ? "" : mimeType.trim().toLowerCase(Locale.US);
        if (isHdr) {
            return ENGINE_EXOPLAYER;
        }
        if (isAnime) {
            return ENGINE_LIBMPV;
        }
        if (LIBMPV_ONLY_MIMES.contains(mime)) {
            return ENGINE_LIBMPV;
        }
        if (!mime.isEmpty() && !CodecCache.hasHardwareDecoder(mime) && !isSwFallbackOk(mime)) {
            return ENGINE_LIBMPV;
        }
        return ENGINE_EXOPLAYER;
    }

    public synchronized String onNewSource(@NonNull MediaSource source) {
        CodecCache.init(context);
        failoverUsed = false;
        String resolved = resolveEngine(source.mimeType, source.isHdr, source.isAnime);
        activeEngine = manualOverride != null ? manualOverride : resolved;
        return activeEngine;
    }

    public synchronized void onPlaybackError(boolean codecError, @NonNull MediaSource source) {
        if (!codecError) {
            return;
        }
        if (manualOverride != null) {
            return;
        }
        if (failoverUsed) {
            tryNextSource(source);
            return;
        }
        failoverUsed = true;
        activeEngine = ENGINE_EXOPLAYER.equals(activeEngine) ? ENGINE_LIBMPV : ENGINE_EXOPLAYER;
        replayWithEngine(activeEngine, source);
    }

    protected void replayWithEngine(@NonNull String engine, @NonNull MediaSource source) {
        if (failoverListener != null) {
            failoverListener.replayWithEngine(engine, source);
        }
    }

    protected void tryNextSource(@NonNull MediaSource source) {
        if (failoverListener != null) {
            failoverListener.tryNextSource(source);
        }
    }
}
