import { db } from './db.js';
import { NormalizedMediaStub, MdbListRejectedCandidate, MdbListScoreBreakdown } from './types.js';
import { BRANDS_REGISTRY, BrandDefinition, resolveBrandDefinition } from './brands-registry.js';
import { titleContainsSeason } from './airing-engine.js';
import { animeCatalog, ANIME_GENRE_ROWS, AnimeRowKey } from './anime-catalog.js';
import { mdblist } from './mdblist.js';
import { mdblistAutoSelect } from './mdblist-auto-select.js';
import { tmdb } from './tmdb.js';

import { cinemetaCatalog } from './cinemeta-catalog.js';
import { contentRegionFilter } from './content-region-filter.js';
import { customCollections } from './custom-collections.js';

export type BrandRowMediaType = 'movie' | 'tv';
export type BrandRowKind = 'popular' | 'top' | 'recent';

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

export interface BrandRowSpec {
  id: string;
  mediaType: BrandRowMediaType;
  rowType: BrandRowKind;
  title: string;
}

export const FIXED_BRAND_ROWS: BrandRowSpec[] = [
  { id: 'popular-movie', mediaType: 'movie', rowType: 'popular', title: 'Popular Movies' },
  { id: 'top-movie', mediaType: 'movie', rowType: 'top', title: 'Top Rated Movies' },
  { id: 'recent-movie', mediaType: 'movie', rowType: 'recent', title: 'Most Recent Movies' },
  { id: 'popular-tv', mediaType: 'tv', rowType: 'popular', title: 'Popular Series' },
  { id: 'top-tv', mediaType: 'tv', rowType: 'top', title: 'Top Rated Series' },
  { id: 'recent-tv', mediaType: 'tv', rowType: 'recent', title: 'Most Recent Series' }
];

export interface BrandSpecialtyRowSpec {
  id: string;
  mediaType: BrandRowMediaType;
  title: string;
  subtitle?: string;
  badge?: string;
  params: Record<string, string | number>;
  fallbackParams?: Record<string, string | number>;
  minVotes?: number;
  excludeUnreleased?: boolean;
}

export const BRAND_SPECIALTY_ROWS: Record<string, BrandSpecialtyRowSpec[]> = {
  jiohotstar: [
    {
      id: 'jhs-hbo-paramount',
      mediaType: 'tv',
      title: 'HBO, Paramount+ & Peacock Hits',
      subtitle: 'House of the Dragon, Tulsa King, MobLand, The Pitt & Yellowstone',
      badge: 'International',
      params: {
        with_watch_providers: '2336|122',
        watch_region: 'IN',
        with_networks: '49|3186|4330|3353|2076|67',
        'first_air_date.gte': '2018-01-01',
        without_genres: '16,99,10763,10764,10766,10767,10762',
        sort_by: 'popularity.desc'
      },
      fallbackParams: {
        with_watch_providers: '2336|122',
        watch_region: 'IN',
        with_original_language: 'en',
        'first_air_date.gte': '2018-01-01',
        without_genres: '16,99,10763,10764,10766,10767,10762',
        sort_by: 'popularity.desc'
      },
      minVotes: 10
    },
    {
      id: 'jhs-western-dutton',
      mediaType: 'tv',
      title: 'Yellowstone, Dutton Ranch & Westerns',
      subtitle: 'Yellowstone, Dutton Ranch, 1923, 1883 & modern frontier dramas',
      badge: 'Featured',
      params: {
        with_watch_providers: '2336|122',
        watch_region: 'IN',
        with_genres: '37',
        without_genres: '16,99,10763,10764,10766,10767,10762',
        sort_by: 'popularity.desc'
      },
      minVotes: 1,
      excludeUnreleased: false
    },
    {
      id: 'jhs-specials',
      mediaType: 'tv',
      title: 'Hotstar Specials & Indian Originals',
      subtitle: 'Asur, Special Ops, Aarya, Kerala Crime Files & Maharani',
      badge: 'Originals',
      params: {
        with_watch_providers: '2336|122',
        watch_region: 'IN',
        with_original_language: 'hi|ta|te|ml|bn|mr|kn',
        'first_air_date.gte': '2019-01-01',
        without_genres: '16,99,10763,10764,10766,10767,10762',
        sort_by: 'popularity.desc'
      },
      minVotes: 5
    },
    {
      id: 'jhs-hindi',
      mediaType: 'movie',
      title: 'Hindi Blockbusters',
      subtitle: 'Bollywood hits & Hindi originals on JioHotstar',
      badge: 'Hindi',
      params: {
        with_watch_providers: '2336|122',
        watch_region: 'IN',
        with_original_language: 'hi',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 15
    },
    {
      id: 'jhs-tamil',
      mediaType: 'movie',
      title: 'Tamil Cinema',
      subtitle: 'Kollywood action thrillers & dramas on JioHotstar',
      badge: 'Tamil',
      params: {
        with_watch_providers: '2336|122',
        watch_region: 'IN',
        with_original_language: 'ta',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 5
    },
    {
      id: 'jhs-telugu',
      mediaType: 'movie',
      title: 'Telugu Cinema',
      subtitle: 'Tollywood spectacles & entertainers on JioHotstar',
      badge: 'Telugu',
      params: {
        with_watch_providers: '2336|122',
        watch_region: 'IN',
        with_original_language: 'te',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 5
    },
    {
      id: 'jhs-malayalam',
      mediaType: 'movie',
      title: 'Malayalam Cinema',
      subtitle: 'Acclaimed Mollywood thrillers & stories on JioHotstar',
      badge: 'Malayalam',
      params: {
        with_watch_providers: '2336|122',
        watch_region: 'IN',
        with_original_language: 'ml',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 3
    },
    {
      id: 'jhs-regional',
      mediaType: 'movie',
      title: 'Kannada, Bengali & Marathi',
      subtitle: 'Regional Indian cinema across Kannada, Bengali & Marathi',
      badge: 'Regional',
      params: {
        with_watch_providers: '2336|122',
        watch_region: 'IN',
        with_original_language: 'kn|bn|mr',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 2
    },
    {
      id: 'jhs-marvel-disney',
      mediaType: 'movie',
      title: 'Marvel, Disney & Star Wars',
      subtitle: 'MCU, Pixar, Walt Disney Studios & Lucasfilm in India',
      badge: 'Studios',
      params: {
        with_watch_providers: '2336|122',
        watch_region: 'IN',
        with_companies: '420|2|3|1',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 50
    },
    {
      id: 'jhs-anime',
      mediaType: 'tv',
      title: 'Anime on JioHotstar',
      subtitle: 'Jujutsu Kaisen, Spy x Family, JoJo & Haikyu!!',
      badge: 'Anime',
      params: {
        with_watch_providers: '2336|122',
        watch_region: 'IN',
        with_genres: '16',
        with_original_language: 'ja',
        without_genres: '10762,10764,10767,99',
        sort_by: 'popularity.desc'
      },
      minVotes: 20
    }
  ],

  netflix: [
    {
      id: 'nfx-anime-series',
      mediaType: 'tv',
      title: 'Anime Series on Netflix',
      subtitle: 'One Piece, Hunter x Hunter, JoJo, Fullmetal Alchemist & originals',
      badge: 'Anime',
      params: {
        with_watch_providers: '8',
        watch_region: 'US',
        with_genres: '16',
        with_original_language: 'ja',
        without_genres: '10762,10764,10767,99',
        sort_by: 'popularity.desc'
      },
      minVotes: 50
    },
    {
      id: 'nfx-anime-movies',
      mediaType: 'movie',
      title: 'Anime Films on Netflix',
      subtitle: 'Suzume, Jujutsu Kaisen 0, Demon Slayer & Studio Ghibli',
      badge: 'Anime',
      params: {
        with_watch_providers: '8',
        watch_region: 'US',
        with_genres: '16',
        with_original_language: 'ja',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 30
    },
    {
      id: 'nfx-kdrama',
      mediaType: 'tv',
      title: 'K-Dramas on Netflix',
      subtitle: 'Squid Game, Queen of Tears, Bloodhounds & Korean originals',
      badge: 'K-Drama',
      params: {
        with_watch_providers: '8',
        watch_region: 'US',
        with_original_language: 'ko',
        without_genres: '16,10764,10767,10763,10766,99',
        sort_by: 'popularity.desc'
      },
      minVotes: 25
    },
    {
      id: 'nfx-indian',
      mediaType: 'movie',
      title: 'Indian Cinema on Netflix',
      subtitle: 'Hindi, Tamil, Telugu & Malayalam hits streaming on Netflix',
      badge: 'Indian',
      params: {
        with_watch_providers: '8',
        watch_region: 'IN',
        with_original_language: 'hi|ta|te|ml',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 25
    },
    {
      id: 'nfx-scifi-thriller',
      mediaType: 'tv',
      title: 'Sci-Fi & Thriller Originals',
      subtitle: 'Stranger Things, Dark, Black Mirror & mind-bending series',
      badge: 'Originals',
      params: {
        with_networks: '213',
        with_genres: '10765|9648',
        without_genres: '16,99,10764,10767',
        sort_by: 'popularity.desc'
      },
      minVotes: 80
    }
  ],

  'prime-video': [
    {
      id: 'amp-anime',
      mediaType: 'tv',
      title: 'Anime on Prime Video',
      subtitle: 'Jujutsu Kaisen, Hunter x Hunter, JoJo & classic shounen',
      badge: 'Anime',
      params: {
        with_watch_providers: '9|119',
        watch_region: 'US',
        with_genres: '16',
        with_original_language: 'ja',
        without_genres: '10762,10764,10767,99',
        sort_by: 'popularity.desc'
      },
      minVotes: 40
    },
    {
      id: 'amp-indian-series',
      mediaType: 'tv',
      title: 'Indian Originals (Hindi, Tamil & Telugu)',
      subtitle: 'Panchayat, Mirzapur, The Family Man & Paatal Lok',
      badge: 'Indian',
      params: {
        with_watch_providers: '119',
        watch_region: 'IN',
        with_original_language: 'hi|ta|te|ml',
        'first_air_date.gte': '2016-01-01',
        without_genres: '16,99,10763,10764,10766,10767,10762',
        sort_by: 'popularity.desc'
      },
      minVotes: 10
    },
    {
      id: 'amp-indian-movies',
      mediaType: 'movie',
      title: 'Indian Blockbusters on Prime',
      subtitle: 'Multi-language Bollywood, Tollywood & Kollywood hits',
      badge: 'Indian',
      params: {
        with_watch_providers: '119',
        watch_region: 'IN',
        with_original_language: 'hi|ta|te|ml|kn',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 20
    },
    {
      id: 'amp-action-scifi',
      mediaType: 'tv',
      title: 'Action & Sci-Fi Originals',
      subtitle: 'The Boys, Fallout, Reacher & Invincible',
      badge: 'Originals',
      params: {
        with_networks: '1024',
        with_genres: '10759|10765',
        without_genres: '99,10764,10767',
        sort_by: 'popularity.desc'
      },
      minVotes: 60
    }
  ],

  'disney-plus': [
    {
      id: 'dnp-marvel',
      mediaType: 'movie',
      title: 'Marvel Cinematic Universe',
      subtitle: 'Avengers, Spider-Man, Guardians & Marvel Studios',
      badge: 'Marvel',
      params: {
        with_watch_providers: '337',
        watch_region: 'US',
        with_companies: '420',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 100
    },
    {
      id: 'dnp-star-wars',
      mediaType: 'tv',
      title: 'Star Wars Galaxy',
      subtitle: 'The Mandalorian, Andor, Ahsoka & Clone Wars',
      badge: 'Star Wars',
      params: {
        with_watch_providers: '337',
        watch_region: 'US',
        with_companies: '1',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 20
    },
    {
      id: 'dnp-pixar',
      mediaType: 'movie',
      title: 'Pixar Animation Studios',
      subtitle: 'Inside Out, Toy Story, Coco & Soul',
      badge: 'Pixar',
      params: {
        with_watch_providers: '337',
        watch_region: 'US',
        with_companies: '3',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 100
    },
    {
      id: 'dnp-anime',
      mediaType: 'tv',
      title: 'Anime on Disney+',
      subtitle: 'Bleach: TYBW, Tokyo Revengers, Tengoku Daimakyo & Star Wars: Visions',
      badge: 'Anime',
      params: {
        with_watch_providers: '337',
        watch_region: 'US',
        with_genres: '16',
        with_original_language: 'ja',
        without_genres: '10762,99',
        sort_by: 'popularity.desc'
      },
      minVotes: 10
    }
  ],

  max: [
    {
      id: 'max-hbo',
      mediaType: 'tv',
      title: 'HBO Prestige Originals',
      subtitle: 'House of the Dragon, The Last of Us, Succession & The Wire',
      badge: 'HBO',
      params: {
        with_networks: '49',
        without_genres: '99,10763,10764,10767',
        sort_by: 'popularity.desc'
      },
      minVotes: 100
    },
    {
      id: 'max-dc',
      mediaType: 'movie',
      title: 'DC Universe',
      subtitle: 'The Batman, The Dark Knight, Dune & Warner Bros epics',
      badge: 'DC',
      params: {
        with_watch_providers: '1899|384',
        watch_region: 'US',
        with_companies: '9993|128064|429',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 100
    },
    {
      id: 'max-animation',
      mediaType: 'tv',
      title: 'Adult Swim & Animation',
      subtitle: 'Rick and Morty, Smiling Friends, Primal & animated hits',
      badge: 'Animation',
      params: {
        with_watch_providers: '1899|384',
        watch_region: 'US',
        with_genres: '16',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 50
    }
  ],

  'apple-tv': [
    {
      id: 'atp-scifi',
      mediaType: 'tv',
      title: 'Sci-Fi & Mystery Originals',
      subtitle: 'Severance, Silo, Foundation & Dark Matter',
      badge: 'Sci-Fi',
      params: {
        with_networks: '2552',
        with_genres: '10765|9648',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 30
    },
    {
      id: 'atp-drama',
      mediaType: 'tv',
      title: 'Award-Winning Dramas',
      subtitle: 'Slow Horses, Ted Lasso, Pachinko & The Morning Show',
      badge: 'Drama',
      params: {
        with_networks: '2552',
        with_genres: '18',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 30
    }
  ],

  'paramount-plus': [
    {
      id: 'pmp-yellowstone',
      mediaType: 'tv',
      title: 'Yellowstone, Dutton Ranch & Westerns',
      subtitle: 'Yellowstone, Dutton Ranch, 1923, 1883 & Taylor Sheridan dramas',
      badge: 'Featured',
      params: {
        with_watch_providers: '531|1853|2303',
        watch_region: 'US',
        with_genres: '37',
        without_genres: '16,99',
        sort_by: 'popularity.desc'
      },
      minVotes: 1,
      excludeUnreleased: false
    },
    {
      id: 'pmp-scifi',
      mediaType: 'tv',
      title: 'Star Trek & Sci-Fi',
      subtitle: 'Strange New Worlds, Picard, Halo & Paramount Sci-Fi',
      badge: 'Sci-Fi',
      params: {
        with_networks: '4330',
        with_genres: '10765',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 20
    }
  ],

  sonyliv: [
    {
      id: 'sliv-hindi',
      mediaType: 'tv',
      title: 'Hindi Originals & Thrillers',
      subtitle: 'Scam 1992, Gullak, Rocket Boys & Maharani',
      badge: 'Hindi',
      params: {
        with_watch_providers: '237',
        watch_region: 'IN',
        with_original_language: 'hi',
        without_genres: '99,10763,10764,10766,10767',
        sort_by: 'popularity.desc'
      },
      minVotes: 3
    },
    {
      id: 'sliv-south',
      mediaType: 'movie',
      title: 'Tamil, Telugu & Malayalam Cinema',
      subtitle: 'South Indian thrillers & dramas on Sony LIV',
      badge: 'South Indian',
      params: {
        with_watch_providers: '237',
        watch_region: 'IN',
        with_original_language: 'ta|te|ml',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 3
    }
  ],

  zee5: [
    {
      id: 'zee5-hindi',
      mediaType: 'movie',
      title: 'Hindi Movies on ZEE5',
      subtitle: 'Bollywood hits & ZEE5 Original films',
      badge: 'Hindi',
      params: {
        with_watch_providers: '232',
        watch_region: 'IN',
        with_original_language: 'hi',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 10
    },
    {
      id: 'zee5-south',
      mediaType: 'movie',
      title: 'Tamil, Telugu & Malayalam',
      subtitle: 'South Indian blockbusters on ZEE5',
      badge: 'South Indian',
      params: {
        with_watch_providers: '232',
        watch_region: 'IN',
        with_original_language: 'ta|te|ml',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 5
    },
    {
      id: 'zee5-regional',
      mediaType: 'movie',
      title: 'Marathi, Bengali & Kannada',
      subtitle: 'Regional cinema across Maharashtra, Bengal & Karnataka',
      badge: 'Regional',
      params: {
        with_watch_providers: '232',
        watch_region: 'IN',
        with_original_language: 'mr|bn|kn',
        without_genres: '99',
        sort_by: 'popularity.desc'
      },
      minVotes: 2
    }
  ],

  vik: [
    {
      id: 'vik-kdrama',
      mediaType: 'tv',
      title: 'Korean Dramas on Viki',
      subtitle: 'Top romance, sageuk & melodrama K-Dramas',
      badge: 'Korean',
      params: {
        with_original_language: 'ko',
        with_genres: '18',
        without_genres: '16,99,10764,10767',
        sort_by: 'popularity.desc'
      },
      minVotes: 30
    },
    {
      id: 'vik-cdrama',
      mediaType: 'tv',
      title: 'Chinese Dramas & Xianxia',
      subtitle: 'Historical epics, wuxia & modern romance',
      badge: 'Chinese',
      params: {
        with_original_language: 'zh',
        with_genres: '18',
        without_genres: '16,99,10764,10767',
        sort_by: 'popularity.desc'
      },
      minVotes: 15
    },
    {
      id: 'vik-jdrama',
      mediaType: 'tv',
      title: 'Japanese Live-Action Dramas',
      subtitle: 'Acclaimed J-Dramas & slice-of-life stories',
      badge: 'Japanese',
      params: {
        with_original_language: 'ja',
        with_genres: '18',
        without_genres: '16,99,10764,10767',
        sort_by: 'popularity.desc'
      },
      minVotes: 15
    }
  ]
};

export interface BrandMetaPayload {
  id: string;
  name: string;
  shortName: string;
  category: 'studio' | 'network' | 'ott' | 'anime-studio' | 'kdrama-studio';
  tagline: string;
  accentColor: string;
  gradient: string;
  backdropUrl: string;
  addonProviderCode?: string;
  catalogMode: 'tmdb' | 'addon' | 'mdblist';
  isAnimeOnly?: boolean;
  defaultMediaType: 'movie' | 'tv' | 'both';
  useCollectionRows?: boolean;
  specialtyRows?: Array<{
    id: string;
    mediaType: BrandRowMediaType;
    title: string;
    subtitle?: string;
    badge?: string;
  }>;
}

export interface BrandRowPayload {
  brandId: string;
  mediaType: BrandRowMediaType;
  rowType: BrandRowKind;
  title: string;
  items: NormalizedMediaStub[];
  fetchedAt: string | null;
  status: 'ok' | 'unconfigured' | 'error';
  source: 'tmdb' | 'tvdb' | 'addon' | 'mdblist' | 'scplus' | 'kitsu' | 'tvmaze' | 'trakt' | 'imdb' | 'unconfigured';
  sourceUrl: string;
  cached: boolean;
  stale?: boolean;
  hasMore?: boolean;
  listId?: number;
  listName?: string;
  selectionMode?: 'auto' | 'manual';
  score?: number;
  reason?: string;
  listUpdatedAt?: string;
  listItemsCount?: number;
  httpStatus?: number;
  remainingRequests?: number | null;
  error?: string;
}

export interface BrandDiscoveryRow {
  key: string;
  title: string;
  subtitle: string;
  mediaType: BrandRowMediaType;
  rowType: BrandRowKind;
  items: NormalizedMediaStub[];
  fetchedAt: string | null;
  status: 'ok' | 'unconfigured' | 'error';
  source: 'tmdb' | 'tvdb' | 'addon' | 'mdblist' | 'scplus' | 'kitsu' | 'tvmaze' | 'trakt' | 'imdb' | 'unconfigured';
  sourceUrl: string;
  totalAvailable: number;
  listId?: number;
  listName?: string;
  selectionMode?: 'auto' | 'manual';
  score?: number;
  reason?: string;
  stale?: boolean;
  error?: string;
}

export interface BrandDiscoveryPayload {
  brand: BrandMetaPayload & { description: string; badgeColor: string };
  rows: BrandDiscoveryRow[];
  lastUpdated: string | null;
}

export interface CatalogProofEntry {
  kind: 'tmdb' | 'mdblist' | 'addon' | 'anime';
  brandId: string;
  brandName: string;
  mediaType: BrandRowMediaType;
  rowType: BrandRowKind | 'airing' | 'genre';
  rowTitle: string;
  source?: string;
  listId?: number | string | null;
  listName?: string | null;
  selectionMode?: 'auto' | 'manual';
  score?: number;
  scoreBreakdown?: MdbListScoreBreakdown;
  selectionReason?: string;
  rejectedCandidates?: MdbListRejectedCandidate[];
  url: string;
  httpStatus: number | null;
  itemCount: number;
  first5Titles: string[];
  imdbCoverage: string;
  metadataStatus: 'PASS' | 'FAIL';
  remainingRequests: number | null;
  cached: boolean;
  stale: boolean;
  status: 'PASS' | 'FAIL';
  error?: string;
}

const BRAND_DISCOVERY_CACHE_VERSION = 'tmdb-v5';
const BRAND_ROW_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const rowCache = new Map<string, { data: BrandRowPayload; expiry: number }>();
const inFlightRowLoads = new Map<string, Promise<BrandRowPayload | null>>();
const highlightsCache = new Map<string, { data: any; expiry: number }>();

function getRowCacheKey(brandId: string, mediaType: BrandRowMediaType, rowType: BrandRowKind): string {
  return `brandrow:${BRAND_DISCOVERY_CACHE_VERSION}:${brandId}:${mediaType}:${rowType}`;
}

export class BrandDiscoveryService {
  clearRowCache(brandId?: string, mediaType?: BrandRowMediaType, rowType?: BrandRowKind): void {
    if (brandId && mediaType && rowType) {
      rowCache.delete(getRowCacheKey(brandId, mediaType, rowType));
      return;
    }
    if (brandId) {
      const prefix = `brandrow:${BRAND_DISCOVERY_CACHE_VERSION}:${brandId}:`;
      for (const k of rowCache.keys()) {
        if (k.startsWith(prefix)) rowCache.delete(k);
      }
      return;
    }
    rowCache.clear();
  }

  private getCatalogMode(_brand: BrandDefinition): 'tmdb' {
    return 'tmdb';
  }

  getBrandSpecialtySpecs(brandId: string): BrandSpecialtyRowSpec[] {
    const resolved = this.resolveOttPlatformToBrandId(brandId);
    return BRAND_SPECIALTY_ROWS[resolved] || [];
  }

  getBrandMeta(brandId: string): BrandMetaPayload | null {
    const brand = resolveBrandDefinition(brandId);
    if (!brand) return null;
    const catalogMode = this.getCatalogMode(brand);

    // Transferred JSON collections (Streaming Services, Studios, Networks) take ownership of matching brand pages
    const collectionSources = customCollections.getBrandCollectionOrderedSources(brand.category, brand.id);

    const useCollectionRows = collectionSources.length > 0;
    const specialtyRows = useCollectionRows
      ? collectionSources.map(src => ({
          id: `col:${src.id}`,
          mediaType: src.mediaType,
          title: src.title,
          subtitle: src.subtitle,
          badge: src.badge
        }))
      : this.getBrandSpecialtySpecs(brand.id).map(r => ({
          id: r.id,
          mediaType: r.mediaType,
          title: r.title,
          subtitle: r.subtitle,
          badge: r.badge
        }));

    return {
      id: brand.id,
      name: brand.name,
      shortName: brand.shortName || brand.name,
      category: brand.category,
      tagline: brand.tagline,
      accentColor: brand.accentColor,
      gradient: brand.gradient,
      backdropUrl: brand.backdropUrl,
      catalogMode,
      isAnimeOnly: brand.isAnimeOnly,
      defaultMediaType: brand.defaultMediaType,
      useCollectionRows,
      specialtyRows
    };
  }

  resolveOttPlatformToBrandId(platform: string): string {
    const p = String(platform || '').trim().toLowerCase();
    const aliasMap: Record<string, string> = {
      nfx: 'netflix',
      netflix: 'netflix',
      dnp: 'disney-plus',
      disney: 'disney-plus',
      'disney-plus': 'disney-plus',
      amp: 'prime-video',
      prime: 'prime-video',
      'prime-video': 'prime-video',
      atp: 'apple-tv',
      apple: 'apple-tv',
      'apple-tv': 'apple-tv',
      hbm: 'max',
      hbo: 'hbo',
      max: 'max',
      hulu: 'hulu',
      pmp: 'paramount-plus',
      'paramount-plus': 'paramount-plus',
      pcp: 'peacock',
      peacock: 'peacock',
      jhs: 'jiohotstar',
      jiohotstar: 'jiohotstar',
      sonyliv: 'sonyliv',
      zee: 'zee5',
      zee5: 'zee5',
      sst: 'sst',
      skyshowtime: 'sst',
      kitsu: 'crunchyroll',
      crunchyroll: 'crunchyroll',
      vik: 'vik',
      viki: 'vik',
      iqi: 'iqi',
      iqiyi: 'iqi',
      showtime: 'showtime',
      'amc-plus': 'amc-plus',
      amcplus: 'amc-plus',
      'amc+': 'amc-plus',
      shudder: 'shudder',
      starz: 'starz',
      'mgm-plus': 'mgm-plus',
      mgmplus: 'mgm-plus',
      'mgm+': 'mgm-plus',
      mubi: 'mubi',
      criterion: 'criterion',
      'tubi-tv': 'tubi-tv',
      tubi: 'tubi-tv',
      'pluto-tv': 'pluto-tv',
      pluto: 'pluto-tv',
      'discovery-plus': 'discovery-plus',
      'discovery+': 'discovery-plus',
      crave: 'crave',
      'curiosity-stream': 'curiosity-stream',
      curiosity: 'curiosity-stream',
      hayu: 'hayu',
      magellan: 'magellan'
    };
    return aliasMap[p] || p;
  }

  async fetchOttStyleBrandRow(
    rawBrandId: string,
    mediaType: BrandRowMediaType,
    rowType: BrandRowKind,
    page: number = 1
  ): Promise<{ items: NormalizedMediaStub[]; sourceUrl: string; errorReason?: string }> {
    const brandId = this.resolveOttPlatformToBrandId(rawBrandId);
    const brand = resolveBrandDefinition(brandId);

    interface BrandQuerySpec {
      tvPrimary?: Record<string, string | number>;
      tvFallback?: Record<string, string | number>;
      moviePrimary?: Record<string, string | number>;
      movieFallback?: Record<string, string | number>;
      niche?: boolean;
      allowDocs?: boolean;
    }

    const curatedBrandMap: Record<string, BrandQuerySpec> = {
      netflix: {
        tvPrimary: { with_networks: '213' },
        tvFallback: { with_watch_providers: '8', watch_region: 'US', with_watch_monetization_types: 'flatrate' },
        moviePrimary: { with_watch_providers: '8', watch_region: 'US', with_watch_monetization_types: 'flatrate' },
        movieFallback: { with_companies: '178464' }
      },
      'disney-plus': {
        tvPrimary: { with_networks: '2739' },
        tvFallback: { with_watch_providers: '337', watch_region: 'US', with_watch_monetization_types: 'flatrate' },
        moviePrimary: { with_companies: '2|3|420|1', with_watch_providers: '337', watch_region: 'US', with_watch_monetization_types: 'flatrate' },
        movieFallback: { with_companies: '2|3|420|1' }
      },
      'prime-video': {
        tvPrimary: { with_networks: '1024' },
        tvFallback: { with_watch_providers: '9|119', watch_region: 'US', with_watch_monetization_types: 'flatrate' },
        moviePrimary: { with_companies: '20580|210099' },
        movieFallback: { with_watch_providers: '9|119', watch_region: 'US', with_watch_monetization_types: 'flatrate' }
      },
      'apple-tv': {
        tvPrimary: { with_networks: '2552' },
        tvFallback: { with_watch_providers: '350', watch_region: 'US', with_watch_monetization_types: 'flatrate' },
        moviePrimary: { with_companies: '194232' },
        movieFallback: { with_watch_providers: '350', watch_region: 'US', with_watch_monetization_types: 'flatrate' },
        niche: true
      },
      max: {
        tvPrimary: { with_networks: '49|3186' },
        tvFallback: { with_watch_providers: '1899|384', watch_region: 'US', with_watch_monetization_types: 'flatrate' },
        moviePrimary: { with_watch_providers: '1899|384', watch_region: 'US', with_watch_monetization_types: 'flatrate' },
        movieFallback: { with_companies: '174' }
      },
      hbo: {
        tvPrimary: { with_networks: '49|3186' },
        tvFallback: { with_watch_providers: '1899|384', watch_region: 'US', with_watch_monetization_types: 'flatrate' },
        moviePrimary: { with_companies: '7429|174', with_watch_providers: '1899|384', watch_region: 'US', with_watch_monetization_types: 'flatrate' },
        movieFallback: { with_companies: '174' }
      },
      hulu: {
        tvPrimary: { with_networks: '453' },
        tvFallback: { with_watch_providers: '15', watch_region: 'US', with_watch_monetization_types: 'flatrate' },
        moviePrimary: { with_watch_providers: '15', watch_region: 'US', with_watch_monetization_types: 'flatrate' }
      },
      'paramount-plus': {
        tvPrimary: { with_networks: '4330' },
        tvFallback: { with_watch_providers: '531|1853|2303', watch_region: 'US', with_watch_monetization_types: 'flatrate' },
        moviePrimary: { with_watch_providers: '531|1853|2303', watch_region: 'US', with_watch_monetization_types: 'flatrate' },
        movieFallback: { with_companies: '4' },
        niche: true
      },
      peacock: {
        tvPrimary: { with_networks: '3353' },
        tvFallback: { with_watch_providers: '386|387', watch_region: 'US', with_watch_monetization_types: 'flatrate' },
        moviePrimary: { with_watch_providers: '386|387', watch_region: 'US', with_watch_monetization_types: 'flatrate' },
        movieFallback: { with_companies: '33' },
        niche: true
      },
      showtime: {
        tvPrimary: { with_networks: '67' },
        moviePrimary: { with_companies: '4343|8089' },
        movieFallback: { with_watch_providers: '37|1853', watch_region: 'US', with_watch_monetization_types: 'flatrate' },
        niche: true
      },
      sst: {
        tvPrimary: { with_networks: '4330|3353|67' },
        moviePrimary: { with_companies: '4|33' },
        niche: true
      },
      crunchyroll: {
        tvPrimary: { with_genres: '16', with_original_language: 'ja' },
        moviePrimary: { with_genres: '16', with_original_language: 'ja' }
      },
      jiohotstar: {
        tvPrimary: { with_watch_providers: '2336|122', watch_region: 'IN', with_watch_monetization_types: 'flatrate' },
        tvFallback: { with_networks: '3919' },
        moviePrimary: { with_watch_providers: '2336|122', watch_region: 'IN', with_watch_monetization_types: 'flatrate' },
        movieFallback: { with_original_language: 'hi|ta|te|ml' },
        niche: true
      },
      sonyliv: {
        tvPrimary: { with_watch_providers: '237', watch_region: 'IN', with_watch_monetization_types: 'flatrate' },
        tvFallback: { with_networks: '3410' },
        moviePrimary: { with_watch_providers: '237', watch_region: 'IN', with_watch_monetization_types: 'flatrate' },
        movieFallback: { with_original_language: 'hi|ta|te|ml' },
        niche: true
      },
      zee5: {
        tvPrimary: { with_watch_providers: '232', watch_region: 'IN', with_watch_monetization_types: 'flatrate' },
        tvFallback: { with_networks: '2590' },
        moviePrimary: { with_watch_providers: '232', watch_region: 'IN', with_watch_monetization_types: 'flatrate' },
        movieFallback: { with_original_language: 'hi|ta|te|ml|mr|bn' },
        niche: true
      },
      vik: {
        tvPrimary: { with_original_language: 'ko' },
        moviePrimary: { with_original_language: 'ko' },
        niche: true
      },
      iqi: {
        tvPrimary: { with_original_language: 'zh' },
        moviePrimary: { with_original_language: 'zh' },
        niche: true
      },
      'amc-plus': {
        tvPrimary: { with_watch_providers: '526', watch_region: 'US' },
        moviePrimary: { with_watch_providers: '526', watch_region: 'US' },
        niche: true
      },
      shudder: {
        tvPrimary: { with_watch_providers: '99', watch_region: 'US' },
        moviePrimary: { with_watch_providers: '99', watch_region: 'US' },
        niche: true
      },
      starz: {
        tvPrimary: { with_watch_providers: '43|318', watch_region: 'US' },
        moviePrimary: { with_watch_providers: '43|318', watch_region: 'US' },
        niche: true
      },
      'mgm-plus': {
        tvPrimary: { with_watch_providers: '34', watch_region: 'US' },
        moviePrimary: { with_watch_providers: '34', watch_region: 'US' },
        niche: true
      },
      mubi: {
        tvPrimary: { with_watch_providers: '11', watch_region: 'US' },
        moviePrimary: { with_watch_providers: '11', watch_region: 'US' },
        niche: true
      },
      criterion: {
        tvPrimary: { with_watch_providers: '258', watch_region: 'US' },
        moviePrimary: { with_watch_providers: '258', watch_region: 'US' },
        niche: true
      },
      'tubi-tv': {
        tvPrimary: { with_watch_providers: '73', watch_region: 'US' },
        moviePrimary: { with_watch_providers: '73', watch_region: 'US' }
      },
      'pluto-tv': {
        tvPrimary: { with_watch_providers: '300', watch_region: 'US' },
        moviePrimary: { with_watch_providers: '300', watch_region: 'US' }
      },
      'discovery-plus': {
        tvPrimary: { with_watch_providers: '520', watch_region: 'US' },
        moviePrimary: { with_watch_providers: '520', watch_region: 'US' },
        niche: true,
        allowDocs: true
      },
      crave: {
        tvPrimary: { with_watch_providers: '230', watch_region: 'CA' },
        moviePrimary: { with_watch_providers: '230', watch_region: 'CA' },
        niche: true
      },
      'curiosity-stream': {
        tvPrimary: { with_watch_providers: '190', watch_region: 'US' },
        moviePrimary: { with_watch_providers: '190', watch_region: 'US' },
        niche: true,
        allowDocs: true
      },
      hayu: {
        tvPrimary: { with_watch_providers: '223', watch_region: 'CA' },
        niche: true,
        allowDocs: true
      },
      magellan: {
        tvPrimary: { with_watch_providers: '551', watch_region: 'US' },
        moviePrimary: { with_watch_providers: '551', watch_region: 'US' },
        niche: true,
        allowDocs: true
      }
    };

    const spec = curatedBrandMap[brandId];
    const isAnime = Boolean(brand?.isAnimeOnly || brand?.category === 'anime-studio' || brandId === 'crunchyroll');
    const isKdrama = brand?.category === 'kdrama-studio' || brandId === 'vik';
    const isNiche = Boolean(spec?.niche || isAnime || isKdrama || brand?.watchRegion === 'IN');

    // Build prioritized filter candidates
    const filterCandidates: Array<Record<string, string | number>> = [];
    if (spec) {
      const primary = mediaType === 'tv' ? spec.tvPrimary : spec.moviePrimary;
      const fallback = mediaType === 'tv' ? spec.tvFallback : spec.movieFallback;
      if (primary) filterCandidates.push(primary);
      if (fallback) filterCandidates.push(fallback);
    } else if (brand) {
      if (mediaType === 'tv') {
        if (brand.tmdbNetworkId) filterCandidates.push({ with_networks: String(brand.tmdbNetworkId) });
        if (brand.tmdbWatchProviderId) {
          filterCandidates.push({
            with_watch_providers: String(brand.tmdbWatchProviderId),
            watch_region: brand.watchRegion || 'US',
            with_watch_monetization_types: 'flatrate'
          });
        }
        if (brand.tmdbCompanyId) filterCandidates.push({ with_companies: String(brand.tmdbCompanyId) });
      } else {
        if (brand.tmdbCompanyId) filterCandidates.push({ with_companies: String(brand.tmdbCompanyId) });
        if (brand.tmdbWatchProviderId) {
          filterCandidates.push({
            with_watch_providers: String(brand.tmdbWatchProviderId),
            watch_region: brand.watchRegion || 'US',
            with_watch_monetization_types: 'flatrate'
          });
        }
      }
    }

    if (filterCandidates.length === 0) {
      filterCandidates.push({});
    }

    const today = new Date().toISOString().split('T')[0];
    const dateField = mediaType === 'movie' ? 'primary_release_date' : 'first_air_date';
    // Exclude Documentary (99), News (10763), Reality (10764), Soap (10766), Talk (10767)
    const excludedGenres = mediaType === 'tv' ? '99,10763,10764,10766,10767' : '99';

    let sortBy = 'popularity.desc';
    let voteTiers: number[];
    if (rowType === 'top') {
      sortBy = 'vote_average.desc';
      voteTiers = isNiche ? [120, 40, 10] : (brandId === 'netflix' && mediaType === 'tv' ? [1200, 500, 150] : [500, 200, 60]);
    } else if (rowType === 'recent') {
      sortBy = `${dateField}.desc`;
      voteTiers = isNiche ? [12, 3, 1] : [35, 12, 3];
    } else {
      sortBy = 'popularity.desc';
      voteTiers = isNiche ? [40, 10, 2] : [250, 80, 20];
    }

    const extraGenreLang: Record<string, string | number> = {};
    if (isAnime) {
      extraGenreLang.with_genres = '16';
      extraGenreLang.with_original_language = 'ja';
    } else if (isKdrama) {
      extraGenreLang.with_original_language = 'ko';
    }

    let bestItems: NormalizedMediaStub[] = [];
    let bestUrl = '';

    for (const candidate of filterCandidates) {
      for (const minVotes of voteTiers) {
        const params: Record<string, string | number> = {
          ...extraGenreLang,
          ...candidate,
          sort_by: sortBy,
          page,
          'vote_count.gte': minVotes
        };
        if (!spec?.allowDocs) {
          params.without_genres = excludedGenres;
        }
        // Exclude unreleased future titles across popular, top, and recent OTT rows
        params[`${dateField}.lte`] = today;

        const res = await tmdb.discoverStrict(mediaType, params);
        const deduped: NormalizedMediaStub[] = [];
        const seen = new Set<string>();
        for (const m of res.items) {
          if (!m.id || seen.has(String(m.id))) continue;
          if (!m.posterUrl && !m.backdropUrl) continue;
          seen.add(String(m.id));
          deduped.push({
            id: m.id || `tt${m.imdbId || ''}`,
            imdbId: m.imdbId,
            tmdbId: m.tmdbId,
            title: m.title,
            mediaType: m.mediaType || mediaType,
            year: m.year,
            releaseDate: m.releaseDate,
            voteAverage: m.voteAverage || 0,
            posterUrl: m.posterUrl || '',
            backdropUrl: m.backdropUrl || m.posterUrl || '',
            overview: m.overview || '',
            genres: m.genres || []
          });
        }

        if (deduped.length > bestItems.length) {
          bestItems = deduped;
          bestUrl = res.url;
        }

        // Stop stepping down once we have a healthy, high-confidence row
        if (deduped.length >= 10) {
          break;
        }
      }
      if (bestItems.length >= 10) {
        break;
      }
    }

    if (rowType === 'top') {
      bestItems = [...bestItems].sort((a, b) => (b.voteAverage || 0) - (a.voteAverage || 0));
    } else if (rowType === 'recent') {
      bestItems = sortByLatestStart(bestItems);
    }

    const errorReason =
      bestItems.length === 0
        ? `Source returned 0 items from TMDB discovery for brand "${brandId}" (${mediaType}/${rowType}).`
        : undefined;

    return {
      items: bestItems,
      sourceUrl: bestUrl,
      errorReason
    };
  }

  /**
   * Fetches one of the 6 fixed rows for a brand strictly via TMDB native discovery
   * (with TMDB-first animeCatalog fallback only for anime-only OTT TV rows when TMDB returns empty).
   */
  async getBrandRow(
    brandId: string,
    mediaType: BrandRowMediaType,
    rowType: BrandRowKind,
    forceRefresh: boolean = false,
    page: number = 1
  ): Promise<BrandRowPayload | null> {
    const brand = resolveBrandDefinition(brandId);
    if (!brand) return null;

    const spec = FIXED_BRAND_ROWS.find(r => r.mediaType === mediaType && r.rowType === rowType);
    if (!spec) return null;

    const catalogMode = this.getCatalogMode(brand);
    const cleanPage = Math.max(1, Number.isFinite(page) ? Math.floor(page) : 1);

    const cacheKey = `${getRowCacheKey(brandId, mediaType, rowType)}:p${cleanPage}`;
    if (!forceRefresh) {
      const cached = rowCache.get(cacheKey);
      if (cached && Date.now() < cached.expiry) {
        return { ...cached.data, cached: true };
      }
    }

    const inflightKey = `${cacheKey}:${forceRefresh ? 'refresh' : 'normal'}`;
    const existingPromise = inFlightRowLoads.get(inflightKey);
    if (existingPromise) {
      return existingPromise;
    }

    const loader = this._loadBrandRow(brand, spec, catalogMode, forceRefresh, cleanPage).finally(() => {
      inFlightRowLoads.delete(inflightKey);
    });
    inFlightRowLoads.set(inflightKey, loader);
    return loader;
  }

  /**
   * Native TMDB discovery for studios (with_companies), TV networks (with_networks),
   * OTT streaming platforms (with_watch_providers + watch_region), anime studios, and K-drama studios.
   */
  private async fetchTmdbBrandRow(
    brand: BrandDefinition,
    mediaType: BrandRowMediaType,
    rowType: BrandRowKind
  ): Promise<{ items: NormalizedMediaStub[]; url: string }> {
    const today = new Date().toISOString().split('T')[0];
    const watchRegion = brand.watchRegion || 'US';
    const isAnime = Boolean(brand.isAnimeOnly || brand.category === 'anime-studio');
    const isKdrama = brand.category === 'kdrama-studio';

    const buildSortParams = (type: BrandRowMediaType, relaxed: boolean): Record<string, string | number> => {
      const dateField = type === 'movie' ? 'primary_release_date' : 'first_air_date';
      if (rowType === 'popular') {
        return {
          sort_by: 'popularity.desc',
          ...(relaxed ? {} : { 'vote_count.gte': isAnime || isKdrama ? 10 : 50 })
        };
      }
      if (rowType === 'top') {
        return {
          sort_by: 'vote_average.desc',
          [`${dateField}.lte`]: today,
          ...(relaxed ? { 'vote_count.gte': 10 } : { 'vote_count.gte': isAnime || isKdrama ? 50 : 200 })
        };
      }
      return {
        sort_by: `${dateField}.desc`,
        [`${dateField}.lte`]: today,
        ...(relaxed ? {} : { 'vote_count.gte': isAnime || isKdrama ? 1 : 2 })
      };
    };

    const runQuery = async (
      type: BrandRowMediaType,
      filterParams: Record<string, string | number>
    ): Promise<{ items: NormalizedMediaStub[]; url: string }> => {
      const baseExtra: Record<string, string | number> = { page: 1 };
      if (isAnime) {
        baseExtra.with_genres = '16';
        baseExtra.with_original_language = 'ja';
      } else if (isKdrama) {
        baseExtra.with_original_language = 'ko';
      }

      const fullParams = { ...filterParams, ...baseExtra, ...buildSortParams(type, false) };
      let items = type === 'movie' ? await tmdb.discoverMovies(fullParams) : await tmdb.discoverTv(fullParams);

      if (items.length < 5 && (rowType === 'top' || rowType === 'recent')) {
        const relaxedParams = { ...filterParams, ...baseExtra, ...buildSortParams(type, true) };
        const relaxedItems =
          type === 'movie' ? await tmdb.discoverMovies(relaxedParams) : await tmdb.discoverTv(relaxedParams);
        if (relaxedItems.length > items.length) {
          items = relaxedItems;
        }
      }

      const sortedItems = 
        rowType === 'top' ? [...items].sort((a, b) => (b.voteAverage || 0) - (a.voteAverage || 0)) :
        rowType === 'recent' ? sortByLatestStart(items) : items;

      const qs = new URLSearchParams(Object.entries(fullParams).map(([k, v]) => [k, String(v)])).toString();
      const endpoint = type === 'movie' ? '/discover/movie' : '/discover/tv';
      return { items: sortedItems, url: `https://api.themoviedb.org/3${endpoint}?${qs}` };
    };

    // Build prioritized native TMDB parameter sets for this brand + mediaType
    const candidateFilterSets: Array<Record<string, string | number>> = [];

    if (mediaType === 'tv') {
      if (brand.tmdbNetworkId) {
        candidateFilterSets.push({ with_networks: String(brand.tmdbNetworkId) });
      }
      if (brand.tmdbWatchProviderId) {
        candidateFilterSets.push({
          with_watch_providers: String(brand.tmdbWatchProviderId),
          watch_region: watchRegion
        });
      }
      if (brand.tmdbCompanyId) {
        candidateFilterSets.push({ with_companies: String(brand.tmdbCompanyId) });
      }
    } else {
      if (brand.tmdbWatchProviderId) {
        candidateFilterSets.push({
          with_watch_providers: String(brand.tmdbWatchProviderId),
          watch_region: watchRegion
        });
        candidateFilterSets.push({
          with_watch_providers: String(brand.tmdbWatchProviderId)
        });
      }
      if (brand.tmdbCompanyId) {
        candidateFilterSets.push({ with_companies: String(brand.tmdbCompanyId) });
      }
    }

    if (watchRegion === 'IN') {
      candidateFilterSets.push({ with_original_language: 'hi' });
    }
    if (isAnime) {
      candidateFilterSets.push({ with_genres: '16', with_original_language: 'ja' });
    }

    // Foolproof general fallback so brand rows never return zero items
    candidateFilterSets.push({});

    for (const filters of candidateFilterSets) {
      const res = await runQuery(mediaType, filters);
      if (res.items.length > 0) {
        return res;
      }
    }

    return { items: [], url: '' };
  }

  private async fetchAddonBrandRow(
    brand: BrandDefinition,
    mediaType: BrandRowMediaType,
    rowType: BrandRowKind,
    forceRefresh: boolean
  ): Promise<{ items: NormalizedMediaStub[]; sourceUrl: string; debugInfo: any }> {
    const scplusInfo = await animeCatalog.inspectScplusManifest(forceRefresh);
    const manifestUrl = scplusInfo?.manifestUrl || 'https://streaming-catalogs.strem.fun/manifest.json';
    const manifestName = scplusInfo?.addonId || 'Streaming Catalogs';
    const providerCode = (brand.addonProviderCode || brand.id).toLowerCase();

    let liveManifest: any = null;
    let httpStatus = 200;
    let rawText = '';
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(manifestUrl, { signal: controller.signal });
      clearTimeout(timer);
      httpStatus = res.status;
      rawText = await res.text();
      liveManifest = JSON.parse(rawText);
    } catch {}

    const catalogs: any[] = Array.isArray(liveManifest?.catalogs) ? liveManifest.catalogs : scplusInfo?.crunchyrollCatalogs || [];
    const targetAddonType = mediaType === 'tv' ? 'series' : 'movie';
    let chosenCatalog: any = null;

    for (const c of catalogs) {
      const cid = String(c?.id || '').toLowerCase();
      const ctype = String(c?.type || '').toLowerCase();
      const cname = String(c?.name || '').toLowerCase();
      
      const matchesType = ctype === targetAddonType || ctype === mediaType || !ctype;
      const matchesProvider = cid.includes(providerCode) || cname.includes(brand.name.toLowerCase()) || cid.includes(brand.id);
      const matchesRow = 
        (rowType === 'popular' && (cid.includes('popular') || cid.includes('trending') || cname.includes('popular'))) ||
        (rowType === 'top' && (cid.includes('top') || cid.includes('best') || cname.includes('top'))) ||
        (rowType === 'recent' && (cid.includes('recent') || cid.includes('latest') || cid.includes('new') || cname.includes('recent')));

      if (matchesType && matchesProvider && matchesRow) {
        chosenCatalog = c;
        break;
      }
    }

    if (!chosenCatalog) {
      for (const c of catalogs) {
        const cid = String(c?.id || '').toLowerCase();
        if (cid.includes(providerCode) && (String(c?.type || '') === targetAddonType || !c?.type)) {
          chosenCatalog = c;
          break;
        }
      }
    }

    const catalogId = chosenCatalog?.id || `provider_${providerCode}_${rowType}`;
    const baseUrl = scplusInfo?.baseUrl || manifestUrl.replace(/\/manifest\.json.*$/, '');
    const requestUrl = `${baseUrl}/catalog/${targetAddonType}/${encodeURIComponent(catalogId)}.json`;

    let catalogResJson: any = null;
    let catalogHttpStatus = 200;
    let catalogRawText = '';
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const cres = await fetch(requestUrl, { signal: controller.signal });
      clearTimeout(timer);
      catalogHttpStatus = cres.status;
      catalogRawText = await cres.text();
      catalogResJson = JSON.parse(catalogRawText);
    } catch {}

    const rawMetas = Array.isArray(catalogResJson?.metas) ? catalogResJson.metas : [];
    const countBefore = rawMetas.length;
    console.log(`  - Item count before filter: ${countBefore}`);

    const validStubs: NormalizedMediaStub[] = [];
    let droppedMissingImdb = 0;
    let droppedMediaTypeMismatch = 0;

    for (const m of rawMetas) {
      const stub = (cinemetaCatalog as any).normalizeCinemetaStub ? (cinemetaCatalog as any).normalizeCinemetaStub(m, mediaType) : null;
      if (!stub) {
        droppedMissingImdb++;
        continue;
      }
      const hasImdb = Boolean(stub.imdbId || (stub.id && stub.id.startsWith('tt')));
      if (!hasImdb) {
        droppedMissingImdb++;
        continue;
      }
      validStubs.push(stub);
    }

    console.log(`  - Item count after IMDb filter: ${validStubs.length} (dropped ${droppedMissingImdb} missing IMDb ID)`);

    return {
      items: validStubs,
      sourceUrl: requestUrl,
      debugInfo: {
        manifestUrl,
        manifestName,
        catalogId,
        requestUrl,
        httpStatus: catalogHttpStatus,
        rawResponseSnippet: catalogRawText.slice(0, 300),
        countBefore,
        droppedMissingImdb,
        droppedMediaTypeMismatch
      }
    };
  }

  private async _loadBrandRow(
    brand: BrandDefinition,
    spec: BrandRowSpec,
    _catalogMode: 'tmdb' | 'addon' | 'mdblist',
    forceRefresh: boolean,
    page: number = 1
  ): Promise<BrandRowPayload> {
    const { id: brandId } = brand;
    const { mediaType, rowType, title } = spec;
    const cleanPage = Math.max(1, Number.isFinite(page) ? Math.floor(page) : 1);
    const cacheKey = `${getRowCacheKey(brandId, mediaType, rowType)}:p${cleanPage}`;

    const skipReasons: string[] = [];
    let items: NormalizedMediaStub[] = [];
    let source: BrandRowPayload['source'] = 'tmdb';
    let sourceUrl = '';
    let mdblistLeft = 1000;

    try {
      const quota = await mdblist.getQuotaStatus().catch(() => null);
      if (quota) {
        mdblistLeft = quota.remaining || 1000;
      }
    } catch {}

    try {
      const ottRes = await this.fetchOttStyleBrandRow(brandId, mediaType, rowType, cleanPage);
      if (ottRes.items.length > 0) {
        source = 'tmdb';
        sourceUrl = ottRes.sourceUrl;
        items = ottRes.items;
      } else {
        skipReasons.push(ottRes.errorReason || 'OTT shared catalog returned 0 items');
      }
    } catch (e: any) {
      skipReasons.push(`OTT shared catalog error: ${e?.message || e}`);
    }

    const rawCount = items.length;
    const rowKey = `brand:${brandId}:${mediaType}:${rowType}`;
    const filtered =
      cleanPage === 1
        ? await contentRegionFilter.applyFilterWithTopUp(
            rowKey,
            items,
            async (nextPage) => {
              const nextRes = await this.fetchOttStyleBrandRow(brandId, mediaType, rowType, nextPage);
              return nextRes.items;
            },
            10,
            3,
            false
          )
        : await contentRegionFilter.applyFilter(`${rowKey}:p${cleanPage}`, items, false);
    const validItems = filtered.items;

    const payload: BrandRowPayload = {
      brandId,
      mediaType,
      rowType,
      title,
      items: validItems.slice(0, 20),
      fetchedAt: new Date().toISOString(),
      status: validItems.length > 0 ? 'ok' : 'unconfigured',
      source,
      sourceUrl,
      cached: false,
      hasMore: rawCount >= 12 || validItems.length >= 12,
      remainingRequests: mdblistLeft,
      error: validItems.length > 0 ? undefined : `Zero items available. Removal reasons: ${skipReasons.join('; ')}`
    };

    // CRITICAL RULE: Never cache an empty or failed result. Only cache results with 5 or more items.
    if (validItems.length >= 5) {
      rowCache.set(cacheKey, { data: payload, expiry: Date.now() + BRAND_ROW_CACHE_TTL_MS });
    }
    return payload;
  }

  /**
   * Combined brand endpoint — delegates to the exact 6 per-row TMDB fetchers.
   */
  async getBrandDiscoveryData(
    brandId: string,
    forceRefresh: boolean = false
  ): Promise<BrandDiscoveryPayload | null> {
    const brand = resolveBrandDefinition(brandId);
    if (!brand) return null;
    const catalogMode = this.getCatalogMode(brand);

    const settled = await Promise.allSettled(
      FIXED_BRAND_ROWS.map(spec => this.getBrandRow(brandId, spec.mediaType, spec.rowType, forceRefresh))
    );

    const rows: BrandDiscoveryRow[] = [];
    let latestFetchedAt = '';

    for (let i = 0; i < FIXED_BRAND_ROWS.length; i++) {
      const spec = FIXED_BRAND_ROWS[i];
      const result = settled[i];
      if (result.status === 'fulfilled' && result.value) {
        const r = result.value;
        if (r.fetchedAt && (!latestFetchedAt || r.fetchedAt > latestFetchedAt)) {
          latestFetchedAt = r.fetchedAt;
        }
        rows.push({
          key: `${brandId}:${spec.mediaType}:${spec.rowType}`,
          title: spec.title,
          subtitle: '',
          mediaType: spec.mediaType,
          rowType: spec.rowType,
          items: r.items,
          fetchedAt: r.fetchedAt,
          status: r.status,
          source: r.source,
          sourceUrl: r.sourceUrl,
          totalAvailable: r.items.length,
          listId: r.listId,
          listName: r.listName,
          selectionMode: r.selectionMode,
          score: r.score,
          reason: r.reason,
          stale: r.stale,
          error: r.error
        });
      } else {
        const errMsg =
          result.status === 'rejected'
            ? result.reason instanceof Error
              ? result.reason.message
              : String(result.reason)
            : 'Failed to load row';
        rows.push({
          key: `${brandId}:${spec.mediaType}:${spec.rowType}`,
          title: spec.title,
          subtitle: '',
          mediaType: spec.mediaType,
          rowType: spec.rowType,
          items: [],
          fetchedAt: null,
          status: 'error',
          source: 'tmdb',
          sourceUrl: '',
          totalAvailable: 0,
          error: errMsg
        });
      }
    }

    return {
      brand: {
        id: brand.id,
        name: brand.name,
        shortName: brand.shortName || brand.name,
        category: brand.category,
        tagline: brand.tagline,
        description: brand.description,
        accentColor: brand.accentColor,
        badgeColor: brand.badgeColor,
        gradient: brand.gradient,
        backdropUrl: brand.backdropUrl,
        catalogMode,
        isAnimeOnly: brand.isAnimeOnly,
        defaultMediaType: brand.defaultMediaType,
        specialtyRows: this.getBrandSpecialtySpecs(brand.id).map(r => ({
          id: r.id,
          mediaType: r.mediaType,
          title: r.title,
          subtitle: r.subtitle,
          badge: r.badge
        }))
      },
      rows,
      lastUpdated: latestFetchedAt || null
    };
  }

  /**
   * Fetches a platform-specific specialty row (e.g., Netflix Anime, JioHotstar Hindi/Tamil/Telugu/Malayalam,
   * JioHotstar HBO/Paramount+/Dutton Ranch & Yellowstone, Prime Indian Originals).
   */
  async getBrandSpecialtyRow(
    rawBrandId: string,
    rowId: string,
    forceRefresh: boolean = false,
    page: number = 1
  ): Promise<BrandRowPayload | null> {
    const brandId = this.resolveOttPlatformToBrandId(rawBrandId);
    const cleanPage = Math.max(1, Number.isFinite(page) ? Math.floor(page) : 1);

    if (rowId.startsWith('col:')) {
      const sourceId = rowId.slice('col:'.length);
      const cacheKey = `brandcol:${BRAND_DISCOVERY_CACHE_VERSION}:${brandId}:${sourceId}:p${cleanPage}`;
      if (!forceRefresh) {
        const cached = rowCache.get(cacheKey);
        if (cached && Date.now() < cached.expiry) {
          return { ...cached.data, cached: true };
        }
      }

      const brandDef = resolveBrandDefinition(brandId);
      const resolved = await customCollections.resolveBrandCollectionRow(
        brandDef?.category || 'ott',
        brandId,
        sourceId,
        cleanPage
      );
      if (!resolved) return null;

      const mt: BrandRowMediaType = resolved.source.mediaType === 'TV' ? 'tv' : 'movie';
      const filtered = await contentRegionFilter.applyFilter(
        `brandcol:${brandId}:${sourceId}:p${cleanPage}`,
        resolved.items,
        false
      );
      const finalItems = filtered.items.length > 0 ? filtered.items : resolved.items;

      const payload: BrandRowPayload = {
        brandId,
        mediaType: mt,
        rowType: 'popular',
        title: resolved.source.title,
        items: finalItems.slice(0, 24),
        fetchedAt: new Date().toISOString(),
        status: finalItems.length > 0 ? 'ok' : 'unconfigured',
        source: resolved.source.provider === 'mdblist' ? 'mdblist' : 'tmdb',
        sourceUrl: '',
        cached: false,
        hasMore: resolved.items.length >= 12 || resolved.hasMore,
        listId: resolved.source.mdblistId,
        listName: resolved.source.name || resolved.source.title
      };

      if (finalItems.length >= 4) {
        rowCache.set(cacheKey, { data: payload, expiry: Date.now() + BRAND_ROW_CACHE_TTL_MS });
      }
      return payload;
    }

    const specs = this.getBrandSpecialtySpecs(brandId);
    const spec = specs.find(s => s.id === rowId);
    if (!spec) return null;

    const cacheKey = `brandspec:${BRAND_DISCOVERY_CACHE_VERSION}:${brandId}:${rowId}:p${cleanPage}`;
    if (!forceRefresh) {
      const cached = rowCache.get(cacheKey);
      if (cached && Date.now() < cached.expiry) {
        return { ...cached.data, cached: true };
      }
    }

    const today = new Date().toISOString().split('T')[0];
    const dateField = spec.mediaType === 'movie' ? 'primary_release_date' : 'first_air_date';

    const fetchPage = async (pageNum: number): Promise<{ items: NormalizedMediaStub[]; url: string }> => {
      const candidates = [spec.params, ...(spec.fallbackParams ? [spec.fallbackParams] : [])];
      const baseMinVotes = spec.minVotes ?? 10;
      const voteTiers = baseMinVotes > 5 ? [baseMinVotes, Math.max(2, Math.floor(baseMinVotes / 3)), 1] : [baseMinVotes, 1];

      let bestItems: NormalizedMediaStub[] = [];
      let bestUrl = '';

      for (const candidate of candidates) {
        for (const minVotes of voteTiers) {
          const queryParams: Record<string, string | number> = {
            ...candidate,
            page: pageNum,
            'vote_count.gte': minVotes
          };
          if (spec.excludeUnreleased !== false) {
            queryParams[`${dateField}.lte`] = today;
          }
          const res = await tmdb.discoverStrict(spec.mediaType, queryParams);
          const deduped: NormalizedMediaStub[] = [];
          const seen = new Set<string>();
          for (const m of res.items) {
            if (!m.id || seen.has(String(m.id))) continue;
            if (!m.posterUrl && !m.backdropUrl) continue;
            if (titleContainsSeason(m.title)) continue;
            seen.add(String(m.id));
            deduped.push({
              id: m.id,
              imdbId: m.imdbId,
              tmdbId: m.tmdbId,
              title: m.title,
              mediaType: m.mediaType || spec.mediaType,
              year: m.year,
              releaseDate: m.releaseDate,
              voteAverage: m.voteAverage || 0,
              posterUrl: m.posterUrl || '',
              backdropUrl: m.backdropUrl || m.posterUrl || '',
              overview: m.overview || '',
              genres: m.genres || []
            });
          }
          if (deduped.length > bestItems.length) {
            bestItems = deduped;
            bestUrl = res.url;
          }
          if (deduped.length >= 10) break;
        }
        if (bestItems.length >= 10) break;
      }

      return { items: bestItems, url: bestUrl };
    };

    const pageData = await fetchPage(cleanPage);
    const filtered =
      cleanPage === 1
        ? await contentRegionFilter.applyFilterWithTopUp(
            `brandspec:${brandId}:${rowId}`,
            pageData.items,
            async nextPage => (await fetchPage(nextPage)).items,
            8,
            2,
            false
          )
        : await contentRegionFilter.applyFilter(`brandspec:${brandId}:${rowId}:p${cleanPage}`, pageData.items, false);

    const payload: BrandRowPayload = {
      brandId,
      mediaType: spec.mediaType,
      rowType: 'popular',
      title: spec.title,
      items: filtered.items.slice(0, 20),
      fetchedAt: new Date().toISOString(),
      status: filtered.items.length > 0 ? 'ok' : 'unconfigured',
      source: 'tmdb',
      sourceUrl: pageData.url,
      cached: false,
      hasMore: pageData.items.length >= 12
    };

    if (filtered.items.length >= 4) {
      rowCache.set(cacheKey, { data: payload, expiry: Date.now() + BRAND_ROW_CACHE_TTL_MS });
    }
    return payload;
  }

  /**
   * Filtered OTT catalog query supporting multi-language (hi, ta, te, ml, kn, bn, mr, en, ko, ja, zh, th)
   * and sub-catalogs (anime, kdrama, jdrama, cdrama, thaidrama, asian-drama, top-rated, recent, sci-fi, thriller, action, hbo-paramount, western, indian, marvel-disney) on Streaming Hub.
   */
  async fetchOttCatalogFiltered(
    rawPlatform: string,
    mediaType: BrandRowMediaType,
    page: number = 1,
    opts?: { lang?: string; sub?: string }
  ): Promise<{ items: NormalizedMediaStub[]; sourceUrl: string }> {
    const brandId = this.resolveOttPlatformToBrandId(rawPlatform);
    const lang = (opts?.lang || '').trim().toLowerCase();
    const sub = (opts?.sub || '').trim().toLowerCase();
    const today = new Date().toISOString().split('T')[0];
    const dateField = mediaType === 'movie' ? 'primary_release_date' : 'first_air_date';

    const isIndianLang = Boolean(lang && ['hi', 'ta', 'te', 'ml', 'kn', 'bn', 'mr'].includes(lang)) || sub === 'indian';
    const providerByBrand: Record<string, { providers: string; region: string }> = {
      netflix: { providers: '8', region: isIndianLang ? 'IN' : 'US' },
      'disney-plus': { providers: '337', region: 'US' },
      'prime-video': { providers: isIndianLang ? '119' : '9|119', region: isIndianLang ? 'IN' : 'US' },
      'apple-tv': { providers: '350', region: 'US' },
      max: { providers: '1899|384', region: 'US' },
      hulu: { providers: '15', region: 'US' },
      'paramount-plus': { providers: '531|1853|2303', region: 'US' },
      peacock: { providers: '386|387', region: 'US' },
      jiohotstar: { providers: '2336|122', region: 'IN' },
      sonyliv: { providers: '237', region: 'IN' },
      zee5: { providers: '232', region: 'IN' },
      'amc-plus': { providers: '526', region: 'US' },
      shudder: { providers: '99', region: 'US' },
      starz: { providers: '43|318', region: 'US' },
      'mgm-plus': { providers: '34', region: 'US' },
      mubi: { providers: '11', region: 'US' },
      criterion: { providers: '258', region: 'US' },
      'tubi-tv': { providers: '73', region: 'US' },
      'pluto-tv': { providers: '300', region: 'US' },
      'discovery-plus': { providers: '520', region: 'US' },
      crave: { providers: '230', region: 'CA' },
      'curiosity-stream': { providers: '190', region: 'US' },
      hayu: { providers: '223', region: 'CA' },
      magellan: { providers: '551', region: 'US' },
      crunchyroll: { providers: '283', region: 'US' }
    };

    const prov = providerByBrand[brandId];
    const params: Record<string, string | number> = {
      sort_by: 'popularity.desc',
      page,
      without_genres: mediaType === 'tv' ? '99,10763,10764,10766,10767' : '99'
    };

    if (prov) {
      params.with_watch_providers = prov.providers;
      params.watch_region = prov.region;
    }

    let excludeUnreleased = true;
    if (sub === 'anime') {
      params.with_genres = '16';
      params.with_original_language = 'ja';
      params.without_genres = mediaType === 'tv' ? '10762,10764,10767,99' : '99';
    } else if (sub === 'kdrama') {
      params.with_original_language = 'ko';
      params.with_origin_country = 'KR';
      params.without_genres = '16,99,10763,10764,10766,10767,10762';
    } else if (sub === 'jdrama') {
      params.with_original_language = 'ja';
      params.with_origin_country = 'JP';
      params.without_genres = '16,99,10763,10764,10766,10767,10762';
    } else if (sub === 'cdrama') {
      params.with_original_language = 'zh';
      params.with_origin_country = 'CN|TW|HK';
      params.without_genres = '16,99,10763,10764,10766,10767,10762';
    } else if (sub === 'thaidrama') {
      params.with_original_language = 'th';
      params.with_origin_country = 'TH';
      params.without_genres = '16,99,10763,10764,10766,10767,10762';
    } else if (sub === 'asian-drama') {
      params.with_original_language = 'ko|ja|zh|th';
      params.with_origin_country = 'KR|JP|CN|TH|TW|HK';
      params.without_genres = '16,99,10763,10764,10766,10767,10762';
    } else if (sub === 'top-rated') {
      params.sort_by = 'vote_average.desc';
      params['vote_count.gte'] = 80;
    } else if (sub === 'recent') {
      params.sort_by = mediaType === 'movie' ? 'primary_release_date.desc' : 'first_air_date.desc';
      params['vote_count.gte'] = 5;
    } else if (sub === 'sci-fi') {
      params.with_genres = mediaType === 'movie' ? '878|14' : '10765';
    } else if (sub === 'thriller') {
      params.with_genres = mediaType === 'movie' ? '53|80|9648' : '80|9648';
    } else if (sub === 'action') {
      params.with_genres = mediaType === 'movie' ? '28|12' : '10759';
    } else if (sub === 'hbo-paramount') {
      params.with_networks = '49|3186|4330|3353|2076|67';
      params.without_genres = '16,99,10763,10764,10766,10767,10762';
    } else if (sub === 'western') {
      params.with_genres = '37';
      params.without_genres = '16,99,10763,10764,10766,10767,10762';
      excludeUnreleased = false;
    } else if (sub === 'indian') {
      params.with_original_language = 'hi|ta|te|ml|kn|bn|mr';
    } else if (sub === 'marvel-disney') {
      params.with_companies = '420|2|3|1';
    }

    if (lang && lang !== 'all') {
      params.with_original_language = lang;
      if (mediaType === 'tv' && ['hi', 'ta', 'te', 'ml', 'kn', 'bn', 'mr', 'ko', 'ja', 'zh', 'th'].includes(lang)) {
        params.without_genres = '16,99,10763,10764,10766,10767,10762';
      }
    }

    if (excludeUnreleased) {
      params[`${dateField}.lte`] = today;
    }

    let res = await tmdb.discoverStrict(mediaType, params);

    // If a regional sub-collection (like Prime Video Thai/C-Drama/J-Drama/K-Drama) is sparse under US watch_region,
    // top up with global origin-region results so the collection shelf is always populated.
    const isAsianRegionalSub =
      ['kdrama', 'jdrama', 'cdrama', 'thaidrama', 'asian-drama'].includes(sub) ||
      ['ko', 'ja', 'zh', 'th'].includes(lang);
    if (res.items.length < 10 && isAsianRegionalSub && params.with_watch_providers) {
      const globalParams = { ...params };
      delete globalParams.with_watch_providers;
      delete globalParams.watch_region;
      if (mediaType === 'tv') {
        globalParams.with_genres = '18';
      }
      const fallbackRes = await tmdb.discoverStrict(mediaType, globalParams);
      const seenIds = new Set(res.items.map(i => i.id));
      const combined = [...res.items, ...fallbackRes.items.filter(i => !seenIds.has(i.id))];
      res = { items: combined.slice(0, 20), url: res.url };
    }

    const isLiveActionDramaFilter =
      ['kdrama', 'jdrama', 'cdrama', 'thaidrama', 'asian-drama'].includes(sub) ||
      ['ko', 'ja', 'zh', 'th'].includes(lang);

    const items = res.items
      .filter(m => {
        if (!m.id || (!m.posterUrl && !m.backdropUrl) || titleContainsSeason(m.title)) return false;
        if (isLiveActionDramaFilter && Array.isArray(m.genres)) {
          const lower = m.genres.map(g => g.toLowerCase());
          if (lower.includes('animation') || lower.includes('anime')) return false;
        }
        return true;
      })
      .map(m => ({
        id: m.id,
        imdbId: m.imdbId,
        tmdbId: m.tmdbId,
        title: m.title,
        mediaType: m.mediaType || mediaType,
        year: m.year,
        releaseDate: m.releaseDate,
        voteAverage: m.voteAverage || 0,
        posterUrl: m.posterUrl || '',
        backdropUrl: m.backdropUrl || m.posterUrl || '',
        overview: m.overview || '',
        genres: m.genres || []
      }));

    return { items, sourceUrl: res.url };
  }

  private evaluateRowProof(items: NormalizedMediaStub[]): {
    imdbCoverage: string;
    metadataStatus: 'PASS' | 'FAIL';
    seasonViolations: number;
    missingMetaCount: number;
  } {
    const total = items.length;
    const imdbCount = items.filter(
      i => (typeof i.imdbId === 'string' && i.imdbId.startsWith('tt')) || String(i.id || '').startsWith('tt')
    ).length;
    const seasonViolations = items.filter(i => titleContainsSeason(i.title)).length;
    const missingMetaCount = items.filter(i => !i.title || (!i.posterUrl && !i.backdropUrl)).length;
    const metadataStatus: 'PASS' | 'FAIL' =
      total > 0 && seasonViolations === 0 && missingMetaCount === 0 ? 'PASS' : 'FAIL';
    return {
      imdbCoverage: `${imdbCount} of ${total} items have an imdb id`,
      metadataStatus,
      seasonViolations,
      missingMetaCount
    };
  }

  /**
   * Proof test across all configured MDBList rows, addon catalog brands, AND all anime rows
   * (Popular Anime, Top Rated Anime, Most Recent Anime, Airing Now, + genre rows)
   * for Settings -> Debug -> "Test all catalogs".
   */
  async testAllCatalogs(forceRefresh = false): Promise<{
    checkedAt: string;
    quota: Awaited<ReturnType<typeof mdblist.getQuotaStatus>>;
    results: CatalogProofEntry[];
  }> {
    const results: CatalogProofEntry[] = [];

    // 1. Anime rows proof (Popular, Top Rated, Most Recent, Airing Now, + genres)
    const animeRowKeys: AnimeRowKey[] = [
      'popular',
      'top',
      'recent',
      'airing',
      ...ANIME_GENRE_ROWS.map(g => `genre:${g}` as AnimeRowKey)
    ];

    for (const rk of animeRowKeys) {
      try {
        const animeRow = await animeCatalog.getAnimeRow(rk, forceRefresh);
        const items = animeRow.items.slice(0, 20);
        const proof = this.evaluateRowProof(items);
        const passed = items.length > 0 && proof.metadataStatus === 'PASS';
        const errorMsg =
          items.length === 0
            ? 'Row returned 0 items'
            : proof.seasonViolations > 0
            ? `${proof.seasonViolations} title(s) contain "Season N"`
            : proof.missingMetaCount > 0
            ? `${proof.missingMetaCount} item(s) missing artwork/metadata`
            : undefined;

        const animeMapping =
          rk === 'popular' || rk === 'top' || rk === 'recent'
            ? db.getBrandListRowConfig('anime', 'tv', rk) ||
              db.getBrandListRowConfig('crunchyroll', 'tv', rk)
            : null;
        const animeAudit =
          rk === 'popular' || rk === 'top' || rk === 'recent'
            ? mdblistAutoSelect.getLastAudit('anime', 'tv', rk)
            : null;

        results.push({
          kind: 'anime',
          brandId: 'anime',
          brandName: 'Anime Catalog',
          mediaType: 'tv',
          rowType: rk === 'airing' ? 'airing' : rk.startsWith('genre:') ? 'genre' : (rk as BrandRowKind),
          rowTitle: animeRow.title,
          source: animeRow.source,
          listId: animeRow.listId ?? animeMapping?.listId ?? animeRow.rowKey,
          listName: animeRow.listName || animeMapping?.listName || `${animeRow.title} (${animeRow.source})`,
          selectionMode: animeRow.selectionMode || animeMapping?.selectionMode,
          score: animeRow.score ?? animeMapping?.score,
          scoreBreakdown: animeRow.scoreBreakdown || animeMapping?.scoreBreakdown,
          selectionReason: animeRow.selectionReason || animeMapping?.reason,
          rejectedCandidates:
            animeRow.rejectedCandidates ||
            animeMapping?.rejectedCandidates ||
            animeAudit?.rejectedCandidates,
          url: animeRow.url,
          httpStatus: items.length > 0 ? 200 : null,
          itemCount: items.length,
          first5Titles: items.slice(0, 5).map(i => i.title),
          imdbCoverage: proof.imdbCoverage,
          metadataStatus: proof.metadataStatus,
          remainingRequests: null,
          cached: animeRow.cached,
          stale: false,
          status: passed ? 'PASS' : 'FAIL',
          error: errorMsg
        });
      } catch (err: any) {
        results.push({
          kind: 'anime',
          brandId: 'anime',
          brandName: 'Anime Catalog',
          mediaType: 'tv',
          rowType: rk === 'airing' ? 'airing' : rk.startsWith('genre:') ? 'genre' : (rk as BrandRowKind),
          rowTitle: rk,
          source: 'error',
          url: '',
          httpStatus: null,
          itemCount: 0,
          first5Titles: [],
          imdbCoverage: '0 of 0 items have an imdb id',
          metadataStatus: 'FAIL',
          remainingRequests: null,
          cached: false,
          stale: false,
          status: 'FAIL',
          error: err instanceof Error ? err.message : String(err)
        });
      }
    }

    // 2. TMDB Native Brand Discovery Proof (Studios, Networks, OTTs, Anime Studios, K-Drama Studios)
    const tmdbSampleTargets: Array<{ brandId: string; mediaType: BrandRowMediaType; rowType: BrandRowKind }> = [
      { brandId: 'warner-bros', mediaType: 'movie', rowType: 'popular' },
      { brandId: 'a24', mediaType: 'movie', rowType: 'top' },
      { brandId: 'hbo', mediaType: 'tv', rowType: 'popular' },
      { brandId: 'showtime', mediaType: 'tv', rowType: 'popular' },
      { brandId: 'netflix', mediaType: 'tv', rowType: 'popular' },
      { brandId: 'disney-plus', mediaType: 'movie', rowType: 'popular' },
      { brandId: 'mappa', mediaType: 'tv', rowType: 'popular' },
      { brandId: 'studio-dragon', mediaType: 'tv', rowType: 'popular' },
      { brandId: 'cj-enm', mediaType: 'movie', rowType: 'popular' }
    ];

    for (const target of tmdbSampleTargets) {
      const brand = resolveBrandDefinition(target.brandId);
      if (!brand) continue;
      const spec = FIXED_BRAND_ROWS.find(r => r.mediaType === target.mediaType && r.rowType === target.rowType);
      const rowTitle = spec?.title || `${target.rowType} ${target.mediaType}`;

      try {
        const row = await this.getBrandRow(target.brandId, target.mediaType, target.rowType, forceRefresh);
        const items = row?.items || [];
        const proof = this.evaluateRowProof(items);
        results.push({
          kind: 'tmdb',
          brandId: target.brandId,
          brandName: brand.name,
          mediaType: target.mediaType,
          rowType: target.rowType,
          rowTitle,
          source: row?.source || 'tmdb',
          listId: brand.tmdbCompanyId || brand.tmdbNetworkId || brand.tmdbWatchProviderId || null,
          listName: `TMDB Native Discover (${brand.category})`,
          url: row?.sourceUrl || '',
          httpStatus: items.length > 0 ? 200 : null,
          itemCount: items.length,
          first5Titles: items.slice(0, 5).map(i => i.title),
          imdbCoverage: proof.imdbCoverage,
          metadataStatus: proof.metadataStatus,
          remainingRequests: null,
          cached: Boolean(row?.cached),
          stale: false,
          status: items.length > 0 && proof.metadataStatus === 'PASS' ? 'PASS' : 'FAIL',
          error: items.length > 0 ? undefined : 'No items returned from TMDB'
        });
      } catch (err: any) {
        results.push({
          kind: 'tmdb',
          brandId: target.brandId,
          brandName: brand.name,
          mediaType: target.mediaType,
          rowType: target.rowType,
          rowTitle,
          source: 'tmdb',
          url: '',
          httpStatus: null,
          itemCount: 0,
          first5Titles: [],
          imdbCoverage: '0 of 0 items have an imdb id',
          metadataStatus: 'FAIL',
          remainingRequests: null,
          cached: false,
          stale: false,
          status: 'FAIL',
          error: err instanceof Error ? err.message : String(err)
        });
      }
    }

    const quota = await mdblist.getQuotaStatus(false);
    return {
      checkedAt: new Date().toISOString(),
      quota,
      results
    };
  }

  /**
   * Returns metadata for all brands grouped by category (for home screen rows & Settings picker)
   */
  getBrandsCatalog() {
    const toStub = (b: BrandDefinition) => this.toBrandStub(b);
    const studios = Object.values(BRANDS_REGISTRY)
      .filter(b => b.category === 'studio')
      .map(toStub);

    const networks = Object.values(BRANDS_REGISTRY)
      .filter(b => b.category === 'network')
      .map(toStub);

    const ott = Object.values(BRANDS_REGISTRY)
      .filter(b => b.category === 'ott')
      .map(toStub);

    const animeStudios = Object.values(BRANDS_REGISTRY)
      .filter(b => b.category === 'anime-studio')
      .map(toStub);

    const kdramaStudios = Object.values(BRANDS_REGISTRY)
      .filter(b => b.category === 'kdrama-studio')
      .map(toStub);

    return { studios, networks, ott, animeStudios, kdramaStudios };
  }

  async getCategoryHighlights(): Promise<{
    popularStudioMovies: NormalizedMediaStub[];
    popularNetworkShows: NormalizedMediaStub[];
    popularOttTitles: NormalizedMediaStub[];
  }> {
    const cacheKey = 'brands_home_highlights';
    const cached = highlightsCache.get(cacheKey);
    if (cached && Date.now() < cached.expiry) {
      return cached.data;
    }

    try {
      const [moviesPop, seriesPop, netflixColRow] = await Promise.all([
        tmdb.getPopularMovies(1),
        tmdb.getPopularSeries(1),
        customCollections.resolveOttCatalogSource('netflix', 'tv', { sub: 'popular', page: 1 }).catch(() => null)
      ]);

      const ottHighlights =
        netflixColRow?.items && netflixColRow.items.length > 0
          ? netflixColRow.items
          : (await this.getBrandRow('netflix', 'tv', 'popular', false).catch(() => null))?.items || seriesPop;

      const result = {
        popularStudioMovies: moviesPop.slice(0, 20),
        popularNetworkShows: seriesPop.slice(0, 20),
        popularOttTitles: ottHighlights.slice(0, 20)
      };

      highlightsCache.set(cacheKey, { data: result, expiry: Date.now() + BRAND_ROW_CACHE_TTL_MS });
      return result;
    } catch (e) {
      console.warn('[BrandDiscovery] Error getting category highlights:', e);
      return {
        popularStudioMovies: [],
        popularNetworkShows: [],
        popularOttTitles: []
      };
    }
  }

  private toBrandStub(b: BrandDefinition) {
    return {
      id: b.id,
      name: b.name,
      shortName: b.shortName || b.name,
      category: b.category,
      tagline: b.tagline,
      description: b.description,
      accentColor: b.accentColor,
      badgeColor: b.badgeColor,
      gradient: b.gradient,
      backdropUrl: b.backdropUrl,
      catalogMode: this.getCatalogMode(b),
      isAnimeOnly: b.isAnimeOnly
    };
  }
}

export const brandDiscoveryService = new BrandDiscoveryService();
