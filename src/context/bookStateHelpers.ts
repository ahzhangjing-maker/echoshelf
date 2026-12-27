import type { Book, BookChapter } from '../types/book';
import { estimateTextDurationSec } from '../utils/format';

/**
 * Pure book & chapter mutation helpers extracted from EchoShelfContext.
 * Stable `chapter.id` is used to remap progress / completed markers across
 * chapter deletion, merge and reorder.
 */

/**
 * Map an old chapter index to its new index after an edit.
 * - If the chapter at `oldIndex` still exists (matched by id) -> its new index.
 * - If it was deleted/merged -> nearest surviving chapter by original position
 *   (prefer the closest chapter before it, otherwise the first survivor).
 */
export function mapChapterIndexAfterEdit(
  oldChapters: BookChapter[],
  newChapters: BookChapter[],
  oldIndex: number
): number {
  if (newChapters.length === 0) return 0;
  const oldId = oldChapters[oldIndex]?.id;
  if (oldId !== undefined) {
    const byId = newChapters.findIndex((ch) => ch.id === oldId);
    if (byId >= 0) return byId;
  }

  const newIndexById = new Map(newChapters.map((ch, i) => [ch.id, i]));
  let bestNew = -1;
  let bestOld = -1;
  for (let i = 0; i < oldChapters.length; i++) {
    const ni = newIndexById.get(oldChapters[i].id);
    if (ni === undefined) continue;
    if (i <= oldIndex && i > bestOld) {
      bestOld = i;
      bestNew = ni;
    }
  }
  if (bestNew >= 0) return bestNew;

  const firstSurviving = newChapters.findIndex((ch) =>
    oldChapters.some((oldCh) => oldCh.id === ch.id)
  );
  return firstSurviving >= 0 ? firstSurviving : 0;
}

/** True when the playable content of a chapter changed (text/audio/bounds/duration). */
export function chapterPlaybackContentChanged(
  prev: BookChapter | undefined,
  next: BookChapter | undefined
): boolean {
  if (!prev || !next) return prev !== next;
  if (prev.id !== next.id) return true;
  return (
    prev.audioUrl !== next.audioUrl ||
    prev.localBlobKey !== next.localBlobKey ||
    prev.cachedAudioKey !== next.cachedAudioKey ||
    prev.localFilePath !== next.localFilePath ||
    prev.textContent !== next.textContent ||
    Boolean(prev.hasStoredText) !== Boolean(next.hasStoredText) ||
    prev.startSec !== next.startSec ||
    prev.endSec !== next.endSec ||
    prev.durationSec !== next.durationSec
  );
}

export function applyBookChapterEdits(
  book: Book,
  updater: (chapters: BookChapter[]) => BookChapter[],
  extra?: Partial<Pick<Book, 'totalDurationSec' | 'sourceKind'>>
): Book {
  const oldChapters = book.chapters;
  const rawNext = updater(oldChapters);
  // Never allow reducing a book to 0 chapters
  const safeChapters = rawNext.length > 0 ? rawNext : oldChapters;
  const reindexed = safeChapters.map((ch, idx) => ({ ...ch, index: idx }));

  const newIndexById = new Map(reindexed.map((ch, i) => [ch.id, i]));
  const oldActiveId = oldChapters[book.progress.chapterIndex]?.id;
  const activeSurvived =
    oldActiveId !== undefined && newIndexById.has(oldActiveId);
  const nextChapterIndex = activeSurvived
    ? (newIndexById.get(oldActiveId as string) as number)
    : mapChapterIndexAfterEdit(oldChapters, reindexed, book.progress.chapterIndex);

  // Remap completed markers by stable chapter id (not by clamping old indexes).
  const completed = new Set<number>();
  for (const oldIdx of book.progress.completedChapters) {
    const ch = oldChapters[oldIdx];
    if (!ch) continue;
    const ni = newIndexById.get(ch.id);
    if (ni !== undefined) completed.add(ni);
  }
  const completedChapters = Array.from(completed).sort((a, b) => a - b);

  const count = reindexed.length;
  const completedPct = count > 0 ? Math.round((completedChapters.length / count) * 100) : 0;
  let nextPercent: number;
  if (count > 0 && completedChapters.length >= count) {
    nextPercent = 100;
  } else if (completedChapters.length === 0 && book.progress.percent > 0) {
    nextPercent = Math.min(Math.max(book.progress.percent, completedPct), 99);
  } else {
    nextPercent = completedPct;
  }

  const totalDurationSec =
    extra?.totalDurationSec ??
    reindexed.reduce((sum, ch) => sum + (ch.durationSec ?? 0), 0);

  return {
    ...book,
    ...extra,
    chapters: reindexed,
    totalDurationSec,
    updatedAt: Date.now(),
    progress: {
      ...book.progress,
      chapterIndex: count > 0 ? Math.min(Math.max(0, nextChapterIndex), count - 1) : 0,
      // Position/sentence belong to the old active chapter; reset if it disappeared.
      positionSec: activeSurvived ? book.progress.positionSec : 0,
      sentenceIndex: activeSurvived ? book.progress.sentenceIndex : 0,
      completedChapters,
      percent: nextPercent,
    },
  };
}

export function renameBookChapter(
  chapters: BookChapter[],
  index: number,
  nextTitle: string
): BookChapter[] {
  const clean = nextTitle.trim();
  if (!clean || index < 0 || index >= chapters.length) return chapters;
  return chapters.map((ch, i) => (i === index ? { ...ch, title: clean } : ch));
}

export function moveBookChapter(
  chapters: BookChapter[],
  index: number,
  direction: 'up' | 'down'
): BookChapter[] {
  const target = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || index >= chapters.length || target < 0 || target >= chapters.length) {
    return chapters;
  }
  const copy = [...chapters];
  const [moved] = copy.splice(index, 1);
  copy.splice(target, 0, moved);
  return copy.map((ch, i) => ({ ...ch, index: i }));
}

export function deleteBookChapter(chapters: BookChapter[], index: number): BookChapter[] {
  if (chapters.length <= 1 || index < 0 || index >= chapters.length) return chapters;
  return chapters.filter((_, i) => i !== index).map((ch, i) => ({ ...ch, index: i }));
}

export function mergeBookChapterWithNext(
  chapters: BookChapter[],
  index: number,
  lang = 'zh-CN'
): BookChapter[] {
  if (index < 0 || index >= chapters.length - 1) return chapters;
  const cur = chapters[index];
  const next = chapters[index + 1];
  const mergedText = [cur.textContent?.trim(), next.textContent?.trim()]
    .filter(Boolean)
    .join('\n\n');
  const mergedDuration =
    mergedText && !cur.audioUrl && !cur.localBlobKey && !cur.localFilePath
      ? estimateTextDurationSec(mergedText, lang)
      : (cur.durationSec ?? 0) + (next.durationSec ?? 0);

  const merged: BookChapter = {
    ...cur,
    durationSec: mergedDuration,
    endSec: next.endSec ?? cur.endSec,
    textContent: mergedText || cur.textContent,
    hasStoredText: mergedText ? false : cur.hasStoredText,
  };

  const out = [...chapters.slice(0, index), merged, ...chapters.slice(index + 2)];
  return out.map((ch, i) => ({ ...ch, index: i }));
}
