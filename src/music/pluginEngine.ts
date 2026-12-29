import type {
  MusicPluginFormat,
  MusicQuality,
  MusicSourceCapabilities,
  MusicSourceConfig,
  MusicSourceManifest,
  MusicTrack,
} from '../types/music';
import { generateId } from '../utils/format';
import { nativeFetch } from '../utils/nativeFetch';
import {
  sanitizeRemoteHttpUrl,
  sanitizeUrlFromFeed,
} from '../utils/remoteUrlSafety';
import { parseCustomMusicJson, parseM3uPlaylist } from './musicSources';

const SAMPLE_API_ORIGIN = ['https:', '', 'api.music.example.invalid'].join('/');

export const SAMPLE_API_MANIFEST_JSON = JSON.stringify(
  {
    name: 'My Open Music API',
    version: '1.0.0',
    author: 'Self-Hosted',
    description: 'Open JSON music search, stream resolver & synced lyrics API',
    searchUrl: `${SAMPLE_API_ORIGIN}/search?q={{query}}&page={{page}}&limit={{limit}}`,
    tracksPath: 'data.tracks',
    streamUrl: `${SAMPLE_API_ORIGIN}/stream/{{id}}?quality={{quality}}`,
    streamField: 'url',
    lyricUrl: `${SAMPLE_API_ORIGIN}/lyric/{{id}}`,
    lyricField: 'lrc',
  },
  null,
  2
);

export const SAMPLE_PLUGIN_JS = `/**
 * @name My Open Music Plugin
 * @description Example MusicFree / EchoShelf-compatible single-URL plugin
 * @version 1.0.0
 * @author Self-Hosted
 */
module.exports = {
  platform: 'My Open Music Plugin',
  version: '1.0.0',
  author: 'Self-Hosted',
  async search(query, page) {
    const axios = require('axios');
    const res = await axios.get('${SAMPLE_API_ORIGIN}/search', {
      params: { q: query, page: page || 1 },
    });
    const list = (res.data && res.data.tracks) || [];
    return { isEnd: true, data: list };
  },
  async getMediaSource(musicItem, quality) {
    const axios = require('axios');
    const res = await axios.get('${SAMPLE_API_ORIGIN}/stream/' + encodeURIComponent(musicItem.id), {
      params: { quality: quality || 'standard' },
    });
    return { url: res.data && res.data.url };
  },
  async getLyric(musicItem) {
    const axios = require('axios');
    const res = await axios.get('${SAMPLE_API_ORIGIN}/lyric/' + encodeURIComponent(musicItem.id));
    return { rawLrc: (res.data && res.data.lrc) || '' };
  },
};
`;

const MAX_PLUGIN_CODE_BYTES = 512 * 1024;
const MAX_SUBSCRIPTION_PLUGINS = 10;
const HTTP_SCHEME_RE = /^https?:\/\//i;
const TEMPLATE_TOKEN_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
const LX_META_LINE_RE = /@(name|description|version|author|homepage)\s+(.+)/gi;
const AUDIO_EXT_URL_RE = /\.(mp3|m4a|flac|wav|ogg|opus|aac|webm|m3u8)(\?|#|$)/i;

// ─── Minimal pure-JS MD5 for LX / MusicFree signing shims ─────────────────────

function md5Hex(input: string): string {
  const utf8 = new TextEncoder().encode(input);
  const bitLen = utf8.length * 8;
  const padLen = (((utf8.length + 8) >> 6) + 1) << 6;
  const buf = new Uint8Array(padLen);
  buf.set(utf8);
  buf[utf8.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(padLen - 8, bitLen >>> 0, true);
  view.setUint32(padLen - 4, Math.floor(bitLen / 0x100000000), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9,
    14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15,
    21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const k = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  for (let offset = 0; offset < padLen; offset += 64) {
    const m = new Uint32Array(16);
    for (let j = 0; j < 16; j++) {
      m[j] = view.getUint32(offset + j * 4, true);
    }
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let i = 0; i < 64; i++) {
      let f = 0;
      let g = 0;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      const sum = (a + f + k[i] + m[g]) >>> 0;
      const rot = ((sum << s[i]) | (sum >>> (32 - s[i]))) >>> 0;
      a = d;
      d = c;
      c = b;
      b = (b + rot) >>> 0;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return Array.from(out)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  const len = Math.floor(clean.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function withPluginTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s.`));
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function createBufferShim() {
  const wrapBytes = (bytes: Uint8Array): Uint8Array & { toString: (encoding?: string) => string } => {
    const wrapped = bytes as Uint8Array & { toString: (encoding?: string) => string };
    Object.defineProperty(wrapped, 'toString', {
      value: (encoding = 'utf8') => {
        const enc = String(encoding).toLowerCase();
        if (enc === 'base64') return bytesToBase64(bytes);
        if (enc === 'hex') return bytesToHex(bytes);
        return new TextDecoder().decode(bytes);
      },
      configurable: true,
    });
    return wrapped;
  };

  return {
    from(input: string | Uint8Array | ArrayLike<number>, encoding?: string) {
      if (input instanceof Uint8Array) return wrapBytes(new Uint8Array(input));
      if (typeof input === 'string') {
        const enc = (encoding || 'utf8').toLowerCase();
        if (enc === 'base64') return wrapBytes(base64ToBytes(input));
        if (enc === 'hex') return wrapBytes(hexToBytes(input));
        return wrapBytes(new TextEncoder().encode(input));
      }
      return wrapBytes(Uint8Array.from(input));
    },
    isBuffer(val: unknown): val is Uint8Array {
      return val instanceof Uint8Array;
    },
    concat(list: Uint8Array[]) {
      const total = list.reduce((sum, item) => sum + item.length, 0);
      const out = new Uint8Array(total);
      let offset = 0;
      for (const item of list) {
        out.set(item, offset);
        offset += item.length;
      }
      return wrapBytes(out);
    },
  };
}

// ─── Shared Helpers ───────────────────────────────────────────────────────────

function getByDotPath(obj: unknown, path?: string): unknown {
  if (!path || !obj || typeof obj !== 'object') return undefined;
  const parts = path.split('.').filter(Boolean);
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function resolveTemplateUrl(
  template: string,
  params: Record<string, string | number | undefined>,
  baseUrl?: string
): string {
  const interpolated = template.replace(TEMPLATE_TOKEN_RE, (_match, key: string) => {
    const val = params[key];
    return val === undefined || val === null ? '' : encodeURIComponent(String(val));
  });
  let resolved = interpolated.trim();
  if (baseUrl && !HTTP_SCHEME_RE.test(resolved)) {
    try {
      resolved = new URL(resolved, baseUrl).toString();
    } catch {
      return '';
    }
  }
  return (
    (baseUrl
      ? sanitizeUrlFromFeed(resolved, baseUrl)
      : sanitizeRemoteHttpUrl(resolved, { allowLocal: true })) ?? ''
  );
}

function safeOutboundUrl(raw: string, sourceUrl?: string): string {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('Empty request URL.');
  const safe = sourceUrl
    ? sanitizeUrlFromFeed(trimmed, sourceUrl)
    : sanitizeRemoteHttpUrl(trimmed, { allowLocal: true });
  if (!safe) {
    throw new Error('Blocked unsafe or private network request URL.');
  }
  return safe;
}

function appendQueryParams(url: string, params?: Record<string, unknown>): string {
  if (!params || typeof params !== 'object') return url;
  const parsed = new URL(url);
  for (const [key, val] of Object.entries(params)) {
    if (val === undefined || val === null) continue;
    parsed.searchParams.set(key, String(val));
  }
  return parsed.toString();
}

function normalizeDurationSec(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    // Handle milliseconds (e.g. NetEase `dt` = 245000) vs seconds (245)
    return raw > 10_000 ? Math.round(raw / 1000) : Math.round(raw);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    if (trimmed.includes(':')) {
      const parts = trimmed.split(':').map((p) => Number(p));
      if (parts.every((n) => Number.isFinite(n))) {
        if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1]);
        if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
      }
    }
    const num = Number(trimmed);
    if (Number.isFinite(num) && num > 0) {
      return num > 10_000 ? Math.round(num / 1000) : Math.round(num);
    }
  }
  return undefined;
}

function extractArtistString(rec: Record<string, unknown>, fallback: string): string {
  const direct = rec.artist ?? rec.singer ?? rec.author;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const arr = rec.artists ?? rec.ar ?? rec.singers;
  if (Array.isArray(arr)) {
    const names = arr
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          const name = (item as Record<string, unknown>).name;
          return typeof name === 'string' ? name.trim() : '';
        }
        return '';
      })
      .filter(Boolean);
    if (names.length > 0) return names.join(' / ');
  }
  return fallback;
}

function extractAlbumString(rec: Record<string, unknown>): string | undefined {
  const direct = rec.album ?? rec.albumName;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const al = rec.al ?? rec.album;
  if (al && typeof al === 'object') {
    const name = (al as Record<string, unknown>).name;
    if (typeof name === 'string' && name.trim()) return name.trim();
  }
  return undefined;
}

function normalizePluginTrack(
  raw: unknown,
  idx: number,
  opts: {
    sourceId: string;
    sourceName: string;
    sourceUrl?: string;
    canResolveStream: boolean;
    defaultPlatform?: string;
  }
): MusicTrack | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;

  const titleRaw = rec.title ?? rec.name ?? rec.songname;
  const title =
    typeof titleRaw === 'string' && titleRaw.trim() ? titleRaw.trim() : `Track ${idx + 1}`;
  const artist = extractArtistString(rec, opts.sourceName);
  const album = extractAlbumString(rec);
  const durationSec = normalizeDurationSec(
    rec.durationSec ?? rec.duration ?? rec.dt ?? rec.interval
  );

  const rawId = rec.id ?? rec.songmid ?? rec.hash ?? rec.rid ?? `${idx}`;
  const idPart = String(rawId).trim() || `${idx}`;

  const rawStream =
    typeof rec.streamUrl === 'string'
      ? rec.streamUrl
      : typeof rec.url === 'string'
        ? rec.url
        : '';
  const streamUrl = rawStream
    ? (opts.sourceUrl
        ? sanitizeUrlFromFeed(rawStream, opts.sourceUrl)
        : sanitizeRemoteHttpUrl(rawStream, { allowLocal: true })) ?? ''
    : '';

  if (!streamUrl && !opts.canResolveStream) {
    return null;
  }

  const rawCover =
    typeof rec.coverUrl === 'string'
      ? rec.coverUrl
      : typeof rec.artwork === 'string'
        ? rec.artwork
        : typeof rec.cover === 'string'
          ? rec.cover
          : typeof rec.pic === 'string'
            ? rec.pic
            : typeof rec.img === 'string'
              ? rec.img
              : typeof (rec.al as Record<string, unknown> | undefined)?.picUrl === 'string'
                ? ((rec.al as Record<string, unknown>).picUrl as string)
                : '';
  const coverUrl = rawCover
    ? opts.sourceUrl
      ? sanitizeUrlFromFeed(rawCover, opts.sourceUrl)
      : sanitizeRemoteHttpUrl(rawCover, { allowLocal: true })
    : undefined;

  const lrcContent =
    typeof rec.lrcContent === 'string' && rec.lrcContent.trim()
      ? rec.lrcContent
      : typeof rec.lrc === 'string' && rec.lrc.trim()
        ? rec.lrc
        : typeof rec.rawLrc === 'string' && rec.rawLrc.trim()
          ? rec.rawLrc
          : undefined;

  const platform =
    typeof rec.platform === 'string' && rec.platform.trim()
      ? rec.platform.trim()
      : typeof rec.source === 'string' && rec.source.trim()
        ? rec.source.trim()
        : opts.defaultPlatform;

  return {
    id: `${opts.sourceId}_dyn_${idPart}_${idx}`,
    title,
    artist,
    album,
    durationSec,
    streamUrl,
    coverUrl,
    lrcContent,
    sourceId: opts.sourceId,
    sourceName: opts.sourceName,
    rawTrack: rec,
    platform,
    lazyResolve: !streamUrl && opts.canResolveStream,
  };
}

function autoExtractTrackList(payload: unknown, tracksPath?: string): unknown[] {
  if (tracksPath) {
    const picked = getByDotPath(payload, tracksPath);
    if (Array.isArray(picked)) return picked;
  }
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  const obj = payload as Record<string, unknown>;
  const candidates = [
    obj.data,
    obj.tracks,
    obj.items,
    obj.songs,
    obj.list,
    getByDotPath(obj, 'data.list'),
    getByDotPath(obj, 'data.tracks'),
    getByDotPath(obj, 'data.songs'),
    getByDotPath(obj, 'data.items'),
    getByDotPath(obj, 'result.songs'),
    getByDotPath(obj, 'result.tracks'),
  ];
  for (const c of candidates) {
    if (Array.isArray(c)) return c;
  }
  return [];
}

// ─── JSDoc Metadata Parser (LX Music & MusicFree Headers) ─────────────────────

export interface ParsedPluginMetadata {
  name?: string;
  description?: string;
  version?: string;
  author?: string;
  homepage?: string;
}

export function parseLxMetadata(code: string): ParsedPluginMetadata {
  const meta: ParsedPluginMetadata = {};
  if (!code) return meta;
  const headerSlice = code.slice(0, 4096);
  LX_META_LINE_RE.lastIndex = 0;
  let match: RegExpExecArray | null = null;
  while (true) {
    match = LX_META_LINE_RE.exec(headerSlice);
    if (!match) break;
    const key = match[1].toLowerCase() as keyof ParsedPluginMetadata;
    const val = match[2].replace(/\*\/.*$/, '').trim();
    if (val && !meta[key]) {
      meta[key] = val;
    }
  }
  return meta;
}

// ─── Open JSON API Manifest & Subscription Bundle Parsers ─────────────────────

export interface SubscriptionPluginEntry {
  name: string;
  url: string;
  version?: string;
}

/**
 * Recognizes MusicFree-style subscription manifests:
 * `{ plugins: [{ name, url, version? }] }`
 */
export function parsePluginSubscriptionBundle(
  raw: string,
  feedUrl?: string
): SubscriptionPluginEntry[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.plugins)) return null;

  const entries: SubscriptionPluginEntry[] = [];
  for (const item of obj.plugins) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawUrl = typeof rec.url === 'string' ? rec.url.trim() : '';
    if (!rawUrl) continue;
    let resolved = rawUrl;
    if (feedUrl && !HTTP_SCHEME_RE.test(rawUrl)) {
      try {
        resolved = new URL(rawUrl, feedUrl).toString();
      } catch {
        continue;
      }
    }
    const safeUrl = feedUrl
      ? sanitizeUrlFromFeed(resolved, feedUrl)
      : sanitizeRemoteHttpUrl(resolved, { allowLocal: true });
    if (!safeUrl) continue;
    entries.push({
      name:
        typeof rec.name === 'string' && rec.name.trim()
          ? rec.name.trim()
          : `Plugin ${entries.length + 1}`,
      url: safeUrl,
      version: typeof rec.version === 'string' ? rec.version.trim() : undefined,
    });
    if (entries.length >= MAX_SUBSCRIPTION_PLUGINS) break;
  }
  return entries.length > 0 ? entries : null;
}

/**
 * Parses an Open JSON API Manifest (`searchUrl` / `streamUrl` / `lyricUrl` or `endpoints.*`).
 */
export function parseOpenApiManifest(
  raw: string,
  opts?: { sourceUrl?: string; fallbackName?: string }
): MusicSourceManifest | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  const endpoints =
    obj.endpoints && typeof obj.endpoints === 'object'
      ? (obj.endpoints as Record<string, unknown>)
      : undefined;

  const pickStr = (...vals: unknown[]): string | undefined => {
    for (const v of vals) {
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return undefined;
  };

  const searchUrl = pickStr(obj.searchUrl, endpoints?.search);
  const streamUrl = pickStr(obj.streamUrl, endpoints?.stream, endpoints?.mediaUrl);
  const lyricUrl = pickStr(obj.lyricUrl, endpoints?.lyric, endpoints?.lyrics);

  if (!searchUrl && !streamUrl) {
    return null;
  }

  // Validate template URLs structurally by replacing tokens with safe dummy values
  if (searchUrl) {
    const testSearch = resolveTemplateUrl(
      searchUrl,
      { query: 'test', page: 1, limit: 20 },
      opts?.sourceUrl
    );
    if (!testSearch) {
      throw new Error('Manifest searchUrl is invalid or points to a blocked address.');
    }
  }
  if (streamUrl) {
    const testStream = resolveTemplateUrl(
      streamUrl,
      { id: 'test', quality: '320k', platform: 'default' },
      opts?.sourceUrl
    );
    if (!testStream) {
      throw new Error('Manifest streamUrl is invalid or points to a blocked address.');
    }
  }

  let headers: Record<string, string> | undefined;
  if (obj.headers && typeof obj.headers === 'object' && !Array.isArray(obj.headers)) {
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj.headers as Record<string, unknown>)) {
      if (typeof v === 'string') clean[k] = v;
    }
    if (Object.keys(clean).length > 0) headers = clean;
  }

  const searchMethod = obj.searchMethod === 'POST' ? 'POST' : 'GET';

  return {
    name: pickStr(obj.name, obj.platform) || opts?.fallbackName || 'Open Music API',
    version: pickStr(obj.version),
    author: pickStr(obj.author),
    description: pickStr(obj.description),
    searchUrl,
    searchMethod,
    tracksPath: pickStr(obj.tracksPath),
    streamUrl,
    streamField: pickStr(obj.streamField),
    lyricUrl,
    lyricField: pickStr(obj.lyricField),
    headers,
  };
}

// ─── Isolated JS Plugin Sandbox (MusicFree / LX Music / EchoShelf) ────────────

interface AxiosLikeConfig {
  url?: string;
  method?: string;
  headers?: Record<string, string>;
  params?: Record<string, unknown>;
  data?: unknown;
  timeout?: number;
  responseType?: 'json' | 'text' | 'arraybuffer';
}

interface AxiosLikeResponse {
  status: number;
  statusCode: number;
  headers: Record<string, string>;
  data: unknown;
}

function createAxiosShim(sourceUrl?: string) {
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

  const fn = Object.assign(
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

  return fn;
}

interface LxRequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  form?: Record<string, unknown>;
  timeout?: number;
}

type LxRequestHandler = (payload: {
  source: string;
  action: string;
  info: Record<string, unknown>;
}) => Promise<unknown> | unknown;

interface LoadedPluginRuntime {
  format: MusicPluginFormat;
  name: string;
  version?: string;
  author?: string;
  description?: string;
  capabilities: MusicSourceCapabilities;
  supportedPlatforms: string[];
  exported: Record<string, unknown>;
  lxRequestHandler?: LxRequestHandler;
}

function createRequireShim(sourceUrl?: string) {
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

function executeSandboxedPlugin(
  code: string,
  opts?: { sourceUrl?: string; fallbackName?: string }
): LoadedPluginRuntime {
  if (!code || !code.trim()) {
    throw new Error('Plugin script is empty.');
  }
  if (code.length > MAX_PLUGIN_CODE_BYTES) {
    throw new Error('Plugin script exceeds 512 KB size limit.');
  }

  const headerMeta = parseLxMetadata(code);
  const moduleObj: { exports: unknown } = { exports: {} };
  const requireShim = createRequireShim(opts?.sourceUrl);
  const axiosShim = createAxiosShim(opts?.sourceUrl);

  let lxRequestHandler: LxRequestHandler | undefined;
  let lxInitedSources: Record<string, { actions?: string[]; qualitys?: string[] }> = {};
  let lxDetected = false;

  const bufferShim = createBufferShim();

  const lxShim = {
    env: 'desktop',
    version: '2.0.0',
    EVENT_NAMES: {
      request: 'request',
      inited: 'inited',
      updateAlert: 'updateAlert',
    },
    currentScriptInfo: {
      name: headerMeta.name || opts?.fallbackName || 'LX Custom Source',
      description: headerMeta.description || '',
      version: headerMeta.version || '1.0.0',
      author: headerMeta.author || '',
      homepage: headerMeta.homepage || '',
    },
    on(eventName: string, handler: LxRequestHandler) {
      lxDetected = true;
      if (eventName === 'request' && typeof handler === 'function') {
        lxRequestHandler = handler;
      }
    },
    send(eventName: string, data: unknown) {
      lxDetected = true;
      if (eventName === 'inited' && data && typeof data === 'object') {
        const sourcesObj = (data as Record<string, unknown>).sources;
        if (sourcesObj && typeof sourcesObj === 'object') {
          lxInitedSources = sourcesObj as Record<
            string,
            { actions?: string[]; qualitys?: string[] }
          >;
        }
      }
      return Promise.resolve();
    },
    request(
      url: string,
      optionsOrCb: LxRequestOptions | ((err: Error | null, resp: unknown, body: unknown) => void),
      maybeCb?: (err: Error | null, resp: unknown, body: unknown) => void
    ) {
      const options: LxRequestOptions =
        typeof optionsOrCb === 'function' ? {} : (optionsOrCb ?? {});
      const cb = typeof optionsOrCb === 'function' ? optionsOrCb : maybeCb;
      const controller = new AbortController();

      void (async () => {
        try {
          let data: unknown = options.body;
          const headers: Record<string, string> = { ...(options.headers ?? {}) };
          if (options.form && typeof options.form === 'object') {
            const formParams = new URLSearchParams();
            for (const [k, v] of Object.entries(options.form)) {
              if (v !== undefined && v !== null) formParams.set(k, String(v));
            }
            data = formParams.toString();
            headers['Content-Type'] = 'application/x-www-form-urlencoded';
          }
          const resp = await axiosShim.request({
            url,
            method: options.method || 'GET',
            headers,
            data,
            timeout: options.timeout,
          });
          cb?.(
            null,
            {
              statusCode: resp.status,
              statusMessage: resp.status >= 200 && resp.status < 300 ? 'OK' : 'Error',
              headers: resp.headers,
              body: resp.data,
            },
            resp.data
          );
        } catch (err) {
          cb?.(err instanceof Error ? err : new Error(String(err)), null, null);
        }
      })();

      return () => controller.abort();
    },
    utils: {
      buffer: {
        from(input: string | Uint8Array, encoding?: string) {
          if (input instanceof Uint8Array) return input;
          if (encoding === 'base64') return base64ToBytes(String(input));
          if (encoding === 'hex') return hexToBytes(String(input));
          return new TextEncoder().encode(String(input));
        },
        bufToString(buf: Uint8Array, format?: string) {
          if (format === 'base64') return bytesToBase64(buf);
          if (format === 'hex') return bytesToHex(buf);
          return new TextDecoder().decode(buf);
        },
      },
      crypto: {
        md5: (str: string) => md5Hex(String(str)),
        randomBytes: (size: number) => {
          const arr = new Uint8Array(Math.max(0, Math.min(size, 1024)));
          if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
            crypto.getRandomValues(arr);
          }
          return arr;
        },
      },
    },
  };

  const sandboxGlobal: Record<string, unknown> = {
    lx: lxShim,
    Buffer: bufferShim,
    console: {
      log: () => undefined,
      warn: () => undefined,
      error: () => undefined,
    },
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    atob,
    btoa,
    setTimeout,
    clearTimeout,
  };

  // Shadow browser / Tauri / storage globals so third-party scripts cannot access local data or IPC
  const sandboxFactory = new Function(
    'module',
    'exports',
    'require',
    'lx',
    'Buffer',
    'globalThis',
    'global',
    'window',
    'document',
    'localStorage',
    'sessionStorage',
    'indexedDB',
    'fetch',
    'XMLHttpRequest',
    'WebSocket',
    '__TAURI__',
    '__TAURI_INTERNALS__',
    `"use strict";\n${code}`
  );

  sandboxFactory(
    moduleObj,
    moduleObj.exports,
    requireShim,
    lxShim,
    bufferShim,
    sandboxGlobal,
    sandboxGlobal,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined
  );

  const exported =
    moduleObj.exports && typeof moduleObj.exports === 'object'
      ? (moduleObj.exports as Record<string, unknown>)
      : {};

  // Detect flavor & capabilities
  const hasSearchFn = typeof exported.search === 'function';
  const hasGetMediaSource = typeof exported.getMediaSource === 'function';
  const hasGetStreamUrl = typeof exported.getStreamUrl === 'function';
  const hasGetLyric = typeof exported.getLyric === 'function';

  let format: MusicPluginFormat;
  if (lxDetected || lxRequestHandler) {
    format = 'lx';
  } else if (hasGetMediaSource || typeof exported.platform === 'string') {
    format = 'musicfree';
  } else {
    format = 'echoshelf';
  }

  const supportedPlatforms = Object.keys(lxInitedSources);
  const lxActions = new Set<string>();
  for (const cfg of Object.values(lxInitedSources)) {
    if (Array.isArray(cfg?.actions)) {
      for (const a of cfg.actions) lxActions.add(a);
    }
  }

  const capabilities: MusicSourceCapabilities =
    format === 'lx'
      ? {
          search: hasSearchFn || lxActions.has('search'),
          resolveStream: Boolean(lxRequestHandler) && (lxActions.size === 0 || lxActions.has('musicUrl')),
          lyrics: hasGetLyric || lxActions.has('lyric'),
        }
      : {
          search: hasSearchFn,
          resolveStream: hasGetMediaSource || hasGetStreamUrl,
          lyrics: hasGetLyric,
        };

  if (!capabilities.search && !capabilities.resolveStream) {
    throw new Error(
      'Script does not export a recognized MusicFree, LX Music, or EchoShelf music source interface.'
    );
  }

  const pickName =
    (typeof exported.platform === 'string' && exported.platform.trim()) ||
    (typeof exported.name === 'string' && exported.name.trim()) ||
    headerMeta.name ||
    opts?.fallbackName ||
    'Custom JS Music Plugin';

  const version =
    (typeof exported.version === 'string' && exported.version.trim()) || headerMeta.version;
  const author =
    (typeof exported.author === 'string' && exported.author.trim()) || headerMeta.author;
  const description =
    (typeof exported.description === 'string' && exported.description.trim()) ||
    headerMeta.description;

  return {
    format,
    name: pickName,
    version,
    author,
    description,
    capabilities,
    supportedPlatforms,
    exported,
    lxRequestHandler,
  };
}

// Runtime cache keyed by sourceId + code length/hash so we don't re-eval on every search
const runtimeCache = new Map<string, { code: string; runtime: LoadedPluginRuntime }>();

function getOrLoadPluginRuntime(source: MusicSourceConfig): LoadedPluginRuntime {
  if (!source.pluginCode) {
    throw new Error(`Plugin source "${source.name}" has no script code stored.`);
  }
  const cached = runtimeCache.get(source.id);
  if (cached && cached.code === source.pluginCode) {
    return cached.runtime;
  }
  const runtime = executeSandboxedPlugin(source.pluginCode, {
    sourceUrl: source.url,
    fallbackName: source.name,
  });
  runtimeCache.set(source.id, { code: source.pluginCode, runtime });
  return runtime;
}

export function clearPluginRuntimeCache(sourceId?: string): void {
  if (sourceId) runtimeCache.delete(sourceId);
  else runtimeCache.clear();
}

export function inspectJsPlugin(
  code: string,
  opts?: { sourceUrl?: string; fallbackName?: string }
): {
  name: string;
  version?: string;
  author?: string;
  description?: string;
  pluginFormat: MusicPluginFormat;
  supportedPlatforms: string[];
  capabilities: MusicSourceCapabilities;
} {
  const runtime = executeSandboxedPlugin(code, opts);
  return {
    name: runtime.name,
    version: runtime.version,
    author: runtime.author,
    description: runtime.description,
    pluginFormat: runtime.format,
    supportedPlatforms: runtime.supportedPlatforms,
    capabilities: runtime.capabilities,
  };
}

// ─── Single-URL Auto-Detect Importer ──────────────────────────────────────────

export interface SingleUrlImportResult {
  sources: MusicSourceConfig[];
  tracks: MusicTrack[];
}

export async function importSingleUrlSource(input: {
  url?: string;
  rawContent?: string;
  name?: string;
  idGenerator?: () => string;
}): Promise<SingleUrlImportResult> {
  const nextId = input.idGenerator ?? (() => generateId('msrc'));
  let safeUrl: string | undefined;
  let body = (input.rawContent ?? '').trim();

  if (input.url && input.url.trim()) {
    safeUrl = sanitizeRemoteHttpUrl(input.url.trim(), { allowLocal: true });
    if (!safeUrl) {
      throw new Error('Please enter a valid http(s):// source URL.');
    }
    const res = await nativeFetch(safeUrl, { timeoutMs: 20_000 });
    if (!res.ok) {
      throw new Error(`Failed to fetch source URL (HTTP ${res.status}).`);
    }
    body = (await res.text()).trim();
  }

  if (!body) {
    throw new Error('Source content is empty.');
  }

  // Friendly diagnostic when a user pastes a webpage URL (e.g. GitHub blob page) instead of raw JS/JSON
  if (/^<!doctype\s+html|^<html[\s>]/i.test(body)) {
    throw new Error(
      '获取到的内容是 HTML 网页而不是音源脚本或 JSON（如为 GitHub 页面链接，请改为 Raw 原始文件地址）。'
    );
  }

  const now = Date.now();

  // 1. Check if JSON (Subscription Bundle -> Open API Manifest -> Static JSON Playlist)
  if (body.startsWith('{') || body.startsWith('[')) {
    const bundle = parsePluginSubscriptionBundle(body, safeUrl);
    if (bundle) {
      const importedSources: MusicSourceConfig[] = [];
      let firstFailureReason = '';
      const settled = await Promise.allSettled(
        bundle.map(async (entry) => {
          const res = await nativeFetch(entry.url, { timeoutMs: 20_000 });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const code = await res.text();
          const info = inspectJsPlugin(code, {
            sourceUrl: entry.url,
            fallbackName: entry.name,
          });
          const cfg: MusicSourceConfig = {
            id: nextId(),
            name: info.name || entry.name,
            type: 'plugin-js',
            url: entry.url,
            pluginCode: code,
            version: info.version || entry.version,
            author: info.author,
            description: info.description,
            pluginFormat: info.pluginFormat,
            supportedPlatforms: info.supportedPlatforms,
            capabilities: info.capabilities,
            addedAt: now,
            lastSyncedAt: now,
            trackCount: 0,
          };
          return cfg;
        })
      );
      settled.forEach((item, idx) => {
        if (item.status === 'fulfilled') {
          importedSources.push(item.value);
        } else if (!firstFailureReason) {
          const reason = item.reason instanceof Error ? item.reason.message : String(item.reason);
          firstFailureReason = `${bundle[idx].name}: ${reason}`;
        }
      });
      if (importedSources.length === 0) {
        throw new Error(
          firstFailureReason
            ? `Subscription bundle found, but none of its plugins could be loaded (${firstFailureReason}).`
            : 'Subscription bundle found, but none of its plugins could be loaded.'
        );
      }
      return { sources: importedSources, tracks: [] };
    }

    const manifest = parseOpenApiManifest(body, {
      sourceUrl: safeUrl,
      fallbackName: input.name?.trim() || undefined,
    });
    if (manifest) {
      const cfg: MusicSourceConfig = {
        id: nextId(),
        name: input.name?.trim() || manifest.name,
        type: 'api-manifest',
        url: safeUrl,
        manifest,
        version: manifest.version,
        author: manifest.author,
        description: manifest.description,
        capabilities: {
          search: Boolean(manifest.searchUrl),
          resolveStream: Boolean(manifest.streamUrl),
          lyrics: Boolean(manifest.lyricUrl),
        },
        addedAt: now,
        lastSyncedAt: now,
        trackCount: 0,
      };
      return { sources: [cfg], tracks: [] };
    }

    // Fallback: static Open JSON track feed
    const sourceId = nextId();
    const fallbackName = input.name?.trim() || 'Open JSON Source';
    const parsed = parseCustomMusicJson(body, {
      sourceId,
      sourceName: fallbackName,
      feedUrl: safeUrl,
    });
    const finalName = input.name?.trim() || parsed.name || fallbackName;
    const cfg: MusicSourceConfig = {
      id: sourceId,
      name: finalName,
      type: 'custom-json',
      url: safeUrl,
      addedAt: now,
      lastSyncedAt: now,
      trackCount: parsed.tracks.length,
    };
    return { sources: [cfg], tracks: parsed.tracks };
  }

  // 2. Check if M3U / M3U8 playlist
  if (
    body.startsWith('#EXTM3U') ||
    body.startsWith('#EXTINF:') ||
    (safeUrl && /\.m3u8?(\?|#|$)/i.test(safeUrl))
  ) {
    const sourceId = nextId();
    const name = input.name?.trim() || 'M3U Playlist';
    const tracks = parseM3uPlaylist(body, {
      sourceId,
      sourceName: name,
      feedUrl: safeUrl,
    });
    if (tracks.length === 0) {
      throw new Error('No playable streams found in M3U playlist.');
    }
    const cfg: MusicSourceConfig = {
      id: sourceId,
      name,
      type: 'm3u',
      url: safeUrl,
      addedAt: now,
      lastSyncedAt: now,
      trackCount: tracks.length,
    };
    return { sources: [cfg], tracks };
  }

  // 3. Treat as JS Plugin (MusicFree / LX Music / EchoShelf)
  const info = inspectJsPlugin(body, {
    sourceUrl: safeUrl,
    fallbackName: input.name?.trim() || undefined,
  });
  const cfg: MusicSourceConfig = {
    id: nextId(),
    name: input.name?.trim() || info.name,
    type: 'plugin-js',
    url: safeUrl,
    pluginCode: body,
    version: info.version,
    author: info.author,
    description: info.description,
    pluginFormat: info.pluginFormat,
    supportedPlatforms: info.supportedPlatforms,
    capabilities: info.capabilities,
    addedAt: now,
    lastSyncedAt: now,
    trackCount: 0,
  };
  return { sources: [cfg], tracks: [] };
}

// ─── Dynamic Search, On-Demand Stream & Lyric Resolution ──────────────────────

export function isDynamicSearchableSource(src: MusicSourceConfig): boolean {
  if (src.type === 'api-manifest') return Boolean(src.manifest?.searchUrl);
  if (src.type === 'plugin-js') return Boolean(src.capabilities?.search && src.pluginCode);
  return false;
}

export async function searchDynamicSource(
  source: MusicSourceConfig,
  query: string,
  page = 1,
  limit = 25
): Promise<MusicTrack[]> {
  const q = query.trim();
  if (!q) return [];

  if (source.type === 'api-manifest') {
    const manifest = source.manifest;
    if (!manifest?.searchUrl) return [];
    const targetUrl = resolveTemplateUrl(
      manifest.searchUrl,
      { query: q, page, limit },
      source.url
    );
    if (!targetUrl) {
      throw new Error('Invalid search URL in API manifest.');
    }
    const res = await nativeFetch(targetUrl, {
      method: manifest.searchMethod || 'GET',
      headers: manifest.headers,
      timeoutMs: 20_000,
    });
    if (!res.ok) {
      throw new Error(`Search request failed (HTTP ${res.status}).`);
    }
    const json = (await res.json()) as unknown;
    const rawItems = autoExtractTrackList(json, manifest.tracksPath);
    const results: MusicTrack[] = [];
    for (let i = 0; i < rawItems.length; i++) {
      const tr = normalizePluginTrack(rawItems[i], i, {
        sourceId: source.id,
        sourceName: source.name,
        sourceUrl: source.url,
        canResolveStream: Boolean(manifest.streamUrl),
      });
      if (tr) results.push(tr);
    }
    return results;
  }

  if (source.type === 'plugin-js') {
    const runtime = getOrLoadPluginRuntime(source);
    let rawResult: unknown;

    if (typeof runtime.exported.search === 'function') {
      const searchFn = runtime.exported.search as (
        query: string,
        page: number,
        type: string
      ) => Promise<unknown> | unknown;
      rawResult = await withPluginTimeout(
        Promise.resolve(searchFn(q, page, 'music')),
        25_000,
        `Search (${source.name})`
      );
    } else if (runtime.lxRequestHandler && runtime.capabilities.search) {
      const platform = runtime.supportedPlatforms[0] || 'all';
      rawResult = await withPluginTimeout(
        Promise.resolve(
          runtime.lxRequestHandler({
            source: platform,
            action: 'search',
            info: { query: q, page, limit },
          })
        ),
        25_000,
        `Search (${source.name})`
      );
    } else {
      return [];
    }

    const rawItems = autoExtractTrackList(rawResult);
    const results: MusicTrack[] = [];
    for (let i = 0; i < rawItems.length; i++) {
      const tr = normalizePluginTrack(rawItems[i], i, {
        sourceId: source.id,
        sourceName: source.name,
        sourceUrl: source.url,
        canResolveStream: Boolean(runtime.capabilities.resolveStream),
        defaultPlatform: runtime.supportedPlatforms[0],
      });
      if (tr) results.push(tr);
    }
    return results;
  }

  return [];
}

function extractUrlFromResolved(res: unknown, fieldPath?: string): string {
  if (typeof res === 'string') return res.trim();
  if (!res || typeof res !== 'object') return '';
  if (fieldPath) {
    const picked = getByDotPath(res, fieldPath);
    if (typeof picked === 'string' && picked.trim()) return picked.trim();
  }
  const obj = res as Record<string, unknown>;
  const candidates = [
    obj.url,
    obj.streamUrl,
    obj.playUrl,
    obj.src,
    getByDotPath(obj, 'data.url'),
    getByDotPath(obj, 'data.streamUrl'),
    typeof obj.data === 'string' ? obj.data : undefined,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) return c.trim();
  }
  return '';
}

export const MUSIC_QUALITIES: readonly MusicQuality[] = ['standard', 'high', 'lossless'] as const;

export function isMusicQuality(val: unknown): val is MusicQuality {
  return val === 'standard' || val === 'high' || val === 'lossless';
}

export function cycleMusicQuality(current: MusicQuality): MusicQuality {
  if (current === 'standard') return 'high';
  if (current === 'high') return 'lossless';
  return 'standard';
}

export function mapQualityForPluginFormat(
  quality: MusicQuality,
  format: MusicPluginFormat | 'api-manifest'
): string {
  if (format === 'musicfree') {
    if (quality === 'lossless') return 'super';
    if (quality === 'high') return 'high';
    return 'standard';
  }
  if (format === 'lx') {
    if (quality === 'lossless') return 'flac';
    if (quality === 'high') return '320k';
    return '128k';
  }
  // api-manifest & echoshelf
  if (quality === 'lossless') return 'flac';
  if (quality === 'high') return '320k';
  return 'standard';
}

export async function resolveDynamicTrackStream(
  source: MusicSourceConfig,
  track: MusicTrack,
  quality: MusicQuality | string = 'standard'
): Promise<string> {
  if (source.type === 'api-manifest') {
    const manifest = source.manifest;
    if (!manifest?.streamUrl) {
      if (track.streamUrl) return track.streamUrl;
      throw new Error('API manifest has no streamUrl configured.');
    }
    const mappedQuality = isMusicQuality(quality)
      ? mapQualityForPluginFormat(quality, 'api-manifest')
      : quality;
    const rawId =
      track.rawTrack && track.rawTrack.id !== undefined ? String(track.rawTrack.id) : track.id;
    const targetUrl = resolveTemplateUrl(
      manifest.streamUrl,
      {
        id: rawId,
        quality: mappedQuality,
        platform: track.platform || 'default',
        title: track.title,
        artist: track.artist,
      },
      source.url
    );
    if (!targetUrl) {
      throw new Error('Resolved stream endpoint URL is invalid.');
    }

    // If streamUrl already looks like a direct audio file and no streamField is declared, return it directly
    if (!manifest.streamField && AUDIO_EXT_URL_RE.test(targetUrl)) {
      return targetUrl;
    }

    const res = await nativeFetch(targetUrl, {
      method: 'GET',
      headers: manifest.headers,
      timeoutMs: 20_000,
    });
    if (!res.ok) {
      throw new Error(`Stream resolution failed (HTTP ${res.status}).`);
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.startsWith('audio/')) {
      return targetUrl;
    }
    const text = await res.text();
    let extracted = '';
    try {
      const json = JSON.parse(text) as unknown;
      extracted = extractUrlFromResolved(json, manifest.streamField);
    } catch {
      extracted = text.trim();
    }
    const safeAudio = source.url
      ? sanitizeUrlFromFeed(extracted, source.url)
      : sanitizeRemoteHttpUrl(extracted, { allowLocal: true });
    if (!safeAudio) {
      throw new Error('API manifest returned an invalid or unsafe audio stream URL.');
    }
    return safeAudio;
  }

  if (source.type === 'plugin-js') {
    const runtime = getOrLoadPluginRuntime(source);
    const payload = track.rawTrack ?? {
      id: track.id,
      title: track.title,
      name: track.title,
      artist: track.artist,
      singer: track.artist,
      album: track.album,
    };

    let resolved: unknown;
    if (typeof runtime.exported.getMediaSource === 'function') {
      const mappedQuality = isMusicQuality(quality)
        ? mapQualityForPluginFormat(quality, 'musicfree')
        : quality;
      const fn = runtime.exported.getMediaSource as (
        item: Record<string, unknown>,
        q: string
      ) => Promise<unknown> | unknown;
      resolved = await withPluginTimeout(
        Promise.resolve(fn(payload, mappedQuality)),
        25_000,
        `Stream resolution (${source.name})`
      );
    } else if (typeof runtime.exported.getStreamUrl === 'function') {
      const mappedQuality = isMusicQuality(quality)
        ? mapQualityForPluginFormat(quality, 'echoshelf')
        : quality;
      const fn = runtime.exported.getStreamUrl as (
        item: Record<string, unknown>,
        q: string
      ) => Promise<unknown> | unknown;
      resolved = await withPluginTimeout(
        Promise.resolve(fn(payload, mappedQuality)),
        25_000,
        `Stream resolution (${source.name})`
      );
    } else if (runtime.lxRequestHandler) {
      const platform = track.platform || runtime.supportedPlatforms[0] || 'kw';
      const lxQuality = isMusicQuality(quality)
        ? mapQualityForPluginFormat(quality, 'lx')
        : quality;
      resolved = await withPluginTimeout(
        Promise.resolve(
          runtime.lxRequestHandler({
            source: platform,
            action: 'musicUrl',
            info: {
              type: lxQuality,
              musicInfo: payload,
            },
          })
        ),
        25_000,
        `Stream resolution (${source.name})`
      );
    } else {
      throw new Error('Plugin does not support stream URL resolution.');
    }

    const extracted = extractUrlFromResolved(resolved);
    const safeAudio = source.url
      ? sanitizeUrlFromFeed(extracted, source.url)
      : sanitizeRemoteHttpUrl(extracted, { allowLocal: true });
    if (!safeAudio) {
      throw new Error('Plugin returned an empty or unsafe audio stream URL.');
    }
    return safeAudio;
  }

  if (track.streamUrl) return track.streamUrl;
  throw new Error('Track has no playable stream URL.');
}

function extractLrcFromResolved(res: unknown, fieldPath?: string): string | undefined {
  if (typeof res === 'string') return res.trim() || undefined;
  if (!res || typeof res !== 'object') return undefined;
  if (fieldPath) {
    const picked = getByDotPath(res, fieldPath);
    if (typeof picked === 'string' && picked.trim()) return picked.trim();
  }
  const obj = res as Record<string, unknown>;
  const candidates = [
    obj.rawLrc,
    obj.lrc,
    obj.lyric,
    obj.lyrics,
    getByDotPath(obj, 'data.lrc'),
    getByDotPath(obj, 'data.lyric'),
    getByDotPath(obj, 'lrc.lyric'),
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) return c.trim();
  }
  return undefined;
}

export async function resolveDynamicTrackLyric(
  source: MusicSourceConfig,
  track: MusicTrack
): Promise<string | undefined> {
  if (track.lrcContent?.trim()) return track.lrcContent;

  if (source.type === 'api-manifest') {
    const manifest = source.manifest;
    if (!manifest?.lyricUrl) return undefined;
    const rawId =
      track.rawTrack && track.rawTrack.id !== undefined ? String(track.rawTrack.id) : track.id;
    const targetUrl = resolveTemplateUrl(
      manifest.lyricUrl,
      { id: rawId, title: track.title, artist: track.artist, platform: track.platform || 'default' },
      source.url
    );
    if (!targetUrl) return undefined;
    try {
      const res = await nativeFetch(targetUrl, {
        method: 'GET',
        headers: manifest.headers,
        timeoutMs: 15_000,
      });
      if (!res.ok) return undefined;
      const text = await res.text();
      try {
        return extractLrcFromResolved(JSON.parse(text), manifest.lyricField);
      } catch {
        return text.trim() || undefined;
      }
    } catch {
      return undefined;
    }
  }

  if (source.type === 'plugin-js') {
    try {
      const runtime = getOrLoadPluginRuntime(source);
      const payload = track.rawTrack ?? {
        id: track.id,
        title: track.title,
        name: track.title,
        artist: track.artist,
      };
      if (typeof runtime.exported.getLyric === 'function') {
        const fn = runtime.exported.getLyric as (
          item: Record<string, unknown>
        ) => Promise<unknown> | unknown;
        return extractLrcFromResolved(await fn(payload));
      }
      if (runtime.lxRequestHandler && runtime.capabilities.lyrics) {
        const platform = track.platform || runtime.supportedPlatforms[0] || 'kw';
        const res = await runtime.lxRequestHandler({
          source: platform,
          action: 'lyric',
          info: { musicInfo: payload },
        });
        return extractLrcFromResolved(res);
      }
    } catch {
      return undefined;
    }
  }

  return undefined;
}
