import { describe, expect, it } from 'vitest';
import type { Book, BookmarkNote } from '../types/book';
import {
  computeBookListeningMetrics,
  computeBookmarkPinPositions,
  computeChapterSkipBounds,
  computeSleepFadeVolume,
  computeSmartRewindTarget,
  SMART_REWIND_PAUSE_THRESHOLD_MS,
} from './audioPlaybackHelpers';

describe('audioPlaybackHelpers', () => {
  it('computes smart rewind only after extended pause (>= 5 min) and clamps to chapter start', () => {
    expect(
      computeSmartRewindTarget({
        pausedAtMs: 1000,
        nowMs: 1000 + SMART_REWIND_PAUSE_THRESHOLD_MS - 1,
        currentTimeSec: 60,
        chapterStartSec: 0,
        smartRewindSec: 15,
      })
    ).toEqual({ shouldRewind: false, targetSec: 60, rewoundBySec: 0 });

    expect(
      computeSmartRewindTarget({
        pausedAtMs: 1000,
        nowMs: 1000 + SMART_REWIND_PAUSE_THRESHOLD_MS,
        currentTimeSec: 60,
        chapterStartSec: 0,
        smartRewindSec: 15,
      })
    ).toEqual({ shouldRewind: true, targetSec: 45, rewoundBySec: 15 });

    // Clamped to chapterStartSec
    expect(
      computeSmartRewindTarget({
        pausedAtMs: 1000,
        nowMs: 1000 + SMART_REWIND_PAUSE_THRESHOLD_MS + 5000,
        currentTimeSec: 105,
        chapterStartSec: 100,
        smartRewindSec: 15,
      })
    ).toEqual({ shouldRewind: true, targetSec: 100, rewoundBySec: 5 });

    // Disabled when smartRewindSec is 0
    expect(
      computeSmartRewindTarget({
        pausedAtMs: 1000,
        nowMs: 1000 + SMART_REWIND_PAUSE_THRESHOLD_MS * 2,
        currentTimeSec: 60,
        chapterStartSec: 0,
        smartRewindSec: 0,
      })
    ).toEqual({ shouldRewind: false, targetSec: 60, rewoundBySec: 0 });
  });

  it('computes quadratic sleep fade-out volume curve', () => {
    expect(computeSleepFadeVolume({ baseVolume: 0.8, remainingSec: null, fadeOutSec: 30 })).toBe(0.8);
    expect(computeSleepFadeVolume({ baseVolume: 0.8, remainingSec: 45, fadeOutSec: 30 })).toBe(0.8);
    expect(computeSleepFadeVolume({ baseVolume: 0.8, remainingSec: 15, fadeOutSec: 30 })).toBeCloseTo(
      0.8 * 0.25,
      5
    );
    expect(computeSleepFadeVolume({ baseVolume: 0.8, remainingSec: 0, fadeOutSec: 30 })).toBe(0);
    expect(computeSleepFadeVolume({ baseVolume: 1.5, remainingSec: 30, fadeOutSec: 0 })).toBe(1);
  });

  it('computes intro/outro skip bounds and guards short chapters', () => {
    expect(
      computeChapterSkipBounds({
        chapterStartSec: 100,
        chapterDurationSec: 300,
        skipIntroSec: 15,
        skipOutroSec: 20,
      })
    ).toEqual({ effectiveStartSec: 115, outroTriggerSec: 380 });

    // Guard when intro + outro + 8 >= duration
    expect(
      computeChapterSkipBounds({
        chapterStartSec: 100,
        chapterDurationSec: 40,
        skipIntroSec: 20,
        skipOutroSec: 15,
      })
    ).toEqual({ effectiveStartSec: 100, outroTriggerSec: null });

    expect(
      computeChapterSkipBounds({
        chapterStartSec: 0,
        chapterDurationSec: 120,
        skipIntroSec: 10,
        skipOutroSec: 0,
      })
    ).toEqual({ effectiveStartSec: 10, outroTriggerSec: null });
  });

  it('computes audiobook listened/remaining durations and remote offline cache counts', () => {
    const sampleBook: Book = {
      id: 'ab-1',
      title: 'Test Audio',
      author: 'Author',
      description: '',
      language: 'zh-CN',
      tags: [],
      sourceKind: 'librivox',
      coverPalette: ['#111', '#222', '#333'],
      chapters: [
        { id: 'c1', index: 0, title: 'Ch 1', durationSec: 300, audioUrl: 'https://a/1.mp3', cachedAudioKey: 'cache:ab-1:c1' },
        { id: 'c2', index: 1, title: 'Ch 2', durationSec: 600, audioUrl: 'https://a/2.mp3' },
      ],
      totalDurationSec: 900,
      isFavorite: false,
      addedAt: 1000,
      progress: {
        chapterIndex: 1,
        positionSec: 150,
        sentenceIndex: 0,
        mode: 'audio',
        completedChapters: [0],
        percent: 50,
      },
    };

    expect(computeBookListeningMetrics(sampleBook)).toEqual({
      totalSec: 900,
      listenedSec: 450,
      remainingSec: 450,
      percent: 50,
      currentChapterIndex: 1,
      currentChapterTitle: 'Ch 2',
      remoteChaptersCount: 2,
      cachedChaptersCount: 1,
    });
  });

  it('computes sorted, edge-clamped scrubber bookmark pins for both audio and TTS timelines', () => {
    const notes: BookmarkNote[] = [
      {
        id: 'n-late',
        bookId: 'b1',
        bookTitle: 'Book',
        chapterIndex: 0,
        chapterTitle: 'Ch 1',
        mode: 'audio',
        positionSec: 250,
        sentenceIndex: 8,
        excerpt: 'Late excerpt',
        note: 'Late note',
        tag: '灵感',
        createdAt: 2,
      },
      {
        id: 'n-early',
        bookId: 'b1',
        bookTitle: 'Book',
        chapterIndex: 0,
        chapterTitle: 'Ch 1',
        mode: 'audio',
        positionSec: 0,
        sentenceIndex: 0,
        excerpt: 'Intro quote',
        note: '',
        createdAt: 1,
      },
      {
        id: 'n-other-ch',
        bookId: 'b1',
        bookTitle: 'Book',
        chapterIndex: 1,
        chapterTitle: 'Ch 2',
        mode: 'audio',
        positionSec: 50,
        sentenceIndex: 2,
        excerpt: 'Ignored',
        note: '',
        createdAt: 3,
      },
      {
        id: 'n-over',
        bookId: 'b1',
        bookTitle: 'Book',
        chapterIndex: 0,
        chapterTitle: 'Ch 1',
        mode: 'audio',
        positionSec: 999,
        sentenceIndex: 99,
        excerpt: 'Overflow clamped',
        note: '',
        createdAt: 4,
      },
    ];

    const audioPins = computeBookmarkPinPositions({
      notes,
      chapterIndex: 0,
      mode: 'audio',
      totalDurationSec: 500,
    });
    expect(audioPins.map((p) => p.id)).toEqual(['n-early', 'n-late', 'n-over']);
    expect(audioPins[0]).toMatchObject({ percent: 1, targetSec: 0, timeLabel: '00:00' });
    expect(audioPins[1]).toMatchObject({ percent: 50, targetSec: 250, timeLabel: '04:10', tag: '灵感' });
    expect(audioPins[2]).toMatchObject({ percent: 99, targetSec: 500, timeLabel: '08:20' });

    const ttsPins = computeBookmarkPinPositions({
      notes,
      chapterIndex: 0,
      mode: 'tts',
      totalDurationSec: 500,
      totalSentences: 11,
    });
    expect(ttsPins.map((p) => p.id)).toEqual(['n-early', 'n-late', 'n-over']);
    expect(ttsPins[0]).toMatchObject({ percent: 1, targetSentenceIndex: 0, timeLabel: '#1' });
    expect(ttsPins[1]).toMatchObject({ percent: 80, targetSentenceIndex: 8, timeLabel: '#9' });
    expect(ttsPins[2]).toMatchObject({ percent: 99, targetSentenceIndex: 10, timeLabel: '#11' });
  });
});
