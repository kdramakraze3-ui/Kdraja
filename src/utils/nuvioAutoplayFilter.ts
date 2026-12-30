import { AddonStreamItem } from '../types/index.js';
import {
  classifyStream,
  detectStreamCacheLabel,
  getAddonGroupLabel,
  getQualityRank
} from './streamSourceSelection.js';

export type AutoplayResolutionPref = 'any' | '4k' | '1080p' | '720p';
export type AutoplayAudioLangPref = 'any' | 'en' | 'ja' | 'ko' | 'hi' | 'es' | 'fr' | 'de';
export type AutoplayHdrPref = 'any' | 'prefer' | 'avoid';

export interface NuvioAutoplayFilters {
  preferredResolution: AutoplayResolutionPref;
  preferredAudioLang: AutoplayAudioLangPref;
  hdrPreference: AutoplayHdrPref;
  maxSizeGb: number | null;
  cachedOnly: boolean;
  directOnly: boolean;
  preferredAddon: string;
  autoplayNextEpisode: boolean;
}

export const DEFAULT_NUVIO_AUTOPLAY_FILTERS: NuvioAutoplayFilters = {
  preferredResolution: 'any',
  preferredAudioLang: 'any',
  hdrPreference: 'any',
  maxSizeGb: null,
  cachedOnly: false,
  directOnly: false,
  preferredAddon: 'any',
  autoplayNextEpisode: true
};

export const AUTOPLAY_FILTERS_STORAGE_KEY = 'nuvio_streamx_autoplay_filters_v1';

const VALID_RES: AutoplayResolutionPref[] = ['any', '4k', '1080p', '720p'];
const VALID_LANGS: AutoplayAudioLangPref[] = ['any', 'en', 'ja', 'ko', 'hi', 'es', 'fr', 'de'];
const VALID_HDR: AutoplayHdrPref[] = ['any', 'prefer', 'avoid'];

export function loadNuvioAutoplayFilters(): NuvioAutoplayFilters {
  if (typeof window === 'undefined') return DEFAULT_NUVIO_AUTOPLAY_FILTERS;
  try {
    const raw = window.localStorage.getItem(AUTOPLAY_FILTERS_STORAGE_KEY);
    if (!raw) return DEFAULT_NUVIO_AUTOPLAY_FILTERS;
    const parsed = JSON.parse(raw) as Partial<NuvioAutoplayFilters>;
    const preferredResolution = VALID_RES.includes(parsed.preferredResolution as AutoplayResolutionPref)
      ? (parsed.preferredResolution as AutoplayResolutionPref)
      : 'any';
    const preferredAudioLang = VALID_LANGS.includes(parsed.preferredAudioLang as AutoplayAudioLangPref)
      ? (parsed.preferredAudioLang as AutoplayAudioLangPref)
      : 'any';
    const hdrPreference = VALID_HDR.includes(parsed.hdrPreference as AutoplayHdrPref)
      ? (parsed.hdrPreference as AutoplayHdrPref)
      : 'any';
    const maxSizeGb =
      typeof parsed.maxSizeGb === 'number' && Number.isFinite(parsed.maxSizeGb) && parsed.maxSizeGb > 0
        ? Math.min(200, Math.max(0.5, parsed.maxSizeGb))
        : null;
    const preferredAddon =
      typeof parsed.preferredAddon === 'string' && parsed.preferredAddon.trim()
        ? parsed.preferredAddon.trim()
        : 'any';
    return {
      preferredResolution,
      preferredAudioLang,
      hdrPreference,
      maxSizeGb,
      cachedOnly: Boolean(parsed.cachedOnly),
      directOnly: Boolean(parsed.directOnly),
      preferredAddon,
      autoplayNextEpisode:
        typeof parsed.autoplayNextEpisode === 'boolean' ? parsed.autoplayNextEpisode : true
    };
  } catch {
    return DEFAULT_NUVIO_AUTOPLAY_FILTERS;
  }
}

export function saveNuvioAutoplayFilters(filters: NuvioAutoplayFilters): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTOPLAY_FILTERS_STORAGE_KEY, JSON.stringify(filters));
  } catch {}
}

export function parseStreamSizeGb(sizeStr?: string): number | null {
  if (!sizeStr || typeof sizeStr !== 'string') return null;
  const m = sizeStr.match(/(\d+(?:[.,]\d+)?)\s*(tb|gib|gb|mib|mb|kib|kb)\b/i);
  if (!m) return null;
  const value = parseFloat(m[1].replace(',', '.'));
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = m[2].toLowerCase();
  if (unit === 'tb') return value * 1024;
  if (unit === 'gb' || unit === 'gib') return value;
  if (unit === 'mb' || unit === 'mib') return value / 1024;
  if (unit === 'kb' || unit === 'kib') return value / (1024 * 1024);
  return null;
}

export function extractStreamSizeGb(stream: AddonStreamItem): number | null {
  if (stream.size) {
    const parsed = parseStreamSizeGb(stream.size);
    if (parsed !== null) return parsed;
  }
  const combined = `${stream.title || ''} ${stream.rawDetails || ''} ${stream.name || ''}`;
  return parseStreamSizeGb(combined);
}

export function detectStreamHdr(stream: AddonStreamItem): boolean {
  const text = `${stream.name || ''} ${stream.title || ''} ${stream.videoCodec || ''} ${stream.quality || ''} ${stream.rawDetails || ''}`;
  return /\b(hdr10\+?|hdr|dv|dovi|dolby[\s._-]*vision|hlg)\b/i.test(text);
}

const AUDIO_LANG_PATTERNS: Record<Exclude<AutoplayAudioLangPref, 'any'>, RegExp> = {
  en: /\b(eng|english)\b/i,
  ja: /\b(jpn|jap|japanese)\b/i,
  ko: /\b(kor|korean)\b/i,
  hi: /\b(hin|hindi)\b/i,
  es: /\b(spa|esp|spanish|latino|castellano)\b/i,
  fr: /\b(fre|fra|french|vff|vfq|truefrench)\b/i,
  de: /\b(ger|deu|german)\b/i
};

export function detectStreamAudioLangs(stream: AddonStreamItem): string[] {
  const text = `${stream.languageLabel || ''} ${stream.audioLanguages?.join(' ') || ''} ${stream.name || ''} ${stream.title || ''} ${stream.rawDetails || ''}`;
  const found: string[] = [];
  for (const [code, regex] of Object.entries(AUDIO_LANG_PATTERNS)) {
    if (regex.test(text)) found.push(code);
  }
  if (/\bdual[\s._-]*audio\b/i.test(text) && !found.includes('en')) {
    found.push('en');
  }
  return found;
}

export interface ScoredAutoplayStream {
  stream: AddonStreamItem;
  score: number;
  matchesHardConstraints: boolean;
}

export function scoreStreamForAutoplay(
  stream: AddonStreamItem,
  filters: NuvioAutoplayFilters
): ScoredAutoplayStream {
  const cls = classifyStream(stream);
  const rank = getQualityRank(stream);
  const sizeGb = extractStreamSizeGb(stream);
  const isHdr = detectStreamHdr(stream);
  const langs = detectStreamAudioLangs(stream);
  const isCached = Boolean(detectStreamCacheLabel(stream));
  const addonLabel = getAddonGroupLabel(stream).toLowerCase();

  let matchesHardConstraints = true;
  if (!cls.isHealthy || cls.isNuvioCompanion || cls.isDownloadMirror) {
    matchesHardConstraints = false;
  }
  if (filters.directOnly && !cls.isDirectVideo) {
    matchesHardConstraints = false;
  }
  if (filters.cachedOnly && cls.isMagnet && !isCached) {
    matchesHardConstraints = false;
  }
  if (filters.maxSizeGb !== null && sizeGb !== null && sizeGb > filters.maxSizeGb) {
    matchesHardConstraints = false;
  }
  if (filters.hdrPreference === 'avoid' && isHdr) {
    matchesHardConstraints = false;
  }

  let score = 0;

  // Base playability & transport reliability
  if (cls.isHealthy) score += 100;
  if (cls.isNuvioCompanion) score -= 500;
  if (cls.isDownloadMirror) score -= 300;
  if (cls.isDirectVideo) score += 60;
  if (cls.kind === 'hls') score += 45;
  if (cls.kind === 'embed') score += 15;
  if (cls.isMagnet && isCached) score += 50;
  if (cls.isMagnet && !isCached) score -= 40;
  if (isCached) score += 30;
  if (!cls.isMkv) score += 10;

  // Resolution preference
  if (filters.preferredResolution === '4k') {
    score += rank >= 4 ? 80 : rank >= 3 ? 40 : rank >= 2 ? 15 : 0;
  } else if (filters.preferredResolution === '1080p') {
    score += rank >= 3 && rank < 4 ? 80 : rank >= 4 ? 45 : rank >= 2 ? 25 : 0;
  } else if (filters.preferredResolution === '720p') {
    score += rank >= 2 && rank < 3 ? 80 : rank >= 3 && rank < 4 ? 45 : rank >= 4 ? 10 : 0;
  } else {
    score += rank * 15;
  }

  // HDR preference
  if (filters.hdrPreference === 'prefer' && isHdr) score += 40;
  if (filters.hdrPreference === 'avoid' && isHdr) score -= 90;

  // Audio language preference
  if (filters.preferredAudioLang !== 'any') {
    if (langs.includes(filters.preferredAudioLang)) {
      score += 55;
    } else if (langs.length > 0) {
      score -= 15;
    }
  }

  // Preferred addon
  if (filters.preferredAddon !== 'any') {
    const target = filters.preferredAddon.toLowerCase();
    if (addonLabel === target || addonLabel.includes(target)) {
      score += 45;
    }
  }

  // Max file size scoring
  if (filters.maxSizeGb !== null && sizeGb !== null) {
    if (sizeGb <= filters.maxSizeGb) {
      score += 15;
    } else {
      score -= Math.min(120, (sizeGb - filters.maxSizeGb) * 15);
    }
  }

  // Seeder boost for P2P
  if (typeof stream.seeders === 'number' && stream.seeders > 0) {
    score += Math.min(35, Math.log10(stream.seeders + 1) * 16);
  }

  // Prefer playable streams over non-browser-playable ones
  if (stream.isBrowserPlayable) score += 25;

  return { stream, score, matchesHardConstraints };
}

export function rankStreamsForAutoplay(
  streams: AddonStreamItem[],
  filters: NuvioAutoplayFilters
): ScoredAutoplayStream[] {
  return streams
    .map(stream => scoreStreamForAutoplay(stream, filters))
    .sort((a, b) => {
      if (a.matchesHardConstraints !== b.matchesHardConstraints) {
        return a.matchesHardConstraints ? -1 : 1;
      }
      return b.score - a.score;
    });
}

export function rankAndSelectAutoplayStream(
  streams: AddonStreamItem[],
  filters: NuvioAutoplayFilters
): AddonStreamItem | null {
  if (!Array.isArray(streams) || streams.length === 0) return null;
  const ranked = rankStreamsForAutoplay(streams, filters);
  return ranked[0]?.stream || null;
}

/**
 * Matches a preferred 2-letter audio language against available audio tracks.
 */
export function findPreferredAudioTrackIndex(
  tracks: Array<{ language?: string; lang?: string; label?: string; name?: string }>,
  preferredLang: AutoplayAudioLangPref
): number {
  if (!preferredLang || preferredLang === 'any' || tracks.length === 0) return -1;
  const regex = AUDIO_LANG_PATTERNS[preferredLang];
  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    const langField = `${t.language || ''} ${t.lang || ''}`.trim().toLowerCase();
    const labelField = `${t.label || ''} ${t.name || ''}`.trim();
    if (
      langField === preferredLang ||
      langField.startsWith(`${preferredLang}-`) ||
      langField.startsWith(`${preferredLang}_`) ||
      regex.test(langField) ||
      regex.test(labelField)
    ) {
      return i;
    }
  }
  return -1;
}

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

function convertAssTimestampToVtt(ts: string): string | null {
  const m = ts.trim().match(/^(\d+):(\d{2}):(\d{2})[.,](\d{1,3})$/);
  if (!m) return null;
  const h = pad2(parseInt(m[1], 10));
  const min = pad2(parseInt(m[2], 10));
  const sec = pad2(parseInt(m[3], 10));
  const fracRaw = m[4];
  const ms = fracRaw.length === 1 ? `${fracRaw}00` : fracRaw.length === 2 ? `${fracRaw}0` : fracRaw.slice(0, 3);
  return `${h}:${min}:${sec}.${ms}`;
}

/**
 * Converts uploaded .vtt, .srt, or .ass/.ssa subtitle file contents into valid WebVTT text.
 */
export function convertSubtitleTextToVtt(rawText: string, filename = ''): string {
  const clean = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const ext = filename.toLowerCase().split('.').pop() || '';
  const looksAss =
    ext === 'ass' ||
    ext === 'ssa' ||
    (/\[Events\]/i.test(clean) && /^Dialogue:/im.test(clean));

  if (looksAss) {
    const lines = clean.split('\n');
    const cues: string[] = [];
    for (const rawLine of lines) {
      if (!rawLine.startsWith('Dialogue:')) continue;
      // Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
      const body = rawLine.slice('Dialogue:'.length).trim();
      const parts = body.split(',');
      if (parts.length < 10) continue;
      const startVtt = convertAssTimestampToVtt(parts[1]);
      const endVtt = convertAssTimestampToVtt(parts[2]);
      if (!startVtt || !endVtt) continue;
      const text = parts
        .slice(9)
        .join(',')
        .replace(/\{[^}]*\}/g, '')
        .replace(/\\N|\\n/g, '\n')
        .replace(/\\h/g, ' ')
        .trim();
      if (!text) continue;
      cues.push(`${startVtt} --> ${endVtt}\n${text}`);
    }
    return `WEBVTT\n\n${cues.join('\n\n')}\n`;
  }

  // Already WebVTT?
  if (clean.trimStart().startsWith('WEBVTT')) {
    return clean;
  }

  // Treat as SRT -> normalize comma decimal timestamps to dots
  const normalized = clean.replace(
    /((?:\d{1,2}:)?\d{1,2}:\d{2}),(\d{1,3})\s*-->\s*((?:\d{1,2}:)?\d{1,2}:\d{2}),(\d{1,3})/g,
    '$1.$2 --> $3.$4'
  );
  return `WEBVTT\n\n${normalized.trim()}\n`;
}

export function formatResumeTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}:${pad2(m)}:${pad2(s)}`;
  return `${pad2(m)}:${pad2(s)}`;
}
