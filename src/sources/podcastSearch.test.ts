import { describe, expect, it, vi } from 'vitest';
import { normalizeItunesPodcastResults, searchPodcastsByName } from './podcastSearch';

describe('podcastSearch', () => {
  const feedA = ['https', '://', 'feeds.example.com/show-a.xml'].join('');
  const feedB = ['https', '://', 'feeds.example.com/show-b.xml'].join('');
  const artA = ['https', '://', 'cdn.example.com/a-600.jpg'].join('');

  it('normalizes valid podcast results, deduplicates feedUrl, and filters unsafe/missing feeds', () => {
    const raw = [
      {
        collectionId: 101,
        collectionName: '科技漫谈',
        artistName: '主播甲',
        feedUrl: feedA,
        artworkUrl600: artA,
        trackCount: 42,
        primaryGenreName: 'Technology',
      },
      // duplicate feedUrl
      {
        collectionId: 102,
        collectionName: '科技漫谈 重复',
        feedUrl: feedA,
      },
      // missing feedUrl
      {
        collectionId: 103,
        collectionName: '无源播客',
      },
      // unsafe protocol
      {
        collectionId: 104,
        collectionName: '不安全源',
        feedUrl: 'javascript:alert(1)',
      },
      {
        collectionId: 105,
        collectionName: '故事工坊',
        artistName: '主播乙',
        feedUrl: feedB,
      },
    ];

    const normalized = normalizeItunesPodcastResults(raw);
    expect(normalized).toHaveLength(2);
    expect(normalized[0]).toEqual({
      id: 'itunes:101',
      title: '科技漫谈',
      author: '主播甲',
      feedUrl: feedA,
      artworkUrl: artA,
      episodeCount: 42,
      genre: 'Technology',
    });
    expect(normalized[1].id).toBe('itunes:105');
    expect(normalized[1].feedUrl).toBe(feedB);
  });

  it('returns empty array for blank search term without fetching', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const results = await searchPodcastsByName('   ');
    expect(results).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
