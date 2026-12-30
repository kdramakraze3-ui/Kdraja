import { NormalizedMediaStub } from './types.js';

export interface TvmazeAiringShow {
  tvmazeId: number;
  name: string;
  imdbId?: string;
  airingNow: boolean;
  latestSeason: number;
  latestEpisodeDate: string; // YYYY-MM-DD
  status: string;
  type?: string;
  scheduleDays?: string[];
  network?: string;
  webChannel?: string;
  rating: number;
  weight: number;
  premiered?: string;
  year?: number;
  posterUrl: string;
  backdropUrl: string;
  overview: string;
  genres: string[];
}

export interface DebugRowItemEntry {
  rank: number;
  title: string;
  mediaType: 'movie' | 'tv';
  showType?: string;
  imdbId?: string;
  tvmazeId?: number;
  airingNow: boolean;
  latestSeason?: number;
  latestEpisodeDate?: string;
  rankReason: string;
  addonRank?: number;
  hasSeasonInTitle: boolean;
}

export interface DebugRowSnapshot {
  rowKey: string;
  label: string;
  mode: 'popular' | 'recent' | 'top' | 'search';
  updatedAt: string;
  totalItems: number;
  boostedCount: number;
  seasonFlagCount: number;
  items: DebugRowItemEntry[];
}

const TVMAZE_BASE = 'https://api.tvmaze.com';
const AIRING_CACHE_TTL = 1000 * 60 * 30; // 30 minutes
const SHOW_LOOKUP_TTL = 1000 * 60 * 60; // 60 minutes

const SEASON_IN_TITLE_REGEX = /\b(?:season\s*\d+|s0?\d{1,2}\b|\d+(?:st|nd|rd|th)\s+season)\b/i;

/**
 * Brand-to-TVmaze channel name matcher so we strictly scope airing shows to the exact brand they belong to.
 * Never assigns a show to a brand it isn't on.
 */
export const BRAND_TVMAZE_CHANNELS: Record<string, string[]> = {
  netflix: ['netflix'],
  'disney-plus': ['disney+', 'disney plus'],
  'prime-video': ['prime video', 'amazon prime video', 'amazon freevee'],
  'apple-tv': ['apple tv+', 'apple tv'],
  max: ['max', 'hbo max', 'hbo'],
  hbo: ['hbo', 'max', 'hbo max'],
  'paramount-plus': ['paramount+', 'paramount+ with showtime', 'showtime', 'showtime on demand'],
  showtime: ['showtime', 'paramount+ with showtime', 'showtime on demand', 'paramount+'],
  peacock: ['peacock'],
  hulu: ['hulu'],
  jiohotstar: ['jiohotstar', 'disney+ hotstar', 'hotstar'],
  sonyliv: ['sonyliv', 'sony liv'],
  zee5: ['zee5'],
  fx: ['fx', 'fxx', 'fx on hulu'],
  amc: ['amc', 'amc+'],
  cbs: ['cbs'],
  abc: ['abc'],
  nbc: ['nbc'],
  fox: ['fox'],
  bbc: ['bbc one', 'bbc two', 'bbc three', 'bbc four', 'bbc iplayer', 'bbc']
};

function stripHtml(html?: string | null): string {
  if (!html) return '';
  return html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

function formatDateYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(base: Date, offsetDays: number): string {
  const d = new Date(base.getTime());
  d.setDate(d.getDate() + offsetDays);
  return formatDateYmd(d);
}

/**
 * Strips ONLY trailing season / part / cour indicators from a title while preserving
 * spin-offs and distinct series names (e.g. "Dexter: Resurrection" stays "Dexter: Resurrection",
 * "Dexter: New Blood" stays "Dexter: New Blood", while "Frieren Season 2" -> "Frieren" + season 2).
 */
export function extractShowTitleAndSeason(rawTitle: string): {
  cleanTitle: string;
  extractedSeason?: number;
} {
  if (!rawTitle) return { cleanTitle: 'Untitled' };

  let title = rawTitle.trim();
  let extractedSeason: number | undefined;

  // Iterate to strip chained suffixes like "The Final Season Part 2" or "Season 2 Part 2"
  for (let pass = 0; pass < 3; pass++) {
    const before = title;

    // 1. ": Season 2" / " - Season 2" / "(Season 2)" / "Season 2"
    const mSeason = title.match(/\s*(?:[:\-–—]\s*)?\(?\bSeason\s+(\d+)\b\)?\s*$/i);
    if (mSeason) {
      extractedSeason = extractedSeason ?? parseInt(mSeason[1], 10);
      title = title.slice(0, mSeason.index).trim();
      continue;
    }

    // 2. "2nd Season" / "3rd Season" / "4th Season"
    const mOrd = title.match(/\s*(?:[:\-–—]\s*)?\(?\b(\d+)(?:st|nd|rd|th)\s+Season\b\)?\s*$/i);
    if (mOrd) {
      extractedSeason = extractedSeason ?? parseInt(mOrd[1], 10);
      title = title.slice(0, mOrd.index).trim();
      continue;
    }

    // 3. "The Final Season" / "Final Season"
    const mFinal = title.match(/\s*(?:[:\-–—]\s*)?\(?\b(?:The\s+)?Final\s+Season\b\)?\s*$/i);
    if (mFinal) {
      title = title.slice(0, mFinal.index).trim();
      continue;
    }

    // 4. Trailing "Part 2" / "Cour 2" (only when not a movie sequel title like "Dune: Part Two" which uses words)
    const mPart = title.match(/\s*(?:[:\-–—]\s*)?\(?\b(?:Part|Cour)\s+(\d+)\b\)?\s*$/i);
    if (mPart && !/\b(?:Dune|Harry Potter|Twilight|Mission: Impossible|Fast|Hunger Games|Kill Bill|Godfather|Spider-Man|Back to the Future)\b/i.test(title)) {
      title = title.slice(0, mPart.index).trim();
      continue;
    }

    // 5. Trailing "S2" / "S02" / "(S2)"
    const mShort = title.match(/\s*(?:[:\-–—]\s*)?\(?\bS0?(\d{1,2})\b\)?\s*$/i);
    if (mShort) {
      extractedSeason = extractedSeason ?? parseInt(mShort[1], 10);
      title = title.slice(0, mShort.index).trim();
      continue;
    }

    // 6. Trailing bare "Season" word if somehow present
    const mBareSeason = title.match(/\s*(?:[:\-–—]\s*)?\(?\bSeason\b\)?\s*$/i);
    if (mBareSeason) {
      title = title.slice(0, mBareSeason.index).trim();
      continue;
    }

    if (title === before) break;
  }

  // Clean stray trailing punctuation left after stripping
  title = title.replace(/[\s:\-–—]+$/, '').trim();
  return { cleanTitle: title || rawTitle.trim(), extractedSeason };
}

export function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function titleContainsSeason(title: string): boolean {
  return SEASON_IN_TITLE_REGEX.test(title || '');
}

async function fetchJsonRetry(url: string, timeoutMs = 8000, retries = 1): Promise<any> {
  for (let attempt = 0; attempt <= retries; attempt++) {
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
      if (res.status === 429 && attempt < retries) {
        clearTimeout(timer);
        await new Promise(r => setTimeout(r, 1100));
        continue;
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

class AiringEngine {
  private tvmazeByImdb = new Map<string, TvmazeAiringShow>();
  private tvmazeById = new Map<number, TvmazeAiringShow>();
  private tvmazeLoadedAt = 0;
  private tvmazeWindowDate = '';
  private tvmazeInFlight: Promise<void> | null = null;
  private tvmazeByAirdate = new Map<string, Array<{ show: TvmazeAiringShow; season: number; episodeNumber: number; episodeTitle?: string; airtime?: string }>>();

  private showLookupCache = new Map<string, { data: any; expiry: number }>();
  private debugSnapshots = new Map<string, DebugRowSnapshot>();

  /**
   * Loads TVmaze /schedule/web for the last 14 days and next 7 days (22 days),
   * plus US broadcast /schedule for the same recent window, building an exact
   * IMDb-keyed index of currently airing shows.
   */
  async ensureTvmazeAiringIndex(localDateStr?: string, forceRefresh = false): Promise<void> {
    const baseDate = localDateStr && /^\d{4}-\d{2}-\d{2}$/.test(localDateStr)
      ? new Date(`${localDateStr}T12:00:00`)
      : new Date();
    const todayYmd = formatDateYmd(baseDate);

    if (
      !forceRefresh &&
      this.tvmazeLoadedAt > 0 &&
      this.tvmazeWindowDate === todayYmd &&
      Date.now() - this.tvmazeLoadedAt < AIRING_CACHE_TTL
    ) {
      return;
    }

    if (this.tvmazeInFlight) {
      return this.tvmazeInFlight;
    }

    this.tvmazeInFlight = this._loadTvmazeWindow(baseDate, todayYmd)
      .catch(err => {
        console.warn('[AiringEngine] TVmaze window load partial/error:', err instanceof Error ? err.message : err);
      })
      .finally(() => {
        this.tvmazeInFlight = null;
      });

    return this.tvmazeInFlight;
  }

  private async _loadTvmazeWindow(baseDate: Date, todayYmd: string): Promise<void> {
    const dates: string[] = [];
    for (let offset = -14; offset <= 7; offset++) {
      dates.push(addDays(baseDate, offset));
    }

    const byId = new Map<number, TvmazeAiringShow>();
    const byImdb = new Map<string, TvmazeAiringShow>();
    const byAirdate = new Map<string, Array<{ show: TvmazeAiringShow; season: number; episodeNumber: number; episodeTitle?: string; airtime?: string }>>();
    const seenEpKeys = new Set<string>();

    const ingestEpisode = (ep: any) => {
      const show = ep?._embedded?.show || ep?.show;
      if (!show || typeof show.id !== 'number' || !show.name) return;

      const { cleanTitle } = extractShowTitleAndSeason(show.name);
      const imdbId =
        typeof show.externals?.imdb === 'string' && show.externals.imdb.startsWith('tt')
          ? show.externals.imdb
          : undefined;
      const season = typeof ep.season === 'number' && ep.season > 0 ? ep.season : 1;
      const episodeNumber = typeof ep.number === 'number' && ep.number > 0 ? ep.number : 1;
      const airdate = typeof ep.airdate === 'string' && ep.airdate.length >= 10 ? ep.airdate.slice(0, 10) : '';
      if (!airdate) return;

      const existing = byId.get(show.id);
      let entryRef: TvmazeAiringShow;
      if (existing) {
        if (season > existing.latestSeason) existing.latestSeason = season;
        const existingIsAired = existing.latestEpisodeDate <= todayYmd;
        const nextIsAired = airdate <= todayYmd;
        if (nextIsAired && (!existingIsAired || airdate > existing.latestEpisodeDate)) {
          existing.latestEpisodeDate = airdate;
        } else if (!existingIsAired && airdate > existing.latestEpisodeDate) {
          existing.latestEpisodeDate = airdate;
        }
        entryRef = existing;
      } else {
        const posterUrl = show.image?.original || show.image?.medium || '';
        const backdropUrl = imdbId
          ? `https://images.metahub.space/background/medium/${imdbId}/img`
          : posterUrl;
        const year =
          typeof show.premiered === 'string' && show.premiered.length >= 4
            ? parseInt(show.premiered.slice(0, 4), 10)
            : undefined;

        entryRef = {
          tvmazeId: show.id,
          name: cleanTitle,
          imdbId,
          airingNow: true,
          latestSeason: season,
          latestEpisodeDate: airdate,
          status: show.status || 'Running',
          type: typeof show.type === 'string' ? show.type : undefined,
          scheduleDays: Array.isArray(show.schedule?.days) ? show.schedule.days : [],
          network: show.network?.name || undefined,
          webChannel: show.webChannel?.name || undefined,
          rating: typeof show.rating?.average === 'number' ? show.rating.average : 0,
          weight: typeof show.weight === 'number' ? show.weight : 0,
          premiered: show.premiered || undefined,
          year: Number.isFinite(year) ? year : undefined,
          posterUrl,
          backdropUrl,
          overview: stripHtml(show.summary),
          genres: Array.isArray(show.genres) ? show.genres : []
        };

        byId.set(show.id, entryRef);
        if (imdbId) {
          byImdb.set(imdbId, entryRef);
        }
      }

      const epKey = `${show.id}:${season}:${episodeNumber}:${airdate}`;
      if (!seenEpKeys.has(epKey)) {
        seenEpKeys.add(epKey);
        const arr = byAirdate.get(airdate) || [];
        arr.push({
          show: entryRef,
          season,
          episodeNumber,
          episodeTitle: typeof ep.name === 'string' ? ep.name : undefined,
          airtime: typeof ep.airtime === 'string' ? ep.airtime : undefined
        });
        byAirdate.set(airdate, arr);
      }
      return;
    };

    // Fetch /schedule/web for all 22 dates in gentle batches to respect TVmaze rate limits
    const BATCH_SIZE = 7;
    for (let i = 0; i < dates.length; i += BATCH_SIZE) {
      const slice = dates.slice(i, i + BATCH_SIZE);
      const settled = await Promise.allSettled(
        slice.map(d => fetchJsonRetry(`${TVMAZE_BASE}/schedule/web?date=${d}`, 7000, 1))
      );
      for (const res of settled) {
        if (res.status === 'fulfilled' && Array.isArray(res.value)) {
          for (const ep of res.value) ingestEpisode(ep);
        }
      }
      if (i + BATCH_SIZE < dates.length) {
        await new Promise(r => setTimeout(r, 150));
      }
    }

    // Also fetch US broadcast/cable schedule for last 10 days + next 4 days (HBO, Showtime linear, FX, AMC, CBS, etc.)
    const usDates = dates.slice(4, 19);
    for (let i = 0; i < usDates.length; i += BATCH_SIZE) {
      const slice = usDates.slice(i, i + BATCH_SIZE);
      const settled = await Promise.allSettled(
        slice.map(d => fetchJsonRetry(`${TVMAZE_BASE}/schedule?country=US&date=${d}`, 7000, 1))
      );
      for (const res of settled) {
        if (res.status === 'fulfilled' && Array.isArray(res.value)) {
          for (const ep of res.value) ingestEpisode(ep);
        }
      }
      if (i + BATCH_SIZE < usDates.length) {
        await new Promise(r => setTimeout(r, 150));
      }
    }

    // Also fetch JP broadcast schedule (-14..+7) for Japanese anime airing windows
    for (let i = 0; i < dates.length; i += BATCH_SIZE) {
      const slice = dates.slice(i, i + BATCH_SIZE);
      const settled = await Promise.allSettled(
        slice.map(d => fetchJsonRetry(`${TVMAZE_BASE}/schedule?country=JP&date=${d}`, 7000, 1))
      );
      for (const res of settled) {
        if (res.status === 'fulfilled' && Array.isArray(res.value)) {
          for (const ep of res.value) ingestEpisode(ep);
        }
      }
      if (i + BATCH_SIZE < dates.length) {
        await new Promise(r => setTimeout(r, 150));
      }
    }

    if (byId.size > 0) {
      this.tvmazeById = byId;
      this.tvmazeByImdb = byImdb;
      this.tvmazeByAirdate = byAirdate;
      this.tvmazeLoadedAt = Date.now();
      this.tvmazeWindowDate = todayYmd;
      console.log(
        `[AiringEngine] TVmaze airing window loaded (${dates[0]}..${dates[dates.length - 1]}): ${byId.size} shows (${byImdb.size} with IMDb ID)`
      );
    }
  }

  getTvmazeEpisodesByDateWindow(): Array<{ airdate: string; episodes: Array<{ show: TvmazeAiringShow; season: number; episodeNumber: number; episodeTitle?: string; airtime?: string }> }> {
    return Array.from(this.tvmazeByAirdate.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([airdate, episodes]) => ({ airdate, episodes }));
  }

  getTvmazeMatchByImdb(imdbId?: string): TvmazeAiringShow | undefined {
    if (!imdbId) return undefined;
    return this.tvmazeByImdb.get(imdbId);
  }

  getTvmazeMatchById(tvmazeId?: number): TvmazeAiringShow | undefined {
    if (!tvmazeId) return undefined;
    return this.tvmazeById.get(tvmazeId);
  }

  /**
   * Returns currently airing TVmaze shows that strictly belong to the requested brand
   * (matched by TVmaze network/webChannel name).
   */
  getAiringShowsForBrand(brandId: string): TvmazeAiringShow[] {
    const allowed = BRAND_TVMAZE_CHANNELS[brandId];
    if (!allowed || allowed.length === 0) return [];
    const allowedSet = new Set(allowed.map(s => s.toLowerCase()));

    const matched: TvmazeAiringShow[] = [];
    for (const show of this.tvmazeById.values()) {
      const net = (show.network || '').toLowerCase();
      const web = (show.webChannel || '').toLowerCase();
      if ((net && allowedSet.has(net)) || (web && allowedSet.has(web))) {
        matched.push(show);
      }
    }

    return matched.sort((a, b) => {
      if (b.weight !== a.weight) return b.weight - a.weight;
      return b.rating - a.rating;
    });
  }

  getAllTvmazeAiringShowsWithImdb(): TvmazeAiringShow[] {
    return Array.from(this.tvmazeByImdb.values()).sort((a, b) => {
      if (b.weight !== a.weight) return b.weight - a.weight;
      return b.rating - a.rating;
    });
  }

  toStubFromTvmaze(show: TvmazeAiringShow): NormalizedMediaStub {
    const id = show.imdbId || `tvmaze-${show.tvmazeId}`;
    return {
      id,
      imdbId: show.imdbId,
      tvmazeId: show.tvmazeId,
      title: show.name,
      mediaType: 'tv',
      year: show.year,
      voteAverage: show.rating,
      posterUrl: show.posterUrl,
      backdropUrl: show.backdropUrl || show.posterUrl,
      overview: show.overview,
      genres: show.genres,
      airingNow: show.airingNow,
      latestSeason: show.latestSeason,
      latestEpisodeDate: show.latestEpisodeDate,
      showStatus: show.status
    };
  }

  /**
   * Look up a single show on TVmaze by IMDb ID (/lookup/shows?imdb=...) or TVmaze ID (/shows/{id})
   * for status, seasons, and episode schedule without TMDB.
   */
  async lookupShowWithEpisodes(params: { imdbId?: string; tvmazeId?: number }): Promise<{
    show: any;
    episodes: any[];
    airingNow: boolean;
    latestSeason: number;
    latestEpisodeDate?: string;
  } | null> {
    const cacheKey = params.tvmazeId ? `id:${params.tvmazeId}` : params.imdbId ? `imdb:${params.imdbId}` : '';
    if (!cacheKey) return null;

    const cached = this.showLookupCache.get(cacheKey);
    if (cached && Date.now() < cached.expiry) {
      return cached.data;
    }

    try {
      let show: any = null;
      if (params.tvmazeId) {
        show = await fetchJsonRetry(`${TVMAZE_BASE}/shows/${params.tvmazeId}`, 6000, 1);
      } else if (params.imdbId) {
        show = await fetchJsonRetry(`${TVMAZE_BASE}/lookup/shows?imdb=${encodeURIComponent(params.imdbId)}`, 6000, 1);
      }
      if (!show || !show.id) return null;

      const episodes: any[] = (await fetchJsonRetry(`${TVMAZE_BASE}/shows/${show.id}/episodes`, 7000, 1)) || [];

      const now = new Date();
      const winStart = addDays(now, -14);
      const winEnd = addDays(now, 7);
      const todayYmd = formatDateYmd(now);

      let airingNow = false;
      let latestSeason = 1;
      let latestEpisodeDate: string | undefined;
      let highestAiredSeason = 1;

      for (const ep of episodes) {
        const ad = typeof ep.airdate === 'string' && ep.airdate.length >= 10 ? ep.airdate.slice(0, 10) : '';
        const s = typeof ep.season === 'number' && ep.season > 0 ? ep.season : 1;
        if (ad && ad >= winStart && ad <= winEnd) {
          airingNow = true;
          if (s > latestSeason) latestSeason = s;
          if (ad <= todayYmd && (!latestEpisodeDate || ad > latestEpisodeDate)) {
            latestEpisodeDate = ad;
          } else if (!latestEpisodeDate) {
            latestEpisodeDate = ad;
          }
        }
        if (ad && ad <= todayYmd) {
          if (s > highestAiredSeason) highestAiredSeason = s;
          if (!airingNow && (!latestEpisodeDate || ad > latestEpisodeDate)) {
            latestEpisodeDate = ad;
          }
        }
      }

      if (!airingNow) {
        latestSeason = highestAiredSeason;
      }

      const result = { show, episodes, airingNow, latestSeason, latestEpisodeDate };
      this.showLookupCache.set(cacheKey, { data: result, expiry: Date.now() + SHOW_LOOKUP_TTL });
      return result;
    } catch {
      return null;
    }
  }

  /**
   * 1. ONE CARD PER SHOW: Strips season suffixes and merges season-level duplicates by parent show ID
   * (IMDb ID, TVmaze ID, or normalized show title), preserving spin-offs as distinct shows.
   */
  normalizeAndGroupToShows(items: NormalizedMediaStub[]): NormalizedMediaStub[] {
    const groups = new Map<string, NormalizedMediaStub>();
    const order: string[] = [];

    for (const raw of items) {
      if (!raw || !raw.title) continue;
      const { cleanTitle, extractedSeason } = extractShowTitleAndSeason(raw.title);
      const normalizedKey = normalizeTitleKey(cleanTitle);

      // Determine parent grouping key:
      // 1) IMDb tt id (strongest parent show ID)
      // 2) TVmaze show id
      // 3) For series: normalized show title (merges "Frieren Season 2" into "Frieren", while keeping
      //    "Dexter: Resurrection" != "Dexter: New Blood" != "Dexter")
      // 4) For movies: normalized title + year (preserves remakes)
      const groupKey = raw.imdbId
        ? `imdb:${raw.imdbId}`
        : raw.tvmazeId
        ? `tvmaze:${raw.tvmazeId}`
        : raw.mediaType === 'tv'
        ? `tv:${normalizedKey}`
        : `movie:${normalizedKey}:${raw.year || ''}`;

      const existing = groups.get(groupKey);
      if (!existing) {
        const cleaned: NormalizedMediaStub = {
          ...raw,
          title: cleanTitle,
          latestSeason: raw.latestSeason ?? extractedSeason
        };
        groups.set(groupKey, cleaned);
        order.push(groupKey);
      } else {
        // Merge into the single parent show card without losing main art or fresher airing signals
        if (!existing.imdbId && raw.imdbId) existing.imdbId = raw.imdbId;
        if (!existing.tvmazeId && raw.tvmazeId) existing.tvmazeId = raw.tvmazeId;
        if (!existing.posterUrl && raw.posterUrl) existing.posterUrl = raw.posterUrl;
        if (!existing.backdropUrl && raw.backdropUrl) existing.backdropUrl = raw.backdropUrl;
        if (raw.airingNow) existing.airingNow = true;
        const candidateSeason = raw.latestSeason ?? extractedSeason;
        if (candidateSeason && (!existing.latestSeason || candidateSeason > existing.latestSeason)) {
          existing.latestSeason = candidateSeason;
        }
        if (
          raw.latestEpisodeDate &&
          (!existing.latestEpisodeDate || raw.latestEpisodeDate > existing.latestEpisodeDate)
        ) {
          existing.latestEpisodeDate = raw.latestEpisodeDate;
        }
        if (raw.voteAverage > existing.voteAverage) {
          existing.voteAverage = raw.voteAverage;
        }
      }
    }

    return order.map(k => groups.get(k)!);
  }

  private evaluateBoostEligibility(params: {
    item: NormalizedMediaStub;
    tvMatch?: TvmazeAiringShow;
    isAnime: boolean;
    addonRank: number;
    currentYear: number;
  }): { eligible: boolean; showTypeLabel: string; skipReason?: string } {
    const { item, tvMatch, isAnime, addonRank, currentYear } = params;
    const rawType = tvMatch?.type || (isAnime ? 'Animation' : undefined);
    const showTypeLabel = rawType || (item.mediaType === 'tv' ? 'Series' : 'Movie');

    if (item.mediaType !== 'tv' || !item.airingNow) {
      return { eligible: false, showTypeLabel, skipReason: `addon order #${addonRank}` };
    }

    const excludedTypes = new Set([
      'talk show',
      'news',
      'sports',
      'variety',
      'game show',
      'panel show',
      'award show',
      'documentary'
    ]);
    const normalizedType = (rawType || '').trim().toLowerCase();
    if (normalizedType && excludedTypes.has(normalizedType)) {
      return {
        eligible: false,
        showTypeLabel,
        skipReason: `addon order #${addonRank} (${rawType} excluded from boost)`
      };
    }

    const combinedGenres = new Set<string>([
      ...(Array.isArray(item.genres) ? item.genres.map(g => g.toLowerCase()) : []),
      ...(Array.isArray(tvMatch?.genres) ? tvMatch.genres.map(g => g.toLowerCase()) : [])
    ]);
    if (combinedGenres.has('children')) {
      return {
        eligible: false,
        showTypeLabel,
        skipReason: `addon order #${addonRank} (Children excluded from boost)`
      };
    }

    const scheduleDays = tvMatch?.scheduleDays || [];
    if (scheduleDays.length >= 4) {
      return {
        eligible: false,
        showTypeLabel,
        skipReason: `addon order #${addonRank} (daily broadcast excluded from boost)`
      };
    }

    const startYear = tvMatch?.year || item.year;
    if (startYear && startYear <= currentYear - 25) {
      return {
        eligible: false,
        showTypeLabel,
        skipReason: `addon order #${addonRank} (legacy ${startYear} series excluded from boost)`
      };
    }

    if (normalizedType === 'reality') {
      if (addonRank > 30) {
        return {
          eligible: false,
          showTypeLabel,
          skipReason: `addon order #${addonRank} (Reality outside top 30)`
        };
      }
      return { eligible: true, showTypeLabel };
    }

    // Must be Scripted or Animation (or anime), and within top 40 of addon/source rank
    const isAllowedType =
      normalizedType === 'scripted' ||
      normalizedType === 'animation' ||
      isAnime ||
      normalizedType === '';
    if (!isAllowedType) {
      return {
        eligible: false,
        showTypeLabel,
        skipReason: `addon order #${addonRank} (${rawType} not eligible for boost)`
      };
    }

    if (addonRank > 40) {
      return {
        eligible: false,
        showTypeLabel,
        skipReason: `addon order #${addonRank} (outside top 40)`
      };
    }

    return { eligible: true, showTypeLabel };
  }

  /**
   * 2 + 3. Enriches every card via strict IMDb-ID TVmaze match (for TV & anime alike) — NEVER guesses —
   * applies exact capped ranking rules (popular boost capped at 5 within top 40 for Scripted/Animation,
   * recent by latestEpisodeDate or preserved list order, top by rating unboosted),
   * and logs every row into the Settings -> Debug registry.
   */
  async enrichAndRankRow(options: {
    rowKey: string;
    label: string;
    items: NormalizedMediaStub[];
    mode: 'popular' | 'recent' | 'top' | 'search';
    isAnime?: boolean;
    localDate?: string;
    limit?: number;
    preserveOrder?: boolean;
  }): Promise<NormalizedMediaStub[]> {
    const { rowKey, label, mode, isAnime = false, localDate, limit, preserveOrder = false } = options;

    await this.ensureTvmazeAiringIndex(localDate);

    // Step 1: One card per show (strip "Season N" & merge parent show duplicates)
    const grouped = this.normalizeAndGroupToShows(options.items);
    const currentYear = new Date().getUTCFullYear();

    // Step 2: Strict TVmaze IMDb match (without a match, leave unflagged — never guess!)
    const enrichedWithMeta = grouped.map((item, idx) => {
      const addonRank = idx + 1;
      const copy: NormalizedMediaStub = {
        ...item,
        addonRank,
        airingNow: Boolean(item.airingNow)
      };

      let tvMatch: TvmazeAiringShow | undefined;
      if (copy.mediaType === 'tv') {
        tvMatch =
          (copy.imdbId ? this.tvmazeByImdb.get(copy.imdbId) : undefined) ||
          (copy.tvmazeId ? this.tvmazeById.get(copy.tvmazeId) : undefined);

        if (tvMatch) {
          copy.tvmazeId = tvMatch.tvmazeId;
          copy.airingNow = tvMatch.airingNow;
          copy.latestSeason = tvMatch.latestSeason;
          copy.latestEpisodeDate = tvMatch.latestEpisodeDate;
          copy.showStatus = tvMatch.status;
          if ((!copy.genres || copy.genres.length === 0) && tvMatch.genres.length > 0) {
            copy.genres = tvMatch.genres;
          }
          const { cleanTitle } = extractShowTitleAndSeason(tvMatch.name);
          if (cleanTitle && !titleContainsSeason(cleanTitle)) {
            copy.title = cleanTitle;
          }
        } else {
          // Strict rule: without a TVmaze match, don't guess; leave unflagged
          copy.airingNow = false;
        }
      } else {
        copy.airingNow = false;
      }

      const showType = tvMatch?.type || (isAnime ? 'Animation' : copy.mediaType === 'tv' ? 'Series' : 'Movie');
      return { copy, tvMatch, showType, addonRank };
    });

    // Step 3: Apply exact ranking rules
    let rankedWithMeta: Array<{ item: NormalizedMediaStub; showType: string }>;

    if (mode === 'popular') {
      const MAX_AIRING_BOOST_PER_ROW = 5;

      const evaluated = enrichedWithMeta.map(entry => {
        const evalRes = this.evaluateBoostEligibility({
          item: entry.copy,
          tvMatch: entry.tvMatch,
          isAnime,
          addonRank: entry.addonRank,
          currentYear
        });
        return { ...entry, evalRes };
      });

      const eligible = evaluated
        .filter(e => e.evalRes.eligible)
        .sort((a, b) => a.addonRank - b.addonRank);

      const boostedKeys = new Set(eligible.slice(0, MAX_AIRING_BOOST_PER_ROW).map(e => e.addonRank));

      const boosted = evaluated
        .filter(e => boostedKeys.has(e.addonRank))
        .sort((a, b) => a.addonRank - b.addonRank)
        .map(e => ({
          item: {
            ...e.copy,
            rankReason: `boosted: airing ${e.evalRes.showTypeLabel} (addon #${e.addonRank})`
          },
          showType: e.showType
        }));

      const rest = evaluated
        .filter(e => !boostedKeys.has(e.addonRank))
        .sort((a, b) => a.addonRank - b.addonRank)
        .map(e => ({
          item: {
            ...e.copy,
            rankReason: e.evalRes.eligible
              ? `addon order #${e.addonRank} (boost cap ${MAX_AIRING_BOOST_PER_ROW} reached)`
              : e.evalRes.skipReason || `addon order #${e.addonRank}`
          },
          showType: e.showType
        }));

      rankedWithMeta = [...boosted, ...rest];
    } else if (preserveOrder) {
      // Preserve curated MDBList list sort order while keeping airing flags & 1-card-per-show
      rankedWithMeta = enrichedWithMeta.map(e => ({
        item: {
          ...e.copy,
          rankReason: e.copy.airingNow ? `list order #${e.addonRank} (airing)` : `list order #${e.addonRank}`
        },
        showType: e.showType
      }));
    } else if (mode === 'recent') {
      const todayYmd = this.tvmazeWindowDate || formatDateYmd(new Date());
      rankedWithMeta = [...enrichedWithMeta]
        .sort((a, b) => {
          const dateA = a.copy.latestEpisodeDate || (a.copy.year ? `${a.copy.year}-01-01` : '0000-01-01');
          const dateB = b.copy.latestEpisodeDate || (b.copy.year ? `${b.copy.year}-01-01` : '0000-01-01');
          const aFuture = dateA > todayYmd;
          const bFuture = dateB > todayYmd;
          if (aFuture !== bFuture) return aFuture ? 1 : -1;
          if (dateB !== dateA) return dateB.localeCompare(dateA);
          if (Boolean(b.copy.airingNow) !== Boolean(a.copy.airingNow)) return b.copy.airingNow ? 1 : -1;
          if ((b.copy.voteAverage || 0) !== (a.copy.voteAverage || 0)) {
            return (b.copy.voteAverage || 0) - (a.copy.voteAverage || 0);
          }
          return a.addonRank - b.addonRank;
        })
        .map(e => ({
          item: {
            ...e.copy,
            rankReason: e.copy.airingNow ? `recent episode (${e.copy.latestEpisodeDate || 'airing'})` : `addon order #${e.addonRank}`
          },
          showType: e.showType
        }));
    } else if (mode === 'top') {
      // Top Rated stays strictly by rating (NEVER boosted)
      rankedWithMeta = [...enrichedWithMeta]
        .sort((a, b) => {
          if (b.copy.voteAverage !== a.copy.voteAverage) return b.copy.voteAverage - a.copy.voteAverage;
          return a.addonRank - b.addonRank;
        })
        .map(e => ({
          item: {
            ...e.copy,
            rankReason: `addon order #${e.addonRank} (rating ${e.copy.voteAverage || 0})`
          },
          showType: e.showType
        }));
    } else {
      rankedWithMeta = enrichedWithMeta.map(e => ({
        item: {
          ...e.copy,
          rankReason: e.copy.airingNow ? `search match (airing)` : `addon order #${e.addonRank}`
        },
        showType: e.showType
      }));
    }

    const sliced = typeof limit === 'number' ? rankedWithMeta.slice(0, limit) : rankedWithMeta;
    const finalItems = sliced.map(s => s.item);

    // Step 4: Record into Settings -> Debug snapshot registry
    const debugItems: DebugRowItemEntry[] = sliced.map((entry, i) => ({
      rank: i + 1,
      title: entry.item.title,
      mediaType: entry.item.mediaType,
      showType: entry.showType,
      imdbId: entry.item.imdbId,
      tvmazeId: entry.item.tvmazeId,
      airingNow: Boolean(entry.item.airingNow),
      latestSeason: entry.item.latestSeason,
      latestEpisodeDate: entry.item.latestEpisodeDate,
      rankReason: entry.item.rankReason || `addon order #${entry.item.addonRank || i + 1}`,
      addonRank: entry.item.addonRank,
      hasSeasonInTitle: titleContainsSeason(entry.item.title)
    }));

    this.debugSnapshots.set(rowKey, {
      rowKey,
      label,
      mode,
      updatedAt: new Date().toISOString(),
      totalItems: debugItems.length,
      boostedCount: debugItems.filter(x => x.rankReason.startsWith('boosted:')).length,
      seasonFlagCount: debugItems.filter(x => x.hasSeasonInTitle).length,
      items: debugItems
    });

    return finalItems;
  }

  getTvmazeAnimeMatchedImdbs(): Set<string> {
    const matched = new Set<string>();
    for (const show of this.tvmazeByImdb.values()) {
      if (!show.imdbId) continue;
      const isAnimeGenre = show.genres.some(g => g.toLowerCase() === 'anime');
      if (isAnimeGenre) matched.add(show.imdbId);
    }
    for (const snap of this.debugSnapshots.values()) {
      if (!snap.rowKey.startsWith('anime') && !snap.rowKey.includes('crunchyroll')) continue;
      for (const item of snap.items) {
        if (item.imdbId && this.tvmazeByImdb.has(item.imdbId)) {
          matched.add(item.imdbId);
        }
      }
    }
    return matched;
  }

  getDebugReport(): {
    windowDate: string;
    tvmazeAiringShowCount: number;
    tvmazeImdbMatchedCount: number;
    tvmazeAnimeMatchedCount: number;
    totalSeasonTitleViolations: number;
    rows: DebugRowSnapshot[];
  } {
    const rows = Array.from(this.debugSnapshots.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
    const totalSeasonTitleViolations = rows.reduce((sum, r) => sum + r.seasonFlagCount, 0);
    return {
      windowDate: this.tvmazeWindowDate || formatDateYmd(new Date()),
      tvmazeAiringShowCount: this.tvmazeById.size,
      tvmazeImdbMatchedCount: this.tvmazeByImdb.size,
      tvmazeAnimeMatchedCount: this.getTvmazeAnimeMatchedImdbs().size,
      totalSeasonTitleViolations,
      rows
    };
  }
}

export const airingEngine = new AiringEngine();
