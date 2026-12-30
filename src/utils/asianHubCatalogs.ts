import { NormalizedMediaStub } from '../types/index.js';

export const ASIAN_DRAMA_ADDON_ID = 'com.putrinaqibah.asian-drama';

export const ASIAN_DRAMA_MANIFEST_URL =
  'https://nuvio.putrinaqibah.com/drama/eyJ2IjoxLCJjIjpbeyJpIjoia3IiLCJzIjoiYW51cCIsIm0iOiJudXAifSx7ImkiOiJjaG4iLCJzIjoiYW51cCIsIm0iOiJudXAifSx7ImkiOiJqcCIsInMiOiJhbnVwIiwibSI6Im51cCJ9LHsiaSI6InRoIiwicyI6ImFudXAiLCJtIjoibnVwIn0seyJpIjoidHciLCJzIjoiYW51cCIsIm0iOiJudXAifSx7ImkiOiJoayIsInMiOiJhbnVwIiwibSI6Im51cCJ9LHsiaSI6InBoIiwicyI6ImFudXAiLCJtIjoibnVwIn1dLCJ0IjoxLCJwIjoicHAiLCJ3IjoxfQ/manifest.json';

export type AsianCountryCode = 'kr' | 'chn' | 'jp' | 'th' | 'tw' | 'hk' | 'ph';

export type AsianCatalogKind = 'series' | 'movie';

export interface AsianCatalogDescriptor {
  id: string;
  type: AsianCatalogKind;
  title: string;
  subtitle: string;
  supportsGenre: boolean;
  genres?: readonly string[];
}

export interface AsianCountryConfig {
  code: AsianCountryCode;
  isoLabel: string;
  name: string;
  nativeLabel: string;
  tagline: string;
  accentLabel: string;
  catalogs: AsianCatalogDescriptor[];
}

export const ASIAN_SERIES_GENRES = [
  'Romance',
  'Comedy',
  'Historical',
  'Fantasy',
  'Action',
  'Crime',
  'Mystery',
  'Thriller',
  'Melodrama',
  'Medical',
  'Supernatural',
  'Family',
  'Youth',
  'Law',
  'Horror',
  'Sci-fi'
] as const;

export const ASIAN_MOVIE_GENRES = [
  'Romance',
  'Comedy',
  'Drama',
  'Action',
  'Crime',
  'Mystery',
  'Thriller',
  'Horror',
  'Fantasy',
  'Sci-fi',
  'Historical',
  'Family',
  'Adventure',
  'War'
] as const;

export const ASIAN_OVERVIEW_CATALOGS: AsianCatalogDescriptor[] = [
  {
    id: 'mdl-trending',
    type: 'series',
    title: 'Trending This Week',
    subtitle: 'Most watched pan-Asian series right now',
    supportsGenre: false
  },
  {
    id: 'mdl-top',
    type: 'series',
    title: 'Top Rated Dramas',
    subtitle: 'Highest rated series across Asia',
    supportsGenre: true,
    genres: ASIAN_SERIES_GENRES
  }
];

export const ASIAN_SEARCH_CATALOGS = {
  series: 'search-series',
  movie: 'search-movie'
} as const;

interface CountrySeed {
  code: AsianCountryCode;
  isoLabel: string;
  name: string;
  nativeLabel: string;
  dramaPrefix: string;
  filmPrefix: string;
  tagline: string;
}

const COUNTRY_SEEDS: CountrySeed[] = [
  {
    code: 'kr',
    isoLabel: 'KR',
    name: 'South Korea',
    nativeLabel: '대한민국',
    dramaPrefix: 'K-Dramas',
    filmPrefix: 'Korean Films',
    tagline: 'Airing broadcasts, prestige thrillers, and contemporary Korean cinema'
  },
  {
    code: 'chn',
    isoLabel: 'CN',
    name: 'China',
    nativeLabel: '中国',
    dramaPrefix: 'C-Dramas',
    filmPrefix: 'Chinese Films',
    tagline: 'Wuxia epics, historical sagas, and modern mainland cinema'
  },
  {
    code: 'jp',
    isoLabel: 'JP',
    name: 'Japan',
    nativeLabel: '日本',
    dramaPrefix: 'J-Dramas',
    filmPrefix: 'Japanese Films',
    tagline: 'Television dramas, auteur cinema, and mystery adaptations'
  },
  {
    code: 'th',
    isoLabel: 'TH',
    name: 'Thailand',
    nativeLabel: 'ประเทศไทย',
    dramaPrefix: 'Thai Lakorn & Series',
    filmPrefix: 'Thai Films',
    tagline: 'Romantic series, horror cinema, and Bangkok releases'
  },
  {
    code: 'tw',
    isoLabel: 'TW',
    name: 'Taiwan',
    nativeLabel: '台灣',
    dramaPrefix: 'Taiwanese Dramas',
    filmPrefix: 'Taiwanese Films',
    tagline: 'Youth romances, crime mysteries, and acclaimed Taiwanese cinema'
  },
  {
    code: 'hk',
    isoLabel: 'HK',
    name: 'Hong Kong',
    nativeLabel: '香港',
    dramaPrefix: 'HK Dramas',
    filmPrefix: 'Hong Kong Films',
    tagline: 'Crime noir, martial arts classics, and TVB-era dramas'
  },
  {
    code: 'ph',
    isoLabel: 'PH',
    name: 'Philippines',
    nativeLabel: 'Pilipinas',
    dramaPrefix: 'Philippine Series',
    filmPrefix: 'Philippine Films',
    tagline: 'Teleseryes, romantic comedies, and contemporary Filipino cinema'
  }
];

function buildCountryCatalogs(seed: CountrySeed): AsianCatalogDescriptor[] {
  const { code, dramaPrefix, filmPrefix } = seed;
  return [
    {
      id: `${code}-airing`,
      type: 'series',
      title: `${dramaPrefix} · Airing Now`,
      subtitle: 'Currently broadcasting weekly episodes',
      supportsGenre: true,
      genres: ASIAN_SERIES_GENRES
    },
    {
      id: `${code}-popular`,
      type: 'series',
      title: `${dramaPrefix} · Popular`,
      subtitle: 'Top fan favorites and enduring hits',
      supportsGenre: true,
      genres: ASIAN_SERIES_GENRES
    },
    {
      id: `${code}-new`,
      type: 'series',
      title: `${dramaPrefix} · New Releases`,
      subtitle: 'Recently premiered series',
      supportsGenre: false
    },
    {
      id: `${code}-upcoming`,
      type: 'series',
      title: `${dramaPrefix} · Upcoming`,
      subtitle: 'Scheduled premieres and announced seasons',
      supportsGenre: false
    },
    {
      id: `${code}-movie-popular`,
      type: 'movie',
      title: `${filmPrefix} · Popular`,
      subtitle: 'Acclaimed features and box office highlights',
      supportsGenre: true,
      genres: ASIAN_MOVIE_GENRES
    },
    {
      id: `${code}-movie-new`,
      type: 'movie',
      title: `${filmPrefix} · New Releases`,
      subtitle: 'Recent theatrical and streaming films',
      supportsGenre: true,
      genres: ASIAN_MOVIE_GENRES
    },
    {
      id: `${code}-movie-upcoming`,
      type: 'movie',
      title: `${filmPrefix} · Upcoming`,
      subtitle: 'Upcoming theatrical and festival slate',
      supportsGenre: true,
      genres: ASIAN_MOVIE_GENRES
    }
  ];
}

export const ASIAN_COUNTRIES: AsianCountryConfig[] = COUNTRY_SEEDS.map(seed => ({
  code: seed.code,
  isoLabel: seed.isoLabel,
  name: seed.name,
  nativeLabel: seed.nativeLabel,
  tagline: seed.tagline,
  accentLabel: `${seed.dramaPrefix} · ${seed.filmPrefix}`,
  catalogs: buildCountryCatalogs(seed)
}));

export function getAsianCountryConfig(rawCode?: string | null): AsianCountryConfig | null {
  if (!rawCode) return null;
  const clean = rawCode.trim().toLowerCase();
  const aliasMap: Record<string, AsianCountryCode> = {
    korea: 'kr',
    'south-korea': 'kr',
    kdrama: 'kr',
    cn: 'chn',
    china: 'chn',
    cdrama: 'chn',
    japan: 'jp',
    jdrama: 'jp',
    thailand: 'th',
    taiwan: 'tw',
    hongkong: 'hk',
    'hong-kong': 'hk',
    philippines: 'ph'
  };
  const resolved = aliasMap[clean] || clean;
  return ASIAN_COUNTRIES.find(c => c.code === resolved) || null;
}

export function findAsianCatalogMeta(
  type: string,
  catalogId: string
): { country: AsianCountryConfig | null; catalog: AsianCatalogDescriptor | null } {
  const normType: AsianCatalogKind = type === 'movie' ? 'movie' : 'series';
  const overviewMatch = ASIAN_OVERVIEW_CATALOGS.find(c => c.id === catalogId && c.type === normType);
  if (overviewMatch) {
    return { country: null, catalog: overviewMatch };
  }
  for (const country of ASIAN_COUNTRIES) {
    const match = country.catalogs.find(c => c.id === catalogId && c.type === normType);
    if (match) {
      return { country, catalog: match };
    }
  }
  return { country: null, catalog: null };
}

export function buildStremioExtraSegment(options?: {
  genre?: string;
  skip?: number;
  search?: string;
  extras?: Record<string, string>;
  requiredKeys?: string[];
}): string {
  const parts: string[] = [];
  const addedKeys = new Set<string>();
  const requiredSet = new Set(options?.requiredKeys || []);
  const search = options?.search?.trim();
  const genre = options?.genre?.trim();
  const skip = typeof options?.skip === 'number' && Number.isFinite(options.skip) && options.skip > 0
    ? Math.floor(options.skip)
    : 0;

  if (search) {
    parts.push(`search=${encodeURIComponent(search)}`);
    addedKeys.add('search');
  }
  if (
    genre &&
    genre.toLowerCase() !== 'all' &&
    (genre.toLowerCase() !== 'none' || requiredSet.has('genre'))
  ) {
    parts.push(`genre=${encodeURIComponent(genre)}`);
    addedKeys.add('genre');
  }
  if (options?.extras) {
    for (const [rawKey, rawVal] of Object.entries(options.extras)) {
      const key = String(rawKey || '').trim();
      const val = String(rawVal ?? '').trim();
      if (!key || !val || addedKeys.has(key) || key === 'skip' || key === 'search') continue;
      if (val.toLowerCase() === 'all') continue;
      if (val.toLowerCase() === 'none' && !requiredSet.has(key)) continue;
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(val)}`);
      addedKeys.add(key);
    }
  }
  if (skip > 0) {
    parts.push(`skip=${skip}`);
  }
  return parts.length > 0 ? `/${parts.join('&')}` : '';
}

function extractTmdbIdFromUrlOrId(rawId: string, urls: Array<string | undefined>): number | undefined {
  const idMatch = rawId.match(/^(?:tmdb:|tmdb-(?:movie|tv)-)(\d+)$/i);
  if (idMatch) {
    const parsed = parseInt(idMatch[1], 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  }
  for (const url of urls) {
    if (!url || typeof url !== 'string') continue;
    const m = url.match(/\/(?:movie|series|tv)\/(\d+)(?:\.[a-z0-9]+)?(?:\?|$)/i);
    if (m) {
      const parsed = parseInt(m[1], 10);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return undefined;
}

function parseRatingAndOverview(rawDesc?: string, rawImdbRating?: unknown): {
  voteAverage: number;
  sourceNetwork?: string;
  overview: string;
} {
  let voteAverage = 0;
  if (typeof rawImdbRating === 'number' && Number.isFinite(rawImdbRating)) {
    voteAverage = rawImdbRating;
  } else if (typeof rawImdbRating === 'string' && rawImdbRating.trim()) {
    const parsed = parseFloat(rawImdbRating);
    if (Number.isFinite(parsed)) voteAverage = parsed;
  }

  const text = typeof rawDesc === 'string' ? rawDesc.trim() : '';
  if (!text) {
    return { voteAverage, overview: '' };
  }

  let sourceNetwork: string | undefined;
  let overview = text;
  const lines = text.split(/\r?\n/);
  const firstLine = lines[0]?.trim() || '';

  const starMatch = firstLine.match(/^★\s*([\d.]+)(?:\s*·\s*(.+))?$/);
  if (starMatch) {
    const parsedScore = parseFloat(starMatch[1]);
    if (voteAverage <= 0 && Number.isFinite(parsedScore)) {
      voteAverage = parsedScore;
    }
    if (starMatch[2]?.trim()) {
      sourceNetwork = starMatch[2].trim();
    }
    overview = lines.slice(1).join('\n').trim();
  }

  return { voteAverage, sourceNetwork, overview };
}

function parseReleaseYear(rawReleaseInfo?: unknown): number | undefined {
  if (typeof rawReleaseInfo === 'number' && Number.isFinite(rawReleaseInfo)) {
    return rawReleaseInfo;
  }
  if (typeof rawReleaseInfo !== 'string') return undefined;
  const match = rawReleaseInfo.match(/(19\d{2}|20\d{2})/);
  if (!match) return undefined;
  const yr = parseInt(match[1], 10);
  return Number.isFinite(yr) ? yr : undefined;
}

function isUnreliableElfhostedArtwork(url: string): boolean {
  return /(?:postersplus|pictorium)\.elfhosted\.com|pictorium\.duckdns\.org/i.test(url);
}

export function normalizeAsianAddonMeta(
  raw: any,
  fallbackMediaType: 'movie' | 'tv' = 'tv'
): NormalizedMediaStub | null {
  if (!raw || typeof raw !== 'object') return null;

  const rawId = String(raw.id || raw.imdb_id || '').trim();
  const title = String(raw.name || raw.title || '').trim();
  if (!rawId || !title) return null;

  const rawType = String(raw.type || '').toLowerCase();
  const mediaType: 'movie' | 'tv' =
    rawType === 'movie'
      ? 'movie'
      : rawType === 'series' || rawType === 'tv'
      ? 'tv'
      : fallbackMediaType;

  const imdbId =
    typeof raw.imdb_id === 'string' && /^tt\d+/i.test(raw.imdb_id)
      ? raw.imdb_id.trim()
      : /^tt\d+/i.test(rawId)
      ? rawId
      : undefined;

  const rawPoster = typeof raw.poster === 'string' ? raw.poster.trim() : '';
  const rawLandscape = typeof raw.landscapePoster === 'string' ? raw.landscapePoster.trim() : '';
  const rawBackground = typeof raw.background === 'string' ? raw.background.trim() : '';
  const logoUrl = typeof raw.logo === 'string' && raw.logo.trim() ? raw.logo.trim() : undefined;

  const metahubPoster = imdbId ? `https://images.metahub.space/poster/medium/${imdbId}/img` : '';
  const metahubBackdrop = imdbId ? `https://images.metahub.space/background/medium/${imdbId}/img` : '';

  // Prefer crisp direct TMDB/CDN backgrounds over unreliable third-party composite proxies
  const cleanBackground =
    (rawBackground && !isUnreliableElfhostedArtwork(rawBackground) ? rawBackground : '') ||
    (rawLandscape && !isUnreliableElfhostedArtwork(rawLandscape) ? rawLandscape : '') ||
    metahubBackdrop ||
    rawLandscape ||
    rawBackground;

  // Prefer direct non-proxy portrait posters or fast Metahub IMDb posters before falling back
  const cleanPoster =
    (rawPoster && !isUnreliableElfhostedArtwork(rawPoster) ? rawPoster : '') ||
    metahubPoster ||
    cleanBackground ||
    rawPoster;

  const tmdbId =
    typeof raw.tmdbId === 'number' && Number.isFinite(raw.tmdbId)
      ? raw.tmdbId
      : extractTmdbIdFromUrlOrId(rawId, [rawPoster, rawLandscape, rawBackground]);

  const { voteAverage, sourceNetwork, overview } = parseRatingAndOverview(raw.description, raw.imdbRating);
  const year = parseReleaseYear(raw.releaseInfo ?? raw.year);
  const genres = Array.isArray(raw.genres)
    ? raw.genres.map((g: any) => String(g).trim()).filter(Boolean)
    : undefined;

  return {
    id: rawId,
    tmdbId,
    imdbId,
    title,
    mediaType,
    year,
    voteAverage,
    posterUrl: cleanPoster || cleanBackground,
    nativePosterUrl: cleanPoster || undefined,
    backdropUrl: cleanBackground || cleanPoster,
    nativeBackdropUrl: cleanBackground || undefined,
    logoUrl,
    overview: overview || undefined,
    tagline: sourceNetwork,
    genres
  };
}

export function buildAsianDramaManifestCatalogs(): Array<{
  type: 'series' | 'movie';
  id: string;
  name: string;
  extra?: Array<{ name: string; options?: string[]; isRequired?: boolean }>;
}> {
  const catalogs: Array<{
    type: 'series' | 'movie';
    id: string;
    name: string;
    extra?: Array<{ name: string; options?: string[]; isRequired?: boolean }>;
  }> = [
    { type: 'series', id: 'mdl-trending', name: 'Asian Drama · Trending this week' },
    {
      type: 'series',
      id: 'mdl-top',
      name: 'Asian Drama · Top rated',
      extra: [{ name: 'genre', options: [...ASIAN_SERIES_GENRES] }, { name: 'skip' }]
    }
  ];

  for (const country of ASIAN_COUNTRIES) {
    for (const cat of country.catalogs) {
      const extra: Array<{ name: string; options?: string[] }> = [];
      if (cat.supportsGenre && cat.genres) {
        extra.push({ name: 'genre', options: [...cat.genres] });
      }
      extra.push({ name: 'skip' });
      catalogs.push({
        type: cat.type,
        id: cat.id,
        name: `${country.name} · ${cat.title}`,
        extra
      });
    }
  }

  catalogs.push(
    {
      type: 'series',
      id: 'search-series',
      name: 'Asian Dramas',
      extra: [{ name: 'search', isRequired: true }, { name: 'skip' }]
    },
    {
      type: 'movie',
      id: 'search-movie',
      name: 'Asian Movies',
      extra: [{ name: 'search', isRequired: true }, { name: 'skip' }]
    }
  );

  return catalogs;
}
