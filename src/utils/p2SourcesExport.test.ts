// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  nativeFetch: vi.fn(),
  isTauri: false,
  invoke: vi.fn(),
}));

vi.mock('./nativeFetch', () => ({
  nativeFetch: (...args: unknown[]) => mocks.nativeFetch(...args),
  isTauriDesktop: () => mocks.isTauri,
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => mocks.invoke(...args),
}));

import { DEFAULT_SETTINGS } from '../storage/libraryStore';
import { parseCustomJsonBook } from '../sources/customJsonProvider';
import { escapeLuceneQuery, LibriVoxArchiveProvider } from '../sources/librivoxProvider';
import { parseOpdsFeed } from '../sources/opdsProvider';
import { fetchAndParseRssUrl } from '../sources/rssParser';
import { pickSingleChapterTrackMeta } from '../studio/audiobookBuilder';
import { resolveCoverImageBytes } from '../studio/id3Writer';
import { buildUpdateInfoFromStaticManifest, isValidStaticManifest } from './updater';
import { exportTextFile } from './exportHelper';
import { APP_VERSION } from './updater';
import type { Book } from '../types/book';

describe('P2-05 external source boundaries', () => {
  it('OPDS 1.2: rejects HTML login pages and malformed XML instead of returning an empty feed', () => {
    expect(() =>
      parseOpdsFeed('<html><body><h1>Please sign in</h1></body></html>', 'https://example.org/opds')
    ).toThrow(/OPDS|HTML|登录/);
    expect(() =>
      parseOpdsFeed('<feed><title>broken</feed>', 'https://example.org/opds')
    ).toThrow();
    expect(() => parseOpdsFeed('   ', 'https://example.org/opds')).toThrow();
    expect(() =>
      parseOpdsFeed('{"not":"an opds feed"', 'https://example.org/opds')
    ).toThrow(/JSON/);
  });

  it('OPDS 1.2: decodes XML entities exactly once (titles & href query strings)', () => {
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom">
      <title>Tom &amp; Jerry &amp;amp; Co</title>
      <entry>
        <id>urn:1</id>
        <title>Pride &amp; Prejudice</title>
        <author><name>Jane Austen</name></author>
        <link rel="http://opds-spec.org/acquisition" href="/downloads/pnp.epub?a=1&amp;b=2" type="application/epub+zip" />
      </entry>
    </feed>`;
    const feed = parseOpdsFeed(xml, 'https://example.org/opds/root.xml');
    // `&amp;amp;` must decode to the literal text `&amp;` (single decode).
    expect(feed.title).toBe('Tom & Jerry &amp; Co');
    expect(feed.entries[0].title).toBe('Pride & Prejudice');
    expect(feed.entries[0].acquisitions[0].href).toBe(
      'https://example.org/downloads/pnp.epub?a=1&b=2'
    );
  });

  it('Custom JSON: returns a controlled error for chapters:[null] and non-string fields', () => {
    expect(() => parseCustomJsonBook('{"title":"T","chapters":[null]}')).toThrow();
    expect(() => parseCustomJsonBook('{"title":"T","chapters":[]}')).toThrow();
    expect(() => parseCustomJsonBook('null')).toThrow();
    const book = parseCustomJsonBook(
      JSON.stringify({
        title: 'Mixed Types',
        author: 123,
        tags: 'oops',
        chapters: [
          null,
          { title: 99, textContent: { toString: () => 'bad' } },
          { title: 'Valid', textContent: 'hello world' },
        ],
      })
    );
    expect(book.chapters).toHaveLength(2); // null skipped; non-string fields coerced safely
    expect(book.chapters[0].title).toBe('第 1 章');
    expect(book.chapters[0].textContent).toBeUndefined();
    expect(book.chapters[1].title).toBe('Valid');
    expect(book.chapters[1].textContent).toBe('hello world');
    expect(book.author).toBe('自定义书源');
    expect(book.tags).toEqual(['自定义书源']);
  });

  it('RSS: reports a platform-specific error (no CORS hint on Tauri desktop)', async () => {
    mocks.nativeFetch.mockRejectedValue(new Error('network down'));
    mocks.isTauri = false;
    await expect(fetchAndParseRssUrl('https://example.org/feed.xml')).rejects.toThrow(/CORS/);
    mocks.isTauri = true;
    await expect(fetchAndParseRssUrl('https://example.org/feed.xml')).rejects.toThrow(
      /网络不可达|超时/
    );
    await expect(fetchAndParseRssUrl('https://example.org/feed.xml')).rejects.not.toThrow(/CORS/);
  });

  it('LibriVox: escapes Lucene syntax characters and searches via nativeFetch', async () => {
    expect(escapeLuceneQuery('C++ (draft): "x"')).toBe('C\\+\\+ \\(draft\\)\\: \\"x\\"');
    expect(escapeLuceneQuery('a && b')).toBe('a \\&\\& b');

    mocks.nativeFetch.mockReset();
    mocks.nativeFetch.mockResolvedValue(
      new Response(
        JSON.stringify({
          response: {
            docs: [{ identifier: 'test_item', title: 'Test', creator: 'Someone' }],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    const provider = new LibriVoxArchiveProvider();
    const hits = await provider.search('C++');
    expect(mocks.nativeFetch).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = mocks.nativeFetch.mock.calls[0];
    expect(String(calledUrl)).toContain('archive.org/advancedsearch.php');
    expect(decodeURIComponent(String(calledUrl))).toContain('C\\+\\+');
    expect(init).toMatchObject({ method: 'GET', timeoutMs: 5000 });
    expect(hits.some((h) => h.externalId === 'test_item')).toBe(true);
  });
});

describe('P2-06 export helper', () => {
  beforeEach(() => {
    mocks.nativeFetch.mockReset();
    mocks.isTauri = false;
    mocks.invoke.mockReset();
    delete (window as unknown as Record<string, unknown>).Capacitor;
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete (window as unknown as Record<string, unknown>).Capacitor;
  });

  it('AbortError from navigator.share returns cancelled without downloading or copying to clipboard', async () => {
    (window as unknown as Record<string, unknown>).Capacitor = {};
    const share = vi.fn().mockRejectedValue(
      Object.assign(new Error('Share canceled'), { name: 'AbortError' })
    );
    const writeText = vi.fn();
    const createObjectURL = vi.fn();
    Object.defineProperty(navigator, 'share', { value: share, configurable: true, writable: true });
    Object.defineProperty(navigator, 'canShare', {
      value: () => true,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    Object.defineProperty(URL, 'createObjectURL', {
      value: createObjectURL,
      configurable: true,
      writable: true,
    });

    const result = await exportTextFile('notes.md', '# hi', 'text/markdown');

    expect(result).toBe('cancelled');
    expect(share).toHaveBeenCalledTimes(1);
    expect(writeText).not.toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('Tauri desktop asks Rust for an authorized save path, then writes via write_text_file', async () => {
    mocks.isTauri = true;
    mocks.invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'pick_save_file_path') return '/tmp/notes.md';
      return undefined;
    });
    const writeText = vi.fn();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const result = await exportTextFile('notes.md', '# hello', 'text/markdown');

    expect(result).toBe('saved');
    expect(mocks.invoke).toHaveBeenNthCalledWith(1, 'pick_save_file_path', {
      defaultName: 'notes.md',
    });
    expect(mocks.invoke).toHaveBeenNthCalledWith(2, 'write_text_file', {
      filePath: '/tmp/notes.md',
      content: '# hello',
    });
    expect(writeText).not.toHaveBeenCalled();
  });

  it('Tauri desktop save dialog cancel returns cancelled without writing', async () => {
    mocks.isTauri = true;
    mocks.invoke.mockReset();
    mocks.invoke.mockResolvedValue(null);
    const result = await exportTextFile('notes.md', '# hello', 'text/markdown');
    expect(result).toBe('cancelled');
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    expect(mocks.invoke).toHaveBeenCalledWith('pick_save_file_path', { defaultName: 'notes.md' });
  });
});

describe('P2-07 update check', () => {
  it('defaults autoCheckUpdate on and builds upload info from a static manifest', () => {
    expect(DEFAULT_SETTINGS.autoCheckUpdate).toBe(true);
    expect(isValidStaticManifest({ version: '9.9.9' })).toBe(true);
    expect(isValidStaticManifest({ version: 'not-semver' })).toBe(false);
    expect(isValidStaticManifest(null)).toBe(false);

    const info = buildUpdateInfoFromStaticManifest(
      {
        version: '9.9.9',
        notes: 'new stuff',
        apkUrl: 'https://example.org/app.apk',
      },
      'capacitor-android',
      false
    );
    expect(info.hasUpdate).toBe(true);
    expect(info.latestVersion).toBe('9.9.9');
    expect(info.directDownloadUrl).toBe('https://example.org/app.apk');
    expect(info.canAutoInstall).toBe(true);

    const current = buildUpdateInfoFromStaticManifest({ version: APP_VERSION }, 'web-pwa', true);
    expect(current.hasUpdate).toBe(true); // pwaReady forces update prompt
    expect(buildUpdateInfoFromStaticManifest({ version: APP_VERSION }, 'web-pwa', false).hasUpdate).toBe(
      false
    );
  });
});

describe('P2-08 cover fetch & single-chapter metadata', () => {
  beforeEach(() => {
    mocks.nativeFetch.mockReset();
  });

  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

  it('rejects SVG covers, oversized covers and mislabeled non-raster payloads', async () => {
    mocks.nativeFetch.mockResolvedValueOnce(
      new Response('<svg xmlns="http://www.w3.org/2000/svg"></svg>', {
        status: 200,
        headers: { 'Content-Type': 'image/svg+xml' },
      })
    );
    expect(await resolveCoverImageBytes('https://example.org/cover.svg')).toBeNull();

    mocks.nativeFetch.mockResolvedValueOnce(
      new Response(new Uint8Array(5 * 1024 * 1024 + 1), {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      })
    );
    expect(await resolveCoverImageBytes('https://example.org/huge.jpg')).toBeNull();

    // Header claims JPEG but the bytes are SVG text -> rejected by magic sniff.
    mocks.nativeFetch.mockResolvedValueOnce(
      new Response('<svg></svg>', {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      })
    );
    expect(await resolveCoverImageBytes('https://example.org/fake.jpg')).toBeNull();
  });

  it('accepts raster covers and uses nativeFetch with a timeout', async () => {
    mocks.nativeFetch.mockResolvedValueOnce(
      new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } })
    );
    const cover = await resolveCoverImageBytes('https://example.org/cover.png');
    expect(cover?.mime).toBe('image/png');
    expect(cover?.bytes.byteLength).toBe(pngBytes.byteLength);
    expect(mocks.nativeFetch).toHaveBeenCalledWith(
      'https://example.org/cover.png',
      expect.objectContaining({ timeoutMs: 8000 })
    );
  });

  it('single-chapter export metadata uses the actually exported chapter index', () => {
    const book = {
      id: 'b1',
      title: 'My Book',
      author: 'A',
      chapters: [
        { id: 'c0', index: 0, title: 'Chapter One' },
        { id: 'c1', index: 1, title: 'Chapter Two' },
      ],
    } as unknown as Book;

    // Requested [0, 1] but chapter 0 had no audio -> only index 1 exported.
    expect(pickSingleChapterTrackMeta(book, [1])).toEqual({
      title: 'Chapter Two',
      track: '2/2',
    });
    expect(pickSingleChapterTrackMeta(book, [0, 1])).toEqual({
      title: 'My Book',
      track: '1/1',
    });
  });
});
