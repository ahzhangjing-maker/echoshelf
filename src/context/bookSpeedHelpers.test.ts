import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyAutoRampBonus,
  AUTO_RAMP_MAX_RATE,
  clampAudioPlaybackRate,
  clampTtsRate,
  clearBookSavedSpeed,
  computeNextAutoRampStep,
  getBookSavedSpeed,
  resolveEffectiveBookRates,
  saveBookSpeed,
} from './bookSpeedHelpers';

describe('bookSpeedHelpers', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
        clear: () => store.clear(),
      },
    });
  });

  it('clamps audio and TTS playback rates to safe bounds', () => {
    expect(clampAudioPlaybackRate(1.25)).toBe(1.25);
    expect(clampAudioPlaybackRate(5)).toBe(3);
    expect(clampAudioPlaybackRate(0.1)).toBe(0.5);
    expect(clampAudioPlaybackRate(Number.NaN)).toBe(1);

    expect(clampTtsRate(1.15)).toBe(1.15);
    expect(clampTtsRate(4)).toBe(2.5);
    expect(clampTtsRate(0.2)).toBe(0.5);
  });

  it('persists and restores independent speeds per book', () => {
    saveBookSpeed('book-en', { playbackRate: 0.9, ttsRate: 0.85 });
    saveBookSpeed('book-zh', { playbackRate: 1.5 });

    expect(getBookSavedSpeed('book-en')).toEqual({ playbackRate: 0.9, ttsRate: 0.85 });
    expect(getBookSavedSpeed('book-zh')).toEqual({ playbackRate: 1.5 });
    expect(getBookSavedSpeed('book-unknown')).toBeNull();

    // Updating only ttsRate preserves existing playbackRate
    saveBookSpeed('book-zh', { ttsRate: 1.35 });
    expect(getBookSavedSpeed('book-zh')).toEqual({ playbackRate: 1.5, ttsRate: 1.35 });

    // Clearing audio rate only leaves ttsRate intact
    clearBookSavedSpeed('book-zh', 'audio');
    expect(getBookSavedSpeed('book-zh')).toEqual({ ttsRate: 1.35 });
    clearBookSavedSpeed('book-zh', 'both');
    expect(getBookSavedSpeed('book-zh')).toBeNull();
  });

  it('resolves per-book speeds prioritizing Book fields, then saved map, then global settings fallback', () => {
    const globalSettings = { playbackRate: 1.0, ttsRate: 1.1 };

    // Book with explicit Book.playbackRate & Book.ttsRate overrides sidecar map & global settings
    saveBookSpeed('book-a', { playbackRate: 1.25, ttsRate: 1.2 });
    expect(
      resolveEffectiveBookRates(
        { id: 'book-a', playbackRate: 1.75, ttsRate: 1.4 },
        globalSettings
      )
    ).toEqual({
      playbackRate: 1.75,
      ttsRate: 1.4,
      hasCustomAudioRate: true,
      hasCustomTtsRate: true,
    });

    // Book with only Book.playbackRate falls back to global ttsRate when sidecar has none
    expect(
      resolveEffectiveBookRates({ id: 'book-b', playbackRate: 1.5 }, globalSettings)
    ).toEqual({
      playbackRate: 1.5,
      ttsRate: 1.1,
      hasCustomAudioRate: true,
      hasCustomTtsRate: false,
    });

    // Book with no custom rate falls back cleanly to global settings
    expect(resolveEffectiveBookRates({ id: 'book-c' }, globalSettings)).toEqual({
      playbackRate: 1.0,
      ttsRate: 1.1,
      hasCustomAudioRate: false,
      hasCustomTtsRate: false,
    });

    // Null book falls back to global settings
    expect(resolveEffectiveBookRates(null, globalSettings)).toEqual({
      playbackRate: 1.0,
      ttsRate: 1.1,
      hasCustomAudioRate: false,
      hasCustomTtsRate: false,
    });
  });

  it('computes progressive auto-ramp steps (+0.1x up to 2.5x) without overriding higher manual speeds', () => {
    expect(computeNextAutoRampStep(1.0)).toEqual({ stepped: true, nextRate: 1.1, delta: 0.1 });
    expect(computeNextAutoRampStep(2.45)).toEqual({
      stepped: true,
      nextRate: AUTO_RAMP_MAX_RATE,
      delta: 0.05,
    });
    expect(computeNextAutoRampStep(2.5)).toEqual({ stepped: false, nextRate: 2.5, delta: 0 });
    expect(computeNextAutoRampStep(2.75)).toEqual({ stepped: false, nextRate: 2.75, delta: 0 });

    expect(applyAutoRampBonus(1.25, 0.2, 'audio')).toBe(1.45);
    expect(applyAutoRampBonus(2.4, 0.3, 'audio')).toBe(2.5);
    // Manual speed already above 2.5x is preserved untouched
    expect(applyAutoRampBonus(3.0, 0.2, 'audio')).toBe(3.0);
    expect(applyAutoRampBonus(1.2, 0, 'tts')).toBe(1.2);
  });
});
