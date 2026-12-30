import React, { useEffect, useRef, useState, useMemo } from 'react';
import { TrendingPalette } from '../types/index.js';
import { extractPaletteFromPosterUrl, STANDARD_NORMAL_PALETTE } from '../utils/trendingTheme.js';

const MAX_CONCURRENT_EXTRACTIONS = 4;
let activeCount = 0;
const pendingQueue: Array<() => void> = [];

function runQueued<T>(task: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const start = () => {
      activeCount += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeCount = Math.max(0, activeCount - 1);
          const next = pendingQueue.shift();
          if (next) next();
        });
    };

    if (activeCount < MAX_CONCURRENT_EXTRACTIONS) {
      start();
    } else {
      pendingQueue.push(start);
    }
  });
}

export function hexToRgba(hex: string, alpha: number): string {
  const cleaned = (hex || '').replace('#', '').trim();
  if (cleaned.length !== 6) {
    return `rgba(255, 255, 255, ${Math.min(alpha, 0.22)})`;
  }
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(255, 255, 255, ${Math.min(alpha, 0.22)})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function buildHeroBoundaryVars(palette: TrendingPalette | null | undefined): React.CSSProperties | undefined {
  if (!palette) return undefined;
  if (palette.id === 'standard-normal') {
    return {
      '--hero-boundary-border': 'rgba(255, 255, 255, 0.16)',
      '--hero-boundary-glow': 'rgba(255, 255, 255, 0.08)',
      '--hero-boundary-secondary': 'rgba(180, 195, 235, 0.10)',
      '--accent-glow': 'rgba(255, 255, 255, 0.08)',
      '--accent-secondary-glow': 'rgba(180, 195, 235, 0.10)'
    } as React.CSSProperties;
  }
  const primaryHex = palette.accent300 || palette.accent400;
  const secondaryHex = palette.accent500 || palette.accent400;
  return {
    '--hero-boundary-border': hexToRgba(primaryHex, 0.62),
    '--hero-boundary-glow': hexToRgba(primaryHex, 0.45),
    '--hero-boundary-secondary': hexToRgba(secondaryHex, 0.30),
    '--accent-glow': palette.glow || hexToRgba(primaryHex, 0.42),
    '--accent-secondary-glow': palette.secondaryGlow || hexToRgba(secondaryHex, 0.28)
  } as React.CSSProperties;
}

export function buildPosterBoundaryVars(palette: TrendingPalette | null | undefined): React.CSSProperties | undefined {
  if (!palette) return undefined;
  if (palette.id === 'standard-normal') {
    return {
      '--poster-boundary-border': 'rgba(255, 255, 255, 0.16)',
      '--poster-boundary-border-hover': 'rgba(255, 255, 255, 0.45)',
      '--poster-boundary-glow': 'rgba(255, 255, 255, 0.08)',
      '--poster-boundary-glow-hover': 'rgba(255, 255, 255, 0.18)',
      '--poster-boundary-glow-secondary': 'rgba(180, 195, 235, 0.10)'
    } as React.CSSProperties;
  }
  const primaryHex = palette.accent300 || palette.accent400;
  const secondaryHex = palette.accent500 || palette.accent400;
  return {
    '--poster-boundary-border': hexToRgba(primaryHex, 0.64),
    '--poster-boundary-border-hover': hexToRgba(primaryHex, 0.92),
    '--poster-boundary-glow': hexToRgba(primaryHex, 0.42),
    '--poster-boundary-glow-hover': hexToRgba(primaryHex, 0.72),
    '--poster-boundary-glow-secondary': hexToRgba(secondaryHex, 0.32)
  } as React.CSSProperties;
}

interface UsePosterColorGlowOptions {
  src?: string;
  fallbackSrc?: string;
  existingPalette?: TrendingPalette | null;
}

export function usePosterColorGlow<T extends HTMLElement = HTMLDivElement>({
  src,
  fallbackSrc,
  existingPalette
}: UsePosterColorGlowOptions) {
  const ref = useRef<T | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [palette, setPalette] = useState<TrendingPalette | null>(existingPalette || null);

  useEffect(() => {
    if (existingPalette) {
      setPalette(existingPalette);
    }
  }, [existingPalette]);

  useEffect(() => {
    const el = ref.current;
    if (!el || isVisible || existingPalette) return;

    if (typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      entries => {
        if (entries[0]?.isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '320px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [isVisible, existingPalette]);

  useEffect(() => {
    if (existingPalette || !isVisible || !src) return;
    let active = true;

    runQueued(() => extractPaletteFromPosterUrl(src, STANDARD_NORMAL_PALETTE, fallbackSrc))
      .then(extracted => {
        if (active) {
          setPalette(extracted);
        }
      })
      .catch(() => {
        // leave default fallback glow silently
      });

    return () => {
      active = false;
    };
  }, [src, fallbackSrc, isVisible, existingPalette]);

  const glowStyle = useMemo(() => buildPosterBoundaryVars(palette), [palette]);

  return {
    glowRef: ref,
    palette,
    glowStyle
  };
}
