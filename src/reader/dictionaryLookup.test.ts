import { describe, expect, it } from 'vitest';
import { extractLookupWord } from './dictionaryLookup';

describe('dictionaryLookup (reader word define)', () => {
  it('extracts a clean single English word and rejects multi-word or non-English selections', () => {
    expect(extractLookupWord('  "Serendipity," ')).toBe('serendipity');
    expect(extractLookupWord("don't")).toBe("don't");
    expect(extractLookupWord('well-known.')).toBe('well-known');
    expect(extractLookupWord('hello world')).toBeNull();
    expect(extractLookupWord('中文词汇')).toBeNull();
    expect(extractLookupWord('12345')).toBeNull();
  });
});
