import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMonthGrid,
  bucketScheduleByDate,
  computeLibraryStatusCounts,
  filterAndSortLibraryItems,
  filterScheduleItems,
  getWatchStatusLabel,
  isSeasonPremiereItem,
  isValidProfilePin,
  isValidWatchStatus,
  moveItemByDelta,
  normalizeAirDateKey,
  reorderItemsById,
  shouldPromptStillWatching
} from './nuvioFeatures.js';
import type { AiringScheduleItem, NormalizedMediaStub, TrackingRecord } from '../types/index.js';

function makeStub(id: string, title: string, mediaType: 'movie' | 'tv', year: number, genres: string[], rating = 8): NormalizedMediaStub {
  return {
    id,
    title,
    mediaType,
    year,
    genres,
    voteAverage: rating,
    posterUrl: '',
    backdropUrl: ''
  };
}

function makeTrack(mediaId: string, status: TrackingRecord['status'], updatedAt: string): TrackingRecord {
  return {
    id: `t-${mediaId}`,
    profileId: 'p1',
    mediaId,
    mediaType: 'tv',
    title: mediaId,
    posterUrl: '',
    backdropUrl: '',
    genres: [],
    status,
    favorite: false,
    watchedEpisodes: [],
    updatedAt,
    createdAt: updatedAt
  };
}

function makeScheduleItem(
  id: string,
  title: string,
  airDate: string,
  extra: Partial<AiringScheduleItem> = {}
): AiringScheduleItem {
  return {
    id,
    tmdbId: 1,
    title,
    mediaType: 'tv',
    posterUrl: '',
    backdropUrl: '',
    voteAverage: 8.2,
    overview: '',
    airDate,
    ...extra
  };
}

test('library status validation, counts, and multi-filter sorting work accurately', () => {
  assert.equal(isValidWatchStatus('on_hold'), true);
  assert.equal(isValidWatchStatus('dropped'), true);
  assert.equal(isValidWatchStatus('invalid_status'), false);
  assert.equal(getWatchStatusLabel('on_hold'), 'On Hold');
  assert.equal(getWatchStatusLabel('watched'), 'Completed');

  const items = [
    makeStub('a', 'Alpha Show', 'tv', 2026, ['Drama'], 8.5),
    makeStub('b', 'Beta Film', 'movie', 2025, ['Sci-Fi'], 9.1),
    makeStub('c', 'Gamma Show', 'tv', 2026, ['Anime'], 7.4),
    makeStub('d', 'Delta Show', 'tv', 2024, ['Drama'], 8.0),
    makeStub('e', 'Epsilon Film', 'movie', 2026, ['Drama'], 6.5)
  ];

  const map: Record<string, TrackingRecord> = {
    a: makeTrack('a', 'watching', '2026-12-20T00:00:00Z'),
    b: makeTrack('b', 'plan_to_watch', '2026-12-25T00:00:00Z'),
    c: makeTrack('c', 'on_hold', '2026-12-22T00:00:00Z'),
    d: makeTrack('d', 'watched', '2026-12-10T00:00:00Z'),
    e: makeTrack('e', 'dropped', '2026-12-15T00:00:00Z')
  };

  const counts = computeLibraryStatusCounts(items, map);
  assert.deepEqual(counts, {
    all: 5,
    watching: 1,
    plan_to_watch: 1,
    on_hold: 1,
    watched: 1,
    dropped: 1
  });

  const onHoldOnly = filterAndSortLibraryItems(items, map, {
    statusTab: 'on_hold',
    format: 'all',
    genre: 'All',
    year: 'All',
    searchQuery: '',
    sortBy: 'date'
  });
  assert.deepEqual(onHoldOnly.map(i => i.id), ['c']);

  const tv2026Drama = filterAndSortLibraryItems(items, map, {
    statusTab: 'all',
    format: 'tv',
    genre: 'Drama',
    year: '2026',
    searchQuery: 'alp',
    sortBy: 'rating'
  });
  assert.deepEqual(tv2026Drama.map(i => i.id), ['a']);
});

test('calendar month grid, date bucketing, season premieres, and hide on_hold/dropped filter', () => {
  const grid = buildMonthGrid(2026, 11, '2026-12-31'); // December 2026
  assert.equal(grid.length, 42);
  const todayCell = grid.find(c => c.dateKey === '2026-12-31');
  assert.ok(todayCell);
  assert.equal(todayCell.isToday, true);
  assert.equal(todayCell.inCurrentMonth, true);

  assert.equal(normalizeAirDateKey('2026-12-31T18:30:00Z'), '2026-12-31');
  assert.equal(normalizeAirDateKey('not-a-date'), null);

  const sched = [
    makeScheduleItem('s1', 'Paused Show', '2026-12-31', { seasonNumber: 2, episodeNumber: 1, isAnime: true }),
    makeScheduleItem('s2', 'Dropped Show', '2026-12-29', { isKdrama: true }),
    makeScheduleItem('s3', 'Active Show', '2026-12-30', { seasonNumber: 1, episodeNumber: 4, isAnime: true })
  ];
  assert.equal(isSeasonPremiereItem(sched[0]), true);
  assert.equal(isSeasonPremiereItem(sched[2]), false);

  const buckets = bucketScheduleByDate(sched);
  assert.equal(buckets.get('2026-12-31')?.length, 1);

  const trackMap: Record<string, TrackingRecord> = {
    s1: makeTrack('s1', 'on_hold', '2026-12-01T00:00:00Z'),
    s2: makeTrack('s2', 'dropped', '2026-12-01T00:00:00Z'),
    s3: makeTrack('s3', 'watching', '2026-12-01T00:00:00Z')
  };

  const visible = filterScheduleItems(sched, {
    activeFilter: 'all',
    searchQuery: '',
    hidePausedOrDropped: true,
    trackingMap: trackMap
  });
  assert.deepEqual(visible.map(i => i.id), ['s3']);

  const allShown = filterScheduleItems(sched, {
    activeFilter: 'all',
    searchQuery: '',
    hidePausedOrDropped: false,
    trackingMap: trackMap
  });
  assert.deepEqual(allShown.map(i => i.id), ['s2', 's3', 's1']);
});

test('safe addon reordering never drops or duplicates items and moves by delta cleanly', () => {
  const addons = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(reorderItemsById(addons, ['c', 'c', 'missing', 'a']).map(x => x.id), ['c', 'a', 'b']);
  assert.deepEqual(moveItemByDelta(addons, 'b', -1).map(x => x.id), ['b', 'a', 'c']);
  assert.deepEqual(moveItemByDelta(addons, 'a', -1).map(x => x.id), ['a', 'b', 'c']);
  assert.deepEqual(moveItemByDelta(addons, 'c', 1).map(x => x.id), ['a', 'b', 'c']);
});

test('profile PIN validation and still-watching binge threshold behave properly', () => {
  assert.equal(isValidProfilePin('1234'), true);
  assert.equal(isValidProfilePin('0000'), true);
  assert.equal(isValidProfilePin('123'), false);
  assert.equal(isValidProfilePin('abcd'), false);
  assert.equal(isValidProfilePin('12345'), false);

  assert.equal(shouldPromptStillWatching(5, 0), false);
  assert.equal(shouldPromptStillWatching(1, 2), false);
  assert.equal(shouldPromptStillWatching(2, 2), true);
  assert.equal(shouldPromptStillWatching(4, 3), true);
});
