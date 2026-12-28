import type { ResolvedLocale } from './index';

/**
 * Inline bilingual helper for non-React modules (context hooks, engines, toasts) that
 * cannot call the `t()` hook. The runtime locale is kept in sync by `useUiShell` whenever
 * the user switches language, so `bi(zh, en)` returns the matching string.
 */
let runtimeLocale: ResolvedLocale = 'zh';

export function setRuntimeLocale(locale: ResolvedLocale): void {
  runtimeLocale = locale;
}

export function getRuntimeLocale(): ResolvedLocale {
  return runtimeLocale;
}

/** Return `en` when the UI is in English, otherwise `zh`. */
export function bi(zh: string, en: string): string {
  return runtimeLocale === 'en' ? en : zh;
}
