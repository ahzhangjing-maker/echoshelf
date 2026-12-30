import type { Book, BookmarkNote, PronunciationRule } from '../types/book';
import type { ReaderHighlight } from '../reader/readerPrefs';

export const SINGLE_BOOK_BUNDLE_SCHEMA = 'echoshelf-book-bundle-v1';

export interface SingleBookBundlePayload {
  schema: typeof SINGLE_BOOK_BUNDLE_SCHEMA;
  exportedAt: string;
  book: Book;
  chapterTexts: Record<string, string>;
  notes: BookmarkNote[];
  highlights: ReaderHighlight[];
  pronunciationRules: PronunciationRule[];
}

/**
 * Package a single book's metadata, chapter texts, bookmarks, highlights, and book-scoped
 * pronunciation rules into a portable `.echoshelf.json` bundle (zero credentials included).
 */
export function buildSingleBookBundle(params: {
  book: Book;
  chapterTexts: Record<string, string>;
  notes: ReadonlyArray<BookmarkNote>;
  highlights: ReadonlyArray<ReaderHighlight>;
  pronunciationRules: ReadonlyArray<PronunciationRule>;
  exportedAt?: Date;
}): SingleBookBundlePayload {
  const { book, chapterTexts, notes, highlights, pronunciationRules, exportedAt = new Date() } =
    params;

  // Strip transient local-only blob pointers when exporting text-portable bundle
  const sanitizedBook: Book = {
    ...book,
    chapters: book.chapters.map((ch) => ({
      ...ch,
      cachedAudioKey: undefined,
    })),
  };

  return {
    schema: SINGLE_BOOK_BUNDLE_SCHEMA,
    exportedAt: exportedAt.toISOString(),
    book: sanitizedBook,
    chapterTexts: { ...chapterTexts },
    notes: notes.filter((n) => n.bookId === book.id),
    highlights: highlights.filter((h) => h.bookId === book.id),
    pronunciationRules: pronunciationRules.filter((r) => r.scope === book.id),
  };
}

/**
 * Validate and parse a `.echoshelf.json` single-book bundle.
 */
export function parseSingleBookBundle(rawJson: string): SingleBookBundlePayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('无效的单书迁移包 JSON 格式');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('单书迁移包内容为空');
  }
  const obj = parsed as Partial<SingleBookBundlePayload>;
  if (obj.schema !== SINGLE_BOOK_BUNDLE_SCHEMA) {
    throw new Error('不是有效的 EchoShelf 单书迁移包 (.echoshelf.json)');
  }
  if (
    !obj.book ||
    typeof obj.book.id !== 'string' ||
    typeof obj.book.title !== 'string' ||
    !Array.isArray(obj.book.chapters)
  ) {
    throw new Error('单书迁移包缺少有效的书籍元数据或章节列表');
  }
  return {
    schema: SINGLE_BOOK_BUNDLE_SCHEMA,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    book: obj.book,
    chapterTexts:
      obj.chapterTexts && typeof obj.chapterTexts === 'object' ? obj.chapterTexts : {},
    notes: Array.isArray(obj.notes) ? obj.notes : [],
    highlights: Array.isArray(obj.highlights) ? obj.highlights : [],
    pronunciationRules: Array.isArray(obj.pronunciationRules) ? obj.pronunciationRules : [],
  };
}
