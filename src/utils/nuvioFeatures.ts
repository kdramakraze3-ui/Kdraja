import type { AiringScheduleItem, NormalizedMediaStub, TrackingRecord, WatchStatus } from '../types/index.js';

export type LibraryStatusTab = 'all' | 'watching' | 'plan_to_watch' | 'on_hold' | 'watched' | 'dropped';

export interface LibraryStatusOption {
  id: LibraryStatusTab;
  label: string;
  shortLabel: string;
}

export const LIBRARY_STATUS_OPTIONS: LibraryStatusOption[] = [
  { id: 'all', label: 'All Titles', shortLabel: 'All' },
  { id: 'watching', label: 'Watching', shortLabel: 'Watching' },
  { id: 'plan_to_watch', label: 'Plan to Watch', shortLabel: 'Plan' },
  { id: 'on_hold', label: 'On Hold', shortLabel: 'On Hold' },
  { id: 'watched', label: 'Completed', shortLabel: 'Completed' },
  { id: 'dropped', label: 'Dropped', shortLabel: 'Dropped' }
];

export const VALID_WATCH_STATUSES: ReadonlyArray<WatchStatus> = [
  'watching',
  'plan_to_watch',
  'on_hold',
  'watched',
  'dropped',
  'untracked'
];

export function isValidWatchStatus(value: unknown): value is WatchStatus {
  return typeof value === 'string' && VALID_WATCH_STATUSES.includes(value as WatchStatus);
}

export function getWatchStatusLabel(status?: WatchStatus | null): string {
  switch (status) {
    case 'watching':
      return 'Watching';
    case 'plan_to_watch':
      return 'Plan to Watch';
    case 'on_hold':
      return 'On Hold';
    case 'watched':
      return 'Completed';
    case 'dropped':
      return 'Dropped';
    default:
      return 'Untracked';
  }
}

export interface LibraryProfileMemory {
  statusTab: LibraryStatusTab;
  format: 'all' | 'movie' | 'tv';
  sortBy: 'date' | 'rating' | 'title' | 'year';
}

export const DEFAULT_LIBRARY_MEMORY: LibraryProfileMemory = {
  statusTab: 'all',
  format: 'all',
  sortBy: 'date'
};

export function getLibraryMemoryStorageKey(profileId?: string | null): string {
  const safeId = String(profileId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `nuvio_library_memory_v1_${safeId}`;
}

export function computeLibraryStatusCounts(
  items: NormalizedMediaStub[],
  trackingMap: Record<string, TrackingRecord>
): Record<LibraryStatusTab, number> {
  const counts: Record<LibraryStatusTab, number> = {
    all: 0,
    watching: 0,
    plan_to_watch: 0,
    on_hold: 0,
    watched: 0,
    dropped: 0
  };
  for (const item of items) {
    const status = trackingMap[item.id]?.status;
    if (!status || status === 'untracked') continue;
    counts.all += 1;
    if (status === 'watching') counts.watching += 1;
    else if (status === 'plan_to_watch') counts.plan_to_watch += 1;
    else if (status === 'on_hold') counts.on_hold += 1;
    else if (status === 'watched') counts.watched += 1;
    else if (status === 'dropped') counts.dropped += 1;
  }
  return counts;
}

export interface LibraryFilterOptions {
  statusTab: LibraryStatusTab;
  format: 'all' | 'movie' | 'tv';
  genre: string;
  year: string;
  searchQuery: string;
  sortBy: 'date' | 'rating' | 'title' | 'year';
}

export function filterAndSortLibraryItems(
  items: NormalizedMediaStub[],
  trackingMap: Record<string, TrackingRecord>,
  opts: LibraryFilterOptions
): NormalizedMediaStub[] {
  const q = opts.searchQuery.trim().toLowerCase();
  const targetYear = opts.year && opts.year !== 'All' ? Number(opts.year) : null;

  const filtered = items.filter(item => {
    const status = trackingMap[item.id]?.status;
    if (!status || status === 'untracked') return false;
    if (opts.statusTab !== 'all' && status !== opts.statusTab) return false;
    if (opts.format !== 'all' && item.mediaType !== opts.format) return false;
    if (opts.genre && opts.genre !== 'All' && !(item.genres || []).includes(opts.genre)) return false;
    if (targetYear && Number.isFinite(targetYear) && item.year !== targetYear) return false;
    if (q && !item.title.toLowerCase().includes(q)) return false;
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (opts.sortBy === 'rating') return (b.voteAverage || 0) - (a.voteAverage || 0);
    if (opts.sortBy === 'title') return a.title.localeCompare(b.title);
    if (opts.sortBy === 'year') return (b.year || 0) - (a.year || 0);
    const timeA = trackingMap[a.id]?.updatedAt ? Date.parse(trackingMap[a.id].updatedAt) : 0;
    const timeB = trackingMap[b.id]?.updatedAt ? Date.parse(trackingMap[b.id].updatedAt) : 0;
    return timeB - timeA;
  });
}

// ============================================================================
// Episode Calendar Helpers (Agenda + Month Views, Nuvio 1.1.0 / 1.2.0)
// ============================================================================

export interface CalendarDayCell {
  dateKey: string; // YYYY-MM-DD
  day: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

export function formatDateKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeAirDateKey(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const isoMatch = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return null;
  return formatDateKey(new Date(parsed));
}

export function buildMonthGrid(
  year: number,
  monthIndex: number, // 0-indexed (0 = Jan, 11 = Dec)
  todayKey: string = formatDateKey(new Date())
): CalendarDayCell[] {
  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1));
  const startWeekday = firstOfMonth.getUTCDay(); // 0 = Sun
  const gridStart = new Date(Date.UTC(year, monthIndex, 1 - startWeekday));

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const cur = new Date(gridStart.getTime() + i * 86_400_000);
    const dateKey = formatDateKey(cur);
    cells.push({
      dateKey,
      day: cur.getUTCDate(),
      inCurrentMonth: cur.getUTCMonth() === monthIndex && cur.getUTCFullYear() === year,
      isToday: dateKey === todayKey
    });
  }
  return cells;
}

export function isSeasonPremiereItem(item: Pick<AiringScheduleItem, 'seasonNumber' | 'episodeNumber'>): boolean {
  return item.episodeNumber === 1;
}

export function bucketScheduleByDate(
  items: AiringScheduleItem[]
): Map<string, AiringScheduleItem[]> {
  const map = new Map<string, AiringScheduleItem[]>();
  for (const item of items) {
    const key = normalizeAirDateKey(item.airDate);
    if (!key) continue;
    const list = map.get(key);
    if (list) list.push(item);
    else map.set(key, [item]);
  }
  return map;
}

export interface ScheduleFilterOptions {
  activeFilter: 'all' | 'anime' | 'kdrama' | 'tracked';
  searchQuery: string;
  hidePausedOrDropped: boolean;
  trackingMap: Record<string, TrackingRecord>;
}

export function filterScheduleItems(
  items: AiringScheduleItem[],
  opts: ScheduleFilterOptions
): AiringScheduleItem[] {
  const q = opts.searchQuery.trim().toLowerCase();
  const filtered = items.filter(item => {
    if (q && !item.title.toLowerCase().includes(q)) return false;
    const status = opts.trackingMap[item.id]?.status;
    if (opts.hidePausedOrDropped && (status === 'on_hold' || status === 'dropped')) {
      return false;
    }
    if (opts.activeFilter === 'anime') return Boolean(item.isAnime);
    if (opts.activeFilter === 'kdrama') return Boolean(item.isKdrama);
    if (opts.activeFilter === 'tracked') return Boolean(status && status !== 'untracked');
    return true;
  });

  return [...filtered].sort((a, b) => {
    const timeA = a.airDate ? Date.parse(a.airDate) : 0;
    const timeB = b.airDate ? Date.parse(b.airDate) : 0;
    return (Number.isFinite(timeA) ? timeA : 0) - (Number.isFinite(timeB) ? timeB : 0);
  });
}

// ============================================================================
// Safe Ordering Helpers (Drag-to-Reorder Add-ons, Nuvio 1.1.0 / 1.2.0)
// ============================================================================

export function reorderItemsById<T extends { id: string }>(
  items: T[],
  orderedIds: string[]
): T[] {
  const byId = new Map<string, T>();
  for (const item of items) {
    byId.set(item.id, item);
  }
  const result: T[] = [];
  const seen = new Set<string>();
  for (const rawId of orderedIds) {
    if (seen.has(rawId)) continue;
    const item = byId.get(rawId);
    if (item) {
      result.push(item);
      seen.add(rawId);
    }
  }
  for (const item of items) {
    if (!seen.has(item.id)) {
      result.push(item);
      seen.add(item.id);
    }
  }
  return result;
}

export function moveItemByDelta<T extends { id: string }>(
  items: T[],
  id: string,
  delta: number
): T[] {
  const idx = items.findIndex(item => item.id === id);
  if (idx < 0) return items;
  const targetIdx = Math.max(0, Math.min(items.length - 1, idx + delta));
  if (targetIdx === idx) return items;
  const copy = [...items];
  const [moved] = copy.splice(idx, 1);
  copy.splice(targetIdx, 0, moved);
  return copy;
}

// ============================================================================
// Profile PIN & Binge Helpers (Nuvio 1.1.0)
// ============================================================================

export function isValidProfilePin(pin: string): boolean {
  return /^\d{4}$/.test(String(pin || '').trim());
}

export function shouldPromptStillWatching(autoPlayedCount: number, limit: number): boolean {
  if (!Number.isFinite(limit) || limit < 2) return false;
  return autoPlayedCount >= Math.floor(limit);
}
