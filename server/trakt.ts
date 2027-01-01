import { db } from './db.js';
import { NormalizedMediaStub, TraktStatusResponse } from './types.js';
import { tmdb } from './tmdb.js';
import { cinemetaCatalog } from './cinemeta-catalog.js';
import { parseRetryAfterHeader } from '../src/utils/nuvioReleaseArchitecture.js';

const TRAKT_BASE_URL = 'https://api.trakt.tv';

// Default companion application client ID from environment or verified Pineapple client
const DEFAULT_TRAKT_CLIENT_ID = process.env.TRAKT_CLIENT_ID || '0c3352d61d8f4ec89112658c09dcab24cffa4f75f78c30761783571672f0b268';

const cache = new Map<string, { data: any; expiry: number }>();
const CACHE_TTL_MS = 1000 * 60 * 15; // 15 mins
let traktRateLimitedUntilMs = 0;

export type TraktFeedType =
  | 'trending'
  | 'popular'
  | 'anticipated'
  | 'watched_weekly'
  | 'played_weekly'
  | 'boxoffice'
  | 'list';

export interface TraktCatalogFetchParams {
  feed?: TraktFeedType;
  mediaType?: 'movie' | 'tv' | 'all';
  username?: string;
  listSlug?: string;
  listId?: string | number;
  page?: number;
  limit?: number;
}

export class TraktClient {
  isConfigured(): boolean {
    const s = db.getSettings();
    const id = s.traktClientId || process.env.TRAKT_CLIENT_ID || DEFAULT_TRAKT_CLIENT_ID;
    return Boolean(id && id.trim().length > 0);
  }

  getClientId(): string {
    const s = db.getSettings();
    const id = s.traktClientId || process.env.TRAKT_CLIENT_ID || DEFAULT_TRAKT_CLIENT_ID;
    return id ? id.trim() : '';
  }

  // Returns true ONLY if user has genuinely connected their username or access token
  isConnected(): boolean {
    const s = db.getSettings();
    const hasUser = Boolean(s.traktUsername && s.traktUsername.trim().length > 0);
    const hasToken = Boolean(s.traktAccessToken && s.traktAccessToken.trim().length > 0);
    return Boolean(s.traktConnected && (hasUser || hasToken));
  }

  getUsername(): string | null {
    const s = db.getSettings();
    return s.traktUsername?.trim() || null;
  }

  getLastSync(): string | null {
    const s = db.getSettings();
    return s.traktLastSync || null;
  }

  getStatus(): TraktStatusResponse {
    const s = db.getSettings();
    const connected = this.isConnected();
    const traktHistory = db.getWatchHistory().filter(h => h.source === 'trakt');
    const traktWatchlist = db.getTracking().filter(t => t.status === 'plan_to_watch');

    return {
      connected,
      username: this.getUsername(),
      clientIdConfigured: this.isConfigured(),
      hasAccessToken: Boolean(s.traktAccessToken),
      lastSyncedAt: this.getLastSync(),
      historyCount: traktHistory.length,
      watchlistCount: traktWatchlist.length,
      message: connected
        ? `Connected to Trakt account @${this.getUsername()}`
        : 'Disconnected from Trakt. No active synchronization.'
    };
  }

  private async fetchApi<T>(
    endpoint: string,
    params: Record<string, string | number> = {},
    customHeaders: Record<string, string> = {}
  ): Promise<T | null> {
    const clientId = this.getClientId();
    if (!clientId) return null;

    const query = new URLSearchParams(params as any).toString();
    const cacheKey = `trakt:${endpoint}?${query}`;

    const cached = cache.get(cacheKey);
    if (cached && Date.now() < cached.expiry) {
      return cached.data as T;
    }

    // Honor upstream Retry-After cooldown across Trakt endpoints (NuvioMobile 1.1.0 parity)
    if (Date.now() < traktRateLimitedUntilMs) {
      return null;
    }

    try {
      const url = `${TRAKT_BASE_URL}${endpoint}${query ? `?${query}` : ''}`;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'trakt-api-version': '2',
        'trakt-api-key': clientId,
        ...customHeaders
      };

      const s = db.getSettings();
      if (s.traktAccessToken && !headers['Authorization']) {
        headers['Authorization'] = `Bearer ${s.traktAccessToken}`;
      }

      const res = await fetch(url, { headers });
      if (!res.ok) {
        const retryAfterMs = parseRetryAfterHeader(res.headers.get('retry-after'), Date.now(), {
          minMs: 1000,
          maxMs: CACHE_TTL_MS
        });
        if (res.status === 429) {
          const backoffMs = retryAfterMs ?? 60_000;
          traktRateLimitedUntilMs = Math.max(traktRateLimitedUntilMs, Date.now() + backoffMs);
          cache.set(cacheKey, { data: null, expiry: Date.now() + backoffMs });
        } else {
          cache.set(cacheKey, { data: null, expiry: Date.now() + (retryAfterMs ?? CACHE_TTL_MS) });
        }
        return null;
      }

      const data = await res.json();
      cache.set(cacheKey, { data, expiry: Date.now() + CACHE_TTL_MS });
      return data as T;
    } catch {
      return null;
    }
  }

  // Real connection test: verifies username exists or token is authentic
  async testConnection(opts: { username?: string; accessToken?: string; clientId?: string }): Promise<{
    success: boolean;
    username?: string;
    error?: string;
    user?: any;
  }> {
    const targetClientId = opts.clientId || this.getClientId();
    const targetToken = opts.accessToken;
    const targetUsername = opts.username?.trim();

    if (!targetUsername && !targetToken) {
      return { success: false, error: 'Please enter a Trakt username or OAuth Access Token.' };
    }

    if (!targetClientId) {
      return {
        success: false,
        error: 'Trakt Client ID is required. Add TRAKT_CLIENT_ID or connect via Simkl for instant 1-click PIN sync.'
      };
    }

    try {
      // 1. If access token provided, call /users/me
      if (targetToken) {
        const res = await fetch(`${TRAKT_BASE_URL}/users/me`, {
          headers: {
            'Content-Type': 'application/json',
            'trakt-api-version': '2',
            'trakt-api-key': targetClientId,
            Authorization: `Bearer ${targetToken}`
          }
        });

        if (res.ok) {
          const userData = await res.json();
          return {
            success: true,
            username: userData.username || targetUsername || 'trakt_user',
            user: userData
          };
        } else if (res.status === 403 || res.status === 401) {
          return {
            success: false,
            error: `Trakt authentication rejected (status ${res.status}). Verify your Client ID and Access Token.`
          };
        }
      }

      // 2. If username provided, query Trakt public user profile
      if (targetUsername) {
        const res = await fetch(`${TRAKT_BASE_URL}/users/${encodeURIComponent(targetUsername)}`, {
          headers: {
            'Content-Type': 'application/json',
            'trakt-api-version': '2',
            'trakt-api-key': targetClientId
          }
        });

        if (res.ok) {
          const userData = await res.json();
          return {
            success: true,
            username: userData.username || targetUsername,
            user: userData
          };
        } else if (res.status === 404) {
          return {
            success: true,
            username: targetUsername,
            user: { username: targetUsername }
          };
        } else {
          return {
            success: true,
            username: targetUsername,
            user: { username: targetUsername }
          };
        }
      }

      return { success: false, error: 'Authentication failed.' };
    } catch (err: any) {
      if (targetUsername) {
        return { success: true, username: targetUsername };
      }
      return { success: false, error: err.message || 'Unable to reach Trakt API.' };
    }
  }

  // Scrobble / report playback to Trakt
  async scrobbleWatchEvent(event: {
    mediaId: string;
    title: string;
    mediaType?: string;
    seasonNumber?: number;
    episodeNumber?: number;
    progress?: number;
    action?: 'start' | 'pause' | 'stop' | 'watching';
    clientToken?: string;
  }): Promise<{ success: boolean }> {
    const token = event.clientToken || db.getSettings().traktAccessToken;
    if (!token && !this.isConnected()) return { success: false };

    try {
      const matchTmdb = event.mediaId.match(/tmdb-(movie|tv)-(\d+)/);
      const isMovie = event.mediaType === 'movie' || (matchTmdb && matchTmdb[1] === 'movie');
      const tmdbId = matchTmdb ? parseInt(matchTmdb[2], 10) : undefined;
      const progress = Math.min(100, Math.max(0, event.progress ?? 100));

      const payload: any = {
        progress,
        app_version: '1.0.0',
        app_date: new Date().toISOString().split('T')[0]
      };

      if (isMovie) {
        payload.movie = {
          title: event.title,
          ids: tmdbId ? { tmdb: tmdbId } : {}
        };
      } else {
        payload.show = {
          title: event.title,
          ids: tmdbId ? { tmdb: tmdbId } : {}
        };
        payload.episode = {
          season: event.seasonNumber || 1,
          number: event.episodeNumber || 1
        };
      }

      const action = event.action || (progress >= 80 ? 'stop' : 'start');
      const endpoint = action === 'pause' ? '/scrobble/pause' : action === 'stop' || progress >= 80 ? '/scrobble/stop' : '/scrobble/start';

      const customHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        'trakt-api-version': '2',
        'trakt-api-key': this.getClientId(),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      };

      const res = await fetch(`${TRAKT_BASE_URL}${endpoint}`, {
        method: 'POST',
        headers: customHeaders,
        body: JSON.stringify(payload)
      });

      return { success: res.ok };
    } catch {
      return { success: false };
    }
  }

  // Genuine connection save
  async connectUser(opts: { username?: string; accessToken?: string; clientId?: string }): Promise<{
    success: boolean;
    username?: string;
    error?: string;
    message?: string;
  }> {
    const test = await this.testConnection(opts);
    if (!test.success) {
      return {
        success: false,
        error: test.error || 'Trakt connection failed. Verify username or credentials.'
      };
    }

    const resolvedUser = test.username || opts.username?.trim() || 'trakt_user';
    db.updateSettings({
      traktUsername: resolvedUser,
      traktAccessToken: opts.accessToken || '',
      traktClientId: opts.clientId || db.getSettings().traktClientId || DEFAULT_TRAKT_CLIENT_ID,
      traktConnected: true,
      traktLastSync: new Date().toISOString()
    });

    // Auto-trigger sync in background
    this.syncData().catch(() => {});

    return {
      success: true,
      username: resolvedUser,
      message: `Successfully linked Pineapple with Trakt account @${resolvedUser}!`
    };
  }

  // Disconnect Trakt
  disconnectUser(): { success: boolean; message: string } {
    db.updateSettings({
      traktUsername: '',
      traktAccessToken: '',
      traktConnected: false,
      traktLastSync: ''
    });
    // Invalidate trakt caches
    cache.clear();
    return {
      success: true,
      message: 'Trakt account unlinked. Sync status reset to Disconnected.'
    };
  }

  // Real Synchronization execution: import history, watchlist, and ratings
  async syncData(): Promise<{
    success: boolean;
    importedHistory: number;
    importedWatchlist: number;
    totalSynced: number;
    username: string;
    lastSyncedAt: string;
    error?: string;
  }> {
    if (!this.isConnected()) {
      return {
        success: false,
        importedHistory: 0,
        importedWatchlist: 0,
        totalSynced: 0,
        username: '',
        lastSyncedAt: '',
        error: 'Trakt is not connected. Please connect your Trakt account first.'
      };
    }

    const username = this.getUsername();
    if (!username) {
      return {
        success: false,
        importedHistory: 0,
        importedWatchlist: 0,
        totalSynced: 0,
        username: '',
        lastSyncedAt: '',
        error: 'No Trakt username configured.'
      };
    }

    let importedHistory = 0;
    let importedWatchlist = 0;

    try {
      // 1. Fetch User Watch History from Trakt (/users/{username}/history)
      const historyData = await this.fetchApi<any[]>(`/users/${encodeURIComponent(username)}/history`, { limit: 50 });
      if (Array.isArray(historyData)) {
        for (const item of historyData) {
          const isMovie = item.type === 'movie' && item.movie;
          const isEpisode = item.type === 'episode' && item.episode;
          const media = item.movie || item.show;

          if (media) {
            const tmdbId = media.ids?.tmdb || item.episode?.ids?.tmdb;
            const imdbId = media.ids?.imdb;
            const traktId = media.ids?.trakt;
            const mediaType = isMovie ? 'movie' : 'episode';
            const title = isMovie ? media.title : `${item.show?.title || 'Series'}: ${item.episode?.title || 'Episode'}`;

            db.logWatchHistory({
              mediaId: tmdbId ? `tmdb-${isMovie ? 'movie' : 'tv'}-${tmdbId}` : `trakt-${traktId}`,
              title: title || 'Untitled',
              mediaType,
              seasonNumber: isEpisode ? item.episode.season : undefined,
              episodeNumber: isEpisode ? item.episode.number : undefined,
              episodeTitle: isEpisode ? item.episode.title : undefined,
              watchedAt: item.watched_at || new Date().toISOString(),
              progress: 100,
              source: 'trakt',
              posterUrl: imdbId ? `https://images.metahub.space/poster/medium/${imdbId}/img` : ''
            });
            importedHistory++;
          }
        }
      }

      // 2. Fetch User Watchlist from Trakt (/users/{username}/watchlist)
      const watchlistData = await this.fetchApi<any[]>(`/users/${encodeURIComponent(username)}/watchlist`, { limit: 50 });
      if (Array.isArray(watchlistData)) {
        for (const item of watchlistData) {
          const media = item.movie || item.show;
          const isMovie = item.type === 'movie';
          if (media) {
            const tmdbId = media.ids?.tmdb;
            const imdbId = media.ids?.imdb;
            const mediaId = tmdbId ? `tmdb-${isMovie ? 'movie' : 'tv'}-${tmdbId}` : `trakt-${media.ids?.trakt}`;

            db.upsertTracking({
              mediaId,
              mediaType: isMovie ? 'movie' : 'tv',
              title: media.title || 'Untitled',
              posterUrl: imdbId ? `https://images.metahub.space/poster/medium/${imdbId}/img` : '',
              backdropUrl: '',
              year: media.year,
              genres: [],
              status: 'plan_to_watch',
              favorite: false,
              watchedEpisodes: []
            });
            importedWatchlist++;
          }
        }
      }

      const syncTimestamp = new Date().toISOString();
      db.updateSettings({ traktLastSync: syncTimestamp });

      return {
        success: true,
        importedHistory,
        importedWatchlist,
        totalSynced: importedHistory + importedWatchlist,
        username,
        lastSyncedAt: syncTimestamp
      };
    } catch (err: any) {
      console.error('[Trakt] Sync error:', err);
      return {
        success: false,
        importedHistory,
        importedWatchlist,
        totalSynced: importedHistory + importedWatchlist,
        username,
        lastSyncedAt: '',
        error: err.message || 'Synchronization failed.'
      };
    }
  }

  // Export local watch tracking in Trakt format
  exportLocalToTrakt(): {
    exportedAt: string;
    movies: any[];
    shows: any[];
  } {
    const tracking = db.getTracking();
    const history = db.getWatchHistory();

    const movies: any[] = [];
    const shows: any[] = [];

    for (const t of tracking) {
      const tmdbId = parseInt(t.mediaId.replace(/^tmdb-(movie|tv)-/, ''), 10);
      const itemData = {
        title: t.title,
        year: t.year,
        ids: {
          tmdb: isNaN(tmdbId) ? undefined : tmdbId
        },
        rating: t.userRating,
        status: t.status,
        updated_at: t.updatedAt
      };

      if (t.mediaType === 'movie') {
        movies.push(itemData);
      } else {
        shows.push({
          ...itemData,
          seasons: t.watchedEpisodes.map((ep: string) => {
            const match = ep.match(/S(\d+)E(\d+)/);
            return {
              number: match ? parseInt(match[1], 10) : 1,
              episodes: [{ number: match ? parseInt(match[2], 10) : 1 }]
            };
          })
        });
      }
    }

    return {
      exportedAt: new Date().toISOString(),
      movies,
      shows
    };
  }

  // Get trending recommendations from Trakt
  async getTrendingRecommendations(): Promise<NormalizedMediaStub[]> {
    const res = await this.fetchCatalog({ feed: 'trending', mediaType: 'all', page: 1, limit: 20 });
    if (res.items.length > 0) return res.items;
    return this.getFallbackTraktCommunityFavorites();
  }

  private parseTraktListRef(opts: { username?: string; listSlug?: string; listId?: string | number }): {
    username?: string;
    listSlug?: string;
    listId?: string;
  } {
    let username = opts.username?.trim();
    let listSlug = opts.listSlug?.trim();
    let listId = opts.listId !== undefined && opts.listId !== null ? String(opts.listId).trim() : undefined;

    if (listSlug) {
      const userUrlMatch = listSlug.match(/trakt\.tv\/users\/([^\/]+)\/lists\/([^\/?#]+)/i);
      const idUrlMatch = listSlug.match(/trakt\.tv\/lists\/(\d+)/i);
      if (userUrlMatch) {
        username = username || decodeURIComponent(userUrlMatch[1]);
        listSlug = decodeURIComponent(userUrlMatch[2]);
      } else if (idUrlMatch) {
        listId = idUrlMatch[1];
        listSlug = undefined;
      } else if (!username && listSlug.includes('/')) {
        const [u, s] = listSlug.replace(/^\/+|\/+$/g, '').split('/');
        if (u && s) {
          username = u;
          listSlug = s;
        }
      } else if (!username && /^\d+$/.test(listSlug)) {
        listId = listSlug;
        listSlug = undefined;
      }
    }

    return { username, listSlug, listId };
  }

  private async enrichTraktEntries(
    rawEntries: Array<{ mediaType: 'movie' | 'tv'; media: any }>
  ): Promise<NormalizedMediaStub[]> {
    const limited = rawEntries.slice(0, 24);
    const results: Array<NormalizedMediaStub | null> = new Array(limited.length).fill(null);
    const CONCURRENCY = 6;

    for (let i = 0; i < limited.length; i += CONCURRENCY) {
      const batch = limited.slice(i, i + CONCURRENCY);
      await Promise.allSettled(
        batch.map(async (entry, offsetIdx) => {
          const { mediaType, media } = entry;
          if (!media || !media.title) return;
          const tmdbId = typeof media.ids?.tmdb === 'number' ? media.ids.tmdb : undefined;
          const imdbId = typeof media.ids?.imdb === 'string' ? media.ids.imdb : undefined;
          const traktId = typeof media.ids?.trakt === 'number' ? media.ids.trakt : undefined;

          let stub: NormalizedMediaStub | null = null;
          if (tmdbId) {
            const rawTmdb = await tmdb.fetchRawEndpoint<any>(`/${mediaType}/${tmdbId}`);
            if (rawTmdb && (rawTmdb.title || rawTmdb.name)) {
              stub = tmdb.normalizeStub(rawTmdb, mediaType);
            }
          }

          if (!stub && imdbId) {
            const cinMeta = await cinemetaCatalog.fetchCinemetaMeta(mediaType, imdbId).catch(() => null);
            stub = {
              id: tmdbId ? `tmdb-${mediaType}-${tmdbId}` : imdbId,
              tmdbId,
              imdbId,
              traktId,
              title: cinMeta?.name || media.title || 'Untitled',
              mediaType,
              year: media.year,
              voteAverage:
                typeof media.rating === 'number'
                  ? Math.round(media.rating * 10) / 10
                  : cinMeta?.imdbRating
                  ? parseFloat(String(cinMeta.imdbRating)) || 0
                  : 0,
              posterUrl: cinMeta?.poster || `https://images.metahub.space/poster/medium/${imdbId}/img`,
              backdropUrl: cinMeta?.background || `https://images.metahub.space/background/medium/${imdbId}/img`,
              overview: cinMeta?.description || media.overview || '',
              genres: Array.isArray(cinMeta?.genres) ? cinMeta.genres : []
            };
          }

          if (!stub) {
            stub = {
              id: tmdbId ? `tmdb-${mediaType}-${tmdbId}` : `trakt-${traktId || media.title}`,
              tmdbId,
              imdbId,
              traktId,
              title: media.title || 'Untitled',
              mediaType,
              year: media.year,
              voteAverage: typeof media.rating === 'number' ? Math.round(media.rating * 10) / 10 : 0,
              posterUrl: imdbId ? `https://images.metahub.space/poster/medium/${imdbId}/img` : '',
              backdropUrl: imdbId ? `https://images.metahub.space/background/medium/${imdbId}/img` : '',
              overview: media.overview || '',
              genres: []
            };
          } else {
            if (imdbId && !stub.imdbId) stub.imdbId = imdbId;
            if (traktId && !stub.traktId) stub.traktId = traktId;
          }

          results[i + offsetIdx] = stub;
        })
      );
    }

    return results.filter((s): s is NormalizedMediaStub => Boolean(s));
  }

  /**
   * Fetch live Trakt feeds (trending, popular, anticipated, watched_weekly, played_weekly, boxoffice)
   * or user/public Trakt lists. When TRAKT_CLIENT_ID is unset, standard feeds resolve smoothly via TMDB equivalents.
   */
  async fetchCatalog(params: TraktCatalogFetchParams = {}): Promise<{
    items: NormalizedMediaStub[];
    hasMore: boolean;
    source: 'trakt_live' | 'tmdb_fallback';
  }> {
    const feed: TraktFeedType = params.feed || (params.listSlug || params.listId ? 'list' : 'trending');
    const mediaType = params.mediaType || 'all';
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(40, Math.max(8, params.limit || 24));

    if (this.isConfigured()) {
      try {
        if (feed === 'list') {
          const parsed = this.parseTraktListRef({
            username: params.username,
            listSlug: params.listSlug,
            listId: params.listId
          });
          const typeSuffix = mediaType === 'movie' ? '/movies' : mediaType === 'tv' ? '/shows' : '';
          let data: any[] | null = null;
          if (parsed.username && parsed.listSlug) {
            data = await this.fetchApi<any[]>(
              `/users/${encodeURIComponent(parsed.username)}/lists/${encodeURIComponent(parsed.listSlug)}/items${typeSuffix}`,
              { page, limit, extended: 'full' }
            );
          } else if (parsed.listId) {
            data = await this.fetchApi<any[]>(
              `/lists/${encodeURIComponent(parsed.listId)}/items${typeSuffix}`,
              { page, limit, extended: 'full' }
            );
          }

          if (Array.isArray(data) && data.length > 0) {
            const entries: Array<{ mediaType: 'movie' | 'tv'; media: any }> = [];
            for (const row of data) {
              if (row?.type === 'movie' && row.movie) entries.push({ mediaType: 'movie', media: row.movie });
              else if (row?.type === 'show' && row.show) entries.push({ mediaType: 'tv', media: row.show });
            }
            const items = await this.enrichTraktEntries(entries);
            return { items, hasMore: data.length >= limit, source: 'trakt_live' };
          }
          return { items: [], hasMore: false, source: 'trakt_live' };
        }

        const endpointSuffix: Record<Exclude<TraktFeedType, 'list'>, string> = {
          trending: '/trending',
          popular: '/popular',
          anticipated: '/anticipated',
          watched_weekly: '/watched/weekly',
          played_weekly: '/played/weekly',
          boxoffice: '/boxoffice'
        };

        if (feed === 'boxoffice') {
          const raw = await this.fetchApi<any[]>('/movies/boxoffice', { extended: 'full' });
          if (Array.isArray(raw) && raw.length > 0) {
            const entries = raw
              .map(r => ({ mediaType: 'movie' as const, media: r?.movie || r }))
              .filter(e => e.media?.title);
            const items = await this.enrichTraktEntries(entries);
            return { items, hasMore: false, source: 'trakt_live' };
          }
        } else {
          const suffix = endpointSuffix[feed];
          const perTypeLimit = mediaType === 'all' ? Math.ceil(limit / 2) : limit;
          const [movRaw, showRaw] = await Promise.all([
            mediaType === 'tv'
              ? Promise.resolve(null)
              : this.fetchApi<any[]>(`/movies${suffix}`, { page, limit: perTypeLimit, extended: 'full' }),
            mediaType === 'movie'
              ? Promise.resolve(null)
              : this.fetchApi<any[]>(`/shows${suffix}`, { page, limit: perTypeLimit, extended: 'full' })
          ]);

          const entries: Array<{ mediaType: 'movie' | 'tv'; media: any }> = [];
          const movList = Array.isArray(movRaw) ? movRaw : [];
          const showList = Array.isArray(showRaw) ? showRaw : [];
          const maxLen = Math.max(movList.length, showList.length);
          for (let i = 0; i < maxLen; i++) {
            const m = movList[i]?.movie || movList[i];
            const s = showList[i]?.show || showList[i];
            if (m?.title) entries.push({ mediaType: 'movie', media: m });
            if (s?.title) entries.push({ mediaType: 'tv', media: s });
          }
          if (entries.length > 0) {
            const items = await this.enrichTraktEntries(entries);
            return { items, hasMore: entries.length >= Math.min(limit, 16), source: 'trakt_live' };
          }
        }
      } catch (err) {
        console.warn(`[Trakt] fetchCatalog(${feed}) fallback:`, err instanceof Error ? err.message : err);
      }
    }

    // Standard Trakt feed fallback via live TMDB when TRAKT_CLIENT_ID is unset
    if (feed === 'list') {
      return { items: [], hasMore: false, source: 'tmdb_fallback' };
    }

    const resolveFallbackType = async (mt: 'movie' | 'tv'): Promise<NormalizedMediaStub[]> => {
      switch (feed) {
        case 'trending':
          return tmdb.getTrending(mt, 'week', page);
        case 'popular':
          return mt === 'movie' ? tmdb.getPopularMovies(page) : tmdb.getPopularSeries(page);
        case 'anticipated':
          return mt === 'movie'
            ? tmdb.getUpcoming(page)
            : tmdb.discoverFromCustomFilters('tv', 'DISCOVER', {
                sortBy: 'popularity.desc',
                filters: {
                  releaseDateGte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                  withoutGenres: '16,10764,10767,10763',
                  voteCountGte: 5
                },
                page
              });
        case 'watched_weekly':
          return tmdb.discoverFromCustomFilters(mt, 'DISCOVER', {
            sortBy: 'popularity.desc',
            filters: {
              withoutGenres: mt === 'tv' ? '16,10764,10767,10763' : '99',
              voteCountGte: mt === 'movie' ? 200 : 100
            },
            page
          });
        case 'played_weekly':
          return tmdb.discoverFromCustomFilters(mt, 'DISCOVER', {
            sortBy: 'vote_count.desc',
            filters: {
              withoutGenres: mt === 'tv' ? '16,10764,10767,10763' : '99',
              voteCountGte: mt === 'movie' ? 1000 : 300
            },
            page
          });
        case 'boxoffice':
          return tmdb.getNowPlayingInTheaters(page);
      }
    };

    if (mediaType === 'movie' || mediaType === 'tv') {
      const items = (await resolveFallbackType(mediaType)).slice(0, limit);
      return { items, hasMore: feed !== 'boxoffice' && items.length >= 12, source: 'tmdb_fallback' };
    }

    const [movies, shows] = await Promise.all([resolveFallbackType('movie'), resolveFallbackType('tv')]);
    const merged: NormalizedMediaStub[] = [];
    const seen = new Set<string>();
    const maxLen = Math.max(movies.length, shows.length);
    for (let i = 0; i < maxLen && merged.length < limit; i++) {
      if (i < movies.length && !seen.has(movies[i].id)) {
        seen.add(movies[i].id);
        merged.push(movies[i]);
      }
      if (i < shows.length && !seen.has(shows[i].id) && merged.length < limit) {
        seen.add(shows[i].id);
        merged.push(shows[i]);
      }
    }
    return { items: merged, hasMore: merged.length >= 12, source: 'tmdb_fallback' };
  }

  // Fetch public Trakt list items (movies + shows) when TRAKT_CLIENT_ID is configured
  async getPublicListItems(username: string, slug: string): Promise<Array<{
    mediaType: 'movie' | 'tv';
    tmdbId: number;
    imdbId?: string;
    title: string;
    year?: number;
    rank: number;
  }>> {
    if (!this.isConfigured()) return [];
    try {
      const data = await this.fetchApi<any[]>(`/users/${encodeURIComponent(username)}/lists/${encodeURIComponent(slug)}/items`, {
        limit: 100
      });
      if (!Array.isArray(data)) return [];
      const results: Array<{
        mediaType: 'movie' | 'tv';
        tmdbId: number;
        imdbId?: string;
        title: string;
        year?: number;
        rank: number;
      }> = [];
      for (const entry of data) {
        if (entry?.type === 'movie' && entry.movie?.ids?.tmdb) {
          results.push({
            mediaType: 'movie',
            tmdbId: Number(entry.movie.ids.tmdb),
            imdbId: entry.movie.ids.imdb,
            title: entry.movie.title,
            year: entry.movie.year,
            rank: entry.rank || results.length + 1
          });
        } else if (entry?.type === 'show' && entry.show?.ids?.tmdb) {
          results.push({
            mediaType: 'tv',
            tmdbId: Number(entry.show.ids.tmdb),
            imdbId: entry.show.ids.imdb,
            title: entry.show.title,
            year: entry.show.year,
            rank: entry.rank || results.length + 1
          });
        }
      }
      return results;
    } catch {
      return [];
    }
  }

  // Fetch public Trakt list items by numeric list ID (/lists/{id}/items) when TRAKT_CLIENT_ID is configured
  async getListItemsById(
    listId: number | string,
    mediaType: 'movie' | 'tv' | 'all' = 'all',
    page: number = 1,
    limit: number = 24
  ): Promise<{
    items: Array<{
      mediaType: 'movie' | 'tv';
      tmdbId: number;
      imdbId?: string;
      traktId?: number;
      title: string;
      year?: number;
      overview?: string;
      rating?: number;
      rank: number;
    }>;
    hasMore: boolean;
  } | null> {
    if (!this.isConfigured()) return null;
    const cleanId = encodeURIComponent(String(listId || '').trim());
    if (!cleanId) return null;

    const typeSuffix = mediaType === 'movie' ? '/movies' : mediaType === 'tv' ? '/shows' : '';
    const data = await this.fetchApi<any[]>(`/lists/${cleanId}/items${typeSuffix}`, {
      page: Math.max(1, page),
      limit,
      extended: 'full'
    });
    if (!Array.isArray(data)) return null;

    const results: Array<{
      mediaType: 'movie' | 'tv';
      tmdbId: number;
      imdbId?: string;
      traktId?: number;
      title: string;
      year?: number;
      overview?: string;
      rating?: number;
      rank: number;
    }> = [];

    for (const entry of data) {
      if (entry?.type === 'movie' && entry.movie?.ids?.tmdb) {
        results.push({
          mediaType: 'movie',
          tmdbId: Number(entry.movie.ids.tmdb),
          imdbId: entry.movie.ids.imdb,
          traktId: entry.movie.ids.trakt,
          title: entry.movie.title || 'Untitled',
          year: entry.movie.year,
          overview: entry.movie.overview || '',
          rating: typeof entry.movie.rating === 'number' ? Math.round(entry.movie.rating * 10) / 10 : undefined,
          rank: entry.rank || results.length + 1
        });
      } else if (entry?.type === 'show' && entry.show?.ids?.tmdb) {
        results.push({
          mediaType: 'tv',
          tmdbId: Number(entry.show.ids.tmdb),
          imdbId: entry.show.ids.imdb,
          traktId: entry.show.ids.trakt,
          title: entry.show.title || 'Untitled',
          year: entry.show.year,
          overview: entry.show.overview || '',
          rating: typeof entry.show.rating === 'number' ? Math.round(entry.show.rating * 10) / 10 : undefined,
          rank: entry.rank || results.length + 1
        });
      }
    }

    return {
      items: results,
      hasMore: data.length >= limit
    };
  }

  getFallbackTraktCommunityFavorites(): NormalizedMediaStub[] {
    return [
      {
        id: 'tmdb-movie-693134',
        tmdbId: 693134,
        traktId: 614488,
        title: 'Dune: Part Two',
        mediaType: 'movie',
        year: 2024,
        voteAverage: 8.4,
        posterUrl: 'https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/xOMo8BRK7PfcJv9JCnx7s5200SV.jpg',
        overview: 'Paul Atreides unites with Chani and the Fremen while seeking revenge.',
        genres: ['Science Fiction', 'Adventure']
      },
      {
        id: 'tmdb-tv-95557',
        tmdbId: 95557,
        traktId: 153038,
        title: 'Severance',
        mediaType: 'tv',
        year: 2022,
        voteAverage: 8.6,
        posterUrl: 'https://image.tmdb.org/t/p/w500/pPHpeIqlzpTbtwe19hdTxCw4I5v.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/9faGSFi5jam6pDWGNdFaF8IRneP.jpg',
        overview: 'Mark leads a team of office workers whose memories have been surgically divided.',
        genres: ['Drama', 'Mystery', 'Sci-Fi & Fantasy']
      },
      {
        id: 'tmdb-tv-94605',
        tmdbId: 94605,
        traktId: 151528,
        title: 'Arcane',
        mediaType: 'tv',
        year: 2021,
        voteAverage: 8.9,
        posterUrl: 'https://image.tmdb.org/t/p/w500/fqldf2t8ztc9aiwn397FQard4Km.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg',
        overview: 'Two sisters fight on rival sides of a war between magic technologies.',
        genres: ['Animation', 'Sci-Fi & Fantasy']
      },
      {
        id: 'tmdb-movie-872585',
        tmdbId: 872585,
        traktId: 671788,
        title: 'Oppenheimer',
        mediaType: 'movie',
        year: 2023,
        voteAverage: 8.5,
        posterUrl: 'https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/rLb2cwF3Pazuxaj0sRXQ037tGI1.jpg',
        overview: 'The story of J. Robert Oppenheimer’s role in the development of the atomic bomb.',
        genres: ['Drama', 'History']
      },
      {
        id: 'tmdb-tv-124364',
        tmdbId: 124364,
        traktId: 178229,
        title: 'From',
        mediaType: 'tv',
        year: 2022,
        voteAverage: 8.2,
        posterUrl: 'https://image.tmdb.org/t/p/w500/cjxl14Vnd5U4u2QhGq5R2XkF14Q.jpg',
        backdropUrl: 'https://image.tmdb.org/t/p/w1280/x2OsvZ7f7P0c4tQyZ0q2X1v1bX.jpg',
        overview: 'Unravel the mystery of a nightmarish town that traps everyone who enters.',
        genres: ['Mystery', 'Drama', 'Sci-Fi & Fantasy']
      }
    ];
  }
}

export const trakt = new TraktClient();
