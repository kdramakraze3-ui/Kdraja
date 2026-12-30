import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Tv,
  Film,
  Search,
  Sparkles,
  RefreshCw,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  X,
  Play,
  Info,
  Star,
  Plus,
  Check,
  SlidersHorizontal
} from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import { api } from '../services/api.js';
import { MediaCard } from '../components/media/MediaCard.js';
import { HeroBackdropImage } from '../components/home/HeroBackdropImage.js';
import { BrandLogo } from '../components/brands/BrandLogos.js';
import {
  HeroRowPickerModal,
  HeroRowSourceOption,
  HeroViewConfig,
  loadHeroViewConfig,
  saveHeroViewConfig,
  resolveHeroViewSlides
} from '../components/media/HeroRowPickerModal.js';
import { useRouter } from '../router/index.js';
import { useHeroSlider } from '../hooks/useHeroSlider.js';
import { usePosterOrientation } from '../hooks/usePosterUrlPattern.js';
import { preloadAdjacentHeroArtwork } from '../utils/heroArtworkCache.js';

const STABLE_HERO_GOLD_VARS = {
  '--hero-boundary-border': 'rgba(245, 184, 0, 0.52)',
  '--hero-boundary-glow': 'rgba(245, 184, 0, 0.36)',
  '--hero-boundary-secondary': 'rgba(252, 211, 77, 0.24)',
  '--accent-glow': 'rgba(245, 184, 0, 0.30)',
  '--accent-secondary-glow': 'rgba(252, 211, 77, 0.22)',
  '--accent-pineapple': '#f5b800',
  '--accent-pineapple-bright': '#fcd34d',
  '--accent-gold': '#fcd34d'
} as React.CSSProperties;

interface OttViewProps {
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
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

interface PlatformRowSpec {
  id: string;
  title: string;
  mediaType: 'movie' | 'tv';
  provider: 'tmdb' | 'mdblist';
  badge?: string;
  subtitle?: string;
}

interface DynamicPlatformConfig {
  id: string;
  brandId?: string;
  name: string;
  color: string;
  badgeColor: string;
  icon: string;
  description: string;
  types: ('movie' | 'series')[];
  rows?: PlatformRowSpec[];
  sourceCount?: number;
}

interface OttRowRuntimeState {
  items: NormalizedMediaStub[];
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
}

type MediaFilter = 'all' | 'movie' | 'tv';

const SKELETON_SLOTS = ['s1', 's2', 's3', 's4', 's5', 's6'] as const;
const EAGER_ROW_COUNT = 6;

const INITIAL_PLATFORM_FALLBACK: DynamicPlatformConfig[] = [
  {
    id: 'nfx',
    brandId: 'netflix',
    name: 'Netflix',
    color: 'from-red-600 via-rose-700 to-black',
    badgeColor: 'bg-red-500/20 text-red-400 border-red-500/30',
    icon: 'N',
    description: 'Netflix Originals, trending blockbusters, series and exclusives.',
    types: ['movie', 'series'],
    rows: []
  }
];

function resolveBrandSlug(platform: DynamicPlatformConfig): string {
  if (platform.brandId) return platform.brandId;
  const brandMap: Record<string, string> = {
    nfx: 'netflix',
    netflix: 'netflix',
    dnp: 'disney-plus',
    disney: 'disney-plus',
    'disney-plus': 'disney-plus',
    amp: 'prime-video',
    prime: 'prime-video',
    'prime-video': 'prime-video',
    atp: 'apple-tv',
    'apple-tv': 'apple-tv',
    hbm: 'max',
    max: 'max',
    hbo: 'max',
    pmp: 'paramount-plus',
    paramount: 'paramount-plus',
    'paramount-plus': 'paramount-plus',
    pcp: 'peacock',
    peacock: 'peacock',
    kitsu: 'crunchyroll',
    crunchyroll: 'crunchyroll'
  };
  return brandMap[platform.id] || platform.id;
}

interface OttRowSectionProps {
  platformId: string;
  row: PlatformRowSpec;
  state: OttRowRuntimeState;
  filteredItems: NormalizedMediaStub[];
  searchQuery: string;
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  onRetry: (row: PlatformRowSpec) => void;
  onSeeAll: (row: PlatformRowSpec, items: NormalizedMediaStub[]) => void;
  onVisible: (row: PlatformRowSpec) => void;
}

const OttRowSection: React.FC<OttRowSectionProps> = ({
  platformId,
  row,
  state,
  filteredItems,
  searchQuery,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio,
  onRetry,
  onSeeAll,
  onVisible
}) => {
  const sectionRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const orientation = usePosterOrientation();
  const isLandscape = orientation === 'landscape';

  useEffect(() => {
    if (!sectionRef.current) return;
    if (!state.isLoading || state.items.length > 0 || state.error) return;

    const observer = new IntersectionObserver(
      entries => {
        if (entries[0]?.isIntersecting) {
          onVisible(row);
          observer.disconnect();
        }
      },
      { rootMargin: '550px' }
    );
    observer.observe(sectionRef.current);
    return () => observer.disconnect();
  }, [onVisible, row, state.isLoading, state.items.length, state.error]);

  const scrollTrack = (dir: 'left' | 'right') => {
    const el = trackRef.current;
    if (!el) return;
    const amount = el.clientWidth * 0.78;
    el.scrollBy({ left: dir === 'left' ? -amount : amount, behavior: 'smooth' });
  };

  return (
    <section
      ref={sectionRef}
      id={`ott-row-${row.id}`}
      className="relative py-5 sm:py-6 group/row scroll-mt-24"
    >
      {/* Row Header */}
      <div className="flex items-baseline justify-between gap-4 mb-4">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold font-display text-white tracking-tight whitespace-nowrap">
            {row.title}
          </h2>
          <span className="text-xs text-stone-500 font-mono tabular-nums whitespace-nowrap">
            {row.mediaType === 'tv' ? 'Series' : 'Movie'}
            {state.items.length > 0 ? ` · ${filteredItems.length}` : ''}
          </span>
          {row.badge && (
            <span className="text-[11px] font-semibold text-amber-300/90 uppercase tracking-wider whitespace-nowrap">
              {row.badge}
            </span>
          )}
          {state.isRefreshing && !state.isLoading && (
            <span className="text-xs text-amber-400 font-medium whitespace-nowrap">
              Refreshing…
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {state.items.length > 0 && (
            <button
              type="button"
              onClick={() => onSeeAll(row, state.items)}
              className="flex items-center gap-1 text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap min-h-[32px] px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded"
            >
              <span>See all</span>
              <span aria-hidden="true">›</span>
            </button>
          )}
        </div>
      </div>

      {/* Row Content */}
      {state.isLoading && state.items.length === 0 ? (
        <div className="flex items-stretch gap-4 overflow-hidden py-1">
          {SKELETON_SLOTS.map(slot => (
            <div
              key={`${platformId}:${row.id}:${slot}`}
              className={`flex-none ${
                isLandscape
                  ? 'w-[236px] sm:w-[274px] md:w-[302px]'
                  : 'w-[144px] sm:w-[172px] md:w-[196px]'
              } rounded-2xl bg-[#131510] border border-amber-200/[0.06] overflow-hidden`}
            >
              <div className={`w-full ${isLandscape ? 'aspect-video' : 'aspect-[2/3]'} bg-white/[0.05] animate-pulse`} />
              <div className="px-3.5 py-2.5 flex flex-col gap-2">
                <div className="h-3.5 w-3/4 rounded bg-white/10 animate-pulse" />
                <div className="h-2.5 w-1/2 rounded bg-white/[0.06] animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : state.error && state.items.length === 0 ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-5 px-4 rounded-xl bg-[#131510] border border-white/[0.08]">
          <p className="text-xs sm:text-sm text-stone-400">{state.error}</p>
          <button
            type="button"
            onClick={() => onRetry(row)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 text-xs font-semibold transition-colors cursor-pointer shrink-0 min-h-[36px] self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4 px-4 rounded-xl bg-[#131510]/60 border border-white/[0.05]">
          <p className="text-xs text-stone-400">
            {searchQuery
              ? `No titles in "${row.title}" match "${searchQuery}".`
              : `No titles currently returned for ${row.title}.`}
          </p>
          {!searchQuery && (
            <button
              type="button"
              onClick={() => onRetry(row)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 text-xs font-semibold transition-colors cursor-pointer shrink-0 min-h-[36px] self-start sm:self-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          )}
        </div>
      ) : (
        <div className="relative">
          <button
            type="button"
            onClick={() => scrollTrack('left')}
            aria-label={`Scroll ${row.title} left`}
            className="hidden sm:flex absolute left-0 top-0 bottom-0 z-20 w-11 bg-gradient-to-r from-[#0b0c09]/95 via-[#0b0c09]/60 to-transparent items-center justify-center text-white opacity-0 group-hover/row:opacity-100 transition-opacity duration-200 hover:text-amber-400 cursor-pointer"
          >
            <ChevronLeft className="w-7 h-7" />
          </button>

          <div
            ref={trackRef}
            className="flex items-stretch gap-5 overflow-x-auto no-scrollbar scroll-smooth py-3 px-1.5"
          >
            {filteredItems.slice(0, 20).map(item => (
              <MediaCard
                key={`${platformId}:${row.id}:${item.id}`}
                media={item}
                tracking={trackingMap[item.id]}
                layout="row"
                aspectRatio={isLandscape ? 'backdrop' : 'poster'}
                className="bg-[#131510] border-amber-200/[0.07] hover:border-amber-400/40 focus-visible:ring-amber-400"
                onSelect={onSelectMedia}
                onQuickAction={onQuickAction}
                onOpenNuvio={onOpenNuvio}
              />
            ))}

            {filteredItems.length >= 12 && (
              <button
                type="button"
                onClick={() => onSeeAll(row, state.items)}
                className={`flex-none ${
                  isLandscape ? 'w-[220px] sm:w-[260px] aspect-video' : 'w-[160px] sm:w-[190px] aspect-[2/3]'
                } rounded-2xl bg-[#131510] border border-amber-200/[0.08] hover:border-amber-400/50 hover:bg-[#191c15] flex flex-col items-center justify-center gap-2 p-4 text-center cursor-pointer transition-colors select-none`}
              >
                <div className="w-10 h-10 rounded-full bg-amber-400/15 border border-amber-400/40 flex items-center justify-center text-amber-300">
                  <ChevronRight className="w-5 h-5 ml-0.5" />
                </div>
                <span className="text-xs font-semibold text-white whitespace-nowrap">See All</span>
                <span className="text-[10px] text-stone-400 font-mono">Browse unlimited</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => scrollTrack('right')}
            aria-label={`Scroll ${row.title} right`}
            className="hidden sm:flex absolute right-0 top-0 bottom-0 z-20 w-11 bg-gradient-to-l from-[#0b0c09]/95 via-[#0b0c09]/60 to-transparent items-center justify-center text-white opacity-0 group-hover/row:opacity-100 transition-opacity duration-200 hover:text-amber-400 cursor-pointer"
          >
            <ChevronRight className="w-7 h-7" />
          </button>
        </div>
      )}
    </section>
  );
};

export const OttView: React.FC<OttViewProps> = ({
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio,
  onOpenBrowseModal
}) => {
  const { navigate } = useRouter();
  const [platforms, setPlatforms] = useState<DynamicPlatformConfig[]>(INITIAL_PLATFORM_FALLBACK);
  const [platformsLoaded, setPlatformsLoaded] = useState<boolean>(false);
  const [selectedPlatform, setSelectedPlatform] = useState<string>('nfx');
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [rowStates, setRowStates] = useState<Record<string, OttRowRuntimeState>>({});
  const [isRefreshingPlatform, setIsRefreshingPlatform] = useState<boolean>(false);
  const heroScopeKey = `ott:${selectedPlatform}`;
  const [heroConfig, setHeroConfig] = useState<HeroViewConfig>(() => loadHeroViewConfig(`ott:nfx`, 6));
  const [isHeroPickerOpen, setIsHeroPickerOpen] = useState<boolean>(false);

  const platformRailRef = useRef<HTMLDivElement>(null);
  const quickJumpRailRef = useRef<HTMLDivElement>(null);
  const activePlatformRef = useRef<string>(selectedPlatform);
  activePlatformRef.current = selectedPlatform;
  const requestedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setHeroConfig(loadHeroViewConfig(heroScopeKey, 6));
  }, [heroScopeKey]);

  const scrollRail = (ref: React.RefObject<HTMLDivElement | null>, dir: 'left' | 'right') => {
    if (!ref.current) return;
    const amount = Math.max(240, ref.current.clientWidth * 0.7);
    ref.current.scrollBy({ left: dir === 'left' ? -amount : amount, behavior: 'smooth' });
  };

  useEffect(() => {
    api
      .getOttPlatforms()
      .then(res => {
        if (res?.platforms?.length) {
          const hydrated: DynamicPlatformConfig[] = res.platforms.map(p => ({
            ...p,
            types: (p.types && p.types.length > 0 ? p.types : ['movie', 'series']) as ('movie' | 'series')[]
          }));
          setPlatforms(hydrated);
          const first = hydrated.find(p => p.id === activePlatformRef.current) || hydrated[0];
          if (first) {
            setSelectedPlatform(first.id);
          }
        }
        setPlatformsLoaded(true);
      })
      .catch(err => {
        console.warn('[OttView] Failed to hydrate Streaming Services platforms:', err);
        setPlatformsLoaded(true);
      });
  }, []);

  const currentPlatform = useMemo(() => {
    return platforms.find(p => p.id === selectedPlatform) || platforms[0];
  }, [platforms, selectedPlatform]);

  const currentBrandSlug = useMemo(() => resolveBrandSlug(currentPlatform), [currentPlatform]);

  const platformRows = useMemo(() => {
    const rawRows = currentPlatform?.rows || [];
    return rawRows.filter(r => {
      if (mediaFilter !== 'all' && r.mediaType !== mediaFilter) return false;
      return true;
    });
  }, [currentPlatform, mediaFilter]);

  const displayedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return platformRows;
    return platformRows.filter(r => {
      const key = `${selectedPlatform}:${r.id}`;
      const st = rowStates[key];
      const titleMatch = r.title.toLowerCase().includes(q);
      const itemMatch =
        st?.items?.some(
          m =>
            m.title.toLowerCase().includes(q) ||
            (m.genres || []).some(g => g.toLowerCase().includes(q))
        ) || false;
      // Show rows that match by title OR have matching loaded items (or haven't loaded yet if title doesn't exclude)
      return titleMatch || itemMatch;
    });
  }, [platformRows, searchQuery, rowStates, selectedPlatform]);

  const fetchRow = useCallback(
    async (platformId: string, platformName: string, row: PlatformRowSpec, force: boolean = false) => {
      const key = `${platformId}:${row.id}`;
      if (!force && requestedKeysRef.current.has(key)) return;
      requestedKeysRef.current.add(key);

      setRowStates(prev => {
        const cur = prev[key];
        return {
          ...prev,
          [key]: {
            items: cur?.items || [],
            isLoading: (cur?.items?.length || 0) === 0,
            isRefreshing: true,
            error: null
          }
        };
      });

      try {
        const res = await api.getOttCatalog(
          platformId,
          row.mediaType === 'tv' ? 'series' : 'movie',
          0,
          { sourceId: row.id }
        );
        const mapped: NormalizedMediaStub[] = (res?.items || []).map((m: any) => ({
          id: m.id || (m.tmdbId ? `tmdb-${m.mediaType}-${m.tmdbId}` : `ott-${platformId}-${m.title}`),
          title: m.title || m.name || 'Untitled',
          mediaType: m.mediaType || row.mediaType,
          tmdbId: m.tmdbId,
          imdbId: m.imdbId,
          posterUrl: m.posterUrl || '',
          backdropUrl: m.backdropUrl || m.posterUrl || '',
          overview: m.overview || '',
          voteAverage: m.voteAverage || 7.5,
          releaseDate: m.releaseDate || '',
          year: m.year || (m.releaseDate ? parseInt(String(m.releaseDate).slice(0, 4), 10) || undefined : undefined),
          genres: m.genres || [platformName]
        }));

        setRowStates(prev => ({
          ...prev,
          [key]: {
            items: mapped,
            isLoading: false,
            isRefreshing: false,
            error: null
          }
        }));
      } catch (err: any) {
        setRowStates(prev => ({
          ...prev,
          [key]: {
            items: prev[key]?.items || [],
            isLoading: false,
            isRefreshing: false,
            error: err?.message || `Unable to load ${row.title}`
          }
        }));
      }
    },
    []
  );

  // Eagerly fetch the first EAGER_ROW_COUNT visible rows when platform or mediaFilter changes
  useEffect(() => {
    if (!platformsLoaded || !currentPlatform) return;
    const rowsToPrime = platformRows.slice(0, EAGER_ROW_COUNT);
    for (const row of rowsToPrime) {
      void fetchRow(currentPlatform.id, currentPlatform.name, row, false);
    }
  }, [platformsLoaded, currentPlatform, platformRows, fetchRow]);

  const handleSelectPlatform = (platformId: string) => {
    setSelectedPlatform(platformId);
    setMediaFilter('all');
    setSearchQuery('');
  };

  const handleRefreshVisibleRows = async () => {
    if (isRefreshingPlatform || !currentPlatform) return;
    setIsRefreshingPlatform(true);
    try {
      const loadedRows = platformRows.filter(r =>
        requestedKeysRef.current.has(`${currentPlatform.id}:${r.id}`)
      );
      const targets = loadedRows.length > 0 ? loadedRows : platformRows.slice(0, EAGER_ROW_COUNT);
      await Promise.allSettled(
        targets.map(row => fetchRow(currentPlatform.id, currentPlatform.name, row, true))
      );
    } finally {
      setIsRefreshingPlatform(false);
    }
  };

  const handleUpdateHeroConfig = useCallback(
    (next: HeroViewConfig) => {
      setHeroConfig(next);
      saveHeroViewConfig(heroScopeKey, next);
      if (currentPlatform && next.selectedRowIds.length > 0) {
        const allPlatformRows = currentPlatform.rows || [];
        for (const rowId of next.selectedRowIds) {
          const matched = allPlatformRows.find(r => r.id === rowId);
          if (matched) {
            void fetchRow(currentPlatform.id, currentPlatform.name, matched, false);
          }
        }
      }
    },
    [heroScopeKey, currentPlatform, fetchRow]
  );

  // Ensure any previously saved hero rows are fetched when platform loads
  useEffect(() => {
    if (!platformsLoaded || !currentPlatform || heroConfig.selectedRowIds.length === 0) return;
    const allPlatformRows = currentPlatform.rows || [];
    for (const rowId of heroConfig.selectedRowIds) {
      const matched = allPlatformRows.find(r => r.id === rowId);
      if (matched) {
        void fetchRow(currentPlatform.id, currentPlatform.name, matched, false);
      }
    }
  }, [platformsLoaded, currentPlatform, heroConfig.selectedRowIds, fetchRow]);

  const heroSourceRows = useMemo<HeroRowSourceOption[]>(() => {
    const rawRows = currentPlatform?.rows || [];
    return rawRows.map(r => ({
      id: r.id,
      label: r.title,
      items: rowStates[`${currentPlatform.id}:${r.id}`]?.items || []
    }));
  }, [currentPlatform, rowStates]);

  const heroFallbackItems = useMemo<NormalizedMediaStub[]>(() => {
    const out: NormalizedMediaStub[] = [];
    for (const row of platformRows) {
      const items = rowStates[`${currentPlatform.id}:${row.id}`]?.items || [];
      for (const item of items) {
        if (item.backdropUrl || item.posterUrl) out.push(item);
        if (out.length >= 12) return out;
      }
    }
    return out;
  }, [platformRows, rowStates, currentPlatform]);

  const heroSlides = useMemo(
    () => resolveHeroViewSlides(heroConfig, heroSourceRows, heroFallbackItems),
    [heroConfig, heroSourceRows, heroFallbackItems]
  );

  const heroSlidesSignature = useMemo(
    () => `${heroScopeKey}|${heroSlides.map(s => s.id).join('|')}`,
    [heroScopeKey, heroSlides]
  );

  const {
    containerRef: heroContainerRef,
    trackRef: heroTrackRef,
    activeIndex: safeHeroIdx,
    slideDirection: heroSlideDirection,
    isDragging: isHeroDragging,
    trackStyle: heroTrackStyle,
    goTo: goToHeroSlide,
    next: nextHeroSlide,
    prev: prevHeroSlide,
    sectionProps: heroSectionProps
  } = useHeroSlider({
    slideCount: heroSlides.length,
    resetKey: heroSlidesSignature,
    autoAdvanceMs: 0,
    wrapClones: heroSlides.length > 1
  });

  const heroTrackSlides = useMemo(() => {
    if (heroSlides.length <= 1) {
      return heroSlides.map((slide, idx) => ({
        slide,
        realIdx: idx,
        slotKey: `ott-hero:${currentPlatform.id}:${slide.id || idx}`
      }));
    }
    const lastIdx = heroSlides.length - 1;
    return [
      {
        slide: heroSlides[lastIdx],
        realIdx: lastIdx,
        slotKey: `ott-hero-head:${currentPlatform.id}:${heroSlides[lastIdx].id || lastIdx}`
      },
      ...heroSlides.map((slide, idx) => ({
        slide,
        realIdx: idx,
        slotKey: `ott-hero:${currentPlatform.id}:${slide.id || idx}`
      })),
      {
        slide: heroSlides[0],
        realIdx: 0,
        slotKey: `ott-hero-tail:${currentPlatform.id}:${heroSlides[0].id || 0}`
      }
    ];
  }, [heroSlides, currentPlatform.id]);

  const heroSlidesRef = useRef(heroSlides);
  heroSlidesRef.current = heroSlides;

  useEffect(() => {
    const currentSlides = heroSlidesRef.current;
    if (currentSlides.length === 0) return;

    const controller = new AbortController();
    preloadAdjacentHeroArtwork(
      currentSlides,
      safeHeroIdx,
      heroSlideDirection,
      slide => [slide.nativeBackdropUrl || slide.backdropUrl || slide.posterUrl, slide.posterUrl],
      controller.signal
    );

    return () => {
      controller.abort();
    };
  }, [heroSlidesSignature, safeHeroIdx, heroSlideDirection]);

  const activeHero = heroSlides[safeHeroIdx] || null;
  const activeHeroTracking = activeHero ? trackingMap[activeHero.id] : undefined;
  const activeHeroWatchlisted = activeHeroTracking?.status === 'plan_to_watch';

  const handleHeroPlay = useCallback(
    (media: NormalizedMediaStub) => {
      if (onOpenNuvio) {
        onOpenNuvio(media);
      } else {
        onSelectMedia(media);
      }
    },
    [onOpenNuvio, onSelectMedia]
  );

  const heroCustomCount = heroConfig.selectedRowIds.length + heroConfig.pinnedItems.length;

  return (
    <div className="flex-1 overflow-y-auto bg-[#0b0c09] text-zinc-100 min-h-screen pb-28">
      {/* Luminous Glass-Enclosed Streaming Hub Hero Showcase */}
      <div className="relative isolate w-full px-3 sm:px-6 pt-2 sm:pt-3 pb-3">
        <div
          aria-hidden="true"
          style={STABLE_HERO_GOLD_VARS}
          className="pointer-events-none absolute inset-x-4 sm:inset-x-7 -top-2 -bottom-3 rounded-[34px] hero-bleed-glow -z-10"
        />
        <section
          ref={heroContainerRef}
          aria-label={`${currentPlatform.name} Featured Showcase`}
          aria-roledescription={heroSlides.length > 1 ? 'carousel' : undefined}
          tabIndex={heroSlides.length > 1 ? 0 : undefined}
          {...heroSectionProps}
          style={STABLE_HERO_GOLD_VARS}
          className={`group relative w-full p-1.5 sm:p-2.5 rounded-[22px] sm:rounded-[30px] hero-glass-shell hero-glow-boundary select-none focus:outline-none ${
            heroSlides.length > 1 ? (isHeroDragging ? 'cursor-grabbing touch-pan-y' : 'cursor-grab touch-pan-y') : ''
          }`}
        >
          <div className="hero-glass-viewport w-full min-h-[380px] sm:min-h-[450px] lg:min-h-[500px] flex flex-col">
            {/* Backdrop Stage */}
            <div className="relative flex-1 min-h-[310px] sm:min-h-[380px] lg:min-h-[430px] flex flex-col justify-between overflow-hidden">
              <div className={`absolute inset-0 z-0 overflow-hidden [contain:layout_paint] [transform:translate3d(0,0,0)] bg-gradient-to-r ${currentPlatform.color}`}>
                {heroSlides.length > 0 && (
                  <div ref={heroTrackRef} className="flex w-full h-full will-change-transform" style={heroTrackStyle}>
                    {heroTrackSlides.map(({ slide, realIdx, slotKey }) => {
                      const prevIdx = (safeHeroIdx - 1 + heroSlides.length) % heroSlides.length;
                      const nextIdx = (safeHeroIdx + 1) % heroSlides.length;
                      const isNearActive = realIdx === safeHeroIdx || realIdx === prevIdx || realIdx === nextIdx;
                      return (
                      <div
                        key={slotKey}
                        className="relative min-w-full w-full h-full flex-none overflow-hidden [contain:layout_paint]"
                      >
                        <HeroBackdropImage
                          src={slide.nativeBackdropUrl || slide.backdropUrl || slide.posterUrl}
                          fallbackSrc={slide.posterUrl}
                          alt={slide.title}
                          priority={isNearActive}
                          className="brightness-[1.06] contrast-[1.03] saturate-[1.06]"
                        />
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Subtle glass highlight + bottom-left corner scrim only (backdrop stays bright) */}
              <div aria-hidden="true" className="absolute inset-0 z-[1] backdrop-glass-sheen opacity-60 pointer-events-none" />
              <div aria-hidden="true" className="absolute inset-0 z-[1] hero-corner-scrim pointer-events-none" />

              {/* Side Prev / Next Chevrons on Desktop Hover */}
              {heroSlides.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={prevHeroSlide}
                    aria-label="Previous featured title"
                    className="hidden md:flex absolute left-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full hero-frosted-chip text-white/90 hover:text-white items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-200 cursor-pointer shadow-lg"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={nextHeroSlide}
                    aria-label="Next featured title"
                    className="hidden md:flex absolute right-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full hero-frosted-chip text-white/90 hover:text-white items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-200 cursor-pointer shadow-lg"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}

              {/* Floating Top Hub Identity & Hero Picker Controls */}
              <div className="relative z-20 w-full px-4 sm:px-7 md:px-8 pt-4 sm:pt-5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl hero-frosted-chip min-w-0">
                    <BrandLogo brandId={currentBrandSlug} className="h-4.5 w-auto max-w-[96px] shrink-0" />
                    <span className="text-xs font-semibold text-zinc-100 truncate">
                      {currentPlatform.name}
                    </span>
                  </div>
                  <span className="hidden md:inline-block text-[11px] font-mono uppercase tracking-[0.18em] text-zinc-200 drop-shadow">
                    Streaming Hub
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsHeroPickerOpen(true)}
                    title={`Select rows for ${currentPlatform.name} Hero`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl hero-frosted-chip hover:border-[var(--accent-pineapple)]/60 text-zinc-100 font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent-pineapple)]" />
                    <span>Hero Rows{heroCustomCount > 0 ? ` (${heroCustomCount})` : ''}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate(`/brand/${encodeURIComponent(currentBrandSlug)}`)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--accent-pineapple)] hover:bg-[var(--accent-pineapple-bright)] text-black font-bold text-xs shadow-lg transition-colors cursor-pointer whitespace-nowrap"
                    title={`Open dedicated ${currentPlatform.name} hub page`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Open {currentPlatform.name} Hub</span>
                  </button>
                </div>
              </div>

              {/* Left-Side Corner Written Metadata Overlay */}
              <div className="relative z-10 w-full px-4 sm:px-7 md:px-8 pb-5 sm:pb-6 pt-16 sm:pt-24 flex items-end">
                <div className="max-w-xl sm:max-w-2xl space-y-2">
                  <div className="flex items-center flex-wrap gap-2 text-[11px] sm:text-xs font-mono tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                    <span className="uppercase tracking-[0.14em] text-[var(--accent-pineapple)] font-semibold">
                      {currentPlatform.name}
                    </span>
                    {activeHero && (
                      <>
                        <span aria-hidden="true" className="text-zinc-400">·</span>
                        <span className="text-zinc-100 font-medium">
                          {activeHero.mediaType === 'tv' ? 'Series' : 'Movie'}
                        </span>
                        {activeHero.voteAverage > 0 && (
                          <>
                            <span aria-hidden="true" className="text-zinc-400">·</span>
                            <span className="inline-flex items-center gap-1 text-[var(--accent-gold)] font-semibold">
                              <Star className="w-3 h-3 fill-current" />
                              {activeHero.voteAverage.toFixed(1)}
                            </span>
                          </>
                        )}
                        {activeHero.year && (
                          <>
                            <span aria-hidden="true" className="text-zinc-400">·</span>
                            <span className="text-zinc-100">{activeHero.year}</span>
                          </>
                        )}
                        {activeHero.genres && activeHero.genres.length > 0 && (
                          <>
                            <span aria-hidden="true" className="text-zinc-400">·</span>
                            <span className="text-zinc-200">{activeHero.genres.slice(0, 2).join(' · ')}</span>
                          </>
                        )}
                      </>
                    )}
                  </div>

                  {activeHero ? (
                    <>
                      <h1 className="text-2xl sm:text-4xl lg:text-[2.75rem] font-extrabold font-display text-white tracking-tight leading-[1.06] [text-wrap:balance] drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] line-clamp-2">
                        {activeHero.title}
                      </h1>
                      {activeHero.overview && (
                        <p className="text-xs sm:text-sm text-zinc-100/90 line-clamp-2 max-w-xl leading-relaxed drop-shadow-[0_1px_6px_rgba(0,0,0,0.8)]">
                          {activeHero.overview}
                        </p>
                      )}
                    </>
                  ) : (
                    <>
                      <h1 className="text-2xl sm:text-4xl lg:text-[2.75rem] font-extrabold font-display text-white tracking-tight leading-[1.06] drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
                        {currentPlatform.name}
                      </h1>
                      <p className="text-xs sm:text-sm text-zinc-100/90 max-w-xl leading-relaxed drop-shadow-[0_1px_6px_rgba(0,0,0,0.8)]">
                        {currentPlatform.description}
                      </p>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Inline Controls Rail */}
            {(activeHero || heroSlides.length > 1) && (
              <div className="relative z-20 hero-controls-rail px-3.5 sm:px-7 md:px-8 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2.5 sm:gap-4">
                <div className="flex items-center flex-wrap gap-2 min-w-0">
                  {activeHero && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleHeroPlay(activeHero)}
                        className="inline-flex items-center gap-2 px-4 sm:px-5 py-2 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs sm:text-sm font-bold transition-colors shadow-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white whitespace-nowrap shrink-0"
                      >
                        <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current" />
                        <span>Play</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectMedia(activeHero)}
                        className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl bg-black/55 hover:bg-white/20 text-white text-xs sm:text-sm font-semibold border border-white/18 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Info className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        <span>More Info</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onQuickAction('toggle-watchlist', activeHero)}
                        aria-label={activeHeroWatchlisted ? 'Remove from watchlist' : 'Add to watchlist'}
                        title={activeHeroWatchlisted ? 'In Watchlist' : 'Add to Watchlist'}
                        className={`inline-flex items-center justify-center w-9 h-9 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                          activeHeroWatchlisted
                            ? 'bg-white/20 border-white/40 text-white'
                            : 'bg-black/55 hover:bg-white/18 border-white/18 text-zinc-100'
                        }`}
                      >
                        {activeHeroWatchlisted ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                      </button>
                    </>
                  )}
                </div>

                {heroSlides.length > 1 && (
                  <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 ml-auto">
                    <span className="text-[11px] font-mono text-zinc-300 tabular-nums whitespace-nowrap shrink-0">
                      {String(safeHeroIdx + 1).padStart(2, '0')} / {String(heroSlides.length).padStart(2, '0')}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {heroSlides.map((item, idx) => (
                        <button
                          key={item.id || idx}
                          type="button"
                          aria-label={`View featured title ${idx + 1}: ${item.title}`}
                          onClick={() => goToHeroSlide(idx)}
                          className={`h-1.5 rounded-full transition-all cursor-pointer ${
                            idx === safeHeroIdx
                              ? 'w-7 bg-[var(--accent-pineapple)]'
                              : 'w-2 bg-white/35 hover:bg-white/60'
                          }`}
                        />
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={prevHeroSlide}
                        aria-label="Previous featured title"
                        className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white transition-colors cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={nextHeroSlide}
                        aria-label="Next featured title"
                        className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white transition-colors cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Streaming Platform Switcher Rail */}
      <div className="relative z-10 border-b border-white/[0.06] bg-[#0b0c09]/70 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-6 sm:px-10 lg:px-14 py-4">
          <div className="relative flex items-center gap-3">
            <button
              type="button"
              onClick={() => scrollRail(platformRailRef, 'left')}
              aria-label="Scroll streaming platforms left"
              className="hidden sm:flex shrink-0 w-9 h-9 rounded-full bg-black/55 hover:bg-white/15 border border-white/15 text-zinc-300 items-center justify-center cursor-pointer transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div
              ref={platformRailRef}
              className="flex-1 flex items-center gap-2.5 overflow-x-auto py-0.5 no-scrollbar scroll-smooth"
            >
              {platforms.map(platform => {
                const isActive = platform.id === selectedPlatform;
                return (
                  <button
                    key={platform.id}
                    type="button"
                    onClick={() => handleSelectPlatform(platform.id)}
                    className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all border shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-amber-400 text-zinc-950 border-amber-300 shadow-lg font-bold'
                        : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:border-white/30 hover:bg-white/10'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded flex items-center justify-center text-[10px] font-black ${
                        isActive ? 'bg-zinc-950 text-amber-400' : 'bg-white/10 text-white'
                      }`}
                    >
                      {platform.icon.slice(0, 2)}
                    </span>
                    <span>{platform.name}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => scrollRail(platformRailRef, 'right')}
              aria-label="Scroll streaming platforms right"
              className="hidden sm:flex shrink-0 w-9 h-9 rounded-full bg-black/55 hover:bg-white/15 border border-white/15 text-zinc-300 items-center justify-center cursor-pointer transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Catalog Body: Clean Unboxed Toolbar & Spacious Rows */}
      <div className="max-w-[1440px] mx-auto px-6 sm:px-10 lg:px-14 py-8 flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/[0.06]">
          <div className="flex flex-wrap items-center gap-5">
            <div
              role="tablist"
              aria-label="Filter streaming rows by type"
              className="inline-flex items-center gap-1 bg-[#131510] p-1 rounded-xl border border-white/[0.07] self-start"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mediaFilter === 'all'}
                onClick={() => setMediaFilter('all')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  mediaFilter === 'all'
                    ? 'bg-amber-400 text-zinc-950 font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                All
              </button>
              {currentPlatform.types.includes('movie') && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={mediaFilter === 'movie'}
                  onClick={() => setMediaFilter('movie')}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    mediaFilter === 'movie'
                      ? 'bg-amber-400 text-zinc-950 font-bold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>Movies</span>
                </button>
              )}
              {currentPlatform.types.includes('series') && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={mediaFilter === 'tv'}
                  onClick={() => setMediaFilter('tv')}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    mediaFilter === 'tv'
                      ? 'bg-amber-400 text-zinc-950 font-bold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Tv className="w-3.5 h-3.5" />
                  <span>Series</span>
                </button>
              )}
            </div>

            <span className="text-xs font-mono tabular-nums text-zinc-500">
              {displayedRows.length} shelves
            </span>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={`Filter ${currentPlatform.name} rows or titles...`}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-8 py-2 bg-[#131510] border border-white/[0.08] rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400/70"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear filter"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleRefreshVisibleRows()}
              disabled={isRefreshingPlatform}
              title="Refresh rows"
              className="p-2 rounded-xl bg-[#131510] border border-white/[0.08] text-zinc-300 hover:text-amber-400 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshingPlatform ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Light Quick-Jump Strip */}
        {displayedRows.length > 2 && (
          <div className="relative flex items-center gap-2">
            <button
              type="button"
              onClick={() => scrollRail(quickJumpRailRef, 'left')}
              aria-label="Scroll row shortcuts left"
              className="hidden sm:flex shrink-0 w-7 h-7 rounded-full bg-[#131510] hover:bg-white/10 border border-white/[0.08] text-zinc-400 hover:text-white items-center justify-center cursor-pointer transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <div
              ref={quickJumpRailRef}
              className="flex-1 flex items-center gap-2 overflow-x-auto no-scrollbar scroll-smooth"
            >
              {displayedRows.map(row => (
                <button
                  key={`jump:${row.id}`}
                  type="button"
                  onClick={() => {
                    void fetchRow(currentPlatform.id, currentPlatform.name, row, false);
                    const el = document.getElementById(`ott-row-${row.id}`);
                    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 bg-white/[0.04] text-stone-300 hover:bg-amber-400/15 hover:text-amber-200 transition-colors cursor-pointer"
                >
                  {row.title}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => scrollRail(quickJumpRailRef, 'right')}
              aria-label="Scroll row shortcuts right"
              className="hidden sm:flex shrink-0 w-7 h-7 rounded-full bg-[#131510] hover:bg-white/10 border border-white/[0.08] text-zinc-400 hover:text-white items-center justify-center cursor-pointer transition-colors"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Strictly Horizontal Rows Feed */}
        {!platformsLoaded ? (
          <div className="flex flex-col gap-8 pt-2">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="flex flex-col gap-4">
                <div className="h-6 w-52 rounded bg-white/10 animate-pulse" />
                <div className="flex items-stretch gap-5 overflow-hidden">
                  {SKELETON_SLOTS.map(slot => (
                    <div
                      key={`${idx}:${slot}`}
                      className="flex-none w-[240px] sm:w-[280px] md:w-[310px] aspect-video rounded-2xl bg-[#131510] border border-white/[0.06] animate-pulse"
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : displayedRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center gap-4 rounded-3xl bg-[#131510] border border-white/[0.06]">
            <Film className="w-9 h-9 text-zinc-500" />
            <p className="text-sm font-semibold text-zinc-300">
              {searchQuery
                ? `No rows or loaded titles match "${searchQuery}".`
                : `No rows configured for ${currentPlatform.name}.`}
            </p>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="px-5 py-2 rounded-xl bg-amber-400 text-zinc-950 text-xs font-bold cursor-pointer"
              >
                Clear Filter
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {displayedRows.map(row => {
              const key = `${currentPlatform.id}:${row.id}`;
              const state = rowStates[key] || {
                items: [],
                isLoading: true,
                isRefreshing: false,
                error: null
              };

              const q = searchQuery.trim().toLowerCase();
              const filteredItems =
                !q || row.title.toLowerCase().includes(q)
                  ? state.items
                  : state.items.filter(
                      m =>
                        m.title.toLowerCase().includes(q) ||
                        (m.genres || []).some(g => g.toLowerCase().includes(q))
                    );

              return (
                <OttRowSection
                  key={key}
                  platformId={currentPlatform.id}
                  row={row}
                  state={state}
                  filteredItems={filteredItems}
                  searchQuery={searchQuery}
                  trackingMap={trackingMap}
                  onSelectMedia={onSelectMedia}
                  onQuickAction={onQuickAction}
                  onOpenNuvio={onOpenNuvio}
                  onVisible={r => void fetchRow(currentPlatform.id, currentPlatform.name, r, false)}
                  onRetry={r => void fetchRow(currentPlatform.id, currentPlatform.name, r, true)}
                  onSeeAll={(r, items) => {
                    if (onOpenBrowseModal) {
                      onOpenBrowseModal({
                        title: `${currentPlatform.name} · ${r.title}`,
                        subtitle: r.subtitle || `${currentPlatform.name} curated catalog`,
                        items,
                        scope: 'brand',
                        brandId: currentBrandSlug,
                        rowId: `specialty:col:${r.id}`,
                        backTo: '/ott'
                      });
                    } else {
                      navigate(`/brand/${encodeURIComponent(currentBrandSlug)}`);
                    }
                  }}
                />
              );
            })}
          </div>
        )}
      </div>

      <HeroRowPickerModal
        isOpen={isHeroPickerOpen}
        onClose={() => setIsHeroPickerOpen(false)}
        title={`${currentPlatform.name} Hero`}
        sourceRows={heroSourceRows}
        config={heroConfig}
        onChangeConfig={handleUpdateHeroConfig}
      />
    </div>
  );
};
