import {
  InstalledAddon,
  AddonManifest,
  AddonStreamItem,
  UnifiedSourceItem,
  ScraperStatus,
  SourcesDiscoveryResponse,
  SubtitleTrack,
  LinkInspectionResult,
  NormalizedMediaStub
} from './types.js';
import { db } from './db.js';
import { tmdb } from './tmdb.js';
import { tvdb } from './tvdb.js';
import { animeTvdbMapper } from './anime-tvdb-mapper.js';
import { resolver } from './resolver.js';
import { isHubCloudUrl, resolveHubCloudStream } from './hubcloud.js';
import { IS_SERVERLESS } from './stream-transmux.js';
import {
  TwoTierSwrCache,
  fanOutWithSoftGrace,
  mirrorHealthTracker,
  memoryRangeCache
} from './stream-resolver-fast.js';
import { clearStreailerCache, STREAILER_ADDON_ID, STREAILER_MANIFEST_URL } from './streailer.js';
import {
  ASIAN_DRAMA_ADDON_ID,
  ASIAN_DRAMA_MANIFEST_URL,
  buildAsianDramaManifestCatalogs,
  buildStremioExtraSegment
} from '../src/utils/asianHubCatalogs.js';
import {
  buildEmbedServerStreams,
  EMBED_SERVER_IDS,
  EMBED_SERVER_ID_SET
} from '../src/utils/embedServers.js';
import {
  HDHUB_DYNAMIC_URL_TTL_DAYS,
  HDHUB_PORTAL_URL,
  computeDynamicUrlExpiry,
  getDynamicAddonExpiryStatus,
  getDynamicAddonPortalUrl,
  isAddonStreamUrlExpiredError,
  isDynamicUrlAddon,
  isHdhubAddonInput,
  normalizeDynamicAddonUrl
} from '../src/utils/dynamicAddon.js';
import { sanitizeManifestBehaviorHints } from '../src/utils/nuvioReleaseArchitecture.js';

export const POSTER_REFRESH_INTERVAL_MS = 8 * 60 * 60 * 1000; // 8 hours
export const POSTER_REFRESH_ANCHOR_MS = Date.parse('2026-12-10T09:37:00.000Z');

function unwrapNestedProxyUrl(raw: string, depth = 0): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || depth >= 3) return trimmed;
  if (
    trimmed.startsWith('/api/proxy/stream?') ||
    trimmed.startsWith('/api/proxy/transmux?') ||
    trimmed.startsWith('/api/proxy/transmux-hls/') ||
    trimmed.startsWith('/api/proxy/hls?')
  ) {
    try {
      const qIdx = trimmed.indexOf('?');
      if (qIdx >= 0) {
        const sp = new URLSearchParams(trimmed.slice(qIdx + 1));
        const inner = sp.get('url');
        if (inner) return unwrapNestedProxyUrl(inner, depth + 1);
      }
    } catch {}
  }
  return trimmed;
}

function extractUrlExpiryMs(rawUrl: string): number | null {
  try {
    const target = unwrapNestedProxyUrl(rawUrl);
    if (!target || !/^https?:\/\//i.test(target)) return null;
    const parsed = new URL(target);
    const amzDate = parsed.searchParams.get('X-Amz-Date');
    const amzExpires = parsed.searchParams.get('X-Amz-Expires');
    if (amzDate && amzExpires) {
      const m = amzDate.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
      const expSec = parseInt(amzExpires, 10);
      if (m && Number.isFinite(expSec) && expSec > 0) {
        return (
          Date.UTC(
            Number(m[1]),
            Number(m[2]) - 1,
            Number(m[3]),
            Number(m[4]),
            Number(m[5]),
            Number(m[6])
          ) +
          expSec * 1000
        );
      }
    }
    const expParam =
      parsed.searchParams.get('expires') ||
      parsed.searchParams.get('expire') ||
      parsed.searchParams.get('exp');
    if (expParam) {
      const expVal = parseInt(expParam, 10);
      if (Number.isFinite(expVal) && expVal > 0) {
        return expVal > 1e12 ? expVal : expVal * 1000;
      }
    }
  } catch {}
  return null;
}

function getEarliestStreamExpiryMs(items: AddonStreamItem[]): number | null {
  let earliest: number | null = null;
  for (const item of items) {
    const urls = [item.url, item.directUrl, item.embedUrl, (item as any).proxyUrl].filter(Boolean) as string[];
    for (const u of urls) {
      const exp = extractUrlExpiryMs(u);
      if (exp !== null && (earliest === null || exp < earliest)) {
        earliest = exp;
      }
    }
  }
  return earliest;
}

function areServerStreamItemsExpired(items: AddonStreamItem[], bufferMs = 120_000): boolean {
  const earliest = getEarliestStreamExpiryMs(items);
  return earliest !== null && Date.now() >= earliest - bufferMs;
}

// Fast 10-minute cached batch check against Pixeldrain's /api/file/id1,id2,.../info metadata API.
// Identifies files flagged server-side with availability="file_rate_limited_captcha_required" (0 bandwidth cost)
// so users only receive immediately playable Pixeldrain links and never hit dead captcha-locked files.
const pixeldrainAvailabilityCache = new Map<string, { blocked: boolean; availability: string; expiry: number }>();
const PIXELDRAIN_AVAIL_TTL_MS = 10 * 60 * 1000;

function extractPixeldrainIdFromStream(s: AddonStreamItem): string | undefined {
  if (s.pixeldrainFileId) return s.pixeldrainFileId;
  const candidate = s.url || s.directUrl || '';
  const proxyMatch = candidate.match(/\/api\/proxy\/pixeldrain\/([a-zA-Z0-9_-]+)/i);
  if (proxyMatch?.[1]) return proxyMatch[1];
  const hostMatch = candidate.match(/pixeldrain\.(?:com|dev)\/(?:(?:api\/file|u|d)\/)?([a-zA-Z0-9_-]+)(?:\/|\?|$)/i);
  if (hostMatch?.[1] && !['api', 'file', 'u', 'd', 's'].includes(hostMatch[1].toLowerCase())) {
    return hostMatch[1];
  }
  return undefined;
}

async function checkPixeldrainAvailabilityBatch(
  fileIds: string[]
): Promise<Map<string, { blocked: boolean; availability: string }>> {
  const result = new Map<string, { blocked: boolean; availability: string }>();
  const now = Date.now();
  const uncached: string[] = [];

  for (const rawId of fileIds) {
    const id = rawId.trim();
    if (!id || result.has(id)) continue;
    const cached = pixeldrainAvailabilityCache.get(id);
    if (cached && now < cached.expiry) {
      result.set(id, { blocked: cached.blocked, availability: cached.availability });
    } else {
      uncached.push(id);
    }
  }

  if (uncached.length === 0) return result;

  // Query up to 50 IDs in a single fast batch call
  const batchIds = Array.from(new Set(uncached)).slice(0, 50);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(`https://pixeldrain.com/api/file/${batchIds.join(',')}/info`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Accept: 'application/json'
      },
      signal: controller.signal
    });
    clearTimeout(timer);

    if (res.ok) {
      const json = await res.json();
      const entries = Array.isArray(json) ? json : json && typeof json === 'object' ? [json] : [];
      if (pixeldrainAvailabilityCache.size > 1000) pixeldrainAvailabilityCache.clear();
      for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue;
        const id = String(entry.id || '').trim();
        if (!id) continue;
        const availability = String(entry.availability || '').trim();
        const blocked =
          (entry.success === false && /not.?found|deleted|missing/i.test(availability)) ||
          /abuse|virus|deleted/i.test(availability);
        const rec = { blocked, availability, expiry: now + PIXELDRAIN_AVAIL_TTL_MS };
        pixeldrainAvailabilityCache.set(id, rec);
        result.set(id, { blocked, availability });
      }
    }
  } catch {
    // Non-fatal: if metadata check times out, keep streams intact
  }

  return result;
}

function getStreamItemExpiryMs(item: AddonStreamItem): number | null {
  const urls = [item.url, item.directUrl, item.embedUrl, (item as any).proxyUrl].filter(Boolean) as string[];
  let earliest: number | null = null;
  for (const u of urls) {
    const exp = extractUrlExpiryMs(u);
    if (exp !== null && (earliest === null || exp < earliest)) {
      earliest = exp;
    }
  }
  return earliest;
}

function isStreamItemExpired(item: AddonStreamItem, bufferMs = 60_000): boolean {
  const exp = getStreamItemExpiryMs(item);
  return exp !== null && Date.now() >= exp - bufferMs;
}

function buildTransmuxProxyPath(targetUrl: string): string {
  const encoded = encodeURIComponent(targetUrl);
  return IS_SERVERLESS
    ? `/api/proxy/transmux-hls/playlist.m3u8?url=${encoded}`
    : `/api/proxy/transmux?url=${encoded}`;
}

const directUrlLivenessCache = new Map<string, { alive: boolean; expiresAt: number }>();

function shouldLiveVerifyStream(item: AddonStreamItem, rawUrl: string): boolean {
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return false;
  const lower = rawUrl.toLowerCase();
  const addonLower = `${item.addonName || ''} ${item.name || ''} ${item.scraperName || ''}`.toLowerCase();
  // Never live-probe or prune PenguPlay streams from server IP (triggers 429 rate-limits on pengu.uk and deletes working links)
  if (addonLower.includes('pengu') || lower.includes('pengu.uk/')) {
    return false;
  }
  return (
    lower.includes('video-downloads.googleusercontent.com') ||
    lower.includes('r2.cloudflarestorage.com') ||
    lower.includes('.r2.dev/') ||
    lower.includes('pixel.hubcloud.') ||
    lower.includes('gpdl.hubcloud.') ||
    lower.includes('rohitkiskk.workers.dev') ||
    addonLower.includes('hdhub') ||
    addonLower.includes('hubcdn')
  );
}

function isPlaceholderInfoStream(item: AddonStreamItem): boolean {
  const combined = `${item.name || ''} ${item.title || ''} ${item.url || ''} ${item.directUrl || ''}`.toLowerCase();
  if (
    combined.includes('no-stream-found') ||
    combined.includes('no playable streams found') ||
    combined.includes('[ys info]') ||
    combined.includes('donation needed') ||
    combined.includes('join the discord') ||
    combined.includes('support the project') ||
    combined.includes('pengu.uk/donate')
  ) {
    return true;
  }
  return false;
}

async function verifyDirectMediaUrlLive(
  rawUrl: string,
  timeoutMs = 6000,
  options?: { ignoreQuotaStatuses?: boolean }
): Promise<boolean> {
  const target = unwrapNestedProxyUrl(rawUrl);
  if (!target || !/^https?:\/\//i.test(target)) return true;

  const lower = target.toLowerCase();
  const isPenguRedirector = lower.includes('pengu.uk/play/') || lower.includes('pengu.uk/direct/');

  const exp = extractUrlExpiryMs(target);
  if (exp !== null && Date.now() >= exp - 60_000) {
    return false;
  }

  const cached = directUrlLivenessCache.get(target);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.alive;
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(target, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Range: 'bytes=0-127'
      },
      redirect: 'follow',
      signal: ctrl.signal
    });
    clearTimeout(timer);
    const ct = (res.headers.get('content-type') || '').toLowerCase();

    // Shared cloud server IPs frequently trigger 403/429 on HdHub/HubCDN/googleusercontent.com
    // even though the exact same URL plays on the user's device IP (Android app / Nuvio).
    if (options?.ignoreQuotaStatuses && (res.status === 403 || res.status === 429)) {
      try { await res.body?.cancel(); } catch {}
      directUrlLivenessCache.set(target, { alive: true, expiresAt: Date.now() + 60 * 1000 });
      return true;
    }

    const isDeadStatus = res.status >= 400 && res.status !== 416;
    const isDefinitelyHtmlOrXmlOrJson =
      ct.includes('text/html') ||
      ct.includes('application/xhtml') ||
      ct.includes('application/xml') ||
      ct.includes('text/xml') ||
      ct.includes('application/json');

    let alive = !isDeadStatus && !isDefinitelyHtmlOrXmlOrJson;

    // Inspect tiny body prefix when content-type is ambiguous (text/plain or HLS playlist)
    if (alive && (ct.includes('text/plain') || ct.includes('mpegurl') || isPenguRedirector || !ct)) {
      let head = '';
      try {
        const reader = res.body?.getReader();
        if (reader) {
          const chunk = await reader.read();
          if (chunk.value) {
            head = Buffer.from(chunk.value).toString('utf8', 0, Math.min(chunk.value.length, 160)).trim();
          }
          try { await reader.cancel(); } catch {}
        }
      } catch {}

      const headLower = head.toLowerCase();
      const isHlsPlaylist = head.startsWith('#EXTM3U');
      const isErrorBody =
        headLower.startsWith('<!doctype') ||
        headLower.startsWith('<html') ||
        headLower.startsWith('<?xml') ||
        headLower.startsWith('<error') ||
        headLower.startsWith('{') ||
        headLower === '404 !' ||
        headLower.startsWith('404 !') ||
        headLower.includes('expired') && headLower.length < 120;

      if (isErrorBody) {
        alive = false;
      } else if (ct.includes('text/plain') && !isHlsPlaylist) {
        alive = false;
      }
    } else {
      try {
        await res.body?.cancel();
      } catch {}
    }

    const ttlMs = alive
      ? exp !== null
        ? Math.max(10_000, Math.min(3 * 60 * 1000, exp - Date.now() - 60_000))
        : 3 * 60 * 1000
      : 90 * 1000;
    directUrlLivenessCache.set(target, { alive, expiresAt: Date.now() + ttlMs });
    if (directUrlLivenessCache.size > 600) {
      const oldestKey = directUrlLivenessCache.keys().next().value;
      if (oldestKey) directUrlLivenessCache.delete(oldestKey);
    }
    return alive;
  } catch {
    clearTimeout(timer);
    // PenguPlay redirector links that hang/timeout past 2.6s are dead upstream scrapers (e.g. Ani.pm);
    // pruning them lets live mirrors with the same episode name surface instead.
    if (isPenguRedirector) {
      directUrlLivenessCache.set(target, { alive: false, expiresAt: Date.now() + 60 * 1000 });
      return false;
    }
    // For heavy direct file CDNs (R2, Pixeldrain), fail open on transient timeout
    return true;
  }
}

function normalizeReleaseDedupKey(item: AddonStreamItem): string {
  const raw = `${item.title || ''} ${item.filename || ''} ${item.name || ''}`;
  // Preserve distinct backend mirror/provider identity (e.g. "🔍Anikoto · Dub", "🔍Miruro · Bee · VidPlay", "[PixelDrain]", "[FSL]")
  const mirrorTagMatch = raw.match(/🔍\s*([^\n|]+)/i);
  const mirrorTag = mirrorTagMatch
    ? mirrorTagMatch[1].replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase().slice(0, 60)
    : '';
  const hostTagMatch = raw.match(/\[(FSLv?2?|PixelDrain|10Gbps[^\]]*|HubCloud|Direct)\]/i);
  const hostTag = hostTagMatch ? hostTagMatch[1].replace(/[^a-z0-9]+/gi, '').toLowerCase() : '';

  // Preserve audio/subtitle variant distinction (Sub vs Dub, Hard/Soft, and key language flags)
  const variantFlags: string[] = [];
  if (raw.includes('🇬🇧') || raw.includes('🇺🇸')) variantFlags.push('en');
  if (raw.includes('🇯🇵')) variantFlags.push('ja');
  if (raw.includes('🇮🇳')) variantFlags.push('hi');
  if (/\bdub\b/i.test(raw)) variantFlags.push('dub');
  else if (/\bsoft\s*sub\b/i.test(raw)) variantFlags.push('softsub');
  else if (/\bhard\s*sub\b|\bhard\b/i.test(raw)) variantFlags.push('hardsub');
  else if (/\bsub\b/i.test(raw)) variantFlags.push('sub');

  const cleaned = (item.filename || item.title || item.name || '')
    .split('\n')[0]
    .replace(/\[(?:FSLv?2?|PixelDrain|10Gbps[^\]]*|💾[^\]]*|HubCloud|Direct)\]/gi, ' ')
    .replace(/💻\s*Web\s*Link/gi, ' ')
    .replace(/🔍\s*[^\n|]+/gi, ' ')
    .replace(/[^\x20-\x7E]+/g, ' ')
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim()
    .toLowerCase();
  const sizeMatch = raw.match(/(\d+(?:\.\d+)?)\s*(GB|MB)/i);
  const sizeNorm = sizeMatch ? `${parseFloat(sizeMatch[1]).toFixed(1)}${sizeMatch[2].toLowerCase()}` : '';
  const qual = (item.quality || item.resolution || item.name || '').toLowerCase();
  const qualBucket = /2160|4k|uhd/.test(qual)
    ? '4k'
    : /1080|fhd/.test(qual)
    ? '1080p'
    : /720|\bhd\b/.test(qual)
    ? '720p'
    : 'other';
  const coreTokens = cleaned.split(/\s+/).filter(Boolean).slice(0, 10).join(' ');
  const variantSig = [hostTag, mirrorTag, variantFlags.join(',')].filter(Boolean).join('|');
  return `${qualBucket}|${sizeNorm}|${variantSig}|${coreTokens}`;
}

function getCanonicalUrlDedupKey(rawUrl: string): string {
  const unwrapped = unwrapNestedProxyUrl(rawUrl || '');
  if (!unwrapped) return '';
  try {
    const u = new URL(unwrapped);
    const host = u.hostname.toLowerCase();
    // Collapse identical R2/S3/Pixeldrain objects regardless of signature/query differences
    if (
      host.endsWith('.r2.cloudflarestorage.com') ||
      host.endsWith('.r2.dev') ||
      host.includes('pixeldrain.')
    ) {
      return `${host}${u.pathname}`;
    }
  } catch {}
  return unwrapped;
}

export function getPosterRefreshToken(nowMs: number = Date.now()): string {
  const bucket = Math.floor((nowMs - POSTER_REFRESH_ANCHOR_MS) / POSTER_REFRESH_INTERVAL_MS);
  return `8h-${bucket}`;
}

export function withPosterRefreshParam(
  url: string | undefined,
  refreshToken: string = getPosterRefreshToken()
): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return trimmed;
  const hashIdx = trimmed.indexOf('#');
  const hash = hashIdx >= 0 ? trimmed.slice(hashIdx) : '';
  const base = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
  const encodedToken = encodeURIComponent(refreshToken);
  if (/([?&])r=[^&]*/i.test(base)) {
    return `${base.replace(/([?&])r=[^&]*/i, `$1r=${encodedToken}`)}${hash}`;
  }
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}r=${encodedToken}${hash}`;
}

function buildServerPosterFromPattern(
  pattern: string,
  type: string,
  id: string | number,
  shape: string = 'portrait'
): string {
  const rawPattern = (pattern || '').trim();
  if (!rawPattern) return '';

  const decodedPattern = rawPattern
    .replace(/%7b/gi, '{')
    .replace(/%7d/gi, '}')
    .replace(/%7c/gi, '|');

  const cleanType = type === 'series' || type === 'tv' ? 'series' : 'movie';
  const rawIdStr = String(id || '').trim();
  if (!rawIdStr) return '';

  const isImdb = /^tt\d+/i.test(rawIdStr);
  const cleanId = rawIdStr
    .replace(/^tmdb-(movie|tv)-/i, '')
    .replace(/^(movie|tv|series)-/i, '')
    .replace(/^tmdb:/i, '');
  const tmdbId = !isImdb && /^\d+$/.test(cleanId) ? cleanId : '';
  const imdbId = isImdb ? rawIdStr : '';
  const idType = imdbId ? 'imdb' : tmdbId ? 'tmdb' : 'unknown';
  const typedId = imdbId || (tmdbId ? `${cleanType}-${tmdbId}` : cleanId);

  const values: Record<string, string> = {
    id: tmdbId || imdbId || cleanId,
    id_type: idType,
    typed_id: typedId,
    type: cleanType,
    shape: shape === 'landscape' ? 'landscape' : 'portrait',
    portrait: 'portrait',
    tmdb_id: tmdbId,
    imdb_id: imdbId,
    tvdb_id: ''
  };

  const isPictoriumPattern = /pictorium/i.test(decodedPattern);
  const patternForResolve = isPictoriumPattern
    ? decodedPattern.replace(/\/\{tmdb_id\}(?=[/?#]|$)/i, '/{tmdb_id|imdb_id|id}')
    : decodedPattern;

  let missingRequired = false;
  let resolved = patternForResolve.replace(
    /\{([a-z_]+(?:\|[a-z_]+)*)(\?)?\}/g,
    (fullToken, expr: string, optionalFlag?: string) => {
      const keys = expr.split('|');
      if (keys.length > 1) {
        const found = keys.map(k => values[k]).find(v => v !== undefined && v !== '');
        if (!found) {
          if (!optionalFlag) missingRequired = true;
          return '';
        }
        return found;
      }
      const key = keys[0];
      if (!(key in values)) return fullToken;
      const val = values[key];
      if (!val && !optionalFlag) {
        missingRequired = true;
        return '';
      }
      return val;
    }
  );

  if (missingRequired) return '';

  const targetShape = shape === 'landscape' ? 'landscape' : 'portrait';
  if (/([?&]shape=)(portrait|poster|landscape)/i.test(resolved)) {
    resolved = resolved.replace(/([?&]shape=)(portrait|poster|landscape)/gi, `$1${targetShape}`);
  }
  return resolved;
}

export function getPictoriumPosterUrl(
  type: string,
  id: string | number,
  shape?: string,
  refreshToken: string = ''
): string {
  const settings = db.getSettings();
  const userPattern = String(settings?.posterUrlPattern || '').trim();
  if (!userPattern) return '';
  const effectiveShape =
    shape || (settings?.posterOrientation === 'landscape' ? 'landscape' : 'portrait');
  const built = buildServerPosterFromPattern(userPattern, type, id, effectiveShape);
  if (!built) return '';
  return refreshToken ? withPosterRefreshParam(built, refreshToken) : built;
}

export function getPictoriumFallbackPosterUrl(_url: string | undefined): string {
  return '';
}

export function resolveXperienceOrPictoriumPoster(
  rawUrl: string | undefined,
  fallbackType: 'movie' | 'tv' | 'series',
  fallbackId?: string | number,
  shape: 'poster' | 'landscape' = 'poster'
): string {
  const userPattern = String(db.getSettings()?.posterUrlPattern || '').trim();
  if (userPattern && fallbackId) {
    const cleanFallbackId = String(fallbackId).trim();
    if (cleanFallbackId && cleanFallbackId !== 'undefined' && cleanFallbackId !== 'null' && !cleanFallbackId.startsWith('rand_')) {
      const custom = buildServerPosterFromPattern(userPattern, fallbackType, cleanFallbackId, shape);
      if (custom) return custom;
    }
  }
  if (rawUrl && !rawUrl.includes('pictorium.duckdns.org') && !rawUrl.includes('xperience-app.com')) {
    return rawUrl;
  }
  const rawUrlStr = String(rawUrl || '');
  const cleanId = String(fallbackId || '').trim();
  const effectiveId = /^tt\d+$/i.test(cleanId)
    ? cleanId
    : (rawUrlStr.match(/(tt\d+)/)?.[1] || cleanId);

  if (shape === 'poster' && /^tt\d+$/i.test(effectiveId)) {
    return `https://images.metahub.space/poster/medium/${effectiveId}/img`;
  }
  if (shape === 'landscape' && /^tt\d+$/i.test(effectiveId)) {
    return `https://images.metahub.space/background/medium/${effectiveId}/img`;
  }
  return '';
}

// Media URL Inspector: Identifies stream types, Pixeldrain proxy routing, FSL FastStream, and host properties
export function inspectMediaUrl(url: string | undefined): {
  isPixeldrain: boolean;
  isFsl?: boolean;
  isDirectVideo?: boolean;
  isHls?: boolean;
  isDash?: boolean;
  isMkv?: boolean;
  isEmbed?: boolean;
  pixeldrainFileId?: string;
  filePageUrl?: string;
  proxyUrl?: string;
  playbackStatus: 'playable' | 'hotlink_blocked' | 'requires_auth' | 'external_only' | 'unsupported';
  statusMessage?: string;
} {
  if (!url) {
    return { playbackStatus: 'external_only', isPixeldrain: false, statusMessage: 'No stream URL provided' };
  }

  const lowerUrl = url.toLowerCase().trim();

  // 1. Detect Pixeldrain URLs (web page, dev, or api endpoint)
  function extractPDId(u: string): string | undefined {
    if (!u) return undefined;
    const match = u.match(/pixeldrain\.(?:com|dev)\/(?:(?:api\/file|u|d)\/)?([a-zA-Z0-9_-]+)(?:\/|\?|$)/i);
    if (match && match[1]) {
      const id = match[1].replace(/\.[a-z0-9]{2,5}$/i, '');
      if (!['api', 'file', 'u', 'd', 's'].includes(id.toLowerCase())) return id;
    }
    try {
      const parsed = new URL(u.includes('://') ? u : `https://${u}`);
      const parts = parsed.pathname.split('/').filter(Boolean);
      for (let i = 0; i < parts.length; i++) {
        if (['u', 'd', 'file'].includes(parts[i].toLowerCase()) && parts[i + 1]) {
          return parts[i + 1].replace(/\.[a-z0-9]{2,5}$/i, '');
        }
      }
      if (parts.length > 0) {
        const last = parts[parts.length - 1].replace(/\.[a-z0-9]{2,5}$/i, '');
        if (!['api', 'file', 'u', 'd'].includes(last.toLowerCase())) return last;
      }
    } catch {}
    return undefined;
  }

  const isPd = lowerUrl.includes('pixeldrain.com') || lowerUrl.includes('pixeldrain.dev') || lowerUrl.includes('/api/proxy/pixeldrain/');
  if (isPd) {
    const fileId = extractPDId(url);
    return {
      isPixeldrain: true,
      pixeldrainFileId: fileId,
      proxyUrl: fileId ? `/api/proxy/pixeldrain/${fileId}` : (url.includes('/api/proxy/pixeldrain/') ? url : undefined),
      filePageUrl: fileId ? `https://pixeldrain.com/u/${fileId}` : url,
      playbackStatus: 'playable',
      isDirectVideo: true,
      isHls: false,
      statusMessage: 'Pixeldrain stream enabled via Pineapple secure streaming proxy'
    };
  }

  // 2. Detect HubCloud FSL / PixelServer / 10Gbps links (server-side resolved into direct streams)
  if (isHubCloudUrl(url)) {
    const hasMkvHint = /\.(?:mkv|avi|flv|ts|m2ts|wmv)(?:\?|&|$)/i.test(lowerUrl);
    return {
      isPixeldrain: false,
      isFsl: true,
      isDirectVideo: true,
      isEmbed: false,
      isHls: hasMkvHint && IS_SERVERLESS,
      isMkv: hasMkvHint,
      proxyUrl: hasMkvHint
        ? buildTransmuxProxyPath(url)
        : `/api/proxy/stream?url=${encodeURIComponent(url)}`,
      playbackStatus: 'playable',
      statusMessage: 'HubCloud FSL high-speed stream via Pineapple proxy'
    };
  }

  // 2b. Detect Download-only hosters (snvhost, Drive download-only) - DO NOT LOAD IN IFRAME OR VIDEO
  const isDownloadHoster =
    lowerUrl.includes('snvhost') ||
    lowerUrl.includes('drive.google.com/uc?export=download');

  if (isDownloadHoster) {
    return {
      isPixeldrain: false,
      isFsl: false,
      isDirectVideo: false,
      isEmbed: false,
      playbackStatus: 'external_only',
      statusMessage: 'External Download Mirror'
    };
  }

  // 3. Detect FSL / FastStream Links (these are HTML iframe embeds, not raw video files)
  const isFsl =
    (lowerUrl.includes('faststream.sx') ||
    lowerUrl.includes('faststream.co')) &&
    !isDownloadHoster;

  if (isFsl) {
    const proxyUrl = `/api/proxy/fsl?url=${encodeURIComponent(url)}`;
    return {
      isPixeldrain: false,
      isFsl: true,
      isEmbed: true,
      isDirectVideo: false,
      proxyUrl,
      playbackStatus: 'playable',
      statusMessage: 'FSL FastStream high-speed CDN via Anti-Hotlink Proxy'
    };
  }

  // 4. Detect PenguPlay streams (pengu.uk/play/..., pengu.uk/direct/...)
  const isPenguStream =
    lowerUrl.includes('pengu.uk/play/') ||
    lowerUrl.includes('pengu.uk/direct/') ||
    (lowerUrl.includes('pengu.uk') && !lowerUrl.includes('penguplay-icon'));

  if (isPenguStream) {
    const isExplicitHls = lowerUrl.includes('.m3u8') || lowerUrl.includes('/hls/');
    const proxyUrl = isExplicitHls
      ? `/api/proxy/hls?url=${encodeURIComponent(url)}`
      : `/api/proxy/stream?url=${encodeURIComponent(url)}`;
    return {
      isPixeldrain: false,
      isFsl: false,
      isDirectVideo: true,
      isHls: isExplicitHls,
      proxyUrl,
      playbackStatus: 'playable',
      statusMessage: isExplicitHls ? 'PenguPlay HLS adaptive stream' : 'PenguPlay stream'
    };
  }

  // 4. MKV / AVI / FLV / TS / WMV containers: route through browser-safe transmuxer
  const isMkv =
    /\.(?:mkv|avi|flv|ts|m2ts|mts|wmv|vob|mpg|mpeg|3gp|rmvb|asf)(?:\?|&|$)/i.test(lowerUrl) ||
    lowerUrl.includes('response-content-disposition=attachment');
  if (isMkv) {
    return {
      isPixeldrain: false,
      isFsl: false,
      isDirectVideo: true,
      isEmbed: false,
      isHls: IS_SERVERLESS,
      isMkv: true,
      playbackStatus: 'playable',
      proxyUrl: buildTransmuxProxyPath(url),
      statusMessage: 'Container stream auto-transmuxed for browser playback'
    };
  }

  // 5. Explicit HTML embed web players (including YouTube, Vimeo, Dailymotion, Streamable, Google Drive preview)
  const isExplicitEmbed =
    lowerUrl.includes('youtube.com/') ||
    lowerUrl.includes('youtu.be/') ||
    lowerUrl.includes('vimeo.com/') ||
    lowerUrl.includes('dailymotion.com/') ||
    lowerUrl.includes('dai.ly/') ||
    lowerUrl.includes('streamable.com/') ||
    (lowerUrl.includes('drive.google.com/') && !lowerUrl.includes('/uc?export=download')) ||
    lowerUrl.includes('/embed/') ||
    lowerUrl.includes('/player/') ||
    lowerUrl.includes('playere.php') ||
    lowerUrl.includes('vidsrc.') ||
    lowerUrl.includes('vsembed.') ||
    lowerUrl.includes('superembed') ||
    lowerUrl.includes('multiembed') ||
    lowerUrl.includes('smashystream') ||
    lowerUrl.includes('anyembed.') ||
    lowerUrl.includes('autoembed') ||
    lowerUrl.includes('2embed') ||
    lowerUrl.includes('vidlink.pro') ||
    lowerUrl.includes('vidfast.') ||
    lowerUrl.includes('nontongo.') ||
    lowerUrl.includes('vidnest.') ||
    lowerUrl.includes('streamtape.') ||
    lowerUrl.includes('dood.') ||
    lowerUrl.includes('filemoon.') ||
    lowerUrl.includes('mixdrop.') ||
    lowerUrl.includes('streamwish.') ||
    lowerUrl.includes('voe.sx') ||
    lowerUrl.includes('/e/') ||
    lowerUrl.includes('/v/');

  // 6. Direct HLS (.m3u8), DASH (.mpd), or direct progressive video/audio
  const isDash =
    lowerUrl.includes('.mpd') ||
    lowerUrl.includes('/dash/') ||
    lowerUrl.includes('manifest.mpd') ||
    lowerUrl.includes('playlist.mpd');

  const isHls =
    lowerUrl.includes('.m3u8') ||
    lowerUrl.includes('/hls/') ||
    lowerUrl.includes('manifest.m3u8') ||
    lowerUrl.includes('playlist.m3u8');

  const isDirectVideo =
    isHls ||
    isDash ||
    /\.(?:mp4|m4v|webm|mov|ogv|ogg|mp3|m4a|aac|wav|flac|opus)(?:\?|&|$)/i.test(lowerUrl) ||
    lowerUrl.includes('r2.cloudflarestorage.com') ||
    (!isExplicitEmbed && (lowerUrl.includes('/stream/') || lowerUrl.includes('/video/')));

  if (isExplicitEmbed) {
    return {
      isPixeldrain: false,
      isEmbed: true,
      isDirectVideo: false,
      isHls: false,
      isDash: false,
      playbackStatus: 'playable',
      statusMessage: 'Interactive Web Embed Player'
    };
  }

  return {
    isPixeldrain: false,
    isDirectVideo: isDirectVideo || /^https?:\/\//i.test(lowerUrl),
    isHls,
    isDash,
    isEmbed: false,
    playbackStatus: 'playable',
    statusMessage: isDash ? 'MPEG-DASH adaptive stream (.mpd)' : isHls ? 'HLS live adaptive stream (.m3u8)' : 'Direct media stream'
  };
}

export interface FullReleaseMetadata {
  filename?: string;
  hostingService?: string;
  quality: string;
  resolution: string;
  is4K?: boolean;
  isMultiAudio?: boolean;
  audioTracksCount?: number;
  audioSummary?: string;
  videoCodec?: string;
  audioCodec?: string;
  audioChannels?: string;
  audioLanguages: string[];
  releaseSource?: string;
  containerExtension?: string;
  releaseGroup?: string;
  releaseTags: string[];
  hdrType?: string;
  size?: string;
  fileSize?: string;
  languageLabel?: string;
  isDualAudio?: boolean;
  isDubbed?: boolean;
  isSubbed?: boolean;
  fansubGroup?: string;
}

function safeDecodeComponentRepeated(value: string, maxPasses = 2): string {
  let current = value;
  for (let i = 0; i < maxPasses; i++) {
    try {
      const decoded = decodeURIComponent(current);
      if (decoded === current) break;
      current = decoded;
    } catch {
      break;
    }
  }
  return current;
}

export function parseContentDispositionFilename(headerValue?: string | null): string | undefined {
  if (!headerValue) return undefined;
  const decodedHeader = safeDecodeComponentRepeated(headerValue);
  const starMatch = decodedHeader.match(/filename\*\s*=\s*(?:UTF-8'')?([^;\r\n]+)/i);
  const plainMatch = decodedHeader.match(/filename\s*=\s*"([^"]+)"/i) || decodedHeader.match(/filename\s*=\s*([^;\r\n]+)/i);
  const raw = (starMatch?.[1] || plainMatch?.[1] || '').trim().replace(/^['"]+|['"]+$/g, '');
  if (!raw) return undefined;
  return raw;
}

export function extractCleanFilenameFromUrl(rawUrl?: string): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith('magnet:?')) {
    const dnMatch = trimmed.match(/[?&]dn=([^&]+)/i);
    if (dnMatch?.[1]) {
      return safeDecodeComponentRepeated(dnMatch[1].replace(/\+/g, ' ')).trim().replace(/^['"]+|['"]+$/g, '') || undefined;
    }
    return undefined;
  }

  try {
    const parsed = new URL(trimmed);
    const rcd = parsed.searchParams.get('response-content-disposition') || parsed.searchParams.get('content-disposition');
    if (rcd) {
      const fromRcd = parseContentDispositionFilename(rcd);
      if (fromRcd) return fromRcd;
    }
    const fnParam = parsed.searchParams.get('filename') || parsed.searchParams.get('name') || parsed.searchParams.get('dn');
    if (fnParam) {
      const cleanedParam = safeDecodeComponentRepeated(fnParam).trim().replace(/^['"]+|['"]+$/g, '');
      if (cleanedParam) return cleanedParam;
    }
    const lastSeg = parsed.pathname.split('/').filter(Boolean).pop();
    if (lastSeg) {
      const decodedSeg = safeDecodeComponentRepeated(lastSeg).trim();
      // Ignore opaque hex/UUID object keys unless they carry a real media extension or release dots
      if (/\.(?:mkv|mp4|m4v|avi|ts|m2ts|webm|m3u8|mpd|mov|flv|wmv)$/i.test(decodedSeg)) {
        return decodedSeg;
      }
      if (!/^[a-f0-9-]{20,}$/i.test(decodedSeg) && decodedSeg.length <= 180) {
        return decodedSeg;
      }
    }
  } catch {
    const bare = trimmed.split('?')[0].split('#')[0].split('/').filter(Boolean).pop();
    if (bare && /\.(?:mkv|mp4|m4v|avi|ts|m2ts|webm|m3u8|mpd|mov|flv|wmv)$/i.test(bare)) {
      return safeDecodeComponentRepeated(bare).trim();
    }
  }
  return undefined;
}

// Strip trailing release-group/domain tags (e.g. -4kHdHub.Com) when scanning for resolution or audio languages
function stripReleaseGroupSuffix(text: string): string {
  return text
    .replace(/\.(?:mkv|mp4|m4v|avi|ts|m2ts|webm|m3u8|mpd|mov|flv|wmv)\b/gi, '')
    .replace(/-[a-z0-9]+(?:\.(?:com|net|org|in|cc|to|me|tv|io|club|vip|mov|pro|xyz|site))?$/i, '')
    .trim();
}

// Full-Description Source Metadata Extractor
// Extracts genuine technical fields from provider responses, filenames, and descriptors
export function extractFullReleaseMetadata(
  rawTitle: string = '',
  rawName: string = '',
  targetUrl?: string
): FullReleaseMetadata {
  const cleanUrlFilename = targetUrl && /^https?:|^magnet:/i.test(targetUrl.trim())
    ? extractCleanFilenameFromUrl(targetUrl)
    : undefined;
  const combined = `${rawTitle} ${rawName}`.trim();
  const descriptorForScene = combined || cleanUrlFilename || '';
  const lowerCombined = descriptorForScene.toLowerCase();

  // 1. Quality & Resolution (never inspect raw URL query strings)
  const { quality, resolution, is4K } = extractQuality(rawTitle || cleanUrlFilename || '', rawName);

  // 2. File Size (e.g. 3.17 GB, 1.4 GB, 850 MB)
  const sizeMatch = descriptorForScene.match(/\b(\d+(?:\.\d+)?\s*(?:GB|MB|GiB|MiB))\b/i);
  const size = sizeMatch ? sizeMatch[1].toUpperCase() : undefined;

  // 3. Container Extension
  let containerExtension: string | undefined;
  const extMatch =
    descriptorForScene.match(/\.(mkv|mp4|m3u8|mpd|avi|ts|webm)\b/i) ||
    (cleanUrlFilename ? cleanUrlFilename.match(/\.(mkv|mp4|m3u8|mpd|avi|ts|webm)\b/i) : null) ||
    (targetUrl ? targetUrl.match(/\.(mkv|mp4|m3u8|mpd|avi|ts|webm)(?:\?|#|$)/i) : null);
  if (extMatch) {
    containerExtension = extMatch[1].toLowerCase();
  }

  // 4. Full Filename Detection
  let filename: string | undefined;
  const lines = (rawTitle || '').split(/\r?\n|•/);
  for (const line of lines) {
    const trimmed = line.trim().replace(/^['"]+|['"]+$/g, '');
    if (trimmed.includes('.') && /\.(mkv|mp4|avi|ts|webm)$/i.test(trimmed)) {
      filename = trimmed;
      break;
    }
  }
  if (!filename) {
    if (cleanUrlFilename && /\.(mkv|mp4|avi|ts|webm|m3u8|mpd)$/i.test(cleanUrlFilename)) {
      filename = cleanUrlFilename;
    } else {
      const sceneMatch = descriptorForScene.match(/(?:^|[\s"'(\[])([a-zA-Z0-9_\-\.]{5,}\.(?:mkv|mp4|avi|ts|webm))\b/i);
      if (sceneMatch?.[1]) {
        filename = sceneMatch[1];
      } else if (containerExtension && (descriptorForScene.includes('1080p') || descriptorForScene.includes('2160p') || descriptorForScene.includes('720p'))) {
        const candidate = lines.find(l => l.includes('1080p') || l.includes('2160p') || l.includes('720p'));
        if (candidate) {
          filename = candidate.trim().replace(/^\[.*?\]\s*/g, '');
        }
      }
    }
  }

  // 5. Hosting Service
  let hostingService: string | undefined;
  if (/\[PixelDrain\]/i.test(combined) || lowerCombined.includes('pixeldrain') || (targetUrl && /pixeldrain\.(?:com|dev)/i.test(targetUrl))) {
    hostingService = 'PixelDrain';
  } else if (/\[FastStream\]/i.test(combined) || lowerCombined.includes('faststream') || (targetUrl && (targetUrl.includes('faststream') || targetUrl.includes('/fsl')))) {
    hostingService = 'FastStream';
  } else if (/\[Cloudflare R2\]/i.test(combined) || lowerCombined.includes('cloudflare r2') || (targetUrl && targetUrl.includes('r2.cloudflarestorage'))) {
    hostingService = 'Cloudflare R2';
  } else if (/\[HubCloud\]/i.test(combined) || lowerCombined.includes('hubcloud') || (targetUrl && targetUrl.includes('hubcloud'))) {
    hostingService = 'HubCloud';
  } else if (/\[StreamTape\]/i.test(combined) || lowerCombined.includes('streamtape')) {
    hostingService = 'StreamTape';
  } else if (lowerCombined.includes('mkvdrama') || (targetUrl && targetUrl.includes('mkvdrama'))) {
    hostingService = 'MKVDrama';
  } else if (lowerCombined.includes('kisskh') || (targetUrl && targetUrl.includes('kisskh'))) {
    hostingService = 'KissKH';
  } else if (lowerCombined.includes('onetouchtv') || (targetUrl && targetUrl.includes('onetouchtv'))) {
    hostingService = 'OneTouchTV';
  } else if (lowerCombined.includes('yastream') || (targetUrl && targetUrl.includes('yastream.tamthai.de'))) {
    hostingService = 'YaStream';
  } else if (lowerCombined.includes('hdhub') || (targetUrl && targetUrl.includes('hdhub'))) {
    hostingService = 'HdHub';
  } else if (lowerCombined.includes('pengu') || (targetUrl && targetUrl.includes('pengu.uk'))) {
    hostingService = 'PenguPlay';
  } else if (lowerCombined.includes('torrentio') || (targetUrl && targetUrl.includes('torrentio'))) {
    hostingService = 'Torrentio';
  } else if (lowerCombined.includes('anime kitsu') || lowerCombined.includes('animekitsu')) {
    hostingService = 'Anime Kitsu';
  } else if (lowerCombined.includes('vidlink')) {
    hostingService = 'VidLink';
  } else if (lowerCombined.includes('vidfast')) {
    hostingService = 'VidFast';
  } else if (lowerCombined.includes('autoembed')) {
    hostingService = 'AutoEmbed';
  } else if (lowerCombined.includes('vidsrc') || lowerCombined.includes('vsembed')) {
    hostingService = 'VidSrc';
  } else if (lowerCombined.includes('2embed')) {
    hostingService = '2Embed';
  } else if (lowerCombined.includes('nontongo')) {
    hostingService = 'NontonGo';
  } else if (lowerCombined.includes('anyembed') || lowerCombined.includes('smashystream')) {
    hostingService = 'SmashyStream';
  } else if (lowerCombined.includes('vidnest')) {
    hostingService = 'VidNest';
  } else if (lowerCombined.includes('embed.su')) {
    hostingService = 'Embed.su';
  } else if (rawName) {
    hostingService = rawName.replace(/\r?\n+/g, ' · ').replace(/^\[+|\]+$/g, '').trim();
  }

  // 6. Video Codec
  let videoCodec: string | undefined;
  if (/\b(H\.?264|AVC|x264)\b/i.test(descriptorForScene)) {
    videoCodec = 'AVC';
  } else if (/\b(H\.?265|HEVC|x265)\b/i.test(descriptorForScene)) {
    videoCodec = 'HEVC';
  } else if (/\b(AV1)\b/i.test(descriptorForScene)) {
    videoCodec = 'AV1';
  } else if (/\b(VP9)\b/i.test(descriptorForScene)) {
    videoCodec = 'VP9';
  } else if (/\b(XviD|DivX)\b/i.test(descriptorForScene)) {
    videoCodec = 'XviD';
  }

  // 7. Audio Codec & Channels
  let audioCodec: string | undefined;
  let audioChannels: string | undefined;

  if (/\b(DDP\s*2\.0|DDP2\.0|EAC3\s*2\.0)\b/i.test(descriptorForScene)) {
    audioCodec = 'DDP';
    audioChannels = '2.0';
  } else if (/\b(DDP\s*5\.1|DDP5\.1|EAC3\s*5\.1|DDP|EAC3)\b/i.test(descriptorForScene)) {
    audioCodec = 'DDP';
    audioChannels = '5.1';
  } else if (/\b(Dolby\s*Atmos|Atmos)\b/i.test(descriptorForScene)) {
    audioCodec = 'Dolby Atmos';
  } else if (/\b(Dolby\s*Digital|DD\s*5\.1|AC3|AC-3)\b/i.test(descriptorForScene)) {
    audioCodec = 'Dolby Digital';
    audioChannels = '5.1';
  } else if (/\b(DTS-HD\s*MA|DTS-HD)\b/i.test(descriptorForScene)) {
    audioCodec = 'DTS-HD MA';
  } else if (/\b(DTS)\b/i.test(descriptorForScene)) {
    audioCodec = 'DTS';
  } else if (/\b(TrueHD)\b/i.test(descriptorForScene)) {
    audioCodec = 'TrueHD';
  } else if (/\b(FLAC)\b/i.test(descriptorForScene)) {
    audioCodec = 'FLAC';
  } else if (/\b(AAC\s*2\.0|AAC)\b/i.test(descriptorForScene)) {
    audioCodec = 'AAC';
    audioChannels = '2.0';
  }

  // 8. Release Source
  let releaseSource: string | undefined;
  if (/\b(WEB-DL|WEBDL)\b/i.test(descriptorForScene)) {
    releaseSource = 'WEB-DL';
  } else if (/\b(WEBRip|WEB-Rip)\b/i.test(descriptorForScene)) {
    releaseSource = 'WEBRip';
  } else if (/\b(BluRay|Blu-Ray|BDRip|BRRip)\b/i.test(descriptorForScene)) {
    releaseSource = 'BluRay';
  } else if (/\b(Remux)\b/i.test(descriptorForScene)) {
    releaseSource = 'Remux';
  } else if (/\b(HDTV)\b/i.test(descriptorForScene)) {
    releaseSource = 'HDTV';
  } else if (/\b(CAM|HDCAM|Telesync)\b/i.test(descriptorForScene)) {
    releaseSource = 'CAM';
  }

  // 9. Release Tags & HDR
  const releaseTags: string[] = [];
  let hdrType: string | undefined;

  if (/\b(AMZN)\b/i.test(descriptorForScene)) releaseTags.push('AMZN');
  if (/\b(NF|Netflix)\b/i.test(descriptorForScene)) releaseTags.push('NF');
  if (/\b(DSNP|Disney\+?)\b/i.test(descriptorForScene)) releaseTags.push('DSNP');
  if (/\b(ATVP|AppleTV\+?)\b/i.test(descriptorForScene)) releaseTags.push('ATVP');
  if (/\b(CR|Crunchyroll)\b/i.test(descriptorForScene)) releaseTags.push('CR');
  if (/\b(MAX|HBO)\b/i.test(descriptorForScene)) releaseTags.push('MAX');
  if (/\b(IMAX)\b/i.test(descriptorForScene)) releaseTags.push('IMAX');

  if (/\b(Dolby\s*Vision|DoVi|DV)\b/i.test(descriptorForScene)) {
    hdrType = 'Dolby Vision';
    releaseTags.push('Dolby Vision');
  } else if (/\b(HDR10\+)\b/i.test(descriptorForScene)) {
    hdrType = 'HDR10+';
    releaseTags.push('HDR10+');
  } else if (/\b(HDR|HDR10)\b/i.test(descriptorForScene)) {
    hdrType = 'HDR';
    releaseTags.push('HDR');
  }

  if (/\b(Multi|Multi-Audio|Dual\s*Audio)\b/i.test(descriptorForScene)) {
    releaseTags.push('Multi');
  }

  // 10. Release Group
  let releaseGroup: string | undefined;
  const groupMatch = descriptorForScene.match(/-([a-zA-Z0-9]+(?:\.[a-zA-Z0-9]+)?)(?:\.mkv|\.mp4|\.avi|\.webm|\s|$)/i);
  if (groupMatch && groupMatch[1] && !['mkv', 'mp4', 'avi', 'ts', 'webm', 'dl', 'rip'].includes(groupMatch[1].toLowerCase())) {
    releaseGroup = groupMatch[1];
  }

  // 11. Audio Languages & Multi Audio Determination (using clean filename/title, never raw URL params)
  const audioInspection = detectMultiAudio(rawTitle || cleanUrlFilename || '', rawName, cleanUrlFilename || '');

  return {
    filename,
    hostingService,
    quality,
    resolution,
    is4K,
    isMultiAudio: audioInspection.isMultiAudio,
    audioTracksCount: audioInspection.tracksCount,
    audioSummary: audioInspection.audioSummary,
    videoCodec,
    audioCodec,
    audioChannels,
    audioLanguages: audioInspection.audioLanguages,
    releaseSource,
    containerExtension,
    releaseGroup,
    releaseTags,
    hdrType,
    size,
    fileSize: size,
    languageLabel: audioInspection.languageLabel,
    isDualAudio: audioInspection.isDualAudio,
    isDubbed: audioInspection.isDubbed,
    isSubbed: audioInspection.isSubbed,
    fansubGroup: audioInspection.fansubGroup
  };
}

// Accurate Quality Extraction: Detects 4K UHD (2160p, 3840x2160, 4K-UHD, 4K60), 1440p QHD, 1080p FHD, 720p HD, etc.
export function extractQuality(title: string = '', name: string = ''): { quality: string; resolution: string; is4K: boolean } {
  const safeTitle = /^https?:|^magnet:/i.test(title.trim()) ? (extractCleanFilenameFromUrl(title) || '') : title;
  const safeName = /^https?:|^magnet:/i.test(name.trim()) ? (extractCleanFilenameFromUrl(name) || '') : name;
  const cleaned = stripReleaseGroupSuffix(`${safeTitle} ${safeName}`).toUpperCase();

  if (/(?<![A-Z0-9])(2160P|3840X2160|2160P60|4K-UHD|4K60|ULTRA\s*HD)(?![A-Z0-9])/.test(cleaned)) {
    return { quality: '4K UHD', resolution: '4K', is4K: true };
  }
  if (/(?<![A-Z0-9])(1440P|2560X1440|QHD)(?![A-Z0-9])/.test(cleaned)) {
    return { quality: '1440p QHD', resolution: '1440p', is4K: false };
  }
  if (/(?<![A-Z0-9])(1080P|1920X1080|FHD|FULL\s*HD)(?![A-Z0-9])/.test(cleaned)) {
    return { quality: '1080p FHD', resolution: '1080p', is4K: false };
  }
  if (/(?<![A-Z0-9])(720P|1280X720)(?![A-Z0-9])/.test(cleaned)) {
    return { quality: '720p HD', resolution: '720p', is4K: false };
  }
  if (/(?<![A-Z0-9])(480P|DVD-RIP)(?![A-Z0-9])/.test(cleaned)) {
    return { quality: '480p SD', resolution: '480p', is4K: false };
  }
  if (/(?<![A-Z0-9])(4K|UHD)(?![A-Z0-9])/.test(cleaned)) {
    return { quality: '4K UHD', resolution: '4K', is4K: true };
  }
  if (/(?<![A-Z0-9])(2K)(?![A-Z0-9])/.test(cleaned)) {
    return { quality: '1440p QHD', resolution: '1440p', is4K: false };
  }
  if (/(?<![A-Z0-9])(HD)(?![A-Z0-9])/.test(cleaned)) {
    return { quality: '720p HD', resolution: '720p', is4K: false };
  }
  if (/(?<![A-Z0-9])(SD|DVD)(?![A-Z0-9])/.test(cleaned)) {
    return { quality: '480p SD', resolution: '480p', is4K: false };
  }
  if (/(?<![A-Z0-9])(CAM|TELESYNC|HDCAM)(?![A-Z0-9])/.test(cleaned)) {
    return { quality: 'CAM', resolution: 'CAM', is4K: false };
  }
  if (/\b(REMUX|BLURAY|WEB-DL|WEBRIP)\b/.test(cleaned)) {
    const formatMatch = cleaned.match(/\b(REMUX|BLURAY|WEB-DL|WEBRIP)\b/);
    return { quality: formatMatch ? formatMatch[0] : '', resolution: '', is4K: false };
  }

  return { quality: '', resolution: '', is4K: false };
}

// Fansub release groups commonly found in anime stream links
const ANIME_FANSUB_GROUPS = [
  'SubsPlease',
  'Erai-raws',
  'Judas',
  'Ember',
  'LostYears',
  'ASW',
  'HorribleSubs',
  'Golumpa',
  'Toonami',
  'Yameii',
  'EMRG',
  'Commie',
  'Underwater',
  'Coalgirls',
  'Anime Time',
  'Kagura',
  'NanDesuKa'
];

function buildAudioInspectionSourceText(title: string = '', name: string = '', url: string = ''): string {
  const safeUrlPart = url && /^https?:|^magnet:/i.test(url.trim())
    ? (extractCleanFilenameFromUrl(url) || '')
    : url;
  const raw = `${title} ${name} ${safeUrlPart}`.trim();
  return stripReleaseGroupSuffix(raw);
}

// Audio Language Extraction: Discovers ONLY explicitly named audio languages from clean metadata (never hardcodes defaults or scans raw URL query params)
export function extractAudioLanguages(title: string = '', name: string = '', url: string = ''): string[] {
  const sourceText = buildAudioInspectionSourceText(title, name, url);
  if (!sourceText) return [];
  const lower = sourceText.toLowerCase();
  const languages: string[] = [];

  const addLang = (lang: string) => {
    if (!languages.includes(lang)) languages.push(lang);
  };

  if (
    /(?<![a-z0-9])(?:japanese|jpn|jap)(?![a-z0-9])/.test(lower) ||
    /[\[(]ja[\])]/.test(lower) ||
    /(?<![a-z0-9])(?:ja[\-_+\/]en|en[\-_+\/]ja)(?![a-z0-9])/.test(lower)
  ) {
    addLang('Japanese');
  }

  if (
    /(?<![a-z0-9])(?:english|eng)(?![a-z0-9])/.test(lower) ||
    /[\[(]en[\])]/.test(lower) ||
    /(?<![a-z0-9])(?:(?:hin|jap|jpn|tam|tel|mal|kan|kor|chi|spa|esp|fre|fra|ger|deu|ita|por|rus|ara|ja)[\-_+\/]en|en[\-_+\/](?:hin|jap|jpn|tam|tel|mal|kan|kor|chi|spa|esp|fre|fra|ger|deu|ita|por|rus|ara|ja))(?![a-z0-9])/.test(lower)
  ) {
    addLang('English');
  }

  if (/(?<![a-z0-9])(?:hindi|hin)(?![a-z0-9])/.test(lower)) {
    addLang('Hindi');
  }

  if (/(?<![a-z0-9])(?:tamil|tam)(?![a-z0-9])/.test(lower)) {
    addLang('Tamil');
  }

  if (/(?<![a-z0-9])(?:telugu|tel)(?![a-z0-9])/.test(lower)) {
    addLang('Telugu');
  }

  if (/(?<![a-z0-9])(?:malayalam|mal)(?![a-z0-9])/.test(lower)) {
    addLang('Malayalam');
  }

  if (/(?<![a-z0-9])(?:kannada|kan)(?![a-z0-9])/.test(lower)) {
    addLang('Kannada');
  }

  if (/(?<![a-z0-9])(?:bengali|bangla|ben)(?![a-z0-9])/.test(lower)) {
    addLang('Bengali');
  }

  if (/(?<![a-z0-9])(?:marathi|mar)(?![a-z0-9])/.test(lower)) {
    addLang('Marathi');
  }

  if (/(?<![a-z0-9])(?:punjabi|pan)(?![a-z0-9])/.test(lower)) {
    addLang('Punjabi');
  }

  if (/(?<![a-z0-9])(?:spanish|espanol|latino|castellano|spa|esp)(?![a-z0-9])/.test(lower)) {
    addLang('Spanish');
  }

  if (/(?<![a-z0-9])(?:french|francais|fra|fre|vff|vfq)(?![a-z0-9])/.test(lower)) {
    addLang('French');
  }

  if (/(?<![a-z0-9])(?:german|deutsch|ger|deu)(?![a-z0-9])/.test(lower)) {
    addLang('German');
  }

  if (/(?<![a-z0-9])(?:italian|italiano|ita)(?![a-z0-9])/.test(lower)) {
    addLang('Italian');
  }

  if (/(?<![a-z0-9])(?:portuguese|portugues|por|pt[\-_]?br)(?![a-z0-9])/.test(lower)) {
    addLang('Portuguese');
  }

  if (/(?<![a-z0-9])(?:russian|rus)(?![a-z0-9])/.test(lower)) {
    addLang('Russian');
  }

  if (/(?<![a-z0-9])(?:korean|kor)(?![a-z0-9])/.test(lower)) {
    addLang('Korean');
  }

  if (/(?<![a-z0-9])(?:chinese|mandarin|cantonese|chi|zho)(?![a-z0-9])/.test(lower)) {
    addLang('Chinese');
  }

  if (/(?<![a-z0-9])(?:arabic|ara)(?![a-z0-9])/.test(lower)) {
    addLang('Arabic');
  }

  if (/(?<![a-z0-9])(?:indonesian|indo|ind)(?![a-z0-9])/.test(lower)) {
    addLang('Indonesian');
  }

  if (/(?<![a-z0-9])(?:thai|tha)(?![a-z0-9])/.test(lower)) {
    addLang('Thai');
  }

  if (/(?<![a-z0-9])(?:turkish|tur)(?![a-z0-9])/.test(lower)) {
    addLang('Turkish');
  }

  if (/(?<![a-z0-9])(?:vietnamese|vie)(?![a-z0-9])/.test(lower)) {
    addLang('Vietnamese');
  }

  // Flag emoji detection (e.g. PenguPlay "🗣️ 🇬🇧 / 🇮🇳 / 🇰🇷")
  const flagMap: Array<[string, string]> = [
    ['🇬🇧', 'English'],
    ['🇺🇸', 'English'],
    ['🇮🇳', 'Hindi'],
    ['🇰🇷', 'Korean'],
    ['🇯🇵', 'Japanese'],
    ['🇪🇸', 'Spanish'],
    ['🇲🇽', 'Spanish'],
    ['🇫🇷', 'French'],
    ['🇩🇪', 'German'],
    ['🇮🇹', 'Italian'],
    ['🇵🇹', 'Portuguese'],
    ['🇧🇷', 'Portuguese'],
    ['🇷🇺', 'Russian'],
    ['🇨🇳', 'Chinese'],
    ['🇸🇦', 'Arabic'],
    ['🇮🇩', 'Indonesian'],
    ['🇹🇭', 'Thai'],
    ['🇹🇷', 'Turkish'],
    ['🇻🇳', 'Vietnamese']
  ];
  for (const [flag, lang] of flagMap) {
    if (sourceText.includes(flag)) addLang(lang);
  }

  return languages;
}

export interface AudioInspection {
  isMultiAudio: boolean;
  isDualAudio: boolean;
  isDubbed: boolean;
  isSubbed: boolean;
  audioLanguages: string[];
  audioSummary: string;
  languageLabel: string;
  tracksCount: number;
  fansubGroup?: string;
}

// Determines whether a link/release is multi-audio and extracts genuine track details
export function detectMultiAudio(title: string = '', name: string = '', url: string = ''): AudioInspection {
  const sourceText = buildAudioInspectionSourceText(title, name, url);
  const combined = sourceText.toLowerCase();
  const languages = extractAudioLanguages(title, name, url);

  // Detect fansub release group
  let fansubGroup: string | undefined;
  for (const group of ANIME_FANSUB_GROUPS) {
    if (new RegExp(`\\[${group}\\]|\\b${group}\\b`, 'i').test(sourceText)) {
      fansubGroup = group;
      break;
    }
  }

  const isDualAudio =
    /(?<![a-z0-9])(?:dual[\s.\-_]*audio|dual|jap[\-_+]eng|eng[\-_+]jap|hin[\-_+]eng|eng[\-_+]hin|sub\+dub|dub\+sub)(?![a-z0-9])/.test(combined) ||
    languages.length === 2;

  const isDubbed =
    /\b(dub|dubbed|dubs|english[\s.\-_]+dub|eng[\s.\-_]+dub|hindi[\s.\-_]+dub|toonami|funimation[\s.\-_]+dub)\b/i.test(combined) ||
    combined.includes('[dub]') ||
    combined.includes('(dub)');

  const isSubbed =
    /\b(sub|subbed|subs|english[\s.\-_]+sub|eng[\s.\-_]+sub|softsubs|hardsubs|vostfr)\b/i.test(combined) ||
    combined.includes('[sub]') ||
    combined.includes('(sub)') ||
    Boolean(fansubGroup);

  const hasExplicitMultiKeyword =
    isDualAudio ||
    /(?<![a-z0-9])(?:multi|multi[\s.\-_]*audio|multiaudio|tri[\-_]?audio|quad[\-_]?audio|multi[\-_]?lang|multilingual|2audio|3audio|dual[\-_]lat)(?![a-z0-9])/.test(combined);

  const filteredLangs = languages.filter(l => l !== 'Dual Audio' && l !== 'Multi Audio');
  const isMulti = hasExplicitMultiKeyword || filteredLangs.length >= 2;

  let audioSummary = '';
  let languageLabel = '';

  if (isDualAudio) {
    if (filteredLangs.length >= 2) {
      audioSummary = `Dual Audio (${filteredLangs.slice(0, 2).join(' + ')})`;
      languageLabel = `Dual Audio (${filteredLangs.slice(0, 2).join(' + ')})`;
    } else if (filteredLangs.length === 1) {
      audioSummary = `Dual Audio (${filteredLangs[0]})`;
      languageLabel = `Dual Audio (${filteredLangs[0]})`;
    } else {
      audioSummary = 'Dual Audio';
      languageLabel = 'Dual Audio';
    }
  } else if (isMulti) {
    if (filteredLangs.length >= 2) {
      audioSummary = `Multi-Audio (${filteredLangs.slice(0, 3).join(' + ')}${filteredLangs.length > 3 ? ` +${filteredLangs.length - 3}` : ''})`;
      languageLabel = `Multi-Audio (${filteredLangs.slice(0, 2).join(' + ')})`;
    } else if (filteredLangs.length === 1) {
      audioSummary = `Multi-Audio (${filteredLangs[0]})`;
      languageLabel = `Multi-Audio (${filteredLangs[0]})`;
    } else {
      audioSummary = 'Multi-Audio';
      languageLabel = 'Multi-Audio';
    }
  } else if (isDubbed) {
    if (filteredLangs.length > 0) {
      audioSummary = `${filteredLangs[0]} Dub`;
      languageLabel = `${filteredLangs[0]} Dub`;
    } else {
      audioSummary = 'Dubbed';
      languageLabel = 'Dubbed';
    }
  } else if (filteredLangs.length === 1) {
    audioSummary = `${filteredLangs[0]} Audio`;
    languageLabel = `${filteredLangs[0]}`;
  } else if (fansubGroup) {
    audioSummary = `${fansubGroup} Release`;
    languageLabel = `${fansubGroup} [Sub]`;
  } else if (isSubbed) {
    audioSummary = 'Subtitled';
    languageLabel = 'Subtitled';
  }

  return {
    isMultiAudio: isMulti,
    isDualAudio,
    isDubbed,
    isSubbed,
    audioLanguages: filteredLangs,
    audioSummary,
    languageLabel,
    tracksCount: filteredLangs.length > 0 ? filteredLangs.length : (isDualAudio || isMulti ? 2 : 0),
    fansubGroup
  };
}

// Read and probe link metadata: identifies 4K resolution, HLS tracks, and determines if it is multi-audio
export async function readLinkMetadata(
  urlInput: string,
  titleHint?: string
): Promise<LinkInspectionResult> {
  if (!urlInput || typeof urlInput !== 'string') {
    return {
      url: '',
      engine: 'video',
      recommendedUrl: '',
      statusMessage: 'No URL provided'
    };
  }

  let cleanUrl = urlInput.trim();
  if (cleanUrl.startsWith('/api/proxy/stream?') || cleanUrl.startsWith('/api/proxy/transmux?')) {
    const rawMatch = cleanUrl.match(/[?&]url=([^&]+)/);
    if (rawMatch && rawMatch[1]) {
      try {
        cleanUrl = decodeURIComponent(rawMatch[1]);
      } catch {}
    }
  }
  const lowerUrl = cleanUrl.toLowerCase();
  const inspected = inspectMediaUrl(cleanUrl);
  const urlFilename = extractCleanFilenameFromUrl(cleanUrl);

  const initialHintSource = [titleHint, urlFilename].filter(Boolean).join(' ');
  const initialQuality = extractQuality(initialHintSource, '');
  const initialAudio = detectMultiAudio(initialHintSource, '', '');

  let engine: LinkInspectionResult['engine'] = 'video';
  const isHubCloud = isHubCloudUrl(cleanUrl);
  if (cleanUrl.startsWith('magnet:?')) engine = 'magnet';
  else if (inspected.isPixeldrain) engine = 'pixeldrain';
  else if (isHubCloud) engine = 'video';
  else if (inspected.isFsl) engine = 'fsl';
  else if (inspected.isHls || lowerUrl.includes('.m3u8')) engine = 'hls';
  else if (inspected.isDash || lowerUrl.includes('.mpd')) engine = 'dash';
  else if (inspected.isEmbed) engine = 'iframe';
  else if (lowerUrl.includes('youtube.com') || lowerUrl.includes('youtu.be')) engine = 'youtube';
  else if (inspected.isDirectVideo) engine = 'video';
  else if (inspected.playbackStatus === 'external_only') engine = 'external';

  let recommendedUrl = inspected.proxyUrl || cleanUrl;
  let directUrl = (inspected.isDirectVideo || inspected.isPixeldrain || inspected.isHls || inspected.isDash) ? (inspected.proxyUrl || cleanUrl) : undefined;
  let embedUrl = inspected.isEmbed ? (inspected.proxyUrl || cleanUrl) : undefined;

  let is4K = initialQuality.is4K;
  let resolution = initialQuality.resolution;
  let quality = initialQuality.quality;
  let isMultiAudio = initialAudio.isMultiAudio;
  let audioTracksCount = initialAudio.tracksCount;
  let audioLanguages = initialAudio.audioLanguages;
  let audioSummary = initialAudio.audioSummary;
  let videoCodec: string | undefined;
  let audioCodec: string | undefined;
  let audioChannels: string | undefined;
  let hdrType: string | undefined;
  let fileSize: string | undefined;
  let filename: string | undefined;
  let statusCode: number | undefined = 200;
  let contentType: string | undefined;
  let contentLength: number | undefined;
  let finalUrl: string = cleanUrl;
  let probeTargetUrl: string = cleanUrl;
  let detectedAudioTracks: Array<{ id: number | string; name: string; lang?: string; isDefault?: boolean }> = [];
  let detectedSubtitleTracks: Array<{ id: number | string; name: string; lang?: string; isDefault?: boolean; type?: string; uri?: string }> = [];
  let detectedQualityVariants: Array<{ id: number; label: string; height?: number; bitrate?: number }> = [];

  // 1. If Magnet / Torrent
  if (cleanUrl.startsWith('magnet:?')) {
    const dnMatch = cleanUrl.match(/[?&]dn=([^&]+)/i);
    const dn = dnMatch ? decodeURIComponent(dnMatch[1]) : titleHint || 'Torrent Stream';
    filename = dn;
    const fullMeta = extractFullReleaseMetadata(dn, titleHint || '', cleanUrl);
    is4K = fullMeta.is4K || is4K;
    resolution = fullMeta.resolution;
    quality = fullMeta.quality;
    isMultiAudio = fullMeta.isMultiAudio || isMultiAudio;
    audioTracksCount = fullMeta.audioTracksCount || audioTracksCount;
    audioLanguages = fullMeta.audioLanguages;
    audioSummary = fullMeta.audioSummary || (isMultiAudio ? 'Multi-Audio Stream' : 'Single Audio');
    videoCodec = fullMeta.videoCodec;
    audioCodec = fullMeta.audioCodec;
    hdrType = fullMeta.hdrType;
    fileSize = fullMeta.fileSize;

    return {
      url: cleanUrl,
      engine: 'magnet',
      recommendedUrl: cleanUrl,
      isMagnet: true,
      statusCode: 200,
      contentType: 'application/x-bittorrent',
      titleHint: dn,
      filename,
      is4K,
      resolution,
      quality,
      isMultiAudio,
      audioTracksCount,
      audioLanguages,
      audioSummary,
      videoCodec,
      audioCodec,
      hdrType,
      fileSize,
      statusMessage: `Torrent Magnet parsed • ${is4K ? '⚡ 4K UHD' : resolution} • ${audioSummary}`
    };
  }

  // 2. If Pixeldrain
  if (inspected.isPixeldrain && inspected.pixeldrainFileId) {
    const pdProxyPath = `/api/proxy/pixeldrain/${inspected.pixeldrainFileId}`;
    recommendedUrl = pdProxyPath;
    directUrl = pdProxyPath;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const infoRes = await fetch(`https://pixeldrain.com/api/file/${inspected.pixeldrainFileId}/info`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: 'application/json'
        },
        signal: controller.signal
      });
      clearTimeout(timeout);
      if (infoRes.ok) {
        const info = await infoRes.json();
        filename = info.name || filename;
        contentType = info.mime_type;
        if (info.size) {
          contentLength = info.size;
          fileSize = info.size > 1073741824
            ? `${(info.size / 1073741824).toFixed(2)} GB`
            : `${(info.size / 1048576).toFixed(1)} MB`;
        }
        const avail = String(info.availability || '').trim();
        const isRateLimited =
          info.success === false ||
          info.can_download === false ||
          /rate_limited|captcha|hotlink/i.test(avail);
        if (isRateLimited) {
          statusCode = 403;
        }
        if (filename) {
          const fullMeta = extractFullReleaseMetadata(filename, titleHint || '', cleanUrl);
          is4K = fullMeta.is4K || is4K;
          resolution = fullMeta.resolution;
          quality = fullMeta.quality;
          isMultiAudio = fullMeta.isMultiAudio || isMultiAudio;
          audioTracksCount = fullMeta.audioTracksCount || audioTracksCount;
          audioLanguages = fullMeta.audioLanguages;
          audioSummary = fullMeta.audioSummary || audioSummary;
          videoCodec = fullMeta.videoCodec;
          audioCodec = fullMeta.audioCodec;
          hdrType = fullMeta.hdrType;
        }
        const pdMetaText = `${filename || ''} ${contentType || ''}`.toLowerCase();
        const pdNeedsTransmux =
          /matroska|x-msvideo|x-flv|mp2t|x-ms-wmv/i.test(pdMetaText) ||
          /\.(?:mkv|avi|flv|ts|m2ts|mts|wmv|vob|mpg|mpeg|3gp|rmvb|asf)$/i.test(filename || '') ||
          /\b(dd\+|ddp(?:\d|\b)|eac3|e-ac-3|ac3|dts|truehd|x265|hevc|h\.?265|10bit)\b/i.test(pdMetaText);
        if (pdNeedsTransmux) {
          recommendedUrl = buildTransmuxProxyPath(pdProxyPath);
          directUrl = recommendedUrl;
          engine = recommendedUrl.includes('transmux-hls') ? 'hls' : 'video';
        }
      }
    } catch {}
  }

  // 2b. If HubCloud FSL link, resolve to direct R2/Pixeldrain/10Gbps target before probing
  if (isHubCloud) {
    try {
      const hc = await resolveHubCloudStream(cleanUrl);
      if (hc && hc.candidates.length > 0) {
        probeTargetUrl = hc.candidates[0];
        finalUrl = hc.candidates[0];
        if (hc.filename) filename = hc.filename;
        if (hc.fileSize) fileSize = hc.fileSize;
        recommendedUrl = hc.isMkv
          ? buildTransmuxProxyPath(cleanUrl)
          : `/api/proxy/stream?url=${encodeURIComponent(cleanUrl)}`;
        directUrl = recommendedUrl;
        if (filename) {
          const fullMeta = extractFullReleaseMetadata(filename, titleHint || '', cleanUrl);
          is4K = fullMeta.is4K || is4K;
          resolution = fullMeta.resolution || resolution;
          quality = fullMeta.quality || quality;
          isMultiAudio = fullMeta.isMultiAudio || isMultiAudio;
          audioTracksCount = fullMeta.audioTracksCount || audioTracksCount;
          audioLanguages = fullMeta.audioLanguages.length > 0 ? fullMeta.audioLanguages : audioLanguages;
          audioSummary = fullMeta.audioSummary || audioSummary;
          videoCodec = fullMeta.videoCodec || videoCodec;
          audioCodec = fullMeta.audioCodec || audioCodec;
          hdrType = fullMeta.hdrType || hdrType;
        }
      }
    } catch {}
  }

  const parseHlsManifestText = (manifestText: string) => {
    const audioRegex = /#EXT-X-MEDIA:TYPE=AUDIO[^\r\n]*/gi;
    const audioLines = manifestText.match(audioRegex) || [];

    if (audioLines.length > 0) {
      const parsedTracks: Array<{ id: number; name: string; lang?: string; isDefault?: boolean }> = [];
      const detectedLangs: string[] = [];

      audioLines.forEach((line, idx) => {
        const nameMatch = line.match(/NAME="([^"]+)"/i) || line.match(/NAME=([^,\r\n]+)/i);
        const langMatch = line.match(/LANGUAGE="([^"]+)"/i) || line.match(/LANGUAGE=([^,\r\n]+)/i);
        const defaultMatch = /DEFAULT=YES/i.test(line);

        const name = nameMatch ? nameMatch[1].trim() : `Track ${idx + 1}`;
        const lang = langMatch ? langMatch[1].trim().toLowerCase() : undefined;

        parsedTracks.push({
          id: idx,
          name,
          lang,
          isDefault: defaultMatch
        });

        const langTitle = lang
          ? lang === 'ja'
            ? 'Japanese'
            : lang === 'en'
            ? 'English'
            : lang === 'es'
            ? 'Spanish'
            : lang === 'fr'
            ? 'French'
            : lang === 'de'
            ? 'German'
            : lang === 'hi'
            ? 'Hindi'
            : lang.toUpperCase()
          : name;
        if (!detectedLangs.includes(langTitle)) {
          detectedLangs.push(langTitle);
        }
      });

      detectedAudioTracks = parsedTracks;
      audioTracksCount = parsedTracks.length;
      if (parsedTracks.length >= 2 || detectedLangs.length >= 2) {
        isMultiAudio = true;
        audioLanguages = detectedLangs;
        audioSummary = `Multi-Audio (${detectedLangs.slice(0, 3).join(' + ')}${detectedLangs.length > 3 ? ` +${detectedLangs.length - 3}` : ''} • ${parsedTracks.length} Tracks)`;
      } else if (detectedLangs.length === 1) {
        audioLanguages = detectedLangs;
        audioSummary = `Single Audio (${detectedLangs[0]})`;
      }
    }

    const subRegex = /#EXT-X-MEDIA:TYPE=SUBTITLES[^\r\n]*/gi;
    const subLines = manifestText.match(subRegex) || [];
    if (subLines.length > 0) {
      const parsedSubs: Array<{ id: number; name: string; lang?: string; isDefault?: boolean; type?: string; uri?: string }> = [];
      subLines.forEach((line, idx) => {
        const nameMatch = line.match(/NAME="([^"]+)"/i) || line.match(/NAME=([^,\r\n]+)/i);
        const langMatch = line.match(/LANGUAGE="([^"]+)"/i) || line.match(/LANGUAGE=([^,\r\n]+)/i);
        const defaultMatch = /DEFAULT=YES/i.test(line);
        const uriMatch = line.match(/URI="([^"]+)"/i) || line.match(/URI=([^,\r\n]+)/i);
        const name = nameMatch ? nameMatch[1].trim() : `Subtitle ${idx + 1}`;
        const lang = langMatch ? langMatch[1].trim().toLowerCase() : undefined;
        parsedSubs.push({
          id: idx,
          name,
          lang,
          isDefault: defaultMatch,
          type: 'hls',
          uri: uriMatch ? uriMatch[1].trim() : undefined
        });
      });
      detectedSubtitleTracks = parsedSubs;
    }

    const streamInfRegex = /#EXT-X-STREAM-INF:([^\r\n]+)/gi;
    let streamMatch: RegExpExecArray | null;
    let highestHeight = 0;
    const detectedCodecs: string[] = [];

    while ((streamMatch = streamInfRegex.exec(manifestText)) !== null) {
      const inf = streamMatch[1];
      const resMatch = inf.match(/RESOLUTION=(\d+)x(\d+)/i);
      const bwMatch = inf.match(/BANDWIDTH=(\d+)/i);
      const bitrate = bwMatch ? parseInt(bwMatch[1], 10) : undefined;

      if (resMatch) {
        const w = parseInt(resMatch[1], 10);
        const h = parseInt(resMatch[2], 10);
        if (h > highestHeight) highestHeight = h;
        if (w >= 3840 || h >= 2160) {
          is4K = true;
          resolution = '4K UHD';
          quality = '4K (2160p)';
        } else if (h >= 1080 && highestHeight < 2160) {
          resolution = '1080p FHD';
          quality = '1080p';
        }

        const label = h >= 2160 ? '4K (2160p)' : h >= 1440 ? '1440p QHD' : h >= 1080 ? '1080p FHD' : h >= 720 ? '720p HD' : `${h}p`;
        detectedQualityVariants.push({
          id: detectedQualityVariants.length,
          label: bitrate ? `${label} (${(bitrate / 1000000).toFixed(1)} Mbps)` : label,
          height: h,
          bitrate
        });
      }

      const codecMatch = inf.match(/CODECS="([^"]+)"/i);
      if (codecMatch) {
        const cList = codecMatch[1].split(',').map(c => c.trim());
        detectedCodecs.push(...cList);
      }
    }

    if (highestHeight >= 2160) {
      is4K = true;
      resolution = '4K UHD';
      quality = '4K (2160p)';
    }

    if (detectedCodecs.some(c => c.startsWith('hvc') || c.startsWith('hev') || c.includes('265'))) {
      videoCodec = 'HEVC / H.265';
    } else if (detectedCodecs.some(c => c.startsWith('avc') || c.includes('264'))) {
      videoCodec = 'AVC / H.264';
    } else if (detectedCodecs.some(c => c.startsWith('av01'))) {
      videoCodec = 'AV1';
    }

    if (detectedCodecs.some(c => c.startsWith('dvh') || c.includes('dovi'))) {
      hdrType = 'Dolby Vision';
    } else if (detectedCodecs.some(c => c.includes('hdr'))) {
      hdrType = 'HDR';
    }

    if (detectedCodecs.some(c => c.includes('ec-3') || c.includes('eac3') || c.includes('atmos'))) {
      audioCodec = 'Dolby Digital Plus (E-AC3)';
    } else if (detectedCodecs.some(c => c.includes('mp4a'))) {
      audioCodec = 'AAC';
    }
  };

  // 3. If HLS stream (.m3u8)
  if (engine === 'hls' || cleanUrl.includes('.m3u8')) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const hlsRes = await fetch(cleanUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': '*/*'
        },
        signal: controller.signal
      });
      clearTimeout(timeout);

      statusCode = hlsRes.status;
      contentType = hlsRes.headers.get('content-type') || 'application/vnd.apple.mpegurl';
      finalUrl = hlsRes.url || cleanUrl;

      if (hlsRes.ok) {
        const manifestText = await hlsRes.text();
        parseHlsManifestText(manifestText);
      }
    } catch (hlsErr) {
      console.warn('[readLinkMetadata] HLS live probe warning:', hlsErr);
    }
  } else if (cleanUrl.includes('.mpd') || lowerUrl.includes('/dash/')) {
    // 3b. DASH manifest (.mpd) inspection
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const dashRes = await fetch(cleanUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': '*/*'
        },
        signal: controller.signal
      });
      clearTimeout(timeout);
      statusCode = dashRes.status;
      if (dashRes.ok) {
        finalUrl = dashRes.url || cleanUrl;
        const dashXml = await dashRes.text();
        contentType = dashRes.headers.get('content-type') || 'application/dash+xml';
        const adaptationRegex = /<AdaptationSet\b([^>]*)>([\s\S]*?)<\/AdaptationSet>/gi;
        let aMatch: RegExpExecArray | null;
        let audioIdx = 0;
        let subIdx = 0;
        while ((aMatch = adaptationRegex.exec(dashXml)) !== null) {
          const attrs = aMatch[1];
          const isAudio = /contentType="audio"/i.test(attrs) || /mimeType="audio/i.test(attrs);
          const isText = /contentType="text"/i.test(attrs) || /mimeType="text/i.test(attrs) || /mimeType="application\/ttml/i.test(attrs);
          const langMatch = attrs.match(/lang="([^"]+)"/i);
          const lang = langMatch ? langMatch[1].trim() : undefined;
          if (isAudio) {
            const trackName = lang ? `Audio (${lang.toUpperCase()})` : `Audio Track ${audioIdx + 1}`;
            detectedAudioTracks.push({
              id: audioIdx++,
              name: trackName,
              lang
            });
            if (lang && !audioLanguages.includes(lang)) {
              audioLanguages.push(lang);
            }
          } else if (isText) {
            const subName = lang ? `Subtitle (${lang.toUpperCase()})` : `Subtitle ${subIdx + 1}`;
            detectedSubtitleTracks.push({
              id: subIdx++,
              name: subName,
              lang,
              type: 'dash'
            });
          }
        }
        if (detectedAudioTracks.length > 1) {
          isMultiAudio = true;
          audioTracksCount = detectedAudioTracks.length;
          audioSummary = `DASH Multi-Audio (${detectedAudioTracks.length} Tracks)`;
        }
      }
    } catch (dashErr) {
      console.warn('[readLinkMetadata] DASH live probe warning:', dashErr);
    }
  } else if (engine === 'video' || engine === 'external') {
    // 4. Direct video or external file: for extensionless redirectors (e.g., pengu.uk/play/...), skip HEAD and go straight to a single-hop Range GET so we don't burn two round-trips
    const probeLower = probeTargetUrl.toLowerCase();
    const isExtensionlessRedirector = /\/play\/|\/redirect\/|\/stream\/|\/watch\//i.test(probeLower) || !/\.(mp4|mkv|webm|mov|avi|m4v|ts)(\?|$)/i.test(probeLower);
    let needsRangeFallback = isExtensionlessRedirector;
    if (!isExtensionlessRedirector) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const headRes = await fetch(probeTargetUrl, {
          method: 'HEAD',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
          },
          signal: controller.signal
        });
        clearTimeout(timeout);

        if (headRes.ok) {
          finalUrl = headRes.url || probeTargetUrl;
          statusCode = headRes.status;
          contentType = headRes.headers.get('content-type') || contentType;
          const cl = headRes.headers.get('content-length');
          if (cl) {
            const numBytes = parseInt(cl, 10);
            contentLength = numBytes;
            if (!isNaN(numBytes)) {
              fileSize = numBytes > 1073741824
                ? `${(numBytes / 1073741824).toFixed(2)} GB`
                : `${(numBytes / 1048576).toFixed(1)} MB`;
            }
          }

          const cd = headRes.headers.get('content-disposition');
          const parsedCdFilename = parseContentDispositionFilename(cd);
          if (parsedCdFilename) {
            filename = parsedCdFilename;
          }

          const lowerCt = (contentType || '').toLowerCase();
          const lowerFinal = (finalUrl || '').toLowerCase();
          const lowerFn = (filename || '').toLowerCase();
          if (lowerCt.includes('mpegurl') || lowerFinal.includes('.m3u8') || lowerFn.endsWith('.m3u8')) {
            engine = 'hls';
            directUrl = finalUrl || probeTargetUrl;
            recommendedUrl = directUrl;
            try {
              const mRes = await fetch(directUrl, {
                headers: {
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                  'Accept': '*/*'
                }
              });
              if (mRes.ok) {
                parseHlsManifestText(await mRes.text());
              }
            } catch {}
          } else if (lowerCt.includes('dash+xml') || lowerFinal.includes('.mpd') || lowerFn.endsWith('.mpd')) {
            engine = 'dash';
            directUrl = finalUrl || probeTargetUrl;
            recommendedUrl = directUrl;
          } else if (lowerCt.includes('text/html') || lowerCt.includes('application/xhtml')) {
            engine = 'iframe';
            embedUrl = finalUrl || probeTargetUrl;
            directUrl = undefined;
            recommendedUrl = embedUrl;
          }
        } else {
          statusCode = headRes.status;
          if ([400, 403, 405, 501].includes(headRes.status)) {
            needsRangeFallback = true;
          }
        }
      } catch {
        needsRangeFallback = true;
      }
    }

    if (needsRangeFallback) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8000);
        const rangeRes = await fetch(probeTargetUrl, {
          headers: {
            'Range': 'bytes=0-2048',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
          },
          signal: controller.signal
        });
        clearTimeout(timeout);
        finalUrl = rangeRes.url || probeTargetUrl;
        statusCode = rangeRes.status;
        contentType = rangeRes.headers.get('content-type') || contentType;

        const contentRange = rangeRes.headers.get('content-range') || '';
        const totalRangeMatch = contentRange.match(/\/(\d+)$/);
        const rawCl = rangeRes.headers.get('content-length');
        const totalBytes = totalRangeMatch
          ? parseInt(totalRangeMatch[1], 10)
          : (rangeRes.status === 200 && rawCl ? parseInt(rawCl, 10) : NaN);
        if (!isNaN(totalBytes) && totalBytes > 0) {
          contentLength = totalBytes;
          fileSize = totalBytes > 1073741824
            ? `${(totalBytes / 1073741824).toFixed(2)} GB`
            : `${(totalBytes / 1048576).toFixed(1)} MB`;
        }

        const cd = rangeRes.headers.get('content-disposition');
        const parsedCdFilename = parseContentDispositionFilename(cd);
        if (parsedCdFilename) {
          filename = parsedCdFilename;
        }

        const lowerCt = (contentType || '').toLowerCase();
        const lowerFinal = (finalUrl || '').toLowerCase();
        const lowerFn = (filename || '').toLowerCase();
        const sniffBuf = Buffer.from(await rangeRes.arrayBuffer());
        const headText = sniffBuf.toString('utf8', 0, Math.min(sniffBuf.length, 512)).trimStart();
        if (lowerCt.includes('mpegurl') || lowerFinal.includes('.m3u8') || lowerFn.endsWith('.m3u8') || headText.startsWith('#EXTM3U')) {
          engine = 'hls';
          directUrl = finalUrl || cleanUrl;
          recommendedUrl = directUrl;
          try {
            const fullText = sniffBuf.toString('utf8');
            if (rangeRes.status === 200 && fullText.includes('#EXTM3U')) {
              parseHlsManifestText(fullText);
            } else {
              const mRes = await fetch(directUrl, {
                headers: {
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                  'Accept': '*/*'
                }
              });
              if (mRes.ok) {
                parseHlsManifestText(await mRes.text());
              }
            }
          } catch {}
        } else if (lowerCt.includes('dash+xml') || lowerFinal.includes('.mpd') || lowerFn.endsWith('.mpd') || /^<mpd\b/i.test(headText) || (headText.startsWith('<?xml') && headText.includes('<MPD'))) {
          engine = 'dash';
          directUrl = finalUrl || cleanUrl;
          recommendedUrl = directUrl;
        } else if (lowerCt.includes('text/html') || /^<!doctype\s+html|^<html\b/i.test(headText)) {
          engine = 'iframe';
          embedUrl = finalUrl || cleanUrl;
          directUrl = undefined;
          recommendedUrl = embedUrl;
        }
      } catch {}
    }
  }

  // 5. Synthesize Scene / Filename Metadata (only from clean filename & titleHint, never raw URL params)
  const targetDescriptor = [filename, titleHint, urlFilename].filter(Boolean).join(' ').trim();
  const fullMeta = extractFullReleaseMetadata(targetDescriptor, '', cleanUrl);

  if (!filename) {
    filename = fullMeta.filename || urlFilename || undefined;
  }

  is4K = is4K || Boolean(fullMeta.is4K);
  resolution = is4K ? '4K UHD' : (fullMeta.resolution || resolution || '');
  quality = is4K ? '4K UHD' : (fullMeta.quality || quality || '');

  isMultiAudio = isMultiAudio || Boolean(fullMeta.isMultiAudio);
  audioTracksCount = Math.max(audioTracksCount, fullMeta.audioTracksCount || 0);
  if (fullMeta.audioLanguages.length > 0 && audioLanguages.length <= 1) {
    audioLanguages = fullMeta.audioLanguages;
  }
  audioSummary = fullMeta.audioSummary || audioSummary || '';
  if (!videoCodec && fullMeta.videoCodec) videoCodec = fullMeta.videoCodec;
  if (!audioCodec && fullMeta.audioCodec) audioCodec = fullMeta.audioCodec;
  if (!hdrType && fullMeta.hdrType) hdrType = fullMeta.hdrType;
  if (!fileSize && fullMeta.fileSize) fileSize = fullMeta.fileSize;

  const statusParts: string[] = [];
  if (is4K) statusParts.push('4K UHD (2160p)');
  else if (resolution) statusParts.push(resolution);
  if (audioSummary) statusParts.push(audioSummary);
  else if (isMultiAudio) statusParts.push(audioTracksCount > 0 ? `Multi-Audio (${audioTracksCount} Tracks)` : 'Multi-Audio');
  if (hdrType) statusParts.push(hdrType);
  if (videoCodec) statusParts.push(videoCodec);
  if (fileSize) statusParts.push(fileSize);

  return {
    url: cleanUrl,
    engine,
    recommendedUrl,
    directUrl,
    embedUrl,
    proxyUrl: inspected.proxyUrl,
    isCorsAllowed: true,
    contentType,
    contentLength,
    finalUrl,
    statusCode,
    titleHint: titleHint || filename,
    isDirectVideo: inspected.isDirectVideo,
    isHls: inspected.isHls || engine === 'hls',
    isDash: inspected.isDash || engine === 'dash',
    isPixeldrain: inspected.isPixeldrain,
    isFsl: inspected.isFsl,
    isYouTube: engine === 'youtube',
    isMagnet: engine === 'magnet',
    is4K,
    resolution,
    quality,
    isMultiAudio,
    audioTracksCount,
    audioLanguages,
    audioSummary,
    languageLabel: fullMeta.languageLabel || initialAudio.languageLabel,
    isDualAudio: fullMeta.isDualAudio || initialAudio.isDualAudio,
    isDubbed: fullMeta.isDubbed || initialAudio.isDubbed,
    isSubbed: fullMeta.isSubbed || initialAudio.isSubbed,
    fansubGroup: fullMeta.fansubGroup || initialAudio.fansubGroup,
    videoCodec,
    audioCodec,
    audioChannels,
    hdrType,
    fileSize,
    filename,
    detectedAudioTracks: detectedAudioTracks.length > 0 ? detectedAudioTracks : undefined,
    detectedSubtitleTracks: detectedSubtitleTracks.length > 0 ? detectedSubtitleTracks : undefined,
    detectedQualityVariants: detectedQualityVariants.length > 0 ? detectedQualityVariants : undefined,
    statusMessage: statusParts.join(' • ')
  };
}

// Curated canonical cross-mapping between TMDB ID and TVDB / IMDb IDs
const CANONICAL_ID_MAP: Record<number, { tvdbId: number; imdbId?: string }> = {
  // Anime
  1429: { tvdbId: 267440, imdbId: 'tt2560140' }, // Attack on Titan
  95479: { tvdbId: 371971, imdbId: 'tt12343534' }, // Jujutsu Kaisen
  85937: { tvdbId: 352872, imdbId: 'tt9335498' }, // Demon Slayer
  213713: { tvdbId: 422055, imdbId: 'tt21209876' }, // Solo Leveling
  65930: { tvdbId: 305288, imdbId: 'tt5626028' }, // My Hero Academia
  30984: { tvdbId: 74796, imdbId: 'tt0434665' }, // Bleach (Original)
  214756: { tvdbId: 400030, imdbId: 'tt14986406' }, // Bleach: Thousand-Year Blood War
  73223: { tvdbId: 331753, imdbId: 'tt7441658' }, // Black Clover
  42705: { tvdbId: 85249, imdbId: 'tt1378155' }, // Fullmetal Alchemist: Brotherhood
  31911: { tvdbId: 72775, imdbId: 'tt0421357' }, // Fullmetal Alchemist (2003)
  12971: { tvdbId: 76703, imdbId: 'tt0214341' }, // Dragon Ball Z
  67026: { tvdbId: 295068, imdbId: 'tt4644488' }, // Dragon Ball Super
  12609: { tvdbId: 76666, imdbId: 'tt0130628' }, // Dragon Ball (1986)
  43814: { tvdbId: 247884, imdbId: 'tt2074290' }, // Fate/Zero
  61415: { tvdbId: 284166, imdbId: 'tt3780614' }, // Fate/stay night: Unlimited Blade Works
  34391: { tvdbId: 79549, imdbId: 'tt0851151' }, // Fate/stay night (2006)
  89006: { tvdbId: 359247, imdbId: 'tt10233448' }, // Vinland Saga
  120089: { tvdbId: 403810, imdbId: 'tt13706018' }, // Spy x Family
  63926: { tvdbId: 293145, imdbId: 'tt4508902' }, // One-Punch Man
  65942: { tvdbId: 305089, imdbId: 'tt5607616' }, // Re:Zero
  46260: { tvdbId: 79349, imdbId: 'tt0877057' }, // Naruto Shippuden
  46261: { tvdbId: 78857, imdbId: 'tt0409591' }, // Naruto
  37854: { tvdbId: 81797, imdbId: 'tt0388629' }, // One Piece
  13916: { tvdbId: 82066, imdbId: 'tt0876220' }, // Death Note
  114410: { tvdbId: 393433, imdbId: 'tt13616990' }, // Chainsaw Man
  209867: { tvdbId: 426865, imdbId: 'tt22248376' }, // Frieren: Beyond Journey's End
  105248: { tvdbId: 384405, imdbId: 'tt12523344' }, // Cyberpunk: Edgerunners
  // Western / Television Shows
  60625: { tvdbId: 275274, imdbId: 'tt2861424' }, // Rick and Morty
  1399: { tvdbId: 121361, imdbId: 'tt0944947' }, // Game of Thrones
  94605: { tvdbId: 374095, imdbId: 'tt11126994' }, // Arcane
  114472: { tvdbId: 392256, imdbId: 'tt3581920' }, // The Last of Us
  1396: { tvdbId: 81189, imdbId: 'tt0903747' }, // Breaking Bad
  66732: { tvdbId: 305288, imdbId: 'tt4574334' }, // Stranger Things
  82856: { tvdbId: 361753, imdbId: 'tt8111088' }, // The Mandalorian
  108978: { tvdbId: 386228, imdbId: 'tt9288030' }, // Reacher
  93405: { tvdbId: 383275, imdbId: 'tt10919420' }, // Squid Game
  124364: { tvdbId: 398227, imdbId: 'tt9813792' }, // From
  96677: { tvdbId: 394207, imdbId: 'tt2531336' }, // Lupin
  71446: { tvdbId: 328634, imdbId: 'tt6468322' }, // Money Heist (La Casa de Papel)
  70523: { tvdbId: 334824, imdbId: 'tt5753856' }, // Dark
  110356: { tvdbId: 384487, imdbId: 'tt10795658' }, // Alice in Borderland
  // Movies
  693134: { tvdbId: 0, imdbId: 'tt15239678' }, // Dune: Part Two
  438631: { tvdbId: 0, imdbId: 'tt1160419' }, // Dune
  872585: { tvdbId: 0, imdbId: 'tt15398776' }, // Oppenheimer
  157336: { tvdbId: 0, imdbId: 'tt0816692' }, // Interstellar
  550: { tvdbId: 0, imdbId: 'tt0137523' }, // Fight Club
  27205: { tvdbId: 0, imdbId: 'tt1375666' }, // Inception
  155: { tvdbId: 0, imdbId: 'tt0468569' }, // The Dark Knight
  299534: { tvdbId: 0, imdbId: 'tt4154796' } // Avengers: Endgame
};

// Title to TMDB ID fast lookup map for instant resolution
const TITLE_TO_TMDB: Record<string, { tmdbId: number; mediaType: 'movie' | 'tv' }> = {
  'bleach': { tmdbId: 30984, mediaType: 'tv' },
  'bleach thousand year blood war': { tmdbId: 214756, mediaType: 'tv' },
  'bleach tybw': { tmdbId: 214756, mediaType: 'tv' },
  'bleach: thousand-year blood war': { tmdbId: 214756, mediaType: 'tv' },
  'tybw': { tmdbId: 214756, mediaType: 'tv' },
  'black clover': { tmdbId: 73223, mediaType: 'tv' },
  'solo leveling': { tmdbId: 213713, mediaType: 'tv' },
  'sl': { tmdbId: 213713, mediaType: 'tv' },
  'attack on titan': { tmdbId: 1429, mediaType: 'tv' },
  'aot': { tmdbId: 1429, mediaType: 'tv' },
  'snk': { tmdbId: 1429, mediaType: 'tv' },
  'shingeki no kyojin': { tmdbId: 1429, mediaType: 'tv' },
  'jujutsu kaisen': { tmdbId: 95479, mediaType: 'tv' },
  'jjk': { tmdbId: 95479, mediaType: 'tv' },
  'demon slayer': { tmdbId: 85937, mediaType: 'tv' },
  'demon slayer kimetsu no yaiba': { tmdbId: 85937, mediaType: 'tv' },
  'kimetsu no yaiba': { tmdbId: 85937, mediaType: 'tv' },
  'kny': { tmdbId: 85937, mediaType: 'tv' },
  'my hero academia': { tmdbId: 65930, mediaType: 'tv' },
  'mha': { tmdbId: 65930, mediaType: 'tv' },
  'bnha': { tmdbId: 65930, mediaType: 'tv' },
  'boku no hero academia': { tmdbId: 65930, mediaType: 'tv' },
  'naruto': { tmdbId: 46261, mediaType: 'tv' },
  'naruto shippuden': { tmdbId: 46260, mediaType: 'tv' },
  'naruto: shippuden': { tmdbId: 46260, mediaType: 'tv' },
  'dragon ball z': { tmdbId: 12971, mediaType: 'tv' },
  'dbz': { tmdbId: 12971, mediaType: 'tv' },
  'dragon ball super': { tmdbId: 67026, mediaType: 'tv' },
  'dbs': { tmdbId: 67026, mediaType: 'tv' },
  'fullmetal alchemist brotherhood': { tmdbId: 42705, mediaType: 'tv' },
  'fmab': { tmdbId: 42705, mediaType: 'tv' },
  'fullmetal alchemist': { tmdbId: 31911, mediaType: 'tv' },
  'fma': { tmdbId: 31911, mediaType: 'tv' },
  'fate zero': { tmdbId: 43814, mediaType: 'tv' },
  'fate/zero': { tmdbId: 43814, mediaType: 'tv' },
  'fate stay night': { tmdbId: 34391, mediaType: 'tv' },
  'fate stay night unlimited blade works': { tmdbId: 61415, mediaType: 'tv' },
  'ubw': { tmdbId: 61415, mediaType: 'tv' },
  'one piece': { tmdbId: 37854, mediaType: 'tv' },
  'death note': { tmdbId: 13916, mediaType: 'tv' },
  'chainsaw man': { tmdbId: 114410, mediaType: 'tv' },
  'csm': { tmdbId: 114410, mediaType: 'tv' },
  'frieren': { tmdbId: 209867, mediaType: 'tv' },
  'frieren beyond journeys end': { tmdbId: 209867, mediaType: 'tv' },
  'cyberpunk edgerunners': { tmdbId: 105248, mediaType: 'tv' },
  'cyberpunk: edgerunners': { tmdbId: 105248, mediaType: 'tv' },
  'vinland saga': { tmdbId: 89006, mediaType: 'tv' },
  'spy x family': { tmdbId: 120089, mediaType: 'tv' },
  'one punch man': { tmdbId: 63926, mediaType: 'tv' },
  'one-punch man': { tmdbId: 63926, mediaType: 'tv' },
  'opm': { tmdbId: 63926, mediaType: 'tv' },
  'hunter x hunter': { tmdbId: 46298, mediaType: 'tv' },
  'hxh': { tmdbId: 46298, mediaType: 'tv' },
  'rick and morty': { tmdbId: 60625, mediaType: 'tv' },
  'game of thrones': { tmdbId: 1399, mediaType: 'tv' },
  'arcane': { tmdbId: 94605, mediaType: 'tv' },
  'the last of us': { tmdbId: 114472, mediaType: 'tv' },
  'breaking bad': { tmdbId: 1396, mediaType: 'tv' },
  'stranger things': { tmdbId: 66732, mediaType: 'tv' },
  'squid game': { tmdbId: 93405, mediaType: 'tv' },
  'reacher': { tmdbId: 108978, mediaType: 'tv' },
  'lupin': { tmdbId: 96677, mediaType: 'tv' },
  'from': { tmdbId: 124364, mediaType: 'tv' },
  'money heist': { tmdbId: 71446, mediaType: 'tv' },
  'dark': { tmdbId: 70523, mediaType: 'tv' },
  'dune': { tmdbId: 438631, mediaType: 'movie' },
  'dune 2': { tmdbId: 693134, mediaType: 'movie' },
  'dune part two': { tmdbId: 693134, mediaType: 'movie' },
  'dune: part two': { tmdbId: 693134, mediaType: 'movie' },
  'oppenheimer': { tmdbId: 872585, mediaType: 'movie' },
  'interstellar': { tmdbId: 157336, mediaType: 'movie' },
  'inception': { tmdbId: 27205, mediaType: 'movie' },
  'the dark knight': { tmdbId: 155, mediaType: 'movie' },
  'fight club': { tmdbId: 550, mediaType: 'movie' },
  'avengers endgame': { tmdbId: 299534, mediaType: 'movie' }
};

// Reverse map for TVDB -> TMDB
const REVERSE_TVDB_MAP: Record<number, number> = {};
for (const [tmdbIdStr, val] of Object.entries(CANONICAL_ID_MAP)) {
  if (val.tvdbId > 0) {
    REVERSE_TVDB_MAP[val.tvdbId] = parseInt(tmdbIdStr, 10);
  }
}

export const XPERIENCE_ADDON_ID = 'app.xperience.3ad60bbe-80cd-49e5-849b-50d7eb5fba8d';
export const XPERIENCE_MANIFEST_URL =
  'https://xperience-app.com/manifest/3ad60bbe-80cd-49e5-849b-50d7eb5fba8d/eyJhbGciOiJIUzI1NiJ9.eyJwaWQiOiIzYWQ2MGJiZS04MGNkLTQ5ZTUtODQ5Yi01MGQ3ZWI1ZmJhOGQiLCJraWQiOiIyOGQzZWUwMS0wNWQ3LTRjNDItODBiMi0wMmIzOGEwYTNiOGMiLCJzY29wZSI6Im1hbmlmZXN0Iiwic3ViIjoiZWE3ZmEzNmUtZGE4NC00NWMyLWI5YmMtNDVhYmE3ODU3NDgxIiwiaWF0IjowfQ.5xiFtU6wQC29CcKlNjt1yi-_Hi8IxrqbyM51D9RcPVw/manifest.json';
export const XPERIENCE_BASE_URL = XPERIENCE_MANIFEST_URL.replace(/\/manifest\.json.*$/, '');

export const XPERIENCE_ADDON: InstalledAddon = {
  id: XPERIENCE_ADDON_ID,
  manifestUrl: XPERIENCE_MANIFEST_URL,
  isBuiltIn: true,
  enabled: true,
  installedAt: '2026-01-01T00:00:00Z',
  manifest: {
    id: XPERIENCE_ADDON_ID,
    name: 'Xperience',
    version: '0.1.1798786151471',
    description: '"apple eniP": custom movie & series catalogs built with Xperience.',
    logo: 'https://xperience-app.com/icon-512.png',
    types: ['movie', 'series'],
    resources: ['catalog', 'meta', 'subtitles', 'player'],
    idPrefixes: ['tt', 'tmdb:', 'tvdb:', 'tmdbc:', 'tvdbc:', 'kitsu:', 'mal:', 'anilist:', 'anidb:'],
    catalogs: [
      { id: 'discover_all_movies', type: 'movie', name: 'Movies' },
      { id: 'discover_all_series', type: 'series', name: 'Series' },
      { id: 'xperience.search', type: 'movie', name: 'Results' },
      { id: 'xperience.search', type: 'series', name: 'Results' }
    ],
    behaviorHints: {
      configurable: false,
      configurationRequired: false
    }
  }
};

export const BINGECAT_ADDON_ID = 'com.aicat.0b9bd9cb-5f2f-42e6-827d-46f911741fbe.nuvio.p50312';
export const BINGECAT_MANIFEST_URL =
  'https://bingecat.com/stremio/0b9bd9cb-5f2f-42e6-827d-46f911741fbe/50312/nuvio/manifest.json?bcv=1';
export const BINGECAT_BASE_URL = BINGECAT_MANIFEST_URL.replace(/\/manifest\.json.*$/, '');

export const BINGECAT_ADDON: InstalledAddon = {
  id: BINGECAT_ADDON_ID,
  manifestUrl: BINGECAT_MANIFEST_URL,
  isBuiltIn: true,
  enabled: true,
  installedAt: '2026-01-01T00:00:00Z',
  manifest: {
    id: BINGECAT_ADDON_ID,
    name: 'Bingecat AI Assistant - Cinema',
    version: '1.48.0',
    description: 'AI-generated movie and series catalogs personalized for you',
    logo: 'https://bingecat.com/static/logo.png',
    types: ['movie', 'series'],
    resources: ['catalog'],
    idPrefixes: ['tt', 'tmdb:'],
    catalogs: [
      { id: 'aicat_streamservice_18930305', type: 'movie', name: 'Trending Weekly' },
      { id: 'aicat_streamservice_18930306', type: 'series', name: 'Trending Weekly' },
      { id: 'aicat_list_284256', type: 'movie', name: 'AI Recommendations' },
      { id: 'aicat_list_284257', type: 'series', name: 'AI Recommendations' },
      { id: 'aicat_list_284258', type: 'movie', name: 'Because you watched...' },
      { id: 'aicat_list_284260', type: 'movie', name: 'Latest movies for you' },
      { id: 'aicat_list_284261', type: 'series', name: 'Latest series for you' },
      { id: 'aicat_because_watched_home_series_v14877924', type: 'series', name: 'Because you watched The Mentalist' },
      { id: 'aicat_list_for_you_1148520', type: 'movie', name: 'Action Thrillers' },
      { id: 'aicat_list_for_you_1148521', type: 'series', name: 'Great Documentaries' },
      { id: 'aicat_list_for_you_1148522', type: 'movie', name: 'Great Documentaries' },
      { id: 'aicat_list_for_you_1148523', type: 'series', name: 'Mystery Thrillers' },
      { id: 'aicat_list_for_you_1148524', type: 'movie', name: 'Remarkable Lives' },
      { id: 'aicat_list_for_you_1148525', type: 'series', name: 'Remarkable Lives' },
      { id: 'aicat_list_for_you_1148526', type: 'series', name: 'Romantic Comedies to Fall in Love With' },
      { id: 'aicat_list_for_you_1148527', type: 'movie', name: 'Science Fiction Beyond Imagination' }
    ],
    behaviorHints: {
      configurable: true,
      configurationRequired: false
    }
  }
};

export const HDHUB_ADDON_ID = 'com.stremio.HdHub';
export const HDHUB_MANIFEST_URL = '';

export const HDHUB_ADDON: InstalledAddon = {
  id: HDHUB_ADDON_ID,
  manifestUrl: HDHUB_MANIFEST_URL,
  isBuiltIn: true,
  enabled: false,
  installedAt: '2026-01-01T00:00:00Z',
  isDynamicUrl: true,
  urlMode: 'dynamic',
  dynamicUrlTtlDays: HDHUB_DYNAMIC_URL_TTL_DAYS,
  portalUrl: HDHUB_PORTAL_URL,
  requiresCaptcha: true,
  needsConfiguration: true,
  manifest: {
    id: HDHUB_ADDON_ID,
    name: 'HdHub',
    version: '1.0.7',
    description:
      'Watch movies and series from HdHub. Free users solve a captcha for a 7-day link, or sign in with Discord on HdHub for a permanent link.',
    logo: 'https://hdhub.thevolecitor.qzz.io/logo.png',
    background: 'https://hdhub.thevolecitor.qzz.io/logo.png',
    types: ['movie', 'series', 'HdHub'],
    resources: ['stream', 'catalog'],
    idPrefixes: ['tt', 'tmdb:', 'kitsu:'],
    catalogs: [],
    behaviorHints: {
      configurable: true,
      configurationRequired: true
    }
  }
};

export const PENGUPLAY_ADDON_ID = 'com.penguplay';
export const PENGUPLAY_MANIFEST_URL =
  'https://pengu.uk/%7B%22auth_token%22%3A%224JzwXinIDDCdQzvVM_N0vgm45uRVXoSu3SK8OtVQW04%22%7D/manifest.json';

export const PENGUPLAY_ADDON: InstalledAddon = {
  id: PENGUPLAY_ADDON_ID,
  manifestUrl: PENGUPLAY_MANIFEST_URL,
  isBuiltIn: true,
  enabled: true,
  installedAt: '2026-01-01T00:00:00Z',
  manifest: {
    id: PENGUPLAY_ADDON_ID,
    name: 'PenguPlay',
    version: '1.5.0',
    description: 'Stream movies and series in Stremio with configurable provider and quality filters.',
    logo: 'https://pengu.uk/penguplay-icon.png',
    types: ['movie', 'series', 'tv'],
    resources: ['stream', 'subtitles'],
    idPrefixes: ['tt', 'tmdb:', 'kitsu:'],
    catalogs: [],
    behaviorHints: {
      configurable: true
    }
  }
};

export const BTTTR_ADDON_ID = 'community.betterposters';
export const BTTTR_MANIFEST_URL =
  'https://btttr.cc/TYxBDoMwDAT_4nP6gXyg96q3qgcL3BQpxNR2VFWIv1cJBLiNZ9c7Q4eGkYOCf0BEI7XLCK6hggPjHn9VrnQ4BAcdj0MKNd5QDywFE0p9q-xHKU085YhSg8br-ARPByMZgp-XEqqRgJ9r5AGzcfkRDkKq4E0ybeN3DLv4ZIyD_c5K3_y9UhI6ixvakEIzGKiJF0alZfkD/manifest.json';

export const BTTTR_ADDON: InstalledAddon = {
  id: BTTTR_ADDON_ID,
  manifestUrl: BTTTR_MANIFEST_URL,
  isBuiltIn: true,
  enabled: true,
  installedAt: '2026-01-01T00:00:00Z',
  manifest: {
    id: BTTTR_ADDON_ID,
    name: 'BetterPosters',
    version: '1.0.0',
    description: 'Beautiful posters with smart tags for Stremio',
    logo: 'https://btttr.cc/logo.png',
    background: 'https://btttr.cc/logo.png',
    types: ['movie', 'series'],
    resources: ['catalog', 'meta'],
    idPrefixes: ['tt', 'tmdb:'],
    catalogs: [
      { type: 'movie', id: 'tmdb-latest', name: 'Latest Movies' },
      { type: 'series', id: 'tmdb-latest-shows', name: 'Latest Series' },
      { type: 'movie', id: 'tmdb-today', name: 'Top 25 Movies' },
      { type: 'series', id: 'tmdb-today-shows', name: 'Top 25 Series' },
      { type: 'series', id: 'tmdb-today-anime', name: 'Top 25 Anime' },
      { type: 'movie', id: 'tmdb-coming', name: 'Coming Soon Movies' },
      { type: 'series', id: 'tmdb-coming-shows', name: 'Coming Soon Series' },
      { type: 'series', id: 'tmdb-coming-anime', name: 'Coming Soon Anime' },
      { type: 'movie', id: 'trakt-trending', name: 'Trending Movies' },
      { type: 'series', id: 'trakt-trending', name: 'Trending Series' },
      { type: 'movie', id: 'trakt-popular', name: 'Popular Movies' },
      { type: 'series', id: 'trakt-popular', name: 'Popular Series' },
      { type: 'movie', id: 'tmdb-top', name: 'Top Rated' }
    ],
    behaviorHints: {
      configurable: true,
      configurationRequired: false
    }
  }
};

export const TORRENTIO_ADDON_ID = 'com.stremio.torrentio.addon';
export const TORRENTIO_MANIFEST_URL = 'https://torrentio.strem.fun/manifest.json';

export const TORRENTIO_ADDON: InstalledAddon = {
  id: TORRENTIO_ADDON_ID,
  manifestUrl: TORRENTIO_MANIFEST_URL,
  isBuiltIn: true,
  enabled: true,
  installedAt: '2026-01-01T00:00:00Z',
  manifest: {
    id: TORRENTIO_ADDON_ID,
    name: 'Torrentio',
    version: '0.0.15',
    description: 'Provides torrent streams from scraped torrent providers (YTS, EZTV, 1337x, TorrentGalaxy, NyaaSi, and more).',
    logo: 'https://torrentio.strem.fun/images/logo_v1.png',
    types: ['movie', 'series', 'anime'],
    resources: ['stream'],
    idPrefixes: ['tt', 'kitsu'],
    catalogs: [],
    behaviorHints: {
      configurable: true
    }
  }
};

// Legacy built-in addon IDs removed in favor of Xperience + explicitly added addons
const REMOVED_LEGACY_ADDON_IDS = new Set<string>([
  'app.xperience.68052c2e-17e1-4f28-a702-702c024e22cb',
  'com.aicat.0b9bd9cb-5f2f-42e6-827d-46f911741fbe.nuvio',
  'com.stremio.btttr',
  'org.pictorium.b_NGV1fk.catalogs',
  'community.cinemeta',
  'community.vidlink',
  'community.vidsrc',
  'community.autoembed',
  'pw.ers.netflix-catalog',
  'community.cyberflix',
  'community.torrentio',
  'community.anime-kitsu',
  'community.animekitsu',
  'community.opensubtitles',
  'community.watchhub',
  'community.hdhub',
  'community.aiostreams'
]);

export const YASTREAM_ADDON_ID = 'community.yastream';
export const YASTREAM_MANIFEST_URL =
  'https://yastream.tamthai.de/eyJjYXRhbG9ncyI6WyJvbmV0b3VjaHR2LnNlcmllcy5Lb3JlYW4iLCJraXNza2guc2VyaWVzLlNlYXJjaCIsImtpc3NraC5tb3ZpZS5TZWFyY2giLCJvbmV0b3VjaHR2LnNlcmllcy5TZWFyY2giLCJpZHJhbWEuc2VyaWVzLmlEcmFtYSIsImlkcmFtYS5zZXJpZXMuU2VhcmNoIl0sImNhdGFsb2ciOlsia2lzc2toIiwib25ldG91Y2h0diJdLCJzdHJlYW0iOlsia2lzc2toIiwib25ldG91Y2h0diIsIm1rdmRyYW1hIl0sIm5zZnciOmZhbHNlLCJpbmZvIjpmYWxzZSwicG9zdGVyIjoicnBkYiIsIm1mcFVybCI6IiIsInRiS2V5IjoiIiwibWZwUGFzcyI6IiJ9/manifest.json';

export const YASTREAM_ADDON: InstalledAddon = {
  id: YASTREAM_ADDON_ID,
  manifestUrl: YASTREAM_MANIFEST_URL,
  isBuiltIn: true,
  enabled: true,
  installedAt: '2026-01-01T00:00:00Z',
  manifest: {
    id: YASTREAM_ADDON_ID,
    name: 'yastream',
    version: '0.11.5',
    description:
      'Yet Another Stream. Stream asian dramas, series and movies directly with KissKH, OneTouchTV, and MKVDrama providers.',
    logo: 'https://yastream.tamthai.de/img/yas.png',
    types: ['movie', 'series'],
    resources: ['catalog', 'meta', 'stream', 'subtitles'],
    idPrefixes: ['tt', 'tmdb', 'tvdb', 'idrama', 'kisskh', 'onetouchtv'],
    catalogs: [
      { id: 'kisskh.series.Search', type: 'series', name: '[yastream] kisskh Search' },
      { id: 'kisskh.movie.Search', type: 'movie', name: '[yastream] kisskh Search' },
      { id: 'onetouchtv.series.Korean', type: 'series', name: '[yastream] onetouchtv Korean' },
      { id: 'onetouchtv.series.Search', type: 'series', name: '[yastream] onetouchtv Search' }
    ],
    behaviorHints: {
      adult: false,
      p2p: false,
      configurable: true,
      configurationRequired: false
    }
  }
};

export const KDRAMA_BINGE_ADDON_ID = 'community.kdramabinge';
export const KDRAMA_BINGE_MANIFEST_URL =
  'https://kdrama-binge.vercel.app/eyJjYXRhbG9ncyI6WyJLLURyYW1hcyIsInRvcF9rZHJhbWFzXzIwMjUiLCJ0b3Bfa2RyYW1hc19hbGx0aW1lIiwiSi1EcmFtYXMiXSwiZW1haWwiOiIifQ==/manifest.json';

export const KDRAMA_BINGE_ADDON: InstalledAddon = {
  id: KDRAMA_BINGE_ADDON_ID,
  manifestUrl: KDRAMA_BINGE_MANIFEST_URL,
  isBuiltIn: true,
  enabled: true,
  installedAt: '2026-01-01T00:00:00Z',
  manifest: {
    id: KDRAMA_BINGE_ADDON_ID,
    name: 'KDrama Binge',
    version: '1.0.0',
    description: 'Korean and Asian dramas catalog and metadata from KDrama Binge.',
    logo: 'https://kdrama-binge.vercel.app/logo.png',
    types: ['series', 'movie'],
    resources: ['catalog', 'meta', 'stream'],
    idPrefixes: ['tt', 'tmdb:', 'kitsu:'],
    catalogs: [
      { type: 'series', id: 'K-Dramas', name: 'K-Dramas' },
      { type: 'series', id: 'top_kdramas_2025', name: 'Top K-Dramas 2025' },
      { type: 'series', id: 'top_kdramas_alltime', name: 'Top K-Dramas All-Time' },
      { type: 'series', id: 'J-Dramas', name: 'J-Dramas' }
    ],
    behaviorHints: {
      configurable: true
    }
  }
};

export const KDRAMA_FORGE_ADDON_ID = 'community.asian-tv';
export const KDRAMA_FORGE_MANIFEST_URL = 'https://k-drama-kq1pjckm.on-forge.com/manifest.json';

export const KDRAMA_FORGE_ADDON: InstalledAddon = {
  id: KDRAMA_FORGE_ADDON_ID,
  manifestUrl: KDRAMA_FORGE_MANIFEST_URL,
  isBuiltIn: true,
  enabled: true,
  installedAt: '2026-01-01T00:00:00Z',
  manifest: {
    id: KDRAMA_FORGE_ADDON_ID,
    name: 'Asian-TV',
    version: '1.0.1',
    description: 'Discover Asian TV shows and movies. Catalog-only addon - use with your streaming addons (Torrentio, etc.)',
    logo: 'https://k-drama-kq1pjckm.on-forge.com/logo.png',
    background: 'https://k-drama-kq1pjckm.on-forge.com/background.png',
    types: ['movie', 'series', 'anime'],
    resources: ['catalog', 'meta'],
    idPrefixes: ['tt', 'tmdb', 'jw', 'db'],
    catalogs: [
      { type: 'series', id: 'asian-tv-kr-srs', name: 'Korea (Series)' },
      { type: 'movie', id: 'asian-tv-kr-movies', name: 'Korea (Movies)' },
      { type: 'series', id: 'asian-tv-jp-series', name: 'Japan (Series)' },
      { type: 'movie', id: 'asian-tv-jp-movies', name: 'Japan (Movies)' },
      { type: 'series', id: 'asian-tv-cn-series', name: 'China (Series)' },
      { type: 'movie', id: 'asian-tv-cn-movies', name: 'China (Movies)' },
      { type: 'anime', id: 'asian-tv-jp-anime', name: 'Anime' }
    ],
    behaviorHints: {
      adult: false,
      p2p: false,
      configurable: false,
      configurationRequired: false
    }
  }
};

export const DEL_KDRAMA_ADDON_ID = 'community.del-kdrama';
export const DEL_KDRAMA_MANIFEST_URL = 'https://6172e63fd702-del-kdrama-series-movies.baby-beamup.club/manifest.json';

export const DEL_KDRAMA_ADDON: InstalledAddon = {
  id: DEL_KDRAMA_ADDON_ID,
  manifestUrl: DEL_KDRAMA_MANIFEST_URL,
  isBuiltIn: true,
  enabled: true,
  installedAt: '2026-01-01T00:00:00Z',
  manifest: {
    id: DEL_KDRAMA_ADDON_ID,
    name: 'DEL KDrama Series & Movies',
    version: '1.0.0',
    description: 'Korean dramas series and movies catalog from DEL Beamup.',
    logo: 'https://6172e63fd702-del-kdrama-series-movies.baby-beamup.club/logo.png',
    types: ['series', 'movie'],
    resources: ['catalog', 'meta', 'stream'],
    idPrefixes: ['tt', 'tmdb:'],
    catalogs: [
      { type: 'series', id: 'del-kdrama-series', name: 'DEL KDrama Series' },
      { type: 'movie', id: 'del-kdrama-movies', name: 'DEL KDrama Movies' }
    ],
    behaviorHints: {
      configurable: true
    }
  }
};

export const YUKISTREAMS_ADDON_ID = 'community.yukistreams';
export const YUKISTREAMS_MANIFEST_URL = 'https://stremio.yukistreams.xyz/p.J94S4EbMjBBv5Fdv/manifest.json';

export const YUKISTREAMS_ADDON: InstalledAddon = {
  id: YUKISTREAMS_ADDON_ID,
  manifestUrl: YUKISTREAMS_MANIFEST_URL,
  isBuiltIn: true,
  enabled: true,
  installedAt: '2026-01-01T00:00:00Z',
  manifest: {
    id: YUKISTREAMS_ADDON_ID,
    name: 'Yukistreams',
    version: '3.0.0',
    description: 'Asian streaming gateway for Stremio — anime and Asian drama (Korean / Japanese / Chinese / Hong Kong primary, with Thai / Filipino sources alongside), plus direct DASH/HLS streams.',
    logo: 'https://stremio.yukistreams.xyz/assets/yukistreams-thumbnail.png',
    types: ['series', 'movie', 'anime'],
    resources: ['catalog', 'meta', 'stream', 'subtitles'],
    idPrefixes: ['tt', 'tmdb:', 'tvdb:', 'anilist:', 'kitsu:', 'mal:', 'nyaa:', 'mkvdrama-', 'kisskh-', 'onetouchtv-', 'viu:', 'iqiyi:', 'wetv:'],
    catalogs: [
      { type: 'anime', id: 'ys-v3-anime-trending', name: 'YS Anime Trending' },
      { type: 'anime', id: 'ys-v3-anime-airing', name: 'YS Anime Airing' },
      { type: 'anime', id: 'ys-v3-anime-seasonal', name: 'YS Anime Season' },
      { type: 'anime', id: 'ys-v3-anime-top', name: 'YS Anime Top' },
      { type: 'series', id: 'ys-v2-aio-korean', name: 'YS Korean Drama' },
      { type: 'movie', id: 'ys-v2-aio-korean-movies', name: 'YS Korean Movies' },
      { type: 'series', id: 'ys-v2-onetouchtv-korean', name: 'YS OTT Korean Drama' },
      { type: 'series', id: 'ys-v2-kisskh-korean', name: 'YS KKH Korean Drama' },
      { type: 'series', id: 'ys-v2-aio-japanese', name: 'YS Japanese Drama' },
      { type: 'movie', id: 'ys-v2-aio-japanese-movies', name: 'YS Japanese Movies' },
      { type: 'series', id: 'ys-v2-kisskh-japanese', name: 'YS KKH Japanese Drama' },
      { type: 'series', id: 'ys-v2-aio-chinese', name: 'YS Chinese Drama' },
      { type: 'series', id: 'ys-v2-onetouchtv-chinese', name: 'YS OTT Chinese Drama' },
      { type: 'series', id: 'ys-v2-kisskh-chinese', name: 'YS KKH Chinese Drama' },
      { type: 'series', id: 'ys-v2-aio-asian-new', name: 'YS New Asian Shows' },
      { type: 'series', id: 'ys-v2-aio-asian-updated', name: 'YS Recently Updated Asian Shows' },
      { type: 'series', id: 'ys-v2-mkvdrama-thai', name: 'YS MKV Thai Drama' },
      { type: 'series', id: 'ys-v2-aio-hongkong', name: 'YS Hong Kong Drama' },
      { type: 'movie', id: 'ys-v2-aio-asian-movies', name: 'YS Asian Movies' }
    ],
    behaviorHints: {
      configurable: true
    }
  }
};

export const NUVIO_CATALOG_ADDON_ID = 'community.nuvio-catalog';
export const NUVIO_CATALOG_MANIFEST_URL = 'https://catalog.nuvio.tv/manifest.json';

export const NUVIO_CATALOG_ADDON: InstalledAddon = {
  id: NUVIO_CATALOG_ADDON_ID,
  manifestUrl: NUVIO_CATALOG_MANIFEST_URL,
  isBuiltIn: true,
  enabled: true,
  installedAt: '2026-01-01T00:00:00Z',
  manifest: {
    id: NUVIO_CATALOG_ADDON_ID,
    name: 'Nuvio Catalog Addon',
    version: '1.2.0',
    description: 'Catalog addon for Nuvio powered by TMDB.',
    logo: 'https://catalog.nuvio.tv/logo.png',
    types: ['movie', 'series'],
    resources: ['catalog', { name: 'meta', types: ['movie', 'series'], idPrefixes: ['tt', 'tmdb:'] }],
    idPrefixes: ['tt', 'tmdb:'],
    catalogs: [
      { type: 'movie', id: 'trending-movies', name: 'Nuvio Trending Movies' },
      { type: 'series', id: 'trending-series', name: 'Nuvio Trending Series' },
      { type: 'movie', id: 'popular-movies', name: 'Nuvio Popular Movies' },
      { type: 'series', id: 'popular-series', name: 'Nuvio Popular Series' },
      { type: 'series', id: 'airing-today-series', name: 'Nuvio Airing Today' },
      { type: 'movie', id: 'critically-acclaimed-movies', name: 'Nuvio Critically Acclaimed Movies' },
      { type: 'series', id: 'critically-acclaimed-series', name: 'Nuvio Critically Acclaimed Series' },
      { type: 'movie', id: 'new-and-upcoming-movies', name: 'Nuvio New & Upcoming Movies' },
      { type: 'series', id: 'new-and-returning-series', name: 'Nuvio New & Returning Series' },
      { type: 'movie', id: 'netflix-movies', name: 'Nuvio Netflix Movies' },
      { type: 'series', id: 'netflix-series', name: 'Nuvio Netflix Series' },
      { type: 'movie', id: 'disney-plus-movies', name: 'Nuvio Disney+ Movies' },
      { type: 'series', id: 'disney-plus-series', name: 'Nuvio Disney+ Series' },
      { type: 'movie', id: 'prime-video-movies', name: 'Nuvio Prime Video Movies' },
      { type: 'series', id: 'prime-video-series', name: 'Nuvio Prime Video Series' }
    ],
    behaviorHints: {
      configurable: true,
      adult: false
    }
  }
};

export const ANIMESUB_ADDON_ID = 'org.soluserv.animesub';
export const ANIMESUB_MANIFEST_URL = 'https://animesub.duckdns.org/u_UNz6Nntc9T_G-ik_rcy3jA/manifest.json';

export const ANIMESUB_ADDON: InstalledAddon = {
  id: ANIMESUB_ADDON_ID,
  manifestUrl: ANIMESUB_MANIFEST_URL,
  isBuiltIn: true,
  enabled: true,
  installedAt: '2026-01-01T00:00:00Z',
  manifest: {
    id: ANIMESUB_ADDON_ID,
    name: 'AnimeSub+',
    version: '1.17.163',
    description:
      'AnimeSub+: configurable anime stream/subtitle addon for Stremio and Nuvio with torrents, multi-debrid and USENET/Easynews. Searches Nyaa, AnimeTosho, Tokyo Toshokan, Erai-raws, SeaDex, NekoBT, AnimeGarden, Knaben, Comet and StremThru Torz.',
    logo: 'https://animesub.duckdns.org/assets/logo.png',
    types: ['anime', 'movie', 'series'],
    resources: [{ name: 'stream', types: ['anime', 'movie', 'series'], idPrefixes: ['anilist:', 'kitsu:', 'mal:', 'tt'] }],
    idPrefixes: ['anilist:', 'kitsu:', 'mal:', 'tt'],
    catalogs: [],
    behaviorHints: {
      configurable: true,
      configurationRequired: false,
      p2p: true
    }
  }
};

export { ASIAN_DRAMA_ADDON_ID, ASIAN_DRAMA_MANIFEST_URL };

export const ASIAN_DRAMA_ADDON: InstalledAddon = {
  id: ASIAN_DRAMA_ADDON_ID,
  manifestUrl: ASIAN_DRAMA_MANIFEST_URL,
  isBuiltIn: true,
  enabled: true,
  installedAt: '2026-01-01T00:00:00Z',
  manifest: {
    id: ASIAN_DRAMA_ADDON_ID,
    name: 'Asian Drama & Movies',
    version: '1.13.4',
    description:
      'Country-separated Asian Drama & Movies catalog (South Korea, China, Japan, Thailand, Taiwan, Hong Kong, Philippines) powered by MyDramaList & TMDB.',
    logo: 'https://nuvio.putrinaqibah.com/drama/logo.jpg',
    types: ['series', 'movie'],
    resources: ['catalog'],
    idPrefixes: ['tt', 'tmdb:'],
    catalogs: buildAsianDramaManifestCatalogs(),
    behaviorHints: {
      configurable: true,
      configurationRequired: false
    }
  }
};

export const STREAILER_ADDON: InstalledAddon = {
  id: STREAILER_ADDON_ID,
  manifestUrl: STREAILER_MANIFEST_URL,
  enabled: true,
  installedAt: '2026-01-01T00:00:00.000Z',
  manifest: {
    id: STREAILER_ADDON_ID,
    name: 'Streailer | ElfHosted',
    version: '1.5.0',
    description:
      'Trailers and TV season recaps powered by Streailer (en-US, internal player, recaps enabled). Replaces reliance on TMDB trailers.',
    logo: 'https://i.imgur.com/F7dxBVt.png',
    background: 'https://i.imgur.com/rEN6X72.jpeg',
    types: ['movie', 'series'],
    resources: ['stream'],
    idPrefixes: ['tt', 'tmdb:', 'kitsu:'],
    catalogs: [],
    behaviorHints: {
      configurable: true,
      configurationRequired: false
    }
  }
};

// Default addon configuration
const DEFAULT_COMMUNITY_ADDONS: InstalledAddon[] = [
  XPERIENCE_ADDON,
  STREAILER_ADDON,
  ASIAN_DRAMA_ADDON,
  BINGECAT_ADDON,
  HDHUB_ADDON,
  PENGUPLAY_ADDON,
  TORRENTIO_ADDON,
  ANIMESUB_ADDON,
  BTTTR_ADDON,
  YASTREAM_ADDON,
  KDRAMA_BINGE_ADDON,
  KDRAMA_FORGE_ADDON,
  DEL_KDRAMA_ADDON,
  YUKISTREAMS_ADDON,
  NUVIO_CATALOG_ADDON
];

// Verified addon registry
export const VERIFIED_ADDONS_REGISTRY: Record<string, AddonManifest & { defaultUrl: string }> = {
  xperience: {
    ...XPERIENCE_ADDON.manifest,
    defaultUrl: XPERIENCE_MANIFEST_URL
  },
  bingecat: {
    ...BINGECAT_ADDON.manifest,
    defaultUrl: BINGECAT_MANIFEST_URL
  },
  hdhub: {
    ...HDHUB_ADDON.manifest,
    defaultUrl: HDHUB_MANIFEST_URL
  },
  penguplay: {
    ...PENGUPLAY_ADDON.manifest,
    defaultUrl: PENGUPLAY_MANIFEST_URL
  },
  torrentio: {
    ...TORRENTIO_ADDON.manifest,
    defaultUrl: TORRENTIO_MANIFEST_URL
  },
  betterposters: {
    ...BTTTR_ADDON.manifest,
    defaultUrl: BTTTR_MANIFEST_URL
  },
  btttr: {
    ...BTTTR_ADDON.manifest,
    defaultUrl: BTTTR_MANIFEST_URL
  },
  kdramabinge: {
    ...KDRAMA_BINGE_ADDON.manifest,
    defaultUrl: KDRAMA_BINGE_MANIFEST_URL
  },
  kdramaforge: {
    ...KDRAMA_FORGE_ADDON.manifest,
    defaultUrl: KDRAMA_FORGE_MANIFEST_URL
  },
  yukistreams: {
    ...YUKISTREAMS_ADDON.manifest,
    defaultUrl: YUKISTREAMS_MANIFEST_URL
  },
  delkdrama: {
    ...DEL_KDRAMA_ADDON.manifest,
    defaultUrl: DEL_KDRAMA_MANIFEST_URL
  },
  yastream: {
    ...YASTREAM_ADDON.manifest,
    defaultUrl: YASTREAM_MANIFEST_URL
  },
  nuviocatalog: {
    ...NUVIO_CATALOG_ADDON.manifest,
    defaultUrl: NUVIO_CATALOG_MANIFEST_URL
  },
  animesub: {
    ...ANIMESUB_ADDON.manifest,
    defaultUrl: ANIMESUB_MANIFEST_URL
  },
  asiandrama: {
    ...ASIAN_DRAMA_ADDON.manifest,
    defaultUrl: ASIAN_DRAMA_MANIFEST_URL
  },
  streailer: {
    ...STREAILER_ADDON.manifest,
    defaultUrl: STREAILER_MANIFEST_URL
  }
};

function sanitizeAddonUrl(raw: string): string {
  let url = (raw || '').trim();
  // Strip enclosing quotes or brackets
  url = url.replace(/^["'<]+|["'>]+$/g, '').trim();

  // Normalize stremio:// or stremio:https:// or extra slashes
  url = url.replace(/^stremio:\/\/+/i, 'https://');
  url = url.replace(/^stremio:https?:\/\/+/i, 'https://');
  url = url.replace(/^stremio:/i, 'https://');
  url = url.replace(/^https?:\/\/+/i, 'https://');

  if (!/^https?:\/\//i.test(url)) {
    url = `https://${url}`;
  }

  // If user pasted configure URL, point to manifest.json
  url = url.replace(/\/configure\/?$/i, '/manifest.json');

  // Convert github.com blob links to raw.githubusercontent.com
  if (url.includes('github.com/') && !url.includes('raw.githubusercontent.com')) {
    url = url
      .replace('github.com/', 'raw.githubusercontent.com/')
      .replace(/\/blob\/[^/]+/, '/main');
  }

  // Ensure it ends with /manifest.json if it is just a domain or path without .json or query
  if (!url.endsWith('.json') && !url.includes('.json?') && !url.includes('?')) {
    url = url.replace(/\/+$/, '') + '/manifest.json';
  }

  // Safe URI encoding for brackets / braces in path
  try {
    new URL(url);
    return url;
  } catch {
    try {
      return encodeURI(url);
    } catch {
      return url;
    }
  }
}

class AddonService {
  private installedAddons: InstalledAddon[] = [];
  private initialized = false;
  private streamResolveCache = new TwoTierSwrCache<AddonStreamItem[]>({
    name: 'stream_resolve_cache',
    freshTtlMs: 30 * 1000,
    staleTtlMs: 10 * 60 * 1000,
    maxRamEntries: 250,
    maxDiskEntries: 500,
    debounceWriteMs: 2_000,
    isExpired: (items) => !Array.isArray(items) || items.length === 0 || areServerStreamItemsExpired(items)
  });
  private inFlightResolveMap = new Map<string, Promise<AddonStreamItem[]>>();
  private catalogCache = new Map<string, { items: any[]; expiry: number }>();
  private animeIdCache = new Map<string, { malId?: number; kitsuId?: number; anilistId?: number; expiry: number }>();

  getResolverStats() {
    return {
      cache: this.streamResolveCache.getStats(),
      mirrors: mirrorHealthTracker.getSnapshot(20),
      ramRangeCache: memoryRangeCache.getStats()
    };
  }

  private async resolveAnimeExternalIds(
    tmdbId: number | undefined,
    imdbId: string | undefined,
    mediaType: string,
    season: number
  ): Promise<{ malId?: number; kitsuId?: number; anilistId?: number }> {
    const key = `${mediaType}:${tmdbId || ''}:${imdbId || ''}:s${season}`;
    const cached = this.animeIdCache.get(key);
    if (cached && cached.expiry > Date.now()) {
      return { malId: cached.malId, kitsuId: cached.kitsuId, anilistId: cached.anilistId };
    }

    const endpoints: string[] = [];
    if (tmdbId) endpoints.push(`https://arm.haglund.dev/api/v2/themoviedb?id=${encodeURIComponent(String(tmdbId))}`);
    if (imdbId) endpoints.push(`https://arm.haglund.dev/api/v2/imdb?id=${encodeURIComponent(imdbId)}`);

    for (const url of endpoints) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1400);
      try {
        const res = await fetch(url, {
          signal: controller.signal,
          headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' }
        });
        if (!res.ok) continue;
        const rows = await res.json();
        if (!Array.isArray(rows) || rows.length === 0) continue;

        const wantMedia = mediaType === 'movie' ? 'MOVIE' : 'TV';
        const picked =
          (mediaType === 'tv'
            ? rows.find((r: any) => Number(r?.['themoviedb-season']) === season)
            : undefined) ||
          rows.find((r: any) => String(r?.media || '').toUpperCase() === wantMedia) ||
          rows[0];

        if (picked && (picked.myanimelist || picked.kitsu || picked.anilist)) {
          const result = {
            malId: typeof picked.myanimelist === 'number' ? picked.myanimelist : undefined,
            kitsuId: typeof picked.kitsu === 'number' ? picked.kitsu : undefined,
            anilistId: typeof picked.anilist === 'number' ? picked.anilist : undefined
          };
          this.animeIdCache.set(key, { ...result, expiry: Date.now() + 24 * 60 * 60 * 1000 });
          return result;
        }
      } catch {
        // non-fatal
      } finally {
        clearTimeout(timer);
      }
    }

    this.animeIdCache.set(key, { expiry: Date.now() + 6 * 60 * 60 * 1000 });
    return {};
  }

  private ensureInitialized() {
    if (this.initialized) return;
    this.initialized = true;
    try {
      const persisted = db.getInstalledAddons();
      if (persisted && persisted.length > 0) {
        const cleanList = persisted
          .filter(a => !REMOVED_LEGACY_ADDON_IDS.has(a.id) && !a.isBuiltIn)
          .map(a => this.normalizeAddon(a));

        const ensureBuiltIn = (target: InstalledAddon, prepend = false) => {
          const isDynamicTarget = isDynamicUrlAddon(target);
          const idx = cleanList.findIndex(
            a => a.id === target.id || (target.manifestUrl && a.manifestUrl === target.manifestUrl)
          );
          const persistedOld = persisted.find(
            a => a.id === target.id || (target.manifestUrl && a.manifestUrl === target.manifestUrl)
          );
          const existing = idx >= 0 ? cleanList[idx] : persistedOld;

          // Never overwrite a user-supplied dynamic URL (e.g. HdHub 7-day captcha link) on restart
          if (isDynamicTarget && existing && typeof existing.manifestUrl === 'string' && existing.manifestUrl.startsWith('http')) {
            const normalized = this.normalizeAddon({
              ...target,
              ...existing,
              manifest: {
                ...target.manifest,
                ...(existing.manifest || {})
              },
              isBuiltIn: true,
              isDynamicUrl: true,
              dynamicUrlTtlDays: existing.dynamicUrlTtlDays || target.dynamicUrlTtlDays || HDHUB_DYNAMIC_URL_TTL_DAYS,
              portalUrl: existing.portalUrl || target.portalUrl || getDynamicAddonPortalUrl(existing),
              requiresCaptcha: existing.requiresCaptcha ?? target.requiresCaptcha ?? true,
              needsConfiguration: false,
              enabled: existing.enabled !== false
            });
            if (idx >= 0) {
              cleanList[idx] = normalized;
            } else if (prepend) {
              cleanList.unshift(normalized);
            } else {
              cleanList.push(normalized);
            }
            return;
          }

          const enabled = isDynamicTarget
            ? false
            : idx >= 0
            ? cleanList[idx].enabled
            : persistedOld
            ? persistedOld.enabled
            : target.enabled !== false;
          const normalized = this.normalizeAddon({ ...target, enabled });
          if (idx >= 0) {
            cleanList[idx] = normalized;
          } else if (prepend) {
            cleanList.unshift(normalized);
          } else {
            cleanList.push(normalized);
          }
        };

        ensureBuiltIn(XPERIENCE_ADDON, true);
        ensureBuiltIn(STREAILER_ADDON, false);
        ensureBuiltIn(ASIAN_DRAMA_ADDON, false);
        ensureBuiltIn(BINGECAT_ADDON, false);
        ensureBuiltIn(HDHUB_ADDON, false);
        ensureBuiltIn(PENGUPLAY_ADDON, false);
        ensureBuiltIn(TORRENTIO_ADDON, false);
        ensureBuiltIn(BTTTR_ADDON, false);
        ensureBuiltIn(YASTREAM_ADDON, false);
        ensureBuiltIn(KDRAMA_BINGE_ADDON, false);
        ensureBuiltIn(KDRAMA_FORGE_ADDON, false);
        ensureBuiltIn(DEL_KDRAMA_ADDON, false);
        ensureBuiltIn(YUKISTREAMS_ADDON, false);
        ensureBuiltIn(ANIMESUB_ADDON, false);

        this.installedAddons = cleanList;
      } else {
        this.installedAddons = DEFAULT_COMMUNITY_ADDONS.map(a => this.normalizeAddon(a));
      }
      db.saveInstalledAddons(this.installedAddons);
      this.refreshLiveManifests().catch(() => {});
    } catch {
      this.installedAddons = DEFAULT_COMMUNITY_ADDONS.map(a => this.normalizeAddon(a));
    }
  }

  private async refreshLiveManifests() {
    for (const addon of this.installedAddons) {
      if (addon.manifestUrl && addon.manifestUrl.startsWith('http')) {
        const dynamicStatus = getDynamicAddonExpiryStatus(addon);
        if (dynamicStatus.isDynamic && dynamicStatus.needsRenewal) continue;
        try {
          const res = await fetch(addon.manifestUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' }
          });
          if (res.ok) {
            const data = await res.json();
            const liveManifest = data.manifest || data;
            if (liveManifest && liveManifest.id && liveManifest.catalogs) {
              addon.manifest = { ...addon.manifest, ...liveManifest };
            }
          } else if (dynamicStatus.isDynamic && isAddonStreamUrlExpiredError(res.status)) {
            addon.lastStatus = 'expired';
            addon.lastStatusMessage = 'Dynamic URL expired or captcha required. Please renew it from Addons.';
          }
        } catch {}
      }
    }
    db.saveInstalledAddons(this.installedAddons);
  }

  constructor() {
    this.ensureInitialized();
  }

  normalizeAddon(addon: any): InstalledAddon {
    const rawManifest = addon.manifest || {};
    const rawResources = Array.isArray(rawManifest.resources) ? rawManifest.resources : [];
    
    const safeResources: string[] = [];
    const resourceDetails: any[] = [];

    for (const r of rawResources) {
      if (typeof r === 'string') {
        safeResources.push(r);
      } else if (r && typeof r === 'object' && typeof r.name === 'string') {
        safeResources.push(r.name);
        resourceDetails.push(r);
      }
    }
    if (safeResources.length === 0) {
      safeResources.push('stream');
    }

    const safeTypes = Array.isArray(rawManifest.types) ? rawManifest.types : ['movie', 'series'];
    const id = addon.id || rawManifest.id || `community.${Date.now()}`;
    const manifestUrl =
      typeof addon.manifestUrl === 'string'
        ? addon.manifestUrl
        : isDynamicUrlAddon({ id, manifest: rawManifest })
        ? ''
        : `custom://${id}/manifest.json`;
    const isDynamic = isDynamicUrlAddon({
      id,
      manifestUrl,
      isDynamicUrl: addon.isDynamicUrl,
      manifest: rawManifest
    });
    const urlMode: 'dynamic' | 'permanent' | undefined = isDynamic
      ? addon.urlMode === 'permanent'
        ? 'permanent'
        : 'dynamic'
      : undefined;
    const dynamicUrlTtlDays = isDynamic
      ? Number(addon.dynamicUrlTtlDays) > 0
        ? Number(addon.dynamicUrlTtlDays)
        : HDHUB_DYNAMIC_URL_TTL_DAYS
      : undefined;
    const hasHttpUrl = /^https?:\/\//i.test(manifestUrl.trim());
    const needsConfiguration = isDynamic ? Boolean(addon.needsConfiguration || !hasHttpUrl) : Boolean(addon.needsConfiguration);
    const urlUpdatedAt = isDynamic && hasHttpUrl ? addon.urlUpdatedAt || addon.installedAt || new Date().toISOString() : addon.urlUpdatedAt;
    const expiresAt =
      isDynamic && hasHttpUrl && urlMode !== 'permanent'
        ? addon.expiresAt || computeDynamicUrlExpiry(urlUpdatedAt!, dynamicUrlTtlDays)
        : undefined;

    return {
      id,
      manifestUrl,
      isBuiltIn: Boolean(addon.isBuiltIn),
      enabled: needsConfiguration ? false : addon.enabled !== false,
      installedAt: addon.installedAt || new Date().toISOString(),
      ...(isDynamic
        ? {
            isDynamicUrl: true,
            urlMode,
            dynamicUrlTtlDays,
            urlUpdatedAt,
            ...(expiresAt ? { expiresAt } : {}),
            portalUrl: addon.portalUrl || getDynamicAddonPortalUrl({ id, manifestUrl }),
            requiresCaptcha: urlMode === 'permanent' ? false : addon.requiresCaptcha ?? true,
            needsConfiguration,
            lastStatus: addon.lastStatus,
            lastStatusMessage: addon.lastStatusMessage
          }
        : {}),
      manifest: {
        id: rawManifest.id || id,
        name: rawManifest.name || 'Community Addon',
        version: rawManifest.version || '1.0.0',
        description: rawManifest.description || '',
        resources: safeResources,
        types: safeTypes,
        catalogs: Array.isArray(rawManifest.catalogs) ? rawManifest.catalogs : undefined,
        idPrefixes: rawManifest.idPrefixes || [],
        background: rawManifest.background,
        logo: rawManifest.logo,
        behaviorHints: {
          ...sanitizeManifestBehaviorHints(rawManifest.behaviorHints),
          ...(isDynamic ? { configurable: true, configurationRequired: needsConfiguration } : {})
        },
        config: rawManifest.config,
        resourceDetails: resourceDetails.length > 0 ? resourceDetails : undefined
      }
    };
  }

  hasStreamResource(manifest: AddonManifest): boolean {
    if (!manifest) return false;
    if (Array.isArray(manifest.resources) && manifest.resources.some(r => (typeof r === 'string' ? r === 'stream' : (r as any)?.name === 'stream'))) {
      return true;
    }
    if (Array.isArray(manifest.resourceDetails) && manifest.resourceDetails.some(r => r.name === 'stream')) {
      return true;
    }
    return false;
  }

  getInstalledAddons(): InstalledAddon[] {
    this.ensureInitialized();
    return this.installedAddons;
  }

  getFinalMetaAddon(): InstalledAddon | undefined {
    this.ensureInitialized();
    const enabledXperience = this.installedAddons.find(
      a => a.enabled && (a.id === XPERIENCE_ADDON_ID || a.manifestUrl?.includes('xperience-app.com'))
    );
    if (enabledXperience) return enabledXperience;
    return this.installedAddons.find(
      a =>
        a.enabled &&
        Array.isArray(a.manifest?.resources) &&
        a.manifest.resources.some(r => (typeof r === 'string' ? r === 'meta' : (r as any)?.name === 'meta'))
    );
  }

  getFinalMetaBaseUrl(): string {
    const metaAddon = this.getFinalMetaAddon();
    if (metaAddon?.manifestUrl?.startsWith('http')) {
      return metaAddon.manifestUrl.replace(/\/manifest\.json.*$/, '');
    }
    return XPERIENCE_BASE_URL;
  }

  getAddon(id: string): InstalledAddon | undefined {
    this.ensureInitialized();
    const target = (id || '').toLowerCase();
    return this.installedAddons.find(a => {
      const aId = (a.id || '').toLowerCase();
      if (aId === target) return true;
      if (target === 'xperience' && (aId.includes('xperience') || a.manifest?.name?.toLowerCase().includes('xperience'))) {
        return true;
      }
      return false;
    });
  }

  resetToDefaults(): InstalledAddon[] {
    this.ensureInitialized();
    this.installedAddons = [...DEFAULT_COMMUNITY_ADDONS].map(a => this.normalizeAddon(a));
    db.saveInstalledAddons(this.installedAddons);
    return this.installedAddons;
  }

  // Install custom GitHub addon manifest URL or raw manifest object
  async installAddon(
    manifestInput: string | AddonManifest,
    directManifest?: AddonManifest,
    options?: { urlMode?: 'dynamic' | 'permanent' }
  ): Promise<{ success: boolean; addon?: InstalledAddon; error?: string; notice?: string }> {
    this.ensureInitialized();
    try {
      let cleanUrl = '';
      let manifest: AddonManifest | null = null;
      let bypassNotice: string | undefined;

      // Case 1: Direct JSON manifest provided
      if (directManifest && directManifest.id && directManifest.name) {
        manifest = directManifest;
        cleanUrl = typeof manifestInput === 'string' ? manifestInput.trim() : `custom://${manifest.id}/manifest.json`;
      } else if (typeof manifestInput === 'object' && manifestInput.id && manifestInput.name) {
        manifest = manifestInput;
        cleanUrl = (manifestInput as any).manifestUrl || `custom://${manifest.id}/manifest.json`;
      } else if (typeof manifestInput === 'string') {
        const trimmed = manifestInput.trim();

        // Check if user pasted raw JSON string
        if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
          try {
            const parsed = JSON.parse(trimmed) as AddonManifest;
            if (parsed.id && parsed.name) {
              manifest = parsed;
              cleanUrl = `custom://${parsed.id}/manifest.json`;
            }
          } catch {
            // Not valid JSON string, continue as URL
          }
        }

        if (!manifest) {
          // HdHub uses a dynamic 7-day captcha-generated URL — never install a static placeholder
          if (trimmed.toLowerCase() === 'hdhub' || trimmed.toLowerCase() === HDHUB_ADDON_ID.toLowerCase()) {
            return {
              success: false,
              error: `HdHub uses a dynamic URL valid for ${HDHUB_DYNAMIC_URL_TTL_DAYS} days. Solve the captcha at ${HDHUB_PORTAL_URL} and paste your generated manifest.json URL.`
            };
          }

          // Check if user entered a shortcut keyword (e.g. "torrentio", "cyberflix", "penguplay")
          const lowerInput = trimmed.toLowerCase();
          for (const [key, verified] of Object.entries(VERIFIED_ADDONS_REGISTRY)) {
            if (!verified.defaultUrl) continue;
            if (lowerInput === key || lowerInput === verified.id.toLowerCase()) {
              manifest = { ...verified };
              cleanUrl = verified.defaultUrl;
              bypassNotice = `Installed ${verified.name} from Verified Registry`;
              break;
            }
          }

          if (!manifest) {
            if (isHdhubAddonInput(trimmed)) {
              const normalizedDyn = normalizeDynamicAddonUrl(trimmed);
              if (!normalizedDyn.ok) {
                return { success: false, error: normalizedDyn.error };
              }
              cleanUrl = normalizedDyn.url;
            } else {
              cleanUrl = sanitizeAddonUrl(trimmed);
            }

            // Attempt live fetch first to get actual manifest (preserving custom parameters / tokens)
            try {
              const controller = new AbortController();
              const timeoutId = setTimeout(() => controller.abort(), 5000);

              const res = await fetch(cleanUrl, {
                signal: controller.signal,
                headers: {
                  'User-Agent':
                    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                  'Accept': 'application/json, text/plain, */*'
                }
              });
              clearTimeout(timeoutId);

              if (res.ok) {
                const text = await res.text();
                try {
                  const fetched = JSON.parse(text);
                  const candidate = fetched.manifest || fetched;
                  if (candidate && candidate.id && candidate.name) {
                    manifest = candidate;
                    bypassNotice = 'Manifest retrieved directly from addon host';
                  }
                } catch {
                  // Not valid JSON
                }
              }
            } catch {
              // Fetch error or timeout (common due to Cloudflare on strem.fun/elfhosted)
            }

            // If fetch failed, check verified registry fallback based on domain/keyword
            if (!manifest) {
              const lowerClean = cleanUrl.toLowerCase();
              for (const [key, verified] of Object.entries(VERIFIED_ADDONS_REGISTRY)) {
                if (lowerClean.includes(key) || lowerClean.includes(verified.id.toLowerCase())) {
                  manifest = { ...verified };
                  bypassNotice = 'Installed with Verified Registry metadata (Host protected by Cloudflare)';
                  break;
                }
              }
            }

            // If still no manifest, synthesize a compliant Stremio v2 manifest
            if (!manifest) {
              try {
                const parsedUrl = new URL(cleanUrl);
                const hostName = parsedUrl.hostname.replace(/^www\./, '');
                const cleanId = `community.${hostName.replace(/[^a-zA-Z0-9]/g, '_')}`;
                const friendlyName = `${hostName.split('.')[0].toUpperCase()} Addon`;

                manifest = {
                  id: cleanId,
                  name: friendlyName,
                  version: '1.0.0',
                  description: `Community addon installed from ${hostName}. Streams, catalogs, and metadata enabled.`,
                  resources: ['stream', 'catalog', 'meta'],
                  types: ['movie', 'series', 'anime'],
                  idPrefixes: ['tt', 'tmdb', 'tvdb', 'kitsu']
                };
                bypassNotice = 'Addon manifest generated for external host';
              } catch {
                return { success: false, error: 'Invalid URL format or unreachable addon endpoint.' };
              }
            }
          }
        }
      }

      if (!manifest || !manifest.id || !manifest.name) {
        return { success: false, error: 'Could not construct valid addon manifest from provided input.' };
      }

      const isDynamic = isDynamicUrlAddon({
        id: manifest.id,
        manifestUrl: cleanUrl,
        manifest
      });
      const existingIdx = this.installedAddons.findIndex(
        a =>
          a.id === manifest!.id ||
          (isDynamic && a.id === HDHUB_ADDON_ID && isHdhubAddonInput(cleanUrl)) ||
          (cleanUrl && a.manifestUrl === cleanUrl)
      );
      const existing = existingIdx >= 0 ? this.installedAddons[existingIdx] : undefined;
      const nowIso = new Date().toISOString();

      const requestedUrlMode: 'dynamic' | 'permanent' =
        options?.urlMode === 'permanent' ? 'permanent' : 'dynamic';
      const normalized = this.normalizeAddon({
        id: isDynamic && isHdhubAddonInput(cleanUrl) ? HDHUB_ADDON_ID : manifest.id,
        manifestUrl: cleanUrl || `custom://${manifest.id}/manifest.json`,
        manifest:
          isDynamic && isHdhubAddonInput(cleanUrl)
            ? { ...HDHUB_ADDON.manifest, ...manifest, id: HDHUB_ADDON_ID, name: 'HdHub' }
            : manifest,
        enabled: true,
        installedAt: existing?.installedAt || nowIso,
        isBuiltIn: existing?.isBuiltIn || (isDynamic && isHdhubAddonInput(cleanUrl)),
        ...(isDynamic
          ? {
              isDynamicUrl: true,
              urlMode: requestedUrlMode,
              dynamicUrlTtlDays: HDHUB_DYNAMIC_URL_TTL_DAYS,
              urlUpdatedAt: nowIso,
              ...(requestedUrlMode === 'permanent'
                ? {}
                : { expiresAt: computeDynamicUrlExpiry(nowIso, HDHUB_DYNAMIC_URL_TTL_DAYS) }),
              portalUrl: getDynamicAddonPortalUrl(cleanUrl),
              requiresCaptcha: requestedUrlMode !== 'permanent',
              needsConfiguration: false,
              lastStatus: 'ok' as const,
              lastStatusMessage: undefined
            }
          : {})
      });

      if (existingIdx >= 0) {
        this.installedAddons[existingIdx] = normalized;
      } else {
        this.installedAddons.push(normalized);
      }

      if (isDynamic) {
        this.streamResolveCache.clear();
      }

      // Persist to database
      db.saveInstalledAddons(this.installedAddons);

      return {
        success: true,
        addon: normalized,
        notice: isDynamic
          ? requestedUrlMode === 'permanent'
            ? 'Permanent Discord link saved for HdHub.'
            : `Dynamic URL saved. Valid for ${HDHUB_DYNAMIC_URL_TTL_DAYS} days (until ${new Date(
                normalized.expiresAt!
              ).toLocaleDateString()}).`
          : bypassNotice
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Error processing addon manifest' };
    }
  }

  async renewDynamicAddon(
    id: string,
    rawUrl: string,
    urlMode: 'dynamic' | 'permanent' = 'dynamic'
  ): Promise<{ success: boolean; addon?: InstalledAddon; error?: string; notice?: string }> {
    this.ensureInitialized();
    const checked = normalizeDynamicAddonUrl(rawUrl);
    if (!checked.ok) {
      return { success: false, error: checked.error };
    }

    const existingIdx = this.installedAddons.findIndex(
      a => a.id.toLowerCase() === String(id || '').toLowerCase()
    );
    const existing = existingIdx >= 0 ? this.installedAddons[existingIdx] : undefined;
    const targetId = existing?.id || id || HDHUB_ADDON_ID;
    const isHdhub = targetId === HDHUB_ADDON_ID || isHdhubAddonInput(targetId) || isHdhubAddonInput(checked.url);

    let liveManifest: AddonManifest | null = null;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(checked.url, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: 'application/json, text/plain, */*'
        }
      });
      clearTimeout(timer);

      if (isAddonStreamUrlExpiredError(res.status)) {
        return {
          success: false,
          error: 'That URL appears expired or blocked. Please solve a fresh captcha and copy the new 7-day manifest.json URL.'
        };
      }
      if (res.ok) {
        const text = await res.text();
        if (isAddonStreamUrlExpiredError(res.status, text) && !text.trim().startsWith('{')) {
          return {
            success: false,
            error: 'That URL returned a captcha or expiration notice instead of a manifest. Please generate a fresh link.'
          };
        }
        try {
          const parsed = JSON.parse(text);
          const candidate = parsed.manifest || parsed;
          if (candidate && candidate.id && candidate.name) {
            liveManifest = candidate;
          }
        } catch {
          // keep fallback manifest below
        }
      }
    } catch {
      // Allow saving even if host is Cloudflare-protected or temporarily unreachable from server
    }

    const nowIso = new Date().toISOString();
    const baseManifest = existing?.manifest || (isHdhub ? HDHUB_ADDON.manifest : {
      id: targetId,
      name: isHdhub ? 'HdHub' : 'Dynamic Addon',
      version: '1.0.0',
      description: 'Dynamic URL Stremio addon.',
      resources: ['stream'],
      types: ['movie', 'series']
    });
    const mergedManifest: AddonManifest = {
      ...baseManifest,
      ...(liveManifest || {}),
      id: targetId,
      name: isHdhub ? 'HdHub' : liveManifest?.name || baseManifest.name
    };

    const resolvedUrlMode: 'dynamic' | 'permanent' =
      urlMode === 'permanent' ? 'permanent' : 'dynamic';
    const updated = this.normalizeAddon({
      ...(existing || {}),
      id: targetId,
      manifestUrl: checked.url,
      manifest: mergedManifest,
      enabled: true,
      installedAt: existing?.installedAt || nowIso,
      isBuiltIn: existing?.isBuiltIn ?? isHdhub,
      isDynamicUrl: true,
      urlMode: resolvedUrlMode,
      dynamicUrlTtlDays: existing?.dynamicUrlTtlDays || HDHUB_DYNAMIC_URL_TTL_DAYS,
      urlUpdatedAt: nowIso,
      expiresAt:
        resolvedUrlMode === 'permanent'
          ? undefined
          : computeDynamicUrlExpiry(nowIso, existing?.dynamicUrlTtlDays || HDHUB_DYNAMIC_URL_TTL_DAYS),
      portalUrl: getDynamicAddonPortalUrl(checked.url),
      requiresCaptcha: resolvedUrlMode !== 'permanent',
      needsConfiguration: false,
      lastStatus: 'ok',
      lastStatusMessage: undefined
    });

    if (existingIdx >= 0) {
      this.installedAddons[existingIdx] = updated;
    } else {
      this.installedAddons.push(updated);
    }

    this.streamResolveCache.clear();
    db.saveInstalledAddons(this.installedAddons);

    return {
      success: true,
      addon: updated,
      notice:
        resolvedUrlMode === 'permanent'
          ? `${updated.manifest.name} permanent Discord link saved.`
          : `${updated.manifest.name} URL updated — valid for ${updated.dynamicUrlTtlDays || HDHUB_DYNAMIC_URL_TTL_DAYS} days.`
    };
  }

  toggleAddon(id: string, enabled: boolean): { success: boolean } {
    this.ensureInitialized();
    const addon = this.installedAddons.find(a => a.id === id);
    if (addon) {
      addon.enabled = enabled;
      clearStreailerCache();
      db.saveInstalledAddons(this.installedAddons);
      return { success: true };
    }
    return { success: false };
  }

  uninstallAddon(id: string): { success: boolean } {
    this.ensureInitialized();
    const idx = this.installedAddons.findIndex(a => a.id === id);
    if (idx >= 0) {
      this.installedAddons.splice(idx, 1);
      clearStreailerCache();
      db.saveInstalledAddons(this.installedAddons);
      return { success: true };
    }
    return { success: false };
  }

  reorderAddons(orderedIds: string[]): { success: boolean; addons: InstalledAddon[] } {
    this.ensureInitialized();
    const byId = new Map<string, InstalledAddon>();
    for (const addon of this.installedAddons) {
      byId.set(addon.id, addon);
    }
    const next: InstalledAddon[] = [];
    const seen = new Set<string>();
    for (const rawId of orderedIds) {
      const id = String(rawId || '');
      if (!id || seen.has(id)) continue;
      const found = byId.get(id);
      if (found) {
        next.push(found);
        seen.add(id);
      }
    }
    for (const addon of this.installedAddons) {
      if (!seen.has(addon.id)) {
        next.push(addon);
        seen.add(addon.id);
      }
    }
    this.installedAddons = next;
    db.saveInstalledAddons(this.installedAddons);
    return { success: true, addons: this.installedAddons };
  }

  // Fetch catalog items from an installed addon (defaults to Xperience final meta addon)
  async fetchCatalogItems(
    addonId: string,
    type: string,
    catalogId: string,
    skip: number = 0,
    genre?: string,
    search?: string,
    extras?: Record<string, string>,
    requiredKeys?: string[]
  ): Promise<any[]> {
    this.ensureInitialized();
    let addon = this.installedAddons.find(a => a.id === addonId && a.enabled);
    if (!addon && (addonId === 'xperience' || addonId === XPERIENCE_ADDON_ID)) {
      addon = this.getFinalMetaAddon() || XPERIENCE_ADDON;
    }
    if (!addon && (addonId === 'betterposters' || addonId === 'btttr' || addonId === BTTTR_ADDON_ID)) {
      addon = this.installedAddons.find(a => a.id === BTTTR_ADDON_ID || a.manifestUrl.includes('btttr.cc')) || BTTTR_ADDON;
    }
    if (!addon && (addonId === 'asiandrama' || addonId === 'asian-drama' || addonId === ASIAN_DRAMA_ADDON_ID)) {
      addon = this.installedAddons.find(a => a.id === ASIAN_DRAMA_ADDON_ID) || ASIAN_DRAMA_ADDON;
    }

    if (addon?.manifestUrl?.startsWith('http')) {
      const qIdx = addon.manifestUrl.indexOf('?');
      const querySuffix = qIdx >= 0 ? addon.manifestUrl.slice(qIdx) : '';
      const baseUrl = addon.manifestUrl.replace(/\/manifest\.json.*$/, '');
      const extraSegment = buildStremioExtraSegment({
        genre: genre || extras?.genre,
        skip,
        search,
        extras,
        requiredKeys
      });
      const catalogUrl = `${baseUrl}/catalog/${encodeURIComponent(type)}/${encodeURIComponent(catalogId)}${extraSegment}.json${querySuffix}`;

      const cacheKey = `${addon.id}:${catalogUrl}`;
      const cached = this.catalogCache.get(cacheKey);
      if (cached && cached.expiry > Date.now()) {
        return cached.items;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      try {
        const res = await fetch(catalogUrl, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
            'Accept': 'application/json, text/plain, */*'
          }
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.metas && Array.isArray(data.metas) && data.metas.length > 0) {
            const mapped = data.metas.map((m: any) => {
              if (!m || typeof m !== 'object') return m;
              const fallbackId = m.imdb_id || m.tmdbId || m.id;
              const isStandardId = /^tt\d+$/i.test(String(fallbackId || '')) || /^\d+$/.test(String(fallbackId || ''));
              const mediaType = type === 'series' || type === 'tv' ? 'series' : 'movie';
              const hasDirectExternalPoster =
                typeof m.poster === 'string' &&
                m.poster.startsWith('http') &&
                !m.poster.includes('xperience-app.com') &&
                !m.poster.includes('pictorium.duckdns.org');
              const hasDirectExternalBg =
                typeof (m.background || m.backdrop) === 'string' &&
                (m.background || m.backdrop).startsWith('http') &&
                !(m.background || m.backdrop).includes('xperience-app.com') &&
                !(m.background || m.backdrop).includes('pictorium.duckdns.org');

              const resolvedPoster =
                hasDirectExternalPoster && !isStandardId
                  ? m.poster
                  : resolveXperienceOrPictoriumPoster(m.poster, mediaType, fallbackId, 'poster');
              const resolvedBg =
                hasDirectExternalBg && !isStandardId
                  ? m.background || m.backdrop
                  : resolveXperienceOrPictoriumPoster(m.background || m.backdrop, mediaType, fallbackId, 'landscape');
              const posterTmdbMatch =
                typeof m.poster === 'string' ? m.poster.match(/[?&]tmdb=(\d+)/i) : null;
              const extractedTmdbId =
                m.tmdbId || (posterTmdbMatch ? parseInt(posterTmdbMatch[1], 10) : undefined);
              const originalImdb =
                typeof m.imdb_id === 'string' && /^tt\d+/i.test(m.imdb_id)
                  ? m.imdb_id.trim()
                  : /^tt\d+/i.test(String(fallbackId || ''))
                  ? String(fallbackId).split(':')[0].trim()
                  : '';
              const isDirectOriginalPoster =
                typeof m.poster === 'string' &&
                m.poster.startsWith('http') &&
                !m.poster.includes('/api/poster/') &&
                !/(?:postersplus|pictorium|xperience-app\.com)/i.test(m.poster);
              const isValidStoredNativePoster =
                typeof m.nativePoster === 'string' &&
                m.nativePoster.startsWith('http') &&
                !m.nativePoster.includes('/api/poster/') &&
                !/(?:postersplus|pictorium|xperience-app\.com)/i.test(m.nativePoster);
              const nativePoster = isDirectOriginalPoster
                ? m.poster
                : isValidStoredNativePoster
                ? m.nativePoster
                : originalImdb
                ? `https://images.metahub.space/poster/medium/${originalImdb}/img`
                : undefined;
              return {
                ...m,
                ...(extractedTmdbId ? { tmdbId: extractedTmdbId } : {}),
                nativePoster,
                poster: resolvedPoster || m.poster,
                landscapePoster: m.landscapePoster,
                background: resolvedBg || m.background || m.backdrop
              };
            });
            if (this.catalogCache.size > 250) {
              this.catalogCache.clear();
            }
            this.catalogCache.set(cacheKey, { items: mapped, expiry: Date.now() + 5 * 60 * 1000 });
            return mapped;
          }
          return [];
        }
      } catch (e) {
        console.warn(`[Addon] Failed to fetch catalog from ${catalogUrl}`, e);
      } finally {
        clearTimeout(timer);
      }
    }

    return [];
  }

  // Fetch normalized media stubs from BetterPosters catalog
  async fetchBetterPostersCatalog(
    type: 'movie' | 'series' | string,
    catalogId: string,
    skip: number = 0
  ): Promise<NormalizedMediaStub[]> {
    const rawMetas = await this.fetchCatalogItems(BTTTR_ADDON_ID, type, catalogId, skip);
    if (!rawMetas || rawMetas.length === 0) return [];
    const mediaType: 'movie' | 'tv' = (type === 'series' || type === 'tv') ? 'tv' : 'movie';
    return rawMetas
      .map((m, idx) => normalizeBetterPostersMeta(m, mediaType, idx + 1))
      .filter((s): s is NormalizedMediaStub => Boolean(s));
  }

  // Resolve ID cross-references between TMDB, TVDB, and IMDb
  async resolveIds(params: {
    id?: string;
    mediaType?: string;
    tmdbId?: number;
    tvdbId?: number;
    imdbId?: string;
    title?: string;
  }): Promise<{
    tmdbId: number;
    tvdbId?: number;
    imdbId?: string;
    mediaType: 'movie' | 'tv';
    title: string;
    isFallbackTmdbId?: boolean;
  }> {
    let tmdbId = params.tmdbId;
    let tvdbId = params.tvdbId;
    let imdbId = params.imdbId;
    let title = params.title || '';
    let mediaType: 'movie' | 'tv' = (params.mediaType === 'series' || params.mediaType === 'episode' || params.mediaType === 'tv') ? 'tv' : 'movie';

    // 1. Direct Canonical Registry & Dictionary check for 0ms verified content identity
    const canonical = resolver.findCanonicalEntry(title) || resolver.findCanonicalEntry(params.id || '');
    if (canonical) {
      if (!tmdbId) tmdbId = canonical.tmdbId;
      if (!tvdbId && canonical.tvdbId) tvdbId = canonical.tvdbId;
      if (!imdbId && canonical.imdbId) imdbId = canonical.imdbId;
      if (!title) title = canonical.canonicalTitle;
      mediaType = canonical.mediaType;
    }

    const cleanTitle = (title || params.id || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
    if (!tmdbId && cleanTitle && TITLE_TO_TMDB[cleanTitle]) {
      const entry = TITLE_TO_TMDB[cleanTitle];
      tmdbId = entry.tmdbId;
      mediaType = entry.mediaType;
      if (!title) title = params.title || params.id || '';
    }

    // 2. Parse string ID prefixes if numeric tmdbId is not provided
    if (!tmdbId && params.id) {
      const rawId = params.id.trim();
      const lowerRaw = rawId.toLowerCase();
      // Handle colon-separated identifiers like "95479:1:2" or "tt12343534:1:2" or "tmdb-tv-95479:1:2"
      const rawBase = rawId.includes(':') ? rawId.split(':')[0].trim() : rawId;
      const lowerBase = rawBase.toLowerCase();

      if (TITLE_TO_TMDB[lowerRaw] || TITLE_TO_TMDB[lowerBase]) {
        const matched = TITLE_TO_TMDB[lowerRaw] || TITLE_TO_TMDB[lowerBase];
        tmdbId = matched.tmdbId;
        mediaType = matched.mediaType;
      } else if (/^tmdb-movie-(\d+)$/.test(rawBase)) {
        tmdbId = parseInt(rawBase.replace('tmdb-movie-', ''), 10);
        mediaType = 'movie';
      } else if (/^tmdb-tv-(\d+)$/.test(rawBase)) {
        tmdbId = parseInt(rawBase.replace('tmdb-tv-', ''), 10);
        mediaType = 'tv';
      } else if (/^tvdb-(\d+)$/.test(rawBase)) {
        tvdbId = parseInt(rawBase.replace('tvdb-', ''), 10);
      } else if (/^tt\d+$/.test(rawBase)) {
        imdbId = rawBase;
      } else if (/^\d+$/.test(rawBase)) {
        tmdbId = parseInt(rawBase, 10);
      } else {
        const numMatch = rawBase.match(/\b\d{4,9}\b/);
        if (numMatch) {
          tmdbId = parseInt(numMatch[0], 10);
        }
      }
    }

    // 3. Cross-reference TVDB ID and IMDb ID if TMDB ID is known
    if (tmdbId) {
      if (CANONICAL_ID_MAP[tmdbId]) {
        if (!tvdbId && CANONICAL_ID_MAP[tmdbId].tvdbId > 0) {
          tvdbId = CANONICAL_ID_MAP[tmdbId].tvdbId;
        }
        if (!imdbId && CANONICAL_ID_MAP[tmdbId].imdbId) {
          imdbId = CANONICAL_ID_MAP[tmdbId].imdbId;
        }
      }

      // Check DB ID mapping cache
      const cached = db.getIdMapping({ tmdbId });
      if (cached) {
        if (!tvdbId && cached.tvdbId) tvdbId = cached.tvdbId;
        if (!imdbId && cached.imdbId) imdbId = cached.imdbId;
        if (!title && cached.title) title = cached.title;
      }

      // Live TMDB external IDs lookup when IMDb ID is still missing so Stremio addons (HdHub/Torrentio) match accurately
      if (!imdbId) {
        try {
          const ext = await Promise.race([
            tmdb.getExternalIds(mediaType, tmdbId),
            new Promise<null>(r => setTimeout(() => r(null), 2000))
          ]);
          if (ext?.imdb_id) imdbId = ext.imdb_id;
          if (!tvdbId && ext?.tvdb_id) tvdbId = ext.tvdb_id;
          if (imdbId || tvdbId) {
            db.saveIdMapping({
              internalId: `${mediaType}-${tmdbId}`,
              title: title || `TMDB ${tmdbId}`,
              mediaType,
              tmdbId,
              tvdbId,
              imdbId,
              confidenceScore: 95,
              resolvedAt: new Date().toISOString()
            });
          }
        } catch {
          // non-fatal
        }
      }
    }

    // 4. If TVDB is known but TMDB is not, reverse-lookup
    if (!tmdbId && tvdbId) {
      if (REVERSE_TVDB_MAP[tvdbId]) {
        tmdbId = REVERSE_TVDB_MAP[tvdbId];
      } else {
        try {
          const found = await Promise.race([
            tmdb.findByTvdbId(tvdbId),
            new Promise<null>(r => setTimeout(() => r(null), 1500))
          ]);
          if (found?.tmdbId) {
            tmdbId = found.tmdbId;
            if (found.mediaType) mediaType = found.mediaType;
            if (!title && found.title) title = found.title;
          }
        } catch {
          // ignore
        }
      }
    }

    // 5. If IMDb is known but TMDB is not, lookup
    if (!tmdbId && imdbId) {
      try {
        const found = await Promise.race([
          tmdb.findByImdbId(imdbId),
          new Promise<null>(r => setTimeout(() => r(null), 1500))
        ]);
        if (found?.tmdbId) {
          tmdbId = found.tmdbId;
          if (found.mediaType) mediaType = found.mediaType;
          if (!title && found.title) title = found.title;
        }
      } catch {
        // ignore
      }
    }

    // 6. If still no TMDB ID and title is provided, search TMDB with short timeout
    if (!tmdbId && title) {
      try {
        const searchRes = await Promise.race([
          tmdb.searchMulti(title),
          new Promise<{ results: any[] }>(r => setTimeout(() => r({ results: [] }), 1800))
        ]);
        if (searchRes?.results?.length) {
          const match = searchRes.results.find(r => r.mediaType === mediaType) || searchRes.results[0];
          if (match?.tmdbId) {
            tmdbId = match.tmdbId;
            mediaType = match.mediaType;
            title = match.title;
          }
        }
      } catch {
        // ignore
      }
    }

    // Fallback default ID ONLY if completely unresolved (preserve IMDb-only / external titles without substituting wrong TMDB ID)
    let isFallbackTmdbId = false;
    if (!tmdbId) {
      isFallbackTmdbId = true;
      if (!imdbId && !tvdbId) {
        tmdbId = mediaType === 'tv' ? 30984 : 693134; // Bleach or Dune 2 default
      } else {
        tmdbId = 0;
      }
    }

    // 7. Fill in canonical mappings if present
    if (tmdbId && CANONICAL_ID_MAP[tmdbId]) {
      if (!tvdbId && CANONICAL_ID_MAP[tmdbId].tvdbId > 0) tvdbId = CANONICAL_ID_MAP[tmdbId].tvdbId;
      if (!imdbId && CANONICAL_ID_MAP[tmdbId].imdbId) imdbId = CANONICAL_ID_MAP[tmdbId].imdbId;
    }

    return {
      tmdbId,
      tvdbId,
      imdbId,
      mediaType,
      title: title || (tmdbId === 30984 ? 'Bleach' : 'Media Stream'),
      isFallbackTmdbId
    };
  }

  // Query an external Stremio / Community addon endpoint for live streams
  async fetchAddonStreams(
    addon: InstalledAddon,
    mediaType: string,
    params: {
      tmdbId: number;
      tvdbId?: number;
      imdbId?: string;
      malId?: number;
      kitsuId?: number;
      anilistId?: number;
      season: number;
      episode: number;
      title: string;
    }
  ): Promise<AddonStreamItem[]> {
    if (!addon.manifestUrl || !addon.manifestUrl.startsWith('http')) return [];

    const isTv = mediaType === 'tv';
    const baseUrl = addon.manifestUrl.replace(/\/manifest\.json.*$/, '');
    const cleanTitle = (params.title || 'Stream').replace(/[^a-zA-Z0-9 ]/g, '').trim();
    const epCode = isTv ? `S${String(params.season).padStart(2, '0')}E${String(params.episode).padStart(2, '0')}` : '';

    // Collect supported idPrefixes (normalized without trailing colon: e.g. "kitsu:" -> "kitsu", "tmdb:" -> "tmdb")
    const supportedPrefixes = new Set<string>();
    const addPrefix = (p: string) => {
      const norm = String(p || '').trim().toLowerCase().replace(/:$/, '');
      if (norm) supportedPrefixes.add(norm);
    };
    const topPrefixes = Array.isArray(addon.manifest?.idPrefixes) ? addon.manifest.idPrefixes : [];
    for (const p of topPrefixes) addPrefix(p);
    const rawResources = Array.isArray(addon.manifest?.resources) ? addon.manifest.resources : [];
    for (const r of rawResources) {
      if (r && typeof r === 'object' && r.name === 'stream' && Array.isArray(r.idPrefixes)) {
        for (const p of r.idPrefixes) addPrefix(p);
      }
    }
    const hasDeclaredPrefixes = supportedPrefixes.size > 0;
    const supportsTt = !hasDeclaredPrefixes || supportedPrefixes.has('tt');
    const supportsTmdb = !hasDeclaredPrefixes || supportedPrefixes.has('tmdb') || Boolean(addon.manifestUrl?.includes('pengu.uk'));
    const supportsTvdb = !hasDeclaredPrefixes || supportedPrefixes.has('tvdb');
    const supportsKitsu = supportedPrefixes.has('kitsu');
    const supportsMal = supportedPrefixes.has('mal');
    const supportsAnilist = supportedPrefixes.has('anilist');

    // Prefer tmdb: for PenguPlay; prefer IMDb tt... first for HdHub/Torrentio/Stremio scrapers
    // Never send unsupported prefixes (e.g. tmdb: to AnimeSub+) that waste 5s+ waiting on empty/404 responses
    const idCandidates: string[] = [];
    const pushUniqueId = (candidate?: string) => {
      if (candidate && !idCandidates.includes(candidate)) idCandidates.push(candidate);
    };
    const prefersTmdbFirst = Boolean(addon.manifestUrl?.includes('pengu.uk'));
    if (prefersTmdbFirst && supportsTmdb && params.tmdbId) {
      pushUniqueId(isTv ? `tmdb:${params.tmdbId}:${params.season}:${params.episode}` : `tmdb:${params.tmdbId}`);
    }
    if (supportsTt && params.imdbId) {
      pushUniqueId(isTv ? `${params.imdbId}:${params.season}:${params.episode}` : params.imdbId);
    }
    if (supportsTmdb && params.tmdbId) {
      pushUniqueId(isTv ? `tmdb:${params.tmdbId}:${params.season}:${params.episode}` : `tmdb:${params.tmdbId}`);
      if (!hasDeclaredPrefixes) {
        pushUniqueId(isTv ? `${params.tmdbId}:${params.season}:${params.episode}` : String(params.tmdbId));
      }
    }
    if (supportsTvdb && params.tvdbId) {
      pushUniqueId(isTv ? `tvdb:${params.tvdbId}:${params.season}:${params.episode}` : `tvdb:${params.tvdbId}`);
    }

    // Anime-specific ID candidates (prefer MAL for exact episode matching on AnimeSub+, then Kitsu, then AniList)
    const animeIdCandidates: string[] = [];
    const pushAnimeId = (candidate?: string) => {
      if (candidate && !animeIdCandidates.includes(candidate)) animeIdCandidates.push(candidate);
    };
    if (supportsMal && params.malId) {
      pushAnimeId(isTv ? `mal:${params.malId}:${params.episode}` : `mal:${params.malId}`);
    }
    if (supportsKitsu && params.kitsuId) {
      pushAnimeId(isTv ? `kitsu:${params.kitsuId}:${params.episode}` : `kitsu:${params.kitsuId}`);
    }
    if (supportsAnilist && params.anilistId) {
      pushAnimeId(isTv ? `anilist:${params.anilistId}:${params.episode}` : `anilist:${params.anilistId}`);
    }

    // Determine type candidate (series / anime / movie) based on addon manifest
    const manifestTypes = addon.manifest?.types || ['movie', 'series'];
    const typeCandidates: string[] = [];
    if (isTv) {
      if (manifestTypes.includes('series')) typeCandidates.push('series');
      if (manifestTypes.includes('tv')) typeCandidates.push('tv');
      if (manifestTypes.includes('anime')) typeCandidates.push('anime');
      if (typeCandidates.length === 0) typeCandidates.push('series');
    } else {
      typeCandidates.push('movie');
    }

    const filterValidStreams = (rawStreams: any[]): any[] =>
      rawStreams.filter((s: any) => {
        if (!s) return false;
        const name = (s.name || '').toLowerCase();
        const desc = (s.description || s.title || '').toLowerCase();
        const url = (s.url || '').toLowerCase();
        if (
          name.includes('donation') ||
          name.includes('discord') ||
          desc.includes('donate') ||
          desc.includes('discord server') ||
          name.includes('no streams found') ||
          desc.includes('no playable streams found') ||
          name.includes('stream search failed') ||
          url.includes('no-stream-found.mp4')
        ) {
          return false;
        }
        const rawUrl = typeof s.url === 'string' ? s.url.trim() : '';
        let hasValidDirectUrl = false;
        if (rawUrl) {
          if (/^https?:\/\//i.test(rawUrl)) {
            if (/^https?:\/\/\//i.test(rawUrl)) {
              hasValidDirectUrl = false;
            } else {
              try {
                const parsed = new URL(rawUrl);
                hasValidDirectUrl = Boolean(parsed.hostname && !/^\/+$/.test(parsed.hostname));
              } catch {
                hasValidDirectUrl = false;
              }
            }
          } else {
            hasValidDirectUrl = true;
          }
        }
        const hasHubCloudExternal = Boolean(s.externalUrl && isHubCloudUrl(String(s.externalUrl)));
        return Boolean(hasValidDirectUrl || s.infoHash || s.ytId || hasHubCloudExternal);
      });

    const mapValidStreams = (validStreams: any[]): AddonStreamItem[] => {
      const mapped: AddonStreamItem[] = validStreams.map((s: any, idx: number): AddonStreamItem => {
        const rawStreamName = String(s.name || '')
          .replace(/\r?\n+/g, ' · ')
          .replace(/\s+/g, ' ')
          .trim();
        const isYaStream =
          addon.id === YASTREAM_ADDON_ID ||
          Boolean(addon.manifestUrl?.includes('yastream')) ||
          rawStreamName.toLowerCase().includes('yastream');
        const normalizedAddonName = isYaStream ? 'YaStream' : addon.manifest.name;
        const cleanSubProvider = rawStreamName
          .replace(/^yastream\s*[·|/\-]?\s*/i, '')
          .trim();
        const streamName = cleanSubProvider || rawStreamName || normalizedAddonName;
        const rawBehaviorFilename = String((s.behaviorHints as any)?.filename || '');
        const cleanBehaviorFilename = rawBehaviorFilename.split('|^|')[0].trim();
        const urlFilename = extractCleanFilenameFromUrl(s.url || s.externalUrl);
        const rawDesc = String(s.title || s.description || cleanBehaviorFilename || urlFilename || '').trim();
        const streamTitle = rawDesc ? rawDesc.replace(/\r?\n/g, ' • ') : streamName;

        // Accurate Quality Extraction
        const qualityInfo = extractQuality(streamTitle, rawStreamName);
        // Audio Language Extraction
        const audioLanguages = extractAudioLanguages(streamTitle, rawStreamName);

        let targetUrl = s.url;
        let isMagnet = false;
        if (s.infoHash) {
          isMagnet = true;
          const trackerParams = Array.isArray(s.sources)
            ? s.sources
                .map((src: string) => String(src || '').replace(/^tracker:/i, '').trim())
                .filter((src: string) => /^(udp|https?|wss?):\/\//i.test(src))
                .slice(0, 8)
                .map((src: string) => `&tr=${encodeURIComponent(src)}`)
                .join('')
            : '';
          const magnetDn = cleanBehaviorFilename || (s.title ? String(s.title).split(/\r?\n/)[0].trim() : '') || `${cleanTitle} ${epCode}`.trim();
          targetUrl = `magnet:?xt=urn:btih:${s.infoHash}&dn=${encodeURIComponent(magnetDn)}${trackerParams}`;
        } else if (s.ytId) {
          targetUrl = `https://www.youtube.com/embed/${s.ytId}`;
        }

        // Inspect media URL for Pixeldrain, FSL, HubCloud, HLS, DASH, direct video, or host properties
        const resolvedTargetUrl = targetUrl || s.externalUrl || '';
        const isHubCloudStream = isHubCloudUrl(resolvedTargetUrl);
        if (!targetUrl && s.externalUrl && isHubCloudStream) {
          targetUrl = s.externalUrl;
        }
        const urlInspection = inspectMediaUrl(resolvedTargetUrl);
        const metaDescriptor = [rawDesc, cleanBehaviorFilename].filter(Boolean).join(' ');
        const fullMeta = extractFullReleaseMetadata(metaDescriptor, rawStreamName, resolvedTargetUrl);
        const isPenguStream = Boolean(
          (targetUrl && (targetUrl.includes('pengu.uk/play/') || targetUrl.includes('pengu.uk/direct/') || targetUrl.includes('pengu.uk'))) ||
          (s.externalUrl && s.externalUrl.includes('pengu.uk'))
        );
        const hlsHintText = `${rawBehaviorFilename} ${rawStreamName} ${rawDesc}`;
        const effectiveIsHls =
          urlInspection.isHls ||
          (isPenguStream && (
            /(?:^|[^a-z])hls|hls(?:web|stream|\b)|(?:4k|\d+p)hls/i.test(hlsHintText) ||
            Boolean(resolvedTargetUrl && (resolvedTargetUrl.includes('.m3u8') || resolvedTargetUrl.includes('/hls/')))
          ));
        const effectiveIsDash = Boolean(
          urlInspection.isDash ||
          (resolvedTargetUrl && resolvedTargetUrl.toLowerCase().includes('.mpd')) ||
          fullMeta.containerExtension === 'mpd'
        );
        const effectiveIsMkv = Boolean(
          urlInspection.isMkv ||
          fullMeta.containerExtension === 'mkv' ||
          /\.mkv(?:\b|$)/i.test(cleanBehaviorFilename) ||
          /(?:^|\d+p|4k|x264|x265|hevc|avc)mkv(?:web|dl|\b|~|$)/i.test(rawBehaviorFilename)
        );

        const isExternalDownload = Boolean(
          resolvedTargetUrl &&
          !isHubCloudStream &&
          (resolvedTargetUrl.includes('snvhost') || resolvedTargetUrl.includes('drive.google.com/uc?export=download'))
        );
        const isDirectHttpPlayable =
          Boolean(resolvedTargetUrl && resolvedTargetUrl.startsWith('http')) &&
          !isExternalDownload &&
          urlInspection.playbackStatus !== 'external_only';

        // Precise format detection — do NOT disqualify real HLS/MP4/PixelDrain/HubCloud/PenguPlay/YAStream URLs just because Stremio sets notWebReady: true
        let streamFormat: 'iframe' | 'video' | 'magnet' | 'external' = 'iframe';
        let sourceType: 'torrent' | 'http' | 'embed' = 'embed';
        let isBrowserPlayable = false;

        if (isMagnet || (targetUrl && targetUrl.startsWith('magnet:?'))) {
          streamFormat = 'magnet';
          sourceType = 'torrent';
          isBrowserPlayable = true;
        } else if (effectiveIsMkv && !effectiveIsHls && !effectiveIsDash) {
          // Containers (MKV, AVI): browser-playable via Pineapple real-time transmuxer
          streamFormat = 'video';
          sourceType = 'http';
          isBrowserPlayable = true;
        } else if (urlInspection.playbackStatus === 'external_only' || isExternalDownload) {
          streamFormat = 'external';
          sourceType = 'embed';
          isBrowserPlayable = false;
        } else if (urlInspection.isEmbed || s.ytId) {
          streamFormat = 'iframe';
          sourceType = 'embed';
          isBrowserPlayable = true;
        } else if (urlInspection.isDirectVideo || urlInspection.isPixeldrain || isHubCloudStream || effectiveIsHls || effectiveIsDash || isDirectHttpPlayable) {
          // Direct HTTP video, HubCloud FSL, HLS (.m3u8), DASH (.mpd), PenguPlay, YAStream, or Pixeldrain proxy
          streamFormat = 'video';
          sourceType = 'http';
          isBrowserPlayable = true;
        } else if (s.externalUrl) {
          streamFormat = 'external';
          sourceType = 'embed';
          isBrowserPlayable = false;
        } else {
          streamFormat = 'iframe';
          sourceType = 'embed';
          isBrowserPlayable = !s.behaviorHints?.notWebReady;
        }

        const needsHubCloudTransmux =
          fullMeta.containerExtension === 'mkv' ||
          /\b(?:mkv|HEVC|H\.?265|AV1|DDP(?:\d|\b)|DD\+|EAC3|E-AC-3|AC3|DTS|TrueHD)\b/i.test(
            `${rawDesc} ${cleanBehaviorFilename} ${resolvedTargetUrl}`
          );
        const hubCloudProxyUrl = isHubCloudStream
          ? (needsHubCloudTransmux
            ? buildTransmuxProxyPath(resolvedTargetUrl)
            : `/api/proxy/stream?url=${encodeURIComponent(resolvedTargetUrl)}`)
          : undefined;

        const requestHeaders = s.behaviorHints?.proxyHeaders?.request;
        const headersSuffix =
          requestHeaders && typeof requestHeaders === 'object' && Object.keys(requestHeaders).length > 0
            ? `&headers=${encodeURIComponent(JSON.stringify(requestHeaders))}`
            : '';
        const penguHlsProxyUrl = (isPenguStream && effectiveIsHls && resolvedTargetUrl.startsWith('http'))
          ? `/api/proxy/hls?url=${encodeURIComponent(resolvedTargetUrl)}${headersSuffix}`
          : undefined;

        const effectivePlayUrl = (streamFormat === 'video' || streamFormat === 'iframe')
          ? (hubCloudProxyUrl || penguHlsProxyUrl || urlInspection.proxyUrl || resolvedTargetUrl)
          : resolvedTargetUrl;
        const effectiveEmbedUrl = streamFormat === 'iframe' && isBrowserPlayable ? effectivePlayUrl : undefined;
        const effectiveDirectUrl = streamFormat === 'video' && isBrowserPlayable ? effectivePlayUrl : undefined;

        const computedFlag = isHubCloudStream
          ? 'HubCloud FSL'
          : urlInspection.isFsl
          ? 'FSL FastStream'
          : urlInspection.isPixeldrain
          ? 'Pixeldrain Proxy'
          : effectiveIsHls
          ? 'HLS Stream'
          : effectiveIsDash
          ? 'DASH Stream'
          : urlInspection.isDirectVideo
          ? 'Direct Stream'
          : isExternalDownload
          ? 'Download Mirror'
          : effectiveIsMkv
          ? 'MKV Stream'
          : normalizedAddonName;

        // Parse seeders from Torrentio-style title ("👤 342") when s.seeders isn't provided
        let parsedSeeders = typeof s.seeders === 'number' ? s.seeders : undefined;
        if (parsedSeeders === undefined) {
          const seedMatch = rawDesc.match(/👤\s*(\d+)/);
          if (seedMatch) parsedSeeders = parseInt(seedMatch[1], 10);
        }

        return {
          id: `stream-${addon.id}-${idx}`,
          name: streamName && streamName.toLowerCase() !== normalizedAddonName.toLowerCase()
            ? `${normalizedAddonName} [${streamName}]`
            : normalizedAddonName,
          title: streamTitle,
          url: effectivePlayUrl,
          embedUrl: effectiveEmbedUrl,
          directUrl: effectiveDirectUrl,
          format: streamFormat,
          quality: fullMeta.quality || qualityInfo.quality,
          resolution: fullMeta.resolution || qualityInfo.resolution,
          seeders: parsedSeeders,
          size: fullMeta.size || s.size || (s.title && s.title.match(/\b\d+(\.\d+)?\s*(GB|MB)\b/i)?.[0]),
          addonName: normalizedAddonName,
          scraperName: rawStreamName ? streamName : (fullMeta.hostingService || normalizedAddonName),
          sourceType,
          serverName: rawStreamName ? streamName : (fullMeta.hostingService || normalizedAddonName),
          isBrowserPlayable,
          tmdbId: params.tmdbId,
          tvdbId: params.tvdbId,
          imdbId: params.imdbId,
          season: isTv ? params.season : undefined,
          episode: isTv ? params.episode : undefined,
          flag: computedFlag,
          audioLanguages: fullMeta.audioLanguages.length > 0 ? fullMeta.audioLanguages : audioLanguages,
          isPixeldrain: urlInspection.isPixeldrain,
          pixeldrainFileId: urlInspection.pixeldrainFileId,
          filePageUrl: urlInspection.filePageUrl,
          playbackStatus: isExternalDownload ? 'external_only' : urlInspection.playbackStatus,
          statusMessage: isExternalDownload ? 'External Download Mirror' : urlInspection.statusMessage,
          behaviorHints: s.behaviorHints,
          subtitles: s.subtitles,
          headers: s.behaviorHints?.proxyHeaders?.request,
          isHls: effectiveIsHls,
          isDash: effectiveIsDash,
          isMkv: effectiveIsMkv,
          infoHash: s.infoHash,
          fileIdx: s.fileIdx,
          externalUrl: s.externalUrl,
          filename: fullMeta.filename || cleanBehaviorFilename || undefined,
          hostingService: fullMeta.hostingService || streamName,
          videoCodec: fullMeta.videoCodec,
          audioCodec: fullMeta.audioCodec,
          audioChannels: fullMeta.audioChannels,
          releaseSource: fullMeta.releaseSource,
          containerExtension: fullMeta.containerExtension,
          releaseGroup: fullMeta.releaseGroup,
          releaseTags: fullMeta.releaseTags,
          hdrType: fullMeta.hdrType,
          subtitlesCount: s.subtitles?.length,
          is4K: fullMeta.is4K || qualityInfo.is4K || fullMeta.resolution === '4K' || Boolean(fullMeta.quality?.includes('4K')),
          isMultiAudio: fullMeta.isMultiAudio,
          audioTracksCount: fullMeta.audioTracksCount,
          audioSummary: fullMeta.audioSummary,
          languageLabel: fullMeta.languageLabel,
          isDualAudio: fullMeta.isDualAudio,
          isDubbed: fullMeta.isDubbed,
          isSubbed: fullMeta.isSubbed,
          fansubGroup: fullMeta.fansubGroup
        };
      });

      // Cap raw torrent magnets per addon to top 12 (by resolution & seeders) so Torrentio doesn't flood 400+ rows
      const nonMagnets = mapped.filter(m => m.format !== 'magnet');
      const magnets = mapped
        .filter(m => m.format === 'magnet')
        .sort((a, b) => {
          const resScore = (r?: string) => (r?.includes('4K') || r?.includes('2160') ? 3 : r?.includes('1080') ? 2 : r?.includes('720') ? 1 : 0);
          const diff = resScore(b.resolution) - resScore(a.resolution);
          if (diff !== 0) return diff;
          return (b.seeders || 0) - (a.seeders || 0);
        })
        .slice(0, 12);

      return [...nonMagnets, ...magnets];
    };

    const fetchCandidateStreams = async (
      reqType: string,
      streamId: string,
      timeoutMs: number,
      externalSignal?: AbortSignal
    ): Promise<any[]> => {
      const streamUrl = `${baseUrl}/stream/${reqType}/${encodeURIComponent(streamId)}.json`;
      const controller = new AbortController();
      const onExternalAbort = () => controller.abort();
      if (externalSignal) {
        if (externalSignal.aborted) controller.abort();
        else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(streamUrl, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept': 'application/json, text/plain, */*'
          }
        });
        if (!res.ok) {
          if (isDynamicUrlAddon(addon) && isAddonStreamUrlExpiredError(res.status)) {
            const errText = await res.text().catch(() => '');
            if (isAddonStreamUrlExpiredError(res.status, errText)) {
              addon.lastStatus = 'expired';
              addon.lastStatusMessage =
                'Dynamic URL expired or captcha verification required. Solve captcha on HdHub and renew your 7-day URL.';
              db.saveInstalledAddons(this.installedAddons);
            }
          }
          return [];
        }
        const rawText = await res.text();
        let data: any;
        try {
          data = JSON.parse(rawText);
        } catch {
          if (isDynamicUrlAddon(addon) && isAddonStreamUrlExpiredError(res.status, rawText)) {
            addon.lastStatus = 'expired';
            addon.lastStatusMessage =
              'HdHub returned a captcha or expiration page. Renew your 7-day URL in Addons.';
            db.saveInstalledAddons(this.installedAddons);
          }
          return [];
        }
        if (isDynamicUrlAddon(addon) && data?.error && isAddonStreamUrlExpiredError(res.status, String(data.error))) {
          addon.lastStatus = 'expired';
          addon.lastStatusMessage = String(data.error);
          db.saveInstalledAddons(this.installedAddons);
          return [];
        }
        if (!Array.isArray(data?.streams) || data.streams.length === 0) return [];
        if (isDynamicUrlAddon(addon) && addon.lastStatus !== 'ok') {
          addon.lastStatus = 'ok';
          addon.lastStatusMessage = undefined;
          db.saveInstalledAddons(this.installedAddons);
        }
        return filterValidStreams(data.streams);
      } finally {
        clearTimeout(timeoutId);
        if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
      }
    };

    const isSlowScraper =
      addon.manifestUrl?.includes('pengu.uk') ||
      addon.manifestUrl?.includes('yastream') ||
      addon.manifestUrl?.includes('hdhub') ||
      addon.manifestUrl?.includes('animesub');

    const animeReqType =
      addon.id === TORRENTIO_ADDON_ID || addon.manifestUrl?.includes('torrentio')
        ? isTv
          ? 'series'
          : 'movie'
        : manifestTypes.includes('anime')
        ? 'anime'
        : isTv
        ? 'series'
        : 'movie';

    const primaryReqType = typeCandidates[0];
    const primaryIds = idCandidates.slice(0, 3);
    const primaryTimeoutMs = IS_SERVERLESS
      ? (isSlowScraper ? 14000 : 10000)
      : (isSlowScraper ? 25000 : 18000);

    // Run primary (IMDb/TMDB) lookup AND top anime ID (MAL/Kitsu) lookup IN PARALLEL so slow anime addons
    // (like AnimeSub+) never burn 5-10s sequentially and miss the overall stream deadline.
    const primaryPromise: Promise<any[]> =
      primaryReqType && primaryIds.length > 0
        ? (async () => {
            const raceController = new AbortController();
            try {
              const hits = await Promise.any(
                primaryIds.map(async (streamId) => {
                  const valid = await fetchCandidateStreams(primaryReqType, streamId, primaryTimeoutMs, raceController.signal);
                  if (valid.length === 0) throw new Error('empty');
                  return valid;
                })
              );
              raceController.abort();
              return hits;
            } catch {
              raceController.abort();
              return [];
            }
          })()
        : Promise.resolve([]);

    const topAnimeId = animeIdCandidates[0];
    const topAnimePromise: Promise<any[]> = topAnimeId
      ? fetchCandidateStreams(animeReqType, topAnimeId, primaryTimeoutMs).catch(() => [])
      : Promise.resolve([]);

    const [primaryHits, topAnimeHits] = await Promise.all([primaryPromise, topAnimePromise]);

    const mergeUniqueRaw = (base: any[], extra: any[]) => {
      const combined = [...base];
      const seenKeys = new Set(combined.map((s: any) => s.infoHash || s.url || s.title || s.description));
      for (const item of extra) {
        const k = item.infoHash || item.url || item.title || item.description;
        if (!seenKeys.has(k)) {
          seenKeys.add(k);
          combined.push(item);
        }
      }
      return combined;
    };

    if (primaryHits.length > 0 || topAnimeHits.length > 0) {
      // If primary already returned rich results (>2), keep primary (or merge MAL exact hits when sparse <= 2)
      const merged =
        primaryHits.length > 2
          ? primaryHits
          : mergeUniqueRaw(primaryHits, topAnimeHits);
      if (merged.length > 0) {
        return mapValidStreams(merged);
      }
    }

    // If both primary and top anime ID missed, try secondary anime ID (e.g. Kitsu fallback when MAL returned 0)
    if (animeIdCandidates.length > 1) {
      const fallbackAnimeTimeoutMs = IS_SERVERLESS ? 8000 : 14000;
      for (const aid of animeIdCandidates.slice(1, 3)) {
        try {
          const hits = await fetchCandidateStreams(animeReqType, aid, fallbackAnimeTimeoutMs);
          if (hits.length > 0) {
            return mapValidStreams(hits);
          }
        } catch {
          // continue
        }
      }
    }

    // Fallback to any remaining ID or secondary type candidates
    const fallbackPairs: Array<{ reqType: string; streamId: string }> = [];
    for (const streamId of idCandidates.slice(3)) {
      if (primaryReqType) fallbackPairs.push({ reqType: primaryReqType, streamId });
    }
    for (const reqType of typeCandidates.slice(1)) {
      for (const streamId of idCandidates.slice(0, 2)) {
        fallbackPairs.push({ reqType, streamId });
      }
    }

    const fallbackTimeoutMs = IS_SERVERLESS ? 8000 : 14000;
    for (const pair of fallbackPairs) {
      try {
        const valid = await fetchCandidateStreams(pair.reqType, pair.streamId, fallbackTimeoutMs);
        if (valid.length > 0) {
          return mapValidStreams(valid);
        }
      } catch {
        // Continue to next candidate
      }
    }
    return [];
  }

  // Main stream resolution: returns browser-playable links and community addon sources
  async resolveStreams(
    mediaTypeInput: string,
    id: string,
    seasonNumberInput?: number,
    episodeNumberInput?: number,
    titleInput?: string,
    tmdbIdInput?: number,
    tvdbIdInput?: number,
    imdbIdInput?: string,
    audioInput?: string,
    forceRefresh = false
  ): Promise<AddonStreamItem[]> {
    this.ensureInitialized();
    let season = seasonNumberInput && seasonNumberInput > 0 ? seasonNumberInput : 1;
    let episode = episodeNumberInput && episodeNumberInput > 0 ? episodeNumberInput : 1;

    // Check if id contains :season:episode e.g. "95479:1:2"
    if (id && id.includes(':')) {
      const parts = id.split(':');
      if ((!seasonNumberInput || seasonNumberInput <= 0) && parts[1] && !isNaN(parseInt(parts[1], 10))) {
        season = parseInt(parts[1], 10);
      }
      if ((!episodeNumberInput || episodeNumberInput <= 0) && parts[2] && !isNaN(parseInt(parts[2], 10))) {
        episode = parseInt(parts[2], 10);
      }
    }

    const resolveStartMs = Date.now();
    // Resolve accurate TMDB, TVDB, and IMDb IDs
    const resolved = await this.resolveIds({
      id,
      mediaType: mediaTypeInput,
      tmdbId: tmdbIdInput,
      tvdbId: tvdbIdInput,
      imdbId: imdbIdInput,
      title: titleInput
    });

    const { tmdbId, tvdbId, imdbId, mediaType, title, isFallbackTmdbId } = resolved;
    const isTv = mediaType === 'tv';
    const effectiveTmdbId = tmdbId > 0 && !isFallbackTmdbId ? tmdbId : undefined;
    const epCode = isTv ? `S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}` : '';
    const cleanTitle = (title || 'Stream').replace(/[^a-zA-Z0-9 ]/g, '').trim();
    const selectedAudio = audioInput ? audioInput.toLowerCase() : '';

    const cacheKey = `${mediaType}:${effectiveTmdbId || imdbId || id}:${season}:${episode}:${selectedAudio}`;
    if (!forceRefresh) {
      const lookup = this.streamResolveCache.lookup(cacheKey);
      if (lookup.state === 'fresh' && lookup.value) {
        return lookup.value;
      }
      if (lookup.state === 'stale' && lookup.value) {
        // Stale-While-Revalidate: return cached list immediately and refresh in background
        this.streamResolveCache.triggerBackgroundRevalidate(cacheKey, async () => {
          await this.resolveStreams(
            mediaTypeInput,
            id,
            seasonNumberInput,
            episodeNumberInput,
            titleInput,
            tmdbIdInput,
            tvdbIdInput,
            imdbIdInput,
            audioInput,
            true
          );
        });
        return lookup.value;
      }
    } else {
      this.streamResolveCache.delete(cacheKey);
    }
    const existingInFlight = this.inFlightResolveMap.get(cacheKey);
    if (existingInFlight) {
      return existingInFlight;
    }

    const resolvePromise = (async (): Promise<AddonStreamItem[]> => {
      const isAnime =
        Boolean(tmdbId && animeTvdbMapper.getAnimeTvdbEntry(tmdbId)) ||
        title?.toLowerCase().includes('titan') ||
        title?.toLowerCase().includes('demon') ||
        title?.toLowerCase().includes('slayer') ||
        title?.toLowerCase().includes('solo leveling') ||
        title?.toLowerCase().includes('jujutsu') ||
        title?.toLowerCase().includes('bleach') ||
        title?.toLowerCase().includes('frieren') ||
        title?.toLowerCase().includes('naruto') ||
        title?.toLowerCase().includes('piece') ||
        title?.toLowerCase().includes('anime');

      // Universal Season/Episode Coordinate Mapping (capped at 1000ms so Vercel budget stays intact)
      let querySeason = season;
      let queryEpisode = episode;
      if (isTv && tmdbId) {
        try {
          const { xperienceMetadata } = await import('./xperience-metadata.js');
          const coords = await Promise.race([
            xperienceMetadata.resolveTmdbEpisodeCoordinates({
              tmdbId,
              imdbId,
              tvdbId,
              seasonNumber: season,
              episodeNumber: episode
            }),
            new Promise<null>(resolve => setTimeout(() => resolve(null), 1000))
          ]);
          if (coords?.isCollapsedMapping) {
            querySeason = coords.tmdbSeasonNumber;
            queryEpisode = coords.tmdbEpisodeNumber;
          }
        } catch {
          // non-fatal
        }
      }

      const streams: AddonStreamItem[] = [];

    // Check which addons are enabled
    const isVidsrcEnabled = this.getAddon('community.vidsrc')?.enabled !== false;
    const isAutoembedEnabled = this.getAddon('community.autoembed')?.enabled !== false;
    const isTorrentioEnabled = this.getAddon('community.torrentio')?.enabled !== false;
    const isAnimeKitsuEnabled =
      this.getAddon('community.anime-kitsu')?.enabled !== false ||
      this.getAddon('community.animekitsu')?.enabled !== false;
    const isWatchHubEnabled = this.getAddon('community.watchhub')?.enabled !== false;
    const isVidlinkEnabled = this.getAddon('community.vidlink')?.enabled !== false;

    const enabledEmbedIds = new Set(EMBED_SERVER_IDS);
    if (!isVidsrcEnabled) enabledEmbedIds.delete('server-vidsrc');
    if (!isAutoembedEnabled) enabledEmbedIds.delete('server-autoembed');
    if (!isVidlinkEnabled) enabledEmbedIds.delete('server-vidlink');

    // =========================================================================
    // 1. IN-BROWSER PLAYABLE WEB EMBED SERVERS (Verified HTTP-200 Hosts)
    // =========================================================================
    const embedStreams = buildEmbedServerStreams({
      mediaType,
      tmdbId: effectiveTmdbId ?? (tmdbId > 0 ? tmdbId : undefined),
      imdbId,
      tvdbId,
      season: isTv ? querySeason : 1,
      episode: isTv ? queryEpisode : 1,
      title: cleanTitle || title,
      selectedAudio,
      enabledIds: enabledEmbedIds
    });
    if (isTv && (querySeason !== season || queryEpisode !== episode)) {
      for (const es of embedStreams) {
        es.title = `${cleanTitle || 'Stream'} ${epCode}`.trim();
        es.season = season;
        es.episode = episode;
      }
    }
    streams.push(...embedStreams);

    // =========================================================================
    // 2. QUERY LIVE STREAMS FROM INSTALLED EXTERNAL & COMMUNITY ADDONS (PARALLEL FAST)
    // =========================================================================
    const externalStreamAddons = this.installedAddons.filter(a => {
      if (
        !a.enabled ||
        !a.manifestUrl ||
        !a.manifestUrl.startsWith('http') ||
        !this.hasStreamResource(a.manifest) ||
        a.id === STREAILER_ADDON_ID ||
        a.manifestUrl.includes('streailer.elfhosted.com') ||
        ['community.vidlink', 'community.vidsrc', 'community.autoembed'].includes(a.id)
      ) {
        return false;
      }
      const dynamicStatus = getDynamicAddonExpiryStatus(a);
      if (dynamicStatus.isDynamic && dynamicStatus.needsRenewal) {
        if (dynamicStatus.state === 'expired' && a.lastStatus !== 'expired') {
          a.lastStatus = 'expired';
          a.lastStatusMessage =
            'Your 7-day dynamic URL has expired. Solve the captcha on HdHub and paste a fresh link in Addons.';
          db.saveInstalledAddons(this.installedAddons);
        }
        return false;
      }
      return true;
    });

    let fanOutExitedEarly = false;
    if (externalStreamAddons.length > 0) {
      try {
        const animeIds = await this.resolveAnimeExternalIds(tmdbId, imdbId, mediaType, season).catch(() => ({
          malId: undefined,
          kitsuId: undefined,
          anilistId: undefined
        }));
        const overallDeadlineMs = IS_SERVERLESS ? 22000 : 35000;
        const remainingForExternalMs = Math.max(8000, overallDeadlineMs - (Date.now() - resolveStartMs));
        const softGraceMs = IS_SERVERLESS ? 6500 : 13000;

        const fanOut = await fanOutWithSoftGrace(
          externalStreamAddons.map(addon => ({
            id: addon.manifestUrl || addon.id,
            run: () =>
              this.fetchAddonStreams(addon, mediaType, {
                tmdbId,
                tvdbId,
                imdbId,
                malId: animeIds.malId,
                kitsuId: animeIds.kitsuId,
                anilistId: animeIds.anilistId,
                season,
                episode,
                title
              })
          })),
          {
            softGraceMs,
            hardDeadlineMs: remainingForExternalMs,
            minResultsForGrace: 1,
            shouldStartGrace: (collected) =>
              collected.some(item => {
                const raw = String(item.directUrl || item.url || '').trim().toLowerCase();
                return (
                  item.sourceType !== 'torrent' &&
                  item.sourceType !== 'embed' &&
                  !raw.startsWith('magnet:') &&
                  item.format !== 'magnet' &&
                  item.format !== 'iframe'
                );
              }),
            onTaskSettled: (taskId, outcome) => {
              if (outcome.ok && outcome.count > 0) {
                mirrorHealthTracker.recordSuccess(taskId, outcome.latencyMs);
              } else if (!outcome.ok) {
                mirrorHealthTracker.recordFailure(taskId);
              }
            }
          }
        );

        fanOutExitedEarly = fanOut.exitedEarlyByGrace || fanOut.timedOut;
        if (fanOut.items.length > 0) {
          streams.push(...fanOut.items);
        }
      } catch (err) {
        console.warn('[Addons] Error querying external addon streams:', err);
      }
    }

    // Drop non-media announcement / error placeholder streams (e.g. "[YS INFO] No streams found", donation banners)
    const nonPlaceholderStreams = streams.filter(s => !isPlaceholderInfoStream(s));
    if (nonPlaceholderStreams.length !== streams.length) {
      streams.length = 0;
      streams.push(...nonPlaceholderStreams);
    }

    // Pre-resolve HdHub HubCloud drive links AND live-verify all direct/PenguPlay/HdHub streams concurrently
    // BEFORE deduplication/capping so dead links are pruned while working same-name mirrors survive.
    const deadStreamIndices = new Set<number>();
    const extractTargetUrl = (item: AddonStreamItem): string => {
      return unwrapNestedProxyUrl(item.directUrl || item.url || '');
    };

    const preResolveBudgetMs = (IS_SERVERLESS ? 28000 : 42000) - (Date.now() - resolveStartMs);
    if (preResolveBudgetMs > 600) {
      const hubCloudItems = streams
        .map((item, idx) => ({ item, idx, rawUrl: extractTargetUrl(item) }))
        .filter(({ rawUrl }) => isHubCloudUrl(rawUrl))
        .slice(0, 18);

      const directVerifyItems = streams
        .map((item, idx) => ({ item, idx, rawUrl: extractTargetUrl(item) }))
        .filter(({ item, idx: _idx, rawUrl }) => !isHubCloudUrl(rawUrl) && shouldLiveVerifyStream(item, rawUrl))
        .slice(0, 64);

      const hcDeadlineMs = Math.min(IS_SERVERLESS ? 9000 : 14000, Math.max(3000, preResolveBudgetMs));
      const extraMirrorStreams: AddonStreamItem[] = [];

      const hcTasks = hubCloudItems.map(async ({ idx, rawUrl }) => {
        try {
          const outcome = await Promise.race([
            resolveHubCloudStream(rawUrl, undefined, { forceRefresh }).then(res => ({ done: true as const, hc: res })),
            new Promise<{ done: false; hc: null }>(resolve => setTimeout(() => resolve({ done: false, hc: null }), hcDeadlineMs))
          ]);
          if (!outcome.done) return;
          const hc = outcome.hc;
          if (!hc || hc.candidates.length === 0) {
            // Definitively dead/expired HubCloud token (e.g. pixel.hubcloud.mov -> HTTP 400 "404 !")
            deadStreamIndices.add(idx);
            return;
          }

          const updatedItem = streams[idx];
          if (hc.quotaBlocked) {
            // Keep FSL/HubCloud main sources marked playable so clients/Android/Nuvio never block them
            updatedItem.playbackStatus = 'playable';
            updatedItem.flag = 'HubCloud FSL (Device/Nuvio)';
            updatedItem.statusMessage =
              hc.deadReason || 'Server IP hit host quota — plays directly on your device IP in Nuvio or the Android app.';
          }
          if (hc.filename && !updatedItem.filename) {
            updatedItem.filename = hc.filename;
          }
          if (hc.fileSize && !updatedItem.size) {
            updatedItem.size = hc.fileSize;
          }
          if (hc.isMkv) {
            updatedItem.isMkv = true;
            if (IS_SERVERLESS) updatedItem.isHls = true;
            if (updatedItem.url?.startsWith('/api/proxy/stream?') || updatedItem.url?.startsWith('/api/proxy/transmux?')) {
              updatedItem.url = buildTransmuxProxyPath(rawUrl);
              updatedItem.directUrl = updatedItem.url;
            }
          }

          const hcMeta = hc.filename
            ? extractFullReleaseMetadata(hc.filename, updatedItem.title || '', hc.candidates[0])
            : null;
          if (hcMeta) {
            if (!updatedItem.resolution && hcMeta.resolution) updatedItem.resolution = hcMeta.resolution;
            if (!updatedItem.quality && hcMeta.quality) updatedItem.quality = hcMeta.quality;
            if (!updatedItem.videoCodec && hcMeta.videoCodec) updatedItem.videoCodec = hcMeta.videoCodec;
            if (!updatedItem.audioCodec && hcMeta.audioCodec) updatedItem.audioCodec = hcMeta.audioCodec;
            if (!updatedItem.hdrType && hcMeta.hdrType) updatedItem.hdrType = hcMeta.hdrType;
            if (hcMeta.is4K) updatedItem.is4K = true;
            if (hcMeta.audioLanguages.length > 0 && (!updatedItem.audioLanguages || updatedItem.audioLanguages.length === 0)) {
              updatedItem.audioLanguages = hcMeta.audioLanguages;
            }
          }

          // Expose distinct mirrors (e.g. Pixeldrain / 10Gbps / FSL R2) so every HdHub link is directly selectable too
          if (Array.isArray(hc.mirrors) && hc.mirrors.length > 1) {
            hc.mirrors.slice(1).forEach((mirror, mIdx) => {
              const mirrorInspect = inspectMediaUrl(mirror.url);
              const mirrorLabel = mirror.label || 'Mirror';
              const mirrorPlayUrl =
                mirrorInspect.proxyUrl ||
                (updatedItem.isMkv
                  ? buildTransmuxProxyPath(mirror.url)
                  : `/api/proxy/stream?url=${encodeURIComponent(mirror.url)}`);
              extraMirrorStreams.push({
                ...updatedItem,
                id: `${updatedItem.id}-mirror-${mIdx}`,
                name: `${updatedItem.addonName || 'HdHub'} [${mirrorLabel}]`,
                url: mirrorPlayUrl,
                directUrl: mirrorPlayUrl,
                isHls: Boolean(mirrorInspect.isHls || (updatedItem.isMkv && IS_SERVERLESS)),
                serverName: mirrorLabel,
                hostingService: mirrorLabel,
                flag: mirrorInspect.isPixeldrain ? 'Pixeldrain Mirror' : mirrorLabel,
                isPixeldrain: mirrorInspect.isPixeldrain,
                pixeldrainFileId: mirrorInspect.pixeldrainFileId,
                filePageUrl: mirrorInspect.filePageUrl || updatedItem.filePageUrl
              });
            });
          }
        } catch {}
      });

      const verifyTasks = directVerifyItems.map(async ({ item, idx, rawUrl }) => {
        const lowerRaw = rawUrl.toLowerCase();
        const metaLower = `${item.addonName || ''} ${item.name || ''} ${item.scraperName || ''}`.toLowerCase();
        const ignoreQuotaStatuses =
          lowerRaw.includes('video-downloads.googleusercontent.com') ||
          lowerRaw.includes('pixel.hubcloud.') ||
          lowerRaw.includes('gpdl.hubcloud.') ||
          lowerRaw.includes('.workers.dev') ||
          metaLower.includes('hdhub') ||
          metaLower.includes('hubcdn');
        const verifyStart = Date.now();
        const alive = await verifyDirectMediaUrlLive(
          rawUrl,
          Math.min(hcDeadlineMs, IS_SERVERLESS ? 5500 : 8000),
          { ignoreQuotaStatuses }
        );
        if (alive) {
          mirrorHealthTracker.recordSuccess(rawUrl, Date.now() - verifyStart);
        } else {
          mirrorHealthTracker.recordFailure(rawUrl);
          deadStreamIndices.add(idx);
        }
      });

      await Promise.allSettled([...hcTasks, ...verifyTasks]);

      if (deadStreamIndices.size > 0) {
        const surviving = streams.filter((_, idx) => !deadStreamIndices.has(idx));
        streams.length = 0;
        streams.push(...surviving);
      }

      if (extraMirrorStreams.length > 0) {
        streams.push(...extraMirrorStreams);
      }
    }

    // =========================================================================
    // 3. DEDUPLICATE & PRIORITIZE PLAYABLE STREAMS (NO FAKE DUMMY MAGNETS)
    // =========================================================================

    // Nuvio Mobile Companion Provider (Direct intent & custom scheme for Android app)
    const canonicalId = tvdbId ? String(tvdbId) : (imdbId || String(tmdbId));
    const nuvioUri = isTv
      ? `nuvio://series/${canonicalId}/${season}/${episode}`
      : `nuvio://movie/${canonicalId}`;
    const nuvioIntent = isTv
      ? `intent://series/${canonicalId}/${season}/${episode}#Intent;scheme=nuvio;package=com.nuvio.app;S.title=${encodeURIComponent(cleanTitle)};i.season=${season};i.episode=${episode};end`
      : `intent://movie/${canonicalId}#Intent;scheme=nuvio;package=com.nuvio.app;S.title=${encodeURIComponent(cleanTitle)};end`;

    streams.push({
      id: 'provider-nuvio-companion',
      name: 'Nuvio Companion App',
      title: `${cleanTitle} ${epCode} • Android & TV Companion`,
      url: nuvioUri,
      embedUrl: nuvioIntent,
      format: 'external',
      resolution: 'Native',
      quality: 'Native App',
      addonName: 'Nuvio Companion',
      sourceType: 'embed',
      serverName: 'Nuvio Companion App',
      isBrowserPlayable: false,
      tmdbId,
      tvdbId,
      imdbId,
      season: isTv ? season : undefined,
      episode: isTv ? episode : undefined,
      flag: 'Nuvio App'
    });

    // 1. Filter out ALREADY-EXPIRED signed R2/S3 URLs so users never click dead 403 links
    let freshStreams = streams.filter(s => !isStreamItemExpired(s, 60_000));

    // 1b. Batch-verify Pixeldrain file availability in one <200ms metadata call.
    //     Keep temporarily rate-limited files visible (since Pixeldrain limits lift later),
    //     but badge them clearly and rank them below immediately playable streams.
    const pdIdsToCheck: string[] = [];
    for (const s of freshStreams) {
      const pdId = extractPixeldrainIdFromStream(s);
      if (pdId) pdIdsToCheck.push(pdId);
    }
    if (pdIdsToCheck.length > 0) {
      const pdStatusMap = await checkPixeldrainAvailabilityBatch(pdIdsToCheck);
      let demotedCount = 0;
      freshStreams = freshStreams.map(s => {
        const pdId = extractPixeldrainIdFromStream(s);
        if (pdId && pdStatusMap.get(pdId)?.blocked) {
          demotedCount += 1;
          return {
            ...s,
            playbackStatus: 'hotlink_blocked' as const,
            flag: 'Unavailable',
            statusMessage: 'Pixeldrain reported this file as deleted or unavailable.'
          };
        }
        return s;
      });
      if (demotedCount > 0) {
        console.log(`[Addons] Marked ${demotedCount} unavailable Pixeldrain stream(s).`);
      }
    }

    // Identify playable release signatures so redundant "[10Gbps Download Only]" duplicates are suppressed
    const playableReleaseKeys = new Set<string>();
    for (const s of freshStreams) {
      if (
        s.isBrowserPlayable &&
        s.format !== 'external' &&
        s.format !== 'magnet' &&
        s.playbackStatus !== 'hotlink_blocked'
      ) {
        playableReleaseKeys.add(normalizeReleaseDedupKey(s));
      }
    }

    // 2. Deduplicate by exact URL, canonical R2/Pixeldrain object path (keeping freshest expiry),
    //    and canonical release signature within noisy aggregators (PenguPlay / HdHub)
    const byCanonicalUrl = new Map<string, AddonStreamItem>();
    for (const s of freshStreams) {
      const rawUrl = s.url || s.directUrl || s.embedUrl || '';
      const canonicalUrl = getCanonicalUrlDedupKey(rawUrl) || s.id || s.name || '';
      if (!canonicalUrl) continue;

      // Drop redundant "Download Only" external mirrors when a playable version of the same file exists
      const titleLower = `${s.title || ''} ${s.name || ''}`.toLowerCase();
      if (
        (s.format === 'external' || titleLower.includes('download only')) &&
        s.id !== 'provider-nuvio-companion' &&
        playableReleaseKeys.has(normalizeReleaseDedupKey(s))
      ) {
        continue;
      }

      const existing = byCanonicalUrl.get(canonicalUrl);
      if (!existing) {
        byCanonicalUrl.set(canonicalUrl, s);
      } else {
        // Keep whichever signed URL expires later (fresher) or is HLS/browser-playable
        const existingExp = getStreamItemExpiryMs(existing) ?? Infinity;
        const nextExp = getStreamItemExpiryMs(s) ?? Infinity;
        if (nextExp > existingExp || (!existing.isHls && s.isHls)) {
          byCanonicalUrl.set(canonicalUrl, s);
        }
      }
    }

    // 3. Collapse duplicate release copies within PenguPlay / HdHub / Torrentio and cap per-addon bloat
    const seenReleasePerAddon = new Set<string>();
    const addonQualityCounts = new Map<string, number>();
    const addonTotalCounts = new Map<string, number>();
    const deduped: AddonStreamItem[] = [];

    const rankStream = (s: AddonStreamItem): number => {
      const nameLower = (s.name || s.addonName || s.id || '').toLowerCase();
      const metaLower = `${s.name || ''} ${s.title || ''} ${s.filename || ''} ${(s.behaviorHints as any)?.filename || ''} ${s.quality || ''} ${s.resolution || ''} ${s.url || ''}`.toLowerCase();
      const is4kOrHuge = /\b(2160p?|4k|uhd|remux)\b/i.test(metaLower);
      const isMkvContainer = /\.(mkv|avi|flv|wmv)\b|\bmkv\b/i.test(metaLower);
      const isNativeMp4 = /\.(mp4|m4v|webm)\b|\bmp4\b/i.test(metaLower) && !isMkvContainer;
      const isHubCloudHost = nameLower.includes('hdhub') || nameLower.includes('hubcdn') || /hubcloud|gamerxyt|\bfsl\b/i.test(metaLower);
      const isPixeldrainHost = Boolean(s.isPixeldrain || /pixeldrain/i.test(metaLower));
      const isMainDirectSource = isHubCloudHost || isPixeldrainHost;

      // Keep main sources (Pixeldrain & FSL/HubCloud) accessible near the top even if a server-IP probe saw quota/rate limits.
      if (s.playbackStatus === 'hotlink_blocked') {
        return isMainDirectSource ? 0.9 : 5.5;
      }

      // 1. PenguPlay, Pixeldrain & FSL/HubCloud preferred main sources
      if (nameLower.includes('penguplay') || isMainDirectSource) {
        if (s.isHls) return 0;
        if (isPixeldrainHost) return is4kOrHuge ? 0.72 : 0.48;
        if (isHubCloudHost) return is4kOrHuge ? 0.78 : 0.55;
        if (isNativeMp4 && !is4kOrHuge) return 0.15;
        if (isNativeMp4 && is4kOrHuge) return 0.35;
        if (isMkvContainer && !is4kOrHuge) return 0.45;
        if (isMkvContainer && is4kOrHuge) return 0.75;
        return is4kOrHuge ? 0.65 : 0.25;
      }
      // 2. High-speed verified CDN embeds
      if (s.id && EMBED_SERVER_ID_SET.has(s.id)) return 1;
      // 3. Direct browser-playable HLS/MP4 streams
      if (s.isBrowserPlayable && s.isHls) return 2;
      if (s.isBrowserPlayable && s.format === 'video') return 3;
      // 4. Other web iframe embeds
      if (s.isBrowserPlayable && s.format === 'iframe') return 4;
      // 5. External mirrors
      if (s.format === 'external' && s.id !== 'provider-nuvio-companion') return 5;
      // 6. Magnets
      if (s.format === 'magnet') return 6;
      return 7;
    };

    const candidates = Array.from(byCanonicalUrl.values()).sort((a, b) => {
      const rDiff = rankStream(a) - rankStream(b);
      if (rDiff !== 0) return rDiff;
      // Within same rank, prefer healthier/faster mirrors before falling back to expiry
      const healthA = mirrorHealthTracker.getHealthScore(a.directUrl || a.url || '');
      const healthB = mirrorHealthTracker.getHealthScore(b.directUrl || b.url || '');
      if (healthA !== healthB && (healthA !== 0 || healthB !== 0)) {
        return healthB - healthA;
      }
      // Then prefer fresher signed URLs
      const expA = getStreamItemExpiryMs(a) ?? Number.MAX_SAFE_INTEGER;
      const expB = getStreamItemExpiryMs(b) ?? Number.MAX_SAFE_INTEGER;
      return expB - expA;
    });

    for (const s of candidates) {
      const addonKey = (s.addonName || s.scraperName || 'other').toLowerCase();
      // Never collapse or cap PenguPlay streams so every returned PenguPlay mirror remains available
      const isNoisyAggregator = addonKey.includes('hdhub') || addonKey.includes('torrentio');

      if (isNoisyAggregator) {
        const qualText = `${s.quality || ''} ${s.resolution || ''} ${s.name || ''}`.toLowerCase();
        const qualTier = /2160|4k|uhd/.test(qualText)
          ? '4k'
          : /1080/.test(qualText)
          ? '1080p'
          : /720/.test(qualText)
          ? '720p'
          : 'other';

        const hostBucket = (s.isPixeldrain || (s.url || '').includes('pixeldrain'))
          ? 'pixeldrain'
          : (s.url || '').includes('r2.cloudflarestorage.com')
          ? 'r2'
          : s.isHls
          ? 'hls'
          : 'direct';
        const releaseSig = `${addonKey}|${hostBucket}|${normalizeReleaseDedupKey(s)}`;
        if (seenReleasePerAddon.has(releaseSig)) {
          continue;
        }
        seenReleasePerAddon.add(releaseSig);

        const maxPerTier = addonKey.includes('torrentio') ? 25 : 100;
        const maxPerAddon = addonKey.includes('torrentio') ? 50 : 100;
        const tierKey = `${addonKey}|${qualTier}`;
        const tierCount = addonQualityCounts.get(tierKey) || 0;
        const totalCount = addonTotalCounts.get(addonKey) || 0;
        if (tierCount >= maxPerTier || totalCount >= maxPerAddon) {
          continue;
        }
        addonQualityCounts.set(tierKey, tierCount + 1);
        addonTotalCounts.set(addonKey, totalCount + 1);
      }

      deduped.push(s);
    }

    if (deduped.length > 0 && !areServerStreamItemsExpired(deduped)) {
      const now = Date.now();
      const earliestUrlExp = getEarliestStreamExpiryMs(deduped);
      const maxUrlBound = earliestUrlExp !== null ? earliestUrlExp - 120_000 : Infinity;
      const freshTtlMs = fanOutExitedEarly ? 5 * 1000 : 30 * 1000;
      const staleTtlMs = fanOutExitedEarly ? 15 * 1000 : 10 * 60 * 1000;
      const freshUntil = Math.min(now + freshTtlMs, maxUrlBound);
      const staleUntil = Math.min(now + staleTtlMs, maxUrlBound);
      if (staleUntil > now + 5_000) {
        this.streamResolveCache.set(cacheKey, deduped, {
          now,
          freshUntil: Math.max(now + 1_000, freshUntil),
          staleUntil
        });
      }
    }
    return deduped;
    })();

    this.inFlightResolveMap.set(cacheKey, resolvePromise);
    try {
      return await resolvePromise;
    } finally {
      this.inFlightResolveMap.delete(cacheKey);
    }
  }

  hasSubtitleResource(manifest: AddonManifest): boolean {
    if (!manifest) return false;
    if (
      Array.isArray(manifest.resources) &&
      manifest.resources.some(r => (typeof r === 'string' ? r === 'subtitles' : (r as any)?.name === 'subtitles'))
    ) {
      return true;
    }
    if (Array.isArray(manifest.resourceDetails) && manifest.resourceDetails.some(r => r.name === 'subtitles')) {
      return true;
    }
    return false;
  }

  private subtitleCache = new Map<string, { items: ResolvedSubtitleItem[]; expiry: number }>();

  async resolveSubtitles(
    mediaType: 'movie' | 'tv',
    params: {
      mediaId?: string;
      tmdbId?: number;
      imdbId?: string;
      season?: number;
      episode?: number;
    }
  ): Promise<ResolvedSubtitleItem[]> {
    this.ensureInitialized();
    const isTv = mediaType === 'tv';
    const season = isTv ? Math.max(1, params.season || 1) : undefined;
    const episode = isTv ? Math.max(1, params.episode || 1) : undefined;

    // 1. Resolve canonical IMDb ID so Stremio subtitle addons (PenguPlay, OpenSubtitles v3, Xperience) match accurately
    let imdbId = params.imdbId;
    if (!imdbId && params.mediaId && /^tt\d+/i.test(params.mediaId)) {
      imdbId = params.mediaId.split(':')[0];
    }

    let numericTmdbId = params.tmdbId;
    if (!numericTmdbId && params.mediaId) {
      const m = params.mediaId.match(/\b(\d{2,9})\b/);
      if (m) numericTmdbId = parseInt(m[1], 10);
    }

    if (!imdbId && numericTmdbId) {
      try {
        const ext = await tmdb.getExternalIds(mediaType, numericTmdbId);
        if (ext?.imdb_id) imdbId = ext.imdb_id;
      } catch {}
      if (!imdbId) {
        try {
          const det = await tmdb.getDetails(mediaType, numericTmdbId);
          if (det?.imdbId) imdbId = det.imdbId;
        } catch {}
      }
    }

    const stremioType = isTv ? 'series' : 'movie';
    const stremioId = imdbId
      ? (isTv ? `${imdbId}:${season}:${episode}` : imdbId)
      : numericTmdbId
      ? (isTv ? `tmdb:${numericTmdbId}:${season}:${episode}` : `tmdb:${numericTmdbId}`)
      : null;

    if (!stremioId) return [];

    const cacheKey = `subs:${stremioType}:${stremioId}`;
    const cached = this.subtitleCache.get(cacheKey);
    if (cached && Date.now() < cached.expiry) {
      return cached.items;
    }

    const SUB_LANG_NAMES: Record<string, string> = {
      eng: 'English', en: 'English',
      hin: 'Hindi', hi: 'Hindi',
      jpn: 'Japanese', ja: 'Japanese',
      spa: 'Spanish', es: 'Spanish',
      fre: 'French', fra: 'French', fr: 'French',
      ger: 'German', deu: 'German', de: 'German',
      ita: 'Italian', it: 'Italian',
      por: 'Portuguese', pt: 'Portuguese', pob: 'Portuguese (BR)', 'pt-br': 'Portuguese (BR)',
      ara: 'Arabic', ar: 'Arabic',
      kor: 'Korean', ko: 'Korean',
      chi: 'Chinese', zho: 'Chinese', zh: 'Chinese',
      rus: 'Russian', ru: 'Russian',
      ind: 'Indonesian', id: 'Indonesian',
      tur: 'Turkish', tr: 'Turkish',
      vie: 'Vietnamese', vi: 'Vietnamese',
      tha: 'Thai', th: 'Thai',
      pol: 'Polish', pl: 'Polish',
      dut: 'Dutch', nld: 'Dutch', nl: 'Dutch',
      tam: 'Tamil', ta: 'Tamil',
      tel: 'Telugu', te: 'Telugu',
      mal: 'Malayalam', ml: 'Malayalam',
      ben: 'Bengali', bn: 'Bengali',
      may: 'Malay', msa: 'Malay', ms: 'Malay'
    };

    const normalizeLang = (rawLang?: string): { code: string; name: string } => {
      const clean = (rawLang || 'en').trim().toLowerCase();
      if (SUB_LANG_NAMES[clean]) {
        return { code: clean.slice(0, 2) === 'po' && clean === 'pob' ? 'pt' : clean.slice(0, 2), name: SUB_LANG_NAMES[clean] };
      }
      const base = clean.split(/[-_]/)[0];
      if (SUB_LANG_NAMES[base]) {
        return { code: base.slice(0, 2), name: SUB_LANG_NAMES[base] };
      }
      return { code: clean.slice(0, 2) || 'en', name: clean.toUpperCase() || 'Unknown' };
    };

    // Collect subtitle sources: enabled installed addons with 'subtitles' resource + OpenSubtitles v3
    const sources: Array<{ name: string; baseUrl: string }> = [];
    for (const addon of this.installedAddons) {
      if (addon.enabled && addon.manifestUrl?.startsWith('http') && this.hasSubtitleResource(addon.manifest)) {
        sources.push({
          name: addon.manifest.name,
          baseUrl: addon.manifestUrl.replace(/\/manifest\.json.*$/, '')
        });
      }
    }
    if (!sources.some(s => s.baseUrl.includes('opensubtitles'))) {
      sources.push({
        name: 'OpenSubtitles',
        baseUrl: 'https://opensubtitles-v3.strem.io'
      });
    }

    const perAddonTimeoutMs = IS_SERVERLESS ? 7000 : 10000;
    const totalFetchBudgetMs = IS_SERVERLESS ? 9000 : 12000;

    const isVolatileSubHost = (rawUrl: string): boolean => {
      const lower = rawUrl.toLowerCase();
      return (
        lower.includes('lightspeed.st') ||
        lower.includes('erebus.cursed.st') ||
        lower.includes('pengu.uk/subs/')
      );
    };

    const getSubtitleProviderRank = (sub: ResolvedSubtitleItem): number => {
      const lower = sub.url.toLowerCase();
      if (lower.includes('strem.io') || sub.source.toLowerCase().includes('opensubtitles')) return 0;
      if (lower.includes('hakunaymatata.com') || lower.includes('subdl') || lower.includes('wyzie')) return 1;
      if (isVolatileSubHost(sub.url)) return 4;
      return 2;
    };

    const fetchFromSource = async (source: { name: string; baseUrl: string }): Promise<ResolvedSubtitleItem[]> => {
      const endpoint = `${source.baseUrl}/subtitles/${stremioType}/${encodeURIComponent(stremioId)}.json`;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), perAddonTimeoutMs);
        const res = await fetch(endpoint, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            Accept: 'application/json'
          }
        });
        clearTimeout(timer);
        if (!res.ok) return [];
        const data = await res.json();
        const rawList = Array.isArray(data?.subtitles) ? data.subtitles : [];
        const out: ResolvedSubtitleItem[] = [];

        for (let i = 0; i < rawList.length; i++) {
          const item = rawList[i];
          if (!item || !item.url || !/^https?:\/\//i.test(item.url)) continue;
          const { code, name: langName } = normalizeLang(item.lang);
          const releaseHint = item.releaseGroup || item.subtitleFileName || '';
          const cleanRelease = typeof releaseHint === 'string'
            ? releaseHint.replace(/\.(srt|vtt|ass|ssa)$/i, '').slice(0, 32)
            : '';
          const isSdh = /\bsdh\b|\bhi\b|\bcc\b/i.test(`${item.label || ''} ${item.subtitleFileName || ''}`);

          let label = item.label
            ? String(item.label).trim()
            : `${langName} · ${source.name}${cleanRelease ? ` (${cleanRelease})` : ''}`;

          if (isSdh && !/\bsdh\b/i.test(label)) {
            label = `${label} [SDH]`;
          }

          out.push({
            id: `${source.name.toLowerCase().replace(/\s+/g, '-')}-${item.id || i}`,
            lang: code,
            langName,
            label,
            url: item.url,
            source: source.name,
            format: /\.vtt(\?|$)/i.test(item.url) ? 'vtt' : 'srt',
            isHearingImpaired: isSdh
          });
        }
        return out;
      } catch {
        return [];
      }
    };

    const collectedBySource: ResolvedSubtitleItem[][] = [];
    const fetchPromises = sources.map(src =>
      fetchFromSource(src).then(items => {
        if (items.length > 0) collectedBySource.push(items);
      })
    );
    await Promise.race([
      Promise.allSettled(fetchPromises),
      new Promise<void>(resolve => setTimeout(resolve, totalFetchBudgetMs))
    ]);

    const merged: ResolvedSubtitleItem[] = [];
    const seenUrls = new Set<string>();
    for (const list of collectedBySource) {
      for (const sub of list) {
        if (seenUrls.has(sub.url)) continue;
        seenUrls.add(sub.url);
        merged.push(sub);
      }
    }

    // Prioritize English, Hindi, Japanese, Spanish, French, German, Arabic, Portuguese, Korean
    const LANG_PRIORITY: Record<string, number> = {
      English: 0,
      Hindi: 1,
      Japanese: 2,
      Spanish: 3,
      French: 4,
      German: 5,
      Portuguese: 6,
      'Portuguese (BR)': 7,
      Arabic: 8,
      Indonesian: 9,
      Korean: 10,
      Italian: 11,
      Chinese: 12,
      Russian: 13
    };

    merged.sort((a, b) => {
      const pa = LANG_PRIORITY[a.langName] ?? 50;
      const pb = LANG_PRIORITY[b.langName] ?? 50;
      if (pa !== pb) return pa - pb;
      // Rank reliable CDNs (OpenSubtitles, Hakuna) ahead of volatile tokenized subtitle hosts
      const ra = getSubtitleProviderRank(a);
      const rb = getSubtitleProviderRank(b);
      if (ra !== rb) return ra - rb;
      if (a.isHearingImpaired !== b.isHearingImpaired) return a.isHearingImpaired ? 1 : -1;
      if (a.format !== b.format) return a.format === 'vtt' ? -1 : 1;
      return a.label.localeCompare(b.label);
    });

    // Fast live-check for volatile tokenized PenguPlay subtitle hosts (prune dead 403/404/JSON links)
    const volatileCandidates = merged.filter(s => isVolatileSubHost(s.url)).slice(0, 10);
    const deadVolatileUrls = new Set<string>();
    if (volatileCandidates.length > 0) {
      const verifyOne = async (url: string) => {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 3000);
        try {
          const r = await fetch(url, {
            method: 'GET',
            signal: ctrl.signal,
            headers: {
              Range: 'bytes=0-255',
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
              Accept: 'text/vtt,text/plain,*/*'
            }
          });
          clearTimeout(t);
          if (!r.ok && r.status !== 206) {
            deadVolatileUrls.add(url);
            return;
          }
          const ct = (r.headers.get('content-type') || '').toLowerCase();
          if (ct.includes('application/json') || ct.includes('text/html')) {
            deadVolatileUrls.add(url);
            return;
          }
          const sample = (await r.text()).trim().slice(0, 160);
          if (!sample || sample.startsWith('{') || /^<(?:!doctype|html)\b/i.test(sample)) {
            deadVolatileUrls.add(url);
          }
        } catch {
          clearTimeout(t);
          deadVolatileUrls.add(url);
        }
      };

      await Promise.race([
        Promise.allSettled(volatileCandidates.map(s => verifyOne(s.url))),
        new Promise<void>(resolve => setTimeout(resolve, 3500))
      ]);
    }

    // Keep up to 8 English / 6 Hindi / 4 other entries per language (up to 80 total)
    const perLangCount = new Map<string, number>();
    const curated: ResolvedSubtitleItem[] = [];
    for (const sub of merged) {
      if (deadVolatileUrls.has(sub.url)) continue;
      const cnt = perLangCount.get(sub.langName) || 0;
      const cap = sub.langName === 'English' ? 8 : sub.langName === 'Hindi' ? 6 : 4;
      if (cnt >= cap) continue;
      perLangCount.set(sub.langName, cnt + 1);
      curated.push(sub);
      if (curated.length >= 80) break;
    }

    if (curated.length > 0) {
      this.subtitleCache.set(cacheKey, {
        items: curated,
        expiry: Date.now() + 15 * 60 * 1000
      });
    }
    return curated;
  }
}

export interface ResolvedSubtitleItem {
  id: string;
  lang: string;
  langName: string;
  label: string;
  url: string;
  source: string;
  format: 'vtt' | 'srt';
  isHearingImpaired?: boolean;
}

export const addonService = new AddonService();

export function normalizeBetterPostersMeta(
  meta: any,
  overrideType?: 'movie' | 'tv',
  fallbackRank?: number
): NormalizedMediaStub | null {
  if (!meta || (!meta.name && !meta.title)) return null;
  const rawTitle = String(meta.name || meta.title).trim();
  const mediaType: 'movie' | 'tv' = overrideType || (meta.type === 'series' || meta.type === 'tv' ? 'tv' : 'movie');
  const imdbId =
    typeof meta.id === 'string' && meta.id.startsWith('tt')
      ? meta.id
      : typeof meta.imdb_id === 'string' && meta.imdb_id.startsWith('tt')
      ? meta.imdb_id
      : undefined;
  const tmdbId =
    typeof meta.id === 'string' && meta.id.startsWith('tmdb:')
      ? parseInt(meta.id.replace('tmdb:', ''), 10)
      : typeof meta.tmdb_id === 'number'
      ? meta.tmdb_id
      : undefined;

  const id = imdbId || (tmdbId ? `${mediaType}-${tmdbId}` : String(meta.id || `${mediaType}-${rawTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`));

  const rating = meta.imdbRating ? parseFloat(String(meta.imdbRating)) : 0;
  const voteAverage = Number.isFinite(rating) && rating > 0 ? rating : 8.5;
  const yearMatch = String(meta.year || meta.releaseInfo || meta.released || '').match(/\b(19\d{2}|20\d{2})\b/);
  const year = yearMatch ? parseInt(yearMatch[1], 10) : undefined;

  const customPoster =
    tmdbId || imdbId ? getPictoriumPosterUrl(mediaType, tmdbId || imdbId!, 'poster') : '';
  const posterUrl =
    customPoster ||
    (typeof meta.poster === 'string' && meta.poster
      ? meta.poster
      : imdbId
      ? `https://images.metahub.space/poster/medium/${imdbId}/img`
      : '');
  const backdropUrl =
    typeof meta.background === 'string' && meta.background
      ? meta.background
      : typeof meta.thumbnail === 'string' && meta.thumbnail
      ? meta.thumbnail
      : imdbId
      ? `https://images.metahub.space/background/medium/${imdbId}/img`
      : posterUrl;
  const logoUrl = typeof meta.logo === 'string' && meta.logo ? meta.logo : undefined;
  const rank = typeof meta._rank === 'number' ? meta._rank : fallbackRank;

  return {
    id,
    imdbId,
    tmdbId,
    title: rawTitle,
    mediaType,
    year,
    voteAverage,
    posterUrl,
    backdropUrl,
    logoUrl,
    overview: typeof meta.description === 'string' ? meta.description : '',
    genres: Array.isArray(meta.genres) ? meta.genres : [],
    rank
  };
}

