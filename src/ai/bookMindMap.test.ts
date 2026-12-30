import { describe, expect, it } from 'vitest';
import type { Book } from '../types/book';
import { buildBookMindMapTree, exportMindMapToMarkdown } from './bookMindMap';

const mockBook: Book = {
  id: 'b-mm',
  title: '思维的复利',
  author: 'EchoShelf',
  description: '',
  language: 'zh-CN',
  tags: [],
  sourceKind: 'local-txt',
  coverPalette: ['#111', '#222', '#333'],
  chapters: [
    { id: 'c1', index: 0, title: '第一章 长期视角' },
    { id: 'c2', index: 1, title: '第二章 反馈闭环' },
  ],
  totalDurationSec: 300,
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
};

describe('bookMindMap (offline Markmap/XMind outline)', () => {
  it('builds hierarchical chapter branches and exports valid Markmap Markdown', () => {
    const texts = [
      '长期主义的核心是把时间变成你的朋友。短期的波动往往掩盖了真正的趋势。每天复盘十分钟能显著降低重复犯错的概率。最终结果由关键决策的复利决定。',
      '没有反馈的努力很容易陷入低水平重复。',
    ];
    const tree = buildBookMindMapTree(mockBook, texts);
    expect(tree.branches).toHaveLength(2);
    expect(tree.branches[0].keyPoints).toHaveLength(3);
    expect(tree.branches[1].keyPoints).toEqual(['没有反馈的努力很容易陷入低水平重复。']);

    const md = exportMindMapToMarkdown(tree);
    expect(md).toContain('markmap:');
    expect(md).toContain('# 思维的复利 — EchoShelf');
    expect(md).toContain('## 第一章 长期视角');
    expect(md).toContain('- 长期主义的核心是把时间变成你的朋友。');
    expect(md).toContain('## 第二章 反馈闭环');
  });
});
