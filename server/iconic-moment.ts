import { db } from './db.js';
import { realQuotesService } from './quotes-service.js';
import { isEligibleForIconicMoment } from '../src/utils/iconicMoment.js';

const CACHE_HIT_TTL_MS = 30 * 24 * 3600 * 1000;
const CACHE_MISS_TTL_MS = 12 * 3600 * 1000;
const YOUTUBE_FETCH_TIMEOUT_MS = 6500;
const MAX_HTML_BYTES = 3 * 1024 * 1024;
const MIN_MATCH_SCORE = 35;

export interface IconicSeasonMoment {
  videoId: string;
  title: string;
  channelName?: string;
  durationText?: string;
  durationSeconds?: number;
  quote?: string;
  character?: string;
  episodeNumber?: number;
  episodeTitle?: string;
  seasonNumber: number;
  mediaType?: 'tv' | 'movie';
  source: 'quote-clip' | 'scene-search';
}

export interface YouTubeClipCandidate {
  videoId: string;
  title: string;
  channelName?: string;
  durationText?: string;
  durationSeconds: number | null;
  viewCount: number;
}

export interface IconicQueryContext {
  showTitle: string;
  seasonNumber: number;
  mediaType?: 'tv' | 'movie';
  year?: number;
  quote?: string;
  character?: string;
  episodeTitle?: string;
  excludeTitles?: string[];
}

export interface ResolveIconicMomentParams {
  tmdbId: number;
  mediaType?: 'tv' | 'movie';
  mediaId?: string;
  imdbId?: string;
  showTitle: string;
  status?: string;
  releaseDate?: string;
  year?: number;
  seasonNumber: number;
  seasonName?: string;
  airDate?: string;
  overview?: string;
  genres?: string[];
  excludeTitles?: string[];
  forceRefresh?: boolean;
  manual?: boolean;
}

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

const NEGATIVE_TITLE_RE =
  /\b(?:compilation|best\s+of|top\s+\d+|recap|summary|explained|ending\s+explained|reaction|reacts\s+to|review|breakdown|scenepack|scene\s+pack|edit|amv|gmvs?|tribute|remix|parody|10\s*hours?|1\s*hour|loop|full\s+episode|full\s+movie|interview|podcast|cast|bloopers|behind\s+the\s+scenes|trailer|teaser|ost|soundtrack|theme\s+song|karaoke|tutorial|tier\s+list)\b/i;

const POSITIVE_CLIP_RE =
  /\b(?:scene|clip|moment|iconic|confronts?|ending|finale|reveal|enters?|quote|classic)\b/i;

/**
 * Common franchise spin-off, sequel, prequel, and revival qualifiers that
 * must NOT match when the target title itself does not contain them
 * (e.g. prevents "Dexter: Resurrection", "Dexter: New Blood", "Dexter: Original Sin"
 * from bleeding into the original 2006 "Dexter" series).
 */
const SPINOFF_QUALIFIERS = [
  'resurrection',
  'new blood',
  'original sin',
  'origins',
  'revival',
  'reborn',
  'remake',
  'reboot',
  'spinoff',
  'spin off',
  'aftermath',
  'next generation',
  'generations',
  'chronicles',
  'dead city',
  'daryl dixon',
  'world beyond',
  'ones who live',
  'fear the',
  'animated',
  'born again',
  'bloodline',
  'legacy'
];

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'you', 'your', 'not', 'but',
  'from', 'have', 'was', 'were', 'are', 'can', 'will', 'just', 'all', 'out',
  'one', 'what', 'when', 'who', 'why', 'how', 'his', 'her', 'its', 'our',
  'their', 'been', 'being', 'there', 'here', 'then', 'than', 'into', 'over',
  'some', 'about', 'would', 'could', 'should', 'like', 'know', 'don', 'dont',
  'get', 'got', 'going', 'gonna', 'want', 'make', 'think', 'say', 'said'
]);

export function isValidYouTubeVideoId(id: unknown): id is string {
  return typeof id === 'string' && YOUTUBE_ID_RE.test(id.trim());
}

export function sanitizeMomentText(raw: unknown, maxLen = 180): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function parseDurationToSeconds(durationText?: string): number | null {
  if (!durationText || typeof durationText !== 'string') return null;
  const clean = durationText.trim();
  if (!/^\d{1,2}(?::\d{2}){1,2}$/.test(clean)) return null;
  const parts = clean.split(':').map(n => parseInt(n, 10));
  if (parts.some(n => !Number.isFinite(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

export function parseViewCountText(viewText?: string): number {
  if (!viewText || typeof viewText !== 'string') return 0;
  const numeric = viewText.replace(/[^0-9]/g, '');
  if (!numeric) return 0;
  const parsed = parseInt(numeric, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function normalizeForMatch(input: string): string {
  return input
    .toLowerCase()
    .replace(/f\*+c?k/g, 'fuck')
    .replace(/sh\*+t/g, 'shit')
    .replace(/b\*+ch/g, 'bitch')
    .replace(/m\*+f\*+/g, 'motherfuck')
    .replace(/motherf\*+ker/g, 'motherfucker')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSignificantWords(input: string, maxWords = 6): string[] {
  const normalized = normalizeForMatch(input);
  const words = normalized
    .split(' ')
    .filter(w => w.length >= 3 && !STOP_WORDS.has(w));
  return Array.from(new Set(words)).slice(0, maxWords);
}

/**
 * Derive exclusion phrases from sibling TMDB franchise titles
 * (e.g. target="Dexter", sibling="Dexter: Resurrection" -> excludes "resurrection").
 */
export function extractSiblingExclusionPhrases(
  targetTitle: string,
  siblingTitles: string[]
): string[] {
  const normTarget = normalizeForMatch(targetTitle);
  if (!normTarget) return [];

  const exclusions = new Set<string>();
  for (const sibling of siblingTitles) {
    const normSibling = normalizeForMatch(sibling);
    if (!normSibling || normSibling === normTarget) continue;

    if (normSibling.startsWith(`${normTarget} `)) {
      const remainder = normSibling.slice(normTarget.length).trim();
      if (remainder.length >= 3 && !/^(?:the|a|an|season|part|vol|movie|tv|series)$/i.test(remainder)) {
        exclusions.add(remainder);
      }
    } else if (normSibling.length >= 4 && !normTarget.includes(normSibling)) {
      exclusions.add(normSibling);
    }
  }
  return Array.from(exclusions).slice(0, 12);
}

function containsSpinOffOrExcludedPhrase(
  normCandidate: string,
  normTargetShow: string,
  excludeTitles?: string[]
): boolean {
  // Check explicit sibling/excluded phrases (from TMDB or caller)
  if (Array.isArray(excludeTitles)) {
    for (const rawExcl of excludeTitles) {
      const normExcl = normalizeForMatch(rawExcl);
      if (!normExcl || normExcl.length < 3) continue;
      if (normTargetShow.includes(normExcl)) continue;
      const escaped = normExcl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const phraseRe = new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`);
      if (phraseRe.test(normCandidate)) {
        return true;
      }
    }
  }

  // Check built-in spin-off / sequel / revival qualifiers not in the target show title
  for (const qualifier of SPINOFF_QUALIFIERS) {
    if (normTargetShow.includes(qualifier)) continue;
    const escaped = qualifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const qRe = new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`);
    if (qRe.test(normCandidate)) {
      return true;
    }
  }

  return false;
}

export function buildIconicSearchQueries(ctx: IconicQueryContext): Array<{
  query: string;
  source: 'quote-clip' | 'scene-search';
}> {
  const show = sanitizeMomentText(ctx.showTitle, 80);
  if (!show) return [];

  const isMovie = ctx.mediaType === 'movie';
  const yearHint =
    typeof ctx.year === 'number' && Number.isInteger(ctx.year) && ctx.year >= 1900 && ctx.year <= 2100
      ? String(ctx.year)
      : '';

  const queries: Array<{ query: string; source: 'quote-clip' | 'scene-search' }> = [];
  const seen = new Set<string>();
  const pushQuery = (q: string, source: 'quote-clip' | 'scene-search') => {
    const clean = q.replace(/\s+/g, ' ').trim();
    const key = clean.toLowerCase();
    if (clean.length < 4 || seen.has(key)) return;
    seen.add(key);
    queries.push({ query: clean, source });
  };

  const quote = ctx.quote ? sanitizeMomentText(ctx.quote, 90) : '';
  const character = ctx.character ? sanitizeMomentText(ctx.character, 40) : '';
  const episodeTitle = ctx.episodeTitle ? sanitizeMomentText(ctx.episodeTitle, 60) : '';

  if (quote) {
    const shortQuote = quote.split(/\s+/).slice(0, 8).join(' ').replace(/["“”]/g, '');
    pushQuery(`${show} ${yearHint} ${shortQuote} ${character} scene`, 'quote-clip');
    pushQuery(`${show} "${shortQuote}" clip`, 'quote-clip');
  }

  if (!isMovie && episodeTitle && character) {
    pushQuery(`${show} ${yearHint} ${episodeTitle} ${character} scene`, 'quote-clip');
  }

  // Keep YouTube queries clean without negative operators (YouTube narrows results too aggressively with -terms).
  // Spin-offs, revivals, wrong years, and wrong seasons are strictly filtered in scoreMomentClipCandidate.
  if (!isMovie && ctx.seasonNumber > 0) {
    pushQuery(`${show} season ${ctx.seasonNumber} iconic scene`, 'scene-search');
    pushQuery(`${show} s${String(ctx.seasonNumber).padStart(2, '0')} scene clip`, 'scene-search');
  } else {
    pushQuery(`${show} ${yearHint} iconic scene clip`, 'scene-search');
  }

  return queries.slice(0, 3);
}

function readRunsText(node: any): string {
  if (!node) return '';
  if (typeof node.simpleText === 'string') return node.simpleText;
  if (Array.isArray(node.runs)) {
    return node.runs.map((r: any) => (typeof r?.text === 'string' ? r.text : '')).join('');
  }
  return '';
}

export function parseYouTubeSearchResults(html: string): YouTubeClipCandidate[] {
  if (!html || typeof html !== 'string') return [];

  const results: YouTubeClipCandidate[] = [];
  const seen = new Set<string>();

  const initMatch = html.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (initMatch?.[1]) {
    try {
      const data = JSON.parse(initMatch[1]);
      const sections =
        data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
          ?.contents;

      if (Array.isArray(sections)) {
        for (const section of sections) {
          const entries = section?.itemSectionRenderer?.contents;
          if (!Array.isArray(entries)) continue;

          for (const entry of entries) {
            const vr = entry?.videoRenderer;
            const videoId = typeof vr?.videoId === 'string' ? vr.videoId.trim() : '';
            if (!isValidYouTubeVideoId(videoId) || seen.has(videoId)) continue;
            seen.add(videoId);

            const title = sanitizeMomentText(readRunsText(vr.title), 180);
            if (!title) continue;

            const durationText = sanitizeMomentText(readRunsText(vr.lengthText), 16) || undefined;
            const channelName = sanitizeMomentText(readRunsText(vr.ownerText || vr.longBylineText), 80) || undefined;
            const viewText = readRunsText(vr.viewCountText || vr.shortViewCountText);

            results.push({
              videoId,
              title,
              channelName,
              durationText,
              durationSeconds: parseDurationToSeconds(durationText),
              viewCount: parseViewCountText(viewText)
            });

            if (results.length >= 25) return results;
          }
        }
      }
    } catch {
      // Fall through silently if JSON shape shifts
    }
  }

  return results;
}

export function scoreMomentClipCandidate(
  candidate: YouTubeClipCandidate,
  ctx: IconicQueryContext
): number {
  if (!isValidYouTubeVideoId(candidate.videoId) || !candidate.title) return -999;

  const normTitle = normalizeForMatch(candidate.title);
  const normChannel = normalizeForMatch(candidate.channelName || '');
  const normShowTitle = normalizeForMatch(ctx.showTitle);
  const showWords = extractSignificantWords(ctx.showTitle, 4);

  // Must reference the show in either the title or the channel name.
  const hasShowMatch =
    showWords.length === 0 ||
    showWords.some(w => normTitle.includes(w) || normChannel.includes(w));
  if (!hasShowMatch) return -100;

  // Reject franchise spin-offs, sequels, revivals, and sibling shows (e.g. Dexter: Resurrection).
  if (containsSpinOffOrExcludedPhrase(normTitle, normShowTitle, ctx.excludeTitles)) {
    return -200;
  }
  if (containsSpinOffOrExcludedPhrase(normChannel, normShowTitle, ctx.excludeTitles)) {
    return -160;
  }

  // Reject explicit year mismatches (e.g. "Dexter (2025)" when target is original 2006 "Dexter").
  if (typeof ctx.year === 'number' && Number.isInteger(ctx.year) && ctx.year >= 1900) {
    const titleYears = Array.from(candidate.title.matchAll(/\b(19\d{2}|20\d{2})\b/g)).map(m =>
      parseInt(m[1], 10)
    );
    if (titleYears.length > 0 && !titleYears.includes(ctx.year)) {
      const hasFarYear = titleYears.some(y => Math.abs(y - ctx.year!) >= 5);
      // For TV shows, allow up to +9 years after premiere to cover later seasons (e.g. Dexter 2006-2013),
      // while rejecting much later revivals (e.g. 2021 / 2024 / 2025).
      const hasMismatchYear =
        ctx.mediaType === 'movie'
          ? hasFarYear
          : titleYears.some(y => y < ctx.year! - 2 || y > ctx.year! + 10);
      if (hasMismatchYear) {
        return -150;
      }
    }
  }

  // Reject explicit wrong-season clips (e.g. "Dexter Season 6" when matching Season 1).
  if (ctx.mediaType !== 'movie' && ctx.seasonNumber > 0) {
    const mentionedSeasons = new Set<number>();
    for (const m of candidate.title.matchAll(/\b(?:season\s*0*(\d{1,2})|s(\d{1,2})(?:e\d{1,2})?)\b/gi)) {
      const n = parseInt(m[1] || m[2], 10);
      if (Number.isFinite(n) && n > 0 && n <= 99) mentionedSeasons.add(n);
    }
    if (mentionedSeasons.size > 0 && !mentionedSeasons.has(ctx.seasonNumber)) {
      return -120;
    }
  }

  // Reject live streams (null duration) and overly long compilations / full episodes.
  if (candidate.durationSeconds === null) return -50;
  if (candidate.durationSeconds < 5 || candidate.durationSeconds > 300) return -60;

  let score = 0;

  // Show title words matched
  for (const w of showWords) {
    if (normTitle.includes(w)) score += 16;
    else if (normChannel.includes(w)) score += 8;
  }

  // Year match bonus
  if (typeof ctx.year === 'number' && candidate.title.includes(String(ctx.year))) {
    score += 12;
  }

  // Quote words matched (strongest signal for an iconic moment clip)
  if (ctx.quote) {
    const quoteWords = extractSignificantWords(ctx.quote, 6);
    let qMatches = 0;
    for (const w of quoteWords) {
      if (normTitle.includes(w) || (w.length >= 5 && normTitle.includes(w.slice(0, 5)))) {
        qMatches += 1;
      }
    }
    if (quoteWords.length > 0) {
      score += Math.min(48, qMatches * 18);
      if (qMatches === 0 && !ctx.character) {
        score -= 10;
      }
    }
  }

  // Character name match
  if (ctx.character) {
    const charWords = extractSignificantWords(ctx.character, 3);
    for (const w of charWords) {
      if (normTitle.includes(w)) score += 14;
    }
  }

  // Season hint match (e.g., "season 1", "s01", "s1") for TV shows
  if (ctx.mediaType !== 'movie' && ctx.seasonNumber > 0) {
    const padded = String(ctx.seasonNumber).padStart(2, '0');
    const seasonRe = new RegExp(`\\b(?:season\\s*0*${ctx.seasonNumber}|s(?:0?${ctx.seasonNumber}|${padded}))(?!\\d)`, 'i');
    if (seasonRe.test(candidate.title)) score += 16;
  }

  // Positive clip wording
  if (POSITIVE_CLIP_RE.test(candidate.title)) score += 10;

  // Ideal iconic scene duration (10s - 180s)
  if (candidate.durationSeconds >= 10 && candidate.durationSeconds <= 180) {
    score += 14;
  } else if (candidate.durationSeconds <= 240) {
    score += 6;
  }

  // View count credibility (logarithmic bonus)
  if (candidate.viewCount >= 1_000_000) score += 14;
  else if (candidate.viewCount >= 100_000) score += 10;
  else if (candidate.viewCount >= 10_000) score += 5;

  // Strong penalty for compilations, recaps, reactions, scenepacks, edits, trailers
  if (NEGATIVE_TITLE_RE.test(candidate.title)) {
    score -= 65;
  }

  // Slight bonus for official show/network channels
  if (/\b(?:official|showtime|hbo|netflix|amc|fx|paramount|apple\s*tv|prime\s*video|sony|warner)\b/i.test(candidate.channelName || '')) {
    score += 8;
  }

  return score;
}

async function fetchYouTubeSearchHtml(query: string): Promise<string | null> {
  const url = new URL('https://www.youtube.com/results');
  url.searchParams.set('search_query', query);
  url.searchParams.set('hl', 'en');
  url.searchParams.set('gl', 'US');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), YOUTUBE_FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });
    if (!res.ok) return null;
    const text = await res.text();
    if (text.length > MAX_HTML_BYTES) {
      return text.slice(0, MAX_HTML_BYTES);
    }
    return text;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function verifyYouTubeEmbeddable(videoId: string): Promise<boolean> {
  if (!isValidYouTubeVideoId(videoId)) return false;
  const oembedUrl = new URL('https://www.youtube.com/oembed');
  oembedUrl.searchParams.set('url', `https://www.youtube.com/watch?v=${videoId}`);
  oembedUrl.searchParams.set('format', 'json');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(oembedUrl.toString(), { signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function readCachedMoment(cacheKey: string): { hit: boolean; value: IconicSeasonMoment | null } {
  try {
    const row = db.getEditorialCode(cacheKey);
    const raw = row?.code || row?.value;
    const ts = row?.generatedAt || row?.updatedAt;
    if (!raw || !ts) return { hit: false, value: null };
    const age = Date.now() - new Date(ts).getTime();
    if (!Number.isFinite(age) || age < 0) return { hit: false, value: null };

    const parsed = JSON.parse(raw) as { moment: IconicSeasonMoment | null };
    if (!parsed || typeof parsed !== 'object' || !('moment' in parsed)) {
      return { hit: false, value: null };
    }
    const ttl = parsed.moment ? CACHE_HIT_TTL_MS : CACHE_MISS_TTL_MS;
    if (age >= ttl) return { hit: false, value: null };
    if (parsed.moment && !isValidYouTubeVideoId(parsed.moment.videoId)) {
      return { hit: false, value: null };
    }
    return { hit: true, value: parsed.moment };
  } catch {
    return { hit: false, value: null };
  }
}

export async function resolveIconicSeasonMoment(
  params: ResolveIconicMomentParams
): Promise<IconicSeasonMoment | null> {
  const mediaType: 'tv' | 'movie' = params.mediaType === 'movie' ? 'movie' : 'tv';
  const tmdbId = Math.floor(params.tmdbId);
  const seasonNumber = mediaType === 'movie' ? 0 : Math.floor(params.seasonNumber);
  const showTitle = sanitizeMomentText(params.showTitle, 120);

  if (!Number.isFinite(tmdbId) || tmdbId <= 0 || seasonNumber < 0 || seasonNumber > 100 || !showTitle) {
    return null;
  }

  // Strictly gate automatic lookups: TV series must be complete/ended; movies must be released.
  // When explicitly requested via the Iconic Moment button (`manual: true`), allow ongoing/released TV shows too
  // (blocking only explicitly unreleased future movies/seasons).
  const isDefaultEligible = isEligibleForIconicMoment({
    mediaType,
    status: params.status,
    releaseDate: params.releaseDate
  });
  if (!isDefaultEligible) {
    if (!params.manual) {
      return null;
    }
    const statusLower = String(params.status || '').trim().toLowerCase();
    const isUnreleasedStatus =
      /^(?:rumored|planned|in\s*production|post\s*production|upcoming|announced|pilot)$/.test(statusLower);
    const todayIso = new Date().toISOString().slice(0, 10);
    const rawDate = String(params.airDate || params.releaseDate || '').trim().slice(0, 10);
    const isFutureRelease = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) && rawDate > todayIso;
    if (isUnreleasedStatus || (mediaType === 'movie' && isFutureRelease)) {
      return null;
    }
  }

  // v2 key invalidates older unfiltered cache entries (e.g. spin-off bleed-through).
  const cacheKey =
    mediaType === 'movie'
      ? `iconic-moment-v2:movie:${tmdbId}`
      : `iconic-moment-v2:tv:${tmdbId}:s${seasonNumber}`;
  if (!params.forceRefresh) {
    const cached = readCachedMoment(cacheKey);
    if (cached.hit) return cached.value;
  }

  // Pull the top iconic quote from the existing live quotes engine.
  let quoteLine: string | undefined;
  let character: string | undefined;
  let episodeNumber: number | undefined;
  let episodeTitle: string | undefined;

  try {
    const qRes = await realQuotesService.getQuote({
      mediaId: params.mediaId || `tmdb-${mediaType}-${tmdbId}`,
      imdbId: params.imdbId,
      title: showTitle,
      mediaType,
      year: params.year,
      seasonNumber: mediaType === 'tv' ? seasonNumber : undefined,
      seasonName: mediaType === 'tv' ? params.seasonName : undefined,
      airDate: params.airDate || params.releaseDate,
      overview: params.overview,
      genres: params.genres
    });
    if (qRes?.type === 'quote' && qRes.line) {
      const candidateQuote = sanitizeMomentText(qRes.line, 180) || undefined;
      const candidateChar = sanitizeMomentText(qRes.character, 60) || undefined;
      const candidateEpTitle = sanitizeMomentText(qRes.episodeTitle, 100) || undefined;
      const normShowTitle = normalizeForMatch(showTitle);
      const quoteBlob = normalizeForMatch(
        `${candidateQuote || ''} ${candidateChar || ''} ${candidateEpTitle || ''}`
      );
      // Guard against quotes engine returning spin-off metadata for the same franchise
      if (!containsSpinOffOrExcludedPhrase(quoteBlob, normShowTitle, params.excludeTitles)) {
        quoteLine = candidateQuote;
        character = candidateChar;
        episodeNumber = typeof qRes.episodeNumber === 'number' ? qRes.episodeNumber : undefined;
        episodeTitle = candidateEpTitle;
      }
    }
  } catch {
    // Continue with scene search even if quote engine is unavailable.
  }

  const queryCtx: IconicQueryContext = {
    showTitle,
    seasonNumber,
    mediaType,
    year: params.year,
    quote: quoteLine,
    character,
    episodeTitle,
    excludeTitles: params.excludeTitles
  };

  const queries = buildIconicSearchQueries(queryCtx);
  let bestMatch: {
    candidate: YouTubeClipCandidate;
    score: number;
    source: 'quote-clip' | 'scene-search';
  } | null = null;
  let hadNetworkError = false;

  for (const { query, source } of queries) {
    const html = await fetchYouTubeSearchHtml(query);
    if (!html) {
      hadNetworkError = true;
      continue;
    }

    const candidates = parseYouTubeSearchResults(html);
    const ranked = candidates
      .map(candidate => ({
        candidate,
        score: scoreMomentClipCandidate(candidate, queryCtx),
        source
      }))
      .filter(entry => entry.score >= MIN_MATCH_SCORE)
      .sort((a, b) => b.score - a.score);

    for (const top of ranked.slice(0, 3)) {
      if (bestMatch && top.score <= bestMatch.score) break;
      const embeddable = await verifyYouTubeEmbeddable(top.candidate.videoId);
      if (embeddable) {
        bestMatch = top;
        break;
      }
    }

    // Stop early once we have a strong quote-matched clip.
    if (bestMatch && bestMatch.source === 'quote-clip' && bestMatch.score >= 65) {
      break;
    }
  }

  const moment: IconicSeasonMoment | null = bestMatch
    ? {
        videoId: bestMatch.candidate.videoId,
        title: bestMatch.candidate.title,
        channelName: bestMatch.candidate.channelName,
        durationText: bestMatch.candidate.durationText,
        durationSeconds: bestMatch.candidate.durationSeconds ?? undefined,
        quote: quoteLine,
        character,
        episodeNumber,
        episodeTitle,
        seasonNumber,
        mediaType,
        source: bestMatch.source
      }
    : null;

  if (!hadNetworkError || moment) {
    try {
      db.saveEditorialCode(
        cacheKey,
        JSON.stringify({ moment }),
        moment ? 'iconic-moment-hit' : 'iconic-moment-miss'
      );
    } catch {
      // ignore cache write errors
    }
  }

  return moment;
}
