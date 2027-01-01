import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nativeFetch } from './nativeFetch';

const { invokeMock, capacitorHttpMock, capacitorState } = vi.hoisted(() => ({
  invokeMock: vi.fn(),
  capacitorHttpMock: vi.fn(),
  capacitorState: { native: false, platform: 'web' },
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: invokeMock,
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => capacitorState.native,
    getPlatform: () => capacitorState.platform,
  },
  CapacitorHttp: {
    request: capacitorHttpMock,
  },
}));

const originalFetch = globalThis.fetch;

beforeEach(() => {
  capacitorState.native = false;
  capacitorState.platform = 'web';
  invokeMock.mockReset();
  capacitorHttpMock.mockReset();
});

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

function hangingPromise<T>() {
  return new Promise<T>(() => {});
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

  it('routes Android Capacitor cross-origin requests through CapacitorHttp', async () => {
    capacitorState.native = true;
    capacitorState.platform = 'android';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    capacitorHttpMock.mockResolvedValue({
      status: 200,
      headers: { 'content-type': 'application/xml' },
      data: btoa('<rss />'),
    });

    const res = await nativeFetch('https://example.com/feed.xml');
    expect(await res.text()).toBe('<rss />');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(capacitorHttpMock).toHaveBeenCalledTimes(1);
  });

  it('uses browser fetch for relative URLs even on iOS/Android Capacitor', async () => {
    capacitorState.native = true;
    capacitorState.platform = 'android';
    const fetchMock = vi.fn(async () => new Response('local', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await nativeFetch('/plugins.json');
    expect(await res.text()).toBe('local');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(capacitorHttpMock).not.toHaveBeenCalled();
  });
});

describe('nativeFetch (Tauri desktop path)', () => {
  it('invokes native_http_request and decodes the base64 body', async () => {
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    invokeMock.mockResolvedValue({
      status: 200,
      ok: true,
      contentType: 'application/json',
      bodyBase64: btoa('{"hello":"world"}'),
    });

    const res = await nativeFetch('https://api.example.com/data', {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: '{"q":1}',
      timeoutMs: 1234,
    });

    expect(invokeMock).toHaveBeenCalledWith('native_http_request', {
      req: {
        url: 'https://api.example.com/data',
        method: 'POST',
        headers: { Accept: 'application/json' },
        bodyText: '{"q":1}',
        timeoutMs: 1234,
      },
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(capacitorHttpMock).not.toHaveBeenCalled();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json');
    expect(await res.json()).toEqual({ hello: 'world' });
  });

  it('builds an empty body for 204 responses', async () => {
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
    invokeMock.mockResolvedValue({
      status: 204,
      ok: true,
      contentType: '',
      bodyBase64: '',
    });

    const res = await nativeFetch('https://api.example.com/item', { method: 'DELETE' });
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
  });
});

describe('nativeFetch (iOS Capacitor native path)', () => {
  beforeEach(() => {
    capacitorState.native = true;
    capacitorState.platform = 'ios';
  });

  it('routes cross-origin requests through CapacitorHttp and parses JSON responses', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    capacitorHttpMock.mockResolvedValue({
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
      data: { plugins: [{ id: 'demo' }] },
    });

    const res = await nativeFetch('https://music.example.com/plugins.json', {
      headers: { Accept: 'application/json' },
      timeoutMs: 4321,
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(capacitorHttpMock).toHaveBeenCalledWith({
      url: 'https://music.example.com/plugins.json',
      method: 'GET',
      headers: { Accept: 'application/json' },
      data: undefined,
      responseType: 'arraybuffer',
      connectTimeout: 4321,
      readTimeout: 4321,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ plugins: [{ id: 'demo' }] });
  });

  it('decodes base64 text/binary bodies and forwards POST bodies + headers', async () => {
    capacitorHttpMock.mockResolvedValue({
      status: 201,
      headers: { 'content-type': 'text/plain' },
      data: btoa('created'),
    });

    const res = await nativeFetch('https://rss.example.com/feed', {
      method: 'post',
      headers: [['Content-Type', 'application/x-www-form-urlencoded']],
      body: new URLSearchParams({ url: 'https://example.com' }),
    });

    const call = capacitorHttpMock.mock.calls[0][0] as Record<string, unknown>;
    expect(call.method).toBe('POST');
    expect(call.data).toBe('url=https%3A%2F%2Fexample.com');
    expect(call.headers).toEqual({ 'Content-Type': 'application/x-www-form-urlencoded' });
    expect(res.status).toBe(201);
    expect(res.headers.get('content-type')).toBe('text/plain');
    expect(await res.text()).toBe('created');
  });

  it('falls back to UTF-8 encoding for non-base64 string bodies', async () => {
    capacitorHttpMock.mockResolvedValue({
      status: 200,
      headers: { 'content-type': 'application/json' },
      data: 'plain-no-base64: value',
    });

    const res = await nativeFetch('https://api.example.com/error-body');
    expect(await res.text()).toBe('plain-no-base64: value');
  });

  it('keeps complex FormData bodies on the browser fetch path', async () => {
    const fetchMock = vi.fn(async () => new Response('multipart', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const form = new FormData();

    const res = await nativeFetch('https://api.example.com/upload', {
      method: 'POST',
      body: form,
    });
    expect(await res.text()).toBe('multipart');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(capacitorHttpMock).not.toHaveBeenCalled();
  });

  it('rejects with TimeoutError when the native request hangs', async () => {
    capacitorHttpMock.mockReturnValue(hangingPromise());

    await expect(
      nativeFetch('https://music.example.com/slow', { timeoutMs: 15 })
    ).rejects.toMatchObject({ name: 'TimeoutError' });
  });

  it('propagates an external AbortSignal as AbortError', async () => {
    capacitorHttpMock.mockReturnValue(hangingPromise());
    const controller = new AbortController();

    const promise = nativeFetch('https://music.example.com/abort', {
      timeoutMs: 5000,
      signal: controller.signal,
    });
    controller.abort();

    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('wraps non-Error native failures as Error', async () => {
    capacitorHttpMock.mockRejectedValue('Load failed');

    await expect(nativeFetch('https://music.example.com/fail')).rejects.toThrow('Load failed');
  });
});

describe('nativeFetch Tauri desktop response headers (R3 P0)', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
  });

  it('preserves ETag and Last-Modified headers from Rust native_http_request', async () => {
    invokeMock.mockResolvedValue({
      status: 200,
      ok: true,
      contentType: 'application/json',
      bodyBase64: btoa('{"ok":true}'),
      headers: {
        etag: '"abc-123"',
        'last-modified': 'Wed, 21 Oct 2026 07:28:00 GMT',
        'content-type': 'application/json',
      },
    });

    const res = await nativeFetch('https://dav.example.com/echoshelf-sync.json');
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBe('"abc-123"');
    expect(res.headers.get('last-modified')).toBe('Wed, 21 Oct 2026 07:28:00 GMT');
    expect(await res.json()).toEqual({ ok: true });
  });

  it('handles 204/304 responses with ETag without throwing on null body', async () => {
    invokeMock.mockResolvedValue({
      status: 304,
      ok: false,
      contentType: '',
      bodyBase64: '',
      headers: { etag: '"v2-etag"' },
    });

    const res = await nativeFetch('https://dav.example.com/echoshelf-sync.json');
    expect(res.status).toBe(304);
    expect(res.headers.get('etag')).toBe('"v2-etag"');
  });
});
