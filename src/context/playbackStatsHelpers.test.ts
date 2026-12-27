import { describe, expect, it } from 'vitest';
import type { Book, BookChapter } from '../types/book';
import { computeBookPercent } from './playbackStatsHelpers';

function makeBook(chapterCount: number, completedChapters: number[] = []): Book {
  const chapters: BookChapter[] = Array.from({ length: chapterCount }, (_, i) => ({
    id: `c${i}`,
    index: i,
    title: `Ch ${i + 1}`,
  }));
  return {
    id: 'book',
    title: 'Book',
    author: 'A',
    description: '',
    language: 'zh-CN',
    tags: [],
    sourceKind: 'local-txt',
    coverPalette: ['#000', '#111', '#222'],
    chapters,
    totalDurationSec: chapterCount * 100,
    isFavorite: false,
    addedAt: 0,
    progress: {
      chapterIndex: 0,
      positionSec: 0,
      sentenceIndex: 0,
      mode: 'audio',
      completedChapters,
      percent: 0,
    },
  };
}

describe('computeBookPercent (P1-08)', () => {
  it('returns 100% when every chapter is completed even if position resets to 0', () => {
    const single = makeBook(1);
    expect(computeBookPercent(single, 0, 'audio', 0, 100, 0, 0, 1)).toBe(100);

    const five = makeBook(5);
    expect(computeBookPercent(five, 4, 'audio', 0, 100, 0, 0, 5)).toBe(100);
    expect(computeBookPercent(five, 2, 'tts', 0, 100, 0, 0, 5)).toBe(100);
  });

  it('computes partial progress normally and respects the 100 cap', () => {
    const book = makeBook(4);
    expect(computeBookPercent(book, 1, 'audio', 50, 100, 0, 0, 0)).toBe(38);
    expect(computeBookPercent(book, 3, 'audio', 50, 100, 0, 0, 0)).toBe(88);

    const completed = makeBook(4, [0, 1, 2, 3]);
    expect(computeBookPercent(completed, 0, 'audio', 0, 100, 0, 0)).toBe(100);
  });
});
