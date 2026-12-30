import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Search,
  RefreshCw,
  ChevronRight,
  AlertCircle,
  Compass,
  Layers,
  X
} from 'lucide-react';
import { api } from '../services/api.js';
import { useRouter } from '../router/index.js';
import { FolderTile } from '../components/xperience/FolderTile.js';
import { revalidateDynamicCovers } from '../hooks/useDynamicCover.js';
import {
  EnrichedXperienceFolder,
  EnrichedXperienceGroup,
  selectDiscoveryRootGroups
} from '../utils/xperienceDistribution.js';
import { recordRecentDestination } from '../utils/recentDestinations.js';

export const XperienceDiscoveryView: React.FC = () => {
  const { navigate } = useRouter();
  const [discoveryGroups, setDiscoveryGroups] = useState<EnrichedXperienceGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedGroupSlug, setSelectedGroupSlug] = useState<string>('all');
  const [mediaFilter, setMediaFilter] = useState<'all' | 'movie' | 'series'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const loadDiscoveryGroups = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getXperienceGroups(forceRefresh);
      const selected = selectDiscoveryRootGroups(data.groups || []);
      setDiscoveryGroups(selected);
      if (selected.length > 0) {
        const previewUrls = selected
          .flatMap(g => g.folders.slice(0, 4).map(f => f.coverImageUrl))
          .filter(Boolean)
          .slice(0, 48);
        if (previewUrls.length > 0) {
          revalidateDynamicCovers(
            previewUrls,
            forceRefresh ? { force: true } : { minIntervalMs: 15000 }
          ).catch(() => {});
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load Discovery catalog groups.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDiscoveryGroups(false);
  }, [loadDiscoveryGroups]);

  const activeGroup = useMemo(() => {
    if (selectedGroupSlug === 'all') return null;
    return (
      discoveryGroups.find(g => g.slug.toLowerCase() === selectedGroupSlug.toLowerCase()) || null
    );
  }, [discoveryGroups, selectedGroupSlug]);

  useEffect(() => {
    if (!activeGroup) return;
    recordRecentDestination({
      id: activeGroup.id,
      type: 'group',
      title: activeGroup.title,
      subtitle: `${activeGroup.folderCount} Discovery folders`,
      path: `/group/${encodeURIComponent(activeGroup.slug)}`
    });
  }, [activeGroup?.id, activeGroup?.slug, activeGroup?.title, activeGroup?.folderCount]);

  const folderMatchesMedia = useCallback(
    (f: EnrichedXperienceFolder) => {
      if (mediaFilter === 'movie') return f.movieCount > 0;
      if (mediaFilter === 'series') return f.seriesCount > 0;
      return true;
    },
    [mediaFilter]
  );

  const filteredDiscoveryGroups = useMemo(() => {
    if (mediaFilter === 'all') return discoveryGroups;
    return discoveryGroups
      .map(g => ({
        ...g,
        folders: g.folders.filter(folderMatchesMedia)
      }))
      .filter(g => g.folders.length > 0);
  }, [discoveryGroups, mediaFilter, folderMatchesMedia]);

  const totals = useMemo(() => {
    let folders = 0;
    let movies = 0;
    let series = 0;
    for (const g of discoveryGroups) {
      folders += g.folderCount;
      movies += g.movieSourceCount;
      series += g.seriesSourceCount;
    }
    return {
      groupCount: discoveryGroups.length,
      folders,
      movies,
      series
    };
  }, [discoveryGroups]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const pool = activeGroup ? [activeGroup] : discoveryGroups;
    const matches: Array<{ group: EnrichedXperienceGroup; folder: EnrichedXperienceFolder }> = [];
    for (const g of pool) {
      for (const f of g.folders) {
        if (!folderMatchesMedia(f)) continue;
        if (
          f.title.toLowerCase().includes(q) ||
          g.title.toLowerCase().includes(q) ||
          f.sources.some(
            s => s.displayName.toLowerCase().includes(q) || s.catalogId.toLowerCase().includes(q)
          )
        ) {
          matches.push({ group: g, folder: f });
        }
      }
    }
    return matches;
  }, [discoveryGroups, activeGroup, searchQuery, folderMatchesMedia]);

  if (loading && discoveryGroups.length === 0) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-3 text-stone-400">
        <div className="w-8 h-8 rounded-full border-2 border-amber-400/20 border-t-amber-400 animate-spin" />
        <span className="text-xs font-mono uppercase tracking-wider text-stone-500">
          Loading Discovery Catalog...
        </span>
      </div>
    );
  }

  if (error && discoveryGroups.length === 0) {
    return (
      <div className="min-h-[60vh] max-w-3xl mx-auto px-4 py-12">
        <div className="p-6 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-red-200 text-sm">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => loadDiscoveryGroups(true)}
            className="px-4 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full max-w-[1880px] mx-auto px-4 sm:px-8 lg:px-12 py-6 sm:py-9 space-y-8 animate-smooth-in">
      {/* Header + Search */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-white/10">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-amber-400">
            <Compass className="w-3.5 h-3.5" />
            <span>Explore Xperience Catalog</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-black font-display text-white tracking-tight text-balance">
            Discover
          </h1>
          <p className="text-xs sm:text-sm text-stone-400 tabular-nums">
            {totals.groupCount} exploration groups · {totals.folders} folders · {totals.movies} Movies · {totals.series} Series
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-surface)] border border-white/10">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'movie', label: 'Movies' },
                { id: 'series', label: 'Series' }
              ] as const
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMediaFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  mediaFilter === tab.id
                    ? 'bg-amber-400 text-zinc-950 font-bold'
                    : 'text-stone-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-amber-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={
                activeGroup
                  ? `Search folders in ${activeGroup.title}...`
                  : 'Search Studios, Directors, Actors, Awards...'
              }
              aria-label="Search Discovery catalog"
              className="w-full h-10 pl-10 pr-8 rounded-xl bg-[var(--bg-surface)] border border-white/10 text-xs sm:text-sm text-white placeholder-stone-500 focus:outline-none focus:border-amber-400 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => loadDiscoveryGroups(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 h-10 rounded-xl bg-[var(--bg-surface)] hover:bg-white/10 border border-white/10 text-xs font-semibold text-stone-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </header>

      {/* 14 Discovery Root Groups Switcher Bar */}
      <nav
        aria-label="Discovery Root Groups"
        className="flex items-center gap-1.5 overflow-x-auto pb-2 no-scrollbar border-b border-white/10"
      >
        <button
          type="button"
          onClick={() => setSelectedGroupSlug('all')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
            selectedGroupSlug === 'all'
              ? 'bg-amber-400 text-zinc-950 border-amber-400 font-bold'
              : 'bg-white/[0.04] text-stone-300 border-white/10 hover:text-white hover:bg-white/10'
          }`}
        >
          All Discovery ({discoveryGroups.length})
        </button>

        {discoveryGroups.map(g => {
          const isCurrent = selectedGroupSlug === g.slug;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => setSelectedGroupSlug(g.slug)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border tabular-nums ${
                isCurrent
                  ? 'bg-amber-400 text-zinc-950 border-amber-400 font-bold'
                  : 'bg-white/[0.04] text-stone-300 border-white/10 hover:text-white hover:bg-white/10'
              }`}
            >
              {g.title} ({g.folderCount})
            </button>
          );
        })}
      </nav>

      {/* Content Area */}
      {searchQuery.trim() ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold font-display text-white">
              Matching Folders ({searchMatches.length})
            </h2>
          </div>

          {searchMatches.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white/[0.02] border border-white/10 text-center text-sm text-stone-400">
              No folders matched &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5 sm:gap-6">
              {searchMatches.slice(0, 80).map(({ group, folder }) => (
                <div key={`${group.id}:${folder.id}`} className="space-y-1">
                  <div className="text-[11px] font-medium text-amber-400/90 px-1 truncate">
                    {group.title}
                  </div>
                  <FolderTile
                    group={group}
                    folder={folder}
                    onOpen={() =>
                      navigate(
                        `/group/${encodeURIComponent(group.slug)}/folder/${encodeURIComponent(folder.slug)}`
                      )
                    }
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      ) : activeGroup ? (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold font-display text-white">
                {activeGroup.title}
              </h2>
              <p className="text-xs sm:text-sm text-stone-400 tabular-nums">
                {activeGroup.folderCount} folders · {activeGroup.movieSourceCount} Movie collections · {activeGroup.seriesSourceCount} Series collections
              </p>
            </div>

            <button
              type="button"
              onClick={() => navigate(`/group/${encodeURIComponent(activeGroup.slug)}`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-xs font-semibold text-amber-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Open Full Group Page</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5 sm:gap-6">
            {activeGroup.folders.filter(folderMatchesMedia).map(folder => (
              <FolderTile
                key={folder.id}
                group={activeGroup}
                folder={folder}
                onOpen={() =>
                  navigate(
                    `/group/${encodeURIComponent(activeGroup.slug)}/folder/${encodeURIComponent(folder.slug)}`
                  )
                }
              />
            ))}
          </div>
        </section>
      ) : (
        <div className="space-y-9">
          {filteredDiscoveryGroups.map(group => {
            const previewFolders = group.folders.slice(0, 10);
            return (
              <section
                key={group.id}
                className="space-y-3.5 pb-6 border-b border-white/[0.06] last:border-b-0"
              >
                <div className="flex items-baseline justify-between gap-4">
                  <div className="flex flex-wrap items-baseline gap-3 min-w-0">
                    <h2 className="text-xl sm:text-2xl font-bold font-display text-white tracking-tight">
                      <button
                        type="button"
                        onClick={() => navigate(`/group/${encodeURIComponent(group.slug)}`)}
                        className="hover:text-amber-400 transition-colors cursor-pointer text-left"
                      >
                        {group.title}
                      </button>
                    </h2>
                    <span className="text-xs text-stone-400 tabular-nums">
                      {group.folderCount} folders · {group.movieSourceCount} Movies · {group.seriesSourceCount} Series
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate(`/group/${encodeURIComponent(group.slug)}`)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>Open Group ({group.folderCount})</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-stretch gap-4 sm:gap-5 overflow-x-auto py-3 px-1.5 no-scrollbar">
                  {previewFolders.map(folder => (
                    <div key={folder.id} className="flex-none w-[280px] sm:w-[340px] lg:w-[380px]">
                      <FolderTile
                        group={group}
                        folder={folder}
                        onOpen={() =>
                          navigate(
                            `/group/${encodeURIComponent(group.slug)}/folder/${encodeURIComponent(folder.slug)}`
                          )
                        }
                      />
                    </div>
                  ))}
                  {group.folderCount > previewFolders.length && (
                    <button
                      type="button"
                      onClick={() => navigate(`/group/${encodeURIComponent(group.slug)}`)}
                      className="flex-none w-[190px] rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 hover:border-amber-400/50 flex flex-col items-center justify-center gap-2 p-4 text-center transition-colors cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/40 flex items-center justify-center text-amber-300">
                        <ChevronRight className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-bold text-white">
                        View All {group.folderCount} Folders
                      </span>
                      <span className="text-[11px] text-stone-400 tabular-nums">
                        +{group.folderCount - previewFolders.length} more
                      </span>
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
