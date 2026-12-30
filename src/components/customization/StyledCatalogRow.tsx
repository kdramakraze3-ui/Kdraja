import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Play, Star, Pin, Loader2 } from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord } from '../../types/index.js';
import { RowConfig } from '../../types/layoutConfig.js';
import { MediaRow } from '../media/MediaRow.js';
import { MediaCard } from '../media/MediaCard.js';
import { CatalogSortSelect } from '../common/CatalogSortSelect.js';
import { SortOption } from '../../utils/catalogSort.js';
import { usePosterOrientation } from '../../hooks/usePosterUrlPattern.js';
import { getMediaGridClassName } from '../../utils/posterPattern.js';
import { withPosterRefreshParam } from '../../services/api.js';
import { usePosterRefreshToken, useStagnantPosterRetry } from '../../hooks/usePosterRefreshToken.js';

interface StyledCatalogRowProps {
  config: RowConfig;
  items: NormalizedMediaStub[];
  trackingMap: Record<string, TrackingRecord>;
  isLoading?: boolean;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  sort?: SortOption;
  onSortChange?: (sort: SortOption) => void;
  onSelect: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  onLoadMore?: () => void;
  onSeeMore?: () => void;
}

export const StyledCatalogRow: React.FC<StyledCatalogRowProps> = ({
  config,
  items,
  trackingMap,
  isLoading = false,
  hasMore = false,
  isLoadingMore = false,
  sort,
  onSortChange,
  onSelect,
  onQuickAction,
  onOpenNuvio,
  onLoadMore,
  onSeeMore
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const orientation = usePosterOrientation();
  const isLandscape = orientation === 'landscape';
  const globalAspect: 'backdrop' | 'poster' = isLandscape ? 'backdrop' : 'poster';
  const posterRefreshToken = usePosterRefreshToken();
  const [spotlightNonce, setSpotlightNonce] = useState('');
  const [spotlightImgFailed, setSpotlightImgFailed] = useState(false);

  const effectiveToken = spotlightNonce
    ? `${posterRefreshToken}-${spotlightNonce}`
    : posterRefreshToken;

  useEffect(() => {
    setSpotlightImgFailed(false);
  }, [effectiveToken, items[0]?.id]);

  const handleSpotlightRetry = useCallback((nonce: string) => {
    setSpotlightImgFailed(false);
    setSpotlightNonce(nonce);
  }, []);

  useStagnantPosterRetry(
    spotlightImgFailed,
    handleSpotlightRetry,
    `${items[0]?.id || ''}|${posterRefreshToken}`
  );

  if (!isLoading && items.length === 0) {
    return null;
  }

  const seenRowItemIds = new Set<string>();
  const uniqueItems = items.filter(m => {
    if (!m?.id || seenRowItemIds.has(m.id)) return false;
    seenRowItemIds.add(m.id);
    return true;
  });
  const cappedItems = uniqueItems.slice(0, Math.max(4, config.visibleCount || 20));
  const densityPadding =
    config.density === 'compact'
      ? 'py-2'
      : config.density === 'spacious'
      ? 'py-5 sm:py-6'
      : 'py-3 sm:py-3.5';

  const featuredWrapperClass = config.featured
    ? 'rounded-2xl sm:rounded-3xl bg-gradient-to-r from-white/[0.045] via-transparent to-transparent border border-white/15 mx-2 sm:mx-5 my-1.5'
    : '';

  // Standard landscape or poster rows always obey the global Settings Poster Orientation
  if (config.cardStyle === 'landscape' || config.cardStyle === 'poster') {
    return (
      <div className={`${featuredWrapperClass} ${config.density !== 'comfortable' ? densityPadding : ''}`}>
        {config.pinned && (
          <div className="px-4 sm:px-7 pt-1 flex items-center gap-1.5 text-[11px] font-semibold text-zinc-200">
            <Pin className="w-3 h-3" />
            <span>Pinned</span>
          </div>
        )}
        <MediaRow
          title={config.displayTitle}
          subtitle={config.subtitle}
          items={cappedItems}
          trackingMap={trackingMap}
          aspectRatio={globalAspect}
          isLoading={isLoading}
          hasMore={hasMore}
          isLoadingMore={isLoadingMore}
          sort={sort}
          onSortChange={onSortChange}
          onSelect={onSelect}
          onQuickAction={onQuickAction}
          onOpenNuvio={onOpenNuvio}
          onLoadMore={onLoadMore}
          onSeeMore={onSeeMore}
        />
      </div>
    );
  }

  const scrollTrack = (direction: 'left' | 'right') => {
    if (!scrollRef.current) return;
    const delta = scrollRef.current.clientWidth * 0.75;
    scrollRef.current.scrollBy({
      left: direction === 'left' ? -delta : delta,
      behavior: 'smooth'
    });
  };

  const HeaderBar = (
    <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 mb-2 sm:mb-2.5">
      <div className="flex items-baseline gap-2.5 sm:gap-3 min-w-0 flex-1">
        {config.pinned && (
          <Pin className="w-3.5 h-3.5 text-zinc-200 shrink-0 self-center" aria-label="Pinned row" />
        )}
        <h2 className="text-base sm:text-xl font-bold font-display text-white tracking-tight truncate">
          {config.displayTitle}
        </h2>
        {config.subtitle && (
          <span className="text-xs sm:text-sm text-zinc-400 font-normal hidden sm:inline truncate">
            {config.subtitle}
          </span>
        )}
      </div>

      {(onSortChange || onSeeMore) && (
        <div className="flex items-center gap-3 shrink-0">
          {onSortChange && (
            <CatalogSortSelect
              value={sort || 'default'}
              onChange={onSortChange}
              catalogLabel={config.displayTitle}
            />
          )}
          {onSeeMore && (
            <button
              type="button"
              onClick={onSeeMore}
              className="flex items-center gap-1 text-xs font-semibold text-zinc-300 hover:text-white transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <span>See all</span>
              <span className="text-zinc-200">›</span>
            </button>
          )}
        </div>
      )}
    </div>
  );

  // Grid Layout Style
  if (config.cardStyle === 'grid') {
    return (
      <section className={`px-3.5 sm:px-7 ${densityPadding} ${featuredWrapperClass}`}>
        {HeaderBar}
        {isLoading ? (
          <div className={getMediaGridClassName(orientation)}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className={`${isLandscape ? 'aspect-video' : 'aspect-[2/3]'} rounded-2xl bg-white/[0.04] border border-white/10 animate-pulse`}
              />
            ))}
          </div>
        ) : (
          <div className={getMediaGridClassName(orientation)}>
            {cappedItems.map(media => (
              <MediaCard
                key={media.id}
                media={media}
                tracking={trackingMap[media.id]}
                aspectRatio={globalAspect}
                layout="grid"
                onSelect={onSelect}
                onQuickAction={onQuickAction}
                onOpenNuvio={onOpenNuvio}
              />
            ))}
          </div>
        )}
      </section>
    );
  }

  // Featured Spotlight Row Style (Lead showcase card + horizontal items)
  if (config.cardStyle === 'spotlight') {
    const lead = cappedItems[0];
    const rest = cappedItems.slice(1);
    const leadArtRaw = !spotlightImgFailed
      ? lead?.backdropUrl || lead?.posterUrl || ''
      : lead?.posterUrl && lead.posterUrl !== lead.backdropUrl
      ? lead.posterUrl
      : '';
    const leadArt = leadArtRaw ? withPosterRefreshParam(leadArtRaw, effectiveToken) : '';

    return (
      <section className={`px-3.5 sm:px-7 ${densityPadding} ${featuredWrapperClass}`}>
        {HeaderBar}
        {isLoading ? (
          <div className="h-64 rounded-2xl bg-white/[0.04] border border-white/10 animate-pulse" />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {lead && (
              <button
                type="button"
                data-poster-stagnant={spotlightImgFailed ? 'true' : undefined}
                onClick={() => onSelect(lead)}
                className="lg:col-span-5 text-left relative rounded-2xl overflow-hidden border border-white/20 hover:border-white/45 bg-[#0c0d13] min-h-[220px] flex flex-col justify-end p-5 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 transition-colors"
              >
                {leadArt && (
                  <img
                    src={leadArt}
                    alt={lead.title}
                    data-poster-managed="true"
                    data-poster-stagnant={spotlightImgFailed ? 'true' : undefined}
                    onError={() => setSpotlightImgFailed(true)}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-55 group-hover:scale-[1.03] transition-transform duration-500"
                  />
                )}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black via-black/60 to-transparent"
                />
                <div className="relative z-10 space-y-1.5">
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-zinc-200">
                    <span>Spotlight Pick</span>
                    {lead.year && <span>· {lead.year}</span>}
                    {lead.voteAverage > 0 && (
                      <span className="inline-flex items-center gap-0.5">
                        · <Star className="w-3 h-3 fill-current" /> {lead.voteAverage.toFixed(1)}
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg sm:text-2xl font-black font-display text-white line-clamp-2">
                    {lead.title}
                  </h3>
                  {lead.overview && (
                    <p className="text-xs text-zinc-300 line-clamp-2">{lead.overview}</p>
                  )}
                  <div className="pt-1 inline-flex items-center gap-1.5 text-xs font-bold text-white">
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Open Details</span>
                  </div>
                </div>
              </button>
            )}

            <div className="lg:col-span-7 relative group">
              <div
                ref={scrollRef}
                className="flex items-stretch gap-3 overflow-x-auto no-scrollbar py-2 px-1"
              >
                {rest.map(media => (
                  <MediaCard
                    key={media.id}
                    media={media}
                    tracking={trackingMap[media.id]}
                    aspectRatio={globalAspect}
                    layout="row"
                    className={isLandscape ? '!w-[210px] sm:!w-[240px]' : '!w-[144px] sm:!w-[172px]'}
                    onSelect={onSelect}
                    onQuickAction={onQuickAction}
                    onOpenNuvio={onOpenNuvio}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  // Large Cinematic or Compact Horizontal Row
  const isCinematic = config.cardStyle === 'cinematic';
  const cardWidthClass = isCinematic
    ? isLandscape
      ? '!w-[280px] sm:!w-[340px] md:!w-[380px] lg:!w-[410px]'
      : '!w-[180px] sm:!w-[210px] md:!w-[235px]'
    : isLandscape
    ? '!w-[180px] sm:!w-[205px] md:!w-[224px]'
    : '!w-[132px] sm:!w-[152px] md:!w-[172px]';

  return (
    <section className={`relative group px-3.5 sm:px-7 ${densityPadding} ${featuredWrapperClass}`}>
      {HeaderBar}
      <div className="relative">
        <button
          type="button"
          onClick={() => scrollTrack('left')}
          aria-label="Scroll left"
          className="hidden sm:flex absolute left-0 top-0 bottom-0 z-30 w-10 row-fade-left items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
        >
          <ChevronLeft className="w-7 h-7 drop-shadow-lg" />
        </button>

        <div
          ref={scrollRef}
          className="flex items-stretch gap-3 sm:gap-4 overflow-x-auto no-scrollbar scroll-smooth py-3 px-1.5"
        >
          {isLoading ? (
            Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className={`flex-none ${cardWidthClass} ${isLandscape ? 'aspect-video' : 'aspect-[2/3]'} rounded-xl sm:rounded-2xl bg-white/[0.04] animate-pulse`}
              />
            ))
          ) : (
            <>
              {cappedItems.map(media => (
                <MediaCard
                  key={media.id}
                  media={media}
                  tracking={trackingMap[media.id]}
                  aspectRatio={globalAspect}
                  layout="row"
                  className={cardWidthClass}
                  onSelect={onSelect}
                  onQuickAction={onQuickAction}
                  onOpenNuvio={onOpenNuvio}
                />
              ))}

              {hasMore && onLoadMore && (
                <button
                  type="button"
                  onClick={onLoadMore}
                  className={`flex-none ${cardWidthClass} ${isLandscape ? 'aspect-video' : 'aspect-[2/3]'} rounded-2xl bg-[var(--bg-card)] border border-white/10 hover:border-white/40 flex flex-col items-center justify-center gap-1.5 cursor-pointer`}
                >
                  {isLoadingMore ? (
                    <Loader2 className="w-5 h-5 text-white animate-spin" />
                  ) : (
                    <>
                      <ChevronRight className="w-5 h-5 text-white" />
                      <span className="text-xs font-bold text-white">Load More</span>
                    </>
                  )}
                </button>
              )}
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => scrollTrack('right')}
          aria-label="Scroll right"
          className="hidden sm:flex absolute right-0 top-0 bottom-0 z-30 w-10 row-fade-right items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
        >
          <ChevronRight className="w-7 h-7 drop-shadow-lg" />
        </button>
      </div>
    </section>
  );
};
