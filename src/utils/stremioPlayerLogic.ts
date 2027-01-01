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

export const STREMIO_SUBTITLE_DELAY_MIN_SEC = -3600;
export const STREMIO_SUBTITLE_DELAY_MAX_SEC = 3600;

export function snapDelaySeconds(
  currentDelaySec: number,
  deltaSec: number,
  min = STREMIO_SUBTITLE_DELAY_MIN_SEC,
  max = STREMIO_SUBTITLE_DELAY_MAX_SEC
): number {
  const raw = Math.round((currentDelaySec + deltaSec) * 100) / 100;
  // Snap near zero cleanly
  if (Math.abs(raw) < 0.05) return 0;
  return Math.max(min, Math.min(max, raw));
}

/**
 * Computes the exact subtitle delay offset (seconds) so that `selectedCueStartSec`
 * appears at `capturedVideoTimeSec`.
 * Sign convention matches `findActiveSubtitleText`:
 *   effectiveTime = currentTimeSec - delaySec  =>  delaySec = capturedVideoTimeSec - selectedCueStartSec
 * Positive delay = subtitles appear later (were too early).
 * Negative delay = subtitles appear earlier (were too late).
 */
export function computeManualSubtitleDelay(
  capturedVideoTimeSec: number,
  selectedCueStartSec: number,
  min = STREMIO_SUBTITLE_DELAY_MIN_SEC,
  max = STREMIO_SUBTITLE_DELAY_MAX_SEC
): number {
  if (!Number.isFinite(capturedVideoTimeSec) || !Number.isFinite(selectedCueStartSec)) {
    return 0;
  }
  const raw = Math.round((capturedVideoTimeSec - selectedCueStartSec) * 100) / 100;
  if (Math.abs(raw) < 0.05) return 0;
  return Math.max(min, Math.min(max, raw));
}

export function formatSubtitleDelayOffset(delaySec: number): string {
  if (!Number.isFinite(delaySec) || Math.abs(delaySec) < 0.05) return '0.00s';
  const sign = delaySec > 0 ? '+' : '-';
  const abs = Math.abs(delaySec);
  if (abs < 60) {
    return `${sign}${abs.toFixed(2)}s`;
  }
  const mins = Math.floor(abs / 60);
  const secs = abs % 60;
  return `${sign}${mins}m ${secs.toFixed(1)}s`;
}

export function findClosestCueIndex(
  cues: StremioSubtitleCue[],
  targetTimeSec: number
): number {
  if (!cues || cues.length === 0) return -1;
  if (!Number.isFinite(targetTimeSec)) return 0;
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    if (targetTimeSec >= c.start && targetTimeSec <= c.end) {
      return i;
    }
    const dist = Math.min(Math.abs(targetTimeSec - c.start), Math.abs(targetTimeSec - c.end));
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export interface SyncCueEntry {
  cueIndex: number;
  cue: StremioSubtitleCue;
  isNearest: boolean;
}

export function filterSubtitleCuesForSync(
  cues: StremioSubtitleCue[],
  query: string,
  aroundTimeSec = 0,
  windowRadius = 60,
  maxSearchResults = 80
): SyncCueEntry[] {
  if (!cues || cues.length === 0) return [];
  const trimmed = (query || '').trim().toLowerCase();
  const closestIdx = findClosestCueIndex(cues, aroundTimeSec);

  if (!trimmed) {
    const start = Math.max(0, closestIdx - windowRadius);
    const end = Math.min(cues.length, closestIdx + windowRadius + 1);
    const slice: SyncCueEntry[] = [];
    for (let i = start; i < end; i++) {
      slice.push({ cueIndex: i, cue: cues[i], isNearest: i === closestIdx });
    }
    return slice;
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const matches: Array<{ entry: SyncCueEntry; dist: number }> = [];
  for (let i = 0; i < cues.length; i++) {
    const hay = cues[i].text.toLowerCase();
    if (tokens.every(tok => hay.includes(tok))) {
      matches.push({
        entry: { cueIndex: i, cue: cues[i], isNearest: i === closestIdx },
        dist: Math.abs(cues[i].start - aroundTimeSec)
      });
    }
  }
  matches.sort((a, b) => a.dist - b.dist);
  return matches
    .slice(0, maxSearchResults)
    .sort((a, b) => a.entry.cueIndex - b.entry.cueIndex)
    .map(m => m.entry);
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
  knownDuration?: number;
  expectedDuration?: number;
  isContinuousTransmux: boolean;
  isHls?: boolean;
  readyState: number;
}): {
  currentTime: number;
  duration: number;
  bufferedEnd: number;
  isAuthoritativeDuration: boolean;
} {
  const offset = opts.isContinuousTransmux && opts.transmuxStartOffset > 0 ? opts.transmuxStartOffset : 0;
  const safeRawCur = Number.isFinite(opts.rawCurrentTime) && opts.rawCurrentTime >= 0 ? opts.rawCurrentTime : 0;
  const safeRawDur = Number.isFinite(opts.rawDuration) && opts.rawDuration > 0 ? opts.rawDuration : 0;
  const safeProbedDur = Number.isFinite(opts.probedDuration) && opts.probedDuration > 0 ? opts.probedDuration : 0;
  const safeKnownDur =
    typeof opts.knownDuration === 'number' && Number.isFinite(opts.knownDuration) && opts.knownDuration > 0
      ? opts.knownDuration
      : 0;
  const safeExpectedDur =
    typeof opts.expectedDuration === 'number' && Number.isFinite(opts.expectedDuration) && opts.expectedDuration > 0
      ? opts.expectedDuration
      : 0;
  const safeRawBuf = Number.isFinite(opts.rawBufferedEnd) && opts.rawBufferedEnd >= 0 ? opts.rawBufferedEnd : 0;

  const currentTime =
    opts.isContinuousTransmux && opts.readyState < 1 && safeRawCur < 0.05 && offset > 0
      ? offset
      : offset + safeRawCur;

  const bufferedEnd = offset + (safeRawBuf > 0 ? safeRawBuf : 0);

  let duration = 0;
  let isAuthoritativeDuration = false;

  if (opts.isContinuousTransmux) {
    // Fragmented MP4 (/api/proxy/transmux? with empty_moov) reports only the buffered moof chunk (~2s / 06:06)
    // as video.duration. Never promote that fragment edge into knownDuration or clamp currentTime to it.
    const authoritativeDur = safeProbedDur > 0 ? safeProbedDur : safeKnownDur;
    if (authoritativeDur > 0) {
      duration = authoritativeDur;
      isAuthoritativeDuration = true;
    } else if (safeExpectedDur > 0) {
      // Soft fallback from episode/movie runtime while server probe finishes; never marked authoritative
      // so probe.duration immediately replaces it when available.
      duration = Math.max(safeExpectedDur, currentTime);
      isAuthoritativeDuration = false;
    } else {
      duration = 0;
      isAuthoritativeDuration = false;
    }
  } else if (opts.isHls && safeKnownDur > 60 && safeRawDur > 0 && safeRawDur < safeKnownDur * 0.5) {
    // Guard against transient 1-segment MediaSource duration (~8s) during HLS seek/recovery
    duration = safeKnownDur;
    isAuthoritativeDuration = true;
  } else if (safeProbedDur > 60 && safeRawDur > 0 && safeRawDur < safeProbedDur * 0.2) {
    // Guard against direct/proxied fragmented MP4s reporting a tiny buffered edge (e.g. 00:02) instead of full length
    duration = safeProbedDur;
    isAuthoritativeDuration = true;
  } else if (safeRawDur > 0) {
    duration = safeRawDur;
    isAuthoritativeDuration = true;
  } else if (safeProbedDur > 0 || safeKnownDur > 0) {
    duration = safeProbedDur || safeKnownDur;
    isAuthoritativeDuration = true;
  } else if (safeExpectedDur > 0) {
    duration = Math.max(safeExpectedDur, currentTime);
    isAuthoritativeDuration = false;
  }

  const canClampToDuration = isAuthoritativeDuration && duration > 0;

  return {
    currentTime: canClampToDuration ? Math.min(duration, currentTime) : currentTime,
    duration,
    bufferedEnd: canClampToDuration ? Math.min(duration, bufferedEnd) : bufferedEnd,
    isAuthoritativeDuration
  };
}

export function resolveResumePositionSeconds(opts: {
  rawCurrentTime: number;
  transmuxStartOffset: number;
  isContinuousTransmux: boolean;
  pendingSeekTargetSec?: number | null;
  pendingSeekAgeMs?: number;
  lastUiTimeSec?: number;
}): number {
  const safeRaw = Number.isFinite(opts.rawCurrentTime) && opts.rawCurrentTime >= 0 ? opts.rawCurrentTime : 0;
  const offset = opts.isContinuousTransmux && opts.transmuxStartOffset > 0 ? opts.transmuxStartOffset : 0;
  const livePos = offset + safeRaw;

  const pendingTarget =
    typeof opts.pendingSeekTargetSec === 'number' &&
    Number.isFinite(opts.pendingSeekTargetSec) &&
    opts.pendingSeekTargetSec > 2 &&
    (opts.pendingSeekAgeMs === undefined || opts.pendingSeekAgeMs <= 30_000)
      ? opts.pendingSeekTargetSec
      : 0;

  // If browser wiped video.currentTime back to 0 during a seek/error, preserve the user's seek target or last position
  if (livePos <= 2) {
    if (pendingTarget > 2) return pendingTarget;
    const safeLast =
      typeof opts.lastUiTimeSec === 'number' && Number.isFinite(opts.lastUiTimeSec) && opts.lastUiTimeSec > 2
        ? opts.lastUiTimeSec
        : 0;
    if (safeLast > 2) return safeLast;
  }

  // If user just sought far ahead and the element hasn't caught up yet before an error/fallback fired
  if (pendingTarget > 2 && Math.abs(livePos - pendingTarget) > 5) {
    return pendingTarget;
  }

  return livePos;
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

export interface PlayerChapter {
  title: string;
  startSec: number;
  endSec?: number;
}

export interface PlayerMetadataBadge {
  label: string;
  tone?: 'accent' | 'neutral' | 'gold' | 'sky';
}

export function buildChaptersFromSegments(
  segments: Array<{ kind: string; label: string; startSec: number; endSec: number }>,
  durationSec: number
): PlayerChapter[] {
  if (!segments || segments.length === 0) return [];
  const sorted = [...segments]
    .filter(s => Number.isFinite(s.startSec) && s.startSec >= 0)
    .sort((a, b) => a.startSec - b.startSec);
  const chapters: PlayerChapter[] = [];
  let cursor = 0;

  for (const seg of sorted) {
    if (seg.startSec > cursor + 15) {
      chapters.push({
        title: cursor === 0 ? 'Cold Open' : 'Main Feature',
        startSec: cursor,
        endSec: seg.startSec
      });
    }
    chapters.push({
      title: seg.label || seg.kind,
      startSec: seg.startSec,
      endSec: seg.endSec
    });
    cursor = Math.max(cursor, seg.endSec);
  }

  if (durationSec > cursor + 15) {
    chapters.push({
      title: 'Feature',
      startSec: cursor,
      endSec: durationSec
    });
  }

  return chapters;
}

export function getCurrentChapterIndex(chapters: PlayerChapter[], currentTimeSec: number): number {
  if (!chapters || chapters.length === 0 || !Number.isFinite(currentTimeSec)) return -1;
  for (let i = chapters.length - 1; i >= 0; i--) {
    const ch = chapters[i];
    if (currentTimeSec >= ch.startSec && (ch.endSec === undefined || currentTimeSec < ch.endSec)) {
      return i;
    }
  }
  return -1;
}

export function buildNuvioStreamBadges(stream: AddonStreamItem): PlayerMetadataBadge[] {
  const badges: PlayerMetadataBadge[] = [];
  const text = `${stream.name || ''} ${stream.title || ''} ${stream.quality || ''} ${stream.resolution || ''}`.toUpperCase();

  const res = stream.resolution || stream.quality || (
    /\b2160P\b|\b4K\b/.test(text) ? '4K' :
    /\b1080P\b/.test(text) ? '1080p' :
    /\b720P\b/.test(text) ? '720p' : ''
  );
  if (res) badges.push({ label: res, tone: 'accent' });

  if (/\bDV\b|DOLBY\s*VISION|DOVI/.test(text)) {
    badges.push({ label: 'DV', tone: 'gold' });
  } else if (/HDR10\+/.test(text)) {
    badges.push({ label: 'HDR10+', tone: 'gold' });
  } else if (/\bHDR\b/.test(text)) {
    badges.push({ label: 'HDR', tone: 'gold' });
  }

  if (stream.videoCodec) {
    badges.push({ label: stream.videoCodec.toUpperCase(), tone: 'neutral' });
  } else if (/\bHEVC\b|\bX265\b|\bH\.?265\b/.test(text)) {
    badges.push({ label: 'HEVC', tone: 'neutral' });
  } else if (/\bAV1\b/.test(text)) {
    badges.push({ label: 'AV1', tone: 'neutral' });
  } else if (/\bX264\b|\bH\.?264\b|\bAVC\b/.test(text)) {
    badges.push({ label: 'H264', tone: 'neutral' });
  }

  if (/\bATMOS\b/.test(text)) {
    badges.push({ label: 'Atmos', tone: 'sky' });
  } else if (stream.audioCodec) {
    badges.push({ label: stream.audioCodec.toUpperCase(), tone: 'neutral' });
  } else if (/\bEAC3\b|\bE-AC-?3\b|\bDDP\b/.test(text)) {
    badges.push({ label: 'DD+', tone: 'neutral' });
  } else if (/\bTRUEHD\b/.test(text)) {
    badges.push({ label: 'TrueHD', tone: 'neutral' });
  }

  const isCachedStream =
    Boolean(stream.behaviorHints?.cached) ||
    /\bCACHED\b|⚡|\b(?:RD|AD|PM|TB)\+/.test(text);
  const isDirectStream = Boolean(stream.directUrl || (stream.url && stream.sourceType === 'http'));

  if (isCachedStream) {
    badges.push({ label: 'Cached', tone: 'sky' });
  } else if (isDirectStream) {
    badges.push({ label: 'Direct', tone: 'neutral' });
  }

  return badges.slice(0, 5);
}

