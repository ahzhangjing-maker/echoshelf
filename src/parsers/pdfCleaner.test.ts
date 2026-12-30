import { describe, expect, it } from 'vitest';
import { stripPdfHeadersAndFooters } from './pdfCleaner';

describe('stripPdfHeadersAndFooters', () => {
  it('removes repeated running headers, footers, and standalone page numbers', () => {
    const pages = [
      '三体 · 经典科幻\n第一章 科学边界\n汪淼觉得世界很奇怪。\n- 1 -',
      '三体 · 经典科幻\n他看着倒计时。\n- 2 -',
      '三体 · 经典科幻\n幽灵倒计时一直在闪烁。\n- 3 -',
      '三体 · 经典科幻\n第四页正文内容。\nPage 4 of 100',
    ];
    const cleaned = stripPdfHeadersAndFooters(pages);
    expect(cleaned[0]).toBe('第一章 科学边界\n汪淼觉得世界很奇怪。');
    expect(cleaned[1]).toBe('他看着倒计时。');
    expect(cleaned[2]).toBe('幽灵倒计时一直在闪烁。');
    expect(cleaned[3]).toBe('第四页正文内容。');
  });

  it('preserves unique content on short PDFs', () => {
    const pages = ['封面标题\n正文内容第一段', '第二页独有标题\n正文内容第二段\n第 2 页'];
    const cleaned = stripPdfHeadersAndFooters(pages);
    expect(cleaned[0]).toBe('封面标题\n正文内容第一段');
    expect(cleaned[1]).toBe('第二页独有标题\n正文内容第二段');
  });
});
