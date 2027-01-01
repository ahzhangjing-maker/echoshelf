import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ensureLocaleLoaded } from '../i18n';
import type { MusicSourceConfig } from '../types/music';
import { moveMusicSourceOrder } from './musicStore';
import {
  checkMusicSourceUpdate,
  clearPluginRuntimeCache,
  comparePluginVersions,
  cycleMusicQuality,
  deduplicateSearchTracks,
  diagnoseMusicSourceError,
  filterOnlineSearchTracks,
  findFallbackTrackStream,
  formatPluginSandboxError,
  getEnabledSourcePlatforms,
  getOrderedSourcePlatforms,
  getQualityFallbackChain,
  importSingleUrlSource,
  inspectJsPlugin,
  isLikelyObfuscatedScript,
  mapQualityForPluginFormat,
  parseLxMetadata,
  parseOpenApiManifest,
  parsePluginSubscriptionBundle,
  probeMusicSourceLive,
  promoteSourcePlatform,
  resolveDynamicTrackLyric,
  resolveDynamicTrackStream,
  scoreTrackMatchSimilarity,
  searchDynamicSource,
  searchPublicMusicCatalog,
  toggleSourcePlatform,
} from './pluginEngine';
import * as nativeFetchMod from '../utils/nativeFetch';

const makeUrl = (scheme: 'http' | 'https', host: string, path: string): string =>
  `${scheme}:${'//'} ${host}${path}`.replace(' ', '');

afterEach(() => {
  clearPluginRuntimeCache();
  vi.restoreAllMocks();
});

describe('pluginEngine', () => {
  it('parses LX Music JSDoc metadata headers', () => {
    const script = `/**
 * @name Demo LX Source
 * @description Open test source
 * @version 2.1.0
 * @author EchoTester
 */
lx.send(lx.EVENT_NAMES.inited, { sources: { kw: { actions: ['musicUrl'], qualitys: ['320k'] } } });`;

    expect(parseLxMetadata(script)).toEqual({
      name: 'Demo LX Source',
      description: 'Open test source',
      version: '2.1.0',
      author: 'EchoTester',
    });
  });

  it('executes MusicFree-style JS plugins in an isolated sandbox for search, stream & lyrics', async () => {
    const audioUrl = makeUrl('https', 'cdn.music.example.invalid', '/audio/42.mp3');
    const coverUrl = makeUrl('https', 'cdn.music.example.invalid', '/cover/42.jpg');

    const pluginCode = `
      const hasWindow = typeof window !== 'undefined';
      const hasStorage = typeof localStorage !== 'undefined';
      const hasTauri = typeof __TAURI__ !== 'undefined';
      module.exports = {
        platform: 'OpenFree Demo',
        version: '1.2.0',
        author: 'Tester',
        async search(query, page) {
          if (hasWindow || hasStorage || hasTauri) {
            throw new Error('Sandbox leak detected');
          }
          return {
            isEnd: true,
            data: [
              {
                id: 'song-42',
                title: 'Moonlight ' + query,
                artist: 'Claire',
                album: 'Nocturnes',
                duration: 215,
                artwork: '${coverUrl}',
              },
            ],
          };
        },
        async getMediaSource(item, quality) {
          return { url: '${audioUrl}?q=' + quality + '&id=' + item.id };
        },
        async getLyric() {
          return { rawLrc: '[00:00.00]Moonlight over water' };
        },
      };
    `;

    const info = inspectJsPlugin(pluginCode, {
      sourceUrl: makeUrl('https', 'plugins.example.invalid', '/openfree.js'),
    });
    expect(info.pluginFormat).toBe('musicfree');
    expect(info.name).toBe('OpenFree Demo');
    expect(info.capabilities).toEqual({
      search: true,
      resolveStream: true,
      lyrics: true,
    });

    const imported = await importSingleUrlSource({ rawContent: pluginCode });
    expect(imported.sources).toHaveLength(1);
    const src = imported.sources[0];
    expect(src.type).toBe('plugin-js');

    const results = await searchDynamicSource(src, 'Sonata');
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      title: 'Moonlight Sonata',
      artist: 'Claire',
      album: 'Nocturnes',
      durationSec: 215,
      coverUrl,
      lazyResolve: true,
    });

    const resolvedUrl = await resolveDynamicTrackStream(src, results[0], '320k');
    expect(resolvedUrl).toBe(`${audioUrl}?q=320k&id=song-42`);

    const lrc = await resolveDynamicTrackLyric(src, results[0]);
    expect(lrc).toBe('[00:00.00]Moonlight over water');
  });

  it('supports LX Music custom source scripts with lx.on, lx.send & lx.utils.crypto.md5', async () => {
    const streamTarget = makeUrl('https', 'media.lx.example.invalid', '/track.flac');
    const lxScript = `/**
 * @name LX Test Resolver
 * @version 1.0.3
 * @author LXDev
 */
const { EVENT_NAMES, on, send, utils } = globalThis.lx;
on(EVENT_NAMES.request, async ({ source, action, info }) => {
  if (action === 'musicUrl') {
    const sig = utils.crypto.md5(source + ':' + info.musicInfo.id);
    return '${streamTarget}?sig=' + sig + '&type=' + info.type;
  }
  return '';
});
send(EVENT_NAMES.inited, {
  sources: {
    kw: { actions: ['musicUrl'], qualitys: ['128k', '320k', 'flac'] },
    wy: { actions: ['musicUrl'], qualitys: ['128k', '320k'] },
  },
});`;

    const imported = await importSingleUrlSource({ rawContent: lxScript });
    expect(imported.sources).toHaveLength(1);
    const src = imported.sources[0];
    expect(src.type).toBe('plugin-js');
    expect(src.pluginFormat).toBe('lx');
    expect(src.name).toBe('LX Test Resolver');
    expect(src.supportedPlatforms).toEqual(['kw', 'wy']);
    expect(src.capabilities).toEqual({
      search: false,
      resolveStream: true,
      lyrics: false,
    });

    const resolved = await resolveDynamicTrackStream(
      src,
      {
        id: 't1',
        title: 'River Flows',
        artist: 'Yiruma',
        streamUrl: '',
        sourceId: src.id,
        sourceName: src.name,
        platform: 'kw',
        rawTrack: { id: 'abc123' },
        lazyResolve: true,
      },
      'flac'
    );
    expect(resolved).toMatch(new RegExp(`^${streamTarget.replace('.', '\\.')}\\?sig=[0-9a-f]{32}&type=flac$`));
  });

  it('parses Open JSON API manifests, searches, resolves streams & blocks SSRF', async () => {
    const apiBase = makeUrl('https', 'api.openmusic.example.invalid', '');
    const manifestJson = JSON.stringify({
      name: 'Self-Hosted Open API',
      version: '1.0.0',
      searchUrl: `${apiBase}/search?q={{query}}&page={{page}}`,
      tracksPath: 'data.songs',
      streamUrl: `${apiBase}/stream/{{id}}?q={{quality}}`,
      streamField: 'data.url',
      lyricUrl: `${apiBase}/lyric/{{id}}`,
      lyricField: 'lrc',
    });

    const parsed = parseOpenApiManifest(manifestJson, { sourceUrl: `${apiBase}/manifest.json` });
    expect(parsed?.name).toBe('Self-Hosted Open API');

    // Public manifest pointing to localhost must be rejected (SSRF protection)
    const ssrfManifest = JSON.stringify({
      name: 'Bad Manifest',
      searchUrl: makeUrl('http', '127.0.0.1:9000', '/search?q={{query}}'),
    });
    expect(() =>
      parseOpenApiManifest(ssrfManifest, {
        sourceUrl: makeUrl('https', 'public.example.invalid', '/manifest.json'),
      })
    ).toThrow(/blocked/i);

    const resolvedAudio = `${apiBase}/files/song-9.mp3`;
    vi.spyOn(nativeFetchMod, 'nativeFetch').mockImplementation(async (url: string) => {
      if (url.includes('/search?q=jazz')) {
        return new Response(
          JSON.stringify({
            data: {
              songs: [
                {
                  id: '9',
                  name: 'Blue in Green',
                  ar: [{ name: 'Miles Davis' }],
                  al: { name: 'Kind of Blue' },
                  dt: 337000,
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/stream/9')) {
        return new Response(JSON.stringify({ data: { url: resolvedAudio } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/lyric/9')) {
        return new Response(JSON.stringify({ lrc: '[00:05.00]Instrumental jazz' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Not found', { status: 404 });
    });

    const imported = await importSingleUrlSource({ rawContent: manifestJson });
    expect(imported.sources).toHaveLength(1);
    const src = imported.sources[0];
    expect(src.type).toBe('api-manifest');

    const tracks = await searchDynamicSource(src, 'jazz');
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({
      title: 'Blue in Green',
      artist: 'Miles Davis',
      album: 'Kind of Blue',
      durationSec: 337,
      lazyResolve: true,
    });

    const stream = await resolveDynamicTrackStream(src, tracks[0], '320k');
    expect(stream).toBe(resolvedAudio);

    const lrc = await resolveDynamicTrackLyric(src, tracks[0]);
    expect(lrc).toBe('[00:05.00]Instrumental jazz');
  });

  it('recognizes MusicFree-style subscription bundles and imports all listed plugins', async () => {
    const bundleUrl = makeUrl('https', 'subs.example.invalid', '/plugins.json');
    const pluginAUrl = makeUrl('https', 'subs.example.invalid', '/a.js');
    const bundleRaw = JSON.stringify({
      plugins: [{ name: 'Plugin A', url: 'a.js', version: '0.1.0' }],
    });

    const entries = parsePluginSubscriptionBundle(bundleRaw, bundleUrl);
    expect(entries).toEqual([{ name: 'Plugin A', url: pluginAUrl, version: '0.1.0' }]);

    vi.spyOn(nativeFetchMod, 'nativeFetch').mockImplementation(async (url: string) => {
      if (url === bundleUrl) {
        return new Response(bundleRaw, { status: 200 });
      }
      if (url === pluginAUrl) {
        return new Response(
          `module.exports = { platform: 'Plugin A', async search() { return { data: [] }; }, async getMediaSource() { return { url: '' }; } };`,
          { status: 200 }
        );
      }
      return new Response('Not found', { status: 404 });
    });

    const imported = await importSingleUrlSource({ url: bundleUrl });
    expect(imported.sources).toHaveLength(1);
    expect(imported.sources[0]).toMatchObject({
      name: 'Plugin A',
      type: 'plugin-js',
      url: pluginAUrl,
    });
  });

  it('maps Standard / 320k / Lossless FLAC quality accurately for MusicFree, LX & Open API manifests', async () => {
    expect(cycleMusicQuality('standard')).toBe('high');
    expect(cycleMusicQuality('high')).toBe('lossless');
    expect(cycleMusicQuality('lossless')).toBe('standard');

    expect(mapQualityForPluginFormat('standard', 'musicfree')).toBe('standard');
    expect(mapQualityForPluginFormat('high', 'musicfree')).toBe('high');
    expect(mapQualityForPluginFormat('lossless', 'musicfree')).toBe('super');

    expect(mapQualityForPluginFormat('standard', 'lx')).toBe('128k');
    expect(mapQualityForPluginFormat('high', 'lx')).toBe('320k');
    expect(mapQualityForPluginFormat('lossless', 'lx')).toBe('flac');

    expect(mapQualityForPluginFormat('standard', 'api-manifest')).toBe('standard');
    expect(mapQualityForPluginFormat('high', 'api-manifest')).toBe('320k');
    expect(mapQualityForPluginFormat('lossless', 'api-manifest')).toBe('flac');

    const audioBase = makeUrl('https', 'audio.quality.example.invalid', '/track');

    // 1. MusicFree JS plugin receives standard / high / super
    const mfImported = await importSingleUrlSource({
      rawContent: `
        module.exports = {
          platform: 'MF Quality',
          async getMediaSource(item, quality) {
            return { url: '${audioBase}/mf/' + item.id + '?q=' + quality };
          },
        };
      `,
    });
    const mfSrc = mfImported.sources[0];
    const mfTrack = {
      id: 'm1',
      title: 'T',
      artist: 'A',
      streamUrl: '',
      sourceId: mfSrc.id,
      sourceName: mfSrc.name,
      rawTrack: { id: 'm1' },
      lazyResolve: true,
    };
    expect(await resolveDynamicTrackStream(mfSrc, mfTrack, 'standard')).toBe(
      `${audioBase}/mf/m1?q=standard`
    );
    expect(await resolveDynamicTrackStream(mfSrc, mfTrack, 'high')).toBe(
      `${audioBase}/mf/m1?q=high`
    );
    expect(await resolveDynamicTrackStream(mfSrc, mfTrack, 'lossless')).toBe(
      `${audioBase}/mf/m1?q=super`
    );

    // 2. LX Music script receives 128k / 320k / flac
    const lxImported = await importSingleUrlSource({
      rawContent: `
        lx.on(lx.EVENT_NAMES.request, async ({ info }) => '${audioBase}/lx/' + info.type);
        lx.send(lx.EVENT_NAMES.inited, { sources: { wy: { actions: ['musicUrl'] } } });
      `,
    });
    const lxSrc = lxImported.sources[0];
    const lxTrack = { ...mfTrack, sourceId: lxSrc.id, sourceName: lxSrc.name, platform: 'wy' };
    expect(await resolveDynamicTrackStream(lxSrc, lxTrack, 'standard')).toBe(`${audioBase}/lx/128k`);
    expect(await resolveDynamicTrackStream(lxSrc, lxTrack, 'high')).toBe(`${audioBase}/lx/320k`);
    expect(await resolveDynamicTrackStream(lxSrc, lxTrack, 'lossless')).toBe(`${audioBase}/lx/flac`);

    // 3. Open JSON API manifest receives standard / 320k / flac in {{quality}}
    const apiBase = makeUrl('https', 'api.quality.example.invalid', '');
    const seenUrls: string[] = [];
    vi.spyOn(nativeFetchMod, 'nativeFetch').mockImplementation(async (url: string) => {
      seenUrls.push(url);
      return new Response(JSON.stringify({ url: `${audioBase}/api.flac` }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const apiImported = await importSingleUrlSource({
      rawContent: JSON.stringify({
        name: 'Quality API',
        streamUrl: `${apiBase}/play/{{id}}?q={{quality}}`,
      }),
    });
    const apiSrc = apiImported.sources[0];
    const apiTrack = { ...mfTrack, sourceId: apiSrc.id, sourceName: apiSrc.name };
    await resolveDynamicTrackStream(apiSrc, apiTrack, 'standard');
    await resolveDynamicTrackStream(apiSrc, apiTrack, 'high');
    await resolveDynamicTrackStream(apiSrc, apiTrack, 'lossless');
    expect(seenUrls).toEqual([
      `${apiBase}/play/m1?q=standard`,
      `${apiBase}/play/m1?q=320k`,
      `${apiBase}/play/m1?q=flac`,
    ]);
  });

  it('provides sandboxed Buffer, crypto-js enc.Hex, lx.env/version & lx.utils.buffer hex decoding', async () => {
    const audioBase = makeUrl('https', 'audio.compat.example.invalid', '/play');
    const script = `/**
 * @name LX Compat Check
 * @version 1.0.0
 */
const CryptoJS = require('crypto-js');
const { EVENT_NAMES, on, send, utils, env, version } = globalThis.lx;
on(EVENT_NAMES.request, async ({ info }) => {
  const b64 = Buffer.from(env + ':' + version).toString('base64');
  const hexDecoded = utils.buffer.bufToString(utils.buffer.from('6f6b', 'hex'));
  const hexRoundtrip = CryptoJS.enc.Hex.stringify(CryptoJS.enc.Hex.parse('6162'));
  return '${audioBase}?b64=' + encodeURIComponent(b64) + '&h=' + hexDecoded + '&c=' + hexRoundtrip + '&id=' + info.musicInfo.id;
});
send(EVENT_NAMES.inited, { sources: { kw: { actions: ['musicUrl'] } } });`;

    const imported = await importSingleUrlSource({ rawContent: script });
    const src = imported.sources[0];
    const resolved = await resolveDynamicTrackStream(
      src,
      {
        id: 't-compat',
        title: 'Compat',
        artist: 'Dev',
        streamUrl: '',
        sourceId: src.id,
        sourceName: src.name,
        platform: 'kw',
        rawTrack: { id: '77' },
        lazyResolve: true,
      },
      'high'
    );
    expect(resolved).toContain('&h=ok&c=6162&id=77');
    expect(resolved).toContain(`b64=${encodeURIComponent(btoa('desktop:2.0.0'))}`);
  });

  it('rejects pasted HTML webpages with a clear diagnostic and surfaces subscription failure details', async () => {
    await expect(
      importSingleUrlSource({ rawContent: '<!DOCTYPE html><html><body>GitHub Blob</body></html>' })
    ).rejects.toThrow(/HTML/);

    const bundleUrl = makeUrl('https', 'subs-fail.example.invalid', '/bundle.json');
    const brokenPluginUrl = makeUrl('https', 'subs-fail.example.invalid', '/broken.js');
    vi.spyOn(nativeFetchMod, 'nativeFetch').mockImplementation(async (url: string) => {
      if (url === bundleUrl) {
        return new Response(
          JSON.stringify({ plugins: [{ name: 'Broken Source', url: 'broken.js' }] }),
          { status: 200 }
        );
      }
      if (url === brokenPluginUrl) {
        return new Response('Not Found', { status: 404 });
      }
      return new Response('Not Found', { status: 404 });
    });

    await expect(importSingleUrlSource({ url: bundleUrl })).rejects.toThrow(/Broken Source: HTTP 404/);
  });

  it('converts CSP unsafe-eval errors into a friendly localized diagnostic with a concise original summary', async () => {
    const rawCspMsg =
      `Refused to evaluate a string as JavaScript because 'unsafe-eval' or 'trusted-types-eval' ` +
      `is not an allowed source of script in the following Content Security Policy directive: ` +
      `"script-src 'self' 'sha256-Yhj3VrLUrrXWAwucMC7SK/qjT1PVulXdb3SThtOnuXU='".`;

    const zhErr = formatPluginSandboxError(new EvalError(rawCspMsg), 'zh');
    expect(zhErr.message).toContain('内容安全策略（CSP）');
    expect(zhErr.message).toContain('unsafe-eval');
    expect(zhErr.message).toContain('Refused to evaluate a string as JavaScript');
    expect(zhErr.message).toContain('…');
    expect(zhErr.message.length).toBeLessThan(260);

    await ensureLocaleLoaded('en');
    const enErr = formatPluginSandboxError(new EvalError(rawCspMsg), 'en');
    expect(enErr.message).toContain('Content Security Policy');
    expect(enErr.message).toContain('unsafe-eval');
    expect(enErr.message).toContain('Original error:');

    const regularErr = new TypeError('Cannot read properties of undefined');
    expect(formatPluginSandboxError(regularErr, 'zh')).toBe(regularErr);

    expect(() =>
      inspectJsPlugin(`throw new EvalError("Refused to evaluate a string as JavaScript because 'unsafe-eval' is not allowed");`)
    ).toThrow(/内容安全策略（CSP）/);
  });

  it('keeps Tauri and Web CSP script-src aligned with unsafe-eval while preserving core restrictions', () => {
    const repoRoot = resolve(process.cwd());
    const tauriConf = JSON.parse(
      readFileSync(resolve(repoRoot, 'src-tauri/tauri.conf.json'), 'utf8')
    ) as { app?: { security?: { csp?: string } } };
    const tauriCsp = tauriConf.app?.security?.csp ?? '';
    const tauriScriptSrc = tauriCsp.match(/script-src\s+([^;]+)/)?.[1] ?? '';

    expect(tauriScriptSrc).toContain("'self'");
    expect(tauriScriptSrc).toContain("'unsafe-eval'");
    expect(tauriCsp).toContain("object-src 'none'");
    expect(tauriCsp).toContain("base-uri 'self'");
    expect(tauriCsp).toContain("form-action 'self'");

    const viteConfigText = readFileSync(resolve(repoRoot, 'vite.config.ts'), 'utf8');
    const webScriptSrc = viteConfigText.match(/"script-src\s+([^"]+)"/)?.[1] ?? '';
    expect(webScriptSrc).toContain("'self'");
    expect(webScriptSrc).toContain("'unsafe-eval'");
    expect(viteConfigText).toContain(`"object-src 'none'"`);
    expect(viteConfigText).toContain(`"base-uri 'self'"`);
    expect(viteConfigText).toContain(`"form-action 'self'"`);
  });

  it('automatically downgrades lossless -> high -> standard when higher qualities fail', async () => {
    expect(getQualityFallbackChain('lossless')).toEqual(['lossless', 'high', 'standard']);
    expect(getQualityFallbackChain('high')).toEqual(['high', 'standard']);
    expect(getQualityFallbackChain('standard')).toEqual(['standard']);

    const script = `module.exports = {
      platform: 'DowngradePlugin',
      search: async () => ({ data: [] }),
      getMediaSource: async (item, quality) => {
        if (quality === 'super' || quality === 'high') {
          throw new Error('Quality ' + quality + ' unavailable');
        }
        return { url: 'https://cdn.example.invalid/' + item.id + '-' + quality + '.mp3' };
      }
    };`;

    const imported = await importSingleUrlSource({ rawContent: script, name: 'DowngradeTest' });
    const src = imported.sources[0];
    const downgradedCalls: Array<[string, string]> = [];

    const url = await resolveDynamicTrackStream(
      src,
      {
        id: 't-dg',
        title: '晴天',
        artist: '周杰伦',
        streamUrl: '',
        sourceId: src.id,
        sourceName: src.name,
        rawTrack: { id: 'q1' },
        lazyResolve: true,
      },
      'lossless',
      {
        onDowngrade: (from, to) => downgradedCalls.push([from, to]),
      }
    );

    expect(url).toBe('https://cdn.example.invalid/q1-standard.mp3');
    expect(downgradedCalls).toEqual([['lossless', 'standard']]);
  });

  it('auto-switches to prioritized fallback source on failure and caps attempts to prevent infinite loops', async () => {
    expect(
      scoreTrackMatchSimilarity(
        { title: '晴天', artist: '周杰伦' },
        { title: '晴天 (Live)', artist: '周杰伦' }
      )
    ).toBeGreaterThan(0.8);
    expect(
      scoreTrackMatchSimilarity(
        { title: '晴天', artist: '周杰伦' },
        { title: 'Completely Unrelated Song', artist: 'Someone Else' }
      )
    ).toBeLessThan(0.3);

    const makeFailingSrc = async (name: string) => {
      const code = `module.exports = {
        platform: ${JSON.stringify(name)},
        search: async () => ({ data: [{ id: 'f1', title: '晴天', artist: '周杰伦' }] }),
        getMediaSource: async () => { throw new Error('403 Forbidden'); }
      };`;
      return (await importSingleUrlSource({ rawContent: code, name })).sources[0];
    };

    const makeWorkingSrc = async (name: string) => {
      const code = `module.exports = {
        platform: ${JSON.stringify(name)},
        search: async () => ({ data: [{ id: 'ok1', title: '晴天', artist: '周杰伦' }] }),
        getMediaSource: async (item) => ({ url: 'https://ok.example.invalid/' + item.id + '.mp3' })
      };`;
      return (await importSingleUrlSource({ rawContent: code, name })).sources[0];
    };

    const primary = await makeFailingSrc('PrimarySrc');
    const bad1 = await makeFailingSrc('Backup1');
    const bad2 = await makeFailingSrc('Backup2');
    const bad3 = await makeFailingSrc('Backup3');
    const good4 = await makeWorkingSrc('Backup4');

    // Cap at 3 attempts: good4 is 4th backup so it must NOT be tried (anti-loop guard)
    const failedSet1 = new Set<string>([primary.id]);
    const cappedOutcome = await findFallbackTrackStream({
      track: {
        id: 'tr-1',
        title: '晴天',
        artist: '周杰伦',
        streamUrl: '',
        sourceId: primary.id,
        sourceName: primary.name,
      },
      sources: [primary, bad1, bad2, bad3, good4],
      quality: 'high',
      failedSourceIds: failedSet1,
      maxAttempts: 3,
    });
    expect(cappedOutcome.hit).toBeNull();
    expect(cappedOutcome.attemptedSourceIds).toEqual([bad1.id, bad2.id, bad3.id]);
    expect(failedSet1.has(bad3.id)).toBe(true);
    expect(failedSet1.has(good4.id)).toBe(false);

    // When working source is within top 3 backups, auto-switch succeeds seamlessly
    const failedSet2 = new Set<string>([primary.id]);
    const successOutcome = await findFallbackTrackStream({
      track: {
        id: 'tr-1',
        title: '晴天',
        artist: '周杰伦',
        streamUrl: '',
        sourceId: primary.id,
        sourceName: primary.name,
      },
      sources: [primary, bad1, good4, bad2],
      quality: 'high',
      failedSourceIds: failedSet2,
      maxAttempts: 3,
    });
    expect(successOutcome.hit).not.toBeNull();
    expect(successOutcome.hit?.source.id).toBe(good4.id);
    expect(successOutcome.hit?.streamUrl).toBe('https://ok.example.invalid/ok1.mp3');
    expect(successOutcome.attemptedSourceIds).toEqual([bad1.id, good4.id]);
  });

  it('compares plugin versions, checks remote updates, reorders source priority, and distinguishes URL vs live resolve probe', async () => {
    expect(comparePluginVersions('1.2.0', '1.10.0')).toBe(1);
    expect(comparePluginVersions('v2.0.1', '2.0.1')).toBe(0);
    expect(comparePluginVersions('2.1.0', '2.0.9')).toBe(-1);

    const pluginUrl = makeUrl('https', 'plugins.example.invalid', '/demo.js');
    const v1Code = `/**
 * @name Demo Update Src
 * @version 1.0.0
 */
module.exports = {
  platform: 'Demo',
  search: async () => ({ data: [{ id: 'p1', title: '晴天', artist: '周杰伦' }] }),
  getMediaSource: async () => ({ url: 'https://cdn.example.invalid/p1.mp3' })
};`;
    const v2Code = `/**
 * @name Demo Update Src
 * @version 1.2.0
 */
module.exports = {
  platform: 'Demo',
  search: async () => ({ data: [{ id: 'p1', title: '晴天', artist: '周杰伦' }] }),
  getMediaSource: async () => ({ url: 'https://cdn.example.invalid/p1-v2.mp3' })
};`;

    vi.spyOn(nativeFetchMod, 'nativeFetch').mockImplementation(async (url: string) => {
      if (url === pluginUrl) {
        return new Response(v2Code, { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    });

    const imported = await importSingleUrlSource({ rawContent: v1Code, name: 'Demo Update Src' });
    const src1 = { ...imported.sources[0], url: pluginUrl };
    const src2 = { ...src1, id: 'src-2', name: 'Second Src' };

    // Priority reordering
    const movedUp = moveMusicSourceOrder([src1, src2], src2.id, 'up');
    expect(movedUp.map((s) => s.id)).toEqual([src2.id, src1.id]);

    // Update check detects 1.0.0 -> 1.2.0
    const updateInfo = await checkMusicSourceUpdate(src1);
    expect(updateInfo.hasUpdate).toBe(true);
    expect(updateInfo.currentVersion).toBe('1.0.0');
    expect(updateInfo.latestVersion).toBe('1.2.0');
    expect(updateInfo.updatedSource?.version).toBe('1.2.0');

    // Live probe distinguishes script URL reachability from end-to-end search+resolve
    const probeOk = await probeMusicSourceLive(src1);
    expect(probeOk.urlReachable).toBe(true);
    expect(probeOk.resolveStatus).toBe('ok');

    // If URL is reachable but stream fails, urlReachable is true while resolveStatus is fail
    const brokenCode = `module.exports = {
      platform: 'Broken',
      search: async () => ({ data: [{ id: 'b1', title: '晴天', artist: '周杰伦' }] }),
      getMediaSource: async () => { throw new Error('403'); }
    };`;
    const brokenSrc = {
      ...(await importSingleUrlSource({ rawContent: brokenCode, name: 'Broken' })).sources[0],
      url: pluginUrl,
    };
    const probeFail = await probeMusicSourceLive(brokenSrc);
    expect(probeFail.urlReachable).toBe(true);
    expect(probeFail.resolveStatus).toBe('fail');
  });

  it('deduplicates multi-source search results by normalized title+artist while keeping Live versions separate and supporting platform/source filtering', () => {
    const tracks = [
      {
        id: 'a1',
        title: '晴天',
        artist: '周杰伦',
        streamUrl: '',
        sourceId: 'src-low',
        sourceName: 'LowPrioritySrc',
        platform: 'wy',
      },
      {
        id: 'b1',
        title: '晴天',
        artist: '周杰伦',
        streamUrl: '',
        sourceId: 'src-high',
        sourceName: 'HighPrioritySrc',
        platform: 'tx',
      },
      {
        id: 'b1-live',
        title: '晴天 (Live)',
        artist: '周杰伦',
        streamUrl: '',
        sourceId: 'src-high',
        sourceName: 'HighPrioritySrc',
        platform: 'tx',
      },
      {
        id: 'b2',
        title: '稻香',
        artist: '周杰伦',
        streamUrl: '',
        sourceId: 'src-high',
        sourceName: 'HighPrioritySrc',
        platform: 'kw',
      },
    ];

    const groups = deduplicateSearchTracks(tracks, ['src-high', 'src-low']);
    // Studio "晴天" merges (b1 wins over a1), while "晴天 (Live)" and "稻香" stay separate => 3 groups
    expect(groups).toHaveLength(3);
    expect(groups[0].primary.id).toBe('b1');
    expect(groups[0].alternatives.map((a) => a.id)).toEqual(['a1']);
    expect(groups[0].platforms).toEqual(['wy', 'tx']);
    expect(groups[1].primary.id).toBe('b1-live');
    expect(groups[2].primary.id).toBe('b2');

    // Platform & source filters operate cleanly on the raw results
    expect(filterOnlineSearchTracks(tracks, { platform: 'WY' }).map((t) => t.id)).toEqual(['a1']);
    expect(filterOnlineSearchTracks(tracks, { sourceId: 'src-high' }).map((t) => t.id)).toEqual([
      'b1',
      'b1-live',
      'b2',
    ]);
  });

  it('classifies Load failed, timeout, HTML page, obfuscated scripts, and empty LX platforms into actionable diagnostics', () => {
    expect(diagnoseMusicSourceError(new TypeError('Load failed'), 'zh')).toContain('CORS');
    expect(diagnoseMusicSourceError(new DOMException('Request timed out after 1000ms', 'TimeoutError'), 'zh')).toContain(
      '超时'
    );
    expect(diagnoseMusicSourceError(new Error('<!doctype html><html>404</html>'), 'zh')).toContain(
      'HTML'
    );
    const obfCode = 'var _0x1a2b = ["a","b"]; eval(function(p,a,c,k,e,d){return p}());';
    expect(isLikelyObfuscatedScript(obfCode)).toBe(true);
    expect(diagnoseMusicSourceError(new ReferenceError('_0x1a2b is not defined'), 'zh', obfCode)).toContain(
      '混淆'
    );

    const emptyPlatformLx = `
      lx.on(lx.EVENT_NAMES.request, async () => '');
      lx.send(lx.EVENT_NAMES.inited, { sources: {} });
    `;
    expect(() => inspectJsPlugin(emptyPlatformLx)).toThrow(/未声明任何可用音乐平台|no usable music platforms/i);
  });

  it('imports valid plugins from plugins.json subscription bundle while fault-tolerantly skipping bad/obfuscated entries', async () => {
    const validUrl = makeUrl('https', 'plugins.example.invalid', '/good-lx.js');
    const htmlUrl = makeUrl('https', 'plugins.example.invalid', '/github-page.js');
    const obfUrl = makeUrl('https', 'plugins.example.invalid', '/obf.js');

    const bundleJson = JSON.stringify({
      plugins: [
        { name: 'GoodLX', url: validUrl, version: '1.0.0' },
        { name: 'HtmlPage', url: htmlUrl },
        { name: 'ObfScript', url: obfUrl },
      ],
    });

    vi.spyOn(nativeFetchMod, 'nativeFetch').mockImplementation(async (url) => {
      if (url === validUrl) {
        return new Response(
          `/**
            * @name GoodLX
            * @version 1.0.0
            */
           lx.on(lx.EVENT_NAMES.request, async () => 'https://cdn.example.invalid/a.mp3');
           lx.send(lx.EVENT_NAMES.inited, { sources: { kw: { actions: ['musicUrl'], qualitys: ['320k'] }, tx: { actions: ['musicUrl'], qualitys: ['320k'] } } });`,
          { status: 200 }
        );
      }
      if (url === htmlUrl) {
        return new Response('<!DOCTYPE html><html><body>GitHub Page</body></html>', { status: 200 });
      }
      return new Response('var _0x9f1a = []; _0x9f1a.missing();', { status: 200 });
    });

    const imported = await importSingleUrlSource({ rawContent: bundleJson });
    expect(imported.sources).toHaveLength(1);
    expect(imported.sources[0].name).toBe('GoodLX');
    expect(imported.sources[0].supportedPlatforms).toEqual(['kw', 'tx']);
    expect(imported.skipped).toHaveLength(2);
    expect(imported.skipped?.[0].name).toBe('HtmlPage');
    expect(imported.skipped?.[0].reason).toMatch(/HTML/i);
    expect(imported.skipped?.[1].name).toBe('ObfScript');
    expect(imported.skipped?.[1].reason).toMatch(/混淆|obfuscated/i);
  });

  it('pairs public catalog search with a resolve-only LX source and falls back across prioritized LX resolvers', async () => {
    const audioUrl = makeUrl('https', 'cdn.example.invalid', '/qingtian.mp3');
    const lxSource = {
      id: 'lx-1',
      name: 'LX Primary',
      type: 'plugin-js' as const,
      pluginFormat: 'lx' as const,
      supportedPlatforms: ['kw', 'tx'],
      capabilities: { search: false, resolveStream: true, lyrics: false },
      pluginCode: `
        lx.on(lx.EVENT_NAMES.request, async ({ source, action, info }) => {
          if (action === 'musicUrl') return '${audioUrl}?src=' + source + '&q=' + info.type;
          return '';
        });
        lx.send(lx.EVENT_NAMES.inited, { sources: { kw: { actions: ['musicUrl'], qualitys: ['128k', '320k'] }, tx: { actions: ['musicUrl'], qualitys: ['128k'] } } });
      `,
      addedAt: 1,
      trackCount: 0,
    };

    vi.spyOn(nativeFetchMod, 'nativeFetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          results: [
            {
              trackId: 1001,
              trackName: '晴天',
              artistName: '周杰伦',
              collectionName: '叶惠美',
              trackTimeMillis: 269000,
              artworkUrl100: 'https://img.example.invalid/100x100bb.jpg',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const tracks = await searchPublicMusicCatalog('晴天', lxSource, 10);
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({
      title: '晴天',
      artist: '周杰伦',
      sourceId: 'lx-1',
      platform: 'kw',
      lazyResolve: true,
    });

    const stream = await resolveDynamicTrackStream(lxSource, tracks[0], 'high');
    expect(stream).toBe(`${audioUrl}?src=kw&q=320k`);

    // Fallback also picks up prioritized resolve-only LX sources when search-only source has no stream
    const fallbackOutcome = await findFallbackTrackStream({
      track: { ...tracks[0], sourceId: 'search-only-src', streamUrl: '' },
      sources: [lxSource],
      quality: 'standard',
      failedSourceIds: new Set(['search-only-src']),
    });
    expect(fallbackOutcome.hit?.source.id).toBe('lx-1');
    expect(fallbackOutcome.hit?.streamUrl).toBe(`${audioUrl}?src=kw&q=128k`);
  });

  it('supports per-platform enable/disable toggles, priority promotion, and silent cross-platform fallback', async () => {
    const txUrl = makeUrl('https', 'cdn.example.invalid', '/tx-hit.mp3');
    let lxSource: MusicSourceConfig = {
      id: 'lx-multi',
      name: 'LX Multi',
      type: 'plugin-js' as const,
      pluginFormat: 'lx' as const,
      supportedPlatforms: ['kw', 'kg', 'tx'],
      capabilities: { search: false, resolveStream: true, lyrics: false },
      pluginCode: `
        lx.on(lx.EVENT_NAMES.request, async ({ source, action }) => {
          if (action === 'musicUrl' && source === 'tx') return '${txUrl}';
          throw new Error('Platform unavailable: ' + source);
        });
        lx.send(lx.EVENT_NAMES.inited, {
          sources: {
            kw: { actions: ['musicUrl'], qualitys: ['128k'] },
            kg: { actions: ['musicUrl'], qualitys: ['128k'] },
            tx: { actions: ['musicUrl'], qualitys: ['128k'] },
          },
        });
      `,
      addedAt: 1,
      trackCount: 0,
    };

    // Disable kg and promote tx
    lxSource = toggleSourcePlatform(lxSource, 'kg');
    expect(getEnabledSourcePlatforms(lxSource)).toEqual(['kw', 'tx']);
    lxSource = promoteSourcePlatform(lxSource, 'tx');
    expect(getOrderedSourcePlatforms(lxSource)).toEqual(['tx', 'kw', 'kg']);
    expect(getEnabledSourcePlatforms(lxSource)).toEqual(['tx', 'kw']);

    // Even when track prefers kw (which fails), silent fallback resolves via enabled tx
    const resolved = await resolveDynamicTrackStream(
      lxSource,
      {
        id: 't1',
        title: '稻香',
        artist: '周杰伦',
        streamUrl: '',
        sourceId: 'lx-multi',
        sourceName: 'LX Multi',
        platform: 'kw',
        lazyResolve: true,
      },
      'high'
    );
    expect(resolved).toBe(txUrl);

    // Disabling all platforms produces a clear no-platform error
    let allDisabled = toggleSourcePlatform(lxSource, 'tx');
    allDisabled = toggleSourcePlatform(allDisabled, 'kw');
    expect(getEnabledSourcePlatforms(allDisabled)).toEqual([]);
    await expect(
      resolveDynamicTrackStream(
        allDisabled,
        {
          id: 't1',
          title: '稻香',
          artist: '周杰伦',
          streamUrl: '',
          sourceId: 'lx-multi',
          sourceName: 'LX Multi',
          platform: 'kw',
          lazyResolve: true,
        },
        'standard'
      )
    ).rejects.toThrow(/未声明任何可用音乐平台|no usable music platforms/i);
  });
});
