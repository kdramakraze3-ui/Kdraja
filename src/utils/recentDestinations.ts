export interface RecentDestination {
  id: string;
  type: 'group' | 'folder' | 'collection' | 'event-hub' | 'announcements' | 'buzz';
  title: string;
  subtitle?: string;
  path: string;
  thumbnailUrl?: string;
  visitedAt: number;
}

const STORAGE_KEY = 'pineapple_recent_destinations_v1';
const EVENT_NAME = 'pineapple:recent-destinations-changed';
const MAX_RECENT_ITEMS = 4;

export function getRecentDestinations(): RecentDestination[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentDestination =>
          Boolean(item && typeof item.id === 'string' && typeof item.title === 'string' && typeof item.path === 'string')
      )
      .slice(0, MAX_RECENT_ITEMS);
  } catch {
    return [];
  }
}

export function recordRecentDestination(dest: Omit<RecentDestination, 'visitedAt'>): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!dest.id || !dest.title || !dest.path) return;
    const existing = getRecentDestinations();
    const filtered = existing.filter(item => item.path !== dest.path && item.id !== dest.id);
    const next: RecentDestination[] = [
      { ...dest, visitedAt: Date.now() },
      ...filtered
    ].slice(0, MAX_RECENT_ITEMS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: next }));
  } catch {
    // ignore storage quota failures
  }
}

export function clearRecentDestinations(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: [] }));
  } catch {
    // ignore
  }
}

export const RECENT_DESTINATIONS_EVENT = EVENT_NAME;
