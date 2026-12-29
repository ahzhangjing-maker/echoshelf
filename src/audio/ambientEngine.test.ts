// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AMBIENT_PREFS_KEY,
  ambientEngine,
  clampAmbientVolume,
  DEFAULT_AMBIENT_PREFS,
  isAmbientPreset,
  loadAmbientPrefs,
  saveAmbientPrefs,
} from './ambientEngine';

describe('ambientEngine & preferences', () => {
  beforeEach(() => {
    localStorage.clear();
    ambientEngine.stop();
  });

  it('validates supported presets and clamps volume safely', () => {
    expect(isAmbientPreset('rain')).toBe(true);
    expect(isAmbientPreset('fireplace')).toBe(true);
    expect(isAmbientPreset('cafe')).toBe(true);
    expect(isAmbientPreset('whitenoise')).toBe(true);
    expect(isAmbientPreset('off')).toBe(true);
    expect(isAmbientPreset('ocean')).toBe(false);
    expect(isAmbientPreset(null)).toBe(false);

    expect(clampAmbientVolume(0)).toBe(0.02);
    expect(clampAmbientVolume(1.5)).toBe(0.8);
    expect(clampAmbientVolume(Number.NaN)).toBe(DEFAULT_AMBIENT_PREFS.volume);
    expect(clampAmbientVolume(0.356)).toBe(0.36);
  });

  it('persists and restores ambient preferences via localStorage', () => {
    expect(loadAmbientPrefs()).toEqual(DEFAULT_AMBIENT_PREFS);
    saveAmbientPrefs({ preset: 'fireplace', volume: 0.45 });
    expect(loadAmbientPrefs()).toEqual({ preset: 'fireplace', volume: 0.45 });

    localStorage.setItem(AMBIENT_PREFS_KEY, '{broken-json');
    expect(loadAmbientPrefs()).toEqual(DEFAULT_AMBIENT_PREFS);
  });

  it('tracks engine state transitions cleanly even when AudioContext is absent', () => {
    ambientEngine.start('rain', 0.4);
    expect(ambientEngine.getState()).toEqual({ preset: 'rain', volume: 0.4 });

    ambientEngine.setVolume(0.6);
    expect(ambientEngine.getState()).toEqual({ preset: 'rain', volume: 0.6 });

    ambientEngine.stop();
    expect(ambientEngine.getState().preset).toBe('off');
  });
});
