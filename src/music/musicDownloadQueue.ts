import type { MusicQuality, MusicSourceConfig, MusicTrack } from '../types/music';
import { exportBinaryFile, exportTextFile } from '../utils/exportHelper';
import { nativeFetch } from '../utils/nativeFetch';
import { isTrackStreamExpired, resolvePlayableResourceUnified } from './core/MusicService';
import { musicTrackToEchoSong } from './core/MusicTypes';
import { resolveAutoLyrics } from './lyricsFetcher';
import { findFallbackTrackStream } from './pluginEngine';

export type MusicDownloadStatus =
  | 'queued'
  | 'resolving'
  | 'downloading'
  | 'done'
  | 'error'
  | 'cancelled';

export interface MusicDownloadTask {
  id: string;
  track: MusicTrack;
  status: MusicDownloadStatus;
  progress: number;
  filename: string;
  includeLrc: boolean;
  lrcExported?: boolean;
  error?: string;
  createdAt: number;
}

const UNSAFE_FILENAME_CHARS_RE = /[/\\:*?"<>|\u0000-\u001f]+/g;
const UNKNOWN_ARTIST_RE = /^(unknown|unknown artist|未知|未知歌手)$/i;

export function sanitizeDownloadSegment(input: string): string {
  return input.replace(UNSAFE_FILENAME_CHARS_RE, ' ').replace(/\s+/g, ' ').trim();
}

export function inferAudioExtension(url: string, contentType?: string | null): string {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('flac')) return 'flac';
  if (ct.includes('mp4') || ct.includes('m4a') || ct.includes('aac')) return 'm4a';
  if (ct.includes('ogg')) return 'ogg';
  if (ct.includes('opus')) return 'opus';
  if (ct.includes('wav')) return 'wav';
  if (ct.includes('webm')) return 'webm';
  if (ct.includes('mpeg') || ct.includes('mp3')) return 'mp3';

  try {
    const pathname = new URL(url).pathname.toLowerCase();
    const match = pathname.match(/\.(flac|mp3|m4a|aac|ogg|opus|wav|webm)$/);
    if (match) return match[1];
  } catch {
    const match = url.toLowerCase().match(/\.(flac|mp3|m4a|aac|ogg|opus|wav|webm)(?:\?|#|$)/);
    if (match) return match[1];
  }
  return 'mp3';
}

/**
 * Formats downloaded music file names cleanly as `歌手 - 歌名.{ext}`
 * (or `歌名.{ext}` when artist is empty/unknown).
 */
export function buildMusicDownloadFilename(
  track: Pick<MusicTrack, 'artist' | 'title'>,
  ext = 'mp3'
): string {
  const safeExt = ext.replace(/^\.+/, '').toLowerCase() || 'mp3';
  const title = sanitizeDownloadSegment(track.title) || 'Untitled';
  const rawArtist = track.artist.trim();
  const artist = UNKNOWN_ARTIST_RE.test(rawArtist) ? '' : sanitizeDownloadSegment(rawArtist);
  const base = artist ? `${artist} - ${title}` : title;
  return `${base.slice(0, 120)}.${safeExt}`;
}

export function buildLrcDownloadFilename(audioFilename: string): string {
  return audioFilename.replace(/\.[^.]+$/, '') + '.lrc';
}

export interface DownloadTrackOutcome {
  filename: string;
  lrcExported: boolean;
}

export async function downloadTrackToLocal(params: {
  track: MusicTrack;
  sources: MusicSourceConfig[];
  quality: MusicQuality;
  includeLrc: boolean;
  signal?: AbortSignal;
  onStatus?: (status: MusicDownloadStatus, progress: number, filename?: string) => void;
}): Promise<DownloadTrackOutcome> {
  const { track, sources, quality, includeLrc, signal, onStatus } = params;

  const ensureNotAborted = () => {
    if (signal?.aborted) {
      const err = new Error('Download cancelled');
      err.name = 'AbortError';
      throw err;
    }
  };

  ensureNotAborted();
  onStatus?.('resolving', 5);

  let streamUrl = track.streamUrl?.trim() || '';
  let streamHeaders: Record<string, string> | undefined = track.headers
    ? { ...track.headers }
    : undefined;
  const source = sources.find((s) => s.id === track.sourceId);
  const expired = Boolean(streamUrl) && isTrackStreamExpired(track);
  const needsResolve = !streamUrl || Boolean(track.lazyResolve) || expired;

  if (
    needsResolve &&
    source &&
    (source.type === 'native-open' ||
      source.type === 'plugin-js' ||
      source.type === 'api-manifest')
  ) {
    try {
      const resource = await resolvePlayableResourceUnified(
        musicTrackToEchoSong(track),
        source,
        quality,
        {
          forceRefresh: expired,
          signal,
        }
      );
      if (resource?.url) {
        streamUrl = resource.url;
        if (resource.headers) {
          streamHeaders = { ...streamHeaders, ...resource.headers };
        }
      } else {
        streamUrl = '';
      }
    } catch {
      ensureNotAborted();
      streamUrl = '';
    }
    if (!streamUrl) {
      ensureNotAborted();
      const fallback = await findFallbackTrackStream({
        track,
        sources,
        quality,
        failedSourceIds: new Set([source.id]),
      });
      if (fallback.hit) {
        streamUrl = fallback.hit.streamUrl;
        streamHeaders = fallback.hit.matchedTrack.headers
          ? { ...fallback.hit.matchedTrack.headers }
          : undefined;
      }
    }
  } else if (!streamUrl || expired) {
    const fallback = await findFallbackTrackStream({
      track,
      sources,
      quality,
      failedSourceIds: new Set(track.sourceId ? [track.sourceId] : []),
    });
    if (fallback.hit) {
      streamUrl = fallback.hit.streamUrl;
      streamHeaders = fallback.hit.matchedTrack.headers
        ? { ...fallback.hit.matchedTrack.headers }
        : undefined;
    }
  }

  if (!streamUrl || streamUrl.startsWith('blob:')) {
    throw new Error('No downloadable direct audio URL available for this track.');
  }

  ensureNotAborted();
  onStatus?.('downloading', 15);

  const res = await nativeFetch(streamUrl, {
    method: 'GET',
    ...(streamHeaders && Object.keys(streamHeaders).length > 0
      ? { headers: streamHeaders }
      : {}),
    signal,
    timeoutMs: 60_000,
  });
  if (!res.ok) {
    throw new Error(`Audio download failed (HTTP ${res.status}).`);
  }

  const contentType = res.headers.get('content-type');
  const ext = inferAudioExtension(streamUrl, contentType);
  const filename = buildMusicDownloadFilename(track, ext);
  onStatus?.('downloading', 20, filename);

  const totalBytesHeader = Number(res.headers.get('content-length') || '0');
  let blob: Blob;

  if (res.body && typeof res.body.getReader === 'function' && totalBytesHeader > 0) {
    const reader = res.body.getReader();
    const onAbort = () => {
      reader.cancel().catch(() => {});
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    const chunks: Uint8Array[] = [];
    let received = 0;
    try {
      while (true) {
        ensureNotAborted();
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          const pct = Math.min(95, 20 + Math.round((received / totalBytesHeader) * 75));
          onStatus?.('downloading', pct, filename);
        }
      }
    } finally {
      signal?.removeEventListener('abort', onAbort);
      reader.releaseLock();
    }
    const merged = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    blob = new Blob([merged], { type: contentType || 'audio/mpeg' });
  } else {
    const buf = await res.arrayBuffer();
    ensureNotAborted();
    blob = new Blob([buf], { type: contentType || 'audio/mpeg' });
    onStatus?.('downloading', 92, filename);
  }

  ensureNotAborted();
  const exportRes = await exportBinaryFile(filename, blob);
  if (exportRes === 'cancelled') {
    const err = new Error('Download cancelled');
    err.name = 'AbortError';
    throw err;
  }

  let lrcExported = false;
  if (includeLrc) {
    try {
      let lrcText = track.lrcContent?.trim() || '';
      if (!lrcText) {
        const matched = await resolveAutoLyrics(track, source, { signal });
        lrcText = matched?.lrc?.trim() || '';
      }
      if (lrcText) {
        const lrcName = buildLrcDownloadFilename(filename);
        const lrcRes = await exportTextFile(lrcName, lrcText, 'text/plain;charset=utf-8');
        lrcExported = lrcRes !== 'cancelled';
      }
    } catch {
      // Lyrics export failure should not fail a completed audio download
    }
  }

  onStatus?.('done', 100, filename);
  return { filename, lrcExported };
}
