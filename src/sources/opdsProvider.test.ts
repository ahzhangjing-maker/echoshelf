// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nativeFetch } from '../utils/nativeFetch';
import {
  OPDS_PUBLIC_PRESETS,
  downloadOpdsAcquisitionToBook,
  fetchOpdsCatalog,
  parseOpdsFeed,
} from './opdsProvider';

vi.mock('../utils/nativeFetch', () => ({
  nativeFetch: vi.fn(),
  isTauriDesktop: () => false,
}));

const fetchMock = vi.mocked(nativeFetch);

beforeEach(() => {
  fetchMock.mockReset();
});

describe('OPDS public presets & real-world catalog shapes', () => {
  it('only ships HTTPS presets with unique ids and no 401 Standard Ebooks OPDS feed', () => {
    expect(OPDS_PUBLIC_PRESETS.length).toBeGreaterThan(0);
    expect(new Set(OPDS_PUBLIC_PRESETS.map((p) => p.id)).size).toBe(OPDS_PUBLIC_PRESETS.length);
    for (const preset of OPDS_PUBLIC_PRESETS) {
      expect(preset.url).toMatch(/^https:\/\//);
      expect(preset.name).toBeTruthy();
      expect(preset.description).toBeTruthy();
      expect(preset.url).not.toContain('standardebooks.org/feeds/opds');
    }
  });

  it('parses Gutenberg-style subsection entries into navigable children', () => {
    const xml = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>All Books</title>
  <entry>
    <id>https://www.gutenberg.org/ebooks/1342</id>
    <title>Pride and Prejudice</title>
    <author><name>Austen, Jane</name></author>
    <link type="application/atom+xml;profile=opds-catalog" rel="subsection" href="/ebooks/1342.opds"/>
  </entry>
</feed>`;
    const feed = parseOpdsFeed(xml, 'https://www.gutenberg.org/ebooks/search.opds/?sort_order=downloads');
    expect(feed.entries).toHaveLength(1);
    expect(feed.entries[0].acquisitions).toHaveLength(0);
    expect(feed.entries[0].navigationHref).toBe('https://www.gutenberg.org/ebooks/1342.opds');
  });

  it('parses CBETA-style acquisition links with query strings and cross-host download URLs', () => {
    const xml = `<?xml version="1.0"?>
<feed xmlns="https://www.w3.org/2005/Atom">
  <title>CBETA ePub OPDS Catalog T01</title>
  <entry>
    <id>T01n0001</id>
    <title>T01n0001 長阿含經 (22卷)</title>
    <link rel="https://opds-spec.org/acquisition"
      href="https://cbetaonline.dila.edu.tw/getData.php?type=ebooks_export&amp;export_type=epub&amp;work=T0001"
      type="application/epub+zip"/>
  </entry>
</feed>`;
    const feed = parseOpdsFeed(xml, 'https://www.cbeta.org/opds/index.php?vol=T01');
    expect(feed.entries[0].acquisitions).toHaveLength(1);
    expect(feed.entries[0].acquisitions[0].label).toBe('EPUB');
    expect(feed.entries[0].acquisitions[0].href).toContain('export_type=epub');
  });
});

describe('OPDS URL safety & credential scoping', () => {
  it('strips javascript:/file:/data: links from OPDS 2.0 feeds', () => {
    const feed = parseOpdsFeed(
      JSON.stringify({
        metadata: { title: 'Evil Catalog' },
        navigation: [
          { title: 'Safe', href: '/nav/1' },
          { title: 'JS', href: 'javascript:alert(1)' },
        ],
        publications: [
          {
            metadata: { identifier: 'b1', title: 'Book 1' },
            links: [
              { rel: 'http://opds-spec.org/acquisition', href: 'https://cdn.example.org/b1.epub', type: 'application/epub+zip' },
              { rel: 'http://opds-spec.org/acquisition', href: 'file:///etc/hosts', type: 'application/epub+zip' },
              { rel: 'http://opds-spec.org/acquisition', href: 'data:text/html,<script>', type: 'application/epub+zip' },
            ],
            images: [{ href: 'javascript:exfiltrate()' }],
          },
        ],
      }),
      'https://catalog.example.com/opds'
    );
    expect(feed.entries.map((e) => e.title)).toEqual(['Safe', 'Book 1']);
    expect(feed.entries[1].acquisitions).toHaveLength(1);
    expect(feed.entries[1].acquisitions[0].href).toBe('https://cdn.example.org/b1.epub');
    expect(feed.entries[1].coverUrl).toBeUndefined();
  });

  it('strips unsafe links from OPDS 1.2 Atom XML', () => {
    const xml = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Atom</title>
  <entry>
    <id>b2</id><title>Book 2</title>
    <link rel="http://opds-spec.org/acquisition" href="https://cdn.example.org/b2.epub" type="application/epub+zip"/>
    <link rel="http://opds-spec.org/acquisition" href="javascript:alert(1)" type="application/epub+zip"/>
    <link rel="http://opds-spec.org/image" href="file:///etc/passwd"/>
  </entry>
</feed>`;
    const feed = parseOpdsFeed(xml, 'https://catalog.example.com/opds.xml');
    expect(feed.entries[0].acquisitions).toHaveLength(1);
    expect(feed.entries[0].coverUrl).toBeUndefined();
  });

  it('rejects localhost / LAN targets embedded in a public OPDS feed (SSRF guard)', () => {
    const feed = parseOpdsFeed(
      JSON.stringify({
        metadata: { title: 'Public Catalog' },
        publications: [
          {
            metadata: { identifier: 'b1', title: 'Book 1' },
            links: [
              { rel: 'http://opds-spec.org/acquisition', href: 'http://127.0.0.1:8080/admin', type: 'application/epub+zip' },
              { rel: 'http://opds-spec.org/acquisition', href: 'http://169.254.169.254/latest/meta-data/', type: 'application/epub+zip' },
              { rel: 'http://opds-spec.org/acquisition', href: 'https://cdn.example.org/ok.epub', type: 'application/epub+zip' },
            ],
            images: [{ href: 'http://192.168.1.1/secret.png' }],
          },
        ],
      }),
      'https://catalog.example.com/opds'
    );
    expect(feed.entries[0].acquisitions.map((a) => a.href)).toEqual(['https://cdn.example.org/ok.epub']);
    expect(feed.entries[0].coverUrl).toBeUndefined();
  });

  it('allows local links when the catalog itself is self-hosted on a local address', () => {
    const feed = parseOpdsFeed(
      JSON.stringify({
        metadata: { title: 'LAN Calibre' },
        publications: [
          {
            metadata: { identifier: 'b1', title: 'Book 1' },
            links: [{ rel: 'http://opds-spec.org/acquisition', href: '/download/1.epub', type: 'application/epub+zip' }],
          },
        ],
      }),
      'http://192.168.1.10:8083/opds'
    );
    expect(feed.entries[0].acquisitions[0].href).toBe('http://192.168.1.10:8083/download/1.epub');
  });

  it('does not forward Basic Auth to cross-origin OPDS subdirectories', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ metadata: { title: 'Sub' } }), { status: 200 }));
    await fetchOpdsCatalog(
      'https://third-party.org/sub.opds',
      { username: 'alice', password: 'secret' },
      'https://catalog.example.com/opds'
    );
    const [, init] = fetchMock.mock.calls[0];
    expect((init?.headers as Record<string, string> | undefined)?.Authorization).toBeUndefined();
  });

  it('does not forward Basic Auth to cross-origin download links', async () => {
    fetchMock.mockResolvedValue(new Response('nope', { status: 404 }));
    await expect(
      downloadOpdsAcquisitionToBook(
        { id: 'b1', title: 'B', author: 'A', summary: '', acquisitions: [] },
        { href: 'https://third-party.org/b1.epub', type: 'application/epub+zip', label: 'EPUB' },
        { username: 'alice', password: 'secret' },
        'https://catalog.example.com/opds'
      )
    ).rejects.toThrow();
    const [, init] = fetchMock.mock.calls[0];
    expect((init?.headers as Record<string, string> | undefined)?.Authorization).toBeUndefined();
  });

  it('does forward Basic Auth to same-origin HTTPS download links', async () => {
    fetchMock.mockResolvedValue(new Response('nope', { status: 404 }));
    await expect(
      downloadOpdsAcquisitionToBook(
        { id: 'b1', title: 'B', author: 'A', summary: '', acquisitions: [] },
        { href: 'https://catalog.example.com/b1.epub', type: 'application/epub+zip', label: 'EPUB' },
        { username: 'alice', password: 'secret' },
        'https://catalog.example.com/opds'
      )
    ).rejects.toThrow();
    const [, init] = fetchMock.mock.calls[0];
    expect((init?.headers as Record<string, string> | undefined)?.Authorization).toMatch(/^Basic /);
  });
});
