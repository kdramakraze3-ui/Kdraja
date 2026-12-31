/**
 * Pineapple+ Open-Source VLC / VideoLAN & FFmpeg Codec Engine
 *
 * Integrates open-source multimedia codecs and playback primitives from the VideoLAN/VLC & FFmpeg ecosystem:
 * - @ffmpeg/ffmpeg + @ffmpeg/util (WebAssembly libavcodec, libavformat, libswresample, x264, dav1d, ac3, eac3, dts, matroska)
 * - mpegts.js (Open-source MPEG-TS / M2TS / FLV browser MSE remuxer)
 * - hls.js & dashjs (Adaptive HLS & MPEG-DASH engines)
 * - W3C WebCodecs API (VideoDecoder / AudioDecoder) & MediaCapabilities hardware probing
 * - Web Audio API VLC DSP Chain (200% Software Preamp Boost, 10-Band Graphic Equalizer, Night Mode DRC)
 * - VLC Video Adjustments (Brightness, Contrast, Saturation, Hue, Aspect/Crop, Snapshot, Frame Step)
 */

import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import mpegts from 'mpegts.js';
import Hls from 'hls.js';
import * as dashjs from 'dashjs';
import { apiFetch } from '../services/embeddedLocalServer.js';

export type VlcCodecCategory = 'video' | 'audio' | 'container' | 'subtitle';

export interface VlcCodecDescriptor {
  id: string;
  name: string;
  category: VlcCodecCategory;
  ffmpegId: string;
  githubRepo: string;
  mimeType?: string;
  webCodecsString?: string;
  browserNative: boolean;
  browserHardware: boolean;
  inBrowserWasm: boolean;
  serverLibav: boolean;
  engineLabel: string;
  description: string;
}

export interface ServerCodecInventory {
  ffmpegAvailable: boolean;
  serverless: boolean;
  h264Encoder: string | null;
  supportsHttps: boolean;
  decoders: string[];
}

export interface VlcFullCodecReport {
  timestamp: string;
  webCodecsAvailable: boolean;
  hlsSupported: boolean;
  dashSupported: boolean;
  mpegtsSupported: boolean;
  wasmLoaded: boolean;
  serverInventory: ServerCodecInventory;
  codecs: VlcCodecDescriptor[];
  summary: {
    total: number;
    browserNativeCount: number;
    wasmCount: number;
    serverCount: number;
  };
}

export interface VlcVideoFilterState {
  brightness: number; // 50 - 180 (default 100)
  contrast: number; // 50 - 180 (default 100)
  saturation: number; // 0 - 200 (default 100)
  hue: number; // -180 - 180 (default 0)
  aspectMode: 'contain' | 'cover' | 'fill' | '16:9' | '21:9' | '4:3' | '16:10';
}

export const DEFAULT_VLC_VIDEO_FILTERS: VlcVideoFilterState = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  hue: 0,
  aspectMode: 'contain'
};

export const VLC_EQ_BANDS = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000] as const;

export const VLC_EQ_PRESETS: Record<string, { label: string; gains: number[]; compressor?: boolean }> = {
  flat: { label: 'Flat', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], compressor: false },
  cinema: { label: 'Cinema', gains: [4, 3, 1, 0, -1, 1, 2, 3, 3, 2], compressor: false },
  voice: { label: 'Voice Clarity', gains: [-3, -2, 1, 4, 5, 4, 2, 0, -1, -2], compressor: true },
  bass: { label: 'Bass Boost', gains: [7, 6, 4, 2, 0, 0, 0, 1, 1, 1], compressor: false },
  night: { label: 'Night Mode (DRC)', gains: [-4, -2, 1, 3, 4, 3, 1, -1, -2, -3], compressor: true },
  anime: { label: 'Anime / OST', gains: [2, 2, 1, 1, 2, 3, 3, 2, 2, 1], compressor: false },
  headphones: { label: 'Headphones', gains: [3, 5, 2, -1, 0, 1, 3, 4, 5, 4], compressor: false },
  live: { label: 'Live Concert', gains: [-2, 0, 2, 3, 3, 3, 2, 2, 1, 1], compressor: false }
};

export function buildVlcVideoFilterCss(filters: VlcVideoFilterState): string {
  const parts: string[] = [];
  if (filters.brightness !== 100) parts.push(`brightness(${filters.brightness}%)`);
  if (filters.contrast !== 100) parts.push(`contrast(${filters.contrast}%)`);
  if (filters.saturation !== 100) parts.push(`saturate(${filters.saturation}%)`);
  if (filters.hue !== 0) parts.push(`hue-rotate(${filters.hue}deg)`);
  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function getVlcAspectStyle(aspectMode: VlcVideoFilterState['aspectMode']): {
  objectFit: 'contain' | 'cover' | 'fill';
  aspectRatio?: string;
} {
  switch (aspectMode) {
    case 'cover':
      return { objectFit: 'cover' };
    case 'fill':
      return { objectFit: 'fill' };
    case '16:9':
      return { objectFit: 'fill', aspectRatio: '16 / 9' };
    case '21:9':
      return { objectFit: 'fill', aspectRatio: '21 / 9' };
    case '4:3':
      return { objectFit: 'fill', aspectRatio: '4 / 3' };
    case '16:10':
      return { objectFit: 'fill', aspectRatio: '16 / 10' };
    case 'contain':
    default:
      return { objectFit: 'contain' };
  }
}

export function captureVideoSnapshot(videoEl: HTMLVideoElement | null, title = 'pineapple-snapshot'): boolean {
  if (!videoEl || videoEl.videoWidth <= 0 || videoEl.videoHeight <= 0) return false;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = videoEl.videoWidth;
    canvas.height = videoEl.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    const safeName = title.replace(/[^a-z0-9-_]+/gi, '_').slice(0, 48) || 'snapshot';
    const ts = Math.floor(videoEl.currentTime || 0);
    a.href = dataUrl;
    a.download = `${safeName}_${ts}s.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } catch {
    return false;
  }
}

// ============================================================================
// VLC Open-Source Codec Catalog (VideoLAN / FFmpeg / Xiph / libass / MSE)
// ============================================================================

interface RawCodecSpec {
  id: string;
  name: string;
  category: VlcCodecCategory;
  ffmpegId: string;
  githubRepo: string;
  mimeType?: string;
  webCodecsString?: string;
  inBrowserWasm: boolean;
  engineLabel: string;
  description: string;
}

const VLC_CODEC_CATALOG: RawCodecSpec[] = [
  // Video Codecs
  {
    id: 'h264',
    name: 'H.264 / AVC (x264)',
    category: 'video',
    ffmpegId: 'h264',
    githubRepo: 'https://github.com/videolan/x264',
    mimeType: 'video/mp4; codecs="avc1.640028"',
    webCodecsString: 'avc1.640028',
    inBrowserWasm: true,
    engineLabel: 'Hardware + libavcodec WASM',
    description: 'Universal HD/4K video codec powered by VideoLAN x264 & FFmpeg libavcodec.'
  },
  {
    id: 'hevc',
    name: 'H.265 / HEVC (8-bit & 10-bit)',
    category: 'video',
    ffmpegId: 'hevc',
    githubRepo: 'https://github.com/videolan/vlc',
    mimeType: 'video/mp4; codecs="hvc1.1.6.L93.B0"',
    webCodecsString: 'hvc1.1.6.L93.B0',
    inBrowserWasm: true,
    engineLabel: 'GPU HW / FFmpeg WASM',
    description: 'High-efficiency 4K HDR codec with fallback transcoding via FFmpeg/VLC engine.'
  },
  {
    id: 'av1',
    name: 'AV1 (VideoLAN dav1d)',
    category: 'video',
    ffmpegId: 'av1',
    githubRepo: 'https://github.com/videolan/dav1d',
    mimeType: 'video/mp4; codecs="av01.0.08M.08"',
    webCodecsString: 'av01.0.08M.08',
    inBrowserWasm: true,
    engineLabel: 'VideoLAN dav1d / WebCodecs',
    description: 'Next-gen royalty-free codec decoded by VideoLAN dav1d.'
  },
  {
    id: 'vp9',
    name: 'VP9 / WebM',
    category: 'video',
    ffmpegId: 'vp9',
    githubRepo: 'https://github.com/FFmpeg/FFmpeg',
    mimeType: 'video/webm; codecs="vp09.00.10.08"',
    webCodecsString: 'vp09.00.10.08',
    inBrowserWasm: true,
    engineLabel: 'Browser Native + libvpx',
    description: 'Open streaming codec with HDR and 4K60 support.'
  },
  {
    id: 'mpeg4',
    name: 'MPEG-4 / Xvid / DivX / WMV',
    category: 'video',
    ffmpegId: 'mpeg4',
    githubRepo: 'https://github.com/FFmpeg/FFmpeg',
    inBrowserWasm: true,
    engineLabel: 'FFmpeg WASM / Server libavcodec',
    description: 'Legacy AVI/WMV video codecs decoded via FFmpeg/VLC libavcodec.'
  },

  // Audio Codecs
  {
    id: 'aac',
    name: 'AAC-LC / HE-AAC',
    category: 'audio',
    ffmpegId: 'aac',
    githubRepo: 'https://github.com/FFmpeg/FFmpeg',
    mimeType: 'audio/mp4; codecs="mp4a.40.2"',
    webCodecsString: 'mp4a.40.2',
    inBrowserWasm: true,
    engineLabel: 'Native + FFmpeg AAC',
    description: 'Primary multichannel and stereo streaming audio codec.'
  },
  {
    id: 'ac3',
    name: 'Dolby Digital (AC-3 5.1)',
    category: 'audio',
    ffmpegId: 'ac3',
    githubRepo: 'https://github.com/videolan/vlc',
    mimeType: 'audio/mp4; codecs="ac-3"',
    webCodecsString: 'ac-3',
    inBrowserWasm: true,
    engineLabel: 'VLC liba52 / FFmpeg WASM',
    description: '5.1 theatrical surround decoded by liba52/FFmpeg into browser stereo/multichannel.'
  },
  {
    id: 'eac3',
    name: 'Dolby Digital Plus (E-AC-3 / DDP)',
    category: 'audio',
    ffmpegId: 'eac3',
    githubRepo: 'https://github.com/FFmpeg/FFmpeg',
    mimeType: 'audio/mp4; codecs="ec-3"',
    webCodecsString: 'ec-3',
    inBrowserWasm: true,
    engineLabel: 'FFmpeg libavcodec / WASM',
    description: 'Streaming DDP 5.1 / Atmos bed automatically decoded for universal browser audio.'
  },
  {
    id: 'dts',
    name: 'DTS / DTS-HD MA (libdca)',
    category: 'audio',
    ffmpegId: 'dca',
    githubRepo: 'https://github.com/videolan/libdca',
    mimeType: 'audio/mp4; codecs="dts"',
    inBrowserWasm: true,
    engineLabel: 'VideoLAN libdca / FFmpeg WASM',
    description: 'Blu-ray surround codec powered by VideoLAN libdca & FFmpeg dca decoder.'
  },
  {
    id: 'truehd',
    name: 'Dolby TrueHD / MLP',
    category: 'audio',
    ffmpegId: 'truehd',
    githubRepo: 'https://github.com/FFmpeg/FFmpeg',
    mimeType: 'audio/mp4; codecs="mlpa"',
    inBrowserWasm: true,
    engineLabel: 'FFmpeg libavcodec / LibVLC',
    description: 'Lossless 7.1 Blu-ray master audio decoded via FFmpeg or passed to native VLC.'
  },
  {
    id: 'opus',
    name: 'Opus (Xiph.org)',
    category: 'audio',
    ffmpegId: 'opus',
    githubRepo: 'https://github.com/xiph/opus',
    mimeType: 'audio/webm; codecs="opus"',
    webCodecsString: 'opus',
    inBrowserWasm: true,
    engineLabel: 'Native + libopus',
    description: 'Ultra-high fidelity open audio codec.'
  },
  {
    id: 'flac',
    name: 'FLAC Lossless',
    category: 'audio',
    ffmpegId: 'flac',
    githubRepo: 'https://github.com/xiph/flac',
    mimeType: 'audio/flac',
    webCodecsString: 'flac',
    inBrowserWasm: true,
    engineLabel: 'Native + libFLAC',
    description: 'Bit-perfect lossless audio compression.'
  },

  // Containers & Demuxers
  {
    id: 'mkv',
    name: 'Matroska (MKV / MKA)',
    category: 'container',
    ffmpegId: 'matroska',
    githubRepo: 'https://github.com/videolan/vlc',
    mimeType: 'video/x-matroska',
    inBrowserWasm: true,
    engineLabel: 'FFmpeg WASM + Server Demuxer',
    description: 'Multi-track video, audio, and embedded subtitle container.'
  },
  {
    id: 'mpegts',
    name: 'MPEG-TS / M2TS / FLV',
    category: 'container',
    ffmpegId: 'mpegts',
    githubRepo: 'https://github.com/xqq/mpegts.js',
    mimeType: 'video/mp2t',
    inBrowserWasm: true,
    engineLabel: 'mpegts.js Browser MSE',
    description: 'Direct in-browser MPEG-TS & FLV remuxing to fMP4 with zero server load.'
  },
  {
    id: 'hls-dash',
    name: 'HLS (M3U8) & MPEG-DASH (MPD)',
    category: 'container',
    ffmpegId: 'hls',
    githubRepo: 'https://github.com/video-dev/hls.js',
    mimeType: 'application/vnd.apple.mpegurl',
    inBrowserWasm: true,
    engineLabel: 'hls.js + dash.js MSE',
    description: 'Adaptive bitrate streaming with multi-audio and subtitle manifest rewriting.'
  },
  {
    id: 'avi-wmv',
    name: 'AVI / ASF / WMV / MOV',
    category: 'container',
    ffmpegId: 'avi',
    githubRepo: 'https://github.com/FFmpeg/FFmpeg',
    inBrowserWasm: true,
    engineLabel: 'FFmpeg WASM libavformat',
    description: 'Legacy container demuxing via FFmpeg libavformat.'
  },

  // Subtitle Engines
  {
    id: 'ass-ssa',
    name: 'ASS / SSA / SRT / WebVTT (libass)',
    category: 'subtitle',
    ffmpegId: 'ass',
    githubRepo: 'https://github.com/libass/libass',
    inBrowserWasm: true,
    engineLabel: 'VTT Converter + FFmpeg Extractor',
    description: 'Embedded MKV & external subtitle extraction with real-time timing sync.'
  }
];

async function checkBrowserCodecSupport(spec: RawCodecSpec): Promise<{ supported: boolean; hardware: boolean }> {
  let supported = false;
  let hardware = false;

  if (spec.id === 'mpegts') {
    try {
      return { supported: mpegts.isSupported(), hardware: false };
    } catch {
      return { supported: false, hardware: false };
    }
  }
  if (spec.id === 'hls-dash') {
    return { supported: Hls.isSupported() || dashjs.supportsMediaSource(), hardware: true };
  }
  if (spec.id === 'ass-ssa') {
    return { supported: true, hardware: false };
  }

  // 1. Check W3C WebCodecs API first (most accurate for modern Chrome/Edge/Android WebView)
  if (spec.webCodecsString) {
    try {
      if (spec.category === 'video' && typeof (window as any).VideoDecoder?.isConfigSupported === 'function') {
        const wc = await (window as any).VideoDecoder.isConfigSupported({
          codec: spec.webCodecsString,
          codedWidth: 1920,
          codedHeight: 1080,
          hardwareAcceleration: 'prefer-hardware'
        });
        if (wc?.supported) {
          supported = true;
          hardware = true;
        }
      } else if (spec.category === 'audio' && typeof (window as any).AudioDecoder?.isConfigSupported === 'function') {
        const ac = await (window as any).AudioDecoder.isConfigSupported({
          codec: spec.webCodecsString,
          numberOfChannels: 2,
          sampleRate: 48000
        });
        if (ac?.supported) {
          supported = true;
        }
      }
    } catch {}
  }

  // 2. Check W3C MediaCapabilities API
  if (spec.mimeType && typeof navigator !== 'undefined' && navigator.mediaCapabilities?.decodingInfo) {
    try {
      const cfg: MediaDecodingConfiguration =
        spec.category === 'video'
          ? {
              type: 'media-source',
              video: {
                contentType: spec.mimeType,
                width: 1920,
                height: 1080,
                bitrate: 5000000,
                framerate: 30
              }
            }
          : {
              type: 'media-source',
              audio: {
                contentType: spec.mimeType,
                channels: '2',
                bitrate: 192000,
                samplerate: 48000
              }
            };
      if (spec.category === 'video' || spec.category === 'audio') {
        const info = await navigator.mediaCapabilities.decodingInfo(cfg);
        if (info.supported) {
          supported = true;
          if (info.powerEfficient) hardware = true;
        }
      }
    } catch {}
  }

  // 3. Fallback to MediaSource / HTMLVideoElement.canPlayType
  if (!supported && spec.mimeType) {
    try {
      if (typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported?.(spec.mimeType)) {
        supported = true;
      } else if (typeof document !== 'undefined') {
        const v = document.createElement('video');
        const res = v.canPlayType(spec.mimeType);
        if (res === 'probably' || res === 'maybe') supported = true;
      }
    } catch {}
  }

  return { supported, hardware };
}

export async function probeVlcFullCodecSuite(): Promise<VlcFullCodecReport> {
  let serverInventory: ServerCodecInventory = {
    ffmpegAvailable: false,
    serverless: typeof window !== 'undefined' && window.location.hostname.includes('vercel.app'),
    h264Encoder: null,
    supportsHttps: false,
    decoders: []
  };

  try {
    const res = await apiFetch('/api/proxy/codecs');
    if (res.ok) {
      const json = await res.json();
      if (json && typeof json === 'object') {
        serverInventory = {
          ffmpegAvailable: Boolean(json.ffmpegAvailable),
          serverless: Boolean(json.serverless),
          h264Encoder: json.h264Encoder || null,
          supportsHttps: Boolean(json.supportsHttps),
          decoders: Array.isArray(json.decoders) ? json.decoders : []
        };
      }
    }
  } catch {}

  const serverSet = new Set(serverInventory.decoders.map(d => d.toLowerCase()));

  const codecs: VlcCodecDescriptor[] = await Promise.all(
    VLC_CODEC_CATALOG.map(async spec => {
      const browser = await checkBrowserCodecSupport(spec);
      const serverHas =
        serverInventory.ffmpegAvailable &&
        (spec.category === 'container' ||
          serverSet.size === 0 ||
          serverSet.has(spec.ffmpegId) ||
          (spec.ffmpegId === 'av1' && serverSet.has('libdav1d')) ||
          (spec.ffmpegId === 'ass' && (serverSet.has('ass') || serverSet.has('subrip'))));
      return {
        id: spec.id,
        name: spec.name,
        category: spec.category,
        ffmpegId: spec.ffmpegId,
        githubRepo: spec.githubRepo,
        mimeType: spec.mimeType,
        webCodecsString: spec.webCodecsString,
        browserNative: browser.supported,
        browserHardware: browser.hardware,
        inBrowserWasm: spec.inBrowserWasm,
        serverLibav: serverHas,
        engineLabel: spec.engineLabel,
        description: spec.description
      };
    })
  );

  return {
    timestamp: new Date().toISOString(),
    webCodecsAvailable: typeof window !== 'undefined' && typeof (window as any).VideoDecoder === 'function',
    hlsSupported: Hls.isSupported(),
    dashSupported: dashjs.supportsMediaSource(),
    mpegtsSupported: (() => {
      try {
        return mpegts.isSupported();
      } catch {
        return false;
      }
    })(),
    wasmLoaded: vlcWasmEngine.isLoaded(),
    serverInventory,
    codecs,
    summary: {
      total: codecs.length,
      browserNativeCount: codecs.filter(c => c.browserNative).length,
      wasmCount: codecs.filter(c => c.inBrowserWasm).length,
      serverCount: codecs.filter(c => c.serverLibav).length
    }
  };
}

// ============================================================================
// Client-Side MPEG-TS / FLV Direct Browser Engine (mpegts.js)
// ============================================================================

export function isMpegtsDirectCandidate(url: string): 'mpegts' | 'flv' | null {
  if (!url) return null;
  const clean = url.split('?')[0].split('#')[0].toLowerCase();
  if (clean.endsWith('.flv')) return 'flv';
  if (clean.endsWith('.ts') || clean.endsWith('.m2ts') || clean.endsWith('.mts')) {
    if (!url.includes('/api/proxy/transmux-hls/')) return 'mpegts';
  }
  return null;
}

export function createMpegtsPlayer(
  videoEl: HTMLVideoElement,
  url: string,
  mediaType: 'mpegts' | 'flv'
): mpegts.Player | null {
  try {
    if (!mpegts.isSupported()) return null;
    const player = mpegts.createPlayer(
      {
        type: mediaType,
        isLive: false,
        url,
        cors: true
      },
      {
        enableWorker: false,
        enableStashBuffer: true,
        stashInitialSize: 256 * 1024,
        autoCleanupSourceBuffer: true
      }
    );
    player.attachMediaElement(videoEl);
    player.load();
    return player;
  } catch {
    return null;
  }
}

// ============================================================================
// Client-Side VLC / FFmpeg.wasm Engine (@ffmpeg/ffmpeg — single-threaded, works on Vercel!)
// ============================================================================

const FFMPEG_CORE_CDN_BASE = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';

export interface WasmTransmuxProgress {
  stage: 'loading-core' | 'downloading' | 'transmuxing' | 'ready' | 'error';
  percent: number;
  message: string;
}

class VlcWasmTransmuxEngine {
  private ffmpeg: FFmpeg | null = null;
  private loaded = false;
  private loadingPromise: Promise<boolean> | null = null;
  private logs: string[] = [];

  public isLoaded(): boolean {
    return this.loaded;
  }

  public getLogs(): string[] {
    return this.logs.slice(-30);
  }

  public async loadCore(onProgress?: (p: WasmTransmuxProgress) => void): Promise<boolean> {
    if (this.loaded && this.ffmpeg) return true;
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = (async () => {
      try {
        onProgress?.({
          stage: 'loading-core',
          percent: 10,
          message: 'Loading open-source FFmpeg/VLC WebAssembly core (libavcodec + libavformat)...'
        });

        const instance = new FFmpeg();
        instance.on('log', ({ message }) => {
          if (message) {
            this.logs.push(message);
            if (this.logs.length > 60) this.logs.shift();
          }
        });

        const coreURL = await toBlobURL(`${FFMPEG_CORE_CDN_BASE}/ffmpeg-core.js`, 'text/javascript');
        onProgress?.({
          stage: 'loading-core',
          percent: 55,
          message: 'Fetching WebAssembly codec binary (H.264, HEVC, AC-3, E-AC-3, DTS, MKV)...'
        });
        const wasmURL = await toBlobURL(`${FFMPEG_CORE_CDN_BASE}/ffmpeg-core.wasm`, 'application/wasm');

        await instance.load({ coreURL, wasmURL });
        this.ffmpeg = instance;
        this.loaded = true;

        onProgress?.({
          stage: 'ready',
          percent: 100,
          message: 'VLC/FFmpeg WebAssembly codec engine ready.'
        });
        return true;
      } catch (err: any) {
        this.loaded = false;
        this.loadingPromise = null;
        onProgress?.({
          stage: 'error',
          percent: 0,
          message: err?.message || 'Failed to load WebAssembly codec core.'
        });
        return false;
      }
    })();

    return this.loadingPromise;
  }

  /**
   * Downloads a media stream (up to maxBytes in browser memory, default 64MB preview/file)
   * and remuxes MKV/AVI/FLV/TS + AC-3/E-AC-3/DTS into browser-native fragmented MP4 + AAC.
   */
  public async transmuxUrlToBlob(
    sourceUrl: string,
    opts?: {
      forceVideoTranscode?: boolean;
      maxBytes?: number;
      onProgress?: (p: WasmTransmuxProgress) => void;
    }
  ): Promise<{ blobUrl: string; byteLength: number } | null> {
    const ok = await this.loadCore(opts?.onProgress);
    if (!ok || !this.ffmpeg) return null;

    const maxBytes = opts?.maxBytes ?? 64 * 1024 * 1024;
    const ffmpeg = this.ffmpeg;

    try {
      opts?.onProgress?.({
        stage: 'downloading',
        percent: 5,
        message: 'Fetching stream buffer for in-browser VLC/FFmpeg decoding...'
      });

      // Fetch via same-origin proxy if external HTTP(S) to avoid CORS
      const fetchTarget =
        /^https?:\/\//i.test(sourceUrl) && !sourceUrl.includes('/api/proxy/')
          ? `/api/proxy/stream?url=${encodeURIComponent(sourceUrl)}`
          : sourceUrl;

      const chunks: Uint8Array[] = [];
      let received = 0;
      const chunkSize = 16 * 1024 * 1024; // 16MB range chunks for smoother buffering
      let totalExpected = maxBytes;

      while (received < maxBytes) {
        const end = Math.min(maxBytes - 1, received + chunkSize - 1);
        const resp = await apiFetch(fetchTarget, {
          headers: { Range: `bytes=${received}-${end}` }
        });
        if (!resp.ok && resp.status !== 206) {
          if (received > 0) break;
          throw new Error(`Upstream returned HTTP ${resp.status}`);
        }
        const cr = resp.headers.get('Content-Range');
        if (cr) {
          const m = cr.match(/\/(\d+)$/);
          if (m?.[1]) {
            const total = parseInt(m[1], 10);
            if (Number.isFinite(total) && total > 0) {
              totalExpected = Math.min(maxBytes, total);
            }
          }
        }
        const buf = new Uint8Array(await resp.arrayBuffer());
        if (buf.byteLength === 0) break;
        chunks.push(buf);
        received += buf.byteLength;

        const dlPct = Math.min(98, Math.round((received / Math.max(1, totalExpected)) * 100));
        opts?.onProgress?.({
          stage: 'downloading',
          percent: dlPct,
          message: `Buffering media (${(received / (1024 * 1024)).toFixed(1)} MB / ${(totalExpected / (1024 * 1024)).toFixed(1)} MB)...`
        });

        if (resp.status === 200 || buf.byteLength < chunkSize || received >= totalExpected) {
          break;
        }
      }

      if (received === 0) {
        throw new Error('Empty media stream received.');
      }

      const merged = new Uint8Array(received);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.byteLength;
      }

      const inputName = 'input.mkv';
      const outputName = 'output.mp4';

      const progressHandler = ({ progress }: { progress: number }) => {
        const pct = Math.min(99, Math.max(1, Math.round((progress || 0) * 100)));
        opts?.onProgress?.({
          stage: 'transmuxing',
          percent: pct,
          message: `VLC/FFmpeg WASM decoding audio & remuxing container (${pct}%)...`
        });
      };
      ffmpeg.on('progress', progressHandler);

      try {
        await ffmpeg.writeFile(inputName, merged);
        opts?.onProgress?.({
          stage: 'transmuxing',
          percent: 12,
          message: 'Remuxing container & decoding AC-3/E-AC-3/DTS audio to AAC...'
        });

        const baseArgs = ['-i', inputName, '-sn', '-dn'];
        const videoArgs = opts?.forceVideoTranscode
          ? ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '26', '-pix_fmt', 'yuv420p']
          : ['-c:v', 'copy'];
        const audioArgs = ['-c:a', 'aac', '-b:a', '160k', '-ac', '2', '-ar', '48000'];
        const muxArgs = ['-movflags', '+faststart+frag_keyframe+empty_moov', '-f', 'mp4', outputName];

        let exitCode = await ffmpeg.exec([...baseArgs, ...videoArgs, ...audioArgs, ...muxArgs]);
        if (exitCode !== 0 && !opts?.forceVideoTranscode) {
          // Retry with full software H.264 transcode if stream copy failed (e.g. HEVC/VP9/MPEG4)
          opts?.onProgress?.({
            stage: 'transmuxing',
            percent: 25,
            message: 'Container requires video codec conversion; transcoding to H.264 in WASM...'
          });
          exitCode = await ffmpeg.exec([
            '-i',
            inputName,
            '-sn',
            '-dn',
            '-c:v',
            'libx264',
            '-preset',
            'ultrafast',
            '-crf',
            '27',
            '-pix_fmt',
            'yuv420p',
            ...audioArgs,
            ...muxArgs
          ]);
        }

        if (exitCode !== 0) {
          throw new Error(`FFmpeg WASM exited with code ${exitCode}`);
        }

        const outData = await ffmpeg.readFile(outputName);
        const outBytes = outData instanceof Uint8Array ? outData : new TextEncoder().encode(String(outData));
        const copyBuffer = new Uint8Array(outBytes.byteLength);
        copyBuffer.set(outBytes);
        const blob = new Blob([copyBuffer.buffer], { type: 'video/mp4' });
        const blobUrl = URL.createObjectURL(blob);

        try {
          await ffmpeg.deleteFile(inputName);
          await ffmpeg.deleteFile(outputName);
        } catch {}

        opts?.onProgress?.({
          stage: 'ready',
          percent: 100,
          message: 'In-browser VLC/FFmpeg WASM decode complete!'
        });

        return { blobUrl, byteLength: outBytes.byteLength };
      } finally {
        ffmpeg.off('progress', progressHandler);
      }
    } catch (err: any) {
      opts?.onProgress?.({
        stage: 'error',
        percent: 0,
        message: err?.message || 'In-browser WASM decode failed.'
      });
      return null;
    }
  }
}

export const vlcWasmEngine = new VlcWasmTransmuxEngine();

// ============================================================================
// VLC Web Audio API DSP Engine (200% Software Preamp + 10-Band EQ + Night DRC)
// ============================================================================

export class VlcAudioDspEngine {
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private preampGain: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private compressor: DynamicsCompressorNode | null = null;
  private attachedVideo: HTMLVideoElement | null = null;
  private active = false;

  private boostGain = 1.0; // 1.0 = 100%, up to 2.0 = 200%
  private audioDelaySec = 0; // 0 to 5.0 seconds
  private bandGains: number[] = Array(VLC_EQ_BANDS.length).fill(0);
  private compressorEnabled = false;
  private compressorLevel: 'off' | 'light' | 'medium' | 'strong' = 'off';

  public isAttached(): boolean {
    return this.active;
  }

  public ensureAttached(videoEl: HTMLVideoElement | null): boolean {
    if (!videoEl) return false;
    if (this.active && this.attachedVideo === videoEl) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }

    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return false;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      // A single video element can only be bound to one MediaElementAudioSourceNode per lifetime
      const existingNode = (videoEl as any).__pineappleVlcAudioSource as MediaElementAudioSourceNode | undefined;
      if (existingNode && existingNode.context === this.ctx) {
        this.sourceNode = existingNode;
      } else {
        this.sourceNode = this.ctx.createMediaElementSource(videoEl);
        (videoEl as any).__pineappleVlcAudioSource = this.sourceNode;
      }

      this.preampGain = this.ctx.createGain();
      this.preampGain.gain.value = this.boostGain;

      this.delayNode = this.ctx.createDelay(5.0);
      this.delayNode.delayTime.value = Math.max(0, Math.min(5, this.audioDelaySec));

      this.eqFilters = VLC_EQ_BANDS.map((freq, idx) => {
        const filter = this.ctx!.createBiquadFilter();
        filter.type = idx === 0 ? 'lowshelf' : idx === VLC_EQ_BANDS.length - 1 ? 'highshelf' : 'peaking';
        filter.frequency.value = freq;
        filter.Q.value = 1.4;
        filter.gain.value = this.bandGains[idx] || 0;
        return filter;
      });

      this.compressor = this.ctx.createDynamicsCompressor();
      this.applyCompressorParams();

      // Connect chain: source -> preamp -> delay -> eq[0..9] -> compressor -> destination
      try {
        this.sourceNode.disconnect();
      } catch {}

      let current: AudioNode = this.sourceNode;
      current.connect(this.preampGain);
      current = this.preampGain;

      current.connect(this.delayNode);
      current = this.delayNode;

      for (const f of this.eqFilters) {
        current.connect(f);
        current = f;
      }

      current.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      this.attachedVideo = videoEl;
      this.active = true;
      return true;
    } catch {
      return false;
    }
  }

  private applyCompressorParams(): void {
    if (!this.compressor || !this.ctx) return;
    const now = this.ctx.currentTime;
    const effectiveLevel =
      this.compressorLevel !== 'off'
        ? this.compressorLevel
        : this.compressorEnabled
          ? 'medium'
          : 'off';

    if (effectiveLevel === 'light') {
      this.compressor.threshold.setTargetAtTime(-18, now, 0.05);
      this.compressor.knee.setTargetAtTime(20, now, 0.05);
      this.compressor.ratio.setTargetAtTime(4, now, 0.05);
      this.compressor.attack.setTargetAtTime(0.01, now, 0.05);
      this.compressor.release.setTargetAtTime(0.25, now, 0.05);
    } else if (effectiveLevel === 'medium') {
      this.compressor.threshold.setTargetAtTime(-26, now, 0.05);
      this.compressor.knee.setTargetAtTime(24, now, 0.05);
      this.compressor.ratio.setTargetAtTime(8, now, 0.05);
      this.compressor.attack.setTargetAtTime(0.005, now, 0.05);
      this.compressor.release.setTargetAtTime(0.2, now, 0.05);
    } else if (effectiveLevel === 'strong') {
      this.compressor.threshold.setTargetAtTime(-34, now, 0.05);
      this.compressor.knee.setTargetAtTime(30, now, 0.05);
      this.compressor.ratio.setTargetAtTime(14, now, 0.05);
      this.compressor.attack.setTargetAtTime(0.003, now, 0.05);
      this.compressor.release.setTargetAtTime(0.15, now, 0.05);
    } else {
      // Transparent passthrough settings
      this.compressor.threshold.setTargetAtTime(0, now, 0.05);
      this.compressor.knee.setTargetAtTime(0, now, 0.05);
      this.compressor.ratio.setTargetAtTime(1, now, 0.05);
    }
  }

  public setVolumeBoostPercent(percent: number, videoEl?: HTMLVideoElement | null): void {
    const clamped = Math.max(0, Math.min(200, percent));
    this.boostGain = clamped / 100;
    if (videoEl && clamped > 100 && !this.active) {
      this.ensureAttached(videoEl);
    }
    if (this.preampGain && this.ctx) {
      this.preampGain.gain.setTargetAtTime(this.boostGain, this.ctx.currentTime, 0.03);
    }
  }

  public setAudioDelaySeconds(delaySec: number, videoEl?: HTMLVideoElement | null): void {
    const clamped = Math.max(0, Math.min(5, delaySec));
    this.audioDelaySec = clamped;
    if (videoEl && clamped > 0 && !this.active) {
      this.ensureAttached(videoEl);
    }
    if (this.delayNode && this.ctx) {
      this.delayNode.delayTime.setTargetAtTime(clamped, this.ctx.currentTime, 0.02);
    }
  }

  public setBandGain(bandIndex: number, gainDb: number, videoEl?: HTMLVideoElement | null): void {
    if (bandIndex < 0 || bandIndex >= VLC_EQ_BANDS.length) return;
    const clamped = Math.max(-12, Math.min(12, gainDb));
    this.bandGains[bandIndex] = clamped;
    if (videoEl && !this.active) {
      this.ensureAttached(videoEl);
    }
    const filter = this.eqFilters[bandIndex];
    if (filter && this.ctx) {
      filter.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.03);
    }
  }

  public applyPreset(presetKey: string, videoEl?: HTMLVideoElement | null): number[] {
    const preset = VLC_EQ_PRESETS[presetKey] || VLC_EQ_PRESETS.flat;
    const gains = [...preset.gains];
    this.bandGains = gains;
    this.compressorEnabled = Boolean(preset.compressor);
    this.compressorLevel = this.compressorEnabled ? 'medium' : 'off';
    if (videoEl && !this.active && (presetKey !== 'flat' || this.compressorEnabled)) {
      this.ensureAttached(videoEl);
    }
    if (this.ctx) {
      const now = this.ctx.currentTime;
      this.eqFilters.forEach((f, idx) => {
        f.gain.setTargetAtTime(gains[idx] || 0, now, 0.03);
      });
      this.applyCompressorParams();
    }
    return gains;
  }

  public setNightCompressor(
    enabledOrLevel: boolean | 'off' | 'light' | 'medium' | 'strong',
    videoEl?: HTMLVideoElement | null
  ): void {
    if (typeof enabledOrLevel === 'boolean') {
      this.compressorEnabled = enabledOrLevel;
      this.compressorLevel = enabledOrLevel ? 'medium' : 'off';
    } else {
      this.compressorLevel = enabledOrLevel;
      this.compressorEnabled = enabledOrLevel !== 'off';
    }
    if (videoEl && this.compressorEnabled && !this.active) {
      this.ensureAttached(videoEl);
    }
    this.applyCompressorParams();
  }

  public dispose(): void {
    try {
      this.preampGain?.disconnect();
      this.delayNode?.disconnect();
      this.eqFilters.forEach(f => f.disconnect());
      this.compressor?.disconnect();
    } catch {}
    this.active = false;
  }
}
