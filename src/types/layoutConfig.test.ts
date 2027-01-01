import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultHeroConfig,
  PageLayoutConfig,
  reconcilePageLayoutWithXperience
} from './layoutConfig.js';

function makeBaseLayout(rows: PageLayoutConfig['rows'], sig = 'sig-v1'): PageLayoutConfig {
  return {
    scopeKey: 'home',
    sourceSignature: sig,
    hero: createDefaultHeroConfig(),
    rows,
    updatedAt: '2026-01-01T00:00:00.000Z'
  };
}

describe('reconcilePageLayoutWithXperience', () => {
  it('strips Home AI recommendation catalogs & legacy recommendations row even when sourceSignature matches', () => {
    const persisted = makeBaseLayout([
      {
        id: 'home-continue-watching',
        kind: 'continue-watching',
        enabled: true,
        pinned: false,
        featured: false,
        displayTitle: 'Continue Watching',
        cardStyle: 'landscape',
        visibleCount: 20,
        density: 'comfortable'
      },
      {
        id: 'home-cat-ai',
        kind: 'xperience-catalog',
        enabled: true,
        pinned: false,
        featured: false,
        displayTitle: 'AI Recommendations — Movies',
        cardStyle: 'landscape',
        visibleCount: 20,
        density: 'comfortable',
        catalogSource: {
          type: 'movie',
          catalogId: 'aicat_list_284256',
          originalName: 'AI Recommendations'
        }
      },
      {
        id: 'home-cat-weekly',
        kind: 'xperience-catalog',
        enabled: true,
        pinned: false,
        featured: false,
        displayTitle: 'Trending Weekly — Movies',
        cardStyle: 'landscape',
        visibleCount: 20,
        density: 'comfortable',
        catalogSource: {
          type: 'movie',
          catalogId: 'aicat_streamservice_18930305',
          originalName: 'Trending Weekly'
        }
      },
      {
        id: 'home-recommendations',
        kind: 'recommendations',
        enabled: true,
        pinned: false,
        featured: false,
        displayTitle: 'Recommended For You',
        cardStyle: 'landscape',
        visibleCount: 16,
        density: 'comfortable'
      }
    ]);

    const xperienceDefault = makeBaseLayout([
      ...persisted.rows.filter(r => r.id !== 'home-cat-ai' && r.id !== 'home-recommendations'),
      {
        id: 'home-watch-next',
        kind: 'watch-next',
        enabled: true,
        pinned: false,
        featured: false,
        displayTitle: 'Watch Next',
        cardStyle: 'landscape',
        visibleCount: 20,
        density: 'comfortable'
      }
    ]);

    const result = reconcilePageLayoutWithXperience(persisted, xperienceDefault);
    assert.equal(
      result.rows.some(r => r.kind === 'recommendations'),
      false,
      'Recommended For You should be removed from Home'
    );
    assert.equal(
      result.rows.some(r => r.catalogSource?.catalogId === 'aicat_list_284256'),
      false,
      'AI Recommendations should be removed from Home'
    );
    assert.equal(
      result.rows.some(r => r.catalogSource?.catalogId === 'aicat_streamservice_18930305'),
      true,
      'Weekly chart stays on Home'
    );
    assert.equal(
      result.rows.some(r => r.kind === 'watch-next'),
      true,
      'Watch Next row should be ensured'
    );
  });
});
