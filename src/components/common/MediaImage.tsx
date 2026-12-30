import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { withPosterRefreshParam } from '../../services/api.js';
import { usePosterRefreshToken, useStagnantPosterRetry } from '../../hooks/usePosterRefreshToken.js';
import { usePosterUrlPattern } from '../../hooks/usePosterUrlPattern.js';
import { buildPosterFromPattern } from '../../utils/posterPattern.js';

interface MediaImageProps {
  src?: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  aspectRatio?: 'poster' | 'backdrop' | 'still' | 'square';
  mediaType?: 'movie' | 'tv' | 'series' | 'episode';
  mediaId?: string;
  tmdbId?: string | number;
  imdbId?: string;
  tvdbId?: string | number;
  title?: string;
  year?: number;
  priority?: boolean;
  disableCustomPattern?: boolean;
}

function extractIdFromPosterUrl(url: string | undefined): { mediaType: 'movie' | 'series'; id: string } | null {
  if (!url) return null;
  const trimmed = url.trim();
  const picMatch = trimmed.match(/pictorium\.(?:elfhosted\.com|duckdns\.org)\/api\/(?:poster|thumbnail|thumb)\/(movie|series|tv)\/([^/?#]+)/i);
  if (picMatch) {
    return {
      mediaType: picMatch[1].toLowerCase() === 'movie' ? 'movie' : 'series',
      id: picMatch[2]
    };
  }
  const xpMatch = trimmed.match(/\/(?:poster|thumbnail|thumb)\/(movie|series|tv)\/([^/.?]+)(?:\.[a-z]+)?(?:\?.*?(?:tmdb=(\d+))?)?/i);
  if (xpMatch) {
    return {
      mediaType: xpMatch[1].toLowerCase() === 'movie' ? 'movie' : 'series',
      id: xpMatch[3] || xpMatch[2]
    };
  }
  return null;
}

function sanitizeImageUrl(
  url: string | undefined,
  _aspectRatio: 'poster' | 'backdrop' | 'still' | 'square' = 'backdrop',
  refreshToken?: string
): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;

  return withPosterRefreshParam(trimmed, refreshToken);
}

export const MediaImage: React.FC<MediaImageProps> = ({
  src,
  fallbackSrc,
  alt,
  className = '',
  aspectRatio = 'backdrop',
  mediaType,
  mediaId,
  tmdbId,
  imdbId,
  tvdbId,
  priority = false,
  disableCustomPattern = false
}) => {
  const posterRefreshToken = usePosterRefreshToken();
  const [stagnantRetryNonce, setStagnantRetryNonce] = useState<string>('');
  const effectiveRefreshToken = stagnantRetryNonce
    ? `${posterRefreshToken}-${stagnantRetryNonce}`
    : posterRefreshToken;
  const { pattern, isCustom, orientation } = usePosterUrlPattern();

  const customResolvedSrc = useMemo(() => {
    if (!isCustom || disableCustomPattern) return undefined;
    const extracted = extractIdFromPosterUrl(src) || extractIdFromPosterUrl(fallbackSrc);
    const resolvedType = mediaType || extracted?.mediaType;
    const resolvedId = mediaId || (tmdbId ? String(tmdbId) : undefined) || imdbId || extracted?.id;
    if (!resolvedId && !tmdbId && !imdbId && !tvdbId) return undefined;

    const patternShape =
      aspectRatio === 'poster'
        ? 'portrait'
        : aspectRatio === 'backdrop'
        ? 'landscape'
        : aspectRatio === 'still'
        ? 'still'
        : aspectRatio === 'square'
        ? 'square'
        : 'thumbnail';

    const built = buildPosterFromPattern(
      pattern,
      {
        mediaType: resolvedType,
        id: resolvedId,
        tmdbId: tmdbId ?? (extracted?.id && /^\d+$/.test(extracted.id) ? extracted.id : undefined),
        imdbId: imdbId ?? (extracted?.id && /^tt\d+/i.test(extracted.id) ? extracted.id : undefined),
        tvdbId
      },
      patternShape
    );
    return built ? withPosterRefreshParam(built, effectiveRefreshToken) : undefined;
  }, [isCustom, disableCustomPattern, pattern, orientation, aspectRatio, src, fallbackSrc, mediaType, mediaId, tmdbId, imdbId, tvdbId, effectiveRefreshToken]);

  const cleanSrc = sanitizeImageUrl(src, aspectRatio, effectiveRefreshToken);
  const cleanFallback = sanitizeImageUrl(fallbackSrc, aspectRatio, effectiveRefreshToken);

  const candidates = useMemo(() => {
    const list: string[] = [];
    const pushUnique = (u?: string) => {
      if (u && !list.includes(u)) list.push(u);
    };
    pushUnique(customResolvedSrc);
    const isLegacyPosterApi = (u?: string) =>
      Boolean(
        u &&
          (/\/api\/(?:poster|thumbnail|thumb)\//i.test(u) ||
            /pictorium|ratingposterdb|rpdb/i.test(u))
      );
    if ((!isCustom || disableCustomPattern) && isLegacyPosterApi(cleanSrc) && cleanFallback && !isLegacyPosterApi(cleanFallback)) {
      pushUnique(cleanFallback);
    } else {
      pushUnique(cleanSrc);
      pushUnique(cleanFallback);
    }
    return list;
  }, [customResolvedSrc, cleanSrc, cleanFallback, isCustom, disableCustomPattern]);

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
  }, [candidatesKey]);

  const currentSrc = candidates[candidateIdx];

  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setIsLoaded(true);
      setIsStalled(false);
    }
  }, [currentSrc]);

  useEffect(() => {
    if (!currentSrc || isLoaded || hasError || typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      const el = imgRef.current;
      if (!el) return;
      if (el.complete && el.naturalWidth > 0) {
        setIsLoaded(true);
        setIsStalled(false);
        return;
      }
      const rect = el.getBoundingClientRect();
      const nearViewport = priority || (rect.bottom >= -200 && rect.top <= window.innerHeight + 400);
      if ((el.complete && el.naturalWidth === 0) || nearViewport) {
        setIsStalled(true);
      }
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [currentSrc, isLoaded, hasError, priority]);

  const isStagnant = hasError || candidateIdx > 0 || isStalled || !currentSrc;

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
    `${mediaId || tmdbId || src || ''}|${posterRefreshToken}|${pattern}`
  );

  const aspectClass =
    aspectRatio === 'poster'
      ? 'aspect-[2/3]'
      : aspectRatio === 'backdrop'
      ? 'aspect-[16/9]'
      : aspectRatio === 'still'
      ? 'aspect-[16/10]'
      : 'aspect-square';

  const hasExplicitAspect = className.includes('aspect-') || className.includes('!aspect-');

  if (!currentSrc || hasError) {
    return (
      <div
        data-poster-stagnant="true"
        className={`relative overflow-hidden bg-zinc-950 select-none ${hasExplicitAspect ? '' : aspectClass} ${className}`}
        aria-label={alt}
      />
    );
  }

  return (
    <div
      data-poster-stagnant={isStagnant ? 'true' : undefined}
      className={`relative overflow-hidden bg-zinc-950 ${hasExplicitAspect ? '' : aspectClass} ${className}`}
    >
      {!isLoaded && (
        <div className="absolute inset-0 bg-zinc-900/70 animate-pulse" />
      )}

      <img
        ref={imgRef}
        src={currentSrc}
        alt={alt}
        data-poster-managed="true"
        data-poster-stagnant={isStagnant ? 'true' : undefined}
        draggable={false}
        referrerPolicy="no-referrer"
        loading={priority ? 'eager' : 'lazy'}
        decoding={priority ? 'sync' : 'async'}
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
        className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
          isLoaded || priority ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
};
