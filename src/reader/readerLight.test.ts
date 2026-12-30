// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import type { Book } from '../types/book';
import { LIFE_GUIDE_BOOK_ID } from '../data/howToLiveBetter';
import {
  hasReadableText,
  loadAllHighlights,
  READER_HIGHLIGHTS_KEY,
  type ReaderHighlight,
} from './readerLight';

function makeBook(chapters: Book['chapters']): Book {
  return {
    id: 'b1',
    title: 'Test',
    author: 'Author',
    description: '',
    language: 'zh',
    tags: [],
    sourceKind: 'local-txt',
    coverPalette: ['#111', '#222', '#333'],
    chapters,
    totalDurationSec: 0,
    isFavorite: false,
    addedAt: 1,
    progress: {
      chapterIndex: 0,
      positionSec: 0,
      sentenceIndex: 0,
      mode: 'tts',
      completedChapters: [],
      percent: 0,
    },
  };
}

describe('readerLight', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('detects readable text from inline content or stored text flag', () => {
    expect(hasReadableText(null)).toBe(false);
    expect(hasReadableText(makeBook([{ id: 'c1', index: 0, title: 'Ch1', textContent: '   ' }]))).toBe(
      false
    );
    expect(
      hasReadableText(makeBook([{ id: 'c1', index: 0, title: 'Ch1', textContent: 'Hello' }]))
    ).toBe(true);
    expect(
      hasReadableText(makeBook([{ id: 'c1', index: 0, title: 'Ch1', hasStoredText: true }]))
    ).toBe(true);
    expect(
      hasReadableText({
        ...makeBook([{ id: 'c1', index: 0, title: 'Ch1' }]),
        id: LIFE_GUIDE_BOOK_ID,
      })
    ).toBe(true);
  });

  it('loads highlights across all books sorted newest first and tolerates invalid JSON', () => {
    expect(loadAllHighlights()).toEqual([]);

    const data: Record<string, ReaderHighlight[]> = {
      b1: [
        {
          id: 'h1',
          bookId: 'b1',
          chapterIndex: 0,
          paragraphIndex: 1,
          text: 'older',
          color: 'yellow',
          createdAt: 100,
        },
      ],
      b2: [
        {
          id: 'h2',
          bookId: 'b2',
          chapterIndex: 2,
          paragraphIndex: 0,
          text: 'newest',
          color: 'green',
          createdAt: 300,
        },
      ],
    };
    localStorage.setItem(READER_HIGHLIGHTS_KEY, JSON.stringify(data));
    expect(loadAllHighlights().map((h) => h.id)).toEqual(['h2', 'h1']);

    localStorage.setItem(READER_HIGHLIGHTS_KEY, '{broken-json');
    expect(loadAllHighlights()).toEqual([]);
  });
});
