/**
 * CORS-free cross-platform HTTP client:
 * - Inside Tauri Desktop: routes requests through Rust `native_http_request` (completely bypasses browser CORS
 *   for WebDAV, Ollama/LM Studio, RSS podcast feeds, local/remote TTS engines, and Open Library).
 * - On Web / PWA / Android: transparently uses standard browser `fetch`.
 */

export function isTauriDesktop(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

interface NativeHttpResponse {
  status: number;
  ok: boolean;
  contentType: string;
  bodyBase64: string;
}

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

export async function nativeFetch(
  url: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<Response> {
  // Always use native browser fetch for data:, blob:, or relative URLs
  if (!isTauriDesktop() || !/^https?:\/\//i.test(url)) {
    return fetch(url, init);
  }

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
      return fetch(url, init);
    }

    const res = await invoke<NativeHttpResponse>('native_http_request', {
      req: {
        url,
        method: init?.method || 'GET',
        headers,
        bodyText,
        timeoutMs: init?.timeoutMs ?? 25000,
      },
    });

    const bytes = res.bodyBase64 ? base64ToUint8Array(res.bodyBase64) : new Uint8Array(0);
    // Status codes 204/304 cannot carry a body in Fetch Response constructor
    const bodyArg = res.status === 204 || res.status === 304 ? null : (bytes.buffer as ArrayBuffer);
    return new Response(bodyArg, {
      status: res.status,
      headers: res.contentType ? { 'Content-Type': res.contentType } : undefined,
    });
  } catch (err) {
    // If signal aborted, propagate abort cleanly
    if (init?.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    throw err instanceof Error ? err : new Error(String(err));
  }
}
