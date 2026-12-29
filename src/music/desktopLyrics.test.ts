// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  cycleDesktopLyricsFontSize,
  loadDesktopLyricsPrefs,
  resolveLyricsDisplay,
  saveDesktopLyricsPrefs,
} from './desktopLyrics';

const SAMPLE_LRC = [
  '[00:05.00]First line of song',
  '[00:12.50]Second line of song',
  '[00:20.00]Final chorus line',
].join('\n');

describe('desktopLyrics helpers', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('resolves current and next lyric lines accurately with offset', () => {
    const beforeStart = resolveLyricsDisplay(SAMPLE_LRC, 1, 0, 'Fallback');
    expect(beforeStart.hasLyrics).toBe(true);
    expect(beforeStart.currentLine).toBe('First line of song');
    expect(beforeStart.nextLine).toBe('Second line of song');

    const atSecond = resolveLyricsDisplay(SAMPLE_LRC, 13, 0, 'Fallback');
    expect(atSecond.activeIndex).toBe(1);
    expect(atSecond.currentLine).toBe('Second line of song');
    expect(atSecond.nextLine).toBe('Final chorus line');

    // Positive offset advances lyrics earlier
    const withOffset = resolveLyricsDisplay(SAMPLE_LRC, 19.2, 1.0, 'Fallback');
    expect(withOffset.activeIndex).toBe(2);
    expect(withOffset.currentLine).toBe('Final chorus line');
    expect(withOffset.nextLine).toBe('');
  });

  it('falls back gracefully when no LRC content exists', () => {
    const empty = resolveLyricsDisplay(undefined, 10, 0, 'Midnight Rain');
    expect(empty.hasLyrics).toBe(false);
    expect(empty.currentLine).toBe('Midnight Rain');
    expect(empty.nextLine).toBe('');
  });

  it('persists and cycles desktop lyrics preferences', () => {
    expect(cycleDesktopLyricsFontSize('sm')).toBe('md');
    expect(cycleDesktopLyricsFontSize('md')).toBe('lg');
    expect(cycleDesktopLyricsFontSize('lg')).toBe('sm');

    saveDesktopLyricsPrefs({ fontSize: 'lg', locked: true, showNextLine: false });
    expect(loadDesktopLyricsPrefs()).toEqual({
      fontSize: 'lg',
      locked: true,
      showNextLine: false,
    });
  });
});
