import fs from 'fs';
import os from 'os';
import path from 'path';
import { Request, Response } from 'express';
import { TorrentEngine, TorrentFile } from 'torrent-stream';
import { createFastTorrentEngine } from './torrent-stream-fast.js';
import { probeMediaStream } from './stream-transmux.js';

function resolveTorrentTmpRoot(): string {
  const candidates = [
    process.env.PINEAPPLE_TORRENT_TMP_DIR?.trim(),
    path.join(os.tmpdir(), 'pineapple-torrents'),
    path.join(process.cwd(), '.tmp', 'pineapple-torrents')
  ].filter((p): p is string => Boolean(p));

  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      return dir;
    } catch {
      // try next writable directory (Android does not allow writing to /tmp)
    }
  }
  return candidates[0] || path.join(process.cwd(), 'pineapple-torrents');
}

export interface TorrentEngineLimits {
  maxActiveEngines: number;
  engineIdleTtlMs: number;
  headPrewarmBytes: number;
  tailPrewarmBytes: number;
  readaheadBytes: number;
  readaheadSlideStep: number;
}

export function getTorrentEngineLimits(isMobileNode: boolean): TorrentEngineLimits {
  if (isMobileNode) {
    return {
      maxActiveEngines: 1,
      engineIdleTtlMs: 8 * 60 * 1000, // 8 minutes on mobile to reclaim RAM/storage quickly
      headPrewarmBytes: 6 * 1024 * 1024, // 6 MB initial buffer
      tailPrewarmBytes: 1 * 1024 * 1024, // 1 MB tail (MP4 moov / MKV Cues)
      readaheadBytes: 10 * 1024 * 1024, // 10 MB read-ahead window
      readaheadSlideStep: 2 * 1024 * 1024,
    };
  }
  return {
    maxActiveEngines: 3,
    engineIdleTtlMs: 20 * 60 * 1000, // 20 minutes
    headPrewarmBytes: 16 * 1024 * 1024, // Pre-fetch first 16 MB sequentially
    tailPrewarmBytes: 1 * 1024 * 1024, // Pre-fetch last 1 MB (MP4 moov / MKV Cues)
    readaheadBytes: 24 * 1024 * 1024, // 24 MB sequential read-ahead window
    readaheadSlideStep: 2 * 1024 * 1024,
  };
}

const TORRENT_TMP_ROOT = resolveTorrentTmpRoot();
const ENGINE_LIMITS = getTorrentEngineLimits(process.env.PINEAPPLE_MOBILE_NODE === '1');
const MAX_ACTIVE_ENGINES = ENGINE_LIMITS.maxActiveEngines;
const ENGINE_IDLE_TTL_MS = ENGINE_LIMITS.engineIdleTtlMs;
const HEAD_PREWARM_BYTES = ENGINE_LIMITS.headPrewarmBytes;
const TAIL_PREWARM_BYTES = ENGINE_LIMITS.tailPrewarmBytes;
const READAHEAD_BYTES = ENGINE_LIMITS.readaheadBytes;
const READAHEAD_SLIDE_STEP = ENGINE_LIMITS.readaheadSlideStep;

const DEFAULT_TRACKERS = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'udp://exodus.desync.com:6969/announce',
  'udp://open.demonii.com:1337/announce',
  'udp://tracker.dump.cl:6969/announce',
  'udp://tracker.tiny-vps.com:6969/announce',
  'udp://tracker.cyberia.is:6969/announce',
  'udp://explodie.org:6969/announce',
  'udp://tracker1.bt.moack.co.kr:80/announce',
  'udp://tracker.theoks.net:6969/announce',
  'udp://tracker-udp.gbitt.info:80/announce',
  'udp://retracker01-msk-virt.corbina.net:80/announce',
  'udp://movies.zsw.ca:6969/announce',
  'udp://p4p.arenabg.com:1337/announce',
  'udp://tracker.moeking.me:6969/announce',
  'udp://tracker.bittor.to:1337/announce',
  'https://tracker.tamersunion.org:443/announce',
  'https://tracker.gbitt.info:443/announce',
  'https://tracker.bt4g.com:443/announce',
  'https://tracker.nanoha.org:443/announce',
  'https://tr.ready4.icu:443/announce',
  'https://tracker.loligirl.cn:443/announce',
  'https://tracker.pmman.tech:443/announce',
  'http://tracker.openbittorrent.com:80/announce',
  'http://tracker.opentrackr.org:1337/announce',
  'wss://tracker.openwebtorrent.com',
  'wss://tracker.btorrent.xyz',
  'wss://tracker.webtorrent.dev',
  'wss://tracker.files.fm:7073/announce'
];

const VIDEO_EXT_REGEX = /\.(mp4|mkv|webm|avi|mov|m4v|ts|mpg|mpeg|wmv)$/i;
const SUBTITLE_EXT_REGEX = /\.(srt|vtt)$/i;

export interface TorrentSubtitleInfo {
  index: number;
  name: string;
  lang: string;
  length: number;
  url: string;
}

export interface TorrentStatusResponse {
  ok: boolean;
  ready: boolean;
  metadataLoaded?: boolean;
  hasHeadPiece?: boolean;
  isStreamable?: boolean;
  infoHash: string;
  name?: string;
  fileIdx?: number;
  fileName?: string;
  fileSize?: number;
  isMkv: boolean;
  needsTransmux: boolean;
  peers: number;
  downloadSpeed: number;
  uploadSpeed: number;
  downloadedBytes: number;
  progress: number;
  streamUrl?: string;
  transmuxUrl?: string;
  subtitleFiles: TorrentSubtitleInfo[];
  error?: string;
}

interface ManagedTorrent {
  infoHash: string;
  magnet: string;
  engine: TorrentEngine;
  ready: boolean;
  readyPromise: Promise<void>;
  selectedFileIdx?: number;
  selectedFile?: TorrentFile;
  subtitleFiles: Array<{ index: number; file: TorrentFile; lang: string }>;
  createdAt: number;
  lastAccessedAt: number;
  tmpDir: string;
  season?: number;
  episode?: number;
  filenameHint?: string;
  requestedFileIdx?: number;
  activeWindow?: { from: number; to: number; priority: number };
  windowNotify: () => void;
  probeWarmupTriggered: boolean;
}

function getMimeTypeForFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.mp4') || lower.endsWith('.m4v')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mkv')) return 'video/x-matroska';
  if (lower.endsWith('.avi')) return 'video/x-msvideo';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.ts')) return 'video/mp2t';
  return 'application/octet-stream';
}

function inferSubtitleLang(filename: string): string {
  const base = path.basename(filename, path.extname(filename)).toLowerCase();
  const parts = base.split(/[.\-_[\]\s]+/).filter(Boolean);
  const last = parts[parts.length - 1] || '';
  const langMap: Record<string, string> = {
    en: 'en',
    eng: 'en',
    english: 'en',
    ja: 'ja',
    jpn: 'ja',
    japanese: 'ja',
    ko: 'ko',
    kor: 'ko',
    korean: 'ko',
    es: 'es',
    spa: 'es',
    spanish: 'es',
    fr: 'fr',
    fre: 'fr',
    fra: 'fr',
    french: 'fr',
    de: 'de',
    ger: 'de',
    deu: 'de',
    german: 'de',
    hi: 'hi',
    hin: 'hi',
    hindi: 'hi',
    pt: 'pt',
    por: 'pt',
    it: 'it',
    ita: 'it',
    ru: 'ru',
    rus: 'ru',
    zh: 'zh',
    chi: 'zh',
    zho: 'zh',
    ar: 'ar',
    ara: 'ar'
  };
  return langMap[last] || 'en';
}

function srtToVtt(raw: string): string {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (normalized.startsWith('WEBVTT')) return normalized;
  const converted = normalized.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  return `WEBVTT\n\n${converted}\n`;
}

export function extractInfoHash(input?: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  const btihMatch = trimmed.match(/urn:btih:([a-zA-Z0-9]{32,40})/i);
  if (btihMatch) return btihMatch[1].toLowerCase();
  if (/^[a-f0-9]{40}$/i.test(trimmed) || /^[a-z2-7]{32}$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  return null;
}

function buildEnrichedMagnet(params: {
  magnet?: string;
  infoHash?: string;
  sources?: string[];
  title?: string;
}): { infoHash: string; magnet: string; trackers: string[] } | null {
  const rawMagnet = params.magnet?.trim() || '';
  const hash = extractInfoHash(rawMagnet) || extractInfoHash(params.infoHash);
  if (!hash) return null;

  const trackers = new Set<string>(DEFAULT_TRACKERS);

  if (rawMagnet) {
    const trMatches = rawMagnet.matchAll(/[?&]tr=([^&]+)/gi);
    for (const m of trMatches) {
      try {
        const decoded = decodeURIComponent(m[1]).trim();
        if (/^(udp|https?|wss?):\/\//i.test(decoded)) {
          trackers.add(decoded);
        }
      } catch {}
    }
  }

  if (Array.isArray(params.sources)) {
    for (const src of params.sources) {
      const clean = String(src || '').replace(/^tracker:/i, '').trim();
      if (/^(udp|https?|wss?):\/\//i.test(clean)) {
        trackers.add(clean);
      }
    }
  }

  let magnet = rawMagnet.startsWith('magnet:?')
    ? rawMagnet
    : `magnet:?xt=urn:btih:${hash}${params.title ? `&dn=${encodeURIComponent(params.title)}` : ''}`;

  for (const tr of trackers) {
    const encoded = encodeURIComponent(tr);
    if (!magnet.includes(encoded) && !magnet.includes(tr)) {
      magnet += `&tr=${encoded}`;
    }
  }

  return { infoHash: hash, magnet, trackers: Array.from(trackers) };
}

class TorrentStreamingService {
  private engines = new Map<string, ManagedTorrent>();

  constructor() {
    try {
      fs.mkdirSync(TORRENT_TMP_ROOT, { recursive: true });
    } catch (err: any) {
      console.warn('[TorrentEngine] Deferred tmp root creation:', err?.message || err);
    }
    setInterval(() => this.cleanupIdleEngines(), 60 * 1000).unref();
  }

  private cleanupIdleEngines() {
    const now = Date.now();
    for (const [hash, entry] of this.engines.entries()) {
      if (now - entry.lastAccessedAt > ENGINE_IDLE_TTL_MS) {
        this.destroyEngine(hash);
      }
    }
  }

  private evictOldestIfFull(keepHash?: string) {
    if (this.engines.size < MAX_ACTIVE_ENGINES) return;
    let oldestHash: string | null = null;
    let oldestTime = Infinity;
    for (const [hash, entry] of this.engines.entries()) {
      if (hash === keepHash) continue;
      if (entry.lastAccessedAt < oldestTime) {
        oldestTime = entry.lastAccessedAt;
        oldestHash = hash;
      }
    }
    if (oldestHash) {
      this.destroyEngine(oldestHash);
    }
  }

  destroyEngine(infoHash: string) {
    const key = infoHash.toLowerCase();
    const entry = this.engines.get(key);
    if (!entry) return;
    this.engines.delete(key);
    try {
      entry.engine.destroy(() => {
        try {
          fs.rmSync(entry.tmpDir, { recursive: true, force: true });
        } catch {}
      });
    } catch {
      try {
        fs.rmSync(entry.tmpDir, { recursive: true, force: true });
      } catch {}
    }
  }

  private getFilePieceBounds(managed: ManagedTorrent, file: TorrentFile): {
    pieceLength: number;
    startPiece: number;
    endPiece: number;
  } {
    const pieceLength = managed.engine.torrent?.pieceLength || 262144;
    const startPiece = Math.floor(file.offset / pieceLength);
    const endPiece = Math.max(
      startPiece,
      Math.floor((file.offset + Math.max(0, file.length - 1)) / pieceLength)
    );
    return { pieceLength, startPiece, endPiece };
  }

  private updateReadAheadWindow(
    managed: ManagedTorrent,
    file: TorrentFile,
    byteOffset: number,
    priority: number = 25
  ) {
    if (!managed.ready || file.length <= 0) return;
    const { pieceLength, startPiece: fileStart, endPiece: fileEnd } = this.getFilePieceBounds(managed, file);
    const clampedByte = Math.max(0, Math.min(file.length - 1, byteOffset));
    const reqPiece = Math.max(
      fileStart,
      Math.min(fileEnd, Math.floor((file.offset + clampedByte) / pieceLength))
    );
    const lookaheadPieces = Math.max(4, Math.ceil(READAHEAD_BYTES / pieceLength));
    const windowEnd = Math.min(fileEnd, reqPiece + lookaheadPieces);

    const prev = managed.activeWindow;
    if (
      prev &&
      prev.priority === priority &&
      reqPiece >= prev.from &&
      reqPiece <= prev.from + Math.max(1, Math.floor(lookaheadPieces / 4)) &&
      prev.to >= windowEnd
    ) {
      // Current window already strongly covers ahead; just bump critical pieces
      managed.engine.critical(reqPiece, Math.min(4, windowEnd - reqPiece + 1));
      return;
    }

    if (prev) {
      try {
        managed.engine.deselect(prev.from, prev.to, prev.priority, managed.windowNotify);
      } catch {}
    }

    managed.activeWindow = { from: reqPiece, to: windowEnd, priority };
    managed.engine.select(reqPiece, windowEnd, priority, managed.windowNotify);
    managed.engine.critical(reqPiece, Math.min(4, windowEnd - reqPiece + 1));
  }

  private prewarmHeadAndTail(managed: ManagedTorrent, file: TorrentFile) {
    if (!managed.ready || file.length <= 0) return;
    const { pieceLength, startPiece, endPiece } = this.getFilePieceBounds(managed, file);
    const immediateHeadCount = Math.max(1, Math.ceil((2 * 1024 * 1024) / pieceLength));
    const immediateHeadEnd = Math.min(endPiece, startPiece + immediateHeadCount);
    const headCount = Math.max(2, Math.ceil(HEAD_PREWARM_BYTES / pieceLength));
    const headEnd = Math.min(endPiece, startPiece + headCount);
    const tailCount = Math.max(1, Math.ceil(TAIL_PREWARM_BYTES / pieceLength));
    const tailStart = Math.max(startPiece, endPiece - tailCount);

    // 1. Highest priority for immediate 2MB header + tail 1MB (moov/Cues) so playback & ffprobe start instantly
    managed.engine.select(startPiece, immediateHeadEnd, 30, managed.windowNotify);
    managed.engine.critical(startPiece, Math.min(4, immediateHeadEnd - startPiece + 1));

    if (tailStart > immediateHeadEnd) {
      managed.engine.select(tailStart, endPiece, 30, managed.windowNotify);
      managed.engine.critical(tailStart, Math.min(2, endPiece - tailStart + 1));
    }

    // 2. Background sequential head buffer (up to 16 MB)
    if (headEnd > immediateHeadEnd) {
      managed.engine.select(immediateHeadEnd + 1, headEnd, 15, managed.windowNotify);
    }
  }

  private maybePrewarmProbe(managed: ManagedTorrent) {
    if (managed.probeWarmupTriggered || !managed.ready || !managed.selectedFile || managed.selectedFileIdx === undefined) {
      return;
    }
    const bitfield = managed.engine.bitfield;
    if (!bitfield) return;

    const { startPiece, endPiece } = this.getFilePieceBounds(managed, managed.selectedFile);
    const hasHead = bitfield.get(startPiece);
    const hasTail = bitfield.get(endPiece);
    const lowerName = managed.selectedFile.name.toLowerCase();
    const isMp4 = lowerName.endsWith('.mp4') || lowerName.endsWith('.m4v');

    if (hasHead && (!isMp4 || hasTail)) {
      managed.probeWarmupTriggered = true;
      const streamUrl = `/api/torrent/stream?infoHash=${encodeURIComponent(managed.infoHash)}&fileIdx=${managed.selectedFileIdx}`;
      probeMediaStream(streamUrl).catch(() => {});
    }
  }

  private pickTargetFile(
    files: TorrentFile[],
    opts: { requestedFileIdx?: number; season?: number; episode?: number; filenameHint?: string }
  ): { file: TorrentFile; index: number } | null {
    if (!files || files.length === 0) return null;

    // 1. Explicit fileIdx from Stremio/Torrentio
    if (
      typeof opts.requestedFileIdx === 'number' &&
      opts.requestedFileIdx >= 0 &&
      opts.requestedFileIdx < files.length
    ) {
      const candidate = files[opts.requestedFileIdx];
      if (candidate && VIDEO_EXT_REGEX.test(candidate.name)) {
        return { file: candidate, index: opts.requestedFileIdx };
      }
    }

    const videoEntries = files
      .map((file, index) => ({ file, index }))
      .filter(e => VIDEO_EXT_REGEX.test(e.file.name) && !/sample/i.test(e.file.name));

    const pool =
      videoEntries.length > 0
        ? videoEntries
        : files.map((file, index) => ({ file, index })).filter(e => VIDEO_EXT_REGEX.test(e.file.name));

    if (pool.length === 0) {
      let largestIdx = 0;
      for (let i = 1; i < files.length; i++) {
        if (files[i].length > files[largestIdx].length) largestIdx = i;
      }
      return { file: files[largestIdx], index: largestIdx };
    }

    // 2. Match filename hint if available
    if (opts.filenameHint) {
      const cleanHint = opts.filenameHint.toLowerCase().trim();
      const exactHint = pool.find(e => e.file.name.toLowerCase() === cleanHint || e.file.path.toLowerCase().includes(cleanHint));
      if (exactHint) return exactHint;
    }

    // 3. Match TV season/episode pattern inside season packs (e.g. S01E02 or 1x02)
    if (opts.season && opts.episode) {
      const sPad = String(opts.season).padStart(2, '0');
      const ePad = String(opts.episode).padStart(2, '0');
      const epRegex = new RegExp(`(?:s0?${opts.season}[\\s._-]*e0?${opts.episode}|s${sPad}e${ePad}|\\b${opts.season}x0?${opts.episode}\\b)`, 'i');
      const epMatch = pool.find(e => epRegex.test(e.file.name) || epRegex.test(e.file.path));
      if (epMatch) return epMatch;
    }

    // 4. Default to largest video file
    pool.sort((a, b) => b.file.length - a.file.length);
    return pool[0];
  }

  private configureFileSelection(managed: ManagedTorrent) {
    const files = managed.engine.files || [];
    const target = this.pickTargetFile(files, {
      requestedFileIdx: managed.requestedFileIdx,
      season: managed.season,
      episode: managed.episode,
      filenameHint: managed.filenameHint
    });

    if (managed.activeWindow) {
      try {
        managed.engine.deselect(
          managed.activeWindow.from,
          managed.activeWindow.to,
          managed.activeWindow.priority,
          managed.windowNotify
        );
      } catch {}
      managed.activeWindow = undefined;
    }

    const subtitleFiles: Array<{ index: number; file: TorrentFile; lang: string }> = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (target && i === target.index) {
        f.select();
      } else if (SUBTITLE_EXT_REGEX.test(f.name) && f.length < 2 * 1024 * 1024) {
        f.select();
        subtitleFiles.push({
          index: i,
          file: f,
          lang: inferSubtitleLang(f.name)
        });
      } else {
        f.deselect();
      }
    }

    managed.selectedFileIdx = target?.index;
    managed.selectedFile = target?.file;
    managed.subtitleFiles = subtitleFiles;
    managed.probeWarmupTriggered = false;

    if (target?.file) {
      this.prewarmHeadAndTail(managed, target.file);
      this.updateReadAheadWindow(managed, target.file, 0, 25);
    }
  }

  private getOrCreateManaged(params: {
    magnet?: string;
    infoHash?: string;
    fileIdx?: number;
    sources?: string[];
    title?: string;
    season?: number;
    episode?: number;
    filename?: string;
  }): ManagedTorrent | null {
    const parsed = buildEnrichedMagnet(params);
    if (!parsed) return null;

    const existing = this.engines.get(parsed.infoHash);
    if (existing) {
      existing.lastAccessedAt = Date.now();
      if (
        existing.ready &&
        typeof params.fileIdx === 'number' &&
        params.fileIdx !== existing.selectedFileIdx
      ) {
        existing.requestedFileIdx = params.fileIdx;
        this.configureFileSelection(existing);
      }
      return existing;
    }

    this.evictOldestIfFull(parsed.infoHash);

    const tmpDir = path.join(resolveTorrentTmpRoot(), parsed.infoHash);
    fs.mkdirSync(tmpDir, { recursive: true });

    const engine = createFastTorrentEngine(parsed.magnet, {
      tmp: tmpDir,
      connections: 250,
      uploads: 2,
      timeout: 12000,
      verify: false,
      dht: true,
      tracker: true,
      trackers: parsed.trackers
    });

    try {
      engine.listen(0);
    } catch {}

    let resolveReady!: () => void;
    const readyPromise = new Promise<void>(resolve => {
      resolveReady = resolve;
    });

    const managed: ManagedTorrent = {
      infoHash: parsed.infoHash,
      magnet: parsed.magnet,
      engine,
      ready: false,
      readyPromise,
      subtitleFiles: [],
      createdAt: Date.now(),
      lastAccessedAt: Date.now(),
      tmpDir,
      season: params.season,
      episode: params.episode,
      filenameHint: params.filename,
      requestedFileIdx: params.fileIdx,
      windowNotify: () => {},
      probeWarmupTriggered: false
    };

    engine.on('ready', () => {
      managed.ready = true;
      this.configureFileSelection(managed);
      resolveReady();
    });

    engine.on('download', () => {
      this.maybePrewarmProbe(managed);
    });

    engine.on('error', (err: any) => {
      console.warn(`[TorrentEngine] Swarm error (${parsed.infoHash}):`, err?.message || err);
    });

    this.engines.set(parsed.infoHash, managed);
    return managed;
  }

  private buildStatus(managed: ManagedTorrent): TorrentStatusResponse {
    const file = managed.selectedFile;
    const fileIdx = managed.selectedFileIdx;
    const fileName = file?.name;
    const fileSize = file?.length || 0;
    const lowerName = (fileName || managed.filenameHint || '').toLowerCase();
    const isMkv = lowerName.endsWith('.mkv') || lowerName.endsWith('.avi') || lowerName.endsWith('.ts');
    // Torrents almost universally contain multi-channel surround sound (AC-3/E-AC-3/DTS/TrueHD) or non-standard
    // audio tracks that web browsers (Chrome, Edge, Firefox, Safari) cannot decode without software transcoding.
    // Defaulting needsTransmux to true routes the stream to FFmpeg transmux (-c:v copy, -c:a aac -ac 2), guaranteeing audio.
    const needsTransmux = true;

    const peers = managed.engine.swarm?.wires?.length || 0;
    const downloadSpeed = Math.round(managed.engine.swarm?.downloadSpeed?.() || 0);
    const uploadSpeed = Math.round(managed.engine.swarm?.uploadSpeed?.() || 0);
    const downloadedBytes = managed.engine.swarm?.downloaded || 0;
    const progress =
      fileSize > 0 ? Math.min(100, Math.round((downloadedBytes / fileSize) * 1000) / 10) : 0;

    const streamUrl =
      managed.ready && fileIdx !== undefined
        ? `/api/torrent/stream?infoHash=${encodeURIComponent(managed.infoHash)}&fileIdx=${fileIdx}`
        : undefined;

    const transmuxUrl = streamUrl
      ? `/api/proxy/transmux?url=${encodeURIComponent(streamUrl)}`
      : undefined;

    const { startPiece } = file
      ? this.getFilePieceBounds(managed, file)
      : { startPiece: 0 };
    const bitfield = managed.engine.bitfield;
    const hasHeadPiece = Boolean(bitfield && bitfield.get(startPiece));
    const metadataLoaded = managed.ready && Boolean(file);
    // Torrent is streamable once metadata is parsed AND (head piece is verified OR 384KB buffered OR active with peers for >10s)
    const isStreamable =
      metadataLoaded &&
      (hasHeadPiece ||
        downloadedBytes >= 384 * 1024 ||
        (Date.now() - managed.createdAt > 10000 && peers > 0));

    return {
      ok: true,
      ready: isStreamable,
      metadataLoaded,
      hasHeadPiece,
      isStreamable,
      infoHash: managed.infoHash,
      name: managed.engine.torrent?.name || managed.filenameHint,
      fileIdx,
      fileName,
      fileSize,
      isMkv,
      needsTransmux,
      peers,
      downloadSpeed,
      uploadSpeed,
      downloadedBytes,
      progress,
      streamUrl,
      transmuxUrl,
      subtitleFiles: managed.subtitleFiles.map(sf => ({
        index: sf.index,
        name: sf.file.name,
        lang: sf.lang,
        length: sf.file.length,
        url: `/api/torrent/subtitle?infoHash=${encodeURIComponent(managed.infoHash)}&fileIdx=${sf.index}`
      }))
    };
  }

  async prepareTorrent(params: {
    magnet?: string;
    infoHash?: string;
    fileIdx?: number;
    sources?: string[];
    title?: string;
    season?: number;
    episode?: number;
    filename?: string;
    waitMs?: number;
  }): Promise<TorrentStatusResponse> {
    const managed = this.getOrCreateManaged(params);
    if (!managed) {
      return {
        ok: false,
        ready: false,
        infoHash: '',
        isMkv: false,
        needsTransmux: true,
        peers: 0,
        downloadSpeed: 0,
        uploadSpeed: 0,
        downloadedBytes: 0,
        progress: 0,
        subtitleFiles: [],
        error: 'Valid magnet URI or infoHash required'
      };
    }

    const waitMs = Math.min(15000, Math.max(0, params.waitMs ?? 3000));
    if (!managed.ready && waitMs > 0) {
      await Promise.race([
        managed.readyPromise,
        new Promise<void>(resolve => setTimeout(resolve, waitMs))
      ]);
    }

    return this.buildStatus(managed);
  }

  getStatus(infoHash: string): TorrentStatusResponse | null {
    const hash = extractInfoHash(infoHash);
    if (!hash) return null;
    const managed = this.engines.get(hash);
    if (!managed) return null;
    managed.lastAccessedAt = Date.now();
    return this.buildStatus(managed);
  }

  async streamFile(
    req: Request,
    res: Response,
    infoHash: string,
    requestedFileIdx?: number
  ): Promise<void> {
    const hash = extractInfoHash(infoHash);
    if (!hash) {
      res.status(400).json({ error: 'Valid infoHash required' });
      return;
    }

    let managed = this.engines.get(hash);
    if (!managed) {
      managed = this.getOrCreateManaged({ infoHash: hash, fileIdx: requestedFileIdx }) || undefined;
    }
    if (!managed) {
      res.status(404).json({ error: 'Torrent session not found' });
      return;
    }

    managed.lastAccessedAt = Date.now();

    if (!managed.ready) {
      await Promise.race([
        managed.readyPromise,
        new Promise<void>(resolve => setTimeout(resolve, 15000))
      ]);
    }

    if (!managed.ready) {
      res.status(504).json({ error: 'Timed out waiting for torrent metadata from peers' });
      return;
    }

    const files = managed.engine.files || [];
    let targetFile = managed.selectedFile;
    if (
      typeof requestedFileIdx === 'number' &&
      requestedFileIdx >= 0 &&
      requestedFileIdx < files.length
    ) {
      targetFile = files[requestedFileIdx];
    }

    if (!targetFile) {
      res.status(404).json({ error: 'No playable video file found in torrent' });
      return;
    }

    const fileSize = targetFile.length;
    const contentType = getMimeTypeForFilename(targetFile.name);
    const rangeHeader = req.headers.range;

    let start = 0;
    let end = fileSize - 1;
    let statusCode = 200;

    if (rangeHeader) {
      const match = String(rangeHeader).match(/bytes=(\d*)-(\d*)/);
      if (match) {
        const parsedStart = match[1] ? parseInt(match[1], 10) : 0;
        const parsedEnd = match[2] ? parseInt(match[2], 10) : fileSize - 1;
        if (parsedStart >= fileSize || parsedStart < 0 || parsedEnd < parsedStart) {
          res.status(416);
          res.setHeader('Content-Range', `bytes */${fileSize}`);
          res.end();
          return;
        }
        start = parsedStart;
        end = Math.min(fileSize - 1, parsedEnd);
        statusCode = 206;
      }
    }

    const chunkSize = end - start + 1;
    res.status(statusCode);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Length', String(chunkSize));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (statusCode === 206) {
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    }

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    // Prioritize sequential read-ahead window from the requested range offset (without duplicating file.select)
    const isNearTail = fileSize > 2 * 1024 * 1024 && start >= fileSize - 2 * 1024 * 1024;
    const isLargeMainRead = chunkSize > 512 * 1024 && !isNearTail;
    if (isLargeMainRead || start === 0) {
      this.updateReadAheadWindow(managed, targetFile, start, 25);
    } else {
      // Short probe/tail read: mark immediate pieces critical without wiping main playback window
      const { pieceLength, startPiece, endPiece } = this.getFilePieceBounds(managed, targetFile);
      const pStart = Math.max(startPiece, Math.min(endPiece, Math.floor((targetFile.offset + start) / pieceLength)));
      const pEnd = Math.max(pStart, Math.min(endPiece, Math.floor((targetFile.offset + end) / pieceLength)));
      managed.engine.select(pStart, pEnd, 35, managed.windowNotify);
      managed.engine.critical(pStart, Math.min(2, pEnd - pStart + 1));
    }

    const readStream = targetFile.createReadStream({ start, end });
    managed.lastAccessedAt = Date.now();

    let streamedSinceSlide = 0;
    let currentByteCursor = start;

    if (isLargeMainRead) {
      readStream.on('data', (chunk: Buffer) => {
        currentByteCursor += chunk.length;
        streamedSinceSlide += chunk.length;
        managed!.lastAccessedAt = Date.now();
        if (streamedSinceSlide >= READAHEAD_SLIDE_STEP) {
          streamedSinceSlide = 0;
          this.updateReadAheadWindow(managed!, targetFile!, currentByteCursor, 25);
        }
      });
    }

    const cleanup = () => {
      try {
        readStream.destroy();
      } catch {}
    };

    req.on('close', cleanup);
    res.on('close', cleanup);

    readStream.on('error', err => {
      console.warn('[TorrentEngine] Stream read error:', err?.message || err);
      if (!res.headersSent) {
        res.status(500).end();
      } else if (!res.writableEnded) {
        res.end();
      }
    });

    readStream.pipe(res);
  }

  async readSubtitleVtt(infoHash: string, fileIdx: number): Promise<string | null> {
    const hash = extractInfoHash(infoHash);
    if (!hash) return null;
    const managed = this.engines.get(hash);
    if (!managed || !managed.ready) return null;

    const subEntry = managed.subtitleFiles.find(s => s.index === fileIdx);
    const file = subEntry?.file || managed.engine.files?.[fileIdx];
    if (!file || !SUBTITLE_EXT_REGEX.test(file.name)) return null;

    managed.lastAccessedAt = Date.now();
    file.select();

    return new Promise(resolve => {
      const chunks: Buffer[] = [];
      const stream = file.createReadStream();
      const timer = setTimeout(() => {
        try {
          stream.destroy();
        } catch {}
        resolve(null);
      }, 10000);

      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('error', () => {
        clearTimeout(timer);
        resolve(null);
      });
      stream.on('end', () => {
        clearTimeout(timer);
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(srtToVtt(raw));
      });
    });
  }
}

export const torrentEngine = new TorrentStreamingService();
