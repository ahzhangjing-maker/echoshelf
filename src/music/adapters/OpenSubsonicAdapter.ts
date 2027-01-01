import type { MusicQuality, MusicSourceConfig } from '../../types/music';
import {
  type AdapterSearchOptions,
  type AdapterSearchResult,
  type EchoSong,
  type MusicSourceAdapter,
  musicTrackToEchoSong,
  type PlayableResource,
} from '../core/MusicTypes';
import { fetchSubsonicTracks } from '../musicSources';

/**
 * Adapter wrapping Navidrome / OpenSubsonic self-hosted music servers.
 */
export class OpenSubsonicAdapter implements MusicSourceAdapter {
  readonly id: string;
  readonly name: string;
  readonly kind = 'subsonic' as const;
  readonly capabilities = { search: true, resolveStream: true, lyrics: false };
  private readonly source: MusicSourceConfig;

  constructor(source: MusicSourceConfig) {
    this.source = source;
    this.id = source.id;
    this.name = source.name;
  }

  async searchSongs(opts: AdapterSearchOptions): Promise<AdapterSearchResult> {
    const q = opts.query.trim().toLowerCase();
    const tracks = await fetchSubsonicTracks(this.source);
    const filtered = q
      ? tracks.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.artist.toLowerCase().includes(q) ||
            (t.album ?? '').toLowerCase().includes(q)
        )
      : tracks;
    const limit = opts.limit ?? 50;
    return {
      songs: filtered.slice(0, limit).map(musicTrackToEchoSong),
      hasMore: filtered.length > limit,
      total: filtered.length,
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

export function createOpenSubsonicAdapter(source: MusicSourceConfig): OpenSubsonicAdapter | null {
  return source.type === 'subsonic' ? new OpenSubsonicAdapter(source) : null;
}
