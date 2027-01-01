export type NuvioProvider = 'tmdb' | 'mdblist' | 'trakt' | 'addon';
export type NuvioMediaType = 'MOVIE' | 'TV' | 'ALL';

export interface ParsedCollectionSource {
  id: string;
  title: string;
  name: string;
  genre?: string;
  provider: NuvioProvider;
  mediaType: NuvioMediaType;
  type?: 'movie' | 'series' | 'all';
  addonId?: string;
  catalogId?: string;
  tmdbSourceType?: 'DISCOVER' | 'COLLECTION' | 'COMPANY' | 'LIST';
  tmdbId?: number | string | null;
  mdblistId?: number;
  mdblistSlug?: string;
  traktFeed?: string;
  traktUsername?: string;
  traktListSlug?: string;
  traktListId?: string | number;
  sortBy?: string;
  sortHow?: 'asc' | 'desc';
  filters?: Record<string, any>;
}

export interface ParsedCollectionFolder {
  id: string;
  slug: string;
  title: string;
  subtitle?: string;
  description?: string;
  icon?: string;
  tileShape?: 'LANDSCAPE' | 'POSTER' | 'SQUARE' | string;
  hideTitle?: boolean;
  pinToTop?: boolean;
  focusGlowEnabled?: boolean;
  focusGifEnabled?: boolean;
  coverImageUrl?: string;
  titleLogoUrl?: string;
  heroBackdropUrl?: string;
  heroVideoUrl?: string;
  coverEmoji?: string;
  sources: ParsedCollectionSource[];
}

export interface ParsedCollectionRecord {
  id: string;
  slug: string;
  name: string;
  title: string;
  description?: string;
  icon?: string;
  pinToTop?: boolean;
  focusGlowEnabled?: boolean;
  showAllTab?: boolean;
  viewMode?: string;
  backdropImageUrl?: string;
  folders: ParsedCollectionFolder[];
}

export interface NuvioImportStats {
  totalCollections: number;
  totalFolders: number;
  totalSources: number;
  byProvider: Record<NuvioProvider, number>;
  byMediaType: Record<NuvioMediaType, number>;
}

export interface NuvioParseResult {
  collections: ParsedCollectionRecord[];
  stats: NuvioImportStats;
}

export const CUSTOM_SOURCE_CATALOG_PREFIX = 'custom::';

export function slugifyCollectionText(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildCustomCatalogId(
  collectionId: string,
  folderId: string,
  sourceId: string
): string {
  return `${CUSTOM_SOURCE_CATALOG_PREFIX}${encodeURIComponent(collectionId)}::${encodeURIComponent(folderId)}::${encodeURIComponent(sourceId)}`;
}

export function parseCustomCatalogId(
  rawCatalogId: string
): { collectionId: string; folderId: string; sourceId: string } | null {
  const clean = String(rawCatalogId || '').trim();
  if (!clean.startsWith(CUSTOM_SOURCE_CATALOG_PREFIX)) return null;
  const parts = clean.slice(CUSTOM_SOURCE_CATALOG_PREFIX.length).split('::');
  if (parts.length < 3) return null;
  try {
    const collectionId = decodeURIComponent(parts[0]);
    const folderId = decodeURIComponent(parts[1]);
    const sourceId = decodeURIComponent(parts.slice(2).join('::'));
    if (!collectionId || !folderId || !sourceId) return null;
    return { collectionId, folderId, sourceId };
  } catch {
    return null;
  }
}

function normalizeProvider(raw: Record<string, any>): NuvioProvider {
  const explicit = String(raw.provider || '').trim().toLowerCase();
  if (explicit === 'addon') return 'addon';
  if (explicit === 'trakt') return 'trakt';
  if (explicit === 'mdblist') return 'mdblist';
  if (explicit === 'tmdb') return 'tmdb';
  if (raw.addonId || raw.catalogId) return 'addon';
  if (raw.traktListId !== undefined || raw.traktListSlug || raw.traktFeed) return 'trakt';
  if (raw.mdblistId !== undefined || raw.mdblistSlug) return 'mdblist';
  return 'tmdb';
}

function normalizeMediaType(raw: Record<string, any>): NuvioMediaType {
  const explicitMt = String(raw.mediaType || '').trim().toUpperCase();
  if (explicitMt === 'TV' || explicitMt === 'SERIES') return 'TV';
  if (explicitMt === 'ALL') return 'ALL';
  if (explicitMt === 'MOVIE') return 'MOVIE';

  const rawType = String(raw.type || '').trim().toLowerCase();
  if (rawType === 'series' || rawType === 'tv') return 'TV';
  if (rawType === 'all') return 'ALL';
  return 'MOVIE';
}

function normalizeAddonType(mediaType: NuvioMediaType, rawType?: unknown): 'movie' | 'series' | 'all' {
  const t = String(rawType || '').trim().toLowerCase();
  if (t === 'series' || t === 'tv') return 'series';
  if (t === 'all') return 'all';
  if (t === 'movie') return 'movie';
  if (mediaType === 'TV') return 'series';
  if (mediaType === 'ALL') return 'all';
  return 'movie';
}

function normalizeTmdbSourceType(
  rawValue: unknown
): 'DISCOVER' | 'COLLECTION' | 'COMPANY' | 'LIST' | undefined {
  const clean = String(rawValue || '').trim().toUpperCase();
  if (clean === 'LIST' || clean === 'COLLECTION' || clean === 'COMPANY' || clean === 'DISCOVER') {
    return clean;
  }
  return undefined;
}

function humanizeCatalogId(catalogId: string): string {
  const clean = String(catalogId || '').trim();
  if (!clean) return 'Catalog';
  return clean
    .replace(/^flixpatrol\./i, 'FlixPatrol ')
    .replace(/^trakt\./i, 'Trakt ')
    .replace(/\.us\.(movie|series|all)$/i, '')
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, ch => ch.toUpperCase());
}

function extractRawCollectionsArray(rawInput: unknown): any[] {
  let payload = rawInput;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch (err: any) {
      throw new Error(`Invalid Nuvio collection JSON syntax: ${err?.message || 'parse failed'}`);
    }
  }

  if (Array.isArray(payload)) {
    return payload;
  }

  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, any>;
    if (Array.isArray(obj.collections)) return obj.collections;
    if (Array.isArray(obj.groups)) return obj.groups;
    if (Array.isArray(obj.data)) return obj.data;
    if (Array.isArray(obj.folders) && (obj.id || obj.title || obj.name)) return [obj];
  }

  throw new Error(
    'Invalid Nuvio collection JSON format: expected an array of collections or an object containing "collections".'
  );
}

export function parseNuvioCollectionJson(rawInput: unknown): NuvioParseResult {
  const rawCollections = extractRawCollectionsArray(rawInput);
  if (rawCollections.length === 0) {
    throw new Error('Nuvio collection JSON contains 0 collections.');
  }

  const byProvider: Record<NuvioProvider, number> = {
    tmdb: 0,
    mdblist: 0,
    trakt: 0,
    addon: 0
  };
  const byMediaType: Record<NuvioMediaType, number> = {
    MOVIE: 0,
    TV: 0,
    ALL: 0
  };

  let totalFolders = 0;
  let totalSources = 0;
  const usedCollectionIds = new Set<string>();

  const collections: ParsedCollectionRecord[] = rawCollections
    .filter((c): c is Record<string, any> => Boolean(c && typeof c === 'object'))
    .map((rawCol, colIdx) => {
      const displayName = String(rawCol.title || rawCol.name || rawCol.id || `Collection ${colIdx + 1}`).trim();
      let colId = String(rawCol.id || '').trim() || `collection-${slugifyCollectionText(displayName) || colIdx + 1}`;
      if (usedCollectionIds.has(colId)) {
        colId = `${colId}-${colIdx + 1}`;
      }
      usedCollectionIds.add(colId);

      const rawFolders = Array.isArray(rawCol.folders) ? rawCol.folders : [];
      const usedFolderIds = new Set<string>();

      const folders: ParsedCollectionFolder[] = rawFolders
        .filter((f: any): f is Record<string, any> => Boolean(f && typeof f === 'object'))
        .map((rawFolder: Record<string, any>, fIdx: number) => {
          totalFolders++;
          const fTitle = String(rawFolder.title || rawFolder.name || rawFolder.id || `Folder ${fIdx + 1}`).trim();
          let fId = String(rawFolder.id || '').trim() || `folder-${slugifyCollectionText(fTitle) || fIdx + 1}`;
          if (usedFolderIds.has(fId)) {
            fId = `${fId}-${fIdx + 1}`;
          }
          usedFolderIds.add(fId);
          const fSlug = slugifyCollectionText(fTitle) || slugifyCollectionText(fId) || `folder-${fIdx + 1}`;
          const shortFolderId = fId.replace(/^folder-/i, '') || fSlug;

          const primarySources = Array.isArray(rawFolder.sources) ? rawFolder.sources : [];
          const fallbackCatalogSources = Array.isArray(rawFolder.catalogSources)
            ? rawFolder.catalogSources
            : [];
          const rawSources = primarySources.length > 0 ? primarySources : fallbackCatalogSources;

          const usedSourceIds = new Set<string>();
          const sources: ParsedCollectionSource[] = rawSources
            .filter((s: any): s is Record<string, any> => Boolean(s && typeof s === 'object'))
            .map((rawSrc: Record<string, any>, sIdx: number) => {
              const provider = normalizeProvider(rawSrc);
              const mediaType = normalizeMediaType(rawSrc);
              const rawCatalogId = rawSrc.catalogId ? String(rawSrc.catalogId).trim() : undefined;
              const rawAddonId = rawSrc.addonId ? String(rawSrc.addonId).trim() : undefined;
              const srcTitle = String(
                rawSrc.title ||
                  rawSrc.name ||
                  (rawCatalogId ? humanizeCatalogId(rawCatalogId) : '') ||
                  `${fTitle} ${mediaType === 'TV' ? 'Series' : 'Movies'}`
              ).trim();

              let srcId =
                String(rawSrc.id || '').trim() ||
                `src-${shortFolderId}-${sIdx + 1}`;
              if (usedSourceIds.has(srcId)) {
                srcId = `${srcId}-${sIdx + 1}`;
              }
              usedSourceIds.add(srcId);

              const tmdbSourceType =
                normalizeTmdbSourceType(rawSrc.tmdbSourceType) ||
                (provider === 'tmdb' ? 'DISCOVER' : undefined);
              const sortHow =
                String(rawSrc.sortHow || '').toLowerCase() === 'asc'
                  ? ('asc' as const)
                  : String(rawSrc.sortHow || '').toLowerCase() === 'desc'
                  ? ('desc' as const)
                  : undefined;

              totalSources++;
              byProvider[provider]++;
              byMediaType[mediaType]++;

              const parsedSource: ParsedCollectionSource = {
                id: srcId,
                title: srcTitle,
                name: String(rawSrc.name || srcTitle).trim(),
                ...(rawSrc.genre ? { genre: String(rawSrc.genre).trim() } : {}),
                provider,
                mediaType,
                type: normalizeAddonType(mediaType, rawSrc.type),
                ...(rawAddonId ? { addonId: rawAddonId } : {}),
                ...(rawCatalogId ? { catalogId: rawCatalogId } : {}),
                ...(tmdbSourceType ? { tmdbSourceType } : {}),
                ...(rawSrc.tmdbId !== undefined && rawSrc.tmdbId !== null && String(rawSrc.tmdbId).trim() !== ''
                  ? { tmdbId: rawSrc.tmdbId }
                  : {}),
                ...(rawSrc.mdblistId !== undefined && rawSrc.mdblistId !== null
                  ? { mdblistId: Number(rawSrc.mdblistId) }
                  : {}),
                ...(rawSrc.mdblistSlug ? { mdblistSlug: String(rawSrc.mdblistSlug).trim() } : {}),
                ...(rawSrc.traktFeed ? { traktFeed: String(rawSrc.traktFeed).trim() } : {}),
                ...(rawSrc.traktUsername ? { traktUsername: String(rawSrc.traktUsername).trim() } : {}),
                ...(rawSrc.traktListSlug ? { traktListSlug: String(rawSrc.traktListSlug).trim() } : {}),
                ...(rawSrc.traktListId !== undefined && rawSrc.traktListId !== null && String(rawSrc.traktListId).trim() !== ''
                  ? { traktListId: rawSrc.traktListId }
                  : {}),
                ...(rawSrc.sortBy ? { sortBy: String(rawSrc.sortBy).trim() } : {}),
                ...(sortHow ? { sortHow } : {}),
                ...(rawSrc.filters && typeof rawSrc.filters === 'object' ? { filters: rawSrc.filters } : {})
              };

              return parsedSource;
            });

          return {
            id: fId,
            slug: fSlug,
            title: fTitle,
            ...(rawFolder.subtitle ? { subtitle: String(rawFolder.subtitle).trim() } : {}),
            ...(rawFolder.description ? { description: String(rawFolder.description).trim() } : {}),
            ...(rawFolder.icon ? { icon: String(rawFolder.icon).trim() } : {}),
            tileShape: rawFolder.tileShape ? String(rawFolder.tileShape).trim() : 'LANDSCAPE',
            hideTitle: Boolean(rawFolder.hideTitle),
            ...(typeof rawFolder.pinToTop === 'boolean' ? { pinToTop: rawFolder.pinToTop } : {}),
            ...(typeof rawFolder.focusGlowEnabled === 'boolean'
              ? { focusGlowEnabled: rawFolder.focusGlowEnabled }
              : {}),
            ...(typeof rawFolder.focusGifEnabled === 'boolean'
              ? { focusGifEnabled: rawFolder.focusGifEnabled }
              : {}),
            ...(rawFolder.coverImageUrl ? { coverImageUrl: String(rawFolder.coverImageUrl).trim() } : {}),
            ...(rawFolder.titleLogoUrl ? { titleLogoUrl: String(rawFolder.titleLogoUrl).trim() } : {}),
            ...(rawFolder.heroBackdropUrl ? { heroBackdropUrl: String(rawFolder.heroBackdropUrl).trim() } : {}),
            ...(rawFolder.heroVideoUrl ? { heroVideoUrl: String(rawFolder.heroVideoUrl).trim() } : {}),
            ...(rawFolder.coverEmoji ? { coverEmoji: String(rawFolder.coverEmoji).trim() } : {}),
            sources
          };
        });

      const leadBackdrop =
        (typeof rawCol.backdropImageUrl === 'string' && rawCol.backdropImageUrl.trim()) ||
        folders.find(f => f.heroBackdropUrl)?.heroBackdropUrl ||
        folders.find(f => f.coverImageUrl)?.coverImageUrl ||
        '';

      return {
        id: colId,
        slug: slugifyCollectionText(displayName) || slugifyCollectionText(colId) || `group-${colIdx + 1}`,
        name: displayName,
        title: displayName,
        ...(rawCol.description ? { description: String(rawCol.description).trim() } : {}),
        ...(rawCol.icon ? { icon: String(rawCol.icon).trim() } : {}),
        pinToTop: Boolean(rawCol.pinToTop),
        focusGlowEnabled: Boolean(rawCol.focusGlowEnabled),
        showAllTab: rawCol.showAllTab !== false,
        viewMode: String(rawCol.viewMode || 'FOLLOW_LAYOUT'),
        ...(leadBackdrop ? { backdropImageUrl: leadBackdrop } : {}),
        folders
      };
    });

  return {
    collections,
    stats: {
      totalCollections: collections.length,
      totalFolders,
      totalSources,
      byProvider,
      byMediaType
    }
  };
}

export interface ConvertedXperienceSource {
  addonId: string;
  type: 'movie' | 'series';
  catalogId: string;
  genre?: string | null;
  displayName: string;
  supportsSkip: boolean;
  requiresGenre: boolean;
  genres: string[];
  order: number;
  provider?: NuvioProvider;
  customCollectionId?: string;
  customFolderId?: string;
  customSourceId?: string;
  rawCatalogId?: string;
}

export interface ConvertedXperienceFolder {
  id: string;
  slug: string;
  title: string;
  description?: string;
  hideTitle: boolean;
  enabled: boolean;
  hidden: boolean;
  coverImageUrl: string;
  coverEmoji: string | null;
  heroBackdropUrl: string;
  titleLogoUrl: string;
  tileShape: string;
  order: number;
  movieCount: number;
  seriesCount: number;
  sources: ConvertedXperienceSource[];
}

export interface ConvertedXperienceGroup {
  id: string;
  slug: string;
  title: string;
  description?: string;
  pinToTop: boolean;
  enabled: boolean;
  hidden: boolean;
  showInHome: boolean;
  discoverOnly: boolean;
  focusGlowEnabled: boolean;
  viewMode: string;
  showAllTab: boolean;
  backdropImageUrl: string;
  order: number;
  folderCount: number;
  sourceCount: number;
  movieSourceCount: number;
  seriesSourceCount: number;
  folders: ConvertedXperienceFolder[];
}

export function convertCollectionsToXperienceGroups(
  collections: ParsedCollectionRecord[],
  opts: { startOrder?: number } = {}
): ConvertedXperienceGroup[] {
  const startOrder = opts.startOrder || 0;
  const usedSlugs = new Set<string>();

  return collections.map((col, gIdx) => {
    let groupSlug = slugifyCollectionText(col.name || col.title) || slugifyCollectionText(col.id) || `group-${gIdx + 1}`;
    if (usedSlugs.has(groupSlug)) {
      groupSlug = `${groupSlug}-${gIdx + 1}`;
    }
    usedSlugs.add(groupSlug);

    let groupMovieCount = 0;
    let groupSeriesCount = 0;
    let groupSourceCount = 0;
    const usedFolderSlugs = new Set<string>();

    const folders: ConvertedXperienceFolder[] = col.folders.map((folder, fIdx) => {
      let folderSlug = folder.slug || slugifyCollectionText(folder.title) || `folder-${fIdx + 1}`;
      if (usedFolderSlugs.has(folderSlug)) {
        folderSlug = `${folderSlug}-${fIdx + 1}`;
      }
      usedFolderSlugs.add(folderSlug);

      let fMovieCount = 0;
      let fSeriesCount = 0;

      const sources: ConvertedXperienceSource[] = folder.sources.map((src, sIdx) => {
        const mappedType: 'movie' | 'series' =
          src.mediaType === 'TV' ||
          src.type === 'series' ||
          (src.mediaType === 'ALL' && Boolean(src.catalogId?.toLowerCase().includes('crunchyroll')))
            ? 'series'
            : 'movie';

        groupSourceCount++;
        if (mappedType === 'series') {
          groupSeriesCount++;
          fSeriesCount++;
        } else {
          groupMovieCount++;
          fMovieCount++;
        }

        return {
          addonId: src.addonId || `nuvio:${src.provider}`,
          type: mappedType,
          catalogId: buildCustomCatalogId(col.id, folder.id, src.id),
          genre: src.genre && src.genre !== 'None' && src.genre !== 'All' ? src.genre : null,
          displayName: src.title || src.name || folder.title,
          supportsSkip: src.tmdbSourceType !== 'COLLECTION',
          requiresGenre: false,
          genres: [],
          order: sIdx,
          provider: src.provider,
          customCollectionId: col.id,
          customFolderId: folder.id,
          customSourceId: src.id,
          ...(src.catalogId ? { rawCatalogId: src.catalogId } : {})
        };
      });

      const coverImageUrl = folder.coverImageUrl || '';
      const heroBackdropUrl = folder.heroBackdropUrl || coverImageUrl || '';

      return {
        id: folder.id,
        slug: folderSlug,
        title: folder.title,
        ...(folder.description || folder.subtitle
          ? { description: folder.description || folder.subtitle }
          : {}),
        hideTitle: Boolean(folder.hideTitle),
        enabled: true,
        hidden: false,
        coverImageUrl,
        coverEmoji: folder.coverEmoji || null,
        heroBackdropUrl,
        titleLogoUrl: folder.titleLogoUrl || '',
        tileShape: folder.tileShape || 'LANDSCAPE',
        order: fIdx,
        movieCount: fMovieCount,
        seriesCount: fSeriesCount,
        sources
      };
    });

    const backdropImageUrl =
      col.backdropImageUrl ||
      folders.find(f => f.heroBackdropUrl)?.heroBackdropUrl ||
      folders.find(f => f.coverImageUrl)?.coverImageUrl ||
      '';

    return {
      id: col.id,
      slug: groupSlug,
      title: col.name,
      ...(col.description ? { description: col.description } : {}),
      pinToTop: Boolean(col.pinToTop),
      enabled: true,
      hidden: false,
      showInHome: false,
      discoverOnly: true,
      focusGlowEnabled: Boolean(col.focusGlowEnabled),
      viewMode: col.viewMode || 'FOLLOW_LAYOUT',
      showAllTab: col.showAllTab !== false,
      backdropImageUrl,
      order: startOrder + gIdx,
      folderCount: folders.length,
      sourceCount: groupSourceCount,
      movieSourceCount: groupMovieCount,
      seriesSourceCount: groupSeriesCount,
      folders
    };
  });
}
