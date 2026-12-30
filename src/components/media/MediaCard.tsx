import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Heart } from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord, WatchStatus } from '../../types/index.js';
import { usePosterColorGlow } from '../../hooks/usePosterColorGlow.js';
import { usePosterRefreshToken, useStagnantPosterRetry } from '../../hooks/usePosterRefreshToken.js';
import { usePosterUrlPattern } from '../../hooks/usePosterUrlPattern.js';
import { withPosterRefreshParam } from '../../services/api.js';
import {
  buildPosterFromPattern,
  getTmdbPosterForOrientation
} from '../../utils/posterPattern.js';

export interface MediaCardProps {
  media: NormalizedMediaStub;
  tracking?: TrackingRecord;
  aspectRatio?: 'poster' | 'backdrop';
  layout?: 'row' | 'grid';
  className?: string;
  onSelect: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  onTrackingUpdated?: (tracking: TrackingRecord) => void;
  onPosterHover?: (posterUrl: string, fallbackUrl?: string) => void;
  onPosterLeave?: () => void;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  media,
  tracking,
  aspectRatio,
  layout = 'row',
  className = '',
  onSelect,
  onQuickAction,
  onPosterHover,
  onPosterLeave
}) => {
  // Globally synced poster URL pattern & orientation from Settings
  const { pattern, orientation } = usePosterUrlPattern();
  const posterRefreshToken = usePosterRefreshToken();
  const [stagnantRetryNonce, setStagnantRetryNonce] = useState<string>('');
  const effectiveRefreshToken = stagnantRetryNonce
    ? `${posterRefreshToken}-${stagnantRetryNonce}`
    : posterRefreshToken;

  const effectiveOrientation = aspectRatio
    ? aspectRatio === 'backdrop'
      ? 'landscape'
      : 'portrait'
    : orientation;
  const isLandscape = effectiveOrientation === 'landscape';
  const targetShape = isLandscape ? 'landscape' : 'portrait';

  // Compute pattern poster URL if pattern is set and apply refresh token
  const patternPosterUrl = useMemo(() => {
    const resolved = buildPosterFromPattern(pattern, media, targetShape);
    return resolved ? withPosterRefreshParam(resolved, effectiveRefreshToken) : null;
  }, [pattern, media.mediaType, media.tmdbId, media.imdbId, media.id, targetShape, effectiveRefreshToken]);

  // Compute standard TMDB fallback poster matching orientation
  const tmdbPosterUrl = useMemo(() => {
    const raw = getTmdbPosterForOrientation(media, effectiveOrientation);
    return raw ? withPosterRefreshParam(raw, effectiveRefreshToken) : '';
  }, [media.nativePosterUrl, media.posterUrl, media.nativeBackdropUrl, media.backdropUrl, media.imdbId, media.id, effectiveOrientation, effectiveRefreshToken]);

  // Secondary fallback matching orientation (portrait tries MetaHub/direct portrait before 16:9 backdrop)
  const secondaryFallbackUrl = useMemo(() => {
    const cleanImdb =
      (media.imdbId && /^tt\d+/i.test(media.imdbId) ? media.imdbId.trim() : '') ||
      (media.id && /^tt\d+/i.test(media.id) ? media.id.split(':')[0].trim() : '');
    const metahubPortrait = cleanImdb ? `https://images.metahub.space/poster/medium/${cleanImdb}/img` : '';
    const ordered = isLandscape
      ? [media.nativeBackdropUrl, media.backdropUrl, media.nativePosterUrl, media.posterUrl]
      : [media.nativePosterUrl, media.posterUrl, metahubPortrait, media.nativeBackdropUrl, media.backdropUrl];
    const candidates = ordered.filter(
      (u): u is string =>
        Boolean(
          u &&
            !u.includes('/api/poster/') &&
            !/(?:postersplus|pictorium)/i.test(u) &&
            (isLandscape || !/xperience-app\.com/i.test(u))
        )
    );
    const next = candidates.find(u => withPosterRefreshParam(u, effectiveRefreshToken) !== tmdbPosterUrl);
    return next ? withPosterRefreshParam(next, effectiveRefreshToken) : '';
  }, [media.nativeBackdropUrl, media.backdropUrl, media.nativePosterUrl, media.posterUrl, media.imdbId, media.id, isLandscape, tmdbPosterUrl, effectiveRefreshToken]);

  // Track if custom pattern or fallback image failed or stalled
  const [patternFailed, setPatternFailed] = useState<boolean>(false);
  const [fallbackFailed, setFallbackFailed] = useState<boolean>(false);
  const [secondaryFailed, setSecondaryFailed] = useState<boolean>(false);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [isStalled, setIsStalled] = useState<boolean>(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  // Reset failure state if the pattern, media target, or refresh token changes
  useEffect(() => {
    setPatternFailed(false);
    setFallbackFailed(false);
    setSecondaryFailed(false);
    setLoadedUrl(null);
    setIsStalled(false);
  }, [patternPosterUrl, tmdbPosterUrl, secondaryFallbackUrl, effectiveRefreshToken]);

  const epStillUrl =
    isLandscape && media.nextEpisodeInfo?.stillUrl
      ? withPosterRefreshParam(media.nextEpisodeInfo.stillUrl, effectiveRefreshToken)
      : '';

  // Active state: if pattern is set and has not failed (Watch Next landscape prefers episode still first)
  const isCustomPatternActive = Boolean(patternPosterUrl && !patternFailed && !epStillUrl);
  const displayImage = epStillUrl
    ? epStillUrl
    : isCustomPatternActive
    ? patternPosterUrl!
    : !fallbackFailed && tmdbPosterUrl
    ? tmdbPosterUrl
    : !secondaryFailed && secondaryFallbackUrl
    ? secondaryFallbackUrl
    : '';

  // Detect visibly stalled/broken images after 6.5s so lazy off-screen images are ignored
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
    setSecondaryFailed(false);
    setLoadedUrl(null);
    setIsStalled(false);
    setStagnantRetryNonce(nonce);
  }, []);

  useStagnantPosterRetry(
    isStagnant,
    handleStagnantRetry,
    `${media.id}|${posterRefreshToken}|${pattern}`
  );

  // Watchlist status for the small heart icon in bottom-right corner
  const status: WatchStatus = tracking?.status || 'untracked';
  const isInWatchlist = status === 'plan_to_watch' || Boolean(tracking?.favorite);

  // Dynamic glow border based on dominant colors of the active poster
  const { glowRef, glowStyle } = usePosterColorGlow<HTMLDivElement>({
    src: displayImage,
    fallbackSrc: tmdbPosterUrl
  });

  const widthClass =
    layout === 'grid'
      ? 'w-full'
      : isLandscape
      ? 'flex-none w-[228px] sm:w-[264px] md:w-[300px]'
      : 'flex-none w-[144px] sm:w-[172px] md:w-[196px]';

  return (
    <div
      ref={glowRef}
      role="button"
      tabIndex={0}
      title={media.title}
      aria-label={`View details for ${media.title}`}
      data-poster-stagnant={isStagnant ? 'true' : undefined}
      style={glowStyle}
      onClick={() => onSelect(media)}
      onMouseEnter={() => {
        if (onPosterHover && displayImage) {
          onPosterHover(displayImage, tmdbPosterUrl);
        }
      }}
      onMouseLeave={() => onPosterLeave?.()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(media);
        }
      }}
      className={`group relative ${widthClass} flex flex-col cursor-pointer rounded-xl sm:rounded-2xl overflow-hidden bg-zinc-900/70 hover:bg-zinc-900 border poster-glow-boundary hover:-translate-y-0.5 active:scale-[0.985] select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 transition-transform duration-200 ${className}`}
    >
      {/* Artwork Container: 16:9 Landscape or 2:3 Portrait */}
      <div className={`relative overflow-hidden w-full shrink-0 ${isLandscape ? 'aspect-video' : 'aspect-[2/3]'} bg-zinc-950`}>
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
              } else if (!fallbackFailed && displayImage === tmdbPosterUrl) {
                setFallbackFailed(true);
              } else {
                setSecondaryFailed(true);
              }
            }}
            className={`w-full h-full object-cover group-hover:scale-[1.03] transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              loadedUrl === displayImage ? 'opacity-100' : 'opacity-90'
            }`}
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-zinc-800/80 via-zinc-900 to-zinc-950 flex flex-col justify-end p-3">
            <span className="text-xs font-bold text-stone-200 line-clamp-2">{media.title}</span>
          </div>
        )}

        {/* Title scrim for Watch Next episode cards OR native TMDB 16:9 landscape backdrops */}
        {media.nextEpisodeInfo ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/65 to-transparent pt-10 pb-2.5 px-3 pr-11">
            <p className="text-[11px] font-mono font-bold text-amber-300 tracking-wide truncate drop-shadow-sm">
              Next S{media.nextEpisodeInfo.seasonNumber} E{media.nextEpisodeInfo.episodeNumber}
            </p>
            <p className="text-xs sm:text-sm font-bold text-white truncate drop-shadow-sm">
              {media.nextEpisodeInfo.title || media.title}
            </p>
            {media.nextEpisodeInfo.title && (
              <p className="text-[10px] text-zinc-300/85 truncate drop-shadow-sm">
                {media.title}
              </p>
            )}
          </div>
        ) : (
          isLandscape &&
          !isCustomPatternActive && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent pt-9 pb-2.5 px-3 pr-11">
              <p className="text-xs sm:text-sm font-bold text-white truncate drop-shadow-sm">
                {media.title}
              </p>
              {media.year && (
                <p className="text-[10px] font-mono text-zinc-300/85 tabular-nums">
                  {media.year}
                </p>
              )}
            </div>
          )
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
          className={`absolute bottom-2 right-2 z-20 w-[30px] h-[30px] rounded-full flex items-center justify-center transition-all active:scale-90 cursor-pointer shadow-lg ${
            isInWatchlist
              ? 'bg-amber-400 text-zinc-950 shadow-amber-400/35'
              : 'bg-black/65 hover:bg-black/90 text-white/85 hover:text-amber-300 border border-white/15 hover:border-amber-400/50 backdrop-blur-md opacity-80 group-hover:opacity-100'
          }`}
        >
          <Heart className={`w-3.5 h-3.5 ${isInWatchlist ? 'fill-current' : ''}`} />
        </button>
      </div>
    </div>
  );
};

// Export PosterCard as alias so it can be imported either as PosterCard or MediaCard
export const PosterCard = MediaCard;
export type PosterCardProps = MediaCardProps;
