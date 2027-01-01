import { beforeEach, describe, expect, it } from 'vitest';
import type { Book } from '../types/book';
import {
  clampReaderFontSize,
  clampReaderLineHeight,
  computeCharsPerPage,
  consumePendingCompanionPrompt,
  consumePendingReaderJump,
  DAILY_GOAL_MINUTES_KEY,
  estimateReadingMinutes,
  exportAllHighlightsToMarkdown,
  exportHighlightsToMarkdown,
  exportHighlightsToObsidianMarkdown,
  exportReaderBackupSlice,
  findSpokenParagraphIndex,
  hasReadableText,
  loadAllHighlights,
  loadBookHighlights,
  loadDailyGoalMinutes,
  loadReaderPosition,
  loadReaderPrefs,
  locateQuoteParagraphIndex,
  paginateParagraphs,
  READER_HIGHLIGHTS_KEY,
  READER_POSITIONS_KEY,
  READER_PREFS_KEY,
  removeParagraphHighlight,
  restoreReaderBackupSlice,
  saveReaderPosition,
  saveReaderPrefs,
  setPendingCompanionPrompt,
  setPendingReaderJump,
  splitChapterParagraphs,
  updateHighlightNote,
  upsertParagraphHighlight,
  type ReaderBackupSlice,
  type ReaderHighlight,
} from './readerPrefs';
import { restoreBookSpeedMap, saveBookSpeed, loadBookSpeedMap } from '../context/bookSpeedHelpers';
import {
  createLibraryBackup,
  DEFAULT_SETTINGS,
  loadLyricsOffsetsForBackup,
  parseLibraryBackup,
  restoreLyricsOffsetsFromBackup,
} from '../storage/libraryStore';

describe('readerPrefs helpers', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    };
    Object.defineProperty(globalThis, 'window', { configurable: true, value: globalThis });
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: mockStorage });
  });

  it('splits chapter text into clean non-empty paragraphs', () => {
    const raw = '  第一段正文。\r\n\r\n  第二段   带多余空格。\n\n\n第三段。  ';
    expect(splitChapterParagraphs(raw)).toEqual([
      '第一段正文。',
      '第二段 带多余空格。',
      '第三段。',
    ]);
    expect(splitChapterParagraphs('   \n\n  ')).toEqual([]);
  });

  it('locates exact or fuzzy paragraph index for AI companion citations', () => {
    const chapter = '第一章开篇。\n\n中间段落讲述了主角在星际舰队中的抉择。\n\n尾声留白。';
    expect(locateQuoteParagraphIndex(chapter, '主角在星际舰队中的抉择')).toBe(1);
    expect(locateQuoteParagraphIndex(chapter, '尾声 留白')).toBe(2);
    expect(locateQuoteParagraphIndex(chapter, '不存在的句子')).toBe(0);
  });

  it('estimates reading minutes for both CJK and English text', () => {
    expect(estimateReadingMinutes('')).toBe(0);
    expect(estimateReadingMinutes('短句测试')).toBe(1);
    const zhLong = '读书让人静心。'.repeat(150);
    expect(estimateReadingMinutes(zhLong)).toBeGreaterThanOrEqual(2);
    const enLong = 'reading books expands the mind '.repeat(110);
    expect(estimateReadingMinutes(enLong)).toBeGreaterThanOrEqual(2);
  });

  it('clamps font size and line height safely', () => {
    expect(clampReaderFontSize(10)).toBe(14);
    expect(clampReaderFontSize(40)).toBe(28);
    expect(clampReaderFontSize(Number.NaN)).toBe(18);
    expect(clampReaderLineHeight(1.0)).toBe(1.4);
    expect(clampReaderLineHeight(3.0)).toBe(2.3);
  });

  it('paginates paragraphs cleanly without dropping or duplicating entries', () => {
    const paras = Array.from({ length: 12 }, (_, i) => `第${i + 1}段内容：${'读书思考'.repeat(25)}`);
    const pages = paginateParagraphs(paras, 320);
    expect(pages.length).toBeGreaterThan(2);
    const flattened = pages.flatMap((p) => p.items.map((item) => item.idx));
    expect(flattened).toEqual(Array.from({ length: 12 }, (_, i) => i));
    expect(computeCharsPerPage(24, 'narrow')).toBeLessThan(computeCharsPerPage(16, 'wide'));
  });

  it('detects whether a book has readable chapter text', () => {
    const audioOnly = {
      id: 'b1',
      chapters: [{ id: 'c1', title: 'Ch 1', audioUrl: 'https://example.com/1.mp3' }],
    } as unknown as Book;
    const textInline = {
      id: 'b2',
      chapters: [{ id: 'c1', title: 'Ch 1', textContent: 'Hello world' }],
    } as unknown as Book;
    const textStored = {
      id: 'b3',
      chapters: [{ id: 'c1', title: 'Ch 1', hasStoredText: true }],
    } as unknown as Book;

    expect(hasReadableText(audioOnly)).toBe(false);
    expect(hasReadableText(textInline)).toBe(true);
    expect(hasReadableText(textStored)).toBe(true);
    expect(hasReadableText(null)).toBe(false);
  });

  it('attaches and preserves highlight notes across color changes and exports Markdown', () => {
    // Adding a note to an unhighlighted paragraph auto-creates a yellow highlight
    const list1 = updateHighlightNote({
      bookId: 'book-1',
      chapterIndex: 0,
      paragraphIndex: 2,
      note: '核心论点',
      fallbackText: '读书是最好的投资。',
    });
    expect(list1).toHaveLength(1);
    expect(list1[0].color).toBe('yellow');
    expect(list1[0].note).toBe('核心论点');

    // Changing highlight color preserves the attached note
    const list2 = upsertParagraphHighlight({
      bookId: 'book-1',
      chapterIndex: 0,
      paragraphIndex: 2,
      text: '读书是最好的投资。',
      color: 'green',
    });
    expect(list2[0].color).toBe('green');
    expect(list2[0].note).toBe('核心论点');

    const mockBook = {
      title: '测试书',
      author: '作者甲',
      chapters: [{ id: 'c1', title: '第一章 开篇' }],
    } as unknown as Book;
    const mdZh = exportHighlightsToMarkdown(mockBook, list2, 'zh');
    expect(mdZh).toContain('# 《测试书》');
    expect(mdZh).toContain('## 第一章 开篇');
    expect(mdZh).toContain('> 读书是最好的投资。');
    expect(mdZh).toContain('核心论点');

    const mdEn = exportHighlightsToMarkdown(mockBook, list2, 'en');
    expect(mdEn).toContain('# 测试书 — Reading Highlights & Notes');
    expect(mdEn).toContain('**Note** (Green): 核心论点');
  });

  it('backs up and restores reader state, book speeds, and lyrics offsets in EchoShelfBackupPayload', () => {
    saveReaderPrefs({
      theme: 'night',
      fontFamily: 'sans',
      fontSize: 22,
      lineHeight: 2.1,
      width: 'wide',
      viewMode: 'paged',
    });
    saveReaderPosition('book-1', 3, 0.45);
    upsertParagraphHighlight({
      bookId: 'book-1',
      chapterIndex: 1,
      paragraphIndex: 0,
      text: '保留金句',
      color: 'blue',
      note: '跨设备同步测试',
    });
    saveBookSpeed('book-1', { playbackRate: 1.5, ttsRate: 1.25 });
    localStorage.setItem('echoshelf_music_lyrics_offsets_v1', JSON.stringify({ 'tr-1': 1.5 }));

    const payload = createLibraryBackup({
      books: [],
      notes: [],
      dailyStats: [],
      history: [],
      settings: DEFAULT_SETTINGS,
    });
    const roundTripped = parseLibraryBackup(JSON.stringify(payload));
    expect(roundTripped.readerState?.prefs?.theme).toBe('night');
    expect(roundTripped.readerState?.positions?.['book-1']?.chapterIndex).toBe(3);
    expect(roundTripped.readerState?.highlights?.['book-1']?.[0]?.note).toBe('跨设备同步测试');
    expect(roundTripped.bookSpeeds?.['book-1']).toEqual({ playbackRate: 1.5, ttsRate: 1.25 });
    expect(roundTripped.lyricsOffsets?.['tr-1']).toBe(1.5);

    // Wipe localStorage and restore via replace
    localStorage.clear();
    restoreReaderBackupSlice(roundTripped.readerState, 'replace');
    restoreBookSpeedMap(roundTripped.bookSpeeds, 'replace');
    restoreLyricsOffsetsFromBackup(roundTripped.lyricsOffsets, 'replace');

    expect(loadReaderPrefs().theme).toBe('night');
    expect(loadReaderPosition('book-1')?.chapterIndex).toBe(3);
    expect(loadBookHighlights('book-1')[0]?.note).toBe('跨设备同步测试');
    expect(loadBookSpeedMap()['book-1']).toEqual({ playbackRate: 1.5, ttsRate: 1.25 });
    expect(loadLyricsOffsetsForBackup()['tr-1']).toBe(1.5);

    // Merge keeps newer local highlight & merges incoming highlight from another paragraph
    const incoming = exportReaderBackupSlice();
    incoming.highlights = {
      'book-1': [
        {
          id: 'hl_new',
          bookId: 'book-1',
          chapterIndex: 2,
          paragraphIndex: 4,
          text: '另一章高亮',
          color: 'pink',
          createdAt: Date.now() + 1000,
        },
      ],
    };
    restoreReaderBackupSlice(incoming, 'merge');
    expect(loadBookHighlights('book-1')).toHaveLength(2);
  });

  it('maps currently spoken TTS sentence to the matching reading paragraph', () => {
    const paras = [
      '第一章开篇，微风拂过书页。',
      '真正的沉浸阅读，是眼睛与耳朵同频共振。人们在字里行间找到共鸣。',
      '尾声总结全文。',
    ];
    expect(findSpokenParagraphIndex(paras, '真正的沉浸阅读，是眼睛与耳朵同频共振。')).toBe(1);
    expect(findSpokenParagraphIndex(paras, '尾声总结全文。')).toBe(2);
    expect(findSpokenParagraphIndex(paras, '')).toBe(-1);
    expect(findSpokenParagraphIndex(paras, '不存在的句子')).toBe(-1);
  });

  it('aggregates & exports highlights across books and consumes one-shot reader jumps', () => {
    upsertParagraphHighlight({
      bookId: 'b-a',
      chapterIndex: 0,
      paragraphIndex: 1,
      text: '甲书金句',
      color: 'yellow',
      note: '想法一',
    });
    upsertParagraphHighlight({
      bookId: 'b-b',
      chapterIndex: 1,
      paragraphIndex: 3,
      text: '乙书摘录',
      color: 'blue',
    });
    const all = loadAllHighlights();
    expect(all).toHaveLength(2);
    const md = exportAllHighlightsToMarkdown(
      [
        { id: 'b-a', title: '甲书', author: '作者A', chapters: [{ id: 'c1', title: '卷一' }] },
        {
          id: 'b-b',
          title: '乙书',
          author: '作者B',
          chapters: [
            { id: 'c1', title: '序' },
            { id: 'c2', title: '卷二' },
          ],
        },
      ] as unknown as Book[],
      all,
      'zh'
    );
    expect(md).toContain('# 《甲书》');
    expect(md).toContain('# 《乙书》');
    expect(md).toContain('---');

    setPendingReaderJump({ bookId: 'b-b', chapterIndex: 1, paragraphIndex: 3 });
    expect(consumePendingReaderJump('b-a')).toBeNull();
    expect(consumePendingReaderJump('b-b')).toEqual({
      bookId: 'b-b',
      chapterIndex: 1,
      paragraphIndex: 3,
    });
    expect(consumePendingReaderJump('b-b')).toBeNull();
  });
});

describe('readerPrefs uncovered edge cases', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'window', { configurable: true, value: globalThis });
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
        clear: () => store.clear(),
      },
    });
  });

  it('removes only the targeted paragraph highlight', () => {
    const mk = (id: string, chapterIndex: number, paragraphIndex: number): ReaderHighlight => ({
      id,
      bookId: 'b1',
      chapterIndex,
      paragraphIndex,
      text: `段落 ${id}`,
      color: 'yellow',
      createdAt: 100,
    });
    localStorage.setItem(
      READER_HIGHLIGHTS_KEY,
      JSON.stringify({ b1: [mk('h1', 0, 0), mk('h2', 0, 1), mk('h3', 1, 0)] })
    );
    expect(removeParagraphHighlight('b1', 0, 0).map((h) => h.id)).toEqual(['h2', 'h3']);
    expect(removeParagraphHighlight('missing', 0, 0)).toEqual([]);
  });

  it('consumes a pending companion prompt once', () => {
    setPendingCompanionPrompt({ bookId: 'b1', chapterIndex: 2, prompt: '总结本章' });
    expect(consumePendingCompanionPrompt()).toEqual({
      bookId: 'b1',
      chapterIndex: 2,
      prompt: '总结本章',
    });
    expect(consumePendingCompanionPrompt()).toBeNull();
  });

  it('preserves notes when merging an older incoming highlight and ignores malformed entries', () => {
    const local: ReaderHighlight = {
      id: 'local',
      bookId: 'b1',
      chapterIndex: 0,
      paragraphIndex: 0,
      text: '本地划线',
      color: 'yellow',
      createdAt: 3000,
    };
    localStorage.setItem(READER_HIGHLIGHTS_KEY, JSON.stringify({ b1: [local] }));
    localStorage.setItem(
      READER_POSITIONS_KEY,
      JSON.stringify({ b1: { chapterIndex: 4, scrollRatio: 0.4, updatedAt: 3000 } })
    );
    restoreReaderBackupSlice(
      {
        dailyGoalMinutes: Number.NaN,
        prefs: { ...loadReaderPrefs(), fontSize: 999 },
        positions: {
          b1: { chapterIndex: 1, scrollRatio: 0.1, updatedAt: 1000 },
          bad: { chapterIndex: 'not-a-number', scrollRatio: 0, updatedAt: 0 },
        },
        highlights: {
          b1: [
            {
              ...local,
              id: 'older',
              text: '旧划线',
              note: '旧备注',
              createdAt: 1000,
            },
          ],
          broken: 'not-an-array',
        },
      } as unknown as ReaderBackupSlice,
      'merge'
    );
    const highlights = JSON.parse(localStorage.getItem(READER_HIGHLIGHTS_KEY) || '{}');
    expect(highlights.b1).toHaveLength(1);
    expect(highlights.b1[0]).toMatchObject({ id: 'local', note: '旧备注' });
    expect(loadReaderPrefs().fontSize).toBe(28);
    expect(loadDailyGoalMinutes()).toBe(30);
    const positions = JSON.parse(localStorage.getItem(READER_POSITIONS_KEY) || '{}');
    expect(positions.b1.chapterIndex).toBe(4);
    expect(positions.bad).toBeUndefined();
    expect(localStorage.getItem(DAILY_GOAL_MINUTES_KEY)).toBeNull();
    expect(localStorage.getItem(READER_PREFS_KEY)).toBeTruthy();
  });

  it('bounds chars-per-page and falls back to short probes for spoken paragraphs', () => {
    expect(computeCharsPerPage(Number.NaN, 'medium')).toBe(620);
    expect(computeCharsPerPage(18, 'medium')).toBe(620);
    expect(computeCharsPerPage(28, 'narrow')).toBeLessThan(computeCharsPerPage(14, 'wide'));
    const paras = ['春眠不觉晓', '处处闻啼鸟', '夜来风雨声', '花落知多少'];
    expect(findSpokenParagraphIndex(paras, '春眠不觉晓，处处')).toBe(0);
    expect(findSpokenParagraphIndex(paras, '这是一句完全不相关的话，但包含处处闻啼鸟前四个字吗')).toBe(1);
  });

  it('exports English highlights and falls back to book id when metadata is missing', () => {
    expect(exportAllHighlightsToMarkdown([], [])).toBe('');
    const md = exportAllHighlightsToMarkdown(
      [],
      [
        {
          id: 'h1',
          bookId: 'unknown-book',
          chapterIndex: 0,
          paragraphIndex: 0,
          text: 'Orphan highlight',
          color: 'blue',
          createdAt: 100,
        },
      ],
      'en'
    );
    expect(md).toContain('unknown-book');
    expect(md).toContain('> Orphan highlight');
  });

  it('persists and restores eink theme, readingRuler, focusDimming, bionicReading, and customFontId', () => {
    saveReaderPrefs({
      theme: 'eink',
      fontFamily: 'serif',
      fontSize: 20,
      lineHeight: 1.9,
      width: 'medium',
      viewMode: 'scroll',
      focusDimming: true,
      bionicReading: true,
      readingRuler: true,
      customFontId: 'custom-font-1',
    });
    expect(loadReaderPrefs()).toMatchObject({
      theme: 'eink',
      fontFamily: 'serif',
      fontSize: 20,
      lineHeight: 1.9,
      width: 'medium',
      viewMode: 'scroll',
      focusDimming: true,
      bionicReading: true,
      readingRuler: true,
      customFontId: 'custom-font-1',
    });
  });

  it('exports Obsidian Markdown with YAML frontmatter, escaped quotes, and callout blocks', () => {
    const book = {
      title: 'The "Echo" Book',
      author: 'Author\\Name',
      chapters: [
        { id: 'c1', title: 'Chapter 1' },
        { id: 'c2', title: 'Chapter 2' },
      ],
    } as unknown as Book;
    const highlights: ReaderHighlight[] = [
      {
        id: 'h2',
        bookId: 'b1',
        chapterIndex: 1,
        paragraphIndex: 0,
        text: 'Second quote',
        color: 'blue',
        createdAt: 200,
      },
      {
        id: 'h1',
        bookId: 'b1',
        chapterIndex: 0,
        paragraphIndex: 2,
        text: 'First line\nSecond line',
        color: 'yellow',
        note: 'Deep thought\nLine two',
        createdAt: 100,
      },
    ];

    const zhMd = exportHighlightsToObsidianMarkdown(book, highlights, 'zh');
    expect(zhMd).toContain('---\ntitle: "The \\"Echo\\" Book"');
    expect(zhMd).toContain('author: "Author\\\\Name"');
    expect(zhMd).toContain('highlights: 2');
    expect(zhMd).toContain('source: EchoShelf');
    expect(zhMd).toContain('  - echoshelf\n  - reading-notes');
    expect(zhMd).toContain('## Chapter 1');
    expect(zhMd).toContain('> [!quote] 黄色\n> First line\n> Second line');
    expect(zhMd).toContain('>> [!note] 想法\n>> Deep thought\n>> Line two');
    expect(zhMd.indexOf('## Chapter 1')).toBeLessThan(zhMd.indexOf('## Chapter 2'));

    const enMd = exportHighlightsToObsidianMarkdown(
      { title: 'Plain', author: '', chapters: [] } as unknown as Book,
      [highlights[1]],
      'en'
    );
    expect(enMd).toContain('author: "Unknown"');
    expect(enMd).toContain('> [!quote] Yellow');
    expect(enMd).toContain('>> [!note] Note');
  });
});
