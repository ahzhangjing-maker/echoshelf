import { describe, expect, it } from 'vitest';
import type { Book, BookmarkNote, PronunciationRule } from '../types/book';
import type { ReaderHighlight } from '../reader/readerPrefs';
import {
  buildSingleBookBundle,
  parseSingleBookBundle,
  SINGLE_BOOK_BUNDLE_SCHEMA,
} from './singleBookBundle';

const sampleBook: Book = {
  id: 'book-portable-1',
  title: '便携书测试',
  author: '作者',
  description: '',
  language: 'zh-CN',
  tags: ['测试'],
  sourceKind: 'local-txt',
  coverPalette: ['#111', '#222', '#333'],
  chapters: [{ id: 'ch-1', index: 0, title: '第一章', cachedAudioKey: 'cache:book-portable-1:ch-1' }],
  totalDurationSec: 120,
  isFavorite: true,
  addedAt: 100,
  progress: {
    chapterIndex: 0,
    positionSec: 30,
    sentenceIndex: 2,
    mode: 'tts',
    completedChapters: [],
    percent: 25,
  },
};

describe('singleBookBundle (.echoshelf.json)', () => {
  it('round-trips a single book with scoped notes, highlights, texts, and pronunciation rules', () => {
    const notes: BookmarkNote[] = [
      {
        id: 'n1',
        bookId: 'book-portable-1',
        bookTitle: '便携书测试',
        chapterIndex: 0,
        chapterTitle: '第一章',
        positionSec: 10,
        sentenceIndex: 1,
        mode: 'tts',
        excerpt: '摘录',
        note: '批注',
        createdAt: 1,
      },
      {
        id: 'n2',
        bookId: 'other-book',
        bookTitle: '其他书',
        chapterIndex: 0,
        chapterTitle: '第一章',
        positionSec: 0,
        sentenceIndex: 0,
        mode: 'tts',
        excerpt: '不应包含',
        note: '',
        createdAt: 2,
      },
    ];
    const highlights: ReaderHighlight[] = [
      {
        id: 'h1',
        bookId: 'book-portable-1',
        chapterIndex: 0,
        paragraphIndex: 0,
        text: '划线原文',
        color: 'yellow',
        createdAt: 1,
      },
    ];
    const rules: PronunciationRule[] = [
      { id: 'r1', pattern: '重生', replacement: '虫生', isRegex: false, scope: 'book-portable-1', enabled: true },
      { id: 'r2', pattern: 'SQL', replacement: 'sequel', isRegex: false, scope: 'global', enabled: true },
    ];

    const bundle = buildSingleBookBundle({
      book: sampleBook,
      chapterTexts: { 'ch-1': '第一章完整正文内容。' },
      notes,
      highlights,
      pronunciationRules: rules,
    });

    expect(bundle.schema).toBe(SINGLE_BOOK_BUNDLE_SCHEMA);
    expect(bundle.book.chapters[0].cachedAudioKey).toBeUndefined();
    expect(bundle.notes).toHaveLength(1);
    expect(bundle.highlights).toHaveLength(1);
    expect(bundle.pronunciationRules).toHaveLength(1);

    const parsed = parseSingleBookBundle(JSON.stringify(bundle));
    expect(parsed.book.title).toBe('便携书测试');
    expect(parsed.chapterTexts['ch-1']).toBe('第一章完整正文内容。');
  });

  it('rejects malformed or wrong-schema JSON', () => {
    expect(() => parseSingleBookBundle('{bad json')).toThrow();
    expect(() => parseSingleBookBundle(JSON.stringify({ schema: 'other' }))).toThrow();
  });
});
