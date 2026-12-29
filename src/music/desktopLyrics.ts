import { findActiveLrcIndex, parseLrc } from './musicSources';
import type { LrcLine } from '../types/music';

export type DesktopLyricsFontSize = 'sm' | 'md' | 'lg';

export interface DesktopLyricsPrefs {
  fontSize: DesktopLyricsFontSize;
  locked: boolean;
  showNextLine: boolean;
}

export interface ResolvedLyricsDisplay {
  currentLine: string;
  nextLine: string;
  activeIndex: number;
  hasLyrics: boolean;
  totalLines: number;
}

const PREFS_KEY = 'echoshelf_desktop_lyrics_prefs_v1';
export const DESKTOP_LYRICS_PREFS_EVENT = 'echoshelf:desktop-lyrics-prefs';

const DEFAULT_PREFS: DesktopLyricsPrefs = {
  fontSize: 'md',
  locked: false,
  showNextLine: true,
};

export function loadDesktopLyricsPrefs(): DesktopLyricsPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<DesktopLyricsPrefs>;
    const fontSize: DesktopLyricsFontSize =
      parsed.fontSize === 'sm' || parsed.fontSize === 'lg' ? parsed.fontSize : 'md';
    return {
      fontSize,
      locked: Boolean(parsed.locked),
      showNextLine: parsed.showNextLine !== false,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveDesktopLyricsPrefs(prefs: DesktopLyricsPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(
      new CustomEvent<DesktopLyricsPrefs>(DESKTOP_LYRICS_PREFS_EVENT, { detail: prefs })
    );
  }
}

export function subscribeDesktopLyricsPrefs(
  onChange: (prefs: DesktopLyricsPrefs) => void
): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return () => {};
  }
  const handleCustom = (event: Event) => {
    const detail = (event as CustomEvent<DesktopLyricsPrefs>).detail;
    onChange(detail ? { ...detail } : loadDesktopLyricsPrefs());
  };
  const handleStorage = (event: StorageEvent) => {
    if (event.key === PREFS_KEY) {
      onChange(loadDesktopLyricsPrefs());
    }
  };
  window.addEventListener(DESKTOP_LYRICS_PREFS_EVENT, handleCustom);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(DESKTOP_LYRICS_PREFS_EVENT, handleCustom);
    window.removeEventListener('storage', handleStorage);
  };
}

export function cycleDesktopLyricsFontSize(
  current: DesktopLyricsFontSize
): DesktopLyricsFontSize {
  if (current === 'sm') return 'md';
  if (current === 'md') return 'lg';
  return 'sm';
}

/**
 * Resolve the current active lyric line and upcoming preview line from parsed LRC lines.
 */
export function resolveLyricsDisplayFromLines(
  lines: LrcLine[],
  currentTimeSec: number,
  offsetSec = 0,
  fallbackTitle = ''
): ResolvedLyricsDisplay {
  if (!lines || lines.length === 0) {
    return {
      currentLine: fallbackTitle,
      nextLine: '',
      activeIndex: -1,
      hasLyrics: false,
      totalLines: 0,
    };
  }

  const adjustedTime = Math.max(0, currentTimeSec + offsetSec);
  const idx = findActiveLrcIndex(lines, adjustedTime);

  if (idx < 0) {
    return {
      currentLine: lines[0]?.text ?? fallbackTitle,
      nextLine: lines[1]?.text ?? '',
      activeIndex: -1,
      hasLyrics: true,
      totalLines: lines.length,
    };
  }

  return {
    currentLine: lines[idx]?.text ?? fallbackTitle,
    nextLine: lines[idx + 1]?.text ?? '',
    activeIndex: idx,
    hasLyrics: true,
    totalLines: lines.length,
  };
}

export function resolveLyricsDisplay(
  lrcContent: string | undefined,
  currentTimeSec: number,
  offsetSec = 0,
  fallbackTitle = ''
): ResolvedLyricsDisplay {
  const lines = lrcContent ? parseLrc(lrcContent) : [];
  return resolveLyricsDisplayFromLines(lines, currentTimeSec, offsetSec, fallbackTitle);
}
