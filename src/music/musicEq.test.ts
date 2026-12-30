import { describe, expect, it } from 'vitest';
import {
  clampEqGainDb,
  cycleMusicEqPreset,
  EQ_BAND_FREQUENCIES,
  getMusicEqBandGains,
  getMusicEqGains,
  isMusicEqPreset,
  normalizeEqBands,
} from './musicEq';

describe('musicEq', () => {
  it('validates and cycles presets cleanly', () => {
    expect(isMusicEqPreset('flat')).toBe(true);
    expect(isMusicEqPreset('bass')).toBe(true);
    expect(isMusicEqPreset('night')).toBe(true);
    expect(isMusicEqPreset('pop')).toBe(true);
    expect(isMusicEqPreset('classical')).toBe(true);
    expect(isMusicEqPreset('custom')).toBe(true);
    expect(isMusicEqPreset('unknown')).toBe(false);

    expect(cycleMusicEqPreset('flat')).toBe('bass');
    expect(cycleMusicEqPreset('bass')).toBe('vocal');
    expect(cycleMusicEqPreset('vocal')).toBe('theater');
    expect(cycleMusicEqPreset('theater')).toBe('flat');
    expect(cycleMusicEqPreset('custom')).toBe('flat');
  });

  it('returns distinct EQ gain curves for presets', () => {
    expect(getMusicEqGains('flat')).toEqual({ lowDb: 0, midDb: 0, highDb: 0 });
    expect(getMusicEqGains('bass').lowDb).toBeGreaterThan(0);
    expect(getMusicEqGains('vocal').midDb).toBeGreaterThan(0);
    expect(getMusicEqGains('theater').highDb).toBeGreaterThan(0);
  });

  it('returns 10-band curves and clamps custom band values', () => {
    expect(EQ_BAND_FREQUENCIES).toHaveLength(10);
    expect(getMusicEqBandGains('flat')).toEqual(Array(10).fill(0));
    expect(getMusicEqBandGains('bass')[0]).toBeGreaterThan(3);
    expect(getMusicEqBandGains('night')[9]).toBeLessThan(0);
    expect(getMusicEqBandGains('custom', [20, -18, 3.24, Number.NaN])).toEqual([
      12, -12, 3, 0, 0, 0, 0, 0, 0, 0,
    ]);
    expect(clampEqGainDb(15)).toBe(12);
    expect(normalizeEqBands([1, 2])).toHaveLength(10);
  });
});
