import { afterEach, describe, expect, it, vi } from 'vitest';
import * as exportHelperMod from '../utils/exportHelper';
import * as nativeFetchMod from '../utils/nativeFetch';
import {
  buildLrcDownloadFilename,
  buildMusicDownloadFilename,
  downloadTrackToLocal,
  inferAudioExtension,
} from './musicDownloadQueue';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('musicDownloadQueue', () => {
  it('formats filenames as Artist - Title.{ext}, sanitizes unsafe chars, and derives matching .lrc name', () => {
    expect(buildMusicDownloadFilename({ artist: '周杰伦', title: '晴天' }, 'flac')).toBe(
      '周杰伦 - 晴天.flac'
    );
    expect(buildMusicDownloadFilename({ artist: 'A/B:C', title: 'Song?*' }, 'mp3')).toBe(
      'A B C - Song.mp3'
    );
    expect(buildMusicDownloadFilename({ artist: '未知歌手', title: '纯音乐' }, 'm4a')).toBe(
      '纯音乐.m4a'
    );
    expect(buildLrcDownloadFilename('周杰伦 - 晴天.flac')).toBe('周杰伦 - 晴天.lrc');
  });

  it('infers audio file extensions from Content-Type and URL path', () => {
    expect(inferAudioExtension('https://cdn.example.invalid/a', 'audio/flac')).toBe('flac');
    expect(inferAudioExtension('https://cdn.example.invalid/song.m4a?sig=1', null)).toBe('m4a');
    expect(inferAudioExtension('https://cdn.example.invalid/stream', 'application/octet-stream')).toBe(
      'mp3'
    );
  });

  it('downloads track audio with progress, exports matching .lrc, and honors AbortSignal cancellation', async () => {
    const audioBytes = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00]);
    vi.spyOn(nativeFetchMod, 'nativeFetch').mockResolvedValueOnce(
      new Response(audioBytes, {
        status: 200,
        headers: { 'Content-Type': 'audio/flac', 'Content-Length': String(audioBytes.byteLength) },
      })
    );
    const binSpy = vi.spyOn(exportHelperMod, 'exportBinaryFile').mockResolvedValue('downloaded');
    const txtSpy = vi.spyOn(exportHelperMod, 'exportTextFile').mockResolvedValue('downloaded');

    const statuses: string[] = [];
    const outcome = await downloadTrackToLocal({
      track: {
        id: 'dl-1',
        title: '晴天',
        artist: '周杰伦',
        streamUrl: 'https://cdn.example.invalid/qingtian',
        lrcContent: '[00:01.00]故事的小黄花',
        sourceId: 'src-1',
        sourceName: 'Demo',
      },
      sources: [],
      quality: 'lossless',
      includeLrc: true,
      onStatus: (status) => statuses.push(status),
    });

    expect(outcome.filename).toBe('周杰伦 - 晴天.flac');
    expect(outcome.lrcExported).toBe(true);
    expect(binSpy).toHaveBeenCalledWith('周杰伦 - 晴天.flac', expect.any(Blob));
    expect(txtSpy).toHaveBeenCalledWith(
      '周杰伦 - 晴天.lrc',
      '[00:01.00]故事的小黄花',
      'text/plain;charset=utf-8'
    );
    expect(statuses).toContain('resolving');
    expect(statuses).toContain('downloading');
    expect(statuses).toContain('done');

    const abortController = new AbortController();
    abortController.abort();
    await expect(
      downloadTrackToLocal({
        track: {
          id: 'dl-2',
          title: '稻香',
          artist: '周杰伦',
          streamUrl: 'https://cdn.example.invalid/daoxiang.mp3',
          sourceId: 'src-1',
          sourceName: 'Demo',
        },
        sources: [],
        quality: 'standard',
        includeLrc: false,
        signal: abortController.signal,
      })
    ).rejects.toThrow(/cancelled/i);
  });

  it('resolves native-open lazy tracks, refreshes expired streams, and forwards stream headers', async () => {
    const audioBytes = new Uint8Array([0x66, 0x4c, 0x61, 0x43, 0x00, 0x00]);
    const fetchSpy = vi
      .spyOn(nativeFetchMod, 'nativeFetch')
      .mockImplementation(async (url, init) => {
        if (String(url).includes('/metadata/arch_symphony')) {
          return new Response(
            JSON.stringify({ files: [{ name: 'symphony.flac' }] }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(audioBytes, {
          status: 200,
          headers: {
            'Content-Type': 'audio/flac',
            'Content-Length': String(audioBytes.byteLength),
            'X-Saw-Referer':
              (init?.headers as Record<string, string> | undefined)?.Referer ?? '',
          },
        });
      });
    vi.spyOn(exportHelperMod, 'exportBinaryFile').mockResolvedValue('downloaded');

    const { createNativeOpenSourceConfig } = await import('./adapters/openMusicAdapters');
    const archiveSource = createNativeOpenSourceConfig('internet-archive');

    const openOutcome = await downloadTrackToLocal({
      track: {
        id: `${archiveSource.id}:arch_symphony`,
        title: 'Symphony',
        artist: 'Orchestra',
        streamUrl: '',
        lazyResolve: true,
        sourceId: archiveSource.id,
        sourceName: archiveSource.name,
        rawTrack: { archiveIdentifier: 'arch_symphony' },
      },
      sources: [archiveSource],
      quality: 'lossless',
      includeLrc: false,
    });
    expect(openOutcome.filename).toBe('Orchestra - Symphony.flac');

    const musicServiceMod = await import('./core/MusicService');
    const resolveSpy = vi
      .spyOn(musicServiceMod, 'resolvePlayableResourceUnified')
      .mockResolvedValueOnce({
        url: 'https://cdn.example.invalid/fresh-stream.mp3',
        quality: 'high',
        headers: { Referer: 'https://origin.example.invalid/' },
      });

    const pluginSource = {
      id: 'plug-1',
      name: 'Demo Plugin',
      type: 'plugin-js' as const,
      enabled: true,
      addedAt: 1000,
      trackCount: 0,
    };

    const refreshedOutcome = await downloadTrackToLocal({
      track: {
        id: 'dl-expired',
        title: '夜曲',
        artist: '周杰伦',
        streamUrl: 'https://cdn.example.invalid/expired-stream.mp3',
        expiresAt: Date.now() - 10_000,
        sourceId: pluginSource.id,
        sourceName: pluginSource.name,
      },
      sources: [pluginSource],
      quality: 'high',
      includeLrc: false,
    });

    expect(resolveSpy).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'dl-expired' }),
      pluginSource,
      'high',
      expect.objectContaining({ forceRefresh: true })
    );
    expect(fetchSpy).toHaveBeenLastCalledWith(
      'https://cdn.example.invalid/fresh-stream.mp3',
      expect.objectContaining({
        headers: { Referer: 'https://origin.example.invalid/' },
      })
    );
    expect(refreshedOutcome.filename).toBe('周杰伦 - 夜曲.flac');
  });
});
