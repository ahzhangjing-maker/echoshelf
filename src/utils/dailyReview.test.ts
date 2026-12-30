// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import type { BookmarkNote } from '../types/book';
import type { ReaderHighlight } from '../reader/readerPrefs';
import { pickDailyReviewItems } from './dailyReview';
import {
  loadPodcastNewEpisodeCounts,
  markSilentPodcastRefreshRan,
  savePodcastNewEpisodeCounts,
  shouldRunSilentPodcastRefresh,
} from '../sources/podcastUpdateTracker';

function makeNote(id: string, text: string): BookmarkNote {
  return {
    id,
    bookId: 'b1',
    bookTitle: '人类简史',
    chapterIndex: 0,
    chapterTitle: '第 1 章',
    mode: 'audio',
    positionSec: 42,
    sentenceIndex: 0,
    excerpt: text,
    note: '',
    createdAt: 1000,
  };
}

function makeHighlight(id: string, text: string): ReaderHighlight {
  return {
    id,
    bookId: 'b2',
    chapterIndex: 1,
    paragraphIndex: 2,
    text,
    color: 'yellow',
    createdAt: 2000,
  };
}

describe('dailyReview & podcastUpdateTracker', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('deterministically selects up to 3 items per date seed and reshuffles on salt change', () => {
    const notes = [makeNote('n1', '笔记一'), makeNote('n2', '笔记二'), makeNote('n3', '笔记三')];
    const highlights = [makeHighlight('h1', '划线一'), makeHighlight('h2', '划线二')];
    const bookTitleById = new Map([
      ['b1', '人类简史'],
      ['b2', '三体'],
    ]);

    const runA = pickDailyReviewItems({
      notes,
      highlights,
      bookTitleById,
      dateKey: '2026-12-30',
      salt: 0,
    });
    const runB = pickDailyReviewItems({
      notes,
      highlights,
      bookTitleById,
      dateKey: '2026-12-30',
      salt: 0,
    });
    expect(runA).toHaveLength(3);
    expect(runA.map((i) => i.id)).toEqual(runB.map((i) => i.id));

    const runOtherSalt = pickDailyReviewItems({
      notes,
      highlights,
      bookTitleById,
      dateKey: '2026-12-30',
      salt: 7,
    });
    expect(runOtherSalt).toHaveLength(3);
    expect(new Set(runOtherSalt.map((i) => i.id)).size).toBe(3);
  });

  it('persists podcast new episode counts and enforces silent refresh cooldown', () => {
    savePodcastNewEpisodeCounts({ pod1: 3, pod2: 0 });
    expect(loadPodcastNewEpisodeCounts()).toEqual({ pod1: 3 });

    const now = 1_700_000_000_000;
    expect(shouldRunSilentPodcastRefresh(now, 60_000)).toBe(true);
    markSilentPodcastRefreshRan(now);
    expect(shouldRunSilentPodcastRefresh(now + 10_000, 60_000)).toBe(false);
    expect(shouldRunSilentPodcastRefresh(now + 65_000, 60_000)).toBe(true);
  });
});
