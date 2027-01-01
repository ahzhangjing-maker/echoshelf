import type { MusicQuality } from '../../types/music';
import type { EchoSong, PlayableResource } from './MusicTypes';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  sourceId?: string;
}

const DEFAULT_SEARCH_TTL_MS = 2 * 60 * 1000; // 2 minutes
const DEFAULT_METADATA_TTL_MS = 10 * 60 * 1000; // 10 minutes
const DEFAULT_LYRICS_TTL_MS = 30 * 60 * 1000; // 30 minutes
const DEFAULT_STREAM_TTL_MS = 15 * 60 * 1000; // 15 minutes fallback if source omits expiry
const STREAM_EXPIRY_SAFETY_BUFFER_MS = 20 * 1000; // refresh 20s before expiration

class BoundedTtlCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly maxEntries: number;

  constructor(maxEntries: number) {
    this.maxEntries = maxEntries;
  }

  get(key: string, now = Date.now(), bufferMs = 0): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt - bufferMs <= now) {
      this.store.delete(key);
      return undefined;
    }
    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, expiresAt: number, sourceId?: string): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }
    this.store.set(key, { value, expiresAt, sourceId });
  }

  invalidateSource(sourceId: string): void {
    for (const [k, v] of this.store.entries()) {
      if (v.sourceId === sourceId) {
        this.store.delete(k);
      }
    }
  }

  clear(): void {
    this.store.clear();
  }

  get size(): number {
    return this.store.size;
  }
}

export class MusicCacheStore {
  private readonly streamCache = new BoundedTtlCache<PlayableResource>(200);
  private readonly searchCache = new BoundedTtlCache<EchoSong[]>(120);
  private readonly metadataCache = new BoundedTtlCache<EchoSong>(400);
  private readonly lyricsCache = new BoundedTtlCache<string>(240);

  private streamKey(sourceId: string, songId: string, quality: MusicQuality): string {
    return `${sourceId}::${songId}::${quality}`;
  }

  private searchKey(sourceId: string, query: string, page: number, limit: number): string {
    return `${sourceId}::${query.trim().toLowerCase()}::${page}::${limit}`;
  }

  getStream(
    sourceId: string,
    songId: string,
    quality: MusicQuality,
    now = Date.now()
  ): PlayableResource | undefined {
    return this.streamCache.get(
      this.streamKey(sourceId, songId, quality),
      now,
      STREAM_EXPIRY_SAFETY_BUFFER_MS
    );
  }

  setStream(
    sourceId: string,
    songId: string,
    quality: MusicQuality,
    resource: PlayableResource,
    now = Date.now()
  ): void {
    const expiresAt =
      typeof resource.expiresAt === 'number' && resource.expiresAt > now
        ? resource.expiresAt
        : now + DEFAULT_STREAM_TTL_MS;
    this.streamCache.set(
      this.streamKey(sourceId, songId, quality),
      { ...resource, expiresAt },
      expiresAt,
      sourceId
    );
  }

  getSearch(
    sourceId: string,
    query: string,
    page: number,
    limit: number,
    now = Date.now()
  ): EchoSong[] | undefined {
    return this.searchCache.get(this.searchKey(sourceId, query, page, limit), now);
  }

  setSearch(
    sourceId: string,
    query: string,
    page: number,
    limit: number,
    songs: EchoSong[],
    ttlMs = DEFAULT_SEARCH_TTL_MS,
    now = Date.now()
  ): void {
    this.searchCache.set(
      this.searchKey(sourceId, query, page, limit),
      songs,
      now + ttlMs,
      sourceId
    );
    for (const song of songs) {
      this.setSongMetadata(song, DEFAULT_METADATA_TTL_MS, now);
    }
  }

  getSongMetadata(songId: string, now = Date.now()): EchoSong | undefined {
    return this.metadataCache.get(songId, now);
  }

  setSongMetadata(song: EchoSong, ttlMs = DEFAULT_METADATA_TTL_MS, now = Date.now()): void {
    this.metadataCache.set(song.id, song, now + ttlMs, song.sourceId);
  }

  getLyrics(sourceId: string, songId: string, now = Date.now()): string | undefined {
    return this.lyricsCache.get(`${sourceId}::${songId}`, now);
  }

  setLyrics(
    sourceId: string,
    songId: string,
    lrc: string,
    ttlMs = DEFAULT_LYRICS_TTL_MS,
    now = Date.now()
  ): void {
    if (!lrc.trim()) return;
    this.lyricsCache.set(`${sourceId}::${songId}`, lrc, now + ttlMs, sourceId);
  }

  invalidateSource(sourceId: string): void {
    this.streamCache.invalidateSource(sourceId);
    this.searchCache.invalidateSource(sourceId);
    this.metadataCache.invalidateSource(sourceId);
    this.lyricsCache.invalidateSource(sourceId);
  }

  clearAll(): void {
    this.streamCache.clear();
    this.searchCache.clear();
    this.metadataCache.clear();
    this.lyricsCache.clear();
  }
}

export const musicCache = new MusicCacheStore();
