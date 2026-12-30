import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Search,
  RefreshCw,
  X,
  Plus,
  ArrowUpRight,
  SlidersHorizontal,
  Film,
  Tv,
  Layers,
  ChevronRight
} from 'lucide-react';
import {
  ContinueWatchingItem,
  NormalizedMediaStub,
  TrackingRecord
} from '../types/index.js';
import { api } from '../services/api.js';
import { UnifiedHeroShowcase, UnifiedHeroSlide } from '../components/media/UnifiedHeroShowcase.js';
import { MediaRow } from '../components/media/MediaRow.js';
import { MediaCard } from '../components/media/MediaCard.js';
import { ContinueCard } from '../components/media/ContinueCard.js';
import { BrandLogo } from '../components/brands/BrandLogos.js';
import {
  HeroRowPickerModal,
  HeroRowSourceOption,
  HeroViewConfig,
  loadHeroViewConfig,
  saveHeroViewConfig,
  resolveHeroViewSlides
} from '../components/media/HeroRowPickerModal.js';
import {
  HomeLayoutManagerModal,
  DEFAULT_HOME_HERO_CONFIG
} from '../components/media/HomeLayoutManagerModal.js';
import { usePosterOrientation } from '../hooks/usePosterUrlPattern.js';
import { useRouter } from '../router/index.js';

export interface DreamOttViewProps {
  trackingMap: Record<string, TrackingRecord>;
  continueWatchingList?: ContinueWatchingItem[];
  watchlistItems?: NormalizedMediaStub[];
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onResume?: (item: ContinueWatchingItem) => void;
  onRemoveContinueWatching?: (mediaId: string) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  onManualRowsChange?: () => Promise<void> | void;
  onOpenBrowseModal?: (opts: {
    title: string;
    subtitle?: string;
    items: NormalizedMediaStub[];
    isLive24h?: boolean;
    scope?: string;
    rowId?: string;
    brandId?: string;
    backTo?: string;
  }) => void;
}

interface DreamShelf {
  id: string;
  title: string;
  subtitle: string;
  vibe: string;
  mediaType: 'all' | 'movie' | 'tv';
  provider: string;
  items: NormalizedMediaStub[];
  hasMore: boolean;
}

interface DreamPlatform {
  id: string;
  brandId: string;
  name: string;
  icon: string;
  description: string;
  types: ('movie' | 'series')[];
}

interface DreamVibe {
  id: string;
  label: string;
  tagline: string;
}

const HERO_SCOPE_KEY = 'dream-ott:main';

export const DreamOttView: React.FC<DreamOttViewProps> = ({
  trackingMap,
  continueWatchingList = [],
  watchlistItems = [],
  onSelectMedia,
  onQuickAction,
  onResume,
  onRemoveContinueWatching,
  onOpenNuvio,
  onManualRowsChange,
  onOpenBrowseModal
}) => {
  const { navigate } = useRouter();
  const orientation = usePosterOrientation();
  const isLandscape = orientation === 'landscape';

  const [mediaType, setMediaType] = useState<'all' | 'movie' | 'tv'>('all');
  const [selectedVibe, setSelectedVibe] = useState<string>('all');
  const [selectedPlatform, setSelectedPlatform] = useState<string>('all');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');

  const [heroPool, setHeroPool] = useState<Array<{ media: NormalizedMediaStub; listLabel: string }>>([]);
  const [platforms, setPlatforms] = useState<DreamPlatform[]>([]);
  const [vibes, setVibes] = useState<DreamVibe[]>([]);
  const [shelves, setShelves] = useState<DreamShelf[]>([]);
  const [manualShelves, setManualShelves] = useState<DreamShelf[]>([]);
  const [isLoadingHub, setIsLoadingHub] = useState<boolean>(true);
  const [isRefreshingHub, setIsRefreshingHub] = useState<boolean>(false);
  const [hubError, setHubError] = useState<string | null>(null);

  // Filtered view state (when Vibe !== 'all' or Platform !== 'all' or Search is active)
  const [filteredItems, setFilteredItems] = useState<NormalizedMediaStub[]>([]);
  const [filteredPage, setFilteredPage] = useState<number>(1);
  const [filteredHasMore, setFilteredHasMore] = useState<boolean>(false);
  const [isLoadingFiltered, setIsLoadingFiltered] = useState<boolean>(false);
  const [isLoadingMoreFiltered, setIsLoadingMoreFiltered] = useState<boolean>(false);
  const [activePlatformLabel, setActivePlatformLabel] = useState<string>('');

  // Hero customizer & Manual rows modal
  const [heroConfig, setHeroConfig] = useState<HeroViewConfig>(() =>
    loadHeroViewConfig(HERO_SCOPE_KEY, 8)
  );
  const [isHeroPickerOpen, setIsHeroPickerOpen] = useState<boolean>(false);
  const [isManualModalOpen, setIsManualModalOpen] = useState<boolean>(false);
  const filterRequestIdRef = useRef<number>(0);

  // Debounce search input smoothly
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadHub = useCallback(
    async (opts?: { refresh?: boolean }) => {
      const refresh = Boolean(opts?.refresh);
      if (refresh) {
        setIsRefreshingHub(true);
      } else {
        setIsLoadingHub(true);
      }
      setHubError(null);
      try {
        const data = await api.getDreamOttHub({ mediaType, refresh });
        setHeroPool(data.heroSlides || []);
        setPlatforms(data.platforms || []);
        setVibes(data.vibes || []);
        setShelves(data.shelves || []);
        setManualShelves(data.manualShelves || []);
      } catch (err: any) {
        setHubError(err?.message || 'Could not load streaming catalogs.');
      } finally {
        setIsLoadingHub(false);
        setIsRefreshingHub(false);
      }
    },
    [mediaType]
  );

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const isFilterMode =
    selectedVibe !== 'all' || selectedPlatform !== 'all' || debouncedQuery.length > 0;

  // Load filtered grid whenever Vibe, Platform, MediaType, or Search changes
  useEffect(() => {
    if (!isFilterMode) {
      setFilteredItems([]);
      setFilteredPage(1);
      setFilteredHasMore(false);
      setActivePlatformLabel('');
      return;
    }

    const reqId = ++filterRequestIdRef.current;
    setIsLoadingFiltered(true);

    api
      .filterDreamOtt({
        vibe: selectedVibe,
        platform: selectedPlatform,
        mediaType,
        page: 1,
        query: debouncedQuery
      })
      .then(res => {
        if (reqId !== filterRequestIdRef.current) return;
        setFilteredItems(res.items || []);
        setFilteredPage(res.page || 1);
        setFilteredHasMore(Boolean(res.hasMore));
        setActivePlatformLabel(res.platformName || '');
      })
      .catch(() => {
        if (reqId !== filterRequestIdRef.current) return;
        setFilteredItems([]);
        setFilteredHasMore(false);
      })
      .finally(() => {
        if (reqId === filterRequestIdRef.current) {
          setIsLoadingFiltered(false);
        }
      });
  }, [isFilterMode, selectedVibe, selectedPlatform, mediaType, debouncedQuery]);

  const handleLoadMoreFiltered = async () => {
    if (isLoadingMoreFiltered || !filteredHasMore) return;
    const nextPage = filteredPage + 1;
    setIsLoadingMoreFiltered(true);
    try {
      const res = await api.filterDreamOtt({
        vibe: selectedVibe,
        platform: selectedPlatform,
        mediaType,
        page: nextPage,
        query: debouncedQuery
      });
      setFilteredItems(prev => {
        const seen = new Set(prev.map(i => `${i.mediaType}:${i.tmdbId || i.id}`));
        const additions = (res.items || []).filter(
          i => !seen.has(`${i.mediaType}:${i.tmdbId || i.id}`)
        );
        return [...prev, ...additions];
      });
      setFilteredPage(res.page || nextPage);
      setFilteredHasMore(Boolean(res.hasMore));
    } catch {
      setFilteredHasMore(false);
    } finally {
      setIsLoadingMoreFiltered(false);
    }
  };

  // Hero source options for HeroRowPickerModal
  const heroSourceOptions: HeroRowSourceOption[] = useMemo(() => {
    const opts: HeroRowSourceOption[] = [];
    if (heroPool.length > 0) {
      opts.push({
        id: 'dream-premiere',
        label: 'Dream OTT Premieres',
        items: heroPool.map(s => s.media)
      });
    }
    for (const s of [...shelves, ...manualShelves]) {
      if (s.items.length > 0) {
        opts.push({
          id: s.id,
          label: s.title,
          items: s.items
        });
      }
    }
    return opts;
  }, [heroPool, shelves, manualShelves]);

  const heroSlides: UnifiedHeroSlide[] = useMemo(() => {
    const labelById = new Map(heroPool.map(h => [h.media.id, h.listLabel]));
    const resolved = resolveHeroViewSlides(
      heroConfig,
      heroSourceOptions,
      heroPool.map(h => h.media)
    );
    if (resolved.length > 0) {
      return resolved.map(media => ({
        media,
        listLabel:
          labelById.get(media.id) ||
          (media.mediaType === 'tv' ? 'Prestige Series Spotlight' : 'Dream OTT Premiere')
      }));
    }
    return heroPool.map(h => ({
      media: h.media,
      listLabel: h.listLabel
    }));
  }, [heroConfig, heroSourceOptions, heroPool]);

  const activePlatformObj = useMemo(
    () => platforms.find(p => p.id === selectedPlatform) || null,
    [platforms, selectedPlatform]
  );

  const activeVibeObj = useMemo(
    () => vibes.find(v => v.id === selectedVibe) || vibes[0] || null,
    [vibes, selectedVibe]
  );

  const resetFilters = () => {
    setSelectedVibe('all');
    setSelectedPlatform('all');
    setSearchInput('');
    setDebouncedQuery('');
  };

  const handleOpenShelfSeeAll = (shelf: DreamShelf) => {
    if (shelf.vibe && shelf.vibe !== 'all') {
      setSelectedPlatform('all');
      setSelectedVibe(shelf.vibe);
      window.scrollTo({ top: 420, behavior: 'smooth' });
      return;
    }
    if (onOpenBrowseModal) {
      onOpenBrowseModal({
        title: shelf.title,
        subtitle: shelf.subtitle,
        items: shelf.items,
        backTo: '/dream-ott'
      });
    }
  };

  const skeletonGridClass = isLandscape
    ? 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
    : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6';

  return (
    <div className="min-h-screen bg-[#050507] text-[#f8f8fa] pb-16">
      {/* Theatrical Hero Stage */}
      <UnifiedHeroShowcase
        slides={heroSlides}
        trackingMap={trackingMap}
        onSelectMedia={onSelectMedia}
        onWatchNow={media =>
          navigate(
            media.mediaType === 'tv'
              ? `/sources/tv/${encodeURIComponent(media.id)}/1/1`
              : `/sources/movie/${encodeURIComponent(media.id)}`
          )
        }
        onQuickAction={onQuickAction}
        ariaLabel="Dream OTT Featured Spotlight"
        isLoading={isLoadingHub && heroSlides.length === 0}
        onOpenHeroPicker={() => setIsHeroPickerOpen(true)}
        heroCustomCount={heroConfig.pinnedItems.length + heroConfig.selectedRowIds.length}
        heroPickerTitle="Customize Dream OTT Hero"
        brandBadge={
          <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-amber-300">
            DREAM OTT
          </span>
        }
        topBarRight={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsManualModalOpen(true)}
              className="h-9 px-3 rounded-xl bg-black/70 hover:bg-black/85 border border-white/15 text-xs font-semibold text-stone-200 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Manual Rows</span>
            </button>
            <button
              type="button"
              onClick={() => loadHub({ refresh: true })}
              disabled={isRefreshingHub}
              aria-label="Refresh Dream OTT catalogs"
              className="h-9 px-3 rounded-xl bg-black/70 hover:bg-black/85 border border-white/15 text-xs font-semibold text-stone-200 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${isRefreshingHub ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{isRefreshingHub ? 'Syncing' : 'Refresh'}</span>
            </button>
          </div>
        }
      />

      {/* Unified Command Strip: Format Switcher + Search + Streaming Platforms + Vibes */}
      <section className="px-3.5 sm:px-7 pt-6 pb-2 space-y-5 max-w-[1760px] mx-auto">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 border-b border-white/[0.07] pb-4">
          {/* Editorial Lounge Header & Live Metadata */}
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold font-display text-white tracking-tight">
              Dream OTT Lounge
            </h1>
            <p className="text-xs sm:text-sm text-stone-400 mt-1 tabular-nums">
              {platforms.length > 0 ? `${platforms.length} streaming platforms` : 'All streaming platforms'}
              {' · '}
              {shelves.length + manualShelves.length} curated rows
              {activeVibeObj && selectedVibe !== 'all' ? ` · ${activeVibeObj.tagline}` : ''}
            </p>
          </div>

          {/* Media Type Segmented Toggle + Live Filter Search */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Filter by format"
              className="inline-flex items-center p-1 rounded-xl bg-[#0e0e13] border border-white/[0.09]"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'movie', label: 'Movies', icon: Film },
                  { id: 'tv', label: 'Series', icon: Tv }
                ] as const
              ).map(tab => {
                const active = mediaType === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMediaType(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                      active
                        ? 'bg-amber-400 text-[#050507]'
                        : 'text-stone-300 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="relative flex-1 sm:w-64 md:w-72">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
                placeholder="Search or filter titles..."
                aria-label="Search or filter Dream OTT titles"
                className="w-full h-9 pl-9 pr-8 rounded-xl bg-[#0e0e13] border border-white/[0.09] focus:border-amber-400/60 focus:outline-none text-xs sm:text-sm text-white placeholder:text-stone-500 transition-colors"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setDebouncedQuery('');
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Streaming Platform Switcher Rail */}
        {platforms.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-400">
                Streaming Services
              </span>
              {selectedPlatform !== 'all' && activePlatformObj && (
                <button
                  type="button"
                  onClick={() => navigate(`/brand/${activePlatformObj.brandId || activePlatformObj.id}`)}
                  className="text-xs font-semibold text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Open {activePlatformObj.name} Hub</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
              <button
                type="button"
                onClick={() => setSelectedPlatform('all')}
                className={`flex-none h-10 px-4 rounded-xl border text-xs font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                  selectedPlatform === 'all'
                    ? 'bg-amber-400 text-[#050507] border-amber-300'
                    : 'bg-[#0e0e13] hover:bg-white/[0.07] text-stone-200 border-white/[0.09]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>All Platforms</span>
              </button>

              {platforms.map(p => {
                const active = selectedPlatform === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPlatform(active ? 'all' : p.id)}
                    className={`flex-none h-10 px-3.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                      active
                        ? 'bg-amber-400/15 text-amber-200 border-amber-400/60'
                        : 'bg-[#0e0e13] hover:bg-white/[0.07] text-stone-200 border-white/[0.09]'
                    }`}
                  >
                    <BrandLogo brandId={p.brandId || p.id} className="h-4 w-auto max-w-[60px]" />
                    <span>{p.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Vibe / Taste Tabs */}
        {vibes.length > 0 && (
          <div
            role="tablist"
            aria-label="Curated vibes"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1 pb-2"
          >
            {vibes.map(v => {
              const active = selectedVibe === v.id;
              return (
                <button
                  key={v.id}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => setSelectedVibe(v.id)}
                  className={`flex-none px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap border ${
                    active
                      ? 'bg-white text-[#050507] border-white'
                      : 'bg-white/[0.03] hover:bg-white/[0.08] text-stone-300 border-white/[0.08]'
                  }`}
                >
                  {v.label}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Error State */}
      {hubError && (
        <div className="max-w-3xl mx-auto my-8 px-4">
          <div className="rounded-2xl bg-[#0e0e13] border border-red-500/30 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-white">Couldn’t reach streaming feeds</h2>
              <p className="text-xs text-stone-400 mt-1">{hubError}</p>
            </div>
            <button
              type="button"
              onClick={() => loadHub({ refresh: true })}
              className="px-4 py-2 rounded-xl bg-amber-400 text-[#050507] text-xs font-bold cursor-pointer self-start sm:self-auto"
            >
              Try Again
            </button>
          </div>
        </div>
      )}

      {/* Mode A: Filtered Grid (Platform, Vibe, or Search active) */}
      {isFilterMode ? (
        <section className="max-w-[1760px] mx-auto px-3.5 sm:px-7 pt-3 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-xl sm:text-2xl font-bold font-display text-white tracking-tight">
                {debouncedQuery
                  ? `Results for “${debouncedQuery}”`
                  : selectedPlatform !== 'all'
                  ? `${activePlatformLabel || activePlatformObj?.name || 'Platform'} Catalog`
                  : activeVibeObj?.label || 'Filtered Catalog'}
              </h2>
              <p className="text-xs sm:text-sm text-stone-400 mt-0.5 tabular-nums">
                {isLoadingFiltered
                  ? 'Resolving catalog titles...'
                  : `${filteredItems.length} titles loaded`}
                {selectedPlatform !== 'all' && selectedVibe !== 'all' && activeVibeObj
                  ? ` · ${activeVibeObj.label}`
                  : ''}
                {mediaType !== 'all'
                  ? ` · ${mediaType === 'movie' ? 'Movies only' : 'Series only'}`
                  : ''}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {selectedPlatform !== 'all' && activePlatformObj && (
                <button
                  type="button"
                  onClick={() => navigate(`/brand/${activePlatformObj.brandId || activePlatformObj.id}`)}
                  className="px-3 py-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-xs font-semibold text-amber-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Full {activePlatformObj.name} Hub</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={resetFilters}
                className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-xs font-semibold text-stone-200 cursor-pointer"
              >
                Clear Filters
              </button>
            </div>
          </div>

          {isLoadingFiltered ? (
            <div className={`grid ${skeletonGridClass} gap-3.5 sm:gap-4`}>
              {Array.from({ length: 12 }).map((_, i) => (
                <div
                  key={i}
                  className={`rounded-2xl bg-[#0e0e13] border border-white/[0.07] overflow-hidden ${
                    isLandscape ? 'aspect-video' : 'aspect-[2/3]'
                  } animate-pulse`}
                />
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-2xl bg-[#0e0e13] border border-white/[0.08] p-10 text-center space-y-3">
              <p className="text-base font-semibold text-white">No matching titles found</p>
              <p className="text-xs text-stone-400 max-w-md mx-auto">
                Try switching format back to All, clearing your search query, or picking another streaming platform.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 rounded-xl bg-amber-400 text-[#050507] text-xs font-bold cursor-pointer"
              >
                Reset View
              </button>
            </div>
          ) : (
            <>
              <div className={`grid ${skeletonGridClass} gap-3.5 sm:gap-4`}>
                {filteredItems.map(item => (
                  <MediaCard
                    key={`${item.mediaType}:${item.id}`}
                    media={item}
                    tracking={trackingMap[item.id]}
                    layout="grid"
                    onSelect={onSelectMedia}
                    onQuickAction={onQuickAction}
                    onOpenNuvio={onOpenNuvio}
                  />
                ))}
              </div>

              {filteredHasMore && (
                <div className="flex justify-center pt-4">
                  <button
                    type="button"
                    onClick={handleLoadMoreFiltered}
                    disabled={isLoadingMoreFiltered}
                    className="px-6 py-2.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.12] text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isLoadingMoreFiltered ? 'Loading more titles...' : 'Load More Titles'}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      ) : (
        /* Mode B: Unified Curated Shelves + Resume Queue + User Manual Rows */
        <div className="max-w-[1760px] mx-auto space-y-2">
          {/* Continue Watching Queue (Real User State Only) */}
          {continueWatchingList.length > 0 && onResume && (
            <div className="py-3.5 sm:py-4 px-3.5 sm:px-7">
              <div className="flex items-center justify-between gap-3 mb-3">
                <div className="flex items-baseline gap-2.5 min-w-0">
                  <h2 className="text-lg sm:text-xl md:text-2xl font-bold font-display text-white tracking-tight">
                    Jump Back In
                  </h2>
                  <span className="text-xs sm:text-sm text-stone-400 hidden sm:inline tabular-nums">
                    {continueWatchingList.length} in progress
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/continue')}
                  className="text-xs font-semibold text-stone-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>See all</span>
                  <span className="text-amber-400">›</span>
                </button>
              </div>
              <div className="flex items-stretch gap-3 sm:gap-4 overflow-x-auto no-scrollbar py-1">
                {continueWatchingList.slice(0, 12).map(cw => (
                  <ContinueCard
                    key={cw.mediaId}
                    item={cw}
                    onResume={onResume}
                    onRemove={onRemoveContinueWatching}
                  />
                ))}
              </div>
            </div>
          )}

          {/* User Watchlist Strip (Real User State Only) */}
          {watchlistItems.length > 0 && (
            <MediaRow
              title="Your Watchlist Queue"
              subtitle={`${watchlistItems.length} saved titles ready to stream`}
              items={watchlistItems}
              trackingMap={trackingMap}
              onSelect={onSelectMedia}
              onQuickAction={onQuickAction}
              onOpenNuvio={onOpenNuvio}
              onSeeMore={() => navigate('/watchlist')}
            />
          )}

          {/* Curated Dream OTT Shelves */}
          {isLoadingHub && shelves.length === 0 ? (
            <>
              <MediaRow
                title="Trending Across Platforms"
                items={[]}
                trackingMap={trackingMap}
                isLoading
                onSelect={onSelectMedia}
                onQuickAction={onQuickAction}
              />
              <MediaRow
                title="High-Octane Action & Heists"
                items={[]}
                trackingMap={trackingMap}
                isLoading
                onSelect={onSelectMedia}
                onQuickAction={onQuickAction}
              />
            </>
          ) : (
            shelves.map(shelf => (
              <MediaRow
                key={shelf.id}
                title={shelf.title}
                subtitle={shelf.subtitle}
                items={shelf.items}
                trackingMap={trackingMap}
                onSelect={onSelectMedia}
                onQuickAction={onQuickAction}
                onOpenNuvio={onOpenNuvio}
                onSeeMore={() => handleOpenShelfSeeAll(shelf)}
              />
            ))
          )}

          {/* User Manual Rows Section (MDBList / Trakt / TMDB) */}
          {manualShelves.length > 0 ? (
            manualShelves.map(ms => (
              <MediaRow
                key={ms.id}
                title={ms.title}
                subtitle={ms.subtitle}
                items={ms.items}
                trackingMap={trackingMap}
                onSelect={onSelectMedia}
                onQuickAction={onQuickAction}
                onOpenNuvio={onOpenNuvio}
                onSeeMore={() => handleOpenShelfSeeAll(ms)}
              />
            ))
          ) : (
            !isLoadingHub && (
              <div className="px-3.5 sm:px-7 pt-4">
                <div className="rounded-2xl bg-[#0e0e13] border border-white/[0.08] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h3 className="text-base sm:text-lg font-bold font-display text-white">
                      Build Your Own Dream OTT Shelves
                    </h3>
                    <p className="text-xs sm:text-sm text-stone-400">
                      Add custom rows directly from MDBList, Trakt, or TMDB Discover to customize your personal lounge.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsManualModalOpen(true)}
                    className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#050507] text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Add Manual Row</span>
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      )}

      {/* Hero Picker Modal */}
      <HeroRowPickerModal
        isOpen={isHeroPickerOpen}
        onClose={() => setIsHeroPickerOpen(false)}
        title="Customize Dream OTT Hero"
        config={heroConfig}
        defaultMaxSlides={8}
        onChangeConfig={next => {
          setHeroConfig(next);
          saveHeroViewConfig(HERO_SCOPE_KEY, next);
        }}
        sourceRows={heroSourceOptions}
      />

      {/* Manual Rows Builder Modal */}
      <HomeLayoutManagerModal
        isOpen={isManualModalOpen}
        initialTab="manual"
        onClose={() => setIsManualModalOpen(false)}
        heroConfig={DEFAULT_HOME_HERO_CONFIG}
        onChangeHeroConfig={() => {}}
        heroSourceRows={[]}
        rowCatalog={[]}
        rowOrder={[]}
        rowVisibility={{}}
        onSaveHomeRows={() => {}}
        onResetHomeRows={() => {}}
        onManualRowsChange={async () => {
          await loadHub({ refresh: true });
          if (onManualRowsChange) {
            await onManualRowsChange();
          }
        }}
      />
    </div>
  );
};
