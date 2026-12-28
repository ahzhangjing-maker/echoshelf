import { isTauriDesktop } from './nativeFetch';

/**
 * Rejects non-HTTP(S), credential-bearing, and desktop-internal URLs coming from
 * untrusted external catalogs (OPDS/RSS/CustomJSON/WebArticle).
 * Returns the normalized absolute URL, or undefined when unsafe.
 */
export function sanitizeRemoteHttpUrl(raw: string | undefined | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
  if (parsed.username || parsed.password) return undefined;

  const host = parsed.hostname.toLowerCase();
  if (!host) return undefined;

  if (isTauriDesktop() && (host === 'asset.localhost' || host === 'tauri.localhost')) {
    return undefined;
  }
  return parsed.toString();
}

/**
 * True only when target is same-origin with base and does not downgrade HTTPS to HTTP.
 * Used to scope OPDS Basic Auth so credentials never leak to third-party hosts.
 */
export function isSameOriginAuthTarget(baseUrl: string, targetUrl: string): boolean {
  let base: URL;
  let target: URL;
  try {
    base = new URL(baseUrl);
    target = new URL(targetUrl);
  } catch {
    return false;
  }
  if (base.protocol !== 'http:' && base.protocol !== 'https:') return false;
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return false;
  if (base.protocol === 'https:' && target.protocol !== 'https:') return false;
  return base.host === target.host;
}

/**
 * UTF-8 safe Base64 Basic Auth token without deprecated `unescape()`.
 */
export function encodeBasicAuthToken(username: string, password: string): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function buildScopedAuthHeaders(
  auth: { username?: string; password?: string } | undefined,
  baseUrl: string,
  targetUrl: string
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/opds+json, application/atom+xml, application/xml, text/xml, */*',
  };
  if (auth?.username?.trim() && isSameOriginAuthTarget(baseUrl, targetUrl)) {
    headers.Authorization = `Basic ${encodeBasicAuthToken(
      auth.username.trim(),
      auth.password ?? ''
    )}`;
  }
  return headers;
}
