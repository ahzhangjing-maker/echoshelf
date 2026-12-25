import type {
  Book,
  BookmarkNote,
  DailyListeningStat,
  ListeningHistoryEntry,
  PlayerSettings,
} from '../types/book';
import { SEED_PUBLIC_DOMAIN_BOOKS } from '../data/seedBooks';
import {
  deleteAudioBlob,
  deleteChapterText,
  chapterTextKey,
} from './mediaDb';

const KEY_BOOKS = 'echoshelf_books_v1';
const KEY_NOTES = 'echoshelf_notes_v1';
const KEY_STATS = 'echoshelf_daily_stats_v1';
const KEY_HISTORY = 'echoshelf_history_v1';
const KEY_SETTINGS = 'echoshelf_settings_v1';
const KEY_ACTIVE_BOOK = 'echoshelf_active_book_v1';

export const DEFAULT_SETTINGS: PlayerSettings = {
  theme: 'paper',
  playbackRate: 1.0,
  ttsRate: 1.0,
  ttsPitch: 1.0,
  ttsVoiceURI: '',
  volume: 0.9,
  skipBackSec: 15,
  skipForwardSec: 30,
  transcriptFontSize: 'md',
  autoScrollTranscript: true,
};

export interface EchoShelfBackupPayload {
  app: 'EchoShelf';
  schemaVersion: 1;
  exportedAt: string;
  books: Book[];
  notes: BookmarkNote[];
  dailyStats: DailyListeningStat[];
  history: ListeningHistoryEntry[];
  settings: PlayerSettings;
}

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[EchoShelf] Failed to persist ${key}:`, err);
  }
}

export function loadBooks(): Book[] {
  const existing = safeRead<Book[] | null>(KEY_BOOKS, null);
  if (existing && Array.isArray(existing) && existing.length > 0) {
    return existing;
  }
  safeWrite(KEY_BOOKS, SEED_PUBLIC_DOMAIN_BOOKS);
  return SEED_PUBLIC_DOMAIN_BOOKS;
}

export function saveBooks(books: Book[]): void {
  const lightweight = books.map((book) => ({
    ...book,
    chapters: book.chapters.map((ch) =>
      ch.hasStoredText ? { ...ch, textContent: undefined } : ch
    ),
  }));
  safeWrite(KEY_BOOKS, lightweight);
}

export async function cleanupBookMedia(book: Book): Promise<void> {
  for (const ch of book.chapters) {
    if (ch.localBlobKey) {
      await deleteAudioBlob(ch.localBlobKey).catch(() => {});
    }
    if (ch.hasStoredText) {
      await deleteChapterText(chapterTextKey(book.id, ch.id)).catch(() => {});
    }
  }
}

export function loadNotes(): BookmarkNote[] {
  return safeRead<BookmarkNote[]>(KEY_NOTES, []);
}

export function saveNotes(notes: BookmarkNote[]): void {
  safeWrite(KEY_NOTES, notes);
}

export function loadDailyStats(): DailyListeningStat[] {
  return safeRead<DailyListeningStat[]>(KEY_STATS, []);
}

export function saveDailyStats(stats: DailyListeningStat[]): void {
  safeWrite(KEY_STATS, stats);
}

export function loadHistory(): ListeningHistoryEntry[] {
  return safeRead<ListeningHistoryEntry[]>(KEY_HISTORY, []);
}

export function saveHistory(history: ListeningHistoryEntry[]): void {
  safeWrite(KEY_HISTORY, history.slice(0, 60));
}

export function loadSettings(): PlayerSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...safeRead<Partial<PlayerSettings>>(KEY_SETTINGS, {}),
  };
}

export function saveSettings(settings: PlayerSettings): void {
  safeWrite(KEY_SETTINGS, settings);
}

export function loadActiveBookId(): string | null {
  try {
    return localStorage.getItem(KEY_ACTIVE_BOOK);
  } catch {
    return null;
  }
}

export function saveActiveBookId(bookId: string | null): void {
  try {
    if (bookId) localStorage.setItem(KEY_ACTIVE_BOOK, bookId);
    else localStorage.removeItem(KEY_ACTIVE_BOOK);
  } catch {
    // ignore
  }
}

export function createLibraryBackup(params: {
  books: Book[];
  notes: BookmarkNote[];
  dailyStats: DailyListeningStat[];
  history: ListeningHistoryEntry[];
  settings: PlayerSettings;
}): EchoShelfBackupPayload {
  return {
    app: 'EchoShelf',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    books: params.books,
    notes: params.notes,
    dailyStats: params.dailyStats,
    history: params.history,
    settings: params.settings,
  };
}

export function parseLibraryBackup(rawJson: string): EchoShelfBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('备份文件不是有效的 JSON 格式。');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('备份文件内容格式无效。');
  }

  const obj = parsed as Partial<EchoShelfBackupPayload>;
  if (obj.app !== 'EchoShelf' || obj.schemaVersion !== 1) {
    throw new Error('不支持的备份文件版本，请选择由 EchoShelf 导出的备份文件。');
  }

  if (!Array.isArray(obj.books) || !Array.isArray(obj.notes)) {
    throw new Error('备份文件缺少必需的书架或笔记字段。');
  }

  return {
    app: 'EchoShelf',
    schemaVersion: 1,
    exportedAt: obj.exportedAt || new Date().toISOString(),
    books: obj.books,
    notes: obj.notes,
    dailyStats: Array.isArray(obj.dailyStats) ? obj.dailyStats : [],
    history: Array.isArray(obj.history) ? obj.history : [],
    settings: {
      ...DEFAULT_SETTINGS,
      ...(obj.settings ?? {}),
    },
  };
}
