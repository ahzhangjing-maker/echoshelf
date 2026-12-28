import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildScopedAuthHeaders,
  encodeBasicAuthToken,
  isLocalOrPrivateHostname,
  isLocalOrPrivateUrl,
  isSameOriginAuthTarget,
  sanitizeRemoteHttpUrl,
  sanitizeUrlFromFeed,
} from './remoteUrlSafety';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('remoteUrlSafety', () => {
  it('accepts normal http(s) URLs and normalizes them', () => {
    expect(sanitizeRemoteHttpUrl('https://example.com/books/a.epub?x=1')).toBe(
      'https://example.com/books/a.epub?x=1'
    );
    expect(sanitizeRemoteHttpUrl('  http://192.168.1.10:8080/feed.xml  ')).toBe(
      'http://192.168.1.10:8080/feed.xml'
    );
  });

  it('rejects dangerous protocols, credential URLs and malformed strings', () => {
    for (const bad of [
      'javascript:alert(1)',
      'file:///etc/hosts',
      'data:image/svg+xml,<svg/>',
      'blob:https://example.com/uuid',
      'https://user:pass@example.com/book.epub',
      'not a url',
      '',
    ]) {
      expect(sanitizeRemoteHttpUrl(bad), bad).toBeUndefined();
    }
  });

  it('rejects Tauri asset.localhost / tauri.localhost only on desktop', () => {
    const desktopUrl = 'http://asset.localhost/etc/hosts';
    expect(sanitizeRemoteHttpUrl(desktopUrl)).toBe(desktopUrl);
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
    expect(sanitizeRemoteHttpUrl(desktopUrl)).toBeUndefined();
    expect(sanitizeRemoteHttpUrl('http://tauri.localhost/secret')).toBeUndefined();
  });

  it('scopes Basic Auth to same-origin without protocol downgrade', () => {
    const base = 'https://catalog.example.com/opds';
    expect(isSameOriginAuthTarget(base, 'https://catalog.example.com/books/1.epub')).toBe(true);
    expect(isSameOriginAuthTarget(base, 'http://catalog.example.com/books/1.epub')).toBe(false);
    expect(isSameOriginAuthTarget(base, 'https://evil.example.com/books/1.epub')).toBe(false);
    expect(isSameOriginAuthTarget(base, 'https://catalog.example.com:8443/books/1.epub')).toBe(false);

    const auth = { username: '张景', password: 'p@ss' };
    const same = buildScopedAuthHeaders(auth, base, 'https://catalog.example.com/download');
    expect(same.Authorization).toBe(`Basic ${encodeBasicAuthToken('张景', 'p@ss')}`);
    const cross = buildScopedAuthHeaders(auth, base, 'https://other.org/download');
    expect(cross.Authorization).toBeUndefined();
    const downgrade = buildScopedAuthHeaders(auth, base, 'http://catalog.example.com/download');
    expect(downgrade.Authorization).toBeUndefined();
  });

  it('encodes UTF-8 Basic Auth credentials via TextEncoder (no unescape)', () => {
    const token = encodeBasicAuthToken('用户', '密码');
    const decoded = new TextDecoder().decode(
      Uint8Array.from(atob(token), (c) => c.charCodeAt(0))
    );
    expect(decoded).toBe('用户:密码');
  });

  it('detects loopback / private / link-local / ULA hosts', () => {
    for (const host of [
      'localhost',
      'api.localhost',
      'printer.local',
      'metadata.internal',
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.10',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      '::',
      'fd00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
    ]) {
      expect(isLocalOrPrivateHostname(host), host).toBe(true);
    }
    for (const host of ['example.com', '8.8.8.8', '172.32.0.1', 'cdn.example.org', '::ffff:8.8.8.8']) {
      expect(isLocalOrPrivateHostname(host), host).toBe(false);
    }
    expect(isLocalOrPrivateUrl('https://example.com/feed.xml')).toBe(false);
    expect(isLocalOrPrivateUrl('http://127.0.0.1:8880/audio.mp3')).toBe(true);
    expect(isLocalOrPrivateUrl('not a url')).toBe(false);
  });

  it('strips local targets embedded in public feeds but allows self-hosted local feeds', () => {
    // Public feed → localhost / LAN / cloud metadata links are rejected (SSRF guard).
    expect(sanitizeUrlFromFeed('http://127.0.0.1:8080/admin', 'https://feeds.example.com/rss.xml')).toBeUndefined();
    expect(sanitizeUrlFromFeed('http://192.168.1.1/status', 'https://feeds.example.com/rss.xml')).toBeUndefined();
    expect(sanitizeUrlFromFeed('http://169.254.169.254/latest/meta-data/', 'https://feeds.example.com/rss.xml')).toBeUndefined();
    // Normal public links are kept.
    expect(sanitizeUrlFromFeed('https://cdn.example.com/ep1.mp3', 'https://feeds.example.com/rss.xml')).toBe(
      'https://cdn.example.com/ep1.mp3'
    );
    // A feed served from a LAN / localhost address may link to sibling local resources.
    expect(sanitizeUrlFromFeed('http://192.168.1.10:8080/books/1.epub', 'http://192.168.1.10:8080/opds')).toBe(
      'http://192.168.1.10:8080/books/1.epub'
    );
    // Explicit opt-out still works for directly configured URLs.
    expect(sanitizeRemoteHttpUrl('http://127.0.0.1:8080/feed.xml', { allowLocal: false })).toBeUndefined();
  });
});
