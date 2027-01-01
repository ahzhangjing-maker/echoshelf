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
import { createNativeOpenAdapter } from './adapters/openMusicAdapters';
import {
  type EchoAlbum,
  type EchoArtist,
  type EchoPlaylist,
  echoSongToMusicTrack,
  musicTrackToEchoSong,
} from './core/MusicTypes';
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
import {
  diagnoseMusicSourceError,
  formatPluginSandboxError,
  isLikelyObfuscatedScript,
} from './pluginDiagnostics';
import {
  checkPluginSize,
  computeSha256Hex,
  DEFAULT_PLUGIN_MAX_SIZE_BYTES,
  DEFAULT_PLUGIN_WARN_SIZE_BYTES,
  formatPluginSize,
  getPluginSecurityPolicy,
  getUtf8ByteLength,
  PLUGIN_SIZE_PRESET_MB,
  type PluginIsolationMode,
  type PluginSecurityPolicy,
  type PluginSizeWarning,
  resetPluginSecurityPolicy,
  savePluginSecurityPolicy,
  verifyPluginInWorkerSandbox,
  verifyPluginSha256Sync,
} from './pluginSecurity';

export {
  checkPluginSize,
  computeSha256Hex,
  DEFAULT_PLUGIN_MAX_SIZE_BYTES,
  DEFAULT_PLUGIN_WARN_SIZE_BYTES,
  diagnoseMusicSourceError,
  formatPluginSandboxError,
  formatPluginSize,
  getPluginSecurityPolicy,
  getUtf8ByteLength,
  isLikelyObfuscatedScript,
  type ParsedPluginMetadata,
  parseLxMetadata,
  parseOpenApiManifest,
  parsePluginSubscriptionBundle,
  PLUGIN_SIZE_PRESET_MB,
  type PluginIsolationMode,
  type PluginSecurityPolicy,
  type PluginSizeWarning,
  resetPluginSecurityPolicy,
  SAMPLE_API_MANIFEST_JSON,
  SAMPLE_PLUGIN_JS,
  savePluginSecurityPolicy,
  type SubscriptionPluginEntry,
};
const AUDIO_EXT_URL_RE = /\.(mp3|m4a|flac|wav|ogg|opus|aac|webm|m3u8)(\?|#|$)/i;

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
  sha256: string;
  sizeBytes: number;
  sizeWarning?: PluginSizeWarning;
}

function executeSandboxedPlugin(
  code: string,
  opts?: {
    sourceUrl?: string;
    fallbackName?: string;
    maxSizeBytes?: number;
    warnSizeBytes?: number;
    expectedSha256?: string;
  }
): LoadedPluginRuntime {
  if (!code || !code.trim()) {
    throw new Error('插件脚本内容为空。');
  }

  const sizeBytes = getUtf8ByteLength(code);
  const sizeCheck = checkPluginSize(sizeBytes, 'decoded', {
    policy: {
      ...(opts?.maxSizeBytes !== undefined ? { maxSizeBytes: opts.maxSizeBytes } : {}),
      ...(opts?.warnSizeBytes !== undefined ? { warnSizeBytes: opts.warnSizeBytes } : {}),
    },
    sourceName: opts?.fallbackName,
  });
  if (!sizeCheck.ok) {
    throw new Error(sizeCheck.errorMessage || 'Plugin script exceeds configured size limit.');
  }

  const integrity = verifyPluginSha256Sync(code, opts?.expectedSha256);
  if (!integrity.valid) {
    throw new Error(
      `Plugin SHA-256 integrity verification failed for "${opts?.fallbackName || 'plugin'}".`
    );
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
      'self',
      'window',
      'document',
      'localStorage',
      'sessionStorage',
      'indexedDB',
      'caches',
      'fetch',
      'XMLHttpRequest',
      'WebSocket',
      'importScripts',
      'navigator',
      'location',
      '__TAURI__',
      '__TAURI_INTERNALS__',
      'Capacitor',
      'process',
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
  const hasGetAlbumInfo = typeof exported.getAlbumInfo === 'function';
  const hasGetArtistWorks = typeof exported.getArtistWorks === 'function';
  const hasGetPlaylistInfo =
    typeof exported.getMusicSheetInfo === 'function' ||
    typeof exported.importMusicSheet === 'function';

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
          album: hasGetAlbumInfo || undefined,
          artist: hasGetArtistWorks || undefined,
          playlist: hasGetPlaylistInfo || undefined,
        }
      : {
          search: hasSearchFn,
          resolveStream: hasGetMediaSource || hasGetStreamUrl,
          lyrics: hasGetLyric,
          album: hasGetAlbumInfo || undefined,
          artist: hasGetArtistWorks || undefined,
          playlist: hasGetPlaylistInfo || undefined,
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
    sha256: integrity.sha256,
    sizeBytes,
    sizeWarning: sizeCheck.warning
      ? { ...sizeCheck.warning, sourceName: pickName }
      : undefined,
  };
}

// Runtime cache keyed by sourceId + code + sha256 so we don't re-eval on every search
const runtimeCache = new Map<string, { code: string; sha256?: string; runtime: LoadedPluginRuntime }>();

function getOrLoadPluginRuntime(source: MusicSourceConfig): LoadedPluginRuntime {
  if (!source.pluginCode) {
    throw new Error(`Plugin source "${source.name}" has no script code stored.`);
  }
  const cached = runtimeCache.get(source.id);
  if (cached && cached.code === source.pluginCode && cached.sha256 === source.pluginSha256) {
    return cached.runtime;
  }
  const runtime = executeSandboxedPlugin(source.pluginCode, {
    sourceUrl: source.url,
    fallbackName: source.name,
    expectedSha256: source.pluginSha256,
  });
  runtimeCache.set(source.id, { code: source.pluginCode, sha256: source.pluginSha256, runtime });
  return runtime;
}

export function clearPluginRuntimeCache(sourceId?: string): void {
  if (sourceId) runtimeCache.delete(sourceId);
  else runtimeCache.clear();
}

export function inspectJsPlugin(
  code: string,
  opts?: {
    sourceUrl?: string;
    fallbackName?: string;
    maxSizeBytes?: number;
    warnSizeBytes?: number;
    expectedSha256?: string;
  }
): {
  name: string;
  version?: string;
  author?: string;
  description?: string;
  pluginFormat: MusicPluginFormat;
  supportedPlatforms: string[];
  capabilities: MusicSourceCapabilities;
  sha256: string;
  sizeBytes: number;
  sizeWarning?: PluginSizeWarning;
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
    sha256: runtime.sha256,
    sizeBytes: runtime.sizeBytes,
    sizeWarning: runtime.sizeWarning,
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
  warnings?: PluginSizeWarning[];
}

function checkRemoteContentLength(
  res: Response,
  policyOverride: Partial<PluginSecurityPolicy>,
  sourceName?: string
): void {
  const rawHeader = res.headers?.get?.('content-length');
  if (!rawHeader) return;
  const declaredBytes = Number.parseInt(rawHeader, 10);
  if (!Number.isFinite(declaredBytes) || declaredBytes <= 0) return;
  const check = checkPluginSize(declaredBytes, 'pre-download', {
    policy: policyOverride,
    sourceName,
  });
  if (!check.ok) {
    throw new Error(check.errorMessage || 'Remote plugin file exceeds configured size limit.');
  }
}

export async function importSingleUrlSource(input: {
  url?: string;
  rawContent?: string;
  name?: string;
  idGenerator?: () => string;
  /** Optional local File.size in bytes checked before decoding */
  fileSizeBytes?: number;
  /** Optional per-call override for configured max plugin size */
  maxSizeBytes?: number;
  /** Optional per-call override for advisory warning threshold (default 512 KB) */
  warnSizeBytes?: number;
  /** Optional per-call timeout for isolated sandbox initialization */
  initTimeoutMs?: number;
}): Promise<SingleUrlImportResult> {
  const nextId = input.idGenerator ?? (() => generateId('msrc'));
  const policyOverride: Partial<PluginSecurityPolicy> = {
    ...(input.maxSizeBytes !== undefined ? { maxSizeBytes: input.maxSizeBytes } : {}),
    ...(input.warnSizeBytes !== undefined ? { warnSizeBytes: input.warnSizeBytes } : {}),
    ...(input.initTimeoutMs !== undefined ? { initTimeoutMs: input.initTimeoutMs } : {}),
  };

  if (typeof input.fileSizeBytes === 'number' && input.fileSizeBytes > 0) {
    const fileCheck = checkPluginSize(input.fileSizeBytes, 'file', {
      policy: policyOverride,
      sourceName: input.name?.trim() || undefined,
    });
    if (!fileCheck.ok) {
      throw new Error(fileCheck.errorMessage || 'Local plugin file exceeds configured size limit.');
    }
  }

  let safeUrl: string | undefined;
  let body = (input.rawContent ?? '').trim();

  if (input.url && input.url.trim()) {
    safeUrl = sanitizeRemoteHttpUrl(input.url.trim(), { allowLocal: true });
    if (!safeUrl) {
      throw new Error('请输入有效的 http:// 或 https:// 音源地址。');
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
    checkRemoteContentLength(res, policyOverride, input.name?.trim() || undefined);
    body = (await res.text()).trim();
  }

  if (!body) {
    throw new Error('音源内容为空。');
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
      const warnings: PluginSizeWarning[] = [];
      const settled = await Promise.allSettled(
        bundle.map(async (entry) => {
          let res: Response;
          try {
            res = await nativeFetch(entry.url, { timeoutMs: 20_000 });
          } catch (err) {
            throw new Error(diagnoseMusicSourceError(err));
          }
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          checkRemoteContentLength(res, policyOverride, entry.name);
          const code = (await res.text()).trim();
          if (/^<!doctype\s+html|^<html[\s>]/i.test(code)) {
            throw new Error(translate(getRuntimeLocale(), 'music.errHtmlWebpage'));
          }
          const sizeCheck = checkPluginSize(getUtf8ByteLength(code), 'decoded', {
            policy: policyOverride,
            sourceName: entry.name,
          });
          if (!sizeCheck.ok) {
            throw new Error(sizeCheck.errorMessage || 'Plugin exceeds configured size limit.');
          }
          const workerCheck = await verifyPluginInWorkerSandbox(code, {
            timeoutMs: policyOverride.initTimeoutMs,
            fallbackName: entry.name,
          });
          const sha256 = await computeSha256Hex(code);
          const info = inspectJsPlugin(code, {
            sourceUrl: entry.url,
            fallbackName: entry.name,
            maxSizeBytes: policyOverride.maxSizeBytes,
            warnSizeBytes: policyOverride.warnSizeBytes,
            expectedSha256: sha256,
          });
          const cfg: MusicSourceConfig = {
            id: nextId(),
            name: info.name || entry.name,
            type: 'plugin-js',
            url: entry.url,
            pluginCode: code,
            pluginSha256: sha256,
            pluginSizeBytes: info.sizeBytes,
            pluginIsolationMode: workerCheck.isolationMode,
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
          return { cfg, warning: info.sizeWarning };
        })
      );
      settled.forEach((item, idx) => {
        if (item.status === 'fulfilled') {
          importedSources.push(item.value.cfg);
          if (item.value.warning) warnings.push(item.value.warning);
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
        ...(warnings.length > 0 ? { warnings } : {}),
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
      throw new Error('M3U 歌单中未找到可播放的音频流。');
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
  const sizeCheck = checkPluginSize(getUtf8ByteLength(body), 'decoded', {
    policy: policyOverride,
    sourceName: input.name?.trim() || undefined,
  });
  if (!sizeCheck.ok) {
    throw new Error(sizeCheck.errorMessage || 'Plugin script exceeds configured size limit.');
  }
  const workerCheck = await verifyPluginInWorkerSandbox(body, {
    timeoutMs: policyOverride.initTimeoutMs,
    fallbackName: input.name?.trim() || undefined,
  });
  const sha256 = await computeSha256Hex(body);
  const info = inspectJsPlugin(body, {
    sourceUrl: safeUrl,
    fallbackName: input.name?.trim() || undefined,
    maxSizeBytes: policyOverride.maxSizeBytes,
    warnSizeBytes: policyOverride.warnSizeBytes,
    expectedSha256: sha256,
  });
  const cfg: MusicSourceConfig = {
    id: nextId(),
    name: input.name?.trim() || info.name,
    type: 'plugin-js',
    url: safeUrl,
    pluginCode: body,
    pluginSha256: sha256,
    pluginSizeBytes: info.sizeBytes,
    pluginIsolationMode: workerCheck.isolationMode,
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
  return {
    sources: [cfg],
    tracks: [],
    ...(info.sizeWarning ? { warnings: [info.sizeWarning] } : {}),
  };
}

// ─── Dynamic Search, On-Demand Stream & Lyric Resolution ──────────────────────

export function isDynamicSearchableSource(src: MusicSourceConfig): boolean {
  if (src.enabled === false) return false;
  if (src.type === 'native-open') return Boolean(src.capabilities?.search);
  if (src.type === 'api-manifest') return Boolean(src.manifest?.searchUrl);
  if (src.type === 'plugin-js') return Boolean(src.capabilities?.search && src.pluginCode);
  return false;
}

export function isResolveOnlyDynamicSource(src: MusicSourceConfig): boolean {
  if (src.enabled === false) return false;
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

  if (source.type === 'native-open') {
    const adapter = createNativeOpenAdapter(source);
    if (!adapter?.searchSongs) return [];
    const res = await adapter.searchSongs({ query: q, page, limit });
    return res.songs.map(echoSongToMusicTrack);
  }

  if (source.type === 'api-manifest') {
    const manifest = source.manifest;
    if (!manifest?.searchUrl) return [];
    const targetUrl = resolveTemplateUrl(
      manifest.searchUrl,
      { query: q, page, limit },
      source.url
    );
    if (!targetUrl) {
      throw new Error('API 清单中的搜索地址无效。');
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

    const execTimeoutMs = getPluginSecurityPolicy().executionTimeoutMs;
    if (typeof runtime.exported.search === 'function') {
      const searchFn = runtime.exported.search as (
        query: string,
        page: number,
        type: string
      ) => Promise<unknown> | unknown;
      rawResult = await withPluginTimeout(
        Promise.resolve(searchFn(q, page, 'music')),
        execTimeoutMs,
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
        execTimeoutMs,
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
      throw new Error('API 清单未配置音频解析地址（streamUrl）。');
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
      throw new Error('解析出的音频接口地址无效。');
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
      throw new Error('API 清单返回的音频流地址无效或不安全。');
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

    const execTimeoutMs = getPluginSecurityPolicy().executionTimeoutMs;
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
        execTimeoutMs,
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
        execTimeoutMs,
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
        execTimeoutMs,
        `Stream resolution (${source.name})`
      );
    } else {
      throw new Error('该插件不支持解析播放地址。');
    }

    const extracted = extractUrlFromResolved(resolved);
    const safeAudio = source.url
      ? sanitizeUrlFromFeed(extracted, source.url)
      : sanitizeRemoteHttpUrl(extracted, { allowLocal: true });
    if (!safeAudio) {
      throw new Error('插件返回了空或不安全的音频流地址。');
    }
    return safeAudio;
  }

  if (source.type === 'native-open') {
    const adapter = createNativeOpenAdapter(source);
    if (adapter?.resolvePlayableResource) {
      const resolved = await adapter.resolvePlayableResource(
        musicTrackToEchoSong(track),
        isMusicQuality(quality) ? quality : 'high'
      );
      if (resolved?.url) return resolved.url;
    }
  }

  if (track.streamUrl) return track.streamUrl;
  throw new Error('当前曲目暂无可播放的音频地址。');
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
  expiresAt?: number;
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
  const altBySourceId = new Map(
    (track.alternateSources ?? []).map((alt) => [alt.sourceId, alt.track])
  );
  const preMatchedCandidates = sources.filter(
    (src) =>
      src.enabled !== false &&
      !failedSourceIds.has(src.id) &&
      hasEnabledPlatform(src) &&
      altBySourceId.has(src.id)
  );
  const preMatchedIds = new Set(preMatchedCandidates.map((s) => s.id));
  const searchableCandidates = sources.filter(
    (src) =>
      src.enabled !== false &&
      !failedSourceIds.has(src.id) &&
      !preMatchedIds.has(src.id) &&
      hasEnabledPlatform(src) &&
      isDynamicSearchableSource(src) &&
      Boolean(src.capabilities?.resolveStream)
  );
  const resolveOnlyCandidates = sources.filter(
    (src) =>
      src.enabled !== false &&
      !failedSourceIds.has(src.id) &&
      !preMatchedIds.has(src.id) &&
      hasEnabledPlatform(src) &&
      isResolveOnlyDynamicSource(src)
  );
  const candidates = [
    ...preMatchedCandidates,
    ...searchableCandidates,
    ...resolveOnlyCandidates,
  ].slice(0, cap);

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
      let bestTrack: MusicTrack | null = altBySourceId.get(candidateSource.id) ?? null;
      let bestScore = 1;

      if (!bestTrack && isDynamicSearchableSource(candidateSource)) {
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
      } else if (!bestTrack) {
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
      let streamUrl = '';
      let expiresAt: number | undefined;
      if (candidateSource.type === 'native-open') {
        const adapter = createNativeOpenAdapter(candidateSource);
        const resolved = adapter?.resolvePlayableResource
          ? await adapter.resolvePlayableResource(musicTrackToEchoSong(bestTrack), quality)
          : null;
        streamUrl = resolved?.url || bestTrack.streamUrl || '';
        expiresAt = resolved?.expiresAt;
      } else {
        streamUrl = await resolveDynamicTrackStream(candidateSource, bestTrack, quality, {
          allowDowngrade: true,
          onDowngrade: (_from, to) => {
            downgradedTo = to;
          },
        });
        expiresAt = Date.now() + 15 * 60 * 1000;
      }
      if (!streamUrl) continue;

      return {
        hit: {
          streamUrl,
          source: candidateSource,
          matchedTrack: bestTrack,
          similarity: bestScore,
          downgradedTo,
          expiresAt,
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
    throw new Error('该音源未关联远程地址，无法检查更新。');
  }
  const refreshed = await importSingleUrlSource({
    url: source.url,
    name: source.name,
    idGenerator: () => source.id,
  });
  const latestSource =
    refreshed.sources.find((s) => s.name === source.name) ?? refreshed.sources[0];
  if (!latestSource) {
    throw new Error('远程地址未返回有效的音源配置。');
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
  sampleQuery?: string
): Promise<MusicSourceProbeStatus> {
  const effectiveQuery = sampleQuery ?? (source.type === 'native-open' ? 'piano' : '晴天');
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

  if (
    source.type !== 'plugin-js' &&
    source.type !== 'api-manifest' &&
    source.type !== 'native-open'
  ) {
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
      const tracks = await searchDynamicSource(source, effectiveQuery, 1, 3);
      if (tracks.length === 0) {
        return {
          urlReachable,
          urlLatencyMs,
          resolveStatus: 'fail',
          resolveLatencyMs: Date.now() - r0,
          resolveDetail: '搜索返回 0 条结果',
          probedAt: Date.now(),
        };
      }
      if (!source.capabilities?.resolveStream) {
        return {
          urlReachable,
          urlLatencyMs,
          resolveStatus: 'search-only',
          resolveLatencyMs: Date.now() - r0,
          resolveDetail: `搜索通过（命中 ${tracks.length} 首）`,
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
        resolveDetail: `${tracks[0].title} → 解析通过`,
        probedAt: Date.now(),
      };
    }

    if (source.capabilities?.resolveStream) {
      const probeTrack: MusicTrack = {
        id: 'probe_track',
        title: effectiveQuery,
        artist: '周杰伦',
        streamUrl: '',
        sourceId: source.id,
        sourceName: source.name,
        platform: source.supportedPlatforms?.[0],
        rawTrack: {
          id: '0',
          songmid: '0',
          hash: '0',
          name: effectiveQuery,
          title: effectiveQuery,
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
        resolveDetail: '音频直链解析通过',
        probedAt: Date.now(),
      };
    }

    return {
      urlReachable,
      urlLatencyMs,
      resolveStatus: 'fail',
      resolveLatencyMs: Date.now() - r0,
      resolveDetail: '未声明搜索或解析播放能力',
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
  const dynamic = sources.filter(
    (s) =>
      s.enabled !== false &&
      (s.type === 'plugin-js' || s.type === 'api-manifest' || s.type === 'native-open')
  );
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

const DEDUP_VARIANT_RULES: ReadonlyArray<{ tag: string; re: RegExp }> = [
  { tag: 'live', re: /\b(live|concert|unplugged)\b|现场|演唱会/i },
  { tag: 'cover', re: /\b(cover|tribute)\b|翻唱/i },
  { tag: 'remix', re: /\b(remix|dj|club\s*mix|mashup|bootleg|edit)\b|混音|电音版/i },
  { tag: 'instrumental', re: /\b(instrumental|karaoke|off\s*vocal|inst\.?)\b|伴奏|纯音乐|无人声/i },
  { tag: 'acoustic', re: /\b(acoustic|piano\s*ver)\b|不插电|钢琴版|吉他版/i },
  { tag: 'demo', re: /\b(demo|draft)\b|小样/i },
  { tag: 'sped', re: /\b(sped\s*up|nightcore|slowed|reverb)\b|加速版|降调/i },
];

function extractTrackVariantTag(title: string, album?: string): string {
  const combined = `${title} ${album ?? ''}`;
  const tags: string[] = [];
  for (const rule of DEDUP_VARIANT_RULES) {
    if (rule.re.test(combined)) tags.push(rule.tag);
  }
  return tags.length > 0 ? tags.sort().join('+') : 'studio';
}

/**
 * Groups and deduplicates aggregated search tracks across multiple music sources
 * using ISRC (when available) or normalized `title + artist` PLUS recording-version
 * signature so Live / Cover / Remix / Instrumental editions are never collapsed with
 * studio originals. Higher-priority sources win as the primary displayed track.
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
    const variantTag = extractTrackVariantTag(track.title, track.album);
    const cleanIsrc = track.isrc?.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    let key: string;
    if (cleanIsrc && cleanIsrc.length >= 10) {
      key = `isrc:${cleanIsrc}::${variantTag}`;
    } else {
      const titleKey = normalizeTrackMatchKey(track.title);
      const artistKey = normalizeTrackMatchKey(track.artist);
      key = titleKey ? `${titleKey}::${artistKey}::${variantTag}` : track.id;
    }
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
      const execTimeoutMs = getPluginSecurityPolicy().executionTimeoutMs;
      if (typeof runtime.exported.getLyric === 'function') {
        const fn = runtime.exported.getLyric as (
          item: Record<string, unknown>
        ) => Promise<unknown> | unknown;
        const res = await withPluginTimeout(
          Promise.resolve(fn(payload)),
          execTimeoutMs,
          `Lyric (${source.name})`
        );
        return extractLrcFromResolved(res);
      }
      if (runtime.lxRequestHandler && runtime.capabilities.lyrics) {
        const platform = track.platform || runtime.supportedPlatforms[0] || 'kw';
        const res = await withPluginTimeout(
          Promise.resolve(
            runtime.lxRequestHandler({
              source: platform,
              action: 'lyric',
              info: { musicInfo: payload },
            })
          ),
          execTimeoutMs,
          `Lyric (${source.name})`
        );
        return extractLrcFromResolved(res);
      }
    } catch {
      return undefined;
    }
  }

  return undefined;
}

// ─── MusicFree / EchoShelf Extended Detail Adapters (Album / Artist / Playlist) ─

function normalizePluginTrackListToEchoSongs(
  rawList: unknown,
  source: MusicSourceConfig,
  runtime: LoadedPluginRuntime
) {
  const items = autoExtractTrackList(rawList);
  const songs = [];
  for (let i = 0; i < items.length; i++) {
    const tr = normalizePluginTrack(items[i], i, {
      sourceId: source.id,
      sourceName: source.name,
      sourceUrl: source.url,
      canResolveStream: Boolean(runtime.capabilities.resolveStream),
      defaultPlatform: runtime.supportedPlatforms[0],
    });
    if (tr) songs.push(musicTrackToEchoSong(tr));
  }
  return songs;
}

/**
 * Fetches album details via MusicFree `getAlbumInfo(albumItem, page)` and normalizes
 * into `EchoAlbum`. Returns `null` when the plugin does not implement `getAlbumInfo`.
 */
export async function fetchDynamicAlbumDetail(
  source: MusicSourceConfig,
  albumItem: { id: string; title?: string; artist?: string; cover?: string; raw?: Record<string, unknown> },
  page = 1
): Promise<EchoAlbum | null> {
  if (source.type !== 'plugin-js' || !source.pluginCode || source.enabled === false) return null;
  const runtime = getOrLoadPluginRuntime(source);
  if (typeof runtime.exported.getAlbumInfo !== 'function') return null;

  const execTimeoutMs = getPluginSecurityPolicy().executionTimeoutMs;
  const fn = runtime.exported.getAlbumInfo as (
    item: Record<string, unknown>,
    page: number
  ) => Promise<unknown> | unknown;
  const payload = albumItem.raw ?? {
    id: albumItem.id,
    title: albumItem.title ?? '',
    artist: albumItem.artist ?? '',
    artwork: albumItem.cover,
  };
  const raw = await withPluginTimeout(
    Promise.resolve(fn(payload, page)),
    execTimeoutMs,
    `Album (${source.name})`
  );
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const meta =
    obj.albumItem && typeof obj.albumItem === 'object'
      ? (obj.albumItem as Record<string, unknown>)
      : obj;
  const songs = normalizePluginTrackListToEchoSongs(
    obj.musicList ?? obj.songs ?? obj.tracks ?? obj.data ?? [],
    source,
    runtime
  );
  const title =
    (typeof meta.title === 'string' && meta.title.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    albumItem.title ||
    'Untitled Album';
  const artist =
    (typeof meta.artist === 'string' && meta.artist.trim()) ||
    (typeof meta.singer === 'string' && meta.singer.trim()) ||
    albumItem.artist ||
    songs[0]?.artist ||
    'Unknown Artist';
  const cover =
    (typeof meta.artwork === 'string' && meta.artwork.trim()) ||
    (typeof meta.coverImg === 'string' && meta.coverImg.trim()) ||
    (typeof meta.cover === 'string' && meta.cover.trim()) ||
    albumItem.cover ||
    songs[0]?.cover;

  return {
    id: String(meta.id ?? albumItem.id),
    sourceId: source.id,
    title,
    artist,
    cover,
    songCount: songs.length,
    songs,
  };
}

/**
 * Fetches artist works via MusicFree `getArtistWorks(artistItem, page, type)` and normalizes
 * into `EchoArtist`. Returns `null` when the plugin does not implement `getArtistWorks`.
 */
export async function fetchDynamicArtistWorks(
  source: MusicSourceConfig,
  artistItem: { id: string; name?: string; avatar?: string; raw?: Record<string, unknown> },
  page = 1
): Promise<EchoArtist | null> {
  if (source.type !== 'plugin-js' || !source.pluginCode || source.enabled === false) return null;
  const runtime = getOrLoadPluginRuntime(source);
  if (typeof runtime.exported.getArtistWorks !== 'function') return null;

  const execTimeoutMs = getPluginSecurityPolicy().executionTimeoutMs;
  const fn = runtime.exported.getArtistWorks as (
    item: Record<string, unknown>,
    page: number,
    type: string
  ) => Promise<unknown> | unknown;
  const payload = artistItem.raw ?? {
    id: artistItem.id,
    name: artistItem.name ?? '',
    avatar: artistItem.avatar,
  };
  const raw = await withPluginTimeout(
    Promise.resolve(fn(payload, page, 'music')),
    execTimeoutMs,
    `Artist (${source.name})`
  );
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const songs = normalizePluginTrackListToEchoSongs(
    obj.data ?? obj.musicList ?? obj.songs ?? obj.tracks ?? [],
    source,
    runtime
  );

  return {
    id: String(artistItem.id),
    sourceId: source.id,
    name:
      (typeof obj.name === 'string' && obj.name.trim()) ||
      artistItem.name ||
      songs[0]?.artist ||
      'Unknown Artist',
    avatar:
      (typeof obj.avatar === 'string' && obj.avatar.trim()) ||
      artistItem.avatar ||
      songs[0]?.cover,
    description: typeof obj.description === 'string' ? obj.description.trim() : undefined,
    songs,
  };
}

/**
 * Fetches playlist details via MusicFree `getMusicSheetInfo` or `importMusicSheet` and normalizes
 * into `EchoPlaylist`. Returns `null` when neither method is implemented.
 */
export async function fetchDynamicPlaylistDetail(
  source: MusicSourceConfig,
  playlistItem: { id: string; title?: string; url?: string; cover?: string; raw?: Record<string, unknown> },
  page = 1
): Promise<EchoPlaylist | null> {
  if (source.type !== 'plugin-js' || !source.pluginCode || source.enabled === false) return null;
  const runtime = getOrLoadPluginRuntime(source);
  const execTimeoutMs = getPluginSecurityPolicy().executionTimeoutMs;

  let raw: unknown = null;
  if (typeof runtime.exported.getMusicSheetInfo === 'function') {
    const fn = runtime.exported.getMusicSheetInfo as (
      item: Record<string, unknown>,
      page: number
    ) => Promise<unknown> | unknown;
    const payload = playlistItem.raw ?? {
      id: playlistItem.id,
      title: playlistItem.title ?? '',
      artwork: playlistItem.cover,
    };
    raw = await withPluginTimeout(
      Promise.resolve(fn(payload, page)),
      execTimeoutMs,
      `Playlist (${source.name})`
    );
  } else if (typeof runtime.exported.importMusicSheet === 'function') {
    const fn = runtime.exported.importMusicSheet as (urlLike: string) => Promise<unknown> | unknown;
    raw = await withPluginTimeout(
      Promise.resolve(fn(playlistItem.url || playlistItem.id)),
      execTimeoutMs,
      `Playlist (${source.name})`
    );
  } else {
    return null;
  }

  if (!raw) return null;
  const obj = typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const meta =
    obj.sheetItem && typeof obj.sheetItem === 'object'
      ? (obj.sheetItem as Record<string, unknown>)
      : obj;
  const tracks = normalizePluginTrackListToEchoSongs(
    Array.isArray(raw) ? raw : (obj.musicList ?? obj.tracks ?? obj.songs ?? obj.data ?? []),
    source,
    runtime
  );

  return {
    id: String(meta.id ?? playlistItem.id),
    sourceId: source.id,
    title:
      (typeof meta.title === 'string' && meta.title.trim()) ||
      (typeof meta.name === 'string' && meta.name.trim()) ||
      playlistItem.title ||
      'Untitled Playlist',
    cover:
      (typeof meta.artwork === 'string' && meta.artwork.trim()) ||
      (typeof meta.coverImg === 'string' && meta.coverImg.trim()) ||
      playlistItem.cover ||
      tracks[0]?.cover,
    description: typeof meta.description === 'string' ? meta.description.trim() : undefined,
    tracks,
  };
}

/**
 * Resolves cover artwork URL via LX Music `request({ action: 'pic' })`.
 */
export async function resolveDynamicTrackCover(
  source: MusicSourceConfig,
  track: MusicTrack
): Promise<string | undefined> {
  if (source.type !== 'plugin-js') return undefined;
  const runtime = getOrLoadPluginRuntime(source);
  if (!runtime?.lxRequestHandler) return undefined;
  const platform =
    track.platform?.trim().toLowerCase() ||
    getEnabledSourcePlatforms(source)[0] ||
    'kw';
  const execTimeoutMs = getPluginSecurityPolicy().executionTimeoutMs;
  try {
    const res = await withPluginTimeout(
      Promise.resolve(
        runtime.lxRequestHandler({
          source: platform,
          action: 'pic',
          info: {
            musicInfo: track.rawTrack ?? {
              id: track.id,
              name: track.title,
              singer: track.artist,
              albumName: track.album ?? '',
            },
          },
        })
      ),
      execTimeoutMs,
      `Cover (${source.name})`
    );
    if (typeof res === 'string' && /^https?:\/\//i.test(res.trim())) {
      return res.trim();
    }
    if (res && typeof res === 'object') {
      const obj = res as Record<string, unknown>;
      for (const k of ['url', 'pic', 'cover', 'artwork']) {
        if (typeof obj[k] === 'string' && /^https?:\/\//i.test((obj[k] as string).trim())) {
          return (obj[k] as string).trim();
        }
      }
    }
  } catch {
    // Optional capability: fail silently
  }
  return undefined;
}

/**
 * Fetches chart/top-list groups via MusicFree `getTopLists()`.
 * Returns empty array cleanly when the plugin does not implement `getTopLists`.
 */
export async function fetchPluginTopLists(
  source: MusicSourceConfig
): Promise<EchoPlaylist[]> {
  if (source.type !== 'plugin-js') return [];
  const runtime = getOrLoadPluginRuntime(source);
  if (!runtime || typeof runtime.exported.getTopLists !== 'function') return [];

  const fn = runtime.exported.getTopLists as () => Promise<unknown> | unknown;
  const execTimeoutMs = getPluginSecurityPolicy().executionTimeoutMs;
  const raw = await withPluginTimeout(
    Promise.resolve(fn()),
    execTimeoutMs,
    `TopLists (${source.name})`
  );
  if (!Array.isArray(raw)) return [];

  const playlists: EchoPlaylist[] = [];
  for (const group of raw) {
    if (!group || typeof group !== 'object') continue;
    const gObj = group as Record<string, unknown>;
    const items = Array.isArray(gObj.data) ? gObj.data : [gObj];
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const id = String(obj.id ?? obj.title ?? '');
      const title =
        (typeof obj.title === 'string' && obj.title.trim()) ||
        (typeof obj.name === 'string' && obj.name.trim()) ||
        '';
      if (!id || !title) continue;
      playlists.push({
        id,
        sourceId: source.id,
        title,
        cover:
          (typeof obj.coverImg === 'string' && obj.coverImg.trim()) ||
          (typeof obj.artwork === 'string' && obj.artwork.trim()) ||
          undefined,
        description: typeof obj.description === 'string' ? obj.description.trim() : undefined,
        tracks: [],
      });
    }
  }
  return playlists;
}

/**
 * Fetches songs inside a MusicFree chart via `getTopListDetail(topListItem, page)`.
 */
export async function fetchPluginTopListDetail(
  source: MusicSourceConfig,
  topList: EchoPlaylist,
  page = 1
): Promise<EchoPlaylist | null> {
  if (source.type !== 'plugin-js') return null;
  const runtime = getOrLoadPluginRuntime(source);
  if (!runtime || typeof runtime.exported.getTopListDetail !== 'function') return null;

  const fn = runtime.exported.getTopListDetail as (
    item: Record<string, unknown>,
    page: number
  ) => Promise<unknown> | unknown;
  const execTimeoutMs = getPluginSecurityPolicy().executionTimeoutMs;
  const raw = await withPluginTimeout(
    Promise.resolve(fn({ id: topList.id, title: topList.title, coverImg: topList.cover }, page)),
    execTimeoutMs,
    `TopListDetail (${source.name})`
  );
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const tracks = normalizePluginTrackListToEchoSongs(
    obj.musicList ?? obj.tracks ?? obj.songs ?? obj.data ?? [],
    source,
    runtime
  );
  return {
    ...topList,
    tracks,
  };
}

/**
 * Fetches recommended playlists via MusicFree `getRecommendSheetsByTag(tag, page)`.
 */
export async function fetchPluginRecommendSheets(
  source: MusicSourceConfig,
  tag?: string,
  page = 1
): Promise<EchoPlaylist[]> {
  if (source.type !== 'plugin-js') return [];
  const runtime = getOrLoadPluginRuntime(source);
  if (!runtime || typeof runtime.exported.getRecommendSheetsByTag !== 'function') return [];

  const fn = runtime.exported.getRecommendSheetsByTag as (
    tagObj: Record<string, unknown>,
    page: number
  ) => Promise<unknown> | unknown;
  const execTimeoutMs = getPluginSecurityPolicy().executionTimeoutMs;
  const raw = await withPluginTimeout(
    Promise.resolve(fn({ id: tag ?? '', title: tag ?? '' }, page)),
    execTimeoutMs,
    `RecommendSheets (${source.name})`
  );
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : null;
  const list = Array.isArray(raw) ? raw : Array.isArray(obj?.data) ? obj.data : [];
  const out: EchoPlaylist[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = String(rec.id ?? '');
    const title =
      (typeof rec.title === 'string' && rec.title.trim()) ||
      (typeof rec.name === 'string' && rec.name.trim()) ||
      '';
    if (!id || !title) continue;
    out.push({
      id,
      sourceId: source.id,
      title,
      cover:
        (typeof rec.artwork === 'string' && rec.artwork.trim()) ||
        (typeof rec.coverImg === 'string' && rec.coverImg.trim()) ||
        undefined,
      description: typeof rec.description === 'string' ? rec.description.trim() : undefined,
      tracks: [],
    });
  }
  return out;
}
