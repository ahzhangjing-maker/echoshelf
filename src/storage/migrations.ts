import type { Book, CopyrightStatus, PlayerSettings } from '../types/book';

export const CURRENT_SCHEMA_VERSION = 2;
export const KEY_SCHEMA_VERSION = 'echoshelf_schema_version';
export const KEY_MIGRATION_BACKUP_V1 = 'echoshelf_migration_snapshot_v1';
export const KEY_PRE_ROLLBACK_BACKUP_V2 = 'echoshelf_prerollback_snapshot_v2';

export const KEY_BOOKS = 'echoshelf_books_v1';
export const KEY_NOTES = 'echoshelf_notes_v1';
export const KEY_STATS = 'echoshelf_daily_stats_v1';
export const KEY_HISTORY = 'echoshelf_history_v1';
export const KEY_SETTINGS = 'echoshelf_settings_v1';
export const KEY_ACTIVE_BOOK = 'echoshelf_active_book_v1';
export const KEY_PLAY_QUEUE = 'echoshelf_play_queue_v2';
export const KEY_VOICE_PRESETS = 'echoshelf_voice_presets_v2';
export const KEY_COLLECTIONS = 'echoshelf_collections_v2';

export interface MigrationSnapshot {
  fromVersion: number;
  migratedAt: string;
  rawBooks: string | null;
  rawNotes: string | null;
  rawStats: string | null;
  rawHistory: string | null;
  rawSettings: string | null;
  // Full 9-key coverage (added later; legacy snapshots may omit these fields)
  rawActiveBook?: string | null;
  rawPlayQueue?: string | null;
  rawVoicePresets?: string | null;
  rawCollections?: string | null;
}

export interface PreRollbackBackup {
  createdAt: string;
  schemaVersion: number;
  rawBooks: string | null;
  rawNotes: string | null;
  rawStats: string | null;
  rawHistory: string | null;
  rawSettings: string | null;
  rawActiveBook: string | null;
  rawPlayQueue: string | null;
  rawVoicePresets: string | null;
  rawCollections: string | null;
}

export type MigrationAbortReason = 'snapshot_failed' | 'invalid_data' | 'write_failed';

export interface StorageMigrationResult {
  migrated: boolean;
  version: number;
  reason?: MigrationAbortReason;
}

/**
 * Runtime type guard: JSON may legally hold `null`, `'null'`, a non-array,
 * or array elements that are not plain objects (e.g. `[null]`). Migrations
 * must never throw on such values — they fall back to the previous data.
 */
function isPlainObjectArray(value: unknown): value is Book[] {
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === 'object' && item !== null && !Array.isArray(item))
  );
}

export function inferCopyrightStatus(book: Pick<Book, 'sourceKind' | 'copyrightStatus'>): CopyrightStatus {
  if (book.copyrightStatus) return book.copyrightStatus;
  if (book.sourceKind === 'builtin-demo' || book.sourceKind === 'librivox') {
    return 'public-domain';
  }
  if (
    book.sourceKind === 'local-audio' ||
    book.sourceKind === 'local-txt' ||
    book.sourceKind === 'local-epub' ||
    book.sourceKind === 'local-pdf' ||
    book.sourceKind === 'local-docx' ||
    book.sourceKind === 'local-mobi' ||
    book.sourceKind === 'audiobookshelf' ||
    book.sourceKind === 'studio-synthesized'
  ) {
    return 'personal-local';
  }
  return 'custom-source';
}

export function migrateBooksV1ToV2(books: Book[]): Book[] {
  return books.map((book) => ({
    ...book,
    copyrightStatus: inferCopyrightStatus(book),
    tags: Array.isArray(book.tags) ? book.tags : [],
    chapters: Array.isArray(book.chapters) ? book.chapters : [],
  }));
}

export function migrateSettingsV1ToV2(
  raw: Partial<PlayerSettings>,
  defaults: PlayerSettings
): PlayerSettings {
  return {
    ...defaults,
    ...raw,
    shortcuts: {
      ...defaults.shortcuts,
      ...(raw.shortcuts ?? {}),
    },
    ttsConfig: {
      ...defaults.ttsConfig,
      ...(raw.ttsConfig ?? {}),
    },
    aiConfig: {
      ...defaults.aiConfig,
      ...(raw.aiConfig ?? {}),
    },
    webdavConfig: {
      ...defaults.webdavConfig,
      ...(raw.webdavConfig ?? {}),
    },
    audiobookshelfConfig: {
      ...defaults.audiobookshelfConfig,
      ...(raw.audiobookshelfConfig ?? {}),
    },
  };
}

/**
 * Idempotent v1 -> v2 storage schema migration.
 *
 * Guarantees:
 * 1. All v1 payloads are parsed and transformed in memory BEFORE any key is written.
 * 2. A full rollback snapshot (all 9 keys) must be persisted before mutating data; if the
 *    snapshot cannot be saved (e.g. quota exceeded), the migration is aborted untouched.
 * 3. An existing snapshot for the same source version is never overwritten.
 * 4. Writes are applied as one rollback-protected batch: any failure reverts already-written
 *    keys so no half-migrated (v1/v2 mixed) state can survive.
 */
export function runStorageMigrations(defaultSettings: PlayerSettings): StorageMigrationResult {
  if (typeof localStorage === 'undefined') {
    return { migrated: false, version: CURRENT_SCHEMA_VERSION };
  }

  const storedVer = Number(localStorage.getItem(KEY_SCHEMA_VERSION) || '1');
  if (storedVer >= CURRENT_SCHEMA_VERSION) {
    return { migrated: false, version: storedVer };
  }

  const rawBooks = localStorage.getItem(KEY_BOOKS);
  const rawNotes = localStorage.getItem(KEY_NOTES);
  const rawStats = localStorage.getItem(KEY_STATS);
  const rawHistory = localStorage.getItem(KEY_HISTORY);
  const rawSettings = localStorage.getItem(KEY_SETTINGS);
  const rawActiveBook = localStorage.getItem(KEY_ACTIVE_BOOK);
  const rawPlayQueue = localStorage.getItem(KEY_PLAY_QUEUE);
  const rawVoicePresets = localStorage.getItem(KEY_VOICE_PRESETS);
  const rawCollections = localStorage.getItem(KEY_COLLECTIONS);

  // 1) Parse & transform everything in memory first — never touch storage on malformed data.
  let nextBooksJson: string | null = null;
  let nextSettingsJson: string | null = null;
  try {
    if (rawBooks) {
      try {
        const parsedBooks: unknown = JSON.parse(rawBooks);
        if (isPlainObjectArray(parsedBooks)) {
          nextBooksJson = JSON.stringify(migrateBooksV1ToV2(parsedBooks));
        }
      } catch {
        // Malformed books payload: leave it untouched and keep migrating the rest.
      }
    }
    if (rawSettings) {
      const rawParsed: unknown = JSON.parse(rawSettings);
      const parsedSettings =
        rawParsed && typeof rawParsed === 'object' && !Array.isArray(rawParsed)
          ? (rawParsed as Partial<PlayerSettings>)
          : {};
      nextSettingsJson = JSON.stringify(migrateSettingsV1ToV2(parsedSettings, defaultSettings));
    }
  } catch (err) {
    console.warn('[EchoShelf] Storage migration aborted: malformed v1 data, nothing was modified:', err);
    return { migrated: false, version: storedVer, reason: 'invalid_data' };
  }

  // 2) Persist the full rollback snapshot before any mutation; abort if it cannot be saved.
  if (rawBooks || rawNotes || rawSettings) {
    const snapshot: MigrationSnapshot = {
      fromVersion: storedVer,
      migratedAt: new Date().toISOString(),
      rawBooks,
      rawNotes,
      rawStats,
      rawHistory,
      rawSettings,
      rawActiveBook,
      rawPlayQueue,
      rawVoicePresets,
      rawCollections,
    };
    try {
      const existingRaw = localStorage.getItem(KEY_MIGRATION_BACKUP_V1);
      let keepExisting = false;
      if (existingRaw) {
        try {
          const existing = JSON.parse(existingRaw) as Partial<MigrationSnapshot>;
          if (existing && typeof existing === 'object' && existing.fromVersion === storedVer) {
            keepExisting = true;
          }
        } catch {
          // Corrupted existing snapshot -> replace it with a fresh valid one
        }
      }
      if (!keepExisting) {
        localStorage.setItem(KEY_MIGRATION_BACKUP_V1, JSON.stringify(snapshot));
      }
    } catch (err) {
      console.warn(
        '[EchoShelf] Storage migration aborted: failed to save rollback snapshot, nothing was modified:',
        err
      );
      return { migrated: false, version: storedVer, reason: 'snapshot_failed' };
    }
  }

  // 3) Apply all writes with a rollback harness so partial failures cannot leave mixed state.
  const writes: Array<[string, string]> = [];
  if (nextBooksJson !== null) writes.push([KEY_BOOKS, nextBooksJson]);
  if (nextSettingsJson !== null) writes.push([KEY_SETTINGS, nextSettingsJson]);
  writes.push([KEY_SCHEMA_VERSION, String(CURRENT_SCHEMA_VERSION)]);

  const originals = new Map<string, string | null>();
  for (const [key] of writes) originals.set(key, localStorage.getItem(key));

  const applied: string[] = [];
  try {
    for (const [key, value] of writes) {
      localStorage.setItem(key, value);
      applied.push(key);
    }
    // Post-migration read-back check: the schema version must be persisted
    // before we report success, otherwise the next boot would re-run.
    if (Number(localStorage.getItem(KEY_SCHEMA_VERSION)) < CURRENT_SCHEMA_VERSION) {
      throw new Error('schema version not persisted');
    }
    return { migrated: true, version: CURRENT_SCHEMA_VERSION };
  } catch (err) {
    console.warn('[EchoShelf] Storage migration failed, rolling back partial writes:', err);
    for (const key of applied) {
      try {
        const original = originals.get(key) ?? null;
        if (original === null) localStorage.removeItem(key);
        else localStorage.setItem(key, original);
      } catch {
        // Best-effort rollback; the original error is still reported via migrated: false.
      }
    }
    return { migrated: false, version: storedVer, reason: 'write_failed' };
  }
}

export function getV1MigrationSnapshot(): MigrationSnapshot | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(KEY_MIGRATION_BACKUP_V1);
    return raw ? (JSON.parse(raw) as MigrationSnapshot) : null;
  } catch {
    return null;
  }
}

export function getPreRollbackBackupV2(): PreRollbackBackup | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(KEY_PRE_ROLLBACK_BACKUP_V2);
    return raw ? (JSON.parse(raw) as PreRollbackBackup) : null;
  } catch {
    return null;
  }
}

/**
 * Restore the pre-migration v1 data snapshot ("恢复迁移前数据快照").
 *
 * - Always backs up the current full v2 state (9 keys) to KEY_PRE_ROLLBACK_BACKUP_V2 first;
 *   if that backup cannot be written the rollback is aborted (no irreversible data loss).
 * - Restores all 9 keys captured in the snapshot (legacy snapshots missing the 4 newer
 *   fields leave those keys untouched).
 * - Any failure midway reverts the already-restored keys.
 * - Marks the schema as CURRENT so `ensureMigrated()` does not immediately re-migrate the
 *   restored data on the next boot (the app still normalises v1-shaped data in memory).
 */
export function rollbackStorageToV1(): boolean {
  if (typeof localStorage === 'undefined') return false;

  try {
    const snap = getV1MigrationSnapshot();
    if (!snap) return false;

    // 1) Backup current v2 state before touching anything.
    const currentBackup: PreRollbackBackup = {
      createdAt: new Date().toISOString(),
      schemaVersion: Number(
        localStorage.getItem(KEY_SCHEMA_VERSION) || String(CURRENT_SCHEMA_VERSION)
      ),
      rawBooks: localStorage.getItem(KEY_BOOKS),
      rawNotes: localStorage.getItem(KEY_NOTES),
      rawStats: localStorage.getItem(KEY_STATS),
      rawHistory: localStorage.getItem(KEY_HISTORY),
      rawSettings: localStorage.getItem(KEY_SETTINGS),
      rawActiveBook: localStorage.getItem(KEY_ACTIVE_BOOK),
      rawPlayQueue: localStorage.getItem(KEY_PLAY_QUEUE),
      rawVoicePresets: localStorage.getItem(KEY_VOICE_PRESETS),
      rawCollections: localStorage.getItem(KEY_COLLECTIONS),
    };
    try {
      localStorage.setItem(KEY_PRE_ROLLBACK_BACKUP_V2, JSON.stringify(currentBackup));
    } catch (err) {
      console.warn('[EchoShelf] Rollback aborted: failed to back up current v2 data:', err);
      return false;
    }

    const restorePlan: Array<[string, string | null | undefined]> = [
      [KEY_BOOKS, snap.rawBooks],
      [KEY_NOTES, snap.rawNotes],
      [KEY_STATS, snap.rawStats],
      [KEY_HISTORY, snap.rawHistory],
      [KEY_SETTINGS, snap.rawSettings],
      [KEY_ACTIVE_BOOK, snap.rawActiveBook],
      [KEY_PLAY_QUEUE, snap.rawPlayQueue],
      [KEY_VOICE_PRESETS, snap.rawVoicePresets],
      [KEY_COLLECTIONS, snap.rawCollections],
    ];

    const applied: Array<[string, string | null]> = [];
    try {
      for (const [key, value] of restorePlan) {
        if (value === undefined) continue; // legacy snapshot did not capture this key
        applied.push([key, localStorage.getItem(key)]);
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      }
      // Keep the schema at CURRENT so ensureMigrated() does not re-migrate & overwrite
      // the restored pre-migration snapshot on the next boot.
      localStorage.setItem(KEY_SCHEMA_VERSION, String(CURRENT_SCHEMA_VERSION));
      return true;
    } catch (err) {
      console.warn('[EchoShelf] Rollback failed midway, reverting partial restore:', err);
      for (const [key, prev] of applied) {
        try {
          if (prev === null) localStorage.removeItem(key);
          else localStorage.setItem(key, prev);
        } catch {
          // ignore
        }
      }
      return false;
    }
  } catch (err) {
    console.warn('[EchoShelf] Rollback failed:', err);
    return false;
  }
}
