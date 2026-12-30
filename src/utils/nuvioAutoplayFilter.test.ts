import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_NUVIO_AUTOPLAY_FILTERS,
  convertSubtitleTextToVtt,
  detectStreamAudioLangs,
  detectStreamHdr,
  findPreferredAudioTrackIndex,
  formatResumeTimestamp,
  parseStreamSizeGb,
  rankAndSelectAutoplayStream
} from './nuvioAutoplayFilter.js';
import type { AddonStreamItem } from '../types/index.js';

function makeStream(overrides: Partial<AddonStreamItem>): AddonStreamItem {
  return {
    id: overrides.id || 's1',
    name: overrides.name || 'Stream',
    title: overrides.title || 'Stream Title',
    url: overrides.url || 'https://cdn.example.com/video.mp4',
    directUrl: overrides.directUrl ?? 'https://cdn.example.com/video.mp4',
    format: overrides.format || 'video',
    sourceType: overrides.sourceType || 'http',
    isBrowserPlayable: overrides.isBrowserPlayable ?? true,
    ...overrides
  };
}

describe('nuvioAutoplayFilter', () => {
  it('parses file sizes accurately across units', () => {
    assert.equal(parseStreamSizeGb('2.5 GB'), 2.5);
    assert.equal(parseStreamSizeGb('1.5 GiB'), 1.5);
    assert.equal(Math.round((parseStreamSizeGb('512 MB') || 0) * 100) / 100, 0.5);
    assert.equal(parseStreamSizeGb('1 TB'), 1024);
    assert.equal(parseStreamSizeGb('no size here'), null);
  });

  it('detects HDR/DV tags and audio languages', () => {
    const dvStream = makeStream({ title: 'Movie.2025.2160p.DV.HDR10.Dual Audio.JPN.mkv' });
    assert.equal(detectStreamHdr(dvStream), true);
    const langs = detectStreamAudioLangs(dvStream);
    assert.ok(langs.includes('ja'));
    assert.ok(langs.includes('en'));

    const sdrStream = makeStream({ title: 'Movie.2025.1080p.WEB-DL.x264.AAC.mp4' });
    assert.equal(detectStreamHdr(sdrStream), false);
  });

  it('honors preferredResolution, hdrPreference avoid, maxSizeGb, cachedOnly, and directOnly', () => {
    const big4kHdr = makeStream({
      id: '4k-hdr',
      quality: '4K',
      is4K: true,
      title: 'Movie 2160p HDR10 24.5 GB',
      size: '24.5 GB'
    });
    const small1080Sdr = makeStream({
      id: '1080-sdr',
      quality: '1080p',
      title: 'Movie 1080p SDR 3.2 GB English',
      size: '3.2 GB'
    });
    const uncachedP2p = makeStream({
      id: 'p2p-uncached',
      format: 'magnet',
      sourceType: 'torrent',
      url: 'magnet:?xt=urn:btih:1234567890abcdef',
      directUrl: undefined,
      isBrowserPlayable: false,
      quality: '1080p',
      title: 'Movie 1080p 2.0 GB',
      size: '2.0 GB',
      seeders: 200
    });
    const cachedP2p = makeStream({
      id: 'p2p-cached',
      format: 'magnet',
      sourceType: 'torrent',
      url: 'magnet:?xt=urn:btih:abcdef1234567890',
      directUrl: undefined,
      isBrowserPlayable: false,
      quality: '1080p',
      name: '[RD+] Torrentio',
      title: 'Movie 1080p 4.0 GB Japanese',
      size: '4.0 GB',
      seeders: 80
    });

    // Avoid HDR + max 10 GB -> picks small1080Sdr
    const pickedSdr = rankAndSelectAutoplayStream([big4kHdr, small1080Sdr], {
      ...DEFAULT_NUVIO_AUTOPLAY_FILTERS,
      preferredResolution: '4k',
      hdrPreference: 'avoid',
      maxSizeGb: 10
    });
    assert.equal(pickedSdr?.id, '1080-sdr');

    // Cached only -> rejects uncached torrent in favor of cached torrent
    const pickedCached = rankAndSelectAutoplayStream([uncachedP2p, cachedP2p], {
      ...DEFAULT_NUVIO_AUTOPLAY_FILTERS,
      cachedOnly: true,
      preferredAudioLang: 'ja'
    });
    assert.equal(pickedCached?.id, 'p2p-cached');

    // Direct only -> picks direct MP4 over cached P2P
    const pickedDirect = rankAndSelectAutoplayStream([cachedP2p, small1080Sdr], {
      ...DEFAULT_NUVIO_AUTOPLAY_FILTERS,
      directOnly: true
    });
    assert.equal(pickedDirect?.id, '1080-sdr');
  });

  it('finds matching audio track index for preferred language', () => {
    const tracks = [
      { language: 'eng', label: 'English 5.1' },
      { language: 'jpn', label: 'Japanese Stereo' },
      { language: 'spa', label: 'Spanish Latino' }
    ];
    assert.equal(findPreferredAudioTrackIndex(tracks, 'ja'), 1);
    assert.equal(findPreferredAudioTrackIndex(tracks, 'es'), 2);
    assert.equal(findPreferredAudioTrackIndex(tracks, 'ko'), -1);
    assert.equal(findPreferredAudioTrackIndex(tracks, 'any'), -1);
  });

  it('converts SRT and ASS subtitle files to WebVTT', () => {
    const srt = '1\n00:00:01,500 --> 00:00:03,750\nHello world!\n';
    const fromSrt = convertSubtitleTextToVtt(srt, 'movie.srt');
    assert.ok(fromSrt.startsWith('WEBVTT'));
    assert.ok(fromSrt.includes('00:00:01.500 --> 00:00:03.750'));

    const ass = `[Events]\nDialogue: 0,0:01:02.50,0:01:05.00,Default,,0,0,0,,{\\i1}Line one\\NLine two`;
    const fromAss = convertSubtitleTextToVtt(ass, 'anime.ass');
    assert.ok(fromAss.startsWith('WEBVTT'));
    assert.ok(fromAss.includes('00:01:02.500 --> 00:01:05.000'));
    assert.ok(fromAss.includes('Line one\nLine two'));
    assert.ok(!fromAss.includes('{\\i1}'));
  });

  it('formats resume timestamps cleanly', () => {
    assert.equal(formatResumeTimestamp(65), '01:05');
    assert.equal(formatResumeTimestamp(3725), '1:02:05');
  });
});
