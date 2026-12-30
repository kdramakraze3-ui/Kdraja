import { TrendingPalette } from '../types/index.js';
import { getPictoriumFallbackPosterUrl } from '../services/api.js';
import { isMobileNodeServerReady, resolveApiUrl } from '../services/embeddedLocalServer.js';

export interface PosterProminentPalette extends TrendingPalette {
  /** Mid-tone atmospheric gradient wash leaning toward the poster's prominent color */
  gradientMid: string;
  /** Soft translucent wash for hero ambient blend */
  gradientWash: string;
  /** Subtle prominent-hue border tint */
  borderTint: string;
}

const POSTER_PALETTE_CACHE_PREFIX = 'pineapple_prominent_poster_palette_v3:';
const memoryCache = new Map<string, PosterProminentPalette>();

if (typeof window !== 'undefined') {
  window.addEventListener('poster-palette-cache-clear', () => {
    memoryCache.clear();
  });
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
  const sat = Math.min(1, Math.max(0, s));
  const lum = Math.min(1, Math.max(0, l));
  const c = (1 - Math.abs(2 * lum - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lum - c / 2;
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
  const [r, g, b] = hslToRgb(h, s, l);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function buildProminentPalette(
  hue: number,
  chromaStrength: number,
  baseFallback: TrendingPalette
): PosterProminentPalette {
  // Keep accents crisp & readable while honoring the true prominent poster hue
  const accentSat = Math.min(0.84, Math.max(0.48, 0.46 + chromaStrength * 0.95));
  const surfaceSat = Math.min(0.58, Math.max(0.32, 0.30 + chromaStrength * 0.72));
  const gradientSat = Math.min(0.68, Math.max(0.42, 0.38 + chromaStrength * 0.85));

  const [gr, gg, gb] = hslToRgb(hue, accentSat, 0.52);
  const secondaryHue = (hue >= 180 && hue <= 260) ? (hue + 28) % 360 : (hue + 18) % 360;
  const [r2, g2, b2] = hslToRgb(secondaryHue, Math.max(0.42, accentSat - 0.08), 0.45);
  const [wr, wg, wb] = hslToRgb(hue, gradientSat, 0.22);
  const [br, bg, bb] = hslToRgb(hue, accentSat, 0.62);

  return {
    id: `${baseFallback.id}-prominent-${Math.round(hue)}`,
    name: baseFallback.name,
    moodLabel: baseFallback.moodLabel,
    accent200: hslToHex(hue, Math.min(0.92, accentSat + 0.04), 0.84),
    accent300: hslToHex(hue, accentSat, 0.71),
    accent400: hslToHex(hue, accentSat, 0.56),
    accent500: hslToHex(hue, accentSat, 0.44),
    accent600: hslToHex(hue, accentSat, 0.34),
    canvas: hslToHex(hue, surfaceSat, 0.07),
    surface: hslToHex(hue, Math.max(0.28, surfaceSat - 0.04), 0.11),
    card: hslToHex(hue, Math.max(0.25, surfaceSat - 0.06), 0.15),
    gradientMid: hslToHex(hue, gradientSat, 0.15),
    gradientWash: `rgba(${wr}, ${wg}, ${wb}, 0.78)`,
    borderTint: `rgba(${br}, ${bg}, ${bb}, 0.28)`,
    glow: `rgba(${gr}, ${gg}, ${gb}, 0.52)`,
    secondaryGlow: `rgba(${r2}, ${g2}, ${b2}, 0.36)`
  };
}

export function extendFallbackPalette(base: TrendingPalette): PosterProminentPalette {
  return {
    ...base,
    gradientMid: base.surface || '#0e0e13',
    gradientWash: 'rgba(14, 14, 19, 0.58)',
    borderTint: 'rgba(255, 255, 255, 0.14)'
  };
}

function loadImageCors(src: string): Promise<HTMLImageElement> {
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

function toCorsSafeProxyUrl(rawUrl: string): string {
  if (!rawUrl) return rawUrl;
  if (rawUrl.startsWith('/api/')) return resolveApiUrl(rawUrl);
  if (rawUrl.startsWith('/') || rawUrl.startsWith('data:')) return rawUrl;
  if (rawUrl.includes('pictorium.elfhosted.com') || !isMobileNodeServerReady()) return rawUrl;
  return resolveApiUrl(`/api/trending-spotlight/image-proxy?url=${encodeURIComponent(rawUrl)}`);
}

/**
 * Extracts the visually prominent color from real poster pixels.
 * Uses perceptual RGB chroma + desaturated cool-slate background dampening + subject-area
 * center weighting + circular hue smoothing so dark prominent subjects (e.g. Hulk green)
 * never lose to overcast slate-gray skies or RPDB badge overlays, while vivid blue/red/gold
 * posters retain their true vibrant hue.
 */
export async function extractProminentPosterPalette(
  posterUrl: string | undefined,
  fallbackPalette: TrendingPalette,
  secondaryUrl?: string
): Promise<PosterProminentPalette> {
  const safeFallback = extendFallbackPalette(fallbackPalette);
  if (typeof document === 'undefined' || !posterUrl) {
    return safeFallback;
  }

  const cacheKey = `${posterUrl}|${fallbackPalette.id}`;
  const memHit = memoryCache.get(cacheKey);
  if (memHit) return memHit;

  try {
    const stored = localStorage.getItem(`${POSTER_PALETTE_CACHE_PREFIX}${posterUrl}`);
    if (stored) {
      const parsed = JSON.parse(stored) as PosterProminentPalette;
      if (parsed?.accent400 && parsed?.canvas && parsed?.gradientMid && parsed?.gradientWash) {
        memoryCache.set(cacheKey, parsed);
        return parsed;
      }
    }
  } catch {}

  const candidates = [toCorsSafeProxyUrl(posterUrl)];
  const picFallback = getPictoriumFallbackPosterUrl(posterUrl);
  if (picFallback && picFallback !== posterUrl) {
    candidates.push(toCorsSafeProxyUrl(picFallback));
  }
  if (secondaryUrl && secondaryUrl !== posterUrl) {
    candidates.push(toCorsSafeProxyUrl(secondaryUrl));
  }

  for (const candidateSrc of candidates) {
    try {
      const img = await loadImageCors(candidateSrc);
      const natW = img.naturalWidth || img.width || 60;
      const natH = img.naturalHeight || img.height || 90;

      // Crop outer margins slightly to skip RPDB top/bottom banners & corner rating badges
      const sx = Math.round(natW * 0.08);
      const sy = Math.round(natH * 0.12);
      const sw = Math.max(1, Math.round(natW * 0.84));
      const sh = Math.max(1, Math.round(natH * 0.74));

      const w = 56;
      const h = 76;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) continue;

      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
      const { data } = ctx.getImageData(0, 0, w, h);

      const NUM_BUCKETS = 36; // 10 deg per bucket
      const bucketWeights = new Float64Array(NUM_BUCKETS);
      const bucketSinSum = new Float64Array(NUM_BUCKETS);
      const bucketCosSum = new Float64Array(NUM_BUCKETS);
      const bucketChromaSum = new Float64Array(NUM_BUCKETS);

      for (let y = 0; y < h; y++) {
        const ny = (y / (h - 1)) * 2 - 1; // -1..1
        for (let x = 0; x < w; x++) {
          const nx = (x / (w - 1)) * 2 - 1;
          const idx = (y * w + x) * 4;
          const alpha = data[idx + 3];
          if (alpha < 180) continue;

          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];

          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const chroma = (maxC - minC) / 255;

          // Keep moody dark-subject tones while filtering true near-neutral grays/blacks/whites
          if (chroma < 0.025) continue;

          const [hue, sat, lum] = rgbToHsl(r, g, b);
          if (lum < 0.05 || lum > 0.89 || sat < 0.08) continue;

          // Center-subject prominence (main poster subject weighs more than outer vignette)
          const distSq = nx * nx + ny * ny;
          const centerWeight = 1.25 - Math.min(1, distSq * 0.45) * 0.45;

          // Attenuate desaturated cool slate-gray / night-sky fog (hue 190..248, sat < 0.38)
          // while leaving genuine vivid blue posters (sat >= 0.38) completely untouched
          let hueBias = 1.0;
          if (hue >= 190 && hue <= 248 && sat < 0.38) {
            const t = Math.max(0, (sat - 0.08) / 0.3);
            hueBias *= 0.08 + 0.92 * (t * t * t);
          }

          const lumWeight =
            lum < 0.14
              ? 0.45 + ((lum - 0.05) / 0.09) * 0.55
              : lum > 0.72
              ? 0.35 + ((0.89 - lum) / 0.17) * 0.65
              : 1.0;

          // Area-respecting perceptual chroma weighting prevents tiny specular glints from hijacking
          const weight = Math.pow(chroma, 0.65) * lumWeight * centerWeight * hueBias;
          const bucket = Math.min(NUM_BUCKETS - 1, Math.floor(hue / (360 / NUM_BUCKETS)));
          const rad = (hue * Math.PI) / 180;

          bucketWeights[bucket] += weight;
          bucketSinSum[bucket] += Math.sin(rad) * weight;
          bucketCosSum[bucket] += Math.cos(rad) * weight;
          bucketChromaSum[bucket] += chroma * weight;
        }
      }

      // Circular 5-bucket neighborhood smoothing so organic color fields (e.g. olive+emerald greens) win cohesively
      let bestBucket = -1;
      let bestSmoothedScore = 0;
      for (let i = 0; i < NUM_BUCKETS; i++) {
        const prev = (i - 1 + NUM_BUCKETS) % NUM_BUCKETS;
        const next = (i + 1) % NUM_BUCKETS;
        const prev2 = (i - 2 + NUM_BUCKETS) % NUM_BUCKETS;
        const next2 = (i + 2) % NUM_BUCKETS;
        const score =
          bucketWeights[i] +
          0.65 * (bucketWeights[prev] + bucketWeights[next]) +
          0.25 * (bucketWeights[prev2] + bucketWeights[next2]);
        if (score > bestSmoothedScore) {
          bestSmoothedScore = score;
          bestBucket = i;
        }
      }

      if (bestBucket === -1 || bestSmoothedScore <= 0.65) {
        continue;
      }

      // Compute circular weighted mean hue & chroma across the winning neighborhood
      let sinSum = 0;
      let cosSum = 0;
      let totalWeight = 0;
      let chromaSum = 0;
      for (const offset of [-1, 0, 1]) {
        const bi = (bestBucket + offset + NUM_BUCKETS) % NUM_BUCKETS;
        const factor = offset === 0 ? 1 : 0.65;
        sinSum += bucketSinSum[bi] * factor;
        cosSum += bucketCosSum[bi] * factor;
        chromaSum += bucketChromaSum[bi] * factor;
        totalWeight += bucketWeights[bi] * factor;
      }

      if (totalWeight <= 0) continue;

      const dominantHue = ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360;
      const avgChroma = chromaSum / totalWeight;
      const extracted = buildProminentPalette(dominantHue, avgChroma, fallbackPalette);

      memoryCache.set(cacheKey, extracted);
      try {
        localStorage.setItem(`${POSTER_PALETTE_CACHE_PREFIX}${posterUrl}`, JSON.stringify(extracted));
      } catch {}

      return extracted;
    } catch {
      // Try next candidate artwork URL
    }
  }

  return safeFallback;
}
