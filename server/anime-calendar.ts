import { airingEngine } from './airing-engine.js';
import { animeCatalog } from './anime-catalog.js';
import { animeIdMapper } from './anime-id-mapper.js';
import { NormalizedMediaStub } from './types.js';

export interface AnimeScheduleEntry {
  id: string; // Canonical IMDb "tt..." ID (or tvmaze-{id})
  scheduleId: number;
  animeId: number;
  idMal?: number;
  title: string;
  romajiTitle: string;
  englishTitle?: string;
  nativeTitle?: string;
  coverImage: string;
  bannerImage?: string;
  episodeNumber: number;
  totalEpisodes?: number;
  airingAt: number; // Unix timestamp in seconds
  airingDateIso: string;
  airingDateFormatted: string;
  airingTimeFormatted: string;
  timeUntilAiring: number;
  isConfirmedEpisode: boolean;
  status: 'releasing_today' | 'upcoming' | 'recently_aired';
  format?: string;
  genres: string[];
  averageScore?: number;
  popularity?: number;
  source: 'tvmaze';
}

export interface AnimeCalendarData {
  today: AnimeScheduleEntry[];
  thisWeek: AnimeScheduleEntry[];
  upcoming: AnimeScheduleEntry[];
  recentlyAired: AnimeScheduleEntry[];
  lastUpdated: string;
  cached: boolean;
  source: 'TVmaze + Fribb Anime Index';
}

class AnimeCalendarService {
  private calendarCache: AnimeCalendarData | null = null;
  private calendarCacheTime = 0;
  private readonly CALENDAR_CACHE_TTL_MS = 10 * 60 * 1000;

  /**
   * Builds the anime airing calendar strictly from TVmaze (-14d..+7d JP broadcast + web schedule)
   * matched by IMDb ID via Fribb anime index or TVmaze 'Anime' genre. Zero AniList calls.
   */
  async getAnimeCalendar(forceRefresh = false): Promise<AnimeCalendarData> {
    const now = Date.now();
    if (!forceRefresh && this.calendarCache && now - this.calendarCacheTime < this.CALENDAR_CACHE_TTL_MS) {
      return {
        ...this.calendarCache,
        cached: true
      };
    }

    try {
      await Promise.all([
        airingEngine.ensureTvmazeAiringIndex(undefined, forceRefresh),
        animeIdMapper.ensureLoaded()
      ]);

      const todayDate = new Date();
      const startOfTodaySec = Math.floor(
        new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate()).getTime() / 1000
      );
      const endOfTodaySec = startOfTodaySec + 86400;
      const nowSeconds = Math.floor(now / 1000);
      const endOfSevenDaysSec = nowSeconds + 7 * 86400;

      const windows = airingEngine.getTvmazeEpisodesByDateWindow();
      const entries: AnimeScheduleEntry[] = [];

      for (const win of windows) {
        for (const ep of win.episodes) {
          const { show, season, episodeNumber, airtime } = ep;
          if (!show.imdbId) continue;

          const hasAnimeGenre = show.genres.some(g => g.toLowerCase() === 'anime');
          const isFribbAnime = await animeIdMapper.isAnimeImdb(show.imdbId);
          if (!hasAnimeGenre && !isFribbAnime) continue;

          const timePart = airtime && /^\d{2}:\d{2}$/.test(airtime) ? airtime : '12:00';
          const airDateObj = new Date(`${win.airdate}T${timePart}:00Z`);
          const airingAt = Math.floor(airDateObj.getTime() / 1000);
          const diffSeconds = airingAt - nowSeconds;

          let status: 'releasing_today' | 'upcoming' | 'recently_aired';
          if (airingAt >= startOfTodaySec && airingAt < endOfTodaySec) {
            status = 'releasing_today';
          } else if (airingAt < nowSeconds) {
            status = 'recently_aired';
          } else {
            status = 'upcoming';
          }

          const scheduleId = show.tvmazeId * 10000 + season * 100 + episodeNumber;
          entries.push({
            id: show.imdbId,
            scheduleId,
            animeId: show.tvmazeId,
            title: show.name,
            romajiTitle: show.name,
            englishTitle: show.name,
            coverImage:
              show.posterUrl ||
              `https://images.metahub.space/poster/medium/${show.imdbId}/img`,
            bannerImage: show.backdropUrl,
            episodeNumber,
            airingAt,
            airingDateIso: airDateObj.toISOString(),
            airingDateFormatted: airDateObj.toLocaleDateString('en-US', {
              weekday: 'short',
              month: 'short',
              day: 'numeric'
            }),
            airingTimeFormatted: `${timePart} UTC`,
            timeUntilAiring: diffSeconds,
            isConfirmedEpisode: true,
            status,
            format: 'TV',
            genres: show.genres.length > 0 ? show.genres : ['Animation', 'Anime'],
            averageScore: show.rating || undefined,
            popularity: show.weight,
            source: 'tvmaze'
          });
        }
      }

      const uniqueMap = new Map<number, AnimeScheduleEntry>();
      for (const entry of entries) {
        if (!uniqueMap.has(entry.scheduleId)) {
          uniqueMap.set(entry.scheduleId, entry);
        }
      }
      const allEntries = Array.from(uniqueMap.values());

      const today = allEntries
        .filter(e => e.status === 'releasing_today')
        .sort((a, b) => a.airingAt - b.airingAt);
      const thisWeek = allEntries
        .filter(e => e.airingAt >= nowSeconds && e.airingAt <= endOfSevenDaysSec)
        .sort((a, b) => a.airingAt - b.airingAt);
      const upcoming = allEntries
        .filter(e => e.airingAt >= nowSeconds)
        .sort((a, b) => a.airingAt - b.airingAt);
      const recentlyAired = allEntries
        .filter(e => e.airingAt < nowSeconds)
        .sort((a, b) => b.airingAt - a.airingAt);

      const calendarData: AnimeCalendarData = {
        today,
        thisWeek,
        upcoming,
        recentlyAired,
        lastUpdated: new Date().toISOString(),
        cached: false,
        source: 'TVmaze + Fribb Anime Index'
      };

      this.calendarCache = calendarData;
      this.calendarCacheTime = now;
      return calendarData;
    } catch (err) {
      console.error('[AnimeCalendar] Failed loading TVmaze anime calendar:', err);
      if (this.calendarCache) {
        return { ...this.calendarCache, cached: true };
      }
      return {
        today: [],
        thisWeek: [],
        upcoming: [],
        recentlyAired: [],
        lastUpdated: new Date().toISOString(),
        cached: false,
        source: 'TVmaze + Fribb Anime Index'
      };
    }
  }

  async getLiveTop10TrendingAnime(
    forceRefresh = false
  ): Promise<{ items: NormalizedMediaStub[]; lastUpdated: string; source: string; cached: boolean }> {
    const row = await animeCatalog.getAnimeRow('popular', forceRefresh);
    const items = row.items.slice(0, 10).map((item, idx) => ({
      ...item,
      rank: idx + 1
    }));
    return {
      items,
      lastUpdated: row.fetchedAt,
      source: `Anime Catalog (${row.source}) + TVmaze`,
      cached: row.cached
    };
  }
}

export const animeCalendar = new AnimeCalendarService();
