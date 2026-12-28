export type MusicSourceType = 'subsonic' | 'm3u' | 'custom-json' | 'local';

export type MusicRepeatMode = 'list' | 'one' | 'shuffle';

export interface LrcLine {
  timeSec: number;
  text: string;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationSec?: number;
  streamUrl: string;
  coverUrl?: string;
  lyricsUrl?: string;
  lrcContent?: string;
  sourceId: string;
  sourceName: string;
}

export interface MusicSourceConfig {
  id: string;
  name: string;
  type: MusicSourceType;
  /** Server URL (Subsonic), playlist URL (M3U), or feed URL (Custom JSON). Empty when pasted inline. */
  url?: string;
  /** Optional Subsonic username (stored locally only) */
  username?: string;
  /** Optional Subsonic password/token (stored locally only, never exported) */
  password?: string;
  addedAt: number;
  lastSyncedAt?: number;
  trackCount: number;
}
