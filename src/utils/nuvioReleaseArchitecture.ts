export type NuvioUpdateChannel = 'stable' | 'beta';

export interface NuvioUpdateChannelMeta {
  id: NuvioUpdateChannel;
  label: string;
  badge: string;
  cadence: string;
  description: string;
  releaseTagPrefix: string;
}

export const NUVIO_UPDATE_CHANNELS: Record<NuvioUpdateChannel, NuvioUpdateChannelMeta> = {
  stable: {
    id: 'stable',
    label: 'Stable',
    badge: 'Recommended',
    cadence: 'Milestone releases',
    description: 'Thoroughly tested builds aligned with upstream NuvioMobile 1.1.0 and NuvioTV 1.2.0.',
    releaseTagPrefix: 'v'
  },
  beta: {
    id: 'beta',
    label: 'Beta',
    badge: 'Pre-release',
    cadence: 'Frequent previews',
    description: 'Early preview builds with upcoming fixes and features; may include breaking changes.',
    releaseTagPrefix: 'v-beta-'
  }
};

export const NUVIO_UPDATE_CHANNEL_LIST: NuvioUpdateChannelMeta[] = [
  NUVIO_UPDATE_CHANNELS.stable,
  NUVIO_UPDATE_CHANNELS.beta
];

const UPDATE_CHANNEL_STORAGE_KEY = 'pineapple_nuvio_update_channel_v1';

export function isValidUpdateChannel(value: unknown): value is NuvioUpdateChannel {
  return value === 'stable' || value === 'beta';
}

export function loadNuvioUpdateChannel(storage?: Pick<Storage, 'getItem'> | null): NuvioUpdateChannel {
  const target = storage !== undefined ? storage : typeof window !== 'undefined' ? window.localStorage : null;
  if (!target) return 'stable';
  try {
    const raw = target.getItem(UPDATE_CHANNEL_STORAGE_KEY);
    return isValidUpdateChannel(raw) ? raw : 'stable';
  } catch {
    return 'stable';
  }
}

export function saveNuvioUpdateChannel(
  channel: NuvioUpdateChannel,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const target = storage !== undefined ? storage : typeof window !== 'undefined' ? window.localStorage : null;
  if (!target) return;
  try {
    target.setItem(UPDATE_CHANNEL_STORAGE_KEY, isValidUpdateChannel(channel) ? channel : 'stable');
  } catch {
    // Ignore storage quota or private browsing failures
  }
}

export type NuvioAbiId = 'arm64-v8a' | 'armeabi-v7a' | 'x86_64' | 'x86' | 'universal';

export interface NuvioAbiSpec {
  id: NuvioAbiId;
  label: string;
  bitness: '64-bit' | '32-bit' | 'Multi-ABI';
  devices: string;
  recommended: boolean;
  gradleFilter: string | null;
}

export const NUVIO_APK_ABIS: ReadonlyArray<NuvioAbiSpec> = [
  {
    id: 'arm64-v8a',
    label: 'arm64-v8a',
    bitness: '64-bit',
    devices: 'Modern Android phones, tablets, Nvidia Shield & 64-bit Android TV',
    recommended: true,
    gradleFilter: 'arm64-v8a'
  },
  {
    id: 'armeabi-v7a',
    label: 'armeabi-v7a',
    bitness: '32-bit',
    devices: 'Older 32-bit ARM phones, Fire TV sticks & budget TV boxes',
    recommended: false,
    gradleFilter: 'armeabi-v7a'
  },
  {
    id: 'x86_64',
    label: 'x86_64',
    bitness: '64-bit',
    devices: '64-bit Android emulators, Chromebooks & Intel/AMD hardware',
    recommended: false,
    gradleFilter: 'x86_64'
  },
  {
    id: 'x86',
    label: 'x86',
    bitness: '32-bit',
    devices: 'Legacy 32-bit Intel Android emulators & devices',
    recommended: false,
    gradleFilter: 'x86'
  },
  {
    id: 'universal',
    label: 'universal',
    bitness: 'Multi-ABI',
    devices: 'All architectures bundled in one APK (largest download size)',
    recommended: false,
    gradleFilter: null
  }
];

export function detectRecommendedAbi(
  userAgent: string = '',
  platform: string = ''
): NuvioAbiId {
  const ua = String(userAgent || '').toLowerCase();
  const plat = String(platform || '').toLowerCase();
  const combined = `${ua} ${plat}`;

  if (/(arm64|aarch64|armv8)/.test(combined)) {
    return 'arm64-v8a';
  }
  if (/(armeabi|armv7|armhf)/.test(combined)) {
    return 'armeabi-v7a';
  }
  if (/\b(x86_64|x64|amd64|wow64|win64)\b/.test(combined)) {
    return 'x86_64';
  }
  if (/\b(i686|i386|x86)\b/.test(combined)) {
    return 'x86';
  }
  if (ua.includes('android')) {
    return 'arm64-v8a';
  }
  return 'universal';
}

export function resolveApkArtifactName(opts: {
  versionName: string;
  abi: NuvioAbiId;
  channel: NuvioUpdateChannel;
  buildType: 'debug' | 'release';
}): string {
  const cleanVersion = String(opts.versionName || '1.0.0')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '');
  const channelSuffix = opts.channel === 'beta' ? '-beta' : '';
  const buildSuffix = opts.buildType === 'debug' ? '-debug' : '';
  return `pineapple-nuvio-${cleanVersion}${channelSuffix}-${opts.abi}${buildSuffix}.apk`;
}

/**
 * Parses an HTTP Retry-After header (delta-seconds or HTTP-date per RFC 9110)
 * into a safe millisecond delay, clamped between minMs and maxMs.
 * Returns null if the header is missing, invalid, or already elapsed.
 */
export function parseRetryAfterHeader(
  headerValue: string | null | undefined,
  nowMs: number = Date.now(),
  bounds: { minMs?: number; maxMs?: number } = {}
): number | null {
  if (!headerValue || typeof headerValue !== 'string') return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  const minMs = bounds.minMs ?? 1000;
  const maxMs = bounds.maxMs ?? 120_000;

  let delayMs: number | null = null;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (Number.isFinite(seconds) && seconds >= 0) {
      delayMs = Math.round(seconds * 1000);
    }
  } else {
    const parsedDate = Date.parse(trimmed);
    if (Number.isFinite(parsedDate)) {
      delayMs = parsedDate - nowMs;
    }
  }

  if (delayMs === null || delayMs <= 0) return null;
  return Math.max(minMs, Math.min(maxMs, delayMs));
}

/**
 * Defensively normalizes Stremio/Nuvio manifest behaviorHints, mirroring NuvioMobile 1.1.0
 * fix that accepts add-on manifests with `behaviorHints: null`.
 */
export function sanitizeManifestBehaviorHints(raw: unknown): Record<string, any> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  return { ...(raw as Record<string, any>) };
}

export interface MergeableAddon {
  id: string;
  enabled: boolean;
  manifestUrl?: string;
  manifest?: Record<string, any>;
  isBuiltIn?: boolean;
  updatedAt?: string;
}

/**
 * Merges local add-on edits (order, enabled state) with the latest server/repository list,
 * mirroring NuvioMobile 1.1.0 (`fix(addons): merge local edits with latest server list`
 * and pruning providers removed from a manifest on refresh).
 */
export function mergeAddonListPreservingLocalEdits<T extends MergeableAddon>(
  localAddons: T[],
  remoteAddons: T[],
  opts: { pruneRemovedRemote?: boolean } = {}
): T[] {
  const remoteById = new Map<string, T>();
  for (const remote of remoteAddons) {
    if (remote?.id) remoteById.set(remote.id, remote);
  }

  const merged: T[] = [];
  const seen = new Set<string>();

  for (const local of localAddons) {
    if (!local?.id || seen.has(local.id)) continue;
    const remote = remoteById.get(local.id);
    if (remote) {
      merged.push({
        ...remote,
        enabled: local.enabled,
        manifest: remote.manifest
          ? {
              ...remote.manifest,
              behaviorHints: sanitizeManifestBehaviorHints(remote.manifest.behaviorHints)
            }
          : local.manifest
      });
      seen.add(local.id);
    } else if (!opts.pruneRemovedRemote || local.isBuiltIn) {
      merged.push(local);
      seen.add(local.id);
    }
  }

  for (const remote of remoteAddons) {
    if (!remote?.id || seen.has(remote.id)) continue;
    merged.push({
      ...remote,
      manifest: remote.manifest
        ? {
            ...remote.manifest,
            behaviorHints: sanitizeManifestBehaviorHints(remote.manifest.behaviorHints)
          }
        : remote.manifest
    });
    seen.add(remote.id);
  }

  return merged;
}

export interface NuvioMirroredReleaseNote {
  source: string;
  version: string;
  highlights: string[];
}

export const NUVIO_MIRRORED_RELEASES: ReadonlyArray<NuvioMirroredReleaseNote> = [
  {
    source: 'NuvioMobile',
    version: '1.1.0',
    highlights: [
      'Update channel selector (Stable / Beta) & multi-ABI APK architecture',
      'Subtitle font size up to 60, outline width & custom ASS/SSA style preference',
      'Manual subtitle sync modal & long-press subtitle toggle',
      'Drag-to-reorder add-ons & safe null behaviorHints manifest parsing',
      'Honor Retry-After headers on Trakt & Nuvio API rate limits',
      'Skip-segment failure caching & profile PIN locks'
    ]
  },
  {
    source: 'NuvioTV',
    version: '1.2.0',
    highlights: [
      '5-status Library (Watching, Plan to Watch, On Hold, Completed, Dropped)',
      'Episode Calendar with Agenda & Month views, premiere badges & pause filter',
      'Playback engine resolver (ExoPlayer HDR passthrough / libmpv ASS anime)',
      'Binge auto-play episode limit, watched threshold slider & In Library badges',
      'Portable JSON fork backup export/import excluding secrets & PIN hashes'
    ]
  }
];

export const NUVIO_NATIVE_ONLY_FEATURES: ReadonlyArray<string> = [
  'Offline foreground download service (HTTP byte-range resume & local torrent stream queue)',
  'Native ASS/SSA v4/v4+ subtitle parser with optional bundled libass/libmpv detection',
  'Blu-ray BDMV/BDAV folder scanner & binary MPLS playlist parser',
  'Embedded RFC 3977 NNTP/NNTPS client with yEnc decoding & NZB XML parser'
];
