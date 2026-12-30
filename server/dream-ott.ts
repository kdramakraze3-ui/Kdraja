import { tmdb } from './tmdb.js';
import { trakt } from './trakt.js';
import { db } from './db.js';
import { customCollections } from './custom-collections.js';
import { brandDiscoveryService } from './brand-discovery.js';
import { contentRegionFilter } from './content-region-filter.js';
import { NormalizedMediaStub } from './types.js';

export type DreamOttVibeId =
  | 'all'
  | 'action-heists'
  | 'neo-noir-crime'
  | 'scifi-cyberpunk'
  | 'prestige-series'
  | 'anime-martial'
  | 'docs-grit';

export interface DreamOttVibeMeta {
  id: DreamOttVibeId;
  label: string;
  tagline: string;
}

export interface DreamOttShelf {
  id: string;
  title: string;
  subtitle: string;
  vibe: DreamOttVibeId;
  mediaType: 'all' | 'movie' | 'tv';
  provider: 'tmdb' | 'trakt' | 'mdblist' | 'hybrid';
  items: NormalizedMediaStub[];
  hasMore: boolean;
}

export interface DreamOttPlatformSummary {
  id: string;
  brandId: string;
  name: string;
  icon: string;
  description: string;
  types: ('movie' | 'series')[];
}

export interface DreamOttHubPayload {
  heroSlides: Array<{
    media: NormalizedMediaStub;
    listLabel: string;
  }>;
  platforms: DreamOttPlatformSummary[];
  vibes: DreamOttVibeMeta[];
  shelves: DreamOttShelf[];
  manualShelves: DreamOttShelf[];
  generatedAt: string;
}

export const DREAM_OTT_VIBES: DreamOttVibeMeta[] = [
  { id: 'all', label: 'Everything', tagline: 'Unified cinema, series, anime & live streaming drops' },
  { id: 'action-heists', label: 'Action & Heists', tagline: 'High-octane gun-fu, tactical raids & heist thrillers' },
  { id: 'neo-noir-crime', label: 'Neo-Noir & Crime', tagline: 'Shadowy detective mystery, syndicate & neo-noir classics' },
  { id: 'scifi-cyberpunk', label: 'Sci-Fi & Epics', tagline: 'Cyberpunk futures, space odysseys & mind-bending worlds' },
  { id: 'prestige-series', label: 'Prestige Series', tagline: 'Peak-TV anti-heroes, slow-burn tension & binge epics' },
  { id: 'anime-martial', label: 'Anime & Martial Arts', tagline: 'Seinen animation, tournament arcs & kinetic combat' },
  { id: 'docs-grit', label: 'Docs & True Stories', tagline: 'Motorsport, war chronicles, true crime & biographies' }
];

const hubCache = new Map<string, { payload: DreamOttHubPayload; expiresAt: number }>();
const HUB_CACHE_TTL_MS = 1000 * 60 * 10;

function dedupeItems(items: NormalizedMediaStub[]): NormalizedMediaStub[] {
  const seen = new Set<string>();
  const out: NormalizedMediaStub[] = [];
  for (const item of items) {
    if (!item || !item.title) continue;
    if (!item.posterUrl && !item.backdropUrl) continue;
    const key = `${item.mediaType || 'movie'}:${item.tmdbId || item.id || item.title.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function interleaveArrays<T>(a: T[], b: T[]): T[] {
  const out: T[] = [];
  const maxLen = Math.max(a.length, b.length);
  for (let i = 0; i < maxLen; i++) {
    if (i < a.length) out.push(a[i]);
    if (i < b.length) out.push(b[i]);
  }
  return out;
}

async function safeApplyRegionFilter(cacheKey: string, items: NormalizedMediaStub[]): Promise<NormalizedMediaStub[]> {
  if (!items || items.length === 0) return [];
  try {
    const filtered = await contentRegionFilter.applyFilter(cacheKey, items, false);
    return filtered.items.length > 0 ? filtered.items : items;
  } catch {
    return items;
  }
}

async function fetchVibeItems(
  vibe: DreamOttVibeId,
  mediaType: 'all' | 'movie' | 'tv',
  page: number = 1
): Promise<NormalizedMediaStub[]> {
  const wantMovie = mediaType === 'all' || mediaType === 'movie';
  const wantTv = mediaType === 'all' || mediaType === 'tv';

  switch (vibe) {
    case 'action-heists': {
      const [movies, series] = await Promise.all([
        wantMovie
          ? tmdb.discoverMovies({
              with_genres: '28|53',
              sort_by: 'popularity.desc',
              'vote_count.gte': 350,
              'vote_average.gte': 6.6,
              page
            })
          : Promise.resolve([]),
        wantTv
          ? tmdb.discoverTv({
              with_genres: '10759|80',
              sort_by: 'popularity.desc',
              'vote_count.gte': 180,
              'vote_average.gte': 7.0,
              page
            })
          : Promise.resolve([])
      ]);
      return dedupeItems(interleaveArrays(movies, series));
    }

    case 'neo-noir-crime': {
      const [movies, series] = await Promise.all([
        wantMovie
          ? tmdb.discoverMovies({
              with_genres: '80,9648',
              sort_by: 'vote_average.desc',
              'vote_count.gte': 400,
              'vote_average.gte': 7.1,
              page
            })
          : Promise.resolve([]),
        wantTv
          ? tmdb.discoverTv({
              with_genres: '80,9648',
              sort_by: 'popularity.desc',
              'vote_count.gte': 200,
              'vote_average.gte': 7.4,
              page
            })
          : Promise.resolve([])
      ]);
      return dedupeItems(interleaveArrays(movies, series));
    }

    case 'scifi-cyberpunk': {
      const [movies, series] = await Promise.all([
        wantMovie
          ? tmdb.discoverMovies({
              with_genres: '878',
              sort_by: 'popularity.desc',
              'vote_count.gte': 450,
              'vote_average.gte': 6.8,
              page
            })
          : Promise.resolve([]),
        wantTv
          ? tmdb.discoverTv({
              with_genres: '10765',
              sort_by: 'popularity.desc',
              'vote_count.gte': 200,
              'vote_average.gte': 7.2,
              page
            })
          : Promise.resolve([])
      ]);
      return dedupeItems(interleaveArrays(movies, series));
    }

    case 'prestige-series': {
      const [series, movies] = await Promise.all([
        wantTv
          ? tmdb.discoverTv({
              with_genres: '18',
              without_genres: '16,10762,10764,10766,10767',
              sort_by: 'vote_average.desc',
              'vote_count.gte': 500,
              'vote_average.gte': 7.8,
              page
            })
          : Promise.resolve([]),
        wantMovie
          ? tmdb.discoverMovies({
              with_genres: '18,53',
              sort_by: 'vote_average.desc',
              'vote_count.gte': 900,
              'vote_average.gte': 7.6,
              page
            })
          : Promise.resolve([])
      ]);
      return dedupeItems(interleaveArrays(series, movies));
    }

    case 'anime-martial': {
      const [animeSeries, actionMovies] = await Promise.all([
        wantTv
          ? tmdb.discoverTv({
              with_genres: '16,10759',
              with_original_language: 'ja',
              sort_by: 'popularity.desc',
              'vote_count.gte': 120,
              'vote_average.gte': 7.4,
              page
            })
          : Promise.resolve([]),
        wantMovie
          ? tmdb.discoverMovies({
              with_genres: '16,28',
              sort_by: 'popularity.desc',
              'vote_count.gte': 150,
              'vote_average.gte': 7.1,
              page
            })
          : Promise.resolve([])
      ]);
      return dedupeItems(interleaveArrays(animeSeries, actionMovies));
    }

    case 'docs-grit': {
      const [docsMovies, warHistoryMovies, docSeries] = await Promise.all([
        wantMovie
          ? tmdb.discoverMovies({
              with_genres: '99',
              sort_by: 'popularity.desc',
              'vote_count.gte': 100,
              'vote_average.gte': 7.0,
              page
            })
          : Promise.resolve([]),
        wantMovie
          ? tmdb.discoverMovies({
              with_genres: '10752|36',
              sort_by: 'vote_average.desc',
              'vote_count.gte': 400,
              'vote_average.gte': 7.2,
              page
            })
          : Promise.resolve([]),
        wantTv
          ? tmdb.discoverTv({
              with_genres: '99',
              sort_by: 'popularity.desc',
              'vote_count.gte': 60,
              'vote_average.gte': 7.3,
              page
            })
          : Promise.resolve([])
      ]);
      return dedupeItems(interleaveArrays(interleaveArrays(docsMovies, warHistoryMovies), docSeries));
    }

    case 'all':
    default: {
      const [trending, traktTrending] = await Promise.all([
        tmdb.getTrending(mediaType === 'all' ? 'all' : mediaType, 'week', page),
        trakt.isConfigured()
          ? trakt.fetchCatalog({ feed: 'trending', mediaType, page, limit: 20 }).then(r => r.items).catch(() => [])
          : Promise.resolve([])
      ]);
      return dedupeItems([...trending, ...traktTrending]);
    }
  }
}

export class DreamOttService {
  getPlatforms(): DreamOttPlatformSummary[] {
    const raw = customCollections.getOttPlatformsFromCollection() || [];
    return raw.map(p => ({
      id: p.id,
      brandId: p.brandId || p.id,
      name: p.name,
      icon: p.icon || p.name.slice(0, 3).toUpperCase(),
      description: p.description || `${p.name} streaming catalog`,
      types: Array.isArray(p.types) && p.types.length > 0 ? p.types : ['movie', 'series']
    }));
  }

  async getHub(mediaType: 'all' | 'movie' | 'tv' = 'all', bypassCache = false): Promise<DreamOttHubPayload> {
    const cacheKey = `dream-ott-hub:${mediaType}`;
    const existing = hubCache.get(cacheKey);
    if (!bypassCache && existing && Date.now() < existing.expiresAt) {
      return existing.payload;
    }

    const platforms = this.getPlatforms();

    const [
      trendingRaw,
      actionRaw,
      noirRaw,
      scifiRaw,
      prestigeRaw,
      animeRaw,
      docsRaw,
      theatersRaw,
      traktBoxOfficeRaw,
      manualShelves
    ] = await Promise.all([
      fetchVibeItems('all', mediaType, 1),
      fetchVibeItems('action-heists', mediaType, 1),
      fetchVibeItems('neo-noir-crime', mediaType, 1),
      fetchVibeItems('scifi-cyberpunk', mediaType, 1),
      fetchVibeItems('prestige-series', mediaType, 1),
      fetchVibeItems('anime-martial', mediaType, 1),
      fetchVibeItems('docs-grit', mediaType, 1),
      mediaType !== 'tv' ? tmdb.getNowPlayingInTheaters(1).catch(() => []) : Promise.resolve([]),
      mediaType !== 'tv' && trakt.isConfigured()
        ? trakt.fetchCatalog({ feed: 'boxoffice', mediaType: 'movie', page: 1, limit: 20 }).then(r => r.items).catch(() => [])
        : Promise.resolve([]),
      this.resolveEnabledManualRows(mediaType)
    ]);

    const [
      trendingFiltered,
      actionFiltered,
      noirFiltered,
      scifiFiltered,
      prestigeFiltered,
      animeFiltered,
      docsFiltered,
      theatersFiltered
    ] = await Promise.all([
      safeApplyRegionFilter(`dream-ott:trending:${mediaType}`, trendingRaw),
      safeApplyRegionFilter(`dream-ott:action:${mediaType}`, actionRaw),
      safeApplyRegionFilter(`dream-ott:noir:${mediaType}`, noirRaw),
      safeApplyRegionFilter(`dream-ott:scifi:${mediaType}`, scifiRaw),
      safeApplyRegionFilter(`dream-ott:prestige:${mediaType}`, prestigeRaw),
      safeApplyRegionFilter(`dream-ott:anime:${mediaType}`, animeRaw),
      safeApplyRegionFilter(`dream-ott:docs:${mediaType}`, docsRaw),
      safeApplyRegionFilter(`dream-ott:theaters`, dedupeItems([...traktBoxOfficeRaw, ...theatersRaw]))
    ]);

    const shelves: DreamOttShelf[] = [
      {
        id: 'dream-trending',
        title: 'Trending Across Platforms',
        subtitle: 'Live daily momentum across movies & series',
        vibe: 'all',
        mediaType,
        provider: trakt.isConfigured() ? 'hybrid' : 'tmdb',
        items: trendingFiltered,
        hasMore: trendingFiltered.length >= 10
      },
      {
        id: 'dream-action-heists',
        title: 'High-Octane Action & Heists',
        subtitle: 'Tactical raids, relentless stunts & heist masterclasses',
        vibe: 'action-heists',
        mediaType,
        provider: 'tmdb',
        items: actionFiltered,
        hasMore: actionFiltered.length >= 10
      },
      {
        id: 'dream-neo-noir',
        title: 'Neo-Noir, Crime & Mind-Benders',
        subtitle: 'Shadowy thrillers, detectives & ruthless syndicates',
        vibe: 'neo-noir-crime',
        mediaType,
        provider: 'tmdb',
        items: noirFiltered,
        hasMore: noirFiltered.length >= 10
      },
      {
        id: 'dream-scifi-epics',
        title: 'Sci-Fi, Cyberpunk & Space Epics',
        subtitle: 'Dystopian futures, cosmic scale & cerebral worlds',
        vibe: 'scifi-cyberpunk',
        mediaType,
        provider: 'tmdb',
        items: scifiFiltered,
        hasMore: scifiFiltered.length >= 10
      },
      {
        id: 'dream-prestige-series',
        title: 'Prestige Series & Anti-Heroes',
        subtitle: 'Peak-TV power plays, slow burns & critical heavyweights',
        vibe: 'prestige-series',
        mediaType,
        provider: 'tmdb',
        items: prestigeFiltered,
        hasMore: prestigeFiltered.length >= 10
      },
      {
        id: 'dream-anime-martial',
        title: 'Seinen Anime & Martial Arts',
        subtitle: 'High-stakes anime arcs & kinetic combat storytelling',
        vibe: 'anime-martial',
        mediaType,
        provider: 'tmdb',
        items: animeFiltered,
        hasMore: animeFiltered.length >= 10
      },
      {
        id: 'dream-docs-grit',
        title: 'Docs, Motorsport & True Stories',
        subtitle: 'F1, war chronicles, true crime & real-world grit',
        vibe: 'docs-grit',
        mediaType,
        provider: 'tmdb',
        items: docsFiltered,
        hasMore: docsFiltered.length >= 10
      }
    ];

    if (theatersFiltered.length > 0 && mediaType !== 'tv') {
      shelves.splice(2, 0, {
        id: 'dream-theaters-drops',
        title: 'Now Playing & Box Office Drops',
        subtitle: 'Current theatrical hits & top digital releases',
        vibe: 'all',
        mediaType: 'movie',
        provider: traktBoxOfficeRaw.length > 0 ? 'hybrid' : 'tmdb',
        items: theatersFiltered,
        hasMore: theatersFiltered.length >= 10
      });
    }

    // Build crisp Spotlight Hero pool prioritizing backdrop availability
    const heroCandidates = dedupeItems([
      ...trendingFiltered.slice(0, 5),
      ...actionFiltered.slice(0, 4),
      ...scifiFiltered.slice(0, 4),
      ...noirFiltered.slice(0, 3),
      ...prestigeFiltered.slice(0, 3)
    ]).filter(item => Boolean(item.backdropUrl || item.nativeBackdropUrl));

    const heroSlides = heroCandidates.slice(0, 10).map((media, idx) => ({
      media,
      listLabel:
        idx < 3
          ? 'Dream OTT Premiere'
          : media.mediaType === 'tv'
          ? 'Prestige Series Spotlight'
          : 'Featured Cinema'
    }));

    const payload: DreamOttHubPayload = {
      heroSlides,
      platforms,
      vibes: DREAM_OTT_VIBES,
      shelves: shelves.filter(s => s.items.length > 0),
      manualShelves,
      generatedAt: new Date().toISOString()
    };

    hubCache.set(cacheKey, {
      payload,
      expiresAt: Date.now() + HUB_CACHE_TTL_MS
    });

    return payload;
  }

  async resolveEnabledManualRows(mediaType: 'all' | 'movie' | 'tv' = 'all'): Promise<DreamOttShelf[]> {
    try {
      const enabledRows = db.getManualHomeRows().filter(r => r.enabled);
      if (enabledRows.length === 0) return [];
      const resolved = await Promise.all(
        enabledRows.slice(0, 12).map(async (row): Promise<DreamOttShelf | null> => {
          try {
            const res = await customCollections.resolveManualHomeRow(row, 1);
            let items = res.items || [];
            if (mediaType !== 'all') {
              items = items.filter(m => m.mediaType === mediaType);
            }
            const filtered = await safeApplyRegionFilter(`dream-ott:manual:${row.id}:${mediaType}`, items);
            return {
              id: `manual-${row.id}`,
              title: row.title,
              subtitle: row.subtitle || `${row.provider.toUpperCase()} Custom Row`,
              vibe: 'all',
              mediaType: row.mediaType,
              provider: row.provider,
              items: filtered,
              hasMore: res.hasMore
            };
          } catch {
            return null;
          }
        })
      );
      return resolved.filter((s): s is DreamOttShelf => Boolean(s && s.items.length > 0));
    } catch {
      return [];
    }
  }

  async filterCatalog(options: {
    vibe?: DreamOttVibeId;
    platform?: string;
    mediaType?: 'all' | 'movie' | 'tv';
    page?: number;
    query?: string;
  }): Promise<{
    items: NormalizedMediaStub[];
    page: number;
    hasMore: boolean;
    platformName?: string;
  }> {
    const vibe = (options.vibe || 'all') as DreamOttVibeId;
    const platform = (options.platform || 'all').trim();
    const mediaType = options.mediaType || 'all';
    const page = Math.max(1, options.page || 1);
    const searchQuery = (options.query || '').trim();

    if (searchQuery && platform === 'all' && vibe === 'all') {
      const searched = await tmdb.searchMulti(searchQuery, page);
      let items = searched.results || [];
      if (mediaType !== 'all') {
        items = items.filter(m => m.mediaType === mediaType);
      }
      const filtered = await safeApplyRegionFilter(`dream-ott:search:${searchQuery}:${mediaType}:p${page}`, items);
      return {
        items: dedupeItems(filtered),
        page,
        hasMore: searched.totalResults > page * 20
      };
    }

    let items: NormalizedMediaStub[] = [];
    let platformName: string | undefined;

    if (platform && platform !== 'all') {
      const brandSlug = brandDiscoveryService.resolveOttPlatformToBrandId(platform);
      const platforms = this.getPlatforms();
      platformName = platforms.find(p => p.id === platform)?.name || brandSlug;

      const folder = customCollections.getStreamingFolder(platform);
      const wantMovie = mediaType === 'all' || mediaType === 'movie';
      const wantTv = mediaType === 'all' || mediaType === 'tv';

      if (folder) {
        const [movRes, tvRes] = await Promise.all([
          wantMovie ? customCollections.resolveOttCatalogSource(platform, 'movie', { page }) : Promise.resolve(null),
          wantTv ? customCollections.resolveOttCatalogSource(platform, 'tv', { page }) : Promise.resolve(null)
        ]);
        items = dedupeItems(interleaveArrays(movRes?.items || [], tvRes?.items || []));
      } else {
        const [movRes, tvRes] = await Promise.all([
          wantMovie ? brandDiscoveryService.fetchOttStyleBrandRow(brandSlug, 'movie', 'popular', page) : Promise.resolve({ items: [] }),
          wantTv ? brandDiscoveryService.fetchOttStyleBrandRow(brandSlug, 'tv', 'popular', page) : Promise.resolve({ items: [] })
        ]);
        items = dedupeItems(interleaveArrays(movRes.items || [], tvRes.items || []));
      }
    } else {
      items = await fetchVibeItems(vibe, mediaType, page);
    }

    let filtered = await safeApplyRegionFilter(`dream-ott:filter:${platform}:${vibe}:${mediaType}:p${page}`, items);

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(
        m =>
          m.title.toLowerCase().includes(q) ||
          (m.genres || []).some(g => g.toLowerCase().includes(q)) ||
          (m.overview || '').toLowerCase().includes(q)
      );
    }

    return {
      items: dedupeItems(filtered),
      page,
      hasMore: items.length >= 16,
      platformName
    };
  }
}

export const dreamOttService = new DreamOttService();
