// Derived from NuvioMedia/NuvioTVSmart (js/core/player/playerControllerMethods-13 & engines/hlsJsEngine.js)
// Hardened HLS.js configuration, adaptive startLevel = -1 startup contract, and video starvation detector.

import type Hls from 'hls.js';
import type { HlsConfig } from 'hls.js';
import { HLS_MAX_FRAGMENTS_WITHOUT_VIDEO } from './hlsNetworkErrorPolicy.js';

export const NUVIO_HLS_FIRST_BYTE_TIMEOUT_MS = 45_000;
export const NUVIO_HLS_MANIFEST_MAX_LOAD_MS = 60_000;

export function buildNuvioHlsConfig(opts: {
  isTransmuxHls: boolean;
  initialStartPosition: number;
  loaderClass?: any;
  requestHeaders?: Record<string, string>;
}): Partial<HlsConfig> {
  const { isTransmuxHls, initialStartPosition, loaderClass, requestHeaders } = opts;
  const forbidden = new Set([
    'user-agent',
    'referer',
    'origin',
    'host',
    'cookie',
    'content-length',
    'accept-encoding'
  ]);

  const applyForwardedHeaders = (setter: (name: string, value: string) => void) => {
    if (!requestHeaders || typeof requestHeaders !== 'object') return;
    for (const [k, v] of Object.entries(requestHeaders)) {
      if (forbidden.has(k.toLowerCase())) continue;
      try {
        setter(k, String(v));
      } catch {
        // Ignore browser-restricted headers
      }
    }
  };

  return {
    enableWorker: true,
    lowLatencyMode: false,
    // Nuvio contract: wait for MANIFEST_PARSED so we force startLevel = -1 before startLoad()
    // prevents draining the short startup buffer with an immediate highest-bitrate 4K fetch.
    autoStartLoad: false,
    startPosition: initialStartPosition > 2 ? initialStartPosition : -1,
    startFragPrefetch: !isTransmuxHls,
    progressive: true,
    testBandwidth: false,
    capLevelToPlayerSize: true,
    abrEwmaDefaultEstimate: 5_000_000,
    abrEwmaFastVoD: 2,
    abrEwmaSlowVoD: 6,
    ignorePlaylistParsingErrors: true,
    ...(loaderClass ? { loader: loaderClass, fLoader: loaderClass } : {}),
    backBufferLength: isTransmuxHls ? 45 : 90,
    maxBufferLength: isTransmuxHls ? 90 : 120,
    maxMaxBufferLength: isTransmuxHls ? 180 : 300,
    maxBufferSize: isTransmuxHls ? 120 * 1000 * 1000 : 240 * 1000 * 1000,
    maxBufferHole: isTransmuxHls ? 1.5 : 0.5,
    nudgeOffset: 0.15,
    nudgeMaxRetry: isTransmuxHls ? 10 : 5,
    maxStarvationDelay: 4,
    maxLoadingDelay: 4,
    // Nuvio/Android parity retry policies: retry transient 5xx/timeouts while buffered media plays
    playlistLoadPolicy: {
      default: {
        maxTimeToFirstByteMs: isTransmuxHls ? 180_000 : NUVIO_HLS_FIRST_BYTE_TIMEOUT_MS,
        maxLoadTimeMs: isTransmuxHls ? 180_000 : 60_000,
        timeoutRetry: { maxNumRetry: 3, retryDelayMs: 500, maxRetryDelayMs: 2000 },
        errorRetry: { maxNumRetry: isTransmuxHls ? 5 : 10, retryDelayMs: 1000, maxRetryDelayMs: 6000 }
      }
    },
    manifestLoadPolicy: {
      default: {
        maxTimeToFirstByteMs: isTransmuxHls ? 180_000 : NUVIO_HLS_MANIFEST_MAX_LOAD_MS,
        maxLoadTimeMs: isTransmuxHls ? 180_000 : NUVIO_HLS_MANIFEST_MAX_LOAD_MS,
        timeoutRetry: { maxNumRetry: 3, retryDelayMs: 500, maxRetryDelayMs: 2000 },
        errorRetry: { maxNumRetry: isTransmuxHls ? 4 : 3, retryDelayMs: 1000, maxRetryDelayMs: 8000 }
      }
    },
    fragLoadPolicy: {
      default: {
        maxTimeToFirstByteMs: isTransmuxHls ? 180_000 : NUVIO_HLS_FIRST_BYTE_TIMEOUT_MS,
        maxLoadTimeMs: 180_000,
        timeoutRetry: { maxNumRetry: isTransmuxHls ? 4 : 5, retryDelayMs: 500, maxRetryDelayMs: 2000 },
        errorRetry: { maxNumRetry: isTransmuxHls ? 5 : 8, retryDelayMs: 1000, maxRetryDelayMs: 8000 }
      }
    },
    keyLoadPolicy: {
      default: {
        maxTimeToFirstByteMs: NUVIO_HLS_FIRST_BYTE_TIMEOUT_MS,
        maxLoadTimeMs: 45_000,
        timeoutRetry: { maxNumRetry: 2, retryDelayMs: 1000, maxRetryDelayMs: 20_000, backoff: 'linear' },
        errorRetry: { maxNumRetry: 8, retryDelayMs: 1000, maxRetryDelayMs: 20_000, backoff: 'linear' }
      }
    },
    xhrSetup: (xhr, url) => {
      if (!url || /^data:/i.test(url) || url.includes('/api/proxy/') || url.includes('/api/torrent')) {
        return;
      }
      applyForwardedHeaders((name, value) => xhr.setRequestHeader(name, value));
    },
    fetchSetup: (context, initParams = {}) => {
      if (!context?.url || /^data:/i.test(context.url) || context.url.includes('/api/proxy/') || context.url.includes('/api/torrent')) {
        return new Request(context.url, initParams);
      }
      const headers = new Headers(initParams.headers || {});
      applyForwardedHeaders((name, value) => headers.set(name, value));
      return new Request(context.url, { ...initParams, headers });
    }
  };
}

export interface HlsBufferMonitor {
  onBufferCodecs: (data: { video?: unknown }) => void;
  onBufferAppended: (data: { timeRanges?: { video?: { length?: number } } }) => void;
  onFragBuffered: (data: { frag?: { type?: string } }) => { videoNotBuffered: boolean; fragmentsWithoutVideo: number };
  reset: () => void;
}

// Derived from NuvioTVSmart BUFFER_CODECS + BUFFER_APPENDED + FRAG_BUFFERED check:
// Detects streams that buffer audio/container chunks without ever decoding video frames so we switch quickly instead of hanging on a black screen.
export function createHlsBufferMonitor(maxFragmentsWithoutVideo = HLS_MAX_FRAGMENTS_WITHOUT_VIDEO): HlsBufferMonitor {
  let expectsVideo = false;
  let videoBuffered = false;
  let fragmentsWithoutVideo = 0;

  return {
    onBufferCodecs(data) {
      if (data?.video) expectsVideo = true;
    },
    onBufferAppended(data) {
      if (Number(data?.timeRanges?.video?.length || 0) > 0) {
        videoBuffered = true;
      }
    },
    onFragBuffered(data) {
      if (data?.frag?.type !== 'main' || !expectsVideo || videoBuffered) {
        return { videoNotBuffered: false, fragmentsWithoutVideo };
      }
      fragmentsWithoutVideo += 1;
      return {
        videoNotBuffered: fragmentsWithoutVideo >= maxFragmentsWithoutVideo,
        fragmentsWithoutVideo
      };
    },
    reset() {
      expectsVideo = false;
      videoBuffered = false;
      fragmentsWithoutVideo = 0;
    }
  };
}

export function setNuvioHlsAudioTrack(hls: Hls | null, index: number): boolean {
  if (!hls || !Number.isFinite(index) || index < 0) return false;
  const tracks = Array.isArray(hls.audioTracks) ? hls.audioTracks : [];
  if (index >= tracks.length) return false;
  try {
    if ('nextAudioTrack' in (hls as any)) {
      (hls as any).nextAudioTrack = index;
    }
    hls.audioTrack = index;
    try {
      hls.startLoad();
    } catch {
      // Track switch was requested; startLoad is best-effort
    }
    return true;
  } catch {
    return false;
  }
}

export function setNuvioHlsSubtitleTrack(hls: Hls | null, index: number): boolean {
  if (!hls || !Number.isFinite(index)) return false;
  const tracks = Array.isArray(hls.subtitleTracks) ? hls.subtitleTracks : [];
  if (index < -1 || index >= tracks.length) return false;
  try {
    if (index < 0) {
      if ('subtitleDisplay' in hls) hls.subtitleDisplay = false;
      hls.subtitleTrack = -1;
      return true;
    }
    if ('subtitleDisplay' in hls) hls.subtitleDisplay = true;
    hls.subtitleTrack = index;
    try {
      hls.startLoad();
    } catch {}
    return true;
  } catch {
    return false;
  }
}
