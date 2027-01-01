import type { MusicRepeatMode, MusicSourceConfig, MusicTrack } from '../types/music';
import {
  INLINE_PLUGIN_STORAGE_THRESHOLD_BYTES,
  savePluginCodeIndependent,
} from './runtime/PluginRuntime';
import { stripEphemeralStreamUrlForStorage } from './core/SongNormalizer';

const MUSIC_SOURCES_STORAGE_KEY = 'echoshelf_music_sources_v1';
const MUSIC_TRACKS_STORAGE_KEY = 'echoshelf_music_tracks_v1';

export function loadSavedMusicSources(): MusicSourceConfig[] {
  try {
    const raw = localStorage.getItem(MUSIC_SOURCES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is MusicSourceConfig =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as MusicSourceConfig).id === 'string' &&
        typeof (item as MusicSourceConfig).name === 'string' &&
        typeof (item as MusicSourceConfig).type === 'string'
    );
  } catch {
    return [];
  }
}

export function saveMusicSources(sources: MusicSourceConfig[]): void {
  try {
    // Local blob sources are session-scoped and expire on page reload.
    // Large JS plugin scripts (> 180 KB) are persisted independently in IndexedDB so
    // multiple 5 MB–10 MB plugins never hit localStorage's ~5 MB quota.
    const persistable = sources
      .filter((s) => s.type !== 'local')
      .map((s) => {
        if (
          s.type === 'plugin-js' &&
          typeof s.pluginCode === 'string' &&
          s.pluginCode.length > INLINE_PLUGIN_STORAGE_THRESHOLD_BYTES
        ) {
          void savePluginCodeIndependent(s.id, s.pluginCode);
          const { pluginCode: _offloaded, ...metaOnly } = s;
          return metaOnly;
        }
        return s;
      });
    localStorage.setItem(MUSIC_SOURCES_STORAGE_KEY, JSON.stringify(persistable));
  } catch {
    // Ignore quota errors in local cache
  }
}

export function loadSavedMusicTracks(): MusicTrack[] {
  try {
    const raw = localStorage.getItem(MUSIC_TRACKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is MusicTrack =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as MusicTrack).id === 'string' &&
        typeof (item as MusicTrack).title === 'string' &&
        typeof (item as MusicTrack).streamUrl === 'string' &&
        !(item as MusicTrack).streamUrl.startsWith('blob:')
    );
  } catch {
    return [];
  }
}

export function saveMusicTracks(tracks: MusicTrack[]): void {
  try {
    const persistable = tracks
      .filter((tr) => !tr.streamUrl.startsWith('blob:'))
      .map((tr) => stripEphemeralStreamUrlForStorage(tr));
    localStorage.setItem(MUSIC_TRACKS_STORAGE_KEY, JSON.stringify(persistable));
  } catch {
    // Ignore quota errors in local cache
  }
}

export function clampLyricsOffsetSec(offsetSec: number): number {
  if (!Number.isFinite(offsetSec)) return 0;
  const rounded = Math.round(offsetSec * 10) / 10;
  return Math.max(-15, Math.min(15, rounded));
}

export function pickNextTrackIndex(
  currentIndex: number,
  total: number,
  mode: MusicRepeatMode,
  randomFn: () => number = Math.random
): number {
  if (total <= 0) return -1;
  if (mode === 'one') {
    return currentIndex >= 0 && currentIndex < total ? currentIndex : 0;
  }
  if (mode === 'shuffle') {
    if (total === 1) return 0;
    let candidate = Math.floor(randomFn() * total);
    if (candidate >= total) candidate = total - 1;
    if (candidate === currentIndex) {
      candidate = (candidate + 1) % total;
    }
    return candidate;
  }
  if (currentIndex < 0) return 0;
  return (currentIndex + 1) % total;
}

/**
 * Inserts `track` immediately after `currentTrackId` in `queue`, deduplicating if already present.
 */
export function insertTrackNextInQueue(
  queue: MusicTrack[],
  currentTrackId: string | null,
  track: MusicTrack
): MusicTrack[] {
  if (!currentTrackId) return [track];
  if (track.id === currentTrackId) return queue;
  const filtered = queue.filter((tr) => tr.id !== track.id);
  const curIdx = filtered.findIndex((tr) => tr.id === currentTrackId);
  const insertAt = curIdx >= 0 ? curIdx + 1 : 0;
  return [...filtered.slice(0, insertAt), track, ...filtered.slice(insertAt)];
}

/**
 * Reorder a music source one position up or down to adjust priority for
 * auto-fallback playback and multi-source search.
 */
export function moveMusicSourceOrder(
  sources: MusicSourceConfig[],
  sourceId: string,
  direction: 'up' | 'down'
): MusicSourceConfig[] {
  const idx = sources.findIndex((s) => s.id === sourceId);
  if (idx < 0) return sources;
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= sources.length) return sources;
  const next = [...sources];
  const [moved] = next.splice(idx, 1);
  next.splice(targetIdx, 0, moved);
  return next;
}

export function reorderMusicSources(
  sources: MusicSourceConfig[],
  fromIndex: number,
  toIndex: number
): MusicSourceConfig[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= sources.length ||
    toIndex >= sources.length ||
    fromIndex === toIndex
  ) {
    return sources;
  }
  const next = [...sources];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}
