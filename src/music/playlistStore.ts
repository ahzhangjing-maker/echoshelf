import type { MusicPlaylist, MusicTrack } from '../types/music';
import { generateId } from '../utils/format';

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
