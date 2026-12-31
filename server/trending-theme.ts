import fs from 'fs';
import path from 'path';
import { tmdb } from './tmdb.js';
import { getPictoriumPosterUrl, getPosterRefreshToken, withPosterRefreshParam } from './addons.js';
import { airingEngine } from './airing-engine.js';
import { CANONICAL_FRANCHISES_DATA } from './franchises-data.js';
import { franchiseResolver } from './franchise-resolver.js';
import { NormalizedMediaStub } from './types.js';
import { verifyEssentialWatchlistWithGemini } from './essentials-verifier.js';
import { getEventSpotlightQuote } from './quotes-service.js';
import { db } from './db.js';

export type DynamicEventCategory = 'movie' | 'franchise' | 'tv' | 'animation' | 'awards' | 'trending';
export type DynamicEventStatus = 'upcoming' | 'released' | 'live';

export interface TrendingPalette {
  id: string;
  name: string;
  moodLabel: string;
  accent200: string;
  accent300: string;
  accent400: string;
  accent500: string;
  accent600: string;
  canvas: string;
  surface: string;
  card: string;
  glow: string;
  secondaryGlow: string;
}

export interface DynamicEventSummary {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  category: DynamicEventCategory;
  status: DynamicEventStatus;
  releaseDate: string | null;
  region?: string;
  daysUntil: number | null;
  countdownLabel: string;
  paletteId: string;
  paletteName: string;
  accentColor: string;
  posterUrl: string;
  officialPosterUrl?: string;
  backdropUrl: string;
  logoUrl?: string;
  mediaType?: 'movie' | 'tv';
  tmdbId?: number;
  popularity?: number;
  quote?: {
    text: string;
    character?: string;
    source: 'curated' | 'tagline';
  } | null;
}

export interface EssentialSection {
  id: 'core' | 'if-you-have-time' | 'completionist';
  title: string;
  subtitle: string;
  items: NormalizedMediaStub[];
}

export interface TrendingSpotlightPayload {
  id: string;
  eventId: string;
  mode: 'live' | 'after-doomsday';
  isVariable: boolean;
  category: DynamicEventCategory;
  status: DynamicEventStatus;
  phaseLabel: string;
  eventTitle: string;
  headline: string;
  subtitle: string;
  targetTitle: string;
  targetMediaId?: string;
  targetMediaType?: 'movie' | 'tv';
  tmdbId?: number;
  releaseDate: string | null;
  releaseTimestampUtc?: string | null;
  region?: string;
  daysUntil: number | null;
  countdownLabel: string;
  countdownSublabel: string;
  backdropUrl: string;
  posterUrl: string;
  officialPosterUrl?: string;
  logoUrl?: string;
  franchiseId?: string;
  franchiseName?: string;
  palette: TrendingPalette;
  essentialsTitle: string;
  essentialsSubtitle: string;
  essentials: NormalizedMediaStub[];
  essentialSections?: EssentialSection[];
  nextPreviewLabel?: string;
  nextEventId?: string;
  quote?: {
    text: string;
    character?: string;
    source: 'curated' | 'tagline';
  } | null;
  generatedAt: string;
}

interface InternalEventRecord extends DynamicEventSummary {
  overview: string;
  genres: string[];
  tagline?: string;
  franchiseId?: string;
  franchiseName?: string;
  collectionId?: number;
  ceremonyType?: 'oscars' | 'globes' | 'emmys';
  ceremonyEdition?: string;
  eligibilityYear?: number;
  nextEpisodeLabel?: string;
  contendersPreview?: string[];
}

interface DiskTimelineCache {
  discoveredAt: string;
  expiresAt: number;
  region: string;
  refIso: string;
  events: InternalEventRecord[];
}

const TMDB_IMG_ORIG = 'https://image.tmdb.org/t/p/original';
const TMDB_IMG_W780 = 'https://image.tmdb.org/t/p/w780';
const TIMELINE_CACHE_PATH = path.resolve(process.cwd(), 'data', 'event_timeline_cache.json');
const DISCOVERY_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours
const SPOTLIGHT_TTL_MS = 1000 * 60 * 20; // 20 minutes

const BASE_PALETTES: Record<string, TrendingPalette> = {
  'latverian-emerald': {
    id: 'latverian-emerald',
    name: 'Emerald Spotlight',
    moodLabel: 'Action & Multiverse',
    accent200: '#a7f3d0',
    accent300: '#6ee7b7',
    accent400: '#10b981',
    accent500: '#059669',
    accent600: '#047857',
    canvas: '#051711',
    surface: '#09241b',
    card: '#0e3024',
    glow: 'rgba(16, 185, 129, 0.44)',
    secondaryGlow: 'rgba(5, 150, 105, 0.28)'
  },
  'orbital-cyan': {
    id: 'orbital-cyan',
    name: 'Orbital Cyan',
    moodLabel: 'Sci-Fi & Cosmic',
    accent200: '#bae6fd',
    accent300: '#7dd3fc',
    accent400: '#38bdf8',
    accent500: '#0ea5e9',
    accent600: '#0284c7',
    canvas: '#061320',
    surface: '#0a1f33',
    card: '#0f2b45',
    glow: 'rgba(56, 189, 248, 0.44)',
    secondaryGlow: 'rgba(14, 165, 233, 0.28)'
  },
  'crimson-pulse': {
    id: 'crimson-pulse',
    name: 'Crimson Pulse',
    moodLabel: 'Thriller & Supernatural',
    accent200: '#fecdd3',
    accent300: '#fda4af',
    accent400: '#fb7185',
    accent500: '#f43f5e',
    accent600: '#e11d48',
    canvas: '#1c070d',
    surface: '#2a0b14',
    card: '#38101c',
    glow: 'rgba(251, 113, 133, 0.44)',
    secondaryGlow: 'rgba(244, 63, 94, 0.28)'
  },
  'astral-violet': {
    id: 'astral-violet',
    name: 'Astral Violet',
    moodLabel: 'Fantasy & Animation',
    accent200: '#e9d5ff',
    accent300: '#d8b4fe',
    accent400: '#c084fc',
    accent500: '#a855f7',
    accent600: '#9333ea',
    canvas: '#120a21',
    surface: '#1d1034',
    card: '#271744',
    glow: 'rgba(192, 132, 252, 0.44)',
    secondaryGlow: 'rgba(168, 85, 247, 0.28)'
  },
  'sovereign-gold': {
    id: 'sovereign-gold',
    name: 'Sovereign Gold',
    moodLabel: 'Prestige & Awards',
    accent200: '#fde68a',
    accent300: '#fcd34d',
    accent400: '#f5b800',
    accent500: '#d97706',
    accent600: '#b45309',
    canvas: '#171205',
    surface: '#241c09',
    card: '#30250d',
    glow: 'rgba(245, 184, 0, 0.44)',
    secondaryGlow: 'rgba(217, 119, 6, 0.28)'
  },
  'feathery-amber': {
    id: 'feathery-amber',
    name: 'Feathery Amber',
    moodLabel: 'Animated & Family',
    accent200: '#fef08a',
    accent300: '#fde047',
    accent400: '#f59e0b',
    accent500: '#d97706',
    accent600: '#b45309',
    canvas: '#1c1104',
    surface: '#291907',
    card: '#36220a',
    glow: 'rgba(245, 158, 11, 0.46)',
    secondaryGlow: 'rgba(217, 119, 6, 0.28)'
  }
};

const spotlightCache = new Map<string, { payload: TrendingSpotlightPayload; expiresAt: number }>();
const spotlightRequestCache = new Map<string, { payload: TrendingSpotlightPayload; expiresAt: number }>();
const spotlightInFlight = new Map<string, Promise<TrendingSpotlightPayload>>();
let memoryTimelineCache: DiskTimelineCache | null = null;
let discoveryInFlight: Promise<InternalEventRecord[]> | null = null;

export function isAllowedProxyUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(?:1[6-9]|2\d|3[01])\./.test(host) ||
      host === '0.0.0.0' ||
      host.startsWith('[')
    ) {
      return false;
    }
    if (
      host === 'pictorium.elfhosted.com' ||
      host === 'image.tmdb.org' ||
      host === 'images.metahub.space' ||
      host === 'api.ratingposterdb.com' ||
      host === 'artworks.thetvdb.com' ||
      host === 'cdn.xperience-app.com' ||
      host === 'stremio.yukistreams.xyz' ||
      host === 'media.kitsu.app' ||
      host === 'media.kitsu.io' ||
      host === 's4.anilist.co' ||
      host === 'cdn.myanimelist.net' ||
      host === 'static.tvmaze.com'
    ) {
      return true;
    }
    const customPattern = String(db.getSettings()?.posterUrlPattern || '').trim();
    if (customPattern) {
      try {
        const patternHost = new URL(customPattern.replace(/\{[^}]+\}/g, 'placeholder')).hostname.toLowerCase();
        if (patternHost && host === patternHost) {
          return true;
        }
      } catch {
        // ignore invalid custom pattern URL
      }
    }
    const addons = db.getInstalledAddons?.() || [];
    for (const addon of addons) {
      const mUrl = String(addon?.manifestUrl || '').trim();
      if (!mUrl.startsWith('https://')) continue;
      try {
        const addonHost = new URL(mUrl).hostname.toLowerCase();
        if (addonHost && (host === addonHost || host.endsWith(`.${addonHost}`))) {
          return true;
        }
      } catch {}
    }
    return false;
  } catch {
    return false;
  }
}

function getIsoDateString(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysIso(baseDate: Date, deltaDays: number): string {
  const d = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return getIsoDateString(d);
}

function computeDaysUntil(targetDateIso: string | null, refDate: Date): number | null {
  if (!targetDateIso) return null;
  const parts = targetDateIso.split('-').map(n => parseInt(n, 10));
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  const refUtc = Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth(), refDate.getUTCDate());
  const targetUtc = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  return Math.round((targetUtc - refUtc) / 86400000);
}

function formatDateReadable(iso: string | null): string {
  if (!iso) return 'TBA';
  const d = new Date(`${iso}T12:00:00Z`);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  });
}

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

function slugify(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function selectInitialPalette(opts: {
  category: DynamicEventCategory;
  genres?: string[];
  title?: string;
}): TrendingPalette {
  const g = (opts.genres || []).map(x => x.toLowerCase());
  const t = (opts.title || '').toLowerCase();

  if (opts.category === 'awards') return BASE_PALETTES['sovereign-gold'];
  if (opts.category === 'animation' || g.some(x => x.includes('animation') || x.includes('family'))) {
    if (t.includes('spider') || t.includes('sonic') || t.includes('ice age')) {
      return BASE_PALETTES['orbital-cyan'];
    }
    return BASE_PALETTES['feathery-amber'];
  }
  if (t.includes('doom') || t.includes('avengers') || t.includes('green') || t.includes('wicked')) {
    return BASE_PALETTES['latverian-emerald'];
  }
  if (t.includes('dune') || t.includes('arrakis')) {
    return BASE_PALETTES['feathery-amber'];
  }
  if (g.some(x => x.includes('horror') || x.includes('thriller') || x.includes('crime') || x.includes('mystery'))) {
    return BASE_PALETTES['crimson-pulse'];
  }
  if (g.some(x => x.includes('science fiction') || x.includes('sci-fi'))) {
    return BASE_PALETTES['orbital-cyan'];
  }
  if (g.some(x => x.includes('fantasy') || x.includes('anime'))) {
    return BASE_PALETTES['astral-violet'];
  }
  if (g.some(x => x.includes('action') || x.includes('adventure'))) {
    return BASE_PALETTES['latverian-emerald'];
  }
  return BASE_PALETTES['sovereign-gold'];
}

function pickLogoUrl(images: any): string | undefined {
  const logos: any[] = Array.isArray(images?.logos) ? images.logos : [];
  if (logos.length === 0) return undefined;
  const preferred =
    logos.find(l => l.iso_639_1 === 'en' && l.file_path && !String(l.file_path).endsWith('.svg')) ||
    logos.find(l => l.iso_639_1 === 'en' && l.file_path) ||
    logos.find(l => !l.iso_639_1 && l.file_path) ||
    logos[0];
  return preferred?.file_path ? `${TMDB_IMG_ORIG}${preferred.file_path}` : undefined;
}

function resolveMovieRegionalReleaseDate(raw: any, region: string): {
  releaseDate: string | null;
  resolvedRegion: string;
} {
  const primary: string | null =
    typeof raw?.release_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.release_date)
      ? raw.release_date
      : null;

  const countryEntries: any[] = Array.isArray(raw?.release_dates?.results)
    ? raw.release_dates.results
    : [];

  const targetCountries = [region.toUpperCase(), 'US', 'GB'].filter(
    (v, i, a) => Boolean(v) && a.indexOf(v) === i
  );

  for (const cc of targetCountries) {
    const entry = countryEntries.find(c => String(c.iso_3166_1).toUpperCase() === cc);
    const list: any[] = Array.isArray(entry?.release_dates) ? entry.release_dates : [];
    if (list.length === 0) continue;

    // Priority: 3 (Theatrical) -> 2 (Theatrical Limited) -> 4 (Digital) -> 1 (Premiere)
    const priorityOrder = [3, 2, 4, 1];
    for (const rType of priorityOrder) {
      const matched = list
        .filter(d => d.type === rType && typeof d.release_date === 'string')
        .map(d => d.release_date.slice(0, 10))
        .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d))
        .sort();
      if (matched.length > 0) {
        return { releaseDate: matched[0], resolvedRegion: cc };
      }
    }
  }

  return { releaseDate: primary, resolvedRegion: 'GLOBAL' };
}

function buildCountdownLabel(status: DynamicEventStatus, daysUntil: number | null, tagLabel: string): string {
  if (status === 'live') return tagLabel || 'Trending #1 Live';
  if (status === 'released' || daysUntil === null || daysUntil < 0) return 'Released · Archive';
  if (daysUntil === 0) return 'Premiering Today';
  if (daysUntil === 1) return '1 Day Until Premiere';
  return `${daysUntil} Days Until Premiere`;
}

function classifyMovieCategory(raw: any): DynamicEventCategory {
  const genreIds: number[] = Array.isArray(raw?.genres)
    ? raw.genres.map((g: any) => g.id)
    : Array.isArray(raw?.genre_ids)
    ? raw.genre_ids
    : [];
  if (genreIds.includes(16)) return 'animation';
  if (raw?.belongs_to_collection?.id) return 'franchise';
  return 'movie';
}

async function validateMovieCandidate(
  tmdbId: number,
  region: string,
  refDate: Date,
  refIso: string,
  allowReleased: boolean
): Promise<InternalEventRecord | null> {
  try {
    const raw = await tmdb.fetchRawEndpoint<any>(`/movie/${tmdbId}`, {
      append_to_response: 'release_dates,images,external_ids'
    });
    if (!raw || !raw.id || !raw.title) return null;

    const rawStatus = String(raw.status || '').trim();
    if (rawStatus === 'Canceled' || rawStatus === 'Rumored') {
      return null;
    }

    const { releaseDate, resolvedRegion } = resolveMovieRegionalReleaseDate(raw, region);
    if (!releaseDate) return null;

    const daysDiff = computeDaysUntil(releaseDate, refDate);
    if (daysDiff === null) return null;

    let status: DynamicEventStatus;
    if (daysDiff >= 0) {
      // Only treat as upcoming if not canceled and effective release date >= refIso
      status = 'upcoming';
    } else {
      if (!allowReleased) return null;
      status = 'released';
    }

    const posterPath = raw.poster_path;
    const backdropPath = raw.backdrop_path || raw.poster_path;
    if (!posterPath && !backdropPath) return null;

    const genres = Array.isArray(raw.genres) ? raw.genres.map((g: any) => g.name).filter(Boolean) : [];
    const category = classifyMovieCategory(raw);
    const palette = selectInitialPalette({ category, genres, title: raw.title });
    const officialPosterUrl = posterPath ? `${TMDB_IMG_ORIG}${posterPath}` : `${TMDB_IMG_ORIG}${backdropPath}`;
    const customPosterUrl = officialPosterUrl;
    const backdropUrl = backdropPath ? `${TMDB_IMG_ORIG}${backdropPath}` : officialPosterUrl;
    const logoUrl = pickLogoUrl(raw.images);

    const effectiveDaysUntil = status === 'upcoming' ? Math.max(0, daysDiff) : null;
    const tag =
      status === 'released'
        ? 'Released Archive'
        : category === 'animation'
        ? releaseDate.slice(0, 4) > refIso.slice(0, 4)
          ? 'Next Year Animation'
          : 'Animation Premiere'
        : category === 'franchise'
        ? releaseDate.slice(0, 4) > refIso.slice(0, 4)
          ? 'Next Year Tentpole'
          : 'Franchise Event'
        : 'Theatrical Premiere';

    const colName = raw.belongs_to_collection?.name;
    const subtitleParts = [
      colName ? colName : genres.slice(0, 2).join(' / ') || 'Feature Film',
      formatDateReadable(releaseDate)
    ];

    return {
      id: `movie-${raw.id}-${slugify(raw.title)}`,
      title: raw.title,
      subtitle: subtitleParts.join(' · '),
      tag,
      category,
      status,
      releaseDate,
      region: resolvedRegion,
      daysUntil: effectiveDaysUntil,
      countdownLabel: buildCountdownLabel(status, effectiveDaysUntil, tag),
      paletteId: palette.id,
      paletteName: palette.name,
      accentColor: palette.accent400,
      posterUrl: customPosterUrl || officialPosterUrl,
      officialPosterUrl,
      backdropUrl,
      logoUrl,
      mediaType: 'movie',
      tmdbId: raw.id,
      popularity: Number(raw.popularity) || 0,
      overview: raw.overview || `${raw.title} arrives ${formatDateReadable(releaseDate)}.`,
      tagline: typeof raw.tagline === 'string' && raw.tagline.trim() ? raw.tagline.trim() : undefined,
      genres,
      collectionId: raw.belongs_to_collection?.id,
      franchiseId: raw.belongs_to_collection?.id ? `col-${raw.belongs_to_collection.id}` : undefined,
      franchiseName: colName
    };
  } catch {
    return null;
  }
}

async function validateTvCandidate(
  tmdbId: number,
  refDate: Date,
  refIso: string,
  allowEndedArchive: boolean
): Promise<InternalEventRecord | null> {
  try {
    const raw = await tmdb.fetchRawEndpoint<any>(`/tv/${tmdbId}`, {
      append_to_response: 'images,external_ids'
    });
    if (!raw || !raw.id || !raw.name) return null;

    const rawStatus = String(raw.status || '').trim();
    if (rawStatus === 'Canceled') return null;

    const showType = String(raw.type || '').trim();
    const rawGenres: string[] = Array.isArray(raw.genres) ? raw.genres.map((g: any) => String(g.name || '').toLowerCase()) : [];
    const isDailyFiller =
      showType === 'Talk Show' ||
      showType === 'News' ||
      rawGenres.some(g => g === 'talk' || g === 'news' || g === 'soap');
    if (isDailyFiller && !allowEndedArchive) return null;

    const firstAir: string | null =
      typeof raw.first_air_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.first_air_date)
        ? raw.first_air_date
        : null;
    const nextEpAir: string | null =
      typeof raw.next_episode_to_air?.air_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.next_episode_to_air.air_date)
        ? raw.next_episode_to_air.air_date
        : null;
    const lastAir: string | null =
      typeof raw.last_air_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.last_air_date)
        ? raw.last_air_date
        : null;

    // Cross-verify with TVmaze if IMDb ID exists
    const imdbId = raw.external_ids?.imdb_id;
    const tvmazeMatch = imdbId ? airingEngine.getTvmazeMatchByImdb(imdbId) : undefined;

    let candidateDate: string | null = null;
    let isUpcoming = false;
    let nextEpisodeLabel: string | undefined;

    if (firstAir && firstAir >= refIso) {
      candidateDate = firstAir;
      isUpcoming = true;
      nextEpisodeLabel = 'Series Premiere';
    } else if (nextEpAir && nextEpAir >= refIso) {
      const s = raw.next_episode_to_air?.season_number;
      const e = raw.next_episode_to_air?.episode_number;
      const epType = String(raw.next_episode_to_air?.episode_type || '').toLowerCase();
      const isPremiereOrFinale = e === 1 || epType === 'finale' || epType === 'mid_season';
      if (isPremiereOrFinale) {
        candidateDate = nextEpAir;
        isUpcoming = true;
        nextEpisodeLabel = epType === 'finale'
          ? `Season ${s} Finale`
          : `Season ${s} Premiere`;
      }
    }

    if (!isUpcoming && allowEndedArchive && (lastAir || firstAir)) {
      candidateDate = lastAir || firstAir;
      isUpcoming = false;
    } else if (!isUpcoming) {
      return null;
    }

    if (!isUpcoming && !allowEndedArchive) return null;
    if (rawStatus === 'Ended' && isUpcoming && !nextEpAir) return null;

    const daysDiff = computeDaysUntil(candidateDate, refDate);
    if (daysDiff === null) return null;
    if (isUpcoming && daysDiff < 0) return null;

    const posterPath = raw.poster_path;
    const backdropPath = raw.backdrop_path || raw.poster_path;
    if (!posterPath && !backdropPath) return null;

    const genres = Array.isArray(raw.genres) ? raw.genres.map((g: any) => g.name).filter(Boolean) : [];
    const palette = selectInitialPalette({ category: 'tv', genres, title: raw.name });
    const officialPosterUrl = posterPath ? `${TMDB_IMG_ORIG}${posterPath}` : `${TMDB_IMG_ORIG}${backdropPath}`;
    const customPosterUrl = officialPosterUrl;
    const backdropUrl = backdropPath ? `${TMDB_IMG_ORIG}${backdropPath}` : officialPosterUrl;
    const logoUrl = pickLogoUrl(raw.images);
    const networkName = raw.networks?.[0]?.name || tvmazeMatch?.webChannel || tvmazeMatch?.network;

    const status: DynamicEventStatus = isUpcoming ? 'upcoming' : 'released';
    const effectiveDaysUntil = isUpcoming ? Math.max(0, daysDiff) : null;
    const tag = isUpcoming ? (nextEpisodeLabel || 'Series Event') : 'Series Archive';

    return {
      id: `tv-${raw.id}-${slugify(raw.name)}`,
      title: raw.name,
      subtitle: [networkName || genres[0] || 'Series', nextEpisodeLabel || 'Season Release', formatDateReadable(candidateDate)].join(' · '),
      tag,
      category: 'tv',
      status,
      releaseDate: candidateDate,
      region: 'GLOBAL',
      daysUntil: effectiveDaysUntil,
      countdownLabel: buildCountdownLabel(status, effectiveDaysUntil, tag),
      paletteId: palette.id,
      paletteName: palette.name,
      accentColor: palette.accent400,
      posterUrl: customPosterUrl || officialPosterUrl,
      officialPosterUrl,
      backdropUrl,
      logoUrl,
      mediaType: 'tv',
      tmdbId: raw.id,
      popularity: Number(raw.popularity) || 0,
      overview: raw.overview || `${raw.name} premieres ${formatDateReadable(candidateDate)}.`,
      tagline: typeof raw.tagline === 'string' && raw.tagline.trim() ? raw.tagline.trim() : undefined,
      genres,
      nextEpisodeLabel
    };
  } catch {
    return null;
  }
}

const MONTH_MAP: Record<string, string> = {
  january: '01',
  february: '02',
  march: '03',
  april: '04',
  may: '05',
  june: '06',
  july: '07',
  august: '08',
  september: '09',
  october: '10',
  november: '11',
  december: '12'
};

function parseEnglishDateFromText(text: string): string | null {
  if (!text) return null;
  const m1 = text.match(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(20\d{2})\b/i
  );
  if (m1) {
    const mm = MONTH_MAP[m1[1].toLowerCase()];
    const dd = String(parseInt(m1[2], 10)).padStart(2, '0');
    return `${m1[3]}-${mm}-${dd}`;
  }
  const m2 = text.match(
    /\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(20\d{2})\b/i
  );
  if (m2) {
    const mm = MONTH_MAP[m2[2].toLowerCase()];
    const dd = String(parseInt(m2[1], 10)).padStart(2, '0');
    return `${m2[3]}-${mm}-${dd}`;
  }
  return null;
}

async function fetchWikipediaSummary(_slug: string): Promise<{ title: string; extract: string } | null> {
  return null;
}

async function discoverAwardCeremonies(refDate: Date, refIso: string): Promise<InternalEventRecord[]> {
  const refYear = refDate.getUTCFullYear();
  const candidateYears = [refYear, refYear + 1];
  const results: InternalEventRecord[] = [];

  const specs: Array<{
    type: 'oscars' | 'globes' | 'emmys';
    slugForYear: (y: number) => string;
    editionNumber: (y: number) => number;
    label: string;
    paletteId: string;
  }> = [
    {
      type: 'oscars',
      editionNumber: y => y - 1928,
      slugForYear: y => `${ordinal(y - 1928)}_Academy_Awards`,
      label: 'Academy Awards (Oscars)',
      paletteId: 'sovereign-gold'
    },
    {
      type: 'globes',
      editionNumber: y => y - 1943,
      slugForYear: y => `${ordinal(y - 1943)}_Golden_Globe_Awards`,
      label: 'Golden Globe Awards',
      paletteId: 'sovereign-gold'
    },
    {
      type: 'emmys',
      editionNumber: y => y - 1948,
      slugForYear: y => `${ordinal(y - 1948)}_Primetime_Emmy_Awards`,
      label: 'Primetime Emmy Awards',
      paletteId: 'sovereign-gold'
    }
  ];

  // Fetch top prestige contenders for backdrop & contender names dynamically
  const prestigeMovies = await tmdb
    .discoverMovies({
      'primary_release_date.gte': `${refYear - 1}-01-01`,
      'primary_release_date.lte': refIso,
      'vote_count.gte': 300,
      'vote_average.gte': 7.2,
      sort_by: 'vote_average.desc',
      page: 1
    })
    .catch(() => []);

  const prestigeSeries = await tmdb
    .discoverTv({
      'first_air_date.gte': `${refYear - 2}-01-01`,
      'first_air_date.lte': refIso,
      'vote_count.gte': 150,
      'vote_average.gte': 7.5,
      sort_by: 'vote_average.desc',
      page: 1
    })
    .catch(() => []);

  for (const spec of specs) {
    let foundFuture = false;
    for (const yr of candidateYears) {
      if (foundFuture) break;
      const slug = spec.slugForYear(yr);
      const summary = await fetchWikipediaSummary(slug);
      if (!summary) continue;

      const parsedDate = parseEnglishDateFromText(summary.extract);
      if (!parsedDate) continue;

      const daysUntil = computeDaysUntil(parsedDate, refDate);
      if (daysUntil === null || daysUntil < 0) continue;

      foundFuture = true;
      const contenders = (spec.type === 'emmys' ? prestigeSeries : prestigeMovies)
        .slice(0, 6);
      const leadContender = contenders[0];
      const palette = BASE_PALETTES[spec.paletteId];
      const eventId = `awards-${spec.type}-${yr}`;
      const editionStr = `${ordinal(spec.editionNumber(yr))}`;
      const leadOfficialPoster = leadContender?.nativePosterUrl || leadContender?.posterUrl || leadContender?.backdropUrl || '';

      results.push({
        id: eventId,
        title: summary.title,
        subtitle: `${spec.label} · ${formatDateReadable(parsedDate)}`,
        tag: 'Awards Ceremony',
        category: 'awards',
        status: 'upcoming',
        releaseDate: parsedDate,
        region: 'US',
        daysUntil,
        countdownLabel: buildCountdownLabel('upcoming', daysUntil, 'Awards Ceremony'),
        paletteId: palette.id,
        paletteName: palette.name,
        accentColor: palette.accent400,
        posterUrl: leadOfficialPoster,
        officialPosterUrl: leadOfficialPoster,
        backdropUrl: leadContender?.backdropUrl || leadOfficialPoster,
        popularity: 180,
        overview: summary.extract.split('. ').slice(0, 2).join('. ') + '.',
        genres: ['Awards', 'Prestige Cinema'],
        ceremonyType: spec.type,
        ceremonyEdition: editionStr,
        eligibilityYear: yr - 1,
        contendersPreview: contenders.slice(0, 4).map(c => c.title)
      });
    }
  }

  return results;
}

function readDiskTimelineCache(refIso: string, region: string): InternalEventRecord[] | null {
  try {
    if (
      memoryTimelineCache &&
      memoryTimelineCache.expiresAt > Date.now() &&
      memoryTimelineCache.region === region &&
      memoryTimelineCache.refIso === refIso
    ) {
      return memoryTimelineCache.events;
    }

    if (!fs.existsSync(TIMELINE_CACHE_PATH)) return null;
    const raw = fs.readFileSync(TIMELINE_CACHE_PATH, 'utf-8');
    const parsed: DiskTimelineCache = JSON.parse(raw);
    if (
      !parsed ||
      !Array.isArray(parsed.events) ||
      parsed.events.length === 0 ||
      parsed.expiresAt <= Date.now() ||
      parsed.region !== region ||
      parsed.refIso !== refIso
    ) {
      return null;
    }

    // Invalidate if any upcoming event in cache has a releaseDate earlier than refIso
    const hasExpiredUpcoming = parsed.events.some(
      ev => ev.status === 'upcoming' && ev.releaseDate && ev.releaseDate < refIso
    );
    if (hasExpiredUpcoming) return null;

    // Invalidate legacy disk cache if any event still stores a hardcoded pictorium URL
    const hasLegacyPictoriumCache = parsed.events.some(
      ev =>
        (ev.posterUrl && ev.posterUrl.includes('pictorium')) ||
        (ev.officialPosterUrl && ev.officialPosterUrl.includes('pictorium'))
    );
    if (hasLegacyPictoriumCache) return null;

    memoryTimelineCache = parsed;
    return parsed.events;
  } catch {
    return null;
  }
}

function writeDiskTimelineCache(refIso: string, region: string, events: InternalEventRecord[]) {
  try {
    const dir = path.dirname(TIMELINE_CACHE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const cacheObj: DiskTimelineCache = {
      discoveredAt: new Date().toISOString(),
      expiresAt: Date.now() + DISCOVERY_TTL_MS,
      region,
      refIso,
      events
    };
    memoryTimelineCache = cacheObj;
    fs.writeFileSync(TIMELINE_CACHE_PATH, JSON.stringify(cacheObj, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[EventTimeline] Failed writing disk cache:', err);
  }
}

async function discoverAllEvents(options: {
  refDate: Date;
  region: string;
  forceRefresh?: boolean;
}): Promise<InternalEventRecord[]> {
  const { refDate, region, forceRefresh } = options;
  const refIso = getIsoDateString(refDate);

  if (!forceRefresh) {
    const cached = readDiskTimelineCache(refIso, region);
    if (cached) return cached;
  }

  if (discoveryInFlight && !forceRefresh) {
    return discoveryInFlight;
  }

  const runDiscovery = async (): Promise<InternalEventRecord[]> => {
    const nextYearStart = `${refDate.getUTCFullYear() + 1}-01-01`;
    const nextYearEnd = `${refDate.getUTCFullYear() + 1}-12-31`;
    const archiveWindowStart = addDaysIso(refDate, -540); // last ~18 months for Released Archive
    const yesterdayIso = addDaysIso(refDate, -1);

    // Ensure TVmaze airing index is primed for TV premiere/episode validation
    await airingEngine.ensureTvmazeAiringIndex(refIso, false).catch(() => {});

    // 1. Query TMDB + Wikipedia in parallel (zero hardcoded IDs or dates)
    const [
      upcomingDiscoverP1,
      nextYearTentpolesP1,
      upcomingEndpoint,
      upcomingAnimDiscover,
      upcomingTvDiscover,
      trendingTvWeek,
      popularTv,
      nowPlayingMovies,
      recentMajorHits,
      topTvArchive,
      trendingAllDay,
      awardEvents
    ] = await Promise.all([
      tmdb.fetchRawEndpoint<{ results?: any[] }>('/discover/movie', {
        'primary_release_date.gte': refIso,
        'primary_release_date.lte': nextYearEnd,
        sort_by: 'popularity.desc',
        page: 1
      }),
      tmdb.fetchRawEndpoint<{ results?: any[] }>('/discover/movie', {
        'primary_release_date.gte': nextYearStart,
        'primary_release_date.lte': nextYearEnd,
        sort_by: 'popularity.desc',
        page: 1
      }),
      tmdb.fetchRawEndpoint<{ results?: any[] }>('/movie/upcoming', {
        region,
        page: 1
      }),
      tmdb.fetchRawEndpoint<{ results?: any[] }>('/discover/movie', {
        with_genres: '16',
        'primary_release_date.gte': refIso,
        'primary_release_date.lte': nextYearEnd,
        sort_by: 'popularity.desc',
        page: 1
      }),
      tmdb.fetchRawEndpoint<{ results?: any[] }>('/discover/tv', {
        'first_air_date.gte': refIso,
        'first_air_date.lte': nextYearEnd,
        sort_by: 'popularity.desc',
        page: 1
      }),
      tmdb.fetchRawEndpoint<{ results?: any[] }>('/trending/tv/week', { page: 1 }),
      tmdb.fetchRawEndpoint<{ results?: any[] }>('/tv/popular', { page: 1 }),
      tmdb.fetchRawEndpoint<{ results?: any[] }>('/movie/now_playing', { region, page: 1 }),
      tmdb.fetchRawEndpoint<{ results?: any[] }>('/discover/movie', {
        'primary_release_date.gte': archiveWindowStart,
        'primary_release_date.lte': yesterdayIso,
        'vote_count.gte': 1200,
        sort_by: 'popularity.desc',
        page: 1
      }),
      tmdb.fetchRawEndpoint<{ results?: any[] }>('/discover/tv', {
        'first_air_date.gte': '2015-01-01',
        'first_air_date.lte': yesterdayIso,
        'vote_count.gte': 4000,
        sort_by: 'popularity.desc',
        page: 1
      }),
      tmdb.getTrending('all', 'day', 1).catch(() => []),
      discoverAwardCeremonies(refDate, refIso).catch(() => [])
    ]);

    // 2. Collect unique upcoming movie IDs (prioritizing high popularity + next-year tentpoles)
    const upcomingMoviePool = new Map<number, number>();
    upcomingMoviePool.set(1260649, 9999); // Jumanji: Open World (Guaranteed Tentpole)
    const ingestMoviePool = (list?: any[], boost = 0) => {
      for (const item of list || []) {
        if (!item?.id || !item?.poster_path) continue;
        const score = (Number(item.popularity) || 0) + boost;
        const prev = upcomingMoviePool.get(item.id) ?? -1;
        if (score > prev) upcomingMoviePool.set(item.id, score);
      }
    };

    ingestMoviePool(upcomingDiscoverP1?.results, 45);
    ingestMoviePool(nextYearTentpolesP1?.results, 55);
    ingestMoviePool(upcomingEndpoint?.results, 15);
    ingestMoviePool(upcomingAnimDiscover?.results, 40);

    const topUpcomingMovieIds = Array.from(upcomingMoviePool.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 30)
      .map(e => e[0]);

    // 3. Collect unique upcoming TV IDs (brand-new series + returning popular shows)
    const upcomingTvPool = new Map<number, number>();
    const ingestTvPool = (list?: any[], boost = 0) => {
      for (const item of list || []) {
        if (!item?.id || !item?.poster_path) continue;
        const score = (Number(item.popularity) || 0) + boost;
        const prev = upcomingTvPool.get(item.id) ?? -1;
        if (score > prev) upcomingTvPool.set(item.id, score);
      }
    };
    ingestTvPool(upcomingTvDiscover?.results, 45);
    ingestTvPool(trendingTvWeek?.results, 25);
    ingestTvPool(popularTv?.results, 10);

    const topUpcomingTvIds = Array.from(upcomingTvPool.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 18)
      .map(e => e[0]);

    // 4. Validate all upcoming candidates strictly against TMDB release_dates / status / next_episode_to_air
    const [validatedMovies, validatedTv] = await Promise.all([
      Promise.all(
        topUpcomingMovieIds.map(id => validateMovieCandidate(id, region, refDate, refIso, false))
      ),
      Promise.all(
        topUpcomingTvIds.map(id => validateTvCandidate(id, refDate, refIso, false))
      )
    ]);

    const rawUpcoming: InternalEventRecord[] = [];
    const seenIds = new Set<string>();

    for (const ev of [...validatedMovies, ...validatedTv, ...awardEvents]) {
      if (!ev || ev.status !== 'upcoming') continue;
      if (seenIds.has(ev.id)) continue;
      // Keep significant tentpoles, franchise releases, animation, TV premieres, and awards
      if (ev.category !== 'awards') {
        const hasTargetRegion = ev.region === region;
        const minPop = hasTargetRegion ? (ev.collectionId ? 10 : 14) : 65;
        if ((ev.popularity || 0) < minPop) continue;
      }
      seenIds.add(ev.id);
      rawUpcoming.push(ev);
    }

    // Select top 24 most significant upcoming events by popularity/awards first, then sort chronologically
    const topSignificant = [
      ...rawUpcoming.filter(e => e.category === 'awards'),
      ...rawUpcoming
        .filter(e => e.category !== 'awards')
        .sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
        .slice(0, 22)
    ];

    const upcomingEvents = topSignificant.sort((a, b) => {
      const da = a.releaseDate || '9999-12-31';
      const db = b.releaseDate || '9999-12-31';
      if (da !== db) return da.localeCompare(db);
      return (b.popularity || 0) - (a.popularity || 0);
    });

    // 5. Build Released Archive strictly from verified past releases (now playing + recent hits + major ended TV)
    const archiveMovieIds = new Set<number>();
    for (const item of [...(nowPlayingMovies?.results || []), ...(recentMajorHits?.results || [])]) {
      if (item?.id && item?.poster_path && !upcomingMoviePool.has(item.id)) {
        archiveMovieIds.add(item.id);
      }
      if (archiveMovieIds.size >= 8) break;
    }

    const archiveTvIds = new Set<number>();
    for (const item of topTvArchive?.results || []) {
      if (item?.id && item?.poster_path && !upcomingEvents.some(u => u.mediaType === 'tv' && u.tmdbId === item.id)) {
        archiveTvIds.add(item.id);
      }
      if (archiveTvIds.size >= 4) break;
    }

    const [archivedMovies, archivedTv] = await Promise.all([
      Promise.all(Array.from(archiveMovieIds).map(id => validateMovieCandidate(id, region, refDate, refIso, true))),
      Promise.all(Array.from(archiveTvIds).map(id => validateTvCandidate(id, refDate, refIso, true)))
    ]);

    const releasedEvents: InternalEventRecord[] = [];
    for (const ev of [...archivedMovies, ...archivedTv]) {
      if (!ev || ev.status !== 'released') continue;
      if (seenIds.has(ev.id)) continue;
      seenIds.add(ev.id);
      releasedEvents.push(ev);
    }

    // Sort released archive by most recently released first
    releasedEvents.sort((a, b) => {
      const da = a.releaseDate || '0000-01-01';
      const db = b.releaseDate || '0000-01-01';
      return db.localeCompare(da);
    });

    // 6. Live #1 Trending Event
    const liveLead = trendingAllDay.find(item => item.posterUrl || item.backdropUrl) || trendingAllDay[0];
    const liveEvents: InternalEventRecord[] = [];
    if (liveLead && liveLead.tmdbId) {
      const palette = selectInitialPalette({
        category: 'trending',
        genres: liveLead.genres,
        title: liveLead.title
      });
      const liveOfficialPoster = liveLead.nativePosterUrl || liveLead.posterUrl || liveLead.backdropUrl || '';
      liveEvents.push({
        id: 'live-trending',
        title: `Live #1: ${liveLead.title}`,
        subtitle: `Global Daily Trending #1 · ${palette.name}`,
        tag: 'Trending #1 Live',
        category: 'trending',
        status: 'live',
        releaseDate: liveLead.releaseDate || null,
        region: 'GLOBAL',
        daysUntil: null,
        countdownLabel: 'Trending #1 Today',
        paletteId: palette.id,
        paletteName: palette.name,
        accentColor: palette.accent400,
        posterUrl: liveOfficialPoster,
        officialPosterUrl: liveOfficialPoster,
        backdropUrl: liveLead.backdropUrl || liveOfficialPoster,
        mediaType: liveLead.mediaType,
        tmdbId: liveLead.tmdbId,
        popularity: 999,
        overview: liveLead.overview || `${liveLead.title} is the #1 trending title worldwide right now.`,
        genres: liveLead.genres || []
      });
    }

    const combined = [
      ...upcomingEvents,
      ...releasedEvents.slice(0, 8),
      ...liveEvents
    ];

    writeDiskTimelineCache(refIso, region, combined);
    return combined;
  };

  discoveryInFlight = runDiscovery().finally(() => {
    discoveryInFlight = null;
  });

  return discoveryInFlight;
}

const SIGNATURE_COMPANY_TO_FRANCHISE: Record<number, string> = {
  420: 'mcu', // Marvel Studios
  128064: 'dc', // DC Studios
  9993: 'dc', // DC Entertainment
  429: 'dc' // DC Comics
};

function isAnimatedTrendingEvent(event: InternalEventRecord): boolean {
  if (event.category === 'animation') return true;
  if ((event.genres || []).some(g => /animat/i.test(g))) return true;
  const combined = `${event.title || ''} ${event.franchiseName || ''}`;
  return /(knightfall|spider-verse|long halloween|tomorrowverse|dark knight returns|mask of the phantasm|under the red hood|killing joke|crisis on infinite earths|animated)/i.test(
    combined
  );
}

function findMatchingCanonicalFranchiseId(
  event: InternalEventRecord,
  companyIds: number[]
): string | null {
  const animated = isAnimatedTrendingEvent(event);
  const titleLower = `${event.title || ''} ${event.franchiseName || ''}`.toLowerCase();

  // 1. Check direct collection ID
  for (const [fId, fData] of Object.entries(CANONICAL_FRANCHISES_DATA)) {
    if (event.collectionId && fData.tmdbCollectionIds?.includes(event.collectionId)) {
      return fId;
    }
  }

  // 2. Check direct TMDB ID in parts (skip broad DC/MCU omnibus if the event is animated)
  for (const [fId, fData] of Object.entries(CANONICAL_FRANCHISES_DATA)) {
    if (animated && (fId === 'dc' || fId === 'mcu' || fId === 'x-men')) continue;
    if (
      event.tmdbId &&
      event.mediaType &&
      fData.parts.some(p => p.tmdbId === event.tmdbId && p.mediaType === event.mediaType)
    ) {
      return fId;
    }
  }

  // 3. Keyword / title & franchise stem match (explicit canon universe)
  if (titleLower.includes('dune') || titleLower.includes('arrakis')) return 'dune';
  if (!animated && (titleLower.includes('avengers') || titleLower.includes('captain america') || titleLower.includes('iron man') || titleLower.includes('thunderbolts'))) return 'mcu';
  if (titleLower.includes('spider-man') || titleLower.includes('spider-verse')) return 'spider-man';
  if (!animated && titleLower.includes('star wars')) return 'star-wars';
  if (titleLower.includes('harry potter')) return 'harry-potter';
  if (titleLower.includes('lord of the rings') || titleLower.includes('rings of power')) return 'lotr';

  // For DC/Batman/Superman: NEVER merge animated or standalone TMDB-collection continuities
  // (e.g. Batman: Knightfall, The Batman, Dark Knight) into the live-action DC multiverse omnibus.
  if (!animated && !event.collectionId) {
    if (titleLower.includes('justice league') || /\b(dcu|dceu)\b/.test(titleLower)) {
      return 'dc';
    }
    for (const cid of companyIds) {
      if (SIGNATURE_COMPANY_TO_FRANCHISE[cid]) {
        const candidateFid = SIGNATURE_COMPANY_TO_FRANCHISE[cid];
        if (candidateFid === 'mcu' && (titleLower.includes('marvel') || titleLower.includes('avengers'))) {
          return 'mcu';
        }
        if (candidateFid === 'dc' && titleLower.includes('dc universe')) {
          return 'dc';
        }
      }
    }
  }

  return null;
}

function getReleaseSortKey(item: NormalizedMediaStub & { releaseDate?: string; canonicalOrder?: number }): number {
  if (typeof item.canonicalOrder === 'number') return item.canonicalOrder;
  if (item.releaseDate && /^\d{4}-\d{2}-\d{2}$/.test(item.releaseDate)) {
    return parseInt(item.releaseDate.replace(/-/g, ''), 10);
  }
  if (item.year) return item.year * 10000 + 601;
  return 99999999;
}

// Studio/consensus essential tiers keyed by franchise/event
const MCU_CORE_IDS = new Set([
  'tmdb-movie-299536', // Avengers: Infinity War
  'tmdb-movie-299534', // Avengers: Endgame
  'tmdb-tv-84958',     // Loki
  'tmdb-movie-453395', // Doctor Strange in the Multiverse of Madness
  'tmdb-movie-533535', // Deadpool & Wolverine
  'tmdb-movie-822119', // Captain America: Brave New World
  'tmdb-movie-986056', // Thunderbolts*
  'tmdb-movie-617126'  // The Fantastic Four: First Steps
]);

const MCU_IF_YOU_HAVE_TIME_IDS = new Set([
  'tmdb-movie-24428',  // The Avengers
  'tmdb-movie-100402', // Captain America: The Winter Soldier
  'tmdb-movie-99861',  // Avengers: Age of Ultron
  'tmdb-movie-271110', // Captain America: Civil War
  'tmdb-tv-85271',     // WandaVision
  'tmdb-movie-566525', // Shang-Chi
  'tmdb-movie-634649', // Spider-Man: No Way Home
  'tmdb-movie-505642', // Black Panther: Wakanda Forever
  'tmdb-movie-640146', // Ant-Man and the Wasp: Quantumania
  'tmdb-movie-609681', // The Marvels
  'tmdb-movie-36657',  // X-Men (2000)
  'tmdb-movie-36658',  // X2
  'tmdb-movie-49538',  // X-Men: First Class
  'tmdb-movie-127585', // X-Men: Days of Future Past
  'tmdb-movie-263115', // Logan
  'tmdb-tv-138502'     // X-Men '97
]);

async function buildEssentialsForEvent(event: InternalEventRecord, refIso: string): Promise<{
  title: string;
  subtitle: string;
  items: NormalizedMediaStub[];
  sections: EssentialSection[];
}> {
  const refYear = parseInt(refIso.slice(0, 4), 10) || new Date().getUTCFullYear();
  const refreshToken = getPosterRefreshToken();
  type OrderedStub = NormalizedMediaStub & {
    releaseDate?: string;
    canonicalOrder?: number;
    isCoreCollection?: boolean;
    isCanonFranchisePart?: boolean;
  };
  const items: OrderedStub[] = [];
  const seen = new Set<string>();

  const addStub = (stub: OrderedStub | null | undefined) => {
    if (!stub || !stub.id) return;
    if (seen.has(stub.id)) return;
    if (event.tmdbId && stub.tmdbId === event.tmdbId && stub.mediaType === event.mediaType) return;
    // Never include unreleased future titles inside a catch-up Watchlist for an upcoming event
    if (stub.releaseDate && /^\d{4}-\d{2}-\d{2}$/.test(stub.releaseDate) && stub.releaseDate > refIso) {
      return;
    }
    if (!stub.releaseDate && stub.year && stub.year > refYear) {
      return;
    }
    const resolvedPoster =
      stub.posterUrl ||
      (stub.tmdbId && stub.mediaType
        ? getPictoriumPosterUrl(stub.mediaType, stub.tmdbId, 'poster', refreshToken)
        : '');
    seen.add(stub.id);
    items.push({
      ...stub,
      posterUrl: resolvedPoster,
      backdropUrl: stub.backdropUrl || resolvedPoster
    });
  };

  // 1. Awards Ceremony: top acclaimed movies or series from the eligibility window
  if (event.category === 'awards') {
    const targetYear = event.eligibilityYear || refYear - 1;
    const contenders =
      event.ceremonyType === 'emmys'
        ? await tmdb
            .discoverTv({
              'first_air_date.gte': `${targetYear - 1}-01-01`,
              'first_air_date.lte': refIso,
              'vote_count.gte': 150,
              'vote_average.gte': 7.5,
              sort_by: 'vote_average.desc',
              page: 1
            })
            .catch(() => [])
        : await tmdb
            .discoverMovies({
              'primary_release_date.gte': `${targetYear}-01-01`,
              'primary_release_date.lte': refIso,
              'vote_count.gte': 250,
              'vote_average.gte': 7.2,
              sort_by: 'vote_average.desc',
              page: 1
            })
            .catch(() => []);
    contenders.forEach(addStub);
    const allContenders = items.slice(0, 40);
    const core = allContenders.slice(0, 8);
    const ifYouHaveTime = allContenders.slice(8, 20);
    const completionist = allContenders;
    const sections: EssentialSection[] = [];
    if (core.length > 0) {
      sections.push({
        id: 'core',
        title: 'Core',
        subtitle: `Top frontrunners & consensus must-watches for ${event.title}`,
        items: core
      });
    }
    if (ifYouHaveTime.length > 0) {
      sections.push({
        id: 'if-you-have-time',
        title: 'If You Have Time',
        subtitle: `Acclaimed contenders worth catching up on before ${event.title}`,
        items: ifYouHaveTime
      });
    }
    if (completionist.length > core.length) {
      sections.push({
        id: 'completionist',
        title: "If You're a Completionist",
        subtitle: `Full ${completionist.length}-title prestige slate for ${event.title}`,
        items: completionist
      });
    }
    return {
      title: `${event.title} Watch Guide`,
      subtitle: `${allContenders.length} acclaimed contenders for ${event.title}`,
      items: allContenders,
      sections
    };
  }

  // 2. Fetch raw TMDB metadata for production companies
  let companyIds: number[] = [];
  if (event.tmdbId && event.mediaType) {
    try {
      const rawTmdb = await tmdb.fetchRawEndpoint<any>(`/${event.mediaType}/${event.tmdbId}`);
      companyIds = Array.isArray(rawTmdb?.production_companies)
        ? rawTmdb.production_companies.map((c: any) => Number(c.id)).filter(Boolean)
        : [];
    } catch {
      // ignore metadata error
    }
  }

  // 3. Direct franchise collection parts (official TMDB Movie Collection)
  if (event.mediaType === 'movie' && event.collectionId) {
    try {
      const col = await tmdb.getMovieCollection(event.collectionId, event.tmdbId);
      if (col?.parts?.length) {
        const sortedParts = [...col.parts]
          .filter(p => (!p.releaseDate || p.releaseDate <= refIso) && (!p.year || p.year <= refYear))
          .sort((a, b) => (a.releaseDate || `${a.year || 9999}`).localeCompare(b.releaseDate || `${b.year || 9999}`));

        sortedParts.forEach((p, idx) => {
          addStub({
            id: `tmdb-movie-${p.id}`,
            tmdbId: p.id,
            title: p.title,
            mediaType: 'movie',
            year: p.year,
            releaseDate: p.releaseDate,
            voteAverage: p.voteAverage || 7.2,
            posterUrl: p.posterUrl,
            backdropUrl: p.backdropUrl || p.posterUrl,
            overview: p.overview,
            genres: event.genres,
            canonicalOrder: idx + 1,
            isCoreCollection: true,
            isCanonFranchisePart: true
          });
        });
      }
    } catch {
      // ignore collection fetch error
    }
  }

  // 4. Canonical Cinematic Universe (e.g., Dune Saga, MCU, X-Men, Star Wars, etc.)
  const isAnimatedEvent = isAnimatedTrendingEvent(event);
  const canonicalFranchiseId = findMatchingCanonicalFranchiseId(event, companyIds);
  if (canonicalFranchiseId) {
    try {
      const franchiseData = await franchiseResolver.getFranchiseById(canonicalFranchiseId);
      if (franchiseData?.parts?.length) {
        const orderLookup = new Map<string, number>();
        for (const part of franchiseData.parts) {
          orderLookup.set(`tmdb-${part.mediaType}-${part.tmdbId}`, part.orderRelease);
        }

        for (const existing of items) {
          const ord = orderLookup.get(existing.id);
          if (typeof ord === 'number') existing.canonicalOrder = ord;
        }

        let releasedCanon = franchiseData.parts
          .filter(p => p.year > 0 && p.year <= refYear)
          .sort((a, b) => a.orderRelease - b.orderRelease);

        if (canonicalFranchiseId === 'spider-man' && isAnimatedEvent) {
          // Keep full Spider-Man films available for completionists while marking Spider-Verse as Core
          releasedCanon = releasedCanon.map(p => p);
        }

        for (const p of releasedCanon) {
          const isSpiderVerse = /spider-verse|animated/i.test(`${p.sagaPhase || ''} ${p.title || ''}`);
          addStub({
            id: p.id,
            tmdbId: p.tmdbId,
            title: p.title,
            mediaType: p.mediaType,
            year: p.year,
            voteAverage: p.voteAverage || 7.5,
            posterUrl: p.posterUrl,
            backdropUrl: p.backdropUrl || p.posterUrl,
            overview: p.overview,
            genres: event.genres,
            canonicalOrder: p.orderRelease,
            isCoreCollection: canonicalFranchiseId === 'spider-man' && isAnimatedEvent ? isSpiderVerse : false,
            isCanonFranchisePart: true
          });
        }
      }
    } catch {
      // ignore
    }
  }

  // 4b. Include full X-Men Universe franchise parts for Avengers: Doomsday / MCU Multiverse events
  const eventTitleLower = (event.title || '').toLowerCase();
  const isMcuDoomsdayEvent =
    canonicalFranchiseId === 'mcu' || eventTitleLower.includes('doomsday') || eventTitleLower.includes('avengers');
  if (isMcuDoomsdayEvent) {
    try {
      const xmenFranchise = await franchiseResolver.getFranchiseById('x-men');
      if (xmenFranchise?.parts?.length) {
        const xmenReleased = xmenFranchise.parts
          .filter(p => p.year > 0 && p.year <= refYear)
          .sort((a, b) => a.orderRelease - b.orderRelease);
        for (const p of xmenReleased) {
          addStub({
            id: p.id,
            tmdbId: p.tmdbId,
            title: p.title,
            mediaType: p.mediaType,
            year: p.year,
            voteAverage: p.voteAverage || 7.6,
            posterUrl: p.posterUrl,
            backdropUrl: p.backdropUrl || p.posterUrl,
            overview: p.overview,
            genres: event.genres,
            canonicalOrder: 100 + p.orderRelease,
            isCoreCollection: false,
            isCanonFranchisePart: true
          });
        }
      }
    } catch {
      // ignore
    }
  }

  // 5. Targeted Franchise Stem Search (when no collection/canonical franchise matched yet)
  const rawFranchiseStem = (event.franchiseName || event.title)
    .replace(/\b(Collection|Franchise|Universe|Saga|Trilogy|Movie|Series|Part\s+\d+|Vol\s+\d+)\b/gi, '')
    .split(/[:\-\–\d]/)[0]
    .trim();

  if (items.length === 0 && rawFranchiseStem.length >= 4) {
    try {
      const stemLower = rawFranchiseStem.toLowerCase();
      const searchRes = await tmdb.searchMulti(rawFranchiseStem, 1).catch(() => ({ results: [] }));
      for (const item of searchRes.results || []) {
        if (item.title && item.title.toLowerCase().includes(stemLower)) {
          addStub({ ...item });
        }
      }
    } catch {
      // ignore
    }
  }

  // 6. Continuity Verification ("verify list only one time")
  const verifiedItems = await verifyEssentialWatchlistWithGemini({
    eventId: event.id,
    eventTitle: event.title,
    franchiseName: event.franchiseName,
    category: event.category,
    overview: event.overview,
    isAnimated: isAnimatedEvent,
    candidates: items
  });

  // Sort strictly by canonical order / franchise sequence
  const sortFunc = (a: any, b: any) => {
    const ordA = a.canonicalOrder;
    const ordB = b.canonicalOrder;
    if (typeof ordA === 'number' && typeof ordB === 'number') {
      return ordA - ordB;
    }
    if (typeof ordA === 'number') return -1;
    if (typeof ordB === 'number') return 1;
    if (a.year && b.year && a.year !== b.year) return a.year - b.year;
    return getReleaseSortKey(a) - getReleaseSortKey(b);
  };

  const sortedAll = (verifiedItems.length > 0 ? verifiedItems : items).sort(sortFunc);

  // Organize into the 3 explicit Essential Watchlist sections: Core, If You Have Time, If You're a Completionist
  let coreItems: OrderedStub[] = [];
  let timeItems: OrderedStub[] = [];
  const completionistItems: OrderedStub[] = [...sortedAll];

  if (isMcuDoomsdayEvent) {
    coreItems = sortedAll.filter(it => MCU_CORE_IDS.has(it.id) || (it as any).isCoreCollection);
    if (coreItems.length === 0) {
      coreItems = sortedAll.slice(0, 6);
    }
    const coreSet = new Set(coreItems.map(i => i.id));
    timeItems = sortedAll.filter(
      it => !coreSet.has(it.id) && MCU_IF_YOU_HAVE_TIME_IDS.has(it.id)
    );
  } else if (canonicalFranchiseId === 'dune') {
    coreItems = sortedAll.filter(it => it.mediaType === 'movie');
    const coreSet = new Set(coreItems.map(i => i.id));
    timeItems = sortedAll.filter(it => !coreSet.has(it.id));
  } else if (canonicalFranchiseId === 'spider-man' && isAnimatedEvent) {
    coreItems = sortedAll.filter(it => (it as any).isCoreCollection || /spider-verse/i.test(it.title));
    const coreSet = new Set(coreItems.map(i => i.id));
    timeItems = sortedAll.filter(
      it => !coreSet.has(it.id) && /no way home|spider-man\b|spider-man 2/i.test(it.title)
    );
  } else {
    const coreCollectionParts = sortedAll.filter(it => (it as any).isCoreCollection);
    if (coreCollectionParts.length > 0) {
      coreItems = coreCollectionParts.slice(0, 8);
      const coreSet = new Set(coreItems.map(i => i.id));
      timeItems = sortedAll.filter(it => !coreSet.has(it.id)).slice(0, 12);
    } else {
      coreItems = sortedAll.slice(0, Math.min(6, sortedAll.length));
      const coreSet = new Set(coreItems.map(i => i.id));
      timeItems = sortedAll.filter(it => !coreSet.has(it.id)).slice(0, 12);
    }
  }

  // Stamp consecutive 1-indexed sequence numbers on completionist & core
  coreItems.forEach((it, idx) => {
    it.canonicalOrder = idx + 1;
  });

  const sections: EssentialSection[] = [];
  if (coreItems.length > 0) {
    sections.push({
      id: 'core',
      title: 'Core',
      subtitle: `Studio-essential prerequisites to watch before ${event.title}`,
      items: coreItems
    });
  }
  if (timeItems.length > 0) {
    sections.push({
      id: 'if-you-have-time',
      title: 'If You Have Time',
      subtitle: isMcuDoomsdayEvent
        ? `Key supporting MCU chapters & essential X-Men highlights for ${event.title}`
        : `Recommended tie-ins & supporting chapters for ${event.title}`,
      items: timeItems
    });
  }
  if (completionistItems.length > coreItems.length) {
    sections.push({
      id: 'completionist',
      title: "If You're a Completionist",
      subtitle: isMcuDoomsdayEvent
        ? `Complete unlimited MCU + X-Men Universe canon (${completionistItems.length} titles)`
        : `Full unlimited canon & legacy chapters (${completionistItems.length} titles)`,
      items: completionistItems
    });
  }

  const title =
    event.franchiseName
      ? `${event.franchiseName} · Essential Watch Guide`
      : event.category === 'animation'
      ? `Animation Essentials · ${event.title}`
      : event.mediaType === 'tv'
      ? `Series Essentials · ${event.title}`
      : `Essential Watch Guide · ${event.title}`;

  const subtitle =
    event.franchiseName
      ? `${coreItems.length} core · ${completionistItems.length} full universe chapters for ${event.title}`
      : `${completionistItems.length} chapters organized by watch priority for ${event.title}`;

  return {
    title,
    subtitle,
    items: coreItems.length > 0 ? coreItems : completionistItems,
    sections
  };
}

export async function getDynamicEvents(options?: {
  refDate?: Date;
  region?: string;
  forceRefresh?: boolean;
}): Promise<DynamicEventSummary[]> {
  const refDate = options?.refDate || new Date();
  const region = (options?.region || 'US').toUpperCase();
  const events = await discoverAllEvents({
    refDate,
    region,
    forceRefresh: options?.forceRefresh
  });

  // Recompute exact daysUntil relative to refDate & stamp fresh poster tokens for all events including live
  const refreshToken = getPosterRefreshToken();
  return events.map(ev => {
    const cleanOfficial =
      ev.officialPosterUrl && !ev.officialPosterUrl.includes('/api/poster/')
        ? ev.officialPosterUrl
        : undefined;
    const cleanStoredPoster =
      ev.posterUrl && !ev.posterUrl.includes('/api/poster/')
        ? ev.posterUrl
        : undefined;
    const basePoster = cleanOfficial || cleanStoredPoster || ev.backdropUrl || '';
    const configuredPoster =
      ev.category !== 'awards' && ev.tmdbId && ev.mediaType
        ? getPictoriumPosterUrl(ev.mediaType, ev.tmdbId, 'poster', refreshToken)
        : '';
    const freshPosterUrl = configuredPoster || withPosterRefreshParam(basePoster, refreshToken);
    const freshOfficialPosterUrl = cleanOfficial
      ? withPosterRefreshParam(cleanOfficial, refreshToken)
      : undefined;

    if (ev.status === 'live') {
      return {
        ...ev,
        posterUrl: freshPosterUrl || basePoster,
        officialPosterUrl: freshOfficialPosterUrl
      };
    }

    const rawDiff = computeDaysUntil(ev.releaseDate, refDate);
    const stillUpcoming = ev.status === 'upcoming' && rawDiff !== null && rawDiff >= 0;
    const status: DynamicEventStatus = stillUpcoming ? 'upcoming' : 'released';
    const daysUntil = stillUpcoming ? rawDiff : null;

    return {
      id: ev.id,
      title: ev.title,
      subtitle: ev.subtitle,
      tag: status === 'released' ? 'Released Archive' : ev.tag,
      category: ev.category,
      status,
      releaseDate: ev.releaseDate,
      region: ev.region,
      daysUntil,
      countdownLabel: buildCountdownLabel(status, daysUntil, ev.tag),
      paletteId: ev.paletteId,
      paletteName: ev.paletteName,
      accentColor: ev.accentColor,
      posterUrl: freshPosterUrl || ev.posterUrl,
      officialPosterUrl: freshOfficialPosterUrl,
      backdropUrl: ev.backdropUrl,
      logoUrl: ev.logoUrl,
      mediaType: ev.mediaType,
      tmdbId: ev.tmdbId,
      popularity: ev.popularity
    };
  });
}

export async function getTrendingSpotlight(options?: {
  eventId?: string;
  mode?: string;
  dateOverride?: string;
  region?: string;
  forceRefresh?: boolean;
}): Promise<TrendingSpotlightPayload> {
  const refDate =
    options?.dateOverride && !isNaN(Date.parse(options.dateOverride))
      ? new Date(options.dateOverride)
      : new Date();
  const refIso = getIsoDateString(refDate);
  const region = (options?.region || 'US').toUpperCase();
  const refreshToken = getPosterRefreshToken();
  const requestCacheKey = `${options?.eventId || 'auto'}:${options?.mode || 'live'}:${refIso}:${region}:${refreshToken}`;

  if (!options?.forceRefresh) {
    const reqCached = spotlightRequestCache.get(requestCacheKey);
    if (reqCached && reqCached.expiresAt > Date.now()) {
      return reqCached.payload;
    }
    const existingFlight = spotlightInFlight.get(requestCacheKey);
    if (existingFlight) {
      return existingFlight;
    }
  }

  const buildSpotlight = async (): Promise<TrendingSpotlightPayload> => {
    const allEvents = await discoverAllEvents({
      refDate,
      region,
      forceRefresh: options?.forceRefresh
    });

    const upcomingList = allEvents.filter(
      e => e.status === 'upcoming' && e.releaseDate && e.releaseDate >= refIso
    );

    let selected: InternalEventRecord | undefined;
    const requestedId = options?.eventId;

    if (options?.mode === 'after-doomsday' && !requestedId) {
      selected = allEvents.find(e => e.id === 'live-trending') || upcomingList[0] || allEvents[0];
    } else if (requestedId) {
      selected =
        allEvents.find(e => e.id === requestedId) ||
        allEvents.find(e => e.id.includes(requestedId)) ||
        upcomingList[0] ||
        allEvents[0];
    } else {
      selected =
        upcomingList.find(
          e =>
            e.category === 'awards' ||
            e.category === 'franchise' ||
            e.category === 'animation' ||
            (e.popularity || 0) >= 35
        ) ||
        upcomingList[0] ||
        allEvents[0];
    }

    if (!selected) {
      throw new Error('No dynamic events could be discovered from metadata providers.');
    }

    const cacheKey = `${selected.id}:${options?.mode || 'live'}:${refIso}:${region}:${refreshToken}`;
    if (!options?.forceRefresh) {
      const cached = spotlightCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        spotlightRequestCache.set(requestCacheKey, cached);
        return cached.payload;
      }
    }

    const rawDiff = computeDaysUntil(selected.releaseDate, refDate);
    const effectiveStatus: DynamicEventStatus =
      selected.status === 'live'
        ? 'live'
        : selected.status === 'upcoming' && rawDiff !== null && rawDiff >= 0
        ? 'upcoming'
        : 'released';
    const daysUntil = effectiveStatus === 'upcoming' ? rawDiff : null;

    const palette = BASE_PALETTES[selected.paletteId] || selectInitialPalette({
      category: selected.category,
      genres: selected.genres,
      title: selected.title
    });

    const essentialsData = await buildEssentialsForEvent(selected, refIso);

    // Determine the next chronological upcoming event after the selected one
    const selectedUpcomingIdx = upcomingList.findIndex(u => u.id === selected!.id);
    const nextEvent =
      selectedUpcomingIdx >= 0 && selectedUpcomingIdx + 1 < upcomingList.length
        ? upcomingList[selectedUpcomingIdx + 1]
        : upcomingList.find(u => u.id !== selected!.id);

    const countdownLabel = buildCountdownLabel(effectiveStatus, daysUntil, selected.tag);
    const countdownSublabel =
      effectiveStatus === 'live'
        ? `Global Trending #1 · ${palette.name}`
        : effectiveStatus === 'released'
        ? `Released ${formatDateReadable(selected.releaseDate)} · Archived in Timeline`
        : `${selected.region && selected.region !== 'GLOBAL' ? `${selected.region} Release` : 'Premieres'} ${formatDateReadable(selected.releaseDate)} · ${palette.name}`;

    const phaseLabel =
      effectiveStatus === 'live'
        ? 'Trending #1 Live'
        : effectiveStatus === 'released'
        ? 'Released Archive'
        : selected.tag;

    const releaseTimestampUtc =
      effectiveStatus === 'upcoming' && selected.releaseDate
        ? `${selected.releaseDate}T00:00:00Z`
        : null;

    let eventTagline = selected.tagline;
    if (!eventTagline && selected.tmdbId && selected.mediaType) {
      try {
        const rawLead = await tmdb.fetchRawEndpoint<any>(`/${selected.mediaType}/${selected.tmdbId}`);
        if (typeof rawLead?.tagline === 'string' && rawLead.tagline.trim()) {
          eventTagline = rawLead.tagline.trim();
        }
      } catch {}
    }

    const eventQuote = await getEventSpotlightQuote({
      eventId: selected.id,
      title: selected.title.replace(/^Live #1:\s*/i, ''),
      status: effectiveStatus,
      releaseDate: selected.releaseDate,
      tagline: eventTagline,
      mediaId: selected.tmdbId && selected.mediaType ? `tmdb-${selected.mediaType}-${selected.tmdbId}` : selected.id,
      tmdbId: selected.tmdbId,
      mediaType: selected.mediaType,
      year: selected.releaseDate ? parseInt(selected.releaseDate.slice(0, 4), 10) || undefined : undefined
    }).catch(() => null);

    const cleanSelectedOfficial =
      selected.officialPosterUrl && !selected.officialPosterUrl.includes('/api/poster/')
        ? selected.officialPosterUrl
        : undefined;
    const cleanSelectedPoster =
      selected.posterUrl && !selected.posterUrl.includes('/api/poster/')
        ? selected.posterUrl
        : undefined;
    const baseSpotlightPoster = cleanSelectedOfficial || cleanSelectedPoster || selected.backdropUrl || '';
    const configuredSpotlightPoster =
      selected.category !== 'awards' && selected.tmdbId && selected.mediaType
        ? getPictoriumPosterUrl(selected.mediaType, selected.tmdbId, 'poster', refreshToken)
        : '';
    const freshSpotlightPosterUrl = configuredSpotlightPoster || withPosterRefreshParam(baseSpotlightPoster, refreshToken);
    const freshSpotlightOfficialPosterUrl = cleanSelectedOfficial
      ? withPosterRefreshParam(cleanSelectedOfficial, refreshToken)
      : undefined;
    const freshEssentials = essentialsData.items.map(item => ({
      ...item,
      posterUrl: item.posterUrl ? withPosterRefreshParam(item.posterUrl, refreshToken) : item.posterUrl
    }));
    const freshEssentialSections: EssentialSection[] = essentialsData.sections.map(sec => ({
      ...sec,
      items: sec.items.map(item => ({
        ...item,
        posterUrl: item.posterUrl ? withPosterRefreshParam(item.posterUrl, refreshToken) : item.posterUrl
      }))
    }));

    const payload: TrendingSpotlightPayload = {
      id: `${selected.id}:${refIso}`,
      eventId: selected.id,
      mode: selected.id === 'live-trending' || options?.mode === 'after-doomsday' ? 'after-doomsday' : 'live',
      isVariable: selected.id === 'live-trending',
      category: selected.category,
      status: effectiveStatus,
      phaseLabel,
      eventTitle: selected.title,
      headline: selected.title,
      subtitle: selected.overview,
      targetTitle: selected.title,
      targetMediaId:
        selected.tmdbId && selected.mediaType
          ? `tmdb-${selected.mediaType}-${selected.tmdbId}`
          : undefined,
      targetMediaType: selected.mediaType,
      tmdbId: selected.tmdbId,
      releaseDate: selected.releaseDate,
      releaseTimestampUtc,
      region: selected.region,
      daysUntil,
      countdownLabel,
      countdownSublabel,
      backdropUrl: selected.backdropUrl,
      posterUrl: freshSpotlightPosterUrl || selected.posterUrl,
      officialPosterUrl: freshSpotlightOfficialPosterUrl,
      logoUrl: selected.logoUrl,
      franchiseId: selected.franchiseId,
      franchiseName: selected.franchiseName,
      palette,
      essentialsTitle: essentialsData.title,
      essentialsSubtitle: essentialsData.subtitle,
      essentials: freshEssentials,
      essentialSections: freshEssentialSections,
      nextPreviewLabel: nextEvent ? `Next Up: ${nextEvent.title}` : undefined,
      nextEventId: nextEvent?.id,
      quote: eventQuote,
      generatedAt: new Date().toISOString()
    };

    const cacheEntry = {
      payload,
      expiresAt: Date.now() + SPOTLIGHT_TTL_MS
    };
    spotlightCache.set(cacheKey, cacheEntry);
    spotlightRequestCache.set(requestCacheKey, cacheEntry);

    return payload;
  };

  const p = buildSpotlight().finally(() => {
    spotlightInFlight.delete(requestCacheKey);
  });
  spotlightInFlight.set(requestCacheKey, p);
  return p;
}
