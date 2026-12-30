import React, { useState, useEffect, useMemo } from 'react';
import { Compass, Clock, Calendar } from 'lucide-react';
import {
  NormalizedMediaStub,
  TrackingRecord,
  UniverseTimeline,
  UniverseTimelineItem
} from '../../types/index.js';
import { api } from '../../services/api.js';
import { MediaRow } from './MediaRow.js';
import { useRouter } from '../../router/index.js';

interface UniverseWatchOrderProps {
  mediaId: number;
  onSelectTitle: (tmdbId: number, mediaType: 'movie' | 'tv') => void;
  trackingMap?: Record<string, TrackingRecord>;
  onQuickAction?: (action: 'toggle-watched' | 'toggle-watchlist' | 'toggle-favorite', media: NormalizedMediaStub) => void;
}

interface TimelineRowGroup {
  title: string;
  items: UniverseTimelineItem[];
}

const EMPTY_TRACKING_MAP: Record<string, TrackingRecord> = {};
const NOOP_QUICK_ACTION = () => {};

function sortTimelineItems(
  items: UniverseTimelineItem[],
  orderMode: 'chronological' | 'release'
): UniverseTimelineItem[] {
  return [...items].sort((a, b) =>
    orderMode === 'chronological'
      ? a.orderChronological - b.orderChronological
      : a.orderRelease - b.orderRelease
  );
}

function buildTimelineRowGroups(
  sortedItems: UniverseTimelineItem[],
  franchiseName: string,
  orderMode: 'chronological' | 'release'
): TimelineRowGroup[] {
  if (sortedItems.length === 0) return [];

  const rawMap = new Map<string, UniverseTimelineItem[]>();
  for (const item of sortedItems) {
    const phase = item.sagaPhase || franchiseName || 'Watch Order';
    const list = rawMap.get(phase);
    if (list) {
      list.push(item);
    } else {
      rawMap.set(phase, [item]);
    }
  }

  const rawGroups: TimelineRowGroup[] = Array.from(rawMap.entries()).map(([title, items]) => ({
    title,
    items
  }));

  if (rawGroups.length === 1) {
    return [{ title: franchiseName || rawGroups[0].title, items: sortedItems }];
  }

  const multiGroups: Array<{ group: TimelineRowGroup; originalIndex: number }> = [];
  const singleGroups: Array<{ item: UniverseTimelineItem; originalIndex: number }> = [];

  rawGroups.forEach((group, idx) => {
    if (group.items.length === 1) {
      singleGroups.push({ item: group.items[0], originalIndex: idx });
    } else {
      multiGroups.push({ group: { title: group.title, items: [...group.items] }, originalIndex: idx });
    }
  });

  if (multiGroups.length === 0) {
    return [{ title: franchiseName || 'Watch Order', items: sortedItems }];
  }

  const result: TimelineRowGroup[] = multiGroups.map(entry => entry.group);

  if (singleGroups.length >= 2) {
    result.push({
      title: 'More in this collection',
      items: sortTimelineItems(singleGroups.map(s => s.item), orderMode)
    });
  } else if (singleGroups.length === 1) {
    const { item, originalIndex } = singleGroups[0];
    const nextIdx = multiGroups.findIndex(entry => entry.originalIndex > originalIndex);
    const targetIdx = nextIdx !== -1 ? nextIdx : multiGroups.length - 1;
    result[targetIdx].items = sortTimelineItems([...result[targetIdx].items, item], orderMode);
  }

  if (result.length === 1) {
    return [{ title: franchiseName || result[0].title, items: result[0].items }];
  }

  return result;
}

export const UniverseWatchOrder: React.FC<UniverseWatchOrderProps> = ({
  mediaId,
  onSelectTitle,
  trackingMap = EMPTY_TRACKING_MAP,
  onQuickAction = NOOP_QUICK_ACTION
}) => {
  const { navigate } = useRouter();
  const [timeline, setTimeline] = useState<UniverseTimeline | null>(null);
  const [orderMode, setOrderMode] = useState<'chronological' | 'release'>('chronological');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    api.getUniverseTimeline(mediaId)
      .then(res => {
        if (isMounted) {
          setTimeline(res);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [mediaId]);

  const rowGroups = useMemo(() => {
    if (!timeline) return [];
    const activeItems =
      orderMode === 'chronological' ? timeline.chronologicalOrder : timeline.releaseOrder;
    const sortedItems = sortTimelineItems(activeItems, orderMode);
    const groups = buildTimelineRowGroups(sortedItems, timeline.franchiseName, orderMode);

    return groups.map(group => ({
      title: group.title,
      items: group.items.map((item): NormalizedMediaStub => ({
        id: item.id,
        tmdbId: item.tmdbId,
        title: item.title,
        mediaType: item.mediaType,
        posterUrl: item.posterUrl,
        nativePosterUrl: item.posterUrl && !item.posterUrl.includes('pictorium') ? item.posterUrl : undefined,
        backdropUrl: item.posterUrl,
        year: item.year,
        voteAverage: item.voteAverage,
        canonicalOrder: orderMode === 'chronological' ? item.orderChronological : item.orderRelease
      }))
    }));
  }, [timeline, orderMode]);

  if (isLoading || !timeline || rowGroups.length === 0) return null;

  return (
    <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-6">
      {/* Header and Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <Compass className="w-4 h-4 text-[var(--accent-pineapple)]" />
          <h2 className="text-base font-bold font-display text-white">
            {timeline.franchiseName}
          </h2>
          <span className="text-[11px] font-mono text-zinc-400">
            · Watch Order
          </span>
        </div>

        {/* Chronological vs Release Toggle */}
        <div className="flex items-center gap-1 bg-[var(--bg-surface)] p-0.5 rounded-lg border border-[var(--border-subtle)] self-start sm:self-auto text-xs">
          <button
            type="button"
            onClick={() => setOrderMode('chronological')}
            className={`px-3 py-1 rounded-md font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
              orderMode === 'chronological'
                ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Clock className="w-3 h-3" />
            Chronological Story
          </button>
          <button
            type="button"
            onClick={() => setOrderMode('release')}
            className={`px-3 py-1 rounded-md font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
              orderMode === 'release'
                ? 'bg-[var(--accent-pineapple)] text-black font-bold'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Calendar className="w-3 h-3" />
            Release Date
          </button>
        </div>
      </div>

      {/* Horizontal Poster Rows */}
      <div className="-mx-4 sm:-mx-8 space-y-1">
        {rowGroups.map(row => (
          <MediaRow
            key={row.title}
            title={row.title}
            subtitle={`${row.items.length} ${row.items.length === 1 ? 'title' : 'titles'}`}
            items={row.items}
            trackingMap={trackingMap}
            onSelect={(media) => {
              const resolvedId = media.tmdbId || Number(String(media.id).replace(/\D/g, ''));
              if (resolvedId > 0) {
                onSelectTitle(resolvedId, media.mediaType === 'tv' ? 'tv' : 'movie');
              }
            }}
            onQuickAction={onQuickAction}
            onSeeMore={() => {
              const slug = row.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'universe';
              navigate(`/see-all/collection/universe-${encodeURIComponent(slug)}`, {
                state: {
                  title: `${timeline.franchiseName} · ${row.title}`,
                  subtitle: `${row.items.length} titles · ${orderMode === 'chronological' ? 'Chronological Story Order' : 'Release Order'}`,
                  items: row.items,
                  backTo: window.location.pathname
                }
              });
            }}
          />
        ))}
      </div>
    </div>
  );
};

