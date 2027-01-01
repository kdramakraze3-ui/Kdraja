import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatSeasonRecapBadge,
  formatSeasonRecapLabel,
  normalizeSeasonRecaps,
} from './seasonRecap';
import type { TrailerRecapInfo } from '../types/index';

test('normalizeSeasonRecaps filters invalid YouTube keys, deduplicates, and sorts newest prior season first', () => {
  const recaps: TrailerRecapInfo[] = [
    {
      key: 'TK6qqQXL-YY',
      name: 'Breaking Bad Season 1 Recap',
      site: 'YouTube',
      type: 'Recap',
      source: 'streailer',
      seasonNumber: 5,
      recapSeasonNumber: 1,
    },
    {
      key: 'bad!key',
      name: 'Broken Entry',
      site: 'YouTube',
      type: 'Recap',
    },
    {
      key: 'MNbBnClmouk',
      name: 'Breaking Bad Season 3 Recap',
      site: 'YouTube',
      type: 'Recap',
      source: 'streailer',
      seasonNumber: 5,
      recapSeasonNumber: 3,
    },
    {
      key: 'TK6qqQXL-YY',
      name: 'Duplicate S1 Recap',
      site: 'YouTube',
      type: 'Recap',
      recapSeasonNumber: 1,
    },
  ];

  const primary: TrailerRecapInfo = {
    key: '-OqSIy4n3fU',
    name: 'Breaking Bad Season 4 Recap',
    site: 'YouTube',
    type: 'Recap',
    source: 'streailer',
    seasonNumber: 5,
    recapSeasonNumber: 4,
  };

  const result = normalizeSeasonRecaps(recaps, primary);
  assert.equal(result.length, 3);
  assert.deepEqual(
    result.map(r => r.recapSeasonNumber),
    [4, 3, 1]
  );
  assert.equal(result[0].key, '-OqSIy4n3fU');
});

test('formatSeasonRecapLabel and formatSeasonRecapBadge format season numbers cleanly', () => {
  assert.equal(formatSeasonRecapLabel({ recapSeasonNumber: 3 }), 'S3 Recap');
  assert.equal(formatSeasonRecapLabel({ recapSeasonNumber: 0 }), 'Specials Recap');
  assert.equal(formatSeasonRecapLabel(null), 'Season Recap');

  assert.equal(formatSeasonRecapBadge({ recapSeasonNumber: 4 }), 'Season 4 Recap');
  assert.equal(formatSeasonRecapBadge({ recapSeasonNumber: 0 }), 'Specials Recap');
  assert.equal(formatSeasonRecapBadge({}), 'Season Recap');
});
