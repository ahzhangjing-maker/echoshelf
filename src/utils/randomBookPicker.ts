import type { Book } from '../types/book';

/**
 * Pick a random book for "I'm Feeling Lucky", prioritizing unfinished books
 * and avoiding the currently active book when alternatives exist.
 */
export function pickRandomBook(
  books: readonly Book[],
  excludeBookId?: string | null,
  randomFn: () => number = Math.random
): Book | null {
  if (books.length === 0) return null;
  const nonExcluded = excludeBookId ? books.filter((b) => b.id !== excludeBookId) : books;
  const pool = nonExcluded.length > 0 ? nonExcluded : books;
  const unfinished = pool.filter((b) => (b.progress?.percent ?? 0) < 98);
  const candidates = unfinished.length > 0 ? unfinished : pool;
  const idx = Math.floor(Math.max(0, Math.min(0.999999, randomFn())) * candidates.length);
  return candidates[idx] ?? candidates[0] ?? null;
}
