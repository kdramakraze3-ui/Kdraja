import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { type XperienceCatalogDescriptor } from './xperience-catalogs.js';
import {
  PROMOTED_HOME_COLLECTION_SLUGS,
  isAiRecommendationCatalog,
  isBecauseYouWatchedCatalog
} from '../shared/bingecatUtils.js';
import { addonService, BINGECAT_ADDON_ID, XPERIENCE_ADDON_ID, XPERIENCE_MANIFEST_URL } from './addons.js';
import { customCollections } from './custom-collections.js';
import { convertCollectionsToXperienceGroups, parseCustomCatalogId } from '../shared/nuvioCollectionParser.js';

export interface XperienceJsonSource {
  addonId?: string;
  type: 'movie' | 'series' | string;
  catalogId: string;
  genre?: string | null;
  displayName?: string;
  supportsSkip?: boolean;
  requiresGenre?: boolean;
  genres?: string[];
  provider?: string;
  customCollectionId?: string;
  customFolderId?: string;
  customSourceId?: string;
  rawCatalogId?: string;
  tmdbId?: any;
  sortBy?: string;
  sortHow?: string;
  filters?: Record<string, any>;
}

export interface EnrichedXperienceSource {
  addonId: string;
  type: 'movie' | 'series';
  catalogId: string;
  genre?: string | null;
  displayName: string;
  supportsSkip: boolean;
  requiresGenre: boolean;
  genres: string[];
  order: number;
  provider?: string;
  customCollectionId?: string;
  customFolderId?: string;
  customSourceId?: string;
  rawCatalogId?: string;
}

export interface XperienceJsonFolder {
  id: string;
  title: string;
  description?: string | null;
  subtitle?: string | null;
  hideTitle?: boolean;
  enabled?: boolean;
  hidden?: boolean;
  coverImageUrl?: string;
  coverEmoji?: string | null;
  heroBackdropUrl?: string;
  titleLogoUrl?: string;
  tileShape?: string;
  catalogSources?: XperienceJsonSource[];
  sources?: XperienceJsonSource[];
}

export interface EnrichedXperienceFolder {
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
  sources: EnrichedXperienceSource[];
}

export interface XperienceJsonGroup {
  id: string;
  title: string;
  description?: string | null;
  subtitle?: string | null;
  pinToTop?: boolean;
  enabled?: boolean;
  hidden?: boolean;
  showInHome?: boolean;
  discoverOnly?: boolean;
  discover_only?: boolean;
  focusGlowEnabled?: boolean;
  viewMode?: string;
  showAllTab?: boolean;
  backdropImageUrl?: string | null;
  folders: XperienceJsonFolder[];
}

export interface EnrichedXperienceGroup {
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
  folders: EnrichedXperienceFolder[];
}

export type XperienceHomeOrderItem =
  | {
      kind: 'group';
      id: string;
      slug: string;
      title: string;
      order: number;
    }
  | {
      kind: 'catalog';
      id: string;
      type: 'movie' | 'series';
      name: string;
      order: number;
      aspectRatio?: 'wide' | 'square' | 'poster';
      genre?: string | null;
      widgetId?: string;
    };

const JSON_FILE_PATH = '';

function slugify(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatFallbackCatalogName(catalogId: string): string {
  return catalogId
    .replace(/^(genre|streaming|studio|network|anime|mal|awards|decade|world|director|actor|collection|tv_collection|franchise|themed|kids|runtime|fp|kb|snoak)_/i, '')
    .replace(/_(movies|series)$/i, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, ch => ch.toUpperCase());
}

function getActiveXperienceWidgetsUrl(): string {
  const installed = addonService
    .getInstalledAddons()
    .find(a => a.enabled && (a.id === XPERIENCE_ADDON_ID || a.manifestUrl?.includes('xperience-app.com')));
  const manifestUrl = installed?.manifestUrl || XPERIENCE_MANIFEST_URL;
  if (/\/manifest\.json(?:\?.*)?$/i.test(manifestUrl)) {
    return manifestUrl.replace(/\/manifest\.json(?:\?.*)?$/i, '/fusion/widgets.json');
  }
  return `${manifestUrl.replace(/\/+$/, '')}/fusion/widgets.json`;
}

function parseFusionCatalogId(
  rawCatalogId: unknown,
  rawType: unknown
): { type: 'movie' | 'series'; catalogId: string } {
  const rawStr = String(rawCatalogId || '').trim();
  const sepIdx = rawStr.indexOf('::');
  const prefix = sepIdx >= 0 ? rawStr.slice(0, sepIdx).toLowerCase() : '';
  const catalogId = sepIdx >= 0 ? rawStr.slice(sepIdx + 2) : rawStr;
  const typeLower = String(rawType || '').toLowerCase();
  const type: 'movie' | 'series' =
    typeLower === 'series' || typeLower === 'tv' || prefix === 'series' || prefix === 'tv'
      ? 'series'
      : 'movie';
  return { type, catalogId };
}

function normalizeTileShape(aspect: unknown, fallbackShape?: string): string {
  const clean = String(aspect || '').toLowerCase();
  if (clean === 'square') return 'SQUARE';
  if (clean === 'poster') return 'POSTER';
  if (clean === 'wide' || clean === 'landscape') return 'LANDSCAPE';
  return fallbackShape || 'LANDSCAPE';
}

class XperienceJsonRegistryService {
  private groupsCache: XperienceJsonGroup[] | null = null;
  private cachedMtimeMs: number = 0;
  private cachedSize: number = -1;
  private liveWidgetsCache: { widgets: any[]; url: string; fetchedAt: number } | null = null;
  private liveWidgetsInFlight: Promise<{ ok: true; widgets: any[]; url: string } | { ok: false; error: string }> | null = null;
  private readonly LIVE_WIDGETS_TTL_MS = 25 * 1000;

  reloadGroups(): XperienceJsonGroup[] {
    this.groupsCache = null;
    this.cachedMtimeMs = 0;
    this.cachedSize = -1;
    this.liveWidgetsCache = null;
    return this.loadGroups();
  }

  private async fetchLiveFusionWidgets(
    forceRefresh = false
  ): Promise<{ ok: true; widgets: any[]; url: string } | { ok: false; error: string }> {
    const url = getActiveXperienceWidgetsUrl();

    if (
      !forceRefresh &&
      this.liveWidgetsCache &&
      this.liveWidgetsCache.url === url &&
      Date.now() - this.liveWidgetsCache.fetchedAt < this.LIVE_WIDGETS_TTL_MS
    ) {
      return { ok: true, widgets: this.liveWidgetsCache.widgets, url };
    }

    if (!forceRefresh && this.liveWidgetsInFlight) {
      return this.liveWidgetsInFlight;
    }

    const run = (async (): Promise<
      { ok: true; widgets: any[]; url: string } | { ok: false; error: string }
    > => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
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
        if (!res.ok) {
          return { ok: false, error: `Xperience widgets endpoint returned HTTP ${res.status}` };
        }
        const data = (await res.json()) as { widgets?: unknown };
        if (!data || !Array.isArray(data.widgets)) {
          return { ok: false, error: 'Invalid Xperience widgets payload' };
        }
        this.liveWidgetsCache = {
          widgets: data.widgets,
          url,
          fetchedAt: Date.now()
        };
        return { ok: true, widgets: data.widgets, url };
      } catch (err: any) {
        return {
          ok: false,
          error: err?.name === 'AbortError' ? 'Timed out fetching live Xperience configuration' : (err?.message || 'Network error fetching Xperience configuration')
        };
      } finally {
        clearTimeout(timer);
      }
    })();

    if (!forceRefresh) {
      this.liveWidgetsInFlight = run.finally(() => {
        if (this.liveWidgetsInFlight === run) {
          this.liveWidgetsInFlight = null;
        }
      });
      return this.liveWidgetsInFlight;
    }

    return run;
  }

  loadGroups(): XperienceJsonGroup[] {
    if (this.groupsCache && this.groupsCache.length > 0) {
      return this.groupsCache;
    }
    const collections = customCollections.getCollections();
    const converted = convertCollectionsToXperienceGroups(collections as any);
    this.groupsCache = converted as unknown as XperienceJsonGroup[];
    this.cachedMtimeMs = Date.now();
    this.cachedSize = collections.length;
    return this.groupsCache;
  }

  getAllGroups(): XperienceJsonGroup[] {
    return this.loadGroups();
  }

  private buildEnrichedGroupsFromRaw(
    rawGroups: XperienceJsonGroup[],
    manifestCatalogs: XperienceCatalogDescriptor[] = []
  ) {
    const manifestMap = new Map<string, XperienceCatalogDescriptor>();
    for (const c of manifestCatalogs) {
      manifestMap.set(`${c.type}:${c.id}`, c);
    }

    let totalFolders = 0;
    let totalSources = 0;
    let movieSourceCount = 0;
    let seriesSourceCount = 0;
    const catalogOccurrenceCount = new Map<string, number>();

    const groups: EnrichedXperienceGroup[] = rawGroups.map((g, gIdx) => {
      let groupMovieCount = 0;
      let groupSeriesCount = 0;
      let groupSourceCount = 0;

      const folders: EnrichedXperienceFolder[] = (g.folders || []).map((f, fIdx) => {
        totalFolders++;
        const rawSources = Array.isArray(f.catalogSources) && f.catalogSources.length > 0
          ? f.catalogSources
          : Array.isArray(f.sources)
          ? f.sources
          : [];

        let fMovieCount = 0;
        let fSeriesCount = 0;

        const sources: EnrichedXperienceSource[] = rawSources.map((s, sIdx) => {
          const type: 'movie' | 'series' = s.type === 'series' ? 'series' : 'movie';
          const catalogId = String(s.catalogId || '');
          const isCustom = Boolean(parseCustomCatalogId(catalogId));
          const key = `${type}:${catalogId}`;
          const descriptor = isCustom ? undefined : manifestMap.get(key);
          const explicitDisplayName =
            typeof s.displayName === 'string' && s.displayName.trim() ? s.displayName.trim() : '';

          totalSources++;
          groupSourceCount++;
          if (type === 'movie') {
            movieSourceCount++;
            groupMovieCount++;
            fMovieCount++;
          } else {
            seriesSourceCount++;
            groupSeriesCount++;
            fSeriesCount++;
          }

          catalogOccurrenceCount.set(catalogId, (catalogOccurrenceCount.get(catalogId) || 0) + 1);

          return {
            addonId: String(s.addonId || XPERIENCE_ADDON_ID),
            type,
            catalogId,
            genre: s.genre && s.genre !== 'None' ? String(s.genre) : null,
            displayName: explicitDisplayName || descriptor?.name || formatFallbackCatalogName(catalogId),
            supportsSkip: s.supportsSkip ?? descriptor?.supportsSkip ?? true,
            requiresGenre: s.requiresGenre ?? descriptor?.requiresGenre ?? false,
            genres: s.genres || descriptor?.genres || [],
            order: sIdx,
            ...(s.provider ? { provider: String(s.provider) } : {}),
            ...(s.customCollectionId ? { customCollectionId: String(s.customCollectionId) } : {}),
            ...(s.customFolderId ? { customFolderId: String(s.customFolderId) } : {}),
            ...(s.customSourceId ? { customSourceId: String(s.customSourceId) } : {}),
            ...(s.rawCatalogId ? { rawCatalogId: String(s.rawCatalogId) } : {})
          };
        });

        const firstBackdrop = f.heroBackdropUrl || f.coverImageUrl || '';
        const folderDesc =
          typeof f.description === 'string' && f.description.trim()
            ? f.description.trim()
            : typeof f.subtitle === 'string' && f.subtitle.trim()
            ? f.subtitle.trim()
            : undefined;
        return {
          id: String(f.id),
          slug: typeof (f as any).slug === 'string' && (f as any).slug ? String((f as any).slug) : slugify(f.title),
          title: String(f.title),
          ...(folderDesc ? { description: folderDesc } : {}),
          hideTitle: Boolean(f.hideTitle),
          enabled: f.enabled !== false,
          hidden: Boolean(f.hidden),
          coverImageUrl: String(f.coverImageUrl || ''),
          coverEmoji: f.coverEmoji ?? null,
          heroBackdropUrl: String(firstBackdrop),
          titleLogoUrl: String(f.titleLogoUrl || ''),
          tileShape: String(f.tileShape || 'LANDSCAPE'),
          order: fIdx,
          movieCount: fMovieCount,
          seriesCount: fSeriesCount,
          sources
        };
      });

      const visibleFolders = folders.filter(f => f.enabled !== false && !f.hidden);

      const fallbackGroupBackdrop =
        g.backdropImageUrl ||
        visibleFolders.find(f => f.heroBackdropUrl)?.heroBackdropUrl ||
        visibleFolders.find(f => f.coverImageUrl)?.coverImageUrl ||
        folders.find(f => f.heroBackdropUrl)?.heroBackdropUrl ||
        folders.find(f => f.coverImageUrl)?.coverImageUrl ||
        '';

      const groupDesc =
        typeof g.description === 'string' && g.description.trim()
          ? g.description.trim()
          : typeof g.subtitle === 'string' && g.subtitle.trim()
          ? g.subtitle.trim()
          : undefined;

      const discoverOnly = Boolean(g.discoverOnly ?? g.discover_only);
      const enabled = g.enabled !== false;
      const hidden = Boolean(g.hidden);
      const showInHome = g.showInHome !== false && !discoverOnly && enabled && !hidden;

      return {
        id: String(g.id),
        slug: typeof (g as any).slug === 'string' && (g as any).slug ? String((g as any).slug) : slugify(g.title),
        title: String(g.title),
        ...(groupDesc ? { description: groupDesc } : {}),
        pinToTop: Boolean(g.pinToTop),
        enabled,
        hidden,
        showInHome,
        discoverOnly,
        focusGlowEnabled: Boolean(g.focusGlowEnabled),
        viewMode: String(g.viewMode || 'FOLLOW_LAYOUT'),
        showAllTab: g.showAllTab !== false,
        backdropImageUrl: String(fallbackGroupBackdrop),
        order: gIdx,
        folderCount: visibleFolders.length,
        sourceCount: groupSourceCount,
        movieSourceCount: groupMovieCount,
        seriesSourceCount: groupSeriesCount,
        folders: visibleFolders
      };
    });

    const bingecatDescriptors = manifestCatalogs
      .filter(c => c.addonId === BINGECAT_ADDON_ID)
      .sort((a, b) => a.manifestOrder - b.manifestOrder);

    if (bingecatDescriptors.length > 0 && !groups.some(g => g.id === 'bingecat-ai')) {
      const becauseYouWatchedPicks = bingecatDescriptors.filter(c => isBecauseYouWatchedCatalog(c));
      const homePicks = bingecatDescriptors.filter(
        c => c.isHomeCatalog && !isBecauseYouWatchedCatalog(c)
      );
      const creatorPicks = bingecatDescriptors.filter(
        c =>
          !c.isHomeCatalog &&
          !isBecauseYouWatchedCatalog(c) &&
          (c.id.includes('director') || c.id.includes('writer') || c.id.includes('person') || c.rawType === 'all')
      );
      const moviePicks = bingecatDescriptors.filter(
        c => !c.isHomeCatalog && !isBecauseYouWatchedCatalog(c) && c.type === 'movie' && !creatorPicks.includes(c)
      );
      const seriesPicks = bingecatDescriptors.filter(
        c => !c.isHomeCatalog && !isBecauseYouWatchedCatalog(c) && c.type === 'series' && !creatorPicks.includes(c)
      );

      const folderSpecs = [
        {
          id: 'bingecat-because-watched',
          slug: 'bingecat-because-watched',
          title: 'Because You Watched (For You)',
          description: 'Personalized "Because you watched" catalogs featured in For You',
          items: becauseYouWatchedPicks
        },
        {
          id: 'bingecat-home-picks',
          slug: 'bingecat-home-picks',
          title: 'AI Home & Personalized',
          description: 'Personalized Bingecat AI rows surfaced on Home',
          items: homePicks
        },
        {
          id: 'bingecat-movies',
          slug: 'bingecat-movies',
          title: 'AI Movie Catalogs',
          description: 'Bingecat movie recommendations, hidden gems & lists',
          items: moviePicks
        },
        {
          id: 'bingecat-series',
          slug: 'bingecat-series',
          title: 'AI Series Catalogs',
          description: 'Bingecat series, anime & drama spotlights',
          items: seriesPicks
        },
        {
          id: 'bingecat-creators',
          slug: 'bingecat-creators',
          title: 'Directors, Writers & Creators',
          description: 'Curated filmographies by acclaimed directors and writers',
          items: creatorPicks
        }
      ].filter(spec => spec.items.length > 0);

      let bcMovieCount = 0;
      let bcSeriesCount = 0;
      let bcSourceCount = 0;

      const bcFolders: EnrichedXperienceFolder[] = folderSpecs.map((spec, fIdx) => {
        let fMovies = 0;
        let fSeries = 0;
        const sources: EnrichedXperienceSource[] = spec.items.map((d, sIdx) => {
          totalSources++;
          bcSourceCount++;
          if (d.type === 'series') {
            seriesSourceCount++;
            bcSeriesCount++;
            fSeries++;
          } else {
            movieSourceCount++;
            bcMovieCount++;
            fMovies++;
          }
          catalogOccurrenceCount.set(d.id, (catalogOccurrenceCount.get(d.id) || 0) + 1);
          return {
            addonId: BINGECAT_ADDON_ID,
            type: d.type,
            catalogId: d.id,
            genre: d.genre ?? null,
            displayName: d.name,
            supportsSkip: d.supportsSkip,
            requiresGenre: d.requiresGenre,
            genres: d.genres || [],
            order: sIdx
          };
        });
        totalFolders++;
        return {
          id: spec.id,
          slug: spec.slug,
          title: spec.title,
          description: spec.description,
          hideTitle: false,
          enabled: true,
          hidden: false,
          coverImageUrl: '',
          coverEmoji: '🎬',
          heroBackdropUrl: '',
          titleLogoUrl: '',
          tileShape: 'LANDSCAPE',
          order: fIdx,
          movieCount: fMovies,
          seriesCount: fSeries,
          sources
        };
      });

      groups.push({
        id: 'bingecat-ai',
        slug: 'bingecat-ai',
        title: 'Bingecat AI',
        description: `Bingecat AI Assistant (${bingecatDescriptors.length} personalized catalogs)`,
        pinToTop: false,
        enabled: true,
        hidden: false,
        showInHome: false,
        discoverOnly: false,
        focusGlowEnabled: false,
        viewMode: 'FOLLOW_LAYOUT',
        showAllTab: true,
        backdropImageUrl: '',
        order: groups.length,
        folderCount: bcFolders.length,
        sourceCount: bcSourceCount,
        movieSourceCount: bcMovieCount,
        seriesSourceCount: bcSeriesCount,
        folders: bcFolders
      });
    }

    const sharedCatalogIds = Array.from(catalogOccurrenceCount.entries())
      .filter(([, count]) => count > 1)
      .map(([id]) => id);

    return {
      groups,
      stats: {
        totalRootGroups: groups.length,
        totalFolders,
        totalSources,
        movieSourceCount,
        seriesSourceCount,
        uniqueCatalogIds: catalogOccurrenceCount.size,
        sharedCatalogIds
      }
    };
  }

  private parseLiveFusionWidgets(
    widgets: any[],
    referenceGroups: EnrichedXperienceGroup[],
    manifestCatalogs: XperienceCatalogDescriptor[] = []
  ): {
    homeGroups: EnrichedXperienceGroup[];
    homeCatalogs: XperienceCatalogDescriptor[];
    homeOrder: XperienceHomeOrderItem[];
  } {
    const manifestMap = new Map<string, XperienceCatalogDescriptor>();
    for (const c of manifestCatalogs) {
      const key = `${c.type}:${c.id}`;
      if (!manifestMap.has(key)) {
        manifestMap.set(key, c);
      }
    }

    const refGroupsById = new Map<string, EnrichedXperienceGroup>();
    const refGroupsBySlug = new Map<string, EnrichedXperienceGroup>();
    const refFoldersById = new Map<string, EnrichedXperienceFolder>();

    for (const rg of referenceGroups) {
      refGroupsById.set(rg.id.toLowerCase(), rg);
      refGroupsBySlug.set(rg.slug.toLowerCase(), rg);
      for (const rf of rg.folders) {
        refFoldersById.set(rf.id.toLowerCase(), rf);
      }
    }

    const homeGroups: EnrichedXperienceGroup[] = [];
    const homeCatalogs: XperienceCatalogDescriptor[] = [];
    const homeOrder: XperienceHomeOrderItem[] = [];
    const usedGroupSlugs = new Set<string>();
    const usedGroupIds = new Set<string>();
    const usedWidgetIds = new Set<string>();

    for (let wIdx = 0; wIdx < widgets.length; wIdx++) {
      const w = widgets[wIdx];
      if (!w || typeof w !== 'object') continue;
      if (w.enabled === false || w.hidden === true || w.visible === false || w.isHidden === true) {
        continue;
      }

      if (w.type === 'collection.row' || w.dataSource?.kind === 'collection') {
        const rawId = String(w.id || '').replace(/^collection\./i, '').trim() || slugify(w.title || `collection-${wIdx}`);
        const title = String(w.title || rawId);
        let groupId = rawId;
        if (usedGroupIds.has(groupId.toLowerCase())) {
          groupId = `${rawId}-${wIdx}`;
        }
        usedGroupIds.add(groupId.toLowerCase());

        let baseSlug = slugify(title) || slugify(rawId) || `collection-${wIdx}`;
        if (usedGroupSlugs.has(baseSlug)) {
          baseSlug = `${baseSlug}-${wIdx}`;
        }
        usedGroupSlugs.add(baseSlug);

        const refGroup =
          refGroupsById.get(rawId.toLowerCase()) ||
          refGroupsBySlug.get(slugify(title)) ||
          undefined;

        const refFoldersByGroupId = new Map<string, EnrichedXperienceFolder>();
        const refFoldersByGroupSlug = new Map<string, EnrichedXperienceFolder>();
        if (refGroup) {
          for (const rf of refGroup.folders) {
            refFoldersByGroupId.set(rf.id.toLowerCase(), rf);
            refFoldersByGroupSlug.set(rf.slug.toLowerCase(), rf);
          }
        }

        const rawItems: any[] = (Array.isArray(w.dataSource?.payload?.items)
          ? w.dataSource.payload.items
          : []
        ).filter(
          (item: any) =>
            item &&
            item.enabled !== false &&
            item.hidden !== true &&
            item.visible !== false &&
            item.isHidden !== true
        );

        let groupMovieCount = 0;
        let groupSeriesCount = 0;
        let groupSourceCount = 0;

        const groupSlug = baseSlug;
        const folders: EnrichedXperienceFolder[] = rawItems.map((item, fIdx) => {
          const folderId = String(item?.id || `folder-${fIdx}`);
          const folderTitle = String(item?.title || folderId);
          const folderSlug = slugify(folderTitle) || slugify(folderId) || `folder-${fIdx}`;
          const refFolder =
            refFoldersByGroupId.get(folderId.toLowerCase()) ||
            refFoldersByGroupSlug.get(folderSlug) ||
            refFoldersById.get(folderId.toLowerCase());

          const rawDataSources: any[] = Array.isArray(item?.dataSources) ? item.dataSources : [];
          let fMovieCount = 0;
          let fSeriesCount = 0;

          const sources: EnrichedXperienceSource[] = rawDataSources
            .filter(ds => ds && (ds.kind === 'addonCatalog' || ds.catalogId || ds.payload?.catalogId))
            .map((ds, sIdx) => {
              const payload = ds.payload || ds;
              const { type, catalogId } = parseFusionCatalogId(payload.catalogId, payload.type);
              const descriptor = manifestMap.get(`${type}:${catalogId}`);
              const refSrc =
                refFolder?.sources.find(s => s.type === type && s.catalogId === catalogId) ||
                refFolder?.sources.find(s => s.catalogId === catalogId);

              groupSourceCount++;
              if (type === 'movie') {
                groupMovieCount++;
                fMovieCount++;
              } else {
                groupSeriesCount++;
                fSeriesCount++;
              }

              const rawGenre = payload.genre ?? payload.extra?.genre ?? refSrc?.genre ?? null;
              const rawAddon = String(payload.addonId || '');
              const addonId =
                rawAddon.includes('xperience-app.com') || !rawAddon
                  ? XPERIENCE_ADDON_ID
                  : rawAddon;

              return {
                addonId,
                type,
                catalogId,
                genre: rawGenre && rawGenre !== 'None' ? String(rawGenre) : null,
                displayName: descriptor?.name || refSrc?.displayName || formatFallbackCatalogName(catalogId),
                supportsSkip: descriptor?.supportsSkip ?? true,
                requiresGenre: descriptor?.requiresGenre ?? false,
                genres: descriptor?.genres || [],
                order: sIdx
              };
            });

          const coverImageUrl =
            typeof item?.imageURL === 'string' && item.imageURL.trim()
              ? item.imageURL.trim()
              : refFolder?.coverImageUrl || `https://art.kaptain.stream/${groupSlug}/${folderSlug}/kaptain/cover.png`;
          const heroBackdropUrl =
            refFolder?.heroBackdropUrl ||
            coverImageUrl ||
            `https://art.kaptain.stream/${groupSlug}/${folderSlug}/live/backdrop.jpg`;
          const titleLogoUrl = refFolder?.titleLogoUrl || `https://art.kaptain.stream/${groupSlug}/${folderSlug}/kaptain/logo.png`;

          return {
            id: folderId,
            slug: folderSlug,
            title: folderTitle,
            ...(refFolder?.description ? { description: refFolder.description } : {}),
            hideTitle: typeof item?.hideTitle === 'boolean' ? item.hideTitle : Boolean(refFolder?.hideTitle),
            enabled: true,
            hidden: false,
            coverImageUrl,
            coverEmoji: refFolder?.coverEmoji ?? null,
            heroBackdropUrl,
            titleLogoUrl,
            tileShape: normalizeTileShape(item?.imageAspect, refFolder?.tileShape),
            order: fIdx,
            movieCount: fMovieCount,
            seriesCount: fSeriesCount,
            sources
          };
        });

        const backdropImageUrl =
          refGroup?.backdropImageUrl ||
          folders.find(f => f.heroBackdropUrl)?.heroBackdropUrl ||
          folders.find(f => f.coverImageUrl)?.coverImageUrl ||
          '';

        if (folders.length === 0) continue;

        const enrichedGroup: EnrichedXperienceGroup = {
          id: groupId,
          slug: baseSlug,
          title,
          ...(refGroup?.description ? { description: refGroup.description } : {}),
          pinToTop: Boolean(refGroup?.pinToTop),
          enabled: true,
          hidden: false,
          showInHome: true,
          discoverOnly: false,
          focusGlowEnabled: Boolean(refGroup?.focusGlowEnabled),
          viewMode: refGroup?.viewMode || 'FOLLOW_LAYOUT',
          showAllTab: refGroup?.showAllTab !== false,
          backdropImageUrl,
          order: homeGroups.length,
          folderCount: folders.length,
          sourceCount: groupSourceCount,
          movieSourceCount: groupMovieCount,
          seriesSourceCount: groupSeriesCount,
          folders
        };

        homeGroups.push(enrichedGroup);
        homeOrder.push({
          kind: 'group',
          id: enrichedGroup.id,
          slug: enrichedGroup.slug,
          title: enrichedGroup.title,
          order: wIdx
        });
        continue;
      }

      if (w.type === 'row.classic' || w.dataSource?.kind === 'addonCatalog') {
        const payload = w.dataSource?.payload || {};
        const fallbackId = String(w.id || '').replace(/^catalog\./i, '');
        const { type, catalogId } = parseFusionCatalogId(
          payload.catalogId || fallbackId,
          payload.type
        );
        if (!catalogId) continue;

        const baseWidgetId = String(w.id || `classic-${wIdx}`).trim();
        const widgetId = usedWidgetIds.has(baseWidgetId)
          ? `${baseWidgetId}-${wIdx}`
          : baseWidgetId;
        usedWidgetIds.add(widgetId);
        const rawGenre = payload.genre ?? payload.extra?.genre ?? null;
        const genre =
          rawGenre && rawGenre !== 'None' && rawGenre !== 'All'
            ? String(rawGenre).trim()
            : null;
        const manifestMatch = manifestMap.get(`${type}:${catalogId}`);
        const rawDesc =
          typeof w.description === 'string' && w.description.trim()
            ? w.description.trim()
            : manifestMatch?.description;
        const rawAspect = w.presentation?.aspectRatio;
        const aspectRatio: 'wide' | 'square' | 'poster' | undefined =
          rawAspect === 'poster' || rawAspect === 'square' || rawAspect === 'wide'
            ? rawAspect
            : undefined;

        const descriptor: XperienceCatalogDescriptor = {
          id: catalogId,
          type,
          name: String(w.title || manifestMatch?.name || formatFallbackCatalogName(catalogId)),
          ...(rawDesc ? { description: rawDesc } : {}),
          group: manifestMatch?.group || 'featured',
          groupLabel: manifestMatch?.groupLabel || 'Xperience Home',
          genres: manifestMatch?.genres || [],
          requiresGenre: manifestMatch?.requiresGenre ?? false,
          requiresSearch: false,
          supportsSkip: manifestMatch?.supportsSkip ?? true,
          isHomeCatalog: true,
          showInHome: true,
          manifestOrder: wIdx,
          ...(genre ? { genre } : {}),
          widgetId
        };

        homeCatalogs.push(descriptor);
        homeOrder.push({
          kind: 'catalog',
          id: catalogId,
          type,
          name: descriptor.name,
          order: wIdx,
          ...(aspectRatio ? { aspectRatio } : {}),
          ...(genre ? { genre } : {}),
          widgetId
        });
      }
    }

    const prioritizedOrder = [
      ...homeOrder.filter(item => item.kind === 'catalog'),
      ...homeOrder.filter(item => item.kind === 'group')
    ].map((item, idx) => ({ ...item, order: idx }));

    return { homeGroups, homeCatalogs, homeOrder: prioritizedOrder };
  }

  getEnrichedGroups(manifestCatalogs: XperienceCatalogDescriptor[] = []): {
    groups: EnrichedXperienceGroup[];
    stats: {
      totalRootGroups: number;
      totalFolders: number;
      totalSources: number;
      movieSourceCount: number;
      seriesSourceCount: number;
      uniqueCatalogIds: number;
      sharedCatalogIds: string[];
    };
  } {
    return this.buildEnrichedGroupsFromRaw(this.loadGroups(), manifestCatalogs);
  }

  async getEnrichedGroupsLive(
    manifestCatalogs: XperienceCatalogDescriptor[] = [],
    forceRefresh = false
  ) {
    const base = this.buildEnrichedGroupsFromRaw(this.loadGroups(), manifestCatalogs);
    // When imported Nuvio custom collections are loaded, keep them authoritative so every folder & source resolves cleanly.
    if (base.groups.length > 0) {
      return base;
    }

    const liveRes = await this.fetchLiveFusionWidgets(forceRefresh).catch(() => ({
      ok: false as const,
      error: 'Failed to fetch live widgets'
    }));

    if (!liveRes.ok || liveRes.widgets.length === 0) {
      return base;
    }

    const { homeGroups } = this.parseLiveFusionWidgets(
      liveRes.widgets,
      base.groups,
      manifestCatalogs
    );
    if (homeGroups.length === 0) return base;

    return {
      groups: homeGroups,
      stats: {
        ...base.stats,
        totalRootGroups: homeGroups.length,
        totalFolders: homeGroups.reduce((a, g) => a + g.folders.length, 0),
        totalSources: homeGroups.reduce((a, g) => a + g.sourceCount, 0)
      }
    };
  }

  async getHomeConfiguration(
    manifestCatalogs: XperienceCatalogDescriptor[] = [],
    opts?: { forceRefresh?: boolean }
  ) {
    const forceRefresh = Boolean(opts?.forceRefresh);
    const { groups: refGroups, stats } = this.buildEnrichedGroupsFromRaw(
      this.loadGroups(),
      manifestCatalogs
    );

    const liveRes = await this.fetchLiveFusionWidgets(forceRefresh);

    let source: 'xperience-live' | 'xperience-snapshot-fallback' = 'xperience-snapshot-fallback';
    let liveSyncError: string | undefined;
    let homeGroups: EnrichedXperienceGroup[] = [];
    let homeCatalogs: XperienceCatalogDescriptor[] = [];
    let homeOrder: XperienceHomeOrderItem[] = [];
    const allGroups = [...refGroups];

    if (liveRes.ok) {
      source = 'xperience-live';
      const parsed = this.parseLiveFusionWidgets(
        liveRes.widgets,
        refGroups,
        manifestCatalogs
      );
      homeGroups = parsed.homeGroups;
      // Keep only general non-AI catalogs on Home; AI recommendation catalogs move to For You
      homeCatalogs = parsed.homeCatalogs.filter(c => !isAiRecommendationCatalog(c));
      homeOrder = parsed.homeOrder.filter(entry => {
        if (entry.kind === 'group') return true;
        return !isAiRecommendationCatalog({ id: entry.id, name: entry.name });
      });

      // Retain imported Nuvio groups as the canonical directory while appending any live-only groups
      if (homeGroups.length > 0) {
        const refById = new Set(refGroups.map(g => g.id.toLowerCase()));
        const refBySlug = new Set(refGroups.map(g => g.slug.toLowerCase()));
        for (const lg of homeGroups) {
          if (!refById.has(lg.id.toLowerCase()) && !refBySlug.has(lg.slug.toLowerCase())) {
            allGroups.push({ ...lg, order: allGroups.length });
          }
        }
      }

      // Append enabled non-AI Bingecat Home catalogs (weekly charts & top 10 lists)
      const bingecatHomeCatalogs = manifestCatalogs
        .filter(c => c.addonId === BINGECAT_ADDON_ID && c.isHomeCatalog && !isAiRecommendationCatalog(c))
        .sort((a, b) => a.manifestOrder - b.manifestOrder);
      const existingCatKeys = new Set(homeCatalogs.map(c => `${c.type}:${c.id}`));
      for (const bc of bingecatHomeCatalogs) {
        const key = `${bc.type}:${bc.id}`;
        if (!existingCatKeys.has(key)) {
          existingCatKeys.add(key);
          homeCatalogs.push(bc);
          homeOrder.push({
            kind: 'catalog',
            id: bc.id,
            type: bc.type,
            name: bc.name,
            order: homeOrder.length
          });
        }
      }

      // When live widgets provide 0 collection groups, promote key curated collection hubs onto Home
      if (homeGroups.length === 0 && refGroups.length > 0) {
        const refBySlug = new Map(refGroups.map(g => [g.slug.toLowerCase(), g]));
        const promoted: EnrichedXperienceGroup[] = [];
        for (const slug of PROMOTED_HOME_COLLECTION_SLUGS) {
          const match = refBySlug.get(slug);
          if (match && match.enabled !== false && !match.hidden && match.folders.length > 0) {
            promoted.push({
              ...match,
              showInHome: true,
              discoverOnly: false
            });
          }
        }
        homeGroups = promoted;

        // Interleave promoted hubs and non-AI weekly catalogs cleanly:
        // Spotlight -> Trending Weekly Movies/Series -> Streaming Services -> Top Watched -> Discover -> Top 10 Anime -> Genres -> Anime -> Moods & Vibes
        const orderedCatalogs = [...homeCatalogs];
        const interleavedOrder: XperienceHomeOrderItem[] = [];
        let gIdx = 0;
        let cIdx = 0;
        if (promoted[gIdx]) {
          const g = promoted[gIdx++];
          interleavedOrder.push({ kind: 'group', id: g.id, slug: g.slug, title: g.title, order: interleavedOrder.length });
        }
        // Take first two Trending Weekly catalogs right below Spotlight
        for (let i = 0; i < 2 && orderedCatalogs[cIdx]; i++) {
          const c = orderedCatalogs[cIdx++];
          interleavedOrder.push({
            kind: 'catalog',
            id: c.id,
            type: c.type,
            name: c.name,
            order: interleavedOrder.length,
            ...(c.genre ? { genre: c.genre } : {}),
            ...(c.widgetId ? { widgetId: c.widgetId } : {})
          });
        }
        while (gIdx < promoted.length || cIdx < orderedCatalogs.length) {
          if (promoted[gIdx]) {
            const g = promoted[gIdx++];
            interleavedOrder.push({ kind: 'group', id: g.id, slug: g.slug, title: g.title, order: interleavedOrder.length });
          }
          if (orderedCatalogs[cIdx]) {
            const c = orderedCatalogs[cIdx++];
            interleavedOrder.push({
              kind: 'catalog',
              id: c.id,
              type: c.type,
              name: c.name,
              order: interleavedOrder.length,
              ...(c.genre ? { genre: c.genre } : {}),
              ...(c.widgetId ? { widgetId: c.widgetId } : {})
            });
          }
        }
        homeOrder = interleavedOrder;
      }
    } else {
      liveSyncError = liveRes.error;
      const eligibleGroups = refGroups.filter(
        g => g.enabled !== false && !g.hidden && g.showInHome !== false && !g.discoverOnly
      );
      const pinnedGroups = eligibleGroups.filter(g => g.pinToTop);
      const unpinnedGroups = eligibleGroups.filter(g => !g.pinToTop);
      homeGroups = [...pinnedGroups, ...unpinnedGroups];
      homeCatalogs = manifestCatalogs
        .filter(c => c.isHomeCatalog && !isAiRecommendationCatalog(c))
        .sort((a, b) => a.manifestOrder - b.manifestOrder);
      homeOrder = [
        ...homeGroups.map((g, idx) => ({
          kind: 'group' as const,
          id: g.id,
          slug: g.slug,
          title: g.title,
          order: idx
        })),
        ...homeCatalogs.map((c, idx) => ({
          kind: 'catalog' as const,
          id: c.id,
          type: c.type,
          name: c.name,
          order: homeGroups.length + idx
        }))
      ];
    }

    const hashInput = JSON.stringify({
      source,
      homeOrder,
      groups: homeGroups.map(g => ({
        id: g.id,
        title: g.title,
        description: g.description || '',
        pinToTop: g.pinToTop,
        enabled: g.enabled,
        hidden: g.hidden,
        showInHome: g.showInHome,
        discoverOnly: g.discoverOnly,
        viewMode: g.viewMode,
        folders: g.folders.map(f => ({
          id: f.id,
          title: f.title,
          description: f.description || '',
          coverImageUrl: f.coverImageUrl,
          heroBackdropUrl: f.heroBackdropUrl,
          hideTitle: f.hideTitle,
          sources: f.sources.map(s => ({
            type: s.type,
            catalogId: s.catalogId,
            genre: s.genre || null
          }))
        }))
      })),
      catalogs: homeCatalogs.map(c => ({
        id: c.id,
        type: c.type,
        name: c.name,
        description: c.description || '',
        genre: c.genre || null,
        widgetId: c.widgetId || '',
        order: c.manifestOrder
      }))
    });

    const configHash = crypto.createHash('sha256').update(hashInput).digest('hex').slice(0, 16);

    return {
      configHash,
      syncedAt: new Date().toISOString(),
      source,
      ...(liveSyncError ? { liveSyncError } : {}),
      totalRootGroups: allGroups.length,
      homeGroupCount: homeGroups.length,
      homeCatalogCount: homeCatalogs.length,
      homeOrder,
      homeGroups,
      allGroups,
      homeCatalogs,
      stats
    };
  }

  getEnrichedGroup(
    groupIdOrSlug: string,
    manifestCatalogs: XperienceCatalogDescriptor[] = []
  ): EnrichedXperienceGroup | null {
    const clean = groupIdOrSlug.toLowerCase().trim();
    const { groups } = this.getEnrichedGroups(manifestCatalogs);
    return (
      groups.find(
        g =>
          g.id.toLowerCase() === clean ||
          g.slug.toLowerCase() === clean ||
          g.title.toLowerCase() === clean
      ) || null
    );
  }

  async getEnrichedGroupLive(
    groupIdOrSlug: string,
    manifestCatalogs: XperienceCatalogDescriptor[] = [],
    forceRefresh = false
  ): Promise<EnrichedXperienceGroup | null> {
    const clean = groupIdOrSlug.toLowerCase().trim();
    const { groups } = await this.getEnrichedGroupsLive(manifestCatalogs, forceRefresh);
    return (
      groups.find(
        g =>
          g.id.toLowerCase() === clean ||
          g.slug.toLowerCase() === clean ||
          g.title.toLowerCase() === clean
      ) || null
    );
  }

  getEnrichedFolder(
    groupIdOrSlug: string,
    folderIdOrSlug: string,
    manifestCatalogs: XperienceCatalogDescriptor[] = []
  ): { group: EnrichedXperienceGroup; folder: EnrichedXperienceFolder } | null {
    const group = this.getEnrichedGroup(groupIdOrSlug, manifestCatalogs);
    if (!group) return null;
    const cleanFolder = folderIdOrSlug.toLowerCase().trim();
    const folder = group.folders.find(
      f =>
        f.id.toLowerCase() === cleanFolder ||
        f.slug.toLowerCase() === cleanFolder ||
        f.title.toLowerCase() === cleanFolder
    );
    if (!folder) return null;
    return { group, folder };
  }

  async getEnrichedFolderLive(
    groupIdOrSlug: string,
    folderIdOrSlug: string,
    manifestCatalogs: XperienceCatalogDescriptor[] = [],
    forceRefresh = false
  ): Promise<{ group: EnrichedXperienceGroup; folder: EnrichedXperienceFolder } | null> {
    const group = await this.getEnrichedGroupLive(groupIdOrSlug, manifestCatalogs, forceRefresh);
    if (!group) return null;
    const cleanFolder = folderIdOrSlug.toLowerCase().trim();
    const folder = group.folders.find(
      f =>
        f.id.toLowerCase() === cleanFolder ||
        f.slug.toLowerCase() === cleanFolder ||
        f.title.toLowerCase() === cleanFolder
    );
    if (!folder) return null;
    return { group, folder };
  }

  verifyRegistry() {
    const groups = this.loadGroups();
    let totalFolders = 0;
    let totalSources = 0;
    let movieSources = 0;
    let seriesSources = 0;
    const catalogIds = new Map<string, number>();

    const groupSummaries = groups.map((g, idx) => {
      const folderCount = Array.isArray(g.folders) ? g.folders.length : 0;
      totalFolders += folderCount;
      let sourceCount = 0;
      for (const f of g.folders || []) {
        const srcs = f.catalogSources || f.sources || [];
        sourceCount += srcs.length;
        for (const s of srcs) {
          if (s.type === 'series') seriesSources++;
          else movieSources++;
          catalogIds.set(s.catalogId, (catalogIds.get(s.catalogId) || 0) + 1);
        }
      }
      totalSources += sourceCount;
      return {
        index: idx + 1,
        id: g.id,
        title: g.title,
        folderCount,
        sourceCount
      };
    });

    const expectedRootGroups = groups.map(g => g.title);

    const results = expectedRootGroups.map((expectedTitle, i) => {
      const found = groups.find(g => g.title.toLowerCase() === expectedTitle.toLowerCase());
      return {
        rootGroupIndex: i + 1,
        title: expectedTitle,
        status: found ? ('PASS' as const) : ('FAIL' as const),
        folderCount: found ? found.folders.length : 0
      };
    });

    const passed = results.filter(r => r.status === 'PASS').length;
    const failed = results.filter(r => r.status === 'FAIL').length;

    return {
      checkedAt: new Date().toISOString(),
      totalRootGroups: groups.length,
      expectedRootGroupsCount: expectedRootGroups.length,
      totalFolders,
      totalSources,
      movieSources,
      seriesSources,
      uniqueCatalogIds: catalogIds.size,
      sharedCatalogIds: Array.from(catalogIds.entries())
        .filter(([, count]) => count > 1)
        .map(([id]) => id),
      allPassed: failed === 0 && groups.length > 0,
      passed,
      failed,
      groupSummaries,
      results
    };
  }

  getGroup(titleOrId: string): XperienceJsonGroup | null {
    const groups = this.loadGroups();
    const clean = titleOrId.toLowerCase().trim();
    return groups.find(g => g.id.toLowerCase() === clean || g.title.toLowerCase() === clean) || null;
  }
}

export const xperienceJsonRegistry = new XperienceJsonRegistryService();
