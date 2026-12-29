import type { Book } from '../types/book';
import { nativeFetch } from '../utils/nativeFetch';
import { buildScopedAuthHeaders, sanitizeRemoteHttpUrl, sanitizeUrlFromFeed } from '../utils/remoteUrlSafety';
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
  category?: string;
}

export const OPDS_PUBLIC_PRESETS: OpdsPresetCatalog[] = [
  {
    id: 'gutenberg-chinese',
    name: 'Project Gutenberg · 中文公版经典',
    url: 'https://www.gutenberg.org/ebooks/search.opds/?query=l.zh',
    description: '按中文筛选的古登堡公版电子书，含古典文学、历史与哲学典籍',
    category: '中文公版',
  },
  {
    id: 'gutenberg-popular',
    name: 'Project Gutenberg · 全球热门下载榜',
    url: 'https://www.gutenberg.org/ebooks/search.opds/?sort_order=downloads',
    description: '7 万+ 公版电子书热门榜，支持直接浏览并一键导入 EPUB / MOBI / TXT',
    category: '综合公版',
  },
  {
    id: 'gutenberg-root',
    name: 'Project Gutenberg · 全部分类总库',
    url: 'https://www.gutenberg.org/ebooks/search.opds/',
    description: '古登堡计划完整 OPDS 总目录，支持按语言、书架与主题逐级浏览',
    category: '综合公版',
  },
  {
    id: 'cbeta',
    name: 'CBETA 漢文大藏經',
    url: 'https://www.cbeta.org/opds',
    description: '中华电子佛典协会公版 EPUB 目录，依藏经 → 册次 → 经目逐级浏览下载',
    category: '中文古籍',
  },
  {
    id: 'feedbooks',
    name: 'Feedbooks · 经典电子书目录',
    url: 'https://catalog.feedbooks.com/catalog/index.atom',
    description: '按题材分类整理的世界文学与公版书库，涵盖小说、科幻与社科',
    category: '世界名著',
  },
  {
    id: 'manybooks',
    name: 'ManyBooks · 免费电子书目录',
    url: 'https://manybooks.net/opds/index.php',
    description: '聚合 5 万+ 免费公版与知识共享电子书，支持按分类与语言浏览',
    category: '免费书库',
  },
  {
    id: 'internet-archive',
    name: 'Internet Archive · 开放图书馆',
    url: 'https://bookserver.archive.org/catalog/',
    description: '互联网档案馆开放电子书馆藏，覆盖多语种历史文献与经典著作',
    category: '开放馆藏',
  },
  {
    id: 'oapen-academic',
    name: 'OAPEN · 开放获取学术专著',
    url: 'https://library.oapen.org/opds',
    description: '经同行评审的开放获取学术图书目录，涵盖人文、社科与理工专著',
    category: '学术专著',
  },
];

function resolveHref(baseUrl: string, href: string): string | undefined {
  try {
    // Links inside a public catalog must never resolve to localhost / LAN targets.
    return sanitizeUrlFromFeed(new URL(href, baseUrl).toString(), baseUrl);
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
 * (Calibre-Web, Kavita, Komga, Project Gutenberg, CBETA).
 */
export function parseOpdsFeed(rawText: string, feedUrl: string): OpdsFeed {
  const safeFeedUrl = sanitizeRemoteHttpUrl(feedUrl);
  if (!safeFeedUrl) throw new Error('OPDS 目录地址必须使用 http:// 或 https:// 协议');
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('OPDS 目录返回了空内容，请检查目录地址是否正确。');
  }
  if (trimmed.startsWith('{')) {
    return parseOpds2Json(trimmed, safeFeedUrl);
  }
  return parseOpds1AtomXml(trimmed, safeFeedUrl);
}

function parseOpds2Json(rawJson: string, feedUrl: string): OpdsFeed {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('OPDS 2.0 JSON 目录解析失败，请检查目录地址是否正确。');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('OPDS 2.0 JSON 目录格式无效。');
  }
  const data = parsed as {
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

  for (const nav of Array.isArray(data.navigation) ? data.navigation : []) {
    if (!nav?.href) continue;
    const navHref = resolveHref(feedUrl, nav.href);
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

  for (const pub of Array.isArray(data.publications) ? data.publications : []) {
    if (!pub || typeof pub !== 'object') continue;
    const meta = pub.metadata ?? {};
    let author = '未知作者';
    if (typeof meta.author === 'string') author = meta.author;
    else if (Array.isArray(meta.author)) {
      author = meta.author.map((a) => a?.name).filter(Boolean).join(', ') || '未知作者';
    } else if (meta.author?.name) {
      author = meta.author.name;
    }

    const acquisitions: OpdsAcquisitionLink[] = [];
    for (const l of Array.isArray(pub.links) ? pub.links : []) {
      if (!l?.href) continue;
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

function atomChildByLocalName(parent: Element, localName: string): Element | undefined {
  const children = parent.children;
  for (let i = 0; i < children.length; i++) {
    if (children[i].localName === localName) return children[i];
  }
  return undefined;
}

/** Collect descendants by case-insensitive localName (namespace-prefix agnostic). */
function atomCollectByLocalName(root: Element, localName: string): Element[] {
  const out: Element[] = [];
  const target = localName.toLowerCase();
  const visit = (el: Element) => {
    const children = el.children;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if ((child.localName || '').toLowerCase() === target) out.push(child);
      if (child.children.length > 0) visit(child);
    }
  };
  visit(root);
  return out;
}

function atomText(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function stripHtmlMarkup(input: string): string {
  return input
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseOpds1AtomXml(rawXml: string, feedUrl: string): OpdsFeed {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawXml, 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error(
      'OPDS 目录解析失败：返回内容不是合法的 XML（可能是登录页或 HTML 网页），请确认地址是 OPDS 目录而非书库首页。'
    );
  }
  const root = doc.documentElement;
  const rootName = root?.localName?.toLowerCase() ?? '';
  if (rootName !== 'feed') {
    throw new Error(
      rootName === 'html'
        ? '该地址返回的是 HTML 网页（可能是登录页或书库门户），并非 OPDS 目录；请填写书库提供的 OPDS 订阅地址。'
        : `OPDS 目录格式不受支持（根节点为 <${rootName || '空'}>，应为 <feed>）。`
    );
  }

  const feedTitle =
    stripHtmlMarkup(atomText(atomChildByLocalName(root, 'title'))) || 'OPDS 书库';
  const entryEls = atomCollectByLocalName(root, 'entry');

  const entries: OpdsEntry[] = entryEls.map((entryEl, idx) => {
    const id = atomText(atomChildByLocalName(entryEl, 'id')) || `opds-${idx}`;
    const title =
      stripHtmlMarkup(atomText(atomChildByLocalName(entryEl, 'title'))) || `条目 ${idx + 1}`;

    const authorEl = atomChildByLocalName(entryEl, 'author');
    const creatorEl = atomCollectByLocalName(entryEl, 'creator')[0];
    const author =
      atomText(authorEl ? atomChildByLocalName(authorEl, 'name') : undefined) ||
      atomText(creatorEl) ||
      '';

    const summaryEl =
      atomChildByLocalName(entryEl, 'summary') ?? atomChildByLocalName(entryEl, 'content');
    const summary = stripHtmlMarkup(atomText(summaryEl));

    const linkEls = atomCollectByLocalName(entryEl, 'link');
    let coverUrl: string | undefined;
    let navigationHref: string | undefined;
    const acquisitions: OpdsAcquisitionLink[] = [];

    for (const linkEl of linkEls) {
      const href = linkEl.getAttribute('href')?.trim();
      if (!href) continue;
      const rel = (linkEl.getAttribute('rel') || '').toLowerCase();
      const type = (linkEl.getAttribute('type') || '').toLowerCase();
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
  let res: Response;
  try {
    res = await nativeFetch(url, {
      method: 'GET',
      headers: buildScopedAuthHeaders(auth, authOriginUrl || url, url),
      timeoutMs: 18000,
    });
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error(
        '无法连接到该 OPDS 书源（可能受浏览器跨域限制或网络超时）。请检查网络连接，或在桌面端打开以绕过浏览器跨域限制。'
      );
    }
    throw err;
  }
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
  let res: Response;
  try {
    res = await nativeFetch(url, {
      method: 'GET',
      headers: buildScopedAuthHeaders(auth, authOriginUrl || '', url),
      timeoutMs: 60000,
    });
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error(
        '下载电子书失败（目标站点限制了浏览器跨域下载或网络连接中断）。请刷新页面重试，或使用桌面端直接下载。'
      );
    }
    throw err;
  }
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
