import { spawn, spawnSync } from 'child_process';
import crypto from 'crypto';
import dns from 'dns/promises';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { Request, Response } from 'express';
import { invalidateHubCloudCache, isHubCloudUrl, resolveHubCloudStream } from './hubcloud.js';
import { memoryRangeCache, mirrorHealthTracker } from './stream-resolver-fast.js';

const nodeRequire = createRequire(
  typeof import.meta?.url === 'string' && import.meta.url
    ? import.meta.url
    : path.resolve(process.cwd(), 'server.cjs')
);

let resolvedFfmpegBinCache: string | null | undefined;

export function resetFfmpegResolutionCache(): void {
  resolvedFfmpegBinCache = undefined;
}

export function getAndroidNativeLibDirs(): string[] {
  const dirs = new Set<string>();
  if (process.env.PINEAPPLE_NATIVE_LIB_DIR && process.env.PINEAPPLE_NATIVE_LIB_DIR.trim()) {
    dirs.add(process.env.PINEAPPLE_NATIVE_LIB_DIR.trim());
  }
  const ldPath = process.env.LD_LIBRARY_PATH || '';
  for (const entry of ldPath.split(':')) {
    const clean = entry.trim();
    if (clean && clean.startsWith('/')) dirs.add(clean);
  }
  try {
    if (fs.existsSync('/proc/self/maps')) {
      const maps = fs.readFileSync('/proc/self/maps', 'utf8');
      for (const line of maps.split('\n')) {
        const m = line.match(/(\/[^\s]+\/(?:libnode|libcapacitor-nodejs|libnative-lib|libffmpeg)\.so)\b/);
        if (m?.[1]) {
          dirs.add(path.dirname(m[1]));
        }
        const appLibMatch = line.match(/(\/data\/app\/[^\s]+\/lib\/[^\s/]+)\/[^\s]+\.so\b/);
        if (appLibMatch?.[1]) {
          dirs.add(appLibMatch[1]);
        }
      }
    }
  } catch {}
  return Array.from(dirs);
}

export function resolveFfmpegExecutable(): string | null {
  if (resolvedFfmpegBinCache !== undefined) return resolvedFfmpegBinCache;

  const candidates: string[] = [];
  if (process.env.FFMPEG_PATH && process.env.FFMPEG_PATH.trim()) {
    candidates.push(process.env.FFMPEG_PATH.trim());
  }

  try {
    const pkgBin = nodeRequire('ffmpeg-static');
    if (typeof pkgBin === 'string' && pkgBin.trim()) {
      candidates.push(pkgBin.trim());
    }
  } catch {}

  candidates.push(
    path.resolve(process.cwd(), 'node_modules', 'ffmpeg-static', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
  );

  for (const libDir of getAndroidNativeLibDirs()) {
    candidates.push(path.join(libDir, 'libffmpeg.so'));
    candidates.push(path.join(libDir, 'ffmpeg'));
  }

  for (const binPath of candidates) {
    try {
      if (fs.existsSync(binPath) && fs.statSync(binPath).isFile()) {
        let runnablePath = binPath;
        try {
          fs.accessSync(binPath, fs.constants.X_OK);
        } catch {
          try {
            fs.chmodSync(binPath, 0o755);
          } catch {
            // Read-only filesystem (e.g., Vercel /var/task or Android): stage executable copy in writable tmpdir
            const tmpBin = path.join(os.tmpdir(), 'pineapple-ffmpeg');
            try {
              if (!fs.existsSync(tmpBin) || fs.statSync(tmpBin).size !== fs.statSync(binPath).size) {
                fs.copyFileSync(binPath, tmpBin);
              }
              fs.chmodSync(tmpBin, 0o755);
              runnablePath = tmpBin;
            } catch {}
          }
        }
        resolvedFfmpegBinCache = runnablePath;
        return runnablePath;
      }
    } catch {}
  }

  // Fallback to system PATH ffmpeg if present
  try {
    const check = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore', timeout: 3000 });
    if (check.status === 0) {
      resolvedFfmpegBinCache = 'ffmpeg';
      return 'ffmpeg';
    }
  } catch {}

  resolvedFfmpegBinCache = null;
  return null;
}

function getFfmpegSpawnEnv(ffmpegBin: string): NodeJS.ProcessEnv {
  if (!ffmpegBin || ffmpegBin === 'ffmpeg') return process.env;
  const binDir = path.dirname(ffmpegBin);
  const currentLd = process.env.LD_LIBRARY_PATH || '';
  const mergedLd = currentLd
    ? currentLd.split(':').includes(binDir)
      ? currentLd
      : `${binDir}:${currentLd}`
    : binDir;
  return {
    ...process.env,
    LD_LIBRARY_PATH: mergedLd
  };
}

export interface ProbedAudioTrack {
  index: number;
  streamIndex: number;
  language: string;
  label: string;
  codec: string;
  channels: number;
}

export interface ProbedSubtitleTrack {
  index: number;
  streamIndex: number;
  language: string;
  label: string;
  codec: string;
}

export const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NOW_REGION
);
const CONFIGURED_MAX_RANGE_MB = Number(process.env.MAX_RANGE_CHUNK_MB);
export const SERVERLESS_MAX_RANGE_CHUNK_BYTES = Math.floor(
  (Number.isFinite(CONFIGURED_MAX_RANGE_MB) && CONFIGURED_MAX_RANGE_MB >= 4
    ? CONFIGURED_MAX_RANGE_MB
    : 16) *
    1024 *
    1024
);

export function buildBoundedProxyRangeHeader(
  rawRangeHeader?: string,
  injectDefaultOnServerless = false
): { rangeHeader?: string; injectedDefault: boolean } {
  const trimmed = typeof rawRangeHeader === 'string' ? rawRangeHeader.trim() : '';
  if (!IS_SERVERLESS) {
    return { rangeHeader: trimmed || undefined, injectedDefault: false };
  }
  if (!trimmed) {
    if (injectDefaultOnServerless) {
      return {
        rangeHeader: `bytes=0-${SERVERLESS_MAX_RANGE_CHUNK_BYTES - 1}`,
        injectedDefault: true
      };
    }
    return { rangeHeader: undefined, injectedDefault: false };
  }
  const m = trimmed.match(/^bytes=(\d+)-(\d*)$/i);
  if (!m) {
    return { rangeHeader: trimmed, injectedDefault: false };
  }
  const start = parseInt(m[1], 10);
  if (!Number.isFinite(start) || start < 0) {
    return { rangeHeader: trimmed, injectedDefault: false };
  }
  const parsedEnd = m[2] ? parseInt(m[2], 10) : undefined;
  const maxEnd = start + SERVERLESS_MAX_RANGE_CHUNK_BYTES - 1;
  const clampedEnd =
    parsedEnd !== undefined && Number.isFinite(parsedEnd) && parsedEnd >= start
      ? Math.min(parsedEnd, maxEnd)
      : maxEnd;
  return {
    rangeHeader: `bytes=${start}-${clampedEnd}`,
    injectedDefault: false
  };
}

export interface FfmpegDecoderProbe {
  hwdecMode: 'auto-safe' | 'software';
  selectedDecoder: string | null;
  hardwareDecoder: string | null;
  softwareDecoder: string | null;
  codecSupported: boolean;
  errorCode?: 'ERROR_UNSUPPORTED_CODEC';
}

export interface MediaProbeResult {
  duration: number;
  startTime?: number;
  size: number;
  formatName: string;
  videoCodec: string;
  videoMimeType?: string;
  videoProfile: string;
  isDolbyVision?: boolean;
  isHdr?: boolean;
  videoStreamIndex?: number;
  width: number;
  height: number;
  canCopyVideo: boolean;
  isUnsupportedContainer?: boolean;
  hasUnsafeAudio?: boolean;
  hasDolbyAudio?: boolean;
  needsRemux: boolean;
  hasMultipleAudio: boolean;
  canTransmux: boolean;
  isServerless?: boolean;
  supportsRange?: boolean;
  ffmpegDecoder?: FfmpegDecoderProbe;
  audioTracks: ProbedAudioTrack[];
  subtitleTracks: ProbedSubtitleTrack[];
  upstreamUrl: string;
}

export interface ResolvedUpstream {
  candidates: string[];
  headers: Record<string, string>;
  isPixeldrain: boolean;
  isInternal: boolean;
  isSignedStorage: boolean;
}

interface PreflightSuccess {
  ok: true;
  finalUrl: string;
  headers: Record<string, string>;
  status: number;
  contentType: string;
  contentLength?: number;
  acceptRanges?: string;
}

interface PreflightFailure {
  ok: false;
  httpStatus: number;
  upstreamStatus?: number;
  error: string;
  code?: string;
  detail?: string;
  retryAfterMs?: number;
  fromCache?: boolean;
}

type PreflightResult = PreflightSuccess | PreflightFailure;

const LANG_LABELS: Record<string, string> = {
  jpn: 'Japanese',
  ja: 'Japanese',
  hin: 'Hindi',
  hi: 'Hindi',
  eng: 'English',
  en: 'English',
  tam: 'Tamil',
  ta: 'Tamil',
  tel: 'Telugu',
  te: 'Telugu',
  mal: 'Malayalam',
  ml: 'Malayalam',
  kan: 'Kannada',
  kn: 'Kannada',
  kor: 'Korean',
  ko: 'Korean',
  zho: 'Chinese',
  chi: 'Chinese',
  zh: 'Chinese',
  spa: 'Spanish',
  es: 'Spanish',
  fra: 'French',
  fre: 'French',
  fr: 'French',
  deu: 'German',
  ger: 'German',
  de: 'German',
  ita: 'Italian',
  it: 'Italian',
  por: 'Portuguese',
  pt: 'Portuguese',
  rus: 'Russian',
  ru: 'Russian',
  ara: 'Arabic',
  ar: 'Arabic',
  ind: 'Indonesian',
  id: 'Indonesian'
};

const TEXT_SUBTITLE_CODECS = new Set(['subrip', 'srt', 'ass', 'ssa', 'webvtt', 'mov_text', 'text']);
const BROWSER_UNSAFE_AUDIO = new Set([
  'eac3',
  'ac3',
  'ac4',
  'dts',
  'truehd',
  'mlp',
  'flac',
  'alac',
  'pcm_s16le',
  'pcm_s24le',
  'pcm_bluray',
  'wmav2',
  'wmapro'
]);

const NON_MEDIA_CONTENT_TYPES = [
  'text/html',
  'application/xhtml+xml',
  'application/xml',
  'text/xml',
  'application/json',
  'text/plain'
];

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const PROBE_CACHE_TTL_MS = 5 * 60 * 1000;
const probeCache = new Map<string, { data: MediaProbeResult; expiry: number }>();
const probeInFlight = new Map<string, Promise<MediaProbeResult | null>>();

const SUBTITLE_CACHE_TTL_MS = 30 * 60 * 1000;
const subtitleCache = new Map<string, { vtt: string; expiry: number }>();

let cachedDecodersPromise: Promise<Set<string>> | null = null;
let cachedFfmpegCapsPromise: Promise<{ supportsHttps: boolean; h264Encoder: string | null }> | null = null;

function runFfmpegListCommand(ffmpegBin: string, flag: string): Promise<string> {
  return new Promise(resolve => {
    try {
      const proc = spawn(ffmpegBin, ['-hide_banner', flag], {
        stdio: ['ignore', 'pipe', 'ignore'],
        env: getFfmpegSpawnEnv(ffmpegBin)
      });
      let stdout = '';
      const timer = setTimeout(() => {
        try { proc.kill('SIGKILL'); } catch {}
        resolve('');
      }, 5000);
      proc.stdout.on('data', chunk => {
        stdout += chunk.toString('utf8');
      });
      proc.on('error', () => {
        clearTimeout(timer);
        resolve('');
      });
      proc.on('close', () => {
        clearTimeout(timer);
        resolve(stdout);
      });
    } catch {
      resolve('');
    }
  });
}

function getFfmpegCapabilities(): Promise<{ supportsHttps: boolean; h264Encoder: string | null }> {
  if (cachedFfmpegCapsPromise) return cachedFfmpegCapsPromise;
  const ffmpegBin = resolveFfmpegExecutable();
  if (!ffmpegBin) {
    cachedFfmpegCapsPromise = Promise.resolve({ supportsHttps: true, h264Encoder: null });
    return cachedFfmpegCapsPromise;
  }
  cachedFfmpegCapsPromise = (async () => {
    const [protocolsOut, encodersOut] = await Promise.all([
      runFfmpegListCommand(ffmpegBin, '-protocols'),
      runFfmpegListCommand(ffmpegBin, '-encoders')
    ]);
    const supportsHttps = protocolsOut ? /^\s*https\b/im.test(protocolsOut) : process.env.PINEAPPLE_MOBILE_NODE !== '1';
    let h264Encoder: string | null = null;
    if (/\blibx264\b/i.test(encodersOut)) {
      h264Encoder = 'libx264';
    } else if (/\bh264_mediacodec\b/i.test(encodersOut)) {
      h264Encoder = 'h264_mediacodec';
    } else if (/\blibopenh264\b/i.test(encodersOut)) {
      h264Encoder = 'libopenh264';
    }
    return { supportsHttps, h264Encoder };
  })();
  return cachedFfmpegCapsPromise;
}

function getLocalServerPort(): number {
  return Number((globalThis as any).__pineappleBoundPort || process.env.PORT || 3000);
}

function toFfmpegReadableInput(
  url: string,
  headers: Record<string, string>,
  supportsHttps: boolean
): { inputUrl: string; skipHeaders: boolean } {
  if (!IS_SERVERLESS && /^https?:\/\//i.test(url) && !supportsHttps && /^https:\/\//i.test(url)) {
    const port = getLocalServerPort();
    const cleanHeaders = sanitizeHeaderMap(headers);
    const headersPart = Object.keys(cleanHeaders).length > 0
      ? `&headers=${encodeURIComponent(JSON.stringify(cleanHeaders))}`
      : '';
    return {
      inputUrl: `http://127.0.0.1:${port}/api/proxy/stream?url=${encodeURIComponent(url)}${headersPart}`,
      skipHeaders: true
    };
  }
  return { inputUrl: url, skipHeaders: false };
}

function getSupportedDecoders(): Promise<Set<string>> {
  if (cachedDecodersPromise) return cachedDecodersPromise;
  const ffmpegBin = resolveFfmpegExecutable();
  if (!ffmpegBin) {
    cachedDecodersPromise = Promise.resolve(new Set());
    return cachedDecodersPromise;
  }
  cachedDecodersPromise = runFfmpegListCommand(ffmpegBin, '-decoders').then(stdout => {
    const set = new Set<string>();
    for (const line of stdout.split(/\r?\n/)) {
      const m = line.match(/^\s*[VAS\.][F\.][S\.][X\.][B\.][D\.]\s+([a-zA-Z0-9_]+)\s+/);
      if (m?.[1]) {
        set.add(m[1].toLowerCase());
      }
    }
    return set;
  });
  return cachedDecodersPromise;
}

export function mapFfmpegVideoCodecToMime(videoCodec: string, formatName = ''): string {
  const codec = String(videoCodec || '').toLowerCase().trim();
  const fmt = String(formatName || '').toLowerCase();
  if (fmt.includes('avi')) return 'video/x-avi';
  if (codec === 'h264' || codec === 'avc' || codec === 'avc1') return 'video/avc';
  if (codec === 'hevc' || codec === 'h265' || codec === 'hev1' || codec === 'hvc1') return 'video/hevc';
  if (codec === 'av1' || codec === 'av01' || codec === 'libdav1d' || codec === 'libaom-av1') return 'video/av01';
  if (codec === 'vp9') return 'video/x-vnd.on2.vp9';
  if (codec === 'vp8') return 'video/x-vnd.on2.vp8';
  if (codec === 'mpeg4' || codec === 'xvid' || codec === 'divx') return 'video/mp4v-es';
  if (codec === 'mpeg2video' || codec === 'mpeg2') return 'video/mpeg2';
  if (codec === 'vc1' || codec === 'wmv3' || codec === 'wmv2' || codec === 'wmv1') return 'video/x-ms-wmv';
  if (codec === 'theora') return 'video/x-theora';
  return codec ? `video/${codec}` : 'video/avc';
}

export function detectFfmpegVideoDecoder(
  videoCodec: string,
  decoderSet: Set<string>,
  hwdecMode: 'auto-safe' | 'software' = 'auto-safe'
): FfmpegDecoderProbe {
  const c = String(videoCodec || '').toLowerCase().trim();
  const hwMap: Record<string, string> = {
    h264: 'h264_mediacodec',
    avc: 'h264_mediacodec',
    hevc: 'hevc_mediacodec',
    h265: 'hevc_mediacodec',
    vp9: 'vp9_mediacodec',
    av1: 'av1_mediacodec'
  };
  const swCandidates: Record<string, string[]> = {
    h264: ['h264'],
    avc: ['h264'],
    hevc: ['hevc'],
    h265: ['hevc'],
    vp9: ['vp9', 'libvpx-vp9'],
    vp8: ['vp8', 'libvpx'],
    av1: ['libdav1d', 'av1', 'libaom-av1'],
    vc1: ['vc1'],
    wmv3: ['wmv3'],
    mpeg4: ['mpeg4'],
    mpeg2video: ['mpeg2video'],
    theora: ['theora']
  };

  const hwName = hwMap[c];
  const hardwareDecoder =
    hwdecMode !== 'software' && hwName && decoderSet.has(hwName) ? hwName : null;

  const swList = swCandidates[c] || (c ? [c] : []);
  const softwareDecoder = swList.find(name => decoderSet.has(name)) || null;
  const selectedDecoder = hardwareDecoder || softwareDecoder;
  const codecSupported = !c || Boolean(selectedDecoder);

  return {
    hwdecMode: hardwareDecoder ? 'auto-safe' : 'software',
    selectedDecoder,
    hardwareDecoder,
    softwareDecoder,
    codecSupported,
    ...(codecSupported ? {} : { errorCode: 'ERROR_UNSUPPORTED_CODEC' as const })
  };
}

export async function getServerCodecInventory(): Promise<{
  ffmpegAvailable: boolean;
  serverless: boolean;
  h264Encoder: string | null;
  supportsHttps: boolean;
  hwdecMode: 'auto-safe' | 'software';
  mediacodecDecoders: string[];
  decoders: string[];
  avCodecSupportedMimeTypes: Record<string, { hardware: string | null; software: string | null; supported: boolean }>;
}> {
  const ffmpegAvailable = await hasFfmpegBinary();
  if (!ffmpegAvailable) {
    return {
      ffmpegAvailable: false,
      serverless: IS_SERVERLESS,
      h264Encoder: null,
      supportsHttps: false,
      hwdecMode: 'software',
      mediacodecDecoders: [],
      decoders: [],
      avCodecSupportedMimeTypes: {}
    };
  }
  const [caps, decoderSet] = await Promise.all([
    getFfmpegCapabilities(),
    getSupportedDecoders()
  ]);
  const keyCodecs = [
    'h264', 'hevc', 'av1', 'libdav1d', 'vp9', 'vp8', 'mpeg4', 'mpeg2video', 'vc1', 'wmv3', 'theora',
    'h264_mediacodec', 'hevc_mediacodec', 'vp9_mediacodec', 'av1_mediacodec',
    'aac', 'ac3', 'eac3', 'ac4', 'dca', 'truehd', 'mlp', 'opus', 'flac', 'vorbis', 'mp3', 'alac', 'wmav2', 'pcm_s16le',
    'srt', 'subrip', 'ass', 'ssa', 'webvtt', 'mov_text'
  ];
  const mediacodecDecoders = ['h264_mediacodec', 'hevc_mediacodec', 'vp9_mediacodec', 'av1_mediacodec'].filter(c =>
    decoderSet.has(c)
  );
  const avCodecSupportedMimeTypes: Record<
    string,
    { hardware: string | null; software: string | null; supported: boolean }
  > = {};
  for (const [codec, mime] of [
    ['h264', 'video/avc'],
    ['hevc', 'video/hevc'],
    ['vp9', 'video/x-vnd.on2.vp9'],
    ['av1', 'video/av01'],
    ['mpeg4', 'video/mp4v-es'],
    ['wmv3', 'video/x-ms-wmv'],
    ['theora', 'video/x-theora']
  ] as const) {
    const probed = detectFfmpegVideoDecoder(codec, decoderSet, 'auto-safe');
    avCodecSupportedMimeTypes[mime] = {
      hardware: probed.hardwareDecoder,
      software: probed.softwareDecoder,
      supported: probed.codecSupported
    };
  }
  const matched = keyCodecs.filter(c => decoderSet.has(c));
  return {
    ffmpegAvailable: true,
    serverless: IS_SERVERLESS,
    h264Encoder: caps.h264Encoder,
    supportsHttps: caps.supportsHttps,
    hwdecMode: mediacodecDecoders.length > 0 ? 'auto-safe' : 'software',
    mediacodecDecoders,
    decoders: matched.length > 0 ? matched : Array.from(decoderSet).slice(0, 40),
    avCodecSupportedMimeTypes
  };
}

export function sanitizeUrlForLog(rawUrl: string): string {
  const shortenPath = (pathname: string): string => {
    if (pathname.length <= 120) return pathname;
    return `${pathname.slice(0, 80)}…[${pathname.length} chars]`;
  };
  try {
    const u = new URL(rawUrl);
    const safePath = shortenPath(u.pathname);
    if (u.search) {
      return `${u.origin}${safePath}?[signed/query]`;
    }
    return `${u.origin}${safePath}`;
  } catch {
    return rawUrl.split('?')[0].slice(0, 120);
  }
}

/**
 * Extracts the `url` query parameter from `req.originalUrl` while preserving
 * signed URL query parameters (`X-Amz-*`, `+`, `%20`, `%2F`, `&`, `=`) verbatim.
 */
export function extractRawUrlQueryParam(req: Request): string {
  const rawOriginal = typeof req.originalUrl === 'string' ? req.originalUrl : req.url || '';
  const qIndex = rawOriginal.indexOf('?');
  if (qIndex === -1) {
    return typeof req.query?.url === 'string' ? req.query.url.trim() : '';
  }

  const queryStr = rawOriginal.slice(qIndex + 1);
  const urlMatch = queryStr.match(/(?:^|&)url=([\s\S]*)$/);
  if (!urlMatch) {
    return typeof req.query?.url === 'string' ? req.query.url.trim() : '';
  }

  const afterUrl = urlMatch[1];

  // Detect whether unencoded signed-URL query parameters leaked onto req.query
  const hasLeakedSignedParams =
    Boolean(req.query?.['X-Amz-Algorithm']) ||
    Boolean(req.query?.['X-Amz-Credential']) ||
    Boolean(req.query?.['X-Amz-Signature']) ||
    Boolean(req.query?.['X-Amz-Date']) ||
    Boolean(req.query?.['X-Amz-Expires']) ||
    Boolean(req.query?.['X-Amz-SignedHeaders']) ||
    Boolean(req.query?.['response-content-disposition']) ||
    Boolean(req.query?.['Signature']) ||
    Boolean(req.query?.['Key-Pair-Id']);

  let rawSegment: string;
  if (hasLeakedSignedParams) {
    // Capture up to the next known endpoint parameter
    const nextKnownParamIdx = afterUrl.search(
      /&(?:audio|start|transcodeVideo|audioDelay|headers|sub|offset)=/
    );
    rawSegment = nextKnownParamIdx === -1 ? afterUrl : afterUrl.slice(0, nextKnownParamIdx);
  } else {
    const firstAmpIdx = afterUrl.indexOf('&');
    rawSegment = firstAmpIdx === -1 ? afterUrl : afterUrl.slice(0, firstAmpIdx);
  }

  const trimmed = rawSegment.trim();
  if (!trimmed) return '';

  // Only decode if the outer URL parameter itself is percent-encoded (never turn '+' into ' ', never double-decode)
  if (/^(?:https?%3A%2F%2F|%2F)/i.test(trimmed)) {
    try {
      return decodeURIComponent(trimmed).trim();
    } catch {
      return trimmed;
    }
  }

  return trimmed;
}

function formatLanguage(code?: string): string {
  if (!code) return '';
  const clean = code.trim().toLowerCase();
  if (clean === 'und' || clean === 'unk' || clean === 'unknown') return '';
  if (LANG_LABELS[clean]) return LANG_LABELS[clean];
  const base = clean.split(/[-_]/)[0];
  if (LANG_LABELS[base]) return LANG_LABELS[base];
  return clean.toUpperCase();
}

function isPrivateIpAddress(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '').toLowerCase();
  if (clean === '::1' || clean === '::' || clean === '0.0.0.0') return true;
  if (clean.startsWith('::ffff:')) {
    const mapped = clean.slice(7);
    if (net.isIPv4(mapped)) return isPrivateIpAddress(mapped);
  }
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some(Number.isNaN)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    return false;
  }
  if (net.isIPv6(clean)) {
    if (/^(?:fe8|fe9|fea|feb|fc|fd)/i.test(clean)) return true;
    return false;
  }
  return false;
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase().trim();
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  if (net.isIP(h)) {
    return isPrivateIpAddress(h);
  }
  return false;
}

async function validatePublicHostnameDns(hostname: string): Promise<boolean> {
  const clean = hostname.replace(/^\[|\]$/g, '').trim();
  if (isPrivateOrBlockedHost(clean)) return false;
  if (net.isIP(clean)) return !isPrivateIpAddress(clean);
  try {
    const results = await dns.lookup(clean, { all: true });
    if (!results || results.length === 0) return true;
    for (const entry of results) {
      if (isPrivateIpAddress(entry.address)) return false;
    }
    return true;
  } catch {
    // Allow fetch to report actual DNS/network error cleanly
    return true;
  }
}

function sanitizeHeaderMap(input?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!input || typeof input !== 'object') return out;
  for (const [k, v] of Object.entries(input)) {
    if (!k || typeof v !== 'string') continue;
    const cleanKey = k.replace(/[\r\n:]/g, '').trim();
    const cleanVal = v.replace(/[\r\n]/g, '').trim();
    if (!cleanKey || !cleanVal) continue;
    if (/^(host|connection|content-length|transfer-encoding)$/i.test(cleanKey)) continue;
    out[cleanKey] = cleanVal;
  }
  return out;
}

function isSignedCloudStorageUrl(parsed: URL): boolean {
  const host = parsed.hostname.toLowerCase();
  if (
    host.endsWith('.r2.cloudflarestorage.com') ||
    host.endsWith('.r2.dev') ||
    host.endsWith('.amazonaws.com') ||
    host.includes('.backblazeb2.com') ||
    host.includes('.wasabisys.com') ||
    host === 'storage.googleapis.com' ||
    host.endsWith('.workers.dev') ||
    host.endsWith('.googleusercontent.com')
  ) {
    return true;
  }
  const sp = parsed.searchParams;
  return (
    sp.has('X-Amz-Algorithm') ||
    sp.has('X-Amz-Signature') ||
    sp.has('GoogleAccessId') ||
    sp.has('X-Goog-Signature') ||
    (sp.has('sign') && sp.has('t'))
  );
}

function getSignedUrlExpiryMs(rawUrl: string): number | null {
  try {
    const parsed = new URL(rawUrl);
    const amzDate = parsed.searchParams.get('X-Amz-Date');
    const amzExpires = parsed.searchParams.get('X-Amz-Expires');
    if (amzDate && amzExpires) {
      // Format: YYYYMMDDTHHMMSSZ
      const m = amzDate.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
      const expSec = parseInt(amzExpires, 10);
      if (m && Number.isFinite(expSec) && expSec > 0) {
        const issuedMs = Date.UTC(
          Number(m[1]),
          Number(m[2]) - 1,
          Number(m[3]),
          Number(m[4]),
          Number(m[5]),
          Number(m[6])
        );
        return issuedMs + expSec * 1000;
      }
    }
    const unixExp = parsed.searchParams.get('Expires') || parsed.searchParams.get('exp');
    if (unixExp && /^\d{9,12}$/.test(unixExp)) {
      return Number(unixExp) * 1000;
    }
  } catch {}
  return null;
}

export function resolveSafeUpstream(
  rawUrl: string,
  customHeaders?: Record<string, string>
): ResolvedUpstream | null {
  let trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('//')) {
    trimmed = `https:${trimmed}`;
  }

  // 1. Internal Pixeldrain proxy path or external Pixeldrain host URL (host-checked so R2 filenames containing "pixeldrain" aren't hijacked)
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

  const pdProxyMatch = trimmed.match(/^\/api\/proxy\/pixeldrain\/([a-zA-Z0-9_-]+)/i);
  let isPixeldrainHost = false;
  if (!pdProxyMatch && /^https?:\/\//i.test(trimmed)) {
    try {
      const h = new URL(trimmed).hostname.toLowerCase();
      isPixeldrainHost =
        h === 'pixeldrain.com' ||
        h.endsWith('.pixeldrain.com') ||
        h === 'pixeldrain.dev' ||
        h.endsWith('.pixeldrain.dev');
    } catch {}
  }

  const pdId = pdProxyMatch?.[1] || (isPixeldrainHost ? extractPDId(trimmed) : undefined);

  if ((pdProxyMatch || isPixeldrainHost) && pdId) {
    return {
      candidates: [`https://pixeldrain.com/api/file/${pdId}`],
      headers: {
        Accept: 'video/webm,video/ogg,video/*;q=0.9,application/ogg,audio/*;q=0.9,*/*;q=0.8'
      },
      isPixeldrain: true,
      isInternal: false,
      isSignedStorage: false
    };
  }

  // 2. Internal torrent HTTP range stream path (/api/torrent/stream?infoHash=...)
  if (trimmed.startsWith('/api/torrent/stream?')) {
    const port = getLocalServerPort();
    const localUrl = `http://127.0.0.1:${port}${trimmed}`;
    return {
      candidates: [localUrl],
      headers: {
        'User-Agent': 'PineappleTorrentTransmux/1.0'
      },
      isPixeldrain: false,
      isInternal: true,
      isSignedStorage: false
    };
  }

  // 3. Unwrap /api/proxy/stream?url=..., /api/proxy/transmux?url=..., or /api/proxy/transmux-hls/playlist.m3u8?url=...
  if (
    trimmed.startsWith('/api/proxy/stream?') ||
    trimmed.startsWith('/api/proxy/transmux?') ||
    trimmed.startsWith('/api/proxy/transmux-hls/') ||
    (IS_SERVERLESS && trimmed.startsWith('/api/proxy/hls?'))
  ) {
    try {
      const qIdx = trimmed.indexOf('?');
      const qs = trimmed.slice(qIdx + 1);
      const urlPartMatch = qs.match(/(?:^|&)url=([^&]+)/);
      const headersPartMatch = qs.match(/(?:^|&)headers=([^&]+)/);
      const innerUrlRaw = urlPartMatch?.[1];
      const innerUrl = innerUrlRaw
        ? /^(?:https?%3A%2F%2F|%2F)/i.test(innerUrlRaw)
          ? decodeURIComponent(innerUrlRaw)
          : innerUrlRaw
        : null;

      let mergedHeaders = customHeaders ? { ...customHeaders } : undefined;
      if (headersPartMatch?.[1]) {
        try {
          const parsedHeaders = JSON.parse(decodeURIComponent(headersPartMatch[1]));
          if (parsedHeaders && typeof parsedHeaders === 'object') {
            mergedHeaders = { ...parsedHeaders, ...(mergedHeaders || {}) };
          }
        } catch {}
      }
      if (innerUrl) {
        return resolveSafeUpstream(innerUrl, mergedHeaders);
      }
    } catch {
      return null;
    }
  }

  // 4. Internal HLS manifest proxy path (/api/proxy/hls?url=...) on persistent Node server
  if (trimmed.startsWith('/api/proxy/hls?')) {
    const port = getLocalServerPort();
    const localUrl = `http://127.0.0.1:${port}${trimmed}`;
    return {
      candidates: [localUrl],
      headers: {
        'User-Agent': 'PineappleHlsTransmux/1.0',
        Accept: 'application/vnd.apple.mpegurl, application/x-mpegURL, */*'
      },
      isPixeldrain: false,
      isInternal: true,
      isSignedStorage: false
    };
  }

  // 5. Direct external HTTP(S) URL with SSRF host validation
  if (!/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (isPrivateOrBlockedHost(parsed.hostname)) {
      return null;
    }

    const signedStorage = isSignedCloudStorageUrl(parsed);
    const isDramaStream =
      parsed.hostname.includes('kisskh') ||
      parsed.hostname.includes('mkvdrama') ||
      parsed.hostname.includes('onetouchtv') ||
      parsed.hostname.includes('dramacool');
    const isPenguOrHakuna =
      parsed.hostname.includes('pengu.uk') ||
      parsed.hostname.includes('shegu.net') ||
      parsed.hostname.includes('hakunaymatata.com');

    const safeHeaders: Record<string, string> = {
      'User-Agent': isPenguOrHakuna
        ? 'Dalvik/2.1.0 (Linux; U; Android 14; Pixel 8 Build/AP1A.240405.002)'
        : isDramaStream
        ? 'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
        : DEFAULT_USER_AGENT
    };

    // Only synthesize Referer/Origin for regular web CDNs; never inject them onto signed R2/S3/MovieBox/Pengu URLs
    if (!signedStorage && !isPenguOrHakuna && !isDramaStream) {
      safeHeaders.Referer = `${parsed.origin}/`;
      safeHeaders.Origin = parsed.origin;
    } else if (isDramaStream) {
      if (parsed.hostname.includes('kisskh')) {
        safeHeaders.Referer = 'https://kisskh.co/';
        safeHeaders.Origin = 'https://kisskh.co';
      } else if (parsed.hostname.includes('mkvdrama')) {
        safeHeaders.Referer = 'https://mkvdrama.com/';
        safeHeaders.Origin = 'https://mkvdrama.com';
      } else {
        safeHeaders.Referer = `${parsed.origin}/`;
        safeHeaders.Origin = parsed.origin;
      }
    }

    Object.assign(safeHeaders, sanitizeHeaderMap(customHeaders));

    return {
      // Preserve `trimmed` verbatim rather than parsed.toString() so query signing stays intact
      candidates: [trimmed],
      headers: safeHeaders,
      isPixeldrain: false,
      isInternal: false,
      isSignedStorage: signedStorage
    };
  } catch {
    return null;
  }
}

export async function resolveUpstreamTargets(
  rawUrl: string,
  customHeaders?: Record<string, string>,
  abortSignal?: AbortSignal
): Promise<ResolvedUpstream | null> {
  let trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('//')) {
    trimmed = `https:${trimmed}`;
  }

  // Unwrap /api/proxy/stream?url=..., /api/proxy/transmux?url=..., or /api/proxy/transmux-hls/ first so inner HubCloud URLs resolve too
  if (
    trimmed.startsWith('/api/proxy/stream?') ||
    trimmed.startsWith('/api/proxy/transmux?') ||
    trimmed.startsWith('/api/proxy/transmux-hls/')
  ) {
    try {
      const qIdx = trimmed.indexOf('?');
      const qs = trimmed.slice(qIdx + 1);
      const urlPartMatch = qs.match(/(?:^|&)url=([^&]+)/);
      const headersPartMatch = qs.match(/(?:^|&)headers=([^&]+)/);
      const innerUrlRaw = urlPartMatch?.[1];
      const innerUrl = innerUrlRaw
        ? /^(?:https?%3A%2F%2F|%2F)/i.test(innerUrlRaw)
          ? decodeURIComponent(innerUrlRaw)
          : innerUrlRaw
        : null;

      let mergedHeaders = customHeaders ? { ...customHeaders } : undefined;
      if (headersPartMatch?.[1]) {
        try {
          const parsedHeaders = JSON.parse(decodeURIComponent(headersPartMatch[1]));
          if (parsedHeaders && typeof parsedHeaders === 'object') {
            mergedHeaders = { ...parsedHeaders, ...(mergedHeaders || {}) };
          }
        } catch {}
      }
      if (innerUrl) {
        return resolveUpstreamTargets(innerUrl, mergedHeaders, abortSignal);
      }
    } catch {
      return null;
    }
  }

  if (isHubCloudUrl(trimmed)) {
    const hc = await resolveHubCloudStream(trimmed, abortSignal, { resolveTenGbps: true });
    if (!hc || hc.candidates.length === 0) return null;
    const allSigned = hc.candidates.every(c => {
      try {
        return isSignedCloudStorageUrl(new URL(c));
      } catch {
        return false;
      }
    });
    return {
      candidates: hc.candidates,
      headers: {
        ...hc.headers,
        ...sanitizeHeaderMap(customHeaders)
      },
      isPixeldrain: hc.resolvedVia === 'pixeldrain',
      isInternal: false,
      isSignedStorage: allSigned
    };
  }

  return resolveSafeUpstream(trimmed, customHeaders);
}

function buildFfmpegHeaderArg(headers: Record<string, string>): string {
  const clean = sanitizeHeaderMap(headers);
  const entries = Object.entries(clean);
  if (entries.length === 0) return '';
  return entries.map(([k, v]) => `${k}: ${v}`).join('\r\n') + '\r\n';
}

function parseUpstreamXmlError(bodySnippet: string): { code?: string; message?: string } {
  const codeMatch = bodySnippet.match(/<Code>([^<]+)<\/Code>/i);
  const msgMatch = bodySnippet.match(/<Message>([^<]+)<\/Message>/i);
  return {
    code: codeMatch?.[1]?.trim(),
    message: msgMatch?.[1]?.trim()
  };
}

async function readSmallSnippet(body: ReadableStream<Uint8Array> | null, maxBytes = 2048): Promise<string> {
  if (!body) return '';
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } catch {
  } finally {
    try { await reader.cancel(); } catch {}
  }
  if (chunks.length === 0) return '';
  return Buffer.concat(chunks.map(c => Buffer.from(c))).toString('utf8', 0, Math.min(total, maxBytes));
}

/**
 * Lightweight non-buffering HTTP preflight using GET Range: bytes=0-0 (never HEAD,
 * because SigV4 GET presigned URLs on Cloudflare R2 / S3 reject HEAD with 403).
 * Resolves redirects manually with SSRF validation on each hop.
 */
async function preflightCandidate(
  initialUrl: string,
  initialHeaders: Record<string, string>,
  isInternal: boolean,
  abortSignal?: AbortSignal
): Promise<PreflightResult> {
  let currentUrl = initialUrl;
  let currentHeaders = { ...initialHeaders };
  const maxRedirects = 5;
  let workerQuotaRetries = 0;
  let rateLimitRetries = 0;
  let transient5xxRetries = 0;
  let networkRetries = 0;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    let parsed: URL;
    try {
      parsed = new URL(currentUrl);
    } catch {
      return { ok: false, httpStatus: 400, error: 'Malformed upstream URL' };
    }

    if (!/^https?:$/i.test(parsed.protocol)) {
      return { ok: false, httpStatus: 400, error: 'Only HTTP/HTTPS upstream URLs are supported' };
    }

    if (!isInternal) {
      const hostAllowed = await validatePublicHostnameDns(parsed.hostname);
      if (!hostAllowed) {
        return { ok: false, httpStatus: 403, error: 'Blocked private or non-public upstream host' };
      }
    }

    // Never send Referer/Origin/Cookie/Authorization onto signed R2/S3 URLs; preserve explicit caller auth/cookie headers on Hakuna/Pengu streams
    const useAltUa = (currentHeaders as any)['X-Alt-UA'] === '1';
    const retriedCleanFlag = (currentHeaders as any)['X-Retried-Clean'] === '1';
    const requestHeaders: Record<string, string> = { ...currentHeaders };
    delete (requestHeaders as any)['X-Alt-UA'];
    delete (requestHeaders as any)['X-Retried-Clean'];

    const lowerHost = parsed.hostname.toLowerCase();
    const hasExplicitAuthHeaders = Boolean(
      requestHeaders.Cookie ||
        requestHeaders.cookie ||
        requestHeaders.Referer ||
        requestHeaders.referer ||
        requestHeaders.Authorization ||
        requestHeaders.authorization
    );
    const isHakunaOrPenguHost =
      lowerHost.includes('hakunaymatata.com') ||
      lowerHost.includes('pengu.uk') ||
      lowerHost.includes('shegu.net');
    if (isHakunaOrPenguHost && !hasExplicitAuthHeaders && !useAltUa) {
      requestHeaders['User-Agent'] = 'Dalvik/2.1.0 (Linux; U; Android 14; Pixel 8 Build/AP1A.240405.002)';
    }
    if (isSignedCloudStorageUrl(parsed) || (isHakunaOrPenguHost && !hasExplicitAuthHeaders)) {
      delete requestHeaders.Referer;
      delete requestHeaders.Origin;
      delete requestHeaders.Authorization;
      delete requestHeaders.Cookie;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Upstream connection timed out')), 45000);
    const onExternalAbort = () => controller.abort(new Error('Client disconnected'));
    if (abortSignal) {
      if (abortSignal.aborted) {
        clearTimeout(timer);
        return { ok: false, httpStatus: 499, error: 'Client disconnected' };
      }
      abortSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    let resp: globalThis.Response;
    try {
      resp = await fetch(currentUrl, {
        method: 'GET',
        headers: {
          ...requestHeaders,
          Range: transient5xxRetries > 0 ? 'bytes=0-1' : 'bytes=0-0'
        },
        redirect: 'manual',
        signal: controller.signal
      });
    } catch (err: any) {
      clearTimeout(timer);
      if (abortSignal) abortSignal.removeEventListener('abort', onExternalAbort);
      const isTimeout = err?.name === 'AbortError' || /timed out/i.test(String(err?.message || ''));
      if (abortSignal?.aborted) {
        return { ok: false, httpStatus: 499, error: 'Client disconnected' };
      }
      if (!isTimeout && networkRetries < 1 && !abortSignal?.aborted) {
        networkRetries += 1;
        if (isHakunaOrPenguHost && !useAltUa) {
          delete currentHeaders.Referer;
          delete currentHeaders.Origin;
          currentHeaders['User-Agent'] = DEFAULT_USER_AGENT;
          (currentHeaders as any)['X-Alt-UA'] = '1';
        }
        hop = Math.max(-1, hop - 1);
        await new Promise(r => setTimeout(r, 250));
        continue;
      }
      mirrorHealthTracker.recordFailure(currentUrl);
      return {
        ok: false,
        httpStatus: isTimeout ? 504 : 502,
        error: isTimeout ? 'Upstream media server timed out' : 'Failed to connect to upstream media server',
        detail: err?.message
      };
    } finally {
      clearTimeout(timer);
      if (abortSignal) abortSignal.removeEventListener('abort', onExternalAbort);
    }

    // Handle 3xx redirects manually so each hop undergoes SSRF validation & preserves signed URLs
    if (resp.status >= 300 && resp.status < 400) {
      try { await resp.body?.cancel(); } catch {}
      const loc = resp.headers.get('location');
      if (!loc) {
        return {
          ok: false,
          httpStatus: 502,
          upstreamStatus: resp.status,
          error: `Upstream returned redirect (${resp.status}) without Location header`
        };
      }
      let nextUrl: string;
      try {
        nextUrl = new URL(loc, currentUrl).toString();
      } catch {
        return { ok: false, httpStatus: 502, error: 'Upstream returned invalid redirect URL' };
      }
      // Strip origin-bound headers when crossing origins
      try {
        const nextParsed = new URL(nextUrl);
        if (nextParsed.origin !== parsed.origin) {
          delete currentHeaders.Referer;
          delete currentHeaders.Origin;
          delete currentHeaders.Authorization;
          delete currentHeaders.Cookie;
          if (isSignedCloudStorageUrl(nextParsed)) {
            currentHeaders = { 'User-Agent': currentHeaders['User-Agent'] || DEFAULT_USER_AGENT };
          }
        }
      } catch {}
      currentUrl = nextUrl;
      continue;
    }

    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    const acceptRanges = resp.headers.get('accept-ranges') || undefined;
    const contentRange = resp.headers.get('content-range') || '';
    let contentLength: number | undefined;
    const totalMatch = contentRange.match(/\/(\d+)$/);
    if (totalMatch) {
      contentLength = parseInt(totalMatch[1], 10);
    } else if (resp.status === 200 && resp.headers.get('content-length')) {
      const cl = parseInt(resp.headers.get('content-length') || '', 10);
      if (Number.isFinite(cl)) contentLength = cl;
    }

    // Some origins return 416 for Range: bytes=0-0 on empty files or reject Range header; treat non-2xx carefully
    if (resp.status === 416) {
      try { await resp.body?.cancel(); } catch {}
      return {
        ok: true,
        finalUrl: currentUrl,
        headers: currentHeaders,
        status: 200,
        contentType,
        contentLength,
        acceptRanges
      };
    }

    if (!resp.ok) {
      const snippet = await readSmallSnippet(resp.body, 2048);
      const xmlErr = parseUpstreamXmlError(snippet);
      let jsonErr: { value?: string; message?: string; error?: { code?: number; message?: string } } | null = null;
      if (snippet.trim().startsWith('{')) {
        try {
          jsonErr = JSON.parse(snippet);
        } catch {}
      }
      const errCode = jsonErr?.value || xmlErr.code;
      const errMsg = jsonErr?.error?.message || jsonErr?.message || xmlErr.message || '';
      const isQuotaExceeded = /quota|rateLimitExceeded|userRateLimitExceeded/i.test(`${errMsg} ${snippet}`);
      const isFileNotFound = /file\s*not\s*found/i.test(`${errMsg} ${snippet}`);

      // Round-robin Google Drive Cloudflare Workers often alternate 206 and 403 Quota Exceeded across requests;
      // retry transient worker 403 quota hits briefly before failing
      if (
        (resp.status === 403 || resp.status === 429) &&
        isQuotaExceeded &&
        !isFileNotFound &&
        (parsed.hostname.endsWith('.workers.dev') || parsed.hostname.includes('hubcloud')) &&
        workerQuotaRetries < 4 &&
        !abortSignal?.aborted
      ) {
        workerQuotaRetries += 1;
        hop = Math.max(-1, hop - 1);
        await new Promise(r => setTimeout(r, 45));
        continue;
      }

      // If host returned 428/403/429 when Referer or Desktop UA was present, retry once cleanly with Android UA & no Referer/Origin
      if (
        !retriedCleanFlag &&
        (resp.status === 428 ||
          ((resp.status === 403 || resp.status === 429) &&
            (requestHeaders.Referer || requestHeaders.Origin) &&
            !isSignedCloudStorageUrl(parsed))) &&
        !abortSignal?.aborted
      ) {
        delete currentHeaders.Referer;
        delete currentHeaders.Origin;
        if (resp.status === 428 || isHakunaOrPenguHost) {
          currentHeaders['User-Agent'] = 'Dalvik/2.1.0 (Linux; U; Android 14; Pixel 8 Build/AP1A.240405.002)';
        }
        (currentHeaders as any)['X-Retried-Clean'] = '1';
        hop = Math.max(-1, hop - 1);
        continue;
      }

      const isPixeldrainCaptcha =
        parsed.hostname.includes('pixeldrain.') &&
        (/rate_limited|captcha_required|hotlink/i.test(String(errCode || snippet)));

      // Transient HTTP 429 backoff for non-Pixeldrain media hosts (respects numeric Retry-After, capped at 1.5s)
      if (
        resp.status === 429 &&
        !isPixeldrainCaptcha &&
        rateLimitRetries < 2 &&
        !abortSignal?.aborted
      ) {
        const retryAfterHdr = resp.headers.get('retry-after');
        const parsedSec = retryAfterHdr && /^\d+$/.test(retryAfterHdr.trim())
          ? Number(retryAfterHdr.trim())
          : NaN;
        const waitMs = Number.isFinite(parsedSec) && parsedSec > 0
          ? Math.min(1500, parsedSec * 1000)
          : rateLimitRetries === 0 ? 450 : 900;
        if (isHakunaOrPenguHost && rateLimitRetries === 0 && !useAltUa) {
          delete currentHeaders.Referer;
          delete currentHeaders.Origin;
          currentHeaders['User-Agent'] = DEFAULT_USER_AGENT;
          (currentHeaders as any)['X-Alt-UA'] = '1';
        }
        rateLimitRetries += 1;
        hop = Math.max(-1, hop - 1);
        await new Promise(r => setTimeout(r, waitMs));
        continue;
      }

      // Retry transient 500/502/503/504 responses (common on PenguPlay / edge CDNs) with short backoff and UA toggle
      if (
        (resp.status === 500 || resp.status === 502 || resp.status === 503 || resp.status === 504) &&
        transient5xxRetries < 2 &&
        !abortSignal?.aborted
      ) {
        if (isHakunaOrPenguHost && transient5xxRetries === 0 && !useAltUa) {
          delete currentHeaders.Referer;
          delete currentHeaders.Origin;
          currentHeaders['User-Agent'] = DEFAULT_USER_AGENT;
          (currentHeaders as any)['X-Alt-UA'] = '1';
        }
        const waitMs = transient5xxRetries === 0 ? 300 : 650;
        transient5xxRetries += 1;
        hop = Math.max(-1, hop - 1);
        await new Promise(r => setTimeout(r, waitMs));
        continue;
      }
      const expiryMs = getSignedUrlExpiryMs(currentUrl);
      const looksExpired =
        (expiryMs !== null && Date.now() > expiryMs) ||
        /expired/i.test(xmlErr.message || snippet) ||
        /ExpiredToken/i.test(xmlErr.code || '');

      if (resp.status === 403) {
        return {
          ok: false,
          httpStatus: isFileNotFound ? 404 : 403,
          upstreamStatus: resp.status,
          code: errCode,
          error: isFileNotFound
            ? 'Upstream media file not found on remote host (HTTP 404)'
            : isQuotaExceeded
            ? 'Upstream Google Drive mirror download quota exceeded (HTTP 403). Switch to another server.'
            : isPixeldrainCaptcha
            ? 'Pixeldrain temporarily rate-limited this file (hotlink/captcha quota reached). Switch to another source.'
            : looksExpired
            ? 'Upstream signed URL has expired (HTTP 403)'
            : 'Upstream media access denied or signature invalid (HTTP 403)',
          detail: errMsg || errCode || 'Forbidden'
        };
      }
      if (resp.status === 401) {
        return {
          ok: false,
          httpStatus: 401,
          upstreamStatus: 401,
          code: errCode,
          error: 'Upstream media server requires authorization (HTTP 401)',
          detail: jsonErr?.message || xmlErr.message || 'Unauthorized'
        };
      }
      if (resp.status === 404 || resp.status === 410) {
        return {
          ok: false,
          httpStatus: resp.status,
          upstreamStatus: resp.status,
          code: errCode,
          error: `Upstream media file not found (HTTP ${resp.status})`,
          detail: jsonErr?.message || xmlErr.message || errCode
        };
      }
      if (resp.status === 429) {
        const retryAfterHdr = resp.headers.get('retry-after');
        const parsedSec = retryAfterHdr && /^\d+$/.test(retryAfterHdr.trim())
          ? Number(retryAfterHdr.trim())
          : NaN;
        const retryAfterMs = Number.isFinite(parsedSec) && parsedSec > 0
          ? Math.min(15_000, Math.max(3_000, parsedSec * 1000))
          : 8_000;
        return {
          ok: false,
          httpStatus: 429,
          upstreamStatus: 429,
          code: errCode,
          retryAfterMs,
          error: isPixeldrainCaptcha
            ? 'Pixeldrain rate-limited this file (HTTP 429). Switch to another source.'
            : 'Upstream media host rate-limited the request (HTTP 429). Try again shortly or switch to another source.',
          detail: jsonErr?.message || errCode
        };
      }
      return {
        ok: false,
        httpStatus: resp.status >= 500 ? 502 : resp.status,
        upstreamStatus: resp.status,
        code: errCode,
        error: `Upstream media server returned HTTP ${resp.status}`,
        detail: jsonErr?.message || xmlErr.message || snippet.slice(0, 180)
      };
    }

    // Success (200 or 206): immediately cancel body so we never buffer the file
    try { await resp.body?.cancel(); } catch {}

    // Guard against upstream returning HTML/XML/JSON error pages with HTTP 200
    if (NON_MEDIA_CONTENT_TYPES.some(t => contentType.includes(t))) {
      return {
        ok: false,
        httpStatus: 415,
        upstreamStatus: resp.status,
        error: `Upstream returned non-media content type (${contentType.split(';')[0]}) instead of a video stream`
      };
    }

    return {
      ok: true,
      finalUrl: currentUrl,
      headers: currentHeaders,
      status: resp.status,
      contentType,
      contentLength,
      acceptRanges
    };
  }

  return {
    ok: false,
    httpStatus: 502,
    error: 'Too many upstream redirects'
  };
}

const preflightCache = new Map<string, { result: PreflightSuccess; expiry: number }>();
const preflightFailureCache = new Map<string, { result: PreflightFailure; expiry: number }>();
const inFlightPreflights = new Map<string, Promise<PreflightResult>>();

async function preflightUpstream(
  resolved: ResolvedUpstream,
  abortSignal?: AbortSignal
): Promise<PreflightResult> {
  const cacheKey = !resolved.isInternal && resolved.candidates.length > 0 ? resolved.candidates[0] : null;
  if (cacheKey) {
    const cached = preflightCache.get(cacheKey);
    if (cached && Date.now() < cached.expiry) {
      return cached.result;
    }
    if (cached) {
      preflightCache.delete(cacheKey);
    }

    const cachedFail = preflightFailureCache.get(cacheKey);
    if (cachedFail && Date.now() < cachedFail.expiry) {
      return { ...cachedFail.result, fromCache: true };
    }
    if (cachedFail) {
      preflightFailureCache.delete(cacheKey);
    }

    const pending = inFlightPreflights.get(cacheKey);
    if (pending) {
      return pending;
    }
  }

  const runPreflight = async (): Promise<PreflightResult> => {
    let lastFailure: PreflightFailure = {
      ok: false,
      httpStatus: 502,
      error: 'No accessible upstream URL candidate found'
    };
    for (const candidate of resolved.candidates) {
      const check = await preflightCandidate(candidate, resolved.headers, resolved.isInternal, cacheKey ? undefined : abortSignal);
      if (check.ok) {
        if (cacheKey) {
          const expMs = getSignedUrlExpiryMs(candidate);
          const ttl = expMs !== null ? Math.min(300_000, expMs - 60_000 - Date.now()) : 300_000;
          if (ttl > 2_000) {
            if (preflightCache.size > 100) preflightCache.clear();
            preflightCache.set(cacheKey, { result: check, expiry: Date.now() + ttl });
          }
          preflightFailureCache.delete(cacheKey);
        }
        return check;
      }
      lastFailure = check;
      if (check.httpStatus === 499) return check;
    }
    if (cacheKey && (lastFailure.httpStatus === 429 || lastFailure.httpStatus === 502 || lastFailure.httpStatus === 504)) {
      if (preflightFailureCache.size > 100) preflightFailureCache.clear();
      const ttl =
        lastFailure.httpStatus === 429
          ? Math.min(15_000, Math.max(3_000, lastFailure.retryAfterMs || 8_000))
          : 10_000;
      preflightFailureCache.set(cacheKey, { result: lastFailure, expiry: Date.now() + ttl });
    }
    return lastFailure;
  };

  if (!cacheKey) {
    return runPreflight();
  }
  const promise = runPreflight().finally(() => {
    inFlightPreflights.delete(cacheKey);
  });
  inFlightPreflights.set(cacheKey, promise);
  return promise;
}

function parseFfmpegDurationSeconds(hms: string): number {
  const m = hms.trim().match(/^(\d+):(\d{2}):(\d{2}(?:\.\d+)?)$/);
  if (!m) return 0;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

function parseChannelsFromText(desc: string): number {
  if (/\b7\.1\b/i.test(desc)) return 8;
  if (/\b5\.1\b/i.test(desc)) return 6;
  if (/\bmono\b|\b1 channels?\b/i.test(desc)) return 1;
  const chMatch = desc.match(/\b(\d+)\s*channels?\b/i);
  if (chMatch) return Number(chMatch[1]) || 2;
  return 2;
}

const RAW_ELEMENTARY_AUDIO_FORMATS = new Set(['eac3', 'ac3', 'aac', 'mp3', 'dts', 'truehd', 'mlp', 'flac']);

export function isRawAudioMisprobe(
  formatName: string,
  videoStreamIndex: number | undefined,
  durationSec: number
): boolean {
  if (videoStreamIndex !== undefined) return false;
  if (!Number.isFinite(durationSec) || durationSec <= 0) return false;
  const primary = String(formatName || '').split(',')[0].trim().toLowerCase();
  if (!RAW_ELEMENTARY_AUDIO_FORMATS.has(primary)) return false;
  // Raw elementary audio headers parsed by FFmpeg without a container often produce wildly inflated
  // bitrate-estimated durations (e.g. 46120s / 12h48m for a 4.4 GB MKV/MP4 episode).
  return durationSec > 6 * 3600;
}

function parseFfmpegProbeStderr(stderr: string, upstreamSize = 0): any | null {
  if (!stderr || !/Input\s+#0,\s+/i.test(stderr)) return null;

  const inputMatch = stderr.match(/Input\s+#0,\s+([^,\r\n]+(?:,[^,\r\n]+)*?),\s+from\s+/i);
  const formatName = inputMatch ? inputMatch[1].trim().toLowerCase() : '';
  const durMatch = stderr.match(/Duration:\s*([0-9]+:[0-9]{2}:[0-9]{2}(?:\.[0-9]+)?)/i);
  const duration = durMatch ? parseFfmpegDurationSeconds(durMatch[1]) : 0;
  const startMatch = stderr.match(/Duration:[^\r\n]*?,\s*start:\s*(-?\d+(?:\.\d+)?)/i);
  const startTime = startMatch ? parseFloat(startMatch[1]) || 0 : 0;

  const lines = stderr.split(/\r?\n/);
  const streams: any[] = [];
  let currentStream: any | null = null;
  let inStreamMetadata = false;

  for (const line of lines) {
    const streamMatch = line.match(
      /^\s*Stream\s+#0:(\d+)(?:\[[^\]]+\])?(?:\(([^)]+)\))?:\s*(Video|Audio|Subtitle|Data|Attachment):\s*(.+)$/i
    );
    if (streamMatch) {
      const index = parseInt(streamMatch[1], 10);
      const lang = (streamMatch[2] || '').trim().toLowerCase();
      const rawType = streamMatch[3].toLowerCase();
      const rest = streamMatch[4].trim();

      const codecMatch = rest.match(/^([a-zA-Z0-9_]+)(?:\s*\(([^)]+)\))?/);
      let codecName = (codecMatch?.[1] || '').toLowerCase();
      if (codecName === 'none') codecName = '';
      const profile = codecMatch?.[2] || '';
      const isAttachedPic = /\(attached pic\)/i.test(rest);
      const isDolbyVision = /\b(?:dvhe|dvh1|dovi|dolby\s*vision)\b/i.test(rest);
      const isDolbyAtmos = /\b(?:dolby\s*atmos|atmos|joc)\b/i.test(rest);
      const resMatch = rest.match(/\b(\d{3,5})x(\d{3,5})\b/);
      const width = resMatch ? parseInt(resMatch[1], 10) : 0;
      const height = resMatch ? parseInt(resMatch[2], 10) : 0;
      const channels = rawType === 'audio' ? parseChannelsFromText(rest) : undefined;

      currentStream = {
        index,
        codec_type: rawType,
        codec_name: codecName,
        profile: isDolbyVision && !/dolby|dovi/i.test(profile) ? `${profile ? `${profile} ` : ''}Dolby Vision`.trim() : profile,
        isDolbyVision,
        isDolbyAtmos,
        width,
        height,
        channels,
        disposition: { attached_pic: isAttachedPic ? 1 : 0 },
        tags: lang ? { language: lang } : {}
      };
      streams.push(currentStream);
      inStreamMetadata = false;
      continue;
    }

    if (currentStream) {
      if (/DOVI configuration record/i.test(line)) {
        currentStream.isDolbyVision = true;
        if (!/dolby\s*vision|dovi/i.test(String(currentStream.profile || ''))) {
          currentStream.profile = `${currentStream.profile ? `${currentStream.profile} ` : ''}Dolby Vision`.trim();
        }
        continue;
      }
      if (/^\s*Metadata:\s*$/i.test(line)) {
        inStreamMetadata = true;
        continue;
      }
      if (inStreamMetadata) {
        const tagMatch = line.match(/^\s{4,}([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
        if (tagMatch) {
          const k = tagMatch[1].trim().toLowerCase();
          const v = tagMatch[2].trim();
          if (k === 'language' && v) currentStream.tags.language = v.toLowerCase();
          if (k === 'title' && v) currentStream.tags.title = v;
          if (k === 'handler_name' && v && !currentStream.tags.title && !/Handler|SoundHandler|VideoHandler|GPAC/i.test(v)) {
            currentStream.tags.title = v;
          }
          continue;
        }
        inStreamMetadata = false;
      }
      if (/^\s*Output\s+#|^\s*At least one output file/i.test(line)) {
        currentStream = null;
      }
    }
  }

  if (streams.length === 0) return null;
  return {
    format: {
      format_name: formatName,
      duration: duration > 0 ? String(duration) : '0',
      start_time: String(Number.isFinite(startTime) ? startTime : 0),
      size: upstreamSize > 0 ? String(upstreamSize) : '0'
    },
    streams
  };
}

async function runFfprobeViaFfmpeg(
  url: string,
  headers: Record<string, string>,
  upstreamSize = 0
): Promise<{ data: any | null; stderr: string }> {
  const ffmpegBin = resolveFfmpegExecutable();
  if (!ffmpegBin) {
    return { data: null, stderr: 'ffmpeg binary not available' };
  }
  const caps = await getFfmpegCapabilities();
  const { inputUrl, skipHeaders } = toFfmpegReadableInput(url, headers, caps.supportsHttps);
  return new Promise(resolve => {
    const headerArg = skipHeaders ? '' : buildFfmpegHeaderArg(headers);
    const args = [
      '-hide_banner',
      '-rw_timeout', '45000000',
      '-probesize', '1500000',
      '-analyzeduration', '1500000'
    ];
    if (headerArg) {
      args.push('-headers', headerArg);
    }
    args.push('-i', inputUrl);

    const proc = spawn(ffmpegBin, args, {
      stdio: ['ignore', 'ignore', 'pipe'],
      env: getFfmpegSpawnEnv(ffmpegBin)
    });
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { proc.kill('SIGKILL'); } catch {}
        const parsed = parseFfmpegProbeStderr(stderr, upstreamSize);
        resolve({ data: parsed, stderr: stderr || 'ffmpeg probe timed out' });
      }
    }, 22000);

    proc.stderr.on('data', chunk => {
      stderr += chunk.toString('utf8');
      if (stderr.length > 32768) stderr = stderr.slice(-32768);
      if (!settled && /At least one output file must be specified/i.test(stderr)) {
        settled = true;
        clearTimeout(timer);
        try { proc.kill('SIGKILL'); } catch {}
        const parsed = parseFfmpegProbeStderr(stderr, upstreamSize);
        resolve({ data: parsed, stderr: stderr.trim() });
      }
    });

    proc.on('error', err => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ data: null, stderr: err.message });
      }
    });

    proc.on('close', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const parsed = parseFfmpegProbeStderr(stderr, upstreamSize);
      resolve({ data: parsed, stderr: stderr.trim() });
    });
  });
}

function decodeIso639Packed(packed: number): string {
  const c1 = ((packed >> 10) & 0x1f) + 0x60;
  const c2 = ((packed >> 5) & 0x1f) + 0x60;
  const c3 = (packed & 0x1f) + 0x60;
  const code = String.fromCharCode(c1, c2, c3).toLowerCase();
  return /^[a-z]{3}$/.test(code) ? code : 'und';
}

function readEbmlVintId(buf: Buffer, pos: number): { id: number; len: number } | null {
  if (pos >= buf.length) return null;
  const first = buf[pos];
  if (first === 0) return null;
  let len = 1;
  let mask = 0x80;
  while (len <= 4 && (first & mask) === 0) {
    mask >>= 1;
    len++;
  }
  if (len > 4 || pos + len > buf.length) return null;
  let id = 0;
  for (let i = 0; i < len; i++) {
    id = (id * 256) + buf[pos + i];
  }
  return { id, len };
}

function readEbmlVintSize(buf: Buffer, pos: number): { size: number; len: number; unknown: boolean } | null {
  if (pos >= buf.length) return null;
  const first = buf[pos];
  if (first === 0) return null;
  let len = 1;
  let mask = 0x80;
  while (len <= 8 && (first & mask) === 0) {
    mask >>= 1;
    len++;
  }
  if (len > 8 || pos + len > buf.length) return null;
  let size = first & (mask - 1);
  let allOnes = size === (mask - 1);
  for (let i = 1; i < len; i++) {
    size = size * 256 + buf[pos + i];
    if (buf[pos + i] !== 0xff) allOnes = false;
  }
  return { size, len, unknown: allOnes };
}

function readEbmlUint(buf: Buffer, start: number, len: number): number {
  let val = 0;
  for (let i = 0; i < len && start + i < buf.length; i++) {
    val = val * 256 + buf[start + i];
  }
  return val;
}

function readEbmlFloat(buf: Buffer, start: number, len: number): number {
  if (len === 4 && start + 4 <= buf.length) return buf.readFloatBE(start);
  if (len === 8 && start + 8 <= buf.length) return buf.readDoubleBE(start);
  return 0;
}

function parseMkvBufferMetadata(buf: Buffer, totalSize = 0): any | null {
  if (buf.length < 16 || buf[0] !== 0x1a || buf[1] !== 0x45 || buf[2] !== 0xdf || buf[3] !== 0xa3) {
    return null;
  }

  let timecodeScale = 1_000_000;
  let rawDuration = 0;
  let firstClusterTimecode: number | null = null;
  const streams: any[] = [];

  const scanContainer = (start: number, end: number, depth: number) => {
    let pos = start;
    while (pos < end - 2) {
      const idInfo = readEbmlVintId(buf, pos);
      if (!idInfo) break;
      const sizeInfo = readEbmlVintSize(buf, pos + idInfo.len);
      if (!sizeInfo) break;
      const dataStart = pos + idInfo.len + sizeInfo.len;
      const dataEnd = sizeInfo.unknown ? end : Math.min(end, dataStart + sizeInfo.size);

      if (idInfo.id === 0x18538067 || idInfo.id === 0x1549a966 || idInfo.id === 0x1654ae6b) {
        // Segment / Info / Tracks
        scanContainer(dataStart, dataEnd, depth + 1);
      } else if (idInfo.id === 0x1f43b675 && firstClusterTimecode === null) {
        // First Cluster -> extract Cluster Timecode (0xe7) to map PTS origin
        let cPos = dataStart;
        while (cPos < dataEnd - 2) {
          const cid = readEbmlVintId(buf, cPos);
          if (!cid) break;
          const csz = readEbmlVintSize(buf, cPos + cid.len);
          if (!csz) break;
          const cDataStart = cPos + cid.len + csz.len;
          const cDataEnd = csz.unknown ? dataEnd : Math.min(dataEnd, cDataStart + csz.size);
          if (cid.id === 0xe7) {
            firstClusterTimecode = readEbmlUint(buf, cDataStart, cDataEnd - cDataStart);
            break;
          }
          if (cDataEnd <= cPos) break;
          cPos = cDataEnd;
        }
      } else if (idInfo.id === 0x2ad7b1) {
        timecodeScale = readEbmlUint(buf, dataStart, dataEnd - dataStart) || 1_000_000;
      } else if (idInfo.id === 0x4489) {
        rawDuration = readEbmlFloat(buf, dataStart, dataEnd - dataStart);
      } else if (idInfo.id === 0xae) {
        // TrackEntry
        let tPos = dataStart;
        let trackType = 0;
        let codecId = '';
        let language = 'und';
        let title = '';
        let width = 0;
        let height = 0;
        let channels = 2;
        while (tPos < dataEnd - 2) {
          const tid = readEbmlVintId(buf, tPos);
          if (!tid) break;
          const tsz = readEbmlVintSize(buf, tPos + tid.len);
          if (!tsz) break;
          const tDataStart = tPos + tid.len + tsz.len;
          const tDataEnd = tsz.unknown ? dataEnd : Math.min(dataEnd, tDataStart + tsz.size);
          if (tid.id === 0x83) {
            trackType = readEbmlUint(buf, tDataStart, tDataEnd - tDataStart);
          } else if (tid.id === 0x86) {
            codecId = buf.toString('utf8', tDataStart, tDataEnd).replace(/\0/g, '').trim();
          } else if (tid.id === 0x22b59c || tid.id === 0x22b59d) {
            const l = buf.toString('utf8', tDataStart, tDataEnd).replace(/\0/g, '').trim().toLowerCase();
            if (l) language = l;
          } else if (tid.id === 0x536e) {
            title = buf.toString('utf8', tDataStart, tDataEnd).replace(/\0/g, '').trim();
          } else if (tid.id === 0xe0 || tid.id === 0xe1) {
            // Video / Audio sub-container
            let sPos = tDataStart;
            while (sPos < tDataEnd - 2) {
              const sid = readEbmlVintId(buf, sPos);
              if (!sid) break;
              const ssz = readEbmlVintSize(buf, sPos + sid.len);
              if (!ssz) break;
              const sDataStart = sPos + sid.len + ssz.len;
              const sDataEnd = Math.min(tDataEnd, sDataStart + ssz.size);
              if (sid.id === 0xb0) width = readEbmlUint(buf, sDataStart, sDataEnd - sDataStart);
              if (sid.id === 0xba) height = readEbmlUint(buf, sDataStart, sDataEnd - sDataStart);
              if (sid.id === 0x9f) channels = readEbmlUint(buf, sDataStart, sDataEnd - sDataStart) || 2;
              if (sDataEnd <= sPos) break;
              sPos = sDataEnd;
            }
          }
          if (tDataEnd <= tPos) break;
          tPos = tDataEnd;
        }

        const codecMap: Record<string, string> = {
          'V_MPEG4/ISO/AVC': 'h264',
          'V_MPEGH/ISO/HEVC': 'hevc',
          'V_AV1': 'av1',
          'V_VP9': 'vp9',
          'A_AAC': 'aac',
          'A_EAC3': 'eac3',
          'A_AC3': 'ac3',
          'A_AC3/BSID9': 'ac3',
          'A_AC3/BSID10': 'ac3',
          'A_AC4': 'ac4',
          'A_DTS': 'dts',
          'A_TRUEHD': 'truehd',
          'A_MLP': 'mlp',
          'A_OPUS': 'opus',
          'A_VORBIS': 'vorbis',
          'A_FLAC': 'flac',
          'A_MPEG/L3': 'mp3',
          'S_TEXT/UTF8': 'subrip',
          'S_TEXT/ASS': 'ass',
          'S_TEXT/SSA': 'ssa',
          'S_TEXT/WEBVTT': 'webvtt'
        };
        const baseCodec = codecMap[codecId] || codecMap[codecId.split('/')[0]] || codecId.toLowerCase();
        const codecType = trackType === 1 ? 'video' : trackType === 2 ? 'audio' : trackType === 17 ? 'subtitle' : 'other';
        const trackEntrySlice = buf.subarray(dataStart, dataEnd);
        const isDolbyVision =
          codecType === 'video' &&
          (trackEntrySlice.includes(Buffer.from('dvcC')) ||
            trackEntrySlice.includes(Buffer.from('dvvC')) ||
            trackEntrySlice.includes(Buffer.from('DOVI')) ||
            /dolby\s*vision|\bdovi\b/i.test(title));
        const isDolbyAtmos = codecType === 'audio' && /\b(?:atmos|joc)\b/i.test(title);
        if (codecType !== 'other') {
          streams.push({
            index: streams.length,
            codec_type: codecType,
            codec_name: baseCodec,
            profile: isDolbyVision ? 'Dolby Vision' : '',
            isDolbyVision,
            isDolbyAtmos,
            width,
            height,
            channels,
            disposition: { attached_pic: 0 },
            tags: { language, ...(title ? { title } : {}) }
          });
        }
      }

      if (dataEnd <= pos) break;
      pos = dataEnd;
    }
  };

  scanContainer(0, buf.length, 0);
  if (streams.length === 0) return null;
  const durationSec = rawDuration > 0 ? (rawDuration * timecodeScale) / 1e9 : 0;
  const startSec =
    firstClusterTimecode !== null && firstClusterTimecode > 0
      ? (firstClusterTimecode * timecodeScale) / 1e9
      : 0;
  return {
    format: {
      format_name: 'matroska,webm',
      duration: durationSec > 0 ? String(durationSec) : '0',
      start_time: String(startSec),
      size: totalSize > 0 ? String(totalSize) : '0'
    },
    streams
  };
}

export function parseMp4BufferMetadata(buf: Buffer, totalSize = 0): any | null {
  const moovIdx = buf.indexOf(Buffer.from('moov'));
  if (moovIdx < 4) return null;
  const moovStart = moovIdx - 4;
  const moovLen = buf.readUInt32BE(moovStart);
  const moovEnd = Math.min(buf.length, moovStart + (moovLen > 8 ? moovLen : buf.length - moovStart));

  let durationSec = 0;
  const streams: any[] = [];

  const iterBoxes = (start: number, end: number, cb: (type: string, bodyStart: number, boxEnd: number) => void) => {
    let pos = start;
    while (pos + 8 <= end) {
      let size = buf.readUInt32BE(pos);
      const type = buf.toString('ascii', pos + 4, pos + 8);
      let headerSize = 8;
      if (size === 1 && pos + 16 <= end) {
        size = Number(buf.readBigUInt64BE(pos + 8));
        headerSize = 16;
      } else if (size === 0) {
        size = end - pos;
      }
      if (size < headerSize) break;
      const boxEnd = Math.min(end, pos + size);
      cb(type, pos + headerSize, boxEnd);
      if (boxEnd <= pos) break;
      pos = boxEnd;
    }
  };

  iterBoxes(moovStart + 8, moovEnd, (type, bodyStart, boxEnd) => {
    if (type === 'mvhd') {
      const version = buf[bodyStart];
      if (version === 0 && bodyStart + 20 <= boxEnd) {
        const timescale = buf.readUInt32BE(bodyStart + 12) || 1;
        const dur = buf.readUInt32BE(bodyStart + 16);
        durationSec = dur / timescale;
      } else if (version === 1 && bodyStart + 32 <= boxEnd) {
        const timescale = buf.readUInt32BE(bodyStart + 20) || 1;
        const dur = Number(buf.readBigUInt64BE(bodyStart + 24));
        durationSec = dur / timescale;
      }
    } else if (type === 'trak') {
      let handlerType = '';
      let language = 'und';
      let codecName = '';
      let width = 0;
      let height = 0;
      let channels = 2;
      let title = '';
      let isDolbyVision = false;
      let isDolbyAtmos = false;

      const parseMdia = (mStart: number, mEnd: number) => {
        iterBoxes(mStart, mEnd, (mt, ms, me) => {
          if (mt === 'mdhd') {
            const ver = buf[ms];
            const langOffset = ver === 1 ? ms + 28 : ms + 16;
            if (langOffset + 2 <= me) {
              language = decodeIso639Packed(buf.readUInt16BE(langOffset));
            }
          } else if (mt === 'hdlr') {
            if (ms + 12 <= me) {
              handlerType = buf.toString('ascii', ms + 8, ms + 12);
              if (ms + 24 < me) {
                const rawName = buf.toString('utf8', ms + 24, me).replace(/\0/g, '').trim();
                if (rawName && !/Handler|GPAC|IsoMedia/i.test(rawName)) title = rawName;
              }
            }
          } else if (mt === 'elng') {
            if (ms + 4 < me) {
              const extLang = buf.toString('utf8', ms + 4, me).replace(/\0/g, '').trim().toLowerCase();
              if (extLang) language = extLang;
            }
          } else if (mt === 'minf') {
            iterBoxes(ms, me, (it, is, ie) => {
              if (it === 'stbl') {
                iterBoxes(is, ie, (st, ss, se) => {
                  if (st === 'stsd' && ss + 16 <= se) {
                    const entrySize = buf.readUInt32BE(ss + 8);
                    const fourcc = buf.toString('ascii', ss + 12, ss + 16).toLowerCase();
                    const map: Record<string, string> = {
                      avc1: 'h264',
                      avc3: 'h264',
                      dva1: 'h264',
                      dvav: 'h264',
                      hvc1: 'hevc',
                      hev1: 'hevc',
                      dvh1: 'hevc',
                      dvhe: 'hevc',
                      av01: 'av1',
                      dav1: 'av1',
                      vp09: 'vp9',
                      mp4a: 'aac',
                      'ec-3': 'eac3',
                      'ac-3': 'ac3',
                      'ac-4': 'ac4',
                      mlpa: 'truehd',
                      'mlp ': 'mlp',
                      dtsc: 'dts',
                      'dts+': 'dts',
                      dtsh: 'dts',
                      dtsl: 'dts',
                      dtse: 'dts',
                      alac: 'alac',
                      flac: 'flac',
                      lpcm: 'pcm_s16le',
                      opus: 'opus',
                      tx3g: 'mov_text'
                    };
                    codecName = map[fourcc] || fourcc;
                    const stsdSlice = buf.subarray(ss, se);
                    if (
                      ['dvh1', 'dvhe', 'dva1', 'dvav', 'dav1'].includes(fourcc) ||
                      stsdSlice.includes(Buffer.from('dvcC')) ||
                      stsdSlice.includes(Buffer.from('dvvC'))
                    ) {
                      isDolbyVision = true;
                    }
                    if (handlerType === 'vide' && ss + 44 <= se && entrySize > 40) {
                      width = buf.readUInt16BE(ss + 32);
                      height = buf.readUInt16BE(ss + 34);
                    } else if (handlerType === 'soun' && ss + 36 <= se && entrySize > 30) {
                      channels = buf.readUInt16BE(ss + 24) || 2;
                    }
                  }
                });
              }
            });
          }
        });
      };

      iterBoxes(bodyStart, boxEnd, (tt, ts, te) => {
        if (tt === 'mdia') parseMdia(ts, te);
        if (tt === 'udta') {
          const nameIdx = buf.subarray(ts, te).indexOf(Buffer.from('name'));
          if (nameIdx >= 4 && ts + nameIdx + 4 < te) {
            const nLen = Math.min(64, buf.readUInt32BE(ts + nameIdx - 4) - 8);
            if (nLen > 0) {
              const nm = buf.toString('utf8', ts + nameIdx + 4, ts + nameIdx + 4 + nLen).replace(/\0/g, '').trim();
              if (nm) title = nm;
            }
          }
        }
      });

      const codecType =
        handlerType === 'vide' ? 'video' : handlerType === 'soun' ? 'audio' : handlerType === 'sbtl' || handlerType === 'subt' || handlerType === 'text' ? 'subtitle' : 'data';

      if (codecType === 'audio' && /\b(?:atmos|joc)\b/i.test(title)) {
        isDolbyAtmos = true;
      }

      if (codecType !== 'data') {
        streams.push({
          index: streams.length,
          codec_type: codecType,
          codec_name: codecName,
          profile: isDolbyVision ? 'Dolby Vision Main 10' : codecName === 'hevc' ? 'Main 10' : '',
          isDolbyVision,
          isDolbyAtmos,
          width,
          height,
          channels,
          disposition: { attached_pic: 0 },
          tags: { language, ...(title ? { title } : {}) }
        });
      }
    }
  });

  if (streams.length === 0) return null;
  return {
    format: {
      format_name: 'mov,mp4,m4a,3gp,3g2,mj2',
      duration: durationSec > 0 ? String(durationSec) : '0',
      size: totalSize > 0 ? String(totalSize) : '0'
    },
    streams
  };
}

async function runPureJsRangeProbe(
  url: string,
  headers: Record<string, string>,
  upstreamSize = 0
): Promise<any | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const resp = await fetch(url, {
      headers: { ...headers, Range: 'bytes=0-524287' },
      redirect: 'follow',
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!resp.ok && resp.status !== 206) return null;

    const cr = resp.headers.get('content-range') || '';
    const totalMatch = cr.match(/\/(\d+)$/);
    const totalBytes = totalMatch ? parseInt(totalMatch[1], 10) : upstreamSize;
    const buf = Buffer.from(await resp.arrayBuffer());

    const mkv = parseMkvBufferMetadata(buf, totalBytes);
    if (mkv) return mkv;
    const mp4 = parseMp4BufferMetadata(buf, totalBytes);
    if (mp4) return mp4;

    // Non-faststart MP4 may keep `moov` at tail of file
    if (totalBytes > 524288 && buf.includes(Buffer.from('ftyp'))) {
      const tailStart = Math.max(0, totalBytes - 524288);
      const tailCtrl = new AbortController();
      const tailTimer = setTimeout(() => tailCtrl.abort(), 8000);
      const tailResp = await fetch(url, {
        headers: { ...headers, Range: `bytes=${tailStart}-${totalBytes - 1}` },
        redirect: 'follow',
        signal: tailCtrl.signal
      });
      clearTimeout(tailTimer);
      if (tailResp.ok || tailResp.status === 206) {
        const tailBuf = Buffer.from(await tailResp.arrayBuffer());
        const tailMp4 = parseMp4BufferMetadata(tailBuf, totalBytes);
        if (tailMp4) return tailMp4;
      }
    }
  } catch {}
  return null;
}

async function probeResolvedTarget(
  cacheKey: string,
  candidateUrl: string,
  headers: Record<string, string>,
  rawUrlForExpiryCheck: string,
  upstreamSize = 0,
  supportsRange = true
): Promise<{ result: MediaProbeResult | null; errorDetail?: string }> {
  const cached = probeCache.get(cacheKey);
  if (cached && Date.now() < cached.expiry) {
    return { result: cached.data };
  }

  const pending = probeInFlight.get(cacheKey);
  if (pending) {
    const res = await pending;
    return { result: res };
  }

  let lastError = '';
  const task = (async (): Promise<MediaProbeResult | null> => {
    try {
      // Try Pure-JS Range probe first on all runtimes for instant <250ms header parsing before spawning ffmpeg
      let json: any = null;
      let stderr = '';
      const jsParsed = await runPureJsRangeProbe(candidateUrl, headers, upstreamSize);
      if (
        jsParsed &&
        Array.isArray(jsParsed.streams) &&
        jsParsed.streams.length > 0 &&
        parseFloat(jsParsed.format?.duration || '0') > 0
      ) {
        json = jsParsed;
      }
      if (!json) {
        const ffRes = await runFfprobeViaFfmpeg(candidateUrl, headers, upstreamSize);
        json = ffRes.data;
        stderr = ffRes.stderr;
      }
      if (!json || !Array.isArray(json.streams) || json.streams.length === 0) {
        const jsParsed = await runPureJsRangeProbe(candidateUrl, headers, upstreamSize);
        if (jsParsed && Array.isArray(jsParsed.streams) && jsParsed.streams.length > 0) {
          json = jsParsed;
        }
      }
      if (!json || !Array.isArray(json.streams) || json.streams.length === 0) {
        lastError = stderr || 'No media streams detected';
        return null;
      }

      const streams: any[] = json.streams;
      const format = json.format || {};
      const formatName = String(format.format_name || '').toLowerCase();
      const rawDuration = parseFloat(format.duration) || 0;
      const size = parseInt(format.size, 10) || upstreamSize || 0;

      // Prefer real video stream (exclude attached_pic cover art)
      const videoStream =
        streams.find(s => s.codec_type === 'video' && Number(s.disposition?.attached_pic || 0) === 0) ||
        streams.find(s => s.codec_type === 'video');
      const videoCodec = String(videoStream?.codec_name || '').toLowerCase();
      const videoProfile = String(videoStream?.profile || '');
      const videoStreamIndex = videoStream && Number.isFinite(Number(videoStream.index)) ? Number(videoStream.index) : undefined;
      const duration = isRawAudioMisprobe(formatName, videoStreamIndex, rawDuration) ? 0 : rawDuration;
      const width = Number(videoStream?.width || 0);
      const height = Number(videoStream?.height || 0);

      const isDolbyVision =
        Boolean(videoStream?.isDolbyVision) ||
        /\b(?:dovi|dolby\s*vision|dvhe|dvh1|dva1|dav1)\b/i.test(
          `${videoProfile} ${videoStream?.codec_tag_string || ''}`
        );
      // Only direct-copy standard 8-bit non-Dolby-Vision H.264 (Android WebView rejects 10-bit High 10 / HEVC / AV1 / DoVi in MP4 on most devices)
      const is10Bit = /10/i.test(videoProfile);
      const canCopyVideo = videoCodec === 'h264' && !is10Bit && !isDolbyVision;

      const audioTracks: ProbedAudioTrack[] = [];
      const subtitleTracks: ProbedSubtitleTrack[] = [];

      let audioOrdinal = 0;
      let subOrdinal = 0;

      for (const st of streams) {
        if (st.codec_type === 'audio') {
          const langCode = String(st.tags?.language || '').toLowerCase();
          const langLabel = formatLanguage(langCode);
          const rawTitle = String(st.tags?.title || '').trim();
          const codec = String(st.codec_name || '').toLowerCase();
          const channels = Number(st.channels || 2);
          const hasAtmos = Boolean(st.isDolbyAtmos) || /\b(?:atmos|joc)\b/i.test(rawTitle);
          const codecTag =
            codec === 'eac3'
              ? hasAtmos
                ? 'DD+ Atmos'
                : 'DD+'
              : codec === 'ac3'
              ? 'AC3'
              : codec === 'truehd'
              ? hasAtmos
                ? 'TrueHD Atmos'
                : 'TrueHD'
              : codec === 'ac4'
              ? 'AC-4'
              : codec.toUpperCase();
          const chTag = channels === 6 ? '5.1' : channels === 8 ? '7.1' : channels === 2 ? '2.0' : `${channels}ch`;

          let label = rawTitle || langLabel || `Audio Track ${audioOrdinal + 1}`;
          if (langLabel && rawTitle && !rawTitle.toLowerCase().includes(langLabel.toLowerCase())) {
            label = `${langLabel} — ${rawTitle}`;
          }
          if (codecTag) {
            label = `${label} (${codecTag} ${chTag})`;
          }

          audioTracks.push({
            index: audioOrdinal,
            streamIndex: Number(st.index),
            language: langCode || 'und',
            label,
            codec,
            channels
          });
          audioOrdinal++;
        } else if (st.codec_type === 'subtitle') {
          const codec = String(st.codec_name || '').toLowerCase();
          if (TEXT_SUBTITLE_CODECS.has(codec)) {
            const langCode = String(st.tags?.language || '').toLowerCase();
            const langLabel = formatLanguage(langCode);
            const rawTitle = String(st.tags?.title || '').trim();
            let label = rawTitle || langLabel || `Subtitle ${subOrdinal + 1}`;
            if (langLabel && rawTitle && !rawTitle.toLowerCase().includes(langLabel.toLowerCase())) {
              label = `${langLabel} — ${rawTitle}`;
            }

            subtitleTracks.push({
              index: subOrdinal,
              streamIndex: Number(st.index),
              language: langCode || 'und',
              label,
              codec
            });
          }
          subOrdinal++;
        }
      }

      if (videoStreamIndex === undefined && audioTracks.length === 0) {
        lastError = 'No playable video or audio streams found in container';
        return null;
      }

      const isUnsupportedContainer =
        formatName.includes('matroska') ||
        formatName.includes('avi') ||
        formatName.includes('flv') ||
        formatName.includes('mpegts');
      const hasUnsafeAudio = audioTracks.some(a => BROWSER_UNSAFE_AUDIO.has(a.codec));
      const hasDolbyAudio = audioTracks.some(a => ['ac3', 'eac3', 'truehd', 'mlp', 'ac4'].includes(a.codec));
      const needsRemux = isUnsupportedContainer || !canCopyVideo || hasUnsafeAudio;
      const canTransmux = await hasFfmpegBinary();
      const videoMimeType = mapFfmpegVideoCodecToMime(videoCodec, formatName);
      const colorTransfer = String(videoStream?.color_transfer || '').toLowerCase();
      const colorPrimaries = String(videoStream?.color_primaries || '').toLowerCase();
      const isHdr =
        isDolbyVision ||
        colorTransfer.includes('smpte2084') ||
        colorTransfer.includes('arib-std-b67') ||
        (is10Bit && colorPrimaries.includes('bt2020'));
      let ffmpegDecoder: FfmpegDecoderProbe | undefined;
      if (canTransmux && videoCodec) {
        const decoderSet = await getSupportedDecoders();
        ffmpegDecoder = detectFfmpegVideoDecoder(videoCodec, decoderSet, 'auto-safe');
      }

      const rawStartTime = parseFloat(String(videoStream?.start_time ?? format.start_time ?? '0'));
      const startTime = Number.isFinite(rawStartTime) ? rawStartTime : 0;

      const result: MediaProbeResult = {
        duration,
        startTime,
        size,
        formatName,
        videoCodec,
        videoMimeType,
        videoProfile,
        isDolbyVision,
        isHdr,
        videoStreamIndex,
        width,
        height,
        canCopyVideo,
        isUnsupportedContainer,
        hasUnsafeAudio,
        hasDolbyAudio,
        needsRemux,
        hasMultipleAudio: audioTracks.length > 1,
        canTransmux,
        isServerless: IS_SERVERLESS,
        supportsRange,
        ffmpegDecoder,
        audioTracks,
        subtitleTracks,
        upstreamUrl: candidateUrl
      };

      const signedExp = getSignedUrlExpiryMs(rawUrlForExpiryCheck);
      let ttl = PROBE_CACHE_TTL_MS;
      if (signedExp !== null) {
        const remaining = signedExp - Date.now();
        if (remaining <= 0) ttl = 0;
        else ttl = Math.min(ttl, remaining);
      }
      if (ttl > 0) {
        probeCache.set(cacheKey, { data: result, expiry: Date.now() + ttl });
      }
      return result;
    } finally {
      probeInFlight.delete(cacheKey);
    }
  })();

  probeInFlight.set(cacheKey, task);
  const res = await task;
  return { result: res, errorDetail: lastError || undefined };
}

export async function probeMediaStreamDetailed(
  rawUrl: string,
  customHeaders?: Record<string, string>
): Promise<{ probe: MediaProbeResult | null; failure?: PreflightFailure }> {
  const resolved = await resolveUpstreamTargets(rawUrl, customHeaders);
  if (!resolved) {
    return {
      probe: null,
      failure: { ok: false, httpStatus: 400, error: 'Invalid or inaccessible upstream media URL' }
    };
  }

  const cacheKey = resolved.candidates[0];
  const cached = probeCache.get(cacheKey);
  if (cached && Date.now() < cached.expiry) {
    return { probe: cached.data };
  }

  let lastFailure: PreflightFailure | undefined;
  for (const candidate of resolved.candidates) {
    const preflight = await preflightCandidate(candidate, resolved.headers, resolved.isInternal);
    if (!preflight.ok) {
      lastFailure = preflight;
      if (isHubCloudUrl(rawUrl) && (preflight.httpStatus === 403 || preflight.httpStatus === 404)) {
        invalidateHubCloudCache(rawUrl);
      }
      continue;
    }
    const { result } = await probeResolvedTarget(
      cacheKey,
      preflight.finalUrl,
      preflight.headers,
      candidate,
      preflight.contentLength || 0,
      preflight.status === 206 || /bytes/i.test(preflight.acceptRanges || '')
    );
    if (result) return { probe: result };
  }

  return { probe: null, failure: lastFailure };
}

export async function probeMediaStream(
  rawUrl: string,
  customHeaders?: Record<string, string>
): Promise<MediaProbeResult | null> {
  const { probe } = await probeMediaStreamDetailed(rawUrl, customHeaders);
  return probe;
}

function parseByteRangeHeader(rangeHeader?: string): { start: number; end?: number } | null {
  if (!rangeHeader) return null;
  const m = rangeHeader.trim().match(/^bytes=(\d+)-(\d*)$/i);
  if (!m) return null;
  const start = parseInt(m[1], 10);
  const end = m[2] ? parseInt(m[2], 10) : undefined;
  if (!Number.isFinite(start) || start < 0) return null;
  return { start, end };
}

let cachedHasFfmpeg: Promise<boolean> | null = null;

export function hasFfmpegBinary(): Promise<boolean> {
  if (cachedHasFfmpeg) return cachedHasFfmpeg;
  const ffmpegBin = resolveFfmpegExecutable();
  if (!ffmpegBin) {
    cachedHasFfmpeg = Promise.resolve(false);
    return cachedHasFfmpeg;
  }
  cachedHasFfmpeg = new Promise<boolean>(resolve => {
    try {
      const proc = spawn(ffmpegBin, ['-version'], {
        stdio: ['ignore', 'ignore', 'ignore'],
        env: getFfmpegSpawnEnv(ffmpegBin)
      });
      const timer = setTimeout(() => {
        try { proc.kill('SIGKILL'); } catch {}
        resolve(false);
      }, 3000);
      proc.on('error', () => {
        clearTimeout(timer);
        resolve(false);
      });
      proc.on('close', code => {
        clearTimeout(timer);
        resolve(code === 0);
      });
    } catch {
      resolve(false);
    }
  });
  return cachedHasFfmpeg;
}

async function directProxyStreamFallback(
  req: Request,
  res: Response,
  resolved: ResolvedUpstream
): Promise<void> {
  const controller = new AbortController();
  const onClose = () => controller.abort();
  req.once('close', onClose);
  res.once('close', onClose);

  const forwardHeaders: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36',
    Accept: '*/*',
    ...(resolved.headers || {})
  };
  const { rangeHeader, injectedDefault } = buildBoundedProxyRangeHeader(
    typeof req.headers.range === 'string' ? req.headers.range : undefined,
    req.method === 'GET'
  );
  if (rangeHeader) {
    forwardHeaders.Range = rangeHeader;
  }

  const orderedCandidates = mirrorHealthTracker.orderByHealth(
    resolved.candidates,
    (candidate) => candidate
  );
  const canUseRamCache = req.method === 'GET' && Boolean(rangeHeader);

  let lastStatus = 502;
  for (const candidate of orderedCandidates) {
    const ramKey = canUseRamCache ? `${candidate}|${rangeHeader}` : '';
    if (ramKey) {
      const cached = memoryRangeCache.get(ramKey);
      if (cached) {
        res.status(cached.status);
        for (const [k, v] of Object.entries(cached.headers)) {
          res.setHeader(k, v);
        }
        if (!res.getHeader('accept-ranges')) {
          res.setHeader('Accept-Ranges', 'bytes');
        }
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Accel-Buffering', 'no');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, Content-Type');
        res.setHeader('X-Stream-Engine', 'direct-range-proxy');
        res.setHeader('X-Cache', 'RAM-HIT');
        res.end(cached.body);
        return;
      }
    }

    const attemptStart = Date.now();
    try {
      const candidateHeaders = { ...forwardHeaders };
      try {
        const candUrl = new URL(candidate);
        if (isSignedCloudStorageUrl(candUrl)) {
          delete candidateHeaders.Referer;
          delete candidateHeaders.Origin;
          delete candidateHeaders.Authorization;
          delete candidateHeaders.Cookie;
        }
      } catch {}
      let upstream = await fetch(candidate, {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: candidateHeaders,
        redirect: 'follow',
        signal: controller.signal
      });
      if (upstream.status === 416 && injectedDefault) {
        try { await upstream.body?.cancel(); } catch {}
        delete candidateHeaders.Range;
        upstream = await fetch(candidate, {
          method: req.method === 'HEAD' ? 'HEAD' : 'GET',
          headers: candidateHeaders,
          redirect: 'follow',
          signal: controller.signal
        });
      }
      if (!upstream.ok && upstream.status !== 206) {
        lastStatus = upstream.status || 502;
        mirrorHealthTracker.recordFailure(candidate);
        try { await upstream.body?.cancel(); } catch {}
        continue;
      }
      mirrorHealthTracker.recordSuccess(candidate, Date.now() - attemptStart);
      res.status(upstream.status);
      const copyHeaders = [
        'content-type',
        'content-length',
        'content-range',
        'accept-ranges',
        'etag',
        'last-modified'
      ];
      const copiedHeaderMap: Record<string, string> = {};
      for (const h of copyHeaders) {
        const val = upstream.headers.get(h);
        if (val) {
          res.setHeader(h, val);
          copiedHeaderMap[h] = val;
        }
      }
      if (!upstream.headers.get('accept-ranges')) {
        res.setHeader('Accept-Ranges', 'bytes');
      }
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, Content-Type');
      res.setHeader('X-Stream-Engine', 'direct-range-proxy');

      if (req.method === 'HEAD' || !upstream.body) {
        res.end();
        return;
      }
      const contentLen = parseInt(upstream.headers.get('content-length') || '', 10);
      const shouldCacheChunk =
        Boolean(ramKey) &&
        upstream.status === 206 &&
        Number.isFinite(contentLen) &&
        contentLen > 0 &&
        contentLen <= 4 * 1024 * 1024;
      if (shouldCacheChunk) {
        const chunks: Buffer[] = [];
        let bufferedBytes = 0;
        let overflowed = false;
        const { Readable, Transform } = await import('stream');
        const nodeStream = Readable.fromWeb(upstream.body as any);
        const tee = new Transform({
          transform(chunk, _enc, cb) {
            if (!overflowed) {
              const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
              bufferedBytes += buf.length;
              if (bufferedBytes <= 4 * 1024 * 1024) {
                chunks.push(buf);
              } else {
                overflowed = true;
                chunks.length = 0;
              }
            }
            cb(null, chunk);
          },
          flush(cb) {
            if (
              !overflowed &&
              !controller.signal.aborted &&
              chunks.length > 0 &&
              bufferedBytes === contentLen &&
              bufferedBytes <= 4 * 1024 * 1024
            ) {
              memoryRangeCache.set(ramKey, Buffer.concat(chunks, bufferedBytes), upstream.status, copiedHeaderMap);
            }
            cb();
          }
        });
        nodeStream.on('error', () => {
          if (!res.writableEnded) res.end();
        });
        tee.on('error', () => {
          if (!res.writableEnded) res.end();
        });
        nodeStream.pipe(tee).pipe(res);
        return;
      }
      const { Readable } = await import('stream');
      const nodeStream = Readable.fromWeb(upstream.body as any);
      nodeStream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      nodeStream.pipe(res);
      return;
    } catch {
      mirrorHealthTracker.recordFailure(candidate);
      // try next candidate
    }
  }

  if (!res.headersSent) {
    res.status(lastStatus).json({ error: 'Unable to proxy upstream media stream' });
  }
}

/**
 * Builds the FFmpeg `-af` filter string without forcing `first_pts=0`.
 * Forcing `first_pts=0` pins audio's first sample to PTS 0 regardless of video start PTS
 * or `-avoid_negative_ts make_zero` shifts, causing multi-second A/V desync on seek or offset tracks.
 */
export function buildTransmuxAudioFilter(audioDelaySec = 0): string {
  const delay = Number.isFinite(audioDelaySec) ? audioDelaySec : 0;
  if (delay > 0.02) {
    const delayMs = Math.round(delay * 1000);
    return `adelay=${delayMs}|${delayMs},aresample=async=1:min_hard_comp=0.100000`;
  }
  if (delay < -0.02) {
    const trimSec = Math.abs(delay).toFixed(3);
    return `atrim=start=${trimSec},asetpts=PTS-${trimSec}/TB,aresample=async=1:min_hard_comp=0.100000`;
  }
  return 'aresample=async=1:min_hard_comp=0.100000';
}

export function buildContinuousTransmuxInputSeekArgs(opts: {
  startSec: number;
  upstreamSupportsRange: boolean;
  copyVideo: boolean;
}): { preInputArgs: string[]; postInputArgs: string[]; canKeepCopyVideo: boolean } {
  const safeStart = Number.isFinite(opts.startSec) && opts.startSec > 0 ? opts.startSec : 0;
  if (safeStart <= 0.5) {
    return { preInputArgs: [], postInputArgs: [], canKeepCopyVideo: opts.copyVideo };
  }
  if (opts.upstreamSupportsRange) {
    return {
      preInputArgs: opts.copyVideo
        ? ['-ss', safeStart.toFixed(2), '-noaccurate_seek']
        : ['-ss', safeStart.toFixed(2)],
      postInputArgs: [],
      canKeepCopyVideo: opts.copyVideo
    };
  }
  // Post-input -ss cannot preserve A/V sync with -c:v copy (video skips to next keyframe while audio trims to exact startSec)
  return {
    preInputArgs: [],
    postInputArgs: ['-ss', safeStart.toFixed(2)],
    canKeepCopyVideo: false
  };
}

export async function streamTransmuxedMp4(
  req: Request,
  res: Response,
  options: {
    rawUrl: string;
    audioIndex?: number;
    startSeconds?: number;
    forceTranscodeVideo?: boolean;
    audioDelay?: number;
    customHeaders?: Record<string, string>;
  }
): Promise<void> {
  const resolved = await resolveUpstreamTargets(options.rawUrl, options.customHeaders);
  if (!resolved) {
    res.status(400).json({ error: 'Valid public media URL or Pixeldrain path required' });
    return;
  }

  // On Vercel/Lambda serverless functions, unbounded MP4 streaming hits the 4.5MB response payload ceiling;
  // direct callers to the stateless segmented HLS transmux endpoint instead.
  if (IS_SERVERLESS && req.method !== 'HEAD') {
    const audio = Math.max(0, Math.floor(options.audioIndex ?? 0));
    const forceVideoPart = options.forceTranscodeVideo ? '&transcodeVideo=1' : '';
    const delayPart =
      options.audioDelay && Math.abs(options.audioDelay) > 0.01 ? `&audioDelay=${options.audioDelay}` : '';
    const headersPart =
      options.customHeaders && Object.keys(options.customHeaders).length > 0
        ? `&headers=${encodeURIComponent(JSON.stringify(options.customHeaders))}`
        : '';
    const hlsUrl = `/api/proxy/transmux-hls/playlist.m3u8?url=${encodeURIComponent(options.rawUrl)}&audio=${audio}${forceVideoPart}${delayPart}${headersPart}`;
    res.status(422).json({
      error: 'Continuous MP4 transmux is disabled on serverless; use segmented HLS transmux instead.',
      code: 'SERVERLESS_USE_HLS',
      hlsUrl
    });
    return;
  }

  // On Android / environments without ffmpeg binary, stream raw upstream bytes directly with full Range support
  if (!(await hasFfmpegBinary())) {
    await directProxyStreamFallback(req, res, resolved);
    return;
  }

  // Handle client byte-range headers honestly for live transmuxed streams
  const clientRange = parseByteRangeHeader(
    typeof req.headers.range === 'string' ? req.headers.range : undefined
  );
  if (clientRange && clientRange.start > 0) {
    res.status(416);
    res.setHeader('Content-Range', 'bytes */*');
    res.setHeader('Accept-Ranges', 'none');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.json({
      error: 'Byte-range seeking beyond offset 0 is not supported on transmuxed streams; use the start query parameter for time seeking'
    });
    return;
  }

  // Track client disconnection immediately so we never spawn FFmpeg for an aborted request
  let clientClosed = false;
  const requestAbort = new AbortController();
  const markClientClosed = () => {
    if (!clientClosed) {
      clientClosed = true;
      requestAbort.abort();
    }
  };
  req.once('close', markClientClosed);
  res.once('close', markClientClosed);

  // 1. Lightweight non-buffering upstream HTTP preflight (verifies access, signature expiry, redirects, content-type)
  const preflight = await preflightUpstream(resolved, requestAbort.signal);
  if (clientClosed || res.writableEnded) return;

  if (!preflight.ok) {
    if (!preflight.fromCache) {
      console.warn(
        `[Transmux] Upstream preflight failed (${preflight.httpStatus}) for ${sanitizeUrlForLog(options.rawUrl)}: ${preflight.error}${preflight.detail ? ` — ${preflight.detail}` : ''}`
      );
    }
    if (preflight.httpStatus === 429 && preflight.retryAfterMs) {
      res.setHeader('Retry-After', String(Math.ceil(preflight.retryAfterMs / 1000)));
    }
    res.status(preflight.httpStatus).json({
      error: preflight.error,
      ...(preflight.upstreamStatus ? { upstreamStatus: preflight.upstreamStatus } : {}),
      ...(preflight.detail ? { detail: preflight.detail.slice(0, 240) } : {})
    });
    return;
  }

  // 2. Probe media container & codecs against the freshly resolved upstream URL
  const { result: probe, errorDetail: probeError } = await probeResolvedTarget(
    resolved.candidates[0],
    preflight.finalUrl,
    preflight.headers,
    resolved.candidates[0],
    preflight.contentLength || 0
  );
  if (clientClosed || res.writableEnded) return;

  if (!probe) {
    console.warn(
      `[Transmux] Probe failed for ${sanitizeUrlForLog(preflight.finalUrl)}: ${probeError || 'Unreadable container'}`
    );
    res.status(422).json({
      error: 'Unable to inspect source media container or streams',
      ...(probeError ? { detail: probeError.slice(0, 240) } : {})
    });
    return;
  }

  const decoders = await getSupportedDecoders();
  if (clientClosed || res.writableEnded) return;

  const hasVideo = probe.videoStreamIndex !== undefined && Boolean(probe.videoCodec);
  const hasAudio = probe.audioTracks.length > 0;
  if (!hasVideo && !hasAudio) {
    res.status(415).json({ error: 'Source file contains no playable video or audio streams' });
    return;
  }

  // Verify FFmpeg actually supports decoding the source codecs before producing output
  const copyVideo = hasVideo && Boolean(probe.canCopyVideo) && !options.forceTranscodeVideo;
  if (hasVideo && !copyVideo && decoders.size > 0 && !decoders.has(probe.videoCodec)) {
    res.status(415).json({
      error: `Unsupported video codec: ${probe.videoCodec}`
    });
    return;
  }

  const requestedAudioIdx = Math.max(0, Number.isFinite(options.audioIndex) ? Math.floor(options.audioIndex!) : 0);
  const selectedAudio = hasAudio
    ? probe.audioTracks.find(t => t.index === requestedAudioIdx) || probe.audioTracks[0]
    : undefined;

  if (selectedAudio && decoders.size > 0 && selectedAudio.codec && !decoders.has(selectedAudio.codec)) {
    res.status(415).json({
      error: `Unsupported audio codec: ${selectedAudio.codec}`
    });
    return;
  }

  let startSec = Math.max(0, Number.isFinite(options.startSeconds) ? options.startSeconds! : 0);
  if (probe.duration > 1 && startSec >= probe.duration) {
    startSec = Math.max(0, probe.duration - 1);
  }

  const upstreamSupportsRange =
    preflight.status === 206 ||
    /bytes/i.test(preflight.acceptRanges || '') ||
    Boolean(probe.supportsRange);

  // When seeking (>0.5s) against an upstream that ignores HTTP Range, post-input -ss with -c:v copy snaps video
  // to the next keyframe while audio trims to exact startSec (creating a multi-second A/V desync). Re-encode
  // video cleanly in that case so video and audio cut at the exact same timestamp.
  const canKeepCopyVideo = copyVideo && (startSec <= 0.5 || upstreamSupportsRange);

  // Respond immediately to HEAD probes without spawning FFmpeg
  if (req.method === 'HEAD') {
    res.status(200);
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Accept-Ranges', 'none');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Type, X-Content-Duration, X-Transmux-Start, X-Stream-Engine, Accept-Ranges');
    res.setHeader('X-Stream-Engine', canKeepCopyVideo ? 'ffmpeg-remux-aac' : 'ffmpeg-transcode-h264-aac');
    res.setHeader('X-Transmux-Start', String(startSec));
    if (probe.duration > 0) {
      res.setHeader('X-Content-Duration', String(probe.duration));
    }
    res.end();
    return;
  }
  const audioDelaySec = Number.isFinite(options.audioDelay) ? options.audioDelay! : 0;

  const caps = await getFfmpegCapabilities();
  const { inputUrl, skipHeaders } = toFfmpegReadableInput(
    preflight.finalUrl,
    preflight.headers,
    caps.supportsHttps
  );
  const headerArg = skipHeaders ? '' : buildFfmpegHeaderArg(preflight.headers);
  const args: string[] = [
    '-hide_banner',
    '-loglevel', 'error',
    '-rw_timeout', '60000000',
    '-fflags', '+genpts+fastseek',
    '-probesize', '500000',
    '-analyzeduration', '500000',
    '-reconnect', '1',
    '-reconnect_streamed', '1',
    '-reconnect_on_network_error', '1',
    '-reconnect_on_http_error', '429,500,502,503,504',
    '-reconnect_delay_max', '5'
  ];

  if (headerArg) {
    args.push('-headers', headerArg);
  }

  // Input-level fast HTTP range seek when jumping to a timestamp.
  // CRITICAL: When stream-copying video (-c:v copy), pair pre-input -ss with -noaccurate_seek so FFmpeg
  // starts BOTH video and audio at the exact same keyframe instead of trimming audio to startSec while
  // keeping copied video from the earlier keyframe (which shifts audio out of sync by several seconds).
  if (startSec > 0.5 && upstreamSupportsRange) {
    args.push('-ss', startSec.toFixed(2));
    if (canKeepCopyVideo) {
      args.push('-noaccurate_seek');
    }
  }

  args.push('-i', inputUrl);

  if (startSec > 0.5 && !upstreamSupportsRange) {
    args.push('-ss', startSec.toFixed(2));
  }

  // Exclude MKV chapters, metadata, data, and subtitle tracks so FFmpeg never emits unsupported bin_data/text tracks in MP4 moov
  args.push('-dn', '-sn', '-map_chapters', '-1', '-map_metadata', '-1');

  if (hasVideo) {
    args.push('-map', `0:${probe.videoStreamIndex}`);
  }
  if (selectedAudio) {
    args.push('-map', `0:${selectedAudio.streamIndex}`);
  }

  if (hasVideo) {
    if (canKeepCopyVideo) {
      args.push('-c:v', 'copy');
    } else {
      const isServerless = Boolean(process.env.VERCEL);
      const isMobileNode = process.env.PINEAPPLE_MOBILE_NODE === '1';
      const cpuCount = Math.max(1, os.cpus()?.length || 2);
      const transcodeThreads = isServerless || isMobileNode
        ? Math.max(1, Math.min(2, Math.floor(cpuCount / 2) || 1))
        : Math.max(2, Math.min(4, cpuCount - 1 || 2));
      args.push('-threads', String(transcodeThreads));
      if (probe.width > 1280 || probe.height > 720) {
        args.push('-sws_flags', 'fast_bilinear', '-vf', "scale='min(1280,iw)':-2");
      }
      if (caps.h264Encoder === 'h264_mediacodec') {
        args.push(
          '-c:v', 'h264_mediacodec',
          '-b:v', '2500k',
          '-g', '48',
          '-pix_fmt', 'yuv420p'
        );
      } else if (caps.h264Encoder === 'libopenh264') {
        args.push(
          '-c:v', 'libopenh264',
          '-b:v', '2500k',
          '-g', '48',
          '-pix_fmt', 'yuv420p'
        );
      } else {
        args.push(
          '-c:v', 'libx264',
          '-preset', 'ultrafast',
          '-tune', 'zerolatency',
          '-g', '48',
          '-keyint_min', '48',
          '-sc_threshold', '0',
          '-crf', isServerless || isMobileNode ? '25' : '24',
          '-maxrate', isServerless || isMobileNode ? '2400k' : '3500k',
          '-bufsize', isServerless || isMobileNode ? '4800k' : '7000k',
          '-pix_fmt', 'yuv420p',
          '-color_primaries', 'bt709',
          '-color_trc', 'bt709',
          '-colorspace', 'bt709',
          '-profile:v', 'main',
          '-level', '4.1'
        );
      }
    }
  }

  if (selectedAudio) {
    args.push(
      '-af', buildTransmuxAudioFilter(audioDelaySec),
      '-c:a', 'aac',
      '-b:a', '192k',
      '-ac', '2',
      '-ar', '48000'
    );
  }

  args.push(
    '-avoid_negative_ts', 'make_zero',
    '-flush_packets', '1',
    '-max_muxing_queue_size', '4096',
    '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
    '-f', 'mp4',
    'pipe:1'
  );

  const ffmpegBin = resolveFfmpegExecutable() || 'ffmpeg';
  const ffmpeg = spawn(ffmpegBin, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: getFfmpegSpawnEnv(ffmpegBin)
  });
  let headersSent = false;
  let closed = false;
  let stderrLog = '';

  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearTimeout(startupTimer);
    try {
      if (!ffmpeg.killed) {
        ffmpeg.kill('SIGKILL');
      }
    } catch {}
  };

  // Ensure FFmpeg cannot hang indefinitely before emitting the first MP4 fragment
  const startupTimer = setTimeout(() => {
    if (!headersSent && !closed) {
      closed = true;
      try {
        if (!ffmpeg.killed) ffmpeg.kill('SIGKILL');
      } catch {}
      console.warn(`[Transmux] Startup timed out for ${sanitizeUrlForLog(preflight.finalUrl)}`);
      if (!res.headersSent) {
        res.status(504).json({
          error: 'Timed out waiting for upstream media stream to begin transmuxing',
          ...(stderrLog.trim() ? { detail: stderrLog.trim().slice(0, 240) } : {})
        });
      }
    }
  }, 90000);

  req.on('close', cleanup);
  res.on('close', cleanup);

  ffmpeg.stderr.on('data', chunk => {
    stderrLog += chunk.toString();
    if (stderrLog.length > 1500) {
      stderrLog = stderrLog.slice(-1500);
    }
  });

  ffmpeg.stdout.once('data', firstChunk => {
    clearTimeout(startupTimer);
    if (closed || res.writableEnded) {
      cleanup();
      return;
    }
    headersSent = true;
    res.status(200);
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Accept-Ranges', 'none');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader(
      'Access-Control-Expose-Headers',
      'Content-Type, X-Content-Duration, X-Transmux-Start, X-Stream-Engine, Accept-Ranges'
    );
    res.setHeader('X-Stream-Engine', canKeepCopyVideo ? 'ffmpeg-remux-aac' : 'ffmpeg-transcode-h264-aac');
    res.setHeader('X-Transmux-Start', String(startSec));
    if (probe.duration > 0) {
      res.setHeader('X-Content-Duration', String(probe.duration));
    }

    res.write(firstChunk);
    ffmpeg.stdout.pipe(res);
  });

  ffmpeg.stdout.on('error', () => {
    cleanup();
  });

  ffmpeg.on('error', err => {
    cleanup();
    if (!headersSent && !res.headersSent) {
      res.status(502).json({ error: `Transmux process error: ${err.message}` });
    }
  });

  ffmpeg.on('close', code => {
    clearTimeout(startupTimer);
    if (!headersSent && !res.headersSent && !closed) {
      const detail = stderrLog.trim();
      console.warn(
        `[Transmux] FFmpeg exited with code ${code} before streaming (${sanitizeUrlForLog(preflight.finalUrl)}): ${detail}`
      );
      const isForbidden = /403\s+Forbidden/i.test(detail);
      const isNotFound = /404\s+Not\s+Found/i.test(detail);
      const isTimeout = /timed\s*out/i.test(detail);
      const status = isForbidden ? 403 : isNotFound ? 404 : isTimeout ? 504 : 502;
      res.status(status).json({
        error: isForbidden
          ? 'Upstream signed URL expired or access denied (HTTP 403)'
          : isNotFound
          ? 'Upstream media file not found (HTTP 404)'
          : isTimeout
          ? 'Upstream media stream timed out'
          : 'Unable to transmux upstream stream for browser playback',
        detail: detail.slice(0, 240)
      });
    } else if (!res.writableEnded) {
      res.end();
    }
  });
}

function formatVttTimestamp(totalSec: number): string {
  const safe = Math.max(0, totalSec);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  const carrySec = ms >= 1000 ? 1 : 0;
  const finalMs = ms >= 1000 ? 0 : ms;
  const adjustedTotal = Math.floor(safe) + carrySec;
  const h = Math.floor(adjustedTotal / 3600);
  const m = Math.floor((adjustedTotal % 3600) / 60);
  const s = adjustedTotal % 60;
  return `${String(h || hours).padStart(2, '0')}:${String(m || mins).padStart(2, '0')}:${String(s || secs).padStart(2, '0')}.${String(finalMs).padStart(3, '0')}`;
}

function parseVttTimestampToSec(ts: string): number {
  const parts = ts.trim().split(':');
  if (parts.length === 3) {
    return (parseFloat(parts[0]) || 0) * 3600 + (parseFloat(parts[1]) || 0) * 60 + (parseFloat(parts[2].replace(',', '.')) || 0);
  }
  if (parts.length === 2) {
    return (parseFloat(parts[0]) || 0) * 60 + (parseFloat(parts[1].replace(',', '.')) || 0);
  }
  return parseFloat(ts.replace(',', '.')) || 0;
}

function shiftWebVttTimestamps(vtt: string, offsetSec: number): string {
  if (!offsetSec) return vtt;
  return vtt.replace(
    /((?:\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3})(\s*-->\s*)((?:\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3})/g,
    (_full, startTs: string, arrow: string, endTs: string) => {
      const shiftedStart = parseVttTimestampToSec(startTs) + offsetSec;
      const shiftedEnd = parseVttTimestampToSec(endTs) + offsetSec;
      return `${formatVttTimestamp(shiftedStart)}${arrow}${formatVttTimestamp(shiftedEnd)}`;
    }
  );
}

export async function extractEmbeddedSubtitleVtt(
  rawUrl: string,
  subIndex = 0,
  startSec = 0,
  windowDurationOverride?: number,
  allowEmptyValidWindow = false
): Promise<string | null> {
  const resolved = await resolveUpstreamTargets(rawUrl);
  if (!resolved) return null;

  const safeSubIdx = Math.max(0, Math.floor(subIndex));
  const safeStart = Math.max(0, Math.floor(Number.isFinite(startSec) ? startSec : 0));
  const defaultWindow = IS_SERVERLESS ? 150 : 180;
  const windowDurationSec =
    windowDurationOverride && Number.isFinite(windowDurationOverride) && windowDurationOverride > 0
      ? Math.min(300, Math.max(30, Math.round(windowDurationOverride)))
      : defaultWindow;
  // Bucket start windows cleanly so adjacent seeks hit cache
  const bucketStep = Math.min(60, windowDurationSec);
  const windowBucket = Math.floor(safeStart / bucketStep) * bucketStep;
  const cacheKey = `${resolved.candidates[0]}::sub::${safeSubIdx}::w${windowBucket}::d${windowDurationSec}`;
  const cached = subtitleCache.get(cacheKey);
  if (cached && Date.now() < cached.expiry) {
    return cached.vtt;
  }

  // Ensure we know container startTime and exact stream index so timestamps align to 0-based video playback
  let probe = probeCache.get(resolved.candidates[0])?.data;
  if (!probe || (probeCache.get(resolved.candidates[0])?.expiry || 0) <= Date.now()) {
    const probed = await probeMediaStreamDetailed(rawUrl);
    if (probed.probe) probe = probed.probe;
  }

  const upstreamUrl = probe?.upstreamUrl || resolved.candidates[0];
  const containerStartSec = probe && typeof probe.startTime === 'number' && Number.isFinite(probe.startTime) ? probe.startTime : 0;
  const subTrack = probe?.subtitleTracks.find(t => t.index === safeSubIdx);
  const mapSpecifier =
    subTrack && Number.isFinite(subTrack.streamIndex)
      ? `0:${subTrack.streamIndex}`
      : `0:s:${safeSubIdx}`;

  const caps = await getFfmpegCapabilities();
  const { inputUrl, skipHeaders } = toFfmpegReadableInput(
    upstreamUrl,
    resolved.headers,
    caps.supportsHttps
  );

  // Use -copyts + -ss + -to so FFmpeg keeps exact container PTS (immune to keyframe seek drift),
  // then normalize by subtracting containerStartSec back to exact 0-based <video> playback time.
  const containerWindowStart = Math.max(0, containerStartSec + windowBucket);
  const containerWindowEnd = Math.max(containerWindowStart + 1, containerStartSec + windowBucket + windowDurationSec);
  const timeoutMs = IS_SERVERLESS ? 45000 : 60000;

  return new Promise(resolve => {
    const headerArg = skipHeaders ? '' : buildFfmpegHeaderArg(resolved.headers);
    const args = [
      '-hide_banner',
      '-loglevel', 'error',
      '-rw_timeout', '45000000',
      '-probesize', '500000',
      '-analyzeduration', '500000',
      '-copyts'
    ];
    if (headerArg) {
      args.push('-headers', headerArg);
    }
    if (windowBucket > 0) {
      args.push('-ss', containerWindowStart.toFixed(3));
    }
    args.push(
      '-i', inputUrl,
      '-to', containerWindowEnd.toFixed(3),
      '-vn',
      '-an',
      '-dn',
      '-map', mapSpecifier,
      '-avioflags', 'direct',
      '-flush_packets', '1',
      '-f', 'webvtt',
      'pipe:1'
    );

    const ffmpegBin = resolveFfmpegExecutable();
    if (!ffmpegBin) {
      resolve(null);
      return;
    }
    const proc = spawn(ffmpegBin, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: getFfmpegSpawnEnv(ffmpegBin)
    });
    let stdout = '';
    let settled = false;
    let hardKillTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = (rawOut: string, exitedCleanly = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (hardKillTimer) clearTimeout(hardKillTimer);
      const trimmed = rawOut.trim();
      if (trimmed && trimmed.includes('-->')) {
        const stripped = trimmed.startsWith('WEBVTT')
          ? trimmed
          : `WEBVTT\n\n${trimmed}`;
        // Subtract containerStartSec so cues match 0-based <video> playback time regardless of MKV/TS PTS origin
        const normalizedVtt =
          Math.abs(containerStartSec) > 0.001
            ? shiftWebVttTimestamps(stripped, -containerStartSec)
            : stripped;
        const withTsMap = normalizedVtt.includes('X-TIMESTAMP-MAP')
          ? normalizedVtt
          : normalizedVtt.replace(
              /^WEBVTT[^\n]*/,
              'WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:0,LOCAL:00:00:00.000'
            );
        subtitleCache.set(cacheKey, { vtt: withTsMap, expiry: Date.now() + SUBTITLE_CACHE_TTL_MS });
        resolve(withTsMap);
      } else if (allowEmptyValidWindow && (exitedCleanly || trimmed.startsWith('WEBVTT'))) {
        const emptyVtt = 'WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:0,LOCAL:00:00:00.000\n\n';
        subtitleCache.set(cacheKey, { vtt: emptyVtt, expiry: Date.now() + SUBTITLE_CACHE_TTL_MS });
        resolve(emptyVtt);
      } else {
        resolve(null);
      }
    };

    // Send SIGINT first so FFmpeg flushes buffered WebVTT packets before exiting
    const timer = setTimeout(() => {
      try { proc.kill('SIGINT'); } catch {}
      hardKillTimer = setTimeout(() => {
        try { proc.kill('SIGKILL'); } catch {}
        finish(stdout, false);
      }, 1500);
    }, timeoutMs);

    proc.stdout.on('data', chunk => {
      stdout += chunk.toString('utf8');
    });

    proc.on('error', () => {
      finish('', false);
    });

    proc.on('close', code => {
      finish(stdout, code === 0);
    });
  });
}

export function buildEmbeddedSubtitlePlaylist(
  mediaUrl: string,
  subIndex: number,
  durationSec: number,
  offsetSec = 0,
  windowSec = IS_SERVERLESS ? 150 : 180
): string {
  const safeDur = Math.max(1, Number.isFinite(durationSec) ? durationSec : 180);
  const safeWin = Math.max(60, Math.min(300, Math.floor(windowSec)));
  const safeSub = Math.max(0, Math.floor(subIndex));
  const offsetPart = Math.abs(offsetSec) > 0.001 ? `&offset=${offsetSec}` : '';

  const lines: string[] = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    `#EXT-X-TARGETDURATION:${safeWin}`,
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-PLAYLIST-TYPE:VOD'
  ];

  let cursor = 0;
  while (cursor < safeDur - 0.1) {
    const segDur = Math.min(safeWin, Math.max(1, safeDur - cursor));
    lines.push(`#EXTINF:${segDur.toFixed(3)},`);
    lines.push(
      `/api/proxy/embedded-subtitle?url=${encodeURIComponent(mediaUrl)}&sub=${safeSub}&start=${Math.floor(cursor)}&dur=${safeWin}&tsMap=1${offsetPart}`
    );
    cursor += safeWin;
  }
  lines.push('#EXT-X-ENDLIST');
  return lines.join('\n');
}

const HLS_TRANSMUX_SEGMENT_SECONDS = IS_SERVERLESS ? 8 : 12;
const HLS_SEGMENT_CACHE_MAX_BYTES = IS_SERVERLESS ? 64 * 1024 * 1024 : 256 * 1024 * 1024;
const HLS_SEGMENT_CACHE_TTL_MS = 5 * 60_000;
const SERVER_CPU_COUNT = Math.max(1, os.cpus()?.length || 2);
const HLS_MAX_CONCURRENT_ENCODES = IS_SERVERLESS ? 2 : Math.max(3, Math.min(4, SERVER_CPU_COUNT));
const HLS_MAX_PREWARM_CONCURRENT = IS_SERVERLESS ? 0 : 3;
const CONFIGURED_MAX_HLS_SEG_MB = Number(process.env.MAX_HLS_SEGMENT_MB);
const SERVERLESS_MAX_HLS_SEGMENT_BYTES = Math.floor(
  (Number.isFinite(CONFIGURED_MAX_HLS_SEG_MB) && CONFIGURED_MAX_HLS_SEG_MB >= 4
    ? CONFIGURED_MAX_HLS_SEG_MB
    : 24) *
    1024 *
    1024
);

const HLS_TRANSMUX_TARGET_TTL_MS = 6 * 60 * 60_000;
const HLS_TRANSMUX_TARGET_MAX = 256;

interface HlsTransmuxTargetEntry {
  rawUrl: string;
  customHeaders?: Record<string, string>;
  expiresAt: number;
}

const hlsTransmuxTargetMap = new Map<string, HlsTransmuxTargetEntry>();

export function registerHlsTransmuxTarget(
  rawUrl: string,
  customHeaders?: Record<string, string>,
  ttlMs: number = HLS_TRANSMUX_TARGET_TTL_MS
): string {
  const now = Date.now();
  for (const [id, entry] of hlsTransmuxTargetMap.entries()) {
    if (entry.expiresAt <= now) {
      hlsTransmuxTargetMap.delete(id);
    }
  }
  const normalizedHeaders =
    customHeaders && Object.keys(customHeaders).length > 0 ? { ...customHeaders } : undefined;
  const headerFingerprint = normalizedHeaders ? JSON.stringify(normalizedHeaders) : '';
  const sid = crypto
    .createHash('sha256')
    .update(`${rawUrl}\n${headerFingerprint}`)
    .digest('hex')
    .slice(0, 16);

  if (hlsTransmuxTargetMap.size >= HLS_TRANSMUX_TARGET_MAX && !hlsTransmuxTargetMap.has(sid)) {
    const oldest = hlsTransmuxTargetMap.keys().next().value;
    if (oldest) hlsTransmuxTargetMap.delete(oldest);
  }
  hlsTransmuxTargetMap.delete(sid);
  hlsTransmuxTargetMap.set(sid, {
    rawUrl,
    customHeaders: normalizedHeaders,
    expiresAt: now + Math.max(1000, ttlMs)
  });
  return sid;
}

export function resolveHlsTransmuxTarget(
  sid?: string
): { rawUrl: string; customHeaders?: Record<string, string> } | null {
  if (!sid || !/^[a-f0-9]{8,32}$/i.test(sid)) return null;
  const entry = hlsTransmuxTargetMap.get(sid);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    hlsTransmuxTargetMap.delete(sid);
    return null;
  }
  // Refresh LRU position
  hlsTransmuxTargetMap.delete(sid);
  hlsTransmuxTargetMap.set(sid, entry);
  return { rawUrl: entry.rawUrl, customHeaders: entry.customHeaders };
}

interface HlsSegmentCacheEntry {
  buffer: Buffer;
  cachedAt: number;
}

type HlsSegmentEncodeResult =
  | { ok: true; buffer: Buffer }
  | {
      ok: false;
      status: number;
      error: string;
      code?: string;
      detail?: string;
      retryTranscode?: boolean;
    };

interface HlsSegmentInFlightJob {
  promise: Promise<HlsSegmentEncodeResult>;
  isPrewarm: boolean;
  waiters: number;
  abort: () => void;
}

const hlsSegmentCache = new Map<string, HlsSegmentCacheEntry>();
let hlsSegmentCacheBytes = 0;
const hlsSegmentInFlight = new Map<string, HlsSegmentInFlightJob>();
let activeHlsEncodes = 0;
let activeHlsPrewarms = 0;
const hlsEncodeWaiters: Array<() => void> = [];

function evictExpiredHlsSegments(now = Date.now()): void {
  for (const [key, entry] of hlsSegmentCache.entries()) {
    if (now - entry.cachedAt > HLS_SEGMENT_CACHE_TTL_MS) {
      hlsSegmentCache.delete(key);
      hlsSegmentCacheBytes = Math.max(0, hlsSegmentCacheBytes - entry.buffer.length);
    }
  }
}

function getCachedHlsSegment(key: string): Buffer | null {
  const entry = hlsSegmentCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > HLS_SEGMENT_CACHE_TTL_MS) {
    hlsSegmentCache.delete(key);
    hlsSegmentCacheBytes = Math.max(0, hlsSegmentCacheBytes - entry.buffer.length);
    return null;
  }
  // Refresh LRU order
  hlsSegmentCache.delete(key);
  hlsSegmentCache.set(key, entry);
  return entry.buffer;
}

function putCachedHlsSegment(key: string, buffer: Buffer): void {
  if (!buffer || buffer.length === 0 || buffer.length > HLS_SEGMENT_CACHE_MAX_BYTES / 2) {
    return;
  }
  const now = Date.now();
  evictExpiredHlsSegments(now);

  const existing = hlsSegmentCache.get(key);
  if (existing) {
    hlsSegmentCache.delete(key);
    hlsSegmentCacheBytes = Math.max(0, hlsSegmentCacheBytes - existing.buffer.length);
  }

  while (hlsSegmentCacheBytes + buffer.length > HLS_SEGMENT_CACHE_MAX_BYTES && hlsSegmentCache.size > 0) {
    const oldestKey = hlsSegmentCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = hlsSegmentCache.get(oldestKey);
    hlsSegmentCache.delete(oldestKey);
    if (oldest) {
      hlsSegmentCacheBytes = Math.max(0, hlsSegmentCacheBytes - oldest.buffer.length);
    }
  }

  hlsSegmentCache.set(key, { buffer, cachedAt: now });
  hlsSegmentCacheBytes += buffer.length;
}

function acquireHlsEncodeSlot(signal?: AbortSignal): Promise<boolean> {
  if (activeHlsEncodes < HLS_MAX_CONCURRENT_ENCODES) {
    activeHlsEncodes += 1;
    return Promise.resolve(true);
  }
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise(resolve => {
    let settled = false;
    const wake = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      activeHlsEncodes += 1;
      resolve(true);
    };
    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const idx = hlsEncodeWaiters.indexOf(wake);
      if (idx >= 0) hlsEncodeWaiters.splice(idx, 1);
      resolve(false);
    };
    const timer = setTimeout(() => {
      onAbort();
    }, 30_000);
    signal?.addEventListener('abort', onAbort, { once: true });
    hlsEncodeWaiters.push(wake);
  });
}

function releaseHlsEncodeSlot(): void {
  activeHlsEncodes = Math.max(0, activeHlsEncodes - 1);
  while (activeHlsEncodes < HLS_MAX_CONCURRENT_ENCODES && hlsEncodeWaiters.length > 0) {
    const next = hlsEncodeWaiters.shift();
    if (next) {
      next();
      break;
    }
  }
}

interface HlsSegmentOptions {
  rawUrl: string;
  startSeconds: number;
  durationSeconds: number;
  totalDurationSeconds?: number;
  audioIndex?: number;
  videoStreamIndex?: number;
  audioStreamIndex?: number;
  width?: number;
  height?: number;
  canCopyVideo?: boolean;
  forceTranscodeVideo?: boolean;
  audioDelay?: number;
  customHeaders?: Record<string, string>;
}

function buildHlsSegmentCacheKey(options: HlsSegmentOptions, startSec: number, segDur: number): string {
  const audioIdx = Math.max(0, Number.isFinite(options.audioIndex) ? Math.floor(options.audioIndex!) : 0);
  const vIdx = options.videoStreamIndex !== undefined && Number.isFinite(options.videoStreamIndex) ? options.videoStreamIndex : 'auto';
  const aIdx = options.audioStreamIndex !== undefined && Number.isFinite(options.audioStreamIndex) ? options.audioStreamIndex : 'auto';
  const copyFlag = Boolean(options.canCopyVideo) && !options.forceTranscodeVideo ? 1 : 0;
  const transcodeFlag = options.forceTranscodeVideo ? 1 : 0;
  const delayStr = Number.isFinite(options.audioDelay) ? options.audioDelay!.toFixed(2) : '0.00';
  return `${options.rawUrl}|s=${startSec.toFixed(3)}|d=${segDur.toFixed(3)}|a=${audioIdx}|v=${vIdx}|ai=${aIdx}|c=${copyFlag}|t=${transcodeFlag}|dl=${delayStr}`;
}

async function runHlsSegmentEncode(
  resolved: NonNullable<Awaited<ReturnType<typeof resolveUpstreamTargets>>>,
  options: HlsSegmentOptions,
  startSec: number,
  segDur: number,
  jobAbort: AbortController
): Promise<HlsSegmentEncodeResult> {
  const preflight = await preflightUpstream(resolved, jobAbort.signal);
  if (jobAbort.signal.aborted) {
    return { ok: false, status: 499, error: 'Segment request aborted' };
  }
  if (!preflight.ok) {
    if ((preflight.httpStatus === 403 || preflight.httpStatus === 404) && isHubCloudUrl(options.rawUrl)) {
      invalidateHubCloudCache(options.rawUrl);
    }
    return { ok: false, status: preflight.httpStatus, error: preflight.error, code: preflight.code };
  }

  let videoStreamIndex: number | undefined;
  let audioStreamIndex: number | undefined;
  let sourceWidth = options.width && options.width > 0 ? options.width : 0;
  let sourceHeight = options.height && options.height > 0 ? options.height : 0;

  // Skip per-segment 512KB probe when playlist already passed stream map indices
  if (options.videoStreamIndex !== undefined && Number.isFinite(options.videoStreamIndex)) {
    videoStreamIndex = options.videoStreamIndex >= 0 ? options.videoStreamIndex : undefined;
    audioStreamIndex =
      options.audioStreamIndex !== undefined && Number.isFinite(options.audioStreamIndex) && options.audioStreamIndex >= 0
        ? options.audioStreamIndex
        : undefined;
  } else {
    const { result: probe } = await probeResolvedTarget(
      resolved.candidates[0],
      preflight.finalUrl,
      preflight.headers,
      resolved.candidates[0],
      preflight.contentLength || 0
    );
    if (jobAbort.signal.aborted) {
      return { ok: false, status: 499, error: 'Segment request aborted' };
    }
    if (!probe) {
      return { ok: false, status: 422, error: 'Unable to probe media for HLS segment' };
    }
    videoStreamIndex = probe.videoStreamIndex !== undefined && Boolean(probe.videoCodec) ? probe.videoStreamIndex : undefined;
    const requestedAudioIdx = Math.max(0, Number.isFinite(options.audioIndex) ? Math.floor(options.audioIndex!) : 0);
    const selectedAudio =
      probe.audioTracks.length > 0
        ? probe.audioTracks.find(t => t.index === requestedAudioIdx) || probe.audioTracks[0]
        : undefined;
    audioStreamIndex = selectedAudio?.streamIndex;
    sourceWidth = probe.width || 0;
    sourceHeight = probe.height || 0;
  }

  const hasVideo = videoStreamIndex !== undefined;
  const hasAudio = audioStreamIndex !== undefined;
  const audioDelaySec = Number.isFinite(options.audioDelay) ? options.audioDelay! : 0;

  const caps = await getFfmpegCapabilities();
  const { inputUrl, skipHeaders } = toFfmpegReadableInput(preflight.finalUrl, preflight.headers, caps.supportsHttps);
  const headerArg = skipHeaders ? '' : buildFfmpegHeaderArg(preflight.headers);

  const hasMappedIndices = options.videoStreamIndex !== undefined && Number.isFinite(options.videoStreamIndex);
  const args: string[] = [
    '-hide_banner',
    '-loglevel', 'error',
    '-rw_timeout', IS_SERVERLESS ? '45000000' : '60000000',
    '-probesize', hasMappedIndices ? '2000000' : '3500000',
    '-analyzeduration', hasMappedIndices ? '1500000' : '2500000',
    '-reconnect', '1',
    '-reconnect_streamed', '1',
    '-reconnect_on_network_error', '1',
    '-reconnect_on_http_error', '429,500,502,503,504',
    '-reconnect_delay_max', '3'
  ];
  if (headerArg) {
    args.push('-headers', headerArg);
  }
  const upstreamSupportsRange =
    preflight.status === 206 ||
    /bytes/i.test(preflight.acceptRanges || '');
  if (startSec > 0.01 && upstreamSupportsRange) {
    args.push('-ss', startSec.toFixed(3));
  }
  args.push('-i', inputUrl);
  if (startSec > 0.01 && !upstreamSupportsRange) {
    args.push('-ss', startSec.toFixed(3));
  }
  args.push('-avoid_negative_ts', 'make_zero');
  args.push('-t', segDur.toFixed(3));
  args.push('-dn', '-sn', '-map_chapters', '-1', '-map_metadata', '-1');

  if (hasVideo) {
    args.push('-map', `0:${videoStreamIndex}`);
  }
  if (hasAudio) {
    args.push('-map', `0:${audioStreamIndex}`);
  }

  // Segmented HLS splits at fixed time boundaries (startSec = N * segDur) which rarely fall on IDR keyframes.
  // Using -c:v copy with pre-input -ss rewinds to the preceding keyframe (2-8s earlier), causing segments to replay
  // past frames backward at segment boundaries. Always decode & re-encode with accurate_seek so every segment
  // begins at exact startSec; pure H.264 stream-copy uses continuous /api/proxy/transmux? instead.
  if (hasVideo) {
    const isMobileNode = process.env.PINEAPPLE_MOBILE_NODE === '1';
    const transcodeThreads = IS_SERVERLESS || isMobileNode
      ? Math.max(1, Math.min(2, Math.floor(SERVER_CPU_COUNT / 2) || 1))
      : Math.max(2, Math.min(4, SERVER_CPU_COUNT - 1 || 2));
    args.push('-threads', String(transcodeThreads));
    const is4kSource = sourceWidth >= 2560 || sourceHeight >= 1440;
    const maxW = IS_SERVERLESS ? 768 : is4kSource ? 960 : 1280;
    const maxH = IS_SERVERLESS ? 432 : is4kSource ? 540 : 720;
    if (sourceWidth > maxW || sourceHeight > maxH || sourceWidth === 0) {
      args.push('-sws_flags', 'fast_bilinear', '-vf', `scale='min(${maxW},iw)':-2`);
    }
    if (caps.h264Encoder === 'h264_mediacodec') {
      args.push('-c:v', 'h264_mediacodec', '-b:v', IS_SERVERLESS ? '950k' : is4kSource ? '1400k' : '1800k', '-g', '24', '-pix_fmt', 'yuv420p');
    } else if (caps.h264Encoder === 'libopenh264') {
      args.push('-c:v', 'libopenh264', '-b:v', IS_SERVERLESS ? '950k' : is4kSource ? '1400k' : '1800k', '-g', '24', '-pix_fmt', 'yuv420p');
    } else {
      args.push(
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-tune', 'zerolatency',
        '-g', '24',
        '-keyint_min', '24',
        '-sc_threshold', '0',
        '-crf', IS_SERVERLESS || is4kSource ? '28' : '25',
        '-maxrate', IS_SERVERLESS ? '1100k' : is4kSource ? '1600k' : '2000k',
        '-bufsize', IS_SERVERLESS ? '2200k' : is4kSource ? '3200k' : '4000k',
        '-pix_fmt', 'yuv420p',
        '-color_primaries', 'bt709',
        '-color_trc', 'bt709',
        '-colorspace', 'bt709',
        '-profile:v', 'main',
        '-level', '4.0'
      );
    }
  }

  if (hasAudio) {
    args.push('-af', buildTransmuxAudioFilter(audioDelaySec), '-c:a', 'aac', '-b:a', '160k', '-ac', '2', '-ar', '48000');
  }

  args.push(
    '-output_ts_offset', startSec.toFixed(3),
    '-muxdelay', '0',
    '-f', 'mpegts',
    'pipe:1'
  );

  const gotSlot = await acquireHlsEncodeSlot(jobAbort.signal);
  if (!gotSlot) {
    return { ok: false, status: jobAbort.signal.aborted ? 499 : 503, error: 'Transmux encoder busy; please retry' };
  }

  try {
    return await new Promise<HlsSegmentEncodeResult>(resolve => {
      const ffmpegBin = resolveFfmpegExecutable() || 'ffmpeg';
      const ffmpeg = spawn(ffmpegBin, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: getFfmpegSpawnEnv(ffmpegBin)
      });

      const chunks: Buffer[] = [];
      let stderrLog = '';
      let settled = false;

      const finish = (result: HlsSegmentEncodeResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(segTimer);
        jobAbort.signal.removeEventListener('abort', onAbort);
        try {
          if (!ffmpeg.killed) ffmpeg.kill('SIGKILL');
        } catch {}
        resolve(result);
      };

      const onAbort = () => {
        finish({ ok: false, status: 499, error: 'Segment encode aborted' });
      };

      const segTimer = setTimeout(() => {
        finish({ ok: false, status: 504, error: 'Timed out encoding HLS transmux segment' });
      }, IS_SERVERLESS ? 60000 : 120000);

      if (jobAbort.signal.aborted) {
        onAbort();
        return;
      }
      jobAbort.signal.addEventListener('abort', onAbort, { once: true });

      ffmpeg.stdout.on('data', chunk => {
        chunks.push(chunk as Buffer);
      });
      ffmpeg.stderr.on('data', chunk => {
        stderrLog += chunk.toString();
        if (stderrLog.length > 1000) stderrLog = stderrLog.slice(-1000);
      });

      ffmpeg.on('error', err => {
        finish({ ok: false, status: 502, error: `Segment transmux error: ${err.message}` });
      });

      ffmpeg.on('close', code => {
        if (code === 0 && chunks.length > 0) {
          const out = Buffer.concat(chunks);
          if (IS_SERVERLESS && out.length > SERVERLESS_MAX_HLS_SEGMENT_BYTES) {
            finish({
              ok: false,
              status: 413,
              error: 'HLS transmux segment exceeded serverless payload ceiling; retry with video transcoding enabled',
              code: 'SEGMENT_TOO_LARGE',
              retryTranscode: true
            });
            return;
          }
          finish({ ok: true, buffer: out });
        } else {
          finish({
            ok: false,
            status: 502,
            error: 'Failed to generate HLS transmux segment',
            detail: stderrLog.trim().slice(0, 200)
          });
        }
      });
    });
  } finally {
    releaseHlsEncodeSlot();
  }
}

function scheduleHlsSegmentPrewarm(
  resolved: NonNullable<Awaited<ReturnType<typeof resolveUpstreamTargets>>>,
  options: HlsSegmentOptions,
  startSec: number
): void {
  if (IS_SERVERLESS) return;
  const totalDur = options.totalDurationSeconds;
  if (!totalDur || !Number.isFinite(totalDur) || totalDur <= 0) return;

  const targetStart = Math.round(Math.max(0, startSec) * 1000) / 1000;
  if (targetStart >= totalDur - 0.05) return;

  const segDur = Math.min(HLS_TRANSMUX_SEGMENT_SECONDS, Math.max(0.25, totalDur - targetStart));
  const segOptions: HlsSegmentOptions = {
    ...options,
    startSeconds: targetStart,
    durationSeconds: segDur
  };
  const segKey = buildHlsSegmentCacheKey(segOptions, targetStart, segDur);
  if (getCachedHlsSegment(segKey) || hlsSegmentInFlight.has(segKey)) return;
  // Never starve foreground seeks/segments
  if (activeHlsPrewarms >= HLS_MAX_PREWARM_CONCURRENT || activeHlsEncodes >= Math.max(1, HLS_MAX_CONCURRENT_ENCODES - 1)) {
    return;
  }

  activeHlsPrewarms += 1;
  const jobAbort = new AbortController();
  const promise = runHlsSegmentEncode(resolved, segOptions, targetStart, segDur, jobAbort)
    .then(result => {
      if (result.ok) {
        putCachedHlsSegment(segKey, result.buffer);
      }
      return result;
    })
    .finally(() => {
      activeHlsPrewarms = Math.max(0, activeHlsPrewarms - 1);
      hlsSegmentInFlight.delete(segKey);
    });

  hlsSegmentInFlight.set(segKey, {
    promise,
    isPrewarm: true,
    waiters: 0,
    abort: () => jobAbort.abort()
  });
}

function scheduleNextHlsSegmentPrewarm(
  resolved: NonNullable<Awaited<ReturnType<typeof resolveUpstreamTargets>>>,
  options: HlsSegmentOptions,
  currentStartSec: number
): void {
  if (IS_SERVERLESS) return;
  const candLower = (resolved.candidates[0] || '').toLowerCase();
  const isQuotaSensitive =
    candLower.includes('.workers.dev') ||
    candLower.includes('hubcloud') ||
    candLower.includes('pixeldrain');
  const maxSteps = isQuotaSensitive
    ? options.canCopyVideo
      ? 2
      : 1
    : options.canCopyVideo
      ? 3
      : 2;
  for (let step = 1; step <= maxSteps; step++) {
    scheduleHlsSegmentPrewarm(resolved, options, currentStartSec + HLS_TRANSMUX_SEGMENT_SECONDS * step);
  }
}

export async function streamTransmuxedHlsPlaylist(
  req: Request,
  res: Response,
  options: {
    rawUrl: string;
    audioIndex?: number;
    forceTranscodeVideo?: boolean;
    audioDelay?: number;
    customHeaders?: Record<string, string>;
  }
): Promise<void> {
  const resolved = await resolveUpstreamTargets(options.rawUrl, options.customHeaders);
  if (!resolved) {
    res.status(400).send('#EXTM3U\n#EXT-X-ENDLIST\n');
    return;
  }

  if (!(await hasFfmpegBinary())) {
    res.status(503).json({
      error: 'Server FFmpeg binary unavailable in this runtime; switching to direct/WASM playback',
      code: 'FFMPEG_UNAVAILABLE',
      fallbackDirect: true
    });
    return;
  }

  const { probe, failure } = await probeMediaStreamDetailed(options.rawUrl, options.customHeaders);
  const duration = probe?.duration && Number.isFinite(probe.duration) ? probe.duration : 0;
  if (!probe || duration <= 0) {
    if (failure) {
      res.status(failure.httpStatus).json({
        error: failure.error,
        code: failure.code,
        detail: failure.detail
      });
      return;
    }
    res.status(422).json({ error: 'Unable to determine media duration for HLS transmux playlist' });
    return;
  }

  const audio = Math.max(0, Math.floor(options.audioIndex ?? 0));
  const selectedAudio =
    probe.audioTracks.length > 0
      ? probe.audioTracks.find(t => t.index === audio) || probe.audioTracks[0]
      : undefined;
  const vStreamIdx = probe.videoStreamIndex !== undefined ? probe.videoStreamIndex : -1;
  const aStreamIdx = selectedAudio?.streamIndex !== undefined ? selectedAudio.streamIndex : -1;
  const canCopyFlag = probe.canCopyVideo && !options.forceTranscodeVideo ? 1 : 0;
  const probeMetaPart = `&vIdx=${vStreamIdx}&aIdx=${aStreamIdx}&w=${probe.width || 0}&h=${probe.height || 0}&vCopy=${canCopyFlag}&total=${duration.toFixed(2)}`;

  const transcodePart = options.forceTranscodeVideo ? '&transcodeVideo=1' : '';
  const delayPart =
    options.audioDelay && Math.abs(options.audioDelay) > 0.01 ? `&audioDelay=${options.audioDelay}` : '';
  const targetRefPart = !IS_SERVERLESS
    ? `sid=${registerHlsTransmuxTarget(options.rawUrl, options.customHeaders)}`
    : `url=${encodeURIComponent(options.rawUrl)}${
        options.customHeaders && Object.keys(options.customHeaders).length > 0
          ? `&headers=${encodeURIComponent(JSON.stringify(options.customHeaders))}`
          : ''
      }`;

  const lines: string[] = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    `#EXT-X-TARGETDURATION:${HLS_TRANSMUX_SEGMENT_SECONDS + 1}`,
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-PLAYLIST-TYPE:VOD'
  ];

  let cursor = 0;
  while (cursor < duration - 0.05) {
    const segDur = Math.min(HLS_TRANSMUX_SEGMENT_SECONDS, Math.max(0.25, duration - cursor));
    lines.push(`#EXTINF:${segDur.toFixed(3)},`);
    lines.push(
      `/api/proxy/transmux-hls/segment.ts?${targetRefPart}&start=${cursor.toFixed(3)}&dur=${segDur.toFixed(
        3
      )}&audio=${audio}${probeMetaPart}${transcodePart}${delayPart}`
    );
    cursor += HLS_TRANSMUX_SEGMENT_SECONDS;
  }
  lines.push('#EXT-X-ENDLIST');

  // Immediately prewarm segment 0 (and 1) so encoding overlaps with browser playlist parsing
  if (!IS_SERVERLESS && duration > 0.05) {
    const prewarmBase: HlsSegmentOptions = {
      rawUrl: options.rawUrl,
      startSeconds: 0,
      durationSeconds: Math.min(HLS_TRANSMUX_SEGMENT_SECONDS, duration),
      audioIndex: audio,
      forceTranscodeVideo: options.forceTranscodeVideo,
      audioDelay: options.audioDelay,
      customHeaders: options.customHeaders,
      videoStreamIndex: vStreamIdx >= 0 ? vStreamIdx : undefined,
      audioStreamIndex: aStreamIdx >= 0 ? aStreamIdx : undefined,
      width: probe.width || 0,
      height: probe.height || 0,
      canCopyVideo: probe.canCopyVideo && !options.forceTranscodeVideo,
      totalDurationSeconds: duration
    };
    scheduleHlsSegmentPrewarm(resolved, prewarmBase, 0);
    if (prewarmBase.canCopyVideo && duration > HLS_TRANSMUX_SEGMENT_SECONDS + 0.05) {
      scheduleHlsSegmentPrewarm(resolved, prewarmBase, HLS_TRANSMUX_SEGMENT_SECONDS);
    }
  }

  res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('X-Accel-Buffering', 'no');
  res.setHeader('Cache-Control', 'no-store');
  res.send(lines.join('\n'));
}

type PrewarmResult = {
  ok: boolean;
  resolved: boolean;
  probed: boolean;
  prewarmed: boolean;
  duration?: number;
  needsTransmux?: boolean;
  canCopyVideo?: boolean;
  rateLimited?: boolean;
  error?: string;
};

const prewarmRequestedMap = new Map<string, { ts: number; result: PrewarmResult }>();
const PREWARM_DEDUPE_TTL_MS = 60_000;
const PREWARM_DEDUPE_MAX = 64;

export async function prewarmTransmuxStream(options: {
  rawUrl: string;
  audioIndex?: number;
  forceTranscodeVideo?: boolean;
  audioDelay?: number;
  customHeaders?: Record<string, string>;
  pretransmux?: boolean;
}): Promise<PrewarmResult> {
  const key = `${options.rawUrl}|a=${options.audioIndex ?? 0}|tv=${options.forceTranscodeVideo ? 1 : 0}|tx=${options.pretransmux !== false ? 1 : 0}`;
  const now = Date.now();
  const prev = prewarmRequestedMap.get(key);
  if (prev && now - prev.ts < PREWARM_DEDUPE_TTL_MS) {
    return { ...prev.result, prewarmed: false };
  }
  if (prewarmRequestedMap.size >= PREWARM_DEDUPE_MAX) {
    const oldest = prewarmRequestedMap.keys().next().value;
    if (oldest) prewarmRequestedMap.delete(oldest);
  }
  const pendingResult: PrewarmResult = { ok: false, resolved: false, probed: false, prewarmed: false };
  prewarmRequestedMap.set(key, { ts: now, result: pendingResult });

  const resolved = await resolveUpstreamTargets(options.rawUrl, options.customHeaders);
  if (!resolved) {
    const result: PrewarmResult = { ok: false, resolved: false, probed: false, prewarmed: false, error: 'Invalid URL' };
    prewarmRequestedMap.set(key, { ts: Date.now(), result });
    return result;
  }

  const { probe, failure } = await probeMediaStreamDetailed(options.rawUrl, options.customHeaders);
  if (!probe) {
    const isRateLimited = Boolean(
      failure && (failure.httpStatus === 403 || failure.httpStatus === 429)
    );
    const result: PrewarmResult = {
      ok: false,
      resolved: true,
      probed: false,
      prewarmed: false,
      rateLimited: isRateLimited,
      error: failure?.error
    };
    prewarmRequestedMap.set(key, { ts: Date.now(), result });
    return result;
  }

  const duration = Number.isFinite(probe.duration) ? probe.duration : 0;
  const needsTransmux = Boolean(probe.needsRemux || probe.hasUnsafeAudio || options.forceTranscodeVideo);
  let prewarmed = false;

  if (
    !IS_SERVERLESS &&
    options.pretransmux !== false &&
    duration > 0.05 &&
    needsTransmux &&
    (await hasFfmpegBinary())
  ) {
    const audio = Math.max(0, Math.floor(options.audioIndex ?? 0));
    const selectedAudio =
      probe.audioTracks.length > 0
        ? probe.audioTracks.find(t => t.index === audio) || probe.audioTracks[0]
        : undefined;
    const vStreamIdx = probe.videoStreamIndex !== undefined ? probe.videoStreamIndex : -1;
    const aStreamIdx = selectedAudio?.streamIndex !== undefined ? selectedAudio.streamIndex : -1;

    const prewarmBase: HlsSegmentOptions = {
      rawUrl: options.rawUrl,
      startSeconds: 0,
      durationSeconds: Math.min(HLS_TRANSMUX_SEGMENT_SECONDS, duration),
      audioIndex: audio,
      forceTranscodeVideo: options.forceTranscodeVideo,
      audioDelay: options.audioDelay,
      customHeaders: options.customHeaders,
      videoStreamIndex: vStreamIdx >= 0 ? vStreamIdx : undefined,
      audioStreamIndex: aStreamIdx >= 0 ? aStreamIdx : undefined,
      width: probe.width || 0,
      height: probe.height || 0,
      canCopyVideo: probe.canCopyVideo && !options.forceTranscodeVideo,
      totalDurationSeconds: duration
    };
    scheduleHlsSegmentPrewarm(resolved, prewarmBase, 0);
    if (prewarmBase.canCopyVideo && duration > HLS_TRANSMUX_SEGMENT_SECONDS + 0.05) {
      scheduleHlsSegmentPrewarm(resolved, prewarmBase, HLS_TRANSMUX_SEGMENT_SECONDS);
    }
    prewarmed = true;
  }

  const result: PrewarmResult = {
    ok: true,
    resolved: true,
    probed: true,
    prewarmed,
    duration,
    needsTransmux,
    canCopyVideo: probe.canCopyVideo
  };
  prewarmRequestedMap.set(key, { ts: Date.now(), result });
  return result;
}

export async function streamTransmuxedHlsSegment(
  req: Request,
  res: Response,
  options: HlsSegmentOptions
): Promise<void> {
  const resolved = await resolveUpstreamTargets(options.rawUrl, options.customHeaders);
  if (!resolved) {
    res.status(400).json({ error: 'Valid public media URL required' });
    return;
  }

  if (!(await hasFfmpegBinary())) {
    res.status(503).json({
      error: 'FFmpeg binary unavailable',
      code: 'FFMPEG_UNAVAILABLE',
      fallbackDirect: true
    });
    return;
  }

  const startSec = Math.max(0, Number.isFinite(options.startSeconds) ? options.startSeconds : 0);
  const segDur = Math.min(
    12,
    Math.max(0.25, Number.isFinite(options.durationSeconds) ? options.durationSeconds : HLS_TRANSMUX_SEGMENT_SECONDS)
  );
  const cacheKey = buildHlsSegmentCacheKey(options, startSec, segDur);

  const cached = getCachedHlsSegment(cacheKey);
  if (cached) {
    res.status(200);
    res.setHeader('Content-Type', 'video/mp2t');
    res.setHeader('Content-Length', String(cached.length));
    res.setHeader('Cache-Control', 'private, max-age=120');
    res.setHeader('X-Transmux-Cache', 'HIT');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.send(cached);
    scheduleNextHlsSegmentPrewarm(resolved, options, startSec);
    return;
  }

  let clientClosed = false;
  let job = hlsSegmentInFlight.get(cacheKey);
  let cacheHeader: 'MISS' | 'COALESCED' = 'MISS';

  if (job) {
    cacheHeader = 'COALESCED';
    job.waiters += 1;
  } else {
    const jobAbort = new AbortController();
    const newJob: HlsSegmentInFlightJob = {
      isPrewarm: false,
      waiters: 1,
      abort: () => jobAbort.abort(),
      promise: runHlsSegmentEncode(resolved, options, startSec, segDur, jobAbort)
        .then(result => {
          if (result.ok) {
            putCachedHlsSegment(cacheKey, result.buffer);
          }
          return result;
        })
        .finally(() => {
          hlsSegmentInFlight.delete(cacheKey);
        })
    };
    hlsSegmentInFlight.set(cacheKey, newJob);
    job = newJob;
  }

  let releasedWaiter = false;
  const releaseWaiter = (abortIfUnwatched: boolean) => {
    if (releasedWaiter || !job) return;
    releasedWaiter = true;
    job.waiters = Math.max(0, job.waiters - 1);
    if (abortIfUnwatched && !job.isPrewarm && job.waiters === 0) {
      job.abort();
    }
  };

  const markClientClosed = () => {
    if (!clientClosed) {
      clientClosed = true;
      releaseWaiter(true);
    }
  };
  req.once('close', markClientClosed);
  res.once('close', markClientClosed);

  const result = await job.promise;
  releaseWaiter(false);

  if (clientClosed || res.writableEnded) return;

  if (result.ok) {
    res.status(200);
    res.setHeader('Content-Type', 'video/mp2t');
    res.setHeader('Content-Length', String(result.buffer.length));
    res.setHeader('Cache-Control', 'private, max-age=120');
    res.setHeader('X-Transmux-Cache', cacheHeader);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.send(result.buffer);
    scheduleNextHlsSegmentPrewarm(resolved, options, startSec);
  } else if (!res.headersSent) {
    res.status(result.status).json({
      error: result.error,
      ...(result.code ? { code: result.code } : {}),
      ...(result.detail ? { detail: result.detail } : {}),
      ...(result.retryTranscode ? { retryTranscode: true } : {})
    });
  }
}
