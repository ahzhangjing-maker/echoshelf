import type { BookmarkNote } from '../types/book';
import type { ReaderHighlight } from '../reader/readerPrefs';

export interface DailyReviewItem {
  id: string;
  kind: 'note' | 'highlight';
  title: string;
  excerpt: string;
  noteText?: string;
  bookId: string;
  chapterIndex: number;
  positionSec?: number;
  paragraphIndex?: number;
  sourceNote?: BookmarkNote;
  sourceHighlight?: ReaderHighlight;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministically picks up to `limit` (default 3) historical notes & reader highlights
 * seeded by the current calendar date (`YYYY-MM-DD`) and an optional shuffle salt.
 */
export function pickDailyReviewItems(params: {
  notes: BookmarkNote[];
  highlights: ReaderHighlight[];
  bookTitleById: Map<string, string>;
  dateKey: string;
  salt?: number;
  limit?: number;
}): DailyReviewItem[] {
  const { notes, highlights, bookTitleById, dateKey, salt = 0, limit = 3 } = params;
  const pool: DailyReviewItem[] = [];

  for (const n of notes) {
    const excerpt = (n.excerpt || n.note || '').trim();
    if (!excerpt) continue;
    pool.push({
      id: `note:${n.id}`,
      kind: 'note',
      title: `${n.bookTitle} · ${n.chapterTitle}`,
      excerpt,
      noteText: n.excerpt && n.note ? n.note : undefined,
      bookId: n.bookId,
      chapterIndex: n.chapterIndex,
      positionSec: n.mode === 'audio' ? n.positionSec : undefined,
      sourceNote: n,
    });
  }

  for (const hl of highlights) {
    const excerpt = (hl.text || hl.note || '').trim();
    if (!excerpt) continue;
    const bookTitle = bookTitleById.get(hl.bookId) || hl.bookId;
    pool.push({
      id: `hl:${hl.id}`,
      kind: 'highlight',
      title: bookTitle,
      excerpt,
      noteText: hl.note?.trim() || undefined,
      bookId: hl.bookId,
      chapterIndex: hl.chapterIndex,
      paragraphIndex: hl.paragraphIndex,
      sourceHighlight: hl,
    });
  }

  if (pool.length <= limit) return pool;

  const rng = mulberry32(hashSeed(`${dateKey}::${salt}`));
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, limit);
}
