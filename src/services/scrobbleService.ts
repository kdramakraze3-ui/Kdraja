import { getTokenData, getEffectiveServiceConfig, universalHttp } from './accountsAuth.js';
import { api } from './api.js';

export const BINGECAT_SYNC_STORAGE_KEY = 'pineapple_token_bingecat';
export const BINGECAT_DEFAULT_PROFILE_ID = '50312';

export interface BingecatSyncConfig {
  access_token?: string;
  client_id?: string;
  profile_id?: string;
  connected_at?: string;
}

export function getBingecatSyncConfig(): BingecatSyncConfig {
  try {
    const raw = localStorage.getItem(BINGECAT_SYNC_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      access_token: typeof parsed?.access_token === 'string' ? parsed.access_token : undefined,
      client_id: typeof parsed?.client_id === 'string' ? parsed.client_id : undefined,
      profile_id: typeof parsed?.profile_id === 'string' && parsed.profile_id.trim()
        ? parsed.profile_id.trim()
        : BINGECAT_DEFAULT_PROFILE_ID,
      connected_at: typeof parsed?.connected_at === 'string' ? parsed.connected_at : undefined
    };
  } catch {
    return { profile_id: BINGECAT_DEFAULT_PROFILE_ID };
  }
}

export function saveBingecatSyncConfig(config: Partial<BingecatSyncConfig>) {
  const existing = getBingecatSyncConfig();
  const merged: BingecatSyncConfig = {
    ...existing,
    ...config,
    profile_id: config.profile_id?.trim() || existing.profile_id || BINGECAT_DEFAULT_PROFILE_ID,
    connected_at: existing.connected_at || new Date().toISOString()
  };
  localStorage.setItem(BINGECAT_SYNC_STORAGE_KEY, JSON.stringify(merged));
}

export function clearBingecatSyncConfig() {
  localStorage.removeItem(BINGECAT_SYNC_STORAGE_KEY);
}

export interface ScrobbleEventParams {
  mediaId: string;
  title: string;
  mediaType?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  progress: number; // 0 to 100
  duration?: number;
  completedEpisode?: boolean;
}

interface ScrobbleSessionState {
  key: string;
  lastAction?: 'start' | 'pause' | 'stop' | 'watching';
  lastProgress?: number;
  lastScrobbleTime?: number;
  completed?: boolean;
}

class ScrobbleService {
  private session: ScrobbleSessionState | null = null;

  private getSessionKey(params: ScrobbleEventParams): string {
    const isTv = params.mediaType === 'tv' || params.seasonNumber !== undefined;
    return isTv
      ? `tv:${params.mediaId}:${params.seasonNumber || 1}:${params.episodeNumber || 1}`
      : `movie:${params.mediaId}`;
  }

  private getOrInitSession(params: ScrobbleEventParams): ScrobbleSessionState {
    const key = this.getSessionKey(params);
    if (!this.session || this.session.key !== key) {
      this.session = {
        key,
        lastProgress: 0,
        lastScrobbleTime: 0,
        completed: false
      };
    }
    return this.session;
  }

  hasConnectedTrackers(): boolean {
    try {
      const trakt = getTokenData('trakt');
      const simkl = getTokenData('simkl');
      const wetrakr = getTokenData('wetrakr');
      const bingecat = getBingecatSyncConfig();
      return Boolean(
        trakt.access_token ||
        simkl.access_token ||
        wetrakr.access_token ||
        (bingecat.access_token && bingecat.client_id)
      );
    } catch {
      return false;
    }
  }

  async onPlay(params: ScrobbleEventParams): Promise<void> {
    try {
      const sess = this.getOrInitSession(params);
      if (sess.completed && params.progress >= 90) return;
      if (sess.lastAction === 'start' && Date.now() - (sess.lastScrobbleTime || 0) < 15000) return;

      sess.lastAction = 'start';
      sess.lastScrobbleTime = Date.now();
      sess.lastProgress = params.progress;

      await this.dispatchScrobble(params, 'start');
    } catch (err) {
      console.warn('[ScrobbleService] onPlay error:', err);
    }
  }

  async onPause(params: ScrobbleEventParams): Promise<void> {
    try {
      const sess = this.getOrInitSession(params);
      if (sess.lastAction === 'pause' || sess.completed) return;

      sess.lastAction = 'pause';
      sess.lastScrobbleTime = Date.now();
      sess.lastProgress = params.progress;

      await this.dispatchScrobble(params, 'pause');
    } catch (err) {
      console.warn('[ScrobbleService] onPause error:', err);
    }
  }

  async onProgress(params: ScrobbleEventParams): Promise<void> {
    try {
      const sess = this.getOrInitSession(params);
      const now = Date.now();
      const pct = Math.min(100, Math.max(0, params.progress));

      if (params.completedEpisode || pct >= 80) {
        if (!sess.completed) {
          sess.completed = true;
          sess.lastAction = 'stop';
          sess.lastScrobbleTime = now;
          sess.lastProgress = pct;
          await this.dispatchScrobble(params, 'stop');
        }
        return;
      }

      const elapsed = now - (sess.lastScrobbleTime || 0);
      const progressDiff = Math.abs(pct - (sess.lastProgress || 0));

      if (elapsed < 30000 && progressDiff < 5) return;

      sess.lastAction = 'watching';
      sess.lastScrobbleTime = now;
      sess.lastProgress = pct;

      await this.dispatchScrobble(params, 'watching');
    } catch (err) {
      console.warn('[ScrobbleService] onProgress error:', err);
    }
  }

  async onComplete(params: ScrobbleEventParams): Promise<void> {
    try {
      const sess = this.getOrInitSession(params);
      sess.completed = true;
      sess.lastAction = 'stop';
      sess.lastScrobbleTime = Date.now();
      sess.lastProgress = 100;

      await this.dispatchScrobble({ ...params, progress: 100 }, 'stop');
    } catch (err) {
      console.warn('[ScrobbleService] onComplete error:', err);
    }
  }

  private async dispatchScrobble(
    params: ScrobbleEventParams,
    action: 'start' | 'pause' | 'stop' | 'watching'
  ): Promise<void> {
    try {
      const trakt = getTokenData('trakt');
      const simkl = getTokenData('simkl');
      const wetrakr = getTokenData('wetrakr');
      const bingecat = getBingecatSyncConfig();

      const matchTmdb = params.mediaId?.match(/tmdb-(movie|tv)-(\d+)/) || params.mediaId?.match(/(\d+)$/);
      const numericTmdbId = matchTmdb ? parseInt(matchTmdb[matchTmdb.length - 1], 10) : undefined;
      const isTv = params.mediaType === 'tv' || params.seasonNumber !== undefined;
      const isMovie = !isTv;
      const progress = Math.min(100, Math.max(0, params.progress));

      api.scrobble({
        mediaId: params.mediaId,
        title: params.title,
        mediaType: isTv ? 'tv' : 'movie',
        seasonNumber: isTv ? params.seasonNumber || 1 : undefined,
        episodeNumber: isTv ? params.episodeNumber || 1 : undefined,
        progress,
        action,
        clientTokens: {
          trakt: trakt.access_token,
          simkl: simkl.access_token,
          wetrakr: wetrakr.access_token,
          bingecat: bingecat.access_token,
          bingecatClientId: bingecat.client_id,
          bingecatProfileId: bingecat.profile_id || BINGECAT_DEFAULT_PROFILE_ID
        }
      }).catch(() => {});

      if (trakt.access_token) {
        const cfg = getEffectiveServiceConfig('trakt');
        const traktEndpoint =
          action === 'pause'
            ? 'https://api.trakt.tv/scrobble/pause'
            : action === 'stop' || progress >= 80
            ? 'https://api.trakt.tv/scrobble/stop'
            : 'https://api.trakt.tv/scrobble/start';

        const payload: any = {
          progress,
          app_version: '1.0.0',
          app_date: new Date().toISOString().split('T')[0]
        };

        if (isMovie) {
          payload.movie = {
            title: params.title,
            ids: numericTmdbId ? { tmdb: numericTmdbId } : {}
          };
        } else {
          payload.show = {
            title: params.title,
            ids: numericTmdbId ? { tmdb: numericTmdbId } : {}
          };
          payload.episode = {
            season: params.seasonNumber || 1,
            number: params.episodeNumber || 1
          };
        }

        universalHttp(traktEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'trakt-api-version': '2',
            'trakt-api-key': cfg.clientId,
            Authorization: `Bearer ${trakt.access_token}`
          },
          body: JSON.stringify(payload)
        }).catch(() => {});
      }

      if (simkl.access_token && (action === 'stop' || progress >= 80 || action === 'start')) {
        const cfg = getEffectiveServiceConfig('simkl');
        const body: any = {};
        const nowIso = new Date().toISOString();

        if (isMovie) {
          body.movies = [
            {
              title: params.title,
              ids: numericTmdbId ? { tmdb: numericTmdbId } : {},
              watched_at: nowIso
            }
          ];
        } else {
          body.shows = [
            {
              title: params.title,
              ids: numericTmdbId ? { tmdb: numericTmdbId } : {},
              seasons: [
                {
                  number: params.seasonNumber || 1,
                  episodes: [{ number: params.episodeNumber || 1, watched_at: nowIso }]
                }
              ]
            }
          ];
        }

        universalHttp('https://api.simkl.com/sync/history', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'simkl-api-key': cfg.clientId,
            Authorization: `Bearer ${simkl.access_token}`
          },
          body: JSON.stringify(body)
        }).catch(() => {});
      }

      if (wetrakr.access_token) {
        const wetrakrAction = action === 'pause' ? 'pause' : action === 'stop' || progress >= 80 ? 'stop' : 'start';
        const payload: any = {
          progress,
          app_version: '1.0.0',
          app_date: new Date().toISOString().split('T')[0]
        };

        if (isMovie) {
          payload.movie = {
            title: params.title,
            ids: numericTmdbId ? { tmdb: numericTmdbId } : {}
          };
        } else {
          payload.show = {
            title: params.title,
            ids: numericTmdbId ? { tmdb: numericTmdbId } : {}
          };
          payload.episode = {
            season: params.seasonNumber || 1,
            number: params.episodeNumber || 1
          };
        }

        const wetrakrCfg = getEffectiveServiceConfig('wetrakr');
        const wetrakrHeaders: Record<string, string> = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${wetrakr.access_token}`,
          ...(wetrakrCfg.clientId ? { 'wetrakr-api-key': wetrakrCfg.clientId } : {})
        };

        universalHttp(`https://api.wetrakr.com/scrobble/${wetrakrAction}`, {
          method: 'POST',
          headers: wetrakrHeaders,
          body: JSON.stringify(payload)
        }).catch(() => {
          if (action === 'stop' || progress >= 80) {
            universalHttp('https://api.wetrakr.com/sync/history', {
              method: 'POST',
              headers: wetrakrHeaders,
              body: JSON.stringify(
                isMovie
                  ? { movies: [{ title: params.title, ids: numericTmdbId ? { tmdb: numericTmdbId } : {}, watched_at: new Date().toISOString() }] }
                  : {
                      shows: [
                        {
                          title: params.title,
                          ids: numericTmdbId ? { tmdb: numericTmdbId } : {},
                          seasons: [
                            {
                              number: params.seasonNumber || 1,
                              episodes: [{ number: params.episodeNumber || 1, watched_at: new Date().toISOString() }]
                            }
                          ]
                        }
                      ]
                    }
              )
            }).catch(() => {});
          }
        });
      }

      if (
        bingecat.access_token &&
        bingecat.client_id &&
        numericTmdbId &&
        (action === 'stop' || progress >= 80)
      ) {
        const profileId = (bingecat.profile_id || BINGECAT_DEFAULT_PROFILE_ID).trim();
        const watchedAt = new Date().toISOString();
        const bcPayload = isMovie
          ? { movies: [{ ids: { tmdb: numericTmdbId }, watched_at: watchedAt }] }
          : {
              shows: [
                {
                  ids: { tmdb: numericTmdbId },
                  seasons: [
                    {
                      number: params.seasonNumber || 1,
                      episodes: [{ number: params.episodeNumber || 1, watched_at: watchedAt }]
                    }
                  ]
                }
              ]
            };
        universalHttp(`https://bingecat.com/api/v1/profiles/${encodeURIComponent(profileId)}/sync/history`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${bingecat.access_token}`,
            'bingecat-api-key': bingecat.client_id,
            'bingecat-api-version': '1'
          },
          body: JSON.stringify(bcPayload)
        }).catch(() => {});
      }
    } catch (err) {
      console.warn('[ScrobbleService] Dispatch warning:', err);
    }
  }
}

export const scrobbleService = new ScrobbleService();
