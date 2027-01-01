import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { VideoPlayer } from '@capgo/capacitor-video-player';
import type {
  VideoSubtitle,
  capExitListener,
  capVideoListener,
  capVideoPlayerOptions
} from '@capgo/capacitor-video-player';
import { isAndroidNativeApp } from './androidNative.js';
import { resolveApiUrl } from './embeddedLocalServer.js';
import { unwrapExternalStreamUrl } from '../utils/externalPlayers.js';
import type { StremioSubtitleTrack } from '../utils/stremioPlayerLogic.js';

interface NuvioExoPlayerPluginInterface {
  launch(options: {
    playerId: string;
    url: string;
    title?: string;
    smallTitle?: string;
    headers?: Record<string, string>;
    subtitles?: VideoSubtitle[];
    startAtSeconds?: number;
    rate?: number;
    exitOnEnd?: boolean;
    pipEnabled?: boolean;
    mimeType?: string;
    isHdr?: boolean;
    isAnime?: boolean;
  }): Promise<{ result: boolean; engine?: string; message?: string }>;
  stop(): Promise<{ result: boolean }>;
  seekTo(options: { seektime: number }): Promise<{ result: boolean }>;
  addListener(eventName: string, fn: (data: any) => void): Promise<PluginListenerHandle>;
}

const NuvioExoPlayerNative = registerPlugin<NuvioExoPlayerPluginInterface>('NuvioExoPlayer');

export interface ExoPlayerLaunchInput {
  playerId?: string;
  streamUrl: string;
  fallbackProxyUrl?: string;
  title: string;
  smallTitle?: string;
  artwork?: string;
  headers?: Record<string, string>;
  subtitles?: StremioSubtitleTrack[];
  activeSubtitleId?: string;
  playbackRate?: number;
  startAtSeconds?: number;
  pipEnabled?: boolean;
  bkmodeEnabled?: boolean;
  exitOnEnd?: boolean;
  mimeType?: string;
  isHdr?: boolean;
  isAnime?: boolean;
}

export interface ExoPlayerCallbacks {
  onReady?: (durationSeconds?: number) => void;
  onPlay?: (currentTimeSeconds?: number) => void;
  onPause?: (currentTimeSeconds?: number) => void;
  onProgress?: (currentTimeSeconds: number) => void;
  onEnded?: (currentTimeSeconds?: number) => void;
  onExit?: (currentTimeSeconds: number, dismissed: boolean) => void;
  onError?: (info: { message: string; isCodecError: boolean }) => void;
  onFailover?: (info: { action: 'switch_engine' | 'try_next_source'; nextEngine?: 'EXOPLAYER' | 'LIBMPV'; resumeSeconds: number }) => void;
}

export interface ExoPlayerSessionHandle {
  stop: () => Promise<void>;
  seekTo: (seconds: number) => Promise<void>;
}

export function isExoPlayerSupported(): boolean {
  return isAndroidNativeApp();
}

export function resolveExoPlayerMediaUrl(streamUrl: string, fallbackProxyUrl?: string): string {
  const raw = String(streamUrl || '').trim();
  const unwrapped = unwrapExternalStreamUrl(raw);
  if (/^https?:\/\//i.test(unwrapped) && !/127\.0\.0\.1|localhost/i.test(unwrapped)) {
    // Allow ExoPlayer to stream remote CDN URLs directly (supports HTTP headers, byte-range seeks, MKV/HEVC/EAC3 hardware decode)
    return unwrapped;
  }
  const proxyCandidate = String(fallbackProxyUrl || '').trim();
  const candidate =
    proxyCandidate && !/\/api\/proxy\/transmux/i.test(proxyCandidate)
      ? proxyCandidate
      : /^https?:\/\//i.test(unwrapped)
        ? unwrapped
        : /^https?:\/\//i.test(raw) || raw.startsWith('/')
          ? raw
          : proxyCandidate;
  if (!candidate) return '';
  if (/^https?:\/\//i.test(candidate)) return candidate;
  return resolveApiUrl(candidate);
}

export function buildExoPlayerSubtitleTracks(
  subtitles: StremioSubtitleTrack[] | undefined,
  activeSubtitleId?: string
): VideoSubtitle[] {
  if (!Array.isArray(subtitles) || subtitles.length === 0) return [];
  const seenUrls = new Set<string>();
  const ordered = [...subtitles].sort((a, b) => {
    if (a.id === activeSubtitleId) return -1;
    if (b.id === activeSubtitleId) return 1;
    return 0;
  });

  const tracks: VideoSubtitle[] = [];
  for (const sub of ordered) {
    const rawUrl = String(sub.url || '').trim();
    if (!rawUrl || rawUrl.startsWith('blob:') || rawUrl.startsWith('data:')) continue;
    const resolved = /^https?:\/\//i.test(rawUrl)
      ? rawUrl
      : resolveApiUrl(rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`);
    if (!/^https?:\/\//i.test(resolved) || seenUrls.has(resolved)) continue;
    seenUrls.add(resolved);
    const lang = String(sub.lang || 'en').trim().slice(0, 8) || 'en';
    tracks.push({
      subtitle: resolved,
      language: lang
    });
    if (tracks.length >= 25) break;
  }
  return tracks;
}

export function buildExoPlayerLaunchConfig(input: ExoPlayerLaunchInput): capVideoPlayerOptions {
  const playerId = input.playerId || 'pineapple-exoplayer';
  const url = resolveExoPlayerMediaUrl(input.streamUrl, input.fallbackProxyUrl);
  const subtitles = buildExoPlayerSubtitleTracks(input.subtitles, input.activeSubtitleId);
  const rate =
    typeof input.playbackRate === 'number' && Number.isFinite(input.playbackRate)
      ? Math.max(0.25, Math.min(4, Math.round(input.playbackRate * 100) / 100))
      : 1;

  const cleanHeaders: Record<string, string> = {};
  if (input.headers && typeof input.headers === 'object') {
    for (const [k, v] of Object.entries(input.headers)) {
      if (k && v !== undefined && v !== null && String(v).trim()) {
        cleanHeaders[k] = String(v);
      }
    }
  }

  const options: capVideoPlayerOptions = {
    mode: 'fullscreen',
    playerId,
    url,
    title: input.title || 'Pineapple Player',
    smallTitle: input.smallTitle || undefined,
    artwork: input.artwork || undefined,
    accentColor: '#f5b800',
    pipEnabled: input.pipEnabled ?? true,
    bkmodeEnabled: input.bkmodeEnabled ?? true,
    showControls: true,
    displayMode: 'all',
    exitOnEnd: input.exitOnEnd ?? true,
    loopOnEnd: false,
    chromecast: true,
    rate,
    ...(subtitles.length > 0 ? { subtitles } : {}),
    ...(Object.keys(cleanHeaders).length > 0 ? { headers: cleanHeaders } : {}),
    subtitleOptions: {
      foregroundColor: 'rgba(255,255,255,1)',
      backgroundColor: 'rgba(0,0,0,0.72)',
      fontSize: 18
    }
  };

  return options;
}

export async function launchNativeExoPlayer(
  input: ExoPlayerLaunchInput,
  callbacks: ExoPlayerCallbacks = {}
): Promise<ExoPlayerSessionHandle> {
  if (!isExoPlayerSupported()) {
    throw new Error('Native ExoPlayer is only available inside the Android app.');
  }

  const playerId = input.playerId || 'pineapple-exoplayer';
  const options = buildExoPlayerLaunchConfig({ ...input, playerId });
  if (!options.url) {
    throw new Error('No playable URL available for ExoPlayer.');
  }

  const handles: PluginListenerHandle[] = [];
  let cleaned = false;
  let hasBecomeReady = false;
  let lastObservedTime = Math.max(0, input.startAtSeconds || 0);

  const cleanupListeners = async () => {
    if (cleaned) return;
    cleaned = true;
    await Promise.allSettled(handles.map(h => h.remove()));
    handles.length = 0;
  };

  const addNuvioListener = async (eventName: string, fn: (info: any) => void): Promise<void> => {
    try {
      const handle = await NuvioExoPlayerNative.addListener(eventName, fn);
      if (handle && typeof handle.remove === 'function') {
        if (cleaned) {
          await handle.remove();
        } else {
          handles.push(handle);
        }
      }
    } catch {}
  };

  // Prefer native NuvioExoPlayer wired with MyMediaCodecSelector + DefaultExtractorsFactory + PlaybackManager
  await Promise.all([
    addNuvioListener('exoPlayerReady', data => {
      if (data?.playerId && data.playerId !== playerId) return;
      hasBecomeReady = true;
      callbacks.onReady?.(typeof data?.duration === 'number' ? data.duration : undefined);
    }),
    addNuvioListener('exoPlayerPlay', data => {
      if (data?.playerId && data.playerId !== playerId) return;
      hasBecomeReady = true;
      if (typeof data?.currentTime === 'number' && Number.isFinite(data.currentTime)) {
        lastObservedTime = data.currentTime;
      }
      callbacks.onPlay?.(lastObservedTime);
    }),
    addNuvioListener('exoPlayerPause', data => {
      if (data?.playerId && data.playerId !== playerId) return;
      if (typeof data?.currentTime === 'number' && Number.isFinite(data.currentTime)) {
        lastObservedTime = data.currentTime;
      }
      callbacks.onPause?.(lastObservedTime);
    }),
    addNuvioListener('exoPlayerCurrentTime', data => {
      if (data?.playerId && data.playerId !== playerId) return;
      hasBecomeReady = true;
      if (typeof data?.currentTime === 'number' && Number.isFinite(data.currentTime)) {
        lastObservedTime = data.currentTime;
        callbacks.onProgress?.(data.currentTime);
      }
    }),
    addNuvioListener('exoPlayerEnded', data => {
      if (data?.playerId && data.playerId !== playerId) return;
      if (typeof data?.currentTime === 'number' && Number.isFinite(data.currentTime)) {
        lastObservedTime = data.currentTime;
      }
      callbacks.onEnded?.(lastObservedTime);
      void cleanupListeners();
    }),
    addNuvioListener('exoPlayerError', data => {
      if (data?.playerId && data.playerId !== playerId) return;
      callbacks.onError?.({
        message: String(data?.message || 'Native ExoPlayer playback error.'),
        isCodecError: Boolean(data?.isCodecError ?? true)
      });
    }),
    addNuvioListener('exoPlayerFailover', data => {
      if (data?.playerId && data.playerId !== playerId) return;
      callbacks.onFailover?.({
        action: data?.action === 'try_next_source' ? 'try_next_source' : 'switch_engine',
        nextEngine: data?.nextEngine === 'LIBMPV' || data?.nextEngine === 'EXOPLAYER' ? data.nextEngine : undefined,
        resumeSeconds: typeof data?.resumeSeconds === 'number' && Number.isFinite(data.resumeSeconds) ? data.resumeSeconds : lastObservedTime
      });
    }),
    addNuvioListener('exoPlayerExit', data => {
      if (data?.playerId && data.playerId !== playerId) return;
      if (typeof data?.currentTime === 'number' && Number.isFinite(data.currentTime)) {
        lastObservedTime = data.currentTime;
      }
      if (!hasBecomeReady && !data?.dismiss) {
        callbacks.onError?.({
          message: 'ExoPlayer stopped before playback became ready (codec or format error).',
          isCodecError: true
        });
      }
      callbacks.onExit?.(lastObservedTime, Boolean(data?.dismiss));
      void cleanupListeners();
    })
  ]);

  try {
    const launchRes = await NuvioExoPlayerNative.launch({
      playerId,
      url: options.url,
      title: options.title,
      smallTitle: options.smallTitle,
      headers: options.headers,
      subtitles: options.subtitles,
      startAtSeconds: input.startAtSeconds || 0,
      rate: options.rate,
      exitOnEnd: options.exitOnEnd,
      pipEnabled: options.pipEnabled,
      mimeType: input.mimeType,
      isHdr: input.isHdr,
      isAnime: input.isAnime
    });
    if (launchRes?.result) {
      return {
        async stop() {
          try {
            await NuvioExoPlayerNative.stop();
          } catch {}
          await cleanupListeners();
        },
        async seekTo(seconds: number) {
          try {
            await NuvioExoPlayerNative.seekTo({
              seektime: Math.max(0, Math.floor(seconds))
            });
          } catch {}
        }
      };
    }
  } catch {
    // Fall back to @capgo/capacitor-video-player if custom native activity plugin is unavailable
    await cleanupListeners();
    cleaned = false;
  }

  const addListener = async (
    eventName: string,
    fn: (info: any) => void
  ): Promise<void> => {
    try {
      const handle = await (VideoPlayer as any).addListener(eventName, fn);
      if (handle && typeof handle.remove === 'function') {
        if (cleaned) {
          await handle.remove();
        } else {
          handles.push(handle);
        }
      }
    } catch {}
  };

  await Promise.all([
    addListener('jeepCapVideoPlayerReady', async (data: capVideoListener) => {
      if (data?.playerId && data.playerId !== playerId) return;
      hasBecomeReady = true;
      if (typeof input.startAtSeconds === 'number' && input.startAtSeconds > 2) {
        try {
          await VideoPlayer.setCurrentTime({
            playerId,
            seektime: Math.floor(input.startAtSeconds)
          });
        } catch {}
      }
      let durationSec: number | undefined;
      try {
        const durRes = await VideoPlayer.getDuration({ playerId });
        if (typeof durRes?.value === 'number' && Number.isFinite(durRes.value) && durRes.value > 0) {
          durationSec = durRes.value;
        }
      } catch {}
      callbacks.onReady?.(durationSec);
    }),
    addListener('jeepCapVideoPlayerPlay', (data: capVideoListener) => {
      if (data?.playerId && data.playerId !== playerId) return;
      hasBecomeReady = true;
      if (typeof data?.currentTime === 'number' && Number.isFinite(data.currentTime)) {
        lastObservedTime = data.currentTime;
      }
      callbacks.onPlay?.(lastObservedTime);
    }),
    addListener('jeepCapVideoPlayerPause', (data: capVideoListener) => {
      if (data?.playerId && data.playerId !== playerId) return;
      if (typeof data?.currentTime === 'number' && Number.isFinite(data.currentTime)) {
        lastObservedTime = data.currentTime;
      }
      callbacks.onPause?.(lastObservedTime);
    }),
    addListener('jeepCapVideoPlayerCurrentTime', (data: capVideoListener) => {
      if (data?.playerId && data.playerId !== playerId) return;
      hasBecomeReady = true;
      if (typeof data?.currentTime === 'number' && Number.isFinite(data.currentTime)) {
        lastObservedTime = data.currentTime;
        callbacks.onProgress?.(data.currentTime);
      }
    }),
    addListener('jeepCapVideoPlayerEnded', (data: capVideoListener) => {
      if (data?.playerId && data.playerId !== playerId) return;
      if (typeof data?.currentTime === 'number' && Number.isFinite(data.currentTime)) {
        lastObservedTime = data.currentTime;
      }
      callbacks.onEnded?.(lastObservedTime);
      void cleanupListeners();
    }),
    addListener('jeepCapVideoPlayerExit', (data: capExitListener) => {
      if (typeof data?.currentTime === 'number' && Number.isFinite(data.currentTime)) {
        lastObservedTime = data.currentTime;
      }
      if (!hasBecomeReady && !data?.dismiss) {
        callbacks.onError?.({
          message: 'ExoPlayer stopped before playback became ready (codec or format error).',
          isCodecError: true
        });
      }
      callbacks.onExit?.(lastObservedTime, Boolean(data?.dismiss));
      void cleanupListeners();
    })
  ]);

  try {
    await VideoPlayer.stopAllPlayers();
  } catch {}

  const initRes = await VideoPlayer.initPlayer(options);
  if (initRes && initRes.result === false) {
    await cleanupListeners();
    const errMsg = initRes.message || 'ExoPlayer failed to start stream.';
    callbacks.onError?.({
      message: errMsg,
      isCodecError: true
    });
    throw new Error(errMsg);
  }

  return {
    async stop() {
      try {
        await VideoPlayer.stopAllPlayers();
      } catch {}
      await cleanupListeners();
    },
    async seekTo(seconds: number) {
      try {
        await VideoPlayer.setCurrentTime({
          playerId,
          seektime: Math.max(0, Math.floor(seconds))
        });
      } catch {}
    }
  };
}
