import net from 'net';

export interface HubCloudMirror {
  label: string;
  url: string;
  via: 'fsl' | 'pixeldrain' | '10gbps' | 'direct';
}

export interface HubCloudResolvedResult {
  originalUrl: string;
  candidates: string[];
  mirrors?: HubCloudMirror[];
  headers: Record<string, string>;
  filename?: string;
  fileSize?: string;
  contentLength?: number;
  isMkv: boolean;
  resolvedVia: 'fsl' | 'pixeldrain' | '10gbps' | 'direct';
  expiresAt: number;
  quotaBlocked?: boolean;
  tenGbpsPending?: boolean;
  deadReason?: string;
}

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const HUBCLOUD_CACHE_TTL_MS = 10 * 60 * 1000;
const HUBCLOUD_WORKER_CACHE_TTL_MS = 4 * 60 * 1000;
const HUBCLOUD_DEAD_CACHE_TTL_MS = 60 * 1000;
const hubcloudCache = new Map<string, HubCloudResolvedResult>();
const hubcloudDeadCache = new Map<string, number>();
const hubcloudInFlight = new Map<string, Promise<HubCloudResolvedResult | null>>();

export function invalidateHubCloudCache(rawUrl?: string): void {
  if (!rawUrl || typeof rawUrl !== 'string') return;
  const key = rawUrl.trim();
  hubcloudCache.delete(key);
  hubcloudDeadCache.delete(key);
}

export function isDirectTokenHubCloudUrl(rawUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const lower = rawUrl.trim().toLowerCase();
  return (
    lower.includes('pixel.hubcloud.') ||
    lower.includes('gpdl.hubcloud.') ||
    lower.includes('rohitkiskk.workers.dev')
  );
}

export function isHubCloudUrl(rawUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname.toLowerCase();
    if (host.includes('hubcloud')) return true;
    if (pathname.includes('/hubcloud.php')) return true;
  } catch {
    const lower = trimmed.toLowerCase();
    if (lower.includes('hubcloud.') || lower.includes('/hubcloud.php')) return true;
  }
  return false;
}

function isBlockedPrivateHost(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase().trim();
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  if (net.isIPv4(h)) {
    const [a, b] = h.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  if (net.isIPv6(h) && (/^(?:fe8|fe9|fea|feb|fc|fd)/i.test(h) || h === '::1' || h === '::')) {
    return true;
  }
  return false;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .trim();
}

function safeDecodeURIComponent(val: string): string {
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

function extractSignedExpiryMs(urls: string[]): number | null {
  let earliest: number | null = null;
  for (const raw of urls) {
    try {
      const parsed = new URL(raw);
      const amzDate = parsed.searchParams.get('X-Amz-Date');
      const amzExpires = parsed.searchParams.get('X-Amz-Expires');
      if (amzDate && amzExpires) {
        const m = amzDate.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
        const expSec = parseInt(amzExpires, 10);
        if (m && Number.isFinite(expSec) && expSec > 0) {
          const expMs =
            Date.UTC(
              Number(m[1]),
              Number(m[2]) - 1,
              Number(m[3]),
              Number(m[4]),
              Number(m[5]),
              Number(m[6])
            ) +
            expSec * 1000;
          if (earliest === null || expMs < earliest) {
            earliest = expMs;
          }
        }
      }
      const expParam = parsed.searchParams.get('expires') || parsed.searchParams.get('expire') || parsed.searchParams.get('exp');
      if (expParam) {
        const expVal = parseInt(expParam, 10);
        if (Number.isFinite(expVal) && expVal > 0) {
          const expMs = expVal > 1e12 ? expVal : expVal * 1000;
          if (earliest === null || expMs < earliest) {
            earliest = expMs;
          }
        }
      }
    } catch {}
  }
  return earliest;
}

function isAnyCandidateExpired(urls: string[], bufferMs = 120_000): boolean {
  const earliest = extractSignedExpiryMs(urls);
  return earliest !== null && Date.now() >= earliest - bufferMs;
}

function expandPixeldrainCandidates(rawUrl: string): string[] {
  const m = rawUrl.match(/pixeldrain\.(?:com|dev)\/(?:(?:api\/file|u|d)\/)?([a-zA-Z0-9_-]+)(?:\/|\?|$)/i);
  const id = m?.[1]?.replace(/\.[a-z0-9]{2,5}$/i, '');
  if (!id || ['api', 'file', 'u', 'd', 's'].includes(id.toLowerCase())) {
    return [];
  }
  return [
    `https://pixeldrain.dev/api/file/${id}?download`,
    `https://pixeldrain.com/api/file/${id}`
  ];
}

function extractFilenameFromR2OrQuery(rawUrl: string): string | undefined {
  try {
    const parsed = new URL(rawUrl);
    const rcd =
      parsed.searchParams.get('response-content-disposition') ||
      parsed.searchParams.get('content-disposition');
    if (rcd) {
      const decoded = safeDecodeURIComponent(rcd);
      const star = decoded.match(/filename\*\s*=\s*(?:UTF-8'')?([^;\r\n]+)/i);
      const plain = decoded.match(/filename\s*=\s*"([^"]+)"/i) || decoded.match(/filename\s*=\s*([^;\r\n]+)/i);
      const fn = (star?.[1] || plain?.[1] || '').trim().replace(/^['"]+|['"]+$/g, '');
      if (fn) return fn;
    }
    const seg = parsed.pathname.split('/').filter(Boolean).pop();
    if (seg && /\.(?:mkv|mp4|m4v|avi|ts|webm|mov)$/i.test(seg)) {
      return safeDecodeURIComponent(seg);
    }
  } catch {}
  return undefined;
}

function extractFilenameFromHtml(html: string): string | undefined {
  const candidates: string[] = [];
  const headerMatches = html.matchAll(/<(?:div|h[1-6]|p|span)\b[^>]*class\s*=\s*["'][^"']*(?:card-header|title|file[-_]?name)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|h[1-6]|p|span)>/gi);
  for (const m of headerMatches) {
    const clean = decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    if (clean && clean.length > 3 && !/generate\s+direct|download\s+links/i.test(clean)) {
      candidates.push(clean);
    }
  }
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch?.[1]) {
    const cleanTitle = decodeHtmlEntities(
      titleMatch[1]
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s*\|\s*hubcloud.*$/i, '')
        .replace(/\s*-\s*hubcloud.*$/i, '')
        .replace(/\s+/g, ' ')
        .trim()
    );
    if (cleanTitle && !/^(hubcloud|download|redirect)/i.test(cleanTitle)) {
      candidates.push(cleanTitle);
    }
  }
  return candidates.find(c => /\.(?:mkv|mp4|avi|webm|m4v)$/i.test(c)) || candidates[0];
}

function extractSizeFromHtml(html: string): string | undefined {
  const cleanText = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const m =
    cleanText.match(/(?:File\s*Size|Size)\s*[:\-]?\s*(\d+(?:\.\d+)?\s*(?:GB|MB|TB))/i) ||
    cleanText.match(/\[(\d+(?:\.\d+)?\s*(?:GB|MB))\]/i);
  return m?.[1]?.trim();
}

interface ExtractedPageLinks {
  fslUrls: string[];
  pixeldrainUrls: string[];
  tenGbpsUrls: string[];
  nextHopUrls: string[];
}

function extractPageLinks(html: string, baseUrl: string): ExtractedPageLinks {
  const fslUrls: string[] = [];
  const pixeldrainUrls: string[] = [];
  const tenGbpsUrls: string[] = [];
  const nextHopUrls: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (list: string[], url: string) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    list.push(url);
  };

  const toAbs = (raw: string): string | null => {
    const cleaned = decodeHtmlEntities(raw).replace(/[\r\n\t]/g, '').trim();
    if (!cleaned || cleaned.startsWith('#') || /^javascript:/i.test(cleaned)) return null;
    try {
      const abs = new URL(cleaned, baseUrl).toString();
      if (!/^https?:\/\//i.test(abs)) return null;
      const parsed = new URL(abs);
      if (isBlockedPrivateHost(parsed.hostname)) return null;
      return abs;
    } catch {
      return null;
    }
  };

  const isIgnoredAdLink = (u: string, label: string): boolean => {
    const l = u.toLowerCase();
    const t = label.toLowerCase();
    return (
      l.includes('t.me/') ||
      l.includes('telegram.') ||
      l.includes('whatsapp.') ||
      l.includes('instagram.') ||
      l.includes('discord.') ||
      t.includes('telegram') ||
      t.includes('join channel')
    );
  };

  const anchorRegex = /<a\b[^>]*href\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = anchorRegex.exec(html)) !== null) {
    const rawHref = match[1] || match[2] || match[3] || '';
    const innerText = decodeHtmlEntities(match[4].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    const abs = toAbs(rawHref);
    if (!abs || abs === baseUrl || isIgnoredAdLink(abs, innerText)) continue;

    const lowerUrl = abs.toLowerCase();
    const lowerText = innerText.toLowerCase();

    if (lowerUrl.includes('/hubcloud.php')) {
      pushUnique(nextHopUrls, abs);
      continue;
    }

    if (
      lowerUrl.includes('r2.cloudflarestorage.com') ||
      lowerUrl.includes('.r2.dev/') ||
      lowerUrl.includes('.amazonaws.com/') ||
      lowerUrl.includes('storage.googleapis.com/') ||
      /\bfsl\b|fsl\s*server|fast\s*cloud|s3\s*server/i.test(lowerText)
    ) {
      if (!isHubCloudUrl(abs)) {
        pushUnique(fslUrls, abs);
        continue;
      }
    }

    if (lowerUrl.includes('pixeldrain.com') || lowerUrl.includes('pixeldrain.dev')) {
      for (const pd of expandPixeldrainCandidates(abs)) {
        pushUnique(pixeldrainUrls, pd);
      }
      continue;
    }

    if (
      lowerUrl.includes('pixel.hubcloud.') ||
      lowerUrl.includes('rohitkiskk.workers.dev') ||
      lowerUrl.includes('cryptonewz.online') ||
      lowerUrl.includes('video-downloads.googleusercontent.com') ||
      /10\s*gbps/i.test(lowerText)
    ) {
      pushUnique(tenGbpsUrls, abs);
      continue;
    }

    if (lowerUrl.includes('hbplay.pages.dev')) {
      try {
        const hbParsed = new URL(abs);
        const b64 = hbParsed.searchParams.get('u');
        if (b64) {
          const decoded = Buffer.from(b64, 'base64').toString('utf8').trim();
          const hbTarget = toAbs(decoded);
          if (hbTarget && !isHubCloudUrl(hbTarget)) {
            pushUnique(fslUrls, hbTarget);
          }
        }
      } catch {}
      continue;
    }

    if (/\.(?:mp4|mkv|m4v|webm|mov|m3u8)(?:\?|$)/i.test(lowerUrl)) {
      pushUnique(fslUrls, abs);
    }
  }

  // Catch JS var url = '...' redirects on Hop 1
  const jsUrlRegex = /(?:var\s+url|window\.location(?:\.href)?|location\.replace\()\s*(?:=)?\s*["']([^"']+)["']/gi;
  while ((match = jsUrlRegex.exec(html)) !== null) {
    const abs = toAbs(match[1]);
    if (!abs || abs === baseUrl) continue;
    const lowerUrl = abs.toLowerCase();
    if (lowerUrl.includes('/hubcloud.php')) {
      pushUnique(nextHopUrls, abs);
    } else if (lowerUrl.includes('r2.cloudflarestorage.com') || lowerUrl.includes('.r2.dev/')) {
      pushUnique(fslUrls, abs);
    } else if (lowerUrl.includes('pixeldrain.com') || lowerUrl.includes('pixeldrain.dev')) {
      for (const pd of expandPixeldrainCandidates(abs)) {
        pushUnique(pixeldrainUrls, pd);
      }
    }
  }

  // Also scan raw R2 URLs in case scripts embed them outside <a> tags
  const rawR2Regex = /https:\/\/[a-z0-9.-]+\.r2\.cloudflarestorage\.com\/[^\s"'<>]+/gi;
  while ((match = rawR2Regex.exec(html)) !== null) {
    const abs = toAbs(match[0]);
    if (abs) pushUnique(fslUrls, abs);
  }

  return { fslUrls, pixeldrainUrls, tenGbpsUrls, nextHopUrls };
}

async function fetchHtmlPage(
  url: string,
  referer?: string,
  abortSignal?: AbortSignal
): Promise<{ html: string; finalUrl: string } | null> {
  try {
    const parsed = new URL(url);
    if (isBlockedPrivateHost(parsed.hostname)) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    const onAbort = () => controller.abort();
    if (abortSignal) {
      if (abortSignal.aborted) {
        clearTimeout(timer);
        return null;
      }
      abortSignal.addEventListener('abort', onAbort, { once: true });
    }

    try {
      const resp = await fetch(url, {
        headers: {
          'User-Agent': DEFAULT_USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          ...(referer ? { Referer: referer } : {})
        },
        redirect: 'follow',
        signal: controller.signal
      });
      if (!resp.ok) return null;
      const html = await resp.text();
      return { html, finalUrl: resp.url || url };
    } finally {
      clearTimeout(timer);
      if (abortSignal) abortSignal.removeEventListener('abort', onAbort);
    }
  } catch {
    return null;
  }
}

async function pollHubCloudGpqQueue(
  gpqUrl: string,
  abortSignal?: AbortSignal,
  maxPolls = 1,
  pollIntervalMs = 1200
): Promise<{ url: string | null; pending: boolean }> {
  const m = gpqUrl.match(/^(https?:\/\/[^/]+)\/gpq\/([^/?#]+)/i);
  if (!m) return { url: null, pending: false };
  const origin = m[1];
  const token = m[2];
  let sawBusy = false;

  for (let i = 0; i < Math.max(1, maxPolls); i++) {
    if (abortSignal?.aborted) return { url: null, pending: sawBusy };
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      const onAbort = () => ctrl.abort();
      abortSignal?.addEventListener('abort', onAbort, { once: true });
      let resp: globalThis.Response;
      try {
        resp = await fetch(`${origin}/gpdl/j/${token}?_=${Date.now()}`, {
          headers: {
            'User-Agent': DEFAULT_USER_AGENT,
            Referer: gpqUrl,
            'X-Requested-With': 'XMLHttpRequest'
          },
          signal: ctrl.signal
        });
      } finally {
        clearTimeout(timer);
        abortSignal?.removeEventListener('abort', onAbort);
      }

      if (!resp.ok) {
        try { await resp.body?.cancel(); } catch {}
        return { url: null, pending: sawBusy };
      }

      const json = (await resp.json().catch(() => null)) as {
        state?: string;
        url?: string;
      } | null;
      if (json?.state === 'ready' && json.url && /^https?:\/\//i.test(json.url)) {
        return { url: json.url, pending: false };
      }
      if (json?.state === 'gone' || json?.state === 'error') {
        return { url: null, pending: false };
      }
      if (json?.state === 'busy') {
        sawBusy = true;
      }
    } catch {
      return { url: null, pending: sawBusy };
    }

    if (i + 1 < maxPolls && !abortSignal?.aborted) {
      await new Promise(r => setTimeout(r, pollIntervalMs));
    }
  }
  return { url: null, pending: sawBusy };
}

async function resolve10GbpsFallback(
  initialUrl: string,
  referer: string,
  abortSignal?: AbortSignal,
  options?: { maxGpqPolls?: number; gpqPollIntervalMs?: number }
): Promise<{ url: string | null; pending?: boolean }> {
  let currentUrl = initialUrl;
  let currentReferer = referer;
  const maxGpqPolls = options?.maxGpqPolls ?? 1;
  const gpqPollIntervalMs = options?.gpqPollIntervalMs ?? 1200;

  for (let hop = 0; hop < 5; hop++) {
    try {
      const parsed = new URL(currentUrl);
      if (isBlockedPrivateHost(parsed.hostname)) return { url: null };

      if (/\/gpq\/[^/?#]+/i.test(parsed.pathname)) {
        return pollHubCloudGpqQueue(currentUrl, abortSignal, maxGpqPolls, gpqPollIntervalMs);
      }

      // e.g. https://cryptonewz.online/dl.php?link=https://video-downloads.googleusercontent.com/...
      const embeddedLink = parsed.searchParams.get('link');
      if (embeddedLink && /^https?:\/\//i.test(embeddedLink)) {
        const targetParsed = new URL(embeddedLink);
        if (!isBlockedPrivateHost(targetParsed.hostname)) {
          return { url: embeddedLink };
        }
      }

      if (parsed.hostname.includes('googleusercontent.com') || parsed.hostname.includes('r2.cloudflarestorage.com')) {
        return { url: currentUrl };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const onAbort = () => controller.abort();
      if (abortSignal) {
        if (abortSignal.aborted) {
          clearTimeout(timer);
          return { url: null };
        }
        abortSignal.addEventListener('abort', onAbort, { once: true });
      }

      let resp: globalThis.Response;
      try {
        resp = await fetch(currentUrl, {
          headers: {
            'User-Agent': DEFAULT_USER_AGENT,
            Referer: currentReferer
          },
          redirect: 'manual',
          signal: controller.signal
        });
      } finally {
        clearTimeout(timer);
        if (abortSignal) abortSignal.removeEventListener('abort', onAbort);
      }

      if (resp.status >= 300 && resp.status < 400) {
        try { await resp.body?.cancel(); } catch {}
        const loc = resp.headers.get('location');
        if (!loc) return { url: null };
        const nextUrl = new URL(loc, currentUrl).toString();
        currentReferer = `${parsed.origin}/`;
        currentUrl = nextUrl;
        continue;
      }

      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('text/html') && !ct.includes('application/xhtml')) {
        try { await resp.body?.cancel(); } catch {}
        return { url: resp.ok ? currentUrl : null };
      }

      const html = await resp.text();
      const extracted = extractPageLinks(html, currentUrl);
      if (extracted.fslUrls.length > 0) return { url: extracted.fslUrls[0] };
      if (extracted.tenGbpsUrls.length > 0 && extracted.tenGbpsUrls[0] !== currentUrl) {
        currentUrl = extracted.tenGbpsUrls[0];
        continue;
      }
      return { url: null };
    } catch {
      return { url: null };
    }
  }
  return { url: null };
}

export async function resolveHubCloudStream(
  rawUrl: string,
  abortSignal?: AbortSignal,
  options?: { forceRefresh?: boolean; resolveTenGbps?: boolean }
): Promise<HubCloudResolvedResult | null> {
  if (!isHubCloudUrl(rawUrl)) return null;
  const normalizedKey = rawUrl.trim();
  const forceRefresh = Boolean(options?.forceRefresh);
  const resolveTenGbps = Boolean(options?.resolveTenGbps);

  if (forceRefresh) {
    hubcloudCache.delete(normalizedKey);
    hubcloudDeadCache.delete(normalizedKey);
  } else {
    const deadUntil = hubcloudDeadCache.get(normalizedKey);
    if (deadUntil && Date.now() < deadUntil) {
      return null;
    }
    if (deadUntil) {
      hubcloudDeadCache.delete(normalizedKey);
    }

    const cached = hubcloudCache.get(normalizedKey);
    if (
      cached &&
      Date.now() < cached.expiresAt &&
      !isAnyCandidateExpired(cached.candidates, 120_000) &&
      !(resolveTenGbps && cached.tenGbpsPending)
    ) {
      return cached;
    }
    if (cached && (!resolveTenGbps || !cached.tenGbpsPending)) {
      hubcloudCache.delete(normalizedKey);
    }

    const inFlightKey = resolveTenGbps ? `${normalizedKey}::10g` : normalizedKey;
    const inFlight = hubcloudInFlight.get(inFlightKey);
    if (inFlight) {
      return inFlight;
    }
  }

  const inFlightKey = resolveTenGbps ? `${normalizedKey}::10g` : normalizedKey;
  const task = (async (): Promise<HubCloudResolvedResult | null> => {
    try {
      // Fast path for direct token-redirector URLs (pixel.hubcloud.mov/?id=..., gpdl.hubcloud.mov/?id=...)
      // which redirect to *.rohitkiskk.workers.dev and return HTTP 400 "404 !" when expired.
      if (isDirectTokenHubCloudUrl(normalizedKey)) {
        const directRes = await resolve10GbpsFallback(normalizedKey, 'https://hubcloud.mov/', abortSignal, {
          maxGpqPolls: resolveTenGbps ? 12 : 1
        });
        const directTarget = directRes.url;
        if (!directTarget || isAnyCandidateExpired([directTarget], 60_000)) {
          hubcloudDeadCache.set(normalizedKey, Date.now() + HUBCLOUD_DEAD_CACHE_TTL_MS);
          return null;
        }
        let directQuotaBlocked = false;
        const isPixeldrainTarget = /pixeldrain\.(?:com|dev)/i.test(directTarget);
        if (!isPixeldrainTarget) {
          try {
            const ctrl = new AbortController();
            const t = setTimeout(() => ctrl.abort(), 6000);
            const probeRes = await fetch(directTarget, {
              headers: { 'User-Agent': DEFAULT_USER_AGENT, Range: 'bytes=0-63' },
              redirect: 'follow',
              signal: ctrl.signal
            });
            clearTimeout(t);
            const ct = (probeRes.headers.get('content-type') || '').toLowerCase();
            try { await probeRes.body?.cancel(); } catch {}
            if (probeRes.status === 403 || probeRes.status === 429) {
              directQuotaBlocked = true;
            } else {
              const dead =
                (probeRes.status >= 400 && probeRes.status !== 416) ||
                ct.includes('text/html') ||
                ct.includes('text/plain') ||
                ct.includes('application/xml') ||
                ct.includes('text/xml');
              if (dead) {
                hubcloudDeadCache.set(normalizedKey, Date.now() + HUBCLOUD_DEAD_CACHE_TTL_MS);
                return null;
              }
            }
          } catch {}
        }

        const fnFromUrl = extractFilenameFromR2OrQuery(directTarget);
        const isMkv = Boolean(
          (fnFromUrl && /\.(?:mkv|avi|flv|ts|m2ts|wmv)$/i.test(fnFromUrl)) ||
          /\.(?:mkv|avi|flv|ts|m2ts|wmv)(?:\?|&|$)/i.test(directTarget)
        );
        const signedExp = extractSignedExpiryMs([directTarget]);
        let expiresAt = Date.now() + HUBCLOUD_CACHE_TTL_MS;
        if (signedExp !== null) {
          expiresAt = Math.min(expiresAt, signedExp - 120_000);
        }
        const directResult: HubCloudResolvedResult = {
          originalUrl: normalizedKey,
          candidates: [directTarget],
          mirrors: [{ label: 'HubCloud Direct', url: directTarget, via: '10gbps' }],
          headers: { 'User-Agent': DEFAULT_USER_AGENT },
          filename: fnFromUrl,
          isMkv,
          resolvedVia: '10gbps',
          expiresAt,
          ...(directQuotaBlocked
            ? {
                quotaBlocked: true,
                deadReason: 'Server IP hit host quota — plays directly on your device IP in Nuvio or the Android app.'
              }
            : {})
        };
        if (!directQuotaBlocked && directResult.expiresAt > Date.now() + 5000) {
          hubcloudCache.set(normalizedKey, directResult);
        }
        return directResult;
      }

      let currentUrl = normalizedKey;
      let page = await fetchHtmlPage(currentUrl, undefined, abortSignal);
      if (!page) {
        hubcloudDeadCache.set(normalizedKey, Date.now() + HUBCLOUD_DEAD_CACHE_TTL_MS);
        return null;
      }

      let links = extractPageLinks(page.html, page.finalUrl);
      let filename = extractFilenameFromHtml(page.html);
      let fileSize = extractSizeFromHtml(page.html);

      // Hop 2: follow gamerxyt.com/hubcloud.php or secondary HubCloud generator page
      if (links.fslUrls.length === 0 && links.pixeldrainUrls.length === 0 && links.nextHopUrls.length > 0) {
        let originReferer = 'https://hubcloud.mov/';
        try {
          originReferer = `${new URL(page.finalUrl).origin}/`;
        } catch {}

        const hop2Page = await fetchHtmlPage(links.nextHopUrls[0], originReferer, abortSignal);
        if (hop2Page) {
          page = hop2Page;
          links = extractPageLinks(hop2Page.html, hop2Page.finalUrl);
          filename = extractFilenameFromHtml(hop2Page.html) || filename;
          fileSize = extractSizeFromHtml(hop2Page.html) || fileSize;
        }
      }

      const candidates: string[] = [];
      const mirrors: HubCloudMirror[] = [];
      let resolvedVia: HubCloudResolvedResult['resolvedVia'] = 'direct';

      for (const fsl of links.fslUrls) {
        if (isAnyCandidateExpired([fsl], 60_000)) continue;
        if (!candidates.includes(fsl)) {
          candidates.push(fsl);
          mirrors.push({ label: 'FSL R2 Server', url: fsl, via: 'fsl' });
        }
      }
      if (candidates.length > 0) {
        resolvedVia = 'fsl';
      }

      for (const pd of links.pixeldrainUrls) {
        if (!candidates.includes(pd)) {
          candidates.push(pd);
          mirrors.push({ label: 'PixelServer', url: pd, via: 'pixeldrain' });
        }
      }
      if (candidates.length > 0 && resolvedVia === 'direct' && links.pixeldrainUrls.length > 0) {
        resolvedVia = 'pixeldrain';
      }

      // Probe non-Pixeldrain candidates quickly so 100% quota-exceeded workers are demoted & trigger 10Gbps fallback
      type CandidateHealth = 'alive' | 'quota' | 'dead';
      const checkCandidateHealth = async (candUrl: string): Promise<CandidateHealth> => {
        if (/pixeldrain\.(?:com|dev)/i.test(candUrl)) return 'alive';
        const isWorker = /\.workers\.dev(?:\/|$)/i.test(candUrl);
        const maxAttempts = isWorker ? 3 : 1;
        let sawQuota = false;

        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          if (abortSignal?.aborted) return 'alive';
          try {
            const ctrl = new AbortController();
            const t = setTimeout(() => ctrl.abort(), 4000);
            const probeRes = await fetch(candUrl, {
              headers: { 'User-Agent': DEFAULT_USER_AGENT, Range: 'bytes=0-63' },
              redirect: 'follow',
              signal: ctrl.signal
            });
            clearTimeout(t);

            const ct = (probeRes.headers.get('content-type') || '').toLowerCase();
            if (probeRes.ok || probeRes.status === 206 || probeRes.status === 416) {
              try { await probeRes.body?.cancel(); } catch {}
              if (
                ct.includes('text/html') ||
                ct.includes('application/json') ||
                ct.includes('application/xml') ||
                ct.includes('text/xml')
              ) {
                return 'dead';
              }
              return 'alive';
            }

            let errBody = '';
            try {
              errBody = (await probeRes.text()).slice(0, 400);
            } catch {}

            if (/file\s*not\s*found/i.test(errBody) || probeRes.status === 404 || probeRes.status === 410) {
              return 'dead';
            }
            if (probeRes.status === 403 || probeRes.status === 429) {
              // Treat 403/429 on workers/HubCloud hosts as IP-scoped quota/block rather than dead,
              // since the same link still plays from the user's device IP (Android app / Nuvio).
              if (isWorker || /quota|rate.?limit|exceeded/i.test(errBody)) {
                sawQuota = true;
                if (attempt + 1 < maxAttempts) {
                  await new Promise(r => setTimeout(r, 60 * (attempt + 1)));
                  continue;
                }
                return 'quota';
              }
              sawQuota = true;
              return 'quota';
            }
            return 'alive';
          } catch {
            return 'alive';
          }
        }
        return sawQuota ? 'quota' : 'alive';
      };

      const healthResults = await Promise.all(candidates.map(c => checkCandidateHealth(c)));
      const healthyMirrors: HubCloudMirror[] = [];
      const pixelMirrors: HubCloudMirror[] = [];
      const quotaMirrors: HubCloudMirror[] = [];

      mirrors.forEach((m, i) => {
        const h = healthResults[i];
        if (h === 'dead') return;
        if (m.via === 'pixeldrain') {
          pixelMirrors.push(m);
        } else if (h === 'quota') {
          quotaMirrors.push(m);
        } else {
          healthyMirrors.push(m);
        }
      });

      // If no healthy FSL mirror exists (e.g. .workers.dev hit GDrive quota), resolve the 10Gbps (/gpq/ -> /gpdl/j/) mirror!
      let tenGbpsPending = false;
      if (links.tenGbpsUrls.length > 0 && healthyMirrors.length === 0) {
        let hopReferer = 'https://gamerxyt.com/';
        try {
          hopReferer = `${new URL(page.finalUrl).origin}/`;
        } catch {}
        const pollTimeoutMs = resolveTenGbps ? 25000 : 2500;
        const tenGbpsOutcome = await Promise.race([
          resolve10GbpsFallback(links.tenGbpsUrls[0], hopReferer, abortSignal, {
            maxGpqPolls: resolveTenGbps ? 12 : 1,
            gpqPollIntervalMs: 1100
          }),
          new Promise<{ url: null; pending: boolean }>(r =>
            setTimeout(() => r({ url: null, pending: true }), pollTimeoutMs)
          )
        ]);
        if (tenGbpsOutcome.pending) {
          tenGbpsPending = true;
        }
        const tenGbpsDirect = tenGbpsOutcome.url;
        if (tenGbpsDirect && !isAnyCandidateExpired([tenGbpsDirect], 60_000)) {
          const gHealth = await checkCandidateHealth(tenGbpsDirect);
          if (gHealth === 'alive') {
            healthyMirrors.unshift({ label: '10Gbps Server', url: tenGbpsDirect, via: '10gbps' });
            tenGbpsPending = false;
          } else if (gHealth === 'quota') {
            quotaMirrors.push({ label: '10Gbps Server', url: tenGbpsDirect, via: '10gbps' });
          }
        }
      }

      const orderedMirrors = [...healthyMirrors, ...pixelMirrors, ...quotaMirrors];
      if (orderedMirrors.length === 0) {
        if (!tenGbpsPending) {
          hubcloudDeadCache.set(normalizedKey, Date.now() + HUBCLOUD_DEAD_CACHE_TTL_MS);
        }
        return null;
      }

      const finalCandidates = orderedMirrors.map(m => m.url);
      // Only mark quotaBlocked if there is no healthy/Pixeldrain mirror AND no 10Gbps queue mirror waiting to finish
      const quotaBlocked =
        healthyMirrors.length === 0 &&
        pixelMirrors.length === 0 &&
        quotaMirrors.length > 0 &&
        !tenGbpsPending;

      if (orderedMirrors[0]) {
        resolvedVia = orderedMirrors[0].via;
      }

      for (const cand of finalCandidates) {
        const fnFromUrl = extractFilenameFromR2OrQuery(cand);
        if (fnFromUrl) {
          filename = fnFromUrl;
          break;
        }
      }

      const isMkv = Boolean(
        (filename && /\.(?:mkv|avi|flv|ts|m2ts|wmv)$/i.test(filename)) ||
        finalCandidates.some(c => /\.(?:mkv|avi|flv|ts|m2ts|wmv)(?:\?|&|$)/i.test(c))
      );

      const hasWorkerCand = finalCandidates.some(c => /\.workers\.dev(?:\/|$)/i.test(c));
      const signedExp = extractSignedExpiryMs(finalCandidates);
      let expiresAt = Date.now() + (hasWorkerCand ? HUBCLOUD_WORKER_CACHE_TTL_MS : HUBCLOUD_CACHE_TTL_MS);
      if (signedExp !== null) {
        expiresAt = Math.min(expiresAt, signedExp - 120_000);
      }

      const result: HubCloudResolvedResult = {
        originalUrl: normalizedKey,
        candidates: finalCandidates,
        mirrors: orderedMirrors,
        headers: {
          'User-Agent': DEFAULT_USER_AGENT
        },
        filename,
        fileSize,
        isMkv,
        resolvedVia,
        expiresAt,
        ...(tenGbpsPending ? { tenGbpsPending: true } : {}),
        ...(quotaBlocked
          ? {
              quotaBlocked: true,
              deadReason: 'Server IP hit host quota — plays directly on your device IP in Nuvio or the Android app.'
            }
          : {})
      };

      if (!quotaBlocked && !tenGbpsPending && result.expiresAt > Date.now() + 5000) {
        hubcloudCache.set(normalizedKey, result);
      }
      return result;
    } finally {
      hubcloudInFlight.delete(inFlightKey);
    }
  })();

  hubcloudInFlight.set(inFlightKey, task);
  return task;
}
