package com.pineapple.nuvio;

import android.content.Context;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.media.MediaFormat;
import android.os.Build;
import android.util.Log;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Caches Android MediaCodec decoder capabilities once at app startup.
 * Mirrors native MediaCodecList + MediaFormat probes for hardware/software routing.
 */
public final class CodecCache {

    private static final String TAG = "PineappleCodecCache";
    private static final Map<String, List<MediaCodecInfo>> SUPPORTED_MIME_TYPES = new ConcurrentHashMap<>();
    private static volatile boolean initialized = false;

    private static final Set<String> SW_FALLBACK_OK_MIMES = new HashSet<>(
        Arrays.asList("video/hevc", "video/av01", "video/x-vnd.on2.vp9")
    );

    private static final Set<String> LIBMPV_ONLY_MIMES = new HashSet<>(
        Arrays.asList("video/x-avi", "video/x-ms-wmv", "video/x-theora")
    );

    private CodecCache() {}

    public static synchronized void init(Context context) {
        if (initialized) {
            return;
        }
        try {
            MediaCodecList mediaCodecList = new MediaCodecList(MediaCodecList.REGULAR_CODECS);
            MediaCodecInfo[] infos = mediaCodecList.getCodecInfos();
            SUPPORTED_MIME_TYPES.clear();
            if (infos != null) {
                for (MediaCodecInfo codecInfo : infos) {
                    if (codecInfo == null || codecInfo.isEncoder()) {
                        continue;
                    }
                    String[] types = codecInfo.getSupportedTypes();
                    if (types == null) {
                        continue;
                    }
                    for (String rawMime : types) {
                        if (rawMime == null || rawMime.trim().isEmpty()) {
                            continue;
                        }
                        String mime = rawMime.trim().toLowerCase(Locale.US);
                        SUPPORTED_MIME_TYPES.computeIfAbsent(mime, k -> new ArrayList<>()).add(codecInfo);
                    }
                }
            }
            initialized = true;
            Log.i(TAG, "Cached decoders for " + SUPPORTED_MIME_TYPES.size() + " MIME types.");
        } catch (Throwable err) {
            Log.w(TAG, "Failed initializing MediaCodecList cache: " + err.getMessage());
        }
    }

    public static boolean isInitialized() {
        return initialized;
    }

    public static boolean isHardwareCodecInfo(MediaCodecInfo info) {
        if (info == null) {
            return false;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            return info.isHardwareAccelerated();
        }
        String name = info.getName() != null ? info.getName().toLowerCase(Locale.US) : "";
        return !(
            name.startsWith("omx.google.") ||
            name.startsWith("c2.android.") ||
            name.contains(".sw.") ||
            name.contains("ffmpeg")
        );
    }

    public static boolean isSoftwareOnlyCodecInfo(MediaCodecInfo info) {
        if (info == null) {
            return true;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            return info.isSoftwareOnly();
        }
        return !isHardwareCodecInfo(info);
    }

    public static boolean hasHardwareDecoder(String rawMimeType) {
        if (rawMimeType == null || rawMimeType.trim().isEmpty()) {
            return false;
        }
        String mimeType = rawMimeType.trim().toLowerCase(Locale.US);
        List<MediaCodecInfo> decoders = SUPPORTED_MIME_TYPES.get(mimeType);
        if (decoders == null || decoders.isEmpty()) {
            return false;
        }
        for (MediaCodecInfo info : decoders) {
            if (PineappleMediaCodecSelector.isCodecBlacklisted(info.getName())) {
                continue;
            }
            if (isHardwareCodecInfo(info)) {
                return true;
            }
        }
        return false;
    }

    public static boolean hasSoftwareDecoder(String rawMimeType) {
        if (rawMimeType == null || rawMimeType.trim().isEmpty()) {
            return false;
        }
        String mimeType = rawMimeType.trim().toLowerCase(Locale.US);
        List<MediaCodecInfo> decoders = SUPPORTED_MIME_TYPES.get(mimeType);
        if (decoders == null || decoders.isEmpty()) {
            return false;
        }
        for (MediaCodecInfo info : decoders) {
            if (PineappleMediaCodecSelector.isCodecBlacklisted(info.getName())) {
                continue;
            }
            if (isSoftwareOnlyCodecInfo(info) || !isHardwareCodecInfo(info)) {
                return true;
            }
        }
        return false;
    }

    public static boolean isFormatSupported(String rawMimeType, MediaFormat format) {
        if (rawMimeType == null || format == null) {
            return false;
        }
        String mimeType = rawMimeType.trim().toLowerCase(Locale.US);
        List<MediaCodecInfo> decoders = SUPPORTED_MIME_TYPES.get(mimeType);
        if (decoders == null || decoders.isEmpty()) {
            return false;
        }
        for (MediaCodecInfo info : decoders) {
            if (PineappleMediaCodecSelector.isCodecBlacklisted(info.getName())) {
                continue;
            }
            try {
                MediaCodecInfo.CodecCapabilities caps = info.getCapabilitiesForType(mimeType);
                if (caps != null && caps.isFormatSupported(format)) {
                    return true;
                }
            } catch (IllegalArgumentException ignored) {
                // Unsupported mime/format combination on this codec entry
            }
        }
        return false;
    }

    public static boolean isVideoFormatSupported(String rawMimeType, int width, int height, float frameRate) {
        if (rawMimeType == null || rawMimeType.trim().isEmpty()) {
            return false;
        }
        String mimeType = rawMimeType.trim().toLowerCase(Locale.US);
        MediaFormat format = MediaFormat.createVideoFormat(mimeType, Math.max(16, width), Math.max(16, height));
        if (frameRate > 0f) {
            format.setFloat(MediaFormat.KEY_FRAME_RATE, frameRate);
        }
        return isFormatSupported(mimeType, format);
    }

    public static boolean isSwFallbackOk(String rawMimeType) {
        if (rawMimeType == null) {
            return false;
        }
        return SW_FALLBACK_OK_MIMES.contains(rawMimeType.trim().toLowerCase(Locale.US));
    }

    public static String resolveEngine(String rawMimeType, boolean isHdr, boolean isAnime) {
        String mime = rawMimeType == null ? "" : rawMimeType.trim().toLowerCase(Locale.US);
        if (isHdr) {
            return "EXOPLAYER";
        }
        if (isAnime) {
            return "LIBMPV";
        }
        if (LIBMPV_ONLY_MIMES.contains(mime)) {
            return "LIBMPV";
        }
        if (!mime.isEmpty() && !hasHardwareDecoder(mime) && !isSwFallbackOk(mime)) {
            return "LIBMPV";
        }
        return "EXOPLAYER";
    }

    public static List<String> getSupportedMimeTypes() {
        List<String> keys = new ArrayList<>(SUPPORTED_MIME_TYPES.keySet());
        Collections.sort(keys);
        return keys;
    }

    public static JSObject getCapabilitiesSnapshot() {
        JSObject result = new JSObject();
        JSObject decodersByMime = new JSObject();
        JSArray hardwareMimeList = new JSArray();
        JSArray softwareMimeList = new JSArray();

        for (String mime : getSupportedMimeTypes()) {
            List<MediaCodecInfo> infos = SUPPORTED_MIME_TYPES.get(mime);
            if (infos == null) continue;
            JSArray entries = new JSArray();
            boolean anyHw = false;
            boolean anySw = false;

            for (MediaCodecInfo info : infos) {
                boolean hw = isHardwareCodecInfo(info);
                boolean sw = isSoftwareOnlyCodecInfo(info);
                boolean blacklisted = PineappleMediaCodecSelector.isCodecBlacklisted(info.getName());
                if (!blacklisted) {
                    if (hw) anyHw = true;
                    if (sw) anySw = true;
                }
                JSObject item = new JSObject();
                item.put("name", info.getName());
                item.put("hardwareAccelerated", hw);
                item.put("softwareOnly", sw);
                item.put("blacklisted", blacklisted);
                entries.put(item);
            }

            decodersByMime.put(mime, entries);
            if (anyHw) hardwareMimeList.put(mime);
            if (anySw) softwareMimeList.put(mime);
        }

        JSArray blacklistedArr = new JSArray();
        for (String b : PineappleMediaCodecSelector.getBlacklistedCodecs()) {
            blacklistedArr.put(b);
        }

        result.put("initialized", initialized);
        result.put("sdkInt", Build.VERSION.SDK_INT);
        result.put("hardwareMimeTypes", hardwareMimeList);
        result.put("softwareMimeTypes", softwareMimeList);
        result.put("decodersByMime", decodersByMime);
        result.put("blacklistedCodecs", blacklistedArr);
        result.put("hasH264Hardware", hasHardwareDecoder("video/avc"));
        result.put("hasHevcHardware", hasHardwareDecoder("video/hevc"));
        result.put("hasVp9Hardware", hasHardwareDecoder("video/x-vnd.on2.vp9"));
        result.put("hasAv1Hardware", hasHardwareDecoder("video/av01"));
        result.put("hasDolbyVisionHardware", hasHardwareDecoder("video/dolby-vision"));
        result.put("hasAc3Decoder", hasHardwareDecoder("audio/ac3") || hasSoftwareDecoder("audio/ac3"));
        result.put("hasEac3Decoder", hasHardwareDecoder("audio/eac3") || hasSoftwareDecoder("audio/eac3"));
        return result;
    }
}
