import { describe, expect, it } from 'vitest';
import type { Book, BookmarkNote } from '../types/book';
import type { ReaderHighlight } from '../reader/readerPrefs';
import { exportToAnkiTsv, exportToObsidianMarkdown } from './pkmExport';

const sampleBooks: Book[] = [
  {
    id: 'b1',
    title: '高性价比人生指南',
    author: 'EchoShelf',
    description: '',
    language: 'zh-CN',
    tags: [],
    sourceKind: 'local-txt',
    coverPalette: ['#111', '#222', '#333'],
    chapters: [{ id: 'c1', index: 0, title: '第一章 长期主义' }],
    totalDurationSec: 600,
    isFavorite: false,
    addedAt: 1,
    progress: {
      chapterIndex: 0,
      positionSec: 0,
      sentenceIndex: 0,
      mode: 'tts',
      completedChapters: [],
      percent: 0,
    },
  },
];

const sampleNotes: BookmarkNote[] = [
  {
    id: 'n1',
    bookId: 'b1',
    bookTitle: '高性价比人生指南',
    chapterIndex: 0,
    chapterTitle: '第一章 长期主义',
    positionSec: 95,
    sentenceIndex: 3,
    mode: 'audio',
    excerpt: '复利是世界第八大奇迹。',
    note: '时间维度越长，微小改进的回报越高。\n保持耐心。',
    tag: '投资 思维',
    createdAt: 1700000000000,
  },
];

const sampleHighlights: ReaderHighlight[] = [
  {
    id: 'hl-1',
    bookId: 'b1',
    chapterIndex: 0,
    paragraphIndex: 2,
    text: '把精力聚焦在不可逆的关键决策上。',
    color: 'yellow',
    note: '区分一类决策和二类决策',
    createdAt: 1700000001000,
  },
];

describe('pkmExport (Obsidian & Anki)', () => {
  it('generates valid Obsidian Markdown with YAML frontmatter and callout blocks', () => {
    const md = exportToObsidianMarkdown({
      notes: sampleNotes,
      highlights: sampleHighlights,
      books: sampleBooks,
      exportedAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    expect(md).toContain('source: "EchoShelf"');
    expect(md).toContain('total_items: 2');
    expect(md).toContain('  - 投资-思维');
    expect(md).toContain('## 《高性价比人生指南》 — EchoShelf');
    expect(md).toContain('> [!quote] 第一章 长期主义 · 01:35 #投资-思维');
    expect(md).toContain('> 复利是世界第八大奇迹。');
    expect(md).toContain('> [!quote] 第一章 长期主义 · #highlight/yellow');
    expect(md).toContain('区分一类决策和二类决策');
  });

  it('generates clean Anki TSV escaping tabs and newlines', () => {
    const tsv = exportToAnkiTsv({
      notes: sampleNotes,
      highlights: sampleHighlights,
      books: sampleBooks,
    });
    const rows = tsv.trim().split('\n');
    expect(rows).toHaveLength(2);
    const cols0 = rows[0].split('\t');
    expect(cols0).toHaveLength(3);
    expect(cols0[0]).toBe('复利是世界第八大奇迹。');
    expect(cols0[1]).toContain('<br>');
    expect(cols0[2]).toContain('echoshelf');
    expect(rows[1]).toContain('把精力聚焦在不可逆的关键决策上。');
  });
});
