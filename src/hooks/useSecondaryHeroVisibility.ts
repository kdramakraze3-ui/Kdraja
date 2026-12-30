import { useState, useEffect, useCallback } from 'react';

const SECONDARY_HERO_STORAGE_KEY = 'pineapple_secondary_hero_visible';
const HERO_VISIBILITY_EVENT = 'pineapple_secondary_hero_visibility_change';

export function getSecondaryHeroVisible(): boolean {
  try {
    const item = localStorage.getItem(SECONDARY_HERO_STORAGE_KEY);
    return item === null ? true : item !== 'false';
  } catch {
    return true;
  }
}

export function setSecondaryHeroVisible(visible: boolean): void {
  try {
    localStorage.setItem(SECONDARY_HERO_STORAGE_KEY, String(visible));
    window.dispatchEvent(new CustomEvent(HERO_VISIBILITY_EVENT, { detail: { visible } }));
  } catch {}
}

export function toggleSecondaryHeroVisible(): boolean {
  const next = !getSecondaryHeroVisible();
  setSecondaryHeroVisible(next);
  return next;
}

export function useSecondaryHeroVisibility(): [
  boolean,
  (val: boolean | ((prev: boolean) => boolean)) => void,
  () => void
] {
  const [isVisible, setIsVisible] = useState<boolean>(() => getSecondaryHeroVisible());

  useEffect(() => {
    const handleUpdate = () => {
      setIsVisible(getSecondaryHeroVisible());
    };

    window.addEventListener(HERO_VISIBILITY_EVENT, handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener(HERO_VISIBILITY_EVENT, handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  const setVisibility = useCallback((val: boolean | ((prev: boolean) => boolean)) => {
    setIsVisible(prev => {
      const next = typeof val === 'function' ? val(prev) : val;
      setSecondaryHeroVisible(next);
      return next;
    });
  }, []);

  const toggle = useCallback(() => {
    setIsVisible(prev => {
      const next = !prev;
      setSecondaryHeroVisible(next);
      return next;
    });
  }, []);

  return [isVisible, setVisibility, toggle];
}
