import type { MusicSourceConfig } from '../../types/music';
import type {
  PluginLogAction,
  PluginRunLogEntry,
  PluginVersionSnapshot,
} from '../core/MusicTypes';

const PLUGIN_HISTORY_STORAGE_KEY = 'echoshelf_music_plugin_history_v1';
const PLUGIN_LOGS_STORAGE_KEY = 'echoshelf_music_plugin_logs_v1';

const MAX_VERSIONS_PER_SOURCE = 5;
const MAX_LOGS_TOTAL = 120;

let memoryHistoryCache: Record<string, PluginVersionSnapshot[]> | null = null;
let memoryLogsCache: PluginRunLogEntry[] | null = null;

function readStorageJson<T>(key: string): T | null {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw) as T;
    }
  } catch {
    // Ignore restricted storage environments
  }
  return null;
}

function writeStorageJson(key: string, value: unknown): void {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Ignore quota / restricted storage errors
  }
}

function loadHistoryMap(): Record<string, PluginVersionSnapshot[]> {
  const fromStorage = readStorageJson<Record<string, PluginVersionSnapshot[]>>(
    PLUGIN_HISTORY_STORAGE_KEY
  );
  if (fromStorage && typeof fromStorage === 'object') {
    memoryHistoryCache = fromStorage;
    return fromStorage;
  }
  return memoryHistoryCache ? { ...memoryHistoryCache } : {};
}

function saveHistoryMap(map: Record<string, PluginVersionSnapshot[]>): void {
  memoryHistoryCache = map;
  writeStorageJson(PLUGIN_HISTORY_STORAGE_KEY, map);
}

/**
 * Records a version snapshot for a plugin source before updating/refreshing it,
 * enabling safe rollback without losing user configuration (priority, enabled state, platforms).
 */
export function recordPluginVersionSnapshot(source: MusicSourceConfig): PluginVersionSnapshot[] {
  if (source.type !== 'plugin-js' && source.type !== 'api-manifest') {
    return [];
  }
  const map = loadHistoryMap();
  const existing = map[source.id] ?? [];
  const version = source.version?.trim() || '1.0.0';
  const snapshot: PluginVersionSnapshot = {
    version,
    savedAt: Date.now(),
    pluginCode: source.pluginCode,
    pluginSha256: source.pluginSha256,
    pluginSizeBytes: source.pluginSizeBytes,
    url: source.url,
    name: source.name,
  };
  // Avoid duplicate consecutive snapshots with identical SHA-256 and version
  const top = existing[0];
  if (top && top.version === snapshot.version && top.pluginSha256 === snapshot.pluginSha256) {
    return existing;
  }
  const nextList = [snapshot, ...existing].slice(0, MAX_VERSIONS_PER_SOURCE);
  map[source.id] = nextList;
  saveHistoryMap(map);
  return nextList;
}

export function listPluginVersionHistory(sourceId: string): PluginVersionSnapshot[] {
  const map = loadHistoryMap();
  return map[sourceId] ?? [];
}

/**
 * Rolls back a plugin source to a previously saved snapshot while preserving user settings
 * (id, enabled, disabledPlatforms, platformPriority, addedAt).
 */
export function applyPluginVersionRollback(
  source: MusicSourceConfig,
  snapshotIndex = 0
): { rolledBack: MusicSourceConfig; snapshot: PluginVersionSnapshot } | null {
  const map = loadHistoryMap();
  const history = map[source.id] ?? [];
  const snapshot = history[snapshotIndex];
  if (!snapshot) return null;

  const remaining = history.filter((_, idx) => idx !== snapshotIndex);
  map[source.id] = remaining;
  saveHistoryMap(map);

  const rolledBack: MusicSourceConfig = {
    ...source,
    name: snapshot.name || source.name,
    version: snapshot.version,
    pluginCode: snapshot.pluginCode ?? source.pluginCode,
    pluginSha256: snapshot.pluginSha256 ?? source.pluginSha256,
    pluginSizeBytes: snapshot.pluginSizeBytes ?? source.pluginSizeBytes,
    url: snapshot.url ?? source.url,
    lastSyncedAt: Date.now(),
  };

  appendPluginLog({
    sourceId: source.id,
    sourceName: rolledBack.name,
    action: 'rollback',
    ok: true,
    message: `Rolled back to v${snapshot.version}`,
  });

  return { rolledBack, snapshot };
}

export function removePluginHistory(sourceId: string): void {
  const map = loadHistoryMap();
  if (!(sourceId in map)) return;
  delete map[sourceId];
  saveHistoryMap(map);
}

/**
 * Merges a refreshed/updated source config onto an existing source without overwriting
 * user-managed preferences (enabled state, disabledPlatforms, platformPriority, addedAt).
 */
export function mergeUpdatedSourcePreservingConfig(
  current: MusicSourceConfig,
  updated: MusicSourceConfig
): MusicSourceConfig {
  return {
    ...updated,
    id: current.id,
    enabled: current.enabled,
    addedAt: current.addedAt,
    disabledPlatforms: current.disabledPlatforms,
    platformPriority: current.platformPriority,
    originType: current.originType ?? updated.originType,
    lastSyncedAt: Date.now(),
  };
}

export function toggleMusicSourceEnabled(
  sources: MusicSourceConfig[],
  sourceId: string,
  forceEnabled?: boolean
): MusicSourceConfig[] {
  return sources.map((src) => {
    if (src.id !== sourceId) return src;
    const nextEnabled = typeof forceEnabled === 'boolean' ? forceEnabled : src.enabled === false;
    appendPluginLog({
      sourceId: src.id,
      sourceName: src.name,
      action: 'toggle',
      ok: true,
      message: nextEnabled ? 'Enabled source' : 'Disabled source',
    });
    return { ...src, enabled: nextEnabled };
  });
}

// ─── Per-Source Plugin Run Logs ──────────────────────────────────────────────

function loadLogsList(): PluginRunLogEntry[] {
  const fromStorage = readStorageJson<PluginRunLogEntry[]>(PLUGIN_LOGS_STORAGE_KEY);
  if (Array.isArray(fromStorage)) {
    memoryLogsCache = fromStorage;
    return fromStorage;
  }
  return memoryLogsCache ? [...memoryLogsCache] : [];
}

function saveLogsList(logs: PluginRunLogEntry[]): void {
  const trimmed = logs.slice(0, MAX_LOGS_TOTAL);
  memoryLogsCache = trimmed;
  writeStorageJson(PLUGIN_LOGS_STORAGE_KEY, trimmed);
}

export function appendPluginLog(input: {
  sourceId: string;
  sourceName: string;
  action: PluginLogAction;
  ok: boolean;
  latencyMs?: number;
  message: string;
}): PluginRunLogEntry {
  const entry: PluginRunLogEntry = {
    id: `plog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    sourceId: input.sourceId,
    sourceName: input.sourceName,
    action: input.action,
    ok: input.ok,
    latencyMs: input.latencyMs,
    message: input.message.slice(0, 240),
    timestamp: Date.now(),
  };
  const next = [entry, ...loadLogsList()].slice(0, MAX_LOGS_TOTAL);
  saveLogsList(next);
  return entry;
}

export function getPluginLogs(sourceId?: string, limit = 30): PluginRunLogEntry[] {
  const all = loadLogsList();
  const filtered = sourceId ? all.filter((item) => item.sourceId === sourceId) : all;
  return filtered.slice(0, limit);
}

export function clearPluginLogs(sourceId?: string): void {
  if (!sourceId) {
    saveLogsList([]);
    return;
  }
  saveLogsList(loadLogsList().filter((item) => item.sourceId !== sourceId));
}

export function resetPluginRegistryForTest(): void {
  memoryHistoryCache = null;
  memoryLogsCache = null;
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.removeItem === 'function') {
      localStorage.removeItem(PLUGIN_HISTORY_STORAGE_KEY);
      localStorage.removeItem(PLUGIN_LOGS_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}
