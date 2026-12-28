import { isTauriDesktop } from './nativeFetch';

function isPrivateIpv4(host: string): boolean {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // link-local
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a >= 224) return true; // multicast / reserved / broadcast
  return false;
}

/**
 * True for loopback, private (RFC1918), CGNAT, link-local, ULA and `.local` / `.internal`
 * hostnames. Used to stop links embedded in untrusted remote feeds from reaching local
 * services (SSRF) when the desktop build proxies requests through Rust.
 */
export function isLocalOrPrivateHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  if (h === '::1' || h === '::') return true;
  if (h.includes(':')) {
    if (/^f[cd][0-9a-f]{2}:/.test(h)) return true; // fc00::/7 unique local
    if (/^fe[89ab][0-9a-f]:/.test(h)) return true; // fe80::/10 link-local
    const mapped = h.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (mapped) return isPrivateIpv4(mapped[1]);
    return false;
  }
  return isPrivateIpv4(h);
}

export function isLocalOrPrivateUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  try {
    return isLocalOrPrivateHostname(new URL(raw.trim()).hostname);
  } catch {
    return false;
  }
}

export interface SanitizeRemoteUrlOptions {
  /**
   * Whether loopback / LAN targets are acceptable. Defaults to true for URLs the user
   * typed or configured directly (self-hosted OPDS, local article fetch, ...).
   */
  allowLocal?: boolean;
}

/**
 * Rejects non-HTTP(S), credential-bearing, and desktop-internal URLs coming from
 * untrusted external catalogs (OPDS/RSS/CustomJSON/WebArticle).
 * Returns the normalized absolute URL, or undefined when unsafe.
 */
export function sanitizeRemoteHttpUrl(
  raw: string | undefined | null,
  options?: SanitizeRemoteUrlOptions
): string | undefined {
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
  if (options?.allowLocal === false && isLocalOrPrivateHostname(host)) {
    return undefined;
  }
  return parsed.toString();
}

/**
 * Sanitize a URL that was embedded in an untrusted feed/catalog. Local and private
 * targets are only allowed when the feed itself is served from a local/private origin
 * (i.e. the user is talking to a self-hosted server), never when a public feed points
 * back at localhost / RFC1918 / link-local addresses.
 */
export function sanitizeUrlFromFeed(
  raw: string | undefined | null,
  feedUrl: string | undefined | null
): string | undefined {
  return sanitizeRemoteHttpUrl(raw, { allowLocal: isLocalOrPrivateUrl(feedUrl) });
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
