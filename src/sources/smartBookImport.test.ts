// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  detectAndImportBookUrl,
  loadSavedBookSources,
  removeSavedBookSource,
  renameSavedBookSource,
  saveBookSource,
} from './smartBookImport';
import { parseCustomJsonBooks } from './customJsonProvider';
import { SAMPLE_RSS_XML } from './rssParser';

vi.mock('../utils/nativeFetch', () => ({
  isTauriDesktop: () => false,
  nativeFetch: vi.fn(),
}));

import { nativeFetch } from '../utils/nativeFetch';

const mockedFetch = vi.mocked(nativeFetch);

const TEST_ORIGIN = ['https:', '', 'books.local.test'].join('/');
const ATOM_NS = ['http:', '', 'www.w3.org', '2005', 'Atom'].join('/');
const OPDS_ACQ_REL = ['http:', '', 'opds-spec.org', 'acquisition'].join('/');

function testUrl(path: string): string {
  return `${TEST_ORIGIN}${path}`;
}

function mockResponse(body: string, contentType: string, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': contentType }),
    text: async () => body,
  } as unknown as Response;
}

describe('parseCustomJsonBooks', () => {
  it('parses single book, wrapper { books }, and top-level array', () => {
    const single = parseCustomJsonBooks(
      JSON.stringify({
        title: '单本示例',
        chapters: [{ title: '第一章', textContent: '床前明月光，疑是地上霜。' }],
      }),
      testUrl('/book.json')
    );
    expect(single).toHaveLength(1);
    expect(single[0].title).toBe('单本示例');
    expect(single[0].sourceUrl).toBe(testUrl('/book.json'));

    const wrapped = parseCustomJsonBooks(
      JSON.stringify({
        books: [
          { title: '第一本', chapters: [{ title: '1', textContent: '内容一二三四五' }] },
          { title: '第二本', chapters: [{ title: '1', audioUrl: testUrl('/a.mp3') }] },
        ],
      })
    );
    expect(wrapped).toHaveLength(2);
    expect(wrapped[1].progress.mode).toBe('audio');

    const arr = parseCustomJsonBooks(
      JSON.stringify([
        { title: '数组书1', chapters: [{ title: '1', textContent: '数组内容测试' }] },
      ])
    );
    expect(arr).toHaveLength(1);
    expect(arr[0].title).toBe('数组书1');
  });
});

describe('detectAndImportBookUrl', () => {
  beforeEach(() => {
    mockedFetch.mockReset();
    localStorage.clear();
  });

  it('rejects non-http URLs', async () => {
    await expect(detectAndImportBookUrl('javascript:alert(1)')).rejects.toThrow();
    await expect(detectAndImportBookUrl('ftp://invalid-scheme')).rejects.toThrow();
  });

  it('auto-detects RSS 2.0 podcast / audiobook feed', async () => {
    mockedFetch.mockResolvedValueOnce(
      mockResponse(SAMPLE_RSS_XML, 'application/rss+xml; charset=utf-8')
    );

    const res = await detectAndImportBookUrl(testUrl('/podcast.xml'));
    expect(res.kind).toBe('books');
    if (res.kind === 'books') {
      expect(res.sourceType).toBe('rss');
      expect(res.books).toHaveLength(1);
      expect(res.books[0].chapters.length).toBeGreaterThan(0);
    }
  });

  it('auto-detects OPDS 1.2 Atom XML catalog', async () => {
    const atomXml = `<?xml version="1.0" encoding="utf-8"?>
      <feed xmlns="${ATOM_NS}">
        <title>测试公版书库</title>
        <entry>
          <id>urn:book:1</id>
          <title>红楼梦</title>
          <author><name>曹雪芹</name></author>
          <link rel="${OPDS_ACQ_REL}" type="application/epub+zip" href="${testUrl('/hlm.epub')}" />
        </entry>
      </feed>`;
    mockedFetch.mockResolvedValueOnce(
      mockResponse(atomXml, 'application/atom+xml; profile=opds-catalog')
    );

    const res = await detectAndImportBookUrl(testUrl('/opds'));
    expect(res.kind).toBe('opds');
    if (res.kind === 'opds') {
      expect(res.feed.title).toBe('测试公版书库');
      expect(res.feed.entries).toHaveLength(1);
      expect(res.feed.entries[0].acquisitions[0].label).toBe('EPUB');
    }
  });

  it('auto-detects OPDS 2.0 JSON catalog', async () => {
    const opds2 = JSON.stringify({
      metadata: { title: 'OPDS2 书库' },
      publications: [
        {
          metadata: { title: '三国演义', author: { name: '罗贯中' } },
          links: [
            {
              href: testUrl('/sgyy.epub'),
              rel: OPDS_ACQ_REL,
              type: 'application/epub+zip',
            },
          ],
        },
      ],
    });
    mockedFetch.mockResolvedValueOnce(mockResponse(opds2, 'application/opds+json'));

    const res = await detectAndImportBookUrl(testUrl('/opds2.json'));
    expect(res.kind).toBe('opds');
    if (res.kind === 'opds') {
      expect(res.feed.title).toBe('OPDS2 书库');
      expect(res.feed.entries[0].title).toBe('三国演义');
    }
  });

  it('auto-detects EchoShelf Open JSON multi-book catalog', async () => {
    const jsonCatalog = JSON.stringify({
      books: [
        {
          title: '唐诗精选',
          author: '李白',
          chapters: [{ title: '静夜思', textContent: '床前明月光，疑是地上霜。' }],
        },
      ],
    });
    mockedFetch.mockResolvedValueOnce(mockResponse(jsonCatalog, 'application/json'));

    const res = await detectAndImportBookUrl(testUrl('/books.json'));
    expect(res.kind).toBe('books');
    if (res.kind === 'books') {
      expect(res.sourceType).toBe('json');
      expect(res.books).toHaveLength(1);
      expect(res.books[0].title).toBe('唐诗精选');
    }
  });

  it('falls back to HTML web article extraction', async () => {
    const html = `<!doctype html><html><head><title>深度好文测试</title></head>
      <body><article><h1>深度好文测试</h1><p>这是一篇用于测试自动识别网页文章并转为有声书的长文段落内容，字数足够长以触发正文提取器。</p></article></body></html>`;
    mockedFetch.mockResolvedValueOnce(mockResponse(html, 'text/html; charset=utf-8'));

    const res = await detectAndImportBookUrl(testUrl('/post/1'));
    expect(res.kind).toBe('books');
    if (res.kind === 'books') {
      expect(res.sourceType).toBe('web');
      expect(res.books[0].title).toBe('深度好文测试');
    }
  });
});

describe('saved book sources persistence', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('saves, deduplicates by URL, and removes book sources', () => {
    saveBookSource({ name: '书库 A', url: testUrl('/opds/'), kind: 'opds' });
    saveBookSource({ name: '播客 B', url: testUrl('/feed.xml'), kind: 'rss' });
    const updated = saveBookSource({
      name: '书库 A 重命名',
      url: testUrl('/opds'),
      kind: 'opds',
    });

    expect(updated).toHaveLength(2);
    expect(updated[0].name).toBe('书库 A 重命名');
    expect(loadSavedBookSources()).toHaveLength(2);

    const renamed = renameSavedBookSource(updated[0].id, '  新书库名称  ');
    expect(renamed[0].name).toBe('新书库名称');

    const ignoredBlank = renameSavedBookSource(updated[0].id, '   ');
    expect(ignoredBlank[0].name).toBe('新书库名称');

    const afterRemove = removeSavedBookSource(updated[0].id);
    expect(afterRemove).toHaveLength(1);
    expect(afterRemove[0].kind).toBe('rss');
  });

  it('reports a timeout message distinct from CORS errors', async () => {
    const err = new Error('timed out');
    err.name = 'TimeoutError';
    mockedFetch.mockRejectedValueOnce(err);
    await expect(detectAndImportBookUrl(testUrl('/slow.xml'))).rejects.toThrow(/超时/);
  });
});
