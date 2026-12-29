import { afterEach, describe, expect, it, vi } from 'vitest';
import { probeSourceHealth, probeSourcesBatch } from './sourceHealth';

describe('sourceHealth', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects non-HTTP URLs immediately without calling fetch', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const res = await probeSourceHealth('ftp://example.com/books');
    expect(res.status).toBe('error');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('returns ok with latency when HEAD succeeds', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status: 200 }));
    const res = await probeSourceHealth('https://example.com/opds');
    expect(res.status).toBe('ok');
    expect(res.httpStatus).toBe(200);
    expect(res.latencyMs).toBeGreaterThanOrEqual(1);
  });

  it('falls back to GET when server rejects HEAD with 405', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 405 }))
      .mockResolvedValueOnce(new Response('ok', { status: 200 }));
    const res = await probeSourceHealth('https://example.com/opds');
    expect(res.status).toBe('ok');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls[0][1]?.method).toBe('HEAD');
    expect(fetchSpy.mock.calls[1][1]?.method).toBe('GET');
  });

  it('reports error with HTTP status on non-OK response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status: 500 }));
    const res = await probeSourceHealth('https://example.com/opds');
    expect(res.status).toBe('error');
    expect(res.httpStatus).toBe(500);
    expect(res.message).toBe('HTTP 500');
  });

  it('probes unique URLs in batch and reports checking then final state', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, { status: 200 }));
    const events: Array<{ url: string; status: string }> = [];
    await probeSourcesBatch(
      ['https://a.example/opds', 'https://a.example/opds', 'https://b.example/opds'],
      (url, result) => events.push({ url, status: result.status }),
      2
    );
    expect(events.filter((e) => e.status === 'ok')).toHaveLength(2);
    expect(events.filter((e) => e.status === 'checking')).toHaveLength(2);
  });
});
