import type { Book } from '../types/book';
import { nativeFetch } from '../utils/nativeFetch';
import { buildScopedAuthHeaders, sanitizeRemoteHttpUrl } from '../utils/remoteUrlSafety';
import { importEpubFile, importLocalAudioFiles, importTxtFile } from '../parsers/localImport';
import { importMobiFile, importPdfFile } from '../parsers/ebookParsers';

export interface OpdsAcquisitionLink {
  href: string;
  type: string;
  label: string;
}

export interface OpdsEntry {
  id: string;
  title: string;
  author: string;
  summary: string;
  coverUrl?: string;
  navigationHref?: string;
  acquisitions: OpdsAcquisitionLink[];
}

export interface OpdsFeed {
  title: string;
  feedUrl: string;
  entries: OpdsEntry[];
}

export interface OpdsPresetCatalog {
  id: string;
  name: string;
  url: string;
  description: string;
}

export const OPDS_PUBLIC_PRESETS: OpdsPresetCatalog[] = [
  {
    id: 'standard-ebooks',
    name: 'Standard Ebooks（高质量排版公版英文书）',
    url: 'https://standardebooks.org/feeds/opds',
    description: '开源志愿者精校排版的高品质公版 EPUB 电子书库（支持免费直下）',
  },
  {
    id: 'gutenberg',
    name: 'Project Gutenberg OPDS（古登堡计划）',
    url: 'https://m.gutenberg.org/ebooks/search.opds/?sort_order=downloads',
    description: '全球最大免费公版电子书目录（热门下载榜）',
  },
];

function resolveHref(baseUrl: string, href: string): string | undefined {
  try {
    return sanitizeRemoteHttpUrl(new URL(href, baseUrl).toString());
  } catch {
    return undefined;
  }
}

function formatLabelFromMime(mime: string, href: string): string {
  const lower = `${mime} ${href}`.toLowerCase();
  if (lower.includes('epub')) return 'EPUB';
  if (lower.includes('pdf')) return 'PDF';
  if (lower.includes('mobi') || lower.includes('x-mobipocket')) return 'MOBI';
  if (lower.includes('text/plain') || lower.endsWith('.txt')) return 'TXT';
  if (lower.includes('audio/') || /\.(mp3|m4b|m4a)$/i.test(href)) return 'AUDIO';
  return mime.split('/').pop()?.toUpperCase() || 'FILE';
}

function isSupportedAcquisition(mime: string, href: string): boolean {
  const lower = `${mime} ${href}`.toLowerCase();
  return (
    lower.includes('epub') ||
    lower.includes('pdf') ||
    lower.includes('mobi') ||
    lower.includes('text/plain') ||
    lower.includes('audio/') ||
    /\.(epub|pdf|txt|mobi|mp3|m4b|m4a)(\?|$)/i.test(href)
  );
}

/**
 * Pure parser supporting both OPDS 2.0 JSON and OPDS 1.2 Atom XML catalogs
 * (Calibre-Web, Kavita, Komga, Standard Ebooks, Project Gutenberg).
 */
export function parseOpdsFeed(rawText: string, feedUrl: string): OpdsFeed {
  const safeFeedUrl = sanitizeRemoteHttpUrl(feedUrl);
  if (!safeFeedUrl) throw new Error('OPDS 目录地址必须使用 http:// 或 https:// 协议');
  const trimmed = rawText.trim();
  if (trimmed.startsWith('{')) {
    return parseOpds2Json(trimmed, safeFeedUrl);
  }
  return parseOpds1AtomXml(trimmed, safeFeedUrl);
}

function parseOpds2Json(rawJson: string, feedUrl: string): OpdsFeed {
  const data = JSON.parse(rawJson) as {
    metadata?: { title?: string };
    navigation?: { title?: string; href?: string }[];
    publications?: {
      metadata?: {
        identifier?: string;
        title?: string;
        author?: { name?: string } | { name?: string }[] | string;
        description?: string;
      };
      links?: { href?: string; rel?: string | string[]; type?: string }[];
      images?: { href?: string }[];
    }[];
  };

  const entries: OpdsEntry[] = [];

  for (const nav of data.navigation ?? []) {
    const navHref = nav.href ? resolveHref(feedUrl, nav.href) : undefined;
    if (!navHref) continue;
    entries.push({
      id: `nav:${navHref}`,
      title: nav.title || '子目录',
      author: 'OPDS 分类目录',
      summary: '',
      navigationHref: navHref,
      acquisitions: [],
    });
  }

  for (const pub of data.publications ?? []) {
    const meta = pub.metadata ?? {};
    let author = '未知作者';
    if (typeof meta.author === 'string') author = meta.author;
    else if (Array.isArray(meta.author)) {
      author = meta.author.map((a) => a.name).filter(Boolean).join(', ') || '未知作者';
    } else if (meta.author?.name) {
      author = meta.author.name;
    }

    const acquisitions: OpdsAcquisitionLink[] = [];
    for (const l of pub.links ?? []) {
      if (!l.href) continue;
      const resolved = resolveHref(feedUrl, l.href);
      if (!resolved) continue;
      const relStr = Array.isArray(l.rel) ? l.rel.join(' ') : l.rel || '';
      const mime = l.type || '';
      if (
        (relStr.includes('acquisition') || isSupportedAcquisition(mime, l.href)) &&
        isSupportedAcquisition(mime, l.href)
      ) {
        acquisitions.push({
          href: resolved,
          type: mime,
          label: formatLabelFromMime(mime, l.href),
        });
      }
    }

    const coverHref = pub.images?.[0]?.href;
    entries.push({
      id: meta.identifier || `pub:${meta.title}:${entries.length}`,
      title: meta.title || '未命名书籍',
      author,
      summary: meta.description || '',
      coverUrl: coverHref ? resolveHref(feedUrl, coverHref) : undefined,
      acquisitions,
    });
  }

  return {
    title: data.metadata?.title || 'OPDS 2.0 书库',
    feedUrl,
    entries,
  };
}

function extractXmlTagText(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  if (!m) return '';
  return m[1]
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function parseXmlAttr(tag: string, attr: string): string {
  const m = tag.match(new RegExp(`${attr}\\s*=\\s*["']([^"']+)["']`, 'i'));
  return m ? m[1].replace(/&amp;/g, '&') : '';
}

function parseOpds1AtomXml(rawXml: string, feedUrl: string): OpdsFeed {
  const titleMatch = rawXml.match(/<feed[\s\S]*?<title[^>]*>([\s\S]*?)<\/title>/i);
  const feedTitle = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, '').trim() : 'OPDS 书库';

  const entryMatches = rawXml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? [];
  const entries: OpdsEntry[] = entryMatches.map((block, idx) => {
    const id = extractXmlTagText(block, 'id') || `opds-${idx}`;
    const title = extractXmlTagText(block, 'title') || `条目 ${idx + 1}`;
    const authorBlock = block.match(/<author\b[\s\S]*?<\/author>/i)?.[0] || '';
    const author =
      extractXmlTagText(authorBlock, 'name') ||
      extractXmlTagText(block, 'dc:creator') ||
      '';
    const summary =
      extractXmlTagText(block, 'summary') || extractXmlTagText(block, 'content') || '';

    const linkTags = block.match(/<link\b[^>]*>/gi) ?? [];
    let coverUrl: string | undefined;
    let navigationHref: string | undefined;
    const acquisitions: OpdsAcquisitionLink[] = [];

    for (const tag of linkTags) {
      const href = parseXmlAttr(tag, 'href');
      if (!href) continue;
      const rel = parseXmlAttr(tag, 'rel').toLowerCase();
      const type = parseXmlAttr(tag, 'type').toLowerCase();
      const resolved = resolveHref(feedUrl, href);
      if (!resolved) continue;

      if (rel.includes('opds-spec.org/image') || rel === 'icon' || rel.includes('thumbnail')) {
        if (!coverUrl || rel.endsWith('/image')) coverUrl = resolved;
      } else if (rel.includes('acquisition')) {
        if (isSupportedAcquisition(type, resolved)) {
          acquisitions.push({
            href: resolved,
            type,
            label: formatLabelFromMime(type, resolved),
          });
        }
      } else if (
        rel === 'subsection' ||
        type.includes('application/atom+xml') ||
        type.includes('application/opds+json')
      ) {
        if (!navigationHref && !rel.includes('alternate')) {
          navigationHref = resolved;
        }
      }
    }

    return {
      id,
      title,
      author: author || (navigationHref ? '子目录' : '未知作者'),
      summary,
      coverUrl,
      navigationHref: acquisitions.length === 0 ? navigationHref : undefined,
      acquisitions,
    };
  });

  return {
    title: feedTitle,
    feedUrl,
    entries,
  };
}

export async function fetchOpdsCatalog(
  feedUrl: string,
  auth?: { username?: string; password?: string },
  authOriginUrl?: string
): Promise<OpdsFeed> {
  const url = sanitizeRemoteHttpUrl(feedUrl);
  if (!url) throw new Error('请输入以 http:// 或 https:// 开头的有效 OPDS 书库目录地址');
  const res = await nativeFetch(url, {
    method: 'GET',
    headers: buildScopedAuthHeaders(auth, authOriginUrl || url, url),
    timeoutMs: 18000,
  });
  if (!res.ok) {
    throw new Error(`OPDS 目录拉取失败（HTTP ${res.status}）`);
  }
  const text = await res.text();
  return parseOpdsFeed(text, url);
}

export async function downloadOpdsAcquisitionToBook(
  entry: OpdsEntry,
  link: OpdsAcquisitionLink,
  auth?: { username?: string; password?: string },
  authOriginUrl?: string
): Promise<Book> {
  const url = sanitizeRemoteHttpUrl(link.href);
  if (!url) throw new Error('该电子书下载链接使用了不受支持的协议，已拦截');
  const res = await nativeFetch(url, {
    method: 'GET',
    headers: buildScopedAuthHeaders(auth, authOriginUrl || '', url),
    timeoutMs: 60000,
  });
  if (!res.ok) {
    throw new Error(`下载电子书失败（HTTP ${res.status}）`);
  }
  const blob = await res.blob();
  const ext = link.label.toLowerCase() === 'audio' ? 'mp3' : link.label.toLowerCase();
  const filename = `${entry.title.replace(/[/\\:*?"<>|]/g, '_')}.${ext}`;
  const file = new File([blob], filename, { type: link.type || blob.type });

  let book: Book;
  if (ext === 'epub') {
    book = await importEpubFile(file, { title: entry.title, author: entry.author });
  } else if (ext === 'pdf') {
    book = await importPdfFile(file, { title: entry.title, author: entry.author });
  } else if (ext === 'txt') {
    book = await importTxtFile(file, { title: entry.title, author: entry.author });
  } else if (ext === 'mobi') {
    book = await importMobiFile(file, { title: entry.title, author: entry.author });
  } else {
    book = await importLocalAudioFiles([file], { title: entry.title, author: entry.author });
  }

  book.sourceKind = 'opds';
  book.sourceUrl = url;
  if (!book.coverUrl && entry.coverUrl) {
    book.coverUrl = sanitizeRemoteHttpUrl(entry.coverUrl);
  }
  if (!book.tags.includes('OPDS')) {
    book.tags = ['OPDS', ...book.tags].slice(0, 6);
  }
  return book;
}
