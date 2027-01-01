import { AddonStreamItem } from '../types/index.js';
import { resolveApiUrl } from '../services/embeddedLocalServer.js';
import type { BrowserDolbySupport } from './mediaCapabilities.js';

export type ResolvedStreamKind =
  | 'magnet'
  | 'pixeldrain'
  | 'fsl'
  | 'dash'
  | 'hls'
  | 'transmux'
  | 'video'
  | 'embed'
  | 'download'
  | 'unknown';

export interface ClassifiedStreamUrl {
  normalizedUrl: string;
  kind: ResolvedStreamKind;
  isMagnet: boolean;
  isPixeldrain: boolean;
  isFsl: boolean;
  isHubCloud: boolean;
  isHls: boolean;
  isDash: boolean;
  isTransmuxContainer: boolean;
  isDirectMedia: boolean;
  isEmbed: boolean;
  isDownloadHost: boolean;
  needsHttpsProxy: boolean;
  pixeldrainFileId?: string;
}

const STREAM_PROTOCOLS_RE = /^(?:https?:\/\/|blob:|data:|magnet:\?|nuvio:\/\/|\/api\/|\/)/i;
const RAW_INFOHASH_RE = /^(?:[a-f0-9]{40}|[a-z2-7]{32})$/i;

function extractYouTubeId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id || null;
    }
    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      if (parsed.pathname.startsWith('/embed/')) {
        return parsed.pathname.split('/').filter(Boolean)[1] || null;
      }
      if (parsed.pathname.startsWith('/shorts/') || parsed.pathname.startsWith('/live/')) {
        return parsed.pathname.split('/').filter(Boolean)[1] || null;
      }
      const v = parsed.searchParams.get('v');
      if (v) return v;
    }
  } catch {}
  return null;
}

function extractVimeoId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'player.vimeo.com') return null;
    if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) {
      const match = parsed.pathname.match(/\/(\d+)(?:\/|$)/);
      if (match?.[1]) return match[1];
    }
  } catch {}
  return null;
}

function extractDailymotionId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'dai.ly') {
      return parsed.pathname.split('/').filter(Boolean)[0] || null;
    }
    if (host.includes('dailymotion.com') && !parsed.pathname.includes('/embed/')) {
      const match = parsed.pathname.match(/\/video\/([a-zA-Z0-9]+)/);
      if (match?.[1]) return match[1];
    }
  } catch {}
  return null;
}

function extractStreamableId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'streamable.com' && !parsed.pathname.startsWith('/e/')) {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id || null;
    }
  } catch {}
  return null;
}

function extractGoogleDrivePreviewUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (!host.includes('drive.google.com')) return null;
    if (parsed.pathname.includes('/uc')) return null;
    const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    const id = fileMatch?.[1] || parsed.searchParams.get('id');
    if (id) {
      return `https://drive.google.com/file/d/${id}/preview`;
    }
  } catch {}
  return null;
}

export function extractPixeldrainId(url: string): string | undefined {
  if (!url) return undefined;
  const proxyMatch = url.match(/\/api\/proxy\/pixeldrain\/([a-zA-Z0-9_-]+)/i);
  if (proxyMatch?.[1]) return proxyMatch[1];

  const match = url.match(/pixeldrain\.(?:com|dev)\/(?:(?:api\/file|u|d)\/)?([a-zA-Z0-9_-]+)(?:\/|\?|$)/i);
  if (match && match[1]) {
    const id = match[1].replace(/\.[a-z0-9]{2,5}$/i, '');
    if (!['api', 'file', 'u', 'd', 's'].includes(id.toLowerCase())) return id;
  }
  try {
    const parsed = new URL(url.includes('://') ? url : `https://${url}`);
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

export function normalizeStreamUrl(rawUrl?: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';

  if (RAW_INFOHASH_RE.test(trimmed)) {
    return `magnet:?xt=urn:btih:${trimmed.toLowerCase()}`;
  }

  let candidate = trimmed;
  if (candidate.startsWith('//')) {
    candidate = `https:${candidate}`;
  } else if (!STREAM_PROTOCOLS_RE.test(candidate)) {
    // Allow pasted bare domains like "example.com/movie.mp4" or "youtu.be/xyz"
    if (/^[a-z0-9.-]+\.[a-z]{2,}(?::\d+)?(?:\/|\?|$)/i.test(candidate)) {
      candidate = `https://${candidate}`;
    }
  }

  if (/^https?:\/\//i.test(candidate)) {
    const ytId = extractYouTubeId(candidate);
    if (ytId) {
      return `https://www.youtube.com/embed/${encodeURIComponent(ytId)}?autoplay=1&rel=0`;
    }
    const vimeoId = extractVimeoId(candidate);
    if (vimeoId) {
      return `https://player.vimeo.com/video/${encodeURIComponent(vimeoId)}?autoplay=1`;
    }
    const dmId = extractDailymotionId(candidate);
    if (dmId) {
      return `https://www.dailymotion.com/embed/video/${encodeURIComponent(dmId)}?autoplay=1`;
    }
    const streamableId = extractStreamableId(candidate);
    if (streamableId) {
      return `https://streamable.com/e/${encodeURIComponent(streamableId)}`;
    }
    const drivePreview = extractGoogleDrivePreviewUrl(candidate);
    if (drivePreview) {
      return drivePreview;
    }
  }

  return candidate;
}

export function extractUrlPathPathname(url: string): string {
  try {
    return new URL(url).pathname.toLowerCase();
  } catch {
    return url.split('?')[0].split('#')[0].toLowerCase();
  }
}

function safeDecodeRepeated(val: string, passes = 2): string {
  let out = val;
  for (let i = 0; i < passes; i++) {
    try {
      const next = decodeURIComponent(out);
      if (next === out) break;
      out = next;
    } catch {
      break;
    }
  }
  return out;
}

export function extractStreamDisplayFilename(url?: string): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;

  if (trimmed.toLowerCase().startsWith('magnet:?')) {
    const m = trimmed.match(/[?&]dn=([^&]+)/i);
    if (m?.[1]) {
      return safeDecodeRepeated(m[1].replace(/\+/g, ' ')).trim().replace(/^['"]+|['"]+$/g, '') || undefined;
    }
    return undefined;
  }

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
        if (inner) return extractStreamDisplayFilename(inner);
      }
    } catch {}
  }

  try {
    const parsed = new URL(trimmed);
    const rcd = parsed.searchParams.get('response-content-disposition') || parsed.searchParams.get('content-disposition');
    if (rcd) {
      const decodedRcd = safeDecodeRepeated(rcd);
      const star = decodedRcd.match(/filename\*\s*=\s*(?:UTF-8'')?([^;\r\n]+)/i);
      const plain = decodedRcd.match(/filename\s*=\s*"([^"]+)"/i) || decodedRcd.match(/filename\s*=\s*([^;\r\n]+)/i);
      const fn = (star?.[1] || plain?.[1] || '').trim().replace(/^['"]+|['"]+$/g, '');
      if (fn) return fn;
    }
    const qp = parsed.searchParams.get('filename') || parsed.searchParams.get('name') || parsed.searchParams.get('dn');
    if (qp) {
      const cleaned = safeDecodeRepeated(qp).trim().replace(/^['"]+|['"]+$/g, '');
      if (cleaned) return cleaned;
    }
    const seg = parsed.pathname.split('/').filter(Boolean).pop();
    if (seg) {
      const decodedSeg = safeDecodeRepeated(seg).trim();
      if (/\.(?:mkv|mp4|m4v|avi|ts|m2ts|webm|m3u8|mpd|mov|flv|wmv)$/i.test(decodedSeg)) {
        return decodedSeg;
      }
      if (!/^[a-f0-9-]{20,}$/i.test(decodedSeg)) {
        return decodedSeg;
      }
    }
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    const seg = trimmed.split('?')[0].split('#')[0].split('/').filter(Boolean).pop();
    return seg ? safeDecodeRepeated(seg).trim() : undefined;
  }
}

export function classifyStreamSource(
  rawUrl?: string,
  stream?: Partial<AddonStreamItem> | null
): ClassifiedStreamUrl {
  const normalizedUrl = normalizeStreamUrl(rawUrl || stream?.directUrl || stream?.embedUrl || stream?.url || '');
  const lower = normalizedUrl.toLowerCase();
  const cleanPath = extractUrlPathPathname(normalizedUrl);

  const isMagnet =
    stream?.format === 'magnet' ||
    stream?.sourceType === 'torrent' ||
    lower.startsWith('magnet:?') ||
    Boolean(stream?.infoHash) ||
    cleanPath.endsWith('.torrent');

  const isHubCloud =
    (lower.includes('hubcloud.') || lower.includes('/hubcloud.php')) &&
    !lower.includes('snvhost');

  const isDownloadHost =
    (!isHubCloud && stream?.playbackStatus === 'external_only') ||
    lower.includes('snvhost') ||
    lower.includes('drive.google.com/uc?export=download');

  let isPixeldrainHost = false;
  try {
    const parsed = new URL(normalizedUrl);
    const h = parsed.hostname.toLowerCase();
    isPixeldrainHost =
      h === 'pixeldrain.com' ||
      h.endsWith('.pixeldrain.com') ||
      h === 'pixeldrain.dev' ||
      h.endsWith('.pixeldrain.dev');
  } catch {}

  const isPixeldrain =
    Boolean(stream?.isPixeldrain) ||
    lower.startsWith('/api/proxy/pixeldrain/') ||
    isPixeldrainHost;

  const isFsl =
    Boolean((stream as any)?.isFsl) ||
    isHubCloud ||
    ((lower.includes('faststream.sx') || lower.includes('faststream.co')) && !isDownloadHost);

  const isDash =
    Boolean(stream?.isDash) ||
    cleanPath.endsWith('.mpd') ||
    lower.includes('.mpd') ||
    lower.includes('/dash/') ||
    lower.includes('manifest.mpd') ||
    lower.includes('playlist.mpd');

  const hasExplicitDirectProxy =
    normalizedUrl.startsWith('/api/proxy/stream') ||
    normalizedUrl.startsWith('/api/proxy/transmux?') ||
    normalizedUrl.startsWith('/api/proxy/pixeldrain/');
  const hasDirectFileExt =
    /\.(?:mp4|m4v|mkv|avi|webm|mov|flv|wmv|ts|m2ts)(?:$|[?#&])/i.test(cleanPath) ||
    /\.(?:mp4|m4v|mkv|avi|webm|mov|flv|wmv|ts|m2ts)(?:$|[?#&])/i.test(lower);
  const assumePenguHls =
    (lower.includes('pengu.uk') || lower.includes('shegu.net')) &&
    stream?.isHls !== false &&
    !hasExplicitDirectProxy &&
    !hasDirectFileExt;

  const isHls =
    Boolean(stream?.isHls) ||
    cleanPath.endsWith('.m3u8') ||
    cleanPath.endsWith('.m3u') ||
    lower.includes('.m3u8') ||
    lower.includes('/hls/') ||
    lower.includes('manifest.m3u8') ||
    lower.includes('playlist.m3u8') ||
    assumePenguHls ||
    normalizedUrl.startsWith('/api/proxy/hls') ||
    normalizedUrl.startsWith('/api/proxy/transmux-hls');

  const isTransmuxContainer =
    Boolean(stream?.isMkv) ||
    /\.(?:mkv|avi|flv|f4v|ts|m2ts|mts|wmv|vob|mpg|mpeg|3gp|rmvb|asf|divx|mxf|ogv)$/i.test(cleanPath) ||
    /\.(?:mkv|avi|flv|f4v|ts|m2ts|wmv|divx|mxf|ogv)(?:\?|&|$)/i.test(lower) ||
    lower.includes('response-content-disposition=attachment');

  const isEmbedHost =
    lower.includes('youtube.com/embed/') ||
    lower.includes('youtube-nocookie.com/embed/') ||
    lower.includes('player.vimeo.com/') ||
    lower.includes('dailymotion.com/embed/') ||
    lower.includes('streamable.com/e/') ||
    lower.includes('drive.google.com/file/d/') ||
    lower.includes('/embed/') ||
    lower.includes('/player/') ||
    lower.includes('playere.php') ||
    lower.includes('vidsrc.') ||
    lower.includes('vsembed.') ||
    lower.includes('embedsu') ||
    lower.includes('embed.su') ||
    lower.includes('superembed') ||
    lower.includes('autoembed') ||
    lower.includes('2embed') ||
    lower.includes('multiembed') ||
    lower.includes('vidlink.pro') ||
    lower.includes('vidfast.') ||
    lower.includes('nontongo.') ||
    lower.includes('anyembed.') ||
    lower.includes('vidnest.') ||
    lower.includes('moviesapi.club') ||
    lower.includes('smashystream') ||
    lower.includes('streamtape.') ||
    lower.includes('dood.') ||
    lower.includes('doodstream.') ||
    lower.includes('filemoon.') ||
    lower.includes('mixdrop.') ||
    lower.includes('streamwish.') ||
    lower.includes('voe.sx');

  const isDirectMediaExt =
    /\.(?:mp4|m4v|webm|mov|ogv|ogg|mp3|m4a|aac|wav|flac|opus)$/i.test(cleanPath) ||
    /\.(?:mp4|m4v|webm|mov|ogv|ogg|mp3|m4a|aac|wav|flac|opus)(?:\?|&|$)/i.test(lower);

  const isDirectMedia =
    isDirectMediaExt ||
    isHubCloud ||
    stream?.format === 'video' ||
    lower.startsWith('blob:') ||
    lower.startsWith('data:video/') ||
    lower.startsWith('data:audio/') ||
    normalizedUrl.startsWith('/api/proxy/stream') ||
    normalizedUrl.startsWith('/api/proxy/transmux?') ||
    normalizedUrl.startsWith('/api/torrent/stream') ||
    lower.includes('r2.cloudflarestorage.com') ||
    (!isEmbedHost && !isHls && (lower.includes('/stream/') || lower.includes('/video/')));

  const isEmbed =
    !isMagnet &&
    !isPixeldrain &&
    !isHubCloud &&
    !isHls &&
    !isDash &&
    !isTransmuxContainer &&
    !isDirectMediaExt &&
    (isFsl || isEmbedHost || stream?.format === 'iframe' || stream?.sourceType === 'embed');

  const pageIsHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
  const needsHttpsProxy = pageIsHttps && lower.startsWith('http://');

  let kind: ResolvedStreamKind = 'unknown';
  if (isMagnet) kind = 'magnet';
  else if (isDownloadHost) kind = 'download';
  else if (isPixeldrain) kind = 'pixeldrain';
  else if (isHubCloud && isTransmuxContainer) kind = 'transmux';
  else if (isHubCloud) kind = 'video';
  else if (isFsl) kind = 'fsl';
  else if (isTransmuxContainer) kind = 'transmux';
  else if (isDash) kind = 'dash';
  else if (isHls) kind = 'hls';
  else if (isEmbed) kind = 'embed';
  else if (isDirectMedia) kind = 'video';

  return {
    normalizedUrl,
    kind,
    isMagnet,
    isPixeldrain,
    isFsl,
    isHubCloud,
    isHls,
    isDash,
    isTransmuxContainer,
    isDirectMedia,
    isEmbed,
    isDownloadHost,
    needsHttpsProxy,
    pixeldrainFileId: isPixeldrain
      ? stream?.pixeldrainFileId || extractPixeldrainId(normalizedUrl)
      : undefined
  };
}

export function buildProxyHeadersParam(stream?: Partial<AddonStreamItem> | null): string {
  const reqHeaders = stream?.headers || stream?.behaviorHints?.proxyHeaders?.request;
  if (!reqHeaders || typeof reqHeaders !== 'object' || Object.keys(reqHeaders).length === 0) {
    return '';
  }
  try {
    return `&headers=${encodeURIComponent(JSON.stringify(reqHeaders))}`;
  } catch {
    return '';
  }
}

function unwrapProxyTarget(
  targetUrl: string,
  existingHeadersParam?: string
): { url: string; headersParam: string } {
  const trimmed = (targetUrl || '').trim();
  if (
    trimmed.startsWith('/api/proxy/transmux?') ||
    trimmed.startsWith('/api/proxy/transmux-hls/') ||
    trimmed.startsWith('/api/proxy/stream?')
  ) {
    try {
      const qIdx = trimmed.indexOf('?');
      if (qIdx >= 0) {
        const sp = new URLSearchParams(trimmed.slice(qIdx + 1));
        const inner = sp.get('url');
        const hdrs = sp.get('headers');
        if (inner) {
          return {
            url: inner,
            headersParam: existingHeadersParam || (hdrs ? `&headers=${encodeURIComponent(hdrs)}` : '')
          };
        }
      }
    } catch {}
  }
  return { url: trimmed, headersParam: existingHeadersParam || '' };
}

export function buildTransmuxUrl(
  targetUrl: string,
  opts?: {
    audioIndex?: number;
    startSeconds?: number;
    forceVideo?: boolean;
    audioDelay?: number;
    headersParam?: string;
  }
): string {
  const { url, headersParam } = unwrapProxyTarget(targetUrl, opts?.headersParam);
  const audio = opts?.audioIndex ?? 0;
  const start = Math.floor(opts?.startSeconds ?? 0);
  const forceVideoPart = opts?.forceVideo ? '&transcodeVideo=1' : '';
  const delayPart = opts?.audioDelay && opts.audioDelay !== 0 ? `&audioDelay=${opts.audioDelay}` : '';
  return resolveApiUrl(
    `/api/proxy/transmux?url=${encodeURIComponent(url)}&audio=${audio}&start=${start}${forceVideoPart}${delayPart}${headersParam}`
  );
}

export function buildTransmuxHlsUrl(
  targetUrl: string,
  opts?: {
    audioIndex?: number;
    forceVideo?: boolean;
    audioDelay?: number;
    headersParam?: string;
  }
): string {
  const { url, headersParam } = unwrapProxyTarget(targetUrl, opts?.headersParam);
  const audio = opts?.audioIndex ?? 0;
  const forceVideoPart = opts?.forceVideo ? '&transcodeVideo=1' : '';
  const delayPart = opts?.audioDelay && opts.audioDelay !== 0 ? `&audioDelay=${opts.audioDelay}` : '';
  return resolveApiUrl(
    `/api/proxy/transmux-hls/playlist.m3u8?url=${encodeURIComponent(url)}&audio=${audio}${forceVideoPart}${delayPart}${headersParam}`
  );
}

export interface StreamCodecHints {
  hasDolbyAudio: boolean;
  dolbyAudioFormat?: 'ac3' | 'eac3' | 'truehd' | 'atmos' | 'ac4' | 'dolby';
  hasDtsAudio: boolean;
  hasUnsafeAudioHint: boolean;
  hasDolbyVision: boolean;
  hasHevcHint: boolean;
}

const SEP_START = '(?:^|[\\s._\\-\\[\\]()/|,])';
const SEP_END = '(?=$|[\\s._\\-\\[\\]()/|,])';
const SEP_END_NUM = '(?=$|[\\s._\\-\\[\\]()/|,\\d])';

const TRUEHD_HINT_RE = new RegExp(`${SEP_START}(?:true[\\s._-]*hd|mlpa?)${SEP_END_NUM}`, 'i');
const ATMOS_HINT_RE = new RegExp(`${SEP_START}(?:dolby[\\s._-]*atmos|atmos|(?:e[\\s._-]*)?ac-?3[\\s._-]*joc|ec-?3[\\s._-]*joc)${SEP_END_NUM}`, 'i');
const EAC3_HINT_RE = new RegExp(`${SEP_START}(?:dd\\+(?:\\d+(?:\\.\\d)?)?|ddp(?:\\d+(?:\\.\\d)?)?|e-?ac-?3|ec-?3|dolby[\\s._-]*digital[\\s._-]*plus)${SEP_END}`, 'i');
const AC3_HINT_RE = new RegExp(`${SEP_START}(?:ac-?3|dd(?:[\\s._-]*[257](?:\\.[01])?)?|dolby[\\s._-]*digital)${SEP_END}`, 'i');
const AC4_HINT_RE = new RegExp(`${SEP_START}ac-?4${SEP_END}`, 'i');
const DOLBY_AUDIO_CONTEXT_RE = new RegExp(`${SEP_START}dolby(?:[\\s._-]*(?:audio|surround|sound|5\\.1|7\\.1|2\\.0))${SEP_END}`, 'i');
const DTS_HINT_RE = new RegExp(`${SEP_START}(?:dts-?hd(?:[\\s._-]*ma)?|dtshd|dts-?x|dts(?:[\\s._-]*[257]\\.[01])?|dca|dtsc)${SEP_END}`, 'i');
const DOVI_EXPLICIT_RE = new RegExp(`${SEP_START}(?:dovi|dolby[\\s._-]*vision|dvhe|dvh1|dva1|dav1|dv[\\s._-]*(?:hdr10\\+?|hdr|p[578]|profile[\\s._-]*[578]))${SEP_END}`, 'i');
const DV_STANDALONE_RE = new RegExp(`${SEP_START}dv${SEP_END}`, 'i');
const VIDEO_RELEASE_CTX_RE = /\b(?:2160p|1080p|720p|4k|uhd|hdr10\+?|hdr|hevc|x265|h\.?265|remux|web-?dl|webrip|bluray|blu-ray)\b/i;
const HEVC_HINT_RE = new RegExp(`${SEP_START}(?:x265|hevc|h\\.?265|hvc1|hev1|10-?bit|main[\\s._-]*10)${SEP_END}`, 'i');

export function isDolbyAudioCodecString(codec?: string | null): boolean {
  if (!codec) return false;
  const c = codec.toLowerCase();
  return (
    c.includes('ac-3') ||
    c.includes('ac3') ||
    c.includes('ec-3') ||
    c.includes('eac3') ||
    c.includes('mlpa') ||
    c.includes('truehd') ||
    c.includes('ac-4') ||
    c.includes('ac4') ||
    c.includes('dolby') ||
    c.includes('atmos') ||
    c.includes('ddp') ||
    c.includes('dd+')
  );
}

export function isDolbyVisionCodecString(codec?: string | null): boolean {
  if (!codec) return false;
  const c = codec.toLowerCase();
  return c.includes('dvh1') || c.includes('dvhe') || c.includes('dva1') || c.includes('dav1') || c.includes('dovi') || c.includes('dolby vision');
}

export function inspectStreamCodecHints(
  stream?: Partial<AddonStreamItem> | null,
  rawUrl?: string
): StreamCodecHints {
  const displayFile = extractStreamDisplayFilename(rawUrl || stream?.directUrl || stream?.url || '') || '';
  const metaParts = [
    stream?.title,
    stream?.name,
    stream?.filename,
    (stream?.behaviorHints as any)?.filename,
    stream?.audioCodec,
    stream?.videoCodec,
    stream?.quality,
    stream?.resolution,
    displayFile,
    rawUrl
  ]
    .filter(Boolean)
    .map(s => String(s));

  const meta = metaParts.join(' ');
  const audioCodecRaw = String(stream?.audioCodec || '').toLowerCase();

  const isTrueHd = TRUEHD_HINT_RE.test(meta);
  const isAtmos = ATMOS_HINT_RE.test(meta);
  const isEac3 = EAC3_HINT_RE.test(meta);
  const isAc3 = AC3_HINT_RE.test(meta);
  const isAc4 = AC4_HINT_RE.test(meta);
  const hasDolbyGeneric = DOLBY_AUDIO_CONTEXT_RE.test(meta) || audioCodecRaw.includes('dolby');

  let dolbyAudioFormat: StreamCodecHints['dolbyAudioFormat'];
  if (isTrueHd) dolbyAudioFormat = 'truehd';
  else if (isAtmos) dolbyAudioFormat = 'atmos';
  else if (isEac3) dolbyAudioFormat = 'eac3';
  else if (isAc4) dolbyAudioFormat = 'ac4';
  else if (isAc3) dolbyAudioFormat = 'ac3';
  else if (hasDolbyGeneric) dolbyAudioFormat = 'dolby';

  const hasDolbyAudio = Boolean(dolbyAudioFormat);
  const hasDtsAudio = DTS_HINT_RE.test(meta);
  const hasDolbyVision =
    DOVI_EXPLICIT_RE.test(meta) ||
    isDolbyVisionCodecString(stream?.videoCodec) ||
    (DV_STANDALONE_RE.test(meta) && VIDEO_RELEASE_CTX_RE.test(meta));
  const hasHevcHint = HEVC_HINT_RE.test(meta);

  return {
    hasDolbyAudio,
    dolbyAudioFormat,
    hasDtsAudio,
    hasUnsafeAudioHint: hasDolbyAudio || hasDtsAudio,
    hasDolbyVision,
    hasHevcHint
  };
}

export function shouldPreTransmuxForCodecs(
  hints: StreamCodecHints,
  support: BrowserDolbySupport,
  isBrowserDirectMp4OrWebm: boolean
): {
  shouldTransmux: boolean;
  forceVideoTranscode: boolean;
  reason?: string;
} {
  if (hints.hasDolbyVision && !support.dolbyVision) {
    return {
      shouldTransmux: true,
      forceVideoTranscode: true,
      reason: 'Dolby Vision -> 8-bit BT.709 H.264/AAC'
    };
  }

  if (hints.hasDolbyAudio) {
    const audioSupported =
      hints.dolbyAudioFormat === 'ac3'
        ? support.ac3
        : hints.dolbyAudioFormat === 'truehd'
        ? support.truehd
        : hints.dolbyAudioFormat === 'eac3' || hints.dolbyAudioFormat === 'atmos'
        ? support.eac3
        : false;
    if (!audioSupported) {
      const label =
        hints.dolbyAudioFormat === 'truehd'
          ? 'Dolby TrueHD'
          : hints.dolbyAudioFormat === 'atmos'
          ? 'Dolby Atmos'
          : hints.dolbyAudioFormat === 'eac3'
          ? 'Dolby Digital+'
          : hints.dolbyAudioFormat === 'ac3'
          ? 'Dolby Digital (AC-3)'
          : 'Dolby Audio';
      return {
        shouldTransmux: true,
        forceVideoTranscode: false,
        reason: `${label} -> Stereo AAC`
      };
    }
  }

  if (hints.hasDtsAudio && !support.dts) {
    return {
      shouldTransmux: true,
      forceVideoTranscode: false,
      reason: 'DTS Surround -> Stereo AAC'
    };
  }

  if (!isBrowserDirectMp4OrWebm && hints.hasHevcHint && !support.hevc) {
    return {
      shouldTransmux: true,
      forceVideoTranscode: true,
      reason: 'HEVC -> H.264'
    };
  }

  return {
    shouldTransmux: false,
    forceVideoTranscode: false
  };
}

export function shouldPixeldrainStreamTransmux(opts: {
  usingTransmux: boolean;
  isMkvMeta: boolean;
  needsTransmuxMeta: boolean;
  isTransmuxContainer: boolean;
  codecDecisionShouldTransmux: boolean;
  filename?: string;
  mimeType?: string;
  metaText: string;
}): boolean {
  if (
    opts.usingTransmux ||
    opts.isMkvMeta ||
    opts.needsTransmuxMeta ||
    opts.isTransmuxContainer ||
    opts.codecDecisionShouldTransmux
  ) {
    return true;
  }

  const hasMp4OrWebmContainer =
    /\.(mp4|m4v|webm)(?:$|[?#&/])/i.test(opts.filename || '') ||
    /^video\/(mp4|webm)$/i.test(opts.mimeType || '');
  const hasKnownMetadata = Boolean((opts.filename || '').trim() || (opts.mimeType || '').trim());

  // Only force container transmux when metadata explicitly identifies a non-MP4/WebM container
  // (e.g. .mkv, video/x-matroska, octet-stream on MKV); if metadata is absent, let /api/proxy/probe
  // inspect actual container bytes rather than forcing unnecessary empty_moov transmuxing.
  if (hasKnownMetadata && !hasMp4OrWebmContainer) {
    return true;
  }

  if (/\b(x265|hevc|h\.?265|10bit|10-bit)\b/i.test(opts.metaText)) {
    return true;
  }

  return false;
}

