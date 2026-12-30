import { useEffect, useState } from 'react';
import {
  getPosterOrientation,
  getPosterUrlPattern,
  hasCustomPosterUrlPattern,
  PosterOrientation
} from '../utils/posterPattern.js';

export interface PosterPatternSnapshot {
  pattern: string;
  isCustom: boolean;
  orientation: PosterOrientation;
}

type PatternListener = (snapshot: PosterPatternSnapshot) => void;

function readSnapshot(): PosterPatternSnapshot {
  return {
    pattern: getPosterUrlPattern(),
    isCustom: hasCustomPosterUrlPattern(),
    orientation: getPosterOrientation()
  };
}

let currentSnapshot: PosterPatternSnapshot = readSnapshot();
const patternListeners = new Set<PatternListener>();
let patternEventsBound = false;

function broadcastPatternSnapshot() {
  const next = readSnapshot();
  if (
    next.pattern === currentSnapshot.pattern &&
    next.isCustom === currentSnapshot.isCustom &&
    next.orientation === currentSnapshot.orientation
  ) {
    return;
  }
  currentSnapshot = next;
  patternListeners.forEach(listener => listener(currentSnapshot));
}

function bindPatternEvents() {
  if (patternEventsBound || typeof window === 'undefined') return;
  patternEventsBound = true;
  window.addEventListener('poster-pattern-changed', broadcastPatternSnapshot);
  window.addEventListener('poster-orientation-changed', broadcastPatternSnapshot);
  window.addEventListener('storage', broadcastPatternSnapshot);
}

function unbindPatternEventsIfUnused() {
  if (patternListeners.size > 0 || !patternEventsBound || typeof window === 'undefined') return;
  window.removeEventListener('poster-pattern-changed', broadcastPatternSnapshot);
  window.removeEventListener('poster-orientation-changed', broadcastPatternSnapshot);
  window.removeEventListener('storage', broadcastPatternSnapshot);
  patternEventsBound = false;
}

export function usePosterUrlPattern(): PosterPatternSnapshot {
  const [snapshot, setSnapshot] = useState<PosterPatternSnapshot>(() => {
    const fresh = readSnapshot();
    currentSnapshot = fresh;
    return fresh;
  });

  useEffect(() => {
    const listener: PatternListener = next => setSnapshot(next);
    patternListeners.add(listener);
    bindPatternEvents();

    const latest = readSnapshot();
    if (
      latest.pattern !== currentSnapshot.pattern ||
      latest.isCustom !== currentSnapshot.isCustom ||
      latest.orientation !== currentSnapshot.orientation
    ) {
      currentSnapshot = latest;
      setSnapshot(latest);
    }

    return () => {
      patternListeners.delete(listener);
      unbindPatternEventsIfUnused();
    };
  }, []);

  return snapshot;
}

export function usePosterOrientation(): PosterOrientation {
  return usePosterUrlPattern().orientation;
}
