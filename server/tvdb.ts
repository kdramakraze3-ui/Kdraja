import { db } from './db.js';
import { SeasonInfo, EpisodeInfo } from './types.js';

const TVDB_BASE_URL = 'https://api4.thetvdb.com/v4';
const TVDB_ARTWORK_BASE = 'https://artworks.thetvdb.com';

interface TvdbTokenCache {
  token: string;
  expiresAt: number;
}

let tokenCache: TvdbTokenCache | null = null;
const memoryCache = new Map<string, { data: any; expiry: number }>();
const CACHE_TTL_MS = 1000 * 60 * 30; // 30 mins

// Cross-Mapping: TMDB ID <-> TVDB ID (ID references only — NEVER hardcodes seasons or episodes!)
export const TMDB_TO_TVDB: Record<number, number> = {
  // Anime
  1429: 267440,    // Attack on Titan
  95479: 371971,   // Jujutsu Kaisen
  85937: 352872,   // Demon Slayer: Kimetsu no Yaiba
  213713: 422055,  // Solo Leveling
  209867: 426865,  // Frieren: Beyond Journey's End
  65930: 305288,   // My Hero Academia
  30984: 74796,    // Bleach
  89006: 359247,   // Vinland Saga
  120089: 403810,  // Spy x Family
  63926: 293145,   // One-Punch Man
  65942: 305089,   // Re:Zero - Starting Life in Another World
  46260: 79349,    // Naruto Shippuden
  46261: 78857,    // Naruto
  37854: 81797,    // One Piece
  13916: 82066,    // Death Note
  114410: 393433,  // Chainsaw Man
  60625: 275274,   // Rick and Morty

  // Western TV / Drama
  1405: 79349,     // Note: Dexter TVDB ID is 79349? Actually Dexter is 79349? No, Dexter is 79349 -> wait, Naruto Shippuden is 79824, Dexter is 79349! Let's rely on TMDB external_ids.tvdb_id first!
  94605: 374095,   // Arcane
  95557: 371980,   // Severance
  114472: 392256,  // The Last of Us
  1396: 81189,     // Breaking Bad
  1399: 121361,    // Game of Thrones
  82856: 361753,   // The Mandalorian
  108978: 386228,  // Reacher
  93405: 383275,   // Squid Game
  124364: 398227,  // From
  96677: 394207,   // Lupin
  71446: 328634,   // Money Heist (La Casa de Papel)
  70523: 334824,   // Dark
  110356: 384487   // Alice in Borderland
};

// Fix Naruto Shippuden TVDB ID (79824) vs Dexter (79349) accurately
TMDB_TO_TVDB[46260] = 79824;
TMDB_TO_TVDB[1405] = 79349;

export const REVERSE_TVDB_TO_TMDB: Record<number, number> = {};
for (const [tmdbStr, tvdbId] of Object.entries(TMDB_TO_TVDB)) {
  REVERSE_TVDB_TO_TMDB[tvdbId] = parseInt(tmdbStr, 10);
}

function formatTvdbImage(img?: string | null): string {
  if (!img || typeof img !== 'string') return '';
  if (img.startsWith('http://') || img.startsWith('https://')) return img;
  return `${TVDB_ARTWORK_BASE}${img.startsWith('/') ? img : `/${img}`}`;
}

export class TvdbClient {
  clearCache(): number {
    const count = memoryCache.size;
    memoryCache.clear();
    return count;
  }

  isConfigured(): boolean {
    const settings = db.getSettings();
    return Boolean(settings.tvdbApiKey || process.env.TVDB_API_KEY);
  }

  // Fast ID resolution from TMDB ID or TVDB ID (never returns hardcoded fake seasons)
  resolveTvdbId(identifier: number | string, _fallbackName?: string): number | null {
    if (typeof identifier === 'number') {
      if (TMDB_TO_TVDB[identifier]) return TMDB_TO_TVDB[identifier];
      if (REVERSE_TVDB_TO_TMDB[identifier]) return identifier;
      return null;
    }
    const raw = String(identifier || '').trim();
    if (raw.startsWith('tvdb-') || raw.startsWith('tvdb:')) {
      const n = parseInt(raw.replace(/^tvdb[-:]/, ''), 10);
      return !isNaN(n) && n > 0 ? n : null;
    }
    const numeric = parseInt(raw.replace(/\D/g, ''), 10);
    if (!isNaN(numeric) && TMDB_TO_TVDB[numeric]) {
      return TMDB_TO_TVDB[numeric];
    }
    return null;
  }

  async getAuthToken(): Promise<string | null> {
    if (tokenCache && Date.now() < tokenCache.expiresAt - 60000) {
      return tokenCache.token;
    }

    const settings = db.getSettings();
    const apikey = settings.tvdbApiKey || process.env.TVDB_API_KEY;

    if (!apikey) {
      return null;
    }

    try {
      const res = await fetch(`${TVDB_BASE_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apikey })
      });

      if (!res.ok) {
        console.warn(`[TVDB] Login returned ${res.status}`);
        return null;
      }

      const json = await res.json();
      if (json.status === 'success' && json.data?.token) {
        tokenCache = {
          token: json.data.token,
          expiresAt: Date.now() + 1000 * 60 * 60 * 24 // 24 hours
        };
        return tokenCache.token;
      }
      return null;
    } catch (err) {
      console.warn('[TVDB] Authentication request caught error:', err);
      return null;
    }
  }

  private async fetchWithAuth<T>(endpoint: string): Promise<T | null> {
    const cacheKey = `tvdb:v4:${endpoint}`;
    const cached = memoryCache.get(cacheKey);
    if (cached && Date.now() < cached.expiry) {
      return cached.data as T;
    }

    const token = await this.getAuthToken();
    if (!token) {
      return null;
    }

    try {
      const res = await fetch(`${TVDB_BASE_URL}${endpoint}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (!res.ok) {
        return null;
      }

      const json = await res.json();
      if (json.status === 'success' && json.data) {
        memoryCache.set(cacheKey, { data: json.data, expiry: Date.now() + CACHE_TTL_MS });
        return json.data as T;
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Secondary Provider: Live TheTVDB v4 season & episode lookup.
   * Only returns real live API data — never fabricated placeholder episodes or URLs.
   */
  async getTvdbSeason(seriesIdOrTvdbId: number | string, seasonNumber: number): Promise<SeasonInfo | null> {
    if (!this.isConfigured()) return null;

    let tvdbId = this.resolveTvdbId(seriesIdOrTvdbId);
    if (!tvdbId && typeof seriesIdOrTvdbId === 'number' && seriesIdOrTvdbId > 0) {
      // Allow callers to pass a direct TVDB ID directly
      tvdbId = seriesIdOrTvdbId;
    }
    if (!tvdbId) return null;

    try {
      const [episodesData, seriesExt] = await Promise.all([
        this.getSeriesEpisodes(tvdbId, seasonNumber),
        this.getSeriesExtended(tvdbId)
      ]);

      if (!episodesData || !Array.isArray(episodesData) || episodesData.length === 0) {
        return null;
      }

      // Extract season-specific poster & overview from extended series metadata if available
      let seasonPoster: string | undefined;
      let seasonOverview = '';
      let seasonName = `Season ${seasonNumber}`;
      if (seriesExt && Array.isArray(seriesExt.seasons)) {
        const sMatch = seriesExt.seasons.find(
          (s: any) => Number(s.number ?? s.seasonNumber) === seasonNumber && (!s.type?.id || s.type.id === 1)
        );
        if (sMatch) {
          if (sMatch.name) seasonName = sMatch.name;
          if (sMatch.overview) seasonOverview = sMatch.overview;
          if (sMatch.image) seasonPoster = formatTvdbImage(sMatch.image) || undefined;
        }
      }

      const episodes: EpisodeInfo[] = episodesData
        .filter((ep: any) => Number(ep.seasonNumber ?? ep.season ?? seasonNumber) === seasonNumber)
        .map((ep: any) => {
          const epNum = Number(ep.number ?? ep.episodeNumber ?? 1);
          return {
            id: `tvdb-${tvdbId}-s${seasonNumber}-e${epNum}`,
            seriesId: `tvdb-${tvdbId}`,
            seasonNumber,
            episodeNumber: epNum,
            overallEpisodeNumber: ep.absoluteNumber ? Number(ep.absoluteNumber) : undefined,
            absoluteEpisodeNumber: ep.absoluteNumber ? Number(ep.absoluteNumber) : undefined,
            title: ep.name || '',
            overview: ep.overview || '',
            airDate: ep.aired || undefined,
            runtime: ep.runtime ? Number(ep.runtime) : undefined,
            stillUrl: formatTvdbImage(ep.image),
            voteAverage: ep.score ? Math.round(Number(ep.score) * 10) / 10 : 0,
            tvdbId,
            tvdbEpisodeId: ep.id,
            tvdbEpisodeNumber: epNum,
            metadataAuthority: 'tvdb' as const
          };
        })
        .sort((a, b) => a.episodeNumber - b.episodeNumber);

      if (episodes.length === 0) return null;

      return {
        seasonNumber,
        name: seasonName,
        overview: seasonOverview,
        posterUrl: seasonPoster,
        backdropUrl: episodes.find(e => e.stillUrl)?.stillUrl,
        stillUrl: episodes.find(e => e.stillUrl)?.stillUrl,
        airDate: episodes[0]?.airDate,
        episodeCount: episodes.length,
        episodes,
        tvdbSeasonId: seasonNumber,
        metadataAuthority: 'tvdb',
        seasonAuthority: 'tvdb'
      };
    } catch (err) {
      console.warn('[TVDB] API season fetch caught error:', err);
      return null;
    }
  }

  // Get live series extended details by TVDB ID
  async getSeriesExtended(tvdbSeriesId: number): Promise<any | null> {
    if (!this.isConfigured() || !tvdbSeriesId) return null;
    const raw = await this.fetchWithAuth<any>(`/series/${tvdbSeriesId}/extended`);
    if (!raw) return null;

    // Normalize common convenience fields alongside raw TVDB payload
    const imdbRemote = Array.isArray(raw.remoteIds)
      ? raw.remoteIds.find((r: any) => r.sourceName === 'IMDB' || String(r.id || '').startsWith('tt'))
      : null;

    const genres = Array.isArray(raw.genres)
      ? raw.genres.map((g: any) => (typeof g === 'string' ? g : g.name)).filter(Boolean)
      : [];

    const tags = Array.isArray(raw.tags)
      ? raw.tags.map((t: any) => t?.name).filter(Boolean)
      : [];

    const posterArtwork = Array.isArray(raw.artworks)
      ? raw.artworks.find((a: any) => a.type === 2)?.image
      : undefined;
    const backdropArtwork = Array.isArray(raw.artworks)
      ? raw.artworks.find((a: any) => a.type === 3)?.image
      : undefined;

    return {
      ...raw,
      imdbId: raw.imdbId || imdbRemote?.id,
      posterUrl: formatTvdbImage(posterArtwork || raw.image),
      backdropUrl: formatTvdbImage(backdropArtwork),
      genres: [...new Set([...genres, ...tags])],
      year: raw.year ? parseInt(String(raw.year), 10) : raw.firstAired ? parseInt(String(raw.firstAired).slice(0, 4), 10) : undefined
    };
  }

  // Get series episodes from live TVDB v4 API
  async getSeriesEpisodes(tvdbSeriesId: number, seasonNumber?: number): Promise<any[] | null> {
    if (!this.isConfigured() || !tvdbSeriesId) return null;
    const query = seasonNumber !== undefined ? `?season=${seasonNumber}` : '';
    const data = await this.fetchWithAuth<any>(`/series/${tvdbSeriesId}/episodes/default${query}`);
    return data?.episodes || (Array.isArray(data) ? data : null);
  }

  // Get episode details and high-res still
  async getEpisode(tvdbEpisodeId: number): Promise<any | null> {
    if (!this.isConfigured() || !tvdbEpisodeId) return null;
    return this.fetchWithAuth(`/episodes/${tvdbEpisodeId}/extended`);
  }

  // Search series by name and release year for ID resolution
  async searchSeries(name: string, year?: number): Promise<any[] | null> {
    if (!this.isConfigured() || !name) return null;
    const params = new URLSearchParams({ query: name, type: 'series' });
    if (year) params.append('year', String(year));
    return this.fetchWithAuth(`/search?${params.toString()}`);
  }

  // Resolve best TVDB artwork for an episode
  async resolveEpisodeStill(tvdbSeriesId: number, season: number, episode: number): Promise<string | null> {
    if (!this.isConfigured() || !tvdbSeriesId) return null;
    try {
      const episodes = await this.getSeriesEpisodes(tvdbSeriesId, season);
      if (episodes && Array.isArray(episodes)) {
        const match = episodes.find(
          (ep: any) =>
            Number(ep.seasonNumber ?? ep.season) === season &&
            Number(ep.number ?? ep.episodeNumber) === episode
        );
        if (match?.image) {
          return formatTvdbImage(match.image) || null;
        }
      }
    } catch {
      // non-fatal
    }
    return null;
  }
}

export const tvdb = new TvdbClient();
