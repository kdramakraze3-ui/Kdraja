import { AddonStreamItem } from '../types/index.js';

export type StremioVideoScale = 'contain' | 'cover' | 'fill';

export interface StremioAudioTrack {
  id: string;
  index: number;
  label: string;
  lang: string;
  source: 'hls' | 'dash' | 'native' | 'transmux' | 'metadata';
  codec?: string;
}

export interface StremioSubtitleTrack {
  id: string;
  label: string;
  lang: string;
  langLabel: string;
  url: string;
  origin: 'EMBEDDED' | 'ADDON' | 'STREAM' | 'TORRENT' | 'LOCAL';
  source?: string;
}

export interface StremioSubtitleCue {
  start: number;
  end: number;
  text: string;
}

export const STREMIO_SPEED_RATES = [0.5, 1, 1.25, 1.5, 1.75, 2, 4] as const;

export const STREMIO_SUBTITLE_SIZES = [75, 100, 125, 150, 175, 200] as const;

export const STREMIO_SUBTITLE_DELAY_STEP_SEC = 0.25;

const LANGUAGE_LABELS: Record<string, string> = {
  en: 'English',
  eng: 'English',
  es: 'Spanish',
  spa: 'Spanish',
  fr: 'French',
  fre: 'French',
  fra: 'French',
  de: 'German',
  ger: 'German',
  deu: 'German',
  it: 'Italian',
  ita: 'Italian',
  pt: 'Portuguese',
  por: 'Portuguese',
  ru: 'Russian',
  rus: 'Russian',
  ja: 'Japanese',
  jpn: 'Japanese',
  ko: 'Korean',
  kor: 'Korean',
  zh: 'Chinese',
  chi: 'Chinese',
  zho: 'Chinese',
  ar: 'Arabic',
  ara: 'Arabic',
  hi: 'Hindi',
  hin: 'Hindi',
  tr: 'Turkish',
  tur: 'Turkish',
  pl: 'Polish',
  pol: 'Polish',
  nl: 'Dutch',
  dut: 'Dutch',
  nld: 'Dutch',
  sv: 'Swedish',
  swe: 'Swedish',
  no: 'Norwegian',
  nor: 'Norwegian',
  da: 'Danish',
  dan: 'Danish',
  fi: 'Finnish',
  fin: 'Finnish',
  el: 'Greek',
  gre: 'Greek',
  ell: 'Greek',
  he: 'Hebrew',
  heb: 'Hebrew',
  th: 'Thai',
  tha: 'Thai',
  vi: 'Vietnamese',
  vie: 'Vietnamese',
  id: 'Indonesian',
  ind: 'Indonesian',
  ms: 'Malay',
  msa: 'Malay',
  uk: 'Ukrainian',
  ukr: 'Ukrainian',
  cs: 'Czech',
  cze: 'Czech',
  ces: 'Czech',
  ro: 'Romanian',
  rum: 'Romanian',
  ron: 'Romanian',
  hu: 'Hungarian',
  hun: 'Hungarian',
  bg: 'Bulgarian',
  bul: 'Bulgarian',
  und: 'Unknown'
};

export function normalizeLangCode(lang?: string): string {
  const clean = (lang || 'en').trim().toLowerCase();
  if (!clean) return 'en';
  const base = clean.split(/[-_]/)[0];
  if (base === 'eng') return 'en';
  if (base === 'spa') return 'es';
  if (base === 'fre' || base === 'fra') return 'fr';
  if (base === 'ger' || base === 'deu') return 'de';
  if (base === 'ita') return 'it';
  if (base === 'por') return 'pt';
  if (base === 'rus') return 'ru';
  if (base === 'jpn') return 'ja';
  if (base === 'kor') return 'ko';
  if (base === 'chi' || base === 'zho') return 'zh';
  if (base === 'ara') return 'ar';
  if (base === 'hin') return 'hi';
  if (base === 'tur') return 'tr';
  if (base === 'pol') return 'pl';
  if (base === 'dut' || base === 'nld') return 'nl';
  if (base === 'ind') return 'id';
  return base;
}

export function getLanguageLabel(lang?: string): string {
  const raw = (lang || '').trim();
  if (!raw) return 'Unknown';
  const norm = normalizeLangCode(raw);
  if (LANGUAGE_LABELS[norm]) return LANGUAGE_LABELS[norm];
  if (LANGUAGE_LABELS[raw.toLowerCase()]) return LANGUAGE_LABELS[raw.toLowerCase()];
  if (raw.length <= 3) return raw.toUpperCase();
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/**
 * Stremio-style time formatter: HH:MM:SS when >= 1 hour, else MM:SS.
 * Supports remaining mode (-MM:SS) adjusted for playback speed when desired.
 */
export function formatPlayerTime(
  seconds: number,
  options?: { remaining?: boolean; duration?: number; playbackSpeed?: number }
): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '00:00';
  }

  let target = seconds;
  let prefix = '';

  if (options?.remaining && options.duration && Number.isFinite(options.duration) && options.duration > 0) {
    const speed = options.playbackSpeed && options.playbackSpeed > 0 ? options.playbackSpeed : 1;
    const rem = Math.max(0, (options.duration - seconds) / speed);
    target = rem;
    prefix = '-';
  }

  const total = Math.floor(target);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  if (hours > 0) {
    return `${prefix}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${prefix}${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 100;
  return Math.max(0, Math.min(100, Math.round(volume)));
}

export function cycleVideoScale(current: StremioVideoScale): StremioVideoScale {
  const order: StremioVideoScale[] = ['contain', 'cover', 'fill'];
  const idx = order.indexOf(current);
  return order[(idx + 1) % order.length];
}

export function getVideoScaleLabel(scale: StremioVideoScale): string {
  switch (scale) {
    case 'cover':
      return 'Fill Screen (Crop)';
    case 'fill':
      return 'Stretch to Fit';
    case 'contain':
    default:
      return 'Best Fit';
  }
}

/**
 * Stremio's accelerated keyboard seek step: ramps up smoothly when holding Left/Right arrows.
 */
export function computeKeyboardSeekStep(repeatCount: number, baseStepSeconds = 10): number {
  if (repeatCount <= 2) return baseStepSeconds;
  if (repeatCount <= 6) return Math.round(baseStepSeconds * 1.5);
  if (repeatCount <= 12) return baseStepSeconds * 3;
  return baseStepSeconds * 6;
}

export function snapDelaySeconds(currentDelaySec: number, deltaSec: number, min = -10, max = 10): number {
  const raw = Math.round((currentDelaySec + deltaSec) * 100) / 100;
  // Snap near zero cleanly
  if (Math.abs(raw) < 0.05) return 0;
  return Math.max(min, Math.min(max, raw));
}

export function findActiveSubtitleText(
  cues: StremioSubtitleCue[],
  currentTimeSec: number,
  delaySec = 0
): string | null {
  if (!cues || cues.length === 0 || !Number.isFinite(currentTimeSec)) return null;
  // Positive delay means subtitles appear later -> subtract delay from video time when matching cue
  const effectiveTime = currentTimeSec - delaySec;
  const matched = cues.filter(c => effectiveTime >= c.start && effectiveTime <= c.end);
  if (matched.length === 0) return null;
  return matched.map(c => c.text).join('\n');
}

export function groupSubtitlesByLanguage(
  tracks: StremioSubtitleTrack[],
  preferredLang = 'en'
): Array<{ lang: string; langLabel: string; tracks: StremioSubtitleTrack[] }> {
  const originRank: Record<StremioSubtitleTrack['origin'], number> = {
    LOCAL: 0,
    EMBEDDED: 1,
    TORRENT: 2,
    STREAM: 3,
    ADDON: 4
  };
  const prefNorm = normalizeLangCode(preferredLang);

  const map = new Map<string, StremioSubtitleTrack[]>();
  for (const t of tracks) {
    const code = normalizeLangCode(t.lang);
    const list = map.get(code) || [];
    list.push({ ...t, lang: code, langLabel: getLanguageLabel(code) });
    map.set(code, list);
  }

  const groups = Array.from(map.entries()).map(([lang, list]) => {
    list.sort((a, b) => originRank[a.origin] - originRank[b.origin]);
    return {
      lang,
      langLabel: getLanguageLabel(lang),
      tracks: list
    };
  });

  groups.sort((a, b) => {
    if (a.lang === prefNorm && b.lang !== prefNorm) return -1;
    if (b.lang === prefNorm && a.lang !== prefNorm) return 1;
    if (a.lang === 'en' && b.lang !== 'en') return -1;
    if (b.lang === 'en' && a.lang !== 'en') return 1;
    return a.langLabel.localeCompare(b.langLabel);
  });

  return groups;
}

export function buildAudioTracksFromSources(opts: {
  hlsTracks?: Array<{ id?: number; name?: string; lang?: string; audioCodec?: string }>;
  nativeTracks?: Array<{ id?: string; label?: string; language?: string }>;
  probedTracks?: Array<{ index: number; language?: string; label?: string; codec?: string; channels?: number }>;
  stream?: AddonStreamItem | null;
}): StremioAudioTrack[] {
  const result: StremioAudioTrack[] = [];

  if (
    Array.isArray(opts.hlsTracks) &&
    opts.hlsTracks.length > 0 &&
    !(Array.isArray(opts.probedTracks) && opts.probedTracks.length > opts.hlsTracks.length)
  ) {
    opts.hlsTracks.forEach((t, idx) => {
      const lang = normalizeLangCode(t.lang || 'und');
      result.push({
        id: `hls-audio-${idx}`,
        index: typeof t.id === 'number' ? t.id : idx,
        label: t.name || getLanguageLabel(lang) || `Track ${idx + 1}`,
        lang,
        source: 'hls',
        codec: t.audioCodec
      });
    });
    return result;
  }

  if (Array.isArray(opts.probedTracks) && opts.probedTracks.length > 0) {
    opts.probedTracks.forEach((t, idx) => {
      const trackIndex = Number.isFinite(t.index) ? t.index : idx;
      const lang = normalizeLangCode(t.language || 'und');
      result.push({
        id: `meta-audio-${trackIndex}`,
        index: trackIndex,
        label: t.label || getLanguageLabel(lang) || `Track ${trackIndex + 1}`,
        lang,
        source: 'metadata',
        codec: t.codec
      });
    });
    return result;
  }

  if (Array.isArray(opts.nativeTracks) && opts.nativeTracks.length > 0) {
    opts.nativeTracks.forEach((t, idx) => {
      const lang = normalizeLangCode(t.language || 'und');
      result.push({
        id: t.id || `native-audio-${idx}`,
        index: idx,
        label: t.label || getLanguageLabel(lang) || `Audio ${idx + 1}`,
        lang,
        source: 'native'
      });
    });
    return result;
  }

  const langs = opts.stream?.audioLanguages;
  if (Array.isArray(langs) && langs.length > 0) {
    langs.forEach((rawLang, idx) => {
      const lang = normalizeLangCode(rawLang);
      result.push({
        id: `meta-audio-${idx}`,
        index: idx,
        label: `${getLanguageLabel(rawLang)}${opts.stream?.audioCodec ? ` · ${opts.stream.audioCodec}` : ''}`,
        lang,
        source: 'metadata',
        codec: opts.stream?.audioCodec
      });
    });
    return result;
  }

  return [
    {
      id: 'default-audio-0',
      index: 0,
      label: opts.stream?.audioSummary || opts.stream?.audioCodec || 'Default Audio (Track 1)',
      lang: 'und',
      source: 'native',
      codec: opts.stream?.audioCodec
    }
  ];
}

export function buildPlaybackInfoText(opts: {
  mediaTitle: string;
  episodeCode?: string;
  engineLabel: string;
  streamUrl?: string;
  resolution?: string;
  videoCodec?: string;
  audioCodec?: string;
  duration?: number;
  currentTime?: number;
}): string {
  const lines = [
    `Title: ${opts.mediaTitle}${opts.episodeCode ? ` (${opts.episodeCode})` : ''}`,
    `Engine: ${opts.engineLabel}`,
    opts.resolution ? `Resolution: ${opts.resolution}` : null,
    opts.videoCodec ? `Video Codec: ${opts.videoCodec}` : null,
    opts.audioCodec ? `Audio Codec: ${opts.audioCodec}` : null,
    opts.duration ? `Position: ${formatPlayerTime(opts.currentTime || 0)} / ${formatPlayerTime(opts.duration)}` : null,
    opts.streamUrl ? `Stream: ${opts.streamUrl}` : null
  ].filter(Boolean);
  return lines.join('\n');
}

export function clampSeekTargetSeconds(targetSeconds: number, effectiveDuration: number): number {
  const safeTarget = Number.isFinite(targetSeconds) ? Math.max(0, targetSeconds) : 0;
  if (Number.isFinite(effectiveDuration) && effectiveDuration > 0) {
    return Math.min(effectiveDuration, safeTarget);
  }
  return safeTarget;
}

export function resolveEffectivePlaybackMetrics(opts: {
  rawCurrentTime: number;
  rawDuration: number;
  rawBufferedEnd: number;
  transmuxStartOffset: number;
  probedDuration: number;
  isContinuousTransmux: boolean;
  readyState: number;
}): {
  currentTime: number;
  duration: number;
  bufferedEnd: number;
} {
  const offset = opts.isContinuousTransmux && opts.transmuxStartOffset > 0 ? opts.transmuxStartOffset : 0;
  const safeRawCur = Number.isFinite(opts.rawCurrentTime) && opts.rawCurrentTime >= 0 ? opts.rawCurrentTime : 0;
  const safeRawDur = Number.isFinite(opts.rawDuration) && opts.rawDuration > 0 ? opts.rawDuration : 0;
  const safeProbedDur = Number.isFinite(opts.probedDuration) && opts.probedDuration > 0 ? opts.probedDuration : 0;
  const safeRawBuf = Number.isFinite(opts.rawBufferedEnd) && opts.rawBufferedEnd >= 0 ? opts.rawBufferedEnd : 0;

  const duration = opts.isContinuousTransmux
    ? (safeProbedDur > 0 ? safeProbedDur : safeRawDur)
    : (safeRawDur > 0 ? safeRawDur : safeProbedDur);

  const currentTime =
    opts.isContinuousTransmux && opts.readyState < 1 && safeRawCur < 0.05 && offset > 0
      ? offset
      : offset + safeRawCur;

  const bufferedEnd =
    offset + (safeRawBuf > 0 ? safeRawBuf : 0);

  return {
    currentTime: duration > 0 ? Math.min(duration, currentTime) : currentTime,
    duration,
    bufferedEnd: duration > 0 ? Math.min(duration, bufferedEnd) : bufferedEnd
  };
}

export const PROGRESS_UPDATE_MIN_INTERVAL_MS = 10_000;

export function shouldEmitProgressUpdate(opts: {
  nowMs: number;
  lastEmitMs: number;
  positionSeconds: number;
  durationSeconds: number;
  lastPositionSeconds: number;
  minIntervalMs?: number;
  force?: boolean;
}): boolean {
  const dur = Number.isFinite(opts.durationSeconds) ? opts.durationSeconds : 0;
  const pos = Number.isFinite(opts.positionSeconds) ? Math.max(0, opts.positionSeconds) : 0;
  if (dur <= 0) return false;
  if (opts.force) return true;

  const minInterval = opts.minIntervalMs ?? PROGRESS_UPDATE_MIN_INTERVAL_MS;
  const elapsedMs = opts.nowMs - opts.lastEmitMs;
  const jumpDelta = Math.abs(pos - (Number.isFinite(opts.lastPositionSeconds) ? opts.lastPositionSeconds : 0));

  // Immediate emit on significant manual seek (>= 15s jump) or crossing 95% completion threshold
  if (jumpDelta >= 15 && elapsedMs >= 1000) return true;
  if (dur > 30 && pos / dur >= 0.95 && opts.lastPositionSeconds / dur < 0.95) return true;

  return elapsedMs >= minInterval && Math.abs(Math.round(pos) - Math.round(opts.lastPositionSeconds)) >= 1;
}

export function shouldUpdatePlayerUiTick(opts: {
  prevTime: number;
  nextTime: number;
  prevBuffered: number;
  nextBuffered: number;
  force?: boolean;
}): boolean {
  if (opts.force) return true;
  const prevSec = Number.isFinite(opts.prevTime) ? Math.floor(opts.prevTime) : -1;
  const nextSec = Number.isFinite(opts.nextTime) ? Math.floor(opts.nextTime) : -1;
  if (prevSec !== nextSec) return true;
  const bufDelta = Math.abs((Number.isFinite(opts.nextBuffered) ? opts.nextBuffered : 0) - (Number.isFinite(opts.prevBuffered) ? opts.prevBuffered : 0));
  return bufDelta >= 2;
}
