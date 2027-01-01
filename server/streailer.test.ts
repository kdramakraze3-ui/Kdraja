import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStreailerStreamUrl,
  isDonationStream,
  parseRecapSeasonNumber,
  parseStreailerStreams,
  resolveStreailerBaseUrl,
  STREAILER_BASE_URL,
  STREAILER_MANIFEST_URL,
} from './streailer.ts';

test('filters donation spam and parses movie trailer', () => {
  const result = parseStreailerStreams([
    {
      name: '⏳ DONATION',
      title: '☕ Click here to support the servers (0/23€ this month)',
      externalUrl: 'https://streailer.elfhosted.com/donation.html?lang=en',
      behaviorHints: { notWebReady: true },
    },
    {
      name: '🎬 Trailer',
      title: 'Dune: Part Two',
      behaviorHints: { notWebReady: true, bingeGroup: 'trailer' },
      ytId: 'U2Qp5pL3ovA',
    },
  ]);

  assert.equal(result.trailer?.key, 'U2Qp5pL3ovA');
  assert.equal(result.trailer?.name, 'Dune: Part Two');
  assert.equal(result.trailer?.source, 'streailer');
  assert.equal(result.trailer?.type, 'Trailer');
  assert.equal(result.recaps.length, 0);
  assert.equal(result.primaryRecap, null);
});

test('parses series season trailer and season recap', () => {
  const result = parseStreailerStreams(
    [
      {
        name: '⏳ DONATION',
        title: 'Support',
        externalUrl: 'https://streailer.elfhosted.com/donation.html?lang=en',
      },
      {
        name: '🎬 Trailer',
        title: 'Breaking Bad Season 2',
        behaviorHints: { notWebReady: true, bingeGroup: 'trailer' },
        ytId: 'VFkjBy2b50Q',
      },
      {
        name: '📝 Recap Season 1',
        title: 'Breaking Bad Season 1 Recap: The Full Story in 4 Minutes!',
        behaviorHints: { notWebReady: true, bingeGroup: 'recap' },
        ytId: 'TK6qqQXL-YY',
      },
    ],
    2
  );

  assert.equal(result.trailer?.key, 'VFkjBy2b50Q');
  assert.equal(result.trailer?.seasonNumber, 2);
  assert.equal(result.recaps.length, 1);
  assert.equal(result.primaryRecap?.key, 'TK6qqQXL-YY');
  assert.equal(result.primaryRecap?.type, 'Recap');
  assert.equal(result.primaryRecap?.recapSeasonNumber, 1);
});

test('rejects invalid ytIds and donation streams', () => {
  assert.equal(isDonationStream({ name: '⏳ DONATION', ytId: 'U2Qp5pL3ovA' }), true);
  assert.equal(isDonationStream({ name: 'Trailer', externalUrl: 'https://example.com' }), true);
  assert.equal(isDonationStream({ name: '🎬 Trailer', ytId: 'U2Qp5pL3ovA' }), false);

  const result = parseStreailerStreams([
    { name: '🎬 Trailer', title: 'Bad ID', ytId: 'too-short' },
    { name: '📝 Recap', title: 'Bad Recap', ytId: 'not!valid!1' },
  ]);
  assert.equal(result.trailer, null);
  assert.equal(result.recaps.length, 0);
});

test('builds correct Streailer stream URLs and strips manifest.json', () => {
  assert.equal(resolveStreailerBaseUrl(STREAILER_MANIFEST_URL), STREAILER_BASE_URL);
  assert.equal(
    buildStreailerStreamUrl(STREAILER_BASE_URL, 'movie', 'tmdb:693134'),
    `${STREAILER_BASE_URL}/stream/movie/tmdb%3A693134.json`
  );
  assert.equal(
    buildStreailerStreamUrl(STREAILER_BASE_URL, 'tv', 'tt0773262'),
    `${STREAILER_BASE_URL}/stream/series/tt0773262.json`
  );
  assert.equal(
    buildStreailerStreamUrl(STREAILER_BASE_URL, 'tv', 'tmdb:1405'),
    `${STREAILER_BASE_URL}/stream/series/tmdb%3A1405.json`
  );
  assert.equal(
    buildStreailerStreamUrl(STREAILER_BASE_URL, 'tv', 'tmdb:1396', 2),
    `${STREAILER_BASE_URL}/stream/series/tmdb%3A1396%3A2%3A1.json`
  );
  assert.equal(
    buildStreailerStreamUrl(STREAILER_BASE_URL, 'tv', 'tt0903747', 3),
    `${STREAILER_BASE_URL}/stream/series/tt0903747%3A3%3A1.json`
  );
  assert.equal(parseRecapSeasonNumber('📝 Recap Season 12'), 12);
  assert.equal(parseRecapSeasonNumber('Full Story Recap'), undefined);
});

import { parseStreailerManifestConfig } from './streailer.ts';

test('parseStreailerManifestConfig reads showRecap and onlyRecaps flags from manifest URL', () => {
  assert.deepEqual(parseStreailerManifestConfig(STREAILER_MANIFEST_URL), {
    showRecap: true,
    onlyRecaps: false,
  });

  const noRecapsUrl =
    'https://streailer.elfhosted.com/%7B%22language%22%3A%22en-US%22%2C%22showRecap%22%3Afalse%2C%22onlyRecaps%22%3Afalse%7D/manifest.json';
  assert.deepEqual(parseStreailerManifestConfig(noRecapsUrl), {
    showRecap: false,
    onlyRecaps: false,
  });

  const recapOnlyStreams = parseStreailerStreams(
    [
      { name: '🎬 Trailer', title: 'Trailer', ytId: 'dQw4w9WgXcQ', behaviorHints: { bingeGroup: 'trailer' } },
      { name: '📝 Recap Season 1', title: 'S1 Recap', ytId: 'TK6qqQXL-YY', behaviorHints: { bingeGroup: 'recap' } },
    ],
    2,
    { showRecap: false, onlyRecaps: false }
  );
  assert.equal(recapOnlyStreams.recaps.length, 0);
  assert.equal(recapOnlyStreams.trailer?.key, 'dQw4w9WgXcQ');
});
