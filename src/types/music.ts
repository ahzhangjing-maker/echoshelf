export type MusicSourceType =
  | 'subsonic'
  | 'm3u'
  | 'custom-json'
  | 'plugin-js'
  | 'api-manifest'
  | 'native-open'
  | 'local';

export type NativeOpenAdapterId = 'audius' | 'internet-archive' | 'jamendo';

export type MusicSourceOriginType =
  | 'local-file'
  | 'remote-url'
  | 'plugin-index'
  | 'builtin-native'
  | 'server';

export type MusicRepeatMode = 'list' | 'one' | 'shuffle';

export type MusicQuality = 'standard' | 'high' | 'lossless';

export type MusicPluginFormat = 'musicfree' | 'lx' | 'echoshelf';

export interface MusicSourceCapabilities {
  search?: boolean;
  resolveStream?: boolean;
  lyrics?: boolean;
  album?: boolean;
  artist?: boolean;
  playlist?: boolean;
}

export interface MusicSourceManifest {
  name: string;
  version?: string;
  author?: string;
  description?: string;
  /** Search endpoint template supporting {{query}}, {{page}}, {{limit}} */
  searchUrl?: string;
  /** Optional HTTP method for search (default GET) */
  searchMethod?: 'GET' | 'POST';
  /** Optional JSON dot-path to the track array in search response */
  tracksPath?: string;
  /** On-demand stream resolution endpoint template supporting {{id}}, {{quality}}, {{platform}} */
  streamUrl?: string;
  /** Optional JSON dot-path to extract audio URL from streamUrl JSON response */
  streamField?: string;
  /** Optional lyrics endpoint template supporting {{id}}, {{title}}, {{artist}} */
  lyricUrl?: string;
  /** Optional JSON dot-path to extract .lrc text from lyricUrl JSON response */
  lyricField?: string;
  /** Optional custom HTTP headers sent with manifest requests */
  headers?: Record<string, string>;
}

export interface LrcLine {
  timeSec: number;
  text: string;
  /** Optional translated lyric line sharing the same timestamp */
  translation?: string;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
  /** Direct audio URL, or empty string when resolved lazily on playback */
  streamUrl: string;
  coverUrl?: string;
  lyricsUrl?: string;
  lrcContent?: string;
  sourceId: string;
  sourceName: string;
  /** Original plugin/API track object preserved for on-demand stream & lyric resolution */
  rawTrack?: Record<string, unknown>;
  /** Sub-platform identifier for multi-platform plugins (e.g. 'kw', 'kg', 'tx', 'wy', 'mg') */
  platform?: string;
  /** When true, streamUrl is resolved on-demand right before playback */
  lazyResolve?: boolean;
  /** Optional ISRC recording identifier for accurate cross-source deduplication */
  isrc?: string;
  /** Resolved or advertised quality tier */
  quality?: MusicQuality;
  /** Quality tiers known to be available for this track */
  availableQualities?: MusicQuality[];
  /** Optional custom HTTP headers required when streaming */
  headers?: Record<string, string>;
  /** Epoch ms when a temporary resolved streamUrl expires */
  expiresAt?: number;
  /** Alternative source matches preserved during multi-source deduplication */
  alternateSources?: Array<{
    sourceId: string;
    sourceName: string;
    platform?: string;
    quality?: MusicQuality;
    track: MusicTrack;
  }>;
}

export interface MusicSourceConfig {
  id: string;
  name: string;
  type: MusicSourceType;
  /** Whether this source participates in search and fallback playback (default: true) */
  enabled?: boolean;
  /** Built-in legal open-API adapter identifier for `native-open` sources */
  nativeAdapterId?: NativeOpenAdapterId;
  /** Provenance record of how the source was added */
  originType?: MusicSourceOriginType;
  /** Server URL (Subsonic), playlist URL (M3U), feed URL (JSON), plugin JS URL, or API manifest URL */
  url?: string;
  /** Optional Subsonic username (stored locally only) */
  username?: string;
  /** Optional Subsonic password/token (stored locally only, never exported) */
  password?: string;
  /** Cached JS plugin code for `plugin-js` sources (stored locally only) */
  pluginCode?: string;
  /** SHA-256 hex digest of `pluginCode` recorded on import and verified before execution */
  pluginSha256?: string;
  /** UTF-8 byte length of decoded `pluginCode` */
  pluginSizeBytes?: number;
  /** Security isolation mode verified during import ('worker' | 'shadow-sandbox') */
  pluginIsolationMode?: 'worker' | 'shadow-sandbox';
  /** Parsed Open JSON API manifest for `api-manifest` sources */
  manifest?: MusicSourceManifest;
  /** Optional metadata parsed from plugin header or manifest */
  version?: string;
  author?: string;
  description?: string;
  /** Detected JS plugin flavor */
  pluginFormat?: MusicPluginFormat;
  /** Supported sub-platforms declared by LX-style plugins */
  supportedPlatforms?: string[];
  /** Platforms explicitly disabled by the user (subset of supportedPlatforms) */
  disabledPlatforms?: string[];
  /** Custom user priority order for supportedPlatforms (first = highest priority) */
  platformPriority?: string[];
  /** Runtime capabilities advertised by dynamic sources */
  capabilities?: MusicSourceCapabilities;
  addedAt: number;
  lastSyncedAt?: number;
  trackCount: number;
}

export interface MusicSourceProbeStatus {
  /** Whether the script/manifest URL itself is reachable */
  urlReachable?: boolean;
  urlLatencyMs?: number;
  /** End-to-end search & stream resolution probe outcome */
  resolveStatus?: 'idle' | 'probing' | 'ok' | 'search-only' | 'fail';
  resolveLatencyMs?: number;
  resolveDetail?: string;
  probedAt?: number;
}

export interface MusicSourceUpdateInfo {
  sourceId: string;
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  updatedSource?: MusicSourceConfig;
  checkedAt: number;
}

export interface MusicPlaylist {
  id: string;
  name: string;
  description?: string;
  /** Original remote playlist URL for one-click incremental sync */
  sourceUrl?: string;
  /** Timestamp of the last successful incremental sync */
  lastSyncedAt?: number;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
}

