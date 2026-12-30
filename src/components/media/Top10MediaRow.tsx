import React, { useRef, useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight, Heart, Play, RefreshCw } from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord, WatchStatus } from '../../types/index.js';
import { usePosterColorGlow } from '../../hooks/usePosterColorGlow.js';
import { usePosterRefreshToken, useStagnantPosterRetry } from '../../hooks/usePosterRefreshToken.js';
import { usePosterUrlPattern } from '../../hooks/usePosterUrlPattern.js';
import { withPosterRefreshParam } from '../../services/api.js';
import {
  buildPosterFromPattern,
  getTmdbPosterForOrientation
} from '../../utils/posterPattern.js';

interface Top10MediaRowProps {
  title: string;
  subtitle?: string;
  items: NormalizedMediaStub[];
  trackingMap: Record<string, TrackingRecord>;
  onSelect: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  isLoading?: boolean;
  onSeeMore?: () => void;
  isLive24h?: boolean;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  sourceName?: string;
  lastUpdated?: string;
  isCached?: boolean;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  onTrackingUpdated?: (tracking: TrackingRecord) => void;
  onPosterHover?: (posterUrl: string, fallbackUrl?: string) => void;
  onPosterLeave?: () => void;
}

interface Top10CardItemProps {
  media: NormalizedMediaStub;
  rank: number;
  tracking?: TrackingRecord;
  posterRefreshToken: string;
  onSelect: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onTrackingUpdated?: (tracking: TrackingRecord) => void;
  onPosterHover?: (posterUrl: string, fallbackUrl?: string) => void;
  onPosterLeave?: () => void;
}

const Top10CardItem: React.FC<Top10CardItemProps> = ({
  media,
  rank,
  tracking,
  posterRefreshToken,
  onSelect,
  onQuickAction,
  onPosterHover,
  onPosterLeave
}) => {
  const { pattern, orientation } = usePosterUrlPattern();
  const [stagnantRetryNonce, setStagnantRetryNonce] = useState<string>('');
  const effectiveRefreshToken = stagnantRetryNonce
    ? `${posterRefreshToken}-${stagnantRetryNonce}`
    : posterRefreshToken;
  const isLandscape = orientation === 'landscape';
  const targetShape = isLandscape ? 'landscape' : 'portrait';

  const patternPosterUrl = React.useMemo(() => {
    const resolved = buildPosterFromPattern(pattern, media, targetShape);
    return resolved ? withPosterRefreshParam(resolved, effectiveRefreshToken) : null;
  }, [pattern, media.mediaType, media.tmdbId, media.imdbId, media.id, targetShape, effectiveRefreshToken]);

  const tmdbPosterUrl = React.useMemo(() => {
    const raw = getTmdbPosterForOrientation(media, orientation);
    return raw ? withPosterRefreshParam(raw, effectiveRefreshToken) : '';
  }, [media.nativePosterUrl, media.posterUrl, media.nativeBackdropUrl, media.backdropUrl, orientation, effectiveRefreshToken]);

  const [patternFailed, setPatternFailed] = useState<boolean>(false);
  const [fallbackFailed, setFallbackFailed] = useState<boolean>(false);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [isStalled, setIsStalled] = useState<boolean>(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setPatternFailed(false);
    setFallbackFailed(false);
    setLoadedUrl(null);
    setIsStalled(false);
  }, [patternPosterUrl, tmdbPosterUrl, effectiveRefreshToken]);

  const isCustomPatternActive = Boolean(patternPosterUrl && !patternFailed);
  const displayImage = isCustomPatternActive
    ? patternPosterUrl!
    : !fallbackFailed
    ? tmdbPosterUrl
    : '';

  useEffect(() => {
    if (!displayImage || loadedUrl === displayImage || typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      const el = imgRef.current;
      if (!el) return;
      if (el.complete && el.naturalWidth > 0) {
        setLoadedUrl(displayImage);
        setIsStalled(false);
        return;
      }
      const rect = el.getBoundingClientRect();
      const nearViewport = rect.bottom >= -200 && rect.top <= window.innerHeight + 400;
      if ((el.complete && el.naturalWidth === 0) || nearViewport) {
        setIsStalled(true);
      }
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [displayImage, loadedUrl]);

  const isStagnant = patternFailed || fallbackFailed || isStalled || !displayImage;

  const handleStagnantRetry = useCallback((nonce: string) => {
    setPatternFailed(false);
    setFallbackFailed(false);
    setLoadedUrl(null);
    setIsStalled(false);
    setStagnantRetryNonce(nonce);
  }, []);

  useStagnantPosterRetry(
    isStagnant,
    handleStagnantRetry,
    `${media.id}|${posterRefreshToken}|${pattern}`
  );

  const status: WatchStatus = tracking?.status || 'untracked';
  const isInWatchlist = status === 'plan_to_watch' || Boolean(tracking?.favorite);

  const { glowRef, glowStyle } = usePosterColorGlow<HTMLDivElement>({
    src: displayImage,
    fallbackSrc: tmdbPosterUrl
  });

  return (
    <div
      ref={glowRef}
      data-poster-stagnant={isStagnant ? 'true' : undefined}
      className="group/item flex-none flex items-end relative select-none"
      onMouseEnter={() => {
        if (onPosterHover && displayImage) {
          onPosterHover(displayImage, tmdbPosterUrl);
        }
      }}
      onMouseLeave={() => onPosterLeave?.()}
    >
      {/* Editorial Rank Numeral */}
      <div className="relative z-10 w-9 sm:w-11 md:w-13 -mr-2.5 sm:-mr-3.5 pointer-events-none select-none flex items-baseline justify-end shrink-0 transition-transform duration-300 group-hover/item:scale-[1.04]">
        <span
          className="font-display font-black text-5xl sm:text-6xl md:text-[78px] leading-none tracking-tighter tabular-nums drop-shadow-[0_10px_22px_rgba(0,0,0,0.92)]"
          style={{
            WebkitTextStroke: '2px rgba(255, 255, 255, 0.78)',
            color: 'rgba(5, 5, 7, 0.65)'
          }}
        >
          {rank}
        </span>
      </div>

      {/* Card with Custom Color Boundary Glow */}
      <div
        style={glowStyle}
        className={`relative z-20 ${
          isLandscape
            ? 'w-[216px] sm:w-[252px] md:w-[288px] lg:w-[320px] aspect-video'
            : 'w-[140px] sm:w-[168px] md:w-[192px] lg:w-[212px] aspect-[2/3]'
        } rounded-2xl overflow-hidden bg-white/[0.045] backdrop-blur-md border poster-glow-boundary transform group-hover/item:-translate-y-1.5 bg-zinc-950`}
      >
        <button
          type="button"
          title={`#${rank} ${media.title}`}
          aria-label={`Rank ${rank}: ${media.title}`}
          onClick={() => onSelect(media)}
          className="absolute inset-0 z-10 w-full h-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 rounded-2xl bg-transparent"
        />

        {displayImage ? (
          <img
            ref={imgRef}
            src={displayImage}
            alt=""
            data-poster-managed="true"
            data-poster-stagnant={isStagnant ? 'true' : undefined}
            referrerPolicy="no-referrer"
            loading="lazy"
            onLoad={() => {
              setLoadedUrl(displayImage);
              setIsStalled(false);
            }}
            onError={() => {
              if (isCustomPatternActive) {
                setPatternFailed(true);
              } else {
                setFallbackFailed(true);
              }
            }}
            className={`w-full h-full object-cover group-hover/item:scale-105 transition-transform duration-500 pointer-events-none ${
              loadedUrl === displayImage ? 'opacity-100' : 'opacity-90'
            }`}
          />
        ) : (
          <div className="w-full h-full bg-zinc-950 pointer-events-none" />
        )}

        {isLandscape && !isCustomPatternActive && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent pt-7 pb-2 px-3 pr-10">
            <p className="text-xs sm:text-sm font-bold text-white truncate drop-shadow">
              {media.title}
            </p>
          </div>
        )}

        {/* Small watchlist heart in the bottom-right corner */}
        <button
          type="button"
          aria-label={isInWatchlist ? `Remove ${media.title} from watchlist` : `Add ${media.title} to watchlist`}
          title={isInWatchlist ? 'In watchlist' : 'Add to watchlist'}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onQuickAction('toggle-watchlist', media);
          }}
          className={`absolute bottom-2 right-2 z-20 w-7 h-7 rounded-full flex items-center justify-center transition-all active:scale-90 cursor-pointer shadow-lg ${
            isInWatchlist
              ? 'bg-white text-zinc-950 shadow-white/25'
              : 'bg-black/70 hover:bg-black/90 text-white/80 hover:text-white border border-white/20 hover:border-white/50 backdrop-blur-md opacity-80 group-hover/item:opacity-100'
          }`}
        >
          <Heart className={`w-3.5 h-3.5 ${isInWatchlist ? 'fill-current' : ''}`} />
        </button>
      </div>
    </div>
  );
};

export const Top10MediaRow: React.FC<Top10MediaRowProps> = ({
  title,
  subtitle,
  items,
  trackingMap,
  onSelect,
  onQuickAction,
  isLoading = false,
  onSeeMore,
  onRefresh,
  isRefreshing = false,
  onTrackingUpdated,
  onPosterHover,
  onPosterLeave
}) => {
  const rowRef = useRef<HTMLDivElement>(null);
  const posterRefreshToken = usePosterRefreshToken();
  const { orientation } = usePosterUrlPattern();
  const isLandscape = orientation === 'landscape';

  const scroll = (direction: 'left' | 'right') => {
    if (!rowRef.current) return;
    const scrollAmount = rowRef.current.clientWidth * 0.75;
    rowRef.current.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth'
    });
  };

  const top10 = items.slice(0, 10);

  return (
    <section className="relative z-0 isolate py-5 px-4 sm:px-8 group">
      {/* Clean Editorial Header */}
      <div className="flex items-end justify-between gap-4 mb-2">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold font-display text-white tracking-tight">
            {title}
          </h2>
          {subtitle && (
            <p className="text-sm text-zinc-400 mt-0.5">{subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-4 shrink-0">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
              title="Refresh ranking"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-white' : ''}`} />
              <span className="hidden sm:inline">{isRefreshing ? 'Updating' : 'Refresh'}</span>
            </button>
          )}

          {onSeeMore && (
            <button
              type="button"
              onClick={onSeeMore}
              className="flex items-center gap-1 text-xs font-semibold text-stone-300 hover:text-white transition-colors cursor-pointer group/more whitespace-nowrap"
            >
              <span>See all</span>
              <span className="text-[var(--accent-pineapple)] group-hover/more:translate-x-0.5 transition-transform">›</span>
            </button>
          )}
        </div>
      </div>

      {/* Ranked Carousel */}
      <div className="relative">
        <button
          type="button"
          onClick={() => scroll('left')}
          aria-label="Scroll left"
          className="absolute left-0 top-0 bottom-0 z-30 w-10 sm:w-12 row-fade-left flex items-center justify-center text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-200 hover:text-[var(--accent-pineapple)] cursor-pointer"
        >
          <ChevronLeft className="w-7 h-7 drop-shadow-lg" />
        </button>

        <div
          ref={rowRef}
          className="flex items-stretch gap-5 sm:gap-7 overflow-x-auto no-scrollbar scroll-smooth py-3.5 px-2.5"
        >
          {isLoading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex-none flex items-end">
                <div className="w-8 sm:w-10 h-24 shrink-0" />
                <div
                  className={`${
                    isLandscape
                      ? 'w-[216px] sm:w-[252px] md:w-[288px] lg:w-[320px] aspect-video'
                      : 'w-[176px] sm:w-[202px] md:w-[224px] aspect-[2/3]'
                  } bg-[var(--bg-card)] border border-white/[0.08] rounded-2xl animate-pulse`}
                />
              </div>
            ))
          ) : top10.length === 0 ? (
            <div className="w-full py-8 text-center text-xs text-stone-500 rounded-2xl border border-white/[0.08] flex flex-col items-center justify-center gap-2">
              <span>No titles available right now.</span>
              {onRefresh && (
                <button
                  type="button"
                  onClick={onRefresh}
                  className="px-3 py-1 rounded-full bg-white/10 hover:bg-white/15 text-white text-xs font-medium cursor-pointer"
                >
                  Retry
                </button>
              )}
            </div>
          ) : (
            top10.map((media, idx) => (
              <Top10CardItem
                key={media.id}
                media={media}
                rank={idx + 1}
                tracking={trackingMap[media.id]}
                posterRefreshToken={posterRefreshToken}
                onSelect={onSelect}
                onQuickAction={onQuickAction}
                onTrackingUpdated={onTrackingUpdated}
                onPosterHover={onPosterHover}
                onPosterLeave={onPosterLeave}
              />
            ))
          )}
        </div>

        <button
          type="button"
          onClick={() => scroll('right')}
          aria-label="Scroll right"
          className="absolute right-0 top-0 bottom-0 z-30 w-10 sm:w-12 row-fade-right flex items-center justify-center text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-200 hover:text-[var(--accent-pineapple)] cursor-pointer"
        >
          <ChevronRight className="w-7 h-7 drop-shadow-lg" />
        </button>
      </div>
    </section>
  );
};
