import { tmdb } from './tmdb.js';
import { mdblist } from './mdblist.js';
import { trakt, TraktFeedType } from './trakt.js';
import { db, ManualHomeRow } from './db.js';
import {
  buildManualCollections,
  loadCollectionsBundle,
  resetImportedCollectionsJson,
  saveImportedCollectionsJson,
  type LoadedCollectionsBundle
} from './manual-collections.js';
import { NormalizedMediaStub } from './types.js';
import type { NuvioImportStats } from '../shared/nuvioCollectionParser.js';

export interface CustomCollectionSource {
  id: string;
  title: string;
  name: string;
  genre?: string;
  provider: 'tmdb' | 'mdblist' | 'trakt' | 'addon';
  mediaType: 'MOVIE' | 'TV' | 'ALL';
  type?: 'movie' | 'series' | 'all';
  addonId?: string;
  catalogId?: string;
  tmdbSourceType?: 'DISCOVER' | 'COLLECTION' | 'COMPANY' | 'LIST';
  tmdbId?: number | string | null;
  mdblistId?: number;
  mdblistSlug?: string;
  traktFeed?: TraktFeedType;
  traktUsername?: string;
  traktListSlug?: string;
  traktListId?: string | number;
  sortBy?: string;
  sortHow?: 'asc' | 'desc';
  filters?: Record<string, any>;
}

export interface CustomCollectionFolder {
  id: string;
  slug?: string;
  title: string;
  subtitle?: string;
  description?: string;
  icon?: string;
  tileShape?: 'LANDSCAPE' | 'POSTER' | 'SQUARE' | string;
  hideTitle?: boolean;
  pinToTop?: boolean;
  focusGlowEnabled?: boolean;
  focusGifEnabled?: boolean;
  coverImageUrl?: string;
  titleLogoUrl?: string;
  heroBackdropUrl?: string;
  heroVideoUrl?: string;
  coverEmoji?: string;
  sources: CustomCollectionSource[];
}

export interface CustomCollectionRecord {
  id: string;
  slug?: string;
  name: string;
  title?: string;
  description?: string;
  icon?: string;
  pinToTop?: boolean;
  focusGlowEnabled?: boolean;
  showAllTab?: boolean;
  viewMode?: string;
  backdropImageUrl?: string;
  folders: CustomCollectionFolder[];
}
export interface OttCollectionChipSpec {
  id: string;
  label: string;
  sub: string;
  movieSourceId?: string;
  tvSourceId?: string;
  forceType?: 'movie' | 'series';
}

const FLIXPATROL_TMDB_PROVIDERS: Record<string, string> = {
  netflix: '8',
  'apple-tv': '350|2',
  hulu: '15',
  'amazon-prime': '9|10',
  crunchyroll: '283',
  'discovery-plus': '520',
  disney: '337',
  'hbo-max': '1899|384',
  paramount: '531|1853',
  peacock: '386|387'
};

class CustomCollectionsService {
  private cachedCollections: CustomCollectionRecord[] | null = null;
  private cachedBundleMeta: Omit<LoadedCollectionsBundle, 'collections'> | null = null;
  private flixpatrolCache = new Map<string, { items: NormalizedMediaStub[]; expiry: number }>();
  private flixpatrolInFlight = new Map<string, Promise<NormalizedMediaStub[]>>();
  private flixpatrolBlockedUntil = 0;
  private sourceItemsCache = new Map<string, { data: any; expiry: number }>();
  private sourceItemsInFlight = new Map<string, Promise<any>>();
  private readonly SOURCE_ITEMS_TTL_MS = 15 * 60 * 1000;
  private readonly MAX_SOURCE_CACHE_ENTRIES = 500;
  private featuredRowsCache: { data: any[]; expiry: number } | null = null;
  private featuredRowsInFlight: Promise<any[]> | null = null;

  private async fetchFlixPatrolTop10(
    serviceSlug: string,
    mediaType: 'movie' | 'tv'
  ): Promise<NormalizedMediaStub[]> {
    const cleanSlug = serviceSlug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    if (!cleanSlug || cleanSlug === 'all') return [];
    const cacheKey = `${cleanSlug}:${mediaType}`;
    const cached = this.flixpatrolCache.get(cacheKey);
    if (cached && Date.now() < cached.expiry) {
      return cached.items;
    }
    if (Date.now() < this.flixpatrolBlockedUntil) {
      return [];
    }
    const existingFlight = this.flixpatrolInFlight.get(cacheKey);
    if (existingFlight) {
      return existingFlight;
    }

    const urlSlugMap: Record<string, string> = {
      'prime-video': 'amazon-prime',
      'apple-tv': 'apple-tv',
      'disney-plus': 'disney',
      'hbo-max': 'hbo-max',
      max: 'hbo-max',
      'paramount-plus': 'paramount-plus',
      'amc-plus': 'amc-plus',
      'mgm-plus': 'mgm-plus',
      'discovery-plus': 'discovery-plus',
      'tubi-tv': 'tubi',
      'pluto-tv': 'pluto-tv',
      'curiosity-stream': 'curiositystream'
    };
    const fpSlug = urlSlugMap[cleanSlug] || cleanSlug;

    const runFetch = async (): Promise<NormalizedMediaStub[]> => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1200);
        const res = await fetch(`https://flixpatrol.com/top10/${encodeURIComponent(fpSlug)}/`, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; PineappleCompanion/3.6)',
            Accept: 'text/html'
          }
        });
        clearTimeout(timer);
        if (!res.ok) {
          if (res.status === 403 || res.status === 429) {
            this.flixpatrolBlockedUntil = Date.now() + 15 * 60 * 1000;
          }
          return [];
        }
        const html = await res.text();
        if (!html || html.includes('cf-browser-verification') || html.includes('Just a moment')) {
          this.flixpatrolBlockedUntil = Date.now() + 15 * 60 * 1000;
          return [];
        }

        const sectionRegex =
          mediaType === 'movie'
            ? /TOP\s+Movies[\s\S]*?(?=TOP\s+TV|TOP\s+Series|<\/section|$)/i
            : /TOP\s+(?:TV\s*Shows|Series)[\s\S]*?(?=<\/section|$)/i;
        const sectionHtml = html.match(sectionRegex)?.[0] || html;

        const titleMatches: string[] = [];
        const linkRe = /<a[^>]+href="\/title\/[^"]+"[^>]*>([^<]{2,90})<\/a>/gi;
        let m: RegExpExecArray | null;
        while ((m = linkRe.exec(sectionHtml)) !== null && titleMatches.length < 10) {
          const cleaned = m[1].replace(/\s+/g, ' ').trim();
          if (cleaned && !titleMatches.includes(cleaned)) {
            titleMatches.push(cleaned);
          }
        }
        if (titleMatches.length === 0) return [];

        const resolvedList = await Promise.all(
          titleMatches.map(async title => {
            const search = await tmdb.searchMulti(title, 1);
            return search.results.find(r => r.mediaType === mediaType) || search.results[0] || null;
          })
        );
        const valid = resolvedList.filter((x): x is NormalizedMediaStub => Boolean(x));
        if (valid.length > 0) {
          this.flixpatrolCache.set(cacheKey, { items: valid, expiry: Date.now() + 30 * 60 * 1000 });
        }
        return valid;
      } catch {
        this.flixpatrolBlockedUntil = Date.now() + 10 * 60 * 1000;
        return [];
      }
    };

    const p = runFetch().finally(() => {
      this.flixpatrolInFlight.delete(cacheKey);
    });
    this.flixpatrolInFlight.set(cacheKey, p);
    return p;
  }

  private loadAndSanitize(): { collections: CustomCollectionRecord[]; cleanRaw: CustomCollectionRecord[] } {
    if (!this.cachedCollections) {
      const bundle = loadCollectionsBundle();
      this.cachedCollections = bundle.collections;
      this.cachedBundleMeta = {
        stats: bundle.stats,
        sourceMode: bundle.sourceMode,
        sourcePath: bundle.sourcePath
      };
    }
    return {
      collections: this.cachedCollections,
      cleanRaw: this.cachedCollections
    };
  }

  getCollections(): CustomCollectionRecord[] {
    return this.loadAndSanitize().collections;
  }

  invalidateCollectionsCache() {
    this.cachedCollections = null;
    this.cachedBundleMeta = null;
    this.sourceItemsCache.clear();
    this.sourceItemsInFlight.clear();
    this.featuredRowsCache = null;
  }

  getImportStatus(): {
    sourceMode: 'user-import' | 'bundled-nuvio' | 'empty';
    stats: NuvioImportStats;
    collectionTitles: Array<{ id: string; name: string; folderCount: number; sourceCount: number }>;
  } {
    const { collections } = this.loadAndSanitize();
    const meta = this.cachedBundleMeta;
    const stats: NuvioImportStats = meta?.stats || {
      totalCollections: collections.length,
      totalFolders: collections.reduce((a, c) => a + c.folders.length, 0),
      totalSources: collections.reduce((a, c) => a + c.folders.reduce((b, f) => b + f.sources.length, 0), 0),
      byProvider: { tmdb: 0, mdblist: 0, trakt: 0, addon: 0 },
      byMediaType: { MOVIE: 0, TV: 0, ALL: 0 }
    };
    return {
      sourceMode: meta?.sourceMode || 'bundled-nuvio',
      stats,
      collectionTitles: collections.map(c => ({
        id: c.id,
        name: c.name,
        folderCount: c.folders.length,
        sourceCount: c.folders.reduce((s, f) => s + f.sources.length, 0)
      }))
    };
  }

  importNuvioJson(rawInput: unknown): {
    sourceMode: 'user-import' | 'bundled-nuvio' | 'empty';
    stats: NuvioImportStats;
    collectionsCount: number;
  } {
    const bundle = saveImportedCollectionsJson(rawInput);
    this.cachedCollections = bundle.collections;
    this.cachedBundleMeta = {
      stats: bundle.stats,
      sourceMode: bundle.sourceMode,
      sourcePath: bundle.sourcePath
    };
    this.sourceItemsCache.clear();
    this.sourceItemsInFlight.clear();
    this.featuredRowsCache = null;
    return {
      sourceMode: bundle.sourceMode,
      stats: bundle.stats,
      collectionsCount: bundle.collections.length
    };
  }

  resetNuvioJson(): {
    sourceMode: 'user-import' | 'bundled-nuvio' | 'empty';
    stats: NuvioImportStats;
    collectionsCount: number;
  } {
    const bundle = resetImportedCollectionsJson();
    this.cachedCollections = bundle.collections;
    this.cachedBundleMeta = {
      stats: bundle.stats,
      sourceMode: bundle.sourceMode,
      sourcePath: bundle.sourcePath
    };
    this.sourceItemsCache.clear();
    this.sourceItemsInFlight.clear();
    this.featuredRowsCache = null;
    return {
      sourceMode: bundle.sourceMode,
      stats: bundle.stats,
      collectionsCount: bundle.collections.length
    };
  }

  private getCollectionMeta(colId: string, colName: string): {
    slug: string;
    route: string;
    section: 'spotlights' | 'directories' | 'creators';
    badge: string;
    subtitle: string;
    gradient: string;
  } {
    const map: Record<
      string,
      {
        slug: string;
        route: string;
        section: 'spotlights' | 'directories' | 'creators';
        badge: string;
        subtitle: string;
        gradient: string;
      }
    > = {
      'collection-SPOTLIGHTS': {
        slug: 'spotlight',
        route: '/hub/spotlight',
        section: 'spotlights',
        badge: 'Editorial Spotlights',
        subtitle: 'Hand-picked showcases highlighting headliners, visionaries, and genre standouts',
        gradient: 'from-amber-600/75 via-stone-900/70 to-black'
      },
      'collection-UGED6TEZ': {
        slug: 'discover',
        route: '/hub/discover',
        section: 'spotlights',
        badge: 'Live Discovery',
        subtitle: 'Fresh releases, For You picks, trending movies, and airing series updated continuously',
        gradient: 'from-emerald-600/75 via-zinc-900/70 to-black'
      },
      'collection-8EYK6R4X': {
        slug: 'film-collections',
        route: '/hub/film-collections',
        section: 'directories',
        badge: '11 Genre Shelves',
        subtitle: 'Curated genre collection shelves across Action, Comedy, Crime, Horror, Sci-Fi & more',
        gradient: 'from-amber-500/70 via-neutral-900/75 to-black'
      },
      'collection-XB14SDA2': {
        slug: 'studios',
        route: '/hub/studios',
        section: 'directories',
        badge: 'Production Houses',
        subtitle: 'A24, Pixar, Blumhouse, Studio Ghibli, Marvel, Searchlight, and major cinema studios',
        gradient: 'from-sky-600/75 via-slate-900/70 to-black'
      },
      '27bda92a-f626-4093-a2ba-0a32dc09437a': {
        slug: 'networks',
        route: '/hub/networks',
        section: 'directories',
        badge: '29 TV Networks',
        subtitle: 'Broadcast, cable, and prestige television networks worldwide from AMC and BBC to FX',
        gradient: 'from-indigo-600/75 via-slate-900/70 to-black'
      },
      'collection-1IPJJWUO': {
        slug: 'actors',
        route: '/hub/actors',
        section: 'creators',
        badge: 'Screen Legends',
        subtitle: 'Filmographies and essential series curated across 159 celebrated actors',
        gradient: 'from-rose-600/70 via-stone-900/70 to-black'
      },
      'collection-13LJW3A6': {
        slug: 'directors',
        route: '/hub/directors',
        section: 'creators',
        badge: 'Auteurs & Filmmakers',
        subtitle: 'Signature filmographies of 84 legendary directors from Akira Kurosawa to Villeneuve',
        gradient: 'from-orange-600/70 via-stone-900/70 to-black'
      },
      'collection-CINEMA01': {
        slug: 'cinematographers',
        route: '/hub/cinematographers',
        section: 'creators',
        badge: 'Directors of Photography',
        subtitle: 'Visually defining films shot by Roger Deakins, Christopher Doyle, Hoyte van Hoytema & more',
        gradient: 'from-teal-600/70 via-slate-900/70 to-black'
      },
      'collection-COMPOS01': {
        slug: 'composers',
        route: '/hub/composers',
        section: 'creators',
        badge: 'Iconic Film Scores',
        subtitle: 'Cinema scored by John Williams, Hans Zimmer, Joe Hisaishi, Ennio Morricone & peers',
        gradient: 'from-violet-600/70 via-zinc-900/70 to-black'
      },
      'collection-WRITER01': {
        slug: 'screenwriters',
        route: '/hub/screenwriters',
        section: 'creators',
        badge: 'Master Storytellers',
        subtitle: 'Essential scripts and television series penned by Aaron Sorkin, Charlie Kaufman & more',
        gradient: 'from-cyan-600/70 via-slate-900/70 to-black'
      },
      'collection-HOLIDAY1': {
        slug: 'holiday',
        route: '/hub/holiday',
        section: 'spotlights',
        badge: 'Seasonal Specials',
        subtitle: 'Holiday classics, festive family favorites, and Halloween horror thrills',
        gradient: 'from-red-600/75 via-emerald-950/60 to-black'
      },
      'collection-NKKHPRKV': {
        slug: 'kids-family',
        route: '/hub/kids-family',
        section: 'spotlights',
        badge: 'All Ages',
        subtitle: 'Family movie nights, animated studio magic, and Saturday morning cartoons',
        gradient: 'from-sky-500/75 via-amber-950/60 to-black'
      },
      'collection-THEMES01': {
        slug: 'themes-and-subgenres',
        route: '/hub/themes-and-subgenres',
        section: 'directories',
        badge: '25 Subgenres',
        subtitle: 'Curated micro-genres including Cyberpunk, Time Travel, Folk Horror, Heists, Neon Noir & Survival',
        gradient: 'from-cyan-600/75 via-slate-900/70 to-black'
      },
      'collection-WORLDS01': {
        slug: 'settings-and-worlds',
        route: '/hub/settings-and-worlds',
        section: 'directories',
        badge: '17 Worlds',
        subtitle: 'Atmospheric story settings from Outer Space, Dystopia, Haunted Mansions, High Seas & Arctic Wastes',
        gradient: 'from-teal-600/75 via-slate-900/70 to-black'
      },
      'collection-HORROR01': {
        slug: 'horror-vault',
        route: '/hub/horror-vault',
        section: 'directories',
        badge: '20 Horror Vaults',
        subtitle: 'Deep horror subgenres covering Cosmic Dread, Found Footage, Slashers, Folk Horror & Cult Classics',
        gradient: 'from-red-700/80 via-zinc-950/75 to-black'
      },
      'collection-KBP5HRRD': {
        slug: 'reality-tv',
        route: '/hub/reality-tv',
        section: 'spotlights',
        badge: 'Unscripted TV',
        subtitle: 'High-stakes survival, culinary battles, dating series, and luxury real estate',
        gradient: 'from-fuchsia-600/75 via-zinc-900/70 to-black'
      },
      'collection-ERFS5GWK': {
        slug: 'streaming-services',
        route: '/hub/streaming-services',
        section: 'directories',
        badge: 'Platform Hubs',
        subtitle: 'Netflix, Apple TV+, Max, Disney+, Prime Video, Hulu, Paramount+ & Crunchyroll',
        gradient: 'from-sky-600/75 via-slate-900/70 to-black'
      },
      'collection-HFTCV0TA': {
        slug: 'genres',
        route: '/genres',
        section: 'spotlights',
        badge: 'Genres Hub',
        subtitle: 'Action, Sci-Fi, Horror, Romance, Thriller, K-Drama, Anime & Iconic Categories',
        gradient: 'from-purple-600/75 via-indigo-950/60 to-black'
      },
      'collection-b530d60c': {
        slug: 'anime',
        route: '/anime',
        section: 'spotlights',
        badge: 'Curated Anime',
        subtitle: 'Shonen Battles, Studio Spotlights, Isekai, Slice of Life & Sports Anime',
        gradient: 'from-orange-600/75 via-amber-900/60 to-black'
      },
      'collection-3UOL2OFV': {
        slug: 'moods',
        route: '/moods',
        section: 'spotlights',
        badge: 'Mood Discovery',
        subtitle: 'Cozy & Comforting, Mind-Bending, Adrenaline Rush, Slow Burn, Tearjerkers & Vibes',
        gradient: 'from-violet-600/75 via-indigo-950/60 to-black'
      },
      'collection-BASEDON1': {
        slug: 'themes',
        route: '/themes',
        section: 'spotlights',
        badge: 'Based On & Themes',
        subtitle: 'True Stories, Video Games, Books, Comics, Mythology & Anime Adaptations',
        gradient: 'from-emerald-600/75 via-teal-950/60 to-black'
      }
    };

    if (map[colId]) return map[colId];
    const fallbackSlug = colName
      .toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return {
      slug: fallbackSlug || colId,
      route: `/hub/${encodeURIComponent(fallbackSlug || colId)}`,
      section: 'directories',
      badge: 'Curated Directory',
      subtitle: `Curated ${colName} catalog powered by TMDB & Trakt`,
      gradient: 'from-amber-600/70 via-stone-900/70 to-black'
    };
  }

  getCollectionsSummary() {
    const { collections } = this.loadAndSanitize();
    // Collections promoted to dedicated Thematic Hubs in getCuratedHubsDirectory()
    const MOVED_TO_THEMATIC_HUBS = new Set([
      'collection-SPOTLIGHTS', // Spotlight -> /hub/spotlight
      'collection-UGED6TEZ',   // Live Discovery -> /hub/discover
      'collection-ERFS5GWK',   // Streaming Services -> /hub/streaming-services
      'collection-HFTCV0TA',   // Genres -> /genres
      'collection-b530d60c',   // Anime -> /anime
      'collection-3UOL2OFV',   // Moods & Vibes -> /moods
      'collection-BASEDON1',   // Themes & Adaptations -> /themes
      'collection-R69FJM5K',   // International Cinema & Asian Hub -> /hub/international & /asian-hub
      'collection-56d0517f',   // Awards -> /hub/awards
      'collection-Y2HQBZ5I',   // By Decade -> /hub/decades
      'collection-4XMJ04BX',   // Documentaries -> /hub/documentaries
      'collection-HOLIDAY1',   // Holiday & Seasonal -> /hub/holiday
      'collection-HORROR01',   // Horror Vault -> /hub/horror-vault
      'collection-THEMES01',   // Themes & Subgenres -> /hub/themes-and-subgenres
      'collection-WORLDS01',   // Settings & Worlds -> /hub/settings-and-worlds
      'collection-NKKHPRKV',   // Kids & Family -> /hub/kids-family
      'collection-KBP5HRRD'    // Reality TV -> /hub/reality-tv
    ]);
    return collections
      .filter(col => !MOVED_TO_THEMATIC_HUBS.has(col.id))
      .map(col => {
        let tmdbCount = 0;
        let mdblistCount = 0;
        let traktCount = 0;
        let addonCount = 0;
        for (const f of col.folders) {
          for (const s of f.sources) {
            if (s.provider === 'tmdb') tmdbCount++;
            else if (s.provider === 'mdblist') mdblistCount++;
            else if (s.provider === 'trakt') traktCount++;
            else if (s.provider === 'addon') addonCount++;
          }
        }
        const meta = this.getCollectionMeta(col.id, col.name);
        const leadArt = col.folders.find(f => f.coverImageUrl || f.heroBackdropUrl) || col.folders[0];
        const previewFolders = col.folders.slice(0, 12).map(f => ({
          id: f.id,
          title: f.title,
          sourceCount: f.sources.length,
          tileShape: f.tileShape || 'LANDSCAPE',
          hideTitle: f.hideTitle,
          coverImageUrl: f.coverImageUrl,
          titleLogoUrl: f.titleLogoUrl,
          heroBackdropUrl: f.heroBackdropUrl,
          route: `${meta.route}/${encodeURIComponent(f.id)}`
        }));
        return {
          id: col.id,
          slug: meta.slug,
          route: meta.route,
          section: meta.section,
          badge: meta.badge,
          gradient: meta.gradient,
          name: col.name,
          description: col.description || meta.subtitle,
          folderCount: col.folders.length,
          sourceCount: tmdbCount + mdblistCount + traktCount + addonCount,
          tmdbCount,
          mdblistCount,
          traktCount,
          addonCount,
          tileShape: leadArt?.tileShape || 'LANDSCAPE',
          coverImageUrl: leadArt?.coverImageUrl,
          titleLogoUrl: leadArt?.titleLogoUrl,
          heroBackdropUrl: leadArt?.heroBackdropUrl || leadArt?.coverImageUrl,
          folders: previewFolders
        };
      });
  }

  getCompanionSummaries() {
    const { collections } = this.loadAndSanitize();
    const ottCol = collections.find(c => c.id === 'collection-ERFS5GWK');
    const genreCol = collections.find(c => c.id === 'collection-HFTCV0TA');

    const mapCompanion = (
      col: CustomCollectionRecord | undefined,
      config: {
        id: string;
        slug: string;
        route: string;
        badge: string;
        name: string;
        description: string;
        resolveFolderRoute: (folder: CustomCollectionFolder) => string;
      }
    ) => {
      const folders = col?.folders || [];
      let tmdbCount = 0;
      let mdblistCount = 0;
      let traktCount = 0;
      for (const f of folders) {
        for (const s of f.sources) {
          if (s.provider === 'tmdb') tmdbCount++;
          else if (s.provider === 'mdblist') mdblistCount++;
          else if (s.provider === 'trakt') traktCount++;
        }
      }
      const leadArt = folders.find(f => f.coverImageUrl || f.heroBackdropUrl) || folders[0];
      return {
        id: config.id,
        slug: config.slug,
        route: config.route,
        section: 'directories' as const,
        badge: config.badge,
        name: config.name,
        description: config.description,
        folderCount: folders.length,
        sourceCount: tmdbCount + mdblistCount + traktCount,
        tmdbCount,
        mdblistCount,
        traktCount,
        tileShape: leadArt?.tileShape || 'LANDSCAPE',
        coverImageUrl: leadArt?.coverImageUrl,
        titleLogoUrl: leadArt?.titleLogoUrl,
        heroBackdropUrl: leadArt?.heroBackdropUrl || leadArt?.coverImageUrl,
        folders: folders.slice(0, 12).map(f => ({
          id: f.id,
          title: f.title,
          sourceCount: f.sources.length,
          tileShape: f.tileShape || 'LANDSCAPE',
          hideTitle: f.hideTitle,
          coverImageUrl: f.coverImageUrl,
          titleLogoUrl: f.titleLogoUrl,
          heroBackdropUrl: f.heroBackdropUrl,
          route: config.resolveFolderRoute(f)
        }))
      };
    };

    const genreSlugForTitle = (title: string) => {
      const clean = title.trim().toLowerCase();
      if (clean === 'science fiction') return 'sci-fi';
      if (clean === 'music / musical') return 'music';
      return clean.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    };

    const ottCount = ottCol?.folders.length || 11;
    const genreCount = genreCol?.folders.length || 23;

    return [
      mapCompanion(ottCol, {
        id: 'companion-ott',
        slug: 'ott',
        route: '/ott',
        badge: `${ottCount} Platforms`,
        name: 'Streaming Platforms',
        description: 'Official catalogs for Netflix, Apple TV+, Max, Disney+, Prime Video, Hulu & more.',
        resolveFolderRoute: f => {
          const lower = f.title.trim().toLowerCase();
          if (lower === 'all') return '/ott';
          return `/brand/${encodeURIComponent(this.resolvePlatformBrandId(f.title))}`;
        }
      }),
      mapCompanion(genreCol, {
        id: 'companion-genres',
        slug: 'genres',
        route: '/genres',
        badge: `${genreCount} Genres`,
        name: 'Genres Directory',
        description: `Browse all ${genreCount} movie, series, and anime genre shelves with curated Top & New rows.`,
        resolveFolderRoute: f => `/genre/${encodeURIComponent(genreSlugForTitle(f.title))}`
      })
    ];
  }

  getCollectionDetails(collectionId: string) {
    const { collections } = this.loadAndSanitize();
    const col = collections.find(c => c.id === collectionId);
    if (!col) return null;
    return col;
  }

  private async resolveAddonCatalogSource(
    source: CustomCollectionSource,
    page: number
  ): Promise<{ items: NormalizedMediaStub[]; hasMore: boolean }> {
    const catalogId = String(source.catalogId || '').trim().toLowerCase();
    const isAllMode = source.mediaType === 'ALL' || source.type === 'all';
    const mt: 'movie' | 'tv' =
      source.mediaType === 'TV' || source.type === 'series' ? 'tv' : 'movie';

    if (catalogId.startsWith('flixpatrol.')) {
      // Format: flixpatrol.<service>.us.{movie|series|all}
      const parts = catalogId.split('.');
      const serviceSlug = parts[1] || 'all';
      const watchProviders = FLIXPATROL_TMDB_PROVIDERS[serviceSlug];

      const resolveForMediaType = async (targetMt: 'movie' | 'tv'): Promise<NormalizedMediaStub[]> => {
        if (serviceSlug !== 'all' && page === 1) {
          const fpItems = await this.fetchFlixPatrolTop10(serviceSlug, targetMt);
          if (fpItems.length >= 4) return fpItems;
        }
        if (serviceSlug === 'all' || !watchProviders) {
          return tmdb.getTrending(targetMt, 'day', page);
        }
        const filters: Record<string, any> = {
          withWatchProviders: watchProviders,
          watchRegion: 'US',
          voteCountGte: serviceSlug === 'crunchyroll' ? 15 : 25
        };
        if (serviceSlug === 'crunchyroll') {
          filters.withGenres = '16';
          filters.withOriginCountry = 'JP';
        }
        const results = await tmdb.discoverFromCustomFilters(targetMt, 'DISCOVER', {
          sortBy: 'popularity.desc',
          filters,
          page
        });
        if (results.length > 0) return results;
        return tmdb.getTrending(targetMt, 'week', page);
      };

      if (isAllMode) {
        const [movies, series] = await Promise.all([
          resolveForMediaType('movie'),
          resolveForMediaType('tv')
        ]);
        const merged: NormalizedMediaStub[] = [];
        const seen = new Set<string>();
        const maxLen = Math.max(movies.length, series.length);
        for (let i = 0; i < maxLen && merged.length < 24; i++) {
          if (i < series.length && !seen.has(series[i].id)) {
            seen.add(series[i].id);
            merged.push(series[i]);
          }
          if (i < movies.length && !seen.has(movies[i].id)) {
            seen.add(movies[i].id);
            merged.push(movies[i]);
          }
        }
        return { items: merged, hasMore: merged.length >= 12 };
      }

      const items = await resolveForMediaType(mt);
      return { items, hasMore: items.length >= 12 };
    }

    if (catalogId.startsWith('trakt.watchlist.')) {
      const targetMt: 'movie' | 'tv' = catalogId.endsWith('.series') ? 'tv' : 'movie';
      const tracked = db
        .getTracking()
        .filter(t => t.status === 'plan_to_watch' && t.mediaType === targetMt)
        .map(
          t =>
            ({
              id: t.mediaId,
              tmdbId: t.tmdbId,
              imdbId: t.imdbId,
              title: t.title,
              mediaType: t.mediaType,
              posterUrl: t.posterUrl || '',
              backdropUrl: t.posterUrl || '',
              overview: '',
              genres: t.genres || [],
              voteAverage: t.rating || 0
            }) as NormalizedMediaStub
        );
      if (page === 1 && tracked.length >= 8) {
        return { items: tracked.slice(0, 24), hasMore: tracked.length > 24 };
      }
      const fallback = await trakt.fetchCatalog({
        feed: 'anticipated',
        mediaType: targetMt,
        page,
        limit: 24
      });
      const combined = page === 1 ? [...tracked, ...fallback.items.filter(i => !tracked.some(t => t.id === i.id))] : fallback.items;
      return { items: combined.slice(0, 24), hasMore: fallback.hasMore };
    }

    if (catalogId === 'trakt.upnext' || catalogId === 'trakt.unwatched') {
      const tracked = db
        .getTracking()
        .filter(
          t =>
            t.mediaType === 'tv' &&
            (catalogId === 'trakt.upnext' ? t.status === 'watching' : t.status === 'plan_to_watch' || t.status === 'watching')
        )
        .map(
          t =>
            ({
              id: t.mediaId,
              tmdbId: t.tmdbId,
              imdbId: t.imdbId,
              title: t.title,
              mediaType: 'tv',
              posterUrl: t.posterUrl || '',
              backdropUrl: t.posterUrl || '',
              overview: '',
              genres: t.genres || [],
              voteAverage: t.rating || 0
            }) as NormalizedMediaStub
        );
      if (page === 1 && tracked.length >= 8) {
        return { items: tracked.slice(0, 24), hasMore: tracked.length > 24 };
      }
      const fallback = await trakt.fetchCatalog({
        feed: 'watched_weekly',
        mediaType: 'tv',
        page,
        limit: 24
      });
      const combined = page === 1 ? [...tracked, ...fallback.items.filter(i => !tracked.some(t => t.id === i.id))] : fallback.items;
      return { items: combined.slice(0, 24), hasMore: fallback.hasMore };
    }

    if (catalogId === 'trakt.calendar') {
      const now = new Date();
      const start = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const end = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      let items = await tmdb.discoverFromCustomFilters('tv', 'DISCOVER', {
        sortBy: 'popularity.desc',
        filters: {
          'air_date.gte': start,
          'air_date.lte': end,
          withoutGenres: '16,10764,10767,10763'
        },
        page
      });
      if (items.length === 0) {
        items = await tmdb.getTrending('tv', 'day', page);
      }
      return { items, hasMore: items.length >= 12 };
    }

    if (catalogId.startsWith('trakt.recommendations')) {
      const targetMt: 'movie' | 'tv' = catalogId.endsWith('.shows') ? 'tv' : 'movie';
      const res = await trakt.fetchCatalog({
        feed: 'popular',
        mediaType: targetMt,
        page,
        limit: 24
      });
      return { items: res.items, hasMore: res.hasMore };
    }

    const res = await trakt.fetchCatalog({
      feed: 'trending',
      mediaType: mt,
      page,
      limit: 24
    });
    return { items: res.items, hasMore: res.hasMore };
  }

  async resolveSourceItems(
    collectionId: string,
    folderId: string,
    sourceId: string,
    page: number = 1
  ): Promise<{
    collection: { id: string; name: string };
    folder: { id: string; title: string };
    source: CustomCollectionSource;
    items: NormalizedMediaStub[];
    page: number;
    hasMore: boolean;
  } | null> {
    const { collections } = this.loadAndSanitize();
    const col = collections.find(c => c.id === collectionId);
    if (!col) return null;

    let effectiveFolderId = folderId;
    let effectiveSourceId = sourceId;
    if (collectionId === 'collection-56d0517f') {
      if (sourceId === 'src-oscar-best-picture') effectiveSourceId = 'src-BBZAPARA';
      else if (sourceId === 'src-cannes-palme-dor') effectiveSourceId = 'src-UAL7EGX8';
      else if (sourceId === 'src-awards-series') {
        effectiveFolderId = 'folder-47ec917f';
        effectiveSourceId = 'src-4DA906PX';
      }
    }

    const folder = col.folders.find(f => f.id === effectiveFolderId) || col.folders[0];
    if (!folder) return null;
    const source = folder.sources.find(s => s.id === effectiveSourceId) || folder.sources[0];
    if (!source) return null;

    const cleanPage = Math.max(1, page);
    const cacheKey = `${col.id}:${folder.id}:${source.id}:${cleanPage}`;

    const cached = this.sourceItemsCache.get(cacheKey);
    if (cached && cached.expiry > Date.now()) {
      return cached.data;
    }

    const existingFlight = this.sourceItemsInFlight.get(cacheKey);
    if (existingFlight) {
      return existingFlight;
    }

    const runResolve = async () => {
      const mt = source.mediaType === 'TV' ? 'tv' : 'movie';
      const mtMode: 'movie' | 'tv' | 'all' =
        source.mediaType === 'ALL' ? 'all' : source.mediaType === 'TV' ? 'tv' : 'movie';
      let items: NormalizedMediaStub[] = [];
      let providerHasMore = false;

      if (source.provider === 'addon') {
        const addonRes = await this.resolveAddonCatalogSource(source, cleanPage);
        items = addonRes.items;
        providerHasMore = addonRes.hasMore;
      } else if (source.provider === 'trakt') {
        const traktRes = await trakt.fetchCatalog({
          feed: source.traktFeed || (source.traktListSlug || source.traktListId ? 'list' : 'trending'),
          mediaType: mtMode,
          username: source.traktUsername,
          listSlug: source.traktListSlug,
          listId: source.traktListId,
          page: cleanPage,
          limit: 24
        });
        items = traktRes.items;
        providerHasMore = traktRes.hasMore;

        // Graceful fallback if an external Trakt list is temporarily unavailable or private
        if (items.length === 0 && cleanPage === 1) {
          if (source.filters && Object.keys(source.filters).length > 0) {
            items = await tmdb.discoverFromCustomFilters(mt, 'DISCOVER', {
              sortBy: source.sortBy || 'popularity.desc',
              filters: source.filters,
              page: cleanPage
            });
          } else if (col.id === 'collection-1IPJJWUO' && folder.title) {
            items = await tmdb.getPersonCreditsByFilter(folder.title, mt, 'popularity.desc', { creditMode: 'cast' }, cleanPage);
          } else if (col.id === 'collection-UGED6TEZ') {
            const watchProviders = FLIXPATROL_TMDB_PROVIDERS[
              source.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-plus$/, '-plus')
            ];
            if (watchProviders) {
              items = await tmdb.discoverFromCustomFilters(mt, 'DISCOVER', {
                sortBy: 'popularity.desc',
                filters: { withWatchProviders: watchProviders, watchRegion: 'US', voteCountGte: 20 },
                page: cleanPage
              });
            }
          }
          providerHasMore = items.length >= 12;
        }
      } else if (source.provider === 'mdblist' && (source.mdblistId || source.mdblistSlug)) {
        const pageSize = 24;
        const fetched = await mdblist.fetchManualListItems({
          listId: source.mdblistId,
          listSlug: source.mdblistSlug,
          mediaType: mt,
          sort: (source.sortBy as any) || 'rank',
          order: source.sortHow || 'asc',
          page: cleanPage,
          limit: pageSize
        });
        items = fetched.items;
        providerHasMore = Boolean(fetched.hasMore);

        // Graceful TMDB fallback when MDBList API key is unset or returns empty
        if (items.length === 0 && source.mdblistId) {
          const mdbFallbacks: Record<number, { sortBy: string; filters: Record<string, any> }> = {
            4826: {
              sortBy: 'vote_average.desc',
              filters: { withGenres: '18', withoutGenres: '16,99,28', voteCountGte: 3500, voteAverageGte: 7.8 }
            },
            98389: {
              sortBy: 'vote_count.desc',
              filters: { withoutGenres: '99,16', voteCountGte: 2800, voteAverageGte: 7.6 }
            },
            81101: {
              sortBy: 'popularity.desc',
              filters: { withGenres: '18|36', releaseDateGte: '2010-01-01', voteCountGte: 1200, voteAverageGte: 7.4 }
            },
            98390: {
              sortBy: 'vote_average.desc',
              filters: { withoutGenres: '16,10764,10767,10763', voteCountGte: 1200, voteAverageGte: 8.1 }
            },
            99248: {
              sortBy: 'vote_average.desc',
              filters: { withGenres: '18', withoutGenres: '28,12,16,878', voteCountGte: 700, voteAverageGte: 7.6 }
            },
            165900: {
              sortBy: 'popularity.desc',
              filters: { withGenres: '18', withOriginalLanguage: 'fr|ko|ja|it|de', voteCountGte: 300, voteAverageGte: 7.3 }
            },
            100355: {
              sortBy: 'vote_average.desc',
              filters: { withGenres: '18|9648', withOriginalLanguage: 'fr|it|es|ja|de', voteCountGte: 200, voteAverageGte: 7.1 }
            },
            146624: {
              sortBy: 'popularity.desc',
              filters: { withGenres: '18', releaseDateGte: '2015-01-01', withOriginalLanguage: 'fr|ko|ja|es|it', voteCountGte: 250, voteAverageGte: 7.2 }
            },
            209961: {
              sortBy: 'popularity.desc',
              filters: { withGenres: '18', withoutGenres: '16,35', releaseDateGte: '2000-01-01', voteCountGte: 2000, voteAverageGte: 7.5 }
            },
            209963: {
              sortBy: 'vote_average.desc',
              filters: { withGenres: '35|10402', voteCountGte: 1200, voteAverageGte: 7.3 }
            },
            209964: {
              sortBy: 'popularity.desc',
              filters: { withGenres: '18', withoutGenres: '16,10764,10767,10763', voteCountGte: 800, voteAverageGte: 8.0 }
            },
            129917: {
              sortBy: 'popularity.desc',
              filters: { releaseDateGte: '2021-01-01', withoutGenres: '99,16', voteCountGte: 600, voteAverageGte: 7.2 }
            },
            101881: {
              sortBy: 'vote_average.desc',
              filters: { withoutGenres: '99', voteCountGte: 4500, voteAverageGte: 8.0 }
            },
            101882: {
              sortBy: 'vote_average.desc',
              filters: { withoutGenres: '16,10764,10767,10763', voteCountGte: 1500, voteAverageGte: 8.2 }
            },
            87667: {
              sortBy: 'popularity.desc',
              filters: { withoutGenres: '99,16', voteCountGte: 250 }
            },
            2194: {
              sortBy: 'popularity.desc',
              filters: { withoutGenres: '16,10764,10767,10763', voteCountGte: 150 }
            },
            88469: {
              sortBy: 'popularity.desc',
              filters: { withGenres: '16', withOriginCountry: 'JP', voteCountGte: 40 }
            }
          };
          const fb = mdbFallbacks[source.mdblistId] || {
            sortBy: mt === 'tv' ? 'popularity.desc' : 'vote_average.desc',
            filters: { voteCountGte: 200, ...(source.filters || {}) }
          };
          items = await tmdb.discoverFromCustomFilters(mt, 'DISCOVER', {
            sortBy: fb.sortBy,
            filters: fb.filters,
            page: cleanPage
          });
        }
      } else {
        const flixService = source.filters?.flixpatrolService;
        if (flixService && cleanPage === 1 && /top\s*10/i.test(source.title)) {
          const fpItems = await this.fetchFlixPatrolTop10(String(flixService), mt);
          if (fpItems.length >= 4) {
            items = fpItems;
          }
        }
        if (items.length === 0) {
          if (mtMode === 'all') {
            const [mov, tv] = await Promise.all([
              tmdb.discoverFromCustomFilters('movie', source.tmdbSourceType || 'DISCOVER', {
                tmdbId: source.tmdbId,
                sortBy: source.sortBy,
                filters: source.filters || {},
                page: cleanPage
              }),
              tmdb.discoverFromCustomFilters('tv', source.tmdbSourceType || 'DISCOVER', {
                tmdbId: source.tmdbId,
                sortBy: source.sortBy,
                filters: source.filters || {},
                page: cleanPage
              })
            ]);
            const seen = new Set<string>();
            const maxLen = Math.max(mov.length, tv.length);
            for (let i = 0; i < maxLen && items.length < 24; i++) {
              if (i < mov.length && !seen.has(mov[i].id)) {
                seen.add(mov[i].id);
                items.push(mov[i]);
              }
              if (i < tv.length && !seen.has(tv[i].id)) {
                seen.add(tv[i].id);
                items.push(tv[i]);
              }
            }
          } else {
            items = await tmdb.discoverFromCustomFilters(
              mt,
              source.tmdbSourceType || 'DISCOVER',
              {
                tmdbId: source.tmdbId,
                sortBy: source.sortBy,
                filters: source.filters || {},
                page: cleanPage
              }
            );
          }
        }
      }

      const hasMore =
        source.tmdbSourceType === 'COLLECTION'
          ? false
          : source.provider === 'mdblist' || source.provider === 'trakt' || source.provider === 'addon'
          ? Boolean(providerHasMore || items.length >= 12)
          : items.length >= 12;

      const payload = {
        collection: { id: col.id, name: col.name },
        folder: { id: folder.id, title: folder.title },
        source,
        items,
        page: cleanPage,
        hasMore
      };

      if (items.length > 0) {
        if (this.sourceItemsCache.size >= this.MAX_SOURCE_CACHE_ENTRIES) {
          const oldestKey = this.sourceItemsCache.keys().next().value;
          if (oldestKey) this.sourceItemsCache.delete(oldestKey);
        }
        this.sourceItemsCache.set(cacheKey, {
          data: payload,
          expiry: Date.now() + this.SOURCE_ITEMS_TTL_MS
        });
      }

      return payload;
    };

    const p = runResolve().finally(() => {
      this.sourceItemsInFlight.delete(cacheKey);
    });
    this.sourceItemsInFlight.set(cacheKey, p);
    return p;
  }

  private normalizePlatformKey(rawKey: string): string {
    const clean = String(rawKey || '').trim().toLowerCase();
    const map: Record<string, string> = {
      nfx: 'netflix',
      netflix: 'netflix',
      dnp: 'disney+',
      disney: 'disney+',
      'disney-plus': 'disney+',
      'disney+': 'disney+',
      amp: 'prime video',
      prime: 'prime video',
      'prime-video': 'prime video',
      atp: 'apple tv+',
      'apple-tv': 'apple tv+',
      'apple tv+': 'apple tv+',
      hbm: 'hbo max',
      max: 'hbo max',
      hbo: 'hbo max',
      'hbo-max': 'hbo max',
      hulu: 'hulu',
      pmp: 'paramount+',
      'paramount-plus': 'paramount+',
      'paramount+': 'paramount+',
      pcp: 'peacock',
      peacock: 'peacock',
      'amc-plus': 'amc+',
      'amc+': 'amc+',
      amcplus: 'amc+',
      shudder: 'shudder',
      starz: 'starz',
      'mgm-plus': 'mgm+',
      'mgm+': 'mgm+',
      mgmplus: 'mgm+',
      mubi: 'mubi',
      criterion: 'criterion',
      crunchyroll: 'crunchyroll',
      kitsu: 'crunchyroll',
      'tubi-tv': 'tubi tv',
      tubi: 'tubi tv',
      'pluto-tv': 'pluto tv',
      pluto: 'pluto tv',
      'discovery-plus': 'discovery+',
      'discovery+': 'discovery+',
      crave: 'crave',
      'curiosity-stream': 'curiosity stream',
      'curiosity stream': 'curiosity stream',
      hayu: 'hayu',
      magellan: 'magellan'
    };
    return map[clean] || clean;
  }

  resolvePlatformBrandId(rawKey: string): string {
    const folderTitle = this.normalizePlatformKey(rawKey);
    const brandMap: Record<string, string> = {
      netflix: 'netflix',
      'disney+': 'disney-plus',
      'prime video': 'prime-video',
      'apple tv+': 'apple-tv',
      'hbo max': 'max',
      hulu: 'hulu',
      'paramount+': 'paramount-plus',
      peacock: 'peacock',
      'amc+': 'amc-plus',
      shudder: 'shudder',
      starz: 'starz',
      'mgm+': 'mgm-plus',
      mubi: 'mubi',
      criterion: 'criterion',
      crunchyroll: 'crunchyroll',
      'tubi tv': 'tubi-tv',
      'pluto tv': 'pluto-tv',
      'discovery+': 'discovery-plus',
      crave: 'crave',
      'curiosity stream': 'curiosity-stream',
      hayu: 'hayu',
      magellan: 'magellan'
    };
    return (
      brandMap[folderTitle] ||
      folderTitle.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    );
  }

  getStreamingFolder(platformKey: string): CustomCollectionFolder | null {
    const col = this.getCollectionDetails('collection-ERFS5GWK');
    if (!col) return null;
    const target = this.normalizePlatformKey(platformKey);
    return (
      col.folders.find(f => f.title.toLowerCase() === target) ||
      col.folders.find(f => f.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') === target.replace(/[^a-z0-9]+/g, '-')) ||
      null
    );
  }

  getStreamingFolderOrderedSources(platformKey: string): Array<{
    id: string;
    title: string;
    mediaType: 'movie' | 'tv';
    provider: 'tmdb' | 'mdblist' | 'trakt' | 'addon';
    badge?: string;
    subtitle: string;
  }> {
    const folder = this.getStreamingFolder(platformKey);
    if (!folder) return [];

    const getPriority = (title: string): number => {
      const t = title.trim().toLowerCase();
      if (/^top\s*10/.test(t)) return 1;
      if (/^new(\s|$)/.test(t)) return 2;
      if (/^popular(\s|$)/.test(t) || t === 'docuseries') return 3;
      if (/^top\s*rated/.test(t)) return 4;
      return 5;
    };

    const sorted = folder.sources
      .map((src, idx) => ({ src, idx, priority: getPriority(src.title) }))
      .sort((a, b) => a.priority - b.priority || a.idx - b.idx);

    return sorted.map(({ src }) => ({
      id: src.id,
      title: src.title,
      mediaType: src.mediaType === 'TV' ? ('tv' as const) : ('movie' as const),
      provider: src.provider,
      badge: src.provider === 'mdblist' ? 'MDBList' : src.provider === 'trakt' ? 'Trakt' : undefined,
      subtitle: `${folder.title} · ${src.title}`
    }));
  }

  async resolveStreamingFolderRow(platformKey: string, sourceId: string, page: number = 1) {
    const folder = this.getStreamingFolder(platformKey);
    if (!folder) return null;
    const source = folder.sources.find(s => s.id === sourceId);
    if (!source) return null;
    return this.resolveSourceItems('collection-ERFS5GWK', folder.id, source.id, page);
  }

  private normalizeStudioKey(rawKey: string): string {
    const clean = String(rawKey || '').trim().toLowerCase();
    const map: Record<string, string> = {
      '20th-century': '20th century studios',
      '20th-century-studios': '20th century studios',
      a24: 'a24',
      blumhouse: 'blumhouse productions',
      'blumhouse-productions': 'blumhouse productions',
      dc: 'dc',
      'dc-studios': 'dc',
      dreamworks: 'dreamworks pictures',
      'dreamworks-animation': 'dreamworks pictures',
      'dreamworks-pictures': 'dreamworks pictures',
      'focus-features': 'focus features',
      illumination: 'illumination',
      lionsgate: 'lionsgate',
      lucasfilm: 'lucasfilm ltd.',
      'lucasfilm-ltd': 'lucasfilm ltd.',
      marvel: 'marvel studios',
      'marvel-studios': 'marvel studios',
      mgm: 'mgm',
      'new-line': 'new line cinema',
      'new-line-cinema': 'new line cinema',
      paramount: 'paramount pictures',
      'paramount-pictures': 'paramount pictures',
      pixar: 'pixar',
      searchlight: 'searchlight pictures',
      'searchlight-pictures': 'searchlight pictures',
      sony: 'sony pictures',
      'sony-pictures': 'sony pictures',
      ghibli: 'studio ghibli',
      'studio-ghibli': 'studio ghibli',
      universal: 'universal pictures',
      'universal-pictures': 'universal pictures',
      disney: 'walt disney studio',
      'walt-disney': 'walt disney studio',
      'walt-disney-pictures': 'walt disney studio',
      'warner-bros': 'warner bros. entertainment',
      'warner-bros-pictures': 'warner bros. entertainment'
    };
    return map[clean] || clean;
  }

  getStudioFolder(brandKey: string): CustomCollectionFolder | null {
    const col = this.getCollectionDetails('collection-XB14SDA2');
    if (!col) return null;
    const target = this.normalizeStudioKey(brandKey);
    const targetSlug = target.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return (
      col.folders.find(f => f.title.toLowerCase() === target) ||
      col.folders.find(
        f => f.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') === targetSlug
      ) ||
      null
    );
  }

  getStudioFolderOrderedSources(brandKey: string): Array<{
    id: string;
    title: string;
    mediaType: 'movie' | 'tv';
    provider: 'tmdb' | 'mdblist' | 'trakt' | 'addon';
    badge?: string;
    subtitle: string;
  }> {
    const folder = this.getStudioFolder(brandKey);
    if (!folder) return [];
    return folder.sources.map(src => ({
      id: src.id,
      title: src.title,
      mediaType: src.mediaType === 'TV' ? ('tv' as const) : ('movie' as const),
      provider: src.provider,
      badge: src.provider === 'mdblist' ? 'MDBList' : src.provider === 'trakt' ? 'Trakt' : undefined,
      subtitle: `${folder.title} · ${src.title}`
    }));
  }

  async resolveStudioFolderRow(brandKey: string, sourceId: string, page: number = 1) {
    const folder = this.getStudioFolder(brandKey);
    if (!folder) return null;
    const source = folder.sources.find(s => s.id === sourceId);
    if (!source) return null;
    return this.resolveSourceItems('collection-XB14SDA2', folder.id, source.id, page);
  }

  private normalizeNetworkKey(rawKey: string): string {
    const clean = String(rawKey || '').trim().toLowerCase();
    const map: Record<string, string> = {
      'adult-swim': 'adult swim',
      'cartoon-network': 'cartoon network',
      cbc: 'cbc',
      cbs: 'cbs',
      fox: 'fox',
      freeform: 'freeform',
      hbo: 'hbo',
      history: 'history',
      ifc: 'ifc',
      itv: 'itv',
      itv2: 'itv2',
      jtbc: 'jtbc',
      'sll-jtbc': 'jtbc',
      mtv: 'mtv',
      nbc: 'nbc',
      nickelodeon: 'nickelodeon',
      own: 'own',
      oxygen: 'oxygen',
      'paramount-network': 'paramount network',
      pbs: 'pbs',
      showtime: 'showtime',
      starz: 'starz',
      sundancetv: 'sundancetv',
      'sundance-tv': 'sundancetv',
      tbs: 'tbs',
      'the-cw': 'the cw',
      cw: 'the cw',
      'tokyo-mx': 'tokyo mx',
      trutv: 'trutv',
      'tv-land': 'tv land',
      'tv-tokyo': 'tv tokyo',
      tvn: 'tvn'
    };
    return map[clean] || clean;
  }

  getNetworkFolder(brandKey: string): CustomCollectionFolder | null {
    const col = this.getCollectionDetails('27bda92a-f626-4093-a2ba-0a32dc09437a');
    if (!col) return null;
    const target = this.normalizeNetworkKey(brandKey);
    const targetSlug = target.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return (
      col.folders.find(f => f.title.toLowerCase() === target) ||
      col.folders.find(
        f => f.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') === targetSlug
      ) ||
      null
    );
  }

  getNetworkFolderOrderedSources(brandKey: string): Array<{
    id: string;
    title: string;
    mediaType: 'movie' | 'tv';
    provider: 'tmdb' | 'mdblist' | 'trakt' | 'addon';
    badge?: string;
    subtitle: string;
  }> {
    const folder = this.getNetworkFolder(brandKey);
    if (!folder) return [];
    return folder.sources.map(src => ({
      id: src.id,
      title: src.title,
      mediaType: src.mediaType === 'TV' ? ('tv' as const) : ('movie' as const),
      provider: src.provider,
      badge: src.provider === 'mdblist' ? 'MDBList' : src.provider === 'trakt' ? 'Trakt' : undefined,
      subtitle: `${folder.title} · ${src.title}`
    }));
  }

  async resolveNetworkFolderRow(brandKey: string, sourceId: string, page: number = 1) {
    const folder = this.getNetworkFolder(brandKey);
    if (!folder) return null;
    const source = folder.sources.find(s => s.id === sourceId);
    if (!source) return null;
    return this.resolveSourceItems('27bda92a-f626-4093-a2ba-0a32dc09437a', folder.id, source.id, page);
  }

  getBrandCollectionOrderedSources(
    category: string,
    brandKey: string
  ): Array<{
    id: string;
    title: string;
    mediaType: 'movie' | 'tv';
    provider: 'tmdb' | 'mdblist' | 'trakt' | 'addon';
    badge?: string;
    subtitle: string;
  }> {
    if (category === 'ott') return this.getStreamingFolderOrderedSources(brandKey);
    if (category === 'studio') return this.getStudioFolderOrderedSources(brandKey);
    if (category === 'network') return this.getNetworkFolderOrderedSources(brandKey);
    if (category === 'kdrama-studio') {
      const net = this.getNetworkFolderOrderedSources(brandKey);
      return net.length > 0 ? net : this.getStudioFolderOrderedSources(brandKey);
    }
    if (category === 'anime-studio') {
      return this.getStudioFolderOrderedSources(brandKey);
    }
    return [];
  }

  async resolveBrandCollectionRow(
    category: string,
    brandKey: string,
    sourceId: string,
    page: number = 1
  ) {
    if (category === 'studio' || category === 'anime-studio') {
      return (
        (await this.resolveStudioFolderRow(brandKey, sourceId, page)) ||
        (await this.resolveStreamingFolderRow(brandKey, sourceId, page))
      );
    }
    if (category === 'network' || category === 'kdrama-studio') {
      return (
        (await this.resolveNetworkFolderRow(brandKey, sourceId, page)) ||
        (await this.resolveStudioFolderRow(brandKey, sourceId, page)) ||
        (await this.resolveStreamingFolderRow(brandKey, sourceId, page))
      );
    }
    return (
      (await this.resolveStreamingFolderRow(brandKey, sourceId, page)) ||
      (await this.resolveStudioFolderRow(brandKey, sourceId, page)) ||
      (await this.resolveNetworkFolderRow(brandKey, sourceId, page))
    );
  }


  getOttChipsForPlatform(platformKey: string): {
    types: ('movie' | 'series')[];
    chips: OttCollectionChipSpec[];
  } | null {
    const folder = this.getStreamingFolder(platformKey);
    if (!folder) return null;

    const hasMovie = folder.sources.some(s => s.mediaType === 'MOVIE');
    const hasTv = folder.sources.some(s => s.mediaType === 'TV');
    const types: ('movie' | 'series')[] = [];
    if (hasMovie) types.push('movie');
    if (hasTv) types.push('series');
    if (types.length === 0) types.push('movie', 'series');

    const groupMap = new Map<string, OttCollectionChipSpec>();

    const normalizeTabLabel = (rawTitle: string): { label: string; sub: string } => {
      const stripped = rawTitle
        .replace(/\s+(Movies|Series|Documentaries|Docuseries)$/i, '')
        .replace(/\s+Today$/i, '')
        .trim();
      if (/^popular$/i.test(stripped) || /^popular documentaries$/i.test(rawTitle) || /^docuseries$/i.test(rawTitle)) {
        return { label: 'Popular', sub: 'popular' };
      }
      if (/^new$/i.test(stripped) || /^new documentaries$/i.test(rawTitle) || /^new docuseries$/i.test(rawTitle)) {
        return { label: 'New Releases', sub: 'new' };
      }
      if (/^top 10$/i.test(stripped) || /^top 10 today$/i.test(rawTitle)) {
        return { label: 'Top 10 Today', sub: 'top-10' };
      }
      if (/^top rated$/i.test(stripped)) {
        return { label: 'Top Rated', sub: 'top-rated' };
      }
      const sub = stripped
        .toLowerCase()
        .replace(/&/g, 'and')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      return { label: stripped, sub };
    };

    for (const src of folder.sources) {
      const { label, sub } = normalizeTabLabel(src.title);
      const existing = groupMap.get(sub) || {
        id: sub,
        label,
        sub
      };
      if (src.mediaType === 'MOVIE' && !existing.movieSourceId) {
        existing.movieSourceId = src.id;
      } else if (src.mediaType === 'TV' && !existing.tvSourceId) {
        existing.tvSourceId = src.id;
      }
      groupMap.set(sub, existing);
    }

    const chips = Array.from(groupMap.values()).map(chip => ({
      ...chip,
      forceType: chip.tvSourceId && !chip.movieSourceId ? ('series' as const) : chip.movieSourceId && !chip.tvSourceId ? ('movie' as const) : undefined
    }));

    return { types, chips };
  }

  async resolveOttCatalogSource(
    platformKey: string,
    mediaType: 'movie' | 'tv',
    opts: { sub?: string; sourceId?: string; page?: number } = {}
  ): Promise<{ items: NormalizedMediaStub[]; source: CustomCollectionSource } | null> {
    const folder = this.getStreamingFolder(platformKey);
    if (!folder) return null;

    const mtUpper: 'MOVIE' | 'TV' = mediaType === 'tv' ? 'TV' : 'MOVIE';
    const page = Math.max(1, opts.page || 1);

    let chosen: CustomCollectionSource | undefined;
    if (opts.sourceId) {
      chosen = folder.sources.find(s => s.id === opts.sourceId);
    }

    if (!chosen && opts.sub && opts.sub !== 'all') {
      const subLower = opts.sub.trim().toLowerCase();
      const subAliases: Record<string, string[]> = {
        'top-10': ['top 10', 'top 10 today'],
        recent: ['new'],
        new: ['new'],
        'top-rated': ['top rated'],
        popular: ['popular', 'docuseries'],
        'sci-fi': ['science fiction', 'sci-fi'],
        kdrama: ['k-drama', 'kdrama'],
        'k-drama': ['k-drama', 'kdrama'],
        music: ['music / musical', 'music'],
        'stand-up-comedy': ['stand-up comedy'],
        'romantic-comedy': ['romantic comedy'],
        'nature-documentary': ['nature documentary']
      };
      const matchTerms = subAliases[subLower] || [subLower.replace(/-/g, ' ')];

      chosen =
        folder.sources.find(s => {
          if (s.mediaType !== mtUpper) return false;
          const base = s.title.replace(/\s+(Movies|Series|Documentaries|Docuseries)$/i, '').trim().toLowerCase();
          return matchTerms.some(t => base === t || base.includes(t));
        }) ||
        folder.sources.find(s => {
          const base = s.title.replace(/\s+(Movies|Series|Documentaries|Docuseries)$/i, '').trim().toLowerCase();
          return matchTerms.some(t => base === t);
        });
    }

    if (!chosen) {
      // Default view: Popular for this mediaType, or first source matching mediaType
      chosen =
        folder.sources.find(s => s.mediaType === mtUpper && /^popular/i.test(s.title)) ||
        folder.sources.find(s => s.mediaType === mtUpper && /docuseries/i.test(s.title)) ||
        folder.sources.find(s => s.mediaType === mtUpper) ||
        folder.sources[0];
    }

    if (!chosen) return null;
    const resolved = await this.resolveSourceItems('collection-ERFS5GWK', folder.id, chosen.id, page);
    if (!resolved) return null;
    return { items: resolved.items, source: resolved.source };
  }

  getOttPlatformsFromCollection() {
    const col = this.getCollectionDetails('collection-ERFS5GWK');
    if (!col) return [];

    const PLATFORM_META: Record<
      string,
      { id: string; color: string; badgeColor: string; icon: string; description: string }
    > = {
      netflix: {
        id: 'nfx',
        color: 'from-red-600 via-rose-700 to-black',
        badgeColor: 'bg-red-500/20 text-red-400 border-red-500/30',
        icon: 'N',
        description: 'Netflix Originals, trending blockbusters, series and exclusives.'
      },
      'apple tv+': {
        id: 'atp',
        color: 'from-zinc-500 via-zinc-800 to-black',
        badgeColor: 'bg-zinc-400/20 text-zinc-300 border-zinc-400/30',
        icon: 'TV',
        description: 'Award-winning prestige television, high-concept sci-fi, and feature films.'
      },
      hulu: {
        id: 'hulu',
        color: 'from-emerald-500 via-teal-800 to-black',
        badgeColor: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
        icon: 'HULU',
        description: 'Hulu Originals, FX hits, true crime & next-day television.'
      },
      'prime video': {
        id: 'amp',
        color: 'from-sky-500 via-blue-700 to-black',
        badgeColor: 'bg-sky-500/20 text-sky-400 border-sky-500/30',
        icon: 'PV',
        description: 'Amazon Prime Video Originals, global releases and series.'
      },
      'amc+': {
        id: 'amc-plus',
        color: 'from-emerald-600 via-zinc-900 to-black',
        badgeColor: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
        icon: 'AMC+',
        description: 'Walking Dead universe, prestige drama & Sundance indie cinema.'
      },
      crave: {
        id: 'crave',
        color: 'from-blue-600 via-indigo-900 to-black',
        badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
        icon: 'CRV',
        description: 'HBO & Max originals, Canadian comedy & theatrical premieres.'
      },
      criterion: {
        id: 'criterion',
        color: 'from-zinc-500 via-neutral-900 to-black',
        badgeColor: 'bg-zinc-400/20 text-zinc-200 border-zinc-400/30',
        icon: 'CC',
        description: 'Restored cinema classics, New Hollywood & international icons.'
      },
      crunchyroll: {
        id: 'crunchyroll',
        color: 'from-orange-500 via-amber-800 to-black',
        badgeColor: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
        icon: 'CR',
        description: 'World’s largest anime library — simulcasts, top series & films.'
      },
      'curiosity stream': {
        id: 'curiosity-stream',
        color: 'from-amber-500 via-stone-900 to-black',
        badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
        icon: 'CS',
        description: 'Award-winning science, space, history & nature documentaries.'
      },
      'discovery+': {
        id: 'discovery-plus',
        color: 'from-sky-600 via-blue-950 to-black',
        badgeColor: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
        icon: 'DISC',
        description: 'Nature documentaries, true crime, history & exploration.'
      },
      'disney+': {
        id: 'dnp',
        color: 'from-blue-600 via-indigo-800 to-black',
        badgeColor: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
        icon: 'D+',
        description: 'Disney, Marvel Cinematic Universe, Star Wars, Pixar & National Geographic.'
      },
      hayu: {
        id: 'hayu',
        color: 'from-pink-600 via-purple-900 to-black',
        badgeColor: 'bg-pink-500/20 text-pink-300 border-pink-500/30',
        icon: 'HAYU',
        description: 'All-reality TV franchises, pop culture & docu-soaps.'
      },
      'hbo max': {
        id: 'hbm',
        color: 'from-purple-600 via-violet-800 to-black',
        badgeColor: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
        icon: 'MAX',
        description: 'Warner Bros, HBO prestige drama, DC Universe & classic cinema.'
      },
      magellan: {
        id: 'magellan',
        color: 'from-cyan-600 via-slate-900 to-black',
        badgeColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
        icon: 'MAG',
        description: 'Ad-free factual documentaries, history & space series.'
      },
      'mgm+': {
        id: 'mgm-plus',
        color: 'from-amber-600 via-stone-900 to-black',
        badgeColor: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
        icon: 'MGM+',
        description: 'MGM studio classics, sci-fi horror & crime dramas.'
      },
      mubi: {
        id: 'mubi',
        color: 'from-blue-600 via-indigo-950 to-black',
        badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
        icon: 'MUBI',
        description: 'Hand-picked auteur cinema, festival winners & world classics.'
      },
      'paramount+': {
        id: 'pmp',
        color: 'from-blue-600 via-blue-900 to-black',
        badgeColor: 'bg-blue-600/20 text-blue-400 border-blue-600/30',
        icon: 'P+',
        description: 'Star Trek universe, Paramount blockbusters & Taylor Sheridan hits.'
      },
      peacock: {
        id: 'pcp',
        color: 'from-emerald-500 via-teal-800 to-black',
        badgeColor: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
        icon: '🦚',
        description: 'Universal Pictures, NBC hits, mystery & true crime.'
      },
      'pluto tv': {
        id: 'pluto-tv',
        color: 'from-yellow-500 via-zinc-900 to-black',
        badgeColor: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
        icon: 'PLUTO',
        description: 'Classic movies, sci-fi icons, detective dramas & comedy.'
      },
      shudder: {
        id: 'shudder',
        color: 'from-red-700 via-zinc-950 to-black',
        badgeColor: 'bg-red-600/20 text-red-400 border-red-500/30',
        icon: 'SHD',
        description: 'Curated horror, cult terror, supernatural & dark thrillers.'
      },
      starz: {
        id: 'starz',
        color: 'from-slate-600 via-sky-900 to-black',
        badgeColor: 'bg-sky-500/20 text-sky-400 border-sky-500/30',
        icon: 'STRZ',
        description: 'Bold original dramas, period epics & blockbuster movies.'
      },
      'tubi tv': {
        id: 'tubi-tv',
        color: 'from-orange-500 via-purple-900 to-black',
        badgeColor: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
        icon: 'TUBI',
        description: 'Deep catalog of cult favorites, action, horror & series.'
      }
    };

    return col.folders.map(folder => {
      const key = folder.title.trim().toLowerCase();
      const meta = PLATFORM_META[key] || {
        id: key.replace(/[^a-z0-9]+/g, '-'),
        color: 'from-amber-600 via-zinc-900 to-black',
        badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
        icon: folder.title.slice(0, 3).toUpperCase(),
        description: `${folder.title} curated movies & series.`
      };
      const dynamicConfig = this.getOttChipsForPlatform(meta.id) || this.getOttChipsForPlatform(folder.title);
      const rows = this.getStreamingFolderOrderedSources(meta.id);
      return {
        id: meta.id,
        brandId: this.resolvePlatformBrandId(meta.id),
        folderId: folder.id,
        name: folder.title,
        color: meta.color,
        badgeColor: meta.badgeColor,
        icon: meta.icon,
        description: meta.description,
        types: dynamicConfig?.types || (['movie', 'series'] as ('movie' | 'series')[]),
        chips: dynamicConfig?.chips || [],
        rows,
        sourceCount: folder.sources.length
      };
    });
  }

  getGenreCollectionFolder(slugOrName: string): CustomCollectionFolder | null {
    const col = this.getCollectionDetails('collection-HFTCV0TA');
    if (!col) return null;
    const clean = String(slugOrName || '').trim().toLowerCase();
    const aliasMap: Record<string, string> = {
      'sci-fi': 'science fiction',
      scifi: 'science fiction',
      'science-fiction': 'science fiction',
      history: 'history',
      historical: 'history',
      kdrama: 'k-drama',
      'k-drama': 'k-drama',
      'martial-arts': 'martial arts',
      music: 'music / musical',
      musical: 'music / musical',
      'music-musical': 'music / musical',
      'romantic-comedy': 'romantic comedy',
      romcom: 'romantic comedy',
      'stand-up-comedy': 'stand-up comedy',
      standup: 'stand-up comedy',
      superhero: 'superhero',
      sports: 'sports',
      sport: 'sports'
    };
    const target = aliasMap[clean] || clean.replace(/-/g, ' ');
    return (
      col.folders.find(f => f.title.toLowerCase() === target) ||
      col.folders.find(f => f.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') === clean) ||
      null
    );
  }

  getGenreExtraSources(slugOrName: string): CustomCollectionSource[] {
    const folder = this.getGenreCollectionFolder(slugOrName);
    if (!folder) return [];
    const standardPrefixes = ['new ', 'popular movies', 'popular series', 'top all time ', 'top of the year '];
    return folder.sources.filter(s => {
      const lower = s.title.toLowerCase();
      return !standardPrefixes.some(p => lower.startsWith(p));
    });
  }

  async resolveGenreExtraSource(
    slugOrName: string,
    sourceId: string,
    page: number = 1
  ): Promise<{ source: CustomCollectionSource; items: NormalizedMediaStub[] } | null> {
    const folder = this.getGenreCollectionFolder(slugOrName);
    if (!folder) return null;
    const src = folder.sources.find(s => s.id === sourceId);
    if (!src) return null;
    const res = await this.resolveSourceItems('collection-HFTCV0TA', folder.id, src.id, page);
    if (!res) return null;
    return { source: res.source, items: res.items };
  }

  async resolveGenreFromCollection(
    slugOrName: string,
    bucket: 'recent' | 'popular' | 'top' | 'top_year',
    mediaType: 'all' | 'movie' | 'tv',
    opts: {
      page?: number;
      minRating?: number;
      minYear?: number;
      maxYear?: number;
      sortByOverride?: string;
    } = {}
  ): Promise<{ items: NormalizedMediaStub[]; folderTitle: string; sourceTitle: string } | null> {
    const folder = this.getGenreCollectionFolder(slugOrName);
    if (!folder) return null;

    const page = Math.max(1, opts.page || 1);
    const prefixMap: Record<string, string> = {
      recent: 'New',
      popular: 'Popular',
      top: 'Top All Time',
      top_year: 'Top of the Year'
    };
    const prefix = prefixMap[bucket] || 'Popular';

    const findForType = (mt: 'MOVIE' | 'TV') =>
      folder.sources.find(s => s.mediaType === mt && s.title.toLowerCase().startsWith(prefix.toLowerCase())) ||
      folder.sources.find(s => s.mediaType === mt && s.title.toLowerCase().includes('popular')) ||
      folder.sources.find(s => s.mediaType === mt);

    const runWithOverrides = async (src: CustomCollectionSource, mt: 'movie' | 'tv') => {
      const filters: Record<string, any> = { ...(src.filters || {}) };
      if (opts.minRating && opts.minRating > 0) {
        filters['vote_average.gte'] = opts.minRating;
      }
      if (opts.minYear) {
        const gteKey = mt === 'movie' ? 'primary_release_date.gte' : 'first_air_date.gte';
        filters[gteKey] = `${opts.minYear}-01-01`;
        delete filters.releaseDateGte;
      }
      if (opts.maxYear) {
        const lteKey = mt === 'movie' ? 'primary_release_date.lte' : 'first_air_date.lte';
        filters[lteKey] = `${opts.maxYear}-12-31`;
        delete filters.releaseDateLte;
      }
      let sortBy = opts.sortByOverride || src.sortBy || 'popularity.desc';
      if (sortBy === 'release_date.desc') {
        sortBy = mt === 'tv' ? 'first_air_date.desc' : 'primary_release_date.desc';
      }
      return tmdb.discoverFromCustomFilters(mt, src.tmdbSourceType || 'DISCOVER', {
        tmdbId: src.tmdbId,
        sortBy,
        filters,
        page
      });
    };

    if (mediaType === 'movie') {
      const mSrc = findForType('MOVIE');
      if (!mSrc) return null;
      const items = await runWithOverrides(mSrc, 'movie');
      return { items, folderTitle: folder.title, sourceTitle: mSrc.title };
    }

    if (mediaType === 'tv') {
      const tSrc = findForType('TV');
      if (!tSrc) return null;
      const items = await runWithOverrides(tSrc, 'tv');
      return { items, folderTitle: folder.title, sourceTitle: tSrc.title };
    }

    const mSrc = findForType('MOVIE');
    const tSrc = findForType('TV');
    const [movies, tvShows] = await Promise.all([
      mSrc ? runWithOverrides(mSrc, 'movie') : Promise.resolve([]),
      tSrc ? runWithOverrides(tSrc, 'tv') : Promise.resolve([])
    ]);

    const combined: NormalizedMediaStub[] = [];
    const seen = new Set<string>();
    const maxLen = Math.max(movies.length, tvShows.length);
    for (let i = 0; i < maxLen; i++) {
      if (i < movies.length && !seen.has(movies[i].id)) {
        seen.add(movies[i].id);
        combined.push(movies[i]);
      }
      if (i < tvShows.length && !seen.has(tvShows[i].id)) {
        seen.add(tvShows[i].id);
        combined.push(tvShows[i]);
      }
    }

    return {
      items: combined.slice(0, 24),
      folderTitle: folder.title,
      sourceTitle: `Popular ${folder.title}`
    };
  }

  async resolveManualHomeRow(
    row: ManualHomeRow,
    page: number = 1
  ): Promise<{ items: NormalizedMediaStub[]; hasMore: boolean }> {
    const cleanPage = Math.max(1, page);
    const limit = 24;

    if (row.provider === 'mdblist') {
      const res = await mdblist.fetchManualListItems({
        listId: row.mdblistId,
        listSlug: row.mdblistSlug,
        mediaType: row.mediaType || 'all',
        sort: row.mdblistSort || 'rank',
        order: row.mdblistOrder || 'asc',
        page: cleanPage,
        limit
      });
      return res;
    }

    if (row.provider === 'trakt') {
      const res = await trakt.fetchCatalog({
        feed: row.traktFeed || (row.traktListSlug || row.traktListId ? 'list' : 'trending'),
        mediaType: row.mediaType || 'all',
        username: row.traktUsername,
        listSlug: row.traktListSlug,
        listId: row.traktListId,
        page: cleanPage,
        limit
      });
      return { items: res.items, hasMore: res.hasMore };
    }

    // TMDB manual row
    const feed = row.tmdbFeed || 'discover';
    const mtMode = row.mediaType || 'all';

    if (feed === 'trending') {
      const items = await tmdb.getTrending(mtMode, 'week', cleanPage);
      return { items, hasMore: items.length >= 12 };
    }
    if (feed === 'now_playing') {
      const items = await tmdb.getNowPlayingInTheaters(cleanPage);
      return { items, hasMore: items.length >= 12 };
    }
    if (feed === 'upcoming') {
      const items = await tmdb.getUpcoming(cleanPage);
      return { items, hasMore: items.length >= 12 };
    }
    if (feed === 'collection' && row.tmdbId) {
      const items = await tmdb.discoverFromCustomFilters('movie', 'COLLECTION', {
        tmdbId: row.tmdbId,
        page: cleanPage
      });
      return { items, hasMore: false };
    }
    if (feed === 'list' && row.tmdbId) {
      const targetMt = mtMode === 'tv' ? 'tv' : 'movie';
      const items = await tmdb.discoverFromCustomFilters(targetMt, 'LIST', {
        tmdbId: row.tmdbId,
        sortBy: row.tmdbSort || 'original',
        page: cleanPage
      });
      return { items, hasMore: items.length >= 12 };
    }
    if (feed === 'popular') {
      if (mtMode === 'movie' || mtMode === 'tv') {
        const items =
          mtMode === 'movie'
            ? await tmdb.getPopularMovies(cleanPage)
            : await tmdb.getPopularSeries(cleanPage);
        return { items, hasMore: items.length >= 12 };
      }
      const [mov, tv] = await Promise.all([
        tmdb.getPopularMovies(cleanPage),
        tmdb.getPopularSeries(cleanPage)
      ]);
      const merged: NormalizedMediaStub[] = [];
      const maxLen = Math.max(mov.length, tv.length);
      for (let i = 0; i < maxLen && merged.length < limit; i++) {
        if (i < mov.length) merged.push(mov[i]);
        if (i < tv.length && merged.length < limit) merged.push(tv[i]);
      }
      return { items: merged, hasMore: merged.length >= 12 };
    }
    if (feed === 'top_rated') {
      if (mtMode === 'movie' || mtMode === 'tv') {
        const items = await tmdb.getTopRated(mtMode, cleanPage);
        return { items, hasMore: items.length >= 12 };
      }
      const [mov, tv] = await Promise.all([
        tmdb.getTopRated('movie', cleanPage),
        tmdb.getTopRated('tv', cleanPage)
      ]);
      const merged: NormalizedMediaStub[] = [];
      const maxLen = Math.max(mov.length, tv.length);
      for (let i = 0; i < maxLen && merged.length < limit; i++) {
        if (i < mov.length) merged.push(mov[i]);
        if (i < tv.length && merged.length < limit) merged.push(tv[i]);
      }
      return { items: merged, hasMore: merged.length >= 12 };
    }

    // TMDB Discover with custom filters
    const filters: Record<string, any> = {};
    if (row.tmdbGenres) filters.withGenres = row.tmdbGenres;
    if (row.tmdbMinRating && row.tmdbMinRating > 0) filters.voteAverageGte = row.tmdbMinRating;
    if (row.tmdbMinYear) filters.releaseDateGte = `${row.tmdbMinYear}-01-01`;
    if (row.tmdbMaxYear) filters.releaseDateLte = `${row.tmdbMaxYear}-12-31`;
    if (row.tmdbLanguage) filters.withOriginalLanguage = row.tmdbLanguage;
    if (row.tmdbCountry) filters.withOriginCountry = row.tmdbCountry;
    const sortBy = row.tmdbSort || 'popularity.desc';
    if (sortBy === 'vote_average.desc') {
      filters.voteCountGte = 250;
    } else if (sortBy.includes('date.desc')) {
      filters.voteCountGte = 10;
    } else {
      filters.voteCountGte = 40;
    }
    if (mtMode === 'movie' || mtMode === 'tv') {
      const items = await tmdb.discoverFromCustomFilters(mtMode, 'DISCOVER', {
        sortBy,
        filters,
        page: cleanPage
      });
      return { items, hasMore: items.length >= 12 };
    }

    const [mov, tv] = await Promise.all([
      tmdb.discoverFromCustomFilters('movie', 'DISCOVER', { sortBy, filters, page: cleanPage }),
      tmdb.discoverFromCustomFilters('tv', 'DISCOVER', {
        sortBy,
        filters: { ...filters, withoutGenres: '16,10764,10767,10763' },
        page: cleanPage
      })
    ]);
    const merged: NormalizedMediaStub[] = [];
    const maxLen = Math.max(mov.length, tv.length);
    for (let i = 0; i < maxLen && merged.length < limit; i++) {
      if (i < mov.length) merged.push(mov[i]);
      if (i < tv.length && merged.length < limit) merged.push(tv[i]);
    }
    return { items: merged, hasMore: merged.length >= 12 };
  }

  async resolveManualHomeRowById(
    rowId: string,
    page: number = 1
  ): Promise<{ row: ManualHomeRow; items: NormalizedMediaStub[]; hasMore: boolean } | null> {
    const cleanId = rowId.startsWith('manual-row:') ? rowId.slice('manual-row:'.length) : rowId;
    const row = db.getManualHomeRow(cleanId);
    if (!row) return null;
    const resolved = await this.resolveManualHomeRow(row, page);
    return { row, items: resolved.items, hasMore: resolved.hasMore };
  }

  invalidateFeaturedHomeRowsCache() {
    this.featuredRowsCache = null;
  }

  async getFeaturedHomeRows(): Promise<
    Array<{ id: string; title: string; subtitle?: string; provider?: string; items: NormalizedMediaStub[] }>
  > {
    if (this.featuredRowsCache && this.featuredRowsCache.expiry > Date.now()) {
      return this.featuredRowsCache.data;
    }
    if (this.featuredRowsInFlight) {
      return this.featuredRowsInFlight;
    }

    const resolveRows = async () => {
      const manualRows = db.getManualHomeRows().filter(r => r.enabled !== false);
      if (manualRows.length === 0) return [];

      const resolved = await Promise.all(
        manualRows.map(async row => {
          try {
            const res = await this.resolveManualHomeRow(row, 1);
            const providerLabel =
              row.provider === 'mdblist' ? 'MDBList' : row.provider === 'trakt' ? 'Trakt' : 'TMDB';
            return {
              id: `manual-row:${row.id}`,
              title: row.title,
              subtitle: row.subtitle || `${providerLabel} · Manual Row`,
              provider: row.provider,
              items: res.items
            };
          } catch (err) {
            console.warn(`[CustomCollections] Manual row "${row.title}" failed:`, err);
            return null;
          }
        })
      );

      const finalRows = resolved.filter((r): r is NonNullable<typeof r> => Boolean(r && r.items.length > 0));
      this.featuredRowsCache = { data: finalRows, expiry: Date.now() + 5 * 60 * 1000 };
      return finalRows;
    };

    this.featuredRowsInFlight = resolveRows().finally(() => {
      this.featuredRowsInFlight = null;
    });
    return this.featuredRowsInFlight;
  }

  getCuratedHubsDirectory() {
    const { collections } = this.loadAndSanitize();
    const findCol = (id: string) => collections.find(c => c.id === id);

    const asianOrder = [
      'folder-FZ3RIQ1V',
      'folder-2VP221Y7',
      'folder-JLYZGV7Z',
      'folder-LHFRZV64',
      'folder-Y0KO0JXK',
      'folder-RN6L9OKY',
      'folder-7C9RNJ3U',
      'folder-CNVEC5EE',
      'folder-369A49J9',
      'folder-NXN7P4SZ',
      'folder-FVCF354Y',
      'folder-UJU5PHHC',
      'folder-10NNKWPU'
    ];

    const buildHub = (
      def: {
        id: string;
        name: string;
        badge: string;
        subtitle: string;
        route: string;
        fallbackCount: number;
      },
      folders: CustomCollectionFolder[]
    ) => {
      const leadArt = folders.find(f => f.coverImageUrl || f.heroBackdropUrl) || folders[0];
      const sourceCount = folders.reduce((sum, f) => sum + f.sources.length, 0);
      return {
        id: def.id,
        name: def.name,
        badge: def.badge,
        subtitle: def.subtitle,
        route: def.route,
        folderCount: folders.length || def.fallbackCount,
        sourceCount,
        tileShape: leadArt?.tileShape || 'LANDSCAPE',
        coverImageUrl: leadArt?.coverImageUrl,
        titleLogoUrl: leadArt?.titleLogoUrl,
        heroBackdropUrl: leadArt?.heroBackdropUrl || leadArt?.coverImageUrl,
        previewFolders: folders.slice(0, 8).map(f => ({
          id: f.id,
          title: f.title,
          sourceCount: f.sources.length,
          tileShape: f.tileShape || 'LANDSCAPE',
          hideTitle: f.hideTitle,
          coverImageUrl: f.coverImageUrl,
          titleLogoUrl: f.titleLogoUrl,
          heroBackdropUrl: f.heroBackdropUrl,
          route: `${def.id === 'genres' ? '/hub/genres' : def.route}/${encodeURIComponent(f.id)}`
        }))
      };
    };

    const asianCol = findCol('collection-R69FJM5K');
    const asianFolders = asianOrder
      .map(id => asianCol?.folders.find(f => f.id === id))
      .filter((f): f is CustomCollectionFolder => Boolean(f));

    return [
      buildHub(
        {
          id: 'anime',
          name: 'Anime Hub',
          badge: 'Curated Anime',
          subtitle: 'Shonen Battles, Studio Spotlights, Isekai, Slice of Life & Sports Anime',
          route: '/anime',
          fallbackCount: 6
        },
        findCol('collection-b530d60c')?.folders || []
      ),
      buildHub(
        {
          id: 'genres',
          name: 'Genres Hub',
          badge: `${findCol('collection-HFTCV0TA')?.folders.length || 24} Genres`,
          subtitle: 'Action, Sci-Fi, Horror, Romance, Thriller, K-Drama, Anime & Iconic Categories',
          route: '/genres',
          fallbackCount: 24
        },
        findCol('collection-HFTCV0TA')?.folders || []
      ),
      buildHub(
        {
          id: 'moods',
          name: 'Moods & Vibes',
          badge: 'Mood Discovery',
          subtitle: 'Cozy & Comforting, Mind-Bending, Adrenaline Rush, Slow Burn, Tearjerkers & Vibes',
          route: '/moods',
          fallbackCount: 10
        },
        findCol('collection-3UOL2OFV')?.folders || []
      ),
      buildHub(
        {
          id: 'themes',
          name: 'Themes & Adaptations',
          badge: 'Based On & Themes',
          subtitle: 'True Stories, Video Games, Books, Comics, Mythology & Anime Adaptations',
          route: '/themes',
          fallbackCount: 12
        },
        findCol('collection-BASEDON1')?.folders || []
      ),
      buildHub(
        {
          id: 'horror-vault',
          name: 'Horror Vault',
          badge: `${findCol('collection-HORROR01')?.folders.length || 20} Vaults`,
          subtitle: 'Cosmic Dread, Found Footage, Slashers, Folk Horror, Psychological & Cult Classics',
          route: '/hub/horror-vault',
          fallbackCount: 20
        },
        findCol('collection-HORROR01')?.folders || []
      ),
      buildHub(
        {
          id: 'themes-and-subgenres',
          name: 'Themes & Subgenres',
          badge: `${findCol('collection-THEMES01')?.folders.length || 25} Subgenres`,
          subtitle: 'Cyberpunk, Time Travel, Heists, Neon Noir, Whodunits & Survival Thrillers',
          route: '/hub/themes-and-subgenres',
          fallbackCount: 25
        },
        findCol('collection-THEMES01')?.folders || []
      ),
      buildHub(
        {
          id: 'settings-and-worlds',
          name: 'Settings & Worlds',
          badge: `${findCol('collection-WORLDS01')?.folders.length || 17} Worlds`,
          subtitle: 'Outer Space, Dystopia, Haunted Estates, High Seas, Neo-Tokyo & Arctic Wastes',
          route: '/hub/settings-and-worlds',
          fallbackCount: 17
        },
        findCol('collection-WORLDS01')?.folders || []
      ),
      buildHub(
        {
          id: 'spotlight',
          name: 'Spotlight',
          badge: 'Editorial Spotlights',
          subtitle: 'The Headliner, The Visionary, The Powerhouse, The Saga & Retro Rewind',
          route: '/hub/spotlight',
          fallbackCount: 8
        },
        findCol('collection-SPOTLIGHTS')?.folders || []
      ),
      buildHub(
        {
          id: 'streaming-services',
          name: 'Streaming Services',
          badge: `${findCol('collection-ERFS5GWK')?.folders.length || 10} Platforms`,
          subtitle: 'Netflix, Apple TV+, Max, Disney+, Prime Video, Hulu, Paramount+ & Crunchyroll',
          route: '/hub/streaming-services',
          fallbackCount: 10
        },
        findCol('collection-ERFS5GWK')?.folders || []
      ),
      buildHub(
        {
          id: 'asian',
          name: 'Asian Cinema & Dramas',
          badge: 'Asian Hub',
          subtitle: 'East, Southeast & South Asian Cinema, Korean, Japanese, Chinese, Thai & Indian Spotlight',
          route: '/asian-hub',
          fallbackCount: 10
        },
        asianFolders
      ),
      buildHub(
        {
          id: 'international',
          name: 'International Cinema',
          badge: 'World Cinema',
          subtitle: `Explore ${asianCol?.folders.length || 20} regional and national cinemas across Asia, Europe, and the US`,
          route: '/hub/international',
          fallbackCount: asianCol?.folders.length || 20
        },
        asianCol?.folders || []
      ),
      buildHub(
        {
          id: 'awards',
          name: 'Awards & Festivals',
          badge: 'Prestige Cinema',
          subtitle: 'Academy Awards, Festival de Cannes & Golden Globes winners and nominees',
          route: '/hub/awards',
          fallbackCount: 3
        },
        findCol('collection-56d0517f')?.folders || []
      ),
      buildHub(
        {
          id: 'decades',
          name: 'By Decade',
          badge: 'Cinema Eras',
          subtitle: 'Iconic feature films curated decade by decade from the 1950s to the 2020s',
          route: '/hub/decades',
          fallbackCount: 8
        },
        findCol('collection-Y2HQBZ5I')?.folders || []
      ),
      buildHub(
        {
          id: 'documentaries',
          name: 'Documentaries',
          badge: 'Non-Fiction',
          subtitle: 'True Crime, Nature & Earth, Sports, Music Docs, History, Science & Investigations',
          route: '/hub/documentaries',
          fallbackCount: 7
        },
        findCol('collection-4XMJ04BX')?.folders || []
      ),
      buildHub(
        {
          id: 'discover',
          name: 'Live Discovery',
          badge: 'Fresh & Trending',
          subtitle: 'Trending action hits, new crime dramas, airing series & personalized picks',
          route: '/hub/discover',
          fallbackCount: 7
        },
        findCol('collection-UGED6TEZ')?.folders || []
      ),
      buildHub(
        {
          id: 'holiday',
          name: 'Holiday & Seasonal',
          badge: 'Seasonal Favorites',
          subtitle: 'Festive holiday classics and spine-tingling Halloween horror',
          route: '/hub/holiday',
          fallbackCount: 10
        },
        findCol('collection-HOLIDAY1')?.folders || []
      ),
      buildHub(
        {
          id: 'kids-family',
          name: 'Kids & Family',
          badge: 'All Ages',
          subtitle: 'Family movie nights, animated studio hits & beloved cartoon series',
          route: '/hub/kids-family',
          fallbackCount: 3
        },
        findCol('collection-NKKHPRKV')?.folders || []
      ),
      buildHub(
        {
          id: 'reality-tv',
          name: 'Reality TV',
          badge: 'Unscripted',
          subtitle: 'High-stakes survival, culinary competitions, dating & luxury real estate',
          route: '/hub/reality-tv',
          fallbackCount: 4
        },
        findCol('collection-KBP5HRRD')?.folders || []
      )
    ].filter(hub => hub.previewFolders.length > 0);
  }

  getCuratedHubManifest(rawHubId: string): {
    id: string;
    name: string;
    badge: string;
    subtitle: string;
    description: string;
    gradient: string;
    groups: string[];
    folders: Array<CustomCollectionFolder & { collectionId: string; group?: string }>;
  } | null {
    const hubId = String(rawHubId || '').trim().toLowerCase();
    const { collections } = this.loadAndSanitize();
    const findCol = (id: string) => collections.find(c => c.id === id);

    if (hubId === 'anime') {
      const col = findCol('collection-b530d60c');
      if (!col) return null;
      return {
        id: 'anime',
        name: 'Anime Hub',
        badge: 'Japanese Animation',
        subtitle: 'Shonen Battles, Studio Spotlights, Isekai Sagas, Slice of Life & Sports Anime',
        description: 'Curated anime shelves across discovery highlights, animation studios, and iconic genres.',
        gradient: 'from-orange-600/75 via-amber-900/60 to-black',
        groups: [],
        folders: col.folders.map(f => ({ ...f, collectionId: col.id }))
      };
    }

    if (hubId === 'genres' || hubId === 'genre' || hubId === 'genre-hub') {
      const col = findCol('collection-HFTCV0TA');
      if (!col) return null;
      return {
        id: 'genres',
        name: 'Genres Hub',
        badge: '23 Film & Series Genres',
        subtitle: 'Action, Adventure, Animation, Anime, Comedy, Crime, Sci-Fi, Horror, Thriller & More',
        description: 'Explore 23 iconic genres curated with new releases, popular titles, top all-time masterpieces, and annual bests.',
        gradient: 'from-purple-600/75 via-indigo-950/60 to-black',
        groups: [],
        folders: col.folders.map(f => ({ ...f, collectionId: col.id }))
      };
    }

    if (hubId === 'asian' || hubId === 'asian-hub' || hubId === 'asian-drama') {
      const col = findCol('collection-R69FJM5K');
      if (!col) return null;
      const ASIAN_FOLDER_ORDER = [
        { id: 'folder-FZ3RIQ1V', group: 'Regional Hubs' }, // East Asian Cinema
        { id: 'folder-2VP221Y7', group: 'Countries' },     // Korean Cinema
        { id: 'folder-JLYZGV7Z', group: 'Countries' },     // Japanese Cinema
        { id: 'folder-LHFRZV64', group: 'Countries' },     // Chinese Cinema
        { id: 'folder-Y0KO0JXK', group: 'Countries' },     // Thai Cinema
        { id: 'folder-RN6L9OKY', group: 'Regional Hubs' }, // Southeast Asian Cinema
        { id: 'folder-7C9RNJ3U', group: 'Regional Hubs' }, // South Asian Cinema
        { id: 'folder-CNVEC5EE', group: 'Countries' },     // Taiwanese Cinema
        { id: 'folder-369A49J9', group: 'Countries' },     // Hong Kong Cinema
        { id: 'folder-NXN7P4SZ', group: 'Countries' },     // Indian Cinema
        { id: 'folder-FVCF354Y', group: 'Countries' },     // Filipino Cinema
        { id: 'folder-UJU5PHHC', group: 'Countries' },     // Indonesian Cinema
        { id: 'folder-10NNKWPU', group: 'Countries' }      // Vietnamese Cinema
      ];
      const folders = ASIAN_FOLDER_ORDER.map(spec => {
        const match = col.folders.find(f => f.id === spec.id);
        return match ? { ...match, collectionId: col.id, group: spec.group } : null;
      }).filter((x): x is CustomCollectionFolder & { collectionId: string; group: string } => Boolean(x));

      return {
        id: 'asian',
        name: 'Asian Cinema & Dramas Hub',
        badge: 'Pan-Asian Hub',
        subtitle: 'East Asian, Southeast Asian & South Asian Films, Series & Country Spotlights',
        description: 'Explore Korean, Japanese, Chinese, Thai, Taiwanese, Hong Kong, Indian, and Southeast Asian cinema in curated rows.',
        gradient: 'from-rose-600/75 via-amber-950/60 to-black',
        groups: ['Regional Hubs', 'Countries'],
        folders
      };
    }

    if (hubId === 'moods' || hubId === 'moods-vibes') {
      const col = findCol('collection-3UOL2OFV');
      if (!col) return null;
      return {
        id: 'moods',
        name: 'Moods & Vibes',
        badge: 'Atmosphere & Tone',
        subtitle: 'Pick tonight’s watch by feeling — Cozy, Mind-Bending, Adrenaline Rush, Slow Burn & More',
        description: 'Ten mood-driven collections designed around pacing, atmosphere, and emotional tone.',
        gradient: 'from-violet-600/75 via-indigo-950/60 to-black',
        groups: [],
        folders: col.folders.map(f => ({ ...f, collectionId: col.id }))
      };
    }

    if (hubId === 'themes' || hubId === 'themes-seasonal' || hubId === 'based-on') {
      const basedCol = findCol('collection-BASEDON1');
      if (!basedCol || basedCol.folders.length === 0) return null;
      return {
        id: 'themes',
        name: 'Themes & Adaptations',
        badge: 'Based On & Themes',
        subtitle: 'True Stories, Video Games, Books, Comics, Mythology, Anime & Manga Adaptations',
        description: 'Browse curated stories adapted from books, video games, comics, mythology, and true events.',
        gradient: 'from-emerald-600/75 via-teal-950/60 to-black',
        groups: [],
        folders: basedCol.folders.map(f => ({ ...f, collectionId: basedCol.id }))
      };
    }

    if (hubId === 'international' || hubId === 'world-cinema') {
      const col = findCol('collection-R69FJM5K');
      if (!col) return null;
      const REGION_IDS = new Set([
        'folder-DAKK95AS',
        'folder-6QY0M3IY',
        'folder-75QYR3TP',
        'folder-FZ3RIQ1V',
        'folder-RN6L9OKY',
        'folder-7C9RNJ3U',
        'folder-RWNY9QZ0',
        'folder-1L4QQIKN'
      ]);
      return {
        id: 'international',
        name: 'International Cinema',
        badge: 'Global Directory',
        subtitle: `${col.folders.length} Regional & National Cinema Collections Worldwide`,
        description: 'Regional movements and national cinema directories with curated movies, series, thrillers, and romances.',
        gradient: 'from-sky-600/75 via-slate-900/70 to-black',
        groups: ['Regions', 'Countries'],
        folders: col.folders.map(f => ({
          ...f,
          collectionId: col.id,
          group: REGION_IDS.has(f.id) ? 'Regions' : 'Countries'
        }))
      };
    }

    if (hubId === 'awards') {
      const col = findCol('collection-56d0517f');
      if (!col) return null;
      return {
        id: 'awards',
        name: 'Awards & Festivals',
        badge: 'Acclaimed Honors',
        subtitle: 'Academy Awards, Festival de Cannes & Golden Globes',
        description: 'Best Picture winners, Palme d’Or icons, acting triumphs, and festival darlings.',
        gradient: 'from-amber-500/75 via-yellow-950/60 to-black',
        groups: [],
        folders: col.folders.map(f => ({ ...f, collectionId: col.id }))
      };
    }

    if (hubId === 'decades' || hubId === 'by-decade') {
      const col = findCol('collection-Y2HQBZ5I');
      if (!col) return null;
      return {
        id: 'decades',
        name: 'Cinema by Decade',
        badge: 'Time Capsule',
        subtitle: 'Explore Genre-Defining Films from the 1950s Through the 2020s',
        description: 'Genre-by-genre showcases across eight eras of film history.',
        gradient: 'from-stone-500/75 via-zinc-900/70 to-black',
        groups: [],
        folders: col.folders.map(f => ({ ...f, collectionId: col.id }))
      };
    }

    if (hubId === 'documentaries' || hubId === 'docs') {
      const col = findCol('collection-4XMJ04BX');
      if (!col) return null;
      return {
        id: 'documentaries',
        name: 'Documentaries Hub',
        badge: 'Non-Fiction',
        subtitle: 'True Crime, Nature & Wildlife, Sports, Music, History, Science & Investigative Films',
        description: 'Deep factual storytelling, investigative journalism, nature spectacles, and docuseries.',
        gradient: 'from-cyan-600/75 via-slate-900/70 to-black',
        groups: [],
        folders: col.folders.map(f => ({ ...f, collectionId: col.id }))
      };
    }

    if (hubId === 'holiday' || hubId === 'holiday-seasonal' || hubId === 'seasonal') {
      const col = findCol('collection-HOLIDAY1');
      if (!col) return null;
      return {
        id: 'holiday',
        name: 'Holiday & Seasonal',
        badge: 'Seasonal Specials',
        subtitle: 'Holiday Classics, Festive Cheer & Halloween Horror Essentials',
        description: 'Curated seasonal favorites for cozy winter nights and October marathons.',
        gradient: 'from-red-600/75 via-emerald-950/60 to-black',
        groups: [],
        folders: col.folders.map(f => ({ ...f, collectionId: col.id }))
      };
    }

    if (hubId === 'kids-family' || hubId === 'kids' || hubId === 'family') {
      const col = findCol('collection-NKKHPRKV');
      if (!col) return null;
      return {
        id: 'kids-family',
        name: 'Kids & Family',
        badge: 'All Ages',
        subtitle: 'Family Movie Night, Animated Studio Magic & Saturday Cartoons',
        description: 'Wholesome family adventures, blockbuster animation, and iconic animated series.',
        gradient: 'from-sky-500/75 via-amber-950/60 to-black',
        groups: [],
        folders: col.folders.map(f => ({ ...f, collectionId: col.id }))
      };
    }

    if (hubId === 'reality-tv' || hubId === 'reality') {
      const col = findCol('collection-KBP5HRRD');
      if (!col) return null;
      return {
        id: 'reality-tv',
        name: 'Reality TV',
        badge: 'Unscripted TV',
        subtitle: 'High-Stakes Survival, Culinary Battles, Dating Series & Luxury Real Estate',
        description: 'Addictive competition series, culinary showdowns, and unscripted reality hits.',
        gradient: 'from-fuchsia-600/75 via-zinc-900/70 to-black',
        groups: [],
        folders: col.folders.map(f => ({ ...f, collectionId: col.id }))
      };
    }

    // Resolve curated directory & creator collections by friendly slug OR raw collection ID
    const SLUG_TO_COL_ID: Record<string, string> = {
      spotlight: 'collection-SPOTLIGHTS',
      spotlights: 'collection-SPOTLIGHTS',
      discover: 'collection-UGED6TEZ',
      'live-discovery': 'collection-UGED6TEZ',
      'film-collections': 'collection-8EYK6R4X',
      collections: 'collection-8EYK6R4X',
      studios: 'collection-XB14SDA2',
      networks: '27bda92a-f626-4093-a2ba-0a32dc09437a',
      actors: 'collection-1IPJJWUO',
      directors: 'collection-13LJW3A6',
      'legendary-directors': 'collection-13LJW3A6',
      cinematographers: 'collection-CINEMA01',
      composers: 'collection-COMPOS01',
      'film-composers': 'collection-COMPOS01',
      screenwriters: 'collection-WRITER01',
      writers: 'collection-WRITER01',
      'themes-and-subgenres': 'collection-THEMES01',
      subgenres: 'collection-THEMES01',
      'settings-and-worlds': 'collection-WORLDS01',
      worlds: 'collection-WORLDS01',
      'horror-vault': 'collection-HORROR01',
      horror: 'collection-HORROR01',
      'streaming-services': 'collection-ERFS5GWK',
      streaming: 'collection-ERFS5GWK',
      ott: 'collection-ERFS5GWK',
      holiday: 'collection-HOLIDAY1',
      'holiday-seasonal': 'collection-HOLIDAY1',
      'kids-family': 'collection-NKKHPRKV',
      kids: 'collection-NKKHPRKV',
      'reality-tv': 'collection-KBP5HRRD',
      reality: 'collection-KBP5HRRD'
    };

    const resolvedColId = SLUG_TO_COL_ID[hubId];
    const matchedCol =
      (resolvedColId ? findCol(resolvedColId) : undefined) ||
      collections.find(c => c.id.toLowerCase() === hubId) ||
      collections.find(
        c =>
          c.name
            .toLowerCase()
            .replace(/&/g, 'and')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '') === hubId
      );

    if (matchedCol) {
      const meta = this.getCollectionMeta(matchedCol.id, matchedCol.name);
      if (matchedCol.id === 'collection-8EYK6R4X') {
        const GENRE_COL_RE = /collections$/i;
        const groupedFolders = matchedCol.folders.map(f => ({
          ...f,
          collectionId: matchedCol.id,
          group: GENRE_COL_RE.test(f.title.trim()) ? 'Genre Collections' : 'Film Sagas'
        }));
        const hasSagas = groupedFolders.some(f => f.group === 'Film Sagas');
        return {
          id: meta.slug,
          name: matchedCol.name,
          badge: meta.badge,
          subtitle: meta.subtitle,
          description: matchedCol.description || meta.subtitle,
          gradient: meta.gradient,
          groups: hasSagas ? ['Genre Collections', 'Film Sagas'] : [],
          folders: groupedFolders
        };
      }

      return {
        id: meta.slug,
        name: matchedCol.name,
        badge: meta.badge,
        subtitle: meta.subtitle,
        description: matchedCol.description || meta.subtitle,
        gradient: meta.gradient,
        groups: [],
        folders: matchedCol.folders.map(f => ({ ...f, collectionId: matchedCol.id }))
      };
    }

    return null;
  }
}

export const customCollections = new CustomCollectionsService();
