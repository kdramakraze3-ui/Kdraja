import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';

export type HeroSliderState = 'idle' | 'dragging' | 'transitioning' | 'loading' | 'disposed';

interface UseHeroSliderOptions {
  slideCount: number;
  resetKey?: string;
  autoAdvanceMs?: number;
  paused?: boolean;
  wrapClones?: boolean;
  onIndexChange?: (index: number) => void;
}

interface AuthoritativeHeroState {
  status: HeroSliderState;
  activeIndex: number;
  targetIndex: number | null;
  slideDirection: 1 | -1;
  transitionId: number;
}

interface GestureState {
  id: number;
  kind: 'touch' | 'mouse';
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  startTime: number;
  baseOffsetPx: number;
  lockedAxis: 'horizontal' | 'vertical' | null;
}

const NORMAL_SLIDE_DURATION_MS = 320;
const WRAP_SLIDE_DURATION_MS = 300;
const SNAP_BACK_DURATION_MS = 260;
const SLIDE_EASING = 'cubic-bezier(0.16, 1, 0.3, 1)';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getComputedTranslateXPx(el: HTMLElement): number | null {
  if (typeof window === 'undefined') return null;
  const raw = window.getComputedStyle(el).transform;
  if (!raw || raw === 'none') return null;

  if (typeof DOMMatrix !== 'undefined') {
    try {
      const matrix = new DOMMatrix(raw);
      return Number.isFinite(matrix.m41) ? matrix.m41 : null;
    } catch {
      // fall through to string parse
    }
  }

  const m3d = raw.match(/^matrix3d\((.+)\)$/);
  if (m3d) {
    const parts = m3d[1].split(',').map(Number);
    return Number.isFinite(parts[12]) ? parts[12] : null;
  }

  const m2d = raw.match(/^matrix\((.+)\)$/);
  if (m2d) {
    const parts = m2d[1].split(',').map(Number);
    return Number.isFinite(parts[4]) ? parts[4] : null;
  }

  return null;
}

export function useHeroSlider({
  slideCount,
  resetKey,
  autoAdvanceMs = 0,
  paused = false,
  wrapClones = false,
  onIndexChange
}: UseHeroSliderOptions) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [slideDirection, setSlideDirection] = useState<1 | -1>(1);
  const [sliderState, setSliderState] = useState<HeroSliderState>('idle');
  const [transitionId, setTransitionId] = useState(0);
  const [isHovered, setIsHovered] = useState(false);

  const hasClones = Boolean(wrapClones) && slideCount > 1;
  const hasClonesRef = useRef<boolean>(hasClones);
  hasClonesRef.current = hasClones;

  const containerRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const gestureRef = useRef<GestureState | null>(null);
  const activeAnimationRef = useRef<Animation | null>(null);
  const rafFallbackRef = useRef<number | null>(null);
  const didDragRef = useRef(false);
  const didDragTimerRef = useRef<number | null>(null);
  const autoAdvanceTimerRef = useRef<number | null>(null);
  const windowMouseCleanupRef = useRef<(() => void) | null>(null);
  const lastResetKeyRef = useRef<string | undefined>(resetKey);
  const slideCountRef = useRef<number>(slideCount);
  slideCountRef.current = slideCount;

  const activeVisualSlotRef = useRef<number>(hasClones ? 1 : 0);

  const onIndexChangeRef = useRef(onIndexChange);
  onIndexChangeRef.current = onIndexChange;

  // Single authoritative state machine ref
  const authRef = useRef<AuthoritativeHeroState>({
    status: 'idle',
    activeIndex: 0,
    targetIndex: null,
    slideDirection: 1,
    transitionId: 0
  });

  const safeIndex = slideCount > 0 ? ((activeIndex % slideCount) + slideCount) % slideCount : 0;

  const slotForIndex = useCallback((idx: number): number => {
    return hasClonesRef.current ? idx + 1 : idx;
  }, []);

  const getTrackWidth = useCallback((): number => {
    const track = trackRef.current;
    if (track && track.clientWidth > 0) return track.clientWidth;
    const container = containerRef.current;
    if (container && container.clientWidth > 0) return container.clientWidth;
    return 800;
  }, []);

  const cancelActiveAnimation = useCallback((): number | null => {
    let capturedOffsetPx: number | null = null;
    const track = trackRef.current;
    if (track) {
      capturedOffsetPx = getComputedTranslateXPx(track);
    }

    const anim = activeAnimationRef.current;
    if (anim) {
      activeAnimationRef.current = null;
      anim.onfinish = null;
      anim.oncancel = null;
      try {
        anim.cancel();
      } catch {
        // ignore already-finished animations
      }
    }

    if (rafFallbackRef.current !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafFallbackRef.current);
      rafFallbackRef.current = null;
    }

    return capturedOffsetPx;
  }, []);

  const commitTrackRestingTransform = useCallback(
    (index: number) => {
      const slot = slotForIndex(index);
      activeVisualSlotRef.current = slot;
      const track = trackRef.current;
      if (!track) return;
      track.style.transition = 'none';
      track.style.opacity = '1';
      track.style.transform = `translate3d(-${slot * 100}%, 0, 0)`;
    },
    [slotForIndex]
  );

  const setStatus = useCallback((nextStatus: HeroSliderState) => {
    if (authRef.current.status === 'disposed' && nextStatus !== 'disposed') return;
    authRef.current.status = nextStatus;
    setSliderState(nextStatus);
  }, []);

  const runSlideAnimation = useCallback(
    (
      targetIdx: number,
      direction: 1 | -1,
      fromPx: number | null,
      options: { isWrap?: boolean; isSnapBack?: boolean; animSlot?: number } = {}
    ) => {
      if (authRef.current.status === 'disposed') return;

      const myTransitionId = ++authRef.current.transitionId;
      authRef.current.activeIndex = targetIdx;
      authRef.current.targetIndex = targetIdx;
      authRef.current.slideDirection = direction;
      authRef.current.status = 'transitioning';

      setTransitionId(myTransitionId);
      setSlideDirection(direction);
      setActiveIndex(targetIdx);
      setSliderState('transitioning');

      const track = trackRef.current;
      if (!track) {
        activeVisualSlotRef.current = slotForIndex(targetIdx);
        authRef.current.targetIndex = null;
        setStatus('idle');
        return;
      }

      const animSlot = options.animSlot ?? slotForIndex(targetIdx);
      activeVisualSlotRef.current = animSlot;
      const targetTransform = `translate3d(-${animSlot * 100}%, 0, 0)`;

      const duration = prefersReducedMotion()
        ? 1
        : options.isSnapBack
        ? SNAP_BACK_DURATION_MS
        : options.isWrap
        ? WRAP_SLIDE_DURATION_MS
        : NORMAL_SLIDE_DURATION_MS;

      const finishTransition = () => {
        if (
          authRef.current.status === 'disposed' ||
          authRef.current.transitionId !== myTransitionId ||
          authRef.current.activeIndex !== targetIdx
        ) {
          return;
        }
        activeAnimationRef.current = null;
        // If animation targeted a wrap clone slot (0 or count + 1), silently align to the canonical identical slot
        if (animSlot !== slotForIndex(targetIdx)) {
          commitTrackRestingTransform(targetIdx);
        } else {
          activeVisualSlotRef.current = animSlot;
        }
        authRef.current.targetIndex = null;
        setStatus('idle');
      };

      if (typeof track.animate !== 'function') {
        commitTrackRestingTransform(targetIdx);
        rafFallbackRef.current = window.requestAnimationFrame(() => {
          rafFallbackRef.current = null;
          finishTransition();
        });
        return;
      }

      const trackWidth = getTrackWidth();
      let keyframes: Keyframe[];

      if (options.isWrap && !hasClonesRef.current) {
        // Fallback when wrap clones aren't mounted: crisp 100% opacity tiny slide without opacity flash
        track.style.transition = 'none';
        track.style.opacity = '1';
        track.style.transform = targetTransform;
        const enterShift = direction >= 0 ? 4 : -4;
        keyframes = [
          { transform: `translate3d(${-animSlot * 100 + enterShift}%, 0, 0)` },
          { transform: targetTransform }
        ];
      } else {
        const startPercent =
          fromPx !== null && Number.isFinite(fromPx)
            ? (fromPx / trackWidth) * 100
            : -animSlot * 100;
        const fromTransform = `translate3d(${startPercent}%, 0, 0)`;

        // Commit resting targetTransform BEFORE starting WAAPI with fill: 'none'
        // so there is zero fill-cancel compositor flash when the animation finishes.
        track.style.transition = 'none';
        track.style.opacity = '1';
        track.style.transform = targetTransform;
        keyframes = [{ transform: fromTransform }, { transform: targetTransform }];
      }

      const anim = track.animate(keyframes, {
        duration,
        easing: SLIDE_EASING,
        fill: 'none'
      });

      activeAnimationRef.current = anim;

      anim.onfinish = () => {
        if (activeAnimationRef.current === anim) {
          activeAnimationRef.current = null;
        }
        anim.onfinish = null;
        anim.oncancel = null;
        finishTransition();
      };

      anim.oncancel = () => {
        if (activeAnimationRef.current === anim) {
          activeAnimationRef.current = null;
        }
      };
    },
    [commitTrackRestingTransform, getTrackWidth, setStatus, slotForIndex]
  );

  const normalizeWrapCapturedPx = useCallback(
    (capturedPx: number, targetIdx: number, trackWidth: number, count: number): number => {
      if (!hasClonesRef.current || count <= 1) return capturedPx;
      const prevVisualSlot = activeVisualSlotRef.current;
      // Interrupting backward wrap into clone slot 0 (which mirrors slot `count`)
      if (prevVisualSlot === 0 && targetIdx !== 0) {
        return capturedPx - count * trackWidth;
      }
      // Interrupting forward wrap into clone slot `count + 1` (which mirrors slot `1`)
      if (prevVisualSlot === count + 1 && targetIdx !== count - 1) {
        return capturedPx + count * trackWidth;
      }
      return capturedPx;
    },
    []
  );

  const navigateTo = useCallback(
    (targetIdx: number, explicitDirection?: 1 | -1) => {
      if (authRef.current.status === 'disposed') return;
      const count = slideCountRef.current;
      if (count <= 0) return;

      const wrapped = ((targetIdx % count) + count) % count;
      const prevIdx = Math.max(0, Math.min(count - 1, authRef.current.activeIndex));

      if (count === 1 || (wrapped === prevIdx && authRef.current.status === 'idle')) {
        return;
      }

      const isForwardWrap = count > 1 && prevIdx === count - 1 && wrapped === 0;
      const isBackwardWrap = count > 1 && prevIdx === 0 && wrapped === count - 1;
      const isWrap =
        count > 2
          ? isForwardWrap || isBackwardWrap
          : count === 2 &&
            ((isForwardWrap && explicitDirection === 1) ||
              (isBackwardWrap && explicitDirection === -1));

      const direction: 1 | -1 =
        explicitDirection ??
        (isWrap ? (isForwardWrap ? 1 : -1) : wrapped >= prevIdx ? 1 : -1);

      const trackWidth = getTrackWidth();
      const capturedFromPx = cancelActiveAnimation();
      const prevSlot = activeVisualSlotRef.current;

      let animSlot = slotForIndex(wrapped);
      if (hasClonesRef.current && isWrap) {
        if (direction >= 0 && prevIdx === count - 1 && wrapped === 0) {
          animSlot = count + 1;
        } else if (direction < 0 && prevIdx === 0 && wrapped === count - 1) {
          animSlot = 0;
        }
      }

      let fromPx: number;
      if (capturedFromPx !== null) {
        // Keep exact live visual position when going straight into clone slot 0 or count + 1
        if (animSlot === 0 && prevSlot === 0) {
          fromPx = capturedFromPx;
        } else if (animSlot === count + 1 && prevSlot === count + 1) {
          fromPx = capturedFromPx;
        } else if (animSlot === 0 && prevSlot === 1) {
          fromPx = capturedFromPx;
        } else if (animSlot === count + 1 && prevSlot === count) {
          fromPx = capturedFromPx;
        } else {
          fromPx = normalizeWrapCapturedPx(capturedFromPx, wrapped, trackWidth, count);
        }
      } else {
        fromPx = -prevSlot * trackWidth;
      }

      runSlideAnimation(wrapped, direction, fromPx, { isWrap, animSlot });
      onIndexChangeRef.current?.(wrapped);
    },
    [cancelActiveAnimation, getTrackWidth, normalizeWrapCapturedPx, runSlideAnimation, slotForIndex]
  );

  const goTo = useCallback(
    (nextIdx: number) => {
      navigateTo(nextIdx);
    },
    [navigateTo]
  );

  const next = useCallback(() => {
    const count = slideCountRef.current;
    if (count <= 1) return;
    const prevIdx = Math.max(0, Math.min(count - 1, authRef.current.activeIndex));
    const nextIdx = (prevIdx + 1) % count;
    navigateTo(nextIdx, 1);
  }, [navigateTo]);

  const prev = useCallback(() => {
    const count = slideCountRef.current;
    if (count <= 1) return;
    const prevIdx = Math.max(0, Math.min(count - 1, authRef.current.activeIndex));
    const nextIdx = (prevIdx - 1 + count) % count;
    navigateTo(nextIdx, -1);
  }, [navigateTo]);

  // Initial mount & clone mode alignment
  useLayoutEffect(() => {
    if (authRef.current.status === 'idle') {
      commitTrackRestingTransform(authRef.current.activeIndex);
    }
  }, [hasClones, slideCount, commitTrackRestingTransform]);

  // Reset cleanly when resetKey changes (e.g., switching tab/category/filter)
  useEffect(() => {
    if (resetKey !== undefined && lastResetKeyRef.current !== resetKey) {
      lastResetKeyRef.current = resetKey;
      gestureRef.current = null;
      if (windowMouseCleanupRef.current) {
        windowMouseCleanupRef.current();
        windowMouseCleanupRef.current = null;
      }
      cancelActiveAnimation();
      authRef.current.transitionId += 1;
      authRef.current.activeIndex = 0;
      authRef.current.targetIndex = null;
      authRef.current.slideDirection = 1;
      authRef.current.status = 'idle';

      setTransitionId(authRef.current.transitionId);
      setActiveIndex(0);
      setSlideDirection(1);
      setSliderState('idle');
      commitTrackRestingTransform(0);
    }
  }, [resetKey, cancelActiveAnimation, commitTrackRestingTransform]);

  // Clamp authoritative index if slideCount shrinks
  useEffect(() => {
    if (slideCount > 0 && authRef.current.activeIndex >= slideCount) {
      cancelActiveAnimation();
      authRef.current.transitionId += 1;
      authRef.current.activeIndex = 0;
      authRef.current.targetIndex = null;
      authRef.current.status = 'idle';
      setTransitionId(authRef.current.transitionId);
      setActiveIndex(0);
      setSliderState('idle');
      commitTrackRestingTransform(0);
    }
  }, [slideCount, cancelActiveAnimation, commitTrackRestingTransform]);

  // Auto-advance timer when explicitly enabled (> 0) and idle/unhovered/visible
  useEffect(() => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }

    if (
      autoAdvanceMs <= 0 ||
      paused ||
      isHovered ||
      slideCount <= 1 ||
      sliderState !== 'idle'
    ) {
      return;
    }

    const scheduledTransitionId = authRef.current.transitionId;
    autoAdvanceTimerRef.current = window.setTimeout(() => {
      autoAdvanceTimerRef.current = null;
      if (
        authRef.current.status !== 'idle' ||
        authRef.current.transitionId !== scheduledTransitionId ||
        (typeof document !== 'undefined' && document.visibilityState === 'hidden')
      ) {
        return;
      }
      next();
    }, autoAdvanceMs);

    return () => {
      if (autoAdvanceTimerRef.current !== null) {
        window.clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
    };
  }, [autoAdvanceMs, paused, isHovered, slideCount, sliderState, activeIndex, next]);

  // Unconditional cleanup on unmount -> enter 'disposed' state
  useEffect(() => {
    return () => {
      authRef.current.status = 'disposed';
      authRef.current.transitionId += 1;
      gestureRef.current = null;

      if (windowMouseCleanupRef.current) {
        windowMouseCleanupRef.current();
        windowMouseCleanupRef.current = null;
      }
      if (didDragTimerRef.current !== null) {
        window.clearTimeout(didDragTimerRef.current);
        didDragTimerRef.current = null;
      }
      if (autoAdvanceTimerRef.current !== null) {
        window.clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      cancelActiveAnimation();
    };
  }, [cancelActiveAnimation]);

  const applyDragTransform = useCallback(
    (baseIndex: number, offsetPx: number) => {
      const track = trackRef.current;
      if (!track || authRef.current.status === 'disposed') return;
      const slot = slotForIndex(baseIndex);
      activeVisualSlotRef.current = slot;
      track.style.transition = 'none';
      track.style.opacity = '1';
      track.style.transform = `translate3d(calc(-${slot * 100}% + ${offsetPx}px), 0, 0)`;
    },
    [slotForIndex]
  );

  const updateHorizontalOffset = useCallback(
    (st: GestureState, dx: number) => {
      const width = getTrackWidth();
      const rawOffset = st.baseOffsetPx + dx;
      const maxPull = Math.min(width * 0.85, 620);
      const softLimit = width * 0.65;
      let offset = rawOffset;
      if (Math.abs(rawOffset) > softLimit) {
        const extra = Math.abs(rawOffset) - softLimit;
        offset = Math.sign(rawOffset) * Math.min(maxPull, softLimit + extra * 0.45);
      }
      applyDragTransform(authRef.current.activeIndex, offset);
    },
    [applyDragTransform, getTrackWidth]
  );

  const enterDraggingFromCurrentPosition = useCallback(
    (st: GestureState) => {
      if (authRef.current.status === 'disposed') return;
      const trackWidth = getTrackWidth();
      const count = slideCountRef.current;
      const currentIdx = authRef.current.activeIndex;
      const rawCapturedPx = cancelActiveAnimation();
      const canonicalSlot = slotForIndex(currentIdx);

      let normalizedPx = rawCapturedPx;
      if (rawCapturedPx !== null && hasClonesRef.current && count > 1) {
        if (activeVisualSlotRef.current === 0) {
          normalizedPx = rawCapturedPx - count * trackWidth;
        } else if (activeVisualSlotRef.current === count + 1) {
          normalizedPx = rawCapturedPx + count * trackWidth;
        }
      }

      activeVisualSlotRef.current = canonicalSlot;
      const baseIndexPx = -canonicalSlot * trackWidth;
      const liveDeltaPx = normalizedPx !== null ? normalizedPx - baseIndexPx : 0;

      // Clamp inherited offset if interrupted mid-flight so drag continues naturally
      st.baseOffsetPx = Math.max(-trackWidth * 0.65, Math.min(trackWidth * 0.65, liveDeltaPx));
      authRef.current.transitionId += 1;
      authRef.current.targetIndex = null;
      // Avoid unnecessary React re-renders on touch drags (cursor styling isn't needed on touch)
      if (st.kind === 'mouse') {
        setStatus('dragging');
      } else {
        authRef.current.status = 'dragging';
      }
      didDragRef.current = true;
    },
    [cancelActiveAnimation, getTrackWidth, setStatus, slotForIndex]
  );

  const commitGesture = useCallback(
    (st: GestureState) => {
      if (authRef.current.status === 'disposed') return;

      const dx = st.lastX - st.startX;
      const elapsed = Math.max(1, Date.now() - st.startTime);
      const velocity = Math.abs(dx) / elapsed;
      const width = getTrackWidth();
      const threshold = Math.min(64, Math.max(30, width * 0.08));

      const shouldCommitSlide =
        st.lockedAxis === 'horizontal' &&
        (Math.abs(dx) > threshold || (Math.abs(dx) > 18 && velocity > 0.25));

      if (shouldCommitSlide) {
        if (dx < 0) {
          next();
        } else {
          prev();
        }
      } else if (st.lockedAxis === 'horizontal' || authRef.current.status === 'dragging') {
        const currentIdx = authRef.current.activeIndex;
        const track = trackRef.current;
        const capturedPx = track ? getComputedTranslateXPx(track) : null;
        const fromPx = capturedPx !== null ? capturedPx : -slotForIndex(currentIdx) * width;
        runSlideAnimation(currentIdx, authRef.current.slideDirection, fromPx, {
          isSnapBack: true,
          animSlot: slotForIndex(currentIdx)
        });
      }

      if (didDragRef.current) {
        if (didDragTimerRef.current !== null) {
          window.clearTimeout(didDragTimerRef.current);
        }
        didDragTimerRef.current = window.setTimeout(() => {
          didDragTimerRef.current = null;
          didDragRef.current = false;
        }, 90);
      }
    },
    [getTrackWidth, next, prev, runSlideAnimation, slotForIndex]
  );

  // Native touch listeners (non-passive touchmove locks horizontal swipe without fighting vertical scroll)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onTouchStart = (e: TouchEvent) => {
      if (authRef.current.status === 'disposed') return;
      if (slideCountRef.current <= 1 || e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, a, input, select, textarea, [data-no-hero-drag="true"]')) {
        return;
      }

      const touch = e.touches[0];
      didDragRef.current = false;
      gestureRef.current = {
        id: touch.identifier,
        kind: 'touch',
        startX: touch.clientX,
        startY: touch.clientY,
        lastX: touch.clientX,
        lastY: touch.clientY,
        startTime: Date.now(),
        baseOffsetPx: 0,
        lockedAxis: null
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const st = gestureRef.current;
      if (!st || st.kind !== 'touch' || authRef.current.status === 'disposed') return;

      let touch: Touch | null = null;
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === st.id) {
          touch = e.touches[i];
          break;
        }
      }
      if (!touch) return;

      st.lastX = touch.clientX;
      st.lastY = touch.clientY;
      const dx = touch.clientX - st.startX;
      const dy = touch.clientY - st.startY;

      if (!st.lockedAxis) {
        if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
        if (Math.abs(dy) >= 10 && Math.abs(dy) > Math.abs(dx) * 1.15) {
          st.lockedAxis = 'vertical';
          gestureRef.current = null;
          if (authRef.current.status === 'dragging') {
            const currentIdx = authRef.current.activeIndex;
            const track = trackRef.current;
            const fromPx = track ? getComputedTranslateXPx(track) : null;
            runSlideAnimation(currentIdx, authRef.current.slideDirection, fromPx, {
              isSnapBack: true,
              animSlot: slotForIndex(currentIdx)
            });
          }
          return;
        }
        if (Math.abs(dx) >= 7 && Math.abs(dx) >= Math.abs(dy) * 0.9) {
          st.lockedAxis = 'horizontal';
          enterDraggingFromCurrentPosition(st);
        } else {
          return;
        }
      }

      if (st.lockedAxis === 'horizontal') {
        if (e.cancelable) e.preventDefault();
        updateHorizontalOffset(st, dx);
      }
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      const st = gestureRef.current;
      if (!st || st.kind !== 'touch') return;

      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === st.id) return;
      }

      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === st.id && e.type === 'touchend') {
          st.lastX = e.changedTouches[i].clientX;
          st.lastY = e.changedTouches[i].clientY;
          break;
        }
      }

      gestureRef.current = null;
      commitGesture(st);
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEndOrCancel, { passive: true });
    el.addEventListener('touchcancel', onTouchEndOrCancel, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEndOrCancel);
      el.removeEventListener('touchcancel', onTouchEndOrCancel);
    };
  }, [commitGesture, enterDraggingFromCurrentPosition, runSlideAnimation, slotForIndex, updateHorizontalOffset]);

  // Desktop mouse drag via window listeners
  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (authRef.current.status === 'disposed') return;
      if (slideCountRef.current <= 1) return;
      if (e.pointerType !== 'mouse' || e.button !== 0) return;

      const target = e.target as HTMLElement | null;
      if (target?.closest('button, a, input, select, textarea, [data-no-hero-drag="true"]')) {
        return;
      }

      if (windowMouseCleanupRef.current) {
        windowMouseCleanupRef.current();
        windowMouseCleanupRef.current = null;
      }

      didDragRef.current = false;
      const pointerId = e.pointerId;
      gestureRef.current = {
        id: pointerId,
        kind: 'mouse',
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        startTime: Date.now(),
        baseOffsetPx: 0,
        lockedAxis: null
      };

      const onWindowMove = (ev: PointerEvent) => {
        const st = gestureRef.current;
        if (!st || st.kind !== 'mouse' || st.id !== ev.pointerId) return;

        st.lastX = ev.clientX;
        st.lastY = ev.clientY;
        const dx = ev.clientX - st.startX;
        const dy = ev.clientY - st.startY;

        if (!st.lockedAxis) {
          if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
          if (Math.abs(dy) >= 10 && Math.abs(dy) > Math.abs(dx) * 1.15) {
            cleanup();
            gestureRef.current = null;
            return;
          }
          st.lockedAxis = 'horizontal';
          enterDraggingFromCurrentPosition(st);
        }

        if (st.lockedAxis === 'horizontal') {
          updateHorizontalOffset(st, dx);
        }
      };

      const onWindowEnd = (ev: PointerEvent) => {
        const st = gestureRef.current;
        if (!st || st.kind !== 'mouse' || st.id !== ev.pointerId) return;
        if (ev.type === 'pointerup') {
          st.lastX = ev.clientX;
          st.lastY = ev.clientY;
        }
        cleanup();
        gestureRef.current = null;
        commitGesture(st);
      };

      const onWindowBlur = () => {
        const st = gestureRef.current;
        if (!st || st.kind !== 'mouse') return;
        cleanup();
        gestureRef.current = null;
        commitGesture(st);
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', onWindowMove);
        window.removeEventListener('pointerup', onWindowEnd);
        window.removeEventListener('pointercancel', onWindowEnd);
        window.removeEventListener('blur', onWindowBlur);
        if (windowMouseCleanupRef.current === cleanup) {
          windowMouseCleanupRef.current = null;
        }
      };

      windowMouseCleanupRef.current = cleanup;
      window.addEventListener('pointermove', onWindowMove);
      window.addEventListener('pointerup', onWindowEnd);
      window.addEventListener('pointercancel', onWindowEnd);
      window.addEventListener('blur', onWindowBlur);
    },
    [commitGesture, enterDraggingFromCurrentPosition, updateHorizontalOffset]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      if (slideCountRef.current <= 1) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        next();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        prev();
      }
    },
    [next, prev]
  );

  const consumeDidDrag = useCallback(() => {
    if (!didDragRef.current) return false;
    didDragRef.current = false;
    return true;
  }, []);

  const trackStyle = useMemo<React.CSSProperties>(
    () => ({
      backfaceVisibility: 'hidden',
      WebkitBackfaceVisibility: 'hidden',
      willChange: 'transform'
    }),
    []
  );

  const contentAnimClass = slideDirection >= 0 ? 'animate-hero-slide-next' : 'animate-hero-slide-prev';

  return {
    containerRef,
    trackRef,
    activeIndex: safeIndex,
    slideDirection,
    sliderState,
    transitionId,
    contentAnimClass,
    isHovered,
    isDragging: sliderState === 'dragging',
    isTransitioning: sliderState === 'transitioning',
    trackStyle,
    goTo,
    next,
    prev,
    consumeDidDrag,
    sectionProps: {
      onMouseEnter: () => setIsHovered(true),
      onMouseLeave: () => setIsHovered(false),
      onPointerDown: handlePointerDown,
      onKeyDown: handleKeyDown
    }
  };
}
