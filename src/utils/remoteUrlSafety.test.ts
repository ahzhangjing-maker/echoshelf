import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildScopedAuthHeaders,
  encodeBasicAuthToken,
  isSameOriginAuthTarget,
  sanitizeRemoteHttpUrl,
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
});
