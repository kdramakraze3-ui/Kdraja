import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatForYouCatalogTitle,
  getBingecatForYouSortOrder,
  isAiRecommendationCatalog,
  isBecauseYouWatchedCatalog
} from './bingecatUtils.js';

describe('bingecatUtils', () => {
  it('routes AI recommendation catalogs off Home and into For You while preserving weekly charts', () => {
    assert.equal(
      isAiRecommendationCatalog({ id: 'aicat_list_284256', name: 'AI Recommendations', type: 'movie' }),
      true
    );
    assert.equal(
      isAiRecommendationCatalog({ id: 'aicat_list_284260', name: 'Latest movies for you', type: 'movie' }),
      true
    );
    assert.equal(
      isAiRecommendationCatalog({
        id: 'aicat_list_for_you_1148520',
        name: 'Action Thrillers',
        type: 'movie'
      }),
      true
    );
    assert.equal(
      isAiRecommendationCatalog({
        id: 'aicat_because_watched_home_1',
        name: 'Because you watched Severance',
        type: 'series'
      }),
      true
    );
    assert.equal(
      isBecauseYouWatchedCatalog({
        id: 'aicat_because_watched_home_1',
        name: 'Because you watched Severance',
        type: 'series'
      }),
      true
    );

    // General weekly charts stay on Home
    assert.equal(
      isAiRecommendationCatalog({
        id: 'aicat_streamservice_18930305',
        name: 'Trending Weekly',
        type: 'movie'
      }),
      false
    );
    assert.equal(
      isAiRecommendationCatalog({
        id: 'aicat_streamservice_18930321',
        name: 'Top Watched Movies of The Week',
        type: 'movie'
      }),
      false
    );
    assert.equal(
      isAiRecommendationCatalog({
        id: 'aicat_streamservice_18930325',
        name: 'Top 10 Anime of the Week',
        type: 'series'
      }),
      false
    );
  });

  it('orders For You AI sections and disambiguates duplicate titles by media type', () => {
    const byw = { id: 'aicat_because_watched_home_1', name: 'Because you watched Dark', type: 'series' };
    const aiMov = { id: 'aicat_list_284256', name: 'AI Recommendations', type: 'movie' };
    const aiSer = { id: 'aicat_list_284257', name: 'AI Recommendations', type: 'series' };
    const latest = { id: 'aicat_list_284260', name: 'Latest movies for you', type: 'movie' };
    const themed = { id: 'aicat_list_for_you_1148520', name: 'Action Thrillers', type: 'movie' };

    assert.ok(getBingecatForYouSortOrder(byw) < getBingecatForYouSortOrder(aiMov));
    assert.ok(getBingecatForYouSortOrder(aiMov) < getBingecatForYouSortOrder(latest));
    assert.ok(getBingecatForYouSortOrder(latest) < getBingecatForYouSortOrder(themed));

    const all = [byw, aiMov, aiSer, latest, themed];
    assert.equal(formatForYouCatalogTitle(aiMov, all), 'AI Recommendations — Movies');
    assert.equal(formatForYouCatalogTitle(aiSer, all), 'AI Recommendations — Series');
    assert.equal(formatForYouCatalogTitle(latest, all), 'Latest movies for you');
    assert.equal(formatForYouCatalogTitle(themed, all), 'Action Thrillers');
  });
});
