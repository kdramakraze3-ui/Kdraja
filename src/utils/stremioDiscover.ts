import { InstalledAddon, NormalizedMediaStub } from '../types/index.js';

export interface StremioCatalogExtraDescriptor {
  name: string;
  isRequired: boolean;
  options: string[];
  optionsLimit?: number;
}

export interface StremioDiscoverCatalog {
  key: string;
  addonId: string;
  addonName: string;
  addonLogo?: string;
  type: string;
  id: string;
  name: string;
  extras: StremioCatalogExtraDescriptor[];
  filterExtras: StremioCatalogExtraDescriptor[];
  supportsSkip: boolean;
  supportsSearch: boolean;
  requiresSearch: boolean;
  posterShape?: 'poster' | 'landscape' | 'square';
}

export interface StremioTypeOption {
  type: string;
  label: string;
  catalogCount: number;
}

export interface StremioAddonGroupOption {
  addonId: string;
  addonName: string;
  catalogCount: number;
}

const KNOWN_TYPE_ORDER: Record<string, number> = {
  movie: 1,
  series: 2,
  anime: 3,
  all: 4,
  tv: 5,
  channel: 6
};

export function formatStremioTypeLabel(type: string): string {
  const clean = String(type || '').trim().toLowerCase();
  if (!clean) return 'Other';
  if (clean === 'movie') return 'Movies';
  if (clean === 'series') return 'Series';
  if (clean === 'anime') return 'Anime';
  if (clean === 'all') return 'All Types';
  if (clean === 'tv') return 'Live TV';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function formatStremioExtraLabel(name: string): string {
  const clean = String(name || '').trim();
  if (!clean) return 'Filter';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function makeStremioCatalogKey(addonId: string, type: string, catalogId: string): string {
  return `${addonId}::${type}::${catalogId}`;
}

export function parseStremioCatalogExtras(rawCat: any): StremioCatalogExtraDescriptor[] {
  const map = new Map<string, StremioCatalogExtraDescriptor>();
  const extraRequired = new Set<string>(
    Array.isArray(rawCat?.extraRequired)
      ? rawCat.extraRequired.map((n: any) => String(n || '').trim()).filter(Boolean)
      : []
  );

  if (Array.isArray(rawCat?.extra)) {
    for (const entry of rawCat.extra) {
      if (!entry || typeof entry !== 'object') continue;
      const name = String(entry.name || '').trim();
      if (!name) continue;
      const options = Array.isArray(entry.options)
        ? entry.options.map((o: any) => String(o ?? '').trim()).filter(Boolean)
        : [];
      const isRequired = Boolean(entry.isRequired) || extraRequired.has(name);
      const optionsLimit =
        typeof entry.optionsLimit === 'number' && Number.isFinite(entry.optionsLimit)
          ? entry.optionsLimit
          : undefined;
      map.set(name, { name, isRequired, options, optionsLimit });
    }
  }

  if (Array.isArray(rawCat?.extraSupported)) {
    for (const rawName of rawCat.extraSupported) {
      const name = String(rawName || '').trim();
      if (!name || map.has(name)) continue;
      map.set(name, {
        name,
        isRequired: extraRequired.has(name),
        options: name === 'genre' && Array.isArray(rawCat?.genres)
          ? rawCat.genres.map((g: any) => String(g ?? '').trim()).filter(Boolean)
          : []
      });
    }
  }

  if (Array.isArray(rawCat?.genres) && rawCat.genres.length > 0 && !map.has('genre')) {
    map.set('genre', {
      name: 'genre',
      isRequired: extraRequired.has('genre'),
      options: rawCat.genres.map((g: any) => String(g ?? '').trim()).filter(Boolean)
    });
  }

  for (const reqName of extraRequired) {
    if (!map.has(reqName)) {
      map.set(reqName, { name: reqName, isRequired: true, options: [] });
    }
  }

  return Array.from(map.values());
}

export function collectBrowseableStremioCatalogs(
  addons: InstalledAddon[],
  options?: { includeSearchOnly?: boolean; includeDisabled?: boolean }
): StremioDiscoverCatalog[] {
  const includeSearchOnly = Boolean(options?.includeSearchOnly);
  const includeDisabled = Boolean(options?.includeDisabled);
  const results: StremioDiscoverCatalog[] = [];
  const seenKeys = new Set<string>();

  for (const addon of addons || []) {
    if (!addon || (!includeDisabled && addon.enabled === false)) continue;
    const rawCatalogs = Array.isArray(addon.manifest?.catalogs) ? addon.manifest.catalogs : [];
    const addonName = String(addon.manifest?.name || addon.id || 'Addon').trim();

    for (const rawCat of rawCatalogs) {
      if (!rawCat || typeof rawCat !== 'object') continue;
      const id = String(rawCat.id || '').trim();
      const type = String(rawCat.type || '').trim().toLowerCase();
      if (!id || !type) continue;

      const extras = parseStremioCatalogExtras(rawCat);
      const searchExtra = extras.find(e => e.name === 'search');
      const requiresSearch = Boolean(searchExtra?.isRequired);
      const hasOtherRequiredNonSearch = extras.some(e => e.name !== 'search' && e.name !== 'skip' && e.isRequired);

      if (requiresSearch && !includeSearchOnly && !hasOtherRequiredNonSearch) {
        continue;
      }

      const key = makeStremioCatalogKey(addon.id, type, id);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const filterExtras = extras.filter(
        e => e.name !== 'skip' && e.name !== 'search' && e.options.length > 0
      );
      const supportsSkip = extras.some(e => e.name === 'skip') || true;
      const supportsSearch = Boolean(searchExtra);
      const rawShape = String(rawCat.posterShape || '').toLowerCase();
      const posterShape =
        rawShape === 'landscape' || rawShape === 'square' || rawShape === 'poster'
          ? (rawShape as 'poster' | 'landscape' | 'square')
          : undefined;

      results.push({
        key,
        addonId: addon.id,
        addonName,
        addonLogo: addon.manifest?.logo,
        type,
        id,
        name: String(rawCat.name || id).trim(),
        extras,
        filterExtras,
        supportsSkip,
        supportsSearch,
        requiresSearch,
        posterShape
      });
    }
  }

  return results;
}

export function getStremioTypeOptions(catalogs: StremioDiscoverCatalog[]): StremioTypeOption[] {
  const counts = new Map<string, number>();
  for (const cat of catalogs) {
    counts.set(cat.type, (counts.get(cat.type) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort(([a], [b]) => {
      const ra = KNOWN_TYPE_ORDER[a] ?? 99;
      const rb = KNOWN_TYPE_ORDER[b] ?? 99;
      if (ra !== rb) return ra - rb;
      return a.localeCompare(b);
    })
    .map(([type, catalogCount]) => ({
      type,
      label: formatStremioTypeLabel(type),
      catalogCount
    }));
}

export function getStremioAddonOptions(
  catalogs: StremioDiscoverCatalog[],
  selectedType?: string
): StremioAddonGroupOption[] {
  const map = new Map<string, StremioAddonGroupOption>();
  for (const cat of catalogs) {
    if (selectedType && cat.type !== selectedType) continue;
    const prev = map.get(cat.addonId);
    if (prev) {
      prev.catalogCount += 1;
    } else {
      map.set(cat.addonId, {
        addonId: cat.addonId,
        addonName: cat.addonName,
        catalogCount: 1
      });
    }
  }
  return Array.from(map.values());
}

export function pickDefaultStremioType(
  typeOptions: StremioTypeOption[],
  preferredType?: string
): string {
  if (preferredType && typeOptions.some(t => t.type === preferredType)) {
    return preferredType;
  }
  if (typeOptions.some(t => t.type === 'movie')) return 'movie';
  if (typeOptions.some(t => t.type === 'series')) return 'series';
  return typeOptions[0]?.type || 'movie';
}

export function pickDefaultStremioCatalog(
  catalogs: StremioDiscoverCatalog[],
  type: string,
  preferredAddonId?: string,
  preferredCatalogId?: string
): StremioDiscoverCatalog | null {
  const matchingType = catalogs.filter(c => c.type === type);
  if (matchingType.length === 0) return null;

  if (preferredAddonId && preferredAddonId !== 'all' && preferredCatalogId) {
    const exact = matchingType.find(
      c => c.addonId === preferredAddonId && c.id === preferredCatalogId
    );
    if (exact) return exact;
  }

  if (preferredCatalogId) {
    const byCatalogId = matchingType.find(c => c.id === preferredCatalogId);
    if (byCatalogId) return byCatalogId;
  }

  if (preferredAddonId && preferredAddonId !== 'all') {
    const byAddon = matchingType.filter(c => c.addonId === preferredAddonId);
    if (byAddon.length > 0) {
      const nonRequired = byAddon.find(c => !c.filterExtras.some(e => e.isRequired));
      return nonRequired || byAddon[0];
    }
  }

  const nonGeneric = matchingType.find(
    c => !c.filterExtras.some(e => e.isRequired)
  );
  return nonGeneric || matchingType[0];
}

export function buildInitialExtraValues(catalog: StremioDiscoverCatalog | null): Record<string, string> {
  if (!catalog) return {};
  const values: Record<string, string> = {};
  for (const extra of catalog.filterExtras) {
    if (extra.isRequired && extra.options.length > 0) {
      values[extra.name] = extra.options[0];
    } else {
      values[extra.name] = '';
    }
  }
  return values;
}

export function getRequiredExtraKeys(catalog: StremioDiscoverCatalog | null): string[] {
  if (!catalog) return [];
  return catalog.filterExtras.filter(e => e.isRequired).map(e => e.name);
}

function parseReleaseYear(raw: any): number | undefined {
  if (typeof raw?.year === 'number' && Number.isFinite(raw.year) && raw.year > 1800) {
    return raw.year;
  }
  const source = String(raw?.releaseInfo || raw?.released || raw?.year || '').trim();
  const match = source.match(/(19\d{2}|20\d{2})/);
  if (!match) return undefined;
  const yr = parseInt(match[1], 10);
  return Number.isFinite(yr) ? yr : undefined;
}

function extractTmdbNumericId(raw: any): number | undefined {
  if (typeof raw?.tmdbId === 'number' && Number.isFinite(raw.tmdbId) && raw.tmdbId > 0) {
    return raw.tmdbId;
  }
  const candidates = [raw?.id, raw?.tmdb_id, raw?.poster, raw?.nativePoster, raw?.background, raw?.backdrop];
  for (const c of candidates) {
    if (!c) continue;
    const str = String(c).trim();
    const prefixMatch = str.match(/^(?:tmdb:|tmdb-(?:movie|tv)-)(\d+)$/i);
    if (prefixMatch) {
      const n = parseInt(prefixMatch[1], 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
    const queryMatch = str.match(/[?&]tmdb=(\d+)/i);
    if (queryMatch) {
      const n = parseInt(queryMatch[1], 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
    const urlMatch = str.match(/\/(?:movie|series|tv)\/(\d+)(?:\.[a-z0-9]+)?(?:\?|$)/i);
    if (urlMatch) {
      const n = parseInt(urlMatch[1], 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return undefined;
}

export function normalizeStremioCatalogItem(
  raw: any,
  catalogType: string,
  catalogShape?: 'poster' | 'landscape' | 'square'
): NormalizedMediaStub | null {
  if (!raw || typeof raw !== 'object') return null;
  const rawName = String(raw.name || raw.title || '').trim();
  const rawId = String(raw.id || raw.imdb_id || raw.tmdbId || '').trim();
  if (!rawName && !rawId) return null;

  const yearMatch = rawName.match(/\((\d{4})\)\s*$/);
  const title = yearMatch ? rawName.replace(/\s*\(\d{4}\)\s*$/, '').trim() : rawName || rawId;

  const effectiveRawType = String(raw.type || catalogType || 'movie').toLowerCase();
  const mediaType: 'movie' | 'tv' =
    effectiveRawType === 'movie'
      ? 'movie'
      : 'tv';

  const imdbId =
    typeof raw.imdb_id === 'string' && /^tt\d+/i.test(raw.imdb_id)
      ? raw.imdb_id.trim()
      : /^tt\d+/i.test(rawId)
      ? rawId.split(':')[0].trim()
      : undefined;

  const tmdbId = extractTmdbNumericId(raw);

  const poster = String(raw.poster || raw.posterUrl || '').trim();
  const landscapePoster = String(raw.landscapePoster || '').trim();
  const background = String(raw.background || raw.backdrop || raw.backdropUrl || '').trim();
  const metahubPoster = imdbId ? `https://images.metahub.space/poster/medium/${imdbId}/img` : '';
  const metahubBackdrop = imdbId ? `https://images.metahub.space/background/medium/${imdbId}/img` : '';

  const effectivePoster =
    poster ||
    (catalogShape === 'landscape' ? landscapePoster || background : '') ||
    metahubPoster ||
    background;
  const effectiveBackdrop =
    landscapePoster ||
    background ||
    metahubBackdrop ||
    poster;

  const rawRating = raw.imdbRating ?? raw.voteAverage;
  const parsedRating =
    typeof rawRating === 'number'
      ? rawRating
      : typeof rawRating === 'string'
      ? parseFloat(rawRating)
      : 0;
  const voteAverage = Number.isFinite(parsedRating) ? parsedRating : 0;

  const genres = Array.isArray(raw.genres)
    ? raw.genres.map((g: any) => String(g).trim()).filter(Boolean)
    : Array.isArray(raw.genre)
    ? raw.genre.map((g: any) => String(g).trim()).filter(Boolean)
    : undefined;

  const normalizedId = rawId || (tmdbId ? `tmdb-${mediaType}-${tmdbId}` : `${mediaType}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);

  const isDirectPoster = (url: string) =>
    Boolean(url && !url.includes('/api/poster/') && !/(?:postersplus|pictorium|xperience-app\.com)/i.test(url));
  const rawNativePoster = String(raw.nativePoster || '').trim();
  const directNativePoster = isDirectPoster(rawNativePoster)
    ? rawNativePoster
    : isDirectPoster(poster)
    ? poster
    : metahubPoster || '';

  return {
    id: normalizedId,
    tmdbId,
    imdbId,
    title,
    mediaType,
    year: parseReleaseYear(raw) ?? (yearMatch ? parseInt(yearMatch[1], 10) : undefined),
    voteAverage,
    posterUrl: effectivePoster,
    nativePosterUrl: directNativePoster || undefined,
    backdropUrl: effectiveBackdrop,
    nativeBackdropUrl: landscapePoster || background || undefined,
    logoUrl: typeof raw.logo === 'string' && raw.logo.trim() ? raw.logo.trim() : undefined,
    overview: typeof raw.description === 'string' ? raw.description.trim() : typeof raw.overview === 'string' ? raw.overview.trim() : undefined,
    genres
  };
}

export function mergeUniqueMediaStubs(
  existing: NormalizedMediaStub[],
  incoming: NormalizedMediaStub[]
): { items: NormalizedMediaStub[]; addedCount: number } {
  const seen = new Set(existing.map(item => `${item.mediaType}:${item.id}`));
  const next = [...existing];
  let addedCount = 0;

  for (const item of incoming) {
    const key = `${item.mediaType}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    next.push(item);
    addedCount += 1;
  }

  return { items: next, addedCount };
}
