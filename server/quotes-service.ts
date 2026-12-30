import dotenv from 'dotenv';
import { db } from './db.js';
import { quotesSynopsisEngine } from './quotes-synopsis-engine.js';
import { isBlockedWikiUrlOrDomain } from './quotes-finder.js';

dotenv.config();

const CACHE_TTL_MS = 30 * 24 * 3600 * 1000;
const EMPTY_CACHE_TTL_MS = 6 * 3600 * 1000;

export interface QuoteResult {
  line: string | null;
  type: 'quote' | 'none';
  character?: string;
  title?: string;
  mediaType?: 'movie' | 'tv';
  episodeNumber?: number;
  episodeTitle?: string;
  verificationMethod?: string;
  source?: string;
}

function isBlockedResult(parsed: any): boolean {
  if (!parsed || typeof parsed !== 'object') return false;
  return (
    isBlockedWikiUrlOrDomain(parsed.pageUrl) ||
    isBlockedWikiUrlOrDomain(parsed.source) ||
    isBlockedWikiUrlOrDomain(parsed.line)
  );
}

function isCacheEntryValid(persisted: { code?: string; value?: string; generatedAt?: string; updatedAt?: string } | null, parsed: any): boolean {
  const ts = persisted?.generatedAt || persisted?.updatedAt;
  if (!ts || !parsed) return false;
  const age = Date.now() - new Date(ts).getTime();
  if (!Number.isFinite(age) || age < 0) return false;
  const ttl = parsed.type === 'quote' ? CACHE_TTL_MS : EMPTY_CACHE_TTL_MS;
  return age < ttl;
}

class RealQuotesService {
  getFastCachedOrCuratedQuote(params: {
    mediaId: string;
    title: string;
    seasonNumber?: number;
  }): QuoteResult | null {
    const cacheKey = `realquote-v32:${params.mediaId}${params.seasonNumber !== undefined ? `:s${params.seasonNumber}` : ''}`;
    const persisted = db.getEditorialCode(cacheKey);
    const rawCode = persisted?.code || persisted?.value;
    if (rawCode) {
      try {
        const parsed = JSON.parse(rawCode);
        if (
          parsed &&
          !isBlockedResult(parsed) &&
          (parsed.type === 'quote' || parsed.type === 'none') &&
          isCacheEntryValid(persisted, parsed)
        ) {
          return {
            line: parsed.line ?? null,
            type: parsed.type,
            character: parsed.character,
            title: parsed.title,
            mediaType: parsed.mediaType,
            episodeNumber: parsed.episodeNumber,
            episodeTitle: parsed.episodeTitle,
            verificationMethod: parsed.verificationMethod,
            source: parsed.source
          };
        }
      } catch {}
    }
    return null;
  }

  async getQuote(params: {
    mediaId: string;
    imdbId?: string;
    title: string;
    mediaType: 'movie' | 'tv';
    year?: number;
    seasonNumber?: number;
    seasonName?: string;
    airDate?: string;
    overview?: string;
    genres?: string[];
    tagline?: string;
    excludeLine?: string;
    forceRefresh?: boolean;
  }): Promise<QuoteResult> {
    const cacheKey = `realquote-v32:${params.mediaId}${params.seasonNumber !== undefined ? `:s${params.seasonNumber}` : ''}`;

    if (!params.forceRefresh) {
      const persisted = db.getEditorialCode(cacheKey);
      const rawCode = persisted?.code || persisted?.value;
      if (rawCode) {
        try {
          const parsed = JSON.parse(rawCode);
          if (
            parsed &&
            !isBlockedResult(parsed) &&
            parsed.type &&
            isCacheEntryValid(persisted, parsed) &&
            (!params.excludeLine || parsed.line !== params.excludeLine)
          ) {
            return {
              line: parsed.line ?? null,
              type: parsed.type,
              character: parsed.character,
              title: parsed.title,
              mediaType: parsed.mediaType,
              episodeNumber: parsed.episodeNumber,
              episodeTitle: parsed.episodeTitle,
              verificationMethod: parsed.verificationMethod,
              source: parsed.source
            };
          }
        } catch {}
      }
    }

    let hadEngineError = false;
    try {
      const record = await quotesSynopsisEngine.getOrGenerateRecord({
        imdbId: params.imdbId,
        mediaId: params.mediaId,
        title: params.title,
        mediaType: params.mediaType,
        seasonNumber: params.seasonNumber,
        seasonName: params.seasonName,
        airDate: params.airDate,
        overview: params.overview,
        genres: params.genres,
        forceRefresh: params.forceRefresh
      });

      if (record.status === 'pending') {
        hadEngineError = true;
      }

      const verifiedQuotes = record.quotes.filter(
        q =>
          Boolean(q.line) &&
          !isBlockedWikiUrlOrDomain(q.sourceUrl) &&
          !isBlockedWikiUrlOrDomain(q.sourceDomain) &&
          !isBlockedWikiUrlOrDomain(q.source)
      );
      const picked =
        (params.excludeLine
          ? verifiedQuotes.find(q => q.line !== params.excludeLine)
          : undefined) ||
        (record.defaultQuoteIndex >= 0 && record.quotes[record.defaultQuoteIndex]
          ? record.quotes[record.defaultQuoteIndex]
          : verifiedQuotes[0]);

      if (picked && picked.line) {
        const res: QuoteResult = {
          line: picked.line,
          type: 'quote',
          character: picked.character,
          title: picked.title || params.title,
          mediaType: picked.mediaType || params.mediaType,
          episodeNumber: picked.episodeNumber,
          episodeTitle: picked.episodeTitle,
          verificationMethod: picked.verificationMethod,
          source: picked.sourceDomain || picked.source
        };
        if (!hadEngineError) {
          db.saveEditorialCode(cacheKey, JSON.stringify(res), 'verified-real-quote');
        }
        return res;
      }
    } catch (err) {
      console.warn('[RealQuotesService] quote engine warning:', err);
      hadEngineError = true;
    }

    const emptyRes: QuoteResult = {
      line: null,
      type: 'none',
      character: undefined
    };
    // On network or API error, cache NOTHING; cache empty result for 6 hours only when search succeeded
    if (!hadEngineError) {
      db.saveEditorialCode(cacheKey, JSON.stringify(emptyRes), 'none');
    }
    return emptyRes;
  }
}

export const realQuotesService = new RealQuotesService();

export async function getEventSpotlightQuote(params: {
  eventId: string;
  title: string;
  status: 'upcoming' | 'released' | 'live';
  releaseDate?: string | null;
  tagline?: string;
  mediaId: string;
  tmdbId?: number;
  mediaType?: 'movie' | 'tv';
  year?: number;
}): Promise<{ text: string; character?: string; source: 'curated' | 'tagline' } | null> {
  const cacheKey = `event-quote-24h-v32:${params.eventId}`;
  const persisted = db.getEditorialCode(cacheKey);
  const rawCode = persisted?.code || persisted?.value;
  if (rawCode) {
    try {
      const parsed = JSON.parse(rawCode);
      const ttl = parsed?.quote ? 24 * 60 * 60 * 1000 : EMPTY_CACHE_TTL_MS;
      if (parsed && typeof parsed.timestamp === 'number' && Date.now() - parsed.timestamp < ttl) {
        return parsed.quote;
      }
    } catch {}
  }

  let quoteResult: { text: string; character?: string; source: 'curated' | 'tagline' } | null = null;
  let hadError = false;
  const isReleased =
    params.status === 'released' ||
    params.status === 'live' ||
    (params.releaseDate ? params.releaseDate <= new Date().toISOString().slice(0, 10) : false);

  if (isReleased) {
    try {
      const qRes = await realQuotesService.getQuote({
        mediaId: params.mediaId,
        title: params.title,
        mediaType: params.mediaType || 'movie',
        year: params.year
      });
      if (qRes && qRes.type === 'quote' && qRes.line) {
        quoteResult = {
          text: qRes.line,
          character: qRes.character,
          source: 'curated'
        };
      }
    } catch {
      hadError = true;
    }
  } else if (params.tagline && params.tagline.trim().length > 0) {
    quoteResult = {
      text: params.tagline,
      character: undefined,
      source: 'tagline'
    };
  }

  if (!hadError) {
    db.saveEditorialCode(
      cacheKey,
      JSON.stringify({ timestamp: Date.now(), quote: quoteResult }),
      'event-quote-24h'
    );
  }

  return quoteResult;
}
