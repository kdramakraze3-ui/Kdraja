import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Search,
  FolderOpen,
  Film,
  Tv,
  ChevronRight,
  Check,
  Loader2,
  Layers,
  Plus,
  Sparkles
} from 'lucide-react';
import { NormalizedMediaStub } from '../../types/index.js';
import { api } from '../../services/api.js';
import {
  EnrichedXperienceFolder,
  EnrichedXperienceGroup,
  EnrichedXperienceSource
} from '../../utils/xperienceDistribution.js';

export interface PickedCatalogSelection {
  type: 'movie' | 'series';
  catalogId: string;
  displayName: string;
  genre?: string | null;
  groupSlug?: string;
  groupTitle?: string;
  folderSlug?: string;
  folderTitle?: string;
  previewItems: NormalizedMediaStub[];
}

interface CatalogPickerModalProps {
  isOpen: boolean;
  mode: 'catalog' | 'titles' | 'group-or-catalog';
  title?: string;
  subtitle?: string;
  /** Optional initial group slug to focus when opening from a hub */
  initialGroupSlug?: string;
  onClose: () => void;
  onSelectCatalog?: (selection: PickedCatalogSelection) => void;
  onSelectGroup?: (group: EnrichedXperienceGroup) => void;
  onSelectTitles?: (items: NormalizedMediaStub[], sourceLabel: string) => void;
}

export const CatalogPickerModal: React.FC<CatalogPickerModalProps> = ({
  isOpen,
  mode,
  title,
  subtitle,
  initialGroupSlug,
  onClose,
  onSelectCatalog,
  onSelectGroup,
  onSelectTitles
}) => {
  const [groups, setGroups] = useState<EnrichedXperienceGroup[]>([]);
  const [homeManifestCatalogs, setHomeManifestCatalogs] = useState<
    Array<{ id: string; type: 'movie' | 'series'; name: string; groupLabel: string }>
  >([]);
  const [loadingTree, setLoadingTree] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [mediaFilter, setMediaFilter] = useState<'all' | 'movie' | 'series'>('all');

  const [selectedGroupId, setSelectedGroupId] = useState<string>('home-manifest');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [activeCatalog, setActiveCatalog] = useState<{
    type: 'movie' | 'series';
    catalogId: string;
    displayName: string;
    genre?: string | null;
    groupSlug?: string;
    groupTitle?: string;
    folderSlug?: string;
    folderTitle?: string;
  } | null>(null);

  const [previewItems, setPreviewItems] = useState<NormalizedMediaStub[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [selectedTitleIds, setSelectedTitleIds] = useState<Set<string>>(new Set());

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
    let active = true;
    setLoadingTree(true);
    setSelectedTitleIds(new Set());

    Promise.all([
      api.getXperienceGroups(false).catch(() => ({ groups: [] })),
      api.getXperienceHomeCatalogs(false).catch(() => ({ catalogs: [] }))
    ])
      .then(([grpRes, homeRes]) => {
        if (!active) return;
        const loadedGroups: EnrichedXperienceGroup[] = grpRes?.groups || [];
        setGroups(loadedGroups);
        setHomeManifestCatalogs(homeRes?.catalogs || []);

        if (initialGroupSlug) {
          const match = loadedGroups.find(
            g =>
              g.slug.toLowerCase() === initialGroupSlug.toLowerCase() ||
              g.id.toLowerCase() === initialGroupSlug.toLowerCase()
          );
          if (match) {
            setSelectedGroupId(match.id);
            setSelectedFolderId(match.folders[0]?.id || null);
            return;
          }
        }
        if (loadedGroups.length > 0 && selectedGroupId === 'home-manifest') {
          setSelectedGroupId(loadedGroups[0].id);
          setSelectedFolderId(loadedGroups[0].folders[0]?.id || null);
        }
      })
      .finally(() => {
        if (active) setLoadingTree(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, initialGroupSlug]);

  const selectedGroup = useMemo(
    () => groups.find(g => g.id === selectedGroupId) || null,
    [groups, selectedGroupId]
  );

  const selectedFolder = useMemo(() => {
    if (!selectedGroup) return null;
    return (
      selectedGroup.folders.find(f => f.id === selectedFolderId) ||
      selectedGroup.folders[0] ||
      null
    );
  }, [selectedGroup, selectedFolderId]);

  const loadCatalogPreview = async (cat: {
    type: 'movie' | 'series';
    catalogId: string;
    displayName: string;
    genre?: string | null;
    groupSlug?: string;
    groupTitle?: string;
    folderSlug?: string;
    folderTitle?: string;
  }) => {
    setActiveCatalog(cat);
    setPreviewLoading(true);
    setPreviewItems([]);
    try {
      const res = await api.getXperienceCatalogItems(cat.type, cat.catalogId, {
        genre: cat.genre || undefined
      });
      setPreviewItems(res?.items || []);
    } catch {
      setPreviewItems([]);
    } finally {
      setPreviewLoading(false);
    }
  };

  // Search across all 19 groups, 355 folders, 722 catalog sources, and 27 Home manifest catalogs
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const hits: Array<{
      key: string;
      type: 'movie' | 'series';
      catalogId: string;
      displayName: string;
      genre?: string | null;
      groupSlug?: string;
      groupTitle: string;
      folderSlug?: string;
      folderTitle: string;
    }> = [];

    for (const g of groups) {
      for (const f of g.folders) {
        for (const s of f.sources) {
          if (mediaFilter !== 'all' && s.type !== mediaFilter) continue;
          if (
            s.displayName.toLowerCase().includes(q) ||
            s.catalogId.toLowerCase().includes(q) ||
            f.title.toLowerCase().includes(q) ||
            g.title.toLowerCase().includes(q)
          ) {
            hits.push({
              key: `${g.id}:${f.id}:${s.order}:${s.type}:${s.catalogId}`,
              type: s.type,
              catalogId: s.catalogId,
              displayName: s.displayName,
              genre: s.genre,
              groupSlug: g.slug,
              groupTitle: g.title,
              folderSlug: f.slug,
              folderTitle: f.title
            });
          }
        }
      }
    }

    for (const hc of homeManifestCatalogs) {
      if (mediaFilter !== 'all' && hc.type !== mediaFilter) continue;
      if (hc.name.toLowerCase().includes(q) || hc.id.toLowerCase().includes(q)) {
        hits.push({
          key: `home:${hc.type}:${hc.id}`,
          type: hc.type,
          catalogId: hc.id,
          displayName: hc.name,
          groupTitle: 'Home Manifest',
          folderTitle: hc.groupLabel || 'Home'
        });
      }
    }

    return hits.slice(0, 60);
  }, [searchQuery, groups, homeManifestCatalogs, mediaFilter]);

  const toggleTitlePick = (item: NormalizedMediaStub) => {
    setSelectedTitleIds(prev => {
      const next = new Set(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  };

  const handleConfirmSelectedTitles = () => {
    if (!onSelectTitles) return;
    const picked = previewItems.filter(i => selectedTitleIds.has(i.id));
    if (picked.length === 0) return;
    onSelectTitles(picked, activeCatalog?.displayName || 'Xperience Catalog');
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-6 bg-black/85 backdrop-blur-md animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Catalog Picker'}
    >
      <div className="relative w-full max-w-6xl max-h-[92vh] bg-[#0b0c11] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 bg-[#0f1017]">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold font-display text-white">
              {title || (mode === 'titles' ? 'Pick Titles from Xperience Catalogs' : 'Select Xperience Catalog')}
            </h2>
            <p className="text-xs text-stone-400">
              {subtitle || 'Browse Root Group → Folder → Catalog → Titles without altering source definitions'}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close catalog picker"
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Type Filter Bar */}
        <div className="px-5 py-3 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#090a0e]">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search any catalog, folder, or root group by name or ID..."
              className="w-full h-9 pl-9 pr-8 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-amber-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-white/5 border border-white/10 shrink-0 self-start sm:self-auto">
            {(['all', 'movie', 'series'] as const).map(tab => (
              <button
                key={tab}
                type="button"
                onClick={() => setMediaFilter(tab)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  mediaFilter === tab
                    ? 'bg-amber-400 text-zinc-950 font-bold'
                    : 'text-stone-300 hover:text-white'
                }`}
              >
                {tab === 'all' ? 'All Types' : tab === 'movie' ? 'Movies' : 'Series'}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Left Hierarchy / Search Column */}
          <div className="lg:col-span-7 border-b lg:border-b-0 lg:border-r border-white/10 overflow-y-auto p-4 space-y-4">
            {loadingTree ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-stone-400">
                <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
                <span className="text-xs">Loading Xperience hierarchy...</span>
              </div>
            ) : searchQuery.trim() ? (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-stone-400">
                  Matching Catalogs ({searchResults.length})
                </div>
                {searchResults.length === 0 ? (
                  <div className="p-6 rounded-xl bg-white/[0.02] border border-white/10 text-xs text-stone-400 text-center">
                    No catalogs matched &ldquo;{searchQuery}&rdquo;.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {searchResults.map(hit => {
                      const isActive =
                        activeCatalog?.catalogId === hit.catalogId && activeCatalog?.type === hit.type;
                      return (
                        <div
                          key={hit.key}
                          className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                            isActive
                              ? 'bg-amber-400/10 border-amber-400/50'
                              : 'bg-white/[0.03] border-white/10 hover:border-white/20'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => loadCatalogPreview(hit)}
                            className="flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                  hit.type === 'series'
                                    ? 'bg-sky-500/20 text-sky-300'
                                    : 'bg-amber-400/20 text-amber-300'
                                }`}
                              >
                                {hit.type === 'series' ? <Tv className="w-2.5 h-2.5" /> : <Film className="w-2.5 h-2.5" />}
                                {hit.type === 'series' ? 'Series' : 'Movie'}
                              </span>
                              <span className="text-xs font-bold text-white truncate">{hit.displayName}</span>
                            </div>
                            <div className="text-[11px] text-stone-400 truncate mt-0.5">
                              {hit.groupTitle} · {hit.folderTitle} · <span className="font-mono">{hit.catalogId}</span>
                            </div>
                          </button>

                          {(mode === 'catalog' || mode === 'group-or-catalog') && onSelectCatalog && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectCatalog({
                                  ...hit,
                                  previewItems:
                                    activeCatalog?.catalogId === hit.catalogId ? previewItems : []
                                });
                                onClose();
                              }}
                              className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold cursor-pointer shrink-0 whitespace-nowrap"
                            >
                              Select
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                {/* Step 1: 19 Root Groups + Home Manifest */}
                <div className="sm:col-span-4 space-y-1 max-h-[55vh] overflow-y-auto pr-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 px-1 mb-1">
                    1. Root Groups ({groups.length})
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGroupId('home-manifest');
                      setSelectedFolderId(null);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold cursor-pointer text-left ${
                      selectedGroupId === 'home-manifest'
                        ? 'bg-amber-400 text-zinc-950 font-bold'
                        : 'text-stone-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Home Manifest</span>
                    </span>
                    <span className="text-[10px] tabular-nums">{homeManifestCatalogs.length}</span>
                  </button>

                  {groups.map(g => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setSelectedGroupId(g.id);
                        setSelectedFolderId(g.folders[0]?.id || null);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold cursor-pointer text-left ${
                        selectedGroupId === g.id
                          ? 'bg-amber-400 text-zinc-950 font-bold'
                          : 'text-stone-300 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <span className="truncate">{g.title}</span>
                      <span className="text-[10px] tabular-nums opacity-75">{g.folderCount}</span>
                    </button>
                  ))}
                </div>

                {/* Step 2 & 3: Folders & Catalogs */}
                <div className="sm:col-span-8 space-y-3 max-h-[55vh] overflow-y-auto pr-1">
                  {selectedGroupId === 'home-manifest' ? (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                        Home Manifest Catalogs ({homeManifestCatalogs.length})
                      </div>
                      {homeManifestCatalogs
                        .filter(c => mediaFilter === 'all' || c.type === mediaFilter)
                        .map(c => {
                          const isActive =
                            activeCatalog?.catalogId === c.id && activeCatalog?.type === c.type;
                          const hit = {
                            type: c.type,
                            catalogId: c.id,
                            displayName: c.name,
                            groupTitle: 'Home Manifest',
                            folderTitle: c.groupLabel
                          };
                          return (
                            <div
                              key={`hm:${c.type}:${c.id}`}
                              className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border ${
                                isActive
                                  ? 'bg-amber-400/10 border-amber-400/50'
                                  : 'bg-white/[0.03] border-white/10 hover:border-white/20'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => loadCatalogPreview(hit)}
                                className="flex-1 min-w-0 text-left cursor-pointer"
                              >
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                      c.type === 'series'
                                        ? 'bg-sky-500/20 text-sky-300'
                                        : 'bg-amber-400/20 text-amber-300'
                                    }`}
                                  >
                                    {c.type === 'series' ? 'Series' : 'Movie'}
                                  </span>
                                  <span className="text-xs font-semibold text-white truncate">
                                    {c.name}
                                  </span>
                                </div>
                                <div className="text-[11px] font-mono text-stone-500 truncate mt-0.5">
                                  {c.id}
                                </div>
                              </button>
                              {(mode === 'catalog' || mode === 'group-or-catalog') && onSelectCatalog && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onSelectCatalog({
                                      ...hit,
                                      previewItems:
                                        activeCatalog?.catalogId === c.id ? previewItems : []
                                    });
                                    onClose();
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold cursor-pointer shrink-0"
                                >
                                  Use
                                </button>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  ) : selectedGroup ? (
                    <>
                      {/* Option to add the entire Root Group as a Folder Carousel Row */}
                      {mode === 'group-or-catalog' && onSelectGroup && (
                        <div className="p-3 rounded-xl bg-amber-400/10 border border-amber-400/30 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-amber-300">
                              Add &ldquo;{selectedGroup.title}&rdquo; Folder Carousel
                            </div>
                            <div className="text-[11px] text-stone-300">
                              {selectedGroup.folderCount} folders ({selectedGroup.movieSourceCount}M · {selectedGroup.seriesSourceCount}S)
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectGroup(selectedGroup);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold cursor-pointer shrink-0"
                          >
                            <Layers className="w-3.5 h-3.5" />
                            <span>Add Group Row</span>
                          </button>
                        </div>
                      )}

                      {/* Folders inside selected root group */}
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 mb-1.5">
                          2. Folders in {selectedGroup.title} ({selectedGroup.folders.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pb-1">
                          {selectedGroup.folders.map((f: EnrichedXperienceFolder) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setSelectedFolderId(f.id)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer border ${
                                selectedFolder?.id === f.id
                                  ? 'bg-white/15 border-amber-400/60 text-white'
                                  : 'bg-white/[0.03] border-white/10 text-stone-300 hover:text-white'
                              }`}
                            >
                              <FolderOpen className="w-3 h-3 text-amber-400 shrink-0" />
                              <span>{f.title}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Catalogs inside selected folder */}
                      {selectedFolder && (
                        <div className="space-y-1.5 pt-2 border-t border-white/10">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                            3. Catalogs in {selectedFolder.title}
                          </div>
                          {selectedFolder.sources
                            .filter(s => mediaFilter === 'all' || s.type === mediaFilter)
                            .map((s: EnrichedXperienceSource) => {
                              const isActive =
                                activeCatalog?.catalogId === s.catalogId && activeCatalog?.type === s.type;
                              const catPayload = {
                                type: s.type,
                                catalogId: s.catalogId,
                                displayName: s.displayName,
                                genre: s.genre,
                                groupSlug: selectedGroup.slug,
                                groupTitle: selectedGroup.title,
                                folderSlug: selectedFolder.slug,
                                folderTitle: selectedFolder.title
                              };
                              return (
                                <div
                                  key={`${s.order}:${s.type}:${s.catalogId}`}
                                  className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border ${
                                    isActive
                                      ? 'bg-amber-400/10 border-amber-400/50'
                                      : 'bg-white/[0.03] border-white/10 hover:border-white/20'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => loadCatalogPreview(catPayload)}
                                    className="flex-1 min-w-0 text-left cursor-pointer"
                                  >
                                    <div className="flex items-center gap-2">
                                      <span
                                        className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                          s.type === 'series'
                                            ? 'bg-sky-500/20 text-sky-300'
                                            : 'bg-amber-400/20 text-amber-300'
                                        }`}
                                      >
                                        {s.type === 'series' ? 'Series' : 'Movie'}
                                      </span>
                                      <span className="text-xs font-bold text-white truncate">
                                        {s.displayName}
                                      </span>
                                    </div>
                                    <div className="text-[11px] font-mono text-stone-500 truncate mt-0.5">
                                      {s.catalogId}
                                    </div>
                                  </button>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => loadCatalogPreview(catPayload)}
                                      className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-stone-200 cursor-pointer"
                                    >
                                      {mode === 'titles' ? 'Browse Titles' : 'Preview'}
                                    </button>
                                    {(mode === 'catalog' || mode === 'group-or-catalog') && onSelectCatalog && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onSelectCatalog({
                                            ...catPayload,
                                            previewItems:
                                              activeCatalog?.catalogId === s.catalogId ? previewItems : []
                                          });
                                          onClose();
                                        }}
                                        className="px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold cursor-pointer"
                                      >
                                        Select
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      )}
                    </>
                  ) : null}
                </div>
              </div>
            )}
          </div>

          {/* Right Pane: Catalog Content Preview & Title Multi-Select */}
          <div className="lg:col-span-5 overflow-y-auto p-4 bg-[#07080c] flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {activeCatalog ? activeCatalog.displayName : '4. Content Preview'}
                </div>
                <div className="text-[11px] text-stone-400 truncate">
                  {activeCatalog
                    ? `${activeCatalog.type === 'series' ? 'Series' : 'Movie'} · ${activeCatalog.catalogId}`
                    : 'Click any catalog on the left to inspect its fetched titles'}
                </div>
              </div>

              {mode === 'titles' && selectedTitleIds.size > 0 && (
                <button
                  type="button"
                  onClick={handleConfirmSelectedTitles}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add {selectedTitleIds.size} Title{selectedTitleIds.size > 1 ? 's' : ''}</span>
                </button>
              )}

              {(mode === 'catalog' || mode === 'group-or-catalog') &&
                activeCatalog &&
                onSelectCatalog && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCatalog({
                        ...activeCatalog,
                        previewItems
                      });
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <span>Use This Catalog</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
            </div>

            {previewLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-stone-400">
                <Loader2 className="w-5 h-5 text-amber-400 animate-spin" />
                <span className="text-xs">Fetching real catalog items...</span>
              </div>
            ) : !activeCatalog ? (
              <div className="flex-1 flex items-center justify-center p-6 text-center text-xs text-stone-500 border border-dashed border-white/10 rounded-xl">
                {mode === 'titles'
                  ? 'Select a catalog to load its titles, then pick titles to add to your Hero.'
                  : 'Select a catalog on the left to preview its live titles before adding it.'}
              </div>
            ) : previewItems.length === 0 ? (
              <div className="p-6 rounded-xl bg-white/[0.02] border border-white/10 text-xs text-stone-400 text-center">
                No items returned by Xperience for this catalog.
              </div>
            ) : (
              <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1">
                {previewItems.slice(0, 30).map(item => {
                  const picked = selectedTitleIds.has(item.id);
                  const art = item.posterUrl || item.backdropUrl;
                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        if (mode === 'titles') toggleTitlePick(item);
                      }}
                      className={`flex items-center gap-3 p-2 rounded-xl border transition-colors ${
                        mode === 'titles' ? 'cursor-pointer' : ''
                      } ${
                        picked
                          ? 'bg-amber-400/15 border-amber-400/60'
                          : 'bg-white/[0.03] border-white/10 hover:border-white/20'
                      }`}
                    >
                      <div className="w-10 h-14 rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                        {art ? (
                          <img
                            src={art}
                            alt={item.title}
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
                        <div className="text-xs font-bold text-white truncate">{item.title}</div>
                        <div className="text-[11px] text-stone-400 flex items-center gap-1.5">
                          <span>{item.mediaType === 'tv' ? 'Series' : 'Movie'}</span>
                          {item.year && (
                            <>
                              <span>·</span>
                              <span>{item.year}</span>
                            </>
                          )}
                          {item.voteAverage > 0 && (
                            <>
                              <span>·</span>
                              <span className="text-amber-400">{item.voteAverage.toFixed(1)}</span>
                            </>
                          )}
                        </div>
                      </div>

                      {mode === 'titles' && (
                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center border shrink-0 ${
                            picked
                              ? 'bg-amber-400 border-amber-400 text-zinc-950'
                              : 'border-white/20 text-stone-400'
                          }`}
                        >
                          {picked ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
