import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearPluginRuntimeCache,
  importSingleUrlSource,
  inspectJsPlugin,
  probeMusicSourceLive,
  resolveDynamicTrackLyric,
  resolveDynamicTrackStream,
} from './pluginEngine';
import {
  checkPluginSize,
  computeSha256Hex,
  computeSha256HexSync,
  DEFAULT_PLUGIN_MAX_SIZE_BYTES,
  DEFAULT_PLUGIN_WARN_SIZE_BYTES,
  formatPluginSize,
  getPluginSecurityPolicy,
  resetPluginSecurityPolicy,
  savePluginSecurityPolicy,
  verifyPluginInWorkerSandbox,
} from './pluginSecurity';

const TEST_ORIGIN = ['https:', '', 'media.test'].join('/');

/**
 * Generates a realistic, legal LX Music v2 custom source script with optional
 * comment padding so we can test 512 KB – 2 MB and > 2 MB scripts deterministically.
 */
function buildLxMusicV2Source(opts?: {
  name?: string;
  version?: string;
  padBytes?: number;
}): string {
  const name = opts?.name ?? 'LX Music Legal Test Source';
  const version = opts?.version ?? '2.1.0';
  const padding =
    opts?.padBytes && opts.padBytes > 0
      ? `\n/* ${'x'.repeat(opts.padBytes)} */\n`
      : '';

  return `/**
 * @name ${name}
 * @description Legal LX Music v2 test source for EchoShelf compatibility verification
 * @version ${version}
 * @author EchoShelf QA
 * @homepage ${TEST_ORIGIN}/lx-source
 */
const { EVENT_NAMES, on, send } = globalThis.lx;

const STREAM_MAP = {
  kw: {
    '128k': '${TEST_ORIGIN}/audio/kw-128.mp3',
    '320k': '${TEST_ORIGIN}/audio/kw-320.mp3',
    flac: '${TEST_ORIGIN}/audio/kw-lossless.flac',
  },
  wy: {
    '128k': '${TEST_ORIGIN}/audio/wy-128.mp3',
    '320k': '${TEST_ORIGIN}/audio/wy-320.mp3',
  },
};

on(EVENT_NAMES.request, async ({ source, action, info }) => {
  if (action === 'musicUrl') {
    const plat = STREAM_MAP[source] || STREAM_MAP.kw;
    const quality = (info && info.type) || '128k';
    const url = plat[quality];
    if (!url) throw new Error('Quality unavailable');
    return url;
  }
  if (action === 'lyric') {
    return {
      lyric: '[00:00.00]晴天 - 测试歌词\\n[00:05.20]故事的小黄花',
    };
  }
  throw new Error('Unsupported action: ' + action);
});

send(EVENT_NAMES.inited, {
  status: true,
  openDevTools: false,
  sources: {
    kw: { name: '酷我', type: 'music', actions: ['musicUrl', 'lyric'], qualitys: ['128k', '320k', 'flac'] },
    kg: { name: '酷狗', type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k'] },
    tx: { name: 'QQ', type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k'] },
    wy: { name: '网易云', type: 'music', actions: ['musicUrl', 'lyric'], qualitys: ['128k', '320k'] },
    mg: { name: '咪咕', type: 'music', actions: ['musicUrl'], qualitys: ['128k'] },
  },
});${padding}`;
}

describe('pluginSecurity: configurable size policy, SHA-256, timeout & isolation', () => {
  beforeEach(() => {
    resetPluginSecurityPolicy();
    clearPluginRuntimeCache();
  });

  afterEach(() => {
    resetPluginSecurityPolicy();
    clearPluginRuntimeCache();
    vi.restoreAllMocks();
  });

  it('defaults to 5 MB max limit and 512 KB advisory warning threshold, and persists config', () => {
    const defaults = getPluginSecurityPolicy();
    expect(defaults.warnSizeBytes).toBe(512 * 1024);
    expect(defaults.maxSizeBytes).toBe(5 * 1024 * 1024);
    expect(DEFAULT_PLUGIN_WARN_SIZE_BYTES).toBe(512 * 1024);
    expect(DEFAULT_PLUGIN_MAX_SIZE_BYTES).toBe(5 * 1024 * 1024);

    const updated = savePluginSecurityPolicy({ maxSizeBytes: 8 * 1024 * 1024 });
    expect(updated.maxSizeBytes).toBe(8 * 1024 * 1024);
    expect(getPluginSecurityPolicy().maxSizeBytes).toBe(8 * 1024 * 1024);

    // Clamps absurdly large values to the 10 MB upper safety ceiling
    const clamped = savePluginSecurityPolicy({ maxSizeBytes: 999 * 1024 * 1024 });
    expect(clamped.maxSizeBytes).toBe(10 * 1024 * 1024);
  });

  it('computes FIPS 180-4 SHA-256 consistently across sync and async implementations', async () => {
    expect(computeSha256HexSync('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    );
    expect(computeSha256HexSync('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
    expect(await computeSha256Hex('abc')).toBe(computeSha256HexSync('abc'));
    expect(formatPluginSize(700 * 1024)).toBe('700 KB');
    expect(formatPluginSize(2 * 1024 * 1024)).toBe('2.00 MB');
  });

  it('warns (does NOT reject) when an LX Music JS plugin is between 512 KB and 2 MB', async () => {
    // ~680 KB LX Music JS source (exceeds old 512 KB limit, within new 2 MB default)
    const largeLxScript = buildLxMusicV2Source({
      name: '六音大型洛雪音源',
      version: '2.4.0',
      padBytes: 680 * 1024,
    });

    const imported = await importSingleUrlSource({ rawContent: largeLxScript });
    expect(imported.sources).toHaveLength(1);
    const src = imported.sources[0];

    expect(src.name).toBe('六音大型洛雪音源');
    expect(src.version).toBe('2.4.0');
    expect(src.pluginFormat).toBe('lx');
    expect(src.supportedPlatforms).toEqual(['kw', 'kg', 'tx', 'wy', 'mg']);
    expect(src.capabilities).toEqual({
      search: false,
      resolveStream: true,
      lyrics: true,
    });
    expect(src.pluginSizeBytes).toBeGreaterThan(512 * 1024);
    expect(src.pluginSizeBytes).toBeLessThan(2 * 1024 * 1024);
    expect(src.pluginSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(src.pluginSha256).toBe(await computeSha256Hex(largeLxScript.trim()));

    // Must emit a non-blocking large-plugin warning
    expect(imported.warnings).toHaveLength(1);
    expect(imported.warnings?.[0].code).toBe('large-plugin');
    expect(imported.warnings?.[0].sizeBytes).toBe(src.pluginSizeBytes);

    // End-to-end stream resolution (lossless FLAC + 320k + fallback) and lyrics
    const sampleTrack = {
      id: 'trk_1',
      title: '晴天',
      artist: '周杰伦',
      streamUrl: '',
      sourceId: src.id,
      sourceName: src.name,
      platform: 'kw',
      lazyResolve: true,
    };
    const flacUrl = await resolveDynamicTrackStream(src, sampleTrack, 'lossless');
    expect(flacUrl).toBe(`${TEST_ORIGIN}/audio/kw-lossless.flac`);

    const wyTrack = { ...sampleTrack, platform: 'wy' };
    let downgradedTo: string | undefined;
    const wyUrl = await resolveDynamicTrackStream(src, wyTrack, 'lossless', {
      onDowngrade: (_from, to) => {
        downgradedTo = to;
      },
    });
    expect(wyUrl).toBe(`${TEST_ORIGIN}/audio/wy-320.mp3`);
    expect(downgradedTo).toBe('high');

    const lrc = await resolveDynamicTrackLyric(src, sampleTrack);
    expect(lrc).toContain('[00:00.00]晴天 - 测试歌词');

    const probe = await probeMusicSourceLive(src, '晴天');
    expect(probe.resolveStatus).toBe('ok');
  });

  it('blocks plugins exceeding the configured limit, and allows them when limit is raised', async () => {
    const oversizedLx = buildLxMusicV2Source({
      name: 'Oversized LX Source',
      padBytes: 5.2 * 1024 * 1024,
    });

    // Blocked under default 5 MB limit
    await expect(importSingleUrlSource({ rawContent: oversizedLx })).rejects.toThrow(
      /exceeds configured 5\.00 MB size limit/i
    );

    // Raising configurable limit to 10 MB allows import (with advisory warning)
    savePluginSecurityPolicy({ maxSizeBytes: 10 * 1024 * 1024 });
    const imported = await importSingleUrlSource({ rawContent: oversizedLx });
    expect(imported.sources).toHaveLength(1);
    expect(imported.warnings?.[0].code).toBe('large-plugin');
  });

  it('blocks oversized local files and remote Content-Length before decoding', async () => {
    const tinyLx = buildLxMusicV2Source({ name: 'PreCheck' });

    // Local file pre-check
    await expect(
      importSingleUrlSource({
        rawContent: tinyLx,
        fileSizeBytes: 6 * 1024 * 1024,
      })
    ).rejects.toThrow(/local file.*exceeds configured 5\.00 MB size limit/i);

    // Remote Content-Length pre-download check
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('ignored', {
        status: 200,
        headers: { 'content-length': String(6 * 1024 * 1024) },
      })
    );
    await expect(
      importSingleUrlSource({ url: `${TEST_ORIGIN}/huge-plugin.js` })
    ).rejects.toThrow(/remote file.*exceeds configured 5\.00 MB size limit/i);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('detects and blocks tampered plugin code via SHA-256 verification', async () => {
    const lxCode = buildLxMusicV2Source({ name: 'Integrity Source' });
    const imported = await importSingleUrlSource({ rawContent: lxCode });
    const src = imported.sources[0];

    // Tamper with stored pluginCode while keeping original pluginSha256
    const tampered = {
      ...src,
      pluginCode: `${src.pluginCode}\n// malicious injection`,
    };
    clearPluginRuntimeCache(src.id);

    await expect(
      resolveDynamicTrackStream(
        tampered,
        {
          id: 't1',
          title: 'Test',
          artist: 'Artist',
          streamUrl: '',
          sourceId: src.id,
          sourceName: src.name,
          platform: 'kw',
          lazyResolve: true,
        },
        'standard'
      )
    ).rejects.toThrow(/SHA-256 integrity verification failed/i);
  });

  it('isolates host globals inside the plugin sandbox', () => {
    const probeScript = `
      const leaked = [
        typeof window,
        typeof document,
        typeof localStorage,
        typeof sessionStorage,
        typeof indexedDB,
        typeof fetch,
        typeof XMLHttpRequest,
        typeof WebSocket,
        typeof __TAURI__,
        typeof navigator,
        typeof location,
      ];
      if (leaked.some((t) => t !== 'undefined')) {
        throw new Error('Sandbox leak detected: ' + leaked.join(','));
      }
      module.exports = {
        platform: 'SandboxCheck',
        async search() { return { data: [] }; },
      };
    `;
    const info = inspectJsPlugin(probeScript);
    expect(info.name).toBe('SandboxCheck');
    expect(info.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('terminates isolated Web Worker when plugin initialization times out', async () => {
    const terminateMock = vi.fn();
    class HangingWorkerMock {
      onmessage: ((ev: MessageEvent) => void) | null = null;
      onerror: ((ev: ErrorEvent) => void) | null = null;
      postMessage() {
        // Simulates an infinite loop in worker: never responds
      }
      terminate = terminateMock;
    }

    const origWorker = globalThis.Worker;
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    (globalThis as unknown as { Worker: unknown }).Worker = HangingWorkerMock;
    URL.createObjectURL = vi.fn(() => 'blob:mock-worker');
    URL.revokeObjectURL = vi.fn();

    try {
      await expect(
        verifyPluginInWorkerSandbox('while(true){}', { timeoutMs: 500 })
      ).rejects.toThrow(/timed out/i);
      expect(terminateMock).toHaveBeenCalledTimes(1);
    } finally {
      (globalThis as unknown as { Worker: unknown }).Worker = origWorker;
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });

  it('flags decoded size warning above 512 KB without rejecting', () => {
    const check = checkPluginSize(600 * 1024, 'decoded');
    expect(check.ok).toBe(true);
    expect(check.warning?.code).toBe('large-plugin');
  });
});
