import { isMusicEqPreset, type MusicEqPreset, normalizeEqBands } from '../music/musicEq';
import { clampLyricsOffsetSec } from '../music/musicStore';
import { isMusicQuality } from '../music/pluginEngine';
import type { MusicQuality, MusicRepeatMode } from '../types/music';

const FAVORITES_STORAGE_KEY = 'echoshelf_music_favorites_v1';
const PREFS_STORAGE_KEY = 'echoshelf_music_prefs_v1';
const LYRICS_OFFSETS_STORAGE_KEY = 'echoshelf_music_lyrics_offsets_v1';
const SESSION_STORAGE_KEY = 'echoshelf_music_session_v1';
const MAX_RECENT_TRACKS = 24;

export interface MusicSessionState {
  lastTrackId: string | null;
  lastTimeSec: number;
  lastPlayedAt: number;
  recentTrackIds: string[];
  queueTrackIds: string[];
}

export function recordRecentTrackId(
  prev: string[],
  trackId: string,
  maxItems = MAX_RECENT_TRACKS
): string[] {
  if (!trackId) return prev;
  const next = [trackId, ...prev.filter((id) => id !== trackId)];
  return next.length > maxItems ? next.slice(0, maxItems) : next;
}

export function loadSavedMusicSession(): MusicSessionState {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
      return {
        lastTrackId: null,
        lastTimeSec: 0,
        lastPlayedAt: 0,
        recentTrackIds: [],
        queueTrackIds: [],
      };
    }
    const parsed = JSON.parse(raw) as Partial<MusicSessionState>;
    const lastTrackId = typeof parsed.lastTrackId === 'string' ? parsed.lastTrackId : null;
    const lastTimeSec =
      typeof parsed.lastTimeSec === 'number' && Number.isFinite(parsed.lastTimeSec)
        ? Math.max(0, parsed.lastTimeSec)
        : 0;
    const lastPlayedAt =
      typeof parsed.lastPlayedAt === 'number' && Number.isFinite(parsed.lastPlayedAt)
        ? Math.max(0, parsed.lastPlayedAt)
        : 0;
    const recentTrackIds = Array.isArray(parsed.recentTrackIds)
      ? parsed.recentTrackIds
          .filter((id): id is string => typeof id === 'string')
          .slice(0, MAX_RECENT_TRACKS)
      : [];
    const queueTrackIds = Array.isArray(parsed.queueTrackIds)
      ? parsed.queueTrackIds.filter((id): id is string => typeof id === 'string').slice(0, 200)
      : [];
    return { lastTrackId, lastTimeSec, lastPlayedAt, recentTrackIds, queueTrackIds };
  } catch {
    return {
      lastTrackId: null,
      lastTimeSec: 0,
      lastPlayedAt: 0,
      recentTrackIds: [],
      queueTrackIds: [],
    };
  }
}

export function saveMusicSession(session: MusicSessionState): void {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedLyricsOffsets(): Record<string, number> {
  try {
    const raw = localStorage.getItem(LYRICS_OFFSETS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        clean[k] = clampLyricsOffsetSec(v);
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveLyricsOffsets(map: Record<string, number>): void {
  try {
    localStorage.setItem(LYRICS_OFFSETS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export interface MusicPrefs {
  volume: number;
  repeatMode: MusicRepeatMode;
  eqPreset: MusicEqPreset;
  eqCustomBands: number[];
  audioQuality: MusicQuality;
}

export function loadSavedPrefs(): MusicPrefs {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) {
      return {
        volume: 0.9,
        repeatMode: 'list',
        eqPreset: 'flat',
        eqCustomBands: normalizeEqBands(),
        audioQuality: 'high',
      };
    }
    const parsed = JSON.parse(raw) as Partial<MusicPrefs>;
    const volume =
      typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
        ? Math.max(0, Math.min(1, parsed.volume))
        : 0.9;
    const repeatMode: MusicRepeatMode =
      parsed.repeatMode === 'one' || parsed.repeatMode === 'shuffle' || parsed.repeatMode === 'list'
        ? parsed.repeatMode
        : 'list';
    const eqPreset: MusicEqPreset = isMusicEqPreset(parsed.eqPreset) ? parsed.eqPreset : 'flat';
    const eqCustomBands = normalizeEqBands(Array.isArray(parsed.eqCustomBands) ? parsed.eqCustomBands : null);
    const audioQuality: MusicQuality = isMusicQuality(parsed.audioQuality)
      ? parsed.audioQuality
      : 'high';
    return { volume, repeatMode, eqPreset, eqCustomBands, audioQuality };
  } catch {
    return {
      volume: 0.9,
      repeatMode: 'list',
      eqPreset: 'flat',
      eqCustomBands: normalizeEqBands(),
      audioQuality: 'high',
    };
  }
}

export function savePrefs(prefs: MusicPrefs): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedFavoriteIds(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveFavoriteIds(ids: string[]): void {
  try {
    localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}
