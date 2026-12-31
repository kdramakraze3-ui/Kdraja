package com.pineapple.nuvio;

import androidx.annotation.Nullable;
import com.google.android.exoplayer2.mediacodec.MediaCodecInfo;
import com.google.android.exoplayer2.mediacodec.MediaCodecSelector;
import com.google.android.exoplayer2.mediacodec.MediaCodecUtil;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArraySet;

/**
 * Custom ExoPlayer MediaCodecSelector that filters out buggy/blacklisted decoders
 * and preserves healthy hardware/software decoder selection.
 */
public class MyMediaCodecSelector implements MediaCodecSelector {

    public static final Set<String> blacklistedCodecs = new CopyOnWriteArraySet<>();

    public static void setBlacklistedCodecs(@Nullable Collection<String> codecs) {
        blacklistedCodecs.clear();
        if (codecs == null) {
            return;
        }
        for (String name : codecs) {
            if (name != null && !name.trim().isEmpty()) {
                blacklistedCodecs.add(name.trim().toLowerCase(Locale.US));
            }
        }
    }

    public static void addBlacklistedCodec(@Nullable String codecName) {
        if (codecName != null && !codecName.trim().isEmpty()) {
            blacklistedCodecs.add(codecName.trim().toLowerCase(Locale.US));
        }
    }

    public static void clearBlacklistedCodecs() {
        blacklistedCodecs.clear();
    }

    public static Set<String> getBlacklistedCodecs() {
        return Collections.unmodifiableSet(new HashSet<>(blacklistedCodecs));
    }

    public static boolean isCodecBlacklisted(@Nullable String codecName) {
        if (codecName == null || codecName.trim().isEmpty()) {
            return false;
        }
        return blacklistedCodecs.contains(codecName.trim().toLowerCase(Locale.US));
    }

    @Override
    public List<MediaCodecInfo> getDecoderInfos(
        String mimeType,
        boolean requiresSecureDecoder,
        boolean requiresTunnelingDecoder
    ) throws MediaCodecUtil.DecoderQueryException {
        List<MediaCodecInfo> allDecoders = MediaCodecUtil.getDecoderInfos(
            mimeType,
            requiresSecureDecoder,
            requiresTunnelingDecoder
        );
        if (blacklistedCodecs.isEmpty() || allDecoders == null || allDecoders.isEmpty()) {
            return allDecoders;
        }
        List<MediaCodecInfo> filtered = new ArrayList<>(allDecoders.size());
        for (MediaCodecInfo info : allDecoders) {
            if (info == null) continue;
            if (!isCodecBlacklisted(info.name)) {
                filtered.add(info);
            }
        }
        return filtered;
    }

    @Nullable
    public MediaCodecInfo getDecoderInfo(
        String mimeType,
        boolean requiresSecureDecoder,
        boolean requiresTunneling
    ) throws MediaCodecUtil.DecoderQueryException {
        List<MediaCodecInfo> filtered = getDecoderInfos(
            mimeType,
            requiresSecureDecoder,
            requiresTunneling
        );
        return filtered.isEmpty() ? null : filtered.get(0);
    }

    @Nullable
    public MediaCodecInfo getPassthroughDecoderInfo() throws MediaCodecUtil.DecoderQueryException {
        return MediaCodecUtil.getDecryptOnlyDecoderInfo();
    }
}
