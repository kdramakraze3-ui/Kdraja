import { NormalizedMediaStub, TrackingRecord } from '../types/index.js';

export type CatalogFormatFilter = 'all' | 'movie' | 'tv';
export type CatalogWatchStatusFilter = 'all' | 'unwatched' | 'watchlist' | 'watched';

export interface CatalogFilterState {
  query: string;
  format: CatalogFormatFilter;
  genre: string;
  minRating: number;
  yearFilter: string; // 'all' | '2020s' | '2010s' | 'classic' | 'YYYY'
  watchStatus: CatalogWatchStatusFilter;
}

export const DEFAULT_CATALOG_FILTERS: CatalogFilterState = {
  query: '',
  format: 'all',
  genre: 'All',
  minRating: 0,
  yearFilter: 'all',
  watchStatus: 'all',
};

export interface ExtractedCatalogFilterOptions {
  formats: Array<'movie' | 'tv'>;
  genres: string[];
  years: number[];
  hasRatings: boolean;
}

export function extractCatalogFilterOptions(items: NormalizedMediaStub[]): ExtractedCatalogFilterOptions {
  const formatSet = new Set<'movie' | 'tv'>();
  const genreSet = new Set<string>();
  const yearSet = new Set<number>();
  let hasRatings = false;

  for (const item of items) {
    if (!item) continue;
    if (item.mediaType === 'movie' || item.mediaType === 'tv') {
      formatSet.add(item.mediaType);
    }
    if (Array.isArray(item.genres)) {
      for (const rawGenre of item.genres) {
        const clean = String(rawGenre || '').trim();
        if (clean) genreSet.add(clean);
      }
    }
    if (typeof item.year === 'number' && Number.isFinite(item.year) && item.year >= 1900) {
      yearSet.add(item.year);
    }
    if (typeof item.voteAverage === 'number' && item.voteAverage > 0) {
      hasRatings = true;
    }
  }

  return {
    formats: Array.from(formatSet),
    genres: Array.from(genreSet).sort((a, b) => a.localeCompare(b)),
    years: Array.from(yearSet).sort((a, b) => b - a),
    hasRatings,
  };
}

function matchesYearFilter(year: number | undefined, yearFilter: string): boolean {
  if (!yearFilter || yearFilter === 'all') return true;
  if (!year || !Number.isFinite(year)) return false;
  if (yearFilter === '2020s') return year >= 2020;
  if (yearFilter === '2010s') return year >= 2010 && year <= 2019;
  if (yearFilter === 'classic') return year < 2010;
  const exact = parseInt(yearFilter, 10);
  if (Number.isFinite(exact)) return year === exact;
  return true;
}

export function filterCatalogItems(
  items: NormalizedMediaStub[],
  filters: CatalogFilterState,
  trackingMap: Record<string, TrackingRecord> = {},
  options?: { skipGenreCheck?: boolean }
): NormalizedMediaStub[] {
  const q = filters.query.trim().toLowerCase();
  const activeGenre = !options?.skipGenreCheck && filters.genre && filters.genre !== 'All'
    ? filters.genre.trim().toLowerCase()
    : '';

  return items.filter(item => {
    if (!item) return false;

    if (filters.format !== 'all' && item.mediaType !== filters.format) {
      return false;
    }

    if (activeGenre) {
      const genres = Array.isArray(item.genres)
        ? item.genres.map(g => String(g).trim().toLowerCase())
        : [];
      if (!genres.some(g => g === activeGenre || g.includes(activeGenre))) {
        return false;
      }
    }

    if (filters.minRating > 0 && (item.voteAverage || 0) < filters.minRating) {
      return false;
    }

    if (!matchesYearFilter(item.year, filters.yearFilter)) {
      return false;
    }

    if (filters.watchStatus !== 'all') {
      const record = trackingMap[item.id];
      const status = record?.status;
      if (filters.watchStatus === 'watched' && status !== 'watched') return false;
      if (filters.watchStatus === 'watchlist' && status !== 'plan_to_watch') return false;
      if (filters.watchStatus === 'unwatched' && status === 'watched') return false;
    }

    if (q) {
      const titleMatch = (item.title || '').toLowerCase().includes(q);
      const overviewMatch = (item.overview || '').toLowerCase().includes(q);
      const genreMatch = (item.genres || []).some(g => g.toLowerCase().includes(q));
      const yearMatch = String(item.year || '').includes(q);
      const taglineMatch = (item.tagline || '').toLowerCase().includes(q);
      if (!titleMatch && !overviewMatch && !genreMatch && !yearMatch && !taglineMatch) {
        return false;
      }
    }

    return true;
  });
}

export function countActiveCatalogFilters(filters: CatalogFilterState): number {
  let count = 0;
  if (filters.query.trim()) count += 1;
  if (filters.format !== 'all') count += 1;
  if (filters.genre && filters.genre !== 'All') count += 1;
  if (filters.minRating > 0) count += 1;
  if (filters.yearFilter && filters.yearFilter !== 'all') count += 1;
  if (filters.watchStatus !== 'all') count += 1;
  return count;
}
