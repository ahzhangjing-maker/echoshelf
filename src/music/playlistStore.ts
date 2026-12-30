import type { MusicPlaylist, MusicTrack } from '../types/music';
import { generateId } from '../utils/format';
import { nativeFetch } from '../utils/nativeFetch';
import { sanitizeRemoteHttpUrl, sanitizeUrlFromFeed } from '../utils/remoteUrlSafety';
import { parseM3uPlaylist } from './musicSources';

const PLAYLISTS_STORAGE_KEY = 'echoshelf_music_playlists_v1';
const MAX_PLAYLISTS = 60;
const MAX_TRACKS_PER_PLAYLIST = 500;

export function loadSavedPlaylists(): MusicPlaylist[] {
  try {
    const raw = localStorage.getItem(PLAYLISTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is MusicPlaylist =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as MusicPlaylist).id === 'string' &&
          typeof (item as MusicPlaylist).name === 'string' &&
          Array.isArray((item as MusicPlaylist).trackIds)
      )
      .map((pl) => ({
        ...pl,
        trackIds: pl.trackIds.filter((id): id is string => typeof id === 'string'),
      }))
      .slice(0, MAX_PLAYLISTS);
  } catch {
    return [];
  }
}

export function savePlaylists(playlists: MusicPlaylist[]): void {
  try {
    localStorage.setItem(PLAYLISTS_STORAGE_KEY, JSON.stringify(playlists.slice(0, MAX_PLAYLISTS)));
  } catch {
    // Ignore storage quota errors
  }
}

export function createPlaylistItem(
  playlists: MusicPlaylist[],
  name: string,
  description?: string,
  idGenerator: () => string = () => generateId('mpl')
): { next: MusicPlaylist[]; created: MusicPlaylist | null } {
  const cleanName = name.trim();
  if (!cleanName) return { next: playlists, created: null };
  const now = Date.now();
  const created: MusicPlaylist = {
    id: idGenerator(),
    name: cleanName.slice(0, 80),
    description: description?.trim() ? description.trim().slice(0, 200) : undefined,
    trackIds: [],
    createdAt: now,
    updatedAt: now,
  };
  return {
    next: [created, ...playlists].slice(0, MAX_PLAYLISTS),
    created,
  };
}

export function renamePlaylistItem(
  playlists: MusicPlaylist[],
  playlistId: string,
  name: string,
  description?: string
): MusicPlaylist[] {
  const cleanName = name.trim();
  if (!cleanName) return playlists;
  const now = Date.now();
  return playlists.map((pl) =>
    pl.id === playlistId
      ? {
          ...pl,
          name: cleanName.slice(0, 80),
          description:
            description !== undefined
              ? description.trim()
                ? description.trim().slice(0, 200)
                : undefined
              : pl.description,
          updatedAt: now,
        }
      : pl
  );
}

export function deletePlaylistItem(playlists: MusicPlaylist[], playlistId: string): MusicPlaylist[] {
  return playlists.filter((pl) => pl.id !== playlistId);
}

export function addTrackIdToPlaylist(
  playlists: MusicPlaylist[],
  playlistId: string,
  trackId: string
): MusicPlaylist[] {
  if (!trackId) return playlists;
  const now = Date.now();
  return playlists.map((pl) => {
    if (pl.id !== playlistId) return pl;
    if (pl.trackIds.includes(trackId)) return pl;
    return {
      ...pl,
      trackIds: [...pl.trackIds, trackId].slice(0, MAX_TRACKS_PER_PLAYLIST),
      updatedAt: now,
    };
  });
}

export function removeTrackIdFromPlaylist(
  playlists: MusicPlaylist[],
  playlistId: string,
  trackId: string
): MusicPlaylist[] {
  const now = Date.now();
  return playlists.map((pl) => {
    if (pl.id !== playlistId) return pl;
    if (!pl.trackIds.includes(trackId)) return pl;
    return {
      ...pl,
      trackIds: pl.trackIds.filter((id) => id !== trackId),
      updatedAt: now,
    };
  });
}

export function moveTrackIdInPlaylist(
  playlists: MusicPlaylist[],
  playlistId: string,
  trackId: string,
  direction: 'up' | 'down'
): MusicPlaylist[] {
  const now = Date.now();
  return playlists.map((pl) => {
    if (pl.id !== playlistId) return pl;
    const idx = pl.trackIds.indexOf(trackId);
    if (idx < 0) return pl;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= pl.trackIds.length) return pl;
    const copy = [...pl.trackIds];
    const [moved] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, moved);
    return {
      ...pl,
      trackIds: copy,
      updatedAt: now,
    };
  });
}

/**
 * Resolves a playlist's ordered track IDs against the current track library,
 * preserving exact user-defined ordering and skipping missing IDs.
 */
export function resolvePlaylistTracks(
  playlist: MusicPlaylist,
  allTracks: MusicTrack[]
): MusicTrack[] {
  if (playlist.trackIds.length === 0) return [];
  const byId = new Map<string, MusicTrack>();
  for (const tr of allTracks) byId.set(tr.id, tr);
  const resolved: MusicTrack[] = [];
  for (const id of playlist.trackIds) {
    const tr = byId.get(id);
    if (tr) resolved.push(tr);
  }
  return resolved;
}

// ─── External Playlist Migration (JSON / M3U / "Title - Artist" Text List) ───

export interface ParsedExternalPlaylist {
  name: string;
  tracks: MusicTrack[];
  metadataOnlyCount: number;
  sourceUrl?: string;
}

export const PLAYLIST_IMPORT_SOURCE_ID = 'playlist-import';

const LEADING_INDEX_RE = /^\s*(?:\d{1,4}\s*[.、)\]]\s*|[-*•·]\s+)/;
const LINE_SPLIT_RE = /\s+(?:-|—|–|\|)\s+|\t+|(?<=[^\s])\s*[-—–]\s*(?=[^\s])/;
const HTML_DOC_RE = /^\s*(?:<!doctype\s+html|<html\b)/i;

function pickFirstString(obj: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return '';
}

function parseDurationIntervalSec(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 36000 ? Math.round(raw / 1000) : raw;
  }
  if (typeof raw !== 'string') return undefined;
  const parts = raw
    .trim()
    .split(':')
    .map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return undefined;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return undefined;
}

function normalizeJsonArtist(obj: Record<string, unknown>): string {
  const direct = pickFirstString(obj, ['artist', 'singer', 'author', 'artistName']);
  if (direct) return direct;
  const arr = obj.artists ?? obj.ar;
  if (Array.isArray(arr)) {
    const names = arr
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          return pickFirstString(item as Record<string, unknown>, ['name', 'title']);
        }
        return '';
      })
      .filter(Boolean);
    if (names.length > 0) return names.join(' / ');
  }
  return '未知歌手';
}

/**
 * Parses a plain-text song list (`Title - Artist`, `1. Title - Artist`, `Title\tArtist`)
 * into metadata-only `MusicTrack` entries that auto-resolve via searchable sources on play.
 */
export function parsePlaylistTextList(
  rawText: string,
  opts?: { name?: string; idGenerator?: () => string }
): ParsedExternalPlaylist {
  const makeId = opts?.idGenerator ?? (() => generateId('mimp'));
  const lines = rawText.split(/\r?\n/);
  let detectedName = opts?.name?.trim() || '';
  const tracks: MusicTrack[] = [];
  const seen = new Set<string>();

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) {
      const headerMatch = trimmed.match(/^#\s*(?:playlist|name|歌单)\s*[:：]\s*(.+)$/i);
      if (headerMatch && !detectedName) {
        detectedName = headerMatch[1].trim();
      }
      continue;
    }

    const cleaned = trimmed.replace(LEADING_INDEX_RE, '').trim();
    if (!cleaned) continue;

    let title = cleaned;
    let artist = '未知歌手';
    const parts = cleaned.split(LINE_SPLIT_RE).map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      title = parts[0];
      artist = parts.slice(1).join(' - ');
    }

    const dedupKey = `${title.toLowerCase()}::${artist.toLowerCase()}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    tracks.push({
      id: makeId(),
      title,
      artist,
      streamUrl: '',
      sourceId: PLAYLIST_IMPORT_SOURCE_ID,
      sourceName: detectedName || '导入歌单',
      lazyResolve: true,
    });
    if (tracks.length >= MAX_TRACKS_PER_PLAYLIST) break;
  }

  const finalName = detectedName || '导入歌单';
  for (const tr of tracks) {
    tr.sourceName = finalName;
  }

  return {
    name: finalName,
    tracks,
    metadataOnlyCount: tracks.length,
  };
}

/**
 * Parses public JSON, M3U/M3U8, or plain-text `"Title - Artist"` playlist content
 * into an EchoShelf local playlist payload.
 */
export function parseExternalPlaylistContent(
  rawText: string,
  opts?: { name?: string; fallbackName?: string; sourceUrl?: string; idGenerator?: () => string }
): ParsedExternalPlaylist {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Playlist content is empty.');
  }
  if (HTML_DOC_RE.test(trimmed)) {
    throw new Error('Received an HTML webpage instead of JSON, M3U, or text playlist content.');
  }

  const makeId = opts?.idGenerator ?? (() => generateId('mimp'));
  const defaultName = opts?.name?.trim() || opts?.fallbackName?.trim() || '导入歌单';

  // 1) M3U / M3U8 playlist
  if (/^#EXTM3U\b/i.test(trimmed) || trimmed.includes('#EXTINF:')) {
    const parsed = parseM3uPlaylist(trimmed, {
      sourceId: PLAYLIST_IMPORT_SOURCE_ID,
      sourceName: defaultName,
      feedUrl: opts?.sourceUrl,
    });
    if (parsed.length === 0) {
      throw new Error('No playable entries found in M3U playlist.');
    }
    return {
      name: defaultName,
      tracks: parsed.slice(0, MAX_TRACKS_PER_PLAYLIST),
      metadataOnlyCount: 0,
      sourceUrl: opts?.sourceUrl,
    };
  }

  // 2) JSON playlist (supports EchoShelf JSON, LX Music exports, MusicFree exports, or array of tracks)
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(trimmed);
    } catch {
      throw new Error('Invalid JSON playlist syntax.');
    }

    let playlistName = opts?.name?.trim() || '';
    let rawList: unknown[] = [];

    if (Array.isArray(parsedJson)) {
      rawList = parsedJson;
    } else if (parsedJson && typeof parsedJson === 'object') {
      const obj = parsedJson as Record<string, unknown>;
      if (!playlistName) {
        playlistName = pickFirstString(obj, ['name', 'title', 'playlistName']);
      }
      const nestedPlaylist =
        obj.playlist && typeof obj.playlist === 'object'
          ? (obj.playlist as Record<string, unknown>)
          : null;
      if (nestedPlaylist && !playlistName) {
        playlistName = pickFirstString(nestedPlaylist, ['name', 'title']);
      }

      // LX Music single playlist export: { type: 'playList' | 'lx_list', data: { name, list: [...] } }
      const nestedData =
        obj.data && !Array.isArray(obj.data) && typeof obj.data === 'object'
          ? (obj.data as Record<string, unknown>)
          : null;
      if (nestedData && !playlistName) {
        playlistName = pickFirstString(nestedData, ['name', 'title']);
      }

      // LX Music allData backup export: { type: 'allData', defaultList: { list }, userList: [{ name, list }] }
      let lxBackupList: unknown[] | null = null;
      if (Array.isArray(obj.userList)) {
        for (const entry of obj.userList) {
          if (entry && typeof entry === 'object') {
            const rec = entry as Record<string, unknown>;
            if (Array.isArray(rec.list) && rec.list.length > 0) {
              lxBackupList = rec.list;
              if (!playlistName) {
                playlistName = pickFirstString(rec, ['name', 'title']);
              }
              break;
            }
          }
        }
      }
      if (!lxBackupList && obj.defaultList && typeof obj.defaultList === 'object') {
        const defRec = obj.defaultList as Record<string, unknown>;
        if (Array.isArray(defRec.list) && defRec.list.length > 0) {
          lxBackupList = defRec.list;
          if (!playlistName) {
            playlistName = pickFirstString(defRec, ['name']) || 'LX Default List';
          }
        }
      }

      const candidateArrays = [
        obj.tracks,
        obj.list,
        obj.songs,
        obj.musicList,
        obj.data,
        nestedData?.list,
        nestedData?.tracks,
        nestedData?.songs,
        nestedPlaylist?.tracks,
        nestedPlaylist?.list,
        nestedPlaylist?.songs,
        lxBackupList,
      ];
      for (const candidate of candidateArrays) {
        if (Array.isArray(candidate)) {
          rawList = candidate;
          break;
        }
      }
    }

    const finalName = playlistName || defaultName;
    const tracks: MusicTrack[] = [];
    let metadataOnlyCount = 0;

    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const title = pickFirstString(rec, ['title', 'name', 'songName']);
      if (!title) continue;
      const artist = normalizeJsonArtist(rec);
      const album =
        pickFirstString(rec, ['album', 'albumName']) ||
        (rec.al && typeof rec.al === 'object'
          ? pickFirstString(rec.al as Record<string, unknown>, ['name'])
          : undefined);
      const rawUrl = pickFirstString(rec, ['streamUrl', 'url', 'audioUrl', 'src']);
      const safeUrl = rawUrl
        ? opts?.sourceUrl
          ? sanitizeUrlFromFeed(rawUrl, opts.sourceUrl)
          : sanitizeRemoteHttpUrl(rawUrl, { allowLocal: true })
        : null;
      const coverRaw = pickFirstString(rec, ['coverUrl', 'cover', 'artwork', 'picUrl', 'img']);
      const safeCover = coverRaw
        ? opts?.sourceUrl
          ? sanitizeUrlFromFeed(coverRaw, opts.sourceUrl) ?? undefined
          : sanitizeRemoteHttpUrl(coverRaw, { allowLocal: true }) ?? undefined
        : undefined;
      const durationSec =
        parseDurationIntervalSec(rec.durationSec) ??
        parseDurationIntervalSec(rec.duration) ??
        parseDurationIntervalSec(rec.interval);
      const platform = pickFirstString(rec, ['platform', 'source']) || undefined;
      const hasLxMeta = Boolean(platform || rec.songmid || rec.hash || rec.interval);

      if (!safeUrl) metadataOnlyCount += 1;

      tracks.push({
        id: makeId(),
        title,
        artist,
        album: album || undefined,
        durationSec,
        streamUrl: safeUrl ?? '',
        coverUrl: safeCover,
        sourceId: PLAYLIST_IMPORT_SOURCE_ID,
        sourceName: finalName,
        platform: platform?.toLowerCase(),
        rawTrack: hasLxMeta ? rec : undefined,
        lazyResolve: !safeUrl,
      });
      if (tracks.length >= MAX_TRACKS_PER_PLAYLIST) break;
    }

    if (tracks.length === 0) {
      throw new Error('No tracks found in JSON playlist.');
    }

    return {
      name: finalName,
      tracks,
      metadataOnlyCount,
      sourceUrl: opts?.sourceUrl,
    };
  }

  // 3) Plain text "Title - Artist" checklist
  const textResult = parsePlaylistTextList(trimmed, { name: opts?.name, idGenerator: makeId });
  if (textResult.tracks.length === 0) {
    throw new Error('No tracks recognized in playlist text.');
  }
  return {
    ...textResult,
    sourceUrl: opts?.sourceUrl,
  };
}

export async function importExternalPlaylistFromInput(input: {
  name?: string;
  url?: string;
  rawContent?: string;
}): Promise<ParsedExternalPlaylist> {
  const trimmedUrl = input.url?.trim() || '';
  if (trimmedUrl) {
    const safeUrl = sanitizeRemoteHttpUrl(trimmedUrl, { allowLocal: true });
    if (!safeUrl) {
      throw new Error('Please enter a valid http(s):// playlist URL.');
    }
    const res = await nativeFetch(safeUrl, { method: 'GET', timeoutMs: 15_000 });
    if (!res.ok) {
      throw new Error(`Failed to fetch playlist URL (HTTP ${res.status}).`);
    }
    const text = await res.text();
    let inferredName = input.name?.trim() || '';
    if (!inferredName) {
      try {
        const lastSeg = new URL(safeUrl).pathname.split('/').filter(Boolean).pop() || '';
        inferredName = decodeURIComponent(lastSeg).replace(/\.(json|m3u8?|txt)$/i, '');
      } catch {
        // ignore URL name inference error
      }
    }
    return parseExternalPlaylistContent(text, {
      name: input.name?.trim() || undefined,
      fallbackName: inferredName || undefined,
      sourceUrl: safeUrl,
    });
  }

  return parseExternalPlaylistContent(input.rawContent || '', { name: input.name });
}

export function createPlaylistWithTracks(
  playlists: MusicPlaylist[],
  name: string,
  trackIds: string[],
  description?: string,
  idGenerator: () => string = () => generateId('mpl'),
  sourceUrl?: string
): { next: MusicPlaylist[]; created: MusicPlaylist | null } {
  const { next, created } = createPlaylistItem(playlists, name, description, idGenerator);
  if (!created) return { next, created: null };
  const uniqueIds = Array.from(new Set(trackIds.filter(Boolean))).slice(0, MAX_TRACKS_PER_PLAYLIST);
  const populated: MusicPlaylist = {
    ...created,
    sourceUrl: sourceUrl?.trim() || undefined,
    lastSyncedAt: sourceUrl?.trim() ? created.createdAt : undefined,
    trackIds: uniqueIds,
  };
  return {
    next: [populated, ...next.slice(1)],
    created: populated,
  };
}

function normalizeTrackSyncKey(title: string, artist: string): string {
  return `${title.trim().toLowerCase().replace(/\s+/g, ' ')}::${artist.trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

/**
 * Incrementally merges incoming remote tracks into an existing playlist without altering
 * existing track ordering or favorites. Only genuinely new tracks are appended.
 */
export function mergeIncrementalPlaylistTracks(
  existingTracks: MusicTrack[],
  existingTrackIds: string[],
  incomingTracks: MusicTrack[]
): { addedTracks: MusicTrack[]; nextTrackIds: string[] } {
  const existingById = new Map<string, MusicTrack>();
  for (const tr of existingTracks) existingById.set(tr.id, tr);

  const seenIds = new Set(existingTrackIds);
  const seenKeys = new Set<string>();
  for (const id of existingTrackIds) {
    const tr = existingById.get(id);
    if (tr) {
      seenKeys.add(normalizeTrackSyncKey(tr.title, tr.artist));
    }
  }

  const addedTracks: MusicTrack[] = [];
  const nextTrackIds = [...existingTrackIds];

  for (const candidate of incomingTracks) {
    if (nextTrackIds.length >= MAX_TRACKS_PER_PLAYLIST) break;
    const key = normalizeTrackSyncKey(candidate.title, candidate.artist);
    if (seenIds.has(candidate.id) || seenKeys.has(key)) continue;
    seenIds.add(candidate.id);
    seenKeys.add(key);
    addedTracks.push(candidate);
    nextTrackIds.push(candidate.id);
  }

  return { addedTracks, nextTrackIds };
}
