import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  RotateCcw
} from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import {
  BRAND_ROW_SPECS,
  BrandMetaResponse,
  BrandRowSpec,
  BrandSpecialtyRowMeta
} from '../types/brands.js';
import { api } from '../services/api.js';
import {
  formatRowStatusText,
  getCachedBrandRow,
  isBrandRowStale,
  setCachedBrandRow
} from '../services/brandRowCache.js';
import { MediaCard } from '../components/media/MediaCard.js';
import { BrandLogo } from '../components/brands/BrandLogos.js';
import {
  HeroRowPickerModal,
  HeroRowSourceOption,
  HeroViewConfig,
  loadHeroViewConfig,
  saveHeroViewConfig,
  resolveHeroViewSlides
} from '../components/media/HeroRowPickerModal.js';
import { UnifiedHeroShowcase, UnifiedHeroSlide } from '../components/media/UnifiedHeroShowcase.js';
import { usePosterOrientation } from '../hooks/usePosterUrlPattern.js';
import { useRouter } from '../router/index.js';

interface BrandDiscoveryViewProps {
  brandId: string;
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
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
  onGoBack: () => void;
}

type MediaFilter = 'all' | 'movie' | 'tv';

interface RowRuntimeState {
  items: NormalizedMediaStub[];
  fetchedAt: string | null;
  source?: 'tmdb' | 'tvdb' | 'addon' | 'mdblist' | 'scplus' | 'kitsu' | 'tvmaze' | 'unconfigured';
  sourceUrl: string | null;
  listName?: string;
  stale?: boolean;
  unconfigured: boolean;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
}

const SKELETON_SLOTS = ['s1', 's2', 's3', 's4', 's5', 's6'] as const;
const EAGER_COLLECTION_ROWS = 6;

interface DisplayRowSpec {
  id: string;
  mediaType: 'movie' | 'tv';
  title: string;
  subtitle?: string;
  badge?: string;
  isSpecialty?: boolean;
  fixedSpec?: BrandRowSpec;
  specialtyMeta?: BrandSpecialtyRowMeta;
}

interface BrandRowSectionProps {
  brandId: string;
  spec: DisplayRowSpec;
  state: RowRuntimeState;
  nowMs: number;
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  onRetry: (spec: DisplayRowSpec) => void;
  onSeeAll: (spec: DisplayRowSpec, items: NormalizedMediaStub[]) => void;
  onVisible?: (spec: DisplayRowSpec) => void;
}

const BrandRowSection: React.FC<BrandRowSectionProps> = ({
  brandId,
  spec,
  state,
  nowMs,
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
  const statusText = formatRowStatusText(state.fetchedAt, state.error, nowMs, state.items.length);

  useEffect(() => {
    if (!onVisible || !sectionRef.current) return;
    if (!state.isLoading || state.items.length > 0 || state.error || state.unconfigured) return;

    const observer = new IntersectionObserver(
      entries => {
        if (entries[0]?.isIntersecting) {
          onVisible(spec);
          observer.disconnect();
        }
      },
      { rootMargin: '550px' }
    );
    observer.observe(sectionRef.current);
    return () => observer.disconnect();
  }, [onVisible, spec, state.isLoading, state.items.length, state.error, state.unconfigured]);

  const scrollTrack = (direction: 'left' | 'right') => {
    const el = trackRef.current;
    if (!el) return;
    const amount = el.clientWidth * 0.78;
    el.scrollBy({ left: direction === 'left' ? -amount : amount, behavior: 'smooth' });
  };

  return (
    <section
      ref={sectionRef}
      id={`brand-row-${spec.id}`}
      className="relative py-5 sm:py-6 px-6 sm:px-10 lg:px-14 group/row scroll-mt-24"
    >
      {/* Row Header */}
      <div className="flex items-baseline justify-between gap-4 mb-4">
        <div className="flex flex-col gap-1 min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
            <h2 className="text-xl sm:text-2xl font-bold font-display text-white tracking-tight whitespace-nowrap">
              {spec.title}
            </h2>

            {spec.badge && (
              <span className="text-[11px] font-semibold text-amber-300/90 uppercase tracking-wider whitespace-nowrap">
                {spec.badge}
              </span>
            )}

            {statusText && (
              <span
                className={`text-xs font-mono tabular-nums whitespace-nowrap ${
                  state.error ? 'text-amber-400' : 'text-stone-500'
                }`}
              >
                {statusText}
              </span>
            )}

            {state.stale && state.items.length > 0 && (
              <span className="text-[11px] font-mono text-amber-400 whitespace-nowrap">
                Cached (rate limit)
              </span>
            )}

            {state.isRefreshing && !state.isLoading && (
              <span className="text-xs text-amber-400 font-medium whitespace-nowrap">
                Refreshing…
              </span>
            )}
          </div>
          {spec.subtitle && (
            <p className="text-xs text-stone-400 truncate max-w-2xl">{spec.subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {state.error && state.items.length > 0 && (
            <button
              type="button"
              onClick={() => onRetry(spec)}
              className="text-xs font-medium text-amber-400 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              Retry
            </button>
          )}

          {state.items.length > 0 && (
            <button
              type="button"
              onClick={() => onSeeAll(spec, state.items)}
              className="flex items-center gap-1 text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap min-h-[32px] px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded"
            >
              <span>See all</span>
              <span aria-hidden="true">›</span>
            </button>
          )}
        </div>
      </div>

      {/* Loading Skeleton */}
      {state.isLoading && state.items.length === 0 ? (
        <div className="flex items-stretch gap-4 overflow-hidden py-1">
          {SKELETON_SLOTS.map(slot => (
            <div
              key={`${brandId}:${spec.id}:${slot}`}
              className={`flex-none ${
                isLandscape
                  ? 'w-[228px] sm:w-[264px] md:w-[300px] aspect-video'
                  : 'w-[144px] sm:w-[172px] md:w-[196px] lg:w-[214px] aspect-[2/3]'
              } rounded-2xl bg-[#131510] border border-amber-200/[0.06] animate-pulse`}
            />
          ))}
        </div>
      ) : state.unconfigured || (state.error && state.items.length === 0) ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-5 px-4 rounded-xl bg-[#131510] border border-white/[0.08]">
          <p className="text-xs sm:text-sm text-stone-400">
            {state.error || 'No matching titles currently available for this row.'}
          </p>
          <button
            type="button"
            onClick={() => onRetry(spec)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 text-xs font-semibold transition-colors cursor-pointer shrink-0 min-h-[36px] self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : state.items.length === 0 ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-5 px-4 rounded-xl bg-[#131510]/60 border border-white/[0.05]">
          <p className="text-xs text-stone-400">
            No matching titles returned{state.listName ? ` from "${state.listName}"` : ''}.
          </p>
          <button
            type="button"
            onClick={() => onRetry(spec)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-300 text-xs font-semibold transition-colors cursor-pointer shrink-0 min-h-[36px] self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : (
        <div className="relative">
          <button
            type="button"
            onClick={() => scrollTrack('left')}
            aria-label={`Scroll ${spec.title} left`}
            className="hidden sm:flex absolute left-0 top-0 bottom-0 z-20 w-11 bg-gradient-to-r from-[#0b0c09]/95 via-[#0b0c09]/60 to-transparent items-center justify-center text-white opacity-0 group-hover/row:opacity-100 transition-opacity duration-200 hover:text-amber-400 cursor-pointer"
          >
            <ChevronLeft className="w-7 h-7" />
          </button>

          <div
            ref={trackRef}
            className="flex items-stretch gap-5 overflow-x-auto no-scrollbar scroll-smooth py-3.5 px-2.5"
          >
            {state.items.slice(0, 20).map(media => (
              <MediaCard
                key={`${brandId}:${spec.id}:${media.id}`}
                media={media}
                tracking={trackingMap[media.id]}
                aspectRatio={isLandscape ? 'backdrop' : 'poster'}
                layout="row"
                className="bg-[#131510] border-amber-200/[0.07] hover:border-amber-400/40 focus-visible:ring-amber-400"
                onSelect={onSelectMedia}
                onQuickAction={onQuickAction}
                onOpenNuvio={onOpenNuvio}
              />
            ))}

            {state.items.length >= 12 && (
              <button
                type="button"
                onClick={() => onSeeAll(spec, state.items)}
                className={`flex-none ${
                  isLandscape
                    ? 'w-[220px] sm:w-[260px] aspect-video'
                    : 'w-[160px] sm:w-[190px] aspect-[2/3]'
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
            aria-label={`Scroll ${spec.title} right`}
            className="hidden sm:flex absolute right-0 top-0 bottom-0 z-20 w-11 bg-gradient-to-l from-[#0b0c09]/95 via-[#0b0c09]/60 to-transparent items-center justify-center text-white opacity-0 group-hover/row:opacity-100 transition-opacity duration-200 hover:text-amber-400 cursor-pointer"
          >
            <ChevronRight className="w-7 h-7" />
          </button>
        </div>
      )}
    </section>
  );
};

function buildInitialRowMap(brandId: string): Record<string, RowRuntimeState> {
  const initial: Record<string, RowRuntimeState> = {};
  for (const spec of BRAND_ROW_SPECS) {
    const cached = getCachedBrandRow(brandId, spec.mediaType, spec.rowType);
    if (cached) {
      initial[spec.id] = {
        items: cached.items,
        fetchedAt: cached.fetchedAt,
        source: cached.source,
        sourceUrl: cached.sourceUrl,
        listName: cached.listName,
        stale: cached.stale,
        unconfigured: false,
        isLoading: false,
        isRefreshing: isBrandRowStale(cached.fetchedAt, cached.source),
        error: null
      };
    } else {
      initial[spec.id] = {
        items: [],
        fetchedAt: null,
        source: undefined,
        sourceUrl: null,
        unconfigured: false,
        isLoading: true,
        isRefreshing: false,
        error: null
      };
    }
  }
  return initial;
}

export const BrandDiscoveryView: React.FC<BrandDiscoveryViewProps> = ({
  brandId,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio,
  onOpenBrowseModal,
  onGoBack
}) => {
  const { navigate } = useRouter();
  const [brandMeta, setBrandMeta] = useState<BrandMetaResponse | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [filter, setFilter] = useState<MediaFilter>('all');
  const [rowStates, setRowStates] = useState<Record<string, RowRuntimeState>>(() =>
    buildInitialRowMap(brandId)
  );
  const [specialtyStates, setSpecialtyStates] = useState<Record<string, RowRuntimeState>>({});
  const [isRefreshingAll, setIsRefreshingAll] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const heroScopeKey = `brand:${brandId}`;
  const [heroConfig, setHeroConfig] = useState<HeroViewConfig>(() => loadHeroViewConfig(`brand:${brandId}`, 6));
  const [isHeroPickerOpen, setIsHeroPickerOpen] = useState<boolean>(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const quickJumpRailRef = useRef<HTMLDivElement>(null);
  const touchStartYRef = useRef<number | null>(null);
  const [pullDistance, setPullDistance] = useState<number>(0);

  const activeBrandRef = useRef<string>(brandId);
  activeBrandRef.current = brandId;
  const requestedSpecialtyIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setHeroConfig(loadHeroViewConfig(heroScopeKey, 6));
  }, [heroScopeKey]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15000);
    return () => window.clearInterval(interval);
  }, []);

  const fetchSingleRow = useCallback(
    async (spec: BrandRowSpec, forceRefresh: boolean) => {
      const targetBrand = brandId;

      setRowStates(prev => {
        const cur = prev[spec.id];
        return {
          ...prev,
          [spec.id]: {
            items: cur?.items || [],
            fetchedAt: cur?.fetchedAt || null,
            source: cur?.source,
            sourceUrl: cur?.sourceUrl || null,
            listName: cur?.listName,
            stale: cur?.stale,
            unconfigured: false,
            isLoading: (cur?.items?.length || 0) === 0,
            isRefreshing: true,
            error: null
          }
        };
      });

      try {
        const row = await api.getBrandRow(targetBrand, spec.mediaType, spec.rowType, forceRefresh);
        if (activeBrandRef.current !== targetBrand) return;

        if (row.status === 'unconfigured' || row.source === 'unconfigured') {
          setRowStates(prev => ({
            ...prev,
            [spec.id]: {
              items: [],
              fetchedAt: null,
              source: 'unconfigured',
              sourceUrl: null,
              unconfigured: true,
              isLoading: false,
              isRefreshing: false,
              error: null
            }
          }));
          return;
        }

        if (row.status === 'error') {
          setRowStates(prev => ({
            ...prev,
            [spec.id]: {
              items: [],
              fetchedAt: null,
              source: row.source,
              sourceUrl: row.sourceUrl || null,
              unconfigured: false,
              isLoading: false,
              isRefreshing: false,
              error: row.error || `Couldn't load ${spec.title.toLowerCase()}`
            }
          }));
          return;
        }

        setCachedBrandRow(row);
        setNowMs(Date.now());

        setRowStates(prev => ({
          ...prev,
          [spec.id]: {
            items: row.items,
            fetchedAt: row.items.length > 0 ? row.fetchedAt : null,
            source: row.source,
            sourceUrl: row.sourceUrl,
            listName: row.listName,
            stale: row.stale,
            unconfigured: false,
            isLoading: false,
            isRefreshing: false,
            error: null
          }
        }));
      } catch (err: any) {
        if (activeBrandRef.current !== targetBrand) return;

        setRowStates(prev => {
          const cur = prev[spec.id];
          return {
            ...prev,
            [spec.id]: {
              items: cur?.items || [],
              fetchedAt: cur?.fetchedAt || null,
              source: cur?.source,
              sourceUrl: cur?.sourceUrl || null,
              listName: cur?.listName,
              stale: cur?.stale,
              unconfigured: false,
              isLoading: false,
              isRefreshing: false,
              error: err?.message || "Couldn't load row"
            }
          };
        });
      }
    },
    [brandId]
  );

  const fetchSpecialtyRow = useCallback(
    async (meta: BrandSpecialtyRowMeta, forceRefresh: boolean) => {
      const targetBrand = brandId;
      requestedSpecialtyIdsRef.current.add(meta.id);

      setSpecialtyStates(prev => {
        const cur = prev[meta.id];
        return {
          ...prev,
          [meta.id]: {
            items: cur?.items || [],
            fetchedAt: cur?.fetchedAt || null,
            source: cur?.source,
            sourceUrl: cur?.sourceUrl || null,
            listName: cur?.listName,
            unconfigured: false,
            isLoading: (cur?.items?.length || 0) === 0,
            isRefreshing: true,
            error: null
          }
        };
      });

      try {
        const row = await api.getBrandSpecialtyRow(targetBrand, meta.id, forceRefresh, 1);
        if (activeBrandRef.current !== targetBrand) return;
        setNowMs(Date.now());
        setSpecialtyStates(prev => ({
          ...prev,
          [meta.id]: {
            items: row.items || [],
            fetchedAt: row.items?.length > 0 ? row.fetchedAt : null,
            source: row.source,
            sourceUrl: row.sourceUrl || null,
            listName: row.listName,
            unconfigured: row.status === 'unconfigured',
            isLoading: false,
            isRefreshing: false,
            error: row.status === 'error' ? row.error || `Couldn't load ${meta.title}` : null
          }
        }));
      } catch (err: any) {
        if (activeBrandRef.current !== targetBrand) return;
        setSpecialtyStates(prev => ({
          ...prev,
          [meta.id]: {
            items: prev[meta.id]?.items || [],
            fetchedAt: prev[meta.id]?.fetchedAt || null,
            sourceUrl: prev[meta.id]?.sourceUrl || null,
            listName: prev[meta.id]?.listName,
            unconfigured: false,
            isLoading: false,
            isRefreshing: false,
            error: err?.message || `Couldn't load ${meta.title}`
          }
        }));
      }
    },
    [brandId]
  );

  const ensureSpecialtyRowLoaded = useCallback(
    (meta: BrandSpecialtyRowMeta) => {
      if (requestedSpecialtyIdsRef.current.has(meta.id)) return;
      void fetchSpecialtyRow(meta, false);
    },
    [fetchSpecialtyRow]
  );

  // Load brand meta first: OTT brands with collection-ERFS5GWK rows skip legacy BRAND_ROW_SPECS fetches
  useEffect(() => {
    let cancelled = false;
    setFilter('all');
    setMetaError(null);
    setBrandMeta(null);
    setRowStates(buildInitialRowMap(brandId));
    setSpecialtyStates({});
    requestedSpecialtyIdsRef.current.clear();

    api
      .getBrandMeta(brandId)
      .then(meta => {
        if (cancelled || activeBrandRef.current !== brandId) return;
        setBrandMeta(meta);

        const specialtyList = Array.isArray(meta.specialtyRows) ? meta.specialtyRows : [];
        if (meta.useCollectionRows) {
          // Initialize loading shells for all collection rows, eagerly fetch first EAGER_COLLECTION_ROWS
          const initialSpecs: Record<string, RowRuntimeState> = {};
          for (const sp of specialtyList) {
            initialSpecs[sp.id] = {
              items: [],
              fetchedAt: null,
              sourceUrl: null,
              unconfigured: false,
              isLoading: true,
              isRefreshing: false,
              error: null
            };
          }
          setSpecialtyStates(initialSpecs);
          for (const sp of specialtyList.slice(0, EAGER_COLLECTION_ROWS)) {
            void fetchSpecialtyRow(sp, false);
          }
        } else {
          // Non-OTT brands (studios, networks, anime/kdrama studios, regional OTT): load fixed rows + all specialty rows
          for (const sp of specialtyList) {
            void fetchSpecialtyRow(sp, false);
          }
          for (const spec of BRAND_ROW_SPECS) {
            const cached = getCachedBrandRow(brandId, spec.mediaType, spec.rowType);
            if (!cached) {
              void fetchSingleRow(spec, false);
            } else if (isBrandRowStale(cached.fetchedAt, cached.source)) {
              void fetchSingleRow(spec, true);
            }
          }
        }
      })
      .catch(err => {
        if (!cancelled && activeBrandRef.current === brandId) {
          setMetaError(err?.message || `Unable to load "${brandId}".`);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [brandId, fetchSingleRow, fetchSpecialtyRow]);

  // Whenever the user switches the All / Movies / Series tab on a collection-backed brand,
  // eagerly load the top EAGER_COLLECTION_ROWS visible rows that haven't been loaded yet.
  useEffect(() => {
    if (!brandMeta?.useCollectionRows || !brandMeta.specialtyRows?.length) return;
    const matching = brandMeta.specialtyRows.filter(sp =>
      filter === 'all' ? true : sp.mediaType === filter
    );
    for (const sp of matching.slice(0, EAGER_COLLECTION_ROWS)) {
      ensureSpecialtyRowLoaded(sp);
    }
  }, [brandMeta, filter, ensureSpecialtyRowLoaded]);

  const handleRefreshAll = useCallback(async () => {
    if (isRefreshingAll) return;
    setIsRefreshingAll(true);
    try {
      if (brandMeta?.useCollectionRows) {
        const specialtyList = brandMeta.specialtyRows || [];
        const targets = specialtyList.filter(
          sp => requestedSpecialtyIdsRef.current.has(sp.id)
        );
        const batch = targets.length > 0 ? targets : specialtyList.slice(0, EAGER_COLLECTION_ROWS);
        await Promise.allSettled(batch.map(sp => fetchSpecialtyRow(sp, true)));
      } else {
        const fixedPromises = BRAND_ROW_SPECS.map(spec => fetchSingleRow(spec, true));
        const specialtyPromises = (brandMeta?.specialtyRows || []).map(sp => fetchSpecialtyRow(sp, true));
        await Promise.allSettled([...fixedPromises, ...specialtyPromises]);
      }
    } finally {
      if (activeBrandRef.current === brandId) {
        setIsRefreshingAll(false);
      }
    }
  }, [brandId, brandMeta, fetchSingleRow, fetchSpecialtyRow, isRefreshingAll]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el || el.scrollTop > 0) {
      touchStartYRef.current = null;
      return;
    }
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartYRef.current === null) return;
    const currentY = e.touches[0]?.clientY ?? touchStartYRef.current;
    const delta = currentY - touchStartYRef.current;
    if (delta > 0 && (containerRef.current?.scrollTop ?? 0) <= 0) {
      setPullDistance(Math.min(delta * 0.5, 84));
    } else {
      setPullDistance(0);
    }
  };

  const handleTouchEnd = () => {
    if (pullDistance >= 56 && !isRefreshingAll) {
      void handleRefreshAll();
    }
    touchStartYRef.current = null;
    setPullDistance(0);
  };

  const scrollQuickJumps = (dir: 'left' | 'right') => {
    const el = quickJumpRailRef.current;
    if (!el) return;
    const amount = Math.max(220, el.clientWidth * 0.65);
    el.scrollBy({ left: dir === 'left' ? -amount : amount, behavior: 'smooth' });
  };

  const allDisplayRows: DisplayRowSpec[] = useMemo(() => {
    const specialtySpecs: DisplayRowSpec[] = (brandMeta?.specialtyRows || []).map(sp => ({
      id: sp.id,
      mediaType: sp.mediaType,
      title: sp.title,
      subtitle: sp.subtitle,
      badge: sp.badge,
      isSpecialty: true,
      specialtyMeta: sp
    }));

    if (brandMeta?.useCollectionRows) {
      return specialtySpecs;
    }

    const popSpecs: DisplayRowSpec[] = BRAND_ROW_SPECS.filter(s => s.rowType === 'popular').map(s => ({
      id: s.id,
      mediaType: s.mediaType,
      title: s.title,
      fixedSpec: s
    }));
    const otherFixedSpecs: DisplayRowSpec[] = BRAND_ROW_SPECS.filter(s => s.rowType !== 'popular').map(s => ({
      id: s.id,
      mediaType: s.mediaType,
      title: s.title,
      fixedSpec: s
    }));
    return [...popSpecs, ...specialtySpecs, ...otherFixedSpecs];
  }, [brandMeta]);

  const handleUpdateHeroConfig = useCallback(
    (next: HeroViewConfig) => {
      setHeroConfig(next);
      saveHeroViewConfig(heroScopeKey, next);
      if (next.selectedRowIds.length > 0 && brandMeta?.specialtyRows?.length) {
        for (const rowId of next.selectedRowIds) {
          const sp = brandMeta.specialtyRows.find(r => r.id === rowId);
          if (sp) ensureSpecialtyRowLoaded(sp);
        }
      }
    },
    [heroScopeKey, brandMeta, ensureSpecialtyRowLoaded]
  );

  // Ensure previously saved hero specialty rows are loaded when brand meta arrives
  useEffect(() => {
    if (!brandMeta?.specialtyRows?.length || heroConfig.selectedRowIds.length === 0) return;
    for (const rowId of heroConfig.selectedRowIds) {
      const sp = brandMeta.specialtyRows.find(r => r.id === rowId);
      if (sp) ensureSpecialtyRowLoaded(sp);
    }
  }, [brandMeta, heroConfig.selectedRowIds, ensureSpecialtyRowLoaded]);

  const heroSourceRows = useMemo<HeroRowSourceOption[]>(() => {
    return allDisplayRows.map(spec => ({
      id: spec.id,
      label: spec.title,
      items: (spec.isSpecialty ? specialtyStates[spec.id]?.items : rowStates[spec.id]?.items) || []
    }));
  }, [allDisplayRows, specialtyStates, rowStates]);

  const heroFallbackItems = useMemo<NormalizedMediaStub[]>(() => {
    const out: NormalizedMediaStub[] = [];
    for (const row of heroSourceRows) {
      for (const item of row.items) {
        if (item.backdropUrl || item.posterUrl) out.push(item);
        if (out.length >= 12) return out;
      }
    }
    return out;
  }, [heroSourceRows]);

  const heroSlides = useMemo(
    () => resolveHeroViewSlides(heroConfig, heroSourceRows, heroFallbackItems),
    [heroConfig, heroSourceRows, heroFallbackItems]
  );

  const unifiedSlides = useMemo<UnifiedHeroSlide[]>(
    () =>
      heroSlides.map(media => ({
        media,
        listLabel: brandMeta?.name || brandId
      })),
    [heroSlides, brandMeta?.name, brandId]
  );

  const handleHeroPlay = useCallback(
    (media: NormalizedMediaStub) => {
      navigate(
        media.mediaType === 'tv'
          ? `/sources/tv/${encodeURIComponent(media.id)}/1/1`
          : `/sources/movie/${encodeURIComponent(media.id)}`
      );
    },
    [navigate]
  );

  const visibleSpecs = allDisplayRows.filter(spec => {
    if (filter === 'all') return true;
    return spec.mediaType === filter;
  });

  const visibleSpecialtyQuickJumps = (brandMeta?.specialtyRows || []).filter(sp =>
    filter === 'all' ? true : sp.mediaType === filter
  );

  const heroCustomCount = heroConfig.selectedRowIds.length + heroConfig.pinnedItems.length;

  return (
    <div
      ref={containerRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="flex-1 overflow-y-auto bg-[#0b0c09] text-stone-100 min-h-screen pb-24"
    >
      {pullDistance > 8 && (
        <div
          className="flex items-center justify-center gap-2 text-xs text-amber-400 transition-opacity"
          style={{ height: `${Math.round(pullDistance)}px` }}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${pullDistance >= 56 ? 'animate-spin' : ''}`} />
          <span>{pullDistance >= 56 ? 'Release to refresh' : 'Pull to refresh'}</span>
        </div>
      )}

      {/* Unified Full-Bleed Cinematic Hero Showcase (Matches Home Principle) */}
      <UnifiedHeroShowcase
        slides={unifiedSlides}
        trackingMap={trackingMap}
        onSelectMedia={onSelectMedia}
        onWatchNow={handleHeroPlay}
        onQuickAction={onQuickAction}
        ariaLabel={`${brandMeta?.name || brandId} Featured Showcase`}
        fallbackBackdropUrl={brandMeta?.backdropUrl}
        fallbackEyebrow={brandMeta?.category === 'ott' ? 'Streaming Catalog' : 'Featured Collection'}
        fallbackTitle={brandMeta?.name || brandId}
        fallbackSubtitle={
          metaError ||
          (brandMeta?.tagline
            ? `${brandMeta.tagline}${
                brandMeta.useCollectionRows && brandMeta.specialtyRows?.length
                  ? ` · ${brandMeta.specialtyRows.length} curated rows`
                  : ''
              }`
            : undefined)
        }
        brandBadge={
          <div className="inline-flex items-center gap-2.5">
            <BrandLogo brandId={brandId} className="h-7 sm:h-8 w-auto max-w-[140px]" />
          </div>
        }
        onOpenHeroPicker={() => setIsHeroPickerOpen(true)}
        heroCustomCount={heroCustomCount}
        heroPickerTitle={`Select rows for ${brandMeta?.name || brandId} Hero`}
        topBarLeft={
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onGoBack}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-black/70 hover:bg-black/85 border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-amber-400" />
              <span>Back</span>
            </button>
            <span className="hidden sm:inline text-xs font-mono text-stone-300 truncate">
              {brandMeta?.name || brandId}
            </span>
          </div>
        }
        topBarRight={
          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            disabled={isRefreshingAll}
            aria-label="Refresh rows"
            title="Refresh rows"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/70 hover:bg-black/85 border border-white/15 text-stone-200 hover:text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingAll ? 'animate-spin text-amber-400' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        }
      />

      {/* Spacious Filter & Row Quick-Jump Bar */}
      <div className="max-w-[1440px] mx-auto w-full px-6 sm:px-10 lg:px-14 pt-7 pb-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-5 border-b border-white/[0.06]">
          <div
            role="tablist"
            aria-label="Filter by media type"
            className="inline-flex items-center p-1 rounded-xl bg-[#131510] border border-white/[0.08] shrink-0 self-start"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'movie', label: 'Movies' },
                { id: 'tv', label: 'Series' }
              ] as const
            ).map(opt => {
              const isActive = filter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setFilter(opt.id)}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer min-h-[36px] ${
                    isActive
                      ? 'bg-amber-400 text-zinc-950 font-bold'
                      : 'text-stone-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {visibleSpecialtyQuickJumps.length > 0 && (
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => scrollQuickJumps('left')}
                aria-label="Scroll rows left"
                className="hidden sm:flex shrink-0 w-7 h-7 rounded-full bg-[#131510] hover:bg-white/10 border border-white/[0.08] text-zinc-400 hover:text-white items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <div
                ref={quickJumpRailRef}
                className="flex-1 flex items-center gap-2 overflow-x-auto no-scrollbar scroll-smooth py-0.5"
              >
                {visibleSpecialtyQuickJumps.map(sp => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => {
                      ensureSpecialtyRowLoaded(sp);
                      const el = document.getElementById(`brand-row-${sp.id}`);
                      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-amber-400/15 text-xs font-medium text-stone-300 hover:text-amber-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    {sp.title}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => scrollQuickJumps('right')}
                aria-label="Scroll rows right"
                className="hidden sm:flex shrink-0 w-7 h-7 rounded-full bg-[#131510] hover:bg-white/10 border border-white/[0.08] text-zinc-400 hover:text-white items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Brand Rows Feed */}
      <main className="max-w-[1440px] mx-auto w-full flex flex-col gap-3 pt-2">
        {visibleSpecs.map(spec => {
          const state = spec.isSpecialty
            ? specialtyStates[spec.id] || {
                items: [],
                fetchedAt: null,
                sourceUrl: null,
                unconfigured: false,
                isLoading: true,
                isRefreshing: false,
                error: null
              }
            : rowStates[spec.id] || {
                items: [],
                fetchedAt: null,
                sourceUrl: null,
                unconfigured: false,
                isLoading: true,
                isRefreshing: false,
                error: null
              };

          return (
            <BrandRowSection
              key={`${brandId}:${spec.id}`}
              brandId={brandId}
              spec={spec}
              state={state}
              nowMs={nowMs}
              trackingMap={trackingMap}
              onSelectMedia={onSelectMedia}
              onQuickAction={onQuickAction}
              onOpenNuvio={onOpenNuvio}
              onVisible={
                spec.isSpecialty && spec.specialtyMeta
                  ? s => s.specialtyMeta && ensureSpecialtyRowLoaded(s.specialtyMeta)
                  : undefined
              }
              onRetry={s => {
                if (s.isSpecialty && s.specialtyMeta) {
                  void fetchSpecialtyRow(s.specialtyMeta, true);
                } else if (s.fixedSpec) {
                  void fetchSingleRow(s.fixedSpec, true);
                }
              }}
              onSeeAll={(s, items) => {
                const rowId = s.isSpecialty
                  ? `specialty:${s.id}`
                  : `${s.fixedSpec?.mediaType || s.mediaType}:${s.fixedSpec?.rowType || 'popular'}`;
                onOpenBrowseModal?.({
                  title: brandMeta ? `${brandMeta.shortName} · ${s.title}` : s.title,
                  subtitle: s.subtitle,
                  items,
                  scope: 'brand',
                  brandId,
                  rowId,
                  backTo: `/brand/${encodeURIComponent(brandId)}`
                });
              }}
            />
          );
        })}
      </main>

      <HeroRowPickerModal
        isOpen={isHeroPickerOpen}
        onClose={() => setIsHeroPickerOpen(false)}
        title={`${brandMeta?.name || brandId} Hero`}
        sourceRows={heroSourceRows}
        config={heroConfig}
        onChangeConfig={handleUpdateHeroConfig}
      />
    </div>
  );
};
