import { describe, expect, it, vi } from 'vitest';

const { nativeFetchMock } = vi.hoisted(() => ({ nativeFetchMock: vi.fn() }));
vi.mock('./nativeFetch', () => ({ nativeFetch: nativeFetchMock }));

import { accumulateDailyStat } from '../context/playbackStatsHelpers';
import { decodeSmartText, importTxtFile } from '../parsers/localImport';
import { DEFAULT_SETTINGS, loadInitialSnapshot } from '../storage/libraryStore';
import {
  CURRENT_SCHEMA_VERSION,
  runStorageMigrations,
} from '../storage/migrations';
import { buildWebDavFileUrl, testWebDavConnection } from '../sync/webdavSync';

function installMockStorage(seed: Record<string, string>, ignoreSetKeys: string[] = []) {
  const store = new Map<string, string>(Object.entries(seed));
  const calls: string[] = [];
  const storage = {
    getItem: (key: string) => {
      calls.push(key);
      return store.has(key) ? (store.get(key) as string) : null;
    },
    setItem: (key: string, value: string) => {
      if (ignoreSetKeys.includes(key)) return;
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
  const original = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  return {
    store,
    calls,
    restore: () => {
      Object.defineProperty(globalThis, 'localStorage', {
        value: original,
        configurable: true,
      });
    },
  };
}

describe('P2-02 storage migration guards & WebDAV probing', () => {
  it('tolerates [null] book entries and a "null" settings payload without throwing', () => {
    const mock = installMockStorage({
      echoshelf_books_v1: '[null]',
      echoshelf_settings_v1: 'null',
    });
    try {
      const res = runStorageMigrations(DEFAULT_SETTINGS);
      expect(res.migrated).toBe(true);
      expect(res.version).toBe(CURRENT_SCHEMA_VERSION);
      // Invalid books payload is left untouched rather than overwritten with nulls.
      expect(mock.store.get('echoshelf_books_v1')).toBe('[null]');
      const settings = JSON.parse(mock.store.get('echoshelf_settings_v1') as string);
      expect(settings.theme).toBe(DEFAULT_SETTINGS.theme);
      expect(settings.shortcuts.togglePlay).toBe('Space');
    } finally {
      mock.restore();
    }
  });

  it('keeps the original payload when stored JSON is malformed', () => {
    const mock = installMockStorage({ echoshelf_books_v1: '{not-json' });
    try {
      const res = runStorageMigrations(DEFAULT_SETTINGS);
      expect(res.migrated).toBe(true);
      expect(mock.store.get('echoshelf_books_v1')).toBe('{not-json');
    } finally {
      mock.restore();
    }
  });

  it('does not report success when the schema version cannot be persisted', () => {
    const mock = installMockStorage(
      { echoshelf_settings_v1: '{"theme":"sepia"}' },
      ['echoshelf_schema_version']
    );
    try {
      const res = runStorageMigrations(DEFAULT_SETTINGS);
      expect(res.migrated).toBe(false);
      expect(res.version).toBe(1);
    } finally {
      mock.restore();
    }
  });

  it('never turns "/" or trailing-slash remotePath into a directory URL', () => {
    expect(buildWebDavFileUrl('https://dav.example.com/root/', '/')).toBe(
      'https://dav.example.com/root/echoshelf-sync.json'
    );
    expect(buildWebDavFileUrl('https://dav.example.com/root', 'sync/')).toBe(
      'https://dav.example.com/root/sync'
    );
  });

  const resp = (status: number) =>
    ({ status, ok: status >= 200 && status < 300 }) as unknown as Response;
  const davConfig = {
    ...DEFAULT_SETTINGS.webdavConfig,
    endpointUrl: 'https://dav.example.com/root',
    username: 'u',
    password: 'p',
    remotePath: '/echoshelf-sync.json',
  };

  it('explicitly falls back to HEAD then OPTIONS when PROPFIND returns 405', async () => {
    nativeFetchMock.mockReset();
    nativeFetchMock
      .mockResolvedValueOnce(resp(405))
      .mockResolvedValueOnce(resp(405))
      .mockResolvedValueOnce(resp(200));
    const out = await testWebDavConnection(davConfig);
    expect(out.ok).toBe(true);
    expect(nativeFetchMock.mock.calls.map((c) => (c[1] as RequestInit).method)).toEqual([
      'PROPFIND',
      'HEAD',
      'OPTIONS',
    ]);
  });

  it('does not report HTTP 405 as success when all fallbacks also return 405', async () => {
    nativeFetchMock.mockReset();
    nativeFetchMock.mockResolvedValue(resp(405));
    const out = await testWebDavConnection(davConfig);
    expect(out.ok).toBe(false);
  });

  it('treats 207 Multi-Status as connected and 401 as an auth failure', async () => {
    nativeFetchMock.mockReset();
    nativeFetchMock.mockResolvedValueOnce(resp(207));
    expect((await testWebDavConnection(davConfig)).ok).toBe(true);

    nativeFetchMock.mockReset();
    nativeFetchMock.mockResolvedValueOnce(resp(401));
    const authFail = await testWebDavConnection(davConfig);
    expect(authFail.ok).toBe(false);
    expect(authFail.message).toContain('鉴权失败');
    expect(nativeFetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('P2-03 stats snapshot & session counting', () => {
  it('increments sessions on every new playback session on the same day', () => {
    const day = '2026-12-27';
    let stats = accumulateDailyStat([], day, 0, false, true);
    expect(stats).toHaveLength(1);
    expect(stats[0]).toMatchObject({ date: day, seconds: 0, sessions: 1, chaptersCompleted: 0 });

    stats = accumulateDailyStat(stats, day, 5, false, false);
    stats = accumulateDailyStat(stats, day, 5, false, false);
    expect(stats[0]).toMatchObject({ seconds: 10, sessions: 1 });

    stats = accumulateDailyStat(stats, day, 0, false, true);
    expect(stats[0]).toMatchObject({ seconds: 10, sessions: 2 });
  });

  it('reads the books key only once while building the initial snapshot', () => {
    // Pre-set schema version 2 so the one-time migration does not probe keys again.
    const mock = installMockStorage({
      echoshelf_schema_version: '2',
      echoshelf_books_v1: JSON.stringify([
        { id: 'b1', title: 'T', chapters: [] },
        { id: 'b2', title: 'T2', chapters: [] },
      ]),
    });
    try {
      const snap = loadInitialSnapshot();
      expect(mock.calls.filter((k) => k === 'echoshelf_books_v1')).toHaveLength(1);
      expect(snap.books).toHaveLength(2);
      expect(snap.activeBookId).toBe('b1');
      expect(snap.activeBook?.id).toBe('b1');
    } finally {
      mock.restore();
    }
  });
});

describe('P2-04 TXT decoding boundaries', () => {
  const utf16leBuffer = (text: string): ArrayBuffer => {
    const arr = new Uint8Array(2 + text.length * 2);
    arr[0] = 0xff;
    arr[1] = 0xfe;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      arr[2 + i * 2] = code & 0xff;
      arr[2 + i * 2 + 1] = code >> 8;
    }
    return arr.buffer;
  };
  const utf16beBuffer = (text: string): ArrayBuffer => {
    const arr = new Uint8Array(2 + text.length * 2);
    arr[0] = 0xfe;
    arr[1] = 0xff;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      arr[2 + i * 2] = code >> 8;
      arr[2 + i * 2 + 1] = code & 0xff;
    }
    return arr.buffer;
  };

  it('decodes UTF-16LE / UTF-16BE BOM TXT without mojibake', async () => {
    const le = await decodeSmartText(new File([utf16leBuffer('第一章 回声')], 'le.txt'));
    expect(le).toBe('第一章 回声');
    const be = await decodeSmartText(new File([utf16beBuffer('第一章 回声')], 'be.txt'));
    expect(be).toBe('第一章 回声');
  });

  it('strips the UTF-8 BOM and still decodes legacy GB18030 Chinese', async () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('hello')]);
    expect(await decodeSmartText(new File([bom.buffer], 'bom.txt'))).toBe('hello');

    const gbk = new Uint8Array([0xc4, 0xe3, 0xba, 0xc3]); // 你好 in GB18030
    expect(await decodeSmartText(new File([gbk.buffer], 'gbk.txt'))).toBe('你好');
  });

  it('rejects whitespace-only or empty TXT files', async () => {
    await expect(importTxtFile(new File(['   \n\t '], 'blank.txt'))).rejects.toThrow();
    await expect(importTxtFile(new File([], 'empty.txt'))).rejects.toThrow();
  });
});
