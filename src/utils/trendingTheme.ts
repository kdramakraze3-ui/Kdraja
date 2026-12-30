import { TrendingPalette } from '../types/index.js';
import { getPictoriumFallbackPosterUrl } from '../services/api.js';
import { isMobileNodeServerReady, resolveApiUrl } from '../services/embeddedLocalServer.js';

const PALETTE_CACHE_PREFIX = 'pineapple_poster_palette_v3:';
const memoryPaletteCache = new Map<string, TrendingPalette>();

if (typeof window !== 'undefined') {
  window.addEventListener('poster-palette-cache-clear', () => {
    memoryPaletteCache.clear();
  });
}

export const STANDARD_NORMAL_PALETTE: TrendingPalette = {
  id: 'standard-normal',
  name: 'Pineapple Cinema',
  moodLabel: 'Obsidian Glass',
  accent200: '#f4f4f5',
  accent300: '#ffffff',
  accent400: '#e4e4e7',
  accent500: '#d4d4d8',
  accent600: '#a1a1aa',
  canvas: '#050507',
  surface: '#0e0e13',
  card: 'rgba(255, 255, 255, 0.045)',
  glow: 'rgba(255, 255, 255, 0.08)',
  secondaryGlow: 'rgba(160, 185, 240, 0.12)'
};

export interface PosterGlowColors {
  primaryGlow: string;
  secondaryGlow: string;
  accentHex: string;
}

/**
 * Updates only the ambient poster-glow channels so the Home UI chrome stays
 * transparent neutral glass over pure obsidian black — never tinting the page
 * background or controls.
 */
export function applyPosterGlow(glow: PosterGlowColors | null | undefined) {
  if (typeof document === 'undefined' || !glow) return;
  const style = document.documentElement.style;
  style.setProperty('--poster-glow-primary', glow.primaryGlow);
  style.setProperty('--poster-glow-secondary', glow.secondaryGlow);
  style.setProperty('--poster-glow-accent', '#ffffff');
  style.setProperty('--accent-glow', glow.primaryGlow);
  style.setProperty('--accent-secondary-glow', glow.secondaryGlow);
}

export function applyTrendingTheme(palette: TrendingPalette | null | undefined) {
  if (typeof document === 'undefined' || !palette) return;
  const root = document.documentElement;
  const style = root.style;

  // Preserve neutral monochrome chrome tokens and avoid overriding Tailwind's native amber-* palette
  style.setProperty('--accent-pineapple', '#ffffff');
  style.setProperty('--accent-pineapple-bright', '#ffffff');
  style.setProperty('--accent-pineapple-deep', '#d4d4d8');
  style.setProperty('--accent-gold', '#ffffff');

  style.setProperty('--bg-canvas', STANDARD_NORMAL_PALETTE.canvas);
  style.setProperty('--bg-surface', STANDARD_NORMAL_PALETTE.surface);
  style.setProperty('--bg-card', STANDARD_NORMAL_PALETTE.card);

  // Drive only the dynamic poster-glow aura channels from the active palette
  style.setProperty('--accent-glow', palette.glow || STANDARD_NORMAL_PALETTE.glow);
  style.setProperty('--accent-secondary-glow', palette.secondaryGlow || STANDARD_NORMAL_PALETTE.secondaryGlow);
  style.setProperty('--poster-glow-primary', palette.glow || STANDARD_NORMAL_PALETTE.glow);
  style.setProperty('--poster-glow-secondary', palette.secondaryGlow || STANDARD_NORMAL_PALETTE.secondaryGlow);
  style.setProperty('--poster-glow-accent', '#ffffff');

  root.dataset.trendingTheme = palette.id;
}

export function applyNormalTheme() {
  applyTrendingTheme(STANDARD_NORMAL_PALETTE);
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.trendingTheme = 'normal';
  }
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let rn = 0;
  let gn = 0;
  let bn = 0;

  if (hue < 60) [rn, gn, bn] = [c, x, 0];
  else if (hue < 120) [rn, gn, bn] = [x, c, 0];
  else if (hue < 180) [rn, gn, bn] = [0, c, x];
  else if (hue < 240) [rn, gn, bn] = [0, x, c];
  else if (hue < 300) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];

  return [
    Math.round((rn + m) * 255),
    Math.round((gn + m) * 255),
    Math.round((bn + m) * 255)
  ];
}

function hslToHex(h: number, s: number, l: number): string {
  const [r, g, b] = hslToRgb(((h % 360) + 360) % 360, Math.min(1, Math.max(0, s)), Math.min(1, Math.max(0, l)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function describeHueMood(h: number): string {
  if (h < 20 || h >= 340) return 'Crimson Glow';
  if (h < 48) return 'Solar Amber';
  if (h < 75) return 'Sovereign Gold';
  if (h < 160) return 'Aurora Aura';
  if (h < 210) return 'Orbital Cyan';
  if (h < 260) return 'Cobalt Pulse';
  if (h < 310) return 'Astral Violet';
  return 'Magenta Flare';
}

function buildPaletteFromHue(
  hue: number,
  saturation: number,
  baseFallback: TrendingPalette,
  secondaryHue?: number,
  secondarySat?: number
): TrendingPalette {
  const sat = Math.min(0.9, Math.max(0.56, saturation));
  const [r, g, b] = hslToRgb(hue, sat, 0.56);
  const hue2 = secondaryHue !== undefined ? secondaryHue : (hue + 26) % 360;
  const sat2 = secondarySat !== undefined ? Math.min(0.86, Math.max(0.45, secondarySat)) : Math.max(0.46, sat - 0.08);
  const [r2, g2, b2] = hslToRgb(hue2, sat2, 0.50);
  const moodName = describeHueMood(hue);

  return {
    id: `${baseFallback.id}-extracted-${Math.round(hue)}`,
    name: moodName,
    moodLabel: baseFallback.moodLabel,
    accent200: hslToHex(hue, Math.min(0.92, sat + 0.05), 0.84),
    accent300: hslToHex(hue, sat, 0.72),
    accent400: hslToHex(hue, sat, 0.58),
    accent500: hslToHex(hue, Math.min(0.9, sat), 0.46),
    accent600: hslToHex(hue, Math.min(0.92, sat), 0.36),
    canvas: '#050507',
    surface: '#0e0e13',
    card: 'rgba(255, 255, 255, 0.045)',
    glow: `rgba(${r}, ${g}, ${b}, 0.44)`,
    secondaryGlow: `rgba(${r2}, ${g2}, ${b2}, 0.30)`
  };
}

function loadImageWithCors(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => reject(new Error('Image load timeout')), 6500);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      reject(new Error('Image load error'));
    };
    img.src = src;
  });
}

function getCorsSafeUrl(rawUrl: string): string {
  if (!rawUrl) return rawUrl;
  if (rawUrl.startsWith('/api/')) return resolveApiUrl(rawUrl);
  if (rawUrl.startsWith('/') || rawUrl.startsWith('data:')) return rawUrl;
  if (rawUrl.includes('pictorium.elfhosted.com') || !isMobileNodeServerReady()) return rawUrl;
  return resolveApiUrl(`/api/trending-spotlight/image-proxy?url=${encodeURIComponent(rawUrl)}`);
}

export async function extractPaletteFromPosterUrl(
  posterUrl: string | undefined,
  fallbackPalette: TrendingPalette,
  officialFallbackUrl?: string
): Promise<TrendingPalette> {
  if (typeof document === 'undefined' || !posterUrl) {
    return fallbackPalette;
  }

  const cacheKey = `${posterUrl}|${fallbackPalette.id}`;
  const memHit = memoryPaletteCache.get(cacheKey);
  if (memHit) return memHit;

  try {
    const stored = localStorage.getItem(`${PALETTE_CACHE_PREFIX}${posterUrl}`);
    if (stored) {
      const parsed = JSON.parse(stored) as TrendingPalette;
      if (parsed?.accent400 && parsed?.canvas) {
        memoryPaletteCache.set(cacheKey, parsed);
        return parsed;
      }
    }
  } catch {
    // ignore storage read error
  }

  const candidates = [getCorsSafeUrl(posterUrl)];
  const picFallback = getPictoriumFallbackPosterUrl(posterUrl);
  if (picFallback && picFallback !== posterUrl) {
    candidates.push(getCorsSafeUrl(picFallback));
  }
  if (officialFallbackUrl && officialFallbackUrl !== posterUrl) {
    candidates.push(getCorsSafeUrl(officialFallbackUrl));
  }

  for (const candidateSrc of candidates) {
    try {
      const img = await loadImageWithCors(candidateSrc);
      const w = 48;
      const h = 72;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) continue;

      ctx.drawImage(img, 0, 0, w, h);
      const { data } = ctx.getImageData(0, 0, w, h);

      // 24 hue buckets (15 deg each) weighted by saturation & mid-luminance vibrancy
      const bucketWeights = new Float64Array(24);
      const bucketHueSum = new Float64Array(24);
      const bucketSatSum = new Float64Array(24);

      for (let i = 0; i < data.length; i += 4) {
        const alpha = data[i + 3];
        if (alpha < 180) continue;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const [hue, sat, lum] = rgbToHsl(r, g, b);

        // Exclude near-black, near-white, and desaturated grays
        if (lum < 0.13 || lum > 0.86 || sat < 0.22) continue;

        const lumWeight = 1 - Math.abs(lum - 0.5) * 1.4;
        const weight = sat * sat * Math.max(0.25, lumWeight);
        const bucket = Math.min(23, Math.floor(hue / 15));

        bucketWeights[bucket] += weight;
        bucketHueSum[bucket] += hue * weight;
        bucketSatSum[bucket] += sat * weight;
      }

      let bestBucket = -1;
      let maxWeight = 0;
      for (let bIdx = 0; bIdx < 24; bIdx++) {
        if (bucketWeights[bIdx] > maxWeight) {
          maxWeight = bucketWeights[bIdx];
          bestBucket = bIdx;
        }
      }

      if (bestBucket === -1 || maxWeight <= 1.5) {
        continue;
      }

      // Find a distinct secondary vibrant poster hue (>= 45 deg away) for rich 2-tone poster glow
      let secondBucket = -1;
      let secondWeight = 0;
      for (let bIdx = 0; bIdx < 24; bIdx++) {
        const dist = Math.min(Math.abs(bIdx - bestBucket), 24 - Math.abs(bIdx - bestBucket));
        if (dist >= 3 && bucketWeights[bIdx] > secondWeight) {
          secondWeight = bucketWeights[bIdx];
          secondBucket = bIdx;
        }
      }

      const dominantHue = bucketHueSum[bestBucket] / maxWeight;
      const dominantSat = bucketSatSum[bestBucket] / maxWeight;
      const secondaryHue =
        secondBucket !== -1 && secondWeight >= maxWeight * 0.22
          ? bucketHueSum[secondBucket] / secondWeight
          : undefined;
      const secondarySat =
        secondBucket !== -1 && secondWeight >= maxWeight * 0.22
          ? bucketSatSum[secondBucket] / secondWeight
          : undefined;

      const extracted = buildPaletteFromHue(
        dominantHue,
        dominantSat,
        fallbackPalette,
        secondaryHue,
        secondarySat
      );

      memoryPaletteCache.set(cacheKey, extracted);
      try {
        localStorage.setItem(`${PALETTE_CACHE_PREFIX}${posterUrl}`, JSON.stringify(extracted));
      } catch {
        // ignore quota errors
      }
      return extracted;
    } catch {
      // try next candidate
    }
  }

  return fallbackPalette;
}
