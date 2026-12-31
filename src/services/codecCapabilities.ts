import { registerPlugin } from '@capacitor/core';
import { isAndroidNativeApp } from './androidNative.js';
import { AddonStreamItem } from '../types/index.js';
import { extractStreamDisplayFilename, inspectStreamCodecHints } from '../utils/streamUrlResolver.js';

export interface NativeDecoderEntry {
  name: string;
  hardwareAccelerated: boolean;
  softwareOnly: boolean;
  blacklisted: boolean;
}

export interface DeviceCodecCapabilities {
  initialized: boolean;
  platform: 'android-native' | 'web';
  sdkInt?: number;
  hardwareMimeTypes: string[];
  softwareMimeTypes: string[];
  blacklistedCodecs: string[];
  hasH264Hardware: boolean;
  hasHevcHardware: boolean;
  hasVp9Hardware: boolean;
  hasAv1Hardware: boolean;
  hasDolbyVisionHardware: boolean;
  hasAc3Decoder: boolean;
  hasEac3Decoder: boolean;
  decodersByMime: Record<string, NativeDecoderEntry[]>;
}

interface CodecCapabilitiesPluginInterface {
  getCapabilities(): Promise<Omit<DeviceCodecCapabilities, 'platform'>>;
  hasHardwareDecoder(options: { mimeType: string }): Promise<{
    mimeType: string;
    hasHardwareDecoder: boolean;
    hasSoftwareDecoder: boolean;
    swFallbackOk: boolean;
  }>;
  isFormatSupported(options: {
    mimeType: string;
    width?: number;
    height?: number;
    frameRate?: number;
  }): Promise<{ mimeType: string; supported: boolean }>;
  resolveEngine(options: {
    mimeType: string;
    isHdr: boolean;
    isAnime: boolean;
  }): Promise<{ engine: 'EXOPLAYER' | 'LIBMPV' }>;
  setBlacklistedCodecs(options: { codecs: string[] }): Promise<{ blacklistedCodecs: string[] }>;
  getBlacklistedCodecs(): Promise<{ blacklistedCodecs: string[] }>;
}

const CodecCapabilitiesNative = registerPlugin<CodecCapabilitiesPluginInterface>('CodecCapabilities');

const WEB_CODEC_PROBES: Array<{
  canonicalMime: string;
  mseContentType: string;
  webCodec?: string;
  kind: 'video' | 'audio';
}> = [
  {
    canonicalMime: 'video/avc',
    mseContentType: 'video/mp4; codecs="avc1.640028"',
    webCodec: 'avc1.640028',
    kind: 'video'
  },
  {
    canonicalMime: 'video/hevc',
    mseContentType: 'video/mp4; codecs="hvc1.1.6.L93.B0"',
    webCodec: 'hvc1.1.6.L93.B0',
    kind: 'video'
  },
  {
    canonicalMime: 'video/x-vnd.on2.vp9',
    mseContentType: 'video/webm; codecs="vp9"',
    webCodec: 'vp09.00.41.08',
    kind: 'video'
  },
  {
    canonicalMime: 'video/av01',
    mseContentType: 'video/mp4; codecs="av01.0.08M.08"',
    webCodec: 'av01.0.08M.08',
    kind: 'video'
  },
  {
    canonicalMime: 'video/dolby-vision',
    mseContentType: 'video/mp4; codecs="dvh1.05.06"',
    webCodec: 'dvh1.05.06',
    kind: 'video'
  },
  {
    canonicalMime: 'audio/mp4a-latm',
    mseContentType: 'audio/mp4; codecs="mp4a.40.2"',
    webCodec: 'mp4a.40.2',
    kind: 'audio'
  },
  {
    canonicalMime: 'audio/ac3',
    mseContentType: 'audio/mp4; codecs="ac-3"',
    kind: 'audio'
  },
  {
    canonicalMime: 'audio/eac3',
    mseContentType: 'audio/mp4; codecs="ec-3"',
    kind: 'audio'
  }
];

let cachedCapabilities: DeviceCodecCapabilities | null = null;
let initPromise: Promise<DeviceCodecCapabilities> | null = null;
let runtimeBlacklist = new Set<string>();

function createEmptyCapabilities(platform: 'android-native' | 'web'): DeviceCodecCapabilities {
  return {
    initialized: false,
    platform,
    hardwareMimeTypes: [],
    softwareMimeTypes: [],
    blacklistedCodecs: Array.from(runtimeBlacklist),
    hasH264Hardware: true,
    hasHevcHardware: false,
    hasVp9Hardware: false,
    hasAv1Hardware: false,
    hasDolbyVisionHardware: false,
    hasAc3Decoder: false,
    hasEac3Decoder: false,
    decodersByMime: {}
  };
}

function checkSyncWebCodecHint(mseContentType: string): boolean {
  if (typeof MediaSource !== 'undefined' && typeof MediaSource.isTypeSupported === 'function') {
    try {
      if (MediaSource.isTypeSupported(mseContentType)) return true;
    } catch {}
  }
  if (typeof document !== 'undefined') {
    try {
      const video = document.createElement('video');
      const res = video.canPlayType(mseContentType);
      return res === 'probably' || res === 'maybe';
    } catch {}
  }
  return false;
}

async function probeWebCapabilities(): Promise<DeviceCodecCapabilities> {
  if (typeof window === 'undefined') {
    return {
      ...createEmptyCapabilities('web'),
      initialized: true
    };
  }

  const hardwareMimes = new Set<string>();
  const softwareMimes = new Set<string>();
  const decodersByMime: Record<string, NativeDecoderEntry[]> = {};

  await Promise.all(
    WEB_CODEC_PROBES.map(async probe => {
      let supported = false;
      let hardware = false;

      if (probe.webCodec) {
        try {
          if (probe.kind === 'video' && typeof (window as any).VideoDecoder?.isConfigSupported === 'function') {
            const wc = await (window as any).VideoDecoder.isConfigSupported({
              codec: probe.webCodec,
              codedWidth: 1920,
              codedHeight: 1080,
              hardwareAcceleration: 'prefer-hardware'
            });
            if (wc?.supported) {
              supported = true;
              hardware = true;
            }
          } else if (probe.kind === 'audio' && typeof (window as any).AudioDecoder?.isConfigSupported === 'function') {
            const ac = await (window as any).AudioDecoder.isConfigSupported({
              codec: probe.webCodec,
              numberOfChannels: 2,
              sampleRate: 48000
            });
            if (ac?.supported) {
              supported = true;
            }
          }
        } catch {}
      }

      if (typeof navigator !== 'undefined' && navigator.mediaCapabilities?.decodingInfo) {
        try {
          const cfg: MediaDecodingConfiguration =
            probe.kind === 'video'
              ? {
                  type: 'media-source',
                  video: {
                    contentType: probe.mseContentType,
                    width: 1920,
                    height: 1080,
                    bitrate: 5_000_000,
                    framerate: 30
                  }
                }
              : {
                  type: 'media-source',
                  audio: {
                    contentType: probe.mseContentType,
                    channels: '2',
                    bitrate: 192_000,
                    samplerate: 48_000
                  }
                };
          const info = await navigator.mediaCapabilities.decodingInfo(cfg);
          if (info.supported) {
            supported = true;
            if (info.powerEfficient) hardware = true;
          }
        } catch {}
      }

      if (!supported) {
        supported = checkSyncWebCodecHint(probe.mseContentType);
      }

      if (supported) {
        if (hardware) {
          hardwareMimes.add(probe.canonicalMime);
        } else {
          softwareMimes.add(probe.canonicalMime);
        }
        decodersByMime[probe.canonicalMime] = [
          {
            name: hardware ? 'browser.hardware.decoder' : 'browser.software.decoder',
            hardwareAccelerated: hardware,
            softwareOnly: !hardware,
            blacklisted: false
          }
        ];
      }
    })
  );

  return {
    initialized: true,
    platform: 'web',
    hardwareMimeTypes: Array.from(hardwareMimes).sort(),
    softwareMimeTypes: Array.from(softwareMimes).sort(),
    blacklistedCodecs: Array.from(runtimeBlacklist),
    hasH264Hardware: hardwareMimes.has('video/avc'),
    hasHevcHardware: hardwareMimes.has('video/hevc'),
    hasVp9Hardware: hardwareMimes.has('video/x-vnd.on2.vp9'),
    hasAv1Hardware: hardwareMimes.has('video/av01'),
    hasDolbyVisionHardware: hardwareMimes.has('video/dolby-vision'),
    hasAc3Decoder: hardwareMimes.has('audio/ac3') || softwareMimes.has('audio/ac3'),
    hasEac3Decoder: hardwareMimes.has('audio/eac3') || softwareMimes.has('audio/eac3'),
    decodersByMime
  };
}

/**
 * Probes and caches device codec capabilities once at startup.
 * On Android native, queries android.media.MediaCodecList via CodecCapabilitiesPlugin.
 * On Web, uses WebCodecs + MediaCapabilities + MediaSource.
 */
export async function initDeviceCodecCache(): Promise<DeviceCodecCapabilities> {
  if (cachedCapabilities?.initialized) {
    return cachedCapabilities;
  }
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    if (isAndroidNativeApp()) {
      try {
        const nativeCaps = await CodecCapabilitiesNative.getCapabilities();
        if (nativeCaps && typeof nativeCaps === 'object') {
          cachedCapabilities = {
            ...createEmptyCapabilities('android-native'),
            ...nativeCaps,
            platform: 'android-native',
            initialized: Boolean(nativeCaps.initialized ?? true)
          };
          return cachedCapabilities;
        }
      } catch {
        // Fall back to WebView capability probing if native plugin unavailable
      }
    }

    const webCaps = await probeWebCapabilities();
    cachedCapabilities = webCaps;
    return webCaps;
  })();

  try {
    return await initPromise;
  } finally {
    initPromise = null;
  }
}

export function getCachedDeviceCodecCapabilities(): DeviceCodecCapabilities {
  if (cachedCapabilities) {
    return cachedCapabilities;
  }
  if (typeof window === 'undefined') {
    return createEmptyCapabilities('web');
  }
  // Synchronous first-pass estimate prior to async MediaCapabilities resolution
  const hwMimes: string[] = [];
  const swMimes: string[] = [];
  if (checkSyncWebCodecHint('video/mp4; codecs="avc1.640028"')) hwMimes.push('video/avc');
  if (checkSyncWebCodecHint('video/mp4; codecs="hvc1.1.6.L93.B0"')) hwMimes.push('video/hevc');
  if (checkSyncWebCodecHint('video/webm; codecs="vp9"')) hwMimes.push('video/x-vnd.on2.vp9');
  if (checkSyncWebCodecHint('video/mp4; codecs="av01.0.08M.08"')) hwMimes.push('video/av01');
  if (checkSyncWebCodecHint('video/mp4; codecs="dvh1.05.06"')) hwMimes.push('video/dolby-vision');
  if (checkSyncWebCodecHint('audio/mp4; codecs="ac-3"')) swMimes.push('audio/ac3');
  if (checkSyncWebCodecHint('audio/mp4; codecs="ec-3"')) swMimes.push('audio/eac3');

  return {
    initialized: false,
    platform: isAndroidNativeApp() ? 'android-native' : 'web',
    hardwareMimeTypes: hwMimes,
    softwareMimeTypes: swMimes,
    blacklistedCodecs: Array.from(runtimeBlacklist),
    hasH264Hardware: hwMimes.includes('video/avc'),
    hasHevcHardware: hwMimes.includes('video/hevc'),
    hasVp9Hardware: hwMimes.includes('video/x-vnd.on2.vp9'),
    hasAv1Hardware: hwMimes.includes('video/av01'),
    hasDolbyVisionHardware: hwMimes.includes('video/dolby-vision'),
    hasAc3Decoder: swMimes.includes('audio/ac3'),
    hasEac3Decoder: swMimes.includes('audio/eac3'),
    decodersByMime: {}
  };
}

export function hasDeviceHardwareDecoder(mimeType: string): boolean {
  const mime = String(mimeType || '').trim().toLowerCase();
  if (!mime) return false;
  const caps = getCachedDeviceCodecCapabilities();
  const entries = caps.decodersByMime?.[mime];
  if (Array.isArray(entries) && entries.length > 0) {
    return entries.some(
      d =>
        d.hardwareAccelerated &&
        !d.blacklisted &&
        !runtimeBlacklist.has(String(d.name || '').toLowerCase())
    );
  }
  return caps.hardwareMimeTypes.includes(mime);
}

export async function checkDeviceFormatSupported(
  mimeType: string,
  width = 1920,
  height = 1080,
  frameRate = 30
): Promise<boolean> {
  const mime = String(mimeType || '').trim().toLowerCase();
  if (!mime) return false;
  if (isAndroidNativeApp()) {
    try {
      const res = await CodecCapabilitiesNative.isFormatSupported({
        mimeType: mime,
        width,
        height,
        frameRate
      });
      return Boolean(res?.supported);
    } catch {}
  }
  const probe = WEB_CODEC_PROBES.find(p => p.canonicalMime === mime);
  if (!probe) return false;
  if (typeof navigator !== 'undefined' && navigator.mediaCapabilities?.decodingInfo && probe.kind === 'video') {
    try {
      const info = await navigator.mediaCapabilities.decodingInfo({
        type: 'media-source',
        video: {
          contentType: probe.mseContentType,
          width,
          height,
          bitrate: width >= 3840 ? 15_000_000 : 5_000_000,
          framerate: frameRate
        }
      });
      return Boolean(info.supported);
    } catch {}
  }
  return checkSyncWebCodecHint(probe.mseContentType);
}

export async function updateBlacklistedMediaCodecs(codecs: string[]): Promise<string[]> {
  const cleaned = codecs
    .map(c => String(c || '').trim().toLowerCase())
    .filter(Boolean);
  runtimeBlacklist = new Set(cleaned);

  if (isAndroidNativeApp()) {
    try {
      const res = await CodecCapabilitiesNative.setBlacklistedCodecs({ codecs: cleaned });
      cachedCapabilities = null;
      await initDeviceCodecCache();
      return res?.blacklistedCodecs || cleaned;
    } catch {}
  }
  if (cachedCapabilities) {
    cachedCapabilities = {
      ...cachedCapabilities,
      blacklistedCodecs: cleaned
    };
  }
  return cleaned;
}

export const CodecCache = {
  init: initDeviceCodecCache,
  hasHardwareDecoder: hasDeviceHardwareDecoder,
  isFormatSupported: checkDeviceFormatSupported,
  getCapabilities: getCachedDeviceCodecCapabilities
};

export const MyMediaCodecSelector = {
  get blacklistedCodecs(): Set<string> {
    return new Set(runtimeBlacklist);
  },
  setBlacklistedCodecs: updateBlacklistedMediaCodecs,
  getBlacklistedCodecs(): string[] {
    return Array.from(runtimeBlacklist);
  },
  isCodecBlacklisted(codecName: string): boolean {
    const clean = String(codecName || '').trim().toLowerCase();
    return Boolean(clean && runtimeBlacklist.has(clean));
  }
};

/**
 * Normalizes stream metadata / container filename into a canonical Android/W3C video MIME type.
 */
export function normalizeStreamVideoMimeType(
  stream?: Partial<AddonStreamItem> | null,
  rawUrl?: string
): string {
  const targetUrl = String(rawUrl || stream?.directUrl || stream?.url || '').trim();
  const displayName = extractStreamDisplayFilename(targetUrl) || '';
  const combined = `${stream?.videoCodec || ''} ${stream?.name || ''} ${stream?.title || ''} ${stream?.filename || ''} ${(stream?.behaviorHints as any)?.filename || ''} ${displayName} ${targetUrl}`.toLowerCase();

  if (/\.(avi|divx)(?:$|[?#&])/i.test(combined) || /\bdivx\b|\bxvid\b/.test(combined)) {
    return 'video/x-avi';
  }
  if (/\.(wmv|asf)(?:$|[?#&])/i.test(combined) || /\bwmv[123]?\b|\bvc-?1\b/.test(combined)) {
    return 'video/x-ms-wmv';
  }
  if (/\.ogv(?:$|[?#&])/i.test(combined) || /\btheora\b/.test(combined)) {
    return 'video/x-theora';
  }

  const hints = inspectStreamCodecHints(stream, targetUrl);
  if (hints.hasDolbyVision) {
    return 'video/dolby-vision';
  }
  if (hints.hasHevcHint || /\b(hevc|h\.?265|x265|hvc1|hev1)\b/i.test(combined)) {
    return 'video/hevc';
  }
  if (/\b(av01|av1)\b/i.test(combined)) {
    return 'video/av01';
  }
  if (/\b(vp9|vp09)\b/i.test(combined)) {
    return 'video/x-vnd.on2.vp9';
  }
  if (/\b(vp8|vp08)\b/i.test(combined)) {
    return 'video/x-vnd.on2.vp8';
  }
  if (/\b(avc|h\.?264|x264|avc1)\b/i.test(combined)) {
    return 'video/avc';
  }
  return 'video/avc';
}
