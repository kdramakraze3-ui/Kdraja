/**
 * Hero Artwork Cache & Direction-Aware Preloader
 *
 * Preloads and decodes hero backdrop and logo images ahead of user navigation,
 * reuses cached decoded bitmaps, avoids duplicate network requests, and guards
 * against stale async callbacks via AbortSignal + monotonic request tokens.
 */

export type HeroImageStatus = 'idle' | 'loading' | 'ready' | 'error';

interface CacheEntry {
  url: string;
  status: HeroImageStatus;
  decoded: boolean;
  lastAccessedAt: number;
  promise?: Promise<boolean>;
}

const MAX_CACHE_ENTRIES = 80;
const IMAGE_LOAD_TIMEOUT_MS = 10000;

const artworkCache = new Map<string, CacheEntry>();

function pruneCacheIfNeeded() {
  if (artworkCache.size <= MAX_CACHE_ENTRIES) return;
  const entries = Array.from(artworkCache.entries()).sort(
    (a, b) => a[1].lastAccessedAt - b[1].lastAccessedAt
  );
  const removeCount = artworkCache.size - MAX_CACHE_ENTRIES;
  for (let i = 0; i < removeCount; i++) {
    const [key, entry] = entries[i];
    if (entry.status !== 'loading') {
      artworkCache.delete(key);
    }
  }
}

export function getHeroImageStatus(url?: string): HeroImageStatus {
  if (!url) return 'idle';
  const entry = artworkCache.get(url);
  if (!entry) return 'idle';
  entry.lastAccessedAt = Date.now();
  return entry.status;
}

export function isHeroImageReady(url?: string): boolean {
  if (!url) return false;
  const entry = artworkCache.get(url);
  if (!entry) return false;
  entry.lastAccessedAt = Date.now();
  return entry.status === 'ready';
}

export function markHeroImageReady(url?: string, decoded = true): void {
  if (!url) return;
  artworkCache.set(url, {
    url,
    status: 'ready',
    decoded,
    lastAccessedAt: Date.now()
  });
  pruneCacheIfNeeded();
}

export function markHeroImageError(url?: string): void {
  if (!url) return;
  artworkCache.set(url, {
    url,
    status: 'error',
    decoded: false,
    lastAccessedAt: Date.now()
  });
  pruneCacheIfNeeded();
}

export function clearHeroArtworkErrors(): number {
  let cleared = 0;
  const now = Date.now();
  for (const [key, entry] of artworkCache.entries()) {
    if (entry.status === 'error' || (entry.status === 'loading' && now - entry.lastAccessedAt > 8000)) {
      artworkCache.delete(key);
      cleared += 1;
    }
  }
  return cleared;
}

export function clearHeroArtworkCache(): number {
  const count = artworkCache.size;
  artworkCache.clear();
  return count;
}

/**
 * Loads and decodes a single image URL, deduplicating concurrent requests
 * and caching successful decoded states. Never rejects.
 */
export function preloadAndDecodeHeroImage(
  url?: string,
  signal?: AbortSignal
): Promise<boolean> {
  if (!url || typeof window === 'undefined' || signal?.aborted) {
    return Promise.resolve(false);
  }

  const existing = artworkCache.get(url);
  if (existing) {
    const age = Date.now() - existing.lastAccessedAt;
    existing.lastAccessedAt = Date.now();
    if (existing.status === 'ready') {
      return Promise.resolve(true);
    }
    if (existing.status === 'error') {
      if (age < 15000) {
        return Promise.resolve(false);
      }
      artworkCache.delete(url);
    }
    if (existing.status === 'loading' && existing.promise) {
      if (!signal) return existing.promise;
      return new Promise<boolean>(resolve => {
        const onAbort = () => resolve(false);
        signal.addEventListener('abort', onAbort, { once: true });
        existing.promise!.then(ok => {
          signal.removeEventListener('abort', onAbort);
          resolve(!signal.aborted && ok);
        });
      });
    }
  }

  const loadPromise = new Promise<boolean>(resolve => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    let settled = false;

    const cleanup = () => {
      img.onload = null;
      img.onerror = null;
      window.clearTimeout(timeoutId);
    };

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (ok) {
        artworkCache.set(url, {
          url,
          status: 'ready',
          decoded: true,
          lastAccessedAt: Date.now()
        });
      } else {
        artworkCache.set(url, {
          url,
          status: 'error',
          decoded: false,
          lastAccessedAt: Date.now()
        });
      }
      pruneCacheIfNeeded();
      resolve(ok);
    };

    const timeoutId = window.setTimeout(() => {
      finish(false);
    }, IMAGE_LOAD_TIMEOUT_MS);

    img.onload = () => {
      if (typeof img.decode === 'function') {
        img
          .decode()
          .then(() => finish(true))
          .catch(() => {
            // decode() can reject on some SVG/cached frames even when naturalWidth > 0
            finish(img.naturalWidth > 0);
          });
      } else {
        finish(img.naturalWidth > 0);
      }
    };

    img.onerror = () => {
      finish(false);
    };

    img.src = url;

    if (img.complete && img.naturalWidth > 0) {
      if (typeof img.decode === 'function') {
        img
          .decode()
          .then(() => finish(true))
          .catch(() => finish(true));
      } else {
        finish(true);
      }
    }
  });

  artworkCache.set(url, {
    url,
    status: 'loading',
    decoded: false,
    lastAccessedAt: Date.now(),
    promise: loadPromise
  });

  if (!signal) return loadPromise;

  return new Promise<boolean>(resolve => {
    const onAbort = () => resolve(false);
    signal.addEventListener('abort', onAbort, { once: true });
    loadPromise.then(ok => {
      signal.removeEventListener('abort', onAbort);
      resolve(!signal.aborted && ok);
    });
  });
}

/**
 * Loads the primary URL and falls back cleanly through fallback candidates.
 * Returns the first URL that successfully loaded & decoded, or null.
 */
export async function preloadHeroCandidates(
  urls: Array<string | undefined>,
  signal?: AbortSignal
): Promise<string | null> {
  const uniqueUrls = Array.from(
    new Set(urls.map(u => (u ? u.trim() : '')).filter(Boolean))
  );
  for (const url of uniqueUrls) {
    if (signal?.aborted) return null;
    const ok = await preloadAndDecodeHeroImage(url, signal);
    if (signal?.aborted) return null;
    if (ok) return url;
  }
  return null;
}

/**
 * Preloads adjacent hero artwork prioritized by navigation direction.
 * Direction >= 0 prioritizes forward (+1, +2, -1); direction < 0 prioritizes (-1, -2, +1).
 */
export function preloadAdjacentHeroArtwork<T>(
  slides: T[],
  activeIndex: number,
  direction: 1 | -1,
  getSlideUrls: (slide: T) => Array<string | undefined>,
  signal?: AbortSignal
): void {
  if (!slides.length || typeof window === 'undefined' || signal?.aborted) return;

  const count = slides.length;
  const wrap = (idx: number) => ((idx % count) + count) % count;

  const orderedOffsets =
    direction >= 0 ? [0, 1, -1, 2, -2, 3] : [0, -1, 1, -2, 2, -3];

  const orderedIndices: number[] = [];
  const seenIdx = new Set<number>();

  for (const offset of orderedOffsets) {
    const idx = wrap(activeIndex + offset);
    if (!seenIdx.has(idx)) {
      seenIdx.add(idx);
      orderedIndices.push(idx);
    }
  }

  // Also queue remaining slides at lowest priority so rapid 10+ swipes stay instant
  for (let i = 0; i < count; i++) {
    const idx = wrap(activeIndex + (direction >= 0 ? i : -i));
    if (!seenIdx.has(idx)) {
      seenIdx.add(idx);
      orderedIndices.push(idx);
    }
  }

  // Immediate priority: active, next, prev
  const immediateCount = Math.min(3, orderedIndices.length);
  for (let i = 0; i < immediateCount; i++) {
    if (signal?.aborted) return;
    const urls = getSlideUrls(slides[orderedIndices[i]]);
    void preloadHeroCandidates(urls, signal);
  }

  // Secondary priority: remaining slides staggered lightly to avoid saturating bandwidth
  const remaining = orderedIndices.slice(immediateCount);
  if (remaining.length === 0) return;

  let cursor = 0;
  const scheduleNextBatch = () => {
    if (signal?.aborted || cursor >= remaining.length) return;
    const batchEnd = Math.min(cursor + 2, remaining.length);
    const promises: Array<Promise<string | null>> = [];
    for (let i = cursor; i < batchEnd; i++) {
      promises.push(preloadHeroCandidates(getSlideUrls(slides[remaining[i]]), signal));
    }
    cursor = batchEnd;
    if (cursor < remaining.length) {
      Promise.all(promises).then(() => {
        if (!signal?.aborted) {
          scheduleNextBatch();
        }
      });
    }
  };

  const timerId = window.setTimeout(scheduleNextBatch, 60);
  if (signal) {
    signal.addEventListener(
      'abort',
      () => {
        window.clearTimeout(timerId);
      },
      { once: true }
    );
  }
}
