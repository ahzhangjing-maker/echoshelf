import { describe, expect, it } from 'vitest';
import {
  estimateTextDurationSec,
  exportNotesToMarkdown,
  formatDurationHuman,
  formatTime,
  naturalCompare,
  splitIntoSentences,
} from './format';
import { resolveZipPath, splitTextIntoChapters } from '../parsers/localImport';
import { parseCustomJsonBook, SAMPLE_CUSTOM_JSON } from '../sources/customJsonProvider';
import { SEED_PUBLIC_DOMAIN_BOOKS } from '../data/seedBooks';
import { sourceRegistry } from '../sources/registry';
import {
  createLibraryBackup,
  DEFAULT_SETTINGS,
  parseLibraryBackup,
} from '../storage/libraryStore';
import { compareSemver } from './updater';

describe('format utilities', () => {
  it('formats audio timestamps accurately', () => {
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(65)).toBe('01:05');
    expect(formatTime(3661)).toBe('1:01:01');
  });

  it('formats human-readable durations', () => {
    expect(formatDurationHuman(120)).toBe('2 分钟');
    expect(formatDurationHuman(5400)).toBe('1 小时 30 分钟');
  });

  it('naturally orders numbered chapter filenames', () => {
    const names = ['ch10.mp3', 'ch2.mp3', 'ch1.mp3'];
    expect([...names].sort(naturalCompare)).toEqual(['ch1.mp3', 'ch2.mp3', 'ch10.mp3']);
  });

  it('estimates speaking duration for CJK and Latin text', () => {
    expect(estimateTextDurationSec('测试'.repeat(120), 'zh-CN')).toBe(60);
    expect(estimateTextDurationSec('hello '.repeat(150), 'en-US')).toBe(60);
  });

  it('splits Chinese and English prose into TTS-friendly sentences', () => {
    const zh = '道可道，非常道。名可名，非常名！无名天地之始？';
    expect(splitIntoSentences(zh)).toEqual([
      '道可道，非常道。',
      '名可名，非常名！',
      '无名天地之始？',
    ]);

    const en = 'Alice was tired. Suddenly a White Rabbit ran past! Where was it going?';
    expect(splitIntoSentences(en)).toHaveLength(3);
  });

  it('exports notes to structured Markdown', () => {
    const md = exportNotesToMarkdown([
      {
        id: 'n1',
        bookId: 'b1',
        bookTitle: '道德经',
        chapterIndex: 0,
        chapterTitle: '第一章',
        mode: 'tts',
        positionSec: 0,
        sentenceIndex: 0,
        excerpt: '道可道，非常道。',
        note: '开篇即点题',
        tag: '金句',
        createdAt: 1700000000000,
      },
    ]);
    expect(md).toContain('## 《道德经》');
    expect(md).toContain('> 道可道，非常道。');
    expect(md).toContain('开篇即点题');
    expect(md).toContain('`#金句`');
  });
});

describe('chapter, epub path, backup & source registry', () => {
  it('auto-detects Chinese chapter headings in plain TXT files', () => {
    const raw = `楔子\n这是一个简短的开场介绍段落，用来测试序言识别是否正常。\n\n第一章 初入江湖\n清晨山雾缭绕，少年背起行囊踏上旅途。\n\n第二章 风雨夜归\n夜幕低垂，客栈灯火摇曳。`;
    const chapters = splitTextIntoChapters(raw, '测试小说');
    expect(chapters.length).toBe(3);
    expect(chapters[1].title).toContain('第一章');
    expect(chapters[2].title).toContain('第二章');
  });

  it('resolves relative EPUB zip paths and strips hash anchors', () => {
    expect(resolveZipPath('OEBPS/Text', '../Text/ch01.xhtml#section2')).toBe(
      'OEBPS/Text/ch01.xhtml'
    );
    expect(resolveZipPath('OEBPS', 'chapter%201.xhtml#top')).toBe('OEBPS/chapter 1.xhtml');
  });

  it('creates and validates library backup payloads', () => {
    const backup = createLibraryBackup({
      books: SEED_PUBLIC_DOMAIN_BOOKS,
      notes: [],
      dailyStats: [{ date: '2026-12-24', seconds: 320, sessions: 2, chaptersCompleted: 1 }],
      history: [],
      settings: DEFAULT_SETTINGS,
    });
    const parsed = parseLibraryBackup(JSON.stringify(backup));
    expect(parsed.app).toBe('EchoShelf');
    expect(parsed.books).toHaveLength(3);
    expect(parsed.dailyStats[0].seconds).toBe(320);

    expect(() => parseLibraryBackup('{"app":"Other"}')).toThrow();
    expect(() => parseLibraryBackup('not-json')).toThrow();
  });

  it('parses EchoShelf Open JSON book specification', () => {
    const book = parseCustomJsonBook(SAMPLE_CUSTOM_JSON);
    expect(book.title).toBe('古诗三首 · 声韵夜听');
    expect(book.chapters.length).toBe(2);
    expect(book.progress.mode).toBe('tts');
  });

  it('ships valid public-domain starter books including dual-mode book', () => {
    expect(SEED_PUBLIC_DOMAIN_BOOKS.length).toBe(3);
    const alice = SEED_PUBLIC_DOMAIN_BOOKS.find((b) => b.id === 'demo-alice-wonderland');
    expect(alice).toBeDefined();
    expect(alice?.chapters[0].audioUrl).toContain('archive.org');
    expect(alice?.chapters[0].textContent?.length).toBeGreaterThan(100);
  });

  it('registers default LibriVox public-domain provider', () => {
    const providers = sourceRegistry.getAll();
    expect(providers.some((p) => p.id === 'librivox')).toBe(true);
  });

  it('compares semantic versions accurately for in-app update checks', () => {
    expect(compareSemver('1.3.0', '1.2.5')).toBe(1);
    expect(compareSemver('v1.3.0', '1.3.0')).toBe(0);
    expect(compareSemver('1.2.4', 'v1.3.0')).toBe(-1);
    expect(compareSemver('2.0.0', '1.9.9')).toBe(1);
  });
});
