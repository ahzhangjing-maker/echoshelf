import { describe, expect, it } from 'vitest';
import type { Book } from '../types/book';
import {
  clampReaderFontSize,
  clampReaderLineHeight,
  estimateReadingMinutes,
  hasReadableText,
  splitChapterParagraphs,
} from './readerPrefs';

describe('readerPrefs helpers', () => {
  it('splits chapter text into clean non-empty paragraphs', () => {
    const raw = '  第一段正文。\r\n\r\n  第二段   带多余空格。\n\n\n第三段。  ';
    expect(splitChapterParagraphs(raw)).toEqual([
      '第一段正文。',
      '第二段 带多余空格。',
      '第三段。',
    ]);
    expect(splitChapterParagraphs('   \n\n  ')).toEqual([]);
  });

  it('estimates reading minutes for both CJK and English text', () => {
    expect(estimateReadingMinutes('')).toBe(0);
    expect(estimateReadingMinutes('短句测试')).toBe(1);
    const zhLong = '读书让人静心。'.repeat(150); // ~1050 chars -> ~3 min
    expect(estimateReadingMinutes(zhLong)).toBeGreaterThanOrEqual(2);
    const enLong = 'reading books expands the mind '.repeat(110); // ~550 words -> ~3 min
    expect(estimateReadingMinutes(enLong)).toBeGreaterThanOrEqual(2);
  });

  it('clamps font size and line height safely', () => {
    expect(clampReaderFontSize(10)).toBe(14);
    expect(clampReaderFontSize(40)).toBe(28);
    expect(clampReaderFontSize(Number.NaN)).toBe(18);
    expect(clampReaderLineHeight(1.0)).toBe(1.4);
    expect(clampReaderLineHeight(3.0)).toBe(2.3);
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
});
