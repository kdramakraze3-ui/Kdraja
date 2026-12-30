import { db } from './db.js';
import { tmdb } from './tmdb.js';
import { resolver } from './resolver.js';
import { recommendations } from './recommendations.js';
import { animeCalendar } from './anime-calendar.js';
import { buildNuvioHandoff, validateNuvioDeepLink } from '../src/utils/nuvioCompanion.js';
import { addonService, extractFullReleaseMetadata } from './addons.js';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string) {
  if (condition) {
    console.log(`  ✓ PASS: ${testName}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${testName}`);
    failed++;
  }
}

console.log('=== Running Nuvio Companion Automated Test Suite ===\n');

// 1. Test TMDB stub normalizer
console.log('[1] Testing TMDB Normalization:');
const sampleRawMovie = {
  id: 693134,
  title: 'Dune: Part Two',
  media_type: 'movie',
  release_date: '2024-03-01',
  vote_average: 8.245,
  poster_path: '/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg',
  genre_ids: [878, 12]
};
const normalized = tmdb.normalizeStub(sampleRawMovie);
assert(normalized.id === 'tmdb-movie-693134', 'Generates stable normalized ID');
assert(normalized.year === 2024, 'Correctly extracts release year');
assert(normalized.voteAverage === 8.2, 'Rounds vote average to 1 decimal place');
assert(normalized.posterUrl.includes('image.tmdb.org') || normalized.posterUrl.includes('pictorium'), 'Prefixes TMDB or Pictorium image URL');
assert(Boolean(normalized.genres?.includes('Sci-Fi') || normalized.genres?.includes('Adventure')), 'Maps numeric genre IDs to names');

// 2. Test Tracking Operations in Database
console.log('\n[2] Testing Tracking Operations:');
const tracked = db.upsertTracking({
  mediaId: 'test-movie-1',
  mediaType: 'movie',
  title: 'Test Movie',
  status: 'watching',
  userRating: 9,
  notes: 'Testing notes persistence'
});
assert(tracked.status === 'watching', 'Correctly saves tracking status');
assert(tracked.userRating === 9, 'Persists user rating');

const retrieved = db.getTrackingByMediaId('test-movie-1');
assert(retrieved !== undefined && retrieved.title === 'Test Movie', 'Retrieves tracked item by mediaId');

db.deleteTracking('test-movie-1');
const afterDelete = db.getTrackingByMediaId('test-movie-1');
assert(afterDelete === undefined, 'Successfully deletes tracking item');

// 3. Test Continue Watching Calculation & Playback Updates
console.log('\n[3] Testing Continue Watching Feature:');
const cwUpdate = db.updatePlaybackProgress({
  mediaId: 'tmdb-tv-93405',
  progressPercent: 70,
  playbackSeconds: 2450,
  season: 2,
  episode: 4,
  episodeTitle: 'Round 4'
});
assert(cwUpdate.status === 'watching', 'Marks item as watching when progress < 92%');
assert(cwUpdate.progressPercent === 70, 'Records exact progress percent');

const cwList = db.getContinueWatching();
assert(cwList.some(item => item.mediaId === 'tmdb-tv-93405'), 'Includes updated show in continue watching queue');
const squidGame = cwList.find(item => item.mediaId === 'tmdb-tv-93405');
assert(squidGame?.nextEpisode?.episodeNumber === 5, 'Calculates next episode up to watch');

// 4. Test User Authentication & Password Hashing
console.log('\n[4] Testing User Authentication & Security:');
const testEmail = `test_viewer_${Date.now()}@nuvio.tv`;
const regResult = db.registerUser(testEmail, 'securePass2026', 'Test Viewer');
assert(regResult.user.email === testEmail, 'Registers new user account');
assert(Boolean(regResult.token), 'Generates secure session token');

const loginResult = db.loginUser(testEmail, 'securePass2026');
assert(loginResult.user.id === regResult.user.id, 'Authenticates matching credentials');

let failedLogin = false;
try {
  db.loginUser(testEmail, 'wrongPassword');
} catch {
  failedLogin = true;
}
assert(failedLogin, 'Rejects invalid password attempt');

// 5. Test Watch History Deduplication
console.log('\n[5] Testing Watch History Deduplication:');
const now = new Date().toISOString();
const h1 = db.logWatchHistory({
  mediaId: 'tmdb-tv-94605',
  title: 'Arcane',
  mediaType: 'episode',
  seasonNumber: 1,
  episodeNumber: 1,
  watchedAt: now,
  progress: 50,
  source: 'local',
  posterUrl: ''
});

const h2 = db.logWatchHistory({
  mediaId: 'tmdb-tv-94605',
  title: 'Arcane',
  mediaType: 'episode',
  seasonNumber: 1,
  episodeNumber: 1,
  watchedAt: now,
  progress: 100,
  source: 'local',
  posterUrl: ''
});

assert(h1.id === h2.id, 'Deduplicates rapid playback events for same episode');
assert(h2.progress === 100, 'Updates existing progress on deduplicated event');

// 6. Test Personalized Recommendation Engine (MDBList + Taste Affinity)
console.log('\n[6] Testing Personalized Recommendation Engine:');
recommendations.getPersonalizedRecommendations().then(recs => {
  assert(Array.isArray(recs.recommendations), 'Returns personalized recommendations array');
  assert(recs.recommendations.length > 0, 'Populates recommendation candidates');
  assert(recs.tasteProfile.topGenres.length > 0, 'Computes user genre taste affinity');
  assert(Boolean(recs.recommendations[0]?.reason), 'Generates explainable recommendation reasons');

  // 7. Test Artwork Resolver Fallbacks
  console.log('\n[7] Testing Artwork Resolver Fallback:');
  resolver.resolveArtwork({
    title: 'Severance',
    mediaType: 'tv'
  }).then(art => {
    assert(art.fallbackInitials === 'S', 'Generates clean fallback initials');
    assert(Boolean(art.fallbackGradient), 'Generates styling gradient for fallback');

    // 8. Test Backup & Restore Duplicate Detection
    console.log('\n[8] Testing Backup & Duplicate Detection:');
    const backup = db.exportBackup();
    assert(Array.isArray(backup.tracking), 'Exports tracking array');
    assert(Array.isArray(backup.watchHistory), 'Exports watch history array');

    const importResult = db.importBackup(backup, { mode: 'merge' });
    assert(importResult.duplicateTrackingCount > 0, 'Detects existing duplicate items on merge');

    // 9. Test Google Authentication
    console.log('\n[9] Testing Google Authentication:');
    const googleAuth = db.authenticateGoogleUser({
      email: 'anipunchyt@gmail.com',
      name: 'AniPunch',
      googleId: 'g-user-12345'
    });
    assert(googleAuth.user.email === 'anipunchyt@gmail.com', 'Authenticates Google user email');
    assert(googleAuth.user.authProvider === 'google', 'Marks auth provider as google');
    assert(Boolean(googleAuth.token), 'Issues valid session token for Google user');

    // 10. Test Top 10 Ranked Categories & Theaters
    console.log('\n[10] Testing Top 10 Ranked Categories & Theaters:');
    Promise.all([
      tmdb.getTopAnimeSeries(),
      tmdb.getTopAnimeMovies(),
      tmdb.getTopMovies(),
      tmdb.getNowPlayingInTheaters()
    ]).then(([animeSeries, animeMovies, topMovies, theaters]) => {
      assert(animeSeries.length === 10, 'Loads exactly 10 Top Anime Series');
      assert(animeSeries[0].rank === 1 && animeSeries[9].rank === 10, 'Ranks anime series from 1 to 10');
      assert(animeMovies.length === 10, 'Loads exactly 10 Top Anime Movies');
      assert(topMovies.length === 10, 'Loads exactly 10 Top Feature Movies');
      assert(theaters.length > 0, 'Loads Currently Airing in Theaters');

        // 12. Test Nuvio Supabase Direct Authentication
        console.log('\n[12] Testing Nuvio Supabase Authentication:');
        const supaUser = db.authenticateSupabaseUser({
          email: 'anipunchyt@gmail.com',
          accessToken: 'mock-jwt-token-nuvio-test',
          supabaseUrl: 'https://api.nuvio.tv',
          name: 'Nuvio User'
        });
        assert(supaUser.user.authProvider === 'supabase', 'Authenticates user with supabase authProvider');
        assert(supaUser.user.supabaseUrl === 'https://api.nuvio.tv', 'Persists Nuvio Supabase endpoint');
        assert(Boolean(supaUser.token), 'Issues companion session token for Nuvio user');

        // 13. Test TMDB High-Resolution Imagery & Stills Gallery
        console.log('\n[13] Testing TMDB Images & Stills Gallery:');
        tmdb.getImages('movie', 693134).then(images => {
          assert(Boolean(images), 'Loads images response for title');
          assert(Array.isArray(images.backdrops) && images.backdrops.length > 0, 'Loads high-resolution backdrops array');
          assert(images.backdrops[0].url.startsWith('https://image.tmdb.org/t/p/'), 'Backdrops contain valid TMDB image URL');
          assert(images.backdrops[0].width >= 1920, 'Backdrop meets high-res width criteria');

          // 14. Test Genuine Trakt Synchronization
          console.log('\n[14] Testing Real Trakt Synchronization:');
          import('./trakt.js').then(({ trakt }) => {
            const status = trakt.getStatus();
            assert(typeof status.connected === 'boolean', 'Trakt status reports authentic boolean status');
            assert(status.connected === false, 'Trakt does not fake or assume connected state when unlinked');
            assert(status.username === null, 'Trakt username is null when disconnected');
            
            // 15. Test Live 24h Rolling Categories
            console.log('\n[15] Testing Live 24h Daily Rolling Feeds:');
            Promise.all([
              tmdb.getLiveTop10Series(),
              tmdb.getLiveTop10Movies(),
              tmdb.getLiveDigitalReleases(),
              tmdb.getLiveNewSeries()
            ]).then(([top10Series, top10Movies, digiReleases, newSeries]) => {
              assert(top10Series.length === 10, 'Live Top 10 Series returns exactly 10 ranked titles');
              assert(top10Series[0].rank === 1 && top10Series[9].rank === 10, 'Live Top 10 Series has ranks 1 through 10');
              assert(top10Movies.length === 10, 'Live Top 10 Movies returns exactly 10 ranked titles');
              assert(top10Movies[0].rank === 1 && top10Movies[9].rank === 10, 'Live Top 10 Movies has ranks 1 through 10');
              assert(digiReleases.length > 0, 'Live Digital Releases returns active release titles');
              assert(newSeries.length > 0, 'Live New Series returns active broadcast series');

              // 16. Test Nuvio Intent Handoff, Contract & Deep Link Validation Compliance
              console.log('\n[16] Testing Nuvio Intent Handoff & Syntax Compliance:');

              // Case A: Movie Play handoff
              const movieSample = buildNuvioHandoff({
                title: 'Dune: Part Two',
                mediaType: 'movie',
                tmdbId: 693134,
                imdbId: 'tt15239678',
                year: 2024
              });
              assert(movieSample.contentType === 'movie', 'Categorizes movie into contentType=movie');
              assert(movieSample.contentId === 'tt15239678', 'Prefers canonical IMDb ID for movie content identifier');
              assert(movieSample.directSchemeUri === 'nuvio://movie/tt15239678', 'Constructs verified movie deep link: nuvio://movie/{id}');
              assert(movieSample.directValidation.valid === true, 'Deep-link validation verifies movie scheme URI');
              assert(movieSample.intentValidation.valid === true, 'Deep-link validation verifies movie intent URI');

              // Case B: Episode Play handoff with exact episode identifiers
              const episodeSample = buildNuvioHandoff({
                title: 'Arcane',
                mediaType: 'tv',
                tmdbId: 94605,
                imdbId: 'tt11126994',
                seasonNumber: 2,
                episodeNumber: 1,
                episodeTitle: 'Heavy Is the Crown',
                episodeId: 'arcane-s2-e1'
              });
              assert(episodeSample.contentType === 'series', 'Categorizes TV shows into contentType=series');
              assert(episodeSample.contentId === 'tt11126994', 'Preserves series identifier');
              assert(episodeSample.seasonNumber === 2 && episodeSample.episodeNumber === 1, 'Preserves selected season and episode numbers');
              assert(episodeSample.directSchemeUri === 'nuvio://series/tt11126994/2/1', 'Constructs verified episode deep link: nuvio://series/{id}/{s}/{e}');
              assert(episodeSample.mobileIntentUri.includes('i.season=2') && episodeSample.mobileIntentUri.includes('i.episode=1'), 'Correctly encodes season and episode extras');
              assert(episodeSample.mobileIntentUri.includes('S.videoId=arcane-s2-e1'), 'Preserves exact episode video identifier extra');
              assert(episodeSample.directValidation.valid === true, 'Deep-link validation verifies episode scheme URI');

              // Case C: Switching between different series and episodes
              const episodeSample2 = buildNuvioHandoff({
                title: 'Severance',
                mediaType: 'tv',
                tmdbId: 95557,
                imdbId: 'tt11280740',
                seasonNumber: 1,
                episodeNumber: 9,
                episodeTitle: 'The We We Are'
              });
              assert(episodeSample2.contentId === 'tt11280740', 'Switching series transfers new series ID, not stale state');
              assert(episodeSample2.directSchemeUri === 'nuvio://series/tt11280740/1/9', 'New episode deep link points to Severance S1E9');

              // Case D: Removal of unsupported extras (B.auto_scrape, B.open_scrapers, B.play_now, S.trigger_button, S.playback_mode)
              assert(!movieSample.mobileIntentUri.includes('B.auto_scrape'), 'Strictly excludes unsupported extra B.auto_scrape');
              assert(!movieSample.mobileIntentUri.includes('B.open_scrapers'), 'Strictly excludes unsupported extra B.open_scrapers');
              assert(!movieSample.mobileIntentUri.includes('B.play_now'), 'Strictly excludes unsupported extra B.play_now');
              assert(!movieSample.mobileIntentUri.includes('S.trigger_button'), 'Strictly excludes unsupported extra S.trigger_button');
              assert(!movieSample.mobileIntentUri.includes('S.playback_mode'), 'Strictly excludes unsupported extra S.playback_mode');

              // Case E: Deep-link validation check rejects injected unsupported extras
              const invalidExtrasCheck = validateNuvioDeepLink('intent://movie/123#Intent;scheme=nuvio;package=com.nuvio.app;B.auto_scrape=true;end');
              assert(invalidExtrasCheck.valid === false, 'Deep link validation correctly rejects unsupported B.auto_scrape');

              // Case F: Deep-link validation check rejects malformed URIs
              const malformedCheck1 = validateNuvioDeepLink('nuvio://series/tt12345/notanumber/1');
              assert(malformedCheck1.valid === false, 'Deep link validation rejects non-numeric season');

              const malformedCheck2 = validateNuvioDeepLink('nuvio://movie/   ');
              assert(malformedCheck2.valid === false, 'Deep link validation rejects empty content ID');

              const malformedCheck3 = validateNuvioDeepLink('intent://movie/123'); // Missing #Intent;
              assert(malformedCheck3.valid === false, 'Deep link validation rejects invalid intent syntax');

              // Case G: Intent structure and package verification
              assert(movieSample.mobileIntentUri.endsWith('end'), 'Mobile intent URI terminates strictly with "end"');
              assert(movieSample.tvIntentUri.endsWith('end'), 'TV intent URI terminates strictly with "end"');
              assert(movieSample.mobileIntentUri.includes('package=com.nuvio.app'), 'Mobile intent targets verified package com.nuvio.app');
              assert(movieSample.tvIntentUri.includes('package=com.nuvio.tv'), 'TV intent targets package com.nuvio.tv');

              // 17. Test Dedicated TVmaze + Fribb Anime Calendar & Correct Ordering
              console.log('\n[17] Testing TVmaze Live Anime Calendar & Ordering:');
              animeCalendar.getAnimeCalendar().then(cal => {
                assert(Boolean(cal), 'Loads live anime calendar data');
                assert(Array.isArray(cal.today), 'Provides array of episodes releasing today');
                assert(Array.isArray(cal.thisWeek), 'Provides array of episodes releasing this week');
                assert(Array.isArray(cal.upcoming), 'Provides array of upcoming episodes');
                assert(Array.isArray(cal.recentlyAired), 'Provides array of recently aired episodes');

                // Verify Chronological Ordering for Today & Upcoming (earliest first)
                if (cal.today.length >= 2) {
                  assert(cal.today[0].airingAt <= cal.today[1].airingAt, 'Today episodes are ordered chronologically (earliest first)');
                }
                if (cal.upcoming.length >= 2) {
                  assert(cal.upcoming[0].airingAt <= cal.upcoming[1].airingAt, 'Upcoming episodes are ordered chronologically (earliest first)');
                }
                // Verify Reverse Chronological Ordering for Recently Aired (most recent first)
                if (cal.recentlyAired.length >= 2) {
                  assert(cal.recentlyAired[0].airingAt >= cal.recentlyAired[1].airingAt, 'Recently aired episodes ordered most recent first');
                }

                // 18. Test Live Top 10 Trending Anime & Revalidation Metadata
                console.log('\n[18] Testing Live Top 10 Trending Anime & Revalidation:');
                tmdb.getLiveTop10Anime().then(topAnime => {
                  assert(topAnime.length === 10, 'Live Top 10 Anime returns exactly 10 ranked titles');
                  assert(topAnime[0].rank === 1 && topAnime[9].rank === 10, 'Live Top 10 Anime has ranks 1 through 10');
                  
                  const animeMeta = tmdb.getLiveRankingMetadata('anime');
                  assert(Boolean(animeMeta.source), 'Discloses authentic source name for anime ranking');
                  assert(Boolean(animeMeta.lastUpdated), 'Discloses live timestamp for anime ranking');

                  const seriesMeta = tmdb.getLiveRankingMetadata('series');
                  assert(Boolean(seriesMeta.source), 'Discloses authentic source name for series ranking');

                  // 19. Test Single Platform Decided Metadata & Episodes (TheTVDB)
                  console.log('\n[19] Testing Single Platform Decided Metadata & Episodes (TheTVDB):');
                  import('./tvdb.js').then(async ({ tvdb: tvdbClient }) => {
                      const arcaneTvdb = await tvdbClient.getSeriesExtended(374095);
                      assert(Boolean(arcaneTvdb), 'TVDB provides extended metadata for Arcane (TVDB 374095)');
                      assert(arcaneTvdb?.name === 'Arcane', 'TVDB series title matches Arcane');

                      const s1Episodes = await tvdbClient.getTvdbSeason(374095, 1);
                      assert(Boolean(s1Episodes), 'TVDB resolves Season 1 episodes');
                      assert(s1Episodes?.metadataAuthority === 'tvdb', 'Marks metadataAuthority as tvdb');
                      assert(Boolean(s1Episodes?.episodes && s1Episodes.episodes.length > 0), 'TVDB provides canonical episode list');
                      assert(Boolean(s1Episodes?.episodes[0].stillUrl), 'TVDB provides canonical episode stills');

                      const resolvedTvdbId = tvdbClient.resolveTvdbId(94605, 'Arcane');
                      assert(resolvedTvdbId === 374095, 'Correctly resolves TVDB ID 374095 from TMDB ID 94605');

                      // Test that Nuvio handoff never falls back to Google Play Store intent
                      const handoffSample = buildNuvioHandoff({
                        title: 'Arcane',
                        mediaType: 'tv',
                        tmdbId: 94605,
                        tvdbId: 374095,
                        imdbId: 'tt11126994',
                        seasonNumber: 1,
                        episodeNumber: 1
                      });
                      assert(handoffSample.apkDownloadUrl === 'https://nuvioapp.space', 'APK download URL links safely to nuvioapp.space (never Play Store)');
                      assert(!handoffSample.directSchemeUri.includes('market://'), 'Direct scheme URI never contains Play Store market link');
                      assert(!handoffSample.directPlaySchemeUri.includes('market://'), 'Play scheme URI never contains Play Store market link');

                      // 21. Test Universal Title Resolver & False Merge Prevention
                      console.log('\n[21] Testing Universal Title Resolver & False Merge Prevention:');
                      const bleachParsed = resolver.parseQuery('Bleach');
                      assert(bleachParsed.cleanTitle.toLowerCase() === 'bleach', 'Resolves clean Bleach query');
                      const bleachCanonical = resolver.findCanonicalEntry('Bleach');
                      assert(bleachCanonical?.canonicalTmdbId === 30984, 'Original Bleach resolves to canonical TMDB 30984');

                      const tybwParsed = resolver.parseQuery('Bleach TYBW');
                      assert(tybwParsed.cleanTitle.toLowerCase().includes('bleach'), 'Parses TYBW query');
                      const tybwCanonical = resolver.findCanonicalEntry('Bleach: Thousand-Year Blood War');
                      assert(tybwCanonical?.canonicalTmdbId === 214756, 'Bleach TYBW resolves to TMDB 214756 (distinct from original Bleach)');
                      assert(bleachCanonical?.canonicalTmdbId !== tybwCanonical?.canonicalTmdbId, 'Bleach and Bleach TYBW NEVER merge into the same canonical ID');

                      const bcParsed = resolver.parseQuery('Black Clover S2');
                      assert(bcParsed.cleanTitle.toLowerCase() === 'black clover', 'Black Clover S2 strips S2 from title query');
                      assert(bcParsed.seasonHint === 2, 'Extracts seasonHint = 2 for Black Clover S2');
                      const bcCanonical = resolver.findCanonicalEntry(bcParsed.cleanTitle);
                      assert(bcCanonical?.canonicalTmdbId === 73223, 'Black Clover resolves to canonical TMDB 73223');

                      const jjkParsed = resolver.parseQuery('JJK S3');
                      assert(jjkParsed.seasonHint === 3, 'Extracts seasonHint = 3 for JJK S3');
                      const jjkCanonical = resolver.findCanonicalEntry('Jujutsu Kaisen');
                      assert(jjkCanonical?.canonicalTmdbId === 95479, 'Jujutsu Kaisen resolves to canonical TMDB 95479');

                      // Regression checks: Naruto vs Shippuden, DBZ vs DBS, FMAB vs FMA 2003
                      const narutoOrig = resolver.findCanonicalEntry('Naruto');
                      const narutoShip = resolver.findCanonicalEntry('Naruto Shippuden');
                      assert(narutoOrig?.canonicalTmdbId === 46261, 'Original Naruto resolves to TMDB 46261');
                      assert(narutoShip?.canonicalTmdbId === 46260, 'Naruto: Shippuden resolves to TMDB 46260');
                      assert(narutoOrig?.canonicalTmdbId !== narutoShip?.canonicalTmdbId, 'Naruto and Naruto Shippuden maintain distinct identities');

                      const dbz = resolver.findCanonicalEntry('Dragon Ball Z');
                      const dbs = resolver.findCanonicalEntry('Dragon Ball Super');
                      assert(dbz?.canonicalTmdbId === 12971, 'Dragon Ball Z resolves to TMDB 12971');
                      assert(dbs?.canonicalTmdbId === 67026, 'Dragon Ball Super resolves to TMDB 67026');
                      assert(dbz?.canonicalTmdbId !== dbs?.canonicalTmdbId, 'DBZ and DBS maintain distinct identities');

                      const fma = resolver.findCanonicalEntry('Fullmetal Alchemist');
                      const fmab = resolver.findCanonicalEntry('Fullmetal Alchemist: Brotherhood');
                      assert(fma?.canonicalTmdbId === 31911, 'Fullmetal Alchemist (2003) resolves to TMDB 31911');
                      assert(fmab?.canonicalTmdbId === 42705, 'Fullmetal Alchemist: Brotherhood resolves to TMDB 42705');
                      assert(fma?.canonicalTmdbId !== fmab?.canonicalTmdbId, 'FMA 2003 and FMAB maintain distinct identities');

                      // Ambiguous abbreviations
                      const sbrResult = resolver.resolveWithAmbiguity('SBR');
                      assert(sbrResult.ambiguous === true, 'Identifies ambiguous query "SBR"');
                      assert(Boolean(sbrResult.candidates && sbrResult.candidates.length > 0), 'Returns candidate titles for ambiguous "SBR" rather than guessing blindly');

                      // 22. Test Season & Episode Notation Normalization
                      console.log('\n[22] Testing Season & Episode Notation Normalization:');
                      const q1 = resolver.parseQuery('Demon Slayer S02E15');
                      assert(q1.seasonHint === 2 && q1.episodeHint === 15, 'Parses S02E15 standard notation');
                      const q2 = resolver.parseQuery('Solo Leveling Season 2 Episode 8');
                      assert(q2.seasonHint === 2 && q2.episodeHint === 8, 'Parses "Season 2 Episode 8" verbal notation');
                      const q3 = resolver.parseQuery('Attack on Titan EP12');
                      assert(q3.episodeHint === 12, 'Parses "EP12" notation');
                      const q4 = resolver.parseQuery('Dune: Part Two 2024');
                      assert(q4.yearHint === 2024, 'Parses year hint 2024 without corrupting subtitle "Part Two"');

                      // 23. Test Full Technical Metadata Extraction from Scraper Scene Filenames
                      console.log('\n[23] Testing Scraper Technical Metadata Extraction:');
                      const sceneFilename = 'Love.in.Disguise.S01E02.1080p.AMZN.WEB-DL.Multi.DDP2.0.H.264-4kHdHub.Com.mkv';
                      const extracted = extractFullReleaseMetadata(
                        sceneFilename,
                        '1080p [PixelDrain] [3.17 GB]',
                        'PixelDrain'
                      );
                      assert(extracted.filename === sceneFilename, 'Preserves complete original scene filename');
                      assert(extracted.hostingService === 'PixelDrain', 'Extracts hosting service PixelDrain');
                      assert(extracted.fileSize === '3.17 GB', 'Extracts exact file size 3.17 GB');
                      assert(extracted.videoCodec === 'AVC', 'Identifies video codec as AVC / H.264');
                      assert(extracted.audioCodec === 'DDP', 'Identifies audio codec as DDP (Dolby Digital Plus)');
                      assert(extracted.audioChannels === '2.0', 'Identifies audio channels as 2.0');
                      assert(extracted.releaseSource === 'WEB-DL', 'Identifies release source as WEB-DL');
                      assert(extracted.containerExtension === 'mkv', 'Identifies container extension as mkv');
                      assert(extracted.releaseGroup === '4kHdHub.Com', 'Extracts release group 4kHdHub.Com');
                      assert(Boolean(extracted.releaseTags?.includes('AMZN')), 'Extracts AMZN distribution tag');
                      assert(Boolean(extracted.releaseTags?.includes('Multi')), 'Extracts Multi-audio tag');

                      // 24. Test Stream Classification & Playback Routing
                      console.log('\n[24] Testing Stream Classification & Playback Routing:');
                      // Direct MP4 / M3U8
                      const directMeta = extractFullReleaseMetadata(
                        'stream.m3u8',
                        'FastStream 1080p',
                        'FastStream'
                      );
                      assert(directMeta.containerExtension === 'm3u8', 'Identifies direct HLS m3u8 stream');

                      // HubCloud download mirror
                      const hubcloudMeta = extractFullReleaseMetadata(
                        'Bleach.S01E01.1080p.HubCloud.snvhost.mkv',
                        'HubCloud Download Mirror [2.4 GB]',
                        'HubCloud'
                      );
                      assert(hubcloudMeta.hostingService === 'HubCloud', 'Identifies HubCloud mirror hosting');

                      // 25. Test Final Meta Addon (Xperience) Integration
                      console.log('\n[25] Testing Final Meta Addon (Xperience) Integration:');
                      const installedAddons = addonService.getInstalledAddons();
                      assert(installedAddons.length >= 1, 'Has Xperience final meta addon installed');
                      assert(Boolean(addonService.getAddon('xperience')), 'Xperience final meta addon is installed');

                      console.log(`\n===========================================`);
                      console.log(`Test Results: ${passed} Passed, ${failed} Failed`);
                      console.log(`===========================================\n`);
                      if (failed > 0) {
                        process.exit(1);
                      } else {
                        process.exit(0);
                      }
                  });
                });
              });
            });
          });
        });
      });
  });
});
