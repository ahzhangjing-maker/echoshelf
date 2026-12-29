import { beforeEach, describe, expect, it } from 'vitest';
import type { PronunciationRule } from '../types/book';
import {
  applyPronunciationRules,
  clearPronunciationRuleCache,
  isUnsafeRegexPattern,
  validatePronunciationRule,
} from './pronunciation';

function rule(partial: Partial<PronunciationRule> & Pick<PronunciationRule, 'pattern' | 'replacement'>): PronunciationRule {
  return {
    id: partial.id ?? `r-${partial.pattern}`,
    enabled: true,
    scope: 'global',
    isRegex: false,
    ...partial,
  };
}

beforeEach(() => {
  clearPronunciationRuleCache();
});

describe('pronunciation rule safety (P1-19)', () => {
  it('flags catastrophic-backtracking regex patterns', () => {
    expect(isUnsafeRegexPattern('(a+)+$')).toBe(true);
    expect(isUnsafeRegexPattern('(?:a{2,4})+')).toBe(true);
    expect(isUnsafeRegexPattern('(a*)*b')).toBe(true);
    expect(isUnsafeRegexPattern('a++')).toBe(true);
    expect(isUnsafeRegexPattern('a'.repeat(201))).toBe(true);

    expect(isUnsafeRegexPattern('\\bSQL\\b')).toBe(false);
    expect(isUnsafeRegexPattern('^第[一二三四五六七八九十0-9]+章')).toBe(false);
    expect(isUnsafeRegexPattern('(foo|bar)')).toBe(false);
  });

  it('rejects unsafe regex rules during validation', () => {
    expect(validatePronunciationRule('(a+)+$', true).valid).toBe(false);
    expect(validatePronunciationRule('\\bSQL\\b', true).valid).toBe(true);
    expect(validatePronunciationRule('', false).valid).toBe(false);
    expect(validatePronunciationRule('重生', false).valid).toBe(true);
  });

  it('applies rules in a single pass so global rules cannot rewrite book replacements', () => {
    const rules: PronunciationRule[] = [
      rule({ id: 'book', pattern: 'foo', replacement: 'bar', scope: 'book-1' }),
      rule({ id: 'global', pattern: 'bar', replacement: 'baz', scope: 'global' }),
    ];
    expect(applyPronunciationRules('foo', rules, 'book-1')).toBe('bar');
    // Without a book context only the global rule applies
    expect(applyPronunciationRules('bar', rules)).toBe('baz');
  });

  it('treats replacement text literally ($1 / $& / $$ are not substituted)', () => {
    const rules: PronunciationRule[] = [
      rule({ pattern: 'book', replacement: '$1 $$ $&', scope: 'global' }),
    ];
    expect(applyPronunciationRules('a book!', rules)).toBe('a $1 $$ $&!');
  });

  it('prefers book-specific rules over global rules at the same position', () => {
    const rules: PronunciationRule[] = [
      rule({ id: 'g', pattern: 'abc', replacement: 'GLOBAL', scope: 'global' }),
      rule({ id: 'b', pattern: 'abc', replacement: 'BOOK', scope: 'book-1' }),
    ];
    expect(applyPronunciationRules('abc', rules, 'book-1')).toBe('BOOK');
    expect(applyPronunciationRules('abc', rules, 'book-2')).toBe('GLOBAL');
  });

  it('supports regex rules and silently skips unsafe ones', () => {
    const rules: PronunciationRule[] = [
      rule({ pattern: '\\bSQL\\b', replacement: 'sequel', isRegex: true }),
      rule({ pattern: '(a+)+$', replacement: 'x', isRegex: true }),
    ];
    expect(applyPronunciationRules('learn SQL now', rules)).toBe('learn sequel now');
    // Unsafe pattern is skipped; plain text passes through unchanged without hanging
    expect(applyPronunciationRules('aaaa', rules)).toBe('aaaa');
  });

  it('treats literal patterns as literal text, not regex', () => {
    const rules: PronunciationRule[] = [rule({ pattern: 'a.b', replacement: 'X' })];
    expect(applyPronunciationRules('a.b axb', rules)).toBe('X axb');
  });

  it('preserves capture groups, backreferences, and zero-match fast path', () => {
    const rules: PronunciationRule[] = [
      rule({ id: 'cap', pattern: '\\bv(\\d+)\\b', replacement: 'version $1', isRegex: true }),
      rule({ id: 'lit', pattern: '重生', replacement: '虫生' }),
    ];
    expect(applyPronunciationRules('plain text with no hits', rules)).toBe(
      'plain text with no hits'
    );
    expect(applyPronunciationRules('升级到 v2 后重生了', rules)).toBe('升级到 version 2 后虫生了');

    // Backreferences fall back cleanly to the per-position engine without crashing
    const backrefRules: PronunciationRule[] = [
      rule({ id: 'br', pattern: '(\\b\\w+)\\s+\\1\\b', replacement: '$1', isRegex: true }),
      rule({ id: 'g', pattern: 'hello', replacement: 'hi' }),
    ];
    expect(applyPronunciationRules('hello world world', backrefRules)).toBe('hi world');
  });
});
