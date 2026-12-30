const BLOCKED_WIKI_DOMAINS = [
  'wikipedia.org',
  'wikiquote.org',
  'wikimedia.org',
  'wikidata.org',
  'wiktionary.org',
  'wikinews.org',
  'wikibooks.org',
  'wikiversity.org',
  'wikivoyage.org',
  'wikisource.org'
];

const BLOCKED_FANON_DOMAINS = [
  'ideas.fandom.com',
  'fanon.fandom.com',
  'fanfiction.fandom.com',
  'headcanon.fandom.com',
  'fanfiction.net',
  'archiveofourown.org',
  'wattpad.com',
  'mycast.io',
  'quotev.com'
];

export function isBlockedWikiUrlOrDomain(input?: string): boolean {
  if (!input) return false;
  const raw = input.trim().toLowerCase();
  if (!raw) return false;
  if (
    raw.includes('wikipedia.org') ||
    raw.includes('wikiquote.org') ||
    raw.includes('wikimedia.org') ||
    raw.includes('wikidata.org')
  ) {
    return true;
  }
  let host = raw;
  try {
    const parsed = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    host = raw.replace(/^https?:\/\/(?:www\.)?/i, '').split('/')[0].toLowerCase();
  }
  return BLOCKED_WIKI_DOMAINS.some(d => host === d || host.endsWith(`.${d}`));
}

export function isBlockedQuoteSource(input?: string): boolean {
  if (!input) return false;
  if (isBlockedWikiUrlOrDomain(input)) return true;
  const raw = input.trim().toLowerCase();
  let host = raw;
  try {
    const parsed = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    host = raw.replace(/^https?:\/\/(?:www\.)?/i, '').split('/')[0].toLowerCase();
  }
  return BLOCKED_FANON_DOMAINS.some(d => host === d || host.endsWith(`.${d}`));
}

/**
 * Deterministic quote extraction & verification from fetched page text.
 * No Wikipedia / Wikiquote. No fanon/fanfic. No AI-written dialogue.
 */

export interface FindQuotesParams {
  imdbId?: string;
  title: string;
  year?: number;
  mediaType: 'movie' | 'tv';
  seasonNumber?: number;
  seasonName?: string;
  includeSynopsis?: boolean;
  characters?: string[];
  priority?: boolean;
}

export interface FoundQuote {
  line: string;
  character: string;
  episodeNumber: number | null;
  source?: string;
  sourceDomain?: string;
  sourceUrl?: string;
}

export interface FindQuotesResult {
  quotes: FoundQuote[];
  synopsis?: string;
  hadError: boolean;
}

interface SearchDoc {
  url: string;
  domain: string;
  title: string;
  content: string;
  norm: string;
}

const GENERIC_LINE_RE =
  /^(?:yes|no|okay|ok|hello|hi|hey|thanks|thank you|goodbye|bye|what|why|how|sorry|please|wait|stop|look|listen)\b[.!?]*$/i;

export function cleanExtractedQuoteLine(raw: string): string {
  let line = String(raw || '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[[^\]]{1,60}\]/g, ' ')
    .replace(/\*\*|\_\_/g, '')
    .replace(/(^|\s)[*_](?=[^\s])|(?<=[^\s])[*_](?=\s|$|[.,!?;:'"”’])/g, '$1')
    .replace(/^:\s*/, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s"“”'‘’«»`]+|[\s"“”'‘’«»`]+$/g, '')
    .trim();

  const leadingStage = line.match(/^\([^)]{2,48}\)\s+(.{8,})$/);
  if (leadingStage?.[1]) {
    line = leadingStage[1].replace(/^[\s"“”'‘’«»`]+|[\s"“”'‘’«»`]+$/g, '').trim();
  }
  return line;
}

export function normalizeText(t: string): string {
  return (t || '')
    .toLowerCase()
    .replace(/\[[^\]]{1,60}\]/g, ' ')
    .replace(/[’‘`]/g, "'")
    .replace(/&amp;/g, ' and ')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanMarkdownText(raw: string, isImdb: boolean): string {
  let text = String(raw || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (isImdb) {
    const footerMarkers = [
      /\n#{0,4}\s*Recently viewed\b/i,
      /\n#{0,4}\s*More from IMDb\b/i,
      /\n#{0,4}\s*Explore more\b/i,
      /\n#{0,4}\s*More to explore\b/i,
      /\n#{0,4}\s*Related news\b/i,
      /\n#{0,4}\s*Contribute to this page\b/i,
      /\nIn Memoriam:\s*Stars We Lost/i,
      /\nThe Billion-Dollar Movie Club:/i,
      /\nGet the IMDb app\b/i,
      /\nSign in for more access\b/i
    ];
    let cutEnd = text.length;
    for (const marker of footerMarkers) {
      const idx = text.search(marker);
      if (idx > 120 && idx < cutEnd) {
        cutEnd = idx;
      }
    }
    if (cutEnd < text.length) {
      text = text.slice(0, cutEnd).trim();
    }

    if (text.length > 350) {
      const jumpToIdx = text.search(/\nJump to\b/i);
      const quotesAllIdx = text.search(/\nShowing all\s+\d+\s+items?\b/i);
      const headingMatches = Array.from(text.matchAll(/\n#{1,4}\s*Quotes(?:\s*\(\d+\))?\s*\n/gi));
      const lastHeadingIdx = headingMatches.length > 0 ? (headingMatches[headingMatches.length - 1].index ?? -1) : -1;

      const anchorCandidates = [jumpToIdx, quotesAllIdx, lastHeadingIdx].filter(
        idx => idx >= 0 && idx < text.length - 100
      );
      if (anchorCandidates.length > 0) {
        const bestAnchor = Math.max(...anchorCandidates);
        text = text.slice(bestAnchor).trim();
      } else {
        const firstSpeakerIdx = text.search(
          /\n(?:[*\-]\s+)?(?:\*\*)?[A-Z][A-Za-z0-9 .'\-]{1,36}(?:\*\*)?(?:\s*\([^)]{1,24}\))?\s*:\s+\S/
        );
        if (firstSpeakerIdx > 250) {
          text = text.slice(Math.max(0, firstSpeakerIdx - 60)).trim();
        }
      }
    }
  }

  return text;
}

const SPAM_AND_FUNDRAISING_RE =
  /\b(?:venmo|cashapp|cameo|patreon|givesendgo|paypal|gofundme|subscribestar|kofi|ko-fi|donations?|tipjar|tip jar|crypto|bitcoin|ethereum|usdt|merch|discord|subreddit|reddit|u\/[a-z0-9_-]+|r\/[a-z0-9_-]+)\b/i;

const PROMOTIONAL_OR_MARKETING_RE =
  /\b(?:subscribe|follow us|like and share|promo code|discount|sponsor|advertisement|affiliate|click here|check out my|check out our|link in bio|our sponsor|brought to you by)\b/i;

export function isSpamOrPromotionalContent(text: string, speaker?: string): boolean {
  const combined = `${speaker || ''} ${text}`;
  if (SPAM_AND_FUNDRAISING_RE.test(combined)) return true;
  if (PROMOTIONAL_OR_MARKETING_RE.test(combined)) return true;
  if (/(https?:\/\/|www\.)/i.test(combined)) return true;
  return false;
}

const IMDB_SKIP_SPEAKER_RE =
  /^(?:imdb|menu|sign in|quotes|trivia|goofs|edit|more from|more like this|note|notes|all|related|about|follow us|trending|cast|director|directors|writer|writers|producer|producers|release date|runtime|genre|genres|taglines?|source|sources|in memoriam|the billion-dollar movie club|recently viewed|explore more|more to explore|get the imdb app|contribute|permalink|share|was this interesting|jump to|showing all|stars|country|language|budget|box office)$/i;

export function extractDialogueFromText(params: {
  text: string;
  url: string;
  domain: string;
  targetTitle?: string;
  maxQuotes?: number;
}): FoundQuote[] {
  const out: FoundQuote[] = [];
  const seen = new Set<string>();
  const maxQuotes = params.maxQuotes ?? 80;
  const targetLower = (params.targetTitle || '').trim().toLowerCase();
  const lines = String(params.text || '').split('\n');

  const isChromeOrStopLine = (l: string): boolean =>
    /^(?:Edit|Share|Permalink|Was this interesting\??|Recently viewed|More from IMDb|Explore more|More to explore|Get the IMDb app|Sign in for more access|Contribute to this page|Jump to|Back to top|---+|===+)$/i.test(
      l.trim()
    );

  const pushQuote = (rawSpeaker: string, rawBody: string) => {
    if (out.length >= maxQuotes) return;
    const speaker = cleanExtractedQuoteLine(rawSpeaker).replace(/\s*\([^)]{1,24}\)\s*$/g, '').trim();
    const line = cleanExtractedQuoteLine(rawBody);
    if (!speaker || speaker.length < 2 || speaker.length > 42) return;
    if (IMDB_SKIP_SPEAKER_RE.test(speaker)) return;
    if (isSpamOrPromotionalContent(line, speaker)) return;
    if (/^(?:\d+|chapter|part|scene|act|season|episode)\b/i.test(speaker)) return;
    if (targetLower && speaker.toLowerCase() === targetLower) return;

    const norm = normalizeText(line);
    const words = norm.split(' ').filter(Boolean);
    if (words.length < 3 || norm.length < 10 || line.length > 360 || words.length > 65) return;
    if (GENERIC_LINE_RE.test(line) || seen.has(norm)) return;
    if (/^(?:https?:\/\/|www\.|image:|menu|skip to|advertisement|updated \d+[dhm] ago)/i.test(line)) return;
    if (/https?:\/\/|\.com\b|\.org\b|wikipedia|wikiquote|wikimedia/i.test(line)) return;
    if (/\b(?:titles?\s+\d+|stars we lost in|billion-dollar movie club)\b/i.test(line)) return;

    seen.add(norm);
    out.push({
      line,
      character: /^[A-Za-z][A-Za-z.'\- ]{1,40}$/.test(speaker) ? speaker : '',
      episodeNumber: null,
      source: params.domain,
      sourceDomain: params.domain,
      sourceUrl: params.url
    });
  };

  const speakerLineRe =
    /^(?:[*•\-]\s+)?(?:\*\*)?([A-Z][A-Za-z0-9 .'\-\/]{1,40}?)(?:\*\*)?(?:\s*\((?:V\.O\.|O\.S\.|cont'd|voiceover|narrating|to [^)]{1,24})\))?\s*:\s+(.+)$/;

  for (let i = 0; i < lines.length && out.length < maxQuotes; i++) {
    const raw = lines[i].trim();
    if (!raw || isChromeOrStopLine(raw)) continue;

    const normalizedRaw = raw.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim();
    const m = normalizedRaw.match(speakerLineRe);
    if (!m?.[1] || !m?.[2]) continue;

    let body = m[2].trim();
    let j = i + 1;
    while (j < lines.length) {
      const nextRaw = lines[j].trim().replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim();
      if (!nextRaw || isChromeOrStopLine(nextRaw) || speakerLineRe.test(nextRaw)) break;
      if (/^#{1,4}\s/.test(nextRaw) || /^[*•\-]\s+/.test(nextRaw)) break;
      if (body.length + nextRaw.length > 340) break;
      body = `${body} ${nextRaw}`;
      j++;
    }
    i = j - 1;

    pushQuote(m[1], body);
  }

  return out;
}

const GENERIC_SUBTITLE_WORDS = new Set([
  'season', 'seasons', 'episode', 'episodes', 'series', 'show', 'quotes', 'quote',
  'best', 'top', 'famous', 'iconic', 'memorable', 'funny', 'favorite', 'favourite',
  'greatest', 'unforgettable', 'classic', 'every', 'must', 'official',
  'transcript', 'transcripts', 'script', 'dialogue', 'lines', 'line', 'review', 'reviews',
  'recap', 'recaps', 'cast', 'ending', 'explained', 'movie', 'film', 'tv', 'imdb',
  'reddit', 'fandom', 'wiki', 'trailer', 'plot', 'synopsis', 'overview', 'all', 'the',
  'and', 'of', 'in', 'from', 'on', 'a', 'an', 'part',
  'screenrant', 'screen', 'collider', 'metacritic', 'rotten', 'tomatoes'
]);

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripLeadingArticle(s: string): string {
  return s.replace(/^(?:the|a|an)\s+/i, '').trim();
}

function containsWholePhrase(haystack: string, phrase: string): boolean {
  if (!phrase) return false;
  if (phrase.includes(' ')) return haystack.includes(phrase);
  return new RegExp(`\\b${escapeRegex(phrase)}\\b`).test(haystack);
}

function seasonMismatch(doc: SearchDoc, season?: number): boolean {
  if (season === undefined) return false;
  const titleWithoutRanges = doc.title.replace(/\bseasons?\s+\d{1,2}\s*(?:-|–|—|to|through)\s*\d{1,2}\b/gi, '');
  const m = titleWithoutRanges.match(/\bseason\s+(\d{1,2})\b/i);
  if (m && parseInt(m[1], 10) !== season) return true;

  const urlWithoutRanges = doc.url.replace(/seasons?[-_ ]?\d{1,2}[-_ ](?:to|through|\d{1,2})/gi, '');
  const um = urlWithoutRanges.match(/\/season[-_ ]?(\d{1,2})(?=[/_.-]|$)/i);
  if (um && parseInt(um[1], 10) !== season) return true;

  return false;
}

function yearMismatch(doc: SearchDoc, targetYear?: number): boolean {
  if (!targetYear || !Number.isFinite(targetYear)) return false;

  const urlYears = Array.from(doc.url.matchAll(/\/((?:19|20)\d{2})\//g)).map(m => parseInt(m[1], 10));
  if (urlYears.some(y => y < targetYear - 1)) {
    return true;
  }

  const parenRanges = Array.from(
    doc.title.matchAll(/\((?:TV\s+(?:Series|Mini[- ]Series)\s+)?(\d{4})(?:\s*[–-]\s*(\d{4}|present)?)?\)/gi)
  );
  if (parenRanges.length > 0) {
    const anyMatches = parenRanges.some(m => {
      const startY = parseInt(m[1], 10);
      const endY = m[2] ? (m[2].toLowerCase() === 'present' ? new Date().getFullYear() + 1 : parseInt(m[2], 10)) : startY;
      return targetYear >= startY - 1 && targetYear <= endY + 1;
    });
    if (!anyMatches) return true;
  }

  return false;
}

export function isDocRelevantToTarget(
  doc: SearchDoc,
  params: { title: string; year?: number; seasonNumber?: number; imdbId?: string }
): boolean {
  if (isBlockedQuoteSource(doc.url)) return false;
  if (seasonMismatch(doc, params.seasonNumber)) return false;

  const urlImdbMatch = doc.url.match(/imdb\.com\/title\/(tt\d+)/i);
  if (urlImdbMatch && params.imdbId && /^tt\d+$/i.test(params.imdbId)) {
    return urlImdbMatch[1].toLowerCase() === params.imdbId.trim().toLowerCase();
  }

  if (yearMismatch(doc, params.year)) return false;

  const rawTitle = (params.title || '').trim();
  if (!rawTitle || rawTitle.toLowerCase() === 'untitled') return true;

  const normTitle = normalizeText(rawTitle);
  const coreTitle = stripLeadingArticle(normTitle);
  if (!coreTitle) return true;

  const docHeader = normalizeText(`${doc.title} ${doc.url.replace(/[/_-]+/g, ' ')}`);

  if (!containsWholePhrase(doc.norm, coreTitle) && !containsWholePhrase(doc.norm, normTitle)) {
    return false;
  }

  const colonMatch = rawTitle.match(/^(.+?)\s*[:\-–—]\s*(.+)$/);
  const sequelMatch = !colonMatch
    ? rawTitle.match(/^(.+?)\s+(\d{1,4}|part\s+(?:two|three|four|five|ii|iii|iv|v|2|3|4|5))$/i)
    : null;

  const splitMatch = colonMatch || sequelMatch;
  if (splitMatch) {
    const prefixCore = stripLeadingArticle(normalizeText(splitMatch[1]));
    const suffixNorm = normalizeText(splitMatch[2]);
    const headerHasFull = containsWholePhrase(docHeader, coreTitle) || containsWholePhrase(docHeader, normTitle);

    if (!headerHasFull && prefixCore.length >= 3 && containsWholePhrase(docHeader, prefixCore) && suffixNorm) {
      if (!containsWholePhrase(docHeader, suffixNorm)) {
        return false;
      }
    }
  } else {
    const rawWithoutArticle = stripLeadingArticle(rawTitle);
    const domainClean = doc.domain.replace(/[^a-z0-9]/gi, '').toLowerCase();
    const subPatterns = [
      new RegExp(`\\b${escapeRegex(rawTitle)}\\s*([:\\-–—])\\s*([A-Za-z0-9][A-Za-z0-9\\s'&-]{1,40})`, 'i'),
      ...(rawWithoutArticle !== rawTitle
        ? [new RegExp(`\\b${escapeRegex(rawWithoutArticle)}\\s*([:\\-–—])\\s*([A-Za-z0-9][A-Za-z0-9\\s'&-]{1,40})`, 'i')]
        : [])
    ];
    for (const pat of subPatterns) {
      const m = doc.title.match(pat);
      if (m?.[2]) {
        const sep = m[1];
        const subWords = normalizeText(m[2]).split(' ').filter(Boolean);
        const firstWord = subWords[0] || '';
        const secondWord = subWords[1] || '';
        const isYear = /^(?:19|20)\d{2}$/.test(firstWord);
        const isListicleCount = /^\d+$/.test(firstWord) && GENERIC_SUBTITLE_WORDS.has(secondWord);
        const joinedSub = subWords.join('');
        const isSiteName =
          sep !== ':' &&
          domainClean.length >= 3 &&
          ((firstWord.length >= 3 && domainClean.includes(firstWord)) ||
            (joinedSub.length >= 4 && domainClean.includes(joinedSub)));
        if (firstWord && !isYear && !isListicleCount && !isSiteName && !GENERIC_SUBTITLE_WORDS.has(firstWord)) {
          return false;
        }
      }
    }

    const numberedSequelRe = new RegExp(
      `\\b${escapeRegex(coreTitle)}\\s+(?:2|3|4|5|ii|iii|iv|v|2049|part\\s+(?:2|3|4|two|three|four|ii|iii|iv))\\b`,
      'i'
    );
    if (numberedSequelRe.test(docHeader)) {
      return false;
    }
  }

  return true;
}

function htmlToPlainLines(html: string): string {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/blockquote)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function findQuotesWithStatus(params: FindQuotesParams): Promise<FindQuotesResult> {
  const title = (params.title || '').trim();
  if (!title || title.toLowerCase() === 'untitled') return { quotes: [], hadError: false };

  const cleanImdbId = params.imdbId && /^tt\d+$/i.test(params.imdbId.trim()) ? params.imdbId.trim() : undefined;
  if (!cleanImdbId) {
    return { quotes: [], hadError: false };
  }

  const imdbQuotesUrl = `https://www.imdb.com/title/${cleanImdbId}/quotes/`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const res = await fetch(imdbQuotesUrl, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });
    if (!res.ok) {
      return { quotes: [], hadError: false };
    }
    const html = await res.text();
    const text = cleanMarkdownText(htmlToPlainLines(html), true);
    if (!text) return { quotes: [], hadError: false };
    const direct = extractDialogueFromText({
      text,
      url: imdbQuotesUrl,
      domain: 'imdb.com',
      targetTitle: title,
      maxQuotes: 60
    });
    return { quotes: direct, hadError: false };
  } catch {
    return { quotes: [], hadError: false };
  } finally {
    clearTimeout(timer);
  }
}

export async function extractVerifiedQuotesFromPageText(params: {
  url: string;
  domain: string;
  pageTitle?: string;
  text: string;
  targetTitle?: string;
  mediaType?: 'movie' | 'tv';
  seasonNumber?: number;
  characters?: string[];
  maxQuotes?: number;
}): Promise<FoundQuote[]> {
  const isImdb = params.domain.includes('imdb.com');
  const cleanText = cleanMarkdownText(params.text, isImdb).slice(0, 40000);
  if (!cleanText) return [];

  const maxQuotes = params.maxQuotes ?? 100;
  return extractDialogueFromText({
    text: cleanText,
    url: params.url,
    domain: params.domain,
    targetTitle: params.targetTitle,
    maxQuotes
  });
}

export async function findQuotes(params: FindQuotesParams): Promise<FoundQuote[]> {
  return (await findQuotesWithStatus(params)).quotes;
}
