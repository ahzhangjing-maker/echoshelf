// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MusicSourceConfig, MusicTrack } from '../types/music';
import {
  createJsonPlaylistAdapter,
  createLocalMusicAdapter,
  createLXMusicAdapter,
  createM3UAdapter,
  createMusicFreeAdapter,
  createOpenSubsonicAdapter,
  ensureDefaultMusicAdaptersRegistered,
} from './adapters';
import { musicCache } from './core/MusicCache';
import { fetchLyricsUnified } from './core/MusicService';
import { musicTrackToEchoSong } from './core/MusicTypes';
import { resolvePlaybackWithFallback } from './core/PlaybackResolver';
import { aggregateMultiSourceSearch } from './core/SearchAggregator';
import {
  extractOriginSongId,
  normalizeToEchoSong,
  stripEphemeralStreamUrlForStorage,
  verifySongMatchForSwitch,
} from './core/SongNormalizer';
import { buildEchoMusicSourceView, resolveEchoSourceStatus } from './core/SourceHealthMonitor';
import { defaultSourceRegistry } from './core/SourceRegistry';
import { loadSavedMusicSources, loadSavedMusicTracks, saveMusicSources, saveMusicTracks } from './musicStore';
import {
  checkMusicSourceUpdate,
  clearPluginRuntimeCache,
  importSingleUrlSource,
} from './pluginEngine';
import {
  DEFAULT_PLUGIN_MAX_SIZE_BYTES,
  MAX_CONFIGURABLE_PLUGIN_SIZE_BYTES,
  resetPluginSecurityPolicy,
  savePluginSecurityPolicy,
} from './pluginSecurity';
import {
  deletePluginCodeIndependent,
  hydrateLargePluginSources,
  loadPluginCodeIndependent,
} from './runtime/PluginRuntime';
import { executeInPluginSandbox } from './runtime/PluginSandbox';
import { detectPluginFormatFromSource, validatePluginScript } from './runtime/PluginValidator';

const TEST_ORIGIN = 'https://music-test.example';

function makeLxPluginScript(opts: {
  name?: string;
  version?: string;
  padBytes?: number;
  failOnUrl?: boolean;
}): string {
  const name = opts.name ?? 'LX Universal Source';
  const version = opts.version ?? '1.0.0';
  const pad = opts.padBytes ? `/* ${'x'.repeat(opts.padBytes)} */\n` : '';
  return `/**
 * @name ${name}
 * @description LX protocol test source
 * @version ${version}
 * @author EchoShelf QA
 */
${pad}const { EVENT_NAMES, on, send } = globalThis.lx;
on(EVENT_NAMES.request, async ({ source, action, info }) => {
  if (action === 'musicUrl') {
    if (${opts.failOnUrl ? 'true' : 'false'}) throw new Error('LX upstream unavailable');
    if (info.type === 'flac') return '${TEST_ORIGIN}/lx-' + source + '-lossless.flac';
    return '${TEST_ORIGIN}/lx-' + source + '-' + info.type + '.mp3';
  }
  if (action === 'lyric') {
    return { lyric: '[00:00.00]' + (info.musicInfo?.name || 'Song') + ' - LX Lyric' };
  }
  if (action === 'pic') {
    return '${TEST_ORIGIN}/lx-cover.jpg';
  }
});
send(EVENT_NAMES.inited, {
  openDevTools: false,
  sources: {
    kw: { name: 'KW', type: 'music', actions: ['musicUrl', 'lyric', 'pic'], qualitys: ['128k', '320k', 'flac'] },
    wy: { name: 'WY', type: 'music', actions: ['musicUrl', 'lyric'], qualitys: ['128k', '320k'] },
  },
});`;
}

function makeMusicFreePluginScript(opts: {
  platform?: string;
  version?: string;
  padBytes?: number;
  throwOnSearch?: boolean;
  emptyStream?: boolean;
}): string {
  const platform = opts.platform ?? 'MF Universal Source';
  const version = opts.version ?? '2.1.0';
  const pad = opts.padBytes ? `/* ${'y'.repeat(opts.padBytes)} */\n` : '';
  return `${pad}module.exports = {
  platform: ${JSON.stringify(platform)},
  author: 'EchoShelf QA',
  version: ${JSON.stringify(version)},
  srcUrl: '${TEST_ORIGIN}/mf-plugin.js',
  async search(query, page, type) {
    if (${opts.throwOnSearch ? 'true' : 'false'}) throw new Error('MF plugin crashed');
    return {
      isEnd: true,
      data: [
        {
          id: 'mf-101',
          title: query,
          artist: '周杰伦',
          album: '叶惠美',
          duration: 269,
          artwork: '${TEST_ORIGIN}/mf-cover.jpg',
        },
      ],
    };
  },
  async getMediaSource(musicItem, quality) {
    if (${opts.emptyStream ? 'true' : 'false'}) return null;
    if (quality === 'super') return null;
    return { url: '${TEST_ORIGIN}/mf-' + musicItem.id + '-' + quality + '.mp3' };
  },
  async getLyric(musicItem) {
    return { rawLrc: '[00:01.00]' + musicItem.title + ' - MF Lyric' };
  },
  async getTopLists() {
    return [{ title: '热榜', data: [{ id: 'hot-1', title: '飙升榜', coverImg: '${TEST_ORIGIN}/chart.jpg' }] }];
  },
  async getTopListDetail(item) {
    return {
      musicList: [{ id: 'mf-hot-1', title: '晴天', artist: '周杰伦', duration: 269 }],
    };
  },
  async getRecommendSheetsByTag(tag) {
    return { data: [{ id: 'rec-1', title: (tag && tag.title) || '每日推荐', artwork: '${TEST_ORIGIN}/rec.jpg' }] };
  },
};`;
}

describe('Universal Music Engine end-to-end verification', () => {
  beforeEach(() => {
    localStorage.clear();
    clearPluginRuntimeCache();
    musicCache.clearAll();
    resetPluginSecurityPolicy();
    ensureDefaultMusicAdaptersRegistered();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearPluginRuntimeCache();
    musicCache.clearAll();
  });

  it('supports LX Music & MusicFree plugins concurrently, including pic, topLists, recommendSheets, and lyrics cache', async () => {
    const lxImported = await importSingleUrlSource({ rawContent: makeLxPluginScript({}) });
    const mfImported = await importSingleUrlSource({ rawContent: makeMusicFreePluginScript({}) });

    const lxSource = lxImported.sources[0];
    const mfSource = mfImported.sources[0];

    expect(lxSource.pluginFormat).toBe('lx');
    expect(mfSource.pluginFormat).toBe('musicfree');

    const lxAdapter = createLXMusicAdapter(lxSource);
    const mfAdapter = createMusicFreeAdapter(mfSource);
    expect(lxAdapter).not.toBeNull();
    expect(mfAdapter).not.toBeNull();
    expect(defaultSourceRegistry.resolveAdapter(lxSource)?.kind).toBe('lx');
    expect(defaultSourceRegistry.resolveAdapter(mfSource)?.kind).toBe('musicfree');

    // MusicFree search + quality downgrade (lossless -> high) + topLists + recommendSheets
    const mfSearch = await mfAdapter!.searchSongs({ query: '晴天', page: 1, limit: 10 });
    expect(mfSearch.songs).toHaveLength(1);
    const song = mfSearch.songs[0];
    expect(song.originSongId).toBe('mf-101');

    const mfStream = await mfAdapter!.resolvePlayableResource(song, 'lossless');
    expect(mfStream?.url).toBe(`${TEST_ORIGIN}/mf-mf-101-high.mp3`);
    expect(mfStream?.quality).toBe('high');

    const topLists = await mfAdapter!.getTopLists();
    expect(topLists[0]?.title).toBe('飙升榜');
    const topDetail = await mfAdapter!.getTopListDetail(topLists[0]);
    expect(topDetail?.tracks[0]?.title).toBe('晴天');
    const recs = await mfAdapter!.getRecommendSheets('华语');
    expect(recs[0]?.title).toBe('华语');

    // LX Music lossless stream + pic cover + lyric
    const lxSong = { ...song, sourceId: lxSource.id, sourceName: lxSource.name, platform: 'kw', cover: undefined };
    const lxStream = await lxAdapter!.resolvePlayableResource(lxSong, 'lossless');
    expect(lxStream?.url).toBe(`${TEST_ORIGIN}/lx-kw-lossless.flac`);
    expect(await lxAdapter!.getCoverUrl(lxSong)).toBe(`${TEST_ORIGIN}/lx-cover.jpg`);

    // Lyrics fetch + cache hit
    const lrc1 = await fetchLyricsUnified(lxSong, lxSource);
    expect(lrc1).toContain('LX Lyric');
    expect(musicCache.getLyrics(lxSource.id, lxSong.id)).toBe(lrc1);
  });

  it('supports large plugins (5 MB default, up to 10 MB configurable) with independent IndexedDB storage & hydration', async () => {
    expect(DEFAULT_PLUGIN_MAX_SIZE_BYTES).toBe(5 * 1024 * 1024);
    expect(MAX_CONFIGURABLE_PLUGIN_SIZE_BYTES).toBe(10 * 1024 * 1024);

    // 1) 1.2 MB plugin succeeds under default 5 MB limit with advisory warning (> 512 KB)
    const largeScript = makeLxPluginScript({
      name: 'Large 1.2MB LX',
      padBytes: 1.2 * 1024 * 1024,
    });
    const validation = await validatePluginScript(largeScript, { sourceName: 'Large 1.2MB LX' });
    expect(validation.ok).toBe(true);
    expect(validation.detectedFormat).toBe('lx');
    expect(validation.sizeCheck.warning?.code).toBe('large-plugin');

    const imported = await importSingleUrlSource({ rawContent: largeScript });
    const src = imported.sources[0];
    expect(src.pluginSizeBytes).toBeGreaterThan(1024 * 1024);

    // 2) Save via musicStore: offloads large pluginCode to IndexedDB independently, keeping localStorage tiny
    saveMusicSources([src]);
    const rawLocal = localStorage.getItem('echoshelf_music_sources_v1') ?? '';
    expect(rawLocal.length).toBeLessThan(10 * 1024); // metadata only in localStorage!

    // 3) Hydrate back from IndexedDB independently
    const storedCode = await loadPluginCodeIndependent(src.id);
    expect(storedCode?.length).toBe(src.pluginCode?.length);

    const savedMetaOnly = loadSavedMusicSources();
    expect(savedMetaOnly[0].pluginCode).toBeUndefined();
    const hydrated = await hydrateLargePluginSources(savedMetaOnly);
    expect(hydrated[0].pluginCode).toBe(src.pluginCode);

    // 4) Independent delete cleans up IndexedDB without affecting other sources
    await deletePluginCodeIndependent(src.id);
    expect(await loadPluginCodeIndependent(src.id)).toBeUndefined();

    // 5) Raising limit to 10 MB allows >5 MB scripts
    savePluginSecurityPolicy({ maxSizeBytes: 10 * 1024 * 1024 });
    const hugeCheck = await validatePluginScript(makeLxPluginScript({ padBytes: 6 * 1024 * 1024 }));
    expect(hugeCheck.ok).toBe(true);
  });

  it('aggregates multi-source search with error isolation, merging, filtering, sorting, and automatic fallback with strict song verification', async () => {
    const crashingMf = (
      await importSingleUrlSource({
        rawContent: makeMusicFreePluginScript({ platform: 'Broken MF', throwOnSearch: true }),
      })
    ).sources[0];
    const goodMf = (
      await importSingleUrlSource({
        rawContent: makeMusicFreePluginScript({ platform: 'Good MF' }),
      })
    ).sources[0];
    const failingStreamMf = (
      await importSingleUrlSource({
        rawContent: makeMusicFreePluginScript({ platform: 'Empty Stream MF', emptyStream: true }),
      })
    ).sources[0];

    // Multi-source search isolates the crashing plugin while returning results from healthy ones
    const agg = await aggregateMultiSourceSearch([crashingMf, goodMf, failingStreamMf], {
      query: '晴天',
      sortBy: 'title',
      maxConcurrency: 2,
    });
    expect(agg.errors).toHaveLength(1);
    expect(agg.errors[0].sourceId).toBe(crashingMf.id);
    expect(agg.tracks).toHaveLength(1); // deduplicated across Good MF & Empty Stream MF
    expect(agg.tracks[0].alternateSources?.length).toBeGreaterThanOrEqual(1);

    // Multi-factor song verification rejects mismatched artist even with identical title
    expect(
      verifySongMatchForSwitch(
        { title: '晴天', artist: '周杰伦', duration: 269 },
        { title: '晴天', artist: '完全不同的歌手', duration: 269 }
      ).matched
    ).toBe(false);
    expect(
      verifySongMatchForSwitch(
        { title: '晴天', artist: '周杰伦', duration: 269 },
        { title: '晴天', artist: '周杰伦', duration: 271 }
      ).matched
    ).toBe(true);

    // Automatic fallback switches from failingStreamMf to goodMf
    const trackOnBroken: MusicTrack = {
      id: 'mf-101',
      title: '晴天',
      artist: '周杰伦',
      durationSec: 269,
      streamUrl: '',
      sourceId: failingStreamMf.id,
      sourceName: failingStreamMf.name,
      lazyResolve: true,
    };
    const resolved = await resolvePlaybackWithFallback({
      track: trackOnBroken,
      sources: [failingStreamMf, goodMf],
      quality: 'high',
    });
    expect(resolved?.switchedSource).toBe(true);
    expect(resolved?.source.id).toBe(goodMf.id);
    expect(resolved?.resource.url).toContain('/mf-mf-101-high.mp3');
  });

  it('strips ephemeral dynamic stream URLs from storage, supports online/JSON/update check, legacy adapters, and 5-state health monitor', async () => {
    // Ephemeral URL stripping keeps static URLs intact while clearing dynamic lazy URLs
    const dynamicTrack: MusicTrack = {
      id: 'dyn-1',
      title: '稻香',
      artist: '周杰伦',
      streamUrl: 'https://temp-signed.example/1.mp3?token=abc',
      sourceId: 'src-dyn',
      sourceName: 'Dyn',
      lazyResolve: true,
      expiresAt: Date.now() + 60_000,
    };
    const staticTrack: MusicTrack = {
      id: 'm3u-1',
      title: 'Static Song',
      artist: 'Artist',
      streamUrl: 'https://cdn.example/static.mp3',
      sourceId: 'src-m3u',
      sourceName: 'M3U',
    };
    saveMusicTracks([dynamicTrack, staticTrack]);
    const persisted = loadSavedMusicTracks();
    expect(persisted.find((t) => t.id === 'dyn-1')?.streamUrl).toBe('');
    expect(persisted.find((t) => t.id === 'm3u-1')?.streamUrl).toBe('https://cdn.example/static.mp3');
    expect(extractOriginSongId({ id: 'x', rawTrack: { songmid: 'MID-88' } })).toBe('MID-88');
    expect(normalizeToEchoSong(staticTrack).originSongId).toBe('m3u-1');
    expect(stripEphemeralStreamUrlForStorage(staticTrack).streamUrl).toBe('https://cdn.example/static.mp3');

    // Online JS import & update check + JSON manifest import
    const v1Script = makeLxPluginScript({ name: 'Online LX', version: '1.0.0' });
    const v2Script = makeLxPluginScript({ name: 'Online LX', version: '1.2.0' });
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(v1Script, { status: 200 }))
      .mockResolvedValueOnce(new Response(v2Script, { status: 200 }));

    const onlineRes = await importSingleUrlSource({ url: `${TEST_ORIGIN}/online-lx.js` });
    expect(onlineRes.sources[0].version).toBe('1.0.0');
    const updateInfo = await checkMusicSourceUpdate(onlineRes.sources[0]);
    expect(updateInfo.hasUpdate).toBe(true);
    expect(updateInfo.latestVersion).toBe('1.2.0');
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    // Sandbox timeout & exception isolation
    await expect(
      executeInPluginSandbox(
        { sourceId: 'bad', sourceName: 'Bad', action: 'search', timeoutMs: 25 },
        () => new Promise((resolve) => setTimeout(resolve, 200))
      )
    ).rejects.toThrow(/timed out/i);

    // Legacy adapters: Local, OpenSubsonic, M3U, JSON Playlist
    const localSrc: MusicSourceConfig = { id: 'loc', name: 'Local', type: 'local', addedAt: 1, trackCount: 1 };
    const localAdapter = createLocalMusicAdapter(localSrc);
    expect(localAdapter?.kind).toBe('local');
    expect(
      await localAdapter?.resolvePlayableResource(
        musicTrackToEchoSong({ ...staticTrack, streamUrl: 'blob:local-1' }),
        'high'
      )
    ).toEqual({ url: 'blob:local-1', quality: 'high' });

    const subSrc: MusicSourceConfig = {
      id: 'sub',
      name: 'Navidrome',
      type: 'subsonic',
      url: 'https://nav.example',
      addedAt: 1,
      trackCount: 0,
    };
    const m3uSrc: MusicSourceConfig = { id: 'm3u', name: 'M3U', type: 'm3u', url: 'https://a.example/p.m3u', addedAt: 1, trackCount: 0 };
    const jsonSrc: MusicSourceConfig = { id: 'jsn', name: 'JSON', type: 'custom-json', url: 'https://a.example/p.json', addedAt: 1, trackCount: 0 };
    expect(createOpenSubsonicAdapter(subSrc)?.kind).toBe('subsonic');
    expect(createM3UAdapter(m3uSrc)?.kind).toBe('m3u');
    expect(createJsonPlaylistAdapter(jsonSrc)?.kind).toBe('manifest');
    expect(detectPluginFormatFromSource('module.exports = { search() {} }')).toBe('musicfree');

    // 5-state SourceHealthMonitor: normal, error, timeout, disabled, outdated
    expect(resolveEchoSourceStatus({ source: { ...localSrc, enabled: false } })).toBe('disabled');
    expect(resolveEchoSourceStatus({ source: onlineRes.sources[0], updateInfo })).toBe('outdated');
    expect(
      resolveEchoSourceStatus({
        source: localSrc,
        probe: { resolveStatus: 'fail', resolveDetail: 'Request timed out' },
      })
    ).toBe('timeout');
    expect(
      resolveEchoSourceStatus({
        source: localSrc,
        probe: { resolveStatus: 'fail', resolveDetail: 'HTTP 500' },
      })
    ).toBe('error');
    const view = buildEchoMusicSourceView({ source: localSrc });
    expect(view.status).toBe('normal');
  });
});
