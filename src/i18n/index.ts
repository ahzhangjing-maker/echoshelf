import type { AppLocale } from '../types/book';
import { EN_DICT } from './en';
import { EXTRA_LOCALE_DICTS, SUPPORTED_LOCALES, type ResolvedLocale } from './locales';
import { ZH_DICT, type I18nKey } from './zh';

export { EN_DICT, SUPPORTED_LOCALES, ZH_DICT, type I18nKey, type ResolvedLocale };

const VALID_RESOLVED_LOCALES = new Set<ResolvedLocale>([
  'zh',
  'zh-TW',
  'en',
  'ja',
  'ko',
  'es',
  'fr',
  'de',
  'pt',
  'ru',
  'ar',
  'it',
]);

export function resolveLocale(setting?: AppLocale): ResolvedLocale {
  if (setting && setting !== 'auto' && VALID_RESOLVED_LOCALES.has(setting)) {
    return setting;
  }
  if (typeof navigator !== 'undefined') {
    const lang = (navigator.language || '').toLowerCase();
    if (lang.startsWith('zh-tw') || lang.startsWith('zh-hk') || lang.startsWith('zh-hant')) {
      return 'zh-TW';
    }
    if (lang.startsWith('zh')) return 'zh';
    if (lang.startsWith('ja')) return 'ja';
    if (lang.startsWith('ko')) return 'ko';
    if (lang.startsWith('es')) return 'es';
    if (lang.startsWith('fr')) return 'fr';
    if (lang.startsWith('de')) return 'de';
    if (lang.startsWith('pt')) return 'pt';
    if (lang.startsWith('ru')) return 'ru';
    if (lang.startsWith('ar')) return 'ar';
    if (lang.startsWith('it')) return 'it';
    if (lang) return 'en';
  }
  return 'zh';
}

const I18N_PARAM_RE = /\{(\w+)\}/g;

export function translate(
  locale: ResolvedLocale,
  key: I18nKey,
  params?: Record<string, string | number>
): string {
  let text: string;
  if (locale === 'zh') {
    text = ZH_DICT[key];
  } else if (locale === 'en') {
    text = EN_DICT[key] ?? ZH_DICT[key];
  } else if (locale === 'zh-TW') {
    text = EXTRA_LOCALE_DICTS['zh-TW'][key] ?? ZH_DICT[key];
  } else {
    text = EXTRA_LOCALE_DICTS[locale]?.[key] ?? EN_DICT[key] ?? ZH_DICT[key];
  }
  if (params) {
    text = text.replace(I18N_PARAM_RE, (match, name: string) =>
      name in params ? String(params[name]) : match
    );
  }
  return text;
}
