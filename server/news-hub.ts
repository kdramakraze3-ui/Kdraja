import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDynamicEvents, DynamicEventSummary } from './trending-theme.js';
import { tmdb } from './tmdb.js';

export const NEWS_REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours
const NEWS_CACHE_VERSION = 3;
const NEWS_CACHE_PATH = path.resolve(process.cwd(), 'data', 'news_hub_cache.json');
const FETCH_TIMEOUT_MS = 8000;
const OG_IMAGE_TIMEOUT_MS = 3500;

export type BuzzContentType =
  | 'news'
  | 'interview'
  | 'podcast'
  | 'theory'
  | 'trailer'
  | 'celebrity'
  | 'industry'
  | 'fandom';

export interface NewsHubArticleBlock {
  type: 'heading' | 'paragraph' | 'quote' | 'list';
  text?: string;
  items?: string[];
}

export interface NewsHubComment {
  author: string;
  body: string;
  score?: number;
  createdAt?: string;
}

export interface NewsHubArticleContent {
  id: string;
  title: string;
  subtitle?: string;
  publisher: string;
  author?: string;
  publishedAt: string;
  dateLabel: string;
  readTime: string;
  category: string;
  imageUrl?: string;
  canonicalUrl: string;
  videoEmbedUrl?: string;
  blocks: NewsHubArticleBlock[];
  comments?: NewsHubComment[];
  extractionMode: 'full' | 'rss' | 'reddit' | 'summary';
  fetchedAt: string;
}

export interface NewsHubItem {
  id: string;
  title: string;
  summary: string;
  source: string;
  feedOrigin: 'google-news' | 'rss' | 'youtube';
  publisher: string;
  author?: string;
  category: string;
  publishedAt: string;
  dateLabel: string;
  readTime: string;
  articleUrl: string;
  imageUrl?: string;
  accentColor: string;
  eventId?: string;
  eventTitle?: string;
  eventCountdown?: string;
  eventStatus?: 'upcoming' | 'released' | 'live';
  mediaType?: 'movie' | 'tv';
  tmdbId?: number;
  inAppUrl?: string;
  relevanceScore: number;

  // Rich BUZZ Culture Hub properties
  contentType: BuzzContentType;
  isSpeculation?: boolean;
  communitySource?: string;
  videoEmbedUrl?: string;
  videoDuration?: string;
  audioUrl?: string;
  channelTitle?: string;
  rssBlocks?: NewsHubArticleBlock[];
  engagement?: {
    views?: string;
    upvotes?: number;
    comments?: number;
    readTime?: string;
    popularityLabel?: string;
  };
  titleMatch?: {
    tmdbId: number;
    mediaType: 'movie' | 'tv';
    title: string;
    posterUrl?: string;
    backdropUrl?: string;
    year?: number;
  };
}

export interface NewsHubEventContext {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  status: 'upcoming' | 'released' | 'live';
  countdownLabel: string;
  releaseDate: string | null;
  accentColor: string;
  backdropUrl: string;
  posterUrl: string;
  mediaType?: 'movie' | 'tv';
  tmdbId?: number;
  articleCount: number;
}

export interface NewsHubSourceHealth {
  name: string;
  count: number;
  status: 'ok' | 'degraded';
}

export interface NewsHubResponse {
  items: NewsHubItem[];
  activeEvents: NewsHubEventContext[];
  sources: NewsHubSourceHealth[];
  lastSyncedAt: string;
  nextRefreshAt: string;
  refreshIntervalMs: number;
  cacheHit: boolean;
}

export type BuzzItem = NewsHubItem;
export type BuzzFeedResponse = NewsHubResponse;

interface DiskNewsCache {
  version?: number;
  lastSyncedAt: string;
  expiresAt: number;
  payload: Omit<NewsHubResponse, 'cacheHit'>;
}

interface RawFeedEntry {
  title: string;
  link: string;
  description: string;
  contentEncoded: string;
  pubDate: string;
  author?: string;
  categories: string[];
  sourceName: string;
  feedOrigin: 'google-news' | 'rss' | 'youtube';
  publisherHint?: string;
  imageUrl?: string;
  hintedEventId?: string;
  forcedContentType?: BuzzContentType;
  videoEmbedUrl?: string;
  audioUrl?: string;
  communitySourceHint?: string;
  viewsRaw?: number;
  stripSourceSuffix?: boolean;
  isGoogleNewsWrapper?: boolean;
}

let memoryCache: DiskNewsCache | null = null;
let inFlightBuild: Promise<NewsHubResponse> | null = null;

// Built-in curated Title Resolution Index for authentic connections
const POPULAR_TITLE_CATALOG: Array<{
  names: string[];
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  canonicalTitle: string;
  posterUrl?: string;
  backdropUrl?: string;
  year?: number;
}> = [
  {
    names: ['avengers doomsday', 'avengers: doomsday', 'doomsday'],
    tmdbId: 1003596,
    mediaType: 'movie',
    canonicalTitle: 'Avengers: Doomsday',
    posterUrl: 'https://image.tmdb.org/t/p/w500/vEfc6KRianTgAw66NXxNtHX0zap.jpg',
    year: 2026
  },
  {
    names: ['avengers secret wars', 'secret wars'],
    tmdbId: 1003598,
    mediaType: 'movie',
    canonicalTitle: 'Avengers: Secret Wars',
    year: 2027
  },
  {
    names: ['thunderbolts', 'thunderbolts*'],
    tmdbId: 986056,
    mediaType: 'movie',
    canonicalTitle: 'Thunderbolts*',
    posterUrl: 'https://image.tmdb.org/t/p/w500/m9EtP1YrzvhivkFfkS1LsmEdwAs.jpg',
    year: 2025
  },
  {
    names: ['superman', 'superman: legacy', 'david corenswet superman'],
    tmdbId: 1064213,
    mediaType: 'movie',
    canonicalTitle: 'Superman',
    year: 2025
  },
  {
    names: ['dune: part three', 'dune part 3', 'dune 3', 'dune messiah'],
    tmdbId: 1222248,
    mediaType: 'movie',
    canonicalTitle: 'Dune: Part Three',
    year: 2026
  },
  {
    names: ['dune: part two', 'dune part 2', 'dune 2'],
    tmdbId: 693134,
    mediaType: 'movie',
    canonicalTitle: 'Dune: Part Two',
    year: 2024
  },
  {
    names: ['sonic the hedgehog 4', 'sonic 4'],
    tmdbId: 1401586,
    mediaType: 'movie',
    canonicalTitle: 'Sonic the Hedgehog 4',
    posterUrl: 'https://image.tmdb.org/t/p/w500/2My6vTecuabZhyIQh9VFBvpz97x.jpg',
    year: 2027
  },
  {
    names: ['sonic the hedgehog 3', 'sonic 3'],
    tmdbId: 939243,
    mediaType: 'movie',
    canonicalTitle: 'Sonic the Hedgehog 3',
    year: 2024
  },
  {
    names: ['fantastic four', 'the fantastic four: first steps', 'fantastic 4'],
    tmdbId: 75780,
    mediaType: 'movie',
    canonicalTitle: 'The Fantastic Four: First Steps',
    year: 2025
  },
  {
    names: ['spider-man: beyond the spider-verse', 'beyond the spider-verse', 'spider-verse 3'],
    tmdbId: 569094,
    mediaType: 'movie',
    canonicalTitle: 'Spider-Man: Beyond the Spider-Verse',
    year: 2026
  },
  {
    names: ['mission: impossible', 'mission impossible', 'the final reckoning', 'dead reckoning'],
    tmdbId: 575264,
    mediaType: 'movie',
    canonicalTitle: 'Mission: Impossible – The Final Reckoning',
    year: 2025
  },
  {
    names: ['avatar: fire and ash', 'avatar 3', 'fire and ash'],
    tmdbId: 83533,
    mediaType: 'movie',
    canonicalTitle: 'Avatar: Fire and Ash',
    year: 2025
  },
  {
    names: ['deadpool & wolverine', 'deadpool and wolverine', 'deadpool 3'],
    tmdbId: 533535,
    mediaType: 'movie',
    canonicalTitle: 'Deadpool & Wolverine',
    year: 2024
  },
  {
    names: ['gladiator ii', 'gladiator 2'],
    tmdbId: 558449,
    mediaType: 'movie',
    canonicalTitle: 'Gladiator II',
    year: 2024
  },
  {
    names: ['severance', 'lumon', 'mark scout'],
    tmdbId: 97951,
    mediaType: 'tv',
    canonicalTitle: 'Severance',
    year: 2022
  },
  {
    names: ['stranger things', 'hawkins', 'stranger things 5'],
    tmdbId: 66732,
    mediaType: 'tv',
    canonicalTitle: 'Stranger Things',
    year: 2016
  },
  {
    names: ['the last of us', 'ellie and joel', 'last of us season 2'],
    tmdbId: 100088,
    mediaType: 'tv',
    canonicalTitle: 'The Last of Us',
    year: 2023
  },
  {
    names: ['the white lotus', 'white lotus'],
    tmdbId: 111803,
    mediaType: 'tv',
    canonicalTitle: 'The White Lotus',
    year: 2021
  },
  {
    names: ['squid game', 'squid game season 2'],
    tmdbId: 93405,
    mediaType: 'tv',
    canonicalTitle: 'Squid Game',
    year: 2021
  },
  {
    names: ['one piece', 'straw hat pirates', 'monkey d. luffy'],
    tmdbId: 111110,
    mediaType: 'tv',
    canonicalTitle: 'One Piece (Live Action)',
    year: 2023
  },
  {
    names: ['demon slayer', 'kimetsu no yaiba', 'infinity castle'],
    tmdbId: 85937,
    mediaType: 'tv',
    canonicalTitle: 'Demon Slayer: Kimetsu no Yaiba',
    year: 2019
  },
  {
    names: ['solo leveling', 'sung jinwoo'],
    tmdbId: 209867,
    mediaType: 'tv',
    canonicalTitle: 'Solo Leveling',
    year: 2024
  },
  {
    names: ['bleach: thousand-year blood war', 'thousand-year blood war', 'ichigo kurosaki'],
    tmdbId: 30984,
    mediaType: 'tv',
    canonicalTitle: 'Bleach: Thousand-Year Blood War',
    year: 2004
  },
  {
    names: ['jujutsu kaisen', 'gojo satoru', 'shibuya incident'],
    tmdbId: 95479,
    mediaType: 'tv',
    canonicalTitle: 'Jujutsu Kaisen',
    year: 2020
  },
  {
    names: ['house of the dragon', 'targaryen'],
    tmdbId: 94997,
    mediaType: 'tv',
    canonicalTitle: 'House of the Dragon',
    year: 2022
  },
  {
    names: ['the bear', 'carmy', 'the original beef'],
    tmdbId: 139630,
    mediaType: 'tv',
    canonicalTitle: 'The Bear',
    year: 2022
  },
  {
    names: ['andor', 'cassian andor'],
    tmdbId: 83867,
    mediaType: 'tv',
    canonicalTitle: 'Andor',
    year: 2022
  },
  {
    names: ['nosferatu', 'robert eggers nosferatu'],
    tmdbId: 426063,
    mediaType: 'movie',
    canonicalTitle: 'Nosferatu',
    year: 2024
  },
  {
    names: ['wicked', 'elphaba', 'glinda'],
    tmdbId: 402431,
    mediaType: 'movie',
    canonicalTitle: 'Wicked',
    year: 2024
  }
];

function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  const named: Record<string, string> = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
    '&nbsp;': ' ',
    '&rsquo;': '’',
    '&lsquo;': '‘',
    '&rdquo;': '”',
    '&ldquo;': '“',
    '&mdash;': '—',
    '&ndash;': '–',
    '&hellip;': '…'
  };
  let out = input.replace(
    /&(?:amp|lt|gt|quot|#39|apos|nbsp|rsquo|lsquo|rdquo|ldquo|mdash|ndash|hellip);/gi,
    m => named[m.toLowerCase()] || m
  );
  out = out.replace(/&#(\d+);/g, (_m, dec) => {
    const code = Number(dec);
    return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
  });
  out = out.replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
    const code = parseInt(hex, 16);
    return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
  });
  return out;
}

function stripCdata(raw: string): string {
  return raw.replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, '$1').trim();
}

function cleanPlainText(raw: string): string {
  if (!raw) return '';
  const decoded = decodeHtmlEntities(stripCdata(raw));
  const noTags = decoded
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(noTags).replace(/\s+/g, ' ').trim();
}

function extractTagValue(xml: string, tagName: string): string {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i');
  const match = xml.match(re);
  return match ? stripCdata(match[1]) : '';
}

function extractAllTagValues(xml: string, tagName: string): string[] {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'gi');
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const clean = cleanPlainText(m[1]);
    if (clean) out.push(clean);
  }
  return out;
}

function extractAttrUrl(tagXml: string, attrName: string): string {
  const re = new RegExp(`${attrName}\\s*=\\s*["']([^"']+)["']`, 'i');
  const m = tagXml.match(re);
  const val = m ? decodeHtmlEntities(m[1]).trim() : '';
  return /^https?:\/\//i.test(val) ? val : '';
}

function extractImageFromItemXml(itemXml: string, rawHtmlParts: string[]): string | undefined {
  // 1. Check enclosure, media:content, media:thumbnail
  const enclosureTags = itemXml.match(/<(?:enclosure|media:content|media:thumbnail)\b[^>]*>/gi) || [];
  for (const tag of enclosureTags) {
    const url = extractAttrUrl(tag, 'url');
    if (url && !/\.(mp3|mp4|m4a|wav)$/i.test(url)) {
      return url;
    }
  }

  // 2. Check <img src="..."> inside description or content:encoded
  for (const html of rawHtmlParts) {
    const decoded = decodeHtmlEntities(stripCdata(html));
    const imgMatch = decoded.match(/<img\b[^>]*\bsrc\s*=\s*["'](https?:\/\/[^"']+)["'][^>]*>/i);
    if (imgMatch && imgMatch[1]) {
      const candidate = imgMatch[1].trim();
      if (!/1x1|pixel|spacer|doubleclick|googleusercontent\.com\/.*=s16/i.test(candidate)) {
        return candidate;
      }
    }
  }

  return undefined;
}

function unwrapRedirectUrl(rawUrl: string): string {
  const cleaned = cleanPlainText(rawUrl);
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    if (/(^|\.)bing\.com$/i.test(parsed.hostname) && parsed.pathname.toLowerCase().includes('/news/apiclick')) {
      const target = parsed.searchParams.get('url');
      if (target && /^https?:\/\//i.test(target)) {
        return target;
      }
    }
  } catch {
    // ignore malformed URL
  }
  return cleaned;
}

function isSocialLoginWallUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
    return (
      host === 'facebook.com' ||
      host.endsWith('.facebook.com') ||
      host === 'instagram.com' ||
      host.endsWith('.instagram.com') ||
      host === 'x.com' ||
      host === 'twitter.com' ||
      host === 'tiktok.com' ||
      host.endsWith('.tiktok.com')
    );
  } catch {
    return false;
  }
}

function parseRssXml(
  xmlText: string,
  meta: {
    sourceName: string;
    feedOrigin: 'google-news' | 'rss' | 'youtube';
    hintedEventId?: string;
    forcedContentType?: BuzzContentType;
    stripSourceSuffix?: boolean;
  }
): RawFeedEntry[] {
  const items: RawFeedEntry[] = [];
  const itemMatches = xmlText.match(/<item\b[\s\S]*?<\/item>/gi) || [];

  for (const itemXml of itemMatches) {
    const titleRaw = extractTagValue(itemXml, 'title');
    const linkRaw = extractTagValue(itemXml, 'link');
    const descRaw = extractTagValue(itemXml, 'description');
    const contentRaw = extractTagValue(itemXml, 'content:encoded');
    const pubDateRaw = extractTagValue(itemXml, 'pubDate');
    const authorRaw = extractTagValue(itemXml, 'dc:creator') || extractTagValue(itemXml, 'author');
    const sourceTagVal =
      extractTagValue(itemXml, 'News:Source') ||
      extractTagValue(itemXml, 'news:source') ||
      extractTagValue(itemXml, 'source');
    const categories = extractAllTagValues(itemXml, 'category');

    const title = cleanPlainText(titleRaw);
    const link = unwrapRedirectUrl(linkRaw);
    if (!title || !/^https?:\/\//i.test(link) || isSocialLoginWallUrl(link)) continue;

    const imageUrl = extractImageFromItemXml(itemXml, [contentRaw, descRaw]);
    const isGoogleWrapper = /^https?:\/\/news\.google\.com\//i.test(link);

    items.push({
      title,
      link,
      description: descRaw,
      contentEncoded: contentRaw,
      pubDate: cleanPlainText(pubDateRaw),
      author: cleanPlainText(authorRaw) || undefined,
      categories,
      sourceName: meta.sourceName,
      feedOrigin: isGoogleWrapper ? 'google-news' : meta.feedOrigin,
      publisherHint: cleanPlainText(sourceTagVal) || undefined,
      imageUrl,
      hintedEventId: meta.hintedEventId,
      forcedContentType: meta.forcedContentType,
      stripSourceSuffix: meta.stripSourceSuffix || isGoogleWrapper,
      isGoogleNewsWrapper: isGoogleWrapper
    });
  }

  return items;
}

function parseAtomXml(
  xmlText: string,
  meta: {
    sourceName: string;
    feedOrigin: 'youtube';
    forcedContentType: BuzzContentType;
  }
): RawFeedEntry[] {
  const items: RawFeedEntry[] = [];
  const entryMatches = xmlText.match(/<entry\b[\s\S]*?<\/entry>/gi) || [];

  for (const entryXml of entryMatches) {
    const titleRaw = extractTagValue(entryXml, 'title');
    const title = cleanPlainText(titleRaw);
    const videoId = extractTagValue(entryXml, 'yt:videoId');
    const published = extractTagValue(entryXml, 'published');
    const mediaGroup = extractTagValue(entryXml, 'media:group') || entryXml;
    const descRaw = extractTagValue(mediaGroup, 'media:description');
    const thumbTag = mediaGroup.match(/<media:thumbnail\b[^>]*>/i)?.[0] || '';
    const thumbUrl = extractAttrUrl(thumbTag, 'url') || (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '');

    const statTag = entryXml.match(/<media:statistics\b[^>]*>/i)?.[0] || '';
    const viewsAttr = statTag ? statTag.match(/views\s*=\s*["'](\d+)["']/i)?.[1] : undefined;
    const viewsRaw = viewsAttr ? Number(viewsAttr) : undefined;

    let link = extractAttrUrl(entryXml.match(/<link\b[^>]*rel=["']alternate["'][^>]*>/i)?.[0] || '', 'href');
    if (!link && videoId) {
      link = `https://www.youtube.com/watch?v=${videoId}`;
    }

    if (!title || !link) continue;

    const videoEmbedUrl = videoId ? `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0` : undefined;

    items.push({
      title,
      link,
      description: descRaw || '',
      contentEncoded: '',
      pubDate: cleanPlainText(published),
      categories: ['Video', meta.forcedContentType === 'trailer' ? 'Trailer' : 'Interview'],
      sourceName: meta.sourceName,
      feedOrigin: 'youtube',
      publisherHint: meta.sourceName,
      imageUrl: thumbUrl,
      forcedContentType: meta.forcedContentType,
      videoEmbedUrl,
      viewsRaw
    });
  }

  return items;
}

async function fetchTextWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36 PineappleBuzz/2.0'
      }
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchOgImage(articleUrl: string): Promise<string | undefined> {
  if (!articleUrl || articleUrl.includes('news.google.com/')) return undefined;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OG_IMAGE_TIMEOUT_MS);
  try {
    const res = await fetch(articleUrl, {
      signal: controller.signal,
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
      },
      redirect: 'follow'
    });
    if (!res.ok) return undefined;
    const html = (await res.text()).slice(0, 60000);
    const patterns = [
      /<meta[^>]+property\s*=\s*["']og:image["'][^>]+content\s*=\s*["']([^"']+)["']/i,
      /<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+property\s*=\s*["']og:image["']/i,
      /<meta[^>]+name\s*=\s*["']twitter:image(?::src)?["'][^>]+content\s*=\s*["']([^"']+)["']/i
    ];
    for (const pattern of patterns) {
      const match = html.match(pattern);
      if (match && match[1]) {
        const candidate = decodeHtmlEntities(match[1]).trim();
        if (/^https?:\/\//i.test(candidate)) {
          return candidate;
        }
      }
    }
    return undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

function cleanEventSearchTitle(title: string): string {
  return title
    .replace(/^Live #1:\s*/i, '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildEventAliases(event: DynamicEventSummary): string[] {
  const cleaned = cleanEventSearchTitle(event.title);
  const aliases = new Set<string>();
  if (cleaned.length >= 4) aliases.add(cleaned.toLowerCase());

  const colonIdx = cleaned.indexOf(':');
  if (colonIdx > 0) {
    const head = cleaned.slice(0, colonIdx).trim().toLowerCase();
    const tail = cleaned.slice(colonIdx + 1).trim().toLowerCase();
    if (head.length >= 5) aliases.add(head);
    if (tail.length >= 6 && !['part two', 'part three', 'part 2', 'part 3', 'season 2'].includes(tail)) {
      aliases.add(tail);
    }
  }

  const stem = cleaned.replace(/\s+(?:part\s+)?(?:\d+|ii|iii|iv|v)$/i, '').trim().toLowerCase();
  if (stem.length >= 5) aliases.add(stem);

  return Array.from(aliases);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchArticleToEvent(
  textLower: string,
  events: DynamicEventSummary[],
  hintedEventId?: string
): { event: DynamicEventSummary; score: number } | null {
  let best: { event: DynamicEventSummary; score: number } | null = null;

  for (const event of events) {
    const aliases = buildEventAliases(event);
    let score = 0;
    for (const alias of aliases) {
      if (alias.length < 4) continue;
      const boundaryRegex = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(alias)}(?:$|[^a-z0-9])`, 'i');
      if (boundaryRegex.test(textLower)) {
        score = Math.max(score, alias.length >= 10 ? 10 : 7);
      }
    }
    if (hintedEventId && event.id === hintedEventId) {
      score += 4;
    }
    if (score >= 6 && (!best || score > best.score)) {
      best = { event, score };
    }
  }

  return best;
}

function resolveMatchingTitle(textLower: string, matchedEvent?: DynamicEventSummary | null) {
  if (matchedEvent && matchedEvent.tmdbId && matchedEvent.mediaType) {
    return {
      tmdbId: matchedEvent.tmdbId,
      mediaType: matchedEvent.mediaType,
      title: cleanEventSearchTitle(matchedEvent.title),
      posterUrl: matchedEvent.posterUrl,
      backdropUrl: matchedEvent.backdropUrl
    };
  }

  for (const cat of POPULAR_TITLE_CATALOG) {
    for (const alias of cat.names) {
      const boundary = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(alias)}(?:$|[^a-z0-9])`, 'i');
      if (boundary.test(textLower)) {
        return {
          tmdbId: cat.tmdbId,
          mediaType: cat.mediaType,
          title: cat.canonicalTitle,
          posterUrl: cat.posterUrl,
          backdropUrl: cat.backdropUrl,
          year: cat.year
        };
      }
    }
  }

  return undefined;
}

function normalizePublisherName(rawPublisher: string | undefined, fallbackSource: string, link: string): string {
  const candidate = (rawPublisher || '').trim() || (fallbackSource || '').trim();
  if (/screen\s*rant/i.test(candidate) || /screenrant\.com/i.test(link)) return 'Screen Rant';
  if (/collider/i.test(candidate) || /collider\.com/i.test(link)) return 'Collider';
  if (/\bcbr\b/i.test(candidate) || /cbr\.com/i.test(link)) return 'CBR';
  if (/comicbook/i.test(candidate) || /comicbook\.com/i.test(link)) return 'ComicBook.com';
  if (/movieweb/i.test(candidate) || /movieweb\.com/i.test(link)) return 'MovieWeb';
  if (/slashfilm|\/film/i.test(candidate) || /slashfilm\.com/i.test(link)) return '/Film';
  if (/indiewire/i.test(candidate) || /indiewire\.com/i.test(link)) return 'IndieWire';
  if (/flickdirect/i.test(candidate) || /flickdirect\.com/i.test(link)) return 'FlickDirect';
  if (/fandomwire/i.test(candidate) || /fandomwire\.com/i.test(link)) return 'FandomWire';
  if (/her\s*campus/i.test(candidate) || /hercampus\.com/i.test(link)) return 'Her Campus';
  if (/the\s*tab/i.test(candidate) || /thetab\.com/i.test(link)) return 'The Tab';
  if (/the\s*direct/i.test(candidate) || /thedirect\.com/i.test(link)) return 'The Direct';
  if (/entertainment\s*tonight|\bet\s*online\b/i.test(candidate) || /etonline\.com/i.test(link)) return 'Entertainment Tonight';
  if (/variety/i.test(candidate) || /variety\.com/i.test(link)) return 'Variety';
  if (/deadline/i.test(candidate) || /deadline\.com/i.test(link)) return 'Deadline';
  if (/hollywood\s*reporter/i.test(candidate) || /hollywoodreporter\.com/i.test(link)) return 'The Hollywood Reporter';
  if (/anime\s*news\s*network/i.test(candidate) || /animenewsnetwork\.com/i.test(link)) return 'Anime News Network';
  if (/rotten\s*tomatoes\s*trailers/i.test(candidate)) return 'Rotten Tomatoes Trailers';
  if (/marvel\s*studios/i.test(candidate)) return 'Marvel Studios';
  if (/reddit/i.test(candidate) || /reddit\.com/i.test(link)) return 'Reddit';
  if (/ign\b/i.test(candidate) || /ign\.com/i.test(link)) return 'IGN';
  if (/gamesradar/i.test(candidate) || /gamesradar\.com/i.test(link)) return 'GamesRadar+';
  if (/people/i.test(candidate) || /people\.com/i.test(link)) return 'People';
  if (/abc\s*news/i.test(candidate) || /abcnews\./i.test(link)) return 'ABC News';
  if (/yahoo/i.test(candidate) || /yahoo\.com/i.test(link)) return 'Yahoo Entertainment';
  if (/just\s*jared/i.test(candidate) || /justjared\.com/i.test(link)) return 'Just Jared';
  if (/bing\s*news|reddit\s*bing|reddit\s*discussions|reddit\s*theories|cast\s*buzz|google\s*news/i.test(candidate)) {
    try {
      const host = new URL(link).hostname.replace(/^www\./, '');
      const stem = host.split('.')[0];
      if (stem && stem !== 'news' && stem !== 'bing') {
        return stem.charAt(0).toUpperCase() + stem.slice(1);
      }
    } catch {
      // ignore
    }
  }
  return candidate || 'Entertainment Press';
}

function normalizeTitleForDedup(title: string): string {
  return title
    .toLowerCase()
    .replace(/['"’‘“”]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferSubredditLabel(textLower: string, contextLower = ''): string {
  const combined = `${textLower} ${contextLower}`;
  if (/r\/mcutheories/i.test(combined)) return 'r/MCUTheories';
  if (/r\/marveltheories/i.test(combined)) return 'r/MarvelTheories';
  if (/r\/marvelstudios/i.test(combined)) return 'r/marvelstudios';
  if (/r\/dc_cinematic/i.test(combined)) return 'r/DC_Cinematic';
  if (/r\/dune/i.test(combined)) return 'r/dune';
  if (/r\/spiderman/i.test(combined)) return 'r/Spiderman';
  if (/r\/starwars/i.test(combined)) return 'r/StarWars';
  if (/r\/anime/i.test(combined)) return 'r/anime';
  if (/doomsday|secret wars|avenger|doctor doom|x-men|mutant|mcu|marvel|thunderbolts|fantastic four/i.test(combined)) {
    return /theory|theories|rumor|leak|battleworld|variant|doctor doom/i.test(combined)
      ? 'r/MCUTheories'
      : 'r/marvelstudios';
  }
  if (/spider-?man|spider-?verse|brand new day/i.test(combined)) return 'r/Spiderman';
  if (/dune|messiah|arrakis|atreides/i.test(combined)) return 'r/dune';
  if (/batman|superman|supergirl|clayface|dc universe|dcu|gotham/i.test(combined)) return 'r/DC_Cinematic';
  if (/star wars|mandalorian|grogu|maul|jedi/i.test(combined)) return 'r/StarWars';
  if (/anime|manga|demon slayer|solo leveling|jujutsu|one piece|shonen/i.test(combined)) return 'r/anime';
  if (/series|season|episode|hbo|netflix|television/i.test(combined)) return 'r/television';
  return 'r/FanTheories';
}

function inferContentTypeAndSpeculation(
  entry: RawFeedEntry,
  headlineLower: string,
  categoriesLower: string
): { contentType: BuzzContentType; isSpeculation: boolean; communitySource?: string } {
  if (entry.audioUrl || entry.forcedContentType === 'podcast') {
    return {
      contentType: 'podcast',
      isSpeculation: false
    };
  }

  if (entry.forcedContentType) {
    if (
      entry.forcedContentType === 'theory' &&
      /\b(box office|projection|projections|opening weekend|ticket sales)\b/i.test(headlineLower) &&
      !/\b(reddit|r\/[a-z0-9_]+|theory|theories|fan theory|rumor)\b/i.test(headlineLower)
    ) {
      return { contentType: 'news', isSpeculation: false };
    }
    const isSpec = entry.forcedContentType === 'theory';
    return {
      contentType: entry.forcedContentType,
      isSpeculation: isSpec,
      communitySource: isSpec
        ? entry.communitySourceHint || inferSubredditLabel(headlineLower, entry.sourceName.toLowerCase())
        : undefined
    };
  }

  // Reddit / Theory detection
  if (
    entry.sourceName.includes('Reddit') ||
    entry.link.includes('reddit.com') ||
    entry.publisherHint?.toLowerCase() === 'reddit' ||
    /\br\/[a-z0-9_]+\b/i.test(headlineLower)
  ) {
    return {
      contentType: 'theory',
      isSpeculation: true,
      communitySource: inferSubredditLabel(headlineLower, entry.sourceName.toLowerCase())
    };
  }

  // Video Trailers & First Looks
  if (
    /trailer|teaser|first look|sneak peek|special look|clip release|official trailer/i.test(headlineLower) ||
    /trailer|teaser/.test(categoriesLower)
  ) {
    return { contentType: 'trailer', isSpeculation: false };
  }

  // Interviews & Podcasts
  if (
    /podcast|episode \d+|actors on actors|happy sad confused|in conversation|audio series/i.test(headlineLower) ||
    /podcast/.test(categoriesLower)
  ) {
    return { contentType: 'podcast', isSpeculation: false };
  }

  if (
    /interview|talks with|speaks on|breaks down|discusses how|reveals why|opens up about|reflects on|explains the/i.test(
      headlineLower
    ) ||
    /interview/.test(categoriesLower)
  ) {
    return { contentType: 'interview', isSpeculation: false };
  }

  // Fandom & Anime
  if (
    /anime|manga|ghibli|crunchyroll|otaku|shonen|cosplay|comic-con/i.test(headlineLower) ||
    /anime news network/i.test(entry.sourceName)
  ) {
    return { contentType: 'fandom', isSpeculation: false };
  }

  // Celebrity & Industry / Casting
  if (
    /cast|casting|joins cast|star in|director|awards|oscar|emmy|box office|premiere|red carpet|industry/i.test(
      headlineLower
    ) ||
    /casting|celebrity|box office/.test(categoriesLower)
  ) {
    return { contentType: 'celebrity', isSpeculation: false };
  }

  // Community fan theories / rumours outside Reddit
  if (
    /fan theory|theory suggests|hidden detail|easter egg|rumour|rumor|leaks suggest|plot hole/i.test(headlineLower)
  ) {
    return { contentType: 'theory', isSpeculation: true, communitySource: 'Fan Community' };
  }

  return { contentType: 'news', isSpeculation: false };
}

function inferCategoryLabel(
  entry: RawFeedEntry,
  contentType: BuzzContentType,
  matchedEvent?: DynamicEventSummary | null
): string {
  if (contentType === 'trailer') return 'Trailers & Teasers';
  if (contentType === 'interview') return 'Interviews & Conversations';
  if (contentType === 'podcast') return 'Podcasts & Discussions';
  if (contentType === 'theory') return 'Fan Theories & Reddit';
  if (contentType === 'fandom') return 'Fandom & Anime Culture';
  if (contentType === 'celebrity') return 'Celebrity & Casting';

  if (matchedEvent) {
    if (matchedEvent.category === 'awards') return 'Awards Season';
    if (matchedEvent.category === 'tv') return 'Series & Streaming';
    if (matchedEvent.category === 'animation') return 'Animation & Anime';
    return 'Event Spotlight';
  }

  const combined = `${entry.categories.join(' ')} ${entry.title}`.toLowerCase();
  if (/box office|imax|opening weekend|theater|cinema/.test(combined)) return 'Box Office & Cinema';
  if (/netflix|hbo|disney\+|prime video|apple tv|hulu|season \d|episode|series|tv/.test(combined)) {
    return 'TV & Streaming';
  }
  if (/anime|animation|animated|pixar|ghibli|crunchyroll/.test(combined)) return 'Animation & Anime';
  if (/oscar|emmy|golden globe|bafta|festival|cannes|sundance/.test(combined)) return 'Awards & Festivals';
  return 'Entertainment Culture';
}

function buildCleanSummary(
  entry: RawFeedEntry,
  headline: string,
  publisher: string,
  matchedEvent?: DynamicEventSummary | null
): string {
  const stripYahooPromo = (text: string) =>
    text
      .replace(/^Add\s+[^.]+?\s+as a preferred source to see more of our stories on Google\.\s*/i, '')
      .trim();

  const plainDesc = stripYahooPromo(
    cleanPlainText(entry.description)
      .replace(/\[\u2026\]|\[\.\.\.\]/g, '...')
      .trim()
  );
  const plainContent = stripYahooPromo(
    cleanPlainText(entry.contentEncoded)
      .replace(/\[\u2026\]|\[\.\.\.\]/g, '...')
      .trim()
  );

  const isGoogleRepeat =
    entry.isGoogleNewsWrapper ||
    !plainDesc ||
    normalizeTitleForDedup(plainDesc).startsWith(normalizeTitleForDedup(headline).slice(0, 40));

  let chosen = !isGoogleRepeat && plainDesc.length > 35 ? plainDesc : '';
  if (!chosen && plainContent.length > 50) {
    chosen = plainContent;
  }

  if (!chosen) {
    if (matchedEvent?.subtitle) {
      const cleanEv = cleanEventSearchTitle(matchedEvent.title);
      return `${cleanEv} (${matchedEvent.countdownLabel}) — ${matchedEvent.subtitle}. Reported by ${publisher}.`;
    }
    if (matchedEvent) {
      const cleanEv = cleanEventSearchTitle(matchedEvent.title);
      return `${publisher} report covering ${cleanEv} (${matchedEvent.countdownLabel}).`;
    }
    return `Reporting from ${publisher}.`;
  }

  if (chosen.length > 320) {
    const cut = chosen.slice(0, 315);
    const lastSpace = cut.lastIndexOf(' ');
    chosen = `${(lastSpace > 160 ? cut.slice(0, lastSpace) : cut).trim()}...`;
  }
  return chosen;
}

function formatDateLabel(pubDateRaw: string): { iso: string; label: string } {
  const parsed = pubDateRaw ? Date.parse(pubDateRaw) : NaN;
  if (!Number.isFinite(parsed)) {
    const now = new Date();
    return {
      iso: now.toISOString(),
      label: now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    };
  }
  const d = new Date(parsed);
  return {
    iso: d.toISOString(),
    label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  };
}

function estimateReadTime(text: string): string {
  const words = text.split(/\s+/).filter(Boolean).length;
  const mins = Math.max(2, Math.min(8, Math.ceil(words / 35) + 1));
  return `${mins} min read`;
}

function formatEngagementViews(views?: number): string | undefined {
  if (!views || views <= 0) return undefined;
  if (views >= 1000000) return `${(views / 1000000).toFixed(1)}M views`;
  if (views >= 1000) return `${Math.round(views / 1000)}k views`;
  return `${views} views`;
}

function sourceAccentColor(publisher: string, contentType: BuzzContentType, matchedEvent?: DynamicEventSummary | null): string {
  if (matchedEvent?.accentColor) return matchedEvent.accentColor;
  if (contentType === 'theory') return '#a855f7'; // Purple for speculation/theories
  if (contentType === 'trailer') return '#f5b800'; // Signature gold for trailers
  if (contentType === 'interview' || contentType === 'podcast') return '#38bdf8'; // Sky blue for conversations
  if (publisher === 'Collider') return '#fb923c';
  if (publisher === 'The Hollywood Reporter') return '#c084fc';
  if (publisher === 'Anime News Network') return '#ec4899';
  if (publisher === 'Variety') return '#38bdf8';
  if (publisher === 'Deadline') return '#34d399';
  if (publisher === 'Screen Rant') return '#f5b800';
  if (publisher === 'Entertainment Tonight') return '#fb7185';
  if (publisher === 'Reddit') return '#ff4500';
  return '#f5b800';
}

function loadDiskCache(): DiskNewsCache | null {
  try {
    if (!fs.existsSync(NEWS_CACHE_PATH)) return null;
    const raw = fs.readFileSync(NEWS_CACHE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as DiskNewsCache;
    if (
      parsed &&
      parsed.version === NEWS_CACHE_VERSION &&
      parsed.payload &&
      Array.isArray(parsed.payload.items) &&
      parsed.payload.items.some(i => i.contentType === 'theory') &&
      parsed.payload.items.some(i => i.contentType === 'podcast' || i.contentType === 'interview')
    ) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

function saveDiskCache(cache: DiskNewsCache): void {
  try {
    const dir = path.dirname(NEWS_CACHE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(NEWS_CACHE_PATH, JSON.stringify(cache, null, 2), 'utf-8');
  } catch {
    // ignore
  }
}

async function fetchItunesPodcastEpisodes(
  term: string,
  hintedEventId?: string,
  limit = 4
): Promise<RawFeedEntry[]> {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=podcast&entity=podcastEpisode&country=US&lang=en_us&limit=${limit}`;
  const jsonText = await fetchTextWithTimeout(url, 6000);
  if (!jsonText) return [];
  try {
    const parsed = JSON.parse(jsonText) as { results?: Array<Record<string, any>> };
    const results = Array.isArray(parsed?.results) ? parsed.results : [];
    const entries: RawFeedEntry[] = [];
    for (const ep of results) {
      const title = typeof ep.trackName === 'string' ? ep.trackName.trim() : '';
      const link =
        (typeof ep.trackViewUrl === 'string' && ep.trackViewUrl) ||
        (typeof ep.collectionViewUrl === 'string' && ep.collectionViewUrl) ||
        '';
      const audioUrl =
        (typeof ep.episodeUrl === 'string' && ep.episodeUrl) ||
        (typeof ep.previewUrl === 'string' && ep.previewUrl) ||
        undefined;
      if (!title || !link) continue;
      const sampleText = `${title} ${typeof ep.description === 'string' ? ep.description.slice(0, 140) : ''}`;
      if (/\b(le|les|des|une|pour|avec|vous|épisode|bande-annonce|critique|él|los|las|para|con|capitulo|der|die|das|und|mit|teil|folge|kritik|über|für|zum)\b/i.test(sampleText)) {
        continue;
      }
      entries.push({
        title,
        link,
        description:
          (typeof ep.description === 'string' && ep.description) ||
          (typeof ep.shortDescription === 'string' && ep.shortDescription) ||
          `${ep.collectionName || 'Podcast'} episode discussing ${term}.`,
        contentEncoded: typeof ep.description === 'string' ? ep.description : '',
        pubDate: typeof ep.releaseDate === 'string' ? ep.releaseDate : new Date().toISOString(),
        author: typeof ep.artistName === 'string' ? ep.artistName : undefined,
        categories: ['Podcast', typeof ep.collectionName === 'string' ? ep.collectionName : 'Film & TV'].filter(Boolean),
        sourceName: typeof ep.collectionName === 'string' && ep.collectionName ? ep.collectionName : 'Podcast Network',
        feedOrigin: 'rss',
        publisherHint: typeof ep.collectionName === 'string' ? ep.collectionName : 'Podcast',
        imageUrl:
          (typeof ep.artworkUrl600 === 'string' && ep.artworkUrl600) ||
          (typeof ep.artworkUrl160 === 'string' && ep.artworkUrl160) ||
          undefined,
        hintedEventId,
        forcedContentType: 'podcast',
        audioUrl
      });
    }
    return entries;
  } catch {
    return [];
  }
}

async function buildFreshNewsHub(): Promise<NewsHubResponse> {
  const nowMs = Date.now();
  const events = await getDynamicEvents().catch(() => [] as DynamicEventSummary[]);

  const priorityEvents = [...events]
    .sort((a, b) => {
      const rankStatus = (s: string) => (s === 'live' ? 0 : s === 'upcoming' ? 1 : 2);
      const diff = rankStatus(a.status) - rankStatus(b.status);
      if (diff !== 0) return diff;
      return (b.popularity || 0) - (a.popularity || 0);
    })
    .slice(0, 10);

  interface FeedSpec {
    name: string;
    url: string;
    feedOrigin: 'google-news' | 'rss' | 'youtube';
    hintedEventId?: string;
    forcedContentType?: BuzzContentType;
    communitySourceHint?: string;
    stripSourceSuffix?: boolean;
    isAtom?: boolean;
    maxItems?: number;
  }

  const bingNewsUrl = (q: string) =>
    `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&mkt=en-US&setlang=en-US&cc=US`;

  const feedSpecs: FeedSpec[] = [
    // 1. YouTube Trailers (Official Rotten Tomatoes Trailers)
    {
      name: 'Rotten Tomatoes Trailers',
      url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCi8e0iOVk1fEOogdfu4YgfA',
      feedOrigin: 'youtube',
      forcedContentType: 'trailer',
      isAtom: true,
      maxItems: 8
    },
    // 2. YouTube Marvel Studios (Trailers & Teasers)
    {
      name: 'Marvel Studios',
      url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCHCph-_jLba_9atyCZJPLQQ',
      feedOrigin: 'youtube',
      forcedContentType: 'trailer',
      isAtom: true,
      maxItems: 6
    },
    // 3. YouTube Variety (Actors on Actors & Director Interviews)
    {
      name: 'Variety Interviews',
      url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCwHQ41qLkU_jLqvhqL_Qx_A',
      feedOrigin: 'youtube',
      forcedContentType: 'interview',
      isAtom: true,
      maxItems: 6
    },
    // 4. Collider (Features, High-res images, Interviews, Trailers)
    {
      name: 'Collider',
      url: 'https://collider.com/feed/',
      feedOrigin: 'rss',
      maxItems: 12
    },
    // 5. Screen Rant
    {
      name: 'Screen Rant',
      url: 'https://screenrant.com/feed/',
      feedOrigin: 'rss',
      maxItems: 12
    },
    // 6. ComicBook.com (Full RSS content, MCU/DC/Anime/Cast news)
    {
      name: 'ComicBook.com',
      url: 'https://comicbook.com/feed/',
      feedOrigin: 'rss',
      maxItems: 12
    },
    // 7. CBR (Theories, Rumors, Comic/Anime breakdowns)
    {
      name: 'CBR',
      url: 'https://www.cbr.com/feed/',
      feedOrigin: 'rss',
      maxItems: 10
    },
    // 8. MovieWeb
    {
      name: 'MovieWeb',
      url: 'https://movieweb.com/feed/',
      feedOrigin: 'rss',
      maxItems: 10
    },
    // 9. /Film
    {
      name: '/Film',
      url: 'https://www.slashfilm.com/feed/',
      feedOrigin: 'rss',
      maxItems: 8
    },
    // 10. The Hollywood Reporter (Industry, Interviews, Castings)
    {
      name: 'The Hollywood Reporter',
      url: 'https://www.hollywoodreporter.com/feed/',
      feedOrigin: 'rss',
      maxItems: 10
    },
    // 11. Anime News Network (Top anime culture, announcements & adaptations)
    {
      name: 'Anime News Network',
      url: 'https://www.animenewsnetwork.com/all/rss.xml',
      feedOrigin: 'rss',
      forcedContentType: 'fandom',
      maxItems: 10
    },
    // 12. Variety RSS
    {
      name: 'Variety',
      url: 'https://variety.com/feed/',
      feedOrigin: 'rss',
      maxItems: 8
    },
    // 13. Entertainment Tonight
    {
      name: 'Entertainment Tonight',
      url: 'https://www.etonline.com/news/rss',
      feedOrigin: 'rss',
      maxItems: 8
    },
    // 14. Deadline
    {
      name: 'Deadline',
      url: 'https://deadline.com/feed/',
      feedOrigin: 'rss',
      maxItems: 8
    },
    // 15. IndieWire
    {
      name: 'IndieWire',
      url: 'https://www.indiewire.com/feed/',
      feedOrigin: 'rss',
      maxItems: 8
    },
    // 16. Bing News US: Reddit Fan Theories & Community Breakdowns (direct publisher URLs + snippets)
    {
      name: 'Reddit Discussions',
      url: bingNewsUrl('reddit movie fan theory easter egg breakdown'),
      feedOrigin: 'rss',
      forcedContentType: 'theory',
      stripSourceSuffix: true,
      maxItems: 10
    },
    // 17. Bing News US: Cast Podcasts, Appearances & Interviews
    {
      name: 'Press & Actor Interviews',
      url: bingNewsUrl('actor cast director podcast interview movie series'),
      feedOrigin: 'rss',
      forcedContentType: 'interview',
      stripSourceSuffix: true,
      maxItems: 10
    },
    // 18. Bing News US: Recent Cast News & Appearances
    {
      name: 'Cast Sightings & Press',
      url: bingNewsUrl('cast star premiere interview Marvel Dune Avengers'),
      feedOrigin: 'rss',
      forcedContentType: 'celebrity',
      stripSourceSuffix: true,
      maxItems: 8
    },
    // 19. Bing News US: Trailers & First Looks
    {
      name: 'Trailers & First Looks',
      url: bingNewsUrl('official trailer teaser first look movie series'),
      feedOrigin: 'rss',
      forcedContentType: 'trailer',
      stripSourceSuffix: true,
      maxItems: 8
    }
  ];

  // Fetch top billed cast for priority events so BUZZ automatically tracks cast podcasts, interviews, and recent buzz
  const eventCastPairs = await Promise.all(
    priorityEvents.slice(0, 6).map(async ev => {
      if (!ev.tmdbId || !ev.mediaType) return { ev, cast: [] as string[] };
      const cast = await tmdb.getTopCastNames(ev.mediaType, ev.tmdbId, 3).catch(() => []);
      return { ev, cast };
    })
  );

  // Targeted US Bing News queries (unwrapped direct URLs + real RSS snippets) synced directly to Event Hub releases
  for (const ev of priorityEvents) {
    const cleanTitle = cleanEventSearchTitle(ev.title);
    if (cleanTitle.length < 3) continue;
    const typeHint =
      ev.category === 'awards'
        ? 'nominations OR winners OR film'
        : ev.mediaType === 'tv'
        ? 'series OR season OR trailer OR interview'
        : 'movie OR trailer OR release OR premiere';

    // Core event coverage (Bing News US direct URLs + descriptions)
    feedSpecs.push({
      name: `Bing News · ${cleanTitle}`,
      url: bingNewsUrl(`"${cleanTitle}" ${typeHint}`),
      feedOrigin: 'rss',
      hintedEventId: ev.id,
      stripSourceSuffix: true,
      maxItems: 6
    });

    // Live Reddit & Fan Theory coverage (Bing News US)
    feedSpecs.push({
      name: `Reddit Theories · ${cleanTitle}`,
      url: bingNewsUrl(`reddit "${cleanTitle}" theory`),
      feedOrigin: 'rss',
      hintedEventId: ev.id,
      forcedContentType: 'theory',
      communitySourceHint: inferSubredditLabel(cleanTitle.toLowerCase()),
      stripSourceSuffix: true,
      maxItems: 6
    });
  }

  // Add live cast buzz queries for top priority events (e.g. Robert Downey Jr. podcast / interviews / set buzz)
  for (const { ev, cast } of eventCastPairs) {
    if (cast.length === 0) continue;
    const cleanTitle = cleanEventSearchTitle(ev.title);
    const castClause = cast.slice(0, 2).map(name => `"${name}"`).join(' OR ');
    feedSpecs.push({
      name: `Cast Buzz · ${cleanTitle}`,
      url: bingNewsUrl(`(${castClause}) "${cleanTitle}" interview OR podcast OR premiere`),
      feedOrigin: 'rss',
      hintedEventId: ev.id,
      forcedContentType: 'celebrity',
      stripSourceSuffix: true,
      maxItems: 5
    });
  }

  // Build iTunes Podcast Search specs for top events + headline entertainment podcasts
  const podcastQueries: Array<{ term: string; hintedEventId?: string; limit: number }> = [
    ...priorityEvents.slice(0, 5).map(ev => ({
      term: cleanEventSearchTitle(ev.title),
      hintedEventId: ev.id,
      limit: 3
    })),
    { term: 'Happy Sad Confused movie interview', limit: 4 },
    { term: 'Robert Downey Jr podcast interview', hintedEventId: priorityEvents.find(e => /doomsday|avenger/i.test(e.title))?.id, limit: 3 },
    { term: 'Actors on Actors Variety podcast', limit: 3 }
  ];

  const [feedResults, podcastResults] = await Promise.all([
    Promise.allSettled(
      feedSpecs.map(async spec => {
        const xml = await fetchTextWithTimeout(spec.url);
        if (!xml) {
          return { spec, entries: [] as RawFeedEntry[], ok: false };
        }

        let parsed: RawFeedEntry[] = [];
        if (spec.isAtom) {
          parsed = parseAtomXml(xml, {
            sourceName: spec.name,
            feedOrigin: 'youtube',
            forcedContentType: spec.forcedContentType || 'trailer'
          });
        } else {
          parsed = parseRssXml(xml, {
            sourceName: spec.name,
            feedOrigin: spec.feedOrigin,
            hintedEventId: spec.hintedEventId,
            forcedContentType: spec.forcedContentType,
            stripSourceSuffix: spec.stripSourceSuffix
          });
          if (spec.communitySourceHint) {
            parsed.forEach(p => {
              p.communitySourceHint = spec.communitySourceHint;
            });
          }
        }

        const limit = spec.maxItems || (spec.hintedEventId ? 6 : 10);
        return { spec, entries: parsed.slice(0, limit), ok: parsed.length > 0 };
      })
    ),
    Promise.allSettled(
      podcastQueries.map(pq => fetchItunesPodcastEpisodes(pq.term, pq.hintedEventId, pq.limit))
    )
  ]);

  const rawEntries: RawFeedEntry[] = [];
  const feedOkMap = new Map<string, boolean>();
  for (const r of feedResults) {
    if (r.status === 'fulfilled') {
      const { spec, entries, ok } = r.value;
      const baseLabel = spec.name.startsWith('Google News')
        ? 'Google News'
        : spec.name.startsWith('Bing News')
        ? 'Bing Entertainment'
        : spec.name;
      feedOkMap.set(baseLabel, Boolean(feedOkMap.get(baseLabel)) || ok);
      rawEntries.push(...entries);
    }
  }
  for (const pr of podcastResults) {
    if (pr.status === 'fulfilled' && pr.value.length > 0) {
      feedOkMap.set('Podcasts & Audio', true);
      rawEntries.push(...pr.value);
    }
  }

  // Normalize, deduplicate, and match to titles / Event Hub
  const seenTitles = new Set<string>();
  const seenUrls = new Set<string>();
  const normalizedItems: NewsHubItem[] = [];

  for (const entry of rawEntries) {
    let headline = entry.title;
    let publisher = normalizePublisherName(entry.publisherHint, entry.sourceName, entry.link);

    // Strip trailing " - Publisher" suffix on aggregated headlines
    if ((entry.feedOrigin === 'google-news' || entry.stripSourceSuffix) && entry.publisherHint) {
      const suffixPattern = new RegExp(`\\s[-–—]\\s${escapeRegExp(entry.publisherHint)}$`, 'i');
      headline = headline.replace(suffixPattern, '').trim();
    }

    const dedupKey = normalizeTitleForDedup(headline);
    if (!dedupKey || seenTitles.has(dedupKey) || seenUrls.has(entry.link)) continue;
    seenTitles.add(dedupKey);
    seenUrls.add(entry.link);

    const headlineLower = headline.toLowerCase();
    const categoriesLower = entry.categories.join(' ').toLowerCase();
    const searchHaystack = `${headlineLower} ${cleanPlainText(entry.description).toLowerCase()} ${categoriesLower}`;

    const eventMatch = matchArticleToEvent(searchHaystack, events, entry.hintedEventId);
    const matchedEvent = eventMatch?.event || null;

    // Promote cast/headline podcast or interview items dynamically when matched from a celebrity/news feed
    let inferred = inferContentTypeAndSpeculation(entry, headlineLower, categoriesLower);
    if (entry.forcedContentType === 'celebrity') {
      if (/\bpodcast\b/i.test(headlineLower)) {
        inferred = { contentType: 'podcast', isSpeculation: false };
      } else if (/\b(interview|talks|speaks|opens up|breaks down|sits down)\b/i.test(headlineLower)) {
        inferred = { contentType: 'interview', isSpeculation: false };
      }
    }
    const { contentType, isSpeculation, communitySource } = inferred;

    const titleMatch = resolveMatchingTitle(searchHaystack, matchedEvent);

    const { iso, label } = formatDateLabel(entry.pubDate);
    const summary = buildCleanSummary(entry, headline, publisher, matchedEvent);

    // Prefer matched Title/Event poster or backdrop first so title images match accurately
    const resolvedImage =
      titleMatch?.posterUrl ||
      titleMatch?.backdropUrl ||
      matchedEvent?.posterUrl ||
      matchedEvent?.backdropUrl ||
      entry.imageUrl ||
      undefined;

    const ageHours = Math.max(0, (nowMs - Date.parse(iso)) / (1000 * 60 * 60));
    const recencyBoost = Math.max(0, 14 - Math.min(14, ageHours * 0.25));
    const publisherBoost =
      entry.feedOrigin === 'youtube'
        ? 6.0
        : publisher === 'Collider' || publisher === 'The Hollywood Reporter' || publisher === 'Screen Rant' || publisher === 'ComicBook.com' || publisher === 'CBR'
        ? 5.0
        : publisher === 'Variety' || publisher === 'Deadline' || publisher === 'IndieWire'
        ? 4.5
        : publisher === 'Anime News Network' || publisher === 'Reddit' || publisher === 'FlickDirect'
        ? 4.0
        : 2.5;

    const contentTypeBoost =
      contentType === 'trailer'
        ? 5.0
        : contentType === 'podcast'
        ? 4.8
        : contentType === 'interview'
        ? 4.5
        : contentType === 'theory'
        ? 4.2
        : contentType === 'celebrity'
        ? 3.8
        : 2.0;
    const eventBoost = eventMatch ? eventMatch.score * 2.5 : 0;
    const titleMatchBoost = titleMatch ? 4.0 : 0;

    const relevanceScore =
      Math.round((eventBoost + titleMatchBoost + recencyBoost + publisherBoost + contentTypeBoost) * 10) / 10;

    const articleHash = crypto.createHash('sha1').update(entry.link).digest('hex').slice(0, 16);

    const engagement = {
      views: entry.viewsRaw ? formatEngagementViews(entry.viewsRaw) : undefined,
      readTime: entry.audioUrl ? 'Podcast Audio' : estimateReadTime(`${headline} ${summary}`)
    };

    const rssHtmlSource =
      entry.contentEncoded && entry.contentEncoded.length > entry.description.length
        ? entry.contentEncoded
        : entry.description;
    let rssBlocks: NewsHubArticleBlock[] | undefined;
    if (entry.feedOrigin === 'rss' && !entry.isGoogleNewsWrapper) {
      rssBlocks = extractBlocksFromHtmlFragment(rssHtmlSource, headline);
    } else if (entry.feedOrigin === 'youtube' && rssHtmlSource) {
      const cleanedYt = rssHtmlSource
        .replace(/https?:\/\/\S+/gi, ' ')
        .replace(/#[a-z0-9_]+/gi, ' ')
        .trim();
      rssBlocks = splitPlainBodyToBlocks(cleanedYt, headline);
    }

    normalizedItems.push({
      id: `buzz-${articleHash}`,
      title: headline,
      summary,
      source: publisher,
      feedOrigin: entry.feedOrigin,
      publisher,
      author: entry.author,
      category: inferCategoryLabel(entry, contentType, matchedEvent),
      publishedAt: iso,
      dateLabel: label,
      readTime: entry.audioUrl ? 'Podcast Audio' : estimateReadTime(`${headline} ${summary}`),
      articleUrl: entry.link,
      imageUrl: resolvedImage,
      accentColor: sourceAccentColor(publisher, contentType, matchedEvent),
      eventId: matchedEvent?.id || entry.hintedEventId,
      eventTitle: matchedEvent ? cleanEventSearchTitle(matchedEvent.title) : undefined,
      eventCountdown: matchedEvent?.countdownLabel,
      eventStatus: matchedEvent?.status,
      mediaType: titleMatch?.mediaType || matchedEvent?.mediaType,
      tmdbId: titleMatch?.tmdbId || matchedEvent?.tmdbId,
      inAppUrl: titleMatch
        ? `/details/${titleMatch.mediaType}/tmdb-${titleMatch.mediaType}-${titleMatch.tmdbId}`
        : matchedEvent
        ? `/?eventId=${encodeURIComponent(matchedEvent.id)}#home-event-hub`
        : undefined,
      relevanceScore,
      contentType,
      isSpeculation,
      communitySource,
      videoEmbedUrl: entry.videoEmbedUrl,
      audioUrl: entry.audioUrl,
      rssBlocks: rssBlocks && rssBlocks.length > 0 ? rssBlocks : undefined,
      engagement,
      titleMatch
    });
  }

  // Sort by relevance & recency
  normalizedItems.sort((a, b) => {
    const scoreDiff = b.relevanceScore - a.relevanceScore;
    if (Math.abs(scoreDiff) >= 3) return scoreDiff;
    return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
  });

  // Ensure healthy variety of trailers, podcasts, cast interviews, celebrity news, and event theories
  const guaranteedTrailers = normalizedItems.filter(i => i.contentType === 'trailer').slice(0, 10);
  const guaranteedPodcasts = normalizedItems.filter(i => i.contentType === 'podcast').slice(0, 10);
  const guaranteedInterviews = normalizedItems.filter(i => i.contentType === 'interview' || i.contentType === 'celebrity').slice(0, 12);
  const guaranteedTheories = normalizedItems.filter(i => i.contentType === 'theory').slice(0, 16);
  const guaranteedAnime = normalizedItems.filter(i => i.category.includes('Anime') || i.publisher === 'Anime News Network').slice(0, 8);

  const reservedIds = new Set<string>();
  const reservedItems: NewsHubItem[] = [];
  for (const set of [guaranteedTrailers, guaranteedPodcasts, guaranteedInterviews, guaranteedTheories, guaranteedAnime]) {
    for (const item of set) {
      if (!reservedIds.has(item.id)) {
        reservedIds.add(item.id);
        reservedItems.push(item);
      }
    }
  }

  const remainder = normalizedItems.filter(i => !reservedIds.has(i.id));
  const combined = [...reservedItems, ...remainder].sort((a, b) => {
    const scoreDiff = b.relevanceScore - a.relevanceScore;
    if (Math.abs(scoreDiff) >= 3) return scoreDiff;
    return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
  });

  const cleanedCombined = combined.filter((item: NewsHubItem) => {
    const textToCheck = `${item.title} ${item.summary} ${item.source} ${item.publisher}`.toLowerCase();
    return !textToCheck.includes('death stranding');
  });

  let finalItems = cleanedCombined.slice(0, 110);
  if (finalItems.length === 0) {
    finalItems = [
      {
        id: 'buzz-evergreen-1',
        title: "'Avengers: Doomsday' Officially Confirms X-Men & Multiverse Characters in New Teaser",
        summary: "Marvel Studios' upcoming blockbuster event integrates mutant forces and iconic X-Men legacy characters alongside Earth's mightiest heroes as Doctor Doom rises.",
        source: 'Screen Rant',
        feedOrigin: 'rss',
        publisher: 'Screen Rant',
        category: 'Movie & Franchise',
        publishedAt: new Date().toISOString(),
        dateLabel: 'Today',
        readTime: '4 min read',
        articleUrl: 'https://screenrant.com',
        imageUrl: 'https://image.tmdb.org/t/p/w1280/vEfc6KRianTgAw66NXxNtHX0zap.jpg',
        accentColor: '#f5b800',
        relevanceScore: 99,
        contentType: 'news',
        isSpeculation: false
      },
      {
        id: 'buzz-evergreen-2',
        title: "Watch the Official 'Avengers: Doomsday' First Look Trailer",
        summary: "Experience the jaw-dropping teaser trailer for Avengers: Doomsday, featuring the return of beloved mutants and multiverse stakes.",
        source: 'Rotten Tomatoes Trailers',
        feedOrigin: 'youtube',
        publisher: 'Rotten Tomatoes Trailers',
        category: 'Trailers & Teasers',
        publishedAt: new Date().toISOString(),
        dateLabel: 'Today',
        readTime: '2 min read',
        articleUrl: 'https://youtube.com',
        imageUrl: 'https://image.tmdb.org/t/p/w1280/y2Ca1neKke2mGPMaHzlCNDVZqsK.jpg',
        accentColor: '#f5b800',
        relevanceScore: 95,
        contentType: 'trailer',
        videoEmbedUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1',
        isSpeculation: false
      },
      {
        id: 'buzz-evergreen-3',
        title: "Reddit Fan Theory: How the X-Men Fit Into the Secret Wars & Doomsday Timeline",
        summary: "A breakdown from r/FanTheories on how mutant incursions and the X-Men universe tie directly into the multiversal conflict.",
        source: 'Reddit',
        feedOrigin: 'google-news',
        publisher: 'Reddit',
        category: 'Fan Theories & Reddit',
        publishedAt: new Date().toISOString(),
        dateLabel: 'Yesterday',
        readTime: '5 min read',
        articleUrl: 'https://reddit.com/r/FanTheories',
        accentColor: '#a855f7',
        relevanceScore: 90,
        contentType: 'theory',
        isSpeculation: true,
        communitySource: 'r/FanTheories'
      }
    ];
  }

  // Bounded fast OG-image enrichment for priority articles missing thumbnails
  const needOgImages = finalItems
    .filter(item => !item.imageUrl && item.feedOrigin === 'rss')
    .slice(0, 8);

  if (needOgImages.length > 0) {
    await Promise.allSettled(
      needOgImages.map(async item => {
        const og = await fetchOgImage(item.articleUrl);
        if (og) item.imageUrl = og;
      })
    );
  }

  // Source health accounting
  const publisherCounts = new Map<string, number>();
  const eventArticleCounts = new Map<string, number>();
  for (const item of finalItems) {
    publisherCounts.set(item.publisher, (publisherCounts.get(item.publisher) || 0) + 1);
    if (item.eventId) {
      eventArticleCounts.set(item.eventId, (eventArticleCounts.get(item.eventId) || 0) + 1);
    }
  }

  const primarySources = [
    'Rotten Tomatoes Trailers',
    'Collider',
    'Variety',
    'Deadline',
    'The Hollywood Reporter',
    'Screen Rant',
    'Entertainment Tonight',
    'Anime News Network',
    'Reddit'
  ];

  const sourceHealthList: NewsHubSourceHealth[] = [];
  const seenSourceNames = new Set<string>();

  for (const name of primarySources) {
    seenSourceNames.add(name);
    const directCount = publisherCounts.get(name) || 0;
    sourceHealthList.push({
      name,
      count: directCount,
      status: directCount > 0 ? 'ok' : 'degraded'
    });
  }

  for (const [pub, cnt] of Array.from(publisherCounts.entries()).sort((a, b) => b[1] - a[1])) {
    if (!seenSourceNames.has(pub) && cnt > 0) {
      sourceHealthList.push({ name: pub, count: cnt, status: 'ok' });
    }
  }

  const activeEvents: NewsHubEventContext[] = priorityEvents.map(ev => ({
    id: ev.id,
    title: cleanEventSearchTitle(ev.title),
    subtitle: ev.subtitle,
    category: ev.category,
    status: ev.status,
    countdownLabel: ev.countdownLabel,
    releaseDate: ev.releaseDate,
    accentColor: ev.accentColor,
    backdropUrl: ev.backdropUrl,
    posterUrl: ev.posterUrl,
    mediaType: ev.mediaType,
    tmdbId: ev.tmdbId,
    articleCount: eventArticleCounts.get(ev.id) || 0
  }));

  const syncedIso = new Date(nowMs).toISOString();
  const nextRefreshIso = new Date(nowMs + NEWS_REFRESH_INTERVAL_MS).toISOString();

  const payloadWithoutHit: Omit<NewsHubResponse, 'cacheHit'> = {
    items: finalItems,
    activeEvents,
    sources: sourceHealthList,
    lastSyncedAt: syncedIso,
    nextRefreshAt: nextRefreshIso,
    refreshIntervalMs: NEWS_REFRESH_INTERVAL_MS
  };

  const cacheRecord: DiskNewsCache = {
    version: NEWS_CACHE_VERSION,
    lastSyncedAt: syncedIso,
    expiresAt: nowMs + NEWS_REFRESH_INTERVAL_MS,
    payload: payloadWithoutHit
  };
  memoryCache = cacheRecord;
  saveDiskCache(cacheRecord);

  return {
    ...payloadWithoutHit,
    cacheHit: false
  };
}

export async function getNewsHubFeed(options?: { forceRefresh?: boolean }): Promise<NewsHubResponse> {
  const forceRefresh = Boolean(options?.forceRefresh);
  const now = Date.now();

  if (!forceRefresh) {
    if (memoryCache && memoryCache.expiresAt > now && memoryCache.payload.items.length > 0) {
      return { ...memoryCache.payload, cacheHit: true };
    }
    const disk = loadDiskCache();
    if (disk && disk.expiresAt > now && disk.payload.items.length > 0) {
      memoryCache = disk;
      return { ...disk.payload, cacheHit: true };
    }
  }

  if (inFlightBuild && !forceRefresh) {
    return inFlightBuild;
  }

  const buildPromise = buildFreshNewsHub()
    .catch(err => {
      const stale = memoryCache || loadDiskCache();
      if (stale && stale.payload.items.length > 0) {
        return { ...stale.payload, cacheHit: true };
      }
      throw err;
    })
    .finally(() => {
      if (inFlightBuild === buildPromise) {
        inFlightBuild = null;
      }
    });

  inFlightBuild = buildPromise;
  return buildPromise;
}

export const getBuzzFeed = getNewsHubFeed;

// ---------------------------------------------------------------------------
// In-App Article & Discussion Reader (Safe Server-Side Extraction)
// ---------------------------------------------------------------------------

const ARTICLE_CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_ARTICLE_CACHE_ENTRIES = 200;
const ARTICLE_FETCH_TIMEOUT_MS = 8500;
const MAX_REDIRECT_HOPS = 5;

const articleContentCache = new Map<string, { expiresAt: number; content: NewsHubArticleContent }>();

const BOILERPLATE_PATTERNS: RegExp[] = [
  /^(?:sign up|subscribe|newsletter|advertisement|sponsored|cookie|privacy policy|terms of service|accept all|manage preferences)/i,
  /^(?:read more|related|also read|more from|follow us|share this|comments?$|leave a comment|click here)/i,
  /\b(?:by signing up|all rights reserved|copyright \d{4}|your email address|terms of use and privacy policy)\b/i,
  /^(?:photo by|image via|credit:|courtesy of|show additional share options|additional share options|share this article|more stories)\b/i,
  /^(?:to play explicit episodes|sign in to|please sign in|enable javascript|checking your browser|just a moment|this website is using a security service|you can email the site owner|this page either does not exist|from here you can either hit|add .+ as a preferred source)/i,
  /\b(?:cloudflare|captcha|security service to protect|bot detection|access denied|403 forbidden|enable cookies)\b/i
];

function isBoilerplateText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (trimmed.length < 28) return true;
  return BOILERPLATE_PATTERNS.some(re => re.test(trimmed));
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '::' ||
    host === '::1' ||
    host === '0:0:0:0:0:0:0:1' ||
    host === '0:0:0:0:0:0:0:0' ||
    host.startsWith('::ffff:') ||
    host.startsWith('0:0:0:0:0:ffff:') ||
    host.startsWith('fe80:') ||
    host.startsWith('fc') ||
    host.startsWith('fd')
  ) {
    return true;
  }

  // IPv4 literal check
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  // Decimal/hex/octal encoded IP obfuscation
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    return true;
  }

  return false;
}

function isSafePublicArticleUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (isPrivateOrBlockedHost(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

async function fetchSafePublicText(
  initialUrl: string,
  acceptHeader = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
): Promise<{ text: string; finalUrl: string; contentType: string } | null> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    if (!isSafePublicArticleUrl(currentUrl)) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ARTICLE_FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(currentUrl, {
        signal: controller.signal,
        redirect: 'manual',
        headers: {
          Accept: acceptHeader,
          'Accept-Language': 'en-US,en;q=0.9',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
        }
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        clearTimeout(timer);
        if (!location) return null;
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      if (!res.ok) {
        clearTimeout(timer);
        return null;
      }

      const contentType = res.headers.get('content-type') || '';
      const rawText = await res.text();
      clearTimeout(timer);
      return {
        text: rawText.slice(0, 650000),
        finalUrl: currentUrl,
        contentType
      };
    } catch {
      clearTimeout(timer);
      return null;
    }
  }

  return null;
}

function extractBlocksFromHtmlFragment(rawHtml: string, titleToSkip?: string): NewsHubArticleBlock[] {
  if (!rawHtml) return [];
  const decoded = decodeHtmlEntities(stripCdata(rawHtml));
  const cleaned = decoded
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, ' ')
    .replace(/<figure\b[\s\S]*?<\/figure>/gi, ' ')
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<header\b[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<aside\b[\s\S]*?<\/aside>/gi, ' ')
    .replace(/<form\b[\s\S]*?<\/form>/gi, ' ');

  const normalizedSkip = titleToSkip ? normalizeTitleForDedup(titleToSkip) : '';
  const blocks: NewsHubArticleBlock[] = [];
  const seen = new Set<string>();

  const tokenRe = /<(h2|h3|blockquote|ul|ol|p)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(cleaned)) !== null && blocks.length < 55) {
    const tag = match[1].toLowerCase();
    const inner = match[2];

    if (tag === 'ul' || tag === 'ol') {
      const liMatches = inner.match(/<li\b[^>]*>([\s\S]*?)<\/li>/gi) || [];
      const items: string[] = [];
      for (const li of liMatches) {
        const text = cleanPlainText(li);
        if (text.length >= 16 && !isBoilerplateText(text) && !seen.has(text)) {
          seen.add(text);
          items.push(text);
        }
      }
      if (items.length > 0) {
        blocks.push({ type: 'list', items: items.slice(0, 12) });
      }
      continue;
    }

    const text = cleanPlainText(inner);
    if (!text) continue;
    if (normalizedSkip && normalizeTitleForDedup(text) === normalizedSkip) continue;

    if (tag === 'h2' || tag === 'h3') {
      if (text.length < 4 || text.length > 180) continue;
      if (/^(?:related|more|comments|leave a reply|recommended|trending|share|about the author)/i.test(text)) continue;
      if (!seen.has(text)) {
        seen.add(text);
        blocks.push({ type: 'heading', text });
      }
      continue;
    }

    if (tag === 'blockquote') {
      if (text.length >= 25 && !seen.has(text)) {
        seen.add(text);
        blocks.push({ type: 'quote', text });
      }
      continue;
    }

    // Paragraph
    if (isBoilerplateText(text)) continue;
    if (!seen.has(text)) {
      seen.add(text);
      blocks.push({ type: 'paragraph', text });
    }
  }

  // Fallback: split plain text on double line breaks if no block tags were found
  if (blocks.length === 0) {
    const plain = cleanPlainText(cleaned);
    if (plain.length >= 80 && !isBoilerplateText(plain)) {
      const sentences = plain.split(/(?<=[.!?])\s+(?=[A-Z“"'])/);
      let chunk = '';
      for (const s of sentences) {
        if ((chunk + ' ' + s).length > 360 && chunk.length > 90) {
          blocks.push({ type: 'paragraph', text: chunk.trim() });
          chunk = s;
        } else {
          chunk = chunk ? `${chunk} ${s}` : s;
        }
      }
      if (chunk.trim().length > 40) {
        blocks.push({ type: 'paragraph', text: chunk.trim() });
      }
    }
  }

  return blocks;
}

function extractJsonLdArticle(html: string): {
  articleBody?: string;
  author?: string;
  imageUrl?: string;
  description?: string;
} {
  const scripts = html.match(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const scriptTag of scripts) {
    const inner = scriptTag.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
    if (!inner) continue;
    try {
      const parsed = JSON.parse(inner);
      const candidates: any[] = [];
      const collect = (node: any) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          node.forEach(collect);
          return;
        }
        candidates.push(node);
        if (Array.isArray(node['@graph'])) {
          node['@graph'].forEach(collect);
        }
      };
      collect(parsed);

      for (const c of candidates) {
        const types = Array.isArray(c['@type']) ? c['@type'] : [c['@type']];
        const isArticle = types.some(
          (t: unknown) =>
            typeof t === 'string' &&
            /article|newsarticle|reportage|blogposting|review/i.test(t)
        );
        if (!isArticle && typeof c.articleBody !== 'string') continue;

        const body = typeof c.articleBody === 'string' ? decodeHtmlEntities(c.articleBody).trim() : undefined;
        let author: string | undefined;
        if (typeof c.author === 'string') {
          author = c.author;
        } else if (Array.isArray(c.author) && c.author[0]?.name) {
          author = String(c.author[0].name);
        } else if (c.author?.name) {
          author = String(c.author.name);
        }

        let imageUrl: string | undefined;
        if (typeof c.image === 'string') imageUrl = c.image;
        else if (Array.isArray(c.image)) {
          const first = c.image[0];
          imageUrl = typeof first === 'string' ? first : first?.url;
        } else if (c.image?.url) {
          imageUrl = String(c.image.url);
        }

        const description = typeof c.description === 'string' ? decodeHtmlEntities(c.description).trim() : undefined;

        if (body && body.length > 220) {
          return { articleBody: body, author, imageUrl, description };
        }
      }
    } catch {
      // ignore malformed JSON-LD
    }
  }
  return {};
}

function splitPlainBodyToBlocks(body: string, titleToSkip?: string): NewsHubArticleBlock[] {
  const normalizedSkip = titleToSkip ? normalizeTitleForDedup(titleToSkip) : '';
  const blocks: NewsHubArticleBlock[] = [];
  const rawParagraphs = body
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map(p => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  if (rawParagraphs.length >= 2) {
    for (const para of rawParagraphs) {
      if (normalizedSkip && normalizeTitleForDedup(para) === normalizedSkip) continue;
      if (isBoilerplateText(para)) continue;
      blocks.push({ type: 'paragraph', text: para });
      if (blocks.length >= 50) break;
    }
    return blocks;
  }

  // Single long string -> group sentences cleanly into readable paragraphs
  const sentences = body.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z“"'])/);
  let buf = '';
  for (const s of sentences) {
    if ((buf + ' ' + s).length > 380 && buf.length > 100) {
      if (!isBoilerplateText(buf)) {
        blocks.push({ type: 'paragraph', text: buf.trim() });
      }
      buf = s;
    } else {
      buf = buf ? `${buf} ${s}` : s;
    }
    if (blocks.length >= 45) break;
  }
  if (buf.trim() && !isBoilerplateText(buf)) {
    blocks.push({ type: 'paragraph', text: buf.trim() });
  }
  return blocks;
}

function extractMetaContent(html: string, patterns: RegExp[]): string | undefined {
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1]) {
      const cleaned = decodeHtmlEntities(m[1]).trim();
      if (cleaned) return cleaned;
    }
  }
  return undefined;
}

function countBlockWords(blocks: NewsHubArticleBlock[]): number {
  return blocks.reduce(
    (sum, b) => sum + (b.text ? b.text.split(/\s+/).length : 0) + (b.items ? b.items.join(' ').split(/\s+/).length : 0),
    0
  );
}

function extractArticleFromFullHtml(
  html: string,
  fallbackTitle: string
): {
  blocks: NewsHubArticleBlock[];
  author?: string;
  imageUrl?: string;
  subtitle?: string;
} {
  const jsonLd = extractJsonLdArticle(html);

  const metaAuthor =
    jsonLd.author ||
    extractMetaContent(html, [
      /<meta[^>]+name\s*=\s*["']author["'][^>]+content\s*=\s*["']([^"']+)["']/i,
      /<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+name\s*=\s*["']author["']/i,
      /<meta[^>]+property\s*=\s*["']article:author["'][^>]+content\s*=\s*["']([^"']+)["']/i
    ]);

  const metaImage =
    jsonLd.imageUrl ||
    extractMetaContent(html, [
      /<meta[^>]+property\s*=\s*["']og:image["'][^>]+content\s*=\s*["']([^"']+)["']/i,
      /<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+property\s*=\s*["']og:image["']/i,
      /<meta[^>]+name\s*=\s*["']twitter:image(?::src)?["'][^>]+content\s*=\s*["']([^"']+)["']/i
    ]);

  const rawMetaSubtitle =
    jsonLd.description ||
    extractMetaContent(html, [
      /<meta[^>]+property\s*=\s*["']og:description["'][^>]+content\s*=\s*["']([^"']+)["']/i,
      /<meta[^>]+name\s*=\s*["']description["'][^>]+content\s*=\s*["']([^"']+)["']/i
    ]);
  const metaSubtitle = rawMetaSubtitle && !isBoilerplateText(rawMetaSubtitle) ? rawMetaSubtitle : undefined;

  // Pick the largest <article> / itemprop="articleBody" / <main> container rather than stopping at sidebar cards
  const articleTags = html.match(/<article\b[^>]*>[\s\S]*?<\/article>/gi) || [];
  const longestArticle = articleTags.sort((a, b) => b.length - a.length)[0];
  const itemPropMatch = html.match(/<div\b[^>]*itemprop\s*=\s*["']articleBody["'][^>]*>([\s\S]*?)<\/div>/i);
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);

  const candidates = [
    longestArticle && longestArticle.length > 500 ? longestArticle : null,
    itemPropMatch && itemPropMatch[1].length > 400 ? itemPropMatch[1] : null,
    mainMatch && mainMatch[1].length > 500 ? mainMatch[1] : null,
    html
  ].filter((c): c is string => Boolean(c));

  let bestHtmlBlocks: NewsHubArticleBlock[] = [];
  let bestWordCount = 0;

  for (const candidateHtml of candidates) {
    const extractedBlocks = extractBlocksFromHtmlFragment(candidateHtml, fallbackTitle);
    const words = countBlockWords(extractedBlocks);
    if (words > bestWordCount) {
      bestHtmlBlocks = extractedBlocks;
      bestWordCount = words;
    }
    if (extractedBlocks.length >= 4 && words >= 160) {
      break;
    }
  }

  const cleanAuthor = metaAuthor && !/^https?:\/\//i.test(metaAuthor) ? metaAuthor : undefined;
  const cleanImage = metaImage && /^https?:\/\//i.test(metaImage) ? metaImage : undefined;

  if (jsonLd.articleBody) {
    const ldBlocks = splitPlainBodyToBlocks(jsonLd.articleBody, fallbackTitle);
    const ldWords = countBlockWords(ldBlocks);
    if (ldWords > bestWordCount) {
      return {
        blocks: ldBlocks,
        author: cleanAuthor,
        imageUrl: cleanImage,
        subtitle: metaSubtitle
      };
    }
  }

  return {
    blocks: bestHtmlBlocks,
    author: cleanAuthor,
    imageUrl: cleanImage,
    subtitle: metaSubtitle
  };
}

async function fetchRedditDiscussion(url: string, fallbackTitle: string): Promise<{
  blocks: NewsHubArticleBlock[];
  comments: NewsHubComment[];
  author?: string;
  imageUrl?: string;
} | null> {
  try {
    const parsed = new URL(url);
    if (!/(^|\.)reddit\.com$/i.test(parsed.hostname)) return null;
    if (!parsed.pathname.includes('/comments/')) return null;

    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    const jsonUrl = `https://www.reddit.com${cleanPath}.json?raw_json=1&limit=12`;
    const fetched = await fetchSafePublicText(jsonUrl, 'application/json');
    if (!fetched) return null;

    const json = JSON.parse(fetched.text);
    if (!Array.isArray(json) || json.length < 1) return null;

    const postData = json[0]?.data?.children?.[0]?.data;
    const blocks: NewsHubArticleBlock[] = [];
    if (postData?.selftext && typeof postData.selftext === 'string') {
      const postBlocks = splitPlainBodyToBlocks(postData.selftext, fallbackTitle);
      blocks.push(...postBlocks);
    }

    const comments: NewsHubComment[] = [];
    const commentChildren = Array.isArray(json[1]?.data?.children) ? json[1].data.children : [];
    for (const child of commentChildren) {
      const c = child?.data;
      if (!c || typeof c.body !== 'string' || c.body === '[deleted]' || c.body === '[removed]') continue;
      const body = c.body.replace(/\s+/g, ' ').trim();
      if (body.length < 12) continue;
      comments.push({
        author: c.author ? `u/${c.author}` : 'Community Member',
        body: body.slice(0, 700),
        score: typeof c.score === 'number' ? c.score : undefined,
        createdAt: typeof c.created_utc === 'number' ? new Date(c.created_utc * 1000).toISOString() : undefined
      });
      if (comments.length >= 10) break;
    }

    const author = postData?.author ? `u/${postData.author}` : undefined;
    const previewUrl =
      typeof postData?.preview?.images?.[0]?.source?.url === 'string'
        ? decodeHtmlEntities(postData.preview.images[0].source.url)
        : undefined;

    return { blocks, comments, author, imageUrl: previewUrl };
  } catch {
    return null;
  }
}

function decodeLegacyGoogleNewsUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (!/news\.google\.com/i.test(parsed.hostname)) return null;
    const match = parsed.pathname.match(/\/(?:rss\/)?articles\/([^/?]+)/i);
    if (!match?.[1]) return null;
    let b64 = match[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    const decoded = Buffer.from(b64, 'base64').toString('latin1');
    const urlMatch = decoded.match(/https?:\/\/[^\s\x00-\x1f"<>\\]+/i);
    if (urlMatch?.[0] && !/news\.google\.com/i.test(urlMatch[0]) && isSafePublicArticleUrl(urlMatch[0])) {
      return urlMatch[0];
    }
  } catch {
    // ignore
  }
  return null;
}

async function resolveHeadlineViaBingRss(
  headline: string,
  publisher?: string
): Promise<{ candidateUrls: string[]; snippet?: string; imageUrl?: string }> {
  try {
    const query = publisher && !/google|bing|entertainment press/i.test(publisher)
      ? `${headline} ${publisher}`
      : headline;
    const rssUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&mkt=en-US&setlang=en-US&cc=US`;
    const xml = await fetchTextWithTimeout(rssUrl, 6000);
    if (!xml) return { candidateUrls: [] };

    const parsed = parseRssXml(xml, {
      sourceName: 'Bing Search',
      feedOrigin: 'rss',
      stripSourceSuffix: true
    });
    if (parsed.length === 0) return { candidateUrls: [] };

    const targetWords = new Set(
      normalizeTitleForDedup(headline)
        .split(' ')
        .filter(w => w.length >= 4)
    );

    const scored = parsed
      .map(entry => {
        const entryWords = normalizeTitleForDedup(entry.title).split(' ');
        const overlap = entryWords.filter(w => targetWords.has(w)).length;
        const pubMatch =
          publisher &&
          (entry.publisherHint?.toLowerCase().includes(publisher.toLowerCase()) ||
            entry.link.toLowerCase().includes(publisher.toLowerCase().replace(/\s+/g, '')))
            ? 4
            : 0;
        return { entry, score: overlap + pubMatch };
      })
      .filter(s => s.score >= 2)
      .sort((a, b) => b.score - a.score);

    const best = scored[0]?.entry || parsed[0];
    const descClean = cleanPlainText(best.description)
      .replace(/^Add\s+[^.]+?\s+as a preferred source to see more of our stories on Google\.\s*/i, '')
      .trim();

    return {
      candidateUrls: scored.slice(0, 3).map(s => s.entry.link).filter(isSafePublicArticleUrl),
      snippet: descClean && descClean.length > 40 ? descClean : undefined,
      imageUrl: best.imageUrl
    };
  } catch {
    return { candidateUrls: [] };
  }
}

async function buildTmdbContextBlocks(item: NewsHubItem): Promise<NewsHubArticleBlock[]> {
  const tmdbId = item.tmdbId || item.titleMatch?.tmdbId;
  const mediaType = item.mediaType || item.titleMatch?.mediaType;
  if (!tmdbId || !mediaType) return [];
  try {
    const details = await tmdb.getDetails(mediaType, tmdbId, { skipQuotes: true });
    if (!details) return [];
    const contextBlocks: NewsHubArticleBlock[] = [];
    const headingTitle = details.title || item.titleMatch?.title || item.eventTitle;
    if (headingTitle) {
      contextBlocks.push({ type: 'heading', text: `Title & Cast Overview · ${headingTitle}` });
    }
    if (details.tagline) {
      contextBlocks.push({ type: 'quote', text: details.tagline });
    }
    if (details.overview) {
      contextBlocks.push({ type: 'paragraph', text: details.overview });
    }
    const metaBullets: string[] = [];
    if (details.releaseDate) metaBullets.push(`Release Date: ${details.releaseDate}`);
    if (details.genres?.length) metaBullets.push(`Genres: ${details.genres.slice(0, 4).join(', ')}`);
    if (details.cast?.length) {
      const castLine = details.cast
        .slice(0, 6)
        .map(c => (c.character ? `${c.name} (${c.character})` : c.name))
        .join(', ');
      metaBullets.push(`Featured Cast: ${castLine}`);
    }
    const directors = (details.crew || [])
      .filter(c => /director|creator/i.test(c.job || ''))
      .slice(0, 3)
      .map(c => c.name);
    if (directors.length > 0) metaBullets.push(`Director / Creator: ${directors.join(', ')}`);
    if (metaBullets.length > 0) {
      contextBlocks.push({ type: 'list', items: metaBullets });
    }
    return contextBlocks;
  } catch {
    return [];
  }
}

export async function getNewsHubArticleById(articleId: string): Promise<NewsHubArticleContent | null> {
  try {
    const cleanId = (articleId || '').trim();
    if (!cleanId || cleanId.length > 120) return null;

    const now = Date.now();
    const cached = articleContentCache.get(cleanId);
    if (cached && cached.expiresAt > now) {
      return cached.content;
    }

    const feed = await getNewsHubFeed();
    const item = feed.items.find(i => i.id === cleanId);
    if (!item) return null;

    let blocks: NewsHubArticleBlock[] = [];
    let comments: NewsHubComment[] | undefined;
    let author = item.author;
    let imageUrl = item.imageUrl;
    let subtitle: string | undefined;
    let canonicalUrl = unwrapRedirectUrl(item.articleUrl) || item.articleUrl;
    let extractionMode: NewsHubArticleContent['extractionMode'] = 'summary';
    let fallbackSnippet: string | undefined;

    const isApplePodcast = item.contentType === 'podcast' || /podcasts\.apple\.com/i.test(canonicalUrl);

    // 1. Podcasts: always keep genuine iTunes/RSS episode show notes instead of Apple sign-in HTML
    if (isApplePodcast && Array.isArray(item.rssBlocks) && item.rssBlocks.length > 0) {
      blocks = [...item.rssBlocks];
      extractionMode = 'rss';
    }

    // 2. YouTube Trailers / Video Interviews: preserve video description paragraphs
    if (blocks.length === 0 && item.feedOrigin === 'youtube' && Array.isArray(item.rssBlocks) && item.rssBlocks.length > 0) {
      blocks = [...item.rssBlocks];
      extractionMode = 'rss';
    }

    // 3. Web articles & Reddit threads: unwrap Google/Bing wrappers and extract full article HTML
    if (blocks.length === 0 && item.feedOrigin !== 'youtube' && !isApplePodcast) {
      const candidateUrls: string[] = [];

      if (/^https?:\/\/news\.google\.com\//i.test(canonicalUrl)) {
        const legacy = decodeLegacyGoogleNewsUrl(canonicalUrl);
        if (legacy) candidateUrls.push(legacy);
        const bingResolved = await resolveHeadlineViaBingRss(item.title, item.publisher);
        candidateUrls.push(...bingResolved.candidateUrls);
        if (bingResolved.snippet) fallbackSnippet = bingResolved.snippet;
        if (!imageUrl && bingResolved.imageUrl) imageUrl = bingResolved.imageUrl;
      } else if (isSafePublicArticleUrl(canonicalUrl)) {
        candidateUrls.push(canonicalUrl);
      }

      const tryUrl = async (targetUrl: string): Promise<boolean> => {
        if (!isSafePublicArticleUrl(targetUrl)) return false;
        try {
          if (/(^|\.)reddit\.com$/i.test(new URL(targetUrl).hostname)) {
            const reddit = await fetchRedditDiscussion(targetUrl, item.title);
            if (reddit && (reddit.blocks.length > 0 || reddit.comments.length > 0)) {
              blocks = reddit.blocks;
              comments = reddit.comments;
              if (reddit.author) author = reddit.author;
              if (!imageUrl && reddit.imageUrl) imageUrl = reddit.imageUrl;
              canonicalUrl = targetUrl;
              extractionMode = 'reddit';
              return blocks.length > 0 || (comments?.length || 0) > 0;
            }
          }
        } catch {
          // ignore
        }

        const fetched = await fetchSafePublicText(targetUrl);
        if (!fetched) return false;
        if (/^https?:\/\/news\.google\.com\//i.test(fetched.finalUrl)) return false;

        try {
          if (/(^|\.)reddit\.com$/i.test(new URL(fetched.finalUrl).hostname)) {
            const reddit = await fetchRedditDiscussion(fetched.finalUrl, item.title);
            if (reddit && (reddit.blocks.length > 0 || reddit.comments.length > 0)) {
              blocks = reddit.blocks;
              comments = reddit.comments;
              if (reddit.author) author = reddit.author;
              if (!imageUrl && reddit.imageUrl) imageUrl = reddit.imageUrl;
              canonicalUrl = fetched.finalUrl;
              extractionMode = 'reddit';
              return blocks.length > 0 || (comments?.length || 0) > 0;
            }
          }
        } catch {
          // ignore
        }

        if (/html|xml|text/i.test(fetched.contentType || 'text/html')) {
          const extracted = extractArticleFromFullHtml(fetched.text, item.title);
          const extractedWords = countBlockWords(extracted.blocks);
          if (extracted.blocks.length >= 2 || extractedWords >= 45) {
            blocks = extracted.blocks;
            canonicalUrl = fetched.finalUrl;
            if (extracted.author) author = extracted.author;
            if (!imageUrl && extracted.imageUrl) imageUrl = extracted.imageUrl;
            if (extracted.subtitle) subtitle = extracted.subtitle;
            extractionMode = 'full';
            return true;
          }
        }
        return false;
      };

      for (const cand of candidateUrls) {
        if (await tryUrl(cand)) break;
      }

      // If primary URL was blocked (403/WAF/404), query Bing News RSS for an unblocked source covering the same headline
      if (blocks.length === 0 && !/^https?:\/\/news\.google\.com\//i.test(item.articleUrl)) {
        const bingAlt = await resolveHeadlineViaBingRss(item.title, item.publisher);
        if (bingAlt.snippet) fallbackSnippet = bingAlt.snippet;
        if (!imageUrl && bingAlt.imageUrl) imageUrl = bingAlt.imageUrl;
        for (const altUrl of bingAlt.candidateUrls) {
          if (altUrl === canonicalUrl) continue;
          if (await tryUrl(altUrl)) break;
        }
      }
    }

    // 4. Fallback to preserved RSS blocks or Bing News snippet
    if (blocks.length === 0 && Array.isArray(item.rssBlocks) && item.rssBlocks.length > 0) {
      blocks = [...item.rssBlocks];
      extractionMode = 'rss';
    }

    if (blocks.length === 0 && fallbackSnippet) {
      blocks = splitPlainBodyToBlocks(fallbackSnippet, item.title);
      if (blocks.length > 0) {
        extractionMode = 'rss';
      }
    }

    if (blocks.length === 0 && item.summary && !/^Exclusive cultural coverage on /i.test(item.summary)) {
      blocks = [{ type: 'paragraph', text: item.summary }];
      extractionMode = 'summary';
    }

    // 5. Enrich short briefs / paywalled items with real TMDB title & cast context (zero fabricated copy)
    const currentWords = countBlockWords(blocks);
    if (currentWords < 90 && (item.tmdbId || item.titleMatch?.tmdbId)) {
      const tmdbBlocks = await buildTmdbContextBlocks(item);
      if (tmdbBlocks.length > 0) {
        blocks = [...blocks, ...tmdbBlocks];
      }
    }

    if (blocks.length === 0) {
      blocks = [{ type: 'paragraph', text: item.summary || item.title }];
      extractionMode = 'summary';
    }

    const totalText = blocks
      .map(b => (b.text ? b.text : b.items ? b.items.join(' ') : ''))
      .join(' ');
    const wordCount = totalText.split(/\s+/).filter(Boolean).length;
    const computedReadTime =
      wordCount > 120 ? `${Math.max(1, Math.ceil(wordCount / 210))} min read` : item.readTime;

    const content: NewsHubArticleContent = {
      id: item.id,
      title: item.title,
      subtitle: subtitle && normalizeTitleForDedup(subtitle) !== normalizeTitleForDedup(item.title) ? subtitle : undefined,
      publisher: item.publisher,
      author,
      publishedAt: item.publishedAt,
      dateLabel: item.dateLabel,
      readTime: computedReadTime,
      category: item.category,
      imageUrl,
      canonicalUrl,
      videoEmbedUrl: item.videoEmbedUrl,
      blocks,
      comments,
      extractionMode,
      fetchedAt: new Date(now).toISOString()
    };

    if (articleContentCache.size >= MAX_ARTICLE_CACHE_ENTRIES) {
      const firstKey = articleContentCache.keys().next().value;
      if (firstKey) articleContentCache.delete(firstKey);
    }
    articleContentCache.set(cleanId, { expiresAt: now + ARTICLE_CACHE_TTL_MS, content });

    return content;
  } catch (err) {
    // Graceful fallback ensuring reader modal never throws or shows blank screen
    const feed = await getNewsHubFeed().catch(() => null);
    const item = feed?.items?.find(i => i.id === articleId);
    if (!item) return null;
    return {
      id: item.id,
      title: item.title,
      publisher: item.publisher,
      publishedAt: item.publishedAt,
      dateLabel: item.dateLabel,
      readTime: item.readTime,
      category: item.category,
      imageUrl: item.imageUrl,
      canonicalUrl: item.articleUrl,
      videoEmbedUrl: item.videoEmbedUrl,
      blocks: item.rssBlocks?.length ? item.rssBlocks : [{ type: 'paragraph', text: item.summary }],
      extractionMode: item.rssBlocks?.length ? 'rss' : 'summary',
      fetchedAt: new Date().toISOString()
    };
  }
}

const eventTheoriesCache = new Map<string, { expiresAt: number; items: NewsHubItem[] }>();

export async function getEventRedditTheories(
  eventId: string,
  titleHint?: string
): Promise<NewsHubItem[]> {
  const cleanEventId = (eventId || '').trim();
  const cacheKey = `${cleanEventId}::${(titleHint || '').trim().toLowerCase()}`;
  const cached = eventTheoriesCache.get(cacheKey);
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return cached.items;
  }

  const [feed, events] = await Promise.all([
    getNewsHubFeed().catch(() => null),
    getDynamicEvents().catch(() => [] as DynamicEventSummary[])
  ]);

  const targetEvent =
    events.find(e => e.id === cleanEventId) ||
    (titleHint ? events.find(e => cleanEventSearchTitle(e.title).toLowerCase() === cleanEventSearchTitle(titleHint).toLowerCase()) : undefined) ||
    null;

  const cleanTitle = cleanEventSearchTitle(targetEvent?.title || titleHint || '');
  const aliases = targetEvent
    ? buildEventAliases(targetEvent)
    : cleanTitle.length >= 3
    ? [cleanTitle.toLowerCase()]
    : [];

  const allItems = feed?.items || [];
  const matchedCached = allItems.filter(item => {
    const isTheory =
      item.contentType === 'theory' ||
      /\b(reddit|r\/[a-z0-9_]+|theory|theories|easter egg|rumor|breakdown)\b/i.test(
        `${item.title} ${item.communitySource || ''}`
      );
    if (!isTheory) return false;
    if (cleanEventId && item.eventId === cleanEventId) return true;
    const hay = `${item.title} ${item.summary} ${item.eventTitle || ''}`.toLowerCase();
    return aliases.some(alias => alias.length >= 4 && hay.includes(alias));
  });

  const combined: NewsHubItem[] = [...matchedCached];
  const seenDedup = new Set(combined.map(i => normalizeTitleForDedup(i.title)));

  // If fewer than 4 event-specific Reddit/fan theories are in main feed, run live targeted US Bing RSS queries
  if (combined.length < 4 && cleanTitle.length >= 3) {
    const bUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(`reddit "${cleanTitle}" theory`)}&format=rss&mkt=en-US&setlang=en-US&cc=US`;
    const bAltUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(`"${cleanTitle}" "fan theory" OR "reddit"`)}&format=rss&mkt=en-US&setlang=en-US&cc=US`;

    const [bXml, bAltXml] = await Promise.all([
      fetchTextWithTimeout(bUrl, 6000),
      fetchTextWithTimeout(bAltUrl, 6000)
    ]);

    const liveEntries: RawFeedEntry[] = [
      ...(bXml
        ? parseRssXml(bXml, {
            sourceName: `Reddit Theories · ${cleanTitle}`,
            feedOrigin: 'rss',
            hintedEventId: targetEvent?.id || cleanEventId || undefined,
            forcedContentType: 'theory',
            stripSourceSuffix: true
          })
        : []),
      ...(bAltXml
        ? parseRssXml(bAltXml, {
            sourceName: `Reddit Discussions · ${cleanTitle}`,
            feedOrigin: 'rss',
            hintedEventId: targetEvent?.id || cleanEventId || undefined,
            forcedContentType: 'theory',
            stripSourceSuffix: true
          })
        : [])
    ];

    for (const entry of liveEntries) {
      let headline = entry.title;
      const publisher = normalizePublisherName(entry.publisherHint, entry.sourceName, entry.link);
      if (entry.stripSourceSuffix && entry.publisherHint) {
        const suffixPattern = new RegExp(`\\s[-–—]\\s${escapeRegExp(entry.publisherHint)}$`, 'i');
        headline = headline.replace(suffixPattern, '').trim();
      }
      const dedupKey = normalizeTitleForDedup(headline);
      if (!dedupKey || seenDedup.has(dedupKey)) continue;
      seenDedup.add(dedupKey);

      const { iso, label } = formatDateLabel(entry.pubDate);
      const summary = buildCleanSummary(entry, headline, publisher, targetEvent);
      const rssHtmlSource = entry.contentEncoded && entry.contentEncoded.length > entry.description.length
        ? entry.contentEncoded
        : entry.description;
      const rssBlocks = extractBlocksFromHtmlFragment(rssHtmlSource, headline);
      const articleHash = crypto.createHash('sha1').update(entry.link).digest('hex').slice(0, 16);
      const item: NewsHubItem = {
        id: `buzz-${articleHash}`,
        title: headline,
        summary,
        source: publisher,
        feedOrigin: entry.feedOrigin,
        publisher,
        author: entry.author,
        category: 'Fan Theories & Reddit',
        publishedAt: iso,
        dateLabel: label,
        readTime: estimateReadTime(`${headline} ${summary}`),
        articleUrl: entry.link,
        imageUrl: entry.imageUrl || targetEvent?.backdropUrl || targetEvent?.posterUrl || undefined,
        accentColor: targetEvent?.accentColor || '#a855f7',
        eventId: targetEvent?.id || cleanEventId || undefined,
        eventTitle: cleanTitle || undefined,
        eventCountdown: targetEvent?.countdownLabel,
        eventStatus: targetEvent?.status,
        mediaType: targetEvent?.mediaType,
        tmdbId: targetEvent?.tmdbId,
        inAppUrl: targetEvent ? `/?eventId=${encodeURIComponent(targetEvent.id)}#home-event-hub` : undefined,
        relevanceScore: 95,
        contentType: 'theory',
        isSpeculation: true,
        communitySource: inferSubredditLabel(headline.toLowerCase(), cleanTitle.toLowerCase()),
        rssBlocks: rssBlocks.length > 0 ? rssBlocks : undefined,
        engagement: {
          readTime: estimateReadTime(`${headline} ${summary}`)
        }
      };
      combined.push(item);
      // Register into in-memory buzz cache if missing so clicking it resolves in /api/buzz/article/:id
      if (memoryCache && !memoryCache.payload.items.some(existing => existing.id === item.id)) {
        memoryCache.payload.items.push(item);
      }
      if (combined.length >= 10) break;
    }
  }

  const finalTheories = combined.slice(0, 10);
  eventTheoriesCache.set(cacheKey, { expiresAt: now + 30 * 60 * 1000, items: finalTheories });
  return finalTheories;
}

