import { describe, expect, it } from 'vitest';
import type { MusicTrack } from '../types/music';
import {
  addTrackIdToPlaylist,
  createPlaylistItem,
  deletePlaylistItem,
  moveTrackIdInPlaylist,
  removeTrackIdFromPlaylist,
  renamePlaylistItem,
  resolvePlaylistTracks,
} from './playlistStore';

function makeTrack(id: string, title: string): MusicTrack {
  return {
    id,
    title,
    artist: 'Artist',
    streamUrl: `https://example.com/${id}.mp3`,
    sourceId: 'src_1',
    sourceName: 'Source',
  };
}

describe('playlistStore', () => {
  it('supports create, rename, and delete lifecycle', () => {
    const { next: list1, created } = createPlaylistItem([], '专注轻音乐', undefined, () => 'pl_1');
    expect(created?.id).toBe('pl_1');
    expect(list1).toHaveLength(1);

    const list2 = renamePlaylistItem(list1, 'pl_1', '深夜学习');
    expect(list2[0].name).toBe('深夜学习');

    const list3 = deletePlaylistItem(list2, 'pl_1');
    expect(list3).toHaveLength(0);
  });

  it('deduplicates added tracks, reorders up/down, removes, and resolves in exact order', () => {
    const { next: base } = createPlaylistItem([], '通勤歌单', undefined, () => 'pl_1');
    let list = addTrackIdToPlaylist(base, 'pl_1', 't1');
    list = addTrackIdToPlaylist(list, 'pl_1', 't2');
    list = addTrackIdToPlaylist(list, 'pl_1', 't3');
    // Duplicate add should be ignored
    list = addTrackIdToPlaylist(list, 'pl_1', 't2');
    expect(list[0].trackIds).toEqual(['t1', 't2', 't3']);

    // Move t3 up -> [t1, t3, t2]
    list = moveTrackIdInPlaylist(list, 'pl_1', 't3', 'up');
    expect(list[0].trackIds).toEqual(['t1', 't3', 't2']);

    // Move t1 down -> [t3, t1, t2]
    list = moveTrackIdInPlaylist(list, 'pl_1', 't1', 'down');
    expect(list[0].trackIds).toEqual(['t3', 't1', 't2']);

    const tracks = [makeTrack('t1', 'One'), makeTrack('t2', 'Two'), makeTrack('t3', 'Three')];
    const resolved = resolvePlaylistTracks(list[0], tracks);
    expect(resolved.map((tr) => tr.id)).toEqual(['t3', 't1', 't2']);

    // Remove t1
    list = removeTrackIdFromPlaylist(list, 'pl_1', 't1');
    expect(list[0].trackIds).toEqual(['t3', 't2']);
  });
});
