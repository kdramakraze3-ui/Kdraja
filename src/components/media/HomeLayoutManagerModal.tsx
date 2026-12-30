import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  X,
  ChevronUp,
  ChevronDown,
  Eye,
  EyeOff,
  RotateCcw,
  Pin,
  Search,
  Plus,
  PlusCircle,
  Check,
  SlidersHorizontal,
  Layers,
  Sparkles,
  Trash2,
  Loader2,
  AlertCircle
} from 'lucide-react';
import { NormalizedMediaStub } from '../../types/index.js';
import { api } from '../../services/api.js';
import { MediaImage } from '../common/MediaImage.js';

export type HeroSelectionMode = 'rows' | 'pinned_and_rows' | 'pinned_only';

export interface HomeHeroConfig {
  mode: HeroSelectionMode;
  selectedRowIds: string[];
  pinnedItems: NormalizedMediaStub[];
  maxSlides: number;
}

export interface HeroSourceRowOption {
  id: string;
  label: string;
  items: NormalizedMediaStub[];
}

export interface HomeRowMeta {
  id: string;
  label: string;
  description: string;
}

export const HOME_HERO_CONFIG_STORAGE_KEY = 'pineapple_home_hero_config_v1';

export const DEFAULT_HERO_ROW_IDS = [
  'top-10-movies',
  'top-10-series',
  'top-10-anime',
  'kdrama-spotlight'
];

export const DEFAULT_HOME_HERO_CONFIG: HomeHeroConfig = {
  mode: 'pinned_and_rows',
  selectedRowIds: DEFAULT_HERO_ROW_IDS,
  pinnedItems: [],
  maxSlides: 12
};

export function loadHomeHeroConfig(): HomeHeroConfig {
  try {
    const raw = localStorage.getItem(HOME_HERO_CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_HOME_HERO_CONFIG;
    const parsed = JSON.parse(raw);
    const mode: HeroSelectionMode =
      parsed?.mode === 'rows' || parsed?.mode === 'pinned_only' || parsed?.mode === 'pinned_and_rows'
        ? parsed.mode
        : 'pinned_and_rows';
    const selectedRowIds = Array.isArray(parsed?.selectedRowIds)
      ? parsed.selectedRowIds.filter((id: unknown): id is string => typeof id === 'string')
      : DEFAULT_HERO_ROW_IDS;
    const pinnedItems = Array.isArray(parsed?.pinnedItems)
      ? parsed.pinnedItems.filter(
          (item: any): item is NormalizedMediaStub =>
            Boolean(item && typeof item.id === 'string' && typeof item.title === 'string')
        )
      : [];
    const maxSlides =
      typeof parsed?.maxSlides === 'number' && parsed.maxSlides >= 3 && parsed.maxSlides <= 20
        ? parsed.maxSlides
        : 12;
    return { mode, selectedRowIds, pinnedItems, maxSlides };
  } catch {
    return DEFAULT_HOME_HERO_CONFIG;
  }
}

export function saveHomeHeroConfig(config: HomeHeroConfig) {
  try {
    localStorage.setItem(HOME_HERO_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {}
}

type ManualProvider = 'mdblist' | 'trakt' | 'tmdb';
type ManualMediaType = 'all' | 'movie' | 'tv';
type MdbSortOption = 'rank' | 'score' | 'imdbrating' | 'imdbvotes' | 'released';
type TraktFeedOption =
  | 'trending'
  | 'popular'
  | 'anticipated'
  | 'watched_weekly'
  | 'played_weekly'
  | 'boxoffice'
  | 'list';
type TmdbFeedOption =
  | 'discover'
  | 'trending'
  | 'popular'
  | 'top_rated'
  | 'now_playing'
  | 'upcoming'
  | 'list'
  | 'collection';

const TMDB_GENRE_CHIPS: Array<{ id: string; label: string }> = [
  { id: '28', label: 'Action' },
  { id: '12', label: 'Adventure' },
  { id: '16', label: 'Animation' },
  { id: '35', label: 'Comedy' },
  { id: '80', label: 'Crime' },
  { id: '99', label: 'Documentary' },
  { id: '18', label: 'Drama' },
  { id: '10751', label: 'Family' },
  { id: '14', label: 'Fantasy' },
  { id: '36', label: 'History' },
  { id: '27', label: 'Horror' },
  { id: '9648', label: 'Mystery' },
  { id: '10749', label: 'Romance' },
  { id: '878', label: 'Sci-Fi' },
  { id: '53', label: 'Thriller' },
  { id: '10752', label: 'War' },
  { id: '37', label: 'Western' }
];

const QUICK_MANUAL_PRESETS: Array<{
  label: string;
  provider: ManualProvider;
  payload: Parameters<typeof api.createManualHomeRow>[0];
}> = [
  {
    label: 'MDBList · Top Watched Movies',
    provider: 'mdblist',
    payload: {
      title: 'Top Watched Movies (MDBList)',
      provider: 'mdblist',
      mediaType: 'movie',
      mdblistSlug: 'linaspurinis/top-watched-movies-of-the-week',
      mdblistSort: 'rank',
      mdblistOrder: 'asc'
    }
  },
  {
    label: 'MDBList · Recommended Movies',
    provider: 'mdblist',
    payload: {
      title: 'Recommended Movies (MDBList)',
      provider: 'mdblist',
      mediaType: 'movie',
      mdblistSlug: 'garycrawfordgc/recommended-movies',
      mdblistSort: 'rank',
      mdblistOrder: 'asc'
    }
  },
  {
    label: 'Trakt · Trending Now',
    provider: 'trakt',
    payload: {
      title: 'Trending Now on Trakt',
      provider: 'trakt',
      mediaType: 'all',
      traktFeed: 'trending'
    }
  },
  {
    label: 'Trakt · Weekly Most Watched',
    provider: 'trakt',
    payload: {
      title: 'Most Watched This Week (Trakt)',
      provider: 'trakt',
      mediaType: 'all',
      traktFeed: 'watched_weekly'
    }
  },
  {
    label: 'Trakt · Box Office',
    provider: 'trakt',
    payload: {
      title: 'Box Office Top Picks (Trakt)',
      provider: 'trakt',
      mediaType: 'movie',
      traktFeed: 'boxoffice'
    }
  },
  {
    label: 'TMDB · Acclaimed Thrillers',
    provider: 'tmdb',
    payload: {
      title: 'Critically Acclaimed Thrillers',
      provider: 'tmdb',
      mediaType: 'movie',
      tmdbFeed: 'discover',
      tmdbGenres: '53',
      tmdbMinRating: 7.5,
      tmdbSort: 'vote_average.desc'
    }
  },
  {
    label: 'TMDB · Popular K-Dramas',
    provider: 'tmdb',
    payload: {
      title: 'Popular Korean Series',
      provider: 'tmdb',
      mediaType: 'tv',
      tmdbFeed: 'discover',
      tmdbGenres: '18',
      tmdbLanguage: 'ko',
      tmdbSort: 'popularity.desc'
    }
  }
];

interface HomeLayoutManagerModalProps {
  isOpen: boolean;
  initialTab?: 'hero' | 'rows' | 'manual';
  onClose: () => void;
  heroConfig: HomeHeroConfig;
  onChangeHeroConfig: (next: HomeHeroConfig) => void;
  heroSourceRows: HeroSourceRowOption[];
  rowCatalog: HomeRowMeta[];
  rowOrder: string[];
  rowVisibility: Record<string, boolean>;
  onSaveHomeRows: (order: string[], visibility: Record<string, boolean>) => void;
  onResetHomeRows: () => void;
  onManualRowsChange?: () => Promise<void> | void;
}

export const HomeLayoutManagerModal: React.FC<HomeLayoutManagerModalProps> = ({
  isOpen,
  initialTab = 'hero',
  onClose,
  heroConfig,
  onChangeHeroConfig,
  heroSourceRows,
  rowCatalog,
  rowOrder,
  rowVisibility,
  onSaveHomeRows,
  onResetHomeRows,
  onManualRowsChange
}) => {
  const [activeTab, setActiveTab] = useState<'hero' | 'rows' | 'manual'>(initialTab);
  const [titleQuery, setTitleQuery] = useState('');
  const [searchResults, setSearchResults] = useState<NormalizedMediaStub[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Manual Home Rows state
  const [manualRows, setManualRows] = useState<Awaited<ReturnType<typeof api.getManualHomeRows>>>([]);
  const [isLoadingManual, setIsLoadingManual] = useState(false);
  const [isSubmittingManual, setIsSubmittingManual] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const [manualSuccess, setManualSuccess] = useState<string | null>(null);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);

  // Manual Row Builder Form
  const [provider, setProvider] = useState<ManualProvider>('mdblist');
  const [rowTitle, setRowTitle] = useState('');
  const [rowMediaType, setRowMediaType] = useState<ManualMediaType>('all');
  // MDBList fields
  const [mdblistInput, setMdblistInput] = useState('');
  const [mdblistSort, setMdblistSort] = useState<MdbSortOption>('rank');
  const [mdblistOrder, setMdblistOrder] = useState<'asc' | 'desc'>('asc');
  // Trakt fields
  const [traktFeed, setTraktFeed] = useState<TraktFeedOption>('trending');
  const [traktListInput, setTraktListInput] = useState('');
  // TMDB fields
  const [tmdbFeed, setTmdbFeed] = useState<TmdbFeedOption>('discover');
  const [tmdbIdInput, setTmdbIdInput] = useState('');
  const [tmdbSort, setTmdbSort] = useState('popularity.desc');
  const [selectedGenreIds, setSelectedGenreIds] = useState<string[]>([]);
  const [tmdbMinRating, setTmdbMinRating] = useState('');
  const [tmdbMinYear, setTmdbMinYear] = useState('');
  const [tmdbMaxYear, setTmdbMaxYear] = useState('');
  const [tmdbLanguage, setTmdbLanguage] = useState('');

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const loadManualRows = useCallback(async () => {
    setIsLoadingManual(true);
    try {
      const list = await api.getManualHomeRows();
      setManualRows(list);
    } catch {
      setManualRows([]);
    } finally {
      setIsLoadingManual(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && activeTab === 'manual') {
      void loadManualRows();
    }
  }, [isOpen, activeTab, loadManualRows]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  // Debounced TMDB title search for manual Hero pinning
  useEffect(() => {
    if (!isOpen || activeTab !== 'hero') return;
    const trimmed = titleQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }
    let cancelled = false;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.search(trimmed, 1);
        if (!cancelled) {
          setSearchResults(
            (res?.results || [])
              .filter(item => Boolean(item.backdropUrl || item.posterUrl))
              .slice(0, 10)
          );
        }
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 260);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [titleQuery, isOpen, activeTab]);

  const pinnedIds = useMemo(
    () => new Set(heroConfig.pinnedItems.map(item => item.id)),
    [heroConfig.pinnedItems]
  );

  const quickPickPool = useMemo(() => {
    const pool: NormalizedMediaStub[] = [];
    const seen = new Set<string>();
    const preferredIds =
      heroConfig.selectedRowIds.length > 0
        ? heroConfig.selectedRowIds
        : heroSourceRows.map(r => r.id);
    const byId = new Map(heroSourceRows.map(r => [r.id, r]));
    for (const rid of preferredIds) {
      const row = byId.get(rid);
      if (!row) continue;
      for (const item of row.items.slice(0, 8)) {
        if (!seen.has(item.id) && (item.backdropUrl || item.posterUrl)) {
          seen.add(item.id);
          pool.push(item);
        }
      }
    }
    return pool.slice(0, 18);
  }, [heroConfig.selectedRowIds, heroSourceRows]);

  const orderedRowItems = useMemo(() => {
    const byId = new Map(rowCatalog.map(r => [r.id, r]));
    const result: HomeRowMeta[] = [];
    const seen = new Set<string>();
    for (const id of rowOrder) {
      const meta = byId.get(id);
      if (meta && !seen.has(id)) {
        seen.add(id);
        result.push(meta);
      }
    }
    for (const meta of rowCatalog) {
      if (!seen.has(meta.id)) {
        seen.add(meta.id);
        result.push(meta);
      }
    }
    return result;
  }, [rowCatalog, rowOrder]);

  if (!isOpen) return null;

  const toggleHeroRow = (rowId: string) => {
    const exists = heroConfig.selectedRowIds.includes(rowId);
    const nextIds = exists
      ? heroConfig.selectedRowIds.filter(id => id !== rowId)
      : [...heroConfig.selectedRowIds, rowId];
    onChangeHeroConfig({ ...heroConfig, selectedRowIds: nextIds });
  };

  const moveHeroRow = (rowId: string, dir: -1 | 1) => {
    const idx = heroConfig.selectedRowIds.indexOf(rowId);
    if (idx < 0) return;
    const target = idx + dir;
    if (target < 0 || target >= heroConfig.selectedRowIds.length) return;
    const nextIds = [...heroConfig.selectedRowIds];
    [nextIds[idx], nextIds[target]] = [nextIds[target], nextIds[idx]];
    onChangeHeroConfig({ ...heroConfig, selectedRowIds: nextIds });
  };

  const togglePinTitle = (item: NormalizedMediaStub) => {
    if (pinnedIds.has(item.id)) {
      onChangeHeroConfig({
        ...heroConfig,
        pinnedItems: heroConfig.pinnedItems.filter(p => p.id !== item.id)
      });
    } else {
      onChangeHeroConfig({
        ...heroConfig,
        pinnedItems: [...heroConfig.pinnedItems, item]
      });
    }
  };

  const movePinnedItem = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= heroConfig.pinnedItems.length) return;
    const next = [...heroConfig.pinnedItems];
    [next[index], next[target]] = [next[target], next[index]];
    onChangeHeroConfig({ ...heroConfig, pinnedItems: next });
  };

  const moveFeedRow = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= orderedRowItems.length) return;
    const nextOrder = orderedRowItems.map(r => r.id);
    [nextOrder[index], nextOrder[target]] = [nextOrder[target], nextOrder[index]];
    onSaveHomeRows(nextOrder, rowVisibility);
  };

  const toggleFeedRowVisibility = (rowId: string) => {
    const nextOrder = orderedRowItems.map(r => r.id);
    const current = rowVisibility[rowId] !== false;
    onSaveHomeRows(nextOrder, { ...rowVisibility, [rowId]: !current });
  };

  const toggleTmdbGenre = (genreId: string) => {
    setSelectedGenreIds(prev =>
      prev.includes(genreId) ? prev.filter(g => g !== genreId) : [...prev, genreId]
    );
  };

  const submitManualRow = async (payload: Parameters<typeof api.createManualHomeRow>[0], resetForm: boolean) => {
    setManualError(null);
    setManualSuccess(null);
    setIsSubmittingManual(true);
    try {
      const created = await api.createManualHomeRow(payload);
      await loadManualRows();
      await onManualRowsChange?.();
      setManualSuccess(`Added "${created.row.title}" (${created.previewCount} titles loaded).`);
      if (resetForm) {
        setRowTitle('');
        setMdblistInput('');
        setTraktListInput('');
        setTmdbIdInput('');
        setSelectedGenreIds([]);
        setTmdbMinRating('');
        setTmdbMinYear('');
        setTmdbMaxYear('');
        setTmdbLanguage('');
      }
    } catch (err: any) {
      setManualError(err?.message || 'Failed to add manual row.');
    } finally {
      setIsSubmittingManual(false);
    }
  };

  const handleCreateManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = rowTitle.trim();
    if (!trimmedTitle) {
      setManualError('Enter a row title.');
      return;
    }

    if (provider === 'mdblist') {
      await submitManualRow(
        {
          title: trimmedTitle,
          provider: 'mdblist',
          mediaType: rowMediaType,
          mdblistInput: mdblistInput.trim(),
          mdblistSort,
          mdblistOrder
        },
        true
      );
      return;
    }

    if (provider === 'trakt') {
      await submitManualRow(
        {
          title: trimmedTitle,
          provider: 'trakt',
          mediaType: traktFeed === 'boxoffice' ? 'movie' : rowMediaType,
          traktFeed,
          traktListSlug: traktFeed === 'list' ? traktListInput.trim() : undefined
        },
        true
      );
      return;
    }

    await submitManualRow(
      {
        title: trimmedTitle,
        provider: 'tmdb',
        mediaType:
          tmdbFeed === 'now_playing' || tmdbFeed === 'upcoming' || tmdbFeed === 'collection'
            ? 'movie'
            : rowMediaType,
        tmdbFeed,
        tmdbId: tmdbFeed === 'list' || tmdbFeed === 'collection' ? tmdbIdInput.trim() : undefined,
        tmdbSort,
        tmdbGenres: selectedGenreIds.length > 0 ? selectedGenreIds.join(',') : undefined,
        tmdbMinRating: tmdbMinRating ? Number(tmdbMinRating) : undefined,
        tmdbMinYear: tmdbMinYear ? Number(tmdbMinYear) : undefined,
        tmdbMaxYear: tmdbMaxYear ? Number(tmdbMaxYear) : undefined,
        tmdbLanguage: tmdbLanguage.trim() || undefined
      },
      true
    );
  };

  const handleToggleManualRow = async (rowId: string, currentEnabled: boolean) => {
    setBusyRowId(rowId);
    setManualError(null);
    try {
      await api.updateManualHomeRow(rowId, { enabled: !currentEnabled });
      await loadManualRows();
      await onManualRowsChange?.();
    } catch (err: any) {
      setManualError(err?.message || 'Failed to update row.');
    } finally {
      setBusyRowId(null);
    }
  };

  const handleDeleteManualRow = async (rowId: string) => {
    setBusyRowId(rowId);
    setManualError(null);
    try {
      await api.deleteManualHomeRow(rowId);
      await loadManualRows();
      await onManualRowsChange?.();
    } catch (err: any) {
      setManualError(err?.message || 'Failed to delete row.');
    } finally {
      setBusyRowId(null);
    }
  };

  const describeManualRow = (row: (typeof manualRows)[number]): string => {
    const mt = row.mediaType === 'movie' ? 'Movies' : row.mediaType === 'tv' ? 'Series' : 'All';
    if (row.provider === 'mdblist') {
      const ref = row.mdblistSlug || (row.mdblistId ? `ID #${row.mdblistId}` : 'MDBList');
      return `MDBList · ${ref} · ${mt}`;
    }
    if (row.provider === 'trakt') {
      const feed =
        row.traktFeed === 'list'
          ? row.traktListSlug || row.traktListId || 'Custom List'
          : (row.traktFeed || 'trending').replace(/_/g, ' ');
      return `Trakt · ${feed} · ${mt}`;
    }
    const feed = (row.tmdbFeed || 'discover').replace(/_/g, ' ');
    const extra = row.tmdbId ? ` #${row.tmdbId}` : '';
    return `TMDB · ${feed}${extra} · ${mt}`;
  };

  const selectedRowSet = new Set(heroConfig.selectedRowIds);
  const orderedHeroSourceRows = [
    ...heroConfig.selectedRowIds
      .map(id => heroSourceRows.find(r => r.id === id))
      .filter((r): r is HeroSourceRowOption => Boolean(r)),
    ...heroSourceRows.filter(r => !selectedRowSet.has(r.id))
  ];

  const pickerList = titleQuery.trim().length >= 2 ? searchResults : quickPickPool;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Manage Hero and Home Rows"
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-card)] shadow-2xl flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-[var(--accent-pineapple)] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold font-display text-white truncate">
                Manage Hero &amp; Home Rows
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                Customize Hero slides, reorder your Home feed, or manually add MDBList, Trakt &amp; TMDB rows
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close manager"
            className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented Tabs */}
        <div className="px-5 pt-3 pb-3 border-b border-white/[0.06] flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-1 p-1 bg-black/40 border border-white/10 rounded-xl overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveTab('hero')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'hero'
                  ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Hero Showcase</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('rows')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'rows'
                  ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Home Feed Rows</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('manual')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'manual'
                  ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Manual Rows</span>
            </button>
          </div>

          {activeTab === 'hero' && (
            <button
              type="button"
              onClick={() => onChangeHeroConfig(DEFAULT_HOME_HERO_CONFIG)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-zinc-300 hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Hero</span>
            </button>
          )}
          {activeTab === 'rows' && (
            <button
              type="button"
              onClick={onResetHomeRows}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-zinc-300 hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Rows</span>
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-6">
          {activeTab === 'hero' ? (
            <>
              {/* Hero Mode & Slide Count */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-zinc-300">Hero Source Mode</span>
                  <div className="flex items-center gap-1 p-1 bg-black/40 border border-white/10 rounded-xl w-fit flex-wrap">
                    {(
                      [
                        { id: 'pinned_and_rows', label: 'Pinned + Rows' },
                        { id: 'rows', label: 'Selected Rows' },
                        { id: 'pinned_only', label: 'Manual Pins Only' }
                      ] as const
                    ).map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeHeroConfig({ ...heroConfig, mode: opt.id })}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          heroConfig.mode === opt.id
                            ? 'bg-white text-black font-bold'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-zinc-300">Max Slides</span>
                  <div className="flex items-center gap-1 p-1 bg-black/40 border border-white/10 rounded-xl w-fit">
                    {[5, 8, 12, 16].map(count => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => onChangeHeroConfig({ ...heroConfig, maxSlides: count })}
                        className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold tabular-nums transition-colors cursor-pointer ${
                          heroConfig.maxSlides === count
                            ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Manual Hero Row Selection */}
              {heroConfig.mode !== 'pinned_only' && (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">
                      Rows Feeding the Hero ({heroConfig.selectedRowIds.length} active)
                    </span>
                    <span className="text-[11px] text-zinc-500">
                      Top rows appear first in rotation
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    {orderedHeroSourceRows.map(row => {
                      const isSelected = selectedRowSet.has(row.id);
                      const selIdx = heroConfig.selectedRowIds.indexOf(row.id);
                      return (
                        <div
                          key={row.id}
                          className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border transition-colors ${
                            isSelected
                              ? 'bg-white/[0.06] border-[var(--accent-pineapple)]/40'
                              : 'bg-black/30 border-white/[0.06]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleHeroRow(row.id)}
                            className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <span
                              className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                isSelected
                                  ? 'bg-[var(--accent-pineapple)] border-[var(--accent-pineapple)] text-black'
                                  : 'border-white/20 text-transparent'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                            </span>
                            <div className="min-w-0">
                              <span className={`text-xs font-semibold block truncate ${isSelected ? 'text-white' : 'text-zinc-400'}`}>
                                {row.label}
                              </span>
                              <span className="text-[11px] text-zinc-500 tabular-nums">
                                {row.items.length} titles available
                              </span>
                            </div>
                          </button>

                          {isSelected && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={selIdx <= 0}
                                onClick={() => moveHeroRow(row.id, -1)}
                                aria-label={`Move ${row.label} up`}
                                className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 hover:text-white disabled:opacity-30 cursor-pointer"
                              >
                                <ChevronUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={selIdx >= heroConfig.selectedRowIds.length - 1}
                                onClick={() => moveHeroRow(row.id, 1)}
                                aria-label={`Move ${row.label} down`}
                                className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 hover:text-white disabled:opacity-30 cursor-pointer"
                              >
                                <ChevronDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Manual Pinned Titles */}
              {heroConfig.mode !== 'rows' && (
                <div className="flex flex-col gap-3 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Pin className="w-3.5 h-3.5 text-[var(--accent-pineapple)]" />
                      <span className="text-xs font-bold text-white">
                        Manually Selected Hero Titles ({heroConfig.pinnedItems.length})
                      </span>
                    </div>
                    {heroConfig.pinnedItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onChangeHeroConfig({ ...heroConfig, pinnedItems: [] })}
                        className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Clear Pins</span>
                      </button>
                    )}
                  </div>

                  {heroConfig.pinnedItems.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      {heroConfig.pinnedItems.map((item, idx) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl bg-white/[0.06] border border-white/10"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <span className="text-[11px] font-mono text-zinc-500 w-4 text-center tabular-nums">
                              {idx + 1}
                            </span>
                            <div className="w-12 aspect-video rounded-md overflow-hidden bg-zinc-900 shrink-0">
                              <MediaImage
                                src={item.backdropUrl || item.posterUrl}
                                alt={item.title}
                                aspectRatio="backdrop"
                                mediaType={item.mediaType}
                                title={item.title}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">{item.title}</div>
                              <div className="text-[11px] text-zinc-400 tabular-nums">
                                {item.mediaType === 'tv' ? 'Series' : 'Movie'}
                                {item.year ? ` · ${item.year}` : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => movePinnedItem(idx, -1)}
                              aria-label={`Move ${item.title} up`}
                              className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 disabled:opacity-30 cursor-pointer"
                            >
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === heroConfig.pinnedItems.length - 1}
                              onClick={() => movePinnedItem(idx, 1)}
                              aria-label={`Move ${item.title} down`}
                              className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 disabled:opacity-30 cursor-pointer"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => togglePinTitle(item)}
                              aria-label={`Remove ${item.title} from hero`}
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Search or Quick-Pick Titles to Pin */}
                  <div className="relative flex items-center">
                    <Search className="absolute left-3 w-4 h-4 text-zinc-500 pointer-events-none" />
                    <input
                      type="text"
                      value={titleQuery}
                      onChange={e => setTitleQuery(e.target.value)}
                      placeholder="Search any movie or series to pin to Hero..."
                      className="w-full pl-9 pr-8 py-2 rounded-xl bg-black/45 border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[var(--accent-pineapple)]"
                    />
                    {titleQuery && (
                      <button
                        type="button"
                        onClick={() => setTitleQuery('')}
                        aria-label="Clear title search"
                        className="absolute right-2.5 text-zinc-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {isSearching ? (
                      <div className="col-span-full py-6 text-center text-xs text-zinc-500">
                        Searching catalog...
                      </div>
                    ) : pickerList.length > 0 ? (
                      pickerList.map(item => {
                        const isPinned = pinnedIds.has(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => togglePinTitle(item)}
                            className={`flex items-center gap-2.5 p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                              isPinned
                                ? 'bg-[var(--accent-pineapple)]/15 border-[var(--accent-pineapple)]/50'
                                : 'bg-black/35 border-white/[0.07] hover:bg-white/[0.06]'
                            }`}
                          >
                            <div className="w-12 aspect-video rounded-md overflow-hidden bg-zinc-900 shrink-0">
                              <MediaImage
                                src={item.backdropUrl || item.posterUrl}
                                alt={item.title}
                                aspectRatio="backdrop"
                                mediaType={item.mediaType}
                                title={item.title}
                              />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-semibold text-white truncate">{item.title}</div>
                              <div className="text-[10px] text-zinc-400 tabular-nums">
                                {item.mediaType === 'tv' ? 'Series' : 'Movie'}
                                {item.year ? ` · ${item.year}` : ''}
                              </div>
                            </div>
                            <span
                              className={`p-1.5 rounded-lg shrink-0 ${
                                isPinned
                                  ? 'bg-[var(--accent-pineapple)] text-black'
                                  : 'bg-white/[0.08] text-zinc-300'
                              }`}
                            >
                              {isPinned ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                            </span>
                          </button>
                        );
                      })
                    ) : (
                      <div className="col-span-full py-6 text-center text-xs text-zinc-500">
                        No matching titles found.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : activeTab === 'rows' ? (
            /* Home Feed Rows Reorder & Visibility */
            <div className="flex flex-col gap-2">
              <p className="text-xs text-zinc-400 mb-1">
                Reorder or hide rows on your Home screen. Changes apply immediately.
              </p>
              {orderedRowItems.map((row, idx) => {
                const isVisible = rowVisibility[row.id] !== false;
                return (
                  <div
                    key={row.id}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border transition-colors ${
                      isVisible
                        ? 'bg-white/[0.04] border-white/10'
                        : 'bg-black/30 border-white/[0.05] opacity-60'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="text-[11px] font-mono text-zinc-500 w-5 text-center tabular-nums">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold text-white truncate">
                          {row.label}
                        </div>
                        <div className="text-[11px] text-zinc-500 truncate">{row.description}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleFeedRowVisibility(row.id)}
                        title={isVisible ? 'Hide row' : 'Show row'}
                        aria-label={`${isVisible ? 'Hide' : 'Show'} ${row.label}`}
                        className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                          isVisible
                            ? 'bg-white/[0.06] border-white/10 text-zinc-200 hover:text-white'
                            : 'bg-black/40 border-white/5 text-zinc-500 hover:text-zinc-200'
                        }`}
                      >
                        {isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveFeedRow(idx, -1)}
                        aria-label={`Move ${row.label} up`}
                        className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === orderedRowItems.length - 1}
                        onClick={() => moveFeedRow(idx, 1)}
                        aria-label={`Move ${row.label} down`}
                        className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Manual Home Rows Builder (MDBList · Trakt · TMDB) */
            <div className="flex flex-col gap-5">
              {/* Quick-Add Presets */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-bold text-white">Quick Add Presets</span>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_MANUAL_PRESETS.map(preset => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={isSubmittingManual}
                      onClick={() => void submitManualRow(preset.payload, false)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/40 hover:bg-white/[0.08] border border-white/10 text-[11px] font-medium text-zinc-200 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-3 h-3 text-[var(--accent-pineapple)]" />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Manual Row Form */}
              <form
                onSubmit={handleCreateManualSubmit}
                className="flex flex-col gap-3.5 p-4 rounded-xl bg-black/35 border border-white/10"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">Add Custom Row</span>
                  <div className="flex items-center gap-1 p-1 bg-black/50 border border-white/10 rounded-lg w-fit">
                    {(
                      [
                        { id: 'mdblist', label: 'MDBList' },
                        { id: 'trakt', label: 'Trakt' },
                        { id: 'tmdb', label: 'TMDB' }
                      ] as const
                    ).map(p => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setProvider(p.id);
                          setManualError(null);
                        }}
                        className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          provider === p.id
                            ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Title + Media Type */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="sm:col-span-2 flex flex-col gap-1">
                    <label className="text-[11px] font-semibold text-zinc-300">Row Title</label>
                    <input
                      type="text"
                      value={rowTitle}
                      onChange={e => setRowTitle(e.target.value)}
                      placeholder={
                        provider === 'mdblist'
                          ? 'e.g. Top Action Picks'
                          : provider === 'trakt'
                          ? 'e.g. Trakt Weekly Hits'
                          : 'e.g. Acclaimed Sci-Fi Films'
                      }
                      className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[var(--accent-pineapple)]"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-semibold text-zinc-300">Media Type</label>
                    <select
                      value={rowMediaType}
                      onChange={e => setRowMediaType(e.target.value as ManualMediaType)}
                      className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-[var(--accent-pineapple)]"
                    >
                      <option value="all">Movies &amp; Series</option>
                      <option value="movie">Movies Only</option>
                      <option value="tv">Series Only</option>
                    </select>
                  </div>
                </div>

                {/* Provider-Specific Fields */}
                {provider === 'mdblist' && (
                  <div className="flex flex-col gap-2.5">
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] font-semibold text-zinc-300">
                        MDBList Slug, URL, or Numeric ID
                      </label>
                      <input
                        type="text"
                        value={mdblistInput}
                        onChange={e => setMdblistInput(e.target.value)}
                        placeholder="user/list-slug or https://mdblist.com/lists/user/slug or 87667"
                        className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[var(--accent-pineapple)]"
                      />
                      <span className="text-[11px] text-zinc-500">
                        Public <span className="font-mono text-zinc-400">user/slug</span> and MDBList URLs work without an API key; numeric IDs use your Settings MDBList API key.
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="flex flex-col gap-1">
                        <label className="text-[11px] font-semibold text-zinc-300">Sort By</label>
                        <select
                          value={mdblistSort}
                          onChange={e => setMdblistSort(e.target.value as MdbSortOption)}
                          className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-[var(--accent-pineapple)]"
                        >
                          <option value="rank">List Rank</option>
                          <option value="score">MDBList Score</option>
                          <option value="imdbrating">IMDb Rating</option>
                          <option value="imdbvotes">IMDb Votes</option>
                          <option value="released">Release Date</option>
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="text-[11px] font-semibold text-zinc-300">Order</label>
                        <select
                          value={mdblistOrder}
                          onChange={e => setMdblistOrder(e.target.value as 'asc' | 'desc')}
                          className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-[var(--accent-pineapple)]"
                        >
                          <option value="asc">Ascending (Default #1 First)</option>
                          <option value="desc">Descending</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {provider === 'trakt' && (
                  <div className="flex flex-col gap-2.5">
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] font-semibold text-zinc-300">Trakt Feed</label>
                      <select
                        value={traktFeed}
                        onChange={e => setTraktFeed(e.target.value as TraktFeedOption)}
                        className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-[var(--accent-pineapple)]"
                      >
                        <option value="trending">Trending</option>
                        <option value="popular">Popular</option>
                        <option value="anticipated">Anticipated</option>
                        <option value="watched_weekly">Most Watched This Week</option>
                        <option value="played_weekly">Most Played This Week</option>
                        <option value="boxoffice">Box Office</option>
                        <option value="list">Custom Trakt User / List</option>
                      </select>
                    </div>
                    {traktFeed === 'list' ? (
                      <div className="flex flex-col gap-1">
                        <label className="text-[11px] font-semibold text-zinc-300">
                          Trakt List URL, username/slug, or List ID
                        </label>
                        <input
                          type="text"
                          value={traktListInput}
                          onChange={e => setTraktListInput(e.target.value)}
                          placeholder="https://trakt.tv/users/username/lists/list-slug or username/list-slug"
                          className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[var(--accent-pineapple)]"
                        />
                        <span className="text-[11px] text-zinc-500">
                          Custom Trakt user/list lookups require a Trakt Client ID in Settings. Standard Trakt feeds work immediately.
                        </span>
                      </div>
                    ) : (
                      <span className="text-[11px] text-zinc-500">
                        Live Trakt feed (resolves via Trakt API when Client ID is configured, or live TMDB equivalents automatically).
                      </span>
                    )}
                  </div>
                )}

                {provider === 'tmdb' && (
                  <div className="flex flex-col gap-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="flex flex-col gap-1">
                        <label className="text-[11px] font-semibold text-zinc-300">TMDB Mode</label>
                        <select
                          value={tmdbFeed}
                          onChange={e => setTmdbFeed(e.target.value as TmdbFeedOption)}
                          className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-[var(--accent-pineapple)]"
                        >
                          <option value="discover">Custom Discover Filters</option>
                          <option value="trending">Trending (Weekly)</option>
                          <option value="popular">Popular</option>
                          <option value="top_rated">Top Rated</option>
                          <option value="now_playing">In Theaters</option>
                          <option value="upcoming">Upcoming Releases</option>
                          <option value="list">TMDB List ID</option>
                          <option value="collection">TMDB Franchise Collection ID</option>
                        </select>
                      </div>

                      {(tmdbFeed === 'list' || tmdbFeed === 'collection') && (
                        <div className="flex flex-col gap-1">
                          <label className="text-[11px] font-semibold text-zinc-300">
                            TMDB {tmdbFeed === 'list' ? 'List' : 'Collection'} ID
                          </label>
                          <input
                            type="text"
                            value={tmdbIdInput}
                            onChange={e => setTmdbIdInput(e.target.value)}
                            placeholder={tmdbFeed === 'list' ? 'e.g. 8246835' : 'e.g. 1241'}
                            className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[var(--accent-pineapple)]"
                          />
                        </div>
                      )}

                      {tmdbFeed === 'discover' && (
                        <div className="flex flex-col gap-1">
                          <label className="text-[11px] font-semibold text-zinc-300">Sort By</label>
                          <select
                            value={tmdbSort}
                            onChange={e => setTmdbSort(e.target.value)}
                            className="px-3 py-2 rounded-lg bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-[var(--accent-pineapple)]"
                          >
                            <option value="popularity.desc">Most Popular</option>
                            <option value="vote_average.desc">Highest Rated</option>
                            <option value="release_date.desc">Newest Releases</option>
                            <option value="vote_count.desc">Most Voted</option>
                          </select>
                        </div>
                      )}
                    </div>

                    {tmdbFeed === 'discover' && (
                      <>
                        <div className="flex flex-col gap-1.5">
                          <label className="text-[11px] font-semibold text-zinc-300">
                            Genres (Optional)
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {TMDB_GENRE_CHIPS.map(g => {
                              const active = selectedGenreIds.includes(g.id);
                              return (
                                <button
                                  key={g.id}
                                  type="button"
                                  onClick={() => toggleTmdbGenre(g.id)}
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-[var(--accent-pineapple)] text-black border-[var(--accent-pineapple)] font-bold'
                                      : 'bg-black/40 text-zinc-300 border-white/10 hover:bg-white/[0.08]'
                                  }`}
                                >
                                  {g.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          <div className="flex flex-col gap-1">
                            <label className="text-[11px] font-semibold text-zinc-300">Min Rating</label>
                            <select
                              value={tmdbMinRating}
                              onChange={e => setTmdbMinRating(e.target.value)}
                              className="px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-[var(--accent-pineapple)]"
                            >
                              <option value="">Any</option>
                              <option value="6.5">6.5+</option>
                              <option value="7">7.0+</option>
                              <option value="7.5">7.5+</option>
                              <option value="8">8.0+</option>
                            </select>
                          </div>
                          <div className="flex flex-col gap-1">
                            <label className="text-[11px] font-semibold text-zinc-300">Year From</label>
                            <input
                              type="number"
                              min={1920}
                              max={2030}
                              value={tmdbMinYear}
                              onChange={e => setTmdbMinYear(e.target.value)}
                              placeholder="2015"
                              className="px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[var(--accent-pineapple)]"
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <label className="text-[11px] font-semibold text-zinc-300">Year To</label>
                            <input
                              type="number"
                              min={1920}
                              max={2030}
                              value={tmdbMaxYear}
                              onChange={e => setTmdbMaxYear(e.target.value)}
                              placeholder="2026"
                              className="px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[var(--accent-pineapple)]"
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <label className="text-[11px] font-semibold text-zinc-300">Language</label>
                            <input
                              type="text"
                              value={tmdbLanguage}
                              onChange={e => setTmdbLanguage(e.target.value)}
                              placeholder="en, ko, ja..."
                              className="px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[var(--accent-pineapple)]"
                            />
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {manualError && (
                  <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{manualError}</span>
                  </div>
                )}

                {manualSuccess && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-200">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{manualSuccess}</span>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isSubmittingManual}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--accent-pineapple)] hover:brightness-110 text-black text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isSubmittingManual ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Resolving &amp; Adding...</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Manual Row</span>
                      </>
                    )}
                  </button>
                </div>
              </form>

              {/* Saved Manual Home Rows */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">
                    Your Manual Home Rows ({manualRows.length})
                  </span>
                  <span className="text-[11px] text-zinc-500">
                    Shown inside the Manual Rows section on Home
                  </span>
                </div>

                {isLoadingManual ? (
                  <div className="py-6 text-center text-xs text-zinc-500">Loading manual rows...</div>
                ) : manualRows.length === 0 ? (
                  <div className="py-6 px-4 rounded-xl border border-dashed border-white/10 text-center text-xs text-zinc-400">
                    No manual Home rows yet. Use a preset above or add one from MDBList, Trakt, or TMDB.
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {manualRows.map(row => {
                      const isBusy = busyRowId === row.id;
                      return (
                        <div
                          key={row.id}
                          className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border transition-colors ${
                            row.enabled
                              ? 'bg-white/[0.04] border-white/10'
                              : 'bg-black/30 border-white/[0.05] opacity-60'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="px-1.5 py-0.5 rounded bg-white/[0.08] text-[10px] font-mono uppercase text-[var(--accent-pineapple)] shrink-0">
                                {row.provider}
                              </span>
                              <span className="text-xs sm:text-sm font-semibold text-white truncate">
                                {row.title}
                              </span>
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                              {describeManualRow(row)}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleManualRow(row.id, row.enabled)}
                              title={row.enabled ? 'Hide from Home' : 'Show on Home'}
                              aria-label={`${row.enabled ? 'Hide' : 'Show'} ${row.title}`}
                              className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-zinc-200 hover:text-white cursor-pointer disabled:opacity-40"
                            >
                              {row.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteManualRow(row.id)}
                              title="Delete manual row"
                              aria-label={`Delete ${row.title}`}
                              className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-rose-500/20 border border-white/10 text-zinc-300 hover:text-rose-300 cursor-pointer disabled:opacity-40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-between gap-3 bg-black/30 shrink-0">
          <span className="text-[11px] text-zinc-400">
            Changes save automatically
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
