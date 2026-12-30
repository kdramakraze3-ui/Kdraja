import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildIconicSearchQueries,
  extractSiblingExclusionPhrases,
  isValidYouTubeVideoId,
  parseDurationToSeconds,
  parseViewCountText,
  parseYouTubeSearchResults,
  scoreMomentClipCandidate
} from './iconic-moment.js';
import {
  getIconicMomentStorageKey,
  hasSeenIconicMoment,
  isEligibleForIconicMoment,
  markIconicMomentSeen,
  shouldAutoPlayIconicMoment
} from '../src/utils/iconicMoment.js';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    }
  };
}

test('isValidYouTubeVideoId validates exact 11-char IDs', () => {
  assert.equal(isValidYouTubeVideoId('PMneBwpW9-g'), true);
  assert.equal(isValidYouTubeVideoId('too_short'), false);
  assert.equal(isValidYouTubeVideoId('invalid!id!'), false);
  assert.equal(isValidYouTubeVideoId(null), false);
});

test('parseDurationToSeconds handles mm:ss and hh:mm:ss', () => {
  assert.equal(parseDurationToSeconds('0:42'), 42);
  assert.equal(parseDurationToSeconds('2:15'), 135);
  assert.equal(parseDurationToSeconds('1:05:10'), 3910);
  assert.equal(parseDurationToSeconds('LIVE'), null);
});

test('parseViewCountText extracts integer counts', () => {
  assert.equal(parseViewCountText('1,234,567 views'), 1234567);
  assert.equal(parseViewCountText(''), 0);
});

test('isEligibleForIconicMoment strictly gates TV=complete and movie=released', () => {
  const now = new Date('2026-12-26T00:00:00Z');

  // TV: only completed/ended/canceled/finished
  assert.equal(isEligibleForIconicMoment({ mediaType: 'tv', status: 'Ended', now }), true);
  assert.equal(isEligibleForIconicMoment({ mediaType: 'tv', status: 'Canceled', now }), true);
  assert.equal(isEligibleForIconicMoment({ mediaType: 'tv', status: 'Cancelled', now }), true);
  assert.equal(isEligibleForIconicMoment({ mediaType: 'tv', status: 'Completed', now }), true);
  assert.equal(isEligibleForIconicMoment({ mediaType: 'tv', status: 'Returning Series', now }), false);
  assert.equal(isEligibleForIconicMoment({ mediaType: 'tv', status: 'In Production', now }), false);
  assert.equal(isEligibleForIconicMoment({ mediaType: 'tv', status: 'Planned', now }), false);
  assert.equal(isEligibleForIconicMoment({ mediaType: 'tv', status: '', releaseDate: '2006-10-01', now }), false);

  // Movie: released or past releaseDate when status is absent
  assert.equal(isEligibleForIconicMoment({ mediaType: 'movie', status: 'Released', now }), true);
  assert.equal(isEligibleForIconicMoment({ mediaType: 'movie', status: 'Post Production', now }), false);
  assert.equal(isEligibleForIconicMoment({ mediaType: 'movie', status: 'In Production', now }), false);
  assert.equal(isEligibleForIconicMoment({ mediaType: 'movie', status: 'Planned', now }), false);
  assert.equal(isEligibleForIconicMoment({ mediaType: 'movie', status: 'Rumored', now }), false);
  assert.equal(isEligibleForIconicMoment({ mediaType: 'movie', status: '', releaseDate: '2011-07-22', now }), true);
  assert.equal(isEligibleForIconicMoment({ mediaType: 'movie', status: '', releaseDate: '2027-05-01', now }), false);
});

test('extractSiblingExclusionPhrases isolates spin-off and revival subtitles', () => {
  const exclusions = extractSiblingExclusionPhrases('Dexter', [
    'Dexter',
    'Dexter: Resurrection',
    'Dexter: Original Sin',
    'Dexter: New Blood'
  ]);
  assert.ok(exclusions.includes('resurrection'));
  assert.ok(exclusions.includes('original sin'));
  assert.ok(exclusions.includes('new blood'));
});

test('buildIconicSearchQueries prioritizes quote + character queries and adds clean season fallbacks', () => {
  const queries = buildIconicSearchQueries({
    showTitle: 'Dexter',
    seasonNumber: 1,
    year: 2006,
    quote: 'Surprise, motherfucker!',
    character: 'James Doakes',
    excludeTitles: ['resurrection', 'new blood']
  });
  assert.ok(queries.length >= 2);
  assert.equal(queries[0].source, 'quote-clip');
  assert.match(queries[0].query, /Dexter/i);
  assert.match(queries[0].query, /2006/);
  assert.match(queries[0].query, /Surprise/i);
  assert.equal(queries[queries.length - 1].source, 'scene-search');
  assert.match(queries[queries.length - 1].query, /season 1 iconic scene/i);
});

test('parseYouTubeSearchResults extracts videoRenderer items from ytInitialData', () => {
  const fakeData = {
    contents: {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [
              {
                itemSectionRenderer: {
                  contents: [
                    {
                      videoRenderer: {
                        videoId: 'PMneBwpW9-g',
                        title: { runs: [{ text: 'Dexter - Surprise Motherfucker (Doakes Scene)' }] },
                        lengthText: { simpleText: '0:34' },
                        ownerText: { runs: [{ text: 'Dexter Official' }] },
                        viewCountText: { simpleText: '4,200,000 views' }
                      }
                    }
                  ]
                }
              }
            ]
          }
        }
      }
    }
  };
  const html = `<script>var ytInitialData = ${JSON.stringify(fakeData)};</script>`;
  const parsed = parseYouTubeSearchResults(html);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].videoId, 'PMneBwpW9-g');
  assert.equal(parsed[0].durationSeconds, 34);
  assert.equal(parsed[0].viewCount, 4200000);
});

test('scoreMomentClipCandidate favors original show clip and rejects spin-offs, revivals, year mismatches, and compilations', () => {
  const ctx = {
    showTitle: 'Dexter',
    seasonNumber: 1,
    mediaType: 'tv' as const,
    year: 2006,
    quote: 'Surprise, motherfucker!',
    character: 'Doakes',
    excludeTitles: ['resurrection', 'new blood', 'original sin']
  };
  const iconicClipScore = scoreMomentClipCandidate(
    {
      videoId: 'PMneBwpW9-g',
      title: 'Dexter Season 1 - Surprise Motherf*cker | Doakes Scene',
      channelName: 'Dexter Official',
      durationText: '0:38',
      durationSeconds: 38,
      viewCount: 2500000
    },
    ctx
  );
  const resurrectionScore = scoreMomentClipCandidate(
    {
      videoId: 'res12345678',
      title: 'Dexter: Resurrection Season 1 Iconic Scene (2025)',
      channelName: 'Showtime',
      durationText: '1:12',
      durationSeconds: 72,
      viewCount: 1500000
    },
    ctx
  );
  const newBloodScore = scoreMomentClipCandidate(
    {
      videoId: 'new12345678',
      title: 'Dexter New Blood - Best Scene Clip',
      channelName: 'Showtime',
      durationText: '1:05',
      durationSeconds: 65,
      viewCount: 900000
    },
    ctx
  );
  const farYearScore = scoreMomentClipCandidate(
    {
      videoId: 'yr123456789',
      title: 'Dexter (2025) Season 1 Opening Scene',
      channelName: 'Showtime',
      durationText: '1:00',
      durationSeconds: 60,
      viewCount: 500000
    },
    ctx
  );
  const compilationScore = scoreMomentClipCandidate(
    {
      videoId: 'hNPlx8o_Cis',
      title: 'Best of Dexter Season 1 Compilation',
      channelName: 'Dexter Official',
      durationText: '26:42',
      durationSeconds: 1602,
      viewCount: 318000
    },
    ctx
  );
  const reactionScore = scoreMomentClipCandidate(
    {
      videoId: 'abcdefghijk',
      title: 'Dexter Season 1 Surprise Motherfucker Reaction',
      channelName: 'Random Reactor',
      durationText: '2:10',
      durationSeconds: 130,
      viewCount: 25000
    },
    ctx
  );

  const wrongSeasonScore = scoreMomentClipCandidate(
    {
      videoId: 's6x12345678',
      title: 'Dexter Season 6: Episode 1 Clip - Tragedy Strikes | SHOWTIME',
      channelName: 'SHOWTIME',
      durationText: '0:46',
      durationSeconds: 46,
      viewCount: 500000
    },
    ctx
  );

  assert.ok(iconicClipScore >= 70, `expected high score, got ${iconicClipScore}`);
  assert.ok(resurrectionScore < 0, `expected Dexter: Resurrection rejected, got ${resurrectionScore}`);
  assert.ok(newBloodScore < 0, `expected Dexter: New Blood rejected, got ${newBloodScore}`);
  assert.ok(farYearScore < 0, `expected 2025 mismatch rejected, got ${farYearScore}`);
  assert.ok(wrongSeasonScore < 0, `expected wrong season rejected, got ${wrongSeasonScore}`);
  assert.ok(compilationScore < 0, `expected compilation rejected, got ${compilationScore}`);
  assert.ok(iconicClipScore > reactionScore, 'iconic clip should beat reaction');
});

test('scoreMomentClipCandidate allows spin-off clip when target itself IS Dexter: Resurrection', () => {
  const score = scoreMomentClipCandidate(
    {
      videoId: 'res12345678',
      title: 'Dexter: Resurrection Season 1 Iconic Scene (2025)',
      channelName: 'Showtime',
      durationText: '1:12',
      durationSeconds: 72,
      viewCount: 1500000
    },
    {
      showTitle: 'Dexter: Resurrection',
      seasonNumber: 1,
      mediaType: 'tv',
      year: 2025
    }
  );
  assert.ok(score >= 50, `expected Resurrection clip allowed for Resurrection, got ${score}`);
});

test('one-time iconic moment storage only auto-plays once per show/season or movie', () => {
  const store = createMemoryStorage();
  assert.equal(getIconicMomentStorageKey('tmdb-tv-1405', 1), 'pineapple:iconic-moment-seen:tmdb-tv-1405:s1');
  assert.equal(getIconicMomentStorageKey('tmdb-movie-27205', 'movie'), 'pineapple:iconic-moment-seen:tmdb-movie-27205:movie');
  assert.equal(hasSeenIconicMoment('tmdb-tv-1405', 1, store), false);
  assert.equal(hasSeenIconicMoment('tmdb-movie-27205', 'movie', store), false);
  assert.equal(
    shouldAutoPlayIconicMoment({ hasMoment: true, alreadySeen: false, isTrailerPlaying: false }),
    true
  );

  markIconicMomentSeen('tmdb-tv-1405', 1, store);
  markIconicMomentSeen('tmdb-movie-27205', 'movie', store);
  assert.equal(hasSeenIconicMoment('tmdb-tv-1405', 1, store), true);
  assert.equal(hasSeenIconicMoment('tmdb-tv-1405', 2, store), false);
  assert.equal(hasSeenIconicMoment('tmdb-movie-27205', 'movie', store), true);
  assert.equal(
    shouldAutoPlayIconicMoment({ hasMoment: true, alreadySeen: true, isTrailerPlaying: false }),
    false
  );
  assert.equal(
    shouldAutoPlayIconicMoment({ hasMoment: true, alreadySeen: false, isTrailerPlaying: true }),
    false
  );
});
