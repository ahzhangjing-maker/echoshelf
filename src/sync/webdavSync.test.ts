import { describe, expect, it } from 'vitest';
import {
  assertWebDavUrlAllowed,
  buildWebDavFileUrl,
  isPrivateNetworkHost,
} from './webdavSync';

describe('WebDAV endpoint safety (P1-05)', () => {
  it('allows https endpoints and local/LAN http endpoints', () => {
    expect(() => assertWebDavUrlAllowed('https://dav.example.com/remote.php/dav')).not.toThrow();
    for (const url of [
      'http://localhost:8080/dav',
      'http://127.0.0.1:8080',
      'http://192.168.1.10/dav',
      'http://10.0.0.5/dav',
      'http://172.20.1.2/dav',
      'http://nas.local/dav',
    ]) {
      expect(() => assertWebDavUrlAllowed(url)).not.toThrow();
    }
  });

  it('rejects plaintext http on public hosts and non-http(s) protocols', () => {
    expect(() => assertWebDavUrlAllowed('http://dav.example.com/dav')).toThrow(/HTTPS/);
    expect(() => assertWebDavUrlAllowed('http://localhost.evil.com/dav')).toThrow(/HTTPS/);
    expect(() => assertWebDavUrlAllowed('ftp://dav.example.com/dav')).toThrow();
    expect(() => assertWebDavUrlAllowed('not-a-url')).toThrow();
    expect(() => assertWebDavUrlAllowed('')).toThrow();
  });

  it('isPrivateNetworkHost rejects lookalike hostnames and out-of-range private ranges', () => {
    expect(isPrivateNetworkHost('localhost.evil.com')).toBe(false);
    expect(isPrivateNetworkHost('192.168.1.1')).toBe(true);
    expect(isPrivateNetworkHost('172.15.0.1')).toBe(false);
    expect(isPrivateNetworkHost('172.31.255.255')).toBe(true);
    expect(isPrivateNetworkHost('172.32.0.1')).toBe(false);
  });

  it('buildWebDavFileUrl validates the scheme then joins the remote path', () => {
    expect(buildWebDavFileUrl('https://dav.example.com/', '/sync.json')).toBe(
      'https://dav.example.com/sync.json'
    );
    expect(buildWebDavFileUrl('https://dav.example.com', 'sync.json')).toBe(
      'https://dav.example.com/sync.json'
    );
    expect(() => buildWebDavFileUrl('http://dav.example.com', '/sync.json')).toThrow();
  });
});
