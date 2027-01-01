import type { MusicQuality, MusicSourceConfig, MusicTrack } from '../../types/music';
import { isUnifiedSearchableSource, searchSourceUnified } from '../core/MusicService';
import { type EchoSong, echoSongToMusicTrack } from '../core/MusicTypes';
import { diagnoseMusicSourceError } from '../pluginDiagnostics';

export interface MultiSourceSearchError {
  sourceId: string;
  sourceName: string;
  error: string;
}

export interface MultiSourceSearchOptions {
  query: string;
  sources: MusicSourceConfig[];
  page?: number;
  limitPerSource?: number;
  /** Maximum concurrent source requests (default: 4) */
  concurrency?: number;
  /** Per-source timeout in ms (default: 12000) */
  timeoutMs?: number;
  /** Optional AbortSignal to cancel in-flight multi-source search */
  signal?: AbortSignal;
  /** Optional filter restricting to a single sourceId */
  sourceIdFilter?: string;
  /** Optional filter requiring a minimum quality tier */
  qualityFilter?: MusicQuality;
  bypassCache?: boolean;
}

export interface MultiSourceSearchResult {
  tracks: MusicTrack[];
  songs: EchoSong[];
  errors: MultiSourceSearchError[];
  queriedSourceCount: number;
  cancelled: boolean;
}

// Explicit recording-variant tokens that MUST NOT be merged with studio originals
const VERSION_VARIANT_RULES: ReadonlyArray<{ tag: string; re: RegExp }> = [
  { tag: 'live', re: /\b(live|concert|unplugged)\b|现场|演唱会/i },
  { tag: 'cover', re: /\b(cover|tribute)\b|翻唱/i },
  { tag: 'remix', re: /\b(remix|dj|club\s*mix|mashup|bootleg|edit)\b|混音|电音版/i },
  { tag: 'instrumental', re: /\b(instrumental|karaoke|off\s*vocal|inst\.?)\b|伴奏|纯音乐|无人声/i },
  { tag: 'acoustic', re: /\b(acoustic|piano\s*ver)\b|不插电|钢琴版|吉他版/i },
  { tag: 'demo', re: /\b(demo|draft)\b|小样/i },
  { tag: 'sped', re: /\b(sped\s*up|nightcore|slowed|reverb)\b|加速版|降调/i },
];

const QUALITY_RANK: Record<MusicQuality, number> = {
  standard: 1,
  high: 2,
  lossless: 3,
};

function normalizeTextToken(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\s\-_·•()[\]【】（）'"`.,!?，。！？/\\]+/g, '')
    .trim();
}

/**
 * Extracts explicit version/variant signature (e.g. `live`, `cover`, `remix`, `instrumental`)
 * so different versions of the same song are never erroneously merged during deduplication.
 */
export function extractSongVersionSignature(title: string, album?: string): string {
  const combined = `${title} ${album ?? ''}`;
  const tags: string[] = [];
  for (const rule of VERSION_VARIANT_RULES) {
    if (rule.re.test(combined)) {
      tags.push(rule.tag);
    }
  }
  return tags.length > 0 ? tags.sort().join('+') : 'studio';
}

function stripVariantTokensForCoreTitle(title: string): string {
  return normalizeTextToken(title);
}

/**
 * Computes a version-safe deduplication key:
 * 1. Uses ISRC + version signature when ISRC is present.
 * 2. Otherwise uses normalized (title + artist + version signature).
 */
export function buildMultiSourceMergeKey(song: Pick<EchoSong, 'title' | 'artist' | 'album' | 'isrc'>): string {
  const variant = extractSongVersionSignature(song.title, song.album);
  const cleanIsrc = song.isrc?.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleanIsrc && cleanIsrc.length >= 10) {
    return `isrc:${cleanIsrc}::${variant}`;
  }
  const t = stripVariantTokensForCoreTitle(song.title);
  const a = normalizeTextToken(song.artist);
  if (!t) return '';
  return `ta:${t}::${a}::${variant}`;
}

function scoreEchoSong(song: EchoSong, sourcePriorityMap: ReadonlyMap<string, number>): number {
  let score = 0;
  if (song.playable) score += 40;
  if (song.streamUrl) score += 15;
  if (song.quality) score += QUALITY_RANK[song.quality] * 8;
  if (song.cover) score += 6;
  if (song.duration && song.duration > 0) score += 4;
  if (song.isrc) score += 5;
  const rank = sourcePriorityMap.get(song.sourceId);
  if (typeof rank === 'number') {
    score += Math.max(0, 20 - rank);
  }
  return score;
}

/**
 * Merges multi-source search results without collapsing distinct versions (Live / Cover / Remix / Instrumental).
 * Alternate sources are attached to `alternateSources` on the resulting MusicTrack.
 */
export function mergeMultiSourceSongs(
  songs: readonly EchoSong[],
  sourcePriorityOrder: readonly string[] = []
): MusicTrack[] {
  const priorityMap = new Map<string, number>();
  sourcePriorityOrder.forEach((id, idx) => {
    priorityMap.set(id, idx);
  });

  const groups = new Map<string, EchoSong[]>();
  const order: string[] = [];

  for (const song of songs) {
    const key = buildMultiSourceMergeKey(song) || `unique:${song.id}`;
    const existing = groups.get(key);
    if (existing) {
      existing.push(song);
    } else {
      groups.set(key, [song]);
      order.push(key);
    }
  }

  const merged: MusicTrack[] = [];
  for (const key of order) {
    const group = groups.get(key) ?? [];
    if (group.length === 0) continue;

    const sorted = [...group].sort(
      (a, b) => scoreEchoSong(b, priorityMap) - scoreEchoSong(a, priorityMap)
    );
    const primary = sorted[0];
    const primaryTrack = echoSongToMusicTrack(primary);

    const qualities = new Set<MusicQuality>(primaryTrack.availableQualities ?? []);
    if (primaryTrack.quality) qualities.add(primaryTrack.quality);

    const alternates: NonNullable<MusicTrack['alternateSources']> = [];
    const seenAltSource = new Set<string>([`${primary.sourceId}:${primary.platform ?? ''}`]);

    for (let i = 1; i < sorted.length; i++) {
      const alt = sorted[i];
      if (alt.quality) qualities.add(alt.quality);
      for (const q of alt.availableQualities ?? []) qualities.add(q);
      const altKey = `${alt.sourceId}:${alt.platform ?? ''}`;
      if (!seenAltSource.has(altKey)) {
        seenAltSource.add(altKey);
        alternates.push({
          sourceId: alt.sourceId,
          sourceName: alt.sourceName,
          platform: alt.platform,
          quality: alt.quality,
          track: echoSongToMusicTrack(alt),
        });
      }
      if (!primaryTrack.coverUrl && alt.cover) primaryTrack.coverUrl = alt.cover;
      if (!primaryTrack.album && alt.album) primaryTrack.album = alt.album;
      if (!primaryTrack.durationSec && alt.duration) primaryTrack.durationSec = alt.duration;
    }

    if (qualities.size > 0) {
      primaryTrack.availableQualities = Array.from(qualities);
    }
    if (alternates.length > 0) {
      primaryTrack.alternateSources = alternates;
    }
    merged.push(primaryTrack);
  }

  return merged;
}

function runWithAbortAndTimeout<T>(
  task: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Search aborted', 'AbortError'));
  }
  const controller = new AbortController();
  let timedOut = false;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      reject(new Error(`Search timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);

    const onAbort = () => {
      clearTimeout(timer);
      controller.abort();
      reject(new DOMException('Search aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    let taskPromise: Promise<T>;
    try {
      taskPromise = task(controller.signal);
    } catch (err) {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(err);
      return;
    }

    taskPromise.then(
      (val) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        if (timedOut) {
          reject(new Error(`Search timed out after ${Math.round(timeoutMs / 1000)}s`));
        } else {
          reject(err);
        }
      }
    );
  });
}

export function filterTracksBySourceAndQuality(
  tracks: readonly MusicTrack[],
  opts?: { sourceId?: string; minQuality?: MusicQuality }
): MusicTrack[] {
  return tracks.filter((tr) => {
    if (opts?.sourceId && opts.sourceId !== 'all') {
      const matchesPrimary = tr.sourceId === opts.sourceId;
      const matchesAlt = tr.alternateSources?.some((a) => a.sourceId === opts.sourceId) ?? false;
      if (!matchesPrimary && !matchesAlt) return false;
    }
    if (opts?.minQuality) {
      const needed = QUALITY_RANK[opts.minQuality];
      const available = tr.availableQualities ?? (tr.quality ? [tr.quality] : ['high']);
      const maxAvail = Math.max(...available.map((q) => QUALITY_RANK[q] ?? 1));
      if (maxAvail < needed) return false;
    }
    return true;
  });
}

/**
 * Parallel multi-source search with concurrency control, timeout, AbortSignal cancellation,
 * and version-safe deduplication.
 */
export async function searchMultiSources(
  opts: MultiSourceSearchOptions
): Promise<MultiSourceSearchResult> {
  const query = opts.query.trim();
  if (!query) {
    return { tracks: [], songs: [], errors: [], queriedSourceCount: 0, cancelled: false };
  }

  const searchable = opts.sources.filter((src) => {
    if (!isUnifiedSearchableSource(src)) return false;
    if (opts.sourceIdFilter && opts.sourceIdFilter !== 'all' && src.id !== opts.sourceIdFilter) {
      return false;
    }
    return true;
  });

  if (searchable.length === 0) {
    return { tracks: [], songs: [], errors: [], queriedSourceCount: 0, cancelled: false };
  }

  const concurrency = Math.max(1, Math.min(opts.concurrency ?? 4, searchable.length));
  const timeoutMs = Math.max(2_000, opts.timeoutMs ?? 12_000);
  const collectedSongs: EchoSong[] = [];
  const errors: MultiSourceSearchError[] = [];
  let cursor = 0;

  const worker = async () => {
    while (cursor < searchable.length) {
      if (opts.signal?.aborted) return;
      const src = searchable[cursor++];
      try {
        const found = await runWithAbortAndTimeout(
          (perSourceSignal) =>
            searchSourceUnified(src, query, {
              page: opts.page ?? 1,
              limit: opts.limitPerSource ?? 25,
              signal: perSourceSignal,
              bypassCache: opts.bypassCache,
            }),
          timeoutMs,
          opts.signal
        );
        if (!opts.signal?.aborted) {
          collectedSongs.push(...found);
        }
      } catch (err) {
        if (opts.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
          return;
        }
        errors.push({
          sourceId: src.id,
          sourceName: src.name,
          error: diagnoseMusicSourceError(err),
        });
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  if (opts.signal?.aborted) {
    return {
      tracks: [],
      songs: [],
      errors: [],
      queriedSourceCount: searchable.length,
      cancelled: true,
    };
  }

  const mergedTracks = mergeMultiSourceSongs(
    collectedSongs,
    opts.sources.map((s) => s.id)
  );
  const filteredTracks = filterTracksBySourceAndQuality(mergedTracks, {
    minQuality: opts.qualityFilter,
  });

  return {
    tracks: filteredTracks,
    songs: collectedSongs,
    errors,
    queriedSourceCount: searchable.length,
    cancelled: false,
  };
}

function trackToEchoSongForMerge(tr: MusicTrack): EchoSong {
  return {
    id: tr.id,
    sourceId: tr.sourceId,
    sourceName: tr.sourceName,
    title: tr.title,
    artist: tr.artist,
    album: tr.album,
    cover: tr.coverUrl,
    duration: tr.durationSec,
    quality: tr.quality,
    availableQualities: tr.availableQualities,
    isrc: tr.isrc,
    playable: Boolean(tr.streamUrl || tr.lazyResolve),
    copyrightStatus: 'unknown',
    platform: tr.platform,
    streamUrl: tr.streamUrl,
    lyricsUrl: tr.lyricsUrl,
    lrcContent: tr.lrcContent,
    lazyResolve: tr.lazyResolve,
    rawTrack: tr.rawTrack,
  };
}

function flattenTracksToEchoSongs(tracks: readonly MusicTrack[]): EchoSong[] {
  const flattened: EchoSong[] = [];
  for (const tr of tracks) {
    flattened.push(trackToEchoSongForMerge(tr));
    for (const alt of tr.alternateSources ?? []) {
      if (alt.track) {
        flattened.push(trackToEchoSongForMerge(alt.track));
      }
    }
  }
  return flattened;
}

/**
 * Merges a newly fetched page of songs into existing search results while preserving
 * previously attached `alternateSources` and deduplicating cross-page overlaps.
 */
export function mergeTrackPages(
  existingTracks: readonly MusicTrack[],
  incomingSongs: readonly EchoSong[],
  sourcePriorityOrder: readonly string[] = []
): { tracks: MusicTrack[]; addedCount: number } {
  const existingKeys = new Set(
    existingTracks.map((tr) => buildMultiSourceMergeKey(tr) || `unique:${tr.id}`)
  );
  const combinedSongs: EchoSong[] = [...flattenTracksToEchoSongs(existingTracks), ...incomingSongs];
  const merged = mergeMultiSourceSongs(combinedSongs, sourcePriorityOrder);
  let addedCount = 0;
  for (const tr of merged) {
    const key = buildMultiSourceMergeKey(tr) || `unique:${tr.id}`;
    if (!existingKeys.has(key)) addedCount += 1;
  }
  return { tracks: merged, addedCount };
}

/**
 * Retries a single failed source and merges its results into the existing track list
 * while preserving any previously attached `alternateSources`.
 */
export async function retrySingleSourceSearch(params: {
  source: MusicSourceConfig;
  query: string;
  existingTracks: MusicTrack[];
  allSources: MusicSourceConfig[];
  page?: number;
  limit?: number;
}): Promise<{ tracks: MusicTrack[]; addedCount: number }> {
  const songs = await searchSourceUnified(params.source, params.query, {
    page: params.page ?? 1,
    limit: params.limit ?? 25,
    bypassCache: true,
  });
  const { tracks: merged } = mergeTrackPages(
    params.existingTracks,
    songs,
    params.allSources.map((s) => s.id)
  );
  return { tracks: merged, addedCount: songs.length };
}
