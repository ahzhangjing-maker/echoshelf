import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MusicSourceConfig } from '../types/music';
import {
  createAudiusAdapter,
  createInternetArchiveAdapter,
  createNativeOpenSourceConfig,
} from './adapters/openMusicAdapters';
import { SOURCE_PLAZA_CATALOG } from './adapters/sourceCatalog';
import { MusicCacheStore, musicCache } from './core/MusicCache';
import {
  STREAM_REFRESH_BUFFER_MS,
  isTrackStreamExpired,
  resolveTrackOnSpecificSource,
} from './core/MusicService';
import {
  type EchoSong,
  echoSongToMusicTrack,
  musicTrackToEchoSong,
} from './core/MusicTypes';
import {
  diagnoseAllMusicSources,
  diagnoseMusicSource,
} from './diagnostics/SourceHealthCheck';
import {
  appendPluginLog,
  applyPluginVersionRollback,
  clearPluginLogs,
  getPluginLogs,
  listPluginVersionHistory,
  mergeUpdatedSourcePreservingConfig,
  recordPluginVersionSnapshot,
  resetPluginRegistryForTest,
  toggleMusicSourceEnabled,
} from './plugin/PluginRegistry';
import {
  deduplicateSearchTracks,
  fetchDynamicAlbumDetail,
  fetchDynamicArtistWorks,
  fetchDynamicPlaylistDetail,
  findFallbackTrackStream,
  importSingleUrlSource,
  probeAllMusicSourcesConcurrent,
  probeMusicSourceLive,
  searchDynamicSource,
} from './pluginEngine';
import {
  extractSongVersionSignature,
  filterTracksBySourceAndQuality,
  mergeMultiSourceSongs,
  mergeTrackPages,
  retrySingleSourceSearch,
  searchMultiSources,
} from './search/MultiSourceSearch';

const TEST_CDN = ['https:', '', 'cdn.echoshelf.test'].join('/');

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('EchoShelf Music Source Center (P1-P6)', () => {
  beforeEach(() => {
    musicCache.clearAll();
    resetPluginRegistryForTest();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('P1: converts between EchoSong and MusicTrack and respects PlayableResource expiresAt in MusicCache', () => {
    const song: EchoSong = {
      id: 'native:audius:trk1',
      sourceId: 'native:audius',
      sourceName: 'Audius',
      title: 'Midnight Echo',
      artist: 'Nova',
      album: 'Neon',
      duration: 215,
      quality: 'lossless',
      availableQualities: ['high', 'lossless'],
      isrc: 'USRC17607839',
      playable: true,
      copyrightStatus: 'free',
      streamUrl: `${TEST_CDN}/midnight.flac`,
    };
    const track = echoSongToMusicTrack(song);
    const roundTrip = musicTrackToEchoSong(track);
    expect(roundTrip.id).toBe(song.id);
    expect(roundTrip.isrc).toBe('USRC17607839');
    expect(roundTrip.quality).toBe('lossless');

    const cache = new MusicCacheStore();
    const now = 1_000_000;
    cache.setStream(
      'src1',
      'song1',
      'high',
      { url: `${TEST_CDN}/a.mp3`, quality: 'high', expiresAt: now + 60_000 },
      now
    );
    expect(cache.getStream('src1', 'song1', 'high', now + 10_000)?.url).toBe(`${TEST_CDN}/a.mp3`);
    // Within 20s expiry safety buffer -> forces refresh
    expect(cache.getStream('src1', 'song1', 'high', now + 45_000)).toBeUndefined();

    cache.setSearch('src1', 'echo', 1, 20, [song], 60_000, now);
    expect(cache.getSearch('src1', 'echo', 1, 20, now + 1000)).toHaveLength(1);
    cache.invalidateSource('src1');
    expect(cache.getSearch('src1', 'echo', 1, 20, now + 1000)).toBeUndefined();
  });

  it('P2: records plugin version snapshots, rolls back cleanly, preserves user config, and tracks logs', () => {
    const v1: MusicSourceConfig = {
      id: 'plug_1',
      name: 'LX Demo',
      type: 'plugin-js',
      enabled: true,
      version: '1.0.0',
      pluginCode: '// v1',
      pluginSha256: 'aaaa1111',
      disabledPlatforms: ['mg'],
      platformPriority: ['tx', 'wy'],
      addedAt: 1000,
      trackCount: 0,
    };

    recordPluginVersionSnapshot(v1);
    expect(listPluginVersionHistory('plug_1')).toHaveLength(1);

    const updatedRaw: MusicSourceConfig = {
      id: 'plug_new',
      name: 'LX Demo',
      type: 'plugin-js',
      version: '2.0.0',
      pluginCode: '// v2',
      pluginSha256: 'bbbb2222',
      addedAt: 2000,
      trackCount: 0,
    };
    const merged = mergeUpdatedSourcePreservingConfig(v1, updatedRaw);
    expect(merged.id).toBe('plug_1');
    expect(merged.version).toBe('2.0.0');
    expect(merged.disabledPlatforms).toEqual(['mg']);
    expect(merged.platformPriority).toEqual(['tx', 'wy']);
    expect(merged.addedAt).toBe(1000);

    const rolled = applyPluginVersionRollback(merged, 0);
    expect(rolled?.rolledBack.version).toBe('1.0.0');
    expect(rolled?.rolledBack.pluginCode).toBe('// v1');
    expect(rolled?.rolledBack.disabledPlatforms).toEqual(['mg']);

    const toggled = toggleMusicSourceEnabled([rolled!.rolledBack], 'plug_1');
    expect(toggled[0].enabled).toBe(false);

    appendPluginLog({
      sourceId: 'plug_1',
      sourceName: 'LX Demo',
      action: 'search',
      ok: true,
      latencyMs: 42,
      message: 'Found 5 songs',
    });
    expect(getPluginLogs('plug_1').length).toBeGreaterThanOrEqual(2);
    clearPluginLogs('plug_1');
    expect(getPluginLogs('plug_1')).toHaveLength(0);
  });

  it('P3: Audius & Internet Archive official open adapters search and resolve streams cleanly', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/v1/tracks/search')) {
        return makeJsonResponse({
          data: [
            {
              id: 'aud-99',
              title: 'Starlight Synth',
              duration: 188,
              is_streamable: true,
              genre: 'Electronic',
              user: { name: 'SynthWave' },
              artwork: { '480x480': `${TEST_CDN}/cover.jpg` },
            },
          ],
        });
      }
      if (url.includes('advancedsearch.php')) {
        return makeJsonResponse({
          response: {
            numFound: 1,
            docs: [{ identifier: 'beethoven_symphony_9', title: 'Symphony No. 9', creator: 'Beethoven' }],
          },
        });
      }
      if (url.includes('/metadata/beethoven_symphony_9')) {
        return makeJsonResponse({
          files: [{ name: '01_allegro.flac' }, { name: '01_allegro.mp3' }],
        });
      }
      return makeJsonResponse({}, 404);
    });

    const audiusCfg = createNativeOpenSourceConfig('audius');
    const audius = createAudiusAdapter(audiusCfg);
    const audiusRes = await audius.searchSongs!({ query: 'starlight', page: 2, limit: 5 });
    expect(audiusRes.songs).toHaveLength(1);
    expect(audiusRes.songs[0].title).toBe('Starlight Synth');
    expect(audiusRes.songs[0].copyrightStatus).toBe('free');
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('offset=5'),
      expect.anything()
    );
    const audiusStream = await audius.resolvePlayableResource!(audiusRes.songs[0], 'high');
    expect(audiusStream?.url).toContain('/v1/tracks/aud-99/stream');

    const archiveCfg = createNativeOpenSourceConfig('internet-archive');
    const archive = createInternetArchiveAdapter(archiveCfg);
    const archiveRes = await archive.searchSongs!({ query: 'beethoven', limit: 5 });
    expect(archiveRes.songs).toHaveLength(1);
    const flacStream = await archive.resolvePlayableResource!(archiveRes.songs[0], 'lossless');
    expect(flacStream?.url).toContain('01_allegro.flac');
    expect(flacStream?.quality).toBe('lossless');

    expect(SOURCE_PLAZA_CATALOG.length).toBeGreaterThanOrEqual(6);
    fetchSpy.mockRestore();
  });

  it('P4: merges identical recordings via ISRC/title+artist while NEVER collapsing Live/Cover/Remix/Instrumental', () => {
    expect(extractSongVersionSignature('晴天')).toBe('studio');
    expect(extractSongVersionSignature('晴天 (Live)')).toBe('live');
    expect(extractSongVersionSignature('晴天 (翻唱)')).toBe('cover');
    expect(extractSongVersionSignature('晴天 (DJ Remix)')).toBe('remix');
    expect(extractSongVersionSignature('晴天 (伴奏)')).toBe('instrumental');

    const base: Omit<EchoSong, 'id' | 'sourceId' | 'sourceName' | 'title' | 'quality'> = {
      artist: '周杰伦',
      playable: true,
      copyrightStatus: 'unknown',
    };

    const songs: EchoSong[] = [
      { ...base, id: 's1', sourceId: 'srcA', sourceName: 'Source A', title: '晴天', quality: 'high', isrc: 'TWK970300103' },
      { ...base, id: 's2', sourceId: 'srcB', sourceName: 'Source B', title: '晴天', quality: 'lossless', isrc: 'TWK970300103' },
      { ...base, id: 's3', sourceId: 'srcA', sourceName: 'Source A', title: '晴天 (Live 现场版)', quality: 'high' },
      { ...base, id: 's4', sourceId: 'srcB', sourceName: 'Source B', title: '晴天 (翻唱 Cover)', quality: 'standard' },
      { ...base, id: 's5', sourceId: 'srcB', sourceName: 'Source B', title: '晴天 (伴奏)', quality: 'standard' },
    ];

    const merged = mergeMultiSourceSongs(songs, ['srcA', 'srcB']);
    // Studio pair merged into 1, while Live / Cover / Instrumental stay strictly separate => 4 total
    expect(merged).toHaveLength(4);
    const studio = merged.find((m) => m.title === '晴天');
    expect(studio?.alternateSources).toHaveLength(1);
    expect(studio?.availableQualities).toContain('lossless');

    const losslessOnly = filterTracksBySourceAndQuality(merged, { minQuality: 'lossless' });
    expect(losslessOnly).toHaveLength(1);
    expect(losslessOnly[0].title).toBe('晴天');
  });

  it('P4 & P5: runs parallel multi-source search with failure isolation and full source diagnostics', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/v1/tracks/search')) {
        return makeJsonResponse({
          data: [
            {
              id: 't1',
              title: 'Nocturne',
              duration: 200,
              is_streamable: true,
              user: { name: 'Chopin' },
            },
          ],
        });
      }
      if (url.includes('advancedsearch.php')) {
        return makeJsonResponse({ error: 'temporary outage' }, 503);
      }
      return makeJsonResponse({}, 404);
    });

    const audius = createNativeOpenSourceConfig('audius');
    const archive = createNativeOpenSourceConfig('internet-archive');
    const disabledAudius: MusicSourceConfig = { ...audius, id: 'native:disabled', enabled: false };

    const res = await searchMultiSources({
      query: 'nocturne',
      sources: [audius, archive, disabledAudius],
      concurrency: 2,
    });
    expect(res.queriedSourceCount).toBe(2); // disabled source skipped
    expect(res.tracks).toHaveLength(1);
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0].sourceId).toBe(archive.id);

    const audiusDiag = await diagnoseMusicSource(audius);
    expect(audiusDiag.status).toBe('healthy');
    expect(audiusDiag.checks.find((c) => c.key === 'search')?.state).toBe('pass');
    expect(audiusDiag.checks.find((c) => c.key === 'stream')?.state).toBe('pass');

    const batchDiag = await diagnoseAllMusicSources([audius, archive]);
    expect(batchDiag[audius.id].status).toBe('healthy');
    expect(batchDiag[archive.id].status).toBe('partial'); // load passed, network/search failed

    const offlineSubsonic: MusicSourceConfig = {
      id: 'sub_offline',
      name: 'Offline Navidrome',
      type: 'subsonic',
      url: 'navidrome.offline.test:4533',
      addedAt: 1000,
      trackCount: 12,
    };
    const subDiag = await diagnoseMusicSource(offlineSubsonic);
    expect(subDiag.checks.find((c) => c.key === 'network')?.state).toBe('fail');
    expect(subDiag.status).toBe('partial');
  });

  it('deduplicateSearchTracks preserves Live/Cover/Remix/Instrumental variants and matches ISRC', () => {
    const tracks = [
      {
        id: 't1',
        title: '七里香',
        artist: '周杰伦',
        streamUrl: `${TEST_CDN}/1.mp3`,
        sourceId: 'srcA',
        sourceName: 'Source A',
        isrc: 'TWK970400102',
      },
      {
        id: 't2',
        title: '七里香',
        artist: '周杰伦',
        streamUrl: `${TEST_CDN}/2.mp3`,
        sourceId: 'srcB',
        sourceName: 'Source B',
        isrc: 'TWK970400102',
      },
      {
        id: 't3',
        title: '七里香 (Live 演唱会)',
        artist: '周杰伦',
        streamUrl: `${TEST_CDN}/3.mp3`,
        sourceId: 'srcA',
        sourceName: 'Source A',
      },
      {
        id: 't4',
        title: '七里香 (翻唱)',
        artist: '周杰伦',
        streamUrl: `${TEST_CDN}/4.mp3`,
        sourceId: 'srcB',
        sourceName: 'Source B',
      },
      {
        id: 't5',
        title: '七里香 (DJ Remix)',
        artist: '周杰伦',
        streamUrl: `${TEST_CDN}/5.mp3`,
        sourceId: 'srcB',
        sourceName: 'Source B',
      },
    ];

    const groups = deduplicateSearchTracks(tracks, ['srcB', 'srcA']);
    expect(groups).toHaveLength(4);
    const studioGroup = groups.find((g) => g.primary.title === '七里香');
    expect(studioGroup?.primary.sourceId).toBe('srcB'); // higher priority wins
    expect(studioGroup?.alternatives).toHaveLength(1);
  });

  it('MusicFree adapter detects album/artist/playlist capabilities and normalizes details without faking unsupported methods', async () => {
    const fullPluginCode = `
      module.exports = {
        platform: 'MF Full Demo',
        version: '1.2.0',
        author: 'Tester',
        async search() { return { isEnd: true, data: [] }; },
        async getMediaSource() { return { url: '${TEST_CDN}/track.mp3' }; },
        async getAlbumInfo(album) {
          return {
            albumItem: { id: album.id, title: 'Fantasy', artist: 'Jay' },
            musicList: [{ id: 'm1', title: 'Track 1', artist: 'Jay', url: '${TEST_CDN}/m1.mp3' }],
          };
        },
        async getArtistWorks(artist) {
          return {
            data: [{ id: 'm2', title: 'Track 2', artist: artist.name || 'Jay', url: '${TEST_CDN}/m2.mp3' }],
          };
        },
        async getMusicSheetInfo(sheet) {
          return {
            sheetItem: { id: sheet.id, title: 'Favorites Mix' },
            musicList: [{ id: 'm3', title: 'Track 3', artist: 'Jay', url: '${TEST_CDN}/m3.mp3' }],
          };
        },
      };
    `;
    const imported = await importSingleUrlSource({ rawContent: fullPluginCode });
    const src = imported.sources[0];
    expect(src.capabilities?.album).toBe(true);
    expect(src.capabilities?.artist).toBe(true);
    expect(src.capabilities?.playlist).toBe(true);

    const album = await fetchDynamicAlbumDetail(src, { id: 'alb1' });
    expect(album?.title).toBe('Fantasy');
    expect(album?.songCount).toBe(1);

    const artist = await fetchDynamicArtistWorks(src, { id: 'art1', name: 'Jay' });
    expect(artist?.name).toBe('Jay');
    expect(artist?.songs).toHaveLength(1);

    const playlist = await fetchDynamicPlaylistDetail(src, { id: 'pl1' });
    expect(playlist?.title).toBe('Favorites Mix');
    expect(playlist?.tracks).toHaveLength(1);

    const minimalPluginCode = `
      module.exports = {
        platform: 'MF Minimal',
        async search() { return { data: [] }; },
      };
    `;
    const minImported = await importSingleUrlSource({ rawContent: minimalPluginCode });
    const minSrc = minImported.sources[0];
    expect(minSrc.capabilities?.album).toBeUndefined();
    expect(await fetchDynamicAlbumDetail(minSrc, { id: 'alb1' })).toBeNull();
    expect(await fetchDynamicArtistWorks(minSrc, { id: 'art1' })).toBeNull();
    expect(await fetchDynamicPlaylistDetail(minSrc, { id: 'pl1' })).toBeNull();
  });

  it('retrySingleSourceSearch recovers a failed source and merges results into existing tracks', async () => {
    let archiveAttempt = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/v1/tracks/search')) {
        return makeJsonResponse({
          data: [
            { id: 't1', title: 'Clair de Lune', duration: 300, is_streamable: true, user: { name: 'Debussy' } },
          ],
        });
      }
      if (url.includes('advancedsearch.php')) {
        archiveAttempt += 1;
        if (archiveAttempt === 1) return makeJsonResponse({ error: 'temporary' }, 503);
        return makeJsonResponse({
          response: {
            numFound: 1,
            docs: [{ identifier: 'clair_live', title: 'Clair de Lune (Live)', creator: 'Debussy' }],
          },
        });
      }
      return makeJsonResponse({}, 404);
    });

    const audius = createNativeOpenSourceConfig('audius');
    const archive = createNativeOpenSourceConfig('internet-archive');
    const initial = await searchMultiSources({ query: 'clair', sources: [audius, archive] });
    expect(initial.tracks).toHaveLength(1);
    expect(initial.errors).toHaveLength(1);

    const retried = await retrySingleSourceSearch({
      source: archive,
      query: 'clair',
      existingTracks: initial.tracks,
      allSources: [audius, archive],
    });
    expect(retried.addedCount).toBe(1);
    expect(retried.tracks).toHaveLength(2); // Studio + Live kept separate

    // Retrying a source on already-merged tracks must preserve existing alternateSources
    const preMergedWithAlt = [
      {
        ...initial.tracks[0],
        alternateSources: [
          {
            sourceId: 'src_existing_alt',
            sourceName: 'Existing Alt',
            track: {
              ...initial.tracks[0],
              id: 'alt-existing-1',
              sourceId: 'src_existing_alt',
              sourceName: 'Existing Alt',
            },
          },
        ],
      },
    ];
    const retriedPreservingAlt = await retrySingleSourceSearch({
      source: archive,
      query: 'clair',
      existingTracks: preMergedWithAlt,
      allSources: [audius, archive],
    });
    const studioTrack = retriedPreservingAlt.tracks.find((tr) => tr.title === 'Clair de Lune');
    expect(studioTrack?.alternateSources?.some((a) => a.sourceId === 'src_existing_alt')).toBe(true);
  });

  it('isTrackStreamExpired respects missing URL, safety buffer, expiration, and blob URLs', () => {
    const now = 5_000_000;
    expect(isTrackStreamExpired({ streamUrl: '' }, now)).toBe(true);
    expect(
      isTrackStreamExpired({ streamUrl: `${TEST_CDN}/a.mp3`, expiresAt: now + 120_000 }, now)
    ).toBe(false);
    expect(
      isTrackStreamExpired(
        {
          streamUrl: `${TEST_CDN}/a.mp3`,
          expiresAt: now + STREAM_REFRESH_BUFFER_MS - 1_000,
        },
        now
      )
    ).toBe(true);
    expect(
      isTrackStreamExpired({ streamUrl: `${TEST_CDN}/a.mp3`, expiresAt: now - 5_000 }, now)
    ).toBe(true);
    expect(
      isTrackStreamExpired(
        { streamUrl: 'blob:https://echoshelf.local/abc', expiresAt: now - 5_000 },
        now
      )
    ).toBe(false);
  });

  it('resolveTrackOnSpecificSource force-refreshes same source and fast-paths alternateSources without extra search', async () => {
    const srcAPlugin = `
      module.exports = {
        platform: 'Source A',
        async search() { return { data: [] }; },
        async getMediaSource(item, quality) {
          return { url: '${TEST_CDN}/a-' + item.id + '-' + quality + '.mp3' };
        },
      };
    `;
    const srcBPlugin = `
      module.exports = {
        platform: 'Source B',
        async search() {
          return { data: [{ id: 'b-search-1', title: 'Blue', artist: 'Kai' }] };
        },
        async getMediaSource(item, quality) {
          return { url: '${TEST_CDN}/b-' + item.id + '-' + quality + '.mp3' };
        },
      };
    `;
    const srcA = (await importSingleUrlSource({ rawContent: srcAPlugin })).sources[0];
    const srcB = (await importSingleUrlSource({ rawContent: srcBPlugin })).sources[0];

    const track = {
      id: 'trk-a',
      title: 'Blue',
      artist: 'Kai',
      streamUrl: `${TEST_CDN}/stale.mp3`,
      sourceId: srcA.id,
      sourceName: srcA.name,
      rawTrack: { id: 'a1', title: 'Blue', artist: 'Kai' },
      expiresAt: Date.now() - 10_000,
      alternateSources: [
        {
          sourceId: srcB.id,
          sourceName: srcB.name,
          track: {
            id: 'trk-b-prematched',
            title: 'Blue',
            artist: 'Kai',
            streamUrl: '',
            sourceId: srcB.id,
            sourceName: srcB.name,
            rawTrack: { id: 'b-pre', title: 'Blue', artist: 'Kai' },
          },
        },
      ],
    };

    // 1. Same-source force refresh updates streamUrl and expiresAt
    const refreshed = await resolveTrackOnSpecificSource({
      track,
      targetSource: srcA,
      quality: 'high',
      forceRefresh: true,
    });
    expect(refreshed?.streamUrl).toBe(`${TEST_CDN}/a-a1-high.mp3`);
    expect(refreshed?.expiresAt).toBeGreaterThan(Date.now());

    // 2. Switching to pre-matched alternate source uses b-pre directly (skips search)
    const switched = await resolveTrackOnSpecificSource({
      track,
      targetSource: srcB,
      quality: 'lossless',
    });
    expect(switched?.streamUrl).toBe(`${TEST_CDN}/b-b-pre-super.mp3`);
    expect(switched?.source.id).toBe(srcB.id);
    expect(switched?.expiresAt).toBeGreaterThan(Date.now());

    // 3. Fallback resolver also fast-paths alternateSources and populates expiresAt
    const fallback = await findFallbackTrackStream({
      track,
      sources: [srcA, srcB],
      quality: 'high',
      failedSourceIds: new Set([srcA.id]),
    });
    expect(fallback.hit?.source.id).toBe(srcB.id);
    expect(fallback.hit?.streamUrl).toBe(`${TEST_CDN}/b-b-pre-high.mp3`);
    expect(fallback.hit?.expiresAt).toBeGreaterThan(Date.now());
  });

  it('mergeTrackPages deduplicates cross-page overlaps into alternateSources and counts only net new tracks', () => {
    const page1 = mergeMultiSourceSongs(
      [
        {
          id: 'p1-a',
          sourceId: 'srcA',
          sourceName: 'Source A',
          title: 'Moonlight',
          artist: 'Nova',
          quality: 'high',
          playable: true,
          copyrightStatus: 'free',
          streamUrl: `${TEST_CDN}/p1-a.mp3`,
        },
      ],
      ['srcA', 'srcB']
    );

    const page2Songs: EchoSong[] = [
      {
        id: 'p2-b-dup',
        sourceId: 'srcB',
        sourceName: 'Source B',
        title: 'Moonlight',
        artist: 'Nova',
        quality: 'lossless',
        playable: true,
        copyrightStatus: 'free',
        streamUrl: `${TEST_CDN}/p2-b.flac`,
      },
      {
        id: 'p2-b-new',
        sourceId: 'srcB',
        sourceName: 'Source B',
        title: 'Moonlight (Live)',
        artist: 'Nova',
        quality: 'high',
        playable: true,
        copyrightStatus: 'free',
        streamUrl: `${TEST_CDN}/p2-live.mp3`,
      },
    ];

    const merged = mergeTrackPages(page1, page2Songs, ['srcA', 'srcB']);
    expect(merged.tracks).toHaveLength(2);
    expect(merged.addedCount).toBe(1);
    const studio = merged.tracks.find((tr) => tr.title === 'Moonlight');
    expect(studio?.alternateSources).toHaveLength(1);
    expect(studio?.availableQualities).toContain('lossless');
  });

  it('searchDynamicSource, probeMusicSourceLive, and probeAllMusicSourcesConcurrent support native-open sources and skip disabled sources', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/v1/tracks/search')) {
        return makeJsonResponse({
          data: [
            {
              id: 'aud-probe-1',
              title: 'Piano Sunrise',
              duration: 195,
              is_streamable: true,
              user: { name: 'Clara' },
            },
          ],
        });
      }
      return makeJsonResponse({ ok: true }, 200);
    });

    const audius = createNativeOpenSourceConfig('audius');
    const disabledAudius: MusicSourceConfig = { ...audius, id: 'native:audius:disabled', enabled: false };

    const found = await searchDynamicSource(audius, 'piano', 1, 5);
    expect(found).toHaveLength(1);
    expect(found[0].title).toBe('Piano Sunrise');
    expect(found[0].sourceId).toBe(audius.id);

    const probe = await probeMusicSourceLive(audius);
    expect(probe.resolveStatus).toBe('ok');
    expect(probe.resolveDetail).toContain('Piano Sunrise');
    expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('query=piano'), expect.anything());

    const batch = await probeAllMusicSourcesConcurrent([audius, disabledAudius]);
    expect(Object.keys(batch)).toEqual([audius.id]);
    expect(batch[audius.id].resolveStatus).toBe('ok');
  });

  it('diagnoseMusicSource probes disabled native-open sources with real requests and guards empty Archive queries', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/v1/tracks/search')) {
        return makeJsonResponse({
          data: [
            {
              id: 'aud-locked',
              title: 'Locked Track',
              duration: 180,
              is_streamable: false,
              user: { name: 'Artist A' },
            },
            {
              id: 'aud-playable',
              title: 'Open Piano',
              duration: 210,
              is_streamable: true,
              user: { name: 'Artist B' },
            },
          ],
        });
      }
      return makeJsonResponse({}, 404);
    });

    const disabledAudius: MusicSourceConfig = {
      ...createNativeOpenSourceConfig('audius'),
      enabled: false,
    };
    const report = await diagnoseMusicSource(disabledAudius);
    expect(report.status).toBe('healthy');
    expect(report.checks.find((c) => c.key === 'network')?.state).toBe('pass');
    expect(report.checks.find((c) => c.key === 'search')?.state).toBe('pass');
    expect(report.checks.find((c) => c.key === 'stream')?.state).toBe('pass');
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Punctuation-only query on Internet Archive should short-circuit without firing malformed Lucene HTTP request
    const archive = createInternetArchiveAdapter(createNativeOpenSourceConfig('internet-archive'));
    const emptyRes = await archive.searchSongs!({ query: '():[]""' });
    expect(emptyRes.songs).toEqual([]);
    expect(emptyRes.hasMore).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('searchMultiSources aborts timed-out source fetches via per-source AbortSignal without cancelling healthy sources', async () => {
    vi.useFakeTimers();
    let archiveSignalAborted = false;
    try {
      vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
        const url = String(input);
        if (url.includes('/v1/tracks/search')) {
          return Promise.resolve(
            makeJsonResponse({
              data: [
                {
                  id: 'fast-1',
                  title: 'Fast Track',
                  duration: 180,
                  is_streamable: true,
                  user: { name: 'Fast Artist' },
                },
              ],
            })
          );
        }
        if (url.includes('advancedsearch.php')) {
          return new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener(
              'abort',
              () => {
                archiveSignalAborted = true;
                reject(new DOMException('Aborted', 'AbortError'));
              },
              { once: true }
            );
          });
        }
        return Promise.resolve(makeJsonResponse({}, 404));
      });

      const audius = createNativeOpenSourceConfig('audius');
      const archive = createNativeOpenSourceConfig('internet-archive');

      const searchPromise = searchMultiSources({
        query: 'fast',
        sources: [audius, archive],
        timeoutMs: 2_000,
        concurrency: 2,
      });

      await vi.advanceTimersByTimeAsync(2_100);
      const res = await searchPromise;

      expect(res.cancelled).toBe(false);
      expect(res.tracks).toHaveLength(1);
      expect(res.tracks[0].title).toBe('Fast Track');
      expect(archiveSignalAborted).toBe(true);
      expect(res.errors).toHaveLength(1);
      expect(res.errors[0].sourceId).toBe(archive.id);
    } finally {
      vi.useRealTimers();
    }
  });
});
