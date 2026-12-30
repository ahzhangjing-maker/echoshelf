import { findActiveLrcIndex, parseLrc } from './musicSources';
import type { LrcLine } from '../types/music';

export type DesktopLyricsFontSize = 'sm' | 'md' | 'lg';
export type DesktopLyricsColorTheme = 'accent' | 'coral' | 'gold' | 'mint' | 'snow';

export const DESKTOP_LYRICS_COLOR_THEMES: readonly DesktopLyricsColorTheme[] = [
  'accent',
  'coral',
  'gold',
  'mint',
  'snow',
] as const;

export const DESKTOP_LYRICS_COLOR_VALUES: Record<DesktopLyricsColorTheme, string> = {
  accent: 'var(--accent-text)',
  coral: '#F07152',
  gold: '#E6A832',
  mint: '#2FB380',
  snow: '#F8FAFC',
};

export interface DesktopLyricsPrefs {
  fontSize: DesktopLyricsFontSize;
  locked: boolean;
  showNextLine: boolean;
  /** Optional fine-grained font size in px (14..32). */
  fontSizePx?: number;
  /** Optional color theme preset for main lyric text. */
  colorTheme?: DesktopLyricsColorTheme;
  /** Whether to show bilingual translation lines sharing the same timestamp (default: true). */
  showTranslation?: boolean;
}

export interface ResolvedLyricsDisplay {
  currentLine: string;
  translationLine?: string;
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

export const FONT_SIZE_PRESET_PX: Record<DesktopLyricsFontSize, number> = {
  sm: 15,
  md: 18,
  lg: 23,
};

export function clampDesktopLyricsFontSizePx(px: number): number {
  if (!Number.isFinite(px)) return FONT_SIZE_PRESET_PX.md;
  return Math.max(14, Math.min(32, Math.round(px)));
}

export function getEffectiveDesktopLyricsFontSizePx(prefs: DesktopLyricsPrefs): number {
  if (typeof prefs.fontSizePx === 'number' && Number.isFinite(prefs.fontSizePx)) {
    return clampDesktopLyricsFontSizePx(prefs.fontSizePx);
  }
  return FONT_SIZE_PRESET_PX[prefs.fontSize] ?? FONT_SIZE_PRESET_PX.md;
}

export function nudgeDesktopLyricsFontSizePx(
  prefs: DesktopLyricsPrefs,
  deltaPx: number
): DesktopLyricsPrefs {
  const nextPx = clampDesktopLyricsFontSizePx(getEffectiveDesktopLyricsFontSizePx(prefs) + deltaPx);
  const nextPreset: DesktopLyricsFontSize = nextPx <= 16 ? 'sm' : nextPx >= 22 ? 'lg' : 'md';
  return {
    ...prefs,
    fontSize: nextPreset,
    fontSizePx: nextPx,
  };
}

export function cycleDesktopLyricsColorTheme(
  current: DesktopLyricsColorTheme = 'accent'
): DesktopLyricsColorTheme {
  const idx = DESKTOP_LYRICS_COLOR_THEMES.indexOf(current);
  return DESKTOP_LYRICS_COLOR_THEMES[(idx + 1) % DESKTOP_LYRICS_COLOR_THEMES.length];
}

export function loadDesktopLyricsPrefs(): DesktopLyricsPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<DesktopLyricsPrefs>;
    const fontSize: DesktopLyricsFontSize =
      parsed.fontSize === 'sm' || parsed.fontSize === 'lg' ? parsed.fontSize : 'md';
    const result: DesktopLyricsPrefs = {
      fontSize,
      locked: Boolean(parsed.locked),
      showNextLine: parsed.showNextLine !== false,
    };
    if (typeof parsed.fontSizePx === 'number' && Number.isFinite(parsed.fontSizePx)) {
      result.fontSizePx = clampDesktopLyricsFontSizePx(parsed.fontSizePx);
    }
    if (
      parsed.colorTheme &&
      DESKTOP_LYRICS_COLOR_THEMES.includes(parsed.colorTheme as DesktopLyricsColorTheme)
    ) {
      result.colorTheme = parsed.colorTheme;
    }
    if (typeof parsed.showTranslation === 'boolean') {
      result.showTranslation = parsed.showTranslation;
    }
    return result;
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

function isSameTimestamp(a?: LrcLine, b?: LrcLine): boolean {
  if (!a || !b) return false;
  return Math.abs(a.timeSec - b.timeSec) < 0.05;
}

/**
 * Resolve the current active lyric line, optional same-timestamp bilingual translation line,
 * and upcoming preview line from parsed LRC lines.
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
      translationLine: '',
      nextLine: '',
      activeIndex: -1,
      hasLyrics: false,
      totalLines: 0,
    };
  }

  const adjustedTime = Math.max(0, currentTimeSec + offsetSec);
  let idx = findActiveLrcIndex(lines, adjustedTime);

  if (idx < 0) {
    const hasInitialTrans = isSameTimestamp(lines[0], lines[1]);
    return {
      currentLine: lines[0]?.text ?? fallbackTitle,
      translationLine: lines[0]?.translation ?? (hasInitialTrans ? (lines[1]?.text ?? '') : ''),
      nextLine: (hasInitialTrans ? lines[2]?.text : lines[1]?.text) ?? '',
      activeIndex: -1,
      hasLyrics: true,
      totalLines: lines.length,
    };
  }

  // If multiple lines share the exact same timestamp (bilingual LRC), anchor to the first
  // line of the timestamp group and surface the second line as `translationLine`.
  while (idx > 0 && isSameTimestamp(lines[idx - 1], lines[idx])) {
    idx -= 1;
  }

  const hasTrans = isSameTimestamp(lines[idx], lines[idx + 1]);
  let nextIdx = idx + 1;
  while (nextIdx < lines.length && isSameTimestamp(lines[idx], lines[nextIdx])) {
    nextIdx += 1;
  }

  return {
    currentLine: lines[idx]?.text ?? fallbackTitle,
    translationLine: lines[idx]?.translation ?? (hasTrans ? (lines[idx + 1]?.text ?? '') : ''),
    nextLine: lines[nextIdx]?.text ?? '',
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
