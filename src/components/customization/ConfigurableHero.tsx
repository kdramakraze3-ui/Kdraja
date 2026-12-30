import React, { useMemo } from 'react';
import { SlidersHorizontal, LayoutList } from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord } from '../../types/index.js';
import {
  countActiveHeroFilters,
  HeroCatalogSourceRef,
  HeroConfig
} from '../../types/layoutConfig.js';
import { sortCatalog } from '../../utils/catalogSort.js';
import { UnifiedHeroShowcase, UnifiedHeroSlide } from '../media/UnifiedHeroShowcase.js';

interface ConfigurableHeroProps {
  heroConfig: HeroConfig;
  catalogItems: NormalizedMediaStub[];
  getCatalogItems?: (catalog: HeroCatalogSourceRef) => NormalizedMediaStub[];
  fallbackEyebrow: string;
  fallbackTitle: string;
  fallbackSubtitle?: string;
  fallbackBackdropUrl?: string;
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onWatchNow: (media: NormalizedMediaStub) => void;
  onQuickAction: (
    action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite',
    media: NormalizedMediaStub
  ) => void;
  topBarLeft?: React.ReactNode;
  topBarRight?: React.ReactNode;
  brandBadge?: React.ReactNode;
  onOpenHeroManager?: () => void;
  onOpenRowManager?: () => void;
  activeFilterCount?: number;
  isEditMode?: boolean;
  isPreviewMode?: boolean;
  isLoading?: boolean;
  ariaLabel?: string;
}

export const ConfigurableHero: React.FC<ConfigurableHeroProps> = ({
  heroConfig,
  catalogItems,
  getCatalogItems,
  fallbackEyebrow,
  fallbackTitle,
  fallbackSubtitle,
  fallbackBackdropUrl,
  trackingMap,
  onSelectMedia,
  onWatchNow,
  onQuickAction,
  topBarLeft,
  topBarRight,
  brandBadge,
  onOpenHeroManager,
  onOpenRowManager,
  activeFilterCount = 0,
  isEditMode = false,
  isPreviewMode = false,
  isLoading = false,
  ariaLabel
}) => {
  const resolvedSlides: UnifiedHeroSlide[] = useMemo(() => {
    const heroFilter = heroConfig.filter;
    const targetType =
      heroFilter?.mediaType === 'movie'
        ? 'movie'
        : heroFilter?.mediaType === 'series'
        ? 'tv'
        : null;
    const targetGenre =
      heroFilter?.genre && heroFilter.genre !== 'all'
        ? heroFilter.genre.trim().toLowerCase()
        : '';
    const targetQuery = heroFilter?.searchQuery ? heroFilter.searchQuery.trim().toLowerCase() : '';
    const targetSort = heroFilter?.sort || 'default';

    const matchesHeroFilter = (item: NormalizedMediaStub): boolean => {
      if (targetType && item.mediaType !== targetType) return false;
      if (targetGenre) {
        const hasGenre = (item.genres || []).some(
          g => String(g || '').trim().toLowerCase() === targetGenre
        );
        if (!hasGenre) return false;
      }
      if (targetQuery) {
        const inTitle = item.title.toLowerCase().includes(targetQuery);
        const inYear = item.year ? String(item.year).includes(targetQuery) : false;
        const inGenres = (item.genres || []).some(g =>
          String(g || '').toLowerCase().includes(targetQuery)
        );
        const inTagline = item.tagline ? item.tagline.toLowerCase().includes(targetQuery) : false;
        if (!inTitle && !inYear && !inGenres && !inTagline) return false;
      }
      return true;
    };

    const applyFilterAndSort = (items: NormalizedMediaStub[]): NormalizedMediaStub[] => {
      const filtered = items.filter(matchesHeroFilter);
      return targetSort !== 'default' ? sortCatalog(filtered, targetSort) : filtered;
    };

    const enabledManualSlides = (heroConfig.slides || []).filter(s => s.enabled);

    const buildSlideFromItem = (
      item: NormalizedMediaStub,
      label: string,
      customBackdropUrl?: string,
      rankNumber?: number
    ): UnifiedHeroSlide => {
      const enhancedMedia: NormalizedMediaStub = customBackdropUrl
        ? {
            ...item,
            backdropUrl: customBackdropUrl,
            nativeBackdropUrl: customBackdropUrl
          }
        : item;
      return {
        media: enhancedMedia,
        listLabel: label,
        rankNumber
      };
    };

    const filteredManualSlides = enabledManualSlides.filter(s => matchesHeroFilter(s.media));
    const manualPrepared: UnifiedHeroSlide[] = filteredManualSlides.map((s, idx) =>
      buildSlideFromItem(
        s.media,
        s.customLabel || heroConfig.customTitle || fallbackEyebrow,
        s.customBackdropUrl,
        idx + 1
      )
    );

    const catalogPrepared: UnifiedHeroSlide[] = [];
    const seenIds = new Set(manualPrepared.map(s => s.media.id));

    const selectedCatalogs =
      heroConfig.sourceCatalogs && heroConfig.sourceCatalogs.length > 0
        ? heroConfig.sourceCatalogs
        : heroConfig.sourceCatalog
        ? [heroConfig.sourceCatalog]
        : [];

    if (getCatalogItems && selectedCatalogs.length > 0) {
      const perCatalogLists = selectedCatalogs
        .filter(src => !heroFilter?.mediaType || heroFilter.mediaType === 'all' || src.type === heroFilter.mediaType)
        .map(src => ({
          src,
          items: applyFilterAndSort(getCatalogItems(src))
        }))
        .filter(entry => entry.items.length > 0);

      if (perCatalogLists.length > 0) {
        const maxLen = Math.max(...perCatalogLists.map(e => e.items.length));
        for (let depth = 0; depth < maxLen && catalogPrepared.length < 12; depth++) {
          for (const { src, items } of perCatalogLists) {
            const item = items[depth];
            if (!item || !item.id || seenIds.has(item.id)) continue;
            if (!item.backdropUrl && !item.posterUrl) continue;
            seenIds.add(item.id);
            const label = heroConfig.customTitle || src.displayName || fallbackEyebrow;
            catalogPrepared.push(
              buildSlideFromItem(item, label, undefined, catalogPrepared.length + 1)
            );
            if (catalogPrepared.length >= 12) break;
          }
        }
      }
    }

    if (catalogPrepared.length === 0) {
      const sourceLabel =
        heroConfig.sourceCatalog?.displayName || heroConfig.customTitle || fallbackEyebrow;

      const filteredFallback = applyFilterAndSort(catalogItems);
      for (const item of filteredFallback) {
        if (!item || !item.id || seenIds.has(item.id)) continue;
        if (!item.backdropUrl && !item.posterUrl) continue;
        seenIds.add(item.id);
        catalogPrepared.push(
          buildSlideFromItem(item, sourceLabel, undefined, catalogPrepared.length + 1)
        );
        if (catalogPrepared.length >= 10) break;
      }
    }

    let pool: UnifiedHeroSlide[] = [];
    if (heroConfig.sourceType === 'manual') {
      pool = manualPrepared.length > 0 ? manualPrepared : catalogPrepared;
    } else if (heroConfig.sourceType === 'catalog') {
      pool = catalogPrepared.length > 0 ? catalogPrepared : manualPrepared;
    } else {
      pool = [...manualPrepared, ...catalogPrepared].slice(0, 12);
    }

    if (targetSort !== 'default' && pool.length > 1) {
      const sortedMedia = sortCatalog(
        pool.map(s => s.media),
        targetSort
      );
      const slideById = new Map(pool.map(s => [s.media.id, s]));
      pool = sortedMedia
        .map((m, idx) => {
          const slide = slideById.get(m.id);
          return slide ? ({ ...slide, rankNumber: idx + 1 } as UnifiedHeroSlide) : null;
        })
        .filter((s): s is UnifiedHeroSlide => Boolean(s));
    }

    if (heroConfig.mode === 'fixed' && pool.length > 0) {
      if (heroConfig.fixedSlideId) {
        const fixedManual = filteredManualSlides.find(s => s.id === heroConfig.fixedSlideId);
        if (fixedManual) {
          return [
            buildSlideFromItem(
              fixedManual.media,
              fixedManual.customLabel || heroConfig.customTitle || fallbackEyebrow,
              fixedManual.customBackdropUrl
            )
          ];
        }
        const byMedia = pool.find(s => s.media.id === heroConfig.fixedSlideId);
        if (byMedia) return [byMedia];
      }
      return [pool[0]];
    }

    return pool;
  }, [heroConfig, catalogItems, getCatalogItems, fallbackEyebrow]);

  // When hero is hidden by user configuration
  if (!heroConfig.visible) {
    if (!isEditMode || isPreviewMode) {
      return null;
    }
    return (
      <div className="mx-3 sm:mx-6 md:mx-7 mt-3 p-4 rounded-2xl border border-dashed border-white/25 bg-white/[0.04] flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-stone-300">
          <span className="font-bold text-white">Hero Banner Hidden</span> — currently hidden on this page. Use Hero Manager to re-enable it.
        </div>
        {onOpenHeroManager && (
          <button
            type="button"
            onClick={onOpenHeroManager}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-bold cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Configure Hero</span>
          </button>
        )}
      </div>
    );
  }

  const showRowButton = isEditMode && !isPreviewMode && Boolean(onOpenRowManager);
  const autoAdvanceMs =
    heroConfig.mode === 'auto' && resolvedSlides.length > 1
      ? Math.max(3, heroConfig.rotationSeconds || 7) * 1000
      : 0;
  const heroCustomCount =
    (heroConfig.sourceCatalogs && heroConfig.sourceCatalogs.length > 0
      ? heroConfig.sourceCatalogs.length
      : heroConfig.sourceCatalog
      ? 1
      : 0) + (heroConfig.slides?.filter(s => s.enabled).length || 0);

  return (
    <UnifiedHeroShowcase
      slides={resolvedSlides}
      trackingMap={trackingMap}
      onSelectMedia={onSelectMedia}
      onWatchNow={onWatchNow}
      onQuickAction={onQuickAction}
      ariaLabel={ariaLabel || fallbackTitle}
      autoAdvanceMs={autoAdvanceMs}
      paused={isEditMode}
      isLoading={isLoading}
      fallbackBackdropUrl={fallbackBackdropUrl}
      fallbackEyebrow={heroConfig.customTitle || fallbackEyebrow}
      fallbackTitle={heroConfig.customTitle || fallbackTitle}
      fallbackSubtitle={heroConfig.customDescription || fallbackSubtitle}
      brandBadge={brandBadge}
      onOpenHeroPicker={onOpenHeroManager}
      heroCustomCount={heroCustomCount}
      heroPickerLabel="Configure Hero"
      heroPickerTitle="Configure Hero Banner, Filters & Catalogs"
      activeFilterCount={activeFilterCount || countActiveHeroFilters(heroConfig.filter)}
      topBarLeft={topBarLeft}
      topBarRight={
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {topBarRight}
          {onOpenRowManager && (
            <button
              type="button"
              onClick={onOpenRowManager}
              className={`${
                showRowButton ? 'inline-flex' : 'hidden sm:inline-flex'
              } items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-xl hero-frosted-chip hover:border-white/45 text-xs font-semibold text-stone-100 transition-colors cursor-pointer whitespace-nowrap`}
              title="Configure rows"
            >
              <LayoutList className="w-3.5 h-3.5 text-zinc-200" />
              <span>Rows</span>
            </button>
          )}
        </div>
      }
    />
  );
};
