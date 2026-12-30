import { nativeFetch } from '../utils/nativeFetch';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  hexToBytes,
  md5Hex,
} from './pluginCryptoShims';
import { appendQueryParams, safeOutboundUrl } from './pluginTrackNormalizer';

export interface AxiosLikeConfig {
  url?: string;
  method?: string;
  headers?: Record<string, string>;
  params?: Record<string, unknown>;
  data?: unknown;
  timeout?: number;
  responseType?: 'json' | 'text' | 'arraybuffer';
}

export interface AxiosLikeResponse {
  status: number;
  statusCode: number;
  headers: Record<string, string>;
  data: unknown;
}

export function createAxiosShim(sourceUrl?: string) {
  const request = async (
    configOrUrl: string | AxiosLikeConfig,
    maybeConfig?: AxiosLikeConfig
  ): Promise<AxiosLikeResponse> => {
    const cfg: AxiosLikeConfig =
      typeof configOrUrl === 'string'
        ? { ...(maybeConfig ?? {}), url: configOrUrl }
        : { ...(configOrUrl ?? {}) };
    if (!cfg.url) throw new Error('Request URL is required.');
    const withParams = appendQueryParams(cfg.url, cfg.params);
    const safeUrl = safeOutboundUrl(withParams, sourceUrl);

    const headers: Record<string, string> = { ...(cfg.headers ?? {}) };
    let body: string | undefined;
    if (cfg.data !== undefined && cfg.data !== null) {
      if (typeof cfg.data === 'string') {
        body = cfg.data;
      } else {
        body = JSON.stringify(cfg.data);
        if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
          headers['Content-Type'] = 'application/json';
        }
      }
    }

    const res = await nativeFetch(safeUrl, {
      method: (cfg.method || 'GET').toUpperCase(),
      headers,
      body,
      timeoutMs: typeof cfg.timeout === 'number' && cfg.timeout > 0 ? cfg.timeout : 20_000,
    });

    const respHeaders: Record<string, string> = {};
    res.headers.forEach((v, k) => {
      respHeaders[k] = v;
    });

    let data: unknown;
    if (cfg.responseType === 'arraybuffer') {
      data = await res.arrayBuffer();
    } else if (cfg.responseType === 'text') {
      data = await res.text();
    } else {
      const text = await res.text();
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }

    return {
      status: res.status,
      statusCode: res.status,
      headers: respHeaders,
      data,
    };
  };

  return Object.assign(
    (configOrUrl: string | AxiosLikeConfig, maybeConfig?: AxiosLikeConfig) =>
      request(configOrUrl, maybeConfig),
    {
      request,
      get: (url: string, cfg?: AxiosLikeConfig) => request(url, { ...(cfg ?? {}), method: 'GET' }),
      post: (url: string, data?: unknown, cfg?: AxiosLikeConfig) =>
        request(url, { ...(cfg ?? {}), method: 'POST', data }),
      create: (defaults?: AxiosLikeConfig) => {
        const merged = (c: AxiosLikeConfig) => ({
          ...(defaults ?? {}),
          ...c,
          headers: { ...(defaults?.headers ?? {}), ...(c.headers ?? {}) },
        });
        return Object.assign(
          (configOrUrl: string | AxiosLikeConfig, maybeConfig?: AxiosLikeConfig) =>
            typeof configOrUrl === 'string'
              ? request(merged({ ...(maybeConfig ?? {}), url: configOrUrl }))
              : request(merged(configOrUrl)),
          {
            get: (url: string, cfg?: AxiosLikeConfig) =>
              request(merged({ ...(cfg ?? {}), url, method: 'GET' })),
            post: (url: string, data?: unknown, cfg?: AxiosLikeConfig) =>
              request(merged({ ...(cfg ?? {}), url, method: 'POST', data })),
          }
        );
      },
    }
  );
}

export function createRequireShim(sourceUrl?: string) {
  const axios = createAxiosShim(sourceUrl);
  const cryptoJs = {
    MD5: (val: string) => ({
      toString: () => md5Hex(String(val)),
    }),
    enc: {
      Utf8: {
        parse: (s: string) => new TextEncoder().encode(String(s)),
        stringify: (b: Uint8Array) => new TextDecoder().decode(b),
      },
      Base64: {
        parse: (s: string) => base64ToBytes(String(s)),
        stringify: (b: Uint8Array) => bytesToBase64(b),
      },
      Hex: {
        parse: (s: string) => hexToBytes(String(s)),
        stringify: (b: Uint8Array) => bytesToHex(b),
      },
    },
  };

  const querystring = {
    stringify: (obj: Record<string, unknown>) => {
      const p = new URLSearchParams();
      for (const [k, v] of Object.entries(obj ?? {})) {
        if (v !== undefined && v !== null) p.set(k, String(v));
      }
      return p.toString();
    },
    parse: (str: string) => Object.fromEntries(new URLSearchParams(str).entries()),
  };

  const he = {
    decode: (str: string) =>
      String(str)
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'"),
  };

  return (modName: string): unknown => {
    const clean = modName.replace(/^node:/, '').trim();
    switch (clean) {
      case 'axios':
        return axios;
      case 'querystring':
        return querystring;
      case 'url':
        return { URL, URLSearchParams };
      case 'crypto-js':
        return cryptoJs;
      case 'crypto':
        return {
          createHash: (alg: string) => {
            if (alg.toLowerCase() !== 'md5') {
              throw new Error(`Unsupported hash algorithm in sandbox: ${alg}`);
            }
            let acc = '';
            return {
              update(chunk: string) {
                acc += String(chunk);
                return this;
              },
              digest() {
                return md5Hex(acc);
              },
            };
          },
        };
      case 'he':
        return he;
      default:
        throw new Error(`Module "${modName}" is not available in EchoShelf plugin sandbox.`);
    }
  };
}
