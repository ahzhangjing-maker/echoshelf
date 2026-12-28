// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  nativeFetch: vi.fn(),
  isTauri: true,
}));

vi.mock('../utils/nativeFetch', () => ({
  nativeFetch: (...args: unknown[]) => mocks.nativeFetch(...args),
  isTauriDesktop: () => mocks.isTauri,
}));

import { fetchAndParseRssBooks, parseRssXmlToBook } from './rssParser';
import { normalizeRssFeedUrl, RSS_PUBLIC_PRESETS } from './rssPresets';

const AUDIO_MP3 = 'https://www.archive.org/download/sample/sample_01_64kb.mp3';

function rssResponse(xml: string): Response {
  return new Response(xml, { status: 200, headers: { 'Content-Type': 'application/rss+xml' } });
}

const LIBRIVOX_CATALOG_XML = `<?xml version="1.0" ?><rss version="2.0">
<channel>
  <title>LibriVox's New Releases</title>
  <description>Catalog of newly released projects</description>
  <item>
    <title>Project One</title>
    <link>https://librivox.org/project-one/</link>
    <description>First project</description>
  </item>
  <item>
    <title>Project Two</title>
    <link>https://librivox.org/project-two/</link>
    <description>Second project</description>
  </item>
</channel>
</rss>`;

function projectPageHtml(rssId: number): string {
  return `<html><body><a href="https://librivox.org/rss/${rssId}">Subscribe</a></body></html>`;
}

function projectRssXml(title: string): string {
  return `<?xml version="1.0" ?><rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
<channel>
  <title>${title}</title>
  <itunes:author>LibriVox</itunes:author>
  <item>
    <title>Chapter 1</title>
    <enclosure url="${AUDIO_MP3}" type="audio/mpeg" />
    <itunes:duration>00:12:30</itunes:duration>
  </item>
</channel>
</rss>`;
}

describe('rssParser', () => {
  afterEach(() => {
    mocks.nativeFetch.mockReset();
    mocks.isTauri = true;
  });

  it('accepts audio <media:content> when <enclosure> is absent', () => {
    const xml = `<?xml version="1.0" ?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
      <channel><title>Media Podcast</title>
        <item><title>Episode 1</title><media:content url="${AUDIO_MP3}" type="audio/mpeg" /></item>
      </channel></rss>`;
    const book = parseRssXmlToBook(xml, 'https://example.org/feed.xml');
    expect(book.chapters).toHaveLength(1);
    expect(book.chapters[0].audioUrl).toBe(AUDIO_MP3);
  });

  it('rejects private/local audio URLs from public feeds', () => {
    const xml = `<?xml version="1.0" ?><rss version="2.0">
      <channel><title>Local</title>
        <item><title>Episode</title><enclosure url="http://127.0.0.1:8080/a.mp3" type="audio/mpeg" /></item>
      </channel></rss>`;
    expect(() => parseRssXmlToBook(xml, 'https://example.org/feed.xml')).toThrow(
      /没有找到可播放的音频条目/
    );
  });

  it('expands LibriVox latest_releases catalog into per-project audio books', async () => {
    mocks.nativeFetch.mockImplementation(async (url: string) => {
      if (url === 'https://librivox.org/rss/latest_releases') {
        return rssResponse(LIBRIVOX_CATALOG_XML);
      }
      if (url === 'https://librivox.org/project-one/') return rssResponse(projectPageHtml(22798));
      if (url === 'https://librivox.org/project-two/') return rssResponse(projectPageHtml(22799));
      if (url === 'https://librivox.org/rss/22798') return rssResponse(projectRssXml('Project One'));
      if (url === 'https://librivox.org/rss/22799') return rssResponse(projectRssXml('Project Two'));
      throw new Error(`unexpected URL: ${url}`);
    });

    const books = await fetchAndParseRssBooks('https://librivox.org/rss/latest_releases');
    expect(books).toHaveLength(2);
    expect(books.map((b) => b.title)).toEqual(['Project One', 'Project Two']);
    expect(books[0].chapters[0].audioUrl).toBe(AUDIO_MP3);
    expect(books[0].chapters[0].durationSec).toBe(750);
  });

  it('caps catalog expansion and returns a clear error when expansion yields nothing', async () => {
    mocks.nativeFetch.mockImplementation(async (url: string) => {
      if (url === 'https://librivox.org/rss/latest_releases') return rssResponse(LIBRIVOX_CATALOG_XML);
      return rssResponse('<html><body>No RSS link here</body></html>');
    });
    await expect(fetchAndParseRssBooks('https://librivox.org/rss/latest_releases')).rejects.toThrow(
      /没有找到可播放的音频条目/
    );
    expect(mocks.nativeFetch).toHaveBeenCalledTimes(3); // feed + 2 project pages
  });

  it('parses CDATA-wrapped real podcast feeds with control characters', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0">
      <channel><title><![CDATA[故事FM]]></title>
        <item>
          <title><![CDATA[E921. 那时候，你有喜欢过我吗？]]></title>
          <description><![CDATA[<p>青春与回音 & 故事：那些没能等来回音的追问，最终都落在了各自的沉默里，成为很久以后仍能记得的瞬间。</p>]]></description>
          <enclosure url="${AUDIO_MP3}" type="audio/mp4" />
        </item>
      </channel></rss>`;
    const book = parseRssXmlToBook(`${xml}\u0002`, 'https://feeds.storyfm.cn/storyfm.xml');
    expect(book.title).toBe('故事FM');
    expect(book.chapters[0].title).toBe('E921. 那时候，你有喜欢过我吗？');
    expect(book.chapters[0].textContent).toContain('青春与回音 & 故事');
  });

  it('caps chapters and truncates show notes for 1000-episode podcast feeds', () => {
    const items = Array.from({ length: 205 }, (_, i) =>
      `<item><title>Episode ${i}</title><description>${'Show notes '.repeat(60)}</description>` +
      `<enclosure url="https://example.org/ep${i}.mp3" type="audio/mpeg" /></item>`
    ).join('');
    const book = parseRssXmlToBook(
      `<?xml version="1.0"?><rss version="2.0"><channel><title>Long Show</title>${items}</channel></rss>`,
      'https://example.org/feed.xml'
    );
    expect(book.chapters).toHaveLength(200);
    expect(book.chapters[0].title).toBe('Episode 0');
    expect(book.chapters[0].textContent?.length).toBeLessThanOrEqual(300);
  });

  it('rewrites known non-CORS redirect URLs to canonical RSS endpoints', async () => {
    expect(normalizeRssFeedUrl('https://storyfm.cn/feed/episodes')).toBe(
      'https://feeds.storyfm.cn/storyfm.xml'
    );
    mocks.nativeFetch.mockResolvedValue(rssResponse(
      '<?xml version="1.0"?><rss version="2.0"><channel><title>故事FM</title>' +
      `<item><title>E1</title><enclosure url="${AUDIO_MP3}" type="audio/mp4" /></item></channel></rss>`
    ));
    const books = await fetchAndParseRssBooks('https://storyfm.cn/feed/episodes');
    expect(books[0].title).toBe('故事FM');
    expect(mocks.nativeFetch).toHaveBeenCalledWith('https://feeds.storyfm.cn/storyfm.xml', expect.anything());
  });

  it('ships verified Chinese podcast presets with unique ids and HTTPS URLs', () => {
    expect(new Set(RSS_PUBLIC_PRESETS.map((p) => p.id)).size).toBe(RSS_PUBLIC_PRESETS.length);
    for (const preset of RSS_PUBLIC_PRESETS) {
      expect(preset.url).toMatch(/^https:\/\//);
      expect(preset.name).toBeTruthy();
      expect(preset.category).toBeTruthy();
    }
    expect(RSS_PUBLIC_PRESETS.map((p) => p.name)).toEqual(
      expect.arrayContaining(['声东击西', '迟早更新', '故事FM', '内核恐慌 Kernel Panic', "What's Next｜科技早知道", '随机波动 Stochastic Volatility'])
    );
  });
});
