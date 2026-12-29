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

  it('falls back to GET when HEAD returns 403 or 501', async () => {
    for (const status of [403, 501]) {
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(new Response(null, { status }))
        .mockResolvedValueOnce(new Response('ok', { status: 200 }));
      const res = await probeSourceHealth(['https', '://', 'fallback.example/opds'].join(''));
      expect(res.status).toBe('ok');
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(fetchSpy.mock.calls[1][1]?.method).toBe('GET');
      fetchSpy.mockRestore();
    }
  });

  it('maps TimeoutError to timeout status and generic errors to error status', async () => {
    const timeoutErr = new Error('timed out');
    timeoutErr.name = 'TimeoutError';
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(timeoutErr);
    const timeoutRes = await probeSourceHealth(['https', '://', 'slow.example/opds'].join(''));
    expect(timeoutRes.status).toBe('timeout');
    expect(timeoutRes.message).toBe('连接超时');

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('network down'));
    const errRes = await probeSourceHealth(['https', '://', 'down.example/opds'].join(''));
    expect(errRes.status).toBe('error');
    expect(errRes.message).toBe('network down');
  });

  it('treats 3xx responses as ok and handles empty batch gracefully', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status: 302 }));
    const res = await probeSourceHealth(['https', '://', 'redir.example/opds'].join(''));
    expect(res.status).toBe('ok');
    expect(res.httpStatus).toBe(302);

    const onResult = vi.fn();
    await probeSourcesBatch([], onResult);
    expect(onResult).not.toHaveBeenCalled();
  });
});
