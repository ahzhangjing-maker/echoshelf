import { describe, expect, it } from 'vitest';
import type { Book, BookChapter, BookProgress } from '../types/book';
import { computeWebDavBackoffMs, mergeBooksByRecency } from './backupHelpers';

function mkBook(params: {
  id: string;
  title: string;
  chapters: BookChapter[];
  updatedAt?: number;
  lastPlayedAt?: number;
  progress?: Partial<BookProgress>;
}): Book {
  return {
    id: params.id,
    title: params.title,
    author: 'A',
    description: '',
    language: 'zh-CN',
    tags: [],
    sourceKind: 'local-audio',
    coverPalette: ['#000', '#111', '#222'],
    chapters: params.chapters,
    totalDurationSec: params.chapters.length * 100,
    isFavorite: false,
    addedAt: 0,
    updatedAt: params.updatedAt,
    lastPlayedAt: params.lastPlayedAt,
    progress: {
      chapterIndex: 0,
      positionSec: 0,
      sentenceIndex: 0,
      mode: 'audio',
      completedChapters: [],
      percent: 0,
      ...params.progress,
    },
  };
}

describe('mergeBooksByRecency (P1-06)', () => {
  it('preserves local media pointers and unions completedChapters', () => {
    const local = mkBook({
      id: 'b1',
      title: 'Local Title',
      updatedAt: 100,
      lastPlayedAt: 1000,
      chapters: [
        {
          id: 'ch1',
          index: 0,
          title: 'Ch 1',
          localBlobKey: 'blob-local',
          cachedAudioKey: 'cache-local',
          localFilePath: '/media/book.mp3',
          hasStoredText: true,
          durationSec: 100,
        },
        { id: 'ch2', index: 1, title: 'Ch 2', durationSec: 100 },
        { id: 'ch3', index: 2, title: 'Ch 3', durationSec: 100 },
      ],
      progress: { chapterIndex: 1, positionSec: 10, completedChapters: [0], percent: 33 },
    });
    const remote = mkBook({
      id: 'b1',
      title: 'Remote Title',
      updatedAt: 50,
      lastPlayedAt: 2000,
      chapters: [
        { id: 'ch1', index: 0, title: 'Ch 1', durationSec: 100 },
        { id: 'ch2', index: 1, title: 'Ch 2', cachedAudioKey: 'cache-remote', durationSec: 100 },
        { id: 'ch3', index: 2, title: 'Ch 3', durationSec: 100 },
      ],
      progress: { chapterIndex: 2, positionSec: 20, completedChapters: [1], percent: 66 },
    });

    const [merged] = mergeBooksByRecency([local], [remote]);

    // Metadata from newer updatedAt (local), progress from newer lastPlayedAt (remote)
    expect(merged.title).toBe('Local Title');
    expect(merged.lastPlayedAt).toBe(2000);
    expect(merged.progress.chapterIndex).toBe(2);
    expect(merged.progress.positionSec).toBe(20);

    // Local device media pointers survive the merge
    const ch1 = merged.chapters.find((c) => c.id === 'ch1');
    expect(ch1?.localBlobKey).toBe('blob-local');
    expect(ch1?.cachedAudioKey).toBe('cache-local');
    expect(ch1?.localFilePath).toBe('/media/book.mp3');
    expect(ch1?.hasStoredText).toBe(true);

    // Remaining cached pointer from remote also retained when local had none
    const ch2 = merged.chapters.find((c) => c.id === 'ch2');
    expect(ch2?.cachedAudioKey).toBe('cache-remote');

    // Completed chapters union (local ch1=0 + remote ch2=1)
    expect(merged.progress.completedChapters).toEqual([0, 1]);
  });

  it('prefers newer metadata by updatedAt while keeping progress from the newer listen side', () => {
    const local = mkBook({
      id: 'b2',
      title: 'Old Title',
      updatedAt: 10,
      lastPlayedAt: 5000,
      chapters: [{ id: 'ch1', index: 0, title: 'Ch 1' }],
      progress: { chapterIndex: 0, positionSec: 90, completedChapters: [0], percent: 100 },
    });
    const remote = mkBook({
      id: 'b2',
      title: 'New Remote Title',
      updatedAt: 20,
      lastPlayedAt: 1000,
      chapters: [{ id: 'ch1', index: 0, title: 'Ch 1' }],
      progress: { chapterIndex: 0, positionSec: 5, completedChapters: [], percent: 10 },
    });

    const [merged] = mergeBooksByRecency([local], [remote]);
    expect(merged.title).toBe('New Remote Title');
    expect(merged.lastPlayedAt).toBe(5000);
    expect(merged.progress.positionSec).toBe(90);
    expect(merged.progress.completedChapters).toEqual([0]);
    expect(merged.progress.percent).toBe(100);
  });

  it('maps active chapter index by id when remote chapter order differs', () => {
    const local = mkBook({
      id: 'b3',
      title: 'Book',
      updatedAt: 5,
      lastPlayedAt: 1000,
      chapters: [
        { id: 'c1', index: 0, title: 'C1' },
        { id: 'c2', index: 1, title: 'C2' },
      ],
      progress: { chapterIndex: 1 },
    });
    const remote = mkBook({
      id: 'b3',
      title: 'Book',
      updatedAt: 5,
      lastPlayedAt: 2000,
      chapters: [
        { id: 'c2', index: 0, title: 'C2' },
        { id: 'c1', index: 1, title: 'C1' },
      ],
      progress: { chapterIndex: 1 }, // remote active = c1
    });

    const [merged] = mergeBooksByRecency([local], [remote]);
    // Remote active c1 is at merged index 1 (order follows metaSource = progressSource = remote)
    expect(merged.chapters[merged.progress.chapterIndex].id).toBe('c1');
    expect(merged.progress.completedChapters).toEqual([]);
  });
});

describe('computeWebDavBackoffMs (P1-05)', () => {
  it('increases exponentially 1m -> 5m -> 15m -> 60m and caps at 60m', () => {
    expect(computeWebDavBackoffMs(0)).toBe(0);
    expect(computeWebDavBackoffMs(1)).toBe(60_000);
    expect(computeWebDavBackoffMs(2)).toBe(300_000);
    expect(computeWebDavBackoffMs(3)).toBe(900_000);
    expect(computeWebDavBackoffMs(4)).toBe(3_600_000);
    expect(computeWebDavBackoffMs(12)).toBe(3_600_000);
  });
});
