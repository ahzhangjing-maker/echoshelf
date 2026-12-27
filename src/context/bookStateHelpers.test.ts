import { describe, expect, it } from 'vitest';
import type { Book, BookChapter, BookProgress } from '../types/book';
import {
  applyBookChapterEdits,
  chapterPlaybackContentChanged,
  deleteBookChapter,
  mapChapterIndexAfterEdit,
  mergeBookChapterWithNext,
  moveBookChapter,
} from './bookStateHelpers';

function ch(id: string, extra: Partial<BookChapter> = {}): BookChapter {
  return { id, index: 0, title: id, durationSec: 100, ...extra };
}

function makeBook(chapters: BookChapter[], progress: Partial<BookProgress> = {}): Book {
  return {
    id: 'book-1',
    title: 'Test Book',
    author: 'A',
    description: '',
    language: 'zh-CN',
    tags: [],
    sourceKind: 'local-txt',
    coverPalette: ['#000', '#111', '#222'],
    chapters,
    totalDurationSec: chapters.length * 100,
    isFavorite: false,
    addedAt: 0,
    progress: {
      chapterIndex: 0,
      positionSec: 0,
      sentenceIndex: 0,
      mode: 'audio',
      completedChapters: [],
      percent: 0,
      ...progress,
    },
  };
}

describe('applyBookChapterEdits — id-based remap (P1-09)', () => {
  it('remaps completedChapters and active progress by chapter id when the first chapter is deleted', () => {
    const book = makeBook([ch('c1'), ch('c2'), ch('c3')], {
      chapterIndex: 1,
      positionSec: 60,
      completedChapters: [2],
      percent: 33,
    });

    const next = applyBookChapterEdits(book, (chapters) => deleteBookChapter(chapters, 0));

    expect(next.chapters.map((c) => c.id)).toEqual(['c2', 'c3']);
    // Active c2 -> new index 0; position kept because the active chapter survived.
    expect(next.progress.chapterIndex).toBe(0);
    expect(next.progress.positionSec).toBe(60);
    // Completed c3 (old index 2) -> new index 1, not dropped by index clamping.
    expect(next.progress.completedChapters).toEqual([1]);
    expect(next.updatedAt).toBeGreaterThan(0);
  });

  it('maps active chapter to nearest survivor and resets position when the active chapter is deleted', () => {
    const book = makeBook([ch('c1'), ch('c2'), ch('c3')], {
      chapterIndex: 1,
      positionSec: 42,
      completedChapters: [2],
    });

    const next = applyBookChapterEdits(book, (chapters) => deleteBookChapter(chapters, 1));

    expect(next.chapters.map((c) => c.id)).toEqual(['c1', 'c3']);
    expect(next.progress.chapterIndex).toBe(0); // nearest predecessor c1
    expect(next.progress.positionSec).toBe(0); // old position belonged to deleted c2
    expect(next.progress.completedChapters).toEqual([1]); // c3 remapped
  });

  it('tracks chapter ids across reorder (move chapter up)', () => {
    const book = makeBook([ch('c1'), ch('c2'), ch('c3')], {
      chapterIndex: 1,
      positionSec: 30,
      completedChapters: [2],
    });

    const next = applyBookChapterEdits(book, (chapters) => moveBookChapter(chapters, 2, 'up'));

    expect(next.chapters.map((c) => c.id)).toEqual(['c1', 'c3', 'c2']);
    expect(next.progress.chapterIndex).toBe(2); // c2 moved down
    expect(next.progress.positionSec).toBe(30);
    expect(next.progress.completedChapters).toEqual([1]); // c3 moved to index 1
  });

  it('keeps completed markers when merging chapters and resets position if active was merged away', () => {
    const book = makeBook(
      [
        ch('c1', { textContent: 'one' }),
        ch('c2', { textContent: 'two' }),
        ch('c3', { textContent: 'three' }),
      ],
      { chapterIndex: 1, positionSec: 55, completedChapters: [2] }
    );

    const next = applyBookChapterEdits(book, (chapters) => mergeBookChapterWithNext(chapters, 0));

    expect(next.chapters.map((c) => c.id)).toEqual(['c1', 'c3']);
    expect(next.progress.completedChapters).toEqual([1]);
    expect(next.progress.chapterIndex).toBe(0);
    expect(next.progress.positionSec).toBe(0);
  });

  it('mapChapterIndexAfterEdit resolves surviving chapters by id and falls back to nearest survivor', () => {
    const old = [ch('a'), ch('b'), ch('c')];
    const reordered = [ch('c'), ch('a'), ch('b')];
    expect(mapChapterIndexAfterEdit(old, reordered, 0)).toBe(1); // a
    expect(mapChapterIndexAfterEdit(old, reordered, 2)).toBe(0); // c

    const withoutB = [ch('a'), ch('c')];
    expect(mapChapterIndexAfterEdit(old, withoutB, 1)).toBe(0); // b removed -> nearest before (a)
    expect(mapChapterIndexAfterEdit(old, [ch('z')], 1)).toBe(0); // no survivor -> 0
  });

  it('chapterPlaybackContentChanged detects playable changes but ignores title-only edits', () => {
    const a = ch('c1', { textContent: 'hello', durationSec: 10 });
    expect(chapterPlaybackContentChanged(a, { ...a, title: 'Renamed' })).toBe(false);
    expect(chapterPlaybackContentChanged(a, { ...a, textContent: 'changed' })).toBe(true);
    expect(chapterPlaybackContentChanged(a, { ...a, localBlobKey: 'blob-1' })).toBe(true);
    expect(chapterPlaybackContentChanged(a, { ...a, id: 'c2' })).toBe(true);
  });
});
