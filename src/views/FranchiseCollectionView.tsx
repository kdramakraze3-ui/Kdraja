import React, { useState, useEffect, useMemo } from 'react';
import { Calendar, Clock, Layers, ChevronRight } from 'lucide-react';
import { NormalizedMediaStub, TrackingRecord } from '../types/index.js';
import { MediaRow } from '../components/media/MediaRow.js';
import {
  UnifiedHeroShowcase,
  UnifiedHeroSlide
} from '../components/media/UnifiedHeroShowcase.js';
import { useRouter } from '../router/index.js';
import { api } from '../services/api.js';
import { apiFetch } from '../services/embeddedLocalServer.js';
import { FranchiseCollectionData, FranchisePart } from '../../server/franchises-data.js';

interface FranchiseCollectionViewProps {
  collectionId: string;
  trackingMap: Record<string, TrackingRecord>;
  onSelectMedia: (media: NormalizedMediaStub) => void;
  onQuickAction: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
  onOpenNuvio?: (media: NormalizedMediaStub) => void;
}

interface CollectionRowGroup {
  title: string;
  parts: FranchisePart[];
}

interface CuratedHubRowDef {
  collectionId: string;
  folderId: string;
  sourceId: string;
  title: string;
  mediaType: 'movie' | 'tv';
}

interface ResolvedCuratedRow {
  id: string;
  title: string;
  mediaType: 'movie' | 'tv';
  items: NormalizedMediaStub[];
}

const FRANCHISE_CURATED_HUB_ROWS: Record<string, CuratedHubRowDef[]> = {
  mcu: [
    { collectionId: 'collection-XB14SDA2', folderId: 'folder-CYHIQOKR', sourceId: 'src-DIAH9POB', title: 'Marvel Studios · Recent Movies', mediaType: 'movie' },
    { collectionId: 'collection-XB14SDA2', folderId: 'folder-CYHIQOKR', sourceId: 'src-WILNGM3A', title: 'Marvel Studios · Recent Series', mediaType: 'tv' },
    { collectionId: 'collection-XB14SDA2', folderId: 'folder-CYHIQOKR', sourceId: 'src-L58PBIDT', title: 'Marvel Studios · Top Rated Movies', mediaType: 'movie' },
    { collectionId: 'collection-XB14SDA2', folderId: 'folder-CYHIQOKR', sourceId: 'src-TIBNCKLE', title: 'Marvel Studios · Top Rated Series', mediaType: 'tv' }
  ],
  dc: [
    { collectionId: 'collection-XB14SDA2', folderId: 'folder-J66S9Y7E', sourceId: 'src-0ZK2OY2L', title: 'DC · Recent Movies', mediaType: 'movie' },
    { collectionId: 'collection-XB14SDA2', folderId: 'folder-J66S9Y7E', sourceId: 'src-DBK2QURA', title: 'DC · Recent Series', mediaType: 'tv' },
    { collectionId: 'collection-XB14SDA2', folderId: 'folder-J66S9Y7E', sourceId: 'src-TLPVJS6O', title: 'DC · Top Rated Movies', mediaType: 'movie' },
    { collectionId: 'collection-XB14SDA2', folderId: 'folder-J66S9Y7E', sourceId: 'src-TLKUCIHJ', title: 'DC · Top Rated Series', mediaType: 'tv' }
  ],
  'star-wars': [
    { collectionId: 'collection-XB14SDA2', folderId: 'folder-ZVTA71KC', sourceId: 'src-ND0NLMMK', title: 'Lucasfilm · Recent Movies', mediaType: 'movie' },
    { collectionId: 'collection-XB14SDA2', folderId: 'folder-ZVTA71KC', sourceId: 'src-83AIC0LI', title: 'Lucasfilm · Recent Series', mediaType: 'tv' },
    { collectionId: 'collection-XB14SDA2', folderId: 'folder-ZVTA71KC', sourceId: 'src-KNL8VNFG', title: 'Lucasfilm · Top Rated Series', mediaType: 'tv' }
  ],
  'spider-man': [
    { collectionId: 'collection-XB14SDA2', folderId: 'folder-CYHIQOKR', sourceId: 'src-RL0FECZ2', title: 'Marvel Studios · Popular Movies', mediaType: 'movie' },
    { collectionId: 'collection-XB14SDA2', folderId: 'folder-34STUDIO', sourceId: 'src-PGY3XX29', title: 'Sony Pictures · Popular Movies', mediaType: 'movie' }
  ]
};

function sortFranchiseParts(parts: FranchisePart[], orderMode: 'release' | 'chronological'): FranchisePart[] {
  return [...parts].sort((a, b) =>
    orderMode === 'chronological'
      ? a.orderChronological - b.orderChronological
      : a.orderRelease - b.orderRelease
  );
}

function getBasePhaseName(phase: string): string {
  const sep = phase.indexOf('·');
  return sep > 0 ? phase.slice(0, sep).trim() : phase.trim();
}

function buildCollectionRowGroups(
  sortedParts: FranchisePart[],
  franchiseName: string,
  orderMode: 'release' | 'chronological'
): CollectionRowGroup[] {
  if (sortedParts.length === 0) return [];

  const rawMap = new Map<string, FranchisePart[]>();
  for (const part of sortedParts) {
    const phase = part.sagaPhase || franchiseName || 'Main Collection';
    const list = rawMap.get(phase);
    if (list) {
      list.push(part);
    } else {
      rawMap.set(phase, [part]);
    }
  }

  const rawGroups: CollectionRowGroup[] = Array.from(rawMap.entries()).map(([title, parts]) => ({
    title,
    parts
  }));

  if (rawGroups.length === 1) {
    return [{ title: franchiseName || rawGroups[0].title, parts: sortedParts }];
  }

  const multiGroups: Array<{ group: CollectionRowGroup; originalIndex: number }> = [];
  const singleGroups: Array<{ title: string; part: FranchisePart; originalIndex: number }> = [];

  rawGroups.forEach((group, idx) => {
    if (group.parts.length === 1) {
      singleGroups.push({ title: group.title, part: group.parts[0], originalIndex: idx });
    } else {
      multiGroups.push({ group: { title: group.title, parts: [...group.parts] }, originalIndex: idx });
    }
  });

  if (multiGroups.length === 0) {
    return [{ title: franchiseName || 'Collection', parts: sortedParts }];
  }

  const result: CollectionRowGroup[] = multiGroups.map(entry => entry.group);

  // First, pair singletons that share a base phase prefix (e.g. "Phase 6" + "Phase 6 · Series")
  const singlesByBase = new Map<string, Array<{ title: string; part: FranchisePart; originalIndex: number }>>();
  for (const s of singleGroups) {
    const base = getBasePhaseName(s.title);
    const list = singlesByBase.get(base) || [];
    list.push(s);
    singlesByBase.set(base, list);
  }

  const remainingSingles: Array<{ part: FranchisePart; originalIndex: number }> = [];
  for (const [base, entries] of singlesByBase.entries()) {
    if (entries.length >= 2) {
      result.push({
        title: base,
        parts: sortFranchiseParts(entries.map(e => e.part), orderMode)
      });
    } else {
      const existingBaseIdx = result.findIndex(g => getBasePhaseName(g.title) === base);
      if (existingBaseIdx !== -1) {
        result[existingBaseIdx].parts = sortFranchiseParts(
          [...result[existingBaseIdx].parts, entries[0].part],
          orderMode
        );
      } else {
        remainingSingles.push({ part: entries[0].part, originalIndex: entries[0].originalIndex });
      }
    }
  }

  if (remainingSingles.length >= 2) {
    result.push({
      title: 'More in this collection',
      parts: sortFranchiseParts(remainingSingles.map(s => s.part), orderMode)
    });
  } else if (remainingSingles.length === 1) {
    const { part, originalIndex } = remainingSingles[0];
    const nextIdx = multiGroups.findIndex(entry => entry.originalIndex > originalIndex);
    const targetIdx = nextIdx !== -1 ? nextIdx : multiGroups.length - 1;
    result[targetIdx].parts = sortFranchiseParts([...result[targetIdx].parts, part], orderMode);
  }

  if (result.length === 1) {
    return [{ title: franchiseName || result[0].title, parts: result[0].parts }];
  }

  return result;
}

export const FranchiseCollectionView: React.FC<FranchiseCollectionViewProps> = ({
  collectionId,
  trackingMap,
  onSelectMedia,
  onQuickAction,
  onOpenNuvio
}) => {
  const { navigate } = useRouter();
  const [franchise, setFranchise] = useState<FranchiseCollectionData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [filterType, setFilterType] = useState<'all' | 'movie' | 'tv'>('all');
  const [orderMode, setOrderMode] = useState<'release' | 'chronological'>('release');
  const [curatedRows, setCuratedRows] = useState<ResolvedCuratedRow[]>([]);

  useEffect(() => {
    let mounted = true;
    setIsLoading(true);
    setFilterType('all');
    apiFetch(`/api/franchise/${collectionId}`)
      .then(res => res.json())
      .then(data => {
        if (mounted && data && !data.error) {
          setFranchise(data);
        }
        setIsLoading(false);
      })
      .catch(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [collectionId]);

  // Load curated hub rows for matching franchise studio/collection + Curated Hub lists directory
  useEffect(() => {
    let mounted = true;
    setCuratedRows([]);

    const rowDefs = FRANCHISE_CURATED_HUB_ROWS[collectionId] || [];
    if (rowDefs.length > 0) {
      Promise.all(
        rowDefs.map(async def => {
          try {
            const res = await api.getCustomCollectionSourceItems(
              def.collectionId,
              def.folderId,
              def.sourceId,
              1
            );
            if (res?.items && res.items.length > 0) {
              return {
                id: `${def.folderId}:${def.sourceId}`,
                title: def.title,
                mediaType: def.mediaType,
                items: res.items
              };
            }
          } catch {
            // Silently ignore failing curated source
          }
          return null;
        })
      ).then(resolved => {
        if (mounted) {
          setCuratedRows(resolved.filter((r): r is ResolvedCuratedRow => r !== null));
        }
      });
    }

    return () => {
      mounted = false;
    };
  }, [collectionId]);

  const rowGroups = useMemo(() => {
    if (!franchise) return [];
    const filteredParts = franchise.parts.filter(p => {
      if (filterType === 'movie') return p.mediaType === 'movie';
      if (filterType === 'tv') return p.mediaType === 'tv';
      return true;
    });
    const sortedParts = sortFranchiseParts(filteredParts, orderMode);
    const groups = buildCollectionRowGroups(sortedParts, franchise.name, orderMode);

    return groups.map(group => ({
      title: group.title,
      items: group.parts.map((item): NormalizedMediaStub => ({
        id: item.id,
        tmdbId: item.tmdbId,
        title: item.title,
        mediaType: item.mediaType,
        posterUrl: item.posterUrl,
        backdropUrl: franchise.backdropUrl,
        year: item.year,
        voteAverage: item.voteAverage,
        overview: item.overview,
        canonicalOrder: orderMode === 'chronological' ? item.orderChronological : item.orderRelease
      }))
    }));
  }, [franchise, filterType, orderMode]);

  const visibleCuratedRows = useMemo(() => {
    return curatedRows.filter(row => {
      if (filterType === 'movie') return row.mediaType === 'movie';
      if (filterType === 'tv') return row.mediaType === 'tv';
      return true;
    });
  }, [curatedRows, filterType]);

  const heroSlides = useMemo<UnifiedHeroSlide[]>(() => {
    if (!franchise) return [];
    const filteredParts = franchise.parts.filter(p => {
      if (filterType === 'movie') return p.mediaType === 'movie';
      if (filterType === 'tv') return p.mediaType === 'tv';
      return true;
    });
    const sorted = sortFranchiseParts(filteredParts, orderMode);
    return sorted.slice(0, 12).map((item, idx) => ({
      media: {
        id: item.id,
        tmdbId: item.tmdbId,
        title: item.title,
        mediaType: item.mediaType,
        posterUrl: item.posterUrl,
        backdropUrl: franchise.backdropUrl || item.posterUrl,
        year: item.year,
        voteAverage: item.voteAverage,
        overview: item.overview || franchise.description,
        canonicalOrder: orderMode === 'chronological' ? item.orderChronological : item.orderRelease
      },
      listLabel: item.sagaPhase || franchise.name,
      rankNumber: idx + 1
    }));
  }, [franchise, filterType, orderMode]);

  if (isLoading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-12 flex flex-col gap-6 animate-pulse">
        <div className="h-6 w-32 rounded bg-white/10" />
        <div className="h-72 rounded-3xl bg-[var(--bg-surface)]" />
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-56 rounded-2xl bg-[var(--bg-surface)]" />
          ))}
        </div>
      </div>
    );
  }

  if (!franchise) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-24 text-center">
        <h1 className="text-2xl font-bold font-display text-white">Franchise Collection Not Found</h1>
        <p className="text-sm text-zinc-400 mt-2">The requested collection does not exist or could not be loaded.</p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="mt-6 px-5 py-2.5 rounded-xl bg-[var(--accent-pineapple)] text-black text-xs font-bold cursor-pointer"
        >
          Return Home
        </button>
      </div>
    );
  }

  const movieCount = franchise.parts.filter(p => p.mediaType === 'movie').length;
  const tvCount = franchise.parts.filter(p => p.mediaType === 'tv').length;

  return (
    <div className="flex-1 overflow-y-auto bg-[#0b0c09] text-zinc-100 min-h-screen pb-24">
      {/* Full-Bleed Franchise Universe Hero Showcase */}
      <UnifiedHeroShowcase
        slides={heroSlides}
        trackingMap={trackingMap}
        onSelectMedia={onSelectMedia}
        onWatchNow={media =>
          navigate(
            media.mediaType === 'tv'
              ? `/sources/tv/${encodeURIComponent(media.id)}/1/1`
              : `/sources/movie/${encodeURIComponent(media.id)}`
          )
        }
        onQuickAction={onQuickAction}
        ariaLabel={`${franchise.name} Featured Showcase`}
        fallbackBackdropUrl={franchise.backdropUrl}
        fallbackEyebrow={`${franchise.category} · ${franchise.parts.length} canonical parts`}
        fallbackTitle={franchise.name}
        fallbackSubtitle={franchise.description}
        topBarLeft={
          <nav
            aria-label="Collection breadcrumb"
            className="inline-flex flex-wrap items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-xl hero-frosted-chip text-xs text-stone-300"
          >
            <button
              type="button"
              onClick={() => navigate('/')}
              className="hover:text-[var(--accent-pineapple)] transition-colors cursor-pointer font-medium whitespace-nowrap"
            >
              Home
            </button>
            <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
            <button
              type="button"
              onClick={() => navigate('/collections')}
              className="hover:text-[var(--accent-pineapple)] transition-colors cursor-pointer font-medium whitespace-nowrap"
            >
              Collections
            </button>
            <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
            <span className="text-white font-semibold whitespace-nowrap">{franchise.name}</span>
          </nav>
        }
      />

      {/* Franchise Editorial Overview & Timeline Order Controls */}
      <div className="max-w-[1440px] mx-auto w-full px-3.5 sm:px-7 lg:px-12 pt-5 sm:pt-6 pb-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[var(--border-subtle)]">
          <div className="min-w-0 max-w-2xl space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400 tabular-nums">
              <span className="text-[var(--accent-pineapple)] font-semibold uppercase tracking-wider">
                {franchise.category}
              </span>
              <span aria-hidden="true">·</span>
              <span>{franchise.parts.length} canonical parts</span>
            </div>
            <h2 className="text-lg sm:text-xl md:text-2xl font-bold font-display text-white tracking-tight">
              {franchise.name}
            </h2>
            {franchise.description && (
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                {franchise.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0 self-start lg:self-auto">
            <div className="flex items-center bg-[#131510] p-1 rounded-xl border border-white/[0.08] text-xs">
              <button
                type="button"
                onClick={() => setFilterType('all')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  filterType === 'all'
                    ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                All ({franchise.parts.length})
              </button>
              {movieCount > 0 && (
                <button
                  type="button"
                  onClick={() => setFilterType('movie')}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    filterType === 'movie'
                      ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Movies ({movieCount})
                </button>
              )}
              {tvCount > 0 && (
                <button
                  type="button"
                  onClick={() => setFilterType('tv')}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    filterType === 'tv'
                      ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Series ({tvCount})
                </button>
              )}
            </div>

            <div className="flex items-center bg-[#131510] p-1 rounded-xl border border-white/[0.08] text-xs">
              <button
                type="button"
                onClick={() => setOrderMode('release')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  orderMode === 'release'
                    ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Release</span>
              </button>
              <button
                type="button"
                onClick={() => setOrderMode('chronological')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  orderMode === 'chronological'
                    ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Story</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Horizontal Poster Rows */}
      <div className="max-w-[1440px] mx-auto w-full px-2 sm:px-4 space-y-2">
        {rowGroups.map(row => (
          <MediaRow
            key={row.title}
            title={row.title}
            subtitle={`${row.items.length} ${row.items.length === 1 ? 'title' : 'titles'}`}
            items={row.items}
            trackingMap={trackingMap}
            onSelect={onSelectMedia}
            onQuickAction={onQuickAction}
            onOpenNuvio={onOpenNuvio}
            onSeeMore={() => {
              const slug = row.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'franchise';
              navigate(`/see-all/collection/${encodeURIComponent(`${collectionId}-${slug}`)}`, {
                state: {
                  title: row.title,
                  subtitle: `${franchise?.name || collectionId} · ${row.items.length} titles`,
                  items: row.items,
                  backTo: window.location.pathname
                }
              });
            }}
          />
        ))}
      </div>

      {/* Curated Hub Rows for this Studio / Universe */}
      {visibleCuratedRows.length > 0 && (
        <div className="max-w-[1440px] mx-auto w-full px-2 sm:px-4 mt-8 pt-6 border-t border-[var(--border-subtle)]">
          <div className="px-4 sm:px-8 flex items-center gap-2 text-[var(--accent-pineapple)] text-[11px] font-semibold uppercase tracking-[0.14em] mb-1 font-mono">
            <Layers className="w-3.5 h-3.5" />
            <span>From Curated Hub</span>
          </div>
          <div className="space-y-2">
            {visibleCuratedRows.map(row => (
              <MediaRow
                key={row.id}
                title={row.title}
                subtitle={`${row.items.length} ${row.items.length === 1 ? 'title' : 'titles'}`}
                items={row.items}
                trackingMap={trackingMap}
                onSelect={onSelectMedia}
                onQuickAction={onQuickAction}
                onOpenNuvio={onOpenNuvio}
                onSeeMore={() => {
                  navigate(`/see-all/collection/${encodeURIComponent(`curated-${row.id}`)}`, {
                    state: {
                      title: row.title,
                      subtitle: `${row.items.length} titles · Curated Hub`,
                      items: row.items,
                      backTo: window.location.pathname
                    }
                  });
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};


