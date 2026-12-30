import { NormalizedMediaStub } from '../types/index.js';

export const OTT_ADDON_MANIFEST_URL =
  'https://7a82163c306e-stremio-netflix-catalog-addon.baby-beamup.club/bmZ4LGRucCxhbXAsYXRwLGhibSxwbXAscGNwLGhsdSxjcnUsdmlrLGlxaSxzc3Q6OjoxNzk2OTkyMzU2NjU2OjA6MDo%3D/manifest.json';

export const OTT_ADDON_BASE_URL =
  'https://7a82163c306e-stremio-netflix-catalog-addon.baby-beamup.club/bmZ4LGRucCxhbXAsYXRwLGhibSxwbXAscGNwLGhsdSxjcnUsdmlrLGlxaSxzc3Q6OjoxNzk2OTkyMzU2NjU2OjA6MDo%3D';

export const SCPLUS_BASE_URL =
  'https://scplus.duckdns.org/c.e5b2cec0785464507a9fcd1d6eeaeab34b6d2266';

export const SCPLUS_MANIFEST_URL =
  'https://scplus.duckdns.org/c.e5b2cec0785464507a9fcd1d6eeaeab34b6d2266/manifest.json';

export const TMDB_GENRE_NAMES: Record<string, string> = {
  '28': 'Action',
  '12': 'Adventure',
  '16': 'Animation',
  '35': 'Comedy',
  '80': 'Crime',
  '99': 'Documentary',
  '18': 'Drama',
  '10751': 'Family',
  '14': 'Fantasy',
  '36': 'History',
  '27': 'Horror',
  '10402': 'Music',
  '9648': 'Mystery',
  '10749': 'Romance',
  '878': 'Sci-Fi',
  '10770': 'TV Movie',
  '53': 'Thriller',
  '10752': 'War',
  '37': 'Western',
  '10759': 'Action & Adventure',
  '10762': 'Kids',
  '10763': 'News',
  '10764': 'Reality',
  '10765': 'Sci-Fi & Fantasy',
  '10766': 'Soap',
  '10767': 'Talk',
  '10768': 'War & Politics'
};

export interface OttPlatformMeta {
  id: string;
  name: string;
  shortName: string;
  category: 'platform' | 'special' | 'global';
  accentColor: string;
  bgGlow: string;
  tagline: string;
  types: Array<'movie' | 'series'>;
  badge: string;
}

export const OTT_PLATFORMS: OttPlatformMeta[] = [
  // 1. Streaming Providers (12 Major Platforms)
  {
    id: 'nfx',
    name: 'Netflix',
    shortName: 'Netflix',
    category: 'platform',
    accentColor: '#e50914',
    bgGlow: 'rgba(229, 9, 20, 0.25)',
    tagline: 'Blockbusters, Original Series & Global Hits',
    types: ['movie', 'series'],
    badge: 'N'
  },
  {
    id: 'dnp',
    name: 'Disney+',
    shortName: 'Disney+',
    category: 'platform',
    accentColor: '#0063e5',
    bgGlow: 'rgba(0, 99, 229, 0.25)',
    tagline: 'Disney, Pixar, Marvel, Star Wars & Nat Geo',
    types: ['movie', 'series'],
    badge: 'D+'
  },
  {
    id: 'amp',
    name: 'Prime Video',
    shortName: 'Prime Video',
    category: 'platform',
    accentColor: '#00a8e1',
    bgGlow: 'rgba(0, 168, 225, 0.25)',
    tagline: 'Amazon Originals, Hit Dramas & Worldwide Cinema',
    types: ['movie', 'series'],
    badge: 'Prime'
  },
  {
    id: 'atp',
    name: 'Apple TV+',
    shortName: 'Apple TV+',
    category: 'platform',
    accentColor: '#d1d5db',
    bgGlow: 'rgba(255, 255, 255, 0.20)',
    tagline: 'Award-Winning High-Concept Apple Originals',
    types: ['movie', 'series'],
    badge: 'TV+'
  },
  {
    id: 'hbm',
    name: 'HBO Max',
    shortName: 'HBO Max',
    category: 'platform',
    accentColor: '#9933ff',
    bgGlow: 'rgba(153, 51, 255, 0.28)',
    tagline: 'Prestige HBO Sagas, Warner Bros. & DC Universe',
    types: ['movie', 'series'],
    badge: 'Max'
  },
  {
    id: 'cru',
    name: 'Crunchyroll',
    shortName: 'Crunchyroll',
    category: 'platform',
    accentColor: '#ff6400',
    bgGlow: 'rgba(255, 100, 0, 0.28)',
    tagline: 'The World’s Premier Anime & Simulcast Library',
    types: ['movie', 'series'],
    badge: 'CR'
  },
  {
    id: 'pmp',
    name: 'Paramount+',
    shortName: 'Paramount+',
    category: 'platform',
    accentColor: '#0064ff',
    bgGlow: 'rgba(0, 100, 255, 0.25)',
    tagline: 'Mountain of Entertainment, Showtime & Franchises',
    types: ['movie', 'series'],
    badge: 'P+'
  },
  {
    id: 'pcp',
    name: 'Peacock',
    shortName: 'Peacock',
    category: 'platform',
    accentColor: '#00a186',
    bgGlow: 'rgba(0, 161, 134, 0.25)',
    tagline: 'Universal Pictures Hits, Peacock Originals & Shows',
    types: ['movie', 'series'],
    badge: 'Peacock'
  },
  {
    id: 'hlu',
    name: 'Hulu',
    shortName: 'Hulu',
    category: 'platform',
    accentColor: '#1ce783',
    bgGlow: 'rgba(28, 231, 131, 0.25)',
    tagline: 'FX Productions, Next-Day TV & Hulu Exclusives',
    types: ['movie', 'series'],
    badge: 'Hulu'
  },
  {
    id: 'vik',
    name: 'Rakuten Viki',
    shortName: 'Viki',
    category: 'platform',
    accentColor: '#00b2fe',
    bgGlow: 'rgba(0, 178, 254, 0.25)',
    tagline: 'Top Asian Dramas, K-Dramas & Subtitled Epics',
    types: ['movie', 'series'],
    badge: 'Viki'
  },
  {
    id: 'iqi',
    name: 'iQIYI',
    shortName: 'iQIYI',
    category: 'platform',
    accentColor: '#00cc4c',
    bgGlow: 'rgba(0, 204, 76, 0.25)',
    tagline: 'Asian Romances, Costume Dramas & Global Streams',
    types: ['movie', 'series'],
    badge: 'iQ'
  },
  {
    id: 'sst',
    name: 'SkyShowtime',
    shortName: 'SkyShowtime',
    category: 'platform',
    accentColor: '#ffd200',
    bgGlow: 'rgba(255, 210, 0, 0.25)',
    tagline: 'European Entertainment Hub & Global Premieres',
    types: ['movie', 'series'],
    badge: 'SST'
  },

  // 2. Curated & Special Collections from SCPlus
  {
    id: 'curated',
    name: 'Curated & Special Collections',
    shortName: 'Special Collections',
    category: 'special',
    accentColor: '#f59e0b',
    bgGlow: 'rgba(245, 158, 11, 0.25)',
    tagline: 'Hidden Gems, Under 90 Min, Epics & Book Adaptations',
    types: ['movie', 'series'],
    badge: 'GEMS'
  },

  // 3. Global Blockbusters from SCPlus
  {
    id: 'global',
    name: 'Global Blockbuster Hub',
    shortName: 'Global Hits',
    category: 'global',
    accentColor: '#8b5cf6',
    bgGlow: 'rgba(139, 92, 246, 0.28)',
    tagline: 'Worldwide Popular Hits, Top Rated Cinema & Binge Series',
    types: ['movie', 'series'],
    badge: 'GLOBAL'
  }
];

export function resolvePlatformSlug(slug?: string): string | undefined {
  if (!slug) return undefined;
  const s = slug.toLowerCase().trim();
  if (s === 'netflix' || s === 'nfx') return 'nfx';
  if (s === 'disney' || s === 'disney+' || s === 'disneyplus' || s === 'dnp') return 'dnp';
  if (s === 'prime' || s === 'primevideo' || s === 'amazon' || s === 'amp') return 'amp';
  if (s === 'apple' || s === 'appletv' || s === 'appletv+' || s === 'atp') return 'atp';
  if (s === 'max' || s === 'hbo' || s === 'hbomax' || s === 'hbm') return 'hbm';
  if (s === 'paramount' || s === 'paramount+' || s === 'pmp') return 'pmp';
  if (s === 'peacock' || s === 'pcp') return 'pcp';
  if (s === 'hulu' || s === 'hlu') return 'hlu';
  if (s === 'crunchyroll' || s === 'cru') return 'cru';
  if (s === 'viki' || s === 'rakuten' || s === 'vik') return 'vik';
  if (s === 'iqiyi' || s === 'iq' || s === 'iqi') return 'iqi';
  if (s === 'skyshowtime' || s === 'showtime' || s === 'sst') return 'sst';
  if (s === 'curated' || s === 'special' || s === 'gems' || s === 'hub-special') return 'curated';
  if (s === 'global' || s === 'worldwide' || s === 'hub-global') return 'global';
  return s;
}

export interface StremioCatalogMetaItem {
  id: string;
  imdb_id?: string;
  name: string;
  type: 'movie' | 'series';
  moviedb_id?: number;
  tvdb_id?: number;
  poster?: string;
  background?: string;
  logo?: string;
  description?: string;
  imdbRating?: string;
  released?: string;
  year?: string;
  releaseInfo?: string;
  genres?: string[];
  genre?: string[];
  cast?: string[];
  runtime?: string;
  director?: string[];
  awards?: string;
}

export interface StremioCatalogResponse {
  metas: StremioCatalogMetaItem[];
}

export interface FilteredOttRow {
  id: string;
  title: string;
  subtitle: string;
  badge?: string;
  items: NormalizedMediaStub[];
}

function normalizeRawMetaItem(m: StremioCatalogMetaItem): NormalizedMediaStub {
  const canonicalMediaType = m.type === 'series' ? 'tv' : 'movie';

  // Handle tmdb:series:123 or tmdb:movie:123 or tt12345
  let targetId = m.id;
  let resolvedTmdbId = m.moviedb_id;

  if (m.id && m.id.startsWith('tmdb:series:')) {
    const num = parseInt(m.id.replace('tmdb:series:', ''), 10);
    if (!isNaN(num)) {
      resolvedTmdbId = num;
      targetId = `tmdb-tv-${num}`;
    }
  } else if (m.id && m.id.startsWith('tmdb:movie:')) {
    const num = parseInt(m.id.replace('tmdb:movie:', ''), 10);
    if (!isNaN(num)) {
      resolvedTmdbId = num;
      targetId = `tmdb-movie-${num}`;
    }
  } else if (m.moviedb_id) {
    targetId = `tmdb-${canonicalMediaType}-${m.moviedb_id}`;
  } else if (m.imdb_id) {
    targetId = m.imdb_id;
  }

  // Parse genres, resolving TMDB numeric genre codes into human readable strings
  const rawGenreList = Array.isArray(m.genres) ? m.genres : Array.isArray(m.genre) ? m.genre : [];
  const genres = rawGenreList.map(g => {
    if (typeof g === 'string' && TMDB_GENRE_NAMES[g]) {
      return TMDB_GENRE_NAMES[g];
    }
    return String(g);
  });

  return {
    id: targetId,
    title: m.name,
    mediaType: canonicalMediaType,
    posterUrl: m.poster || '',
    backdropUrl: m.background || m.poster || '',
    logoUrl: m.logo,
    overview: m.description || '',
    voteAverage: m.imdbRating ? parseFloat(m.imdbRating) || 0 : 0,
    year: m.year ? parseInt(m.year, 10) : m.releaseInfo ? parseInt(m.releaseInfo, 10) : undefined,
    releaseDate: m.released ? m.released.slice(0, 10) : m.year || m.releaseInfo || undefined,
    genres,
    imdbId: m.imdb_id || (m.id && m.id.startsWith('tt') ? m.id : undefined),
    tmdbId: resolvedTmdbId,
    tagline: m.awards,
    popularity: m.imdbRating ? parseFloat(m.imdbRating) * 10 : 50
  };
}

const catalogCache = new Map<string, { timestamp: number; data: any }>();
const catalogInFlight = new Map<string, Promise<any>>();
const CACHE_TTL_MS = 15 * 60 * 1000;
const OTT_FETCH_TIMEOUT_MS = 6500;

async function fetchJsonWithTimeout<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OTT_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`Status ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

class OttCatalogService {
  getPlatforms(): OttPlatformMeta[] {
    return OTT_PLATFORMS;
  }

  getPlatformById(id: string): OttPlatformMeta {
    const cleanId = resolvePlatformSlug(id) || id;
    return OTT_PLATFORMS.find(p => p.id === cleanId) || OTT_PLATFORMS[0];
  }

  /**
   * Fetch from Stremio Provider Catalog Addon
   */
  async fetchCatalog(
    platformId: string,
    type: 'movie' | 'series' = 'movie',
    skip: number = 0,
    forceRefresh: boolean = false
  ): Promise<{ items: NormalizedMediaStub[]; hasMore: boolean }> {
    const platform = this.getPlatformById(platformId);
    const cacheKey = `ott:${platform.id}:${type}:${skip}`;

    if (!forceRefresh) {
      const cached = catalogCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
        return cached.data;
      }
      const existingFlight = catalogInFlight.get(cacheKey);
      if (existingFlight) {
        return existingFlight;
      }
    }

    const endpoint =
      skip > 0
        ? `${OTT_ADDON_BASE_URL}/catalog/${type}/${platform.id}/skip=${skip}.json`
        : `${OTT_ADDON_BASE_URL}/catalog/${type}/${platform.id}.json`;

    const run = async (): Promise<{ items: NormalizedMediaStub[]; hasMore: boolean }> => {
      try {
        const data = await fetchJsonWithTimeout<StremioCatalogResponse>(endpoint);
        const rawMetas = Array.isArray(data.metas) ? data.metas : [];
        const items = rawMetas.map(normalizeRawMetaItem);

        const result = { items, hasMore: rawMetas.length >= 20 };
        catalogCache.set(cacheKey, { timestamp: Date.now(), data: result });
        return result;
      } catch (err: any) {
        console.error(`[OttCatalogService] Error loading ${platform.id}/${type}:`, err);
        return { items: [], hasMore: false };
      }
    };

    const p = run().finally(() => {
      catalogInFlight.delete(cacheKey);
    });
    catalogInFlight.set(cacheKey, p);
    return p;
  }

  /**
   * Deduplicate items by ID and normalized title
   */
  dedupe(items: NormalizedMediaStub[]): NormalizedMediaStub[] {
    const seenIds = new Set<string>();
    const seenTitles = new Set<string>();
    const result: NormalizedMediaStub[] = [];
    for (const item of items) {
      if (!item || !item.id) continue;
      const cleanTitle = (item.title || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
      if (seenIds.has(item.id)) continue;
      if (cleanTitle && seenTitles.has(cleanTitle)) continue;
      seenIds.add(item.id);
      if (cleanTitle) seenTitles.add(cleanTitle);
      result.push(item);
    }
    return result;
  }

  /**
   * Fetch a catalog directly from the SCPlus Addon
   */
  async fetchScplusCatalog(
    type: 'movie' | 'series',
    catalogId: string,
    skip: number = 0,
    forceRefresh: boolean = false
  ): Promise<NormalizedMediaStub[]> {
    const cacheKey = `scplus:${type}:${catalogId}:${skip}`;

    if (!forceRefresh) {
      const cached = catalogCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
        return cached.data;
      }
      const existingFlight = catalogInFlight.get(cacheKey);
      if (existingFlight) {
        return existingFlight;
      }
    }

    const endpoint =
      skip > 0
        ? `${SCPLUS_BASE_URL}/catalog/${type}/${catalogId}/skip=${skip}.json`
        : `${SCPLUS_BASE_URL}/catalog/${type}/${catalogId}.json`;

    const run = async (): Promise<NormalizedMediaStub[]> => {
      try {
        const data = await fetchJsonWithTimeout<StremioCatalogResponse>(endpoint);
        const rawMetas = Array.isArray(data.metas) ? data.metas : [];
        const items = rawMetas.map(normalizeRawMetaItem);

        catalogCache.set(cacheKey, { timestamp: Date.now(), data: items });
        return items;
      } catch (err) {
        console.error(`[OttCatalogService] Error loading SCPlus catalog ${catalogId}:`, err);
        return [];
      }
    };

    const p = run().finally(() => {
      catalogInFlight.delete(cacheKey);
    });
    catalogInFlight.set(cacheKey, p);
    return p;
  }


  /**
   * Fetches and generates all expanded rows for a dedicated hub or platform section!
   */
  async fetchHubRows(
    hubId: string,
    typeFilter: 'all' | 'movie' | 'series' = 'all',
    forceRefresh: boolean = false
  ): Promise<{ platform: OttPlatformMeta; rows: FilteredOttRow[]; allItems: NormalizedMediaStub[] }> {
    const platform = this.getPlatformById(hubId);

    // 1. Curated & Special Hub from SCPlus
    if (platform.category === 'special') {
      const [
        hiddenGemsMovies,
        recommendedMovies,
        booksMovies,
        comicsMovies,
        gamesMovies,
        under90Movies,
        epicMovies,
        classicsMovies,
        familyMovies,
        miniseries
      ] = await Promise.all([
        this.fetchScplusCatalog('movie', 'special_movie_hidden_gems_special_cv24_9e1c0776f7', 0, forceRefresh),
        this.fetchScplusCatalog('movie', 'special_movie_recommended_special_cv24_9e1c0776f7', 0, forceRefresh),
        this.fetchScplusCatalog('movie', 'special_movie_books_special_cv24_9e1c0776f7', 0, forceRefresh),
        this.fetchScplusCatalog('movie', 'special_movie_comics_special_cv24_9e1c0776f7', 0, forceRefresh),
        this.fetchScplusCatalog('movie', 'special_movie_games_special_cv24_9e1c0776f7', 0, forceRefresh),
        this.fetchScplusCatalog('movie', 'special_movie_under_90m_special_cv24_9e1c0776f7', 0, forceRefresh),
        this.fetchScplusCatalog('movie', 'special_movie_epic_special_cv24_9e1c0776f7', 0, forceRefresh),
        this.fetchScplusCatalog('movie', 'special_movie_forgotten_classics_special_cv24_9e1c0776f7', 0, forceRefresh),
        this.fetchScplusCatalog('movie', 'special_movie_family_special_cv24_9e1c0776f7', 0, forceRefresh),
        this.fetchScplusCatalog('series', 'special_series_miniseries_special_cv24_9e1c0776f7', 0, forceRefresh)
      ]);

      const rows: FilteredOttRow[] = [
        {
          id: 'hidden-gems',
          title: 'Hidden Gems & Undiscovered Cinema',
          subtitle: 'Overlooked masterpieces, cult favorites, and critically acclaimed gems',
          badge: 'GEMS',
          items: hiddenGemsMovies
        },
        {
          id: 'recommended-now',
          title: 'Recommended For You Now',
          subtitle: 'Curated editorial selections across top genres and eras',
          badge: 'FEATURED',
          items: recommendedMovies
        },
        {
          id: 'based-on-books',
          title: 'Based on Acclaimed Books & Literature',
          subtitle: 'Masterful novel adaptations, biographies, and literary cinema',
          badge: 'LITERATURE',
          items: booksMovies
        },
        {
          id: 'based-on-comics',
          title: 'Based on Comics & Graphic Novels',
          subtitle: 'Superhero sagas, indie graphic novels, and dark comic stories',
          badge: 'COMICS',
          items: comicsMovies
        },
        {
          id: 'based-on-games',
          title: 'Based on Iconic Video Games',
          subtitle: 'Game franchise adaptations, quests, and fantasy lore',
          badge: 'GAMING',
          items: gamesMovies
        },
        {
          id: 'under-90m',
          title: 'Under 90 Minutes (Fast & Gripping)',
          subtitle: 'High-impact movies with brisk runtimes under an hour and a half',
          badge: '< 90 MIN',
          items: under90Movies
        },
        {
          id: 'epic-cinema',
          title: 'Grand Scale & Epic Cinema',
          subtitle: 'Colossal battle scenes, vast worlds, and towering cinematography',
          badge: 'EPIC',
          items: epicMovies
        },
        {
          id: 'forgotten-classics',
          title: 'Forgotten Classics & Vintage Cinema',
          subtitle: 'Enduring film landmarks that deserve a second look',
          badge: 'CLASSICS',
          items: classicsMovies
        },
        {
          id: 'family-cinema',
          title: 'Family Movie Night & All-Ages Entertainment',
          subtitle: 'Wholesome adventures, animated warmth, and comedy for everyone',
          badge: 'FAMILY',
          items: familyMovies
        },
        {
          id: 'miniseries',
          title: 'Acclaimed Limited Series & Miniseries',
          subtitle: 'Complete standalone television events designed for a single weekend',
          badge: 'MINISERIES',
          items: miniseries
        }
      ].filter(r => r.items.length > 0);

      const all = rows.flatMap(r => r.items);
      return { platform, rows, allItems: all };
    }

    // 2. Global Blockbuster Hub from SCPlus
    if (platform.category === 'global') {
      const [popMovies, topMovies, popSeries, topSeries] = await Promise.all([
        this.fetchScplusCatalog('movie', 'global_movie_popular_global_cv24_9e1c0776f7', 0, forceRefresh),
        this.fetchScplusCatalog('movie', 'global_movie_top_global_cv24_9e1c0776f7', 0, forceRefresh),
        this.fetchScplusCatalog('series', 'global_series_popular_global_cv24_9e1c0776f7', 0, forceRefresh),
        this.fetchScplusCatalog('series', 'global_series_top_global_cv24_9e1c0776f7', 0, forceRefresh)
      ]);

      const rows: FilteredOttRow[] = [
        {
          id: 'global-pop-movies',
          title: 'Worldwide Trending Movies',
          subtitle: 'Global box office smash hits and cultural phenomenons',
          badge: 'POPULAR',
          items: popMovies
        },
        {
          id: 'global-top-movies',
          title: 'Top Rated Global Masterpieces',
          subtitle: 'Highest rated motion pictures across cinema history',
          badge: 'TOP RATED',
          items: topMovies
        },
        {
          id: 'global-pop-series',
          title: 'Trending Worldwide Television Series',
          subtitle: 'Most streamed and discussed television sagas globally',
          badge: 'BINGE',
          items: popSeries
        },
        {
          id: 'global-top-series',
          title: 'Highest Rated Television Shows',
          subtitle: 'Television landmarks with historic critical acclaim',
          badge: 'MASTERPIECES',
          items: topSeries
        }
      ].filter(r => r.items.length > 0);

      const all = rows.flatMap(r => r.items);
      return { platform, rows, allItems: all };
    }

    // 5. Standard OTT Streaming Providers (Netflix, Disney+, Apple TV+, Max, Prime, Crunchyroll, etc.)
    // Combined concurrently with SCPlus platform-specific hidden gems & family sub-catalogs!
    const scplusIdMap: Record<string, { gems: string; family: string }> = {
      nfx: {
        gems: 'provider_nfx_hidden_gems_cv24_9e1c0776f7',
        family: 'provider_nfx_family_cv24_9e1c0776f7'
      },
      dnp: {
        gems: 'provider_dnp_hidden_gems_cv24_9e1c0776f7',
        family: 'provider_dnp_family_cv24_9e1c0776f7'
      },
      hbm: {
        gems: 'provider_max_hidden_gems_cv24_9e1c0776f7',
        family: 'provider_max_family_cv24_9e1c0776f7'
      },
      atp: {
        gems: 'provider_atv_hidden_gems_cv24_9e1c0776f7',
        family: 'provider_atv_family_cv24_9e1c0776f7'
      }
    };
    const scplusSpec = scplusIdMap[platform.id];

    const [movieRes, seriesRes, scplusHiddenGems, scplusFamily] = await Promise.all([
      typeFilter === 'movie' || typeFilter === 'all'
        ? this.fetchCatalog(platform.id, 'movie', 0, forceRefresh)
        : Promise.resolve({ items: [] as NormalizedMediaStub[], hasMore: false }),
      typeFilter === 'series' || typeFilter === 'all'
        ? this.fetchCatalog(platform.id, 'series', 0, forceRefresh)
        : Promise.resolve({ items: [] as NormalizedMediaStub[], hasMore: false }),
      scplusSpec
        ? this.fetchScplusCatalog('movie', scplusSpec.gems, 0, forceRefresh)
        : Promise.resolve([] as NormalizedMediaStub[]),
      scplusSpec
        ? this.fetchScplusCatalog('movie', scplusSpec.family, 0, forceRefresh)
        : Promise.resolve([] as NormalizedMediaStub[])
    ]);

    const providerMovies = movieRes.items;
    const providerSeries = seriesRes.items;

    // Combine all and deduplicate
    const map = new Map<string, NormalizedMediaStub>();
    [...providerMovies, ...providerSeries, ...scplusHiddenGems, ...scplusFamily].forEach(it => {
      if (it && it.id) map.set(it.id, it);
    });
    const combinedAll = Array.from(map.values());

    // Generate curated rows passing through all filters
    const baseRows = this.filterCatalogIntoCuratedRows(combinedAll, platform.name);

    // If we have platform-specific SCPlus gems or family, insert them directly
    if (scplusHiddenGems.length > 0) {
      baseRows.splice(2, 0, {
        id: 'scplus-hidden-gems',
        title: `${platform.name} Hidden Gems`,
        subtitle: `Underrated discoveries and lesser-known titles on ${platform.name}`,
        badge: 'DISCOVERY',
        items: scplusHiddenGems
      });
    }
    if (scplusFamily.length > 0) {
      baseRows.splice(5, 0, {
        id: 'scplus-family',
        title: `${platform.name} Family & All Ages`,
        subtitle: `Recommended family cinema and series on ${platform.name}`,
        badge: 'FAMILY',
        items: scplusFamily
      });
    }

    return {
      platform,
      rows: baseRows,
      allItems: combinedAll
    };
  }

  /**
   * Filter catalog into themed rows
   */
  filterCatalogIntoCuratedRows(
    items: NormalizedMediaStub[],
    platformName: string
  ): FilteredOttRow[] {
    const rows: FilteredOttRow[] = [];

    const hasGenre = (item: NormalizedMediaStub, targets: string[]) => {
      if (!Array.isArray(item.genres)) return false;
      const lower = item.genres.map(g => g.toLowerCase());
      return targets.some(t => lower.some(g => g.includes(t.toLowerCase())));
    };

    // 1. Trending & Most Popular
    const popular = [...items]
      .sort((a, b) => (b.popularity || b.voteAverage || 0) - (a.popularity || a.voteAverage || 0))
      .slice(0, 24);
    if (popular.length > 0) {
      rows.push({
        id: 'popular',
        title: `${platformName} Trending & Popular`,
        subtitle: `Top streamed titles and flagship originals on ${platformName}`,
        badge: 'TOP STREAMING',
        items: popular
      });
    }

    // 2. Critically Acclaimed (Top Rated IMDb)
    const topRated = [...items]
      .filter(it => it.voteAverage && it.voteAverage >= 7.8)
      .sort((a, b) => (b.voteAverage || 0) - (a.voteAverage || 0));
    if (topRated.length >= 3) {
      rows.push({
        id: 'top-rated',
        title: 'Critically Acclaimed Masterpieces',
        subtitle: 'Highest rated films and series with 7.8+ IMDb scores',
        badge: '★ 7.8+ RATED',
        items: topRated
      });
    }

    // 3. Action, Blockbusters & High-Stakes
    const action = items.filter(it => hasGenre(it, ['action', 'adventure']));
    if (action.length >= 3) {
      rows.push({
        id: 'action',
        title: 'Action, Thrills & Blockbusters',
        subtitle: 'Adrenaline rushes, superhero epics, and high-stakes stunts',
        items: action
      });
    }

    // 4. Sci-Fi, Fantasy & Mind-Bending Worlds
    const scifi = items.filter(it => hasGenre(it, ['sci-fi', 'science fiction', 'fantasy']));
    if (scifi.length >= 3) {
      rows.push({
        id: 'scifi',
        title: 'Sci-Fi, Fantasy & Alternate Dimensions',
        subtitle: 'Futuristic epics, time twists, and otherworldly realms',
        items: scifi
      });
    }

    // 5. Prestige Drama & Compelling Sagas
    const drama = items.filter(it => hasGenre(it, ['drama']) && !hasGenre(it, ['action']));
    if (drama.length >= 3) {
      rows.push({
        id: 'drama',
        title: 'Prestige Drama & Gripping Narratives',
        subtitle: 'Award contenders, powerful emotional studies, and deep sagas',
        items: drama
      });
    }

    // 6. Crime Sagas, Detectives & Mind Games
    const crime = items.filter(it => hasGenre(it, ['crime', 'mystery', 'thriller']));
    if (crime.length >= 3) {
      rows.push({
        id: 'crime',
        title: 'Crime Sagas, Detectives & Mind Games',
        subtitle: 'Heists, dark conspiracies, cold cases, and psychological twists',
        items: crime
      });
    }

    // 7. Comedies & Feel-Good Laughs
    const comedy = items.filter(it => hasGenre(it, ['comedy']));
    if (comedy.length >= 3) {
      rows.push({
        id: 'comedy',
        title: 'Comedies, Satire & Crowd Pleasers',
        subtitle: 'Lighthearted rom-coms, satirical wit, and feel-good laughs',
        items: comedy
      });
    }

    // 8. Animation & Anime Universes
    const animation = items.filter(it => hasGenre(it, ['animation', 'anime']));
    if (animation.length >= 3) {
      rows.push({
        id: 'animation',
        title: 'Animated Features & Anime Arcs',
        subtitle: 'Stunning visual storytelling, anime simulcasts, and legendary creators',
        items: animation
      });
    }

    // 9. Horror, Supernatural & Nightmares
    const horror = items.filter(it => hasGenre(it, ['horror']));
    if (horror.length >= 3) {
      rows.push({
        id: 'horror',
        title: 'Horror, Supernatural & Nightmares',
        subtitle: 'Haunted terrors, psychological dread, and uncanny frights',
        items: horror
      });
    }

    // 10. Romance & Heartfelt Chemistry
    const romance = items.filter(it => hasGenre(it, ['romance']));
    if (romance.length >= 3) {
      rows.push({
        id: 'romance',
        title: 'Romance & Heartfelt Chemistry',
        subtitle: 'Modern romances, period passions, and heartwarming connections',
        items: romance
      });
    }

    // 11. Recent Premieres (2024–2026)
    const recent = items.filter(it => it.year && it.year >= 2024);
    if (recent.length >= 3) {
      rows.push({
        id: 'recent',
        title: 'Newest Additions & Recent Releases',
        subtitle: 'Fresh arrivals and premiere releases from 2024 to 2026',
        badge: 'NEW ARRIVALS',
        items: recent
      });
    }

    // 12. Binge-Worthy TV Series
    const seriesOnly = items.filter(it => it.mediaType === 'tv');
    if (seriesOnly.length >= 3 && rows.length < 8) {
      rows.push({
        id: 'binge-series',
        title: 'Binge-Worthy Television Series',
        subtitle: 'Multi-season journeys, acclaimed miniseries, and cliffhangers',
        items: seriesOnly
      });
    }

    // 13. Standout Feature Films
    const moviesOnly = items.filter(it => it.mediaType === 'movie');
    if (moviesOnly.length >= 3 && rows.length < 8) {
      rows.push({
        id: 'feature-films',
        title: 'Standout Feature Films',
        subtitle: 'Full-length cinematic blockbusters and indie gems',
        items: moviesOnly
      });
    }

    return rows;
  }

  clearCache(): void {
    catalogCache.clear();
  }
}

export const ottCatalogService = new OttCatalogService();
