import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Layers,
  Search,
  RefreshCw,
  Film,
  Tv,
  Sparkles,
  AlertCircle,
  FolderHeart,
  Plus,
  X
} from 'lucide-react';
import { CustomList, NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import { api } from '../services/api.js';
import { MediaRow } from '../components/media/MediaRow.js';
import { recordRecentDestination } from '../utils/recentDestinations.js';
import { useRouter } from '../router/index.js';

export interface XperienceCollectionDescriptor {
  id: string;
  type: 'movie' | 'series';
  name: string;
  group: string;
  groupLabel: string;
  genres: string[];
  requiresGenre: boolean;
  supportsSkip: boolean;
}

interface CollectionSearchHit {
  id: string;
  type: 'movie' | 'series';
  name: string;
  posterUrl: string;
  description: string;
  itemCountLabel?: string;
}

interface XperienceCollectionViewProps {
  trackingMap: Record<string, TrackingRecord>;
  lists?: CustomList[];
  allMediaMap?: Record<string, NormalizedMediaStub>;
  onCreateList?: (name: string, description: string) => void;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
  initialCollectionId?: string;
}

interface RowFeedState {
  items: NormalizedMediaStub[];
  loading: boolean;
  error?: string;
}

type CollectionTab = 'all' | 'film-sagas' | 'tv-universes' | 'franchises' | 'search' | 'my-lists';

const ROWS_PER_BATCH = 5;

export const XperienceCollectionView: React.FC<XperienceCollectionViewProps> = ({
  trackingMap,
  lists = [],
  allMediaMap = {},
  onCreateList,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio,
  initialCollectionId
}) => {
  const { navigate } = useRouter();
  const [collections, setCollections] = useState<XperienceCollectionDescriptor[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [directoryError, setDirectoryError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<CollectionTab>('all');
  const [filterText, setFilterText] = useState('');
  const [visibleRowLimit, setVisibleRowLimit] = useState<number>(ROWS_PER_BATCH);

  // Focused collection (either built-in or remote tvdbc/tmdbc)
  const [focusedCollection, setFocusedCollection] = useState<XperienceCollectionDescriptor | null>(null);
  const [selectedMetaCollection, setSelectedMetaCollection] = useState<{
    id: string;
    name: string;
    description: string;
    posterUrl: string;
    backdropUrl: string;
    releaseInfo?: string;
    items: NormalizedMediaStub[];
  } | null>(null);
  const [metaLoading, setMetaLoading] = useState(false);

  // Built-in collection landscape row feeds keyed by `${type}:${id}`
  const [rowFeeds, setRowFeeds] = useState<Record<string, RowFeedState>>({});

  // Remote Xperience collection search (tvdbc / tmdbc)
  const [remoteSearchQuery, setRemoteSearchQuery] = useState('');
  const [remoteHits, setRemoteHits] = useState<CollectionSearchHit[]>([]);
  const [remoteSearching, setRemoteSearching] = useState(false);

  // Personal Lists state
  const [isCreatingList, setIsCreatingList] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [newListDesc, setNewListDesc] = useState('');

  const loadDirectory = useCallback(
    async (forceRefresh = false) => {
      setDirectoryLoading(true);
      setDirectoryError(null);
      try {
        const dir = await api.getXperienceDirectory(forceRefresh);
        const cols = dir.collections || [];
        setCollections(cols);

        if (initialCollectionId) {
          const isExternalMeta =
            initialCollectionId.startsWith('tvdbc:') || initialCollectionId.startsWith('tmdbc:');
          if (isExternalMeta) {
            setMetaLoading(true);
            try {
              const meta = await api.getXperienceCollectionMeta(initialCollectionId);
              setFocusedCollection(null);
              setSelectedMetaCollection({
                id: meta.id,
                name: meta.name,
                description: meta.description,
                posterUrl: meta.posterUrl,
                backdropUrl: meta.backdropUrl,
                releaseInfo: meta.releaseInfo,
                items: meta.items || []
              });
            } finally {
              setMetaLoading(false);
            }
            return;
          }

          const match =
            cols.find(c => c.id.toLowerCase() === initialCollectionId.toLowerCase()) ||
            cols.find(c => c.id.toLowerCase().includes(initialCollectionId.toLowerCase()));
          if (match) {
            setSelectedMetaCollection(null);
            setFocusedCollection(match);
          }
        }
      } catch (err: any) {
        setDirectoryError(err?.message || 'Unable to load Xperience collections.');
      } finally {
        setDirectoryLoading(false);
      }
    },
    [initialCollectionId]
  );

  useEffect(() => {
    loadDirectory(false);
  }, [loadDirectory]);

  const filteredBuiltInCollections = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return collections.filter(c => {
      const idLower = c.id.toLowerCase();
      if (activeTab === 'film-sagas' && !idLower.startsWith('collection_')) return false;
      if (activeTab === 'tv-universes' && !idLower.startsWith('tv_collection_')) return false;
      if (activeTab === 'franchises' && !idLower.startsWith('franchise_')) return false;
      if (q) {
        return c.name.toLowerCase().includes(q) || idLower.includes(q);
      }
      return true;
    });
  }, [collections, activeTab, filterText]);

  const visibleCollections = useMemo(() => {
    if (focusedCollection) return [focusedCollection];
    return filteredBuiltInCollections.slice(0, visibleRowLimit);
  }, [focusedCollection, filteredBuiltInCollections, visibleRowLimit]);

  const fetchCollectionRow = useCallback(
    async (col: XperienceCollectionDescriptor, forceRefresh = false) => {
      const key = `${col.type}:${col.id}`;
      setRowFeeds(prev => ({
        ...prev,
        [key]: {
          items: prev[key]?.items || [],
          loading: true,
          error: undefined
        }
      }));
      try {
        const res = await api.getXperienceCatalogItems(col.type, col.id, { forceRefresh });
        setRowFeeds(prev => ({
          ...prev,
          [key]: {
            items: res.items || [],
            loading: false
          }
        }));
      } catch (err: any) {
        setRowFeeds(prev => ({
          ...prev,
          [key]: {
            items: prev[key]?.items || [],
            loading: false,
            error: err?.message || `Failed to load "${col.name}".`
          }
        }));
      }
    },
    []
  );

  useEffect(() => {
    if (activeTab === 'search' || activeTab === 'my-lists' || selectedMetaCollection) return;
    visibleCollections.forEach(col => {
      const key = `${col.type}:${col.id}`;
      if (!rowFeeds[key]) {
        fetchCollectionRow(col, false);
      }
    });
  }, [activeTab, selectedMetaCollection, visibleCollections, rowFeeds, fetchCollectionRow]);

  useEffect(() => {
    const activeName = selectedMetaCollection?.name || focusedCollection?.name;
    const activeId = selectedMetaCollection?.id || focusedCollection?.id;
    if (!activeName || !activeId) return;
    recordRecentDestination({
      id: `col-${activeId}`,
      type: 'collection',
      title: activeName,
      subtitle: 'Xperience Collection',
      path: `/collections/${encodeURIComponent(activeId)}`
    });
  }, [selectedMetaCollection?.id, selectedMetaCollection?.name, focusedCollection?.id, focusedCollection?.name]);

  const handleOpenMetaCollection = async (hit: CollectionSearchHit) => {
    setFocusedCollection(null);
    setMetaLoading(true);
    try {
      const meta = await api.getXperienceCollectionMeta(hit.id);
      setSelectedMetaCollection({
        id: meta.id,
        name: meta.name || hit.name,
        description: meta.description || hit.description,
        posterUrl: meta.posterUrl || hit.posterUrl,
        backdropUrl: meta.backdropUrl || hit.posterUrl,
        releaseInfo: meta.releaseInfo,
        items: meta.items || []
      });
    } finally {
      setMetaLoading(false);
    }
  };

  const handleRemoteCollectionSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = remoteSearchQuery.trim();
    if (!q) return;
    setRemoteSearching(true);
    setActiveTab('search');
    setSelectedMetaCollection(null);
    try {
      const res = await api.searchXperienceCollections(q);
      const hits = res.items || [];
      setRemoteHits(hits);
      if (hits[0]) {
        handleOpenMetaCollection(hits[0]);
      }
    } catch {
      setRemoteHits([]);
    } finally {
      setRemoteSearching(false);
    }
  };

  const handleCreateListSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim() || !onCreateList) return;
    onCreateList(newListName.trim(), newListDesc.trim());
    setNewListName('');
    setNewListDesc('');
    setIsCreatingList(false);
  };

  const resolveListItems = (list: CustomList): NormalizedMediaStub[] => {
    if (Array.isArray(list.items) && list.items.length > 0) return list.items;
    return (list.itemIds || [])
      .map(id => {
        if (allMediaMap[id]) return allMediaMap[id];
        const t = trackingMap[id];
        if (!t) return null;
        return {
          id: t.mediaId,
          mediaType: t.mediaType,
          title: t.title,
          posterUrl: t.posterUrl,
          backdropUrl: t.backdropUrl,
          year: t.year,
          genres: t.genres || [],
          voteAverage: t.userRating || 0
        } as NormalizedMediaStub;
      })
      .filter((item): item is NormalizedMediaStub => item !== null);
  };

  const filmSagaCount = useMemo(
    () => collections.filter(c => c.id.toLowerCase().startsWith('collection_')).length,
    [collections]
  );
  const tvUniverseCount = useMemo(
    () => collections.filter(c => c.id.toLowerCase().startsWith('tv_collection_')).length,
    [collections]
  );
  const franchiseCount = useMemo(
    () => collections.filter(c => c.id.toLowerCase().startsWith('franchise_')).length,
    [collections]
  );

  return (
    <div className="min-h-screen w-full max-w-[1600px] mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 animate-smooth-in">
      {/* Header */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-white/10">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold tracking-wider text-amber-400">
            Xperience Addon · Sagas, Universes &amp; Franchises
          </p>
          <h1 className="text-2xl sm:text-4xl font-black font-display text-white tracking-tight">
            Xperience Collection
          </h1>
          <p className="text-xs sm:text-sm text-stone-400 max-w-2xl leading-relaxed">
            Explore complete movie sagas, TV universes, and franchise collections arranged as scrollable 16:9 landscape rows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <span className="text-xs font-mono tabular-nums text-stone-400">
            {collections.length} collections
          </span>
          <span aria-hidden="true" className="text-stone-700">·</span>
          <button
            type="button"
            onClick={() => {
              loadDirectory(true);
              visibleCollections.forEach(c => fetchCollectionRow(c, true));
            }}
            disabled={directoryLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-stone-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${directoryLoading ? 'animate-spin' : ''}`} />
            <span>Refresh Rows</span>
          </button>
        </div>
      </header>

      {/* Filter & Search Bars */}
      <section className="space-y-3.5">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filterText}
              onChange={e => {
                setFilterText(e.target.value);
                setFocusedCollection(null);
                setSelectedMetaCollection(null);
                setVisibleRowLimit(ROWS_PER_BATCH);
                if (activeTab === 'search' || activeTab === 'my-lists') {
                  setActiveTab('all');
                }
              }}
              placeholder="Filter built-in collection rows (e.g. Avengers, John Wick, Star Wars)..."
              className="w-full h-10 pl-10 pr-4 rounded-xl bg-white/5 border border-white/10 text-xs sm:text-sm text-white placeholder-stone-500 focus:outline-none focus:border-amber-400 transition-colors"
            />
          </div>

          <form onSubmit={handleRemoteCollectionSearch} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Sparkles className="w-4 h-4 text-amber-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={remoteSearchQuery}
                onChange={e => setRemoteSearchQuery(e.target.value)}
                placeholder="Search any TMDB / TVDB collection on Xperience (e.g. Marvel, Nolan)..."
                className="w-full h-10 pl-10 pr-4 rounded-xl bg-white/5 border border-white/10 text-xs sm:text-sm text-white placeholder-stone-500 focus:outline-none focus:border-amber-400 transition-colors"
              />
            </div>
            <button
              type="submit"
              disabled={remoteSearching || !remoteSearchQuery.trim()}
              className="h-10 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {remoteSearching ? 'Searching...' : 'Search All'}
            </button>
          </form>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {(
            [
              { id: 'all', label: `All (${collections.length})`, icon: Layers },
              { id: 'film-sagas', label: `Film Sagas (${filmSagaCount})`, icon: Film },
              { id: 'tv-universes', label: `TV Universes (${tvUniverseCount})`, icon: Tv },
              { id: 'franchises', label: `Franchises (${franchiseCount})`, icon: Sparkles },
              { id: 'search', label: `Search Results (${remoteHits.length})`, icon: Search },
              { id: 'my-lists', label: `Personal Lists (${lists.length})`, icon: FolderHeart }
            ] as const
          ).map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setFocusedCollection(null);
                  setSelectedMetaCollection(null);
                  setVisibleRowLimit(ROWS_PER_BATCH);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border tabular-nums ${
                  active
                    ? 'bg-amber-400 text-zinc-950 border-amber-400 font-bold'
                    : 'bg-white/5 text-stone-300 border-white/10 hover:text-white hover:bg-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Horizontal Collection Quick-Jump Strip */}
        {activeTab !== 'search' && activeTab !== 'my-lists' && filteredBuiltInCollections.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => {
                setFocusedCollection(null);
                setSelectedMetaCollection(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                !focusedCollection && !selectedMetaCollection
                  ? 'bg-white/15 text-white border-white/30'
                  : 'bg-white/[0.03] text-stone-400 border-white/10 hover:text-white'
              }`}
            >
              Stacked Collection Rows
            </button>

            {filteredBuiltInCollections.slice(0, 40).map((col, idx) => {
              const isSelected = focusedCollection?.id === col.id && !selectedMetaCollection;
              return (
                <button
                  key={`${col.type}:${col.id}:${idx}`}
                  type="button"
                  onClick={() => {
                    setSelectedMetaCollection(null);
                    setFocusedCollection(col);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                    isSelected
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                      : 'bg-white/[0.03] border-white/10 text-stone-300 hover:bg-white/[0.07] hover:text-white'
                  }`}
                >
                  {col.name}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Personal Lists Landscape Rows */}
      {activeTab === 'my-lists' ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-stone-300">
              Personal Lists ({lists.length})
            </h2>
            {onCreateList && (
              <button
                type="button"
                onClick={() => setIsCreatingList(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold text-xs cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Personal List</span>
              </button>
            )}
          </div>

          {lists.length === 0 ? (
            <div className="p-12 rounded-2xl bg-white/[0.02] border border-white/10 text-center space-y-2">
              <p className="text-sm font-semibold text-white">No personal lists created yet</p>
              <p className="text-xs text-stone-400">Create a list to save favorite titles alongside Xperience collections.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {lists.map(list => {
                const listItems = resolveListItems(list);
                return listItems.length > 0 ? (
                  <MediaRow
                    key={list.id}
                    title={list.name}
                    subtitle={list.description || `${listItems.length} titles`}
                    items={listItems}
                    trackingMap={trackingMap}
                    onSelect={onSelectMedia}
                    onQuickAction={onQuickAction}
                    onOpenNuvio={onOpenNuvio}
                    onSeeMore={() => {
                      navigate(`/see-all/collection/${encodeURIComponent(list.id)}`, {
                        state: {
                          title: list.name,
                          subtitle: list.description || `${listItems.length} titles`,
                          items: listItems,
                          backTo: window.location.pathname
                        }
                      });
                    }}
                  />
                ) : (
                  <div
                    key={list.id}
                    className="px-6 py-5 rounded-2xl bg-white/[0.02] border border-white/10 flex items-center justify-between"
                  >
                    <div>
                      <h3 className="text-sm font-bold text-white">{list.name}</h3>
                      <p className="text-xs text-stone-400">Empty list — add titles from any Title Details view.</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : activeTab === 'search' ? (
        <section className="space-y-6">
          {/* Horizontal Scrollable Strip of Remote Hits */}
          {remoteSearching ? (
            <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="flex-none w-72 h-24 rounded-2xl bg-white/5 animate-pulse border border-white/5" />
              ))}
            </div>
          ) : remoteHits.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white/[0.02] border border-white/10 text-center text-xs sm:text-sm text-stone-400">
              Enter a query in &ldquo;Search any TMDB / TVDB collection on Xperience&rdquo; above to find franchises and sagas.
            </div>
          ) : (
            <div className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-2">
              {remoteHits.map(hit => {
                const isSelected = selectedMetaCollection?.id === hit.id;
                return (
                  <button
                    key={hit.id}
                    type="button"
                    onClick={() => handleOpenMetaCollection(hit)}
                    className={`flex-none w-80 flex items-center gap-3 p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-amber-400/15 border-amber-400 text-white'
                        : 'bg-white/[0.03] border-white/10 text-stone-200 hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="w-24 aspect-video rounded-xl overflow-hidden bg-zinc-900 shrink-0 border border-white/10">
                      {hit.posterUrl ? (
                        <img
                          src={hit.posterUrl}
                          alt={hit.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-stone-600">
                          <Layers className="w-4 h-4" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-xs font-bold text-white truncate">{hit.name}</div>
                      <div className="text-[11px] text-amber-400 font-medium truncate">
                        {hit.itemCountLabel || (hit.id.startsWith('tvdbc:') ? 'TVDB Collection' : 'TMDB Collection')}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {selectedMetaCollection && (
            <MediaRow
              title={selectedMetaCollection.name}
              subtitle={selectedMetaCollection.releaseInfo || selectedMetaCollection.description}
              items={selectedMetaCollection.items}
              trackingMap={trackingMap}
              isLoading={metaLoading}
              onSelect={onSelectMedia}
              onQuickAction={onQuickAction}
              onOpenNuvio={onOpenNuvio}
              onSeeMore={() => {
                navigate(`/see-all/collection/${encodeURIComponent(selectedMetaCollection.id)}`, {
                  state: {
                    title: selectedMetaCollection.name,
                    subtitle: selectedMetaCollection.releaseInfo || selectedMetaCollection.description,
                    items: selectedMetaCollection.items,
                    backTo: window.location.pathname
                  }
                });
              }}
            />
          )}
        </section>
      ) : directoryError ? (
        <div className="p-6 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-red-200 text-xs sm:text-sm">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
            <span>{directoryError}</span>
          </div>
          <button
            type="button"
            onClick={() => loadDirectory(true)}
            className="px-3.5 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-white text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : selectedMetaCollection ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs text-stone-400">
              Showing collection: <strong className="text-white">{selectedMetaCollection.name}</strong>
            </span>
            <button
              type="button"
              onClick={() => setSelectedMetaCollection(null)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Back to All Collection Rows</span>
            </button>
          </div>
          <MediaRow
            title={selectedMetaCollection.name}
            subtitle={selectedMetaCollection.releaseInfo || selectedMetaCollection.description}
            items={selectedMetaCollection.items}
            trackingMap={trackingMap}
            isLoading={metaLoading}
            onSelect={onSelectMedia}
            onQuickAction={onQuickAction}
            onOpenNuvio={onOpenNuvio}
            onSeeMore={() => {
              navigate(`/see-all/collection/${encodeURIComponent(selectedMetaCollection.id)}`, {
                state: {
                  title: selectedMetaCollection.name,
                  subtitle: selectedMetaCollection.releaseInfo || selectedMetaCollection.description,
                  items: selectedMetaCollection.items,
                  backTo: window.location.pathname
                }
              });
            }}
          />
        </div>
      ) : directoryLoading && collections.length === 0 ? (
        <div className="space-y-6">
          {Array.from({ length: 3 }).map((_, idx) => (
            <MediaRow
              key={idx}
              title="Loading collection..."
              items={[]}
              trackingMap={trackingMap}
              isLoading
              onSelect={onSelectMedia}
              onQuickAction={onQuickAction}
              onOpenNuvio={onOpenNuvio}
            />
          ))}
        </div>
      ) : visibleCollections.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white/[0.02] border border-white/10 text-center text-xs sm:text-sm text-stone-400">
          No built-in collections matched &ldquo;{filterText}&rdquo;. Use &ldquo;Search All&rdquo; above to search TMDB &amp; TVDB collections live.
        </div>
      ) : (
        <div className="space-y-2">
          {focusedCollection && (
            <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-white/[0.03] border border-white/10">
              <span className="text-xs text-stone-300">
                Focused collection: <strong className="text-white">{focusedCollection.name}</strong>
              </span>
              <button
                type="button"
                onClick={() => setFocusedCollection(null)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400 hover:text-amber-300 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Show All Collection Rows</span>
              </button>
            </div>
          )}

          {visibleCollections.map(col => {
            const key = `${col.type}:${col.id}`;
            const feed = rowFeeds[key] || { items: [], loading: true };
            const kindLabel = col.id.startsWith('tv_collection_')
              ? 'TV Universe'
              : col.id.startsWith('franchise_')
                ? 'Franchise'
                : 'Film Saga';
            return (
              <MediaRow
                key={key}
                title={col.name}
                subtitle={`${kindLabel} · ${col.type === 'series' ? 'Series' : 'Movies'}`}
                items={feed.items}
                trackingMap={trackingMap}
                isLoading={feed.loading && feed.items.length === 0}
                onSelect={onSelectMedia}
                onQuickAction={onQuickAction}
                onOpenNuvio={onOpenNuvio}
                onSeeMore={() => {
                  navigate(`/see-all/collection/${encodeURIComponent(col.id)}`, {
                    state: {
                      title: col.name,
                      subtitle: `${kindLabel} · ${col.type === 'series' ? 'Series' : 'Movies'}`,
                      items: feed.items,
                      backTo: window.location.pathname
                    }
                  });
                }}
              />
            );
          })}

          {!focusedCollection && visibleRowLimit < filteredBuiltInCollections.length && (
            <div className="flex justify-center pt-6">
              <button
                type="button"
                onClick={() => setVisibleRowLimit(prev => prev + ROWS_PER_BATCH)}
                className="px-6 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold text-xs shadow-lg transition-transform active:scale-95 cursor-pointer whitespace-nowrap"
              >
                Load More Collection Rows ({filteredBuiltInCollections.length - visibleRowLimit} remaining)
              </button>
            </div>
          )}
        </div>
      )}

      {/* New Personal List Modal */}
      {isCreatingList && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateListSubmit}
            className="w-full max-w-md bg-[var(--bg-surface-elevated)] border border-amber-400/30 rounded-3xl p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Create Personal List</h3>
              <button
                type="button"
                onClick={() => setIsCreatingList(false)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                type="text"
                required
                value={newListName}
                onChange={e => setNewListName(e.target.value)}
                placeholder="List name (e.g. Weekend Sci-Fi Watchlist)"
                className="w-full h-10 px-3.5 rounded-xl bg-white/5 border border-white/15 text-xs sm:text-sm text-white placeholder-stone-500 focus:outline-none focus:border-amber-400"
              />
              <textarea
                rows={3}
                value={newListDesc}
                onChange={e => setNewListDesc(e.target.value)}
                placeholder="Optional description..."
                className="w-full p-3.5 rounded-xl bg-white/5 border border-white/15 text-xs sm:text-sm text-white placeholder-stone-500 focus:outline-none focus:border-amber-400 resize-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsCreatingList(false)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-stone-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold text-xs cursor-pointer"
              >
                Create List
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
