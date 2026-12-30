import type { Book } from '../types/book';
import { splitChapterParagraphs } from './readerPrefs';

export interface BookSearchMatch {
  chapterIndex: number;
  chapterTitle: string;
  paragraphIndex: number;
  /** Context snippet centered around the matched keyword */
  snippet: string;
  /** 0-based start index of the matched keyword within `snippet` */
  matchStart: number;
  /** Length of the matched keyword within `snippet` */
  matchLength: number;
}

export interface BookSearchOptions {
  /** Maximum total matches returned across the book (default 80) */
  maxResults?: number;
  /** Characters of surrounding context before/after the match (default 36) */
  contextRadius?: number;
}

/**
 * Search across all chapters of a book that currently have loaded `textContent`.
 * Case-insensitive and Chinese-friendly; safe against regex metacharacters.
 */
export function searchBookChapters(
  book: Pick<Book, 'chapters'>,
  rawQuery: string,
  options?: BookSearchOptions
): BookSearchMatch[] {
  const query = rawQuery.trim();
  if (!query || !Array.isArray(book.chapters) || book.chapters.length === 0) {
    return [];
  }

  const maxResults = Math.max(1, Math.min(300, options?.maxResults ?? 80));
  const contextRadius = Math.max(12, Math.min(120, options?.contextRadius ?? 36));
  const needle = query.toLowerCase();
  const matches: BookSearchMatch[] = [];

  for (let chIdx = 0; chIdx < book.chapters.length; chIdx++) {
    const ch = book.chapters[chIdx];
    const text = ch?.textContent;
    if (!text) continue;

    const paragraphs = splitChapterParagraphs(text);
    for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
      const para = paragraphs[pIdx];
      const lower = para.toLowerCase();
      const hitIdx = lower.indexOf(needle);
      if (hitIdx === -1) continue;

      const sliceStart = Math.max(0, hitIdx - contextRadius);
      const sliceEnd = Math.min(para.length, hitIdx + query.length + contextRadius);
      const prefix = sliceStart > 0 ? '…' : '';
      const suffix = sliceEnd < para.length ? '…' : '';
      const snippet = `${prefix}${para.slice(sliceStart, sliceEnd)}${suffix}`;
      const matchStart = prefix.length + (hitIdx - sliceStart);

      matches.push({
        chapterIndex: chIdx,
        chapterTitle: ch.title || `第 ${chIdx + 1} 章`,
        paragraphIndex: pIdx,
        snippet,
        matchStart,
        matchLength: query.length,
      });

      if (matches.length >= maxResults) {
        return matches;
      }
    }
  }

  return matches;
}
