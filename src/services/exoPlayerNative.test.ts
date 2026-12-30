import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExoPlayerLaunchConfig,
  buildExoPlayerSubtitleTracks,
  resolveExoPlayerMediaUrl
} from './exoPlayerNative';

test('resolveExoPlayerMediaUrl unwraps proxy URLs to direct CDN links while keeping localhost/fallback URLs valid', () => {
  const unwrapped = resolveExoPlayerMediaUrl(
    '/api/proxy/stream?url=https%3A%2F%2Fcdn.example.com%2Fmovie.mkv',
    '/api/proxy/transmux-hls/playlist.m3u8'
  );
  assert.equal(unwrapped, 'https://cdn.example.com/movie.mkv');

  const direct = resolveExoPlayerMediaUrl('https://pixeldrain.com/api/file/abc123');
  assert.equal(direct, 'https://pixeldrain.com/api/file/abc123');
});

test('buildExoPlayerSubtitleTracks filters blob/data URLs, prioritizes active track, and deduplicates URLs', () => {
  const tracks = buildExoPlayerSubtitleTracks(
    [
      { id: 'blob-1', label: 'Temp', lang: 'en', langLabel: 'English', url: 'blob:http://localhost/123', origin: 'ADDON' },
      { id: 'es-1', label: 'Spanish', lang: 'es', langLabel: 'Spanish', url: 'https://subs.example.com/es.vtt', origin: 'ADDON' },
      { id: 'en-1', label: 'English', lang: 'en', langLabel: 'English', url: 'https://subs.example.com/en.vtt', origin: 'ADDON' },
      { id: 'en-dup', label: 'English Copy', lang: 'en', langLabel: 'English', url: 'https://subs.example.com/en.vtt', origin: 'STREAM' }
    ],
    'en-1'
  );

  assert.equal(tracks.length, 2);
  assert.equal(tracks[0].subtitle, 'https://subs.example.com/en.vtt');
  assert.equal(tracks[0].language, 'en');
  assert.equal(tracks[1].subtitle, 'https://subs.example.com/es.vtt');
});

test('buildExoPlayerLaunchConfig builds fullscreen hardware config with PiP, clamped speed, and sanitized headers', () => {
  const cfg = buildExoPlayerLaunchConfig({
    streamUrl: 'https://cdn.example.com/video.mkv',
    title: 'Inception',
    smallTitle: '4K HDR',
    playbackRate: 6,
    headers: { Referer: 'https://example.com', Empty: '   ' },
    subtitles: [
      { id: 's1', label: 'English', lang: 'en', langLabel: 'English', url: 'https://subs.example.com/en.vtt', origin: 'ADDON' }
    ],
    activeSubtitleId: 's1'
  });

  assert.equal(cfg.mode, 'fullscreen');
  assert.equal(cfg.url, 'https://cdn.example.com/video.mkv');
  assert.equal(cfg.title, 'Inception');
  assert.equal(cfg.smallTitle, '4K HDR');
  assert.equal(cfg.pipEnabled, true);
  assert.equal(cfg.rate, 4);
  assert.deepEqual(cfg.headers, { Referer: 'https://example.com' });
  assert.equal(cfg.subtitles?.length, 1);
});
