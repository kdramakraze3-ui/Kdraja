import { useEffect, useState, useCallback, useRef } from 'react';

/**
 * Disney+ 10-foot TV & D-Pad Keyboard Navigation Engine.
 * Allows full directional navigation (ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Enter, Escape)
 * across any element with `data-nav-item="true"`.
 */
export function useTvNavigation() {
  const [isTvMode, setIsTvMode] = useState<boolean>(false);
  const [activeElementId, setActiveElementId] = useState<string | null>(null);
  const lastDirectionRef = useRef<string | null>(null);

  // Toggle TV / D-Pad Mode
  const toggleTvMode = useCallback(() => {
    setIsTvMode(prev => {
      const next = !prev;
      if (next) {
        // Auto-focus first visible nav item
        setTimeout(() => {
          const firstItem = document.querySelector<HTMLElement>('[data-nav-item="true"]');
          if (firstItem) {
            firstItem.focus();
            firstItem.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
            setActiveElementId(firstItem.id || 'first-nav-item');
          }
        }, 100);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Toggle TV Mode shortcut (press 'T' when not in input)
      const target = e.target as HTMLElement;
      const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
      if (isInput) return;

      if (e.key === 't' || e.key === 'T') {
        if (!e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          toggleTvMode();
          return;
        }
      }

      // If user presses arrow keys and not currently focused on anything, enable focus mode automatically
      const isArrowKey = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key);
      if (isArrowKey) {
        const currentActive = document.activeElement as HTMLElement | null;
        const isCurrentNavItem = currentActive?.getAttribute('data-nav-item') === 'true';

        if (!isCurrentNavItem) {
          const items = Array.from(document.querySelectorAll<HTMLElement>('[data-nav-item="true"]'));
          if (items.length > 0) {
            e.preventDefault();
            const firstInView = items.find(el => {
              const rect = el.getBoundingClientRect();
              return rect.top >= 0 && rect.top <= window.innerHeight && rect.left >= 0 && rect.left <= window.innerWidth;
            }) || items[0];
            firstInView.focus();
            firstInView.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
            setIsTvMode(true);
            return;
          }
        }

        if (currentActive && isCurrentNavItem) {
          e.preventDefault();
          lastDirectionRef.current = e.key;

          const items = Array.from(document.querySelectorAll<HTMLElement>('[data-nav-item="true"]'))
            .filter(el => {
              const style = window.getComputedStyle(el);
              return style.display !== 'none' && style.visibility !== 'hidden' && el.offsetParent !== null;
            });

          const currentRect = currentActive.getBoundingClientRect();
          let bestCandidate: HTMLElement | null = null;
          let minDistance = Infinity;

          for (const item of items) {
            if (item === currentActive) continue;
            const rect = item.getBoundingClientRect();

            let isDirectionallyValid = false;
            let primaryDist = 0;
            let secondaryDist = 0;

            if (e.key === 'ArrowRight') {
              isDirectionallyValid = rect.left >= currentRect.left + 10;
              primaryDist = rect.left - currentRect.right;
              secondaryDist = Math.abs((rect.top + rect.height / 2) - (currentRect.top + currentRect.height / 2));
            } else if (e.key === 'ArrowLeft') {
              isDirectionallyValid = rect.right <= currentRect.right - 10;
              primaryDist = currentRect.left - rect.right;
              secondaryDist = Math.abs((rect.top + rect.height / 2) - (currentRect.top + currentRect.height / 2));
            } else if (e.key === 'ArrowDown') {
              isDirectionallyValid = rect.top >= currentRect.top + 10;
              primaryDist = rect.top - currentRect.bottom;
              secondaryDist = Math.abs((rect.left + rect.width / 2) - (currentRect.left + currentRect.width / 2));
            } else if (e.key === 'ArrowUp') {
              isDirectionallyValid = rect.bottom <= currentRect.bottom - 10;
              primaryDist = currentRect.top - rect.bottom;
              secondaryDist = Math.abs((rect.left + rect.width / 2) - (currentRect.left + currentRect.width / 2));
            }

            if (isDirectionallyValid) {
              // Weighted distance penalty for off-axis elements
              const totalDistance = Math.max(0, primaryDist) + secondaryDist * 2.2;
              if (totalDistance < minDistance) {
                minDistance = totalDistance;
                bestCandidate = item;
              }
            }
          }

          if (bestCandidate) {
            bestCandidate.focus();
            bestCandidate.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
            setActiveElementId(bestCandidate.id || null);
          }
        }
      }

      // Enter / Space: activate focused element
      if (e.key === 'Enter') {
        const currentActive = document.activeElement as HTMLElement | null;
        if (currentActive && currentActive.getAttribute('data-nav-item') === 'true') {
          // If it is a button or anchor, default click works, otherwise trigger click
          if (currentActive.tagName !== 'BUTTON' && currentActive.tagName !== 'A') {
            currentActive.click();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleTvMode]);

  return {
    isTvMode,
    toggleTvMode,
    activeElementId
  };
}
