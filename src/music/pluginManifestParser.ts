import type { MusicSourceManifest } from '../types/music';
import {
  sanitizeRemoteHttpUrl,
  sanitizeUrlFromFeed,
} from '../utils/remoteUrlSafety';
import { resolveTemplateUrl } from './pluginTrackNormalizer';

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

const MAX_SUBSCRIPTION_PLUGINS = 10;
const HTTP_SCHEME_RE = /^https?:\/\//i;
const LX_META_LINE_RE = /@(name|description|version|author|homepage)\s+(.+)/gi;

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
