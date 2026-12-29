import type { Book } from '../types/book';
import { buildQuickTextBook, extractArticleFromHtml } from '../parsers/webArticleParser';
import { generateId } from '../utils/format';
import { isTauriDesktop, nativeFetch } from '../utils/nativeFetch';
import { sanitizeRemoteHttpUrl } from '../utils/remoteUrlSafety';
import { parseCustomJsonBooks } from './customJsonProvider';
import { type OpdsFeed, parseOpdsFeed } from './opdsProvider';
import { fetchAndParseRssBooks, tryParseRssXmlToBook } from './rssParser';
import { normalizeRssFeedUrl } from './rssPresets';

export type SavedBookSourceKind = 'opds' | 'rss' | 'json';

export interface SavedBookSource {
  id: string;
  name: string;
  url: string;
  kind: SavedBookSourceKind;
  addedAt: number;
  lastUsedAt: number;
}

export type SmartBookImportResult =
  | {
      kind: 'opds';
      feed: OpdsFeed;
      sourceUrl: string;
      sourceName: string;
    }
  | {
      kind: 'books';
      sourceType: 'rss' | 'json' | 'web';
      books: Book[];
      sourceUrl: string;
      sourceName: string;
    };

const SAVED_SOURCES_KEY = 'echoshelf_saved_book_sources_v1';
const MAX_SAVED_SOURCES = 30;
const SMART_FETCH_TIMEOUT_MS = 25_000;

function normalizeSourceKey(url: string): string {
  return url.trim().replace(/\/+$/, '').toLowerCase();
}

export function loadSavedBookSources(): SavedBookSource[] {
  try {
    const raw = localStorage.getItem(SAVED_SOURCES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is SavedBookSource => {
        if (!item || typeof item !== 'object') return false;
        const s = item as Partial<SavedBookSource>;
        return (
          typeof s.id === 'string' &&
          typeof s.name === 'string' &&
          typeof s.url === 'string' &&
          (s.kind === 'opds' || s.kind === 'rss' || s.kind === 'json')
        );
      })
      .slice(0, MAX_SAVED_SOURCES);
  } catch {
    return [];
  }
}

function persistSavedBookSources(sources: SavedBookSource[]): SavedBookSource[] {
  const trimmed = sources.slice(0, MAX_SAVED_SOURCES);
  try {
    localStorage.setItem(SAVED_SOURCES_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
  return trimmed;
}

export function saveBookSource(input: {
  name: string;
  url: string;
  kind: SavedBookSourceKind;
}): SavedBookSource[] {
  const safeUrl = sanitizeRemoteHttpUrl(input.url);
  if (!safeUrl) return loadSavedBookSources();
  const key = normalizeSourceKey(safeUrl);
  const now = Date.now();
  const existing = loadSavedBookSources();
  const match = existing.find((s) => normalizeSourceKey(s.url) === key);
  const entry: SavedBookSource = {
    id: match?.id || generateId('bsrc'),
    name: input.name.trim() || safeUrl,
    url: safeUrl,
    kind: input.kind,
    addedAt: match?.addedAt || now,
    lastUsedAt: now,
  };
  const rest = existing.filter((s) => normalizeSourceKey(s.url) !== key);
  return persistSavedBookSources([entry, ...rest]);
}

export function saveSavedBookSources(sources: SavedBookSource[]): SavedBookSource[] {
  return persistSavedBookSources(sources);
}

export function renameSavedBookSource(id: string, nextName: string): SavedBookSource[] {
  const trimmed = nextName.trim();
  if (!trimmed) return loadSavedBookSources();
  const next = loadSavedBookSources().map((s) => (s.id === id ? { ...s, name: trimmed } : s));
  return persistSavedBookSources(next);
}

export function removeSavedBookSource(id: string): SavedBookSource[] {
  const next = loadSavedBookSources().filter((s) => s.id !== id);
  return persistSavedBookSources(next);
}

function looksLikeOpds2Json(parsed: unknown): boolean {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
  const obj = parsed as Record<string, unknown>;
  return Array.isArray(obj.publications) || Array.isArray(obj.navigation);
}

function looksLikeAtomFeed(text: string): boolean {
  const head = text.slice(0, 1000).toLowerCase();
  return /<feed[\s>]/.test(head) && !/<rss[\s>]/.test(head);
}

function looksLikeRssFeed(text: string): boolean {
  const head = text.slice(0, 1500).toLowerCase();
  return /<rss[\s>]/.test(head) || /<channel[\s>]/.test(head);
}

function looksLikeHtml(text: string, contentType: string): boolean {
  if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
    return true;
  }
  const head = text.slice(0, 500).trim().toLowerCase();
  return head.startsWith('<!doctype html') || head.startsWith('<html') || /<body[\s>]/.test(head);
}

function deriveTitleFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const lastSeg = u.pathname.split('/').filter(Boolean).pop();
    if (lastSeg) {
      return decodeURIComponent(lastSeg).replace(/\.[^.]+$/, '');
    }
    return u.hostname.replace(/^www\./, '');
  } catch {
    return '在线书源';
  }
}

/**
 * Single-URL smart book & audiobook importer.
 * Automatically detects:
 * 1. OPDS 1.2 Atom XML / OPDS 2.0 JSON ebook catalogs
 * 2. RSS 2.0 podcast & audiobook feeds (including LibriVox catalogs)
 * 3. EchoShelf Open JSON single-book or multi-book catalogs
 * 4. Plain text files (.txt / text/plain)
 * 5. Web articles / blog posts (HTML readability extraction)
 */
export async function detectAndImportBookUrl(rawUrl: string): Promise<SmartBookImportResult> {
  const normalized = normalizeRssFeedUrl(rawUrl.trim());
  const safeUrl = sanitizeRemoteHttpUrl(normalized);
  if (!safeUrl) {
    throw new Error('请输入以 http:// 或 https:// 开头的有效书源或网页链接。');
  }

  let res: Response;
  try {
    res = await nativeFetch(safeUrl, { timeoutMs: SMART_FETCH_TIMEOUT_MS });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    if (isTimeout) {
      throw new Error('请求该链接超时（超过 25 秒），请检查网络或稍后重试。');
    }
    if (isTauriDesktop()) {
      throw new Error('无法访问该链接（网络不可达或地址无效），请检查地址后重试。');
    }
    throw new Error(
      '浏览器跨域限制（CORS）阻止了直接读取该链接。建议使用 EchoShelf 桌面客户端（内置原生抓取）、通过 Docker/自托管开启 /__proxy 代理，或在下方展开「粘贴原文」导入。'
    );
  }

  if (!res.ok) {
    throw new Error(`链接访问失败（HTTP ${res.status}），请确认地址有效且无需登录。`);
  }

  const contentType = (res.headers?.get('content-type') || '').toLowerCase();
  const text = await res.text();
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('该链接返回了空内容，请检查地址是否正确。');
  }

  // 1. JSON: could be OPDS 2.0 catalog or EchoShelf Open JSON book / book list
  if (
    trimmed.startsWith('{') ||
    trimmed.startsWith('[') ||
    contentType.includes('application/json') ||
    contentType.includes('application/opds+json')
  ) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      parsed = undefined;
    }

    if (parsed !== undefined) {
      if (looksLikeOpds2Json(parsed)) {
        const feed = parseOpdsFeed(trimmed, safeUrl);
        return {
          kind: 'opds',
          feed,
          sourceUrl: safeUrl,
          sourceName: feed.title,
        };
      }

      const books = parseCustomJsonBooks(trimmed, safeUrl).map((b) => ({
        ...b,
        copyrightStatus: 'custom-source' as const,
      }));
      const sourceName =
        books.length === 1
          ? books[0].title
          : `${deriveTitleFromUrl(safeUrl)}（${books.length} 本）`;
      return {
        kind: 'books',
        sourceType: 'json',
        books,
        sourceUrl: safeUrl,
        sourceName,
      };
    }
  }

  // 2. OPDS 1.2 Atom XML (<feed>)
  if (
    contentType.includes('application/atom+xml') ||
    looksLikeAtomFeed(trimmed)
  ) {
    const feed = parseOpdsFeed(trimmed, safeUrl);
    return {
      kind: 'opds',
      feed,
      sourceUrl: safeUrl,
      sourceName: feed.title,
    };
  }

  // 3. RSS 2.0 Podcast / Audiobook feed (<rss> / <channel>)
  if (
    contentType.includes('application/rss+xml') ||
    looksLikeRssFeed(trimmed)
  ) {
    const direct = tryParseRssXmlToBook(trimmed, safeUrl);
    if (direct) {
      direct.copyrightStatus = 'custom-source';
      return {
        kind: 'books',
        sourceType: 'rss',
        books: [direct],
        sourceUrl: safeUrl,
        sourceName: direct.title,
      };
    }
    const expanded = await fetchAndParseRssBooks(safeUrl);
    const tagged = expanded.map((b) => ({
      ...b,
      copyrightStatus: 'custom-source' as const,
    }));
    return {
      kind: 'books',
      sourceType: 'rss',
      books: tagged,
      sourceUrl: safeUrl,
      sourceName: tagged[0]?.title || deriveTitleFromUrl(safeUrl),
    };
  }

  // 4. Plain text file (.txt / text/plain, non-HTML)
  if (contentType.includes('text/plain') && !looksLikeHtml(trimmed, contentType)) {
    const book = buildQuickTextBook({
      title: deriveTitleFromUrl(safeUrl),
      text: trimmed,
      sourceUrl: safeUrl,
    });
    return {
      kind: 'books',
      sourceType: 'web',
      books: [book],
      sourceUrl: safeUrl,
      sourceName: book.title,
    };
  }

  // 5. Fallback: HTML Web Article extraction
  const article = extractArticleFromHtml(trimmed, safeUrl);
  const book = buildQuickTextBook({
    title: article.title,
    author: article.author,
    text: article.textContent,
    sourceUrl: safeUrl,
  });
  return {
    kind: 'books',
    sourceType: 'web',
    books: [book],
    sourceUrl: safeUrl,
    sourceName: book.title,
  };
}
