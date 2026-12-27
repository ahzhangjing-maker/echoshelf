import type { Book, BookChapter } from '../types/book';
import { estimateTextDurationSec } from '../utils/format';

/**
 * Pure book & chapter mutation helpers extracted from EchoShelfContext.
 * Guarantees chapter index continuity and safe progress clamping on chapter deletion/merge/reorder.
 */
export function applyBookChapterEdits(
  book: Book,
  updater: (chapters: BookChapter[]) => BookChapter[],
  extra?: Partial<Pick<Book, 'totalDurationSec' | 'sourceKind'>>
): Book {
  const rawNext = updater(book.chapters);
  // Never allow reducing a book to 0 chapters
  const safeChapters = rawNext.length > 0 ? rawNext : book.chapters;
  const reindexed = safeChapters.map((ch, idx) => ({ ...ch, index: idx }));
  const totalDurationSec =
    extra?.totalDurationSec ??
    reindexed.reduce((sum, ch) => sum + (ch.durationSec ?? 0), 0);

  const clampedChapterIndex = Math.min(
    Math.max(0, book.progress.chapterIndex),
    reindexed.length - 1
  );
  const validCompleted = book.progress.completedChapters.filter(
    (idx) => idx >= 0 && idx < reindexed.length
  );
  const nextPercent =
    reindexed.length > 0
      ? Math.min(100, Math.round((validCompleted.length / reindexed.length) * 100))
      : 0;

  return {
    ...book,
    ...extra,
    chapters: reindexed,
    totalDurationSec,
    progress: {
      ...book.progress,
      chapterIndex: clampedChapterIndex,
      completedChapters: validCompleted,
      percent: Math.max(book.progress.percent > 0 && validCompleted.length === 0 ? Math.min(book.progress.percent, 99) : nextPercent, nextPercent),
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
