import { NormalizedMediaStub } from '../types/index.js';
import { BrandRowKind, BrandRowMediaType, BrandRowResponse } from '../types/brands.js';

export const BRAND_ROW_STALE_MS = 15 * 60 * 1000; // 15 minutes
export const MDBLIST_ROW_STALE_MS = 6 * 60 * 60 * 1000; // 6 hours

export interface CachedBrandRowEntry {
  brandId: string;
  mediaType: BrandRowMediaType;
  rowType: BrandRowKind;
  items: NormalizedMediaStub[];
  fetchedAt: string;
  source: 'tmdb' | 'tvdb' | 'addon' | 'mdblist' | 'scplus' | 'kitsu' | 'tvmaze' | 'unconfigured';
  sourceUrl: string;
  listName?: string;
  stale?: boolean;
}

const STORAGE_PREFIX = 'pineapple_brand_row_v5:';
const memoryCache = new Map<string, CachedBrandRowEntry>();

export function buildBrandRowCacheKey(
  brandId: string,
  mediaType: BrandRowMediaType,
  rowType: BrandRowKind
): string {
  return `${brandId}:${mediaType}:${rowType}`;
}

export function getCachedBrandRow(
  brandId: string,
  mediaType: BrandRowMediaType,
  rowType: BrandRowKind
): CachedBrandRowEntry | null {
  const key = buildBrandRowCacheKey(brandId, mediaType, rowType);
  const inMem = memoryCache.get(key);
  if (inMem) return inMem;

  try {
    const raw = sessionStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedBrandRowEntry;
    if (
      parsed &&
      parsed.brandId === brandId &&
      parsed.mediaType === mediaType &&
      parsed.rowType === rowType &&
      Array.isArray(parsed.items) &&
      parsed.items.length > 0 &&
      typeof parsed.fetchedAt === 'string' &&
      parsed.fetchedAt.length > 0
    ) {
      memoryCache.set(key, parsed);
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export function setCachedBrandRow(row: BrandRowResponse): CachedBrandRowEntry | null {
  if (
    row.status === 'unconfigured' ||
    row.status === 'error' ||
    !row.fetchedAt ||
    !Array.isArray(row.items) ||
    row.items.length === 0
  ) {
    return null;
  }

  const key = buildBrandRowCacheKey(row.brandId, row.mediaType, row.rowType);
  const entry: CachedBrandRowEntry = {
    brandId: row.brandId,
    mediaType: row.mediaType,
    rowType: row.rowType,
    items: row.items,
    fetchedAt: row.fetchedAt,
    source: row.source,
    sourceUrl: row.sourceUrl,
    listName: row.listName,
    stale: row.stale
  };
  memoryCache.set(key, entry);
  try {
    sessionStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
  return entry;
}

export function clearCachedBrandRow(
  brandId?: string,
  mediaType?: BrandRowMediaType,
  rowType?: BrandRowKind
): void {
  if (brandId && mediaType && rowType) {
    const key = buildBrandRowCacheKey(brandId, mediaType, rowType);
    memoryCache.delete(key);
    try {
      sessionStorage.removeItem(`${STORAGE_PREFIX}${key}`);
    } catch {
      // ignore
    }
    return;
  }
  memoryCache.clear();
  try {
    const keys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) keys.push(k);
    }
    keys.forEach(k => sessionStorage.removeItem(k));
  } catch {
    // ignore
  }
}

export function isBrandRowStale(
  fetchedAtIso: string,
  source: CachedBrandRowEntry['source'] = 'addon',
  nowMs: number = Date.now()
): boolean {
  const ts = Date.parse(fetchedAtIso);
  if (Number.isNaN(ts)) return true;
  const ttl =
    source === 'mdblist' || source === 'scplus' || source === 'kitsu' || source === 'tvmaze'
      ? MDBLIST_ROW_STALE_MS
      : BRAND_ROW_STALE_MS;
  return nowMs - ts >= ttl;
}

export function formatRelativeAge(isoTimestamp: string, nowMs: number): string {
  const ts = Date.parse(isoTimestamp);
  if (Number.isNaN(ts)) return 'just now';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 45) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function formatRowStatusText(
  fetchedAt: string | null,
  error: string | null,
  nowMs: number,
  itemCount: number = 0
): string | null {
  if (error) {
    if (fetchedAt && itemCount > 0) {
      return `Couldn't refresh · Last updated ${formatRelativeAge(fetchedAt, nowMs)}`;
    }
    return null;
  }
  if (!fetchedAt || itemCount === 0) return null;
  return `Updated ${formatRelativeAge(fetchedAt, nowMs)}`;
}
