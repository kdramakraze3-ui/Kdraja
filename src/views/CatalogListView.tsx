import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Film,
  Tv,
  LayoutGrid,
  Image as ImageIcon,
  Sparkles,
  RefreshCw,
  Flame,
  Star,
  Compass,
  Check,
  Smartphone,
  Calendar,
  ArrowRight,
  ChevronRight,
  Clock
} from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import { api, withPosterRefreshParam } from '../services/api.js';
import { MediaCard } from '../components/media/MediaCard.js';
import { MediaRow } from '../components/media/MediaRow.js';
import {
  UnifiedHeroShowcase,
  UnifiedHeroSlide
} from '../components/media/UnifiedHeroShowcase.js';
import { MediaImage } from '../components/common/MediaImage.js';
import { PosterGlowFrame } from '../components/common/PosterGlowFrame.js';
import { useRouter } from '../router/index.js';
import { SEE_ALL_SANE_CAP, useSeeAllCap } from '../hooks/useSeeAllCap.js';
import { usePosterUrlPattern } from '../hooks/usePosterUrlPattern.js';
import { usePosterRefreshToken } from '../hooks/usePosterRefreshToken.js';
import { useSecondaryHeroVisibility } from '../hooks/useSecondaryHeroVisibility.js';
import {
  buildPosterFromPattern,
  getPosterOrientation,
  getTmdbPosterForOrientation
} from '../utils/posterPattern.js';

export type CatalogCategory = 'movie' | 'tv' | 'anime' | 'kdrama';
export type CatalogTab = 'popular' | 'recent' | 'top_rated' | 'airing' | 'trending' | 'new_releases';
export type SubTypeFilter = 'all' | 'series' | 'movie';
export type PosterShape = 'poster' | 'landscape';

const ANIME_GENRES = [
  'All',
  'Action',
  'Adventure',
  'Fantasy',
  'Dark Fantasy',
  'Supernatural',
  'Shounen',
  'Seinen',
  'Shoujo',
  'Josei',
  'Isekai',
  'Mecha',
  'Psychological',
  'Slice of Life',
  'Romance',
  'Thriller',
  'Mystery',
  'Sci-Fi',
  'Cyberpunk',
  'Horror',
  'Historical',
  'Sports',
  'Martial Arts',
  'School',
  'Drama',
  'Comedy',
  'Music',
  'Military',
  'Time Travel',
  'Post-Apocalyptic'
] as const;

const MAINSTREAM_GENRES = [
  'All',
  'Action',
  'Adventure',
  'Comedy',
  'Crime',
  'Documentary',
  'Drama',
  'Fantasy',
  'Dark Fantasy',
  'Historical',
  'Horror',
  'Mystery',
  'Psychological',
  'Romance',
  'Sci-Fi',
  'Cyberpunk',
  'Supernatural',
  'Thriller',
  'Suspense',
  'Sports',
  'War',
  'Western',
  'Music'
] as const;

interface CatalogListViewProps {
  mediaType?: 'movie' | 'tv';
  category?: CatalogCategory;
  initialTab?: CatalogTab;
  initialSubType?: SubTypeFilter;
  title?: string;
  subtitle?: string;
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

export const CatalogListView: React.FC<CatalogListViewProps> = ({
  mediaType = 'movie',
  category,
  initialTab,
  initialSubType = 'all',
  title: customTitle,
  subtitle: customSubtitle,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const { navigate } = useRouter();
  const [isSecondaryHeroVisible] = useSecondaryHeroVisibility();
  const effectiveCategory: CatalogCategory = category || (mediaType === 'tv' ? 'tv' : 'movie');

  const defaultTab: CatalogTab = initialTab || (
    effectiveCategory === 'anime' || effectiveCategory === 'kdrama' ? 'popular' : 'popular'
  );

  const { pattern, isCustom, orientation: globalOrientation } = usePosterUrlPattern();
  const posterRefreshToken = usePosterRefreshToken();
  const [activeTab, setActiveTab] = useState<CatalogTab>(defaultTab);
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [subType, setSubType] = useState<SubTypeFilter>(initialSubType);
  const [posterShape, setPosterShape] = useState<PosterShape>(() =>
    getPosterOrientation() === 'landscape' ? 'landscape' : 'poster'
  );
  const [items, setItems] = useState<NormalizedMediaStub[]>([]);
  const [page, setPage] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [hasMore, setHasMore] = useState<boolean>(true);

  const observerTarget = useRef<HTMLDivElement | null>(null);
  const unlockedRemainingRef = useRef(false);

  // Sync state if initialTab changes (e.g. from sidebar navigation)
  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    if (initialSubType) {
      setSubType(initialSubType);
    }
  }, [initialSubType]);

  useEffect(() => {
    setPosterShape(globalOrientation === 'landscape' ? 'landscape' : 'poster');
  }, [globalOrientation]);

  // Fetch page data based on category, tab, and subtype
  const fetchPageData = useCallback(async (
    cat: CatalogCategory,
    tab: CatalogTab,
    typeFilter: SubTypeFilter,
    pageNum: number
  ): Promise<NormalizedMediaStub[]> => {
    // 1. Anime Category
    if (cat === 'anime') {
      if (selectedGenre !== 'All') {
        return api.getAnimeGenre(selectedGenre);
      }
      if (tab === 'airing') {
        return api.getAnimeAiring();
      }
      if (tab === 'recent') {
        return api.getAnimeRecent(pageNum, typeFilter);
      }
      if (tab === 'top_rated') {
        return api.getAnimeTop(pageNum, typeFilter);
      }
      // default: popular
      return api.getAnimePopular(pageNum, typeFilter);
    }

    // 2. K-Drama Category
    if (cat === 'kdrama') {
      if (tab === 'recent') {
        return api.getKDramaRecentList(pageNum, typeFilter);
      }
      if (tab === 'top_rated') {
        return api.getKDramaTopList(pageNum, typeFilter);
      }
      return api.getKDramaPopularList(pageNum, typeFilter);
    }

    // 3. Movie & TV Expanded Genre Filter
    if (selectedGenre !== 'All') {
      return api.discoverByGenre(selectedGenre, {
        type: cat === 'movie' ? 'movie' : 'tv',
        page: pageNum
      });
    }

    // 4. Movies Category
    if (cat === 'movie') {
      if (tab === 'recent' || tab === 'new_releases') {
        return api.getMoviesRecentList(pageNum);
      }
      if (tab === 'top_rated') {
        return api.getMoviesTopList(pageNum);
      }
      if (tab === 'trending') {
        return api.getTrending('movie', 'week', pageNum);
      }
      // default: popular
      return api.getMoviesPopularList(pageNum);
    }

    // 4. TV Series Category
    if (cat === 'tv') {
      if (tab === 'recent' || tab === 'new_releases') {
        return api.getSeriesRecentList(pageNum);
      }
      if (tab === 'top_rated') {
        return api.getSeriesTopList(pageNum);
      }
      if (tab === 'trending') {
        return api.getTrending('tv', 'week', pageNum);
      }
      // default: popular
      return api.getSeriesPopularList(pageNum);
    }

    return [];
  }, [selectedGenre]);

  // Reload initial page when category, activeTab, subType, or selectedGenre changes
  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    setLoadError(null);
    setPage(1);
    setHasMore(true);

    fetchPageData(effectiveCategory, activeTab, subType, 1)
      .then(res => {
        if (!isMounted) return;
        setItems(res || []);
        setIsLoading(false);
        if (!res || res.length < 10) {
          setHasMore(false);
        }
      })
      .catch(err => {
        console.error('[Catalog] Error loading initial page:', err);
        if (isMounted) {
          setLoadError(err?.message || 'Failed to load catalog.');
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [effectiveCategory, activeTab, subType, selectedGenre, reloadNonce, fetchPageData]);

  // Infinite scroll loader
  const handleLoadMore = useCallback(async (forceUnlock = false) => {
    if (isLoadingMore || !hasMore || isLoading) return;
    if (!forceUnlock && !unlockedRemainingRef.current && items.length >= SEE_ALL_SANE_CAP) {
      return;
    }

    setIsLoadingMore(true);
    const nextPage = page + 1;

    try {
      const newItems = await fetchPageData(effectiveCategory, activeTab, subType, nextPage);
      if (newItems && newItems.length > 0) {
        setItems(prev => {
          const seen = new Set(prev.map(p => p.id));
          return [...prev, ...newItems.filter(p => !seen.has(p.id))];
        });
        setPage(nextPage);
      } else {
        setHasMore(false);
      }
    } catch (e) {
      console.warn('[Catalog] Load more warning:', e);
    } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore, hasMore, isLoading, page, effectiveCategory, activeTab, subType, items.length, fetchPageData]);

  const capResetKey = `${effectiveCategory}:${activeTab}:${subType}:${selectedGenre}:${reloadNonce}`;
  const {
    unlockedRemaining,
    isAtCap,
    hasRemainingBeyondCap,
    isWaitingCooldown,
    cooldownSeconds,
    waitDuration,
    startInsaneWait,
    cancelInsaneWait
  } = useSeeAllCap({
    totalLoadedCount: items.length,
    hasMorePages: hasMore,
    onUnlockAndLoadMore: () => {
      if (hasMore) {
        handleLoadMore(true);
      }
    },
    resetKey: capResetKey
  });

  unlockedRemainingRef.current = unlockedRemaining;

  const visibleItems = useMemo(() => {
    if (unlockedRemaining || items.length <= SEE_ALL_SANE_CAP) return items;
    return items.slice(0, SEE_ALL_SANE_CAP);
  }, [items, unlockedRemaining]);

  // Observer
  useEffect(() => {
    const target = observerTarget.current;
    if (!target || isLoading) return;

    const observer = new IntersectionObserver(
      entries => {
        if (!entries[0].isIntersecting) return;
        if (hasRemainingBeyondCap) {
          if (!isWaitingCooldown) {
            startInsaneWait();
          }
          return;
        }
        if (hasMore && !isLoadingMore && (!isAtCap || unlockedRemaining)) {
          handleLoadMore();
        }
      },
      { rootMargin: hasRemainingBeyondCap ? '40px' : '240px' }
    );

    observer.observe(target);
    return () => {
      observer.disconnect();
    };
  }, [
    handleLoadMore,
    hasMore,
    isLoading,
    isLoadingMore,
    isAtCap,
    unlockedRemaining,
    hasRemainingBeyondCap,
    isWaitingCooldown,
    startInsaneWait
  ]);

  // Tab configurations per category
  const tabs = effectiveCategory === 'anime'
    ? [
        { id: 'popular' as CatalogTab, label: subType === 'movie' ? 'Popular Anime Movies' : subType === 'series' ? 'Popular Anime Series' : 'Popular Anime', icon: Flame },
        { id: 'airing' as CatalogTab, label: 'Airing Now', icon: Sparkles },
        { id: 'recent' as CatalogTab, label: subType === 'movie' ? 'Recent Anime Movies' : subType === 'series' ? 'Most Recent Anime' : 'Most Recent Anime', icon: Calendar },
        { id: 'top_rated' as CatalogTab, label: subType === 'movie' ? 'Top Rated Anime Movies' : subType === 'series' ? 'Top Rated Anime' : 'Top Rated Anime', icon: Star }
      ]
    : effectiveCategory === 'kdrama'
    ? [
        { id: 'popular' as CatalogTab, label: subType === 'movie' ? 'Popular K-Drama Movies' : subType === 'series' ? 'Popular K-Drama Series' : 'Popular K-Drama', icon: Flame },
        { id: 'recent' as CatalogTab, label: subType === 'movie' ? 'Recent K-Drama Movies' : subType === 'series' ? 'Recent & Airing K-Drama Series' : 'Recent & Airing', icon: Calendar },
        { id: 'top_rated' as CatalogTab, label: subType === 'movie' ? 'Top Rated K-Drama Movies' : subType === 'series' ? 'Top Rated K-Drama Series' : 'Top Rated K-Drama', icon: Star }
      ]
    : effectiveCategory === 'tv'
    ? [
        { id: 'popular' as CatalogTab, label: 'Popular Series', icon: Flame },
        { id: 'recent' as CatalogTab, label: 'Recent / Airing', icon: Calendar },
        { id: 'top_rated' as CatalogTab, label: 'Top Rated', icon: Star },
        { id: 'trending' as CatalogTab, label: 'Trending', icon: Compass }
      ]
    : [
        { id: 'popular' as CatalogTab, label: 'Popular Movies', icon: Flame },
        { id: 'recent' as CatalogTab, label: 'Recent / In Theaters', icon: Calendar },
        { id: 'top_rated' as CatalogTab, label: 'Top Rated', icon: Star },
        { id: 'trending' as CatalogTab, label: 'Trending', icon: Compass }
      ];

  const categoryTitle = customTitle || (
    effectiveCategory === 'anime'
      ? 'Anime Universe'
      : effectiveCategory === 'kdrama'
      ? 'K-Drama Registry'
      : effectiveCategory === 'tv'
      ? 'TV Series & Shows'
      : 'Feature Films & Cinema'
  );

  const categorySubtitle = customSubtitle || (
    effectiveCategory === 'anime'
      ? 'TMDB anime discovery, TVDB & Xperience metadata, and live airing schedule'
      : effectiveCategory === 'kdrama'
      ? 'Popular Korean dramas, freshly broadcast episodes, and acclaimed cinema'
      : effectiveCategory === 'tv'
      ? 'Worldwide television broadcasts, streaming originals, and seasonal releases'
      : 'Worldwide box office hits, digital releases, and high-resolution cinema art'
  );

  const supportsTypeFilter = effectiveCategory === 'anime' || effectiveCategory === 'kdrama';
  const activeTabLabel = tabs.find(t => t.id === activeTab)?.label || categoryTitle;

  const heroSlides = useMemo<UnifiedHeroSlide[]>(() => {
    const out: UnifiedHeroSlide[] = [];
    for (const item of items) {
      if (!item.backdropUrl && !item.nativeBackdropUrl && !item.posterUrl) continue;
      out.push({
        media: item,
        listLabel: activeTabLabel,
        rankNumber: out.length + 1
      });
      if (out.length >= 10) break;
    }
    return out;
  }, [items, activeTabLabel]);

  const highlightRowItems = useMemo(() => {
    if (items.length <= 3) return [];
    return [...items]
      .sort((a, b) => (b.voteAverage || 0) - (a.voteAverage || 0))
      .slice(0, 14);
  }, [items]);

  return (
    <div className="flex flex-col bg-[#0b0c09] min-h-screen pb-16 w-full">
      {/* Full-Bleed Catalog Hero Showcase */}
      {isSecondaryHeroVisible && (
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
          ariaLabel={`${categoryTitle} Featured Showcase`}
          fallbackEyebrow={
            effectiveCategory === 'anime'
              ? 'Anime Catalog'
              : effectiveCategory === 'kdrama'
              ? 'K-Drama Catalog'
              : effectiveCategory === 'tv'
              ? 'Series Catalog'
              : 'Cinema Catalog'
          }
          fallbackTitle={categoryTitle}
          fallbackSubtitle={categorySubtitle}
          isLoading={isLoading && items.length === 0}
          topBarLeft={
            <nav
              aria-label="Catalog breadcrumb"
              className="inline-flex flex-wrap items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-xl hero-frosted-chip text-xs text-stone-300"
            >
              <button
                type="button"
                onClick={() => navigate('/discover')}
                className="hover:text-[var(--accent-pineapple)] transition-colors cursor-pointer font-medium whitespace-nowrap"
              >
                Discover
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
              <span className="text-white font-semibold whitespace-nowrap">{categoryTitle}</span>
            </nav>
          }
          topBarRight={
            <button
              type="button"
              onClick={() => setReloadNonce(n => n + 1)}
              disabled={isLoading}
              aria-label={`Refresh ${categoryTitle}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl hero-frosted-chip hover:bg-white/[0.14] text-xs font-semibold text-stone-200 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[var(--accent-pineapple)]' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          }
        />
      )}

      <div className="flex flex-col pt-5 sm:pt-6 px-3.5 sm:px-7 max-w-7xl mx-auto w-full">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 mb-6 border-b border-white/5 pb-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-amber-400 text-xs font-bold uppercase tracking-wider mb-1 font-mono">
              {effectiveCategory === 'movie' ? (
                <Film className="w-4 h-4" />
              ) : effectiveCategory === 'anime' ? (
                <Sparkles className="w-4 h-4" />
              ) : (
                <Tv className="w-4 h-4" />
              )}
              <span>{categoryTitle}</span>
              <span className="text-zinc-500">·</span>
              <span className="text-amber-300 flex items-center gap-1 font-mono text-[11px]">
                {effectiveCategory === 'anime' ? 'TMDB + AniList Catalog' : 'TMDB Catalog'}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl md:text-3xl font-extrabold font-display text-white tracking-tight">
              {activeTabLabel}
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
              {categorySubtitle}
            </p>
          </div>

          {/* Right Action Controls: Poster Shape + SubType filter (Series / Movie) */}
          <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
            {/* Sub-type filter for Anime & KDrama (All / Series / Movie) */}
            {supportsTypeFilter && (
              <div className="flex items-center gap-1 p-1 bg-[#151812] border border-white/10 rounded-xl">
                <span className="px-2 text-[10px] font-mono uppercase text-zinc-400 font-bold hidden sm:inline">
                  Type:
                </span>
                <button
                  onClick={() => setSubType('all')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                    subType === 'all'
                      ? 'bg-amber-400 text-black font-bold shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  All
                </button>
                <button
                  onClick={() => setSubType('series')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                    subType === 'series'
                      ? 'bg-amber-400 text-black font-bold shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Series
                </button>
                <button
                  onClick={() => setSubType('movie')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                    subType === 'movie'
                      ? 'bg-amber-400 text-black font-bold shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Movies
                </button>
              </div>
            )}

            {/* Aspect Ratio Switcher (Landscape vs Poster) */}
            <div className="flex items-center gap-1 p-1 bg-[#151812] border border-white/10 rounded-xl">
              <button
                onClick={() => setPosterShape('poster')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                  posterShape === 'poster'
                    ? 'bg-amber-400 text-black font-bold shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
                title="Standard 2:3 Vertical Posters"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Posters</span>
              </button>
              <button
                onClick={() => setPosterShape('landscape')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                  posterShape === 'landscape'
                    ? 'bg-amber-400 text-black font-bold shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
                title="Wide 16:9 Landscape Artwork"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Landscape</span>
              </button>
            </div>
          </div>
        </div>

        {/* Source Tabs: Popular, Airing Now, Recent, Top Rated, etc. */}
        <div className="flex items-center gap-1.5 p-1 bg-[#151812] border border-white/10 rounded-xl overflow-x-auto max-w-full">
          {tabs.map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id && selectedGenre === 'All';
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setSelectedGenre('All');
                  setActiveTab(tab.id);
                }}
                className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-amber-400 text-black font-bold shadow-sm'
                    : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-black' : 'text-zinc-400'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Dedicated Genre Pages Quick Launch Bar */}
        {(effectiveCategory === 'anime' || effectiveCategory === 'movie' || effectiveCategory === 'tv' || effectiveCategory === 'kdrama') && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => navigate('/genres')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400/15 text-amber-300 border border-amber-400/30 hover:bg-amber-400/25 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <span>All Genre Pages</span>
              <ArrowRight className="w-3 h-3" />
            </button>
            {(effectiveCategory === 'anime'
              ? ANIME_GENRES
              : effectiveCategory === 'kdrama'
              ? ['Romance', 'Thriller', 'Historical', 'Action', 'Comedy']
              : MAINSTREAM_GENRES
            )
              .filter(g => g !== 'All')
              .map(genre => {
                const slug = genre
                  .toLowerCase()
                  .replace(/^sci-fi$/, 'science-fiction')
                  .replace(/[^a-z0-9]+/g, '-')
                  .replace(/^-+|-+$/g, '');
                const targetUrl =
                  effectiveCategory === 'anime'
                    ? `/anime/genre/${encodeURIComponent(slug)}`
                    : effectiveCategory === 'kdrama'
                    ? `/genre/${encodeURIComponent(slug)}?type=tv`
                    : `/genre/${encodeURIComponent(slug)}?type=${effectiveCategory === 'movie' ? 'movie' : 'tv'}`;
                return (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => navigate(targetUrl)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border bg-[var(--bg-surface)] text-zinc-300 border-white/[0.08] hover:border-amber-400/40 hover:text-white"
                  >
                    {genre}
                  </button>
                );
              })}
          </div>
        )}
      </div>

      {/* Featured Horizontal Highlights Row */}
      {highlightRowItems.length > 0 && !isLoading && (
        <div className="-mx-3.5 sm:-mx-7 mb-6">
          <MediaRow
            title={`Top Rated Highlights · ${activeTabLabel}`}
            subtitle={`${highlightRowItems.length} featured titles`}
            items={highlightRowItems}
            trackingMap={trackingMap}
            aspectRatio={posterShape === 'landscape' ? 'backdrop' : 'poster'}
            onSelect={onSelectMedia}
            onQuickAction={onQuickAction}
            onOpenNuvio={onOpenNuvio}
            onSeeMore={() => {
              navigate(`/see-all/collection/highlights-${encodeURIComponent(`${effectiveCategory}-${activeTab}`)}`, {
                state: {
                  title: `Top Rated Highlights · ${activeTabLabel}`,
                  subtitle: `${highlightRowItems.length} featured titles`,
                  items: highlightRowItems,
                  backTo: window.location.pathname
                }
              });
            }}
          />
        </div>
      )}

      {/* Catalog Browse Summary Strip */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-400 border-b border-white/[0.06] pb-3">
        <div className="flex items-center gap-2 font-mono">
          <span className="font-semibold text-amber-300">{activeTabLabel}</span>
          {supportsTypeFilter && subType !== 'all' && (
            <>
              <span aria-hidden="true">·</span>
              <span>{subType === 'series' ? 'Series only' : 'Movies only'}</span>
            </>
          )}
        </div>
        <div className="text-[11px] font-mono text-zinc-400 tabular-nums">
          {visibleItems.length}{hasRemainingBeyondCap ? ` (capped at ${SEE_ALL_SANE_CAP})` : ''} titles loaded
        </div>
      </div>

      {/* Grid of Titles */}
      {isLoading ? (
        <div className={
          posterShape === 'landscape'
            ? 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4'
            : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4'
        }>
          {Array.from({ length: 12 }).map((_, i) => (
            <div
              key={i}
              className={`rounded-xl bg-[var(--bg-surface)] border border-white/5 animate-pulse ${
                posterShape === 'landscape' ? 'aspect-video' : 'aspect-[2/3]'
              }`}
            />
          ))}
        </div>
      ) : visibleItems.length > 0 ? (
        <div className={
          posterShape === 'landscape'
            ? 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4'
            : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4'
        }>
          {visibleItems.map(media => {
            const tracking = trackingMap[media.id];
            const tmdbLandscapeSrc = getTmdbPosterForOrientation(media, 'landscape');
            const customLandscape = isCustom
              ? buildPosterFromPattern(pattern, media, 'landscape')
              : null;
            const landscapeSrc = customLandscape
              ? withPosterRefreshParam(customLandscape, posterRefreshToken)
              : tmdbLandscapeSrc;
            const posterSrc = media.posterUrl || media.backdropUrl || '';

            if (posterShape === 'landscape') {
              return (
                <PosterGlowFrame
                  key={media.id}
                  src={landscapeSrc}
                  fallbackSrc={tmdbLandscapeSrc}
                  onClick={() => onSelectMedia(media)}
                  className="group relative flex flex-col rounded-2xl overflow-hidden bg-black/40 hover:-translate-y-1 cursor-pointer"
                >
                  {/* Landscape Image */}
                  <div className="relative aspect-video w-full overflow-hidden bg-zinc-900">
                    <MediaImage
                      src={landscapeSrc}
                      fallbackSrc={tmdbLandscapeSrc}
                      alt={media.title}
                      aspectRatio="backdrop"
                      mediaId={media.id}
                      tmdbId={media.tmdbId}
                      imdbId={media.imdbId}
                      mediaType={media.mediaType}
                      title={media.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />

                    {/* Rating Badge */}
                    {media.voteAverage > 0 && (
                      <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-lg bg-black/75 backdrop-blur-md border border-white/10 text-amber-300 text-xs font-mono font-bold flex items-center gap-1">
                        <Star className="w-3 h-3 fill-current" />
                        <span>{media.voteAverage.toFixed(1)}</span>
                      </div>
                    )}

                    {/* Watched Badge */}
                    {tracking?.status === 'watched' && (
                      <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-lg bg-emerald-500/80 backdrop-blur-md text-black text-xs font-bold flex items-center gap-1">
                        <Check className="w-3 h-3 stroke-[3]" />
                        <span>Watched</span>
                      </div>
                    )}

                    {/* Title in Overlay */}
                    <div className="absolute bottom-2.5 left-3 right-3">
                      <h3 className="text-sm font-bold font-display text-white group-hover:text-amber-300 transition-colors truncate">
                        {media.title}
                      </h3>
                      <div className="flex items-center gap-2 text-[11px] text-zinc-400 font-mono mt-0.5">
                        <span className="uppercase text-amber-400/90 font-bold">{media.mediaType}</span>
                        {media.year && <span>• {media.year}</span>}
                        {media.genres && media.genres.length > 0 && (
                          <span className="truncate">• {media.genres[0]}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Synopsis Bar */}
                  <div className="p-3 bg-[var(--bg-surface)] border-t border-white/5 flex items-center justify-between text-xs text-zinc-400">
                    <p className="line-clamp-1 text-zinc-400 text-[11px]">
                      {media.overview || 'Click to view synopsis, details, and open in Nuvio companion.'}
                    </p>
                    <div className="flex items-center gap-2 shrink-0 ml-2">
                      {onOpenNuvio && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenNuvio(media);
                          }}
                          className="px-2.5 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-black text-[10px] font-bold flex items-center gap-1 shadow-sm transition-all active:scale-95"
                          title="Open in Nuvio Companion APK"
                        >
                          <Smartphone className="w-3 h-3 stroke-[2.5]" />
                          <span>Nuvio</span>
                        </button>
                      )}
                      <span className="text-zinc-300 font-bold group-hover:translate-x-0.5 transition-transform text-[11px]">
                        Details ›
                      </span>
                    </div>
                  </div>
                </PosterGlowFrame>
              );
            }

            return (
              <MediaCard
                key={media.id}
                media={{
                  ...media,
                  posterUrl: posterSrc
                }}
                tracking={tracking}
                aspectRatio="poster"
                layout="grid"
                onSelect={onSelectMedia}
                onQuickAction={onQuickAction}
                onOpenNuvio={onOpenNuvio}
              />
            );
          })}
        </div>
      ) : (
        <div className="py-16 px-4 text-center rounded-2xl bg-[var(--bg-surface)] border border-white/10 flex flex-col items-center justify-center gap-3">
          <p className="text-sm font-semibold text-zinc-300">
            {loadError || 'No titles found for this category.'}
          </p>
          <button
            type="button"
            onClick={() => setReloadNonce(n => n + 1)}
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Infinite Scroll Anchor & 200-Cap Patience Gate */}
      <div ref={observerTarget} className="py-8 flex flex-col items-center justify-center">
        {isLoadingMore ? (
          <div className="flex items-center gap-2 text-xs text-amber-400 font-semibold py-4">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>Loading page {page + 1}...</span>
          </div>
        ) : hasRemainingBeyondCap ? (
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface-elevated)]/95 border border-white/[0.12] px-5 py-4 text-center flex flex-col items-center gap-3 shadow-xl">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-amber-300 font-bold">
              <Clock className="w-4 h-4 shrink-0" />
              <span>200-Title Cap Reached</span>
            </div>
            {isWaitingCooldown && cooldownSeconds !== null ? (
              <>
                <p className="text-xs sm:text-sm text-zinc-200 tabular-nums">
                  Hold tight — loading remaining titles in{' '}
                  <span className="font-mono font-extrabold text-amber-300">{cooldownSeconds}s</span>
                </p>
                <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all duration-1000 ease-linear"
                    style={{
                      width: `${Math.min(100, Math.round(((waitDuration - cooldownSeconds) / waitDuration) * 100))}%`
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={cancelInsaneWait}
                  className="text-xs text-zinc-400 hover:text-white underline underline-offset-4 cursor-pointer"
                >
                  Cancel wait
                </button>
              </>
            ) : (
              <>
                <p className="text-xs sm:text-sm text-zinc-300">
                  Catalog stops at {SEE_ALL_SANE_CAP} titles by default. Wait {waitDuration}s to unlock the remaining catalog.
                </p>
                <button
                  type="button"
                  onClick={startInsaneWait}
                  className="px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-extrabold transition-colors cursor-pointer"
                >
                  Wait {waitDuration}s & Load Remaining
                </button>
              </>
            )}
          </div>
        ) : hasMore && visibleItems.length > 0 ? (
          <button
            onClick={() => handleLoadMore()}
            className="px-6 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white border border-white/10 text-xs font-bold transition-all cursor-pointer flex items-center gap-2"
          >
            <span>Load More Titles</span>
            <span className="font-mono text-zinc-500">(Page {page + 1})</span>
          </button>
        ) : visibleItems.length > 0 ? (
          <div className="text-xs text-zinc-500 font-mono py-4">
            End of catalog • All {visibleItems.length} titles loaded
          </div>
        ) : null}
      </div>
      </div>
    </div>
  );
};
