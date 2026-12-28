import type { Book, CopyrightStatus, PlayerSettings } from '../types/book';

export const CURRENT_SCHEMA_VERSION = 2;
export const KEY_SCHEMA_VERSION = 'echoshelf_schema_version';
export const KEY_MIGRATION_BACKUP_V1 = 'echoshelf_migration_snapshot_v1';

const KEY_BOOKS = 'echoshelf_books_v1';
const KEY_NOTES = 'echoshelf_notes_v1';
const KEY_STATS = 'echoshelf_daily_stats_v1';
const KEY_HISTORY = 'echoshelf_history_v1';
const KEY_SETTINGS = 'echoshelf_settings_v1';

export interface MigrationSnapshot {
  fromVersion: number;
  migratedAt: string;
  rawBooks: string | null;
  rawNotes: string | null;
  rawStats: string | null;
  rawHistory: string | null;
  rawSettings: string | null;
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

function safeParseArray<T>(raw: string | null): T[] | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isPlainObjectArray(parsed as unknown) ? (parsed as T[]) : null;
  } catch {
    return null;
  }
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

function safeParse(raw: string | null): Partial<PlayerSettings> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Partial<PlayerSettings>;
    }
  } catch {
    // fall through to defaults
  }
  return {};
}

/**
 * Idempotent v1 -> v2 storage schema migration.
 * Captures a full raw snapshot before mutating any keys so users can safely roll back.
 */
export function runStorageMigrations(defaultSettings: PlayerSettings): {
  migrated: boolean;
  version: number;
} {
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

  // Only create rollback snapshot if pre-existing v1 user data is present
  if (rawBooks || rawNotes || rawSettings) {
    const snapshot: MigrationSnapshot = {
      fromVersion: storedVer,
      migratedAt: new Date().toISOString(),
      rawBooks,
      rawNotes,
      rawStats,
      rawHistory,
      rawSettings,
    };
    try {
      localStorage.setItem(KEY_MIGRATION_BACKUP_V1, JSON.stringify(snapshot));
    } catch {
      // Best-effort snapshot if storage is near quota
    }
  }

  try {
    const parsedBooks = safeParseArray<Book>(rawBooks);
    if (parsedBooks !== null) {
      localStorage.setItem(KEY_BOOKS, JSON.stringify(migrateBooksV1ToV2(parsedBooks)));
    }
    if (rawSettings) {
      const parsedSettings = safeParse(rawSettings);
      localStorage.setItem(
        KEY_SETTINGS,
        JSON.stringify(migrateSettingsV1ToV2(parsedSettings, defaultSettings))
      );
    }
    localStorage.setItem(KEY_SCHEMA_VERSION, String(CURRENT_SCHEMA_VERSION));
    // Post-migration read-back check: the schema version must be persisted
    // before we report success, otherwise the next boot would re-run.
    if (Number(localStorage.getItem(KEY_SCHEMA_VERSION)) < CURRENT_SCHEMA_VERSION) {
      throw new Error('schema version not persisted');
    }
    return { migrated: true, version: CURRENT_SCHEMA_VERSION };
  } catch (err) {
    console.warn('[EchoShelf] Storage migration failed, keeping original data:', err);
    return { migrated: false, version: storedVer };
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

/**
 * Roll back localStorage state to the pre-migration v1 snapshot.
 */
export function rollbackStorageToV1(): boolean {
  if (typeof localStorage === 'undefined') return false;
  const snap = getV1MigrationSnapshot();
  if (!snap) return false;

  const restoreKey = (key: string, val: string | null) => {
    if (val === null) localStorage.removeItem(key);
    else localStorage.setItem(key, val);
  };

  restoreKey(KEY_BOOKS, snap.rawBooks);
  restoreKey(KEY_NOTES, snap.rawNotes);
  restoreKey(KEY_STATS, snap.rawStats);
  restoreKey(KEY_HISTORY, snap.rawHistory);
  restoreKey(KEY_SETTINGS, snap.rawSettings);
  localStorage.setItem(KEY_SCHEMA_VERSION, String(snap.fromVersion));
  return true;
}
