import { beforeEach, describe, expect, it } from 'vitest';
import {
  clampAudioPlaybackRate,
  clampTtsRate,
  getBookSavedSpeed,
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
  });
});
