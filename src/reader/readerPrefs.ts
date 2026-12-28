import type { Book } from '../types/book';

export type ReaderTheme = 'paper' | 'sepia' | 'sage' | 'night';
export type ReaderFontFamily = 'serif' | 'sans';
export type ReaderWidth = 'narrow' | 'medium' | 'wide';
export type ReaderViewMode = 'scroll' | 'paged';
export type HighlightColor = 'yellow' | 'green' | 'pink' | 'blue';

export interface ReaderPrefs {
  theme: ReaderTheme;
  fontFamily: ReaderFontFamily;
  fontSize: number;
  lineHeight: number;
  width: ReaderWidth;
  viewMode: ReaderViewMode;
}

export interface ReaderPosition {
  chapterIndex: number;
  scrollRatio: number;
  updatedAt: number;
}

export interface ReaderHighlight {
  id: string;
  bookId: string;
  chapterIndex: number;
  paragraphIndex: number;
  text: string;
  color: HighlightColor;
  createdAt: number;
}

export interface ReaderThemeTokens {
  bg: string;
  surface: string;
  text: string;
  muted: string;
  border: string;
  accentSoft: string;
  swatch: string;
}

export interface ReaderPageSlice {
  pageIndex: number;
  items: { idx: number; text: string }[];
}

export const READER_PREFS_KEY = 'echoshelf_reader_prefs_v1';
export const READER_POSITIONS_KEY = 'echoshelf_reader_pos_v1';
export const READER_HIGHLIGHTS_KEY = 'echoshelf_reader_highlights_v1';

export const DEFAULT_READER_PREFS: ReaderPrefs = {
  theme: 'sepia',
  fontFamily: 'serif',
  fontSize: 18,
  lineHeight: 1.85,
  width: 'medium',
  viewMode: 'scroll',
};

export const READER_THEME_TOKENS: Record<ReaderTheme, ReaderThemeTokens> = {
  paper: {
    bg: '#FFFFFF',
    surface: '#F7F7F5',
    text: '#1F2328',
    muted: '#6B7280',
    border: '#E5E7EB',
    accentSoft: 'rgba(79, 70, 229, 0.09)',
    swatch: '#FFFFFF',
  },
  sepia: {
    bg: '#FBF7EE',
    surface: '#F3ECDC',
    text: '#2F261D',
    muted: '#7B6D5D',
    border: '#E4D8C1',
    accentSoft: 'rgba(184, 92, 56, 0.12)',
    swatch: '#F4EBD7',
  },
  sage: {
    bg: '#EEF4EC',
    surface: '#E2ECE0',
    text: '#1F2E24',
    muted: '#5D7263',
    border: '#CFE0CC',
    accentSoft: 'rgba(52, 84, 72, 0.12)',
    swatch: '#E4EFE1',
  },
  night: {
    bg: '#14161A',
    surface: '#1C1F26',
    text: '#E4E7EC',
    muted: '#8D95A5',
    border: '#2A2F3A',
    accentSoft: 'rgba(255, 98, 46, 0.14)',
    swatch: '#1B1E24',
  },
};

export const HIGHLIGHT_PALETTE: Record<
  HighlightColor,
  { dot: string; border: string; lightBg: string; nightBg: string }
> = {
  yellow: {
    dot: '#F5B82E',
    border: '#E0A100',
    lightBg: 'rgba(250, 204, 21, 0.22)',
    nightBg: 'rgba(250, 204, 21, 0.18)',
  },
  green: {
    dot: '#34C77B',
    border: '#1F9D5A',
    lightBg: 'rgba(52, 199, 123, 0.18)',
    nightBg: 'rgba(52, 199, 123, 0.16)',
  },
  pink: {
    dot: '#F472B6',
    border: '#DB2777',
    lightBg: 'rgba(244, 114, 182, 0.20)',
    nightBg: 'rgba(244, 114, 182, 0.17)',
  },
  blue: {
    dot: '#60A5FA',
    border: '#2563EB',
    lightBg: 'rgba(96, 165, 250, 0.20)',
    nightBg: 'rgba(96, 165, 250, 0.18)',
  },
};

export const READER_WIDTH_CLASS: Record<ReaderWidth, string> = {
  narrow: 'max-w-[600px]',
  medium: 'max-w-[740px]',
  wide: 'max-w-[900px]',
};

export function clampReaderFontSize(size: number): number {
  if (!Number.isFinite(size)) return DEFAULT_READER_PREFS.fontSize;
  return Math.max(14, Math.min(28, Math.round(size)));
}

export function clampReaderLineHeight(lh: number): number {
  if (!Number.isFinite(lh)) return DEFAULT_READER_PREFS.lineHeight;
  return Math.max(1.4, Math.min(2.3, Math.round(lh * 100) / 100));
}

export function loadReaderPrefs(): ReaderPrefs {
  if (typeof window === 'undefined') return DEFAULT_READER_PREFS;
  try {
    const raw = localStorage.getItem(READER_PREFS_KEY);
    if (!raw) return DEFAULT_READER_PREFS;
    const parsed = JSON.parse(raw) as Partial<ReaderPrefs>;
    const theme: ReaderTheme =
      parsed.theme === 'paper' ||
      parsed.theme === 'sepia' ||
      parsed.theme === 'sage' ||
      parsed.theme === 'night'
        ? parsed.theme
        : DEFAULT_READER_PREFS.theme;
    const fontFamily: ReaderFontFamily =
      parsed.fontFamily === 'serif' || parsed.fontFamily === 'sans'
        ? parsed.fontFamily
        : DEFAULT_READER_PREFS.fontFamily;
    const width: ReaderWidth =
      parsed.width === 'narrow' || parsed.width === 'medium' || parsed.width === 'wide'
        ? parsed.width
        : DEFAULT_READER_PREFS.width;
    const viewMode: ReaderViewMode =
      parsed.viewMode === 'paged' || parsed.viewMode === 'scroll'
        ? parsed.viewMode
        : DEFAULT_READER_PREFS.viewMode;
    return {
      theme,
      fontFamily,
      fontSize: clampReaderFontSize(parsed.fontSize ?? DEFAULT_READER_PREFS.fontSize),
      lineHeight: clampReaderLineHeight(parsed.lineHeight ?? DEFAULT_READER_PREFS.lineHeight),
      width,
      viewMode,
    };
  } catch {
    return DEFAULT_READER_PREFS;
  }
}

export function saveReaderPrefs(prefs: ReaderPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(READER_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors for reading prefs
  }
}

export function loadReaderPosition(bookId: string): ReaderPosition | null {
  if (typeof window === 'undefined' || !bookId) return null;
  try {
    const raw = localStorage.getItem(READER_POSITIONS_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, ReaderPosition>;
    const pos = map[bookId];
    if (!pos || typeof pos.chapterIndex !== 'number') return null;
    return {
      chapterIndex: Math.max(0, Math.floor(pos.chapterIndex)),
      scrollRatio: Math.max(0, Math.min(1, Number(pos.scrollRatio) || 0)),
      updatedAt: Number(pos.updatedAt) || 0,
    };
  } catch {
    return null;
  }
}

export function saveReaderPosition(bookId: string, chapterIndex: number, scrollRatio: number): void {
  if (typeof window === 'undefined' || !bookId) return;
  try {
    const raw = localStorage.getItem(READER_POSITIONS_KEY);
    const map: Record<string, ReaderPosition> = raw ? (JSON.parse(raw) as Record<string, ReaderPosition>) : {};
    map[bookId] = {
      chapterIndex: Math.max(0, Math.floor(chapterIndex)),
      scrollRatio: Math.max(0, Math.min(1, scrollRatio)),
      updatedAt: Date.now(),
    };
    localStorage.setItem(READER_POSITIONS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function readAllHighlightsMap(): Record<string, ReaderHighlight[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(READER_HIGHLIGHTS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, ReaderHighlight[]>;
  } catch {
    return {};
  }
}

function writeAllHighlightsMap(map: Record<string, ReaderHighlight[]>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(READER_HIGHLIGHTS_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

export function loadBookHighlights(bookId: string): ReaderHighlight[] {
  if (!bookId) return [];
  const list = readAllHighlightsMap()[bookId];
  return Array.isArray(list) ? list : [];
}

export function upsertParagraphHighlight(params: {
  bookId: string;
  chapterIndex: number;
  paragraphIndex: number;
  text: string;
  color: HighlightColor;
}): ReaderHighlight[] {
  const map = readAllHighlightsMap();
  const existing = Array.isArray(map[params.bookId]) ? map[params.bookId] : [];
  const filtered = existing.filter(
    (h) => !(h.chapterIndex === params.chapterIndex && h.paragraphIndex === params.paragraphIndex)
  );
  const nextItem: ReaderHighlight = {
    id: `hl_${params.chapterIndex}_${params.paragraphIndex}_${Date.now()}`,
    bookId: params.bookId,
    chapterIndex: params.chapterIndex,
    paragraphIndex: params.paragraphIndex,
    text: params.text.slice(0, 260),
    color: params.color,
    createdAt: Date.now(),
  };
  const next = [nextItem, ...filtered].sort(
    (a, b) => a.chapterIndex - b.chapterIndex || a.paragraphIndex - b.paragraphIndex
  );
  map[params.bookId] = next;
  writeAllHighlightsMap(map);
  return next;
}

export function removeParagraphHighlight(
  bookId: string,
  chapterIndex: number,
  paragraphIndex: number
): ReaderHighlight[] {
  const map = readAllHighlightsMap();
  const existing = Array.isArray(map[bookId]) ? map[bookId] : [];
  const next = existing.filter(
    (h) => !(h.chapterIndex === chapterIndex && h.paragraphIndex === paragraphIndex)
  );
  map[bookId] = next;
  writeAllHighlightsMap(map);
  return next;
}

/**
 * Split raw chapter text into clean reading paragraphs.
 * Preserves natural paragraph breaks without chopping into single sentences.
 */
export function splitChapterParagraphs(rawText: string): string[] {
  if (!rawText) return [];
  return rawText
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0);
}

/**
 * Compute character budget per page based on fontSize & page width for paged reading mode.
 */
export function computeCharsPerPage(fontSize: number, width: ReaderWidth): number {
  const widthFactor = width === 'narrow' ? 0.82 : width === 'wide' ? 1.2 : 1.0;
  const sizeScale = (18 / clampReaderFontSize(fontSize)) ** 1.35;
  return Math.max(260, Math.min(1400, Math.round(620 * widthFactor * sizeScale)));
}

/**
 * Group paragraphs into deterministic pages without splitting any paragraph mid-line.
 */
export function paginateParagraphs(
  paragraphs: string[],
  maxCharsPerPage = 620
): ReaderPageSlice[] {
  if (paragraphs.length === 0) return [];
  const budget = Math.max(180, maxCharsPerPage);
  const pages: ReaderPageSlice[] = [];
  let current: { idx: number; text: string }[] = [];
  let charCount = 0;

  for (let i = 0; i < paragraphs.length; i++) {
    const text = paragraphs[i];
    const weight = text.length + 32; // paragraph spacing overhead
    if (current.length > 0 && charCount + weight > budget) {
      pages.push({ pageIndex: pages.length, items: current });
      current = [];
      charCount = 0;
    }
    current.push({ idx: i, text });
    charCount += weight;
  }
  if (current.length > 0) {
    pages.push({ pageIndex: pages.length, items: current });
  }
  return pages;
}

/**
 * Estimate reading time in minutes (calibrated for both CJK and Latin text).
 */
export function estimateReadingMinutes(rawText: string): number {
  const cleaned = rawText.trim();
  if (!cleaned) return 0;
  const cjkCount = (cleaned.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
  const nonCjk = cleaned.replace(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, ' ').trim();
  const latinWords = nonCjk ? nonCjk.split(/\s+/).filter(Boolean).length : 0;
  const minutes = cjkCount / 380 + latinWords / 220;
  return Math.max(1, Math.round(minutes));
}

/**
 * True when at least one chapter of the book has readable inline or IndexedDB text.
 */
export function hasReadableText(book: Book | null | undefined): boolean {
  if (!book) return false;
  return book.chapters.some(
    (ch) => Boolean(ch.textContent && ch.textContent.trim().length > 0) || Boolean(ch.hasStoredText)
  );
}
