import { describe, expect, it } from 'vitest';
import {
  cycleMusicEqPreset,
  getMusicEqGains,
  isMusicEqPreset,
  MUSIC_EQ_ORDER,
} from './musicEq';

describe('musicEq', () => {
  it('validates and cycles through all EQ presets in order', () => {
    expect(MUSIC_EQ_ORDER).toEqual(['flat', 'bass', 'vocal', 'theater']);
    expect(isMusicEqPreset('bass')).toBe(true);
    expect(isMusicEqPreset('unknown')).toBe(false);

    expect(cycleMusicEqPreset('flat')).toBe('bass');
    expect(cycleMusicEqPreset('bass')).toBe('vocal');
    expect(cycleMusicEqPreset('vocal')).toBe('theater');
    expect(cycleMusicEqPreset('theater')).toBe('flat');
  });

  it('returns calibrated 3-band dB gains for each preset', () => {
    expect(getMusicEqGains('flat')).toEqual({ lowDb: 0, midDb: 0, highDb: 0 });
    expect(getMusicEqGains('bass').lowDb).toBeGreaterThan(0);
    expect(getMusicEqGains('vocal').midDb).toBeGreaterThan(0);
    expect(getMusicEqGains('theater').highDb).toBeGreaterThan(0);
  });
});
