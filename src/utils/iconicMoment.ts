export interface IconicMomentStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface IconicMomentEligibilityInput {
  mediaType: 'tv' | 'movie';
  status?: string | null;
  releaseDate?: string | null;
  now?: Date;
}

const STORAGE_PREFIX = 'pineapple:iconic-moment-seen:';

const COMPLETED_TV_STATUS_RE = /^(?:ended|canceled|cancelled|completed|finished)$/i;
const RELEASED_MOVIE_STATUS_RE = /^released$/i;
const UNRELEASED_MOVIE_STATUS_RE =
  /^(?:rumored|planned|in\s*production|post\s*production|canceled|cancelled|upcoming|announced)$/i;

/**
 * Gates iconic moment auto-play:
 * - TV series: ONLY when the series is complete/ended/canceled/finished.
 * - Movies: ONLY when released (status === 'Released', or past release date when status is absent).
 */
export function isEligibleForIconicMoment(input: IconicMomentEligibilityInput): boolean {
  const status = typeof input.status === 'string' ? input.status.trim() : '';

  if (input.mediaType === 'tv') {
    if (!status) return false;
    return COMPLETED_TV_STATUS_RE.test(status);
  }

  if (input.mediaType === 'movie') {
    if (status) {
      if (RELEASED_MOVIE_STATUS_RE.test(status)) return true;
      if (UNRELEASED_MOVIE_STATUS_RE.test(status)) return false;
      return false;
    }
    const rawDate = typeof input.releaseDate === 'string' ? input.releaseDate.trim() : '';
    if (!/^\d{4}-\d{2}-\d{2}/.test(rawDate)) return false;
    const todayIso = (input.now ?? new Date()).toISOString().slice(0, 10);
    return rawDate.slice(0, 10) <= todayIso;
  }

  return false;
}

export function getIconicMomentStorageKey(
  mediaId: string | number,
  seasonNumber: number | 'movie'
): string {
  const cleanId = String(mediaId || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9:_-]/g, '');
  if (seasonNumber === 'movie') {
    return `${STORAGE_PREFIX}${cleanId}:movie`;
  }
  const cleanSeason = Math.max(0, Math.floor(Number.isFinite(seasonNumber) ? seasonNumber : 0));
  return `${STORAGE_PREFIX}${cleanId}:s${cleanSeason}`;
}

export function hasSeenIconicMoment(
  mediaId: string | number,
  seasonNumber: number | 'movie',
  storage?: IconicMomentStorageLike | null
): boolean {
  const store =
    storage !== undefined ? storage : typeof window !== 'undefined' ? window.localStorage : null;
  if (!store || !mediaId) return false;
  try {
    return store.getItem(getIconicMomentStorageKey(mediaId, seasonNumber)) === '1';
  } catch {
    return false;
  }
}

export function markIconicMomentSeen(
  mediaId: string | number,
  seasonNumber: number | 'movie',
  storage?: IconicMomentStorageLike | null
): void {
  const store =
    storage !== undefined ? storage : typeof window !== 'undefined' ? window.localStorage : null;
  if (!store || !mediaId) return;
  try {
    store.setItem(getIconicMomentStorageKey(mediaId, seasonNumber), '1');
  } catch {
    // ignore storage quota errors
  }
}

export function shouldAutoPlayIconicMoment(params: {
  hasMoment: boolean;
  alreadySeen: boolean;
  isTrailerPlaying: boolean;
}): boolean {
  return params.hasMoment && !params.alreadySeen && !params.isTrailerPlaying;
}
