import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MusicTrack } from '../types/music';
import * as nativeFetchMod from '../utils/nativeFetch';
import {
  addTrackIdToPlaylist,
  createPlaylistItem,
  createPlaylistWithTracks,
  deletePlaylistItem,
  importExternalPlaylistFromInput,
  mergeIncrementalPlaylistTracks,
  moveTrackIdInPlaylist,
  parseExternalPlaylistContent,
  parsePlaylistTextList,
  removeTrackIdFromPlaylist,
  renamePlaylistItem,
  resolvePlaylistTracks,
} from './playlistStore';

afterEach(() => {
  vi.restoreAllMocks();
});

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

  it('parses Title - Artist text lists, JSON playlists (with and without stream URLs), and M3U playlists', () => {
    const textParsed = parsePlaylistTextList(
      `# Playlist: 深夜华语精选\n1. 晴天 - 周杰伦\n2、孤勇者 — 陈奕迅\n- 晴天 - 周杰伦\n稻香\t周杰伦\n`,
      { idGenerator: (() => { let n = 0; return () => `txt_${++n}`; })() }
    );
    expect(textParsed.name).toBe('深夜华语精选');
    expect(textParsed.tracks).toHaveLength(3);
    expect(textParsed.metadataOnlyCount).toBe(3);
    expect(textParsed.tracks[0]).toMatchObject({
      title: '晴天',
      artist: '周杰伦',
      streamUrl: '',
      lazyResolve: true,
    });
    expect(textParsed.tracks[1]).toMatchObject({ title: '孤勇者', artist: '陈奕迅' });
    expect(textParsed.tracks[2]).toMatchObject({ title: '稻香', artist: '周杰伦' });

    const jsonParsed = parseExternalPlaylistContent(
      JSON.stringify({
        name: '迁移歌单',
        tracks: [
          { title: '富士山下', singer: '陈奕迅' },
          {
            name: '海阔天空',
            artists: [{ name: 'Beyond' }],
            url: 'https://cdn.example.invalid/beyond.mp3',
          },
        ],
      })
    );
    expect(jsonParsed.name).toBe('迁移歌单');
    expect(jsonParsed.tracks).toHaveLength(2);
    expect(jsonParsed.metadataOnlyCount).toBe(1);
    expect(jsonParsed.tracks[0].lazyResolve).toBe(true);
    expect(jsonParsed.tracks[1].streamUrl).toBe('https://cdn.example.invalid/beyond.mp3');

    const m3uParsed = parseExternalPlaylistContent(
      `#EXTM3U\n#EXTINF:240,周杰伦 - 青花瓷\nhttps://cdn.example.invalid/qhc.mp3\n`,
      { name: 'M3U 歌单' }
    );
    expect(m3uParsed.name).toBe('M3U 歌单');
    expect(m3uParsed.tracks).toHaveLength(1);
    expect(m3uParsed.metadataOnlyCount).toBe(0);

    const { created } = createPlaylistWithTracks(
      [],
      textParsed.name,
      textParsed.tracks.map((t) => t.id)
    );
    expect(created?.trackIds).toEqual(['txt_1', 'txt_2', 'txt_3']);
  });

  it('imports remote public JSON playlist URLs and rejects HTML responses', async () => {
    const playlistUrl = ['https', '://', 'lists.example.invalid/favs.json'].join('');
    vi.spyOn(nativeFetchMod, 'nativeFetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          playlist: {
            name: '公开云歌单',
            songs: [{ name: '起风了', artist: '买辣椒也用券' }],
          },
        }),
        { status: 200 }
      )
    );

    const imported = await importExternalPlaylistFromInput({ url: playlistUrl });
    expect(imported.name).toBe('公开云歌单');
    expect(imported.tracks).toHaveLength(1);
    expect(imported.metadataOnlyCount).toBe(1);

    await expect(
      importExternalPlaylistFromInput({ rawContent: '<!DOCTYPE html><html></html>' })
    ).rejects.toThrow(/HTML/);
  });

  it('migrates LX Music exported playlist JSON (playList and allData) preserving order and metadata', () => {
    const lxSingle = parseExternalPlaylistContent(
      JSON.stringify({
        type: 'playList',
        data: {
          name: '洛雪华语收藏',
          list: [
            {
              name: '夜曲',
              singer: '周杰伦',
              albumName: '十一月的萧邦',
              interval: '03:46',
              source: 'tx',
              songmid: '001abc',
            },
            {
              name: '十年',
              singer: '陈奕迅',
              interval: '03:25',
              source: 'wy',
              id: 65766,
            },
          ],
        },
      })
    );
    expect(lxSingle.name).toBe('洛雪华语收藏');
    expect(lxSingle.tracks).toHaveLength(2);
    expect(lxSingle.tracks[0]).toMatchObject({
      title: '夜曲',
      artist: '周杰伦',
      album: '十一月的萧邦',
      durationSec: 226,
      platform: 'tx',
      lazyResolve: true,
    });
    expect(lxSingle.tracks[0].rawTrack).toMatchObject({ songmid: '001abc', source: 'tx' });
    expect(lxSingle.tracks[1]).toMatchObject({
      title: '十年',
      artist: '陈奕迅',
      durationSec: 205,
      platform: 'wy',
    });

    const lxBackup = parseExternalPlaylistContent(
      JSON.stringify({
        type: 'allData',
        userList: [
          {
            name: '通勤必备',
            list: [{ name: '晴天', singer: '周杰伦', interval: '04:29', source: 'kw' }],
          },
        ],
      })
    );
    expect(lxBackup.name).toBe('通勤必备');
    expect(lxBackup.tracks).toHaveLength(1);
    expect(lxBackup.tracks[0].durationSec).toBe(269);
    expect(lxBackup.tracks[0].platform).toBe('kw');
  });

  it('incrementally merges new remote playlist tracks without altering existing order', () => {
    const existing = [makeTrack('t1', '晴天'), makeTrack('t2', '稻香')];
    const incoming: MusicTrack[] = [
      { ...makeTrack('new_dup', '晴天'), artist: 'Artist' },
      { ...makeTrack('t3', '夜曲'), artist: '周杰伦' },
    ];
    const merged = mergeIncrementalPlaylistTracks(existing, ['t2', 't1'], incoming);
    expect(merged.addedTracks.map((t) => t.id)).toEqual(['t3']);
    expect(merged.nextTrackIds).toEqual(['t2', 't1', 't3']);
  });
});
