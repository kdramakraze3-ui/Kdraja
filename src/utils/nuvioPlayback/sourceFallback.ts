// Derived from NuvioMedia/NuvioTVSmart (js/core/player/sourceFallback.js & streamRedirect.js)
// Source deduplication keys, startup timeout constants, and bounded automatic next-source fallback.

import { AddonStreamItem } from '../../types/index.js';
import { pickBestPlayableStream } from '../streamSourceSelection.js';

export const SOURCE_FALLBACK_MAX_SOURCES = 3;
export const SOURCE_STARTUP_TIMEOUT_MS = 45_000;

function streamInfoHash(stream?: Partial<AddonStreamItem> | null): string {
  return String(stream?.infoHash || '').trim().toLowerCase();
}

function streamFileIdx(stream?: Partial<AddonStreamItem> | null): number {
  const val = stream?.fileIdx;
  if (val != null && Number.isInteger(Number(val))) {
    return Number(val);
  }
  return -1;
}

export function canonicalStreamUrl(value?: string | null): string | null {
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:3000';
    const url = new URL(String(value || '').trim(), base);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

export function sourceFallbackKey(stream?: Partial<AddonStreamItem> | null): string {
  if (!stream) return '';
  const addonName = String(stream.addonName || '');
  const hash = streamInfoHash(stream);
  if (hash) {
    return `torrent:${addonName}:${hash}:${streamFileIdx(stream)}`;
  }
  const url = String(stream.directUrl || stream.url || stream.embedUrl || '').trim();
  if (url) {
    return `url:${url}`;
  }
  return `meta:${addonName}:${String(stream.name || '')}:${String(stream.title || '')}`;
}

export function nextNuvioSourceFallbackCandidate(opts: {
  streams: AddonStreamItem[];
  triedKeys: Set<string>;
  failedAddonName?: string;
  failedInfoHash?: string;
}): AddonStreamItem | null {
  const failedHash = String(opts.failedInfoHash || '').trim().toLowerCase();
  const untried = (Array.isArray(opts.streams) ? opts.streams : []).filter(stream => {
    if (!stream || !stream.isBrowserPlayable) return false;
    if (stream.id === 'provider-nuvio-companion' || stream.url?.startsWith('nuvio://')) return false;
    if (stream.playbackStatus === 'hotlink_blocked' || stream.playbackStatus === 'unsupported' || stream.playbackStatus === 'external_only') {
      return false;
    }
    if (opts.triedKeys.has(sourceFallbackKey(stream))) return false;
    if (failedHash && stream.addonName === opts.failedAddonName && streamInfoHash(stream) === failedHash) {
      return false;
    }
    return true;
  });

  if (untried.length === 0) return null;
  return pickBestPlayableStream(untried, untried);
}
