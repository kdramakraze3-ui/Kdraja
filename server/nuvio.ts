import { db } from './db.js';
import { WatchHistoryEntry } from './types.js';
import { parseRetryAfterHeader } from '../src/utils/nuvioReleaseArchitecture.js';

export interface NuvioAccountStatus {
  connected: boolean;
  apiUrl: string;
  userEmail?: string;
  userId?: string;
  profileName?: string;
  lastSyncedAt?: string;
  errorMessage?: string;
  syncCapabilities: {
    historyRead: boolean;
    historyWrite: boolean;
    progressRead: boolean;
    progressWrite: boolean;
  };
}

export class NuvioClient {
  private statusCache: { data: NuvioAccountStatus; expiresAt: number } | null = null;
  private statusInFlight: Promise<NuvioAccountStatus> | null = null;
  private rateLimitedUntilMs = 0;
  private readonly STATUS_CACHE_TTL_MS = 60 * 1000;

  private getSettings() {
    return db.getSettings();
  }

  invalidateStatusCache() {
    this.statusCache = null;
  }

  private noteRateLimit(res: Response) {
    if (res.status === 429) {
      const retryMs = parseRetryAfterHeader(res.headers.get('retry-after')) ?? 30_000;
      this.rateLimitedUntilMs = Math.max(this.rateLimitedUntilMs, Date.now() + retryMs);
    }
  }

  private async fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs: number = 4500): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      this.noteRateLimit(res);
      return res;
    } finally {
      clearTimeout(timer);
    }
  }

  isConfigured(): boolean {
    const s = this.getSettings();
    return Boolean(s.nuvioAccessToken && s.nuvioApiUrl);
  }

  async testConnection(apiUrl?: string, token?: string): Promise<{
    success: boolean;
    user?: any;
    error?: string;
  }> {
    const url = (apiUrl || this.getSettings().nuvioApiUrl || 'https://api.nuvio.tv').replace(/\/+$/, '');
    const authToken = token || this.getSettings().nuvioAccessToken;

    if (!authToken) {
      return {
        success: false,
        error: 'No Nuvio access token or credentials provided. Configure in Connections.'
      };
    }

    try {
      // 1. Check user info endpoint /auth/v1/user
      const userRes = await this.fetchWithTimeout(
        `${url}/auth/v1/user`,
        {
          headers: {
            Authorization: `Bearer ${authToken}`,
            apikey: authToken
          }
        },
        4000
      );

      if (userRes.ok) {
        const userData = await userRes.json();
        return {
          success: true,
          user: {
            id: userData.id,
            email: userData.email,
            profile: userData.user_metadata?.name || userData.email?.split('@')[0] || 'Nuvio User'
          }
        };
      }

      // If /auth/v1/user returned 401 or 403:
      if (userRes.status === 401 || userRes.status === 403) {
        return {
          success: false,
          error: `Authentication failed (HTTP ${userRes.status}): Invalid or expired Nuvio token.`
        };
      }

      // Fallback: Test /rest/v1/watch_history head or get
      const restRes = await this.fetchWithTimeout(
        `${url}/rest/v1/watch_history?select=id&limit=1`,
        {
          headers: {
            Authorization: `Bearer ${authToken}`,
            apikey: authToken
          }
        },
        4000
      );

      if (restRes.ok) {
        return {
          success: true,
          user: {
            id: 'nuvio-remote-user',
            profile: 'Nuvio Connected Session'
          }
        };
      }

      return {
        success: false,
        error: `Nuvio server responded with status HTTP ${restRes.status}. Ensure URL and Token are correct.`
      };
    } catch (err: any) {
      const isAbort = err?.name === 'AbortError';
      return {
        success: false,
        error: isAbort
          ? `Connection timed out reaching ${url}`
          : `Network error connecting to ${url}: ${err?.message || 'Host unreachable or CORS restricted'}`
      };
    }
  }

  async getStatus(forceRefresh: boolean = false): Promise<NuvioAccountStatus> {
    const s = this.getSettings();
    const isConf = Boolean(s.nuvioAccessToken && s.nuvioApiUrl);

    if (!isConf) {
      this.statusCache = null;
      return {
        connected: false,
        apiUrl: s.nuvioApiUrl || 'https://api.nuvio.tv',
        errorMessage: 'Nuvio account not connected. Enter your Nuvio access token or connect above.',
        syncCapabilities: {
          historyRead: false,
          historyWrite: false,
          progressRead: false,
          progressWrite: false
        }
      };
    }

    if (!forceRefresh && this.statusCache && this.statusCache.expiresAt > Date.now()) {
      return this.statusCache.data;
    }

    if (!forceRefresh && this.statusInFlight) {
      return this.statusInFlight;
    }

    const resolveStatus = async (): Promise<NuvioAccountStatus> => {
      const test = await this.testConnection();
      const status: NuvioAccountStatus = test.success
        ? {
            connected: true,
            apiUrl: s.nuvioApiUrl,
            userEmail: test.user?.email || s.nuvioEmail,
            userId: test.user?.id,
            profileName: test.user?.profile || 'Nuvio User',
            lastSyncedAt: new Date().toISOString(),
            syncCapabilities: {
              historyRead: true,
              historyWrite: true,
              progressRead: true,
              progressWrite: true
            }
          }
        : {
            connected: false,
            apiUrl: s.nuvioApiUrl,
            errorMessage: test.error,
            syncCapabilities: {
              historyRead: false,
              historyWrite: false,
              progressRead: false,
              progressWrite: false
            }
          };

      this.statusCache = {
        data: status,
        expiresAt: Date.now() + (test.success ? this.STATUS_CACHE_TTL_MS : 15 * 1000)
      };
      return status;
    };

    this.statusInFlight = resolveStatus().finally(() => {
      this.statusInFlight = null;
    });
    return this.statusInFlight;
  }

  async fetchWatchHistory(): Promise<{
    entries: Partial<WatchHistoryEntry>[];
    source: 'remote' | 'cached' | 'offline';
    error?: string;
  }> {
    const s = this.getSettings();
    if (!this.isConfigured()) {
      return {
        entries: [],
        source: 'offline',
        error: 'Nuvio is not connected. Local tracking is active.'
      };
    }

    if (Date.now() < this.rateLimitedUntilMs) {
      const waitSec = Math.max(1, Math.ceil((this.rateLimitedUntilMs - Date.now()) / 1000));
      return {
        entries: [],
        source: 'offline',
        error: `Nuvio API rate-limited; retrying after ${waitSec}s.`
      };
    }

    try {
      const url = `${s.nuvioApiUrl.replace(/\/+$/, '')}/rest/v1/watch_history?select=*&order=watched_at.desc&limit=50`;
      const res = await this.fetchWithTimeout(
        url,
        {
          headers: {
            Authorization: `Bearer ${s.nuvioAccessToken}`,
            apikey: s.nuvioAccessToken
          }
        },
        7500
      );

      if (!res.ok) {
        return {
          entries: [],
          source: 'offline',
          error: `Failed to fetch remote history: HTTP ${res.status}`
        };
      }

      const rows: any[] = await res.json();
      const entries: Partial<WatchHistoryEntry>[] = rows.map(r => ({
        nuvioEventId: r.id ? String(r.id) : undefined,
        mediaId: r.tmdb_id ? `tmdb-${r.media_type || 'movie'}-${r.tmdb_id}` : `nuvio-${r.media_id || r.id}`,
        title: r.title || r.name || 'Untitled',
        mediaType: r.media_type === 'tv' || r.season_number ? 'episode' : 'movie',
        seasonNumber: r.season_number,
        episodeNumber: r.episode_number,
        episodeTitle: r.episode_name || (r.episode_number ? `Episode ${r.episode_number}` : undefined),
        watchedAt: r.watched_at || r.created_at || new Date().toISOString(),
        progress: r.progress || 100,
        source: 'nuvio' as const,
        posterUrl: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : '',
        backdropUrl: r.backdrop_path ? `https://image.tmdb.org/t/p/w1280${r.backdrop_path}` : ''
      }));

      return { entries, source: 'remote' };
    } catch (err: any) {
      return {
        entries: [],
        source: 'offline',
        error: `Could not reach Nuvio server: ${err.message}`
      };
    }
  }

  async syncWatchProgressToNuvio(item: {
    mediaId: string;
    tmdbId?: number;
    season?: number;
    episode?: number;
    progressPercent: number;
  }): Promise<{ success: boolean; message: string }> {
    const s = this.getSettings();
    if (!this.isConfigured()) {
      return {
        success: false,
        message: 'Nuvio is not connected. Saved to local tracker.'
      };
    }

    if (Date.now() < this.rateLimitedUntilMs) {
      const waitSec = Math.max(1, Math.ceil((this.rateLimitedUntilMs - Date.now()) / 1000));
      return {
        success: false,
        message: `Nuvio API rate-limited; cooldown active (${waitSec}s). Saved locally.`
      };
    }

    try {
      const url = `${s.nuvioApiUrl.replace(/\/+$/, '')}/rest/v1/watch_progress`;
      const res = await this.fetchWithTimeout(
        url,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${s.nuvioAccessToken}`,
            apikey: s.nuvioAccessToken,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates'
          },
          body: JSON.stringify({
            media_id: item.mediaId,
            tmdb_id: item.tmdbId,
            season_number: item.season,
            episode_number: item.episode,
            progress: item.progressPercent,
            updated_at: new Date().toISOString()
          })
        },
        4500
      );

      if (res.ok) {
        return { success: true, message: 'Synchronized with Nuvio cloud progress.' };
      }

      return {
        success: false,
        message: `Nuvio returned status ${res.status}. Maintained in local database.`
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Sync network failure: ${err.message}. Maintained locally.`
      };
    }
  }
}

export const nuvio = new NuvioClient();
