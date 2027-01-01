import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createLibraryBackup,
  DEFAULT_SETTINGS,
  type EchoShelfBackupPayload,
} from '../storage/libraryStore';
import {
  assertWebDavUrlAllowed,
  buildWebDavFileUrl,
  isPrivateNetworkHost,
  previewWebDavSyncDiff,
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

describe('previewWebDavSyncDiff', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const baseConfig = {
    enabled: true,
    endpointUrl: 'https://dav.example.com/dav',
    username: 'u',
    password: 'p',
    remotePath: '/echoshelf-sync.json',
    autoSync: false,
  };

  const makePayload = (bookIds: string[], notesCount = 0): EchoShelfBackupPayload =>
    createLibraryBackup({
      books: bookIds.map((id) => ({
        id,
        title: `Book ${id}`,
        author: 'Author',
        coverColor: '#111',
        addedAt: 1000,
        chapters: [{ id: `${id}-c1`, title: 'Ch1', durationSec: 60 }],
        progress: { chapterIndex: 0, sentenceIndex: 0, positionSec: 0 },
      })) as unknown as EchoShelfBackupPayload['books'],
      notes: Array.from({ length: notesCount }, (_, i) => ({
        id: `n-${i}`,
        bookId: bookIds[0] ?? 'b1',
        chapterIndex: 0,
        quote: 'q',
        content: 'c',
        createdAt: 1000,
      })) as unknown as EchoShelfBackupPayload['notes'],
      dailyStats: [],
      history: [],
      settings: DEFAULT_SETTINGS,
    });

  it('returns remoteExists=false when remote returns 404', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
    const diff = await previewWebDavSyncDiff(baseConfig, makePayload(['b1', 'b2'], 3));
    expect(diff.remoteExists).toBe(false);
    expect(diff.localBooksCount).toBe(2);
    expect(diff.localOnlyBooks).toBe(2);
    expect(diff.remoteBooksCount).toBe(0);
    expect(diff.localNotesCount).toBe(3);
  });

  it('computes local-only, remote-only, and shared counts when remote snapshot exists', async () => {
    const remote = makePayload(['b2', 'b3', 'b4'], 5);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(remote), { status: 200 }))
    );
    const diff = await previewWebDavSyncDiff(baseConfig, makePayload(['b1', 'b2'], 2));
    expect(diff.remoteExists).toBe(true);
    expect(diff.localBooksCount).toBe(2);
    expect(diff.remoteBooksCount).toBe(3);
    expect(diff.localOnlyBooks).toBe(1);
    expect(diff.remoteOnlyBooks).toBe(2);
    expect(diff.sharedBooks).toBe(1);
    expect(diff.localNotesCount).toBe(2);
    expect(diff.remoteNotesCount).toBe(5);
  });

  it('throws clear error on 401/403 authentication failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 401 })));
    await expect(previewWebDavSyncDiff(baseConfig, makePayload(['b1']))).rejects.toThrow(/401/);
  });
});
