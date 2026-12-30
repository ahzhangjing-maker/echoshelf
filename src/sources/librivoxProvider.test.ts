import { describe, expect, it } from 'vitest';
import { escapeLuceneQuery } from './librivoxProvider';

describe('librivoxProvider', () => {
  it('escapes Lucene operators and strips control characters', () => {
    expect(escapeLuceneQuery('C++ (draft)')).toBe('C\\+\\+ \\(draft\\)');
    expect(escapeLuceneQuery('foo && bar || baz')).toBe('foo \\&\\& bar \\|\\| baz');
    expect(escapeLuceneQuery('a\u0000b\nc')).toBe('a b c');
    expect(escapeLuceneQuery('Sherlock Holmes')).toBe('Sherlock Holmes');
  });
});
