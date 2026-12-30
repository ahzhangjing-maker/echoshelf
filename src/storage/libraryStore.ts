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
import {
  deleteAudioBlobs,
  deleteChapterTexts,
  chapterTextKey,
  listAudioBlobKeys,
  listChapterTextKeys,
} from './mediaDb';
import {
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
import { isTauriDesktop } from '../utils/nativeFetch';
import type { ReaderBackupSlice } from '../reader/readerPrefs';
import type { BookSpeedOverride } from '../context/bookSpeedHelpers';
import type { MusicPlaylist, MusicSourceConfig, MusicTrack } from '../types/music';
import {
  clampLyricsOffsetSec,
  loadSavedMusicSources,
  loadSavedMusicTracks,
  saveMusicSources,
  saveMusicTracks,
} from '../music/musicStore';
import { loadSavedPlaylists, savePlaylists } from '../music/playlistStore';
import {
  loadSavedFavoriteIds,
  loadSavedPrefs,
  saveFavoriteIds,
  savePrefs,
} from '../context/musicPlayerStorage';
import { isMusicEqPreset, type MusicEqPreset, normalizeEqBands } from '../music/musicEq';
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

export const DEFAULT_COLLECTIONS: string[] = ['每日必读', '睡前经典', '精读收藏'];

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
  autoRampSpeed: false,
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
    coverModel: 'gpt-image-1',
    coverStyle: 'editorial',
    sttModel: 'whisper-1',
    sttLanguage: 'auto',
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

export interface MusicBackupSlice {
  sources: MusicSourceConfig[];
  playlists: MusicPlaylist[];
  tracks: MusicTrack[];
  favoriteIds: string[];
  eqPreset?: MusicEqPreset;
  eqCustomBands?: number[];
}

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
  /** Music sources (LX/MusicFree metadata + platforms/priority), custom playlists, remote tracks & favorites */
  musicSync?: MusicBackupSlice;
}

export const MUSIC_SYNC_RESTORED_EVENT = 'echoshelf:music-sync-restored';

export function exportMusicBackupSlice(opts?: { includeSecrets?: boolean }): MusicBackupSlice {
  if (typeof window === 'undefined') {
    return { sources: [], playlists: [], tracks: [], favoriteIds: [] };
  }
  const includeSecrets = Boolean(opts?.includeSecrets);
  const sources = loadSavedMusicSources().map((src) =>
    includeSecrets
      ? src
      : {
          ...src,
          username: src.username ? '' : src.username,
          password: src.password ? '' : src.password,
        }
  );
  const playlists = loadSavedPlaylists();
  const tracks = loadSavedMusicTracks().filter((tr) => !tr.streamUrl?.startsWith('blob:'));
  const favoriteIds = loadSavedFavoriteIds();
  const musicPrefs = loadSavedPrefs();
  return {
    sources,
    playlists,
    tracks,
    favoriteIds,
    eqPreset: musicPrefs.eqPreset,
    eqCustomBands: musicPrefs.eqCustomBands,
  };
}

export function mergeMusicBackupSlices(
  local: MusicBackupSlice,
  remote: MusicBackupSlice
): MusicBackupSlice {
  // 1) Music sources: preserve local priority order, merge by recency (lastSyncedAt / addedAt), keep local secrets
  const remoteSrcMap = new Map(remote.sources.map((s) => [s.id, s]));
  const mergedSources: MusicSourceConfig[] = local.sources.map((loc) => {
    const rem = remoteSrcMap.get(loc.id);
    if (!rem) return loc;
    const locTs = loc.lastSyncedAt ?? loc.addedAt ?? 0;
    const remTs = rem.lastSyncedAt ?? rem.addedAt ?? 0;
    const winner = remTs > locTs ? rem : loc;
    return {
      ...winner,
      username: winner.username || loc.username || rem.username,
      password: winner.password || loc.password || rem.password,
    };
  });
  const localSrcIds = new Set(local.sources.map((s) => s.id));
  for (const rem of remote.sources) {
    if (!localSrcIds.has(rem.id)) mergedSources.push(rem);
  }

  // 2) Playlists: merge by updatedAt, union trackIds so stale devices never drop songs
  const remotePlMap = new Map(remote.playlists.map((p) => [p.id, p]));
  const mergedPlaylists: MusicPlaylist[] = local.playlists.map((loc) => {
    const rem = remotePlMap.get(loc.id);
    if (!rem) return loc;
    const remNewer = (rem.updatedAt ?? 0) > (loc.updatedAt ?? 0);
    const primary = remNewer ? rem : loc;
    const secondary = remNewer ? loc : rem;
    const trackIds = Array.from(new Set([...primary.trackIds, ...secondary.trackIds])).slice(0, 500);
    return {
      ...primary,
      sourceUrl: primary.sourceUrl || secondary.sourceUrl,
      lastSyncedAt: Math.max(loc.lastSyncedAt ?? 0, rem.lastSyncedAt ?? 0) || undefined,
      updatedAt: Math.max(loc.updatedAt ?? 0, rem.updatedAt ?? 0),
      trackIds,
    };
  });
  const localPlIds = new Set(local.playlists.map((p) => p.id));
  for (const rem of remote.playlists) {
    if (!localPlIds.has(rem.id)) mergedPlaylists.push(rem);
  }

  // 3) Tracks: dedupe by id (prefer entry with streamUrl)
  const trackMap = new Map<string, MusicTrack>();
  for (const tr of local.tracks) trackMap.set(tr.id, tr);
  for (const tr of remote.tracks) {
    const prev = trackMap.get(tr.id);
    if (!prev || (!prev.streamUrl && tr.streamUrl)) {
      trackMap.set(tr.id, tr);
    }
  }

  // 4) Favorites: union
  const favoriteIds = Array.from(new Set([...local.favoriteIds, ...remote.favoriteIds]));

  return {
    sources: mergedSources,
    playlists: mergedPlaylists,
    tracks: Array.from(trackMap.values()),
    favoriteIds,
    eqPreset:
      local.eqPreset && local.eqPreset !== 'flat'
        ? local.eqPreset
        : remote.eqPreset ?? local.eqPreset,
    eqCustomBands: local.eqCustomBands ?? remote.eqCustomBands,
  };
}

export function restoreMusicBackupSlice(
  incoming: MusicBackupSlice | undefined,
  strategy: 'merge' | 'replace'
): void {
  if (typeof window === 'undefined' || !incoming) return;
  const current = exportMusicBackupSlice({ includeSecrets: true });
  const next: MusicBackupSlice =
    strategy === 'replace'
      ? {
          sources: incoming.sources.map((src) => {
            const localMatch = current.sources.find((c) => c.id === src.id);
            return {
              ...src,
              username: src.username || localMatch?.username,
              password: src.password || localMatch?.password,
            };
          }),
          playlists: incoming.playlists,
          tracks: incoming.tracks,
          favoriteIds: incoming.favoriteIds,
          eqPreset: incoming.eqPreset,
          eqCustomBands: incoming.eqCustomBands,
        }
      : mergeMusicBackupSlices(current, incoming);

  saveMusicSources(next.sources);
  savePlaylists(next.playlists);
  saveMusicTracks(next.tracks);
  saveFavoriteIds(next.favoriteIds);
  if (isMusicEqPreset(next.eqPreset) || Array.isArray(next.eqCustomBands)) {
    const curPrefs = loadSavedPrefs();
    savePrefs({
      ...curPrefs,
      eqPreset: isMusicEqPreset(next.eqPreset) ? next.eqPreset : curPrefs.eqPreset,
      eqCustomBands: Array.isArray(next.eqCustomBands)
        ? normalizeEqBands(next.eqCustomBands)
        : curPrefs.eqCustomBands,
    });
  }
  try {
    window.dispatchEvent(new CustomEvent(MUSIC_SYNC_RESTORED_EVENT));
  } catch {
    // ignore in non-browser test envs
  }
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

const DEMO_CLEANUP_KEY = 'echoshelf_cleared_demo_books_v1';

export function loadBooks(): Book[] {
  ensureMigrated();
  const existing = safeRead<Book[] | null>(KEY_BOOKS, null);
  if (existing !== null && Array.isArray(existing)) {
    const migrated = migrateBooksV1ToV2(existing);
    try {
      if (!localStorage.getItem(DEMO_CLEANUP_KEY)) {
        const cleaned = migrated.filter((b) => b.sourceKind !== 'builtin-demo');
        localStorage.setItem(DEMO_CLEANUP_KEY, '1');
        if (cleaned.length !== migrated.length) {
          safeWrite(KEY_BOOKS, cleaned);
          return cleaned;
        }
      }
    } catch {
      // ignore storage errors
    }
    return migrated;
  }
  safeWrite(KEY_BOOKS, []);
  try {
    localStorage.setItem(DEMO_CLEANUP_KEY, '1');
  } catch {
    // ignore storage errors
  }
  return [];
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
 * Delete one or more books' IndexedDB media in at most two batch transactions while
 * protecting keys still referenced by surviving books (e.g. a shared M4B blob).
 */
export async function cleanupBooksMedia(
  targets: Book[],
  survivingBooks: Book[] = []
): Promise<void> {
  if (targets.length === 0) return;
  const own = collectReferencedMediaKeys(targets);
  const keep = collectReferencedMediaKeys(survivingBooks);

  const audioToDelete: string[] = [];
  for (const key of own.audioKeys) {
    if (!keep.audioKeys.has(key)) audioToDelete.push(key);
  }
  const textToDelete: string[] = [];
  for (const key of own.textKeys) {
    if (!keep.textKeys.has(key)) textToDelete.push(key);
  }

  await Promise.all([
    deleteAudioBlobs(audioToDelete).catch(() => 0),
    deleteChapterTexts(textToDelete).catch(() => 0),
  ]);
}

/**
 * Delete an entire book's IndexedDB media while protecting keys still referenced by
 * surviving books (e.g. a single M4B blob shared across chapters / books).
 */
export async function cleanupBookMedia(book: Book, survivingBooks: Book[] = []): Promise<void> {
  await cleanupBooksMedia([book], survivingBooks);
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

  const orphanAudio = audioKeys.filter(
    (key) => !key.startsWith('font:') && !referenced.audioKeys.has(key)
  );
  const orphanText = textKeys.filter((key) => !referenced.textKeys.has(key));

  const [removedAudio, removedText] = await Promise.all([
    deleteAudioBlobs(orphanAudio).catch(() => 0),
    deleteChapterTexts(orphanText).catch(() => 0),
  ]);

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

  const finalAudio = Array.from(audioToDelete).filter(
    (key) => !nextRefs.audioKeys.has(key) && !protectedRefs.audioKeys.has(key)
  );
  const finalText = Array.from(textToDelete).filter(
    (key) => !nextRefs.textKeys.has(key) && !protectedRefs.textKeys.has(key)
  );

  await Promise.all([
    deleteAudioBlobs(finalAudio).catch(() => 0),
    deleteChapterTexts(finalText).catch(() => 0),
  ]);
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
  if (saved && Array.isArray(saved)) {
    if (
      saved.length === 3 &&
      saved[0] === '通勤必听' &&
      saved[1] === '睡前经典' &&
      saved[2] === '精读收藏'
    ) {
      safeWrite(KEY_COLLECTIONS, DEFAULT_COLLECTIONS);
      return DEFAULT_COLLECTIONS;
    }
    return saved;
  }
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

export { createLibraryBackup, parseLibraryBackup } from './libraryBackup';
