import type { TrailerRecapInfo } from '../types/index.js';

export const ADDONS_UPDATED_EVENT = 'pineapple-addons-updated';
const YOUTUBE_KEY_RE = /^[A-Za-z0-9_-]{11}$/;

/**
 * Normalizes, deduplicates, and orders addon-provided season recaps
 * with the most recent prior season recap first.
 */
export function normalizeSeasonRecaps(
  recaps?: TrailerRecapInfo[] | null,
  primaryRecap?: TrailerRecapInfo | null
): TrailerRecapInfo[] {
  const candidates: TrailerRecapInfo[] = [];
  if (Array.isArray(recaps)) {
    for (const item of recaps) {
      if (item) candidates.push(item);
    }
  }
  if (primaryRecap) {
    candidates.push(primaryRecap);
  }

  const seenKeys = new Set<string>();
  const valid: TrailerRecapInfo[] = [];

  for (const item of candidates) {
    const key = typeof item.key === 'string' ? item.key.trim() : '';
    if (!YOUTUBE_KEY_RE.test(key)) continue;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    valid.push({
      ...item,
      key,
      name: String(item.name || '').trim() || formatSeasonRecapLabel(item),
      site: item.site || 'YouTube',
      type: 'Recap',
    });
  }

  return valid.sort((a, b) => {
    const sa = typeof a.recapSeasonNumber === 'number' ? a.recapSeasonNumber : -1;
    const sb = typeof b.recapSeasonNumber === 'number' ? b.recapSeasonNumber : -1;
    if (sa !== sb) return sb - sa;
    return 0;
  });
}

/**
 * Formats a concise chip/button label for a recap (e.g. "S3 Recap").
 */
export function formatSeasonRecapLabel(recap?: Pick<TrailerRecapInfo, 'recapSeasonNumber'> | null): string {
  if (
    recap &&
    typeof recap.recapSeasonNumber === 'number' &&
    Number.isInteger(recap.recapSeasonNumber) &&
    recap.recapSeasonNumber >= 0
  ) {
    return recap.recapSeasonNumber === 0 ? 'Specials Recap' : `S${recap.recapSeasonNumber} Recap`;
  }
  return 'Season Recap';
}

/**
 * Formats a descriptive title badge for the inline video player header.
 */
export function formatSeasonRecapBadge(recap?: Pick<TrailerRecapInfo, 'recapSeasonNumber'> | null): string {
  if (
    recap &&
    typeof recap.recapSeasonNumber === 'number' &&
    Number.isInteger(recap.recapSeasonNumber) &&
    recap.recapSeasonNumber >= 0
  ) {
    return recap.recapSeasonNumber === 0
      ? 'Specials Recap'
      : `Season ${recap.recapSeasonNumber} Recap`;
  }
  return 'Season Recap';
}
