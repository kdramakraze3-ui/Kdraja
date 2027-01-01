import { db } from './db.js';

const WETRAKR_BASE_URL = 'https://api.wetrakr.com';
const DEFAULT_WETRAKR_CLIENT_ID = '8bdcc88482e2f74c505d3900477eece7';

export interface WetrakrScrobbleEvent {
  mediaId: string;
  title: string;
  mediaType?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  progress?: number;
  action?: 'start' | 'pause' | 'stop' | 'watching';
  clientToken?: string;
}

export class WetrakrClient {
  isConfigured(): boolean {
    const s = db.getSettings();
    const id = (s as any).wetrakrClientId || DEFAULT_WETRAKR_CLIENT_ID;
    return Boolean(id && id.trim().length > 0);
  }

  getClientId(): string {
    const s = db.getSettings();
    const id = (s as any).wetrakrClientId || DEFAULT_WETRAKR_CLIENT_ID;
    return id ? id.trim() : '';
  }

  isConnected(): boolean {
    const s = db.getSettings();
    const hasToken = Boolean((s as any).wetrakrAccessToken && (s as any).wetrakrAccessToken.trim().length > 0);
    const hasUser = Boolean((s as any).wetrakrUsername && (s as any).wetrakrUsername.trim().length > 0);
    return Boolean((s as any).wetrakrConnected && (hasToken || hasUser));
  }

  getUsername(): string | null {
    const s = db.getSettings();
    return (s as any).wetrakrUsername?.trim() || null;
  }

  getAccessToken(): string | null {
    const s = db.getSettings();
    return (s as any).wetrakrAccessToken?.trim() || null;
  }

  async scrobbleWatchEvent(event: WetrakrScrobbleEvent): Promise<{ success: boolean; message?: string }> {
    const token = event.clientToken || this.getAccessToken();
    if (!token) {
      return { success: false, message: 'WeTrakr is not connected or missing access token' };
    }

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
      const endpoint = `${WETRAKR_BASE_URL}/scrobble/${action}`;
      const apiKey = this.getClientId();
      const wetrakrHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(apiKey ? { 'wetrakr-api-key': apiKey } : {})
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: wetrakrHeaders,
        body: JSON.stringify(payload)
      });

      if (!res.ok && res.status !== 404) {
        // Fallback to sync/history if /scrobble returns non-200
        if (progress >= 80 || action === 'stop') {
          await fetch(`${WETRAKR_BASE_URL}/sync/history`, {
            method: 'POST',
            headers: wetrakrHeaders,
            body: JSON.stringify(
              isMovie
                ? { movies: [{ title: event.title, ids: tmdbId ? { tmdb: tmdbId } : {}, watched_at: new Date().toISOString() }] }
                : {
                    shows: [
                      {
                        title: event.title,
                        ids: tmdbId ? { tmdb: tmdbId } : {},
                        seasons: [
                          {
                            number: event.seasonNumber || 1,
                            episodes: [{ number: event.episodeNumber || 1, watched_at: new Date().toISOString() }]
                          }
                        ]
                      }
                    ]
                  }
            )
          }).catch(() => {});
        }
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, message: err?.message || 'WeTrakr scrobble failed' };
    }
  }
}

export const wetrakr = new WetrakrClient();
