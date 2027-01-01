import type {
  MusicQuality,
  MusicSourceCapabilities,
  MusicSourceConfig,
  MusicTrack,
} from '../../types/music';

export type EchoCopyrightStatus = 'free' | 'licensed' | 'preview' | 'unknown';

export interface EchoSong {
  id: string;
  sourceId: string;
  sourceName: string;
  title: string;
  artist: string;
  album?: string;
  cover?: string;
  duration?: number;
  quality?: MusicQuality;
  availableQualities?: MusicQuality[];
  isrc?: string;
  playable: boolean;
  copyrightStatus: EchoCopyrightStatus;
  platform?: string;
  streamUrl?: string;
  lyricsUrl?: string;
  lrcContent?: string;
  lazyResolve?: boolean;
  /** Original platform song identifier (preserved separately from EchoShelf's unique ID) */
  originSongId?: string;
  rawTrack?: Record<string, unknown>;
}

export interface EchoAlbum {
  id: string;
  sourceId: string;
  title: string;
  artist: string;
  cover?: string;
  songCount: number;
  songs?: EchoSong[];
}

export interface EchoArtist {
  id: string;
  sourceId: string;
  name: string;
  avatar?: string;
  description?: string;
  songs?: EchoSong[];
}

export interface EchoPlaylist {
  id: string;
  sourceId: string;
  title: string;
  cover?: string;
  description?: string;
  tracks: EchoSong[];
}

export interface PlayableResource {
  url: string;
  format?: string;
  bitrate?: number;
  quality: MusicQuality;
  /** Epoch milliseconds when this temporary playable URL expires */
  expiresAt?: number;
  headers?: Record<string, string>;
}

export interface AdapterSearchOptions {
  query: string;
  page?: number;
  limit?: number;
  signal?: AbortSignal;
}

export interface AdapterSearchResult {
  songs: EchoSong[];
  hasMore: boolean;
  total?: number;
}

export interface MusicSourceAdapter {
  readonly id: string;
  readonly name: string;
  readonly kind: 'lx' | 'musicfree' | 'native-open' | 'subsonic' | 'local' | 'm3u' | 'manifest';
  readonly capabilities: MusicSourceCapabilities;
  searchSongs?(opts: AdapterSearchOptions): Promise<AdapterSearchResult>;
  resolvePlayableResource?(
    song: EchoSong,
    quality: MusicQuality,
    signal?: AbortSignal
  ): Promise<PlayableResource | null>;
  fetchLyrics?(song: EchoSong, signal?: AbortSignal): Promise<string | null>;
  getAlbumDetail?(albumId: string, signal?: AbortSignal): Promise<EchoAlbum | null>;
  getArtistWorks?(artistId: string, page?: number, signal?: AbortSignal): Promise<EchoArtist | null>;
  getPlaylistDetail?(playlistId: string, signal?: AbortSignal): Promise<EchoPlaylist | null>;
  getTopLists?(signal?: AbortSignal): Promise<EchoPlaylist[]>;
  getTopListDetail?(topList: EchoPlaylist, page?: number, signal?: AbortSignal): Promise<EchoPlaylist | null>;
  getRecommendSheets?(tag?: string, page?: number, signal?: AbortSignal): Promise<EchoPlaylist[]>;
  getCoverUrl?(song: EchoSong, signal?: AbortSignal): Promise<string | null>;
}

export type SourceDiagnosticStatus = 'healthy' | 'partial' | 'error' | 'untested';

export type DiagnosticCheckState = 'pass' | 'fail' | 'unsupported' | 'skipped';

export interface SourceDiagnosticCheckItem {
  key: 'load' | 'network' | 'search' | 'stream' | 'lyrics' | 'playlist' | 'update';
  state: DiagnosticCheckState;
  latencyMs?: number;
  detail?: string;
}

export interface SourceDiagnosticReport {
  sourceId: string;
  sourceName: string;
  status: SourceDiagnosticStatus;
  latencyMs: number;
  checkedAt: number;
  summary: string;
  hasUpdate?: boolean;
  latestVersion?: string;
  checks: SourceDiagnosticCheckItem[];
}

export interface PluginVersionSnapshot {
  version: string;
  savedAt: number;
  pluginCode?: string;
  pluginSha256?: string;
  pluginSizeBytes?: number;
  url?: string;
  name: string;
}

export type PluginLogAction =
  | 'import'
  | 'search'
  | 'stream'
  | 'lyrics'
  | 'probe'
  | 'update'
  | 'rollback'
  | 'toggle'
  | 'error';

export interface PluginRunLogEntry {
  id: string;
  sourceId: string;
  sourceName: string;
  action: PluginLogAction;
  ok: boolean;
  latencyMs?: number;
  message: string;
  timestamp: number;
}

export function isSourceEnabled(source: Pick<MusicSourceConfig, 'enabled'>): boolean {
  return source.enabled !== false;
}

export function musicTrackToEchoSong(track: MusicTrack): EchoSong {
  return {
    id: track.id,
    sourceId: track.sourceId,
    sourceName: track.sourceName,
    title: track.title,
    artist: track.artist,
    album: track.album,
    cover: track.coverUrl,
    duration: track.durationSec,
    quality: track.quality ?? 'high',
    availableQualities: track.availableQualities,
    isrc: track.isrc,
    playable: Boolean(track.streamUrl || track.lazyResolve),
    copyrightStatus:
      track.sourceId.startsWith('native:') || track.sourceId.startsWith('mlocal')
        ? 'free'
        : 'unknown',
    platform: track.platform,
    streamUrl: track.streamUrl,
    lyricsUrl: track.lyricsUrl,
    lrcContent: track.lrcContent,
    lazyResolve: track.lazyResolve,
    originSongId:
      typeof track.rawTrack?.id === 'string' || typeof track.rawTrack?.id === 'number'
        ? String(track.rawTrack.id)
        : typeof track.rawTrack?.songmid === 'string'
          ? track.rawTrack.songmid
          : typeof track.rawTrack?.hash === 'string'
            ? track.rawTrack.hash
            : track.id,
    rawTrack: track.rawTrack,
  };
}

export function echoSongToMusicTrack(song: EchoSong): MusicTrack {
  return {
    id: song.id,
    title: song.title,
    artist: song.artist,
    album: song.album,
    durationSec: song.duration,
    streamUrl: song.streamUrl ?? '',
    coverUrl: song.cover,
    lyricsUrl: song.lyricsUrl,
    lrcContent: song.lrcContent,
    sourceId: song.sourceId,
    sourceName: song.sourceName,
    rawTrack: song.rawTrack,
    platform: song.platform,
    lazyResolve: song.lazyResolve ?? !song.streamUrl,
    isrc: song.isrc,
    quality: song.quality,
    availableQualities: song.availableQualities,
  };
}
