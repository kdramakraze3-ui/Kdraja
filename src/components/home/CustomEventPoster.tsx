import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { DynamicEventCategory } from '../../types/index.js';
import { withPosterRefreshParam } from '../../services/api.js';
import { usePosterRefreshToken, useStagnantPosterRetry } from '../../hooks/usePosterRefreshToken.js';
import { usePosterUrlPattern } from '../../hooks/usePosterUrlPattern.js';
import { buildPosterFromPattern } from '../../utils/posterPattern.js';

interface CustomEventPosterProps {
  title: string;
  mediaId?: string;
  tmdbId?: string | number;
  imdbId?: string;
  mediaType?: 'movie' | 'tv' | 'series';
  posterUrl?: string;
  officialPosterUrl?: string;
  backdropUrl?: string;
  logoUrl?: string;
  accentColor: string;
  tag?: string;
  releaseDate?: string | null;
  category?: DynamicEventCategory;
  paletteName?: string;
  daysUntil?: number | null;
  status?: 'upcoming' | 'released' | 'live';
  quote?: { text: string; character?: string; source: 'curated' | 'tagline' } | null;
  isActive?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  onClick?: () => void;
}

export const CustomEventPoster: React.FC<CustomEventPosterProps> = ({
  title,
  mediaId,
  tmdbId,
  imdbId,
  mediaType,
  posterUrl,
  officialPosterUrl,
  backdropUrl,
  accentColor,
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
  const { pattern, isCustom } = usePosterUrlPattern();

  const candidates = useMemo(() => {
    const list: string[] = [];
    const pushUnique = (u?: string) => {
      if (u && !list.includes(u)) list.push(u);
    };

    // Derive target ID if passed inline or inside Pictorium poster URL
    let resolvedTmdb = tmdbId;
    let resolvedType = mediaType;
    if ((!resolvedTmdb || !resolvedType) && posterUrl) {
      const m = posterUrl.match(/\/api\/poster\/(movie|series|tv)\/([^/?#]+)/i);
      if (m) {
        if (!resolvedType) resolvedType = m[1].toLowerCase() === 'movie' ? 'movie' : 'series';
        if (!resolvedTmdb && /^\d+$/.test(m[2])) resolvedTmdb = m[2];
      }
    }

    const patternUrlRaw =
      isCustom && (resolvedTmdb || imdbId || mediaId)
        ? buildPosterFromPattern(
            pattern,
            {
              id: mediaId || (resolvedTmdb ? String(resolvedTmdb) : undefined),
              mediaType: resolvedType || 'movie',
              tmdbId: resolvedTmdb,
              imdbId
            },
            'portrait'
          )
        : null;
    const customPatternUrl = patternUrlRaw
      ? withPosterRefreshParam(patternUrlRaw, effectiveRefreshToken)
      : undefined;

    const refreshedPosterUrl = posterUrl ? withPosterRefreshParam(posterUrl, effectiveRefreshToken) : undefined;
    const refreshedOfficialPosterUrl = officialPosterUrl
      ? withPosterRefreshParam(officialPosterUrl, effectiveRefreshToken)
      : undefined;
    const refreshedBackdropUrl = backdropUrl
      ? withPosterRefreshParam(backdropUrl, effectiveRefreshToken)
      : undefined;

    if (isCustom && customPatternUrl) {
      pushUnique(customPatternUrl);
    }
    pushUnique(refreshedPosterUrl);
    pushUnique(refreshedOfficialPosterUrl);
    pushUnique(refreshedBackdropUrl);

    return list;
  }, [pattern, isCustom, mediaId, tmdbId, imdbId, mediaType, posterUrl, officialPosterUrl, backdropUrl, effectiveRefreshToken]);

  const candidatesKey = candidates.join('|');
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [hasError, setHasError] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isStalled, setIsStalled] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setCandidateIdx(0);
    setHasError(false);
    setIsLoaded(false);
    setIsStalled(false);
  }, [candidatesKey, title]);

  const activeSrc = candidates[candidateIdx] || '';

  useEffect(() => {
    if (!activeSrc || isLoaded || hasError || typeof window === 'undefined') return;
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
  }, [activeSrc, isLoaded, hasError, isActive]);

  const isStagnant = hasError || candidateIdx > 0 || isStalled || !activeSrc;

  const handleStagnantRetry = useCallback((nonce: string) => {
    setCandidateIdx(0);
    setHasError(false);
    setIsLoaded(false);
    setIsStalled(false);
    setStagnantRetryNonce(nonce);
  }, []);

  useStagnantPosterRetry(
    isStagnant,
    handleStagnantRetry,
    `${mediaId || tmdbId || title}|${posterRefreshToken}|${pattern}`
  );

  const sizeClasses = size === 'sm' ? 'rounded-xl' : 'rounded-2xl';

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      title={title}
      aria-label={title}
      data-poster-stagnant={isStagnant ? 'true' : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`group relative aspect-[2/3] overflow-hidden select-none bg-[#0a0b08] transition-transform duration-300 hover:-translate-y-1 ${sizeClasses} ${
        onClick ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2' : ''
      } ${className}`}
      style={{
        boxShadow: isActive
          ? `0 0 0 1px ${accentColor}99, inset 0 1px 0 rgba(255, 255, 255, 0.28), 0 0 42px ${accentColor}58, 0 22px 48px rgba(0, 0, 0, 0.78)`
          : `0 0 0 1px ${accentColor}4a, inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 0 28px ${accentColor}2e, 0 16px 36px rgba(0, 0, 0, 0.68)`
      }}
    >
      {!hasError && activeSrc ? (
        <img
          ref={imgRef}
          src={activeSrc}
          alt=""
          data-poster-managed="true"
          data-poster-stagnant={isStagnant ? 'true' : undefined}
          loading={isActive ? 'eager' : 'lazy'}
          referrerPolicy="no-referrer"
          onLoad={() => {
            setIsLoaded(true);
            setIsStalled(false);
          }}
          onError={() => {
            if (candidateIdx + 1 < candidates.length) {
              setCandidateIdx(prev => prev + 1);
              setIsLoaded(false);
            } else {
              setHasError(true);
            }
          }}
          className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.04]"
        />
      ) : (
        <div className="absolute inset-0 bg-zinc-950" />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
      />
    </div>
  );
};
