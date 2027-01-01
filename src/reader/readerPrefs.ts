import type { ResolvedLocale } from '../i18n';
import type { Book } from '../types/book';
import type { ReaderScriptMode } from './chineseScript';
import {
  hasReadableText,
  loadAllHighlights,
  READER_HIGHLIGHTS_KEY,
  type HighlightColor,
  type ReaderHighlight,
} from './readerLight';

export {
  hasReadableText,
  loadAllHighlights,
  READER_HIGHLIGHTS_KEY,
  type HighlightColor,
  type ReaderHighlight,
};

export type ReaderTheme = 'paper' | 'sepia' | 'sage' | 'night' | 'eink';
export type ReaderFontFamily = 'serif' | 'sans';
export type ReaderWidth = 'narrow' | 'medium' | 'wide';
export type ReaderViewMode = 'scroll' | 'paged';

export interface ReaderPrefs {
  theme: ReaderTheme;
  fontFamily: ReaderFontFamily;
  fontSize: number;
  lineHeight: number;
  width: ReaderWidth;
  viewMode: ReaderViewMode;
  twoPageSpread?: boolean;
  followAppTheme?: boolean;
  scriptMode?: ReaderScriptMode;
  focusDimming?: boolean;
  bionicReading?: boolean;
  readingRuler?: boolean;
  paragraphIndent?: boolean;
  cjkSpacing?: boolean;
  customFontId?: string;
}

export interface ReaderPosition {
  chapterIndex: number;
  scrollRatio: number;
  updatedAt: number;
}



export interface ReaderBackupSlice {
  prefs?: ReaderPrefs;
  positions?: Record<string, ReaderPosition>;
  highlights?: Record<string, ReaderHighlight[]>;
  dailyGoalMinutes?: number;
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
export const DAILY_GOAL_MINUTES_KEY = 'echoshelf_daily_goal_min_v1';
export const DEFAULT_DAILY_GOAL_MINUTES = 30;

export const DEFAULT_READER_PREFS: ReaderPrefs = {
  theme: 'sepia',
  fontFamily: 'serif',
  fontSize: 18,
  lineHeight: 1.85,
  width: 'medium',
  viewMode: 'scroll',
  twoPageSpread: false,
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
  eink: {
    bg: '#FFFFFF',
    surface: '#FFFFFF',
    text: '#000000',
    muted: '#4A4A4A',
    border: '#1F1F1F',
    accentSoft: 'rgba(0, 0, 0, 0.08)',
    swatch: '#F3F3F3',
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
      parsed.theme === 'night' ||
      parsed.theme === 'eink'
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
    const scriptMode: ReaderScriptMode =
      parsed.scriptMode === 'simplified' || parsed.scriptMode === 'traditional'
        ? parsed.scriptMode
        : 'original';
    return {
      theme,
      fontFamily,
      fontSize: clampReaderFontSize(parsed.fontSize ?? DEFAULT_READER_PREFS.fontSize),
      lineHeight: clampReaderLineHeight(parsed.lineHeight ?? DEFAULT_READER_PREFS.lineHeight),
      width,
      viewMode,
      twoPageSpread: Boolean(parsed.twoPageSpread),
      scriptMode,
      ...(typeof parsed.followAppTheme === 'boolean'
        ? { followAppTheme: parsed.followAppTheme }
        : {}),
      ...(typeof parsed.focusDimming === 'boolean'
        ? { focusDimming: parsed.focusDimming }
        : {}),
      ...(typeof parsed.bionicReading === 'boolean'
        ? { bionicReading: parsed.bionicReading }
        : {}),
      ...(typeof parsed.paragraphIndent === 'boolean'
        ? { paragraphIndent: parsed.paragraphIndent }
        : {}),
      ...(typeof parsed.cjkSpacing === 'boolean'
        ? { cjkSpacing: parsed.cjkSpacing }
        : {}),
      ...(typeof parsed.readingRuler === 'boolean'
        ? { readingRuler: parsed.readingRuler }
        : {}),
      ...(typeof parsed.customFontId === 'string' && parsed.customFontId.trim()
        ? { customFontId: parsed.customFontId.trim() }
        : {}),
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
  note?: string;
}): ReaderHighlight[] {
  const map = readAllHighlightsMap();
  const existing = Array.isArray(map[params.bookId]) ? map[params.bookId] : [];
  const prevMatch = existing.find(
    (h) => h.chapterIndex === params.chapterIndex && h.paragraphIndex === params.paragraphIndex
  );
  const filtered = existing.filter(
    (h) => !(h.chapterIndex === params.chapterIndex && h.paragraphIndex === params.paragraphIndex)
  );
  const resolvedNote = params.note !== undefined ? params.note.trim() : prevMatch?.note;
  const nextItem: ReaderHighlight = {
    id: prevMatch?.id ?? `hl_${params.chapterIndex}_${params.paragraphIndex}_${Date.now()}`,
    bookId: params.bookId,
    chapterIndex: params.chapterIndex,
    paragraphIndex: params.paragraphIndex,
    text: params.text.slice(0, 260),
    color: params.color,
    ...(resolvedNote ? { note: resolvedNote } : {}),
    createdAt: Date.now(),
  };
  const next = [nextItem, ...filtered].sort(
    (a, b) => a.chapterIndex - b.chapterIndex || a.paragraphIndex - b.paragraphIndex
  );
  map[params.bookId] = next;
  writeAllHighlightsMap(map);
  return next;
}

export function updateHighlightNote(params: {
  bookId: string;
  chapterIndex: number;
  paragraphIndex: number;
  note: string;
  fallbackText?: string;
}): ReaderHighlight[] {
  const map = readAllHighlightsMap();
  const existing = Array.isArray(map[params.bookId]) ? map[params.bookId] : [];
  const trimmed = params.note.trim();
  const prevMatch = existing.find(
    (h) => h.chapterIndex === params.chapterIndex && h.paragraphIndex === params.paragraphIndex
  );
  if (!prevMatch) {
    if (!trimmed || !params.fallbackText) return existing;
    return upsertParagraphHighlight({
      bookId: params.bookId,
      chapterIndex: params.chapterIndex,
      paragraphIndex: params.paragraphIndex,
      text: params.fallbackText,
      color: 'yellow',
      note: trimmed,
    });
  }
  const next = existing.map((h) => {
    if (h.chapterIndex === params.chapterIndex && h.paragraphIndex === params.paragraphIndex) {
      const updated: ReaderHighlight = { ...h, createdAt: Date.now() };
      if (trimmed) updated.note = trimmed;
      else delete updated.note;
      return updated;
    }
    return h;
  });
  map[params.bookId] = next;
  writeAllHighlightsMap(map);
  return next;
}

const MD_LABELS = {
  zh: {
    title: (t: string) => `# 《${t}》 — 阅读高亮与想法笔记`,
    meta: (author: string, date: string, count: number) =>
      `- **作者**：${author || '未知'}\n- **导出日期**：${date}\n- **高亮总数**：${count} 条`,
    chapterFallback: (n: number) => `第 ${n} 章`,
    noteLine: (color: string, note: string) => `- **想法**（${color}）：${note}`,
    highlightLine: (color: string) => `- *${color}高亮*`,
    colors: { yellow: '黄色', green: '绿色', pink: '粉色', blue: '蓝色' },
  },
  en: {
    title: (t: string) => `# ${t} — Reading Highlights & Notes`,
    meta: (author: string, date: string, count: number) =>
      `- **Author**: ${author || 'Unknown'}\n- **Exported**: ${date}\n- **Highlights**: ${count}`,
    chapterFallback: (n: number) => `Chapter ${n}`,
    noteLine: (color: string, note: string) => `- **Note** (${color}): ${note}`,
    highlightLine: (color: string) => `- *Highlight (${color})*`,
    colors: { yellow: 'Yellow', green: 'Green', pink: 'Pink', blue: 'Blue' },
  },
} as const;

export function exportHighlightsToMarkdown(
  book: Pick<Book, 'title' | 'author' | 'chapters'>,
  highlights: ReaderHighlight[],
  locale: ResolvedLocale = 'zh'
): string {
  const tpl = locale === 'zh' || locale === 'zh-TW' ? MD_LABELS.zh : MD_LABELS.en;
  const sorted = [...highlights].sort(
    (a, b) => a.chapterIndex - b.chapterIndex || a.paragraphIndex - b.paragraphIndex
  );
  const lines: string[] = [];
  lines.push(tpl.title(book.title));
  lines.push('');
  const dateStr = new Date().toISOString().slice(0, 10);
  lines.push(tpl.meta(book.author, dateStr, sorted.length));
  lines.push('');

  const byChapter = new Map<number, ReaderHighlight[]>();
  for (const hl of sorted) {
    const list = byChapter.get(hl.chapterIndex) ?? [];
    list.push(hl);
    byChapter.set(hl.chapterIndex, list);
  }

  for (const [chIdx, items] of byChapter.entries()) {
    const chTitle = book.chapters[chIdx]?.title || tpl.chapterFallback(chIdx + 1);
    lines.push(`## ${chTitle}`);
    lines.push('');
    for (const hl of items) {
      const cLabel = tpl.colors[hl.color];
      lines.push(`> ${hl.text}`);
      lines.push('');
      lines.push(hl.note ? tpl.noteLine(cLabel, hl.note) : tpl.highlightLine(cLabel));
      lines.push('');
    }
  }

  return `${lines.join('\n').trimEnd()}\n`;
}

/**
 * Export highlights as an Obsidian-friendly Markdown note with YAML frontmatter
 * and native `> [!quote]` / `> [!note]` callout blocks.
 */
export function exportHighlightsToObsidianMarkdown(
  book: Pick<Book, 'title' | 'author' | 'chapters'>,
  highlights: ReaderHighlight[],
  locale: ResolvedLocale = 'zh'
): string {
  const isZh = locale === 'zh' || locale === 'zh-TW';
  const tpl = isZh ? MD_LABELS.zh : MD_LABELS.en;
  const sorted = [...highlights].sort(
    (a, b) => a.chapterIndex - b.chapterIndex || a.paragraphIndex - b.paragraphIndex
  );
  const dateStr = new Date().toISOString().slice(0, 10);
  const escapeYaml = (val: string) => `"${val.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

  const lines: string[] = [
    '---',
    `title: ${escapeYaml(book.title)}`,
    `author: ${escapeYaml(book.author || (isZh ? '未知' : 'Unknown'))}`,
    `exported: ${dateStr}`,
    `highlights: ${sorted.length}`,
    'source: EchoShelf',
    'tags:',
    '  - echoshelf',
    '  - reading-notes',
    '---',
    '',
    `# ${book.title}`,
    '',
  ];

  const byChapter = new Map<number, ReaderHighlight[]>();
  for (const hl of sorted) {
    const list = byChapter.get(hl.chapterIndex) ?? [];
    list.push(hl);
    byChapter.set(hl.chapterIndex, list);
  }

  for (const [chIdx, items] of byChapter.entries()) {
    const chTitle = book.chapters[chIdx]?.title || tpl.chapterFallback(chIdx + 1);
    lines.push(`## ${chTitle}`);
    lines.push('');
    for (const hl of items) {
      const cLabel = tpl.colors[hl.color];
      lines.push(`> [!quote] ${cLabel}`);
      for (const quoteLine of hl.text.split(/\r?\n/)) {
        lines.push(`> ${quoteLine}`);
      }
      if (hl.note) {
        lines.push('>');
        lines.push(`>> [!note] ${isZh ? '想法' : 'Note'}`);
        for (const noteLine of hl.note.split(/\r?\n/)) {
          lines.push(`>> ${noteLine}`);
        }
      }
      lines.push('');
    }
  }

  return `${lines.join('\n').trimEnd()}\n`;
}

function readAllPositionsMap(): Record<string, ReaderPosition> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(READER_POSITIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ReaderPosition>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function loadDailyGoalMinutes(): number {
  if (typeof window === 'undefined') return DEFAULT_DAILY_GOAL_MINUTES;
  try {
    const raw = localStorage.getItem(DAILY_GOAL_MINUTES_KEY);
    if (!raw) return DEFAULT_DAILY_GOAL_MINUTES;
    const n = Number(raw);
    if (!Number.isFinite(n)) return DEFAULT_DAILY_GOAL_MINUTES;
    return Math.max(5, Math.min(240, Math.round(n)));
  } catch {
    return DEFAULT_DAILY_GOAL_MINUTES;
  }
}

export function saveDailyGoalMinutes(minutes: number): void {
  if (typeof window === 'undefined') return;
  const clamped = Math.max(5, Math.min(240, Math.round(minutes)));
  try {
    localStorage.setItem(DAILY_GOAL_MINUTES_KEY, String(clamped));
  } catch {
    // Ignore quota errors
  }
}

export function exportReaderBackupSlice(): ReaderBackupSlice {
  return {
    prefs: loadReaderPrefs(),
    positions: readAllPositionsMap(),
    highlights: readAllHighlightsMap(),
    dailyGoalMinutes: loadDailyGoalMinutes(),
  };
}

export function restoreReaderBackupSlice(
  slice: ReaderBackupSlice | undefined,
  strategy: 'merge' | 'replace'
): void {
  if (typeof window === 'undefined' || !slice || typeof slice !== 'object') return;
  if (typeof slice.dailyGoalMinutes === 'number' && Number.isFinite(slice.dailyGoalMinutes)) {
    if (strategy === 'replace' || !localStorage.getItem(DAILY_GOAL_MINUTES_KEY)) {
      saveDailyGoalMinutes(slice.dailyGoalMinutes);
    }
  }
  if (slice.prefs && typeof slice.prefs === 'object') {
    if (strategy === 'replace' || !localStorage.getItem(READER_PREFS_KEY)) {
      saveReaderPrefs({
        ...DEFAULT_READER_PREFS,
        ...slice.prefs,
        fontSize: clampReaderFontSize(slice.prefs.fontSize),
        lineHeight: clampReaderLineHeight(slice.prefs.lineHeight),
      });
    }
  }
  if (slice.positions && typeof slice.positions === 'object') {
    const nextPositions: Record<string, ReaderPosition> =
      strategy === 'replace' ? {} : { ...readAllPositionsMap() };
    for (const [bookId, incoming] of Object.entries(slice.positions)) {
      if (!incoming || typeof incoming.chapterIndex !== 'number') continue;
      const existing = nextPositions[bookId];
      if (!existing || (incoming.updatedAt || 0) >= (existing.updatedAt || 0)) {
        nextPositions[bookId] = {
          chapterIndex: Math.max(0, Math.floor(incoming.chapterIndex)),
          scrollRatio: Math.max(0, Math.min(1, Number(incoming.scrollRatio) || 0)),
          updatedAt: Number(incoming.updatedAt) || 0,
        };
      }
    }
    try {
      localStorage.setItem(READER_POSITIONS_KEY, JSON.stringify(nextPositions));
    } catch {
      // Ignore quota errors
    }
  }
  if (slice.highlights && typeof slice.highlights === 'object') {
    const nextHighlights: Record<string, ReaderHighlight[]> =
      strategy === 'replace' ? {} : { ...readAllHighlightsMap() };
    for (const [bookId, list] of Object.entries(slice.highlights)) {
      if (!Array.isArray(list)) continue;
      if (strategy === 'replace' || !nextHighlights[bookId]) {
        nextHighlights[bookId] = list;
        continue;
      }
      const mergedMap = new Map<string, ReaderHighlight>();
      for (const hl of nextHighlights[bookId]) {
        mergedMap.set(`${hl.chapterIndex}:${hl.paragraphIndex}`, hl);
      }
      for (const hl of list) {
        const key = `${hl.chapterIndex}:${hl.paragraphIndex}`;
        const prev = mergedMap.get(key);
        if (!prev || (hl.createdAt || 0) >= (prev.createdAt || 0)) {
          mergedMap.set(key, {
            ...hl,
            note: hl.note || prev?.note,
          });
        } else if (!prev.note && hl.note) {
          mergedMap.set(key, { ...prev, note: hl.note });
        }
      }
      nextHighlights[bookId] = Array.from(mergedMap.values()).sort(
        (a, b) => a.chapterIndex - b.chapterIndex || a.paragraphIndex - b.paragraphIndex
      );
    }
    writeAllHighlightsMap(nextHighlights);
  }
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
const PARA_LINE_SPLIT_RE = /[\r\n]+/;
const WHITESPACE_COLLAPSE_RE = /\s+/g;

export function splitChapterParagraphs(rawText: string): string[] {
  if (!rawText) return [];
  const lines = rawText.split(PARA_LINE_SPLIT_RE);
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.length === 0) continue;
    out.push(trimmed.replace(WHITESPACE_COLLAPSE_RE, ' '));
  }
  return out;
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
  let cjkCount = 0;
  let latinWords = 0;
  let inWord = false;
  let hasNonSpace = false;
  for (let i = 0; i < rawText.length; i++) {
    const code = rawText.charCodeAt(i);
    const isCjk =
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3040 && code <= 0x30ff) ||
      (code >= 0xac00 && code <= 0xd7af);
    if (isCjk) {
      hasNonSpace = true;
      cjkCount++;
      inWord = false;
    } else if (
      code <= 0x20 ||
      code === 0x00a0 ||
      code === 0x3000 ||
      code === 0xfeff ||
      (code >= 0x2000 && code <= 0x200b)
    ) {
      inWord = false;
    } else {
      hasNonSpace = true;
      if (!inWord) {
        latinWords++;
        inWord = true;
      }
    }
  }
  if (!hasNonSpace) return 0;
  const minutes = cjkCount / 380 + latinWords / 220;
  return Math.max(1, Math.round(minutes));
}

/**
 * Locate which reading paragraph contains the currently spoken TTS sentence.
 * Returns -1 when no confident match is found.
 */
export function findSpokenParagraphIndex(
  paragraphs: string[],
  sentence: string | undefined
): number {
  if (!sentence || paragraphs.length === 0) return -1;
  const cleaned = sentence.replace(WHITESPACE_COLLAPSE_RE, ' ').trim();
  if (cleaned.length < 2) return -1;
  const probe = cleaned.length > 28 ? cleaned.slice(0, 28) : cleaned;
  const shortProbe = cleaned.length > 14 ? cleaned.slice(0, 14) : cleaned;
  let fallbackIdx = -1;
  for (let i = 0; i < paragraphs.length; i++) {
    const p = paragraphs[i];
    if (p.includes(cleaned) || p.includes(probe)) return i;
    if (fallbackIdx === -1 && (p.includes(shortProbe) || cleaned.includes(p.slice(0, 18)))) {
      fallbackIdx = i;
    }
  }
  return fallbackIdx;
}

/**
 * Export highlights across multiple books into a single clean Markdown document.
 */
export function exportAllHighlightsToMarkdown(
  books: Pick<Book, 'id' | 'title' | 'author' | 'chapters'>[],
  highlights: ReaderHighlight[],
  locale: ResolvedLocale = 'zh'
): string {
  const bookMap = new Map(books.map((b) => [b.id, b]));
  const byBook = new Map<string, ReaderHighlight[]>();
  for (const hl of highlights) {
    const list = byBook.get(hl.bookId) ?? [];
    list.push(hl);
    byBook.set(hl.bookId, list);
  }
  const sections: string[] = [];
  for (const [bookId, list] of byBook.entries()) {
    const matched = bookMap.get(bookId) ?? {
      title: bookId,
      author: '',
      chapters: [],
    };
    sections.push(exportHighlightsToMarkdown(matched, list, locale).trimEnd());
  }
  return sections.length > 0 ? `${sections.join('\n\n---\n\n')}\n` : '';
}

export interface PendingReaderJump {
  bookId: string;
  chapterIndex: number;
  paragraphIndex: number;
}

let pendingReaderJump: PendingReaderJump | null = null;

export function setPendingReaderJump(target: PendingReaderJump): void {
  pendingReaderJump = target;
}

export function consumePendingReaderJump(bookId: string): PendingReaderJump | null {
  if (!pendingReaderJump || pendingReaderJump.bookId !== bookId) return null;
  const target = pendingReaderJump;
  pendingReaderJump = null;
  return target;
}

export interface PendingCompanionPrompt {
  bookId: string;
  chapterIndex?: number;
  prompt: string;
}

let pendingCompanionPrompt: PendingCompanionPrompt | null = null;

export function setPendingCompanionPrompt(item: PendingCompanionPrompt): void {
  pendingCompanionPrompt = item;
}

export function consumePendingCompanionPrompt(): PendingCompanionPrompt | null {
  const item = pendingCompanionPrompt;
  pendingCompanionPrompt = null;
  return item;
}

/**
 * Locates the exact 0-based paragraph index containing `quote` inside `rawText`
 * (using the same `splitChapterParagraphs` logic as `BookReaderModal`).
 * Falls back to matching a normalized 24-char prefix when punctuation/whitespace differs.
 */
export function locateQuoteParagraphIndex(rawText: string, quote: string): number {
  const q = quote.trim();
  if (!rawText || !q) return 0;
  const paragraphs = splitChapterParagraphs(rawText);
  if (paragraphs.length === 0) return 0;

  const exactIdx = paragraphs.findIndex((p) => p.includes(q));
  if (exactIdx >= 0) return exactIdx;

  const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();
  const qNorm = norm(q);
  const probe = qNorm.slice(0, Math.min(24, qNorm.length));
  if (probe.length >= 4) {
    const fuzzyIdx = paragraphs.findIndex((p) => norm(p).includes(probe));
    if (fuzzyIdx >= 0) return fuzzyIdx;
  }
  return 0;
}
