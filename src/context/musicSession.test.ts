// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  loadSavedMusicSession,
  recordRecentTrackId,
  saveMusicSession,
} from './MusicPlayerContext';

describe('Unified Music Session Persistence', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns clean defaults when storage is empty or corrupted', () => {
    expect(loadSavedMusicSession()).toEqual({
      lastTrackId: null,
      lastTimeSec: 0,
      lastPlayedAt: 0,
      recentTrackIds: [],
      queueTrackIds: [],
    });

    localStorage.setItem('echoshelf_music_session_v1', '{broken-json');
    expect(loadSavedMusicSession().lastTrackId).toBeNull();
  });

  it('persists and restores track id, timestamp, recent history, and queue', () => {
    saveMusicSession({
      lastTrackId: 'track-2',
      lastTimeSec: 42.5,
      lastPlayedAt: 1700000000000,
      recentTrackIds: ['track-2', 'track-1'],
      queueTrackIds: ['track-1', 'track-2', 'track-3'],
    });

    const restored = loadSavedMusicSession();
    expect(restored.lastTrackId).toBe('track-2');
    expect(restored.lastTimeSec).toBe(42.5);
    expect(restored.lastPlayedAt).toBe(1700000000000);
    expect(restored.recentTrackIds).toEqual(['track-2', 'track-1']);
    expect(restored.queueTrackIds).toEqual(['track-1', 'track-2', 'track-3']);
  });

  it('deduplicates and caps recentTrackIds in MRU order', () => {
    const step1 = recordRecentTrackId(['a', 'b', 'c'], 'b', 4);
    expect(step1).toEqual(['b', 'a', 'c']);

    const step2 = recordRecentTrackId(['a', 'b', 'c'], 'd', 3);
    expect(step2).toEqual(['d', 'a', 'b']);
  });
});
