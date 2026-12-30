import { afterEach, describe, expect, it, vi } from 'vitest';
import * as nativeFetchMod from '../utils/nativeFetch';
import {
  escapeLuceneQuery,
  isArchiveIdentifier,
  LIBRIVOX_SEARCH_TIMEOUT_MS,
  LibriVoxArchiveProvider,
  LibriVoxSearchError,
} from './librivoxProvider';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('librivoxProvider', () => {
  it('escapes Lucene operators and strips control characters', () => {
    expect(escapeLuceneQuery('C++ (draft)')).toBe('C\\+\\+ \\(draft\\)');
    expect(escapeLuceneQuery('foo && bar || baz')).toBe('foo \\&\\& bar \\|\\| baz');
    expect(escapeLuceneQuery('a\u0000b\nc')).toBe('a b c');
    expect(escapeLuceneQuery('Sherlock Holmes')).toBe('Sherlock Holmes');
  });

  it('detects Archive identifiers accurately', () => {
    expect(isArchiveIdentifier('three_chinese_classics_0907_librivox')).toBe(true);
    expect(isArchiveIdentifier('chinese_verse_1909_librivox')).toBe(true);
    expect(isArchiveIdentifier('art_of_war_librivox')).toBe(true);
    expect(isArchiveIdentifier('dao_de_jing-01')).toBe(true);
    expect(isArchiveIdentifier('Sherlock Holmes')).toBe(false);
    expect(isArchiveIdentifier('C++')).toBe(false);
    expect(isArchiveIdentifier('Chinese')).toBe(false);
    expect(isArchiveIdentifier('')).toBe(false);
  });

  it('includes curated Chinese / Chinese-classic public-domain entries in getFeatured()', async () => {
    const provider = new LibriVoxArchiveProvider();
    const featured = await provider.getFeatured();
    const ids = featured.map((i) => i.externalId);
    expect(ids).toContain('three_chinese_classics_0907_librivox');
    expect(ids).toContain('chinese_verse_1909_librivox');
    expect(ids).toContain('art_of_war_librivox');
    expect(featured.every((i) => i.license === 'Public Domain (CC0)')).toBe(true);
  });

  it('queries /metadata/<id> first for Archive identifiers and returns exact match without advancedsearch', async () => {
    const fetchSpy = vi.spyOn(nativeFetchMod, 'nativeFetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          metadata: {
            identifier: 'custom_chinese_classic_librivox',
            title: 'Custom Chinese Classic',
            creator: 'LibriVox Chinese Volunteer',
            description: '<p>Public domain Chinese audiobook recording</p>',
            language: 'chi',
            runtime: '01:05:00',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const provider = new LibriVoxArchiveProvider();
    const hits = await provider.search('custom_chinese_classic_librivox');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toBe('https://archive.org/metadata/custom_chinese_classic_librivox');
    expect(init).toMatchObject({ method: 'GET', timeoutMs: LIBRIVOX_SEARCH_TIMEOUT_MS });
    expect(hits).toHaveLength(1);
    expect(hits[0].externalId).toBe('custom_chinese_classic_librivox');
    expect(hits[0].title).toBe('Custom Chinese Classic');
  });

  it('falls back to advancedsearch.php when /metadata/<id> misses or returns empty metadata', async () => {
    const fetchSpy = vi
      .spyOn(nativeFetchMod, 'nativeFetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({}), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            response: {
              docs: [
                {
                  identifier: 'lun_yu_librivox',
                  title: 'Lun Yu (The Analects)',
                  creator: 'Confucius',
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    const provider = new LibriVoxArchiveProvider();
    const hits = await provider.search('lun_yu_librivox');

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(String(fetchSpy.mock.calls[0][0])).toBe('https://archive.org/metadata/lun_yu_librivox');
    expect(String(fetchSpy.mock.calls[1][0])).toContain('https://archive.org/advancedsearch.php');
    expect(hits.some((i) => i.externalId === 'lun_yu_librivox')).toBe(true);
  });

  it('surfaces a readable LibriVoxSearchError with local curated fallback items instead of swallowing network failures', async () => {
    const timeoutErr = new Error('Request timed out after 5000ms');
    timeoutErr.name = 'TimeoutError';
    vi.spyOn(nativeFetchMod, 'nativeFetch').mockRejectedValue(timeoutErr);

    const provider = new LibriVoxArchiveProvider();

    // When querying a curated Archive ID offline, fallbackItems preserves the matched local entry
    try {
      await provider.search('three_chinese_classics_0907_librivox');
      expect.unreachable('Expected LibriVoxSearchError to be thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(LibriVoxSearchError);
      const searchErr = err as LibriVoxSearchError;
      expect(searchErr.message).toContain('无法连接 archive.org');
      expect(searchErr.message).toContain('已展示本地精选');
      expect(searchErr.fallbackItems.some((i) => i.externalId === 'three_chinese_classics_0907_librivox')).toBe(
        true
      );
    }

    // When querying an unknown keyword offline, fallbackItems provides curated classics
    try {
      await provider.search('completely-unknown-keyword-xyz');
      expect.unreachable('Expected LibriVoxSearchError to be thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(LibriVoxSearchError);
      const searchErr = err as LibriVoxSearchError;
      expect(searchErr.message).toContain('无法连接 archive.org');
      expect(searchErr.fallbackItems.length).toBeGreaterThanOrEqual(8);
    }
  });

  it('returns an empty array cleanly when archive.org succeeds with zero matches', async () => {
    vi.spyOn(nativeFetchMod, 'nativeFetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ response: { docs: [] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const provider = new LibriVoxArchiveProvider();
    const hits = await provider.search('nonexistent-book-title-9999');
    expect(hits).toEqual([]);
  });
});
