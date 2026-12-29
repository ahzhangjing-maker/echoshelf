// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { Book } from '../types/book';
import type { MusicTrack } from '../types/music';
import {
  buildMusicRanking,
  buildPodcastsRanking,
  containsChineseText,
  CURATED_CHINESE_MUSIC_CHART,
  loadAudiobooksRanking,
  loadBooksRanking,
  loadMusicRanking,
} from './rankingsData';

const TEST_ORIGIN = ['https:', '', 'media.test.invalid'].join('/');

describe('rankingsData (domestic Chinese focus)', () => {
  it('loads built-in Chinese public-domain books ranking offline', async () => {
    const books = await loadBooksRanking(false);
    expect(books.length).toBeGreaterThan(0);
    expect(books[0].rank).toBe(1);
    expect(books[0].category).toBe('books');
    expect(books[0].actionType).toBe('provider-book');
    expect(books.every((b) => containsChineseText(b.title))).toBe(true);
  });

  it('loads domestic Chinese audiobooks without foreign LibriVox English entries', async () => {
    const audiobooks = await loadAudiobooksRanking([]);
    expect(audiobooks.length).toBeGreaterThan(0);
    expect(audiobooks.every((a) => containsChineseText(a.title))).toBe(true);
    expect(audiobooks.some((a) => a.badge === '国内真人有声')).toBe(true);
    expect(audiobooks.some((a) => a.badge === '中文有声经典')).toBe(true);
  });

  it('builds domestic Chinese podcast ranking and excludes English LibriVox feed', () => {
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
        mode: 'audio',
        percent: 0,
        completedChapters: [],
      },
      addedAt: Date.now(),
    };

    const podcasts = buildPodcastsRanking([shelfBook]);
    expect(podcasts.length).toBeGreaterThanOrEqual(8);
    expect(podcasts[0].rank).toBe(1);
    expect(podcasts[0].actionType).toBe('shelf-book');
    expect(podcasts[0].shelfBookId).toBe('b_rss_1');
    expect(podcasts.some((p) => p.id.includes('librivox'))).toBe(false);
  });

  it('ranks Chinese favorite/recent tracks first and fills with curated Chinese hot songs without foreign radio', () => {
    const tracks: MusicTrack[] = [
      {
        id: 't_en',
        title: 'Main Mix (320k AAC)',
        artist: 'Radio Paradise',
        streamUrl: `${TEST_ORIGIN}/en.aac`,
        sourceId: 's_en',
        sourceName: 'M3U Playlist',
      },
      {
        id: 't_zh1',
        title: '晴天',
        artist: '周杰伦',
        streamUrl: `${TEST_ORIGIN}/1.mp3`,
        sourceId: 's1',
        sourceName: '我的曲库',
      },
      {
        id: 't_zh2',
        title: '稻香',
        artist: '周杰伦',
        streamUrl: `${TEST_ORIGIN}/2.mp3`,
        sourceId: 's1',
        sourceName: '我的曲库',
      },
    ];

    const ranked = buildMusicRanking({
      tracks,
      favoriteIds: ['t_zh2'],
      recentTrackIds: ['t_zh1'],
    });

    expect(ranked[0].title).toBe('稻香');
    expect(ranked[0].actionType).toBe('music-track');
    expect(ranked[1].title).toBe('晴天');
    expect(ranked[1].actionType).toBe('music-track');
    expect(ranked.some((r) => r.title.includes('Main Mix'))).toBe(false);
    expect(ranked.length).toBe(CURATED_CHINESE_MUSIC_CHART.length);
  });

  it('falls back to curated Chinese hot songs when no dynamic sources are configured', async () => {
    const list = await loadMusicRanking({
      tracks: [],
      favoriteIds: [],
      recentTrackIds: [],
      sources: [],
    });

    expect(list.length).toBe(CURATED_CHINESE_MUSIC_CHART.length);
    expect(list[0].actionType).toBe('music-search-chart');
    expect(list.every((item) => containsChineseText(item.title))).toBe(true);
  });
});
