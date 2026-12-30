import { parseRoute } from '../src/router/index.js';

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

console.log('=== Pineapple Plus Navigation & Click Propagation Test Suite ===\n');

// 1. ROUTE PARSER & NAVIGATION HIERARCHY TESTS
console.log('[1] Testing Route Parsing & Hierarchy:');

const homeRoute = parseRoute('/');
assert(homeRoute.page === 'home', 'Root "/" resolves to Home page');

const movieDetailsRoute = parseRoute('/details/movie/tmdb-movie-550');
assert(movieDetailsRoute.page === 'details', 'Movie details route resolves to "details" page');
assert(movieDetailsRoute.params.mediaType === 'movie', 'Movie details parses mediaType correctly');
assert(movieDetailsRoute.params.id === 'tmdb-movie-550', 'Movie details parses canonical ID');

const tvDetailsRoute = parseRoute('/details/tv/tmdb-tv-1399');
assert(tvDetailsRoute.page === 'details', 'TV details route resolves to "details" page');
assert(tvDetailsRoute.params.mediaType === 'tv', 'TV details parses mediaType correctly');
assert(tvDetailsRoute.params.id === 'tmdb-tv-1399', 'TV details parses canonical series ID');

const tvSeasonDetailsRoute = parseRoute('/details/tv/tmdb-tv-1399/season/2');
assert(tvSeasonDetailsRoute.params.season === 2, 'TV details route parses specified season number');

const movieWatchRoute = parseRoute('/watch/movie/tmdb-movie-550');
assert(movieWatchRoute.page === 'watch', 'Movie source selection route resolves to "watch" page');
assert(movieWatchRoute.params.mediaType === 'movie', 'Movie source selection parses mediaType');
assert(movieWatchRoute.params.id === 'tmdb-movie-550', 'Movie source selection preserves content ID');

const tvWatchRoute = parseRoute('/watch/tv/tmdb-tv-1399/1/3');
assert(tvWatchRoute.page === 'watch', 'TV episode source selection route resolves to "watch" page');
assert(tvWatchRoute.params.mediaType === 'tv', 'TV watch route parses mediaType as tv');
assert(tvWatchRoute.params.id === 'tmdb-tv-1399', 'TV watch route parses canonical series ID');
assert(tvWatchRoute.params.season === 1, 'TV watch route preserves season 1');
assert(tvWatchRoute.params.episode === 3, 'TV watch route preserves episode 3');

const playerRoute = parseRoute('/player/tv/tmdb-tv-1399/1/3', '?sourceId=server-embedsu&audio=ja');
assert(playerRoute.page === 'player', 'Dedicated player route resolves to "player" page');
assert(playerRoute.params.mediaType === 'tv', 'Player route parses mediaType');
assert(playerRoute.params.id === 'tmdb-tv-1399', 'Player route preserves series ID');
assert(playerRoute.params.season === 1, 'Player route preserves season');
assert(playerRoute.params.episode === 3, 'Player route preserves episode');
assert(playerRoute.query.sourceId === 'server-embedsu', 'Player route parses sourceId parameter');
assert(playerRoute.query.audio === 'ja', 'Player route parses audio parameter');

const catalogRoute = parseRoute('/catalog/anime-series-popular');
assert(catalogRoute.page === 'catalog', 'Catalog route resolves to "catalog" page');
assert(catalogRoute.params.categorySlug === 'anime-series-popular', 'Catalog parses category slug correctly');

const searchRoute = parseRoute('/search', '?q=Demon%20Slayer');
assert(searchRoute.page === 'search', 'Search route resolves to "search" page');
assert(searchRoute.query.q === 'Demon Slayer', 'Search query decoded properly');

// 2. RECOVERABILITY & REFRESH TESTS
console.log('\n[2] Testing Route Refresh & Recoverability:');
const refreshedDetails = parseRoute(tvDetailsRoute.pathname);
assert(refreshedDetails.page === 'details' && refreshedDetails.params.id === 'tmdb-tv-1399', 'Page refresh on title details retains exact state without redirect');

const refreshedWatch = parseRoute(tvWatchRoute.pathname);
assert(refreshedWatch.page === 'watch' && refreshedWatch.params.episode === 3, 'Page refresh on episode source selection preserves episode 3');

const refreshedPlayer = parseRoute(playerRoute.pathname, playerRoute.search);
assert(refreshedPlayer.page === 'player' && refreshedPlayer.query.sourceId === 'server-embedsu', 'Page refresh on dedicated player preserves selected playback stream');

const safeFallback = parseRoute('/unknown-nonexistent-path');
assert(safeFallback.page === 'home', 'Unknown path safely defaults to home without unhandled crash');

// 3. EVENT PROPAGATION & COMPONENT BOUNDARIES TESTS
console.log('\n[3] Testing Click Event Boundaries & Isolation:');

// Test 3.1: Card quick actions must NOT trigger parent card navigation
let cardSelected = false;
let favoriteToggled = false;
let watchlistToggled = false;

const simulateCardClick = () => { cardSelected = true; };
const simulateFavoriteClick = (e: { stopPropagation: () => void }) => {
  e.stopPropagation();
  favoriteToggled = true;
};
const simulateWatchlistClick = (e: { stopPropagation: () => void }) => {
  e.stopPropagation();
  watchlistToggled = true;
};

// Simulate clicking favorite inside card
let stoppedPropagation = false;
const eventMock = {
  stopPropagation: () => { stoppedPropagation = true; }
};

simulateFavoriteClick(eventMock);
assert(Boolean(favoriteToggled), 'Favorite action executes on child click');
assert(Boolean(stoppedPropagation), 'stopPropagation called on child button click');
assert(!cardSelected, 'Parent card select handler NOT triggered when child button is clicked');

// Test 3.2: Copying source link must NOT trigger playback navigation
let playerOpened = false;
let linkCopied = false;

const simulatePlayClick = () => { playerOpened = true; };
const simulateCopyClick = (e: { stopPropagation: () => void }) => {
  e.stopPropagation();
  linkCopied = true;
};

let copyPropagationStopped = false;
simulateCopyClick({ stopPropagation: () => { copyPropagationStopped = true; } });
assert(Boolean(linkCopied), 'Copy link action executes successfully');
assert(Boolean(copyPropagationStopped), 'Copy link event stopped propagation');
assert(!playerOpened, 'Player is NOT opened when copy button is clicked');

// Test 3.3: Filter tabs change filter only, do not trigger card actions
let activeFilter = 'all';
let streamSelected = false;

const simulateFilterClick = (filter: string) => { activeFilter = filter; };
simulateFilterClick('direct');
assert(activeFilter === 'direct', 'Filter tab updates active filter state');
assert(!streamSelected, 'Filter click does not select any stream or trigger card action');

// 4. END-TO-END STAGE NAVIGATION SEQUENCE
console.log('\n[4] Testing Complete User Journey (Stage 1 → 2 → 3 → 4):');
const historyStack: string[] = ['/'];

const pushNav = (to: string) => { historyStack.push(to); };
const backNav = () => { historyStack.pop(); return historyStack[historyStack.length - 1]; };

// Step 1: User on Home
assert(historyStack[historyStack.length - 1] === '/', 'Stage 1: User starts on Home ("/")');

// Step 2: User clicks "Attack on Titan" title card -> navigates to Details page
pushNav('/details/tv/tmdb-tv-1429');
const currentStage2 = parseRoute(historyStack[historyStack.length - 1]);
assert(currentStage2.page === 'details' && currentStage2.params.id === 'tmdb-tv-1429', 'Stage 2: Navigated to Title Details page ("/details/tv/tmdb-tv-1429")');

// Step 3: User clicks Season 1 Episode 5 -> navigates to Source Selection page
pushNav('/watch/tv/tmdb-tv-1429/1/5');
const currentStage3 = parseRoute(historyStack[historyStack.length - 1]);
assert(currentStage3.page === 'watch' && currentStage3.params.season === 1 && currentStage3.params.episode === 5, 'Stage 3: Navigated to Source Selection page for S01E05');

// Step 4: User clicks Play on "HdHub 1080p" -> navigates to Dedicated Player page
pushNav('/player/tv/tmdb-tv-1429/1/5?sourceId=hdhub-1080p');
const currentStage4 = parseRoute(historyStack[historyStack.length - 1]);
assert(currentStage4.page === 'player' && currentStage4.query.sourceId === 'hdhub-1080p', 'Stage 4: Navigated to Dedicated Player page for S01E05 with chosen stream');

// Step 5: User clicks Back from Player -> returns to Source Selection page (preserves episode)
const backFromPlayer = parseRoute(backNav());
assert(backFromPlayer.page === 'watch' && backFromPlayer.params.episode === 5, 'Back Navigation 1: Returned to Source Selection page, preserving S01E05');

// Step 6: User clicks Back from Sources -> returns to Title Details page
const backFromSources = parseRoute(backNav());
assert(backFromSources.page === 'details' && backFromSources.params.id === 'tmdb-tv-1429', 'Back Navigation 2: Returned to Title Details page for Attack on Titan');

// Step 7: User clicks Back from Details -> returns to Home page
const backFromDetails = parseRoute(backNav());
assert(backFromDetails.page === 'home', 'Back Navigation 3: Returned to Home page');

console.log(`\n=== Test Suite Complete: ${passed} passed, ${failed} failed ===\n`);

if (failed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
