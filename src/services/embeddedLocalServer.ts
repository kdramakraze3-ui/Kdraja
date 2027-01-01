import { Capacitor } from '@capacitor/core';
import { Nodejs } from '@capawesome/capacitor-nodejs';
import {
  buildEmbedServerStreams,
  EMBED_SERVER_IDS,
  getEmbedServersCatalog
} from '../utils/embedServers.js';
import { isAiRecommendationCatalog } from '../../shared/bingecatUtils.js';
import {
  ASIAN_COUNTRIES,
  ASIAN_DRAMA_ADDON_ID,
  ASIAN_DRAMA_MANIFEST_URL,
  ASIAN_OVERVIEW_CATALOGS,
  ASIAN_SEARCH_CATALOGS,
  buildAsianDramaManifestCatalogs,
  buildStremioExtraSegment,
  findAsianCatalogMeta,
  normalizeAsianAddonMeta
} from '../utils/asianHubCatalogs.js';
import {
  BackendConnectionMode,
  MobileNodeStage,
  formatBackendConnectionError,
  resolveBackendModePure,
  resolveDisplayBackendUrlPure,
} from '../utils/backendStatus.js';
import {
  HDHUB_ADDON_ID,
  HDHUB_DYNAMIC_URL_TTL_DAYS,
  computeDynamicUrlExpiry,
  getDynamicAddonExpiryStatus,
  getDynamicAddonPortalUrl,
  isAddonStreamUrlExpiredError,
  isDynamicUrlAddon,
  isHdhubAddonInput,
  normalizeDynamicAddonUrl,
} from '../utils/dynamicAddon.js';
import {
  MOBILE_NODE_API_REQUEST_TIMEOUT_MS,
  MOBILE_NODE_BOOT_DEADLINE_MS,
  MOBILE_NODE_HEALTH_PROBE_TIMEOUT_MS,
  MOBILE_NODE_TEST_WAIT_MS,
  getMobileNodePollDelayMs,
  getMobileNodeWaitBudgetMs,
  isLongLivedApiPath,
  shouldMarkMobileNodeError,
  shouldRetryMobileNodeFetch,
} from '../utils/mobileNodePolicy.js';

export type { BackendConnectionMode, MobileNodeStage };

const LOCAL_DB_KEY = 'pineapple_embedded_server_db_v2';
const TMDB_API_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMG_W500 = 'https://image.tmdb.org/t/p/w500';
const TMDB_IMG_ORIG = 'https://image.tmdb.org/t/p/original';

const XPERIENCE_ADDON_ID = 'app.xperience.3ad60bbe-80cd-49e5-849b-50d7eb5fba8d';
const XPERIENCE_MANIFEST_URL =
  'https://xperience-app.com/manifest/3ad60bbe-80cd-49e5-849b-50d7eb5fba8d/eyJhbGciOiJIUzI1NiJ9.eyJwaWQiOiIzYWQ2MGJiZS04MGNkLTQ5ZTUtODQ5Yi01MGQ3ZWI1ZmJhOGQiLCJraWQiOiIyOGQzZWUwMS0wNWQ3LTRjNDItODBiMi0wMmIzOGEwYTNiOGMiLCJzY29wZSI6Im1hbmlmZXN0Iiwic3ViIjoiZWE3ZmEzNmUtZGE4NC00NWMyLWI5YmMtNDVhYmE3ODU3NDgxIiwiaWF0IjowfQ.5xiFtU6wQC29CcKlNjt1yi-_Hi8IxrqbyM51D9RcPVw/manifest.json';
const BINGECAT_ADDON_ID = 'com.aicat.0b9bd9cb-5f2f-42e6-827d-46f911741fbe.nuvio.p50312';
const BINGECAT_MANIFEST_URL =
  'https://bingecat.com/stremio/0b9bd9cb-5f2f-42e6-827d-46f911741fbe/50312/nuvio/manifest.json?bcv=1';
const STREAILER_ADDON_ID = 'org.streailer.trailer';
const STREAILER_MANIFEST_URL =
  'https://streailer.elfhosted.com/%7B%22language%22%3A%22en-US%22%2C%22playerTarget%22%3A%22internal%22%2C%22externalLink%22%3Afalse%2C%22showRecap%22%3Atrue%2C%22onlyRecaps%22%3Afalse%7D/manifest.json';
const STREAILER_YT_RE = /^[A-Za-z0-9_-]{11}$/;
const STREAILER_DONATION_RE = /donation|donate|support the servers/i;

function parseEmbeddedStreailerStreams(streams: any[], seasonNumber?: number) {
  let trailer: any = null;
  const recaps: any[] = [];
  const seen = new Set<string>();
  for (const s of Array.isArray(streams) ? streams : []) {
    if (!s || (typeof s.externalUrl === 'string' && s.externalUrl.trim())) continue;
    if (STREAILER_DONATION_RE.test(`${s.name || ''} ${s.title || ''} ${s.description || ''}`)) continue;
    const ytId = typeof s.ytId === 'string' ? s.ytId.trim() : '';
    if (!STREAILER_YT_RE.test(ytId) || seen.has(ytId)) continue;
    seen.add(ytId);
    const rawName = String(s.name || '').trim();
    const rawTitle = String(s.title || s.description || '').trim();
    const group = String(s.behaviorHints?.bingeGroup || '').toLowerCase();
    if (group === 'recap' || /recap/i.test(rawName)) {
      const m = `${rawName} ${rawTitle}`.match(/recap\s*(?:season|s)?\s*(\d+)/i);
      recaps.push({
        key: ytId,
        name: rawTitle || 'Season Recap',
        site: 'YouTube',
        type: 'Recap',
        source: 'streailer',
        seasonNumber,
        recapSeasonNumber: m ? parseInt(m[1], 10) : undefined,
      });
    } else if (!trailer) {
      trailer = {
        key: ytId,
        name: rawTitle || (seasonNumber !== undefined ? `Season ${seasonNumber} Trailer` : 'Official Trailer'),
        site: 'YouTube',
        type: 'Trailer',
        source: 'streailer',
        seasonNumber,
      };
    }
  }
  return { trailer, recaps, primaryRecap: recaps[0] || null };
}

async function fetchEmbeddedStreailerVideos(
  db: any,
  mediaType: 'movie' | 'tv',
  rawId: string,
  seasonNumber?: number,
  imdbId?: string | null
) {
  const allAddons = Array.isArray(db?.installedAddons) ? db.installedAddons : [];
  const addon = allAddons.find(
    (a: any) =>
      a?.id === STREAILER_ADDON_ID ||
      String(a?.manifestUrl || '').includes('streailer.elfhosted.com') ||
      String(a?.manifest?.name || '').toLowerCase().includes('streailer')
  );
  if ((addon && addon.enabled === false) || (allAddons.length > 0 && !addon)) {
    return {
      trailer: null,
      recaps: [],
      primaryRecap: null,
      addonName: addon?.manifest?.name || 'Streailer',
      disabled: true,
    };
  }
  const manifestUrl = String(addon?.manifestUrl || STREAILER_MANIFEST_URL);
  const addonName = String(addon?.manifest?.name || 'Streailer | ElfHosted');
  let showRecap = true;
  let onlyRecaps = false;
  for (const part of manifestUrl.split('/')) {
    try {
      const dec = decodeURIComponent(part || '');
      if (dec.trim().startsWith('{')) {
        const parsedCfg = JSON.parse(dec);
        showRecap = parsedCfg?.showRecap !== false;
        onlyRecaps = parsedCfg?.onlyRecaps === true;
        break;
      }
    } catch {}
  }
  const baseUrl = manifestUrl
    .replace(/\/manifest\.json(?:\?.*)?$/i, '')
    .replace(/\/+$/, '');
  const stremioType = mediaType === 'tv' ? 'series' : 'movie';
  const effectiveSeason = mediaType === 'tv' && seasonNumber !== undefined && seasonNumber >= 1 ? seasonNumber : undefined;
  const ids: string[] = [];
  if (imdbId && /^tt\d+$/i.test(imdbId.trim())) ids.push(imdbId.trim());
  if (/^tt\d+$/i.test(rawId)) ids.push(rawId);
  else if (/^\d+$/.test(rawId)) ids.push(`tmdb:${rawId}`);

  const queryOnce = async (id: string, season?: number) => {
    const streamId = mediaType === 'tv' && season !== undefined && season >= 1 ? `${id}:${season}:1` : id;
    const url = `${baseUrl}/stream/${stremioType}/${encodeURIComponent(streamId)}.json`;
    try {
      const res = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 5500);
      if (!res.ok) return { trailer: null, recaps: [], primaryRecap: null };
      const data = await res.json();
      return parseEmbeddedStreailerStreams(data?.streams || [], season);
    } catch {
      return { trailer: null, recaps: [], primaryRecap: null };
    }
  };

  for (const id of ids) {
    const parsed = await queryOnce(id, effectiveSeason);
    const filteredRecaps = showRecap ? parsed.recaps : [];
    const filteredTrailer = onlyRecaps ? null : parsed.trailer;
    if (filteredTrailer || filteredRecaps.length > 0) {
      if (!onlyRecaps && mediaType === 'tv' && !filteredTrailer) {
        const fallbackSeasons: Array<number | undefined> =
          effectiveSeason !== undefined
            ? effectiveSeason > 1
              ? [undefined, 1]
              : [undefined]
            : [1];
        for (const fallbackSeason of fallbackSeasons) {
          const fb = await queryOnce(id, fallbackSeason);
          if (fb.trailer) {
            return {
              trailer: fb.trailer,
              recaps: filteredRecaps,
              primaryRecap: filteredRecaps[0] || null,
              addonName,
              disabled: false,
            };
          }
        }
      }
      return {
        trailer: filteredTrailer,
        recaps: filteredRecaps,
        primaryRecap: filteredRecaps[0] || null,
        addonName,
        disabled: false,
      };
    }
  }
  return { trailer: null, recaps: [], primaryRecap: null, addonName, disabled: false };
}

const TMDB_GENRE_MAP: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action & Adventure',
  10762: 'Kids',
  10763: 'News',
  10764: 'Reality',
  10765: 'Sci-Fi & Fantasy',
  10766: 'Soap',
  10767: 'Talk',
  10768: 'War & Politics',
};

const GENRE_SLUG_TO_TMDB: Record<string, { name: string; movieId?: number; tvId?: number }> = {
  action: { name: 'Action', movieId: 28, tvId: 10759 },
  adventure: { name: 'Adventure', movieId: 12, tvId: 10759 },
  animation: { name: 'Animation', movieId: 16, tvId: 16 },
  anime: { name: 'Anime', movieId: 16, tvId: 16 },
  comedy: { name: 'Comedy', movieId: 35, tvId: 35 },
  crime: { name: 'Crime', movieId: 80, tvId: 80 },
  documentary: { name: 'Documentary', movieId: 99, tvId: 99 },
  drama: { name: 'Drama', movieId: 18, tvId: 18 },
  family: { name: 'Family', movieId: 10751, tvId: 10751 },
  fantasy: { name: 'Fantasy', movieId: 14, tvId: 10765 },
  history: { name: 'History', movieId: 36, tvId: 36 },
  horror: { name: 'Horror', movieId: 27, tvId: 9648 },
  mystery: { name: 'Mystery', movieId: 9648, tvId: 9648 },
  romance: { name: 'Romance', movieId: 10749, tvId: 10749 },
  'sci-fi': { name: 'Sci-Fi', movieId: 878, tvId: 10765 },
  scifi: { name: 'Sci-Fi', movieId: 878, tvId: 10765 },
  thriller: { name: 'Thriller', movieId: 53, tvId: 80 },
  war: { name: 'War', movieId: 10752, tvId: 10768 },
  western: { name: 'Western', movieId: 37, tvId: 37 },
};

const EVENT_PALETTES: Record<string, any> = {
  'latverian-emerald': {
    id: 'latverian-emerald',
    name: 'Emerald Spotlight',
    primary: '#10b981',
    secondary: '#059669',
    accent: '#34d399',
    glow: 'rgba(16, 185, 129, 0.35)',
    surface: 'rgba(6, 78, 59, 0.35)',
    gradient: 'from-emerald-950/90 via-zinc-950/80 to-black',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
  'feathery-amber': {
    id: 'feathery-amber',
    name: 'Feathery Amber',
    primary: '#f59e0b',
    secondary: '#d97706',
    accent: '#fbbf24',
    glow: 'rgba(245, 158, 11, 0.35)',
    surface: 'rgba(120, 53, 15, 0.35)',
    gradient: 'from-amber-950/90 via-zinc-950/80 to-black',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  },
  'crimson-pulse': {
    id: 'crimson-pulse',
    name: 'Crimson Pulse',
    primary: '#ef4444',
    secondary: '#b91c1c',
    accent: '#f87171',
    glow: 'rgba(239, 68, 68, 0.35)',
    surface: 'rgba(127, 29, 29, 0.35)',
    gradient: 'from-red-950/90 via-zinc-950/80 to-black',
    badgeClass: 'bg-red-500/20 text-red-300 border-red-500/40',
  },
  'cosmic-violet': {
    id: 'cosmic-violet',
    name: 'Cosmic Violet',
    primary: '#8b5cf6',
    secondary: '#6d28d9',
    accent: '#a78bfa',
    glow: 'rgba(139, 92, 246, 0.35)',
    surface: 'rgba(76, 29, 149, 0.35)',
    gradient: 'from-violet-950/90 via-zinc-950/80 to-black',
    badgeClass: 'bg-violet-500/20 text-violet-300 border-violet-500/40',
  },
  'ocean-cyan': {
    id: 'ocean-cyan',
    name: 'Ocean Cyan',
    primary: '#38bdf8',
    secondary: '#0284c7',
    accent: '#7dd3fc',
    glow: 'rgba(56, 189, 248, 0.35)',
    surface: 'rgba(12, 74, 110, 0.35)',
    gradient: 'from-sky-950/90 via-zinc-950/80 to-black',
    badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  },
};

interface SeedBundle {
  version: number;
  seedStamp?: string;
  generatedAt: string;
  db: {
    settings: Record<string, any>;
    profiles: Array<any>;
    currentProfileId: string;
    tracking: Array<any>;
    continueWatching: Array<any>;
    watchHistory: Array<any>;
    lists: Array<any>;
    installedAddons: Array<any>;
    pageLayouts: Record<string, any>;
    manualRows: Array<any>;
    brandListsConfig: Record<string, any>;
    editorialCodes: Record<string, any>;
    permanentQuotes: Record<string, any>;
    quoteSelections: Record<string, any>;
    idMappings: Array<any>;
  };
  events: Array<any>;
  verifiedEssentials: Record<string, any>;
  newsHub: any | null;
  collections: Array<any>;
  xperienceRawGroups: Array<any>;
  brands: Array<any>;
  franchises: Array<any>;
}

interface EmbeddedDb {
  seedVersion: number;
  seedStamp?: string;
  settings: Record<string, any>;
  profiles: Array<any>;
  currentProfileId: string;
  tracking: Array<any>;
  continueWatching: Array<any>;
  watchHistory: Array<any>;
  lists: Array<any>;
  installedAddons: Array<any>;
  pageLayouts: Record<string, any>;
  manualRows: Array<any>;
  brandListsConfig: Record<string, any>;
  editorialCodes: Record<string, any>;
  permanentQuotes: Record<string, any>;
  quoteSelections: Record<string, any>;
  idMappings: Array<any>;
  linksHistory: Array<any>;
  ownerVault: { ownerId: string; password: string } | null;
}

const DEFAULT_ADDONS = [
  {
    id: XPERIENCE_ADDON_ID,
    manifestUrl: XPERIENCE_MANIFEST_URL,
    enabled: true,
    installedAt: new Date().toISOString(),
    manifest: {
      id: XPERIENCE_ADDON_ID,
      name: 'Xperience',
      version: '0.1.1798786151471',
      description: '"apple eniP": custom movie & series catalogs built with Xperience.',
      resources: ['catalog', 'meta', 'subtitles', 'player'],
      types: ['movie', 'series'],
      catalogs: [
        { id: 'discover_all_movies', type: 'movie', name: 'Movies' },
        { id: 'discover_all_series', type: 'series', name: 'Series' },
        { id: 'xperience.search', type: 'movie', name: 'Results' },
        { id: 'xperience.search', type: 'series', name: 'Results' },
      ],
    },
  },
  {
    id: STREAILER_ADDON_ID,
    manifestUrl: STREAILER_MANIFEST_URL,
    enabled: true,
    installedAt: new Date().toISOString(),
    manifest: {
      id: STREAILER_ADDON_ID,
      name: 'Streailer | ElfHosted',
      version: '1.5.0',
      description: 'Trailers and TV season recaps without relying on TMDB.',
      resources: ['stream'],
      types: ['movie', 'series'],
      idPrefixes: ['tt', 'tmdb:', 'kitsu:'],
      catalogs: [],
    },
  },
  {
    id: BINGECAT_ADDON_ID,
    manifestUrl: BINGECAT_MANIFEST_URL,
    enabled: true,
    installedAt: new Date().toISOString(),
    manifest: {
      id: BINGECAT_ADDON_ID,
      name: 'Bingecat AI Assistant - Cinema',
      version: '1.48.0',
      description: 'AI-generated movie and series catalogs personalized for you.',
      resources: ['catalog'],
      types: ['movie', 'series'],
    },
  },
  {
    id: 'com.stremio.torrentio.addon',
    manifestUrl: 'https://torrentio.strem.fun/manifest.json',
    enabled: true,
    installedAt: new Date().toISOString(),
    manifest: {
      id: 'com.stremio.torrentio.addon',
      name: 'Torrentio',
      version: '0.0.15',
      description: 'Scrapes torrent streams from YTS, EZTV, 1337x, and more.',
      resources: ['stream'],
      types: ['movie', 'series'],
    },
  },
  {
    id: ASIAN_DRAMA_ADDON_ID,
    manifestUrl: ASIAN_DRAMA_MANIFEST_URL,
    enabled: true,
    installedAt: new Date().toISOString(),
    manifest: {
      id: ASIAN_DRAMA_ADDON_ID,
      name: 'Asian Drama',
      version: '1.0.0',
      description: 'Country-separated K-Dramas, C-Dramas, J-Dramas, Thai, Taiwanese, HK & Philippine dramas and films.',
      resources: ['catalog', 'meta'],
      types: ['movie', 'series'],
      catalogs: buildAsianDramaManifestCatalogs(),
    },
  },
];

let rawFetchRef: typeof globalThis.fetch | null = null;
let cachedSeedBundle: SeedBundle | null = null;
let seedLoadPromise: Promise<SeedBundle | null> | null = null;
let cachedFallbackPool: any[] | null = null;
let cachedXperienceHomeState: { ts: number; data: any } | null = null;
const responseCache = new Map<string, { ts: number; data: any }>();

function getNativeFetch(): typeof globalThis.fetch {
  const webFetch = (globalThis as any).CapacitorWebFetch;
  if (typeof webFetch === 'function') {
    return webFetch.bind(globalThis);
  }
  if (typeof globalThis.fetch === 'function' && globalThis.fetch !== apiFetch) {
    rawFetchRef = globalThis.fetch.bind(globalThis);
    return rawFetchRef;
  }
  if (rawFetchRef) return rawFetchRef;
  throw new Error('No fetch implementation available');
}

async function rawFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return getNativeFetch()(input, init);
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 18000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await rawFetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function getCached(key: string, ttlMs = 180_000): any | null {
  const hit = responseCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts > ttlMs) {
    responseCache.delete(key);
    return null;
  }
  return hit.data;
}

function setCached(key: string, data: any) {
  if (responseCache.size > 300) {
    const firstKey = responseCache.keys().next().value;
    if (firstKey) responseCache.delete(firstKey);
  }
  responseCache.set(key, { ts: Date.now(), data });
}

function mergeUniqueBy<T extends Record<string, any>>(
  primary: T[] | undefined,
  secondary: T[] | undefined,
  keyFn: (item: T) => string
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of [...(Array.isArray(primary) ? primary : []), ...(Array.isArray(secondary) ? secondary : [])]) {
    if (!item || typeof item !== 'object') continue;
    const key = keyFn(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function getDefaultDb(): EmbeddedDb {
  return {
    seedVersion: 0,
    settings: {
      tmdbApiKey: '',
      tmdbReadAccessToken: '',
      mdblistApiKey: '',
      tvdbApiKey: '',
      traktClientId: '',
      simklClientId: '',
      nuvioApiUrl: 'https://api.nuvio.tv',
      nuvioAccessToken: '',
      nuvioEmail: '',
      preferredArtworkProvider: 'tvdb_episodes_tmdb_movies',
      autoSyncNuvio: true,
      animePrimaryProvider: 'tvdb',
      animeIdMappingImdb: true,
      animeSeasonOrdering: 'aired',
      animeAniSyncConnected: true,
      animeFillerWarnings: true,
      animePreferredAudioLanguage: 'auto',
      posterUrlPattern: '',
      posterOrientation: 'portrait',
      homeRowOrder: [],
      homeRowVisibility: {},
      oauthOverrides: {},
    },
    profiles: [
      {
        id: 'profile-pineapple',
        name: 'Pineapple (Main)',
        avatar: 'pineapple',
        isKids: false,
        createdAt: new Date().toISOString(),
        lastActive: new Date().toISOString(),
      },
    ],
    currentProfileId: 'profile-pineapple',
    tracking: [],
    continueWatching: [],
    watchHistory: [],
    lists: [],
    installedAddons: DEFAULT_ADDONS,
    pageLayouts: {},
    manualRows: [],
    brandListsConfig: {},
    editorialCodes: {},
    permanentQuotes: {},
    quoteSelections: {},
    idMappings: [],
    linksHistory: [],
    ownerVault: null,
  };
}

function loadDb(): EmbeddedDb {
  const defaults = getDefaultDb();
  try {
    const raw = localStorage.getItem(LOCAL_DB_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const mergedSettings = {
      ...defaults.settings,
      ...(parsed.settings || {}),
    };

    return {
      ...defaults,
      ...parsed,
      settings: mergedSettings,
      profiles: Array.isArray(parsed.profiles) && parsed.profiles.length > 0 ? parsed.profiles : defaults.profiles,
      installedAddons:
        Array.isArray(parsed.installedAddons) && parsed.installedAddons.length > 0
          ? parsed.installedAddons
          : defaults.installedAddons,
    };
  } catch {
    return defaults;
  }
}

function saveDb(db: EmbeddedDb) {
  try {
    localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
  } catch {
    // ignore storage quota errors on device
  }
}

async function ensureSeedLoaded(): Promise<SeedBundle | null> {
  if (cachedSeedBundle) return cachedSeedBundle;
  if (seedLoadPromise) return seedLoadPromise;

  seedLoadPromise = (async () => {
    const candidateUrls = ['./embedded-seed.json', '/embedded-seed.json'];
    for (const url of candidateUrls) {
      try {
        const res = await rawFetch(url);
        if (res.ok) {
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          const text = await res.text();
          if (text && (ct.includes('json') || text.trim().startsWith('{'))) {
            const parsed = JSON.parse(text) as SeedBundle;
            if (parsed && typeof parsed === 'object') {
              cachedSeedBundle = parsed;
              hydrateDbFromSeed(parsed);
              cachedFallbackPool = null;
              return parsed;
            }
          }
        }
      } catch {
        // try next URL
      }
    }

    return null;
  })().finally(() => {
    seedLoadPromise = null;
  });

  return seedLoadPromise;
}

function hydrateDbFromSeed(seed: SeedBundle) {
  if (!seed?.db) return;
  const db = loadDb();
  const sameStamp = Boolean(seed.seedStamp) && db.seedStamp === seed.seedStamp;
  const sameLegacyVersion = !seed.seedStamp && db.seedVersion >= (seed.version || 1);
  if ((sameStamp || sameLegacyVersion) && db.installedAddons.length > 3) {
    return;
  }

  const sdb = seed.db;
  const mergedSettings: Record<string, any> = { ...db.settings };
  const seedSettings = sdb.settings && typeof sdb.settings === 'object' ? sdb.settings : {};
  for (const [k, v] of Object.entries(seedSettings)) {
    if (k === 'oauthOverrides') continue;
    const cur = mergedSettings[k];
    const curEmpty =
      cur === undefined ||
      cur === null ||
      (typeof cur === 'string' && cur.trim() === '') ||
      (Array.isArray(cur) && cur.length === 0);
    const seedEmpty =
      v === undefined ||
      v === null ||
      (typeof v === 'string' && v.trim() === '') ||
      (Array.isArray(v) && v.length === 0);
    if (curEmpty && !seedEmpty) {
      mergedSettings[k] = v;
    }
  }

  const seedOAuth =
    seedSettings.oauthOverrides && typeof seedSettings.oauthOverrides === 'object'
      ? seedSettings.oauthOverrides
      : {};
  const existingOAuth =
    mergedSettings.oauthOverrides && typeof mergedSettings.oauthOverrides === 'object'
      ? mergedSettings.oauthOverrides
      : {};
  const mergedOAuth: Record<string, any> = { ...existingOAuth };
  for (const [svc, cfg] of Object.entries(seedOAuth)) {
    if (!cfg || typeof cfg !== 'object') continue;
    const curCfg = mergedOAuth[svc] && typeof mergedOAuth[svc] === 'object' ? { ...mergedOAuth[svc] } : {};
    for (const [ck, cv] of Object.entries(cfg as Record<string, any>)) {
      if ((typeof curCfg[ck] !== 'string' || !curCfg[ck].trim()) && typeof cv === 'string' && cv.trim()) {
        curCfg[ck] = cv;
      }
    }
    if (Object.keys(curCfg).length > 0) mergedOAuth[svc] = curCfg;
  }
  if (Object.keys(mergedOAuth).length > 0) {
    mergedSettings.oauthOverrides = mergedOAuth;
  }
  mergedSettings.posterOrientation =
    db.settings.posterOrientation || seedSettings.posterOrientation || 'portrait';

  const merged: EmbeddedDb = {
    ...db,
    seedVersion: seed.version || 1,
    seedStamp: seed.seedStamp || db.seedStamp || '',
    settings: mergedSettings,
    profiles: mergeUniqueBy(db.profiles, sdb.profiles, p => String(p.id || '')),
    currentProfileId: db.currentProfileId || sdb.currentProfileId || 'profile-pineapple',
    tracking: mergeUniqueBy(db.tracking, sdb.tracking, t => String(t.mediaId || t.id || '')),
    continueWatching: mergeUniqueBy(db.continueWatching, sdb.continueWatching, c => String(c.mediaId || c.id || '')),
    watchHistory: mergeUniqueBy(
      db.watchHistory,
      sdb.watchHistory,
      h => String(h.id || `${h.mediaId}-${h.watchedAt || ''}`)
    ),
    lists: mergeUniqueBy(db.lists, sdb.lists, l => String(l.id || '')),
    installedAddons: mergeUniqueBy(sdb.installedAddons, db.installedAddons, a => String(a.id || '')),
    pageLayouts: { ...(sdb.pageLayouts || {}), ...(db.pageLayouts || {}) },
    manualRows: mergeUniqueBy(db.manualRows, sdb.manualRows, r => String(r.id || '')),
    brandListsConfig: { ...(sdb.brandListsConfig || {}), ...(db.brandListsConfig || {}) },
    editorialCodes: { ...(sdb.editorialCodes || {}), ...(db.editorialCodes || {}) },
    permanentQuotes: { ...(sdb.permanentQuotes || {}), ...(db.permanentQuotes || {}) },
    quoteSelections: { ...(sdb.quoteSelections || {}), ...(db.quoteSelections || {}) },
    idMappings: mergeUniqueBy(
      Array.isArray(db.idMappings) ? db.idMappings : Object.values(db.idMappings || {}),
      Array.isArray(sdb.idMappings) ? sdb.idMappings : Object.values(sdb.idMappings || {}),
      m => String(m?.internalId || m?.tmdbId || m?.imdbId || '')
    ),
  };

  saveDb(merged);
}

function getFallbackMediaPool(seed: SeedBundle | null, db: EmbeddedDb): any[] {
  if (cachedFallbackPool && cachedFallbackPool.length > 0) return cachedFallbackPool;
  const map = new Map<string, any>();

  const pushItem = (raw: any) => {
    if (!raw || !raw.title) return;
    const mediaType: 'movie' | 'tv' =
      raw.mediaType === 'tv' || raw.mediaType === 'series' ? 'tv' : 'movie';
    const tmdbId = Number(raw.tmdbId) || extractNumericTmdbId(String(raw.id || '')) || undefined;
    const id = raw.id || (tmdbId ? `tmdb-${mediaType}-${tmdbId}` : `local-${slugify(raw.title)}`);
    const key = tmdbId ? `${mediaType}:${tmdbId}` : `${mediaType}:${id}`;
    const existing = map.get(key);
    const candidate = {
      id,
      tmdbId,
      imdbId: raw.imdbId || existing?.imdbId,
      title: raw.title,
      mediaType,
      metadataAuthority: 'tmdb',
      year: raw.year || (raw.releaseDate ? Number(String(raw.releaseDate).slice(0, 4)) || undefined : existing?.year),
      releaseDate: raw.releaseDate || existing?.releaseDate,
      voteAverage: typeof raw.voteAverage === 'number' && raw.voteAverage > 0 ? raw.voteAverage : existing?.voteAverage || 7.8,
      popularity: raw.popularity || existing?.popularity || 50,
      posterUrl: raw.posterUrl || raw.officialPosterUrl || existing?.posterUrl || '',
      nativePosterUrl: raw.nativePosterUrl || raw.posterUrl || existing?.nativePosterUrl || '',
      backdropUrl: raw.backdropUrl || existing?.backdropUrl || raw.posterUrl || '',
      nativeBackdropUrl: raw.nativeBackdropUrl || raw.backdropUrl || existing?.nativeBackdropUrl || '',
      logoUrl: raw.logoUrl || existing?.logoUrl,
      overview: raw.overview || existing?.overview || '',
      tagline: raw.tagline || existing?.tagline,
      genres: Array.isArray(raw.genres) && raw.genres.length > 0 ? raw.genres : existing?.genres || [],
    };
    if (candidate.posterUrl || candidate.backdropUrl) {
      map.set(key, candidate);
    }
  };

  for (const ev of seed?.events || []) {
    pushItem({
      id: ev.tmdbId ? `tmdb-${ev.mediaType || 'movie'}-${ev.tmdbId}` : ev.id,
      tmdbId: ev.tmdbId,
      title: ev.title,
      mediaType: ev.mediaType || 'movie',
      releaseDate: ev.releaseDate,
      posterUrl: ev.posterUrl || ev.officialPosterUrl,
      backdropUrl: ev.backdropUrl,
      logoUrl: ev.logoUrl,
      popularity: ev.popularity || 120,
      voteAverage: 8.1,
      overview: ev.overview || ev.subtitle || '',
      tagline: ev.tagline,
      genres: ev.genres || [],
    });
  }

  for (const brand of seed?.brands || []) {
    for (const item of brand.fallbackItems || []) {
      pushItem(item);
    }
  }

  for (const fr of seed?.franchises || []) {
    for (const part of fr.parts || []) {
      pushItem(part);
    }
  }

  for (const t of db.tracking || []) {
    pushItem({
      id: t.mediaId,
      tmdbId: t.tmdbId,
      imdbId: t.imdbId,
      title: t.title,
      mediaType: t.mediaType,
      year: t.year,
      posterUrl: t.posterUrl,
      backdropUrl: t.backdropUrl,
      voteAverage: t.rating || 7.9,
      genres: t.genres || [],
    });
  }

  for (const h of db.watchHistory || []) {
    pushItem({
      id: h.mediaId,
      tmdbId: h.tmdbId,
      title: h.title,
      mediaType: h.mediaType,
      year: h.year,
      posterUrl: h.posterUrl,
      backdropUrl: h.backdropUrl,
      genres: h.genres || [],
    });
  }

  for (const list of db.lists || []) {
    for (const item of list.items || []) {
      pushItem(item);
    }
  }

  cachedFallbackPool = Array.from(map.values()).sort(
    (a, b) => (b.popularity || 0) - (a.popularity || 0) || (b.voteAverage || 0) - (a.voteAverage || 0)
  );
  return cachedFallbackPool;
}

function slugify(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'group';
}

function jsonResponse(data: any, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const DEFAULT_TMDB_API_KEY = 'fadaea59bd39472938039d3b1a9aec82';
const DEFAULT_TMDB_READ_ACCESS_TOKEN =
  'eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiJmYWRhZWE1OWJkMzk0NzI5MzgwMzlkM2IxYTlhZWM4MiIsIm5iZiI6MTc3OTk2NzAxMC43NDg5OTk4LCJzdWIiOiI2YTE4MjQyMmIwNzFmYjkyNjcxZGM0NTIiLCJzY29wZXMiOlsiYXBpX3JlYWQiXSwidmVyc2lvbiI6MX0.7GjFeX4pPAFkIaNV0hcBfm3RrQ4GvQ20BBZ6SL7DmFM';

function hasTmdbCredentials(_db?: EmbeddedDb): boolean {
  return true;
}

async function tmdbRequest(endpoint: string, params: Record<string, string | number | undefined> = {}): Promise<any> {
  const db = loadDb();
  let apiKey = String(db.settings.tmdbApiKey || '').trim();
  let token = String(db.settings.tmdbReadAccessToken || '').trim();

  if (apiKey && apiKey.startsWith('eyJ')) {
    if (!token || !token.startsWith('eyJ')) token = apiKey;
    apiKey = DEFAULT_TMDB_API_KEY;
  }
  if (!token || !token.startsWith('eyJ')) token = DEFAULT_TMDB_READ_ACCESS_TOKEN;
  if (!apiKey || apiKey.startsWith('eyJ')) apiKey = DEFAULT_TMDB_API_KEY;

  const url = new URL(`${TMDB_API_BASE}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`);
  url.searchParams.set('language', 'en-US');
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      url.searchParams.set(k, String(v));
    }
  }
  // Always pass api_key query param so browser/WebView requests avoid CORS preflight failures
  if (apiKey) {
    url.searchParams.set('api_key', apiKey);
  }

  const cacheKey = url.toString();
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (!apiKey && token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetchWithTimeout(url.toString(), { headers }, 8500);
  if (!res.ok) {
    throw new Error(`TMDB HTTP ${res.status}`);
  }
  const data = await res.json();
  setCached(cacheKey, data);
  return data;
}

function normalizeTmdbItem(item: any, forcedType?: 'movie' | 'tv'): any {
  const mediaType: 'movie' | 'tv' =
    forcedType || (item.media_type === 'tv' || item.first_air_date || item.name ? 'tv' : 'movie');
  const tmdbId = Number(item.id);
  const title = item.title || item.name || item.original_title || item.original_name || 'Untitled';
  const releaseDate = item.release_date || item.first_air_date || '';
  const year = releaseDate ? Number(String(releaseDate).slice(0, 4)) || undefined : undefined;
  const posterUrl = item.poster_path ? `${TMDB_IMG_W500}${item.poster_path}` : '';
  const backdropUrl = item.backdrop_path ? `${TMDB_IMG_ORIG}${item.backdrop_path}` : posterUrl;
  const genres = Array.isArray(item.genres)
    ? item.genres.map((g: any) => g.name).filter(Boolean)
    : Array.isArray(item.genre_ids)
    ? item.genre_ids.map((id: number) => TMDB_GENRE_MAP[id]).filter(Boolean)
    : [];

  return {
    id: `tmdb-${mediaType}-${tmdbId}`,
    tmdbId,
    imdbId: item.external_ids?.imdb_id || item.imdb_id || undefined,
    tvdbId: item.external_ids?.tvdb_id || undefined,
    title,
    originalTitle: item.original_title || item.original_name || undefined,
    mediaType,
    metadataAuthority: 'tmdb',
    year,
    releaseDate: releaseDate || undefined,
    voteAverage: typeof item.vote_average === 'number' ? Number(item.vote_average.toFixed(1)) : 0,
    voteCount: item.vote_count || 0,
    popularity: item.popularity || 0,
    posterUrl,
    nativePosterUrl: posterUrl,
    backdropUrl,
    nativeBackdropUrl: backdropUrl,
    overview: item.overview || '',
    tagline: item.tagline || undefined,
    genres,
    numberOfSeasons: item.number_of_seasons || undefined,
    numberOfEpisodes: item.number_of_episodes || undefined,
    runtime: item.runtime || (Array.isArray(item.episode_run_time) ? item.episode_run_time[0] : undefined),
    status: item.status || undefined,
  };
}

function normalizeTmdbList(data: any, forcedType?: 'movie' | 'tv'): any[] {
  const results = Array.isArray(data?.results) ? data.results : [];
  return results
    .filter((r: any) => r && r.media_type !== 'person' && (r.title || r.name))
    .map((r: any) => normalizeTmdbItem(r, forcedType));
}

function extractNumericTmdbId(rawId: string): number | null {
  const clean = String(rawId || '').trim();
  if (/^tt\d+$/i.test(clean)) return null;
  const m = clean.match(/(\d+)$/);
  return m ? Number(m[1]) : null;
}

async function resolveTmdbNumericId(mediaType: 'movie' | 'tv', rawId: string): Promise<number | null> {
  const clean = String(rawId || '').trim();
  if (/^tt\d+$/i.test(clean)) {
    try {
      const found = await tmdbRequest(`/find/${clean}`, { external_source: 'imdb_id' });
      const list = mediaType === 'tv' ? found.tv_results : found.movie_results;
      const alt = mediaType === 'tv' ? found.movie_results : found.tv_results;
      const first = (list && list[0]) || (alt && alt[0]);
      if (first?.id) return Number(first.id);
    } catch {
      return null;
    }
  }
  return extractNumericTmdbId(clean);
}

function parseAddonBaseAndQuery(manifestUrl: string): { baseUrl: string; querySuffix: string } {
  const clean = String(manifestUrl || '').trim();
  const qIdx = clean.indexOf('?');
  const pathPart = qIdx >= 0 ? clean.slice(0, qIdx) : clean;
  const querySuffix = qIdx >= 0 ? clean.slice(qIdx) : '';
  const baseUrl = pathPart.replace(/\/manifest\.json$/i, '').replace(/\/+$/, '');
  return { baseUrl, querySuffix };
}

function getAddonBaseUrl(manifestUrl: string): string {
  return parseAddonBaseAndQuery(manifestUrl).baseUrl;
}

function getActiveXperienceAddon(db: EmbeddedDb) {
  return (
    db.installedAddons.find(
      a =>
        a.enabled !== false &&
        String(a.id || '') !== 'app.xperience.68052c2e-17e1-4f28-a702-702c024e22cb' &&
        (String(a.id || '').includes('xperience') || String(a.manifestUrl || '').includes('xperience-app.com'))
    ) || {
      id: XPERIENCE_ADDON_ID,
      manifestUrl: XPERIENCE_MANIFEST_URL,
      enabled: true,
      manifest: DEFAULT_ADDONS[0].manifest,
    }
  );
}

function getActiveBingecatAddon(db: EmbeddedDb) {
  return (
    db.installedAddons.find(
      a =>
        a.enabled !== false &&
        String(a.id || '') !== 'com.aicat.0b9bd9cb-5f2f-42e6-827d-46f911741fbe.nuvio' &&
        (String(a.id || '').includes('aicat') || String(a.manifestUrl || '').includes('bingecat.com'))
    ) || {
      id: BINGECAT_ADDON_ID,
      manifestUrl: BINGECAT_MANIFEST_URL,
      enabled: true,
      manifest: DEFAULT_ADDONS.find(a => a.id === BINGECAT_ADDON_ID)!.manifest,
    }
  );
}

function normalizeXperienceMetaItem(meta: any, fallbackType: 'movie' | 'series'): any | null {
  if (!meta || typeof meta !== 'object') return null;
  const rawId = String(meta.id || '').trim();
  const name = String(meta.name || meta.title || '').trim();
  if (!rawId || !name) return null;

  const stremioType = meta.type === 'series' || fallbackType === 'series' ? 'series' : 'movie';
  const mediaType: 'movie' | 'tv' = stremioType === 'series' ? 'tv' : 'movie';

  const imdbMatch = rawId.match(/^(tt\d+)/i) || String(meta.imdb_id || '').match(/^(tt\d+)/i);
  const imdbId = imdbMatch ? imdbMatch[1] : undefined;

  let tmdbId: number | undefined;
  const tmdbMatch = rawId.match(/^tmdb:(\d+)$/i) || rawId.match(/^tmdb-(?:movie|tv)-(\d+)$/i);
  if (tmdbMatch) {
    tmdbId = Number(tmdbMatch[1]);
  } else if (meta.moviedb_id && Number.isFinite(Number(meta.moviedb_id))) {
    tmdbId = Number(meta.moviedb_id);
  } else if (meta.tmdbId && Number.isFinite(Number(meta.tmdbId))) {
    tmdbId = Number(meta.tmdbId);
  }

  const releaseText = String(meta.releaseInfo || meta.year || meta.released || '').trim();
  const yearMatch = releaseText.match(/\b(19\d{2}|20\d{2})\b/);
  const year = yearMatch ? Number(yearMatch[1]) : undefined;

  const rawRating = Number(meta.imdbRating ?? meta.rating ?? 0);
  const voteAverage = Number.isFinite(rawRating) && rawRating > 0 ? Number(rawRating.toFixed(1)) : 0;

  const posterUrl = String(meta.poster || '').trim();
  const backdropUrl = String(meta.background || meta.banner || posterUrl || '').trim();
  const logoUrl = String(meta.logo || '').trim() || undefined;
  const genres = Array.isArray(meta.genres)
    ? meta.genres.filter((g: any) => typeof g === 'string' && g.trim()).map((g: string) => g.trim())
    : Array.isArray(meta.genre)
    ? meta.genre.filter((g: any) => typeof g === 'string' && g.trim())
    : [];

  const canonicalId = tmdbId
    ? `tmdb-${mediaType}-${tmdbId}`
    : imdbId
    ? imdbId
    : rawId;

  return {
    id: canonicalId,
    tmdbId,
    imdbId,
    title: name,
    mediaType,
    metadataAuthority: tmdbId ? 'tmdb' : 'addon',
    year,
    releaseDate: typeof meta.released === 'string' ? meta.released.slice(0, 10) : year ? `${year}-01-01` : undefined,
    voteAverage,
    posterUrl,
    nativePosterUrl: posterUrl,
    backdropUrl,
    nativeBackdropUrl: backdropUrl,
    logoUrl,
    overview: String(meta.description || meta.overview || '').trim(),
    genres,
  };
}

function classifyXperienceGroup(catalogId: string, name: string): { group: string; groupLabel: string } {
  const id = String(catalogId || '').toLowerCase();
  if (id.startsWith('aicat_')) return { group: 'bingecat', groupLabel: 'Bingecat Curated' };
  if (id.startsWith('streaming_') || id.startsWith('snoak_') || id.startsWith('fp_')) {
    return { group: 'streaming', groupLabel: 'Streaming Platforms' };
  }
  if (id.startsWith('anime_') || /anime/i.test(name)) return { group: 'anime', groupLabel: 'Anime' };
  if (id.startsWith('studio_')) return { group: 'studios', groupLabel: 'Studios' };
  if (id.startsWith('network_')) return { group: 'networks', groupLabel: 'Networks' };
  if (id.startsWith('genre_')) return { group: 'genres', groupLabel: 'Genres' };
  if (id.startsWith('director_')) return { group: 'directors', groupLabel: 'Directors' };
  if (id.startsWith('actor_')) return { group: 'actors', groupLabel: 'Actors' };
  if (id.startsWith('decade_')) return { group: 'decades', groupLabel: 'Decades' };
  if (id.startsWith('country_') || id.startsWith('world_')) return { group: 'world', groupLabel: 'World Cinema' };
  if (id.startsWith('award_') || id.startsWith('awards_')) return { group: 'awards', groupLabel: 'Awards' };
  if (id.startsWith('collection_') || id.includes('collection')) {
    return { group: 'collections', groupLabel: 'Collections' };
  }
  if (id.startsWith('trending_') || /trending/i.test(name)) return { group: 'trending', groupLabel: 'Trending' };
  return { group: 'curated', groupLabel: 'Curated Catalogs' };
}

function normalizeManifestCatalog(rawCat: any, addonId: string, manifestOrder: number) {
  const type: 'movie' | 'series' = rawCat.type === 'series' ? 'series' : 'movie';
  const id = String(rawCat.id || '').trim();
  const name = String(rawCat.name || id).trim();
  const extras = Array.isArray(rawCat.extra) ? rawCat.extra : [];
  const genreExtra = extras.find((e: any) => e?.name === 'genre');
  const searchExtra = extras.find((e: any) => e?.name === 'search');
  const skipExtra = extras.find((e: any) => e?.name === 'skip');
  const extraRequired = Array.isArray(rawCat.extraRequired) ? rawCat.extraRequired : [];
  const extraSupported = Array.isArray(rawCat.extraSupported) ? rawCat.extraSupported : [];

  const genres = Array.isArray(genreExtra?.options)
    ? genreExtra.options.filter((o: any) => typeof o === 'string' && o.trim() && o !== 'None')
    : [];
  const requiresGenre = Boolean(genreExtra?.isRequired || extraRequired.includes('genre'));
  const requiresSearch = Boolean(searchExtra?.isRequired || extraRequired.includes('search'));
  const supportsSkip = Boolean(skipExtra || extraSupported.includes('skip') || extras.length === 0);
  const { group, groupLabel } = classifyXperienceGroup(id, name);

  const explicitlyHome = rawCat.showInHome === true;
  const explicitlyHidden = rawCat.showInHome === false;
  const isHomeCatalog = explicitlyHome || (!explicitlyHidden && !requiresSearch && !requiresGenre);

  return {
    id,
    type,
    name,
    description: typeof rawCat.description === 'string' ? rawCat.description : undefined,
    group,
    groupLabel,
    genres,
    requiresGenre,
    requiresSearch,
    supportsSkip,
    isHomeCatalog,
    manifestOrder,
    addonId,
  };
}

function normalizeRawXperienceRootGroups(
  rawGroups: any[],
  catalogLookup: Map<string, any>
): { allGroups: any[]; homeGroups: any[]; stats: any } {
  const allGroups: any[] = [];
  const catalogFreq = new Map<string, number>();
  let totalFolders = 0;
  let totalSources = 0;
  let movieSourceCount = 0;
  let seriesSourceCount = 0;

  rawGroups.forEach((rg, gIdx) => {
    if (!rg || typeof rg !== 'object') return;
    const title = String(rg.title || rg.name || `Group ${gIdx + 1}`).trim();
    const id = String(rg.id || slugify(title));
    const slug = slugify(rg.slug || title || id);
    const enabled = rg.enabled !== false;
    const hidden = rg.hidden === true;
    const discoverOnly = rg.discoverOnly === true;
    const showInHome = rg.showInHome !== false && enabled && !hidden && !discoverOnly;
    const rawFolders = Array.isArray(rg.folders) ? rg.folders : [];

    let groupMovieCount = 0;
    let groupSeriesCount = 0;
    let groupSourceCount = 0;

    const folders = rawFolders.map((rf: any, fIdx: number) => {
      const fTitle = String(rf.title || rf.name || `Folder ${fIdx + 1}`).trim();
      const fId = String(rf.id || `${slug}-${slugify(fTitle)}`);
      const fSlug = slugify(rf.slug || fTitle || fId);
      const rawSources = Array.isArray(rf.sources) && rf.sources.length > 0
        ? rf.sources
        : Array.isArray(rf.catalogSources)
        ? rf.catalogSources
        : [];

      const sources = rawSources
        .filter((s: any) => s && (s.catalogId || s.id))
        .map((s: any, sIdx: number) => {
          const sType: 'movie' | 'series' = s.type === 'series' ? 'series' : 'movie';
          const catalogId = String(s.catalogId || s.id).trim();
          const catMeta = catalogLookup.get(`${sType}:${catalogId}`) || catalogLookup.get(catalogId);
          const genre = s.genre && s.genre !== 'None' ? String(s.genre) : null;
          const displayName =
            String(s.displayName || s.title || s.name || catMeta?.name || catalogId)
              .replace(/_/g, ' ')
              .trim();

          const catKey = `${sType}:${catalogId}`;
          catalogFreq.set(catKey, (catalogFreq.get(catKey) || 0) + 1);
          if (sType === 'series') {
            seriesSourceCount++;
            groupSeriesCount++;
          } else {
            movieSourceCount++;
            groupMovieCount++;
          }
          totalSources++;
          groupSourceCount++;

          return {
            addonId: String(s.addonId || catMeta?.addonId || XPERIENCE_ADDON_ID),
            type: sType,
            catalogId,
            genre,
            displayName,
            supportsSkip: catMeta?.supportsSkip !== false,
            requiresGenre: Boolean(catMeta?.requiresGenre),
            genres: Array.isArray(catMeta?.genres) ? catMeta.genres : [],
            order: typeof s.order === 'number' ? s.order : sIdx,
          };
        });

      const movieCount = sources.filter((s: any) => s.type === 'movie').length;
      const seriesCount = sources.filter((s: any) => s.type === 'series').length;
      totalFolders++;

      return {
        id: fId,
        slug: fSlug,
        title: fTitle,
        description: typeof rf.description === 'string' ? rf.description : '',
        hideTitle: Boolean(rf.hideTitle),
        enabled: rf.enabled !== false,
        hidden: rf.hidden === true,
        coverImageUrl: String(rf.coverImageUrl || rf.coverImage || rf.imageUrl || '').trim(),
        coverEmoji: rf.coverEmoji || null,
        heroBackdropUrl: String(rf.heroBackdropUrl || rf.backdropImageUrl || rf.backdropUrl || '').trim(),
        titleLogoUrl: String(rf.titleLogoUrl || rf.logoUrl || '').trim(),
        tileShape: String(rf.tileShape || 'LANDSCAPE'),
        order: typeof rf.order === 'number' ? rf.order : fIdx,
        movieCount,
        seriesCount,
        sources,
      };
    });

    allGroups.push({
      id,
      slug,
      title,
      description: typeof rg.description === 'string' ? rg.description : '',
      pinToTop: Boolean(rg.pinToTop),
      enabled,
      hidden,
      showInHome,
      discoverOnly,
      focusGlowEnabled: rg.focusGlowEnabled !== false,
      viewMode: String(rg.viewMode || 'carousel'),
      showAllTab: rg.showAllTab !== false,
      backdropImageUrl: String(rg.backdropImageUrl || rg.backdropUrl || '').trim(),
      order: typeof rg.order === 'number' ? rg.order : gIdx,
      folderCount: folders.length,
      sourceCount: groupSourceCount,
      movieSourceCount: groupMovieCount,
      seriesSourceCount: groupSeriesCount,
      folders,
    });
  });

  allGroups.sort((a, b) => {
    if (a.pinToTop !== b.pinToTop) return a.pinToTop ? -1 : 1;
    return a.order - b.order;
  });

  const homeGroups = allGroups.filter(g => g.showInHome && g.folders.length > 0);
  const sharedCatalogIds = Array.from(catalogFreq.entries())
    .filter(([, count]) => count > 1)
    .map(([k]) => k);

  return {
    allGroups,
    homeGroups,
    stats: {
      totalRootGroups: allGroups.length,
      totalFolders,
      totalSources,
      movieSourceCount,
      seriesSourceCount,
      uniqueCatalogIds: catalogFreq.size,
      sharedCatalogIds: sharedCatalogIds.slice(0, 50),
    },
  };
}

async function buildXperienceHomeState(seed: SeedBundle | null, db: EmbeddedDb, forceRefresh = false) {
  if (!forceRefresh && cachedXperienceHomeState && Date.now() - cachedXperienceHomeState.ts < 10 * 60 * 1000) {
    return cachedXperienceHomeState.data;
  }

  const xpAddon = getActiveXperienceAddon(db);
  const bcAddon = getActiveBingecatAddon(db);

  let xpManifestCatalogs: any[] = Array.isArray(xpAddon.manifest?.catalogs) ? xpAddon.manifest.catalogs : [];
  let bcManifestCatalogs: any[] = Array.isArray(bcAddon.manifest?.catalogs) ? bcAddon.manifest.catalogs : [];
  let liveWidgetsGroups: any[] | null = null;
  let liveHomeOrderWidgets: any[] | null = null;
  let source = 'bundled-seed';
  let liveSyncError: string | undefined;

  // Attempt lightweight live sync of Xperience widgets + manifests (never blocks if offline)
  try {
    const xpBase = getAddonBaseUrl(xpAddon.manifestUrl || XPERIENCE_MANIFEST_URL);
    const [widgetsRes, xpManRes] = await Promise.allSettled([
      fetchWithTimeout(`${xpBase}/fusion/widgets.json`, {}, 5500),
      xpManifestCatalogs.length === 0 || forceRefresh
        ? fetchWithTimeout(xpAddon.manifestUrl || XPERIENCE_MANIFEST_URL, {}, 5500)
        : Promise.resolve(null),
    ]);

    if (widgetsRes.status === 'fulfilled' && widgetsRes.value?.ok) {
      const wData = await widgetsRes.value.json();
      if (Array.isArray(wData)) {
        liveWidgetsGroups = wData;
        source = 'live-widgets';
      } else if (wData && typeof wData === 'object') {
        if (Array.isArray(wData.widgets)) {
          liveHomeOrderWidgets = wData.widgets;
          const groupWidgets = wData.widgets.filter(
            (w: any) => Array.isArray(w?.folders) || w?.type === 'collection_row' || w?.kind === 'group'
          );
          if (groupWidgets.length > 0) {
            liveWidgetsGroups = groupWidgets;
            source = 'live-widgets';
          }
        } else if (Array.isArray(wData.groups)) {
          liveWidgetsGroups = wData.groups;
          source = 'live-widgets';
        }
      }
    }

    if (xpManRes.status === 'fulfilled' && xpManRes.value && xpManRes.value.ok) {
      const man = await xpManRes.value.json();
      if (Array.isArray(man?.catalogs) && man.catalogs.length > 0) {
        xpManifestCatalogs = man.catalogs;
      }
    }
  } catch (err: any) {
    liveSyncError = err?.message || 'Offline — using bundled catalog data';
  }

  if (bcManifestCatalogs.length === 0) {
    try {
      const bcRes = await fetchWithTimeout(bcAddon.manifestUrl || BINGECAT_MANIFEST_URL, {}, 5000);
      if (bcRes.ok) {
        const man = await bcRes.json();
        if (Array.isArray(man?.catalogs)) {
          bcManifestCatalogs = man.catalogs;
        }
      }
    } catch {
      // use cached
    }
  }

  // Build unified normalized catalog list from Xperience + Bingecat manifests
  const allCatalogs: any[] = [];
  const catalogLookup = new Map<string, any>();

  xpManifestCatalogs.forEach((rawCat, idx) => {
    const norm = normalizeManifestCatalog(rawCat, xpAddon.id || XPERIENCE_ADDON_ID, idx);
    if (!norm.id) return;
    allCatalogs.push(norm);
    catalogLookup.set(`${norm.type}:${norm.id}`, norm);
    if (!catalogLookup.has(norm.id)) catalogLookup.set(norm.id, norm);
  });

  bcManifestCatalogs.forEach((rawCat, idx) => {
    const norm = normalizeManifestCatalog(rawCat, bcAddon.id || BINGECAT_ADDON_ID, 10_000 + idx);
    if (!norm.id) return;
    if (!catalogLookup.has(`${norm.type}:${norm.id}`)) {
      allCatalogs.push(norm);
      catalogLookup.set(`${norm.type}:${norm.id}`, norm);
      if (!catalogLookup.has(norm.id)) catalogLookup.set(norm.id, norm);
    }
  });

  const rawGroups =
    Array.isArray(liveWidgetsGroups) && liveWidgetsGroups.length > 0
      ? liveWidgetsGroups
      : [];

  const { allGroups, homeGroups, stats } = normalizeRawXperienceRootGroups(rawGroups, catalogLookup);

  // Determine home catalogs: manifest catalogs marked for Home + curated defaults (excluding AI recommendation lists that belong in For You)
  const homeCatalogsRaw = allCatalogs.filter(
    c => c.isHomeCatalog && !c.requiresSearch && !isAiRecommendationCatalog(c)
  );
  // Prioritize key trending / curated / Bingecat catalogs first while keeping a clean cap for fast Home rendering
  const prioritizedHomeCatalogs = homeCatalogsRaw
    .filter(c => !c.id.startsWith('actor_') && !c.id.startsWith('director_') && !c.id.startsWith('discover_all_'))
    .slice(0, 18);

  const fallbackHomeCatalogs =
    prioritizedHomeCatalogs.length > 0
      ? prioritizedHomeCatalogs
      : [
          {
            id: 'aicat_streamservice_10648454',
            type: 'movie',
            name: 'Trending Daily Movies',
            group: 'trending',
            groupLabel: 'Trending',
            genres: [],
            requiresGenre: false,
            requiresSearch: false,
            supportsSkip: true,
            isHomeCatalog: true,
            manifestOrder: 0,
            addonId: xpAddon.id,
          },
          {
            id: 'aicat_streamservice_10648455',
            type: 'series',
            name: 'Trending Daily Series',
            group: 'trending',
            groupLabel: 'Trending',
            genres: [],
            requiresGenre: false,
            requiresSearch: false,
            supportsSkip: true,
            isHomeCatalog: true,
            manifestOrder: 1,
            addonId: xpAddon.id,
          },
        ];

  // Build homeOrder combining top home catalogs + all home root groups
  const homeOrder: any[] = [];
  let orderCounter = 0;

  if (Array.isArray(liveHomeOrderWidgets) && liveHomeOrderWidgets.length > 0) {
    for (const w of liveHomeOrderWidgets) {
      if (Array.isArray(w?.folders)) {
        const gId = String(w.id || slugify(w.title || w.name || ''));
        const matched = homeGroups.find(g => g.id === gId || g.slug === slugify(w.title || ''));
        if (matched) {
          homeOrder.push({ kind: 'group', id: matched.id, slug: matched.slug, title: matched.title, order: orderCounter++ });
        }
      } else if (w?.catalogId) {
        const type: 'movie' | 'series' = w.type === 'series' ? 'series' : 'movie';
        homeOrder.push({
          kind: 'catalog',
          id: String(w.catalogId),
          type,
          name: String(w.title || w.name || w.catalogId),
          order: orderCounter++,
          genre: w.genre && w.genre !== 'None' ? String(w.genre) : null,
          widgetId: w.id ? String(w.id) : undefined,
        });
      }
    }
  }

  if (homeOrder.length === 0) {
    // Interleave lead catalogs and root groups nicely on Home
    const leadCats = fallbackHomeCatalogs.slice(0, 4);
    const restCats = fallbackHomeCatalogs.slice(4, 12);

    leadCats.forEach(cat => {
      homeOrder.push({
        kind: 'catalog',
        id: cat.id,
        type: cat.type,
        name: cat.name,
        order: orderCounter++,
      });
    });

    homeGroups.forEach((g, idx) => {
      homeOrder.push({
        kind: 'group',
        id: g.id,
        slug: g.slug,
        title: g.title,
        order: orderCounter++,
      });
      if (idx < restCats.length) {
        const cat = restCats[idx];
        homeOrder.push({
          kind: 'catalog',
          id: cat.id,
          type: cat.type,
          name: cat.name,
          order: orderCounter++,
        });
      }
    });
  }

  const state = {
    configHash: `local-${source}-${allGroups.length}-${fallbackHomeCatalogs.length}-${allCatalogs.length}`,
    syncedAt: new Date().toISOString(),
    source,
    liveSyncError,
    totalRootGroups: allGroups.length,
    homeGroupCount: homeGroups.length,
    homeCatalogCount: fallbackHomeCatalogs.length,
    homeOrder,
    homeGroups,
    allGroups,
    homeCatalogs: fallbackHomeCatalogs,
    allCatalogs,
    catalogLookup,
    stats,
  };

  cachedXperienceHomeState = { ts: Date.now(), data: state };
  return state;
}

async function fetchXperienceCatalogItemsLocal(
  seed: SeedBundle | null,
  db: EmbeddedDb,
  type: 'movie' | 'series',
  catalogId: string,
  options: { skip?: number; genre?: string; forceRefresh?: boolean } = {}
) {
  const skip = options.skip || 0;
  const genre = options.genre && options.genre !== 'All' && options.genre !== 'None' ? options.genre : '';
  const cacheKey = `xp-cat:${type}:${catalogId}:${genre}:${skip}`;
  if (!options.forceRefresh) {
    const cached = getCached(cacheKey, 5 * 60 * 1000);
    if (cached) return cached;
  }

  const state = await buildXperienceHomeState(seed, db, false);
  const catMeta = state.catalogLookup.get(`${type}:${catalogId}`) || state.catalogLookup.get(catalogId);

  // Pick which addon owns this catalog (Bingecat vs Xperience vs other installed catalog addons)
  const xpAddon = getActiveXperienceAddon(db);
  const bcAddon = getActiveBingecatAddon(db);
  const candidateAddons: any[] = [];

  if (catMeta?.addonId) {
    const matched = db.installedAddons.find(a => a.id === catMeta.addonId);
    if (matched) candidateAddons.push(matched);
  }
  if (catalogId.startsWith('aicat_list_') || catalogId.startsWith('aicat_because_')) {
    candidateAddons.push(bcAddon, xpAddon);
  } else {
    candidateAddons.push(xpAddon, bcAddon);
  }

  const triedUrls = new Set<string>();
  const extraParts: string[] = [];
  if (genre) extraParts.push(`genre=${encodeURIComponent(genre)}`);
  else if (catMeta?.requiresGenre) extraParts.push('genre=None');
  if (skip > 0) extraParts.push(`skip=${skip}`);
  const extraSuffix = extraParts.length > 0 ? `/${extraParts.join('&')}` : '';

  for (const addon of candidateAddons) {
    if (!addon?.manifestUrl) continue;
    const { baseUrl, querySuffix } = parseAddonBaseAndQuery(addon.manifestUrl);
    const url = `${baseUrl}/catalog/${encodeURIComponent(type)}/${encodeURIComponent(catalogId)}${extraSuffix}.json${querySuffix}`;
    if (triedUrls.has(url)) continue;
    triedUrls.add(url);

    try {
      const res = await fetchWithTimeout(url, {}, 7500);
      if (!res.ok) continue;
      const json = await res.json();
      const metas = Array.isArray(json?.metas) ? json.metas : [];
      const items = metas
        .map((m: any) => normalizeXperienceMetaItem(m, type))
        .filter((it: any) => it && (it.posterUrl || it.backdropUrl));

      if (items.length > 0) {
        const result = {
          items,
          hasMore: items.length >= 20,
          catalog: catMeta
            ? {
                id: catMeta.id,
                type: catMeta.type,
                name: catMeta.name,
                group: catMeta.group,
                groupLabel: catMeta.groupLabel,
                genres: catMeta.genres,
                supportsSkip: catMeta.supportsSkip,
              }
            : {
                id: catalogId,
                type,
                name: catalogId.replace(/_/g, ' '),
                group: 'curated',
                groupLabel: 'Curated',
                genres: [],
                supportsSkip: true,
              },
        };
        setCached(cacheKey, result);
        return result;
      }
    } catch {
      // try next candidate addon
    }
  }

  // Fallback 1: Catalog-aware TMDB discovery so each row shows relevant distinct titles
  const targetMediaType: 'movie' | 'tv' = type === 'series' ? 'tv' : 'movie';
  if (hasTmdbCredentials(db)) {
    try {
      const page = Math.floor(skip / 20) + 1;
      const catHint = `${catalogId} ${catMeta?.name || ''} ${genre}`.toLowerCase();
      let endpoint = `/trending/${targetMediaType}/week`;
      const queryParams: Record<string, string | number | undefined> = { page };

      if (catHint.includes('top 10') || catHint.includes('top_rated') || catHint.includes('top rated') || catHint.includes('acclaimed')) {
        endpoint = `/${targetMediaType}/top_rated`;
      } else if (catHint.includes('upcoming') || catHint.includes('new')) {
        endpoint = targetMediaType === 'movie' ? '/movie/upcoming' : '/tv/on_the_air';
      } else if (catHint.includes('anime')) {
        endpoint = `/discover/${targetMediaType}`;
        queryParams.with_genres = '16';
        queryParams.with_original_language = 'ja';
        queryParams.sort_by = 'popularity.desc';
      } else if (catHint.includes('korean') || catHint.includes('kdrama')) {
        endpoint = `/discover/${targetMediaType}`;
        queryParams.with_original_language = 'ko';
        queryParams.sort_by = 'popularity.desc';
      } else if (catHint.includes('hindi') || catHint.includes('bollywood')) {
        endpoint = `/discover/${targetMediaType}`;
        queryParams.with_original_language = 'hi';
        queryParams.sort_by = 'popularity.desc';
      } else if (catHint.includes('popular') || catHint.includes('recommendation') || catHint.includes('pirated')) {
        endpoint = `/${targetMediaType}/popular`;
      } else if (genre) {
        const mapped = GENRE_SLUG_TO_TMDB[slugify(genre)];
        const gid = targetMediaType === 'tv' ? mapped?.tvId : mapped?.movieId;
        if (gid) {
          endpoint = `/discover/${targetMediaType}`;
          queryParams.with_genres = String(gid);
          queryParams.sort_by = 'popularity.desc';
        }
      }

      const data = await tmdbRequest(endpoint, queryParams);
      const items = normalizeTmdbList(data, targetMediaType);
      if (items.length > 0) {
        return { items, hasMore: page < 5, catalog: catMeta };
      }
    } catch {
      // fall through to offline pool
    }
  }

  // Fallback 2: Rich offline bundled media pool filtered by mediaType & deterministic slice by catalogId
  const pool = getFallbackMediaPool(seed, db).filter(it => it.mediaType === targetMediaType);
  const fullPool = pool.length >= 8 ? pool : getFallbackMediaPool(seed, db);
  let hash = 0;
  for (let i = 0; i < catalogId.length; i++) hash = (hash * 31 + catalogId.charCodeAt(i)) >>> 0;
  const offset = fullPool.length > 0 ? (hash + skip) % fullPool.length : 0;
  const rotated = [...fullPool.slice(offset), ...fullPool.slice(0, offset)].slice(0, 20);
  return {
    items: rotated,
    hasMore: false,
    catalog: catMeta,
  };
}

function buildDynamicEventsList(seed: SeedBundle | null): any[] {
  const rawEvents = Array.isArray(seed?.events) ? seed!.events : [];
  const now = Date.now();
  return rawEvents.map(ev => {
    let daysUntil = ev.daysUntil;
    let status = ev.status || 'upcoming';
    let countdownLabel = ev.countdownLabel || 'Featured Event';

    if (ev.releaseDate) {
      const releaseMs = Date.parse(`${ev.releaseDate}T00:00:00Z`);
      if (Number.isFinite(releaseMs)) {
        const diffDays = Math.ceil((releaseMs - now) / (1000 * 60 * 60 * 24));
        daysUntil = diffDays;
        if (diffDays <= 0 && diffDays >= -21) {
          status = 'live';
          countdownLabel = diffDays === 0 ? 'Premieres Today' : 'Now Playing';
        } else if (diffDays < -21) {
          status = 'released';
          countdownLabel = 'Released';
        } else {
          status = 'upcoming';
          countdownLabel = diffDays === 1 ? '1 Day Until Premiere' : `${diffDays} Days Until Premiere`;
        }
      }
    }

    return {
      ...ev,
      daysUntil,
      status,
      countdownLabel,
    };
  });
}

async function resolveEssentialStubById(
  rawId: string,
  byId: Map<string, any>
): Promise<any | null> {
  const cachedHit = byId.get(rawId);
  if (cachedHit) return cachedHit;

  const match = String(rawId || '').match(/^tmdb-(movie|tv)-(\d+)$/i);
  if (!match) return null;
  const mType = match[1].toLowerCase() === 'tv' ? 'tv' : 'movie';
  const numId = Number(match[2]);
  if (!numId) return null;

  try {
    const raw = await tmdbRequest(`/${mType}/${numId}`);
    if (raw && raw.id) {
      return normalizeTmdbItem(raw, mType);
    }
  } catch {
    // ignore single lookup failure
  }
  return null;
}

async function buildTrendingSpotlightPayload(
  seed: SeedBundle | null,
  db: EmbeddedDb,
  eventIdParam?: string | null
) {
  const events = buildDynamicEventsList(seed);
  const pool = getFallbackMediaPool(seed, db);

  let selected =
    (eventIdParam ? events.find(e => e.id === eventIdParam) : null) ||
    events.find(e => e.id.includes('avengers-doomsday')) ||
    events[0] ||
    null;

  if (!selected && pool.length > 0) {
    const lead = pool[0];
    selected = {
      id: `event-${lead.id}`,
      title: lead.title,
      subtitle: lead.year ? `Featured Release · ${lead.year}` : 'Featured Spotlight',
      tag: 'Spotlight',
      category: 'movie',
      status: 'live',
      releaseDate: lead.releaseDate || null,
      daysUntil: 0,
      countdownLabel: 'Now Trending',
      paletteId: 'feathery-amber',
      paletteName: 'Feathery Amber',
      accentColor: '#f59e0b',
      posterUrl: lead.posterUrl,
      officialPosterUrl: lead.posterUrl,
      backdropUrl: lead.backdropUrl || lead.posterUrl,
      logoUrl: lead.logoUrl,
      mediaType: lead.mediaType,
      tmdbId: lead.tmdbId,
      overview: lead.overview,
    };
  }

  const palette =
    (selected?.paletteId && EVENT_PALETTES[selected.paletteId]) || EVENT_PALETTES['latverian-emerald'];

  // Resolve verified essentials accurately (local pool -> TMDB by ID -> collection/recommendations for the selected event)
  const verified = selected?.id ? seed?.verifiedEssentials?.[selected.id] : null;
  let essentials: any[] = [];
  if (verified && Array.isArray(verified.allowedIds) && verified.allowedIds.length > 0) {
    const byId = new Map(pool.map(p => [p.id, p]));
    const resolved = await Promise.all(
      verified.allowedIds.slice(0, 24).map((id: string) => resolveEssentialStubById(id, byId))
    );
    essentials = resolved.filter(Boolean);
  }
  if (essentials.length === 0 && selected?.franchiseName) {
    const q = String(selected.franchiseName).toLowerCase();
    const matchedFr = (seed?.franchises || []).find(
      fr => q.includes(String(fr.id || '').toLowerCase()) || q.includes(String(fr.name || '').toLowerCase().split(' ')[0])
    );
    if (matchedFr && Array.isArray(matchedFr.parts)) {
      essentials = matchedFr.parts.slice(0, 20);
    }
  }
  if (essentials.length === 0 && selected?.tmdbId && hasTmdbCredentials(db)) {
    const mType: 'movie' | 'tv' = selected.mediaType === 'tv' ? 'tv' : 'movie';
    try {
      const raw = await tmdbRequest(`/${mType}/${selected.tmdbId}`, {
        append_to_response: 'recommendations,similar',
      });
      if (mType === 'movie' && raw?.belongs_to_collection?.id) {
        const col = await tmdbRequest(`/collection/${raw.belongs_to_collection.id}`).catch(() => null);
        if (Array.isArray(col?.parts)) {
          essentials = col.parts
            .filter((p: any) => p?.id && Number(p.id) !== Number(selected.tmdbId))
            .map((p: any) => normalizeTmdbItem(p, 'movie'));
        }
      }
      if (essentials.length === 0) {
        const recList =
          (Array.isArray(raw?.recommendations?.results) && raw.recommendations.results.length > 0
            ? raw.recommendations.results
            : raw?.similar?.results) || [];
        essentials = recList.slice(0, 12).map((r: any) => normalizeTmdbItem(r, mType));
      }
    } catch {
      // keep essentials empty rather than polluting with unrelated titles
    }
  }

  const nextIdx = selected ? (events.findIndex(e => e.id === selected.id) + 1) % Math.max(1, events.length) : 0;
  const nextEvent = events[nextIdx];

  return {
    id: selected?.id || 'spotlight-default',
    eventId: selected?.id || 'spotlight-default',
    mode: 'live',
    isVariable: true,
    category: selected?.category || 'franchise',
    status: selected?.status || 'upcoming',
    phaseLabel: selected?.tag || 'Featured Event',
    eventTitle: selected?.title || 'Pineapple+ Spotlight',
    headline: selected?.title || 'Pineapple+ Spotlight',
    subtitle: selected?.subtitle || selected?.overview || 'Essential watchlists & upcoming premieres',
    targetTitle: selected?.title || 'Spotlight',
    targetMediaId: selected?.tmdbId ? `tmdb-${selected.mediaType || 'movie'}-${selected.tmdbId}` : undefined,
    targetMediaType: selected?.mediaType || 'movie',
    tmdbId: selected?.tmdbId,
    releaseDate: selected?.releaseDate || null,
    releaseTimestampUtc: selected?.releaseDate ? `${selected.releaseDate}T00:00:00.000Z` : null,
    region: selected?.region || 'US',
    daysUntil: selected?.daysUntil ?? null,
    countdownLabel: selected?.countdownLabel || 'Featured Event',
    countdownSublabel: selected?.subtitle || '',
    backdropUrl: selected?.backdropUrl || selected?.posterUrl || '',
    posterUrl: selected?.posterUrl || selected?.officialPosterUrl || '',
    officialPosterUrl: selected?.officialPosterUrl || selected?.posterUrl || '',
    logoUrl: selected?.logoUrl,
    franchiseId: selected?.franchiseId,
    franchiseName: selected?.franchiseName,
    palette,
    essentialsTitle: selected?.franchiseName ? `Essential ${selected.franchiseName} Watchlist` : 'Essential Watchlist',
    essentialsSubtitle: 'Curated canon titles to watch before premiere',
    essentials: essentials.slice(0, 24),
    essentialSections:
      essentials.length > 0
        ? [
            {
              id: 'core',
              title: 'Core Essentials',
              subtitle: 'Must-watch chapters',
              items: essentials.slice(0, 8),
            },
            ...(essentials.length > 8
              ? [
                  {
                    id: 'if-you-have-time',
                    title: 'If You Have Time',
                    subtitle: 'Key supporting stories',
                    items: essentials.slice(8, 16),
                  },
                ]
              : []),
            ...(essentials.length > 16
              ? [
                  {
                    id: 'completionist',
                    title: 'Completionist Canon',
                    subtitle: 'Full saga timeline',
                    items: essentials.slice(16, 30),
                  },
                ]
              : []),
          ]
        : [],
    nextPreviewLabel: nextEvent?.title,
    nextEventId: nextEvent?.id,
    quote: selected?.tagline ? { text: selected.tagline, source: 'tagline' } : null,
    generatedAt: new Date().toISOString(),
  };
}

async function fetchDetailsWithFallbacks(
  seed: SeedBundle | null,
  db: EmbeddedDb,
  mediaType: 'movie' | 'tv',
  rawId: string
) {
  // 1. Try TMDB API if configured
  if (hasTmdbCredentials(db)) {
    try {
      const numericId = await resolveTmdbNumericId(mediaType, rawId);
      if (numericId) {
        const raw = await tmdbRequest(`/${mediaType}/${numericId}`, {
          append_to_response: 'credits,videos,external_ids,recommendations,similar,images',
        });
        const base = normalizeTmdbItem(raw, mediaType);
        const videos = Array.isArray(raw.videos?.results) ? raw.videos.results : [];
        const trailer =
          videos.find((v: any) => v.site === 'YouTube' && v.type === 'Trailer' && v.official) ||
          videos.find((v: any) => v.site === 'YouTube' && v.type === 'Trailer') ||
          videos.find((v: any) => v.site === 'YouTube');
        const logos = Array.isArray(raw.images?.logos) ? raw.images.logos : [];
        const enLogo = logos.find((l: any) => l.iso_639_1 === 'en') || logos[0];
        const seasons = Array.isArray(raw.seasons)
          ? raw.seasons
              .filter((s: any) => s.season_number >= 0)
              .map((s: any) => ({
                seasonNumber: s.season_number,
                name: s.name || `Season ${s.season_number}`,
                episodeCount: s.episode_count || 0,
                overview: s.overview || '',
                posterUrl: s.poster_path ? `${TMDB_IMG_W500}${s.poster_path}` : base.posterUrl,
                airDate: s.air_date || undefined,
                seasonAuthority: 'tmdb',
              }))
          : undefined;
        const cast = Array.isArray(raw.credits?.cast)
          ? raw.credits.cast.slice(0, 20).map((c: any) => ({
              id: c.id,
              name: c.name,
              character: c.character || '',
              profilePath: c.profile_path ? `${TMDB_IMG_W500}${c.profile_path}` : undefined,
            }))
          : [];
        const crew = Array.isArray(raw.credits?.crew)
          ? raw.credits.crew
              .filter((c: any) => ['Director', 'Creator', 'Writer', 'Screenplay', 'Executive Producer'].includes(c.job))
              .slice(0, 10)
              .map((c: any) => ({ id: c.id, name: c.name, job: c.job }))
          : [];
        const similarRaw =
          (Array.isArray(raw.recommendations?.results) && raw.recommendations.results.length > 0
            ? raw.recommendations.results
            : raw.similar?.results) || [];

        return {
          ...base,
          logoUrl: enLogo?.file_path ? `${TMDB_IMG_ORIG}${enLogo.file_path}` : undefined,
          trailerKey: trailer?.key || undefined,
          seasons,
          cast,
          crew,
          similar: similarRaw.slice(0, 20).map((s: any) => normalizeTmdbItem(s, mediaType)),
          collection: raw.belongs_to_collection
            ? {
                id: raw.belongs_to_collection.id,
                name: raw.belongs_to_collection.name,
                posterUrl: raw.belongs_to_collection.poster_path
                  ? `${TMDB_IMG_W500}${raw.belongs_to_collection.poster_path}`
                  : undefined,
                backdropUrl: raw.belongs_to_collection.backdrop_path
                  ? `${TMDB_IMG_ORIG}${raw.belongs_to_collection.backdrop_path}`
                  : undefined,
                parts: [],
              }
            : undefined,
        };
      }
    } catch {
      // fall through to Cinemeta / Xperience / bundled pool
    }
  }

  const stremioType = mediaType === 'tv' ? 'series' : 'movie';
  const pool = getFallbackMediaPool(seed, db);
  const numericId = extractNumericTmdbId(rawId);
  const poolHit = pool.find(
    it =>
      it.id === rawId ||
      (numericId && Number(it.tmdbId) === numericId && it.mediaType === mediaType) ||
      (it.imdbId && it.imdbId === rawId)
  );
  const imdbId = /^tt\d+$/i.test(rawId) ? rawId : poolHit?.imdbId;

  // 2. Try public Cinemeta (requires zero API key!) when IMDb ID is known
  if (imdbId) {
    try {
      const res = await fetchWithTimeout(
        `https://v3-cinemeta.strem.io/meta/${stremioType}/${encodeURIComponent(imdbId)}.json`,
        {},
        6500
      );
      if (res.ok) {
        const data = await res.json();
        const m = data?.meta;
        if (m) {
          const videos = Array.isArray(m.videos) ? m.videos : [];
          const seasonMap = new Map<number, any[]>();
          videos.forEach((v: any) => {
            const sNum = Number(v.season ?? 1);
            if (!Number.isFinite(sNum) || sNum < 0) return;
            if (!seasonMap.has(sNum)) seasonMap.set(sNum, []);
            seasonMap.get(sNum)!.push(v);
          });
          const seasons =
            mediaType === 'tv'
              ? Array.from(seasonMap.entries())
                  .sort((a, b) => a[0] - b[0])
                  .map(([seasonNumber, eps]) => ({
                    seasonNumber,
                    name: seasonNumber === 0 ? 'Specials' : `Season ${seasonNumber}`,
                    episodeCount: eps.length,
                    overview: '',
                    posterUrl: m.poster || poolHit?.posterUrl || '',
                    seasonAuthority: 'cinemeta',
                  }))
              : undefined;

          return {
            id: poolHit?.id || rawId,
            tmdbId: poolHit?.tmdbId || numericId || undefined,
            imdbId,
            title: m.name || poolHit?.title || 'Untitled',
            mediaType,
            metadataAuthority: 'cinemeta',
            year: m.year ? Number(String(m.year).slice(0, 4)) || undefined : poolHit?.year,
            releaseDate: m.released ? String(m.released).slice(0, 10) : poolHit?.releaseDate,
            voteAverage: Number(m.imdbRating) || poolHit?.voteAverage || 0,
            posterUrl: m.poster || poolHit?.posterUrl || '',
            nativePosterUrl: m.poster || poolHit?.posterUrl || '',
            backdropUrl: m.background || poolHit?.backdropUrl || m.poster || '',
            nativeBackdropUrl: m.background || poolHit?.backdropUrl || m.poster || '',
            logoUrl: m.logo || poolHit?.logoUrl,
            overview: m.description || poolHit?.overview || '',
            genres: Array.isArray(m.genres) ? m.genres : poolHit?.genres || [],
            runtime: m.runtime ? parseInt(String(m.runtime), 10) || undefined : undefined,
            cast: Array.isArray(m.cast)
              ? m.cast.map((name: string, idx: number) => ({ id: idx + 1, name, character: '' }))
              : [],
            crew: Array.isArray(m.director)
              ? m.director.map((name: string, idx: number) => ({ id: idx + 1, name, job: 'Director' }))
              : [],
            seasons,
            similar: pool.filter(it => it.mediaType === mediaType && it.id !== (poolHit?.id || rawId)).slice(0, 12),
          };
        }
      }
    } catch {
      // fall through
    }
  }

  // 3. Fallback directly to bundled pool item
  if (poolHit) {
    return {
      ...poolHit,
      cast: [],
      crew: [],
      similar: pool.filter(it => it.mediaType === mediaType && it.id !== poolHit.id).slice(0, 12),
    };
  }

  throw new Error('Title details unavailable offline');
}

async function fetchAddonStreams(
  type: string,
  id: string,
  season?: string | null,
  episode?: string | null,
  opts?: { title?: string | null; tmdbId?: string | null; imdbId?: string | null; audio?: string | null }
) {
  const db = loadDb();
  const isTv = type === 'tv' || type === 'series';
  const stremioType = isTv ? 'series' : 'movie';
  const cleanSeason = Math.max(1, Number(season) || 1);
  const cleanEpisode = Math.max(1, Number(episode) || 1);

  let imdbId = opts?.imdbId && /^tt\d+/i.test(opts.imdbId) ? opts.imdbId : /^tt\d+/i.test(id) ? id.split(':')[0] : undefined;
  let tmdbId =
    (opts?.tmdbId && Number.isFinite(Number(opts.tmdbId)) ? Number(opts.tmdbId) : undefined) ||
    extractNumericTmdbId(id) ||
    undefined;

  if (!tmdbId && imdbId && hasTmdbCredentials(db)) {
    try {
      tmdbId = (await resolveTmdbNumericId(isTv ? 'tv' : 'movie', imdbId)) || undefined;
    } catch {}
  }
  if (!imdbId && tmdbId && hasTmdbCredentials(db)) {
    try {
      const ext = await tmdbRequest(`/${isTv ? 'tv' : 'movie'}/${tmdbId}/external_ids`);
      if (ext?.imdb_id) imdbId = ext.imdb_id;
    } catch {}
  }

  const allStreams: any[] = [];
  const baseTitle = (opts?.title || 'Stream').replace(/[^a-zA-Z0-9 ]/g, '').trim() || 'Stream';
  const selectedAudio = opts?.audio ? opts.audio.toLowerCase() : '';

  // 1. Verified browser-playable web embed servers (matching server/addons.ts)
  const embedStreams = buildEmbedServerStreams({
    mediaType: isTv ? 'tv' : 'movie',
    tmdbId: tmdbId || undefined,
    imdbId: imdbId || undefined,
    season: isTv ? cleanSeason : 1,
    episode: isTv ? cleanEpisode : 1,
    title: baseTitle,
    selectedAudio,
  });
  allStreams.push(...embedStreams);

  // 2. Query installed Stremio stream addons directly
  const idCandidates: string[] = [];
  if (imdbId) idCandidates.push(isTv ? `${imdbId}:${cleanSeason}:${cleanEpisode}` : imdbId);
  if (tmdbId) idCandidates.push(isTv ? `tmdb:${tmdbId}:${cleanSeason}:${cleanEpisode}` : `tmdb:${tmdbId}`);
  if (idCandidates.length === 0 && id) {
    idCandidates.push(isTv && !id.includes(':') ? `${id}:${cleanSeason}:${cleanEpisode}` : id);
  }

  const enabledAddons = db.installedAddons.filter(a => {
    if (a.enabled === false) return false;
    if (a.id === STREAILER_ADDON_ID || String(a.manifestUrl || '').includes('streailer.elfhosted.com')) return false;
    const status = getDynamicAddonExpiryStatus(a);
    if (status.isDynamic && status.needsRenewal) return false;
    return true;
  });
  await Promise.all(
    enabledAddons.map(async addon => {
      const resources = addon.manifest?.resources || [];
      const supportsStream = resources.some((r: any) => r === 'stream' || r?.name === 'stream');
      if (!supportsStream || !addon.manifestUrl || !addon.manifestUrl.startsWith('http')) return;

      const { baseUrl, querySuffix } = parseAddonBaseAndQuery(addon.manifestUrl);
      for (const candidateId of idCandidates) {
        const streamUrl = `${baseUrl}/stream/${encodeURIComponent(stremioType)}/${encodeURIComponent(candidateId)}.json${querySuffix}`;
        try {
          const res = await fetchWithTimeout(streamUrl, {}, 18000);
          if (!res.ok) {
            if (isDynamicUrlAddon(addon) && isAddonStreamUrlExpiredError(res.status)) {
              db.installedAddons = db.installedAddons.map(a =>
                a.id === addon.id
                  ? {
                      ...a,
                      lastStatus: 'expired',
                      lastStatusMessage:
                        'Dynamic URL expired or captcha required. Renew with a fresh 7-day URL or permanent Discord link.',
                    }
                  : a
              );
              saveDb(db);
            }
            continue;
          }
          const json = await res.json();
          const streams = Array.isArray(json?.streams) ? json.streams : [];
          if (streams.length === 0) continue;

          streams.slice(0, 15).forEach((s: any, idx: number) => {
            if (!s?.url && !s?.infoHash) return;
            const title = String(s.title || s.description || s.name || 'Stream');
            const qualityMatch = title.match(/\b(2160p|4K|1080p|720p|480p|HDR|DV)\b/i);
            const isMagnet = Boolean(s.infoHash);
            const url = s.url || `magnet:?xt=urn:btih:${s.infoHash}`;
            const isDirectVideo = !isMagnet && Boolean(s.url);
            allStreams.push({
              id: `${addon.id}-${idx}-${s.infoHash || s.url || idx}`,
              addonId: addon.id,
              addonName: addon.manifest?.name || addon.id,
              serverName: addon.manifest?.name || 'Addon',
              name: s.name || addon.manifest?.name || 'Stream',
              title,
              description: s.description || s.title || '',
              url,
              directUrl: isDirectVideo ? url : undefined,
              format: isMagnet ? 'magnet' : 'video',
              sourceType: isMagnet ? 'torrent' : 'http',
              isBrowserPlayable: true,
              infoHash: s.infoHash,
              fileIdx: s.fileIdx,
              quality: qualityMatch ? qualityMatch[1].toUpperCase() : 'HD',
              behaviorHints: s.behaviorHints,
            });
          });
          break;
        } catch {
          // ignore unreachable stream addon
        }
      }
    })
  );

  return allStreams;
}

async function readJsonBody(init?: RequestInit): Promise<any> {
  if (!init?.body) return {};
  if (typeof init.body === 'string') {
    try {
      return JSON.parse(init.body);
    } catch {
      return {};
    }
  }
  return {};
}

async function handleEmbeddedApiRequest(urlStr: string, init?: RequestInit): Promise<Response> {
  const seed = await ensureSeedLoaded();
  const parsed = new URL(urlStr, window.location.origin);
  const pathname = parsed.pathname;
  const search = parsed.searchParams;
  const method = (init?.method || 'GET').toUpperCase();
  const db = loadDb();
  const pool = getFallbackMediaPool(seed, db);

  // --- Health ---
  if (pathname === '/api/health') {
    return jsonResponse({
      status: 'ok',
      mode: 'embedded-local',
      tmdbConfigured: hasTmdbCredentials(db),
      seedLoaded: Boolean(seed),
      counts: {
        xperienceGroups: seed?.xperienceRawGroups?.length || 0,
        events: seed?.events?.length || 0,
        buzzItems: seed?.newsHub?.items?.length || 0,
        brands: seed?.brands?.length || 0,
        franchises: seed?.franchises?.length || 0,
        collections: seed?.collections?.length || 0,
        tracking: db.tracking.length,
        watchHistory: db.watchHistory.length,
        addons: db.installedAddons.length,
        embedServers: EMBED_SERVER_IDS.length,
        asianHubCountries: ASIAN_COUNTRIES.length,
      },
      timestamp: new Date().toISOString(),
    });
  }

  if (pathname === '/api/streams/embed-servers') {
    return jsonResponse({ servers: getEmbedServersCatalog() });
  }

  // --- Asian Drama Hub (Country-separated Stremio addon) ---
  if (pathname === '/api/asian-hub/catalogs') {
    const addon = db.installedAddons.find(a => a.id === ASIAN_DRAMA_ADDON_ID);
    const totalCountryCatalogs = ASIAN_COUNTRIES.reduce((acc, c) => acc + c.catalogs.length, 0);
    return jsonResponse({
      addonId: ASIAN_DRAMA_ADDON_ID,
      manifestUrl: addon?.manifestUrl || ASIAN_DRAMA_MANIFEST_URL,
      addonName: addon?.manifest?.name || 'Asian Drama',
      totalCountries: ASIAN_COUNTRIES.length,
      countries: ASIAN_COUNTRIES,
      overviewCatalogs: ASIAN_OVERVIEW_CATALOGS,
      searchCatalogs: ASIAN_SEARCH_CATALOGS,
      stats: {
        countries: ASIAN_COUNTRIES.length,
        countryCatalogs: totalCountryCatalogs,
        overviewCatalogs: ASIAN_OVERVIEW_CATALOGS.length,
      },
    });
  }

  const asianCatMatch = pathname.match(/^\/api\/asian-hub\/catalog\/([^/]+)$/);
  if (asianCatMatch) {
    const catalogId = decodeURIComponent(asianCatMatch[1]);
    const typeParam = search.get('type') === 'movie' ? 'movie' : 'series';
    const genre = search.get('genre') || undefined;
    const query = search.get('search') || search.get('q') || undefined;
    const skip = Number(search.get('skip') || '0');
    const addon = db.installedAddons.find(a => a.id === ASIAN_DRAMA_ADDON_ID);
    const manifestUrl = addon?.manifestUrl || ASIAN_DRAMA_MANIFEST_URL;
    const { baseUrl, querySuffix } = parseAddonBaseAndQuery(manifestUrl);
    const meta = findAsianCatalogMeta(typeParam, catalogId);
    const extraSegment = buildStremioExtraSegment({ genre, skip, search: query });
    try {
      const targetUrl = `${baseUrl}/catalog/${encodeURIComponent(typeParam)}/${encodeURIComponent(catalogId)}${extraSegment}.json${querySuffix}`;
      const res = await fetchWithTimeout(targetUrl, {}, 25000);
      const data = await res.json();
      const metas = Array.isArray(data?.metas) ? data.metas : [];
      const fallbackType = typeParam === 'movie' ? 'movie' : 'tv';
      const items = metas.map((m: any) => normalizeAsianAddonMeta(m, fallbackType)).filter(Boolean);
      return jsonResponse({
        addonId: ASIAN_DRAMA_ADDON_ID,
        country: meta.country,
        catalog: meta.catalog,
        type: typeParam,
        catalogId,
        skip,
        hasMore: items.length >= 18,
        items,
      });
    } catch {
      return jsonResponse({
        addonId: ASIAN_DRAMA_ADDON_ID,
        country: meta.country,
        catalog: meta.catalog,
        type: typeParam,
        catalogId,
        skip,
        hasMore: false,
        items: [],
      });
    }
  }

  const asianMetaMatch = pathname.match(/^\/api\/asian-hub\/meta\/([^/]+)\/([^/]+)$/);
  if (asianMetaMatch) {
    const typeParam = decodeURIComponent(asianMetaMatch[1]) === 'movie' ? 'movie' : 'series';
    const metaId = decodeURIComponent(asianMetaMatch[2]);
    const addon = db.installedAddons.find(a => a.id === ASIAN_DRAMA_ADDON_ID);
    const manifestUrl = addon?.manifestUrl || ASIAN_DRAMA_MANIFEST_URL;
    const { baseUrl, querySuffix } = parseAddonBaseAndQuery(manifestUrl);
    try {
      const res = await fetchWithTimeout(
        `${baseUrl}/meta/${encodeURIComponent(typeParam)}/${encodeURIComponent(metaId)}.json${querySuffix}`,
        {},
        20000
      );
      if (res.ok) {
        const data = await res.json();
        return jsonResponse({ meta: data?.meta || null });
      }
    } catch {}
    return jsonResponse({ meta: null }, 404);
  }

  // --- Owner Auth (unlocked locally by default on device) ---
  if (pathname === '/api/owner-auth/status') {
    return jsonResponse({
      configured: true,
      setupRequired: false,
      authenticated: true,
      mode: 'local-device',
      ownerId: db.ownerVault?.ownerId || 'owner',
    });
  }
  if (pathname === '/api/owner-auth/setup' || pathname === '/api/owner-auth/login') {
    const body = await readJsonBody(init);
    const ownerId = String(body.ownerId || 'owner').trim() || 'owner';
    if (pathname.endsWith('/setup') && body.password) {
      db.ownerVault = { ownerId, password: String(body.password) };
      saveDb(db);
    }
    return jsonResponse({
      ok: true,
      status: 200,
      authenticated: true,
      ownerId,
      token: `local-owner-token-${Date.now()}`,
      accessToken: `local-owner-token-${Date.now()}`,
    });
  }
  if (pathname === '/api/owner-auth/logout') {
    return jsonResponse({ success: true });
  }
  if (pathname === '/api/owner-auth/change-password' || pathname === '/api/owner-auth/reset-password') {
    const body = await readJsonBody(init);
    db.ownerVault = {
      ownerId: String(body.newOwnerId || 'owner').trim() || 'owner',
      password: String(body.newPassword || ''),
    };
    saveDb(db);
    return jsonResponse({
      ok: true,
      status: 200,
      ownerId: db.ownerVault.ownerId,
      token: `local-owner-token-${Date.now()}`,
      accessToken: `local-owner-token-${Date.now()}`,
    });
  }

  // --- Profiles & Auth ---
  if (pathname === '/api/auth/me') {
    return jsonResponse({
      authenticated: true,
      user: {
        id: 'local-user',
        email: db.settings.nuvioEmail || 'local@pineapple.app',
        name: 'Pineapple User',
        avatar: 'pineapple',
        createdAt: new Date().toISOString(),
        lastLogin: new Date().toISOString(),
        authProvider: 'local',
      },
    });
  }
  if (pathname === '/api/auth/profiles') {
    const currentProfile = db.profiles.find(p => p.id === db.currentProfileId) || db.profiles[0];
    return jsonResponse({ profiles: db.profiles, currentProfile });
  }
  if (pathname === '/api/auth/profiles/switch' && method === 'POST') {
    const body = await readJsonBody(init);
    const found = db.profiles.find(p => p.id === body.profileId);
    if (found) {
      db.currentProfileId = found.id;
      saveDb(db);
      return jsonResponse({ success: true, currentProfile: found });
    }
    return jsonResponse({ success: false, error: 'Profile not found' }, 404);
  }
  if (pathname === '/api/auth/profiles/create' && method === 'POST') {
    const body = await readJsonBody(init);
    const profile = {
      id: `profile-${Date.now()}`,
      name: body.name || 'New Profile',
      avatar: body.avatar || 'pineapple',
      isKids: Boolean(body.isKids),
      createdAt: new Date().toISOString(),
      lastActive: new Date().toISOString(),
    };
    db.profiles.push(profile);
    saveDb(db);
    return jsonResponse({ success: true, profile });
  }

  // --- Settings ---
  if (pathname === '/api/settings') {
    if (method === 'POST') {
      const body = await readJsonBody(init);
      const clearKeys: string[] = Array.isArray(body.clearKeys) ? body.clearKeys : [];
      const updated = { ...db.settings, ...body };
      delete updated.clearKeys;
      for (const key of clearKeys) {
        updated[key] = '';
      }
      updated.settingsUpdatedAt = new Date().toISOString();
      db.settings = updated;
      saveDb(db);
      return jsonResponse({ success: true, message: 'Settings saved locally' });
    }
    const s = db.settings;
    return jsonResponse({
      tmdbApiKey: s.tmdbApiKey || '',
      tmdbReadAccessToken: s.tmdbReadAccessToken || '',
      tvdbApiKey: s.tvdbApiKey || '',
      mdblistApiKey: s.mdblistApiKey || '',
      nuvioAccessToken: s.nuvioAccessToken || '',
      tmdbApiKeyConfigured: Boolean(s.tmdbApiKey),
      tmdbReadAccessTokenConfigured: Boolean(s.tmdbReadAccessToken),
      tvdbApiKeyConfigured: Boolean(s.tvdbApiKey),
      mdblistApiKeyConfigured: Boolean(s.mdblistApiKey),
      simklClientSecretConfigured: false,
      supabaseUrlConfigured: false,
      nuvioApiUrl: s.nuvioApiUrl || 'https://api.nuvio.tv',
      nuvioConnected: Boolean(s.nuvioAccessToken),
      nuvioEmail: s.nuvioEmail || '',
      preferredArtworkProvider: s.preferredArtworkProvider || 'tvdb_episodes_tmdb_movies',
      autoSyncNuvio: s.autoSyncNuvio !== false,
      metadataAuthority: 'tmdb',
      animePrimaryProvider: s.animePrimaryProvider || 'tvdb',
      animeIdMappingImdb: s.animeIdMappingImdb !== false,
      animeSeasonOrdering: s.animeSeasonOrdering || 'aired',
      animeAniSyncConnected: s.animeAniSyncConnected !== false,
      animeFillerWarnings: s.animeFillerWarnings !== false,
      animePreferredAudioLanguage: s.animePreferredAudioLanguage || 'auto',
      posterUrlPattern: s.posterUrlPattern || '',
      posterOrientation: s.posterOrientation === 'landscape' ? 'landscape' : 'portrait',
      homeRowOrder: Array.isArray(s.homeRowOrder) ? s.homeRowOrder : [],
      homeRowVisibility: s.homeRowVisibility || {},
      oauthOverrides: s.oauthOverrides || {},
      settingsUpdatedAt: s.settingsUpdatedAt,
    });
  }

  // --- Tracking ---
  if (pathname === '/api/tracking') {
    if (method === 'POST') {
      const body = await readJsonBody(init);
      const now = new Date().toISOString();
      const idx = db.tracking.findIndex(t => t.mediaId === body.mediaId);
      const record = {
        ...db.tracking[idx],
        ...body,
        updatedAt: now,
        createdAt: db.tracking[idx]?.createdAt || now,
      };
      if (idx >= 0) db.tracking[idx] = record;
      else db.tracking.unshift(record);
      saveDb(db);
      return jsonResponse(record);
    }
    const statusFilter = search.get('status');
    const items = statusFilter ? db.tracking.filter(t => t.status === statusFilter) : db.tracking;
    return jsonResponse(items);
  }
  if (pathname === '/api/tracking/quick-action' && method === 'POST') {
    const body = await readJsonBody(init);
    const now = new Date().toISOString();
    const idx = db.tracking.findIndex(t => t.mediaId === body.mediaId);
    if (body.status === 'untracked') {
      db.tracking = db.tracking.filter(t => t.mediaId !== body.mediaId);
      saveDb(db);
      return jsonResponse({ success: true, removed: true });
    }
    const record = {
      ...(idx >= 0 ? db.tracking[idx] : {}),
      ...body,
      updatedAt: now,
      createdAt: idx >= 0 ? db.tracking[idx].createdAt : now,
    };
    if (idx >= 0) db.tracking[idx] = record;
    else db.tracking.unshift(record);
    saveDb(db);
    return jsonResponse({ success: true, record });
  }
  if (pathname.startsWith('/api/tracking/')) {
    const mediaId = decodeURIComponent(pathname.slice('/api/tracking/'.length));
    if (method === 'DELETE') {
      db.tracking = db.tracking.filter(t => t.mediaId !== mediaId);
      saveDb(db);
      return jsonResponse({ success: true });
    }
    return jsonResponse(db.tracking.find(t => t.mediaId === mediaId) || null);
  }

  // --- Continue Watching & Catch Up ---
  if (pathname === '/api/continue-watching') {
    const existingIds = new Set(db.continueWatching.map(i => i.mediaId));
    const trackingCatchUps = db.tracking
      .filter(t => t.mediaType === 'tv' && t.status === 'watching' && !existingIds.has(t.mediaId))
      .map(t => ({
        mediaId: t.mediaId,
        title: t.title || 'Untitled',
        mediaType: 'tv',
        posterUrl: t.posterUrl || '',
        backdropUrl: t.backdropUrl || '',
        stillUrl: t.stillUrl || '',
        currentSeason: Number(t.lastWatchedSeason || 1),
        currentEpisode: Number(t.lastWatchedEpisode || 1),
        progressPercent: t.progressPercent && t.progressPercent < 90 ? t.progressPercent : 0,
        isCatchUp: true,
        unwatchedEpisodesCount: 1,
        nextEpisode: {
          seasonNumber: Number(t.lastWatchedSeason || 1),
          episodeNumber: Number(t.lastWatchedEpisode || 1) + 1,
          title: `Episode ${Number(t.lastWatchedEpisode || 1) + 1}`
        },
        lastWatchedAt: t.updatedAt || t.createdAt || new Date().toISOString()
      }));
    return jsonResponse([...db.continueWatching, ...trackingCatchUps]);
  }
  if (pathname === '/api/continue-watching/progress' && method === 'POST') {
    const body = await readJsonBody(init);
    const now = new Date().toISOString();
    const entry = { ...body, lastWatchedAt: now, updatedAt: now };
    db.continueWatching = [entry, ...db.continueWatching.filter(i => i.mediaId !== body.mediaId)].slice(0, 60);
    saveDb(db);
    return jsonResponse({ success: true, item: entry, continueWatching: db.continueWatching });
  }
  if (pathname === '/api/scrobble' && method === 'POST') {
    return jsonResponse({ success: true, localServer: true });
  }
  if (pathname === '/api/continue-watching/advance' && method === 'POST') {
    const body = await readJsonBody(init);
    const mediaId = String(body?.mediaId || '');
    const mode = body?.mode || 'episode';
    const existing = db.continueWatching.find(i => i.mediaId === mediaId);
    const curSeason = Number(body?.season ?? existing?.currentSeason ?? 1) || 1;
    const curEpisode = Number(body?.episode ?? existing?.currentEpisode ?? 1) || 1;
    if (mode === 'catch_up_latest') {
      db.continueWatching = db.continueWatching.filter(i => i.mediaId !== mediaId);
      saveDb(db);
      return jsonResponse({ success: true, caughtUp: true, nextEpisode: null, continueWatching: db.continueWatching });
    }
    const nextEp = {
      seasonNumber: curSeason,
      episodeNumber: curEpisode + 1,
      title: `Episode ${curEpisode + 1}`
    };
    const now = new Date().toISOString();
    const updated = {
      ...(existing || {}),
      mediaId,
      mediaType: 'tv',
      title: body?.title || existing?.title || 'Untitled',
      posterUrl: body?.posterUrl || existing?.posterUrl || '',
      backdropUrl: body?.backdropUrl || existing?.backdropUrl || '',
      currentSeason: nextEp.seasonNumber,
      currentEpisode: nextEp.episodeNumber,
      currentEpisodeTitle: nextEp.title,
      progressPercent: 0,
      playbackSeconds: 0,
      isCatchUp: true,
      nextEpisode: nextEp,
      lastWatchedAt: now,
      updatedAt: now
    };
    db.continueWatching = [updated, ...db.continueWatching.filter(i => i.mediaId !== mediaId)].slice(0, 60);
    saveDb(db);
    return jsonResponse({ success: true, caughtUp: false, nextEpisode: nextEp, continueWatching: db.continueWatching });
  }
  if (pathname.startsWith('/api/continue-watching/item/')) {
    const mediaId = decodeURIComponent(pathname.slice('/api/continue-watching/item/'.length));
    const item = db.continueWatching.find(i => i.mediaId === mediaId) || null;
    return jsonResponse({ item });
  }
  if (pathname.startsWith('/api/continue-watching/') && method === 'DELETE') {
    const mediaId = decodeURIComponent(pathname.slice('/api/continue-watching/'.length));
    db.continueWatching = db.continueWatching.filter(i => i.mediaId !== mediaId);
    saveDb(db);
    return jsonResponse({ success: true, continueWatching: db.continueWatching });
  }

  // --- Watch History ---
  if (pathname === '/api/history') {
    return jsonResponse(db.watchHistory);
  }
  if (pathname === '/api/history/log' && method === 'POST') {
    const body = await readJsonBody(init);
    const entry = {
      id: `hist-${Date.now()}`,
      ...body,
      watchedAt: body.watchedAt || new Date().toISOString(),
    };
    db.watchHistory.unshift(entry);
    saveDb(db);
    return jsonResponse(entry);
  }
  if (pathname.startsWith('/api/history/') && method === 'DELETE') {
    const id = decodeURIComponent(pathname.slice('/api/history/'.length));
    db.watchHistory = db.watchHistory.filter(h => h.id !== id);
    saveDb(db);
    return jsonResponse({ success: true });
  }

  // --- Lists ---
  if (pathname === '/api/lists') {
    return jsonResponse(db.lists);
  }
  if (pathname === '/api/lists/create' && method === 'POST') {
    const body = await readJsonBody(init);
    const newList = {
      id: `list-${Date.now()}`,
      name: body.name || 'My List',
      description: body.description || '',
      items: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.lists.push(newList);
    saveDb(db);
    return jsonResponse(newList);
  }
  const toggleListMatch = pathname.match(/^\/api\/lists\/([^/]+)\/toggle-item$/);
  if (toggleListMatch && method === 'POST') {
    const listId = decodeURIComponent(toggleListMatch[1]);
    const body = await readJsonBody(init);
    const list = db.lists.find(l => l.id === listId);
    if (!list) return jsonResponse({ error: 'List not found' }, 404);
    const targetId = body.item?.id || body.mediaId;
    const exists = list.items.some((i: any) => i.id === targetId || i.mediaId === targetId);
    if (exists) {
      list.items = list.items.filter((i: any) => i.id !== targetId && i.mediaId !== targetId);
    } else if (body.item) {
      list.items.push(body.item);
    }
    list.updatedAt = new Date().toISOString();
    saveDb(db);
    return jsonResponse({ success: true, list, added: !exists });
  }

  // --- Page Layouts ---
  if (pathname.startsWith('/api/layouts/')) {
    const scopeKey = decodeURIComponent(pathname.slice('/api/layouts/'.length));
    if (method === 'PUT' || method === 'POST') {
      const body = await readJsonBody(init);
      db.pageLayouts[scopeKey] = body.layout || body;
      saveDb(db);
      return jsonResponse({ success: true, layout: db.pageLayouts[scopeKey] });
    }
    if (method === 'DELETE') {
      delete db.pageLayouts[scopeKey];
      saveDb(db);
      return jsonResponse({ success: true });
    }
    return jsonResponse({ layout: db.pageLayouts[scopeKey] || null });
  }

  // --- Manual Rows ---
  if (pathname === '/api/manual-rows') {
    if (method === 'POST') {
      const body = await readJsonBody(init);
      const row = {
        id: `manual-${Date.now()}`,
        enabled: true,
        ...body,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.manualRows.push(row);
      saveDb(db);
      return jsonResponse({ success: true, row, items: pool.slice(0, 12), previewCount: Math.min(12, pool.length) });
    }
    return jsonResponse({ rows: db.manualRows });
  }
  if (pathname.startsWith('/api/manual-rows/') && method === 'DELETE') {
    const id = decodeURIComponent(pathname.slice('/api/manual-rows/'.length));
    db.manualRows = db.manualRows.filter(r => r.id !== id);
    saveDb(db);
    return jsonResponse({ success: true });
  }

  // --- Backup ---
  if (pathname === '/api/backup/export') {
    return jsonResponse(db);
  }
  if (pathname === '/api/backup/import' && method === 'POST') {
    const body = await readJsonBody(init);
    if (body?.data && typeof body.data === 'object') {
      saveDb({ ...db, ...body.data });
    }
    return jsonResponse({ success: true });
  }

  // --- Addons ---
  if (pathname === '/api/addons') {
    return jsonResponse(db.installedAddons);
  }
  if (pathname === '/api/addons/install' && method === 'POST') {
    const body = await readJsonBody(init);
    const rawManifestUrl = String(body.manifestUrl || '').trim();
    const isHdhub = isHdhubAddonInput(rawManifestUrl) || isHdhubAddonInput(body?.manifest?.id);
    const checkedUrl = isHdhub ? normalizeDynamicAddonUrl(rawManifestUrl) : { ok: true as const, url: rawManifestUrl.replace(/^stremio:\/\//i, 'https://') };
    if (!checkedUrl.ok) {
      return jsonResponse({ success: false, error: checkedUrl.error }, 400);
    }
    const manifestUrl = checkedUrl.url;
    const urlMode: 'dynamic' | 'permanent' = body.urlMode === 'permanent' ? 'permanent' : 'dynamic';
    try {
      const manifest = body.manifest || (await (await fetchWithTimeout(manifestUrl, {}, 8000)).json());
      const isDynamic = isHdhub || isDynamicUrlAddon({ id: manifest.id, manifestUrl, manifest });
      const nowIso = new Date().toISOString();
      const addon = {
        id: isHdhub ? HDHUB_ADDON_ID : manifest.id || `addon-${Date.now()}`,
        manifestUrl,
        enabled: true,
        installedAt: nowIso,
        ...(isDynamic
          ? {
              isDynamicUrl: true,
              urlMode,
              dynamicUrlTtlDays: HDHUB_DYNAMIC_URL_TTL_DAYS,
              urlUpdatedAt: nowIso,
              ...(urlMode === 'permanent' ? {} : { expiresAt: computeDynamicUrlExpiry(nowIso, HDHUB_DYNAMIC_URL_TTL_DAYS) }),
              portalUrl: getDynamicAddonPortalUrl(manifestUrl),
              requiresCaptcha: urlMode !== 'permanent',
              needsConfiguration: false,
              lastStatus: 'ok',
            }
          : {}),
        manifest: isHdhub ? { ...manifest, id: HDHUB_ADDON_ID, name: 'HdHub' } : manifest,
      };
      db.installedAddons = [addon, ...db.installedAddons.filter(a => a.id !== addon.id)];
      saveDb(db);
      cachedXperienceHomeState = null;
      return jsonResponse({ success: true, addon });
    } catch (err: any) {
      return jsonResponse({ success: false, error: err?.message || 'Failed to load addon manifest' }, 400);
    }
  }
  const addonRenewMatch = pathname.match(/^\/api\/addons\/([^/]+)\/renew-url$/);
  if (addonRenewMatch && method === 'POST') {
    const id = decodeURIComponent(addonRenewMatch[1]);
    const body = await readJsonBody(init);
    const checked = normalizeDynamicAddonUrl(String(body.manifestUrl || ''));
    if (!checked.ok) {
      return jsonResponse({ success: false, error: checked.error }, 400);
    }
    const urlMode: 'dynamic' | 'permanent' = body.urlMode === 'permanent' ? 'permanent' : 'dynamic';
    const existing = db.installedAddons.find(a => a.id.toLowerCase() === id.toLowerCase());
    const nowIso = new Date().toISOString();
    let liveManifest: any = null;
    try {
      const mRes = await fetchWithTimeout(checked.url, {}, 6000);
      if (isAddonStreamUrlExpiredError(mRes.status)) {
        return jsonResponse(
          { success: false, error: 'That URL appears expired or blocked. Generate a fresh link and try again.' },
          400
        );
      }
      if (mRes.ok) {
        liveManifest = await mRes.json();
      }
    } catch {
      // Allow saving when host is temporarily unreachable
    }
    const addon = {
      ...(existing || {}),
      id: existing?.id || id,
      manifestUrl: checked.url,
      enabled: true,
      installedAt: existing?.installedAt || nowIso,
      isDynamicUrl: true,
      urlMode,
      dynamicUrlTtlDays: existing?.dynamicUrlTtlDays || HDHUB_DYNAMIC_URL_TTL_DAYS,
      urlUpdatedAt: nowIso,
      ...(urlMode === 'permanent' ? { expiresAt: undefined } : { expiresAt: computeDynamicUrlExpiry(nowIso, HDHUB_DYNAMIC_URL_TTL_DAYS) }),
      portalUrl: getDynamicAddonPortalUrl(checked.url),
      requiresCaptcha: urlMode !== 'permanent',
      needsConfiguration: false,
      lastStatus: 'ok',
      lastStatusMessage: undefined,
      manifest: {
        ...(existing?.manifest || { id, name: id === HDHUB_ADDON_ID ? 'HdHub' : 'Dynamic Addon', version: '1.0.0', resources: ['stream'], types: ['movie', 'series'] }),
        ...(liveManifest || {}),
        id: existing?.id || id,
        name: id === HDHUB_ADDON_ID ? 'HdHub' : liveManifest?.name || existing?.manifest?.name || 'Dynamic Addon',
      },
    };
    db.installedAddons = [addon, ...db.installedAddons.filter(a => a.id !== addon.id)];
    saveDb(db);
    cachedXperienceHomeState = null;
    return jsonResponse({ success: true, addon });
  }
  if (pathname === '/api/addons/reset' && method === 'POST') {
    db.installedAddons = seed?.db?.installedAddons?.length ? seed.db.installedAddons : DEFAULT_ADDONS;
    saveDb(db);
    cachedXperienceHomeState = null;
    return jsonResponse({ success: true, addons: db.installedAddons });
  }
  const addonToggleMatch = pathname.match(/^\/api\/addons\/([^/]+)\/toggle$/);
  if (addonToggleMatch && method === 'POST') {
    const id = decodeURIComponent(addonToggleMatch[1]);
    const body = await readJsonBody(init);
    db.installedAddons = db.installedAddons.map(a =>
      a.id === id ? { ...a, enabled: body.enabled !== undefined ? Boolean(body.enabled) : !a.enabled } : a
    );
    saveDb(db);
    cachedXperienceHomeState = null;
    return jsonResponse({ success: true });
  }
  const addonDeleteMatch = pathname.match(/^\/api\/addons\/([^/]+)$/);
  if (addonDeleteMatch && method === 'DELETE') {
    const id = decodeURIComponent(addonDeleteMatch[1]);
    db.installedAddons = db.installedAddons.filter(a => a.id !== id);
    saveDb(db);
    cachedXperienceHomeState = null;
    return jsonResponse({ success: true });
  }
  const addonStreamsMatch = pathname.match(/^\/api\/addons\/streams\/([^/]+)\/([^/]+)$/);
  if (addonStreamsMatch) {
    const type = decodeURIComponent(addonStreamsMatch[1]);
    const id = decodeURIComponent(addonStreamsMatch[2]);
    const streams = await fetchAddonStreams(type, id, search.get('season'), search.get('episode'), {
      title: search.get('title'),
      tmdbId: search.get('tmdbId'),
      imdbId: search.get('imdbId'),
      audio: search.get('audio'),
    });
    return jsonResponse(streams);
  }
  const addonCatalogMatch = pathname.match(/^\/api\/addons\/catalog\/([^/]+)\/([^/]+)\/([^/]+)$/);
  if (addonCatalogMatch) {
    const addonId = decodeURIComponent(addonCatalogMatch[1]);
    const type = decodeURIComponent(addonCatalogMatch[2]);
    const catalogId = decodeURIComponent(addonCatalogMatch[3]);
    const skip = Number(search.get('skip') || '0');
    const genre = search.get('genre') || undefined;
    const query = search.get('search') || search.get('q') || undefined;
    let extras: Record<string, string> | undefined;
    const rawExtras = search.get('extras');
    if (rawExtras) {
      try {
        const parsed = JSON.parse(rawExtras);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          extras = {};
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === 'string' && v.trim()) extras[k] = v.trim();
          }
        }
      } catch {}
    }
    const requiredKeys = (search.get('required') || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const addon = db.installedAddons.find(a => a.id === addonId);
    const manifestUrl =
      addon?.manifestUrl ||
      (addonId === ASIAN_DRAMA_ADDON_ID ? ASIAN_DRAMA_MANIFEST_URL : '');
    if (!manifestUrl) return jsonResponse({ items: [] });
    try {
      const { baseUrl, querySuffix } = parseAddonBaseAndQuery(manifestUrl);
      const extra = buildStremioExtraSegment({
        genre: genre || extras?.genre,
        skip,
        search: query,
        extras,
        requiredKeys
      });
      const res = await fetchWithTimeout(
        `${baseUrl}/catalog/${encodeURIComponent(type)}/${encodeURIComponent(catalogId)}${extra}.json${querySuffix}`,
        {},
        25000
      );
      const json = await res.json();
      const metas = Array.isArray(json?.metas) ? json.metas : [];
      const isAsianAddon = addonId === ASIAN_DRAMA_ADDON_ID;
      const fallbackMediaType = type === 'series' || type === 'anime' ? 'tv' : 'movie';
      return jsonResponse({
        items: metas
          .map((m: any) =>
            isAsianAddon
              ? normalizeAsianAddonMeta(m, fallbackMediaType)
              : normalizeXperienceMetaItem(m, type === 'series' || type === 'anime' ? 'series' : 'movie')
          )
          .filter(Boolean),
      });
    } catch {
      return jsonResponse({ items: [] });
    }
  }
  if (pathname === '/api/addons/subtitles') {
    const type = search.get('type') === 'tv' ? 'tv' : 'movie';
    const rawId = search.get('id') || '';
    let imdbId = search.get('imdbId') || (/^tt\d+/i.test(rawId) ? rawId.split(':')[0] : '');
    const tmdbIdNum = Number(search.get('tmdbId')) || extractNumericTmdbId(rawId);
    if (!imdbId && tmdbIdNum && hasTmdbCredentials(db)) {
      try {
        const ext = await tmdbRequest(`/${type}/${tmdbIdNum}/external_ids`);
        if (ext?.imdb_id) imdbId = ext.imdb_id;
      } catch {}
    }
    if (imdbId) {
      try {
        const sType = type === 'tv' ? 'series' : 'movie';
        const sId =
          type === 'tv'
            ? `${imdbId}:${Math.max(1, Number(search.get('season')) || 1)}:${Math.max(1, Number(search.get('episode')) || 1)}`
            : imdbId;
        const res = await fetchWithTimeout(`https://opensubtitles-v3.strem.io/subtitles/${sType}/${encodeURIComponent(sId)}.json`, {}, 6000);
        if (res.ok) {
          const data = await res.json();
          const subs = Array.isArray(data?.subtitles) ? data.subtitles : [];
          return jsonResponse({
            subtitles: subs.slice(0, 30).map((s: any, idx: number) => ({
              id: s.id || `os-${idx}`,
              lang: String(s.lang || 'eng').slice(0, 2).toLowerCase(),
              langName: String(s.lang || 'English'),
              label: `${String(s.lang || 'English')} (OpenSubtitles)`,
              url: s.url,
              source: 'OpenSubtitles v3',
              format: String(s.url || '').toLowerCase().includes('.vtt') ? 'vtt' : 'srt',
            })),
          });
        }
      } catch {}
    }
    return jsonResponse({ subtitles: [] });
  }
  if (pathname === '/api/addons/resolve-ids') {
    const rawId = search.get('id') || '';
    const mediaType = search.get('mediaType') === 'tv' ? 'tv' : 'movie';
    const numId = Number(search.get('tmdbId')) || extractNumericTmdbId(rawId) || 0;
    return jsonResponse({
      tmdbId: numId,
      imdbId: search.get('imdbId') || (/^tt\d+$/i.test(rawId) ? rawId : undefined),
      mediaType,
      title: search.get('title') || '',
    });
  }

  // --- Full Xperience Registry & Catalogs Engine ---
  if (pathname.startsWith('/api/xperience/')) {
    const forceRefresh = search.get('refresh') === '1' || search.get('refresh') === 'true';

    if (pathname === '/api/xperience/home-config') {
      const state = await buildXperienceHomeState(seed, db, forceRefresh);
      return jsonResponse({
        configHash: state.configHash,
        syncedAt: state.syncedAt,
        source: state.source,
        liveSyncError: state.liveSyncError,
        totalRootGroups: state.totalRootGroups,
        homeGroupCount: state.homeGroupCount,
        homeCatalogCount: state.homeCatalogCount,
        homeOrder: state.homeOrder,
        homeGroups: state.homeGroups,
        allGroups: state.allGroups,
        homeCatalogs: state.homeCatalogs,
        stats: state.stats,
      });
    }

    if (pathname === '/api/xperience/home-catalogs') {
      const state = await buildXperienceHomeState(seed, db, forceRefresh);
      return jsonResponse({
        totalCatalogs: state.allCatalogs.length,
        homeCatalogCount: state.homeCatalogs.length,
        catalogs: state.homeCatalogs,
      });
    }

    if (pathname === '/api/xperience/directory') {
      const state = await buildXperienceHomeState(seed, db, forceRefresh);
      const groupCounts = new Map<string, { id: string; label: string; count: number }>();
      for (const c of state.allCatalogs) {
        const prev = groupCounts.get(c.group) || { id: c.group, label: c.groupLabel, count: 0 };
        prev.count++;
        groupCounts.set(c.group, prev);
      }
      const collections = state.allCatalogs.filter((c: any) => c.group === 'collections');
      return jsonResponse({
        totalCatalogs: state.allCatalogs.length,
        homeCatalogCount: state.homeCatalogs.length,
        browseCatalogCount: state.allCatalogs.length - collections.length,
        collectionCatalogCount: collections.length,
        groups: Array.from(groupCounts.values()),
        catalogs: state.allCatalogs,
        collections,
      });
    }

    if (pathname === '/api/xperience/groups') {
      const state = await buildXperienceHomeState(seed, db, forceRefresh);
      return jsonResponse({
        groups: state.allGroups,
        stats: state.stats,
      });
    }

    const folderMatch = pathname.match(/^\/api\/xperience\/groups\/([^/]+)\/folders\/([^/]+)$/);
    if (folderMatch) {
      const groupId = decodeURIComponent(folderMatch[1]);
      const folderId = decodeURIComponent(folderMatch[2]);
      const state = await buildXperienceHomeState(seed, db, forceRefresh);
      const group = state.allGroups.find((g: any) => g.id === groupId || g.slug === groupId);
      if (!group) return jsonResponse({ error: 'Group not found' }, 404);
      const folder = group.folders.find((f: any) => f.id === folderId || f.slug === folderId);
      if (!folder) return jsonResponse({ error: 'Folder not found' }, 404);
      return jsonResponse({ group, folder, coverStates: [] });
    }

    const groupMatch = pathname.match(/^\/api\/xperience\/groups\/([^/]+)$/);
    if (groupMatch) {
      const groupId = decodeURIComponent(groupMatch[1]);
      const state = await buildXperienceHomeState(seed, db, forceRefresh);
      const group = state.allGroups.find((g: any) => g.id === groupId || g.slug === groupId);
      if (!group) return jsonResponse({ error: 'Group not found' }, 404);
      return jsonResponse({ group });
    }

    const catMatch = pathname.match(/^\/api\/xperience\/catalog\/([^/]+)\/(.+)$/);
    if (catMatch) {
      const type = decodeURIComponent(catMatch[1]) === 'series' ? 'series' : 'movie';
      const catalogId = decodeURIComponent(catMatch[2]);
      const skip = Number(search.get('skip') || '0') || 0;
      const genre = search.get('genre') || undefined;
      const result = await fetchXperienceCatalogItemsLocal(seed, db, type, catalogId, {
        skip,
        genre,
        forceRefresh,
      });
      return jsonResponse(result);
    }

    if (pathname === '/api/xperience/collections/search') {
      const q = (search.get('q') || '').trim().toLowerCase();
      const state = await buildXperienceHomeState(seed, db, false);
      const items: any[] = [];
      for (const g of state.allGroups) {
        for (const f of g.folders) {
          if (!q || f.title.toLowerCase().includes(q) || g.title.toLowerCase().includes(q)) {
            items.push({
              id: `${g.slug}:${f.slug}`,
              type: f.seriesCount > f.movieCount ? 'series' : 'movie',
              name: f.title,
              posterUrl: f.coverImageUrl || f.heroBackdropUrl || '',
              description: f.description || `${g.title} collection`,
              itemCountLabel: `${f.sources.length} catalogs`,
            });
          }
        }
      }
      return jsonResponse({ items: items.slice(0, 30) });
    }

    const colMetaMatch = pathname.match(/^\/api\/xperience\/collections\/meta\/(.+)$/);
    if (colMetaMatch) {
      const colId = decodeURIComponent(colMetaMatch[1]);
      const fr = (seed?.franchises || []).find(f => f.id === colId || f.name.toLowerCase() === colId.toLowerCase());
      if (fr) {
        return jsonResponse({
          id: fr.id,
          name: fr.name,
          description: fr.description,
          posterUrl: fr.posterUrl,
          backdropUrl: fr.backdropUrl,
          items: fr.parts || [],
        });
      }
      return jsonResponse({
        id: colId,
        name: colId,
        description: '',
        posterUrl: '',
        backdropUrl: '',
        items: pool.slice(0, 12),
      });
    }

    if (pathname === '/api/xperience/covers/revalidate' && method === 'POST') {
      const body = await readJsonBody(init);
      const urls: string[] = Array.isArray(body?.urls) ? body.urls : [];
      return jsonResponse({
        results: urls.map(url => ({ url, ok: true, changed: false, revision: 1, status: 200 })),
      });
    }

    if (pathname === '/api/xperience/covers/clear-cache') {
      return jsonResponse({ success: true });
    }

    return jsonResponse({ items: [], groups: [] });
  }

  // --- Events & Trending Spotlight (All 23 parsed events + verified essentials) ---
  if (pathname === '/api/trending-spotlight/events') {
    return jsonResponse(buildDynamicEventsList(seed));
  }
  if (pathname === '/api/trending-spotlight') {
    return jsonResponse(await buildTrendingSpotlightPayload(seed, db, search.get('eventId')));
  }

  // --- BUZZ / News Hub (Full parsed news_hub_cache.json) ---
  if (pathname === '/api/buzz' || pathname === '/api/news-hub') {
    if (seed?.newsHub) {
      return jsonResponse({
        ...seed.newsHub,
        cacheHit: true,
      });
    }
    return jsonResponse({
      items: [],
      activeEvents: [],
      sources: [],
      lastSyncedAt: new Date().toISOString(),
      nextRefreshAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      refreshIntervalMs: 30 * 60 * 1000,
      cacheHit: true,
    });
  }
  const buzzArticleMatch = pathname.match(/^\/api\/(?:buzz|news-hub)\/article\/(.+)$/);
  if (buzzArticleMatch) {
    const articleId = decodeURIComponent(buzzArticleMatch[1]);
    const found = (seed?.newsHub?.items || []).find((it: any) => it.id === articleId);
    if (found) {
      const blocks =
        Array.isArray(found.rssBlocks) && found.rssBlocks.length > 0
          ? found.rssBlocks
          : [{ type: 'paragraph', text: found.summary || found.title }];
      return jsonResponse({
        id: found.id,
        title: found.title,
        subtitle: found.eventTitle || found.category,
        publisher: found.publisher || found.source || 'BUZZ',
        author: found.author,
        publishedAt: found.publishedAt,
        dateLabel: found.dateLabel,
        readTime: found.readTime || '3 min read',
        category: found.category || 'Entertainment',
        imageUrl: found.imageUrl,
        canonicalUrl: found.articleUrl || '',
        videoEmbedUrl: found.videoEmbedUrl,
        blocks,
        extractionMode: found.rssBlocks?.length ? 'rss' : 'summary',
        fetchedAt: new Date().toISOString(),
      });
    }
    return jsonResponse({ error: 'Article not found' }, 404);
  }
  if (pathname === '/api/buzz/theories') {
    const eventId = search.get('eventId') || '';
    const title = (search.get('title') || '').toLowerCase();
    const allItems = Array.isArray(seed?.newsHub?.items) ? seed!.newsHub.items : [];
    const matched = allItems.filter(
      (it: any) =>
        (eventId && it.eventId === eventId) ||
        (title && (String(it.title || '').toLowerCase().includes(title) || String(it.eventTitle || '').toLowerCase().includes(title)))
    );
    return jsonResponse({ items: matched.slice(0, 12) });
  }

  // --- Collections & Sidebar Collections (All 52 parsed collections) ---
  if (pathname === '/api/collections') {
    return jsonResponse(seed?.collections || []);
  }
  if (pathname === '/api/collections/sidebar') {
    const all = seed?.collections || [];
    const sidebar = all.filter((c: any) => Boolean(c.sidebarGroup));
    return jsonResponse(sidebar.length > 0 ? sidebar : all);
  }

  // --- Franchises (All canonical franchises from franchises-data.ts) ---
  if (pathname === '/api/franchises') {
    return jsonResponse({ franchises: seed?.franchises || [] });
  }
  const singleFranchiseMatch = pathname.match(/^\/api\/franchise\/([^/]+)$/);
  if (singleFranchiseMatch) {
    const fid = decodeURIComponent(singleFranchiseMatch[1]);
    const list = seed?.franchises || [];
    const found =
      list.find((f: any) => f.id === fid) ||
      list.find((f: any) => slugify(f.name) === slugify(fid)) ||
      list[0];
    if (found) return jsonResponse(found);
    return jsonResponse({ error: 'Franchise not found' }, 404);
  }

  // --- Brands (All studios, networks, OTT, anime studios, K-Drama studios from brands-registry.ts) ---
  if (pathname === '/api/brands') {
    const all = seed?.brands || [];
    return jsonResponse({
      studios: all.filter((b: any) => b.category === 'studio'),
      networks: all.filter((b: any) => b.category === 'network'),
      ott: all.filter((b: any) => b.category === 'ott'),
      animeStudios: all.filter((b: any) => b.category === 'anime-studio'),
      kdramaStudios: all.filter((b: any) => b.category === 'kdrama-studio'),
    });
  }
  if (pathname === '/api/brands/highlights') {
    const all = seed?.brands || [];
    const pickItems = (cat: string) =>
      all
        .filter((b: any) => b.category === cat)
        .flatMap((b: any) => b.fallbackItems || [])
        .slice(0, 16);
    return jsonResponse({
      popularStudioMovies: pickItems('studio'),
      popularNetworkShows: pickItems('network'),
      popularOttTitles: pickItems('ott'),
    });
  }
  if (pathname === '/api/ott/platforms') {
    const ottBrands = (seed?.brands || []).filter((b: any) => b.category === 'ott');
    return jsonResponse({
      platforms: ottBrands.map((b: any) => ({
        id: b.id,
        brandId: b.id,
        name: b.name,
        color: b.accentColor || '#f5b800',
        badgeColor: b.badgeColor || '',
        icon: b.shortName || b.name,
        description: b.description || b.tagline || '',
        types: ['movie', 'series'],
      })),
    });
  }
  if (pathname === '/api/ott/catalog') {
    const platform = search.get('platform') || 'netflix';
    const type = search.get('type') === 'series' ? 'tv' : 'movie';
    const brand = (seed?.brands || []).find((b: any) => b.id === platform);
    const items = (brand?.fallbackItems || []).filter((i: any) => i.mediaType === type);
    return jsonResponse({
      platform,
      type: search.get('type') || 'movie',
      skip: Number(search.get('skip') || '0'),
      items: items.length > 0 ? items : pool.filter(i => i.mediaType === type).slice(0, 16),
    });
  }
  const brandMatch = pathname.match(/^\/api\/brand\/([^/]+)(?:\/(meta|row\/[^/]+\/[^/]+|specialty\/[^/]+))?$/);
  if (brandMatch) {
    const brandId = decodeURIComponent(brandMatch[1]);
    const subPath = brandMatch[2] || '';
    const brand = (seed?.brands || []).find((b: any) => b.id === brandId) || (seed?.brands || [])[0];
    if (!brand) return jsonResponse({ error: 'Brand not found' }, 404);

    if (subPath === 'meta') {
      return jsonResponse({
        brand,
        supportedRows: [
          { id: 'movie-popular', title: `Popular ${brand.shortName || brand.name} Movies`, mediaType: 'movie', rowType: 'popular' },
          { id: 'tv-popular', title: `Popular ${brand.shortName || brand.name} Series`, mediaType: 'tv', rowType: 'popular' },
          { id: 'movie-top', title: `Top Rated Movies`, mediaType: 'movie', rowType: 'top' },
        ],
        specialtyRows: [],
      });
    }

    const page = Number(search.get('page') || '1') || 1;
    const isTv = subPath.includes('/tv/') || brand.defaultMediaType === 'tv';
    let items: any[] = [];
    if (hasTmdbCredentials(db)) {
      try {
        const params: Record<string, string | number> = {
          sort_by: subPath.includes('/top') ? 'vote_average.desc' : 'popularity.desc',
          page,
        };
        if (brand.tmdbCompanyId) params.with_companies = String(brand.tmdbCompanyId);
        else if (brand.tmdbNetworkId && isTv) params.with_networks = String(brand.tmdbNetworkId);
        else if (brand.tmdbWatchProviderId) {
          params.with_watch_providers = String(brand.tmdbWatchProviderId);
          params.watch_region = brand.watchRegion || 'US';
        }
        const data = await tmdbRequest(`/discover/${isTv ? 'tv' : 'movie'}`, params);
        items = normalizeTmdbList(data, isTv ? 'tv' : 'movie');
      } catch {
        // use fallbackItems
      }
    }
    if (items.length === 0) {
      items = Array.isArray(brand.fallbackItems) && brand.fallbackItems.length > 0
        ? brand.fallbackItems
        : pool.filter(i => i.mediaType === (isTv ? 'tv' : 'movie')).slice(0, 12);
    }

    if (subPath.startsWith('row/') || subPath.startsWith('specialty/')) {
      return jsonResponse({
        brandId: brand.id,
        title: `Popular on ${brand.name}`,
        items,
        page,
        hasMore: false,
      });
    }

    return jsonResponse({
      brand,
      rows: [{ id: `${brand.id}-top`, title: `Featured from ${brand.name}`, items }],
    });
  }

  // --- Curated Custom Collections & Hubs ---
  if (pathname === '/api/custom-collections' || pathname === '/api/curated-hubs') {
    const state = await buildXperienceHomeState(seed, db, false);
    const hubs = state.allGroups.map((g: any) => ({
      id: g.slug,
      slug: g.slug,
      route: `/hub/${encodeURIComponent(g.slug)}`,
      section: 'directories',
      badge: `${g.folderCount} Folders`,
      name: g.title,
      subtitle: g.description || `${g.sourceCount} curated catalogs`,
      description: g.description || '',
      folderCount: g.folderCount,
      sourceCount: g.sourceCount,
      tmdbCount: g.movieSourceCount,
      mdblistCount: g.seriesSourceCount,
      coverImageUrl: g.backdropImageUrl || g.folders[0]?.coverImageUrl || '',
      heroBackdropUrl: g.backdropImageUrl || g.folders[0]?.heroBackdropUrl || '',
      folders: g.folders.slice(0, 12).map((f: any) => ({
        id: f.slug,
        title: f.title,
        sourceCount: f.sources.length,
        tileShape: f.tileShape,
        hideTitle: f.hideTitle,
        coverImageUrl: f.coverImageUrl,
        titleLogoUrl: f.titleLogoUrl,
        heroBackdropUrl: f.heroBackdropUrl,
        route: `/hub/${encodeURIComponent(g.slug)}/${encodeURIComponent(f.slug)}`,
      })),
      previewFolders: g.folders.slice(0, 8).map((f: any) => ({
        id: f.slug,
        title: f.title,
        sourceCount: f.sources.length,
        tileShape: f.tileShape,
        hideTitle: f.hideTitle,
        coverImageUrl: f.coverImageUrl,
        titleLogoUrl: f.titleLogoUrl,
        heroBackdropUrl: f.heroBackdropUrl,
        route: `/hub/${encodeURIComponent(g.slug)}/${encodeURIComponent(f.slug)}`,
      })),
    }));
    if (pathname === '/api/curated-hubs') return jsonResponse({ hubs });
    return jsonResponse({ collections: hubs, companions: [] });
  }
  if (pathname === '/api/custom-collections/home-rows') {
    return jsonResponse({ rows: [] });
  }

  // --- Editorial & Quotes (from merged editorialCodes + permanentQuotes) ---
  if (pathname === '/api/media/editorial') {
    const mediaId = search.get('mediaId') || '';
    const title = search.get('title') || '';
    const mediaType = search.get('mediaType') === 'tv' ? 'tv' : 'movie';
    const overview = search.get('overview') || '';
    const quoteEntry =
      db.permanentQuotes[mediaId] ||
      Object.values(db.permanentQuotes).find(
        (q: any) => q && title && String(q.title || '').toLowerCase() === title.toLowerCase()
      );
    const editorialEntry = db.editorialCodes[mediaId];
    return jsonResponse({
      key: mediaId || slugify(title),
      mediaType,
      title,
      status: quoteEntry || editorialEntry || overview ? 'ready' : 'unavailable',
      tagline: quoteEntry?.quote || quoteEntry?.tagline || editorialEntry?.tagline || '',
      observation: editorialEntry?.observation || undefined,
      synopsis: quoteEntry?.synopsis || editorialEntry?.synopsis || overview || '',
      seasons: Array.isArray(editorialEntry?.seasons) ? editorialEntry.seasons : [],
      characters: Array.isArray(editorialEntry?.characters) ? editorialEntry.characters : [],
      generatedAt: new Date().toISOString(),
    });
  }

  // --- Recommendations (Exact HomeView shape: { recommendations, sections, tasteProfile }) ---
  if (pathname === '/api/recommendations') {
    const mediaTypeFilter = search.get('mediaType') || 'all';
    let items: any[] = [];
    if (hasTmdbCredentials(db)) {
      try {
        const data = await tmdbRequest(
          `/trending/${mediaTypeFilter === 'movie' || mediaTypeFilter === 'tv' ? mediaTypeFilter : 'all'}/week`
        );
        items = normalizeTmdbList(data, mediaTypeFilter === 'movie' || mediaTypeFilter === 'tv' ? mediaTypeFilter : undefined);
      } catch {
        // use bundled pool
      }
    }
    if (items.length === 0) {
      items =
        mediaTypeFilter === 'movie' || mediaTypeFilter === 'tv'
          ? pool.filter(it => it.mediaType === mediaTypeFilter)
          : pool;
    }

    const recommendations = items.slice(0, 24).map(it => ({
      ...it,
      matchScore: Math.min(99, Math.max(82, Math.round((it.voteAverage || 7.8) * 11))),
      reason: 'Curated from your Pineapple+ library & collections',
      category: 'recommended',
    }));

    const genreCounts = new Map<string, number>();
    for (const t of db.tracking) {
      for (const g of t.genres || []) {
        genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
      }
    }
    const topGenres = Array.from(genreCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([genre, score]) => ({ genre, score }));

    return jsonResponse({
      recommendations,
      sections: [
        {
          id: 'for-you-top',
          title: 'Top Picks For You',
          subtitle: 'Matched to your tracked shows & saved franchises',
          items: recommendations.slice(0, 12),
        },
        {
          id: 'for-you-acclaimed',
          title: 'Critically Acclaimed',
          subtitle: 'Highest rated across your collections',
          items: [...recommendations].sort((a, b) => (b.voteAverage || 0) - (a.voteAverage || 0)).slice(0, 12),
        },
      ],
      tasteProfile: {
        topGenres,
        topSeeds: db.tracking.slice(0, 5).map(t => t.title).filter(Boolean),
        totalAnalyzed: db.tracking.length + db.watchHistory.length,
      },
    });
  }

  if (pathname.startsWith('/api/recommendations/more-like-this/')) {
    const rawId = decodeURIComponent(pathname.slice('/api/recommendations/more-like-this/'.length));
    const mediaType = search.get('mediaType') === 'tv' || rawId.includes('-tv-') ? 'tv' : 'movie';
    let items: any[] = [];
    if (hasTmdbCredentials(db)) {
      try {
        const numId = await resolveTmdbNumericId(mediaType, rawId);
        if (numId) {
          const data = await tmdbRequest(`/${mediaType}/${numId}/recommendations`);
          items = normalizeTmdbList(data, mediaType);
        }
      } catch {
        // fallback to pool
      }
    }
    if (items.length === 0) {
      items = pool.filter(it => it.mediaType === mediaType && it.id !== rawId).slice(0, 16);
    }
    return jsonResponse({ items, sourceTier: 'tmdb' });
  }

  // --- Status stubs for external sync services ---
  if (pathname === '/api/nuvio/status') {
    return jsonResponse({
      connected: Boolean(db.settings.nuvioAccessToken),
      apiUrl: db.settings.nuvioApiUrl || 'https://api.nuvio.tv',
      userEmail: db.settings.nuvioEmail || '',
    });
  }
  if (pathname === '/api/trakt/status') {
    return jsonResponse({ connected: false, configured: Boolean(db.settings.traktClientId) });
  }
  if (pathname === '/api/simkl/status') {
    return jsonResponse({ connected: false, configured: Boolean(db.settings.simklClientId) });
  }

  // --- TMDB & Media Discovery Endpoints (Live TMDB -> Graceful Bundled Pool Fallback) ---
  const page = Number(search.get('page') || '1') || 1;

  const withPoolFallback = async (
    fetcher: () => Promise<any[]>,
    mediaType?: 'movie' | 'tv',
    filterFn?: (item: any) => boolean
  ) => {
    if (hasTmdbCredentials(db)) {
      try {
        const live = await fetcher();
        if (Array.isArray(live) && live.length > 0) return live;
      } catch {
        // fall back to bundled pool
      }
    }
    let filtered = mediaType ? pool.filter(it => it.mediaType === mediaType) : pool;
    if (filterFn) {
      const sub = filtered.filter(filterFn);
      if (sub.length > 0) filtered = sub;
    }
    const start = ((page - 1) * 20) % Math.max(1, filtered.length);
    return filtered.slice(start, start + 20);
  };

  try {
    if (pathname === '/api/tmdb/trending') {
      const type = search.get('type') || 'all';
      const time = search.get('time') || 'day';
      const forced = type === 'movie' || type === 'tv' ? type : undefined;
      const items = await withPoolFallback(
        async () => normalizeTmdbList(await tmdbRequest(`/trending/${type}/${time}`, { page }), forced),
        forced
      );
      return jsonResponse(items);
    }

    if (pathname === '/api/tmdb/popular') {
      const type = search.get('type') === 'tv' ? 'tv' : 'movie';
      const items = await withPoolFallback(
        async () => normalizeTmdbList(await tmdbRequest(`/${type}/popular`, { page }), type),
        type
      );
      return jsonResponse(items);
    }

    if (pathname === '/api/tmdb/top-rated') {
      const type = search.get('type') === 'tv' ? 'tv' : 'movie';
      const items = await withPoolFallback(
        async () => normalizeTmdbList(await tmdbRequest(`/${type}/top_rated`, { page }), type),
        type
      );
      return jsonResponse(items);
    }

    if (pathname === '/api/tmdb/upcoming') {
      const items = await withPoolFallback(
        async () => normalizeTmdbList(await tmdbRequest('/movie/upcoming', { page }), 'movie'),
        'movie'
      );
      return jsonResponse(items);
    }

    if (pathname === '/api/tmdb/search') {
      const q = (search.get('q') || '').trim();
      if (!q) return jsonResponse({ results: [], totalResults: 0 });
      if (hasTmdbCredentials(db)) {
        try {
          const data = await tmdbRequest('/search/multi', { query: q, page, include_adult: 'false' });
          const results = normalizeTmdbList(data);
          if (results.length > 0) {
            return jsonResponse({ results, totalResults: data.total_results || results.length });
          }
        } catch {
          // fall back to Cinemeta / local search
        }
      }
      // Fallback 1: Public Cinemeta catalog search
      try {
        const [movRes, serRes] = await Promise.allSettled([
          fetchWithTimeout(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(q)}.json`, {}, 6000),
          fetchWithTimeout(`https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(q)}.json`, {}, 6000),
        ]);
        const merged: any[] = [];
        if (movRes.status === 'fulfilled' && movRes.value.ok) {
          const j = await movRes.value.json();
          (Array.isArray(j?.metas) ? j.metas : []).forEach((m: any) => {
            const norm = normalizeXperienceMetaItem(m, 'movie');
            if (norm) merged.push(norm);
          });
        }
        if (serRes.status === 'fulfilled' && serRes.value.ok) {
          const j = await serRes.value.json();
          (Array.isArray(j?.metas) ? j.metas : []).forEach((m: any) => {
            const norm = normalizeXperienceMetaItem(m, 'series');
            if (norm) merged.push(norm);
          });
        }
        if (merged.length > 0) {
          return jsonResponse({ results: merged.slice(0, 30), totalResults: merged.length });
        }
      } catch {
        // fall through to local pool search
      }
      const ql = q.toLowerCase();
      const matched = pool.filter(
        it =>
          String(it.title || '').toLowerCase().includes(ql) ||
          String(it.overview || '').toLowerCase().includes(ql) ||
          (it.genres || []).some((g: string) => g.toLowerCase().includes(ql))
      );
      return jsonResponse({ results: matched.slice(0, 30), totalResults: matched.length });
    }

    const detailsMatch = pathname.match(/^\/api\/tmdb\/details\/(movie|tv)\/(.+)$/);
    if (detailsMatch) {
      const mediaType = detailsMatch[1] as 'movie' | 'tv';
      const rawId = decodeURIComponent(detailsMatch[2]);
      const details = await fetchDetailsWithFallbacks(seed, db, mediaType, rawId);
      return jsonResponse(details);
    }

    const seasonMatch = pathname.match(/^\/api\/tmdb\/tv\/([^/]+)\/season\/(\d+)$/);
    if (seasonMatch) {
      const seasonNumber = Number(seasonMatch[2]);
      const numericId = await resolveTmdbNumericId('tv', decodeURIComponent(seasonMatch[1]));
      if (numericId && hasTmdbCredentials(db)) {
        const raw = await tmdbRequest(`/tv/${numericId}/season/${seasonNumber}`);
        return jsonResponse({
          seasonNumber,
          name: raw.name || `Season ${seasonNumber}`,
          overview: raw.overview || '',
          posterUrl: raw.poster_path ? `${TMDB_IMG_W500}${raw.poster_path}` : '',
          episodes: (raw.episodes || []).map((ep: any) => ({
            id: `tmdb-ep-${numericId}-${seasonNumber}-${ep.episode_number}`,
            seriesId: `tmdb-tv-${numericId}`,
            seasonNumber,
            episodeNumber: ep.episode_number,
            title: ep.name || `Episode ${ep.episode_number}`,
            overview: ep.overview || '',
            airDate: ep.air_date || undefined,
            runtime: ep.runtime || undefined,
            voteAverage: typeof ep.vote_average === 'number' ? Number(ep.vote_average.toFixed(1)) : 0,
            stillUrl: ep.still_path ? `${TMDB_IMG_W500}${ep.still_path}` : '',
          })),
        });
      }
      return jsonResponse({ seasonNumber, name: `Season ${seasonNumber}`, overview: '', posterUrl: '', episodes: [] });
    }

    const imagesMatch = pathname.match(/^\/api\/tmdb\/images\/(movie|tv)\/(\d+)$/);
    if (imagesMatch) {
      if (hasTmdbCredentials(db)) {
        const raw = await tmdbRequest(`/${imagesMatch[1]}/${imagesMatch[2]}/images`, {
          include_image_language: 'en,null',
        });
        return jsonResponse({
          backdrops: (raw.backdrops || []).slice(0, 15).map((i: any) => ({
            url: `${TMDB_IMG_ORIG}${i.file_path}`,
            width: i.width,
            height: i.height,
          })),
          posters: (raw.posters || []).slice(0, 15).map((i: any) => ({
            url: `${TMDB_IMG_W500}${i.file_path}`,
            width: i.width,
            height: i.height,
          })),
          logos: (raw.logos || []).slice(0, 10).map((i: any) => ({
            url: `${TMDB_IMG_ORIG}${i.file_path}`,
            width: i.width,
            height: i.height,
          })),
        });
      }
      const hit = pool.find(it => Number(it.tmdbId) === Number(imagesMatch[2]));
      return jsonResponse({
        backdrops: hit?.backdropUrl ? [{ url: hit.backdropUrl }] : [],
        posters: hit?.posterUrl ? [{ url: hit.posterUrl }] : [],
        logos: hit?.logoUrl ? [{ url: hit.logoUrl }] : [],
      });
    }

    const streailerMatch = pathname.match(/^\/api\/streailer\/(movie|tv|series)\/([^/]+)\/videos$/);
    if (streailerMatch) {
      const mediaKind: 'movie' | 'tv' = streailerMatch[1] === 'movie' ? 'movie' : 'tv';
      const rawId = decodeURIComponent(streailerMatch[2]);
      const rawSeason = search.get('season');
      const parsedSeason = rawSeason !== null ? parseInt(rawSeason, 10) : NaN;
      const seasonNum =
        mediaKind === 'tv' && Number.isInteger(parsedSeason) && parsedSeason >= 0 ? parsedSeason : undefined;
      const imdbId = search.get('imdbId');
      const result = await fetchEmbeddedStreailerVideos(db, mediaKind, rawId, seasonNum, imdbId);
      return jsonResponse({
        trailer: result.trailer,
        recap: result.primaryRecap,
        recaps: result.recaps,
        source: 'streailer',
        addonName: result.addonName || 'Streailer',
        disabled: Boolean(result.disabled),
      });
    }

    const trailerMatch = pathname.match(/^\/api\/tmdb\/(movie|tv)\/(\d+)\/trailer$/);
    if (trailerMatch) {
      const mediaKind = trailerMatch[1] as 'movie' | 'tv';
      const tmdbNumericId = trailerMatch[2];
      const rawSeason = search.get('season');
      const parsedSeason = rawSeason !== null ? parseInt(rawSeason, 10) : NaN;
      const seasonNum =
        mediaKind === 'tv' && Number.isInteger(parsedSeason) && parsedSeason >= 0 ? parsedSeason : undefined;
      const strict = search.get('strict') === '1' || search.get('strict') === 'true';
      const imdbId = search.get('imdbId');

      const streailer = await fetchEmbeddedStreailerVideos(db, mediaKind, tmdbNumericId, seasonNum, imdbId);
      if (streailer.trailer) {
        const requestedSeason = mediaKind === 'tv' && seasonNum !== undefined && seasonNum >= 1 ? seasonNum : undefined;
        const isFallback = Boolean(
          requestedSeason !== undefined &&
          streailer.trailer.seasonNumber !== undefined &&
          streailer.trailer.seasonNumber !== requestedSeason
        );
        if (!strict || !isFallback) {
          return jsonResponse({
            key: streailer.trailer.key,
            name: streailer.trailer.name,
            site: 'YouTube',
            type: 'Trailer',
            source: 'streailer',
            seasonNumber: streailer.trailer.seasonNumber ?? seasonNum,
            isFallback,
            recap: streailer.primaryRecap,
            recaps: streailer.recaps,
          });
        }
      }

      if (hasTmdbCredentials(db)) {
        const pickBest = (list: any[]) => {
          const yt = list.filter((v: any) => v?.site === 'YouTube' && v?.key);
          if (yt.length === 0) return null;
          return (
            yt.find((v: any) => v.type === 'Trailer' && v.official) ||
            yt.find((v: any) => v.type === 'Trailer') ||
            yt.find((v: any) => v.type === 'Teaser' && v.official) ||
            yt.find((v: any) => v.type === 'Teaser') ||
            yt[0]
          );
        };

        if (seasonNum !== undefined) {
          try {
            const seasonRaw = await tmdbRequest(`/tv/${tmdbNumericId}/season/${seasonNum}/videos`);
            const seasonBest = pickBest(Array.isArray(seasonRaw?.results) ? seasonRaw.results : []);
            if (seasonBest) {
              return jsonResponse({
                key: seasonBest.key,
                name: seasonBest.name || `Season ${seasonNum} Trailer`,
                site: seasonBest.site,
                type: seasonBest.type,
                source: 'tmdb',
                seasonNumber: seasonNum,
                isFallback: false,
                recap: streailer.primaryRecap,
                recaps: streailer.recaps,
              });
            }
          } catch {
            // fall through to series videos
          }
        }

        const raw = await tmdbRequest(`/${mediaKind}/${tmdbNumericId}/videos`);
        const videos = Array.isArray(raw.results) ? raw.results : [];

        if (seasonNum !== undefined) {
          const seasonRegex =
            seasonNum === 0
              ? /\bspecial(?:s)?\b/i
              : new RegExp(`\\b(?:season\\s*0*${seasonNum}|s0*${seasonNum})(?!\\d)`, 'i');
          const matched = videos.filter(
            (v: any) => v?.site === 'YouTube' && v?.key && seasonRegex.test(String(v.name || ''))
          );
          const namedBest = pickBest(matched);
          if (namedBest) {
            return jsonResponse({
              key: namedBest.key,
              name: namedBest.name || `Season ${seasonNum} Trailer`,
              site: namedBest.site,
              type: namedBest.type,
              source: 'tmdb',
              seasonNumber: seasonNum,
              isFallback: false,
              recap: streailer.primaryRecap,
              recaps: streailer.recaps,
            });
          }
          if (strict) {
            return jsonResponse({ key: null, recap: streailer.primaryRecap, recaps: streailer.recaps });
          }
        }

        const trailer = pickBest(videos);
        return jsonResponse(
          trailer
            ? {
                key: trailer.key,
                name: trailer.name,
                site: trailer.site,
                type: trailer.type,
                source: 'tmdb',
                isFallback: seasonNum !== undefined,
                recap: streailer.primaryRecap,
                recaps: streailer.recaps,
              }
            : { key: null, recap: streailer.primaryRecap, recaps: streailer.recaps }
        );
      }
      return jsonResponse({ key: null, recap: streailer.primaryRecap, recaps: streailer.recaps });
    }

    const personMatch = pathname.match(/^\/api\/tmdb\/person\/(\d+)$/);
    if (personMatch && hasTmdbCredentials(db)) {
      const raw = await tmdbRequest(`/person/${personMatch[1]}`, { append_to_response: 'combined_credits' });
      const credits = [...(raw.combined_credits?.cast || [])]
        .filter((c: any) => c.title || c.name)
        .sort((a: any, b: any) =>
          String(b.release_date || b.first_air_date || '').localeCompare(
            String(a.release_date || a.first_air_date || '')
          )
        )
        .slice(0, 40)
        .map((c: any) => ({
          id: c.id,
          title: c.title || c.name,
          mediaType: c.media_type === 'tv' ? 'tv' : 'movie',
          character: c.character || undefined,
          releaseDate: c.release_date || c.first_air_date || undefined,
          year: Number(String(c.release_date || c.first_air_date || '').slice(0, 4)) || undefined,
          posterUrl: c.poster_path ? `${TMDB_IMG_W500}${c.poster_path}` : '',
          backdropUrl: c.backdrop_path ? `${TMDB_IMG_ORIG}${c.backdrop_path}` : undefined,
          voteAverage: typeof c.vote_average === 'number' ? Number(c.vote_average.toFixed(1)) : 0,
          overview: c.overview || '',
        }));
      return jsonResponse({
        id: raw.id,
        name: raw.name,
        biography: raw.biography || '',
        profileUrl: raw.profile_path ? `${TMDB_IMG_W500}${raw.profile_path}` : '',
        birthday: raw.birthday || undefined,
        placeOfBirth: raw.place_of_birth || undefined,
        knownForDepartment: raw.known_for_department || undefined,
        popularity: raw.popularity || 0,
        credits,
      });
    }

    const collectionMatch = pathname.match(/^\/api\/tmdb\/movie\/(\d+)\/collection$/);
    if (collectionMatch && hasTmdbCredentials(db)) {
      const raw = await tmdbRequest(`/collection/${collectionMatch[1]}`);
      return jsonResponse({
        id: raw.id,
        name: raw.name,
        overview: raw.overview || '',
        posterUrl: raw.poster_path ? `${TMDB_IMG_W500}${raw.poster_path}` : undefined,
        backdropUrl: raw.backdrop_path ? `${TMDB_IMG_ORIG}${raw.backdrop_path}` : undefined,
        parts: (raw.parts || []).map((p: any) => ({
          id: p.id,
          title: p.title || p.name,
          releaseDate: p.release_date,
          year: Number(String(p.release_date || '').slice(0, 4)) || undefined,
          posterUrl: p.poster_path ? `${TMDB_IMG_W500}${p.poster_path}` : '',
          backdropUrl: p.backdrop_path ? `${TMDB_IMG_ORIG}${p.backdrop_path}` : undefined,
          overview: p.overview || '',
          voteAverage: typeof p.vote_average === 'number' ? Number(p.vote_average.toFixed(1)) : 0,
          relationType: 'sequel',
        })),
      });
    }

    // --- Live Home / Catalog Rows ---
    if (
      pathname === '/api/media/live/top-10-movies' ||
      pathname === '/api/media/top-movies' ||
      pathname === '/api/media/top-movie-pirated' ||
      pathname === '/api/media/popular-movies' ||
      pathname === '/api/movies/popular'
    ) {
      const items = (
        await withPoolFallback(
          async () => normalizeTmdbList(await tmdbRequest('/trending/movie/week', { page }), 'movie'),
          'movie'
        )
      ).map((it, idx) => ({ ...it, rank: idx + 1 }));
      return jsonResponse(pathname.includes('top-10') ? items.slice(0, 10) : items);
    }

    if (
      pathname === '/api/media/live/top-10-series' ||
      pathname === '/api/media/popular-series' ||
      pathname === '/api/series/popular'
    ) {
      const items = (
        await withPoolFallback(
          async () => normalizeTmdbList(await tmdbRequest('/trending/tv/week', { page }), 'tv'),
          'tv'
        )
      ).map((it, idx) => ({ ...it, rank: idx + 1 }));
      return jsonResponse(pathname.includes('top-10') ? items.slice(0, 10) : items);
    }

    if (
      pathname === '/api/media/live/top-10-anime' ||
      pathname === '/api/media/top-anime-series' ||
      pathname === '/api/anime/popular' ||
      pathname === '/api/anime/airing' ||
      pathname === '/api/media/live/new-anime' ||
      pathname === '/api/anime/top' ||
      pathname === '/api/anime/recent'
    ) {
      const items = (
        await withPoolFallback(
          async () =>
            normalizeTmdbList(
              await tmdbRequest('/discover/tv', {
                with_genres: '16',
                with_original_language: 'ja',
                sort_by: pathname.includes('top') ? 'vote_average.desc' : 'popularity.desc',
                page,
              }),
              'tv'
            ),
          'tv',
          it => (it.genres || []).some((g: string) => /anim/i.test(g))
        )
      ).map((it, idx) => ({ ...it, rank: idx + 1 }));
      return jsonResponse(pathname.includes('top-10') ? items.slice(0, 10) : items);
    }

    if (pathname === '/api/media/top-anime-movies') {
      const items = await withPoolFallback(
        async () =>
          normalizeTmdbList(
            await tmdbRequest('/discover/movie', {
              with_genres: '16',
              with_original_language: 'ja',
              sort_by: 'popularity.desc',
              page,
            }),
            'movie'
          ),
        'movie',
        it => (it.genres || []).some((g: string) => /anim/i.test(g))
      );
      return jsonResponse(items);
    }

    if (
      pathname === '/api/media/now-playing-theaters' ||
      pathname === '/api/media/live/digital-releases' ||
      pathname === '/api/media/live/new-movies' ||
      pathname === '/api/movies/recent' ||
      pathname === '/api/movies/top'
    ) {
      const endpoint = pathname === '/api/movies/top' ? '/movie/top_rated' : '/movie/now_playing';
      const items = await withPoolFallback(
        async () => normalizeTmdbList(await tmdbRequest(endpoint, { page }), 'movie'),
        'movie'
      );
      return jsonResponse(items);
    }

    if (
      pathname === '/api/media/live/new-series' ||
      pathname === '/api/series/recent' ||
      pathname === '/api/series/top'
    ) {
      const endpoint = pathname === '/api/series/top' ? '/tv/top_rated' : '/tv/on_the_air';
      const items = await withPoolFallback(
        async () => normalizeTmdbList(await tmdbRequest(endpoint, { page }), 'tv'),
        'tv'
      );
      return jsonResponse(items);
    }

    if (pathname.startsWith('/api/kdrama/') || pathname.startsWith('/api/media/kdrama')) {
      const items = await withPoolFallback(
        async () =>
          normalizeTmdbList(
            await tmdbRequest('/discover/tv', {
              with_original_language: 'ko',
              sort_by: pathname.includes('top') ? 'vote_average.desc' : 'popularity.desc',
              page,
            }),
            'tv'
          ),
        'tv'
      );
      return jsonResponse(items);
    }

    if (pathname.startsWith('/api/media/evergreen/')) {
      const slug = pathname.split('/').pop() || 'scifi';
      const mapped = GENRE_SLUG_TO_TMDB[slug] || { name: 'Sci-Fi', movieId: 878 };
      const items = await withPoolFallback(
        async () =>
          normalizeTmdbList(
            await tmdbRequest('/discover/movie', {
              with_genres: String(mapped.movieId || 878),
              sort_by: 'vote_average.desc',
              'vote_count.gte': 800,
              page,
            }),
            'movie'
          ),
        'movie',
        it => (it.genres || []).some((g: string) => g.toLowerCase().includes(mapped.name.toLowerCase()))
      );
      return jsonResponse(items);
    }

    if (pathname.startsWith('/api/pages/movies/row/')) {
      const items = await withPoolFallback(
        async () => normalizeTmdbList(await tmdbRequest('/discover/movie', { sort_by: 'popularity.desc', page }), 'movie'),
        'movie'
      );
      return jsonResponse({ items, page, hasMore: page < 5 });
    }

    if (pathname.startsWith('/api/pages/series/row/')) {
      const items = await withPoolFallback(
        async () => normalizeTmdbList(await tmdbRequest('/discover/tv', { sort_by: 'popularity.desc', page }), 'tv'),
        'tv'
      );
      return jsonResponse({ items, page, hasMore: page < 5 });
    }

    if (pathname.startsWith('/api/rankings/top10/')) {
      const cat = pathname.split('/').pop() || 'movies';
      const type: 'movie' | 'tv' = cat === 'series' || cat === 'anime' ? 'tv' : 'movie';
      const items = await withPoolFallback(
        async () =>
          cat === 'anime'
            ? normalizeTmdbList(
                await tmdbRequest('/discover/tv', { with_genres: '16', with_original_language: 'ja', sort_by: 'popularity.desc' }),
                'tv'
              )
            : normalizeTmdbList(await tmdbRequest(`/trending/${type}/week`), type),
        type
      );
      return jsonResponse({
        category: cat,
        updatedAt: new Date().toISOString(),
        items: items.slice(0, 10).map((it, idx) => ({ ...it, rank: idx + 1 })),
      });
    }

    if (pathname === '/api/media/live/summary') {
      return jsonResponse({
        lastRefreshed: new Date().toISOString(),
        refreshCycle: 'Local Embedded Mode',
        timeWindow: 'This Week',
        liveStatus: 'local-active',
      });
    }

    // --- Genres ---
    if (pathname === '/api/genres') {
      const mainstream = Object.values(GENRE_SLUG_TO_TMDB).map(g => g.name);
      const unique = Array.from(new Set(mainstream));
      return jsonResponse({
        mainstream: unique,
        anime: ['Shonen', 'Seinen', 'Isekai', 'Mecha', 'Slice of Life', 'Fantasy', 'Action'],
        all: unique,
        definitions: Object.entries(GENRE_SLUG_TO_TMDB).map(([id, info]) => ({
          id,
          name: info.name,
          category: 'mainstream',
          animeFocused: id === 'anime',
        })),
      });
    }

    if (pathname === '/api/genres/directory') {
      const genres = Object.entries(GENRE_SLUG_TO_TMDB).map(([slug, info]) => ({
        slug,
        name: info.name,
        movieGenreId: info.movieId,
        tvGenreId: info.tvId,
      }));
      return jsonResponse({ genres, total: genres.length });
    }

    const genreMatch = pathname.match(/^\/api\/(?:genre|discover\/genre)\/([^/]+)(\/catalog)?$/);
    if (genreMatch) {
      const slug = decodeURIComponent(genreMatch[1]).toLowerCase();
      const mapped = GENRE_SLUG_TO_TMDB[slug] || { name: slug, movieId: 28, tvId: 10759 };
      const typeParam = search.get('type') === 'tv' ? 'tv' : 'movie';
      const genreId = typeParam === 'tv' ? mapped.tvId || mapped.movieId : mapped.movieId || mapped.tvId;
      const items = await withPoolFallback(
        async () =>
          normalizeTmdbList(
            await tmdbRequest(`/discover/${typeParam}`, {
              with_genres: genreId ? String(genreId) : undefined,
              sort_by: 'popularity.desc',
              page,
            }),
            typeParam
          ),
        typeParam,
        it => (it.genres || []).some((g: string) => g.toLowerCase().includes(mapped.name.toLowerCase()))
      );
      if (genreMatch[2] || pathname.startsWith('/api/discover/genre/')) {
        return jsonResponse({ items, page, hasMore: page < 5 });
      }
      return jsonResponse({
        slug,
        name: mapped.name,
        items,
        rows: [{ id: `${slug}-popular`, title: `Popular ${mapped.name}`, items }],
      });
    }
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Local API error', items: [], results: [] }, 500);
  }

  // --- Auxiliary endpoints ---
  if (pathname === '/api/schedule/airing') {
    return jsonResponse([]);
  }
  if (pathname === '/api/anime-calendar') {
    return jsonResponse({ days: [], items: [], updatedAt: new Date().toISOString() });
  }
  if (pathname === '/api/ai/daily-digest') {
    return jsonResponse({
      headline: 'Your Local Pineapple+ Digest',
      summary: `Loaded ${pool.length} titles, ${seed?.events?.length || 0} events, and ${seed?.xperienceRawGroups?.length || 0} Xperience collections locally.`,
      picks: pool.slice(0, 6),
    });
  }
  if (pathname === '/api/links/history') {
    return jsonResponse(db.linksHistory || []);
  }

  return jsonResponse({ ok: true, mode: 'embedded-local', items: [] });
}

function isStandaloneLocalRuntime(): boolean {
  try {
    if (
      typeof Capacitor !== 'undefined' &&
      typeof Capacitor.isNativePlatform === 'function' &&
      Capacitor.isNativePlatform()
    ) {
      return true;
    }
  } catch {
    // ignore
  }
  const proto = typeof window !== 'undefined' ? window.location.protocol : '';
  return proto === 'capacitor:' || proto === 'file:';
}

const DEFAULT_MOBILE_NODE_URL = 'http://127.0.0.1:3000';
const REMOTE_SERVER_STORAGE_KEY = 'pineapple_remote_server_url';
const EMBEDDED_FALLBACK_STORAGE_KEY = 'pineapple_prefer_embedded_server';

export interface BackendConnectivityState {
  status: 'online' | 'offline' | 'connecting';
  mode: BackendConnectionMode;
  backendUrl: string;
  configuredCustomUrl: string;
  buildDefaultUrl: string;
  isNativeApp: boolean;
  mobileNodeStage: MobileNodeStage;
  mobileNodeError: string | null;
  mobileNodeVersion: string | null;
  lastCheckedAt: number | null;
  lastError: string | null;
  latencyMs: number | null;
}

let installed = false;
let detectedNoBackendServer = false;
let mobileNodeServerReady = false;
let mobileNodeStage: MobileNodeStage = 'idle';
let mobileNodeError: string | null = null;
let mobileNodeVersion: string | null = null;
let activeMobileNodeUrl = DEFAULT_MOBILE_NODE_URL;
let mobileNodeBootPromise: Promise<boolean> | null = null;
const connectivityListeners = new Set<(state: BackendConnectivityState) => void>();

function isNativeCapacitorApp(): boolean {
  try {
    return (
      typeof Capacitor !== 'undefined' &&
      typeof Capacitor.isNativePlatform === 'function' &&
      Capacitor.isNativePlatform()
    );
  } catch {
    return false;
  }
}

export function normalizeBackendUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function getBuildTimeApiBaseUrl(): string {
  try {
    const env = (import.meta as any).env || {};
    return normalizeBackendUrl(String(env.VITE_API_BASE_URL || ''));
  } catch {
    return '';
  }
}

export function getCustomRemoteServerUrl(): string {
  try {
    return normalizeBackendUrl(localStorage.getItem(REMOTE_SERVER_STORAGE_KEY) || '');
  } catch {
    return '';
  }
}

export function isPreferEmbeddedMode(): boolean {
  try {
    return localStorage.getItem(EMBEDDED_FALLBACK_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function getDedicatedRemoteBackendUrl(): string {
  if (isPreferEmbeddedMode()) return '';
  return getCustomRemoteServerUrl() || getBuildTimeApiBaseUrl();
}

function resolveCurrentBackendMode(): BackendConnectionMode {
  return resolveBackendModePure({
    isNativeApp: isNativeCapacitorApp(),
    preferEmbedded: isPreferEmbeddedMode(),
    hasDedicatedRemote: Boolean(getDedicatedRemoteBackendUrl()),
    detectedNoBackendServer,
    isStandaloneRuntime: isStandaloneLocalRuntime(),
  });
}

function resolveDisplayBackendUrl(): string {
  return resolveDisplayBackendUrlPure({
    preferEmbedded: isPreferEmbeddedMode(),
    dedicatedRemoteUrl: getDedicatedRemoteBackendUrl(),
    isNativeApp: isNativeCapacitorApp(),
    mobileNodeUrl: activeMobileNodeUrl,
    windowOrigin: typeof window !== 'undefined' ? window.location?.origin || '' : '',
  });
}

let connectivityState: BackendConnectivityState = {
  status: isNativeCapacitorApp() && !isPreferEmbeddedMode() && !getDedicatedRemoteBackendUrl() ? 'connecting' : 'online',
  mode: resolveCurrentBackendMode(),
  backendUrl: resolveDisplayBackendUrl(),
  configuredCustomUrl: getCustomRemoteServerUrl(),
  buildDefaultUrl: getBuildTimeApiBaseUrl(),
  isNativeApp: isNativeCapacitorApp(),
  mobileNodeStage,
  mobileNodeError,
  mobileNodeVersion,
  lastCheckedAt: null,
  lastError: null,
  latencyMs: null,
};

function emitConnectivityState(patch?: Partial<BackendConnectivityState>) {
  connectivityState = {
    ...connectivityState,
    mode: resolveCurrentBackendMode(),
    backendUrl: resolveDisplayBackendUrl(),
    configuredCustomUrl: getCustomRemoteServerUrl(),
    buildDefaultUrl: getBuildTimeApiBaseUrl(),
    isNativeApp: isNativeCapacitorApp(),
    mobileNodeStage,
    mobileNodeError,
    mobileNodeVersion,
    ...patch,
  };
  connectivityListeners.forEach(listener => {
    try {
      listener(connectivityState);
    } catch {}
  });
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent('pineapple-backend-connectivity', { detail: connectivityState })
      );
    } catch {}
  }
}

export function getBackendConnectivity(): BackendConnectivityState {
  return {
    ...connectivityState,
    mode: resolveCurrentBackendMode(),
    backendUrl: resolveDisplayBackendUrl(),
    configuredCustomUrl: getCustomRemoteServerUrl(),
    buildDefaultUrl: getBuildTimeApiBaseUrl(),
    isNativeApp: isNativeCapacitorApp(),
    mobileNodeStage,
    mobileNodeError,
    mobileNodeVersion,
  };
}

export function subscribeBackendConnectivity(
  listener: (state: BackendConnectivityState) => void
): () => void {
  connectivityListeners.add(listener);
  try {
    listener(getBackendConnectivity());
  } catch {}
  return () => {
    connectivityListeners.delete(listener);
  };
}

export function setCustomRemoteServerUrl(rawUrl: string): string {
  const normalized = normalizeBackendUrl(rawUrl);
  try {
    if (normalized) {
      localStorage.setItem(REMOTE_SERVER_STORAGE_KEY, normalized);
      localStorage.removeItem(EMBEDDED_FALLBACK_STORAGE_KEY);
    } else {
      localStorage.removeItem(REMOTE_SERVER_STORAGE_KEY);
    }
  } catch {}
  detectedNoBackendServer = false;
  emitConnectivityState({
    status: 'connecting',
    lastError: null,
  });
  return normalized;
}

export function switchToEmbeddedBackendMode(enabled: boolean = true): void {
  try {
    if (enabled) {
      localStorage.setItem(EMBEDDED_FALLBACK_STORAGE_KEY, 'true');
    } else {
      localStorage.removeItem(EMBEDDED_FALLBACK_STORAGE_KEY);
    }
  } catch {}
  if (!enabled && isNativeCapacitorApp() && !getDedicatedRemoteBackendUrl()) {
    void startMobileNodeDiscovery();
  }
  emitConnectivityState({
    status: enabled || !isNativeCapacitorApp() || mobileNodeServerReady ? 'online' : 'connecting',
    lastError: null,
  });
}

export function resetBackendConnectivity(isNetworkOnline: boolean = true): void {
  detectedNoBackendServer = false;
  emitConnectivityState({
    status: isNetworkOnline ? 'connecting' : 'offline',
    lastError: isNetworkOnline ? null : 'Device network connection unavailable.',
  });
}

export async function testBackendConnection(candidateUrl?: string): Promise<{
  ok: boolean;
  url: string;
  latencyMs: number;
  statusCode?: number;
  error?: string;
}> {
  const originalFetch = getNativeFetch();
  const explicitTarget = candidateUrl !== undefined ? normalizeBackendUrl(candidateUrl) : '';
  if (candidateUrl !== undefined && candidateUrl.trim() && !explicitTarget) {
    return {
      ok: false,
      url: candidateUrl.trim(),
      latencyMs: 0,
      error: 'Invalid server URL. Use https://your-server.example or http://host:port.',
    };
  }

  // If the user explicitly selected in-app JS fallback mode and is testing the active connection,
  // succeed immediately instead of falsely failing against 127.0.0.1:3000.
  if (candidateUrl === undefined && isPreferEmbeddedMode()) {
    emitConnectivityState({
      status: 'online',
      lastCheckedAt: Date.now(),
      lastError: null,
      latencyMs: 1,
    });
    return { ok: true, url: 'embedded://local', latencyMs: 1, statusCode: 200 };
  }

  const testingDefaultAndroidNode =
    candidateUrl === undefined && isNativeCapacitorApp() && !getDedicatedRemoteBackendUrl();
  if (testingDefaultAndroidNode) {
    void pingMobileNodeBridge();
    if (!mobileNodeServerReady) {
      await waitForMobileNodeBriefly(MOBILE_NODE_TEST_WAIT_MS);
    }
  }

  const baseUrl =
    candidateUrl !== undefined
      ? explicitTarget
      : getDedicatedRemoteBackendUrl() || (isNativeCapacitorApp() ? activeMobileNodeUrl : '');

  const healthUrl = baseUrl ? `${baseUrl}/api/health` : '/api/health';
  const startedAt = Date.now();
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
  try {
    const res = await originalFetch(healthUrl, {
      method: 'GET',
      cache: 'no-store',
      signal: controller?.signal,
    });
    const latencyMs = Math.max(1, Date.now() - startedAt);
    if (!res.ok) {
      const error = `Server responded with HTTP ${res.status}`;
      if (candidateUrl === undefined) {
        emitConnectivityState({ status: 'offline', lastCheckedAt: Date.now(), lastError: error, latencyMs });
      }
      return { ok: false, url: baseUrl || 'same-origin', latencyMs, statusCode: res.status, error };
    }
    if (testingDefaultAndroidNode) {
      markMobileNodeReady(baseUrl);
    }
    if (candidateUrl === undefined) {
      emitConnectivityState({ status: 'online', lastCheckedAt: Date.now(), lastError: null, latencyMs });
    }
    return { ok: true, url: baseUrl || 'same-origin', latencyMs, statusCode: res.status };
  } catch (err: any) {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const rawError =
      err?.name === 'AbortError'
        ? 'Connection timed out after 8s.'
        : err?.message || 'Unable to reach backend server.';
    const error = formatBackendConnectionError({
      rawError,
      baseUrl,
      isNativeApp: isNativeCapacitorApp(),
      mobileNodeError: testingDefaultAndroidNode ? mobileNodeError : null,
    });
    const stillBooting =
      testingDefaultAndroidNode &&
      !shouldMarkMobileNodeError({
        mobileNodeReady: mobileNodeServerReady,
        bootInFlight: Boolean(mobileNodeBootPromise),
      });
    if (testingDefaultAndroidNode && !stillBooting && !mobileNodeServerReady) {
      mobileNodeStage = 'error';
    }
    if (candidateUrl === undefined) {
      emitConnectivityState({
        status: stillBooting ? 'connecting' : 'offline',
        lastCheckedAt: Date.now(),
        lastError: stillBooting ? null : error,
        latencyMs,
      });
    }
    return { ok: false, url: baseUrl || 'same-origin', latencyMs, error };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function retryMobileNodeDiscovery(): Promise<{
  ok: boolean;
  url: string;
  error?: string;
}> {
  if (!isNativeCapacitorApp()) {
    const check = await testBackendConnection();
    return { ok: check.ok, url: check.url, error: check.error };
  }
  mobileNodeServerReady = false;
  mobileNodeBootPromise = null;
  mobileNodeStage = 'starting';
  emitConnectivityState({
    status: 'connecting',
    lastError: null,
  });
  void pingMobileNodeBridge();
  const up = await waitForMobileNodeBriefly(MOBILE_NODE_TEST_WAIT_MS);
  if (up) {
    return { ok: true, url: activeMobileNodeUrl };
  }
  if (
    !shouldMarkMobileNodeError({
      mobileNodeReady: mobileNodeServerReady,
      bootInFlight: Boolean(mobileNodeBootPromise),
    })
  ) {
    return {
      ok: false,
      url: activeMobileNodeUrl,
      error: 'On-device Node.js server is still starting up. Try again in a moment.',
    };
  }
  const error = formatBackendConnectionError({
    rawError: mobileNodeError || 'Failed to fetch',
    baseUrl: activeMobileNodeUrl,
    isNativeApp: true,
    mobileNodeError,
  });
  mobileNodeStage = 'error';
  emitConnectivityState({
    status: 'offline',
    lastCheckedAt: Date.now(),
    lastError: error,
  });
  return { ok: false, url: activeMobileNodeUrl, error };
}

/**
 * Lightweight resume-safe probe for Android embedded Node.
 * If Android reclaimed the background Node thread while suspended, clears ready state and restarts discovery.
 */
export async function probeMobileNodeHealth(): Promise<boolean> {
  if (!isNativeCapacitorApp() || isPreferEmbeddedMode() || getDedicatedRemoteBackendUrl()) {
    return true;
  }
  const originalFetch = getNativeFetch();
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), MOBILE_NODE_HEALTH_PROBE_TIMEOUT_MS)
    : null;
  try {
    const res = await originalFetch(`${activeMobileNodeUrl}/api/health`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (res.ok) {
      markMobileNodeReady(activeMobileNodeUrl);
      return true;
    }
  } catch {
    // Fall through to rediscovery
  } finally {
    if (timer) clearTimeout(timer);
  }
  mobileNodeServerReady = false;
  if (!mobileNodeBootPromise) {
    void startMobileNodeDiscovery();
  }
  return false;
}

export function isMobileNodeServerReady(): boolean {
  if (getDedicatedRemoteBackendUrl()) return true;
  if (!isNativeCapacitorApp()) return true;
  return mobileNodeServerReady;
}

export function getLocalServerBaseUrl(): string {
  const remote = getDedicatedRemoteBackendUrl();
  if (remote) return remote;
  if (mobileNodeServerReady || isNativeCapacitorApp()) return activeMobileNodeUrl;
  return '';
}

/**
 * Resolves a relative `/api/...` URL (used by <video>, <track>, <img>, Hls.js, etc.)
 * to the configured self-hosted backend (`VITE_API_BASE_URL` or custom remote server URL)
 * or the embedded Node.js Express server (`http://127.0.0.1:3000/api/...`) on Capacitor Android.
 */
export function resolveApiUrl(urlOrPath: string): string {
  if (!urlOrPath || typeof urlOrPath !== 'string') return urlOrPath;
  const base = getLocalServerBaseUrl();
  if (!base) return urlOrPath;
  if (urlOrPath.startsWith('/api/')) {
    return `${base}${urlOrPath}`;
  }
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  if (origin && urlOrPath.startsWith(`${origin}/api/`)) {
    return `${base}${urlOrPath.slice(origin.length)}`;
  }
  return urlOrPath;
}

async function pingMobileNodeBridge() {
  try {
    await Nodejs.send({ eventName: 'ping-server', args: [] });
  } catch {
    // bridge might not be ready yet
  }
}

let nodeBridgeListenersBound = false;

function markMobileNodeReady(resolvedUrl?: string) {
  if (resolvedUrl && /^https?:\/\/127\.0\.0\.1:\d+$/i.test(resolvedUrl)) {
    activeMobileNodeUrl = resolvedUrl;
  }
  const wasReady = mobileNodeServerReady;
  mobileNodeServerReady = true;
  mobileNodeStage = 'ready';
  mobileNodeError = null;
  emitConnectivityState({
    status: 'online',
    lastCheckedAt: Date.now(),
    lastError: null,
  });
  if (!wasReady && typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('pineapple-mobile-node-ready'));
    } catch {}
  }
}

function recordMobileNodeBridgeError(payload?: {
  stage?: string;
  error?: string;
  nodeVersion?: string;
}) {
  if (typeof payload?.nodeVersion === 'string' && payload.nodeVersion) {
    mobileNodeVersion = payload.nodeVersion;
  }
  const detail = [
    payload?.stage ? `[${payload.stage}]` : '',
    payload?.error || 'Node.js runtime reported an error.',
  ]
    .filter(Boolean)
    .join(' ');
  mobileNodeError = detail;
  if (!mobileNodeServerReady) {
    mobileNodeStage = 'error';
    emitConnectivityState({
      status: 'offline',
      lastCheckedAt: Date.now(),
      lastError: formatBackendConnectionError({
        rawError: detail,
        baseUrl: activeMobileNodeUrl,
        isNativeApp: true,
        mobileNodeError: detail,
      }),
    });
  }
}

function startMobileNodeDiscovery(): Promise<boolean> {
  if (mobileNodeServerReady) return Promise.resolve(true);
  if (mobileNodeBootPromise) return mobileNodeBootPromise;
  if (!isNativeCapacitorApp()) return Promise.resolve(false);

  mobileNodeStage = 'starting';
  emitConnectivityState({
    status: 'connecting',
    lastError: null,
  });

  mobileNodeBootPromise = (async () => {
    let resolveReadySignal: ((val: boolean) => void) | null = null;
    const readySignalPromise = new Promise<boolean>(resolve => {
      resolveReadySignal = resolve;
    });

    if (!nodeBridgeListenersBound) {
      nodeBridgeListenersBound = true;
      try {
        void Nodejs.addListener('message', event => {
          const payload = event?.args?.[0] as
            | {
                ready?: boolean;
                stage?: string;
                port?: number;
                url?: string;
                error?: string | null;
                nodeVersion?: string;
              }
            | undefined;
          if (typeof payload?.nodeVersion === 'string' && payload.nodeVersion) {
            mobileNodeVersion = payload.nodeVersion;
          }
          const eventUrl =
            typeof payload?.url === 'string' && payload.url
              ? payload.url
              : typeof payload?.port === 'number' && payload.port > 0
              ? `http://127.0.0.1:${payload.port}`
              : undefined;

          if (event?.eventName === 'server-starting') {
            if (!mobileNodeServerReady) {
              mobileNodeStage = 'starting';
              emitConnectivityState({ status: 'connecting' });
            }
          } else if (event?.eventName === 'server-error') {
            recordMobileNodeBridgeError({
              stage: payload?.stage,
              error: payload?.error || undefined,
              nodeVersion: payload?.nodeVersion,
            });
            resolveReadySignal?.(false);
          } else if (
            event?.eventName === 'server-ready' ||
            (event?.eventName === 'server-status' && payload?.ready)
          ) {
            markMobileNodeReady(eventUrl);
            resolveReadySignal?.(true);
          } else if (event?.eventName === 'server-status' && payload?.error) {
            recordMobileNodeBridgeError({
              stage: payload?.stage,
              error: payload.error,
              nodeVersion: payload?.nodeVersion,
            });
          }
        });
        void Nodejs.addListener('ready', () => {
          void pingMobileNodeBridge();
        });
      } catch {
        // continue polling loopback directly
      }
    }

    try {
      const status = await Nodejs.isReady().catch(() => ({ ready: false }));
      if (status?.ready) {
        void pingMobileNodeBridge();
      } else {
        await Nodejs.start({
          script: 'index.cjs',
          env: {
            PORT: '3000',
            NODE_ENV: 'production',
            PINEAPPLE_MOBILE_NODE: '1',
          },
        }).catch((err: any) => {
          const code = String(err?.code || '');
          const message = String(err?.message || err || '');
          // Ignore harmless states when the runtime is already running or auto-started by an older APK shell
          if (
            code === 'NODE_ALREADY_RUNNING' ||
            code === 'START_MODE_NOT_MANUAL' ||
            /already running|startMode/i.test(message)
          ) {
            void pingMobileNodeBridge();
            return;
          }
          recordMobileNodeBridgeError({
            stage: 'native-start',
            error: code ? `[${code}] ${message}` : message || 'Failed to start Node.js runtime.',
          });
          resolveReadySignal?.(false);
        });
      }
    } catch {
      // continue polling loopback directly
    }

    const originalFetch = getNativeFetch();
    const pollLoop = (async () => {
      const deadline = Date.now() + MOBILE_NODE_BOOT_DEADLINE_MS;
      let attempt = 0;
      while (Date.now() < deadline && !mobileNodeServerReady) {
        if (attempt > 0 && attempt % 5 === 0) {
          void pingMobileNodeBridge();
        }
        const probeController = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const probeTimer = probeController
          ? setTimeout(() => probeController.abort(), MOBILE_NODE_HEALTH_PROBE_TIMEOUT_MS)
          : null;
        try {
          const res = await originalFetch(`${activeMobileNodeUrl}/api/health`, {
            method: 'GET',
            cache: 'no-store',
            signal: probeController?.signal,
          });
          if (res.ok) {
            markMobileNodeReady(activeMobileNodeUrl);
            return true;
          }
        } catch {
          // Node.js Express server still starting or probe timed out cleanly
        } finally {
          if (probeTimer) clearTimeout(probeTimer);
        }
        await new Promise(resolve => setTimeout(resolve, getMobileNodePollDelayMs(attempt)));
        attempt += 1;
      }
      return mobileNodeServerReady;
    })();

    const result = await Promise.race([pollLoop, readySignalPromise]);
    if (!result) {
      mobileNodeBootPromise = null;
      if (!mobileNodeServerReady) {
        mobileNodeStage = 'error';
        if (!isPreferEmbeddedMode() && !getDedicatedRemoteBackendUrl()) {
          emitConnectivityState({
            status: 'offline',
            lastCheckedAt: Date.now(),
            lastError: formatBackendConnectionError({
              rawError: mobileNodeError || 'Failed to fetch',
              baseUrl: activeMobileNodeUrl,
              isNativeApp: true,
              mobileNodeError,
            }),
          });
        }
      }
    }
    return result;
  })();

  return mobileNodeBootPromise;
}

async function waitForMobileNodeBriefly(maxWaitMs = 15_000): Promise<boolean> {
  if (mobileNodeServerReady) return true;
  if (!isNativeCapacitorApp()) return false;
  const boot = startMobileNodeDiscovery();
  const timeout = new Promise<boolean>(resolve => setTimeout(() => resolve(mobileNodeServerReady), maxWaitMs));
  return Promise.race([boot, timeout]);
}

function buildBackendOfflineResponse(apiPath: string, backendUrl: string, err?: any): Response {
  const detail = err?.message ? ` (${err.message})` : '';
  return new Response(
    JSON.stringify({
      error: `Unable to reach dedicated backend server at ${backendUrl}${detail}.`,
      offline: true,
      backendUrl,
      path: apiPath,
    }),
    {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    }
  );
}

/**
 * Smart fetch wrapper for `/api/*` calls:
 * - If a dedicated self-hosted backend (`pineapple_remote_server_url` or `VITE_API_BASE_URL`) is configured,
 *   routes `/api/*` exclusively to that server and surfaces clean 503 offline responses on auth/mutations when unreachable.
 * - On Web with Express (`npm run dev` or `node dist/server.mjs`), requests go to same-origin Express normally.
 * - On Capacitor Android APK without a dedicated remote URL, routes to the embedded Node.js server (`http://127.0.0.1:3000`).
 */
export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const originalFetch = getNativeFetch();
  const rawUrl =
    typeof input === 'string'
      ? input
      : input instanceof URL
      ? input.toString()
      : input.url;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const isApiCall =
    rawUrl.startsWith('/api/') ||
    (Boolean(origin) && rawUrl.startsWith(origin + '/api/'));

  if (!isApiCall) {
    return originalFetch(input, init);
  }

  const apiPath = rawUrl.startsWith('/api/') ? rawUrl : rawUrl.slice(origin.length);
  const method = (init?.method || (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET') || 'GET').toUpperCase();
  const isAuthOrMutation =
    apiPath.startsWith('/api/owner-auth') ||
    method !== 'GET';

  // 1. Dedicated self-hosted backend (runtime override or VITE_API_BASE_URL)
  const dedicatedRemoteUrl = getDedicatedRemoteBackendUrl();
  if (dedicatedRemoteUrl) {
    try {
      const res = await originalFetch(`${dedicatedRemoteUrl}${apiPath}`, init);
      if (connectivityState.status !== 'online' || connectivityState.backendUrl !== dedicatedRemoteUrl) {
        emitConnectivityState({ status: 'online', lastCheckedAt: Date.now(), lastError: null });
      }
      return res;
    } catch (err: any) {
      emitConnectivityState({
        status: 'offline',
        lastCheckedAt: Date.now(),
        lastError: err?.message || 'Dedicated backend server is unreachable.',
      });
      if (isAuthOrMutation || isNativeCapacitorApp() || !isStandaloneLocalRuntime()) {
        return buildBackendOfflineResponse(apiPath, dedicatedRemoteUrl, err);
      }
      return handleEmbeddedApiRequest(apiPath, init);
    }
  }

  // 2. Capacitor Android APK embedded Node.js Express server (http://127.0.0.1:3000)
  if (isNativeCapacitorApp()) {
    if (!isPreferEmbeddedMode()) {
      const waitMs = getMobileNodeWaitBudgetMs({
        method,
        isAuthOrMutation,
        mobileNodeStage,
        mobileNodeReady: mobileNodeServerReady,
      });
      const nodeUp = mobileNodeServerReady
        ? true
        : waitMs > 0
        ? await waitForMobileNodeBriefly(waitMs)
        : false;
      if (nodeUp) {
        const useTimeout = !isLongLivedApiPath(apiPath);
        const executeLoopback = async (): Promise<Response> => {
          if (!useTimeout || typeof AbortController === 'undefined') {
            return originalFetch(`${activeMobileNodeUrl}${apiPath}`, init);
          }
          const reqController = new AbortController();
          const callerSignal = init?.signal;
          const onCallerAbort = () => reqController.abort();
          if (callerSignal) {
            if (callerSignal.aborted) {
              reqController.abort();
            } else {
              callerSignal.addEventListener('abort', onCallerAbort, { once: true });
            }
          }
          const reqTimer = setTimeout(() => reqController.abort(), MOBILE_NODE_API_REQUEST_TIMEOUT_MS);
          try {
            return await originalFetch(`${activeMobileNodeUrl}${apiPath}`, {
              ...init,
              signal: reqController.signal,
            });
          } finally {
            clearTimeout(reqTimer);
            if (callerSignal) {
              callerSignal.removeEventListener('abort', onCallerAbort);
            }
          }
        };

        try {
          const res = await executeLoopback();
          if (connectivityState.status !== 'online') {
            emitConnectivityState({ status: 'online', lastCheckedAt: Date.now(), lastError: null });
          }
          return res;
        } catch (err: any) {
          const callerAborted = Boolean(init?.signal?.aborted);
          if (
            shouldRetryMobileNodeFetch({
              method,
              apiPath,
              error: err,
              callerAborted,
            })
          ) {
            try {
              await new Promise(resolve => setTimeout(resolve, 250));
              const retryRes = await executeLoopback();
              emitConnectivityState({ status: 'online', lastCheckedAt: Date.now(), lastError: null });
              return retryRes;
            } catch {
              mobileNodeServerReady = false;
              mobileNodeBootPromise = null;
              void startMobileNodeDiscovery();
            }
          } else if (callerAborted) {
            throw err;
          } else {
            mobileNodeServerReady = false;
            mobileNodeBootPromise = null;
            void startMobileNodeDiscovery();
          }
        }
      }
    }
    return handleEmbeddedApiRequest(apiPath, init);
  }

  // 3. Explicit Embedded Local Server mode or static-only offline runtime
  if (isPreferEmbeddedMode() || isStandaloneLocalRuntime() || detectedNoBackendServer) {
    return handleEmbeddedApiRequest(apiPath, init);
  }

  // 4. Standard Web / Node unified server mode
  try {
    const res = await originalFetch(input, init);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (res.status === 404 && ct.includes('text/html')) {
      detectedNoBackendServer = true;
      return handleEmbeddedApiRequest(apiPath, init);
    }
    if (connectivityState.status !== 'online') {
      emitConnectivityState({ status: 'online', lastCheckedAt: Date.now(), lastError: null });
    }
    return res;
  } catch (err: any) {
    if (isAuthOrMutation) {
      emitConnectivityState({
        status: 'offline',
        lastCheckedAt: Date.now(),
        lastError: err?.message || 'Backend server unreachable.',
      });
      return buildBackendOfflineResponse(apiPath, resolveDisplayBackendUrl() || 'same-origin', err);
    }
    detectedNoBackendServer = true;
    return handleEmbeddedApiRequest(apiPath, init);
  }
}

/**
 * Initializes the local server runtime.
 * - On Capacitor Android APK: connects to the dedicated self-hosted backend (if configured)
 *   or starts the embedded Node.js Express server running inside the app on 127.0.0.1:3000.
 * - Never mutates `window.fetch` on standard web environments where `window.fetch` may be getter-only.
 */
export function installEmbeddedLocalServer() {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  getNativeFetch();

  if (!isStandaloneLocalRuntime()) {
    return;
  }

  // Boot/discover the in-APK Node.js Express server (when no dedicated remote URL overrides it)
  if (isNativeCapacitorApp() && !getDedicatedRemoteBackendUrl() && !isPreferEmbeddedMode()) {
    void startMobileNodeDiscovery();
  }
  void ensureSeedLoaded();

  try {
    const desc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (!desc || desc.writable) {
      window.fetch = apiFetch;
    } else if (desc.configurable) {
      Object.defineProperty(window, 'fetch', {
        value: apiFetch,
        writable: true,
        configurable: true,
      });
    }
  } catch {
    // Fallback: api.ts and direct callers use apiFetch without needing window.fetch mutation
  }
}
