import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import {
  audioBlobKey,
  cachedAudioKey,
  chapterTextKey,
  clearAllCachedAudio,
  clearBookCachedAudio,
  deleteAudioBlob,
  deleteAudioBlobs,
  deleteChapterText,
  deleteChapterTexts,
  getAudioBlob,
  getCachedAudioBreakdown,
  getChapterText,
  getChapterTexts,
  groupCachedAudioEntries,
  listAudioBlobKeys,
  listChapterTextKeys,
  saveAudioBlob,
  saveAudioBlobs,
  saveChapterText,
  saveChapterTexts,
} from './mediaDb';
import {
  cleanupBookMedia,
  cleanupChapterMediaDiff,
  cleanupOrphanedMedia,
} from './libraryStore';
import type { Book, BookChapter } from '../types/book';

function makeChapter(id: string, extra: Partial<BookChapter> = {}): BookChapter {
  return { id, index: 0, title: id, ...extra };
}

function makeBook(id: string, chapters: BookChapter[]): Book {
  return {
    id,
    title: id,
    author: 'tester',
    narrator: 'n',
    description: '',
    language: 'zh-CN',
    tags: [],
    sourceKind: 'local-audio',
    copyrightStatus: 'personal-local',
    coverPalette: ['#000', '#fff', '#999'] as [string, string, string],
    chapters,
    totalDurationSec: 0,
    isFavorite: false,
    addedAt: 0,
    progress: {
      chapterIndex: 0,
      positionSec: 0,
      sentenceIndex: 0,
      mode: 'audio',
      completedChapters: [],
      percent: 0,
    },
  };
}

describe('mediaDb robustness (P1-04)', () => {
  it('round-trips chapter text and audio blobs', async () => {
    await saveChapterText('txt:rt:1', 'hello');
    expect(await getChapterText('txt:rt:1')).toBe('hello');
    await deleteChapterText('txt:rt:1');
    expect(await getChapterText('txt:rt:1')).toBeNull();

    const blob = new Blob(['audio'], { type: 'audio/mpeg' });
    await saveAudioBlob('aud:rt:1', blob);
    const loaded = await getAudioBlob('aud:rt:1');
    expect(loaded).not.toBeNull();
    expect(loaded?.size).toBe(blob.size);
    await deleteAudioBlob('aud:rt:1');
    expect(await getAudioBlob('aud:rt:1')).toBeNull();
  });

  it('batch-saves, batch-reads, and batch-deletes records in single transactions', async () => {
    await saveChapterTexts([
      ['txt:batch:1', 'alpha'],
      ['txt:batch:2', 'beta'],
      ['txt:batch:3', 'gamma'],
    ]);
    const map = await getChapterTexts(['txt:batch:1', 'txt:batch:2', 'txt:batch:missing']);
    expect(map.size).toBe(2);
    expect(map.get('txt:batch:1')).toBe('alpha');
    expect(map.get('txt:batch:2')).toBe('beta');
    expect(map.has('txt:batch:missing')).toBe(false);

    expect(await deleteChapterTexts(['txt:batch:1', 'txt:batch:2', 'txt:batch:3'])).toBe(3);
    expect((await getChapterTexts(['txt:batch:1', 'txt:batch:2', 'txt:batch:3'])).size).toBe(0);

    await saveAudioBlobs([
      ['aud:batch:1', new Blob(['a'])],
      ['aud:batch:2', new Blob(['bb'])],
    ]);
    expect((await getAudioBlob('aud:batch:1'))?.size).toBe(1);
    expect((await getAudioBlob('aud:batch:2'))?.size).toBe(2);
    expect(await deleteAudioBlobs(['aud:batch:1', 'aud:batch:2'])).toBe(2);
    expect(await getAudioBlob('aud:batch:1')).toBeNull();
    expect(await getAudioBlob('aud:batch:2')).toBeNull();

    // Empty inputs are fast no-ops
    await expect(saveChapterTexts([])).resolves.toBeUndefined();
    await expect(saveAudioBlobs([])).resolves.toBeUndefined();
    expect((await getChapterTexts([])).size).toBe(0);
    expect(await deleteChapterTexts([])).toBe(0);
    expect(await deleteAudioBlobs([])).toBe(0);
  });

  it('does not cache a failed open — the next operation reopens successfully', async () => {
    // Fresh module instance so the previous tests' cached connection does not short-circuit openDb().
    vi.resetModules();
    const fresh = await import('./mediaDb');

    const originalOpen = indexedDB.open.bind(indexedDB);
    let shouldFail = true;
    const spy = vi.spyOn(indexedDB, 'open').mockImplementation(((
      name: string,
      version?: number
    ) => {
      if (shouldFail) {
        shouldFail = false;
        throw new Error('open exploded');
      }
      return originalOpen(name, version);
    }) as typeof indexedDB.open);

    try {
      await expect(fresh.saveChapterText('txt:fail:1', 'x')).rejects.toThrow('open exploded');
      await expect(fresh.saveChapterText('txt:fail:2', 'y')).resolves.toBeUndefined();
      expect(await fresh.getChapterText('txt:fail:2')).toBe('y');
    } finally {
      spy.mockRestore();
    }
  });

  it('rejects a bad request/transaction and keeps the connection usable', async () => {
    await expect(saveAudioBlob(undefined as unknown as string, new Blob(['x']))).rejects.toBeTruthy();
    await expect(saveAudioBlob('aud:recover:1', new Blob(['ok']))).resolves.toBeUndefined();
    expect(await getAudioBlob('aud:recover:1')).not.toBeNull();
  });
});

describe('IDB orphan cleanup (P1-04)', () => {
  it('cleanupOrphanedMedia removes unreferenced records and keeps shared localBlobKey', async () => {
    const sharedKey = 'aud:shared:m4b_master';
    const orphanKey = 'aud:deleted:orphan';
    const keptKey = 'aud:book2:ch1';
    await saveAudioBlob(sharedKey, new Blob(['m4b']));
    await saveAudioBlob(orphanKey, new Blob(['orphan']));
    await saveAudioBlob(keptKey, new Blob(['kept']));
    await saveChapterText(chapterTextKey('book2', 'ch1'), 'text-1');
    await saveChapterText(chapterTextKey('deleted', 'ch1'), 'orphan-text');

    const books = [
      makeBook('book1', [
        makeChapter('c1', { localBlobKey: sharedKey }),
        makeChapter('c2', { localBlobKey: sharedKey }),
      ]),
      makeBook('book2', [
        makeChapter('ch1', { cachedAudioKey: keptKey, hasStoredText: true }),
      ]),
    ];

    const res = await cleanupOrphanedMedia(books);
    expect(res.removedAudio).toBeGreaterThanOrEqual(1);
    expect(res.removedText).toBeGreaterThanOrEqual(1);

    const audioKeys = await listAudioBlobKeys();
    expect(audioKeys).toContain(sharedKey);
    expect(audioKeys).toContain(keptKey);
    expect(audioKeys).not.toContain(orphanKey);

    const textKeys = await listChapterTextKeys();
    expect(textKeys).toContain(chapterTextKey('book2', 'ch1'));
    expect(textKeys).not.toContain(chapterTextKey('deleted', 'ch1'));
  });

  it('cleanupChapterMediaDiff cleans merged chapters and stored-text -> inline transitions', async () => {
    const bookId = 'book-diff';
    const keepKey = 'aud:book-diff:keep';
    const dropKey = 'aud:book-diff:drop';
    await saveAudioBlob(keepKey, new Blob(['keep']));
    await saveAudioBlob(dropKey, new Blob(['drop']));
    await saveChapterText(chapterTextKey(bookId, 'c1'), 'long text 1');
    await saveChapterText(chapterTextKey(bookId, 'c2'), 'long text 2');

    const prev: BookChapter[] = [
      makeChapter('c1', { hasStoredText: true, localBlobKey: keepKey }),
      makeChapter('c2', { hasStoredText: true, localBlobKey: dropKey }),
    ];
    // c1 merged with c2: keeps c1 id + localBlobKey, text now inline -> hasStoredText false
    const next: BookChapter[] = [
      makeChapter('c1', {
        hasStoredText: false,
        textContent: 'merged',
        localBlobKey: keepKey,
      }),
    ];

    await cleanupChapterMediaDiff(bookId, prev, next);

    expect(await getAudioBlob(dropKey)).toBeNull();
    expect(await getAudioBlob(keepKey)).not.toBeNull();
    expect(await getChapterText(chapterTextKey(bookId, 'c1'))).toBeNull();
    expect(await getChapterText(chapterTextKey(bookId, 'c2'))).toBeNull();
  });

  it('cleanupBookMedia keeps a shared localBlobKey referenced by surviving books', async () => {
    const shared = 'aud:shared:fixture';
    const ownOnly = 'aud:removed:own';
    await saveAudioBlob(shared, new Blob(['shared']));
    await saveAudioBlob(ownOnly, new Blob(['own']));
    const removed = makeBook('removed-book', [
      makeChapter('c1', { localBlobKey: shared }),
      makeChapter('c2', { localBlobKey: ownOnly }),
    ]);
    const survivor = makeBook('survivor', [makeChapter('c1', { localBlobKey: shared })]);

    await cleanupBookMedia(removed, [survivor]);

    expect(await getAudioBlob(ownOnly)).toBeNull();
    expect(await getAudioBlob(shared)).not.toBeNull();
  });
});

describe('per-book offline audio cache breakdown & safe cleanup', () => {
  it('groups only cache: keys, sorts descending by bytes, and ignores aud: and malformed keys', () => {
    const result = groupCachedAudioEntries([
      { key: 'aud:bookA:ch1', size: 999999 },
      { key: 'cache:bookA:ch1', size: 1200 },
      { key: 'cache:bookA:ch2', size: 800 },
      { key: 'cache:bookB:ch1', size: 5000 },
      { key: 'cache:malformed', size: 500 },
      { key: 'cache::emptyBook', size: 500 },
      { key: 'cache:emptyChap:', size: 500 },
    ]);

    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      bookId: 'bookB',
      keyCount: 1,
      bytes: 5000,
      keys: ['cache:bookB:ch1'],
    });
    expect(result[1]).toEqual({
      bookId: 'bookA',
      keyCount: 2,
      bytes: 2000,
      keys: ['cache:bookA:ch1', 'cache:bookA:ch2'],
    });
  });

  it('clears only cache:<bookId>:* while preserving local aud:<bookId>:* and other books', async () => {
    const bookA = 'cache-test-book-a';
    const bookB = 'cache-test-book-b';
    const localAudioA = audioBlobKey(bookA, 'ch1');
    const cacheA1 = cachedAudioKey(bookA, 'ch1');
    const cacheA2 = cachedAudioKey(bookA, 'ch2');
    const cacheB1 = cachedAudioKey(bookB, 'ch1');

    await saveAudioBlobs([
      [localAudioA, new Blob(['local-original-audio-must-stay'])],
      [cacheA1, new Blob(['aaaa'])],
      [cacheA2, new Blob(['bbbbbb'])],
      [cacheB1, new Blob(['cccccccccccc'])],
    ]);

    const before = await getCachedAudioBreakdown();
    const entryA = before.find((item) => item.bookId === bookA);
    const entryB = before.find((item) => item.bookId === bookB);
    expect(entryA?.keyCount).toBe(2);
    expect(entryA?.bytes).toBe(10);
    expect(entryB?.keyCount).toBe(1);
    expect(entryB?.bytes).toBe(12);

    const cleared = await clearBookCachedAudio(bookA);
    expect(cleared).toEqual({ deletedCount: 2, freedBytes: 10 });

    // Local original audio and other book's cache remain intact
    expect(await getAudioBlob(localAudioA)).not.toBeNull();
    expect(await getAudioBlob(cacheA1)).toBeNull();
    expect(await getAudioBlob(cacheA2)).toBeNull();
    expect(await getAudioBlob(cacheB1)).not.toBeNull();

    // Cleanup test fixtures
    await deleteAudioBlobs([localAudioA, cacheB1]);
  });

  it('clearAllCachedAudio clears all cache:* entries across books while keeping aud:* intact', async () => {
    const emptyRes = await clearAllCachedAudio();
    expect(emptyRes).toEqual({ deletedCount: 0, freedBytes: 0 });

    const localKey = audioBlobKey('all-clear-book', 'ch1');
    const cache1 = cachedAudioKey('all-clear-book', 'ch1');
    const cache2 = cachedAudioKey('all-clear-book-2', 'ch1');
    await saveAudioBlobs([
      [localKey, new Blob(['keep-me'])],
      [cache1, new Blob(['1234'])],
      [cache2, new Blob(['56789'])],
    ]);

    const cleared = await clearAllCachedAudio();
    expect(cleared).toEqual({ deletedCount: 2, freedBytes: 9 });
    expect(await getAudioBlob(localKey)).not.toBeNull();
    expect(await getAudioBlob(cache1)).toBeNull();
    expect(await getAudioBlob(cache2)).toBeNull();

    await deleteAudioBlobs([localKey]);
  });
});
