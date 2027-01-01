import { db } from './db.js';
import { tmdb } from './tmdb.js';
import { simkl, SimklCandidateItem } from './simkl.js';
import { RecommendationItem, NormalizedMediaStub } from './types.js';
import { normalizeGenreString } from './genre-taxonomy.js';
import {
  xperienceCatalogs,
  type XperienceCatalogDescriptor
} from './xperience-catalogs.js';
import {
  formatForYouCatalogTitle,
  getBingecatForYouSortOrder,
  isAiRecommendationCatalog,
  isBecauseYouWatchedCatalog
} from '../shared/bingecatUtils.js';

const TMDB_IMG_W500 = 'https://image.tmdb.org/t/p/w500';
const TMDB_IMG_ORIG = 'https://image.tmdb.org/t/p/original';
const REC_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

const TMDB_GENRE_ID_TO_NAME: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action & Adventure',
  10765: 'Sci-Fi & Fantasy',
  10768: 'War & Politics'
};

export interface RecommendationSection {
  id: string;
  title: string;
  subtitle: string;
  items: RecommendationItem[];
  catalogRef?: {
    type: 'movie' | 'series';
    catalogId: string;
  };
}

export interface RecommendationOptions {
  profileId?: string;
  mediaType?: 'all' | 'movie' | 'tv';
  mood?: 'all' | 'because_you_watched' | 'hidden_gems' | 'acclaimed' | 'recent';
  genre?: string;
  refresh?: boolean;
  excludeIds?: string[];
  catalogsOnly?: boolean;
}

export interface PersonalizedRecommendationsResult {
  recommendations: RecommendationItem[];
  sections: RecommendationSection[];
  tasteProfile: {
    topGenres: { genre: string; score: number }[];
    topSeeds: string[];
    totalAnalyzed: number;
    aiCuratorNote?: string;
  };
}

export interface MoreLikeThisResult {
  items: RecommendationItem[];
  seedTitle?: string;
  sourceTier: 'simkl' | 'tmdb';
}

interface SeedDescriptor {
  mediaId: string;
  tmdbId: number;
  title: string;
  mediaType: 'movie' | 'tv';
  weight: number;
  isFavorite: boolean;
}

interface MergedCandidate {
  tmdbId: number;
  stub: NormalizedMediaStub;
  score: number;
  fromSimkl: boolean;
  fromTmdbFallback: boolean;
  seedMatches: string[];
  tags: Set<'seed' | 'trending' | 'hidden_gem' | 'acclaimed' | 'recent' | 'simkl' | 'tmdb'>;
  reason?: string;
  primaryGenre?: string;
}

function parseTmdbId(mediaId: string): number | null {
  if (!mediaId) return null;
  const m = String(mediaId).match(/(?:tmdb-(?:movie|tv)-|^(?:movie|tv)-)?(\d+)$/i);
  if (!m) return null;
  const num = parseInt(m[1], 10);
  return !isNaN(num) && num > 0 ? num : null;
}

function parseMediaTypeFromId(mediaId: string): 'movie' | 'tv' | undefined {
  if (/^tmdb-movie-|^movie-/i.test(mediaId)) return 'movie';
  if (/^tmdb-tv-|^tv-|^series-/i.test(mediaId)) return 'tv';
  return undefined;
}

function enforceMaxWords(text: string | undefined, maxWords: number = 12): string {
  const cleaned = String(text || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .trim();
  if (!cleaned) return '';
  const words = cleaned.split(' ');
  if (words.length <= maxWords) return cleaned;
  return words.slice(0, maxWords).join(' ').replace(/[,:;–—-]+$/, '');
}

function mapRawTmdbToStub(raw: any, mediaType: 'movie' | 'tv'): NormalizedMediaStub | null {
  if (!raw || !raw.id) return null;
  const title = mediaType === 'movie' ? (raw.title || raw.original_title) : (raw.name || raw.original_name);
  if (!title) return null;
  if (!raw.poster_path && !raw.backdrop_path) return null;

  const dateStr = mediaType === 'movie' ? raw.release_date : raw.first_air_date;
  const year = dateStr && /^\d{4}/.test(dateStr) ? parseInt(dateStr.slice(0, 4), 10) : undefined;
  const genres = Array.isArray(raw.genre_ids)
    ? raw.genre_ids.map((id: number) => TMDB_GENRE_ID_TO_NAME[id]).filter(Boolean)
    : [];

  return {
    id: `tmdb-${mediaType}-${raw.id}`,
    tmdbId: Number(raw.id),
    title,
    mediaType,
    year,
    releaseDate: dateStr || undefined,
    posterUrl: raw.poster_path ? `${TMDB_IMG_W500}${raw.poster_path}` : `${TMDB_IMG_W500}${raw.backdrop_path}`,
    nativePosterUrl: raw.poster_path ? `${TMDB_IMG_W500}${raw.poster_path}` : undefined,
    backdropUrl: raw.backdrop_path ? `${TMDB_IMG_ORIG}${raw.backdrop_path}` : `${TMDB_IMG_W500}${raw.poster_path}`,
    voteAverage: typeof raw.vote_average === 'number' ? raw.vote_average : 0,
    overview: raw.overview || '',
    genres
  };
}

function deterministicShuffle<T>(arr: T[], salt: number): T[] {
  const copy = [...arr];
  let s = salt || 1;
  for (let i = copy.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIdx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return results;
}

export class RecommendationEngine {
  private personalizedCache = new Map<string, { data: PersonalizedRecommendationsResult; expiresAt: number }>();
  private moreLikeThisCache = new Map<string, { data: MoreLikeThisResult; expiresAt: number }>();

  private async resolveSimklCandidate(item: SimklCandidateItem): Promise<NormalizedMediaStub | null> {
    try {
      if (item.tmdbId && item.tmdbId > 0) {
        const stub = await tmdb.getStubByTmdbId(item.mediaType, item.tmdbId);
        if (stub && stub.tmdbId && (stub.posterUrl || stub.backdropUrl)) {
          return stub;
        }
        // Try alternate mediaType if Simkl misclassified movie/tv
        const altType: 'movie' | 'tv' = item.mediaType === 'movie' ? 'tv' : 'movie';
        const altStub = await tmdb.getStubByTmdbId(altType, item.tmdbId);
        if (altStub && altStub.tmdbId && (altStub.posterUrl || altStub.backdropUrl)) {
          return altStub;
        }
      }

      if (item.imdbId && /^tt\d+$/i.test(item.imdbId)) {
        const foundStub = await tmdb.findStubByImdbId(item.imdbId, item.mediaType);
        if (foundStub && foundStub.tmdbId && (foundStub.posterUrl || foundStub.backdropUrl)) {
          return foundStub;
        }
      }
    } catch {
      // drop unresolved items
    }
    return null;
  }

  private buildDefaultReason(
    c: MergedCandidate,
    fallbackGenre: string,
    currentYear: number
  ): string {
    if (c.reason) return enforceMaxWords(c.reason, 12);
    if (c.seedMatches.length >= 2) {
      return enforceMaxWords(`Matches ${c.seedMatches[0]} and ${c.seedMatches[1]}`, 12);
    }
    if (c.seedMatches.length === 1) {
      return enforceMaxWords(`Because you liked ${c.seedMatches[0]}`, 12);
    }
    if (c.fromSimkl && c.tags.has('trending')) {
      return enforceMaxWords(`Trending on Simkl in ${c.primaryGenre || fallbackGenre}`, 12);
    }
    if (c.fromSimkl) {
      return enforceMaxWords(`Recommended on Simkl for ${c.primaryGenre || fallbackGenre} fans`, 12);
    }
    if (c.tags.has('hidden_gem')) {
      return enforceMaxWords(`Under-the-radar ${c.primaryGenre || fallbackGenre} pick (${c.stub.voteAverage.toFixed(1)}/10)`, 12);
    }
    if (c.tags.has('recent')) {
      return enforceMaxWords(`Recent ${c.primaryGenre || fallbackGenre} standout (${c.stub.year || currentYear})`, 12);
    }
    return enforceMaxWords(`High-affinity ${c.primaryGenre || fallbackGenre} match`, 12);
  }

  private toRecommendationItem(
    c: MergedCandidate,
    fallbackGenre: string,
    currentYear: number
  ): RecommendationItem {
    const clampedScore = Math.max(76, Math.min(99, Math.round(c.score)));
    const reason = this.buildDefaultReason(c, fallbackGenre, currentYear);
    return {
      ...c.stub,
      matchScore: clampedScore,
      reason,
      source: c.fromSimkl ? 'simkl' : c.seedMatches.length > 0 ? 'similar_seed' : 'taste_affinity',
      fromSimkl: c.fromSimkl,
      seedTitle: c.seedMatches[0],
      matchGenre: c.primaryGenre || c.stub.genres?.[0]
    };
  }

  private async runPipeline(params: {
    seeds: SeedDescriptor[];
    topGenres: { genre: string; score: number }[];
    excludedMediaIds: Set<string>;
    excludedTmdbIds: Set<number>;
    excludedTitles: Set<string>;
    mediaTypeFilter: 'all' | 'movie' | 'tv';
    genreFilter?: string;
    includeSimklTrending: boolean;
    mode: 'personalized' | 'more_like_this';
  }): Promise<{
    candidates: MergedCandidate[];
    sourceTier: 'simkl' | 'tmdb';
  }> {
    const {
      seeds,
      topGenres,
      excludedMediaIds,
      excludedTmdbIds,
      excludedTitles,
      mediaTypeFilter,
      genreFilter,
      includeSimklTrending,
      mode
    } = params;

    const currentYear = new Date().getUTCFullYear();
    const topGenreNamesLower = new Set(topGenres.map(g => g.genre.toLowerCase()));
    const candidateByTmdbId = new Map<number, MergedCandidate>();

    const isExcluded = (stub: NormalizedMediaStub): boolean => {
      const tmdbId = stub.tmdbId || parseTmdbId(stub.id);
      if (!tmdbId) return true;
      if (excludedTmdbIds.has(tmdbId)) return true;
      if (excludedMediaIds.has(stub.id)) return true;
      if (excludedMediaIds.has(`tmdb-${stub.mediaType}-${tmdbId}`)) return true;
      if (excludedTitles.has(stub.title.toLowerCase().trim())) return true;
      return false;
    };

    const ingest = (
      stub: NormalizedMediaStub | null | undefined,
      meta: {
        baseScore: number;
        fromSimkl?: boolean;
        fromTmdbFallback?: boolean;
        seedTitle?: string;
        tag: MergedCandidate['tags'] extends Set<infer U> ? U : never;
      }
    ) => {
      if (!stub || !stub.title) return;
      const tmdbId = stub.tmdbId || parseTmdbId(stub.id);
      if (!tmdbId || tmdbId <= 0) return;
      const normalizedStub: NormalizedMediaStub = {
        ...stub,
        id: `tmdb-${stub.mediaType}-${tmdbId}`,
        tmdbId
      };
      if (!normalizedStub.posterUrl && !normalizedStub.backdropUrl) return;
      if (isExcluded(normalizedStub)) return;
      if (mediaTypeFilter !== 'all' && normalizedStub.mediaType !== mediaTypeFilter) return;

      if (genreFilter) {
        const gf = genreFilter.toLowerCase();
        const matchesGenre = (normalizedStub.genres || []).some(
          g => g.toLowerCase().includes(gf) || gf.includes(g.toLowerCase())
        );
        if (!matchesGenre) return;
      }

      const existing = candidateByTmdbId.get(tmdbId);
      if (existing) {
        if (meta.fromSimkl) {
          existing.fromSimkl = true;
          existing.tags.add('simkl');
        }
        existing.tags.add(meta.tag);

        if (meta.seedTitle && !existing.seedMatches.includes(meta.seedTitle)) {
          existing.seedMatches.push(meta.seedTitle);
          existing.score += 7;
        } else {
          existing.score += 2.5;
        }
        return;
      }

      let genreBonus = 0;
      let matchedGenre: string | undefined;
      for (const g of normalizedStub.genres || []) {
        if (topGenreNamesLower.has(g.toLowerCase())) {
          genreBonus += 3;
          if (!matchedGenre) matchedGenre = g;
        }
      }
      const ratingBonus =
        normalizedStub.voteAverage >= 8.2
          ? 6
          : normalizedStub.voteAverage >= 7.5
          ? 4
          : normalizedStub.voteAverage >= 6.8
          ? 2
          : 0;

      const tags = new Set<MergedCandidate['tags'] extends Set<infer U> ? U : never>([meta.tag]);
      if (meta.fromSimkl) tags.add('simkl');
      if (normalizedStub.voteAverage >= 7.5) tags.add('acclaimed');
      if (normalizedStub.year && normalizedStub.year >= currentYear - 2) tags.add('recent');
      if (normalizedStub.voteAverage >= 7.4 && (!normalizedStub.rank || normalizedStub.rank > 40)) {
        tags.add('hidden_gem');
      }

      candidateByTmdbId.set(tmdbId, {
        tmdbId,
        stub: normalizedStub,
        score: meta.baseScore + Math.min(genreBonus, 9) + ratingBonus,
        fromSimkl: Boolean(meta.fromSimkl),
        fromTmdbFallback: Boolean(meta.fromTmdbFallback),
        seedMatches: meta.seedTitle ? [meta.seedTitle] : [],
        tags,
        primaryGenre: matchedGenre || normalizedStub.genres?.[0]
      });
    };

    // 1. Gather Simkl Seed Recommendations + Simkl Trending in parallel
    const activeSeeds = seeds.slice(0, mode === 'more_like_this' ? 1 : 4);

    const [simklSeedBuckets, simklTrendingRaw] = await Promise.all([
      Promise.all(
        activeSeeds.map(async seed => {
          const items = await simkl.getTitleRecommendations(seed.tmdbId, seed.mediaType).catch(() => []);
          return { seed, items };
        })
      ),
      includeSimklTrending
        ? simkl.getTrending(mediaTypeFilter === 'all' ? 'all' : mediaTypeFilter).catch(() => [])
        : Promise.resolve([] as SimklCandidateItem[])
    ]);

    // Flatten Simkl candidates while preserving seed provenance and deduping before TMDB enrichment
    interface RawSimklTagged {
      item: SimklCandidateItem;
      seedTitle?: string;
      isTrending: boolean;
      baseScore: number;
    }

    const simklWorkMap = new Map<string, RawSimklTagged>();
    const addSimklWork = (
      item: SimklCandidateItem,
      opts: { seedTitle?: string; isTrending: boolean; baseScore: number }
    ) => {
      const key = item.tmdbId
        ? `tmdb:${item.tmdbId}`
        : item.imdbId
        ? `imdb:${item.imdbId}`
        : '';
      if (!key) return;
      if (item.tmdbId && excludedTmdbIds.has(item.tmdbId)) return;
      if (excludedTitles.has(item.title.toLowerCase().trim())) return;

      const prev = simklWorkMap.get(key);
      if (prev) {
        prev.baseScore = Math.max(prev.baseScore, opts.baseScore) + 4;
        if (opts.seedTitle && !prev.seedTitle) prev.seedTitle = opts.seedTitle;
        return;
      }
      simklWorkMap.set(key, {
        item,
        seedTitle: opts.seedTitle,
        isTrending: opts.isTrending,
        baseScore: opts.baseScore
      });
    };

    for (const bucket of simklSeedBuckets) {
      bucket.items.slice(0, mode === 'more_like_this' ? 25 : 14).forEach((item, idx) => {
        addSimklWork(item, {
          seedTitle: bucket.seed.title,
          isTrending: false,
          baseScore: (mode === 'more_like_this' ? 96 : bucket.seed.isFavorite ? 84 : 80) - Math.min(idx * 0.3, 5)
        });
      });
    }

    simklTrendingRaw.slice(0, 16).forEach((item, idx) => {
      addSimklWork(item, {
        isTrending: true,
        baseScore: 76 - Math.min(idx * 0.3, 4)
      });
    });

    // Resolve all Simkl candidates (including IMDb-only items) via TMDB; drop anything unresolved
    const simklWorkList = Array.from(simklWorkMap.values()).slice(0, 32);
    const resolvedSimklEntries = await mapWithConcurrency(simklWorkList, 8, async entry => {
      const stub = await this.resolveSimklCandidate(entry.item);
      return { entry, stub };
    });

    for (const { entry, stub } of resolvedSimklEntries) {
      if (!stub) continue;
      ingest(stub, {
        baseScore: entry.baseScore,
        fromSimkl: true,
        seedTitle: entry.seedTitle,
        tag: entry.isTrending ? 'trending' : 'seed'
      });
    }

    const simklCount = Array.from(candidateByTmdbId.values()).filter(c => c.fromSimkl).length;
    let usedTmdbFallback = false;

    // 2. Fallback Tier 3: TMDB similar / recommendations / trending if candidate pool is thin (< 10)
    if (candidateByTmdbId.size < 10) {
      usedTmdbFallback = true;

      const tmdbSeedTasks = activeSeeds.map(async seed => {
        try {
          const recRes = await tmdb.fetchRawEndpoint<{ results?: any[] }>(
            `/${seed.mediaType}/${seed.tmdbId}/recommendations`,
            { page: 1 }
          );
          let rawList = recRes?.results || [];
          if (rawList.length < 8) {
            const simRes = await tmdb.fetchRawEndpoint<{ results?: any[] }>(
              `/${seed.mediaType}/${seed.tmdbId}/similar`,
              { page: 1 }
            );
            rawList = [...rawList, ...(simRes?.results || [])];
          }
          for (const raw of rawList.slice(0, 14)) {
            const stub = mapRawTmdbToStub(raw, seed.mediaType);
            ingest(stub, {
              baseScore: seed.isFavorite ? 79 : 76,
              fromTmdbFallback: true,
              seedTitle: seed.title,
              tag: 'seed'
            });
          }
        } catch {
          // non-fatal
        }
      });

      await Promise.all(tmdbSeedTasks);

      if (candidateByTmdbId.size < 10) {
        const trending = await tmdb
          .getTrending(mediaTypeFilter === 'all' ? 'all' : mediaTypeFilter, 'week', 1)
          .catch(() => []);
        for (const t of trending) {
          ingest(t, {
            baseScore: 74,
            fromTmdbFallback: true,
            tag: 'trending'
          });
        }
      }
    }

    // 3. Rank by score & rating
    const ranked = Array.from(candidateByTmdbId.values()).sort(
      (a, b) => b.score - a.score || (b.stub.voteAverage || 0) - (a.stub.voteAverage || 0)
    );

    const sourceTier: 'simkl' | 'tmdb' = simklCount > 0 ? 'simkl' : 'tmdb';

    return { candidates: ranked, sourceTier };
  }

  async getPersonalizedRecommendations(
    profileIdOrOptions?: string | RecommendationOptions
  ): Promise<PersonalizedRecommendationsResult> {
    const opts: RecommendationOptions =
      typeof profileIdOrOptions === 'string'
        ? { profileId: profileIdOrOptions }
        : profileIdOrOptions || {};

    const pid = opts.profileId || db.getCurrentProfile()?.id || 'default';
    const mediaTypeFilter = opts.mediaType || 'all';
    const moodFilter = opts.mood || 'all';
    const genreFilter = (opts.genre || '').trim();
    const excludeList = (opts.excludeIds || []).map(x => String(x).trim()).filter(Boolean).sort();

    const tracking = db.getTracking(pid);
    const history = db.getWatchHistory({ profileId: pid });

    const manifestCatalogs = await xperienceCatalogs
      .getManifestCatalogs(Boolean(opts.refresh))
      .catch(() => [] as XperienceCatalogDescriptor[]);
    const bywFingerprint = manifestCatalogs
      .filter(c => isBecauseYouWatchedCatalog(c) && !c.requiresGenre)
      .map(c => `${c.type}:${c.id}`)
      .join(',');

    const stateFingerprint = `${tracking.length}:${history.length}:${tracking
      .slice(0, 6)
      .map(t => `${t.mediaId}:${t.status}:${t.favorite ? 1 : 0}`)
      .join(',')}|${bywFingerprint}`;
    const cacheKey = `rec:${opts.catalogsOnly ? 'byw-only' : 'full'}:${pid}:${mediaTypeFilter}:${moodFilter}:${genreFilter}:${excludeList.join(',')}:${stateFingerprint}`;

    if (!opts.refresh) {
      const cached = this.personalizedCache.get(cacheKey);
      if (cached && Date.now() < cached.expiresAt) {
        return cached.data;
      }
    }

    // Exclude ALL watched AND ALL tracked titles (plus explicit excludeIds)
    const dismissedMediaIds = new Set<string>(excludeList);
    const dismissedTmdbIds = new Set<number>();
    const excludedMediaIds = new Set<string>(excludeList);
    const excludedTmdbIds = new Set<number>();
    const excludedTitles = new Set<string>();

    for (const id of excludeList) {
      const parsed = parseTmdbId(id);
      if (parsed) {
        excludedTmdbIds.add(parsed);
        dismissedTmdbIds.add(parsed);
      }
    }

    if (opts.catalogsOnly) {
      const becauseYouWatchedSections = await this.fetchBecauseYouWatchedSections({
        catalogs: manifestCatalogs,
        mediaTypeFilter,
        genreFilter,
        excludedMediaIds: dismissedMediaIds,
        excludedTmdbIds: dismissedTmdbIds,
        forceRefresh: Boolean(opts.refresh)
      });
      const bywItems: RecommendationItem[] = [];
      const seenIds = new Set<string>();
      for (const sec of becauseYouWatchedSections) {
        for (const item of sec.items) {
          if (!seenIds.has(item.id)) {
            seenIds.add(item.id);
            bywItems.push(item);
          }
        }
      }
      const catalogOnlyResult: PersonalizedRecommendationsResult = {
        recommendations: bywItems,
        sections: becauseYouWatchedSections,
        tasteProfile: {
          topGenres: [],
          topSeeds: [],
          totalAnalyzed: 0
        }
      };
      if (!opts.refresh && becauseYouWatchedSections.length > 0) {
        this.personalizedCache.set(cacheKey, {
          data: catalogOnlyResult,
          expiresAt: Date.now() + 5 * 60 * 1000
        });
      }
      return catalogOnlyResult;
    }

    for (const t of tracking) {
      excludedMediaIds.add(t.mediaId);
      const parsed = parseTmdbId(t.mediaId);
      if (parsed) excludedTmdbIds.add(parsed);
      if (t.title) excludedTitles.add(t.title.toLowerCase().trim());
    }

    for (const h of history) {
      excludedMediaIds.add(h.mediaId);
      const parsed = parseTmdbId(h.mediaId);
      if (parsed) excludedTmdbIds.add(parsed);
      if (h.title) excludedTitles.add(h.title.toLowerCase().trim());
    }

    // 1. Build Genre Affinity & Weighted Top Seed Titles
    const genreScores: Record<string, number> = {};
    const seedMap = new Map<string, SeedDescriptor>();

    for (const item of tracking) {
      let weight = 1;
      if (item.favorite) weight += 5;
      if (item.userRating && item.userRating >= 9) weight += 6;
      else if (item.userRating && item.userRating >= 7.5) weight += 4;
      else if (item.userRating && item.userRating >= 6) weight += 1.5;
      else if (item.userRating && item.userRating <= 4) weight -= 4;

      if (item.status === 'watching') weight += 3;
      else if (item.status === 'watched') weight += 2;
      else if (item.status === 'plan_to_watch') weight += 1.5;

      const parsedTmdbId = parseTmdbId(item.mediaId);
      if (weight > 1 && parsedTmdbId) {
        const existing = seedMap.get(item.mediaId);
        if (!existing || weight > existing.weight) {
          seedMap.set(item.mediaId, {
            mediaId: item.mediaId,
            tmdbId: parsedTmdbId,
            title: item.title,
            mediaType: item.mediaType,
            weight,
            isFavorite: Boolean(item.favorite)
          });
        }
      }

      if (weight > 1) {
        for (const rawGenre of item.genres || []) {
          const normalized = normalizeGenreString(rawGenre);
          const targets = normalized.length > 0 ? normalized : [rawGenre];
          for (const g of targets) {
            genreScores[g] = (genreScores[g] || 0) + weight;
          }
        }
      }
    }

    for (const h of history.slice(0, 12)) {
      const parsedTmdbId = parseTmdbId(h.mediaId);
      if (parsedTmdbId && !seedMap.has(h.mediaId)) {
        seedMap.set(h.mediaId, {
          mediaId: h.mediaId,
          tmdbId: parsedTmdbId,
          title: h.title,
          mediaType: h.mediaType === 'movie' ? 'movie' : 'tv',
          weight: 2.5,
          isFavorite: false
        });
      }
    }

    const sortedGenres = Object.entries(genreScores)
      .map(([genre, score]) => ({ genre, score: Math.round(score) }))
      .sort((a, b) => b.score - a.score);

    const hasPersonalHistory = seedMap.size > 0 || sortedGenres.length > 0;

    if (sortedGenres.length === 0) {
      sortedGenres.push(
        { genre: 'Sci-Fi', score: 10 },
        { genre: 'Thriller', score: 9 },
        { genre: 'Drama', score: 8 },
        { genre: 'Crime', score: 7 },
        { genre: 'Action', score: 6 },
        { genre: 'Animation', score: 5 }
      );
    }

    const topGenres = sortedGenres.slice(0, 6);
    let topSeeds = Array.from(seedMap.values())
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 5);

    // Cold-start seeds if user has no tracked history yet so Simkl still fires immediately
    if (topSeeds.length === 0) {
      const defaults: SeedDescriptor[] = [
        { mediaId: 'tmdb-movie-27205', tmdbId: 27205, title: 'Inception', mediaType: 'movie', weight: 5, isFavorite: false },
        { mediaId: 'tmdb-tv-1399', tmdbId: 1399, title: 'Game of Thrones', mediaType: 'tv', weight: 5, isFavorite: false }
      ];
      topSeeds = defaults.filter(s => mediaTypeFilter === 'all' || s.mediaType === mediaTypeFilter);
    }

    const [{ candidates: allCandidates, sourceTier }, becauseYouWatchedSections] = await Promise.all([
      this.runPipeline({
        seeds: topSeeds,
        topGenres,
        excludedMediaIds,
        excludedTmdbIds,
        excludedTitles,
        mediaTypeFilter,
        genreFilter: genreFilter || undefined,
        includeSimklTrending: true,
        mode: 'personalized'
      }),
      this.fetchBecauseYouWatchedSections({
        catalogs: manifestCatalogs,
        mediaTypeFilter,
        genreFilter,
        excludedMediaIds: dismissedMediaIds,
        excludedTmdbIds: dismissedTmdbIds,
        forceRefresh: Boolean(opts.refresh)
      })
    ]);

    const currentYear = new Date().getUTCFullYear();
    const activeGenreName = genreFilter || topGenres[0]?.genre || 'Sci-Fi';

    const bywItems: RecommendationItem[] = [];
    const seenBywIds = new Set<string>();
    for (const sec of becauseYouWatchedSections) {
      for (const item of sec.items) {
        if (!seenBywIds.has(item.id)) {
          seenBywIds.add(item.id);
          bywItems.push(item);
        }
      }
    }

    let filteredCandidates = allCandidates;
    if (moodFilter === 'because_you_watched') {
      const seedOnly = allCandidates.filter(c => c.seedMatches.length > 0);
      if (seedOnly.length > 0) filteredCandidates = seedOnly;
    } else if (moodFilter === 'hidden_gems') {
      const gems = allCandidates.filter(c => c.tags.has('hidden_gem'));
      if (gems.length > 0) filteredCandidates = gems;
    } else if (moodFilter === 'acclaimed') {
      const acclaimed = allCandidates.filter(c => c.stub.voteAverage >= 7.5);
      if (acclaimed.length > 0) filteredCandidates = acclaimed;
    } else if (moodFilter === 'recent') {
      const recents = allCandidates.filter(
        c => c.tags.has('recent') || (c.stub.year && c.stub.year >= currentYear - 2)
      );
      if (recents.length > 0) filteredCandidates = recents;
    }

    if (opts.refresh && filteredCandidates.length > 6) {
      const salt = Math.floor(Date.now() / 1000);
      const topPool = deterministicShuffle(filteredCandidates.slice(0, 14), salt);
      filteredCandidates = [...topPool, ...filteredCandidates.slice(14)];
    }

    let finalResults = filteredCandidates.map(c =>
      this.toRecommendationItem(c, activeGenreName, currentYear)
    );

    if (moodFilter === 'because_you_watched' && bywItems.length > 0) {
      const merged: RecommendationItem[] = [...bywItems];
      const mergedIds = new Set(merged.map(i => i.id));
      for (const item of finalResults) {
        if (!mergedIds.has(item.id)) {
          mergedIds.add(item.id);
          merged.push(item);
        }
      }
      finalResults = merged;
    }

    // Final safety guard: never return an empty list
    if (finalResults.length === 0 && bywItems.length > 0) {
      finalResults = bywItems;
    }
    if (finalResults.length === 0) {
      const emergencyTrending = await tmdb
        .getTrending(mediaTypeFilter === 'all' ? 'all' : mediaTypeFilter, 'week', 1)
        .catch(() => []);
      finalResults = emergencyTrending
        .filter(t => !excludedMediaIds.has(t.id) && (!t.tmdbId || !excludedTmdbIds.has(t.tmdbId)))
        .slice(0, 18)
        .map(t => ({
          ...t,
          matchScore: 84,
          reason: enforceMaxWords(`Trending ${t.genres?.[0] || 'cinema'} pick right now`, 12),
          source: 'taste_affinity' as const,
          fromSimkl: false,
          matchGenre: t.genres?.[0] || 'Drama'
        }));
    }

    // Build curated shelves (transferred "Because you watched" Bingecat catalogs first)
    const sections: RecommendationSection[] = [...becauseYouWatchedSections];
    const primarySeed = topSeeds[0];

    const simklShelfItems = allCandidates
      .filter(c => c.fromSimkl)
      .slice(0, 14)
      .map(c => this.toRecommendationItem(c, activeGenreName, currentYear));
    if (simklShelfItems.length >= 3) {
      sections.push({
        id: 'simkl-picks',
        title: 'Simkl Community Picks',
        subtitle: 'Related titles recommended by Simkl viewers and matched to your taste',
        items: simklShelfItems
      });
    }

    if (primarySeed && hasPersonalHistory) {
      const seedShelfItems = allCandidates
        .filter(c => c.seedMatches.includes(primarySeed.title))
        .slice(0, 12)
        .map(c => this.toRecommendationItem(c, activeGenreName, currentYear));
      if (seedShelfItems.length >= 3) {
        sections.push({
          id: `seed-${primarySeed.tmdbId}`,
          title: `Because You Liked ${primarySeed.title}`,
          subtitle: `Titles sharing DNA, tone, and audience overlap with ${primarySeed.title}`,
          items: seedShelfItems
        });
      }
    }

    const acclaimedItems = allCandidates
      .filter(c => c.stub.voteAverage >= 7.5)
      .sort((a, b) => (b.stub.voteAverage || 0) - (a.stub.voteAverage || 0))
      .slice(0, 12)
      .map(c => this.toRecommendationItem(c, activeGenreName, currentYear));
    if (acclaimedItems.length >= 3) {
      sections.push({
        id: 'acclaimed-picks',
        title: `Top-Rated ${activeGenreName} Picks`,
        subtitle: `Highest-rated films and series matched to your profile`,
        items: acclaimedItems
      });
    }

    const aiCuratorNote =
      sourceTier === 'simkl'
        ? `Powered by Simkl community recommendations across ${tracking.length + history.length} tracked titles`
        : hasPersonalHistory
        ? `Tailored from ${tracking.length + history.length} titles across your watch history`
        : 'Curated from Simkl & acclaimed cinema — track titles to personalize further';

    const result: PersonalizedRecommendationsResult = {
      recommendations: finalResults.slice(0, 24),
      sections,
      tasteProfile: {
        topGenres,
        topSeeds: topSeeds.map(s => s.title),
        totalAnalyzed: tracking.length + history.length,
        aiCuratorNote
      }
    };

    if (!opts.refresh) {
      this.personalizedCache.set(cacheKey, {
        data: result,
        expiresAt: Date.now() + REC_CACHE_TTL_MS
      });
    }

    return result;
  }

  private async fetchBecauseYouWatchedSections(params: {
    catalogs: XperienceCatalogDescriptor[];
    mediaTypeFilter: 'all' | 'movie' | 'tv';
    genreFilter: string;
    excludedMediaIds: Set<string>;
    excludedTmdbIds: Set<number>;
    forceRefresh?: boolean;
  }): Promise<RecommendationSection[]> {
    const {
      catalogs,
      mediaTypeFilter,
      genreFilter,
      excludedMediaIds,
      excludedTmdbIds,
      forceRefresh
    } = params;

    const eligible = catalogs
      .filter(c => isAiRecommendationCatalog(c) && !c.requiresGenre)
      .filter(c => {
        if (mediaTypeFilter === 'movie') return c.type === 'movie';
        if (mediaTypeFilter === 'tv') return c.type === 'series';
        return true;
      })
      .sort(
        (a, b) =>
          getBingecatForYouSortOrder(a) - getBingecatForYouSortOrder(b) ||
          a.manifestOrder - b.manifestOrder
      );

    if (eligible.length === 0) return [];

    const gf = genreFilter.trim().toLowerCase();
    const fetched = await mapWithConcurrency(eligible, 4, async cat => {
      try {
        const res = await xperienceCatalogs.getCatalogItems(cat.type, cat.id, {
          skip: 0,
          forceRefresh: Boolean(forceRefresh)
        });
        const formattedTitle = formatForYouCatalogTitle(cat, eligible);
        const items: RecommendationItem[] = (res.items || [])
          .filter(stub => {
            if (!stub || !stub.title) return false;
            if (!stub.posterUrl && !stub.backdropUrl) return false;
            if (excludedMediaIds.has(stub.id)) return false;
            if (stub.tmdbId && excludedTmdbIds.has(stub.tmdbId)) return false;
            if (gf) {
              const matchesGenre = (stub.genres || []).some(
                g => g.toLowerCase().includes(gf) || gf.includes(g.toLowerCase())
              );
              if (!matchesGenre) return false;
            }
            return true;
          })
          .slice(0, 18)
          .map((stub, idx) => ({
            ...stub,
            matchScore: Math.max(82, Math.min(98, Math.round(96 - idx * 0.5))),
            reason: enforceMaxWords(formattedTitle, 12),
            source: 'similar_seed' as const,
            fromSimkl: false,
            seedTitle: formattedTitle.replace(/^because\s+you\s+watched\s+/i, '').trim(),
            matchGenre: stub.genres?.[0]
          }));

        if (items.length === 0) return null;

        const cleanSubtitle =
          cat.description && cat.description !== 'Bingecat AI Assistant'
            ? cat.description
            : cat.type === 'series'
            ? 'Bingecat AI · Series For You'
            : 'Bingecat AI · Movies For You';

        const sec: RecommendationSection = {
          id: `bingecat-${cat.type}-${cat.id}`,
          title: formattedTitle,
          subtitle: cleanSubtitle,
          items,
          catalogRef: {
            type: cat.type,
            catalogId: cat.id
          }
        };
        return sec;
      } catch {
        return null;
      }
    });

    return fetched.filter((s): s is RecommendationSection => Boolean(s));
  }

  /**
   * Single-seed "More like this" pipeline sharing the exact Simkl + Groq + TMDB fallback engine.
   * Cached for 6 hours per seed.
   */
  async getMoreLikeThis(
    mediaId: string,
    mediaTypeHint?: 'movie' | 'tv',
    profileId?: string
  ): Promise<MoreLikeThisResult> {
    const cleanId = String(mediaId || '').trim();
    const inferredType = mediaTypeHint || parseMediaTypeFromId(cleanId) || 'movie';
    let seedTmdbId = parseTmdbId(cleanId);
    let effectiveType: 'movie' | 'tv' = inferredType;

    if (!seedTmdbId && /^tt\d+$/i.test(cleanId)) {
      const found = await tmdb.findByImdbId(cleanId).catch(() => null);
      if (found?.tmdbId) {
        seedTmdbId = found.tmdbId;
        if (found.mediaType) effectiveType = found.mediaType;
      }
    }

    const pid = profileId || db.getCurrentProfile()?.id || 'default';
    const cacheKey = `mlt:${pid}:${effectiveType}:${seedTmdbId || cleanId}`;
    const cached = this.moreLikeThisCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.data;
    }

    const seedStub = seedTmdbId
      ? await tmdb.getStubByTmdbId(effectiveType, seedTmdbId).catch(() => null)
      : null;

    const seedTitle = seedStub?.title || `Title #${seedTmdbId || cleanId}`;
    const seedGenres = (seedStub?.genres || []).map((g, i) => ({ genre: g, score: 10 - i }));

    // For More Like This, only exclude the seed title itself so Simkl recommendations are preserved
    const excludedMediaIds = new Set<string>([cleanId]);
    const excludedTmdbIds = new Set<number>();
    const excludedTitles = new Set<string>();

    if (seedTmdbId) {
      excludedTmdbIds.add(seedTmdbId);
      excludedMediaIds.add(`tmdb-${effectiveType}-${seedTmdbId}`);
    }
    if (seedStub?.title) {
      excludedTitles.add(seedStub.title.toLowerCase().trim());
    }

    const seeds: SeedDescriptor[] = seedTmdbId
      ? [
          {
            mediaId: `tmdb-${effectiveType}-${seedTmdbId}`,
            tmdbId: seedTmdbId,
            title: seedTitle,
            mediaType: effectiveType,
            weight: 10,
            isFavorite: true
          }
        ]
      : [];

    const { candidates, sourceTier } = await this.runPipeline({
      seeds,
      topGenres: seedGenres.length > 0 ? seedGenres : [{ genre: 'Drama', score: 8 }],
      excludedMediaIds,
      excludedTmdbIds,
      excludedTitles,
      mediaTypeFilter: 'all',
      includeSimklTrending: false,
      mode: 'more_like_this'
    });

    const currentYear = new Date().getUTCFullYear();
    const fallbackGenre = seedGenres[0]?.genre || 'Cinema';
    let items = candidates
      .slice(0, 20)
      .map(c => this.toRecommendationItem(c, fallbackGenre, currentYear));

    // Never return an empty list (if user already tracked all candidates, relax to excluding only the seed)
    if (items.length === 0) {
      const trending = await tmdb.getTrending(effectiveType, 'week', 1).catch(() => []);
      items = trending
        .filter(t => !seedTmdbId || t.tmdbId !== seedTmdbId)
        .slice(0, 16)
        .map(t => ({
          ...t,
          matchScore: 82,
          reason: enforceMaxWords(`Similar vibe to ${seedTitle}`, 12),
          source: 'taste_affinity' as const,
          fromSimkl: false,
          seedTitle,
          matchGenre: t.genres?.[0] || fallbackGenre
        }));
    }

    const result: MoreLikeThisResult = {
      items,
      seedTitle,
      sourceTier
    };

    this.moreLikeThisCache.set(cacheKey, {
      data: result,
      expiresAt: Date.now() + REC_CACHE_TTL_MS
    });

    return result;
  }
}

export const recommendations = new RecommendationEngine();
