export type SortOption =
  | 'default'
  | 'newest'
  | 'oldest'
  | 'rating'
  | 'popular'
  | 'az'
  | 'za';

export interface SortOptionConfig {
  id: SortOption;
  label: string;
  shortLabel: string;
}

export const SORT_OPTIONS: SortOptionConfig[] = [
  { id: 'default', label: 'Default Order', shortLabel: 'Default' },
  { id: 'newest', label: 'Newest First', shortLabel: 'Newest' },
  { id: 'oldest', label: 'Oldest First', shortLabel: 'Oldest' },
  { id: 'rating', label: 'Top Rated', shortLabel: 'Top Rated' },
  { id: 'popular', label: 'Most Popular', shortLabel: 'Popular' },
  { id: 'az', label: 'A–Z', shortLabel: 'A–Z' },
  { id: 'za', label: 'Z–A', shortLabel: 'Z–A' }
];

export interface CatalogSortableItem {
  id: string | number;
  title?: string;
  name?: string;
  releaseDate?: string;
  release_date?: string;
  first_air_date?: string;
  year?: number;
  voteAverage?: number;
  vote_average?: number;
  popularity?: number;
}

function getSortableDate(item: CatalogSortableItem): string {
  const raw = item.release_date || item.first_air_date || item.releaseDate || '';
  if (raw && raw.trim()) return raw.trim();
  if (typeof item.year === 'number' && Number.isFinite(item.year) && item.year > 0) {
    return `${item.year}-01-01`;
  }
  return '';
}

function getSortableTitle(item: CatalogSortableItem): string {
  return (item.title || item.name || '').trim();
}

function getSortableRating(item: CatalogSortableItem): number | null {
  const raw = item.vote_average ?? item.voteAverage;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return raw;
  }
  return null;
}

function getSortablePopularity(item: CatalogSortableItem): number | null {
  if (typeof item.popularity === 'number' && Number.isFinite(item.popularity)) {
    return item.popularity;
  }
  return null;
}

/**
 * Pure local sort over fetched catalog results.
 * Never mutates the original array; missing dates, ratings, or popularity safely trail behind populated values.
 */
export function sortCatalog<T extends CatalogSortableItem>(
  items: readonly T[],
  sort: SortOption
): T[] {
  const result = [...items];

  if (sort === 'default') {
    return result;
  }

  switch (sort) {
    case 'newest':
      return result.sort((a, b) => {
        const da = getSortableDate(a);
        const db = getSortableDate(b);
        if (!da && !db) return 0;
        if (!da) return 1;
        if (!db) return -1;
        return db.localeCompare(da);
      });

    case 'oldest':
      return result.sort((a, b) => {
        const da = getSortableDate(a);
        const db = getSortableDate(b);
        if (!da && !db) return 0;
        if (!da) return 1;
        if (!db) return -1;
        return da.localeCompare(db);
      });

    case 'rating':
      return result.sort((a, b) => {
        const ra = getSortableRating(a);
        const rb = getSortableRating(b);
        if (ra === null && rb === null) return 0;
        if (ra === null) return 1;
        if (rb === null) return -1;
        return rb - ra;
      });

    case 'popular':
      return result.sort((a, b) => {
        const pa = getSortablePopularity(a);
        const pb = getSortablePopularity(b);
        if (pa === null && pb === null) return 0;
        if (pa === null) return 1;
        if (pb === null) return -1;
        return pb - pa;
      });

    case 'az':
      return result.sort((a, b) => {
        const ta = getSortableTitle(a);
        const tb = getSortableTitle(b);
        if (!ta && !tb) return 0;
        if (!ta) return 1;
        if (!tb) return -1;
        return ta.localeCompare(tb, undefined, { sensitivity: 'base' });
      });

    case 'za':
      return result.sort((a, b) => {
        const ta = getSortableTitle(a);
        const tb = getSortableTitle(b);
        if (!ta && !tb) return 0;
        if (!ta) return 1;
        if (!tb) return -1;
        return tb.localeCompare(ta, undefined, { sensitivity: 'base' });
      });

    default:
      return result;
  }
}
