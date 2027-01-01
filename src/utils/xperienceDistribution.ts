export interface EnrichedXperienceSource {
  addonId: string;
  type: 'movie' | 'series';
  catalogId: string;
  genre?: string | null;
  displayName: string;
  supportsSkip: boolean;
  requiresGenre: boolean;
  genres: string[];
  order: number;
  provider?: string;
  customCollectionId?: string;
  customFolderId?: string;
  customSourceId?: string;
  rawCatalogId?: string;
}

export interface EnrichedXperienceFolder {
  id: string;
  slug: string;
  title: string;
  description?: string;
  hideTitle: boolean;
  enabled?: boolean;
  hidden?: boolean;
  coverImageUrl: string;
  coverEmoji: string | null;
  heroBackdropUrl: string;
  titleLogoUrl: string;
  tileShape: string;
  order: number;
  movieCount: number;
  seriesCount: number;
  sources: EnrichedXperienceSource[];
}

export interface EnrichedXperienceGroup {
  id: string;
  slug: string;
  title: string;
  description?: string;
  pinToTop: boolean;
  enabled?: boolean;
  hidden?: boolean;
  showInHome?: boolean;
  discoverOnly?: boolean;
  focusGlowEnabled: boolean;
  viewMode: string;
  showAllTab: boolean;
  backdropImageUrl: string;
  order: number;
  folderCount: number;
  sourceCount: number;
  movieSourceCount: number;
  seriesSourceCount: number;
  folders: EnrichedXperienceFolder[];
}

export const DISCOVERY_ROOT_GROUP_SLUGS = [
  'spotlight',
  'discover',
  'streaming-services',
  'genres',
  'themes-and-subgenres',
  'settings-and-worlds',
  'horror-vault',
  'studios',
  'networks',
  'world',
  'themes',
  'awards',
  'canon-and-best-of',
  'directors',
  'actors',
  'film-collections',
  'tv-collections',
  'decades',
  'runtime',
  'kids',
  'anime',
  'anime-franchises'
] as const;

/**
 * Selects Home root groups directly from the live Xperience configuration
 * (no hardcoded Home group list): respects enabled/hidden/showInHome/discoverOnly flags
 * and preserves exact Xperience order with pinToTop groups placed first.
 */
export function selectHomeRootGroups(groups: EnrichedXperienceGroup[]): EnrichedXperienceGroup[] {
  const eligible = groups
    .filter(
      g => g.enabled !== false && !g.hidden && g.showInHome !== false && !g.discoverOnly
    )
    .sort((a, b) => a.order - b.order);

  const pinned = eligible.filter(g => g.pinToTop);
  const rest = eligible.filter(g => !g.pinToTop);
  return [...pinned, ...rest];
}

export function selectDiscoveryRootGroups(groups: EnrichedXperienceGroup[]): EnrichedXperienceGroup[] {
  const visible = groups.filter(g => g.enabled !== false && !g.hidden);
  const bySlug = new Map(visible.map(g => [g.slug.toLowerCase(), g]));
  const ordered: EnrichedXperienceGroup[] = [];
  const included = new Set<string>();

  for (const slug of DISCOVERY_ROOT_GROUP_SLUGS) {
    const match = bySlug.get(slug);
    if (match) {
      ordered.push(match);
      included.add(match.id);
    }
  }

  for (const g of visible) {
    if (!included.has(g.id) && (g.discoverOnly || g.showInHome === false)) {
      ordered.push(g);
      included.add(g.id);
    }
  }

  for (const g of visible) {
    if (!included.has(g.id)) {
      ordered.push(g);
    }
  }

  return ordered;
}
