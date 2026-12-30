import type {
  LrcLine,
  MusicSourceConfig,
  MusicTrack,
} from '../types/music';
import { naturalCompare } from '../utils/format';
import { nativeFetch } from '../utils/nativeFetch';
import {
  sanitizeRemoteHttpUrl,
  sanitizeUrlFromFeed,
} from '../utils/remoteUrlSafety';

export {
  clampLyricsOffsetSec,
  insertTrackNextInQueue,
  loadSavedMusicSources,
  loadSavedMusicTracks,
  pickNextTrackIndex,
  saveMusicSources,
  saveMusicTracks,
} from './musicStore';

const SAMPLE_ORIGIN = ['https:', '', 'music.example.invalid'].join('/');

export const SAMPLE_MUSIC_JSON = JSON.stringify(
  {
    name: 'My Self-Hosted Music Feed',
    tracks: [
      {
        title: 'Midnight Rain',
        artist: 'Echo Ensemble',
        album: 'Late Night Sessions',
        durationSec: 215,
        streamUrl: `${SAMPLE_ORIGIN}/audio/midnight-rain.mp3`,
        coverUrl: `${SAMPLE_ORIGIN}/covers/midnight-rain.jpg`,
        lrcContent:
          '[00:00.00]Midnight Rain\n[00:12.50]Soft drops on the studio glass\n[00:25.00]Warm tape hum in the dark',
      },
    ],
  },
  null,
  2
);

/**
 * Parses standard `.lrc` lyrics supporting multiple `[mm:ss.xx]` / `[mm:ss.xxx]` timestamps per line.
 */
const LRC_TAG_RE = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;
const LINE_SPLIT_RE = /\r?\n/;
const HTTP_SCHEME_RE = /^https?:\/\//i;
const M3U_DUR_RE = /^(-?\d+(?:\.\d+)?)/;
const M3U_LOGO_RE = /tvg-logo="([^"]+)"/i;
const URL_EXT_RE = /\.[a-z0-9]{2,5}$/i;
const TRAILING_SLASH_RE = /\/+$/;
const FILE_EXT_RE = /\.[^.]+$/;
const TRACK_NUM_PREFIX_RE = /^\d{1,3}[.\s_-]+/;
const DOUBLE_QUOTE_RE = /"/g;

export function parseLrc(raw: string): LrcLine[] {
  if (!raw || typeof raw !== 'string') return [];
  const lines: LrcLine[] = [];
  let lastTimeSec = -Infinity;
  let needsSort = false;

  for (const rawLine of raw.split(LINE_SPLIT_RE)) {
    const timestamps: number[] = [];
    let match: RegExpExecArray | null = null;
    LRC_TAG_RE.lastIndex = 0;
    while (true) {
      match = LRC_TAG_RE.exec(rawLine);
      if (!match) break;
      const min = Number(match[1]);
      const sec = Number(match[2]);
      const fracRaw = match[3] ?? '0';
      const frac = Number(fracRaw) / 10 ** fracRaw.length;
      if (Number.isFinite(min) && Number.isFinite(sec) && Number.isFinite(frac)) {
        timestamps.push(min * 60 + sec + frac);
      }
    }
    if (timestamps.length === 0) continue;
    const text = rawLine.replace(LRC_TAG_RE, '').trim();
    if (!text) continue;
    for (const timeSec of timestamps) {
      if (timeSec < lastTimeSec) needsSort = true;
      lastTimeSec = timeSec;
      lines.push({ timeSec, text });
    }
  }

  if (needsSort) {
    lines.sort((a, b) => a.timeSec - b.timeSec);
  }

  // Merge consecutive bilingual lines sharing the same timestamp (within 0.05s)
  const merged: LrcLine[] = [];
  for (const line of lines) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      !prev.translation &&
      Math.abs(line.timeSec - prev.timeSec) <= 0.05 &&
      line.text !== prev.text
    ) {
      prev.translation = line.text;
    } else {
      merged.push(line);
    }
  }
  return merged;
}

export function findActiveLrcIndex(lines: LrcLine[], currentTimeSec: number): number {
  if (lines.length === 0 || !Number.isFinite(currentTimeSec)) return -1;
  const target = currentTimeSec + 0.05;
  if (lines[0].timeSec > target) return -1;
  let lo = 0;
  let hi = lines.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lines[mid].timeSec <= target) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo;
}

function resolveFeedUrl(raw: string, feedUrl?: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  let resolved = trimmed;
  if (feedUrl && !HTTP_SCHEME_RE.test(trimmed)) {
    try {
      resolved = new URL(trimmed, feedUrl).toString();
    } catch {
      return undefined;
    }
  }
  return feedUrl
    ? sanitizeUrlFromFeed(resolved, feedUrl)
    : sanitizeRemoteHttpUrl(resolved, { allowLocal: false });
}

/**
 * Parses M3U / M3U8 playlists and internet radio stream lists.
 * Supports `#EXTINF:duration,Artist - Title`, `tvg-logo="..."`, `#EXTIMG:`, and relative URL resolution.
 */
export function parseM3uPlaylist(
  raw: string,
  opts: { sourceId: string; sourceName: string; feedUrl?: string }
): MusicTrack[] {
  if (!raw || typeof raw !== 'string') return [];
  const lines = raw.split(LINE_SPLIT_RE);
  const tracks: MusicTrack[] = [];

  let pendingTitle = '';
  let pendingArtist = opts.sourceName;
  let pendingDuration: number | undefined;
  let pendingCover: string | undefined;

  for (const lineRaw of lines) {
    const line = lineRaw.trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      const rest = line.slice('#EXTINF:'.length);
      const commaIdx = rest.indexOf(',');
      const metaPart = commaIdx >= 0 ? rest.slice(0, commaIdx) : rest;
      const displayPart = commaIdx >= 0 ? rest.slice(commaIdx + 1).trim() : '';

      const durMatch = metaPart.match(M3U_DUR_RE);
      if (durMatch) {
        const parsedDur = Number(durMatch[1]);
        pendingDuration = parsedDur > 0 ? Math.round(parsedDur) : undefined;
      }

      const logoMatch = metaPart.match(M3U_LOGO_RE);
      if (logoMatch?.[1]) {
        pendingCover = resolveFeedUrl(logoMatch[1], opts.feedUrl);
      }

      if (displayPart) {
        const dashIdx = displayPart.indexOf(' - ');
        if (dashIdx > 0) {
          pendingArtist = displayPart.slice(0, dashIdx).trim() || opts.sourceName;
          pendingTitle = displayPart.slice(dashIdx + 3).trim() || displayPart;
        } else {
          pendingTitle = displayPart;
          pendingArtist = opts.sourceName;
        }
      }
      continue;
    }

    if (line.startsWith('#EXTIMG:')) {
      const imgRaw = line.slice('#EXTIMG:'.length).trim();
      pendingCover = resolveFeedUrl(imgRaw, opts.feedUrl) ?? pendingCover;
      continue;
    }

    if (line.startsWith('#')) {
      continue;
    }

    const safeStreamUrl = resolveFeedUrl(line, opts.feedUrl);
    if (safeStreamUrl) {
      let title = pendingTitle;
      if (!title) {
        try {
          const pathname = new URL(safeStreamUrl).pathname;
          const base = pathname.split('/').pop() || 'Track';
          title = decodeURIComponent(base.replace(URL_EXT_RE, '')) || 'Track';
        } catch {
          title = `Track ${tracks.length + 1}`;
        }
      }

      tracks.push({
        id: `${opts.sourceId}_m3u_${tracks.length}`,
        title,
        artist: pendingArtist || opts.sourceName,
        durationSec: pendingDuration,
        streamUrl: safeStreamUrl,
        coverUrl: pendingCover,
        sourceId: opts.sourceId,
        sourceName: opts.sourceName,
      });
    }

    pendingTitle = '';
    pendingArtist = opts.sourceName;
    pendingDuration = undefined;
    pendingCover = undefined;
  }

  return tracks;
}

/**
 * Parses an open JSON music feed (`{ name?, tracks: [...] }` or a bare array of tracks).
 * Strictly validates HTTP(S) URLs against SSRF when loaded from public origins.
 */
export function parseCustomMusicJson(
  raw: string,
  opts: { sourceId: string; sourceName: string; feedUrl?: string }
): { name?: string; tracks: MusicTrack[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Invalid JSON music source format.');
  }

  let feedName: string | undefined;
  let items: unknown[] = [];

  if (Array.isArray(parsed)) {
    items = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.name === 'string' && obj.name.trim()) {
      feedName = obj.name.trim();
    }
    if (Array.isArray(obj.tracks)) {
      items = obj.tracks;
    } else if (Array.isArray(obj.items)) {
      items = obj.items;
    }
  }

  const effectiveSourceName = feedName || opts.sourceName;
  const tracks: MusicTrack[] = [];

  for (let i = 0; i < items.length; i++) {
    const entry = items[i];
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const rawStream =
      typeof rec.streamUrl === 'string'
        ? rec.streamUrl
        : typeof rec.url === 'string'
          ? rec.url
          : '';
    const streamUrl = resolveFeedUrl(rawStream, opts.feedUrl);
    if (!streamUrl) continue;

    const title =
      typeof rec.title === 'string' && rec.title.trim()
        ? rec.title.trim()
        : `Track ${tracks.length + 1}`;
    const artist =
      typeof rec.artist === 'string' && rec.artist.trim()
        ? rec.artist.trim()
        : effectiveSourceName;
    const album =
      typeof rec.album === 'string' && rec.album.trim() ? rec.album.trim() : undefined;
    const durationRaw =
      typeof rec.durationSec === 'number'
        ? rec.durationSec
        : typeof rec.duration === 'number'
          ? rec.duration
          : undefined;
    const durationSec =
      durationRaw !== undefined && Number.isFinite(durationRaw) && durationRaw > 0
        ? Math.round(durationRaw)
        : undefined;
    const coverUrl =
      typeof rec.coverUrl === 'string'
        ? resolveFeedUrl(rec.coverUrl, opts.feedUrl)
        : typeof rec.cover === 'string'
          ? resolveFeedUrl(rec.cover, opts.feedUrl)
          : undefined;
    const lyricsUrl =
      typeof rec.lyricsUrl === 'string'
        ? resolveFeedUrl(rec.lyricsUrl, opts.feedUrl)
        : undefined;
    const lrcContent =
      typeof rec.lrcContent === 'string' && rec.lrcContent.trim()
        ? rec.lrcContent
        : typeof rec.lrc === 'string' && rec.lrc.trim()
          ? rec.lrc
          : undefined;

    tracks.push({
      id: `${opts.sourceId}_json_${i}`,
      title,
      artist,
      album,
      durationSec,
      streamUrl,
      coverUrl,
      lyricsUrl,
      lrcContent,
      sourceId: opts.sourceId,
      sourceName: effectiveSourceName,
    });
  }

  if (tracks.length === 0) {
    throw new Error('No valid playable tracks found in JSON source.');
  }

  return { name: feedName, tracks };
}

interface SubsonicSong {
  id: string;
  title?: string;
  artist?: string;
  album?: string;
  duration?: number;
  coverArt?: string;
}

interface SubsonicEnvelope {
  'subsonic-response'?: {
    status?: string;
    error?: { message?: string };
    randomSongs?: { song?: SubsonicSong[] };
    searchResult3?: { song?: SubsonicSong[] };
  };
}

function buildSubsonicUrl(
  baseUrl: string,
  endpoint: string,
  username: string,
  password: string,
  extraParams: Record<string, string> = {}
): string {
  const cleanBase = baseUrl.replace(TRAILING_SLASH_RE, '');
  const params = new URLSearchParams({
    u: username,
    p: password,
    v: '1.16.1',
    c: 'EchoShelf',
    f: 'json',
    ...extraParams,
  });
  return `${cleanBase}/rest/${endpoint}?${params.toString()}`;
}

export async function fetchSubsonicTracks(cfg: MusicSourceConfig): Promise<MusicTrack[]> {
  const safeBase = sanitizeRemoteHttpUrl(cfg.url, { allowLocal: true });
  if (!safeBase) {
    throw new Error('Invalid OpenSubsonic / Navidrome server URL.');
  }
  const username = (cfg.username || '').trim();
  if (!username) {
    throw new Error('OpenSubsonic username is required.');
  }
  const password = cfg.password || '';

  const randomUrl = buildSubsonicUrl(safeBase, 'getRandomSongs.view', username, password, {
    size: '100',
  });
  const res = await nativeFetch(randomUrl, { timeoutMs: 20_000 });
  if (!res.ok) {
    throw new Error(`OpenSubsonic server returned HTTP ${res.status}`);
  }

  const data = (await res.json()) as SubsonicEnvelope;
  const sub = data?.['subsonic-response'];
  if (!sub || sub.status === 'failed') {
    throw new Error(sub?.error?.message || 'OpenSubsonic authentication or query failed.');
  }

  let songs: SubsonicSong[] = sub.randomSongs?.song ?? [];
  if (songs.length === 0) {
    const searchUrl = buildSubsonicUrl(safeBase, 'search3.view', username, password, {
      query: '',
      songCount: '100',
    });
    const searchRes = await nativeFetch(searchUrl, { timeoutMs: 20_000 });
    if (searchRes.ok) {
      const searchData = (await searchRes.json()) as SubsonicEnvelope;
      songs = searchData?.['subsonic-response']?.searchResult3?.song ?? [];
    }
  }

  if (songs.length === 0) {
    throw new Error('Connected to OpenSubsonic server, but no songs were returned.');
  }

  return songs
    .filter((s) => Boolean(s?.id))
    .map((song, idx) => {
      const streamUrl = buildSubsonicUrl(safeBase, 'stream.view', username, password, {
        id: song.id,
      });
      const coverUrl = song.coverArt
        ? buildSubsonicUrl(safeBase, 'getCoverArt.view', username, password, {
            id: song.coverArt,
            size: '300',
          })
        : undefined;

      return {
        id: `${cfg.id}_sub_${song.id}_${idx}`,
        title: song.title?.trim() || 'Untitled Track',
        artist: song.artist?.trim() || 'Unknown Artist',
        album: song.album?.trim() || undefined,
        durationSec:
          typeof song.duration === 'number' && song.duration > 0
            ? Math.round(song.duration)
            : undefined,
        streamUrl,
        coverUrl,
        sourceId: cfg.id,
        sourceName: cfg.name,
      };
    });
}

export async function fetchMusicSourceTracks(cfg: MusicSourceConfig): Promise<MusicTrack[]> {
  if (cfg.type === 'subsonic') {
    return fetchSubsonicTracks(cfg);
  }

  const safeUrl = sanitizeRemoteHttpUrl(cfg.url, { allowLocal: true });
  if (!safeUrl) {
    throw new Error('Please enter a valid HTTP(S) source URL.');
  }

  const res = await nativeFetch(safeUrl, { timeoutMs: 20_000 });
  if (!res.ok) {
    throw new Error(`Failed to fetch music source (HTTP ${res.status}).`);
  }
  const body = await res.text();

  if (cfg.type === 'm3u') {
    const tracks = parseM3uPlaylist(body, {
      sourceId: cfg.id,
      sourceName: cfg.name,
      feedUrl: safeUrl,
    });
    if (tracks.length === 0) {
      throw new Error('No playable streams found in M3U playlist.');
    }
    return tracks;
  }

  const { tracks } = parseCustomMusicJson(body, {
    sourceId: cfg.id,
    sourceName: cfg.name,
    feedUrl: safeUrl,
  });
  return tracks;
}

const LOCAL_AUDIO_EXT_RE = /\.(mp3|m4a|flac|wav|ogg|opus|aac|webm)$/i;
const LOCAL_LRC_EXT_RE = /\.lrc$/i;

export function parseLocalTrackFilename(
  filename: string,
  fallbackArtist: string
): { title: string; artist: string } {
  const stem = filename.replace(FILE_EXT_RE, '').trim();
  // Strip optional leading track numbers like "01. ", "01 - ", "01_"
  const cleaned = stem.replace(TRACK_NUM_PREFIX_RE, '').trim() || stem;
  const dashIdx = cleaned.indexOf(' - ');
  if (dashIdx > 0) {
    const artist = cleaned.slice(0, dashIdx).trim();
    const title = cleaned.slice(dashIdx + 3).trim();
    if (artist && title) {
      return { artist, title };
    }
  }
  return { title: cleaned || filename, artist: fallbackArtist };
}

/**
 * Builds playable session tracks from user-selected local audio files, automatically pairing
 * any co-selected `.lrc` lyric files whose base filename matches.
 */
export async function buildLocalMusicTracks(
  files: File[],
  opts: { sourceId: string; sourceName: string }
): Promise<MusicTrack[]> {
  const audioFiles: File[] = [];
  const lrcFiles: File[] = [];
  for (const f of files) {
    if (LOCAL_AUDIO_EXT_RE.test(f.name) || f.type.startsWith('audio/')) {
      audioFiles.push(f);
    } else if (LOCAL_LRC_EXT_RE.test(f.name)) {
      lrcFiles.push(f);
    }
  }

  if (audioFiles.length === 0) return [];
  audioFiles.sort((a, b) => naturalCompare(a.name, b.name));

  const lrcMap = new Map<string, string>();
  if (lrcFiles.length > 0) {
    await Promise.all(
      lrcFiles.map(async (f) => {
        try {
          const key = f.name.replace(LOCAL_LRC_EXT_RE, '').trim().toLowerCase();
          const text = await f.text();
          if (key && text.trim()) {
            lrcMap.set(key, text);
          }
        } catch {
          // Ignore unreadable lyric file
        }
      })
    );
  }

  return audioFiles.map((file, idx) => {
    const stemKey = file.name.replace(FILE_EXT_RE, '').trim().toLowerCase();
    const { title, artist } = parseLocalTrackFilename(file.name, opts.sourceName);
    return {
      id: `${opts.sourceId}_local_${idx}_${file.size}`,
      title,
      artist,
      streamUrl: URL.createObjectURL(file),
      lrcContent: lrcMap.get(stemKey),
      sourceId: opts.sourceId,
      sourceName: opts.sourceName,
    };
  });
}

/**
 * Exports remote tracks (excluding transient session `blob:` URLs) into a standard M3U playlist.
 */
export function exportTracksToM3u(tracks: MusicTrack[]): string {
  const remote = tracks.filter((tr) => tr.streamUrl && !tr.streamUrl.startsWith('blob:'));
  if (remote.length === 0) return '';
  const lines = ['#EXTM3U'];
  for (const tr of remote) {
    const dur = typeof tr.durationSec === 'number' && tr.durationSec > 0 ? Math.round(tr.durationSec) : -1;
    const logo = tr.coverUrl ? ` tvg-logo="${tr.coverUrl.replace(DOUBLE_QUOTE_RE, '')}"` : '';
    lines.push(`#EXTINF:${dur}${logo},${tr.artist} - ${tr.title}`);
    lines.push(tr.streamUrl);
  }
  return lines.join('\n');
}

/**
 * Exports remote tracks (excluding transient session `blob:` URLs) into EchoShelf Open JSON schema.
 */
export function exportTracksToJson(tracks: MusicTrack[], playlistName: string): string {
  const remote = tracks.filter((tr) => tr.streamUrl && !tr.streamUrl.startsWith('blob:'));
  if (remote.length === 0) return '';
  return JSON.stringify(
    {
      name: playlistName || 'EchoShelf Playlist',
      exportedAt: new Date().toISOString(),
      tracks: remote.map((tr) => ({
        title: tr.title,
        artist: tr.artist,
        ...(tr.album ? { album: tr.album } : {}),
        ...(tr.durationSec ? { durationSec: tr.durationSec } : {}),
        streamUrl: tr.streamUrl,
        ...(tr.coverUrl ? { coverUrl: tr.coverUrl } : {}),
        ...(tr.lrcContent ? { lrc: tr.lrcContent } : {}),
      })),
    },
    null,
    2
  );
}
