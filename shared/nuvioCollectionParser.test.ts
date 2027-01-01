import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCustomCatalogId,
  convertCollectionsToXperienceGroups,
  parseCustomCatalogId,
  parseNuvioCollectionJson
} from './nuvioCollectionParser';

test('parses the attached Nuvio custom collection export completely and accurately', () => {
  const filePath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/nuvio_custom_collection_2027-01-01_0ac7ecde.json'
  );
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const result = parseNuvioCollectionJson(raw);

  assert.equal(result.stats.totalCollections, 23);
  assert.equal(result.stats.totalFolders, 851);
  assert.equal(result.stats.totalSources, 3583);
  assert.equal(result.stats.byProvider.tmdb, 3217);
  assert.equal(result.stats.byProvider.trakt, 320);
  assert.equal(result.stats.byProvider.addon, 46);
  assert.equal(result.stats.byMediaType.ALL, 1);

  const spotlight = result.collections.find(c => c.id === 'collection-SPOTLIGHTS');
  assert.ok(spotlight);
  assert.equal(spotlight.name, 'Spotlight');
  assert.equal(spotlight.folders.length, 8);
  assert.equal(spotlight.folders[0].id, 'folder-SPOTHEAD');
  assert.equal(spotlight.folders[0].sources[0].id, 'src-SPOTHEAD-1');
  assert.equal(spotlight.folders[0].coverImageUrl, 'https://art.kaptain.stream/spotlights/the-headliner/live/cover.png');

  const themes = result.collections.find(c => c.id === 'collection-THEMES01');
  assert.ok(themes);
  assert.equal(themes.name, 'Themes & Subgenres');
  assert.equal(themes.folders.length, 25);

  const worlds = result.collections.find(c => c.id === 'collection-WORLDS01');
  assert.ok(worlds);
  assert.equal(worlds.name, 'Settings & Worlds');
  assert.equal(worlds.folders.length, 17);

  const horror = result.collections.find(c => c.id === 'collection-HORROR01');
  assert.ok(horror);
  assert.equal(horror.name, 'Horror Vault');
  assert.equal(horror.folders.length, 20);
  assert.equal(horror.folders[0].sources[0].tmdbSourceType, 'DISCOVER');
  assert.equal(horror.folders[0].sources[0].filters?.withGenres, '27');

  const discover = result.collections.find(c => c.id === 'collection-UGED6TEZ');
  assert.ok(discover);
  const forYou = discover.folders.find(f => f.id === 'folder-25429024');
  assert.ok(forYou);
  assert.equal(forYou.sources.length, 7);
  assert.equal(forYou.sources[0].provider, 'addon');
  assert.equal(forYou.sources[0].addonId, 'aio-metadata');
  assert.equal(forYou.sources[0].catalogId, 'trakt.recommendations.movies');
});

test('handles wrapped { collections } object, catalogSources fallback, and invalid payloads', () => {
  const wrapped = {
    collections: [
      {
        id: 'col-custom',
        title: 'My Custom Hub',
        folders: [
          {
            id: 'folder-abc',
            title: 'Sci-Fi Picks',
            coverImageUrl: 'https://example.com/cover.png',
            catalogSources: [
              {
                type: 'series',
                addonId: 'aio-metadata',
                catalogId: 'flixpatrol.netflix.us.series'
              }
            ]
          }
        ]
      }
    ]
  };

  const parsed = parseNuvioCollectionJson(JSON.stringify(wrapped));
  assert.equal(parsed.collections.length, 1);
  assert.equal(parsed.collections[0].slug, 'my-custom-hub');
  assert.equal(parsed.collections[0].folders[0].sources.length, 1);
  assert.equal(parsed.collections[0].folders[0].sources[0].provider, 'addon');
  assert.equal(parsed.collections[0].folders[0].sources[0].mediaType, 'TV');
  assert.equal(parsed.collections[0].folders[0].sources[0].id, 'src-abc-1');

  assert.throws(() => parseNuvioCollectionJson('{bad json'), /Invalid Nuvio collection JSON/);
  assert.throws(() => parseNuvioCollectionJson([]), /0 collections/);
  assert.throws(() => parseNuvioCollectionJson({ foo: 'bar' }), /Invalid Nuvio collection JSON format/);
});

test('converts parsed collections into Xperience groups and round-trips custom catalog IDs', () => {
  const filePath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/nuvio_custom_collection_2027-01-01_0ac7ecde.json'
  );
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const { collections } = parseNuvioCollectionJson(raw);
  const groups = convertCollectionsToXperienceGroups(collections);

  assert.equal(groups.length, 23);
  assert.equal(groups.reduce((acc, g) => acc + g.folderCount, 0), 851);
  assert.equal(groups.reduce((acc, g) => acc + g.sourceCount, 0), 3583);

  const sampleCatId = groups[0].folders[0].sources[0].catalogId;
  const parsedId = parseCustomCatalogId(sampleCatId);
  assert.deepEqual(parsedId, {
    collectionId: 'collection-SPOTLIGHTS',
    folderId: 'folder-SPOTHEAD',
    sourceId: 'src-SPOTHEAD-1'
  });

  assert.equal(
    buildCustomCatalogId('a::1', 'b', 'c'),
    'custom::a%3A%3A1::b::c'
  );
  assert.deepEqual(parseCustomCatalogId('custom::a%3A%3A1::b::c'), {
    collectionId: 'a::1',
    folderId: 'b',
    sourceId: 'c'
  });
  assert.equal(parseCustomCatalogId('genre_horror_movies'), null);
});
