import { describe, expect, it } from 'vitest';
import type { Book } from '../types/book';
import type { MusicTrack } from '../types/music';
import { computeCrossPillarAnalytics } from './crossPillarStats';

describe('computeCrossPillarAnalytics', () => {
  it('computes pillar shares and top artists/podcasts deterministically', () => {
    const books = [
      {
        id: 'b1',
        title: '三体',
        author: '刘慈欣',
        sourceKind: 'local-text',
        chapters: [{ id: 'c1', index: 0, title: '1', durationSec: 120 }],
        progress: { chapterIndex: 0, charIndex: 0, audioTimeSec: 0, percent: 30, updatedAt: 1 },
      },
      {
        id: 'b2',
        title: '有声古籍',
        author: '佚名',
        sourceKind: 'librivox',
        chapters: [{ id: 'c1', index: 0, title: '1', durationSec: 300, audioUrl: 'https://a/1.mp3' }],
        progress: { chapterIndex: 0, charIndex: 0, audioTimeSec: 50, percent: 15, updatedAt: 2 },
      },
      {
        id: 'p1',
        title: '科技早知道',
        author: '主播',
        sourceKind: 'rss',
        chapters: [
          { id: 'e1', index: 0, title: 'ep1', durationSec: 600 },
          { id: 'e2', index: 1, title: 'ep2', durationSec: 600 },
        ],
        progress: { chapterIndex: 0, positionSec: 0, sentenceIndex: 0, mode: 'audio', completedChapters: [0, 1], percent: 100 },
      },
    ] as unknown as Book[];

    const musicTracks = [
      { id: 'm1', title: '晴天', artist: '周杰伦', sourceId: 's1', sourceName: 's1' },
      { id: 'm2', title: '七里香', artist: '周杰伦', sourceId: 's1', sourceName: 's1' },
      { id: 'm3', title: '十年', artist: '陈奕迅', sourceId: 's1', sourceName: 's1' },
    ] as unknown as MusicTrack[];

    const res = computeCrossPillarAnalytics({
      books,
      musicTracks,
      favoriteMusicIds: ['m1'],
    });

    expect(res.totalItems).toBe(6);
    expect(res.slices.find((s) => s.id === 'reading')?.count).toBe(1);
    expect(res.slices.find((s) => s.id === 'audiobook')?.count).toBe(1);
    expect(res.slices.find((s) => s.id === 'podcast')?.activeCount).toBe(2);
    expect(res.slices.find((s) => s.id === 'music')?.activeCount).toBe(1);
    expect(res.topArtists[0]).toEqual({ name: '周杰伦', count: 2 });
    expect(res.topPodcasts[0]).toEqual({ name: '科技早知道', count: 2 });
  });
});
