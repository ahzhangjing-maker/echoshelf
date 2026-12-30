import { describe, expect, it } from 'vitest';
import { ensureLocaleLoaded, isLocaleLoaded, resolveLocale, translate } from './index';

describe('i18n lazy locale loading', () => {
  it('treats zh as eagerly loaded and resolves known locales', () => {
    expect(isLocaleLoaded('zh')).toBe(true);
    expect(resolveLocale('zh-TW')).toBe('zh-TW');
    expect(resolveLocale('ja')).toBe('ja');
    expect(translate('zh', 'nav.shelf')).toBe('我的书架');
  });

  it('loads English and extra locale dictionaries on demand', async () => {
    await ensureLocaleLoaded('en');
    expect(isLocaleLoaded('en')).toBe(true);
    expect(translate('en', 'nav.shelf')).toBe('Bookshelf');

    await ensureLocaleLoaded('zh-TW');
    expect(isLocaleLoaded('zh-TW')).toBe(true);
    expect(translate('zh-TW', 'nav.shelf')).toBe('我的書架');

    await ensureLocaleLoaded('ja');
    expect(isLocaleLoaded('ja')).toBe(true);
    expect(translate('ja', 'nav.shelf').length).toBeGreaterThan(0);
  });
});
