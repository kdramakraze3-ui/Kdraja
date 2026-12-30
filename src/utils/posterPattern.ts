/**
 * Poster URL Pattern Utility
 * Manages custom poster URL pattern from Settings (saved in localStorage).
 */

export const POSTER_PATTERN_STORAGE_KEY = 'poster_url_pattern';
export const POSTER_ORIENTATION_STORAGE_KEY = 'poster_orientation';
export type PosterOrientation = 'portrait' | 'landscape';

export const DEFAULT_POSTER_URL_PATTERN = '';
export const DEFAULT_POSTER_ORIENTATION: PosterOrientation = 'landscape';

export function hasCustomPosterOrientation(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const saved = localStorage.getItem(POSTER_ORIENTATION_STORAGE_KEY);
    return saved === 'portrait' || saved === 'landscape';
  } catch {
    return false;
  }
}

export function getPosterOrientation(): PosterOrientation {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_POSTER_ORIENTATION;
    const saved = localStorage.getItem(POSTER_ORIENTATION_STORAGE_KEY);
    if (saved === 'landscape' || saved === 'portrait') return saved;
    return DEFAULT_POSTER_ORIENTATION;
  } catch {
    return DEFAULT_POSTER_ORIENTATION;
  }
}

export function setPosterOrientation(orientation: PosterOrientation): PosterOrientation {
  const next: PosterOrientation = orientation === 'landscape' ? 'landscape' : 'portrait';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(POSTER_ORIENTATION_STORAGE_KEY, next);
      window.dispatchEvent(
        new CustomEvent('poster-orientation-changed', {
          detail: next
        })
      );
    }
  } catch (err) {
    console.warn('[PosterPattern] Failed to save poster orientation:', err);
  }
  return next;
}

export function normalizePosterPatternInput(raw: string): string {
  let trimmed = (raw || '').trim();
  if (!trimmed) return '';

  const protoIdx = trimmed.search(/https?:\/\//i);
  if (protoIdx > 0 && !/[/?=&]/.test(trimmed.slice(0, protoIdx))) {
    trimmed = trimmed.slice(protoIdx);
  }

  const unescaped = trimmed
    .replace(/%7b/gi, '{')
    .replace(/%7d/gi, '}')
    .replace(/%7c/gi, '|');

  // If the user already entered template placeholders, keep as-is
  // (for Pictorium URLs, widen bare /{tmdb_id} to /{tmdb_id|imdb_id|id} so IMDb-only catalogs still work)
  if (/\{[a-z_|?]+\}/i.test(unescaped)) {
    if (/pictorium/i.test(trimmed) && /\/\{tmdb_id\}(?=[/?#]|$)/i.test(unescaped)) {
      return trimmed
        .replace(/%7b/gi, '{')
        .replace(/%7d/gi, '}')
        .replace(/\/\{tmdb_id\}(?=[/?#]|$)/i, '/{tmdb_id|imdb_id|id}');
    }
    return trimmed;
  }

  // Allow pasting a URL without protocol
  const withScheme = /^pictorium\./i.test(trimmed)
    ? `https://${trimmed}`
    : /^img\.rpdb\.to/i.test(trimmed) || /^images\.metahub\.space/i.test(trimmed)
    ? `https://${trimmed}`
    : trimmed;

  try {
    const parsed = new URL(withScheme);
    // Strip transient refresh token param if copied from a live rendered poster URL
    parsed.searchParams.delete('r');

    // Concrete Pictorium poster/thumbnail URL: https://pictorium.elfhosted.com/api/poster|thumbnail|thumb/movie/1003598?u=...
    const posterPathMatch = parsed.pathname.match(/^(.*\/api\/(?:poster|thumbnail|thumb))\/(movie|series|tv)\/([^/?#]+)\/?$/i);
    if (posterPathMatch) {
      const prefix = posterPathMatch[1];
      parsed.pathname = `${prefix}/{type}/{tmdb_id|imdb_id|id}`;
      return parsed
        .toString()
        .replace(/%7B/gi, '{')
        .replace(/%7D/gi, '}')
        .replace(/%7C/gi, '|');
    }

    // Pictorium base/config URL: https://pictorium.elfhosted.com?u=... or https://pictorium.elfhosted.com/api/poster?u=...
    const isPictoriumHost = /pictorium/i.test(parsed.hostname) || /\/api\/(?:poster|thumbnail|thumb)\/?$/i.test(parsed.pathname);
    if (isPictoriumHost) {
      const cleanPath = parsed.pathname.replace(/\/+$/, '');
      if (!cleanPath || cleanPath === '/api' || cleanPath === '/api/poster' || cleanPath === '/api/thumbnail' || cleanPath === '/api/thumb') {
        parsed.pathname = '/api/poster/{type}/{tmdb_id|imdb_id|id}';
        return parsed
          .toString()
          .replace(/%7B/gi, '{')
          .replace(/%7D/gi, '}')
          .replace(/%7C/gi, '|');
      }
    }

    // RPDB (Rating Poster Database) URL: e.g. https://img.rpdb.to/poster/tt0111161?apikey=... or https://img.rpdb.to/poster/en/movies/tt0111161.jpg?apikey=...
    if (/rpdb\.to/i.test(parsed.hostname)) {
      let pathname = parsed.pathname;
      pathname = pathname.replace(/\/tt\d+/i, '/{imdb_id}');
      pathname = pathname.replace(/\/(movies?|shows?|series|tv)\//i, '/{type}/');
      parsed.pathname = pathname;
      return parsed
        .toString()
        .replace(/%7B/gi, '{')
        .replace(/%7D/gi, '}')
        .replace(/%7C/gi, '|');
    }

    // MetaHub URL: e.g. https://images.metahub.space/poster/medium/tt0111161/img
    if (/metahub\.space/i.test(parsed.hostname)) {
      let pathname = parsed.pathname;
      pathname = pathname.replace(/\/tt\d+/i, '/{imdb_id}');
      parsed.pathname = pathname;
      return parsed
        .toString()
        .replace(/%7B/gi, '{')
        .replace(/%7D/gi, '}')
        .replace(/%7C/gi, '|');
    }

    // Generic URL containing a concrete IMDb ID (tt\d+)
    let genericPath = parsed.pathname;
    if (/\/tt\d+/i.test(genericPath)) {
      genericPath = genericPath.replace(/\/tt\d+/i, '/{imdb_id}');
      parsed.pathname = genericPath;
      return parsed
        .toString()
        .replace(/%7B/gi, '{')
        .replace(/%7D/gi, '}')
        .replace(/%7C/gi, '|');
    }
  } catch {
    // Non-URL custom input — keep trimmed string
  }

  // If input contains tt\d+ but wasn't parsed as absolute URL
  if (/tt\d+/i.test(trimmed)) {
    return trimmed.replace(/tt\d+/i, '{imdb_id}');
  }

  return trimmed;
}

export function hasCustomPosterUrlPattern(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const saved = localStorage.getItem(POSTER_PATTERN_STORAGE_KEY);
    return Boolean(saved && saved.trim());
  } catch {
    return false;
  }
}

export function getPosterUrlPattern(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_POSTER_URL_PATTERN;
    const saved = localStorage.getItem(POSTER_PATTERN_STORAGE_KEY);
    if (saved && saved.trim()) {
      return normalizePosterPatternInput(saved);
    }
    return DEFAULT_POSTER_URL_PATTERN;
  } catch {
    return DEFAULT_POSTER_URL_PATTERN;
  }
}

export function setPosterUrlPattern(pattern: string): string {
  const normalized = normalizePosterPatternInput(pattern);
  try {
    if (typeof window === 'undefined' || !window.localStorage) return normalized;
    if (normalized) {
      localStorage.setItem(POSTER_PATTERN_STORAGE_KEY, normalized);
    } else {
      localStorage.removeItem(POSTER_PATTERN_STORAGE_KEY);
    }
    // Notify all active poster cards, hero views, event spotlights, and refresh listeners immediately
    window.dispatchEvent(
      new CustomEvent('poster-pattern-changed', {
        detail: normalized
      })
    );
  } catch (err) {
    console.warn('[PosterPattern] Failed to save poster URL pattern:', err);
  }
  return normalized;
}

export function buildPosterFromPattern(
  pattern: string,
  media: {
    mediaType?: string;
    tmdbId?: string | number;
    imdbId?: string;
    tvdbId?: string | number;
    id?: string;
  },
  shape: 'portrait' | 'poster' | 'landscape' | 'thumbnail' | 'still' | 'square' = 'portrait'
): string | null {
  const rawPattern = (pattern || '').trim();
  if (!rawPattern) return null;

  const decodedPattern = rawPattern
    .replace(/%7b/gi, '{')
    .replace(/%7d/gi, '}')
    .replace(/%7c/gi, '|');

  // Resolve {type}: 'movie' or 'series'
  const rawType = (media.mediaType || 'movie').toLowerCase();
  const type = rawType === 'tv' || rawType === 'series' || rawType === 'show' ? 'series' : 'movie';

  const rawIdStr = media.id ? String(media.id).trim() : '';

  // Resolve {tmdb_id}
  let tmdbId = '';
  if (media.tmdbId !== undefined && media.tmdbId !== null && media.tmdbId !== '') {
    tmdbId = String(media.tmdbId).trim();
  } else if (rawIdStr) {
    const match = rawIdStr.match(/(?:tmdb-(?:movie|tv)-|tmdb:|^)(\d+)$/i);
    if (match) {
      tmdbId = match[1];
    } else if (/^\d+$/.test(rawIdStr)) {
      tmdbId = rawIdStr;
    }
  }

  // Resolve {imdb_id}
  let imdbId = '';
  if (media.imdbId && /^tt\d+/i.test(media.imdbId)) {
    imdbId = media.imdbId.trim();
  } else if (rawIdStr && /^tt\d+/i.test(rawIdStr)) {
    imdbId = rawIdStr;
  }

  // Resolve {tvdb_id}
  let tvdbId = '';
  if (media.tvdbId !== undefined && media.tvdbId !== null && media.tvdbId !== '') {
    tvdbId = String(media.tvdbId).trim();
  } else if (/^tvdb:/i.test(rawIdStr)) {
    tvdbId = rawIdStr.slice(5).trim();
  }

  // Resolve clean fallback {id}, {id_type}, and RPDB-style {typed_id}.
  // Never strip kitsu:/anilist:/mal:/anidb:/tvdb: into a bare integer for {id},
  // because poster providers like Pictorium treat bare integers as TMDB IDs.
  const isTmdbLikePrefix = /^(?:tmdb-(?:movie|tv)-|(?:movie|tv|series)-|tmdb:)/i.test(rawIdStr);
  const tmdbStripped = isTmdbLikePrefix
    ? rawIdStr
        .replace(/^tmdb-(?:movie|tv)-/i, '')
        .replace(/^(?:movie|tv|series)-/i, '')
        .replace(/^tmdb:/i, '')
    : rawIdStr;
  const safeFallbackId = /^(?:tt\d+|\d+)$/i.test(tmdbStripped) ? tmdbStripped : '';
  const combinedId = tmdbId || imdbId || safeFallbackId;

  const idType = imdbId
    ? 'imdb'
    : tmdbId
    ? 'tmdb'
    : tvdbId
    ? 'tvdb'
    : rawIdStr.includes(':')
    ? rawIdStr.split(':')[0].toLowerCase()
    : 'unknown';

  const typedId =
    idType === 'imdb'
      ? imdbId
      : idType === 'tmdb' || idType === 'tvdb'
      ? `${type}-${tmdbId || tvdbId || combinedId}`
      : combinedId;

  const normalizedShape = shape === 'landscape' ? 'landscape' : shape === 'thumbnail' ? 'thumbnail' : shape === 'still' ? 'still' : shape === 'square' ? 'square' : 'portrait';
  const values: Record<string, string> = {
    id: combinedId,
    id_type: idType,
    typed_id: typedId,
    type,
    shape: normalizedShape,
    portrait: normalizedShape,
    thumbnail: normalizedShape,
    landscape: normalizedShape,
    tmdb_id: tmdbId,
    imdb_id: imdbId,
    tvdb_id: tvdbId,
    kitsu_id: /^kitsu:/i.test(rawIdStr) ? rawIdStr.slice(6) : '',
    anilist_id: /^anilist:/i.test(rawIdStr) ? rawIdStr.slice(8) : '',
    mal_id: /^mal:/i.test(rawIdStr) ? rawIdStr.slice(4) : '',
    anidb_id: /^anidb:/i.test(rawIdStr) ? rawIdStr.slice(6) : ''
  };

  const isPictoriumPattern = /pictorium/i.test(decodedPattern);
  const patternForResolve = isPictoriumPattern
    ? decodedPattern.replace(/\/\{tmdb_id\}(?=[/?#]|$)/i, '/{tmdb_id|imdb_id|id}')
    : decodedPattern;

  let missingRequired = false;
  let resolved = patternForResolve.replace(
    /\{([a-z_]+(?:\|[a-z_]+)*)(\?)?\}/g,
    (fullToken, expr: string, optionalFlag?: string) => {
      const keys = expr.split('|');
      if (keys.length > 1) {
        const found = keys.map(k => values[k]).find(v => v !== undefined && v !== '');
        if (!found) {
          if (!optionalFlag) missingRequired = true;
          return '';
        }
        return found;
      }
      const key = keys[0];
      if (!(key in values)) {
        return fullToken;
      }
      const val = values[key];
      if (!val && !optionalFlag) {
        missingRequired = true;
        return '';
      }
      return val;
    }
  );

  if (missingRequired) return null;

  if (/([?&]shape=)(portrait|poster|landscape|thumbnail|still|square)/i.test(resolved)) {
    resolved = resolved.replace(/([?&]shape=)(portrait|poster|landscape|thumbnail|still|square)/gi, `$1${normalizedShape}`);
  }
  return resolved;
}

function isPreferredDirectPoster(url?: string): url is string {
  return Boolean(
    url &&
      !url.includes('/api/poster/') &&
      !/(?:postersplus|pictorium)\.elfhosted\.com|pictorium\.duckdns\.org|pictorium|xperience-app\.com/i.test(url)
  );
}

export function getTmdbFallbackPosterUrl(media: {
  nativePosterUrl?: string;
  posterUrl?: string;
  backdropUrl?: string;
  imdbId?: string;
  id?: string | number;
}): string {
  if (isPreferredDirectPoster(media.nativePosterUrl)) {
    return media.nativePosterUrl;
  }
  if (isPreferredDirectPoster(media.posterUrl)) {
    return media.posterUrl;
  }
  const idStr = media.id !== undefined && media.id !== null ? String(media.id) : '';
  const cleanImdb =
    (media.imdbId && /^tt\d+/i.test(media.imdbId) ? media.imdbId.trim() : '') ||
    (idStr && /^tt\d+/i.test(idStr) ? idStr.split(':')[0].trim() : '');
  if (cleanImdb) {
    return `https://images.metahub.space/poster/medium/${cleanImdb}/img`;
  }
  if (isPreferredDirectPoster(media.backdropUrl)) {
    return media.backdropUrl;
  }
  return media.nativePosterUrl || media.posterUrl || media.backdropUrl || '';
}

export function getTmdbPosterForOrientation(
  media: {
    nativePosterUrl?: string;
    posterUrl?: string;
    nativeBackdropUrl?: string;
    backdropUrl?: string;
    imdbId?: string;
    id?: string | number;
  },
  orientation: PosterOrientation = 'portrait'
): string {
  if (orientation === 'landscape') {
    if (isPreferredDirectPoster(media.nativeBackdropUrl)) return media.nativeBackdropUrl;
    if (isPreferredDirectPoster(media.backdropUrl)) return media.backdropUrl;
    if (isPreferredDirectPoster(media.nativePosterUrl)) return media.nativePosterUrl;
    if (isPreferredDirectPoster(media.posterUrl)) return media.posterUrl;
    return media.nativeBackdropUrl || media.backdropUrl || media.nativePosterUrl || media.posterUrl || '';
  }
  return getTmdbFallbackPosterUrl(media);
}

export function getMediaGridClassName(orientation: PosterOrientation): string {
  return orientation === 'landscape'
    ? 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4'
    : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4';
}

export function resolvePosterForMedia(
  pattern: string,
  media: {
    id?: string;
    mediaType?: string;
    tmdbId?: string | number;
    imdbId?: string;
    tvdbId?: string | number;
    posterUrl?: string;
    officialPosterUrl?: string;
    nativePosterUrl?: string;
    backdropUrl?: string;
  },
  options?: {
    shape?: 'portrait' | 'poster' | 'landscape';
    refreshToken?: string;
    withRefresh?: (url: string | undefined, token?: string) => string;
  }
): string {
  const shape = options?.shape || 'portrait';
  const refreshToken = options?.refreshToken;
  const stamp = (u?: string) => {
    if (!u) return '';
    return options?.withRefresh ? options.withRefresh(u, refreshToken) : u;
  };

  const resolvedPattern = buildPosterFromPattern(
    pattern,
    {
      id: media.id,
      mediaType: media.mediaType,
      tmdbId: media.tmdbId,
      imdbId: media.imdbId,
      tvdbId: media.tvdbId
    },
    shape
  );

  if (resolvedPattern) {
    return refreshToken ? stamp(resolvedPattern) : resolvedPattern;
  }

  const rawFallback =
    media.posterUrl ||
    media.officialPosterUrl ||
    media.nativePosterUrl ||
    media.backdropUrl ||
    '';

  return refreshToken ? stamp(rawFallback) : rawFallback;
}

