import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { ArrowLeft, ExternalLink, RefreshCw, Clock, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  GenreScopeMode,
  GenreSectionKey,
  GenreSeeAllResponse,
  GenreSortKey,
  NormalizedMediaStub,
  TrackingRecord
} from '../types/index.js';
import { api } from '../services/api.js';
import { MediaCard } from '../components/media/MediaCard.js';
import { useRouter } from '../router/index.js';
import { SEE_ALL_SANE_CAP, useSeeAllCap } from '../hooks/useSeeAllCap.js';
import { usePosterOrientation } from '../hooks/usePosterUrlPattern.js';

const GENRE_SHELF_CHUNK_SIZE = 12;

interface GenreHorizontalShelfProps {
  label?: string;
  startIndex: number;
  items: NormalizedMediaStub[];
  orientation: 'portrait' | 'landscape';
  showRank: boolean;
  rankingSource?: string;
  section: GenreSectionKey;
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

const GenreHorizontalShelf: React.FC<GenreHorizontalShelfProps> = ({
  label,
  startIndex,
  items,
  orientation,
  showRank,
  rankingSource,
  section,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const rowRef = useRef<HTMLDivElement>(null);

  const scrollRow = (dir: 'left' | 'right') => {
    const el = rowRef.current;
    if (!el) return;
    const distance = Math.max(280, el.clientWidth * 0.8);
    el.scrollBy({ left: dir === 'left' ? -distance : distance, behavior: 'smooth' });
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        {label ? (
          <span className="text-xs font-mono font-semibold uppercase tracking-wider text-zinc-400 tabular-nums">
            {label}
          </span>
        ) : (
          <span />
        )}
        <div className="hidden sm:flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => scrollRow('left')}
            aria-label="Scroll row left"
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-zinc-200 flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollRow('right')}
            aria-label="Scroll row right"
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-zinc-200 flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        ref={rowRef}
        className="flex items-stretch gap-3 sm:gap-4 overflow-x-auto no-scrollbar scroll-smooth pb-2"
      >
        {items.map((media, idx) => (
          <div
            key={`${section}:${media.id}`}
            className={`flex-none flex flex-col ${
              orientation === 'landscape'
                ? 'w-[228px] sm:w-[264px] md:w-[300px]'
                : 'w-[144px] sm:w-[164px] md:w-[184px]'
            }`}
          >
            {showRank && (
              <div className="flex items-center justify-between mb-1.5 text-xs font-mono tabular-nums">
                <span className="text-amber-400 font-bold">
                  #{String(media.rank || startIndex + idx + 1).padStart(2, '0')}
                </span>
                <span className="text-zinc-500">
                  {rankingSource === 'mdblist' || rankingSource === 'trakt'
                    ? 'MDBList'
                    : 'TMDB Discovery'}
                </span>
              </div>
            )}
            <MediaCard
              media={media}
              tracking={trackingMap[media.id]}
              aspectRatio={orientation === 'landscape' ? 'backdrop' : 'poster'}
              layout="row"
              onSelect={onSelectMedia}
              onQuickAction={onQuickAction}
              onOpenNuvio={onOpenNuvio}
            />
          </div>
        ))}
      </div>
    </div>
  );
};

interface GenreSeeAllViewProps {
  genreSlug: string;
  initialScope?: GenreScopeMode;
  initialSection?: GenreSectionKey;
  initialMediaType?: 'all' | 'movie' | 'tv';
  initialSort?: GenreSortKey;
  initialCollectionId?: string;
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

export const GenreSeeAllView: React.FC<GenreSeeAllViewProps> = ({
  genreSlug,
  initialScope,
  initialSection = 'top10',
  initialMediaType,
  initialSort,
  initialCollectionId,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const { navigate } = useRouter();
  const orientation = usePosterOrientation();
  const [section] = useState<GenreSectionKey>(initialSection);
  const [scope, setScope] = useState<GenreScopeMode | undefined>(initialScope);
  const [mediaType, setMediaType] = useState<'all' | 'movie' | 'tv'>(
    initialMediaType || (initialScope === 'anime' ? 'tv' : 'all')
  );
  const [sort, setSort] = useState<GenreSortKey>(initialSort || 'popularity.desc');
  const [collectionId, setCollectionId] = useState<string | undefined>(initialCollectionId);

  // Read preserved MDBList filter query parameters from current URL
  const urlFilters = (() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const minRating = sp.get('minRating') ? parseFloat(sp.get('minRating')!) : undefined;
      const minYear = sp.get('minYear') ? parseInt(sp.get('minYear')!, 10) : undefined;
      const maxYear = sp.get('maxYear') ? parseInt(sp.get('maxYear')!, 10) : undefined;
      const subGenre = sp.get('subGenre') || undefined;
      return {
        minRating: Number.isFinite(minRating) && (minRating as number) > 0 ? minRating : undefined,
        minYear: Number.isFinite(minYear) && (minYear as number) >= 1900 ? minYear : undefined,
        maxYear: Number.isFinite(maxYear) && (maxYear as number) >= 1900 ? maxYear : undefined,
        subGenre
      };
    } catch {
      return {};
    }
  })();

  const [meta, setMeta] = useState<GenreSeeAllResponse | null>(null);
  const [items, setItems] = useState<NormalizedMediaStub[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const observerTarget = useRef<HTMLDivElement | null>(null);
  const unlockedRemainingRef = useRef(false);

  // Sync URL query params so full genre context is always preserved on refresh or back/forward
  const syncContextualUrl = useCallback(
    (next: {
      section: GenreSectionKey;
      scope: GenreScopeMode;
      mediaType: 'all' | 'movie' | 'tv';
      sort: GenreSortKey;
      collectionId?: string;
    }) => {
      const params = new URLSearchParams();
      params.set('section', next.section);
      params.set('scope', next.scope);
      params.set('type', next.mediaType);
      params.set('source', meta?.rankingSource || 'tmdb');
      params.set('sort', next.sort);
      if (next.collectionId) params.set('collectionId', next.collectionId);
      if (urlFilters.minRating) params.set('minRating', String(urlFilters.minRating));
      if (urlFilters.minYear) params.set('minYear', String(urlFilters.minYear));
      if (urlFilters.maxYear) params.set('maxYear', String(urlFilters.maxYear));
      if (urlFilters.subGenre) params.set('subGenre', urlFilters.subGenre);
      const basePath =
        next.scope === 'anime'
          ? `/anime/genre/${encodeURIComponent(genreSlug)}/see-all`
          : `/genre/${encodeURIComponent(genreSlug)}/see-all`;
      navigate(`${basePath}?${params.toString()}`, { replace: true });
    },
    [genreSlug, navigate, meta?.rankingSource, urlFilters.minRating, urlFilters.minYear, urlFilters.maxYear, urlFilters.subGenre]
  );

  // Initial page load
  useEffect(() => {
    let mounted = true;
    setIsLoading(true);
    setError(null);
    setPage(1);

    api
      .getGenreSectionCatalog(genreSlug, {
        section,
        scope,
        mediaType,
        sort,
        collectionId,
        page: 1,
        pageSize: 20,
        ...urlFilters
      })
      .then(res => {
        if (!mounted) return;
        setMeta(res);
        setScope(res.scope);
        setItems(res.items || []);
        setHasMore(res.hasMore);
        setIsLoading(false);
      })
      .catch(err => {
        if (!mounted) return;
        setError(err?.message || 'Failed to load contextual catalog');
        setIsLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [genreSlug, section, scope, mediaType, sort, collectionId, urlFilters.minRating, urlFilters.minYear, urlFilters.maxYear, urlFilters.subGenre]);

  const handleLoadMore = useCallback(async (forceUnlock = false) => {
    if (isLoading || isLoadingMore || !hasMore) return;
    if (!forceUnlock && !unlockedRemainingRef.current && items.length >= SEE_ALL_SANE_CAP) {
      return;
    }
    setIsLoadingMore(true);
    const nextPage = page + 1;
    try {
      const res = await api.getGenreSectionCatalog(genreSlug, {
        section,
        scope,
        mediaType,
        sort,
        collectionId,
        page: nextPage,
        pageSize: 20,
        ...urlFilters
      });
      if (res.items && res.items.length > 0) {
        setItems(prev => {
          const seen = new Set(prev.map(p => p.id));
          return [...prev, ...res.items.filter(p => !seen.has(p.id))];
        });
        setPage(nextPage);
        setHasMore(res.hasMore);
      } else {
        setHasMore(false);
      }
    } catch (err) {
      console.warn('[GenreSeeAll] Pagination error:', err);
      setHasMore(false);
    } finally {
      setIsLoadingMore(false);
    }
  }, [genreSlug, section, scope, mediaType, sort, collectionId, page, isLoading, isLoadingMore, hasMore, items.length, urlFilters.minRating, urlFilters.minYear, urlFilters.maxYear, urlFilters.subGenre]);

  const capResetKey = `${genreSlug}:${section}:${scope || ''}:${mediaType}:${sort}:${collectionId || ''}`;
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
    return () => observer.disconnect();
  }, [
    handleLoadMore,
    hasMore,
    isLoadingMore,
    isLoading,
    isAtCap,
    unlockedRemaining,
    hasRemainingBeyondCap,
    isWaitingCooldown,
    startInsaneWait
  ]);

  const effectiveScope: GenreScopeMode = meta?.scope || scope || 'general';
  const parentGenrePath =
    effectiveScope === 'anime'
      ? `/anime/genre/${encodeURIComponent(genreSlug)}`
      : `/genre/${encodeURIComponent(genreSlug)}`;

  const handleTypeChange = (nextType: 'all' | 'movie' | 'tv') => {
    setMediaType(nextType);
    syncContextualUrl({ section, scope: effectiveScope, mediaType: nextType, sort, collectionId });
  };

  const handleSortChange = (nextSort: GenreSortKey) => {
    const nextSection: GenreSectionKey = section;
    setSort(nextSort);
    setCollectionId(nextSection === 'collection' ? collectionId : undefined);
    syncContextualUrl({
      section: nextSection,
      scope: effectiveScope,
      mediaType,
      sort: nextSort,
      collectionId: nextSection === 'collection' ? collectionId : undefined
    });
  };

  const sectionLabel =
    section === 'top10'
      ? 'Top 10'
      : section === 'trending'
      ? 'Trending'
      : section === 'popular'
      ? 'Popular'
      : section === 'recent'
      ? 'Recently Released'
      : section === 'airing'
      ? 'Currently Airing'
      : section === 'collection'
      ? meta?.sectionTitle || 'Collection'
      : 'Complete Catalog';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6 w-full">


      {/* Header + Preserved Context Metadata */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-white/[0.07] mb-6">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => navigate(parentGenrePath)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white transition-colors mb-3 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to {meta?.genre.name || genreSlug} Page</span>
          </button>

          <h1 className="text-2xl sm:text-4xl font-extrabold font-display text-white tracking-tight [text-wrap:balance]">
            {meta?.sectionTitle || `${genreSlug} — ${sectionLabel}`}
          </h1>

          {/* Preserved Context Metadata (Unboxed typography with separators) */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-400 mt-2">
            {meta?.genre.classificationLabel && (
              <span className="text-zinc-200 font-medium">{meta.genre.classificationLabel}</span>
            )}
            <span aria-hidden="true">·</span>
            <span>
              Source:{' '}
              <strong className="text-zinc-100 font-semibold">
                {meta?.rankingSource === 'mdblist' || meta?.rankingSource === 'trakt'
                  ? 'MDBList Curated'
                  : 'TMDB Discovery'}
              </strong>
            </span>
            {meta?.listSlug && meta.listUrl && (
              <>
                <span aria-hidden="true">·</span>
                <a
                  href={meta.listUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-amber-400 hover:text-amber-300 transition-colors"
                >
                  <span>{meta.listSlug}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </>
            )}
            {meta?.totalItems !== null && meta?.totalItems !== undefined && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{meta.totalItems} ranked titles</span>
              </>
            )}
          </div>
        </div>

        {/* Interactive Contextual Filters (Never drops Genre ID / Scope) */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-[#131510] border border-white/[0.08] rounded-xl">
            {(['all', 'movie', 'tv'] as const).map(t => (
              <button
                key={t}
                type="button"
                onClick={() => handleTypeChange(t)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mediaType === t ? 'bg-white text-zinc-950' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {t === 'all' ? 'All' : t === 'movie' ? 'Movies' : 'Series'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#131510] border border-white/[0.08] rounded-xl">
            {(
              [
                { id: 'mdblist_rank', label: 'Rank' },
                { id: 'popularity.desc', label: 'Popular' },
                { id: 'vote_average.desc', label: 'IMDb' },
                { id: 'mdblist_score', label: 'Score' },
                { id: 'release_date.desc', label: 'Newest' }
              ] as const
            ).map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSortChange(opt.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  sort === opt.id ? 'bg-amber-400 text-zinc-950 font-bold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Results Horizontal Shelves */}
      {isLoading ? (
        <div className="space-y-6">
          {[0, 1].map(rowIdx => (
            <div key={rowIdx} className="flex gap-3 sm:gap-4 overflow-x-auto no-scrollbar pb-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className={`flex-none ${
                    orientation === 'landscape'
                      ? 'w-[228px] sm:w-[264px] md:w-[300px] aspect-video'
                      : 'w-[144px] sm:w-[164px] md:w-[184px] aspect-[2/3]'
                  } rounded-xl bg-[#131510] border border-white/[0.06] animate-pulse`}
                />
              ))}
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="py-16 text-center text-sm text-zinc-300 bg-[#131510] rounded-2xl border border-amber-500/25">
          {error}
        </div>
      ) : visibleItems.length > 0 ? (
        <>
          <div className="space-y-6">
            {Array.from({ length: Math.ceil(visibleItems.length / GENRE_SHELF_CHUNK_SIZE) }).map((_, shelfIdx) => {
              const startIndex = shelfIdx * GENRE_SHELF_CHUNK_SIZE;
              const shelfItems = visibleItems.slice(startIndex, startIndex + GENRE_SHELF_CHUNK_SIZE);
              const totalShelves = Math.ceil(visibleItems.length / GENRE_SHELF_CHUNK_SIZE);
              return (
                <GenreHorizontalShelf
                  key={`genre-shelf-${shelfIdx}`}
                  label={
                    totalShelves > 1
                      ? `Row ${shelfIdx + 1} · Titles ${startIndex + 1}–${startIndex + shelfItems.length}`
                      : undefined
                  }
                  startIndex={startIndex}
                  items={shelfItems}
                  orientation={orientation}
                  showRank={Boolean(meta?.rankingSource === 'mdblist' || meta?.rankingSource === 'trakt' || section === 'top10')}
                  rankingSource={meta?.rankingSource}
                  section={section}
                  trackingMap={trackingMap}
                  onSelectMedia={onSelectMedia}
                  onQuickAction={onQuickAction}
                  onOpenNuvio={onOpenNuvio}
                />
              );
            })}
          </div>

          {/* Continuous Infinite Scroll & 200-Cap Patience Gate */}
          <div ref={observerTarget} className="py-10 flex flex-col items-center justify-center">
            {isLoadingMore ? (
              <div className="flex items-center gap-2 text-xs text-zinc-300 font-medium">
                <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
                <span className="tabular-nums">Loading page {page + 1}...</span>
              </div>
            ) : hasRemainingBeyondCap ? (
              <div className="w-full max-w-md rounded-2xl bg-[#131510]/90 border border-white/[0.12] px-5 py-4 text-center flex flex-col items-center gap-3 shadow-xl">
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
                      See All stops at {SEE_ALL_SANE_CAP} titles by default. Wait {waitDuration}s to unlock the remaining catalog.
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
            ) : hasMore ? (
              <button
                type="button"
                onClick={() => handleLoadMore()}
                className="px-6 py-2.5 rounded-xl bg-[#131510] hover:bg-[#1e2218] border border-white/[0.1] text-xs font-semibold text-zinc-200 hover:text-white transition-colors cursor-pointer"
              >
                Load More (Page {page + 1})
              </button>
            ) : (
              <p className="text-xs text-zinc-500 tabular-nums">
                All {visibleItems.length} titles loaded
              </p>
            )}
          </div>
        </>
      ) : (
        <div className="py-16 text-center text-sm text-zinc-400 bg-[#131510] rounded-2xl border border-white/[0.06]">
          No titles found for this selection.
        </div>
      )}
    </div>
  );
};
