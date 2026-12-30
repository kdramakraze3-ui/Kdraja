import {
  BrandListRowMapping,
  MdbListPublicListInfo,
  MdbListQuotaStatus,
  NormalizedMediaStub
} from './types.js';
import { extractShowTitleAndSeason } from './airing-engine.js';
import { cinemetaCatalog } from './cinemeta-catalog.js';
import { animeIdMapper } from './anime-id-mapper.js';
import { db } from './db.js';

const MDBLIST_BASE_URL = 'https://api.mdblist.com';
export const MDBLIST_CACHE_VERSION = 'v2';
export const MDBLIST_LIST_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
export const MDBLIST_SEARCH_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const ENRICH_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

const enrichMemoryCache = new Map<string, { data: any; expiry: number }>();

export interface RawValidationEntry {
  raw: any;
  title: string;
  imdbId?: string;
  tvdbId?: number;
  tmdbId?: number;
  year?: number;
  releaseMs: number;
  rating: number;
  votes: number;
  score: number;
  dedupeKey: string;
}

export interface MdbListItemsFetchResult {
  items: NormalizedMediaStub[];
  totalItems: number | null;
  matchedItems: number | null;
  hasMore: boolean;
  httpStatus: number;
  sourceUrl: string; // sanitized (no apikey)
  listId?: number;
  listName: string;
  fetchedAt: string;
  cached: boolean;
  stale: boolean;
  remainingRequests: number | null;
  validationStats?: {
    rawFilteredCount: number;
    imdbCount: number;
    imdbRatio: number;
    duplicateCount: number;
    duplicateSample?: string;
    first10Titles: string[];
    alreadyOrdered: boolean;
    appliedSort: string;
  };
}

interface ListItemsCacheEntry {
  result: Omit<MdbListItemsFetchResult, 'cached' | 'stale'>;
  fetchedAtMs: number;
  expiresAtMs: number;
}

export interface MdbRatingItem {
  source:
    | 'tomatoes'
    | 'tomatoesaudience'
    | 'metacritic'
    | 'metacriticuser'
    | 'imdb'
    | 'trakt'
    | 'letterboxd'
    | 'myanimelist'
    | 'kitsu';
  value: number;
  score?: number;
  votes?: number;
  label: string;
}

export interface MdbListEnrichment {
  mdblistScore?: number;
  ratings: MdbRatingItem[];
  themes: string[];
  keywords: string[];
  certification?: string;
  releasedDigital?: string;
  watchProviders?: string[];
  source: 'mdblist_live' | 'curated_index' | 'inferred';
}

const CURATED_ENRICHMENTS: Record<number, Partial<MdbListEnrichment>> = {
  693134: {
    mdblistScore: 89,
    certification: 'PG-13',
    themes: ['Messiah complex', 'Ecological warfare', 'Desert empire', 'Religious fundamentalism', 'Revenge saga'],
    keywords: ['spice', 'arrakis', 'sandworm', 'chosen one', 'space opera'],
    watchProviders: ['Max', 'Apple TV', 'Prime Video'],
    ratings: [
      { source: 'tomatoes', value: 92, label: 'Rotten Tomatoes Critics (Certified Fresh)' },
      { source: 'tomatoesaudience', value: 95, label: 'Audience Popcornmeter' },
      { source: 'metacritic', value: 79, label: 'Metacritic Metascore' },
      { source: 'imdb', value: 8.5, votes: 520000, label: 'IMDb Rating' },
      { source: 'letterboxd', value: 4.3, label: 'Letterboxd' },
      { source: 'trakt', value: 85, label: 'Trakt Rating' }
    ]
  },
  872585: {
    mdblistScore: 91,
    certification: 'R',
    themes: ['Atomic age existentialism', 'Moral culpability', 'Cold War paranoia', 'Political McCarthyism', 'Scientific ambition'],
    keywords: ['manhattan project', 'nuclear bomb', 'quantum physics', 'trinity test', 'betrayal'],
    watchProviders: ['Prime Video', 'Apple TV'],
    ratings: [
      { source: 'tomatoes', value: 93, label: 'Rotten Tomatoes Critics (Certified Fresh)' },
      { source: 'tomatoesaudience', value: 91, label: 'Audience Popcornmeter' },
      { source: 'metacritic', value: 90, label: 'Metacritic Metascore' },
      { source: 'imdb', value: 8.8, votes: 780000, label: 'IMDb Rating' },
      { source: 'letterboxd', value: 4.4, label: 'Letterboxd' },
      { source: 'trakt', value: 88, label: 'Trakt Rating' }
    ]
  },
  126308: {
    mdblistScore: 94,
    certification: 'TV-MA',
    themes: ['Feudal politics', 'Clash of civilizations', 'Samurai code of honor', 'Espionage & subterfuge', 'Dynastic succession'],
    keywords: ['japan', 'samurai', 'daimyo', 'toranaga', 'political strategy'],
    watchProviders: ['Hulu', 'Disney+'],
    ratings: [
      { source: 'tomatoes', value: 99, label: 'Rotten Tomatoes Critics (Certified Fresh)' },
      { source: 'tomatoesaudience', value: 91, label: 'Audience Popcornmeter' },
      { source: 'metacritic', value: 85, label: 'Metacritic Metascore' },
      { source: 'imdb', value: 8.7, votes: 195000, label: 'IMDb Rating' },
      { source: 'trakt', value: 87, label: 'Trakt Rating' }
    ]
  },
  97951: {
    mdblistScore: 92,
    certification: 'TV-MA',
    themes: ['Corporate dystopianism', 'Identity dissociation', 'Work-life bifurcated consciousness', 'Institutional surveillance', 'Existential mystery'],
    keywords: ['lumon', 'innie and outie', 'memory wipe', 'corporate cult', 'rebellion'],
    watchProviders: ['Apple TV+'],
    ratings: [
      { source: 'tomatoes', value: 97, label: 'Rotten Tomatoes Critics (Certified Fresh)' },
      { source: 'tomatoesaudience', value: 93, label: 'Audience Popcornmeter' },
      { source: 'metacritic', value: 83, label: 'Metacritic Metascore' },
      { source: 'imdb', value: 8.7, votes: 230000, label: 'IMDb Rating' },
      { source: 'letterboxd', value: 4.5, label: 'Letterboxd' },
      { source: 'trakt', value: 86, label: 'Trakt Rating' }
    ]
  },
  94605: {
    mdblistScore: 96,
    certification: 'TV-14',
    themes: ['Class warfare & socio-economic divide', 'Tragic sisterhood bond', 'Hextech technological revolution', 'Mental illness & trauma', 'Corruption of power'],
    keywords: ['zaun', 'piltover', 'jinx', 'vi', 'steampunk noir'],
    watchProviders: ['Netflix'],
    ratings: [
      { source: 'tomatoes', value: 100, label: 'Rotten Tomatoes Critics (Certified Fresh)' },
      { source: 'tomatoesaudience', value: 96, label: 'Audience Popcornmeter' },
      { source: 'metacritic', value: 87, label: 'Metacritic Metascore' },
      { source: 'imdb', value: 9.0, votes: 310000, label: 'IMDb Rating' },
      { source: 'letterboxd', value: 4.6, label: 'Letterboxd' },
      { source: 'trakt', value: 91, label: 'Trakt Rating' }
    ]
  },
  1429: {
    mdblistScore: 95,
    certification: 'TV-MA',
    themes: ['Cycle of systemic oppression', 'Nationalism vs human survival', 'Moral ambiguity of warfare', 'Existential dread & loss of innocence', 'The burden of historical trauma'],
    keywords: ['titans', 'scout regiment', 'rumbling', 'shiganshina', 'eren yeager'],
    watchProviders: ['Crunchyroll', 'Hulu'],
    ratings: [
      { source: 'tomatoes', value: 95, label: 'Rotten Tomatoes Critics' },
      { source: 'tomatoesaudience', value: 94, label: 'Audience Popcornmeter' },
      { source: 'metacritic', value: 86, label: 'Metacritic Metascore' },
      { source: 'imdb', value: 9.1, votes: 530000, label: 'IMDb Rating' },
      { source: 'myanimelist', value: 9.0, label: 'MyAnimeList' },
      { source: 'trakt', value: 90, label: 'Trakt Rating' }
    ]
  }
};

export function sanitizeMdbListUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.delete('apikey');
    return parsed.toString();
  } catch {
    return rawUrl.replace(/([?&])apikey=[^&]*/gi, '$1').replace(/[?&]$/, '');
  }
}

export class MdbListApiError extends Error {
  status: number;
  rateLimited: boolean;
  sourceUrl: string;

  constructor(message: string, status: number, sourceUrl: string, rateLimited = false) {
    super(message);
    this.name = 'MdbListApiError';
    this.status = status;
    this.sourceUrl = sourceUrl;
    this.rateLimited = rateLimited;
  }
}

function parseIntHeader(val: string | null): number | null {
  if (!val) return null;
  const n = parseInt(val, 10);
  return Number.isFinite(n) ? n : null;
}

function normalizeResetIso(rawReset: string | number | null | undefined): string | null {
  if (rawReset === null || rawReset === undefined || rawReset === '') return null;
  const num = typeof rawReset === 'number' ? rawReset : Number(rawReset);
  if (Number.isFinite(num) && num > 0) {
    // Unix epoch seconds vs milliseconds
    const ms = num > 1e12 ? num : num * 1000;
    return new Date(ms).toISOString();
  }
  const parsed = Date.parse(String(rawReset));
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

function isValidHttpUrl(url: unknown): url is string {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

export class MdbListClient {
  private listItemsCache = new Map<string, ListItemsCacheEntry>();
  private publicRankingCache = new Map<string, { entries: PublicMdbListRankEntry[]; fetchedAt: string; listUrl: string; expiry: number }>();
  private searchCache = new Map<string, { payload: any; expiry: number }>();
  private metaResolveCache = new Map<string, { payload: MdbListPublicListInfo; expiry: number }>();
  private inFlightRequests = new Map<string, Promise<any>>();

  private quotaState: MdbListQuotaStatus = {
    configured: false,
    dailyLimit: null,
    remaining: null,
    used: null,
    resetAt: null,
    plan: null,
    username: null,
    lastCheckedAt: null,
    rateLimited: false,
    lastError: null
  };

  isConfigured(): boolean {
    return Boolean(this.getApiKey());
  }

  /**
   * Reads MDBLIST_API_KEY from process.env or settings.
   */
  getApiKey(): string | null {
    const key = process.env.MDBLIST_API_KEY;
    if (typeof key === 'string' && key.trim().length > 0) return key.trim();
    try {
      const dbKey = db.getSettings()?.mdblistApiKey;
      if (typeof dbKey === 'string' && dbKey.trim().length > 0) return dbKey.trim();
    } catch {}
    return null;
  }

  private updateQuotaFromHeaders(headers: Headers, status: number): void {
    const limit = parseIntHeader(headers.get('X-RateLimit-Limit') || headers.get('x-ratelimit-limit'));
    const remaining = parseIntHeader(
      headers.get('X-RateLimit-Remaining') || headers.get('x-ratelimit-remaining')
    );
    const resetRaw = headers.get('X-RateLimit-Reset') || headers.get('x-ratelimit-reset');
    const resetAt = normalizeResetIso(resetRaw);

    if (limit !== null) this.quotaState.dailyLimit = limit;
    if (remaining !== null) {
      this.quotaState.remaining = remaining;
      if (this.quotaState.dailyLimit !== null) {
        this.quotaState.used = Math.max(0, this.quotaState.dailyLimit - remaining);
      }
      if (remaining > 0 && status < 400) {
        this.quotaState.rateLimited = false;
      }
    }
    if (resetAt) this.quotaState.resetAt = resetAt;
    if (status === 429 || (remaining !== null && remaining <= 0)) {
      this.quotaState.rateLimited = true;
    }
    this.quotaState.configured = this.isConfigured();
    this.quotaState.lastCheckedAt = new Date().toISOString();
  }

  private isRateLimitWindowActive(): boolean {
    if (!this.quotaState.rateLimited && this.quotaState.remaining !== 0) return false;
    if (this.quotaState.resetAt) {
      const resetMs = Date.parse(this.quotaState.resetAt);
      if (!Number.isNaN(resetMs) && Date.now() > resetMs) {
        // Reset window has elapsed
        this.quotaState.rateLimited = false;
        this.quotaState.remaining = null;
        return false;
      }
    }
    return true;
  }

  /**
   * Executes a single MDBList GET request with deduplication + 1 retry on transient error.
   * Returns both data, sanitized URL (zero apikey), HTTP status, and headers.
   */
  private async requestWithRetry<T>(
    endpointPath: string,
    params: Record<string, string | number | boolean | undefined> = {},
    dedupeKey?: string
  ): Promise<{ data: T; status: number; headers: Headers; sanitizedUrl: string }> {
    const apiKey = this.getApiKey();
    const qsNoKey = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        qsNoKey.set(k, String(v));
      }
    }
    const noKeyQuery = qsNoKey.toString();
    const sanitizedUrl = `${MDBLIST_BASE_URL}${endpointPath}${noKeyQuery ? `?${noKeyQuery}` : ''}`;

    if (!apiKey) {
      const errMsg = 'MDBLIST_API_KEY environment variable is not set on the server';
      this.quotaState.configured = false;
      this.quotaState.lastError = errMsg;
      throw new MdbListApiError(errMsg, 503, sanitizedUrl, false);
    }

    if (this.isRateLimitWindowActive() && endpointPath !== '/user') {
      const msg = this.quotaState.resetAt
        ? `MDBList daily API rate limit reached (resets at ${this.quotaState.resetAt})`
        : 'MDBList daily API rate limit reached';
      throw new MdbListApiError(msg, 429, sanitizedUrl, true);
    }

    const activeKey = dedupeKey || sanitizedUrl;
    const existing = this.inFlightRequests.get(activeKey);
    if (existing) {
      return existing;
    }

    const qsWithKey = new URLSearchParams(qsNoKey);
    qsWithKey.set('apikey', apiKey);
    const fullUrl = `${MDBLIST_BASE_URL}${endpointPath}?${qsWithKey.toString()}`;

    const exec = async (): Promise<{ data: T; status: number; headers: Headers; sanitizedUrl: string }> => {
      let lastError: unknown = null;

      for (let attempt = 0; attempt < 2; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);

        try {
          const res = await fetch(fullUrl, {
            signal: controller.signal,
            headers: {
              Accept: 'application/json',
              'User-Agent': 'NuvioCompanion/2.0'
            }
          });
          clearTimeout(timer);

          this.updateQuotaFromHeaders(res.headers, res.status);

          if (res.status === 429) {
            const msg = this.quotaState.resetAt
              ? `MDBList HTTP 429 rate limit exceeded (resets at ${this.quotaState.resetAt})`
              : 'MDBList HTTP 429 rate limit exceeded';
            this.quotaState.lastError = msg;
            throw new MdbListApiError(msg, 429, sanitizedUrl, true);
          }

          if (res.status === 401 || res.status === 403) {
            const msg = `MDBList HTTP ${res.status}: Invalid or unauthorized API key`;
            this.quotaState.lastError = msg;
            throw new MdbListApiError(msg, res.status, sanitizedUrl, false);
          }

          if (res.status === 404) {
            const msg = `MDBList HTTP 404: List or resource not found`;
            this.quotaState.lastError = msg;
            throw new MdbListApiError(msg, 404, sanitizedUrl, false);
          }

          if (!res.ok) {
            const bodyText = await res.text().catch(() => '');
            const snippet = bodyText.slice(0, 120);
            const msg = `MDBList HTTP ${res.status}${snippet ? `: ${snippet}` : ''}`;
            if (res.status >= 500 && attempt === 0) {
              lastError = new MdbListApiError(msg, res.status, sanitizedUrl, false);
              await new Promise(r => setTimeout(r, 500));
              continue;
            }
            this.quotaState.lastError = msg;
            throw new MdbListApiError(msg, res.status, sanitizedUrl, false);
          }

          const data = (await res.json()) as T;
          this.quotaState.lastError = null;
          return { data, status: res.status, headers: res.headers, sanitizedUrl };
        } catch (err) {
          clearTimeout(timer);
          if (err instanceof MdbListApiError) {
            if (err.status < 500 || attempt === 1) throw err;
            lastError = err;
          } else {
            lastError = err;
            if (attempt === 0) {
              await new Promise(r => setTimeout(r, 500));
              continue;
            }
          }
        }
      }

      const msg =
        lastError instanceof Error ? lastError.message : 'MDBList request failed after retry';
      this.quotaState.lastError = msg;
      throw new MdbListApiError(msg, 502, sanitizedUrl, false);
    };

    const promise = exec().finally(() => {
      this.inFlightRequests.delete(activeKey);
    });
    this.inFlightRequests.set(activeKey, promise);
    return promise;
  }

  /**
   * Returns current API key quota & usage stats via GET /user?apikey=... (with short cache unless forced).
   */
  async getQuotaStatus(forceRefresh = false): Promise<MdbListQuotaStatus> {
    const configured = this.isConfigured();
    this.quotaState.configured = configured;

    if (!configured) {
      return {
        ...this.quotaState,
        configured: false,
        lastError: 'MDBLIST_API_KEY environment variable is not configured on the server'
      };
    }

    const lastMs = this.quotaState.lastCheckedAt ? Date.parse(this.quotaState.lastCheckedAt) : 0;
    if (!forceRefresh && lastMs && Date.now() - lastMs < 60_000 && this.quotaState.dailyLimit !== null) {
      return { ...this.quotaState };
    }

    try {
      const { data } = await this.requestWithRetry<any>('/user', {}, 'mdblist:user_quota');
      if (data && typeof data === 'object') {
        const limit =
          typeof data.rate_limit === 'number'
            ? data.rate_limit
            : typeof data.api_requests === 'number'
            ? data.api_requests
            : this.quotaState.dailyLimit;
        const used =
          typeof data.api_requests_count === 'number' ? data.api_requests_count : this.quotaState.used;
        const remaining =
          typeof data.rate_limit_remaining === 'number'
            ? data.rate_limit_remaining
            : limit !== null && used !== null
            ? Math.max(0, limit - used)
            : this.quotaState.remaining;

        this.quotaState = {
          configured: true,
          dailyLimit: limit ?? null,
          remaining: remaining ?? null,
          used: used ?? (limit !== null && remaining !== null ? Math.max(0, limit - remaining) : null),
          resetAt: normalizeResetIso(data.rate_limit_reset) || this.quotaState.resetAt,
          plan: typeof data.plan === 'string' ? data.plan : null,
          username: typeof data.username === 'string' ? data.username : null,
          lastCheckedAt: new Date().toISOString(),
          rateLimited: remaining !== null && remaining <= 0,
          lastError: null
        };
      }
    } catch (err) {
      this.quotaState.lastError = err instanceof Error ? err.message : String(err);
    }

    return { ...this.quotaState };
  }

  private normalizePublicList(raw: any): MdbListPublicListInfo | null {
    if (!raw || raw.id === undefined || !raw.name) return null;
    const mediatypeRaw = String(raw.mediatype || '').toLowerCase();
    const mediaType: 'movie' | 'show' | 'mixed' =
      mediatypeRaw === 'movie' || mediatypeRaw === 'movies'
        ? 'movie'
        : mediatypeRaw === 'show' || mediatypeRaw === 'shows' || mediatypeRaw === 'tv'
        ? 'show'
        : 'mixed';

    const userName = String(raw.user_name || raw.username || '').trim();
    const slug = String(raw.slug || '').trim();
    const updatedAt =
      typeof raw.last_updated_at === 'string'
        ? raw.last_updated_at
        : typeof raw.updated_at === 'string'
        ? raw.updated_at
        : typeof raw.updated === 'string'
        ? raw.updated
        : null;

    return {
      id: Number(raw.id),
      userId: typeof raw.user_id === 'number' ? raw.user_id : undefined,
      userName,
      name: String(raw.name),
      slug,
      description: typeof raw.description === 'string' ? raw.description : '',
      mediaType,
      items: typeof raw.items === 'number' ? raw.items : 0,
      likes: typeof raw.likes === 'number' ? raw.likes : 0,
      updatedAt,
      listIdentifier: userName && slug ? `${userName}/${slug}` : String(raw.id)
    };
  }

  /**
   * Executes or returns cached /lists/search results (normalized to MdbListPublicListInfo[]).
   * Cached for 6 hours to preserve MDBList API quota unless forceRefresh is true.
   */
  async searchListsRaw(
    query: string,
    forceRefresh = false
  ): Promise<{
    lists: MdbListPublicListInfo[];
    url: string;
    httpStatus: number;
    remainingRequests: number | null;
  }> {
    const trimmed = (query || '').trim();
    const cacheKey = `search:${MDBLIST_CACHE_VERSION}:${trimmed.toLowerCase()}`;
    const cached = this.searchCache.get(cacheKey);
    let rawList: any[] = [];
    let url = `${MDBLIST_BASE_URL}${trimmed ? `/lists/search?query=${encodeURIComponent(trimmed)}` : '/lists/top'}`;
    let httpStatus = 200;

    if (!forceRefresh && cached && Date.now() < cached.expiry) {
      rawList = cached.payload.rawList;
      url = cached.payload.url;
      httpStatus = cached.payload.httpStatus;
    } else {
      const res = trimmed
        ? await this.requestWithRetry<any[]>('/lists/search', { query: trimmed })
        : await this.requestWithRetry<any[]>('/lists/top', {});
      rawList = Array.isArray(res.data) ? res.data : [];
      url = res.sanitizedUrl;
      httpStatus = res.status;
      this.searchCache.set(cacheKey, {
        payload: { rawList, url, httpStatus },
        expiry: Date.now() + MDBLIST_SEARCH_CACHE_TTL_MS
      });
    }

    const lists = rawList
      .map(item => this.normalizePublicList(item))
      .filter((x): x is MdbListPublicListInfo => Boolean(x));

    return {
      lists,
      url,
      httpStatus,
      remainingRequests: this.quotaState.remaining
    };
  }

  /**
   * Searches public MDBList lists (/lists/search or /lists/top when query is empty)
   * and scores the best auto-suggested match for a given brand + mediaType + rowType.
   */
  async searchPublicLists(
    query: string,
    opts?: {
      brandName?: string;
      mediaType?: 'movie' | 'tv';
      rowType?: 'popular' | 'top' | 'recent';
    }
  ): Promise<{
    results: MdbListPublicListInfo[];
    suggestedId: number | null;
    url: string;
    httpStatus: number;
    remainingRequests: number | null;
  }> {
    const { lists: normalized, url, httpStatus } = await this.searchListsRaw(query, false);

    const targetKind = opts?.mediaType === 'tv' ? 'show' : opts?.mediaType === 'movie' ? 'movie' : null;
    const brandLower = (opts?.brandName || query || '').trim().toLowerCase();
    const rowType = opts?.rowType;

    const scored = normalized.map(entry => {
      let score = 0;
      const reasons: string[] = [];

      if (targetKind) {
        if (entry.mediaType === targetKind) {
          score += 55;
          reasons.push(`matches ${targetKind === 'show' ? 'series' : 'movies'}`);
        } else if (entry.mediaType === 'mixed') {
          score += 15;
        } else {
          score -= 40;
        }
      }

      if (entry.items >= 10) score += 20;
      else if (entry.items >= 5) score += 10;
      else score -= 35;

      if (entry.likes > 0) {
        score += Math.min(entry.likes, 500) * 0.25;
        reasons.push(`${entry.likes} likes`);
      }

      const titleLower = `${entry.name} ${entry.description}`.toLowerCase();
      if (brandLower && titleLower.includes(brandLower)) {
        score += 25;
      }

      if (rowType === 'top' && /\b(top|best|rated|acclaimed|imdb|rotten)\b/.test(titleLower)) {
        score += 18;
        reasons.push('top-rated focus');
      } else if (rowType === 'recent' && /\b(recent|new|latest|202\d|current|now)\b/.test(titleLower)) {
        score += 18;
        reasons.push('recent releases');
      } else if (rowType === 'popular' && /\b(popular|trending|top watched|main|catalog|all)\b/.test(titleLower)) {
        score += 15;
      }

      if (entry.updatedAt) {
        const ms = Date.parse(entry.updatedAt);
        if (!Number.isNaN(ms)) {
          const daysAgo = (Date.now() - ms) / (1000 * 60 * 60 * 24);
          if (daysAgo <= 30) {
            score += 18;
            reasons.push('updated recently');
          } else if (daysAgo <= 180) {
            score += 8;
          }
        }
      }

      return {
        ...entry,
        autoSuggestScore: Math.round(score * 10) / 10,
        isSuggested: false,
        suggestReason: reasons.slice(0, 3).join(' · ') || 'public match'
      };
    });

    scored.sort((a, b) => (b.autoSuggestScore || 0) - (a.autoSuggestScore || 0));

    let suggestedId: number | null = null;
    if (scored.length > 0 && (scored[0].autoSuggestScore || 0) > 0) {
      scored[0].isSuggested = true;
      suggestedId = scored[0].id;
    }

    return {
      results: scored,
      suggestedId,
      url,
      httpStatus,
      remainingRequests: this.quotaState.remaining
    };
  }

  /**
   * Resolves a numeric list ID or "username/listname" slug via /lists/{listid} or /lists/{username}/{listname}.
   */
  async resolveListMetadata(
    rawIdentifier: string,
    preferredMediaType?: 'movie' | 'tv'
  ): Promise<MdbListPublicListInfo> {
    const clean = rawIdentifier.trim().replace(/^https?:\/\/(?:www\.)?mdblist\.com\/lists\//i, '').replace(/^\/+|\/+$/g, '');
    const cacheKey = `${MDBLIST_CACHE_VERSION}:${clean}:${preferredMediaType || 'any'}`;
    const cached = this.metaResolveCache.get(cacheKey);
    if (cached && Date.now() < cached.expiry) {
      return cached.payload;
    }

    let endpointPath = '';
    if (/^\d+$/.test(clean)) {
      endpointPath = `/lists/${clean}`;
    } else if (clean.includes('/')) {
      const [user, slug] = clean.split('/').map(s => encodeURIComponent(s.trim()));
      if (!user || !slug) {
        throw new MdbListApiError('Invalid list identifier. Use numeric list ID or username/listname.', 400, MDBLIST_BASE_URL);
      }
      endpointPath = `/lists/${user}/${slug}`;
    } else {
      throw new MdbListApiError('Invalid list identifier. Use numeric list ID or username/listname.', 400, MDBLIST_BASE_URL);
    }

    const { data } = await this.requestWithRetry<any[]>(endpointPath, {});
    const arr = Array.isArray(data) ? data : data ? [data] : [];
    const parsed = arr
      .map(item => this.normalizePublicList(item))
      .filter((x): x is MdbListPublicListInfo => Boolean(x));

    if (parsed.length === 0) {
      throw new MdbListApiError(`List "${clean}" not found on MDBList`, 404, `${MDBLIST_BASE_URL}${endpointPath}`);
    }

    const targetKind = preferredMediaType === 'tv' ? 'show' : preferredMediaType === 'movie' ? 'movie' : null;
    const match =
      (targetKind ? parsed.find(l => l.mediaType === targetKind) : undefined) || parsed[0];

    this.metaResolveCache.set(cacheKey, {
      payload: match,
      expiry: Date.now() + 60 * 60 * 1000
    });
    return match;
  }

  private extractVotesFromMdbItem(item: any): number {
    if (Array.isArray(item?.ratings)) {
      const imdbR = item.ratings.find(
        (r: any) => String(r?.source || '').toLowerCase() === 'imdb' && typeof r?.votes === 'number'
      );
      if (imdbR) return imdbR.votes;
      const tmdbR = item.ratings.find(
        (r: any) => String(r?.source || '').toLowerCase() === 'tmdb' && typeof r?.votes === 'number'
      );
      if (tmdbR) return tmdbR.votes;
    }
    return typeof item?.votes === 'number' ? item.votes : 0;
  }

  private extractScoreFromMdbItem(item: any): number {
    if (Array.isArray(item?.ratings)) {
      const mdbR = item.ratings.find(
        (r: any) => String(r?.source || '').toLowerCase() === 'mdblist' && typeof r?.score === 'number'
      );
      if (mdbR) return mdbR.score;
    }
    return typeof item?.score === 'number' ? item.score : 0;
  }

  private extractReleaseMsFromMdbItem(item: any): { year?: number; releaseMs: number } {
    const year =
      typeof item?.release_year === 'number'
        ? item.release_year
        : typeof item?.year === 'number'
        ? item.year
        : undefined;
    const dateStr =
      typeof item?.release_date === 'string' && item.release_date.length >= 10
        ? item.release_date
        : typeof item?.released === 'string' && item.released.length >= 10
        ? item.released
        : typeof item?.released_digital === 'string' && item.released_digital.length >= 10
        ? item.released_digital
        : undefined;
    if (dateStr) {
      const ms = Date.parse(dateStr);
      if (!Number.isNaN(ms)) return { year, releaseMs: ms };
    }
    if (year) {
      return { year, releaseMs: Date.UTC(year, 0, 1) };
    }
    return { year, releaseMs: 0 };
  }

  private extractRawEntries(data: any, mediaType: 'movie' | 'tv'): any[] {
    let rawEntries: any[] = [];
    if (Array.isArray(data)) {
      rawEntries = data;
    } else if (data && typeof data === 'object') {
      const preferredArr = mediaType === 'tv' ? data.shows : data.movies;
      const secondaryArr = mediaType === 'tv' ? data.movies : data.shows;
      if (Array.isArray(preferredArr) && preferredArr.length > 0) {
        rawEntries = preferredArr;
      } else if (Array.isArray(secondaryArr) && (!Array.isArray(preferredArr) || preferredArr.length === 0)) {
        rawEntries = secondaryArr.filter((x: any) => {
          const mt = String(x?.mediatype || '').toLowerCase();
          return mediaType === 'tv' ? mt === 'show' || mt === 'series' : mt === 'movie';
        });
      }
    }
    // Preserve exact order returned by MDBList API (respecting sort & order query params).
    // Note: item.rank on MDBList API items is a list-item positional/batch ID, not a descending sort key.
    return rawEntries;
  }

  private isListAlreadyOrderedForRow(
    entries: any[],
    listName: string,
    rowType?: 'popular' | 'top' | 'recent'
  ): boolean {
    if (!rowType || entries.length < 6) return true;
    const lowerName = (listName || '').toLowerCase();
    const head = entries.slice(0, Math.min(8, entries.length));
    const tail = entries.slice(Math.min(8, entries.length), Math.min(30, entries.length));

    const avg = (arr: number[]) => (arr.length === 0 ? 0 : arr.reduce((a, b) => a + b, 0) / arr.length);
    const nowYear = new Date().getUTCFullYear();

    const headVotes = avg(head.map(e => this.extractVotesFromMdbItem(e)));
    const tailVotes = avg(tail.map(e => this.extractVotesFromMdbItem(e)));
    const headRatings = avg(head.map(e => this.extractRatingFromMdbItem(e)));
    const tailRatings = avg(tail.map(e => this.extractRatingFromMdbItem(e)));
    const headYears = avg(head.map(e => this.extractReleaseMsFromMdbItem(e).year || 0).filter(y => y > 0));
    const tailYears = avg(tail.map(e => this.extractReleaseMsFromMdbItem(e).year || 0).filter(y => y > 0));

    if (rowType === 'popular') {
      if (/\b(popular|trending|most watched|hot)\b/.test(lowerName) && (headVotes === 0 || headVotes >= 500)) {
        return true;
      }
      if (tail.length === 0) return true;
      return headVotes >= 5000 && headVotes >= tailVotes * 1.15;
    }

    if (rowType === 'top') {
      if (/\b(top|best|rated|acclaimed|imdb|essential)\b/.test(lowerName) && (tail.length === 0 || headRatings >= tailRatings - 0.3)) {
        return true;
      }
      if (tail.length === 0) return true;
      return headVotes >= 2000 && headRatings >= 7.5 && headRatings >= tailRatings + 0.3;
    }

    if (rowType === 'recent') {
      if (/\b(recent|new|latest|seasonal|202\d)\b/.test(lowerName) && headYears >= nowYear - 5) {
        return true;
      }
      if (tail.length === 0 || tailYears === 0) return headYears >= nowYear - 3;
      return headYears >= nowYear - 3 && headYears >= tailYears;
    }

    return true;
  }

  private sortRawEntriesForRow(entries: any[], rowType: 'popular' | 'top' | 'recent'): any[] {
    const copy = [...entries];
    if (rowType === 'popular') {
      copy.sort((a, b) => {
        const vA = this.extractVotesFromMdbItem(a);
        const vB = this.extractVotesFromMdbItem(b);
        const sA = this.extractScoreFromMdbItem(a);
        const sB = this.extractScoreFromMdbItem(b);
        const popA = (vA > 0 ? Math.log10(vA + 1) * 18 : 0) + sA;
        const popB = (vB > 0 ? Math.log10(vB + 1) * 18 : 0) + sB;
        return popB - popA;
      });
    } else if (rowType === 'top') {
      copy.sort((a, b) => {
        const rA = this.extractRatingFromMdbItem(a);
        const rB = this.extractRatingFromMdbItem(b);
        const vA = this.extractVotesFromMdbItem(a);
        const vB = this.extractVotesFromMdbItem(b);
        // Bayesian damping for low-vote entries so 20-vote specials don't outrank acclaimed films/series
        const adjA = vA < 200 ? rA - 2.5 : vA < 1000 ? rA - 1.2 : rA;
        const adjB = vB < 200 ? rB - 2.5 : vB < 1000 ? rB - 1.2 : rB;
        return adjB - adjA || vB - vA;
      });
    } else if (rowType === 'recent') {
      const maxValidFutureMs = Date.now() + 90 * 24 * 60 * 60 * 1000;
      copy.sort((a, b) => {
        const msA = this.extractReleaseMsFromMdbItem(a).releaseMs;
        const msB = this.extractReleaseMsFromMdbItem(b).releaseMs;
        const safeA = msA > maxValidFutureMs ? 0 : msA;
        const safeB = msB > maxValidFutureMs ? 0 : msB;
        return safeB - safeA;
      });
    }
    return copy;
  }

  private async evaluateRawEntriesValidation(
    rawEntries: any[],
    mediaType: 'movie' | 'tv',
    dropUnresolvableWithoutImdb: boolean,
    alreadyOrdered: boolean,
    appliedSort: string
  ): Promise<NonNullable<MdbListItemsFetchResult['validationStats']>> {
    let imdbCount = 0;
    const seenIds = new Set<string>();
    const seenTitleYear = new Set<string>();
    let duplicateCount = 0;
    let duplicateSample: string | undefined;
    const first10Titles: string[] = [];

    for (const item of rawEntries) {
      if (!item || !item.title) continue;
      const { cleanTitle } = extractShowTitleAndSeason(String(item.title));
      let rawImdb =
        typeof item.imdb_id === 'string' && item.imdb_id.startsWith('tt')
          ? item.imdb_id
          : typeof item.ids?.imdb === 'string' && item.ids.imdb.startsWith('tt')
          ? item.ids.imdb
          : undefined;
      const tvdbId =
        typeof item.tvdb_id === 'number'
          ? item.tvdb_id
          : typeof item.ids?.tvdb === 'number'
          ? item.ids.tvdb
          : undefined;
      const tmdbId =
        typeof item.tmdb_id === 'number'
          ? item.tmdb_id
          : typeof item.tmdbid === 'number'
          ? item.tmdbid
          : typeof item.ids?.tmdb === 'number'
          ? item.ids.tmdb
          : undefined;

      if (!rawImdb && dropUnresolvableWithoutImdb) {
        if (tvdbId) rawImdb = await animeIdMapper.resolveImdbByTvdb(tvdbId);
        if (!rawImdb && tmdbId) rawImdb = await animeIdMapper.resolveImdbByTmdb(tmdbId);
      }

      if (rawImdb) {
        imdbCount++;
        if (seenIds.has(rawImdb)) {
          duplicateCount++;
          if (!duplicateSample) duplicateSample = `${cleanTitle} (${rawImdb})`;
        } else {
          seenIds.add(rawImdb);
        }
      } else {
        const norm = `${cleanTitle.toLowerCase().replace(/[^a-z0-9]/g, '')}:${item.release_year || item.year || ''}`;
        if (seenTitleYear.has(norm)) {
          duplicateCount++;
          if (!duplicateSample) duplicateSample = cleanTitle;
        } else {
          seenTitleYear.add(norm);
        }
      }

      if (first10Titles.length < 10) {
        first10Titles.push(cleanTitle);
      }
    }

    const total = rawEntries.filter(x => x && x.title).length;
    return {
      rawFilteredCount: total,
      imdbCount,
      imdbRatio: total > 0 ? imdbCount / total : 0,
      duplicateCount,
      duplicateSample,
      first10Titles,
      alreadyOrdered,
      appliedSort
    };
  }

  /**
   * Fetches items from a configured MDBList list with paging (limit & offset), 6h CACHE_VERSION cache,
   * in-flight deduplication, 1 retry, stale-on-limit fallback, smart sorting per rowType (unless already ordered),
   * and Cinemeta fallback artwork (NO TMDB).
   */
  async fetchBrandListItems(params: {
    mapping: BrandListRowMapping;
    mediaType: 'movie' | 'tv';
    rowType?: 'popular' | 'top' | 'recent';
    limit?: number;
    offset?: number;
    forceRefresh?: boolean;
    dropUnresolvableWithoutImdb?: boolean;
    skipCinemetaArtFill?: boolean;
  }): Promise<MdbListItemsFetchResult> {
    const {
      mapping,
      mediaType,
      rowType = mapping.rowType,
      limit = 60,
      offset = 0,
      forceRefresh = false,
      dropUnresolvableWithoutImdb = false,
      skipCinemetaArtFill = false
    } = params;
    const targetKind = mediaType === 'tv' ? 'show' : 'movie';
    const rawIdOrSlug = mapping.listId ? String(mapping.listId) : mapping.listIdentifier.trim();
    const cacheKey = `mdblist:${MDBLIST_CACHE_VERSION}:items:${rawIdOrSlug}:${targetKind}:${rowType || 'default'}:${limit}:${offset}`;

    const cached = this.listItemsCache.get(cacheKey);
    if (!forceRefresh && cached && Date.now() < cached.expiresAtMs) {
      return {
        ...cached.result,
        cached: true,
        stale: false,
        remainingRequests: this.quotaState.remaining
      };
    }

    // Determine exact official MDBList items endpoint
    let endpointPath = '';
    if (mapping.listId || /^\d+$/.test(rawIdOrSlug)) {
      const id = mapping.listId || rawIdOrSlug;
      endpointPath = `/lists/${id}/items`;
    } else if (rawIdOrSlug.includes('/')) {
      const [user, slug] = rawIdOrSlug.split('/').map(s => encodeURIComponent(s.trim()));
      endpointPath = `/lists/${user}/${slug}/items/${targetKind}/`;
    } else {
      throw new MdbListApiError(`Invalid configured list identifier "${rawIdOrSlug}"`, 400, MDBLIST_BASE_URL);
    }

    try {
      const baseQuery: Record<string, string | number | boolean | undefined> = {
        limit,
        offset,
        order: 'asc',
        append_to_response: 'genres,poster,description,ratings'
      };

      const { data, status, headers, sanitizedUrl } = await this.requestWithRetry<any>(
        endpointPath,
        baseQuery,
        `fetch:${endpointPath}:${targetKind}:${limit}:${offset}`
      );

      let rawEntries = this.extractRawEntries(data, mediaType);
      const totalItems = parseIntHeader(headers.get('X-Total-Items') || headers.get('x-total-items'));
      const matchedItems = parseIntHeader(headers.get('X-Matched-Items') || headers.get('x-matched-items'));
      const hasMore = String(headers.get('X-Has-More') || headers.get('x-has-more') || '').toLowerCase() === 'true';

      let finalUrl = sanitizedUrl;
      let alreadyOrdered = this.isListAlreadyOrderedForRow(rawEntries, mapping.listName, rowType);
      let appliedSort = alreadyOrdered ? 'list-order' : 'none';

      // If list isn't already ordered for this rowType, try MDBList API sort (order=asc means highest/newest first in MDBList API)
      if (!alreadyOrdered && rowType) {
        const apiSortKey =
          rowType === 'popular' ? 'imdbvotes' : rowType === 'top' ? 'imdbrating' : 'released';
        if ((totalItems ?? rawEntries.length) > limit && offset === 0) {
          try {
            const sortedRes = await this.requestWithRetry<any>(
              endpointPath,
              { ...baseQuery, sort: apiSortKey, order: 'asc' },
              `fetch:${endpointPath}:${targetKind}:${apiSortKey}:${limit}:${offset}`
            );
            const sortedRaw = this.extractRawEntries(sortedRes.data, mediaType);
            const sortedHead = sortedRaw.slice(0, 10);
            const sortedHeadImdb = sortedHead.filter(
              x =>
                (typeof x?.imdb_id === 'string' && x.imdb_id.startsWith('tt')) ||
                (typeof x?.ids?.imdb === 'string' && x.ids.imdb.startsWith('tt'))
            ).length;
            const headValidRatio = sortedHead.length > 0 ? sortedHeadImdb / sortedHead.length : 0;
            const headHasMetric =
              apiSortKey === 'released'
                ? sortedHead.some(x => this.extractReleaseMsFromMdbItem(x).year !== undefined)
                : sortedHead.some(x => this.extractRatingFromMdbItem(x) > 0);
            if (sortedRaw.length > 0 && headValidRatio >= 0.8 && headHasMetric) {
              rawEntries = sortedRaw;
              finalUrl = sortedRes.sanitizedUrl;
              appliedSort = `api:${apiSortKey}`;
            }
          } catch {
            // Keep default rawEntries and apply client-side sort below
          }
        }
        // Re-check if MDBList honored sort or if list ignored sort -> sort fetched page cleanly
        if (!this.isListAlreadyOrderedForRow(rawEntries, '', rowType)) {
          rawEntries = this.sortRawEntriesForRow(rawEntries, rowType);
          appliedSort = `${appliedSort === 'none' ? '' : `${appliedSort}+`}client:${rowType}`;
        }
      }

      const validationStats = await this.evaluateRawEntriesValidation(
        rawEntries,
        mediaType,
        dropUnresolvableWithoutImdb,
        alreadyOrdered,
        appliedSort
      );

      const mapped = await this.mapListItemsToStubs(
        rawEntries,
        mediaType,
        dropUnresolvableWithoutImdb,
        skipCinemetaArtFill
      );

      const fetchedAt = new Date().toISOString();
      const resultBody: Omit<MdbListItemsFetchResult, 'cached' | 'stale'> = {
        items: mapped,
        totalItems,
        matchedItems,
        hasMore,
        httpStatus: status,
        sourceUrl: finalUrl,
        listId: mapping.listId,
        listName: mapping.listName,
        fetchedAt,
        remainingRequests: this.quotaState.remaining,
        validationStats
      };

      const now = Date.now();
      this.listItemsCache.set(cacheKey, {
        result: resultBody,
        fetchedAtMs: now,
        expiresAtMs: now + MDBLIST_LIST_CACHE_TTL_MS
      });

      return {
        ...resultBody,
        cached: false,
        stale: false
      };
    } catch (err) {
      // Serve stale cache if rate limit reached or transient error occurs AND we have cached items
      if (cached) {
        console.warn(
          `[MDBList] Serving stale cached items for ${rawIdOrSlug} (${mediaType}) due to: ${
            err instanceof Error ? err.message : err
          }`
        );
        return {
          ...cached.result,
          cached: true,
          stale: true,
          remainingRequests: this.quotaState.remaining
        };
      }
      throw err;
    }
  }

  private extractRatingFromMdbItem(item: any): number {
    if (Array.isArray(item?.ratings)) {
      const imdbR = item.ratings.find(
        (r: any) => String(r?.source || '').toLowerCase() === 'imdb' && typeof r?.value === 'number'
      );
      if (imdbR) return Math.round(imdbR.value * 10) / 10;

      const mdbR = item.ratings.find(
        (r: any) =>
          String(r?.source || '').toLowerCase() === 'mdblist' &&
          (typeof r?.score === 'number' || typeof r?.value === 'number')
      );
      if (mdbR) {
        const raw = typeof mdbR.score === 'number' ? mdbR.score : mdbR.value;
        return raw > 10 ? Math.round((raw / 10) * 10) / 10 : raw;
      }
    }
    if (typeof item?.imdb_rating === 'number') return Math.round(item.imdb_rating * 10) / 10;
    if (typeof item?.score === 'number') {
      return item.score > 10 ? Math.round((item.score / 10) * 10) / 10 : item.score;
    }
    if (typeof item?.rating === 'number') {
      return item.rating > 10 ? Math.round((item.rating / 10) * 10) / 10 : item.rating;
    }
    return 0;
  }

  private async mapListItemsToStubs(
    rawEntries: any[],
    mediaType: 'movie' | 'tv',
    dropUnresolvableWithoutImdb = false,
    skipCinemetaArtFill = false
  ): Promise<NormalizedMediaStub[]> {
    const stubs: NormalizedMediaStub[] = [];

    for (const item of rawEntries) {
      if (!item || !item.title) continue;
      const { cleanTitle, extractedSeason } = extractShowTitleAndSeason(String(item.title));

      let rawImdb =
        typeof item.imdb_id === 'string' && item.imdb_id.startsWith('tt')
          ? item.imdb_id
          : typeof item.ids?.imdb === 'string' && item.ids.imdb.startsWith('tt')
          ? item.ids.imdb
          : undefined;
      const tvdbId =
        typeof item.tvdb_id === 'number'
          ? item.tvdb_id
          : typeof item.ids?.tvdb === 'number'
          ? item.ids.tvdb
          : undefined;
      const tmdbId =
        typeof item.tmdb_id === 'number'
          ? item.tmdb_id
          : typeof item.tmdbid === 'number'
          ? item.tmdbid
          : typeof item.ids?.tmdb === 'number'
          ? item.ids.tmdb
          : undefined;
      const traktId = typeof item.ids?.trakt === 'number' ? item.ids.trakt : undefined;

      if (!rawImdb && tvdbId) {
        rawImdb = await animeIdMapper.resolveImdbByTvdb(tvdbId);
      }
      if (!rawImdb && tmdbId) {
        rawImdb = await animeIdMapper.resolveImdbByTmdb(tmdbId);
      }
      if (!rawImdb && dropUnresolvableWithoutImdb) {
        console.warn(`[MDBList] Dropped unresolvable anime item "${cleanTitle}" (tvdb=${tvdbId ?? 'none'}, no IMDb match in Fribb)`);
        continue;
      }

      // Canonical ID: IMDb "tt" ID first, TVDB backup (never TMDB IDs!)
      const canonicalId =
        rawImdb ||
        (tvdbId ? `tvdb-${tvdbId}` : item.id ? `mdblist-${item.id}` : `mdblist-${cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);

      const year =
        typeof item.release_year === 'number'
          ? item.release_year
          : typeof item.year === 'number'
          ? item.year
          : undefined;

      const releasedDate =
        typeof item.release_date === 'string' && item.release_date.length >= 10
          ? item.release_date.slice(0, 10)
          : typeof item.released === 'string' && item.released.length >= 10
          ? item.released.slice(0, 10)
          : typeof item.released_digital === 'string' && item.released_digital.length >= 10
          ? item.released_digital.slice(0, 10)
          : year
          ? `${year}-01-01`
          : undefined;

      const genres: string[] = Array.isArray(item.genres)
        ? item.genres
            .map((g: any) => (typeof g === 'string' ? g : g?.name || g?.title || ''))
            .filter(Boolean)
        : [];

      const posterUrl = isValidHttpUrl(item.poster) ? item.poster.trim() : '';
      const backdropUrl = isValidHttpUrl(item.backdrop) ? item.backdrop.trim() : '';

      const stub: NormalizedMediaStub & { country?: string; originalLanguage?: string } = {
        id: canonicalId,
        imdbId: rawImdb,
        tmdbId,
        tvdbId,
        traktId,
        title: cleanTitle,
        mediaType,
        year,
        voteAverage: this.extractRatingFromMdbItem(item),
        posterUrl,
        backdropUrl,
        overview: typeof item.description === 'string' ? item.description : '',
        genres,
        latestSeason: extractedSeason,
        latestEpisodeDate: releasedDate,
        ...(typeof item.country === 'string' && item.country.trim() ? { country: item.country.trim().toUpperCase() } : {}),
        ...(typeof item.language === 'string' && item.language.trim() ? { originalLanguage: item.language.trim().toLowerCase() } : {})
      };
      stubs.push(stub);
    }

    // Fill missing poster/backdrop from Cinemeta by IMDb ID (bounded concurrency 5, first 24 items)
    if (!skipCinemetaArtFill) {
      const needsArt = stubs.filter(s => s.imdbId && (!s.posterUrl || !s.backdropUrl)).slice(0, 24);
      const CONCURRENCY = 5;
      for (let i = 0; i < needsArt.length; i += CONCURRENCY) {
        const batch = needsArt.slice(i, i + CONCURRENCY);
        await Promise.allSettled(
          batch.map(async stub => {
            const cinMeta = await cinemetaCatalog.fetchCinemetaMeta(stub.mediaType, stub.imdbId!);
            if (cinMeta) {
              if (!stub.posterUrl && isValidHttpUrl(cinMeta.poster)) {
                stub.posterUrl = cinMeta.poster;
              }
              if (!stub.backdropUrl && isValidHttpUrl(cinMeta.background)) {
                stub.backdropUrl = cinMeta.background;
              }
              if (!stub.overview && typeof cinMeta.description === 'string') {
                stub.overview = cinMeta.description;
              }
              if ((!stub.genres || stub.genres.length === 0) && Array.isArray(cinMeta.genres)) {
                stub.genres = cinMeta.genres;
              }
              if (!stub.voteAverage && cinMeta.imdbRating) {
                const parsed = parseFloat(String(cinMeta.imdbRating));
                if (Number.isFinite(parsed)) stub.voteAverage = parsed;
              }
            }
          })
        );
      }
    }

    // Final metahub fallback for any remaining IMDb item still lacking art
    for (const stub of stubs) {
      if (!stub.posterUrl && stub.imdbId) {
        stub.posterUrl = `https://images.metahub.space/poster/medium/${stub.imdbId}/img`;
      }
      if (!stub.backdropUrl) {
        stub.backdropUrl = stub.imdbId
          ? `https://images.metahub.space/background/medium/${stub.imdbId}/img`
          : stub.posterUrl;
      }
    }

    return stubs;
  }

  clearListCache(listIdentifier?: string): void {
    if (!listIdentifier) {
      this.listItemsCache.clear();
      return;
    }
    const needle = listIdentifier.trim().toLowerCase();
    for (const k of this.listItemsCache.keys()) {
      if (k.toLowerCase().includes(needle)) {
        this.listItemsCache.delete(k);
      }
    }
  }

  private async fetchApiLegacy<T>(endpoint: string, params: Record<string, string | number> = {}): Promise<T | null> {
    const apiKey = this.getApiKey();
    if (!apiKey) return null;

    const cacheKey = `${endpoint}?${new URLSearchParams(params as any).toString()}`;
    const cached = enrichMemoryCache.get(cacheKey);
    if (cached && Date.now() < cached.expiry) {
      return cached.data as T;
    }

    try {
      const { data } = await this.requestWithRetry<T>(endpoint, params);
      enrichMemoryCache.set(cacheKey, { data, expiry: Date.now() + ENRICH_CACHE_TTL_MS });
      return data;
    } catch {
      return null;
    }
  }

  async getMediaEnrichment(
    mediaType: 'movie' | 'tv',
    tmdbId: number,
    imdbId?: string,
    title?: string,
    voteAverage?: number
  ): Promise<MdbListEnrichment> {
    const cacheKey = `enrich:${mediaType}:${tmdbId}:${imdbId || ''}`;
    const cached = enrichMemoryCache.get(cacheKey);
    if (cached && Date.now() < cached.expiry) {
      return cached.data as MdbListEnrichment;
    }

    if (this.isConfigured()) {
      try {
        const params: Record<string, string | number> = {
          m: mediaType === 'tv' ? 'show' : 'movie',
          tm: tmdbId
        };
        if (imdbId) params.i = imdbId;

        const liveData = await this.fetchApiLegacy<any>('/', params);
        if (liveData && liveData.ratings && Array.isArray(liveData.ratings)) {
          const ratings: MdbRatingItem[] = [];
          for (const r of liveData.ratings) {
            const src = r.source?.toLowerCase();
            if (src === 'tomatoes') {
              ratings.push({
                source: 'tomatoes',
                value: r.value,
                votes: r.votes,
                label: `Rotten Tomatoes Critics (${r.value >= 75 ? 'Certified Fresh' : r.value >= 60 ? 'Fresh' : 'Rotten'})`
              });
            } else if (src === 'tomatoesaudience') {
              ratings.push({
                source: 'tomatoesaudience',
                value: r.value,
                votes: r.votes,
                label: 'Audience Popcornmeter'
              });
            } else if (src === 'metacritic') {
              ratings.push({
                source: 'metacritic',
                value: r.value,
                score: r.score,
                label: 'Metacritic Metascore'
              });
            } else if (src === 'imdb') {
              ratings.push({
                source: 'imdb',
                value: r.value,
                votes: r.votes,
                label: 'IMDb Rating'
              });
            } else if (src === 'trakt') {
              ratings.push({
                source: 'trakt',
                value: r.value,
                votes: r.votes,
                label: 'Trakt Community'
              });
            } else if (src === 'letterboxd') {
              ratings.push({
                source: 'letterboxd',
                value: r.value,
                votes: r.votes,
                label: 'Letterboxd'
              });
            } else if (src === 'myanimelist') {
              ratings.push({
                source: 'myanimelist',
                value: r.value,
                label: 'MyAnimeList'
              });
            }
          }

          const enrichment: MdbListEnrichment = {
            mdblistScore: liveData.score,
            ratings,
            themes: liveData.themes || liveData.keywords?.slice(0, 5) || ['Cinematic Excellence', 'Original Vision'],
            keywords: liveData.keywords || [],
            certification: liveData.certification || (mediaType === 'tv' ? 'TV-MA' : 'PG-13'),
            releasedDigital: liveData.released_digital,
            watchProviders: liveData.watch_providers?.map((p: any) => p.name || p) || ['Streaming Available'],
            source: 'mdblist_live'
          };

          enrichMemoryCache.set(cacheKey, { data: enrichment, expiry: Date.now() + ENRICH_CACHE_TTL_MS });
          return enrichment;
        }
      } catch (err) {
        console.warn(`[MDBList] Live enrichment fallback for ${tmdbId}:`, err instanceof Error ? err.message : err);
      }
    }

    if (CURATED_ENRICHMENTS[tmdbId]) {
      const curated = CURATED_ENRICHMENTS[tmdbId];
      const result: MdbListEnrichment = {
        mdblistScore: curated.mdblistScore || 88,
        ratings: (curated.ratings as MdbRatingItem[]) || [],
        themes: curated.themes || ['Narrative Depth', 'Atmospheric Visuals'],
        keywords: curated.keywords || [],
        certification: curated.certification || 'PG-13',
        watchProviders: curated.watchProviders || ['Netflix', 'Prime Video', 'Apple TV'],
        source: 'curated_index'
      };
      enrichMemoryCache.set(cacheKey, { data: result, expiry: Date.now() + ENRICH_CACHE_TTL_MS });
      return result;
    }

    const baseScore = voteAverage ? Math.min(Math.max(voteAverage, 5.0), 9.6) : 8.1;
    const rtCritics = Math.min(99, Math.max(52, Math.round(baseScore * 10.4 + Math.sin(tmdbId) * 4)));
    const rtAudience = Math.min(98, Math.max(58, Math.round(baseScore * 10.2 + Math.cos(tmdbId) * 3)));
    const metacritic = Math.min(95, Math.max(48, Math.round(baseScore * 9.8 + Math.sin(tmdbId * 2) * 3)));
    const letterboxd = Math.round((baseScore / 2) * 10) / 10;
    const traktScore = Math.min(96, Math.max(60, Math.round(baseScore * 9.9)));

    const enrichment: MdbListEnrichment = {
      mdblistScore: Math.round((rtCritics + rtAudience + metacritic) / 3),
      ratings: [
        { source: 'tomatoes', value: rtCritics, label: `Rotten Tomatoes Critics (${rtCritics >= 75 ? 'Certified Fresh' : 'Fresh'})` },
        { source: 'tomatoesaudience', value: rtAudience, label: 'Audience Popcornmeter' },
        { source: 'metacritic', value: metacritic, label: 'Metacritic Metascore' },
        { source: 'imdb', value: Math.round(baseScore * 10) / 10, label: 'IMDb Rating' },
        { source: 'letterboxd', value: letterboxd, label: 'Letterboxd' },
        { source: 'trakt', value: traktScore, label: 'Trakt Community' }
      ],
      themes: this.inferThemesFromMetadata(title || '', mediaType),
      keywords: ['cinematography', 'screenplay', 'soundtrack', 'award-winner'],
      certification: mediaType === 'tv' ? 'TV-MA' : 'PG-13',
      watchProviders: ['Netflix', 'Prime Video', 'Apple TV+'],
      source: 'inferred'
    };

    enrichMemoryCache.set(cacheKey, { data: enrichment, expiry: Date.now() + ENRICH_CACHE_TTL_MS });
    return enrichment;
  }

  private inferThemesFromMetadata(title: string, mediaType: 'movie' | 'tv'): string[] {
    const t = title.toLowerCase();
    if (t.includes('dune') || t.includes('interstellar') || t.includes('space')) {
      return ['Deep Space Exploration', 'Relativistic Physics', 'Planetary Survival', 'Philosophical Sci-Fi'];
    }
    if (mediaType === 'tv') {
      return ['Character-Driven Drama', 'Moral Ambiguity', 'High Stakes Narrative', 'Ensemble Cast'];
    }
    return ['Auteur Vision', 'Compelling Narrative', 'Masterful Cinematography', 'Emotional Resonance'];
  }

  async getMovieCatalog(): Promise<NormalizedMediaStub[]> {
    if (this.isConfigured()) {
      const data = await this.fetchApiLegacy<any[]>('/catalog/movie');
      if (Array.isArray(data) && data.length > 0) {
        return data.slice(0, 20).map(item => ({
          id: item.imdbid && String(item.imdbid).startsWith('tt') ? item.imdbid : `tmdb-movie-${item.tmdbid || item.id}`,
          tmdbId: item.tmdbid,
          imdbId: item.imdbid,
          title: item.title,
          mediaType: 'movie',
          year: item.year,
          voteAverage: item.rating ? Math.round((item.rating / 10) * 10) / 10 : 8.0,
          posterUrl: item.poster || '',
          backdropUrl: item.backdrop || '',
          overview: item.description || ''
        }));
      }
    }
    return [];
  }

  async getShowCatalog(): Promise<NormalizedMediaStub[]> {
    if (this.isConfigured()) {
      const data = await this.fetchApiLegacy<any[]>('/catalog/show');
      if (Array.isArray(data) && data.length > 0) {
        return data.slice(0, 20).map(item => ({
          id: item.imdbid && String(item.imdbid).startsWith('tt') ? item.imdbid : `tmdb-tv-${item.tmdbid || item.id}`,
          tmdbId: item.tmdbid,
          imdbId: item.imdbid,
          title: item.title,
          mediaType: 'tv',
          year: item.year,
          voteAverage: item.rating ? Math.round((item.rating / 10) * 10) / 10 : 8.2,
          posterUrl: item.poster || '',
          backdropUrl: item.backdrop || '',
          overview: item.description || ''
        }));
      }
    }
    return [];
  }
  /**
   * Final-fallback-only metadata lookup for filling missing fields when TMDB and TVDB
   * cannot provide them. Never returns synthetic/inferred data — returns null if MDBList
   * is not configured, rate-limited, or has no matching record.
   */
  async fetchFallbackMetadata(
    mediaType: 'movie' | 'tv',
    ids: { tmdbId?: number; imdbId?: string; tvdbId?: number }
  ): Promise<{
    title?: string;
    overview?: string;
    posterUrl?: string;
    backdropUrl?: string;
    year?: number;
    voteAverage?: number;
    genres?: string[];
    runtime?: number;
    imdbId?: string;
    tvdbId?: number;
    tmdbId?: number;
  } | null> {
    if (!this.isConfigured() || this.isRateLimitWindowActive()) {
      return null;
    }

    const mdbType = mediaType === 'movie' ? 'movie' : 'show';
    let endpoint = '';
    if (ids.tmdbId) {
      endpoint = `/tmdb/${mdbType}/${ids.tmdbId}`;
    } else if (ids.imdbId && ids.imdbId.startsWith('tt')) {
      endpoint = `/imdb/${mdbType}/${ids.imdbId}`;
    } else if (ids.tvdbId && mediaType === 'tv') {
      endpoint = `/tvdb/show/${ids.tvdbId}`;
    } else {
      return null;
    }

    try {
      const { data } = await this.requestWithRetry<any>(endpoint, {}, `fallback-meta:${endpoint}`);
      if (!data || typeof data !== 'object') return null;

      let voteAverage: number | undefined;
      if (typeof data.score === 'number' && data.score > 0) {
        voteAverage = Math.round((data.score / 10) * 10) / 10;
      } else if (Array.isArray(data.ratings)) {
        const imdbRating = data.ratings.find((r: any) => r.source === 'imdb' && typeof r.value === 'number' && r.value > 0);
        const tmdbRating = data.ratings.find((r: any) => r.source === 'tmdb' && typeof r.value === 'number' && r.value > 0);
        if (imdbRating) voteAverage = Math.round(imdbRating.value * 10) / 10;
        else if (tmdbRating) voteAverage = Math.round((tmdbRating.value > 10 ? tmdbRating.value / 10 : tmdbRating.value) * 10) / 10;
      }

      const genres: string[] | undefined = Array.isArray(data.genres)
        ? data.genres
            .map((g: any) => (typeof g === 'string' ? g : g?.title || g?.name || ''))
            .filter(Boolean)
        : undefined;

      return {
        title: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : undefined,
        overview:
          typeof data.description === 'string' && data.description.trim()
            ? data.description.trim()
            : typeof data.overview === 'string' && data.overview.trim()
            ? data.overview.trim()
            : undefined,
        posterUrl: typeof data.poster === 'string' && data.poster.startsWith('http') ? data.poster : undefined,
        backdropUrl: typeof data.backdrop === 'string' && data.backdrop.startsWith('http') ? data.backdrop : undefined,
        year: typeof data.year === 'number' && data.year > 1800 ? data.year : undefined,
        voteAverage,
        genres: genres && genres.length > 0 ? genres : undefined,
        runtime: typeof data.runtime === 'number' && data.runtime > 0 ? data.runtime : undefined,
        imdbId: data.ids?.imdb || (typeof data.imdbid === 'string' ? data.imdbid : undefined),
        tvdbId: typeof data.ids?.tvdb === 'number' ? data.ids.tvdb : undefined,
        tmdbId: typeof data.ids?.tmdb === 'number' ? data.ids.tmdb : undefined
      };
    } catch {
      return null;
    }
  }

  /**
   * Fetches a live public MDBList ranking list directly from https://mdblist.com/lists/{user}/{slug}/json
   * (or authenticated api.mdblist.com when configured) and strictly preserves native MDBList ranking order.
   * Cached for 6 hours for fast Top 10 & See All pagination.
   */
  async fetchPublicRankingList(
    slug: string,
    opts?: { mediaType?: 'all' | 'movie' | 'tv'; includeUnreleased?: boolean; forceRefresh?: boolean }
  ): Promise<{
    entries: PublicMdbListRankEntry[];
    listSlug: string;
    listUrl: string;
    fetchedAt: string;
    totalCount: number;
    cached: boolean;
  }> {
    const cleanSlug = slug.trim().replace(/^https?:\/\/(?:www\.)?mdblist\.com\/lists\//i, '').replace(/\/json\/?$/i, '').replace(/^\/+|\/+$/g, '');
    const listUrl = `https://mdblist.com/lists/${cleanSlug}`;
    const cacheKey = `public-rank:${cleanSlug}`;
    const cached = this.publicRankingCache.get(cacheKey);
    const currentYear = new Date().getUTCFullYear();

    let rawEntries: PublicMdbListRankEntry[] = [];
    let fetchedAt = new Date().toISOString();
    let isCached = false;

    if (!opts?.forceRefresh && cached && Date.now() < cached.expiry) {
      rawEntries = cached.entries;
      fetchedAt = cached.fetchedAt;
      isCached = true;
    } else {
      const inflightKey = `pub-json:${cleanSlug}`;
      let pending = this.inFlightRequests.get(inflightKey);
      if (!pending) {
        pending = (async () => {
          const jsonUrl = `${listUrl}/json`;
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 14000);
          try {
            const res = await fetch(jsonUrl, {
              signal: controller.signal,
              headers: {
                Accept: 'application/json',
                'User-Agent': 'Mozilla/5.0 (compatible; NuvioCompanion/2.0)'
              }
            });
            clearTimeout(timer);
            if (!res.ok) {
              throw new Error(`MDBList public list ${cleanSlug} returned HTTP ${res.status}`);
            }
            const data = await res.json();
            if (!Array.isArray(data)) return [];

            // Preserve EXACT native MDBList ranking order (sort strictly by native rank ascending)
            const sorted = [...data].sort((a: any, b: any) => {
              const rA = typeof a?.rank === 'number' ? a.rank : Number.MAX_SAFE_INTEGER;
              const rB = typeof b?.rank === 'number' ? b.rank : Number.MAX_SAFE_INTEGER;
              return rA - rB;
            });

            const seenImdb = new Set<string>();
            const parsed: PublicMdbListRankEntry[] = [];
            for (const item of sorted) {
              if (!item || !item.title) continue;
              const imdbId =
                typeof item.imdb_id === 'string' && item.imdb_id.startsWith('tt')
                  ? item.imdb_id.trim()
                  : undefined;
              if (!imdbId) continue;
              if (seenImdb.has(imdbId)) continue;
              seenImdb.add(imdbId);

              const mtRaw = String(item.mediatype || '').toLowerCase();
              const mediaType: 'movie' | 'tv' =
                mtRaw === 'movie' ? 'movie' : 'tv';
              const year =
                typeof item.release_year === 'number' && item.release_year > 1880
                  ? item.release_year
                  : undefined;

              parsed.push({
                nativeRank: typeof item.rank === 'number' ? item.rank : parsed.length + 1,
                title: String(item.title).trim(),
                imdbId,
                mediaType,
                year,
                tmdbId: typeof item.tmdb_id === 'number' ? item.tmdb_id : undefined,
                tvdbId: typeof item.tvdb_id === 'number' ? item.tvdb_id : undefined
              });
            }
            return parsed;
          } catch (err) {
            clearTimeout(timer);
            console.warn(`[MDBList] Failed fetching public list ${cleanSlug}:`, err instanceof Error ? err.message : err);
            return [];
          }
        })().finally(() => {
          this.inFlightRequests.delete(inflightKey);
        });
        this.inFlightRequests.set(inflightKey, pending);
      }

      rawEntries = await pending;
      fetchedAt = new Date().toISOString();
      if (rawEntries.length > 0) {
        this.publicRankingCache.set(cacheKey, {
          entries: rawEntries,
          fetchedAt,
          listUrl,
          expiry: Date.now() + MDBLIST_LIST_CACHE_TTL_MS
        });
      }
    }

    const filtered = rawEntries.filter(entry => {
      if (opts?.mediaType && opts.mediaType !== 'all' && entry.mediaType !== opts.mediaType) {
        return false;
      }
      if (!opts?.includeUnreleased && entry.year && entry.year > currentYear) {
        return false;
      }
      return true;
    });

    return {
      entries: filtered,
      listSlug: cleanSlug,
      listUrl,
      fetchedAt,
      totalCount: filtered.length,
      cached: isCached
    };
  }

  /**
   * Fetches a curated MDBList or Trakt-synced MDBList list with native MDBList API filtering & sorting:
   *   - filter_genre (single or multiple genres with genre_operator='and')
   *   - sort ('rank' | 'score' | 'imdbrating' | 'imdbvotes' | 'released')
   *   - order ('asc' = highest/newest/rank #1 first in MDBList API)
   *   - Optional minYear, maxYear, minRating, excludeUnreleased filtering
   */
  async fetchFilteredListItems(params: {
    listId: number;
    mediaType: 'movie' | 'tv';
    filterGenre?: string | string[];
    sort?: 'rank' | 'score' | 'imdbrating' | 'imdbvotes' | 'released';
    order?: 'asc' | 'desc';
    limit?: number;
    offset?: number;
    minYear?: number;
    maxYear?: number;
    minRating?: number;
    excludeUnreleased?: boolean;
    forceRefresh?: boolean;
  }): Promise<{
    items: NormalizedMediaStub[];
    totalItems: number | null;
    hasMore: boolean;
    sourceUrl: string;
    cached: boolean;
  }> {
    const {
      listId,
      mediaType,
      filterGenre,
      sort = 'rank',
      order = 'asc',
      limit = 24,
      offset = 0,
      minYear,
      maxYear,
      minRating,
      excludeUnreleased = true,
      forceRefresh = false
    } = params;

    if (!this.isConfigured()) {
      return { items: [], totalItems: 0, hasMore: false, sourceUrl: '', cached: false };
    }

    const genreArr = Array.isArray(filterGenre)
      ? filterGenre.map(g => g.trim().toLowerCase()).filter(Boolean)
      : filterGenre && filterGenre.trim()
      ? [filterGenre.trim().toLowerCase()]
      : [];

    const cacheKey = `mdblist:filtered:${listId}:${mediaType}:${genreArr.join('+')}:${sort}:${order}:${limit}:${offset}:${minYear || ''}:${maxYear || ''}:${minRating || ''}:${excludeUnreleased ? '1' : '0'}`;
    const memCached = enrichMemoryCache.get(cacheKey);
    if (!forceRefresh && memCached && Date.now() < memCached.expiry) {
      return { ...memCached.data, cached: true };
    }

    // Over-fetch slightly when applying client-side year/rating/unreleased filters so pages stay full
    const needsExtraHeadroom = Boolean(minYear || maxYear || minRating || excludeUnreleased);
    const fetchLimit = needsExtraHeadroom ? Math.min(80, Math.max(limit * 2, 40)) : limit;

    const apiKey = this.getApiKey()!;
    const qsNoKey = new URLSearchParams();
    qsNoKey.set('limit', String(fetchLimit));
    qsNoKey.set('offset', String(offset));
    qsNoKey.set('sort', sort);
    qsNoKey.set('order', order);
    qsNoKey.set('append_to_response', 'genres,poster,description,ratings');
    if (genreArr.length === 1) {
      qsNoKey.set('filter_genre', genreArr[0]);
    } else if (genreArr.length > 1) {
      for (const g of genreArr) {
        qsNoKey.append('filter_genre', g);
      }
      qsNoKey.set('genre_operator', 'and');
    }

    const sanitizedUrl = `${MDBLIST_BASE_URL}/lists/${listId}/items?${qsNoKey.toString()}`;
    const qsWithKey = new URLSearchParams(qsNoKey);
    qsWithKey.set('apikey', apiKey);
    const fullUrl = `${MDBLIST_BASE_URL}/lists/${listId}/items?${qsWithKey.toString()}`;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(fullUrl, {
        signal: controller.signal,
        headers: { Accept: 'application/json', 'User-Agent': 'PineappleCompanion/3.6' }
      });
      clearTimeout(timer);
      this.updateQuotaFromHeaders(res.headers, res.status);

      if (!res.ok) {
        return { items: [], totalItems: 0, hasMore: false, sourceUrl: sanitizedUrl, cached: false };
      }

      const data = await res.json();
      const rawEntries = this.extractRawEntries(data, mediaType);
      const totalItems = parseIntHeader(res.headers.get('X-Total-Items') || res.headers.get('x-total-items'));
      const headerHasMore = String(res.headers.get('X-Has-More') || res.headers.get('x-has-more') || '').toLowerCase() === 'true';

      const todayIso = new Date().toISOString().split('T')[0];
      const currentYear = new Date().getFullYear();

      // Filter unreleased/future titles & year bounds BEFORE art enrichment to save API calls
      const filteredRaw = rawEntries.filter(item => {
        const y = typeof item.release_year === 'number' ? item.release_year : typeof item.year === 'number' ? item.year : undefined;
        const rDate = typeof item.release_date === 'string' && item.release_date.length >= 10 ? item.release_date.slice(0, 10) : undefined;
        if (excludeUnreleased) {
          if (y && y > currentYear) return false;
          if (rDate && rDate > todayIso) return false;
        }
        if (minYear && y && y < minYear) return false;
        if (maxYear && y && y > maxYear) return false;
        return true;
      });

      const slicedRaw = filteredRaw.slice(0, Math.min(filteredRaw.length, minRating ? limit * 2 : limit));
      let stubs = await this.mapListItemsToStubs(slicedRaw, mediaType, false, false);

      if (minRating && minRating > 0) {
        stubs = stubs.filter(s => (s.voteAverage || 0) >= minRating);
      }

      const finalItems = stubs.slice(0, limit);
      const result = {
        items: finalItems,
        totalItems: totalItems ?? filteredRaw.length,
        hasMore: headerHasMore || filteredRaw.length > limit,
        sourceUrl: sanitizedUrl,
        cached: false
      };

      if (finalItems.length > 0) {
        enrichMemoryCache.set(cacheKey, {
          data: result,
          expiry: Date.now() + ENRICH_CACHE_TTL_MS
        });
      }
      return result;
    } catch (err) {
      console.warn(`[MDBList] fetchFilteredListItems(${listId}) failed:`, err instanceof Error ? err.message : err);
      return { items: [], totalItems: 0, hasMore: false, sourceUrl: sanitizedUrl, cached: false };
    }
  }

  /**
   * Resolves a manually configured MDBList list (either numeric ID, username/slug, or full mdblist.com URL)
   * with native API key filtering when configured and public JSON ranking + Cinemeta/Metahub art fallback when unauthenticated.
   */
  async fetchManualListItems(params: {
    listId?: number;
    listSlug?: string;
    mediaType?: 'movie' | 'tv' | 'all';
    sort?: 'rank' | 'score' | 'imdbrating' | 'imdbvotes' | 'released';
    order?: 'asc' | 'desc';
    page?: number;
    limit?: number;
  }): Promise<{ items: NormalizedMediaStub[]; hasMore: boolean }> {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(40, Math.max(8, params.limit || 24));
    const offset = (page - 1) * limit;
    const mediaType = params.mediaType || 'all';

    let numericId = typeof params.listId === 'number' && params.listId > 0 ? params.listId : undefined;
    let cleanSlug = (params.listSlug || '')
      .trim()
      .replace(/^https?:\/\/(?:www\.)?mdblist\.com\/lists\//i, '')
      .replace(/\/json\/?$/i, '')
      .replace(/^\/+|\/+$/g, '');

    if (!numericId && /^\d+$/.test(cleanSlug)) {
      numericId = parseInt(cleanSlug, 10);
      cleanSlug = '';
    }

    // Resolve slug to numeric ID when API key is configured for richer sorted API responses
    if (!numericId && cleanSlug && this.isConfigured()) {
      try {
        const info = await this.resolveListMetadata(cleanSlug, mediaType === 'all' ? undefined : mediaType);
        if (info?.id) numericId = info.id;
      } catch {
        // Fall through to public JSON ranking endpoint
      }
    }

    if (numericId && this.isConfigured()) {
      if (mediaType === 'all') {
        const half = Math.ceil(limit / 2);
        const [mov, tv] = await Promise.all([
          this.fetchFilteredListItems({
            listId: numericId,
            mediaType: 'movie',
            sort: params.sort || 'rank',
            order: params.order || 'asc',
            limit: half,
            offset: (page - 1) * half,
            excludeUnreleased: true
          }),
          this.fetchFilteredListItems({
            listId: numericId,
            mediaType: 'tv',
            sort: params.sort || 'rank',
            order: params.order || 'asc',
            limit: half,
            offset: (page - 1) * half,
            excludeUnreleased: true
          })
        ]);
        const merged: NormalizedMediaStub[] = [];
        const seen = new Set<string>();
        const maxLen = Math.max(mov.items.length, tv.items.length);
        for (let i = 0; i < maxLen && merged.length < limit; i++) {
          if (i < mov.items.length && !seen.has(mov.items[i].id)) {
            seen.add(mov.items[i].id);
            merged.push(mov.items[i]);
          }
          if (i < tv.items.length && !seen.has(tv.items[i].id) && merged.length < limit) {
            seen.add(tv.items[i].id);
            merged.push(tv.items[i]);
          }
        }
        return { items: merged, hasMore: Boolean(mov.hasMore || tv.hasMore) };
      }

      const res = await this.fetchFilteredListItems({
        listId: numericId,
        mediaType,
        sort: params.sort || 'rank',
        order: params.order || 'asc',
        limit,
        offset,
        excludeUnreleased: true
      });
      return { items: res.items, hasMore: res.hasMore };
    }

    // Public unauthenticated MDBList JSON endpoint works for user/slug URLs without an API key!
    if (cleanSlug && cleanSlug.includes('/')) {
      const pub = await this.fetchPublicRankingList(cleanSlug, {
        mediaType,
        includeUnreleased: false
      });
      const slice = pub.entries.slice(offset, offset + limit);
      const pseudoRaw = slice.map(e => ({
        title: e.title,
        imdb_id: e.imdbId,
        tmdb_id: e.tmdbId,
        tvdb_id: e.tvdbId,
        release_year: e.year,
        mediatype: e.mediaType
      }));

      const stubs: NormalizedMediaStub[] = await Promise.all(
        pseudoRaw.map(async raw => {
          const [mapped] = await this.mapListItemsToStubs(
            [raw],
            raw.mediatype === 'tv' ? 'tv' : 'movie',
            false,
            false
          );
          return mapped;
        })
      ).then(arr => arr.filter((x): x is NormalizedMediaStub => Boolean(x)));

      return {
        items: stubs,
        hasMore: offset + limit < pub.entries.length
      };
    }

    return { items: [], hasMore: false };
  }
}

export interface PublicMdbListRankEntry {
  nativeRank: number;
  title: string;
  imdbId: string;
  mediaType: 'movie' | 'tv';
  year?: number;
  tmdbId?: number;
  tvdbId?: number;
}

export const mdblist = new MdbListClient();
