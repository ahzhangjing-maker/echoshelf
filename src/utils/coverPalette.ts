import { useEffect, useMemo, useState } from 'react';

export type AmbientPalette = [string, string, string];

const FALLBACK_PALETTES: readonly AmbientPalette[] = [
  ['#c96a42', '#7c3f58', '#2b4c5e'],
  ['#3b7a6c', '#2e4e6e', '#7e5a3c'],
  ['#6e56a8', '#3c6b8c', '#b55d6e'],
  ['#b86f2c', '#6e4c36', '#2c5c63'],
  ['#3b6998', '#5c4b8a', '#2e6f5e'],
  ['#a84b5c', '#4a5580', '#96683a'],
];

const paletteCache = new Map<string, AmbientPalette>();
const MAX_CACHE_ENTRIES = 80;

function rememberPalette(key: string, palette: AmbientPalette): AmbientPalette {
  if (paletteCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = paletteCache.keys().next().value;
    if (oldest) paletteCache.delete(oldest);
  }
  paletteCache.set(key, palette);
  return palette;
}

export function hashPaletteFromSeed(seed: string): AmbientPalette {
  const text = (seed || 'echoshelf').trim();
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const idx = Math.abs(h) % FALLBACK_PALETTES.length;
  return FALLBACK_PALETTES[idx] ?? FALLBACK_PALETTES[0];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${clamp(r).toString(16).padStart(2, '0')}${clamp(g).toString(16).padStart(2, '0')}${clamp(b).toString(16).padStart(2, '0')}`;
}

/**
 * Extract 3 balanced ambient colors from raw RGBA pixel data (e.g. from a 24x24 downsampled canvas).
 * Filters out near-black and near-white pixels so the resulting mesh stays rich and readable.
 */
export function extractPaletteFromRgba(
  rgba: Uint8ClampedArray,
  fallback: AmbientPalette
): AmbientPalette {
  const buckets = new Map<number, { r: number; g: number; b: number; weight: number }>();

  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3] ?? 255;
    if (a < 120) continue;
    const r = rgba[i] ?? 0;
    const g = rgba[i + 1] ?? 0;
    const b = rgba[i + 2] ?? 0;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    if (luma < 26 || luma > 235) continue;

    const sat = max === 0 ? 0 : (max - min) / max;
    const weight = 1 + sat * 2.4;
    // Quantize into 4-bit per channel buckets (4096 possible bins)
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const entry = buckets.get(key);
    if (entry) {
      entry.r += r * weight;
      entry.g += g * weight;
      entry.b += b * weight;
      entry.weight += weight;
    } else {
      buckets.set(key, { r: r * weight, g: g * weight, b: b * weight, weight });
    }
  }

  if (buckets.size === 0) return fallback;

  const ranked = Array.from(buckets.values())
    .map((b) => ({
      r: b.r / b.weight,
      g: b.g / b.weight,
      b: b.b / b.weight,
      weight: b.weight,
    }))
    .sort((a, b) => b.weight - a.weight);

  const picked: Array<{ r: number; g: number; b: number }> = [];
  for (const cand of ranked) {
    if (picked.length === 0) {
      picked.push(cand);
      continue;
    }
    const distinct = picked.every((p) => {
      const dr = p.r - cand.r;
      const dg = p.g - cand.g;
      const db = p.b - cand.b;
      return Math.sqrt(dr * dr + dg * dg + db * db) >= 48;
    });
    if (distinct) {
      picked.push(cand);
      if (picked.length >= 3) break;
    }
  }

  const c0 = picked[0] ? rgbToHex(picked[0].r, picked[0].g, picked[0].b) : fallback[0];
  const c1 = picked[1] ? rgbToHex(picked[1].r, picked[1].g, picked[1].b) : fallback[1];
  const c2 = picked[2] ? rgbToHex(picked[2].r, picked[2].g, picked[2].b) : fallback[2];
  return [c0, c1, c2];
}

/**
 * Downsample a cover image on a tiny 24x24 canvas to extract 3 ambient colors.
 * Gracefully falls back when the image is cross-origin tainted or fails to load.
 */
export async function extractCoverAmbientPalette(
  coverUrl: string | undefined,
  seed: string,
  explicitFallback?: AmbientPalette
): Promise<AmbientPalette> {
  const fallback = explicitFallback ?? hashPaletteFromSeed(seed);
  if (!coverUrl || typeof document === 'undefined' || typeof Image === 'undefined') {
    return fallback;
  }

  const cached = paletteCache.get(coverUrl);
  if (cached) return cached;

  return new Promise<AmbientPalette>((resolve) => {
    const img = new Image();
    if (!coverUrl.startsWith('data:') && !coverUrl.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    let settled = false;
    const done = (result: AmbientPalette) => {
      if (settled) return;
      settled = true;
      resolve(rememberPalette(coverUrl, result));
    };

    const timer = window.setTimeout(() => done(fallback), 2500);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          done(fallback);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        done(extractPaletteFromRgba(data, fallback));
      } catch {
        // Cross-origin tainted canvas: fall back cleanly
        done(fallback);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      done(fallback);
    };
    img.src = coverUrl;
  });
}

export function buildAmbientMeshBackground(palette: AmbientPalette): string {
  const [c1, c2, c3] = palette;
  return [
    `radial-gradient(ellipse 80% 65% at 16% 18%, color-mix(in srgb, ${c1} 17%, transparent), transparent 76%)`,
    `radial-gradient(ellipse 75% 62% at 84% 74%, color-mix(in srgb, ${c2} 14%, transparent), transparent 78%)`,
    `radial-gradient(ellipse 68% 55% at 50% 98%, color-mix(in srgb, ${c3} 11%, transparent), transparent 75%)`,
  ].join(', ');
}

export function useCoverAmbientPalette(
  coverUrl: string | undefined,
  seed: string,
  explicitFallback?: AmbientPalette
): AmbientPalette {
  const fallback = useMemo(
    () => explicitFallback ?? hashPaletteFromSeed(seed),
    [explicitFallback, seed]
  );
  const [palette, setPalette] = useState<AmbientPalette>(() => {
    if (coverUrl && paletteCache.has(coverUrl)) {
      return paletteCache.get(coverUrl) ?? fallback;
    }
    return fallback;
  });

  useEffect(() => {
    let cancelled = false;
    setPalette(coverUrl && paletteCache.has(coverUrl) ? (paletteCache.get(coverUrl) ?? fallback) : fallback);
    if (!coverUrl) return;
    void extractCoverAmbientPalette(coverUrl, seed, fallback).then((next) => {
      if (!cancelled) setPalette(next);
    });
    return () => {
      cancelled = true;
    };
  }, [coverUrl, fallback, seed]);

  return palette;
}
