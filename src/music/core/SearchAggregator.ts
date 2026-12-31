import type { MusicSourceConfig, MusicTrack } from '../../types/music';
import {
  mergeMultiSourceSongs,
  type MultiSourceSearchError,
} from '../search/MultiSourceSearch';
import { isUnifiedSearchableSource, searchSourceUnified } from './MusicService';
import type { EchoSong } from './MusicTypes';

export type SearchSortBy = 'relevance' | 'duration' | 'title' | 'source';

export interface SearchAggregatorOptions {
  query: string;
  page?: number;
  limitPerSource?: number;
  /** Optional filter restricting search to a single sourceId */
  sourceIdFilter?: string;
  /** Maximum concurrent source queries (default: 4) */
  maxConcurrency?: number;
  /** Per-source execution timeout in ms (default: 15000) */
  perSourceTimeoutMs?: number;
  sortBy?: SearchSortBy;
  signal?: AbortSignal;
  bypassCache?: boolean;
}

export interface AggregatedSearchOutcome {
  query: string;
  sortBy: SearchSortBy;
  sourceIdFilter?: string;
  tracks: MusicTrack[];
  rawCount: number;
  errors: MultiSourceSearchError[];
  searchedSourceIds: string[];
  durationMs: number;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Search timed out for ${label} (${timeoutMs}ms)`)),
          timeoutMs
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const maxWorkers = Math.max(1, Math.min(limit, items.length));

  const runners = Array.from({ length: maxWorkers }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  });
  await Promise.all(runners);
  return results;
}

function sortTracks(tracks: MusicTrack[], sortBy: SearchSortBy): MusicTrack[] {
  if (sortBy === 'relevance') return tracks;
  const copy = [...tracks];
  if (sortBy === 'duration') {
    return copy.sort((a, b) => (b.durationSec ?? 0) - (a.durationSec ?? 0));
  }
  if (sortBy === 'title') {
    return copy.sort((a, b) => a.title.localeCompare(b.title));
  }
  if (sortBy === 'source') {
    return copy.sort((a, b) => a.sourceName.localeCompare(b.sourceName));
  }
  return copy;
}

/**
 * Unified Multi-Source Search Aggregator:
 * - Concurrency-limited parallel search across enabled sources
 * - Isolated per-source timeout & error capture
 * - Intelligent deduplication preserving alternateSources
 * - Source filtering & sorting
 */
export async function aggregateMultiSourceSearch(
  sources: readonly MusicSourceConfig[],
  opts: SearchAggregatorOptions
): Promise<AggregatedSearchOutcome> {
  const startedAt = Date.now();
  const query = opts.query.trim();
  const sortBy: SearchSortBy = opts.sortBy ?? 'relevance';
  if (!query) {
    return {
      query,
      sortBy,
      sourceIdFilter: opts.sourceIdFilter,
      tracks: [],
      rawCount: 0,
      errors: [],
      searchedSourceIds: [],
      durationMs: 0,
    };
  }

  const eligible = sources.filter((src) => {
    if (opts.sourceIdFilter && opts.sourceIdFilter !== 'all' && src.id !== opts.sourceIdFilter) {
      return false;
    }
    return isUnifiedSearchableSource(src);
  });

  if (eligible.length === 0) {
    return {
      query,
      sortBy,
      sourceIdFilter: opts.sourceIdFilter,
      tracks: [],
      rawCount: 0,
      errors: [],
      searchedSourceIds: [],
      durationMs: Date.now() - startedAt,
    };
  }

  const perSourceTimeoutMs = opts.perSourceTimeoutMs ?? 15_000;
  const maxConcurrency = opts.maxConcurrency ?? 4;
  const errors: MultiSourceSearchError[] = [];
  const allSongs: EchoSong[] = [];

  await runWithConcurrency(eligible, maxConcurrency, async (src) => {
    try {
      const songs = await withTimeout(
        searchSourceUnified(src, query, {
          page: opts.page ?? 1,
          limit: opts.limitPerSource ?? 20,
          signal: opts.signal,
          bypassCache: opts.bypassCache,
        }),
        perSourceTimeoutMs,
        src.name
      );
      allSongs.push(...songs);
    } catch (err) {
      errors.push({
        sourceId: src.id,
        sourceName: src.name,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  const mergedTracks = mergeMultiSourceSongs(
    allSongs,
    eligible.map((s) => s.id)
  );
  const sortedTracks = sortTracks(mergedTracks, sortBy);

  return {
    query,
    sortBy,
    sourceIdFilter: opts.sourceIdFilter,
    tracks: sortedTracks,
    rawCount: allSongs.length,
    errors,
    searchedSourceIds: eligible.map((s) => s.id),
    durationMs: Date.now() - startedAt,
  };
}
