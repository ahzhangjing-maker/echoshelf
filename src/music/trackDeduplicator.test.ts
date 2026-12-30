import { describe, expect, it } from 'vitest';
import type { MusicTrack } from '../types/music';
import { countDuplicateMusicTracks, deduplicateMusicTracks } from './trackDeduplicator';

describe('trackDeduplicator', () => {
  it('keeps favorited and higher-quality copy while remapping removed IDs', () => {
    const tracks = [
      { id: 't1', title: '晴天', artist: '周杰伦', sourceId: 's1', sourceName: 'A' },
      {
        id: 't2',
        title: '晴天 ',
        artist: '周杰伦',
        sourceId: 's2',
        sourceName: 'B',
        streamUrl: 'https://cdn.example/qingtian.mp3',
        coverUrl: 'https://cdn.example/c.jpg',
      },
      { id: 't3', title: '十年', artist: '陈奕迅', sourceId: 's1', sourceName: 'A' },
      { id: 't4', title: '十年', artist: '陈奕迅', sourceId: 's2', sourceName: 'B' },
    ] as unknown as MusicTrack[];

    expect(countDuplicateMusicTracks(tracks)).toBe(2);

    const res = deduplicateMusicTracks(tracks, ['t4']);
    expect(res.removedCount).toBe(2);
    expect(res.dedupedTracks.map((t) => t.id)).toEqual(['t2', 't4']);
    expect(res.idRemap).toEqual({ t1: 't2', t3: 't4' });
  });
});
