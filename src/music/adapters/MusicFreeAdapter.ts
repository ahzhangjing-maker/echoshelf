import type { MusicQuality, MusicSourceConfig } from '../../types/music';
import {
  type AdapterSearchOptions,
  type AdapterSearchResult,
  type EchoAlbum,
  type EchoArtist,
  type EchoPlaylist,
  type EchoSong,
  echoSongToMusicTrack,
  type MusicSourceAdapter,
  musicTrackToEchoSong,
  type PlayableResource,
} from '../core/MusicTypes';
import {
  fetchDynamicAlbumDetail,
  fetchDynamicArtistWorks,
  fetchDynamicPlaylistDetail,
  fetchPluginRecommendSheets,
  fetchPluginTopListDetail,
  fetchPluginTopLists,
  resolveDynamicTrackLyric,
  resolveDynamicTrackStream,
  searchDynamicSource,
} from '../pluginEngine';
import { executeInPluginSandbox } from '../runtime/PluginSandbox';

const MF_STREAM_TTL_MS = 15 * 60 * 1000;

/**
 * Adapter for MusicFree CommonJS plugin protocol (`module.exports`):
 * - `platform`, `author`, `version`, `srcUrl`
 * - `search`, `getMediaSource`, `getLyric`
 * - Optional: `getAlbumInfo`, `getArtistWorks`, `getMusicSheetInfo`, `getTopLists`,
 *   `getTopListDetail`, `getRecommendSheetsByTag`
 * - Unsupported optional methods return null/empty cleanly without fabricating data.
 */
export class MusicFreeAdapter implements MusicSourceAdapter {
  readonly id: string;
  readonly name: string;
  readonly kind = 'musicfree' as const;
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
    if (!this.capabilities.search) return { songs: [], hasMore: false };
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
      expiresAt: Date.now() + MF_STREAM_TTL_MS,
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

  async getAlbumDetail(albumId: string): Promise<EchoAlbum | null> {
    if (!this.capabilities.album) return null;
    return fetchDynamicAlbumDetail(this.source, { id: albumId });
  }

  async getArtistWorks(artistId: string, page = 1): Promise<EchoArtist | null> {
    if (!this.capabilities.artist) return null;
    return fetchDynamicArtistWorks(this.source, { id: artistId }, page);
  }

  async getPlaylistDetail(playlistId: string): Promise<EchoPlaylist | null> {
    if (!this.capabilities.playlist) return null;
    return fetchDynamicPlaylistDetail(this.source, { id: playlistId });
  }

  async getTopLists(): Promise<EchoPlaylist[]> {
    return fetchPluginTopLists(this.source);
  }

  async getTopListDetail(topList: EchoPlaylist, page = 1): Promise<EchoPlaylist | null> {
    return fetchPluginTopListDetail(this.source, topList, page);
  }

  async getRecommendSheets(tag?: string, page = 1): Promise<EchoPlaylist[]> {
    return fetchPluginRecommendSheets(this.source, tag, page);
  }
}

export function createMusicFreeAdapter(source: MusicSourceConfig): MusicFreeAdapter | null {
  if (
    source.type === 'plugin-js' &&
    (source.pluginFormat === 'musicfree' || source.pluginFormat === 'echoshelf' || !source.pluginFormat)
  ) {
    return new MusicFreeAdapter(source);
  }
  return null;
}
