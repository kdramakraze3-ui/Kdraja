import { db } from './db.js';
import { tmdb } from './tmdb.js';
import { ONE_PIECE_XPERIENCE_SEASON_SYNOPSES } from './xperience-metadata.js';
import {
  extractVerifiedQuotesFromPageText,
  findQuotesWithStatus,
  isBlockedQuoteSource,
  isBlockedWikiUrlOrDomain
} from './quotes-finder.js';

const HONORIFIC_PREFIX_RE =
  /^(?:mr|mrs|ms|miss|dr|doctor|prof|professor|det|detective|sgt|sergeant|lt|lieutenant|capt|captain|cmdr|commander|gen|general|col|colonel|maj|major|agent|special agent|officer|inspector|chief|commissioner|sir|lord|lady|king|queen|prince|princess|father|sister|brother|reverend|rev|judge|senator|president|mayor|coach|the)\.?\s+/i;

const INVALID_SPEAKER_RE =
  /^(?:season\s*\d+|episode\s*\d+|part\s*\d+|chapter\s*\d+|act\s*\d+|volume\s*\d+|book\s*\d+|cast|quotes?|dialogues?|about|contents|external links|see also|main article|further information|references|notes?|trivia|taglines?|credits?|reception|awards|navigation|plot|synopsis|summary|overview|episodes?|characters?|unknown|anonymous|narrator|various|multiple|all|crowd|voice|voices|title|imdb|wikiquote|wikipedia|ranker|fandom)$/i;

export interface CharacterAliasEntry {
  displayName: string;
  primaryName?: string;
  aliases: string[];
  actorName?: string;
}

function normalizePersonToken(name: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/["“”()[\]]/g, ' ')
    .replace(/[^a-z0-9'\s\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isInvalidSpeakerLabel(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.length < 2 || trimmed.length > 48) return true;
  if (INVALID_SPEAKER_RE.test(trimmed)) return true;
  if (/^\d{4}\s*[-–—]\s*(\d{4}|present)?$/i.test(trimmed)) return true;
  if (/^\d+(?:\.\d+)*\b/.test(trimmed)) return true;
  if (/https?:\/\/|\.com\b|\.org\b|\.net\b/i.test(trimmed)) return true;
  if (/\b(?:directed by|written by|screenplay|created by|starring|aired|season\s+\d+|episode\s+\d+)\b/i.test(trimmed)) return true;
  if (/\s+(?:and|&|with|vs\.?|to)\s+/i.test(trimmed)) {
    if (trimmed.split(/\s+(?:and|&|with|to)\s+/i).length >= 2 && trimmed.length > 18) return true;
  }
  if ((trimmed.match(/,/g) || []).length >= 2) return true;
  return false;
}

function normalizeCastEntries(
  castOrCharacters?: Array<string | CharacterAliasEntry>
): CharacterAliasEntry[] {
  if (!Array.isArray(castOrCharacters)) return [];
  const entries: CharacterAliasEntry[] = [];
  for (const item of castOrCharacters) {
    if (!item) continue;
    if (typeof item === 'string') {
      const clean = item.trim();
      if (!clean) continue;
      const parts = clean
        .split(/\s*\/\s*|\s+a\.?k\.?a\.?\s+/i)
        .map(p => p.trim())
        .filter(Boolean);
      const aliases = new Set<string>([clean, ...parts]);
      for (const p of parts) {
        const quotedNick = p.match(/["“']([^"”']{2,24})["”']/);
        if (quotedNick?.[1]) aliases.add(quotedNick[1].trim());
        const noQuote = p.replace(/["“”']/g, '').replace(/\s+/g, ' ').trim();
        if (noQuote) aliases.add(noQuote);
      }
      entries.push({
        displayName: clean,
        primaryName: parts[0] || clean,
        aliases: Array.from(aliases)
      });
    } else if (item.displayName) {
      const aliases = new Set<string>([item.displayName, ...(item.aliases || [])]);
      if (item.primaryName) aliases.add(item.primaryName);
      entries.push({
        displayName: item.displayName,
        primaryName: item.primaryName || item.displayName,
        aliases: Array.from(aliases).filter(Boolean),
        actorName: item.actorName
      });
    }
  }
  return entries;
}

export function matchSpeakerToCast(
  rawSpeaker: string,
  castOrCharacters?: Array<string | CharacterAliasEntry>
): string | null {
  const trimmed = (rawSpeaker || '').trim();
  if (isInvalidSpeakerLabel(trimmed)) return null;

  const entries = normalizeCastEntries(castOrCharacters);
  if (entries.length === 0) return trimmed;

  const rawNorm = normalizePersonToken(trimmed);
  const strippedNorm = normalizePersonToken(trimmed.replace(HONORIFIC_PREFIX_RE, ''));
  const candidates = Array.from(new Set([rawNorm, strippedNorm].filter(s => s.length >= 2)));

  for (const entry of entries) {
    const aliasNorms = entry.aliases.map(normalizePersonToken).filter(Boolean);
    const aliasStripped = entry.aliases
      .map(a => normalizePersonToken(a.replace(HONORIFIC_PREFIX_RE, '')))
      .filter(Boolean);
    const allNorms = new Set([...aliasNorms, ...aliasStripped]);
    for (const c of candidates) {
      if (allNorms.has(c)) {
        return entry.displayName;
      }
    }
  }

  for (const entry of entries) {
    if (entry.actorName) {
      const actorNorm = normalizePersonToken(entry.actorName);
      if (actorNorm && candidates.includes(actorNorm)) {
        return entry.displayName;
      }
    }
  }

  const tokenMatches: CharacterAliasEntry[] = [];
  for (const entry of entries) {
    const aliasNorms = entry.aliases
      .map(a => normalizePersonToken(a.replace(HONORIFIC_PREFIX_RE, '')))
      .filter(Boolean);

    let matched = false;
    for (const c of candidates) {
      const cWords = c.split(/\s+/).filter(w => w.length >= 3);
      if (cWords.length === 0) continue;
      for (const aNorm of aliasNorms) {
        const aWords = aNorm.split(/\s+/).filter(w => w.length >= 2);
        if (aWords.length === 0) continue;
        const allCandInAlias = cWords.every(w => aWords.includes(w));
        const allAliasInCand = aWords.length >= 1 && aWords.every(w => c.split(/\s+/).includes(w));
        if (allCandInAlias || allAliasInCand) {
          matched = true;
          break;
        }
      }
      if (matched) break;
    }
    if (matched) tokenMatches.push(entry);
  }

  if (tokenMatches.length === 1) {
    return tokenMatches[0].displayName;
  }

  if (tokenMatches.length > 1 && strippedNorm.includes(' ')) {
    const exactish = tokenMatches.find(e =>
      e.aliases.some(a => normalizePersonToken(a).includes(strippedNorm) || strippedNorm.includes(normalizePersonToken(a)))
    );
    if (exactish) return exactish.displayName;
  }

  return null;
}

const DEFAULT_TMDB_API_KEY = 'fadaea59bd39472938039d3b1a9aec82';
const CACHE_VERSION_PREFIX = 'v32_';
const CACHE_TTL_MS = 30 * 24 * 3600 * 1000;
const EMPTY_RETRY_TTL_MS = 6 * 3600 * 1000;
const MAX_GENERATED_QUOTES = 15;

const SEASON_WORDS_TO_NUM: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15
};

function decodeHtmlEntities(text: string): string {
  return (text || '')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&ldquo;/g, '“')
    .replace(/&rdquo;/g, '”')
    .replace(/&lsquo;/g, '‘')
    .replace(/&rsquo;/g, '’')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&hellip;/g, '…')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function normalizeLookupTitle(t: string): string {
  return (t || '')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeQuoteKey(line: string): string {
  return (line || '')
    .toLowerCase()
    .replace(/[’‘`'"]/g, '')
    .replace(/[“”„‟]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function areNearDuplicateLines(a: string, b: string): boolean {
  const na = normalizeQuoteKey(a);
  const nb = normalizeQuoteKey(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const shorter = na.length <= nb.length ? na : nb;
  const longer = na.length <= nb.length ? nb : na;
  return shorter.length >= 14 && longer.includes(shorter);
}

// ==========================================
// CHARACTER NORMAL NAME & ALIAS RESOLUTION
// ==========================================

export interface CharacterIdentity extends CharacterAliasEntry {
  displayName: string;
  primaryName: string;
  aliases: string[];
  actorName?: string;
}

const TECHNICAL_PAREN_RE =
  /\s*\((?:voice|uncredited|archive footage|archive sound|cameo|uncredited voice|singing voice|scenes deleted|stunts|motion capture|credit only|as\s+[^)]*|episodes?\s*[^)]*|seasons?\s*[^)]*|young|older|child|teen|flashback|narrator|self|himself|herself|various|additional voices)[^)]*\)/gi;

const NOISE_ROLE_PART_RE =
  /^(?:himself|herself|self|narrator|various|additional voices|background|uncredited|voice|young\s+|old\s+|older\s+|baby\s+|child\s+|teen\s+|flashback\s+)/i;

export function parseCharacterIdentity(raw: string, actorName?: string): CharacterIdentity {
  if (!raw || !raw.trim()) {
    return { displayName: '', primaryName: '', aliases: [], actorName };
  }

  // Strip technical production parentheticals while keeping genuine alias parentheticals like "(The Trinity Killer)"
  let working = raw.replace(TECHNICAL_PAREN_RE, '').trim();

  // Extract any remaining short alias inside parentheses (e.g. "Arthur Mitchell (Trinity Killer)")
  const parenAliases: string[] = [];
  working = working.replace(/\s*\(([^()]{2,34})\)\s*/g, (_m, inner) => {
    const cleanInner = String(inner || '').trim();
    if (
      cleanInner &&
      !NOISE_ROLE_PART_RE.test(cleanInner) &&
      !/\b(?:episode|season|credited|voice|segment|pilot|uncredited|archive|cameo|footage)\b/i.test(cleanInner)
    ) {
      parenAliases.push(cleanInner);
    }
    return ' ';
  });

  working = working.replace(/\s+/g, ' ').trim();

  const rawParts = working
    .split(/\s*\/\s*|\s+a\.?k\.?a\.?\s+/i)
    .map(p => p.replace(/\s+/g, ' ').trim())
    .filter(p => p.length > 0 && !NOISE_ROLE_PART_RE.test(p));

  const distinctParts: string[] = [];
  const seenLower = new Set<string>();
  const addPart = (part: string) => {
    const clean = part.replace(/\s+/g, ' ').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!seenLower.has(key)) {
      seenLower.add(key);
      distinctParts.push(clean);
    }
  };

  for (const p of rawParts) addPart(p);
  for (const pa of parenAliases) addPart(pa);

  const primaryName = distinctParts[0] || working.replace(/["“”]/g, '').trim();
  // Display normal name + primary alias cleanly when a character has a known alias (e.g. "Tony Stark / Iron Man")
  const displayName =
    distinctParts.length >= 2
      ? `${distinctParts[0]} / ${distinctParts[1]}`
      : primaryName;

  const aliases = new Set<string>();
  if (displayName) aliases.add(displayName);
  if (primaryName) aliases.add(primaryName);

  for (const part of distinctParts) {
    aliases.add(part);
    // Handle quoted nickname inside name: e.g. James "Sawyer" Ford -> Sawyer, James Ford
    const nickMatch = part.match(/["“']([^"”']{2,26})["”']/);
    if (nickMatch?.[1]) {
      aliases.add(nickMatch[1].trim());
      const withoutNick = part.replace(/["“'][^"”']+["”']/g, '').replace(/\s+/g, ' ').trim();
      if (withoutNick) aliases.add(withoutNick);
      const unquoted = part.replace(/["“”']/g, '').replace(/\s+/g, ' ').trim();
      if (unquoted) aliases.add(unquoted);
    }
  }

  return {
    displayName,
    primaryName,
    aliases: Array.from(aliases).filter(Boolean),
    actorName: actorName?.trim() || undefined
  };
}

export function cleanCharacterName(raw: string): string {
  return parseCharacterIdentity(raw).displayName;
}

export function mapActorToCharacter(
  speakerOrActor: string,
  actorToCharMap: Map<string, string>,
  defaultChar = ''
): string {
  if (!speakerOrActor) return defaultChar;
  const trimmed = speakerOrActor.trim();
  const lower = trimmed.toLowerCase();

  if (actorToCharMap.has(lower)) {
    return cleanCharacterName(actorToCharMap.get(lower)!);
  }

  for (const [actor, char] of actorToCharMap.entries()) {
    if (lower === actor || lower.includes(actor) || actor.includes(lower)) {
      return cleanCharacterName(char);
    }
  }

  return cleanCharacterName(trimmed);
}

// ==========================================
// DATA MODELS
// ==========================================

export type QuoteSourceType = 'imported' | 'user' | string;

export interface QuoteOption {
  line: string;
  character: string;
  title?: string;
  mediaType?: 'movie' | 'tv';
  source: QuoteSourceType;
  isAi: boolean;
  sourceUrl?: string;
  sourceDomain?: string;
  season?: number | 'series';
  episodeNumber?: number;
  episodeTitle?: string;
  verificationMethod?: string;
  verifiedAt?: string;
  iconicScore?: number;
}

export interface QuotesSynopsisRecord {
  key: string;
  imdbId: string;
  seasonNumber?: number;
  titleName: string;
  synopsis: string;
  synopsisSource: string;
  quotes: QuoteOption[];
  defaultQuoteIndex: number;
  status: 'ready' | 'pending';
  generatedAt: string;
  nextRetryAt?: number;
  sources: {
    synopsisSource: string;
    quoteSource: string;
  };
  verifiedCount: number;
  aiCount: number;
}

// Synopsis-only overrides (ZERO quote text in code!)
const CURATED_SYNOPSES: Record<
  string,
  {
    titleMatch?: string;
    synopsis: string;
    synopsisSource: string;
    seasons?: Record<number, { synopsis: string }>;
  }
> = {
  tt0773262: {
    synopsis:
      'By day, mild-mannered Dexter Morgan is a blood spatter analyst for the Miami Metro Police. By night, he is a serial killer who targets other murderers who have slipped through the justice system.',
    synopsisSource: 'cinemeta',
    seasons: {
      1: {
        synopsis:
          "Dexter tracks the Ice Truck Killer while wrestling with his foster father Harry's strict code and dark memories of his childhood."
      },
      2: {
        synopsis:
          "When scuba divers discover Dexter's underwater dumping ground, the Bay Harbor Butcher investigation begins, led by Sergeant James Doakes."
      },
      3: {
        synopsis:
          'Dexter forms an unlikely alliance with Assistant District Attorney Miguel Prado while dealing with the Skinner.'
      }
    }
  },
  tt6723592: {
    synopsis:
      'In a world where magic is everything, Asta and Yuno are found abandoned at a church on the same day. While Yuno is gifted with exceptional magical powers, Asta is the only one in the world without any.',
    synopsisSource: 'cinemeta',
    seasons: {
      1: {
        synopsis:
          'Asta receives a rare five-leaf clover grimoire with an anti-magic sword and joins the Black Bulls magic knight squad.'
      }
    }
  },
  tt22084616: {
    titleMatch: 'brand new day',
    synopsis:
      'Following the events of No Way Home, Peter Parker navigates isolation and mutating spider abilities in New York while confronting whether he can ever separate being Spider-Man from Peter Parker.',
    synopsisSource: 'cinemeta'
  },
  '969681': {
    titleMatch: 'brand new day',
    synopsis:
      'Following the events of No Way Home, Peter Parker navigates isolation and mutating spider abilities in New York while confronting whether he can ever separate being Spider-Man from Peter Parker.',
    synopsisSource: 'cinemeta'
  },
  tt37287335: {
    synopsis:
      'After breaking the mysterious "One Wish Willow" stick to win his crush\'s heart, hopeless romantic Bear gets what he asked for—only to discover Nikki\'s sudden devotion is a sinister obsession.',
    synopsisSource: 'cinemeta'
  },
  '1339713': {
    synopsis:
      'After breaking the mysterious "One Wish Willow" stick to win his crush\'s heart, hopeless romantic Bear gets what he asked for—only to discover Nikki\'s sudden devotion is a sinister obsession.',
    synopsisSource: 'cinemeta'
  },
  tt5463162: {
    titleMatch: 'deadpool 2',
    synopsis:
      'Foul-mouthed mutant mercenary Wade Wilson assembles a team of fellow mutant rogues—X-Force—to protect a young boy with fiery abilities from the brutal, time-traveling cyborg Cable.',
    synopsisSource: 'cinemeta'
  },
  '383498': {
    titleMatch: 'deadpool 2',
    synopsis:
      'Foul-mouthed mutant mercenary Wade Wilson assembles a team of fellow mutant rogues—X-Force—to protect a young boy with fiery abilities from the brutal, time-traveling cyborg Cable.',
    synopsisSource: 'cinemeta'
  },
  tt0371746: {
    titleMatch: 'iron man',
    synopsis:
      'After being held captive in an Afghan cave, billionaire engineer Tony Stark creates a unique weaponized suit of armor to fight evil.',
    synopsisSource: 'cinemeta'
  },
  '1726': {
    titleMatch: 'iron man',
    synopsis:
      'After being held captive in an Afghan cave, billionaire engineer Tony Stark creates a unique weaponized suit of armor to fight evil.',
    synopsisSource: 'cinemeta'
  },
  tt6263850: {
    titleMatch: 'deadpool & wolverine',
    synopsis:
      'After the Time Variance Authority pulls Wade Wilson from his quiet life, Deadpool must convince a reluctant, battle-scarred Wolverine from another universe to help save his timeline from erasure.',
    synopsisSource: 'cinemeta'
  },
  '533535': {
    titleMatch: 'deadpool & wolverine',
    synopsis:
      'After the Time Variance Authority pulls Wade Wilson from his quiet life, Deadpool must convince a reluctant, battle-scarred Wolverine from another universe to help save his timeline from erasure.',
    synopsisSource: 'cinemeta'
  }
};

// ==========================================
// FANDOM HTML IMPORT PARSER (NON-WIKI ONLY)
// ==========================================

const IMPORT_HEADERS = {
  'User-Agent': 'PineappleCinemaHub/4.0 (https://localhost)',
  Accept: 'application/json'
};

const SKIP_SECTION_RE =
  /^(?:contents|cast|external links|see also|about\b|taglines?|references|notes?|navigation|trivia|awards|reception|credits|sources|plot|synopsis)$/i;

function parseSeasonNumberFromHeading(heading: string): number | null {
  const h = (heading || '').trim();
  const numMatch = h.match(/\bseason\s+(\d{1,2})\b/i);
  if (numMatch) {
    const n = parseInt(numMatch[1], 10);
    return isNaN(n) ? null : n;
  }
  const wordMatch = h.match(/\bseason\s+(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen)\b/i);
  if (wordMatch) {
    return SEASON_WORDS_TO_NUM[wordMatch[1].toLowerCase()] ?? null;
  }
  const epCodeMatch = h.match(/\bs0?(\d{1,2})e\d{1,2}\b/i) || h.match(/\b(\d{1,2})x\d{1,2}\b/i);
  if (epCodeMatch) {
    const n = parseInt(epCodeMatch[1], 10);
    return isNaN(n) ? null : n;
  }
  return null;
}

function parseQuotesFromFandomHtml(params: {
  html: string;
  sourceUrl: string;
  source: QuoteSourceType;
  sourceDomain?: string;
  castIdentities: CharacterIdentity[];
  seasonNumber?: number;
  pageIsDedicatedSeason?: boolean;
  maxQuotes?: number;
}): QuoteOption[] {
  if (isBlockedWikiUrlOrDomain(params.sourceUrl) || isBlockedWikiUrlOrDomain(params.sourceDomain)) {
    return [];
  }

  const results: QuoteOption[] = [];
  const seenKeys: string[] = [];
  const maxQuotes = params.maxQuotes ?? 25;
  const scanCap = Math.max(1200, maxQuotes * 40);

  const html = (params.html || '')
    .replace(/<div[^>]*\b(?:id="toc"|class="[^"]*\btoc\b[^"]*")[\s\S]*?<\/div>/gi, '')
    .replace(/<span[^>]*class="mw-editsection"[\s\S]*?<\/span>/gi, '')
    .replace(/<table[\s\S]*?<\/table>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '');

  const stripTagsPreserveWords = (chunk: string) =>
    chunk.replace(/<br\s*\/?>/gi, ' ').replace(/<\/(?:p|div|li|dd|dt|h\d)>/gi, ' ').replace(/<[^>]*>/g, '').trim();

  const pushQuote = (
    rawLine: string,
    explicitSpeaker?: string,
    detectedSeason?: number | null,
    signals?: { hasBoldDialogue?: boolean; isListQuote?: boolean }
  ) => {
    if (results.length >= scanCap) return;

    if (params.seasonNumber !== undefined && !params.pageIsDedicatedSeason) {
      if (detectedSeason !== params.seasonNumber) return;
    }

    let line = decodeHtmlEntities(rawLine)
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/^:\s*/, '')
      .replace(/\s+/g, ' ')
      .replace(/^["“'’]+|["”'’]+$/g, '')
      .trim();

    let speaker = explicitSpeaker
      ? decodeHtmlEntities(explicitSpeaker).replace(/\[[^\]]*\]/g, '').replace(/:\s*$/, '').trim()
      : '';

    if (!speaker) {
      const colonMatch = line.match(
        /^([A-Z][A-Za-z0-9.'\-]{1,20}(?:\s+[A-Za-z0-9.'\-]{1,20}){0,3})\s*(?:\([^)]{1,24}\))?:\s+(.{6,})$/
      );
      if (colonMatch) {
        speaker = colonMatch[1].trim();
        line = colonMatch[2].replace(/^["“'’]+|["”'’]+$/g, '').trim();
      }
    }

    const leadingStageMatch = line.match(/^\([^)]{10,}\)\s+(.{10,})$/);
    if (leadingStageMatch?.[1]) {
      line = leadingStageMatch[1].replace(/^["“'’]+|["”'’]+$/g, '').trim();
    }

    if (!speaker || isInvalidSpeakerLabel(speaker)) return;

    if (
      /^(?:hi|hello|hey|yeah|yes|no|ok|okay|sure|please|thanks|thank you|goodbye|bye|what|huh|why|how|who|where|when|i don't know|wait|stop|look|listen|come on|oh|ah|well|right|sorry|excuse me)\.?$/i.test(
        line
      )
    ) {
      return;
    }

    if (line.length < 10 || line.length > 180) return;
    const words = line.split(/\s+/).filter(Boolean);
    if (words.length < 3 || words.length >= 25) return;
    if (/^\d+(?:\.\d+)*\s+/.test(line)) return;
    if (
      /^(?:main article|see also|further information|written|directed|produced|starring|tagline|episode|season|chapter|part|quote|source|retrieved|http|www\.|imdb|cast|voiced by|played by|about\s+)/i.test(
        line
      )
    ) {
      return;
    }
    if (/https?:\/\/|\.com\b|\.org\b|wikipedia|wikiquote|wikimedia|imdb/i.test(line)) return;

    let resolvedSpeaker: string | null = null;
    if (params.castIdentities.length > 0) {
      resolvedSpeaker = matchSpeakerToCast(speaker, params.castIdentities);
      if (!resolvedSpeaker) return;
    } else {
      resolvedSpeaker = cleanCharacterName(speaker);
      if (!resolvedSpeaker || isInvalidSpeakerLabel(resolvedSpeaker)) return;
    }

    if (seenKeys.some(prev => areNearDuplicateLines(prev, line))) return;
    seenKeys.push(line);

    const assignedSeason: number | 'series' =
      params.seasonNumber !== undefined && (params.pageIsDedicatedSeason || detectedSeason === params.seasonNumber)
        ? params.seasonNumber
        : 'series';

    const hasBold = Boolean(signals?.hasBoldDialogue);
    let iconicScore = 50;
    if (hasBold) iconicScore += 25;
    if (signals?.isListQuote) iconicScore += 10;
    if (words.length >= 5 && words.length <= 20) iconicScore += 12;
    else if (words.length <= 4 && !hasBold) iconicScore -= 25;
    if (/\([^)]{6,}\)/.test(line)) iconicScore -= 12;

    results.push({
      line,
      character: resolvedSpeaker,
      source: params.source,
      sourceDomain: params.sourceDomain,
      sourceUrl: params.sourceUrl,
      isAi: false,
      season: assignedSeason,
      iconicScore
    });
  };

  const sections = html.split(/(?=<h[2-4]\b)/i);
  let activeSeasonSection: number | null = params.pageIsDedicatedSeason ? (params.seasonNumber ?? null) : null;
  let inSkippedSection = false;

  for (const section of sections) {
    if (results.length >= scanCap) break;

    const headingMatch = section.match(/<h([2-4])[^>]*>([\s\S]*?)<\/h\1>/i);
    if (headingMatch) {
      const level = parseInt(headingMatch[1], 10);
      const headingText = decodeHtmlEntities(headingMatch[2].replace(/<[^>]*>/g, ' '))
        .replace(/\s+/g, ' ')
        .trim();

      if (level === 2) {
        inSkippedSection = SKIP_SECTION_RE.test(headingText);
        if (!params.pageIsDedicatedSeason) {
          const parsedS = parseSeasonNumberFromHeading(headingText);
          if (parsedS !== null) {
            activeSeasonSection = parsedS;
          } else if (/^(?:quotes|dialogue|season|episodes)/i.test(headingText)) {
            if (/^quotes$/i.test(headingText)) activeSeasonSection = null;
          }
        }
      } else if (headingText && !params.pageIsDedicatedSeason) {
        const parsedS = parseSeasonNumberFromHeading(headingText);
        if (parsedS !== null) {
          activeSeasonSection = parsedS;
        }
      }
    }

    if (inSkippedSection) continue;

    const ddMatches = section.match(/<dd[^>]*>([\s\S]*?)<\/dd>/gi) || [];
    for (const dd of ddMatches) {
      if (results.length >= scanCap) break;
      const boldSpeaker = dd.match(
        /<dd[^>]*>\s*(?:<[^>]+>)*\s*<b>([\s\S]*?)<\/b>\s*(?:\([^)]{1,24}\))?\s*:?\s*([\s\S]*?)<\/dd>/i
      );
      if (boldSpeaker) {
        const sp = stripTagsPreserveWords(boldSpeaker[1]).replace(/:\s*$/, '').trim();
        const restHtml = boldSpeaker[2];
        const hasBoldDialogue = /<(?:b|strong)\b/i.test(restHtml);
        const rest = stripTagsPreserveWords(restHtml);
        if (sp && rest) {
          pushQuote(rest, sp, activeSeasonSection, { hasBoldDialogue, isListQuote: false });
          continue;
        }
      }
      const plain = stripTagsPreserveWords(dd);
      pushQuote(plain, undefined, activeSeasonSection, { isListQuote: false });
    }

    const ulBlocks = section.match(/<ul[^>]*>([\s\S]*?)<\/ul>/gi) || [];
    for (const ul of ulBlocks) {
      if (results.length >= scanCap) break;
      const liMatches = ul.match(/<li[^>]*>([\s\S]*?)<\/li>/gi) || [];
      for (const li of liMatches) {
        if (results.length >= scanCap) break;
        if (/class="[^"]*toclevel/i.test(li)) continue;
        const mainChunk = li
          .replace(/<ul[\s\S]*?<\/ul>/gi, '')
          .replace(/<dl[\s\S]*?<\/dl>/gi, '');

        const boldSpeaker = mainChunk.match(
          /<li[^>]*>\s*(?:<[^>]+>)*\s*<b>([\s\S]*?)<\/b>\s*(?:\([^)]{1,24}\))?\s*:\s*([\s\S]*?)<\/li>/i
        );
        if (boldSpeaker) {
          const sp = stripTagsPreserveWords(boldSpeaker[1]).replace(/:\s*$/, '').trim();
          const restHtml = boldSpeaker[2];
          const hasBoldDialogue = /<(?:b|strong)\b/i.test(restHtml);
          const rest = stripTagsPreserveWords(restHtml);
          pushQuote(rest, sp, activeSeasonSection, { hasBoldDialogue, isListQuote: true });
        } else {
          const hasBoldDialogue = /<(?:b|strong)\b/i.test(mainChunk);
          const plain = stripTagsPreserveWords(mainChunk);
          pushQuote(plain, undefined, activeSeasonSection, { hasBoldDialogue, isListQuote: true });
        }
      }
    }
  }

  results.sort((a, b) => (b.iconicScore || 0) - (a.iconicScore || 0));
  return results.slice(0, maxQuotes);
}

// ==========================================
// IMPORT FROM PAGE (IMDB, FANDOM & EDITORIAL ARTICLES — NO WIKIPEDIA/WIKIQUOTE)
// ==========================================

function isPrivateOrLocalHostname(host: string): boolean {
  const h = host.toLowerCase();
  if (
    h === 'localhost' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === '0.0.0.0' ||
    h.startsWith('127.') ||
    h.startsWith('10.') ||
    h.startsWith('192.168.') ||
    h.startsWith('169.254.') ||
    /^172\.(?:1[6-9]|2\d|3[01])\./.test(h) ||
    h.startsWith('[::1]') ||
    h === '::1'
  ) {
    return true;
  }
  return false;
}

export function validateImportPageUrl(rawUrl: string): { valid: boolean; parsed?: URL; domain?: string; error?: string } {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return { valid: false, error: 'URL is required.' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Invalid URL format.' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only https:// URLs are allowed.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrLocalHostname(host)) {
    return { valid: false, error: 'Local or private network URLs are not allowed.' };
  }
  if (isBlockedWikiUrlOrDomain(host) || isBlockedWikiUrlOrDomain(trimmed) || isBlockedQuoteSource(trimmed)) {
    return { valid: false, error: 'Wikipedia, Wikiquote, and fanon/fanfic sources are disabled.' };
  }

  if (host === 'imdb.com' || host.endsWith('.imdb.com')) {
    const titleMatch = parsed.pathname.match(/^\/title\/(tt\d+)/i);
    if (!titleMatch?.[1]) {
      return { valid: false, error: 'Use an IMDb title quotes URL like https://www.imdb.com/title/tt.../quotes/.' };
    }
    parsed = new URL(`https://www.imdb.com/title/${titleMatch[1]}/quotes/`);
  }

  return { valid: true, parsed, domain: parsed.hostname.replace(/^www\./, '').toLowerCase() };
}

function htmlToReadableArticleText(html: string): string {
  const articleMatch = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i) || html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const scope = articleMatch?.[1] || html;
  return decodeHtmlEntities(
    scope
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<(?:nav|header|footer|aside)\b[\s\S]*?<\/(?:nav|header|footer|aside)>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|li|h1|h2|h3|h4|blockquote|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

const SKIP_DIALOGUE_LABELS = new Set([
  'imdb', 'menu', 'sign in', 'quotes', 'trivia', 'goofs', 'edit', 'more from',
  'note', 'notes', 'all', 'related', 'about', 'follow us', 'trending', 'cast',
  'director', 'writers', 'release date', 'runtime', 'genre', 'taglines', 'source'
]);

function parseQuotesFromStructuredText(params: {
  text: string;
  html?: string;
  sourceUrl: string;
  domain: string;
  targetTitle?: string;
  castIdentities: CharacterIdentity[];
  seasonNumber?: number;
  maxQuotes?: number;
}): QuoteOption[] {
  const out: QuoteOption[] = [];
  const seen = new Set<string>();
  const maxQuotes = params.maxQuotes ?? 40;
  const targetLower = (params.targetTitle || '').trim().toLowerCase();

  const pushIfValid = (rawLine: string, rawSpeaker: string, score: number) => {
    const line = rawLine.replace(/^[\s"“”'‘’«»]+|[\s"“”'‘’«»]+$/g, '').replace(/\s+/g, ' ').trim();
    if (!line || line.length < 8 || line.length > 260) return;
    if (/^(?:https?:\/\/|www\.|image:|menu|skip to|advertisement)/i.test(line)) return;
    const key = normalizeQuoteKey(line);
    if (!key || seen.has(key)) return;

    let speaker = cleanCharacterName(rawSpeaker || '');
    if (speaker && params.castIdentities.length > 0) {
      const matched = matchSpeakerToCast(speaker, params.castIdentities);
      if (matched) speaker = matched;
    }

    seen.add(key);
    out.push({
      line,
      character: speaker,
      source: 'imported',
      sourceDomain: params.domain,
      sourceUrl: params.sourceUrl,
      isAi: false,
      season: params.seasonNumber !== undefined ? params.seasonNumber : 'series',
      iconicScore: score
    });
  };

  // 1. Parse quoted article headings / blockquotes (e.g. ScreenRant h2/h3 quote sections)
  if (params.html) {
    const headingRegex = /<(h2|h3|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let hm: RegExpExecArray | null;
    while ((hm = headingRegex.exec(params.html)) !== null && out.length < maxQuotes) {
      const headingPlain = htmlToReadableArticleText(hm[2]).replace(/\s+/g, ' ').trim();
      const quoted = headingPlain.match(/^[“"'](.{8,240})[”"']$/);
      if (!quoted?.[1]) continue;
      const afterStart = hm.index + hm[0].length;
      const followingPlain = htmlToReadableArticleText(params.html.slice(afterStart, afterStart + 900))
        .replace(/\s+/g, ' ')
        .slice(0, 450);
      const followingLower = followingPlain.toLowerCase();
      let speaker = '';
      for (const ci of params.castIdentities) {
        if (ci.displayName && followingLower.includes(ci.displayName.toLowerCase())) {
          speaker = ci.displayName;
          break;
        }
        if (ci.aliases.some(a => a.length >= 4 && followingLower.includes(a.toLowerCase()))) {
          speaker = ci.displayName;
          break;
        }
      }
      pushIfValid(quoted[1], speaker, 440 - out.length * 2);
    }
  }

  // 2. Parse IMDb / script "Speaker: Dialogue" lines when not already satisfied by editorial quote headings
  const isImdb = params.domain === 'imdb.com' || params.domain.endsWith('.imdb.com');
  if (isImdb || out.length < 3) {
    const lines = params.text.split('\n').map(l => l.trim()).filter(Boolean);
    for (const rawL of lines) {
      if (out.length >= maxQuotes) break;
      if (/^\[.*\]$/.test(rawL)) continue;
      if (targetLower && rawL.toLowerCase().startsWith(targetLower)) continue;
      const m = rawL.match(/^([A-Z][A-Za-z0-9 .'\-\/]{1,42})\s*:\s+(.{8,260})$/);
      if (!m?.[1] || !m?.[2]) continue;
      const labelLower = m[1].trim().toLowerCase();
      if (SKIP_DIALOGUE_LABELS.has(labelLower) || /^\d+$/.test(labelLower)) continue;
      if (isInvalidSpeakerLabel(m[1])) continue;
      pushIfValid(m[2], m[1], 450 - out.length * 2);
    }
  }

  return out;
}

// ==========================================
// QUOTES & SYNOPSIS ENGINE
// ==========================================

class QuotesSynopsisEngine {
  private inFlight = new Map<string, Promise<QuotesSynopsisRecord>>();

  private _getTmdbApiKey(): string {
    try {
      const settings = db.getSettings();
      if (settings?.tmdbApiKey) return settings.tmdbApiKey;
    } catch {}
    return process.env.TMDB_API_KEY || DEFAULT_TMDB_API_KEY;
  }

  private _getCustomQuotesKey(imdbId: string | undefined, mediaId: string, seasonNumber?: number): string {
    const seasonKey = seasonNumber !== undefined ? `:s${seasonNumber}` : '';
    return `custom_quotes_v1:${imdbId || mediaId}${seasonKey}`;
  }

  private _loadCustomQuotes(imdbId: string | undefined, mediaId: string, seasonNumber?: number): QuoteOption[] {
    const key = this._getCustomQuotesKey(imdbId, mediaId, seasonNumber);
    const saved = db.getEditorialCode(key);
    const rawCode = saved?.code || saved?.value;
    if (!rawCode) return [];
    try {
      const parsed = JSON.parse(rawCode);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (q: any) =>
            q &&
            !isBlockedWikiUrlOrDomain(q.sourceUrl) &&
            !isBlockedWikiUrlOrDomain(q.sourceDomain) &&
            !isBlockedWikiUrlOrDomain(q.source)
        );
      }
    } catch {}
    return [];
  }

  private _saveCustomQuotes(imdbId: string | undefined, mediaId: string, seasonNumber: number | undefined, quotes: QuoteOption[]): void {
    const key = this._getCustomQuotesKey(imdbId, mediaId, seasonNumber);
    db.saveEditorialCode(key, JSON.stringify(quotes), 'custom-quotes');
  }

  private _mergeAndOrderQuotes(params: {
    generated: QuoteOption[];
    custom: QuoteOption[];
    seasonNumber?: number;
  }): { quotes: QuoteOption[]; defaultQuoteIndex: number } {
    const dedupedGenerated: QuoteOption[] = [];
    for (const q of params.generated) {
      if (!q?.line || !q.line.trim()) continue;
      if (isBlockedWikiUrlOrDomain(q.sourceUrl) || isBlockedWikiUrlOrDomain(q.sourceDomain) || isBlockedWikiUrlOrDomain(q.source)) continue;
      if (params.seasonNumber !== undefined && q.season !== params.seasonNumber) continue;
      if (dedupedGenerated.some(existing => areNearDuplicateLines(existing.line, q.line))) continue;
      dedupedGenerated.push(q);
    }

    const dedupedCustom: QuoteOption[] = [];
    for (const c of params.custom) {
      if (!c?.line || !c.line.trim()) continue;
      if (isBlockedWikiUrlOrDomain(c.sourceUrl) || isBlockedWikiUrlOrDomain(c.sourceDomain) || isBlockedWikiUrlOrDomain(c.source)) continue;
      if (dedupedCustom.some(existing => areNearDuplicateLines(existing.line, c.line))) continue;
      if (dedupedGenerated.some(existing => areNearDuplicateLines(existing.line, c.line))) continue;
      dedupedCustom.push(c);
    }

    const getGroupPriority = (q: QuoteOption): number => {
      if (q.source !== 'imported' && q.source !== 'user') return 0;
      return 1;
    };

    dedupedGenerated.sort((a, b) => {
      const pA = getGroupPriority(a);
      const pB = getGroupPriority(b);
      if (pA !== pB) return pA - pB;
      return (b.iconicScore || 0) - (a.iconicScore || 0);
    });

    const generatedBudget = Math.max(0, MAX_GENERATED_QUOTES - dedupedCustom.length);
    const cappedGenerated = dedupedGenerated.slice(0, generatedBudget);
    const combined = [...cappedGenerated, ...dedupedCustom].slice(0, MAX_GENERATED_QUOTES);

    combined.sort((a, b) => {
      const pA = getGroupPriority(a);
      const pB = getGroupPriority(b);
      if (pA !== pB) return pA - pB;
      return (b.iconicScore || 0) - (a.iconicScore || 0);
    });

    return {
      quotes: combined,
      defaultQuoteIndex: combined.length > 0 ? 0 : -1
    };
  }

  public async getOrGenerateRecord(params: {
    imdbId?: string;
    mediaId: string;
    title: string;
    mediaType: 'movie' | 'tv';
    seasonNumber?: number;
    seasonName?: string;
    airDate?: string;
    overview?: string;
    genres?: string[];
    forceRefresh?: boolean;
  }): Promise<QuotesSynopsisRecord> {
    const seasonKey = params.seasonNumber !== undefined ? `:s${params.seasonNumber}` : '';
    const strippedMediaId = String(params.mediaId || '').replace(/^tmdb-(movie|tv)-/i, '');
    const hasTypedOrImdbId = /^(?:tmdb-(?:movie|tv)-|tt)/i.test(String(params.mediaId || '').trim());
    const candidateKeys = Array.from(
      new Set([
        params.imdbId ? `${CACHE_VERSION_PREFIX}${params.imdbId}${seasonKey}` : '',
        hasTypedOrImdbId ? `${CACHE_VERSION_PREFIX}${params.mediaId}${seasonKey}` : '',
        strippedMediaId ? `${CACHE_VERSION_PREFIX}tmdb-${params.mediaType}-${strippedMediaId}${seasonKey}` : '',
        params.mediaId ? `${CACHE_VERSION_PREFIX}${params.mediaId}${seasonKey}` : ''
      ].filter(Boolean))
    );
    const lookupKey = candidateKeys[0];

    const isOnePiece =
      params.imdbId === 'tt0388629' ||
      strippedMediaId === '37854' ||
      (params.title || '').toLowerCase().trim() === 'one piece';

    const curatedSynopsisEntry =
      (params.imdbId ? CURATED_SYNOPSES[params.imdbId] : undefined) ||
      (params.mediaId ? CURATED_SYNOPSES[params.mediaId] : undefined) ||
      (strippedMediaId ? CURATED_SYNOPSES[strippedMediaId] : undefined);

    const authoritativeSeasonSynopsis =
      params.seasonNumber !== undefined
        ? (isOnePiece && ONE_PIECE_XPERIENCE_SEASON_SYNOPSES[params.seasonNumber]) ||
          curatedSynopsisEntry?.seasons?.[params.seasonNumber]?.synopsis ||
          (params.overview && params.overview.trim().length > 10 ? params.overview.trim() : undefined)
        : curatedSynopsisEntry?.synopsis || undefined;

    const customQuotes = this._loadCustomQuotes(params.imdbId, params.mediaId, params.seasonNumber);

    if (!params.forceRefresh) {
      let existing: any = null;
      const reqTitleNorm = normalizeLookupTitle(params.title || '');
      for (const ck of candidateKeys) {
        const hit = db.getPermanentQuotesAndSynopsis(ck);
        if (hit) {
          const hitTitleNorm = normalizeLookupTitle(hit.titleName || '');
          if (reqTitleNorm && reqTitleNorm !== 'untitled' && hitTitleNorm && hitTitleNorm !== 'untitled' && reqTitleNorm !== hitTitleNorm) {
            continue;
          }
          existing = hit;
          break;
        }
      }
      if (existing) {
        const generatedTime = new Date(existing.generatedAt || 0).getTime();
        const cachedAge = Date.now() - generatedTime;
        const cleanExistingQuotes = Array.isArray(existing.quotes)
          ? existing.quotes.filter(
              (q: QuoteOption) =>
                q &&
                !q.isAi &&
                q.source !== 'ai' &&
                !isBlockedWikiUrlOrDomain(q.sourceUrl) &&
                !isBlockedWikiUrlOrDomain(q.sourceDomain) &&
                !isBlockedWikiUrlOrDomain(q.source)
            )
          : [];
        const existingGenerated = cleanExistingQuotes.filter(
          (q: QuoteOption) => q.source !== 'user' && q.source !== 'imported' && q.source !== 'fallback'
        );
        const hasVerifiedQuotes = existingGenerated.length > 0;

        // Auto-recheck if a previously unreleased season has now aired
        const todayIso = new Date().toISOString().slice(0, 10);
        const seasonNewlyAired =
          Boolean(params.airDate) &&
          params.airDate! <= todayIso &&
          !hasVerifiedQuotes &&
          new Date(params.airDate!).getTime() > generatedTime - 7 * 24 * 3600 * 1000;

        const ttl = hasVerifiedQuotes ? CACHE_TTL_MS : EMPTY_RETRY_TTL_MS;
        const isExpired = cachedAge > ttl || seasonNewlyAired;

        if (!isExpired && existing.status === 'ready') {
          if (authoritativeSeasonSynopsis && existing.synopsis !== authoritativeSeasonSynopsis) {
            existing.synopsis = authoritativeSeasonSynopsis;
          }
          const merged = this._mergeAndOrderQuotes({
            generated: existingGenerated,
            custom: customQuotes,
            seasonNumber: params.seasonNumber
          });
          existing.quotes = merged.quotes;
          existing.defaultQuoteIndex = merged.defaultQuoteIndex;
          return existing;
        }
      }
    }

    for (const ck of candidateKeys) {
      if (this.inFlight.has(ck)) {
        return this.inFlight.get(ck)!;
      }
    }

    const promise = this._buildRecord(params, lookupKey, authoritativeSeasonSynopsis, customQuotes);
    for (const ck of candidateKeys) {
      this.inFlight.set(ck, promise);
    }
    try {
      const res = await promise;
      for (const ck of candidateKeys) this.inFlight.delete(ck);
      return res;
    } catch {
      for (const ck of candidateKeys) this.inFlight.delete(ck);
      const merged = this._mergeAndOrderQuotes({
        generated: [],
        custom: customQuotes,
        seasonNumber: params.seasonNumber
      });
      const pendingRecord: QuotesSynopsisRecord = {
        key: lookupKey,
        imdbId: params.imdbId || params.mediaId,
        seasonNumber: params.seasonNumber,
        titleName: params.title,
        synopsis: authoritativeSeasonSynopsis || params.overview || '',
        synopsisSource: 'fallback',
        quotes: merged.quotes,
        defaultQuoteIndex: merged.defaultQuoteIndex,
        status: 'pending',
        generatedAt: new Date().toISOString(),
        nextRetryAt: Date.now() + 3600000,
        sources: { synopsisSource: 'Pending', quoteSource: 'None' },
        verifiedCount: merged.quotes.length,
        aiCount: 0
      };
      return pendingRecord;
    }
  }

  public async addUserQuote(params: {
    imdbId?: string;
    mediaId: string;
    title: string;
    mediaType: 'movie' | 'tv';
    seasonNumber?: number;
    line: string;
    character: string;
  }): Promise<QuotesSynopsisRecord> {
    const cleanLine = (params.line || '').replace(/^["“'’]+|["”'’]+$/g, '').replace(/\s+/g, ' ').trim();
    const cleanChar = cleanCharacterName(params.character || '').trim();
    if (!cleanLine || cleanLine.length < 2) {
      throw new Error('Quote text is required.');
    }
    if (!cleanChar || cleanChar.length < 2) {
      throw new Error('Character name is required.');
    }

    const custom = this._loadCustomQuotes(params.imdbId, params.mediaId, params.seasonNumber);
    const newQuote: QuoteOption = {
      line: cleanLine,
      character: cleanChar,
      source: 'user',
      isAi: false,
      season: params.seasonNumber !== undefined ? params.seasonNumber : 'series',
      iconicScore: 500
    };

    const filtered = custom.filter(q => !areNearDuplicateLines(q.line, cleanLine));
    filtered.unshift(newQuote);
    this._saveCustomQuotes(params.imdbId, params.mediaId, params.seasonNumber, filtered);

    return this.getOrGenerateRecord({
      imdbId: params.imdbId,
      mediaId: params.mediaId,
      title: params.title,
      mediaType: params.mediaType,
      seasonNumber: params.seasonNumber
    });
  }

  public async previewImportQuotesFromUrl(params: {
    url: string;
    imdbId?: string;
    mediaId?: string;
    title?: string;
    mediaType?: 'movie' | 'tv';
    seasonNumber?: number;
  }): Promise<{ quotes: QuoteOption[]; sourceUrl: string; domain: string }> {
    const validation = validateImportPageUrl(params.url);
    if (!validation.valid || !validation.parsed || !validation.domain) {
      throw new Error(validation.error || 'Unsupported URL.');
    }

    const parsedUrl = validation.parsed;
    const domain = validation.domain;
    const isFandom = domain === 'fandom.com' || domain.endsWith('.fandom.com');
    const isImdb = domain === 'imdb.com' || domain.endsWith('.imdb.com');
    let castIdentities: CharacterIdentity[] = [];
    let castCharNames: string[] = [];

    if (params.mediaId || params.imdbId || params.title) {
      try {
        const castInfo = await this._resolveCastAndCharacters({
          imdbId: params.imdbId,
          mediaId: params.mediaId || 'unknown',
          title: params.title || '',
          mediaType: params.mediaType || 'tv',
          seasonNumber: params.seasonNumber
        });
        castIdentities = castInfo.castIdentities;
        castCharNames = castInfo.characterList.slice(0, 15);
      } catch {}
    }

    let html = '';
    let plainText = '';
    let pageTitle = '';

    // 1. Fandom MediaWiki API fast path
    const wikiPathMatch = isFandom ? parsedUrl.pathname.match(/^\/wiki\/(.+)$/i) : null;
    if (wikiPathMatch?.[1]) {
      const pageTitleSlug = decodeURIComponent(wikiPathMatch[1]);
      const apiBase = `${parsedUrl.origin}/api.php`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const apiRes = await fetch(
          `${apiBase}?action=parse&page=${encodeURIComponent(pageTitleSlug)}&redirects=1&prop=text&format=json`,
          { headers: IMPORT_HEADERS, signal: controller.signal }
        );
        clearTimeout(timer);
        if (apiRes.ok) {
          const data = (await apiRes.json()) as any;
          html = data?.parse?.text?.['*'] || '';
          pageTitle = data?.parse?.title || '';
        }
      } catch {
        clearTimeout(timer);
      }
    }

    // 2. Direct HTTPS fetch for article/Fandom pages (skip WAF-protected IMDb if non-200)
    if (!html) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(parsedUrl.toString(), {
          headers: {
            'User-Agent': IMPORT_HEADERS['User-Agent'],
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9'
          },
          signal: controller.signal
        });
        clearTimeout(timer);
        if (res.status === 200) {
          const body = await res.text();
          if (body && body.length > 300) {
            html = body;
            const titleM = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
            if (titleM?.[1]) pageTitle = decodeHtmlEntities(titleM[1]).trim();
          }
        }
      } catch {
        clearTimeout(timer);
      }
    }

    if (!html && !plainText) {
      throw new Error(
        isImdb
          ? 'Could not load that IMDb quotes page directly right now. Try a Fandom or article URL.'
          : 'Failed to load readable content from that page.'
      );
    }

    let parsedQuotes: QuoteOption[] = [];

    if (isFandom && html) {
      parsedQuotes = parseQuotesFromFandomHtml({
        html,
        sourceUrl: parsedUrl.toString(),
        source: 'imported',
        sourceDomain: domain,
        castIdentities,
        seasonNumber: params.seasonNumber,
        pageIsDedicatedSeason: true,
        maxQuotes: 40
      });

      if (parsedQuotes.length === 0 && castIdentities.length > 0) {
        parsedQuotes = parseQuotesFromFandomHtml({
          html,
          sourceUrl: parsedUrl.toString(),
          source: 'imported',
          sourceDomain: domain,
          castIdentities: [],
          seasonNumber: params.seasonNumber,
          pageIsDedicatedSeason: true,
          maxQuotes: 40
        });
      }
    }

    const articleText = plainText || (html ? htmlToReadableArticleText(html) : '');

    if (parsedQuotes.length < 5 && articleText) {
      const structured = parseQuotesFromStructuredText({
        text: articleText,
        html,
        sourceUrl: parsedUrl.toString(),
        domain,
        targetTitle: params.title,
        castIdentities,
        seasonNumber: params.seasonNumber,
        maxQuotes: 40
      });

      const merged = [...parsedQuotes];
      const seen = new Set(merged.map(q => normalizeQuoteKey(q.line)));
      for (const sq of structured) {
        const key = normalizeQuoteKey(sq.line);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        merged.push(sq);
      }

      if (merged.length < 3) {
        const aiExtracted = await extractVerifiedQuotesFromPageText({
          url: parsedUrl.toString(),
          domain,
          pageTitle,
          text: articleText,
          targetTitle: params.title,
          mediaType: params.mediaType,
          seasonNumber: params.seasonNumber,
          characters: castCharNames
        });

        for (const fq of aiExtracted) {
          const key = normalizeQuoteKey(fq.line);
          if (!key || seen.has(key)) continue;
          seen.add(key);
          let charName = cleanCharacterName(fq.character || '');
          if (charName && castIdentities.length > 0) {
            const matched = matchSpeakerToCast(charName, castIdentities);
            if (matched) charName = matched;
          }
          merged.push({
            line: fq.line,
            character: charName,
            source: 'imported',
            sourceDomain: domain,
            sourceUrl: parsedUrl.toString(),
            isAi: false,
            season: params.seasonNumber !== undefined ? params.seasonNumber : 'series',
            episodeNumber: fq.episodeNumber ?? undefined,
            iconicScore: 445 - merged.length * 2
          });
        }
      }

      parsedQuotes = merged.slice(0, 40);
    }

    return {
      quotes: parsedQuotes,
      sourceUrl: parsedUrl.toString(),
      domain
    };
  }

  public async saveImportedQuotes(params: {
    imdbId?: string;
    mediaId: string;
    title: string;
    mediaType: 'movie' | 'tv';
    seasonNumber?: number;
    sourceUrl: string;
    quotes: Array<{ line: string; character: string }>;
  }): Promise<QuotesSynopsisRecord> {
    const validation = validateImportPageUrl(params.sourceUrl);
    if (!validation.valid || !validation.domain) {
      throw new Error(validation.error || 'Invalid import source URL.');
    }
    if (!Array.isArray(params.quotes) || params.quotes.length === 0) {
      throw new Error('Select at least one quote to import.');
    }

    const custom = this._loadCustomQuotes(params.imdbId, params.mediaId, params.seasonNumber);
    const additions: QuoteOption[] = [];

    for (const q of params.quotes.slice(0, 30)) {
      const line = (q.line || '').replace(/^["“'’]+|["”'’]+$/g, '').replace(/\s+/g, ' ').trim();
      const character = cleanCharacterName(q.character || '').trim();
      if (!line) continue;
      if (custom.some(existing => areNearDuplicateLines(existing.line, line))) continue;
      if (additions.some(existing => areNearDuplicateLines(existing.line, line))) continue;

      additions.push({
        line,
        character,
        source: 'imported',
        sourceDomain: validation.domain,
        sourceUrl: validation.parsed!.toString(),
        isAi: false,
        season: params.seasonNumber !== undefined ? params.seasonNumber : 'series',
        iconicScore: 450
      });
    }

    this._saveCustomQuotes(params.imdbId, params.mediaId, params.seasonNumber, [...additions, ...custom]);

    return this.getOrGenerateRecord({
      imdbId: params.imdbId,
      mediaId: params.mediaId,
      title: params.title,
      mediaType: params.mediaType,
      seasonNumber: params.seasonNumber
    });
  }

  private async _fetchTmdbSeasonCredits(tmdbId: number, seasonNumber: number): Promise<CharacterIdentity[]> {
    const apiKey = this._getTmdbApiKey();
    if (!apiKey || !tmdbId) return [];

    const identities: CharacterIdentity[] = [];
    const seenDisplay = new Set<string>();

    const addFromList = (list: any[]) => {
      for (const m of list) {
        const actor = (m?.name || '').trim();
        const rawChar =
          typeof m?.character === 'string'
            ? m.character
            : Array.isArray(m?.roles) && m.roles[0]?.character
              ? String(m.roles[0].character)
              : '';
        const id = parseCharacterIdentity(rawChar, actor);
        if (id.displayName && !seenDisplay.has(id.displayName.toLowerCase())) {
          seenDisplay.add(id.displayName.toLowerCase());
          identities.push(id);
        }
      }
    };

    const endpoints = [
      `https://api.themoviedb.org/3/tv/${tmdbId}/season/${seasonNumber}/aggregate_credits?api_key=${encodeURIComponent(apiKey)}`,
      `https://api.themoviedb.org/3/tv/${tmdbId}/season/${seasonNumber}/credits?api_key=${encodeURIComponent(apiKey)}`
    ];

    for (const url of endpoints) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      try {
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timer);
        if (!res.ok) continue;
        const data = (await res.json()) as any;
        if (Array.isArray(data?.cast) && data.cast.length > 0) {
          addFromList(data.cast.slice(0, 60));
          break;
        }
      } catch {
        clearTimeout(timer);
      }
    }

    return identities;
  }

  private async _resolveCastAndCharacters(params: {
    imdbId?: string;
    mediaId: string;
    title: string;
    mediaType: 'movie' | 'tv';
    seasonNumber?: number;
  }): Promise<{
    tmdbId?: number;
    details?: any;
    castIdentities: CharacterIdentity[];
    actorToCharMap: Map<string, string>;
    characterList: string[];
  }> {
    const castIdentities: CharacterIdentity[] = [];
    const seenDisplay = new Set<string>();
    const actorToCharMap = new Map<string, string>();
    const characterList: string[] = [];

    const registerIdentity = (id: CharacterIdentity) => {
      if (!id.displayName) return;
      if (id.actorName) {
        actorToCharMap.set(id.actorName.toLowerCase(), id.displayName);
      }
      const key = id.displayName.toLowerCase();
      if (!seenDisplay.has(key)) {
        seenDisplay.add(key);
        castIdentities.push(id);
        characterList.push(id.displayName);
      }
    };

    let tmdbId: number | undefined;
    const rawIdStr = String(params.mediaId || '').trim();
    const tmdbMatch = rawIdStr.match(/^(?:tmdb-(?:movie|tv)-|tmdb:)?(\d+)$/i);
    const rawNum = tmdbMatch ? parseInt(tmdbMatch[1], 10) : NaN;
    if (!isNaN(rawNum) && rawNum > 0) {
      tmdbId = rawNum;
    } else if (params.imdbId || rawIdStr.startsWith('tt')) {
      try {
        const lookupImdb = params.imdbId || rawIdStr;
        const found = await tmdb.findByImdbId(lookupImdb);
        if (found?.tmdbId) tmdbId = found.tmdbId;
      } catch {}
    }

    let details: any;
    if (tmdbId) {
      try {
        details = await tmdb.getDetails(params.mediaType, tmdbId, { skipQuotes: true });
      } catch {}
    }

    if (!details && params.title) {
      try {
        const searchRes = await tmdb.searchMulti(params.title);
        const match = searchRes.results.find(r => r.mediaType === params.mediaType) || searchRes.results[0];
        if (match?.tmdbId) {
          tmdbId = match.tmdbId;
          details = await tmdb.getDetails(match.mediaType, match.tmdbId, { skipQuotes: true });
        }
      } catch {}
    }

    // Prioritize season-specific TMDB credits for TV seasons, or series aggregate_credits at TV show-level
    if (params.mediaType === 'tv' && tmdbId) {
      if (params.seasonNumber !== undefined) {
        const seasonIdentities = await this._fetchTmdbSeasonCredits(tmdbId, params.seasonNumber);
        for (const id of seasonIdentities) {
          registerIdentity(id);
        }
      } else {
        const apiKey = this._getTmdbApiKey();
        if (apiKey) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 4500);
          try {
            const aggRes = await fetch(
              `https://api.themoviedb.org/3/tv/${tmdbId}/aggregate_credits?api_key=${encodeURIComponent(apiKey)}`,
              { signal: controller.signal }
            );
            clearTimeout(timer);
            if (aggRes.ok) {
              const aggData = (await aggRes.json()) as any;
              for (const m of (aggData?.cast || []).slice(0, 60)) {
                const actor = (m?.name || '').trim();
                const rawChar =
                  typeof m?.character === 'string'
                    ? m.character
                    : Array.isArray(m?.roles) && m.roles[0]?.character
                      ? String(m.roles[0].character)
                      : '';
                if (rawChar) {
                  registerIdentity(parseCharacterIdentity(rawChar, actor));
                }
              }
            }
          } catch {
            clearTimeout(timer);
          }
        }
      }
    }

    // Add full cast from TMDB details (retains recurring series leads + movie cast)
    if (details?.cast && Array.isArray(details.cast)) {
      for (const member of details.cast) {
        const actor = (member.name || '').trim();
        const rawChar = (member.character || '').trim();
        if (rawChar) {
          registerIdentity(parseCharacterIdentity(rawChar, actor));
        }
      }
    }

    return { tmdbId, details, castIdentities, actorToCharMap, characterList };
  }

  private async _resolveBasicMediaMeta(params: {
    imdbId?: string;
    mediaId: string;
    title: string;
    mediaType: 'movie' | 'tv';
    seasonNumber?: number;
  }): Promise<{ tmdbId?: number; details?: any; seasonInfo?: any }> {
    let tmdbId: number | undefined;
    const rawIdStr = String(params.mediaId || '').trim();
    const tmdbMatch = rawIdStr.match(/^(?:tmdb-(?:movie|tv)-|tmdb:)?(\d+)$/i);
    const rawNum = tmdbMatch ? parseInt(tmdbMatch[1], 10) : NaN;
    if (!isNaN(rawNum) && rawNum > 0) {
      tmdbId = rawNum;
    } else if (params.imdbId || rawIdStr.startsWith('tt')) {
      try {
        const lookupImdb = params.imdbId || rawIdStr;
        const found = await tmdb.findByImdbId(lookupImdb);
        if (found?.tmdbId) tmdbId = found.tmdbId;
      } catch {}
    }

    if (!tmdbId && params.title) {
      try {
        const searchRes = await tmdb.searchMulti(params.title);
        const match = searchRes.results.find(r => r.mediaType === params.mediaType) || searchRes.results[0];
        if (match?.tmdbId) tmdbId = match.tmdbId;
      } catch {}
    }

    if (!tmdbId) return {};

    const isTvSeason = params.mediaType === 'tv' && params.seasonNumber !== undefined;
    const [details, seasonInfo] = await Promise.all([
      tmdb.getDetails(params.mediaType, tmdbId, { skipQuotes: true }).catch(() => undefined),
      isTvSeason
        ? tmdb.getTvSeason(tmdbId, params.seasonNumber!, { skipQuotes: true }).catch(() => undefined)
        : Promise.resolve(undefined)
    ]);

    return { tmdbId, details, seasonInfo };
  }

  private async _buildRecord(
    params: {
      imdbId?: string;
      mediaId: string;
      title: string;
      mediaType: 'movie' | 'tv';
      seasonNumber?: number;
      seasonName?: string;
      airDate?: string;
      overview?: string;
      genres?: string[];
    },
    lookupKey: string,
    authoritativeSeasonSynopsis: string | undefined,
    customQuotes: QuoteOption[]
  ): Promise<QuotesSynopsisRecord> {
    let synopsis = authoritativeSeasonSynopsis || params.overview || '';
    let synopsisSource = authoritativeSeasonSynopsis ? 'curated_synopsis' : params.overview ? 'tmdb' : '';

    const { details, seasonInfo: sInfo } = await this._resolveBasicMediaMeta(params);

    let resolvedTitle =
      params.title && params.title.trim() && params.title.trim() !== 'Untitled' ? params.title.trim() : '';
    let resolvedYear: number | undefined;
    let releaseDateStr: string | undefined;
    let resolvedSeasonName = params.seasonName;
    let seasonAirDate = params.airDate;
    let resolvedImdbId = params.imdbId;

    if (details) {
      if (!resolvedTitle && details.title) resolvedTitle = details.title;
      if (!resolvedImdbId && details.imdbId) resolvedImdbId = details.imdbId;
      releaseDateStr = params.mediaType === 'movie' ? details.releaseDate : details.firstAirDate;
      if (details.year) resolvedYear = Number(details.year);
      else if (releaseDateStr && /^\d{4}/.test(releaseDateStr)) {
        resolvedYear = parseInt(releaseDateStr.substring(0, 4), 10);
      }
      if ((!synopsis || synopsis.trim().length < 15) && params.seasonNumber === undefined && details.overview && details.overview.trim().length > 10) {
        synopsis = details.overview.trim();
        synopsisSource = 'tmdb';
      }
    }
    if (!resolvedTitle) resolvedTitle = params.title || 'Untitled';

    if (sInfo) {
      if (!resolvedSeasonName && sInfo.name) resolvedSeasonName = sInfo.name;
      if (!seasonAirDate && sInfo.airDate) seasonAirDate = sInfo.airDate;
      if ((!synopsis || synopsis.trim().length < 15) && sInfo.overview && sInfo.overview.trim().length > 10) {
        synopsis = sInfo.overview.trim();
        synopsisSource = 'tmdb_season';
      }
    }

    // Dynamic unreleased / upcoming detection from TMDB dates
    const todayIso = new Date().toISOString().slice(0, 10);
    const currentYear = new Date().getFullYear();
    const effectiveReleaseDate = params.seasonNumber !== undefined ? seasonAirDate || releaseDateStr : releaseDateStr;
    const isUnreleased =
      (effectiveReleaseDate ? effectiveReleaseDate > todayIso : false) ||
      (!effectiveReleaseDate && resolvedYear !== undefined && resolvedYear > currentYear);

    const needsAiSynopsis = !synopsis || synopsis.trim().length < 15;
    const generatedQuotes: QuoteOption[] = [];
    let hadError = false;
    let usedProviderLabel = 'Web Search';

    if (!isUnreleased) {
      const characters = Array.isArray(details?.cast)
        ? details.cast
            .slice(0, 15)
            .map((c: any) => cleanCharacterName(c?.character || ''))
            .filter(Boolean)
        : [];
      const found = await findQuotesWithStatus({
        imdbId: resolvedImdbId,
        title: resolvedTitle,
        year: resolvedYear,
        mediaType: params.mediaType,
        seasonNumber: params.seasonNumber,
        seasonName: resolvedSeasonName,
        includeSynopsis: needsAiSynopsis,
        characters
      });
      hadError = found.hadError;

      if (needsAiSynopsis && found.synopsis) {
        synopsis = found.synopsis;
        synopsisSource = 'web_search';
      }

      found.quotes.forEach((fq, idx) => {
        if (isBlockedWikiUrlOrDomain(fq.sourceUrl) || isBlockedWikiUrlOrDomain(fq.sourceDomain)) return;
        generatedQuotes.push({
          line: fq.line,
          character: fq.character,
          title: resolvedTitle,
          mediaType: params.mediaType,
          source: fq.sourceDomain || fq.source || 'web-search',
          sourceDomain: fq.sourceDomain,
          sourceUrl: fq.sourceUrl,
          isAi: false,
          season: params.seasonNumber !== undefined ? params.seasonNumber : 'series',
          episodeNumber: fq.episodeNumber ?? undefined,
          verificationMethod: 'Web Search',
          verifiedAt: new Date().toISOString(),
          iconicScore: 100 - idx * 5
        });
      });
    }

    // Fallback synopsis from Cinemeta / TVmaze ONLY if still missing
    if (resolvedImdbId && resolvedImdbId.startsWith('tt') && (!synopsis || synopsis.trim().length < 15)) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        if (params.seasonNumber === undefined) {
          const cinRes = await fetch(`https://v3-cinemeta.strem.io/meta/${params.mediaType}/${resolvedImdbId}.json`, {
            signal: controller.signal
          });
          if (cinRes.ok) {
            const cinData = (await cinRes.json()) as any;
            if (cinData?.meta?.description) {
              synopsis = cinData.meta.description;
              synopsisSource = 'cinemeta';
            }
          }
        } else {
          const tvmazeRes = await fetch(`https://api.tvmaze.com/lookup/shows?imdb=${resolvedImdbId}`, {
            signal: controller.signal
          });
          if (tvmazeRes.ok) {
            const showData = (await tvmazeRes.json()) as any;
            if (showData?.id) {
              const seasRes = await fetch(`https://api.tvmaze.com/shows/${showData.id}/seasons`, {
                signal: controller.signal
              });
              if (seasRes.ok) {
                const seasData = (await seasRes.json()) as any[];
                const matchedSeason = seasData.find(s => s.number === params.seasonNumber);
                if (matchedSeason?.summary) {
                  synopsis = matchedSeason.summary.replace(/<[^>]*>/g, '').trim();
                  synopsisSource = 'tvmaze';
                }
              }
            }
          }
        }
      } catch {} finally {
        clearTimeout(timer);
      }
    }

    const { quotes, defaultQuoteIndex } = this._mergeAndOrderQuotes({
      generated: generatedQuotes,
      custom: customQuotes,
      seasonNumber: params.seasonNumber
    });

    const verifiedCount = quotes.length;
    const primaryQuote = defaultQuoteIndex >= 0 ? quotes[defaultQuoteIndex] : quotes[0];
    const quoteSourceLabel =
      primaryQuote?.verificationMethod
        ? primaryQuote.verificationMethod
        : verifiedCount > 0
          ? usedProviderLabel
          : 'None';

    const resolvedSynopsisLabel =
      synopsisSource === 'web_search'
        ? 'Web Search'
        : synopsisSource === 'curated_synopsis'
          ? 'Curated Synopsis'
          : synopsisSource === 'cinemeta'
            ? 'Cinemeta Description'
            : synopsisSource === 'tvmaze'
              ? 'TVmaze Season Summary'
              : synopsisSource === 'tmdb_season'
                ? 'TMDB Season Overview'
                : 'TMDB Overview';

    const seasonSuffix = params.seasonNumber !== undefined ? `:s${params.seasonNumber}` : '';
    const canonicalLookupKey = `${CACHE_VERSION_PREFIX}${resolvedImdbId || params.mediaId}${seasonSuffix}`;

    const record: QuotesSynopsisRecord = {
      key: canonicalLookupKey,
      imdbId: resolvedImdbId || params.mediaId,
      seasonNumber: params.seasonNumber,
      titleName: resolvedTitle,
      synopsis: synopsis || params.overview || '',
      synopsisSource: synopsisSource || 'tmdb',
      quotes,
      defaultQuoteIndex,
      status: hadError ? 'pending' : 'ready',
      generatedAt: new Date().toISOString(),
      nextRetryAt:
        hadError
          ? Date.now() + 3600000
          : generatedQuotes.length === 0 && !isUnreleased
            ? Date.now() + EMPTY_RETRY_TTL_MS
            : undefined,
      sources: {
        synopsisSource: resolvedSynopsisLabel,
        quoteSource: quoteSourceLabel
      },
      verifiedCount,
      aiCount: 0
    };

    // On network or API error, cache NOTHING
    if (!hadError) {
      db.savePermanentQuotesAndSynopsis(canonicalLookupKey, record);
      if (lookupKey !== canonicalLookupKey) {
        db.savePermanentQuotesAndSynopsis(lookupKey, record);
      }

      // Sync fast-lookup editorial cache so TMDB details & season metadata render immediately without redundant calls
      const fastPayload = primaryQuote?.line
        ? JSON.stringify({
            line: primaryQuote.line,
            type: 'quote',
            character: primaryQuote.character,
            title: primaryQuote.title || resolvedTitle,
            mediaType: primaryQuote.mediaType || params.mediaType,
            episodeNumber: primaryQuote.episodeNumber,
            episodeTitle: primaryQuote.episodeTitle,
            verificationMethod: primaryQuote.verificationMethod,
            source: primaryQuote.sourceDomain || primaryQuote.source
          })
        : JSON.stringify({ line: null, type: 'none' });

      const targetFastIds = Array.from(new Set([params.mediaId, details?.id].filter(Boolean) as string[]));
      for (const fid of targetFastIds) {
        db.saveEditorialCode(`realquote-v32:${fid}${seasonSuffix}`, fastPayload, primaryQuote ? 'verified-real-quote' : 'none');
      }
    }

    return record;
  }
}

export const quotesSynopsisEngine = new QuotesSynopsisEngine();

export async function getTopQuote(title: string, year?: number): Promise<QuoteOption | null> {
  if (!title || !title.trim()) return null;
  try {
    const searchRes = await tmdb.searchMulti(title);
    const match =
      (year
        ? searchRes.results.find(r => r.year && Math.abs(Number(r.year) - year) <= 1)
        : undefined) || searchRes.results[0];

    const mediaId = match?.tmdbId ? `tmdb-${match.mediaType}-${match.tmdbId}` : `title-${normalizeLookupTitle(title)}`;
    const mediaType: 'movie' | 'tv' = match?.mediaType === 'tv' ? 'tv' : 'movie';

    const record = await quotesSynopsisEngine.getOrGenerateRecord({
      mediaId,
      title: match?.title || title,
      mediaType
    });

    if (record.defaultQuoteIndex >= 0 && record.quotes[record.defaultQuoteIndex]) {
      const top = record.quotes[record.defaultQuoteIndex];
      return top;
    }
    return null;
  } catch {
    return null;
  }
}
