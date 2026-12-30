import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  ChevronUp,
  ChevronDown,
  RotateCcw,
  Pin,
  Search,
  Plus,
  Check,
  SlidersHorizontal,
  Trash2
} from 'lucide-react';
import { NormalizedMediaStub } from '../../types/index.js';
import { api } from '../../services/api.js';
import { MediaImage } from '../common/MediaImage.js';

export type HeroViewSelectionMode = 'rows' | 'pinned_and_rows' | 'pinned_only';

export interface HeroViewConfig {
  mode: HeroViewSelectionMode;
  selectedRowIds: string[];
  pinnedItems: NormalizedMediaStub[];
  maxSlides: number;
}

export interface HeroRowSourceOption {
  id: string;
  label: string;
  items: NormalizedMediaStub[];
}

const STORAGE_PREFIX = 'pineapple_heroview_config_v1:';

export function createDefaultHeroViewConfig(defaultMaxSlides = 6): HeroViewConfig {
  return {
    mode: 'pinned_and_rows',
    selectedRowIds: [],
    pinnedItems: [],
    maxSlides: defaultMaxSlides
  };
}

export function loadHeroViewConfig(scopeKey: string, defaultMaxSlides = 6): HeroViewConfig {
  const fallback = createDefaultHeroViewConfig(defaultMaxSlides);
  if (typeof window === 'undefined' || !scopeKey) return fallback;
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${scopeKey}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const mode: HeroViewSelectionMode =
      parsed?.mode === 'rows' || parsed?.mode === 'pinned_only' || parsed?.mode === 'pinned_and_rows'
        ? parsed.mode
        : 'pinned_and_rows';
    const selectedRowIds = Array.isArray(parsed?.selectedRowIds)
      ? parsed.selectedRowIds.filter((id: unknown): id is string => typeof id === 'string')
      : [];
    const pinnedItems = Array.isArray(parsed?.pinnedItems)
      ? parsed.pinnedItems.filter(
          (item: any): item is NormalizedMediaStub =>
            Boolean(item && typeof item.id === 'string' && typeof item.title === 'string')
        )
      : [];
    const maxSlides =
      typeof parsed?.maxSlides === 'number' && parsed.maxSlides >= 1 && parsed.maxSlides <= 20
        ? parsed.maxSlides
        : defaultMaxSlides;
    return { mode, selectedRowIds, pinnedItems, maxSlides };
  } catch {
    return fallback;
  }
}

export function saveHeroViewConfig(scopeKey: string, config: HeroViewConfig): void {
  if (typeof window === 'undefined' || !scopeKey) return;
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${scopeKey}`, JSON.stringify(config));
  } catch {}
}

/**
 * Resolves the Hero carousel slides from a HeroViewConfig and the view's live rows.
 * Falls back cleanly to fallbackItems so a HeroView is never blank.
 */
export function resolveHeroViewSlides(
  config?: HeroViewConfig,
  sourceRows?: HeroRowSourceOption[],
  fallbackItems?: NormalizedMediaStub[]
): NormalizedMediaStub[] {
  const cfg = config || createDefaultHeroViewConfig();
  const rows = Array.isArray(sourceRows) ? sourceRows : [];
  const fallbacks = Array.isArray(fallbackItems) ? fallbackItems : [];
  const maxSlides = Math.max(1, Math.min(20, cfg.maxSlides || 6));
  const seen = new Set<string>();
  const out: NormalizedMediaStub[] = [];

  const pushItem = (item: NormalizedMediaStub | undefined) => {
    if (!item || !item.id || seen.has(item.id)) return;
    if (!item.posterUrl && !item.backdropUrl) return;
    seen.add(item.id);
    out.push(item);
  };

  if (cfg.mode !== 'rows' && Array.isArray(cfg.pinnedItems) && cfg.pinnedItems.length > 0) {
    for (const pinned of cfg.pinnedItems) {
      pushItem(pinned);
      if (out.length >= maxSlides) return out;
    }
  }

  if (cfg.mode === 'pinned_only') {
    if (out.length > 0) return out;
    for (const fb of fallbacks) {
      pushItem(fb);
      if (out.length >= maxSlides) break;
    }
    return out;
  }

  const rowMap = new Map(rows.map(r => [r.id, r]));
  const activeRows =
    Array.isArray(cfg.selectedRowIds) && cfg.selectedRowIds.length > 0
      ? cfg.selectedRowIds
          .map(id => rowMap.get(id))
          .filter((r): r is HeroRowSourceOption => Boolean(r && Array.isArray(r.items) && r.items.length > 0))
      : [];

  if (activeRows.length > 0) {
    const queues = activeRows.map(row => {
      const items = Array.isArray(row.items) ? row.items : [];
      const withPoster = items.filter(i => Boolean(i.posterUrl));
      const backdropOnly = items.filter(i => !i.posterUrl && Boolean(i.backdropUrl));
      return [...withPoster, ...backdropOnly];
    });
    const maxLen = Math.max(...queues.map(q => q.length), 0);
    for (let depth = 0; depth < maxLen && out.length < maxSlides; depth++) {
      for (const q of queues) {
        if (depth < q.length) {
          pushItem(q[depth]);
          if (out.length >= maxSlides) break;
        }
      }
    }
  } else {
    for (const fb of fallbacks) {
      pushItem(fb);
      if (out.length >= maxSlides) break;
    }
    if (out.length < maxSlides) {
      for (const row of rows) {
        const rowItems = Array.isArray(row.items) ? row.items : [];
        for (const item of rowItems) {
          pushItem(item);
          if (out.length >= maxSlides) break;
        }
        if (out.length >= maxSlides) break;
      }
    }
  }

  return out;
}

interface HeroRowPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  config: HeroViewConfig;
  defaultMaxSlides?: number;
  sourceRows: HeroRowSourceOption[];
  onChangeConfig: (next: HeroViewConfig) => void;
}

export const HeroRowPickerModal: React.FC<HeroRowPickerModalProps> = ({
  isOpen,
  onClose,
  title,
  config,
  defaultMaxSlides = 6,
  sourceRows,
  onChangeConfig
}) => {
  const [titleQuery, setTitleQuery] = useState('');
  const [searchResults, setSearchResults] = useState<NormalizedMediaStub[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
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
  }, [titleQuery, isOpen]);

  const pinnedIds = useMemo(
    () => new Set(config.pinnedItems.map(item => item.id)),
    [config.pinnedItems]
  );

  const quickPickPool = useMemo(() => {
    const pool: NormalizedMediaStub[] = [];
    const seen = new Set<string>();
    const preferredIds =
      config.selectedRowIds.length > 0
        ? config.selectedRowIds
        : sourceRows.map(r => r.id);
    const byId = new Map(sourceRows.map(r => [r.id, r]));
    for (const rid of preferredIds) {
      const row = byId.get(rid);
      if (!row) continue;
      for (const item of row.items.slice(0, 6)) {
        if (!seen.has(item.id) && (item.backdropUrl || item.posterUrl)) {
          seen.add(item.id);
          pool.push(item);
        }
      }
    }
    return pool.slice(0, 16);
  }, [config.selectedRowIds, sourceRows]);

  if (!isOpen) return null;

  const selectedSet = new Set(config.selectedRowIds);
  const orderedRows: HeroRowSourceOption[] = [
    ...config.selectedRowIds
      .map(id => sourceRows.find(r => r.id === id))
      .filter((r): r is HeroRowSourceOption => Boolean(r)),
    ...sourceRows.filter(r => !selectedSet.has(r.id))
  ];

  const toggleRow = (rowId: string) => {
    const exists = config.selectedRowIds.includes(rowId);
    const nextIds = exists
      ? config.selectedRowIds.filter(id => id !== rowId)
      : [...config.selectedRowIds, rowId];
    onChangeConfig({ ...config, selectedRowIds: nextIds });
  };

  const moveRow = (rowId: string, dir: -1 | 1) => {
    const idx = config.selectedRowIds.indexOf(rowId);
    if (idx < 0) return;
    const target = idx + dir;
    if (target < 0 || target >= config.selectedRowIds.length) return;
    const nextIds = [...config.selectedRowIds];
    [nextIds[idx], nextIds[target]] = [nextIds[target], nextIds[idx]];
    onChangeConfig({ ...config, selectedRowIds: nextIds });
  };

  const togglePinTitle = (item: NormalizedMediaStub) => {
    if (pinnedIds.has(item.id)) {
      onChangeConfig({
        ...config,
        pinnedItems: config.pinnedItems.filter(p => p.id !== item.id)
      });
    } else {
      onChangeConfig({
        ...config,
        pinnedItems: [...config.pinnedItems, item]
      });
    }
  };

  const movePinnedItem = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= config.pinnedItems.length) return;
    const next = [...config.pinnedItems];
    [next[index], next[target]] = [next[target], next[index]];
    onChangeConfig({ ...config, pinnedItems: next });
  };

  const pickerList = titleQuery.trim().length >= 2 ? searchResults : quickPickPool;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${title} Hero Row Selection`}
    >
      <div
        className="w-full max-w-2xl max-h-[86vh] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-card)] shadow-2xl flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-[var(--accent-pineapple)] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold font-display text-white truncate">
                {title} · Hero Rows
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                Select which rows or manually pinned titles appear in this Hero showcase
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onChangeConfig(createDefaultHeroViewConfig(defaultMaxSlides))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-xs text-zinc-300 hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close hero row selector"
              className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-5">
          {/* Source Mode & Slide Count */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-zinc-300">Hero Source Mode</span>
              <div className="flex items-center gap-1 p-1 bg-black/40 border border-white/10 rounded-xl w-fit flex-wrap">
                {(
                  [
                    { id: 'pinned_and_rows', label: 'Pinned + Rows' },
                    { id: 'rows', label: 'Selected Rows' },
                    { id: 'pinned_only', label: 'Pins Only' }
                  ] as const
                ).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeConfig({ ...config, mode: opt.id })}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      config.mode === opt.id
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
                {[4, 6, 8, 12].map(count => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => onChangeConfig({ ...config, maxSlides: count })}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold tabular-nums transition-colors cursor-pointer ${
                      config.maxSlides === count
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

          {/* Row Selection */}
          {config.mode !== 'pinned_only' && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">
                  Rows Feeding This Hero (
                  {config.selectedRowIds.length === 0
                    ? 'Default Auto'
                    : `${config.selectedRowIds.length} selected`}
                  )
                </span>
                {config.selectedRowIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChangeConfig({ ...config, selectedRowIds: [] })}
                    className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Use Default
                  </button>
                )}
              </div>

              {orderedRows.length > 0 ? (
                <div className="flex flex-col gap-1.5">
                  {orderedRows.map(row => {
                    const isSelected = selectedSet.has(row.id);
                    const selIdx = config.selectedRowIds.indexOf(row.id);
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
                          onClick={() => toggleRow(row.id)}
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
                            <span
                              className={`text-xs font-semibold block truncate ${
                                isSelected ? 'text-white' : 'text-zinc-300'
                              }`}
                            >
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
                              onClick={() => moveRow(row.id, -1)}
                              aria-label={`Move ${row.label} up`}
                              className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={selIdx >= config.selectedRowIds.length - 1}
                              onClick={() => moveRow(row.id, 1)}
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
              ) : (
                <div className="p-4 rounded-xl bg-black/30 border border-white/[0.06] text-xs text-zinc-400">
                  Rows are still loading. Once rows appear on this page, you can select them here.
                </div>
              )}
            </div>
          )}

          {/* Manual Pinned Titles */}
          {config.mode !== 'rows' && (
            <div className="flex flex-col gap-3 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Pin className="w-3.5 h-3.5 text-[var(--accent-pineapple)]" />
                  <span className="text-xs font-bold text-white">
                    Pinned Hero Titles ({config.pinnedItems.length})
                  </span>
                </div>
                {config.pinnedItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChangeConfig({ ...config, pinnedItems: [] })}
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear Pins</span>
                  </button>
                )}
              </div>

              {config.pinnedItems.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  {config.pinnedItems.map((item, idx) => (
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
                          disabled={idx === config.pinnedItems.length - 1}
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

              <div className="relative flex items-center">
                <Search className="absolute left-3 w-4 h-4 text-zinc-500 pointer-events-none" />
                <input
                  type="text"
                  value={titleQuery}
                  onChange={e => setTitleQuery(e.target.value)}
                  placeholder="Search any title to pin to this Hero..."
                  className="w-full pl-9 pr-8 py-2 rounded-xl bg-black/45 border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[var(--accent-pineapple)]"
                />
                {titleQuery && (
                  <button
                    type="button"
                    onClick={() => setTitleQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {isSearching ? (
                  <div className="col-span-full py-5 text-center text-xs text-zinc-500">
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
                  <div className="col-span-full py-5 text-center text-xs text-zinc-500">
                    No matching titles found.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-between gap-3 bg-black/30 shrink-0">
          <span className="text-[11px] text-zinc-400">Saved automatically for this Hero view</span>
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
