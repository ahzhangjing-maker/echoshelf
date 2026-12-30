// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';

const savedBlobs = new Map<string, Blob>();

vi.mock('../storage/mediaDb', async () => {
  const actual = await vi.importActual<typeof import('../storage/mediaDb')>('../storage/mediaDb');
  return {
    ...actual,
    saveAudioBlobs: vi.fn(async (entries: ReadonlyArray<readonly [string, Blob]>) => {
      for (const [key, blob] of entries) {
        savedBlobs.set(key, blob);
      }
    }),
  };
});

import { importLocalAudioFiles, importLocalAudioZip, isAudiobookZipFile } from './localImport';

// 1x1 transparent PNG bytes
const TINY_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

describe('importLocalAudioZip (Safe .zip audiobook archive importer)', () => {
  beforeEach(() => {
    savedBlobs.clear();
    // Make probeAudioDuration resolve immediately in happy-dom
    class MockAudio {
      preload = '';
      duration = 120;
      onloadedmetadata: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_val: string) {
        queueMicrotask(() => this.onloadedmetadata?.());
      }
    }
    vi.stubGlobal('Audio', MockAudio);
    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => 'blob:mock-audio');
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-audio');
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    }
  });

  it('extracts audio tracks sorted by naturalCompare, skips macOS junk, and extracts cover.png', async () => {
    const zip = new JSZip();
    zip.file('book/Chapter 10.mp3', new Uint8Array([1, 2, 3, 4]));
    zip.file('book/Chapter 2.m4a', new Uint8Array([5, 6, 7, 8]));
    zip.file('book/Chapter 1.opus', new Uint8Array([9, 10, 11, 12]));
    zip.file('book/notes.txt', 'ignored text');
    zip.file('__MACOSX/book/._Chapter 1.mp3', new Uint8Array([0, 0]));
    zip.file('cover.png', TINY_PNG);

    const bytes = await zip.generateAsync({ type: 'arraybuffer' });
    const file = new File([bytes], '人类简史有声版.zip', { type: 'application/zip' });

    expect(isAudiobookZipFile(file)).toBe(true);
    const book = await importLocalAudioFiles([file]);

    expect(book.title).toBe('人类简史有声版');
    expect(book.sourceKind).toBe('local-audio');
    expect(book.chapters.map((c) => c.title)).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 10']);
    expect(book.chapters.every((c) => Boolean(c.localBlobKey))).toBe(true);
    expect(book.totalDurationSec).toBe(360);
    expect(savedBlobs.size).toBe(3);
    expect(book.coverUrl).toMatch(/^data:image\/png;base64,/);
  });

  it('rejects oversized .zip archives upfront with a clear Chinese error without hanging', async () => {
    const zip = new JSZip();
    zip.file('01.mp3', new Uint8Array(64 * 1024));
    const bytes = await zip.generateAsync({ type: 'arraybuffer', compression: 'STORE' });
    const file = new File([bytes], 'huge-book.zip', { type: 'application/zip' });

    await expect(
      importLocalAudioZip(file, undefined, { maxTotalBytes: 32 * 1024, maxEntryBytes: 32 * 1024 })
    ).rejects.toThrow(/超出单次安全导入上限/);
  });

  it('rejects .zip archives containing path traversal entries', async () => {
    const zip = new JSZip();
    zip.file('../outside.mp3', new Uint8Array([1, 2, 3]));
    const bytes = await zip.generateAsync({ type: 'arraybuffer' });
    const file = new File([bytes], 'unsafe.zip', { type: 'application/zip' });

    await expect(importLocalAudioZip(file)).rejects.toThrow(/路径穿越/);
  });

  it('rejects .zip archives that contain no supported audio files', async () => {
    const zip = new JSZip();
    zip.file('readme.txt', 'no audio here');
    const bytes = await zip.generateAsync({ type: 'arraybuffer' });
    const file = new File([bytes], 'empty-audio.zip', { type: 'application/zip' });

    await expect(importLocalAudioZip(file)).rejects.toThrow(/未找到支持的音频文件/);
  });
});
