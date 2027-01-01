import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PlaybackEngineManager,
  createHlsBufferMonitor,
  detectAnimeContent,
  detectHdrContent,
  getAlternativePlaybackEngine,
  getPlaybackEngineCandidates,
  getStreamUrlExpiryTimestampMs,
  isCodecPlaybackError,
  isExpectedPlayInterruption,
  isExpiredStreamUrl,
  isLikelyDirectFileUrl,
  isRecoverableHlsFragmentTimeout,
  isSwFallbackOk,
  isTerminalHlsHttpStatus,
  nextNuvioSourceFallbackCandidate,
  resolvePlaybackEngine,
  routeAdaptiveProxyRequest,
  sourceFallbackKey,
  type NuvioPlaybackEngineKind
} from './index.js';
import { normalizeStreamVideoMimeType } from '../../services/codecCapabilities.js';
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

test('resolvePlaybackEngine applies HDR, Anime, container, and HW/SW decoder rules accurately', () => {
  assert.equal(isSwFallbackOk('video/hevc'), true);
  assert.equal(isSwFallbackOk('video/av01'), true);
  assert.equal(isSwFallbackOk('video/x-vnd.on2.vp9'), true);
  assert.equal(isSwFallbackOk('video/mp4v-es'), false);

  // Rule 1: HDR always routes to EXOPLAYER even on anime
  const hdrDecision = resolvePlaybackEngine({
    mimeType: 'video/hevc',
    isHdr: true,
    isAnime: true,
    hasHardwareDecoder: () => false
  });
  assert.equal(hdrDecision.engine, 'EXOPLAYER');
  assert.equal(hdrDecision.rule, 'hdr_passthrough');

  // Rule 2: Non-HDR Anime routes to LIBMPV for full ASS/SSA via libass
  const animeDecision = resolvePlaybackEngine({
    mimeType: 'video/avc',
    isHdr: false,
    isAnime: true,
    hasHardwareDecoder: () => true
  });
  assert.equal(animeDecision.engine, 'LIBMPV');
  assert.equal(animeDecision.rule, 'anime_libass');

  // Rule 3: Legacy AVI/WMV/Theora containers route to LIBMPV
  for (const mime of ['video/x-avi', 'video/x-ms-wmv', 'video/x-theora']) {
    const legacyDecision = resolvePlaybackEngine({
      mimeType: mime,
      isHdr: false,
      isAnime: false,
      hasHardwareDecoder: () => true
    });
    assert.equal(legacyDecision.engine, 'LIBMPV');
    assert.equal(legacyDecision.rule, 'libmpv_only_container');
  }

  // Rule 4: Missing HW decoder and no SW extension routes to LIBMPV
  const noHwNoSw = resolvePlaybackEngine({
    mimeType: 'video/mp4v-es',
    isHdr: false,
    isAnime: false,
    hasHardwareDecoder: () => false
  });
  assert.equal(noHwNoSw.engine, 'LIBMPV');
  assert.equal(noHwNoSw.rule, 'no_hw_or_sw_extension');

  // Blacklisted HW decoder in capabilities removes HW flag, allowing HEVC SW extension fallback on EXOPLAYER
  const blacklistedHevc = resolvePlaybackEngine({
    mimeType: 'video/hevc',
    isHdr: false,
    isAnime: false,
    capabilities: {
      initialized: true,
      platform: 'android-native',
      hardwareMimeTypes: ['video/hevc'],
      softwareMimeTypes: [],
      blacklistedCodecs: ['omx.qcom.video.decoder.hevc'],
      hasH264Hardware: true,
      hasHevcHardware: false,
      hasVp9Hardware: false,
      hasAv1Hardware: false,
      hasDolbyVisionHardware: false,
      hasAc3Decoder: true,
      hasEac3Decoder: true,
      decodersByMime: {
        'video/hevc': [
          {
            name: 'omx.qcom.video.decoder.hevc',
            hardwareAccelerated: true,
            softwareOnly: false,
            blacklisted: true
          }
        ]
      }
    }
  });
  assert.equal(blacklistedHevc.hasHardwareDecoder, false);
  assert.equal(blacklistedHevc.swFallbackOk, true);
  assert.equal(blacklistedHevc.engine, 'EXOPLAYER');
  assert.equal(blacklistedHevc.rule, 'default_exoplayer');
});

test('PlaybackEngineManager performs at most one codec failover per source, respects manualOverride, and escalates on repeat codec failure', () => {
  const manager = new PlaybackEngineManager();

  const initial = manager.onNewSource({
    sourceKey: 'src-1',
    mimeType: 'video/avc',
    isHdr: false,
    isAnime: false,
    hasHardwareDecoder: () => true
  });
  assert.equal(initial.engine, 'EXOPLAYER');

  // Non-codec errors must not switch engines
  const networkErr = manager.onPlaybackError(false);
  assert.equal(networkErr.action, 'none');
  if (networkErr.action === 'none') {
    assert.equal(networkErr.reason, 'not_codec_error');
  }

  // First codec error switches EXOPLAYER -> LIBMPV once
  const firstFailover = manager.onPlaybackError(true);
  assert.equal(firstFailover.action, 'switch_engine');
  if (firstFailover.action === 'switch_engine') {
    assert.equal(firstFailover.previousEngine, 'EXOPLAYER');
    assert.equal(firstFailover.nextEngine, 'LIBMPV');
    assert.equal(firstFailover.state.failoverUsed, true);
  }

  // Second codec error on the same source escalates cleanly instead of looping
  const secondFailover = manager.onPlaybackError(true);
  assert.equal(secondFailover.action, 'try_next_source');

  // Switching to a new source resets failoverUsed
  const secondSource = manager.onNewSource({
    sourceKey: 'src-2',
    mimeType: 'video/avc',
    isHdr: false,
    isAnime: true,
    hasHardwareDecoder: () => true
  });
  assert.equal(secondSource.engine, 'LIBMPV');
  assert.equal(manager.getState().failoverUsed, false);

  // Manual override prevents automatic switch on codec failure
  manager.setManualOverride('EXOPLAYER');
  assert.equal(manager.getState().activeEngine, 'EXOPLAYER');
  const blockedByManual = manager.onPlaybackError(true);
  assert.equal(blockedByManual.action, 'none');
  if (blockedByManual.action === 'none') {
    assert.equal(blockedByManual.reason, 'manual_override');
  }

  // Clearing manual override restores resolved engine
  manager.setManualOverride(null);
  assert.equal(manager.getState().activeEngine, 'LIBMPV');
});

test('isCodecPlaybackError, normalizeStreamVideoMimeType, detectHdrContent, and detectAnimeContent classify streams accurately', () => {
  assert.equal(isCodecPlaybackError('OMX.qcom.video.decoder.hevc failed: MediaCodec error'), true);
  assert.equal(isCodecPlaybackError('ERROR_UNSUPPORTED_CODEC'), true);
  assert.equal(isCodecPlaybackError('Upstream HTTP 404 Not Found'), false);
  assert.equal(isCodecPlaybackError('This signed stream URL has expired.'), false);

  assert.equal(
    normalizeStreamVideoMimeType({ title: 'Movie.2025.2160p.WEB-DL.x265.HEVC.mkv' }),
    'video/hevc'
  );
  assert.equal(
    normalizeStreamVideoMimeType({ url: 'https://cdn.example.com/archive/clip.avi' }),
    'video/x-avi'
  );
  assert.equal(
    normalizeStreamVideoMimeType({ title: 'Clip.AV1.1080p.mp4' }),
    'video/av01'
  );

  assert.equal(
    detectHdrContent({ stream: { title: 'Dune.2024.2160p.HDR10Plus.DV.mkv' } }),
    true
  );
  assert.equal(
    detectHdrContent({ stream: { title: 'Movie.2024.1080p.WEB-DL.x264.mp4' } }),
    false
  );

  assert.equal(
    detectAnimeContent({
      mediaDetails: { genres: ['Animation', 'Action'], originalLanguage: 'ja', originCountry: ['JP'] }
    }),
    true
  );
  assert.equal(
    detectAnimeContent({
      subtitles: [{ url: 'https://subs.example/ep01.ass', label: 'English', lang: 'en' }]
    }),
    true
  );
  assert.equal(
    detectAnimeContent({
      mediaDetails: { genres: ['Drama'], originalLanguage: 'en', originCountry: ['US'] },
      subtitles: [{ url: 'https://subs.example/ep01.vtt', label: 'English', lang: 'en' }]
    }),
    false
  );
});

test('Exact CodecCache, MyMediaCodecSelector, resolveEngine, and PlaybackManager exports work seamlessly', async () => {
  const { CodecCache, MyMediaCodecSelector } = await import('../../services/codecCapabilities.js');
  const { resolveEngine, PlaybackManager } = await import('./index.js');

  assert.equal(typeof CodecCache.init, 'function');
  assert.equal(typeof CodecCache.hasHardwareDecoder, 'function');
  assert.equal(typeof CodecCache.isFormatSupported, 'function');
  assert.equal(resolveEngine('video/avc', true, false), 'EXOPLAYER');
  assert.equal(resolveEngine('video/avc', false, true), 'LIBMPV');
  assert.equal(resolveEngine('video/x-avi', false, false), 'LIBMPV');

  const pm = new PlaybackManager();
  const dec = pm.onNewSource({
    sourceKey: 'exact-src',
    mimeType: 'video/avc',
    isHdr: false,
    isAnime: false,
    hasHardwareDecoder: () => true
  });
  assert.equal(dec.engine, 'EXOPLAYER');

  await MyMediaCodecSelector.setBlacklistedCodecs(['OMX.qcom.video.decoder.hevc']);
  assert.equal(MyMediaCodecSelector.isCodecBlacklisted('omx.qcom.video.decoder.hevc'), true);
  await MyMediaCodecSelector.setBlacklistedCodecs([]);
});

test('createPlaybackWatchdog tracks advancing frames, stays quiet while paused after frames, and fires on startup stall', async () => {
  const { createPlaybackWatchdog, formatPlaybackDiagnostic } = await import('./index.js');

  const diag = formatPlaybackDiagnostic({
    kind: 'hls',
    isRelay: true,
    engine: 'ExoPlayer (HW/Codec)',
    video: {
      readyState: 4,
      networkState: 2,
      error: null,
      currentTime: 12.34,
      videoWidth: 1920
    }
  });
  assert.equal(
    diag,
    'Format: hls · Path: relay · Engine: ExoPlayer (HW/Codec) · Ready: 4 · Network: 2 · Media error: 0 · Position: 12.3s · Video width: 1920'
  );

  // Case 1: Frames advance then user pauses -> watchdog never fires timeout
  const advancingVideo = {
    currentTime: 0,
    videoWidth: 1920,
    paused: false,
    ended: false
  };
  let fired = false;
  const healthyWatchdog = createPlaybackWatchdog(
    advancingVideo,
    () => {
      fired = true;
    },
    120,
    15
  );
  advancingVideo.currentTime = 0.25;
  await new Promise(r => setTimeout(r, 40));
  advancingVideo.currentTime = 0.5;
  await new Promise(r => setTimeout(r, 30));
  advancingVideo.paused = true;
  await new Promise(r => setTimeout(r, 160));
  healthyWatchdog.stop();
  assert.equal(fired, false);

  // Case 2: Frozen startup (no frames advancing) fires timeout once
  const frozenVideo = {
    currentTime: 0,
    videoWidth: 0,
    paused: false,
    ended: false
  };
  let reasonText = '';
  let hadFramesResult = true;
  const frozenWatchdog = createPlaybackWatchdog(
    frozenVideo,
    (reason, hadFrames) => {
      reasonText = reason;
      hadFramesResult = hadFrames;
    },
    50,
    10
  );
  await new Promise(r => setTimeout(r, 100));
  frozenWatchdog.stop();
  assert.ok(reasonText.includes('startup timeout'));
  assert.equal(hadFramesResult, false);
});

test('createAudioTrackController normalizes ISO codes, penalizes commentary, and respects manual override', async () => {
  const {
    normalizeAudioLangCode,
    findBestAudioTrackIndex,
    createAudioTrackController
  } = await import('./index.js');

  assert.equal(normalizeAudioLangCode('eng'), 'en');
  assert.equal(normalizeAudioLangCode('jpn'), 'ja');
  assert.equal(normalizeAudioLangCode('English'), 'en');

  const tracks = [
    { lang: 'eng', name: 'English Commentary', audioCodec: 'mp4a.40.2' },
    { lang: 'jpn', name: 'Japanese Original', audioCodec: 'mp4a.40.2' },
    { lang: 'en-US', name: 'English Main', audioCodec: 'mp4a.40.2' }
  ];

  // English main beats commentary track despite appearing later
  assert.equal(findBestAudioTrackIndex(tracks, 'en'), 2);
  // Japanese normalizes from 'jpn' -> 'ja'
  assert.equal(findBestAudioTrackIndex(tracks, 'ja'), 1);

  const controller = createAudioTrackController();
  let selected = -1;
  controller.update(tracks, 'en', 0, idx => {
    selected = idx;
  });
  assert.equal(selected, 2);

  // After manual pick, automatic updates must not override user selection
  controller.setManual(true);
  selected = 1;
  controller.update(tracks, 'en', 1, idx => {
    selected = idx;
  });
  assert.equal(selected, 1);
});

test('decideWebViewFailoverTarget routes Android HTML5 decode errors to native ExoPlayer when FFmpeg is off without looping', async () => {
  const { decideWebViewFailoverTarget, PlaybackEngineManager } = await import('./index.js');

  const pm = new PlaybackEngineManager();
  pm.onNewSource({
    sourceKey: 'mkv-stream',
    mimeType: 'video/hevc',
    isHdr: false,
    isAnime: false,
    hasHardwareDecoder: () => true
  });

  // Case 1: Server FFmpeg is OFF on Android Client APK -> first codec error goes straight to native ExoPlayer
  const firstErr = pm.onPlaybackError(true);
  assert.equal(
    decideWebViewFailoverTarget({
      failoverResult: firstErr,
      serverCanTransmux: false,
      usingTransmux: false,
      hasPlayableUrl: true,
      isDash: false,
      isEmbed: false,
      canUseExoPlayer: true,
      hasCandidateForExoPlayer: true,
      exoAutoFallbackAlreadyTried: false
    }),
    'exoplayer'
  );

  // Case 2: ExoPlayer already tried & failed -> escalates to next_source (no infinite ExoPlayer loop)
  const secondErr = pm.onPlaybackError(true);
  assert.equal(secondErr.action, 'try_next_source');
  assert.equal(
    decideWebViewFailoverTarget({
      failoverResult: secondErr,
      serverCanTransmux: false,
      usingTransmux: false,
      hasPlayableUrl: true,
      isDash: false,
      isEmbed: false,
      canUseExoPlayer: true,
      hasCandidateForExoPlayer: true,
      exoAutoFallbackAlreadyTried: true
    }),
    'next_source'
  );

  // Case 3: Server FFmpeg is ON & not yet transmuxing -> prefers transmux first, then ExoPlayer if transmux fails
  const pm2 = new PlaybackEngineManager();
  pm2.onNewSource({
    sourceKey: 'mkv-stream-2',
    mimeType: 'video/hevc',
    isHdr: false,
    isAnime: false,
    hasHardwareDecoder: () => true
  });
  const transmuxFirst = pm2.onPlaybackError(true);
  assert.equal(
    decideWebViewFailoverTarget({
      failoverResult: transmuxFirst,
      serverCanTransmux: true,
      usingTransmux: false,
      hasPlayableUrl: true,
      isDash: false,
      isEmbed: false,
      canUseExoPlayer: true,
      hasCandidateForExoPlayer: true,
      exoAutoFallbackAlreadyTried: false
    }),
    'transmux'
  );
  assert.equal(
    decideWebViewFailoverTarget({
      failoverResult: transmuxFirst,
      serverCanTransmux: true,
      usingTransmux: true,
      hasPlayableUrl: true,
      isDash: false,
      isEmbed: false,
      canUseExoPlayer: true,
      hasCandidateForExoPlayer: true,
      exoAutoFallbackAlreadyTried: false
    }),
    'exoplayer'
  );

  // Case 4: Non-Android web browser stays on standard transmux / next_source / error
  assert.equal(
    decideWebViewFailoverTarget({
      failoverResult: transmuxFirst,
      serverCanTransmux: false,
      usingTransmux: false,
      hasPlayableUrl: true,
      isDash: false,
      isEmbed: false,
      canUseExoPlayer: false,
      hasCandidateForExoPlayer: true,
      exoAutoFallbackAlreadyTried: false
    }),
    'error'
  );
});
