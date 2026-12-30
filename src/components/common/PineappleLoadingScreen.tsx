import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Volume2, VolumeX, ArrowRight, Music2 } from 'lucide-react';
import realPineappleImg from '../../assets/images/real_pineapple_hero_1796901276735.jpg';

const CUSTOM_INTRO_AUDIO_SRC = '/assets/aistudio/jeff_beal_monk_theme_14d4fdba.mp3';

type AudioPlaybackState = 'loading' | 'playing' | 'blocked' | 'muted' | 'stopped';

interface PineappleLoadingScreenProps {
  durationMs?: number;
  onOpeningStart?: () => void;
  onComplete: () => void;
}

export const PineappleLoadingScreen: React.FC<PineappleLoadingScreenProps> = ({
  durationMs = 20000,
  onOpeningStart,
  onComplete
}) => {
  const [progress, setProgress] = useState(0);
  const [isOpening, setIsOpening] = useState(false);
  const [audioState, setAudioState] = useState<AudioPlaybackState>('loading');
  const [imageError, setImageError] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fadeIntervalRef = useRef<number | null>(null);
  const completedRef = useRef(false);
  const isMutedRef = useRef(false);
  const onOpeningStartRef = useRef(onOpeningStart);
  const onCompleteRef = useRef(onComplete);
  onOpeningStartRef.current = onOpeningStart;
  onCompleteRef.current = onComplete;

  const stopAudioSmoothly = useCallback((fadeMs: number = 780) => {
    const audio = audioRef.current;
    if (!audio) return;

    if (fadeIntervalRef.current !== null) {
      window.clearInterval(fadeIntervalRef.current);
      fadeIntervalRef.current = null;
    }

    const startVol = audio.volume;
    if (audio.paused || startVol <= 0.01) {
      audio.pause();
      audio.currentTime = 0;
      setAudioState('stopped');
      return;
    }

    const steps = Math.max(4, Math.floor(fadeMs / 40));
    let currentStep = 0;
    fadeIntervalRef.current = window.setInterval(() => {
      currentStep += 1;
      const ratio = Math.max(0, 1 - currentStep / steps);
      audio.volume = Math.max(0, Math.min(1, startVol * ratio));
      if (currentStep >= steps) {
        if (fadeIntervalRef.current !== null) {
          window.clearInterval(fadeIntervalRef.current);
          fadeIntervalRef.current = null;
        }
        audio.pause();
        audio.currentTime = 0;
        setAudioState('stopped');
      }
    }, 40);
  }, []);

  const finishSplash = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    try {
      sessionStorage.setItem('pineapple_splash_dismissed', '1');
    } catch {}
    setIsOpening(true);
    onOpeningStartRef.current?.();
    stopAudioSmoothly(220);
    window.setTimeout(() => {
      onCompleteRef.current();
    }, 180);
  }, [stopAudioSmoothly]);

  // Mount and play intro audio cleanly with autoplay fallback
  useEffect(() => {
    const audio = new Audio(CUSTOM_INTRO_AUDIO_SRC);
    audio.preload = 'auto';
    audio.volume = 0.85;
    audioRef.current = audio;

    let unmounted = false;

    const tryPlay = async () => {
      if (unmounted || completedRef.current) return;
      try {
        await audio.play();
        if (!unmounted && !completedRef.current) {
          setAudioState(isMutedRef.current ? 'muted' : 'playing');
        }
      } catch {
        if (!unmounted && !completedRef.current) {
          setAudioState('blocked');
        }
      }
    };

    void tryPlay();

    const handleUnlockGesture = () => {
      if (unmounted || completedRef.current) return;
      if (audio.paused && !isMutedRef.current) {
        void tryPlay();
      }
    };

    window.addEventListener('pointerdown', handleUnlockGesture, { passive: true });
    window.addEventListener('keydown', handleUnlockGesture);

    return () => {
      unmounted = true;
      window.removeEventListener('pointerdown', handleUnlockGesture);
      window.removeEventListener('keydown', handleUnlockGesture);
      if (fadeIntervalRef.current !== null) {
        window.clearInterval(fadeIntervalRef.current);
        fadeIntervalRef.current = null;
      }
      audio.pause();
      audio.src = '';
      audioRef.current = null;
    };
  }, []);

  // Throttled progress timer while app preloads in the background (avoids 60Hz DOM churn)
  useEffect(() => {
    const start = performance.now();
    const intervalId = window.setInterval(() => {
      const elapsed = performance.now() - start;
      const ratio = Math.min(1, elapsed / durationMs);
      setProgress(ratio);

      if (ratio >= 1) {
        window.clearInterval(intervalId);
        finishSplash();
      }
    }, 200);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [durationMs, finishSplash]);

  const handleToggleSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio) return;

    if (audio.paused) {
      isMutedRef.current = false;
      audio.muted = false;
      audio
        .play()
        .then(() => {
          setAudioState('playing');
        })
        .catch(() => {
          setAudioState('blocked');
        });
      return;
    }

    const nextMuted = !isMutedRef.current;
    isMutedRef.current = nextMuted;
    audio.muted = nextMuted;
    setAudioState(nextMuted ? 'muted' : 'playing');
  };

  const remainingSeconds = Math.max(0, Math.ceil(((1 - progress) * durationMs) / 1000));
  const isAudioBlocked = audioState === 'blocked';
  const isMuted = audioState === 'muted';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to Pineapple loading screen"
      onClick={() => {
        const audio = audioRef.current;
        if (audio && audio.paused && !isMutedRef.current) {
          audio
            .play()
            .then(() => setAudioState('playing'))
            .catch(() => setAudioState('blocked'));
        }
      }}
      className={`fixed inset-0 z-[200] flex flex-col justify-between bg-[#050507] text-[#fafaf5] overflow-hidden pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] sm:pt-[max(1.75rem,env(safe-area-inset-top))] sm:pb-[max(1.75rem,env(safe-area-inset-bottom))] sm:pl-[max(2.5rem,env(safe-area-inset-left))] sm:pr-[max(2.5rem,env(safe-area-inset-right))] transition-opacity duration-200 ${
        isOpening ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Subtle Neutral Obsidian Ambient Glow */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute left-1/2 top-[28%] -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] rounded-full blur-[120px] opacity-25"
          style={{
            background:
              'radial-gradient(circle, rgba(255,255,255,0.20) 0%, rgba(160,185,240,0.12) 48%, transparent 74%)'
          }}
        />
      </div>

      {/* Top Bar: Brand + Audio Control */}
      <header className="relative z-10 flex-none max-w-4xl w-full mx-auto flex items-center justify-between gap-4 animate-smooth-in">
        <div className="flex items-baseline gap-2.5 font-display min-w-0">
          <span className="text-lg sm:text-xl font-extrabold tracking-tight text-white whitespace-nowrap">
            Pineapple
          </span>
          <span className="hidden xs:inline sm:inline text-xs font-mono uppercase tracking-[0.14em] text-zinc-400 whitespace-nowrap">
            Cinema &amp; Series Hub
          </span>
        </div>

        <button
          type="button"
          onClick={handleToggleSound}
          aria-label={
            isAudioBlocked
              ? 'Play intro theme'
              : isMuted
              ? 'Unmute intro theme'
              : 'Mute intro theme'
          }
          className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {isMuted || isAudioBlocked ? (
            <VolumeX className="w-4 h-4 text-zinc-200 shrink-0" />
          ) : (
            <Volume2 className="w-4 h-4 text-white shrink-0" />
          )}
          <span>{isAudioBlocked ? 'Tap for Sound' : isMuted ? 'Sound Off' : 'Sound On'}</span>
        </button>
      </header>

      {/* Main Hero Centerpiece */}
      <main className="relative z-10 flex-1 min-h-0 overflow-y-auto no-scrollbar max-w-3xl w-full mx-auto py-3 flex flex-col items-center justify-center text-center">
        {/* Real Photographed Pineapple with smooth radial vignette blend */}
        <div className="relative w-36 h-36 sm:w-48 sm:h-48 shrink-0 flex items-center justify-center animate-pineapple-float select-none">
          {!imageError ? (
            <img
              src={realPineappleImg}
              alt="A fresh golden pineapple with lush green crown leaves"
              referrerPolicy="no-referrer"
              onError={() => setImageError(true)}
              style={{
                WebkitMaskImage:
                  'radial-gradient(circle at 50% 47%, black 44%, rgba(0,0,0,0.82) 58%, transparent 80%)',
                maskImage:
                  'radial-gradient(circle at 50% 47%, black 44%, rgba(0,0,0,0.82) 58%, transparent 80%)'
              }}
              className="w-full h-full object-contain drop-shadow-[0_24px_48px_rgba(255,255,255,0.14)]"
            />
          ) : (
            <div className="w-36 h-36 rounded-full bg-white/[0.08] border border-white/20 flex items-center justify-center text-sm font-display font-bold text-white">
              Pineapple
            </div>
          )}
        </div>

        <h1
          style={{ animationDelay: '90ms' }}
          className="mt-1 text-3xl sm:text-5xl lg:text-6xl font-extrabold font-display tracking-tight text-[#fafaf5] leading-[1.06] [text-wrap:balance] animate-smooth-in"
        >
          Welcome to <span className="text-white">Pineapple</span>
        </h1>

        <p
          style={{ animationDelay: '160ms' }}
          className="mt-3 text-lg sm:text-2xl font-black font-display uppercase tracking-wider text-zinc-200 animate-smooth-in"
        >
          Why the name? Because it&apos;s tacky.
        </p>

        {/* About Pineapple */}
        <div
          style={{ animationDelay: '240ms' }}
          className="mt-5 w-full max-w-xl border-y border-white/[0.09] py-4 px-3 sm:px-4 text-left animate-smooth-in"
        >
          <div className="space-y-1.5">
            <h2 className="text-xs font-mono uppercase tracking-[0.14em] text-zinc-300 font-semibold">
              About Pineapple
            </h2>
            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
              <strong className="text-white font-semibold">Pineapple</strong> brings films, series, anime, and streaming hubs together into one fast discovery and personal watch-tracking workspace.
            </p>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Explore live Top 10 rankings, track watchlists and episode progress, and browse streaming collections tailored to your taste.
            </p>
          </div>
        </div>
      </main>

      {/* Bottom Background Preload Progress + Enter App Control */}
      <footer className="relative z-10 flex-none max-w-2xl w-full mx-auto flex flex-col gap-2.5 pt-2 animate-smooth-in">
        <div className="flex items-center justify-between gap-4 text-xs text-zinc-400">
          <span>Loading app catalog &amp; artwork in the background…</span>
          <span className="font-mono tabular-nums text-zinc-200 font-semibold shrink-0">
            {remainingSeconds}s
          </span>
        </div>

        <div aria-hidden="true" className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
          <div
            className="h-full w-full origin-left bg-gradient-to-r from-zinc-400 via-white to-zinc-200 transition-transform duration-200 ease-linear will-change-transform"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>

        <div className="flex items-center justify-between gap-4 pt-1">
          <span className="text-[11px] font-mono text-zinc-500">
            Pineapple · Personal Discovery Companion
          </span>
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              finishSplash();
            }}
            className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs sm:text-sm font-extrabold tracking-tight transition-colors cursor-pointer whitespace-nowrap shadow-lg shadow-black/40"
          >
            <span>Enter App</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </footer>
    </div>
  );
};
