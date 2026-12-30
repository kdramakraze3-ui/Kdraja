export interface PixeldrainResolveResult {
  fileId: string;
  filename?: string;
  mimeType?: string;
  size?: number;
  isMkv: boolean;
  hasUnsafeAudio: boolean;
  hasHevc: boolean;
  needsTransmux: boolean;
  availability?: string;
  availabilityMessage?: string;
  isRateLimited: boolean;
  hotlinkBlocked: boolean;
  isNotFound: boolean;
  canDownload: boolean;
  allowVideoPlayer: boolean;
  canTransmux: boolean;
  downloadSpeedLimit?: number;
  directUrl?: string;
  proxyUrl?: string;
  transmuxUrl?: string;
  mp4TransmuxUrl?: string;
  pageUrl: string;
  statusMessage: string;
  resolvedFrom: 'client' | 'server';
}

const CLIENT_PD_CACHE_TTL_MS = 60_000;
const clientPdCache = new Map<string, { expiry: number; data: PixeldrainResolveResult }>();
const clientPdInflight = new Map<string, Promise<PixeldrainResolveResult | null>>();

function cleanPixeldrainId(fileId: string): string {
  return String(fileId || '').trim().replace(/\.[a-z0-9]{2,5}$/i, '');
}

function classifyPixeldrainMeta(filename?: string, mimeType?: string) {
  const metaText = `${filename || ''} ${mimeType || ''}`.toLowerCase();
  const isMkv =
    /matroska|x-msvideo|x-flv|mp2t|x-ms-wmv/i.test(metaText) ||
    /\.(?:mkv|avi|flv|ts|m2ts|mts|wmv|vob|mpg|mpeg|3gp|rmvb|asf)$/i.test(filename || '');
  const hasUnsafeAudio = /(?:^|[\s._\-\[\]()/|,])(?:dd\+[\d.]*|ddp[\d.]*|dd[\s._-]*[257](?:\.[01])?|e-?ac-?3|ec-?3|ac-?3|ac-?4|dts(?:-?hd)?(?:\s*ma)?|true-?hd|mlpa?|dolby[\s._-]*(?:digital(?:\s*plus)?|atmos|truehd|audio)|atmos)(?=$|[\s._\-\[\]()/|,])/i.test(
    metaText
  );
  const hasDolbyVision = /(?:^|[\s._\-\[\]()/|,])(?:dovi|dolby[\s._-]*vision|dvhe|dvh1|dv[\s._-]*(?:hdr|p[578]))(?=$|[\s._\-\[\]()/|,])/i.test(
    metaText
  );
  const hasHevc = hasDolbyVision || /\b(x265|hevc|h\.?265|10bit|10-bit)\b/i.test(metaText);
  const needsTransmux = isMkv || hasUnsafeAudio || hasHevc || hasDolbyVision;
  return { isMkv, hasUnsafeAudio, hasHevc, needsTransmux };
}

/**
 * Browser-first Pixeldrain metadata resolver mirroring native Nuvio's direct-client model:
 * Pixeldrain returns `Access-Control-Allow-Origin: *` on `/api/file/<id>/info`, so we query
 * from the user's own IP with `referrerPolicy: 'no-referrer'` first (avoiding shared server
 * IP rate limits and hotlink Referer leakage). We only fall back to the backend `/resolve`
 * endpoint when the file needs server-side FFmpeg transmuxing or the browser fetch fails.
 */
export async function resolvePixeldrainInfo(
  rawFileId: string,
  serverFetch: (input: string, init?: RequestInit) => Promise<Response> = fetch,
  options?: { priority?: RequestPriority; skipCache?: boolean }
): Promise<PixeldrainResolveResult | null> {
  const fileId = cleanPixeldrainId(rawFileId);
  if (!fileId || ['api', 'file', 'u', 'd', 's', 'list'].includes(fileId.toLowerCase())) {
    return null;
  }

  const now = Date.now();
  if (!options?.skipCache) {
    const cached = clientPdCache.get(fileId);
    if (cached && cached.expiry > now) {
      return cached.data;
    }
    const inflight = clientPdInflight.get(fileId);
    if (inflight) return inflight;
  }

  const task = (async (): Promise<PixeldrainResolveResult | null> => {
    const pageUrl = `https://pixeldrain.com/u/${fileId}`;
    const canonicalDirectUrl = `https://pixeldrain.com/api/file/${fileId}`;
    const proxyUrl = `/api/proxy/pixeldrain/${fileId}`;

    // 1. Direct browser-side metadata check (user's own IP, no Referer)
    let clientResult: PixeldrainResolveResult | null = null;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      const infoRes = await fetch(`https://pixeldrain.com/api/file/${encodeURIComponent(fileId)}/info`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
        ...(options?.priority ? { priority: options.priority } : {})
      } as RequestInit);
      clearTimeout(timer);

      if (infoRes.status === 404) {
        clientResult = {
          fileId,
          isMkv: false,
          hasUnsafeAudio: false,
          hasHevc: false,
          needsTransmux: false,
          availability: 'file_not_found',
          availabilityMessage: 'This Pixeldrain file was not found or has been deleted.',
          isRateLimited: false,
          hotlinkBlocked: false,
          isNotFound: true,
          canDownload: false,
          allowVideoPlayer: false,
          canTransmux: false,
          pageUrl,
          statusMessage: 'This Pixeldrain file was not found or has been deleted.',
          resolvedFrom: 'client'
        };
      } else if (infoRes.ok) {
        const info = await infoRes.json();
        const filename = info.name || undefined;
        const mimeType = info.mime_type || undefined;
        const size = typeof info.size === 'number' ? info.size : undefined;
        const availability = String(info.availability || '').trim();
        const availabilityMessage = String(info.availability_message || '').trim();
        const downloadSpeedLimit = typeof info.download_speed_limit === 'number' ? info.download_speed_limit : undefined;
        const isRateLimited = info.success === false || /rate_limited|captcha|hotlink/i.test(availability);
        const canDownload = info.can_download !== false;
        const allowVideoPlayer = !isRateLimited && info.allow_video_player !== false;
        const { isMkv, hasUnsafeAudio, hasHevc, needsTransmux } = classifyPixeldrainMeta(filename, mimeType);

        if (isRateLimited) {
          clientResult = {
            fileId,
            filename,
            mimeType,
            size,
            isMkv,
            hasUnsafeAudio,
            hasHevc,
            needsTransmux,
            availability,
            availabilityMessage,
            isRateLimited: true,
            hotlinkBlocked: false,
            isNotFound: false,
            canDownload,
            allowVideoPlayer: true,
            canTransmux: true,
            downloadSpeedLimit,
            directUrl: !needsTransmux ? canonicalDirectUrl : undefined,
            proxyUrl,
            transmuxUrl: needsTransmux ? `/api/proxy/transmux-hls/playlist.m3u8?url=${encodeURIComponent(proxyUrl)}` : undefined,
            mp4TransmuxUrl: needsTransmux ? `/api/proxy/transmux?url=${encodeURIComponent(proxyUrl)}` : undefined,
            pageUrl,
            statusMessage:
              availabilityMessage ||
              'Pixeldrain reported a rate limit — attempting playback directly on your device.',
            resolvedFrom: 'client'
          };
        } else if (!needsTransmux) {
          // Browser-native MP4/WebM/AAC/H.264 — play directly from user's own IP with no-referrer!
          clientResult = {
            fileId,
            filename,
            mimeType,
            size,
            isMkv,
            hasUnsafeAudio,
            hasHevc,
            needsTransmux: false,
            availability,
            availabilityMessage,
            isRateLimited: false,
            hotlinkBlocked: false,
            isNotFound: false,
            canDownload,
            allowVideoPlayer,
            canTransmux: true,
            downloadSpeedLimit,
            directUrl: canonicalDirectUrl,
            proxyUrl,
            pageUrl,
            statusMessage: 'Resolved directly from Pixeldrain on your device.',
            resolvedFrom: 'client'
          };
        } else {
          // Unblocked file that needs MKV/HEVC/surround-audio transmuxing -> query backend for FFmpeg availability
          clientResult = {
            fileId,
            filename,
            mimeType,
            size,
            isMkv,
            hasUnsafeAudio,
            hasHevc,
            needsTransmux: true,
            availability,
            availabilityMessage,
            isRateLimited: false,
            hotlinkBlocked: false,
            isNotFound: false,
            canDownload,
            allowVideoPlayer,
            canTransmux: true,
            downloadSpeedLimit,
            proxyUrl,
            transmuxUrl: `/api/proxy/transmux-hls/playlist.m3u8?url=${encodeURIComponent(proxyUrl)}`,
            mp4TransmuxUrl: `/api/proxy/transmux?url=${encodeURIComponent(proxyUrl)}`,
            pageUrl,
            statusMessage: 'Resolved via Pineapple transmux pipeline for browser video/audio compatibility.',
            resolvedFrom: 'client'
          };
        }
      }
    } catch {
      // Browser fetch blocked or timed out — fall back to backend resolver
    }

    // Return immediately if blocked, not found, or directly playable browser-native media
    if (clientResult && (clientResult.isRateLimited || clientResult.isNotFound || !clientResult.needsTransmux)) {
      if (clientPdCache.size > 200) {
        const oldest = clientPdCache.keys().next().value;
        if (oldest) clientPdCache.delete(oldest);
      }
      clientPdCache.set(fileId, { expiry: Date.now() + CLIENT_PD_CACHE_TTL_MS, data: clientResult });
      return clientResult;
    }

    // 2. Backend fallback (for FFmpeg `canTransmux` verification or when browser fetch failed)
    try {
      const serverRes = await serverFetch(`/api/proxy/pixeldrain/${encodeURIComponent(fileId)}/resolve`, {
        ...(options?.priority ? { priority: options.priority } : {})
      } as RequestInit);
      if (serverRes.ok) {
        const s = await serverRes.json();
        const isRateLimited = Boolean(s.isRateLimited || s.hotlinkBlocked);
        const isNotFound = Boolean(s.isNotFound);
        const needsTransmux = Boolean(s.needsTransmux || clientResult?.needsTransmux);
        const merged: PixeldrainResolveResult = {
          fileId,
          filename: s.filename || clientResult?.filename,
          mimeType: s.mimeType || clientResult?.mimeType,
          size: typeof s.size === 'number' ? s.size : clientResult?.size,
          isMkv: Boolean(s.isMkv || clientResult?.isMkv),
          hasUnsafeAudio: Boolean(s.hasUnsafeAudio || clientResult?.hasUnsafeAudio),
          hasHevc: Boolean(s.hasHevc || clientResult?.hasHevc),
          needsTransmux,
          availability: s.availability || clientResult?.availability,
          availabilityMessage: s.availabilityMessage || clientResult?.availabilityMessage,
          isRateLimited,
          hotlinkBlocked: false,
          isNotFound,
          canDownload: s.canDownload !== false,
          allowVideoPlayer: !isNotFound && s.allowVideoPlayer !== false,
          canTransmux: !isNotFound && (Boolean(s.canTransmux) || Boolean(clientResult?.canTransmux)),
          downloadSpeedLimit: clientResult?.downloadSpeedLimit,
          directUrl: !isNotFound && !needsTransmux ? canonicalDirectUrl : undefined,
          proxyUrl: !isNotFound ? s.proxyUrl || proxyUrl : undefined,
          transmuxUrl: !isNotFound && (s.canTransmux || clientResult?.canTransmux) ? (s.transmuxUrl || `/api/proxy/transmux-hls/playlist.m3u8?url=${encodeURIComponent(proxyUrl)}`) : undefined,
          mp4TransmuxUrl: !isNotFound && (s.canTransmux || clientResult?.canTransmux) ? (s.mp4TransmuxUrl || `/api/proxy/transmux?url=${encodeURIComponent(proxyUrl)}`) : undefined,
          pageUrl: s.pageUrl || pageUrl,
          statusMessage: s.statusMessage || clientResult?.statusMessage || 'Resolved through Pineapple streaming proxy.',
          resolvedFrom: 'server'
        };
        if (clientPdCache.size > 200) {
          const oldest = clientPdCache.keys().next().value;
          if (oldest) clientPdCache.delete(oldest);
        }
        clientPdCache.set(fileId, { expiry: Date.now() + CLIENT_PD_CACHE_TTL_MS, data: merged });
        return merged;
      }
    } catch {}

    return clientResult;
  })();

  clientPdInflight.set(fileId, task);
  try {
    return await task;
  } finally {
    clientPdInflight.delete(fileId);
  }
}

export function clearPixeldrainClientCache(fileId?: string): void {
  if (!fileId) {
    clientPdCache.clear();
    return;
  }
  clientPdCache.delete(cleanPixeldrainId(fileId));
}
