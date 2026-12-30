import type { Book, BookmarkNote } from '../types/book';
import type { ReaderHighlight } from '../reader/readerPrefs';
import { formatTime } from './format';

function sanitizeYamlValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').replace(/"/g, '\\"').trim();
}

function sanitizeTag(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, '')
    .replace(/[\s/\\,.;:!?()[\]{}"'<>]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function escapeAnkiField(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/\n/g, '<br>')
    .trim();
}

/**
 * Export bookmarks & reading highlights into Obsidian-ready Markdown with YAML frontmatter
 * and `> [!quote]` callout blocks grouped by book.
 */
export function exportToObsidianMarkdown(params: {
  notes: ReadonlyArray<BookmarkNote>;
  highlights: ReadonlyArray<ReaderHighlight>;
  books: ReadonlyArray<Book>;
  exportedAt?: Date;
}): string {
  const { notes, highlights, books, exportedAt = new Date() } = params;
  const bookMap = new Map(books.map((b) => [b.id, b]));
  const totalItems = notes.length + highlights.length;

  const uniqueTags = new Set<string>(['echoshelf', 'reading-notes']);
  for (const n of notes) {
    if (n.tag) {
      const cleaned = sanitizeTag(n.tag);
      if (cleaned) uniqueTags.add(cleaned);
    }
  }

  const lines: string[] = [
    '---',
    'source: "EchoShelf"',
    `exported_at: "${exportedAt.toISOString()}"`,
    `total_items: ${totalItems}`,
    'tags:',
    ...Array.from(uniqueTags).map((t) => `  - ${t}`),
    '---',
    '',
    '# EchoShelf 听读笔记与划线',
    '',
  ];

  // Group all items by bookId
  const bookOrder: string[] = [];
  const notesByBook = new Map<string, BookmarkNote[]>();
  const highlightsByBook = new Map<string, ReaderHighlight[]>();

  const registerBook = (bookId: string) => {
    if (!bookOrder.includes(bookId)) bookOrder.push(bookId);
  };

  for (const n of notes) {
    registerBook(n.bookId);
    const list = notesByBook.get(n.bookId) ?? [];
    list.push(n);
    notesByBook.set(n.bookId, list);
  }
  for (const h of highlights) {
    registerBook(h.bookId);
    const list = highlightsByBook.get(h.bookId) ?? [];
    list.push(h);
    highlightsByBook.set(h.bookId, list);
  }

  for (const bookId of bookOrder) {
    const book = bookMap.get(bookId);
    const bookNotes = notesByBook.get(bookId) ?? [];
    const bookHighlights = highlightsByBook.get(bookId) ?? [];
    const title = book?.title ?? bookNotes[0]?.bookTitle ?? bookId;
    const author = book?.author ? ` — ${sanitizeYamlValue(book.author)}` : '';

    lines.push(`## 《${title}》${author}`, '');

    for (const n of bookNotes) {
      const loc = n.mode === 'audio' ? formatTime(n.positionSec) : `L${n.sentenceIndex + 1}`;
      const tagSuffix = n.tag && sanitizeTag(n.tag) ? ` #${sanitizeTag(n.tag)}` : '';
      lines.push(`> [!quote] ${n.chapterTitle} · ${loc}${tagSuffix}`);
      if (n.excerpt) {
        for (const l of n.excerpt.split('\n')) {
          lines.push(`> ${l}`);
        }
      }
      if (n.note) {
        lines.push('', n.note);
      }
      lines.push('');
    }

    for (const h of bookHighlights) {
      const chTitle = book?.chapters[h.chapterIndex]?.title ?? `Chapter ${h.chapterIndex + 1}`;
      lines.push(`> [!quote] ${chTitle} · #highlight/${h.color}`);
      for (const l of h.text.split('\n')) {
        lines.push(`> ${l}`);
      }
      if (h.note) {
        lines.push('', h.note);
      }
      lines.push('');
    }
  }

  return `${lines.join('\n').trim()}\n`;
}

/**
 * Export bookmarks & highlights into Anki-importable TSV (`Front\tBack\tTags`).
 */
export function exportToAnkiTsv(params: {
  notes: ReadonlyArray<BookmarkNote>;
  highlights: ReadonlyArray<ReaderHighlight>;
  books: ReadonlyArray<Book>;
}): string {
  const { notes, highlights, books } = params;
  const bookMap = new Map(books.map((b) => [b.id, b]));
  const rows: string[] = [];

  for (const n of notes) {
    const front = escapeAnkiField(n.excerpt || n.note);
    const backParts = [
      n.excerpt && n.note ? n.note : '',
      `《${n.bookTitle}》 · ${n.chapterTitle}`,
    ].filter(Boolean);
    const back = escapeAnkiField(backParts.join('\n'));
    const tags = ['echoshelf', sanitizeTag(n.bookTitle), n.tag ? sanitizeTag(n.tag) : '']
      .filter(Boolean)
      .join(' ');
    if (front) rows.push(`${front}\t${back}\t${tags}`);
  }

  for (const h of highlights) {
    const book = bookMap.get(h.bookId);
    const bookTitle = book?.title ?? h.bookId;
    const chTitle = book?.chapters[h.chapterIndex]?.title ?? `Chapter ${h.chapterIndex + 1}`;
    const front = escapeAnkiField(h.text);
    const backParts = [h.note ?? '', `《${bookTitle}》 · ${chTitle}`].filter(Boolean);
    const back = escapeAnkiField(backParts.join('\n'));
    const tags = ['echoshelf', 'highlight', sanitizeTag(bookTitle)].filter(Boolean).join(' ');
    if (front) rows.push(`${front}\t${back}\t${tags}`);
  }

  return rows.length > 0 ? `${rows.join('\n')}\n` : '';
}
