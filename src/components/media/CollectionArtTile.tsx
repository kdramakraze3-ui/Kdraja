import React, { useState, useEffect, useCallback, useRef } from 'react';
import { withPosterRefreshParam } from '../../services/api.js';
import { usePosterRefreshToken, useStagnantPosterRetry } from '../../hooks/usePosterRefreshToken.js';

export interface CollectionArtTileProps {
  title: string;
  subtitle?: string;
  coverImageUrl?: string;
  heroBackdropUrl?: string;
  tileShape?: 'LANDSCAPE' | 'POSTER' | string;
  hideTitle?: boolean;
  isActive?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  onClick: () => void;
}

export const CollectionArtTile: React.FC<CollectionArtTileProps> = ({
  title,
  subtitle,
  coverImageUrl,
  heroBackdropUrl,
  tileShape = 'LANDSCAPE',
  isActive = false,
  size = 'md',
  className = '',
  onClick
}) => {
  const posterRefreshToken = usePosterRefreshToken();
  const [stagnantRetryNonce, setStagnantRetryNonce] = useState<string>('');
  const effectiveRefreshToken = stagnantRetryNonce
    ? `${posterRefreshToken}-${stagnantRetryNonce}`
    : posterRefreshToken;

  const refreshedCoverUrl = coverImageUrl
    ? withPosterRefreshParam(coverImageUrl, effectiveRefreshToken)
    : undefined;
  const refreshedBackdropUrl = heroBackdropUrl
    ? withPosterRefreshParam(heroBackdropUrl, effectiveRefreshToken)
    : undefined;

  const [imgStage, setImgStage] = useState<'cover' | 'backdrop' | 'fallback'>(
    refreshedCoverUrl ? 'cover' : refreshedBackdropUrl ? 'backdrop' : 'fallback'
  );
  const [isLoaded, setIsLoaded] = useState(false);
  const [isStalled, setIsStalled] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setImgStage(refreshedCoverUrl ? 'cover' : refreshedBackdropUrl ? 'backdrop' : 'fallback');
    setIsLoaded(false);
    setIsStalled(false);
  }, [refreshedCoverUrl, refreshedBackdropUrl]);

  const activeSrc =
    imgStage === 'cover'
      ? refreshedCoverUrl
      : imgStage === 'backdrop'
      ? refreshedBackdropUrl
      : undefined;

  useEffect(() => {
    if (!activeSrc || isLoaded || imgStage === 'fallback' || typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      const el = imgRef.current;
      if (!el) return;
      if (el.complete && el.naturalWidth > 0) {
        setIsLoaded(true);
        setIsStalled(false);
        return;
      }
      const rect = el.getBoundingClientRect();
      const nearViewport = isActive || (rect.bottom >= -200 && rect.top <= window.innerHeight + 400);
      if ((el.complete && el.naturalWidth === 0) || nearViewport) {
        setIsStalled(true);
      }
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [activeSrc, isLoaded, imgStage, isActive]);

  const isStagnant = imgStage === 'fallback' || (imgStage === 'backdrop' && Boolean(coverImageUrl)) || isStalled || !activeSrc;

  const handleStagnantRetry = useCallback((nonce: string) => {
    setImgStage(coverImageUrl ? 'cover' : heroBackdropUrl ? 'backdrop' : 'fallback');
    setIsLoaded(false);
    setIsStalled(false);
    setStagnantRetryNonce(nonce);
  }, [coverImageUrl, heroBackdropUrl]);

  useStagnantPosterRetry(
    isStagnant,
    handleStagnantRetry,
    `${title}|${coverImageUrl || ''}|${posterRefreshToken}`
  );

  const isPoster = String(tileShape).toUpperCase() === 'POSTER';
  const aspectClass = isPoster ? 'aspect-[2/3]' : 'aspect-video';

  const sizeClass =
    size === 'sm'
      ? isPoster
        ? 'w-20 sm:w-24'
        : 'w-32 sm:w-36'
      : size === 'lg'
      ? isPoster
        ? 'w-36 sm:w-44'
        : 'w-56 sm:w-64'
      : isPoster
      ? 'w-28 sm:w-32'
      : 'w-44 sm:w-52';

  const handleImgError = () => {
    if (imgStage === 'cover' && refreshedBackdropUrl && refreshedBackdropUrl !== refreshedCoverUrl) {
      setImgStage('backdrop');
      setIsLoaded(false);
    } else {
      setImgStage('fallback');
    }
  };

  return (
    <button
      type="button"
      onClick={onClick}
      title={subtitle ? `${title} · ${subtitle}` : title}
      aria-label={`Open ${title}`}
      aria-pressed={isActive}
      data-poster-stagnant={isStagnant ? 'true' : undefined}
      className={`group relative overflow-hidden rounded-xl bg-[var(--bg-card)] text-left transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 shrink-0 ${aspectClass} ${
        className.includes('w-') ? '' : sizeClass
      } ${
        isActive
          ? 'ring-2 ring-amber-400 border border-amber-300 shadow-lg shadow-amber-500/20 scale-[1.01]'
          : 'border border-white/10 hover:border-white/30 hover:-translate-y-0.5'
      } ${className}`}
    >
      {activeSrc ? (
        <img
          ref={imgRef}
          src={activeSrc}
          alt=""
          data-poster-managed="true"
          data-poster-stagnant={isStagnant ? 'true' : undefined}
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={() => {
            setIsLoaded(true);
            setIsStalled(false);
          }}
          onError={handleImgError}
          className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.04]"
        />
      ) : (
        <div className="absolute inset-0 bg-zinc-950" aria-hidden="true" />
      )}
    </button>
  );
};
