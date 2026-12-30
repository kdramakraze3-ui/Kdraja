// Derived from NuvioMedia/NuvioTVSmart (js/core/player/playerControllerMethods-01, -02, -12, adaptiveRequestHeaders.js)
// Deterministic playback engine candidate ordering, fallback de-duplication, and DASH adaptive proxy header routing.

export type NuvioPlaybackEngineKind =
  | 'hls.js'
  | 'native-hls'
  | 'dash.js'
  | 'native-dash'
  | 'native-file'
  | 'mpegts'
  | 'transmux-hls'
  | 'transmux-continuous'
  | 'wasm';

export function isExpectedPlayInterruption(error: unknown): boolean {
  const err = error as { name?: string; message?: string } | null | undefined;
  const name = String(err?.name || '').trim().toLowerCase();
  const message = String(err?.message || error || '').trim().toLowerCase();
  return (
    name === 'aborterror' ||
    message.includes('the play() request was interrupted') ||
    message.includes('interrupted by a call to pause') ||
    message.includes('interrupted by a new load request')
  );
}

export function isLikelyDirectFileUrl(url?: string | null): boolean {
  const raw = String(url || '').trim();
  if (!raw) return false;
  const probes = [raw];
  try {
    probes.push(decodeURIComponent(raw));
  } catch {
    // Ignore decode errors
  }
  return probes.some(value =>
    /\.(mkv|mp4|m4v|mov|webm|avi|wmv|ts|m2ts|mpg|mpeg|3gp)(?=($|[/?#&]))/i.test(String(value || ''))
  );
}

export function getPlaybackEngineCandidates(opts: {
  url: string;
  isHls: boolean;
  isDash: boolean;
  isMpegts: boolean;
  canUseHlsJs: boolean;
  canPlayNativeHls: boolean;
  canUseDashJs: boolean;
  canPlayNativeDash: boolean;
  serverCanTransmux: boolean;
  usingTransmux: boolean;
  forceContinuousTransmux: boolean;
  forceProgressive: boolean;
  hasWasmBlob?: boolean;
}): NuvioPlaybackEngineKind[] {
  const candidates: NuvioPlaybackEngineKind[] = [];
  const push = (engine: NuvioPlaybackEngineKind) => {
    if (!candidates.includes(engine)) candidates.push(engine);
  };

  if (opts.hasWasmBlob) {
    push('wasm');
    return candidates;
  }

  if (opts.usingTransmux && opts.serverCanTransmux) {
    if (opts.forceContinuousTransmux) {
      push('transmux-continuous');
      push('transmux-hls');
    } else {
      push('transmux-hls');
      push('transmux-continuous');
    }
    push('native-file');
    push('wasm');
    return candidates;
  }

  if (opts.isMpegts && !opts.forceProgressive) {
    push('mpegts');
    push('native-file');
    if (opts.serverCanTransmux) push('transmux-hls');
    push('wasm');
    return candidates;
  }

  if (opts.isDash && !opts.forceProgressive) {
    if (opts.canPlayNativeDash) push('native-dash');
    if (opts.canUseDashJs) push('dash.js');
    if (opts.serverCanTransmux) push('transmux-hls');
    push('wasm');
    return candidates;
  }

  if (opts.isHls && !opts.forceProgressive) {
    if (opts.canUseHlsJs) push('hls.js');
    if (opts.canPlayNativeHls) push('native-hls');
    push('native-file');
    if (opts.serverCanTransmux) push('transmux-hls');
    push('wasm');
    return candidates;
  }

  push('native-file');
  if (opts.serverCanTransmux) {
    push('transmux-hls');
    push('transmux-continuous');
  }
  push('wasm');
  return candidates;
}

export function getAlternativePlaybackEngine(opts: {
  url: string;
  currentEngine: NuvioPlaybackEngineKind | null;
  attemptedEngines: Set<NuvioPlaybackEngineKind>;
  candidates: NuvioPlaybackEngineKind[];
}): NuvioPlaybackEngineKind | null {
  if (!String(opts.url || '').trim()) return null;
  return (
    opts.candidates.find(
      candidate => candidate !== opts.currentEngine && !opts.attemptedEngines.has(candidate)
    ) || null
  );
}

// Derived from NuvioTVSmart/js/core/player/adaptiveRequestHeaders.js
// Keeps DASH absolute CDN BaseURL / SegmentTemplate requests routed through Pineapple proxy when required.
export function routeAdaptiveProxyRequest(requestUrl: string, playbackUrl: string): string {
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:3000';
    const proxy = new URL(playbackUrl, base);
    const target = new URL(requestUrl, proxy);
    if (!/^https?:$/.test(target.protocol)) return requestUrl;

    if (proxy.pathname === '/api/proxy/stream' || proxy.pathname === '/api/proxy/hls') {
      if (target.origin === proxy.origin && target.pathname.startsWith('/api/proxy/')) {
        return target.href;
      }
      const nextProxy = new URL(proxy.pathname, proxy.origin);
      nextProxy.searchParams.set('url', target.href);
      const headersParam = proxy.searchParams.get('headers');
      if (headersParam) nextProxy.searchParams.set('headers', headersParam);
      return nextProxy.href;
    }

    if (proxy.pathname.startsWith('/proxy/')) {
      if (target.origin === proxy.origin && target.pathname.startsWith('/proxy/')) {
        return target.href;
      }
      const options = new URLSearchParams(proxy.pathname.slice(7).split('/')[0]);
      if (!options.get('d')) return requestUrl;
      options.set('d', target.origin);
      proxy.pathname = `/proxy/${options.toString()}${target.pathname}`;
      proxy.search = target.search;
      proxy.hash = '';
      return proxy.href;
    }

    return requestUrl;
  } catch {
    return requestUrl;
  }
}

export function describeNuvioEngineLabel(engine: NuvioPlaybackEngineKind | string): string {
  switch (engine) {
    case 'hls.js':
      return 'hls.js (Nuvio Engine)';
    case 'native-hls':
      return 'Native HLS (Nuvio Engine)';
    case 'dash.js':
      return 'dash.js (Nuvio Engine)';
    case 'native-dash':
      return 'Native DASH (Nuvio Engine)';
    case 'mpegts':
      return 'mpegts.js (Nuvio Engine)';
    case 'transmux-hls':
      return 'Pineapple FFmpeg Transmux (Nuvio VOD HLS)';
    case 'transmux-continuous':
      return 'Pineapple FFmpeg Transmux (Continuous Pipe)';
    case 'wasm':
      return 'VLC Codec Hub (WASM FFmpeg)';
    case 'native-file':
    default:
      return 'HTML5 Video (Nuvio Engine)';
  }
}
