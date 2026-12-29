import type { Book, BookChapter } from '../types/book';
import { generateId, pickCoverPalette } from '../utils/format';
import { isTauriDesktop, nativeFetch } from '../utils/nativeFetch';
import { sanitizeRemoteHttpUrl, sanitizeUrlFromFeed } from '../utils/remoteUrlSafety';
import { normalizeRssFeedUrl } from './rssPresets';

/** Bound a single podcast feed so 1000-episode shows don't blow up localStorage / IndexedDB. */
const RSS_MAX_CHAPTERS = 200;
const RSS_CHAPTER_DESC_MAX_CHARS = 300;
const RSS_FETCH_TIMEOUT_MS = 30_000;

function parseItunesDuration(raw?: string | null): number {
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) return parseInt(trimmed, 10);
  const parts = trimmed.split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function stripHtmlSafely(html: string, parser?: DOMParser): string {
  if (!html) return '';
  if (!html.includes('<') && !html.includes('&')) {
    return html.replace(/\s+/g, ' ').trim();
  }
  // Use inert DOMParser instead of innerHTML so untrusted third-party RSS feeds can never execute XSS payloads
  const doc = (parser ?? new DOMParser()).parseFromString(html, 'text/html');
  return (doc.body?.textContent || '').replace(/\s+/g, ' ').trim();
}

function getXmlTagText(parent: Element, tagNames: string[]): string {
  for (const name of tagNames) {
    const colonIdx = name.indexOf(':');
    const localName = colonIdx >= 0 ? name.slice(colonIdx + 1) : name;
    const direct = parent.getElementsByTagName(name)[0];
    if (direct?.textContent?.trim()) return direct.textContent.trim();
    if (colonIdx >= 0) {
      const nsMatch = parent.getElementsByTagNameNS('*', localName)[0];
      if (nsMatch?.textContent?.trim()) return nsMatch.textContent.trim();
    }
  }
  return '';
}

function getItunesImageHref(parent: Element): string | undefined {
  const direct =
    parent.getElementsByTagName('itunes:image')[0] ??
    parent.getElementsByTagNameNS('*', 'image')[0];
  const href = direct?.getAttribute('href')?.trim();
  return href || undefined;
}

function extractItemAudioUrl(item: Element, sourceUrl?: string): string | undefined {
  const enclosure =
    item.querySelector('enclosure') ?? item.getElementsByTagNameNS('*', 'enclosure')[0];
  const rawEnclosure = enclosure?.getAttribute('url')?.trim();
  if (rawEnclosure) return sanitizeUrlFromFeed(rawEnclosure, sourceUrl);

  // Some RSS feeds publish audio via <media:content> instead of <enclosure>.
  const directMedia = item.getElementsByTagName('media:content');
  const candidates = directMedia.length > 0 ? directMedia : item.getElementsByTagName('*');
  for (let i = 0; i < candidates.length; i++) {
    const el = candidates[i];
    if (el.localName !== 'content') continue;
    const type = el.getAttribute('type') || '';
    const url = el.getAttribute('url') || '';
    if (/^audio\//i.test(type) || /\.(mp3|m4b|m4a|ogg|opus|wav|flac)(\?|$)/i.test(url)) {
      const rawMedia = url.trim();
      if (rawMedia) return sanitizeUrlFromFeed(rawMedia, sourceUrl);
    }
  }
  return undefined;
}

function stripInvalidXmlChars(text: string): string {
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
}

function escapeXmlText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Resilient XML parsing for real-world podcast feeds: many feeds wrap show notes
 * in `<![CDATA[...]]>` (which some DOMParser implementations reject) and contain
 * stray XML 1.0 control characters. Normalize those and retry once before failing.
 */
export function parseRssXmlDocument(xmlText: string): Document {
  const parser = new DOMParser();
  const cleaned = stripInvalidXmlChars(xmlText);
  let doc = parser.parseFromString(cleaned, 'application/xml');
  if (!doc.querySelector('parsererror')) return doc;

  const withoutCdata = cleaned.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, payload: string) =>
    escapeXmlText(payload)
  );
  if (withoutCdata !== cleaned) {
    const retry = parser.parseFromString(withoutCdata, 'application/xml');
    doc = retry;
    if (!retry.querySelector('parsererror')) return retry;
  }
  return doc;
}

/**
 * Parse a standard Podcast / Audiobook RSS 2.0 XML string into an EchoShelf Book.
 * Returns null when the XML is valid but contains no playable audio entries.
 */
export function tryParseRssXmlToBook(xmlText: string, sourceUrl?: string): Book | null {
  const doc = parseRssXmlDocument(xmlText);
  if (doc.querySelector('parsererror')) {
    throw new Error('RSS XML 解析失败，请检查内容是否为有效的 RSS 2.0 订阅源。');
  }

  const channel = doc.querySelector('channel');
  if (!channel) {
    throw new Error('未在 RSS 内容中找到 <channel> 节点。');
  }

  const htmlParser = new DOMParser();
  const title = getXmlTagText(channel, ['title']) || '未命名 RSS 有声专辑';
  const author =
    getXmlTagText(channel, ['itunes:author', 'author', 'managingEditor']) || 'RSS 播客源';
  const rawDesc = getXmlTagText(channel, ['description', 'itunes:summary']);
  const description = stripHtmlSafely(rawDesc, htmlParser) || '通过标准 RSS 2.0 播客/有声书源导入。';
  const language = getXmlTagText(channel, ['language']) || 'zh-CN';

  const itunesImage = getItunesImageHref(channel);
  const standardImage = channel.querySelector('image > url')?.textContent?.trim();
  const coverUrl =
    sanitizeUrlFromFeed(itunesImage, sourceUrl) ||
    sanitizeUrlFromFeed(standardImage, sourceUrl) ||
    undefined;

  // Podcast feeds list newest episodes first; cap to the latest 200 to keep
  // localStorage/IndexedDB writes and player chapter lists responsive.
  const items = Array.from(channel.querySelectorAll('item')).slice(0, RSS_MAX_CHAPTERS);
  const bookId = generateId('rss');
  const chapters: BookChapter[] = [];

  items.forEach((item) => {
    // Public feeds may not point episode audio at localhost / LAN addresses (SSRF guard).
    const audioUrl = extractItemAudioUrl(item, sourceUrl);
    if (!audioUrl) return;

    const epTitle = getXmlTagText(item, ['title']) || `第 ${chapters.length + 1} 集`;
    const durRaw = getXmlTagText(item, ['itunes:duration', 'duration']);
    const durationSec = parseItunesDuration(durRaw);
    const epDesc = stripHtmlSafely(getXmlTagText(item, ['description', 'itunes:summary']), htmlParser);

    chapters.push({
      id: generateId(`rssch${chapters.length}`),
      index: chapters.length,
      title: epTitle,
      audioUrl,
      durationSec,
      textContent:
        epDesc.length > 30 ? epDesc.slice(0, RSS_CHAPTER_DESC_MAX_CHARS) : undefined,
    });
  });

  if (chapters.length === 0) return null;

  // Many podcasts list newest episodes first; keep RSS order or let user browse naturally
  const totalDurationSec = chapters.reduce((acc, c) => acc + (c.durationSec ?? 0), 0);

  return {
    id: bookId,
    title,
    author,
    narrator: author,
    description,
    language,
    tags: ['RSS 播客', `${chapters.length} 集`],
    sourceKind: 'rss',
    sourceId: 'rss-podcast',
    sourceUrl: sanitizeRemoteHttpUrl(sourceUrl),
    coverUrl,
    coverPalette: pickCoverPalette(title),
    chapters,
    totalDurationSec,
    isFavorite: false,
    addedAt: Date.now(),
    progress: {
      chapterIndex: 0,
      positionSec: 0,
      sentenceIndex: 0,
      mode: 'audio',
      completedChapters: [],
      percent: 0,
    },
  };
}

export function parseRssXmlToBook(xmlText: string, sourceUrl?: string): Book {
  const book = tryParseRssXmlToBook(xmlText, sourceUrl);
  if (!book) {
    throw new Error('该 RSS 源中没有找到可播放的音频条目（缺少 <enclosure url="..."> 或 audio media:content）。');
  }
  return book;
}

const LIBRIVOX_CATALOG_MAX_BOOKS = 3;

async function fetchRssResponse(url: string): Promise<Response> {
  let response: Response;
  try {
    response = await nativeFetch(url, { timeoutMs: RSS_FETCH_TIMEOUT_MS });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    if (isTimeout) {
      throw new Error('抓取该 RSS 订阅链接超时（超过 30 秒），请检查网络或稍后重试。');
    }
    // Tauri desktop goes through the native HTTP client (no browser CORS), so
    // a fetch failure there is a real network/timeout problem — don't tell
    // desktop users to "work around CORS".
    if (isTauriDesktop()) {
      throw new Error(
        '无法访问该 RSS 订阅链接（网络不可达或地址无效），请检查链接是否可访问后重试。'
      );
    }
    throw new Error(
      '浏览器跨域策略（CORS）阻止了抓取该播客 RSS（部分站点未开启跨域或跳转缺少 CORS 头）。建议使用 EchoShelf 桌面客户端、通过 Docker/自托管开启 /__proxy 代理，或在下方展开「粘贴 XML」导入。'
    );
  }

  if (!response.ok) {
    throw new Error(`RSS 请求失败（HTTP ${response.status}）`);
  }
  return response;
}

/**
 * LibriVox `latest_releases` is a project catalog: each <item> links to a LibriVox
 * project page rather than carrying <enclosure> audio. Resolve a bounded number of
 * project pages to their real `https://librivox.org/rss/<id>` audio feeds.
 */
async function expandLibrivoxCatalog(xmlText: string, feedUrl: string): Promise<Book[]> {
  let host = '';
  try {
    host = new URL(feedUrl).hostname.toLowerCase();
  } catch {
    return [];
  }
  if (host !== 'librivox.org' && host !== 'www.librivox.org') return [];

  const doc = parseRssXmlDocument(xmlText);
  if (doc.querySelector('parsererror')) return [];
  const links = Array.from(doc.querySelectorAll('channel > item > link'))
    .map((el) => sanitizeUrlFromFeed(el.textContent?.trim(), feedUrl))
    .filter((url): url is string => Boolean(url && /^https?:\/\/[^/]*librivox\.org\//i.test(url)));
  const projectUrls = Array.from(new Set(links)).slice(0, LIBRIVOX_CATALOG_MAX_BOOKS);
  if (projectUrls.length === 0) return [];

  const books: Book[] = [];
  for (const projectUrl of projectUrls) {
    try {
      const html = await (await fetchRssResponse(projectUrl)).text();
      const projectRss = (html.match(/https?:\/\/librivox\.org\/rss\/\d+/g) ?? [])
        .map((raw) => sanitizeUrlFromFeed(raw, projectUrl))
        .find((url): url is string => Boolean(url));
      if (!projectRss) continue;
      const book = tryParseRssXmlToBook(
        await (await fetchRssResponse(projectRss)).text(),
        projectRss
      );
      if (book) books.push(book);
    } catch {
      // Skip an individual unavailable project and keep expanding the rest.
    }
  }
  return books;
}

/**
 * Fetch a remote RSS feed and return one or more playable books. Regular podcast /
 * audiobook feeds yield a single book; catalog-style feeds (e.g. LibriVox new
 * releases) are expanded into their underlying per-project audio RSS feeds.
 */
export async function fetchAndParseRssBooks(url: string): Promise<Book[]> {
  const cleaned = sanitizeRemoteHttpUrl(normalizeRssFeedUrl(url));
  if (!cleaned) {
    throw new Error('请输入以 http:// 或 https:// 开头的 RSS 订阅链接。');
  }

  const xmlText = await (await fetchRssResponse(cleaned)).text();
  const direct = tryParseRssXmlToBook(xmlText, cleaned);
  if (direct) return [direct];

  const expanded = await expandLibrivoxCatalog(xmlText, cleaned);
  if (expanded.length > 0) return expanded;

  throw new Error('该 RSS 源中没有找到可播放的音频条目（缺少 <enclosure url="..."> 或 audio media:content）。');
}

/**
 * Fetch remote RSS feed (requires CORS-enabled feed server).
 */
export async function fetchAndParseRssUrl(url: string): Promise<Book> {
  const books = await fetchAndParseRssBooks(url);
  return books[0];
}

export const SAMPLE_RSS_XML = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
  <channel>
    <title>LibriVox 精选公版短篇播客示例</title>
    <itunes:author>LibriVox Public Domain Volunteers</itunes:author>
    <language>en-US</language>
    <description>标准 RSS 2.0 播客源演示：包含真实可播放的公版经典有声书音频直链。</description>
    <item>
      <title>The Art of War - Chapter 1: Laying Plans</title>
      <enclosure url="https://www.archive.org/download/art_of_war_librivox/art_of_war_01-02_sun_tzu_64kb.mp3" type="audio/mpeg" />
      <itunes:duration>07:40</itunes:duration>
      <description>Sun Tzu said: The art of war is of vital importance to the State. It is a matter of life and death, a road either to safety or to ruin.</description>
    </item>
    <item>
      <title>The Art of War - Chapter 3: Attack by Stratagem</title>
      <enclosure url="https://www.archive.org/download/art_of_war_librivox/art_of_war_03-04_sun_tzu_64kb.mp3" type="audio/mpeg" />
      <itunes:duration>08:12</itunes:duration>
      <description>Hence to fight and conquer in all your battles is not supreme excellence; supreme excellence consists in breaking the enemy's resistance without fighting.</description>
    </item>
  </channel>
</rss>`;
