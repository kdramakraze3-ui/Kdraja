import {
  CANONICAL_FRANCHISES_DATA,
  FranchiseCollectionData,
  FranchisePart,
  getMovieFranchisesList,
  getSeriesFranchisesList
} from './franchises-data.js';
import { tmdb } from './tmdb.js';
import { trakt } from './trakt.js';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const resolvedCache = new Map<string, { data: FranchiseCollectionData; expiry: number }>();
const franchiseInFlight = new Map<string, Promise<FranchiseCollectionData | null>>();
const cardSummariesCache = new Map<'movie' | 'tv', { data: FranchiseCollectionData[]; expiry: number }>();
const cardSummariesInFlight = new Map<'movie' | 'tv', Promise<FranchiseCollectionData[]>>();

function assignBondEra(year: number): string {
  if (year <= 1971) return 'Sean Connery & Lazenby Era';
  if (year <= 1985) return 'Roger Moore Era';
  if (year <= 1989) return 'Timothy Dalton Era';
  if (year <= 2002) return 'Pierce Brosnan Era';
  return 'Daniel Craig Era';
}

class FranchiseResolver {
  async getFranchiseById(franchiseId: string, forceRefresh = false): Promise<FranchiseCollectionData | null> {
    const base = CANONICAL_FRANCHISES_DATA[franchiseId];
    if (!base) return null;

    if (!forceRefresh) {
      const cached = resolvedCache.get(franchiseId);
      if (cached && Date.now() < cached.expiry) {
        return cached.data;
      }
      const existingFlight = franchiseInFlight.get(franchiseId);
      if (existingFlight) {
        return existingFlight;
      }
    }

    const resolveTask = async (): Promise<FranchiseCollectionData | null> => {
      const partsMap = new Map<string, FranchisePart>();
      for (const part of base.parts) {
        partsMap.set(`${part.mediaType}:${part.tmdbId}`, { ...part });
      }

      const sourcesUsed: string[] = [];

      // 1. Merge official TMDB movie collections
      if (base.tmdbCollectionIds && base.tmdbCollectionIds.length > 0) {
        const tmdbCols = await Promise.all(
          base.tmdbCollectionIds.map(async colId => {
            try {
              const colData = await tmdb.getMovieCollection(colId);
              return { colId, colData };
            } catch (err) {
              console.warn(`[FranchiseResolver] TMDB collection ${colId} failed:`, err);
              return { colId, colData: null };
            }
          })
        );
        for (const { colId, colData } of tmdbCols) {
          if (colData && Array.isArray(colData.parts) && colData.parts.length > 0) {
            sourcesUsed.push(`TMDB Collection #${colId}`);
            colData.parts.forEach((p: any, idx: number) => {
              const key = `movie:${p.id}`;
              const existing = partsMap.get(key);
              const year = p.year || (p.releaseDate ? parseInt(String(p.releaseDate).slice(0, 4), 10) : 0) || existing?.year || 0;
              const phase =
                existing?.sagaPhase ||
                (franchiseId === 'james-bond' && year ? assignBondEra(year) : base.name);

              partsMap.set(key, {
                id: `tmdb-movie-${p.id}`,
                tmdbId: p.id,
                imdbId: existing?.imdbId,
                title: p.title || existing?.title || 'Untitled',
                mediaType: 'movie',
                year,
                posterUrl: p.posterUrl || existing?.posterUrl || '',
                backdropUrl: p.backdropUrl || existing?.backdropUrl || base.backdropUrl,
                voteAverage: p.voteAverage || existing?.voteAverage || 0,
                sagaPhase: phase,
                orderRelease: existing?.orderRelease || idx + 1,
                orderChronological: existing?.orderChronological || idx + 1,
                overview: p.overview || existing?.overview || ''
              });
            });
          }
        }
      }

      // 2. Merge live Trakt public list items (movies + TV shows) if Trakt Client ID is configured
      if (base.traktList && trakt.isConfigured()) {
        try {
          const traktItems = await trakt.getPublicListItems(base.traktList.username, base.traktList.slug);
          if (traktItems.length > 0) {
            sourcesUsed.push(`Trakt List (${base.traktList.username}/${base.traktList.slug})`);
            for (const item of traktItems) {
              const key = `${item.mediaType}:${item.tmdbId}`;
              if (!partsMap.has(key)) {
                partsMap.set(key, {
                  id: `tmdb-${item.mediaType}-${item.tmdbId}`,
                  tmdbId: item.tmdbId,
                  imdbId: item.imdbId,
                  title: item.title,
                  mediaType: item.mediaType,
                  year: item.year || 0,
                  posterUrl: '',
                  backdropUrl: '',
                  voteAverage: 0,
                  sagaPhase: item.mediaType === 'tv' ? `${base.name} · Television` : `${base.name} · Films`,
                  orderRelease: partsMap.size + 1,
                  orderChronological: partsMap.size + 1,
                  overview: ''
                });
              }
            }
          }
        } catch (err) {
          console.warn(`[FranchiseResolver] Trakt list failed for ${franchiseId}:`, err);
        }
      }

      // 3. Hydrate all parts via live TMDB API in parallel batches
      const allParts = Array.from(partsMap.values());
      const BATCH_SIZE = 15;
      const hydratedParts: FranchisePart[] = [];

      for (let i = 0; i < allParts.length; i += BATCH_SIZE) {
        const batch = allParts.slice(i, i + BATCH_SIZE);
        const batchRes = await Promise.all(
          batch.map(async part => {
            try {
              const stub = await tmdb.getStubByTmdbId(part.mediaType, part.tmdbId);
              if (stub) {
                return {
                  ...part,
                  title: stub.title || part.title,
                  year: stub.year || part.year,
                  posterUrl: stub.posterUrl || part.posterUrl,
                  backdropUrl: stub.backdropUrl || part.backdropUrl || base.backdropUrl,
                  voteAverage: stub.voteAverage || part.voteAverage,
                  overview: stub.overview || part.overview
                };
              }
            } catch {
              // Keep baseline entry on transient error
            }
            return part;
          })
        );
        hydratedParts.push(...batchRes);
      }

      if (hydratedParts.length > 0) {
        sourcesUsed.push('TMDB Live Metadata');
      }

      const heroBackdrop =
        hydratedParts.find(p => p.backdropUrl && p.backdropUrl.includes('image.tmdb.org') && !p.backdropUrl.includes('1w1w'))?.backdropUrl ||
        base.backdropUrl;
      const heroPoster =
        hydratedParts.find(p => p.posterUrl && p.posterUrl.includes('image.tmdb.org'))?.posterUrl ||
        base.posterUrl;

      const resolved: FranchiseCollectionData = {
        ...base,
        backdropUrl: heroBackdrop,
        posterUrl: heroPoster,
        parts: hydratedParts,
        source: Array.from(new Set(sourcesUsed)).join(' + ') || base.source,
        generatedAt: new Date().toISOString()
      };

      resolvedCache.set(franchiseId, { data: resolved, expiry: Date.now() + CACHE_TTL_MS });
      return resolved;
    };

    const p = resolveTask().finally(() => {
      franchiseInFlight.delete(franchiseId);
    });
    franchiseInFlight.set(franchiseId, p);
    return p;
  }

  async getCardSummaries(scope: 'movie' | 'tv'): Promise<FranchiseCollectionData[]> {
    const cachedList = cardSummariesCache.get(scope);
    if (cachedList && Date.now() < cachedList.expiry) {
      return cachedList.data;
    }
    const existingFlight = cardSummariesInFlight.get(scope);
    if (existingFlight) {
      return existingFlight;
    }

    const resolveSummaries = async (): Promise<FranchiseCollectionData[]> => {
      const list = scope === 'movie' ? getMovieFranchisesList() : getSeriesFranchisesList();
      const ordered =
        scope === 'tv'
          ? [...list.filter(f => f.scope === 'tv'), ...list.filter(f => f.scope === 'both')]
          : list;

      const summaries = await Promise.all(
        ordered.map(async f => {
          const cached = resolvedCache.get(f.id);
          if (cached && Date.now() < cached.expiry) {
            return cached.data;
          }
          const leadPart = f.parts.find(p => (scope === 'tv' ? p.mediaType === 'tv' : true)) || f.parts[0];
          if (!leadPart) return f;
          try {
            const stub = await tmdb.getStubByTmdbId(leadPart.mediaType, leadPart.tmdbId);
            if (stub) {
              return {
                ...f,
                backdropUrl: stub.backdropUrl || f.backdropUrl,
                posterUrl: stub.posterUrl || f.posterUrl
              };
            }
          } catch {
            // ignore
          }
          return f;
        })
      );

      cardSummariesCache.set(scope, { data: summaries, expiry: Date.now() + CACHE_TTL_MS });
      return summaries;
    };

    const p = resolveSummaries().finally(() => {
      cardSummariesInFlight.delete(scope);
    });
    cardSummariesInFlight.set(scope, p);
    return p;
  }
}

export const franchiseResolver = new FranchiseResolver();
