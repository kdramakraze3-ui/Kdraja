export const STREAILER_ADDON_ID = 'org.streailer.trailer';
export const STREAILER_MANIFEST_URL =
  'https://streailer.elfhosted.com/%7B%22language%22%3A%22en-US%22%2C%22playerTarget%22%3A%22internal%22%2C%22externalLink%22%3Afalse%2C%22showRecap%22%3Atrue%2C%22onlyRecaps%22%3Afalse%7D/manifest.json';
export const STREAILER_BASE_URL = STREAILER_MANIFEST_URL.replace(/\/manifest\.json$/i, '');

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const DONATION_RE = /donation|donate|support the servers/i;
const RECAP_SEASON_RE = /recap\s*(?:season|s)?\s*(\d+)/i;

const CACHE_TTL_MS = 30 * 60 * 1000;
const EMPTY_CACHE_TTL_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5500;
const MAX_CACHE_ENTRIES = 500;

export interface StreailerStream {
  name?: string;
  title?: string;
  description?: string;
  ytId?: string;
  externalUrl?: string;
  behaviorHints?: {
    bingeGroup?: string;
    notWebReady?: boolean;
    [key: string]: unknown;
  };
}

export interface StreailerVideoItem {
  key: string;
  name: string;
  site: 'YouTube';
  type: 'Trailer' | 'Recap';
  source: 'streailer';
  seasonNumber?: number;
  recapSeasonNumber?: number;
}

export interface ParsedStreailerResult {
  trailer: StreailerVideoItem | null;
  recaps: StreailerVideoItem[];
  primaryRecap: StreailerVideoItem | null;
}

export interface FetchStreailerParams {
  mediaType: 'movie' | 'tv';
  tmdbId?: number;
  imdbId?: string | null;
  seasonNumber?: number;
  baseUrl?: string;
  manifestUrl?: string;
  timeoutMs?: number;
}

interface CacheEntry {
  value: ParsedStreailerResult;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();

export interface StreailerManifestConfig {
  showRecap: boolean;
  onlyRecaps: boolean;
}

export function resolveStreailerBaseUrl(manifestUrl?: string | null): string {
  const raw = String(manifestUrl || '').trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return STREAILER_BASE_URL;
  return raw.replace(/\/manifest\.json(?:\?.*)?$/i, '').replace(/\/+$/, '');
}

export function parseStreailerManifestConfig(manifestUrl?: string | null): StreailerManifestConfig {
  const defaults: StreailerManifestConfig = { showRecap: true, onlyRecaps: false };
  const raw = String(manifestUrl || '').trim();
  if (!raw) return defaults;

  const tryParseJson = (candidate: string): StreailerManifestConfig | null => {
    try {
      const obj = JSON.parse(candidate);
      if (!obj || typeof obj !== 'object') return null;
      return {
        showRecap: obj.showRecap !== false,
        onlyRecaps: obj.onlyRecaps === true,
      };
    } catch {
      return null;
    }
  };

  const parts = raw.split('/');
  for (const part of parts) {
    if (!part) continue;
    try {
      const decoded = decodeURIComponent(part);
      if (decoded.trim().startsWith('{')) {
        const parsed = tryParseJson(decoded.trim());
        if (parsed) return parsed;
      }
    } catch {
      // ignore malformed URI segments
    }
  }
  return defaults;
}

export function isDonationStream(stream: StreailerStream | null | undefined): boolean {
  if (!stream) return true;
  if (typeof stream.externalUrl === 'string' && stream.externalUrl.trim()) return true;
  const text = `${stream.name || ''} ${stream.title || ''} ${stream.description || ''}`;
  return DONATION_RE.test(text);
}

export function parseRecapSeasonNumber(text: string): number | undefined {
  const match = text.match(RECAP_SEASON_RE);
  if (!match) return undefined;
  const parsed = parseInt(match[1], 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

export function parseStreailerStreams(
  streams: StreailerStream[] | null | undefined,
  seasonNumber?: number,
  config?: Partial<StreailerManifestConfig>
): ParsedStreailerResult {
  const empty: ParsedStreailerResult = { trailer: null, recaps: [], primaryRecap: null };
  if (!Array.isArray(streams) || streams.length === 0) return empty;

  const showRecap = config?.showRecap !== false;
  const onlyRecaps = config?.onlyRecaps === true;

  let trailer: StreailerVideoItem | null = null;
  const recaps: StreailerVideoItem[] = [];
  const seenKeys = new Set<string>();

  for (const stream of streams) {
    if (isDonationStream(stream)) continue;
    const ytId = typeof stream.ytId === 'string' ? stream.ytId.trim() : '';
    if (!YOUTUBE_ID_RE.test(ytId)) continue;
    if (seenKeys.has(ytId)) continue;
    seenKeys.add(ytId);

    const rawName = String(stream.name || '').trim();
    const rawTitle = String(stream.title || stream.description || '').trim();
    const bingeGroup = String(stream.behaviorHints?.bingeGroup || '').toLowerCase();
    const isRecap = bingeGroup === 'recap' || /recap/i.test(rawName);
    const isTrailer = bingeGroup === 'trailer' || /trailer/i.test(rawName);

    if (isRecap) {
      if (!showRecap) continue;
      const recapSeasonNumber = parseRecapSeasonNumber(`${rawName} ${rawTitle}`);
      recaps.push({
        key: ytId,
        name: rawTitle || rawName.replace(/^[^\w]+/, '').trim() || 'Season Recap',
        site: 'YouTube',
        type: 'Recap',
        source: 'streailer',
        seasonNumber,
        recapSeasonNumber,
      });
    } else if (!onlyRecaps && (isTrailer || !trailer)) {
      if (!trailer) {
        trailer = {
          key: ytId,
          name: rawTitle || (seasonNumber !== undefined ? `Season ${seasonNumber} Trailer` : 'Official Trailer'),
          site: 'YouTube',
          type: 'Trailer',
          source: 'streailer',
          seasonNumber,
        };
      }
    }
  }

  return {
    trailer,
    recaps,
    primaryRecap: recaps[0] || null,
  };
}

export function buildStreailerStreamUrl(
  baseUrl: string,
  mediaType: 'movie' | 'tv',
  id: string,
  seasonNumber?: number
): string {
  const stremioType = mediaType === 'tv' ? 'series' : 'movie';
  const cleanId = id.trim();
  const hasExplicitSeason = typeof seasonNumber === 'number' && Number.isInteger(seasonNumber) && seasonNumber >= 1;
  const streamId =
    mediaType === 'tv'
      ? cleanId.includes(':') && !cleanId.startsWith('tmdb:') && !cleanId.startsWith('kitsu:')
        ? cleanId
        : hasExplicitSeason && (/^tmdb:\d+$/.test(cleanId) || /^tt\d+$/.test(cleanId) || /^kitsu:\d+$/.test(cleanId))
        ? `${cleanId}:${seasonNumber}:1`
        : cleanId
      : cleanId;
  return `${baseUrl.replace(/\/+$/, '')}/stream/${stremioType}/${encodeURIComponent(streamId)}.json`;
}

function setCache(key: string, value: ParsedStreailerResult): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  const hasAny = Boolean(value.trailer || value.recaps.length > 0);
  cache.set(key, {
    value,
    expiresAt: Date.now() + (hasAny ? CACHE_TTL_MS : EMPTY_CACHE_TTL_MS),
  });
}

async function fetchStreailerJson(url: string, timeoutMs: number): Promise<StreailerStream[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; NuvioFork/1.0)',
      },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { streams?: StreailerStream[] };
    return Array.isArray(data?.streams) ? data.streams : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export function buildCandidateIds(params: Pick<FetchStreailerParams, 'tmdbId' | 'imdbId'>): string[] {
  const ids: string[] = [];
  const imdb = typeof params.imdbId === 'string' ? params.imdbId.trim() : '';
  if (/^tt\d+$/i.test(imdb)) ids.push(imdb);
  if (typeof params.tmdbId === 'number' && Number.isInteger(params.tmdbId) && params.tmdbId > 0) {
    ids.push(`tmdb:${params.tmdbId}`);
  }
  return ids;
}

export async function fetchStreailerVideos(params: FetchStreailerParams): Promise<ParsedStreailerResult> {
  const empty: ParsedStreailerResult = { trailer: null, recaps: [], primaryRecap: null };
  const candidateIds = buildCandidateIds(params);
  if (candidateIds.length === 0) return empty;

  const baseUrl = params.baseUrl ? params.baseUrl.replace(/\/+$/, '') : resolveStreailerBaseUrl(params.manifestUrl);
  const manifestCfg = parseStreailerManifestConfig(params.manifestUrl || baseUrl);
  const season =
    params.mediaType === 'tv' && typeof params.seasonNumber === 'number' && Number.isInteger(params.seasonNumber) && params.seasonNumber >= 0
      ? params.seasonNumber
      : undefined;
  const effectiveSeason = params.mediaType === 'tv' && season !== undefined && season >= 1 ? season : undefined;

  const cacheKey = `${baseUrl}|${manifestCfg.showRecap}|${manifestCfg.onlyRecaps}|${params.mediaType}|${candidateIds.join(',')}|${effectiveSeason ?? 'series'}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const timeoutMs = params.timeoutMs ?? FETCH_TIMEOUT_MS;
  let bestResult: ParsedStreailerResult = empty;

  for (const id of candidateIds) {
    const url = buildStreailerStreamUrl(baseUrl, params.mediaType, id, effectiveSeason);
    const streams = await fetchStreailerJson(url, timeoutMs);
    const parsed = parseStreailerStreams(streams, effectiveSeason, manifestCfg);
    if (parsed.trailer || parsed.recaps.length > 0) {
      bestResult = parsed;
      break;
    }
  }

  // Fallback chain when no trailer was found:
  // - If a specific TV season was requested, fall back to the series-level official trailer first.
  // - If series-level lookup returned no trailer, fall back to season 1 as last resort.
  if (!manifestCfg.onlyRecaps && params.mediaType === 'tv' && !bestResult.trailer) {
    const fallbackSeasons: Array<number | undefined> =
      effectiveSeason !== undefined
        ? effectiveSeason > 1
          ? [undefined, 1]
          : [undefined]
        : [1];
    for (const fallbackSeason of fallbackSeasons) {
      if (bestResult.trailer) break;
      for (const id of candidateIds) {
        const url = buildStreailerStreamUrl(baseUrl, 'tv', id, fallbackSeason);
        const streams = await fetchStreailerJson(url, timeoutMs);
        const parsed = parseStreailerStreams(streams, fallbackSeason, manifestCfg);
        if (parsed.trailer) {
          bestResult = {
            trailer: parsed.trailer,
            recaps: bestResult.recaps.length > 0 ? bestResult.recaps : parsed.recaps,
            primaryRecap: bestResult.primaryRecap || parsed.primaryRecap,
          };
          break;
        }
      }
    }
  }

  setCache(cacheKey, bestResult);
  return bestResult;
}

export function clearStreailerCache(): void {
  cache.clear();
}
