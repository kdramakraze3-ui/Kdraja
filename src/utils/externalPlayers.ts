/**
 * Pineapple Plus - External Multimedia Player & Android Intent Dispatcher
 *
 * Provides verified launch configurations and deep-link intents for:
 * 1. Kodi Media Center (`org.xbmc.kodi`)
 * 2. VLC for Android (`org.videolan.vlc`)
 * 3. MPV for Android (`is.xyz.mpv`)
 * 4. JustPlayer (`com.brouken.player`)
 * 5. MX Player (`com.mxtech.videoplayer.ad`)
 * 6. Nuvio Companion (`com.nuvio.app`)
 *
 * Essential for playing non-browser decodable formats:
 * - MKV container files with complex SSA/ASS subtitles
 * - DTS / DTS-HD Master Audio and Dolby TrueHD bitstreams
 * - 10-bit HEVC (H.265 Main 10) on devices without web browser hardware pipeline exposure
 */

export interface ExternalPlayerTarget {
  id: 'kodi' | 'vlc' | 'infuse' | 'outplayer' | 'lenna' | 'mpv' | 'justplayer' | 'mxplayer' | 'nuvio';
  name: string;
  packageName: string;
  schemePrefix?: string;
  badge: string;
  description: string;
  recommendedFor: string;
  launchIntentUri: string;
  customSchemeUri?: string;
}

export function isAndroidClient(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent || '');
}

export function isIosClient(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/i.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function triggerProtocolUri(uri: string): void {
  if (typeof document === 'undefined') return;
  try {
    const a = document.createElement('a');
    a.href = uri;
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      try {
        if (a.parentNode) document.body.removeChild(a);
      } catch {}
    }, 300);
  } catch {
    try {
      window.location.href = uri;
    } catch {}
  }
}

/**
 * Strips any app-local proxy/transmux wrappers (/api/proxy/transmux, /api/proxy/transmux-hls,
 * /api/proxy/stream, /api/proxy/hls, /api/proxy/pixeldrain, /api/proxy/subtitle) so external
 * players (VLC, Kodi, MPV, etc.) and clipboard copy ALWAYS receive the direct raw upstream URL
 * rather than the server-resolved/proxied link.
 */
export function unwrapExternalStreamUrl(rawUrl: string): string {
  let current = (rawUrl || '').trim();
  if (!current) return '';

  for (let depth = 0; depth < 6; depth++) {
    // Convert /api/proxy/pixeldrain/<id> back to direct Pixeldrain file URL
    const pdMatch = current.match(/(?:^https?:\/\/[^/]+)?\/api\/proxy\/pixeldrain\/([a-zA-Z0-9_-]+)/i);
    if (pdMatch?.[1]) {
      current = `https://pixeldrain.com/api/file/${pdMatch[1]}`;
      continue;
    }

    // Unwrap /api/proxy/(transmux|transmux-hls/...|stream|hls|media|video|subtitle)?url=...
    const isAppProxy = /(?:^https?:\/\/[^/]+)?\/api\/proxy\/(?:transmux-hls\/[^?]+|transmux|stream|hls|media|video|subtitle)\b/i.test(
      current
    );
    if (isAppProxy) {
      try {
        const parsed = new URL(current, 'https://placeholder.local');
        const inner = parsed.searchParams.get('url');
        if (inner && inner.trim() && inner.trim() !== current) {
          current = inner.trim();
          continue;
        }
      } catch {}
      // Do not hand off an unresolvable internal proxy endpoint
      return '';
    }
    break;
  }

  // Normalize any Pixeldrain page/download mirror URL (pixeldrain.dev/?download, /u/<id>, /d/<id>)
  // to the canonical direct API stream URL used by native players (VLC/mpv/ExoPlayer).
  const directPdMatch = current.match(
    /^https?:\/\/(?:www\.)?pixeldrain\.(?:com|dev)\/(?:(?:api\/file|u|d)\/)?([a-zA-Z0-9_-]+)(?:\/|\?|$)/i
  );
  if (directPdMatch?.[1] && !['api', 'file', 'u', 'd', 's', 'list'].includes(directPdMatch[1].toLowerCase())) {
    current = `https://pixeldrain.com/api/file/${directPdMatch[1]}`;
  }

  // Only prepend origin for local torrent stream paths that have no remote upstream URL
  if (current.startsWith('/api/torrent/') && typeof window !== 'undefined') {
    return `${window.location.origin}${current}`;
  }
  // Never hand off any other relative /api/... route
  if (current.startsWith('/api/')) {
    return '';
  }
  if (current.startsWith('/') && typeof window !== 'undefined') {
    return `${window.location.origin}${current}`;
  }
  return current;
}

/**
 * One-click native VLC launcher across Android, iOS/iPadOS, and Desktop (macOS/Windows/Linux).
 * Always hands off the direct raw upstream URL (never a server-resolved proxy/transmux URL)
 * and copies it to clipboard as instant backup.
 */
export function openStreamInVlc(
  rawUrl: string,
  title: string = 'Pineapple Stream',
  onCopied?: () => void
): { success: boolean; message: string } {
  const cleanUrl = unwrapExternalStreamUrl(rawUrl);
  if (!cleanUrl) {
    return { success: false, message: 'No direct upstream stream URL available for VLC.' };
  }

  // Always copy clean URL in background so user can paste (Ctrl+N / Cmd+N) if browser blocks custom protocol
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(cleanUrl).then(() => {
        onCopied?.();
      }).catch(() => {});
    } else {
      onCopied?.();
    }
  } catch {
    onCopied?.();
  }

  const safeTitle = encodeURIComponent(title.replace(/[\r\n;]/g, ' ').trim());

  if (isAndroidClient()) {
    const urlScheme = cleanUrl.startsWith('https') ? 'https' : 'http';
    const noProto = cleanUrl.replace(/^https?:\/\//i, '');
    const vlcIntent = `intent://${noProto}#Intent;action=android.intent.action.VIEW;scheme=${urlScheme};type=video/*;package=org.videolan.vlc;S.title=${safeTitle};end`;
    triggerProtocolUri(vlcIntent);
    return {
      success: true,
      message: 'Opening direct link in VLC for Android (URL copied as backup)...'
    };
  }

  if (isIosClient()) {
    const iosVlcUri = `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(cleanUrl)}`;
    triggerProtocolUri(iosVlcUri);
    return {
      success: true,
      message: 'Opening direct link in VLC for iOS (URL copied as backup)...'
    };
  }

  // Desktop (Windows / macOS / Linux): fire vlc:// protocol AND copy URL for Ctrl+N / Cmd+N paste
  const desktopVlcUri = `vlc://${cleanUrl}`;
  triggerProtocolUri(desktopVlcUri);
  return {
    success: true,
    message: 'Launching VLC with direct link (URL also copied — press Ctrl+N / ⌘N if needed).'
  };
}

/**
 * Builds all available external player configurations for a given playable URL.
 */
export function buildExternalPlayerConfigs(
  rawUrl: string,
  title: string = 'Pineapple Media Stream',
  subtitleUrl?: string
): ExternalPlayerTarget[] {
  const cleanUrl = unwrapExternalStreamUrl(rawUrl);
  if (!cleanUrl) return [];

  const cleanSub = subtitleUrl ? unwrapExternalStreamUrl(subtitleUrl) : '';
  const safeTitle = encodeURIComponent(title.replace(/[\r\n;]/g, ' ').trim());
  const safeSub = cleanSub ? `&sub=${encodeURIComponent(cleanSub)}` : '';

  const urlScheme = cleanUrl.startsWith('https') ? 'https' : 'http';

  // 1. Kodi (org.xbmc.kodi)
  // Supports full Android intent with mime-type and title extra
  const kodiIntent = `intent://${cleanUrl.replace(/^https?:\/\//, '')}#Intent;action=android.intent.action.VIEW;scheme=${urlScheme};type=video/*;package=org.xbmc.kodi;S.title=${safeTitle};end`;
  const kodiScheme = `kodi://${cleanUrl}`;

  // 2. VLC (org.videolan.vlc)
  // Supports vlc:// scheme and Android VIEW intent
  const vlcIntent = `intent://${cleanUrl.replace(/^https?:\/\//, '')}#Intent;action=android.intent.action.VIEW;scheme=${urlScheme};type=video/*;package=org.videolan.vlc;S.title=${safeTitle};end`;
  const vlcScheme = isIosClient()
    ? `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(cleanUrl)}`
    : `vlc://${cleanUrl}`;

  // 3. MPV for Android (is.xyz.mpv)
  const mpvIntent = `intent://${cleanUrl.replace(/^https?:\/\//, '')}#Intent;action=android.intent.action.VIEW;scheme=${urlScheme};type=video/*;package=is.xyz.mpv;S.title=${safeTitle};end`;

  // 4. JustPlayer (com.brouken.player - ExoPlayer based lightweight open-source player)
  const justPlayerIntent = `intent://${cleanUrl.replace(/^https?:\/\//, '')}#Intent;action=android.intent.action.VIEW;scheme=${urlScheme};type=video/*;package=com.brouken.player;S.title=${safeTitle};end`;

  // 5. MX Player (com.mxtech.videoplayer.ad)
  const mxPlayerIntent = `intent://${cleanUrl.replace(/^https?:\/\//, '')}#Intent;action=android.intent.action.VIEW;scheme=${urlScheme};type=video/*;package=com.mxtech.videoplayer.ad;S.title=${safeTitle};end`;

  // 6. Nuvio Companion (com.nuvio.app)
  const nuvioIntent = `intent://play?url=${encodeURIComponent(cleanUrl)}&title=${safeTitle}${safeSub}#Intent;scheme=nuvio;package=com.nuvio.app;launchFlags=0x10000000;end`;
  const nuvioScheme = `nuvio://play?url=${encodeURIComponent(cleanUrl)}&title=${safeTitle}`;

  // 7. Infuse (iOS / macOS / Apple TV)
  const infuseScheme = `infuse://x-callback-url/play?url=${encodeURIComponent(cleanUrl)}`;

  // 8. Outplayer (iOS / iPadOS)
  const outplayerScheme = `outplayer://${cleanUrl}`;

  // 9. Lenna (Cross-platform stream player)
  const lennaScheme = `lenna://play?url=${encodeURIComponent(cleanUrl)}&title=${safeTitle}${safeSub}`;

  return [
    {
      id: 'vlc',
      name: 'VLC Media Player',
      packageName: 'org.videolan.vlc',
      badge: 'Universal · 4K HDR',
      description: 'Built-in 4K/HEVC/Dolby/DTS hardware & software codecs with multi-track audio and subtitle sync.',
      recommendedFor: '4K / 2160p Remux, HDR & multi-audio MKV',
      launchIntentUri: vlcIntent,
      customSchemeUri: vlcScheme
    },
    {
      id: 'infuse',
      name: 'Infuse',
      packageName: 'com.firecore.infuse',
      badge: 'iOS · macOS',
      description: 'Premium Apple ecosystem player with Dolby Vision, spatial audio, and smooth playback.',
      recommendedFor: 'iPhone, iPad & Mac HDR playback',
      launchIntentUri: infuseScheme,
      customSchemeUri: infuseScheme
    },
    {
      id: 'outplayer',
      name: 'Outplayer',
      packageName: 'com.outplayer.app',
      badge: 'iOS · MPV',
      description: 'Lightweight native iOS video player supporting MKV, external subtitles, and gestures.',
      recommendedFor: 'Fast iOS direct streaming',
      launchIntentUri: outplayerScheme,
      customSchemeUri: outplayerScheme
    },
    {
      id: 'lenna',
      name: 'Lenna Player',
      packageName: 'com.lenna.player',
      badge: 'Multi-Platform',
      description: 'Stream X companion handoff supporting direct URLs and subtitle tracks.',
      recommendedFor: 'External Nuvio Stream X handoff',
      launchIntentUri: lennaScheme,
      customSchemeUri: lennaScheme
    },
    {
      id: 'kodi',
      name: 'Kodi Media Center',
      packageName: 'org.xbmc.kodi',
      badge: 'All Codecs & Passthrough',
      description: 'Plays all audio/video formats including TrueHD, DTS-HD MA, ASS styling, and hardware decoders.',
      recommendedFor: 'TrueHD / DTS surround & complex MKV',
      launchIntentUri: kodiIntent,
      customSchemeUri: kodiScheme
    },
    {
      id: 'mpv',
      name: 'MPV Player',
      packageName: 'is.xyz.mpv',
      badge: 'libmpv Engine',
      description: 'High performance video renderer with advanced color management, tone mapping, and shaders.',
      recommendedFor: 'Anime fansubs & 10-bit color',
      launchIntentUri: mpvIntent
    },
    {
      id: 'justplayer',
      name: 'Just (Player)',
      packageName: 'com.brouken.player',
      badge: 'Media3 / ExoPlayer',
      description: 'Clean open-source ExoPlayer with FFmpeg audio extension for AC3, DTS, and Opus.',
      recommendedFor: 'ExoPlayer hardware acceleration',
      launchIntentUri: justPlayerIntent
    },
    {
      id: 'nuvio',
      name: 'Nuvio Mobile',
      packageName: 'com.nuvio.app',
      badge: 'Companion App',
      description: 'Official Nuvio streaming companion with mobile caching and history sync.',
      recommendedFor: 'Nuvio ecosystem handoff',
      launchIntentUri: nuvioIntent,
      customSchemeUri: nuvioScheme
    }
  ];
}

/**
 * Dispatches an external player launch intent or custom scheme.
 */
export function launchExternalPlayer(
  target: ExternalPlayerTarget,
  fallbackCopyCallback?: () => void
): { success: boolean; message: string } {
  const isAndroid = isAndroidClient();
  const isIos = isIosClient();

  if (isAndroid) {
    const uri = target.launchIntentUri || target.customSchemeUri;
    if (uri) triggerProtocolUri(uri);
    fallbackCopyCallback?.();
    return {
      success: true,
      message: `Dispatching stream to ${target.name}...`
    };
  }

  if (isIos && target.customSchemeUri) {
    triggerProtocolUri(target.customSchemeUri);
    fallbackCopyCallback?.();
    return {
      success: true,
      message: `Opening ${target.name}...`
    };
  }

  if (target.customSchemeUri) {
    triggerProtocolUri(target.customSchemeUri);
  }
  fallbackCopyCallback?.();
  return {
    success: true,
    message: `Launching ${target.name} (URL also copied to clipboard).`
  };
}
