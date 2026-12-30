import { describe, expect, it } from 'vitest';
import { searchBookChapters } from './bookSearch';

describe('searchBookChapters', () => {
  const sampleBook = {
    chapters: [
      {
        id: 'c1',
        index: 0,
        title: '第一章 启程',
        textContent:
          '清晨的雾气笼罩着港口，林默背起行囊走向码头。\n\nHe checked the compass and smiled toward the open Horizon.',
      },
      {
        id: 'c2',
        index: 1,
        title: '第二章 远航',
        textContent: '大海在阳光下泛起金光，林默想起了出发前的约定。\n\n这里还有一段不包含关键词的正文。',
      },
      {
        id: 'c3',
        index: 2,
        title: '第三章 空白章节',
      },
    ],
  };

  it('returns empty array for empty or whitespace query', () => {
    expect(searchBookChapters(sampleBook, '')).toEqual([]);
    expect(searchBookChapters(sampleBook, '   ')).toEqual([]);
  });

  it('matches Chinese keywords across multiple chapters with accurate snippet offsets', () => {
    const results = searchBookChapters(sampleBook, '林默');
    expect(results).toHaveLength(2);
    expect(results[0].chapterIndex).toBe(0);
    expect(results[0].chapterTitle).toBe('第一章 启程');
    expect(results[0].paragraphIndex).toBe(0);
    expect(
      results[0].snippet.slice(
        results[0].matchStart,
        results[0].matchStart + results[0].matchLength
      )
    ).toBe('林默');
    expect(results[1].chapterIndex).toBe(1);
    expect(results[1].paragraphIndex).toBe(0);
  });

  it('performs case-insensitive matching safely with regex metacharacters', () => {
    const hits = searchBookChapters(sampleBook, 'horizon');
    expect(hits).toHaveLength(1);
    expect(hits[0].paragraphIndex).toBe(1);
    expect(
      hits[0].snippet.slice(hits[0].matchStart, hits[0].matchStart + hits[0].matchLength)
    ).toBe('Horizon');
    expect(searchBookChapters(sampleBook, '[a-z]+')).toEqual([]);
  });

  it('respects maxResults cap', () => {
    const results = searchBookChapters(sampleBook, '林默', { maxResults: 1 });
    expect(results).toHaveLength(1);
  });
});
