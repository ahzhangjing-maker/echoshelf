import { translate } from '../i18n';
import { getRuntimeLocale } from '../i18n/bilingual';
import type {
  MusicPluginFormat,
  MusicQuality,
  MusicSourceCapabilities,
  MusicSourceConfig,
  MusicSourceProbeStatus,
  MusicSourceUpdateInfo,
  MusicTrack,
} from '../types/music';
import { generateId } from '../utils/format';
import { nativeFetch } from '../utils/nativeFetch';
import { sanitizeRemoteHttpUrl, sanitizeUrlFromFeed } from '../utils/remoteUrlSafety';
import { parseCustomMusicJson, parseM3uPlaylist } from './musicSources';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  createBufferShim,
  hexToBytes,
  md5Hex,
  withPluginTimeout,
} from './pluginCryptoShims';
import {
  type ParsedPluginMetadata,
  parseLxMetadata,
  parseOpenApiManifest,
  parsePluginSubscriptionBundle,
  SAMPLE_API_MANIFEST_JSON,
  SAMPLE_PLUGIN_JS,
  type SubscriptionPluginEntry,
} from './pluginManifestParser';
import { createAxiosShim, createRequireShim } from './pluginRuntimeShims';
import {
  autoExtractTrackList,
  getByDotPath,
  normalizePluginTrack,
  resolveTemplateUrl,
} from './pluginTrackNormalizer';

export {
  type ParsedPluginMetadata,
  parseLxMetadata,
  parseOpenApiManifest,
  parsePluginSubscriptionBundle,
  SAMPLE_API_MANIFEST_JSON,
  SAMPLE_PLUGIN_JS,
  type SubscriptionPluginEntry,
};

const MAX_PLUGIN_CODE_BYTES = 512 * 1024;
const AUDIO_EXT_URL_RE = /\.(mp3|m4a|flac|wav|ogg|opus|aac|webm|m3u8)(\?|#|$)/i;
const CSP_EVAL_ERROR_RE =
  /unsafe-eval|trusted-types-eval|content security policy|refused to evaluate a string as javascript|code generation from strings disallowed/i;
const OBFUSCATED_SCRIPT_RE =
  /\b_0x[a-f0-9]{4,}\b|eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*[dr]\s*\)|\\x[0-9a-f]{2}(?:\\x[0-9a-f]{2}){8,}/i;
const CORS_OR_LOAD_FAILED_RE =
  /load failed|failed to fetch|networkerror|network request failed|cors|access-control-allow-origin|err_failed/i;
const TIMEOUT_ERROR_RE = /timeout|timed out|etimedout|timeouterror|请求超时/i;
const HTML_WEBPAGE_ERROR_RE = /<!doctype\s+html|<html[\s>]|html\s*网页|fetched html webpage/i;
const NO_PLATFORM_ERROR_RE = /no usable music platforms|未声明任何可用音乐平台/i;
const MAX_CSP_ERROR_DETAIL_CHARS = 140;

export function isLikelyObfuscatedScript(code?: string): boolean {
  if (!code) return false;
  return OBFUSCATED_SCRIPT_RE.test(code);
}

/**
 * Classifies ambiguous network / sandbox errors (e.g. WKWebView `Load failed`, timeouts,
 * pasted HTML pages, heavily obfuscated scripts, or LX sources with zero platforms) into
 * clear, actionable localized diagnostic messages.
 */
export function diagnoseMusicSourceError(
  err: unknown,
  locale = getRuntimeLocale(),
  codeHint?: string
): string {
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');
  const normalized = rawMessage.replace(/\s+/g, ' ').trim();
  const errName = err && typeof err === 'object' ? String((err as { name?: unknown }).name ?? '') : '';

  if (CSP_EVAL_ERROR_RE.test(normalized)) {
    const detail =
      normalized.length > MAX_CSP_ERROR_DETAIL_CHARS
        ? `${normalized.slice(0, MAX_CSP_ERROR_DETAIL_CHARS)}…`
        : normalized;
    return translate(locale, 'music.pluginCspBlocked', { detail });
  }
  if (HTML_WEBPAGE_ERROR_RE.test(normalized)) {
    return translate(locale, 'music.errHtmlWebpage');
  }
  if (NO_PLATFORM_ERROR_RE.test(normalized)) {
    return translate(locale, 'music.errNoPlatform');
  }
  if (
    isLikelyObfuscatedScript(codeHint) ||
    /混淆|obfuscated/i.test(normalized)
  ) {
    return translate(locale, 'music.errObfuscatedScript');
  }
  if (errName === 'TimeoutError' || TIMEOUT_ERROR_RE.test(normalized)) {
    return translate(locale, 'music.errNetworkTimeout');
  }
  if (CORS_OR_LOAD_FAILED_RE.test(normalized)) {
    const detail = normalized.slice(0, 80) || 'Load failed';
    return translate(locale, 'music.errCorsBlocked', { detail });
  }
  return normalized || 'Plugin execution failed.';
}

export function formatPluginSandboxError(
  err: unknown,
  locale = getRuntimeLocale(),
  codeHint?: string
): Error {
  const diagnosed = diagnoseMusicSourceError(err, locale, codeHint);
  if (err instanceof Error && diagnosed === err.message.replace(/\s+/g, ' ').trim()) {
    return err;
  }
  return new Error(diagnosed);
}

// ─── Isolated JS Plugin Sandbox (MusicFree / LX Music / EchoShelf) ────────────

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
  let lxInitedCalled = false;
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
        lxInitedCalled = true;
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
  try {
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
  } catch (err) {
    throw formatPluginSandboxError(err, undefined, code);
  }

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

  if (
    format === 'lx' &&
    lxInitedCalled &&
    supportedPlatforms.length === 0 &&
    !hasSearchFn &&
    !hasGetMediaSource &&
    !hasGetStreamUrl
  ) {
    throw new Error(translate(getRuntimeLocale(), 'music.errNoPlatform'));
  }

  if (!capabilities.search && !capabilities.resolveStream) {
    if (isLikelyObfuscatedScript(code)) {
      throw new Error(translate(getRuntimeLocale(), 'music.errObfuscatedScript'));
    }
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

export interface SkippedPluginEntry {
  name: string;
  url?: string;
  reason: string;
}

export interface SingleUrlImportResult {
  sources: MusicSourceConfig[];
  tracks: MusicTrack[];
  skipped?: SkippedPluginEntry[];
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
    let res: Response;
    try {
      res = await nativeFetch(safeUrl, { timeoutMs: 20_000 });
    } catch (err) {
      throw new Error(diagnoseMusicSourceError(err));
    }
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
    throw new Error(translate(getRuntimeLocale(), 'music.errHtmlWebpage'));
  }

  const now = Date.now();

  // 1. Check if JSON (Subscription Bundle -> Open API Manifest -> Static JSON Playlist)
  if (body.startsWith('{') || body.startsWith('[')) {
    const bundle = parsePluginSubscriptionBundle(body, safeUrl);
    if (bundle) {
      const importedSources: MusicSourceConfig[] = [];
      const skipped: SkippedPluginEntry[] = [];
      const settled = await Promise.allSettled(
        bundle.map(async (entry) => {
          let res: Response;
          try {
            res = await nativeFetch(entry.url, { timeoutMs: 20_000 });
          } catch (err) {
            throw new Error(diagnoseMusicSourceError(err));
          }
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const code = (await res.text()).trim();
          if (/^<!doctype\s+html|^<html[\s>]/i.test(code)) {
            throw new Error(translate(getRuntimeLocale(), 'music.errHtmlWebpage'));
          }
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
        } else {
          const reason = diagnoseMusicSourceError(item.reason);
          skipped.push({
            name: bundle[idx].name,
            url: bundle[idx].url,
            reason,
          });
        }
      });
      if (importedSources.length === 0) {
        const firstSkip = skipped[0] ? `${skipped[0].name}: ${skipped[0].reason}` : '';
        throw new Error(
          firstSkip
            ? `Subscription bundle found, but all ${skipped.length} plugins failed (${firstSkip}).`
            : 'Subscription bundle found, but none of its plugins could be loaded.'
        );
      }
      return {
        sources: importedSources,
        tracks: [],
        ...(skipped.length > 0 ? { skipped } : {}),
      };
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

export function isResolveOnlyDynamicSource(src: MusicSourceConfig): boolean {
  if (src.type !== 'plugin-js' && src.type !== 'api-manifest') return false;
  return Boolean(src.capabilities?.resolveStream && !isDynamicSearchableSource(src));
}

/**
 * Public song metadata search (Apple iTunes public catalog) used automatically when the user
 * imports a resolve-only LX `.js` source so dropping 1 `.js` file lets them search Chinese/global
 * songs and resolve playback streams immediately via their own imported LX script.
 */
export async function searchPublicMusicCatalog(
  query: string,
  resolverSource: MusicSourceConfig,
  limit = 20
): Promise<MusicTrack[]> {
  const q = query.trim();
  if (!q) return [];
  const safeLimit = Math.max(1, Math.min(50, limit));
  const endpoint = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&country=cn&limit=${safeLimit}`;

  let res: Response;
  try {
    res = await nativeFetch(endpoint, { timeoutMs: 15_000 });
  } catch (err) {
    throw new Error(diagnoseMusicSourceError(err));
  }
  if (!res.ok) {
    throw new Error(`Public catalog search failed (HTTP ${res.status}).`);
  }

  const json = (await res.json()) as {
    results?: Array<{
      trackId?: number;
      trackName?: string;
      artistName?: string;
      collectionName?: string;
      trackTimeMillis?: number;
      artworkUrl100?: string;
    }>;
  };

  const rows = Array.isArray(json?.results) ? json.results : [];
  const defaultPlatform = resolverSource.supportedPlatforms?.[0] || 'kw';
  const tracks: MusicTrack[] = [];

  for (let i = 0; i < rows.length; i++) {
    const item = rows[i];
    const title = (item.trackName || '').trim();
    if (!title) continue;
    const artist = (item.artistName || 'Unknown Artist').trim();
    const album = (item.collectionName || '').trim() || undefined;
    const durationSec =
      typeof item.trackTimeMillis === 'number' && item.trackTimeMillis > 0
        ? Math.round(item.trackTimeMillis / 1000)
        : undefined;
    const rawId = item.trackId !== undefined ? String(item.trackId) : `pub_${i}`;
    const coverUrl = item.artworkUrl100
      ? item.artworkUrl100.replace('100x100bb', '300x300bb')
      : undefined;

    tracks.push({
      id: `${resolverSource.id}_pub_${rawId}`,
      title,
      artist,
      album,
      durationSec,
      streamUrl: '',
      coverUrl,
      sourceId: resolverSource.id,
      sourceName: resolverSource.name,
      platform: defaultPlatform,
      lazyResolve: true,
      rawTrack: {
        id: rawId,
        songmid: rawId,
        hash: rawId,
        name: title,
        title,
        singer: artist,
        artist,
        albumName: album ?? '',
        interval: durationSec
          ? `${String(Math.floor(durationSec / 60)).padStart(2, '0')}:${String(durationSec % 60).padStart(2, '0')}`
          : '',
      },
    });
  }

  return tracks;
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
export const MAX_AUTO_FALLBACK_SOURCES = 3;
export const MAX_HOT_RERESOLVE_ATTEMPTS = 2;

/** Returns a source's declared platforms ordered by user `platformPriority`. */
export function getOrderedSourcePlatforms(source: MusicSourceConfig): string[] {
  const raw = (source.supportedPlatforms ?? []).map((p) => p.trim().toLowerCase()).filter(Boolean);
  if (raw.length === 0) return [];
  const unique = Array.from(new Set(raw));
  const priority = (source.platformPriority ?? []).map((p) => p.trim().toLowerCase());
  if (priority.length === 0) return unique;
  const rank = new Map(priority.map((p, idx) => [p, idx]));
  return unique.sort((a, b) => (rank.get(a) ?? 999) - (rank.get(b) ?? 999));
}

/** Returns only user-enabled platforms in priority order. */
export function getEnabledSourcePlatforms(source: MusicSourceConfig): string[] {
  const ordered = getOrderedSourcePlatforms(source);
  const disabled = new Set((source.disabledPlatforms ?? []).map((p) => p.trim().toLowerCase()));
  return ordered.filter((p) => !disabled.has(p));
}

/** Toggles a single platform ON/OFF on a music source config without mutating input. */
export function toggleSourcePlatform(
  source: MusicSourceConfig,
  platform: string
): MusicSourceConfig {
  const code = platform.trim().toLowerCase();
  if (!code) return source;
  const prev = new Set((source.disabledPlatforms ?? []).map((p) => p.trim().toLowerCase()));
  if (prev.has(code)) prev.delete(code);
  else prev.add(code);
  const nextDisabled = Array.from(prev);
  return {
    ...source,
    disabledPlatforms: nextDisabled.length > 0 ? nextDisabled : undefined,
  };
}

/** Promotes a platform to #1 priority on a music source config (and ensures it is enabled). */
export function promoteSourcePlatform(
  source: MusicSourceConfig,
  platform: string
): MusicSourceConfig {
  const code = platform.trim().toLowerCase();
  const ordered = getOrderedSourcePlatforms(source);
  if (!code || !ordered.includes(code)) return source;
  const nextPriority = [code, ...ordered.filter((p) => p !== code)];
  const nextDisabled = (source.disabledPlatforms ?? [])
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p !== code);
  return {
    ...source,
    platformPriority: nextPriority,
    disabledPlatforms: nextDisabled.length > 0 ? nextDisabled : undefined,
  };
}

export function isMusicQuality(val: unknown): val is MusicQuality {
  return val === 'standard' || val === 'high' || val === 'lossless';
}

export function cycleMusicQuality(current: MusicQuality): MusicQuality {
  if (current === 'standard') return 'high';
  if (current === 'high') return 'lossless';
  return 'standard';
}

/**
 * Returns the ordered quality downgrade chain starting at `requested`:
 * `lossless -> high -> standard`, `high -> standard`, `standard`.
 */
export function getQualityFallbackChain(requested: MusicQuality): MusicQuality[] {
  if (requested === 'lossless') return ['lossless', 'high', 'standard'];
  if (requested === 'high') return ['high', 'standard'];
  return ['standard'];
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

export interface ResolveStreamOptions {
  /** Automatically downgrade lossless -> high -> standard when higher quality fails (default: true). */
  allowDowngrade?: boolean;
  /** Invoked when a lower quality tier succeeded after the requested tier failed. */
  onDowngrade?: (from: MusicQuality, to: MusicQuality) => void;
}

const NON_RETRYABLE_QUALITY_ERROR_RE =
  /does not support stream url resolution|has no streamurl configured|resolved stream endpoint url is invalid|内容安全策略|content security policy|unsafe-eval/i;

async function resolveDynamicTrackStreamOnce(
  source: MusicSourceConfig,
  track: MusicTrack,
  quality: MusicQuality | string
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

export async function resolveDynamicTrackStream(
  source: MusicSourceConfig,
  track: MusicTrack,
  quality: MusicQuality | string = 'standard',
  opts?: ResolveStreamOptions
): Promise<string> {
  const allowDowngrade = opts?.allowDowngrade !== false;
  const isDynamic = source.type === 'plugin-js' || source.type === 'api-manifest';

  if (!isDynamic || !allowDowngrade || !isMusicQuality(quality)) {
    return resolveDynamicTrackStreamOnce(source, track, quality);
  }

  // Respect per-platform toggles & priority for multi-platform LX sources:
  // cascade "same platform quality downgrade -> next enabled platform".
  const declaredPlatforms = getOrderedSourcePlatforms(source);
  const enabledPlatforms = getEnabledSourcePlatforms(source);
  if (source.type === 'plugin-js' && declaredPlatforms.length > 0 && enabledPlatforms.length === 0) {
    throw new Error(translate(getRuntimeLocale(), 'music.errNoPlatform'));
  }

  const platformAttempts: Array<string | undefined> =
    source.type === 'plugin-js' && enabledPlatforms.length > 0
      ? (() => {
          const pref = track.platform?.trim().toLowerCase();
          if (pref && enabledPlatforms.includes(pref)) {
            return [pref, ...enabledPlatforms.filter((p) => p !== pref)];
          }
          return enabledPlatforms;
        })()
      : [track.platform];

  const chain = getQualityFallbackChain(quality);
  let lastErr: unknown = null;

  for (const plat of platformAttempts) {
    const attemptTrack = plat && plat !== track.platform ? { ...track, platform: plat } : track;
    for (const tier of chain) {
      try {
        const resolvedUrl = await resolveDynamicTrackStreamOnce(source, attemptTrack, tier);
        if (tier !== quality) {
          opts?.onDowngrade?.(quality, tier);
        }
        return resolvedUrl;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err ?? '');
        if (NON_RETRYABLE_QUALITY_ERROR_RE.test(msg)) {
          throw err;
        }
      }
    }
  }

  if (lastErr instanceof Error) {
    throw lastErr;
  }
  throw new Error(String(lastErr || 'Stream resolution failed across all quality levels.'));
}

// ─── Track Similarity & Automatic Fallback Source Resolution ─────────────────

const EDITION_SUFFIX_RE =
  /[([（【](?:live|remix|dj|伴奏|纯音乐|instrumental|feat\.?[^)\]）】]*|ft\.?[^)\]）】]*|ver\.?[^)\]）】]*|版)[)\]）】]/gi;
const MATCH_PUNCT_RE = /[\s\-_·.,，。!?！？'"“”‘’/\\|&:：;；()（）[\]【】]+/g;

export function normalizeTrackMatchKey(value: string): string {
  return value
    .normalize('NFKC')
    .replace(EDITION_SUFFIX_RE, ' ')
    .replace(MATCH_PUNCT_RE, '')
    .toLowerCase()
    .trim();
}

function diceSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) {
    return a.includes(b) || b.includes(a) ? 0.75 : 0;
  }
  const bigrams = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) ?? 0) + 1);
  }
  let overlap = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const count = bigrams.get(bg) ?? 0;
    if (count > 0) {
      overlap += 1;
      bigrams.set(bg, count - 1);
    }
  }
  return (2 * overlap) / (a.length - 1 + (b.length - 1));
}

const UNKNOWN_ARTIST_RE = /^(unknown|unknown artist|未知|未知歌手|群星|various artists)$/i;

/**
 * Scores similarity between a target track and a search candidate in `[0, 1]`.
 * Title accounts for 65% and artist accounts for 35%.
 */
export function scoreTrackMatchSimilarity(
  target: Pick<MusicTrack, 'title' | 'artist'>,
  candidate: Pick<MusicTrack, 'title' | 'artist'>
): number {
  const tTitle = normalizeTrackMatchKey(target.title);
  const cTitle = normalizeTrackMatchKey(candidate.title);
  if (!tTitle || !cTitle) return 0;

  let titleScore: number;
  if (tTitle === cTitle) {
    titleScore = 1;
  } else if (cTitle.includes(tTitle) || tTitle.includes(cTitle)) {
    const ratio = Math.min(tTitle.length, cTitle.length) / Math.max(tTitle.length, cTitle.length);
    titleScore = 0.72 + ratio * 0.25;
  } else {
    titleScore = diceSimilarity(tTitle, cTitle);
  }

  const rawTargetArtist = target.artist.trim();
  const tArtist = normalizeTrackMatchKey(rawTargetArtist);
  const cArtist = normalizeTrackMatchKey(candidate.artist);

  let artistScore: number;
  if (!tArtist || UNKNOWN_ARTIST_RE.test(rawTargetArtist)) {
    artistScore = 0.6;
  } else if (!cArtist) {
    artistScore = 0.25;
  } else if (tArtist === cArtist || cArtist.includes(tArtist) || tArtist.includes(cArtist)) {
    artistScore = 1;
  } else {
    artistScore = diceSimilarity(tArtist, cArtist);
  }

  return Number((titleScore * 0.65 + artistScore * 0.35).toFixed(4));
}

export interface AutoFallbackResolveHit {
  streamUrl: string;
  source: MusicSourceConfig;
  matchedTrack: MusicTrack;
  similarity: number;
  downgradedTo?: MusicQuality;
}

export interface AutoFallbackResolveOutcome {
  hit: AutoFallbackResolveHit | null;
  attemptedSourceIds: string[];
}

export async function findFallbackTrackStream(params: {
  track: MusicTrack;
  sources: MusicSourceConfig[];
  quality: MusicQuality;
  failedSourceIds: Set<string>;
  maxAttempts?: number;
  minSimilarity?: number;
}): Promise<AutoFallbackResolveOutcome> {
  const {
    track,
    sources,
    quality,
    failedSourceIds,
    maxAttempts = MAX_AUTO_FALLBACK_SOURCES,
    minSimilarity = 0.55,
  } = params;

  const cap = Math.max(0, maxAttempts);
  if (cap === 0) return { hit: null, attemptedSourceIds: [] };

  const hasEnabledPlatform = (src: MusicSourceConfig) => {
    const declared = getOrderedSourcePlatforms(src);
    return declared.length === 0 || getEnabledSourcePlatforms(src).length > 0;
  };
  const searchableCandidates = sources.filter(
    (src) =>
      !failedSourceIds.has(src.id) &&
      hasEnabledPlatform(src) &&
      isDynamicSearchableSource(src) &&
      Boolean(src.capabilities?.resolveStream)
  );
  const resolveOnlyCandidates = sources.filter(
    (src) =>
      !failedSourceIds.has(src.id) &&
      hasEnabledPlatform(src) &&
      isResolveOnlyDynamicSource(src)
  );
  const candidates = [...searchableCandidates, ...resolveOnlyCandidates].slice(0, cap);

  if (candidates.length === 0) {
    return { hit: null, attemptedSourceIds: [] };
  }

  const artistClean = UNKNOWN_ARTIST_RE.test(track.artist.trim()) ? '' : track.artist.trim();
  const query = `${track.title.trim()} ${artistClean}`.trim();
  if (!query) return { hit: null, attemptedSourceIds: [] };

  const attemptedSourceIds: string[] = [];

  for (const candidateSource of candidates) {
    attemptedSourceIds.push(candidateSource.id);
    failedSourceIds.add(candidateSource.id);

    try {
      let bestTrack: MusicTrack | null = null;
      let bestScore = 1;

      if (isDynamicSearchableSource(candidateSource)) {
        const results = await searchDynamicSource(candidateSource, query, 1, 8);
        if (results.length === 0) continue;

        bestScore = -1;
        for (const cand of results) {
          const score = scoreTrackMatchSimilarity(track, cand);
          if (score > bestScore) {
            bestScore = score;
            bestTrack = cand;
          }
        }
        if (!bestTrack || bestScore < minSimilarity) continue;
      } else {
        // Resolve-only LX source: directly pass track metadata with an enabled platform in priority order
        const enabledPlats = getEnabledSourcePlatforms(candidateSource);
        const prefPlat = track.platform?.trim().toLowerCase();
        const targetPlatform =
          (prefPlat && enabledPlats.includes(prefPlat) && prefPlat) ||
          enabledPlats[0] ||
          track.platform ||
          'kw';
        bestTrack = {
          ...track,
          sourceId: candidateSource.id,
          sourceName: candidateSource.name,
          platform: targetPlatform,
          lazyResolve: true,
        };
      }

      let downgradedTo: MusicQuality | undefined;
      const streamUrl = await resolveDynamicTrackStream(candidateSource, bestTrack, quality, {
        allowDowngrade: true,
        onDowngrade: (_from, to) => {
          downgradedTo = to;
        },
      });

      return {
        hit: {
          streamUrl,
          source: candidateSource,
          matchedTrack: bestTrack,
          similarity: bestScore,
          downgradedTo,
        },
        attemptedSourceIds,
      };
    } catch {
      // Try next prioritized candidate source
    }
  }

  return { hit: null, attemptedSourceIds };
}

// ─── Plugin Version Comparison, Update Checking & Live Resolution Probe ──────

/**
 * Compares two version strings (`current` vs `latest`).
 * Returns `1` when `latest` is newer, `-1` when older, `0` when equal.
 */
export function comparePluginVersions(current?: string, latest?: string): number {
  const clean = (v?: string) => (v || '').trim().replace(/^v/i, '');
  const a = clean(current);
  const b = clean(latest);
  if (a === b) return 0;
  if (!a && b) return 1;
  if (a && !b) return -1;

  const pa = a.split(/[.\-+_]/).map((p) => (/^\d+$/.test(p) ? Number(p) : p.toLowerCase()));
  const pb = b.split(/[.\-+_]/).map((p) => (/^\d+$/.test(p) ? Number(p) : p.toLowerCase()));
  const maxLen = Math.max(pa.length, pb.length);

  for (let i = 0; i < maxLen; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va === vb) continue;
    if (typeof va === 'number' && typeof vb === 'number') {
      return vb > va ? 1 : -1;
    }
    return String(vb).localeCompare(String(va)) > 0 ? 1 : -1;
  }
  return 0;
}

/**
 * Fetches the remote JS/API music source URL, parses its `@version` metadata,
 * and compares it with the locally cached version.
 */
export async function checkMusicSourceUpdate(
  source: MusicSourceConfig
): Promise<MusicSourceUpdateInfo> {
  if (!source.url) {
    throw new Error('This music source has no remote URL to check for updates.');
  }
  const refreshed = await importSingleUrlSource({
    url: source.url,
    name: source.name,
    idGenerator: () => source.id,
  });
  const latestSource =
    refreshed.sources.find((s) => s.name === source.name) ?? refreshed.sources[0];
  if (!latestSource) {
    throw new Error('Remote URL did not return a valid music source.');
  }

  const currentVersion = (source.version || '').trim();
  const latestVersion = (latestSource.version || '').trim();
  const cmp = comparePluginVersions(currentVersion, latestVersion);
  const codeChanged =
    !currentVersion &&
    !latestVersion &&
    Boolean(
      (latestSource.pluginCode && latestSource.pluginCode !== source.pluginCode) ||
        (latestSource.manifest &&
          JSON.stringify(latestSource.manifest) !== JSON.stringify(source.manifest))
    );
  const hasUpdate = cmp > 0 || codeChanged;

  return {
    sourceId: source.id,
    currentVersion: currentVersion || '-',
    latestVersion: latestVersion || (codeChanged ? 'updated' : currentVersion || '-'),
    hasUpdate,
    updatedSource: {
      ...latestSource,
      id: source.id,
      addedAt: source.addedAt,
      lastSyncedAt: Date.now(),
    },
    checkedAt: Date.now(),
  };
}

/**
 * Runs a two-stage live probe on a music source distinguishing:
 * 1) Script/endpoint URL reachability (`urlReachable`), and
 * 2) End-to-end live search + audio stream resolution (`resolveStatus`).
 */
export async function probeMusicSourceLive(
  source: MusicSourceConfig,
  sampleQuery = '晴天'
): Promise<MusicSourceProbeStatus> {
  let urlReachable: boolean | undefined;
  let urlLatencyMs: number | undefined;

  if (source.url) {
    const t0 = Date.now();
    try {
      const res = await nativeFetch(source.url, { method: 'GET', timeoutMs: 6000 });
      urlReachable = res.ok;
      urlLatencyMs = Date.now() - t0;
    } catch {
      urlReachable = false;
      urlLatencyMs = Date.now() - t0;
    }
  }

  if (source.type !== 'plugin-js' && source.type !== 'api-manifest') {
    return {
      urlReachable,
      urlLatencyMs,
      resolveStatus: urlReachable === false ? 'fail' : 'ok',
      probedAt: Date.now(),
    };
  }

  const r0 = Date.now();
  try {
    if (isDynamicSearchableSource(source)) {
      const tracks = await searchDynamicSource(source, sampleQuery, 1, 3);
      if (tracks.length === 0) {
        return {
          urlReachable,
          urlLatencyMs,
          resolveStatus: 'fail',
          resolveLatencyMs: Date.now() - r0,
          resolveDetail: 'Search returned 0 results',
          probedAt: Date.now(),
        };
      }
      if (!source.capabilities?.resolveStream) {
        return {
          urlReachable,
          urlLatencyMs,
          resolveStatus: 'search-only',
          resolveLatencyMs: Date.now() - r0,
          resolveDetail: `Search OK (${tracks.length} hits)`,
          probedAt: Date.now(),
        };
      }
      const streamUrl = await resolveDynamicTrackStream(source, tracks[0], 'standard', {
        allowDowngrade: true,
      });
      return {
        urlReachable,
        urlLatencyMs,
        resolveStatus: streamUrl ? 'ok' : 'fail',
        resolveLatencyMs: Date.now() - r0,
        resolveDetail: `${tracks[0].title} -> OK`,
        probedAt: Date.now(),
      };
    }

    if (source.capabilities?.resolveStream) {
      const probeTrack: MusicTrack = {
        id: 'probe_track',
        title: sampleQuery,
        artist: '周杰伦',
        streamUrl: '',
        sourceId: source.id,
        sourceName: source.name,
        platform: source.supportedPlatforms?.[0],
        rawTrack: {
          id: '0',
          songmid: '0',
          hash: '0',
          name: sampleQuery,
          title: sampleQuery,
          singer: '周杰伦',
          artist: '周杰伦',
        },
        lazyResolve: true,
      };
      const streamUrl = await resolveDynamicTrackStream(source, probeTrack, 'standard', {
        allowDowngrade: true,
      });
      return {
        urlReachable,
        urlLatencyMs,
        resolveStatus: streamUrl ? 'ok' : 'fail',
        resolveLatencyMs: Date.now() - r0,
        resolveDetail: 'Direct stream resolve OK',
        probedAt: Date.now(),
      };
    }

    return {
      urlReachable,
      urlLatencyMs,
      resolveStatus: 'fail',
      resolveLatencyMs: Date.now() - r0,
      resolveDetail: 'No search or resolveStream capability',
      probedAt: Date.now(),
    };
  } catch (err) {
    return {
      urlReachable,
      urlLatencyMs,
      resolveStatus: 'fail',
      resolveLatencyMs: Date.now() - r0,
      resolveDetail: err instanceof Error ? err.message.slice(0, 100) : String(err),
      probedAt: Date.now(),
    };
  }
}

/**
 * Sorts music sources based on live probe outcomes:
 * fastest `ok` sources first (ascending latency), then `search-only`, then unprobed,
 * and `fail` sources pushed to the bottom.
 */
export function sortSourcesByProbeResults(
  sources: MusicSourceConfig[],
  probeMap: Record<string, MusicSourceProbeStatus>
): MusicSourceConfig[] {
  const rankOf = (src: MusicSourceConfig): [number, number] => {
    const p = probeMap[src.id];
    if (!p || !p.resolveStatus || p.resolveStatus === 'idle' || p.resolveStatus === 'probing') {
      return [2, 0];
    }
    const latency = p.resolveLatencyMs ?? p.urlLatencyMs ?? 99_999;
    if (p.resolveStatus === 'ok') return [0, latency];
    if (p.resolveStatus === 'search-only') return [1, latency];
    return [3, latency];
  };

  return sources
    .map((src, idx) => ({ src, idx, rank: rankOf(src) }))
    .sort((a, b) => {
      if (a.rank[0] !== b.rank[0]) return a.rank[0] - b.rank[0];
      if (a.rank[1] !== b.rank[1]) return a.rank[1] - b.rank[1];
      return a.idx - b.idx;
    })
    .map((item) => item.src);
}

/** Concurrently probes all dynamic music sources and reports per-source progress. */
export async function probeAllMusicSourcesConcurrent(
  sources: MusicSourceConfig[],
  onProgress?: (sourceId: string, status: MusicSourceProbeStatus) => void
): Promise<Record<string, MusicSourceProbeStatus>> {
  const dynamic = sources.filter((s) => s.type === 'plugin-js' || s.type === 'api-manifest');
  const results: Record<string, MusicSourceProbeStatus> = {};
  await Promise.allSettled(
    dynamic.map(async (src) => {
      const status = await probeMusicSourceLive(src);
      results[src.id] = status;
      onProgress?.(src.id, status);
    })
  );
  return results;
}

// ─── Multi-Source Aggregated Search Deduplication & Filtering ────────────────

export interface DeduplicatedTrackGroup {
  key: string;
  primary: MusicTrack;
  alternatives: MusicTrack[];
  sourceNames: string[];
  platforms: string[];
}

export function formatMusicPlatformLabel(platform?: string): string {
  const code = (platform || '').trim().toLowerCase();
  if (!code) return '';
  return code.toUpperCase();
}

/**
 * Groups and deduplicates aggregated search tracks across multiple music sources
 * using normalized `title + artist`. Higher-priority sources (earlier in
 * `preferredSourceOrder`) win as the primary displayed track while alternatives
 * are retained for badge display and fallback awareness.
 */
export function deduplicateSearchTracks(
  tracks: MusicTrack[],
  preferredSourceOrder: string[] = []
): DeduplicatedTrackGroup[] {
  const rankMap = new Map<string, number>();
  preferredSourceOrder.forEach((id, idx) => {
    rankMap.set(id, idx);
  });
  const getPriorityRank = (sourceId: string) => rankMap.get(sourceId) ?? Number.MAX_SAFE_INTEGER;

  const groups: DeduplicatedTrackGroup[] = [];
  const byKey = new Map<string, DeduplicatedTrackGroup>();

  for (const track of tracks) {
    const titleKey = normalizeTrackMatchKey(track.title);
    const artistKey = normalizeTrackMatchKey(track.artist);
    const key = titleKey ? `${titleKey}::${artistKey}` : track.id;
    const existing = byKey.get(key);

    if (!existing) {
      const group: DeduplicatedTrackGroup = {
        key,
        primary: track,
        alternatives: [],
        sourceNames: track.sourceName ? [track.sourceName] : [],
        platforms: track.platform ? [track.platform.toLowerCase()] : [],
      };
      byKey.set(key, group);
      groups.push(group);
      continue;
    }

    if (getPriorityRank(track.sourceId) < getPriorityRank(existing.primary.sourceId)) {
      existing.alternatives.push(existing.primary);
      existing.primary = track;
    } else {
      existing.alternatives.push(track);
    }

    if (track.sourceName && !existing.sourceNames.includes(track.sourceName)) {
      existing.sourceNames.push(track.sourceName);
    }
    const plat = track.platform?.toLowerCase();
    if (plat && !existing.platforms.includes(plat)) {
      existing.platforms.push(plat);
    }
  }

  return groups;
}

export function filterOnlineSearchTracks(
  tracks: MusicTrack[],
  filter: { sourceId?: string; platform?: string }
): MusicTrack[] {
  return tracks.filter((tr) => {
    if (filter.sourceId && tr.sourceId !== filter.sourceId) return false;
    if (filter.platform && (tr.platform || '').toLowerCase() !== filter.platform.toLowerCase()) {
      return false;
    }
    return true;
  });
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
