import { AddonStreamItem } from '../../types/index.js';
import type { StremioSubtitleTrack } from '../stremioPlayerLogic.js';
import {
  DeviceCodecCapabilities,
  hasDeviceHardwareDecoder,
  normalizeStreamVideoMimeType
} from '../../services/codecCapabilities.js';

export type PlaybackEngineId = 'EXOPLAYER' | 'LIBMPV';

export interface EngineResolutionInput {
  mimeType: string;
  isHdr: boolean;
  isAnime: boolean;
  hasHardwareDecoder?: (mimeType: string) => boolean;
  capabilities?: DeviceCodecCapabilities | null;
}

export interface PlaybackEngineDecision {
  engine: PlaybackEngineId;
  rule:
    | 'manual_override'
    | 'hdr_passthrough'
    | 'anime_libass'
    | 'libmpv_only_container'
    | 'no_hw_or_sw_extension'
    | 'default_exoplayer'
    | 'failover';
  mimeType: string;
  isHdr: boolean;
  isAnime: boolean;
  hasHardwareDecoder: boolean;
  swFallbackOk: boolean;
}

export interface PlaybackFailoverState {
  sourceKey: string;
  activeEngine: PlaybackEngineId;
  resolvedEngine: PlaybackEngineId;
  resolvedRule: PlaybackEngineDecision['rule'];
  failoverUsed: boolean;
  manualOverride: PlaybackEngineId | null;
}

export type FailoverActionResult =
  | { action: 'none'; reason: 'not_codec_error' | 'manual_override'; state: PlaybackFailoverState }
  | {
      action: 'switch_engine';
      previousEngine: PlaybackEngineId;
      nextEngine: PlaybackEngineId;
      state: PlaybackFailoverState;
    }
  | {
      action: 'try_next_source';
      activeEngine: PlaybackEngineId;
      state: PlaybackFailoverState;
    };

const EXOPLAYER_SW_EXTENSION_MIMES = new Set([
  'video/hevc',
  'video/av01',
  'video/x-vnd.on2.vp9'
]);

const LIBMPV_REQUIRED_MIMES = new Set([
  'video/x-avi',
  'video/x-ms-wmv',
  'video/x-theora'
]);

export function isSwFallbackOk(mimeType: string): boolean {
  const mime = String(mimeType || '').trim().toLowerCase();
  return EXOPLAYER_SW_EXTENSION_MIMES.has(mime);
}

/**
 * Resolves primary playback engine based on runtime codec support and content profile.
 * Rules (first match wins):
 * 1. HDR / Dolby Vision -> EXOPLAYER (native HDR passthrough)
 * 2. Anime content -> LIBMPV (full ASS/SSA via libass)
 * 3. No HW decoder for codec AND no SW extension -> LIBMPV
 * 4. AVI / WMV / Theora -> LIBMPV (ExoPlayer cannot decode)
 * 5. Default -> EXOPLAYER
 */
export function resolvePlaybackEngine(input: EngineResolutionInput): PlaybackEngineDecision {
  const mimeType = String(input.mimeType || 'video/avc').trim().toLowerCase() || 'video/avc';
  const swFallbackOk = isSwFallbackOk(mimeType);
  const checkHw =
    input.hasHardwareDecoder ||
    ((m: string) => {
      if (input.capabilities) {
        const entries = input.capabilities.decodersByMime?.[m];
        if (Array.isArray(entries) && entries.length > 0) {
          return entries.some(d => d.hardwareAccelerated && !d.blacklisted);
        }
        return input.capabilities.hardwareMimeTypes.includes(m);
      }
      return hasDeviceHardwareDecoder(m);
    });

  const hasHw = checkHw(mimeType);

  if (input.isHdr) {
    return {
      engine: 'EXOPLAYER',
      rule: 'hdr_passthrough',
      mimeType,
      isHdr: true,
      isAnime: Boolean(input.isAnime),
      hasHardwareDecoder: hasHw,
      swFallbackOk
    };
  }

  if (input.isAnime) {
    return {
      engine: 'LIBMPV',
      rule: 'anime_libass',
      mimeType,
      isHdr: false,
      isAnime: true,
      hasHardwareDecoder: hasHw,
      swFallbackOk
    };
  }

  if (LIBMPV_REQUIRED_MIMES.has(mimeType)) {
    return {
      engine: 'LIBMPV',
      rule: 'libmpv_only_container',
      mimeType,
      isHdr: false,
      isAnime: false,
      hasHardwareDecoder: hasHw,
      swFallbackOk
    };
  }

  if (!hasHw && !swFallbackOk) {
    return {
      engine: 'LIBMPV',
      rule: 'no_hw_or_sw_extension',
      mimeType,
      isHdr: false,
      isAnime: false,
      hasHardwareDecoder: hasHw,
      swFallbackOk
    };
  }

  return {
    engine: 'EXOPLAYER',
    rule: 'default_exoplayer',
    mimeType,
    isHdr: false,
    isAnime: false,
    hasHardwareDecoder: hasHw,
    swFallbackOk
  };
}

export function detectHdrContent(opts: {
  stream?: Partial<AddonStreamItem> | null;
  playableUrl?: string;
}): boolean {
  const s = opts.stream;
  const hay = [
    s?.name,
    s?.title,
    s?.quality,
    s?.videoCodec,
    s?.filename,
    (s?.behaviorHints as any)?.filename,
    opts.playableUrl
  ]
    .filter(Boolean)
    .join(' ');
  return /\b(hdr10\+?|hdr|dv|dovi|dolby[\s._-]*vision|dvh1|dvhe|hlg)\b/i.test(hay);
}

export function detectAnimeContent(opts: {
  mediaDetails?: {
    genres?: Array<string | { name?: string }>;
    originalLanguage?: string;
    originCountry?: string[];
    title?: string;
    anilistId?: string | number;
    malId?: string | number;
    kitsuId?: string | number;
    imdbId?: string;
  } | null;
  stream?: Partial<AddonStreamItem> | null;
  subtitles?: Array<Pick<StremioSubtitleTrack, 'label' | 'url' | 'lang'>> | null;
}): boolean {
  const d = opts.mediaDetails;
  if (d?.anilistId || d?.malId || d?.kitsuId) return true;

  const genres = Array.isArray(d?.genres)
    ? d.genres.map(g => (typeof g === 'string' ? g : g?.name || '').toLowerCase())
    : [];
  if (genres.some(g => g.includes('anime'))) return true;

  const origLang = String(d?.originalLanguage || '').toLowerCase();
  const countries = Array.isArray(d?.originCountry)
    ? d.originCountry.map(c => String(c || '').toUpperCase())
    : [];
  if (genres.some(g => g.includes('animation')) && (origLang === 'ja' || countries.includes('JP'))) {
    return true;
  }

  const streamText = `${opts.stream?.name || ''} ${opts.stream?.title || ''} ${opts.stream?.addonName || ''}`.toLowerCase();
  if (/\b(anime|fansub|subsplease|erai-raws|judas|ember|nyaa|hi10p)\b/i.test(streamText)) {
    return true;
  }

  if (Array.isArray(opts.subtitles)) {
    const hasAss = opts.subtitles.some(sub => /\.(ass|ssa)(?:$|[?#])/i.test(String(sub.url || '')));
    if (hasAss) return true;
  }

  return false;
}

export function isCodecPlaybackError(errorLike: unknown): boolean {
  if (!errorLike) return false;
  const msg = (
    typeof errorLike === 'string'
      ? errorLike
      : (errorLike as { message?: string; details?: string; code?: string | number })?.message ||
        (errorLike as { details?: string })?.details ||
        String(errorLike)
  )
    .toLowerCase()
    .trim();

  if (!msg) return false;
  if (msg.includes('http 403') || msg.includes('http 404') || msg.includes('http 410') || msg.includes('signed stream url has expired')) {
    return false;
  }
  return (
    msg.includes('codec') ||
    msg.includes('decode') ||
    msg.includes('mediacodec') ||
    msg.includes('exoplayer') ||
    msg.includes('media_err_decode') ||
    msg.includes('media_err_src_not_supported') ||
    msg.includes('manifest_parsing_error') ||
    msg.includes('fragparsingerror') ||
    msg.includes('unsupported') ||
    msg.includes('error_unsupported_codec') ||
    msg.includes('hevc') ||
    msg.includes('dolby') ||
    msg.includes('format error') ||
    msg.includes('media_error')
  );
}

/**
 * Failover state machine mirroring PlaybackManager:
 * - Resets failoverUsed per source
 * - Respects manualOverride when user explicitly chose an engine
 * - Switches engine at most once per source before escalating to next source
 */
export class PlaybackEngineManager {
  private state: PlaybackFailoverState = {
    sourceKey: '',
    activeEngine: 'EXOPLAYER',
    resolvedEngine: 'EXOPLAYER',
    resolvedRule: 'default_exoplayer',
    failoverUsed: false,
    manualOverride: null
  };

  getState(): PlaybackFailoverState {
    return { ...this.state };
  }

  setManualOverride(override: PlaybackEngineId | null): PlaybackFailoverState {
    this.state.manualOverride = override;
    if (override) {
      this.state.activeEngine = override;
    } else {
      this.state.activeEngine = this.state.resolvedEngine;
    }
    return this.getState();
  }

  onNewSource(input: EngineResolutionInput & { sourceKey: string }): PlaybackEngineDecision {
    const decision = resolvePlaybackEngine(input);
    const sameSource = this.state.sourceKey === input.sourceKey && input.sourceKey !== '';
    if (!sameSource) {
      this.state.sourceKey = input.sourceKey;
      this.state.failoverUsed = false;
    }
    this.state.resolvedEngine = decision.engine;
    this.state.resolvedRule = decision.rule;
    this.state.activeEngine = this.state.manualOverride || (this.state.failoverUsed ? this.state.activeEngine : decision.engine);

    if (this.state.manualOverride) {
      return {
        ...decision,
        engine: this.state.manualOverride,
        rule: 'manual_override'
      };
    }
    return decision;
  }

  onPlaybackError(isCodecError: boolean): FailoverActionResult {
    if (!isCodecError) {
      return {
        action: 'none',
        reason: 'not_codec_error',
        state: this.getState()
      };
    }
    if (this.state.manualOverride) {
      return {
        action: 'none',
        reason: 'manual_override',
        state: this.getState()
      };
    }
    if (this.state.failoverUsed) {
      return {
        action: 'try_next_source',
        activeEngine: this.state.activeEngine,
        state: this.getState()
      };
    }
    const previousEngine = this.state.activeEngine;
    const nextEngine: PlaybackEngineId = previousEngine === 'EXOPLAYER' ? 'LIBMPV' : 'EXOPLAYER';
    this.state.failoverUsed = true;
    this.state.activeEngine = nextEngine;
    return {
      action: 'switch_engine',
      previousEngine,
      nextEngine,
      state: this.getState()
    };
  }
}

export function resolveEngine(
  mimeType: string,
  isHdr: boolean,
  isAnime: boolean
): PlaybackEngineId {
  return resolvePlaybackEngine({ mimeType, isHdr, isAnime }).engine;
}

export class PlaybackManager extends PlaybackEngineManager {}

export function resolveStreamPlaybackDecision(opts: {
  stream?: Partial<AddonStreamItem> | null;
  playableUrl?: string;
  mediaDetails?: Parameters<typeof detectAnimeContent>[0]['mediaDetails'];
  subtitles?: Parameters<typeof detectAnimeContent>[0]['subtitles'];
  capabilities?: DeviceCodecCapabilities | null;
}): PlaybackEngineDecision {
  const mimeType = normalizeStreamVideoMimeType(opts.stream, opts.playableUrl);
  const isHdr = detectHdrContent({ stream: opts.stream, playableUrl: opts.playableUrl });
  const isAnime = detectAnimeContent({
    mediaDetails: opts.mediaDetails,
    stream: opts.stream,
    subtitles: opts.subtitles
  });
  return resolvePlaybackEngine({
    mimeType,
    isHdr,
    isAnime,
    capabilities: opts.capabilities
  });
}

export interface WebViewErrorFailoverDecisionInput {
  failoverResult: FailoverActionResult;
  serverCanTransmux: boolean;
  usingTransmux: boolean;
  hasPlayableUrl: boolean;
  isDash: boolean;
  isEmbed: boolean;
  canUseExoPlayer: boolean;
  hasCandidateForExoPlayer: boolean;
  exoAutoFallbackAlreadyTried: boolean;
}

export type WebViewFailoverTarget = 'transmux' | 'exoplayer' | 'progressive' | 'next_source' | 'error';

/**
 * Decides the next playback recovery target after HTML5/WebView playback fails:
 * - Uses server FFmpeg transmux when available and not yet active
 * - Otherwise auto-launches native Android ExoPlayer once per source before giving up
 * - Escalates to next source or surfaces error without looping
 */
export function decideWebViewFailoverTarget(input: WebViewErrorFailoverDecisionInput): WebViewFailoverTarget {
  const {
    failoverResult,
    serverCanTransmux,
    usingTransmux,
    hasPlayableUrl,
    isDash,
    isEmbed,
    canUseExoPlayer,
    hasCandidateForExoPlayer,
    exoAutoFallbackAlreadyTried
  } = input;

  const canTryExo = canUseExoPlayer && hasCandidateForExoPlayer && !exoAutoFallbackAlreadyTried;
  const canTryTransmux = serverCanTransmux && hasPlayableUrl && !isDash && !isEmbed && !usingTransmux;

  if (failoverResult.action === 'switch_engine') {
    if (failoverResult.nextEngine === 'LIBMPV') {
      if (canTryTransmux) return 'transmux';
      if (canTryExo) return 'exoplayer';
    } else if (failoverResult.nextEngine === 'EXOPLAYER') {
      if (canTryExo) return 'exoplayer';
      if (canTryTransmux) return 'transmux';
      if (!canUseExoPlayer) return 'progressive';
    }
  }

  if (failoverResult.action === 'try_next_source') {
    if (canTryExo) return 'exoplayer';
    return 'next_source';
  }

  if (
    failoverResult.action === 'none' &&
    failoverResult.reason !== 'manual_override' &&
    canTryExo &&
    (!serverCanTransmux || usingTransmux)
  ) {
    return 'exoplayer';
  }

  return 'error';
}
