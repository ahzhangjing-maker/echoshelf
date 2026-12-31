import type {
  LrcLine,
  MusicPluginFormat,
  MusicQuality,
  MusicSourceCapabilities,
  MusicSourceConfig,
} from '../../types/music';

export type {
  AdapterSearchOptions,
  AdapterSearchResult,
  DiagnosticCheckState,
  EchoAlbum,
  EchoArtist,
  EchoCopyrightStatus,
  EchoPlaylist,
  EchoSong,
  MusicSourceAdapter,
  PlayableResource,
  PluginLogAction,
  PluginRunLogEntry,
  PluginVersionSnapshot,
  SourceDiagnosticCheckItem,
  SourceDiagnosticReport,
  SourceDiagnosticStatus,
} from '../core/MusicTypes';

export {
  echoSongToMusicTrack,
  isSourceEnabled,
  musicTrackToEchoSong,
} from '../core/MusicTypes';

export interface EchoLyric {
  songId: string;
  sourceId: string;
  rawLrc: string;
  translatedLrc?: string;
  lines: LrcLine[];
}

/**
 * 5-state unified source status for UI badges and health monitoring:
 * normal (正常) | error (异常) | timeout (超时) | disabled (已停用) | outdated (待更新)
 */
export type EchoSourceStatus = 'normal' | 'error' | 'timeout' | 'disabled' | 'outdated';

export interface EchoMusicSource {
  id: string;
  name: string;
  type: MusicSourceConfig['type'];
  protocol?: MusicPluginFormat | 'open-api' | 'subsonic' | 'm3u' | 'json' | 'local' | 'native-open';
  enabled: boolean;
  status: EchoSourceStatus;
  version?: string;
  latestVersion?: string;
  author?: string;
  description?: string;
  url?: string;
  supportedPlatforms?: string[];
  capabilities: MusicSourceCapabilities;
  latencyMs?: number;
  lastError?: string;
  config: MusicSourceConfig;
}

export type EchoQualityTier = MusicQuality;
