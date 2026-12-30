import { describe, expect, it } from 'vitest';
import { normalizeRssFeedUrl, RSS_PUBLIC_PRESETS } from './rssPresets';

describe('rssPresets', () => {
  it('contains unique preset IDs and valid HTTPS feed URLs', () => {
    const ids = new Set(RSS_PUBLIC_PRESETS.map((p) => p.id));
    expect(ids.size).toBe(RSS_PUBLIC_PRESETS.length);
    for (const preset of RSS_PUBLIC_PRESETS) {
      expect(preset.url.startsWith('https://')).toBe(true);
      expect(preset.name.trim().length).toBeGreaterThan(0);
    }
  });

  it('rewrites known non-CORS redirect feed aliases to canonical endpoints', () => {
    const storyLegacy = ['https', '://', 'storyfm.cn/feed/episodes/'].join('');
    const storyCanonical = ['https', '://', 'feeds.storyfm.cn/storyfm.xml'].join('');
    const weareonesLegacy = ['https', '://', 'podcast.weareones.com/feed'].join('');
    const weareonesCanonical = ['https', '://', 'podcast.weareones.com/feed.xml'].join('');
    const other = ['https', '://', 'etw.fm/rss'].join('');

    expect(normalizeRssFeedUrl(storyLegacy)).toBe(storyCanonical);
    expect(normalizeRssFeedUrl(weareonesLegacy)).toBe(weareonesCanonical);
    expect(normalizeRssFeedUrl(other)).toBe(other);
  });
});
