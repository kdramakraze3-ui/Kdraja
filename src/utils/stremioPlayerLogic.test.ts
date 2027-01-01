import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatPlayerTime,
  clampVolume,
  cycleVideoScale,
  computeKeyboardSeekStep,
  snapDelaySeconds,
  computeManualSubtitleDelay,
  formatSubtitleDelayOffset,
  findClosestCueIndex,
  filterSubtitleCuesForSync,
  findActiveSubtitleText,
  groupSubtitlesByLanguage,
  buildAudioTracksFromSources,
  buildPlaybackInfoText,
  normalizeLangCode,
  getLanguageLabel,
  clampSeekTargetSeconds,
  resolveEffectivePlaybackMetrics,
  shouldEmitProgressUpdate,
  shouldUpdatePlayerUiTick
} from './stremioPlayerLogic';
import {
  classifyStreamSource,
  inspectStreamCodecHints,
  shouldPreTransmuxForCodecs,
  isDolbyAudioCodecString,
  isDolbyVisionCodecString
} from './streamUrlResolver';

test('formatPlayerTime formats MM:SS, HH:MM:SS, and speed-adjusted remaining time', () => {
  assert.equal(formatPlayerTime(0), '00:00');
  assert.equal(formatPlayerTime(65), '01:05');
  assert.equal(formatPlayerTime(3661), '01:01:01');
  assert.equal(
    formatPlayerTime(60, { remaining: true, duration: 180, playbackSpeed: 1 }),
    '-02:00'
  );
  assert.equal(
    formatPlayerTime(60, { remaining: true, duration: 180, playbackSpeed: 2 }),
    '-01:00'
  );
});

test('clampVolume and cycleVideoScale behave predictably', () => {
  assert.equal(clampVolume(-10), 0);
  assert.equal(clampVolume(150), 100);
  assert.equal(clampVolume(64.6), 65);
  assert.equal(cycleVideoScale('contain'), 'cover');
  assert.equal(cycleVideoScale('cover'), 'fill');
  assert.equal(cycleVideoScale('fill'), 'contain');
});

test('computeKeyboardSeekStep accelerates when key is held', () => {
  assert.equal(computeKeyboardSeekStep(0, 10), 10);
  assert.equal(computeKeyboardSeekStep(4, 10), 15);
  assert.equal(computeKeyboardSeekStep(8, 10), 30);
  assert.equal(computeKeyboardSeekStep(15, 10), 60);
});

test('snapDelaySeconds snaps near zero and clamps to bounds', () => {
  assert.equal(snapDelaySeconds(0.25, -0.25), 0);
  assert.equal(snapDelaySeconds(9.75, 1.0, -10, 10), 10);
  assert.equal(snapDelaySeconds(-9.75, -1.0, -10, 10), -10);
});

test('findActiveSubtitleText applies positive and negative subtitle delays accurately', () => {
  const cues = [
    { start: 10, end: 14, text: 'Hello world' },
    { start: 20, end: 25, text: 'Second line' }
  ];
  assert.equal(findActiveSubtitleText(cues, 12, 0), 'Hello world');
  // Delayed by +2s: cue originally at 10..14 now displays at 12..16
  assert.equal(findActiveSubtitleText(cues, 10.5, 2), null);
  assert.equal(findActiveSubtitleText(cues, 15.5, 2), 'Hello world');
  // Advanced by -2s: cue originally at 10..14 now displays at 8..12
  assert.equal(findActiveSubtitleText(cues, 9, -2), 'Hello world');
});

test('computeManualSubtitleDelay aligns selected cue with heard video moment including large shifts', () => {
  const cues = [
    { start: 10, end: 13, text: 'First line' },
    { start: 95, end: 98, text: 'We have to leave right now.' },
    { start: 120, end: 123, text: 'Run!' }
  ];

  // User hears cue[1] at 100s (subtitle was 5s too early at 95s) => +5s delay
  const earlyDelay = computeManualSubtitleDelay(100, cues[1].start);
  assert.equal(earlyDelay, 5);
  assert.equal(findActiveSubtitleText(cues, 100, earlyDelay), 'We have to leave right now.');

  // User hears cue[1] at 90s (subtitle was 5s too late at 95s) => -5s delay
  const lateDelay = computeManualSubtitleDelay(90, cues[1].start);
  assert.equal(lateDelay, -5);
  assert.equal(findActiveSubtitleText(cues, 90, lateDelay), 'We have to leave right now.');

  // Large 75.5s intro shift (previously clipped at ±10s)
  const bigShift = computeManualSubtitleDelay(170.5, cues[1].start);
  assert.equal(bigShift, 75.5);
  assert.equal(formatSubtitleDelayOffset(bigShift), '+1m 15.5s');
  assert.equal(formatSubtitleDelayOffset(-12.25), '-12.25s');
  assert.equal(formatSubtitleDelayOffset(0.02), '0.00s');

  // Nearest-zero snap & clamping
  assert.equal(computeManualSubtitleDelay(95.03, 95), 0);
  assert.equal(computeManualSubtitleDelay(5000, 0), 3600);
  assert.equal(computeManualSubtitleDelay(0, 5000), -3600);
});

test('findClosestCueIndex and filterSubtitleCuesForSync locate and search cues accurately', () => {
  const cues = [
    { start: 10, end: 14, text: 'Good morning captain.' },
    { start: 30, end: 34, text: 'We have incoming ships.' },
    { start: 55, end: 58, text: 'Raise the shields now!' },
    { start: 80, end: 84, text: 'All shields holding steady.' }
  ];

  assert.equal(findClosestCueIndex(cues, 32), 1);
  assert.equal(findClosestCueIndex(cues, 50), 2);
  assert.equal(findClosestCueIndex([], 10), -1);

  const windowSlice = filterSubtitleCuesForSync(cues, '', 32, 1);
  assert.deepEqual(
    windowSlice.map(e => e.cueIndex),
    [0, 1, 2]
  );
  assert.equal(windowSlice[1].isNearest, true);

  const searched = filterSubtitleCuesForSync(cues, 'shields', 32);
  assert.deepEqual(
    searched.map(e => e.cueIndex),
    [2, 3]
  );
});

test('groupSubtitlesByLanguage normalizes codes, prioritizes preferred lang & embedded tracks', () => {
  const groups = groupSubtitlesByLanguage(
    [
      { id: 'a1', label: 'Spanish OpenSubtitles', lang: 'spa', langLabel: '', url: 'https://a/es.vtt', origin: 'ADDON' },
      { id: 'e1', label: 'English Embedded', lang: 'eng', langLabel: '', url: 'https://a/en.vtt', origin: 'EMBEDDED' },
      { id: 'a2', label: 'English Addon', lang: 'en-US', langLabel: '', url: 'https://a/en2.vtt', origin: 'ADDON' },
      { id: 'f1', label: 'French', lang: 'fra', langLabel: '', url: 'https://a/fr.vtt', origin: 'ADDON' }
    ],
    'es'
  );
  assert.equal(normalizeLangCode('spa'), 'es');
  assert.equal(getLanguageLabel('jpn'), 'Japanese');
  assert.equal(groups[0].lang, 'es');
  assert.equal(groups[1].lang, 'en');
  assert.equal(groups[1].tracks[0].id, 'e1');
  assert.equal(groups[1].tracks[1].id, 'a2');
});

test('buildAudioTracksFromSources prefers HLS tracks and falls back honestly to default', () => {
  const hlsTracks = buildAudioTracksFromSources({
    hlsTracks: [
      { id: 0, name: 'Japanese 5.1', lang: 'jpn', audioCodec: 'aac' },
      { id: 1, name: 'English Dub', lang: 'eng', audioCodec: 'aac' }
    ]
  });
  assert.equal(hlsTracks.length, 2);
  assert.equal(hlsTracks[0].lang, 'ja');
  assert.equal(hlsTracks[1].label, 'English Dub');

  const defaultOnly = buildAudioTracksFromSources({});
  assert.equal(defaultOnly.length, 1);
  assert.equal(defaultOnly[0].label, 'Default Audio (Track 1)');
});

test('buildPlaybackInfoText formats diagnostic summary cleanly', () => {
  const info = buildPlaybackInfoText({
    mediaTitle: 'Inception',
    engineLabel: 'hls.js (Adaptive HLS)',
    resolution: '1080p',
    currentTime: 120,
    duration: 3600
  });
  assert.match(info, /Title: Inception/);
  assert.match(info, /Resolution: 1080p/);
  assert.match(info, /Position: 02:00 \/ 01:00:00/);
});

test('buildAudioTracksFromSources prefers probed multi-audio tracks over single transmux HLS track', () => {
  const tracks = buildAudioTracksFromSources({
    hlsTracks: [{ id: 0, name: 'Default AAC', lang: 'und', audioCodec: 'mp4a.40.2' }],
    probedTracks: [
      { index: 0, language: 'eng', label: 'English (DD+ 5.1)', codec: 'eac3', channels: 6 },
      { index: 1, language: 'hin', label: 'Hindi (AC3 5.1)', codec: 'ac3', channels: 6 }
    ]
  });
  assert.equal(tracks.length, 2);
  assert.equal(tracks[0].source, 'metadata');
  assert.equal(tracks[0].label, 'English (DD+ 5.1)');
  assert.equal(tracks[1].lang, 'hi');
});

test('inspectStreamCodecHints accurately detects Dolby Digital+, AC-3, TrueHD, Atmos, and Dolby Vision without DVD false positives', () => {
  const ddpMp4 = inspectStreamCodecHints(
    { title: 'Dune.Part.Two.2024.1080p.WEB-DL.DD+5.1.H264.mp4' },
    'https://cdn.example.com/dune.mp4'
  );
  assert.equal(ddpMp4.hasDolbyAudio, true);
  assert.equal(ddpMp4.dolbyAudioFormat, 'eac3');
  assert.equal(ddpMp4.hasDolbyVision, false);

  const atmosDv = inspectStreamCodecHints(
    { title: 'Avatar.2160p.DV.HDR.DDP5.1.Atmos.HEVC.mkv', videoCodec: 'dvhe' },
    'https://cdn.example.com/avatar.mkv'
  );
  assert.equal(atmosDv.hasDolbyAudio, true);
  assert.equal(atmosDv.dolbyAudioFormat, 'atmos');
  assert.equal(atmosDv.hasDolbyVision, true);
  assert.equal(atmosDv.hasHevcHint, true);

  const trueHd = inspectStreamCodecHints({ audioCodec: 'TrueHD 7.1' }, 'https://cdn.example.com/movie.mp4');
  assert.equal(trueHd.hasDolbyAudio, true);
  assert.equal(trueHd.dolbyAudioFormat, 'truehd');

  const ac3 = inspectStreamCodecHints({ title: 'Show.S01E01.720p.HDTV.DD5.1.mp4' }, 'https://cdn.example.com/ep1.mp4');
  assert.equal(ac3.hasDolbyAudio, true);
  assert.equal(ac3.dolbyAudioFormat, 'ac3');

  const dvdClean = inspectStreamCodecHints(
    { title: 'Classic.Movie.2005.DVDRip.x264.AAC.mp4' },
    'https://cdn.example.com/classic.mp4'
  );
  assert.equal(dvdClean.hasDolbyAudio, false);
  assert.equal(dvdClean.hasDolbyVision, false);

  assert.equal(isDolbyAudioCodecString('ec-3'), true);
  assert.equal(isDolbyAudioCodecString('ac-3'), true);
  assert.equal(isDolbyAudioCodecString('mp4a.40.2'), false);
  assert.equal(isDolbyVisionCodecString('dvh1.05.06'), true);
});

test('shouldPreTransmuxForCodecs routes unsupported mobile Dolby streams through transmux and preserves native playback when supported', () => {
  const androidWebViewNoDolby = {
    ac3: false,
    eac3: false,
    truehd: false,
    dts: false,
    dolbyVision: false,
    hevc: true
  };

  const eac3Hints = inspectStreamCodecHints({ title: 'Movie.2024.1080p.WEB-DL.DDP5.1.mp4' });
  const eac3Decision = shouldPreTransmuxForCodecs(eac3Hints, androidWebViewNoDolby, true);
  assert.equal(eac3Decision.shouldTransmux, true);
  assert.equal(eac3Decision.forceVideoTranscode, false);

  const doviHints = inspectStreamCodecHints({ title: 'Movie.2024.2160p.Dolby.Vision.DDP5.1.mp4' });
  const doviDecision = shouldPreTransmuxForCodecs(doviHints, androidWebViewNoDolby, true);
  assert.equal(doviDecision.shouldTransmux, true);
  assert.equal(doviDecision.forceVideoTranscode, true);

  const nativeDolbyCapable = {
    ac3: true,
    eac3: true,
    truehd: false,
    dts: false,
    dolbyVision: false,
    hevc: true
  };
  const nativeEac3Decision = shouldPreTransmuxForCodecs(eac3Hints, nativeDolbyCapable, true);
  assert.equal(nativeEac3Decision.shouldTransmux, false);
});

test('clampSeekTargetSeconds and resolveEffectivePlaybackMetrics prevent continuous transmux and HLS timeline resets', () => {
  assert.equal(clampSeekTargetSeconds(-5, 3600), 0);
  assert.equal(clampSeekTargetSeconds(4500, 3600), 3600);
  assert.equal(clampSeekTargetSeconds(1850, 0), 1850);

  // Continuous transmux: video reports duration=Infinity and rawCurrentTime=0 while reloading at offset=1800s
  const loadingContinuous = resolveEffectivePlaybackMetrics({
    rawCurrentTime: 0,
    rawDuration: Infinity,
    rawBufferedEnd: 0,
    transmuxStartOffset: 1800,
    probedDuration: 7200,
    isContinuousTransmux: true,
    readyState: 0
  });
  assert.equal(loadingContinuous.currentTime, 1800);
  assert.equal(loadingContinuous.duration, 7200);
  assert.equal(loadingContinuous.bufferedEnd, 1800);

  // Continuous transmux playing 15s past the 1800s seek point
  const playingContinuous = resolveEffectivePlaybackMetrics({
    rawCurrentTime: 15,
    rawDuration: Infinity,
    rawBufferedEnd: 45,
    transmuxStartOffset: 1800,
    probedDuration: 7200,
    isContinuousTransmux: true,
    readyState: 4
  });
  assert.equal(playingContinuous.currentTime, 1815);
  assert.equal(playingContinuous.duration, 7200);
  assert.equal(playingContinuous.bufferedEnd, 1845);

  // Segmented VOD HLS or direct progressive stream ignores transmuxStartOffset and trusts native duration first
  const directMode = resolveEffectivePlaybackMetrics({
    rawCurrentTime: 1825,
    rawDuration: 7200,
    rawBufferedEnd: 1900,
    transmuxStartOffset: 900,
    probedDuration: 7190,
    isContinuousTransmux: false,
    readyState: 4
  });
  assert.equal(directMode.currentTime, 1825);
  assert.equal(directMode.duration, 7200);
  assert.equal(directMode.bufferedEnd, 1900);
});

test('classifyStreamSource does not misclassify PenguPlay /api/proxy/stream progressive MP4s as HLS while preserving bare Pengu HLS routes', () => {
  const proxiedPenguMp4 = classifyStreamSource(
    '/api/proxy/stream?url=https%3A%2F%2Fpengu.uk%2Fplay%2Fabc123',
    { isHls: false, format: 'video' }
  );
  assert.equal(proxiedPenguMp4.isHls, false);
  assert.equal(proxiedPenguMp4.kind, 'video');

  const directMp4Pengu = classifyStreamSource(
    'https://cdn.pengu.uk/media/Fight.Club.1999.1080p.mp4',
    { format: 'video' }
  );
  assert.equal(directMp4Pengu.isHls, false);
  assert.equal(directMp4Pengu.kind, 'video');

  const barePenguPlay = classifyStreamSource('https://pengu.uk/play/abc123', {});
  assert.equal(barePenguPlay.isHls, true);
  assert.equal(barePenguPlay.kind, 'hls');
});

test('shouldEmitProgressUpdate throttles 4Hz timeupdate pings while allowing immediate seeks, completion jumps, and forced flushes', () => {
  const base = {
    lastEmitMs: 100_000,
    lastPositionSeconds: 120,
    durationSeconds: 3600
  };

  // Sub-10s normal playback ticks are suppressed
  assert.equal(
    shouldEmitProgressUpdate({ ...base, nowMs: 100_250, positionSeconds: 120.25 }),
    false
  );
  assert.equal(
    shouldEmitProgressUpdate({ ...base, nowMs: 105_000, positionSeconds: 125 }),
    false
  );

  // >= 10s interval with >= 1s progress emits cleanly
  assert.equal(
    shouldEmitProgressUpdate({ ...base, nowMs: 110_000, positionSeconds: 130 }),
    true
  );

  // Manual seek >= 15s emits immediately after 1s cooldown
  assert.equal(
    shouldEmitProgressUpdate({ ...base, nowMs: 101_500, positionSeconds: 450 }),
    true
  );

  // Forced flush (pause/exit/app-background) always emits
  assert.equal(
    shouldEmitProgressUpdate({ ...base, nowMs: 100_100, positionSeconds: 120.1, force: true }),
    true
  );
});

test('shouldUpdatePlayerUiTick gates React state updates to whole seconds, large buffer shifts, or forced scrubs', () => {
  assert.equal(
    shouldUpdatePlayerUiTick({ prevTime: 10.1, nextTime: 10.35, prevBuffered: 30.0, nextBuffered: 30.4 }),
    false
  );
  assert.equal(
    shouldUpdatePlayerUiTick({ prevTime: 10.8, nextTime: 11.05, prevBuffered: 30.0, nextBuffered: 30.1 }),
    true
  );
  assert.equal(
    shouldUpdatePlayerUiTick({ prevTime: 10.2, nextTime: 10.4, prevBuffered: 30.0, nextBuffered: 35.0 }),
    true
  );
  assert.equal(
    shouldUpdatePlayerUiTick({ prevTime: 10.2, nextTime: 10.2, prevBuffered: 30.0, nextBuffered: 30.0, force: true }),
    true
  );
});

test('parseWebVttCues honors RFC 8216 X-TIMESTAMP-MAP and normalizes against video PTS origin', async () => {
  const { parseWebVttCues, parseXTimestampMapOffset } = await import('./subtitles.js');

  const hlsSegmentVtt = [
    'WEBVTT',
    'X-TIMESTAMP-MAP=MPEGTS:900000,LOCAL:00:00:00.000',
    '',
    '00:00:02.250 --> 00:00:05.750 align:middle',
    '<i>Synced</i> line {\\an8}'
  ].join('\n');

  // 900000 / 90000 = 10s shift
  assert.equal(parseXTimestampMapOffset(hlsSegmentVtt, 0), 10);
  const cuesZeroOrigin = parseWebVttCues(hlsSegmentVtt, { videoPtsOriginSec: 0 });
  assert.equal(cuesZeroOrigin.length, 1);
  assert.equal(cuesZeroOrigin[0].start, 12.25);
  assert.equal(cuesZeroOrigin[0].end, 15.75);
  assert.equal(cuesZeroOrigin[0].text, 'Synced line');

  // When broadcast stream starts at PTS = 10.0s (videoPtsOriginSec = 10), cue stays at 2.25s..5.75s
  const cuesShiftedOrigin = parseWebVttCues(hlsSegmentVtt, { videoPtsOriginSec: 10 });
  assert.equal(cuesShiftedOrigin[0].start, 2.25);
  assert.equal(cuesShiftedOrigin[0].end, 5.75);
});

test('buildEmbeddedSubtitlePlaylist generates windowed segments across full media duration', async () => {
  const { buildEmbeddedSubtitlePlaylist } = await import('../../server/stream-transmux.js');
  const m3u8 = buildEmbeddedSubtitlePlaylist('https://cdn.example.com/movie.mkv', 1, 500, -0.5, 180);

  assert.ok(m3u8.startsWith('#EXTM3U'));
  assert.ok(m3u8.includes('#EXTINF:180.000,'));
  assert.ok(m3u8.includes('#EXTINF:140.000,'));
  assert.ok(m3u8.includes('sub=1&start=0&dur=180&tsMap=1&offset=-0.5'));
  assert.ok(m3u8.includes('sub=1&start=180&dur=180&tsMap=1&offset=-0.5'));
  assert.ok(m3u8.includes('sub=1&start=360&dur=180&tsMap=1&offset=-0.5'));
  assert.ok(m3u8.endsWith('#EXT-X-ENDLIST'));
});

test('Nuvio Modern helpers build chapters, active chapter index, stream badges, SDH stripping, and responsive metrics', async () => {
  const {
    buildChaptersFromSegments,
    getCurrentChapterIndex,
    buildNuvioStreamBadges,
    stripSdhText,
    getNuvioLayoutMetrics
  } = await import('./stremioPlayerLogic.js').then(async logic => {
    const settings = await import('./nuvioPlayerSettings.js');
    return { ...logic, ...settings };
  });

  const chapters = buildChaptersFromSegments(
    [
      { kind: 'intro', label: 'Skip Intro', startSec: 30, endSec: 95 },
      { kind: 'credits', label: 'Skip Credits', startSec: 2500, endSec: 2600 }
    ],
    2600
  );
  assert.ok(chapters.length >= 4);
  assert.equal(chapters[0].title, 'Cold Open');
  assert.equal(chapters[1].title, 'Skip Intro');
  assert.equal(getCurrentChapterIndex(chapters, 45), 1);
  assert.equal(getCurrentChapterIndex(chapters, 300), 2);

  const badges = buildNuvioStreamBadges({
    name: 'Torrentio RD+',
    title: 'Dune.2160p.DV.HEVC.Atmos.mkv',
    directUrl: 'https://cdn.example.com/dune.mkv'
  });
  assert.equal(badges[0].label, '4K');
  assert.equal(badges[1].label, 'DV');
  assert.equal(badges[2].label, 'HEVC');
  assert.equal(badges[3].label, 'Atmos');
  assert.equal(badges[4].label, 'Cached');

  assert.equal(stripSdhText('[DRAMATIC MUSIC]\nMAN: Hello there! (sighs)'), 'Hello there!');
  assert.equal(stripSdhText('♪ singing loudly ♪'), '');

  const phoneMetrics = getNuvioLayoutMetrics(360);
  const tabletMetrics = getNuvioLayoutMetrics(840);
  assert.equal(phoneMetrics.tier, 'phone');
  assert.equal(tabletMetrics.tier, 'tablet');
  assert.ok(tabletMetrics.playButtonSizePx > phoneMetrics.playButtonSizePx);
});

test('resolveEffectivePlaybackMetrics never locks continuous transmux timeline to buffered fragment edge (00:02 / 06:06)', () => {
  // Before server probe completes, video.duration reports only the first 2.1s moof chunk
  const earlyFrag = resolveEffectivePlaybackMetrics({
    rawCurrentTime: 2,
    rawDuration: 2.1,
    rawBufferedEnd: 2.1,
    transmuxStartOffset: 0,
    probedDuration: 0,
    knownDuration: 0,
    isContinuousTransmux: true,
    readyState: 4
  });
  assert.equal(earlyFrag.duration, 0);
  assert.equal(earlyFrag.isAuthoritativeDuration, false);
  assert.equal(earlyFrag.currentTime, 2);

  // Soft fallback from episode runtime provides a usable timeline without clamping or marking authoritative
  const withRuntimeFallback = resolveEffectivePlaybackMetrics({
    rawCurrentTime: 366,
    rawDuration: 366.2,
    rawBufferedEnd: 372,
    transmuxStartOffset: 0,
    probedDuration: 0,
    knownDuration: 0,
    expectedDuration: 3420,
    isContinuousTransmux: true,
    readyState: 4
  });
  assert.equal(withRuntimeFallback.duration, 3420);
  assert.equal(withRuntimeFallback.isAuthoritativeDuration, false);
  assert.equal(withRuntimeFallback.currentTime, 366);
  assert.equal(withRuntimeFallback.bufferedEnd, 372);

  // Once probe finishes, probedDuration overrides soft runtime fallback authoritatively
  const withProbe = resolveEffectivePlaybackMetrics({
    rawCurrentTime: 366,
    rawDuration: 366.2,
    rawBufferedEnd: 372,
    transmuxStartOffset: 0,
    probedDuration: 3580,
    knownDuration: 0,
    expectedDuration: 3420,
    isContinuousTransmux: true,
    readyState: 4
  });
  assert.equal(withProbe.duration, 3580);
  assert.equal(withProbe.isAuthoritativeDuration, true);

  // Direct/proxied fragmented MP4 reporting tiny 2s duration is overridden by full probedDuration
  const directFrag = resolveEffectivePlaybackMetrics({
    rawCurrentTime: 2,
    rawDuration: 2,
    rawBufferedEnd: 2,
    transmuxStartOffset: 0,
    probedDuration: 3600,
    knownDuration: 0,
    isContinuousTransmux: false,
    readyState: 4
  });
  assert.equal(directFrag.duration, 3600);
  assert.equal(directFrag.isAuthoritativeDuration, true);
  assert.equal(directFrag.currentTime, 2);
});

test('shouldPixeldrainStreamTransmux transmuxes MKV/HEVC/non-MP4 metadata without forcing unknown metadata blindly', async () => {
  const { shouldPixeldrainStreamTransmux } = await import('./streamUrlResolver.js');

  assert.equal(
    shouldPixeldrainStreamTransmux({
      usingTransmux: false,
      isMkvMeta: true,
      needsTransmuxMeta: true,
      isTransmuxContainer: false,
      codecDecisionShouldTransmux: false,
      filename: 'Harry.Potter.S01E01.mkv',
      mimeType: 'video/x-matroska',
      metaText: 'harry potter mkv'
    }),
    true
  );

  assert.equal(
    shouldPixeldrainStreamTransmux({
      usingTransmux: false,
      isMkvMeta: false,
      needsTransmuxMeta: false,
      isTransmuxContainer: false,
      codecDecisionShouldTransmux: false,
      filename: 'Harry.Potter.S01E01.mp4',
      mimeType: 'video/mp4',
      metaText: 'harry potter 1080p avc aac'
    }),
    false
  );

  assert.equal(
    shouldPixeldrainStreamTransmux({
      usingTransmux: false,
      isMkvMeta: false,
      needsTransmuxMeta: false,
      isTransmuxContainer: false,
      codecDecisionShouldTransmux: false,
      filename: 'unknown_blob',
      mimeType: 'application/octet-stream',
      metaText: 'unknown_blob'
    }),
    true
  );

  assert.equal(
    shouldPixeldrainStreamTransmux({
      usingTransmux: false,
      isMkvMeta: false,
      needsTransmuxMeta: false,
      isTransmuxContainer: false,
      codecDecisionShouldTransmux: false,
      filename: undefined,
      mimeType: undefined,
      metaText: 'harry potter 1080p avc aac'
    }),
    false
  );
});

