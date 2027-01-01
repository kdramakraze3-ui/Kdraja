import { NormalizedMediaStub } from './index.js';
import { SortOption } from '../utils/catalogSort.js';
import { isAiRecommendationCatalog } from '../../shared/bingecatUtils.js';

export type RowCardStyle =
  | 'landscape'
  | 'poster'
  | 'cinematic'
  | 'compact'
  | 'grid'
  | 'spotlight';

export type RowDensity = 'compact' | 'comfortable' | 'spacious';

export type HeroMode = 'auto' | 'fixed';

export type HeroSourceType = 'manual' | 'catalog' | 'mixed';

export interface HeroCatalogSourceRef {
  type: 'movie' | 'series';
  catalogId: string;
  displayName: string;
  groupSlug?: string;
  groupTitle?: string;
  folderSlug?: string;
  folderTitle?: string;
  genre?: string | null;
}

export interface HeroSlideItem {
  id: string;
  enabled: boolean;
  customBackdropUrl?: string;
  customLabel?: string;
  media: NormalizedMediaStub;
}

export interface HeroFilterConfig {
  mediaType: 'all' | 'movie' | 'series';
  sort: SortOption;
  genre: string;
  searchQuery: string;
}

export const DEFAULT_HERO_FILTER: HeroFilterConfig = {
  mediaType: 'all',
  sort: 'default',
  genre: 'all',
  searchQuery: ''
};

export function countActiveHeroFilters(filter?: Partial<HeroFilterConfig> | null): number {
  if (!filter) return 0;
  return (
    (filter.mediaType && filter.mediaType !== 'all' ? 1 : 0) +
    (filter.sort && filter.sort !== 'default' ? 1 : 0) +
    (filter.genre && filter.genre !== 'all' ? 1 : 0) +
    (filter.searchQuery && filter.searchQuery.trim() ? 1 : 0)
  );
}

export interface HeroConfig {
  visible: boolean;
  mode: HeroMode;
  rotationSeconds: number;
  sourceType: HeroSourceType;
  sourceCatalog?: HeroCatalogSourceRef | null;
  sourceCatalogs?: HeroCatalogSourceRef[];
  fixedSlideId?: string;
  slides: HeroSlideItem[];
  customTitle?: string;
  customDescription?: string;
  filter?: HeroFilterConfig;
}

export type RowKind =
  | 'continue-watching'
  | 'event-hub'
  | 'my-list'
  | 'recently-watched'
  | 'watch-next'
  | 'upcoming'
  | 'folder-group'
  | 'xperience-catalog'
  | 'recommendations';

export interface RowConfig {
  id: string;
  kind: RowKind;
  enabled: boolean;
  pinned: boolean;
  featured: boolean;
  displayTitle: string;
  subtitle?: string;
  cardStyle: RowCardStyle;
  visibleCount: number;
  density: RowDensity;
  /** Used when kind === 'folder-group' */
  groupId?: string;
  groupSlug?: string;
  folderSlug?: string;
  /** Used when kind === 'xperience-catalog' */
  catalogSource?: {
    type: 'movie' | 'series';
    catalogId: string;
    genre?: string | null;
    originalName: string;
    groupSlug?: string;
    folderSlug?: string;
  };
}

export interface PageLayoutConfig {
  scopeKey: string;
  hero: HeroConfig;
  rows: RowConfig[];
  sourceSignature?: string;
  updatedAt: string;
}

export const ROW_CARD_STYLE_OPTIONS: Array<{
  value: RowCardStyle;
  label: string;
  description: string;
}> = [
  { value: 'landscape', label: 'Standard Landscape', description: '16:9 widescreen carousel' },
  { value: 'poster', label: 'Movie Poster Cards', description: '2:3 classic vertical posters' },
  { value: 'cinematic', label: 'Large Cinematic', description: 'Wide high-impact 16:9 cards' },
  { value: 'compact', label: 'Compact Row', description: 'Tight horizontal density' },
  { value: 'grid', label: 'Grid Layout', description: 'Multi-column wrap grid' },
  { value: 'spotlight', label: 'Featured Spotlight', description: 'Lead showcase + horizontal strip' }
];

export const ROW_DENSITY_OPTIONS: Array<{ value: RowDensity; label: string }> = [
  { value: 'compact', label: 'Compact' },
  { value: 'comfortable', label: 'Comfortable' },
  { value: 'spacious', label: 'Spacious' }
];

export const ROW_VISIBLE_COUNT_OPTIONS = [8, 12, 16, 20, 30, 40] as const;

export function createDefaultHeroConfig(overrides?: Partial<HeroConfig>): HeroConfig {
  return {
    visible: true,
    mode: 'auto',
    rotationSeconds: 7,
    sourceType: 'mixed',
    sourceCatalog: null,
    fixedSlideId: undefined,
    slides: [],
    customTitle: undefined,
    customDescription: undefined,
    ...overrides
  };
}

export function normalizePageLayoutConfig(
  raw: Partial<PageLayoutConfig> | null | undefined,
  fallback: PageLayoutConfig
): PageLayoutConfig {
  if (!raw || typeof raw !== 'object') return fallback;

  const rawHero = (raw.hero || {}) as Partial<HeroConfig>;
  const hero: HeroConfig = {
    visible: rawHero.visible !== false,
    mode: rawHero.mode === 'fixed' ? 'fixed' : 'auto',
    rotationSeconds:
      typeof rawHero.rotationSeconds === 'number' &&
      rawHero.rotationSeconds >= 3 &&
      rawHero.rotationSeconds <= 30
        ? Math.round(rawHero.rotationSeconds)
        : fallback.hero.rotationSeconds,
    sourceType:
      rawHero.sourceType === 'manual' ||
      rawHero.sourceType === 'catalog' ||
      rawHero.sourceType === 'mixed'
        ? rawHero.sourceType
        : fallback.hero.sourceType,
    sourceCatalog:
      rawHero.sourceCatalog &&
      typeof rawHero.sourceCatalog.catalogId === 'string' &&
      (rawHero.sourceCatalog.type === 'movie' || rawHero.sourceCatalog.type === 'series')
        ? rawHero.sourceCatalog
        : fallback.hero.sourceCatalog ?? null,
    sourceCatalogs: Array.isArray(rawHero.sourceCatalogs)
      ? rawHero.sourceCatalogs.filter(
          (c): c is HeroCatalogSourceRef =>
            Boolean(
              c &&
                typeof c.catalogId === 'string' &&
                (c.type === 'movie' || c.type === 'series')
            )
        )
      : fallback.hero.sourceCatalogs,
    fixedSlideId:
      typeof rawHero.fixedSlideId === 'string' ? rawHero.fixedSlideId : fallback.hero.fixedSlideId,
    slides: Array.isArray(rawHero.slides)
      ? rawHero.slides
          .filter(
            (s): s is HeroSlideItem =>
              Boolean(s && typeof s.id === 'string' && s.media && typeof s.media.id === 'string' && typeof s.media.title === 'string')
          )
          .map(s => ({
            id: s.id,
            enabled: s.enabled !== false,
            customBackdropUrl:
              typeof s.customBackdropUrl === 'string' && s.customBackdropUrl.trim()
                ? s.customBackdropUrl.trim()
                : undefined,
            customLabel:
              typeof s.customLabel === 'string' && s.customLabel.trim()
                ? s.customLabel.trim()
                : undefined,
            media: s.media
          }))
      : fallback.hero.slides,
    customTitle:
      typeof rawHero.customTitle === 'string' && rawHero.customTitle.trim()
        ? rawHero.customTitle.trim()
        : undefined,
    customDescription:
      typeof rawHero.customDescription === 'string' && rawHero.customDescription.trim()
        ? rawHero.customDescription.trim()
        : undefined
  };

  const validStyles = new Set<RowCardStyle>([
    'landscape',
    'poster',
    'cinematic',
    'compact',
    'grid',
    'spotlight'
  ]);
  const validDensities = new Set<RowDensity>(['compact', 'comfortable', 'spacious']);
  const validKinds = new Set<RowKind>([
    'continue-watching',
    'event-hub',
    'my-list',
    'recently-watched',
    'watch-next',
    'upcoming',
    'folder-group',
    'xperience-catalog',
    'recommendations'
  ]);

  const rows: RowConfig[] = Array.isArray(raw.rows)
    ? raw.rows
        .filter((r): r is RowConfig => Boolean(r && typeof r.id === 'string' && validKinds.has(r.kind)))
        .map(r => ({
          id: r.id,
          kind: r.kind,
          enabled: r.enabled !== false,
          pinned: Boolean(r.pinned),
          featured: Boolean(r.featured),
          displayTitle: String(r.displayTitle || 'Untitled Row'),
          subtitle: typeof r.subtitle === 'string' ? r.subtitle : undefined,
          cardStyle: validStyles.has(r.cardStyle) ? r.cardStyle : 'landscape',
          visibleCount:
            typeof r.visibleCount === 'number' && r.visibleCount >= 4 && r.visibleCount <= 50
              ? Math.round(r.visibleCount)
              : 20,
          density: validDensities.has(r.density) ? r.density : 'comfortable',
          groupId: typeof r.groupId === 'string' ? r.groupId : undefined,
          groupSlug: typeof r.groupSlug === 'string' ? r.groupSlug : undefined,
          folderSlug: typeof r.folderSlug === 'string' ? r.folderSlug : undefined,
          catalogSource:
            r.catalogSource && typeof r.catalogSource.catalogId === 'string'
              ? {
                  type: r.catalogSource.type === 'series' ? 'series' : 'movie',
                  catalogId: r.catalogSource.catalogId,
                  genre: r.catalogSource.genre ?? null,
                  originalName: String(r.catalogSource.originalName || r.displayTitle || ''),
                  groupSlug: r.catalogSource.groupSlug,
                  folderSlug: r.catalogSource.folderSlug
                }
              : undefined
        }))
    : fallback.rows;

  return {
    scopeKey: fallback.scopeKey,
    hero,
    rows,
    ...(typeof raw.sourceSignature === 'string' ? { sourceSignature: raw.sourceSignature } : {}),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString()
  };
}

function isHomeAiExcludedRow(row: RowConfig): boolean {
  if (row.kind === 'recommendations') return true;
  if (row.kind === 'xperience-catalog' && row.catalogSource) {
    return isAiRecommendationCatalog({
      id: row.catalogSource.catalogId,
      name: row.catalogSource.originalName || row.displayTitle,
      type: row.catalogSource.type
    });
  }
  return false;
}

/**
 * Reconciles any saved local layout with newer Xperience Home configuration so that
 * additions, removals, reorders, title/description edits, visibility changes, and
 * catalog/folder source updates from Xperience are never silently overridden by stale local state.
 */
export function reconcilePageLayoutWithXperience(
  persisted: PageLayoutConfig,
  xperienceDefault: PageLayoutConfig
): PageLayoutConfig {
  const utilityTopKinds: RowKind[] = [
    'continue-watching',
    'watch-next',
    'my-list'
  ];
  const utilityBottomKinds: RowKind[] = [
    'event-hub',
    'upcoming',
    'recently-watched'
  ];
  const isHomeScope = xperienceDefault.scopeKey === 'home';

  const sanitizeHomeRows = (rows: RowConfig[]): RowConfig[] =>
    isHomeScope ? rows.filter(r => !isHomeAiExcludedRow(r)) : rows;

  if (!xperienceDefault.sourceSignature) {
    const cleaned = sanitizeHomeRows(persisted.rows);
    return cleaned.length !== persisted.rows.length
      ? { ...persisted, rows: sortRowsWithPinned(cleaned), updatedAt: new Date().toISOString() }
      : persisted;
  }

  if (persisted.sourceSignature === xperienceDefault.sourceSignature) {
    if (isHomeScope) {
      const cleanedRows = sanitizeHomeRows(persisted.rows);
      const existingKinds = new Set(cleanedRows.map(r => r.kind));
      const missingTop = utilityTopKinds
        .filter(kind => !existingKinds.has(kind))
        .map(kind => xperienceDefault.rows.find(r => r.kind === kind))
        .filter((r): r is RowConfig => Boolean(r));
      const missingBottom = utilityBottomKinds
        .filter(kind => !existingKinds.has(kind))
        .map(kind => xperienceDefault.rows.find(r => r.kind === kind))
        .filter((r): r is RowConfig => Boolean(r));

      if (missingTop.length > 0 || missingBottom.length > 0 || cleanedRows.length !== persisted.rows.length) {
        const nextRows = [...cleanedRows];
        if (missingTop.length > 0) {
          const cwIdx = nextRows.findIndex(r => r.kind === 'continue-watching');
          nextRows.splice(cwIdx >= 0 ? cwIdx + 1 : 0, 0, ...missingTop);
        }
        if (missingBottom.length > 0) {
          nextRows.push(...missingBottom);
        }
        return {
          ...persisted,
          rows: sortRowsWithPinned(nextRows),
          updatedAt: new Date().toISOString()
        };
      }
    }
    return persisted;
  }

  const usedSavedIds = new Set<string>();
  const findMatchingSavedRow = (xpRow: RowConfig): RowConfig | undefined => {
    const match = persisted.rows.find(p => {
      if (usedSavedIds.has(p.id)) return false;
      if (p.id === xpRow.id) return true;
      if (xpRow.kind === 'folder-group' && p.kind === 'folder-group') {
        if (xpRow.groupId && p.groupId && p.groupId === xpRow.groupId) return true;
        if (xpRow.groupSlug && p.groupSlug && p.groupSlug === xpRow.groupSlug) return true;
      }
      if (xpRow.kind === 'xperience-catalog' && p.kind === 'xperience-catalog' && xpRow.catalogSource && p.catalogSource) {
        return (
          p.catalogSource.type === xpRow.catalogSource.type &&
          p.catalogSource.catalogId === xpRow.catalogSource.catalogId &&
          (p.catalogSource.genre || '') === (xpRow.catalogSource.genre || '')
        );
      }
      return false;
    });
    if (match) usedSavedIds.add(match.id);
    return match;
  };

  const syncedXperienceRows: RowConfig[] = sanitizeHomeRows(xperienceDefault.rows)
    .filter(r => r.kind === 'folder-group' || r.kind === 'xperience-catalog')
    .map(xpRow => {
      const prev = findMatchingSavedRow(xpRow);
      if (!prev) return xpRow;
      return {
        ...xpRow,
        displayTitle: prev.displayTitle || xpRow.displayTitle,
        enabled: prev.enabled,
        pinned: prev.pinned,
        cardStyle: prev.cardStyle || xpRow.cardStyle,
        density: prev.density || xpRow.density,
        visibleCount: prev.visibleCount || xpRow.visibleCount,
        featured: prev.featured
      };
    });

  const userAddedOrDuplicatedRows: RowConfig[] = sanitizeHomeRows(persisted.rows).filter(
    p =>
      !usedSavedIds.has(p.id) &&
      (p.kind === 'folder-group' || p.kind === 'xperience-catalog') &&
      (p.id.includes('-copy-') || p.id.startsWith('cat-') || p.id.startsWith('group-'))
  );

  const mergedRows: RowConfig[] = [];
  for (const kind of utilityTopKinds) {
    const row =
      persisted.rows.find(r => r.kind === kind) ||
      xperienceDefault.rows.find(r => r.kind === kind);
    if (row) mergedRows.push(row);
  }
  mergedRows.push(...syncedXperienceRows, ...userAddedOrDuplicatedRows);

  for (const kind of utilityBottomKinds) {
    const row =
      persisted.rows.find(r => r.kind === kind) ||
      xperienceDefault.rows.find(r => r.kind === kind);
    if (row) mergedRows.push(row);
  }

  if (!isHomeScope) {
    const utilityRecs =
      persisted.rows.find(r => r.kind === 'recommendations') ||
      xperienceDefault.rows.find(r => r.kind === 'recommendations');
    if (utilityRecs) mergedRows.push(utilityRecs);
  }

  const dedupedRows: RowConfig[] = [];
  const seenRowIds = new Set<string>();
  for (const r of mergedRows) {
    if (seenRowIds.has(r.id)) continue;
    seenRowIds.add(r.id);
    dedupedRows.push(r);
  }

  return {
    scopeKey: persisted.scopeKey,
    hero: persisted.hero,
    rows: sortRowsWithPinned(dedupedRows),
    sourceSignature: xperienceDefault.sourceSignature,
    updatedAt: new Date().toISOString()
  };
}

/**
 * Orders rows with pinned rows first while preserving relative order inside pinned and unpinned groups.
 */
export function sortRowsWithPinned(rows: RowConfig[]): RowConfig[] {
  const pinned = rows.filter(r => r.pinned);
  const rest = rows.filter(r => !r.pinned);
  return [...pinned, ...rest];
}

export function cloneLayoutConfig(config: PageLayoutConfig): PageLayoutConfig {
  return JSON.parse(JSON.stringify(config));
}
