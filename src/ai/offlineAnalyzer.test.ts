import { describe, expect, it } from 'vitest';
import type { BookmarkNote } from '../types/book';
import {
  analyzeCharactersOffline,
  extractKeyTakeawaysOffline,
  organizeNotesOffline,
  retrieveGroundedPassages,
  summarizeBookOffline,
  summarizeChapterOffline,
  type ChapterTextRecord,
} from './offlineAnalyzer';

const SAMPLE_CHAPTERS: ChapterTextRecord[] = [
  {
    chapterIndex: 0,
    chapterTitle: '第一章 星海启程',
    text: [
      '林默站在舰桥前，凝视着窗外无尽的星海。',
      '苏晴问道：“飞船的量子引擎准备好了吗？”',
      '林默回答：“引擎已完成校准，星海航道即将开启。”',
      '苏晴与林默并肩记录着星海航线的关键参数。',
    ].join('\n'),
  },
  {
    chapterIndex: 1,
    chapterTitle: 'Chapter 2 Alice in the Garden',
    text: [
      'Alice walked into the quiet garden under the warm morning light.',
      'Alice noticed Rabbit running past the tall stone gate with a shiny watch.',
      'Alice asked Rabbit where the secret garden door was hidden.',
      'Rabbit paused near the roses and pointed toward the small wooden door.',
      'The garden smelled of jasmine and fresh rain after the storm.',
    ].join('\n'),
  },
];

describe('summarizeChapterOffline', () => {
  it('returns empty result for empty text', () => {
    const res = summarizeChapterOffline(0, '空章', '   ');
    expect(res).toEqual({
      bullets: [],
      keywords: [],
      charCount: 0,
      sentenceCount: 0,
      quotes: [],
    });
  });

  it('extracts keywords and keeps selected sentences in original order', () => {
    const res = summarizeChapterOffline(0, SAMPLE_CHAPTERS[0].chapterTitle, SAMPLE_CHAPTERS[0].text, 2);
    expect(res.bullets.length).toBe(2);
    expect(res.quotes.length).toBe(2);
    expect(res.quotes[0].sentenceIndex).toBeLessThanOrEqual(res.quotes[1].sentenceIndex);
    expect(res.keywords.length).toBeGreaterThan(0);
    expect(res.charCount).toBe(SAMPLE_CHAPTERS[0].text.length);
    expect(res.sentenceCount).toBeGreaterThanOrEqual(2);
    expect(res.quotes[0].chapterIndex).toBe(0);
    expect(res.quotes[0].chapterTitle).toBe('第一章 星海启程');
  });
});

describe('summarizeBookOffline', () => {
  it('computes global overview, totalChars, digests and handles audio-only empty chapters', () => {
    const chapters: ChapterTextRecord[] = [
      ...SAMPLE_CHAPTERS,
      { chapterIndex: 2, chapterTitle: '第三章 纯音频', text: '' },
    ];
    const digest = summarizeBookOffline(chapters, 3);
    expect(digest.totalChars).toBe(SAMPLE_CHAPTERS[0].text.length + SAMPLE_CHAPTERS[1].text.length);
    expect(digest.chapterDigests).toHaveLength(3);
    expect(digest.chapterDigests[2].leadQuote).toBe('（本章为纯音频或暂无文稿）');
    expect(digest.topTakeaways.length).toBeLessThanOrEqual(3);
    expect(digest.overview).toContain('全书共分析 3 个文本章节');
    expect(digest.keywords.length).toBeGreaterThan(0);
  });
});

describe('analyzeCharactersOffline', () => {
  it('extracts English multi-occurrence names without double-counting paragraph mentions', () => {
    const graph = analyzeCharactersOffline([SAMPLE_CHAPTERS[1]]);
    const alice = graph.nodes.find((n) => n.name === 'Alice');
    const rabbit = graph.nodes.find((n) => n.name === 'Rabbit');

    expect(alice).toBeDefined();
    // Appears in exactly 3 paragraphs — ensures mentions are NOT double-counted
    expect(alice?.mentions).toBe(3);
    expect(alice?.sampleQuote).toContain('Alice');

    // Rabbit appears 3 times across 3 paragraphs
    expect(rabbit).toBeDefined();
    expect(rabbit?.mentions).toBe(3);

    // Co-occurrence edge between Alice and Rabbit (2 shared paragraphs)
    const edge = graph.edges.find(
      (e) =>
        (e.source === 'Alice' && e.target === 'Rabbit') ||
        (e.source === 'Rabbit' && e.target === 'Alice')
    );
    expect(edge).toBeDefined();
    expect(edge?.weight).toBe(2);
    expect(edge?.sampleContext).toContain('Alice');
  });

  it('extracts Chinese dialogue speakers and filters out narrator', () => {
    const graph = analyzeCharactersOffline([SAMPLE_CHAPTERS[0]]);
    expect(graph.nodes.find((n) => n.name === '旁白')).toBeUndefined();
    const names = graph.nodes.map((n) => n.name);
    expect(names).toContain('林默');
    expect(names).toContain('苏晴');
  });
});

describe('retrieveGroundedPassages', () => {
  it('returns empty array for blank query', () => {
    expect(retrieveGroundedPassages('   ', SAMPLE_CHAPTERS)).toEqual([]);
  });

  it('ranks exact phrase matches highest and respects topK', () => {
    const results = retrieveGroundedPassages('量子引擎', SAMPLE_CHAPTERS, 2);
    expect(results.length).toBeGreaterThan(0);
    expect(results.length).toBeLessThanOrEqual(2);
    expect(results[0].quote).toContain('量子引擎');
    expect(results[0].score).toBeGreaterThanOrEqual(10);
  });

  it('supports English token matching across chapters', () => {
    const results = retrieveGroundedPassages('secret garden door', SAMPLE_CHAPTERS, 3);
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].chapterIndex).toBe(1);
    expect(results[0].quote).toContain('secret garden door');
  });
});

describe('extractKeyTakeawaysOffline', () => {
  it('sorts takeaways by descending score and respects limit', () => {
    const list = extractKeyTakeawaysOffline(SAMPLE_CHAPTERS, 2);
    expect(list).toHaveLength(2);
    expect(list[0].score).toBeGreaterThanOrEqual(list[1].score);
  });
});

describe('organizeNotesOffline', () => {
  it('returns empty state guidance when there are no notes', () => {
    const md = organizeNotesOffline('星海航程', []);
    expect(md).toContain('# 《星海航程》阅读笔记整理');
    expect(md).toContain('尚无书签与听书笔记');
  });

  it('groups notes by chapter with fallback chapter label and renders tags/excerpts', () => {
    const notes: BookmarkNote[] = [
      {
        id: 'n1',
        bookId: 'b1',
        bookTitle: '星海航程',
        chapterIndex: 0,
        chapterTitle: '第一章 星海启程',
        mode: 'tts',
        positionSec: 12,
        sentenceIndex: 2,
        excerpt: '引擎已完成校准。',
        note: '开篇伏笔',
        tag: '设定',
        createdAt: 1,
      },
      {
        id: 'n2',
        bookId: 'b1',
        bookTitle: '星海航程',
        chapterIndex: 1,
        chapterTitle: '',
        mode: 'audio',
        positionSec: 45,
        sentenceIndex: 1,
        excerpt: 'Alice noticed Rabbit.',
        note: '',
        createdAt: 2,
      },
    ];
    const md = organizeNotesOffline('星海航程', notes);
    expect(md).toContain('共收录 **2** 条书签与笔记，覆盖 **2** 个章节');
    expect(md).toContain('`#设定`');
    expect(md).toContain('## 第一章 星海启程');
    expect(md).toContain('> 📖 原文摘录：引擎已完成校准。');
    expect(md).toContain('- 批注：开篇伏笔');
    expect(md).toContain('## 第 2 章');
  });
});
