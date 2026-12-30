import { beforeEach, describe, expect, it } from 'vitest';
import type { MusicSourceConfig, MusicSourceProbeStatus, MusicTrack } from '../types/music';
import { parseLrc } from './musicSources';
import { sortSourcesByProbeResults } from './pluginEngine';
import {
  addMusicSearchHistory,
  clearMusicSearchHistory,
  groupSearchResultsByAlbum,
  groupSearchResultsByArtist,
  loadMusicSearchHistory,
  removeMusicSearchHistory,
} from './searchHistory';

describe('Phase 2 search history, grouping, bilingual LRC, and probe auto-sort', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
        clear: () => store.clear(),
      },
    });
  });

  it('persists, deduplicates, removes, and clears search history', () => {
    addMusicSearchHistory('周杰伦');
    addMusicSearchHistory('陈奕迅');
    addMusicSearchHistory('周杰伦');
    expect(loadMusicSearchHistory()).toEqual(['周杰伦', '陈奕迅']);

    removeMusicSearchHistory('周杰伦');
    expect(loadMusicSearchHistory()).toEqual(['陈奕迅']);

    clearMusicSearchHistory();
    expect(loadMusicSearchHistory()).toEqual([]);
  });

  it('groups search tracks by artist and album sorted by track count', () => {
    const tracks: MusicTrack[] = [
      { id: '1', title: '晴天', artist: '周杰伦', album: '叶惠美', streamUrl: '', sourceId: 's', sourceName: 'S' },
      { id: '2', title: '以父之名', artist: '周杰伦', album: '叶惠美', streamUrl: '', sourceId: 's', sourceName: 'S' },
      { id: '3', title: '孤勇者', artist: '陈奕迅', album: '孤勇者', streamUrl: '', sourceId: 's', sourceName: 'S' },
    ];
    const artists = groupSearchResultsByArtist(tracks);
    expect(artists.map((a) => a.name)).toEqual(['周杰伦', '陈奕迅']);
    expect(artists[0].tracks).toHaveLength(2);

    const albums = groupSearchResultsByAlbum(tracks);
    expect(albums.map((a) => a.name)).toEqual(['叶惠美', '孤勇者']);
    expect(albums[0].tracks).toHaveLength(2);
  });

  it('merges same-timestamp bilingual LRC lines into original + translation', () => {
    const lrc = '[00:10.00]Hello world\n[00:10.00]你好世界\n[00:15.50]Second line';
    const parsed = parseLrc(lrc);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({ timeSec: 10, text: 'Hello world', translation: '你好世界' });
    expect(parsed[1]).toEqual({ timeSec: 15.5, text: 'Second line' });
  });

  it('sorts fastest working sources to top and pushes failed sources to bottom', () => {
    const makeSrc = (id: string): MusicSourceConfig => ({
      id,
      name: id,
      type: 'plugin-js',
      addedAt: 1,
      trackCount: 0,
    });
    const sources = [makeSrc('fail-1'), makeSrc('slow-ok'), makeSrc('fast-ok'), makeSrc('unprobed')];
    const probes: Record<string, MusicSourceProbeStatus> = {
      'fail-1': { resolveStatus: 'fail', resolveLatencyMs: 50 },
      'slow-ok': { resolveStatus: 'ok', resolveLatencyMs: 420 },
      'fast-ok': { resolveStatus: 'ok', resolveLatencyMs: 95 },
    };
    expect(sortSourcesByProbeResults(sources, probes).map((s) => s.id)).toEqual([
      'fast-ok',
      'slow-ok',
      'unprobed',
      'fail-1',
    ]);
  });
});
