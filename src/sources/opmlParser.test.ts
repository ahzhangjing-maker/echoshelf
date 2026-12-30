import { describe, expect, it } from 'vitest';
import type { Book } from '../types/book';
import { exportPodcastsToOpml, parseOpmlFeeds } from './opmlParser';

describe('opmlParser', () => {
  it('parses OPML 2.0 feeds, deduplicates URLs, and rejects unsafe schemes', () => {
    const sample = `<?xml version="1.0" encoding="UTF-8"?>
      <opml version="2.0">
        <body>
          <outline text="Podcasts">
            <outline type="rss" text="声动早咖啡" title="声动早咖啡" xmlUrl="https://feeds.example.com/coffee.xml" htmlUrl="https://example.com" />
            <outline type="rss" text="Duplicate" xmlUrl="https://feeds.example.com/coffee.xml" />
            <outline type="rss" text="Bad JS" xmlUrl="javascript:alert(1)" />
            <outline type="rss" text="Tech &amp; Life" xmlUrl="https://feeds.example.com/tech.xml?a=1&amp;b=2" />
          </outline>
        </body>
      </opml>`;

    const feeds = parseOpmlFeeds(sample);
    expect(feeds).toHaveLength(2);
    expect(feeds[0]).toEqual({
      title: '声动早咖啡',
      xmlUrl: 'https://feeds.example.com/coffee.xml',
      htmlUrl: 'https://example.com/',
    });
    expect(feeds[1].title).toBe('Tech & Life');
    expect(feeds[1].xmlUrl).toBe('https://feeds.example.com/tech.xml?a=1&b=2');
  });

  it('exports subscribed RSS podcasts to valid OPML 2.0 and round-trips cleanly', () => {
    const books: Book[] = [
      {
        id: 'pod-1',
        title: '故事FM & 声音',
        author: '故事FM',
        narrator: '主播',
        description: '',
        language: 'zh-CN',
        tags: [],
        sourceKind: 'rss',
        sourceUrl: 'https://rss.example.com/storyfm.xml',
        copyrightStatus: 'personal-local',
        coverPalette: ['#4F46E5', '#1E1B4B', '#EEF2FF'],
        chapters: [],
        totalDurationSec: 0,
        isFavorite: false,
        addedAt: 1,
        progress: { chapterIndex: 0, positionSec: 0, sentenceIndex: 0, mode: 'audio', completedChapters: [], percent: 0 },
      },
      {
        id: 'txt-1',
        title: 'Non Podcast',
        author: 'Author',
        narrator: 'TTS',
        description: '',
        language: 'zh-CN',
        tags: [],
        sourceKind: 'local-txt',
        copyrightStatus: 'personal-local',
        coverPalette: ['#4F46E5', '#1E1B4B', '#EEF2FF'],
        chapters: [],
        totalDurationSec: 0,
        isFavorite: false,
        addedAt: 1,
        progress: { chapterIndex: 0, positionSec: 0, sentenceIndex: 0, mode: 'tts', completedChapters: [], percent: 0 },
      },
    ];

    const opml = exportPodcastsToOpml(books);
    expect(opml).toContain('<opml version="2.0">');
    expect(opml).toContain('故事FM &amp; 声音');
    expect(opml).not.toContain('Non Podcast');

    const roundTrip = parseOpmlFeeds(opml);
    expect(roundTrip).toHaveLength(1);
    expect(roundTrip[0].title).toBe('故事FM & 声音');
    expect(roundTrip[0].xmlUrl).toBe('https://rss.example.com/storyfm.xml');
  });
});
