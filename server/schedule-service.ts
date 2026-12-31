import { AiringScheduleItem } from './types.js';
import { tmdb } from './tmdb.js';
import { db } from './db.js';

interface ScheduleCacheEntry {
  key: string;
  fetchedAt: number;
  items: AiringScheduleItem[];
}

const CACHE_TTL_MS = 1000 * 60 * 10; // 10 minutes
let scheduleCache: ScheduleCacheEntry | null = null;

function isValidDateKey(val?: string | null): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function stripHtml(raw?: string | null): string {
  if (!raw) return '';
  return raw.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

function parseTmdbTvId(rawId?: string): number | null {
  if (!rawId) return null;
  const match = /^tmdb-tv-(\d+)$/i.exec(rawId);
  if (match) return Number(match[1]);
  if (/^\d+$/.test(rawId)) return Number(rawId);
  return null;
}

function isAnimeLike(genres: string[], language?: string, country?: string): boolean {
  const lowerGenres = genres.map(g => g.toLowerCase());
  if (lowerGenres.includes('anime')) return true;
  const lang = (language || '').toLowerCase();
  const ctry = (country || '').toUpperCase();
  return (lang === 'ja' || lang === 'japanese' || ctry === 'JP') &&
    lowerGenres.some(g => g === 'animation' || g === 'anime');
}

function isKdramaLike(language?: string, country?: string): boolean {
  const lang = (language || '').toLowerCase();
  const ctry = (country || '').toUpperCase();
  return lang === 'ko' || lang === 'korean' || ctry === 'KR';
}

/**
 * Enriches TMDB TV IDs with their real live episode air dates (`next_episode_to_air` / `last_episode_to_air`),
 * real episode titles, real season/episode numbers, and real network names.
 */
async function enrichTmdbShowsWithRealEpisodes(tmdbIds: number[]): Promise<AiringScheduleItem[]> {
  if (!tmdb.isConfigured() || tmdbIds.length === 0) return [];
  const uniqueIds = Array.from(new Set(tmdbIds)).slice(0, 48);

  const settled = await Promise.allSettled(
    uniqueIds.map(async tvId => {
      const detail = await tmdb.getTvDetailsRaw(tvId);
      if (!detail || !detail.id || !detail.name) return null;

      // Prefer upcoming next_episode_to_air; fall back to most recent aired episode
      const ep = detail.next_episode_to_air || detail.last_episode_to_air;
      const airDate = ep?.air_date;
      if (!isValidDateKey(airDate)) return null;

      const genres: string[] = Array.isArray(detail.genres)
        ? detail.genres.map((g: any) => String(g.name || '')).filter(Boolean)
        : [];
      const originCountries: string[] = Array.isArray(detail.origin_country) ? detail.origin_country : [];
      const primaryCountry = originCountries[0] || '';
      const networkName =
        detail.networks?.[0]?.name ||
        detail.production_companies?.[0]?.name ||
        undefined;

      const item: AiringScheduleItem = {
        id: `tmdb-tv-${detail.id}`,
        tmdbId: Number(detail.id),
        title: String(detail.name),
        mediaType: 'tv',
        posterUrl: detail.poster_path ? `https://image.tmdb.org/t/p/w500${detail.poster_path}` : '',
        backdropUrl: detail.backdrop_path ? `https://image.tmdb.org/t/p/w1280${detail.backdrop_path}` : '',
        voteAverage: typeof detail.vote_average === 'number' ? Math.round(detail.vote_average * 10) / 10 : 0,
        overview: stripHtml(ep?.overview) || stripHtml(detail.overview) || '',
        airDate,
        network: networkName,
        seasonNumber: typeof ep?.season_number === 'number' ? ep.season_number : undefined,
        episodeNumber: typeof ep?.episode_number === 'number' ? ep.episode_number : undefined,
        episodeTitle: typeof ep?.name === 'string' && ep.name.trim() ? ep.name.trim() : undefined,
        isAnime: isAnimeLike(genres, detail.original_language, primaryCountry),
        isKdrama: isKdramaLike(detail.original_language, primaryCountry),
        genres,
        status: typeof detail.status === 'string' ? detail.status : undefined
      };
      return item;
    })
  );

  const items: AiringScheduleItem[] = [];
  for (const r of settled) {
    if (r.status === 'fulfilled' && r.value) items.push(r.value);
  }
  return items;
}

/**
 * Air Schedule strictly scoped to:
 * 1) Shows the user added to Tracking / Watchlist (`db.getTracking()`)
 * 2) Shows currently in the app's Trending TV rows (`tmdb.getTrending('tv', 'day' | 'week')`)
 */
export async function getLiveAiringSchedule(options: {
  month?: string;
  forceRefresh?: boolean;
} = {}): Promise<AiringScheduleItem[]> {
  const todayKey = new Date().toISOString().split('T')[0];

  // 1. Collect user's tracked / watchlist TV show IDs
  const trackedTvIds: number[] = [];
  const trackedSet = new Set<number>();
  try {
    const trackedList = db.getTracking();
    for (const rec of trackedList) {
      if (!rec || rec.status === 'untracked') continue;
      if (rec.mediaType !== 'tv') continue;
      const tmdbId =
        parseTmdbTvId(rec.mediaId) ??
        (typeof rec.tmdbId === 'number' ? rec.tmdbId : null);
      if (tmdbId && !trackedSet.has(tmdbId)) {
        trackedSet.add(tmdbId);
        trackedTvIds.push(tmdbId);
      }
    }
  } catch {
    // non-fatal
  }

  // Cache key includes tracked IDs so adding/removing a show updates the schedule immediately
  const cacheKey = `${todayKey}::${trackedTvIds.slice().sort((a, b) => a - b).join(',')}`;
  if (!options.forceRefresh && scheduleCache && scheduleCache.key === cacheKey && Date.now() - scheduleCache.fetchedAt < CACHE_TTL_MS) {
    return scheduleCache.items;
  }

  // 2. Collect live Trending TV show IDs from the same TMDB Trending feed used by Home rows
  const trendingTvIds: number[] = [];
  const seen = new Set<number>(trackedTvIds);
  if (tmdb.isConfigured()) {
    const [dayRes, weekRes] = await Promise.allSettled([
      tmdb.getTrending('tv', 'day', 1),
      tmdb.getTrending('tv', 'week', 1)
    ]);
    for (const res of [dayRes, weekRes]) {
      if (res.status !== 'fulfilled' || !Array.isArray(res.value)) continue;
      for (const stub of res.value) {
        const id = typeof stub.tmdbId === 'number' ? stub.tmdbId : parseTmdbTvId(stub.id);
        if (id && !seen.has(id)) {
          seen.add(id);
          trendingTvIds.push(id);
        }
      }
    }
  }

  // Combine strictly tracked + trending TV IDs
  const allIds = [...trackedTvIds, ...trendingTvIds.slice(0, 28)];
  const enriched = await enrichTmdbShowsWithRealEpisodes(allIds);

  // Sort: upcoming episodes soonest first, then tracked shows, then recent episodes newest first
  const sorted = enriched.sort((a, b) => {
    const aUpcoming = a.airDate >= todayKey;
    const bUpcoming = b.airDate >= todayKey;
    if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;
    const aTracked = trackedSet.has(a.tmdbId);
    const bTracked = trackedSet.has(b.tmdbId);
    if (aUpcoming) {
      return a.airDate.localeCompare(b.airDate) || (aTracked === bTracked ? 0 : aTracked ? -1 : 1) || (b.voteAverage - a.voteAverage);
    }
    return b.airDate.localeCompare(a.airDate) || (aTracked === bTracked ? 0 : aTracked ? -1 : 1) || (b.voteAverage - a.voteAverage);
  });

  scheduleCache = {
    key: cacheKey,
    fetchedAt: Date.now(),
    items: sorted
  };
  return sorted;
}
