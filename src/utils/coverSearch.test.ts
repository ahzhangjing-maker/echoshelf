import { beforeEach, describe, expect, it, vi } from 'vitest';

const nativeFetchMock = vi.hoisted(() => vi.fn());

vi.mock('./nativeFetch', () => ({
  nativeFetch: nativeFetchMock,
}));

import { searchBookCovers } from './coverSearch';

describe('searchBookCovers', () => {
  beforeEach(() => {
    nativeFetchMock.mockReset();
  });

  it('returns empty array without fetching for blank title', async () => {
    expect(await searchBookCovers('   ')).toEqual([]);
    expect(nativeFetchMock).not.toHaveBeenCalled();
  });

  it('maps Open Library docs with cover_i and omits placeholder author terms', async () => {
    nativeFetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        docs: [
          { key: '/works/OL1W', title: 'Dune', author_name: ['Frank Herbert'], cover_i: 12345 },
          { key: '/works/OL2W', title: 'No Cover' },
        ],
      }),
    });

    const results = await searchBookCovers('Dune', '本地导入');
    expect(nativeFetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = String(nativeFetchMock.mock.calls[0][0]);
    expect(calledUrl).toContain('title=Dune');
    expect(calledUrl).not.toContain('author=');

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      id: '/works/OL1W-12345',
      title: 'Dune',
      author: 'Frank Herbert',
      source: 'Open Library',
    });
    expect(results[0].coverUrl).toContain('/12345-L.jpg');
  });

  it('returns empty array on HTTP failure or network error', async () => {
    nativeFetchMock.mockResolvedValueOnce({ ok: false });
    expect(await searchBookCovers('Dune')).toEqual([]);

    nativeFetchMock.mockRejectedValueOnce(new Error('offline'));
    expect(await searchBookCovers('Dune')).toEqual([]);
  });
});
