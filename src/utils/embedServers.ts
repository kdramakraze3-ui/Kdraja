import type { AddonStreamItem } from '../types/index.js';

export interface EmbedServerDefinition {
  id: string;
  name: string;
  host: string;
  supportsImdb: boolean;
  supportsTmdb: boolean;
  description: string;
  buildUrl: (opts: {
    isTv: boolean;
    tmdbId?: number;
    imdbId?: string;
    season: number;
    episode: number;
    selectedAudio?: string;
  }) => string | null;
}

export interface BuildEmbedServerStreamsOptions {
  mediaType: 'movie' | 'tv' | 'series' | 'episode';
  tmdbId?: number;
  imdbId?: string;
  tvdbId?: number;
  season?: number;
  episode?: number;
  title?: string;
  selectedAudio?: string;
  enabledIds?: Set<string>;
}

const VALID_IMDB_RE = /^tt\d{5,}$/i;

function normalizeImdbId(imdbId?: string): string | undefined {
  if (!imdbId || typeof imdbId !== 'string') return undefined;
  const trimmed = imdbId.trim();
  return VALID_IMDB_RE.test(trimmed) ? trimmed : undefined;
}

function normalizeTmdbId(tmdbId?: number): number | undefined {
  if (typeof tmdbId !== 'number' || !Number.isFinite(tmdbId) || tmdbId <= 0) return undefined;
  return Math.floor(tmdbId);
}

export const EMBED_SERVER_DEFINITIONS: EmbedServerDefinition[] = [
  {
    id: 'server-vidlink',
    name: 'VidLink',
    host: 'vidlink.pro',
    supportsImdb: false,
    supportsTmdb: true,
    description: 'Fast adaptive multi-source player with customizable interface',
    buildUrl: ({ isTv, tmdbId, season, episode }) => {
      if (!tmdbId) return null;
      const query = 'primaryColor=a3e635&secondaryColor=10b981&iconColor=a3e635&title=true&poster=true&autoplay=false';
      return isTv
        ? `https://vidlink.pro/tv/${tmdbId}/${season}/${episode}?${query}`
        : `https://vidlink.pro/movie/${tmdbId}?${query}`;
    },
  },
  {
    id: 'server-vidfast',
    name: 'VidFast',
    host: 'vidfast.vc',
    supportsImdb: true,
    supportsTmdb: true,
    description: 'Low-latency adaptive web player supporting TMDB and IMDb IDs',
    buildUrl: ({ isTv, tmdbId, imdbId, season, episode }) => {
      const targetId = tmdbId ? String(tmdbId) : imdbId;
      if (!targetId) return null;
      return isTv
        ? `https://vidfast.vc/tv/${targetId}/${season}/${episode}`
        : `https://vidfast.vc/movie/${targetId}`;
    },
  },
  {
    id: 'server-autoembed',
    name: 'AutoEmbed',
    host: 'autoembed.me',
    supportsImdb: true,
    supportsTmdb: true,
    description: 'Multi-mirror web player with TMDB and IMDb fallback',
    buildUrl: ({ isTv, tmdbId, imdbId, season, episode }) => {
      if (tmdbId) {
        return isTv
          ? `https://autoembed.me/tv/tmdb/${tmdbId}-${season}-${episode}`
          : `https://autoembed.me/movie/tmdb/${tmdbId}`;
      }
      if (imdbId) {
        return isTv
          ? `https://autoembed.me/tv/imdb/${imdbId}-${season}-${episode}`
          : `https://autoembed.me/movie/imdb/${imdbId}`;
      }
      return null;
    },
  },
  {
    id: 'server-vidsrc',
    name: 'VidSrc',
    host: 'vidsrc.sh',
    supportsImdb: true,
    supportsTmdb: true,
    description: 'Primary VidSrc web embed supporting TMDB and IMDb lookups',
    buildUrl: ({ isTv, tmdbId, imdbId, season, episode, selectedAudio }) => {
      const idQuery = tmdbId ? `tmdb=${tmdbId}` : imdbId ? `imdb=${encodeURIComponent(imdbId)}` : '';
      if (!idQuery) return null;
      const audioParam = selectedAudio ? `&audio=${encodeURIComponent(selectedAudio)}` : '';
      return isTv
        ? `https://vidsrc.sh/embed/tv?${idQuery}&season=${season}&episode=${episode}${audioParam}`
        : `https://vidsrc.sh/embed/movie?${idQuery}${audioParam}`;
    },
  },
  {
    id: 'server-2embed',
    name: '2Embed',
    host: '2embed.cc',
    supportsImdb: true,
    supportsTmdb: true,
    description: 'High-availability multi-host player supporting TMDB and IMDb IDs',
    buildUrl: ({ isTv, tmdbId, imdbId, season, episode }) => {
      const targetId = imdbId || (tmdbId ? String(tmdbId) : '');
      if (!targetId) return null;
      return isTv
        ? `https://www.2embed.cc/embedtv/${targetId}&s=${season}&e=${episode}`
        : `https://www.2embed.cc/embed/${targetId}`;
    },
  },
  {
    id: 'server-nontongo',
    name: 'NontonGo',
    host: 'nontongo.win',
    supportsImdb: true,
    supportsTmdb: true,
    description: 'Asian drama and international catalog mirror with open framing',
    buildUrl: ({ isTv, tmdbId, imdbId, season, episode }) => {
      const targetId = imdbId || (tmdbId ? String(tmdbId) : '');
      if (!targetId) return null;
      return isTv
        ? `https://nontongo.win/embed/tv/${targetId}/${season}/${episode}`
        : `https://nontongo.win/embed/movie/${targetId}`;
    },
  },
  {
    id: 'server-smashystream',
    name: 'SmashyStream',
    host: 'anyembed.xyz',
    supportsImdb: true,
    supportsTmdb: true,
    description: 'SmashyStream web mirror supporting movies, series, and IMDb IDs',
    buildUrl: ({ isTv, tmdbId, imdbId, season, episode, selectedAudio }) => {
      let slug: string | null = null;
      if (tmdbId) {
        slug = isTv ? `tmdb-tv-${tmdbId}-${season}-${episode}` : `tmdb-movie-${tmdbId}`;
      } else if (imdbId) {
        slug = isTv ? `imdb-tv-${imdbId}-${season}-${episode}` : `imdb-movie-${imdbId}`;
      }
      if (!slug) return null;
      const audioParam = selectedAudio ? `?lang=${encodeURIComponent(selectedAudio)}` : '';
      return `https://anyembed.xyz/embed/${slug}${audioParam}`;
    },
  },
  {
    id: 'server-vidnest',
    name: 'VidNest',
    host: 'vidnest.fun',
    supportsImdb: false,
    supportsTmdb: true,
    description: 'Backup adaptive web embed for movies, series, and anime',
    buildUrl: ({ isTv, tmdbId, season, episode }) => {
      if (!tmdbId) return null;
      return isTv
        ? `https://vidnest.fun/tv/${tmdbId}/${season}/${episode}`
        : `https://vidnest.fun/movie/${tmdbId}`;
    },
  },
];

export const EMBED_SERVER_IDS: string[] = EMBED_SERVER_DEFINITIONS.map(s => s.id);

export const EMBED_SERVER_ID_SET = new Set<string>(EMBED_SERVER_IDS);

export const EMBED_SERVER_HOST_KEYWORDS = [
  'vidlink',
  'vidfast',
  'autoembed',
  'vidsrc',
  '2embed',
  'nontongo',
  'anyembed',
  'smashystream',
  'vidnest',
  'vsembed',
  'embed.su',
  'superembed',
  'multiembed',
  'moviesapi',
] as const;

export function getEmbedServersCatalog() {
  return EMBED_SERVER_DEFINITIONS.map(({ id, name, host, supportsImdb, supportsTmdb, description }) => ({
    id,
    name,
    host,
    supportsImdb,
    supportsTmdb,
    description,
  }));
}

export function isEmbedServerStream(stream?: Partial<AddonStreamItem> | null): boolean {
  if (!stream) return false;
  if (stream.id && EMBED_SERVER_ID_SET.has(stream.id)) return true;
  if (stream.format !== 'iframe' && stream.sourceType !== 'embed') return false;
  const combined = `${stream.id || ''} ${stream.addonName || ''} ${stream.serverName || ''} ${stream.name || ''} ${stream.url || ''} ${stream.embedUrl || ''}`.toLowerCase();
  return EMBED_SERVER_HOST_KEYWORDS.some(k => combined.includes(k));
}

export function buildEmbedServerStreams(opts: BuildEmbedServerStreamsOptions): AddonStreamItem[] {
  const isTv = opts.mediaType === 'tv' || opts.mediaType === 'series' || opts.mediaType === 'episode';
  const season = opts.season && opts.season > 0 ? Math.floor(opts.season) : 1;
  const episode = opts.episode && opts.episode > 0 ? Math.floor(opts.episode) : 1;
  const tmdbId = normalizeTmdbId(opts.tmdbId);
  const imdbId = normalizeImdbId(opts.imdbId);

  if (!tmdbId && !imdbId) {
    return [];
  }

  const epCode = isTv ? `S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}` : '';
  const cleanTitle = (opts.title || 'Stream').replace(/[^a-zA-Z0-9 ]/g, '').trim() || 'Stream';
  const mediaLabel = isTv ? `${cleanTitle} ${epCode}`.trim() : cleanTitle;
  const selectedAudio = opts.selectedAudio ? opts.selectedAudio.trim().toLowerCase() : undefined;

  const streams: AddonStreamItem[] = [];
  const seenUrls = new Set<string>();

  for (const def of EMBED_SERVER_DEFINITIONS) {
    if (opts.enabledIds && !opts.enabledIds.has(def.id)) {
      continue;
    }

    const embedUrl = def.buildUrl({
      isTv,
      tmdbId,
      imdbId,
      season,
      episode,
      selectedAudio,
    });

    if (!embedUrl || seenUrls.has(embedUrl)) {
      continue;
    }
    seenUrls.add(embedUrl);

    streams.push({
      id: def.id,
      name: def.name,
      title: mediaLabel,
      url: embedUrl,
      embedUrl,
      format: 'iframe',
      quality: 'Adaptive',
      resolution: 'Auto',
      addonName: def.host,
      hostingService: def.name,
      sourceType: 'embed',
      serverName: def.name,
      isBrowserPlayable: true,
      playbackStatus: 'playable',
      tmdbId,
      tvdbId: opts.tvdbId,
      imdbId,
      season: isTv ? season : undefined,
      episode: isTv ? episode : undefined,
    });
  }

  return streams;
}
