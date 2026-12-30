import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ASIAN_COUNTRIES,
  ASIAN_DRAMA_ADDON_ID,
  ASIAN_OVERVIEW_CATALOGS,
  ASIAN_SERIES_GENRES,
  ASIAN_MOVIE_GENRES,
  buildAsianDramaManifestCatalogs,
  buildStremioExtraSegment,
  findAsianCatalogMeta,
  getAsianCountryConfig,
  normalizeAsianAddonMeta
} from '../src/utils/asianHubCatalogs';

test('defines all 7 countries separated with 7 catalogs each (49 country + 2 overview + 2 search = 53 total)', () => {
  assert.equal(ASIAN_DRAMA_ADDON_ID, 'com.putrinaqibah.asian-drama');
  assert.deepEqual(
    ASIAN_COUNTRIES.map(c => c.code),
    ['kr', 'chn', 'jp', 'th', 'tw', 'hk', 'ph']
  );

  for (const country of ASIAN_COUNTRIES) {
    assert.equal(country.catalogs.length, 7);
    const seriesIds = country.catalogs.filter(c => c.type === 'series').map(c => c.id);
    const movieIds = country.catalogs.filter(c => c.type === 'movie').map(c => c.id);
    assert.deepEqual(seriesIds, [
      `${country.code}-airing`,
      `${country.code}-popular`,
      `${country.code}-new`,
      `${country.code}-upcoming`
    ]);
    assert.deepEqual(movieIds, [
      `${country.code}-movie-popular`,
      `${country.code}-movie-new`,
      `${country.code}-movie-upcoming`
    ]);
  }

  assert.equal(ASIAN_OVERVIEW_CATALOGS.length, 2);
  const manifestCatalogs = buildAsianDramaManifestCatalogs();
  assert.equal(manifestCatalogs.length, 53);
  assert.equal(manifestCatalogs.filter(c => c.id.startsWith('search-')).length, 2);
});

test('resolves country aliases and catalog descriptors accurately', () => {
  assert.equal(getAsianCountryConfig('kr')?.name, 'South Korea');
  assert.equal(getAsianCountryConfig('korea')?.code, 'kr');
  assert.equal(getAsianCountryConfig('china')?.code, 'chn');
  assert.equal(getAsianCountryConfig('hong-kong')?.code, 'hk');
  assert.equal(getAsianCountryConfig('unknown'), null);

  const krAiring = findAsianCatalogMeta('series', 'kr-airing');
  assert.equal(krAiring.country?.code, 'kr');
  assert.equal(krAiring.catalog?.supportsGenre, true);
  assert.equal(krAiring.catalog?.genres?.length, ASIAN_SERIES_GENRES.length);

  const jpMovies = findAsianCatalogMeta('movie', 'jp-movie-popular');
  assert.equal(jpMovies.country?.code, 'jp');
  assert.equal(jpMovies.catalog?.supportsGenre, true);
  assert.equal(jpMovies.catalog?.genres?.length, ASIAN_MOVIE_GENRES.length);

  const trending = findAsianCatalogMeta('series', 'mdl-trending');
  assert.equal(trending.country, null);
  assert.equal(trending.catalog?.id, 'mdl-trending');
});

test('builds Stremio catalog extra path segments cleanly', () => {
  assert.equal(buildStremioExtraSegment(), '');
  assert.equal(buildStremioExtraSegment({ genre: 'All', skip: 0 }), '');
  assert.equal(buildStremioExtraSegment({ genre: 'Romance' }), '/genre=Romance');
  assert.equal(buildStremioExtraSegment({ skip: 20 }), '/skip=20');
  assert.equal(buildStremioExtraSegment({ genre: 'Sci-fi', skip: 40 }), '/genre=Sci-fi&skip=40');
  assert.equal(buildStremioExtraSegment({ search: 'goblin', skip: 20 }), '/search=goblin&skip=20');
});

test('normalizes Stremio Asian Drama meta payloads into pineapple NormalizedMediaStub objects', () => {
  const normalized = normalizeAsianAddonMeta(
    {
      id: 'tt35685457',
      type: 'series',
      name: 'Tantara',
      poster: 'https://postersplus.elfhosted.com/p/clean_notch/series/256726.jpg?shape=poster',
      landscapePoster: 'https://postersplus.elfhosted.com/p/clean_notch/series/256726.jpg?shape=landscape',
      logo: 'https://image.tmdb.org/t/p/w500/logo.png',
      background: 'https://image.tmdb.org/t/p/original/bg.jpg',
      description: '★ 8.3 · Netflix\n\nPost-war Korean music industry drama.',
      releaseInfo: '2026',
      genres: ['Drama', 'Music']
    },
    'tv'
  );

  assert.ok(normalized);
  assert.equal(normalized.id, 'tt35685457');
  assert.equal(normalized.imdbId, 'tt35685457');
  assert.equal(normalized.tmdbId, 256726);
  assert.equal(normalized.mediaType, 'tv');
  assert.equal(normalized.year, 2026);
  assert.equal(normalized.voteAverage, 8.3);
  assert.equal(normalized.tagline, 'Netflix');
  assert.equal(normalized.overview, 'Post-war Korean music industry drama.');
  assert.equal(normalized.backdropUrl, 'https://image.tmdb.org/t/p/original/bg.jpg');
  assert.equal(normalized.posterUrl, 'https://images.metahub.space/poster/medium/tt35685457/img');
  assert.equal(normalized.logoUrl, 'https://image.tmdb.org/t/p/w500/logo.png');

  const noImdbPictorium = normalizeAsianAddonMeta(
    {
      id: 'tmdb:284200',
      type: 'series',
      name: 'Liao Zhai',
      poster: 'https://pictorium.elfhosted.com/api/poster/series/284200?shape=portrait',
      landscapePoster: 'https://postersplus.elfhosted.com/p/clean_notch/series/284200.jpg?shape=landscape',
      background: 'https://image.tmdb.org/t/p/original/o8xpiyAPLeVZSRrjoi2YXAerLov.jpg'
    },
    'tv'
  );
  assert.ok(noImdbPictorium);
  assert.equal(noImdbPictorium.tmdbId, 284200);
  assert.equal(
    noImdbPictorium.backdropUrl,
    'https://image.tmdb.org/t/p/original/o8xpiyAPLeVZSRrjoi2YXAerLov.jpg'
  );
  assert.equal(
    noImdbPictorium.posterUrl,
    'https://image.tmdb.org/t/p/original/o8xpiyAPLeVZSRrjoi2YXAerLov.jpg'
  );

  const movieNormalized = normalizeAsianAddonMeta(
    {
      id: 'tmdb:6751668',
      type: 'movie',
      name: 'Parasite',
      poster: 'https://image.tmdb.org/t/p/w500/p.jpg',
      description: 'Social satire thriller.',
      releaseInfo: '2019'
    },
    'movie'
  );
  assert.ok(movieNormalized);
  assert.equal(movieNormalized.mediaType, 'movie');
  assert.equal(movieNormalized.tmdbId, 6751668);
  assert.equal(movieNormalized.year, 2019);
  assert.equal(movieNormalized.backdropUrl, 'https://image.tmdb.org/t/p/w500/p.jpg');
});
