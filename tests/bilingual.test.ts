import { afterEach, describe, expect, it } from 'vitest';
import { bi, getRuntimeLocale, setRuntimeLocale } from '../src/i18n/bilingual';

describe('bilingual helper (non-React hooks)', () => {
  afterEach(() => {
    setRuntimeLocale('zh');
  });

  it('defaults to Chinese and switches with setRuntimeLocale', () => {
    expect(getRuntimeLocale()).toBe('zh');
    expect(bi('中文', 'English')).toBe('中文');
    setRuntimeLocale('en');
    expect(getRuntimeLocale()).toBe('en');
    expect(bi('中文', 'English')).toBe('English');
    setRuntimeLocale('zh');
    expect(bi('中文', 'English')).toBe('中文');
  });
});
