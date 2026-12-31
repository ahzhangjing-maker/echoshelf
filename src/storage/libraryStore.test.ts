// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Book } from '../types/book';
import {
  DEFAULT_SETTINGS,
  createLibraryBackup,
  loadInitialSnapshot,
  mergeMusicBackupSlices,
  onStorageWriteError,
  parseLibraryBackup,
  restoreMusicBackupSlice,
  saveBooks,
  saveNotes,
  saveSettings,
} from './libraryStore';
import { KEY_BOOKS } from './migrations';

function makeBook(overrides: Partial<Book> = {}): Book {
  return {
    id: 'book-1',
    title: 'Test Book',
    author: 'Author',
    description: 'desc',
    language: 'zh-CN',
    tags: [],
    sourceKind: 'local-txt',
    coverPalette: ['#111', '#222', '#333'],
    chapters: [
      {
        id: 'ch-1',
        index: 0,
        title: 'Chapter 1',
        hasStoredText: true,
        textContent: 'large inline text that should be stripped from localStorage',
      },
      { id: 'ch-2', index: 1, title: 'Chapter 2', textContent: 'small inline text' },
    ],
    totalDurationSec: 100,
    isFavorite: false,
    addedAt: 1,
    progress: {
      chapterIndex: 0,
      positionSec: 0,
      sentenceIndex: 0,
      mode: 'tts',
      completedChapters: [],
      percent: 0,
    },
    ...overrides,
  };
}

describe('libraryStore persistence', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('saveBooks strips textContent only for chapters whose text lives in IndexedDB', () => {
    saveBooks([makeBook()]);
    const stored = JSON.parse(localStorage.getItem(KEY_BOOKS) ?? '[]') as Book[];
    expect(stored[0].chapters[0].textContent).toBeUndefined();
    expect(stored[0].chapters[0].hasStoredText).toBe(true);
    expect(stored[0].chapters[1].textContent).toBe('small inline text');
  });

  it('loadInitialSnapshot starts with an empty bookshelf on a fresh install', () => {
    const snap = loadInitialSnapshot();
    expect(snap.books).toHaveLength(0);
    expect(snap.activeBook).toBeNull();
    expect(snap.activeBookId).toBeNull();
    expect(snap.settings.theme).toBe('paper');
    expect(snap.collections.length).toBeGreaterThan(0);
  });

  it('loadInitialSnapshot strips legacy builtin-demo books once while keeping user books', () => {
    saveBooks([
      makeBook({ id: 'demo-1', sourceKind: 'builtin-demo', title: 'Demo Book' }),
      makeBook({ id: 'user-1', sourceKind: 'local-epub', title: 'User Book' }),
    ]);
    const snap = loadInitialSnapshot();
    expect(snap.books.map((b) => b.id)).toEqual(['user-1']);
    expect(snap.activeBook?.id).toBe('user-1');
  });

  it('loadInitialSnapshot falls back to the first book when the stored active id is stale', () => {
    saveBooks([makeBook({ id: 'book-a' }), makeBook({ id: 'book-b' })]);
    localStorage.setItem('echoshelf_active_book_v1', 'missing-book');
    const snap = loadInitialSnapshot();
    expect(snap.activeBookId).toBe('book-a');
    expect(snap.activeBook?.id).toBe('book-a');
  });

  it('settings round-trip preserves user values and deep-merges new defaults', () => {
    saveSettings({ ...DEFAULT_SETTINGS, theme: 'vinyl', ttsRate: 1.35 });
    const snap = loadInitialSnapshot();
    expect(snap.settings.theme).toBe('vinyl');
    expect(snap.settings.ttsRate).toBe(1.35);
    expect(snap.settings.ttsConfig.primaryEngine).toBe('browser-web-speech');
    expect(snap.settings.shortcuts.togglePlay).toBe('Space');
  });

  it('notifies listeners when localStorage rejects a write (quota exceeded)', () => {
    const seen: Array<{ ok: boolean; quotaExceeded?: boolean }> = [];
    const off = onStorageWriteError((r) => seen.push(r));
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('quota', 'QuotaExceededError');
      },
      removeItem: () => {},
      clear: () => {},
    });
    try {
      saveNotes([]);
    } finally {
      off();
      warnSpy.mockRestore();
      vi.unstubAllGlobals();
    }
    expect(seen).toHaveLength(1);
    expect(seen[0].ok).toBe(false);
    expect(seen[0].quotaExceeded).toBe(true);
  });

  it('createLibraryBackup strips API keys, passwords, tokens and credential-bearing URLs', () => {
    const book = makeBook({
      sourceUrl: 'https://abs.example.com/api/items/1?token=secret-token',
      chapters: [
        {
          id: 'ch-1',
          index: 0,
          title: 'Chapter 1',
          audioUrl: 'https://abs.example.com/audio/1.mp3?token=secret-token',
        },
      ],
    });
    const payload = createLibraryBackup({
      books: [book],
      notes: [],
      dailyStats: [],
      history: [],
      settings: {
        ...DEFAULT_SETTINGS,
        ttsConfig: { ...DEFAULT_SETTINGS.ttsConfig, compatApiKey: 'sk-tts' },
        aiConfig: { ...DEFAULT_SETTINGS.aiConfig, apiKey: 'sk-ai' },
        webdavConfig: { ...DEFAULT_SETTINGS.webdavConfig, password: 'dav-pass' },
        audiobookshelfConfig: { ...DEFAULT_SETTINGS.audiobookshelfConfig, apiToken: 'abs-token' },
      },
      collections: ['c1'],
    });
    expect(payload.app).toBe('EchoShelf');
    expect(payload.schemaVersion).toBe(2);
    expect(payload.settings.ttsConfig.compatApiKey).toBe('');
    expect(payload.settings.aiConfig.apiKey).toBe('');
    expect(payload.settings.webdavConfig.password).toBe('');
    expect(payload.settings.audiobookshelfConfig.apiToken).toBe('');
    expect(payload.books[0].sourceUrl).not.toContain('secret-token');
    expect(payload.books[0].chapters[0].audioUrl).not.toContain('secret-token');
    expect(payload.collections).toEqual(['c1']);
  });

  it('parseLibraryBackup rejects malformed payloads with descriptive errors', () => {
    expect(() => parseLibraryBackup('not json')).toThrow(/JSON/);
    expect(() => parseLibraryBackup('null')).toThrow(/无效/);
    expect(() => parseLibraryBackup(JSON.stringify({ app: 'Other', schemaVersion: 2 }))).toThrow(
      /不支持/
    );
    expect(() => parseLibraryBackup(JSON.stringify({ app: 'EchoShelf', schemaVersion: 2 }))).toThrow(
      /缺少/
    );
  });

  it('parseLibraryBackup migrates v1 backups and fills defaults', () => {
    const payload = parseLibraryBackup(
      JSON.stringify({
        app: 'EchoShelf',
        schemaVersion: 1,
        exportedAt: '2026-01-01T00:00:00.000Z',
        books: [
          {
            id: 'legacy',
            title: 'Legacy',
            author: 'A',
            description: '',
            language: 'zh-CN',
            tags: [],
            sourceKind: 'local-txt',
            coverPalette: ['#000', '#111', '#222'],
            chapters: [],
            totalDurationSec: 0,
            isFavorite: false,
            addedAt: 1,
            progress: {
              chapterIndex: 0,
              positionSec: 0,
              sentenceIndex: 0,
              mode: 'tts',
              completedChapters: [],
              percent: 0,
            },
          },
        ],
        notes: [],
        settings: { theme: 'sepia' },
      })
    );
    expect(payload.schemaVersion).toBe(2);
    expect(payload.books[0].copyrightStatus).toBeTruthy();
    expect(payload.settings.theme).toBe('sepia');
    expect(payload.settings.ttsConfig.compatBaseUrl).toBe('http://localhost:8880/v1');
    expect(payload.dailyStats).toEqual([]);
    expect(payload.history).toEqual([]);
  });

  it('merges and restores musicSync EQ presets and custom bands safely', () => {
    const mergedFromRemote = mergeMusicBackupSlices(
      { sources: [], playlists: [], tracks: [], favoriteIds: [], eqPreset: 'flat' },
      {
        sources: [],
        playlists: [],
        tracks: [],
        favoriteIds: ['fav-1'],
        eqPreset: 'custom',
        eqCustomBands: [2, 1, 0, 0, 0, 0, 0, 0, 1, 2],
      }
    );
    expect(mergedFromRemote.eqPreset).toBe('custom');
    expect(mergedFromRemote.eqCustomBands).toHaveLength(10);

    const mergedKeepLocal = mergeMusicBackupSlices(
      {
        sources: [],
        playlists: [],
        tracks: [],
        favoriteIds: [],
        eqPreset: 'bass',
        eqCustomBands: [5, 4, 3, 0, 0, 0, 0, 0, 0, 0],
      },
      { sources: [], playlists: [], tracks: [], favoriteIds: [], eqPreset: 'vocal' }
    );
    expect(mergedKeepLocal.eqPreset).toBe('bass');

    restoreMusicBackupSlice(mergedFromRemote, 'replace');
    restoreMusicBackupSlice(mergedKeepLocal, 'merge');
  });
});
