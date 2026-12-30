import { useState, useEffect, useCallback, useRef } from 'react';

export const SEE_ALL_SANE_CAP = 200;
export const INSANE_WAIT_SECONDS = 20;

interface UseSeeAllCapOptions {
  totalLoadedCount: number;
  hasMorePages: boolean;
  onUnlockAndLoadMore: () => void;
  resetKey: string;
}

export function useSeeAllCap({
  totalLoadedCount,
  hasMorePages,
  onUnlockAndLoadMore,
  resetKey
}: UseSeeAllCapOptions) {
  const [unlockedRemaining, setUnlockedRemaining] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState<number | null>(null);

  const onUnlockRef = useRef(onUnlockAndLoadMore);
  onUnlockRef.current = onUnlockAndLoadMore;

  useEffect(() => {
    setUnlockedRemaining(false);
    setCooldownSeconds(null);
  }, [resetKey]);

  const isAtCap = !unlockedRemaining && totalLoadedCount >= SEE_ALL_SANE_CAP;
  const hasRemainingBeyondCap =
    isAtCap && (hasMorePages || totalLoadedCount > SEE_ALL_SANE_CAP);

  const startInsaneWait = useCallback(() => {
    if (unlockedRemaining) return;
    setCooldownSeconds(prev => (prev !== null ? prev : INSANE_WAIT_SECONDS));
  }, [unlockedRemaining]);

  const cancelInsaneWait = useCallback(() => {
    setCooldownSeconds(null);
  }, []);

  useEffect(() => {
    if (cooldownSeconds === null || unlockedRemaining) return;

    if (cooldownSeconds <= 0) {
      setCooldownSeconds(null);
      setUnlockedRemaining(true);
      onUnlockRef.current();
      return;
    }

    const timer = window.setTimeout(() => {
      setCooldownSeconds(prev => (prev !== null ? prev - 1 : null));
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [cooldownSeconds, unlockedRemaining]);

  return {
    cap: SEE_ALL_SANE_CAP,
    waitDuration: INSANE_WAIT_SECONDS,
    unlockedRemaining,
    isAtCap,
    hasRemainingBeyondCap,
    isWaitingCooldown: cooldownSeconds !== null,
    cooldownSeconds,
    startInsaneWait,
    cancelInsaneWait
  };
}
