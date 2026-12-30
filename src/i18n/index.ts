import type { AppLocale } from '../types/book';
import {
  SUPPORTED_LOCALES,
  type LocaleOption,
  type PartialLocaleDict,
  type ResolvedLocale,
} from './meta';
import { ZH_DICT, type I18nKey } from './zh';

export { SUPPORTED_LOCALES, ZH_DICT, type I18nKey, type LocaleOption, type ResolvedLocale };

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

let enDict: Record<I18nKey, string> | null = null;
let extraLocaleDicts: Record<Exclude<ResolvedLocale, 'zh' | 'en'>, PartialLocaleDict> | null = null;
let enLoadPromise: Promise<void> | null = null;
let extraLoadPromise: Promise<void> | null = null;

function loadEnDict(): Promise<void> {
  if (enDict) return Promise.resolve();
  if (!enLoadPromise) {
    enLoadPromise = import('./en')
      .then((mod) => {
        enDict = mod.EN_DICT;
      })
      .finally(() => {
        enLoadPromise = null;
      });
  }
  return enLoadPromise;
}

function loadExtraLocaleDicts(): Promise<void> {
  if (extraLocaleDicts) return Promise.resolve();
  if (!extraLoadPromise) {
    extraLoadPromise = import('./locales')
      .then((mod) => {
        extraLocaleDicts = mod.EXTRA_LOCALE_DICTS;
      })
      .finally(() => {
        extraLoadPromise = null;
      });
  }
  return extraLoadPromise;
}

export function isLocaleLoaded(locale: ResolvedLocale): boolean {
  if (locale === 'zh') return true;
  if (locale === 'en') return enDict !== null;
  if (locale === 'zh-TW') return extraLocaleDicts !== null;
  return enDict !== null && extraLocaleDicts !== null;
}

/**
 * Lazily loads the dictionary chunk(s) required for `locale`.
 * Returns `true` when new dictionary data was loaded into memory.
 */
export async function ensureLocaleLoaded(locale: ResolvedLocale): Promise<boolean> {
  if (isLocaleLoaded(locale)) return false;
  if (locale === 'en') {
    await loadEnDict();
    return true;
  }
  if (locale === 'zh-TW') {
    await loadExtraLocaleDicts();
    return true;
  }
  await Promise.all([loadEnDict(), loadExtraLocaleDicts()]);
  return true;
}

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
    text = enDict?.[key] ?? ZH_DICT[key];
  } else if (locale === 'zh-TW') {
    text = extraLocaleDicts?.['zh-TW']?.[key] ?? ZH_DICT[key];
  } else {
    text = extraLocaleDicts?.[locale]?.[key] ?? enDict?.[key] ?? ZH_DICT[key];
  }
  if (params) {
    text = text.replace(I18N_PARAM_RE, (match, name: string) =>
      name in params ? String(params[name]) : match
    );
  }
  return text;
}
