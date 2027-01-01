import type { MusicQuality, MusicSourceConfig, MusicTrack } from '../../types/music';
import {
  type AdapterSearchOptions,
  type AdapterSearchResult,
  type EchoSong,
  type MusicSourceAdapter,
  musicTrackToEchoSong,
  type PlayableResource,
} from '../core/MusicTypes';
import { loadSavedMusicTracks } from '../musicStore';

/**
 * Adapter wrapping local imported audio tracks (`type === 'local'`).
 * Preserves full offline playback and instant local metadata search.
 */
export class LocalMusicAdapter implements MusicSourceAdapter {
  readonly id: string;
  readonly name: string;
  readonly kind = 'local' as const;
  readonly capabilities = { search: true, resolveStream: true, lyrics: false };
  private readonly getTracks: () => MusicTrack[];

  constructor(source: MusicSourceConfig, getTracks?: () => MusicTrack[]) {
    this.id = source.id;
    this.name = source.name;
    this.getTracks = getTracks ?? (() => loadSavedMusicTracks().filter((t) => t.sourceId === source.id));
  }

  async searchSongs(opts: AdapterSearchOptions): Promise<AdapterSearchResult> {
    const q = opts.query.trim().toLowerCase();
    const all = this.getTracks();
    const matched = q
      ? all.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.artist.toLowerCase().includes(q) ||
            (t.album ?? '').toLowerCase().includes(q)
        )
      : all;
    const limit = opts.limit ?? 50;
    return {
      songs: matched.slice(0, limit).map(musicTrackToEchoSong),
      hasMore: matched.length > limit,
      total: matched.length,
    };
  }

  async resolvePlayableResource(
    song: EchoSong,
    quality: MusicQuality
  ): Promise<PlayableResource | null> {
    if (!song.streamUrl) return null;
    return { url: song.streamUrl, quality: song.quality ?? quality };
  }
}

export function createLocalMusicAdapter(source: MusicSourceConfig): LocalMusicAdapter | null {
  return source.type === 'local' ? new LocalMusicAdapter(source) : null;
}
