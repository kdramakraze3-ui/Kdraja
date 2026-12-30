import fs from 'fs';
import path from 'path';

export interface FribbAnimeEntry {
  livechart_id?: number;
  thetvdb_id?: number;
  tvdb_id?: number;
  anime_planet_id?: string | number;
  imdb_id?: string[] | string;
  anisearch_id?: number;
  themoviedb_id?: number | { tv?: number; movie?: number };
  anidb_id?: number;
  kitsu_id?: number;
  mal_id?: number;
  anilist_id?: number;
  notify_moe_id?: string;
  type?: string;
  season?: { tvdb?: number; tmdb?: number };
  episode_offset?: { tvdb?: number; tmdb?: number };
}

export interface ResolvedAnimeIds {
  imdbId: string;
  tvdb: number | null;
  mal: number | null;
  kitsu: number | null;
  anilist: number | null;
  season: number;
  episode: number;
  absoluteEpisode: number;
  entryEpisode: number;
}

const FRIBB_ANIME_LIST_URL =
  'https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-full.json';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const CACHE_FILE_PATH = path.join(DATA_DIR, 'fribb_anime_lists_cache.json');
const FRIBB_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const CINEMETA_BASE = 'https://v3-cinemeta.strem.io';
const TVMAZE_BASE = 'https://api.tvmaze.com';

function extractImdbIds(entry: FribbAnimeEntry): string[] {
  const out: string[] = [];
  if (Array.isArray(entry.imdb_id)) {
    for (const v of entry.imdb_id) {
      if (typeof v === 'string' && v.startsWith('tt')) out.push(v);
    }
  } else if (typeof entry.imdb_id === 'string' && entry.imdb_id.startsWith('tt')) {
    out.push(entry.imdb_id);
  }
  return out;
}

function extractTvdbId(entry: FribbAnimeEntry): number | undefined {
  if (typeof entry.tvdb_id === 'number' && Number.isFinite(entry.tvdb_id) && entry.tvdb_id > 0) {
    return entry.tvdb_id;
  }
  if (typeof entry.thetvdb_id === 'number' && Number.isFinite(entry.thetvdb_id) && entry.thetvdb_id > 0) {
    return entry.thetvdb_id;
  }
  return undefined;
}

function extractTmdbIds(entry: FribbAnimeEntry): number[] {
  const raw = entry.themoviedb_id;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return [raw];
  if (raw && typeof raw === 'object') {
    const ids: number[] = [];
    if (typeof raw.tv === 'number' && raw.tv > 0) ids.push(raw.tv);
    if (typeof raw.movie === 'number' && raw.movie > 0) ids.push(raw.movie);
    return ids;
  }
  return [];
}

async function fetchJson(url: string, timeoutMs = 15000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'PineappleCompanion/2.0'
      }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

class AnimeIdMapperService {
  private entries: FribbAnimeEntry[] = [];
  private loadedAt = 0;
  private inFlight: Promise<void> | null = null;

  private byImdb = new Map<string, FribbAnimeEntry[]>();
  private byTvdb = new Map<number, FribbAnimeEntry[]>();
  private byMal = new Map<number, FribbAnimeEntry[]>();
  private byKitsu = new Map<number, FribbAnimeEntry[]>();
  private byAnilist = new Map<number, FribbAnimeEntry[]>();
  private byTmdb = new Map<number, FribbAnimeEntry[]>();

  private tvdbToImdb = new Map<number, string>();
  private malToImdb = new Map<number, string>();
  private kitsuToImdb = new Map<number, string>();
  private anilistToImdb = new Map<number, string>();
  private tmdbToImdb = new Map<number, string>();

  private seasonLengthsCache = new Map<string, { seasons: Array<{ season: number; count: number }>; expiry: number }>();

  async ensureLoaded(forceRefresh = false): Promise<void> {
    if (!forceRefresh && this.loadedAt > 0 && Date.now() - this.loadedAt < FRIBB_CACHE_TTL_MS && this.entries.length > 0) {
      return;
    }

    if (this.inFlight) {
      return this.inFlight;
    }

    this.inFlight = this._load(forceRefresh).finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private async _load(forceRefresh: boolean): Promise<void> {
    if (!forceRefresh) {
      try {
        if (fs.existsSync(CACHE_FILE_PATH)) {
          const stat = fs.statSync(CACHE_FILE_PATH);
          if (Date.now() - stat.mtimeMs < FRIBB_CACHE_TTL_MS) {
            const rawText = fs.readFileSync(CACHE_FILE_PATH, 'utf-8');
            const parsed = JSON.parse(rawText);
            if (Array.isArray(parsed) && parsed.length > 0) {
              this.buildIndexes(parsed);
              this.loadedAt = stat.mtimeMs;
              return;
            }
          }
        }
      } catch (err) {
        console.warn('[AnimeIdMapper] Disk cache read error, re-downloading:', err instanceof Error ? err.message : err);
      }
    }

    try {
      const data = await fetchJson(FRIBB_ANIME_LIST_URL, 25000);
      if (Array.isArray(data) && data.length > 0) {
        this.buildIndexes(data);
        this.loadedAt = Date.now();
        try {
          if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
          fs.writeFileSync(CACHE_FILE_PATH, JSON.stringify(data));
        } catch (writeErr) {
          console.warn('[AnimeIdMapper] Failed saving disk cache:', writeErr instanceof Error ? writeErr.message : writeErr);
        }
        console.log(
          `[AnimeIdMapper] Indexed ${data.length} Fribb entries (${this.byImdb.size} IMDb, ${this.byTvdb.size} TVDB, ${this.byMal.size} MAL, ${this.byKitsu.size} Kitsu, ${this.byAnilist.size} AniList)`
        );
        return;
      }
    } catch (err) {
      console.warn('[AnimeIdMapper] Download failed, attempting stale disk fallback:', err instanceof Error ? err.message : err);
    }

    // Stale disk fallback if network fails
    if (fs.existsSync(CACHE_FILE_PATH)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(CACHE_FILE_PATH, 'utf-8'));
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.buildIndexes(parsed);
          this.loadedAt = Date.now() - FRIBB_CACHE_TTL_MS + 15 * 60 * 1000;
        }
      } catch {
        // Ignore corrupt disk cache
      }
    }
  }

  private pushToMap<K>(map: Map<K, FribbAnimeEntry[]>, key: K, entry: FribbAnimeEntry) {
    const arr = map.get(key);
    if (arr) {
      arr.push(entry);
    } else {
      map.set(key, [entry]);
    }
  }

  private buildIndexes(list: FribbAnimeEntry[]): void {
    this.entries = list;
    this.byImdb.clear();
    this.byTvdb.clear();
    this.byMal.clear();
    this.byKitsu.clear();
    this.byAnilist.clear();
    this.byTmdb.clear();
    this.tvdbToImdb.clear();
    this.malToImdb.clear();
    this.kitsuToImdb.clear();
    this.anilistToImdb.clear();
    this.tmdbToImdb.clear();

    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue;
      const imdbs = extractImdbIds(entry);
      const primaryImdb = imdbs[0];
      const tvdbId = extractTvdbId(entry);
      const tmdbIds = extractTmdbIds(entry);

      for (const imdbId of imdbs) {
        this.pushToMap(this.byImdb, imdbId, entry);
      }

      if (tvdbId !== undefined) {
        this.pushToMap(this.byTvdb, tvdbId, entry);
        if (primaryImdb && !this.tvdbToImdb.has(tvdbId)) {
          this.tvdbToImdb.set(tvdbId, primaryImdb);
        }
      }

      if (typeof entry.mal_id === 'number' && entry.mal_id > 0) {
        this.pushToMap(this.byMal, entry.mal_id, entry);
        if (primaryImdb && !this.malToImdb.has(entry.mal_id)) {
          this.malToImdb.set(entry.mal_id, primaryImdb);
        }
      }

      if (typeof entry.kitsu_id === 'number' && entry.kitsu_id > 0) {
        this.pushToMap(this.byKitsu, entry.kitsu_id, entry);
        if (primaryImdb && !this.kitsuToImdb.has(entry.kitsu_id)) {
          this.kitsuToImdb.set(entry.kitsu_id, primaryImdb);
        }
      }

      if (typeof entry.anilist_id === 'number' && entry.anilist_id > 0) {
        this.pushToMap(this.byAnilist, entry.anilist_id, entry);
        if (primaryImdb && !this.anilistToImdb.has(entry.anilist_id)) {
          this.anilistToImdb.set(entry.anilist_id, primaryImdb);
        }
      }

      for (const tmdbId of tmdbIds) {
        this.pushToMap(this.byTmdb, tmdbId, entry);
        if (primaryImdb && !this.tmdbToImdb.has(tmdbId)) {
          this.tmdbToImdb.set(tmdbId, primaryImdb);
        }
      }
    }

    // Second pass: inherit IMDb via shared tvdb_id when individual sequel entries omit imdb_id
    for (const entry of list) {
      const tvdbId = extractTvdbId(entry);
      const sharedImdb = extractImdbIds(entry)[0] || (tvdbId !== undefined ? this.tvdbToImdb.get(tvdbId) : undefined);
      if (!sharedImdb) continue;

      const listForImdb = this.byImdb.get(sharedImdb);
      if (!listForImdb || !listForImdb.includes(entry)) {
        this.pushToMap(this.byImdb, sharedImdb, entry);
      }

      if (typeof entry.mal_id === 'number' && entry.mal_id > 0 && !this.malToImdb.has(entry.mal_id)) {
        this.malToImdb.set(entry.mal_id, sharedImdb);
      }
      if (typeof entry.kitsu_id === 'number' && entry.kitsu_id > 0 && !this.kitsuToImdb.has(entry.kitsu_id)) {
        this.kitsuToImdb.set(entry.kitsu_id, sharedImdb);
      }
      if (typeof entry.anilist_id === 'number' && entry.anilist_id > 0 && !this.anilistToImdb.has(entry.anilist_id)) {
        this.anilistToImdb.set(entry.anilist_id, sharedImdb);
      }
      for (const tmdbId of extractTmdbIds(entry)) {
        if (!this.tmdbToImdb.has(tmdbId)) {
          this.tmdbToImdb.set(tmdbId, sharedImdb);
        }
      }
    }
  }

  async resolveImdbByTvdb(tvdbId?: number | null): Promise<string | undefined> {
    if (!tvdbId || !Number.isFinite(tvdbId)) return undefined;
    await this.ensureLoaded();
    return this.tvdbToImdb.get(tvdbId);
  }

  async resolveImdbByKitsu(kitsuId?: number | null): Promise<string | undefined> {
    if (!kitsuId || !Number.isFinite(kitsuId)) return undefined;
    await this.ensureLoaded();
    return this.kitsuToImdb.get(kitsuId);
  }

  async resolveImdbByMal(malId?: number | null): Promise<string | undefined> {
    if (!malId || !Number.isFinite(malId)) return undefined;
    await this.ensureLoaded();
    return this.malToImdb.get(malId);
  }

  async resolveImdbByTmdb(tmdbId?: number | null): Promise<string | undefined> {
    if (!tmdbId || !Number.isFinite(tmdbId)) return undefined;
    await this.ensureLoaded();
    return this.tmdbToImdb.get(tmdbId);
  }

  async resolveImdbByAnilist(anilistId?: number | null): Promise<string | undefined> {
    if (!anilistId || !Number.isFinite(anilistId)) return undefined;
    await this.ensureLoaded();
    return this.anilistToImdb.get(anilistId);
  }

  async resolveTmdbByAnilist(
    anilistId?: number | null,
    preferredType: 'tv' | 'movie' = 'tv'
  ): Promise<{ tmdbId?: number; imdbId?: string }> {
    if (!anilistId || !Number.isFinite(anilistId)) return {};
    await this.ensureLoaded();
    const entries = this.byAnilist.get(anilistId) || [];
    const imdbId = this.anilistToImdb.get(anilistId);
    for (const entry of entries) {
      const raw = entry.themoviedb_id;
      if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
        return { tmdbId: raw, imdbId: imdbId || extractImdbIds(entry)[0] };
      }
      if (raw && typeof raw === 'object') {
        const picked = preferredType === 'movie' ? (raw.movie || raw.tv) : (raw.tv || raw.movie);
        if (typeof picked === 'number' && picked > 0) {
          return { tmdbId: picked, imdbId: imdbId || extractImdbIds(entry)[0] };
        }
      }
    }
    // Second chance: look across sibling entries sharing the same IMDb ID
    if (imdbId) {
      const siblings = this.byImdb.get(imdbId) || [];
      for (const entry of siblings) {
        const raw = entry.themoviedb_id;
        if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
          return { tmdbId: raw, imdbId };
        }
        if (raw && typeof raw === 'object') {
          const picked = preferredType === 'movie' ? (raw.movie || raw.tv) : (raw.tv || raw.movie);
          if (typeof picked === 'number' && picked > 0) {
            return { tmdbId: picked, imdbId };
          }
        }
      }
    }
    return { imdbId };
  }

  async isAnimeImdb(imdbId?: string): Promise<boolean> {
    if (!imdbId || !imdbId.startsWith('tt')) return false;
    await this.ensureLoaded();
    return this.byImdb.has(imdbId);
  }

  async getTvdbForImdb(imdbId?: string): Promise<number | undefined> {
    if (!imdbId || !imdbId.startsWith('tt')) return undefined;
    await this.ensureLoaded();
    const entries = this.byImdb.get(imdbId) || [];
    for (const e of entries) {
      const tvdb = extractTvdbId(e);
      if (tvdb) return tvdb;
    }
    return undefined;
  }

  getStats() {
    return {
      loaded: this.loadedAt > 0,
      entryCount: this.entries.length,
      imdbCount: this.byImdb.size,
      tvdbCount: this.byTvdb.size,
      malCount: this.byMal.size,
      kitsuCount: this.byKitsu.size,
      anilistCount: this.byAnilist.size
    };
  }

  private async getSeasonEpisodeCounts(imdbId: string): Promise<Array<{ season: number; count: number }>> {
    const cached = this.seasonLengthsCache.get(imdbId);
    if (cached && Date.now() < cached.expiry) {
      return cached.seasons;
    }

    const fromVideos = (videos: any[]) => {
      const counts = new Map<number, number>();
      for (const v of videos) {
        const s = typeof v?.season === 'number' ? v.season : 0;
        if (s > 0) {
          counts.set(s, (counts.get(s) || 0) + 1);
        }
      }
      return Array.from(counts.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([season, count]) => ({ season, count }));
    };

    try {
      const cinData = await fetchJson(`${CINEMETA_BASE}/meta/series/${encodeURIComponent(imdbId)}.json`, 8000);
      const videos = Array.isArray(cinData?.meta?.videos) ? cinData.meta.videos : [];
      const cinSeasons = fromVideos(videos);
      if (cinSeasons.length > 0) {
        // Guard against collapsed single huge season when TVmaze has real seasons
        if (cinSeasons.length === 1 && cinSeasons[0].count > 55) {
          const tvShow = await fetchJson(`${TVMAZE_BASE}/lookup/shows?imdb=${encodeURIComponent(imdbId)}`, 6000).catch(() => null);
          if (tvShow?.id) {
            const tvEps = await fetchJson(`${TVMAZE_BASE}/shows/${tvShow.id}/episodes`, 6000).catch(() => []);
            if (Array.isArray(tvEps) && tvEps.length > 0) {
              const tvSeasons = fromVideos(tvEps);
              if (tvSeasons.length > 1) {
                this.seasonLengthsCache.set(imdbId, { seasons: tvSeasons, expiry: Date.now() + 6 * 60 * 60 * 1000 });
                return tvSeasons;
              }
            }
          }
        }
        this.seasonLengthsCache.set(imdbId, { seasons: cinSeasons, expiry: Date.now() + 6 * 60 * 60 * 1000 });
        return cinSeasons;
      }
    } catch {
      // Fallback to TVmaze
    }

    try {
      const tvShow = await fetchJson(`${TVMAZE_BASE}/lookup/shows?imdb=${encodeURIComponent(imdbId)}`, 6000);
      if (tvShow?.id) {
        const tvEps = await fetchJson(`${TVMAZE_BASE}/shows/${tvShow.id}/episodes`, 6000);
        if (Array.isArray(tvEps)) {
          const tvSeasons = fromVideos(tvEps);
          if (tvSeasons.length > 0) {
            this.seasonLengthsCache.set(imdbId, { seasons: tvSeasons, expiry: Date.now() + 6 * 60 * 60 * 1000 });
            return tvSeasons;
          }
        }
      }
    } catch {
      // No external season breakdown available
    }

    return [];
  }

  /**
   * Hidden ID Mapping Resolver (used for streaming source lookup later; never displayed in UI).
   * Returns TVDB, MAL, Kitsu, AniList IDs, mapped season number, and both seasonal + absolute episode numbers.
   */
  async resolveAnimeIds(
    imdbId: string,
    season: number = 1,
    episode: number = 1
  ): Promise<ResolvedAnimeIds | null> {
    if (!imdbId || !imdbId.startsWith('tt')) return null;
    await this.ensureLoaded();

    let entries = this.byImdb.get(imdbId) || [];
    if (entries.length === 0) return null;

    // Expand entries sharing the same tvdb_id so split-cour entries (even if imdb_id is only on season 1) are all visible
    const tvdbId = entries.map(e => extractTvdbId(e)).find((v): v is number => v !== undefined);
    if (tvdbId !== undefined) {
      const allTvdbEntries = this.byTvdb.get(tvdbId) || [];
      const seen = new Set<FribbAnimeEntry>(entries);
      const merged = [...entries];
      for (const e of allTvdbEntries) {
        if (!seen.has(e)) {
          seen.add(e);
          merged.push(e);
        }
      }
      entries = merged;
    }

    const seasonCounts = await this.getSeasonEpisodeCounts(imdbId);
    let mappedSeason = Math.max(0, Math.floor(season));
    let mappedEpisode = Math.max(1, Math.floor(episode));
    let absoluteEpisode = mappedEpisode;

    if (seasonCounts.length > 0) {
      const s1 = seasonCounts.find(s => s.season === 1);
      // If caller passed season=1 with an episode > S1 count on a multi-season continuous series (e.g. One Piece E1071)
      if (mappedSeason === 1 && s1 && mappedEpisode > s1.count && seasonCounts.length > 1) {
        absoluteEpisode = mappedEpisode;
        let remaining = mappedEpisode;
        let resolvedFromAbs = false;
        for (const sc of seasonCounts) {
          if (remaining <= sc.count) {
            mappedSeason = sc.season;
            mappedEpisode = remaining;
            resolvedFromAbs = true;
            break;
          }
          remaining -= sc.count;
        }
        if (!resolvedFromAbs) {
          const last = seasonCounts[seasonCounts.length - 1];
          mappedSeason = last.season;
          mappedEpisode = remaining + last.count;
        }
      } else if (mappedSeason >= 1) {
        let priorEps = 0;
        for (const sc of seasonCounts) {
          if (sc.season < mappedSeason) {
            priorEps += sc.count;
          }
        }
        absoluteEpisode = priorEps + mappedEpisode;
      }
    }

    // Pick the best Fribb entry for (mappedSeason, mappedEpisode)
    const tvEntries = entries.filter(e => !e.type || e.type.toUpperCase() === 'TV');
    const pool = tvEntries.length > 0 ? tvEntries : entries;

    // 1. Entries whose season.tvdb matches mappedSeason
    const seasonMatched = pool.filter(e => e.season?.tvdb === mappedSeason);
    let bestEntry: FribbAnimeEntry | undefined;

    if (seasonMatched.length > 0) {
      // Handle split cours using episode_offset.tvdb (choose largest offset < mappedEpisode)
      const sorted = [...seasonMatched].sort(
        (a, b) => (a.episode_offset?.tvdb ?? 0) - (b.episode_offset?.tvdb ?? 0)
      );
      for (const candidate of sorted) {
        const offset = candidate.episode_offset?.tvdb ?? 0;
        if (offset < mappedEpisode) {
          bestEntry = candidate;
        }
      }
      if (!bestEntry) bestEntry = sorted[0];
    } else if (mappedSeason === 1) {
      // Fallback: entry with season.tvdb === 1 OR continuous TV series without season field (e.g. One Piece)
      bestEntry =
        pool.find(e => e.season?.tvdb === 1) ||
        pool.find(e => e.season?.tvdb === undefined && String(e.type || '').toUpperCase() === 'TV') ||
        pool[0];
    } else {
      // Continuous long-running series with a single TV entry covering all seasons (e.g. One Piece)
      bestEntry =
        pool.find(e => e.season?.tvdb === undefined && String(e.type || '').toUpperCase() === 'TV') ||
        entries.find(e => e.season?.tvdb === mappedSeason) ||
        pool[0];
    }

    if (!bestEntry) bestEntry = entries[0];

    const entryOffset = bestEntry?.episode_offset?.tvdb ?? 0;
    const entryEpisode =
      mappedEpisode > entryOffset ? mappedEpisode - entryOffset : mappedEpisode;

    return {
      imdbId,
      tvdb: extractTvdbId(bestEntry) ?? tvdbId ?? null,
      mal: typeof bestEntry?.mal_id === 'number' ? bestEntry.mal_id : null,
      kitsu: typeof bestEntry?.kitsu_id === 'number' ? bestEntry.kitsu_id : null,
      anilist: typeof bestEntry?.anilist_id === 'number' ? bestEntry.anilist_id : null,
      season: mappedSeason,
      episode: mappedEpisode,
      absoluteEpisode,
      entryEpisode
    };
  }
}

export const animeIdMapper = new AnimeIdMapperService();

export async function resolveAnimeIds(
  imdbId: string,
  season = 1,
  episode = 1
): Promise<ResolvedAnimeIds | null> {
  return animeIdMapper.resolveAnimeIds(imdbId, season, episode);
}
