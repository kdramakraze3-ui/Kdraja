import React, { useRef, useEffect } from 'react';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord } from '../../types/index.js';
import { MediaCard } from './MediaCard.js';
import { usePosterOrientation } from '../../hooks/usePosterUrlPattern.js';
import { CatalogSortSelect } from '../common/CatalogSortSelect.js';
import { SortOption } from '../../utils/catalogSort.js';

interface MediaRowProps {
  title: string;
  subtitle?: string;
  items: NormalizedMediaStub[];
  trackingMap: Record<string, TrackingRecord>;
  aspectRatio?: 'poster' | 'backdrop';
  onSelect: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  isLoading?: boolean;
  onSeeMore?: () => void;
  onLoadMore?: () => void;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  onPosterHover?: (posterUrl: string, fallbackUrl?: string) => void;
  onPosterLeave?: () => void;
  sort?: SortOption;
  onSortChange?: (sort: SortOption) => void;
}

export const MediaRow: React.FC<MediaRowProps> = ({
  title,
  subtitle,
  items,
  trackingMap,
  aspectRatio,
  onSelect,
  onQuickAction,
  isLoading = false,
  onSeeMore,
  onLoadMore,
  hasMore = false,
  isLoadingMore = false,
  onOpenNuvio,
  onPosterHover,
  onPosterLeave,
  sort,
  onSortChange
}) => {
  const rowRef = useRef<HTMLDivElement>(null);
  const orientation = usePosterOrientation();
  const isLandscape = aspectRatio ? aspectRatio === 'backdrop' : orientation === 'landscape';

  const scroll = (direction: 'left' | 'right') => {
    if (!rowRef.current) return;
    const scrollAmount = rowRef.current.clientWidth * 0.75;
    rowRef.current.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth'
    });

    if (direction === 'right' && onLoadMore && hasMore && !isLoadingMore) {
      const { scrollLeft, scrollWidth, clientWidth } = rowRef.current;
      if (scrollLeft + clientWidth + scrollAmount >= scrollWidth - 200) {
        onLoadMore();
      }
    }
  };

  // Scroll listener for infinite pagination
  useEffect(() => {
    const el = rowRef.current;
    if (!el || !onLoadMore || !hasMore) return;

    const onScroll = () => {
      if (isLoadingMore) return;
      if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 350) {
        onLoadMore();
      }
    };

    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [onLoadMore, hasMore, isLoadingMore]);

  // Reset horizontal scroll position when catalog sort option changes
  useEffect(() => {
    if (sort !== undefined && rowRef.current) {
      rowRef.current.scrollTo({ left: 0, behavior: 'smooth' });
    }
  }, [sort]);

  if (!isLoading && items.length === 0) {
    return null; // Don't show empty rows
  }

  const seenIds = new Set<string>();
  const uniqueItems = items.filter(m => {
    if (!m?.id || seenIds.has(m.id)) return false;
    seenIds.add(m.id);
    return true;
  });
  const previewItems = onSeeMore ? uniqueItems.slice(0, 20) : uniqueItems;

  return (
    <div className="relative z-0 isolate py-3 sm:py-3.5 px-3.5 sm:px-7 group">
      {/* Row Header */}
      {(title || subtitle || onSortChange || onSeeMore) && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 mb-2 sm:mb-2.5">
          <div className="flex items-baseline gap-2.5 sm:gap-3 min-w-0 flex-1">
            {title && (
              <h2 className="text-base sm:text-xl font-bold font-display text-white tracking-tight truncate">
                {title}
              </h2>
            )}
            {subtitle && (
              <span className="text-xs sm:text-sm text-zinc-400 font-normal hidden sm:inline truncate">
                {subtitle}
              </span>
            )}
          </div>

          {(onSortChange || onSeeMore) && (
            <div className="flex items-center gap-3 shrink-0">
              {onSortChange && (
                <CatalogSortSelect
                  value={sort || 'default'}
                  onChange={onSortChange}
                  catalogLabel={title}
                />
              )}

              {onSeeMore && (
                <button
                  type="button"
                  onClick={onSeeMore}
                  className="flex items-center gap-1 text-xs font-semibold text-zinc-300 hover:text-white transition-colors cursor-pointer group/more shrink-0 whitespace-nowrap"
                >
                  <span>See all</span>
                  <span className="text-zinc-200 group-hover/more:translate-x-0.5 transition-transform">›</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Row Container with Navigation Arrows */}
      <div className="relative">
        {/* Left Arrow Button */}
        <button
          type="button"
          onClick={() => scroll('left')}
          aria-label="Scroll left"
          className="hidden sm:flex absolute left-0 top-0 bottom-0 z-30 w-10 sm:w-12 row-fade-left items-center justify-center text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-200 hover:text-white cursor-pointer disabled:pointer-events-none"
        >
          <ChevronLeft className="w-8 h-8 drop-shadow-lg" />
        </button>

        {/* Scrollable Track */}
        <div
          ref={rowRef}
          className="flex items-stretch gap-3 sm:gap-4 overflow-x-auto no-scrollbar scroll-smooth py-3 sm:py-3.5 px-1.5"
        >
          {isLoading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className={`flex-none ${
                  isLandscape
                    ? 'w-[228px] sm:w-[264px] md:w-[300px]'
                    : 'w-[144px] sm:w-[172px] md:w-[196px]'
                } rounded-xl sm:rounded-2xl bg-white/[0.03] border border-white/[0.06] overflow-hidden flex flex-col justify-between`}
              >
                <div className={`w-full ${isLandscape ? 'aspect-video' : 'aspect-[2/3]'} bg-white/[0.05] animate-pulse`} />
              </div>
            ))
          ) : (
            <>
              {previewItems.map(media => (
                <MediaCard
                  key={media.id}
                  media={media}
                  tracking={trackingMap[media.id]}
                  aspectRatio={isLandscape ? 'backdrop' : 'poster'}
                  layout="row"
                  onSelect={onSelect}
                  onQuickAction={onQuickAction}
                  onOpenNuvio={onOpenNuvio}
                  onPosterHover={onPosterHover}
                  onPosterLeave={onPosterLeave}
                />
              ))}

              {/* End-of-row See All card for unlimited browsing */}
              {onSeeMore && (uniqueItems.length >= 12 || hasMore) ? (
                <button
                  type="button"
                  onClick={onSeeMore}
                  className={`flex-none ${
                    isLandscape
                      ? 'w-[220px] sm:w-[256px] md:w-[288px] aspect-video'
                      : 'w-[132px] sm:w-[152px] md:w-[172px] aspect-[2/3]'
                  } rounded-xl sm:rounded-2xl bg-white/[0.03] border border-white/[0.08] hover:border-white/40 flex flex-col items-center justify-center gap-2 p-4 text-center cursor-pointer transition-all hover:bg-white/[0.07] select-none`}
                >
                  <div className="w-10 h-10 rounded-full bg-white/[0.1] border border-white/25 flex items-center justify-center text-white shadow-sm">
                    <ChevronRight className="w-5 h-5 ml-0.5" />
                  </div>
                  <span className="text-xs font-bold text-[#fafaf5] whitespace-nowrap">See All</span>
                  <span className="text-[10px] text-zinc-400 font-mono">Browse all</span>
                </button>
              ) : (
                hasMore &&
                onLoadMore && (
                  <button
                    type="button"
                    onClick={() => onLoadMore()}
                    disabled={isLoadingMore}
                    className={`flex-none ${
                      isLandscape
                        ? 'w-[220px] sm:w-[256px] md:w-[288px] aspect-video'
                        : 'w-[132px] sm:w-[152px] md:w-[172px] aspect-[2/3]'
                    } rounded-xl sm:rounded-2xl bg-white/[0.03] border border-white/[0.08] hover:border-white/40 flex flex-col items-center justify-center gap-2 p-4 text-center cursor-pointer transition-all hover:bg-white/[0.07] select-none disabled:opacity-60`}
                  >
                    {isLoadingMore ? (
                      <>
                        <Loader2 className="w-6 h-6 text-white animate-spin" />
                        <span className="text-[11px] font-mono text-zinc-400">Loading...</span>
                      </>
                    ) : (
                      <>
                        <div className="w-10 h-10 rounded-full bg-white/[0.1] border border-white/25 flex items-center justify-center text-white shadow-sm">
                          <ChevronRight className="w-5 h-5 ml-0.5" />
                        </div>
                        <span className="text-xs font-bold text-[#fafaf5]">Load More</span>
                        <span className="text-[10px] text-zinc-500 font-mono">Next page</span>
                      </>
                    )}
                  </button>
                )
              )}
            </>
          )}
        </div>

        {/* Right Arrow Button */}
        <button
          type="button"
          onClick={() => scroll('right')}
          aria-label="Scroll right"
          className="absolute right-0 top-0 bottom-0 z-30 w-10 sm:w-12 row-fade-right flex items-center justify-center text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-200 hover:text-white cursor-pointer"
        >
          <ChevronRight className="w-8 h-8 drop-shadow-lg" />
        </button>
      </div>
    </div>
  );
};
