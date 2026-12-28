import type {
  Book,
  BookChapter,
  BookmarkNote,
  DailyListeningStat,
  ListeningHistoryEntry,
  PlayerSettings,
  PlayQueueItem,
  VoicePreset,
} from '../types/book';
import { SEED_PUBLIC_DOMAIN_BOOKS } from '../data/seedBooks';
import {
  deleteAudioBlob,
  deleteChapterText,
  chapterTextKey,
  listAudioBlobKeys,
  listChapterTextKeys,
} from './mediaDb';
import {
  inferCopyrightStatus,
  migrateBooksV1ToV2,
  migrateSettingsV1ToV2,
  runStorageMigrations,
  KEY_BOOKS,
  KEY_NOTES,
  KEY_STATS,
  KEY_HISTORY,
  KEY_SETTINGS,
  KEY_ACTIVE_BOOK,
  KEY_PLAY_QUEUE,
  KEY_VOICE_PRESETS,
  KEY_COLLECTIONS,
} from './migrations';
import { sanitizeBookForExport } from '../sources/audiobookshelfProvider';
import { isTauriDesktop } from '../utils/nativeFetch';
import {
  exportReaderBackupSlice,
  type ReaderBackupSlice,
} from '../reader/readerPrefs';
import { loadBookSpeedMap, type BookSpeedOverride } from '../context/bookSpeedHelpers';
import { clampLyricsOffsetSec } from '../music/musicSources';
import {
  applySettingsSecrets,
  emptySecretMap,
  extractSettingsSecrets,
  readKeychainSecrets,
  SECRET_KEYS,
  stripSettingsSecrets,
  type SecretMap,
  writeKeychainSecret,
} from '../utils/secretStorage';

export const DEFAULT_COLLECTIONS: string[] = ['通勤必听', '睡前经典', '精读收藏'];

export const DEFAULT_VOICE_PRESETS: VoicePreset[] = [
  {
    id: 'preset-zh-storyteller',
    name: '温润中文说书',
    engineId: 'browser-web-speech',
    voiceId: '',
    lang: 'zh-CN',
    rate: 1.0,
    pitch: 1.0,
    volume: 0.92,
    emotion: '温暖从容、富有叙事感',
    tags: ['中文', '文学', '默认'],
    builtIn: true,
  },
  {
    id: 'preset-zh-bedtime',
    name: '深夜慢听助眠',
    engineId: 'browser-web-speech',
    voiceId: '',
    lang: 'zh-CN',
    rate: 0.85,
    pitch: 0.92,
    volume: 0.82,
    emotion: '轻柔舒缓、适合睡前',
    tags: ['中文', '助眠', '慢速'],
    builtIn: true,
  },
  {
    id: 'preset-en-classic',
    name: '经典英文精听',
    engineId: 'browser-web-speech',
    voiceId: '',
    lang: 'en-US',
    rate: 0.95,
    pitch: 1.0,
    volume: 0.92,
    emotion: '清晰标准、自然停顿',
    tags: ['English', '精听'],
    builtIn: true,
  },
  {
    id: 'preset-desktop-neural',
    name: '桌面内置自然真人声 · 晓晓 Neural',
    engineId: 'desktop-neural',
    voiceId: 'zh-CN-XiaoxiaoNeural',
    lang: 'zh-CN',
    rate: 1.0,
    pitch: 1.0,
    volume: 0.95,
    emotion: '自然高保真、零配置',
    tags: ['桌面内置', '免费神经语音', '可导出MP3'],
    builtIn: true,
  },
  {
    id: 'preset-local-kokoro',
    name: '本地开源 Kokoro / Piper',
    engineId: 'openai-compat',
    voiceId: 'af_bella',
    lang: 'zh-CN',
    rate: 1.0,
    pitch: 1.0,
    volume: 0.95,
    emotion: '自然高保真',
    tags: ['本地开源', '可导出音频'],
    builtIn: true,
  },
];

export const DEFAULT_SETTINGS: PlayerSettings = {
  locale: 'auto',
  theme: 'paper',
  accentPreset: 'terracotta',
  playbackRate: 1.0,
  ttsRate: 1.0,
  ttsPitch: 1.0,
  ttsVoiceURI: '',
  activeVoicePresetId: 'preset-zh-storyteller',
  volume: 0.9,
  skipBackSec: 15,
  skipForwardSec: 30,
  transcriptFontSize: 'md',
  autoScrollTranscript: true,
  preloadNextChapter: true,
  autoCheckUpdate: true,
  closeToTray: true,
  voiceBoost: false,
  trimSilence: false,
  sleepFadeOutSec: 15,
  smartRewindSec: 8,
  pronunciationRules: [],
  shortcuts: {
    togglePlay: 'Space',
    skipBack: 'ArrowLeft',
    skipForward: 'ArrowRight',
    quickBookmark: 'b',
    speedDown: '[',
    speedUp: ']',
    toggleImmersive: 'f',
  },
  ttsConfig: {
    primaryEngine: 'browser-web-speech',
    fallbackEngine: 'browser-web-speech',
    desktopNeuralVoice: 'zh-CN-XiaoxiaoNeural',
    compatBaseUrl: 'http://localhost:8880/v1',
    compatApiKey: '',
    compatModel: 'kokoro',
    compatDefaultVoice: 'zf_xiaobei',
    maxRetries: 2,
  },
  aiConfig: {
    provider: 'offline-extractive',
    baseUrl: 'http://localhost:11434/v1',
    apiKey: '',
    model: 'qwen2.5:7b',
    temperature: 0.3,
  },
  webdavConfig: {
    enabled: false,
    endpointUrl: '',
    username: '',
    password: '',
    remotePath: '/echoshelf-sync.json',
    autoSyncEnabled: false,
    autoSyncIntervalMin: 30,
  },
  audiobookshelfConfig: {
    serverUrl: '',
    apiToken: '',
    libraryId: '',
  },
};

export interface EchoShelfBackupPayload {
  app: 'EchoShelf';
  schemaVersion: 1 | 2;
  exportedAt: string;
  books: Book[];
  notes: BookmarkNote[];
  dailyStats: DailyListeningStat[];
  history: ListeningHistoryEntry[];
  settings: PlayerSettings;
  playQueue?: PlayQueueItem[];
  voicePresets?: VoicePreset[];
  collections?: string[];
  readerState?: ReaderBackupSlice;
  bookSpeeds?: Record<string, BookSpeedOverride>;
  lyricsOffsets?: Record<string, number>;
}

const LYRICS_OFFSETS_BACKUP_KEY = 'echoshelf_music_lyrics_offsets_v1';

export function loadLyricsOffsetsForBackup(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LYRICS_OFFSETS_BACKUP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && v !== 0) {
        clean[k] = clampLyricsOffsetSec(v);
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function restoreLyricsOffsetsFromBackup(
  incoming: Record<string, number> | undefined,
  strategy: 'merge' | 'replace'
): void {
  if (typeof window === 'undefined' || !incoming || typeof incoming !== 'object') return;
  try {
    const cleanIncoming: Record<string, number> = {};
    for (const [k, v] of Object.entries(incoming)) {
      if (typeof v === 'number' && Number.isFinite(v) && v !== 0) {
        cleanIncoming[k] = clampLyricsOffsetSec(v);
      }
    }
    const merged =
      strategy === 'replace'
        ? cleanIncoming
        : { ...loadLyricsOffsetsForBackup(), ...cleanIncoming };
    localStorage.setItem(LYRICS_OFFSETS_BACKUP_KEY, JSON.stringify(merged));
  } catch {
    // Ignore quota errors
  }
}

let migrationExecuted = false;
export function ensureMigrated(): void {
  if (migrationExecuted) return;
  migrationExecuted = true;
  runStorageMigrations(DEFAULT_SETTINGS);
}

let persistenceDisabled = false;

/**
 * Suspends all localStorage writes. Used right after replacing storage content via rollback
 * so React persistence effects cannot write the in-memory (old) state back before reload.
 */
export function disableStoragePersistence(): void {
  persistenceDisabled = true;
}

export function isStoragePersistenceDisabled(): boolean {
  return persistenceDisabled;
}

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export interface StorageWriteResult {
  ok: boolean;
  quotaExceeded?: boolean;
  error?: unknown;
}

type StorageWriteListener = (result: StorageWriteResult) => void;
let storageWriteListener: StorageWriteListener | null = null;

/**
 * Subscribe to failed localStorage writes so the UI can surface a persistent
 * "storage full / data not saved" banner instead of silently losing data.
 */
export function onStorageWriteError(listener: StorageWriteListener): () => void {
  storageWriteListener = listener;
  return () => {
    if (storageWriteListener === listener) storageWriteListener = null;
  };
}

function isQuotaExceeded(err: unknown): boolean {
  if (err instanceof DOMException) {
    return err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22;
  }
  return err instanceof Error && /quota/i.test(err.message);
}

function safeWrite<T>(key: string, value: T): StorageWriteResult {
  if (persistenceDisabled) return { ok: true };
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch (err) {
    const result: StorageWriteResult = {
      ok: false,
      quotaExceeded: isQuotaExceeded(err),
      error: err,
    };
    console.warn(`[EchoShelf] Failed to persist ${key}:`, err);
    storageWriteListener?.(result);
    return result;
  }
}

export function loadBooks(): Book[] {
  ensureMigrated();
  const existing = safeRead<Book[] | null>(KEY_BOOKS, null);
  if (existing !== null && Array.isArray(existing)) {
    return migrateBooksV1ToV2(existing);
  }
  const seeded = SEED_PUBLIC_DOMAIN_BOOKS.map((b) => ({
    ...b,
    copyrightStatus: inferCopyrightStatus(b),
  }));
  safeWrite(KEY_BOOKS, seeded);
  return seeded;
}

export function saveBooks(books: Book[]): void {
  const lightweight = books.map((book) => ({
    ...book,
    chapters: book.chapters.map((ch) =>
      ch.hasStoredText ? { ...ch, textContent: undefined } : ch
    ),
  }));
  safeWrite(KEY_BOOKS, lightweight);
}

export interface ReferencedMediaKeys {
  audioKeys: Set<string>;
  textKeys: Set<string>;
}

/** Collect every IndexedDB key currently referenced by the given books. */
export function collectReferencedMediaKeys(
  books: Array<Pick<Book, 'id' | 'chapters'>>
): ReferencedMediaKeys {
  const audioKeys = new Set<string>();
  const textKeys = new Set<string>();
  for (const book of books) {
    for (const ch of book.chapters) {
      if (ch.localBlobKey) audioKeys.add(ch.localBlobKey);
      if (ch.cachedAudioKey) audioKeys.add(ch.cachedAudioKey);
      if (ch.hasStoredText) textKeys.add(chapterTextKey(book.id, ch.id));
    }
  }
  return { audioKeys, textKeys };
}

/**
 * Delete an entire book's IndexedDB media while protecting keys still referenced by
 * surviving books (e.g. a single M4B blob shared across chapters / books).
 */
export async function cleanupBookMedia(book: Book, survivingBooks: Book[] = []): Promise<void> {
  const own = collectReferencedMediaKeys([book]);
  const keep = collectReferencedMediaKeys(survivingBooks);

  for (const key of own.audioKeys) {
    if (keep.audioKeys.has(key)) continue;
    await deleteAudioBlob(key).catch(() => {});
  }
  for (const key of own.textKeys) {
    if (keep.textKeys.has(key)) continue;
    await deleteChapterText(key).catch(() => {});
  }
}

export interface OrphanCleanupResult {
  removedAudio: number;
  removedText: number;
}

/**
 * Reconcile IndexedDB against the current library: delete every audio/text record that is no
 * longer referenced by any book. Reference-counted via set membership so shared keys survive.
 */
export async function cleanupOrphanedMedia(books: Book[]): Promise<OrphanCleanupResult> {
  const referenced = collectReferencedMediaKeys(books);
  const [audioKeys, textKeys] = await Promise.all([listAudioBlobKeys(), listChapterTextKeys()]);

  let removedAudio = 0;
  for (const key of audioKeys) {
    if (referenced.audioKeys.has(key)) continue;
    await deleteAudioBlob(key).catch(() => {});
    removedAudio++;
  }

  let removedText = 0;
  for (const key of textKeys) {
    if (referenced.textKeys.has(key)) continue;
    await deleteChapterText(key).catch(() => {});
    removedText++;
  }

  return { removedAudio, removedText };
}

/**
 * Clean up IndexedDB records made obsolete by a chapter edit (delete / merge / reorder /
 * stored-text -> inline-text): compares previous vs next chapters by stable `chapter.id` and
 * deletes media that is no longer referenced. Protects keys still referenced by `otherBooks`.
 */
export async function cleanupChapterMediaDiff(
  bookId: string,
  previousChapters: BookChapter[],
  nextChapters: BookChapter[],
  otherBooks: Book[] = []
): Promise<void> {
  const nextById = new Map(nextChapters.map((ch) => [ch.id, ch]));
  const nextRefs = collectReferencedMediaKeys([{ id: bookId, chapters: nextChapters }]);
  const protectedRefs = collectReferencedMediaKeys(otherBooks);

  const audioToDelete = new Set<string>();
  const textToDelete = new Set<string>();

  for (const prev of previousChapters) {
    const next = nextById.get(prev.id);
    if (next) {
      if (prev.localBlobKey && prev.localBlobKey !== next.localBlobKey) {
        audioToDelete.add(prev.localBlobKey);
      }
      if (prev.cachedAudioKey && prev.cachedAudioKey !== next.cachedAudioKey) {
        audioToDelete.add(prev.cachedAudioKey);
      }
      if (prev.hasStoredText && !next.hasStoredText) {
        textToDelete.add(chapterTextKey(bookId, prev.id));
      }
    } else {
      if (prev.localBlobKey) audioToDelete.add(prev.localBlobKey);
      if (prev.cachedAudioKey) audioToDelete.add(prev.cachedAudioKey);
      if (prev.hasStoredText) textToDelete.add(chapterTextKey(bookId, prev.id));
    }
  }

  for (const key of audioToDelete) {
    if (nextRefs.audioKeys.has(key) || protectedRefs.audioKeys.has(key)) continue;
    await deleteAudioBlob(key).catch(() => {});
  }
  for (const key of textToDelete) {
    if (nextRefs.textKeys.has(key) || protectedRefs.textKeys.has(key)) continue;
    await deleteChapterText(key).catch(() => {});
  }
}

export function loadNotes(): BookmarkNote[] {
  ensureMigrated();
  return safeRead<BookmarkNote[]>(KEY_NOTES, []);
}

export function saveNotes(notes: BookmarkNote[]): void {
  safeWrite(KEY_NOTES, notes);
}

export function loadDailyStats(): DailyListeningStat[] {
  ensureMigrated();
  return safeRead<DailyListeningStat[]>(KEY_STATS, []);
}

export function saveDailyStats(stats: DailyListeningStat[]): void {
  safeWrite(KEY_STATS, stats);
}

export function loadHistory(): ListeningHistoryEntry[] {
  ensureMigrated();
  return safeRead<ListeningHistoryEntry[]>(KEY_HISTORY, []);
}

export function saveHistory(history: ListeningHistoryEntry[]): void {
  safeWrite(KEY_HISTORY, history.slice(0, 80));
}

export function loadSettings(): PlayerSettings {
  ensureMigrated();
  const raw = safeRead<Partial<PlayerSettings>>(KEY_SETTINGS, {});
  return migrateSettingsV1ToV2(raw, DEFAULT_SETTINGS);
}

export function saveSettings(settings: PlayerSettings): void {
  // Desktop builds keep secrets in the OS keychain; never persist them in plaintext localStorage.
  safeWrite(KEY_SETTINGS, isTauriDesktop() ? stripSettingsSecrets(settings) : settings);
}

/**
 * One-time migration of legacy plaintext credentials from `localStorage` into the
 * desktop OS keychain. Secrets are only removed from localStorage after every legacy
 * value has been written successfully, so a failed keychain write never loses data.
 *
 * Returns the merged secrets (keychain + in-memory values) when the desktop bridge is
 * available, or null on Web/PWA/mobile and when the keychain is unavailable.
 */
export async function migrateDesktopSecrets(
  inMemorySettings?: Partial<PlayerSettings>
): Promise<SecretMap | null> {
  const keychainSecrets = await readKeychainSecrets();
  if (!keychainSecrets) return null;

  let raw: Partial<PlayerSettings> = {};
  try {
    const rawJson = localStorage.getItem(KEY_SETTINGS);
    if (rawJson) raw = JSON.parse(rawJson) as Partial<PlayerSettings>;
  } catch {
    raw = {};
  }

  const legacySecrets = extractSettingsSecrets(raw);
  let migratedAll = true;
  for (const key of SECRET_KEYS) {
    const legacy = legacySecrets[key];
    if (!legacy || keychainSecrets[key]) continue;
    const ok = await writeKeychainSecret(key, legacy);
    if (ok) keychainSecrets[key] = legacy;
    else migratedAll = false;
  }

  if (migratedAll && SECRET_KEYS.some((key) => legacySecrets[key] !== '')) {
    safeWrite(KEY_SETTINGS, stripSettingsSecrets(raw));
  }

  const memorySecrets = extractSettingsSecrets(inMemorySettings ?? {});
  const merged = emptySecretMap();
  for (const key of SECRET_KEYS) {
    // Legacy plaintext is the last-resort fallback so an unavailable keychain never loses data.
    merged[key] = keychainSecrets[key] || memorySecrets[key] || legacySecrets[key];
  }
  return merged;
}

export { applySettingsSecrets };

export function loadPlayQueue(): PlayQueueItem[] {
  ensureMigrated();
  return safeRead<PlayQueueItem[]>(KEY_PLAY_QUEUE, []);
}

export function savePlayQueue(queue: PlayQueueItem[]): void {
  safeWrite(KEY_PLAY_QUEUE, queue);
}

export function loadVoicePresets(): VoicePreset[] {
  ensureMigrated();
  const saved = safeRead<VoicePreset[] | null>(KEY_VOICE_PRESETS, null);
  if (saved && Array.isArray(saved) && saved.length > 0) return saved;
  safeWrite(KEY_VOICE_PRESETS, DEFAULT_VOICE_PRESETS);
  return DEFAULT_VOICE_PRESETS;
}

export function saveVoicePresets(presets: VoicePreset[]): void {
  safeWrite(KEY_VOICE_PRESETS, presets);
}

export function loadCollections(): string[] {
  ensureMigrated();
  const saved = safeRead<string[] | null>(KEY_COLLECTIONS, null);
  if (saved && Array.isArray(saved)) return saved;
  safeWrite(KEY_COLLECTIONS, DEFAULT_COLLECTIONS);
  return DEFAULT_COLLECTIONS;
}

export function saveCollections(collections: string[]): void {
  safeWrite(KEY_COLLECTIONS, collections);
}

export function loadActiveBookId(): string | null {
  try {
    return localStorage.getItem(KEY_ACTIVE_BOOK);
  } catch {
    return null;
  }
}

export function saveActiveBookId(bookId: string | null): void {
  if (persistenceDisabled) return;
  try {
    if (bookId) localStorage.setItem(KEY_ACTIVE_BOOK, bookId);
    else localStorage.removeItem(KEY_ACTIVE_BOOK);
  } catch {
    // ignore
  }
}

/**
 * Load every top-level localStorage state in one pass so the provider can
 * hydrate all of its `useState` initializers without re-parsing the same
 * JSON keys over and over on mount (the previous shape called
 * `loadBooks()` up to 6 times during initialization).
 */
export interface InitialStorageSnapshot {
  books: Book[];
  collections: string[];
  notes: BookmarkNote[];
  dailyStats: DailyListeningStat[];
  history: ListeningHistoryEntry[];
  settings: PlayerSettings;
  playQueue: PlayQueueItem[];
  voicePresets: VoicePreset[];
  activeBookId: string | null;
  /** The book that `activeBookId` resolved to (first book when none saved). */
  activeBook: Book | null;
}

export function loadInitialSnapshot(): InitialStorageSnapshot {
  ensureMigrated();
  const books = loadBooks();
  const activeBookId = loadActiveBookId();
  const activeBook =
    (activeBookId && books.find((b) => b.id === activeBookId)) || books[0] || null;
  return {
    books,
    collections: loadCollections(),
    notes: loadNotes(),
    dailyStats: loadDailyStats(),
    history: loadHistory(),
    settings: loadSettings(),
    playQueue: loadPlayQueue(),
    voicePresets: loadVoicePresets(),
    // Validated: falls back to the first book when the stored id is stale.
    activeBookId: activeBook?.id ?? null,
    activeBook,
  };
}

export function createLibraryBackup(params: {
  books: Book[];
  notes: BookmarkNote[];
  dailyStats: DailyListeningStat[];
  history: ListeningHistoryEntry[];
  settings: PlayerSettings;
  playQueue?: PlayQueueItem[];
  voicePresets?: VoicePreset[];
  collections?: string[];
}): EchoShelfBackupPayload {
  // Never export sensitive remote API keys or WebDAV passwords inside plaintext shareable backups unless explicitly kept
  const sanitizedSettings: PlayerSettings = {
    ...params.settings,
    ttsConfig: { ...params.settings.ttsConfig, compatApiKey: '' },
    aiConfig: { ...params.settings.aiConfig, apiKey: '' },
    webdavConfig: { ...params.settings.webdavConfig, password: '' },
    audiobookshelfConfig: {
      ...(params.settings.audiobookshelfConfig ?? DEFAULT_SETTINGS.audiobookshelfConfig),
      apiToken: '',
    },
  };
  // Sanitize credential-bearing URLs baked into books (e.g. Audiobookshelf ?token=...) so a
  // shareable/exported/WebDAV snapshot never carries a live remote API token.
  const sanitizedBooks = params.books.map((b) => sanitizeBookForExport(b));
  return {
    app: 'EchoShelf',
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    books: sanitizedBooks,
    notes: params.notes,
    dailyStats: params.dailyStats,
    history: params.history,
    settings: sanitizedSettings,
    playQueue: params.playQueue ?? [],
    voicePresets: params.voicePresets ?? [],
    collections: params.collections ?? [],
    readerState: exportReaderBackupSlice(),
    bookSpeeds: loadBookSpeedMap(),
    lyricsOffsets: loadLyricsOffsetsForBackup(),
  };
}

export function parseLibraryBackup(rawJson: string): EchoShelfBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('备份文件不是有效的 JSON 格式。');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('备份文件内容格式无效。');
  }

  const obj = parsed as Partial<EchoShelfBackupPayload>;
  if (obj.app !== 'EchoShelf' || (obj.schemaVersion !== 1 && obj.schemaVersion !== 2)) {
    throw new Error('不支持的备份文件版本，请选择由 EchoShelf 导出的备份文件。');
  }

  if (!Array.isArray(obj.books) || !Array.isArray(obj.notes)) {
    throw new Error('备份文件缺少必需的书架或笔记字段。');
  }

  return {
    app: 'EchoShelf',
    schemaVersion: 2,
    exportedAt: obj.exportedAt || new Date().toISOString(),
    books: migrateBooksV1ToV2(obj.books),
    notes: obj.notes,
    dailyStats: Array.isArray(obj.dailyStats) ? obj.dailyStats : [],
    history: Array.isArray(obj.history) ? obj.history : [],
    settings: migrateSettingsV1ToV2(obj.settings ?? {}, DEFAULT_SETTINGS),
    playQueue: Array.isArray(obj.playQueue) ? obj.playQueue : [],
    voicePresets: Array.isArray(obj.voicePresets) ? obj.voicePresets : undefined,
    collections: Array.isArray(obj.collections) ? obj.collections : undefined,
    readerState:
      obj.readerState && typeof obj.readerState === 'object' ? obj.readerState : undefined,
    bookSpeeds:
      obj.bookSpeeds && typeof obj.bookSpeeds === 'object' ? obj.bookSpeeds : undefined,
    lyricsOffsets:
      obj.lyricsOffsets && typeof obj.lyricsOffsets === 'object' ? obj.lyricsOffsets : undefined,
  };
}
