import fs from 'fs';
import path from 'path';
import { NormalizedMediaStub } from './types.js';

export interface VerifiedEssentialRecord {
  verifiedAt: string;
  eventId: string;
  eventTitle: string;
  franchiseName?: string;
  allowedIds: string[];
  rejectedIds: string[];
  reason: string;
}

const VERIFIED_CACHE_PATH = path.resolve(process.cwd(), 'data', 'verified_essentials_cache.json');

// In-memory cache loaded from disk for O(1) synchronous lookups
let memoryVerifiedCache: Record<string, VerifiedEssentialRecord> | null = null;

function loadVerifiedCache(): Record<string, VerifiedEssentialRecord> {
  if (memoryVerifiedCache) return memoryVerifiedCache;
  try {
    if (fs.existsSync(VERIFIED_CACHE_PATH)) {
      const raw = fs.readFileSync(VERIFIED_CACHE_PATH, 'utf-8');
      memoryVerifiedCache = JSON.parse(raw);
      return memoryVerifiedCache || {};
    }
  } catch (err) {
    console.warn('[EssentialsVerifier] Failed reading disk cache:', err);
  }
  memoryVerifiedCache = {};
  return memoryVerifiedCache;
}

function saveVerifiedRecord(record: VerifiedEssentialRecord) {
  try {
    const cache = loadVerifiedCache();
    cache[record.eventId] = record;
    memoryVerifiedCache = cache;
    const dir = path.dirname(VERIFIED_CACHE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(VERIFIED_CACHE_PATH, JSON.stringify(cache, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[EssentialsVerifier] Failed saving disk cache:', err);
  }
}

/**
 * Deterministic canon filter for known core franchises.
 * Ensures core collection parts are never accidentally stripped even offline.
 */
function deterministicCanonFilter(
  eventTitle: string,
  franchiseName: string | undefined,
  candidates: NormalizedMediaStub[],
  isAnimated?: boolean
): { allowed: NormalizedMediaStub[]; allowedIds: string[]; rejectedIds: string[] } {
  const normTitle = (eventTitle || '').toLowerCase();
  const normFranchise = (franchiseName || '').toLowerCase();

  const isDune = normTitle.includes('dune') || normFranchise.includes('dune') || normTitle.includes('arrakis');
  const isAvengers = normTitle.includes('avengers') || normTitle.includes('doomsday') || normTitle.includes('secret wars');
  const isAngryBirds = normTitle.includes('angry birds');
  const isSonic = normTitle.includes('sonic');
  const isJumanji = normTitle.includes('jumanji');
  const isSpiderMan = normTitle.includes('spider-man') || normTitle.includes('spider-verse');
  const isKnightfall = normTitle.includes('knightfall') || normFranchise.includes('knightfall');

  const allowed: NormalizedMediaStub[] = [];
  const allowedIds: string[] = [];
  const rejectedIds: string[] = [];

  for (const c of candidates) {
    const cTitle = (c.title || '').toLowerCase();
    const cOverview = (c.overview || '').toLowerCase();

    // Core collection parts from TMDB collection endpoint always pass
    if ((c as any).isCoreCollection) {
      allowed.push(c);
      allowedIds.push(c.id);
      continue;
    }

    if (isDune) {
      if (
        cTitle.includes('dune') ||
        cTitle.includes('arrakis') ||
        cOverview.includes('atreides') ||
        cOverview.includes('harkonnen') ||
        cOverview.includes('bene gesserit') ||
        cOverview.includes('fremen') ||
        cTitle.includes('jodorowsky')
      ) {
        allowed.push(c);
        allowedIds.push(c.id);
      } else {
        rejectedIds.push(c.id);
      }
      continue;
    }

    if (isAngryBirds) {
      if (cTitle.includes('angry bird')) {
        allowed.push(c);
        allowedIds.push(c.id);
      } else {
        rejectedIds.push(c.id);
      }
      continue;
    }

    if (isSonic) {
      if (cTitle.includes('sonic') || cTitle.includes('knuckles') || cOverview.includes('hedgehog')) {
        allowed.push(c);
        allowedIds.push(c.id);
      } else {
        rejectedIds.push(c.id);
      }
      continue;
    }

    if (isJumanji) {
      if (cTitle.includes('jumanji') || cTitle.includes('zathura')) {
        allowed.push(c);
        allowedIds.push(c.id);
      } else {
        rejectedIds.push(c.id);
      }
      continue;
    }

    if (isSpiderMan) {
      if (cTitle.includes('spider-') || cTitle.includes('spider-verse') || cTitle.includes('spider man')) {
        allowed.push(c);
        allowedIds.push(c.id);
      } else {
        rejectedIds.push(c.id);
      }
      continue;
    }

    if (isAvengers) {
      // Reject cross-universe comic noise (like DC, Watchmen, Superman, etc.)
      const isDc = /(superman|batman|watchmen|wonder woman|aquaman|flash|joker|suicide squad|sandman|justice league|dark knight)/i.test(cTitle);
      if (isDc) {
        rejectedIds.push(c.id);
        continue;
      }
      allowed.push(c);
      allowedIds.push(c.id);
      continue;
    }

    // Specific animated/sub-franchise continuity (e.g., Batman: Knightfall)
    if (isKnightfall) {
      if (cTitle.includes('knightfall')) {
        allowed.push(c);
        allowedIds.push(c.id);
      } else {
        rejectedIds.push(c.id);
      }
      continue;
    }

    // Check if event is specifically Batman / DC
    const isBatmanEvent = normTitle.includes('batman') || normFranchise.includes('batman') || normTitle.includes('dark knight');
    const isSupermanEvent = normTitle.includes('superman') || normFranchise.includes('superman');
    if (isBatmanEvent) {
      const isCrossUniverse = /(superman|avengers|marvel|spider-man|thor|iron man|captain america|guardians of the galaxy|arrow|flash|aquaman|wonder woman|shazam|peacemaker|creature commandos|sandman|watchmen|suicide squad)/i.test(cTitle);
      if (isCrossUniverse) {
        rejectedIds.push(c.id);
        continue;
      }
      if (isAnimated && /(batman begins|dark knight rises|the dark knight|dawn of justice|justice league|joker|the batman|the penguin|gotham)/i.test(cTitle)) {
        rejectedIds.push(c.id);
        continue;
      }
    }
    if (isSupermanEvent) {
      const isCrossUniverse = /(batman|avengers|marvel|spider-man|thor|iron man|captain america|guardians of the galaxy)/i.test(cTitle);
      if (isCrossUniverse) {
        rejectedIds.push(c.id);
        continue;
      }
    }

    // Default: If candidate title contains the event's primary name or franchise name
    const mainStem = eventTitle.split(/[:\-\–]/)[0].trim().toLowerCase();
    if (mainStem.length >= 4 && cTitle.includes(mainStem)) {
      allowed.push(c);
      allowedIds.push(c.id);
    } else if (normFranchise.length >= 4 && cTitle.includes(normFranchise.replace(/collection|franchise|universe/gi, '').trim())) {
      allowed.push(c);
      allowedIds.push(c.id);
    } else {
      // Drop completely unrelated titles
      rejectedIds.push(c.id);
    }
  }

  return { allowed, allowedIds, rejectedIds };
}

/**
 * Verifies an entertainment event's essential watchlist using Groq AI.
 * Runs EXACTLY ONCE per event, saving the result into persistent disk storage.
 */
export async function verifyEssentialWatchlistWithGemini(params: {
  eventId: string;
  eventTitle: string;
  franchiseName?: string;
  category?: string;
  overview?: string;
  isAnimated?: boolean;
  candidates: NormalizedMediaStub[];
  forceReverify?: boolean;
}): Promise<NormalizedMediaStub[]> {
  const { eventId, eventTitle, franchiseName, category, overview, isAnimated, candidates, forceReverify } = params;

  if (!candidates || candidates.length === 0) return [];

  // Awards ceremonies already have strict eligibility contender filters
  if (category === 'awards') {
    return candidates;
  }

  // 1. Check persistent disk cache — VERIFY ONLY ONE TIME!
  const cache = loadVerifiedCache();
  const existing = cache[eventId];
  if (existing && !forceReverify && Array.isArray(existing.allowedIds)) {
    const allowedSet = new Set(existing.allowedIds);
    const isAvengersEvent = /avengers|doomsday|secret wars/i.test(eventTitle || '');
    // Guarantee core collection & X-Men/MCU canon items are never excluded by an earlier cache
    for (const c of candidates) {
      if ((c as any).isCoreCollection || (c as any).isCanonFranchisePart || isAvengersEvent) {
        allowedSet.add(c.id);
      }
    }
    const verifiedItems = candidates.filter(c => allowedSet.has(c.id));
    if (verifiedItems.length > 0) {
      return verifiedItems;
    }
  }

  // 2. Deterministic continuity & collection verification
  const deterministic = deterministicCanonFilter(eventTitle, franchiseName, candidates, isAnimated);
  saveVerifiedRecord({
    verifiedAt: new Date().toISOString(),
    eventId,
    eventTitle,
    franchiseName,
    allowedIds: deterministic.allowedIds,
    rejectedIds: deterministic.rejectedIds,
    reason: 'Deterministic franchise & collection verification'
  });

  return deterministic.allowed.length > 0 ? deterministic.allowed : candidates.filter(c => (c as any).isCoreCollection);
}
