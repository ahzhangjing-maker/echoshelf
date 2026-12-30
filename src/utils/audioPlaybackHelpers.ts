/**
 * Pure, deterministic playback ergonomics helpers:
 * - Smart Rewind after extended pause (>= 5 min)
 * - Sleep Timer smooth volume fade-out curve
 * - Per-book Intro / Outro skip boundary calculations
 * - Book listening duration / remaining time / offline cache metrics
 * - Scrubber timestamp bookmark pin position & jump calculations
 */
import type { Book, BookChapter, BookmarkNote, PlaybackMode } from '../types/book';
import { formatTime } from './format';

export const SMART_REWIND_PAUSE_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes

export function computeSmartRewindTarget(params: {
  pausedAtMs: number | null;
  nowMs: number;
  currentTimeSec: number;
  chapterStartSec: number;
  smartRewindSec: number;
}): { shouldRewind: boolean; targetSec: number; rewoundBySec: number } {
  const { pausedAtMs, nowMs, currentTimeSec, chapterStartSec, smartRewindSec } = params;
  if (!pausedAtMs || smartRewindSec <= 0) {
    return { shouldRewind: false, targetSec: currentTimeSec, rewoundBySec: 0 };
  }
  const elapsedMs = nowMs - pausedAtMs;
  if (elapsedMs < SMART_REWIND_PAUSE_THRESHOLD_MS) {
    return { shouldRewind: false, targetSec: currentTimeSec, rewoundBySec: 0 };
  }
  const targetSec = Math.max(chapterStartSec, currentTimeSec - smartRewindSec);
  const rewoundBySec = Math.max(0, Math.round(currentTimeSec - targetSec));
  return {
    shouldRewind: rewoundBySec >= 1,
    targetSec,
    rewoundBySec,
  };
}

/**
 * Computes smoothly faded output volume during the final `fadeOutSec` of a timed sleep timer.
 * Uses a gentle ease-out quadratic curve for natural human loudness perception.
 */
export function computeSleepFadeVolume(params: {
  baseVolume: number;
  remainingSec: number | null;
  fadeOutSec: number;
}): number {
  const base = Math.max(0, Math.min(1, params.baseVolume));
  if (params.remainingSec === null || params.fadeOutSec <= 0) return base;
  if (params.remainingSec >= params.fadeOutSec) return base;
  if (params.remainingSec <= 0) return 0;
  const ratio = params.remainingSec / params.fadeOutSec;
  // Quadratic loudness taper sounds smoother to human ears than linear ramp
  return Math.max(0, Math.min(base, base * ratio * ratio));
}

/**
 * Computes effective start position and early-outro trigger timestamp for an audio chapter.
 * Guards against skipping an entire short chapter if skipIntro + skipOutro exceeds chapter length.
 */
export function computeChapterSkipBounds(params: {
  chapterStartSec: number;
  chapterDurationSec: number;
  skipIntroSec?: number;
  skipOutroSec?: number;
}): { effectiveStartSec: number; outroTriggerSec: number | null } {
  const start = Math.max(0, params.chapterStartSec);
  const dur = Math.max(0, params.chapterDurationSec);
  const intro = Math.max(0, params.skipIntroSec ?? 0);
  const outro = Math.max(0, params.skipOutroSec ?? 0);

  if (dur <= 0 || intro + outro + 8 >= dur) {
    return { effectiveStartSec: start, outroTriggerSec: null };
  }

  return {
    effectiveStartSec: start + intro,
    outroTriggerSec: outro > 0 ? start + dur - outro : null,
  };
}

export function isRemoteAudioChapter(chapter: BookChapter): boolean {
  return Boolean(
    chapter.audioUrl &&
      /^https?:\/\//i.test(chapter.audioUrl.trim()) &&
      !chapter.localBlobKey &&
      !chapter.localFilePath
  );
}

export interface BookListeningMetrics {
  totalSec: number;
  listenedSec: number;
  remainingSec: number;
  percent: number;
  currentChapterIndex: number;
  currentChapterTitle: string;
  remoteChaptersCount: number;
  cachedChaptersCount: number;
}

/**
 * Computes listened/remaining duration, normalized percent, and offline chapter cache counts
 * for audiobook Hero cards and list items.
 */
export function computeBookListeningMetrics(book: Book): BookListeningMetrics {
  const chapters = book.chapters ?? [];
  const chapterCount = chapters.length;
  const safeChapterIndex = Math.max(
    0,
    Math.min(book.progress.chapterIndex ?? 0, Math.max(0, chapterCount - 1))
  );
  const currentChapter = chapters[safeChapterIndex];

  const sumChapterDur = chapters.reduce(
    (sum, ch) => sum + (typeof ch.durationSec === 'number' && ch.durationSec > 0 ? ch.durationSec : 0),
    0
  );
  const totalSec = Math.max(
    0,
    Math.round(book.totalDurationSec > 0 ? book.totalDurationSec : sumChapterDur)
  );

  let listenedSec = 0;
  if (totalSec > 0) {
    if (book.progress.percent >= 100) {
      listenedSec = totalSec;
    } else if (sumChapterDur > 0 && book.progress.mode === 'audio') {
      let beforeSec = 0;
      for (let i = 0; i < safeChapterIndex; i++) {
        beforeSec += Math.max(0, chapters[i]?.durationSec ?? 0);
      }
      const curChDur = Math.max(0, currentChapter?.durationSec ?? 0);
      const curPos = Math.max(0, book.progress.positionSec ?? 0);
      const clampedPos = curChDur > 0 ? Math.min(curChDur, curPos) : curPos;
      listenedSec = Math.round(beforeSec + clampedPos);
      if (listenedSec === 0 && book.progress.percent > 0) {
        listenedSec = Math.round((book.progress.percent / 100) * totalSec);
      }
    } else {
      listenedSec = Math.round((Math.max(0, Math.min(100, book.progress.percent)) / 100) * totalSec);
    }
    listenedSec = Math.max(0, Math.min(totalSec, listenedSec));
  }

  const remainingSec = Math.max(0, totalSec - listenedSec);
  const percent =
    book.progress.percent > 0
      ? Math.max(0, Math.min(100, Math.round(book.progress.percent)))
      : totalSec > 0 && listenedSec > 0
        ? Math.max(0, Math.min(100, Math.round((listenedSec / totalSec) * 100)))
        : 0;

  let remoteChaptersCount = 0;
  let cachedChaptersCount = 0;
  for (const ch of chapters) {
    if (isRemoteAudioChapter(ch)) {
      remoteChaptersCount += 1;
      if (ch.cachedAudioKey) cachedChaptersCount += 1;
    }
  }

  return {
    totalSec,
    listenedSec,
    remainingSec,
    percent,
    currentChapterIndex: safeChapterIndex,
    currentChapterTitle: currentChapter?.title ?? '',
    remoteChaptersCount,
    cachedChaptersCount,
  };
}

export interface BookmarkPinMarker {
  id: string;
  /** Track left percentage in [1, 99] so pins never clip past scrubber edges */
  percent: number;
  /** Clamped target timestamp in seconds (audio mode) */
  targetSec: number;
  /** Clamped target sentence index (TTS mode) */
  targetSentenceIndex: number;
  timeLabel: string;
  excerpt: string;
  note: string;
  tag?: string;
}

/**
 * Projects a book's BookmarkNotes for the active chapter onto clickable scrubber pin coordinates.
 * Works deterministically for both audio timeline (seconds) and TTS timeline (sentence indices).
 */
export function computeBookmarkPinPositions(params: {
  notes: ReadonlyArray<BookmarkNote>;
  chapterIndex: number;
  mode: PlaybackMode;
  totalDurationSec: number;
  totalSentences?: number;
  maxPins?: number;
}): BookmarkPinMarker[] {
  const {
    notes,
    chapterIndex,
    mode,
    totalDurationSec,
    totalSentences = 0,
    maxPins = 24,
  } = params;

  if (mode === 'audio' && (!Number.isFinite(totalDurationSec) || totalDurationSec <= 0)) {
    return [];
  }
  if (mode === 'tts' && totalSentences <= 1) {
    return [];
  }

  const maxDur = Math.max(1, totalDurationSec);
  const maxSentIdx = Math.max(1, totalSentences - 1);

  return notes
    .filter((n) => {
      if (n.chapterIndex !== chapterIndex) return false;
      if (mode === 'audio') return Number.isFinite(n.positionSec) && n.positionSec >= 0;
      return Number.isFinite(n.sentenceIndex) && n.sentenceIndex >= 0;
    })
    .slice()
    .sort((a, b) =>
      mode === 'audio' ? a.positionSec - b.positionSec : a.sentenceIndex - b.sentenceIndex
    )
    .slice(0, maxPins)
    .map((n) => {
      const targetSec = Math.max(0, Math.min(maxDur, n.positionSec));
      const targetSentenceIndex = Math.max(0, Math.min(maxSentIdx, Math.round(n.sentenceIndex)));
      const rawPct =
        mode === 'audio'
          ? (targetSec / maxDur) * 100
          : (targetSentenceIndex / maxSentIdx) * 100;
      const percent = Math.min(99, Math.max(1, Math.round(rawPct * 100) / 100));
      return {
        id: n.id,
        percent,
        targetSec,
        targetSentenceIndex,
        timeLabel: mode === 'audio' ? formatTime(targetSec) : `#${targetSentenceIndex + 1}`,
        excerpt: (n.excerpt || '').trim(),
        note: (n.note || '').trim(),
        tag: n.tag,
      };
    });
}
