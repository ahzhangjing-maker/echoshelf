// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { Book } from '../types/book';
import type { MusicTrack } from '../types/music';
import {
  buildMusicRanking,
  buildPodcastsRanking,
  loadBooksRanking,
  OPEN_MUSIC_CHART_TRACKS,
} from './rankingsData';

const TEST_ORIGIN = ['https:', '', 'media.test.invalid'].join('/');

describe('rankingsData', () => {
  it('loads built-in Chinese public-domain books ranking offline', async () => {
    const books = await loadBooksRanking(false);
    expect(books.length).toBeGreaterThan(0);
    expect(books[0].rank).toBe(1);
    expect(books[0].category).toBe('books');
    expect(books[0].actionType).toBe('provider-book');
  });

  it('builds podcast ranking and marks already subscribed RSS feeds', () => {
    const shelfBook: Book = {
      id: 'b_rss_1',
      title: '声东击西',
      author: '声东击西',
      description: 'desc',
      language: 'zh',
      tags: ['RSS'],
      sourceKind: 'rss',
      sourceUrl: 'https://etw.fm/rss',
      coverPalette: ['#111', '#222', '#333'],
      chapters: [{ id: 'c1', index: 0, title: 'EP1', audioUrl: `${TEST_ORIGIN}/ep1.mp3` }],
      totalDurationSec: 600,
      isFavorite: false,
      progress: {
        chapterIndex: 0,
        positionSec: 0,
        sentenceIndex: 0,
        percent: 0,
        mode: 'audio',
        completedChapters: [],
      },
      addedAt: Date.now(),
    };

    const podcasts = buildPodcastsRanking([shelfBook]);
    expect(podcasts.length).toBeGreaterThanOrEqual(5);
    expect(podcasts[0].rank).toBe(1);
    expect(podcasts[0].actionType).toBe('shelf-book');
    expect(podcasts[0].shelfBookId).toBe('b_rss_1');
    expect(podcasts[1].actionType).toBe('rss-podcast');
  });

  it('ranks favorite and recently played music tracks ahead of open radio streams', () => {
    const tracks: MusicTrack[] = [
      {
        id: 't1',
        title: 'Normal Song',
        artist: 'Artist A',
        streamUrl: `${TEST_ORIGIN}/1.mp3`,
        sourceId: 's1',
        sourceName: 'My Source',
      },
      {
        id: 't2',
        title: 'Favorite Hit',
        artist: 'Artist B',
        streamUrl: `${TEST_ORIGIN}/2.mp3`,
        sourceId: 's1',
        sourceName: 'My Source',
      },
    ];

    const ranked = buildMusicRanking({
      tracks,
      favoriteIds: ['t2'],
      recentTrackIds: ['t1'],
    });

    expect(ranked[0].title).toBe('Favorite Hit');
    expect(ranked[0].rank).toBe(1);
    expect(ranked[1].title).toBe('Normal Song');
    expect(ranked.length).toBe(2 + OPEN_MUSIC_CHART_TRACKS.length);
  });
});
