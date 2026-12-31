import type { MusicSourceConfig, MusicTrack } from '../types/music';
import { nativeFetch } from '../utils/nativeFetch';
import { parseLrc } from './musicSources';
import { resolveDynamicTrackLyric } from './pluginEngine';

const LRC_CACHE_STORAGE_KEY = 'echoshelf_music_lrc_cache_v1';
const MAX_CACHED_LRC_ENTRIES = 160;
const LRCLIB_API_BASE = 'https://lrclib.net/api';

const NOISE_PARENS_RE =
  /\s*[(（【[](?:official\s*(?:music\s*)?video|mv|audio|lyric(?:s)?|hq|hd|flac|320k|128k|mp3|aac|lossless|remaster(?:ed)?|live|无损|高品|纯音乐|伴奏|现场版?)[^)）】\]]*[)）】\]]/gi;
const AUDIO_EXT_RE = /\.(mp3|m4a|flac|wav|ogg|opus|aac|webm)$/i;
const RADIO_HINT_RE = /\b(radio\s*paradise|somafm|fm\b|live\s*stream|main\s*mix|mellow\s*mix|rock\s*mix)\b/i;

export type AutoLyricsProvider = 'cache' | 'plugin' | 'lrclib';

export interface AutoLyricsResult {
  lrc: string;
  provider: AutoLyricsProvider;
}

interface LrcCacheEntry {
  lrc: string;
  savedAt: number;
}

/**
 * Strips common quality/format suffixes and file extensions so LRCLIB lookup
 * matches clean song titles.
 */
export function cleanTrackTitleForLyrics(rawTitle: string): string {
  return rawTitle
    .replace(AUDIO_EXT_RE, '')
    .replace(NOISE_PARENS_RE, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function cleanArtistForLyrics(rawArtist: string): string {
  const cleaned = rawArtist.replace(/\s{2,}/g, ' ').trim();
  if (/^(unknown|unknown artist|未知|未知歌手|local|本地音乐|群星|various artists)$/i.test(cleaned)) {
    return '';
  }
  return cleaned;
}

export function buildLyricsCacheKey(title: string, artist: string): string {
  const t = cleanTrackTitleForLyrics(title).toLowerCase();
  const a = cleanArtistForLyrics(artist).toLowerCase();
  return `${a}::${t}`;
}

/**
 * Detects 24/7 live internet radio streams where per-song online LRC lookup
 * would produce noise during automatic playback.
 */
export function isLikelyLiveRadioStream(track: MusicTrack): boolean {
  if (!track.durationSec && /\.m3u8(\?|$)/i.test(track.streamUrl || '')) {
    return true;
  }
  if (!track.durationSec && RADIO_HINT_RE.test(`${track.title} ${track.artist} ${track.sourceName}`)) {
    return true;
  }
  return false;
}

function loadLrcCache(): Record<string, LrcCacheEntry> {
  try {
    const raw = localStorage.getItem(LRC_CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, LrcCacheEntry> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (
        v &&
        typeof v === 'object' &&
        typeof (v as LrcCacheEntry).lrc === 'string' &&
        (v as LrcCacheEntry).lrc.trim()
      ) {
        clean[k] = {
          lrc: (v as LrcCacheEntry).lrc,
          savedAt:
            typeof (v as LrcCacheEntry).savedAt === 'number'
              ? (v as LrcCacheEntry).savedAt
              : Date.now(),
        };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function saveLrcCache(cache: Record<string, LrcCacheEntry>): void {
  try {
    const entries = Object.entries(cache);
    if (entries.length > MAX_CACHED_LRC_ENTRIES) {
      entries.sort((a, b) => b[1].savedAt - a[1].savedAt);
      const trimmed = Object.fromEntries(entries.slice(0, MAX_CACHED_LRC_ENTRIES));
      localStorage.setItem(LRC_CACHE_STORAGE_KEY, JSON.stringify(trimmed));
      return;
    }
    localStorage.setItem(LRC_CACHE_STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedLrc(title: string, artist: string): string | null {
  const key = buildLyricsCacheKey(title, artist);
  if (!key || key === '::') return null;
  const cache = loadLrcCache();
  return cache[key]?.lrc ?? null;
}

export function setCachedLrc(title: string, artist: string, lrc: string): void {
  const trimmed = lrc.trim();
  if (!trimmed) return;
  const key = buildLyricsCacheKey(title, artist);
  if (!key || key === '::') return;
  const cache = loadLrcCache();
  cache[key] = { lrc: trimmed, savedAt: Date.now() };
  saveLrcCache(cache);
}

interface LrclibRecord {
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
  trackName?: string;
  artistName?: string;
  duration?: number;
}

function pickBestSyncedLrc(records: LrclibRecord[], targetDurationSec?: number): string | null {
  const withSynced = records.filter(
    (rec) => typeof rec?.syncedLyrics === 'string' && parseLrc(rec.syncedLyrics).length > 0
  );
  if (withSynced.length === 0) return null;
  if (!targetDurationSec || targetDurationSec <= 0) {
    return withSynced[0].syncedLyrics?.trim() ?? null;
  }
  const sorted = [...withSynced].sort((a, b) => {
    const da =
      typeof a.duration === 'number' && a.duration > 0
        ? Math.abs(a.duration - targetDurationSec)
        : 9999;
    const db =
      typeof b.duration === 'number' && b.duration > 0
        ? Math.abs(b.duration - targetDurationSec)
        : 9999;
    return da - db;
  });
  return sorted[0].syncedLyrics?.trim() ?? null;
}

type FetchLike = (
  url: string,
  opts?: { timeoutMs?: number; signal?: AbortSignal }
) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

/**
 * Queries the open, free LRCLIB API for timestamped `.lrc` lyrics.
 * Tries exact `/api/get` first, then falls back to `/api/search`.
 */
export async function fetchLrclibLyrics(
  track: MusicTrack,
  fetchFn: FetchLike = nativeFetch,
  signal?: AbortSignal
): Promise<string | null> {
  if (signal?.aborted) return null;
  const cleanTitle = cleanTrackTitleForLyrics(track.title);
  if (!cleanTitle) return null;
  const cleanArtist = cleanArtistForLyrics(track.artist);

  // 1. Exact lookup via /api/get when artist is known
  if (cleanArtist) {
    try {
      const params = new URLSearchParams({
        track_name: cleanTitle,
        artist_name: cleanArtist,
      });
      if (track.album?.trim()) params.set('album_name', track.album.trim());
      if (track.durationSec && track.durationSec > 0) {
        params.set('duration', String(Math.round(track.durationSec)));
      }
      const res = await fetchFn(`${LRCLIB_API_BASE}/get?${params.toString()}`, {
        timeoutMs: 10_000,
        signal,
      });
      if (signal?.aborted) return null;
      if (res.ok) {
        const data = (await res.json()) as LrclibRecord;
        const synced = pickBestSyncedLrc([data], track.durationSec);
        if (synced) return synced;
      }
    } catch {
      if (signal?.aborted) return null;
      // Fall through to search endpoint
    }
  }

  if (signal?.aborted) return null;

  // 2. Fuzzy search via /api/search
  try {
    const params = new URLSearchParams();
    params.set('q', cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle);
    const res = await fetchFn(`${LRCLIB_API_BASE}/search?${params.toString()}`, {
      timeoutMs: 10_000,
      signal,
    });
    if (signal?.aborted || !res.ok) return null;
    const list = (await res.json()) as unknown;
    if (!Array.isArray(list)) return null;
    return pickBestSyncedLrc(list as LrclibRecord[], track.durationSec);
  } catch {
    return null;
  }
}

/**
 * Multi-tier automatic lyrics resolver:
 * 1. Local LRC cache (instant, offline)
 * 2. Single-URL plugin / Open API manifest `getLyric` (when source supports it)
 * 3. Open LRCLIB synced lyrics database
 */
export async function resolveAutoLyrics(
  track: MusicTrack,
  source?: MusicSourceConfig,
  opts?: { skipCache?: boolean; fetchFn?: FetchLike; signal?: AbortSignal }
): Promise<AutoLyricsResult | null> {
  if (opts?.signal?.aborted) return null;

  if (!opts?.skipCache) {
    const cached = getCachedLrc(track.title, track.artist);
    if (cached && parseLrc(cached).length > 0) {
      return { lrc: cached, provider: 'cache' };
    }
  }

  if (source && (source.type === 'plugin-js' || source.type === 'api-manifest')) {
    try {
      const pluginLrc = await resolveDynamicTrackLyric(source, track);
      if (opts?.signal?.aborted) return null;
      if (pluginLrc && parseLrc(pluginLrc).length > 0) {
        setCachedLrc(track.title, track.artist, pluginLrc);
        return { lrc: pluginLrc, provider: 'plugin' };
      }
    } catch {
      if (opts?.signal?.aborted) return null;
      // Plugin lyric failure should fall back to LRCLIB
    }
  }

  if (opts?.signal?.aborted) return null;

  const lrclibLrc = await fetchLrclibLyrics(track, opts?.fetchFn, opts?.signal);
  if (opts?.signal?.aborted) return null;
  if (lrclibLrc) {
    setCachedLrc(track.title, track.artist, lrclibLrc);
    return { lrc: lrclibLrc, provider: 'lrclib' };
  }

  return null;
}
