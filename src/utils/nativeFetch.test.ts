import { afterEach, describe, expect, it, vi } from 'vitest';
import { nativeFetch } from './nativeFetch';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.unstubAllGlobals();
});

function hangingFetch() {
  return vi.fn(
    (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError'))
        );
      })
  );
}

describe('nativeFetch timeout & abort (browser path)', () => {
  it('returns the response and strips non-standard timeoutMs from the fetch init', async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response('ok', { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await nativeFetch('https://example.com/data', {
      timeoutMs: 500,
      method: 'POST',
      body: 'payload',
    });
    expect(await res.text()).toBe('ok');

    const init = fetchMock.mock.calls[0][1] as RequestInit & { timeoutMs?: number };
    expect(init.timeoutMs).toBeUndefined();
    expect(init.method).toBe('POST');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('rejects with TimeoutError when fetch does not settle before timeoutMs', async () => {
    vi.stubGlobal('fetch', hangingFetch());

    await expect(nativeFetch('https://example.com/slow', { timeoutMs: 15 })).rejects.toMatchObject({
      name: 'TimeoutError',
    });
  });

  it('propagates an external AbortSignal as AbortError', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const controller = new AbortController();

    const promise = nativeFetch('https://example.com/abort', {
      timeoutMs: 5000,
      signal: controller.signal,
    });
    controller.abort();

    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects immediately when the signal is already aborted (no fetch call)', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    controller.abort();

    await expect(
      nativeFetch('https://example.com', { signal: controller.signal })
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
