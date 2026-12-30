import crypto from 'crypto';
import net from 'net';

export interface CoverMetaEntry {
  url: string;
  etag?: string;
  lastModified?: string;
  contentLength?: string;
  contentHash: string;
  revision: number;
  lastCheckedAt: number;
}

export interface CoverImageFetchResult {
  ok: boolean;
  status: number;
  notModifiedForClient?: boolean;
  changed: boolean;
  revision: number;
  etag?: string;
  lastModified?: string;
  contentType?: string;
  buffer?: Buffer;
  error?: string;
}

export interface CoverRevalidateResult {
  url: string;
  ok: boolean;
  changed: boolean;
  revision: number;
  etag?: string;
  lastModified?: string;
  status: number;
  error?: string;
}

const MAX_META_ENTRIES = 600;
const UPSTREAM_TIMEOUT_MS = 10000;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024; // 12 MB safety cap

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  const ipVersion = net.isIP(host);
  if (ipVersion === 4) {
    const parts = host.split('.').map(n => Number(n));
    if (parts.length !== 4 || parts.some(n => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  } else if (ipVersion === 6) {
    if (
      host === '::1' ||
      host.startsWith('fe80:') ||
      host.startsWith('fc') ||
      host.startsWith('fd')
    ) {
      return true;
    }
  }
  return false;
}

export function isSafeCoverImageUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    if (!parsed.hostname || isPrivateOrLoopbackHost(parsed.hostname)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function normalizeEtag(etag: string | null | undefined): string | undefined {
  if (!etag) return undefined;
  const trimmed = etag.trim();
  return trimmed || undefined;
}

class XperienceCoverService {
  // Stores only lightweight content-hash/revision metadata for change detection;
  // image bytes are NEVER cached so dynamic URLs always serve the latest upstream artwork.
  private metaCache = new Map<string, CoverMetaEntry>();
  private inFlight = new Map<string, Promise<CoverImageFetchResult>>();

  private setMetaEntry(url: string, entry: CoverMetaEntry): void {
    if (this.metaCache.has(url)) {
      this.metaCache.delete(url);
    } else if (this.metaCache.size >= MAX_META_ENTRIES) {
      const oldestKey = this.metaCache.keys().next().value;
      if (oldestKey) this.metaCache.delete(oldestKey);
    }
    this.metaCache.set(url, entry);
  }

  clearCache(): void {
    this.metaCache.clear();
    this.inFlight.clear();
  }

  getCachedMeta(rawUrl: string): Pick<CoverMetaEntry, 'etag' | 'lastModified' | 'revision' | 'lastCheckedAt'> | null {
    const entry = this.metaCache.get(rawUrl);
    if (!entry) return null;
    return {
      etag: entry.etag,
      lastModified: entry.lastModified,
      revision: entry.revision,
      lastCheckedAt: entry.lastCheckedAt
    };
  }

  async getCoverImage(
    rawUrl: string,
    opts?: {
      forceRefresh?: boolean;
      revalidate?: boolean;
      ifNoneMatch?: string | string[];
      ifModifiedSince?: string | string[];
    }
  ): Promise<CoverImageFetchResult> {
    if (!isSafeCoverImageUrl(rawUrl)) {
      return {
        ok: false,
        status: 400,
        changed: false,
        revision: 0,
        error: 'Invalid cover image URL'
      };
    }

    const url = rawUrl.trim();
    const existingFlight = this.inFlight.get(url);
    if (existingFlight && !opts?.forceRefresh) {
      return existingFlight;
    }

    const run = (async (): Promise<CoverImageFetchResult> => {
      const prior = this.metaCache.get(url);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

      try {
        // Always fetch live bytes directly from the exact dynamic URL with caching disabled.
        const upstream = await fetch(url, {
          method: 'GET',
          redirect: 'follow',
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; PineapplePlus/3.7)',
            Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            Pragma: 'no-cache'
          },
          cache: 'no-store',
          signal: controller.signal
        });

        if (upstream.url && !isSafeCoverImageUrl(upstream.url)) {
          return {
            ok: false,
            status: 403,
            changed: false,
            revision: 0,
            error: 'Redirected to unsafe cover image host'
          };
        }

        if (!upstream.ok) {
          this.metaCache.delete(url);
          return {
            ok: false,
            status: upstream.status || 502,
            changed: false,
            revision: 0,
            error: `Upstream returned HTTP ${upstream.status}`
          };
        }

        const contentType = upstream.headers.get('content-type') || 'image/webp';
        if (
          !contentType.toLowerCase().startsWith('image/') &&
          !contentType.toLowerCase().includes('octet-stream')
        ) {
          this.metaCache.delete(url);
          return {
            ok: false,
            status: 502,
            changed: false,
            revision: 0,
            error: `Unexpected content-type: ${contentType}`
          };
        }

        const arrayBuf = await upstream.arrayBuffer();
        if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_IMAGE_BYTES) {
          this.metaCache.delete(url);
          return {
            ok: false,
            status: 502,
            changed: false,
            revision: 0,
            error: arrayBuf.byteLength === 0 ? 'Empty image response' : 'Image exceeded size cap'
          };
        }

        const buffer = Buffer.from(arrayBuf);
        const contentHash = crypto.createHash('sha1').update(buffer).digest('hex');
        const resEtag = normalizeEtag(upstream.headers.get('etag')) || `"${contentHash}"`;
        const resLastMod = upstream.headers.get('last-modified')?.trim() || undefined;
        const resLen = upstream.headers.get('content-length')?.trim() || String(buffer.byteLength);

        const changed = Boolean(prior && prior.contentHash !== contentHash);
        const revision = prior ? (changed ? prior.revision + 1 : prior.revision) : 1;

        this.setMetaEntry(url, {
          url,
          etag: resEtag,
          lastModified: resLastMod,
          contentLength: resLen,
          contentHash,
          revision,
          lastCheckedAt: Date.now()
        });

        return {
          ok: true,
          status: 200,
          notModifiedForClient: false,
          changed,
          revision,
          etag: resEtag,
          lastModified: resLastMod,
          contentType,
          buffer
        };
      } catch (err: any) {
        this.metaCache.delete(url);
        return {
          ok: false,
          status: 502,
          changed: false,
          revision: 0,
          error: err?.name === 'AbortError' ? 'Cover image request timed out' : err?.message || 'Fetch failed'
        };
      } finally {
        clearTimeout(timer);
      }
    })();

    const wrapped = run.finally(() => {
      if (this.inFlight.get(url) === wrapped) {
        this.inFlight.delete(url);
      }
    });
    this.inFlight.set(url, wrapped);
    return wrapped;
  }

  async revalidateCovers(
    rawUrls: string[],
    opts?: { force?: boolean }
  ): Promise<CoverRevalidateResult[]> {
    const uniqueUrls = Array.from(
      new Set(
        rawUrls
          .map(u => (typeof u === 'string' ? u.trim() : ''))
          .filter(u => Boolean(u))
      )
    ).slice(0, 60);

    const results: CoverRevalidateResult[] = new Array(uniqueUrls.length);
    const CONCURRENCY = 6;
    let cursor = 0;

    const worker = async () => {
      while (cursor < uniqueUrls.length) {
        const idx = cursor++;
        const url = uniqueUrls[idx];
        const res = await this.getCoverImage(url, {
          forceRefresh: Boolean(opts?.force),
          revalidate: true
        });
        results[idx] = {
          url,
          ok: res.ok,
          changed: res.changed,
          revision: res.revision,
          etag: res.etag,
          lastModified: res.lastModified,
          status: res.status,
          error: res.error
        };
      }
    };

    const workers = Array.from({ length: Math.min(CONCURRENCY, uniqueUrls.length) }, () => worker());
    await Promise.all(workers);
    return results;
  }
}

export const xperienceCoverService = new XperienceCoverService();
