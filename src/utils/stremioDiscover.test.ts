import test from 'node:test';
import assert from 'node:assert/strict';
import { InstalledAddon } from '../types/index.js';
import {
  buildInitialExtraValues,
  collectBrowseableStremioCatalogs,
  getRequiredExtraKeys,
  getStremioAddonOptions,
  getStremioTypeOptions,
  mergeUniqueMediaStubs,
  normalizeStremioCatalogItem,
  pickDefaultStremioCatalog,
  pickDefaultStremioType
} from './stremioDiscover.js';
import { buildStremioExtraSegment } from './asianHubCatalogs.js';
import { buildPosterFromPattern } from './posterPattern.js';

const MOCK_ADDONS: InstalledAddon[] = [
  {
    id: 'com.example.xperience',
    manifestUrl: 'https://xperience-app.com/manifest.json',
    enabled: true,
    installedAt: '2026-01-01T00:00:00Z',
    manifest: {
      id: 'com.example.xperience',
      name: 'Xperience',
      version: '1.0.0',
      description: 'Unified catalog',
      resources: ['catalog'],
      types: ['movie', 'series'],
      catalogs: [
        {
          id: 'discover_all_movies',
          name: 'Movies',
          type: 'movie',
          extra: [
            { name: 'genre', isRequired: true, options: ['None', 'Action', 'Drama'] },
            { name: 'skip', isRequired: false }
          ]
        },
        {
          id: 'trending_movies',
          name: 'Trending Daily',
          type: 'movie',
          extra: [
            { name: 'genre', isRequired: false, options: ['Drama', 'Action'] },
            { name: 'skip', isRequired: false }
          ]
        }
      ]
    }
  },
  {
    id: 'community.yukistreams',
    manifestUrl: 'https://stremio.yukistreams.xyz/manifest.json',
    enabled: true,
    installedAt: '2026-01-01T00:00:00Z',
    manifest: {
      id: 'community.yukistreams',
      name: 'Yukistreams',
      version: '1.0.0',
      description: 'Anime & Asian catalogs',
      resources: ['catalog'],
      types: ['anime', 'series'],
      catalogs: [
        {
          id: 'ys-v3-anime-search',
          name: 'YS Search Anime',
          type: 'anime',
          extra: [{ name: 'search', isRequired: true }]
        },
        {
          id: 'ys-v3-anime-seasonal',
          name: 'YS Anime Season',
          type: 'anime',
          extra: [
            { name: 'skip', isRequired: false },
            { name: 'genre', isRequired: false, options: ['Action', 'Comedy'] },
            { name: 'year', isRequired: false, options: ['2026', '2025'] },
            { name: 'season', isRequired: false, options: ['Current', 'Winter'] }
          ]
        }
      ]
    }
  },
  {
    id: 'disabled.addon',
    manifestUrl: 'https://disabled.example/manifest.json',
    enabled: false,
    installedAt: '2026-01-01T00:00:00Z',
    manifest: {
      id: 'disabled.addon',
      name: 'Disabled Addon',
      version: '1.0.0',
      description: 'Disabled',
      resources: ['catalog'],
      types: ['movie'],
      catalogs: [{ id: 'hidden', name: 'Hidden', type: 'movie' }]
    }
  }
];

test('collectBrowseableStremioCatalogs skips disabled addons and search-only catalogs by default', () => {
  const catalogs = collectBrowseableStremioCatalogs(MOCK_ADDONS);
  assert.equal(catalogs.length, 3);
  assert.ok(!catalogs.some(c => c.addonId === 'disabled.addon'));
  assert.ok(!catalogs.some(c => c.id === 'ys-v3-anime-search'));

  const seasonal = catalogs.find(c => c.id === 'ys-v3-anime-seasonal');
  assert.ok(seasonal);
  assert.deepEqual(
    seasonal.filterExtras.map(e => e.name),
    ['genre', 'year', 'season']
  );
});

test('type, addon, catalog defaults and required extra values follow Stremio protocol', () => {
  const catalogs = collectBrowseableStremioCatalogs(MOCK_ADDONS);
  const typeOptions = getStremioTypeOptions(catalogs);
  assert.deepEqual(
    typeOptions.map(t => t.type),
    ['movie', 'anime']
  );

  assert.equal(pickDefaultStremioType(typeOptions), 'movie');
  assert.equal(pickDefaultStremioType(typeOptions, 'anime'), 'anime');

  const addonOptions = getStremioAddonOptions(catalogs, 'movie');
  assert.deepEqual(addonOptions, [
    { addonId: 'com.example.xperience', addonName: 'Xperience', catalogCount: 2 }
  ]);

  // Prefers non-required-extra catalog when no explicit catalog is selected
  const defaultMovieCat = pickDefaultStremioCatalog(catalogs, 'movie');
  assert.equal(defaultMovieCat?.id, 'trending_movies');
  assert.deepEqual(buildInitialExtraValues(defaultMovieCat), { genre: '' });
  assert.deepEqual(getRequiredExtraKeys(defaultMovieCat), []);

  // Explicitly selecting a catalog with required extra pre-populates its first option
  const requiredCat = pickDefaultStremioCatalog(catalogs, 'movie', 'com.example.xperience', 'discover_all_movies');
  assert.equal(requiredCat?.id, 'discover_all_movies');
  assert.deepEqual(buildInitialExtraValues(requiredCat), { genre: 'None' });
  assert.deepEqual(getRequiredExtraKeys(requiredCat), ['genre']);

  // Deep-linking with catalog ID alone (without addon ID) still matches the catalog
  const deepLinkedSeasonal = pickDefaultStremioCatalog(catalogs, 'anime', undefined, 'ys-v3-anime-seasonal');
  assert.equal(deepLinkedSeasonal?.id, 'ys-v3-anime-seasonal');
  assert.equal(deepLinkedSeasonal?.addonId, 'community.yukistreams');
});

test('normalizeStremioCatalogItem maps Stremio meta fields and deduplicates pages cleanly', () => {
  const itemA = normalizeStremioCatalogItem(
    {
      id: 'tt0944947',
      type: 'series',
      name: 'Game of Thrones (2011)',
      poster: 'https://images.metahub.space/poster/medium/tt0944947/img',
      imdbRating: '9.2',
      genres: ['Drama', 'Fantasy']
    },
    'series'
  );
  assert.ok(itemA);
  assert.equal(itemA.id, 'tt0944947');
  assert.equal(itemA.imdbId, 'tt0944947');
  assert.equal(itemA.title, 'Game of Thrones');
  assert.equal(itemA.year, 2011);
  assert.equal(itemA.voteAverage, 9.2);
  assert.equal(itemA.mediaType, 'tv');

  const itemB = normalizeStremioCatalogItem(
    {
      id: 'tmdb:550',
      type: 'movie',
      name: 'Fight Club',
      releaseInfo: '1999',
      imdbRating: 8.8
    },
    'movie'
  );
  assert.ok(itemB);
  assert.equal(itemB.tmdbId, 550);
  assert.equal(itemB.year, 1999);
  assert.equal(itemB.mediaType, 'movie');

  const merged = mergeUniqueMediaStubs([itemA], [itemA, itemB]);
  assert.equal(merged.addedCount, 1);
  assert.equal(merged.items.length, 2);
});

test('buildStremioExtraSegment encodes arbitrary extras, search, skip, and required None', () => {
  assert.equal(
    buildStremioExtraSegment({
      genre: 'None',
      requiredKeys: ['genre'],
      skip: 50
    }),
    '/genre=None&skip=50'
  );

  assert.equal(
    buildStremioExtraSegment({
      genre: 'All',
      extras: { sort: 'Rating Descending', year: '2025' },
      skip: 20
    }),
    '/sort=Rating%20Descending&year=2025&skip=20'
  );
});

test('buildPosterFromPattern leaves non-TMDB addon IDs intact instead of treating them as TMDB numeric IDs', () => {
  const pictoriumPattern = 'https://pictorium.elfhosted.com/api/poster/{type}/{tmdb_id|imdb_id|id}?shape=landscape';
  assert.equal(
    buildPosterFromPattern(pictoriumPattern, { id: 'kitsu:50024', mediaType: 'tv' }, 'landscape'),
    null
  );
  assert.equal(
    buildPosterFromPattern(pictoriumPattern, { id: 'tmdb:550', mediaType: 'movie' }, 'landscape'),
    'https://pictorium.elfhosted.com/api/poster/movie/550?shape=landscape'
  );
});
