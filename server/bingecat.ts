import { db } from './db.js';

export const BINGECAT_API_BASE = 'https://bingecat.com';
export const BINGECAT_DEFAULT_PROFILE_ID = '50312';

export interface BingecatScrobbleEvent {
  mediaId: string;
  title: string;
  mediaType?: string;
  imdbId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  progress?: number;
  action?: 'start' | 'pause' | 'stop' | 'watching';
  watchedAt?: string;
  clientToken?: string;
  clientId?: string;
  profileId?: string;
}

export interface BingecatHistoryBatch {
  movies?: Array<{
    ids: { tmdb?: number; imdb?: string };
    watched_at: string;
  }>;
  shows?: Array<{
    ids: { tmdb?: number; imdb?: string };
    seasons: Array<{
      number: number;
      episodes: Array<{
        number: number;
        watched_at: string;
      }>;
    }>;
  }>;
}

export function extractBingecatIds(mediaId: string, imdbId?: string): { tmdb?: number; imdb?: string } {
  const ids: { tmdb?: number; imdb?: string } = {};
  const raw = String(mediaId || '').trim();
  const cleanImdb = String(imdbId || '').trim();

  if (/^tt\d+$/i.test(cleanImdb)) {
    ids.imdb = cleanImdb.toLowerCase();
  } else if (/^tt\d+$/i.test(raw)) {
    ids.imdb = raw.toLowerCase();
  }

  const tmdbMatch = raw.match(/tmdb-(?:movie|tv)-(\d+)/i) || raw.match(/^tmdb:(\d+)/i) || raw.match(/^(\d+)$/);
  if (tmdbMatch) {
    const parsed = parseInt(tmdbMatch[1], 10);
    if (Number.isInteger(parsed) && parsed > 0) ids.tmdb = parsed;
  }

  return ids;
}

export function shouldSyncToBingecat(event: Pick<BingecatScrobbleEvent, 'action' | 'progress'>): boolean {
  const progress = Math.min(100, Math.max(0, Number(event.progress ?? 100)));
  return event.action === 'stop' || progress >= 80;
}

export function buildBingecatHistoryUrl(profileId?: string | null): string {
  const cleanProfile = String(profileId || '').trim();
  if (cleanProfile && /^[A-Za-z0-9_-]+$/.test(cleanProfile)) {
    return `${BINGECAT_API_BASE}/api/v1/profiles/${encodeURIComponent(cleanProfile)}/sync/history`;
  }
  return `${BINGECAT_API_BASE}/api/v1/sync/history`;
}

export function buildBingecatHistoryPayload(event: BingecatScrobbleEvent): BingecatHistoryBatch | null {
  const ids = extractBingecatIds(event.mediaId, event.imdbId);
  if (!ids.tmdb && !ids.imdb) return null;

  const isMovie =
    event.mediaType === 'movie' ||
    (/tmdb-movie-/i.test(event.mediaId) && event.mediaType !== 'tv' && event.mediaType !== 'series');
  const watchedAt = event.watchedAt || new Date().toISOString();

  if (isMovie) {
    return {
      movies: [{ ids, watched_at: watchedAt }],
    };
  }

  return {
    shows: [
      {
        ids,
        seasons: [
          {
            number: Number.isInteger(event.seasonNumber) && (event.seasonNumber as number) >= 0 ? (event.seasonNumber as number) : 1,
            episodes: [
              {
                number: Number.isInteger(event.episodeNumber) && (event.episodeNumber as number) >= 1 ? (event.episodeNumber as number) : 1,
                watched_at: watchedAt,
              },
            ],
          },
        ],
      },
    ],
  };
}

export class BingeCatClient {
  getClientId(): string | null {
    const s = db.getSettings() as any;
    return s?.bingecatClientId?.trim() || null;
  }

  getAccessToken(): string | null {
    const s = db.getSettings() as any;
    return s?.bingecatAccessToken?.trim() || null;
  }

  getProfileId(): string {
    const s = db.getSettings() as any;
    return s?.bingecatProfileId?.trim() || BINGECAT_DEFAULT_PROFILE_ID;
  }

  isConnected(): boolean {
    return Boolean(this.getAccessToken() && this.getClientId());
  }

  async scrobbleWatchEvent(event: BingecatScrobbleEvent): Promise<{ success: boolean; skipped?: boolean; message?: string }> {
    if (!shouldSyncToBingecat(event)) {
      return { success: false, skipped: true, message: 'BingeCat syncs completed plays (stop or >=80% progress).' };
    }

    const token = (event.clientToken || this.getAccessToken() || '').trim();
    const clientId = (event.clientId || this.getClientId() || '').trim();
    if (!token || !clientId) {
      return { success: false, message: 'BingeCat access token and client ID are required for history sync.' };
    }

    const payload = buildBingecatHistoryPayload(event);
    if (!payload) {
      return { success: false, message: 'No TMDB or IMDb ID available for BingeCat history sync.' };
    }

    const profileId = (event.profileId || this.getProfileId()).trim();
    const url = buildBingecatHistoryUrl(profileId);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
          'bingecat-api-key': clientId,
          'bingecat-api-version': '1',
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        return { success: false, message: `BingeCat HTTP ${res.status}: ${text || 'History sync failed'}` };
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, message: err?.message || 'BingeCat history sync failed' };
    }
  }
}

export const bingecat = new BingeCatClient();
