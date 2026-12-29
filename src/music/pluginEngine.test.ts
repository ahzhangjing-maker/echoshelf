import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearPluginRuntimeCache,
  importSingleUrlSource,
  inspectJsPlugin,
  parseLxMetadata,
  parseOpenApiManifest,
  parsePluginSubscriptionBundle,
  resolveDynamicTrackLyric,
  resolveDynamicTrackStream,
  searchDynamicSource,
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
});
