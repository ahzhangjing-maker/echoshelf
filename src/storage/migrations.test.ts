import { afterEach, describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  KEY_MIGRATION_BACKUP_V1,
  KEY_PRE_ROLLBACK_BACKUP_V2,
  KEY_SCHEMA_VERSION,
  getPreRollbackBackupV2,
  getV1MigrationSnapshot,
  rollbackStorageToV1,
  runStorageMigrations,
} from './migrations';
import { DEFAULT_SETTINGS } from './libraryStore';
import { SEED_PUBLIC_DOMAIN_BOOKS } from '../data/seedBooks';

const originalLocalStorage = globalThis.localStorage;

interface StorageMock {
  store: Map<string, string>;
  failOnSet: Set<string>;
  getItem: (k: string) => string | null;
  setItem: (k: string, v: string) => void;
  removeItem: (k: string) => void;
  clear: () => void;
}

function createStorageMock(): StorageMock {
  const store = new Map<string, string>();
  const failOnSet = new Set<string>();
  return {
    store,
    failOnSet,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (failOnSet.has(k)) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };
}

function installStorage(mock: StorageMock): void {
  Object.defineProperty(globalThis, 'localStorage', { value: mock, configurable: true });
}

afterEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: originalLocalStorage,
    configurable: true,
  });
});

const rawV1Books = JSON.stringify(SEED_PUBLIC_DOMAIN_BOOKS.slice(0, 1));
const rawV1Settings = JSON.stringify({ theme: 'sepia' });

describe('runStorageMigrations (P1-01 / P1-02)', () => {
  it('P1-01: aborts untouched when the rollback snapshot cannot be saved (quota exceeded)', () => {
    const mock = createStorageMock();
    installStorage(mock);
    mock.store.set('echoshelf_books_v1', rawV1Books);
    mock.store.set('echoshelf_settings_v1', rawV1Settings);
    mock.failOnSet.add(KEY_MIGRATION_BACKUP_V1);

    const result = runStorageMigrations(DEFAULT_SETTINGS);

    expect(result).toMatchObject({
      migrated: false,
      version: 1,
      reason: 'snapshot_failed',
    });
    expect(mock.store.get('echoshelf_books_v1')).toBe(rawV1Books);
    expect(mock.store.get('echoshelf_settings_v1')).toBe(rawV1Settings);
    expect(mock.store.get(KEY_SCHEMA_VERSION)).toBeUndefined();
    expect(getV1MigrationSnapshot()).toBeNull();
  });

  it('P1-02: malformed v1 settings aborts before any write (no mixed v1/v2 state)', () => {
    const mock = createStorageMock();
    installStorage(mock);
    mock.store.set('echoshelf_books_v1', rawV1Books);
    mock.store.set('echoshelf_settings_v1', '{bad');

    const result = runStorageMigrations(DEFAULT_SETTINGS);

    expect(result).toMatchObject({
      migrated: false,
      version: 1,
      reason: 'invalid_data',
    });
    expect(mock.store.get('echoshelf_books_v1')).toBe(rawV1Books);
    expect(mock.store.get('echoshelf_settings_v1')).toBe('{bad');
    expect(mock.store.get(KEY_SCHEMA_VERSION)).toBeUndefined();
    expect(mock.store.has(KEY_MIGRATION_BACKUP_V1)).toBe(false);
  });

  it('P1-02: write failure midway rolls back written keys and preserves the existing snapshot', () => {
    const mock = createStorageMock();
    installStorage(mock);
    mock.store.set('echoshelf_books_v1', rawV1Books);
    mock.store.set('echoshelf_settings_v1', rawV1Settings);

    const existingSnapshot = JSON.stringify({
      fromVersion: 1,
      migratedAt: '2026-01-01T00:00:00.000Z',
      rawBooks: rawV1Books,
      rawNotes: null,
      rawStats: null,
      rawHistory: null,
      rawSettings: rawV1Settings,
    });
    mock.store.set(KEY_MIGRATION_BACKUP_V1, existingSnapshot);

    // Fail on the final write (schema version) after books/settings were already written.
    mock.failOnSet.add(KEY_SCHEMA_VERSION);

    const result = runStorageMigrations(DEFAULT_SETTINGS);

    expect(result).toMatchObject({
      migrated: false,
      version: 1,
      reason: 'write_failed',
    });
    expect(mock.store.get('echoshelf_books_v1')).toBe(rawV1Books);
    expect(mock.store.get('echoshelf_settings_v1')).toBe(rawV1Settings);
    expect(mock.store.get(KEY_SCHEMA_VERSION)).toBeUndefined();
    // Existing snapshot must not be overwritten by a retry with already-mutated data.
    expect(mock.store.get(KEY_MIGRATION_BACKUP_V1)).toBe(existingSnapshot);
  });

  it('P1-02: keeps an existing same-version snapshot unchanged on a successful migration', () => {
    const mock = createStorageMock();
    installStorage(mock);
    mock.store.set('echoshelf_books_v1', rawV1Books);
    mock.store.set('echoshelf_settings_v1', rawV1Settings);

    const existingSnapshot = JSON.stringify({
      fromVersion: 1,
      migratedAt: '2026-01-01T00:00:00.000Z',
      rawBooks: rawV1Books,
      rawNotes: null,
      rawStats: null,
      rawHistory: null,
      rawSettings: rawV1Settings,
    });
    mock.store.set(KEY_MIGRATION_BACKUP_V1, existingSnapshot);

    const result = runStorageMigrations(DEFAULT_SETTINGS);
    expect(result.migrated).toBe(true);
    expect(mock.store.get(KEY_MIGRATION_BACKUP_V1)).toBe(existingSnapshot);
    expect(mock.store.get(KEY_SCHEMA_VERSION)).toBe(String(CURRENT_SCHEMA_VERSION));
  });
});

describe('rollbackStorageToV1 (P1-03)', () => {
  it('backs up current v2 data, restores all 9 snapshot keys, and prevents immediate re-migration', () => {
    const mock = createStorageMock();
    installStorage(mock);

    mock.store.set('echoshelf_books_v1', rawV1Books);
    mock.store.set('echoshelf_settings_v1', rawV1Settings);
    mock.store.set('echoshelf_notes_v1', JSON.stringify([]));
    mock.store.set('echoshelf_play_queue_v2', JSON.stringify([]));
    mock.store.set('echoshelf_active_book_v1', 'old-active');

    const migrated = runStorageMigrations(DEFAULT_SETTINGS);
    expect(migrated.migrated).toBe(true);

    const snap = getV1MigrationSnapshot();
    expect(snap?.rawPlayQueue).toBe(JSON.stringify([]));
    expect(snap?.rawActiveBook).toBe('old-active');
    expect(snap?.rawVoicePresets).toBeNull();
    expect(snap?.rawCollections).toBeNull();

    // Simulate new v2-only user data created after migration.
    const v2Books = JSON.stringify([{ id: 'new-book' }]);
    mock.store.set('echoshelf_books_v1', v2Books);
    mock.store.set('echoshelf_notes_v1', JSON.stringify([{ id: 'n1' }]));
    mock.store.set('echoshelf_play_queue_v2', JSON.stringify([{ bookId: 'new-book' }]));
    mock.store.set('echoshelf_active_book_v1', 'new-book');
    mock.store.set('echoshelf_collections_v2', JSON.stringify(['v2-collection']));

    expect(rollbackStorageToV1()).toBe(true);

    // Snapshot data restored across keys
    expect(mock.store.get('echoshelf_books_v1')).toBe(rawV1Books);
    expect(mock.store.get('echoshelf_settings_v1')).toBe(rawV1Settings);
    expect(mock.store.get('echoshelf_play_queue_v2')).toBe(JSON.stringify([]));
    expect(mock.store.get('echoshelf_active_book_v1')).toBe('old-active');
    expect(mock.store.has('echoshelf_collections_v2')).toBe(false);

    // Current v2 state was backed up before restore
    const backup = getPreRollbackBackupV2();
    expect(backup?.rawBooks).toBe(v2Books);
    expect(backup?.rawPlayQueue).toBe(JSON.stringify([{ bookId: 'new-book' }]));
    expect(backup?.rawCollections).toBe(JSON.stringify(['v2-collection']));

    // Schema remains CURRENT so ensureMigrated() does not immediately re-migrate
    expect(mock.store.get(KEY_SCHEMA_VERSION)).toBe(String(CURRENT_SCHEMA_VERSION));
    const again = runStorageMigrations(DEFAULT_SETTINGS);
    expect(again.migrated).toBe(false);
    expect(mock.store.get('echoshelf_books_v1')).toBe(rawV1Books);
  });

  it('leaves keys untouched when restoring a legacy snapshot that omitted the 4 newer fields', () => {
    const mock = createStorageMock();
    installStorage(mock);
    mock.store.set(
      KEY_MIGRATION_BACKUP_V1,
      JSON.stringify({
        fromVersion: 1,
        migratedAt: '2026-01-01T00:00:00.000Z',
        rawBooks: rawV1Books,
        rawNotes: null,
        rawStats: null,
        rawHistory: null,
        rawSettings: rawV1Settings,
      })
    );
    mock.store.set('echoshelf_books_v1', JSON.stringify([{ id: 'v2-book' }]));
    mock.store.set('echoshelf_play_queue_v2', JSON.stringify([{ bookId: 'keep-me' }]));
    mock.store.set('echoshelf_active_book_v1', 'keep-active');

    expect(rollbackStorageToV1()).toBe(true);
    expect(mock.store.get('echoshelf_books_v1')).toBe(rawV1Books);
    // Legacy snapshot has no rawPlayQueue/rawActiveBook -> skip those keys
    expect(mock.store.get('echoshelf_play_queue_v2')).toBe(JSON.stringify([{ bookId: 'keep-me' }]));
    expect(mock.store.get('echoshelf_active_book_v1')).toBe('keep-active');
  });

  it('aborts without changing data if the pre-rollback v2 backup cannot be saved', () => {
    const mock = createStorageMock();
    installStorage(mock);
    mock.store.set('echoshelf_books_v1', rawV1Books);
    mock.store.set('echoshelf_settings_v1', rawV1Settings);
    runStorageMigrations(DEFAULT_SETTINGS);

    const v2Books = JSON.stringify([{ id: 'v2-book' }]);
    mock.store.set('echoshelf_books_v1', v2Books);
    mock.failOnSet.add(KEY_PRE_ROLLBACK_BACKUP_V2);

    expect(rollbackStorageToV1()).toBe(false);
    expect(mock.store.get('echoshelf_books_v1')).toBe(v2Books);
    expect(mock.store.get(KEY_SCHEMA_VERSION)).toBe(String(CURRENT_SCHEMA_VERSION));
  });

  it('reverts partially restored keys when a later restore write fails', () => {
    const mock = createStorageMock();
    installStorage(mock);
    mock.store.set('echoshelf_books_v1', rawV1Books);
    mock.store.set('echoshelf_settings_v1', rawV1Settings);
    runStorageMigrations(DEFAULT_SETTINGS);

    const v2Books = JSON.stringify([{ id: 'v2-book' }]);
    mock.store.set('echoshelf_books_v1', v2Books);

    // Restore order: books/settings/... then schema version last -> fail on version write.
    mock.failOnSet.add(KEY_SCHEMA_VERSION);
    expect(rollbackStorageToV1()).toBe(false);
    // Books were restored first, then reverted by the failure handler.
    expect(mock.store.get('echoshelf_books_v1')).toBe(v2Books);
    expect(mock.store.get(KEY_SCHEMA_VERSION)).toBe(String(CURRENT_SCHEMA_VERSION));
  });
});
