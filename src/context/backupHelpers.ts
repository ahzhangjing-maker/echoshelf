import type {
  Book,
  BookmarkNote,
  DailyListeningStat,
  ListeningHistoryEntry,
  PlayerSettings,
  VoicePreset,
  WebDAVConfig,
} from '../types/book';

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
