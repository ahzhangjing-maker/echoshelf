import type { MusicTrack } from '../types/music';

const SEARCH_HISTORY_KEY = 'echoshelf_music_search_history_v1';
const MAX_SEARCH_HISTORY = 12;

export const HOT_SEARCH_KEYWORDS: readonly string[] = [
  '周杰伦',
  '陈奕迅',
  '林俊杰',
  '邓紫棋',
  '告五人',
  '毛不易',
  '五月天',
  'Taylor Swift',
] as const;

export function loadMusicSearchHistory(): string[] {
  try {
    const raw = localStorage.getItem(SEARCH_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, MAX_SEARCH_HISTORY);
  } catch {
    return [];
  }
}

function persistHistory(items: string[]): string[] {
  try {
    localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
  return items;
}

export function addMusicSearchHistory(query: string, existing?: string[]): string[] {
  const clean = query.trim();
  const base = existing ?? loadMusicSearchHistory();
  if (!clean) return base;
  const lower = clean.toLowerCase();
  const next = [clean, ...base.filter((item) => item.toLowerCase() !== lower)].slice(
    0,
    MAX_SEARCH_HISTORY
  );
  return persistHistory(next);
}

export function removeMusicSearchHistory(query: string, existing?: string[]): string[] {
  const lower = query.trim().toLowerCase();
  const base = existing ?? loadMusicSearchHistory();
  const next = base.filter((item) => item.toLowerCase() !== lower);
  return persistHistory(next);
}

export function clearMusicSearchHistory(): string[] {
  return persistHistory([]);
}

export interface SearchGroupedBucket {
  name: string;
  subtitle?: string;
  coverUrl?: string;
  tracks: MusicTrack[];
}

export function groupSearchResultsByArtist(tracks: MusicTrack[]): SearchGroupedBucket[] {
  const map = new Map<string, SearchGroupedBucket>();
  for (const tr of tracks) {
    const artist = (tr.artist || '').trim() || 'Unknown Artist';
    const key = artist.toLowerCase();
    const existing = map.get(key);
    if (existing) {
      existing.tracks.push(tr);
      if (!existing.coverUrl && tr.coverUrl) existing.coverUrl = tr.coverUrl;
    } else {
      map.set(key, {
        name: artist,
        coverUrl: tr.coverUrl,
        tracks: [tr],
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.tracks.length - a.tracks.length);
}

export function groupSearchResultsByAlbum(tracks: MusicTrack[]): SearchGroupedBucket[] {
  const map = new Map<string, SearchGroupedBucket>();
  for (const tr of tracks) {
    const album = (tr.album || '').trim();
    if (!album) continue;
    const key = album.toLowerCase();
    const existing = map.get(key);
    if (existing) {
      existing.tracks.push(tr);
      if (!existing.coverUrl && tr.coverUrl) existing.coverUrl = tr.coverUrl;
    } else {
      map.set(key, {
        name: album,
        subtitle: tr.artist,
        coverUrl: tr.coverUrl,
        tracks: [tr],
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.tracks.length - a.tracks.length);
}
