import { NormalizedMediaStub } from './types.js';
import {
  GenreCollectionSpec,
  GenreDefinition,
  GenreScope,
  buildTmdbDiscoverParamsForGenre,
  getGenreDefinition,
  getGenreDirectory
} from './genre-taxonomy.js';
import { mdblist, PublicMdbListRankEntry } from './mdblist.js';
import { tmdb } from './tmdb.js';
import { tvdb } from './tvdb.js';
import { cinemetaCatalog } from './cinemeta-catalog.js';
import { contentRegionFilter } from './content-region-filter.js';
import { anilistAnime, AniListAnimeBucket } from './anilist-anime.js';
import { customCollections } from './custom-collections.js';

export type GenreSectionId =
  | 'top10'
  | 'trending'
  | 'popular'
  | 'recent'
  | 'airing'
  | 'collection'
  | 'catalog';

export type GenreSortOption =
  | 'mdblist_rank'
  | 'mdblist_score'
  | 'popularity.desc'
  | 'vote_average.desc'
  | 'release_date.desc';

export interface GenreFilterOptions {
  minRating?: number;
  minYear?: number;
  maxYear?: number;
  subGenre?: string;
  sort?: GenreSortOption;
}

export interface GenreHubCollectionPayload {
  id: string;
  title: string;
  subtitle: string;
  source: 'tmdb' | 'mdblist' | 'trakt';
  items: NormalizedMediaStub[];
}

export interface GenreRankingSectionPayload {
  title: string;
  subtitle: string;
  rankingSource: 'TMDB' | 'MDBList' | 'Trakt';
  listSlug?: string;
  listUrl?: string;
  sourceUrl?: string;
  fetchedAt: string;
  totalRankedItems: number;
  items: NormalizedMediaStub[];
}

export interface GenrePagePayload {
  genre: {
    id: string;
    slug: string;
    name: string;
    classification: GenreDefinition['classification'];
    classificationLabel: string;
    description: string;
    accentHex: string;
    animeFocused: boolean;
    supportsGeneralScope: boolean;
    supportsAnimeScope: boolean;
  };
  scope: GenreScope;
  mediaType: 'all' | 'movie' | 'tv';
  activeFilters?: GenreFilterOptions;
  featured: NormalizedMediaStub[];
  top10: GenreRankingSectionPayload;
  trending: {
    title: string;
    subtitle: string;
    source: 'tmdb' | 'mdblist' | 'trakt';
    sourceUrl?: string;
    listSlug?: string;
    items: NormalizedMediaStub[];
  };
  popular: {
    title: string;
    subtitle: string;
    source: 'tmdb' | 'mdblist' | 'trakt';
    sourceUrl?: string;
    items: NormalizedMediaStub[];
  };
  recent: {
    title: string;
    subtitle: string;
    source: 'tmdb' | 'mdblist' | 'trakt';
    sourceUrl?: string;
    items: NormalizedMediaStub[];
  };
  airingAnime?: {
    title: string;
    subtitle: string;
    source: 'tmdb' | 'mdblist' | 'trakt';
    sourceUrl?: string;
    items: NormalizedMediaStub[];
  };
  collections: GenreHubCollectionPayload[];
  catalog: {
    page: number;
    hasMore: boolean;
    sort: GenreSortOption;
    source?: 'mdblist' | 'trakt' | 'tmdb';
    sourceUrl?: string;
    items: NormalizedMediaStub[];
  };
}

export interface GenreSeeAllPayload {
  genre: {
    id: string;
    slug: string;
    name: string;
    classification: GenreDefinition['classification'];
    classificationLabel: string;
    description: string;
    accentHex: string;
  };
  section: GenreSectionId;
  sectionTitle: string;
  sectionSubtitle: string;
  scope: GenreScope;
  mediaType: 'all' | 'movie' | 'tv';
  rankingSource: 'mdblist' | 'tmdb';
  listSlug?: string;
  listUrl?: string;
  sort: GenreSortOption;
  collectionId?: string;
  page: number;
  pageSize: number;
  totalItems: number | null;
  hasMore: boolean;
  items: NormalizedMediaStub[];
}

const pageCache = new Map<string, { data: GenrePagePayload; expiry: number }>();
const PAGE_CACHE_TTL_MS = 10 * 60 * 1000;

// Verified live MDBList dynamic master lists (filterable via MDBList native filter_genre)
const TRAKT_TRENDING_MOVIES_LIST = 87667; // snoak/trending-movies
const TRAKT_TRENDING_SHOWS_LIST = 88434;  // snoak/trending-shows
const IMDB_TOP_250_MOVIES_LIST = 101881;  // snoak/imdb-top-250-movies
const IMDB_TOP_250_SHOWS_LIST = 101882;   // snoak/imdb-top-250-shows
const TOP_POPULAR_MOVIES_LIST = 2618;     // garycrawfordgc/top-movies
const LATEST_STREAMING_MOVIES_LIST = 86934; // snoak/latest-movies-digital-release
const LATEST_TV_SHOWS_LIST = 2194;        // garycrawfordgc/latest-tv-shows
const ANIME_TRENDING_SHOWS_LIST = 88469;  // snoak/trending-anime-shows
const ANIME_TRENDING_MOVIES_LIST = 88468; // snoak/trending-anime-movies
const ANIME_POPULAR_SHOWS_LIST = 13703;   // MyAnimeList - Best - Series (pure Japanese anime)
const ANIME_POPULAR_MOVIES_LIST = 13701;  // MyAnimeList - Best - Movies (pure Japanese anime)
const ANIME_LATEST_SHOWS_LIST = 13540;    // Anime Series - New (pure Japanese anime)
const ANIME_LATEST_MOVIES_LIST = 88468;   // snoak/trending-anime-movies (filtered strictly to ja/JP)

interface MdbGenreListConfig {
  filterGenre: string;
  popularMovie: number;
  popularTv: number;
  topMovie: number;
  topTv: number;
  recentMovie: number;
  recentTv: number;
  trendingMovie?: number;
  trendingTv?: number;
  /** True when the list itself is a broad/master list and MUST pass filter_genre */
  filterDedicated?: boolean;
}

const MDBLIST_GENRE_LISTS: Record<string, MdbGenreListConfig> = {
  action: {
    filterGenre: 'action',
    popularMovie: 91211,  // snoak/action-movies
    popularTv: 91213,     // snoak/action-shows
    topMovie: 2407,       // hdlists/latest-hd-action-movies-from-1980-to-today
    topTv: 91213,         // snoak/action-shows (sorted by imdbrating)
    recentMovie: 128037,  // snoak/latest-action-movies
    recentTv: 128029      // snoak/latest-action-tv-shows
  },
  adventure: {
    filterGenre: 'adventure',
    popularMovie: 90301,  // orangebyte/adventure (1,222 movies)
    popularTv: 90314,     // orangebyte/adventure (1,038 shows)
    topMovie: 90301,
    topTv: 90314,
    recentMovie: 123222,  // notamongo5/adventure-new
    recentTv: 90314
  },
  animation: {
    filterGenre: 'animation',
    popularMovie: 116037, // snoak/popular-animated-movies
    popularTv: 116038,    // snoak/popular-animated-shows
    topMovie: 2409,       // hdlists/latest-hd-animated-movies-from-1980-to-today
    topTv: 116038,
    recentMovie: 128035,  // snoak/latest-animated-movies
    recentTv: 128034      // snoak/latest-animated-shows
  },
  comedy: {
    filterGenre: 'comedy',
    popularMovie: 91223,  // snoak/comedy-movies
    popularTv: 91224,     // snoak/comedy-shows
    topMovie: 2195,       // hdlists/comedy-movies-2001-2020 (4,369 top comedies)
    topTv: 3122,          // garycrawfordgc/comedy-shows
    recentMovie: 128040,  // snoak/latest-comedy-movies
    recentTv: 128041      // snoak/latest-comedy-shows
  },
  crime: {
    filterGenre: 'crime',
    popularMovie: 167312, // snoak/popular-crime-movies
    popularTv: 167314,    // snoak/popular-crime-shows
    topMovie: 2411,       // hdlists/latest-hd-crime-movies-top-rated-from-1980-to-today
    topTv: 3126,          // garycrawfordgc/crime-shows
    recentMovie: 167312,
    recentTv: 167314
  },
  documentary: {
    filterGenre: 'documentary',
    popularMovie: 128051, // snoak/popular-documentary-movies
    popularTv: 128052,    // snoak/popular-documentary-shows
    topMovie: 2406,       // hdlists/latest-hd-documentary-movies-1980-to-today
    topTv: 128052,
    recentMovie: 128027,  // snoak/latest-documentary-movies
    recentTv: 128028      // snoak/latest-documentary-tv-shows
  },
  drama: {
    filterGenre: 'drama',
    popularMovie: 91296,  // snoak/drama-movies
    popularTv: 91297,     // snoak/drama-shows
    topMovie: 2408,       // hdlists/latest-hd-drama-movies-from-1980-to-today
    topTv: 3123,          // garycrawfordgc/drama-shows
    recentMovie: 128043,  // snoak/latest-drama-movies
    recentTv: 128044      // snoak/latest-drama-shows
  },
  family: {
    filterGenre: 'family',
    popularMovie: 90306,  // orangebyte/family (441 movies)
    popularTv: 43251,     // familytv133/family-kids-english-tv-shows (290 shows)
    topMovie: 2415,       // hdlists/latest-hd-family-movies-top-rated-from-1980-to-today
    topTv: 43251,
    recentMovie: 88467,   // snoak/trending-kids-movies
    recentTv: 43251
  },
  fantasy: {
    filterGenre: 'fantasy',
    popularMovie: 2412,   // hdlists/latest-hd-fantasy-sci-fi-movies
    popularTv: 6607,      // MaxtronTV/fantasy-tv-shows (256 shows)
    topMovie: 2412,
    topTv: 6607,
    recentMovie: 123218,  // notamongo5/fantasy-new
    recentTv: 6607
  },
  history: {
    filterGenre: 'history',
    popularMovie: 3109,   // garycrawfordgc/history (388 movies)
    popularTv: 6608,      // MaxtronTV/history-tv-shows (668 shows)
    topMovie: 3109,
    topTv: 6608,
    recentMovie: 90307,   // orangebyte/history (432 movies)
    recentTv: 6608
  },
  historical: {
    filterGenre: 'history',
    popularMovie: 3109,
    popularTv: 6608,
    topMovie: 3109,
    topTv: 6608,
    recentMovie: 90307,
    recentTv: 6608
  },
  horror: {
    filterGenre: 'horror',
    popularMovie: 91215,  // snoak/horror-movies
    popularTv: 91217,     // snoak/horror-shows
    topMovie: 2410,       // hdlists/latest-hd-horror-movies-top-rated-from-1980-to-today
    topTv: 3124,          // garycrawfordgc/horror-shows
    recentMovie: 128045,  // snoak/latest-horror-movies
    recentTv: 128046      // snoak/latest-horror-shows
  },
  mystery: {
    filterGenre: 'mystery',
    popularMovie: 2416,   // hdlists/latest-hd-mystery-movies-top-rated-from-1980-to-today (1,864 movies)
    popularTv: 6614,      // MaxtronTV/mystery-tv-shows (924 shows)
    topMovie: 2416,
    topTv: 6614,
    recentMovie: 123229,  // notamongo5/mystery-new
    recentTv: 6614
  },
  romance: {
    filterGenre: 'romance',
    popularMovie: 128262, // snoak/popular-romance-movies
    popularTv: 128265,    // snoak/popular-romance-shows
    topMovie: 5139,       // hdlists/romantic-comedies-rotten-tomatoes-top-rated
    topTv: 128265,
    recentMovie: 128261,  // snoak/latest-romance-movies
    recentTv: 128264      // snoak/latest-romance-shows
  },
  'sci-fi': {
    filterGenre: 'science-fiction',
    popularMovie: 91220,  // snoak/science-fiction-movies
    popularTv: 91221,     // snoak/science-fiction-shows
    topMovie: 3364,       // garycrawfordgc/sci-fi (Inception, Interstellar, Matrix, Prestige)
    topTv: 3125,          // garycrawfordgc/sci-fi-shows (Firefly, Severance, Expanse)
    recentMovie: 128047,  // snoak/latest-sci-fi-movies
    recentTv: 128048      // snoak/latest-sci-fi-shows
  },
  thriller: {
    filterGenre: 'thriller',
    popularMovie: 91893,  // snoak/thriller-movies
    popularTv: 91894,     // snoak/thriller-shows
    topMovie: 3111,       // garycrawfordgc/thriller
    topTv: 91894,
    recentMovie: 128049,  // snoak/latest-thriller-movies
    recentTv: 128050      // snoak/latest-thriller-shows
  },
  war: {
    filterGenre: 'war',
    popularMovie: 3112,   // garycrawfordgc/war (197 movies)
    popularTv: 6625,      // MaxtronTV/war-tv-shows (235 shows)
    topMovie: 3112,
    topTv: 6625,
    recentMovie: 123230,  // notamongo5/war-new
    recentTv: 6625
  },
  western: {
    filterGenre: 'western',
    popularMovie: 4397,   // gary-lydement/western-movies (1,000 movies)
    popularTv: 6626,      // MaxtronTV/western-tv-shows (60 shows)
    topMovie: 5036,       // pdximportracer/western-movies-top-300-1941-to-now
    topTv: 6626,
    recentMovie: 123231,  // notamongo5/western-new
    recentTv: 6626
  },
  psychological: {
    filterGenre: 'thriller',
    popularMovie: 28038,  // slander2328/psychological-movies
    popularTv: 121077,    // w2dwave/psychological-thrillers
    topMovie: 3995,       // rizreflects/psychological-thrillers
    topTv: 121077,
    recentMovie: 28038,
    recentTv: 121077
  },
  'psychological-thriller': {
    filterGenre: 'thriller',
    popularMovie: 3995,
    popularTv: 121077,
    topMovie: 3995,
    topTv: 121077,
    recentMovie: 28038,
    recentTv: 121077
  },
  sports: {
    filterGenre: 'sport',
    popularMovie: 2591,   // sabre6/sports-movies-td
    popularTv: 6621,      // MaxtronTV/sports-tv-shows
    topMovie: 2591,
    topTv: 6621,
    recentMovie: 157933,  // billryan/sports-documentaries
    recentTv: 6621
  },
  cyberpunk: {
    filterGenre: 'science-fiction',
    popularMovie: 131910, // atalante421/cyberpunk-dystopian-tech-noir
    popularTv: 47441,     // showtime416/cyberpunk
    topMovie: 131910,
    topTv: 47441,
    recentMovie: 131910,
    recentTv: 47441
  },
  anime: {
    filterGenre: 'anime',
    popularMovie: ANIME_POPULAR_MOVIES_LIST,
    popularTv: ANIME_POPULAR_SHOWS_LIST,
    topMovie: 390,        // galacticboy/best-anime
    topTv: ANIME_TRENDING_SHOWS_LIST,
    recentMovie: ANIME_LATEST_MOVIES_LIST,
    recentTv: ANIME_LATEST_SHOWS_LIST,
    trendingMovie: ANIME_TRENDING_MOVIES_LIST,
    trendingTv: ANIME_TRENDING_SHOWS_LIST
  }
};

function mapGenreSortToMdbListSort(sort?: GenreSortOption): 'rank' | 'score' | 'imdbrating' | 'imdbvotes' | 'released' {
  switch (sort) {
    case 'vote_average.desc':
      return 'imdbrating';
    case 'mdblist_score':
      return 'score';
    case 'release_date.desc':
      return 'released';
    case 'popularity.desc':
      return 'imdbvotes';
    case 'mdblist_rank':
    default:
      return 'rank';
  }
}

function resolveMdbGenreConfig(def: GenreDefinition): MdbGenreListConfig {
  const key = def.slug.toLowerCase();
  if (MDBLIST_GENRE_LISTS[key]) return MDBLIST_GENRE_LISTS[key];
  if (key === 'science-fiction' || key === 'scifi') return MDBLIST_GENRE_LISTS['sci-fi'];
  if (key === 'historical') return MDBLIST_GENRE_LISTS['history'];
  return {
    filterGenre: def.slug.toLowerCase(),
    popularMovie: TOP_POPULAR_MOVIES_LIST,
    popularTv: TRAKT_TRENDING_SHOWS_LIST,
    topMovie: IMDB_TOP_250_MOVIES_LIST,
    topTv: IMDB_TOP_250_SHOWS_LIST,
    recentMovie: LATEST_STREAMING_MOVIES_LIST,
    recentTv: LATEST_TV_SHOWS_LIST,
    filterDedicated: true
  };
}

/**
 * Primary MDBList + Trakt Genre Fetcher using native MDBList filter_genre, sort, order=asc, rating, and year filters.
 */
async function fetchMdbListGenreBucket(params: {
  def: GenreDefinition;
  scope: GenreScope;
  mediaType: 'all' | 'movie' | 'tv';
  bucket: 'top10' | 'trending' | 'popular' | 'recent' | 'catalog';
  page?: number;
  pageSize?: number;
  filters?: GenreFilterOptions;
  forceRefresh?: boolean;
}): Promise<{
  items: NormalizedMediaStub[];
  source: 'mdblist' | 'trakt';
  sourceUrl: string;
  listSlug?: string;
  totalItems: number | null;
  hasMore: boolean;
}> {
  if (!mdblist.isConfigured()) {
    return { items: [], source: 'mdblist', sourceUrl: '', totalItems: 0, hasMore: false };
  }

  const {
    def,
    scope,
    mediaType,
    bucket,
    page = 1,
    pageSize = 20,
    filters = {},
    forceRefresh = false
  } = params;

  const cfg = resolveMdbGenreConfig(def);
  const offset = (Math.max(1, page) - 1) * pageSize;

  const isAnimeScope = scope === 'anime' || def.slug === 'anime' || Boolean(def.animeFocused);
  const baseGenreFilter = cfg.filterGenre;
  const subGenreClean = filters.subGenre?.trim().toLowerCase();

  // Primary AniList GraphQL + Fribb + TMDB path for Anime & Anime-focused genres (Shounen, Seinen, Isekai, etc.)
  if (isAnimeScope) {
    const aniBucket: AniListAnimeBucket =
      bucket === 'top10'
        ? 'top10'
        : bucket === 'trending'
        ? 'trending'
        : bucket === 'recent' || filters.sort === 'release_date.desc'
        ? 'recent'
        : filters.sort === 'vote_average.desc' || filters.sort === 'mdblist_score'
        ? 'top'
        : 'popular';
    const effectiveGenreSlug = subGenreClean || (def.slug !== 'anime' ? def.slug : undefined);
    const effectiveType: 'tv' | 'movie' = mediaType === 'movie' ? 'movie' : 'tv';
    try {
      const aniRes = await anilistAnime.fetchAnimeBucket({
        bucket: aniBucket,
        mediaType: effectiveType,
        genreSlug: effectiveGenreSlug,
        page,
        limit: pageSize,
        minYear: filters.minYear,
        maxYear: filters.maxYear,
        minRating: filters.minRating,
        forceRefresh
      });
      if (aniRes.items.length >= 4) {
        return {
          items: aniRes.items.slice(0, pageSize),
          source: 'mdblist',
          sourceUrl: aniRes.sourceUrl,
          totalItems: null,
          hasMore: aniRes.items.length >= Math.min(pageSize, 12)
        };
      }
    } catch (err) {
      console.warn(`[GenreHub] AniList primary fetch failed for ${def.slug}/${bucket}:`, err);
    }
  }

  const buildFilterGenres = (isMasterList: boolean): string[] => {
    const out: string[] = [];
    if (isMasterList || cfg.filterDedicated || (isAnimeScope && def.slug !== 'anime')) {
      if (baseGenreFilter && baseGenreFilter !== 'anime') {
        out.push(baseGenreFilter);
      }
    }
    if (subGenreClean && !out.includes(subGenreClean)) {
      out.push(subGenreClean);
    }
    return out;
  };

  const resolveListIdAndSort = (type: 'movie' | 'tv'): {
    listId: number;
    sort: 'rank' | 'score' | 'imdbrating' | 'imdbvotes' | 'released';
    isMaster: boolean;
    sourceKind: 'mdblist' | 'trakt';
  } => {
    const explicitSort = filters.sort ? mapGenreSortToMdbListSort(filters.sort) : undefined;

    if (isAnimeScope) {
      if (bucket === 'trending') {
        return {
          listId: type === 'movie' ? ANIME_TRENDING_MOVIES_LIST : ANIME_TRENDING_SHOWS_LIST,
          sort: explicitSort || 'released',
          isMaster: def.slug !== 'anime',
          sourceKind: 'mdblist'
        };
      }
      if (bucket === 'recent') {
        return {
          listId: type === 'movie' ? ANIME_LATEST_MOVIES_LIST : ANIME_LATEST_SHOWS_LIST,
          sort: explicitSort || 'released',
          isMaster: def.slug !== 'anime',
          sourceKind: 'mdblist'
        };
      }
      if (bucket === 'top10') {
        return {
          listId: type === 'movie' ? ANIME_TRENDING_MOVIES_LIST : ANIME_TRENDING_SHOWS_LIST,
          sort: explicitSort || 'rank',
          isMaster: def.slug !== 'anime',
          sourceKind: 'mdblist'
        };
      }
      return {
        listId: type === 'movie' ? ANIME_POPULAR_MOVIES_LIST : ANIME_POPULAR_SHOWS_LIST,
        sort: explicitSort || (type === 'tv' ? 'imdbvotes' : 'rank'),
        isMaster: def.slug !== 'anime',
        sourceKind: 'mdblist'
      };
    }

    if (bucket === 'trending') {
      return {
        listId: type === 'movie' ? (cfg.trendingMovie || TRAKT_TRENDING_MOVIES_LIST) : (cfg.trendingTv || TRAKT_TRENDING_SHOWS_LIST),
        sort: explicitSort || 'released',
        isMaster: true,
        sourceKind: 'mdblist'
      };
    }

    if (bucket === 'top10') {
      return {
        listId: type === 'movie' ? (cfg.trendingMovie || TRAKT_TRENDING_MOVIES_LIST) : (cfg.trendingTv || TRAKT_TRENDING_SHOWS_LIST),
        sort: explicitSort || 'rank',
        isMaster: true,
        sourceKind: 'mdblist'
      };
    }

    if (bucket === 'recent') {
      const listId = type === 'movie' ? cfg.recentMovie : cfg.recentTv;
      const isMaster = listId === LATEST_STREAMING_MOVIES_LIST || listId === LATEST_TV_SHOWS_LIST;
      return {
        listId,
        sort: explicitSort || 'released',
        isMaster,
        sourceKind: 'mdblist'
      };
    }

    // Popular or complete catalog
    const listId =
      explicitSort === 'imdbrating' || explicitSort === 'score'
        ? type === 'movie'
          ? cfg.topMovie
          : cfg.topTv
        : explicitSort === 'released'
        ? type === 'movie'
          ? cfg.recentMovie
          : cfg.recentTv
        : type === 'movie'
        ? cfg.popularMovie
        : cfg.popularTv;

    const isMaster =
      listId === TOP_POPULAR_MOVIES_LIST ||
      listId === TRAKT_TRENDING_SHOWS_LIST ||
      listId === IMDB_TOP_250_MOVIES_LIST ||
      listId === IMDB_TOP_250_SHOWS_LIST ||
      listId === LATEST_STREAMING_MOVIES_LIST ||
      listId === LATEST_TV_SHOWS_LIST;

    return {
      listId,
      sort: explicitSort || 'rank',
      isMaster,
      sourceKind: 'mdblist'
    };
  };

  const filterForScope = (items: NormalizedMediaStub[]): NormalizedMediaStub[] => {
    if (isAnimeScope) {
      return items.filter(item => {
        const lang = (item.originalLanguage || '').trim().toLowerCase();
        const ctry = (item.country || '').trim().toUpperCase();
        if (lang && lang !== 'ja') return false;
        if (ctry && ctry !== 'JP') return false;
        return true;
      });
    }

    // For general non-animation genres (e.g. Action, Adventure, Sci-Fi, Fantasy), prevent anime & donghua TV shows from polluting live-action rows
    if (def.slug !== 'animation' && def.slug !== 'family') {
      return items.filter(item => {
        const gList = (item.genres || []).map(g => g.toLowerCase());
        const isAnimated = gList.includes('animation') || gList.includes('anime');
        const lang = (item.originalLanguage || '').trim().toLowerCase();
        const ctry = (item.country || '').trim().toUpperCase();
        if (gList.includes('anime')) return false;
        if (isAnimated && (lang === 'ja' || lang === 'zh' || ctry === 'JP' || ctry === 'CN')) return false;
        if (item.mediaType === 'tv' && (lang === 'ja' || ctry === 'JP') && isAnimated) return false;
        return true;
      });
    }

    return items;
  };

  const fetchOneType = async (type: 'movie' | 'tv', perTypeLimit: number) => {
    const plan = resolveListIdAndSort(type);
    const filterGenres = buildFilterGenres(plan.isMaster);
    const requestLimit = isAnimeScope
      ? Math.min(50, Math.max(perTypeLimit * 2, 32))
      : Math.min(40, perTypeLimit + 8);
    let res = await mdblist.fetchFilteredListItems({
      listId: plan.listId,
      mediaType: type,
      filterGenre: filterGenres.length > 0 ? filterGenres : undefined,
      sort: plan.sort,
      order: 'asc',
      limit: requestLimit,
      offset,
      minYear: filters.minYear,
      maxYear: filters.maxYear,
      minRating: filters.minRating,
      excludeUnreleased: true,
      forceRefresh
    });
    res = { ...res, items: filterForScope(res.items).slice(0, perTypeLimit) };

    // If Trakt Trending or master list returned sparse items (< 6) on page 1, supplement from dedicated popular/top list
    if (page === 1 && res.items.length < 6) {
      const fallbackListId = isAnimeScope
        ? type === 'movie'
          ? ANIME_POPULAR_MOVIES_LIST
          : ANIME_POPULAR_SHOWS_LIST
        : bucket === 'trending' || bucket === 'top10'
        ? type === 'movie'
          ? cfg.popularMovie
          : cfg.popularTv
        : type === 'movie'
        ? TOP_POPULAR_MOVIES_LIST
        : LATEST_TV_SHOWS_LIST;

      if (fallbackListId !== plan.listId) {
        const isFbMaster =
          fallbackListId === TOP_POPULAR_MOVIES_LIST ||
          fallbackListId === LATEST_TV_SHOWS_LIST ||
          fallbackListId === TRAKT_TRENDING_SHOWS_LIST ||
          (isAnimeScope && def.slug !== 'anime');
        const fbRes = await mdblist.fetchFilteredListItems({
          listId: fallbackListId,
          mediaType: type,
          filterGenre: buildFilterGenres(isFbMaster),
          sort: isAnimeScope && type === 'tv' ? 'imdbvotes' : plan.sort,
          order: 'asc',
          limit: isAnimeScope ? Math.min(50, Math.max(perTypeLimit * 2, 32)) : Math.min(40, perTypeLimit + 8),
          offset: 0,
          minYear: filters.minYear,
          maxYear: filters.maxYear,
          minRating: filters.minRating,
          excludeUnreleased: true,
          forceRefresh
        });
        const fbFiltered = filterForScope(fbRes.items);
        if (fbFiltered.length > 0) {
          const seen = new Set(res.items.map(i => i.id));
          const merged = [...res.items, ...fbFiltered.filter(i => !seen.has(i.id))].slice(0, perTypeLimit);
          res = {
            ...res,
            items: merged,
            sourceUrl: res.items.length > 0 ? res.sourceUrl : fbRes.sourceUrl,
            hasMore: res.hasMore || fbRes.hasMore
          };
        }
      }
    }

    return { ...res, sourceKind: plan.sourceKind, listId: plan.listId };
  };

  if (mediaType === 'movie') {
    const m = await fetchOneType('movie', pageSize);
    return {
      items: m.items,
      source: m.sourceKind,
      sourceUrl: m.sourceUrl,
      listSlug: `list/${m.listId}`,
      totalItems: m.totalItems,
      hasMore: m.hasMore
    };
  }

  if (mediaType === 'tv') {
    const t = await fetchOneType('tv', pageSize);
    return {
      items: t.items,
      source: t.sourceKind,
      sourceUrl: t.sourceUrl,
      listSlug: `list/${t.listId}`,
      totalItems: t.totalItems,
      hasMore: t.hasMore
    };
  }

  const half = Math.ceil(pageSize / 2) + 2;
  const [m, t] = await Promise.all([fetchOneType('movie', half), fetchOneType('tv', half)]);
  const combined = interleaveArrays(m.items, t.items, pageSize);
  const shouldSortLatestFirst =
    (bucket === 'trending' || bucket === 'recent') &&
    (!filters.sort || filters.sort === 'release_date.desc');
  if (shouldSortLatestFirst) {
    combined.sort((a, b) => {
      const dateA = a.releaseDate || (a.year ? `${a.year}-01-01` : '0000-01-01');
      const dateB = b.releaseDate || (b.year ? `${b.year}-01-01` : '0000-01-01');
      return dateB.localeCompare(dateA);
    });
  }
  return {
    items: combined,
    source: 'mdblist',
    sourceUrl: m.sourceUrl || t.sourceUrl,
    listSlug: `list/${m.listId}+${t.listId}`,
    totalItems: (m.totalItems || 0) + (t.totalItems || 0) || combined.length,
    hasMore: m.hasMore || t.hasMore
  };
}

function interleaveArrays<T extends { id: string }>(a: T[], b: T[], limit?: number): T[] {
  const out: T[] = [];
  const seen = new Set<string>();
  const maxLen = Math.max(a.length, b.length);
  for (let i = 0; i < maxLen; i++) {
    if (a[i] && !seen.has(a[i].id)) {
      seen.add(a[i].id);
      out.push(a[i]);
    }
    if (b[i] && !seen.has(b[i].id)) {
      seen.add(b[i].id);
      out.push(b[i]);
    }
    if (limit && out.length >= limit) break;
  }
  return limit ? out.slice(0, limit) : out;
}

/**
 * Resolves the authoritative MDBList public ranking list slug for a given genre, scope, and content type.
 */
function resolveMdbListSlug(
  def: GenreDefinition,
  scope: GenreScope,
  mediaType: 'all' | 'movie' | 'tv'
): string {
  if (scope === 'anime' || def.animeFocused) {
    return def.mdblistAnimeSlug || def.mdblistGeneralSlug || 'beerad1228/top-anime-shows';
  }
  if (mediaType === 'tv' && def.mdblistGeneralTvSlug) {
    return def.mdblistGeneralTvSlug;
  }
  return def.mdblistGeneralSlug || def.mdblistGeneralTvSlug || def.mdblistAnimeSlug || 'treb118/best-action-movies';
}

/**
 * Enriches an ordered slice of MDBList ranked entries using strict provider hierarchy:
 *   1. TMDB primary (/find/{imdb_id} for artwork, overview, ratings, TMDB ID)
 *   2. TVDB secondary (for missing TV overview/poster when TMDB lacks them)
 *   3. Cinemeta / Metahub final fallback
 *
 * CRITICAL: Strictly preserves the EXACT MDBList ranking order (never re-sorts by TMDB popularity).
 */
async function enrichRankedMdbListEntries(
  entries: PublicMdbListRankEntry[],
  startRank: number,
  def: GenreDefinition,
  scope: GenreScope
): Promise<NormalizedMediaStub[]> {
  const results: Array<NormalizedMediaStub | null> = new Array(entries.length).fill(null);
  const CONCURRENCY = 6;

  for (let i = 0; i < entries.length; i += CONCURRENCY) {
    const batch = entries.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (entry, offsetInBatch) => {
        const idx = i + offsetInBatch;
        const rankNumber = startRank + idx;

        // 1. TMDB Primary enrichment via IMDb ID
        let stub = await tmdb.findStubByImdbId(entry.imdbId, entry.mediaType);

        // 2. TVDB Secondary fallback if TMDB had no record or lacked artwork/overview
        if ((!stub || !stub.posterUrl || !stub.overview) && entry.mediaType === 'tv') {
          try {
            const tvdbHits = await tvdb.searchSeries(entry.title, entry.year);
            const tvdbMatch = Array.isArray(tvdbHits) && tvdbHits.length > 0 ? tvdbHits[0] : null;
            if (tvdbMatch) {
              const tvdbIdNum = Number(tvdbMatch.tvdb_id || tvdbMatch.id) || undefined;
              const tvdbPoster = typeof tvdbMatch.image_url === 'string' && tvdbMatch.image_url.startsWith('http')
                ? tvdbMatch.image_url
                : typeof tvdbMatch.thumbnail === 'string' && tvdbMatch.thumbnail.startsWith('http')
                ? tvdbMatch.thumbnail
                : '';
              const tvdbOverview = typeof tvdbMatch.overview === 'string' ? tvdbMatch.overview : '';
              const tvdbYear = tvdbMatch.year ? parseInt(String(tvdbMatch.year), 10) || entry.year : entry.year;

              if (!stub) {
                stub = {
                  id: entry.imdbId,
                  imdbId: entry.imdbId,
                  tvdbId: tvdbIdNum,
                  title: tvdbMatch.name || entry.title,
                  mediaType: 'tv',
                  year: tvdbYear,
                  voteAverage: 0,
                  posterUrl: tvdbPoster,
                  backdropUrl: tvdbPoster,
                  overview: tvdbOverview,
                  genres: Array.isArray(tvdbMatch.genres) ? tvdbMatch.genres : [def.name],
                  metadataAuthority: 'tvdb'
                };
              } else {
                if (!stub.posterUrl && tvdbPoster) stub.posterUrl = tvdbPoster;
                if (!stub.backdropUrl && tvdbPoster) stub.backdropUrl = tvdbPoster;
                if (!stub.overview && tvdbOverview) stub.overview = tvdbOverview;
                if (!stub.tvdbId && tvdbIdNum) stub.tvdbId = tvdbIdNum;
              }
            }
          } catch {
            // Continue to final fallback
          }
        }

        // 3. Cinemeta / Metahub final fallback if still missing
        if (!stub || !stub.posterUrl || !stub.backdropUrl) {
          try {
            const cin = await cinemetaCatalog.fetchCinemetaMeta(entry.mediaType, entry.imdbId);
            if (cin) {
              if (!stub) {
                stub = {
                  id: entry.imdbId,
                  imdbId: entry.imdbId,
                  title: cin.name || entry.title,
                  mediaType: entry.mediaType,
                  year: entry.year,
                  voteAverage: cin.imdbRating ? parseFloat(String(cin.imdbRating)) || 0 : 0,
                  posterUrl: cin.poster || `https://images.metahub.space/poster/medium/${entry.imdbId}/img`,
                  backdropUrl: cin.background || cin.poster || `https://images.metahub.space/background/medium/${entry.imdbId}/img`,
                  overview: cin.description || '',
                  genres: Array.isArray(cin.genres) && cin.genres.length > 0 ? cin.genres : [def.name]
                };
              } else {
                if (!stub.posterUrl && cin.poster) stub.posterUrl = cin.poster;
                if (!stub.backdropUrl && cin.background) stub.backdropUrl = cin.background;
                if (!stub.overview && cin.description) stub.overview = cin.description;
              }
            }
          } catch {
            // Ignore
          }
        }

        if (!stub) {
          stub = {
            id: entry.imdbId,
            imdbId: entry.imdbId,
            title: entry.title,
            mediaType: entry.mediaType,
            year: entry.year,
            voteAverage: 0,
            posterUrl: `https://images.metahub.space/poster/medium/${entry.imdbId}/img`,
            backdropUrl: `https://images.metahub.space/background/medium/${entry.imdbId}/img`,
            overview: '',
            genres: [def.name]
          };
        }

        // Ensure canonical classification tags include the active genre/demographic
        const existingGenres = Array.isArray(stub.genres) ? [...stub.genres] : [];
        if (scope === 'anime' && !existingGenres.includes('Anime')) {
          existingGenres.unshift('Anime');
        }
        if (!existingGenres.includes(def.name)) {
          existingGenres.push(def.name);
        }

        results[idx] = {
          ...stub,
          imdbId: stub.imdbId || entry.imdbId,
          rank: rankNumber,
          rankReason: `MDBList #${rankNumber}`,
          genres: existingGenres
        };
      })
    );
  }

  return results.filter((item): item is NormalizedMediaStub => Boolean(item));
}

/**
 * Fetches a paginated slice of an MDBList ranking list while preserving exact MDBList ranking order.
 */
async function fetchMdbListRankingPage(params: {
  def: GenreDefinition;
  slug: string;
  scope: GenreScope;
  mediaType: 'all' | 'movie' | 'tv';
  page: number;
  pageSize: number;
}): Promise<{
  items: NormalizedMediaStub[];
  totalCount: number;
  hasMore: boolean;
  listSlug: string;
  listUrl: string;
  fetchedAt: string;
}> {
  const { def, slug, scope, mediaType, page, pageSize } = params;
  // First try exact mediaType filter; if the MDBList list is single-format (e.g. a show-only anime list
  // when user has mediaType='all' or 'movie'), gracefully keep its native entries rather than returning empty
  let fetched = await mdblist.fetchPublicRankingList(slug, {
    mediaType: mediaType === 'all' ? 'all' : mediaType
  });
  if (fetched.entries.length === 0 && mediaType !== 'all') {
    fetched = await mdblist.fetchPublicRankingList(slug, { mediaType: 'all' });
  }

  const startIndex = Math.max(0, (page - 1) * pageSize);
  const slice = fetched.entries.slice(startIndex, startIndex + pageSize);
  const enriched = await enrichRankedMdbListEntries(slice, startIndex + 1, def, scope);

  return {
    items: enriched,
    totalCount: fetched.totalCount,
    hasMore: startIndex + slice.length < fetched.totalCount,
    listSlug: fetched.listSlug,
    listUrl: fetched.listUrl,
    fetchedAt: fetched.fetchedAt
  };
}

/**
 * Native TMDB discovery helper for a genre across movie, tv, or combined ('all') media types.
 */
async function fetchTmdbGenreList(params: {
  def: GenreDefinition;
  scope: GenreScope;
  mediaType: 'all' | 'movie' | 'tv';
  sortBy: string;
  page: number;
  minVoteCount?: number;
  minYear?: number;
  maxYear?: number;
  extraMovieParams?: Record<string, string | number>;
  extraTvParams?: Record<string, string | number>;
}): Promise<NormalizedMediaStub[]> {
  const { def, scope, mediaType, sortBy, page, minVoteCount, minYear, maxYear, extraMovieParams, extraTvParams } = params;
  const animeOnly = scope === 'anime' || Boolean(def.animeFocused);

  // For anime demographics/categories (Shounen, Seinen, Isekai, etc.), default 'all' to TV-heavy + anime movies
  const runMovie = async () => {
    const movieSort = sortBy === 'release_date.desc' ? 'primary_release_date.desc' : sortBy;
    const discoverParams: Record<string, string | number> = {
      ...buildTmdbDiscoverParamsForGenre(def.slug, 'movie', {
        animeOnly,
        page,
        sortBy: movieSort,
        minVoteCount,
        minYear,
        maxYear
      }),
      ...(extraMovieParams || {})
    };
    return tmdb.discoverMovies(discoverParams);
  };

  const runTv = async () => {
    const tvSort = sortBy === 'release_date.desc' ? 'first_air_date.desc' : sortBy;
    const discoverParams: Record<string, string | number> = {
      ...buildTmdbDiscoverParamsForGenre(def.slug, 'tv', {
        animeOnly,
        page,
        sortBy: tvSort,
        minVoteCount,
        minYear,
        maxYear
      }),
      ...(extraTvParams || {})
    };
    return tmdb.discoverTv(discoverParams);
  };

  let rawResults: NormalizedMediaStub[] = [];
  if (mediaType === 'movie') {
    rawResults = await runMovie();
  } else if (mediaType === 'tv') {
    rawResults = await runTv();
  } else {
    const [tvItems, movieItems] = await Promise.all([runTv(), runMovie()]);
    rawResults = animeOnly ? interleaveArrays(tvItems, movieItems, 24) : interleaveArrays(movieItems, tvItems, 24);
  }

  if (scope !== 'anime' && def.slug !== 'animation' && def.slug !== 'family') {
    rawResults = rawResults.filter(s => {
      const gList = s.genres || [];
      return !gList.some(g => g.toLowerCase() === 'animation' || g.toLowerCase() === 'anime');
    });
  }

  if (def.slug === 'action') {
    return rawResults.filter(s => {
      const t = (s.title || '').toLowerCase();
      return !t.includes('doraemon') && !t.includes('shin chan') && !t.includes('sazae');
    });
  }
  return rawResults;
}

/**
 * Fetches Currently Airing Anime filtered strictly to this genre/demographic via TMDB native discovery.
 */
async function fetchCurrentlyAiringAnimeForGenre(
  def: GenreDefinition,
  page = 1
): Promise<NormalizedMediaStub[]> {
  const now = new Date();
  const today = now.toISOString().split('T')[0];
  const threeMonthsAgo = new Date(now.getTime() - 105 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  const baseParams = buildTmdbDiscoverParamsForGenre(def.slug, 'tv', {
    animeOnly: true,
    page,
    sortBy: 'popularity.desc'
  });

  const liveAiring = await tmdb.discoverTv({
    ...baseParams,
    'air_date.gte': threeMonthsAgo,
    'air_date.lte': today
  });

  if (liveAiring.length >= 6) {
    return liveAiring.map(item => ({ ...item, airingNow: true }));
  }

  // Broaden window to last 12 months of active/recent seasonal anime in this exact genre/demographic
  const oneYearAgo = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const seasonal = await tmdb.discoverTv({
    ...baseParams,
    'air_date.gte': oneYearAgo,
    'air_date.lte': today
  });
  return seasonal.map(item => ({ ...item, airingNow: true }));
}

function sortByLatestStart(items: NormalizedMediaStub[]): NormalizedMediaStub[] {
  if (!items || items.length === 0) return items;
  return [...items].sort((a, b) => {
    const da = a.releaseDate || (a.year ? `${a.year}-01-01` : '0000-01-01');
    const db = b.releaseDate || (b.year ? `${b.year}-01-01` : '0000-01-01');
    if (da !== db) {
      return db.localeCompare(da);
    }
    return (b.year || 0) - (a.year || 0);
  });
}

/**
 * Fetches a single curated recommended collection for a genre.
 */
async function fetchCollectionItems(
  def: GenreDefinition,
  col: GenreCollectionSpec,
  scope: GenreScope,
  mediaType: 'all' | 'movie' | 'tv',
  page = 1
): Promise<NormalizedMediaStub[]> {
  const effectiveAnimeOnly = Boolean(col.animeOnly || scope === 'anime' || def.animeFocused);
  const effectiveType = col.mediaType || mediaType;
  const sortBy = col.sortBy || 'release_date.desc';
  const today = new Date().toISOString().split('T')[0];
  const effectiveMinVotes =
    sortBy === 'vote_average.desc'
      ? Math.max(col.minVoteCount || 0, effectiveAnimeOnly ? 80 : 350)
      : col.minVoteCount;

  const runTv = async () => {
    const genreIds = new Set<number>(col.tmdbTvGenreIds || col.tmdbGenreIds || []);
    if (effectiveAnimeOnly) genreIds.add(16);
    const params: Record<string, string | number> = {
      sort_by: sortBy === 'vote_average.desc' ? 'vote_average.desc' : 'first_air_date.desc',
      page
    };
    if (effectiveAnimeOnly) params.with_original_language = 'ja';
    if (genreIds.size > 0) params.with_genres = Array.from(genreIds).join(',');
    if (col.tmdbKeywordIds) params.with_keywords = col.tmdbKeywordIds;
    if (effectiveMinVotes) params['vote_count.gte'] = effectiveMinVotes;
    if (col.minYear) params['first_air_date.gte'] = `${col.minYear}-01-01`;
    params['first_air_date.lte'] = col.maxYear ? `${col.maxYear}-12-31` : today;
    return tmdb.discoverTv(params);
  };

  const runMovie = async () => {
    const genreIds = new Set<number>(col.tmdbMovieGenreIds || col.tmdbGenreIds || []);
    if (effectiveAnimeOnly) genreIds.add(16);
    const params: Record<string, string | number> = {
      sort_by: sortBy === 'vote_average.desc' ? 'vote_average.desc' : 'primary_release_date.desc',
      page
    };
    if (effectiveAnimeOnly) params.with_original_language = 'ja';
    if (genreIds.size > 0) params.with_genres = Array.from(genreIds).join(',');
    if (col.tmdbKeywordIds) params.with_keywords = col.tmdbKeywordIds;
    if (effectiveMinVotes) params['vote_count.gte'] = effectiveMinVotes;
    if (col.minYear) params['primary_release_date.gte'] = `${col.minYear}-01-01`;
    params['primary_release_date.lte'] = col.maxYear ? `${col.maxYear}-12-31` : today;
    return tmdb.discoverMovies(params);
  };

  let raw: NormalizedMediaStub[] = [];
  if (effectiveType === 'tv') raw = await runTv();
  else if (effectiveType === 'movie') raw = await runMovie();
  else {
    const [a, b] = await Promise.all([effectiveAnimeOnly ? runTv() : runMovie(), effectiveAnimeOnly ? runMovie() : runTv()]);
    raw = interleaveArrays(a, b, 18);
  }
  return sortByLatestStart(raw);
}

export class GenreHubService {
  getDirectory() {
    return getGenreDirectory();
  }

  /**
   * Builds the full Dedicated Genre Discovery Page payload:
   *  - Genre title, classification, description
   *  - Featured titles
   *  - Top 10 Rankings (TMDB primary, MDBList strictly as last-resort fallback)
   *  - Trending titles (TMDB primary, MDBList strictly as last-resort fallback for anime)
   *  - Popular titles
   *  - Recently released titles
   *  - Currently airing anime (when in anime scope or anime-focused genre)
   *  - Recommended curated collections
   *  - Complete genre catalog (page 1, TMDB native)
   */
  async getGenrePageData(
    slugOrName: string,
    opts?: {
      scope?: GenreScope;
      mediaType?: 'all' | 'movie' | 'tv';
      forceRefresh?: boolean;
      filters?: GenreFilterOptions;
    }
  ): Promise<GenrePagePayload | null> {
    const def = getGenreDefinition(slugOrName);
    if (!def) return null;

    const scope: GenreScope = opts?.scope === 'anime' || def.animeFocused ? 'anime' : 'general';
    const mediaType: 'all' | 'movie' | 'tv' = opts?.mediaType || (scope === 'anime' ? 'tv' : 'all');
    const filters: GenreFilterOptions = opts?.filters || {};
    const filterKey = `${filters.minRating || ''}:${filters.minYear || ''}:${filters.maxYear || ''}:${filters.subGenre || ''}:${filters.sort || ''}`;
    const cacheKey = `genre-page:collection-v6:${def.slug}:${scope}:${mediaType}:${filterKey}`;

    const cached = pageCache.get(cacheKey);
    if (!opts?.forceRefresh && cached && Date.now() < cached.expiry) {
      return cached.data;
    }

    const today = new Date().toISOString().split('T')[0];
    const recentWindowStart = new Date(Date.now() - 540 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const hasCustomFolder =
      !filters.subGenre &&
      Boolean(customCollections.getGenreCollectionFolder(def.slug)) &&
      (scope === 'general' || def.slug === 'anime');
    const useMdbSort = filters.sort === 'mdblist_rank' || filters.sort === 'mdblist_score';
    const curatedSortOverride =
      filters.sort && !useMdbSort ? filters.sort : undefined;

    // 1. LIVE TOP 10: Genres Collection (collection-HFTCV0TA) PRIMARY -> MDBList -> TMDB Fallback
    const fetchPrimaryTop10 = async (): Promise<{
      items: NormalizedMediaStub[];
      totalCount: number;
      rankingSource: 'TMDB' | 'MDBList';
      listSlug?: string;
      listUrl?: string;
      sourceUrl?: string;
      fetchedAt: string;
    }> => {
      if (hasCustomFolder && !useMdbSort) {
        try {
          const curatedTop = await customCollections.resolveGenreFromCollection(def.slug, 'top', mediaType, {
            page: 1,
            minRating: filters.minRating,
            minYear: filters.minYear,
            maxYear: filters.maxYear,
            sortByOverride: curatedSortOverride
          });
          if (curatedTop && curatedTop.items.length > 0) {
            const ranked = curatedTop.items.slice(0, 10).map((item, idx) => ({
              ...item,
              rank: idx + 1,
              rankReason: `Top All Time #${idx + 1}`
            }));
            return {
              items: ranked,
              totalCount: curatedTop.items.length,
              rankingSource: 'TMDB',
              sourceUrl: `https://api.themoviedb.org/3/discover/${mediaType === 'tv' ? 'tv' : 'movie'}?genre=${def.slug}&bucket=top_all_time`,
              fetchedAt: new Date().toISOString()
            };
          }
        } catch (err) {
          console.warn(`[GenreHub] Curated Top All Time failed for ${def.slug}:`, err);
        }
      }

      try {
          const mdbTop = await fetchMdbListGenreBucket({
            def,
            scope,
            mediaType,
            bucket: 'top10',
            page: 1,
            pageSize: 12,
            filters: { ...filters, sort: filters.sort || 'mdblist_rank' },
            forceRefresh: opts?.forceRefresh
          });
          if (mdbTop.items.length > 0) {
            const ranked = mdbTop.items.slice(0, 10).map((item, idx) => ({
              ...item,
              rank: idx + 1,
              rankReason: `MDBList #${idx + 1}`
            }));
            return {
              items: ranked,
              totalCount: mdbTop.totalItems || ranked.length,
              rankingSource: 'MDBList',
              listSlug: mdbTop.listSlug,
              listUrl: mdbTop.sourceUrl,
              sourceUrl: mdbTop.sourceUrl,
              fetchedAt: new Date().toISOString()
            };
          }
      } catch (err) {
        console.warn(`[GenreHub] MDBList Top 10 failed for ${def.slug}:`, err);
      }

      const tmdbTop = await fetchTmdbGenreList({
        def,
        scope,
        mediaType,
        sortBy: 'popularity.desc',
        page: 1,
        minVoteCount: scope === 'anime' ? 15 : 40,
        extraMovieParams: { 'primary_release_date.gte': recentWindowStart, 'primary_release_date.lte': today },
        extraTvParams: { 'air_date.gte': recentWindowStart, 'air_date.lte': today }
      });
      const ranked = tmdbTop.slice(0, 10).map((item, idx) => ({
        ...item,
        rank: idx + 1,
        rankReason: `TMDB Trending #${idx + 1}`
      }));
      return {
        items: ranked,
        totalCount: tmdbTop.length,
        rankingSource: 'TMDB',
        fetchedAt: new Date().toISOString()
      };
    };

    // 2. TRENDING / TOP OF THE YEAR: Curated Top of the Year TMDB Discover PRIMARY -> MDBList -> TMDB Fallback
    const fetchPrimaryTrending = async (): Promise<{
      items: NormalizedMediaStub[];
      source: 'tmdb' | 'mdblist';
      listSlug?: string;
      sourceUrl?: string;
    }> => {
      if (hasCustomFolder && !useMdbSort) {
        try {
          const curatedYear = await customCollections.resolveGenreFromCollection(def.slug, 'top_year', mediaType, {
            page: 1,
            minRating: filters.minRating,
            minYear: filters.minYear,
            maxYear: filters.maxYear,
            sortByOverride: curatedSortOverride
          });
          if (curatedYear && curatedYear.items.length >= 4) {
            return {
              items: curatedYear.items.slice(0, 16),
              source: 'tmdb',
              sourceUrl: `https://api.themoviedb.org/3/discover/${mediaType === 'tv' ? 'tv' : 'movie'}?genre=${def.slug}&bucket=top_year`
            };
          }
        } catch (err) {
          console.warn(`[GenreHub] Curated top_year failed for ${def.slug}:`, err);
        }
      }

      try {
        const mdbRes = await fetchMdbListGenreBucket({
          def,
          scope,
          mediaType,
          bucket: 'trending',
          page: 1,
          pageSize: 16,
          filters,
          forceRefresh: opts?.forceRefresh
        });
        if (mdbRes.items.length > 0) {
          return {
            items: mdbRes.items,
            source: 'mdblist',
            listSlug: mdbRes.listSlug,
            sourceUrl: mdbRes.sourceUrl
          };
        }
      } catch (err) {
        console.warn(`[GenreHub] MDBList trending failed for ${def.slug}:`, err);
      }

      const tmdbTrending = await fetchTmdbGenreList({
        def,
        scope,
        mediaType,
        sortBy: 'popularity.desc',
        page: 1,
        minVoteCount: scope === 'anime' ? 15 : 40,
        extraMovieParams: { 'primary_release_date.gte': recentWindowStart, 'primary_release_date.lte': today },
        extraTvParams: { 'air_date.gte': recentWindowStart, 'air_date.lte': today }
      });
      tmdbTrending.sort((a, b) => {
        const dateA = a.releaseDate || (a.year ? `${a.year}-01-01` : '0000-01-01');
        const dateB = b.releaseDate || (b.year ? `${b.year}-01-01` : '0000-01-01');
        return dateB.localeCompare(dateA);
      });
      return {
        items: tmdbTrending,
        source: 'tmdb',
        sourceUrl: `https://api.themoviedb.org/3/discover/${mediaType === 'tv' ? 'tv' : 'movie'}?sort_by=release_date.desc&with_genres=${def.slug}`
      };
    };

    // 3. POPULAR: Curated TMDB Popular PRIMARY -> MDBList -> TMDB Fallback
    const fetchPrimaryPopular = async (): Promise<{
      items: NormalizedMediaStub[];
      source: 'tmdb' | 'mdblist';
      sourceUrl: string;
    }> => {
      if (hasCustomFolder && !useMdbSort) {
        try {
          const curatedPop = await customCollections.resolveGenreFromCollection(def.slug, 'popular', mediaType, {
            page: 1,
            minRating: filters.minRating,
            minYear: filters.minYear,
            maxYear: filters.maxYear,
            sortByOverride: curatedSortOverride
          });
          if (curatedPop && curatedPop.items.length > 0) {
            return {
              items: curatedPop.items.slice(0, 20),
              source: 'tmdb',
              sourceUrl: `https://api.themoviedb.org/3/discover/${mediaType === 'tv' ? 'tv' : 'movie'}?genre=${def.slug}&bucket=popular`
            };
          }
        } catch (err) {
          console.warn(`[GenreHub] Curated popular failed for ${def.slug}:`, err);
        }
      }

      try {
        const mdbPop = await fetchMdbListGenreBucket({
          def,
          scope,
          mediaType,
          bucket: 'popular',
          page: 1,
          pageSize: 20,
          filters,
          forceRefresh: opts?.forceRefresh
        });
        if (mdbPop.items.length > 0) {
          return {
            items: mdbPop.items,
            source: 'mdblist',
            sourceUrl: mdbPop.sourceUrl
          };
        }
      } catch (err) {
        console.warn(`[GenreHub] MDBList popular failed for ${def.slug}:`, err);
      }
      const tmdbPop = await fetchTmdbGenreList({
        def,
        scope,
        mediaType,
        sortBy: 'popularity.desc',
        page: 1,
        minVoteCount: scope === 'anime' ? 20 : 80,
        extraMovieParams: { 'primary_release_date.lte': today },
        extraTvParams: { 'first_air_date.lte': today }
      });
      return {
        items: tmdbPop,
        source: 'tmdb',
        sourceUrl: `https://api.themoviedb.org/3/discover/${mediaType === 'tv' ? 'tv' : 'movie'}?sort_by=popularity.desc&with_genres=${def.slug}`
      };
    };

    // 4. RECENT: Curated TMDB New Releases PRIMARY -> MDBList -> TMDB Fallback
    const fetchPrimaryRecent = async (): Promise<{
      items: NormalizedMediaStub[];
      source: 'tmdb' | 'mdblist';
      sourceUrl: string;
    }> => {
      if (hasCustomFolder && !useMdbSort) {
        try {
          const curatedRec = await customCollections.resolveGenreFromCollection(def.slug, 'recent', mediaType, {
            page: 1,
            minRating: filters.minRating,
            minYear: filters.minYear,
            maxYear: filters.maxYear
          });
          if (curatedRec && curatedRec.items.length > 0) {
            return {
              items: curatedRec.items.slice(0, 16),
              source: 'tmdb',
              sourceUrl: `https://api.themoviedb.org/3/discover/${mediaType === 'tv' ? 'tv' : 'movie'}?genre=${def.slug}&bucket=recent`
            };
          }
        } catch (err) {
          console.warn(`[GenreHub] Curated recent failed for ${def.slug}:`, err);
        }
      }

      try {
        const mdbRec = await fetchMdbListGenreBucket({
          def,
          scope,
          mediaType,
          bucket: 'recent',
          page: 1,
          pageSize: 16,
          filters: { ...filters, sort: 'release_date.desc' },
          forceRefresh: opts?.forceRefresh
        });
        if (mdbRec.items.length > 0) {
          return {
            items: mdbRec.items,
            source: 'mdblist',
            sourceUrl: mdbRec.sourceUrl
          };
        }
      } catch (err) {
        console.warn(`[GenreHub] MDBList recent failed for ${def.slug}:`, err);
      }
      const tmdbRec = await fetchTmdbGenreList({
        def,
        scope,
        mediaType,
        sortBy: 'release_date.desc',
        page: 1,
        minVoteCount: scope === 'anime' ? 5 : 15,
        extraMovieParams: { 'primary_release_date.lte': today },
        extraTvParams: { 'first_air_date.lte': today }
      });
      return {
        items: tmdbRec,
        source: 'tmdb',
        sourceUrl: `https://api.themoviedb.org/3/discover/${mediaType === 'tv' ? 'tv' : 'movie'}?sort_by=release_date.desc&with_genres=${def.slug}`
      };
    };

    const [
      top10Res,
      trendingRes,
      popularRes,
      recentRes,
      airingAnimeItems,
      collectionsPayloads
    ] = await Promise.all([
      fetchPrimaryTop10(),
      fetchPrimaryTrending(),
      fetchPrimaryPopular(),
      fetchPrimaryRecent(),
      scope === 'anime' || def.animeFocused
        ? fetchCurrentlyAiringAnimeForGenre(def, 1)
        : Promise.resolve([]),
      (async () => {
        const customExtras = hasCustomFolder ? customCollections.getGenreExtraSources(def.slug) : [];
        const customPayloads = await Promise.all(
          customExtras.map(async src => {
            const res = await customCollections.resolveGenreExtraSource(def.slug, src.id, 1);
            return {
              id: `custom-src:${src.id}`,
              title: src.title,
              subtitle: `Curated ${def.name} collection`,
              source: 'tmdb' as const,
              items: (res?.items || []).slice(0, 15)
            };
          })
        );
        const legacyPayloads = await Promise.all(
          (def.collections || []).map(async col => {
            const items = await fetchCollectionItems(def, col, scope, mediaType, 1);
            return {
              id: col.id,
              title: col.title,
              subtitle: col.subtitle,
              source: 'tmdb' as const,
              items: items.slice(0, 15)
            };
          })
        );
        return [...customPayloads, ...legacyPayloads];
      })()
    ]);

    const trendingItems = trendingRes.items;
    const popularItems = popularRes.items;
    const recentItems = recentRes.items;

    // Featured Hero Titles: Pick top high-backdrop titles from Top 10 + Trending + Popular (deduped)
    const featuredCandidates = [...top10Res.items, ...trendingItems, ...popularItems];
    const featured: NormalizedMediaStub[] = [];
    const featuredIds = new Set<string>();
    for (const item of featuredCandidates) {
      if (featuredIds.has(item.id)) continue;
      if (!item.backdropUrl) continue;
      featuredIds.add(item.id);
      featured.push(item);
      if (featured.length >= 5) break;
    }

    const scopeLabel = scope === 'anime' ? 'Anime' : mediaType === 'movie' ? 'Movies' : mediaType === 'tv' ? 'Series' : '';
    const qualifiedName =
      scope === 'anime' && !def.name.toLowerCase().includes('anime')
        ? `${def.name} Anime`
        : scopeLabel && scope !== 'anime'
        ? `${def.name} ${scopeLabel}`
        : def.name;

    const [
      filteredTop10,
      filteredTrending,
      filteredPopular,
      filteredRecent,
      filteredAiring
    ] = await Promise.all([
      contentRegionFilter.applyFilter(`genre:${def.slug}:top10`, top10Res.items, false),
      contentRegionFilter.applyFilter(`genre:${def.slug}:trending`, (trendingItems.length > 0 ? trendingItems : popularItems), false),
      contentRegionFilter.applyFilter(`genre:${def.slug}:popular`, popularItems, false),
      contentRegionFilter.applyFilter(`genre:${def.slug}:recent`, recentItems, false),
      contentRegionFilter.applyFilter(`genre:${def.slug}:airing`, airingAnimeItems, false)
    ]);

    const payload: GenrePagePayload = {
      genre: {
        id: def.id,
        slug: def.slug,
        name: def.name,
        classification: def.classification,
        classificationLabel: def.classificationLabel,
        description: scope === 'anime' && def.animeDescription ? def.animeDescription : def.description,
        accentHex: def.accentHex,
        animeFocused: Boolean(def.animeFocused),
        supportsGeneralScope: !def.animeFocused,
        supportsAnimeScope: Boolean(def.animeFocused || def.inAnimeDirectory || def.mdblistAnimeSlug)
      },
      scope,
      mediaType,
      activeFilters: filters,
      featured,
      top10: {
        title: `Live Top 10 ${qualifiedName}`,
        subtitle:
          top10Res.rankingSource === 'MDBList'
            ? `Live trending leaderboard via MDBList`
            : `Top rated & trending leaderboard via TMDB`,
        rankingSource: top10Res.rankingSource,
        listSlug: top10Res.listSlug,
        listUrl: top10Res.listUrl,
        sourceUrl: top10Res.sourceUrl,
        fetchedAt: top10Res.fetchedAt,
        totalRankedItems: top10Res.totalCount,
        items: filteredTop10.items.slice(0, 10).map((item, idx) => ({
          ...item,
          rank: idx + 1,
          rankReason: `Top #${idx + 1}`
        }))
      },
      trending: {
        title: hasCustomFolder ? `Top of the Year ${qualifiedName}` : `Trending ${qualifiedName}`,
        subtitle:
          trendingRes.source === 'mdblist'
            ? 'MDBList curated trending list'
            : 'Standout releases and trending titles of the year via TMDB',
        source: trendingRes.source,
        sourceUrl: trendingRes.sourceUrl,
        listSlug: trendingRes.listSlug,
        items: filteredTrending.items.slice(0, 16)
      },
      popular: {
        title: `Popular ${qualifiedName}`,
        subtitle:
          popularRes.source === 'mdblist'
            ? 'Curated MDBList community favorites'
            : 'Most-watched favorites discovered via TMDB',
        source: popularRes.source,
        sourceUrl: popularRes.sourceUrl,
        items: filteredPopular.items.slice(0, 16)
      },
      recent: {
        title: `Recently Released ${qualifiedName}`,
        subtitle:
          recentRes.source === 'mdblist'
            ? 'Latest verified digital & broadcast releases via MDBList'
            : 'Newest premieres and latest arrivals via TMDB',
        source: recentRes.source,
        sourceUrl: recentRes.sourceUrl,
        items: filteredRecent.items.slice(0, 16)
      },
      ...(scope === 'anime' || def.animeFocused
        ? {
            airingAnime: {
              title: `Currently Airing ${def.name} Anime`,
              subtitle: 'Ongoing seasonal broadcasts and active simulcasts',
              source: 'tmdb' as const,
              sourceUrl: `https://api.themoviedb.org/3/discover/tv?with_genres=16&air_date.lte=${today}`,
              items: filteredAiring.items.slice(0, 16)
            }
          }
        : {}),
      collections: collectionsPayloads.filter(c => c.items.length > 0),
      catalog: {
        page: 1,
        hasMore: filteredPopular.items.length >= 10,
        sort: filters.sort || (popularRes.source === 'tmdb' ? 'popularity.desc' : 'mdblist_rank'),
        source: popularRes.source,
        sourceUrl: popularRes.sourceUrl,
        items: filteredPopular.items
      }
    };

    pageCache.set(cacheKey, { data: payload, expiry: Date.now() + PAGE_CACHE_TTL_MS });
    return payload;
  }

  /**
   * Contextual paginated catalog & "See All" endpoint.
   * Preserves: Genre ID, Genre Name, Classification, Scope, Content Type,
   * Ranking Source (TMDB primary, MDBList last resort for Top 10 / Anime), Sorting Order, and Active Collection/Filters.
   */
  async getGenreSectionCatalog(
    slugOrName: string,
    opts: {
      section?: GenreSectionId;
      scope?: GenreScope;
      mediaType?: 'all' | 'movie' | 'tv';
      sort?: GenreSortOption;
      collectionId?: string;
      page?: number;
      pageSize?: number;
      filters?: GenreFilterOptions;
    }
  ): Promise<GenreSeeAllPayload | null> {
    const def = getGenreDefinition(slugOrName);
    if (!def) return null;

    const section: GenreSectionId = opts.section || 'catalog';
    const scope: GenreScope = opts.scope === 'anime' || def.animeFocused ? 'anime' : 'general';
    const mediaType: 'all' | 'movie' | 'tv' = opts.mediaType || (scope === 'anime' ? 'tv' : 'all');
    const page = Math.max(1, opts.page || 1);
    const pageSize = Math.min(40, Math.max(10, opts.pageSize || 20));
    const filters: GenreFilterOptions = { ...(opts.filters || {}), sort: opts.sort || opts.filters?.sort };

    const qualifiedName =
      scope === 'anime' && !def.name.toLowerCase().includes('anime')
        ? `${def.name} Anime`
        : def.name;

    // 1. Curated Sub-Collection Mode
    if (section === 'collection' && opts.collectionId) {
      if (opts.collectionId.startsWith('custom-src:')) {
        const sourceId = opts.collectionId.slice('custom-src:'.length);
        const customRes = await customCollections.resolveGenreExtraSource(def.slug, sourceId, page);
        if (customRes) {
          const filtered = await contentRegionFilter.applyFilter(
            `genre:${def.slug}:custom:${sourceId}:p${page}`,
            customRes.items,
            false
          );
          return {
            genre: {
              id: def.id,
              slug: def.slug,
              name: def.name,
              classification: def.classification,
              classificationLabel: def.classificationLabel,
              description: scope === 'anime' && def.animeDescription ? def.animeDescription : def.description,
              accentHex: def.accentHex
            },
            section: 'collection',
            sectionTitle: customRes.source.title,
            sectionSubtitle: `Curated ${def.name} collection`,
            scope,
            mediaType,
            rankingSource: 'tmdb',
            sort: (customRes.source.sortBy === 'vote_average.desc' ? 'vote_average.desc' : 'popularity.desc') as GenreSortOption,
            collectionId: opts.collectionId,
            page,
            pageSize: filtered.items.length || pageSize,
            totalItems: null,
            hasMore: customRes.items.length >= 14,
            items: filtered.items
          };
        }
      }

      const colSpec = (def.collections || []).find(c => c.id === opts.collectionId);
      if (colSpec) {
        const items = await fetchCollectionItems(def, colSpec, scope, mediaType, page);
        return {
          genre: {
            id: def.id,
            slug: def.slug,
            name: def.name,
            classification: def.classification,
            classificationLabel: def.classificationLabel,
            description: scope === 'anime' && def.animeDescription ? def.animeDescription : def.description,
            accentHex: def.accentHex
          },
          section: 'collection',
          sectionTitle: colSpec.title,
          sectionSubtitle: colSpec.subtitle,
          scope,
          mediaType,
          rankingSource: 'tmdb',
          sort: (colSpec.sortBy as GenreSortOption) || 'vote_average.desc',
          collectionId: colSpec.id,
          page,
          pageSize: items.length || pageSize,
          totalItems: null,
          hasMore: items.length >= 12,
          items
        };
      }
    }

    // 2. Currently Airing Anime Mode
    if (section === 'airing') {
      const items = await fetchCurrentlyAiringAnimeForGenre(def, page);
      return {
        genre: {
          id: def.id,
          slug: def.slug,
          name: def.name,
          classification: def.classification,
          classificationLabel: def.classificationLabel,
          description: scope === 'anime' && def.animeDescription ? def.animeDescription : def.description,
          accentHex: def.accentHex
        },
        section: 'airing',
        sectionTitle: `Currently Airing ${def.name} Anime`,
        sectionSubtitle: 'Active seasonal broadcasts and ongoing series',
        scope: 'anime',
        mediaType: 'tv',
        rankingSource: 'tmdb',
        sort: 'popularity.desc',
        page,
        pageSize: items.length || pageSize,
        totalItems: null,
        hasMore: items.length >= 12,
        items
      };
    }

    // 3. Curated Manual TMDB Collection Resolution (primary for the Genres folders when not explicitly requesting MDBList Rank/Score or Sub-Genre)
    const bucket: 'top10' | 'trending' | 'popular' | 'recent' | 'catalog' =
      section === 'top10' || section === 'trending' || section === 'popular' || section === 'recent'
        ? section
        : 'catalog';

    const hasCustomFolder =
      !filters.subGenre &&
      Boolean(customCollections.getGenreCollectionFolder(def.slug)) &&
      (scope === 'general' || def.slug === 'anime');
    const explicitMdbSort = opts.sort === 'mdblist_rank' || opts.sort === 'mdblist_score';
    const effectiveSort: GenreSortOption =
      opts.sort ||
      (bucket === 'recent'
        ? 'release_date.desc'
        : hasCustomFolder
        ? 'popularity.desc'
        : 'mdblist_rank');

    const sectionTitleMap: Record<GenreSectionId, string> = {
      top10: `Live Top 10 ${qualifiedName}`,
      trending: hasCustomFolder ? `Top of the Year ${qualifiedName}` : `Trending ${qualifiedName}`,
      popular: `Popular ${qualifiedName}`,
      recent: `Recently Released ${qualifiedName}`,
      airing: `Currently Airing ${def.name} Anime`,
      collection: `${qualifiedName} Collection`,
      catalog: `Complete ${qualifiedName} Catalog`
    };

    if (hasCustomFolder && !explicitMdbSort) {
      const curatedBucket: 'recent' | 'popular' | 'top' | 'top_year' =
        section === 'recent'
          ? 'recent'
          : section === 'trending'
          ? 'top_year'
          : section === 'top10' || effectiveSort === 'vote_average.desc'
          ? 'top'
          : effectiveSort === 'release_date.desc'
          ? 'recent'
          : 'popular';

      try {
        const curatedRes = await customCollections.resolveGenreFromCollection(def.slug, curatedBucket, mediaType, {
          page,
          minRating: filters.minRating,
          minYear: filters.minYear,
          maxYear: filters.maxYear,
          sortByOverride: opts.sort
        });
        if (curatedRes && curatedRes.items.length > 0) {
          const filteredCatalog = await contentRegionFilter.applyFilter(
            `genre:${def.slug}:${section}:curated:p${page}`,
            curatedRes.items,
            false
          );
          const offset = (page - 1) * pageSize;
          const finalItems =
            section === 'top10'
              ? filteredCatalog.items.map((item, idx) => ({
                  ...item,
                  rank: offset + idx + 1,
                  rankReason: `Top #${offset + idx + 1}`
                }))
              : filteredCatalog.items;

          return {
            genre: {
              id: def.id,
              slug: def.slug,
              name: def.name,
              classification: def.classification,
              classificationLabel: def.classificationLabel,
              description: def.description,
              accentHex: def.accentHex
            },
            section,
            sectionTitle: sectionTitleMap[section],
            sectionSubtitle: `TMDB curated discovery · ${curatedRes.sourceTitle}`,
            scope,
            mediaType,
            rankingSource: 'tmdb',
            sort: effectiveSort,
            page,
            pageSize: finalItems.length || pageSize,
            totalItems: null,
            hasMore: curatedRes.items.length >= 14,
            items: finalItems
          };
        }
      } catch (err) {
        console.warn(`[GenreHub] Curated section ${section} failed for ${def.slug}:`, err);
      }
    }

    // 4. MDBList Filtered Lists (for rankings, anime, MDBList sort/score, or fallback)
    try {
      const mdbRes = await fetchMdbListGenreBucket({
        def,
        scope,
        mediaType,
        bucket,
        page,
        pageSize,
        filters: { ...filters, sort: effectiveSort }
      });

      if (mdbRes.items.length > 0) {
        const filteredCatalog = await contentRegionFilter.applyFilter(
          `genre:${def.slug}:${section}:p${page}`,
          mdbRes.items,
          false
        );
        const offset = (page - 1) * pageSize;
        const finalItems =
          section === 'top10'
            ? filteredCatalog.items.map((item, idx) => ({
                ...item,
                rank: offset + idx + 1,
                rankReason: `MDBList #${offset + idx + 1}`
              }))
            : filteredCatalog.items;

        return {
          genre: {
            id: def.id,
            slug: def.slug,
            name: def.name,
            classification: def.classification,
            classificationLabel: def.classificationLabel,
            description: scope === 'anime' && def.animeDescription ? def.animeDescription : def.description,
            accentHex: def.accentHex
          },
          section,
          sectionTitle: sectionTitleMap[section],
          sectionSubtitle: 'Curated MDBList catalog with live genre, rating & year filters',
          scope,
          mediaType,
          rankingSource: 'mdblist',
          listSlug: mdbRes.listSlug,
          listUrl: mdbRes.sourceUrl,
          sort: effectiveSort,
          page,
          pageSize: finalItems.length || pageSize,
          totalItems: mdbRes.totalItems,
          hasMore: mdbRes.hasMore,
          items: finalItems
        };
      }
    } catch (err) {
      console.warn(`[GenreHub] MDBList section ${section} failed for ${def.slug}, falling back to TMDB:`, err);
    }

    // 4. Fallback ONLY if MDBList returned 0 items (e.g., hyper-specific filter combo)
    const today = new Date().toISOString().split('T')[0];
    const recentWindowStart = new Date(Date.now() - 540 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    const extraMovieParams: Record<string, string | number> = { 'primary_release_date.lte': today };
    const extraTvParams: Record<string, string | number> = { 'first_air_date.lte': today };

    if (section === 'trending') {
      extraMovieParams['primary_release_date.gte'] = recentWindowStart;
      extraTvParams['air_date.gte'] = recentWindowStart;
    }
    if (filters.minYear) {
      extraMovieParams['primary_release_date.gte'] = `${filters.minYear}-01-01`;
      extraTvParams['first_air_date.gte'] = `${filters.minYear}-01-01`;
    }
    if (filters.maxYear) {
      extraMovieParams['primary_release_date.lte'] = `${filters.maxYear}-12-31`;
      extraTvParams['first_air_date.lte'] = `${filters.maxYear}-12-31`;
    }
    if (filters.minRating) {
      extraMovieParams['vote_average.gte'] = filters.minRating;
      extraTvParams['vote_average.gte'] = filters.minRating;
    }

    const tmdbSort: GenreSortOption =
      effectiveSort === 'mdblist_rank' || effectiveSort === 'mdblist_score' ? 'popularity.desc' : effectiveSort;

    const items = await fetchTmdbGenreList({
      def,
      scope,
      mediaType,
      sortBy: tmdbSort,
      page,
      minVoteCount:
        section === 'recent' || tmdbSort === 'release_date.desc'
          ? scope === 'anime' ? 5 : 15
          : tmdbSort === 'vote_average.desc'
          ? scope === 'anime' ? 35 : 150
          : scope === 'anime' ? 15 : 50,
      extraMovieParams,
      extraTvParams
    });

    const filteredCatalog = await contentRegionFilter.applyFilter(`genre:${def.slug}:${section}:p${page}`, items, false);
    return {
      genre: {
        id: def.id,
        slug: def.slug,
        name: def.name,
        classification: def.classification,
        classificationLabel: def.classificationLabel,
        description: scope === 'anime' && def.animeDescription ? def.animeDescription : def.description,
        accentHex: def.accentHex
      },
      section,
      sectionTitle: sectionTitleMap[section],
      sectionSubtitle: 'TMDB fallback discovery catalog',
      scope,
      mediaType,
      rankingSource: 'tmdb',
      sort: tmdbSort,
      page,
      pageSize: filteredCatalog.items.length || pageSize,
      totalItems: null,
      hasMore: filteredCatalog.items.length >= 12,
      items: filteredCatalog.items
    };
  }

  clearCache() {
    pageCache.clear();
  }
}

export const genreHub = new GenreHubService();
