import { NormalizedMediaStub } from './index.js';

export type BrandCategory = 'studio' | 'network' | 'ott' | 'anime-studio' | 'kdrama-studio';

export type BrandRowMediaType = 'movie' | 'tv';
export type BrandRowKind = 'popular' | 'top' | 'recent';

export interface BrandRowSpec {
  id: string;
  mediaType: BrandRowMediaType;
  rowType: BrandRowKind;
  title: string;
}

export const BRAND_ROW_SPECS: BrandRowSpec[] = [
  { id: 'popular-movie', mediaType: 'movie', rowType: 'popular', title: 'Popular Movies' },
  { id: 'top-movie', mediaType: 'movie', rowType: 'top', title: 'Top Rated Movies' },
  { id: 'recent-movie', mediaType: 'movie', rowType: 'recent', title: 'Most Recent Movies' },
  { id: 'popular-tv', mediaType: 'tv', rowType: 'popular', title: 'Popular Series' },
  { id: 'top-tv', mediaType: 'tv', rowType: 'top', title: 'Top Rated Series' },
  { id: 'recent-tv', mediaType: 'tv', rowType: 'recent', title: 'Most Recent Series' }
];

export interface BrandStub {
  id: string;
  name: string;
  shortName: string;
  category: BrandCategory;
  tagline: string;
  description: string;
  accentColor: string;
  badgeColor: string;
  gradient: string;
  backdropUrl: string;
  catalogMode?: 'tmdb' | 'addon' | 'mdblist';
  isAnimeOnly?: boolean;
  itemCount?: number;
}

export interface BrandCatalogResponse {
  studios: BrandStub[];
  networks: BrandStub[];
  ott: BrandStub[];
  animeStudios: BrandStub[];
  kdramaStudios: BrandStub[];
}

export interface BrandSpecialtyRowMeta {
  id: string;
  mediaType: BrandRowMediaType;
  title: string;
  subtitle?: string;
  badge?: string;
}

export interface BrandMetaResponse {
  id: string;
  name: string;
  shortName: string;
  category: BrandCategory;
  tagline: string;
  accentColor: string;
  gradient: string;
  backdropUrl: string;
  addonProviderCode?: string;
  catalogMode?: 'tmdb' | 'addon' | 'mdblist';
  isAnimeOnly?: boolean;
  defaultMediaType: 'movie' | 'tv' | 'both';
  useCollectionRows?: boolean;
  specialtyRows?: BrandSpecialtyRowMeta[];
}

export interface MdbListScoreBreakdown {
  brandMatch: number;
  mediaTypeMatch: number;
  likesScore: number;
  itemCountScore: number;
  recencyScore: number;
  intentMatch: number;
  penalty: number;
  total: number;
}

export interface MdbListRejectedCandidate {
  listId: number;
  listName: string;
  userName?: string;
  mediaType: string;
  items: number;
  likes: number;
  score: number;
  reason: string;
  queryMatched?: string;
}

export interface BrandRowResponse {
  brandId: string;
  mediaType: BrandRowMediaType;
  rowType: BrandRowKind;
  title: string;
  items: NormalizedMediaStub[];
  fetchedAt: string | null;
  status?: 'ok' | 'unconfigured' | 'error';
  source: 'tmdb' | 'tvdb' | 'addon' | 'mdblist' | 'scplus' | 'kitsu' | 'tvmaze' | 'unconfigured';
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
  mediaType?: BrandRowMediaType;
  rowType:
    | 'popular'
    | 'top'
    | 'recent'
    | 'top10'
    | 'most-liked'
    | 'trending'
    | 'top-rated'
    | 'latest'
    | 'movies'
    | 'series'
    | 'originals'
    | 'genre';
  items: NormalizedMediaStub[];
  fetchedAt?: string | null;
  status?: 'ok' | 'unconfigured' | 'error';
  source?: 'tmdb' | 'tvdb' | 'addon' | 'mdblist' | 'scplus' | 'kitsu' | 'tvmaze' | 'unconfigured';
  sourceUrl?: string;
  totalAvailable?: number;
  listId?: number;
  listName?: string;
  selectionMode?: 'auto' | 'manual';
  score?: number;
  reason?: string;
  stale?: boolean;
  error?: string;
}

export interface BrandDiscoveryResponse {
  brand: BrandMetaResponse & { description?: string; badgeColor?: string };
  rows: BrandDiscoveryRow[];
  lastUpdated: string | null;
}

export interface BrandCategoryHighlights {
  popularStudioMovies: NormalizedMediaStub[];
  popularNetworkShows: NormalizedMediaStub[];
  popularOttTitles: NormalizedMediaStub[];
}

export interface BrandListRowMapping {
  brandId: string;
  mediaType: BrandRowMediaType;
  rowType: BrandRowKind;
  listIdentifier: string;
  listId?: number;
  listName: string;
  userName?: string;
  slug?: string;
  mediaKind?: 'movie' | 'show' | 'mixed';
  itemsCount?: number;
  likes?: number;
  updatedAt?: string;
  configuredAt: string;
  selectionMode?: 'auto' | 'manual';
  score?: number;
  scoreBreakdown?: MdbListScoreBreakdown;
  reason?: string;
  rejectedCandidates?: MdbListRejectedCandidate[];
  expiresAt?: string;
  lastFailedAt?: string;
  failureReason?: string;
}

export interface MdbListQuotaStatus {
  configured: boolean;
  dailyLimit: number | null;
  remaining: number | null;
  used: number | null;
  resetAt: string | null;
  plan?: string | null;
  username?: string | null;
  lastCheckedAt: string | null;
  rateLimited: boolean;
  lastError?: string | null;
}

export interface MdbListPublicListInfo {
  id: number;
  userId?: number;
  userName: string;
  name: string;
  slug: string;
  description: string;
  mediaType: 'movie' | 'show' | 'mixed';
  items: number;
  likes: number;
  updatedAt?: string | null;
  listIdentifier: string;
  autoSuggestScore?: number;
  isSuggested?: boolean;
  suggestReason?: string;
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
  imdbCoverage?: string;
  metadataStatus?: 'PASS' | 'FAIL';
  remainingRequests: number | null;
  cached: boolean;
  stale: boolean;
  status: 'PASS' | 'FAIL';
  error?: string;
}

export interface CatalogProofResponse {
  checkedAt: string;
  quota: MdbListQuotaStatus;
  results: CatalogProofEntry[];
}
