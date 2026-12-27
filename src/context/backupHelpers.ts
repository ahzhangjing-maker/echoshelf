import type {
  Book,
  BookChapter,
  BookmarkNote,
  DailyListeningStat,
  ListeningHistoryEntry,
  PlayerSettings,
  VoicePreset,
  WebDAVConfig,
} from '../types/book';
import type { EchoShelfBackupPayload } from '../storage/libraryStore';

/**
 * Pure backup merge, credential preservation, and WebDAV auto-sync scheduling helpers.
 */
export function mergeBooksByRecency(current: Book[], incoming: Book[]): Book[] {
  const map = new Map(current.map((b) => [b.id, b]));
  for (const b of incoming) {
    const existing = map.get(b.id);
    if (!existing || (b.lastPlayedAt ?? 0) > (existing.lastPlayedAt ?? 0)) {
      map.set(b.id, b);
    }
  }
  return Array.from(map.values());
}

export function mergeNotesUnique(
  current: BookmarkNote[],
  incoming: BookmarkNote[]
): BookmarkNote[] {
  const seen = new Set(current.map((n) => n.id));
  const merged = [...current];
  for (const n of incoming) {
    if (!seen.has(n.id)) merged.push(n);
  }
  return merged.sort((a, b) => b.createdAt - a.createdAt);
}

export function mergeDailyStatsMax(
  current: DailyListeningStat[],
  incoming: DailyListeningStat[]
): DailyListeningStat[] {
  const map = new Map(current.map((s) => [s.date, { ...s }]));
  for (const s of incoming) {
    const cur = map.get(s.date);
    if (!cur) {
      map.set(s.date, { ...s });
    } else {
      cur.seconds = Math.max(cur.seconds, s.seconds);
      cur.sessions = Math.max(cur.sessions, s.sessions);
      cur.chaptersCompleted = Math.max(cur.chaptersCompleted, s.chaptersCompleted);
    }
  }
  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function mergeHistoryUnique(
  current: ListeningHistoryEntry[],
  incoming: ListeningHistoryEntry[],
  limit = 80
): ListeningHistoryEntry[] {
  const seen = new Set(current.map((h) => h.id));
  const merged = [...current];
  for (const h of incoming) {
    if (!seen.has(h.id)) merged.push(h);
  }
  return merged.sort((a, b) => b.playedAt - a.playedAt).slice(0, limit);
}

export function mergeVoicePresetsUnique(
  current: VoicePreset[],
  incoming: VoicePreset[]
): VoicePreset[] {
  const seen = new Set(current.map((p) => p.id));
  return [...current, ...incoming.filter((p) => !seen.has(p.id))];
}

/**
 * Prevents restoring a sanitized backup (where secrets are stripped to "") from accidentally
 * wiping the user's locally stored API keys, WebDAV password, or Audiobookshelf token.
 */
export function preserveLocalSecretsOnReplace(
  current: PlayerSettings,
  incoming: PlayerSettings
): PlayerSettings {
  return {
    ...incoming,
    ttsConfig: {
      ...incoming.ttsConfig,
      compatApiKey: incoming.ttsConfig.compatApiKey || current.ttsConfig.compatApiKey,
    },
    aiConfig: {
      ...incoming.aiConfig,
      apiKey: incoming.aiConfig.apiKey || current.aiConfig.apiKey,
    },
    webdavConfig: {
      ...incoming.webdavConfig,
      password: incoming.webdavConfig.password || current.webdavConfig.password,
    },
    audiobookshelfConfig: {
      ...incoming.audiobookshelfConfig,
      apiToken: incoming.audiobookshelfConfig.apiToken || current.audiobookshelfConfig.apiToken,
    },
  };
}

/**
 * Pure scheduler predicate for opt-in background WebDAV auto-sync.
 */
export function shouldTriggerAutoWebDavSync(
  config: WebDAVConfig | undefined,
  nowMs = Date.now()
): boolean {
  if (!config || !config.enabled || !config.autoSyncEnabled) return false;
  if (!config.endpointUrl.trim()) return false;
  const intervalMin = Math.max(5, config.autoSyncIntervalMin ?? 30);
  const intervalMs = intervalMin * 60 * 1000;
  const last = config.lastSyncedAt ?? 0;
  return nowMs - last >= intervalMs;
}

/**
 * Merge a remote (incoming) WebDAV backup into the local snapshot WITHOUT clobbering
 * locally-managed media pointers. A whole-book replacement (as done by
 * `mergeBooksByRecency`) would drop `localBlobKey` / `cachedAudioKey` / `localFilePath`
 * that only exist on this device, silently orphaning local audio caches and NAS zero-copy
 * references. We therefore:
 *  - keep the local book when it has local media the remote lacks,
 *  - otherwise take the book with the newer `lastPlayedAt`,
 *  - and always union per-chapter media pointers so neither side loses its cache.
 */
function preserveLocalMediaBook(current: Book, incoming: Book): Book {
  const hasLocalMediaBook = (b: Book): boolean =>
    b.chapters.some(
      (ch) => ch.localBlobKey || ch.cachedAudioKey || ch.localFilePath
    );

  const localMedia = hasLocalMediaBook(current);
  const remoteMedia = hasLocalMediaBook(incoming);

  const winner: Book =
    localMedia && !remoteMedia
      ? current
      : (incoming.lastPlayedAt ?? 0) >= (current.lastPlayedAt ?? 0)
        ? incoming
        : current;

  if (winner === current && !remoteMedia) return current;

  // Union media pointers per chapter id across BOTH books so neither side's local
  // cache / zero-copy reference is lost.
  const pointerById = new Map<string, BookChapter>();
  for (const b of [current, incoming]) {
    for (const ch of b.chapters) {
      const prev = pointerById.get(ch.id);
      if (!prev) {
        pointerById.set(ch.id, ch);
      } else if (
        !prev.localBlobKey && ch.localBlobKey ||
        !prev.cachedAudioKey && ch.cachedAudioKey ||
        !prev.localFilePath && ch.localFilePath
      ) {
        pointerById.set(ch.id, {
          ...prev,
          localBlobKey: prev.localBlobKey || ch.localBlobKey,
          cachedAudioKey: prev.cachedAudioKey || ch.cachedAudioKey,
          localFilePath: prev.localFilePath || ch.localFilePath,
        });
      }
    }
  }
  const chapters = winner.chapters.map((ch) => pointerById.get(ch.id) ?? ch);

  return {
    ...winner,
    coverUrl: winner.coverUrl || current.coverUrl || incoming.coverUrl,
    chapters,
  };
}

/**
 * Field-level merge of a remote backup into local state, protecting this device's
 * local media pointers and never allowing the remote to wipe newer local progress.
 * Used by the pull-merge step of the conditional WebDAV sync protocol.
 */
export function mergeWebDavBackups(
  local: EchoShelfBackupPayload,
  remote: EchoShelfBackupPayload
): EchoShelfBackupPayload {
  const remoteById = new Map(remote.books.map((b) => [b.id, b]));
  const localBooks = local.books.map((b) => {
    const r = remoteById.get(b.id);
    return r ? preserveLocalMediaBook(b, r) : b;
  });
  const localIds = new Set(local.books.map((b) => b.id));
  const mergedBooks = [
    ...localBooks,
    ...remote.books.filter((b) => !localIds.has(b.id)),
  ];

  return {
    ...local,
    books: mergedBooks,
    notes: mergeNotesUnique(local.notes, remote.notes),
    dailyStats: mergeDailyStatsMax(local.dailyStats, remote.dailyStats),
    history: mergeHistoryUnique(local.history, remote.history),
    playQueue: local.playQueue ?? [],
    voicePresets: mergeVoicePresetsUnique(local.voicePresets ?? [], remote.voicePresets ?? []),
    collections: Array.from(
      new Set([...(local.collections ?? []), ...(remote.collections ?? [])])
    ),
  };
}
