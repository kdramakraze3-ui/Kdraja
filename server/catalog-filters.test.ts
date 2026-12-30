import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countActiveCatalogFilters,
  DEFAULT_CATALOG_FILTERS,
  extractCatalogFilterOptions,
  filterCatalogItems,
} from '../src/utils/catalogFilters.ts';
import type { NormalizedMediaStub, TrackingRecord } from '../src/types/index.ts';

const SAMPLE_ITEMS: NormalizedMediaStub[] = [
  {
    id: 'tmdb-tv-1',
    title: 'When Life Gives You Tangerines',
    mediaType: 'tv',
    year: 2025,
    voteAverage: 8.9,
    posterUrl: '/p1.jpg',
    backdropUrl: '/b1.jpg',
    genres: ['Romance', 'Drama'],
    tagline: 'Netflix',
  },
  {
    id: 'tmdb-movie-2',
    title: 'Parasite',
    mediaType: 'movie',
    year: 2019,
    voteAverage: 8.5,
    posterUrl: '/p2.jpg',
    backdropUrl: '/b2.jpg',
    genres: ['Thriller', 'Drama'],
  },
  {
    id: 'tmdb-tv-3',
    title: 'Old Classic Drama',
    mediaType: 'tv',
    year: 2007,
    voteAverage: 6.4,
    posterUrl: '/p3.jpg',
    backdropUrl: '/b3.jpg',
    genres: ['Comedy'],
  },
];

const TRACKING_MAP: Record<string, TrackingRecord> = {
  'tmdb-movie-2': {
    id: 'tr-1',
    profileId: 'default',
    mediaId: 'tmdb-movie-2',
    mediaType: 'movie',
    title: 'Parasite',
    posterUrl: '/p2.jpg',
    backdropUrl: '/b2.jpg',
    genres: ['Thriller', 'Drama'],
    status: 'watched',
    favorite: false,
    progressPercent: 100,
    watchedEpisodes: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  'tmdb-tv-1': {
    id: 'tr-2',
    profileId: 'default',
    mediaId: 'tmdb-tv-1',
    mediaType: 'tv',
    title: 'When Life Gives You Tangerines',
    posterUrl: '/p1.jpg',
    backdropUrl: '/b1.jpg',
    genres: ['Romance', 'Drama'],
    status: 'plan_to_watch',
    favorite: true,
    progressPercent: 0,
    watchedEpisodes: [],
    createdAt: '2026-01-02T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
  },
};

test('extractCatalogFilterOptions extracts unique formats, genres, and descending years', () => {
  const opts = extractCatalogFilterOptions(SAMPLE_ITEMS);
  assert.deepEqual(opts.formats, ['tv', 'movie']);
  assert.deepEqual(opts.genres, ['Comedy', 'Drama', 'Romance', 'Thriller']);
  assert.deepEqual(opts.years, [2025, 2019, 2007]);
  assert.equal(opts.hasRatings, true);
});

test('filterCatalogItems filters by format, genre, minRating, yearRange, watchStatus, and query', () => {
  const byMovie = filterCatalogItems(SAMPLE_ITEMS, { ...DEFAULT_CATALOG_FILTERS, format: 'movie' });
  assert.deepEqual(byMovie.map(i => i.id), ['tmdb-movie-2']);

  const byGenre = filterCatalogItems(SAMPLE_ITEMS, { ...DEFAULT_CATALOG_FILTERS, genre: 'Romance' });
  assert.deepEqual(byGenre.map(i => i.id), ['tmdb-tv-1']);

  const byRating = filterCatalogItems(SAMPLE_ITEMS, { ...DEFAULT_CATALOG_FILTERS, minRating: 8.0 });
  assert.deepEqual(byRating.map(i => i.id), ['tmdb-tv-1', 'tmdb-movie-2']);

  const byDecade = filterCatalogItems(SAMPLE_ITEMS, { ...DEFAULT_CATALOG_FILTERS, yearFilter: '2010s' });
  assert.deepEqual(byDecade.map(i => i.id), ['tmdb-movie-2']);

  const byClassic = filterCatalogItems(SAMPLE_ITEMS, { ...DEFAULT_CATALOG_FILTERS, yearFilter: 'classic' });
  assert.deepEqual(byClassic.map(i => i.id), ['tmdb-tv-3']);

  const byExactYear = filterCatalogItems(SAMPLE_ITEMS, { ...DEFAULT_CATALOG_FILTERS, yearFilter: '2025' });
  assert.deepEqual(byExactYear.map(i => i.id), ['tmdb-tv-1']);

  const byWatched = filterCatalogItems(SAMPLE_ITEMS, { ...DEFAULT_CATALOG_FILTERS, watchStatus: 'watched' }, TRACKING_MAP);
  assert.deepEqual(byWatched.map(i => i.id), ['tmdb-movie-2']);

  const byWatchlist = filterCatalogItems(SAMPLE_ITEMS, { ...DEFAULT_CATALOG_FILTERS, watchStatus: 'watchlist' }, TRACKING_MAP);
  assert.deepEqual(byWatchlist.map(i => i.id), ['tmdb-tv-1']);

  const byUnwatched = filterCatalogItems(SAMPLE_ITEMS, { ...DEFAULT_CATALOG_FILTERS, watchStatus: 'unwatched' }, TRACKING_MAP);
  assert.deepEqual(byUnwatched.map(i => i.id), ['tmdb-tv-1', 'tmdb-tv-3']);

  const byQuery = filterCatalogItems(SAMPLE_ITEMS, { ...DEFAULT_CATALOG_FILTERS, query: 'netflix' });
  assert.deepEqual(byQuery.map(i => i.id), ['tmdb-tv-1']);
});

test('filterCatalogItems skips client genre match when skipGenreCheck is true (server-filtered)', () => {
  const res = filterCatalogItems(
    SAMPLE_ITEMS,
    { ...DEFAULT_CATALOG_FILTERS, genre: 'Sci-fi' },
    {},
    { skipGenreCheck: true }
  );
  assert.equal(res.length, 3);
});

test('countActiveCatalogFilters tallies non-default filters accurately', () => {
  assert.equal(countActiveCatalogFilters(DEFAULT_CATALOG_FILTERS), 0);
  assert.equal(
    countActiveCatalogFilters({
      query: 'tangerines',
      format: 'tv',
      genre: 'Romance',
      minRating: 8,
      yearFilter: '2025',
      watchStatus: 'watchlist',
    }),
    6
  );
});
