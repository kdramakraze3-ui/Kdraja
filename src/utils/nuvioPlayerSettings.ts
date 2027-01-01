import { apiFetch, resolveApiUrl } from '../services/embeddedLocalServer.js';

export type NuvioAccentThemeId = 'white' | 'sky' | 'violet' | 'emerald' | 'amber' | 'rose';

export interface NuvioAccentTheme {
  id: NuvioAccentThemeId;
  label: string;
  hex: string;
  softBg: string;
  border: string;
  contrastText: string;
  glow: string;
}

export const NUVIO_ACCENT_THEMES: Record<NuvioAccentThemeId, NuvioAccentTheme> = {
  white: {
    id: 'white',
    label: 'Cinema White',
    hex: '#f8fafc',
    softBg: 'rgba(248, 250, 252, 0.16)',
    border: 'rgba(248, 250, 252, 0.38)',
    contrastText: '#09090b',
    glow: 'rgba(248, 250, 252, 0.45)'
  },
  sky: {
    id: 'sky',
    label: 'Stream Sky',
    hex: '#38bdf8',
    softBg: 'rgba(56, 189, 248, 0.18)',
    border: 'rgba(56, 189, 248, 0.42)',
    contrastText: '#061522',
    glow: 'rgba(56, 189, 248, 0.5)'
  },
  violet: {
    id: 'violet',
    label: 'Nuvio Violet',
    hex: '#a78bfa',
    softBg: 'rgba(167, 139, 250, 0.18)',
    border: 'rgba(167, 139, 250, 0.42)',
    contrastText: '#110a26',
    glow: 'rgba(167, 139, 250, 0.5)'
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald',
    hex: '#34d399',
    softBg: 'rgba(52, 211, 153, 0.18)',
    border: 'rgba(52, 211, 153, 0.42)',
    contrastText: '#041f16',
    glow: 'rgba(52, 211, 153, 0.45)'
  },
  amber: {
    id: 'amber',
    label: 'Gold',
    hex: '#fbbf24',
    softBg: 'rgba(251, 191, 36, 0.18)',
    border: 'rgba(251, 191, 36, 0.42)',
    contrastText: '#1c1100',
    glow: 'rgba(251, 191, 36, 0.5)'
  },
  rose: {
    id: 'rose',
    label: 'Crimson',
    hex: '#fb7185',
    softBg: 'rgba(251, 113, 133, 0.18)',
    border: 'rgba(251, 113, 133, 0.42)',
    contrastText: '#26040b',
    glow: 'rgba(251, 113, 133, 0.48)'
  }
};

export const NUVIO_ACCENT_LIST: NuvioAccentTheme[] = Object.values(NUVIO_ACCENT_THEMES);

export type SubtitleTextColor = 'white' | 'yellow' | 'cyan';
export type SubtitleBackgroundStyle = 'soft' | 'box' | 'none';
export type SubtitleFontFamily = 'default' | 'sans' | 'serif' | 'mono';
export type NightModeDrcLevel = 'off' | 'light' | 'medium' | 'strong';

export interface NuvioLayoutMetrics {
  tier: 'phone' | 'tablet' | 'laptop' | 'desktop';
  horizontalPaddingPx: number;
  verticalPaddingPx: number;
  titleSizePx: number;
  subtitleSizePx: number;
  metaSizePx: number;
  centerGapPx: number;
  centerLiftPx: number;
  sideButtonSizePx: number;
  sideIconSizePx: number;
  playButtonSizePx: number;
  playIconSizePx: number;
  headerButtonSizePx: number;
  headerIconSizePx: number;
  toolbarButtonSizePx: number;
  toolbarIconSizePx: number;
}

export function getNuvioLayoutMetrics(viewportWidth: number): NuvioLayoutMetrics {
  if (viewportWidth >= 1440) {
    return {
      tier: 'desktop',
      horizontalPaddingPx: 32,
      verticalPaddingPx: 24,
      titleSizePx: 28,
      subtitleSizePx: 16,
      metaSizePx: 14,
      centerGapPx: 112,
      centerLiftPx: 16,
      sideButtonSizePx: 54,
      sideIconSizePx: 34,
      playButtonSizePx: 72,
      playIconSizePx: 44,
      headerButtonSizePx: 44,
      headerIconSizePx: 24,
      toolbarButtonSizePx: 48,
      toolbarIconSizePx: 24
    };
  }
  if (viewportWidth >= 1024) {
    return {
      tier: 'laptop',
      horizontalPaddingPx: 28,
      verticalPaddingPx: 20,
      titleSizePx: 24,
      subtitleSizePx: 15,
      metaSizePx: 13,
      centerGapPx: 88,
      centerLiftPx: 14,
      sideButtonSizePx: 52,
      sideIconSizePx: 32,
      playButtonSizePx: 68,
      playIconSizePx: 42,
      headerButtonSizePx: 42,
      headerIconSizePx: 22,
      toolbarButtonSizePx: 48,
      toolbarIconSizePx: 24
    };
  }
  if (viewportWidth >= 768) {
    return {
      tier: 'tablet',
      horizontalPaddingPx: 24,
      verticalPaddingPx: 18,
      titleSizePx: 22,
      subtitleSizePx: 15,
      metaSizePx: 13,
      centerGapPx: 72,
      centerLiftPx: 12,
      sideButtonSizePx: 48,
      sideIconSizePx: 28,
      playButtonSizePx: 64,
      playIconSizePx: 38,
      headerButtonSizePx: 40,
      headerIconSizePx: 22,
      toolbarButtonSizePx: 48,
      toolbarIconSizePx: 24
    };
  }
  return {
    tier: 'phone',
    horizontalPaddingPx: 20,
    verticalPaddingPx: 16,
    titleSizePx: 18,
    subtitleSizePx: 14,
    metaSizePx: 12,
    centerGapPx: 56,
    centerLiftPx: 10,
    sideButtonSizePx: 46,
    sideIconSizePx: 26,
    playButtonSizePx: 60,
    playIconSizePx: 34,
    headerButtonSizePx: 36,
    headerIconSizePx: 20,
    toolbarButtonSizePx: 48,
    toolbarIconSizePx: 24
  };
}

export interface NuvioPlayerPreferences {
  accentTheme: NuvioAccentThemeId;
  useLegacyLayout: boolean;
  showOsdClock: boolean;
  showPauseOverlay: boolean;
  showOpeningOverlay: boolean;
  touchGesturesEnabled: boolean;
  rememberBrightness: boolean;
  brightnessLevel: number;
  showChapterTitle: boolean;
  autoSkipIntro: boolean;
  autoSkipRecap: boolean;
  autoSkipCredits: boolean;
  subtitleColor: SubtitleTextColor;
  subtitleBg: SubtitleBackgroundStyle;
  subtitleBold: boolean;
  subtitleFont: SubtitleFontFamily;
  subtitleFontSizePx: number;
  subtitleOutlineWidthPx: 0 | 1 | 2 | 3;
  subtitleShadow: boolean;
  assUseCustomStyle: boolean;
  stripSdh: boolean;
  nightModeLevel: NightModeDrcLevel;
  audioAmplificationDb: number;
  keepAudioAmplification: boolean;
  skipStepSeconds: 5 | 10 | 15 | 30;
  stillWatchingLimit: 0 | 2 | 3 | 4 | 5 | 6;
  preferBingeGroup: boolean;
  watchedThresholdPercent: number;
  showInLibraryBadge: boolean;
}

export const DEFAULT_NUVIO_PLAYER_PREFS: NuvioPlayerPreferences = {
  accentTheme: 'white',
  useLegacyLayout: false,
  showOsdClock: true,
  showPauseOverlay: true,
  showOpeningOverlay: true,
  touchGesturesEnabled: true,
  rememberBrightness: true,
  brightnessLevel: 100,
  showChapterTitle: true,
  autoSkipIntro: false,
  autoSkipRecap: false,
  autoSkipCredits: false,
  subtitleColor: 'white',
  subtitleBg: 'soft',
  subtitleBold: false,
  subtitleFont: 'default',
  subtitleFontSizePx: 16,
  subtitleOutlineWidthPx: 0,
  subtitleShadow: true,
  assUseCustomStyle: false,
  stripSdh: false,
  nightModeLevel: 'off',
  audioAmplificationDb: 0,
  keepAudioAmplification: true,
  skipStepSeconds: 10,
  stillWatchingLimit: 0,
  preferBingeGroup: true,
  watchedThresholdPercent: 85,
  showInLibraryBadge: true
};

const PREFS_STORAGE_KEY = 'nuvio_streamx_player_prefs_v1';

export function loadNuvioPlayerPreferences(): NuvioPlayerPreferences {
  if (typeof window === 'undefined') return DEFAULT_NUVIO_PLAYER_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_NUVIO_PLAYER_PREFS;
    const parsed = JSON.parse(raw) as Partial<NuvioPlayerPreferences>;
    const accentTheme =
      parsed.accentTheme && parsed.accentTheme in NUVIO_ACCENT_THEMES
        ? parsed.accentTheme
        : DEFAULT_NUVIO_PLAYER_PREFS.accentTheme;
    const subtitleColor: SubtitleTextColor =
      parsed.subtitleColor === 'yellow' || parsed.subtitleColor === 'cyan'
        ? parsed.subtitleColor
        : 'white';
    const subtitleBg: SubtitleBackgroundStyle =
      parsed.subtitleBg === 'box' || parsed.subtitleBg === 'none'
        ? parsed.subtitleBg
        : 'soft';
    const subtitleFont: SubtitleFontFamily =
      parsed.subtitleFont === 'sans' ||
      parsed.subtitleFont === 'serif' ||
      parsed.subtitleFont === 'mono'
        ? parsed.subtitleFont
        : 'default';
    const nightModeLevel: NightModeDrcLevel =
      parsed.nightModeLevel === 'light' ||
      parsed.nightModeLevel === 'medium' ||
      parsed.nightModeLevel === 'strong'
        ? parsed.nightModeLevel
        : 'off';
    const skipStepSeconds: 5 | 10 | 15 | 30 =
      parsed.skipStepSeconds === 5 ||
      parsed.skipStepSeconds === 15 ||
      parsed.skipStepSeconds === 30
        ? parsed.skipStepSeconds
        : 10;
    const stillWatchingLimit: 0 | 2 | 3 | 4 | 5 | 6 =
      parsed.stillWatchingLimit === 2 ||
      parsed.stillWatchingLimit === 3 ||
      parsed.stillWatchingLimit === 4 ||
      parsed.stillWatchingLimit === 5 ||
      parsed.stillWatchingLimit === 6
        ? parsed.stillWatchingLimit
        : 0;
    const watchedThresholdPercent =
      typeof parsed.watchedThresholdPercent === 'number' && Number.isFinite(parsed.watchedThresholdPercent)
        ? Math.max(50, Math.min(98, Math.round(parsed.watchedThresholdPercent)))
        : 85;
    const brightnessLevel =
      typeof parsed.brightnessLevel === 'number' && Number.isFinite(parsed.brightnessLevel)
        ? Math.max(10, Math.min(100, Math.round(parsed.brightnessLevel)))
        : 100;
    const audioAmplificationDb =
      typeof parsed.audioAmplificationDb === 'number' && Number.isFinite(parsed.audioAmplificationDb)
        ? Math.max(0, Math.min(6, Math.round(parsed.audioAmplificationDb)))
        : 0;

    const subtitleFontSizePx =
      typeof parsed.subtitleFontSizePx === 'number' && Number.isFinite(parsed.subtitleFontSizePx)
        ? Math.max(12, Math.min(60, Math.round(parsed.subtitleFontSizePx)))
        : 16;
    const subtitleOutlineWidthPx: 0 | 1 | 2 | 3 =
      parsed.subtitleOutlineWidthPx === 1 ||
      parsed.subtitleOutlineWidthPx === 2 ||
      parsed.subtitleOutlineWidthPx === 3
        ? parsed.subtitleOutlineWidthPx
        : 0;

    return {
      accentTheme,
      useLegacyLayout: Boolean(parsed.useLegacyLayout),
      showOsdClock: typeof parsed.showOsdClock === 'boolean' ? parsed.showOsdClock : true,
      showPauseOverlay:
        typeof parsed.showPauseOverlay === 'boolean' ? parsed.showPauseOverlay : true,
      showOpeningOverlay:
        typeof parsed.showOpeningOverlay === 'boolean' ? parsed.showOpeningOverlay : true,
      touchGesturesEnabled:
        typeof parsed.touchGesturesEnabled === 'boolean' ? parsed.touchGesturesEnabled : true,
      rememberBrightness:
        typeof parsed.rememberBrightness === 'boolean' ? parsed.rememberBrightness : true,
      brightnessLevel,
      showChapterTitle:
        typeof parsed.showChapterTitle === 'boolean' ? parsed.showChapterTitle : true,
      autoSkipIntro: Boolean(parsed.autoSkipIntro),
      autoSkipRecap: Boolean(parsed.autoSkipRecap),
      autoSkipCredits: Boolean(parsed.autoSkipCredits),
      subtitleColor,
      subtitleBg,
      subtitleBold: Boolean(parsed.subtitleBold),
      subtitleFont,
      subtitleFontSizePx,
      subtitleOutlineWidthPx,
      subtitleShadow: typeof parsed.subtitleShadow === 'boolean' ? parsed.subtitleShadow : true,
      assUseCustomStyle: Boolean(parsed.assUseCustomStyle),
      stripSdh: Boolean(parsed.stripSdh),
      nightModeLevel,
      audioAmplificationDb,
      keepAudioAmplification:
        typeof parsed.keepAudioAmplification === 'boolean' ? parsed.keepAudioAmplification : true,
      skipStepSeconds,
      stillWatchingLimit,
      preferBingeGroup:
        typeof parsed.preferBingeGroup === 'boolean' ? parsed.preferBingeGroup : true,
      watchedThresholdPercent,
      showInLibraryBadge:
        typeof parsed.showInLibraryBadge === 'boolean' ? parsed.showInLibraryBadge : true
    };
  } catch {
    return DEFAULT_NUVIO_PLAYER_PREFS;
  }
}

export function saveNuvioPlayerPreferences(prefs: NuvioPlayerPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {}
}

export function getSubtitleColorHex(color: SubtitleTextColor): string {
  switch (color) {
    case 'yellow':
      return '#fde047';
    case 'cyan':
      return '#67e8f9';
    case 'white':
    default:
      return '#ffffff';
  }
}

export function getSubtitleFontCss(font: SubtitleFontFamily): string {
  switch (font) {
    case 'sans':
      return 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    case 'serif':
      return 'Georgia, "Times New Roman", serif';
    case 'mono':
      return 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    case 'default':
    default:
      return 'var(--font-sans, system-ui, sans-serif)';
  }
}

export function buildSubtitleTextShadowCss(
  outlineWidthPx: 0 | 1 | 2 | 3,
  includeShadow: boolean
): string {
  const parts: string[] = [];
  if (outlineWidthPx > 0) {
    const w = outlineWidthPx;
    parts.push(
      `-${w}px -${w}px 0 rgba(0,0,0,0.96)`,
      `${w}px -${w}px 0 rgba(0,0,0,0.96)`,
      `-${w}px ${w}px 0 rgba(0,0,0,0.96)`,
      `${w}px ${w}px 0 rgba(0,0,0,0.96)`,
      `0 -${w}px 0 rgba(0,0,0,0.96)`,
      `0 ${w}px 0 rgba(0,0,0,0.96)`,
      `-${w}px 0 0 rgba(0,0,0,0.96)`,
      `${w}px 0 0 rgba(0,0,0,0.96)`
    );
  }
  if (includeShadow) {
    parts.push('0 2px 6px rgba(0,0,0,1)', '0 0 3px rgba(0,0,0,1)');
  }
  return parts.length > 0 ? parts.join(', ') : 'none';
}

export function stripSdhText(raw: string): string {
  if (!raw) return raw;
  const cleanedLines = raw
    .split('\n')
    .map(line =>
      line
        .replace(/\[[^\]]*\]/g, '')
        .replace(/\([^)]*\)/g, '')
        .replace(/♪[^♪]*♪/g, '')
        .replace(/♪/g, '')
        .replace(/^[A-Z0-9\s]{2,20}:\s+/g, '')
        .replace(/^-\s*$/g, '')
        .trim()
    )
    .filter(line => line.length > 0);
  return cleanedLines.join('\n').trim();
}

export type SkipSegmentKind = 'intro' | 'recap' | 'outro' | 'preview';

export interface SkipSegment {
  kind: SkipSegmentKind;
  label: string;
  startSec: number;
  endSec: number;
}

const skipSegmentCache = new Map<string, SkipSegment[]>();

function normalizeSkipNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return null;
}

function segmentLabel(kind: SkipSegmentKind): string {
  switch (kind) {
    case 'recap':
      return 'Recap';
    case 'outro':
      return 'Credits';
    case 'preview':
      return 'Preview';
    case 'intro':
    default:
      return 'Intro';
  }
}

function parseIntroDbPayload(data: unknown): SkipSegment[] {
  if (!data || typeof data !== 'object') return [];
  const obj = data as Record<string, unknown>;
  const segments: SkipSegment[] = [];

  const pushIfValid = (kind: SkipSegmentKind, raw: unknown) => {
    if (!raw || typeof raw !== 'object') return;
    const item = raw as Record<string, unknown>;
    const startSec = normalizeSkipNumber(item.start_sec ?? item.start ?? item.startTime);
    const endSec = normalizeSkipNumber(item.end_sec ?? item.end ?? item.endTime);
    if (startSec !== null && endSec !== null && endSec > startSec + 3) {
      segments.push({
        kind,
        label: segmentLabel(kind),
        startSec,
        endSec
      });
    }
  };

  pushIfValid('intro', obj.intro);
  pushIfValid('recap', obj.recap);
  pushIfValid('outro', obj.outro ?? obj.credits);
  pushIfValid('preview', obj.preview);

  if (Array.isArray(obj.segments)) {
    for (const raw of obj.segments) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>;
      const rawKind = String(item.type || item.kind || '').toLowerCase();
      let kind: SkipSegmentKind | null = null;
      if (rawKind.includes('intro') || rawKind === 'op') kind = 'intro';
      else if (rawKind.includes('recap')) kind = 'recap';
      else if (rawKind.includes('outro') || rawKind.includes('credit') || rawKind === 'ed') {
        kind = 'outro';
      } else if (rawKind.includes('preview')) kind = 'preview';
      if (kind) pushIfValid(kind, item);
    }
  }

  return segments.sort((a, b) => a.startSec - b.startSec);
}

/**
 * Fetches real skip segments (intro, recap, credits) from IntroDB when an IMDb ID is known.
 * Fails silently and returns [] on network/CORS issues or missing entries.
 */
export async function fetchSkipSegments(params: {
  imdbId?: string;
  season?: number;
  episode?: number;
}): Promise<SkipSegment[]> {
  const cleanImdb = (params.imdbId || '').trim();
  if (!/^tt\d{5,}$/i.test(cleanImdb)) return [];

  const hasEpisode =
    typeof params.season === 'number' &&
    params.season > 0 &&
    typeof params.episode === 'number' &&
    params.episode > 0;
  const cacheKey = hasEpisode
    ? `${cleanImdb}:s${params.season}e${params.episode}`
    : `${cleanImdb}:movie`;

  const cached = skipSegmentCache.get(cacheKey);
  if (cached) return cached;

  const qs = new URLSearchParams({ imdb_id: cleanImdb });
  if (hasEpisode) {
    qs.set('season', String(params.season));
    qs.set('episode', String(params.episode));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const endpoint = resolveApiUrl(`/api/introdb/segments?${qs.toString()}`);
    const res = await apiFetch(endpoint, {
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) {
      skipSegmentCache.set(cacheKey, []);
      return [];
    }
    const json = await res.json();
    const parsed = parseIntroDbPayload(json);
    skipSegmentCache.set(cacheKey, parsed);
    return parsed;
  } catch {
    skipSegmentCache.set(cacheKey, []);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export function findActiveSkipSegment(
  segments: SkipSegment[],
  currentTimeSec: number
): SkipSegment | null {
  if (!segments.length || !Number.isFinite(currentTimeSec)) return null;
  for (const seg of segments) {
    if (currentTimeSec >= seg.startSec && currentTimeSec < seg.endSec - 0.8) {
      return seg;
    }
  }
  return null;
}

export function formatOsdClock(date = new Date()): string {
  try {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    const h = String(date.getHours()).padStart(2, '0');
    const m = String(date.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  }
}
