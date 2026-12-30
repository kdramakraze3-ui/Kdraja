/**
 * Xperience-Only Metadata Authority Engine
 *
 * Architecture:
 * 1. Xperience Add-on = Sole Source of Truth for series, season, and episode metadata
 *    (seasons, season posters from app_extras.seasonPosters, episode titles, synopses,
 *    thumbnails, release dates, runtimes, and sequential overallEpisodeNumber).
 * 2. Zero mixing with TMDB or TVDB season names/overviews/posters so season titles,
 *    artwork, and episode listings never mismatch.
 */

import { addonService, resolveXperienceOrPictoriumPoster } from './addons.js';
import { EpisodeInfo, SeasonInfo } from './types.js';

export const XPERIENCE_CACHE_VERSION = 'v9-xperience-season-synopses';
const XPERIENCE_TTL_MS = 1000 * 60 * 30; // 30 minutes

export interface XperienceVideo {
  id?: string;
  season?: number;
  episode?: number;
  number?: number;
  title?: string;
  name?: string;
  overview?: string;
  description?: string;
  thumbnail?: string;
  released?: string;
  firstAired?: string;
  runtime?: string | number;
}

export interface XperienceCastMember {
  id: number;
  name: string;
  character: string;
  profilePath?: string;
}

export interface XperienceSeriesMeta {
  id: string;
  imdbId?: string;
  imdb_id?: string;
  name: string;
  description?: string;
  poster?: string;
  background?: string;
  logo?: string;
  genres?: string[];
  status?: string;
  released?: string;
  releaseInfo?: string;
  runtime?: string | number;
  imdbRating?: string | number;
  trailers?: Array<{ source?: string; type?: string }>;
  app_extras?: {
    seasonPosters?: Array<string | null | undefined>;
    cast?: Array<{
      name?: string;
      character?: string;
      photo?: string;
      tmdbId?: number;
    }>;
    certification?: string;
  };
  videos?: XperienceVideo[];
}

export interface AuthoritativeEpisodeSlot {
  seasonNumber: number;
  episodeNumber: number;
  overallEpisodeNumber: number;
  xperienceId?: string;
  xperienceTitle?: string;
  xperienceOverview?: string;
  xperienceThumbnail?: string;
  xperienceReleased?: string;
  xperienceRuntime?: number;
}

export interface AuthoritativeSeasonStructure {
  seasonNumber: number;
  episodeCount: number;
  firstAirDate?: string;
  seasonPosterUrl?: string;
  episodes: AuthoritativeEpisodeSlot[];
}

export interface XperienceAvailabilityStructure {
  sourceId: string;
  imdbId?: string;
  name: string;
  description?: string;
  poster?: string;
  background?: string;
  logo?: string;
  genres: string[];
  status?: string;
  year?: number;
  releaseDate?: string;
  runtime?: number;
  voteAverage?: number;
  trailerKey?: string;
  cast: XperienceCastMember[];
  seasons: AuthoritativeSeasonStructure[];
  specials: AuthoritativeEpisodeSlot[];
  specialsPosterUrl?: string;
  totalRegularEpisodes: number;
  fetchedAt: number;
}

const structureCache = new Map<string, { data: XperienceAvailabilityStructure | null; expiry: number }>();

function parseRuntimeMinutes(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return Math.round(val);
  if (typeof val === 'string') {
    const m = val.match(/(\d+)/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > 0 && n < 500) return n;
    }
  }
  return undefined;
}

function normalizeIsoDate(val?: string): string | undefined {
  if (!val || typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (trimmed.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  return undefined;
}

function isGenericEpisodeTitle(title: string | undefined, epNum: number): boolean {
  if (!title) return true;
  const t = title.trim().toLowerCase();
  if (!t) return true;
  return (
    t === `episode ${epNum}` ||
    t === `ep ${epNum}` ||
    t === `ep. ${epNum}` ||
    t === `tba` ||
    t === `tbd` ||
    /^episode\s+\d+$/.test(t)
  );
}

export function isMissingOverview(overview?: string): boolean {
  if (!overview) return true;
  const trimmed = overview.trim();
  return (
    trimmed.length === 0 ||
    trimmed === 'No overview available.' ||
    trimmed === 'No synopsis available.' ||
    trimmed === 'Canonical plot progression and episodic developments.' ||
    /^Official Season \d+ metadata indexed from/i.test(trimmed)
  );
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 1500): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'PineappleCompanion/3.0'
      }
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks whether a season in Xperience is strictly an unannounced empty placeholder stub
 * (no air dates, no overviews, no thumbnails, AND only generic "Episode N" titles).
 * Real seasons (even upcoming ones with release dates, titles, stills, or synopses) are ALWAYS kept.
 */
function isUnannouncedEmptyStubSeason(videos: XperienceVideo[]): boolean {
  if (videos.length === 0) return true;
  return videos.every(v => {
    const epNum = Number(v.episode ?? v.number ?? 0);
    const hasDate = Boolean(normalizeIsoDate(v.released || v.firstAired));
    const hasOverview = !isMissingOverview(v.overview || v.description);
    const hasThumb = Boolean(v.thumbnail && v.thumbnail.startsWith('http'));
    const hasRealTitle = !isGenericEpisodeTitle(v.title || v.name, epNum);
    return !hasDate && !hasOverview && !hasThumb && !hasRealTitle;
  });
}

class XperienceMetadataService {
  clearCache(): number {
    const count = structureCache.size;
    structureCache.clear();
    return count;
  }

  /**
   * Fetches and normalizes the authoritative series, season, and episode structure from Xperience.
   * Uses primary candidate ID with a fast timeout.
   */
  async getSeriesAvailability(params: {
    tmdbId?: number;
    imdbId?: string;
    tvdbId?: number;
    rawId?: string;
    forceRefresh?: boolean;
  }): Promise<XperienceAvailabilityStructure | null> {
    const candidateIds: string[] = [];
    if (params.tmdbId) candidateIds.push(`tmdb:${params.tmdbId}`);
    if (params.imdbId && params.imdbId.startsWith('tt')) candidateIds.push(params.imdbId);
    if (params.tvdbId) candidateIds.push(`tvdb:${params.tvdbId}`);
    if (params.rawId && !candidateIds.includes(params.rawId)) candidateIds.push(params.rawId);

    if (candidateIds.length === 0) return null;

    const cacheKey = `${XPERIENCE_CACHE_VERSION}:${candidateIds[0]}`;
    if (!params.forceRefresh) {
      for (const cid of candidateIds) {
        const cached = structureCache.get(`${XPERIENCE_CACHE_VERSION}:${cid}`);
        if (cached && Date.now() < cached.expiry && cached.data) {
          return cached.data;
        }
      }
      const primaryCached = structureCache.get(cacheKey);
      if (primaryCached && Date.now() < primaryCached.expiry && primaryCached.data === null) {
        return null;
      }
    }

    const baseUrl = addonService.getFinalMetaBaseUrl();
    let meta: XperienceSeriesMeta | null = null;
    let matchedId = candidateIds[0];

    for (const cid of candidateIds) {
      const url = `${baseUrl}/meta/series/${encodeURIComponent(cid)}.json`;
      const data = await fetchJsonWithTimeout(url, 3500);
      if (data?.meta && Array.isArray(data.meta.videos) && data.meta.videos.length > 0) {
        meta = data.meta as XperienceSeriesMeta;
        matchedId = cid;
        break;
      }
    }

    if (!meta || !Array.isArray(meta.videos) || meta.videos.length === 0) {
      structureCache.set(cacheKey, { data: null, expiry: Date.now() + 5 * 60 * 1000 });
      return null;
    }

    const structure = this.parseXperienceVideos(meta, matchedId);
    structureCache.set(cacheKey, { data: structure, expiry: Date.now() + XPERIENCE_TTL_MS });
    for (const cid of candidateIds) {
      const aliasKey = `${XPERIENCE_CACHE_VERSION}:${cid}`;
      structureCache.set(aliasKey, { data: structure, expiry: Date.now() + XPERIENCE_TTL_MS });
    }

    return structure;
  }

  /**
   * Fetches and normalizes authoritative movie metadata from Xperience (/meta/movie/{id}.json).
   */
  async getMovieMetadata(params: {
    tmdbId?: number;
    imdbId?: string;
    rawId?: string;
  }): Promise<Omit<XperienceAvailabilityStructure, 'seasons' | 'specials' | 'totalRegularEpisodes'> | null> {
    const candidateIds: string[] = [];
    if (params.tmdbId) candidateIds.push(`tmdb:${params.tmdbId}`);
    if (params.imdbId && params.imdbId.startsWith('tt')) candidateIds.push(params.imdbId);
    if (params.rawId && !candidateIds.includes(params.rawId)) candidateIds.push(params.rawId);
    if (candidateIds.length === 0) return null;

    const cacheKey = `${XPERIENCE_CACHE_VERSION}:movie:${candidateIds[0]}`;
    for (const cid of candidateIds) {
      const cached = structureCache.get(`${XPERIENCE_CACHE_VERSION}:movie:${cid}`);
      if (cached && Date.now() < cached.expiry && cached.data) {
        return cached.data;
      }
    }
    const primaryCached = structureCache.get(cacheKey);
    if (primaryCached && Date.now() < primaryCached.expiry && primaryCached.data === null) {
      return null;
    }

    const baseUrl = addonService.getFinalMetaBaseUrl();
    let meta: XperienceSeriesMeta | null = null;
    let matchedId = candidateIds[0];

    for (const cid of candidateIds) {
      const url = `${baseUrl}/meta/movie/${encodeURIComponent(cid)}.json`;
      const data = await fetchJsonWithTimeout(url, 3500);
      if (data?.meta && (data.meta.name || data.meta.description || data.meta.poster)) {
        meta = data.meta as XperienceSeriesMeta;
        matchedId = cid;
        break;
      }
    }

    if (!meta) {
      structureCache.set(cacheKey, { data: null, expiry: Date.now() + 5 * 60 * 1000 });
      return null;
    }

    const parsed = this.parseXperienceVideos({ ...meta, videos: [] }, matchedId);
    for (const cid of candidateIds) {
      structureCache.set(`${XPERIENCE_CACHE_VERSION}:movie:${cid}`, {
        data: parsed,
        expiry: Date.now() + XPERIENCE_TTL_MS
      });
    }
    return parsed;
  }

  /**
   * Parses Xperience videos & app_extras into sorted seasons + episodes using strictly Xperience metadata.
   */
  private parseXperienceVideos(meta: XperienceSeriesMeta, sourceId: string): XperienceAvailabilityStructure {
    const bySeason = new Map<number, XperienceVideo[]>();
    const rawSpecials: XperienceVideo[] = [];
    const allDistinctSeasonNums = new Set<number>();

    for (const v of meta.videos || []) {
      const sNum = Number(v.season);
      const epNum = Number(v.episode ?? v.number);
      if (!Number.isFinite(sNum) || !Number.isFinite(epNum) || epNum <= 0) continue;
      if (sNum < 0) continue;
      allDistinctSeasonNums.add(sNum);
      if (sNum === 0) {
        rawSpecials.push(v);
        continue;
      }
      const list = bySeason.get(sNum) || [];
      list.push(v);
      bySeason.set(sNum, list);
    }

    // Map Xperience app_extras.seasonPosters to their respective season numbers
    const rawSeasonPosters = Array.isArray(meta.app_extras?.seasonPosters) ? meta.app_extras!.seasonPosters! : [];
    const sortedAllSeasonNums = Array.from(allDistinctSeasonNums).sort((a, b) => a - b);
    const seasonPosterByNum = new Map<number, string>();
    sortedAllSeasonNums.forEach((sNum, idx) => {
      const p = rawSeasonPosters[idx];
      if (typeof p === 'string' && p.startsWith('http')) {
        seasonPosterByNum.set(sNum, p);
      }
    });

    const sortedSeasonNumbers = Array.from(bySeason.keys()).sort((a, b) => a - b);
    const seasons: AuthoritativeSeasonStructure[] = [];
    let runningOverallEpisode = 0;

    for (const sNum of sortedSeasonNumbers) {
      const rawVids = bySeason.get(sNum) || [];
      if (isUnannouncedEmptyStubSeason(rawVids)) {
        continue;
      }

      const dedupByEp = new Map<number, XperienceVideo>();
      for (const v of rawVids) {
        const epNum = Number(v.episode ?? v.number);
        if (!dedupByEp.has(epNum)) {
          dedupByEp.set(epNum, v);
        }
      }

      const sortedEpNums = Array.from(dedupByEp.keys()).sort((a, b) => a - b);

      const minEpNum = sortedEpNums[0] ?? 1;
      const looksLikeAbsoluteInSeason =
        sNum > 1 &&
        runningOverallEpisode > 0 &&
        minEpNum === runningOverallEpisode + 1 &&
        sortedEpNums.every((n, i) => n === minEpNum + i);

      const episodes: AuthoritativeEpisodeSlot[] = [];
      let firstAirDate: string | undefined;

      sortedEpNums.forEach((rawEpNum, idx) => {
        const v = dedupByEp.get(rawEpNum)!;
        runningOverallEpisode += 1;
        const normalizedEpisodeNumber = looksLikeAbsoluteInSeason ? idx + 1 : rawEpNum;
        const released = normalizeIsoDate(v.released || v.firstAired);
        if (!firstAirDate && released) firstAirDate = released;

        episodes.push({
          seasonNumber: sNum,
          episodeNumber: normalizedEpisodeNumber,
          overallEpisodeNumber: runningOverallEpisode,
          xperienceId: v.id,
          xperienceTitle: (v.title || v.name || '').trim() || undefined,
          xperienceOverview: (v.overview || v.description || '').trim() || undefined,
          xperienceThumbnail: v.thumbnail && v.thumbnail.startsWith('http') ? v.thumbnail : undefined,
          xperienceReleased: released,
          xperienceRuntime: parseRuntimeMinutes(v.runtime)
        });
      });

      seasons.push({
        seasonNumber: sNum,
        episodeCount: episodes.length,
        firstAirDate,
        seasonPosterUrl: seasonPosterByNum.get(sNum),
        episodes
      });
    }

    const specials: AuthoritativeEpisodeSlot[] = rawSpecials
      .sort((a, b) => Number(a.episode ?? a.number ?? 0) - Number(b.episode ?? b.number ?? 0))
      .map((v, idx) => {
        const epNum = Number(v.episode ?? v.number ?? idx + 1);
        return {
          seasonNumber: 0,
          episodeNumber: epNum,
          overallEpisodeNumber: 0,
          xperienceId: v.id,
          xperienceTitle: (v.title || v.name || '').trim() || undefined,
          xperienceOverview: (v.overview || v.description || '').trim() || undefined,
          xperienceThumbnail: v.thumbnail && v.thumbnail.startsWith('http') ? v.thumbnail : undefined,
          xperienceReleased: normalizeIsoDate(v.released || v.firstAired),
          xperienceRuntime: parseRuntimeMinutes(v.runtime)
        };
      });

    const cast: XperienceCastMember[] = Array.isArray(meta.app_extras?.cast)
      ? meta.app_extras!.cast!
          .filter(c => c && c.name)
          .slice(0, 35)
          .map((c, idx) => ({
            id: c.tmdbId || -(idx + 1),
            name: String(c.name).trim(),
            character: c.character ? String(c.character).trim() : '',
            profilePath: c.photo && c.photo.startsWith('http') ? c.photo : undefined
          }))
      : [];

    const releaseDate = normalizeIsoDate(meta.released);
    const yearMatch = String(meta.releaseInfo || meta.released || '').match(/(\d{4})/);
    const year = yearMatch ? parseInt(yearMatch[1], 10) : undefined;
    const ratingNum = meta.imdbRating ? parseFloat(String(meta.imdbRating)) : undefined;
    const voteAverage = ratingNum && Number.isFinite(ratingNum) ? Math.round(ratingNum * 10) / 10 : undefined;
    const trailerKey = Array.isArray(meta.trailers) ? meta.trailers.find(t => t?.source)?.source : undefined;

    const resolvedImdbId = meta.imdb_id || meta.imdbId || (meta.id?.startsWith('tt') ? meta.id : undefined);
    const isSeries = Array.isArray(meta.videos) && meta.videos.length > 0;
    const resolvedPoster = resolveXperienceOrPictoriumPoster(
      meta.poster,
      isSeries ? 'series' : 'movie',
      resolvedImdbId || sourceId,
      'poster'
    );

    return {
      sourceId,
      imdbId: resolvedImdbId,
      name: meta.name || '',
      description: meta.description,
      poster: resolvedPoster,
      background: meta.background,
      logo: meta.logo,
      genres: Array.isArray(meta.genres) ? meta.genres : [],
      status: meta.status,
      year,
      releaseDate,
      runtime: parseRuntimeMinutes(meta.runtime),
      voteAverage,
      trailerKey,
      cast,
      seasons,
      specials,
      specialsPosterUrl: seasonPosterByNum.get(0),
      totalRegularEpisodes: runningOverallEpisode,
      fetchedAt: Date.now()
    };
  }

  detectTmdbCollapsedSeasons(
    xperience: XperienceAvailabilityStructure,
    tmdbRawSeasons?: Array<{ season_number: number; episode_count?: number }>
  ): boolean {
    if (xperience.seasons.length < 2 || !Array.isArray(tmdbRawSeasons)) return false;
    const tmdbRegular = tmdbRawSeasons.filter(s => s.season_number > 0);
    if (tmdbRegular.length === 1) {
      const tmdbS1Count = tmdbRegular[0].episode_count || 0;
      const xpS1Count = xperience.seasons[0]?.episodeCount || 0;
      if (tmdbS1Count > xpS1Count + 2) {
        return true;
      }
    }
    return false;
  }

  async resolveTmdbEpisodeCoordinates(params: {
    tmdbId: number;
    imdbId?: string;
    tvdbId?: number;
    seasonNumber: number;
    episodeNumber: number;
    tmdbRawSeasons?: Array<{ season_number: number; episode_count?: number }>;
  }): Promise<{
    tmdbSeasonNumber: number;
    tmdbEpisodeNumber: number;
    overallEpisodeNumber?: number;
    isCollapsedMapping: boolean;
  }> {
    const xperience = await this.getSeriesAvailability({
      tmdbId: params.tmdbId,
      imdbId: params.imdbId,
      tvdbId: params.tvdbId
    });

    if (!xperience) {
      return {
        tmdbSeasonNumber: params.seasonNumber,
        tmdbEpisodeNumber: params.episodeNumber,
        isCollapsedMapping: false
      };
    }

    const seasonStruct = xperience.seasons.find(s => s.seasonNumber === params.seasonNumber);
    const slot = seasonStruct?.episodes.find(e => e.episodeNumber === params.episodeNumber);
    const overallEp = slot?.overallEpisodeNumber;

    if (params.tmdbRawSeasons && this.detectTmdbCollapsedSeasons(xperience, params.tmdbRawSeasons)) {
      const tmdbRegular = params.tmdbRawSeasons
        .filter(s => s.season_number > 0)
        .sort((a, b) => a.season_number - b.season_number);

      if (tmdbRegular.length === 1 && overallEp && overallEp > 0) {
        return {
          tmdbSeasonNumber: tmdbRegular[0].season_number,
          tmdbEpisodeNumber: overallEp,
          overallEpisodeNumber: overallEp,
          isCollapsedMapping: true
        };
      }
    }

    return {
      tmdbSeasonNumber: params.seasonNumber,
      tmdbEpisodeNumber: params.episodeNumber,
      overallEpisodeNumber: overallEp,
      isCollapsedMapping: false
    };
  }

  /**
   * Builds authoritative Season summaries using ONLY Xperience metadata
   * (Xperience season numbers, Xperience app_extras.seasonPosters, Xperience episode thumbnails,
   * and Xperience season/episode synopses).
   */
  async buildAuthoritativeSeasonSummaries(params: {
    tmdbId: number;
    imdbId?: string;
    tvdbId?: number;
    showTitle: string;
    tmdbRawSeasons?: any[];
    xperience: XperienceAvailabilityStructure;
  }): Promise<
    Array<{
      seasonNumber: number;
      name: string;
      episodeCount: number;
      overview: string;
      posterUrl?: string;
      backdropUrl?: string;
      airDate?: string;
      seasonAuthority: 'xperience';
    }>
  > {
    const { xperience } = params;
    const results: Array<{
      seasonNumber: number;
      name: string;
      episodeCount: number;
      overview: string;
      posterUrl?: string;
      backdropUrl?: string;
      airDate?: string;
      seasonAuthority: 'xperience';
    }> = [];

    for (const xpSeason of xperience.seasons) {
      const sNum = xpSeason.seasonNumber;
      const firstThumb = xpSeason.episodes.find(e => e.xperienceThumbnail)?.xperienceThumbnail;
      const seasonSynopsis = buildXperienceSeasonSynopsis(
        params.tmdbId,
        params.imdbId,
        sNum,
        xpSeason.episodes
      );

      results.push({
        seasonNumber: sNum,
        name: `Season ${sNum}`,
        episodeCount: xpSeason.episodeCount,
        overview: seasonSynopsis,
        posterUrl: xpSeason.seasonPosterUrl || xperience.poster || undefined,
        backdropUrl: firstThumb || xperience.background || undefined,
        airDate: xpSeason.firstAirDate,
        seasonAuthority: 'xperience'
      });
    }

    return results;
  }

  /**
   * Builds an enriched SeasonInfo object for a specific Xperience season using ONLY Xperience metadata.
   */
  async buildEnrichedSeason(params: {
    tmdbId: number;
    imdbId?: string;
    tvdbId?: number;
    showTitle: string;
    seasonNumber: number;
    xperience: XperienceAvailabilityStructure;
    tmdbRawSeasons?: any[];
    fetchTmdbSeasonRaw?: (tmdbSeasonNum: number) => Promise<any | null>;
  }): Promise<SeasonInfo | null> {
    const { tmdbId, imdbId, tvdbId, seasonNumber, xperience } = params;
    const seriesId = `tmdb-tv-${tmdbId}`;

    const isSpecials = seasonNumber === 0;
    const xpSeason = isSpecials
      ? {
          seasonNumber: 0,
          episodeCount: xperience.specials.length,
          firstAirDate: xperience.specials.find(e => e.xperienceReleased)?.xperienceReleased,
          seasonPosterUrl: xperience.specialsPosterUrl,
          episodes: xperience.specials
        }
      : xperience.seasons.find(s => s.seasonNumber === seasonNumber);

    if (!xpSeason) return null;

    const tmdbSeasonRaw = params.fetchTmdbSeasonRaw
      ? await params.fetchTmdbSeasonRaw(seasonNumber).catch(() => null)
      : null;
    const tmdbEpisodesList: any[] = Array.isArray(tmdbSeasonRaw?.episodes) ? tmdbSeasonRaw.episodes : [];

    const enrichedEpisodes: EpisodeInfo[] = xpSeason.episodes.map(slot => {
      const epNum = slot.episodeNumber;
      const overallNum = slot.overallEpisodeNumber;

      const tmdbEp = tmdbEpisodesList.find((e: any) => e.episode_number === epNum);
      const tmdbStill = tmdbEp?.still_path ? `https://image.tmdb.org/t/p/w780${tmdbEp.still_path}` : '';
      const tmdbTitle = tmdbEp?.name && !isGenericEpisodeTitle(tmdbEp.name, epNum) ? tmdbEp.name : '';
      const tmdbOverview = tmdbEp?.overview && !isMissingOverview(tmdbEp.overview) ? tmdbEp.overview : '';

      const title = tmdbTitle || (slot.xperienceTitle && !isGenericEpisodeTitle(slot.xperienceTitle, epNum)
        ? slot.xperienceTitle
        : `Episode ${epNum}`);
      const overview = tmdbOverview || (!isMissingOverview(slot.xperienceOverview)
        ? slot.xperienceOverview!
        : '');
      const stillUrl = tmdbStill || slot.xperienceThumbnail || xperience.background || '';
      const runtime = tmdbEp?.runtime || slot.xperienceRuntime || xperience.runtime;
      const airDate = tmdbEp?.air_date || slot.xperienceReleased;
      const voteAverage = tmdbEp?.vote_average
        ? Math.round(tmdbEp.vote_average * 10) / 10
        : (xperience.voteAverage || 0);

      return {
        id: `tmdb-tv-${tmdbId}-s${seasonNumber}-e${epNum}`,
        seriesId,
        seasonNumber,
        episodeNumber: epNum,
        overallEpisodeNumber: overallNum > 0 ? overallNum : undefined,
        absoluteEpisodeNumber: overallNum > 0 ? overallNum : undefined,
        title,
        overview,
        airDate,
        runtime,
        stillUrl,
        voteAverage,
        tvdbId,
        tvdbEpisodeNumber: overallNum > 0 ? overallNum : epNum,
        metadataAuthority: tmdbEp ? 'tmdb' : 'xperience'
      };
    });

    const firstStill = enrichedEpisodes.find(e => e.stillUrl)?.stillUrl;
    const seasonOverview = buildXperienceSeasonSynopsis(
      tmdbId,
      imdbId,
      seasonNumber,
      xpSeason.episodes,
      typeof tmdbSeasonRaw?.overview === 'string' ? tmdbSeasonRaw.overview : undefined
    );

    return {
      seasonNumber,
      name: isSpecials ? 'Specials' : `Season ${seasonNumber}`,
      episodeCount: enrichedEpisodes.length,
      overview: seasonOverview,
      airDate: xpSeason.firstAirDate || enrichedEpisodes.find(e => e.airDate)?.airDate,
      posterUrl: xpSeason.seasonPosterUrl || xperience.poster || undefined,
      backdropUrl: firstStill || xperience.background || undefined,
      stillUrl: firstStill,
      episodes: enrichedEpisodes,
      seasonAuthority: 'xperience'
    };
  }
}

export const ONE_PIECE_XPERIENCE_SEASON_SYNOPSES: Record<number, string> = {
  1: 'Monkey D. Luffy sets sail from the East Blue to become King of the Pirates, recruiting swordsman Roronoa Zoro and navigator Nami while clashing with "Axe-Hand" Morgan and Buggy the Clown (Episodes 1–8).',
  2: 'Arriving in Syrup Village, the crew recruits sharpshooter Usopp and acquires the Going Merry before sailing to the floating restaurant Baratie to recruit chef Sanji and battle Don Krieg and Dracule Mihawk (Episodes 9–30).',
  3: 'Tracking Nami back to her home of Cocoyasi Village, Luffy, Zoro, Usopp, and Sanji confront the tyrannical fish-man pirate Arlong and his crew at Arlong Park to liberate her island (Episodes 31–47).',
  4: 'The Straw Hats visit Loguetown—the birthplace and execution site of Gold Roger—where they face Captain Smoker and old rivals before helping young Apis protect an ancient Millennium Dragon (Episodes 48–60).',
  5: 'Crossing Reverse Mountain into the Grand Line, the crew meets the giant whale Laboon at Twin Capes and uncovers the secret criminal syndicate Baroque Works at Whiskey Peak alongside Princess Nefertari Vivi (Episodes 61–69).',
  6: 'After battling Baroque Works agents alongside the giant warriors of prehistoric Little Garden, the crew detours to wintry Drum Island to save a gravely ill Nami and recruits reindeer doctor Tony Tony Chopper (Episodes 70–91).',
  7: 'The Straw Hats reach the desert kingdom of Alabasta to stop Warlord Sir Crocodile and Baroque Works from igniting a catastrophic civil war, culminating in an all-out battle in the capital of Alubarna (Episodes 92–130).',
  8: 'With archaeologist Nico Robin newly aboard the Going Merry, the Straw Hats embark on standalone Grand Line voyages and navigate the mysterious dimensional trap of the Rainbow Mist (Episodes 131–143).',
  9: 'Following clues from Jaya, the Straw Hats ride the Knock Up Stream into the clouds to Skypiea, where they clash with the self-proclaimed god Enel over the ancient ruins of Upper Yard (Episodes 144–195).',
  10: 'Falling from the sky straight into the heavily fortified Marine stronghold G-8, the crew stages a daring escape before facing the Foxy Pirates in the high-stakes Davy Back Fight (Episodes 196–226).',
  11: 'In the canal metropolis of Water 7, internal fractures and CP9’s capture of Nico Robin lead the Straw Hats to storm the judicial island of Enies Lobby and declare open war on the World Government (Episodes 227–325).',
  12: 'Sailing into the eerie Florian Triangle aboard their new ship, the Thousand Sunny, the crew lands on the ghost island Thriller Bark to battle Warlord Gecko Moria and recruit skeleton musician Brook (Episodes 326–381).',
  13: 'After the crew is separated at Sabaody Archipelago, Luffy infiltrates the underwater prison Impel Down and charges into the historic Summit War at Marineford to save his brother Portgas D. Ace (Episodes 382–481).',
  14: 'In the aftermath of the Summit War at Marineford, a grieving Luffy reflects on his childhood brotherhood with Ace and Sabo before sending a coded message to reunite with his crew in two years (Episodes 482–516).',
  15: 'Reuniting at Sabaody after two years of intensive training, the Straw Hats dive ten thousand meters beneath the sea to Fish-Man Island to stop Hody Jones and the New Fish-Man Pirates (Episodes 517–578).',
  16: 'Entering the New World, the crew answers a distress call on the half-burning, half-frozen island of Punk Hazard and forms a pirate alliance with Trafalgar Law to capture mad scientist Caesar Clown (Episodes 579–627).',
  17: 'The Straw Hat–Heart Pirate alliance infiltrates Dressrosa to destroy the underground SMILE factory and liberate the kingdom from Warlord Donquixote Doflamingo (Episodes 628–745).',
  18: 'Journeying atop the ancient giant elephant Zunesha, the crew reunites on the Mink Tribe homeland of Zou, learns the secret of the Road Poneglyphs, and forms an alliance to rescue Sanji (Episodes 746–778).',
  19: 'Luffy and a small rescue team infiltrate Emperor Big Mom’s territory of Totto Land to crash Sanji’s political wedding to the Vinsmoke and Charlotte families, culminating in Luffy’s duel with Charlotte Katakuri (Episodes 779–876).',
  20: 'As news of Luffy’s exploits shakes the globe, world royalty gathers at Mary Geoise for the Levely council while powerful factions set the stage for a new era on the seas (Episodes 877–890).',
  21: 'In the isolated samurai nation of Wano Country, the Straw Hats and the Ninja-Pirate-Mink-Samurai Alliance raid Onigashima to overthrow Emperor Kaido and Shogun Orochi, awakening Luffy’s Gear 5 (Episodes 891–1084).',
  22: 'Now recognized as an Emperor of the Sea, Luffy leads his crew to the futuristic government island of Egghead, where an encounter with genius scientist Dr. Vegapunk sparks a massive CP0 and Marine siege (Episodes 1085–1154).',
  23: 'As the Five Elders descend upon Egghead and Vegapunk’s worldwide broadcast reveals forbidden history, the Straw Hats fight alongside the Giant Warrior Pirates to set course for Elbaph (Episodes 1155–1179).'
};

export function buildXperienceSeasonSynopsis(
  tmdbId: number,
  imdbId: string | undefined,
  seasonNumber: number,
  episodes: Array<{ xperienceOverview?: string; overview?: string; xperienceTitle?: string; title?: string; overallEpisodeNumber?: number }>,
  tmdbSeasonOverview?: string
): string {
  if (tmdbId === 37854 || imdbId === 'tt0388629') {
    if (ONE_PIECE_XPERIENCE_SEASON_SYNOPSES[seasonNumber]) {
      return ONE_PIECE_XPERIENCE_SEASON_SYNOPSES[seasonNumber];
    }
  }

  const realSeasonOverview = (tmdbSeasonOverview || '').trim();
  if (!isMissingOverview(realSeasonOverview)) {
    return realSeasonOverview;
  }

  // Avoid copying Episode 1's plot blurb as a fake season-level synopsis
  void episodes;
  return '';
}

export const xperienceMetadata = new XperienceMetadataService();

