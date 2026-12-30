import { NormalizedMediaStub } from './types.js';
import { animeIdMapper } from './anime-id-mapper.js';
import { tmdb } from './tmdb.js';
import { extractShowTitleAndSeason, titleContainsSeason } from './airing-engine.js';

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';
const ANILIST_CACHE_TTL_MS = 60 * 60 * 1000; // 60 minutes (prevents AniList 429 rate limits)
let anilistCooldownUntil = 0;

export type AniListAnimeBucket =
  | 'airing'
  | 'trending'
  | 'top10'
  | 'popular'
  | 'top'
  | 'recent'
  | 'shounen'
  | 'movies';

interface AniListRawMedia {
  id: number;
  idMal?: number | null;
  format?: string | null;
  status?: string | null;
  seasonYear?: number | null;
  startDate?: { year?: number | null } | null;
  averageScore?: number | null;
  popularity?: number | null;
  trending?: number | null;
  genres?: string[] | null;
  description?: string | null;
  bannerImage?: string | null;
  coverImage?: { extraLarge?: string | null; large?: string | null } | null;
  title?: {
    english?: string | null;
    romaji?: string | null;
    native?: string | null;
  } | null;
}

const bucketCache = new Map<string, { items: NormalizedMediaStub[]; source: string; sourceUrl: string; expiry: number }>();
const inFlightQueries = new Map<string, Promise<{ items: NormalizedMediaStub[]; source: string; sourceUrl: string }>>();
let categoryBundleInFlight: Promise<void> | null = null;

// Maps app genre/demographic slugs to exact AniList genre or tag filters
const ANILIST_GENRE_MAP: Record<string, { genre?: string; tag?: string; tmdbGenre?: string }> = {
  action: { genre: 'Action', tmdbGenre: '10759' },
  adventure: { genre: 'Adventure', tmdbGenre: '10759' },
  comedy: { genre: 'Comedy', tmdbGenre: '35' },
  drama: { genre: 'Drama', tmdbGenre: '18' },
  fantasy: { genre: 'Fantasy', tmdbGenre: '10765' },
  'dark-fantasy': { genre: 'Fantasy', tag: 'Dark Fantasy', tmdbGenre: '10765' },
  horror: { genre: 'Horror', tmdbGenre: '9648' },
  mystery: { genre: 'Mystery', tmdbGenre: '9648' },
  psychological: { genre: 'Psychological', tmdbGenre: '9648' },
  romance: { genre: 'Romance', tmdbGenre: '18' },
  'sci-fi': { genre: 'Sci-Fi', tmdbGenre: '10765' },
  cyberpunk: { genre: 'Sci-Fi', tag: 'Cyberpunk', tmdbGenre: '10765' },
  'slice-of-life': { genre: 'Slice of Life', tmdbGenre: '35' },
  sports: { genre: 'Sports', tmdbGenre: '18' },
  supernatural: { genre: 'Supernatural', tmdbGenre: '10765' },
  thriller: { genre: 'Thriller', tmdbGenre: '9648' },
  mecha: { genre: 'Mecha', tmdbGenre: '10765' },
  shounen: { tag: 'Shounen', tmdbGenre: '10759' },
  seinen: { tag: 'Seinen', tmdbGenre: '18' },
  isekai: { tag: 'Isekai', tmdbGenre: '10765' },
  shojo: { tag: 'Shoujo', tmdbGenre: '18' },
  shoujo: { tag: 'Shoujo', tmdbGenre: '18' },
  crime: { tag: 'Crime', tmdbGenre: '80' },
  historical: { tag: 'Historical', tmdbGenre: '18' },
  history: { tag: 'Historical', tmdbGenre: '18' },
  war: { tag: 'War', tmdbGenre: '10768' },
  music: { genre: 'Music', tmdbGenre: '18' },
  animation: {}
};

const MEDIA_FIELDS = `
  id
  idMal
  format
  status
  seasonYear
  startDate { year }
  averageScore
  popularity
  trending
  genres
  description(asHtml: false)
  bannerImage
  coverImage { extraLarge large }
  title { english romaji native }
`;

const ANILIST_SINGLE_QUERY = `
query (
  $page: Int,
  $perPage: Int,
  $format: MediaFormat,
  $status: MediaStatus,
  $statusIn: [MediaStatus],
  $sort: [MediaSort],
  $genre: String,
  $tag: String,
  $minPopularity: Int,
  $minStartDate: FuzzyDateInt,
  $maxStartDate: FuzzyDateInt,
  $minScore: Int
) {
  Page(page: $page, perPage: $perPage) {
    media(
      type: ANIME,
      countryOfOrigin: "JP",
      isAdult: false,
      format: $format,
      status: $status,
      status_in: $statusIn,
      sort: $sort,
      genre: $genre,
      tag: $tag,
      popularity_greater: $minPopularity,
      startDate_greater: $minStartDate,
      startDate_lesser: $maxStartDate,
      averageScore_greater: $minScore
    ) {
      ${MEDIA_FIELDS}
    }
  }
}
`;

const ANILIST_CATEGORY_BUNDLE_QUERY = `
query ($recentStart: FuzzyDateInt) {
  airing: Page(page: 1, perPage: 34) {
    media(type: ANIME, countryOfOrigin: "JP", isAdult: false, format: TV, status: RELEASING, sort: [POPULARITY_DESC]) {
      ${MEDIA_FIELDS}
    }
  }
  trending: Page(page: 1, perPage: 34) {
    media(type: ANIME, countryOfOrigin: "JP", isAdult: false, format: TV, status_in: [RELEASING, FINISHED], sort: [TRENDING_DESC, POPULARITY_DESC]) {
      ${MEDIA_FIELDS}
    }
  }
  popular: Page(page: 1, perPage: 36) {
    media(type: ANIME, countryOfOrigin: "JP", isAdult: false, format: TV, status_in: [RELEASING, FINISHED], sort: [POPULARITY_DESC]) {
      ${MEDIA_FIELDS}
    }
  }
  top: Page(page: 1, perPage: 38) {
    media(type: ANIME, countryOfOrigin: "JP", isAdult: false, format: TV, status_in: [RELEASING, FINISHED], popularity_greater: 60000, sort: [SCORE_DESC, POPULARITY_DESC]) {
      ${MEDIA_FIELDS}
    }
  }
  recent: Page(page: 1, perPage: 36) {
    media(type: ANIME, countryOfOrigin: "JP", isAdult: false, format: TV, status_in: [RELEASING, FINISHED], startDate_greater: $recentStart, sort: [POPULARITY_DESC]) {
      ${MEDIA_FIELDS}
    }
  }
  shounen: Page(page: 1, perPage: 36) {
    media(type: ANIME, countryOfOrigin: "JP", isAdult: false, format: TV, status_in: [RELEASING, FINISHED], genre: "Action", tag: "Shounen", sort: [POPULARITY_DESC]) {
      ${MEDIA_FIELDS}
    }
  }
  movies: Page(page: 1, perPage: 32) {
    media(type: ANIME, countryOfOrigin: "JP", isAdult: false, format: MOVIE, status_in: [FINISHED, RELEASING], sort: [POPULARITY_DESC]) {
      ${MEDIA_FIELDS}
    }
  }
}
`;

function stripHtmlTags(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeTitleKey(title: string): string {
  const { cleanTitle } = extractShowTitleAndSeason(title);
  return cleanTitle
    .toLowerCase()
    .replace(/[:\-–—!?'",.&()[\]]/g, ' ')
    .replace(/\b(the|part|cour|final|season|movie|tv|animation)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function postAniListGraphQL(query: string, variables: Record<string, any>): Promise<any> {
  if (Date.now() < anilistCooldownUntil) {
    throw new Error('AniList cooldown active');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(ANILIST_ENDPOINT, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'PineappleCinema/3.6'
      },
      body: JSON.stringify({ query, variables })
    });
    if (res.status === 429) {
      const retryAfter = parseInt(res.headers.get('retry-after') || '45', 10);
      anilistCooldownUntil = Date.now() + Math.max(20, Math.min(90, retryAfter)) * 1000;
      throw new Error('AniList HTTP 429');
    }
    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      throw new Error(`AniList HTTP ${res.status}: ${bodyText.slice(0, 180)}`);
    }
    const json: any = await res.json();
    return json?.data || null;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveAniListEntryToStub(
  entry: AniListRawMedia,
  mediaType: 'tv' | 'movie',
  isAiringRow: boolean
): Promise<NormalizedMediaStub | null> {
  const rawTitle = (entry.title?.english || entry.title?.romaji || '').trim();
  if (!rawTitle) return null;

  const { cleanTitle } = extractShowTitleAndSeason(rawTitle);
  const anilistScore10 =
    typeof entry.averageScore === 'number' && entry.averageScore > 0
      ? Math.round((entry.averageScore / 10) * 10) / 10
      : 0;
  const anilistYear = entry.seasonYear || entry.startDate?.year || undefined;

  // 1. Instant in-memory Fribb mapping: AniList ID -> canonical parent TMDB ID + IMDb ID
  const mapped = await animeIdMapper.resolveTmdbByAnilist(entry.id, mediaType);
  let imdbId = mapped.imdbId;
  if (!imdbId && entry.idMal) {
    imdbId = await animeIdMapper.resolveImdbByMal(entry.idMal);
  }

  let stub: NormalizedMediaStub | null = null;

  // 2. Fast cached TMDB stub lookup by canonical parent TMDB ID
  if (mapped.tmdbId) {
    stub = await tmdb.getStubByTmdbId(mediaType, mapped.tmdbId);
  }

  // 3. Fallback: TMDB /find by IMDb ID (cached)
  if (!stub && imdbId) {
    stub = await tmdb.findStubByImdbId(imdbId, mediaType);
  }

  // 4. Fallback for brand-new seasonal anime not yet in Fribb: TMDB title search (strictly Japanese Animation)
  if (!stub) {
    const searchCandidates = Array.from(
      new Set([cleanTitle, entry.title?.romaji ? extractShowTitleAndSeason(entry.title.romaji).cleanTitle : ''].filter(Boolean))
    );
    for (const q of searchCandidates) {
      try {
        const searchRes = await tmdb.searchMulti(q, 1);
        const match = (searchRes.results || []).find(item => {
          if (item.mediaType !== mediaType) return false;
          const lang = (item.originalLanguage || '').toLowerCase();
          if (lang && lang !== 'ja') return false;
          const g = (item.genres || []).map(x => x.toLowerCase());
          if (g.length > 0 && !g.includes('animation') && !g.includes('anime')) return false;
          return true;
        });
        if (match) {
          stub = match;
          break;
        }
      } catch {
        // Ignore
      }
    }
  }

  if (!stub) return null;

  // Guard: strictly ensure resolved TMDB item is Japanese (never accidentally bind to a Western show!)
  const resolvedLang = (stub.originalLanguage || '').toLowerCase();
  if (resolvedLang && resolvedLang !== 'ja') return null;

  const existingGenres = Array.isArray(stub.genres) ? [...stub.genres] : [];
  if (!existingGenres.includes('Anime')) existingGenres.unshift('Anime');
  for (const ag of entry.genres || []) {
    if (ag && !existingGenres.includes(ag) && ag !== 'Ecchi') {
      existingGenres.push(ag);
    }
  }

  const fallbackPoster = entry.coverImage?.extraLarge || entry.coverImage?.large || undefined;
  const fallbackBackdrop = entry.bannerImage || fallbackPoster;

  return {
    ...stub,
    imdbId: stub.imdbId || imdbId,
    originalLanguage: 'ja',
    country: 'JP',
    posterUrl: stub.posterUrl || fallbackPoster || '',
    backdropUrl: stub.backdropUrl || fallbackBackdrop || stub.posterUrl || '',
    overview: stub.overview || stripHtmlTags(entry.description),
    year: stub.year || anilistYear,
    voteAverage: stub.voteAverage > 0 ? stub.voteAverage : anilistScore10,
    genres: existingGenres,
    airingNow: isAiringRow || entry.status === 'RELEASING' ? true : stub.airingNow
  };
}

async function resolveAndDedupeAniListEntries(
  rawList: AniListRawMedia[],
  mediaType: 'tv' | 'movie',
  limit: number,
  isAiringRow: boolean
): Promise<NormalizedMediaStub[]> {
  const deduped: NormalizedMediaStub[] = [];
  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();

  const BATCH_SIZE = 10;
  for (let i = 0; i < rawList.length && deduped.length < limit; i += BATCH_SIZE) {
    const batch = rawList.slice(i, i + BATCH_SIZE);
    const resolved = await Promise.all(
      batch.map(entry =>
        resolveAniListEntryToStub(entry, mediaType, isAiringRow).catch(() => null)
      )
    );

    for (const stub of resolved) {
      if (!stub) continue;
      const idKey = `${stub.mediaType}:${stub.tmdbId || stub.id}`;
      const titleKey = normalizeTitleKey(stub.title);
      if (seenIds.has(idKey) || (titleKey && seenTitles.has(titleKey))) continue;
      seenIds.add(idKey);
      if (titleKey) seenTitles.add(titleKey);
      deduped.push(stub);
      if (deduped.length >= limit) break;
    }
  }
  return deduped;
}

/**
 * High-precision TMDB Japanese Anime fallback (never falls back to Western cartoons or preschool spam).
 * Uses vote_count.desc for iconic Popular/Movies, vote_average.desc (votes>=500) for Top Rated,
 * and strict air_date / recent-high-popularity windows for Airing/Recent.
 */
async function fetchStrictTmdbJapaneseAnimeFallback(params: {
  bucket: AniListAnimeBucket;
  mediaType: 'tv' | 'movie';
  genreSlug?: string;
  page: number;
  limit: number;
  minYear?: number;
  maxYear?: number;
  minRating?: number;
}): Promise<{ items: NormalizedMediaStub[]; source: string; sourceUrl: string }> {
  const now = new Date();
  const today = now.toISOString().split('T')[0];
  const isMovie = params.mediaType === 'movie' || params.bucket === 'movies';
  const mapped = params.genreSlug ? ANILIST_GENRE_MAP[params.genreSlug] : undefined;

  const discoverParams: Record<string, string | number> = {
    with_origin_country: 'JP',
    with_original_language: 'ja',
    with_genres: mapped?.tmdbGenre ? `16,${mapped.tmdbGenre}` : '16',
    without_genres: isMovie ? '99' : '10762,10764,10767,10763,99',
    page: params.page
  };

  switch (params.bucket) {
    case 'airing': {
      const twoWeeksAgo = new Date(now.getTime() - 14 * 86400 * 1000).toISOString().split('T')[0];
      const nextWeek = new Date(now.getTime() + 7 * 86400 * 1000).toISOString().split('T')[0];
      discoverParams['air_date.gte'] = twoWeeksAgo;
      discoverParams['air_date.lte'] = nextWeek;
      discoverParams.sort_by = 'popularity.desc';
      discoverParams['vote_count.gte'] = 15;
      break;
    }
    case 'top10':
    case 'trending': {
      const twoYearsAgo = new Date(now.getTime() - 550 * 86400 * 1000).toISOString().split('T')[0];
      discoverParams[isMovie ? 'primary_release_date.gte' : 'first_air_date.gte'] = twoYearsAgo;
      discoverParams[isMovie ? 'primary_release_date.lte' : 'first_air_date.lte'] = today;
      discoverParams.sort_by = 'popularity.desc';
      discoverParams['vote_count.gte'] = 40;
      break;
    }
    case 'recent': {
      const eighteenMonthsAgo = new Date(now.getTime() - 540 * 86400 * 1000).toISOString().split('T')[0];
      discoverParams[isMovie ? 'primary_release_date.gte' : 'first_air_date.gte'] = eighteenMonthsAgo;
      discoverParams[isMovie ? 'primary_release_date.lte' : 'first_air_date.lte'] = today;
      discoverParams.sort_by = 'popularity.desc';
      discoverParams['vote_count.gte'] = 25;
      break;
    }
    case 'top': {
      discoverParams.sort_by = 'vote_average.desc';
      discoverParams['vote_count.gte'] = isMovie ? 400 : 500;
      break;
    }
    case 'shounen': {
      discoverParams.with_genres = '16,10759';
      discoverParams.sort_by = 'vote_count.desc';
      discoverParams['vote_count.gte'] = 250;
      break;
    }
    case 'movies':
    case 'popular':
    default: {
      discoverParams.sort_by = 'vote_count.desc';
      discoverParams['vote_count.gte'] = isMovie ? 300 : 250;
      break;
    }
  }

  if (params.minYear) {
    discoverParams[isMovie ? 'primary_release_date.gte' : 'first_air_date.gte'] = `${params.minYear}-01-01`;
  }
  if (params.maxYear) {
    discoverParams[isMovie ? 'primary_release_date.lte' : 'first_air_date.lte'] = `${params.maxYear}-12-31`;
  }
  if (params.minRating) {
    discoverParams['vote_average.gte'] = params.minRating;
  }

  const raw = isMovie ? await tmdb.discoverMovies(discoverParams) : await tmdb.discoverTv(discoverParams);
  const items = raw
    .filter(i => !titleContainsSeason(i.title))
    .map(i => ({
      ...i,
      originalLanguage: 'ja',
      country: 'JP',
      airingNow: params.bucket === 'airing' ? true : i.airingNow,
      genres: i.genres?.includes('Anime') ? i.genres : ['Anime', ...(i.genres || [])]
    }))
    .slice(0, params.limit);

  const qs = new URLSearchParams(Object.entries(discoverParams).map(([k, v]) => [k, String(v)])).toString();
  return {
    items,
    source: 'tmdb/anime-curated',
    sourceUrl: `https://api.themoviedb.org/3/discover/${isMovie ? 'movie' : 'tv'}?${qs}`
  };
}

class AniListAnimeService {
  private buildCacheKey(params: {
    bucket: AniListAnimeBucket;
    mediaType: 'tv' | 'movie';
    genreSlug: string;
    page: number;
    minYear?: number;
    maxYear?: number;
    minRating?: number;
  }): string {
    return JSON.stringify({
      b: params.bucket,
      t: params.mediaType,
      g: params.genreSlug,
      p: params.page,
      y1: params.minYear || 0,
      y2: params.maxYear || 0,
      r: params.minRating || 0
    });
  }

  /**
   * Prefetches ALL 7 core Anime buckets (airing, trending, popular, top, recent, shounen, movies)
   * in ONE SINGLE AniList GraphQL HTTP request to avoid rate limits completely!
   */
  async prefetchCoreBundle(forceRefresh = false): Promise<void> {
    const sampleKey = this.buildCacheKey({ bucket: 'popular', mediaType: 'tv', genreSlug: '', page: 1 });
    if (!forceRefresh) {
      const cached = bucketCache.get(sampleKey);
      if (cached && Date.now() < cached.expiry) return;
    }
    if (categoryBundleInFlight) {
      await categoryBundleInFlight;
      return;
    }

    categoryBundleInFlight = (async () => {
      try {
        await animeIdMapper.ensureLoaded();
        const recentYear = new Date().getFullYear() - 2;
        const recentStart = recentYear * 10000 + 101; // e.g., 20240101
        const data = await postAniListGraphQL(ANILIST_CATEGORY_BUNDLE_QUERY, { recentStart });
        if (!data) return;

        const jobs: Array<{
          bucket: AniListAnimeBucket;
          alias: string;
          mediaType: 'tv' | 'movie';
          isAiring: boolean;
        }> = [
          { bucket: 'airing', alias: 'airing', mediaType: 'tv', isAiring: true },
          { bucket: 'trending', alias: 'trending', mediaType: 'tv', isAiring: false },
          { bucket: 'top10', alias: 'trending', mediaType: 'tv', isAiring: false },
          { bucket: 'popular', alias: 'popular', mediaType: 'tv', isAiring: false },
          { bucket: 'top', alias: 'top', mediaType: 'tv', isAiring: false },
          { bucket: 'recent', alias: 'recent', mediaType: 'tv', isAiring: false },
          { bucket: 'shounen', alias: 'shounen', mediaType: 'tv', isAiring: false },
          { bucket: 'movies', alias: 'movies', mediaType: 'movie', isAiring: false }
        ];

        const resolvedByAlias = new Map<string, NormalizedMediaStub[]>();
        const uniqueAliases = Array.from(new Set(jobs.map(j => j.alias)));

        await Promise.all(
          uniqueAliases.map(async alias => {
            const raw: AniListRawMedia[] = Array.isArray(data?.[alias]?.media) ? data[alias].media : [];
            if (raw.length === 0) return;
            const job = jobs.find(j => j.alias === alias)!;
            const stubs = await resolveAndDedupeAniListEntries(raw, job.mediaType, 22, job.isAiring);
            resolvedByAlias.set(alias, stubs);
          })
        );

        const expiry = Date.now() + ANILIST_CACHE_TTL_MS;
        for (const job of jobs) {
          const items = resolvedByAlias.get(job.alias);
          if (items && items.length >= 6) {
            const key = this.buildCacheKey({
              bucket: job.bucket,
              mediaType: job.mediaType,
              genreSlug: '',
              page: 1
            });
            bucketCache.set(key, {
              items,
              source: 'anilist/tmdb',
              sourceUrl: `https://anilist.co/search/anime?sort=${job.bucket}`,
              expiry
            });
          }
        }
      } catch (err) {
        console.warn('[AniListAnime] Core bundle fetch skipped/failed, falling back to curated TMDB:', err instanceof Error ? err.message : err);
      }
    })().finally(() => {
      categoryBundleInFlight = null;
    });

    await categoryBundleInFlight;
  }

  async fetchAnimeBucket(params: {
    bucket: AniListAnimeBucket;
    mediaType?: 'tv' | 'movie';
    genreSlug?: string;
    page?: number;
    limit?: number;
    minYear?: number;
    maxYear?: number;
    minRating?: number;
    forceRefresh?: boolean;
  }): Promise<{ items: NormalizedMediaStub[]; source: string; sourceUrl: string }> {
    const mediaType: 'tv' | 'movie' =
      params.bucket === 'movies' ? 'movie' : params.mediaType || 'tv';
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(24, Math.max(8, params.limit || 20));
    const genreKey = (params.genreSlug || '').trim().toLowerCase();
    const isCorePage1 =
      page === 1 &&
      (!genreKey || genreKey === 'anime') &&
      !params.minYear &&
      !params.maxYear &&
      !params.minRating &&
      (mediaType === 'tv' || params.bucket === 'movies');

    const cacheKey = this.buildCacheKey({
      bucket: params.bucket,
      mediaType,
      genreSlug: genreKey === 'anime' ? '' : genreKey,
      page,
      minYear: params.minYear,
      maxYear: params.maxYear,
      minRating: params.minRating
    });

    if (!params.forceRefresh) {
      const cached = bucketCache.get(cacheKey);
      if (cached && Date.now() < cached.expiry) {
        return {
          items: cached.items.slice(0, limit),
          source: cached.source,
          sourceUrl: cached.sourceUrl
        };
      }
    }

    // For core page 1 rows, fetch ALL 7 buckets in ONE batched AniList GraphQL call
    if (isCorePage1) {
      await this.prefetchCoreBundle(Boolean(params.forceRefresh));
      const hydrated = bucketCache.get(cacheKey);
      if (hydrated && hydrated.items.length >= 6) {
        return {
          items: hydrated.items.slice(0, limit),
          source: hydrated.source,
          sourceUrl: hydrated.sourceUrl
        };
      }
    }

    const existing = inFlightQueries.get(cacheKey);
    if (existing) {
      const res = await existing;
      return { items: res.items.slice(0, limit), source: res.source, sourceUrl: res.sourceUrl };
    }

    const work = (async () => {
      try {
        await animeIdMapper.ensureLoaded();
        const currentYear = new Date().getFullYear();
        const format = mediaType === 'movie' ? 'MOVIE' : 'TV';
        const mappedGenre = genreKey && genreKey !== 'anime' ? ANILIST_GENRE_MAP[genreKey] : undefined;

        const variables: Record<string, any> = {
          page,
          perPage: 34,
          format
        };

        if (mappedGenre?.genre) variables.genre = mappedGenre.genre;
        if (mappedGenre?.tag) variables.tag = mappedGenre.tag;

        switch (params.bucket) {
          case 'airing':
            variables.status = 'RELEASING';
            variables.sort = ['POPULARITY_DESC'];
            break;
          case 'trending':
          case 'top10':
            variables.statusIn = ['RELEASING', 'FINISHED'];
            variables.sort = ['TRENDING_DESC', 'POPULARITY_DESC'];
            break;
          case 'popular':
            variables.statusIn = ['RELEASING', 'FINISHED'];
            variables.sort = ['POPULARITY_DESC'];
            break;
          case 'top':
            variables.statusIn = ['RELEASING', 'FINISHED'];
            variables.sort = ['SCORE_DESC', 'POPULARITY_DESC'];
            variables.minPopularity = mediaType === 'movie' ? 25000 : 50000;
            break;
          case 'recent':
            variables.statusIn = ['RELEASING', 'FINISHED'];
            variables.minStartDate = (currentYear - 2) * 10000 + 101;
            variables.sort = ['POPULARITY_DESC'];
            break;
          case 'shounen':
            variables.statusIn = ['RELEASING', 'FINISHED'];
            variables.genre = 'Action';
            variables.tag = 'Shounen';
            variables.sort = ['POPULARITY_DESC'];
            break;
          case 'movies':
            variables.format = 'MOVIE';
            variables.statusIn = ['FINISHED', 'RELEASING'];
            variables.sort = ['POPULARITY_DESC'];
            break;
        }

        if (params.minYear) variables.minStartDate = params.minYear * 10000 + 101;
        if (params.maxYear) variables.maxStartDate = params.maxYear * 10000 + 1231;
        if (params.minRating && params.minRating > 0) {
          variables.minScore = Math.min(95, Math.round(params.minRating * 10));
        }

        const data = await postAniListGraphQL(ANILIST_SINGLE_QUERY, variables);
        let rawList: AniListRawMedia[] = Array.isArray(data?.Page?.media) ? data.Page.media : [];
        if (rawList.length < 8 && variables.tag && variables.genre) {
          const relaxed = { ...variables };
          delete relaxed.tag;
          const data2 = await postAniListGraphQL(ANILIST_SINGLE_QUERY, relaxed);
          if (Array.isArray(data2?.Page?.media) && data2.Page.media.length > rawList.length) {
            rawList = data2.Page.media;
          }
        }

        const deduped = await resolveAndDedupeAniListEntries(rawList, mediaType, limit, params.bucket === 'airing');
        if (deduped.length >= 5) {
          const sourceUrl = `https://anilist.co/search/anime?sort=${(variables.sort || ['POPULARITY_DESC'])[0]}${
            variables.genre ? `&genres=${encodeURIComponent(variables.genre)}` : ''
          }`;
          bucketCache.set(cacheKey, {
            items: deduped,
            source: 'anilist/tmdb',
            sourceUrl,
            expiry: Date.now() + ANILIST_CACHE_TTL_MS
          });
          return { items: deduped, source: 'anilist/tmdb', sourceUrl };
        }
      } catch (err) {
        console.warn(`[AniListAnime] Falling back to strict TMDB anime for ${params.bucket}/${genreKey || 'all'}:`, err instanceof Error ? err.message : err);
      }

      // Rock-solid strict TMDB Japanese Anime fallback (never Western cartoons or preschool spam)
      const fb = await fetchStrictTmdbJapaneseAnimeFallback({
        bucket: params.bucket,
        mediaType,
        genreSlug: genreKey && genreKey !== 'anime' ? genreKey : undefined,
        page,
        limit,
        minYear: params.minYear,
        maxYear: params.maxYear,
        minRating: params.minRating
      });
      if (fb.items.length > 0) {
        bucketCache.set(cacheKey, {
          items: fb.items,
          source: fb.source,
          sourceUrl: fb.sourceUrl,
          expiry: Date.now() + 10 * 60 * 1000 // Shorter cache on fallback so AniList takes over cleanly once cooldown expires
        });
      }
      return fb;
    })();

    inFlightQueries.set(cacheKey, work);
    try {
      const result = await work;
      return {
        items: result.items.slice(0, limit),
        source: result.source,
        sourceUrl: result.sourceUrl
      };
    } finally {
      inFlightQueries.delete(cacheKey);
    }
  }
}

export const anilistAnime = new AniListAnimeService();
