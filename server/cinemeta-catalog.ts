import { NormalizedMedia, NormalizedMediaStub, SeasonInfo, EpisodeInfo } from './types.js';
import { airingEngine, extractShowTitleAndSeason } from './airing-engine.js';
import { animeIdMapper } from './anime-id-mapper.js';
import { addonService, XPERIENCE_ADDON_ID, resolveXperienceOrPictoriumPoster } from './addons.js';

const TVMAZE_BASE = 'https://api.tvmaze.com';

function getFinalMetaBase(): string {
  return addonService.getFinalMetaBaseUrl();
}

const catalogCache = new Map<string, { items: NormalizedMediaStub[]; expiry: number }>();
const metaCache = new Map<string, { data: any; expiry: number }>();
const CATALOG_TTL = 1000 * 60 * 15; // 15 minutes
const META_TTL = 1000 * 60 * 30; // 30 minutes

async function fetchJson(url: string, timeoutMs = 8000): Promise<any> {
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

function stripHtml(html?: string | null): string {
  if (!html) return '';
  return html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

function parseYear(val: unknown): number | undefined {
  const m = String(val || '').match(/\b(19\d{2}|20\d{2})\b/);
  return m ? parseInt(m[1], 10) : undefined;
}

function normalizeCinemetaStub(m: any, mediaType: 'movie' | 'tv'): NormalizedMediaStub | null {
  const rawTitle = String(m?.name || m?.title || '').trim();
  if (!rawTitle) return null;
  const { cleanTitle, extractedSeason } = extractShowTitleAndSeason(rawTitle);

  const imdbId =
    typeof m?.imdb_id === 'string' && m.imdb_id.startsWith('tt')
      ? m.imdb_id
      : typeof m?.id === 'string' && m.id.startsWith('tt')
      ? m.id
      : undefined;

  const id = imdbId || String(m?.id || `${mediaType}-${cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
  const rating = m?.imdbRating ? parseFloat(String(m.imdbRating)) : 0;
  const voteAverage = Number.isFinite(rating) ? rating : 0;
  const year = parseYear(m?.releaseInfo || m?.year || m?.released);

  const rawPoster = typeof m?.poster === 'string' && m.poster ? m.poster : '';
  const posterUrl = resolveXperienceOrPictoriumPoster(rawPoster, mediaType, imdbId || m?.id, 'poster');
  const backdropUrl =
    (typeof m?.background === 'string' && m.background) || posterUrl;
  const logoUrl =
    typeof m?.logo === 'string' && m.logo ? m.logo : undefined;

  const releasedDate =
    typeof m?.released === 'string' && m.released.length >= 10
      ? m.released.slice(0, 10)
      : year
      ? `${year}-01-01`
      : undefined;

  return {
    id,
    imdbId,
    title: cleanTitle,
    mediaType,
    year,
    voteAverage,
    posterUrl,
    backdropUrl,
    logoUrl,
    overview: typeof m?.description === 'string' ? m.description : '',
    genres: Array.isArray(m?.genres)
      ? m.genres
      : Array.isArray(m?.genre)
      ? m.genre
      : [],
    latestSeason: extractedSeason,
    latestEpisodeDate: releasedDate
  };
}

function buildSeasonCountsFromCinemetaVideos(videos: any[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const v of videos) {
    const s = typeof v?.season === 'number' && v.season > 0 ? v.season : 0;
    if (s > 0) counts.set(s, (counts.get(s) || 0) + 1);
  }
  return counts;
}

function buildSeasonCountsFromTvmazeEpisodes(episodes: any[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const ep of episodes) {
    const s = typeof ep?.season === 'number' && ep.season > 0 ? ep.season : 0;
    if (s > 0) counts.set(s, (counts.get(s) || 0) + 1);
  }
  return counts;
}

function cinemetaVideosLookWrong(videos: any[] | undefined, tvmazeEpisodes: any[] | undefined): boolean {
  if (!Array.isArray(videos) || videos.length === 0) return true;
  const cinCounts = buildSeasonCountsFromCinemetaVideos(videos);
  if (cinCounts.size === 0) return true;

  const tvCounts = Array.isArray(tvmazeEpisodes) && tvmazeEpisodes.length > 0
    ? buildSeasonCountsFromTvmazeEpisodes(tvmazeEpisodes)
    : null;

  // Collapsed into 1 huge season (e.g. >55 episodes in S1) while TVmaze has multiple seasons
  if (cinCounts.size === 1) {
    const onlyCount = Array.from(cinCounts.values())[0];
    if (onlyCount > 55 && tvCounts && tvCounts.size > 1) {
      return true;
    }
  }

  // Absolute numbering in season 2+ (e.g. S2 starts at episode > 20 while TVmaze starts S2 at 1)
  if (cinCounts.size > 1) {
    for (const s of cinCounts.keys()) {
      if (s <= 1) continue;
      const sVids = videos.filter((v: any) => v?.season === s);
      const epNums = sVids
        .map((v: any) => Number(v?.episode ?? v?.number ?? 0))
        .filter((n: number) => Number.isFinite(n) && n > 0);
      if (epNums.length > 0 && Math.min(...epNums) > 20) {
        if (!tvCounts) return true;
        const tvSVids = (tvmazeEpisodes || []).filter((ep: any) => ep?.season === s);
        const tvMin = tvSVids.length > 0 ? Math.min(...tvSVids.map((ep: any) => Number(ep?.number || 999))) : 999;
        if (tvMin <= 5) return true;
      }
    }
  }

  return false;
}

class CinemetaCatalogService {
  async fetchCinemetaCatalog(
    addonType: 'series' | 'movie',
    catalogId: 'top' | 'imdbRating' | 'year',
    skip = 0,
    forceRefresh = false
  ): Promise<NormalizedMediaStub[]> {
    const key = `${addonType}:${catalogId}:${skip}`;
    if (!forceRefresh) {
      const cached = catalogCache.get(key);
      if (cached && Date.now() < cached.expiry) {
        return cached.items;
      }
    }

    const xperienceCat = addonType === 'series' ? 'discover_all_series' : 'discover_all_movies';
    const url = `${getFinalMetaBase()}/catalog/${addonType}/${xperienceCat}${skip > 0 ? `/skip=${skip}` : ''}.json`;
    const data = await fetchJson(url, 8000);
    const metas: any[] = Array.isArray(data?.metas) ? data.metas : [];
    const mediaType: 'movie' | 'tv' = addonType === 'series' ? 'tv' : 'movie';
    const items = metas
      .map(m => normalizeCinemetaStub(m, mediaType))
      .filter((x): x is NormalizedMediaStub => Boolean(x));

    catalogCache.set(key, { items, expiry: Date.now() + CATALOG_TTL });
    return items;
  }

  // --- SERIES (NO TMDB: Cinemeta + TVmaze airing signal) ---
  async getSeriesPopular(page = 1, forceRefresh = false, rowKey = 'series:popular', label = 'Popular Series'): Promise<NormalizedMediaStub[]> {
    const skip = Math.max(0, (page - 1) * 50);
    const raw = await this.fetchCinemetaCatalog('series', 'top', skip, forceRefresh);
    return airingEngine.enrichAndRankRow({
      rowKey,
      label,
      items: raw,
      mode: 'popular'
    });
  }

  async getSeriesRecent(page = 1, forceRefresh = false, rowKey = 'series:recent', label = 'Most Recent Series'): Promise<NormalizedMediaStub[]> {
    await airingEngine.ensureTvmazeAiringIndex(undefined, forceRefresh);
    const skip = Math.max(0, (page - 1) * 50);

    const [topRaw, yearRaw] = await Promise.all([
      this.fetchCinemetaCatalog('series', 'top', skip, forceRefresh).catch(() => []),
      this.fetchCinemetaCatalog('series', 'year', skip, forceRefresh).catch(() => [])
    ]);

    const airingStubs =
      page === 1
        ? airingEngine
            .getAllTvmazeAiringShowsWithImdb()
            .filter(s => s.weight >= 80 && s.imdbId)
            .slice(0, 30)
            .map(s => airingEngine.toStubFromTvmaze(s))
        : [];

    return airingEngine.enrichAndRankRow({
      rowKey,
      label,
      items: [...topRaw, ...yearRaw, ...airingStubs],
      mode: 'recent',
      limit: 40
    });
  }

  async getSeriesTop(page = 1, forceRefresh = false, rowKey = 'series:top', label = 'Top Rated Series'): Promise<NormalizedMediaStub[]> {
    const skip = Math.max(0, (page - 1) * 50);
    const raw = await this.fetchCinemetaCatalog('series', 'imdbRating', skip, forceRefresh);
    return airingEngine.enrichAndRankRow({
      rowKey,
      label,
      items: raw,
      mode: 'top'
    });
  }

  // --- MOVIES (NO TMDB: Cinemeta) ---
  async getMoviesPopular(page = 1, forceRefresh = false, rowKey = 'movies:popular', label = 'Popular Movies'): Promise<NormalizedMediaStub[]> {
    const skip = Math.max(0, (page - 1) * 50);
    const raw = await this.fetchCinemetaCatalog('movie', 'top', skip, forceRefresh);
    return airingEngine.enrichAndRankRow({
      rowKey,
      label,
      items: raw,
      mode: 'popular'
    });
  }

  async getMoviesRecent(page = 1, forceRefresh = false, rowKey = 'movies:recent', label = 'Most Recent Movies'): Promise<NormalizedMediaStub[]> {
    const skip = Math.max(0, (page - 1) * 50);
    const raw = await this.fetchCinemetaCatalog('movie', 'year', skip, forceRefresh);
    return airingEngine.enrichAndRankRow({
      rowKey,
      label,
      items: raw,
      mode: 'recent'
    });
  }

  async getMoviesTop(page = 1, forceRefresh = false, rowKey = 'movies:top', label = 'Top Rated Movies'): Promise<NormalizedMediaStub[]> {
    const skip = Math.max(0, (page - 1) * 50);
    const raw = await this.fetchCinemetaCatalog('movie', 'imdbRating', skip, forceRefresh);
    return airingEngine.enrichAndRankRow({
      rowKey,
      label,
      items: raw,
      mode: 'top'
    });
  }

  // --- SEARCH (Xperience final meta addon + TVmaze fallback) ---
  async search(query: string): Promise<{ results: NormalizedMediaStub[]; totalResults: number }> {
    const q = query.trim();
    if (!q) return { results: [], totalResults: 0 };

    const encoded = encodeURIComponent(q);
    const metaBase = getFinalMetaBase();
    const [xpSeries, xpMovies, xpAnime, tvmazeSearch] = await Promise.all([
      fetchJson(`${metaBase}/catalog/series/xperience.search/search=${encoded}.json`, 7000).catch(() => null),
      fetchJson(`${metaBase}/catalog/movie/xperience.search/search=${encoded}.json`, 7000).catch(() => null),
      fetchJson(`${metaBase}/catalog/series/xperience.search.anime/search=${encoded}.json`, 7000).catch(() => null),
      fetchJson(`${TVMAZE_BASE}/search/shows?q=${encoded}`, 7000).catch(() => null)
    ]);

    const combined: NormalizedMediaStub[] = [];

    if (Array.isArray(tvmazeSearch)) {
      for (const entry of tvmazeSearch.slice(0, 15)) {
        const s = entry?.show;
        if (!s || !s.name) continue;
        const { cleanTitle } = extractShowTitleAndSeason(s.name);
        const imdbId =
          typeof s.externals?.imdb === 'string' && s.externals.imdb.startsWith('tt')
            ? s.externals.imdb
            : undefined;
        const posterUrl = s.image?.original || s.image?.medium || '';
        const backdropUrl = posterUrl;
        combined.push({
          id: imdbId || `tvmaze-${s.id}`,
          imdbId,
          tvmazeId: s.id,
          title: cleanTitle,
          mediaType: 'tv',
          year: parseYear(s.premiered),
          voteAverage: typeof s.rating?.average === 'number' ? s.rating.average : 0,
          posterUrl,
          backdropUrl,
          overview: stripHtml(s.summary),
          genres: Array.isArray(s.genres) ? s.genres : [],
          showStatus: s.status
        });
      }
    }

    const sMetas: any[] = [
      ...(Array.isArray(xpSeries?.metas) ? xpSeries.metas : []),
      ...(Array.isArray(xpAnime?.metas) ? xpAnime.metas : [])
    ];
    const mMetas: any[] = Array.isArray(xpMovies?.metas) ? xpMovies.metas : [];

    for (const m of sMetas.slice(0, 20)) {
      const stub = normalizeCinemetaStub(m, 'tv');
      if (stub) combined.push(stub);
    }
    for (const m of mMetas.slice(0, 20)) {
      const stub = normalizeCinemetaStub(m, 'movie');
      if (stub) combined.push(stub);
    }

    const enriched = await airingEngine.enrichAndRankRow({
      rowKey: `search:${q.toLowerCase()}`,
      label: `Search: "${q}"`,
      items: combined,
      mode: 'search'
    });

    return { results: enriched, totalResults: enriched.length };
  }

  // --- FULL DETAILS & SEASONS VIA XPERIENCE FINAL META ADDON + TVMAZE EPISODE FALLBACK ---
  async fetchCinemetaMeta(type: 'movie' | 'tv', rawId: string): Promise<any | null> {
    const addonType = type === 'tv' ? 'series' : 'movie';
    const key = `xperience:v7:${addonType}:${rawId}`;
    const cached = metaCache.get(key);
    if (cached && Date.now() < cached.expiry) return cached.data;

    try {
      const data = await fetchJson(`${getFinalMetaBase()}/meta/${addonType}/${encodeURIComponent(rawId)}.json`, 8000);
      if (data?.meta) {
        data.meta.poster = resolveXperienceOrPictoriumPoster(
          data.meta.poster,
          type,
          data.meta.imdb_id || data.meta.id || rawId,
          'poster'
        );
        metaCache.set(key, { data: data.meta, expiry: Date.now() + META_TTL });
        return data.meta;
      }
    } catch {
      return null;
    }
    return null;
  }

  async fetchScplusOrAddonMeta(type: 'movie' | 'tv', rawId: string): Promise<any | null> {
    const addonType = type === 'tv' ? 'series' : 'movie';
    const key = `addonmeta:${addonType}:${rawId}`;
    const cached = metaCache.get(key);
    if (cached && Date.now() < cached.expiry) return cached.data;

    const installed = addonService.getInstalledAddons().filter(a => a.enabled);
    const prioritized = [...installed].sort((a, b) => {
      const aScore = a.id === XPERIENCE_ADDON_ID || a.manifestUrl.includes('xperience-app.com') ? 0 : 1;
      const bScore = b.id === XPERIENCE_ADDON_ID || b.manifestUrl.includes('xperience-app.com') ? 0 : 1;
      return aScore - bScore;
    });

    for (const addon of prioritized) {
      const resources: any[] = Array.isArray(addon.manifest?.resources) ? addon.manifest.resources : [];
      const hasMeta = resources.some(r => r === 'meta' || (r && r.name === 'meta'));
      if (!hasMeta) continue;
      const baseUrl = addon.manifestUrl.replace(/\/manifest\.json.*$/, '');
      try {
        const data = await fetchJson(`${baseUrl}/meta/${addonType}/${encodeURIComponent(rawId)}.json`, 6500);
        if (data?.meta) {
          metaCache.set(key, { data: data.meta, expiry: Date.now() + META_TTL });
          return data.meta;
        }
      } catch {
        // Continue
      }
    }
    return null;
  }

  async getDetailsByImdbOrTvmaze(
    mediaType: 'movie' | 'tv',
    rawId: string
  ): Promise<NormalizedMedia | null> {
    const isImdb = rawId.startsWith('tt');
    const isTvmaze = rawId.startsWith('tvmaze-');
    const isTvdb = rawId.startsWith('tvdb-') || rawId.startsWith('tvdb:');
    const isTmdbPrefixed = rawId.startsWith('tmdb:');
    const isAnimePrefixed =
      rawId.startsWith('kitsu:') ||
      rawId.startsWith('mal:') ||
      rawId.startsWith('anilist:') ||
      rawId.startsWith('anidb:');

    let imdbId = isImdb ? rawId : undefined;
    let tvmazeId = isTvmaze ? parseInt(rawId.replace('tvmaze-', ''), 10) : undefined;
    let tvdbId = isTvdb ? parseInt(rawId.replace(/^tvdb[-:]/, ''), 10) : undefined;
    let directMeta: any = null;

    if (!isImdb && !isTvmaze && !isTvdb && !isTmdbPrefixed && !isAnimePrefixed) {
      const numericMatch = rawId.match(/^(\d+)$/) || rawId.match(/^tmdb-(movie|tv)-(\d+)$/i);
      const numericId = numericMatch ? parseInt(numericMatch[2] || numericMatch[1], 10) : undefined;

      if (numericId !== undefined) {
        directMeta = await this.fetchCinemetaMeta(mediaType, `tmdb:${numericId}`);
        if (!directMeta) {
          directMeta = await this.fetchCinemetaMeta(mediaType, String(numericId));
        }
        if (!directMeta) {
          const resolvedImdb = await animeIdMapper.resolveImdbByTvdb(numericId).catch(() => null) || await animeIdMapper.resolveImdbByTmdb(numericId).catch(() => null);
          if (resolvedImdb) imdbId = resolvedImdb;
        }
      } else {
        directMeta = await this.fetchCinemetaMeta(mediaType, rawId);
      }
      if (typeof directMeta?.imdb_id === 'string' && directMeta.imdb_id.startsWith('tt')) {
        imdbId = directMeta.imdb_id;
      }
    }

    if (isTvdb && tvdbId && Number.isFinite(tvdbId)) {
      directMeta = await this.fetchCinemetaMeta(mediaType, `tvdb:${tvdbId}`);
      if (typeof directMeta?.imdb_id === 'string' && directMeta.imdb_id.startsWith('tt')) {
        imdbId = directMeta.imdb_id;
      } else {
        imdbId = await animeIdMapper.resolveImdbByTvdb(tvdbId);
      }
    }

    if (isTmdbPrefixed || isAnimePrefixed) {
      directMeta = await this.fetchCinemetaMeta(mediaType, rawId);
      if (typeof directMeta?.imdb_id === 'string' && directMeta.imdb_id.startsWith('tt')) {
        imdbId = directMeta.imdb_id;
      } else if (isTmdbPrefixed) {
        const tmdbNum = parseInt(rawId.slice('tmdb:'.length), 10);
        if (Number.isFinite(tmdbNum)) {
          imdbId = await animeIdMapper.resolveImdbByTmdb(tmdbNum);
        }
      }
    }

    const [xpMeta, tvData] = await Promise.all([
      directMeta
        ? Promise.resolve(directMeta)
        : imdbId
        ? this.fetchCinemetaMeta(mediaType, imdbId)
        : Promise.resolve(null),
      mediaType === 'tv'
        ? airingEngine.lookupShowWithEpisodes({ imdbId, tvmazeId })
        : Promise.resolve(null)
    ]);

    if (!imdbId && tvData?.show?.externals?.imdb) {
      imdbId = tvData.show.externals.imdb;
    }
    if (!tvmazeId && tvData?.show?.id) {
      tvmazeId = tvData.show.id;
    }
    if (!tvdbId && imdbId) {
      tvdbId = await animeIdMapper.getTvdbForImdb(imdbId);
    }

    const finalCinMeta = xpMeta || (imdbId ? await this.fetchCinemetaMeta(mediaType, imdbId) : null);
    if (!finalCinMeta && !tvData?.show) return null;

    const rawName = String(finalCinMeta?.name || tvData?.show?.name || 'Untitled');
    const { cleanTitle } = extractShowTitleAndSeason(rawName);

    const ratingFromCin = finalCinMeta?.imdbRating ? parseFloat(String(finalCinMeta.imdbRating)) : 0;
    const ratingFromTv = typeof tvData?.show?.rating?.average === 'number' ? tvData.show.rating.average : 0;
    const voteAverage = Number.isFinite(ratingFromCin) && ratingFromCin > 0 ? ratingFromCin : ratingFromTv;

    const posterUrl =
      finalCinMeta?.poster ||
      tvData?.show?.image?.original ||
      tvData?.show?.image?.medium ||
      '';
    const backdropUrl =
      finalCinMeta?.background || posterUrl;
    const logoUrl =
      typeof finalCinMeta?.logo === 'string' && finalCinMeta.logo ? finalCinMeta.logo : undefined;

    // Seasons come from Cinemeta videos FIRST; fall back to TVmaze episodes only if missing or broken (1 huge season or absolute numbering)
    const cinVideos: any[] = Array.isArray(finalCinMeta?.videos) ? finalCinMeta.videos : [];
    const useTvmazeSeasons = cinemetaVideosLookWrong(cinVideos, tvData?.episodes);
    const seasonMap = useTvmazeSeasons && tvData?.episodes?.length
      ? buildSeasonCountsFromTvmazeEpisodes(tvData.episodes)
      : buildSeasonCountsFromCinemetaVideos(cinVideos);

    const seasons = Array.from(seasonMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([seasonNumber, episodeCount]) => ({
        seasonNumber,
        name: `Season ${seasonNumber}`,
        episodeCount
      }));

    await airingEngine.ensureTvmazeAiringIndex();
    const indexMatch =
      (imdbId ? airingEngine.getTvmazeMatchByImdb(imdbId) : undefined) ||
      (tvmazeId ? airingEngine.getTvmazeMatchById(tvmazeId) : undefined);

    const airingNow = Boolean(indexMatch?.airingNow || tvData?.airingNow);
    const latestSeason =
      indexMatch?.latestSeason ||
      tvData?.latestSeason ||
      (seasons.length > 0 ? seasons[seasons.length - 1].seasonNumber : 1);
    const latestEpisodeDate = indexMatch?.latestEpisodeDate || tvData?.latestEpisodeDate;
    const status = finalCinMeta?.status || tvData?.show?.status || (airingNow ? 'Running' : undefined);

    const runtimeStr = String(finalCinMeta?.runtime || tvData?.show?.averageRuntime || tvData?.show?.runtime || '');
    const runtimeMatch = runtimeStr.match(/\d+/);
    const runtime = runtimeMatch ? parseInt(runtimeMatch[0], 10) : undefined;

    return {
      id: imdbId || (tvdbId ? `tvdb-${tvdbId}` : `tvmaze-${tvmazeId}`),
      imdbId,
      tvdbId,
      tvmazeId,
      title: cleanTitle,
      mediaType,
      overview: finalCinMeta?.description || stripHtml(tvData?.show?.summary) || '',
      releaseDate: finalCinMeta?.released || tvData?.show?.premiered || finalCinMeta?.releaseInfo,
      year: parseYear(finalCinMeta?.releaseInfo || finalCinMeta?.year || tvData?.show?.premiered),
      runtime,
      genres: Array.isArray(finalCinMeta?.genres)
        ? finalCinMeta.genres
        : Array.isArray(tvData?.show?.genres)
        ? tvData.show.genres
        : [],
      voteAverage,
      voteCount: 0,
      posterUrl,
      backdropUrl,
      logoUrl,
      status,
      numberOfSeasons: seasons.length || undefined,
      numberOfEpisodes: seasons.reduce((sum, s) => sum + s.episodeCount, 0) || undefined,
      seasons: seasons.length > 0 ? seasons : undefined,
      airingNow,
      latestSeason,
      latestEpisodeDate,
      showStatus: status,
      cast: Array.isArray(finalCinMeta?.cast)
        ? finalCinMeta.cast.slice(0, 10).map((name: string, idx: number) => ({
            id: idx + 1,
            name,
            character: ''
          }))
        : []
    };
  }

  async getSeasonByImdbOrTvmaze(rawId: string, seasonNumber: number): Promise<SeasonInfo | null> {
    const isImdb = rawId.startsWith('tt');
    const isTvmaze = rawId.startsWith('tvmaze-');
    const isTvdb = rawId.startsWith('tvdb-') || rawId.startsWith('tvdb:');
    const isTmdbPrefixed = rawId.startsWith('tmdb:');
    const isAnimePrefixed =
      rawId.startsWith('kitsu:') ||
      rawId.startsWith('mal:') ||
      rawId.startsWith('anilist:') ||
      rawId.startsWith('anidb:');
    if (!isImdb && !isTvmaze && !isTvdb && !isTmdbPrefixed && !isAnimePrefixed) return null;

    let imdbId = isImdb ? rawId : undefined;
    const tvmazeId = isTvmaze ? parseInt(rawId.replace('tvmaze-', ''), 10) : undefined;
    let directMeta: any = null;

    if (isTvdb) {
      const tvdbId = parseInt(rawId.replace(/^tvdb[-:]/, ''), 10);
      if (Number.isFinite(tvdbId)) {
        directMeta = await this.fetchCinemetaMeta('tv', `tvdb:${tvdbId}`);
        if (typeof directMeta?.imdb_id === 'string' && directMeta.imdb_id.startsWith('tt')) {
          imdbId = directMeta.imdb_id;
        } else {
          imdbId = await animeIdMapper.resolveImdbByTvdb(tvdbId);
        }
      }
    } else if (isTmdbPrefixed || isAnimePrefixed) {
      directMeta = await this.fetchCinemetaMeta('tv', rawId);
      if (typeof directMeta?.imdb_id === 'string' && directMeta.imdb_id.startsWith('tt')) {
        imdbId = directMeta.imdb_id;
      } else if (isTmdbPrefixed) {
        const tmdbNum = parseInt(rawId.slice('tmdb:'.length), 10);
        if (Number.isFinite(tmdbNum)) {
          imdbId = await animeIdMapper.resolveImdbByTmdb(tmdbNum);
        }
      }
    }

    const [xpMeta, tvData] = await Promise.all([
      directMeta
        ? Promise.resolve(directMeta)
        : imdbId
        ? this.fetchCinemetaMeta('tv', imdbId)
        : Promise.resolve(null),
      airingEngine.lookupShowWithEpisodes({ imdbId, tvmazeId })
    ]);

    const finalMeta = xpMeta || directMeta;
    const seriesIdStr = imdbId || (tvmazeId ? `tvmaze-${tvmazeId}` : String(rawId));
    const cinVideos: any[] = Array.isArray(finalMeta?.videos) ? finalMeta.videos : [];
    const shouldPreferTvmaze = cinemetaVideosLookWrong(cinVideos, tvData?.episodes);

    const buildFromCinemeta = (): EpisodeInfo[] => {
      const out: EpisodeInfo[] = [];
      const seasonVids = cinVideos
        .filter((v: any) => v.season === seasonNumber)
        .sort((a: any, b: any) => Number(a?.episode ?? a?.number ?? 0) - Number(b?.episode ?? b?.number ?? 0));
      for (const v of seasonVids) {
        const epNum = v.episode || v.number || out.length + 1;
        out.push({
          id: `${seriesIdStr}-s${seasonNumber}e${epNum}`,
          seriesId: seriesIdStr,
          episodeNumber: epNum,
          seasonNumber,
          title: v.name || v.title || `Episode ${epNum}`,
          overview: v.overview || v.description || '',
          stillUrl: v.thumbnail || '',
          airDate: typeof v.released === 'string' ? v.released.slice(0, 10) : undefined,
          voteAverage: 0
        });
      }
      return out;
    };

    const buildFromTvmaze = (): EpisodeInfo[] => {
      const out: EpisodeInfo[] = [];
      if (!tvData?.episodes || tvData.episodes.length === 0) return out;
      const seasonEps = tvData.episodes.filter((ep: any) => ep.season === seasonNumber);
      for (const ep of seasonEps) {
        const epNum = ep.number || out.length + 1;
        out.push({
          id: `${seriesIdStr}-s${seasonNumber}e${epNum}`,
          seriesId: seriesIdStr,
          episodeNumber: epNum,
          seasonNumber,
          title: ep.name || `Episode ${epNum}`,
          overview: stripHtml(ep.summary),
          stillUrl: ep.image?.original || ep.image?.medium || '',
          airDate: ep.airdate || undefined,
          runtime: ep.runtime || undefined,
          voteAverage: typeof ep.rating?.average === 'number' ? ep.rating.average : 0
        });
      }
      return out;
    };

    let episodes: EpisodeInfo[] = [];
    if (!shouldPreferTvmaze) {
      episodes = buildFromCinemeta();
      if (episodes.length === 0) {
        episodes = buildFromTvmaze();
      }
    } else {
      episodes = buildFromTvmaze();
      if (episodes.length === 0) {
        episodes = buildFromCinemeta();
      }
    }

    if (episodes.length === 0) return null;

    return {
      seasonNumber,
      name: `Season ${seasonNumber}`,
      overview: '',
      posterUrl: finalMeta?.poster || tvData?.show?.image?.medium || '',
      episodeCount: episodes.length,
      episodes
    };
  }
}

export const cinemetaCatalog = new CinemetaCatalogService();

