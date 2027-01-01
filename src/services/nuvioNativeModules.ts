import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { isAndroidNativeApp } from './androidNative.js';
import {
  ParsedAssScript,
  ParsedNzb,
  parseAssScript,
  parseNzbXml
} from '../utils/nuvioNativeLogic.js';

export type OfflineDownloadStatus =
  | 'queued'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface OfflineDownloadEntry {
  id: string;
  url: string;
  title: string;
  filename: string;
  kind: 'http' | 'torrent' | 'nzb';
  status: OfflineDownloadStatus;
  downloadedBytes: number;
  totalBytes: number;
  speedBytesPerSec: number;
  watchedEpisodes: number;
  totalEpisodes: number;
  localPath: string;
  errorMessage: string;
  updatedAtMs: number;
}

export interface OfflineDownloadStats {
  activeCount: number;
  queuedCount: number;
  completedCount: number;
  pausedCount: number;
  totalSpeedBytesPerSec: number;
  totalDownloadedBytes: number;
}

export interface AssSubtitleCapabilities {
  nativeAssParser: boolean;
  hasLibass: boolean;
  hasLibmpv: boolean;
  hasFfmpeg: boolean;
  renderer: 'native-libmpv-libass' | 'native-libass' | 'native-ass-parser' | 'web-ass-parser';
}

export interface BluRayClip {
  clipId: string;
  codecId: string;
  durationSec: number;
  exists?: boolean;
  streamPath?: string;
}

export interface BluRayPlaylist {
  playlist: string;
  valid: boolean;
  magic?: string;
  durationSec: number;
  clips: BluRayClip[];
}

export interface BluRayScanResult {
  ok: boolean;
  discType: 'BDMV' | 'BDAV' | 'unknown';
  rootPath?: string;
  playlists: BluRayPlaylist[];
  streams: Array<{ name: string; path: string; sizeBytes: number }>;
  mainFeature?: BluRayPlaylist;
  error?: string;
}

export interface NntpConnectionConfig {
  host: string;
  port: number;
  ssl: boolean;
  username?: string;
  password?: string;
  timeoutMs?: number;
}

interface OfflineDownloadPluginBridge {
  enqueue(opts: {
    id?: string;
    url: string;
    title?: string;
    filename?: string;
    kind?: 'http' | 'torrent' | 'nzb';
    headers?: Record<string, string>;
    watchedEpisodes?: number;
    totalEpisodes?: number;
  }): Promise<{ ok: boolean; id: string }>;
  pause(opts: { id: string }): Promise<{ ok: boolean }>;
  resume(opts: { id: string }): Promise<{ ok: boolean }>;
  cancel(opts: { id: string }): Promise<{ ok: boolean }>;
  remove(opts: { id: string }): Promise<{ ok: boolean }>;
  list(): Promise<{ items: OfflineDownloadEntry[]; stats: OfflineDownloadStats }>;
  getLocalUri(opts: { id: string }): Promise<{ exists: boolean; path?: string; contentUri?: string }>;
  addListener(eventName: string, fn: (data: any) => void): Promise<PluginListenerHandle>;
}

interface AssSubtitlePluginBridge {
  getCapabilities(): Promise<AssSubtitleCapabilities>;
  parseScript(opts: { script: string; maxCues?: number }): Promise<ParsedAssScript & { hasLibass: boolean }>;
}

interface BluRayPluginBridge {
  scanFolder(opts: { path: string }): Promise<BluRayScanResult>;
  parsePlaylist(opts: { mplsPath: string; streamDir?: string }): Promise<BluRayPlaylist>;
}

interface NntpUsenetPluginBridge {
  testConnection(opts: NntpConnectionConfig): Promise<{ ok: boolean; banner?: string; tls?: boolean; error?: string }>;
  parseNzb(opts: { xml: string }): Promise<ParsedNzb & { ok?: boolean; error?: string }>;
  fetchSegment(
    opts: NntpConnectionConfig & { messageId: string; outputName?: string }
  ): Promise<{ ok: boolean; rawBytes?: number; decodedBytes?: number; path?: string; error?: string }>;
}

export const OfflineDownloadNative = registerPlugin<OfflineDownloadPluginBridge>('OfflineDownload');
export const AssSubtitleNative = registerPlugin<AssSubtitlePluginBridge>('AssSubtitle');
export const BluRayNative = registerPlugin<BluRayPluginBridge>('BluRay');
export const NntpUsenetNative = registerPlugin<NntpUsenetPluginBridge>('NntpUsenet');

export async function listOfflineDownloads(): Promise<{
  native: boolean;
  items: OfflineDownloadEntry[];
  stats: OfflineDownloadStats;
}> {
  const emptyStats: OfflineDownloadStats = {
    activeCount: 0,
    queuedCount: 0,
    completedCount: 0,
    pausedCount: 0,
    totalSpeedBytesPerSec: 0,
    totalDownloadedBytes: 0
  };
  if (!isAndroidNativeApp()) {
    return { native: false, items: [], stats: emptyStats };
  }
  const res = await OfflineDownloadNative.list();
  return { native: true, items: res.items || [], stats: res.stats || emptyStats };
}

export async function getAssSubtitleCapabilities(): Promise<AssSubtitleCapabilities> {
  if (!isAndroidNativeApp()) {
    return {
      nativeAssParser: false,
      hasLibass: false,
      hasLibmpv: false,
      hasFfmpeg: false,
      renderer: 'web-ass-parser'
    };
  }
  try {
    return await AssSubtitleNative.getCapabilities();
  } catch {
    return {
      nativeAssParser: true,
      hasLibass: false,
      hasLibmpv: false,
      hasFfmpeg: false,
      renderer: 'native-ass-parser'
    };
  }
}

export async function parseAssSubtitleAuto(script: string, maxCues = 500): Promise<ParsedAssScript> {
  if (isAndroidNativeApp()) {
    try {
      return await AssSubtitleNative.parseScript({ script, maxCues });
    } catch {
      // Fall through to identical pure parser
    }
  }
  return parseAssScript(script, maxCues);
}

export async function parseNzbAuto(xml: string): Promise<ParsedNzb> {
  if (isAndroidNativeApp()) {
    try {
      const res = await NntpUsenetNative.parseNzb({ xml });
      if (Array.isArray(res?.files)) return res;
    } catch {
      // Fall through to pure parser
    }
  }
  return parseNzbXml(xml);
}

export async function testNntpServerNative(
  cfg: NntpConnectionConfig
): Promise<{ ok: boolean; banner?: string; tls?: boolean; error?: string }> {
  if (!isAndroidNativeApp()) {
    return {
      ok: false,
      error: 'Direct NNTP TCP/TLS sockets run inside the Android APK build.'
    };
  }
  return await NntpUsenetNative.testConnection(cfg);
}

export async function scanBluRayFolderNative(path: string): Promise<BluRayScanResult> {
  if (!isAndroidNativeApp()) {
    return {
      ok: false,
      discType: 'unknown',
      playlists: [],
      streams: [],
      error: 'Direct BDMV/BDAV folder scanning runs inside the Android APK build.'
    };
  }
  return await BluRayNative.scanFolder({ path });
}
