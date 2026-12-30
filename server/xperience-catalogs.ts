import {
  addonService,
  BINGECAT_ADDON_ID,
  BINGECAT_BASE_URL,
  BINGECAT_MANIFEST_URL,
  XPERIENCE_ADDON_ID,
  XPERIENCE_BASE_URL,
  XPERIENCE_MANIFEST_URL
} from './addons.js';
import { NormalizedMediaStub } from './types.js';

export type XperienceCatalogGroupId =
  | 'featured'
  | 'bingecat'
  | 'streaming'
  | 'genres'
  | 'studios'
  | 'networks'
  | 'anime'
  | 'awards'
  | 'themed'
  | 'decades'
  | 'world'
  | 'creators'
  | 'collections';

export interface XperienceCatalogDescriptor {
  id: string;
  type: 'movie' | 'series';
  rawType?: 'movie' | 'series' | 'all';
  addonId?: string;
  name: string;
  description?: string;
  group: XperienceCatalogGroupId;
  groupLabel: string;
  genres: string[];
  requiresGenre: boolean;
  requiresSearch: boolean;
  supportsSkip: boolean;
  isHomeCatalog: boolean;
  showInHome?: boolean;
  manifestOrder: number;
  genre?: string | null;
  widgetId?: string;
}

export function isBecauseYouWatchedCatalog(
  c: Pick<XperienceCatalogDescriptor, 'id' | 'name' | 'addonId'>
): boolean {
  const isBingecat = c.addonId === BINGECAT_ADDON_ID || /^aicat_/i.test(c.id);
  if (!isBingecat) return false;
  return /^aicat_because_watched_home_/i.test(c.id) || /^because\s+you\s+watched\b/i.test((c.name || '').trim());
}

export interface XperienceCollectionSearchHit {
  id: string;
  type: 'movie' | 'series';
  name: string;
  posterUrl: string;
  description: string;
  itemCountLabel?: string;
}

const GROUP_LABELS: Record<XperienceCatalogGroupId, string> = {
  featured: 'Trending & Featured',
  bingecat: 'Bingecat AI',
  streaming: 'Streaming Platforms',
  genres: 'Genres',
  studios: 'Studios',
  networks: 'TV Networks',
  anime: 'Anime & MAL',
  awards: 'Awards & Honors',
  themed: 'Themed & Seasonal',
  decades: 'Decades & Eras',
  world: 'World Cinema',
  creators: 'Directors & Actors',
  collections: 'Collections & Franchises'
};

function classifyCatalogGroup(id: string): XperienceCatalogGroupId {
  const lower = id.toLowerCase();
  if (
    lower.startsWith('collection_') ||
    lower.startsWith('tv_collection_') ||
    lower.startsWith('franchise_')
  ) {
    return 'collections';
  }
  if (lower.startsWith('streaming_') || lower.startsWith('fp_') || lower.startsWith('kb_')) {
    return 'streaming';
  }
  if (lower.startsWith('genre_') || lower === 'discover_all_movies' || lower === 'discover_all_series') {
    return 'genres';
  }
  if (lower.startsWith('studio_')) return 'studios';
  if (lower.startsWith('network_')) return 'networks';
  if (lower.startsWith('anime_') || lower.startsWith('mal_')) return 'anime';
  if (lower.startsWith('awards_')) return 'awards';
  if (lower.startsWith('decade_') || lower.startsWith('era_')) return 'decades';
  if (lower.startsWith('world_')) return 'world';
  if (lower.startsWith('director_') || lower.startsWith('actor_')) return 'creators';
  if (lower.startsWith('themed_') || lower.startsWith('kids_') || lower.startsWith('runtime_')) {
    return 'themed';
  }
  return 'featured';
}

function getActiveXperienceBaseUrl(): string {
  const installed = addonService
    .getInstalledAddons()
    .find(a => a.enabled && (a.id === XPERIENCE_ADDON_ID || a.manifestUrl?.includes('xperience-app.com')));
  const manifestUrl = installed?.manifestUrl || XPERIENCE_MANIFEST_URL;
  return manifestUrl.replace(/\/manifest\.json.*$/, '') || XPERIENCE_BASE_URL;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 7000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; PineappleCompanion/3.7)',
        Accept: 'application/json',
        'Cache-Control': 'no-cache'
      }
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractTmdbIdFromMeta(m: any): number | undefined {
  if (typeof m?.tmdbId === 'number' && Number.isFinite(m.tmdbId) && m.tmdbId > 0) {
    return m.tmdbId;
  }
  if (typeof m?.id === 'string' && /^tmdb:(?:movie|tv|series):(\d+)/i.test(m.id)) {
    return Number(m.id.match(/^tmdb:(?:movie|tv|series):(\d+)/i)?.[1]);
  }
  if (typeof m?.poster === 'string') {
    const match = m.poster.match(/[?&]tmdb=(\d+)/i);
    if (match?.[1]) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return undefined;
}

function extractImdbIdFromMeta(m: any): string | undefined {
  if (typeof m?.imdb_id === 'string' && /^tt\d+$/i.test(m.imdb_id.trim())) {
    return m.imdb_id.trim();
  }
  if (typeof m?.imdbId === 'string' && /^tt\d+$/i.test(m.imdbId.trim())) {
    return m.imdbId.trim();
  }
  if (typeof m?.id === 'string' && /^tt\d+$/i.test(m.id.trim())) {
    return m.id.trim();
  }
  return undefined;
}

function isUsableExternalImage(url: unknown): url is string {
  return (
    typeof url === 'string' &&
    url.startsWith('http') &&
    !url.includes('xperience-app.com/manifest/') &&
    !url.includes('pictorium.duckdns.org')
  );
}

function normalizeXperienceMetaItem(
  m: any,
  fallbackType: 'movie' | 'series',
  rank?: number,
  allowPerItemType = false
): NormalizedMediaStub | null {
  if (!m || typeof m !== 'object') return null;
  const title = String(m.name || m.title || '').trim();
  if (!title) return null;

  const itemTypeHint =
    allowPerItemType && (m.type === 'series' || m.type === 'movie')
      ? m.type
      : fallbackType;
  const mediaType: 'movie' | 'tv' = itemTypeHint === 'series' ? 'tv' : 'movie';
  const tmdbId = extractTmdbIdFromMeta(m);
  const imdbId = extractImdbIdFromMeta(m);
  const id = tmdbId
    ? `tmdb-${mediaType}-${tmdbId}`
    : imdbId || String(m.id || `xp-${mediaType}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);

  const posterUrl = isUsableExternalImage(m.posterFallback)
    ? m.posterFallback
    : isUsableExternalImage(m.poster)
    ? m.poster
    : imdbId
    ? `https://images.metahub.space/poster/medium/${imdbId}/img`
    : '';

  const backdropUrl = isUsableExternalImage(m.background)
    ? m.background
    : isUsableExternalImage(m.landscapePoster)
    ? m.landscapePoster
    : isUsableExternalImage(m.backdrop)
    ? m.backdrop
    : posterUrl;

  const rawRelease =
    typeof m.release_date === 'string' && m.release_date.trim()
      ? m.release_date.trim()
      : typeof m.first_air_date === 'string' && m.first_air_date.trim()
      ? m.first_air_date.trim()
      : typeof m.released === 'string' && m.released.trim()
      ? m.released.trim()
      : '';
  const releaseDate = rawRelease ? rawRelease.slice(0, 10) : undefined;
  const yearMatch = String(m.releaseInfo || rawRelease || m.year || '').match(/\b(19\d{2}|20\d{2})\b/);
  const year = yearMatch ? Number(yearMatch[1]) : undefined;
  const voteAverage = parseFloat(String(m.imdbRating ?? m.vote_average ?? m.voteAverage ?? 0)) || 0;
  const rawPopularity = typeof m.popularity === 'number' && Number.isFinite(m.popularity)
    ? m.popularity
    : typeof m.popularity === 'string' && m.popularity.trim() !== '' && Number.isFinite(Number(m.popularity))
    ? Number(m.popularity)
    : undefined;

  return {
    id,
    tmdbId,
    imdbId,
    title,
    mediaType,
    metadataAuthority: 'xperience',
    year,
    voteAverage,
    posterUrl,
    backdropUrl,
    logoUrl: isUsableExternalImage(m.logo) ? m.logo : undefined,
    overview: typeof m.description === 'string' ? m.description : typeof m.overview === 'string' ? m.overview : '',
    genres: Array.isArray(m.genres) ? m.genres.filter((g: any) => typeof g === 'string') : [],
    releaseDate,
    ...(rawPopularity !== undefined ? { popularity: rawPopularity } : {}),
    rank
  };
}

class XperienceCatalogsService {
  private manifestCache: { catalogs: XperienceCatalogDescriptor[]; fetchedAt: number } | null = null;
  private manifestInFlight: Promise<XperienceCatalogDescriptor[]> | null = null;
  private catalogItemsCache = new Map<string, { items: NormalizedMediaStub[]; hasMore: boolean; expiry: number }>();
  private catalogItemsInFlight = new Map<string, Promise<{ items: NormalizedMediaStub[]; hasMore: boolean }>>();
  private searchCache = new Map<string, { items: XperienceCollectionSearchHit[]; expiry: number }>();
  private collectionMetaCache = new Map<string, { collection: any; expiry: number }>();

  private readonly MANIFEST_TTL_MS = 30 * 1000;
  private readonly CATALOG_TTL_MS = 2 * 60 * 1000;

  clearCatalogCache() {
    this.manifestCache = null;
    this.catalogItemsCache.clear();
  }

  async getManifestCatalogs(forceRefresh = false): Promise<XperienceCatalogDescriptor[]> {
    if (!forceRefresh && this.manifestCache && Date.now() - this.manifestCache.fetchedAt < this.MANIFEST_TTL_MS) {
      return this.manifestCache.catalogs;
    }
    if (!forceRefresh && this.manifestInFlight) {
      return this.manifestInFlight;
    }

    const load = async (): Promise<XperienceCatalogDescriptor[]> => {
      const baseUrl = getActiveXperienceBaseUrl();
      const bingecatInstalled = addonService
        .getInstalledAddons()
        .find(a => a.id === BINGECAT_ADDON_ID || a.manifestUrl?.includes('bingecat.com/stremio/'));
      const bingecatEnabled = bingecatInstalled ? bingecatInstalled.enabled !== false : true;
      const bingecatManifestUrl = bingecatInstalled?.manifestUrl || BINGECAT_MANIFEST_URL;

      const [rawXp, rawBc] = await Promise.all([
        fetchJsonWithTimeout<{ catalogs?: any[] }>(`${baseUrl}/manifest.json`, 7500),
        bingecatEnabled
          ? fetchJsonWithTimeout<{ catalogs?: any[] }>(bingecatManifestUrl, 7500)
          : Promise.resolve(null)
      ]);

      const rawXperienceCatalogs = Array.isArray(rawXp?.catalogs) && rawXp.catalogs.length > 0
        ? rawXp.catalogs
        : addonService.getFinalMetaAddon()?.manifest?.catalogs || [];

      const rawBingecatCatalogs = bingecatEnabled
        ? (Array.isArray(rawBc?.catalogs) && rawBc.catalogs.length > 0
            ? rawBc.catalogs
            : bingecatInstalled?.manifest?.catalogs || [])
        : [];

      const seen = new Set<string>();
      const descriptors: XperienceCatalogDescriptor[] = [];

      const pushCatalogs = (
        list: any[],
        opts: { addonId?: string; forceGroup?: XperienceCatalogGroupId; orderOffset: number }
      ) => {
        for (let idx = 0; idx < list.length; idx++) {
          const c = list[idx];
          if (!c?.id) continue;
          const rawType: 'movie' | 'series' | 'all' =
            c.type === 'series' ? 'series' : c.type === 'all' ? 'all' : 'movie';
          const type: 'movie' | 'series' = rawType === 'series' ? 'series' : 'movie';
          const key = `${opts.addonId || 'xp'}:${type}:${c.id}`;
          if (seen.has(key)) continue;
          seen.add(key);

          const extraArr: any[] = Array.isArray(c.extra) ? c.extra : [];
          const genreExtra = extraArr.find(e => e?.name === 'genre');
          const searchExtra = extraArr.find(e => e?.name === 'search');
          const skipExtra = extraArr.find(e => e?.name === 'skip');

          const extraRequired: string[] = Array.isArray(c.extraRequired) ? c.extraRequired : [];
          const extraSupported: string[] = Array.isArray(c.extraSupported) ? c.extraSupported : [];

          const requiresSearch = Boolean(searchExtra?.isRequired || extraRequired.includes('search'));
          if (requiresSearch) continue;

          const genres = Array.isArray(genreExtra?.options)
            ? genreExtra.options.filter((opt: any) => typeof opt === 'string' && opt !== 'None')
            : [];

          const requiresGenre = Boolean(genreExtra?.isRequired || extraRequired.includes('genre'));
          const hasNonOptionalExtra =
            extraArr.some(e => e?.isRequired === true && !(e?.name === 'genre' && genres.length === 0)) ||
            extraRequired.some(name => !(name === 'genre' && genres.length === 0));
          const discoverOnly = Boolean(c.discoverOnly ?? c.discover_only);
          const explicitShowInHome = typeof c.showInHome === 'boolean' ? c.showInHome : undefined;
          const isHomeCatalog = discoverOnly
            ? false
            : explicitShowInHome !== undefined
            ? explicitShowInHome
            : !hasNonOptionalExtra;

          const group = opts.forceGroup || classifyCatalogGroup(c.id);
          const description = typeof c.description === 'string' && c.description.trim()
            ? c.description.trim()
            : opts.addonId === BINGECAT_ADDON_ID
            ? 'Bingecat AI Assistant'
            : undefined;

          descriptors.push({
            id: String(c.id),
            type,
            ...(rawType === 'all' ? { rawType } : {}),
            ...(opts.addonId ? { addonId: opts.addonId } : {}),
            name: String(c.name || c.id),
            ...(description ? { description } : {}),
            group,
            groupLabel: GROUP_LABELS[group],
            genres,
            requiresGenre,
            requiresSearch: false,
            supportsSkip: Boolean(skipExtra || extraSupported.includes('skip')),
            isHomeCatalog,
            ...(explicitShowInHome !== undefined ? { showInHome: explicitShowInHome } : {}),
            manifestOrder: opts.orderOffset + idx
          });
        }
      };

      pushCatalogs(rawXperienceCatalogs, { orderOffset: 0 });
      pushCatalogs(rawBingecatCatalogs, {
        addonId: BINGECAT_ADDON_ID,
        forceGroup: 'bingecat',
        orderOffset: rawXperienceCatalogs.length
      });

      if (descriptors.length > 0) {
        this.manifestCache = { catalogs: descriptors, fetchedAt: Date.now() };
      }
      return descriptors;
    };

    this.manifestInFlight = load().finally(() => {
      this.manifestInFlight = null;
    });
    return this.manifestInFlight;
  }

  async getCatalogDirectory(forceRefresh = false) {
    const catalogs = await this.getManifestCatalogs(forceRefresh);
    const nonCollectionCatalogs = catalogs.filter(c => c.group !== 'collections');
    const collectionCatalogs = catalogs.filter(c => c.group === 'collections');

    const groupCounts = new Map<XperienceCatalogGroupId, number>();
    for (const c of catalogs) {
      groupCounts.set(c.group, (groupCounts.get(c.group) || 0) + 1);
    }

    const groups = (Object.keys(GROUP_LABELS) as XperienceCatalogGroupId[])
      .map(id => ({
        id,
        label: GROUP_LABELS[id],
        count: groupCounts.get(id) || 0
      }))
      .filter(g => g.count > 0);

    return {
      totalCatalogs: catalogs.length,
      homeCatalogCount: catalogs.filter(c => c.isHomeCatalog).length,
      browseCatalogCount: nonCollectionCatalogs.length,
      collectionCatalogCount: collectionCatalogs.length,
      groups,
      catalogs: nonCollectionCatalogs,
      collections: collectionCatalogs
    };
  }

  async getHomeCatalogs(forceRefresh = false): Promise<{
    totalCatalogs: number;
    homeCatalogCount: number;
    catalogs: XperienceCatalogDescriptor[];
  }> {
    const allCatalogs = await this.getManifestCatalogs(forceRefresh);
    const homeCatalogs = allCatalogs.filter(c => c.isHomeCatalog && !isBecauseYouWatchedCatalog(c));
    return {
      totalCatalogs: allCatalogs.length,
      homeCatalogCount: homeCatalogs.length,
      catalogs: homeCatalogs
    };
  }

  async getCatalogItems(
    type: 'movie' | 'series',
    catalogId: string,
    opts?: { skip?: number; genre?: string; forceRefresh?: boolean }
  ): Promise<{ items: NormalizedMediaStub[]; hasMore: boolean; catalog?: XperienceCatalogDescriptor; error?: string }> {
    const skip = Math.max(0, opts?.skip || 0);
    const cleanGenre = opts?.genre && opts.genre !== 'All' && opts.genre !== 'None' ? opts.genre.trim() : '';
    const cacheKey = `${type}:${catalogId}:${cleanGenre}:${skip}`;

    if (!opts?.forceRefresh) {
      const cached = this.catalogItemsCache.get(cacheKey);
      if (cached && cached.expiry > Date.now()) {
        const all = await this.getManifestCatalogs();
        return {
          items: cached.items,
          hasMore: cached.hasMore,
          catalog: all.find(c => c.type === type && c.id === catalogId)
        };
      }
      const flight = this.catalogItemsInFlight.get(cacheKey);
      if (flight) {
        const res = await flight;
        const all = await this.getManifestCatalogs();
        return {
          ...res,
          catalog: all.find(c => c.type === type && c.id === catalogId)
        };
      }
    }

    const catalogs = await this.getManifestCatalogs();
    const descriptor = catalogs.find(c => c.type === type && c.id === catalogId);

    const runFetch = async (): Promise<{ items: NormalizedMediaStub[]; hasMore: boolean; error?: string }> => {
      const isBingecat = descriptor?.addonId === BINGECAT_ADDON_ID || catalogId.startsWith('aicat_');
      const bingecatAddon = isBingecat
        ? addonService
            .getInstalledAddons()
            .find(a => a.id === BINGECAT_ADDON_ID || a.manifestUrl?.includes('bingecat.com/stremio/'))
        : undefined;
      const bingecatManifest = bingecatAddon?.manifestUrl || BINGECAT_MANIFEST_URL;
      const bingecatQIdx = bingecatManifest.indexOf('?');
      const querySuffix = isBingecat && bingecatQIdx >= 0 ? bingecatManifest.slice(bingecatQIdx) : '';
      const baseUrl = isBingecat
        ? bingecatManifest.replace(/\/manifest\.json.*$/, '') || BINGECAT_BASE_URL
        : getActiveXperienceBaseUrl();
      const upstreamType = descriptor?.rawType || type;

      const extraParts: string[] = [];
      if (cleanGenre) {
        extraParts.push(`genre=${encodeURIComponent(cleanGenre)}`);
      } else if (descriptor?.requiresGenre) {
        extraParts.push('genre=None');
      }
      if (skip > 0) {
        extraParts.push(`skip=${skip}`);
      }
      const extraSuffix = extraParts.length > 0 ? `/${extraParts.join('&')}` : '';
      const url = `${baseUrl}/catalog/${upstreamType}/${encodeURIComponent(catalogId)}${extraSuffix}.json${querySuffix}`;

      const data = await fetchJsonWithTimeout<{ metas?: any[] }>(url, 8500);
      if (!data) {
        return {
          items: [],
          hasMore: false,
          error: `${isBingecat ? 'Bingecat' : 'Xperience'} add-on request failed for "${catalogId}" (${upstreamType}).`
        };
      }
      const rawMetas = Array.isArray(data?.metas) ? data.metas : [];
      const items = rawMetas
        .map((m, idx) => normalizeXperienceMetaItem(m, type, skip + idx + 1, descriptor?.rawType === 'all'))
        .filter((x): x is NormalizedMediaStub => Boolean(x));

      const hasMore = Boolean((descriptor?.supportsSkip ?? true) && rawMetas.length >= 20);
      this.catalogItemsCache.set(cacheKey, {
        items,
        hasMore,
        expiry: Date.now() + this.CATALOG_TTL_MS
      });
      return { items, hasMore };
    };

    const promise = runFetch().finally(() => {
      this.catalogItemsInFlight.delete(cacheKey);
    });
    this.catalogItemsInFlight.set(cacheKey, promise);
    const res = await promise;
    return { ...res, catalog: descriptor };
  }

  async searchCollections(query: string): Promise<XperienceCollectionSearchHit[]> {
    const q = query.trim();
    if (!q) return [];
    const cacheKey = q.toLowerCase();
    const cached = this.searchCache.get(cacheKey);
    if (cached && cached.expiry > Date.now()) {
      return cached.items;
    }

    const baseUrl = getActiveXperienceBaseUrl();
    const url = `${baseUrl}/catalog/movie/xperience.search.collections/search=${encodeURIComponent(q)}.json`;
    const data = await fetchJsonWithTimeout<{ metas?: any[] }>(url, 6500);
    const hits: XperienceCollectionSearchHit[] = (Array.isArray(data?.metas) ? data.metas : [])
      .filter(m => m?.id && m?.name)
      .map(m => ({
        id: String(m.id),
        type: m.type === 'series' ? 'series' : 'movie',
        name: String(m.name),
        posterUrl: isUsableExternalImage(m.posterFallback)
          ? m.posterFallback
          : isUsableExternalImage(m.poster)
          ? m.poster
          : '',
        description: String(m.description || ''),
        itemCountLabel: m.releaseInfo ? `${m.releaseInfo} titles` : undefined
      }));

    this.searchCache.set(cacheKey, { items: hits, expiry: Date.now() + 10 * 60 * 1000 });
    return hits;
  }

  async getCollectionMeta(collectionId: string): Promise<{
    id: string;
    name: string;
    description: string;
    posterUrl: string;
    backdropUrl: string;
    releaseInfo?: string;
    items: NormalizedMediaStub[];
  } | null> {
    const cleanId = collectionId.trim();
    if (!cleanId) return null;

    const cached = this.collectionMetaCache.get(cleanId);
    if (cached && cached.expiry > Date.now()) {
      return cached.collection;
    }

    const baseUrl = getActiveXperienceBaseUrl();
    const data = await fetchJsonWithTimeout<{ meta?: any }>(
      `${baseUrl}/meta/movie/${encodeURIComponent(cleanId)}.json`,
      7500
    );
    const meta = data?.meta;
    if (!meta) return null;

    const videos: any[] = Array.isArray(meta.videos) ? meta.videos : [];
    const items: NormalizedMediaStub[] = videos
      .map((v, idx) => {
        const imdbId = /^tt\d+$/i.test(String(v.id || '')) ? String(v.id) : undefined;
        const posterUrl = imdbId
          ? `https://images.metahub.space/poster/medium/${imdbId}/img`
          : isUsableExternalImage(v.thumbnail)
          ? v.thumbnail
          : '';
        const backdropUrl = isUsableExternalImage(v.thumbnail) ? v.thumbnail : posterUrl;
        const yearMatch = String(v.released || v.firstAired || '').match(/\b(19\d{2}|20\d{2})\b/);
        return {
          id: imdbId || String(v.id || `${cleanId}-${idx}`),
          imdbId,
          title: String(v.title || v.name || `Part ${idx + 1}`),
          mediaType: 'movie' as const,
          metadataAuthority: 'xperience' as const,
          year: yearMatch ? Number(yearMatch[1]) : undefined,
          voteAverage: 0,
          posterUrl,
          backdropUrl,
          overview: String(v.overview || v.description || ''),
          genres: [],
          rank: idx + 1
        };
      })
      .filter(it => Boolean(it.title));

    const result = {
      id: String(meta.id || cleanId),
      name: String(meta.name || cleanId),
      description: String(meta.description || ''),
      posterUrl: isUsableExternalImage(meta.poster) ? meta.poster : '',
      backdropUrl: isUsableExternalImage(meta.background) ? meta.background : '',
      releaseInfo: meta.releaseInfo ? String(meta.releaseInfo) : undefined,
      items
    };

    this.collectionMetaCache.set(cleanId, {
      collection: result,
      expiry: Date.now() + this.CATALOG_TTL_MS
    });
    return result;
  }
}

export const xperienceCatalogs = new XperienceCatalogsService();
