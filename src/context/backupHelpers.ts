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
import {
  mergeMusicBackupSlices,
  type EchoShelfBackupPayload,
} from '../storage/libraryStore';

function pickProgressSource(current: Book, incoming: Book): Book {
  const curTime = current.lastPlayedAt ?? 0;
  const incTime = incoming.lastPlayedAt ?? 0;
  if (incTime !== curTime) return incTime > curTime ? incoming : current;
  const curPercent = current.progress?.percent ?? 0;
  const incPercent = incoming.progress?.percent ?? 0;
  if (incPercent !== curPercent) return incPercent > curPercent ? incoming : current;
  const curPos = current.progress?.positionSec ?? 0;
  const incPos = incoming.progress?.positionSec ?? 0;
  return incPos > curPos ? incoming : current;
}

function mergeChapterForSync(
  local: BookChapter,
  remote: BookChapter,
  base: BookChapter
): BookChapter {
  let textContent: string | undefined;
  let hasStoredText = false;
  if (base.textContent !== undefined && base.textContent !== '') {
    textContent = base.textContent;
  } else if (base.hasStoredText) {
    hasStoredText = true;
  } else if (local.textContent !== undefined && local.textContent !== '') {
    textContent = local.textContent;
  } else if (remote.textContent !== undefined && remote.textContent !== '') {
    textContent = remote.textContent;
  } else {
    hasStoredText = Boolean(local.hasStoredText || remote.hasStoredText);
    textContent = base.textContent ?? local.textContent ?? remote.textContent;
  }

  return {
    ...local,
    ...remote,
    ...base,
    // Local device media pointers must never be wiped by a remote snapshot.
    localBlobKey: local.localBlobKey || remote.localBlobKey || base.localBlobKey,
    cachedAudioKey: local.cachedAudioKey || remote.cachedAudioKey || base.cachedAudioKey,
    localFilePath: local.localFilePath || remote.localFilePath || base.localFilePath,
    textContent,
    hasStoredText,
  };
}

function mergeChaptersForSync(current: Book, incoming: Book, orderedSource: Book): BookChapter[] {
  const currentById = new Map(current.chapters.map((ch) => [ch.id, ch]));
  const incomingById = new Map(incoming.chapters.map((ch) => [ch.id, ch]));
  const seen = new Set<string>();
  const out: BookChapter[] = [];
  const push = (base: BookChapter) => {
    if (seen.has(base.id)) return;
    seen.add(base.id);
    const local = currentById.get(base.id);
    const remote = incomingById.get(base.id);
    if (!local || !remote) {
      out.push(base);
      return;
    }
    out.push(mergeChapterForSync(local, remote, base));
  };
  for (const ch of orderedSource.chapters) push(ch);
  for (const ch of current.chapters) push(ch);
  for (const ch of incoming.chapters) push(ch);
  return out.map((ch, idx) => ({ ...ch, index: idx }));
}

function mergeBookForSync(current: Book, incoming: Book): Book {
  const curMetaAt = current.updatedAt ?? 0;
  const incMetaAt = incoming.updatedAt ?? 0;
  const progressSource = pickProgressSource(current, incoming);
  // Metadata (title/tags/edits) comes from the newer edit timestamp; ties fall back to the
  // side with newer playback progress.
  const metaSource =
    incMetaAt > curMetaAt
      ? incoming
      : incMetaAt < curMetaAt
        ? current
        : progressSource;

  const chapters = mergeChaptersForSync(current, incoming, metaSource);
  const mergedIndexById = new Map(chapters.map((ch, i) => [ch.id, i]));

  const completed = new Set<number>();
  const collectCompleted = (book: Book) => {
    for (const idx of book.progress?.completedChapters ?? []) {
      const ch = book.chapters[idx];
      if (!ch) continue;
      const mapped = mergedIndexById.get(ch.id);
      if (mapped !== undefined) completed.add(mapped);
    }
  };
  collectCompleted(current);
  collectCompleted(incoming);
  const completedChapters = Array.from(completed).sort((a, b) => a - b);

  const total = chapters.length;
  let percent = progressSource.progress?.percent ?? 0;
  if (total > 0 && completedChapters.length >= total) {
    percent = 100;
  } else if (total > 0) {
    percent = Math.max(percent, Math.round((completedChapters.length / total) * 100));
  }

  // Map the active chapter by id so index shifts do not point at a different chapter.
  const sourceIdx = Math.min(
    Math.max(0, progressSource.progress?.chapterIndex ?? 0),
    Math.max(0, progressSource.chapters.length - 1)
  );
  const activeChapterId = progressSource.chapters[sourceIdx]?.id;
  const mappedActiveIdx =
    activeChapterId !== undefined ? mergedIndexById.get(activeChapterId) : undefined;
  const chapterIndex =
    total === 0
      ? 0
      : Math.min(mappedActiveIdx ?? sourceIdx, Math.max(0, total - 1));

  return {
    ...current,
    ...incoming,
    ...metaSource,
    chapters,
    coverUrl: metaSource.coverUrl || current.coverUrl || incoming.coverUrl,
    updatedAt: Math.max(curMetaAt, incMetaAt),
    lastPlayedAt: Math.max(current.lastPlayedAt ?? 0, incoming.lastPlayedAt ?? 0),
    progress: {
      ...progressSource.progress,
      chapterIndex,
      completedChapters,
      percent,
    },
  };
}

/**
 * Pure backup merge, credential preservation, and WebDAV auto-sync scheduling helpers.
 *
 * Books are merged field-level (not whole-book replacement):
 * - metadata comes from the side with the newer `updatedAt` (fallback: newer playback progress),
 * - chapters are unioned by `chapter.id`, preserving local device media pointers
 *   (`localBlobKey` / `cachedAudioKey` / `localFilePath`) and `hasStoredText`,
 * - `completedChapters` are unioned via chapter ids (index-shift safe),
 * - playback progress comes from the newer side.
 */
export function mergeBooksByRecency(current: Book[], incoming: Book[]): Book[] {
  const map = new Map(current.map((b) => [b.id, b]));
  for (const b of incoming) {
    const existing = map.get(b.id);
    if (!existing) {
      map.set(b.id, b);
    } else {
      map.set(b.id, mergeBookForSync(existing, b));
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

export interface WebDavConflictSummary {
  hasConflicts: boolean;
  newerRemoteBooks: number;
  newerLocalBooks: number;
  remoteOnlyPlaylists: number;
  remoteOnlyMusicSources: number;
}

/**
 * Inspects local vs remote WebDAV snapshots so the UI can warn when both sides have diverged
 * and explain how timestamp-based merging resolved them without data loss.
 */
export function detectWebDavSyncConflicts(
  local: EchoShelfBackupPayload,
  remote: EchoShelfBackupPayload
): WebDavConflictSummary {
  const localById = new Map(local.books.map((b) => [b.id, b]));
  let newerRemoteBooks = 0;
  let newerLocalBooks = 0;
  for (const r of remote.books) {
    const l = localById.get(r.id);
    if (!l) {
      newerRemoteBooks += 1;
      continue;
    }
    const rTs = Math.max(r.lastPlayedAt ?? 0, r.updatedAt ?? 0);
    const lTs = Math.max(l.lastPlayedAt ?? 0, l.updatedAt ?? 0);
    if (rTs > lTs) newerRemoteBooks += 1;
    else if (lTs > rTs) newerLocalBooks += 1;
  }

  const localPlIds = new Set((local.musicSync?.playlists ?? []).map((p) => p.id));
  const remoteOnlyPlaylists = (remote.musicSync?.playlists ?? []).filter(
    (p) => !localPlIds.has(p.id)
  ).length;

  const localSrcIds = new Set((local.musicSync?.sources ?? []).map((s) => s.id));
  const remoteOnlyMusicSources = (remote.musicSync?.sources ?? []).filter(
    (s) => !localSrcIds.has(s.id)
  ).length;

  return {
    hasConflicts:
      (newerRemoteBooks > 0 && newerLocalBooks > 0) ||
      newerRemoteBooks > 0 ||
      remoteOnlyPlaylists > 0 ||
      remoteOnlyMusicSources > 0,
    newerRemoteBooks,
    newerLocalBooks,
    remoteOnlyPlaylists,
    remoteOnlyMusicSources,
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

  const mergedMusicSync =
    local.musicSync || remote.musicSync
      ? mergeMusicBackupSlices(
          local.musicSync ?? { sources: [], playlists: [], tracks: [], favoriteIds: [] },
          remote.musicSync ?? { sources: [], playlists: [], tracks: [], favoriteIds: [] }
        )
      : undefined;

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
    bookSpeeds: { ...(remote.bookSpeeds ?? {}), ...(local.bookSpeeds ?? {}) },
    lyricsOffsets: { ...(remote.lyricsOffsets ?? {}), ...(local.lyricsOffsets ?? {}) },
    musicSync: mergedMusicSync,
  };
}

/**
 * Exponential backoff for failed background WebDAV syncs: 1m -> 5m -> 15m -> 60m.
 */
export function computeWebDavBackoffMs(failureCount: number): number {
  if (failureCount <= 0) return 0;
  const steps = [60_000, 300_000, 900_000, 3_600_000];
  return steps[Math.min(failureCount - 1, steps.length - 1)];
}
