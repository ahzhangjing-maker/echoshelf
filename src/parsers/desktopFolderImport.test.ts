import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScannedLocalFile } from '../utils/desktopBridge';

const mocks = vi.hoisted(() => ({
  pickDesktopFolder: vi.fn(),
  scanDesktopFolder: vi.fn(),
  readDesktopFileBytes: vi.fn(),
  readDesktopM4bMetadataBytes: vi.fn(),
  parseM4bBuffer: vi.fn(),
  importTxtFile: vi.fn(),
}));

vi.mock('../utils/desktopBridge', () => ({
  pickDesktopFolder: mocks.pickDesktopFolder,
  scanDesktopFolder: mocks.scanDesktopFolder,
  readDesktopFileBytes: mocks.readDesktopFileBytes,
  readDesktopM4bMetadataBytes: mocks.readDesktopM4bMetadataBytes,
}));

vi.mock('./m4bParser', () => ({
  parseM4bBuffer: mocks.parseM4bBuffer,
}));

vi.mock('./localImport', () => ({
  importTxtFile: mocks.importTxtFile,
  importEpubFile: vi.fn(),
}));

vi.mock('./ebookParsers', () => ({
  importPdfFile: vi.fn(),
  importDocxFile: vi.fn(),
  importMobiFile: vi.fn(),
}));

import { pickAndImportDesktopFolder } from './desktopFolderImport';

describe('pickAndImportDesktopFolder', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns null when user cancels folder picker', async () => {
    mocks.pickDesktopFolder.mockResolvedValue(null);
    await expect(pickAndImportDesktopFolder()).resolves.toBeNull();
  });

  it('throws a clear error when scanned folder has no supported files', async () => {
    mocks.pickDesktopFolder.mockResolvedValue('/books/empty');
    mocks.scanDesktopFolder.mockResolvedValue([]);
    await expect(pickAndImportDesktopFolder()).rejects.toThrow(/未发现受支持/);
  });

  it('groups multi-file audio naturally with zero-copy localFilePath and skips unreadable ebooks', async () => {
    const files: ScannedLocalFile[] = [
      { path: '/books/sci-fi/ep10.mp3', name: 'ep10.mp3', ext: 'mp3', sizeBytes: 320_000, parentDir: '三体广播剧' },
      { path: '/books/sci-fi/ep2.mp3', name: 'ep2.mp3', ext: 'mp3', sizeBytes: 160_000, parentDir: '三体广播剧' },
      { path: '/books/sci-fi/broken.txt', name: 'broken.txt', ext: 'txt', sizeBytes: 100, parentDir: '三体广播剧' },
    ];
    mocks.pickDesktopFolder.mockResolvedValue('/books/sci-fi');
    mocks.scanDesktopFolder.mockResolvedValue(files);
    mocks.readDesktopFileBytes.mockRejectedValue(new Error('permission denied'));

    const res = await pickAndImportDesktopFolder();
    expect(res).not.toBeNull();
    expect(res!.books).toHaveLength(1);
    expect(res!.books[0].title).toBe('三体广播剧');
    expect(res!.books[0].chapters.map((c) => c.title)).toEqual(['ep2', 'ep10']);
    expect(res!.books[0].chapters[0].localFilePath).toBe('/books/sci-fi/ep2.mp3');
  });

  it('unpacks single M4B embedded chapters via zero-copy metadata read', async () => {
    const files: ScannedLocalFile[] = [
      { path: '/books/dune/Dune.m4b', name: 'Dune.m4b', ext: 'm4b', sizeBytes: 80_000_000, parentDir: 'dune' },
    ];
    mocks.pickDesktopFolder.mockResolvedValue('/books/dune');
    mocks.scanDesktopFolder.mockResolvedValue(files);
    mocks.readDesktopM4bMetadataBytes.mockResolvedValue(new Uint8Array([1, 2, 3]));
    mocks.parseM4bBuffer.mockReturnValue({
      title: 'Dune',
      author: 'Frank Herbert',
      durationSec: 3600,
      chapters: [
        { title: 'Book I', startSec: 0, endSec: 1800, durationSec: 1800 },
        { title: 'Book II', startSec: 1800, endSec: 3600, durationSec: 1800 },
      ],
    });

    const res = await pickAndImportDesktopFolder();
    expect(res!.books).toHaveLength(1);
    expect(res!.books[0].title).toBe('Dune');
    expect(res!.books[0].author).toBe('Frank Herbert');
    expect(res!.books[0].chapters).toHaveLength(2);
    expect(res!.books[0].chapters[1].startSec).toBe(1800);
    expect(res!.books[0].chapters[1].localFilePath).toBe('/books/dune/Dune.m4b');
  });
});
