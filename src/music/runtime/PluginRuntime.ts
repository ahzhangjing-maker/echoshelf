import { deleteChapterText, getChapterText, saveChapterText } from '../../storage/mediaDb';
import type { MusicSourceConfig } from '../../types/music';
import { musicCache } from '../core/MusicCache';
import { clearPluginRuntimeCache } from '../pluginEngine';

/**
 * Threshold above which a plugin's JS source code is offloaded to IndexedDB
 * (per-plugin independent record `plugin_code:<sourceId>`) instead of localStorage,
 * completely bypassing the browser's ~5 MB localStorage quota so 5 MB–10 MB plugins
 * can be stored, updated, and loaded independently without QuotaExceededError.
 */
export const INLINE_PLUGIN_STORAGE_THRESHOLD_BYTES = 180 * 1024; // 180 KB

const memoryPluginCodeMap = new Map<string, string>();

export function pluginCodeDbKey(sourceId: string): string {
  return `plugin_code:${sourceId}`;
}

export async function savePluginCodeIndependent(sourceId: string, code: string): Promise<void> {
  if (!sourceId || !code) return;
  memoryPluginCodeMap.set(sourceId, code);
  try {
    await saveChapterText(pluginCodeDbKey(sourceId), code);
  } catch {
    // Fallback to in-memory cache in restricted environments without IndexedDB
  }
}

export async function loadPluginCodeIndependent(sourceId: string): Promise<string | undefined> {
  if (!sourceId) return undefined;
  const cached = memoryPluginCodeMap.get(sourceId);
  if (cached) return cached;
  try {
    const fromDb = await getChapterText(pluginCodeDbKey(sourceId));
    if (typeof fromDb === 'string' && fromDb.length > 0) {
      memoryPluginCodeMap.set(sourceId, fromDb);
      return fromDb;
    }
  } catch {
    // ignore IndexedDB errors
  }
  return undefined;
}

export async function deletePluginCodeIndependent(sourceId: string): Promise<void> {
  if (!sourceId) return;
  memoryPluginCodeMap.delete(sourceId);
  clearPluginRuntimeCache(sourceId);
  musicCache.invalidateSource(sourceId);
  try {
    await deleteChapterText(pluginCodeDbKey(sourceId));
  } catch {
    // ignore IndexedDB errors
  }
}

/**
 * Hydrate any `plugin-js` sources whose large `pluginCode` was offloaded to IndexedDB.
 */
export async function hydrateLargePluginSources(
  sources: readonly MusicSourceConfig[]
): Promise<MusicSourceConfig[]> {
  let changed = false;
  const next = await Promise.all(
    sources.map(async (src) => {
      if (src.type !== 'plugin-js' || (src.pluginCode && src.pluginCode.length > 0)) {
        return src;
      }
      const restored = await loadPluginCodeIndependent(src.id);
      if (!restored) return src;
      changed = true;
      return { ...src, pluginCode: restored };
    })
  );
  return changed ? next : [...sources];
}

/**
 * Independent plugin lifecycle helper: cleanly unloads runtime cache and cached streams
 * when a single plugin is updated, disabled, or deleted.
 */
export function unloadPluginRuntime(sourceId: string): void {
  clearPluginRuntimeCache(sourceId);
  musicCache.invalidateSource(sourceId);
}
