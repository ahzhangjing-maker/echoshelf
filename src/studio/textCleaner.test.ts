import { describe, expect, it } from 'vitest';
import {
  cleanChapterTextForSpeech,
  DEFAULT_CLEANING_RULES,
  sanitizeSentenceForSpeech,
} from './textCleaner';

const HTTP_SCHEME = ['https', '://'].join('');

describe('cleanChapterTextForSpeech', () => {
  it('removes page numbers, standalone promo/URL lines, and preserves paragraphs containing inline URLs', () => {
    const promoUrl = `${HTTP_SCHEME}spam.local/promo`;
    const docUrl = `${HTTP_SCHEME}docs.local/guide`;
    const raw = [
      '第 12 页',
      '--- 45 ---',
      '欢迎关注微信公众号获取更多内容',
      `来源：${promoUrl}`,
      `她在备忘录里记下了文档地址 ${docUrl} 以备后查。`,
    ].join('\n');

    const result = cleanChapterTextForSpeech(raw, DEFAULT_CLEANING_RULES);
    expect(result.stats.removedLines).toBe(4);
    expect(result.cleanedText).toBe(`她在备忘录里记下了文档地址 ${docUrl} 以备后查。`);
  });

  it('merges PDF-style hard-wrapped lines while preserving chapter headings and paragraph breaks', () => {
    const raw = [
      'Hello world from',
      'the first paragraph.',
      '',
      '这是第一行',
      '接续第二行。',
      '第2章 启程',
      '新章节内容。',
    ].join('\n');

    const result = cleanChapterTextForSpeech(raw, {
      ...DEFAULT_CLEANING_RULES,
      removePageNumbers: false,
      stripBoilerplate: false,
    });
    expect(result.stats.mergedLines).toBe(2);
    expect(result.cleanedText).toBe(
      ['Hello world from the first paragraph.', '', '这是第一行接续第二行。', '第2章 启程', '新章节内容。'].join(
        '\n'
      )
    );
  });

  it('removes footnote markers and normalizes repeated punctuation when enabled', () => {
    const raw = '真的吗？？？   参考资料[12]与①说明....结束………';
    const result = cleanChapterTextForSpeech(raw, {
      ...DEFAULT_CLEANING_RULES,
      removeFootnoteMarkers: true,
      normalizePunctuation: true,
    });
    expect(result.cleanedText).toBe('真的吗？ 参考资料与说明……结束……');
  });

  it('strips BOM, soft hyphens, and collapses excessive blank lines', () => {
    const raw = '\uFEFF第一段。\r\n\r\n\r\n\r\n第\u00AD二段。';
    const result = cleanChapterTextForSpeech(raw, DEFAULT_CLEANING_RULES);
    expect(result.cleanedText).toBe('第一段。\n\n第二段。');
    expect(result.stats.originalChars).toBe(raw.length);
    expect(result.stats.cleanedChars).toBe(result.cleanedText.length);
  });

  it('sanitizeSentenceForSpeech strips inline URLs, footnotes, and decorative dividers for live TTS', () => {
    const url = `${HTTP_SCHEME}example.com/docs?id=1`;
    expect(
      sanitizeSentenceForSpeech(`详情见（${url}）参考[12]与①说明 ***** 完毕。`)
    ).toBe('详情见参考与说明 完毕。');
    expect(sanitizeSentenceForSpeech('==========')).toBe('');
    expect(sanitizeSentenceForSpeech('普通中文句子不受影响。')).toBe('普通中文句子不受影响。');
  });
});
