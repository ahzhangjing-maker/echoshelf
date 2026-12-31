import type {
  Book,
  BookmarkNote,
  DailyListeningStat,
  ListeningHistoryEntry,
  PlayerSettings,
  PlayQueueItem,
  VoicePreset,
} from '../types/book';
import { migrateBooksV1ToV2, migrateSettingsV1ToV2 } from './migrations';
import { sanitizeBookForExport } from '../sources/audiobookshelfProvider';
import { exportReaderBackupSlice } from '../reader/readerPrefs';
import { loadBookSpeedMap } from '../context/bookSpeedHelpers';
import {
  DEFAULT_SETTINGS,
  exportMusicBackupSlice,
  loadLyricsOffsetsForBackup,
  type EchoShelfBackupPayload,
  type MusicBackupSlice,
} from './libraryStore';

export function createLibraryBackup(params: {
  books: Book[];
  notes: BookmarkNote[];
  dailyStats: DailyListeningStat[];
  history: ListeningHistoryEntry[];
  settings: PlayerSettings;
  playQueue?: PlayQueueItem[];
  voicePresets?: VoicePreset[];
  collections?: string[];
  includeSecrets?: boolean;
  musicSync?: MusicBackupSlice;
}): EchoShelfBackupPayload {
  const includeSecrets = Boolean(params.includeSecrets);
  // Never export sensitive remote API keys or WebDAV passwords inside plaintext shareable backups unless explicitly opted in
  const sanitizedSettings: PlayerSettings = includeSecrets
    ? { ...params.settings }
    : {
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
  // shareable/exported/WebDAV snapshot never carries a live remote API token unless opted in.
  const sanitizedBooks = includeSecrets
    ? params.books
    : params.books.map((b) => sanitizeBookForExport(b));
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
    musicSync: params.musicSync ?? exportMusicBackupSlice({ includeSecrets }),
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
      obj.readerState && typeof obj.readerState === 'object' && !Array.isArray(obj.readerState)
        ? obj.readerState
        : undefined,
    bookSpeeds:
      obj.bookSpeeds && typeof obj.bookSpeeds === 'object' && !Array.isArray(obj.bookSpeeds)
        ? obj.bookSpeeds
        : undefined,
    lyricsOffsets:
      obj.lyricsOffsets &&
      typeof obj.lyricsOffsets === 'object' &&
      !Array.isArray(obj.lyricsOffsets)
        ? obj.lyricsOffsets
        : undefined,
    musicSync:
      obj.musicSync && typeof obj.musicSync === 'object' && !Array.isArray(obj.musicSync)
        ? {
            sources: Array.isArray(obj.musicSync.sources) ? obj.musicSync.sources : [],
            playlists: Array.isArray(obj.musicSync.playlists) ? obj.musicSync.playlists : [],
            tracks: Array.isArray(obj.musicSync.tracks) ? obj.musicSync.tracks : [],
            favoriteIds: Array.isArray(obj.musicSync.favoriteIds) ? obj.musicSync.favoriteIds : [],
            eqPreset: obj.musicSync.eqPreset,
            eqCustomBands: Array.isArray(obj.musicSync.eqCustomBands)
              ? obj.musicSync.eqCustomBands
              : undefined,
          }
        : undefined,
  };
}
