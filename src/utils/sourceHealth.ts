import { nativeFetch } from './nativeFetch';

export type SourceHealthStatus = 'idle' | 'checking' | 'ok' | 'timeout' | 'error';

export interface SourceHealthResult {
  status: SourceHealthStatus;
  latencyMs?: number;
  httpStatus?: number;
  message?: string;
  checkedAt?: number;
}

const DEFAULT_PROBE_TIMEOUT_MS = 8_000;

/**
 * Lightweight connectivity & latency probe for OPDS / JSON / RSS / music source URLs.
 * Tries HEAD first and falls back to GET (with immediate body cancel) for servers that
 * reject HEAD requests (405 / 403 / 501).
 */
export async function probeSourceHealth(
  url: string,
  options?: { timeoutMs?: number; signal?: AbortSignal; headers?: HeadersInit }
): Promise<SourceHealthResult> {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    return {
      status: 'error',
      message: '无效的 HTTP/HTTPS 链接',
      checkedAt: Date.now(),
    };
  }

  const timeoutMs = options?.timeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;
  const startedAt = Date.now();

  try {
    let res = await nativeFetch(trimmed, {
      method: 'HEAD',
      headers: options?.headers,
      signal: options?.signal,
      timeoutMs,
    });

    if (res.status === 405 || res.status === 403 || res.status === 501) {
      res = await nativeFetch(trimmed, {
        method: 'GET',
        headers: options?.headers,
        signal: options?.signal,
        timeoutMs,
      });
      void res.body?.cancel?.().catch(() => {});
    }

    const latencyMs = Math.max(1, Date.now() - startedAt);
    if (res.ok || (res.status >= 200 && res.status < 400)) {
      return {
        status: 'ok',
        latencyMs,
        httpStatus: res.status,
        checkedAt: Date.now(),
      };
    }

    return {
      status: 'error',
      latencyMs,
      httpStatus: res.status,
      message: `HTTP ${res.status}`,
      checkedAt: Date.now(),
    };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const name = err && typeof err === 'object' ? (err as { name?: string }).name : undefined;
    if (name === 'TimeoutError') {
      return {
        status: 'timeout',
        latencyMs,
        message: '连接超时',
        checkedAt: Date.now(),
      };
    }
    return {
      status: 'error',
      latencyMs,
      message: err instanceof Error ? err.message : '无法连接',
      checkedAt: Date.now(),
    };
  }
}

/**
 * Probe multiple source URLs with bounded concurrency so the UI stays snappy.
 */
export async function probeSourcesBatch(
  urls: string[],
  onResult: (url: string, result: SourceHealthResult) => void,
  concurrency = 4
): Promise<void> {
  const unique = Array.from(new Set(urls.map((u) => u.trim()).filter(Boolean)));
  let index = 0;

  async function worker() {
    while (index < unique.length) {
      const current = unique[index++];
      onResult(current, { status: 'checking' });
      const res = await probeSourceHealth(current);
      onResult(current, res);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, unique.length) }, () => worker());
  await Promise.all(workers);
}
