import type { MusicQuality, MusicSourceConfig } from '../../types/music';
import {
  type AdapterSearchOptions,
  type AdapterSearchResult,
  type EchoSong,
  echoSongToMusicTrack,
  type MusicSourceAdapter,
  musicTrackToEchoSong,
  type PlayableResource,
} from '../core/MusicTypes';
import {
  resolveDynamicTrackCover,
  resolveDynamicTrackLyric,
  resolveDynamicTrackStream,
  searchDynamicSource,
} from '../pluginEngine';
import { executeInPluginSandbox } from '../runtime/PluginSandbox';

const LX_STREAM_TTL_MS = 15 * 60 * 1000;

/**
 * Adapter for LX Music (洛雪音乐) custom JS source protocol:
 * - Supports `inited` event capability declaration (`sources` / `actions` / `qualitys`)
 * - Supports `request` event for `musicUrl`, `lyric`, and `pic` (cover)
 * - Supports multi-quality downgrade (`lossless -> high -> standard`)
 * - Preserves original third-party plugin code untouched
 */
export class LXMusicAdapter implements MusicSourceAdapter {
  readonly id: string;
  readonly name: string;
  readonly kind = 'lx' as const;
  readonly capabilities;
  private readonly source: MusicSourceConfig;

  constructor(source: MusicSourceConfig) {
    this.source = source;
    this.id = source.id;
    this.name = source.name;
    this.capabilities = {
      search: Boolean(source.capabilities?.search),
      resolveStream: Boolean(source.capabilities?.resolveStream),
      lyrics: Boolean(source.capabilities?.lyrics),
      album: Boolean(source.capabilities?.album),
      artist: Boolean(source.capabilities?.artist),
      playlist: Boolean(source.capabilities?.playlist),
    };
  }

  async searchSongs(opts: AdapterSearchOptions): Promise<AdapterSearchResult> {
    if (!this.capabilities.search) {
      return { songs: [], hasMore: false };
    }
    const tracks = await executeInPluginSandbox(
      {
        sourceId: this.source.id,
        sourceName: this.source.name,
        action: 'search',
        expectedSha256: this.source.pluginSha256,
        pluginCode: this.source.pluginCode,
      },
      () => searchDynamicSource(this.source, opts.query, opts.page ?? 1, opts.limit ?? 20)
    );
    const songs = tracks.map(musicTrackToEchoSong);
    return { songs, hasMore: songs.length >= (opts.limit ?? 20) };
  }

  async resolvePlayableResource(
    song: EchoSong,
    quality: MusicQuality
  ): Promise<PlayableResource | null> {
    if (!this.capabilities.resolveStream) return null;
    const track = echoSongToMusicTrack(song);
    let actualQuality: MusicQuality = quality;
    const url = await executeInPluginSandbox(
      {
        sourceId: this.source.id,
        sourceName: this.source.name,
        action: 'stream',
        expectedSha256: this.source.pluginSha256,
        pluginCode: this.source.pluginCode,
      },
      () =>
        resolveDynamicTrackStream(this.source, track, quality, {
          allowDowngrade: true,
          onDowngrade: (_from, to) => {
            actualQuality = to;
          },
        })
    );
    if (!url) return null;
    return {
      url,
      quality: actualQuality,
      headers: track.headers,
      expiresAt: Date.now() + LX_STREAM_TTL_MS,
    };
  }

  async fetchLyrics(song: EchoSong): Promise<string | null> {
    if (!this.capabilities.lyrics) return null;
    const track = echoSongToMusicTrack(song);
    const lrc = await executeInPluginSandbox(
      {
        sourceId: this.source.id,
        sourceName: this.source.name,
        action: 'lyrics',
        expectedSha256: this.source.pluginSha256,
        pluginCode: this.source.pluginCode,
      },
      () => resolveDynamicTrackLyric(this.source, track)
    );
    return lrc?.trim() ? lrc : null;
  }

  async getCoverUrl(song: EchoSong): Promise<string | null> {
    if (song.cover) return song.cover;
    const track = echoSongToMusicTrack(song);
    const pic = await resolveDynamicTrackCover(this.source, track);
    return pic ?? null;
  }
}

export function createLXMusicAdapter(source: MusicSourceConfig): LXMusicAdapter | null {
  if (source.type === 'plugin-js' && source.pluginFormat === 'lx') {
    return new LXMusicAdapter(source);
  }
  return null;
}
