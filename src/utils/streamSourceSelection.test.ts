import test from 'node:test';
import assert from 'node:assert/strict';
import { AddonStreamItem } from '../types/index.js';
import {
  classifyStream,
  computeStreamCounts,
  filterAndSortStreams,
  formatStreamSummary,
  groupStreamsByAddon,
  pickBestPlayableStream
} from './streamSourceSelection.js';

const SAMPLE_STREAMS: AddonStreamItem[] = [
  {
    id: 'torrent-uncached',
    name: 'Torrentio 1080p',
    title: 'Fight.Club.1999.1080p.BluRay.x264',
    url: 'magnet:?xt=urn:btih:123456',
    format: 'magnet',
    sourceType: 'torrent',
    addonName: 'Torrentio',
    resolution: '1080p',
    videoCodec: 'H.264',
    size: '2.4 GB',
    seeders: 180,
    isBrowserPlayable: true
  },
  {
    id: 'direct-4k-hdr',
    name: 'HdHub 4K',
    title: 'Fight.Club.1999.2160p.WEB-DL.HEVC.DV.Atmos.mkv',
    url: 'https://cdn.example.com/fight-club-4k.mp4',
    directUrl: 'https://cdn.example.com/fight-club-4k.mp4',
    format: 'video',
    sourceType: 'http',
    addonName: 'HdHub',
    scraperName: 'HdHub4u',
    resolution: '4K',
    is4K: true,
    videoCodec: 'HEVC',
    hdrType: 'Dolby Vision',
    audioCodec: 'EAC3',
    audioChannels: '5.1',
    size: '11.2 GB',
    isBrowserPlayable: true,
    audioLanguages: ['English', 'Hindi'],
    isDualAudio: true
  },
  {
    id: 'torrent-rd-cached',
    name: '[RD+] Torrentio 4K',
    title: 'Fight.Club.1999.2160p.UHD.REMUX',
    url: 'https://rd.example.com/d/fight-club.mp4',
    directUrl: 'https://rd.example.com/d/fight-club.mp4',
    format: 'video',
    sourceType: 'http',
    addonName: 'Torrentio',
    resolution: '2160p',
    is4K: true,
    size: '28.5 GB',
    isBrowserPlayable: true
  },
  {
    id: 'embed-player',
    name: 'YaStream Embed',
    title: 'Server Alpha',
    url: 'https://player.example.org/embed/550',
    embedUrl: 'https://player.example.org/embed/550',
    format: 'iframe',
    sourceType: 'embed',
    addonName: 'YaStream',
    resolution: '1080p',
    isBrowserPlayable: true
  },
  {
    id: 'blocked-direct',
    name: 'Blocked Host 4K',
    title: 'Fight.Club.4K.Blocked',
    url: 'https://blocked.example.com/file.mp4',
    format: 'video',
    sourceType: 'http',
    addonName: 'Other',
    resolution: '4K',
    isBrowserPlayable: true,
    playbackStatus: 'hotlink_blocked'
  }
];

test('classifyStream and computeStreamCounts detect direct, cached, embed, p2p, and blocked streams', () => {
  const rd = classifyStream(SAMPLE_STREAMS[2]);
  assert.equal(rd.kind, 'direct');
  assert.equal(rd.cacheLabel, 'RD+ Cached');
  assert.equal(rd.isHealthy, true);

  const blocked = classifyStream(SAMPLE_STREAMS[4]);
  assert.equal(blocked.isHealthy, false);

  const counts = computeStreamCounts(SAMPLE_STREAMS);
  assert.equal(counts.all, 5);
  assert.equal(counts.playable, 5);
  assert.equal(counts.direct, 3);
  assert.equal(counts.embed, 1);
  assert.equal(counts.p2p, 1);
  assert.equal(counts.cached, 1);
});

test('pickBestPlayableStream avoids hotlink_blocked streams and prefers healthy high-quality cached/direct links', () => {
  const best = pickBestPlayableStream(SAMPLE_STREAMS, SAMPLE_STREAMS);
  assert.ok(best);
  assert.notEqual(best.id, 'blocked-direct');
  assert.equal(best.id, 'torrent-rd-cached');
});

test('filterAndSortStreams supports quality, cached-only, language, and search tokens', () => {
  const fourKDirect = filterAndSortStreams(SAMPLE_STREAMS, {
    activeFilter: 'direct',
    addonFilter: 'all',
    languageFilter: 'Hindi',
    qualityFilter: '4k',
    cachedOnly: false,
    sortBy: 'recommended',
    searchQuery: 'dolby'
  });
  assert.equal(fourKDirect.length, 1);
  assert.equal(fourKDirect[0].id, 'direct-4k-hdr');

  const cachedOnly = filterAndSortStreams(SAMPLE_STREAMS, {
    activeFilter: 'all',
    addonFilter: 'all',
    languageFilter: 'all',
    qualityFilter: 'all',
    cachedOnly: true,
    sortBy: 'recommended',
    searchQuery: ''
  });
  assert.equal(cachedOnly.length, 1);
  assert.equal(cachedOnly[0].id, 'torrent-rd-cached');
});

test('groupStreamsByAddon organizes streams into addon sections ordered by best match', () => {
  const groups = groupStreamsByAddon(SAMPLE_STREAMS);
  assert.ok(groups.length >= 3);
  assert.equal(groups[0].label, 'Torrentio');
  assert.equal(groups[0].streams.length, 2);
});

test('formatStreamSummary produces clean unboxed spec list without duplicate primary title', () => {
  const summary = formatStreamSummary(SAMPLE_STREAMS[1]);
  assert.equal(summary.primaryTitle, 'HdHub4u');
  assert.equal(summary.qualityDisplay, '4K');
  assert.equal(summary.transportTag, 'DIRECT');
  assert.ok(summary.specs.includes('Dolby Vision'));
  assert.ok(summary.specs.includes('EAC3 5.1'));
  assert.ok(summary.specs.includes('11.2 GB'));

  const noisySummary = formatStreamSummary({
    id: 'pengu-1',
    name: 'PenguPlay',
    title: '💻 Web Link 🔍Arctic Movie.2026.2160p.mkv',
    filename: '💻 Web Link 🔍Arctic Movie.2026.2160p.mkv',
    scraperName: '🔥 4K UHD',
    addonName: 'PenguPlay',
    resolution: '4K',
    isBrowserPlayable: true
  });
  assert.equal(noisySummary.primaryTitle, 'PenguPlay 4K UHD');
  assert.equal(noisySummary.secondaryFilename, 'Arctic Movie.2026.2160p.mkv');
});

test('extractNuvioSpecTags produces compact technical badges matching Nuvio card layout', async () => {
  const { extractNuvioSpecTags, cleanStreamDisplayText } = await import('./streamSourceSelection.js');
  const tags = extractNuvioSpecTags(SAMPLE_STREAMS[1]);
  assert.deepEqual(
    tags.map(t => t.label),
    ['4K', 'WEB-DL', 'DV', 'EAC3 5.1', 'HEVC', 'SIZE 11.2 GB']
  );
  assert.equal(tags[0].tone, 'resolution');
  assert.equal(tags[1].tone, 'source');
  assert.equal(tags[2].tone, 'hdr');
  assert.equal(tags[5].tone, 'size');

  assert.equal(
    cleanStreamDisplayText('1080pHLSNovaEnglishaudio~5.0Mbps1080phlsnovaenglishaudio~5.0mbps'),
    '1080p HLS Nova English audio · 5.0Mbps'
  );
});
