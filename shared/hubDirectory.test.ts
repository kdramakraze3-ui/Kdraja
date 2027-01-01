import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseNuvioCollectionJson } from './nuvioCollectionParser.js';
import {
  CURATED_HUB_DEFINITIONS,
  DIRECT_HUB_SLUGS,
  findHubDefinition,
  resolveDirectHubId,
  slugifyHubName
} from './hubDirectory.js';

const IMPORTED_JSON_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/nuvio_custom_collection_2027-01-01_0ac7ecde.json'
);

test('Every collection in imported Nuvio bundle resolves to a dedicated Hub without Xperience copy', () => {
  const raw = JSON.parse(fs.readFileSync(IMPORTED_JSON_PATH, 'utf8'));
  const parsed = parseNuvioCollectionJson(raw);
  const collections = parsed.collections;

  assert.equal(collections.length, 23);

  for (const col of collections) {
    const byId = findHubDefinition(col.id);
    assert.ok(byId, `Expected hub definition for ${col.id} (${col.name})`);
    assert.ok(byId.route.startsWith('/'), `Expected valid route for ${col.id}`);
    assert.ok(
      !/xperience/i.test(`${byId.name} ${byId.badge} ${byId.subtitle} ${byId.description}`),
      `Hub definition ${byId.id} should not contain Xperience branding`
    );
  }
});

test('Anime collection maps cleanly to Anime Hub (/anime) and direct aliases resolve', () => {
  const animeHub = findHubDefinition('anime');
  assert.ok(animeHub);
  assert.equal(animeHub.collectionId, 'collection-b530d60c');
  assert.equal(animeHub.name, 'Anime Hub');
  assert.equal(animeHub.route, '/anime');
  assert.equal(findHubDefinition('collection-b530d60c')?.id, 'anime');
  assert.equal(findHubDefinition('horror')?.id, 'horror-vault');
  assert.equal(findHubDefinition('ott')?.id, 'streaming-services');
  assert.equal(resolveDirectHubId('ott'), 'streaming-services');
  assert.equal(resolveDirectHubId('genre'), 'genres');
  assert.ok(DIRECT_HUB_SLUGS.has('anime'));
  assert.ok(DIRECT_HUB_SLUGS.has('horror-vault'));
  assert.equal(slugifyHubName('Moods & Vibes'), 'moods-and-vibes');
  assert.equal(CURATED_HUB_DEFINITIONS.length, 23);
});
