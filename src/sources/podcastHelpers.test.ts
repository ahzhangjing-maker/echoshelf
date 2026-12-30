import { describe, expect, it } from 'vitest';
import type { Book } from '../types/book';
import { buildPodcastInbox, parseShownotesSegments } from './podcastHelpers';

describe('parseShownotesSegments', () => {
  it('parses MM:SS and HH:MM:SS timestamps into clickable segments safely', () => {
    const segs = parseShownotesSegments('开场白 02:15 核心讨论，以及 1:05:30 总结。');
    expect(segs).toEqual([
      { type: 'text', value: '开场白 ' },
      { type: 'timestamp', value: '02:15', seconds: 135 },
      { type: 'text', value: ' 核心讨论，以及 ' },
      { type: 'timestamp', value: '1:05:30', seconds: 3930 },
      { type: 'text', value: ' 总结。' },
    ]);
  });

  it('returns plain text when no valid timestamp exists', () => {
    expect(parseShownotesSegments('没有时间戳的简介')).toEqual([
      { type: 'text', value: '没有时间戳的简介' },
    ]);
    expect(parseShownotesSegments('')).toEqual([]);
  });
});

describe('buildPodcastInbox', () => {
  const mkShow = (id: string, title: string, addedAt: number, eps: string[], completed: number[] = []): Book =>
    ({
      id,
      title,
      author: `${title} 主播`,
      description: '',
      language: 'zh-CN',
      tags: [],
      sourceKind: 'rss',
      coverPalette: ['#111', '#222', '#fff'],
      chapters: eps.map((t, i) => ({ id: `${id}-c${i}`, index: i, title: t, durationSec: 600 })),
      totalDurationSec: eps.length * 600,
      isFavorite: false,
      addedAt,
      progress: {
        chapterIndex: 0,
        positionSec: 0,
        sentenceIndex: 0,
        mode: 'audio',
        completedChapters: completed,
        percent: 0,
      },
    }) as Book;

  it('interleaves latest episodes across shows and supports unplayedOnly filter', () => {
    const shows = [
      mkShow('a', '节目A', 200, ['A1', 'A2', 'A3'], [0]),
      mkShow('b', '节目B', 300, ['B1', 'B2']),
    ];

    const all = buildPodcastInbox(shows, { perShowLimit: 2 });
    expect(all.map((i) => i.episodeTitle)).toEqual(['B1', 'A1', 'B2', 'A2']);

    const unplayed = buildPodcastInbox(shows, { perShowLimit: 2, unplayedOnly: true });
    expect(unplayed.map((i) => i.episodeTitle)).toEqual(['B1', 'A2', 'B2', 'A3']);
  });
});
