export interface BingecatCatalogLike {
  id: string;
  type?: string;
  addonId?: string;
  name?: string;
  originalName?: string;
  manifestOrder?: number;
}

export const BINGECAT_ADDON_ID_CONST = 'community.bingecat.assistant';

export const PROMOTED_HOME_COLLECTION_SLUGS = [
  'spotlight',
  'streaming-services',
  'discover',
  'genres',
  'anime',
  'moods-and-vibes'
] as const;

/**
 * Matches Bingecat "Because you watched..." personalized seed catalogs.
 */
export function isBecauseYouWatchedCatalog(c: BingecatCatalogLike): boolean {
  const id = String(c?.id || '').trim();
  const name = String(c?.name || c?.originalName || '').trim();
  const isBingecat = c?.addonId === BINGECAT_ADDON_ID_CONST || /^aicat_/i.test(id);
  if (!isBingecat) return false;
  return /^aicat_because_watched_/i.test(id) || /^because\s+you\s+watched\b/i.test(name);
}

/**
 * Identifies AI recommendation catalogs that belong in "For You" rather than the main Home screen.
 * Keeps general weekly charts (Trending Weekly, Top Watched Movies of The Week, Top 10 Anime of the Week)
 * on Home while moving AI Recommendations, "Latest movies/series for you", themed "aicat_list_for_you_*",
 * and "Because you watched..." catalogs into For You.
 */
export function isAiRecommendationCatalog(c: BingecatCatalogLike): boolean {
  const id = String(c?.id || '').trim().toLowerCase();
  const name = String(c?.name || c?.originalName || '').trim();
  const isBingecat = c?.addonId === BINGECAT_ADDON_ID_CONST || id.startsWith('aicat_');

  if (id.startsWith('aicat_because_watched_')) return true;
  if (id.startsWith('aicat_list_')) return true;
  if (
    /\b(ai\s+recommendations?|because\s+you\s+watched|recommended\s+for\s+you|latest\s+(movies|series)\s+for\s+you)\b/i.test(
      name
    )
  ) {
    return true;
  }
  if (isBingecat && !id.startsWith('aicat_streamservice_') && /\bfor\s+you\b/i.test(name)) {
    return true;
  }
  return false;
}

/**
 * Sort priority for AI recommendation catalogs inside For You:
 * 0 = Because you watched...
 * 1 = Core AI Recommendations
 * 2 = Latest movies / series for you
 * 3 = Themed For You collections (Action Thrillers, Sci-Fi, Mystery, etc.)
 */
export function getBingecatForYouSortOrder(c: BingecatCatalogLike): number {
  if (isBecauseYouWatchedCatalog(c)) return 0;
  const name = String(c?.name || c?.originalName || '').trim().toLowerCase();
  if (name === 'ai recommendations' || /^aicat_list_28425[67]$/i.test(String(c?.id || ''))) {
    return 1;
  }
  if (/^latest\s+(movies|series)\s+for\s+you$/i.test(name)) {
    return 2;
  }
  return 3;
}

/**
 * Disambiguates generic For You catalog names when Movie & Series variants share a title.
 */
export function formatForYouCatalogTitle(
  catalog: BingecatCatalogLike,
  siblings?: BingecatCatalogLike[]
): string {
  const rawName = String(catalog?.name || catalog?.originalName || catalog?.id || '').trim();
  const mediaSuffix =
    catalog?.type === 'series' ? 'Series' : catalog?.type === 'movie' ? 'Movies' : '';
  if (!mediaSuffix) return rawName;

  if (/\b(movies?|series|tv|shows?|anime)\b/i.test(rawName)) {
    return rawName;
  }

  const normalized = rawName.toLowerCase();
  const hasDifferentTypeSibling = Array.isArray(siblings)
    ? siblings.some(
        other =>
          other &&
          String(other.name || other.originalName || '').trim().toLowerCase() === normalized &&
          other.type &&
          other.type !== catalog.type
      )
    : /^(ai\s+recommendations?|great\s+documentaries|remarkable\s+lives)$/i.test(rawName);

  return hasDifferentTypeSibling ? `${rawName} — ${mediaSuffix}` : rawName;
}
