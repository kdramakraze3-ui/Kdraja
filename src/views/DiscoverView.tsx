import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Compass,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
  Check,
  Puzzle,
  Layers,
  FolderOpen
} from 'lucide-react';
import { InstalledAddon, NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import { api } from '../services/api.js';
import { useRouter } from '../router/index.js';
import { usePosterOrientation } from '../hooks/usePosterUrlPattern.js';
import { getMediaGridClassName } from '../utils/posterPattern.js';
import { MediaCard } from '../components/media/MediaCard.js';
import { FolderTile } from '../components/xperience/FolderTile.js';
import { revalidateDynamicCovers } from '../hooks/useDynamicCover.js';
import {
  EnrichedXperienceFolder,
  EnrichedXperienceGroup,
  selectDiscoveryRootGroups
} from '../utils/xperienceDistribution.js';
import {
  StremioDiscoverCatalog,
  buildInitialExtraValues,
  collectBrowseableStremioCatalogs,
  formatStremioExtraLabel,
  getRequiredExtraKeys,
  getStremioAddonOptions,
  getStremioTypeOptions,
  mergeUniqueMediaStubs,
  normalizeStremioCatalogItem,
  pickDefaultStremioCatalog,
  pickDefaultStremioType
} from '../utils/stremioDiscover.js';

interface DiscoverViewProps {
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

type DiscoverSourceTab = 'all' | 'collections' | 'addons';

function formatExtraDefaultOption(name: string): string {
  const clean = String(name || '').trim().toLowerCase();
  if (clean === 'sort') return 'Default Sort';
  if (clean === 'genre') return 'All Genres';
  if (clean === 'year') return 'All Years';
  if (clean === 'season') return 'All Seasons';
  if (clean === 'day') return 'All Days';
  if (clean === 'region') return 'All Regions';
  if (clean === 'length') return 'All Lengths';
  return `All ${formatStremioExtraLabel(name)}`;
}

function resolveInitialSourceTab(query?: Record<string, string>): DiscoverSourceTab {
  if (query?.source === 'collections' || query?.mode === 'hubs' || query?.view === 'hubs') {
    return 'collections';
  }
  if (query?.source === 'addons' || query?.mode === 'addons') {
    return 'addons';
  }
  return 'all';
}

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const { route, navigate } = useRouter();
  const orientation = usePosterOrientation();

  const [sourceTab, setSourceTab] = useState<DiscoverSourceTab>(() =>
    resolveInitialSourceTab(route.query)
  );

  // --- Collection Lists State (Nuvio / Xperience Folders & Groups) ---
  const [collectionGroups, setCollectionGroups] = useState<EnrichedXperienceGroup[]>([]);
  const [isLoadingCollections, setIsLoadingCollections] = useState<boolean>(true);
  const [collectionsError, setCollectionsError] = useState<string | null>(null);
  const [selectedCollectionSlug, setSelectedCollectionSlug] = useState<string>(
    route.query?.collection || 'all'
  );
  const [collectionSearchQuery, setCollectionSearchQuery] = useState<string>('');
  const [collectionMediaFilter, setCollectionMediaFilter] = useState<'all' | 'movie' | 'series'>('all');
  const [showAllGroupsInAllMode, setShowAllGroupsInAllMode] = useState<boolean>(false);

  // --- Addon Lists State (Stremio Discover) ---
  const [installedAddons, setInstalledAddons] = useState<InstalledAddon[]>([]);
  const [isLoadingAddons, setIsLoadingAddons] = useState<boolean>(true);
  const [addonsError, setAddonsError] = useState<string | null>(null);

  const [selectedType, setSelectedType] = useState<string>(route.query?.type || '');
  const [selectedAddonId, setSelectedAddonId] = useState<string>(route.query?.addon || 'all');
  const [selectedCatalogKey, setSelectedCatalogKey] = useState<string>('');
  const [extraState, setExtraState] = useState<{
    catalogKey: string;
    values: Record<string, string>;
  }>({ catalogKey: '', values: {} });
  const [catalogSearchInput, setCatalogSearchInput] = useState<string>('');
  const [debouncedCatalogSearch, setDebouncedCatalogSearch] = useState<string>('');

  const [isCatalogPickerOpen, setIsCatalogPickerOpen] = useState<boolean>(false);
  const [catalogPickerFilter, setCatalogPickerFilter] = useState<string>('');
  const catalogPickerRef = useRef<HTMLDivElement | null>(null);
  const addonListsSectionRef = useRef<HTMLElement | null>(null);

  const [items, setItems] = useState<NormalizedMediaStub[]>([]);
  const [rawFetchedCount, setRawFetchedCount] = useState<number>(0);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState<boolean>(false);

  const requestSeqRef = useRef<number>(0);

  // Load Collection Lists
  const loadCollections = useCallback(async (forceRefresh = false) => {
    setIsLoadingCollections(true);
    setCollectionsError(null);
    try {
      const data = await api.getXperienceGroups(forceRefresh);
      const selected = selectDiscoveryRootGroups(data.groups || []).filter(
        g => g.folders && g.folders.length > 0
      );
      setCollectionGroups(selected);
      if (selected.length > 0) {
        const previewUrls = selected
          .flatMap(g => g.folders.slice(0, 4).map(f => f.coverImageUrl))
          .filter(Boolean)
          .slice(0, 48);
        if (previewUrls.length > 0) {
          revalidateDynamicCovers(
            previewUrls,
            forceRefresh ? { force: true } : { minIntervalMs: 15000 }
          ).catch(() => {});
        }
      }
    } catch (err: any) {
      setCollectionsError(err?.message || 'Unable to load Collection lists.');
      setCollectionGroups([]);
    } finally {
      setIsLoadingCollections(false);
    }
  }, []);

  // Load Installed Addon Lists
  const loadAddons = useCallback(async () => {
    setIsLoadingAddons(true);
    setAddonsError(null);
    try {
      const addons = await api.getInstalledAddons();
      setInstalledAddons(Array.isArray(addons) ? addons : []);
    } catch (err: any) {
      setAddonsError(err?.message || 'Unable to load installed addons.');
      setInstalledAddons([]);
    } finally {
      setIsLoadingAddons(false);
    }
  }, []);

  useEffect(() => {
    loadCollections(false);
    loadAddons();
  }, [loadCollections, loadAddons]);

  // --- Collection Lists Derived Data ---
  const collectionTotals = useMemo(() => {
    let folders = 0;
    for (const g of collectionGroups) {
      folders += g.folders?.length || g.folderCount || 0;
    }
    return {
      groupCount: collectionGroups.length,
      folderCount: folders
    };
  }, [collectionGroups]);

  const activeCollectionGroup = useMemo(() => {
    if (selectedCollectionSlug === 'all') return null;
    return (
      collectionGroups.find(
        g => g.slug.toLowerCase() === selectedCollectionSlug.toLowerCase()
      ) || null
    );
  }, [collectionGroups, selectedCollectionSlug]);

  const folderMatchesMedia = useCallback(
    (f: EnrichedXperienceFolder) => {
      if (collectionMediaFilter === 'movie') return f.movieCount > 0;
      if (collectionMediaFilter === 'series') return f.seriesCount > 0;
      return true;
    },
    [collectionMediaFilter]
  );

  const filteredCollectionGroups = useMemo(() => {
    const q = collectionSearchQuery.trim().toLowerCase();
    return collectionGroups
      .map(g => {
        const groupMatches = q ? g.title.toLowerCase().includes(q) : true;
        const folders = g.folders.filter(f => {
          if (!folderMatchesMedia(f)) return false;
          if (!q) return true;
          if (groupMatches) return true;
          return (
            f.title.toLowerCase().includes(q) ||
            f.sources.some(
              s =>
                s.displayName.toLowerCase().includes(q) ||
                s.catalogId.toLowerCase().includes(q)
            )
          );
        });
        return { ...g, folders };
      })
      .filter(g => g.folders.length > 0);
  }, [collectionGroups, collectionSearchQuery, folderMatchesMedia]);

  const displayedAllModeGroups = useMemo(() => {
    if (sourceTab === 'collections' || showAllGroupsInAllMode || collectionSearchQuery.trim()) {
      return filteredCollectionGroups;
    }
    return filteredCollectionGroups.slice(0, 6);
  }, [filteredCollectionGroups, sourceTab, showAllGroupsInAllMode, collectionSearchQuery]);

  // --- Addon Lists Derived Data ---
  const allCatalogs = useMemo(
    () => collectBrowseableStremioCatalogs(installedAddons),
    [installedAddons]
  );

  const typeOptions = useMemo(
    () => getStremioTypeOptions(allCatalogs),
    [allCatalogs]
  );

  useEffect(() => {
    if (typeOptions.length === 0) return;
    if (!selectedType || !typeOptions.some(t => t.type === selectedType)) {
      setSelectedType(pickDefaultStremioType(typeOptions, route.query?.type));
    }
  }, [typeOptions, selectedType, route.query?.type]);

  const addonOptions = useMemo(
    () => getStremioAddonOptions(allCatalogs, selectedType),
    [allCatalogs, selectedType]
  );

  const catalogsForSelection = useMemo(() => {
    return allCatalogs.filter(c => {
      if (selectedType && c.type !== selectedType) return false;
      if (selectedAddonId !== 'all' && c.addonId !== selectedAddonId) return false;
      return true;
    });
  }, [allCatalogs, selectedType, selectedAddonId]);

  const activeCatalog: StremioDiscoverCatalog | null = useMemo(() => {
    if (catalogsForSelection.length === 0) return null;
    const found = catalogsForSelection.find(c => c.key === selectedCatalogKey);
    if (found) return found;
    return pickDefaultStremioCatalog(
      allCatalogs,
      selectedType,
      selectedAddonId !== 'all' ? selectedAddonId : route.query?.addon,
      route.query?.catalog
    );
  }, [
    catalogsForSelection,
    selectedCatalogKey,
    allCatalogs,
    selectedType,
    selectedAddonId,
    route.query?.addon,
    route.query?.catalog
  ]);

  const extraValues = useMemo(() => {
    if (!activeCatalog) return {};
    if (extraState.catalogKey === activeCatalog.key) {
      return extraState.values;
    }
    return buildInitialExtraValues(activeCatalog);
  }, [activeCatalog, extraState]);

  const prevCatalogKeyRef = useRef<string>('');
  useEffect(() => {
    if (!activeCatalog) return;
    if (activeCatalog.key !== selectedCatalogKey) {
      setSelectedCatalogKey(activeCatalog.key);
    }
    if (prevCatalogKeyRef.current !== activeCatalog.key) {
      prevCatalogKeyRef.current = activeCatalog.key;
      setExtraState({
        catalogKey: activeCatalog.key,
        values: buildInitialExtraValues(activeCatalog)
      });
      setCatalogSearchInput('');
      setDebouncedCatalogSearch('');
    }
  }, [activeCatalog, selectedCatalogKey]);

  // Passive URL sync for reload/deep-link consistency
  useEffect(() => {
    if (typeof window === 'undefined' || window.location.pathname !== '/discover') return;
    const params = new URLSearchParams();
    if (sourceTab !== 'all') params.set('source', sourceTab);
    if (selectedCollectionSlug !== 'all') params.set('collection', selectedCollectionSlug);
    if (activeCatalog) {
      params.set('type', activeCatalog.type);
      if (selectedAddonId !== 'all') params.set('addon', selectedAddonId);
      params.set('catalog', activeCatalog.id);
    }
    const qs = params.toString();
    const nextUrl = qs ? `/discover?${qs}` : '/discover';
    window.history.replaceState(window.history.state, '', nextUrl);
  }, [sourceTab, selectedCollectionSlug, activeCatalog, selectedAddonId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedCatalogSearch(catalogSearchInput.trim());
    }, 320);
    return () => window.clearTimeout(timer);
  }, [catalogSearchInput]);

  useEffect(() => {
    if (!isCatalogPickerOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (catalogPickerRef.current && !catalogPickerRef.current.contains(e.target as Node)) {
        setIsCatalogPickerOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsCatalogPickerOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isCatalogPickerOpen]);

  const activeExtrasPayload = useMemo(() => {
    const payload: Record<string, string> = {};
    for (const [k, v] of Object.entries(extraValues)) {
      if (v && v.trim()) payload[k] = v.trim();
    }
    return payload;
  }, [extraValues]);

  const fetchCatalogPage = useCallback(
    async (catalog: StremioDiscoverCatalog, skip: number, append: boolean) => {
      const seq = ++requestSeqRef.current;
      if (append) {
        setIsLoadingMore(true);
      } else {
        setIsLoadingCatalog(true);
        setCatalogError(null);
      }

      try {
        const requiredKeys = getRequiredExtraKeys(catalog);
        const genreVal = activeExtrasPayload.genre || 'All';
        const res = await api.fetchAddonCatalog(
          catalog.addonId,
          catalog.type,
          catalog.id,
          skip,
          genreVal,
          catalog.supportsSearch && debouncedCatalogSearch ? debouncedCatalogSearch : undefined,
          activeExtrasPayload,
          requiredKeys
        );

        if (seq !== requestSeqRef.current) return;

        const rawList = Array.isArray(res?.items) ? res.items : [];
        const normalized = rawList
          .map(raw => normalizeStremioCatalogItem(raw, catalog.type, catalog.posterShape))
          .filter((item): item is NormalizedMediaStub => Boolean(item));

        if (append) {
          let added = 0;
          setItems(prev => {
            const merged = mergeUniqueMediaStubs(prev, normalized);
            added = merged.addedCount;
            return merged.items;
          });
          setRawFetchedCount(prev => prev + rawList.length);
          setHasMore(rawList.length >= 15 && added > 0);
        } else {
          const deduped = mergeUniqueMediaStubs([], normalized);
          setItems(deduped.items);
          setRawFetchedCount(rawList.length);
          setHasMore(rawList.length >= 15 && catalog.supportsSkip);
        }
      } catch (err: any) {
        if (seq !== requestSeqRef.current) return;
        if (!append) {
          setItems([]);
          setRawFetchedCount(0);
          setHasMore(false);
        }
        setCatalogError(err?.message || 'Failed to load catalog from addon.');
      } finally {
        if (seq === requestSeqRef.current) {
          setIsLoadingCatalog(false);
          setIsLoadingMore(false);
        }
      }
    },
    [activeExtrasPayload, debouncedCatalogSearch]
  );

  useEffect(() => {
    if (sourceTab === 'collections' || !activeCatalog) return;
    fetchCatalogPage(activeCatalog, 0, false);
  }, [sourceTab, activeCatalog, fetchCatalogPage]);

  const pickerCatalogs = useMemo(() => {
    const q = catalogPickerFilter.trim().toLowerCase();
    if (!q) return catalogsForSelection;
    return catalogsForSelection.filter(
      c =>
        c.name.toLowerCase().includes(q) ||
        c.addonName.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q)
    );
  }, [catalogsForSelection, catalogPickerFilter]);

  const activeFilterCount = useMemo(() => {
    if (!activeCatalog) return 0;
    const reqSet = new Set(getRequiredExtraKeys(activeCatalog));
    let count = 0;
    for (const [key, val] of Object.entries(extraValues)) {
      if (!val) continue;
      const descriptor = activeCatalog.filterExtras.find(e => e.name === key);
      if (reqSet.has(key) && descriptor?.options[0] === val) continue;
      count += 1;
    }
    if (debouncedCatalogSearch) count += 1;
    return count;
  }, [activeCatalog, extraValues, debouncedCatalogSearch]);

  const handleSelectType = (nextType: string) => {
    setSelectedType(nextType);
    const hasCurrentAddonInType =
      selectedAddonId === 'all' ||
      allCatalogs.some(c => c.type === nextType && c.addonId === selectedAddonId);
    const effectiveAddon = hasCurrentAddonInType ? selectedAddonId : 'all';
    if (!hasCurrentAddonInType) setSelectedAddonId('all');
    const picked = pickDefaultStremioCatalog(
      allCatalogs,
      nextType,
      effectiveAddon !== 'all' ? effectiveAddon : undefined
    );
    setSelectedCatalogKey(picked ? picked.key : '');
    setIsCatalogPickerOpen(false);
  };

  const handleSelectAddon = (nextAddonId: string) => {
    setSelectedAddonId(nextAddonId);
    const picked = pickDefaultStremioCatalog(
      allCatalogs,
      selectedType,
      nextAddonId !== 'all' ? nextAddonId : undefined
    );
    setSelectedCatalogKey(picked ? picked.key : '');
    setIsCatalogPickerOpen(false);
  };

  const handleSelectCatalog = (cat: StremioDiscoverCatalog) => {
    setSelectedCatalogKey(cat.key);
    setIsCatalogPickerOpen(false);
    setCatalogPickerFilter('');
  };

  const handleResetFilters = () => {
    if (!activeCatalog) return;
    setExtraState({
      catalogKey: activeCatalog.key,
      values: buildInitialExtraValues(activeCatalog)
    });
    setCatalogSearchInput('');
    setDebouncedCatalogSearch('');
  };

  const handleLoadMore = () => {
    if (!activeCatalog || isLoadingMore || isLoadingCatalog || !hasMore) return;
    const nextSkip = rawFetchedCount > 0 ? rawFetchedCount : items.length;
    fetchCatalogPage(activeCatalog, nextSkip, true);
  };

  const gridClassName = getMediaGridClassName(orientation);

  return (
    <div className="min-h-screen pb-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 space-y-8">
        {/* Top Workspace Header */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <Compass className="w-4 h-4 text-white shrink-0" aria-hidden="true" />
              <span className="font-medium text-zinc-300">Collections &amp; Addons</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {collectionTotals.folderCount} collection lists · {allCatalogs.length} addon lists
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold font-display text-white tracking-tight">
              Discover
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div
              role="tablist"
              aria-label="Discover source filter"
              className="inline-flex items-center p-1 rounded-xl bg-white/[0.04] border border-white/[0.08]"
            >
              {(
                [
                  { id: 'all', label: 'All Lists' },
                  { id: 'collections', label: 'Collections' },
                  { id: 'addons', label: 'Addons' }
                ] as const
              ).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  data-testid={`discover-source-${tab.id}`}
                  aria-selected={sourceTab === tab.id}
                  onClick={() => setSourceTab(tab.id)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    sourceTab === tab.id
                      ? 'bg-white text-zinc-950 font-bold'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => navigate('/addons')}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-zinc-200 hover:text-white whitespace-nowrap transition-colors cursor-pointer"
            >
              <Puzzle className="w-4 h-4 text-zinc-200 shrink-0" aria-hidden="true" />
              <span>Manage Addons</span>
            </button>
          </div>
        </header>

        {/* SECTION 1: COLLECTION LISTS */}
        {(sourceTab === 'all' || sourceTab === 'collections') && (
          <section
            aria-label="Collection Lists"
            data-testid="discover-collections-section"
            className="space-y-5"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2">
                  <FolderOpen className="w-4 h-4 text-white shrink-0" aria-hidden="true" />
                  <h2 className="text-lg sm:text-xl font-bold font-display text-white tracking-tight">
                    Collection Lists
                  </h2>
                  <span className="text-xs text-zinc-400 tabular-nums">
                    ({collectionTotals.groupCount} hubs · {collectionTotals.folderCount} lists)
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  Browse curated hubs and themed folders from your imported collections.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div
                  role="group"
                  aria-label="Collection media filter"
                  className="inline-flex items-center p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08]"
                >
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'movie', label: 'Movies' },
                      { id: 'series', label: 'Series' }
                    ] as const
                  ).map(m => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setCollectionMediaFilter(m.id)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        collectionMediaFilter === m.id
                          ? 'bg-white text-zinc-950 font-bold'
                          : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search
                    className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={collectionSearchQuery}
                    onChange={e => setCollectionSearchQuery(e.target.value)}
                    placeholder="Filter collection lists..."
                    aria-label="Filter collection lists"
                    className="w-full min-h-[40px] pl-9 pr-8 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-white/40"
                  />
                  {collectionSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setCollectionSearchQuery('')}
                      aria-label="Clear collection search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {sourceTab === 'all' && allCatalogs.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      addonListsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    }
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-semibold text-zinc-200 hover:text-white whitespace-nowrap cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Addon Lists</span>
                  </button>
                )}
              </div>
            </div>

            {/* Collection Hub Selector Strip */}
            {collectionGroups.length > 0 && (
              <nav
                aria-label="Collection hubs"
                className="flex items-center gap-1.5 overflow-x-auto pb-2 no-scrollbar"
              >
                <button
                  type="button"
                  onClick={() => setSelectedCollectionSlug('all')}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                    selectedCollectionSlug === 'all'
                      ? 'bg-white text-zinc-950 border-white font-bold'
                      : 'bg-white/[0.04] text-zinc-300 border-white/[0.08] hover:bg-white/[0.09] hover:text-white'
                  }`}
                >
                  All Collections ({collectionGroups.length})
                </button>
                {collectionGroups.map(g => {
                  const isCurrent = selectedCollectionSlug.toLowerCase() === g.slug.toLowerCase();
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setSelectedCollectionSlug(g.slug)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border tabular-nums ${
                        isCurrent
                          ? 'bg-white text-zinc-950 border-white font-bold'
                          : 'bg-white/[0.04] text-zinc-300 border-white/[0.08] hover:bg-white/[0.09] hover:text-white'
                      }`}
                    >
                      {g.title} ({g.folderCount})
                    </button>
                  );
                })}
              </nav>
            )}

            {isLoadingCollections && collectionGroups.length === 0 ? (
              <div className="flex gap-4 overflow-hidden">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="flex-none w-[280px] sm:w-[340px] aspect-video rounded-2xl bg-white/[0.04] border border-white/[0.06] animate-pulse"
                  />
                ))}
              </div>
            ) : collectionsError && collectionGroups.length === 0 ? (
              <div className="rounded-2xl bg-rose-950/35 border border-rose-500/30 p-5 flex items-center justify-between gap-3">
                <p className="text-sm text-rose-200">{collectionsError}</p>
                <button
                  type="button"
                  onClick={() => loadCollections(true)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-xs font-semibold text-white cursor-pointer shrink-0"
                >
                  Retry
                </button>
              </div>
            ) : activeCollectionGroup ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs sm:text-sm text-zinc-300">
                    <span className="font-semibold text-white">{activeCollectionGroup.title}</span>
                    <span className="text-zinc-500 mx-2">·</span>
                    <span className="tabular-nums">{activeCollectionGroup.folderCount} lists</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/group/${encodeURIComponent(activeCollectionGroup.slug)}`)
                    }
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-white transition-colors cursor-pointer"
                  >
                    <span>Open Full Group Page</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5">
                  {activeCollectionGroup.folders
                    .filter(f => {
                      if (!folderMatchesMedia(f)) return false;
                      const q = collectionSearchQuery.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        f.title.toLowerCase().includes(q) ||
                        f.sources.some(s => s.displayName.toLowerCase().includes(q))
                      );
                    })
                    .map(folder => (
                      <FolderTile
                        key={folder.id}
                        group={activeCollectionGroup}
                        folder={folder}
                        onOpen={() =>
                          navigate(
                            `/group/${encodeURIComponent(activeCollectionGroup.slug)}/folder/${encodeURIComponent(folder.slug)}`
                          )
                        }
                      />
                    ))}
                </div>
              </div>
            ) : filteredCollectionGroups.length === 0 ? (
              <div className="rounded-2xl bg-white/[0.02] border border-white/[0.07] py-10 px-6 text-center text-xs sm:text-sm text-zinc-400">
                No collection lists match the current filter.
              </div>
            ) : (
              <div className="space-y-7">
                {displayedAllModeGroups.map(group => {
                  const previewFolders = group.folders.slice(0, 10);
                  return (
                    <div key={group.id} className="space-y-3">
                      <div className="flex items-baseline justify-between gap-4">
                        <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
                          <h3 className="text-base sm:text-lg font-bold font-display text-white tracking-tight">
                            <button
                              type="button"
                              onClick={() => navigate(`/group/${encodeURIComponent(group.slug)}`)}
                              className="hover:underline underline-offset-4 cursor-pointer text-left"
                            >
                              {group.title}
                            </button>
                          </h3>
                          <span className="text-xs text-zinc-400 tabular-nums">
                            {group.folderCount} lists
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => navigate(`/group/${encodeURIComponent(group.slug)}`)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <span>See All</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-stretch gap-4 overflow-x-auto py-2 px-1 no-scrollbar">
                        {previewFolders.map(folder => (
                          <div key={folder.id} className="flex-none w-[260px] sm:w-[320px]">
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
                            className="flex-none w-[170px] rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/10 hover:border-white/30 flex flex-col items-center justify-center gap-2 p-4 text-center transition-colors cursor-pointer"
                          >
                            <ChevronRight className="w-5 h-5 text-white" />
                            <span className="text-xs font-bold text-white">
                              All {group.folderCount} Lists
                            </span>
                            <span className="text-[11px] text-zinc-400 tabular-nums">
                              +{group.folderCount - previewFolders.length} more
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {sourceTab === 'all' && filteredCollectionGroups.length > 6 && !collectionSearchQuery.trim() && (
                  <div className="flex items-center justify-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowAllGroupsInAllMode(prev => !prev)}
                      className="min-h-[42px] px-5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-white cursor-pointer transition-colors"
                    >
                      {showAllGroupsInAllMode
                        ? 'Show Fewer Collection Hubs'
                        : `Show All ${filteredCollectionGroups.length} Collection Hubs`}
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* SECTION 2: ADDON LISTS */}
        {(sourceTab === 'all' || sourceTab === 'addons') && (
          <section
            ref={addonListsSectionRef}
            aria-label="Addon Lists"
            data-testid="discover-addons-section"
            className={`space-y-5 ${
              sourceTab === 'all' ? 'pt-6 border-t border-white/[0.08]' : ''
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-white shrink-0" aria-hidden="true" />
                  <h2 className="text-lg sm:text-xl font-bold font-display text-white tracking-tight">
                    Addon Lists
                  </h2>
                  <span className="text-xs text-zinc-400 tabular-nums">
                    ({allCatalogs.length} catalogs · {addonOptions.length} addons)
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  Explore live catalogs and filterable lists from your installed addons.
                </p>
              </div>
            </div>

            {/* Quick Addon Source Chips */}
            {addonOptions.length > 0 && (
              <div
                role="group"
                aria-label="Addon sources"
                className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
              >
                <button
                  type="button"
                  onClick={() => handleSelectAddon('all')}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                    selectedAddonId === 'all'
                      ? 'bg-white text-zinc-950 border-white font-bold'
                      : 'bg-white/[0.04] text-zinc-300 border-white/[0.08] hover:bg-white/[0.09] hover:text-white'
                  }`}
                >
                  All Addons
                </button>
                {addonOptions.map(ao => {
                  const isActive = selectedAddonId === ao.addonId;
                  return (
                    <button
                      key={ao.addonId}
                      type="button"
                      onClick={() => handleSelectAddon(ao.addonId)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer tabular-nums ${
                        isActive
                          ? 'bg-white text-zinc-950 border-white font-bold'
                          : 'bg-white/[0.04] text-zinc-300 border-white/[0.08] hover:bg-white/[0.09] hover:text-white'
                      }`}
                    >
                      {ao.addonName} ({ao.catalogCount})
                    </button>
                  );
                })}
              </div>
            )}

            {/* Stremio Discover Cascading Control Deck */}
            <div
              aria-label="Catalog filters"
              className="rounded-2xl bg-[var(--bg-card,#111318)] border border-white/[0.08] p-4 sm:p-5 space-y-4"
            >
              {isLoadingAddons ? (
                <div className="h-12 rounded-xl bg-white/[0.04] animate-pulse" />
              ) : allCatalogs.length === 0 ? (
                <div className="py-6 text-center space-y-3">
                  <p className="text-sm text-zinc-300">
                    No enabled addons with browseable Stremio catalogs were found.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('/addons')}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-bold cursor-pointer"
                  >
                    <Layers className="w-4 h-4" />
                    <span>Install or Enable Addons</span>
                  </button>
                </div>
              ) : (
                <>
                  {/* Row 1: Type Switcher + Addon Selector + Catalog Picker */}
                  <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                    <div
                      role="group"
                      aria-label="Media type"
                      className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 lg:pb-0 shrink-0"
                    >
                      {typeOptions.map(opt => {
                        const isActive = selectedType === opt.type;
                        return (
                          <button
                            key={opt.type}
                            type="button"
                            onClick={() => handleSelectType(opt.type)}
                            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                              isActive
                                ? 'bg-white text-zinc-950 border-white font-bold'
                                : 'bg-white/[0.04] text-zinc-300 border-white/[0.08] hover:bg-white/[0.08] hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-3 min-w-0">
                      <div className="sm:col-span-5 min-w-0">
                        <label htmlFor="stremio-addon-select" className="sr-only">
                          Filter by addon
                        </label>
                        <div className="relative">
                          <select
                            id="stremio-addon-select"
                            value={selectedAddonId}
                            onChange={e => handleSelectAddon(e.target.value)}
                            className="w-full min-h-[44px] appearance-none rounded-xl bg-black/45 border border-white/[0.1] hover:border-white/20 focus:border-white/40 focus:outline-none pl-3.5 pr-9 py-2 text-xs sm:text-sm font-medium text-white cursor-pointer truncate"
                          >
                            <option value="all" className="bg-[#111318] text-white">
                              All Addons ({catalogsForSelection.length > 0 && selectedAddonId === 'all' ? catalogsForSelection.length : allCatalogs.filter(c => c.type === selectedType).length} catalogs)
                            </option>
                            {addonOptions.map(ao => (
                              <option key={ao.addonId} value={ao.addonId} className="bg-[#111318] text-white">
                                {ao.addonName} ({ao.catalogCount})
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            className="w-4 h-4 text-zinc-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
                            aria-hidden="true"
                          />
                        </div>
                      </div>

                      <div ref={catalogPickerRef} className="sm:col-span-7 relative min-w-0">
                        <button
                          type="button"
                          aria-expanded={isCatalogPickerOpen}
                          aria-haspopup="listbox"
                          onClick={() => setIsCatalogPickerOpen(prev => !prev)}
                          className="w-full min-h-[44px] flex items-center justify-between gap-3 rounded-xl bg-black/45 border border-white/[0.1] hover:border-white/25 focus:border-white/40 focus:outline-none px-3.5 py-2 text-left cursor-pointer transition-colors"
                        >
                          <div className="min-w-0 flex items-center gap-2 text-xs sm:text-sm">
                            <span className="font-semibold text-white truncate">
                              {activeCatalog ? activeCatalog.name : 'Select catalog'}
                            </span>
                            {activeCatalog && (
                              <>
                                <span className="text-zinc-500" aria-hidden="true">·</span>
                                <span className="text-zinc-400 truncate shrink-0 max-w-[140px]">
                                  {activeCatalog.addonName}
                                </span>
                              </>
                            )}
                          </div>
                          <ChevronDown
                            className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform duration-150 ${
                              isCatalogPickerOpen ? 'rotate-180 text-white' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </button>

                        {isCatalogPickerOpen && (
                          <div
                            role="listbox"
                            aria-label="Stremio Catalogs"
                            className="absolute left-0 right-0 top-[calc(100%+8px)] z-40 rounded-2xl bg-[#12151c] border border-white/[0.12] shadow-2xl overflow-hidden"
                          >
                            <div className="p-2.5 border-b border-white/[0.08] flex items-center gap-2">
                              <Search className="w-4 h-4 text-zinc-400 shrink-0 ml-1" aria-hidden="true" />
                              <input
                                type="text"
                                value={catalogPickerFilter}
                                onChange={e => setCatalogPickerFilter(e.target.value)}
                                placeholder={`Search ${catalogsForSelection.length} catalogs...`}
                                autoFocus
                                className="flex-1 bg-transparent text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none py-1.5"
                              />
                              {catalogPickerFilter && (
                                <button
                                  type="button"
                                  aria-label="Clear catalog search"
                                  onClick={() => setCatalogPickerFilter('')}
                                  className="p-1.5 text-zinc-400 hover:text-white cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.04]">
                              {pickerCatalogs.length === 0 ? (
                                <div className="px-4 py-6 text-center text-xs text-zinc-400">
                                  No catalogs match &ldquo;{catalogPickerFilter}&rdquo;.
                                </div>
                              ) : (
                                pickerCatalogs.slice(0, 150).map(cat => {
                                  const isSelected = activeCatalog?.key === cat.key;
                                  return (
                                    <button
                                      key={cat.key}
                                      type="button"
                                      role="option"
                                      aria-selected={isSelected}
                                      onClick={() => handleSelectCatalog(cat)}
                                      className={`w-full min-h-[44px] px-4 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                                        isSelected
                                          ? 'bg-white/[0.12] text-white'
                                          : 'text-zinc-200 hover:bg-white/[0.05]'
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <div className="text-xs sm:text-sm font-medium truncate">
                                          {cat.name}
                                        </div>
                                        <div className="text-[11px] text-zinc-400 truncate">
                                          {cat.addonName}
                                          {cat.filterExtras.length > 0 && (
                                            <>
                                              <span aria-hidden="true"> · </span>
                                              <span>
                                                {cat.filterExtras
                                                  .map(e => formatStremioExtraLabel(e.name))
                                                  .join(', ')}
                                              </span>
                                            </>
                                          )}
                                        </div>
                                      </div>
                                      {isSelected && (
                                        <Check className="w-4 h-4 text-white shrink-0" aria-hidden="true" />
                                      )}
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Row 2: Dynamic Stremio Extra Filters */}
                  {activeCatalog &&
                    (activeCatalog.filterExtras.length > 0 || activeCatalog.supportsSearch) && (
                      <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-2.5">
                        <div className="inline-flex items-center gap-1.5 text-xs text-zinc-400 mr-1">
                          <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-200" aria-hidden="true" />
                          <span>Filters</span>
                        </div>

                        {activeCatalog.filterExtras.map(extra => {
                          const currentVal = extraValues[extra.name] ?? '';
                          return (
                            <div key={extra.name} className="relative min-w-[140px] max-w-full sm:max-w-[230px]">
                              <label htmlFor={`extra-filter-${extra.name}`} className="sr-only">
                                {formatStremioExtraLabel(extra.name)}
                              </label>
                              <select
                                id={`extra-filter-${extra.name}`}
                                value={currentVal}
                                onChange={e => {
                                  if (!activeCatalog) return;
                                  const nextValue = e.target.value;
                                  setExtraState({
                                    catalogKey: activeCatalog.key,
                                    values: {
                                      ...extraValues,
                                      [extra.name]: nextValue
                                    }
                                  });
                                }}
                                className="w-full min-h-[44px] appearance-none rounded-xl bg-black/40 border border-white/[0.09] hover:border-white/20 focus:border-white/40 focus:outline-none pl-3.5 pr-8 py-2 text-xs font-medium text-zinc-100 cursor-pointer truncate"
                              >
                                {!extra.isRequired && (
                                  <option value="" className="bg-[#111318] text-zinc-300">
                                    {formatExtraDefaultOption(extra.name)}
                                  </option>
                                )}
                                {extra.options.map(opt => (
                                  <option key={opt} value={opt} className="bg-[#111318] text-white">
                                    {formatStremioExtraLabel(extra.name)}: {opt}
                                  </option>
                                ))}
                              </select>
                              <ChevronDown
                                className="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
                                aria-hidden="true"
                              />
                            </div>
                          );
                        })}

                        {activeCatalog.supportsSearch && (
                          <div className="relative flex-1 min-w-[180px] max-w-xs">
                            <Search
                              className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                              aria-hidden="true"
                            />
                            <input
                              type="text"
                              value={catalogSearchInput}
                              onChange={e => setCatalogSearchInput(e.target.value)}
                              placeholder={`Search inside ${activeCatalog.name}...`}
                              className="w-full min-h-[44px] rounded-xl bg-black/40 border border-white/[0.09] focus:border-white/40 focus:outline-none pl-9 pr-8 py-2 text-xs text-white placeholder-zinc-500"
                            />
                            {catalogSearchInput && (
                              <button
                                type="button"
                                aria-label="Clear search"
                                onClick={() => setCatalogSearchInput('')}
                                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-white cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}

                        {activeFilterCount > 0 && (
                          <button
                            type="button"
                            onClick={handleResetFilters}
                            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-300 hover:text-white whitespace-nowrap cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Reset Filters</span>
                          </button>
                        )}
                      </div>
                    )}
                </>
              )}
            </div>

            {activeCatalog && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-1">
                <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-zinc-400 min-w-0">
                  <span className="font-semibold text-white truncate">{activeCatalog.name}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeCatalog.addonName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{items.length} loaded</span>
                </div>

                <button
                  type="button"
                  onClick={() => fetchCatalogPage(activeCatalog, 0, false)}
                  disabled={isLoadingCatalog}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-zinc-300 hover:text-white whitespace-nowrap disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingCatalog ? 'animate-spin text-white' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            )}

            {addonsError && (
              <div className="rounded-2xl bg-rose-950/35 border border-rose-500/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-sm text-rose-200">{addonsError}</p>
                <button
                  type="button"
                  onClick={loadAddons}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-xs font-semibold text-white cursor-pointer shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {isLoadingCatalog ? (
              <div className={gridClassName}>
                {Array.from({ length: 12 }).map((_, idx) => (
                  <div
                    key={idx}
                    className={`${
                      orientation === 'landscape' ? 'aspect-video' : 'aspect-[2/3]'
                    } rounded-2xl bg-white/[0.04] border border-white/[0.06] animate-pulse`}
                  />
                ))}
              </div>
            ) : catalogError && items.length === 0 ? (
              <div className="rounded-2xl bg-[var(--bg-card,#111318)] border border-white/[0.08] py-14 px-6 text-center space-y-3">
                <p className="text-sm font-medium text-zinc-200">{catalogError}</p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  {activeCatalog && (
                    <button
                      type="button"
                      onClick={() => fetchCatalogPage(activeCatalog, 0, false)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-bold cursor-pointer"
                    >
                      Try Again
                    </button>
                  )}
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 text-xs font-semibold cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  )}
                </div>
              </div>
            ) : items.length > 0 ? (
              <div className="space-y-8">
                <div className={gridClassName}>
                  {items.map(media => (
                    <MediaCard
                      key={`${media.mediaType}:${media.id}`}
                      media={media}
                      tracking={trackingMap[media.id]}
                      aspectRatio={orientation === 'landscape' ? 'backdrop' : 'poster'}
                      layout="grid"
                      onSelect={onSelectMedia}
                      onQuickAction={onQuickAction}
                      onOpenNuvio={onOpenNuvio}
                    />
                  ))}
                </div>

                <div className="flex flex-col items-center justify-center py-2">
                  {hasMore ? (
                    <button
                      type="button"
                      onClick={handleLoadMore}
                      disabled={isLoadingMore}
                      className="min-h-[44px] inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.12] hover:border-white/30 text-xs font-semibold text-white whitespace-nowrap disabled:opacity-60 cursor-pointer transition-colors"
                    >
                      {isLoadingMore ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin text-white" />
                          <span>Loading more titles...</span>
                        </>
                      ) : (
                        <>
                          <span>Load More Titles</span>
                          <span className="text-zinc-400 tabular-nums">
                            (skip {rawFetchedCount > 0 ? rawFetchedCount : items.length})
                          </span>
                        </>
                      )}
                    </button>
                  ) : (
                    <p className="text-xs text-zinc-500 tabular-nums">
                      Showing all {items.length} titles from this catalog
                    </p>
                  )}
                </div>
              </div>
            ) : activeCatalog ? (
              <div className="rounded-2xl bg-[var(--bg-card,#111318)] border border-white/[0.08] py-14 px-6 text-center space-y-3">
                <p className="text-sm font-medium text-zinc-200">
                  No titles returned from &ldquo;{activeCatalog.name}&rdquo; with the current selection.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-bold cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => fetchCatalogPage(activeCatalog, 0, false)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 text-xs font-semibold cursor-pointer"
                  >
                    Reload Catalog
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        )}
      </div>
    </div>
  );
};
