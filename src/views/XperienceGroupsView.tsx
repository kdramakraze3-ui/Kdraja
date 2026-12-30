import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Search,
  RefreshCw,
  AlertCircle,
  X,
  SlidersHorizontal,
  Eye,
  EyeOff
} from 'lucide-react';
import { useSecondaryHeroVisibility } from '../hooks/useSecondaryHeroVisibility.js';
import { NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import {
  HeroCatalogSourceRef,
  PageLayoutConfig,
  RowConfig,
  createDefaultHeroConfig,
  sortRowsWithPinned
} from '../types/layoutConfig.js';
import { api } from '../services/api.js';
import { useRouter } from '../router/index.js';
import { sortCatalog, SortOption } from '../utils/catalogSort.js';
import {
  EnrichedXperienceFolder,
  EnrichedXperienceGroup,
  EnrichedXperienceSource
} from '../utils/xperienceDistribution.js';
import { FolderTile } from '../components/xperience/FolderTile.js';
import { FolderHeroBackdropCase } from '../components/xperience/FolderHeroBackdropCase.js';
import {
  applyDynamicCoverResults,
  markDynamicCoverError,
  markDynamicCoverLoaded,
  revalidateDynamicCovers,
  useDynamicCover
} from '../hooks/useDynamicCover.js';
import { useCustomizablePageLayout } from '../hooks/useCustomizablePageLayout.js';
import { ConfigurableHero } from '../components/customization/ConfigurableHero.js';
import { CustomizationToolbar } from '../components/customization/CustomizationToolbar.js';
import { HeroManagerModal } from '../components/customization/HeroManagerModal.js';
import { RowManagerModal } from '../components/customization/RowManagerModal.js';
import { StyledCatalogRow } from '../components/customization/StyledCatalogRow.js';
import { HubFilterState } from '../components/customization/HubFilterBar.js';
import { recordRecentDestination } from '../utils/recentDestinations.js';

export type { EnrichedXperienceSource, EnrichedXperienceFolder, EnrichedXperienceGroup };

interface XperienceGroupsViewProps {
  initialGroupId?: string;
  initialFolderId?: string;
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  onShowToast?: (msg: string) => void;
}

interface SourceFeedState {
  items: NormalizedMediaStub[];
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  error?: string;
}

const DEFAULT_HUB_FILTER: HubFilterState = {
  mediaType: 'all',
  sort: 'default'
};

function getCatalogFeedKey(
  type: 'movie' | 'series',
  catalogId: string,
  genre?: string | null
): string {
  const cleanGenre = genre && genre !== 'All' && genre !== 'None' ? genre.trim() : '';
  return cleanGenre ? `${type}:${catalogId}:${cleanGenre}` : `${type}:${catalogId}`;
}

export const XperienceGroupsView: React.FC<XperienceGroupsViewProps> = ({
  initialGroupId,
  initialFolderId,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio,
  onShowToast
}) => {
  const { navigate } = useRouter();
  const [isSecondaryHeroVisible, , toggleSecondaryHeroVisible] = useSecondaryHeroVisibility();

  const [groups, setGroups] = useState<EnrichedXperienceGroup[]>([]);
  const [stats, setStats] = useState<{
    totalRootGroups: number;
    totalFolders: number;
    totalSources: number;
    movieSourceCount: number;
    seriesSourceCount: number;
    uniqueCatalogIds: number;
    sharedCatalogIds: string[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState<HubFilterState>(DEFAULT_HUB_FILTER);
  const [folderSearchQuery, setFolderSearchQuery] = useState('');
  const [folderGenreFilter, setFolderGenreFilter] = useState<string>('all');
  const [hubFilters, setHubFilters] = useState<Record<string, HubFilterState>>({});
  const [catalogSorts, setCatalogSorts] = useState<Record<string, SortOption>>({});
  const [sourceFeeds, setSourceFeeds] = useState<Record<string, SourceFeedState>>({});
  const [heroPrimaryFailed, setHeroPrimaryFailed] = useState(false);
  const [heroSecondaryFailed, setHeroSecondaryFailed] = useState(false);
  const [heroTertiaryFailed, setHeroTertiaryFailed] = useState(false);
  const [heroLogoFailed, setHeroLogoFailed] = useState(false);
  const [isHeroManagerOpen, setIsHeroManagerOpen] = useState(false);
  const [isRowManagerOpen, setIsRowManagerOpen] = useState(false);

  const fetchingKeysRef = useRef<Set<string>>(new Set());

  const loadGroups = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getXperienceGroups(forceRefresh);
      const loadedGroups: EnrichedXperienceGroup[] = data.groups || [];
      setGroups(loadedGroups);
      setStats(data.stats || null);
      if (forceRefresh && loadedGroups.length > 0) {
        const previewUrls = loadedGroups
          .flatMap(g => g.folders.slice(0, 4).map(f => f.coverImageUrl))
          .filter(Boolean)
          .slice(0, 48);
        if (previewUrls.length > 0) {
          revalidateDynamicCovers(previewUrls, { force: true }).catch(() => {});
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load Xperience JSON root groups.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGroups(false);
  }, [loadGroups]);

  // Reset transient folder UI states when switching hubs/folders
  useEffect(() => {
    setFolderFilter(DEFAULT_HUB_FILTER);
    setFolderSearchQuery('');
    setFolderGenreFilter('all');
    setHeroPrimaryFailed(false);
    setHeroSecondaryFailed(false);
    setHeroTertiaryFailed(false);
    setHeroLogoFailed(false);
    setSearchQuery('');
    setIsHeroManagerOpen(false);
    setIsRowManagerOpen(false);
  }, [initialGroupId, initialFolderId]);

  const activeGroup = useMemo(() => {
    if (!initialGroupId || groups.length === 0) return null;
    const clean = initialGroupId.toLowerCase().trim();
    return (
      groups.find(
        g =>
          g.id.toLowerCase() === clean ||
          g.slug.toLowerCase() === clean ||
          g.title.toLowerCase() === clean
      ) || null
    );
  }, [groups, initialGroupId]);


  const activeFolder = useMemo(() => {
    if (!activeGroup || !initialFolderId) return null;
    const clean = initialFolderId.toLowerCase().trim();
    return (
      activeGroup.folders.find(
        f =>
          f.id.toLowerCase() === clean ||
          f.slug.toLowerCase() === clean ||
          f.title.toLowerCase() === clean
      ) || null
    );
  }, [activeGroup, initialFolderId]);

  const folderPrimaryHeroUrl = activeFolder?.heroBackdropUrl || activeFolder?.coverImageUrl || '';
  const folderSecondaryHeroUrl =
    activeFolder?.coverImageUrl && activeFolder.coverImageUrl !== folderPrimaryHeroUrl
      ? activeFolder.coverImageUrl
      : '';
  const folderTertiaryHeroUrl =
    activeGroup?.backdropImageUrl &&
    activeGroup.backdropImageUrl !== folderPrimaryHeroUrl &&
    activeGroup.backdropImageUrl !== folderSecondaryHeroUrl
      ? activeGroup.backdropImageUrl
      : '';

  const dynamicFolderHeroPrimary = useDynamicCover(folderPrimaryHeroUrl);
  const dynamicFolderHeroSecondary = useDynamicCover(folderSecondaryHeroUrl);
  const dynamicFolderHeroTertiary = useDynamicCover(folderTertiaryHeroUrl);
  const dynamicFolderLogo = useDynamicCover(activeFolder?.titleLogoUrl || '');
  const dynamicGroupBackdrop = useDynamicCover(activeGroup?.backdropImageUrl || '');

  useEffect(() => {
    setHeroPrimaryFailed(false);
  }, [dynamicFolderHeroPrimary.src]);

  useEffect(() => {
    setHeroSecondaryFailed(false);
  }, [dynamicFolderHeroSecondary.src]);

  useEffect(() => {
    setHeroTertiaryFailed(false);
  }, [dynamicFolderHeroTertiary.src]);

  useEffect(() => {
    setHeroLogoFailed(false);
  }, [dynamicFolderLogo.src]);

  // Whenever a folder is opened or reopened, conditionally revalidate its cover/backdrop/logo URLs
  // so updated artwork at the exact same URL appears immediately without redundant reloads when unchanged.
  useEffect(() => {
    if (!activeGroup || !activeFolder) return;
    const urls = [
      activeFolder.coverImageUrl,
      activeFolder.heroBackdropUrl,
      activeFolder.titleLogoUrl
    ].filter(Boolean);
    if (urls.length > 0) {
      revalidateDynamicCovers(urls, { minIntervalMs: 0 }).catch(() => {});
    }
  }, [activeGroup?.id, activeFolder?.id, activeFolder?.coverImageUrl, activeFolder?.heroBackdropUrl, activeFolder?.titleLogoUrl]);

  // When a group hub opens (or is returned to), softly revalidate up to visible folders with cooldown
  useEffect(() => {
    if (!activeGroup || activeFolder) return;
    const urls = activeGroup.folders
      .slice(0, 24)
      .map(f => f.coverImageUrl)
      .filter(Boolean);
    if (urls.length > 0) {
      revalidateDynamicCovers(urls, { minIntervalMs: 12000 }).catch(() => {});
    }
  }, [activeGroup?.id, activeFolder]);

  // Track recently visited Hub or Folder for the Navigation Drawer's RECENT section
  useEffect(() => {
    if (!activeGroup) return;
    const fallbackThumb = activeGroup.backdropImageUrl || activeGroup.folders[0]?.coverImageUrl;
    if (activeFolder) {
      recordRecentDestination({
        id: `folder:${activeGroup.slug}:${activeFolder.slug}`,
        type: 'folder',
        title: activeFolder.title,
        subtitle: activeGroup.title,
        path: `/group/${encodeURIComponent(activeGroup.slug)}/folder/${encodeURIComponent(activeFolder.slug)}`,
        thumbnailUrl: dynamicFolderHeroPrimary.src || activeFolder.coverImageUrl || fallbackThumb
      });
    } else {
      recordRecentDestination({
        id: `group:${activeGroup.slug}`,
        type: 'group',
        title: activeGroup.title,
        subtitle: `${activeGroup.folderCount} folders`,
        path: `/group/${encodeURIComponent(activeGroup.slug)}`,
        thumbnailUrl: dynamicGroupBackdrop.src || fallbackThumb
      });
    }
  }, [activeGroup?.slug, activeGroup?.title, activeGroup?.folderCount, activeGroup?.backdropImageUrl, activeGroup?.folders, activeFolder?.slug, activeFolder?.title, activeFolder?.coverImageUrl, dynamicFolderHeroPrimary.src, dynamicGroupBackdrop.src]);

  // Fetch a single source catalog from Xperience Add-on
  const fetchSourceFeed = useCallback(
    async (
      src: { type: 'movie' | 'series'; catalogId: string; displayName: string; genre?: string | null },
      skip = 0,
      append = false,
      forceRefresh = false
    ) => {
      const key = getCatalogFeedKey(src.type, src.catalogId, src.genre);
      if (!append && !forceRefresh && fetchingKeysRef.current.has(key)) {
        return;
      }
      fetchingKeysRef.current.add(key);

      setSourceFeeds(prev => ({
        ...prev,
        [key]: {
          items: prev[key]?.items || [],
          hasMore: prev[key]?.hasMore || false,
          loading: !append,
          loadingMore: append,
          error: undefined
        }
      }));

      try {
        const res = await api.getXperienceCatalogItems(src.type, src.catalogId, {
          skip: skip > 0 ? skip : undefined,
          genre: src.genre || undefined,
          forceRefresh
        });

        if (res.error) {
          setSourceFeeds(prev => ({
            ...prev,
            [key]: {
              items: prev[key]?.items || [],
              hasMore: false,
              loading: false,
              loadingMore: false,
              error: res.error
            }
          }));
          return;
        }

        const nextItems = res.items || [];
        setSourceFeeds(prev => {
          const existing = prev[key]?.items || [];
          const merged = append
            ? [...existing, ...nextItems.filter(n => !existing.some(e => e.id === n.id))]
            : nextItems;
          return {
            ...prev,
            [key]: {
              items: merged,
              hasMore: Boolean(res.hasMore && nextItems.length > 0),
              loading: false,
              loadingMore: false
            }
          };
        });
      } catch (err: any) {
        setSourceFeeds(prev => ({
          ...prev,
          [key]: {
            items: prev[key]?.items || [],
            hasMore: false,
            loading: false,
            loadingMore: false,
            error: err?.message || `Failed to load ${src.displayName}`
          }
        }));
      } finally {
        fetchingKeysRef.current.delete(key);
      }
    },
    []
  );

  // Build independent default layout for the active Hub (any of the 19 Root Groups)
  const hubScopeKey = activeGroup ? `hub:${activeGroup.slug}` : 'hub:__directory__';

  const defaultHubLayout: PageLayoutConfig = useMemo(() => {
    if (!activeGroup) {
      return {
        scopeKey: 'hub:__directory__',
        hero: createDefaultHeroConfig(),
        rows: [],
        updatedAt: new Date().toISOString()
      };
    }

    if (
      activeGroup.slug.toLowerCase() === 'genres' ||
      activeGroup.title.toLowerCase() === 'genres'
    ) {
      return {
        scopeKey: `hub:${activeGroup.slug}`,
        hero: createDefaultHeroConfig({
          visible: false,
          sourceCatalog: null
        }),
        rows: [],
        updatedAt: new Date().toISOString()
      };
    }

    // Gather unique sources in JSON order for default hero + representative featured hub rows
    const pickedKeys = new Set<string>();
    const allGroupSources: Array<{ folder: EnrichedXperienceFolder; src: EnrichedXperienceSource }> = [];
    for (const folder of activeGroup.folders) {
      for (const src of folder.sources) {
        const key = getCatalogFeedKey(src.type, src.catalogId, src.genre);
        if (pickedKeys.has(key)) continue;
        pickedKeys.add(key);
        allGroupSources.push({ folder, src });
      }
    }

    // Balance up to 2 Movie and up to 2 Series sources by default if available
    const movieEntries = allGroupSources.filter(e => e.src.type === 'movie');
    const seriesEntries = allGroupSources.filter(e => e.src.type === 'series');
    const representative: Array<{ folder: EnrichedXperienceFolder; src: EnrichedXperienceSource }> = [];
    for (let i = 0; i < 2; i++) {
      if (movieEntries[i]) representative.push(movieEntries[i]);
      if (seriesEntries[i]) representative.push(seriesEntries[i]);
    }
    if (representative.length < 4) {
      for (const entry of allGroupSources) {
        if (representative.length >= 4) break;
        if (!representative.includes(entry)) representative.push(entry);
      }
    }

    const heroLead = allGroupSources[0];
    const rows: RowConfig[] = representative.map(({ folder, src }, idx) => {
      const typeLabel = src.type === 'series' ? 'Series' : 'Movies';
      return {
        id: `hub-${activeGroup.slug}-row-${idx}-${src.type}-${src.catalogId}`,
        kind: 'xperience-catalog',
        enabled: true,
        pinned: false,
        featured: false,
        displayTitle: `${src.displayName} — ${typeLabel}`,
        subtitle: `${activeGroup.title} · ${folder.title}`,
        cardStyle: 'landscape',
        visibleCount: 20,
        density: 'comfortable',
        catalogSource: {
          type: src.type,
          catalogId: src.catalogId,
          genre: src.genre ?? null,
          originalName: src.displayName,
          groupSlug: activeGroup.slug,
          folderSlug: folder.slug
        }
      };
    });

    return {
      scopeKey: `hub:${activeGroup.slug}`,
      hero: createDefaultHeroConfig({
        visible: true,
        mode: 'auto',
        rotationSeconds: 7,
        sourceType: 'mixed',
        sourceCatalog: heroLead
          ? {
              type: heroLead.src.type,
              catalogId: heroLead.src.catalogId,
              displayName: heroLead.src.displayName,
              genre: heroLead.src.genre,
              groupSlug: activeGroup.slug,
              groupTitle: activeGroup.title,
              folderSlug: heroLead.folder.slug,
              folderTitle: heroLead.folder.title
            }
          : null
      }),
      rows,
      updatedAt: new Date().toISOString()
    };
  }, [activeGroup]);

  const {
    activeLayout: activeHubLayout,
    draftLayout: draftHubLayout,
    isEditMode: isHubEditMode,
    isPreviewMode: isHubPreviewMode,
    hasUnsavedChanges: hasHubUnsavedChanges,
    enterEditMode: enterHubEditMode,
    togglePreview: toggleHubPreview,
    updateDraftHero: updateHubDraftHero,
    updateDraftRows: updateHubDraftRows,
    saveChanges: saveHubChanges,
    cancelChanges: cancelHubChanges,
    restoreDefaults: restoreHubDefaults
  } = useCustomizablePageLayout(hubScopeKey, defaultHubLayout);

  // Level 2 Group views are strictly folders-only directories (no hero, no rows)
  useEffect(() => {
    // No-op for group views: feeds are only loaded when entering a specific folder (Level 3)
  }, []);

  // Build independent customizable layout for Level 3 Final End Folder (/group/:groupId/folder/:folderId)
  const folderScopeKey =
    activeGroup && activeFolder
      ? `folder:${activeGroup.slug}:${activeFolder.slug}`
      : 'folder:__none__';

  const defaultFolderLayout: PageLayoutConfig = useMemo(() => {
    if (!activeGroup || !activeFolder) {
      return {
        scopeKey: 'folder:__none__',
        hero: createDefaultHeroConfig(),
        rows: [],
        updatedAt: new Date().toISOString()
      };
    }

    const rows: RowConfig[] = activeFolder.sources.map(src => {
      const typeLabel = src.type === 'series' ? 'Series' : 'Movies';
      const genreSuffix = src.genre ? `-${src.genre}` : '';
      return {
        id: `folder-${activeGroup.slug}-${activeFolder.slug}-row-${src.order}-${src.type}-${src.catalogId}${genreSuffix}`,
        kind: 'xperience-catalog',
        enabled: true,
        pinned: false,
        featured: false,
        displayTitle: `${src.displayName} — ${typeLabel}`,
        subtitle: `${activeFolder.title} · ${src.catalogId}`,
        cardStyle: 'landscape',
        visibleCount: 20,
        density: 'comfortable',
        catalogSource: {
          type: src.type,
          catalogId: src.catalogId,
          genre: src.genre ?? null,
          originalName: src.displayName,
          groupSlug: activeGroup.slug,
          folderSlug: activeFolder.slug
        }
      };
    });

    return {
      scopeKey: `folder:${activeGroup.slug}:${activeFolder.slug}`,
      hero: createDefaultHeroConfig({
        visible: true,
        mode: 'auto',
        rotationSeconds: 7,
        sourceType: 'mixed',
        sourceCatalog: null
      }),
      rows,
      updatedAt: new Date().toISOString()
    };
  }, [activeGroup, activeFolder]);

  const {
    activeLayout: activeFolderLayout,
    draftLayout: draftFolderLayout,
    isEditMode: isFolderEditMode,
    isPreviewMode: isFolderPreviewMode,
    hasUnsavedChanges: hasFolderUnsavedChanges,
    enterEditMode: enterFolderEditMode,
    togglePreview: toggleFolderPreview,
    updateDraftHero: updateFolderDraftHero,
    updateDraftRows: updateFolderDraftRows,
    saveChanges: saveFolderChanges,
    cancelChanges: cancelFolderChanges,
    restoreDefaults: restoreFolderDefaults
  } = useCustomizablePageLayout(folderScopeKey, defaultFolderLayout);

  // Level 3: Load all folder sources plus any user-added folder rows or custom hero catalog
  useEffect(() => {
    if (!activeFolder) return;

    activeFolder.sources.forEach(src => {
      const key = getCatalogFeedKey(src.type, src.catalogId, src.genre);
      if (!sourceFeeds[key] && !fetchingKeysRef.current.has(key)) {
        fetchSourceFeed(src, 0, false, false);
      }
    });

    const folderHeroSources = [
      ...(activeFolderLayout.hero.sourceCatalog ? [activeFolderLayout.hero.sourceCatalog] : []),
      ...(activeFolderLayout.hero.sourceCatalogs || [])
    ];
    for (const heroSrc of folderHeroSources) {
      if (!heroSrc?.catalogId) continue;
      const key = getCatalogFeedKey(heroSrc.type, heroSrc.catalogId, heroSrc.genre);
      if (!sourceFeeds[key] && !fetchingKeysRef.current.has(key)) {
        fetchSourceFeed({
          type: heroSrc.type,
          catalogId: heroSrc.catalogId,
          displayName: heroSrc.displayName,
          genre: heroSrc.genre
        });
      }
    }

    for (const row of activeFolderLayout.rows) {
      if (row.kind === 'xperience-catalog' && row.enabled && row.catalogSource?.catalogId) {
        const key = getCatalogFeedKey(
          row.catalogSource.type,
          row.catalogSource.catalogId,
          row.catalogSource.genre
        );
        if (!sourceFeeds[key] && !fetchingKeysRef.current.has(key)) {
          fetchSourceFeed({
            type: row.catalogSource.type,
            catalogId: row.catalogSource.catalogId,
            displayName: row.catalogSource.originalName || row.displayTitle,
            genre: row.catalogSource.genre
          });
        }
      }
    }
  }, [activeFolder, activeFolderLayout.hero.sourceCatalog, activeFolderLayout.hero.sourceCatalogs, activeFolderLayout.rows, sourceFeeds, fetchSourceFeed]);

  const visibleFolderRows = useMemo(() => {
    const ordered = sortRowsWithPinned(activeFolderLayout.rows).filter(r => r.enabled);
    if (folderFilter.mediaType === 'all') return ordered;
    return ordered.filter(r => {
      if (r.kind !== 'xperience-catalog' || !r.catalogSource) return true;
      return r.catalogSource.type === folderFilter.mediaType;
    });
  }, [activeFolderLayout.rows, folderFilter.mediaType]);

  const folderAvailableGenres = useMemo(() => {
    if (!activeFolder) return [];
    const counts = new Map<string, number>();
    for (const row of visibleFolderRows) {
      if (row.kind !== 'xperience-catalog' || !row.catalogSource) continue;
      const key = getCatalogFeedKey(
        row.catalogSource.type,
        row.catalogSource.catalogId,
        row.catalogSource.genre
      );
      const items = sourceFeeds[key]?.items || [];
      for (const item of items) {
        for (const g of item.genres || []) {
          const clean = String(g || '').trim();
          if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
        }
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name]) => name);
  }, [activeFolder, visibleFolderRows, sourceFeeds]);

  const filterFolderItems = useCallback(
    (items: NormalizedMediaStub[]): NormalizedMediaStub[] => {
      const q = folderSearchQuery.trim().toLowerCase();
      const targetGenre = folderGenreFilter !== 'all' ? folderGenreFilter.toLowerCase() : '';
      if (!q && !targetGenre) return items;

      return items.filter(item => {
        if (targetGenre) {
          const hasGenre = (item.genres || []).some(
            g => String(g || '').trim().toLowerCase() === targetGenre
          );
          if (!hasGenre) return false;
        }
        if (q) {
          const inTitle = item.title.toLowerCase().includes(q);
          const inYear = item.year ? String(item.year).includes(q) : false;
          const inGenres = (item.genres || []).some(g =>
            String(g || '').toLowerCase().includes(q)
          );
          const inTagline = item.tagline ? item.tagline.toLowerCase().includes(q) : false;
          if (!inTitle && !inYear && !inGenres && !inTagline) return false;
        }
        return true;
      });
    },
    [folderSearchQuery, folderGenreFilter]
  );

  const activeFolderHeroItems = useMemo(() => {
    if (!activeFolder) return [];
    const leadSrc = activeFolder.sources[0] || null;
    const configuredSrc = activeFolderLayout.hero.sourceCatalog || null;
    const isCustomCatalogOverride = Boolean(
      configuredSrc &&
        leadSrc &&
        (configuredSrc.type !== leadSrc.type ||
          configuredSrc.catalogId !== leadSrc.catalogId ||
          (configuredSrc.genre || null) !== (leadSrc.genre || null))
    );

    if (isCustomCatalogOverride && configuredSrc) {
      const raw =
        sourceFeeds[
          getCatalogFeedKey(configuredSrc.type, configuredSrc.catalogId, configuredSrc.genre)
        ]?.items || [];
      return sortCatalog(filterFolderItems(raw), folderFilter.sort);
    }

    const filteredPoolSources =
      folderFilter.mediaType === 'all'
        ? activeFolder.sources
        : activeFolder.sources.filter(s => s.type === folderFilter.mediaType);
    const poolSources =
      filteredPoolSources.length > 0 ? filteredPoolSources : activeFolder.sources;

    const lists = poolSources
      .map(s => {
        const raw = sourceFeeds[getCatalogFeedKey(s.type, s.catalogId, s.genre)]?.items || [];
        return sortCatalog(filterFolderItems(raw), folderFilter.sort);
      })
      .filter(arr => arr.length > 0);

    if (lists.length === 0) return [];

    // Interleave across all folder sources (Movies & Series) so the hero represents the whole folder
    const merged: NormalizedMediaStub[] = [];
    const seen = new Set<string>();
    const maxLen = Math.max(...lists.map(l => l.length));
    for (let i = 0; i < maxLen && merged.length < 12; i++) {
      for (const list of lists) {
        const item = list[i];
        if (!item || !item.id || seen.has(item.id)) continue;
        if (!item.backdropUrl && !item.posterUrl) continue;
        seen.add(item.id);
        merged.push(item);
        if (merged.length >= 12) break;
      }
    }
    return sortCatalog(merged, folderFilter.sort);
  }, [activeFolder, activeFolderLayout.hero.sourceCatalog, folderFilter.mediaType, folderFilter.sort, sourceFeeds, filterFolderItems]);

  const activeFolderHeroLoading = useMemo(() => {
    if (!activeFolder || activeFolderHeroItems.length > 0) return false;
    const configuredSources = [
      ...(activeFolderLayout.hero.sourceCatalog ? [activeFolderLayout.hero.sourceCatalog] : []),
      ...(activeFolderLayout.hero.sourceCatalogs || [])
    ];
    for (const configuredSrc of configuredSources) {
      if (!configuredSrc?.catalogId) continue;
      const feed =
        sourceFeeds[
          getCatalogFeedKey(configuredSrc.type, configuredSrc.catalogId, configuredSrc.genre)
        ];
      if (feed?.loading) return true;
    }
    return activeFolder.sources.some(src => {
      const feed = sourceFeeds[getCatalogFeedKey(src.type, src.catalogId, src.genre)];
      return !feed || (feed.loading && feed.items.length === 0);
    });
  }, [
    activeFolder,
    activeFolderHeroItems.length,
    activeFolderLayout.hero.sourceCatalog,
    activeFolderLayout.hero.sourceCatalogs,
    sourceFeeds
  ]);

  const handleOpenSeeAll = (
    src: { type: 'movie' | 'series'; catalogId: string; displayName: string },
    rawItems: NormalizedMediaStub[],
    activeSort: SortOption,
    titleOverride?: string
  ) => {
    const path = `/see-all/xperience/${src.type}/${encodeURIComponent(src.catalogId)}`;
    const backTo =
      activeGroup && activeFolder
        ? `/group/${encodeURIComponent(activeGroup.slug)}/folder/${encodeURIComponent(activeFolder.slug)}`
        : activeGroup
        ? `/group/${encodeURIComponent(activeGroup.slug)}`
        : '/groups';
    const typeLabel = src.type === 'series' ? 'Series' : 'Movies';
    const title =
      titleOverride ||
      (activeFolder ? `${activeFolder.title} · ${src.displayName}` : src.displayName);
    const subtitle = `${activeGroup?.title || 'Xperience'} · ${typeLabel} · ${src.catalogId}`;
    const payload = { path, title, subtitle, items: rawItems, backTo, sort: activeSort };
    try {
      sessionStorage.setItem('pineapple_see_all_context', JSON.stringify(payload));
    } catch {}
    navigate(path, { state: payload });
  };

  // Global search results across all 355 folders when on the All Groups screen
  const globalFolderSearchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || activeGroup) return [];
    const matches: Array<{ group: EnrichedXperienceGroup; folder: EnrichedXperienceFolder }> = [];
    for (const g of groups) {
      for (const f of g.folders) {
        if (
          f.title.toLowerCase().includes(q) ||
          g.title.toLowerCase().includes(q) ||
          f.sources.some(
            s => s.displayName.toLowerCase().includes(q) || s.catalogId.toLowerCase().includes(q)
          )
        ) {
          matches.push({ group: g, folder: f });
        }
      }
    }
    return matches;
  }, [groups, searchQuery, activeGroup]);

  const activeHubFilter: HubFilterState = activeGroup
    ? hubFilters[activeGroup.slug] || DEFAULT_HUB_FILTER
    : DEFAULT_HUB_FILTER;

  const setActiveHubFilter = (next: HubFilterState) => {
    if (!activeGroup) return;
    setHubFilters(prev => ({
      ...prev,
      [activeGroup.slug]: next
    }));
  };

  const resetActiveHubFilter = () => {
    if (!activeGroup) return;
    setHubFilters(prev => {
      const copy = { ...prev };
      delete copy[activeGroup.slug];
      return copy;
    });
  };

  const filteredGroupFolders = useMemo(() => {
    if (!activeGroup) return [];
    const q = searchQuery.trim().toLowerCase();

    const list = activeGroup.folders.filter(f => {
      if (activeHubFilter.mediaType === 'movie' && f.movieCount === 0) return false;
      if (activeHubFilter.mediaType === 'series' && f.seriesCount === 0) return false;
      if (!q) return true;
      return (
        f.title.toLowerCase().includes(q) ||
        f.sources.some(
          s => s.displayName.toLowerCase().includes(q) || s.catalogId.toLowerCase().includes(q)
        )
      );
    });

    if (activeHubFilter.sort === 'az') {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    if (activeHubFilter.sort === 'za') {
      return [...list].sort((a, b) => b.title.localeCompare(a.title));
    }
    if (activeHubFilter.sort === 'popular') {
      return [...list].sort((a, b) => b.sources.length - a.sources.length);
    }
    return list;
  }, [activeGroup, searchQuery, activeHubFilter]);

  const folderActiveFilterCount =
    (folderFilter.mediaType !== 'all' ? 1 : 0) +
    (folderFilter.sort !== 'default' ? 1 : 0) +
    (folderSearchQuery.trim() ? 1 : 0) +
    (folderGenreFilter !== 'all' ? 1 : 0);

  const hubActiveFilterCount =
    (activeHubFilter.mediaType !== 'all' ? 1 : 0) +
    (activeHubFilter.sort !== 'default' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  const activeHubHeroItems = useMemo(() => {
    const src = activeHubLayout.hero.sourceCatalog;
    if (src?.catalogId && (activeHubFilter.mediaType === 'all' || src.type === activeHubFilter.mediaType)) {
      const raw = sourceFeeds[getCatalogFeedKey(src.type, src.catalogId, src.genre)]?.items || [];
      return sortCatalog(raw, activeHubFilter.sort);
    }
    if (activeGroup) {
      const candidate = activeGroup.folders
        .flatMap(f => f.sources)
        .find(s => activeHubFilter.mediaType === 'all' || s.type === activeHubFilter.mediaType);
      if (candidate) {
        const raw =
          sourceFeeds[getCatalogFeedKey(candidate.type, candidate.catalogId, candidate.genre)]?.items || [];
        return sortCatalog(raw, activeHubFilter.sort);
      }
    }
    return [];
  }, [activeHubLayout.hero.sourceCatalog, activeHubFilter.mediaType, activeHubFilter.sort, activeGroup, sourceFeeds]);

  const activeHubHeroLoading = useMemo(() => {
    const heroSources = [
      ...(activeHubLayout.hero.sourceCatalog ? [activeHubLayout.hero.sourceCatalog] : []),
      ...(activeHubLayout.hero.sourceCatalogs || [])
    ];
    if (heroSources.length === 0) return false;
    return heroSources.some(src => {
      const feed = sourceFeeds[getCatalogFeedKey(src.type, src.catalogId, src.genre)];
      return Boolean(feed?.loading && feed.items.length === 0);
    });
  }, [activeHubLayout.hero.sourceCatalog, activeHubLayout.hero.sourceCatalogs, sourceFeeds]);

  const getXperienceHeroCatalogItems = useCallback(
    (src: HeroCatalogSourceRef): NormalizedMediaStub[] => {
      const raw = sourceFeeds[getCatalogFeedKey(src.type, src.catalogId, src.genre)]?.items || [];
      if (activeFolder) {
        if (folderFilter.mediaType !== 'all' && src.type !== folderFilter.mediaType) {
          return [];
        }
        return sortCatalog(filterFolderItems(raw), folderFilter.sort);
      }
      if (activeHubFilter.mediaType !== 'all' && src.type !== activeHubFilter.mediaType) {
        return [];
      }
      return sortCatalog(raw, activeHubFilter.sort);
    },
    [sourceFeeds, activeFolder, folderFilter.mediaType, folderFilter.sort, filterFolderItems, activeHubFilter.mediaType, activeHubFilter.sort]
  );

  const hubPageCatalogs = useMemo<HeroCatalogSourceRef[]>(() => {
    if (!activeGroup) return [];
    const out: HeroCatalogSourceRef[] = [];
    const seen = new Set<string>();
    for (const row of activeHubLayout.rows) {
      if (row.kind !== 'xperience-catalog' || !row.catalogSource?.catalogId) continue;
      const src = row.catalogSource;
      const key = getCatalogFeedKey(src.type, src.catalogId, src.genre);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        type: src.type,
        catalogId: src.catalogId,
        displayName: row.displayTitle || src.originalName || src.catalogId,
        genre: src.genre,
        groupSlug: activeGroup.slug,
        groupTitle: activeGroup.title,
        folderSlug: src.folderSlug,
        folderTitle: row.subtitle
      });
    }
    for (const folder of activeGroup.folders) {
      for (const src of folder.sources) {
        const key = getCatalogFeedKey(src.type, src.catalogId, src.genre);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          type: src.type,
          catalogId: src.catalogId,
          displayName: src.displayName,
          genre: src.genre,
          groupSlug: activeGroup.slug,
          groupTitle: activeGroup.title,
          folderSlug: folder.slug,
          folderTitle: folder.title
        });
      }
    }
    return out;
  }, [activeGroup, activeHubLayout.rows]);

  const folderPageCatalogs = useMemo<HeroCatalogSourceRef[]>(() => {
    if (!activeGroup || !activeFolder) return [];
    const out: HeroCatalogSourceRef[] = [];
    const seen = new Set<string>();
    for (const src of activeFolder.sources) {
      const key = getCatalogFeedKey(src.type, src.catalogId, src.genre);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        type: src.type,
        catalogId: src.catalogId,
        displayName: src.displayName,
        genre: src.genre,
        groupSlug: activeGroup.slug,
        groupTitle: activeGroup.title,
        folderSlug: activeFolder.slug,
        folderTitle: activeFolder.title
      });
    }
    for (const row of activeFolderLayout.rows) {
      if (row.kind !== 'xperience-catalog' || !row.catalogSource?.catalogId) continue;
      const src = row.catalogSource;
      const key = getCatalogFeedKey(src.type, src.catalogId, src.genre);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        type: src.type,
        catalogId: src.catalogId,
        displayName: row.displayTitle || src.originalName || src.catalogId,
        genre: src.genre,
        groupSlug: activeGroup.slug,
        groupTitle: activeGroup.title,
        folderSlug: activeFolder.slug,
        folderTitle: activeFolder.title
      });
    }
    return out;
  }, [activeGroup, activeFolder, activeFolderLayout.rows]);

  const visibleHubRows = useMemo(() => {
    const ordered = sortRowsWithPinned(activeHubLayout.rows).filter(r => r.enabled);
    if (activeHubFilter.mediaType === 'all') return ordered;
    return ordered.filter(r => {
      if (r.kind !== 'xperience-catalog' || !r.catalogSource) return true;
      return r.catalogSource.type === activeHubFilter.mediaType;
    });
  }, [activeHubLayout.rows, activeHubFilter.mediaType]);

  if (loading && groups.length === 0) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-3 text-stone-400">
        <div className="w-8 h-8 rounded-full border-2 border-amber-400/20 border-t-amber-400 animate-spin" />
        <span className="text-xs font-mono uppercase tracking-wider text-stone-500">
          Loading Xperience Root Groups...
        </span>
      </div>
    );
  }

  if (error && groups.length === 0) {
    return (
      <div className="min-h-[60vh] max-w-3xl mx-auto px-4 py-12">
        <div className="p-6 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-red-200 text-sm">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => loadGroups(true)}
            className="px-4 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  // Persistent 19 Root Groups Switcher Bar (60-inch TV-scaled)
  const renderRootGroupSwitcher = () => (
    <nav
      aria-label="Xperience Root Groups"
      className="flex items-center gap-2 overflow-x-auto pb-3 pt-1 px-1 no-scrollbar border-b border-white/[0.08]"
    >
      <button
        type="button"
        onClick={() => navigate('/groups')}
        className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          !activeGroup
            ? 'bg-white text-zinc-950 font-bold shadow-sm'
            : 'text-stone-300 hover:text-white hover:bg-white/[0.08]'
        }`}
      >
        {groups.length > 0 ? `All ${groups.length} Groups` : 'All Groups'}
      </button>
      {groups.map(g => {
        const isCurrent = activeGroup?.id === g.id;
        return (
          <button
            key={g.id}
            type="button"
            onClick={() => navigate(`/group/${encodeURIComponent(g.slug)}`)}
            className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
              isCurrent
                ? 'bg-white text-zinc-950 font-bold shadow-sm'
                : 'text-stone-300 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            {g.title} ({g.folderCount})
          </button>
        );
      })}
    </nav>
  );

  // ============================================================================
  // LEVEL 3: FINAL END FOLDER VIEW (Cinematic Hero Showcase + Configurable Folder Rows)
  // ============================================================================
  if (activeGroup && activeFolder) {
    const heroImage =
      dynamicFolderHeroPrimary.src && !heroPrimaryFailed
        ? dynamicFolderHeroPrimary.src
        : dynamicFolderHeroSecondary.src && !heroSecondaryFailed
        ? dynamicFolderHeroSecondary.src
        : dynamicFolderHeroTertiary.src && !heroTertiaryFailed
        ? dynamicFolderHeroTertiary.src
        : '';
    const hasLogo = Boolean(dynamicFolderLogo.src) && !heroLogoFailed;

    const handleSaveFolder = async () => {
      await saveFolderChanges();
      onShowToast?.(`${activeFolder.title} layout saved`);
    };

    const handleRestoreFolder = async () => {
      await restoreFolderDefaults();
      onShowToast?.(`Restored default ${activeFolder.title} layout`);
    };

    const handleRefreshFolder = async () => {
      activeFolder.sources.forEach(s => fetchSourceFeed(s, 0, false, true));
      revalidateDynamicCovers(
        [
          activeFolder.coverImageUrl,
          activeFolder.heroBackdropUrl,
          activeFolder.titleLogoUrl
        ],
        { force: true }
      ).catch(() => {});
      api
        .getXperienceFolder(activeGroup.id, activeFolder.id, true)
        .then(res => applyDynamicCoverResults(res?.coverStates))
        .catch(() => {});
    };

    const folderHeroBrandBadge = hasLogo ? (
      <div className="flex items-center gap-2.5">
        <img
          src={dynamicFolderLogo.src}
          alt={activeFolder.title}
          referrerPolicy="no-referrer"
          onLoad={() => markDynamicCoverLoaded(dynamicFolderLogo.originalUrl)}
          onError={() => {
            markDynamicCoverError(dynamicFolderLogo.originalUrl);
            setHeroLogoFailed(true);
          }}
          className="max-h-9 sm:max-h-12 w-auto max-w-[190px] object-contain object-left drop-shadow-[0_4px_14px_rgba(0,0,0,0.92)]"
        />
        <span className="text-[11px] font-mono uppercase tracking-wider text-stone-300/90 hidden sm:inline drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
          {activeGroup.title}
        </span>
      </div>
    ) : (
      <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg hero-frosted-chip text-[11px] font-semibold text-amber-300">
        <span>{activeGroup.title}</span>
        <span className="text-white/40">·</span>
        <span className="text-white">{activeFolder.title}</span>
      </div>
    );

    const hasWholeFolderItemFilter =
      Boolean(folderSearchQuery.trim()) || folderGenreFilter !== 'all';

    const handleFolderFilterChange = (next: HubFilterState) => {
      if (next.sort !== folderFilter.sort) {
        const prefix = `${activeGroup.id}:${activeFolder.id}:`;
        setCatalogSorts(prev => {
          const copy = { ...prev };
          for (const k of Object.keys(copy)) {
            if (k.startsWith(prefix)) delete copy[k];
          }
          return copy;
        });
      }
      setFolderFilter(next);
    };

    const resetWholeFolderFilter = () => {
      const prefix = `${activeGroup.id}:${activeFolder.id}:`;
      setCatalogSorts(prev => {
        const copy = { ...prev };
        for (const k of Object.keys(copy)) {
          if (k.startsWith(prefix)) delete copy[k];
        }
        return copy;
      });
      setFolderFilter(DEFAULT_HUB_FILTER);
      setFolderSearchQuery('');
      setFolderGenreFilter('all');
    };

    const renderedFolderRowElements = visibleFolderRows
      .map(row => {
        if (row.kind !== 'xperience-catalog' || !row.catalogSource) return null;
        const src = row.catalogSource;
        const key = getCatalogFeedKey(src.type, src.catalogId, src.genre);
        const sortKey = `${activeGroup.id}:${activeFolder.id}:${row.id}:${key}`;
        const effectiveSort = catalogSorts[sortKey] ?? folderFilter.sort;
        const feed = sourceFeeds[key] || {
          items: [],
          hasMore: false,
          loading: true,
          loadingMore: false
        };
        const filteredItems = filterFolderItems(feed.items);
        const sortedItems = sortCatalog(filteredItems, effectiveSort);

        if (feed.error) {
          if (hasWholeFolderItemFilter) return null;
          return (
            <div
              key={row.id}
              className="mx-3.5 sm:mx-7 my-3 p-4 rounded-2xl bg-red-500/10 border border-red-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-0.5">
                <h2 className="text-base sm:text-lg font-bold font-display text-white">
                  {row.displayTitle}
                </h2>
                <p className="text-xs text-red-200 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{feed.error}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  fetchSourceFeed(
                    {
                      type: src.type,
                      catalogId: src.catalogId,
                      displayName: src.originalName || row.displayTitle,
                      genre: src.genre
                    },
                    0,
                    false,
                    true
                  )
                }
                className="px-3.5 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
              >
                Retry Catalog
              </button>
            </div>
          );
        }

        if (!feed.loading && sortedItems.length === 0) {
          if (hasWholeFolderItemFilter) {
            return null;
          }
          return (
            <div
              key={row.id}
              className="mx-3.5 sm:mx-7 my-3 p-4 rounded-2xl bg-white/[0.02] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div>
                <h2 className="text-base sm:text-lg font-bold font-display text-white">
                  {row.displayTitle}
                </h2>
                <p className="text-xs text-stone-400">
                  No items returned by Xperience add-on for catalog{' '}
                  <span className="font-mono text-stone-300">{src.catalogId}</span>.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  fetchSourceFeed(
                    {
                      type: src.type,
                      catalogId: src.catalogId,
                      displayName: src.originalName || row.displayTitle,
                      genre: src.genre
                    },
                    0,
                    false,
                    true
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-stone-300 hover:text-white cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
              >
                Reload
              </button>
            </div>
          );
        }

        return (
          <StyledCatalogRow
            key={row.id}
            config={row}
            items={sortedItems}
            trackingMap={trackingMap}
            isLoading={feed.loading && feed.items.length === 0}
            hasMore={feed.hasMore && !hasWholeFolderItemFilter}
            isLoadingMore={feed.loadingMore}
            sort={effectiveSort}
            onSortChange={nextSort =>
              setCatalogSorts(prev => ({ ...prev, [sortKey]: nextSort }))
            }
            onSelect={onSelectMedia}
            onQuickAction={onQuickAction}
            onOpenNuvio={onOpenNuvio}
            onLoadMore={() =>
              fetchSourceFeed(
                {
                  type: src.type,
                  catalogId: src.catalogId,
                  displayName: src.originalName || row.displayTitle,
                  genre: src.genre
                },
                feed.items.length,
                true,
                false
              )
            }
            onSeeMore={() =>
              handleOpenSeeAll(
                {
                  type: src.type,
                  catalogId: src.catalogId,
                  displayName: src.originalName || row.displayTitle
                },
                sortedItems,
                effectiveSort,
                row.displayTitle
              )
            }
          />
        );
      })
      .filter(Boolean);

    const isFolderHeroShown = isSecondaryHeroVisible && activeFolderLayout.hero.visible !== false;

    return (
      <div className="flex flex-col w-full max-w-[1880px] min-h-screen h-auto mx-auto pb-20 gap-5 overflow-visible animate-smooth-in">
        {/* Navigation Breadcrumb & Controls Bar when Hero is toggled off */}
        {activeGroup && activeFolder && !isFolderHeroShown && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 sm:px-7 pt-2 pb-1 border-b border-white/[0.08]">
            <nav
              aria-label="Folder breadcrumb"
              className="flex items-center gap-1.5 text-xs text-stone-200 px-3 py-1.5 rounded-xl hero-frosted-chip min-w-0"
            >
              <button
                type="button"
                onClick={() => navigate('/groups')}
                className="hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                Hubs
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-stone-500 shrink-0" />
              <button
                type="button"
                onClick={() => navigate(`/group/${encodeURIComponent(activeGroup.slug)}`)}
                className="hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                {activeGroup.title}
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-stone-500 shrink-0" />
              <span className="font-bold text-amber-300 truncate">{activeFolder.title}</span>
            </nav>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={toggleSecondaryHeroVisible}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-semibold text-emerald-400 transition-all cursor-pointer whitespace-nowrap"
                title="Enable Hero View"
              >
                <Eye className="w-3.5 h-3.5 text-emerald-400" />
                <span>Show Hero</span>
              </button>

              <button
                type="button"
                onClick={handleRefreshFolder}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl hero-frosted-chip hover:bg-white/[0.14] text-xs font-semibold text-stone-100 transition-colors cursor-pointer whitespace-nowrap"
                title="Refresh folder collections"
              >
                <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden sm:inline">Refresh</span>
              </button>

              <button
                type="button"
                onClick={enterFolderEditMode}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl hero-frosted-chip hover:border-amber-400/60 text-xs font-semibold text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Customize</span>
              </button>
            </div>
          </div>
        )}

        {/* Frosted-Glass Enclosed Folder Backdrop Case (Always clean, never hidden by hero toggle) */}
        {activeGroup && activeFolder && (
          <FolderHeroBackdropCase
            visible={activeFolderLayout.hero.visible}
            title={activeFolder.title}
            eyebrow={activeGroup.title}
            subtitle={activeFolder.description || undefined}
            primaryBackdropUrl={activeFolder.heroBackdropUrl}
            secondaryBackdropUrl={activeFolder.coverImageUrl}
            tertiaryBackdropUrl={activeGroup.backdropImageUrl}
            logoUrl={activeFolder.titleLogoUrl}
          />
        )}

        {/* Full Cinematic Hero Showcase for Final End Folder (Toggled by Show/Hide Hero button) */}
        {activeGroup && activeFolder && isFolderHeroShown && (
          <ConfigurableHero
            heroConfig={activeFolderLayout.hero}
            catalogItems={activeFolderHeroItems}
            getCatalogItems={getXperienceHeroCatalogItems}
            fallbackEyebrow={`${activeGroup.title} · ${activeFolder.title}`}
            fallbackTitle={activeFolder.title}
            fallbackSubtitle={
              activeFolder.description ||
              `${activeFolder.sources.length} configured collections · ${activeFolder.movieCount} Movies · ${activeFolder.seriesCount} Series`
            }
            fallbackBackdropUrl={heroImage}
            brandBadge={folderHeroBrandBadge}
            trackingMap={trackingMap}
            onSelectMedia={onSelectMedia}
            onWatchNow={media =>
              navigate(`/sources/${media.mediaType || 'movie'}/${encodeURIComponent(media.id)}`)
            }
            onQuickAction={onQuickAction}
            activeFilterCount={folderActiveFilterCount}
            isEditMode={isFolderEditMode}
            isPreviewMode={isFolderPreviewMode}
            isLoading={activeFolderHeroLoading}
            ariaLabel={`${activeGroup.title} ${activeFolder.title} Featured Showcase`}
            topBarLeft={
              <nav
                aria-label="Folder breadcrumb"
                className="flex items-center gap-1.5 text-xs text-stone-200 px-3 py-1.5 rounded-xl hero-frosted-chip min-w-0"
              >
                <button
                  type="button"
                  onClick={() => navigate('/groups')}
                  className="hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  Hubs
                </button>
                <ChevronRight className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                <button
                  type="button"
                  onClick={() => navigate(`/group/${encodeURIComponent(activeGroup.slug)}`)}
                  className="hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {activeGroup.title}
                </button>
                <ChevronRight className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                <span className="font-bold text-amber-300 truncate">{activeFolder.title}</span>
              </nav>
            }
            topBarRight={
              !isFolderEditMode && !isFolderPreviewMode ? (
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={toggleSecondaryHeroVisible}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl hero-frosted-chip hover:bg-amber-400/20 text-xs font-semibold text-stone-200 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
                    title="Hide Hero View"
                  >
                    <EyeOff className="w-3.5 h-3.5 text-amber-400" />
                    <span>Hide Hero</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRefreshFolder}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl hero-frosted-chip hover:bg-white/[0.14] text-xs font-semibold text-stone-100 transition-colors cursor-pointer whitespace-nowrap"
                    title="Refresh folder collections"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                    <span className="hidden sm:inline">Refresh</span>
                  </button>

                  <button
                    type="button"
                    onClick={enterFolderEditMode}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl hero-frosted-chip hover:border-amber-400/60 text-xs font-semibold text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Customize</span>
                  </button>
                </div>
              ) : null
            }
            onOpenHeroManager={() => {
              enterFolderEditMode();
              setIsHeroManagerOpen(true);
            }}
            onOpenRowManager={() => {
              enterFolderEditMode();
              setIsRowManagerOpen(true);
            }}
          />
        )}

        {/* Sticky Per-Folder Customization Bar */}
        <CustomizationToolbar
          scopeLabel={activeFolder.title}
          isEditMode={isFolderEditMode}
          isPreviewMode={isFolderPreviewMode}
          hasUnsavedChanges={hasFolderUnsavedChanges}
          onEnterEditMode={enterFolderEditMode}
          onTogglePreview={toggleFolderPreview}
          onOpenHeroManager={() => setIsHeroManagerOpen(true)}
          onOpenRowManager={() => setIsRowManagerOpen(true)}
          onSaveChanges={handleSaveFolder}
          onCancelChanges={cancelFolderChanges}
          onRestoreDefaults={handleRestoreFolder}
        />

        {/* Whole-End-Folder Header (Main filter lives inside Configure Hero) */}
        <div className="px-3.5 sm:px-7">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2.5 border-b border-white/[0.06]">
            <h1 className="text-base sm:text-lg font-bold font-display text-white tracking-tight">
              {activeFolder.title} Collections
            </h1>
            <span className="text-xs text-stone-400 tabular-nums">
              {activeFolder.sources.length} collections · {activeFolder.movieCount} Movies · {activeFolder.seriesCount} Series
            </span>
          </div>
        </div>

        {/* Independent Catalog Rows for Every Source in This Folder */}
        <div className="flex flex-col w-full h-auto gap-1 overflow-visible">
          {renderedFolderRowElements.length > 0 ? (
            renderedFolderRowElements
          ) : (hasWholeFolderItemFilter || folderFilter.mediaType !== 'all') ? (
            <div className="mx-3.5 sm:mx-7 my-4 p-8 rounded-2xl bg-white/[0.02] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-sm text-stone-300">
                No titles in <span className="font-bold text-white">{activeFolder.title}</span> matched your current filter.
              </p>
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                <button
                  type="button"
                  onClick={() => {
                    enterFolderEditMode();
                    setIsHeroManagerOpen(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Adjust Filters
                </button>
                <button
                  type="button"
                  onClick={resetWholeFolderFilter}
                  className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Reset Folder Filters
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Per-Folder Hero Manager Modal */}
        <HeroManagerModal
          isOpen={isHeroManagerOpen}
          scopeLabel={`${activeGroup.title} · ${activeFolder.title}`}
          initialGroupSlug={activeGroup.slug}
          pageCatalogs={folderPageCatalogs}
          pageCatalogsLabel={activeFolder.title}
          mainFilter={{
            title: activeFolder.title,
            hasMovies: activeFolder.movieCount > 0,
            hasSeries: activeFolder.seriesCount > 0,
            movieCount: activeFolder.movieCount,
            seriesCount: activeFolder.seriesCount,
            value: folderFilter,
            onChange: handleFolderFilterChange,
            onReset: resetWholeFolderFilter,
            searchQuery: folderSearchQuery,
            onSearchChange: setFolderSearchQuery,
            searchPlaceholder: `Filter all titles in ${activeFolder.title}...`,
            genres: folderAvailableGenres,
            selectedGenre: folderGenreFilter,
            onGenreChange: setFolderGenreFilter
          }}
          draftHero={draftFolderLayout.hero}
          onUpdateDraft={updateFolderDraftHero}
          onPreview={toggleFolderPreview}
          onSave={handleSaveFolder}
          onCancel={cancelFolderChanges}
          onRestoreDefaults={handleRestoreFolder}
          onClose={() => setIsHeroManagerOpen(false)}
        />

        {/* Per-Folder Row Manager Modal */}
        <RowManagerModal
          isOpen={isRowManagerOpen}
          scopeLabel={`${activeGroup.title} · ${activeFolder.title}`}
          initialGroupSlug={activeGroup.slug}
          allowGroupRows={false}
          draftRows={draftFolderLayout.rows}
          onUpdateDraftRows={updateFolderDraftRows}
          onPreview={toggleFolderPreview}
          onSave={handleSaveFolder}
          onCancel={cancelFolderChanges}
          onRestoreDefaults={handleRestoreFolder}
          onClose={() => setIsRowManagerOpen(false)}
        />
      </div>
    );
  }

  // ============================================================================
  // LEVEL 2: CUSTOMIZABLE HUB VIEW (or Folders-Only Header View for Main Genres)
  // ============================================================================
  if (activeGroup) {
    return (
      <div className="min-h-screen w-full max-w-[1880px] mx-auto pb-20 space-y-7 animate-smooth-in">
        <div className="px-3.5 sm:px-7 pt-3">{renderRootGroupSwitcher()}</div>

        {/* Folders-Only Header for All Groups (No Hero, No Rows) */}
        <header className="px-3.5 sm:px-7">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-white/10">
            <div className="space-y-1.5">
              <nav aria-label="Group breadcrumb" className="flex items-center gap-1.5 text-xs text-stone-400">
                <button
                  type="button"
                  onClick={() => navigate('/groups')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Hubs
                </button>
                <ChevronRight className="w-3.5 h-3.5 text-stone-600" />
                <span className="font-semibold text-amber-400">{activeGroup.title}</span>
              </nav>
              <h1 className="text-2xl sm:text-4xl font-black font-display text-white tracking-tight">
                {activeGroup.title}
              </h1>
              <p className="text-xs sm:text-sm text-stone-400 tabular-nums">
                {activeGroup.description ? `${activeGroup.description} · ` : ''}
                {activeGroup.folderCount} folders · {activeGroup.movieSourceCount} Movie collections · {activeGroup.seriesSourceCount} Series collections
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-amber-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder={`Filter ${activeGroup.folderCount} folders in ${activeGroup.title}...`}
                  aria-label="Filter folders"
                  className="w-full h-11 pl-10 pr-9 rounded-xl bg-white/5 border border-white/10 text-xs sm:text-sm text-white placeholder-stone-500 focus:outline-none focus:border-amber-400 transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  revalidateDynamicCovers(
                    activeGroup.folders.map(f => f.coverImageUrl),
                    { force: true }
                  ).catch(() => {});
                  loadGroups(true);
                }}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3.5 h-11 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-stone-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                title="Refresh folders"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>
        </header>

        {/* Folders Grid Only (No Hero, No Rows) */}
        <section aria-label={`${activeGroup.title} Folders`} className="px-3.5 sm:px-7 space-y-4">
          {filteredGroupFolders.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white/[0.02] border border-white/10 text-center space-y-3">
              <p className="text-sm text-stone-400">
                No folders matched &ldquo;{searchQuery}&rdquo;.
              </p>
              {searchQuery.trim() && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold cursor-pointer"
                >
                  Clear Search
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5 sm:gap-6 py-2">
              {filteredGroupFolders.map(folder => (
                <FolderTile
                  key={folder.id}
                  group={activeGroup}
                  folder={folder}
                  onOpen={() =>
                    navigate(
                      `/group/${encodeURIComponent(activeGroup.slug)}/folder/${encodeURIComponent(folder.slug)}`
                    )
                  }
                />
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  // ============================================================================
  // LEVEL 1: ALL 19 ROOT GROUPS DIRECTORY (/groups) — 60-Inch TV Spacious Layout
  // ============================================================================
  return (
    <div className="min-h-screen w-full max-w-[1880px] mx-auto px-4 sm:px-8 lg:px-10 py-6 sm:py-8 space-y-8 animate-smooth-in">
      {renderRootGroupSwitcher()}

      {/* Header + Search across all 355 folders */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-white/10">
        <div className="space-y-2">
          <p className="text-xs sm:text-sm font-semibold tracking-wide text-amber-400">
            Xperience Folder Architecture
          </p>
          <h1 className="text-3xl sm:text-5xl lg:text-[3.25rem] font-black font-display text-white tracking-tight text-balance leading-[1.06]">
            All {groups.length || 19} Root Groups
          </h1>
          <p className="text-sm sm:text-base text-stone-300 tabular-nums">
            {stats
              ? `${stats.totalRootGroups} root groups · ${stats.totalFolders} folders · ${stats.totalSources} catalog sources (${stats.movieSourceCount} Movies · ${stats.seriesSourceCount} Series)`
              : `${groups.length} root groups`}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="relative w-full sm:w-96">
            <Search className="w-4 h-4 text-amber-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search all 355 folders (Netflix, Action, A24...)"
              className="w-full h-12 pl-11 pr-9 rounded-xl bg-white/5 border border-white/15 text-sm text-white placeholder-stone-500 focus:outline-none focus:border-amber-400 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => loadGroups(true)}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 h-12 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-sm font-semibold text-stone-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 text-amber-400 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </header>

      {/* If searching, show matching folders directly */}
      {searchQuery.trim() ? (
        <section className="space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-xl sm:text-2xl font-bold font-display text-white">
              Matching Folders ({globalFolderSearchMatches.length})
            </h2>
          </div>

          {globalFolderSearchMatches.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white/[0.02] border border-white/10 text-center text-sm text-stone-400">
              No folders matched &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5 sm:gap-6 py-2">
              {globalFolderSearchMatches.slice(0, 60).map(({ group, folder }) => (
                <div key={`${group.id}:${folder.id}`} className="space-y-1.5">
                  <div className="text-xs font-medium text-amber-400/90 px-1 truncate">
                    {group.title}
                  </div>
                  <FolderTile
                    group={group}
                    folder={folder}
                    onOpen={() =>
                      navigate(
                        `/group/${encodeURIComponent(group.slug)}/folder/${encodeURIComponent(folder.slug)}`
                      )
                    }
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        /* Show every Root Group in its exact JSON order with large TV-proportioned folders */
        <div className="space-y-12">
          {groups.map(group => {
            const previewFolders = group.folders.slice(0, 8);
            return (
              <section key={group.id} className="space-y-4 pb-8 border-b border-white/[0.06] last:border-b-0">
                <div className="flex items-baseline justify-between gap-4">
                  <div className="flex flex-wrap items-baseline gap-3.5 min-w-0">
                    <h2 className="text-2xl sm:text-3xl font-bold font-display text-white tracking-tight">
                      <button
                        type="button"
                        onClick={() => navigate(`/group/${encodeURIComponent(group.slug)}`)}
                        className="hover:text-amber-400 transition-colors cursor-pointer text-left"
                      >
                        {group.title}
                      </button>
                    </h2>
                    <span className="text-xs sm:text-sm text-stone-400 tabular-nums">
                      {group.folderCount} folders · {group.movieSourceCount} Movies · {group.seriesSourceCount} Series
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate(`/group/${encodeURIComponent(group.slug)}`)}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>Open Group ({group.folderCount})</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-stretch gap-4 sm:gap-5 overflow-x-auto py-3 px-1.5 no-scrollbar">
                  {previewFolders.map(folder => (
                    <div key={folder.id} className="flex-none w-[280px] sm:w-[340px] lg:w-[380px] xl:w-[410px]">
                      <FolderTile
                        group={group}
                        folder={folder}
                        onOpen={() =>
                          navigate(
                            `/group/${encodeURIComponent(group.slug)}/folder/${encodeURIComponent(folder.slug)}`
                          )
                        }
                      />
                    </div>
                  ))}
                  {group.folderCount > previewFolders.length && (
                    <button
                      type="button"
                      onClick={() => navigate(`/group/${encodeURIComponent(group.slug)}`)}
                      className="flex-none w-[220px] sm:w-[250px] rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border poster-glow-boundary flex flex-col items-center justify-center gap-2.5 p-5 text-center transition-colors cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-full bg-amber-400/15 border border-amber-400/40 flex items-center justify-center text-amber-300">
                        <ChevronRight className="w-6 h-6" />
                      </div>
                      <span className="text-sm font-bold text-white">
                        View All {group.folderCount} Folders
                      </span>
                      <span className="text-xs text-stone-400 tabular-nums">
                        +{group.folderCount - previewFolders.length} more
                      </span>
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
