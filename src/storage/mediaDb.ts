const DB_NAME = 'echoshelf_media_db_v1';
const DB_VERSION = 1;
const STORE_BLOBS = 'audio_blobs';
const STORE_TEXTS = 'chapter_texts';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
      if (!db.objectStoreNames.contains(STORE_TEXTS)) {
        db.createObjectStore(STORE_TEXTS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function saveAudioBlob(key: string, blob: Blob): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    tx.objectStore(STORE_BLOBS).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAudioBlob(key: string): Promise<Blob | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readonly');
    const req = tx.objectStore(STORE_BLOBS).get(key);
    req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteAudioBlob(key: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    tx.objectStore(STORE_BLOBS).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveChapterText(key: string, text: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_TEXTS, 'readwrite');
    tx.objectStore(STORE_TEXTS).put(text, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getChapterText(key: string): Promise<string | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TEXTS, 'readonly');
    const req = tx.objectStore(STORE_TEXTS).get(key);
    req.onsuccess = () => resolve((req.result as string | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteChapterText(key: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_TEXTS, 'readwrite');
    tx.objectStore(STORE_TEXTS).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export interface MediaDbSummary {
  audioCount: number;
  textCount: number;
  estimatedUsageBytes?: number;
}

export async function getMediaDbSummary(): Promise<MediaDbSummary> {
  const db = await openDb();
  const countStore = (name: string) =>
    new Promise<number>((resolve) => {
      const tx = db.transaction(name, 'readonly');
      const req = tx.objectStore(name).count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => resolve(0);
    });
  const [audioCount, textCount] = await Promise.all([
    countStore(STORE_BLOBS),
    countStore(STORE_TEXTS),
  ]);
  let estimatedUsageBytes: number | undefined;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      estimatedUsageBytes = est.usage;
    } catch {
      // ignore
    }
  }
  return { audioCount, textCount, estimatedUsageBytes };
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
