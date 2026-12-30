import { useEffect, useRef, useState } from 'react';
import {
  api,
  bumpManualPosterRefreshNonce,
  getMsUntilNextPosterRefresh,
  getPosterRefreshToken,
  withPosterRefreshParam
} from '../services/api.js';
import { clearHeroArtworkCache, clearHeroArtworkErrors } from '../utils/heroArtworkCache.js';
import {
  clearClientDynamicCoverCache,
  revalidateStagnantDynamicCovers
} from './useDynamicCover.js';

type Listener = (token: string) => void;

const STAGNANT_POSTER_REFRESH_EVENT = 'stagnant-poster-refresh';

let currentToken = getPosterRefreshToken();
const listeners = new Set<Listener>();
let timerId: number | null = null;
let globalEventsBound = false;

function notifyAll(nextToken: string) {
  currentToken = nextToken;
  listeners.forEach(listener => listener(currentToken));
}

function syncAndSchedule() {
  const latest = getPosterRefreshToken();
  if (latest !== currentToken) {
    notifyAll(latest);
  }

  if (typeof window === 'undefined' || listeners.size === 0) return;

  if (timerId !== null) {
    window.clearTimeout(timerId);
    timerId = null;
  }

  const delay = Math.min(getMsUntilNextPosterRefresh() + 250, 2_147_483_000);
  timerId = window.setTimeout(() => {
    timerId = null;
    syncAndSchedule();
  }, delay);
}

export function triggerManualPosterRefresh(): string {
  clearHeroArtworkCache();
  api.clearPosterRelatedCaches();
  const next = bumpManualPosterRefreshNonce(Date.now());
  notifyAll(next);
  syncAndSchedule();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('manual-poster-refresh', { detail: next }));
    window.dispatchEvent(
      new CustomEvent(STAGNANT_POSTER_REFRESH_EVENT, {
        detail: { nonce: Date.now().toString(36), forceAll: true }
      })
    );
  }
  return next;
}

/**
 * Refreshes posters that are stagnant (broken, failed, fallen-back from custom pattern,
 * stalled near viewport, errored in hero/cover caches, or stale cached artwork).
 * By default (manual clicks), bumps the manual refresh token and clears/revalidates
 * client/server cover caches so both broken AND stale cached posters reload cleanly.
 */
export function refreshStagnantPosters(options?: {
  forceAll?: boolean;
  stagnantOnly?: boolean;
}): {
  refreshedCount: number;
  mode: 'stagnant' | 'all';
} {
  let stagnantCount = clearHeroArtworkErrors();
  api.clearPosterRelatedCaches();

  const stagnantOnly = Boolean(options?.stagnantOnly) && !options?.forceAll;
  const nonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

  if (typeof document !== 'undefined') {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const imgs = Array.from(document.querySelectorAll('img'));

    for (const img of imgs) {
      const src = img.getAttribute('src') || '';
      const markedStagnant = img.dataset.posterStagnant === 'true';
      const isBroken = img.complete && img.naturalWidth === 0 && Boolean(src);
      const rect = img.getBoundingClientRect();
      const nearViewport =
        rect.width > 0 &&
        rect.height > 0 &&
        rect.bottom >= -150 &&
        rect.top <= vh + 300 &&
        rect.right >= -100 &&
        rect.left <= vw + 200;
      const isStalled =
        !img.complete &&
        Boolean(src) &&
        img.dataset.posterManaged !== 'true' &&
        nearViewport;

      if (markedStagnant || isBroken || isStalled) {
        stagnantCount += 1;
      }

      // Directly bust unmanaged broken/stalled or (during manual full refresh) external poster <img> elements
      if (img.dataset.posterManaged !== 'true' && src && /^https?:|^\/api\//i.test(src)) {
        if (markedStagnant || isBroken || isStalled || !stagnantOnly) {
          img.setAttribute('src', withPosterRefreshParam(src, `s-${nonce}`));
        }
      }
    }

    const stagnantContainers = document.querySelectorAll('[data-poster-stagnant="true"]');
    stagnantCount = Math.max(stagnantCount, stagnantContainers.length);
  }

  if (!stagnantOnly || stagnantCount === 0) {
    // Clear server-side dynamic cover meta cache, then bump client epoch so visible covers reload fresh immediately
    void api.clearXperienceCoverCache().finally(() => {
      clearClientDynamicCoverCache();
    });
    triggerManualPosterRefresh();
    return { refreshedCount: stagnantCount, mode: 'all' };
  }

  void revalidateStagnantDynamicCovers({ includeAllActive: false });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(STAGNANT_POSTER_REFRESH_EVENT, {
        detail: { nonce, forceAll: false }
      })
    );
  }

  return { refreshedCount: stagnantCount, mode: 'stagnant' };
}

/**
 * Hook for poster components to automatically recover and respond to `refreshStagnantPosters`
 * only when their own poster is stagnant (failed, stalled, or fallen back).
 */
export function useStagnantPosterRetry(
  isStagnant: boolean,
  onRetry: (retryNonce: string, meta?: { isForceAll?: boolean }) => void,
  resetKey?: string
): void {
  const onRetryRef = useRef(onRetry);
  onRetryRef.current = onRetry;
  const isStagnantRef = useRef(isStagnant);
  isStagnantRef.current = isStagnant;
  const autoAttemptsRef = useRef(0);

  useEffect(() => {
    autoAttemptsRef.current = 0;
  }, [resetKey]);

  // Listen for targeted stagnant refresh events
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStagnantRefresh = (e: Event) => {
      const detail = (e as CustomEvent<{ nonce?: string; forceAll?: boolean }>).detail;
      if (isStagnantRef.current || detail?.forceAll) {
        autoAttemptsRef.current = 0;
        onRetryRef.current(detail?.nonce || Date.now().toString(36), {
          isForceAll: Boolean(detail?.forceAll)
        });
      }
    };
    window.addEventListener(STAGNANT_POSTER_REFRESH_EVENT, handleStagnantRefresh);
    return () => {
      window.removeEventListener(STAGNANT_POSTER_REFRESH_EVENT, handleStagnantRefresh);
    };
  }, []);

  // Gentle auto-recovery watchdog for stagnant posters (max 2 automatic retries per media/token)
  useEffect(() => {
    if (!isStagnant || typeof window === 'undefined') return;
    if (autoAttemptsRef.current >= 2) return;

    const delayMs = autoAttemptsRef.current === 0 ? 4500 : 8500;
    const id = window.setTimeout(() => {
      if (!isStagnantRef.current) return;
      autoAttemptsRef.current += 1;
      onRetryRef.current(`auto-${autoAttemptsRef.current}-${Date.now().toString(36)}`, {
        isForceAll: false
      });
    }, delayMs);

    return () => {
      window.clearTimeout(id);
    };
  }, [isStagnant, resetKey]);
}

function handleWake() {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  syncAndSchedule();
}

function handlePatternOrStorageChange() {
  clearHeroArtworkCache();
  const next = bumpManualPosterRefreshNonce(Date.now());
  notifyAll(next);
  syncAndSchedule();
}

function bindGlobalEvents() {
  if (globalEventsBound || typeof window === 'undefined') return;
  globalEventsBound = true;
  window.addEventListener('focus', handleWake);
  window.addEventListener('poster-pattern-changed', handlePatternOrStorageChange);
  window.addEventListener('storage', syncAndSchedule);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleWake);
  }
}

function unbindIfUnused() {
  if (listeners.size > 0) return;
  if (timerId !== null && typeof window !== 'undefined') {
    window.clearTimeout(timerId);
    timerId = null;
  }
  if (globalEventsBound && typeof window !== 'undefined') {
    window.removeEventListener('focus', handleWake);
    window.removeEventListener('poster-pattern-changed', handlePatternOrStorageChange);
    window.removeEventListener('storage', syncAndSchedule);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleWake);
    }
    globalEventsBound = false;
  }
}

export function usePosterRefreshToken(): string {
  const [token, setToken] = useState<string>(() => {
    const latest = getPosterRefreshToken();
    currentToken = latest;
    return latest;
  });

  useEffect(() => {
    const listener: Listener = next => setToken(next);
    listeners.add(listener);
    bindGlobalEvents();
    syncAndSchedule();
    if (token !== currentToken) {
      setToken(currentToken);
    }

    return () => {
      listeners.delete(listener);
      unbindIfUnused();
    };
  }, []);

  return token;
}
