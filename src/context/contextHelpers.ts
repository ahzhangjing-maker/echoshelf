import type { Book, PlaybackMode } from '../types/book';

export function computeBookPercent(
  book: Book,
  chapterIndex: number,
  mode: PlaybackMode,
  positionSec: number,
  durationSec: number,
  sentenceIndex: number,
  totalSentences: number
): number {
  const count = book.chapters.length;
  if (count === 0) return 0;
  let chRatio = 0;
  if (mode === 'audio' && durationSec > 0) {
    chRatio = Math.min(1, Math.max(0, positionSec / durationSec));
  } else if (mode === 'tts' && totalSentences > 0) {
    chRatio = Math.min(1, Math.max(0, (sentenceIndex + 1) / totalSentences));
  }
  return Math.min(100, Math.round(((chapterIndex + chRatio) / count) * 100));
}

export function matchesShortcut(e: KeyboardEvent, binding: string): boolean {
  if (!binding) return false;
  if (binding === 'Space' || binding.startsWith('Arrow')) {
    return e.code === binding;
  }
  return e.key.toLowerCase() === binding.toLowerCase();
}
