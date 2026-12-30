import { translate } from '../i18n';
import { getRuntimeLocale } from '../i18n/bilingual';

const CSP_EVAL_ERROR_RE =
  /unsafe-eval|trusted-types-eval|content security policy|refused to evaluate a string as javascript|code generation from strings disallowed/i;
const OBFUSCATED_SCRIPT_RE =
  /\b_0x[a-f0-9]{4,}\b|eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*[dr]\s*\)|\\x[0-9a-f]{2}(?:\\x[0-9a-f]{2}){8,}/i;
const CORS_OR_LOAD_FAILED_RE =
  /load failed|failed to fetch|networkerror|network request failed|cors|access-control-allow-origin|err_failed/i;
const TIMEOUT_ERROR_RE = /timeout|timed out|etimedout|timeouterror|请求超时/i;
const HTML_WEBPAGE_ERROR_RE = /<!doctype\s+html|<html[\s>]|html\s*网页|fetched html webpage/i;
const NO_PLATFORM_ERROR_RE = /no usable music platforms|未声明任何可用音乐平台/i;
const MAX_CSP_ERROR_DETAIL_CHARS = 140;

export function isLikelyObfuscatedScript(code?: string): boolean {
  if (!code) return false;
  return OBFUSCATED_SCRIPT_RE.test(code);
}

/**
 * Classifies ambiguous network / sandbox errors (e.g. WKWebView `Load failed`, timeouts,
 * pasted HTML pages, heavily obfuscated scripts, or LX sources with zero platforms) into
 * clear, actionable localized diagnostic messages.
 */
export function diagnoseMusicSourceError(
  err: unknown,
  locale = getRuntimeLocale(),
  codeHint?: string
): string {
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');
  const normalized = rawMessage.replace(/\s+/g, ' ').trim();
  const errName =
    err && typeof err === 'object' ? String((err as { name?: unknown }).name ?? '') : '';

  if (CSP_EVAL_ERROR_RE.test(normalized)) {
    const detail =
      normalized.length > MAX_CSP_ERROR_DETAIL_CHARS
        ? `${normalized.slice(0, MAX_CSP_ERROR_DETAIL_CHARS)}…`
        : normalized;
    return translate(locale, 'music.pluginCspBlocked', { detail });
  }
  if (HTML_WEBPAGE_ERROR_RE.test(normalized)) {
    return translate(locale, 'music.errHtmlWebpage');
  }
  if (NO_PLATFORM_ERROR_RE.test(normalized)) {
    return translate(locale, 'music.errNoPlatform');
  }
  if (isLikelyObfuscatedScript(codeHint) || /混淆|obfuscated/i.test(normalized)) {
    return translate(locale, 'music.errObfuscatedScript');
  }
  if (errName === 'TimeoutError' || TIMEOUT_ERROR_RE.test(normalized)) {
    return translate(locale, 'music.errNetworkTimeout');
  }
  if (CORS_OR_LOAD_FAILED_RE.test(normalized)) {
    const detail = normalized.slice(0, 80) || 'Load failed';
    return translate(locale, 'music.errCorsBlocked', { detail });
  }
  return normalized || 'Plugin execution failed.';
}

export function formatPluginSandboxError(
  err: unknown,
  locale = getRuntimeLocale(),
  codeHint?: string
): Error {
  const diagnosed = diagnoseMusicSourceError(err, locale, codeHint);
  if (err instanceof Error && diagnosed === err.message.replace(/\s+/g, ' ').trim()) {
    return err;
  }
  return new Error(diagnosed);
}
