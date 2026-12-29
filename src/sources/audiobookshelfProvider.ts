import type { AudiobookshelfConfig, Book, BookChapter } from '../types/book';
import { nativeFetch } from '../utils/nativeFetch';
import { generateId, naturalCompare, pickCoverPalette } from '../utils/format';

/** Query parameters that must never leak into exportable / shareable data. */
const SECRET_QUERY_KEYS = ['token', 'api_key', 'apikey', 'access_token', 'auth', 'key', 'password'];
const HAS_TOKEN_PARAM_RE = /[?&]token=/;
const TRAILING_SLASH_RE = /\/+$/;
const FILE_EXT_RE = /\.[^.]+$/;
const CJK_CHAR_RE = /[\u4e00-\u9fff]/;

/**
 * Strip credential-bearing query params and embedded `user:pass@` from a URL.
 * Non-URL values (relative paths, undefined) and blob:/data:/asset: URLs are left untouched.
 */
export function stripUrlSecrets(url: string | undefined): string | undefined {
  if (!url || (!url.includes('?') && !url.includes('@'))) return url;
  try {
    const u = new URL(url);
    for (const k of SECRET_QUERY_KEYS) u.searchParams.delete(k);
    if (u.username) u.username = '';
    u.password = '';
    return u.toString();
  } catch {
    return url;
  }
}

/**
 * Return a copy of `book` with all credential-bearing URLs (cover + chapter audio) sanitized.
 * Used at export / backup / WebDAV boundaries so a shareable snapshot never carries a live ABS token.
 */
export function sanitizeBookForExport(book: Book): Book {
  const coverUrl = stripUrlSecrets(book.coverUrl);
  const sourceUrl = stripUrlSecrets(book.sourceUrl);
  let nextChapters: BookChapter[] | null = null;
  for (let i = 0; i < book.chapters.length; i++) {
    const ch = book.chapters[i];
    if (!ch.audioUrl) {
      if (nextChapters) nextChapters.push(ch);
      continue;
    }
    const audioUrl = stripUrlSecrets(ch.audioUrl);
    if (audioUrl !== ch.audioUrl) {
      if (!nextChapters) nextChapters = book.chapters.slice(0, i);
      nextChapters.push({ ...ch, audioUrl });
    } else if (nextChapters) {
      nextChapters.push(ch);
    }
  }
  if (coverUrl === book.coverUrl && sourceUrl === book.sourceUrl && !nextChapters) {
    return book;
  }
  return { ...book, coverUrl, sourceUrl, chapters: nextChapters ?? book.chapters };
}

/**
 * Re-attach the local Audiobookshelf token to sanitized ABS books so a restored
 * (token-stripped) backup remains playable against the user's currently configured server.
 * Only touches books whose `sourceUrl` matches the configured server base.
 */
export function attachAbsTokenToBooks(books: Book[], abs: AudiobookshelfConfig | undefined): Book[] {
  const token = abs?.apiToken?.trim();
  const serverUrl = abs?.serverUrl?.trim();
  if (!token || !serverUrl) return books;
  const base = normalizeAbsServerUrl(serverUrl);
  const tokenParam = encodeURIComponent(token);

  const reattach = (u: string | undefined): string | undefined => {
    if (!u || !u.startsWith(base)) return u;
    if (HAS_TOKEN_PARAM_RE.test(u)) return u;
    return `${u}${u.includes('?') ? '&' : '?'}token=${tokenParam}`;
  };

  let nextBooks: Book[] | null = null;
  for (let i = 0; i < books.length; i++) {
    const book = books[i];
    if (book.sourceKind !== 'audiobookshelf' || normalizeAbsServerUrl(book.sourceUrl ?? '') !== base) {
      if (nextBooks) nextBooks.push(book);
      continue;
    }
    const coverUrl = reattach(book.coverUrl);
    let nextChapters: BookChapter[] | null = null;
    for (let j = 0; j < book.chapters.length; j++) {
      const ch = book.chapters[j];
      if (!ch.audioUrl) {
        if (nextChapters) nextChapters.push(ch);
        continue;
      }
      const audioUrl = reattach(ch.audioUrl);
      if (audioUrl !== ch.audioUrl) {
        if (!nextChapters) nextChapters = book.chapters.slice(0, j);
        nextChapters.push({ ...ch, audioUrl });
      } else if (nextChapters) {
        nextChapters.push(ch);
      }
    }
    if (coverUrl !== book.coverUrl || nextChapters) {
      if (!nextBooks) nextBooks = books.slice(0, i);
      nextBooks.push({
        ...book,
        coverUrl,
        chapters: nextChapters ?? book.chapters,
      });
    } else if (nextBooks) {
      nextBooks.push(book);
    }
  }
  return nextBooks ?? books;
}

export interface AbsLibraryInfo {
  id: string;
  name: string;
  mediaType: string;
}

export interface AbsItemSummary {
  id: string;
  title: string;
  author: string;
  narrator?: string;
  description: string;
  durationSec: number;
  numChapters: number;
  coverUrl?: string;
}

export interface AbsRawAudioFile {
  ino: string;
  index?: number;
  duration?: number;
  metadata?: { filename?: string };
}

export interface AbsRawChapter {
  id?: number | string;
  start: number;
  end: number;
  title?: string;
}

export interface AbsRawItemDetail {
  id: string;
  media?: {
    duration?: number;
    coverPath?: string;
    metadata?: {
      title?: string;
      authorName?: string;
      authors?: { name?: string }[];
      narratorName?: string;
      narrators?: string[];
      description?: string;
      language?: string;
      genres?: string[];
    };
    chapters?: AbsRawChapter[];
    audioFiles?: AbsRawAudioFile[];
  };
}

export function normalizeAbsServerUrl(url: string): string {
  return url.trim().replace(TRAILING_SLASH_RE, '');
}

function buildAbsHeaders(apiToken: string): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (apiToken.trim()) {
    headers.Authorization = `Bearer ${apiToken.trim()}`;
  }
  return headers;
}

export async function testAudiobookshelfConnection(
  serverUrl: string,
  apiToken: string
): Promise<{ libraries: AbsLibraryInfo[]; latencyMs: number }> {
  const base = normalizeAbsServerUrl(serverUrl);
  if (!base) throw new Error('请填写 Audiobookshelf 服务器地址（如 http://192.168.1.10:13378）');
  if (!apiToken.trim()) throw new Error('请填写 Audiobookshelf API Token（在网页端设置 → 用户中复制）');

  const t0 = performance.now();
  const res = await nativeFetch(`${base}/api/libraries`, {
    method: 'GET',
    headers: buildAbsHeaders(apiToken),
    timeoutMs: 12000,
  });
  if (!res.ok) {
    throw new Error(`连接失败（HTTP ${res.status}），请检查服务器地址、Token 或网络可达性`);
  }
  const data = (await res.json()) as {
    libraries?: { id: string; name: string; mediaType?: string }[];
  };
  const libraries: AbsLibraryInfo[] = (data.libraries ?? []).map((lib) => ({
    id: lib.id,
    name: lib.name,
    mediaType: lib.mediaType || 'book',
  }));
  return { libraries, latencyMs: Math.max(1, Math.round(performance.now() - t0)) };
}

export async function fetchAudiobookshelfItems(
  serverUrl: string,
  apiToken: string,
  libraryId: string,
  searchQuery = ''
): Promise<AbsItemSummary[]> {
  const base = normalizeAbsServerUrl(serverUrl);
  const res = await nativeFetch(
    `${base}/api/libraries/${encodeURIComponent(libraryId)}/items?limit=80&sort=media.metadata.title`,
    {
      method: 'GET',
      headers: buildAbsHeaders(apiToken),
      timeoutMs: 15000,
    }
  );
  if (!res.ok) {
    throw new Error(`拉取书库列表失败（HTTP ${res.status}）`);
  }
  const data = (await res.json()) as { results?: AbsRawItemDetail[] };
  const tokenParam = encodeURIComponent(apiToken.trim());
  const q = searchQuery.trim().toLowerCase();

  return (data.results ?? [])
    .map((item): AbsItemSummary => {
      const meta = item.media?.metadata;
      const title = meta?.title?.trim() || '未命名有声书';
      const author =
        meta?.authorName?.trim() ||
        meta?.authors?.map((a) => a.name).filter(Boolean).join(', ') ||
        '未知作者';
      const narrator =
        meta?.narratorName?.trim() ||
        meta?.narrators?.filter(Boolean).join(', ') ||
        undefined;
      return {
        id: item.id,
        title,
        author,
        narrator,
        description: meta?.description || '',
        durationSec: Math.round(item.media?.duration ?? 0),
        numChapters: item.media?.chapters?.length || item.media?.audioFiles?.length || 1,
        coverUrl: item.media?.coverPath
          ? `${base}/api/items/${encodeURIComponent(item.id)}/cover?token=${tokenParam}`
          : undefined,
      };
    })
    .filter((item) => {
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q) ||
        (item.narrator?.toLowerCase().includes(q) ?? false)
      );
    });
}

/**
 * Pure deterministic converter turning an Audiobookshelf expanded item into an EchoShelf Book.
 * Supports both multi-track audio files AND single-file M4B items with chapter start/end bounds.
 */
export function mapAbsItemDetailToBook(
  serverUrl: string,
  apiToken: string,
  detail: AbsRawItemDetail
): Book {
  const base = normalizeAbsServerUrl(serverUrl);
  const tokenParam = encodeURIComponent(apiToken.trim());
  const meta = detail.media?.metadata;
  const title = meta?.title?.trim() || 'Audiobookshelf 有声书';
  const author =
    meta?.authorName?.trim() ||
    meta?.authors?.map((a) => a.name).filter(Boolean).join(', ') ||
    '未知作者';
  const narrator =
    meta?.narratorName?.trim() || meta?.narrators?.filter(Boolean).join(', ') || 'Audiobookshelf';

  const audioFiles = [...(detail.media?.audioFiles ?? [])].sort((a, b) => {
    if (typeof a.index === 'number' && typeof b.index === 'number') return a.index - b.index;
    return naturalCompare(a.metadata?.filename || a.ino, b.metadata?.filename || b.ino);
  });
  const rawChapters = detail.media?.chapters ?? [];

  let chapters: BookChapter[] = [];

  if (audioFiles.length === 1 && rawChapters.length > 1) {
    // Single-file M4B/MP3 with native ABS chapter markers -> instant seek bounds!
    const fileUrl = `${base}/api/items/${encodeURIComponent(detail.id)}/file/${encodeURIComponent(audioFiles[0].ino)}?token=${tokenParam}`;
    chapters = rawChapters.map((ch, idx) => {
      const startSec = Math.max(0, ch.start || 0);
      const endSec = ch.end > startSec ? ch.end : undefined;
      return {
        id: generateId(`absch${idx}`),
        index: idx,
        title: ch.title?.trim() || `第 ${idx + 1} 章`,
        startSec,
        endSec,
        durationSec: endSec ? Math.max(1, Math.round(endSec - startSec)) : undefined,
        audioUrl: fileUrl,
      };
    });
  } else if (audioFiles.length > 0) {
    chapters = audioFiles.map((f, idx) => ({
      id: generateId(`absf${idx}`),
      index: idx,
      title:
        rawChapters[idx]?.title?.trim() ||
        (f.metadata?.filename || `Track ${idx + 1}`).replace(FILE_EXT_RE, ''),
      durationSec: f.duration ? Math.round(f.duration) : undefined,
      audioUrl: `${base}/api/items/${encodeURIComponent(detail.id)}/file/${encodeURIComponent(f.ino)}?token=${tokenParam}`,
    }));
  } else {
    throw new Error('该 Audiobookshelf 条目不包含可播放的音频文件。');
  }

  const totalDurationSec = Math.round(
    detail.media?.duration ?? chapters.reduce((s, c) => s + (c.durationSec ?? 0), 0)
  );

  return {
    id: generateId('abs'),
    title,
    author,
    narrator,
    description: meta?.description || `来自自托管 Audiobookshelf 书库（${base}）`,
    language: meta?.language || (CJK_CHAR_RE.test(title) ? 'zh-CN' : 'en-US'),
    tags: ['Audiobookshelf', ...(meta?.genres ?? []).slice(0, 3)],
    sourceKind: 'audiobookshelf',
    copyrightStatus: 'personal-local',
    sourceId: detail.id,
    sourceUrl: base,
    coverUrl: detail.media?.coverPath
      ? `${base}/api/items/${encodeURIComponent(detail.id)}/cover?token=${tokenParam}`
      : undefined,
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

export async function importAudiobookshelfItemToBook(
  serverUrl: string,
  apiToken: string,
  itemId: string
): Promise<Book> {
  const base = normalizeAbsServerUrl(serverUrl);
  const res = await nativeFetch(`${base}/api/items/${encodeURIComponent(itemId)}?expanded=1`, {
    method: 'GET',
    headers: buildAbsHeaders(apiToken),
    timeoutMs: 15000,
  });
  if (!res.ok) {
    throw new Error(`获取书籍详情失败（HTTP ${res.status}）`);
  }
  const detail = (await res.json()) as AbsRawItemDetail;
  return mapAbsItemDetailToBook(base, apiToken, detail);
}

export async function syncProgressToAudiobookshelf(params: {
  serverUrl: string;
  apiToken: string;
  itemId: string;
  currentTimeSec: number;
  durationSec: number;
}): Promise<void> {
  const base = normalizeAbsServerUrl(params.serverUrl);
  if (!base || !params.apiToken.trim() || !params.itemId) return;
  const progress =
    params.durationSec > 0
      ? Math.min(1, Math.max(0, params.currentTimeSec / params.durationSec))
      : 0;
  await nativeFetch(`${base}/api/me/progress/${encodeURIComponent(params.itemId)}`, {
    method: 'PATCH',
    headers: {
      ...buildAbsHeaders(params.apiToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      currentTime: Math.max(0, params.currentTimeSec),
      duration: Math.max(0, params.durationSec),
      progress,
      isFinished: progress >= 0.99,
    }),
    timeoutMs: 10000,
  });
}
