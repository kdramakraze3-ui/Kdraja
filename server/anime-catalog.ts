import { addonService } from './addons.js';
import { airingEngine, extractShowTitleAndSeason, titleContainsSeason } from './airing-engine.js';
import { animeIdMapper } from './anime-id-mapper.js';
import { cinemetaCatalog } from './cinemeta-catalog.js';
import { db } from './db.js';
import { mdblist } from './mdblist.js';
import { mdblistAutoSelect } from './mdblist-auto-select.js';
import { tmdb } from './tmdb.js';
import { MdbListRejectedCandidate, MdbListScoreBreakdown, NormalizedMediaStub } from './types.js';

import { EXPANDED_ANIME_GENRE_LIST, buildTmdbDiscoverParamsForGenre, extractExpandedGenres } from './genre-taxonomy.js';
import { anilistAnime, AniListAnimeBucket } from './anilist-anime.js';

export const ANIME_CACHE_VERSION = 'v5';
export const ANIME_ROW_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export type AnimeRowKey =
  | 'popular'
  | 'top'
  | 'recent'
  | 'airing'
  | `genre:${string}`;

export const ANIME_GENRE_ROWS = EXPANDED_ANIME_GENRE_LIST;

export interface AnimeRowResult {
  rowKey: string;
  title: string;
  source: 'tmdb' | 'tvdb' | 'mdblist' | 'scplus' | 'kitsu' | 'tvmaze';
  url: string;
  items: NormalizedMediaStub[];
  fetchedAt: string;
  cached: boolean;
  totalBeforeFilter: number;
  droppedUnresolved: number;
  droppedReasons: string[];
  listId?: number;
  listName?: string;
  selectionMode?: 'auto' | 'manual';
  score?: number;
  scoreBreakdown?: MdbListScoreBreakdown;
  selectionReason?: string;
  rejectedCandidates?: MdbListRejectedCandidate[];
}

export interface ScplusRuntimeInfo {
  addonId: string;
  manifestUrl: string;
  baseUrl: string;
  hasMeta: boolean;
  metaTypes: string[];
  metaIdPrefixes: string[];
  crunchyrollCatalogs: Array<{ id: string; type: string; name: string }>;
}

const rowCache = new Map<string, { data: AnimeRowResult; expiry: number }>();
const inFlightRows = new Map<string, Promise<AnimeRowResult>>();
let scplusManifestCache: { info: ScplusRuntimeInfo | null; expiry: number } | null = null;

async function fetchJson(url: string, timeoutMs = 9000): Promise<any> {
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

function parseYear(val: unknown): number | undefined {
  const m = String(val || '').match(/\b(19\d{2}|20\d{2})\b/);
  return m ? parseInt(m[1], 10) : undefined;
}

class AnimeCatalogService {
  /**
   * Reads the configured scplus (or streaming-catalogs / crunchyroll) manifest at runtime
   * to detect any Crunchyroll / anime catalogs AND /meta capabilities (for tmdb: IDs).
   */
  async inspectScplusManifest(forceRefresh = false): Promise<ScplusRuntimeInfo | null> {
    if (!forceRefresh && scplusManifestCache && Date.now() < scplusManifestCache.expiry) {
      return scplusManifestCache.info;
    }

    const installed = addonService.getInstalledAddons().filter(a => a.enabled);
    const scplusCandidates = installed.filter(a => {
      const id = (a.id || '').toLowerCase();
      const name = (a.manifest?.name || '').toLowerCase();
      const url = (a.manifestUrl || '').toLowerCase();
      return (
        id.includes('scplus') ||
        id.includes('netflix-catalog') ||
        name.includes('streaming catalogs') ||
        url.includes('scplus') ||
        url.includes('netflix-catalog')
      );
    });

    for (const addon of scplusCandidates) {
      const baseUrl = addon.manifestUrl.replace(/\/manifest\.json.*$/, '');
      try {
        const liveManifest = await fetchJson(addon.manifestUrl, 6000).catch(() => addon.manifest);
        const catalogs: any[] = Array.isArray(liveManifest?.catalogs) ? liveManifest.catalogs : [];
        const crunchyrollCatalogs = catalogs
          .filter(c => {
            const cid = String(c?.id || '').toLowerCase();
            const cname = String(c?.name || '').toLowerCase();
            return (
              cid.includes('crunchy') ||
              cid === 'cru' ||
              cid.startsWith('provider_cru') ||
              cname.includes('crunchyroll') ||
              cid.includes('anime') ||
              cname.includes('anime')
            );
          })
          .map(c => ({
            id: String(c.id),
            type: String(c.type || 'series'),
            name: String(c.name || c.id)
          }));

        const resources: any[] = Array.isArray(liveManifest?.resources) ? liveManifest.resources : [];
        let hasMeta = false;
        const metaTypes: string[] = [];
        const metaIdPrefixes: string[] = Array.isArray(liveManifest?.idPrefixes)
          ? [...liveManifest.idPrefixes]
          : [];

        for (const r of resources) {
          if (r === 'meta') {
            hasMeta = true;
          } else if (r && typeof r === 'object' && r.name === 'meta') {
            hasMeta = true;
            if (Array.isArray(r.types)) metaTypes.push(...r.types);
            if (Array.isArray(r.idPrefixes)) metaIdPrefixes.push(...r.idPrefixes);
          }
        }

        const info: ScplusRuntimeInfo = {
          addonId: addon.id,
          manifestUrl: addon.manifestUrl,
          baseUrl,
          hasMeta,
          metaTypes: metaTypes.length > 0 ? metaTypes : Array.isArray(liveManifest?.types) ? liveManifest.types : ['movie', 'series'],
          metaIdPrefixes,
          crunchyrollCatalogs
        };

        scplusManifestCache = { info, expiry: Date.now() + ANIME_ROW_CACHE_TTL_MS };
        return info;
      } catch {
        // Check next candidate
      }
    }

    scplusManifestCache = { info: null, expiry: Date.now() + 15 * 60 * 1000 };
    return null;
  }

  /**
   * Reads /meta/{type}/{id}.json from Xperience (final meta addon) or any other enabled meta addon
   */
  async fetchScplusMeta(mediaType: 'movie' | 'tv', rawId: string): Promise<any | null> {
    const addonType = mediaType === 'tv' ? 'series' : 'movie';
    const xperienceMeta = await cinemetaCatalog.fetchCinemetaMeta(mediaType, rawId);
    if (xperienceMeta) return xperienceMeta;

    const installed = addonService.getInstalledAddons().filter(a => a.enabled);
    for (const addon of installed) {
      const resources: any[] = Array.isArray(addon.manifest?.resources) ? addon.manifest.resources : [];
      const hasMeta = resources.some(r => r === 'meta' || (r && r.name === 'meta'));
      if (!hasMeta) continue;
      const prefixes = addon.manifest?.idPrefixes || [];
      const prefixWanted = rawId.includes(':') ? rawId.split(':')[0] : rawId.slice(0, 2);
      if (
        prefixes.length > 0 &&
        !prefixes.some(p => p.replace(':', '') === prefixWanted.replace(':', ''))
      ) {
        continue;
      }
      const baseUrl = addon.manifestUrl.replace(/\/manifest\.json.*$/, '');
      try {
        const data = await fetchJson(`${baseUrl}/meta/${addonType}/${encodeURIComponent(rawId)}.json`, 6000);
        if (data?.meta) return data.meta;
      } catch {
        // Ignore
      }
    }
    return null;
  }

  private getKitsuBaseUrl(): string | null {
    const installed = addonService
      .getInstalledAddons()
      .find(a => a.enabled && (a.id === 'community.anime-kitsu' || a.manifestUrl.includes('anime-kitsu')));
    return installed ? installed.manifestUrl.replace(/\/manifest\.json.*$/, '') : null;
  }

  /**
   * Resolves raw addon metas (from scplus Crunchyroll or Kitsu catalog) to canonical IMDb "tt" show stubs.
   * Items lacking an IMDb ID attempt Fribb resolution by tvdb / kitsu / mal / tmdb; unresolvable items are dropped & logged.
   */
  private async resolveAddonMetasToCanonicalShows(
    metas: any[],
    sourceLabel: string
  ): Promise<{
    stubs: NormalizedMediaStub[];
    totalBeforeFilter: number;
    droppedUnresolved: number;
    droppedReasons: string[];
  }> {
    await animeIdMapper.ensureLoaded();
    const stubs: NormalizedMediaStub[] = [];
    const seenImdb = new Set<string>();
    const droppedReasons: string[] = [];
    let droppedUnresolved = 0;

    for (const m of metas) {
      const rawTitle = String(m?.name || m?.title || '').trim();
      if (!rawTitle) continue;
      const { cleanTitle, extractedSeason } = extractShowTitleAndSeason(rawTitle);

      let imdbId: string | undefined =
        typeof m?.imdb_id === 'string' && m.imdb_id.startsWith('tt')
          ? m.imdb_id
          : typeof m?.id === 'string' && m.id.startsWith('tt')
          ? m.id
          : undefined;

      const rawIdStr = String(m?.id || '');
      let tvdbId: number | undefined = typeof m?.tvdb_id === 'number' ? m.tvdb_id : undefined;

      if (!imdbId && rawIdStr.startsWith('kitsu:')) {
        const kitsuNum = parseInt(rawIdStr.slice('kitsu:'.length), 10);
        imdbId = await animeIdMapper.resolveImdbByKitsu(kitsuNum);
      } else if (!imdbId && rawIdStr.startsWith('mal:')) {
        const malNum = parseInt(rawIdStr.slice('mal:'.length), 10);
        imdbId = await animeIdMapper.resolveImdbByMal(malNum);
      } else if (!imdbId && rawIdStr.startsWith('tvdb:')) {
        const tvdbNum = parseInt(rawIdStr.slice('tvdb:'.length), 10);
        tvdbId = Number.isFinite(tvdbNum) ? tvdbNum : tvdbId;
        imdbId = await animeIdMapper.resolveImdbByTvdb(tvdbNum);
      } else if (!imdbId && rawIdStr.startsWith('tmdb:')) {
        const tmdbNum = parseInt(rawIdStr.slice('tmdb:'.length), 10);
        imdbId = await animeIdMapper.resolveImdbByTmdb(tmdbNum);
      }

      if (!imdbId && tvdbId) {
        imdbId = await animeIdMapper.resolveImdbByTvdb(tvdbId);
      }

      if (!imdbId) {
        droppedUnresolved++;
        const reason = `[${sourceLabel}] Dropped "${cleanTitle}" (${rawIdStr || 'no id'}): no IMDb ID found in Fribb`;
        droppedReasons.push(reason);
        console.warn(reason);
        continue;
      }

      if (seenImdb.has(imdbId)) continue;
      seenImdb.add(imdbId);

      if (!tvdbId) {
        tvdbId = await animeIdMapper.getTvdbForImdb(imdbId);
      }

      const year = parseYear(m?.releaseInfo || m?.year || m?.released);
      const parsedRating = m?.imdbRating ? parseFloat(String(m.imdbRating)) : 0;
      const voteAverage = Number.isFinite(parsedRating) ? parsedRating : 0;

      stubs.push({
        id: imdbId,
        imdbId,
        tvdbId,
        title: cleanTitle,
        mediaType: 'tv',
        year,
        voteAverage,
        posterUrl: typeof m?.poster === 'string' && m.poster ? m.poster : '',
        backdropUrl:
          (typeof m?.background === 'string' && m.background) ||
          (typeof m?.poster === 'string' && m.poster ? m.poster : ''),
        logoUrl: typeof m?.logo === 'string' && m.logo ? m.logo : undefined,
        overview: typeof m?.description === 'string' ? m.description : '',
        genres: Array.isArray(m?.genres)
          ? m.genres
          : Array.isArray(m?.genre)
          ? m.genre
          : ['Animation'],
        latestSeason: extractedSeason || 1,
        latestEpisodeDate:
          typeof m?.released === 'string' && m.released.length >= 10
            ? m.released.slice(0, 10)
            : year
            ? `${year}-01-01`
            : undefined
      });
    }

    return {
      stubs,
      totalBeforeFilter: metas.length,
      droppedUnresolved,
      droppedReasons
    };
  }

  /**
   * Enriches normalized anime stubs with canonical Cinemeta metadata (title without Season N, poster, backdrop, logo, IMDb rating, description, genres).
   */
  private async enrichStubsFromCinemeta(stubs: NormalizedMediaStub[], maxItems = 24): Promise<NormalizedMediaStub[]> {
    const targets = stubs.slice(0, maxItems);
    const CONCURRENCY = 6;
    for (let i = 0; i < targets.length; i += CONCURRENCY) {
      const batch = targets.slice(i, i + CONCURRENCY);
      await Promise.allSettled(
        batch.map(async stub => {
          if (!stub.imdbId) return;
          let meta = await cinemetaCatalog.fetchCinemetaMeta('tv', stub.imdbId);
          let resolvedType: 'tv' | 'movie' = 'tv';
          if (!meta) {
            meta = await cinemetaCatalog.fetchCinemetaMeta('movie', stub.imdbId);
            if (meta) resolvedType = 'movie';
          }
          if (!meta) return;

          stub.mediaType = resolvedType;
          if (typeof meta.name === 'string' && meta.name.trim()) {
            const { cleanTitle } = extractShowTitleAndSeason(meta.name.trim());
            if (cleanTitle && !titleContainsSeason(cleanTitle)) {
              stub.title = cleanTitle;
            }
          }
          if (typeof meta.poster === 'string' && meta.poster) stub.posterUrl = meta.poster;
          if (typeof meta.background === 'string' && meta.background) stub.backdropUrl = meta.background;
          if (typeof meta.logo === 'string' && meta.logo) stub.logoUrl = meta.logo;
          if (typeof meta.description === 'string' && meta.description.trim()) {
            stub.overview = meta.description.trim();
          }
          if (Array.isArray(meta.genres) && meta.genres.length > 0) {
            stub.genres = meta.genres;
          }
          if (meta.imdbRating) {
            const r = parseFloat(String(meta.imdbRating));
            if (Number.isFinite(r) && r > 0) stub.voteAverage = r;
          }
          const y = parseYear(meta.releaseInfo || meta.year);
          if (y) stub.year = y;
        })
      );
    }

    // Deduplicate again in case two sequel entries mapped onto the exact same canonical IMDb ID or title
    const deduped: NormalizedMediaStub[] = [];
    const seen = new Set<string>();
    for (const s of stubs) {
      const key = s.imdbId || s.id;
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(s);
    }
    return deduped;
  }

  /**
   * Builds one specific anime row using Source A (MDBList configured via Settings),
   * Source B (scplus Crunchyroll / anime catalog if present in manifest at runtime),
   * TVmaze for Airing Now (-14d..+7d matched by IMDb), or installed Kitsu catalog mapped via Fribb + Cinemeta.
   */
  async getAnimeRow(rowKey: AnimeRowKey, forceRefresh = false): Promise<AnimeRowResult> {
    const cacheKey = `anime:${ANIME_CACHE_VERSION}:${rowKey}`;
    if (!forceRefresh) {
      const cached = rowCache.get(cacheKey);
      if (cached && Date.now() < cached.expiry) {
        return { ...cached.data, cached: true };
      }
    }

    const inflight = inFlightRows.get(cacheKey);
    if (inflight) return inflight;

    const loader = this._loadAnimeRow(rowKey, forceRefresh).finally(() => {
      inFlightRows.delete(cacheKey);
    });
    inFlightRows.set(cacheKey, loader);
    return loader;
  }

  private async _loadAnimeRow(rowKey: AnimeRowKey, forceRefresh: boolean): Promise<AnimeRowResult> {
    const cacheKey = `anime:${ANIME_CACHE_VERSION}:${rowKey}`;
    const isGenre = rowKey.startsWith('genre:');
    const genreName = isGenre ? rowKey.slice('genre:'.length) : '';
    const title =
      rowKey === 'popular'
        ? 'Popular Anime'
        : rowKey === 'top'
        ? 'Top Rated Anime'
        : rowKey === 'recent'
        ? 'Most Recent Anime'
        : rowKey === 'airing'
        ? 'Airing Now'
        : `${genreName} Anime`;

    let candidateItems: NormalizedMediaStub[] = [];
    let source: 'tmdb' | 'tvdb' | 'mdblist' | 'scplus' | 'kitsu' | 'tvmaze' = 'tmdb';
    let url = '';
    let totalBeforeFilter = 0;
    let droppedUnresolved = 0;
    let droppedReasons: string[] = [];
    let selectedListId: number | undefined;
    let selectedListName: string | undefined;
    let selectionMode: 'auto' | 'manual' | undefined;
    let selectionScore: number | undefined;
    let scoreBreakdown: MdbListScoreBreakdown | undefined;
    let selectionReason: string | undefined;
    let rejectedCandidates: MdbListRejectedCandidate[] | undefined;

    // 0. PRIMARY PROVIDER: AniList GraphQL + Fribb + TMDB (real live simulcasts, iconic popular/top anime, zero Doraemon/Western spam)
    try {
      const aniBucket: AniListAnimeBucket =
        rowKey === 'airing'
          ? 'airing'
          : rowKey === 'top'
          ? 'top'
          : rowKey === 'recent'
          ? 'recent'
          : 'popular';
      const genreSlug = isGenre
        ? genreName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
        : undefined;
      const aniRes = await anilistAnime.fetchAnimeBucket({
        bucket: aniBucket,
        mediaType: 'tv',
        genreSlug,
        page: 1,
        limit: 20,
        forceRefresh
      });
      if (aniRes.items.length >= 6) {
        candidateItems = aniRes.items;
        source = 'tmdb';
        url = aniRes.sourceUrl;
        totalBeforeFilter = aniRes.items.length;
      }
    } catch (err) {
      console.warn(`[AnimeCatalog] AniList primary failed for ${rowKey}:`, err);
    }

    // 1. FALLBACK PROVIDER: TMDB native /discover/tv (only if AniList returned sparse results)
    if (candidateItems.length < 6 && tmdb.isConfigured()) {
      const now = new Date();
      const today = now.toISOString().split('T')[0];
      const fourteenDaysAgo = new Date(now.getTime() - 14 * 86400 * 1000).toISOString().split('T')[0];
      const sevenDaysAhead = new Date(now.getTime() + 7 * 86400 * 1000).toISOString().split('T')[0];

      let params: Record<string, string | number> = {
        with_genres: '16',
        with_original_language: 'ja',
        page: 1
      };

      if (rowKey === 'popular') {
        params = { ...params, sort_by: 'popularity.desc' };
      } else if (rowKey === 'top') {
        params = { ...params, sort_by: 'vote_average.desc', 'vote_count.gte': 150 };
      } else if (rowKey === 'recent') {
        params = { ...params, 'first_air_date.lte': today, sort_by: 'first_air_date.desc', 'vote_count.gte': 5 };
      } else if (rowKey === 'airing') {
        params = {
          ...params,
          'air_date.gte': fourteenDaysAgo,
          'air_date.lte': sevenDaysAhead,
          sort_by: 'popularity.desc'
        };
      } else if (isGenre) {
        params = buildTmdbDiscoverParamsForGenre(genreName, 'tv', {
          animeOnly: true,
          page: 1,
          sortBy: 'popularity.desc'
        });
      }

      try {
        let tmdbItems = await tmdb.discoverTv(params);
        if (tmdbItems.length < 10 && params.with_keywords) {
          const relaxed = { ...params };
          delete relaxed.with_keywords;
          const more = await tmdb.discoverTv(relaxed);
          const seen = new Set(tmdbItems.map(i => i.id));
          tmdbItems = [...tmdbItems, ...more.filter(m => !seen.has(m.id))];
        }
        if (tmdbItems.length < 10 && params['vote_count.gte']) {
          const relaxed = { ...params };
          delete relaxed['vote_count.gte'];
          tmdbItems = await tmdb.discoverTv(relaxed);
        }

        if (tmdbItems.length > 0) {
          const enrichedItems = tmdbItems.slice(0, 25).map(item => ({
            ...item,
            genres: extractExpandedGenres({
              tmdbGenres: isGenre ? [...(item.genres || []), genreName] : item.genres || [],
              isAnime: true,
              overview: item.overview
            })
          }));
          const qs = new URLSearchParams(
            Object.entries(params).map(([k, v]) => [k, String(v)])
          ).toString();
          const result: AnimeRowResult = {
            rowKey,
            title,
            source: 'tmdb',
            url: `https://api.themoviedb.org/3/discover/tv?${qs}`,
            items: enrichedItems,
            fetchedAt: new Date().toISOString(),
            cached: false,
            totalBeforeFilter: tmdbItems.length,
            droppedUnresolved: 0,
            droppedReasons: []
          };
          rowCache.set(cacheKey, { data: result, expiry: Date.now() + ANIME_ROW_CACHE_TTL_MS });
          return result;
        }
      } catch (err) {
        console.warn(`[AnimeCatalog] TMDB discover fallback for ${rowKey}:`, err instanceof Error ? err.message : err);
      }
    }

    // 2. FALLBACK ONLY (when TMDB returned 0 items)
    await airingEngine.ensureTvmazeAiringIndex(undefined, forceRefresh);
    await animeIdMapper.ensureLoaded();

    if (rowKey === 'airing') {
      const tvmazeShows = airingEngine.getAllTvmazeAiringShowsWithImdb();
      const animeShows = [];
      for (const show of tvmazeShows) {
        if (!show.imdbId) continue;
        const hasAnimeGenre = show.genres.some(g => g.toLowerCase() === 'anime');
        const isAnimeFribb = await animeIdMapper.isAnimeImdb(show.imdbId);
        if (hasAnimeGenre || isAnimeFribb) {
          animeShows.push(show);
        }
      }
      const tvStubs = animeShows.map(s => airingEngine.toStubFromTvmaze(s));
      candidateItems = tvStubs;
      totalBeforeFilter = tvStubs.length;
      source = 'tvmaze';
      url = 'https://api.tvmaze.com/schedule?country=JP';
    }

    // Addon fallback (scplus / Kitsu) only if TMDB returned nothing
    if (candidateItems.length === 0 && rowKey !== 'airing') {
      const scplus = await this.inspectScplusManifest(forceRefresh);
      if (scplus && scplus.crunchyrollCatalogs.length > 0) {
        const cat = scplus.crunchyrollCatalogs.find(c => c.type === 'series') || scplus.crunchyrollCatalogs[0];
        const scUrl = isGenre
          ? `${scplus.baseUrl}/catalog/${cat.type}/${encodeURIComponent(cat.id)}/genre=${encodeURIComponent(genreName)}.json`
          : `${scplus.baseUrl}/catalog/${cat.type}/${encodeURIComponent(cat.id)}.json`;
        try {
          const data = await fetchJson(scUrl, 8000);
          const metas = Array.isArray(data?.metas) ? data.metas : [];
          if (metas.length > 0) {
            const resolved = await this.resolveAddonMetasToCanonicalShows(metas, 'scplus-crunchyroll');
            if (resolved.stubs.length > 0) {
              candidateItems = resolved.stubs;
              totalBeforeFilter = resolved.totalBeforeFilter;
              droppedUnresolved = resolved.droppedUnresolved;
              droppedReasons = resolved.droppedReasons;
              source = 'scplus';
              url = scUrl;
            }
          }
        } catch {
          // non-fatal
        }
      }
    }

    if (candidateItems.length === 0 && rowKey !== 'airing') {
      const kitsuBase = this.getKitsuBaseUrl();
      if (kitsuBase) {
        const kitsuCat =
          rowKey === 'top'
            ? 'kitsu-anime-rating'
            : rowKey === 'recent'
            ? 'kitsu-anime-airing'
            : 'kitsu-anime-trending';
        const kitsuUrl = isGenre
          ? `${kitsuBase}/catalog/anime/kitsu-anime-trending/genre=${encodeURIComponent(genreName)}.json`
          : `${kitsuBase}/catalog/anime/${kitsuCat}.json`;

        try {
          const data = await fetchJson(kitsuUrl, 8000);
          const metas = Array.isArray(data?.metas) ? data.metas : [];
          const resolved = await this.resolveAddonMetasToCanonicalShows(metas, kitsuCat);
          candidateItems = resolved.stubs;
          totalBeforeFilter = resolved.totalBeforeFilter;
          droppedUnresolved = resolved.droppedUnresolved;
          droppedReasons = resolved.droppedReasons;
          source = 'kitsu';
          url = kitsuUrl;
        } catch {
          // non-fatal
        }
      }
    }

    // 3. FINAL FALLBACK ONLY: MDBList (only when TMDB and all secondary sources returned 0 items)
    if (candidateItems.length === 0 && (rowKey === 'popular' || rowKey === 'top' || rowKey === 'recent')) {
      if (mdblist.isConfigured()) {
        const animeConfig = db.getBrandListRowConfig('anime', 'tv', rowKey);
        let mdbMapping = animeConfig;
        let autoAudit = mdblistAutoSelect.getLastAudit('anime', 'tv', rowKey);

        if (!mdbMapping) {
          const autoRes = await mdblistAutoSelect.ensureRowMapping({
            brandId: 'anime',
            mediaType: 'tv',
            rowType: rowKey
          });
          if (autoRes.mapping) mdbMapping = autoRes.mapping;
          if (autoRes.audit) autoAudit = autoRes.audit;
        }

        if (mdbMapping) {
          try {
            const mdbRes = await mdblist.fetchBrandListItems({
              mapping: mdbMapping,
              mediaType: 'tv',
              rowType: rowKey,
              limit: 40,
              offset: 0,
              forceRefresh,
              dropUnresolvableWithoutImdb: true
            });
            if (mdbRes && mdbRes.items.length > 0) {
              candidateItems = mdbRes.items;
              totalBeforeFilter = mdbRes.totalItems || mdbRes.items.length;
              source = 'mdblist';
              url = mdbRes.sourceUrl;
              selectedListId = mdbRes.listId || mdbMapping.listId;
              selectedListName = mdbRes.listName || mdbMapping.listName;
              selectionMode = mdbMapping.selectionMode || 'auto';
              selectionScore = mdbMapping.score;
              scoreBreakdown = mdbMapping.scoreBreakdown;
              selectionReason = mdbMapping.reason;
              rejectedCandidates = mdbMapping.rejectedCandidates || autoAudit?.rejectedCandidates;
            }
          } catch (err: any) {
            console.warn(`[AnimeCatalog] MDBList final fallback failed for ${rowKey}:`, err?.message || err);
          }
        }
      }

      if (candidateItems.length === 0) {
        try {
          const publicSlug = rowKey === 'popular' ? 'snoak/trending-anime-shows' : 'beerad1228/top-anime-shows';
          const pub = await mdblist.fetchPublicRankingList(publicSlug, {
            mediaType: 'tv',
            forceRefresh
          });
          if (pub.entries.length > 0) {
            candidateItems = pub.entries.slice(0, 25).map(e => ({
              id: e.imdbId,
              imdbId: e.imdbId,
              tmdbId: e.tmdbId,
              tvdbId: e.tvdbId,
              title: e.title,
              mediaType: 'tv',
              year: e.year,
              voteAverage: 0,
              posterUrl: `https://images.metahub.space/poster/medium/${e.imdbId}/img`,
              backdropUrl: `https://images.metahub.space/background/medium/${e.imdbId}/img`,
              overview: '',
              genres: ['Animation', 'Anime']
            }));
            totalBeforeFilter = pub.totalCount;
            source = 'mdblist';
            url = pub.listUrl;
            selectedListName = publicSlug;
          }
        } catch (err: any) {
          console.warn(`[AnimeCatalog] MDBList public last-resort failed for ${rowKey}:`, err?.message || err);
        }
      }
    }

    let enrichedStubs = candidateItems.length > 0
      ? await this.enrichStubsFromCinemeta(candidateItems, isGenre ? 40 : 25)
      : [];

    if (isGenre && genreName && enrichedStubs.length > 0) {
      const gLower = genreName.toLowerCase();
      const aliases = gLower === 'sci-fi' ? ['sci-fi', 'science fiction', 'scifi'] : [gLower];
      let genreFiltered = enrichedStubs.filter(s =>
        Array.isArray(s.genres) &&
        s.genres.some(g => aliases.some(a => g.toLowerCase().includes(a)))
      );
      if (gLower === 'action') {
        genreFiltered = genreFiltered.filter(s => {
          const t = (s.title || '').toLowerCase();
          return !t.includes('doraemon') && !t.includes('shin chan') && !t.includes('sazae');
        });
      }
      if (genreFiltered.length > 0) {
        enrichedStubs = genreFiltered;
      }
    }

    const rankMode: 'popular' | 'recent' | 'top' =
      rowKey === 'top' ? 'top' : rowKey === 'recent' || rowKey === 'airing' ? 'recent' : 'popular';

    const ranked = enrichedStubs.length > 0
      ? await airingEngine.enrichAndRankRow({
          rowKey: `anime:${rowKey}`,
          label: title,
          items: enrichedStubs,
          mode: rankMode,
          isAnime: true,
          limit: 25,
          preserveOrder: source === 'mdblist' && rowKey !== 'popular'
        })
      : [];

    const result: AnimeRowResult = {
      rowKey,
      title,
      source,
      url,
      items: ranked,
      fetchedAt: new Date().toISOString(),
      cached: false,
      totalBeforeFilter,
      droppedUnresolved,
      droppedReasons,
      listId: selectedListId,
      listName: selectedListName,
      selectionMode,
      score: selectionScore,
      scoreBreakdown,
      selectionReason,
      rejectedCandidates
    };

    rowCache.set(cacheKey, { data: result, expiry: Date.now() + ANIME_ROW_CACHE_TTL_MS });
    return result;
  }

  /**
   * Returns all anime rows (Popular, Top Rated, Most Recent, Airing Now, + Genre rows),
   * deduplicating show IDs across anime rows on one page.
   */
  async getAllAnimeRows(options?: {
    includeGenres?: boolean;
    forceRefresh?: boolean;
    dedupeAcrossRows?: boolean;
  }): Promise<AnimeRowResult[]> {
    const includeGenres = options?.includeGenres ?? true;
    const forceRefresh = options?.forceRefresh ?? false;
    const dedupeAcrossRows = options?.dedupeAcrossRows ?? true;

    const keys: AnimeRowKey[] = ['popular', 'top', 'recent', 'airing'];
    if (includeGenres) {
      for (const g of ANIME_GENRE_ROWS) {
        keys.push(`genre:${g}` as AnimeRowKey);
      }
    }

    const rawRows = await Promise.all(keys.map(k => this.getAnimeRow(k, forceRefresh)));

    if (!dedupeAcrossRows) {
      return rawRows.map(r => ({ ...r, items: r.items.slice(0, 20) }));
    }

    const usedKeys = new Set<string>();
    return rawRows.map(row => {
      const uniqueItems: NormalizedMediaStub[] = [];
      for (const item of row.items) {
        const key = item.imdbId || item.id;
        if (usedKeys.has(key)) continue;
        usedKeys.add(key);
        uniqueItems.push(item);
        if (uniqueItems.length >= 20) break;
      }
      return {
        ...row,
        items: uniqueItems
      };
    });
  }

  clearCache(): void {
    rowCache.clear();
    scplusManifestCache = null;
  }
}

export const animeCatalog = new AnimeCatalogService();
