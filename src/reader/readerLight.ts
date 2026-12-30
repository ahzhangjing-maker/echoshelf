import type { Book } from '../types/book';
import { LIFE_GUIDE_BOOK_ID } from '../data/howToLiveBetter';

export type HighlightColor = 'yellow' | 'green' | 'pink' | 'blue';

export interface ReaderHighlight {
  id: string;
  bookId: string;
  chapterIndex: number;
  paragraphIndex: number;
  text: string;
  color: HighlightColor;
  note?: string;
  createdAt: number;
}

export const READER_HIGHLIGHTS_KEY = 'echoshelf_reader_highlights_v1';

/**
 * True when at least one chapter of the book has readable inline or IndexedDB text.
 */
export function hasReadableText(book: Book | null | undefined): boolean {
  if (!book) return false;
  if (book.id === LIFE_GUIDE_BOOK_ID && book.chapters.length > 0) return true;
  return book.chapters.some(
    (ch) => Boolean(ch.textContent && ch.textContent.trim().length > 0) || Boolean(ch.hasStoredText)
  );
}

/**
 * Load all reading highlights across every book, newest first.
 */
export function loadAllHighlights(): ReaderHighlight[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(READER_HIGHLIGHTS_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw) as Record<string, ReaderHighlight[]>;
    const all: ReaderHighlight[] = [];
    for (const list of Object.values(map)) {
      if (Array.isArray(list)) {
        all.push(...list);
      }
    }
    return all.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch {
    return [];
  }
}
