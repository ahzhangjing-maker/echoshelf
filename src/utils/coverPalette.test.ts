import { describe, expect, it } from 'vitest';
import {
  buildAmbientMeshBackground,
  extractPaletteFromRgba,
  hashPaletteFromSeed,
} from './coverPalette';

describe('coverPalette', () => {
  it('produces deterministic fallback palettes from title seed', () => {
    const a = hashPaletteFromSeed('晴天 - 周杰伦');
    const b = hashPaletteFromSeed('晴天 - 周杰伦');
    expect(a).toEqual(b);
    expect(a).toHaveLength(3);
  });

  it('extracts distinct dominant colors from RGBA pixels and ignores pure black/white', () => {
    const pixels = new Uint8ClampedArray([
      // Near black (ignored)
      5, 5, 5, 255,
      // Warm coral cluster
      220, 90, 60, 255,
      218, 92, 62, 255,
      222, 88, 58, 255,
      // Deep teal cluster
      40, 145, 130, 255,
      42, 148, 128, 255,
      // Near white (ignored)
      252, 252, 252, 255,
    ]);
    const fallback: [string, string, string] = ['#111111', '#222222', '#333333'];
    const result = extractPaletteFromRgba(pixels, fallback);
    expect(result[0]).toMatch(/^#[0-9a-f]{6}$/);
    expect(result[1]).toMatch(/^#[0-9a-f]{6}$/);
    expect(result[0]).not.toBe(fallback[0]);
    expect(result[1]).not.toBe(fallback[1]);
    expect(buildAmbientMeshBackground(result)).toContain('radial-gradient');
  });
});
