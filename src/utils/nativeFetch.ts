/**
 * CORS-free cross-platform HTTP client:
 * - Inside Tauri Desktop: routes requests through Rust `native_http_request` (completely bypasses browser CORS
 *   for WebDAV, Ollama/LM Studio, RSS podcast feeds, local/remote TTS engines, and Open Library).
 * - Inside iOS & Android Capacitor apps: routes http(s) requests through the native `CapacitorHttp` plugin,
 *   because WKWebView (`Load failed`) and Android WebView (`Failed to fetch`) block cross-origin fetches for
 *   third-party music sources, plugins.json and RSS.
 * - On Web / PWA: transparently uses standard browser `fetch` (with same-origin `/__proxy` fallback when hosted).
 *
 * All paths honor `timeoutMs` (default 25s) and an external `AbortSignal`.
 */

import { Capacitor, CapacitorHttp } from '@capacitor/core';

export function isTauriDesktop(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

export function isCapacitorNative(): boolean {
  try {
    const platform = Capacitor.getPlatform();
    return Capacitor.isNativePlatform() && (platform === 'ios' || platform === 'android');
  } catch {
    return false;
  }
}

export function isCapacitorIosNative(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
  } catch {
    return false;
  }
}

interface NativeHttpResponse {
  status: number;
  ok: boolean;
  contentType: string;
  bodyBase64: string;
  headers?: Record<string, string>;
}

interface CapacitorHttpResult {
  status?: number;
  data?: unknown;
  headers?: Record<string, string>;
}

export type NativeFetchInit = RequestInit & { timeoutMs?: number };

const DEFAULT_TIMEOUT_MS = 25_000;

function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function headersToRecord(headers?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  if (headers instanceof Headers) {
    headers.forEach((v, k) => {
      out[k] = v;
    });
  } else if (Array.isArray(headers)) {
    for (const [k, v] of headers) out[k] = v;
  } else {
    Object.assign(out, headers);
  }
  return out;
}

function createAbortError(): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('The operation was aborted.', 'AbortError');
  }
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
}

function createTimeoutError(timeoutMs: number): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException(`Request timed out after ${timeoutMs}ms`, 'TimeoutError');
  }
  const err = new Error(`Request timed out after ${timeoutMs}ms`);
  err.name = 'TimeoutError';
  return err;
}

function normalizeTimeout(timeoutMs: number | undefined): number {
  return typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
    ? timeoutMs
    : DEFAULT_TIMEOUT_MS;
}

/**
 * Browser-path fetch with timeout + external abort support.
 * Previously the Web / PWA / Android path ignored `timeoutMs` entirely, so a black-hole
 * connection could hang forever.
 */
function getCorsProxyEndpoint(url: string): string | null {
  if (typeof window === 'undefined') return null;
  if (!/^https?:\/\//i.test(url)) return null;
  // In local Vite dev server, use the dev middleware proxy.
  if (import.meta.env?.DEV && import.meta.env?.MODE !== 'test') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return `/__dev_proxy?url=${encodeURIComponent(url)}`;
    }
    return null;
  }
  // In production Web / Docker deployments, attempt same-origin `/__proxy` fallback.
  // Static hosts (e.g. GitHub Pages) return 404/405 without the proxy marker header,
  // in which case we keep the original error.
  if (import.meta.env?.MODE === 'test') return null;
  if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') return null;
  return `/__proxy?url=${encodeURIComponent(url)}`;
}

function fetchWithTimeout(
  url: string,
  init: NativeFetchInit | undefined,
  timeoutMs: number
): Promise<Response> {
  const fetchInit: RequestInit = { ...(init ?? {}) };
  delete (fetchInit as { timeoutMs?: number }).timeoutMs;
  const external = fetchInit.signal;

  if (external?.aborted) return Promise.reject(createAbortError());

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onExternalAbort = () => controller.abort();
  external?.addEventListener('abort', onExternalAbort, { once: true });

  return fetch(url, { ...fetchInit, signal: controller.signal })
    .catch((err) => {
      if (timedOut) throw createTimeoutError(timeoutMs);
      if (external?.aborted) throw createAbortError();
      const proxyUrl = err instanceof TypeError ? getCorsProxyEndpoint(url) : null;
      if (proxyUrl) {
        return fetch(proxyUrl, { ...fetchInit, signal: controller.signal })
          .then((proxyRes) => {
            if (proxyRes.status === 404 || proxyRes.status === 405) {
              const marker = proxyRes.headers.get('X-EchoShelf-Proxy');
              if (!marker) throw err;
            }
            return proxyRes;
          })
          .catch((proxyErr) => {
            if (timedOut) throw createTimeoutError(timeoutMs);
            if (external?.aborted) throw createAbortError();
            if (proxyErr === err) throw err;
            throw proxyErr;
          });
      }
      throw err;
    })
    .finally(() => {
      clearTimeout(timer);
      external?.removeEventListener('abort', onExternalAbort);
    });
}

function raceWithSignalAndTimeout<T>(
  promise: Promise<T>,
  signal: AbortSignal | undefined,
  timeoutMs: number
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(createAbortError());
    };
    const cleanup = () => {
      if (timer !== undefined) clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(createTimeoutError(timeoutMs));
    }, timeoutMs);
    signal?.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      }
    );
  });
}

async function tauriFetch(
  url: string,
  init: NativeFetchInit | undefined,
  timeoutMs: number
): Promise<Response> {
  const signal = init?.signal ?? undefined;
  if (signal?.aborted) throw createAbortError();

  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const headers = headersToRecord(init?.headers);
    let bodyText: string | undefined;

    if (typeof init?.body === 'string') {
      bodyText = init.body;
    } else if (init?.body instanceof URLSearchParams) {
      bodyText = init.body.toString();
    } else if (init?.body) {
      // Fallback to browser fetch for complex FormData/Streams
      return fetchWithTimeout(url, init, timeoutMs);
    }

    const invokePromise = invoke<NativeHttpResponse>('native_http_request', {
      req: {
        url,
        method: init?.method || 'GET',
        headers,
        bodyText,
        timeoutMs,
      },
    });
    const res = await raceWithSignalAndTimeout(invokePromise, signal, timeoutMs);

    const bytes = res.bodyBase64 ? base64ToUint8Array(res.bodyBase64) : new Uint8Array(0);
    // Status codes 204/304 cannot carry a body in Fetch Response constructor
    const bodyArg = res.status === 204 || res.status === 304 ? null : (bytes.buffer as ArrayBuffer);
    const responseHeaders: Record<string, string> = {};
    if (res.headers && typeof res.headers === 'object') {
      for (const [k, v] of Object.entries(res.headers)) {
        if (typeof v === 'string' && v.length > 0) {
          responseHeaders[k.toLowerCase()] = v;
        }
      }
    }
    if (res.contentType && !responseHeaders['content-type']) {
      responseHeaders['content-type'] = res.contentType;
    }
    return new Response(bodyArg, {
      status: res.status,
      headers: Object.keys(responseHeaders).length > 0 ? responseHeaders : undefined,
    });
  } catch (err) {
    if (signal?.aborted) throw createAbortError();
    const name =
      err && typeof err === 'object' ? (err as { name?: string }).name : undefined;
    if (name === 'AbortError' || name === 'TimeoutError') throw err;
    throw err instanceof Error ? err : new Error(String(err));
  }
}

/**
 * Convert a CapacitorHttp response payload to raw bytes.
 * With `responseType: 'arraybuffer'`, iOS returns base64 for binary/text bodies, but
 * automatically JSON-parses bodies whose Content-Type contains `application/json`.
 */
function capacitorBodyToBytes(data: unknown): Uint8Array {
  if (data === null || data === undefined) return new Uint8Array(0);
  if (typeof data === 'string') {
    if (data.length === 0) return new Uint8Array(0);
    try {
      return base64ToUint8Array(data);
    } catch {
      return new TextEncoder().encode(data);
    }
  }
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return new TextEncoder().encode(JSON.stringify(data));
}

function capacitorHeadersToResponse(headers: Record<string, string> | undefined): Headers {
  const out = new Headers();
  if (!headers || typeof headers !== 'object') return out;
  for (const [key, value] of Object.entries(headers)) {
    if (typeof value === 'string') out.set(key, value);
  }
  return out;
}

async function capacitorNativeFetch(
  url: string,
  init: NativeFetchInit | undefined,
  timeoutMs: number
): Promise<Response> {
  const signal = init?.signal ?? undefined;
  if (signal?.aborted) throw createAbortError();

  const headers = headersToRecord(init?.headers);
  let body: string | undefined;
  if (typeof init?.body === 'string') {
    body = init.body;
  } else if (init?.body instanceof URLSearchParams) {
    body = init.body.toString();
  } else if (init?.body) {
    // Complex bodies (FormData/Blob/Streams) stay on the browser path.
    return fetchWithTimeout(url, init, timeoutMs);
  }

  try {
    const requestPromise = CapacitorHttp.request({
      url,
      method: (init?.method || 'GET').toUpperCase(),
      headers,
      data: body,
      responseType: 'arraybuffer',
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
    }) as Promise<CapacitorHttpResult>;
    const res = await raceWithSignalAndTimeout(requestPromise, signal, timeoutMs);
    const bytes = capacitorBodyToBytes(res?.data);
    const status = typeof res?.status === 'number' ? res.status : 200;
    const bodyArg =
      status === 204 || status === 205 || status === 304 ? null : (bytes.buffer as ArrayBuffer);
    return new Response(bodyArg, {
      status,
      headers: capacitorHeadersToResponse(res?.headers),
    });
  } catch (err) {
    if (signal?.aborted) throw createAbortError();
    const name =
      err && typeof err === 'object' ? (err as { name?: string }).name : undefined;
    if (name === 'AbortError' || name === 'TimeoutError') throw err;
    throw err instanceof Error ? err : new Error(String(err));
  }
}

export async function nativeFetch(url: string, init?: NativeFetchInit): Promise<Response> {
  const timeoutMs = normalizeTimeout(init?.timeoutMs);

  // Always use native browser fetch for data:, blob:, relative URLs
  if (!/^https?:\/\//i.test(url)) {
    return fetchWithTimeout(url, init, timeoutMs);
  }

  if (isTauriDesktop()) {
    return tauriFetch(url, init, timeoutMs);
  }

  if (isCapacitorNative()) {
    return capacitorNativeFetch(url, init, timeoutMs);
  }

  return fetchWithTimeout(url, init, timeoutMs);
}
