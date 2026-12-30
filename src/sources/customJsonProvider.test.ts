import { describe, expect, it } from 'vitest';
import {
  parseCustomJsonBook,
  parseCustomJsonBooks,
  SAMPLE_CUSTOM_JSON,
} from './customJsonProvider';

const AUDIO_URL = ['https', '://', 'media.local/ch1.mp3'].join('');

describe('customJsonProvider', () => {
  it('parses the built-in SAMPLE_CUSTOM_JSON into a valid TTS book', () => {
    const book = parseCustomJsonBook(SAMPLE_CUSTOM_JSON);
    expect(book.title).toContain('古诗三首');
    expect(book.sourceKind).toBe('custom-provider');
    expect(book.chapters).toHaveLength(2);
    expect(book.progress.mode).toBe('tts');
    expect(book.totalDurationSec).toBeGreaterThan(0);
  });

  it('parses single-book, array, { books }, and { items } catalogs', () => {
    const single = {
      title: 'Remote Audio Book',
      chapters: [null, { title: 'Ep 1', audioUrl: AUDIO_URL, durationSec: 120 }],
    };

    const fromSingle = parseCustomJsonBook(JSON.stringify(single));
    expect(fromSingle.chapters).toHaveLength(1);
    expect(fromSingle.chapters[0].audioUrl).toBe(AUDIO_URL);
    expect(fromSingle.progress.mode).toBe('audio');
    expect(fromSingle.language).toBe('en-US');

    expect(parseCustomJsonBooks(JSON.stringify([single]))).toHaveLength(1);
    expect(parseCustomJsonBooks(JSON.stringify({ books: [single, single] }))).toHaveLength(2);
    expect(parseCustomJsonBooks(JSON.stringify({ items: [single] }))).toHaveLength(1);
  });

  it('throws clear errors on invalid JSON or missing required fields', () => {
    expect(() => parseCustomJsonBook('{bad')).toThrow('JSON 格式有误');
    expect(() => parseCustomJsonBook('[]')).toThrow('必须是一个对象');
    expect(() => parseCustomJsonBook('{"chapters":[]}')).toThrow('缺少必需字段 `title`');
    expect(() => parseCustomJsonBook('{"title":"X","chapters":[null]}')).toThrow(
      '没有任何有效的章节对象'
    );
    expect(() => parseCustomJsonBook('{"title":"X","chapters":[{"title":"Empty"}]}')).toThrow(
      '需至少提供 `audioUrl`'
    );
    expect(() => parseCustomJsonBooks('[]')).toThrow('为空');
    expect(() => parseCustomJsonBooks('{"books":[]}')).toThrow('为空');
  });
});
