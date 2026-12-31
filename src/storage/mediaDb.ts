const DB_NAME = 'echoshelf_media_db_v1';
const DB_VERSION = 1;
const STORE_BLOBS = 'audio_blobs';
const STORE_TEXTS = 'chapter_texts';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  let req: IDBOpenDBRequest;
  try {
    req = indexedDB.open(DB_NAME, DB_VERSION);
  } catch (err) {
    return Promise.reject(err);
  }

  let promise: Promise<IDBDatabase>;
  promise = new Promise<IDBDatabase>((resolve, reject) => {
    const fail = (err: unknown) => {
      if (dbPromise === promise) dbPromise = null;
      reject(err);
    };

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
      if (!db.objectStoreNames.contains(STORE_TEXTS)) {
        db.createObjectStore(STORE_TEXTS);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      const dropCached = () => {
        if (dbPromise === promise) dbPromise = null;
      };
      // Self-heal: if the browser (iOS/Safari background eviction) closes the connection
      // or another version requests an upgrade, drop the cached handle so the next call reopens.
      db.onclose = dropCached;
      db.onversionchange = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        dropCached();
      };
      resolve(db);
    };
    req.onerror = () => fail(req.error ?? new Error('IndexedDB open failed'));
    req.onblocked = () => {
      // Another tab still holds an old connection; keep waiting (do not poison the singleton).
    };
  });
  dbPromise = promise;
  return promise;
}

function runTx<T>(
  db: IDBDatabase,
  storeName: string,
  mode: IDBTransactionMode,
  operate: (store: IDBObjectStore) => IDBRequest<T> | void
): Promise<T | undefined> {
  return new Promise<T | undefined>((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(storeName, mode);
    } catch (err) {
      reject(err);
      return;
    }

    let settled = false;
    let result: T | undefined;
    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    tx.oncomplete = () => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    tx.onerror = () => fail(tx.error ?? new Error('IndexedDB transaction failed'));
    // Browsers can abort a transaction without firing onerror (e.g. quota / Safari eviction).
    tx.onabort = () => fail(tx.error ?? new Error('IndexedDB transaction aborted'));

    let request: IDBRequest<T> | void;
    try {
      request = operate(tx.objectStore(storeName));
    } catch (err) {
      fail(err);
      return;
    }
    if (request) {
      request.onsuccess = () => {
        result = request.result;
      };
      request.onerror = () => fail(request.error ?? new Error('IndexedDB request failed'));
    }
  });
}

/**
 * Execute an IndexedDB operation with a cached connection, transparently reopening once if the
 * handle went stale (closed by the browser / versionchange) — avoids permanent failures after
 * background eviction on Safari / WKWebView.
 */
async function withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await openDb();
  try {
    return await fn(db);
  } catch (err) {
    const name = (err as { name?: string } | null)?.name;
    if (name === 'InvalidStateError' || name === 'TransactionInactiveError') {
      if (dbPromise) dbPromise = null;
      const reopened = await openDb();
      return await fn(reopened);
    }
    throw err;
  }
}

export async function saveAudioBlob(key: string, blob: Blob): Promise<void> {
  await withDb((db) =>
    runTx(db, STORE_BLOBS, 'readwrite', (store) => {
      store.put(blob, key);
    })
  );
}

/** Persist multiple audio blobs inside a single IndexedDB readwrite transaction. */
export async function saveAudioBlobs(
  entries: ReadonlyArray<readonly [string, Blob]>
): Promise<void> {
  if (entries.length === 0) return;
  await withDb((db) =>
    runTx(db, STORE_BLOBS, 'readwrite', (store) => {
      for (const [key, blob] of entries) {
        store.put(blob, key);
      }
    })
  );
}

export async function getAudioBlob(key: string): Promise<Blob | null> {
  return withDb(async (db) => {
    const result = await runTx<Blob>(db, STORE_BLOBS, 'readonly', (store) => store.get(key));
    return (result as Blob | undefined) ?? null;
  });
}

export async function deleteAudioBlob(key: string): Promise<void> {
  await withDb((db) =>
    runTx(db, STORE_BLOBS, 'readwrite', (store) => {
      store.delete(key);
    })
  );
}

/** Delete multiple audio blobs inside a single IndexedDB readwrite transaction. */
export async function deleteAudioBlobs(keys: Iterable<string>): Promise<number> {
  const list = Array.from(keys);
  if (list.length === 0) return 0;
  await withDb((db) =>
    runTx(db, STORE_BLOBS, 'readwrite', (store) => {
      for (const key of list) {
        store.delete(key);
      }
    })
  );
  return list.length;
}

export async function saveChapterText(key: string, text: string): Promise<void> {
  await withDb((db) =>
    runTx(db, STORE_TEXTS, 'readwrite', (store) => {
      store.put(text, key);
    })
  );
}

/** Persist multiple chapter texts inside a single IndexedDB readwrite transaction. */
export async function saveChapterTexts(
  entries: ReadonlyArray<readonly [string, string]>
): Promise<void> {
  if (entries.length === 0) return;
  await withDb((db) =>
    runTx(db, STORE_TEXTS, 'readwrite', (store) => {
      for (const [key, text] of entries) {
        store.put(text, key);
      }
    })
  );
}

export async function getChapterText(key: string): Promise<string | null> {
  return withDb(async (db) => {
    const result = await runTx<string>(db, STORE_TEXTS, 'readonly', (store) => store.get(key));
    return (result as string | undefined) ?? null;
  });
}

/** Fetch multiple chapter texts inside a single IndexedDB readonly transaction. */
export async function getChapterTexts(keys: ReadonlyArray<string>): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (keys.length === 0) return out;
  await withDb(
    (db) =>
      new Promise<void>((resolve, reject) => {
        let tx: IDBTransaction;
        try {
          tx = db.transaction(STORE_TEXTS, 'readonly');
        } catch (err) {
          reject(err);
          return;
        }
        let settled = false;
        const fail = (err: unknown) => {
          if (settled) return;
          settled = true;
          reject(err);
        };
        tx.oncomplete = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        tx.onerror = () => fail(tx.error ?? new Error('IndexedDB batch read failed'));
        tx.onabort = () => fail(tx.error ?? new Error('IndexedDB batch read aborted'));

        const store = tx.objectStore(STORE_TEXTS);
        for (const key of keys) {
          const req = store.get(key);
          req.onsuccess = () => {
            if (typeof req.result === 'string') {
              out.set(key, req.result);
            }
          };
          req.onerror = () => fail(req.error ?? new Error('IndexedDB get failed'));
        }
      })
  );
  return out;
}

export async function deleteChapterText(key: string): Promise<void> {
  await withDb((db) =>
    runTx(db, STORE_TEXTS, 'readwrite', (store) => {
      store.delete(key);
    })
  );
}

/** Delete multiple chapter texts inside a single IndexedDB readwrite transaction. */
export async function deleteChapterTexts(keys: Iterable<string>): Promise<number> {
  const list = Array.from(keys);
  if (list.length === 0) return 0;
  await withDb((db) =>
    runTx(db, STORE_TEXTS, 'readwrite', (store) => {
      for (const key of list) {
        store.delete(key);
      }
    })
  );
  return list.length;
}

export async function listAudioBlobKeys(): Promise<string[]> {
  return withDb(async (db) => {
    const keys = await runTx<IDBValidKey[]>(db, STORE_BLOBS, 'readonly', (store) =>
      store.getAllKeys()
    );
    return (keys ?? []).map((k) => String(k));
  });
}

export async function listChapterTextKeys(): Promise<string[]> {
  return withDb(async (db) => {
    const keys = await runTx<IDBValidKey[]>(db, STORE_TEXTS, 'readonly', (store) =>
      store.getAllKeys()
    );
    return (keys ?? []).map((k) => String(k));
  });
}

export interface MediaDbSummary {
  audioCount: number;
  textCount: number;
  estimatedUsageBytes?: number;
  estimatedQuotaBytes?: number;
}

export async function getMediaDbSummary(): Promise<MediaDbSummary> {
  const countStore = (storeName: string) =>
    withDb(async (db) => {
      const count = await runTx<number>(db, storeName, 'readonly', (store) => store.count());
      return count ?? 0;
    }).catch(() => 0);

  const [audioCount, textCount] = await Promise.all([
    countStore(STORE_BLOBS),
    countStore(STORE_TEXTS),
  ]);
  let estimatedUsageBytes: number | undefined;
  let estimatedQuotaBytes: number | undefined;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      estimatedUsageBytes = est.usage;
      estimatedQuotaBytes = est.quota;
    } catch {
      // ignore
    }
  }
  return { audioCount, textCount, estimatedUsageBytes, estimatedQuotaBytes };
}

export function chapterTextKey(bookId: string, chapterId: string): string {
  return `txt:${bookId}:${chapterId}`;
}

export function audioBlobKey(bookId: string, chapterId: string): string {
  return `aud:${bookId}:${chapterId}`;
}

export function cachedAudioKey(bookId: string, chapterId: string): string {
  return `cache:${bookId}:${chapterId}`;
}

export interface BookCacheUsage {
  bookId: string;
  keyCount: number;
  bytes: number;
  keys: string[];
}

/**
 * Group IndexedDB audio entries by bookId, strictly targeting regenerable `cache:` keys.
 * Local user-imported audio (`aud:*`) is NEVER included.
 */
export function groupCachedAudioEntries(
  entries: ReadonlyArray<{ key: string; size: number }>
): BookCacheUsage[] {
  const byBook = new Map<string, BookCacheUsage>();
  for (const entry of entries) {
    if (!entry.key.startsWith('cache:')) continue;
    const rest = entry.key.slice('cache:'.length);
    const sepIdx = rest.indexOf(':');
    if (sepIdx <= 0 || sepIdx >= rest.length - 1) continue;
    const bookId = rest.slice(0, sepIdx);
    const safeBytes = Number.isFinite(entry.size) && entry.size > 0 ? entry.size : 0;
    const existing = byBook.get(bookId);
    if (existing) {
      existing.keyCount += 1;
      existing.bytes += safeBytes;
      existing.keys.push(entry.key);
    } else {
      byBook.set(bookId, {
        bookId,
        keyCount: 1,
        bytes: safeBytes,
        keys: [entry.key],
      });
    }
  }
  return Array.from(byBook.values()).sort(
    (a, b) => b.bytes - a.bytes || b.keyCount - a.keyCount || a.bookId.localeCompare(b.bookId)
  );
}

/**
 * Inspect per-book offline cached audio usage in IndexedDB (`cache:*` only).
 */
export async function getCachedAudioBreakdown(): Promise<BookCacheUsage[]> {
  return withDb(
    (db) =>
      new Promise<BookCacheUsage[]>((resolve, reject) => {
        let tx: IDBTransaction;
        try {
          tx = db.transaction(STORE_BLOBS, 'readonly');
        } catch (err) {
          reject(err);
          return;
        }
        const collected: Array<{ key: string; size: number }> = [];
        let settled = false;
        const fail = (err: unknown) => {
          if (settled) return;
          settled = true;
          reject(err);
        };
        tx.oncomplete = () => {
          if (settled) return;
          settled = true;
          resolve(groupCachedAudioEntries(collected));
        };
        tx.onerror = () => fail(tx.error ?? new Error('IndexedDB cursor transaction failed'));
        tx.onabort = () => fail(tx.error ?? new Error('IndexedDB cursor transaction aborted'));

        const req = tx.objectStore(STORE_BLOBS).openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) return;
          const key = String(cursor.key);
          if (key.startsWith('cache:')) {
            const val = cursor.value as Blob | undefined;
            collected.push({ key, size: typeof val?.size === 'number' ? val.size : 0 });
          }
          cursor.continue();
        };
        req.onerror = () => fail(req.error ?? new Error('IndexedDB cursor failed'));
      })
  ).catch(() => []);
}

/**
 * Safely clear regenerable offline audio cache (`cache:<bookId>:*`) for a single book.
 * Never touches user-imported local audio (`aud:*`).
 */
export async function clearBookCachedAudio(
  bookId: string
): Promise<{ deletedCount: number; freedBytes: number }> {
  if (!bookId) return { deletedCount: 0, freedBytes: 0 };
  const breakdown = await getCachedAudioBreakdown();
  const target = breakdown.find((item) => item.bookId === bookId);
  if (!target || target.keys.length === 0) {
    return { deletedCount: 0, freedBytes: 0 };
  }
  const prefix = `cache:${bookId}:`;
  const safeKeys = target.keys.filter((k) => k.startsWith(prefix));
  const deletedCount = await deleteAudioBlobs(safeKeys);
  return { deletedCount, freedBytes: target.bytes };
}

/**
 * Safely clear ALL regenerable offline audio caches (`cache:*`) across all books.
 * Never touches user-imported local audio (`aud:*`), ebook texts, or progress.
 */
export async function clearAllCachedAudio(): Promise<{ deletedCount: number; freedBytes: number }> {
  const breakdown = await getCachedAudioBreakdown();
  if (breakdown.length === 0) {
    return { deletedCount: 0, freedBytes: 0 };
  }
  const safeKeys: string[] = [];
  let freedBytes = 0;
  for (const item of breakdown) {
    freedBytes += item.bytes;
    for (const key of item.keys) {
      if (key.startsWith('cache:')) safeKeys.push(key);
    }
  }
  if (safeKeys.length === 0) {
    return { deletedCount: 0, freedBytes: 0 };
  }
  const deletedCount = await deleteAudioBlobs(safeKeys);
  return { deletedCount, freedBytes };
}
