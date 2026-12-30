import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clearHeroArtworkErrors,
  isHeroImageReady,
  markHeroImageError,
  markHeroImageReady,
  preloadAndDecodeHeroImage
} from '../../utils/heroArtworkCache.js';
import { hasManualPosterRefreshNonce, withPosterRefreshParam } from '../../services/api.js';
import { usePosterRefreshToken, useStagnantPosterRetry } from '../../hooks/usePosterRefreshToken.js';

interface HeroBackdropImageProps {
  src?: string;
  fallbackSrc?: string;
  alt: string;
  priority?: boolean;
  className?: string;
  objectPositionClassName?: string;
}

/**
 * Flicker-free Hero Slide Backdrop Image.
 * - Immediately displays already-cached/decoded artwork without fade/pulse delay.
 * - Keeps previous valid artwork visible while loading new artwork (zero blank frames).
 * - Never resets loading state or toggles sync decoding when slide priority changes.
 * - Automatically recovers if stagnant (errored or stalled) and updates on manual refresh.
 */
export const HeroBackdropImage: React.FC<HeroBackdropImageProps> = ({
  src,
  fallbackSrc,
  alt,
  className = '',
  objectPositionClassName = 'object-center'
}) => {
  const posterRefreshToken = usePosterRefreshToken();
  const [stagnantRetryNonce, setStagnantRetryNonce] = useState<string>('');

  const candidates = useMemo(() => {
    const out: string[] = [];
    const shouldStamp = Boolean(stagnantRetryNonce) || hasManualPosterRefreshNonce();
    const token = stagnantRetryNonce
      ? `${posterRefreshToken}-${stagnantRetryNonce}`
      : posterRefreshToken;
    const pushUnique = (u?: string) => {
      const clean = u ? u.trim() : '';
      if (!clean) return;
      const stamped = shouldStamp
        ? withPosterRefreshParam(clean, token)
        : clean;
      if (stamped && !out.includes(stamped)) out.push(stamped);
    };
    pushUnique(src);
    pushUnique(fallbackSrc);
    return out;
  }, [src, fallbackSrc, stagnantRetryNonce, posterRefreshToken]);

  const candidatesKey = candidates.join('|');
  const initialReadyUrl = useMemo(
    () => candidates.find(url => isHeroImageReady(url)) || candidates[0] || '',
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [candidatesKey]
  );

  const [displaySrc, setDisplaySrc] = useState<string>(initialReadyUrl);
  const [hasFailedAll, setHasFailedAll] = useState<boolean>(candidates.length === 0);
  const [isLoaded, setIsLoaded] = useState<boolean>(() =>
    Boolean(initialReadyUrl && isHeroImageReady(initialReadyUrl))
  );
  const [isStalled, setIsStalled] = useState<boolean>(false);

  const lastValidSrcRef = useRef<string>(
    initialReadyUrl && isHeroImageReady(initialReadyUrl) ? initialReadyUrl : ''
  );
  const requestIdRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
    };
  }, []);

  useEffect(() => {
    const myRequestId = ++requestIdRef.current;

    if (candidates.length === 0) {
      setDisplaySrc('');
      setHasFailedAll(true);
      setIsLoaded(false);
      setIsStalled(false);
      return;
    }

    // Fast path: if any candidate is already cached and decoded, commit immediately
    const cachedUrl = candidates.find(url => isHeroImageReady(url));
    if (cachedUrl) {
      lastValidSrcRef.current = cachedUrl;
      setDisplaySrc(cachedUrl);
      setHasFailedAll(false);
      setIsLoaded(true);
      setIsStalled(false);
      return;
    }

    // Check if the currently mounted <img> element already finished loading this URL natively
    const domEl = imgRef.current;
    if (domEl && domEl.complete && domEl.naturalWidth > 0 && candidates.includes(domEl.currentSrc || domEl.src)) {
      const loadedUrl = domEl.currentSrc || domEl.src;
      markHeroImageReady(loadedUrl, true);
      lastValidSrcRef.current = loadedUrl;
      setDisplaySrc(loadedUrl);
      setHasFailedAll(false);
      setIsLoaded(true);
      setIsStalled(false);
      return;
    }

    setHasFailedAll(false);
    setDisplaySrc(candidates[0]);
    setIsLoaded(false);
    setIsStalled(false);

    const controller = new AbortController();

    (async () => {
      for (const candidateUrl of candidates) {
        if (!mountedRef.current || requestIdRef.current !== myRequestId || controller.signal.aborted) {
          return;
        }
        const ok = await preloadAndDecodeHeroImage(candidateUrl, controller.signal);
        if (!mountedRef.current || requestIdRef.current !== myRequestId || controller.signal.aborted) {
          return;
        }
        if (ok) {
          lastValidSrcRef.current = candidateUrl;
          setDisplaySrc(candidateUrl);
          setHasFailedAll(false);
          setIsLoaded(true);
          setIsStalled(false);
          return;
        }
      }

      if (mountedRef.current && requestIdRef.current === myRequestId && !controller.signal.aborted) {
        setHasFailedAll(true);
        setIsLoaded(false);
      }
    })();

    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidatesKey]);

  const stableUnderlaySrc = lastValidSrcRef.current;
  const activeUrl = displaySrc || candidates[0] || '';
  const showActiveDirectly = isLoaded || !stableUnderlaySrc;

  useEffect(() => {
    if (!activeUrl || isLoaded || hasFailedAll || typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      const el = imgRef.current;
      if (el && el.complete && el.naturalWidth > 0) {
        setIsLoaded(true);
        setIsStalled(false);
        return;
      }
      setIsStalled(true);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [activeUrl, isLoaded, hasFailedAll]);

  const isStagnant = hasFailedAll || isStalled || !activeUrl;

  const handleStagnantRetry = useCallback((nonce: string) => {
    clearHeroArtworkErrors();
    setHasFailedAll(false);
    setIsStalled(false);
    setStagnantRetryNonce(nonce);
  }, []);

  useStagnantPosterRetry(
    isStagnant,
    handleStagnantRetry,
    `${src || ''}|${fallbackSrc || ''}|${posterRefreshToken}`
  );

  return (
    <div
      data-poster-stagnant={isStagnant ? 'true' : undefined}
      className={`relative w-full h-full overflow-hidden bg-[#07080d] ${className}`}
    >
      {/* Last valid image remains visible underneath until incoming image is decoded */}
      {stableUnderlaySrc && stableUnderlaySrc !== activeUrl && (
        <img
          src={stableUnderlaySrc}
          alt=""
          aria-hidden="true"
          data-poster-managed="true"
          draggable={false}
          referrerPolicy="no-referrer"
          className={`absolute inset-0 w-full h-full object-cover ${objectPositionClassName}`}
        />
      )}

      {!hasFailedAll && activeUrl ? (
        <img
          ref={imgRef}
          src={activeUrl}
          alt={alt}
          data-poster-managed="true"
          data-poster-stagnant={isStagnant ? 'true' : undefined}
          draggable={false}
          referrerPolicy="no-referrer"
          loading="eager"
          decoding="async"
          onLoad={() => {
            if (!mountedRef.current) return;
            markHeroImageReady(activeUrl, true);
            lastValidSrcRef.current = activeUrl;
            setIsLoaded(true);
            setHasFailedAll(false);
            setIsStalled(false);
          }}
          onError={() => {
            if (!mountedRef.current) return;
            markHeroImageError(activeUrl);
            const currentIndex = candidates.indexOf(activeUrl);
            const nextCandidate = currentIndex >= 0 ? candidates[currentIndex + 1] : undefined;
            if (nextCandidate) {
              setDisplaySrc(nextCandidate);
              setIsLoaded(isHeroImageReady(nextCandidate));
            } else {
              setHasFailedAll(true);
              setIsLoaded(false);
            }
          }}
          className={`absolute inset-0 w-full h-full object-cover ${objectPositionClassName} ${
            showActiveDirectly ? 'opacity-100' : 'opacity-0 transition-opacity duration-150'
          }`}
        />
      ) : !stableUnderlaySrc ? (
        <div
          aria-label={alt}
          className="absolute inset-0 w-full h-full bg-gradient-to-br from-zinc-900 via-[#0c0d13] to-[#050507]"
        />
      ) : null}
    </div>
  );
};
