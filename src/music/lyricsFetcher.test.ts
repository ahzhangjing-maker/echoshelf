import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MusicSourceConfig, MusicTrack } from '../types/music';
import {
  cleanArtistForLyrics,
  cleanTrackTitleForLyrics,
  fetchLrclibLyrics,
  getCachedLrc,
  isLikelyLiveRadioStream,
  resolveAutoLyrics,
  setCachedLrc,
} from './lyricsFetcher';
import * as pluginEngineMod from './pluginEngine';

const SAMPLE_LRC = '[00:05.00]First lyric line\n[00:12.50]Second lyric line';

function makeTrack(overrides: Partial<MusicTrack> = {}): MusicTrack {
  return {
    id: 'tr_1',
    title: '青花瓷 (FLAC)',
    artist: '周杰伦',
    album: '我很忙',
    durationSec: 239,
    streamUrl: 'https://audio.example.invalid/qhc.flac',
    sourceId: 'src_1',
    sourceName: 'Test Source',
    ...overrides,
  };
}

describe('lyricsFetcher', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('cleans quality/format suffixes and audio extensions from titles', () => {
    expect(cleanTrackTitleForLyrics('青花瓷 (FLAC).flac')).toBe('青花瓷');
    expect(cleanTrackTitleForLyrics('Bohemian Rhapsody (Official Video)')).toBe(
      'Bohemian Rhapsody'
    );
    expect(cleanTrackTitleForLyrics('稻香 [无损].mp3')).toBe('稻香');
  });

  it('detects live internet radio streams to skip auto-lookup spam', () => {
    const radio = makeTrack({
      title: 'Main Mix (FLAC)',
      artist: 'Radio Paradise',
      durationSec: undefined,
      streamUrl: 'https://radio.example.invalid/live.m3u8',
    });
    expect(isLikelyLiveRadioStream(radio)).toBe(true);
    expect(isLikelyLiveRadioStream(makeTrack())).toBe(false);
  });

  it('fetches synced lyrics from LRCLIB /api/get and falls back to /api/search', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({}),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => [
          { syncedLyrics: null, plainLyrics: 'plain only', duration: 240 },
          { syncedLyrics: SAMPLE_LRC, duration: 238 },
        ],
      });

    const lrc = await fetchLrclibLyrics(makeTrack(), fetchMock);
    expect(lrc).toBe(SAMPLE_LRC);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('caches matched lyrics locally and serves cache hits without network calls', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ syncedLyrics: SAMPLE_LRC, duration: 239 }),
    });

    const track = makeTrack();
    const first = await resolveAutoLyrics(track, undefined, { fetchFn: fetchMock });
    expect(first?.provider).toBe('lrclib');
    expect(first?.lrc).toBe(SAMPLE_LRC);
    expect(getCachedLrc(track.title, track.artist)).toBe(SAMPLE_LRC);

    // Second call should hit cache without calling fetchMock again
    const second = await resolveAutoLyrics(track, undefined, { fetchFn: fetchMock });
    expect(second?.provider).toBe('cache');
    expect(second?.lrc).toBe(SAMPLE_LRC);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    setCachedLrc('Other Song', 'Other Artist', SAMPLE_LRC);
    expect(getCachedLrc('Other Song', 'Other Artist')).toBe(SAMPLE_LRC);
  });

  it('falls back to LRCLIB when plugin lyric lookup throws, cleans placeholder artists, and honors AbortSignal', async () => {
    expect(cleanArtistForLyrics('Unknown Artist')).toBe('');
    expect(cleanArtistForLyrics('未知')).toBe('');
    expect(cleanArtistForLyrics('群星')).toBe('');
    expect(cleanArtistForLyrics('Various Artists')).toBe('');

    vi.spyOn(pluginEngineMod, 'resolveDynamicTrackLyric').mockRejectedValueOnce(
      new Error('plugin lyric timeout')
    );
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ syncedLyrics: SAMPLE_LRC, duration: 239 }),
    });
    const pluginSource: MusicSourceConfig = {
      id: 'plug_lrc',
      name: 'Demo Plugin',
      type: 'plugin-js',
      enabled: true,
      addedAt: 1000,
      trackCount: 0,
    };

    const recovered = await resolveAutoLyrics(makeTrack(), pluginSource, {
      fetchFn: fetchMock,
    });
    expect(recovered?.provider).toBe('lrclib');
    expect(recovered?.lrc).toBe(SAMPLE_LRC);

    const aborted = new AbortController();
    aborted.abort();
    const fetchAfterAbort = vi.fn();
    const cancelled = await resolveAutoLyrics(
      makeTrack({ title: 'Never Fetched', artist: 'Someone' }),
      undefined,
      { skipCache: true, fetchFn: fetchAfterAbort, signal: aborted.signal }
    );
    expect(cancelled).toBeNull();
    expect(fetchAfterAbort).not.toHaveBeenCalled();
  });
});
