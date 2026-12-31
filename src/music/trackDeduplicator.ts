import type { MusicTrack } from '../types/music';

export interface TrackDedupResult {
  dedupedTracks: MusicTrack[];
  removedCount: number;
  /** Maps removed duplicate trackId -> kept canonical trackId */
  idRemap: Record<string, string>;
}

function normalizeDedupKey(title: string, artist: string): string {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[\s\-_·•()[\]【】（）'"`.,!?，。！？]/g, '')
      .trim();
  return `${norm(title)}::${norm(artist)}`;
}

function scoreTrackQuality(track: MusicTrack, favoriteSet: ReadonlySet<string>): number {
  let score = 0;
  if (favoriteSet.has(track.id)) score += 100;
  if (track.streamUrl?.startsWith('blob:') || track.streamUrl?.startsWith('asset:')) score += 40;
  else if (track.streamUrl) score += 25;
  if (track.lrcContent && track.lrcContent.trim().length > 20) score += 15;
  if (track.coverUrl) score += 10;
  if (track.durationSec && track.durationSec > 0) score += 5;
  return score;
}

/**
 * Find duplicate tracks by normalized (title + artist) and keep the highest-quality copy
 * (favoring liked tracks, local files, direct stream URLs, lyrics, and covers).
 */
export function deduplicateMusicTracks(
  tracks: readonly MusicTrack[],
  favoriteIds: readonly string[] = []
): TrackDedupResult {
  const favoriteSet = new Set(favoriteIds);
  const groups = new Map<string, MusicTrack[]>();
  const order: string[] = [];

  for (const track of tracks) {
    const key = normalizeDedupKey(track.title, track.artist);
    if (!key || key === '::') {
      const uniqueKey = `id:${track.id}`;
      groups.set(uniqueKey, [track]);
      order.push(uniqueKey);
      continue;
    }
    const existing = groups.get(key);
    if (existing) {
      existing.push(track);
    } else {
      groups.set(key, [track]);
      order.push(key);
    }
  }

  const dedupedTracks: MusicTrack[] = [];
  const idRemap: Record<string, string> = {};
  let removedCount = 0;

  for (const key of order) {
    const list = groups.get(key) ?? [];
    if (list.length <= 1) {
      if (list[0]) dedupedTracks.push(list[0]);
      continue;
    }

    let best = list[0];
    let bestScore = scoreTrackQuality(best, favoriteSet);
    for (let i = 1; i < list.length; i++) {
      const s = scoreTrackQuality(list[i], favoriteSet);
      if (s > bestScore) {
        best = list[i];
        bestScore = s;
      }
    }

    dedupedTracks.push(best);
    for (const item of list) {
      if (item.id !== best.id) {
        idRemap[item.id] = best.id;
        removedCount += 1;
      }
    }
  }

  return { dedupedTracks, removedCount, idRemap };
}

export function countDuplicateMusicTracks(tracks: readonly MusicTrack[]): number {
  return deduplicateMusicTracks(tracks).removedCount;
}
