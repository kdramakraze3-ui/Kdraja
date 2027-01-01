import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BINGECAT_DEFAULT_PROFILE_ID,
  buildBingecatHistoryPayload,
  buildBingecatHistoryUrl,
  extractBingecatIds,
  shouldSyncToBingecat,
} from './bingecat.ts';

test('extracts TMDB and IMDb IDs cleanly', () => {
  assert.deepEqual(extractBingecatIds('tmdb-movie-693134'), { tmdb: 693134 });
  assert.deepEqual(extractBingecatIds('tmdb-tv-1396', 'tt0903747'), { tmdb: 1396, imdb: 'tt0903747' });
  assert.deepEqual(extractBingecatIds('tt15239678'), { imdb: 'tt15239678' });
  assert.deepEqual(extractBingecatIds('unknown-id'), {});
});

test('builds strict OpenAPI-compatible HistoryBatch payloads', () => {
  const watchedAt = '2026-12-31T23:00:00.000Z';
  const movie = buildBingecatHistoryPayload({
    mediaId: 'tmdb-movie-693134',
    title: 'Dune: Part Two',
    mediaType: 'movie',
    watchedAt,
  });
  assert.deepEqual(movie, {
    movies: [{ ids: { tmdb: 693134 }, watched_at: watchedAt }],
  });

  const tv = buildBingecatHistoryPayload({
    mediaId: 'tmdb-tv-1396',
    title: 'Breaking Bad',
    mediaType: 'tv',
    seasonNumber: 2,
    episodeNumber: 5,
    watchedAt,
  });
  assert.deepEqual(tv, {
    shows: [
      {
        ids: { tmdb: 1396 },
        seasons: [{ number: 2, episodes: [{ number: 5, watched_at: watchedAt }] }],
      },
    ],
  });

  assert.equal(buildBingecatHistoryPayload({ mediaId: 'no-id', title: 'Missing' }), null);
});

test('gates history sync to completed plays and builds profile URLs', () => {
  assert.equal(shouldSyncToBingecat({ action: 'start', progress: 10 }), false);
  assert.equal(shouldSyncToBingecat({ action: 'pause', progress: 45 }), false);
  assert.equal(shouldSyncToBingecat({ action: 'watching', progress: 79 }), false);
  assert.equal(shouldSyncToBingecat({ action: 'watching', progress: 80 }), true);
  assert.equal(shouldSyncToBingecat({ action: 'stop', progress: 20 }), true);

  assert.equal(
    buildBingecatHistoryUrl(BINGECAT_DEFAULT_PROFILE_ID),
    'https://bingecat.com/api/v1/profiles/50312/sync/history'
  );
  assert.equal(buildBingecatHistoryUrl(''), 'https://bingecat.com/api/v1/sync/history');
});
