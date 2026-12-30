import { db } from './db.js';
import { mdblist } from './mdblist.js';
import { BRANDS_REGISTRY } from './brands-registry.js';
import {
  BrandListRowMapping,
  MdbListPublicListInfo,
  MdbListRejectedCandidate,
  MdbListScoreBreakdown
} from './types.js';

export const AUTO_SELECT_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface BrandSearchConfig {
  primary: string;
  aliases: string[];
}

export const BRAND_SEARCH_ALIASES: Record<string, BrandSearchConfig> = {
  showtime: {
    primary: 'Showtime',
    aliases: ['Paramount+ with Showtime', 'Showtime Originals', 'Showtime Networks']
  },
  'cj-enm': {
    primary: 'CJ ENM',
    aliases: ['tvN', 'Mnet', 'Studio Dragon', 'TVING', 'CJ Entertainment']
  },
  anime: {
    primary: 'Anime',
    aliases: ['Popular Anime', 'Top Anime', 'Seasonal Anime', 'New Anime', 'Crunchyroll Anime']
  },
  peacock: {
    primary: 'Peacock',
    aliases: ['Peacock TV', 'NBCUniversal']
  },
  'paramount-plus': {
    primary: 'Paramount+',
    aliases: ['Paramount Plus', 'CBS All Access']
  },
  hulu: {
    primary: 'Hulu',
    aliases: ['Hulu Originals', 'FX on Hulu']
  },
  hbo: {
    primary: 'HBO',
    aliases: ['HBO Max', 'HBO Originals']
  },
  fx: {
    primary: 'FX',
    aliases: ['FXX', 'FX Networks', 'FX Originals']
  },
  amc: {
    primary: 'AMC',
    aliases: ['AMC+', 'AMC Networks']
  },
  bbc: {
    primary: 'BBC',
    aliases: ['BBC One', 'BBC iPlayer', 'BBC America']
  },
  cbs: {
    primary: 'CBS',
    aliases: ['CBS All Access']
  },
  nbc: {
    primary: 'NBC',
    aliases: ['Peacock']
  },
  abc: {
    primary: 'ABC',
    aliases: ['ABC Network']
  },
  fox: {
    primary: 'FOX',
    aliases: ['20th Television']
  },
  'warner-bros': {
    primary: 'Warner Bros',
    aliases: ['Warner Brothers', 'New Line Cinema', 'Warner Bros Pictures']
  },
  universal: {
    primary: 'Universal Pictures',
    aliases: ['Universal', 'Focus Features', 'Illumination']
  },
  paramount: {
    primary: 'Paramount Pictures',
    aliases: ['Paramount']
  },
  'sony-pictures': {
    primary: 'Sony Pictures',
    aliases: ['Columbia Pictures', 'TriStar Pictures']
  },
  '20th-century': {
    primary: '20th Century Studios',
    aliases: ['20th Century Fox', 'Searchlight Pictures']
  },
  disney: {
    primary: 'Walt Disney',
    aliases: ['Disney Pictures', 'Disney']
  },
  marvel: {
    primary: 'Marvel',
    aliases: ['Marvel Studios', 'MCU']
  },
  pixar: {
    primary: 'Pixar',
    aliases: ['Pixar Animation']
  },
  lucasfilm: {
    primary: 'Lucasfilm',
    aliases: ['Star Wars']
  },
  dreamworks: {
    primary: 'DreamWorks',
    aliases: ['DreamWorks Animation']
  },
  lionsgate: {
    primary: 'Lionsgate',
    aliases: ['Lionsgate Films']
  },
  a24: {
    primary: 'A24',
    aliases: ['A24 Films']
  },
  ghibli: {
    primary: 'Studio Ghibli',
    aliases: ['Ghibli', 'Hayao Miyazaki']
  },
  crunchyroll: {
    primary: 'Crunchyroll',
    aliases: ['Crunchyroll Anime', 'Anime']
  },
  'studio-dragon': {
    primary: 'Studio Dragon',
    aliases: ['tvN']
  },
  'sll-jtbc': {
    primary: 'JTBC',
    aliases: ['SLL', 'JTBC Studios']
  },
  tvn: {
    primary: 'tvN',
    aliases: ['tvN Drama', 'Studio Dragon']
  },
  sbs: {
    primary: 'SBS',
    aliases: ['SBS Drama']
  },
  mbc: {
    primary: 'MBC',
    aliases: ['MBC Drama']
  },
  kbs: {
    primary: 'KBS',
    aliases: ['KBS2', 'KBS Drama']
  },
  sonyliv: {
    primary: 'Sony LIV',
    aliases: ['SonyLIV']
  },
  zee5: {
    primary: 'ZEE5',
    aliases: ['Zee5']
  },
  jiohotstar: {
    primary: 'JioHotstar',
    aliases: ['Disney+ Hotstar', 'Hotstar']
  }
};

export interface AutoSelectAuditRecord {
  brandId: string;
  brandName: string;
  mediaType: 'movie' | 'tv';
  rowType: 'popular' | 'top' | 'recent';
  queriesExecuted: string[];
  candidateCount: number;
  selectedMapping: BrandListRowMapping | null;
  rejectedCandidates: MdbListRejectedCandidate[];
  error?: string;
  checkedAt: string;
}

const brandMutexes = new Map<string, Promise<unknown>>();
const negativeCache = new Map<string, { expiry: number; audit: AutoSelectAuditRecord }>();
const auditRecords = new Map<string, AutoSelectAuditRecord>();

async function withBrandLock<T>(brandId: string, fn: () => Promise<T>): Promise<T> {
  const prev = brandMutexes.get(brandId) || Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>(resolve => {
    release = resolve;
  });
  const chained = prev.then(() => current);
  brandMutexes.set(brandId, chained);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (brandMutexes.get(brandId) === chained) {
      brandMutexes.delete(brandId);
    }
  }
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeSearchable(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesTerm(haystack: string, term: string): boolean {
  const cleanHaystack = normalizeSearchable(haystack);
  const cleanTerm = normalizeSearchable(term);
  if (!cleanHaystack || !cleanTerm) return false;
  // Require strict word boundaries around the term so "tvN" does not match "TVNetflix"/"tvnew"
  // and "CJ ENM" does not match random user initials "CJ".
  const regex = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(cleanTerm)}(?:$|[^a-z0-9])`, 'i');
  return regex.test(cleanHaystack);
}

function matchesBrandOrAlias(text: string, terms: string[]): boolean {
  return terms.some(t => matchesTerm(text, t));
}

function matchesRowIntentInName(name: string, rowType: 'popular' | 'top' | 'recent'): boolean {
  const lower = normalizeSearchable(name);
  if (rowType === 'popular') {
    return /\b(popular|trending|most watched|hits)\b/.test(lower);
  }
  if (rowType === 'top') {
    return /\b(top|best|rated|highest|acclaimed)\b/.test(lower);
  }
  return /\b(recent|new|latest|seasonal|current)\b/.test(lower);
}

function hasPenaltyKeywordsInName(name: string): boolean {
  const lower = normalizeSearchable(name);
  return /\b(kids|children|horror only|watched|trakt history|my list|personal|test)\b/.test(lower);
}

function calculateLikesScore(likes: number): number {
  if (!Number.isFinite(likes) || likes <= 0) return 0;
  // Logarithmic curve up to +15 points (1 like ~ 1.5, 10 likes ~ 5.2, 100 likes ~ 10.0, 1000+ ~ 15.0)
  const val = (Math.log10(likes + 1) / Math.log10(1001)) * 15;
  return Math.min(15, Math.round(val * 10) / 10);
}

function calculateRecencyScore(updatedAt?: string | null): number {
  if (!updatedAt) return 0;
  const ms = Date.parse(updatedAt);
  if (Number.isNaN(ms)) return 0;
  const daysAgo = (Date.now() - ms) / (1000 * 60 * 60 * 24);
  if (daysAgo <= 30) return 10;
  if (daysAgo <= 180) return 5;
  if (daysAgo > 365) return -10;
  return 0;
}

function normalizeTitleForCompare(title: string): string {
  return (title || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function areFirst10Identical(a: string[], b: string[]): boolean {
  const normA = a.slice(0, 10).map(normalizeTitleForCompare).filter(Boolean);
  const normB = b.slice(0, 10).map(normalizeTitleForCompare).filter(Boolean);
  const len = Math.min(normA.length, normB.length);
  if (len < 5) return false;
  let exactMatches = 0;
  for (let i = 0; i < len; i++) {
    if (normA[i] === normB[i]) exactMatches++;
  }
  return exactMatches >= Math.min(10, len);
}

export function isAutoMappingExpired(mapping: BrandListRowMapping | null): boolean {
  if (!mapping) return true;
  if (mapping.selectionMode === 'manual') return false;
  if (mapping.expiresAt) {
    const expMs = Date.parse(mapping.expiresAt);
    if (!Number.isNaN(expMs)) {
      return Date.now() >= expMs;
    }
  }
  const confMs = Date.parse(mapping.configuredAt);
  if (!Number.isNaN(confMs)) {
    return Date.now() - confMs >= AUTO_SELECT_TTL_MS;
  }
  return true;
}

export function getBrandConfigForSearch(brandId: string): {
  brandName: string;
  primary: string;
  aliases: string[];
  allMatchTerms: string[];
} {
  const reg = BRANDS_REGISTRY[brandId];
  const preset = BRAND_SEARCH_ALIASES[brandId];
  const primary = preset?.primary || reg?.shortName || reg?.name || brandId;
  const brandName = reg?.name || (brandId === 'anime' ? 'Anime Catalog' : primary);
  const aliases = preset?.aliases || [];

  const termSet = new Set<string>([primary]);
  if (reg?.shortName && reg.shortName.length > 1) termSet.add(reg.shortName);
  for (const a of aliases) {
    if (a && a.trim()) termSet.add(a.trim());
  }
  return {
    brandName,
    primary,
    aliases,
    allMatchTerms: Array.from(termSet)
  };
}

export function buildAutoSelectQueries(
  brandId: string,
  mediaType: 'movie' | 'tv',
  rowType: 'popular' | 'top' | 'recent'
): string[] {
  const { primary, aliases } = getBrandConfigForSearch(brandId);
  const rowWord = rowType === 'popular' ? 'popular' : rowType === 'top' ? 'top' : 'recent';
  const mediaWord = brandId === 'anime' ? 'anime' : mediaType === 'tv' ? 'series' : 'movies';

  const queries: string[] = [];
  const pushUnique = (q: string) => {
    const clean = q.trim();
    if (!clean) return;
    if (!queries.some(x => x.toLowerCase() === clean.toLowerCase())) {
      queries.push(clean);
    }
  };

  // 1. "<brand> <rowType> <mediaType>"
  if (brandId === 'anime') {
    const animeRowPhrase =
      rowType === 'popular'
        ? 'popular anime'
        : rowType === 'top'
        ? 'top anime'
        : 'new anime';
    pushUnique(animeRowPhrase);
    if (rowType === 'recent') pushUnique('seasonal anime');
    pushUnique(`${rowWord} ${mediaWord} series`);
  } else {
    pushUnique(`${primary} ${rowWord} ${mediaWord}`);
  }

  // 2. "<brand> <mediaType>"
  pushUnique(`${primary} ${mediaWord}`);

  // 3. "<brand> originals", "<brand> catalog" (+ base brand name so broad lists like "SHOWTIME SHOWS" are returned)
  if (brandId !== 'anime') {
    pushUnique(`${primary} originals`);
    pushUnique(`${primary} catalog`);
  }
  pushUnique(primary);

  // 4. Company channels, studios & brand aliases
  for (const alias of aliases) {
    pushUnique(alias);
  }

  return queries;
}

interface ScoredCandidate {
  info: MdbListPublicListInfo;
  queryMatched: string;
  preScore: number;
  breakdown: MdbListScoreBreakdown;
}

class MdbListAutoSelectService {
  getLastAudit(
    brandId: string,
    mediaType: 'movie' | 'tv',
    rowType: 'popular' | 'top' | 'recent'
  ): AutoSelectAuditRecord | null {
    return auditRecords.get(`${brandId}:${mediaType}:${rowType}`) || null;
  }

  /**
   * Ensures a valid non-expired MDBList mapping exists for (brandId, mediaType, rowType),
   * running automated multi-query search + scoring + validation on first use or after 7-day expiry.
   */
  async ensureRowMapping(params: {
    brandId: string;
    mediaType: 'movie' | 'tv';
    rowType: 'popular' | 'top' | 'recent';
    forceAutoSelect?: boolean;
    excludeListIds?: number[];
  }): Promise<{
    mapping: BrandListRowMapping | null;
    audit: AutoSelectAuditRecord | null;
    error?: string;
  }> {
    const { brandId, mediaType, rowType, forceAutoSelect = false, excludeListIds = [] } = params;
    const key = `${brandId}:${mediaType}:${rowType}`;
    const existing = db.getBrandListRowConfig(brandId, mediaType, rowType);

    if (!forceAutoSelect && existing) {
      if (existing.selectionMode === 'manual') {
        return { mapping: existing, audit: auditRecords.get(key) || null };
      }
      if (!isAutoMappingExpired(existing) && !excludeListIds.includes(existing.listId || -1)) {
        return { mapping: existing, audit: auditRecords.get(key) || null };
      }
    }

    if (!mdblist.isConfigured()) {
      const { brandName } = getBrandConfigForSearch(brandId);
      return {
        mapping: existing && !forceAutoSelect ? existing : null,
        audit: null,
        error: `No good list found for ${brandName} yet (MDBLIST_API_KEY not configured)`
      };
    }

    return withBrandLock(brandId, async () => {
      // Re-check inside lock
      const current = db.getBrandListRowConfig(brandId, mediaType, rowType);
      if (!forceAutoSelect && current) {
        if (current.selectionMode === 'manual') {
          return { mapping: current, audit: auditRecords.get(key) || null };
        }
        if (!isAutoMappingExpired(current) && !excludeListIds.includes(current.listId || -1)) {
          return { mapping: current, audit: auditRecords.get(key) || null };
        }
      }

      if (!forceAutoSelect && excludeListIds.length === 0) {
        const neg = negativeCache.get(key);
        if (neg && Date.now() < neg.expiry) {
          return {
            mapping: null,
            audit: neg.audit,
            error: neg.audit.error
          };
        }
      }

      return this.runAutoSelectForRowLocked({
        brandId,
        mediaType,
        rowType,
        forceRefreshSearch: forceAutoSelect,
        excludeListIds: new Set(excludeListIds)
      });
    });
  }

  private async runAutoSelectForRowLocked(params: {
    brandId: string;
    mediaType: 'movie' | 'tv';
    rowType: 'popular' | 'top' | 'recent';
    forceRefreshSearch: boolean;
    excludeListIds: Set<number>;
  }): Promise<{
    mapping: BrandListRowMapping | null;
    audit: AutoSelectAuditRecord;
    error?: string;
  }> {
    const { brandId, mediaType, rowType, forceRefreshSearch, excludeListIds } = params;
    const key = `${brandId}:${mediaType}:${rowType}`;
    const { brandName, primary, aliases, allMatchTerms } = getBrandConfigForSearch(brandId);
    const targetKind = mediaType === 'tv' ? 'show' : 'movie';
    const wrongKind = mediaType === 'tv' ? 'movie' : 'show';

    const queries = buildAutoSelectQueries(brandId, mediaType, rowType);
    const candidateMap = new Map<number, { info: MdbListPublicListInfo; queryMatched: string }>();

    for (const q of queries) {
      try {
        const res = await mdblist.searchListsRaw(q, forceRefreshSearch);
        for (const list of res.lists) {
          if (!candidateMap.has(list.id)) {
            candidateMap.set(list.id, { info: list, queryMatched: q });
          }
        }
      } catch (err) {
        // If rate limited immediately propagate after check or stop extra searches
        if ((err as any)?.rateLimited) {
          console.warn(`[AutoSelect] MDBList rate limited while searching "${q}"`);
          break;
        }
      }
    }

    const rejectedCandidates: MdbListRejectedCandidate[] = [];
    const surviving: ScoredCandidate[] = [];

    for (const { info, queryMatched } of candidateMap.values()) {
      // 1. Wrong media type -> REJECT
      if (info.mediaType === wrongKind) {
        rejectedCandidates.push({
          listId: info.id,
          listName: info.name,
          userName: info.userName,
          mediaType: info.mediaType,
          items: info.items,
          likes: info.likes,
          score: -100,
          reason: `Wrong media type: ${info.mediaType} (expected ${targetKind})`,
          queryMatched
        });
        continue;
      }

      // 2. Under 15 items -> REJECT
      if (info.items < 15) {
        rejectedCandidates.push({
          listId: info.id,
          listName: info.name,
          userName: info.userName,
          mediaType: info.mediaType,
          items: info.items,
          likes: info.likes,
          score: -50,
          reason: `Too few items (${info.items} < 15 minimum)`,
          queryMatched
        });
        continue;
      }

      // 3. Brand match check (name +40, guard against wrong-brand noise)
      const nameHasBrand = matchesBrandOrAlias(info.name, allMatchTerms);
      const descHasBrand = matchesBrandOrAlias(`${info.description} ${info.slug}`, allMatchTerms);
      if (!nameHasBrand && !descHasBrand) {
        rejectedCandidates.push({
          listId: info.id,
          listName: info.name,
          userName: info.userName,
          mediaType: info.mediaType,
          items: info.items,
          likes: info.likes,
          score: -40,
          reason: `Does not match ${primary}${aliases.length ? ` or aliases (${aliases.slice(0, 4).join(', ')})` : ''}`,
          queryMatched
        });
        continue;
      }

      const brandMatch = nameHasBrand ? 40 : 0;
      const mediaTypeMatch = info.mediaType === targetKind ? 20 : 0; // 'mixed' gets 0
      const likesScore = calculateLikesScore(info.likes);
      const itemCountScore = info.items >= 30 && info.items <= 1000 ? 10 : 0;
      const intentMatch = matchesRowIntentInName(info.name, rowType) ? 5 : 0;
      const penalty = hasPenaltyKeywordsInName(info.name) ? -20 : 0;
      const preRecency = calculateRecencyScore(info.updatedAt);

      const preScore =
        Math.round((brandMatch + mediaTypeMatch + likesScore + itemCountScore + preRecency + intentMatch + penalty) * 10) /
        10;

      surviving.push({
        info,
        queryMatched,
        preScore,
        breakdown: {
          brandMatch,
          mediaTypeMatch,
          likesScore,
          itemCountScore,
          recencyScore: preRecency,
          intentMatch,
          penalty,
          total: preScore
        }
      });
    }

    // Sort highest preScore first
    surviving.sort((a, b) => b.preScore - a.preScore || b.info.likes - a.info.likes);

    // Enrich top 8 surviving candidates with /lists/{id} updated timestamp so recency scoring (+10 / +5 / -10) is exact
    const topForMeta = surviving.slice(0, 8);
    for (const cand of topForMeta) {
      if (!cand.info.updatedAt) {
        try {
          const meta = await mdblist.resolveListMetadata(String(cand.info.id), mediaType);
          cand.info.updatedAt = meta.updatedAt;
        } catch {
          // Keep null updatedAt
        }
      }
      const recencyScore = calculateRecencyScore(cand.info.updatedAt);
      const b = cand.breakdown;
      b.recencyScore = recencyScore;
      b.total =
        Math.round(
          (b.brandMatch + b.mediaTypeMatch + b.likesScore + b.itemCountScore + recencyScore + b.intentMatch + b.penalty) *
            10
        ) / 10;
    }

    // Re-sort all surviving candidates after updated recency scores
    surviving.sort((a, b) => b.breakdown.total - a.breakdown.total || b.info.likes - a.info.likes);

    // Gather sibling active rows (same brandId & mediaType) to check uniqueness & identical first-10 titles
    const allConfig = Object.values(db.getBrandListsConfig());
    const siblingMappings = allConfig.filter(
      m => m.brandId === brandId && m.mediaType === mediaType && m.rowType !== rowType
    );
    const siblingListIds = new Set<number>(
      siblingMappings.map(m => m.listId).filter((id): id is number => typeof id === 'number')
    );

    const siblingFirst10List: Array<{ rowType: string; titles: string[] }> = [];
    for (const sib of siblingMappings) {
      try {
        const res = await mdblist.fetchBrandListItems({
          mapping: sib,
          mediaType,
          rowType: sib.rowType,
          limit: 60,
          offset: 0,
          forceRefresh: false,
          dropUnresolvableWithoutImdb: brandId === 'anime',
          skipCinemetaArtFill: true
        });
        const first10 = res.validationStats?.first10Titles || res.items.slice(0, 10).map(i => i.title);
        if (first10.length > 0) {
          siblingFirst10List.push({ rowType: sib.rowType, titles: first10 });
        }
      } catch {
        // Ignore broken sibling fetch
      }
    }

    let winningCandidate: ScoredCandidate | null = null;
    let winningStats: NonNullable<Awaited<ReturnType<typeof mdblist.fetchBrandListItems>>['validationStats']> | null =
      null;

    // Validate top candidates in score order (up to 10 candidates)
    const validationQueue = surviving.slice(0, 10);
    for (let idx = 0; idx < surviving.length; idx++) {
      const cand = surviving[idx];
      if (excludeListIds.has(cand.info.id)) {
        rejectedCandidates.push({
          listId: cand.info.id,
          listName: cand.info.name,
          userName: cand.info.userName,
          mediaType: cand.info.mediaType,
          items: cand.info.items,
          likes: cand.info.likes,
          score: cand.breakdown.total,
          reason: 'Excluded after prior fetch failure',
          queryMatched: cand.queryMatched
        });
        continue;
      }

      if (siblingListIds.has(cand.info.id)) {
        rejectedCandidates.push({
          listId: cand.info.id,
          listName: cand.info.name,
          userName: cand.info.userName,
          mediaType: cand.info.mediaType,
          items: cand.info.items,
          likes: cand.info.likes,
          score: cand.breakdown.total,
          reason: `Already selected for another ${mediaType} row`,
          queryMatched: cand.queryMatched
        });
        continue;
      }

      if (idx >= validationQueue.length) break;

      const tempMapping: BrandListRowMapping = {
        brandId,
        mediaType,
        rowType,
        listIdentifier: cand.info.listIdentifier || String(cand.info.id),
        listId: cand.info.id,
        listName: cand.info.name,
        userName: cand.info.userName,
        slug: cand.info.slug,
        mediaKind: cand.info.mediaType,
        itemsCount: cand.info.items,
        likes: cand.info.likes,
        updatedAt: cand.info.updatedAt || undefined,
        configuredAt: new Date().toISOString(),
        selectionMode: 'auto'
      };

      try {
        const pageRes = await mdblist.fetchBrandListItems({
          mapping: tempMapping,
          mediaType,
          rowType,
          limit: 60,
          offset: 0,
          forceRefresh: forceRefreshSearch,
          dropUnresolvableWithoutImdb: brandId === 'anime',
          skipCinemetaArtFill: false
        });
        const stats = pageRes.validationStats;
        if (!stats || stats.rawFilteredCount < 15) {
          const cnt = stats?.rawFilteredCount ?? pageRes.items.length;
          rejectedCandidates.push({
            listId: cand.info.id,
            listName: cand.info.name,
            userName: cand.info.userName,
            mediaType: cand.info.mediaType,
            items: cand.info.items,
            likes: cand.info.likes,
            score: cand.breakdown.total,
            reason: `Only ${cnt} matching ${mediaType} items on page 1 (minimum 15)`,
            queryMatched: cand.queryMatched
          });
          continue;
        }

        if (stats.imdbRatio < 0.8) {
          const pct = Math.round(stats.imdbRatio * 100);
          rejectedCandidates.push({
            listId: cand.info.id,
            listName: cand.info.name,
            userName: cand.info.userName,
            mediaType: cand.info.mediaType,
            items: cand.info.items,
            likes: cand.info.likes,
            score: cand.breakdown.total,
            reason: `IMDb ID coverage ${pct}% (${stats.imdbCount}/${stats.rawFilteredCount}, required >= 80%)`,
            queryMatched: cand.queryMatched
          });
          continue;
        }

        if (stats.duplicateCount > 0) {
          rejectedCandidates.push({
            listId: cand.info.id,
            listName: cand.info.name,
            userName: cand.info.userName,
            mediaType: cand.info.mediaType,
            items: cand.info.items,
            likes: cand.info.likes,
            score: cand.breakdown.total,
            reason: `Contains duplicate entries (${stats.duplicateSample || stats.duplicateCount})`,
            queryMatched: cand.queryMatched
          });
          continue;
        }

        const matchedSibling = siblingFirst10List.find(s => areFirst10Identical(stats.first10Titles, s.titles));
        if (matchedSibling) {
          rejectedCandidates.push({
            listId: cand.info.id,
            listName: cand.info.name,
            userName: cand.info.userName,
            mediaType: cand.info.mediaType,
            items: cand.info.items,
            likes: cand.info.likes,
            score: cand.breakdown.total,
            reason: `First 10 titles identical to ${matchedSibling.rowType} ${mediaType} row`,
            queryMatched: cand.queryMatched
          });
          continue;
        }

        winningCandidate = cand;
        winningStats = stats;
        break;
      } catch (err: any) {
        rejectedCandidates.push({
          listId: cand.info.id,
          listName: cand.info.name,
          userName: cand.info.userName,
          mediaType: cand.info.mediaType,
          items: cand.info.items,
          likes: cand.info.likes,
          score: cand.breakdown.total,
          reason: err?.message || 'Validation page fetch failed',
          queryMatched: cand.queryMatched
        });
        if (err?.rateLimited) break;
      }
    }

    // Keep highest-scored / informative rejected candidates sorted cleanly
    const sortedRejected = rejectedCandidates
      .sort((a, b) => b.score - a.score || b.likes - a.likes)
      .slice(0, 12);

    const nowIso = new Date().toISOString();

    if (!winningCandidate || !winningStats) {
      db.deleteBrandListRowConfig(brandId, mediaType, rowType);
      const errMsg = `No good list found for ${brandName} yet`;
      const audit: AutoSelectAuditRecord = {
        brandId,
        brandName,
        mediaType,
        rowType,
        queriesExecuted: queries,
        candidateCount: candidateMap.size,
        selectedMapping: null,
        rejectedCandidates: sortedRejected,
        error: errMsg,
        checkedAt: nowIso
      };
      auditRecords.set(key, audit);
      negativeCache.set(key, { expiry: Date.now() + 15 * 60 * 1000, audit });
      return { mapping: null, audit, error: errMsg };
    }

    negativeCache.delete(key);

    const b = winningCandidate.breakdown;
    const imdbPct = Math.round(winningStats.imdbRatio * 100);
    const parts = [
      b.brandMatch ? `Brand +${b.brandMatch}` : null,
      b.mediaTypeMatch ? `Type +${b.mediaTypeMatch}` : null,
      b.likesScore ? `Likes +${b.likesScore}` : null,
      b.itemCountScore ? `Items +${b.itemCountScore}` : null,
      b.recencyScore ? `Updated ${b.recencyScore > 0 ? '+' : ''}${b.recencyScore}` : null,
      b.intentMatch ? `Intent +${b.intentMatch}` : null,
      b.penalty ? `Penalty ${b.penalty}` : null
    ].filter(Boolean);

    const reasonText = `Score ${b.total} (${parts.join(', ')}) · ${imdbPct}% IMDb, 0 dupes, sort: ${winningStats.appliedSort}`;

    const savedMapping = db.setBrandListRowConfig({
      brandId,
      mediaType,
      rowType,
      listIdentifier: winningCandidate.info.listIdentifier || String(winningCandidate.info.id),
      listId: winningCandidate.info.id,
      listName: winningCandidate.info.name,
      userName: winningCandidate.info.userName,
      slug: winningCandidate.info.slug,
      mediaKind: winningCandidate.info.mediaType,
      itemsCount: winningCandidate.info.items,
      likes: winningCandidate.info.likes,
      updatedAt: winningCandidate.info.updatedAt || undefined,
      configuredAt: nowIso,
      selectionMode: 'auto',
      score: b.total,
      scoreBreakdown: b,
      reason: reasonText,
      rejectedCandidates: sortedRejected,
      expiresAt: new Date(Date.now() + AUTO_SELECT_TTL_MS).toISOString()
    });

    const audit: AutoSelectAuditRecord = {
      brandId,
      brandName,
      mediaType,
      rowType,
      queriesExecuted: queries,
      candidateCount: candidateMap.size,
      selectedMapping: savedMapping,
      rejectedCandidates: sortedRejected,
      checkedAt: nowIso
    };
    auditRecords.set(key, audit);
    return { mapping: savedMapping, audit };
  }

  /**
   * Re-runs auto-selection for a full brand (all 6 rows for standard brands, or 3 TV rows for Anime)
   * or specific row. Preserves manual overrides unless resetManual is true.
   */
  async rerunAutoSelectBrand(
    brandId: string,
    opts?: { resetManual?: boolean; mediaTypes?: Array<'movie' | 'tv'> }
  ): Promise<AutoSelectAuditRecord[]> {
    const resetManual = opts?.resetManual ?? false;
    const rows: Array<{ mediaType: 'movie' | 'tv'; rowType: 'popular' | 'top' | 'recent' }> =
      brandId === 'anime'
        ? [
            { mediaType: 'tv', rowType: 'popular' },
            { mediaType: 'tv', rowType: 'top' },
            { mediaType: 'tv', rowType: 'recent' }
          ]
        : [
            { mediaType: 'movie', rowType: 'popular' },
            { mediaType: 'movie', rowType: 'top' },
            { mediaType: 'movie', rowType: 'recent' },
            { mediaType: 'tv', rowType: 'popular' },
            { mediaType: 'tv', rowType: 'top' },
            { mediaType: 'tv', rowType: 'recent' }
          ];

    const filteredRows = opts?.mediaTypes
      ? rows.filter(r => opts.mediaTypes!.includes(r.mediaType))
      : rows;

    // Clear existing non-manual rows (or all rows if resetManual) BEFORE sequentially selecting
    // so cross-row first-10 uniqueness compares against fresh selections cleanly.
    for (const r of filteredRows) {
      const existing = db.getBrandListRowConfig(brandId, r.mediaType, r.rowType);
      if (existing && (resetManual || existing.selectionMode !== 'manual')) {
        db.deleteBrandListRowConfig(brandId, r.mediaType, r.rowType);
      }
      negativeCache.delete(`${brandId}:${r.mediaType}:${r.rowType}`);
    }

    const audits: AutoSelectAuditRecord[] = [];
    for (const r of filteredRows) {
      const existing = db.getBrandListRowConfig(brandId, r.mediaType, r.rowType);
      if (existing && existing.selectionMode === 'manual' && !resetManual) {
        const { brandName } = getBrandConfigForSearch(brandId);
        audits.push({
          brandId,
          brandName,
          mediaType: r.mediaType,
          rowType: r.rowType,
          queriesExecuted: [],
          candidateCount: 0,
          selectedMapping: existing,
          rejectedCandidates: existing.rejectedCandidates || [],
          checkedAt: new Date().toISOString()
        });
        continue;
      }

      const res = await this.ensureRowMapping({
        brandId,
        mediaType: r.mediaType,
        rowType: r.rowType,
        forceAutoSelect: true
      });
      if (res.audit) audits.push(res.audit);
    }

    return audits;
  }
}

export const mdblistAutoSelect = new MdbListAutoSelectService();
