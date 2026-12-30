import React, { useState, useEffect } from 'react';
import {
  X,
  Plus,
  GripVertical,
  ChevronUp,
  ChevronDown,
  Eye,
  EyeOff,
  Trash2,
  RotateCcw,
  Image as ImageIcon,
  Play,
  Layers,
  Check,
  Sparkles,
  Film,
  Tv,
  Search,
  Tag,
  ArrowUpDown,
  Filter
} from 'lucide-react';
import {
  DEFAULT_HERO_FILTER,
  HeroCatalogSourceRef,
  HeroConfig,
  HeroFilterConfig,
  HeroSlideItem
} from '../../types/layoutConfig.js';
import { NormalizedMediaStub } from '../../types/index.js';
import { CatalogPickerModal, PickedCatalogSelection } from './CatalogPickerModal.js';
import { SortOption, SORT_OPTIONS } from '../../utils/catalogSort.js';

export interface HeroMainFilterConfig {
  title: string;
  hasMovies: boolean;
  hasSeries: boolean;
  movieCount: number;
  seriesCount: number;
  searchPlaceholder?: string;
  genres?: string[];
  value?: any;
  onChange?: (next: any) => void;
  onReset?: () => void;
  searchQuery?: string;
  onSearchChange?: (s: string) => void;
  selectedGenre?: string;
  onGenreChange?: (g: string) => void;
}

interface HeroManagerModalProps {
  isOpen: boolean;
  scopeLabel: string;
  initialGroupSlug?: string;
  pageCatalogs?: HeroCatalogSourceRef[];
  pageCatalogsLabel?: string;
  mainFilter?: HeroMainFilterConfig;
  draftHero: HeroConfig;
  onUpdateDraft: (next: HeroConfig) => void;
  onPreview: () => void;
  onSave: () => void;
  onCancel: () => void;
  onRestoreDefaults: () => void;
  onClose: () => void;
}

const DURATION_OPTIONS = [4, 5, 7, 10, 12, 15, 20];

function getHeroCatalogKey(c: Pick<HeroCatalogSourceRef, 'type' | 'catalogId' | 'genre'>): string {
  return `${c.type}:${c.catalogId}:${c.genre || ''}`;
}

export const HeroManagerModal: React.FC<HeroManagerModalProps> = ({
  isOpen,
  scopeLabel,
  initialGroupSlug,
  pageCatalogs = [],
  pageCatalogsLabel,
  mainFilter,
  draftHero,
  onUpdateDraft,
  onPreview,
  onSave,
  onCancel,
  onRestoreDefaults,
  onClose
}) => {
  const [pickerMode, setPickerMode] = useState<'titles' | 'catalog' | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [expandedSlideId, setExpandedSlideId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pickerMode) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, pickerMode, onClose]);

  if (!isOpen) return null;

  const slides = draftHero.slides || [];

  const moveSlide = (from: number, to: number) => {
    if (to < 0 || to >= slides.length || from === to) return;
    const copy = [...slides];
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved);
    onUpdateDraft({ ...draftHero, slides: copy });
  };

  const toggleSlideEnabled = (id: string) => {
    onUpdateDraft({
      ...draftHero,
      slides: slides.map(s => (s.id === id ? { ...s, enabled: !s.enabled } : s))
    });
  };

  const removeSlide = (id: string) => {
    const nextSlides = slides.filter(s => s.id !== id);
    onUpdateDraft({
      ...draftHero,
      slides: nextSlides,
      fixedSlideId: draftHero.fixedSlideId === id ? nextSlides[0]?.id : draftHero.fixedSlideId
    });
  };

  const updateSlidePatch = (id: string, patch: Partial<HeroSlideItem>) => {
    onUpdateDraft({
      ...draftHero,
      slides: slides.map(s => (s.id === id ? { ...s, ...patch } : s))
    });
  };

  const handleAddPickedTitles = (items: NormalizedMediaStub[], sourceLabel: string) => {
    const existingMediaIds = new Set(slides.map(s => s.media.id));
    const added: HeroSlideItem[] = items
      .filter(m => !existingMediaIds.has(m.id))
      .map((m, idx) => ({
        id: `slide-${Date.now()}-${idx}-${m.id}`,
        enabled: true,
        customLabel: sourceLabel,
        media: m
      }));
    if (added.length > 0) {
      const nextSlides = [...slides, ...added];
      onUpdateDraft({
        ...draftHero,
        slides: nextSlides,
        fixedSlideId: draftHero.fixedSlideId || nextSlides[0]?.id
      });
    }
  };

  const selectedCatalogs: HeroCatalogSourceRef[] =
    draftHero.sourceCatalogs && draftHero.sourceCatalogs.length > 0
      ? draftHero.sourceCatalogs
      : draftHero.sourceCatalog
      ? [draftHero.sourceCatalog]
      : [];

  const selectedCatalogKeys = new Set(selectedCatalogs.map(getHeroCatalogKey));

  const togglePageCatalog = (cat: HeroCatalogSourceRef) => {
    const key = getHeroCatalogKey(cat);
    const exists = selectedCatalogKeys.has(key);
    const nextList = exists
      ? selectedCatalogs.filter(c => getHeroCatalogKey(c) !== key)
      : [...selectedCatalogs, cat];
    onUpdateDraft({
      ...draftHero,
      sourceType: draftHero.sourceType === 'manual' ? 'mixed' : draftHero.sourceType,
      sourceCatalogs: nextList,
      sourceCatalog: nextList[0] || null
    });
  };

  const handleSelectCatalogSource = (sel: PickedCatalogSelection) => {
    const added: HeroCatalogSourceRef = {
      type: sel.type,
      catalogId: sel.catalogId,
      displayName: sel.displayName,
      genre: sel.genre,
      groupSlug: sel.groupSlug,
      groupTitle: sel.groupTitle,
      folderSlug: sel.folderSlug,
      folderTitle: sel.folderTitle
    };
    const key = getHeroCatalogKey(added);
    const nextList = selectedCatalogKeys.has(key)
      ? selectedCatalogs
      : [...selectedCatalogs, added];
    onUpdateDraft({
      ...draftHero,
      sourceType: draftHero.sourceType === 'manual' ? 'mixed' : draftHero.sourceType,
      sourceCatalogs: nextList,
      sourceCatalog: nextList[0] || added
    });
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center p-2 sm:p-6 bg-black/85 backdrop-blur-md animate-fade-in"
        role="dialog"
        aria-modal="true"
        aria-label={`Hero Manager — ${scopeLabel}`}
      >
        <div className="relative w-full max-w-4xl max-h-[92vh] bg-[#0b0c11] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-[#0f1017]">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                Hero Manager · {scopeLabel}
              </p>
              <h2 className="text-base sm:text-lg font-extrabold font-display text-white">
                Configure Hero Banner &amp; Slides
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Hero Manager"
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {/* Hero-Only Display Filter (affects ONLY the Hero banner on Preview/Save — never alters other rows) */}
            {mainFilter && (() => {
              const heroFilter: HeroFilterConfig = {
                ...DEFAULT_HERO_FILTER,
                ...(draftHero.filter || {})
              };
              const updateHeroFilter = (patch: Partial<HeroFilterConfig>) => {
                onUpdateDraft({
                  ...draftHero,
                  filter: {
                    ...heroFilter,
                    ...patch
                  }
                });
              };
              const resetHeroFilter = () => {
                onUpdateDraft({
                  ...draftHero,
                  filter: { ...DEFAULT_HERO_FILTER }
                });
              };

              const showTypeTabs = mainFilter.hasMovies && mainFilter.hasSeries;
              const hasSearch = Boolean(heroFilter.searchQuery && heroFilter.searchQuery.trim());
              const hasGenre = Boolean(heroFilter.genre && heroFilter.genre !== 'all');
              const isFilterModified =
                heroFilter.mediaType !== 'all' ||
                heroFilter.sort !== 'default' ||
                hasSearch ||
                hasGenre;

              return (
                <section
                  aria-label={`${mainFilter.title} hero display filter`}
                  className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 text-xs font-bold text-white">
                        <Filter className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Hero Display Filter</span>
                        {isFilterModified && (
                          <span className="text-[11px] font-mono text-amber-300">· Active</span>
                        )}
                      </div>
                      <p className="text-[11px] text-stone-400">
                        Applies only to the {mainFilter.title} Hero display when previewed or saved — other rows stay unaffected.
                      </p>
                    </div>

                    {isFilterModified && (
                      <button
                        type="button"
                        onClick={resetHeroFilter}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-stone-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3 text-amber-400" />
                        <span>Reset Filter</span>
                      </button>
                    )}
                  </div>

                  {/* Media Type Tabs */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    {showTypeTabs ? (
                      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-black/40 border border-white/[0.08]">
                        <button
                          type="button"
                          onClick={() => updateHeroFilter({ mediaType: 'all' })}
                          className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            heroFilter.mediaType === 'all'
                              ? 'bg-amber-400 text-zinc-950 font-bold shadow-sm'
                              : 'text-stone-300 hover:text-white hover:bg-white/[0.06]'
                          }`}
                        >
                          <Layers className="w-3.5 h-3.5" />
                          <span>All ({mainFilter.movieCount + mainFilter.seriesCount})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => updateHeroFilter({ mediaType: 'movie' })}
                          className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            heroFilter.mediaType === 'movie'
                              ? 'bg-amber-400 text-zinc-950 font-bold shadow-sm'
                              : 'text-stone-300 hover:text-white hover:bg-white/[0.06]'
                          }`}
                        >
                          <Film className="w-3.5 h-3.5" />
                          <span>Movies ({mainFilter.movieCount})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => updateHeroFilter({ mediaType: 'series' })}
                          className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            heroFilter.mediaType === 'series'
                              ? 'bg-amber-400 text-zinc-950 font-bold shadow-sm'
                              : 'text-stone-300 hover:text-white hover:bg-white/[0.06]'
                          }`}
                        >
                          <Tv className="w-3.5 h-3.5" />
                          <span>Series ({mainFilter.seriesCount})</span>
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs font-semibold text-stone-300 tabular-nums">
                        {mainFilter.hasMovies
                          ? `Movies (${mainFilter.movieCount} ${mainFilter.movieCount === 1 ? 'source' : 'sources'})`
                          : mainFilter.hasSeries
                          ? `Series (${mainFilter.seriesCount} ${mainFilter.seriesCount === 1 ? 'source' : 'sources'})`
                          : 'All Sources'}
                      </span>
                    )}
                  </div>

                  {/* Search + Genre + Sort Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    <div className="relative sm:col-span-2 lg:col-span-1">
                      <Search className="w-3.5 h-3.5 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={heroFilter.searchQuery || ''}
                        onChange={e => updateHeroFilter({ searchQuery: e.target.value })}
                        placeholder={mainFilter.searchPlaceholder || `Filter hero titles on ${mainFilter.title}...`}
                        aria-label={`Filter hero titles in ${mainFilter.title}`}
                        className="w-full h-[44px] pl-8 pr-8 rounded-xl bg-black/40 border border-white/15 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-amber-400 transition-colors"
                      />
                      {heroFilter.searchQuery && (
                        <button
                          type="button"
                          onClick={() => updateHeroFilter({ searchQuery: '' })}
                          aria-label="Clear hero title filter"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-white cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {mainFilter.genres && mainFilter.genres.length > 0 && (
                      <div className="inline-flex items-center gap-2 px-3 h-[44px] rounded-xl bg-black/40 border border-white/15 focus-within:border-amber-400 transition-colors">
                        <Tag className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <label htmlFor={`hero-cfg-genre-${mainFilter.title}`} className="sr-only">
                          Filter {mainFilter.title} hero by genre
                        </label>
                        <select
                          id={`hero-cfg-genre-${mainFilter.title}`}
                          value={heroFilter.genre || 'all'}
                          onChange={e => updateHeroFilter({ genre: e.target.value })}
                          className="w-full bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer"
                        >
                          <option value="all" className="bg-[#0e1017] text-white">
                            All Genres
                          </option>
                          {mainFilter.genres.map(g => (
                            <option key={g} value={g} className="bg-[#0e1017] text-white">
                              {g}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="inline-flex items-center gap-2 px-3 h-[44px] rounded-xl bg-black/40 border border-white/15 focus-within:border-amber-400 transition-colors">
                      <ArrowUpDown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <label htmlFor={`hero-cfg-sort-${mainFilter.title}`} className="sr-only">
                        Sort {mainFilter.title} hero
                      </label>
                      <select
                        id={`hero-cfg-sort-${mainFilter.title}`}
                        value={heroFilter.sort}
                        onChange={e =>
                          updateHeroFilter({
                            sort: e.target.value as SortOption
                          })
                        }
                        className="w-full bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer"
                      >
                        {SORT_OPTIONS.map(opt => (
                          <option key={opt.id} value={opt.id} className="bg-[#0e1017] text-white">
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </section>
              );
            })()}

            {/* Visibility + Mode + Duration */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Hero Visibility
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateDraft({ ...draftHero, visible: !draftHero.visible })}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    draftHero.visible
                      ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                      : 'bg-white/5 border-white/10 text-stone-400'
                  }`}
                >
                  <span>{draftHero.visible ? 'Visible on Page' : 'Hidden'}</span>
                  {draftHero.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Hero Mode
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdateDraft({ ...draftHero, mode: 'auto' })}
                    className={`px-2.5 py-2 rounded-lg text-xs font-bold cursor-pointer border transition-colors ${
                      draftHero.mode === 'auto'
                        ? 'bg-amber-400 text-zinc-950 border-amber-400'
                        : 'bg-white/5 text-stone-300 border-white/10 hover:text-white'
                    }`}
                  >
                    Auto Rotate
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateDraft({ ...draftHero, mode: 'fixed' })}
                    className={`px-2.5 py-2 rounded-lg text-xs font-bold cursor-pointer border transition-colors ${
                      draftHero.mode === 'fixed'
                        ? 'bg-amber-400 text-zinc-950 border-amber-400'
                        : 'bg-white/5 text-stone-300 border-white/10 hover:text-white'
                    }`}
                  >
                    Fixed Single
                  </button>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Rotation Duration
                </div>
                <select
                  value={draftHero.rotationSeconds}
                  disabled={draftHero.mode === 'fixed'}
                  onChange={e =>
                    onUpdateDraft({
                      ...draftHero,
                      rotationSeconds: Number(e.target.value) || 7
                    })
                  }
                  aria-label="Hero rotation duration"
                  className="w-full h-9 px-3 rounded-lg bg-[#14161f] border border-white/15 text-xs font-semibold text-white focus:outline-none focus:border-amber-400 disabled:opacity-40 cursor-pointer"
                >
                  {DURATION_OPTIONS.map(sec => (
                    <option key={sec} value={sec}>
                      Every {sec} seconds
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Hero Source & Identity */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-white">Hero Content Source</div>
                    <div className="text-[11px] text-stone-400">
                      Combine selected titles with a live catalog or use one exclusively
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'mixed', label: 'Combined' },
                      { id: 'manual', label: 'Manual Titles' },
                      { id: 'catalog', label: 'Catalog Feed' }
                    ] as const
                  ).map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateDraft({ ...draftHero, sourceType: opt.id })}
                      className={`px-2.5 py-2 rounded-lg text-xs font-semibold cursor-pointer border transition-colors ${
                        draftHero.sourceType === opt.id
                          ? 'bg-amber-400 text-zinc-950 border-amber-400 font-bold'
                          : 'bg-white/5 text-stone-300 border-white/10 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] text-stone-400">Active Hero Catalogs</div>
                    <div className="text-xs font-semibold text-white truncate">
                      {selectedCatalogs.length > 0
                        ? selectedCatalogs.length === 1
                          ? `${selectedCatalogs[0].displayName} (${selectedCatalogs[0].type === 'series' ? 'Series' : 'Movie'})`
                          : `${selectedCatalogs.length} catalogs selected`
                        : 'Default page spotlight feed'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {selectedCatalogs.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateDraft({ ...draftHero, sourceCatalog: null, sourceCatalogs: [] })
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-stone-300 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPickerMode('catalog')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-xs font-bold text-amber-300 cursor-pointer whitespace-nowrap"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>All Catalogs</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>Hero Identity Override (Optional)</span>
                </div>
                <div className="space-y-2">
                  <input
                    type="text"
                    value={draftHero.customTitle || ''}
                    onChange={e =>
                      onUpdateDraft({
                        ...draftHero,
                        customTitle: e.target.value
                      })
                    }
                    placeholder="Custom hero label / hub heading..."
                    className="w-full h-9 px-3 rounded-lg bg-black/40 border border-white/15 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-amber-400"
                  />
                  <input
                    type="text"
                    value={draftHero.customDescription || ''}
                    onChange={e =>
                      onUpdateDraft({
                        ...draftHero,
                        customDescription: e.target.value
                      })
                    }
                    placeholder="Custom spotlight description..."
                    className="w-full h-9 px-3 rounded-lg bg-black/40 border border-white/15 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>
            </div>

            {/* Catalogs on This Page (Quick Multi-Select for Hero) */}
            {pageCatalogs.length > 0 && (
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      Catalogs on {pageCatalogsLabel || scopeLabel} ({pageCatalogs.length})
                    </h3>
                    <p className="text-xs text-stone-400">
                      Select one or multiple catalogs from this page to feed the Hero showcase.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {selectedCatalogs.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateDraft({ ...draftHero, sourceCatalog: null, sourceCatalogs: [] })
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-stone-300 hover:text-white cursor-pointer"
                      >
                        Use Page Auto
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateDraft({
                          ...draftHero,
                          sourceType: draftHero.sourceType === 'manual' ? 'mixed' : draftHero.sourceType,
                          sourceCatalogs: pageCatalogs,
                          sourceCatalog: pageCatalogs[0] || null
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer"
                    >
                      Select All
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                  {pageCatalogs.map(cat => {
                    const key = getHeroCatalogKey(cat);
                    const isChecked = selectedCatalogKeys.has(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => togglePageCatalog(cat)}
                        className={`flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          isChecked
                            ? 'bg-amber-400/12 border-amber-400/50 text-white'
                            : 'bg-black/30 border-white/[0.08] text-stone-300 hover:bg-white/[0.05] hover:text-white'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                              isChecked
                                ? 'bg-amber-400 border-amber-400 text-zinc-950'
                                : 'border-white/25 text-transparent'
                            }`}
                          >
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{cat.displayName}</div>
                            <div className="text-[10px] text-stone-400 flex items-center gap-1">
                              {cat.type === 'series' ? (
                                <Tv className="w-2.5 h-2.5 text-sky-400 shrink-0" />
                              ) : (
                                <Film className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                              )}
                              <span>{cat.type === 'series' ? 'Series' : 'Movie'}</span>
                              {cat.folderTitle && <span>· {cat.folderTitle}</span>}
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Selected Manual Slides with Drag-and-Drop, Toggle, Backdrop Edit */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Manual Hero Slides ({slides.length})
                  </h3>
                  <p className="text-xs text-stone-400">
                    Drag or use arrows to reorder slides. Pick any movie or series from Xperience catalogs.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setPickerMode('titles')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Titles to Hero</span>
                </button>
              </div>

              {slides.length === 0 ? (
                <div className="p-8 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] text-center space-y-2">
                  <p className="text-xs text-stone-300">
                    No manually selected slides yet. Hero will showcase titles from your selected catalog feed.
                  </p>
                  <button
                    type="button"
                    onClick={() => setPickerMode('titles')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-amber-400" />
                    <span>Browse Catalogs &amp; Pick Titles</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {slides.map((slide, idx) => {
                    const thumb =
                      slide.customBackdropUrl ||
                      slide.media.backdropUrl ||
                      slide.media.posterUrl;
                    const isFixedPick =
                      draftHero.mode === 'fixed' &&
                      (draftHero.fixedSlideId === slide.id ||
                        (!draftHero.fixedSlideId && idx === 0));
                    const isExpanded = expandedSlideId === slide.id;

                    return (
                      <div
                        key={slide.id}
                        draggable
                        onDragStart={() => setDragIndex(idx)}
                        onDragOver={e => e.preventDefault()}
                        onDrop={() => {
                          if (dragIndex !== null && dragIndex !== idx) {
                            moveSlide(dragIndex, idx);
                          }
                          setDragIndex(null);
                        }}
                        onDragEnd={() => setDragIndex(null)}
                        className={`rounded-xl border transition-colors overflow-hidden ${
                          slide.enabled
                            ? 'bg-white/[0.04] border-white/15'
                            : 'bg-white/[0.015] border-white/5 opacity-60'
                        }`}
                      >
                        <div className="p-3 flex items-center gap-3">
                          <span
                            className="text-stone-500 hover:text-stone-200 cursor-grab shrink-0 hidden sm:inline-flex"
                            title="Drag to reorder"
                          >
                            <GripVertical className="w-4 h-4" />
                          </span>

                          <div className="w-20 aspect-video rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={slide.media.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[10px] text-stone-500">
                                No Art
                              </div>
                            )}
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-white truncate">
                                {slide.media.title}
                              </span>
                              <span className="text-[10px] text-stone-400">
                                · {slide.media.mediaType === 'tv' ? 'Series' : 'Movie'}
                                {slide.media.year ? ` · ${slide.media.year}` : ''}
                              </span>
                            </div>
                            <div className="text-[11px] text-stone-400 truncate">
                              {slide.customLabel || 'Manual Featured Title'}
                              {slide.customBackdropUrl ? ' · Custom Backdrop' : ''}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {draftHero.mode === 'fixed' && (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateDraft({ ...draftHero, fixedSlideId: slide.id })
                                }
                                title="Use as fixed hero title"
                                className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer border ${
                                  isFixedPick
                                    ? 'bg-amber-400 text-zinc-950 border-amber-400'
                                    : 'bg-white/5 text-stone-300 border-white/10 hover:text-white'
                                }`}
                              >
                                {isFixedPick ? 'Fixed' : 'Pin'}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => moveSlide(idx, idx - 1)}
                              disabled={idx === 0}
                              aria-label="Move slide up"
                              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-stone-300 disabled:opacity-30 cursor-pointer"
                            >
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => moveSlide(idx, idx + 1)}
                              disabled={idx === slides.length - 1}
                              aria-label="Move slide down"
                              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-stone-300 disabled:opacity-30 cursor-pointer"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSlideId(isExpanded ? null : slide.id)
                              }
                              aria-label="Edit slide artwork"
                              title="Edit backdrop & label"
                              className={`p-1.5 rounded-lg cursor-pointer ${
                                isExpanded
                                  ? 'bg-amber-400/20 text-amber-300'
                                  : 'bg-white/5 hover:bg-white/10 text-stone-300'
                              }`}
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleSlideEnabled(slide.id)}
                              aria-label={slide.enabled ? 'Disable slide' : 'Enable slide'}
                              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-stone-300 cursor-pointer"
                            >
                              {slide.enabled ? (
                                <Eye className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5 text-stone-500" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => removeSlide(slide.id)}
                              aria-label="Remove slide"
                              className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="px-3 pb-3 pt-2 border-t border-white/10 bg-black/30 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] text-stone-400 mb-1">
                                Slide Kicker Label
                              </label>
                              <input
                                type="text"
                                value={slide.customLabel || ''}
                                onChange={e =>
                                  updateSlidePatch(slide.id, { customLabel: e.target.value })
                                }
                                placeholder="e.g. Editor's Pick"
                                className="w-full h-8 px-2.5 rounded-lg bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-amber-400"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-stone-400 mb-1">
                                Custom Backdrop Image URL (leave blank for original)
                              </label>
                              <div className="flex gap-1.5">
                                <input
                                  type="url"
                                  value={slide.customBackdropUrl || ''}
                                  onChange={e =>
                                    updateSlidePatch(slide.id, {
                                      customBackdropUrl: e.target.value
                                    })
                                  }
                                  placeholder="https://..."
                                  className="flex-1 h-8 px-2.5 rounded-lg bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-amber-400"
                                />
                                {slide.customBackdropUrl && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateSlidePatch(slide.id, { customBackdropUrl: '' })
                                    }
                                    className="px-2 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] text-stone-300 cursor-pointer"
                                  >
                                    Reset
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Footer Controls */}
          <div className="px-5 py-3.5 border-t border-white/10 bg-[#0f1017] flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={onRestoreDefaults}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-stone-300 hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore Defaults</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-stone-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onPreview();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 text-amber-400" />
                <span>Preview Changes</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSave();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Save Changes</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Nested Catalog Picker */}
      <CatalogPickerModal
        isOpen={pickerMode !== null}
        mode={pickerMode === 'catalog' ? 'catalog' : 'titles'}
        initialGroupSlug={initialGroupSlug}
        onClose={() => setPickerMode(null)}
        onSelectCatalog={handleSelectCatalogSource}
        onSelectTitles={handleAddPickedTitles}
      />
    </>
  );
};
