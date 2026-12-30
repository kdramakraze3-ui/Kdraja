import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createHlsBufferMonitor,
  getAlternativePlaybackEngine,
  getPlaybackEngineCandidates,
  getStreamUrlExpiryTimestampMs,
  isExpectedPlayInterruption,
  isExpiredStreamUrl,
  isLikelyDirectFileUrl,
  isRecoverableHlsFragmentTimeout,
  isTerminalHlsHttpStatus,
  nextNuvioSourceFallbackCandidate,
  routeAdaptiveProxyRequest,
  sourceFallbackKey,
  type NuvioPlaybackEngineKind
} from './index.js';
import type { AddonStreamItem } from '../../types/index.js';

test('hlsNetworkErrorPolicy identifies terminal HTTP statuses, expired signed URLs (including proxied URLs), and recoverable timeouts', () => {
  for (const code of [400, 401, 403, 404, 410, 426]) {
    assert.equal(isTerminalHlsHttpStatus(code), true);
  }
  assert.equal(isTerminalHlsHttpStatus(502), false);
  assert.equal(isTerminalHlsHttpStatus(416), false);

  const pastEpochSec = Math.floor((Date.now() - 120_000) / 1000);
  const futureEpochSec = Math.floor((Date.now() + 3600_000) / 1000);
  const expiredDirect = `https://cdn.example.com/video.m3u8?expires=${pastEpochSec}`;
  const expiredProxied = `/api/proxy/hls?url=${encodeURIComponent(expiredDirect)}`;
  const validDirect = `https://cdn.example.com/video.m3u8?expire=${futureEpochSec}`;

  assert.ok(getStreamUrlExpiryTimestampMs(expiredDirect) > 0);
  assert.equal(isExpiredStreamUrl(expiredDirect), true);
  assert.equal(isExpiredStreamUrl(expiredProxied), true);
  assert.equal(isExpiredStreamUrl(validDirect), false);
  assert.equal(isExpiredStreamUrl('https://cdn.example.com/video.m3u8'), false);

  assert.equal(
    isRecoverableHlsFragmentTimeout({
      fatal: false,
      type: 'networkError',
      details: 'fragLoadTimeout',
      responseCode: 0,
      mediaErrorCode: 0
    }),
    true
  );
  assert.equal(
    isRecoverableHlsFragmentTimeout({
      fatal: true,
      type: 'networkError',
      details: 'fragLoadTimeout',
      responseCode: 404,
      mediaErrorCode: 0
    }),
    false
  );
});

test('engineCandidates orders engines deterministically, deduplicates alternative fallback, and routes DASH proxy URLs', () => {
  assert.equal(isExpectedPlayInterruption({ name: 'AbortError', message: 'aborted' }), true);
  assert.equal(
    isExpectedPlayInterruption(new Error('The play() request was interrupted by a call to pause()')),
    true
  );
  assert.equal(isExpectedPlayInterruption(new Error('Network error')), false);

  assert.equal(isLikelyDirectFileUrl('https://cdn.example.com/movie.mkv?token=123'), true);
  assert.equal(
    isLikelyDirectFileUrl('/api/proxy/stream?url=https%3A%2F%2Fcdn.example.com%2Fmovie.mp4'),
    true
  );
  assert.equal(isLikelyDirectFileUrl('https://cdn.example.com/hls/master.m3u8'), false);

  const hlsCandidates = getPlaybackEngineCandidates({
    url: 'https://cdn.example.com/master.m3u8',
    isHls: true,
    isDash: false,
    isMpegts: false,
    canUseHlsJs: true,
    canPlayNativeHls: true,
    canUseDashJs: true,
    canPlayNativeDash: false,
    serverCanTransmux: true,
    usingTransmux: false,
    forceContinuousTransmux: false,
    forceProgressive: false
  });
  assert.deepEqual(hlsCandidates, ['hls.js', 'native-hls', 'native-file', 'transmux-hls', 'wasm']);

  const attempted = new Set<NuvioPlaybackEngineKind>(['hls.js']);
  const next1 = getAlternativePlaybackEngine({
    url: 'https://cdn.example.com/master.m3u8',
    currentEngine: 'hls.js',
    attemptedEngines: attempted,
    candidates: hlsCandidates
  });
  assert.equal(next1, 'native-hls');
  attempted.add('native-hls');
  attempted.add('native-file');
  attempted.add('transmux-hls');
  attempted.add('wasm');
  assert.equal(
    getAlternativePlaybackEngine({
      url: 'https://cdn.example.com/master.m3u8',
      currentEngine: 'hls.js',
      attemptedEngines: attempted,
      candidates: hlsCandidates
    }),
    null
  );

  // Adaptive DASH proxy route preserves /api/proxy/stream wrapper across CDN BaseURLs
  const routed = routeAdaptiveProxyRequest(
    'https://segment-cdn.example.org/chunk-12.m4s',
    'http://127.0.0.1:3000/api/proxy/stream?url=https%3A%2F%2Forigin.example.org%2Fmanifest.mpd&headers=%7B%22Referer%22%3A%22https%3A%2F%2Forigin.example.org%22%7D'
  );
  assert.ok(routed.startsWith('http://127.0.0.1:3000/api/proxy/stream?'));
  assert.ok(routed.includes(encodeURIComponent('https://segment-cdn.example.org/chunk-12.m4s')));
  assert.ok(routed.includes('headers='));
});

test('createHlsBufferMonitor detects audio-only/video-starved HLS streams after 3 main fragments without video frames', () => {
  const monitor = createHlsBufferMonitor(3);
  monitor.onBufferCodecs({ video: { codec: 'hev1.1.6.L120.90' } });
  assert.equal(monitor.onFragBuffered({ frag: { type: 'main' } }).videoNotBuffered, false);
  assert.equal(monitor.onFragBuffered({ frag: { type: 'main' } }).videoNotBuffered, false);
  assert.equal(monitor.onFragBuffered({ frag: { type: 'audio' } }).videoNotBuffered, false);
  assert.equal(monitor.onFragBuffered({ frag: { type: 'main' } }).videoNotBuffered, true);

  const healthy = createHlsBufferMonitor(3);
  healthy.onBufferCodecs({ video: { codec: 'avc1.640028' } });
  healthy.onBufferAppended({ timeRanges: { video: { length: 1 } } });
  assert.equal(healthy.onFragBuffered({ frag: { type: 'main' } }).videoNotBuffered, false);
  assert.equal(healthy.onFragBuffered({ frag: { type: 'main' } }).videoNotBuffered, false);
  assert.equal(healthy.onFragBuffered({ frag: { type: 'main' } }).videoNotBuffered, false);
});

test('sourceFallback deduplicates failed torrents & URLs and selects the highest ranked healthy fallback stream', () => {
  const s1: AddonStreamItem = {
    id: 's1',
    name: 'Torrentio 1080p',
    title: 'Movie.2024.1080p.WEB-DL.mkv',
    url: 'magnet:?xt=urn:btih:AABBCCDD',
    infoHash: 'AABBCCDD',
    fileIdx: 0,
    addonName: 'Torrentio',
    format: 'magnet',
    isBrowserPlayable: true,
    resolution: '1080p'
  };
  const s1DuplicateCopy: AddonStreamItem = {
    id: 's1-copy',
    name: 'Torrentio 1080p copy',
    title: 'Movie.2024.2160p.WEB-DL.mkv',
    url: 'https://debrid.example/aabbccdd',
    infoHash: 'aabbccdd',
    fileIdx: 1,
    addonName: 'Torrentio',
    format: 'video',
    isBrowserPlayable: true,
    resolution: '4k'
  };
  const s2Blocked: AddonStreamItem = {
    id: 's2',
    name: 'Blocked Mirror',
    title: 'Movie.2024.2160p.Blocked.mp4',
    url: 'https://bad.example/file.mp4',
    addonName: 'Mirror',
    format: 'video',
    isBrowserPlayable: true,
    playbackStatus: 'hotlink_blocked',
    resolution: '4k'
  };
  const s3Healthy: AddonStreamItem = {
    id: 's3',
    name: 'PenguPlay FHD',
    title: 'Movie.2024.1080p.HLS',
    url: 'https://cdn.example/master.m3u8',
    addonName: 'PenguPlay',
    format: 'video',
    isHls: true,
    isBrowserPlayable: true,
    resolution: '1080p'
  };

  const tried = new Set<string>([sourceFallbackKey(s1)]);
  const next = nextNuvioSourceFallbackCandidate({
    streams: [s1, s1DuplicateCopy, s2Blocked, s3Healthy],
    triedKeys: tried,
    failedAddonName: s1.addonName,
    failedInfoHash: s1.infoHash
  });
  assert.equal(next?.id, 's3');
});
