import type {
  MusicQuality,
  MusicSourceConfig,
  MusicTrack,
} from '../../types/music';
import { createNativeOpenAdapter } from '../adapters/openMusicAdapters';
import {
  getEnabledSourcePlatforms,
  isDynamicSearchableSource,
  isResolveOnlyDynamicSource,
  resolveDynamicTrackLyric,
  resolveDynamicTrackStream,
  scoreTrackMatchSimilarity,
  searchDynamicSource,
} from '../pluginEngine';
import { appendPluginLog } from '../plugin/PluginRegistry';
import { musicCache } from './MusicCache';
import {
  type EchoSong,
  echoSongToMusicTrack,
  isSourceEnabled,
  musicTrackToEchoSong,
  type PlayableResource,
} from './MusicTypes';

export const DEFAULT_DYNAMIC_STREAM_TTL_MS = 15 * 60 * 1000;
export const STREAM_REFRESH_BUFFER_MS = 25 * 1000;

/**
 * Returns true if the track's current streamUrl is missing or expired (within safety buffer).
 * Local `blob:` URLs never expire.
 */
export function isTrackStreamExpired(
  track: Pick<MusicTrack, 'streamUrl' | 'expiresAt'>,
  now = Date.now(),
  bufferMs = STREAM_REFRESH_BUFFER_MS
): boolean {
  if (!track.streamUrl) return true;
  if (track.streamUrl.startsWith('blob:')) return false;
  if (typeof track.expiresAt !== 'number' || !Number.isFinite(track.expiresAt)) return false;
  return track.expiresAt - bufferMs <= now;
}

/**
 * Returns true if the source can dynamically resolve or refresh a stream URL.
 */
export function canDynamicallyResolveSource(source: MusicSourceConfig | undefined): boolean {
  if (!source || !isSourceEnabled(source)) return false;
  if (source.type === 'native-open') {
    const adapter = createNativeOpenAdapter(source);
    return Boolean(adapter?.resolvePlayableResource);
  }
  if (source.type === 'plugin-js' || source.type === 'api-manifest') {
    return Boolean(source.capabilities?.resolveStream);
  }
  return false;
}

/**
 * Returns true if the source can be queried for online search via the unified MusicService.
 */
export function isUnifiedSearchableSource(source: MusicSourceConfig): boolean {
  if (!isSourceEnabled(source)) return false;
  if (source.type === 'native-open') {
    const adapter = createNativeOpenAdapter(source);
    return Boolean(adapter?.capabilities.search);
  }
  return isDynamicSearchableSource(source);
}

/**
 * Searches a single enabled music source through the unified adapter layer,
 * returning normalized EchoSong records (never raw plugin payloads) with cache support.
 */
export async function searchSourceUnified(
  source: MusicSourceConfig,
  query: string,
  opts?: { page?: number; limit?: number; signal?: AbortSignal; bypassCache?: boolean }
): Promise<EchoSong[]> {
  if (!isSourceEnabled(source)) return [];
  const trimmed = query.trim();
  if (!trimmed) return [];

  const page = Math.max(1, opts?.page ?? 1);
  const limit = Math.max(1, Math.min(opts?.limit ?? 25, 50));

  if (!opts?.bypassCache) {
    const cached = musicCache.getSearch(source.id, trimmed, page, limit);
    if (cached) return cached;
  }

  const startedAt = Date.now();
  try {
    let songs: EchoSong[] = [];
    if (source.type === 'native-open') {
      const adapter = createNativeOpenAdapter(source);
      if (!adapter?.searchSongs) {
        throw new Error(`Adapter "${source.name}" does not implement search.`);
      }
      const result = await adapter.searchSongs({
        query: trimmed,
        page,
        limit,
        signal: opts?.signal,
      });
      songs = result.songs;
    } else if (isDynamicSearchableSource(source)) {
      const tracks = await searchDynamicSource(source, trimmed, page, limit);
      songs = tracks.map(musicTrackToEchoSong);
    } else {
      return [];
    }

    musicCache.setSearch(source.id, trimmed, page, limit, songs);
    appendPluginLog({
      sourceId: source.id,
      sourceName: source.name,
      action: 'search',
      ok: true,
      latencyMs: Date.now() - startedAt,
      message: `Search "${trimmed}" returned ${songs.length} tracks`,
    });
    return songs;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    appendPluginLog({
      sourceId: source.id,
      sourceName: source.name,
      action: 'search',
      ok: false,
      latencyMs: Date.now() - startedAt,
      message: msg,
    });
    throw err;
  }
}

/**
 * Resolves a dynamic PlayableResource for a song with TTL-aware caching and automatic
 * refresh when expired or `forceRefresh` is requested.
 */
export async function resolvePlayableResourceUnified(
  song: EchoSong,
  source: MusicSourceConfig | undefined,
  quality: MusicQuality = 'high',
  opts?: {
    forceRefresh?: boolean;
    signal?: AbortSignal;
    onDowngrade?: (from: MusicQuality, to: MusicQuality) => void;
  }
): Promise<PlayableResource | null> {
  if (!opts?.forceRefresh) {
    const cached = musicCache.getStream(song.sourceId, song.id, quality);
    if (cached) return cached;
  }

  if (song.streamUrl && !song.lazyResolve && !opts?.forceRefresh) {
    const direct: PlayableResource = {
      url: song.streamUrl,
      quality: song.quality ?? quality,
    };
    return direct;
  }

  if (!source || !isSourceEnabled(source)) {
    return song.streamUrl
      ? { url: song.streamUrl, quality: song.quality ?? quality }
      : null;
  }

  const startedAt = Date.now();
  try {
    let resource: PlayableResource | null = null;
    if (source.type === 'native-open') {
      const adapter = createNativeOpenAdapter(source);
      if (adapter?.resolvePlayableResource) {
        resource = await adapter.resolvePlayableResource(song, quality, opts?.signal);
      }
    } else if (source.type === 'plugin-js' || source.type === 'api-manifest') {
      const track = echoSongToMusicTrack(song);
      let actualQuality: MusicQuality = quality;
      const resolvedUrl = await resolveDynamicTrackStream(source, track, quality, {
        allowDowngrade: true,
        onDowngrade: (from, to) => {
          actualQuality = to;
          opts?.onDowngrade?.(from, to);
        },
      });
      if (resolvedUrl) {
        resource = {
          url: resolvedUrl,
          quality: actualQuality,
          headers: track.headers,
          expiresAt: Date.now() + DEFAULT_DYNAMIC_STREAM_TTL_MS,
        };
      }
    } else if (song.streamUrl) {
      resource = { url: song.streamUrl, quality: song.quality ?? quality };
    }

    if (resource?.url) {
      musicCache.setStream(source.id, song.id, quality, resource);
      appendPluginLog({
        sourceId: source.id,
        sourceName: source.name,
        action: 'stream',
        ok: true,
        latencyMs: Date.now() - startedAt,
        message: `Resolved ${resource.quality} stream for "${song.title}"`,
      });
    }
    return resource;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    appendPluginLog({
      sourceId: source.id,
      sourceName: source.name,
      action: 'stream',
      ok: false,
      latencyMs: Date.now() - startedAt,
      message: msg,
    });
    throw err;
  }
}

export interface SpecificSourceResolveHit {
  streamUrl: string;
  quality: MusicQuality;
  expiresAt?: number;
  headers?: Record<string, string>;
  source: MusicSourceConfig;
  matchedTrack: MusicTrack;
  similarity: number;
}

const UNKNOWN_ARTIST_LABEL_RE = /^(unknown|unknown artist|未知|未知歌手|群星|various artists)$/i;

/**
 * Resolves a track on a specific user-chosen music source without disturbing the playback queue.
 * Fast-paths pre-matched `alternateSources` and same-source refreshes, and falls back to
 * searching & matching on the target source when needed.
 */
export async function resolveTrackOnSpecificSource(params: {
  track: MusicTrack;
  targetSource: MusicSourceConfig;
  quality: MusicQuality;
  forceRefresh?: boolean;
  minSimilarity?: number;
  onDowngrade?: (from: MusicQuality, to: MusicQuality) => void;
}): Promise<SpecificSourceResolveHit | null> {
  const {
    track,
    targetSource,
    quality,
    forceRefresh = false,
    minSimilarity = 0.45,
    onDowngrade,
  } = params;

  if (!isSourceEnabled(targetSource)) return null;

  let candidateTrack: MusicTrack | null = null;
  let similarity = 1;

  if (targetSource.id === track.sourceId) {
    candidateTrack = track;
  } else {
    const preMatched = track.alternateSources?.find((alt) => alt.sourceId === targetSource.id);
    if (preMatched) {
      candidateTrack = preMatched.track;
    } else if (isUnifiedSearchableSource(targetSource)) {
      const artistClean = UNKNOWN_ARTIST_LABEL_RE.test(track.artist.trim())
        ? ''
        : track.artist.trim();
      const query = `${track.title.trim()} ${artistClean}`.trim();
      if (!query) return null;
      const songs = await searchSourceUnified(targetSource, query, { page: 1, limit: 10 });
      const candidates = songs.map(echoSongToMusicTrack);
      let bestScore = -1;
      for (const cand of candidates) {
        const score = scoreTrackMatchSimilarity(track, cand);
        if (score > bestScore) {
          bestScore = score;
          candidateTrack = cand;
        }
      }
      if (!candidateTrack || bestScore < minSimilarity) return null;
      similarity = bestScore;
    } else if (isResolveOnlyDynamicSource(targetSource)) {
      const enabledPlats = getEnabledSourcePlatforms(targetSource);
      const prefPlat = track.platform?.trim().toLowerCase();
      const targetPlatform =
        (prefPlat && enabledPlats.includes(prefPlat) && prefPlat) ||
        enabledPlats[0] ||
        track.platform ||
        'kw';
      candidateTrack = {
        ...track,
        sourceId: targetSource.id,
        sourceName: targetSource.name,
        platform: targetPlatform,
        lazyResolve: true,
      };
    } else {
      return null;
    }
  }

  const song = musicTrackToEchoSong({
    ...candidateTrack,
    sourceId: targetSource.id,
    sourceName: targetSource.name,
  });
  const resource = await resolvePlayableResourceUnified(song, targetSource, quality, {
    forceRefresh: forceRefresh || targetSource.id === track.sourceId,
    onDowngrade,
  });
  if (!resource?.url) return null;

  return {
    streamUrl: resource.url,
    quality: resource.quality,
    expiresAt: resource.expiresAt,
    headers: resource.headers,
    source: targetSource,
    matchedTrack: candidateTrack,
    similarity,
  };
}

/**
 * Fetches LRC lyrics via the unified service layer for any compatible source.
 */
export async function fetchLyricsUnified(
  song: EchoSong,
  source: MusicSourceConfig | undefined
): Promise<string | null> {
  if (song.lrcContent?.trim()) return song.lrcContent;
  if (!source || !isSourceEnabled(source)) return null;
  const cached = musicCache.getLyrics(source.id, song.id);
  if (cached) return cached;

  let lrc: string | null = null;
  if (source.type === 'native-open') {
    const adapter = createNativeOpenAdapter(source);
    lrc = adapter?.fetchLyrics ? await adapter.fetchLyrics(song) : null;
  } else if (source.type === 'plugin-js' || source.type === 'api-manifest') {
    const track = echoSongToMusicTrack(song);
    lrc = (await resolveDynamicTrackLyric(source, track)) ?? null;
  }
  if (lrc?.trim()) {
    musicCache.setLyrics(source.id, song.id, lrc);
    return lrc;
  }
  return null;
}

/**
 * Convenience bridge returning MusicTrack[] for UI components that consume MusicTrack.
 */
export async function searchSourceAsTracks(
  source: MusicSourceConfig,
  query: string,
  opts?: { page?: number; limit?: number; signal?: AbortSignal; bypassCache?: boolean }
): Promise<MusicTrack[]> {
  const songs = await searchSourceUnified(source, query, opts);
  return songs.map(echoSongToMusicTrack);
}
