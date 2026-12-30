import { DynamicEventSummary } from '../types/index.js';

export type InterfaceStyle = 'auto' | 'always_normal' | 'always_event';

const STYLE_STORAGE_KEY = 'pineapple_interface_style';
const SESSION_DISMISS_KEY = 'pineapple_session_dismiss_event';

/**
 * Returns the stored interface style setting: 'auto' | 'always_normal' | 'always_event'
 */
export function getStoredInterfaceStyle(): InterfaceStyle {
  if (typeof localStorage === 'undefined') return 'auto';
  try {
    const val = localStorage.getItem(STYLE_STORAGE_KEY);
    if (val === 'always_normal' || val === 'always_event' || val === 'auto') {
      return val;
    }
  } catch {}
  return 'auto';
}

/**
 * Sets and persists the interface style setting
 */
export function setStoredInterfaceStyle(style: InterfaceStyle) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STYLE_STORAGE_KEY, style);
  } catch {}
}

/**
 * Checks if the user dismissed the event mode for the current session
 */
export function isEventDismissedForSession(): boolean {
  if (typeof sessionStorage === 'undefined') return false;
  try {
    return sessionStorage.getItem(SESSION_DISMISS_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * Dismisses event mode for the remainder of the session (switches to Normal UI)
 */
export function dismissEventForSession() {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(SESSION_DISMISS_KEY, 'true');
  } catch {}
}

/**
 * Clears session dismissal of event mode
 */
export function clearSessionEventDismissal() {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.removeItem(SESSION_DISMISS_KEY);
  } catch {}
}

/**
 * Helper to compute days between two UTC dates
 */
function getDaysDiff(targetIso: string | null | undefined, refDate: Date): number | null {
  if (!targetIso) return null;
  const parts = targetIso.slice(0, 10).split('-').map(n => parseInt(n, 10));
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  const refUtc = Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth(), refDate.getUTCDate());
  const targetUtc = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  return Math.round((targetUtc - refUtc) / 86400000);
}

/**
 * Determines whether a dynamic event is active TODAY.
 * Active if:
 * 1. Status is 'live'
 * 2. Or releaseDate is within active window: 3 days before premiere through 2 days after
 * 3. Or explicit active window includes today
 */
export function isEventActiveToday(
  event: DynamicEventSummary | null | undefined,
  refDate: Date = new Date()
): boolean {
  if (!event) return false;
  if (event.status === 'live') return true;

  if (event.releaseDate) {
    const diff = getDaysDiff(event.releaseDate, refDate);
    // Active if premiering today, within 3 days before premiere, or within 2 days after
    if (diff !== null && diff >= -2 && diff <= 3) {
      return true;
    }
  }

  return false;
}

/**
 * getActiveEvent(events, refDate):
 * Returns the highest priority event whose start/end dates include today, or null.
 * If multiple events overlap, returns the highest priority one.
 */
export function getActiveEvent(
  events: DynamicEventSummary[],
  refDate: Date = new Date()
): DynamicEventSummary | null {
  if (!Array.isArray(events) || events.length === 0) return null;

  const activeEvents = events.filter(e => isEventActiveToday(e, refDate));

  if (activeEvents.length === 0) return null;

  // Sort by priority (live status > popularity > daysUntil)
  activeEvents.sort((a, b) => {
    if (a.status === 'live' && b.status !== 'live') return -1;
    if (b.status === 'live' && a.status !== 'live') return 1;
    return (b.popularity || 0) - (a.popularity || 0);
  });

  return activeEvents[0];
}

/**
 * Returns overlapping active events other than the lead active event
 */
export function getOverlappingActiveEvents(
  events: DynamicEventSummary[],
  leadEventId?: string,
  refDate: Date = new Date()
): DynamicEventSummary[] {
  if (!Array.isArray(events) || events.length === 0) return [];
  return events.filter(e => isEventActiveToday(e, refDate) && e.id !== leadEventId);
}

/**
 * Resolves the effective UI Mode ('normal' | 'event') given the stored style, active event, and session state.
 */
export function resolveEffectiveUiMode(options: {
  interfaceStyle: InterfaceStyle;
  activeEvent: DynamicEventSummary | null;
  hasActiveEventData: boolean;
  isSessionDismissed: boolean;
}): 'normal' | 'event' {
  const { interfaceStyle, activeEvent, hasActiveEventData, isSessionDismissed } = options;

  if (!hasActiveEventData) {
    // If event data fails to load, silently fall back to Normal UI
    return 'normal';
  }

  if (interfaceStyle === 'always_normal') {
    return 'normal';
  }

  if (interfaceStyle === 'always_event') {
    return isSessionDismissed ? 'normal' : 'event';
  }

  // Auto mode: follows getActiveEvent()
  if (isSessionDismissed) {
    return 'normal';
  }

  return activeEvent ? 'event' : 'normal';
}
