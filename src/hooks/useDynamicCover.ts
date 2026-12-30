import { useEffect, useState } from 'react';
import { api } from '../services/api.js';
import { isMobileNodeServerReady, resolveApiUrl } from '../services/embeddedLocalServer.js';

export interface DynamicCoverStateEntry {
  revision: number;
  status: 'idle' | 'ok' | 'error';
  recoveryEpoch: number;
  lastCheckedAt: number;
}

export interface CoverRevalidateItem {
  url: string;
  ok: boolean;
  changed: boolean;
  revision: number;
  etag?: string;
  lastModified?: string;
  status: number;
  error?: string;
}

const DEFAULT_ENTRY: DynamicCoverStateEntry = {
  revision: 0,
  status: 'idle',
  recoveryEpoch: 0,
  lastCheckedAt: 0
};

const coverStateMap = new Map<string, DynamicCoverStateEntry>();
const listenersMap = new Map<string, Set<() => void>>();
const inFlightUrls = new Map<string, Promise<void>>();

let clientCacheEpoch = 0;

function isExternalHttpUrl(url: string | undefined | null): url is string {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed);
}

function notifyUrl(url: string) {
  const listeners = listenersMap.get(url);
  if (!listeners) return;
  listeners.forEach(cb => cb());
}

export function buildDynamicCoverUrl(
  originalUrl?: string | null,
  revision?: number,
  recoveryEpoch?: number
): string {
  if (!originalUrl || typeof originalUrl !== 'string') return '';
  const trimmed = originalUrl.trim();
  if (!trimmed) return '';
  if (!isExternalHttpUrl(trimmed)) {
    return trimmed;
  }

  // On Android APK cold start, load direct HTTPS CDN artwork immediately until loopback Node binds
  if (!isMobileNodeServerReady()) {
    return trimmed;
  }

  const params = new URLSearchParams();
  params.set('url', trimmed);
  if (revision && revision > 1) {
    params.set('rev', String(revision));
  }
  if (recoveryEpoch && recoveryEpoch > 0) {
    params.set('retry', String(recoveryEpoch));
  }
  if (clientCacheEpoch > 0) {
    params.set('epoch', String(clientCacheEpoch));
  }
  return resolveApiUrl(`/api/xperience/cover-image?${params.toString()}`);
}

export function applyDynamicCoverResults(
  results: CoverRevalidateItem[] | undefined,
  opts?: { force?: boolean }
): void {
  if (!Array.isArray(results) || results.length === 0) return;
  const now = Date.now();
  const forced = Boolean(opts?.force);

  for (const r of results) {
    if (!r?.url) continue;
    const url = r.url.trim();
    const prev = coverStateMap.get(url) || DEFAULT_ENTRY;

    if (r.ok) {
      const nextRevision =
        r.revision > 0 ? Math.max(prev.revision, r.revision) : prev.revision;
      const revisionChanged = nextRevision !== prev.revision && nextRevision > 1;
      const recoveredFromError = prev.status === 'error';
      const bumpRecovery = (recoveredFromError && !revisionChanged) || (forced && !revisionChanged);

      const next: DynamicCoverStateEntry = {
        revision: nextRevision,
        status: 'ok',
        recoveryEpoch: bumpRecovery ? prev.recoveryEpoch + 1 : prev.recoveryEpoch,
        lastCheckedAt: now
      };
      coverStateMap.set(url, next);

      if (revisionChanged || bumpRecovery || prev.status !== 'ok') {
        notifyUrl(url);
      }
    } else {
      const next: DynamicCoverStateEntry = {
        ...prev,
        status: 'error',
        lastCheckedAt: now
      };
      coverStateMap.set(url, next);
      if (prev.status !== 'error') {
        notifyUrl(url);
      }
    }
  }
}

export async function revalidateDynamicCovers(
  rawUrls: Array<string | undefined | null>,
  opts?: { force?: boolean; minIntervalMs?: number }
): Promise<void> {
  const now = Date.now();
  const minIntervalMs = opts?.minIntervalMs ?? 0;
  const force = Boolean(opts?.force);

  const uniqueUrls = Array.from(
    new Set(
      rawUrls
        .map(u => (typeof u === 'string' ? u.trim() : ''))
        .filter((u): u is string => isExternalHttpUrl(u))
    )
  );

  const toCheck = uniqueUrls.filter(url => {
    if (inFlightUrls.has(url)) return false;
    if (force || minIntervalMs <= 0) return true;
    const prev = coverStateMap.get(url);
    if (!prev || prev.status === 'error') return true;
    return now - prev.lastCheckedAt >= minIntervalMs;
  });

  if (toCheck.length === 0) return;

  const MAX_REVALIDATE_BATCH = 60;
  const chunks: string[][] = [];
  for (let i = 0; i < toCheck.length; i += MAX_REVALIDATE_BATCH) {
    chunks.push(toCheck.slice(i, i + MAX_REVALIDATE_BATCH));
  }

  for (const chunk of chunks) {
    const batchPromise = api
      .revalidateXperienceCovers(chunk, force)
      .then(res => {
        applyDynamicCoverResults(res?.results, { force });
      })
      .catch(() => {
        // Fail gracefully without throwing so existing fallback images remain intact
      })
      .finally(() => {
        for (const u of chunk) {
          if (inFlightUrls.get(u) === batchPromise) {
            inFlightUrls.delete(u);
          }
        }
      });

    for (const u of chunk) {
      inFlightUrls.set(u, batchPromise);
    }

    await batchPromise;
  }
}

export function getDynamicCoverSnapshot(originalUrl?: string | null): DynamicCoverStateEntry {
  if (!originalUrl || typeof originalUrl !== 'string') return DEFAULT_ENTRY;
  return coverStateMap.get(originalUrl.trim()) || DEFAULT_ENTRY;
}

export function markDynamicCoverError(originalUrl?: string | null): void {
  if (!originalUrl || typeof originalUrl !== 'string') return;
  const url = originalUrl.trim();
  if (!isExternalHttpUrl(url)) return;
  const prev = coverStateMap.get(url) || DEFAULT_ENTRY;
  if (prev.status === 'error') return;
  coverStateMap.set(url, { ...prev, status: 'error' });
  notifyUrl(url);
}

export function markDynamicCoverLoaded(originalUrl?: string | null): void {
  if (!originalUrl || typeof originalUrl !== 'string') return;
  const url = originalUrl.trim();
  if (!isExternalHttpUrl(url)) return;
  const prev = coverStateMap.get(url) || DEFAULT_ENTRY;
  if (prev.status === 'ok') return;
  coverStateMap.set(url, {
    ...prev,
    status: 'ok',
    lastCheckedAt: prev.lastCheckedAt || Date.now()
  });
}

export function useDynamicCover(originalUrl?: string | null): {
  src: string;
  originalUrl: string;
  revision: number;
  recoveryEpoch: number;
  status: 'idle' | 'ok' | 'error';
} {
  const cleanUrl = typeof originalUrl === 'string' ? originalUrl.trim() : '';
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!cleanUrl || !isExternalHttpUrl(cleanUrl)) return;
    let set = listenersMap.get(cleanUrl);
    if (!set) {
      set = new Set();
      listenersMap.set(cleanUrl, set);
    }
    const listener = () => setTick(t => t + 1);
    set.add(listener);
    const onMobileReady = () => setTick(t => t + 1);
    if (typeof window !== 'undefined') {
      window.addEventListener('pineapple-mobile-node-ready', onMobileReady);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('pineapple-mobile-node-ready', onMobileReady);
      }
      const current = listenersMap.get(cleanUrl);
      if (current) {
        current.delete(listener);
        if (current.size === 0) listenersMap.delete(cleanUrl);
      }
    };
  }, [cleanUrl]);

  const entry = getDynamicCoverSnapshot(cleanUrl);
  const src = buildDynamicCoverUrl(cleanUrl, entry.revision, entry.recoveryEpoch);

  return {
    src,
    originalUrl: cleanUrl,
    revision: entry.revision,
    recoveryEpoch: entry.recoveryEpoch,
    status: entry.status
  };
}

export async function revalidateStagnantDynamicCovers(options?: {
  includeAllActive?: boolean;
}): Promise<number> {
  const stagnantSet = new Set<string>();
  const includeAllActive = Boolean(options?.includeAllActive);

  for (const [url, entry] of coverStateMap.entries()) {
    if (includeAllActive || entry.status !== 'ok') {
      stagnantSet.add(url);
    }
  }
  for (const url of listenersMap.keys()) {
    const entry = coverStateMap.get(url);
    if (includeAllActive || !entry || entry.status !== 'ok') {
      stagnantSet.add(url);
    }
  }
  const urls = Array.from(stagnantSet);
  if (urls.length === 0) return 0;
  await revalidateDynamicCovers(urls, { force: true });
  return urls.length;
}

export function clearClientDynamicCoverCache(): void {
  clientCacheEpoch += 1;
  coverStateMap.clear();
  inFlightUrls.clear();
  listenersMap.forEach(listeners => listeners.forEach(cb => cb()));
}

