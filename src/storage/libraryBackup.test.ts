import { describe, expect, it } from 'vitest';
import type { Book, PlayerSettings } from '../types/book';
import { createLibraryBackup, parseLibraryBackup } from './libraryBackup';
import { DEFAULT_SETTINGS } from './libraryStore';

function makeBook(overrides?: Partial<Book>): Book {
  return {
    id: 'bk-1',
    title: 'Backup Test Book',
    author: 'Tester',
    narrator: 'System',
    description: 'desc',
    language: 'zh-CN',
    tags: [],
    sourceKind: 'local-txt',
    copyrightStatus: 'personal-local',
    coverPalette: ['#4F46E5', '#1E1B4B', '#EEF2FF'],
    chapters: [
      {
        id: 'ch-1',
        index: 0,
        title: 'Chapter 1',
        audioUrl: 'https://abs.example.com/api/items/1/file/2?token=abs-secret-url-token',
        durationSec: 120,
      },
    ],
    totalDurationSec: 120,
    isFavorite: false,
    addedAt: 1700000000000,
    progress: {
      chapterIndex: 0,
      positionSec: 0,
      sentenceIndex: 0,
      mode: 'audio',
      completedChapters: [],
      percent: 0,
    },
    ...overrides,
  };
}

describe('libraryBackup', () => {
  it('strips all API keys, passwords, and Audiobookshelf URL tokens on export', () => {
    const settings: PlayerSettings = {
      ...DEFAULT_SETTINGS,
      ttsConfig: { ...DEFAULT_SETTINGS.ttsConfig, compatApiKey: 'sk-tts-secret' },
      aiConfig: { ...DEFAULT_SETTINGS.aiConfig, apiKey: 'sk-ai-secret' },
      webdavConfig: { ...DEFAULT_SETTINGS.webdavConfig, password: 'dav-password' },
      audiobookshelfConfig: {
        ...DEFAULT_SETTINGS.audiobookshelfConfig,
        apiToken: 'abs-token-secret',
      },
    };

    const backup = createLibraryBackup({
      books: [
        makeBook({
          sourceKind: 'audiobookshelf',
          coverUrl: 'https://abs.example.com/api/items/1/cover?token=abs-cover-token',
        }),
      ],
      notes: [],
      dailyStats: [],
      history: [],
      settings,
    });

    const serialized = JSON.stringify(backup);
    expect(backup.app).toBe('EchoShelf');
    expect(backup.schemaVersion).toBe(2);
    expect(backup.settings.ttsConfig.compatApiKey).toBe('');
    expect(backup.settings.aiConfig.apiKey).toBe('');
    expect(backup.settings.webdavConfig.password).toBe('');
    expect(backup.settings.audiobookshelfConfig.apiToken).toBe('');
    expect(serialized).not.toContain('sk-tts-secret');
    expect(serialized).not.toContain('sk-ai-secret');
    expect(serialized).not.toContain('dav-password');
    expect(serialized).not.toContain('abs-token-secret');
    expect(serialized).not.toContain('abs-secret-url-token');
    expect(serialized).not.toContain('abs-cover-token');
  });

  it('rejects malformed JSON, wrong app/version, or missing required arrays', () => {
    expect(() => parseLibraryBackup('{invalid')).toThrow(/JSON/);
    expect(() => parseLibraryBackup('null')).toThrow(/格式无效/);
    expect(() => parseLibraryBackup(JSON.stringify({ app: 'OtherApp', schemaVersion: 2 }))).toThrow(
      /不支持的备份文件版本/
    );
    expect(() =>
      parseLibraryBackup(JSON.stringify({ app: 'EchoShelf', schemaVersion: 99, books: [], notes: [] }))
    ).toThrow(/不支持的备份文件版本/);
    expect(() =>
      parseLibraryBackup(JSON.stringify({ app: 'EchoShelf', schemaVersion: 2, books: 'bad', notes: [] }))
    ).toThrow(/缺少必需/);
  });

  it('migrates v1 backup payload and ignores array-shaped optional map fields', () => {
    const v1Raw = JSON.stringify({
      app: 'EchoShelf',
      schemaVersion: 1,
      books: [makeBook()],
      notes: [],
      readerState: ['bad'],
      bookSpeeds: ['bad'],
      lyricsOffsets: ['bad'],
    });

    const parsed = parseLibraryBackup(v1Raw);
    expect(parsed.schemaVersion).toBe(2);
    expect(parsed.books).toHaveLength(1);
    expect(parsed.dailyStats).toEqual([]);
    expect(parsed.readerState).toBeUndefined();
    expect(parsed.bookSpeeds).toBeUndefined();
    expect(parsed.lyricsOffsets).toBeUndefined();
  });
});
