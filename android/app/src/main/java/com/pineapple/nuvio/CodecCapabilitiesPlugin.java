package com.pineapple.nuvio;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;

@CapacitorPlugin(name = "CodecCapabilities")
public class CodecCapabilitiesPlugin extends Plugin {

    @Override
    public void load() {
        CodecCache.init(getContext().getApplicationContext());
    }

    @PluginMethod
    public void getCapabilities(PluginCall call) {
        if (!CodecCache.isInitialized()) {
            CodecCache.init(getContext().getApplicationContext());
        }
        call.resolve(CodecCache.getCapabilitiesSnapshot());
    }

    @PluginMethod
    public void hasHardwareDecoder(PluginCall call) {
        if (!CodecCache.isInitialized()) {
            CodecCache.init(getContext().getApplicationContext());
        }
        String mimeType = call.getString("mimeType", "");
        JSObject ret = new JSObject();
        ret.put("mimeType", mimeType);
        ret.put("hasHardwareDecoder", CodecCache.hasHardwareDecoder(mimeType));
        ret.put("hasSoftwareDecoder", CodecCache.hasSoftwareDecoder(mimeType));
        ret.put("swFallbackOk", CodecCache.isSwFallbackOk(mimeType));
        call.resolve(ret);
    }

    @PluginMethod
    public void isFormatSupported(PluginCall call) {
        if (!CodecCache.isInitialized()) {
            CodecCache.init(getContext().getApplicationContext());
        }
        String mimeType = call.getString("mimeType", "");
        Integer width = call.getInt("width", 1920);
        Integer height = call.getInt("height", 1080);
        Double fps = call.getDouble("frameRate", 30.0);
        boolean supported = CodecCache.isVideoFormatSupported(
            mimeType,
            width != null ? width : 1920,
            height != null ? height : 1080,
            fps != null ? fps.floatValue() : 30f
        );
        JSObject ret = new JSObject();
        ret.put("mimeType", mimeType);
        ret.put("supported", supported);
        call.resolve(ret);
    }

    @PluginMethod
    public void resolveEngine(PluginCall call) {
        if (!CodecCache.isInitialized()) {
            CodecCache.init(getContext().getApplicationContext());
        }
        String mimeType = call.getString("mimeType", "");
        boolean isHdr = Boolean.TRUE.equals(call.getBoolean("isHdr", false));
        boolean isAnime = Boolean.TRUE.equals(call.getBoolean("isAnime", false));
        String engine = CodecCache.resolveEngine(mimeType, isHdr, isAnime);
        JSObject ret = new JSObject();
        ret.put("engine", engine);
        ret.put("mimeType", mimeType);
        ret.put("hasHardwareDecoder", CodecCache.hasHardwareDecoder(mimeType));
        ret.put("swFallbackOk", CodecCache.isSwFallbackOk(mimeType));
        call.resolve(ret);
    }

    @PluginMethod
    public void setBlacklistedCodecs(PluginCall call) {
        JSArray arr = call.getArray("codecs");
        List<String> codecs = new ArrayList<>();
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                try {
                    String val = arr.getString(i);
                    if (val != null && !val.trim().isEmpty()) {
                        codecs.add(val.trim());
                    }
                } catch (JSONException ignored) {}
            }
        }
        PineappleMediaCodecSelector.setBlacklistedCodecs(codecs);
        JSObject ret = new JSObject();
        JSArray active = new JSArray();
        for (String c : PineappleMediaCodecSelector.getBlacklistedCodecs()) {
            active.put(c);
        }
        ret.put("blacklistedCodecs", active);
        call.resolve(ret);
    }

    @PluginMethod
    public void getBlacklistedCodecs(PluginCall call) {
        JSObject ret = new JSObject();
        JSArray active = new JSArray();
        for (String c : PineappleMediaCodecSelector.getBlacklistedCodecs()) {
            active.put(c);
        }
        ret.put("blacklistedCodecs", active);
        call.resolve(ret);
    }
}
