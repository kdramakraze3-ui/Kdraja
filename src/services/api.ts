import {
  NormalizedMedia,
  NormalizedMediaStub,
  SeasonInfo,
  TrackingRecord,
  WatchHistoryEntry,
  CustomList,
  Profile,
  NuvioAccountStatus,
  ProviderSettings,
  WatchStatus,
  UserAccount,
  ContinueWatchingItem,
  RecommendationItem,
  MediaImagesResponse,
  TraktStatusResponse,
  SimklStatusResponse,
  InstalledAddon,
  AddonManifest,
  AddonStreamItem,
  MdbListEnrichment,
  AnimeSeasonMapping,
  MovieCollection,
  PersonDetails,
  TrailerInfo,
  CommunityReview,
  AiringScheduleItem,
  UniverseTimeline,
  AnimeCalendarData,
  LiveRankingResponse,
  DailyDigestData,
  LinkHistoryItem,
  LinkInspectionResult,
  TorrentStatusResponse,
  TrendingSpotlightPayload,
  DynamicEventSummary,
  OwnerAuthStatus
} from '../types/index.js';
import {
  buildPosterFromPattern,
  getPosterOrientation,
  getPosterUrlPattern,
  hasCustomPosterUrlPattern
} from '../utils/posterPattern.js';
import { buildStremioExtraSegment } from '../utils/asianHubCatalogs.js';
import { apiFetch } from './embeddedLocalServer.js';

const fetch = apiFetch;
const TOKEN_KEY = 'pineapple_auth_token';
const LOCAL_ADDONS_KEY = 'pineapple_installed_addons_client';

const STREAM_CACHE_TTL_MS = 5 * 60 * 1000;
const STREAM_SESSION_STORAGE_PREFIX = 'pineapple_streams_v1:';
const memoryStreamCache = new Map<string, { items: AddonStreamItem[]; expiry: number }>();
const inFlightStreamResolveMap = new Map<string, Promise<AddonStreamItem[]>>();

function buildStreamResolveCacheKey(
  type: string,
  id: string,
  season?: number,
  episode?: number,
  audio?: string
): string {
  const normType = type === 'series' ? 'tv' : String(type || 'movie').toLowerCase();
  const normId = String(id || '').trim().toLowerCase();
  const normSeason = normType === 'tv' ? (season && season > 0 ? season : 1) : 1;
  const normEp = normType === 'tv' ? (episode && episode > 0 ? episode : 1) : 1;
  const normAudio = (audio || '').trim().toLowerCase();
  return `${normType}:${normId}:${normSeason}:${normEp}:${normAudio}`;
}

function unwrapClientProxyUrl(raw: string, depth = 0): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || depth >= 3) return trimmed;
  if (
    trimmed.startsWith('/api/proxy/stream?') ||
    trimmed.startsWith('/api/proxy/transmux?') ||
    trimmed.startsWith('/api/proxy/transmux-hls/') ||
    trimmed.startsWith('/api/proxy/hls?')
  ) {
    try {
      const qIdx = trimmed.indexOf('?');
      if (qIdx >= 0) {
        const sp = new URLSearchParams(trimmed.slice(qIdx + 1));
        const inner = sp.get('url');
        if (inner) return unwrapClientProxyUrl(inner, depth + 1);
      }
    } catch {}
  }
  return trimmed;
}

export function getStreamItemExpiryMs(raw: string): number | null {
  try {
    const target = unwrapClientProxyUrl(raw);
    if (!target || !/^https?:\/\//i.test(target)) return null;
    const parsed = new URL(target);
    const amzDate = parsed.searchParams.get('X-Amz-Date');
    const amzExpires = parsed.searchParams.get('X-Amz-Expires');
    if (amzDate && amzExpires) {
      const m = amzDate.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
      const expSec = parseInt(amzExpires, 10);
      if (m && Number.isFinite(expSec) && expSec > 0) {
        return (
          Date.UTC(
            Number(m[1]),
            Number(m[2]) - 1,
            Number(m[3]),
            Number(m[4]),
            Number(m[5]),
            Number(m[6])
          ) +
          expSec * 1000
        );
      }
    }
    const expiresParam = parsed.searchParams.get('expires') || parsed.searchParams.get('expire') || parsed.searchParams.get('exp');
    if (expiresParam) {
      const expVal = parseInt(expiresParam, 10);
      if (Number.isFinite(expVal) && expVal > 0) {
        return expVal > 1e12 ? expVal : expVal * 1000;
      }
    }
  } catch {}
  return null;
}

function getEarliestClientStreamExpiryMs(items: AddonStreamItem[]): number | null {
  let earliest: number | null = null;
  for (const item of items) {
    const urls = [item.url, item.directUrl, item.embedUrl, (item as any).proxyUrl].filter(Boolean) as string[];
    for (const raw of urls) {
      const exp = getStreamItemExpiryMs(raw);
      if (exp !== null && (earliest === null || exp < earliest)) {
        earliest = exp;
      }
    }
  }
  return earliest;
}

export function areStreamItemsExpired(items: AddonStreamItem[], bufferMs = 120_000): boolean {
  const earliest = getEarliestClientStreamExpiryMs(items);
  return earliest !== null && Date.now() >= earliest - bufferMs;
}

function filterNonExpiredStreamItems(items: AddonStreamItem[], bufferMs = 60_000): AddonStreamItem[] {
  const now = Date.now();
  return items.filter(item => {
    const urls = [item.url, item.directUrl, item.embedUrl, (item as any).proxyUrl].filter(Boolean) as string[];
    for (const raw of urls) {
      const exp = getStreamItemExpiryMs(raw);
      if (exp !== null && now >= exp - bufferMs) return false;
    }
    return true;
  });
}

function readCachedStreamsEntry(cacheKey: string): AddonStreamItem[] | null {
  const now = Date.now();
  const mem = memoryStreamCache.get(cacheKey);
  if (mem && mem.expiry > now && mem.items.length > 0) {
    if (!areStreamItemsExpired(mem.items)) {
      return filterNonExpiredStreamItems(mem.items);
    }
    memoryStreamCache.delete(cacheKey);
  }
  if (typeof window !== 'undefined' && typeof sessionStorage !== 'undefined') {
    try {
      const raw = sessionStorage.getItem(`${STREAM_SESSION_STORAGE_PREFIX}${cacheKey}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { items?: AddonStreamItem[]; expiry?: number };
        if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0 && typeof parsed.expiry === 'number' && parsed.expiry > now) {
          if (!areStreamItemsExpired(parsed.items)) {
            const cleanItems = filterNonExpiredStreamItems(parsed.items);
            if (cleanItems.length > 0) {
              memoryStreamCache.set(cacheKey, { items: cleanItems, expiry: parsed.expiry });
              return cleanItems;
            }
          }
        }
        sessionStorage.removeItem(`${STREAM_SESSION_STORAGE_PREFIX}${cacheKey}`);
      }
    } catch {}
  }
  return null;
}

function writeCachedStreamsEntry(cacheKey: string, items: AddonStreamItem[]): void {
  if (!Array.isArray(items) || items.length === 0 || areStreamItemsExpired(items)) return;
  const earliest = getEarliestClientStreamExpiryMs(items);
  const expiry =
    earliest !== null
      ? Math.min(Date.now() + STREAM_CACHE_TTL_MS, earliest - 120_000)
      : Date.now() + STREAM_CACHE_TTL_MS;
  if (expiry <= Date.now() + 5_000) return;
  const entry = { items, expiry };
  memoryStreamCache.set(cacheKey, entry);
  if (typeof window !== 'undefined' && typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.setItem(`${STREAM_SESSION_STORAGE_PREFIX}${cacheKey}`, JSON.stringify(entry));
    } catch {
      // ignore sessionStorage quota errors
    }
  }
}

function convertStremioUrl(inputUrl: string): string {
  if (!inputUrl) return '';
  let clean = inputUrl.trim();
  if (clean.toLowerCase().startsWith('stremio://')) {
    clean = 'https://' + clean.slice(10);
  }
  return clean;
}

function getClientInstalledAddons(): InstalledAddon[] {
  try {
    const raw = localStorage.getItem(LOCAL_ADDONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [
    {
      id: 'app.xperience.3ad60bbe-80cd-49e5-849b-50d7eb5fba8d',
      manifestUrl: 'https://xperience-app.com/manifest/3ad60bbe-80cd-49e5-849b-50d7eb5fba8d/eyJhbGciOiJIUzI1NiJ9.eyJwaWQiOiIzYWQ2MGJiZS04MGNkLTQ5ZTUtODQ5Yi01MGQ3ZWI1ZmJhOGQiLCJraWQiOiIyOGQzZWUwMS0wNWQ3LTRjNDItODBiMi0wMmIzOGEwYTNiOGMiLCJzY29wZSI6Im1hbmlmZXN0Iiwic3ViIjoiZWE3ZmEzNmUtZGE4NC00NWMyLWI5YmMtNDVhYmE3ODU3NDgxIiwiaWF0IjowfQ.5xiFtU6wQC29CcKlNjt1yi-_Hi8IxrqbyM51D9RcPVw/manifest.json',
      enabled: true,
      installedAt: new Date().toISOString(),
      manifest: {
        id: 'app.xperience.3ad60bbe-80cd-49e5-849b-50d7eb5fba8d',
        name: 'Xperience',
        version: '0.1.1798786151471',
        description: '"apple eniP": custom movie & series catalogs built with Xperience.',
        resources: ['catalog', 'meta', 'subtitles', 'player'],
        types: ['movie', 'series']
      }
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
        types: ['movie', 'series']
      }
    }
  ];
}

function saveClientInstalledAddons(addons: InstalledAddon[]) {
  try {
    localStorage.setItem(LOCAL_ADDONS_KEY, JSON.stringify(addons));
  } catch {}
}

// In-memory Owner Access Token (held strictly in JS memory; never persisted to localStorage or sessionStorage)
let memoryOwnerAccessToken: string | null = null;

export function getOwnerAuthHeader(): Record<string, string> {
  if (memoryOwnerAccessToken) {
    return { Authorization: `Bearer ${memoryOwnerAccessToken}` };
  }
  return {};
}

export function setMemoryOwnerToken(token: string | null) {
  memoryOwnerAccessToken = token;
}

export function getMemoryOwnerToken(): string | null {
  return memoryOwnerAccessToken;
}

export function clearOwnerSession() {
  memoryOwnerAccessToken = null;
  apiResponseCache.clear();
}

function getAuthHeader(): Record<string, string> {
  if (memoryOwnerAccessToken) {
    return { Authorization: `Bearer ${memoryOwnerAccessToken}` };
  }
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    return { Authorization: `Bearer ${token}` };
  }
  return {};
}

const apiResponseCache = new Map<string, { data: any; expiresAt: number }>();
const apiInFlightRequests = new Map<string, Promise<any>>();

if (typeof window !== 'undefined') {
  window.addEventListener('pineapple-mobile-node-ready', () => {
    apiResponseCache.clear();
  });
}

async function cachedApiCall<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
  forceRefresh: boolean = false
): Promise<T> {
  if (!forceRefresh) {
    const cached = apiResponseCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }
    const existingFlight = apiInFlightRequests.get(key);
    if (existingFlight) {
      return existingFlight as Promise<T>;
    }
  }

  const run = fetcher()
    .then(data => {
      if (apiResponseCache.size > 300) {
        const oldest = apiResponseCache.keys().next().value;
        if (oldest) apiResponseCache.delete(oldest);
      }
      apiResponseCache.set(key, { data, expiresAt: Date.now() + ttlMs });
      return data;
    })
    .finally(() => {
      apiInFlightRequests.delete(key);
    });

  apiInFlightRequests.set(key, run);
  return run;
}

export const api = {
  // --- Owner ID & Password Vault Auth ---
  async getOwnerAuthStatus(): Promise<OwnerAuthStatus> {
    const res = await fetch('/api/owner-auth/status', {
      credentials: 'same-origin',
      headers: getOwnerAuthHeader()
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        configured: true,
        setupRequired: false,
        authenticated: false,
        mode: 'claimed',
        ownerId: null,
        offline: Boolean(data?.offline || res.status === 503),
        error: data?.error || `Backend unavailable (${res.status})`,
        backendUrl: data?.backendUrl
      };
    }
    return data;
  },

  async setupOwner(ownerId: string, password: string): Promise<{
    ok: boolean;
    status: number;
    token?: string;
    ownerId?: string;
    error?: string;
  }> {
    const res = await fetch('/api/owner-auth/setup', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerId, password })
    });
    const json = await res.json();
    if (res.ok && json.token) {
      setMemoryOwnerToken(json.token);
    }
    return json;
  },

  async loginOwner(ownerId: string, password: string): Promise<{
    ok: boolean;
    status: number;
    token?: string;
    ownerId?: string;
    error?: string;
  }> {
    const res = await fetch('/api/owner-auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerId, password })
    });
    const json = await res.json();
    if (res.ok && json.token) {
      setMemoryOwnerToken(json.token);
    }
    return json;
  },

  async logoutOwner(): Promise<{ success: boolean }> {
    try {
      await fetch('/api/owner-auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: getOwnerAuthHeader()
      });
    } catch {}
    clearOwnerSession();
    return { success: true };
  },

  async changeOwnerPassword(currentPassword: string, newOwnerId: string, newPassword: string): Promise<{
    ok: boolean;
    status: number;
    token?: string;
    ownerId?: string;
    error?: string;
  }> {
    const res = await fetch('/api/owner-auth/change-password', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify({ currentPassword, newOwnerId, newPassword })
    });
    const json = await res.json();
    if (res.ok && json.token) {
      setMemoryOwnerToken(json.token);
    }
    return json;
  },

  async resetOwnerPassword(newOwnerId: string, newPassword: string): Promise<{
    ok: boolean;
    status?: number;
    token?: string;
    ownerId?: string;
    error?: string;
    message?: string;
  }> {
    const res = await fetch('/api/owner-auth/reset-password', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newOwnerId, newPassword })
    });
    const json = await res.json();
    if (res.ok && json.token) {
      setMemoryOwnerToken(json.token);
    }
    return json;
  },

  // --- Token Management ---
  saveToken(token: string) {
    localStorage.setItem(TOKEN_KEY, token);
  },
  removeToken() {
    localStorage.removeItem(TOKEN_KEY);
  },
  getToken() {
    return localStorage.getItem(TOKEN_KEY);
  },

  // --- Health & Subsystems ---
  async getHealth() {
    const res = await fetch('/api/health');
    return res.json();
  },

  // --- User Authentication ---
  async register(data: { email: string; password: string; name?: string }): Promise<{ success: boolean; user: UserAccount; token: string }> {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Registration failed');
    if (json.token) api.saveToken(json.token);
    return json;
  },

  async login(data: { email: string; password: string }): Promise<{ success: boolean; user: UserAccount; token: string }> {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Login failed');
    if (json.token) api.saveToken(json.token);
    return json;
  },

  async getMe(): Promise<{ authenticated: boolean; user: UserAccount | null }> {
    const res = await fetch('/api/auth/me', {
      headers: getAuthHeader()
    });
    return res.json();
  },

  async logout(): Promise<void> {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: getAuthHeader()
    });
    api.removeToken();
  },

  async loginWithSupabase(data: { email: string; password: string; supabaseUrl?: string; anonKey?: string }): Promise<{
    success: boolean;
    user?: any;
    message?: string;
    accessToken?: string;
  }> {
    const res = await fetch('/api/auth/supabase-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Supabase login failed');
    return json;
  },

  async loginWithGoogle(data?: {
    email?: string;
    name?: string;
    avatar?: string;
    googleId?: string;
    credential?: string;
  }): Promise<{ success: boolean; user: UserAccount; token: string; message?: string }> {
    const res = await fetch('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data || {})
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Google login failed');
    if (json.token) api.saveToken(json.token);
    return json;
  },

  // --- Profiles ---
  async getProfiles(): Promise<{ profiles: Profile[]; currentProfile: Profile }> {
    const res = await fetch('/api/auth/profiles');
    return res.json();
  },

  async switchProfile(
    profileId: string,
    pin?: string
  ): Promise<{ success: boolean; currentProfile?: Profile; error?: string; pinRequired?: boolean }> {
    const res = await fetch('/api/auth/profiles/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(pin !== undefined ? { profileId, pin } : { profileId })
    });
    return res.json();
  },

  async createProfile(data: { name: string; avatar: string; isKids?: boolean; pin?: string }): Promise<{ success: boolean; profile?: Profile; error?: string }> {
    const res = await fetch('/api/auth/profiles/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(data)
    });
    return res.json();
  },

  async updateProfile(data: {
    profileId: string;
    name?: string;
    avatar?: string;
    isKids?: boolean;
    pin?: string | null;
  }): Promise<{ success: boolean; profile?: Profile; profiles?: Profile[]; currentProfile?: Profile; error?: string }> {
    const res = await fetch('/api/auth/profiles/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
      body: JSON.stringify(data)
    });
    return res.json();
  },

  // --- Personalized Recommendations (Hybrid Seed + Genre + Hidden Gems + Optional AI) ---
  async getRecommendations(options?: {
    mediaType?: 'all' | 'movie' | 'tv';
    mood?: 'all' | 'because_you_watched' | 'hidden_gems' | 'acclaimed' | 'recent';
    genre?: string;
    refresh?: boolean;
    excludeIds?: string[];
    catalogsOnly?: boolean;
  }): Promise<{
    recommendations: RecommendationItem[];
    sections?: Array<{
      id: string;
      title: string;
      subtitle: string;
      items: RecommendationItem[];
      catalogRef?: { type: 'movie' | 'series'; catalogId: string };
    }>;
    tasteProfile: {
      topGenres: { genre: string; score: number }[];
      topSeeds: string[];
      totalAnalyzed: number;
      aiCuratorNote?: string;
    };
  }> {
    try {
      const q = new URLSearchParams();
      if (options?.mediaType && options.mediaType !== 'all') q.set('mediaType', options.mediaType);
      if (options?.mood && options.mood !== 'all') q.set('mood', options.mood);
      if (options?.genre) q.set('genre', options.genre);
      if (options?.refresh) q.set('refresh', '1');
      if (options?.catalogsOnly) q.set('catalogsOnly', '1');
      if (options?.excludeIds && options.excludeIds.length > 0) {
        q.set('exclude', options.excludeIds.slice(0, 40).join(','));
      }
      const queryStr = q.toString();
      const res = await fetch(`/api/recommendations${queryStr ? `?${queryStr}` : ''}`);
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.recommendations)) {
          return data;
        }
      }
    } catch {}

    return {
      recommendations: [],
      sections: [],
      tasteProfile: { topGenres: [], topSeeds: [], totalAnalyzed: 0 }
    };
  },

  async getMoreLikeThis(
    mediaId: string,
    mediaType?: 'movie' | 'tv',
    profileId?: string
  ): Promise<{
    items: RecommendationItem[];
    seedTitle?: string;
    sourceTier: 'simkl' | 'tmdb';
  }> {
    try {
      const q = new URLSearchParams();
      if (mediaType) q.set('mediaType', mediaType);
      if (profileId) q.set('profileId', profileId);
      const qs = q.toString();
      const res = await fetch(`/api/recommendations/more-like-this/${encodeURIComponent(mediaId)}${qs ? `?${qs}` : ''}`);
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.items)) {
          return data;
        }
      }
    } catch {}
    return { items: [], sourceTier: 'simkl' };
  },

  // --- Continue Watching ---
  async getContinueWatching(): Promise<ContinueWatchingItem[]> {
    const res = await fetch('/api/continue-watching', {
      headers: getOwnerAuthHeader()
    });
    return res.json();
  },

  async getContinueWatchingItem(mediaId: string, mediaType?: 'movie' | 'tv'): Promise<TrackingRecord | null> {
    const query = mediaType ? `?mediaType=${encodeURIComponent(mediaType)}` : '';
    const res = await fetch(`/api/continue-watching/item/${encodeURIComponent(mediaId)}${query}`, {
      headers: getOwnerAuthHeader()
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.item || null;
  },

  async updateProgress(
    params: {
      mediaId: string;
      mediaType?: 'movie' | 'tv';
      title?: string;
      posterUrl?: string;
      backdropUrl?: string;
      stillUrl?: string;
      year?: number;
      genres?: string[];
      progressPercent: number;
      playbackSeconds?: number;
      totalDurationSeconds?: number;
      season?: number;
      episode?: number;
      episodeTitle?: string;
      completedEpisode?: boolean;
    },
    options?: { keepalive?: boolean }
  ) {
    const res = await fetch('/api/continue-watching/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify(params),
      keepalive: Boolean(options?.keepalive)
    });
    return res.json();
  },

  async removeFromContinueWatching(mediaId: string): Promise<{ success: boolean; continueWatching: ContinueWatchingItem[] }> {
    const res = await fetch(`/api/continue-watching/${encodeURIComponent(mediaId)}`, {
      method: 'DELETE',
      headers: getOwnerAuthHeader()
    });
    return res.json();
  },

  async advanceContinueWatchingEpisode(params: {
    mediaId: string;
    season?: number;
    episode?: number;
    mode?: 'episode' | 'catch_up_latest';
    title?: string;
    posterUrl?: string;
    backdropUrl?: string;
  }): Promise<{
    success: boolean;
    caughtUp: boolean;
    nextEpisode?: { seasonNumber: number; episodeNumber: number; title: string; stillUrl?: string; airDate?: string } | null;
    continueWatching: ContinueWatchingItem[];
  }> {
    const res = await fetch('/api/continue-watching/advance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify(params)
    });
    return res.json();
  },

  // --- TMDB Discovery ---
  async getTrending(type: 'all' | 'movie' | 'tv' = 'all', time: 'day' | 'week' = 'day', page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/tmdb/trending?type=${type}&time=${time}&page=${page}`);
    return res.json();
  },

  async getPopular(type: 'movie' | 'tv', page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/tmdb/popular?type=${type}&page=${page}`);
    return res.json();
  },

  async getTopRated(type: 'movie' | 'tv', page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/tmdb/top-rated?type=${type}&page=${page}`);
    return res.json();
  },

  async getUpcoming(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/tmdb/upcoming?page=${page}`);
    return res.json();
  },

  async getTopAnimeSeries(): Promise<NormalizedMediaStub[]> {
    const res = await fetch('/api/media/top-anime-series');
    return res.json();
  },

  async getTopAnimeMovies(): Promise<NormalizedMediaStub[]> {
    const res = await fetch('/api/media/top-anime-movies');
    return res.json();
  },

  async getTopMovies(): Promise<NormalizedMediaStub[]> {
    const res = await fetch('/api/media/top-movies');
    return res.json();
  },

  async getTopMoviePirated(refresh: boolean = false): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/top-movie-pirated${refresh ? '?refresh=true' : ''}`);
    return res.json();
  },

  async getNowPlayingTheaters(page: number = 1): Promise<NormalizedMediaStub[]> {
    const qs = page > 1 ? `?page=${page}` : '';
    const res = await fetch(`/api/media/now-playing-theaters${qs}`);
    return res.json();
  },

  async getMoviesPageRow(rowId: string, page: number = 1): Promise<{ items: NormalizedMediaStub[]; page: number; hasMore: boolean }> {
    const res = await fetch(`/api/pages/movies/row/${encodeURIComponent(rowId)}?page=${page}`);
    if (!res.ok) return { items: [], page, hasMore: false };
    const data = await res.json();
    const items = Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [];
    return {
      items,
      page: Number(data?.page || page),
      hasMore: typeof data?.hasMore === 'boolean' ? data.hasMore : items.length >= 12
    };
  },

  async getSeriesPageRow(rowId: string, page: number = 1): Promise<{ items: NormalizedMediaStub[]; page: number; hasMore: boolean }> {
    const res = await fetch(`/api/pages/series/row/${encodeURIComponent(rowId)}?page=${page}`);
    if (!res.ok) return { items: [], page, hasMore: false };
    const data = await res.json();
    const items = Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [];
    return {
      items,
      page: Number(data?.page || page),
      hasMore: typeof data?.hasMore === 'boolean' ? data.hasMore : items.length >= 12
    };
  },

  // --- Beta v3: Live Airing Schedule & Episode Countdowns ---
  async getAiringSchedule(month?: string, refresh = false): Promise<AiringScheduleItem[]> {
    const params = new URLSearchParams();
    if (month) params.set('month', month);
    if (refresh) params.set('refresh', '1');
    const qs = params.toString();
    const res = await fetch(`/api/schedule/airing${qs ? `?${qs}` : ''}`);
    if (!res.ok) return [];
    return res.json();
  },

  async exportForkBackup(): Promise<Record<string, any>> {
    const res = await fetch('/api/fork/export');
    if (!res.ok) throw new Error('Failed to export fork backup.');
    return res.json();
  },

  async importForkBackup(payload: Record<string, any>): Promise<{ success: boolean; importedTracking?: number; reorderedAddons?: boolean; error?: string }> {
    const res = await apiFetch('/api/fork/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, error: data?.error || 'Import failed.' };
    return data;
  },

  // --- Beta v3: Universe Watch Order & Chronology ---
  async getUniverseTimeline(id: number): Promise<UniverseTimeline | null> {
    const res = await fetch(`/api/tmdb/universe/${id}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data.timeline || null;
  },

  // --- Live 24h Rolling Categories (Updates with source revalidation) ---
  async getLiveTop10Series(refresh: boolean = false): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/live/top-10-series${refresh ? '?refresh=true' : ''}`);
    return res.json();
  },

  async getLiveTop10Movies(refresh: boolean = false): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/live/top-10-movies${refresh ? '?refresh=true' : ''}`);
    return res.json();
  },

  async getLiveTop10Anime(refresh: boolean = false): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/live/top-10-anime${refresh ? '?refresh=true' : ''}`);
    return res.json();
  },

  async getTop10Ranking(category: 'series' | 'movies' | 'anime', refresh: boolean = false): Promise<LiveRankingResponse> {
    const res = await fetch(`/api/rankings/top10/${category}${refresh ? '?refresh=true' : ''}`);
    return res.json();
  },

  // --- Dedicated Real Anime Calendar (TVmaze + Fribb Anime Index) ---
  async getAnimeCalendar(refresh: boolean = false): Promise<AnimeCalendarData> {
    const res = await fetch(`/api/anime-calendar${refresh ? '?refresh=true' : ''}`);
    return res.json();
  },

  // --- Popular & Categorized Content (Infinite Scroll Support) ---
  async getPopularMovies(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/popular-movies?page=${page}`);
    return res.json();
  },

  async getPopularSeries(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/popular-series?page=${page}`);
    return res.json();
  },

  async getKDramaRecent(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/kdrama-recent?page=${page}`);
    return res.json();
  },

  async getKDramaTrending(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/kdrama-trending?page=${page}`);
    return res.json();
  },

  async getKDramaTopRated(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/kdrama-top-rated?page=${page}`);
    return res.json();
  },

  // --- Dedicated Anime Lists (Popular, Recent, Top - Series & Movies) ---
  async getAnimePopular(page: number = 1, type: 'all' | 'series' | 'movie' | 'tv' = 'all'): Promise<NormalizedMediaStub[]> {
    const resolvedType = type === 'series' ? 'tv' : type;
    const res = await fetch(`/api/anime/popular?type=${resolvedType}&page=${page}`);
    return res.json();
  },

  async getAnimeRecent(page: number = 1, type: 'all' | 'series' | 'movie' | 'tv' = 'all'): Promise<NormalizedMediaStub[]> {
    const resolvedType = type === 'series' ? 'tv' : type;
    const res = await fetch(`/api/anime/recent?type=${resolvedType}&page=${page}`);
    return res.json();
  },

  async getAnimeTop(page: number = 1, type: 'all' | 'series' | 'movie' | 'tv' = 'all'): Promise<NormalizedMediaStub[]> {
    const resolvedType = type === 'series' ? 'tv' : type;
    const res = await fetch(`/api/anime/top?type=${resolvedType}&page=${page}`);
    return res.json();
  },

  async getAnimeAiring(refresh: boolean = false): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/anime/airing${refresh ? '?refresh=true' : ''}`);
    if (!res.ok) throw new Error('Failed to load airing anime');
    return res.json();
  },

  async getAnimeGenre(genre: string, refresh: boolean = false): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/anime/genre/${encodeURIComponent(genre)}${refresh ? '?refresh=true' : ''}`);
    if (!res.ok) throw new Error(`Failed to load ${genre} anime`);
    return res.json();
  },

  async getAnimeRows(includeGenres: boolean = true, refresh: boolean = false): Promise<{
    rows: Array<{
      rowKey: string;
      title: string;
      source: string;
      url: string;
      items: NormalizedMediaStub[];
      fetchedAt: string;
      cached: boolean;
    }>;
  }> {
    const res = await fetch(`/api/anime/rows?genres=${includeGenres}&refresh=${refresh}`);
    if (!res.ok) throw new Error('Failed to load anime rows');
    return res.json();
  },

  // --- Dedicated K-Drama Lists (Popular, Recent, Top - Series & Movies) ---
  async getKDramaPopularList(page: number = 1, type: 'all' | 'series' | 'movie' | 'tv' = 'all'): Promise<NormalizedMediaStub[]> {
    const resolvedType = type === 'series' ? 'tv' : type;
    const res = await fetch(`/api/kdrama/popular?type=${resolvedType}&page=${page}`);
    return res.json();
  },

  async getKDramaRecentList(page: number = 1, type: 'all' | 'series' | 'movie' | 'tv' = 'all'): Promise<NormalizedMediaStub[]> {
    const resolvedType = type === 'series' ? 'tv' : type;
    const res = await fetch(`/api/kdrama/recent?type=${resolvedType}&page=${page}`);
    return res.json();
  },

  async getKDramaTopList(page: number = 1, type: 'all' | 'series' | 'movie' | 'tv' = 'all'): Promise<NormalizedMediaStub[]> {
    const resolvedType = type === 'series' ? 'tv' : type;
    const res = await fetch(`/api/kdrama/top?type=${resolvedType}&page=${page}`);
    return res.json();
  },

  async getKDramaGenre(genre: string, page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/kdrama/genre/${encodeURIComponent(genre)}?page=${page}`);
    return res.json();
  },

  // --- Dedicated Movies & Series Lists ---
  async getMoviesPopularList(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/movies/popular?page=${page}`);
    return res.json();
  },

  async getMoviesRecentList(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/movies/recent?page=${page}`);
    return res.json();
  },

  async getMoviesTopList(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/movies/top?page=${page}`);
    return res.json();
  },

  async getSeriesPopularList(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/series/popular?page=${page}`);
    return res.json();
  },

  async getSeriesRecentList(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/series/recent?page=${page}`);
    return res.json();
  },

  async getSeriesTopList(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/series/top?page=${page}`);
    return res.json();
  },

  // --- Selective Evergreen Long-Lasting Genres ---
  async getEvergreenSciFi(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/evergreen/scifi?page=${page}`);
    return res.json();
  },

  async getEvergreenThrillers(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/evergreen/thriller?page=${page}`);
    return res.json();
  },

  async getEvergreenFantasy(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/evergreen/fantasy?page=${page}`);
    return res.json();
  },

  async getEvergreenCrime(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/evergreen/crime?page=${page}`);
    return res.json();
  },

  async getEvergreenComedy(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/evergreen/comedy?page=${page}`);
    return res.json();
  },

  async getLiveNewMovies(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/live/new-movies?page=${page}`);
    return res.json();
  },

  async getLiveNewSeries(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/live/new-series?page=${page}`);
    return res.json();
  },

  async getLiveNewAnime(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/live/new-anime?page=${page}`);
    return res.json();
  },

  async getLiveDigitalReleases(page: number = 1): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/live/digital-releases?page=${page}`);
    return res.json();
  },

  // --- Movie Franchise Collection (Prequels & Sequels) ---
  async getMovieCollection(collectionId: number, currentMovieId?: number): Promise<MovieCollection | null> {
    const query = currentMovieId ? `?currentMovieId=${currentMovieId}` : '';
    const res = await fetch(`/api/tmdb/movie/${collectionId}/collection${query}`);
    if (!res.ok) return null;
    return res.json();
  },

  // --- Person Details & Filmography (Chronological Latest to Oldest) ---
  async getPersonDetails(personId: number): Promise<PersonDetails | null> {
    const res = await fetch(`/api/tmdb/person/${personId}`);
    if (!res.ok) return null;
    return res.json();
  },

  // --- Official Video Trailer Resolver (Streailer-first with TMDB fallback & TV seasonal trailers/recaps) ---
  async getTrailer(
    mediaType: 'movie' | 'tv',
    id: number,
    options?: { season?: number; strict?: boolean; imdbId?: string }
  ): Promise<TrailerInfo | null> {
    const params = new URLSearchParams();
    if (mediaType === 'tv' && typeof options?.season === 'number' && options.season >= 0) {
      params.set('season', String(options.season));
    }
    if (options?.strict) {
      params.set('strict', '1');
    }
    if (options?.imdbId && /^tt\d+$/i.test(options.imdbId.trim())) {
      params.set('imdbId', options.imdbId.trim());
    }
    const qs = params.toString();
    const res = await fetch(`/api/tmdb/${mediaType}/${id}/trailer${qs ? `?${qs}` : ''}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data?.key ? (data as TrailerInfo) : null;
  },

  async getStreailerVideos(
    mediaType: 'movie' | 'tv',
    id: string | number,
    options?: { season?: number; imdbId?: string }
  ): Promise<{
    trailer: TrailerInfo | null;
    recap: TrailerInfo['recap'];
    recaps: NonNullable<TrailerInfo['recaps']>;
    addonName?: string;
    showRecap?: boolean;
    disabled?: boolean;
  } | null> {
    const params = new URLSearchParams();
    if (mediaType === 'tv' && typeof options?.season === 'number' && options.season >= 0) {
      params.set('season', String(options.season));
    }
    if (options?.imdbId && /^tt\d+$/i.test(options.imdbId.trim())) {
      params.set('imdbId', options.imdbId.trim());
    }
    const qs = params.toString();
    const res = await fetch(`/api/streailer/${mediaType}/${encodeURIComponent(String(id))}/videos${qs ? `?${qs}` : ''}`);
    if (!res.ok) return null;
    return res.json();
  },

  // --- One-Time Iconic Moment Video Matcher (completed TV series & released movies, or explicit manual click) ---
  async getIconicSeasonMoment(params: {
    tmdbId: number;
    seasonNumber: number;
    title: string;
    mediaId?: string;
    imdbId?: string;
    seasonName?: string;
    year?: number;
    status?: string;
    manual?: boolean;
  }): Promise<{
    videoId: string;
    title: string;
    channelName?: string;
    durationText?: string;
    durationSeconds?: number;
    quote?: string;
    character?: string;
    episodeNumber?: number;
    episodeTitle?: string;
    seasonNumber: number;
    mediaType?: 'tv' | 'movie';
    source: 'quote-clip' | 'scene-search';
  } | null> {
    if (!params.tmdbId || params.tmdbId <= 0 || !params.title.trim()) return null;
    const qs = new URLSearchParams();
    qs.set('title', params.title.trim());
    if (params.mediaId) qs.set('mediaId', params.mediaId);
    if (params.imdbId) qs.set('imdbId', params.imdbId);
    if (params.seasonName) qs.set('seasonName', params.seasonName);
    if (params.year) qs.set('year', String(params.year));
    if (params.status) qs.set('status', params.status);
    if (params.manual) qs.set('manual', '1');
    const res = await fetch(
      `/api/tv/${encodeURIComponent(String(params.tmdbId))}/season/${encodeURIComponent(String(params.seasonNumber))}/iconic-moment?${qs.toString()}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data?.moment && typeof data.moment.videoId === 'string' ? data.moment : null;
  },

  async getIconicMovieMoment(params: {
    tmdbId: number;
    title: string;
    mediaId?: string;
    imdbId?: string;
    year?: number;
    status?: string;
    releaseDate?: string;
    manual?: boolean;
  }): Promise<{
    videoId: string;
    title: string;
    channelName?: string;
    durationText?: string;
    durationSeconds?: number;
    quote?: string;
    character?: string;
    seasonNumber: number;
    mediaType?: 'tv' | 'movie';
    source: 'quote-clip' | 'scene-search';
  } | null> {
    if (!params.tmdbId || params.tmdbId <= 0 || !params.title.trim()) return null;
    const qs = new URLSearchParams();
    qs.set('title', params.title.trim());
    if (params.mediaId) qs.set('mediaId', params.mediaId);
    if (params.imdbId) qs.set('imdbId', params.imdbId);
    if (params.year) qs.set('year', String(params.year));
    if (params.status) qs.set('status', params.status);
    if (params.releaseDate) qs.set('releaseDate', params.releaseDate);
    if (params.manual) qs.set('manual', '1');
    const res = await fetch(
      `/api/movie/${encodeURIComponent(String(params.tmdbId))}/iconic-moment?${qs.toString()}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data?.moment && typeof data.moment.videoId === 'string' ? data.moment : null;
  },

  // --- Community Sentiment (Reddit & Google Discussions) ---
  async getCommunityReviews(mediaType: 'movie' | 'tv', id: number, title?: string, year?: number): Promise<CommunityReview[]> {
    const params = new URLSearchParams();
    if (title) params.append('title', title);
    if (year) params.append('year', String(year));
    const res = await fetch(`/api/media/${mediaType}/${id}/community-reviews?${params.toString()}`);
    if (!res.ok) return [];
    return res.json();
  },

  // --- Addon Catalogs (Pictorium / Cinemeta / BetterPosters) ---
  async getAddonCatalog(addonId: string, type: string, catalogId: string, skip: number = 0): Promise<any[]> {
    const res = await fetch(`/api/addons/catalog/${encodeURIComponent(addonId)}/${encodeURIComponent(type)}/${encodeURIComponent(catalogId)}?skip=${skip}`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.items || [];
  },

  async getBetterPostersCatalog(type: string, catalogId: string, skip: number = 0): Promise<NormalizedMediaStub[]> {
    const res = await fetch(`/api/media/betterposters/catalog/${encodeURIComponent(type)}/${encodeURIComponent(catalogId)}?skip=${skip}`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.items || [];
  },

  async getLiveSummary(): Promise<{ lastRefreshed: string; refreshCycle: string; timeWindow: string; liveStatus: string }> {
    const res = await fetch('/api/media/live/summary');
    return res.json();
  },

  async getMediaImages(mediaType: 'movie' | 'tv', id: number): Promise<MediaImagesResponse> {
    const res = await fetch(`/api/tmdb/images/${mediaType}/${id}`);
    if (!res.ok) throw new Error('Failed to load media images');
    return res.json();
  },

  async search(query: string, page: number = 1): Promise<{ results: NormalizedMediaStub[]; totalResults: number }> {
    const res = await fetch(`/api/tmdb/search?q=${encodeURIComponent(query)}&page=${page}`);
    return res.json();
  },

  async getDetails(mediaType: 'movie' | 'tv', id: string | number): Promise<NormalizedMedia> {
    const res = await fetch(`/api/tmdb/details/${mediaType}/${encodeURIComponent(String(id))}`);
    if (!res.ok) throw new Error('Failed to load title details');
    return res.json();
  },

  async getMediaEditorial(params: {
    mediaId: string;
    imdbId?: string;
    title: string;
    mediaType: 'movie' | 'tv';
    overview?: string;
    forceRefreshSection?: 'tagline' | 'observation' | 'season' | 'character' | 'all';
    targetSeasonNumber?: number;
    targetCharacterName?: string;
  }): Promise<{
    key: string;
    mediaType: 'movie' | 'tv';
    title: string;
    status: 'ready' | 'unavailable';
    tagline: string;
    observation?: string;
    synopsis: string;
    seasons: Array<{
      seasonNumber: number;
      name: string;
      tagline: string;
      overview: string;
      posterUrl?: string;
    }>;
    characters: Array<{
      name: string;
      actor?: string;
      imageUrl?: string;
      insight: string;
    }>;
    generatedAt: string;
  }> {
    const q = new URLSearchParams();
    q.set('mediaId', params.mediaId);
    if (params.imdbId) q.set('imdbId', params.imdbId);
    q.set('title', params.title);
    q.set('mediaType', params.mediaType);
    if (params.overview) q.set('overview', params.overview);
    if (params.forceRefreshSection) q.set('forceRefreshSection', params.forceRefreshSection);
    if (params.targetSeasonNumber !== undefined) q.set('targetSeasonNumber', String(params.targetSeasonNumber));
    if (params.targetCharacterName) q.set('targetCharacterName', params.targetCharacterName);

    const res = await fetch(`/api/media/editorial?${q.toString()}`);
    if (!res.ok) throw new Error('Failed to load editorial content');
    return res.json();
  },

  async getSeason(seriesId: string | number, seasonNumber: number): Promise<SeasonInfo> {
    const res = await fetch(`/api/tmdb/tv/${encodeURIComponent(String(seriesId))}/season/${seasonNumber}`);
    if (!res.ok) throw new Error('Failed to load season details');
    return res.json();
  },

  async getDebugRanking(refresh: boolean = false): Promise<{
    windowDate: string;
    tvmazeAiringShowCount: number;
    tvmazeImdbMatchedCount: number;
    tvmazeAnimeMatchedCount: number;
    totalSeasonTitleViolations: number;
    rows: Array<{
      rowKey: string;
      label: string;
      mode: 'popular' | 'recent' | 'top' | 'search';
      updatedAt: string;
      totalItems: number;
      boostedCount: number;
      seasonFlagCount: number;
      items: Array<{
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
      }>;
    }>;
  }> {
    const res = await fetch(`/api/debug/ranking${refresh ? '?refresh=true' : ''}`);
    if (!res.ok) throw new Error('Failed to load ranking debug report');
    return res.json();
  },

  async getMdbListQuota(refresh: boolean = false): Promise<import('../types/brands.js').MdbListQuotaStatus> {
    const res = await fetch(`/api/mdblist/quota${refresh ? '?refresh=true' : ''}`);
    if (!res.ok) throw new Error('Failed to load MDBList quota status');
    return res.json();
  },

  async searchMdbListPublicLists(params: {
    q?: string;
    brandId?: string;
    mediaType?: 'movie' | 'tv';
    rowType?: 'popular' | 'top' | 'recent';
  }): Promise<{
    results: import('../types/brands.js').MdbListPublicListInfo[];
    suggestedId: number | null;
    url: string;
    httpStatus: number;
    remainingRequests: number | null;
    error?: string;
  }> {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.brandId) qs.set('brandId', params.brandId);
    if (params.mediaType) qs.set('mediaType', params.mediaType);
    if (params.rowType) qs.set('rowType', params.rowType);
    const res = await fetch(`/api/mdblist/lists/search?${qs.toString()}`);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || `MDBList search failed (${res.status})`);
    }
    return body;
  },

  async getBrandListsConfig(): Promise<{ mappings: import('../types/brands.js').BrandListRowMapping[] }> {
    const res = await fetch('/api/brand-lists');
    if (!res.ok) throw new Error('Failed to load brand list configuration');
    return res.json();
  },

  async saveBrandListConfig(payload: {
    brandId: string;
    mediaType: 'movie' | 'tv';
    rowType: 'popular' | 'top' | 'recent';
    listIdentifier: string;
    listId?: number;
    listName?: string;
    userName?: string;
    slug?: string;
    mediaKind?: 'movie' | 'show' | 'mixed';
    itemsCount?: number;
    likes?: number;
    updatedAt?: string;
  }): Promise<{ mapping: import('../types/brands.js').BrandListRowMapping }> {
    const res = await fetch('/api/brand-lists', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'Failed to save brand list mapping');
    }
    return body;
  },

  async deleteBrandListConfig(
    brandId: string,
    mediaType: 'movie' | 'tv',
    rowType: 'popular' | 'top' | 'recent'
  ): Promise<{ success: boolean }> {
    const res = await fetch(
      `/api/brand-lists/${encodeURIComponent(brandId)}/${mediaType}/${rowType}`,
      { method: 'DELETE' }
    );
    if (!res.ok) throw new Error('Failed to clear brand list mapping');
    return res.json();
  },

  async autoSelectBrandLists(params?: {
    brandId?: string;
    resetManual?: boolean;
  }): Promise<{
    mappings: import('../types/brands.js').BrandListRowMapping[];
    audits: any[];
    remainingRequests: number | null;
  }> {
    const res = await fetch('/api/brand-lists/auto-select', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params || {})
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'Failed to run MDBList auto-selection');
    }
    return body;
  },

  async resetBrandListToAuto(params: {
    brandId: string;
    mediaType: 'movie' | 'tv';
    rowType: 'popular' | 'top' | 'recent';
  }): Promise<{
    mapping: import('../types/brands.js').BrandListRowMapping | null;
    audit: any;
    error?: string;
    mappings: import('../types/brands.js').BrandListRowMapping[];
  }> {
    const res = await fetch('/api/brand-lists/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'Failed to reset row to auto selection');
    }
    return body;
  },

  async testAllCatalogs(refresh: boolean = false): Promise<import('../types/brands.js').CatalogProofResponse> {
    const res = await fetch('/api/debug/test-all-catalogs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh })
    });
    if (!res.ok) throw new Error('Failed to run Test all catalogs');
    return res.json();
  },

  async getEpisodeWindowDetails(params: {
    seriesId?: string;
    seriesTitle?: string;
    seasonNumber: number;
    episodeNumber: number;
    episodeTitle?: string;
    overview?: string;
    stillUrl?: string;
  }): Promise<{
    seriesTitle: string;
    seriesId: string;
    seasonNumber: number;
    episodeNumber: number;
    episodeCode: string;
    episodeTitle: string;
    synopsis: string;
    stillUrl: string;
    airDate: string;
    runtime: number;
    voteAverage: number;
    directors: string[];
    writers: string[];
    source: string;
    thematicTags: string[];
    directorNote?: string;
    specialFact?: string;
    trivia?: string;
    episodeReviews?: any[];
    metadataAuthority?: 'tvdb' | 'tmdb' | 'xperience';
    tvdbId?: number;
    tvdbEpisodeNumber?: number;
    tvdbSeasonId?: number;
    authorityBadge?: string;
  }> {
    const query = new URLSearchParams({
      seriesId: params.seriesId || '',
      seriesTitle: params.seriesTitle || '',
      seasonNumber: String(params.seasonNumber),
      episodeNumber: String(params.episodeNumber),
      episodeTitle: params.episodeTitle || '',
      overview: params.overview || '',
      stillUrl: params.stillUrl || ''
    });
    const res = await fetch(`/api/media/episode-window-details?${query.toString()}`);
    if (!res.ok) throw new Error('Failed to load episode window details');
    return res.json();
  },

  async getTvdbSeries(tvdbId: number): Promise<any> {
    const res = await fetch(`/api/tvdb/series/${tvdbId}`);
    if (!res.ok) throw new Error('Failed to load TVDB series');
    return res.json();
  },

  async getTvdbSeason(tvdbId: number, seasonNumber: number): Promise<SeasonInfo> {
    const res = await fetch(`/api/tvdb/series/${tvdbId}/season/${seasonNumber}`);
    if (!res.ok) throw new Error('Failed to load TVDB season');
    return res.json();
  },

  // --- Nuvio Account Connection ---
  async getNuvioStatus(forceRefresh: boolean = false): Promise<NuvioAccountStatus> {
    return cachedApiCall(
      'nuvio:status',
      45 * 1000,
      async () => {
        const res = await fetch('/api/nuvio/status', {
          headers: getOwnerAuthHeader()
        });
        return res.json();
      },
      forceRefresh
    );
  },

  async connectNuvio(credentials: { apiUrl?: string; accessToken: string; email?: string }) {
    const res = await fetch('/api/nuvio/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify(credentials)
    });
    apiResponseCache.delete('nuvio:status');
    return res.json();
  },

  async disconnectNuvio() {
    const res = await fetch('/api/nuvio/disconnect', {
      method: 'POST',
      headers: getOwnerAuthHeader()
    });
    apiResponseCache.delete('nuvio:status');
    return res.json();
  },

  async syncNuvioHistory(): Promise<{ success: boolean; message: string; importedCount: number; error?: string }> {
    const res = await fetch('/api/nuvio/sync', {
      method: 'POST',
      headers: getOwnerAuthHeader()
    });
    apiResponseCache.delete('nuvio:status');
    return res.json();
  },

  // --- Real Trakt Sync & Account Integration ---
  async getTraktStatus(): Promise<TraktStatusResponse> {
    const res = await fetch('/api/trakt/status', {
      headers: getOwnerAuthHeader()
    });
    return res.json();
  },

  async testTraktConnection(credentials: { username?: string; accessToken?: string; clientId?: string }): Promise<{
    success: boolean;
    username?: string;
    error?: string;
  }> {
    const res = await fetch('/api/trakt/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify(credentials)
    });
    return res.json();
  },

  async connectTrakt(credentials: { username?: string; accessToken?: string; clientId?: string }): Promise<{
    success: boolean;
    username?: string;
    message?: string;
    error?: string;
  }> {
    const res = await fetch('/api/trakt/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify(credentials)
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Trakt connection failed');
    return json;
  },

  async disconnectTrakt(): Promise<{ success: boolean; message: string }> {
    const res = await fetch('/api/trakt/disconnect', {
      method: 'POST',
      headers: getOwnerAuthHeader()
    });
    return res.json();
  },

  async syncTrakt(): Promise<{
    success: boolean;
    importedHistory: number;
    importedWatchlist: number;
    totalSynced: number;
    username: string;
    lastSyncedAt: string;
    error?: string;
  }> {
    const res = await fetch('/api/trakt/sync', {
      method: 'POST',
      headers: getOwnerAuthHeader()
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Trakt sync failed');
    return json;
  },

  async exportTrakt(): Promise<{ exportedAt: string; movies: any[]; shows: any[] }> {
    const res = await fetch('/api/trakt/export', {
      headers: getOwnerAuthHeader()
    });
    return res.json();
  },

  async connectAllServices(username?: string, token?: string): Promise<{ success: boolean; message: string; username?: string }> {
    const res = await fetch('/api/sync/connect-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify({ username, token })
    });
    return res.json();
  },

  // --- Tracking (Trakt Alternative) ---
  async getTracking(params?: { status?: string; mediaType?: string; favorite?: boolean }): Promise<TrackingRecord[]> {
    const query = new URLSearchParams();
    if (params?.status) query.append('status', params.status);
    if (params?.mediaType) query.append('mediaType', params.mediaType);
    if (params?.favorite) query.append('favorite', 'true');
    const res = await fetch(`/api/tracking?${query.toString()}`, {
      headers: getOwnerAuthHeader()
    });
    return res.json();
  },

  async getTrackingItem(mediaId: string, mediaType?: 'movie' | 'tv'): Promise<TrackingRecord | null> {
    const query = mediaType ? `?mediaType=${encodeURIComponent(mediaType)}` : '';
    const res = await fetch(`/api/tracking/${encodeURIComponent(mediaId)}${query}`, {
      headers: getOwnerAuthHeader()
    });
    if (!res.ok) return null;
    return res.json();
  },

  async saveTracking(record: Partial<TrackingRecord> & { mediaId: string; mediaType: 'movie' | 'tv'; title: string }) {
    const res = await fetch('/api/tracking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify(record)
    });
    return res.json();
  },

  async deleteTracking(mediaId: string) {
    const res = await fetch(`/api/tracking/${encodeURIComponent(mediaId)}`, {
      method: 'DELETE',
      headers: getOwnerAuthHeader()
    });
    return res.json();
  },

  async quickAction(data: {
    mediaId: string;
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite' | 'set-status';
    status?: WatchStatus;
    mediaType?: 'movie' | 'tv';
    title?: string;
    posterUrl?: string;
    backdropUrl?: string;
    year?: number;
    genres?: string[];
  }): Promise<{ success: boolean; status?: WatchStatus; favorite?: boolean; tracking: TrackingRecord }> {
    const res = await fetch('/api/tracking/quick-action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify(data)
    });
    return res.json();
  },

  // --- Watch History ---
  async getWatchHistory(params?: {
    mediaType?: string;
    source?: string;
    search?: string;
    seriesId?: string;
  }): Promise<WatchHistoryEntry[]> {
    const query = new URLSearchParams();
    if (params?.mediaType) query.append('mediaType', params.mediaType);
    if (params?.source) query.append('source', params.source);
    if (params?.search) query.append('search', params.search);
    if (params?.seriesId) query.append('seriesId', params.seriesId);
    const res = await fetch(`/api/history?${query.toString()}`, {
      headers: getOwnerAuthHeader()
    });
    return res.json();
  },

  async logWatch(entry: {
    mediaId: string;
    title: string;
    mediaType?: 'movie' | 'tv' | 'episode';
    seasonNumber?: number;
    episodeNumber?: number;
    episodeTitle?: string;
    progress?: number;
    durationMinutes?: number;
    posterUrl?: string;
    backdropUrl?: string;
    stillUrl?: string;
  }) {
    const res = await fetch('/api/history/log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify(entry)
    });
    return res.json();
  },

  async scrobble(event: {
    mediaId: string;
    title: string;
    mediaType?: string;
    seasonNumber?: number;
    episodeNumber?: number;
    progress?: number;
    action?: 'start' | 'pause' | 'stop' | 'watching';
    clientTokens?: {
      trakt?: string;
      simkl?: string;
      wetrakr?: string;
      bingecat?: string;
      bingecatClientId?: string;
      bingecatProfileId?: string;
    };
  }) {
    const res = await fetch('/api/scrobble', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify(event)
    });
    return res.json();
  },

  async deleteHistoryEntry(id: string) {
    const res = await fetch(`/api/history/${id}`, {
      method: 'DELETE',
      headers: getOwnerAuthHeader()
    });
    return res.json();
  },

  // --- Custom Lists ---
  async getLists(): Promise<CustomList[]> {
    const res = await fetch('/api/lists', {
      headers: getOwnerAuthHeader()
    });
    return res.json();
  },

  async createList(data: { name: string; description?: string; icon?: string }): Promise<{ success: boolean; list: CustomList }> {
    const res = await fetch('/api/lists/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify(data)
    });
    return res.json();
  },

  async toggleListItem(listId: string, mediaId: string): Promise<{ inList: boolean; list: CustomList }> {
    const res = await fetch(`/api/lists/${listId}/toggle-item`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify({ mediaId })
    });
    return res.json();
  },

  // --- Settings ---
  async getSettings(): Promise<ProviderSettings> {
    const res = await fetch('/api/settings', {
      headers: getOwnerAuthHeader()
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch settings (${res.status})`);
    }
    return res.json();
  },

  async updateSettings(settings: Partial<ProviderSettings>) {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify(settings)
    });
    return res.json();
  },

  async getContentRegionStats() {
    const res = await fetch('/api/debug/content-regions');
    return res.json();
  },

  // --- Export & Import ---
  async exportBackup() {
    const res = await fetch('/api/backup/export', {
      headers: getOwnerAuthHeader()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to export backup');
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nuvio_companion_backup_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },

  async importBackup(data: any, mode: 'merge' | 'replace' = 'merge') {
    const res = await fetch('/api/backup/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify({ data, mode })
    });
    return res.json();
  },

  // --- Simkl Integration ---
  async getSimklStatus(): Promise<SimklStatusResponse> {
    const res = await fetch('/api/simkl/status', {
      headers: getOwnerAuthHeader()
    });
    return res.json();
  },

  async getSimklPin(): Promise<{ userCode: string; verificationUrl: string; expiresIn: number }> {
    const res = await fetch('/api/simkl/pin', {
      headers: getOwnerAuthHeader()
    });
    return res.json();
  },

  async checkSimklPin(userCode: string): Promise<{ success: boolean; message: string; username?: string }> {
    const res = await fetch('/api/simkl/check-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify({ userCode })
    });
    return res.json();
  },

  async connectSimklDirect(tokenOrUsername: string): Promise<{ success: boolean; message: string; username?: string }> {
    const res = await fetch('/api/simkl/connect-direct', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify({ tokenOrUsername })
    });
    return res.json();
  },

  async quickConnectSimkl(username: string = 'Yuvraj Bondhare'): Promise<{ success: boolean; message: string; username?: string }> {
    const res = await fetch('/api/simkl/quick-connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify({ username })
    });
    return res.json();
  },

  async syncSimkl(): Promise<{ success: boolean; message: string; syncedCount: number }> {
    const res = await fetch('/api/simkl/sync', {
      method: 'POST',
      headers: getOwnerAuthHeader()
    });
    return res.json();
  },

  async disconnectSimkl(): Promise<{ success: boolean; message: string }> {
    const res = await fetch('/api/simkl/disconnect', {
      method: 'POST',
      headers: getOwnerAuthHeader()
    });
    return res.json();
  },

  // --- Community Addons (GitHub Compatible & Android Client Fallback) ---
  async getInstalledAddons(): Promise<InstalledAddon[]> {
    try {
      const res = await fetch('/api/addons');
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = await res.json();
        if (Array.isArray(data)) return data;
      }
    } catch {}
    return getClientInstalledAddons();
  },

  async installAddon(
    manifestInput: string | AddonManifest,
    options?: { urlMode?: 'dynamic' | 'permanent' }
  ): Promise<{ success: boolean; addon?: InstalledAddon; error?: string; notice?: string }> {
    let manifestUrl = '';
    let manifestObj: AddonManifest | null = null;

    if (typeof manifestInput === 'string') {
      manifestUrl = convertStremioUrl(manifestInput);
    } else {
      manifestObj = manifestInput;
      manifestUrl = convertStremioUrl((manifestInput as any).manifestUrl || `custom://${manifestInput.id}/manifest.json`);
    }

    // Try server first
    try {
      const payload = typeof manifestInput === 'string'
        ? { manifestUrl, ...(options?.urlMode ? { urlMode: options.urlMode } : {}) }
        : { manifest: manifestInput, manifestUrl, ...(options?.urlMode ? { urlMode: options.urlMode } : {}) };

      const res = await fetch('/api/addons/install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
        body: JSON.stringify(payload)
      });
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const json = await res.json();
        if (res.ok && json.success) {
          if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('pineapple-addons-updated'));
          return json;
        }
        if (!res.ok && res.status >= 400 && res.status < 500 && json?.error) {
          return { success: false, error: json.error };
        }
      }
    } catch {}

    // Client-side fallback: fetch manifest directly from client
    try {
      if (!manifestObj && manifestUrl) {
        const mRes = await fetch(manifestUrl);
        const mType = mRes.headers.get('content-type') || '';
        if (mRes.ok && (mType.includes('json') || manifestUrl.endsWith('.json') || manifestUrl.includes('manifest.json'))) {
          manifestObj = await mRes.json();
        }
      }

      if (!manifestObj) {
        return { success: false, error: 'Failed to fetch or parse add-on manifest JSON from URL.' };
      }

      const installedList = getClientInstalledAddons();
      const newAddon: InstalledAddon = {
        id: manifestObj.id || `addon-${Date.now()}`,
        manifestUrl,
        enabled: true,
        installedAt: new Date().toISOString(),
        manifest: manifestObj
      };

      const idx = installedList.findIndex(a => a.id === newAddon.id || a.manifestUrl === manifestUrl);
      if (idx >= 0) {
        installedList[idx] = newAddon;
      } else {
        installedList.push(newAddon);
      }
      saveClientInstalledAddons(installedList);
      return { success: true, addon: newAddon };
    } catch (e: any) {
      return { success: false, error: e?.message || 'Failed to install add-on client-side.' };
    }
  },

  async renewDynamicAddon(
    id: string,
    manifestUrl: string,
    urlMode: 'dynamic' | 'permanent' = 'dynamic'
  ): Promise<{ success: boolean; addon?: InstalledAddon; error?: string; notice?: string }> {
    try {
      const res = await fetch(`/api/addons/${encodeURIComponent(id)}/renew-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
        body: JSON.stringify({ manifestUrl, urlMode })
      });
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const json = await res.json();
        if (res.ok && json.success) {
          if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('pineapple-addons-updated'));
          return json;
        }
        return { success: false, error: json?.error || `Failed to save URL (HTTP ${res.status})` };
      }
      return { success: false, error: `Failed to save URL (HTTP ${res.status})` };
    } catch (e: any) {
      return { success: false, error: e?.message || 'Network error while saving dynamic addon URL.' };
    }
  },

  async toggleAddon(id: string, enabled: boolean): Promise<{ success: boolean }> {
    const res = await fetch(`/api/addons/${id}/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify({ enabled })
    });
    const data = await res.json();
    if (data?.success && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pineapple-addons-updated'));
    }
    return data;
  },

  async uninstallAddon(id: string): Promise<{ success: boolean }> {
    const res = await fetch(`/api/addons/${id}`, {
      method: 'DELETE',
      headers: getOwnerAuthHeader()
    });
    const data = await res.json();
    if (data?.success && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pineapple-addons-updated'));
    }
    return data;
  },

  async resetAddons(): Promise<{ success: boolean; addons: InstalledAddon[] }> {
    const res = await fetch('/api/addons/reset', {
      method: 'POST',
      headers: getOwnerAuthHeader()
    });
    const data = await res.json();
    if (data?.success && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pineapple-addons-updated'));
    }
    return data;
  },

  async reorderAddons(orderedIds: string[]): Promise<{ success: boolean; addons?: InstalledAddon[]; error?: string }> {
    const res = await fetch('/api/addons/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify({ orderedIds })
    });
    return res.json();
  },

  async getAddon(id: string): Promise<InstalledAddon | null> {
    const res = await fetch(`/api/addons/${id}`);
    if (!res.ok) return null;
    return res.json();
  },

  getCachedAddonStreams(
    type: string,
    id: string,
    season?: number,
    episode?: number,
    audio?: string
  ): AddonStreamItem[] | null {
    const key = buildStreamResolveCacheKey(type, id, season, episode, audio);
    return readCachedStreamsEntry(key);
  },

  async resolveAddonStreams(
    type: string,
    id: string,
    season?: number,
    episode?: number,
    title?: string,
    tmdbId?: number,
    tvdbId?: number,
    imdbId?: string,
    audio?: string,
    options?: { forceRefresh?: boolean }
  ): Promise<AddonStreamItem[]> {
    const forceRefresh = Boolean(options?.forceRefresh);
    const cacheKey = buildStreamResolveCacheKey(type, id, season, episode, audio);

    if (forceRefresh) {
      memoryStreamCache.delete(cacheKey);
      if (typeof window !== 'undefined' && typeof sessionStorage !== 'undefined') {
        try {
          sessionStorage.removeItem(`${STREAM_SESSION_STORAGE_PREFIX}${cacheKey}`);
        } catch {}
      }
    } else {
      const cached = readCachedStreamsEntry(cacheKey);
      if (cached) return cached;

      const inFlight = inFlightStreamResolveMap.get(cacheKey);
      if (inFlight) return inFlight;
    }

    const requestPromise = (async (): Promise<AddonStreamItem[]> => {
      try {
        const params = new URLSearchParams();
        if (season !== undefined) params.set('season', season.toString());
        if (episode !== undefined) params.set('episode', episode.toString());
        if (title) params.set('title', title);
        if (tmdbId !== undefined) params.set('tmdbId', tmdbId.toString());
        if (tvdbId !== undefined) params.set('tvdbId', tvdbId.toString());
        if (imdbId) params.set('imdbId', imdbId);
        if (audio) params.set('audio', audio);
        if (forceRefresh) {
          params.set('refresh', '1');
          params.set('_t', String(Date.now()));
        }
        const query = params.toString() ? `?${params.toString()}` : '';
        const res = await fetch(`/api/addons/streams/${type}/${id}${query}`, { cache: 'no-store' });
        if (!res.ok) {
          console.warn(`[API] Failed to fetch streams for ${type}/${id}:`, res.status);
          return [];
        }
        const data = await res.json();
        const rawItems = Array.isArray(data) ? data : [];
        const items = filterNonExpiredStreamItems(rawItems);
        if (items.length > 0) {
          writeCachedStreamsEntry(cacheKey, items);
        }
        return items;
      } catch (err) {
        console.warn('[API] resolveAddonStreams error:', err);
        return [];
      } finally {
        inFlightStreamResolveMap.delete(cacheKey);
      }
    })();

    if (!forceRefresh) {
      inFlightStreamResolveMap.set(cacheKey, requestPromise);
    }
    return requestPromise;
  },

  async resolveAddonSubtitles(
    type: 'movie' | 'tv',
    id: string,
    season?: number,
    episode?: number,
    imdbId?: string,
    tmdbId?: number
  ): Promise<
    Array<{
      id: string;
      lang: string;
      langName: string;
      label: string;
      url: string;
      source: string;
      format: 'vtt' | 'srt';
      isHearingImpaired?: boolean;
    }>
  > {
    try {
      const params = new URLSearchParams();
      params.set('type', type);
      params.set('id', id);
      if (season !== undefined) params.set('season', String(season));
      if (episode !== undefined) params.set('episode', String(episode));
      if (imdbId) params.set('imdbId', imdbId);
      if (tmdbId !== undefined) params.set('tmdbId', String(tmdbId));
      const res = await fetch(`/api/addons/subtitles?${params.toString()}`);
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data?.subtitles) ? data.subtitles : [];
    } catch (err) {
      console.warn('[API] resolveAddonSubtitles error:', err);
      return [];
    }
  },

  async resolveIds(params: {
    id?: string;
    mediaType?: string;
    tmdbId?: number;
    tvdbId?: number;
    imdbId?: string;
    title?: string;
  }): Promise<{
    tmdbId: number;
    tvdbId?: number;
    imdbId?: string;
    mediaType: 'movie' | 'tv';
    title: string;
  }> {
    const query = new URLSearchParams();
    if (params.id) query.set('id', params.id);
    if (params.mediaType) query.set('mediaType', params.mediaType);
    if (params.tmdbId !== undefined) query.set('tmdbId', params.tmdbId.toString());
    if (params.tvdbId !== undefined) query.set('tvdbId', params.tvdbId.toString());
    if (params.imdbId) query.set('imdbId', params.imdbId);
    if (params.title) query.set('title', params.title);
    const res = await fetch(`/api/addons/resolve-ids?${query.toString()}`);
    return res.json();
  },

  // --- MDBList Extra Ratings & Themes ---
  async getMdbListEnrichment(
    type: string,
    id: number,
    imdbId?: string,
    title?: string,
    voteAverage?: number
  ): Promise<MdbListEnrichment> {
    const params = new URLSearchParams();
    if (imdbId) params.set('imdbId', imdbId);
    if (title) params.set('title', title);
    if (voteAverage) params.set('voteAverage', voteAverage.toString());
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`/api/mdblist/enrich/${type}/${id}${query}`);
    return res.json();
  },

  // --- Anime TVDB Multi-Seasonal Mapping ---
  async getAnimeSeasonalMapping(tmdbId: number, title?: string): Promise<{
    isAnime: boolean;
    tmdbId?: number;
    tvdbId?: number;
    imdbId?: string;
    canonicalTitle?: string;
    romajiTitle?: string;
    totalEpisodes?: number;
    defaultSeasonOrdering?: 'aired' | 'absolute' | 'dvd';
    arcs?: any[];
    mapping?: AnimeSeasonMapping;
  }> {
    const query = title ? `?title=${encodeURIComponent(title)}` : '';
    const res = await fetch(`/api/media/anime/seasonal-mapping/${tmdbId}${query}`);
    return res.json();
  },

  async getAnimeFillerInfo(tmdbId: number, season: number, episode: number): Promise<{
    tmdbId: number;
    season: number;
    episode: number;
    absoluteEpisode?: number;
    arcTitle?: string;
    status: 'manga_canon' | 'anime_canon' | 'mixed' | 'filler';
    label: string;
    description: string;
    canSkip: boolean;
  } | null> {
    try {
      const res = await fetch(`/api/media/anime/filler/${tmdbId}/${season}/${episode}`);
      if (!res.ok) {
        return null;
      }
      const data = await res.json();
      if (!data || data.error || !data.status) {
        return null;
      }
      return data;
    } catch {
      return null;
    }
  },

  // --- Addon Catalog Fetching (Pictorium, Cinemeta, Asian Drama, Stremio Discover) ---
  async fetchAddonCatalog(
    addonId: string,
    type: string,
    catalogId: string,
    skip: number = 0,
    genre: string = 'All',
    search?: string,
    extras?: Record<string, string>,
    requiredKeys?: string[]
  ): Promise<{ items: any[] }> {
    const effectiveGenre = genre && genre !== 'All' ? genre : extras?.genre;
    try {
      const params = new URLSearchParams({ skip: String(skip) });
      if (effectiveGenre) params.set('genre', effectiveGenre);
      if (search && search.trim()) params.set('search', search.trim());
      if (extras && Object.keys(extras).length > 0) {
        params.set('extras', JSON.stringify(extras));
      }
      if (requiredKeys && requiredKeys.length > 0) {
        params.set('required', requiredKeys.join(','));
      }
      const res = await fetch(
        `/api/addons/catalog/${encodeURIComponent(addonId)}/${encodeURIComponent(type)}/${encodeURIComponent(catalogId)}?${params.toString()}`
      );
      const cType = res.headers.get('content-type') || '';
      if (res.ok && cType.includes('application/json')) {
        const json = await res.json();
        if (json && Array.isArray(json.items)) return json;
      }
    } catch {}

    // Client-side fallback: fetch catalog directly from addon's manifest base URL
    try {
      const addons = getClientInstalledAddons();
      const found = addons.find(a => a.id === addonId || a.manifestUrl.includes(addonId));
      if (found && found.manifestUrl && found.manifestUrl.startsWith('http')) {
        const qIdx = found.manifestUrl.indexOf('?');
        const querySuffix = qIdx >= 0 ? found.manifestUrl.slice(qIdx) : '';
        const base = found.manifestUrl.replace(/\/manifest\.json.*$/i, '');
        const extraSegment = buildStremioExtraSegment({
          genre: effectiveGenre,
          skip,
          search,
          extras,
          requiredKeys
        });
        const catUrl = `${base}/catalog/${encodeURIComponent(type)}/${encodeURIComponent(catalogId)}${extraSegment}.json${querySuffix}`;
        const cRes = await fetch(catUrl);
        if (cRes.ok) {
          const data = await cRes.json();
          if (data && Array.isArray(data.metas)) {
            return { items: data.metas };
          }
        }
      }
    } catch {}

    return { items: [] };
  },

  // --- OTT Platforms & Live Streaming Catalogs ---
  async getOttPlatforms(): Promise<{
    platforms: Array<{
      id: string;
      brandId?: string;
      name: string;
      color: string;
      badgeColor: string;
      icon: string;
      description: string;
      types?: ('movie' | 'series')[];
      chips?: Array<{
        id: string;
        label: string;
        sub: string;
        movieSourceId?: string;
        tvSourceId?: string;
        forceType?: 'movie' | 'series';
      }>;
      rows?: Array<{
        id: string;
        title: string;
        mediaType: 'movie' | 'tv';
        provider: 'tmdb' | 'mdblist';
        badge?: string;
        subtitle?: string;
      }>;
      sourceCount?: number;
    }>;
  }> {
    const res = await fetch('/api/ott/platforms');
    return res.json();
  },

  async getOttCatalog(
    platform: string,
    type: 'movie' | 'series' = 'movie',
    skip: number = 0,
    filters?: { lang?: string; sub?: string; sourceId?: string }
  ): Promise<{
    platform: string;
    type: string;
    skip: number;
    items: any[];
  }> {
    const params = new URLSearchParams({
      platform,
      type,
      skip: String(skip)
    });
    if (filters?.lang && filters.lang !== 'all') params.set('lang', filters.lang);
    if (filters?.sub && filters.sub !== 'all') params.set('sub', filters.sub);
    if (filters?.sourceId) params.set('sourceId', filters.sourceId);
    const res = await fetch(`/api/ott/catalog?${params.toString()}`);
    return res.json();
  },

  // --- Dream OTT Flagship Lounge ---
  async getDreamOttHub(options?: {
    mediaType?: 'all' | 'movie' | 'tv';
    refresh?: boolean;
  }): Promise<{
    heroSlides: Array<{ media: NormalizedMediaStub; listLabel: string }>;
    platforms: Array<{
      id: string;
      brandId: string;
      name: string;
      icon: string;
      description: string;
      types: ('movie' | 'series')[];
    }>;
    vibes: Array<{ id: string; label: string; tagline: string }>;
    shelves: Array<{
      id: string;
      title: string;
      subtitle: string;
      vibe: string;
      mediaType: 'all' | 'movie' | 'tv';
      provider: string;
      items: NormalizedMediaStub[];
      hasMore: boolean;
    }>;
    manualShelves: Array<{
      id: string;
      title: string;
      subtitle: string;
      vibe: string;
      mediaType: 'all' | 'movie' | 'tv';
      provider: string;
      items: NormalizedMediaStub[];
      hasMore: boolean;
    }>;
    generatedAt: string;
  }> {
    const params = new URLSearchParams();
    if (options?.mediaType && options.mediaType !== 'all') params.set('mediaType', options.mediaType);
    if (options?.refresh) params.set('refresh', '1');
    const qs = params.toString();
    const res = await fetch(`/api/dream-ott${qs ? `?${qs}` : ''}`);
    if (!res.ok) throw new Error('Failed to load Dream OTT hub');
    return res.json();
  },

  async filterDreamOtt(options: {
    vibe?: string;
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
    const params = new URLSearchParams();
    if (options.vibe && options.vibe !== 'all') params.set('vibe', options.vibe);
    if (options.platform && options.platform !== 'all') params.set('platform', options.platform);
    if (options.mediaType && options.mediaType !== 'all') params.set('mediaType', options.mediaType);
    if (options.page && options.page > 1) params.set('page', String(options.page));
    if (options.query?.trim()) params.set('query', options.query.trim());
    const qs = params.toString();
    const res = await fetch(`/api/dream-ott/filter${qs ? `?${qs}` : ''}`);
    if (!res.ok) throw new Error('Failed to filter Dream OTT catalog');
    return res.json();
  },

  // --- Daily Digest ---
  async getDailyDigest(): Promise<DailyDigestData> {
    const res = await fetch('/api/ai/daily-digest', {
      headers: getAuthHeader()
    });
    if (!res.ok) {
      throw new Error(`Failed to load Daily Digest (${res.status})`);
    }
    return res.json();
  },

  // --- Universal Link Runner & Link Inspector ---
  async inspectLink(url: string): Promise<LinkInspectionResult> {
    const res = await fetch('/api/link/inspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Link inspection failed (${res.status})`);
    }
    return res.json();
  },

  // --- P2P Torrent Streaming ---
  async prepareTorrent(payload: {
    magnet?: string;
    infoHash?: string;
    fileIdx?: number;
    sources?: string[];
    title?: string;
    season?: number;
    episode?: number;
    filename?: string;
    waitMs?: number;
  }): Promise<TorrentStatusResponse> {
    const res = await fetch('/api/torrent/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok && !json?.infoHash) {
      throw new Error(json?.error || `Failed to prepare torrent (${res.status})`);
    }
    return json as TorrentStatusResponse;
  },

  async getTorrentStatus(infoHash: string): Promise<TorrentStatusResponse | null> {
    if (!infoHash) return null;
    const res = await fetch(`/api/torrent/status/${encodeURIComponent(infoHash)}`);
    if (!res.ok) return null;
    return res.json();
  },

  async stopTorrent(infoHash: string): Promise<{ ok: boolean }> {
    if (!infoHash) return { ok: true };
    const res = await fetch(`/api/torrent/${encodeURIComponent(infoHash)}`, {
      method: 'DELETE'
    });
    if (!res.ok) return { ok: false };
    return res.json();
  },

  async getLinkHistory(): Promise<LinkHistoryItem[]> {
    const res = await fetch('/api/links/history');
    if (!res.ok) return [];
    return res.json();
  },

  async logLinkPlayed(data: {
    url: string;
    title?: string;
    engine: string;
    contentType?: string;
    thumbnailUrl?: string;
    durationSeconds?: number;
    lastPositionSeconds?: number;
    isBookmarked?: boolean;
  }): Promise<{ success: boolean; item: LinkHistoryItem }> {
    const res = await fetch('/api/links/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return res.json();
  },

  async deleteLinkHistory(id: string): Promise<{ success: boolean }> {
    const res = await fetch(`/api/links/history/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    return res.json();
  },

  async toggleBookmarkLink(id: string): Promise<{ success: boolean; isBookmarked: boolean }> {
    const res = await fetch(`/api/links/history/${encodeURIComponent(id)}/bookmark`, {
      method: 'POST'
    });
    return res.json();
  },

  async clearLinkHistory(): Promise<{ success: boolean }> {
    const res = await fetch('/api/links/history/clear', {
      method: 'POST'
    });
    return res.json();
  },

  // --- Premium Brand Discovery System ---
  async getBrands(): Promise<{
    studios: any[];
    networks: any[];
    ott: any[];
    animeStudios: any[];
    kdramaStudios: any[];
  }> {
    const res = await fetch('/api/brands');
    if (!res.ok) throw new Error('Failed to load brands catalog');
    return res.json();
  },

  async getBrandHighlights(): Promise<{
    popularStudioMovies: NormalizedMediaStub[];
    popularNetworkShows: NormalizedMediaStub[];
    popularOttTitles: NormalizedMediaStub[];
  }> {
    const res = await fetch('/api/brands/highlights');
    if (!res.ok) throw new Error('Failed to load brand highlights');
    return res.json();
  },

  async getBrandMeta(brandId: string): Promise<import('../types/brands.js').BrandMetaResponse> {
    const res = await fetch(`/api/brand/${encodeURIComponent(brandId)}/meta`);
    if (!res.ok) throw new Error(`Failed to load brand metadata for ${brandId}`);
    return res.json();
  },

  async getBrandRow(
    brandId: string,
    mediaType: 'movie' | 'tv',
    rowType: 'popular' | 'top' | 'recent',
    refresh: boolean = false,
    page: number = 1
  ): Promise<import('../types/brands.js').BrandRowResponse> {
    const params = new URLSearchParams();
    if (refresh) params.set('refresh', 'true');
    if (page > 1) params.set('page', String(page));
    const qs = params.toString();
    const endpoint = `/api/brand/${encodeURIComponent(brandId)}/row/${mediaType}/${rowType}${qs ? `?${qs}` : ''}`;
    const res = await fetch(endpoint);
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.error || `Row fetch failed (${res.status})`);
    }
    const data = (await res.json()) as import('../types/brands.js').BrandRowResponse;
    return data;
  },

  async getBrandSpecialtyRow(
    brandId: string,
    rowId: string,
    refresh: boolean = false,
    page: number = 1
  ): Promise<import('../types/brands.js').BrandRowResponse> {
    const params = new URLSearchParams();
    if (refresh) params.set('refresh', 'true');
    if (page > 1) params.set('page', String(page));
    const qs = params.toString();
    const endpoint = `/api/brand/${encodeURIComponent(brandId)}/specialty/${encodeURIComponent(rowId)}${qs ? `?${qs}` : ''}`;
    const res = await fetch(endpoint);
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.error || `Specialty row fetch failed (${res.status})`);
    }
    return res.json();
  },

  async getBrandDiscovery(brandId: string, refresh: boolean = false): Promise<any> {
    const query = refresh ? '?refresh=true' : '';
    const res = await fetch(`/api/brand/${encodeURIComponent(brandId)}${query}`);
    if (!res.ok) throw new Error(`Failed to load brand discovery for ${brandId}`);
    return res.json();
  },

  // --- Expanded Genre & Anime Taxonomy ---
  async getGenres(): Promise<{
    mainstream: string[];
    anime: string[];
    all: string[];
    definitions: Array<{ id: string; name: string; category: string; animeFocused: boolean }>;
  }> {
    const res = await fetch('/api/genres');
    if (!res.ok) throw new Error('Failed to load genre taxonomy');
    return res.json();
  },

  async discoverByGenre(
    genre: string,
    options?: { type?: 'all' | 'movie' | 'tv'; animeOnly?: boolean; page?: number; sortBy?: string }
  ): Promise<NormalizedMediaStub[]> {
    const params = new URLSearchParams();
    if (options?.type) params.set('type', options.type);
    if (options?.animeOnly) params.set('animeOnly', 'true');
    if (options?.page) params.set('page', String(options.page));
    if (options?.sortBy) params.set('sortBy', options.sortBy);
    const qs = params.toString();
    const res = await fetch(`/api/discover/genre/${encodeURIComponent(genre)}${qs ? `?${qs}` : ''}`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.items) ? data.items : [];
  },

  async getIdeaExploder(type: 'movie' | 'tv', id: string | number): Promise<{
    explosiveSynopsis: string;
    thematicPillars: Array<{ title: string; explanation: string }>;
    explosiveQuotes: Array<{ quote: string; speaker: string; explanation: string }>;
  } | null> {
    const res = await fetch(`/api/media/idea-exploder/${type}/${encodeURIComponent(String(id))}`);
    if (!res.ok) return null;
    return res.json();
  },

  async getGenreDirectory(): Promise<import('../types/index.js').GenreDirectoryResponse> {
    const res = await fetch('/api/genres/directory');
    if (!res.ok) throw new Error('Failed to load genre directory');
    return res.json();
  },

  async getGenrePage(
    slug: string,
    options?: {
      scope?: 'general' | 'anime';
      mediaType?: 'all' | 'movie' | 'tv';
      refresh?: boolean;
      minRating?: number;
      minYear?: number;
      maxYear?: number;
      subGenre?: string;
      sort?: import('../types/index.js').GenreSortKey;
    }
  ): Promise<import('../types/index.js').GenrePageData> {
    const params = new URLSearchParams();
    if (options?.scope) params.set('scope', options.scope);
    if (options?.mediaType) params.set('mediaType', options.mediaType);
    if (options?.refresh) params.set('refresh', 'true');
    if (options?.minRating && options.minRating > 0) params.set('minRating', String(options.minRating));
    if (options?.minYear && options.minYear >= 1900) params.set('minYear', String(options.minYear));
    if (options?.maxYear && options.maxYear >= 1900) params.set('maxYear', String(options.maxYear));
    if (options?.subGenre) params.set('subGenre', options.subGenre);
    if (options?.sort) params.set('sort', options.sort);
    const qs = params.toString();
    const res = await fetch(`/api/genre/${encodeURIComponent(slug)}${qs ? `?${qs}` : ''}`);
    if (!res.ok) throw new Error(`Failed to load genre page "${slug}"`);
    return res.json();
  },

  async getGenreSectionCatalog(
    slug: string,
    options?: {
      section?: import('../types/index.js').GenreSectionKey;
      scope?: 'general' | 'anime';
      mediaType?: 'all' | 'movie' | 'tv';
      sort?: import('../types/index.js').GenreSortKey;
      collectionId?: string;
      page?: number;
      pageSize?: number;
      minRating?: number;
      minYear?: number;
      maxYear?: number;
      subGenre?: string;
    }
  ): Promise<import('../types/index.js').GenreSeeAllResponse> {
    const params = new URLSearchParams();
    if (options?.section) params.set('section', options.section);
    if (options?.scope) params.set('scope', options.scope);
    if (options?.mediaType) params.set('mediaType', options.mediaType);
    if (options?.sort) params.set('sort', options.sort);
    if (options?.collectionId) params.set('collectionId', options.collectionId);
    if (options?.page) params.set('page', String(options.page));
    if (options?.pageSize) params.set('pageSize', String(options.pageSize));
    if (options?.minRating && options.minRating > 0) params.set('minRating', String(options.minRating));
    if (options?.minYear && options.minYear >= 1900) params.set('minYear', String(options.minYear));
    if (options?.maxYear && options.maxYear >= 1900) params.set('maxYear', String(options.maxYear));
    if (options?.subGenre) params.set('subGenre', options.subGenre);
    const qs = params.toString();
    const res = await fetch(`/api/genre/${encodeURIComponent(slug)}/catalog${qs ? `?${qs}` : ''}`);
    if (!res.ok) throw new Error(`Failed to load genre catalog for "${slug}"`);
    return res.json();
  },

  async rebuildMetadataCache(includeEditorialCodes = false): Promise<any> {
    const res = await fetch('/api/metadata/rebuild', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ includeEditorialCodes })
    });
    return res.json();
  },

  async getCategory(categoryId: string, refresh = false): Promise<import('../types/index.js').CountryCategoryData> {
    try {
      const res = await fetch(`/api/category/${encodeURIComponent(categoryId)}${refresh ? '?refresh=true' : ''}`);
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        return res.json();
      }
      const text = await res.text().catch(() => '');
      if (text.includes('<!doctype') || text.includes('<html')) {
        throw new Error('Backend server unavailable (Android static mode)');
      }
      const json = JSON.parse(text);
      if (!res.ok) throw new Error(json.error || `Failed to load category "${categoryId}"`);
      return json;
    } catch (err: any) {
      console.warn('[API] getCategory fallback for Android APK:', categoryId, err);
      return {
        category: {
          id: categoryId,
          name: categoryId.replace(/-/g, ' ').toUpperCase(),
          shortName: categoryId,
          tagline: 'Explore curated entertainment, movies, and series.',
          description: 'Discover popular titles and media collections.',
          originCountries: ['US'],
          languages: ['en'],
          accentColor: '#f5b800',
          badgeColor: 'bg-amber-400/20 text-amber-300 border-amber-400/30',
          gradient: 'from-amber-950/70 via-zinc-950/60 to-black',
          backdropUrl: 'https://image.tmdb.org/t/p/original/9faGSFi5jam6pDWGNd0p8JcJgXQ.jpg',
          iconName: 'Film'
        },
        rows: [
          { id: 'popular', title: 'Popular Titles', mediaType: 'tv', rowKind: 'popular', items: [], source: 'client', sourceUrl: '' },
          { id: 'top-rated', title: 'Top Rated', mediaType: 'tv', rowKind: 'top', items: [], source: 'client', sourceUrl: '' },
          { id: 'recent', title: 'New & Recent', mediaType: 'movie', rowKind: 'recent', items: [], source: 'client', sourceUrl: '' }
        ]
      };
    }
  },

  async getCategoryRow(
    categoryId: string,
    rowId: string,
    page = 1,
    refresh = false
  ): Promise<{
    category: { id: string; name: string; shortName: string; accentColor: string };
    row: import('../types/index.js').CountryCategoryRowData & { page: number; hasMore: boolean };
  }> {
    try {
      const res = await fetch(
        `/api/category/${encodeURIComponent(categoryId)}/row/${encodeURIComponent(rowId)}?page=${page}${refresh ? '&refresh=true' : ''}`
      );
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        return res.json();
      }
      const text = await res.text().catch(() => '');
      if (text.includes('<!doctype') || text.includes('<html')) {
        throw new Error('Backend server unavailable (Android static mode)');
      }
      return JSON.parse(text);
    } catch {
      return {
        category: { id: categoryId, name: categoryId, shortName: categoryId, accentColor: '#f5b800' },
        row: {
          id: rowId,
          title: 'Curated Items',
          mediaType: 'tv',
          rowKind: 'popular',
          items: [],
          source: 'client',
          sourceUrl: '',
          page,
          hasMore: false
        }
      };
    }
  },

  async getCollections(): Promise<any[]> {
    const res = await fetch('/api/collections');
    if (!res.ok) return [];
    return res.json();
  },

  async getSidebarCollections(): Promise<any[]> {
    const res = await fetch('/api/collections/sidebar');
    if (!res.ok) return [];
    return res.json();
  },

  async restoreCollections(): Promise<any> {
    const res = await fetch('/api/collections/restore', { method: 'POST' });
    if (!res.ok) throw new Error('Failed to restore collections config from lock');
    return res.json();
  },

  async getCollectionsCheck(): Promise<{
    checkedAt: string;
    totalRequired: number;
    passed: number;
    failed: number;
    allPassed: boolean;
    results: Array<{ id: string; title: string; route: string; status: 'PASS' | 'FAIL'; reason?: string }>;
  }> {
    const res = await fetch('/api/debug/collections-check');
    if (!res.ok) throw new Error('Failed to run collections check');
    return res.json();
  },

  async getGenreUrls(): Promise<{
    canonicalCount: number;
    canonicalList: string[];
    samples: Array<{ slug: string; name: string; tmdbEndpoint: string; cinemetaCatalog: string; scplusExtra: string }>;
  }> {
    const res = await fetch('/api/debug/genre-urls');
    if (!res.ok) throw new Error('Failed to load genre URLs');
    return res.json();
  },

  // --- Curated Custom Collections (TMDB + MDBList Only) ---
  async getCustomCollections(): Promise<{
    collections: Array<{
      id: string;
      slug: string;
      route: string;
      section: 'spotlights' | 'directories' | 'creators';
      badge: string;
      gradient?: string;
      name: string;
      description: string;
      folderCount: number;
      sourceCount: number;
      tmdbCount: number;
      mdblistCount: number;
      tileShape?: 'LANDSCAPE' | 'POSTER' | string;
      coverImageUrl?: string;
      titleLogoUrl?: string;
      heroBackdropUrl?: string;
      folders: Array<{
        id: string;
        title: string;
        sourceCount: number;
        tileShape?: 'LANDSCAPE' | 'POSTER' | string;
        hideTitle?: boolean;
        coverImageUrl?: string;
        titleLogoUrl?: string;
        heroBackdropUrl?: string;
        route: string;
      }>;
    }>;
    companions?: Array<{
      id: string;
      slug: string;
      route: string;
      section: 'spotlights' | 'directories' | 'creators';
      badge: string;
      name: string;
      description: string;
      folderCount: number;
      sourceCount: number;
      tmdbCount: number;
      mdblistCount: number;
      tileShape?: 'LANDSCAPE' | 'POSTER' | string;
      coverImageUrl?: string;
      titleLogoUrl?: string;
      heroBackdropUrl?: string;
      folders: Array<{
        id: string;
        title: string;
        sourceCount: number;
        tileShape?: 'LANDSCAPE' | 'POSTER' | string;
        hideTitle?: boolean;
        coverImageUrl?: string;
        titleLogoUrl?: string;
        heroBackdropUrl?: string;
        route: string;
      }>;
    }>;
  }> {
    const res = await cachedApiCall(
      'custom-collections:summary',
      5 * 60 * 1000,
      async () => {
        const r = await fetch('/api/custom-collections');
        if (!r.ok) throw new Error('Failed to load curated custom collections');
        return r.json();
      }
    );
    return res;
  },

  async getFranchises(): Promise<{
    franchises: Array<{
      id: string;
      name: string;
      subtitle: string;
      category: string;
      scope: 'movie' | 'tv' | 'both';
      backdropUrl: string;
      posterUrl: string;
      description: string;
      parts: Array<{
        id: string;
        tmdbId: number;
        title: string;
        mediaType: 'movie' | 'tv';
        year: number;
        posterUrl: string;
        voteAverage: number;
        sagaPhase: string;
        orderRelease: number;
        orderChronological: number;
      }>;
    }>;
  }> {
    return cachedApiCall(
      'franchises:list',
      10 * 60 * 1000,
      async () => {
        const res = await fetch('/api/franchises');
        if (!res.ok) throw new Error('Failed to load franchise universes');
        return res.json();
      }
    );
  },

  async getCustomCollectionRows(): Promise<Array<{ id: string; title: string; subtitle?: string; provider?: string; items: NormalizedMediaStub[] }>> {
    return cachedApiCall(
      'custom-collections:home-rows',
      3 * 60 * 1000,
      async () => {
        const res = await fetch('/api/custom-collections/home-rows');
        if (!res.ok) throw new Error('Failed to load manual home rows');
        const data = await res.json();
        return data.rows || [];
      }
    );
  },

  async getManualHomeRows(): Promise<Array<{
    id: string;
    title: string;
    subtitle?: string;
    provider: 'mdblist' | 'trakt' | 'tmdb';
    mediaType: 'movie' | 'tv' | 'all';
    enabled: boolean;
    createdAt: string;
    updatedAt: string;
    mdblistId?: number;
    mdblistSlug?: string;
    mdblistSort?: 'rank' | 'score' | 'imdbrating' | 'imdbvotes' | 'released';
    mdblistOrder?: 'asc' | 'desc';
    traktFeed?: 'trending' | 'popular' | 'anticipated' | 'watched_weekly' | 'played_weekly' | 'boxoffice' | 'list';
    traktUsername?: string;
    traktListSlug?: string;
    traktListId?: string;
    tmdbFeed?: 'discover' | 'trending' | 'popular' | 'top_rated' | 'now_playing' | 'upcoming' | 'list' | 'collection';
    tmdbId?: string;
    tmdbSort?: string;
    tmdbGenres?: string;
    tmdbMinRating?: number;
    tmdbMinYear?: number;
    tmdbMaxYear?: number;
    tmdbLanguage?: string;
    tmdbCountry?: string;
  }>> {
    const res = await fetch('/api/manual-rows');
    if (!res.ok) throw new Error('Failed to load manual home rows');
    const data = await res.json();
    return data.rows || [];
  },

  async createManualHomeRow(input: {
    title: string;
    subtitle?: string;
    provider: 'mdblist' | 'trakt' | 'tmdb';
    mediaType: 'movie' | 'tv' | 'all';
    mdblistId?: number;
    mdblistSlug?: string;
    mdblistInput?: string;
    mdblistSort?: 'rank' | 'score' | 'imdbrating' | 'imdbvotes' | 'released';
    mdblistOrder?: 'asc' | 'desc';
    traktFeed?: 'trending' | 'popular' | 'anticipated' | 'watched_weekly' | 'played_weekly' | 'boxoffice' | 'list';
    traktUsername?: string;
    traktListSlug?: string;
    traktListId?: string;
    traktInput?: string;
    tmdbFeed?: 'discover' | 'trending' | 'popular' | 'top_rated' | 'now_playing' | 'upcoming' | 'list' | 'collection';
    tmdbId?: string;
    tmdbSort?: string;
    tmdbGenres?: string;
    tmdbMinRating?: number;
    tmdbMinYear?: number;
    tmdbMaxYear?: number;
    tmdbLanguage?: string;
    tmdbCountry?: string;
  }): Promise<{ row: any; items: NormalizedMediaStub[]; previewCount: number }> {
    const res = await fetch('/api/manual-rows', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify(input)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Failed to add manual row');
    }
    apiResponseCache.delete('custom-collections:home-rows');
    return data;
  },

  async updateManualHomeRow(id: string, patch: { enabled?: boolean; title?: string; subtitle?: string }): Promise<any> {
    const res = await fetch(`/api/manual-rows/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify(patch)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Failed to update manual row');
    apiResponseCache.delete('custom-collections:home-rows');
    return data.row;
  },

  async deleteManualHomeRow(id: string): Promise<void> {
    const res = await fetch(`/api/manual-rows/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: getOwnerAuthHeader()
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Failed to delete manual row');
    }
    apiResponseCache.delete('custom-collections:home-rows');
  },

  async getManualHomeRowItems(
    rowId: string,
    page: number = 1
  ): Promise<{ row: any; items: NormalizedMediaStub[]; page: number; hasMore: boolean }> {
    const res = await fetch(`/api/manual-rows/${encodeURIComponent(rowId)}/items?page=${page}`);
    if (!res.ok) throw new Error('Failed to load manual row items');
    return res.json();
  },

  async getCustomCollection(collectionId: string): Promise<{
    id: string;
    name: string;
    description?: string;
    folders: Array<{
      id: string;
      title: string;
      subtitle?: string;
      tileShape?: 'LANDSCAPE' | 'POSTER' | string;
      hideTitle?: boolean;
      coverImageUrl?: string;
      titleLogoUrl?: string;
      heroBackdropUrl?: string;
      coverEmoji?: string;
      sources: Array<{
        id: string;
        title: string;
        name: string;
        provider: 'tmdb' | 'mdblist' | 'trakt';
        mediaType: 'MOVIE' | 'TV';
        tmdbSourceType?: string;
        tmdbId?: number | string | null;
        mdblistId?: number;
        sortBy?: string;
      }>;
    }>;
  }> {
    return cachedApiCall(
      `custom-collection:${collectionId}`,
      10 * 60 * 1000,
      async () => {
        const res = await fetch(`/api/custom-collections/${encodeURIComponent(collectionId)}`);
        if (!res.ok) throw new Error(`Failed to load collection "${collectionId}"`);
        return res.json();
      }
    );
  },

  async getCustomCollectionSourceItems(
    collectionId: string,
    folderId: string,
    sourceId: string,
    page: number = 1,
    forceRefresh: boolean = false
  ): Promise<{
    collection: { id: string; name: string };
    folder: { id: string; title: string };
    source: {
      id: string;
      title: string;
      name: string;
      provider: 'tmdb' | 'mdblist' | 'trakt' | 'addon';
      mediaType: 'MOVIE' | 'TV' | 'ALL';
    };
    items: NormalizedMediaStub[];
    page: number;
    hasMore: boolean;
  }> {
    const key = `custom-collection-src:${collectionId}:${folderId}:${sourceId}:${page}`;
    return cachedApiCall(
      key,
      10 * 60 * 1000,
      async () => {
        const res = await fetch(
          `/api/custom-collections/${encodeURIComponent(collectionId)}/folder/${encodeURIComponent(folderId)}/source/${encodeURIComponent(sourceId)}?page=${page}`
        );
        if (!res.ok) throw new Error('Failed to resolve collection catalog items');
        return res.json();
      },
      forceRefresh
    );
  },

  async getNuvioCollectionsStatus(): Promise<{
    sourceMode: 'user-import' | 'bundled-nuvio' | 'empty';
    stats: {
      totalCollections: number;
      totalFolders: number;
      totalSources: number;
      byProvider: Record<'tmdb' | 'mdblist' | 'trakt' | 'addon', number>;
      byMediaType: Record<'MOVIE' | 'TV' | 'ALL', number>;
    };
    collectionTitles: Array<{ id: string; name: string; folderCount: number; sourceCount: number }>;
  }> {
    const res = await fetch('/api/custom-collections/status', { cache: 'no-store' });
    if (!res.ok) throw new Error('Failed to inspect Nuvio collections status');
    return res.json();
  },

  async importNuvioCollections(jsonInput: unknown): Promise<{
    success: boolean;
    sourceMode: 'user-import' | 'bundled-nuvio' | 'empty';
    collectionsCount: number;
    stats: {
      totalCollections: number;
      totalFolders: number;
      totalSources: number;
      byProvider: Record<'tmdb' | 'mdblist' | 'trakt' | 'addon', number>;
      byMediaType: Record<'MOVIE' | 'TV' | 'ALL', number>;
    };
  }> {
    const res = await fetch('/api/custom-collections/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
      body: JSON.stringify({ json: jsonInput })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Failed to import Nuvio collection JSON');
    }
    for (const k of Array.from(apiResponseCache.keys())) {
      if (k.startsWith('xperience:') || k.startsWith('custom-collection')) {
        apiResponseCache.delete(k);
      }
    }
    return data;
  },

  async resetNuvioCollections(): Promise<{
    success: boolean;
    sourceMode: 'user-import' | 'bundled-nuvio' | 'empty';
    collectionsCount: number;
    stats: {
      totalCollections: number;
      totalFolders: number;
      totalSources: number;
      byProvider: Record<'tmdb' | 'mdblist' | 'trakt' | 'addon', number>;
      byMediaType: Record<'MOVIE' | 'TV' | 'ALL', number>;
    };
  }> {
    const res = await fetch('/api/custom-collections/reset', {
      method: 'POST',
      headers: { ...getOwnerAuthHeader() }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Failed to restore default Nuvio collections');
    }
    for (const k of Array.from(apiResponseCache.keys())) {
      if (k.startsWith('xperience:') || k.startsWith('custom-collection')) {
        apiResponseCache.delete(k);
      }
    }
    return data;
  },

  async getCuratedHubsDirectory(): Promise<{
    hubs: Array<{
      id: string;
      name: string;
      badge: string;
      subtitle: string;
      route: string;
      folderCount: number;
      sourceCount?: number;
      tileShape?: 'LANDSCAPE' | 'POSTER' | string;
      coverImageUrl?: string;
      titleLogoUrl?: string;
      heroBackdropUrl?: string;
      previewFolders?: Array<{
        id: string;
        title: string;
        sourceCount: number;
        tileShape?: 'LANDSCAPE' | 'POSTER' | string;
        hideTitle?: boolean;
        coverImageUrl?: string;
        titleLogoUrl?: string;
        heroBackdropUrl?: string;
        route: string;
      }>;
    }>;
  }> {
    return cachedApiCall(
      'curated-hubs:directory',
      10 * 60 * 1000,
      async () => {
        const res = await fetch('/api/curated-hubs');
        if (!res.ok) throw new Error('Failed to load curated hubs directory');
        return res.json();
      }
    );
  },

  async getCuratedHub(hubId: string): Promise<{
    id: string;
    name: string;
    badge: string;
    subtitle: string;
    description: string;
    gradient: string;
    groups: string[];
    folders: Array<{
      id: string;
      title: string;
      subtitle?: string;
      collectionId: string;
      group?: string;
      tileShape?: 'LANDSCAPE' | 'POSTER' | string;
      hideTitle?: boolean;
      coverImageUrl?: string;
      titleLogoUrl?: string;
      heroBackdropUrl?: string;
      coverEmoji?: string;
      sources: Array<{
        id: string;
        title: string;
        name: string;
        provider: 'tmdb' | 'mdblist' | 'trakt' | 'addon';
        mediaType: 'MOVIE' | 'TV' | 'ALL';
        tmdbSourceType?: string;
        tmdbId?: number | string | null;
        mdblistId?: number;
        sortBy?: string;
      }>;
    }>;
  }> {
    return cachedApiCall(
      `curated-hub:${hubId}`,
      10 * 60 * 1000,
      async () => {
        const res = await fetch(`/api/curated-hubs/${encodeURIComponent(hubId)}`);
        if (!res.ok) throw new Error(`Failed to load curated hub "${hubId}"`);
        return res.json();
      }
    );
  },

  // --- Dynamic Trending Color Theme, Event Countdown & Essential Watchlist ---
  async getTrendingSpotlight(
    options?:
      | {
          eventId?: string;
          mode?: 'live' | 'after-doomsday';
          dateOverride?: string;
          region?: string;
          refresh?: boolean;
        }
      | 'live'
      | 'after-doomsday',
    dateOverride?: string
  ): Promise<TrendingSpotlightPayload> {
    const params = new URLSearchParams();
    let forceRefresh = false;
    if (typeof options === 'object') {
      if (options.eventId) params.set('eventId', options.eventId);
      if (options.mode && options.mode !== 'live') params.set('mode', options.mode);
      if (options.dateOverride) params.set('date', options.dateOverride);
      if (options.region) params.set('region', options.region);
      if (options.refresh) {
        params.set('refresh', '1');
        forceRefresh = true;
      }
    } else if (typeof options === 'string') {
      if (options !== 'live') params.set('mode', options);
      if (dateOverride) params.set('date', dateOverride);
    }
    const qs = params.toString();
    return cachedApiCall(
      `trending-spotlight:${qs}`,
      5 * 60 * 1000,
      async () => {
        const res = await fetch(`/api/trending-spotlight${qs ? `?${qs}` : ''}`);
        if (!res.ok) throw new Error('Failed to load trending spotlight');
        return res.json();
      },
      forceRefresh
    );
  },

  async getDynamicEvents(options?: {
    region?: string;
    refresh?: boolean;
  }): Promise<DynamicEventSummary[]> {
    const params = new URLSearchParams();
    if (options?.region) params.set('region', options.region);
    if (options?.refresh) params.set('refresh', '1');
    const qs = params.toString();
    return cachedApiCall(
      `dynamic-events:${qs}`,
      5 * 60 * 1000,
      async () => {
        const res = await fetch(`/api/trending-spotlight/events${qs ? `?${qs}` : ''}`);
        if (!res.ok) throw new Error('Failed to load dynamic events');
        return res.json();
      },
      Boolean(options?.refresh)
    );
  },

  async getNewsHub(options?: {
    refresh?: boolean;
  }): Promise<import('../types/index.js').NewsHubResponse> {
    const force = Boolean(options?.refresh);
    return cachedApiCall(
      'buzz:feed',
      15 * 60 * 1000,
      async () => {
        const res = await fetch(`/api/buzz${force ? '?refresh=1' : ''}`, { cache: 'no-store' });
        if (!res.ok) {
          const fallbackRes = await fetch(`/api/news-hub${force ? '?refresh=1' : ''}`, { cache: 'no-store' });
          if (!fallbackRes.ok) throw new Error('Failed to sync BUZZ entertainment culture feeds');
          return fallbackRes.json();
        }
        return res.json();
      },
      force
    );
  },

  async getBuzzFeed(options?: {
    refresh?: boolean;
  }): Promise<import('../types/index.js').BuzzFeedResponse> {
    return this.getNewsHub(options);
  },

  async getNewsHubArticle(
    articleId: string
  ): Promise<import('../types/index.js').NewsHubArticleContent> {
    const encodedId = encodeURIComponent(articleId);
    return cachedApiCall(
      `buzz:article:${articleId}`,
      30 * 60 * 1000,
      async () => {
        const res = await fetch(`/api/news-hub/article/${encodedId}`, { cache: 'no-store' });
        if (!res.ok) {
          const fallbackRes = await fetch(`/api/buzz/article/${encodedId}`, { cache: 'no-store' });
          if (!fallbackRes.ok) throw new Error('Failed to load full article in app');
          return fallbackRes.json();
        }
        return res.json();
      },
      false
    );
  },

  async getEventRedditTheories(
    eventId: string,
    title?: string
  ): Promise<import('../types/index.js').NewsHubItem[]> {
    const qs = new URLSearchParams();
    if (eventId) qs.set('eventId', eventId);
    if (title) qs.set('title', title);
    const key = `buzz:theories:${qs.toString()}`;
    return cachedApiCall(
      key,
      10 * 60 * 1000,
      async () => {
        const res = await fetch(`/api/buzz/theories?${qs.toString()}`);
        if (!res.ok) return [];
        const data = await res.json();
        return Array.isArray(data?.items) ? data.items : [];
      },
      false
    );
  },

  // --- Xperience Catalogs & Collection ---
  async getXperienceDirectory(forceRefresh = false): Promise<{
    totalCatalogs: number;
    browseCatalogCount: number;
    collectionCatalogCount: number;
    groups: Array<{ id: string; label: string; count: number }>;
    catalogs: Array<{
      id: string;
      type: 'movie' | 'series';
      name: string;
      group: string;
      groupLabel: string;
      genres: string[];
      requiresGenre: boolean;
      supportsSkip: boolean;
    }>;
    collections: Array<{
      id: string;
      type: 'movie' | 'series';
      name: string;
      group: string;
      groupLabel: string;
      genres: string[];
      requiresGenre: boolean;
      supportsSkip: boolean;
    }>;
  }> {
    return cachedApiCall(
      'xperience:directory',
      15 * 60 * 1000,
      async () => {
        const res = await fetch(`/api/xperience/directory${forceRefresh ? '?refresh=1' : ''}`);
        if (!res.ok) throw new Error('Failed to load Xperience catalog directory');
        return res.json();
      },
      forceRefresh
    );
  },

  async getXperienceHomeConfig(forceRefresh = false): Promise<{
    configHash: string;
    syncedAt: string;
    source: string;
    liveSyncError?: string;
    totalRootGroups: number;
    homeGroupCount: number;
    homeCatalogCount: number;
    homeOrder?: Array<
      | { kind: 'group'; id: string; slug: string; title: string; order: number }
      | {
          kind: 'catalog';
          id: string;
          type: 'movie' | 'series';
          name: string;
          order: number;
          aspectRatio?: 'wide' | 'square' | 'poster';
          genre?: string | null;
          widgetId?: string;
        }
    >;
    homeGroups: Array<{
      id: string;
      slug: string;
      title: string;
      description?: string;
      pinToTop: boolean;
      enabled: boolean;
      hidden: boolean;
      showInHome: boolean;
      discoverOnly: boolean;
      focusGlowEnabled: boolean;
      viewMode: string;
      showAllTab: boolean;
      backdropImageUrl: string;
      order: number;
      folderCount: number;
      sourceCount: number;
      movieSourceCount: number;
      seriesSourceCount: number;
      folders: Array<{
        id: string;
        slug: string;
        title: string;
        description?: string;
        hideTitle: boolean;
        enabled?: boolean;
        hidden?: boolean;
        coverImageUrl: string;
        coverEmoji: string | null;
        heroBackdropUrl: string;
        titleLogoUrl: string;
        tileShape: string;
        order: number;
        movieCount: number;
        seriesCount: number;
        sources: Array<{
          addonId: string;
          type: 'movie' | 'series';
          catalogId: string;
          genre?: string | null;
          displayName: string;
          supportsSkip: boolean;
          requiresGenre: boolean;
          genres: string[];
          order: number;
        }>;
      }>;
    }>;
    allGroups: Array<any>;
    homeCatalogs: Array<{
      id: string;
      type: 'movie' | 'series';
      name: string;
      description?: string;
      group: string;
      groupLabel: string;
      genres: string[];
      requiresGenre: boolean;
      requiresSearch: boolean;
      supportsSkip: boolean;
      isHomeCatalog: boolean;
      manifestOrder?: number;
      genre?: string | null;
      widgetId?: string;
    }>;
    stats: {
      totalRootGroups: number;
      totalFolders: number;
      totalSources: number;
      movieSourceCount: number;
      seriesSourceCount: number;
      uniqueCatalogIds: number;
      sharedCatalogIds: string[];
    };
  }> {
    if (forceRefresh) {
      apiResponseCache.delete('xperience:groups:enriched');
      apiResponseCache.delete('xperience:home-catalogs');
    }
    const res = await fetch(`/api/xperience/home-config${forceRefresh ? '?refresh=1' : ''}`, {
      cache: 'no-store'
    });
    if (!res.ok) throw new Error('Failed to load live Xperience home configuration');
    return res.json();
  },

  clearXperienceCatalogClientCache() {
    for (const k of Array.from(apiResponseCache.keys())) {
      if (k.startsWith('xperience:')) {
        apiResponseCache.delete(k);
      }
    }
  },

  clearPosterRelatedCaches() {
    for (const k of Array.from(apiResponseCache.keys())) {
      if (
        k.startsWith('xperience:') ||
        k.startsWith('dynamic-events') ||
        k.startsWith('trending') ||
        k.startsWith('tmdb:') ||
        k.startsWith('buzz:') ||
        k.startsWith('discover:') ||
        k.startsWith('media:') ||
        k.startsWith('collections:')
      ) {
        apiResponseCache.delete(k);
      }
    }
  },

  async getXperienceHomeCatalogs(forceRefresh = false): Promise<{
    totalCatalogs: number;
    homeCatalogCount: number;
    catalogs: Array<{
      id: string;
      type: 'movie' | 'series';
      name: string;
      description?: string;
      group: string;
      groupLabel: string;
      genres: string[];
      requiresGenre: boolean;
      requiresSearch: boolean;
      supportsSkip: boolean;
      isHomeCatalog: boolean;
      manifestOrder?: number;
    }>;
  }> {
    if (forceRefresh) {
      apiResponseCache.delete('xperience:home-catalogs');
    }
    return cachedApiCall(
      'xperience:home-catalogs',
      30 * 1000,
      async () => {
        const res = await fetch(`/api/xperience/home-catalogs${forceRefresh ? '?refresh=1' : ''}`, {
          cache: 'no-store'
        });
        if (!res.ok) throw new Error('Failed to load Xperience home catalogs');
        return res.json();
      },
      forceRefresh
    );
  },

  async getXperienceGroups(forceRefresh = false): Promise<{
    groups: Array<{
      id: string;
      slug: string;
      title: string;
      description?: string;
      pinToTop: boolean;
      enabled?: boolean;
      hidden?: boolean;
      showInHome?: boolean;
      discoverOnly?: boolean;
      focusGlowEnabled: boolean;
      viewMode: string;
      showAllTab: boolean;
      backdropImageUrl: string;
      order: number;
      folderCount: number;
      sourceCount: number;
      movieSourceCount: number;
      seriesSourceCount: number;
      folders: Array<{
        id: string;
        slug: string;
        title: string;
        description?: string;
        hideTitle: boolean;
        enabled?: boolean;
        hidden?: boolean;
        coverImageUrl: string;
        coverEmoji: string | null;
        heroBackdropUrl: string;
        titleLogoUrl: string;
        tileShape: string;
        order: number;
        movieCount: number;
        seriesCount: number;
        sources: Array<{
          addonId: string;
          type: 'movie' | 'series';
          catalogId: string;
          genre?: string | null;
          displayName: string;
          supportsSkip: boolean;
          requiresGenre: boolean;
          genres: string[];
          order: number;
          provider?: string;
          customCollectionId?: string;
          customFolderId?: string;
          customSourceId?: string;
          rawCatalogId?: string;
        }>;
      }>;
    }>;
    stats: {
      totalRootGroups: number;
      totalFolders: number;
      totalSources: number;
      movieSourceCount: number;
      seriesSourceCount: number;
      uniqueCatalogIds: number;
      sharedCatalogIds: string[];
    };
  }> {
    if (forceRefresh) {
      apiResponseCache.delete('xperience:groups:enriched');
    }
    return cachedApiCall(
      'xperience:groups:enriched',
      30 * 1000,
      async () => {
        const res = await fetch(`/api/xperience/groups${forceRefresh ? '?refresh=1' : ''}`, {
          cache: 'no-store'
        });
        if (!res.ok) throw new Error('Failed to load Xperience groups and folders');
        return res.json();
      },
      forceRefresh
    );
  },

  async getXperienceFolder(
    groupId: string,
    folderId: string,
    forceRefresh = false
  ): Promise<{
    group: any;
    folder: any;
    coverStates?: Array<{
      url: string;
      ok: boolean;
      changed: boolean;
      revision: number;
      etag?: string;
      lastModified?: string;
      status: number;
      error?: string;
    }>;
  }> {
    const res = await fetch(
      `/api/xperience/groups/${encodeURIComponent(groupId)}/folders/${encodeURIComponent(folderId)}${forceRefresh ? '?refresh=1' : ''}`,
      { cache: 'no-store' }
    );
    if (!res.ok) throw new Error('Failed to load Xperience folder');
    return res.json();
  },

  async clearXperienceCoverCache(): Promise<void> {
    try {
      await fetch('/api/xperience/covers/clear-cache', { method: 'POST', cache: 'no-store' });
    } catch {}
  },

  async revalidateXperienceCovers(
    urls: string[],
    force = false
  ): Promise<{
    results: Array<{
      url: string;
      ok: boolean;
      changed: boolean;
      revision: number;
      etag?: string;
      lastModified?: string;
      status: number;
      error?: string;
    }>;
  }> {
    const res = await fetch('/api/xperience/covers/revalidate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ urls, force })
    });
    if (!res.ok) throw new Error('Failed to revalidate Xperience folder covers');
    return res.json();
  },

  async getXperienceCatalogItems(
    type: 'movie' | 'series',
    catalogId: string,
    opts?: { skip?: number; genre?: string; forceRefresh?: boolean }
  ): Promise<{
    items: NormalizedMediaStub[];
    hasMore: boolean;
    error?: string;
    catalog?: {
      id: string;
      type: 'movie' | 'series';
      name: string;
      group: string;
      groupLabel: string;
      genres: string[];
      supportsSkip: boolean;
    };
  }> {
    const params = new URLSearchParams();
    if (opts?.skip) params.set('skip', String(opts.skip));
    if (opts?.genre && opts.genre !== 'All') params.set('genre', opts.genre);
    if (opts?.forceRefresh) params.set('refresh', '1');
    const qs = params.toString();
    return cachedApiCall(
      `xperience:catalog:${type}:${catalogId}:${qs}`,
      2 * 60 * 1000,
      async () => {
        const res = await fetch(
          `/api/xperience/catalog/${encodeURIComponent(type)}/${encodeURIComponent(catalogId)}${qs ? `?${qs}` : ''}`,
          { cache: 'no-store' }
        );
        if (!res.ok) throw new Error('Failed to load Xperience catalog');
        return res.json();
      },
      Boolean(opts?.forceRefresh)
    );
  },

  async searchXperienceCollections(query: string): Promise<{
    items: Array<{
      id: string;
      type: 'movie' | 'series';
      name: string;
      posterUrl: string;
      description: string;
      itemCountLabel?: string;
    }>;
  }> {
    const clean = query.trim();
    if (!clean) return { items: [] };
    return cachedApiCall(`xperience:col-search:${clean.toLowerCase()}`, 10 * 60 * 1000, async () => {
      const res = await fetch(`/api/xperience/collections/search?q=${encodeURIComponent(clean)}`);
      if (!res.ok) throw new Error('Failed to search Xperience collections');
      return res.json();
    });
  },

  async getXperienceCollectionMeta(collectionId: string): Promise<{
    id: string;
    name: string;
    description: string;
    posterUrl: string;
    backdropUrl: string;
    releaseInfo?: string;
    items: NormalizedMediaStub[];
  }> {
    return cachedApiCall(`xperience:col-meta:${collectionId}`, 15 * 60 * 1000, async () => {
      const res = await fetch(`/api/xperience/collections/meta/${encodeURIComponent(collectionId)}`);
      if (!res.ok) throw new Error('Failed to load Xperience collection metadata');
      return res.json();
    });
  },

  async getPageLayout(scopeKey: string): Promise<any | null> {
    const storageKey = `pineapple_page_layout_v1:${scopeKey}`;
    try {
      const res = await fetch(`/api/layouts/${encodeURIComponent(scopeKey)}`);
      if (res.ok) {
        const data = await res.json();
        if (data?.layout) {
          try {
            localStorage.setItem(storageKey, JSON.stringify(data.layout));
          } catch {}
          return data.layout;
        }
      }
    } catch {}
    try {
      const local = localStorage.getItem(storageKey);
      if (local) return JSON.parse(local);
    } catch {}
    return null;
  },

  async savePageLayout(scopeKey: string, layout: any): Promise<any> {
    const storageKey = `pineapple_page_layout_v1:${scopeKey}`;
    const payload = {
      ...layout,
      scopeKey,
      updatedAt: new Date().toISOString()
    };
    try {
      localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {}
    try {
      const res = await fetch(`/api/layouts/${encodeURIComponent(scopeKey)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getOwnerAuthHeader() },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.layout) {
          try {
            localStorage.setItem(storageKey, JSON.stringify(data.layout));
          } catch {}
          return data.layout;
        }
      }
    } catch {}
    return payload;
  },

  async resetPageLayout(scopeKey: string): Promise<void> {
    const storageKey = `pineapple_page_layout_v1:${scopeKey}`;
    try {
      localStorage.removeItem(storageKey);
    } catch {}
    try {
      await fetch(`/api/layouts/${encodeURIComponent(scopeKey)}`, {
        method: 'DELETE',
        headers: getOwnerAuthHeader()
      });
    } catch {}
  }
};

export const POSTER_REFRESH_INTERVAL_MS = 8 * 60 * 60 * 1000; // 8 hours
export const POSTER_REFRESH_ANCHOR_MS = Date.parse('2026-12-10T09:37:00.000Z');
const MANUAL_POSTER_REFRESH_STORAGE_KEY = 'pineapple_poster_manual_refresh_v1';

let memoryManualPosterNonce = '';

function getManualPosterRefreshNonce(): string {
  if (memoryManualPosterNonce) return memoryManualPosterNonce;
  if (typeof window === 'undefined') return '';
  try {
    const saved = window.localStorage.getItem(MANUAL_POSTER_REFRESH_STORAGE_KEY) || '';
    memoryManualPosterNonce = saved;
    return saved;
  } catch {
    return '';
  }
}

export function hasManualPosterRefreshNonce(): boolean {
  return Boolean(getManualPosterRefreshNonce());
}

export function bumpManualPosterRefreshNonce(nowMs: number = Date.now()): string {
  const suffix = Math.random().toString(36).slice(2, 6);
  const nonce = `${nowMs.toString(36)}-${suffix}`;
  memoryManualPosterNonce = nonce;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MANUAL_POSTER_REFRESH_STORAGE_KEY, nonce);
      // Clear cached extracted palettes so theme colors also reflect newly updated posters
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (
          k &&
          (k.startsWith('pineapple_prominent_poster_palette_v3:') ||
            k.startsWith('pineapple_poster_palette_v2:') ||
            k.startsWith('pineapple_poster_palette_v1:'))
        ) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach(k => window.localStorage.removeItem(k));
      window.dispatchEvent(new CustomEvent('poster-palette-cache-clear'));
    } catch {
      // ignore storage errors
    }
  }
  return getPosterRefreshToken(nowMs);
}

export function getPosterRefreshToken(nowMs: number = Date.now()): string {
  const bucket = Math.floor((nowMs - POSTER_REFRESH_ANCHOR_MS) / POSTER_REFRESH_INTERVAL_MS);
  const nonce = getManualPosterRefreshNonce();
  return nonce ? `8h-${bucket}-${nonce}` : `8h-${bucket}`;
}

export function getMsUntilNextPosterRefresh(nowMs: number = Date.now()): number {
  const bucket = Math.floor((nowMs - POSTER_REFRESH_ANCHOR_MS) / POSTER_REFRESH_INTERVAL_MS);
  const nextBoundary = POSTER_REFRESH_ANCHOR_MS + (bucket + 1) * POSTER_REFRESH_INTERVAL_MS;
  return Math.max(1000, nextBoundary - nowMs);
}

export function withPosterRefreshParam(
  url: string | undefined,
  refreshToken: string = getPosterRefreshToken()
): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return trimmed;
  const hashIdx = trimmed.indexOf('#');
  const hash = hashIdx >= 0 ? trimmed.slice(hashIdx) : '';
  const base = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
  const encodedToken = encodeURIComponent(refreshToken);
  if (/([?&])r=[^&]*/i.test(base)) {
    return `${base.replace(/([?&])r=[^&]*/i, `$1r=${encodedToken}`)}${hash}`;
  }
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}r=${encodedToken}${hash}`;
}

export function getPictoriumPosterUrl(
  type: string,
  id: string | number,
  shape?: string,
  refreshToken: string = ''
): string {
  const pattern = getPosterUrlPattern();
  if (!pattern) return '';
  const effectiveShape = shape || getPosterOrientation();
  const built = buildPosterFromPattern(
    pattern,
    {
      mediaType: type,
      id: String(id)
    },
    effectiveShape === 'landscape' ? 'landscape' : 'portrait'
  );
  if (!built) return '';
  return refreshToken ? withPosterRefreshParam(built, refreshToken) : built;
}

export function getPictoriumFallbackPosterUrl(_url: string | undefined): string {
  return '';
}

export function getCustomLandscapePosterUrl(
  media: {
    id?: string;
    tmdbId?: string | number;
    imdbId?: string;
    mediaType?: string;
    backdropUrl?: string;
    nativeBackdropUrl?: string;
    posterUrl?: string;
  } | null | undefined
): string {
  if (!media) return '';
  if (hasCustomPosterUrlPattern()) {
    const built = buildPosterFromPattern(
      getPosterUrlPattern(),
      {
        id: media.id,
        tmdbId: media.tmdbId,
        imdbId: media.imdbId,
        mediaType: media.mediaType
      },
      'landscape'
    );
    if (built) return built;
  }
  return media.backdropUrl || media.nativeBackdropUrl || media.posterUrl || '';
}

export function getNativeBackdropFallbackUrl(
  media: {
    backdropUrl?: string;
    nativeBackdropUrl?: string;
    posterUrl?: string;
  } | null | undefined
): string {
  if (!media) return '';
  if (media.nativeBackdropUrl) return media.nativeBackdropUrl;
  if (media.backdropUrl && !media.backdropUrl.includes('pictorium')) return media.backdropUrl;
  if (media.posterUrl && !media.posterUrl.includes('pictorium')) return media.posterUrl;
  return media.backdropUrl || media.posterUrl || '';
}



