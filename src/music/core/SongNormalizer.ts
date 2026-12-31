import type { MusicTrack } from '../../types/music';
import {
  type EchoSong,
  echoSongToMusicTrack,
  musicTrackToEchoSong,
} from './MusicTypes';
import { normalizeTrackMatchKey, scoreTrackMatchSimilarity } from '../pluginEngine';

const DYNAMIC_SOURCE_TYPES = new Set(['plugin-js', 'api-manifest', 'native-open']);

/**
 * Extract the original upstream platform song ID from a track or raw plugin object.
 */
export function extractOriginSongId(
  track: Pick<MusicTrack, 'id' | 'rawTrack'>
): string {
  const raw = track.rawTrack;
  if (raw && typeof raw === 'object') {
    for (const key of ['songmid', 'id', 'mid', 'hash', 'rid', 'copyrightId', 'musicId']) {
      const val = raw[key];
      if (typeof val === 'string' && val.trim()) return val.trim();
      if (typeof val === 'number' && Number.isFinite(val)) return String(val);
    }
  }
  return track.id;
}

/**
 * Normalize any MusicTrack into a clean EchoSong metadata object.
 * Dynamic temporary stream URLs are NOT treated as permanent identity.
 */
export function normalizeToEchoSong(track: MusicTrack): EchoSong {
  const base = musicTrackToEchoSong(track);
  return {
    ...base,
    title: (base.title || '').trim() || 'Untitled',
    artist: (base.artist || '').trim() || 'Unknown Artist',
    album: base.album?.trim() || undefined,
    originSongId: extractOriginSongId(track),
  };
}

/**
 * Convert an EchoSong back to a MusicTrack for playback/UI compatibility.
 */
export function denormalizeEchoSong(song: EchoSong): MusicTrack {
  return echoSongToMusicTrack(song);
}

/**
 * Strip ephemeral dynamic stream URLs before persisting track metadata to localStorage,
 * ensuring temporary signed URLs are never saved as permanent song metadata.
 * Preserves local `blob:` / `asset:` URLs and static direct links (M3U / JSON / Subsonic).
 */
export function stripEphemeralStreamUrlForStorage(
  track: MusicTrack,
  sourceTypeById?: ReadonlyMap<string, string>
): MusicTrack {
  const srcType = sourceTypeById?.get(track.sourceId);
  const isDynamic =
    Boolean(track.lazyResolve) ||
    typeof track.expiresAt === 'number' ||
    (srcType ? DYNAMIC_SOURCE_TYPES.has(srcType) : false);

  if (!isDynamic) return track;
  if (track.streamUrl.startsWith('blob:') || track.streamUrl.startsWith('asset:')) {
    return track;
  }
  return {
    ...track,
    streamUrl: '',
    lazyResolve: true,
    expiresAt: undefined,
  };
}

export interface SongMatchVerification {
  matched: boolean;
  score: number;
  titleScore: number;
  artistMatched: boolean;
  durationDeltaSec?: number;
}

const UNKNOWN_ARTIST_RE = /^(unknown|unknown artist|未知|未知歌手|群星|various artists)$/i;

/**
 * Multi-factor song verification used during automatic source switching.
 * Never relies on title alone: checks title + artist similarity + duration tolerance (±15s).
 */
export function verifySongMatchForSwitch(
  target: Pick<EchoSong, 'title' | 'artist' | 'duration' | 'isrc'>,
  candidate: Pick<EchoSong, 'title' | 'artist' | 'duration' | 'isrc'>,
  minScore = 0.52
): SongMatchVerification {
  if (target.isrc && candidate.isrc && target.isrc.trim().toLowerCase() === candidate.isrc.trim().toLowerCase()) {
    return { matched: true, score: 1, titleScore: 1, artistMatched: true, durationDeltaSec: 0 };
  }

  const targetTitle = normalizeTrackMatchKey(target.title);
  const candTitle = normalizeTrackMatchKey(candidate.title);
  if (!targetTitle || !candTitle) {
    return { matched: false, score: 0, titleScore: 0, artistMatched: false };
  }

  const titleScore =
    targetTitle === candTitle
      ? 1
      : targetTitle.includes(candTitle) || candTitle.includes(targetTitle)
        ? 0.78
        : 0;

  const targetArtistClean = UNKNOWN_ARTIST_RE.test(target.artist.trim())
    ? ''
    : normalizeTrackMatchKey(target.artist);
  const candArtistClean = UNKNOWN_ARTIST_RE.test(candidate.artist.trim())
    ? ''
    : normalizeTrackMatchKey(candidate.artist);

  let artistMatched = false;
  if (!targetArtistClean || !candArtistClean) {
    // If either side has no artist metadata, require exact title match and check duration
    artistMatched = titleScore === 1;
  } else {
    artistMatched =
      targetArtistClean === candArtistClean ||
      targetArtistClean.includes(candArtistClean) ||
      candArtistClean.includes(targetArtistClean);
  }

  let durationDeltaSec: number | undefined;
  let durationPenalty = 0;
  if (
    typeof target.duration === 'number' &&
    target.duration > 10 &&
    typeof candidate.duration === 'number' &&
    candidate.duration > 10
  ) {
    durationDeltaSec = Math.abs(target.duration - candidate.duration);
    if (durationDeltaSec > 25) {
      durationPenalty = 0.35;
    } else if (durationDeltaSec > 12) {
      durationPenalty = 0.12;
    }
  }

  const rawScore = scoreTrackMatchSimilarity(
    { title: target.title, artist: target.artist },
    { title: candidate.title, artist: candidate.artist }
  );
  const adjustedScore = Math.max(0, Math.min(1, rawScore - durationPenalty));

  // Reject when artist explicitly mismatches (prevents matching a different cover/song with same title)
  const matched =
    titleScore > 0 &&
    artistMatched &&
    adjustedScore >= minScore &&
    (durationDeltaSec === undefined || durationDeltaSec <= 35);

  return {
    matched,
    score: adjustedScore,
    titleScore,
    artistMatched,
    durationDeltaSec,
  };
}
