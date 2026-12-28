import { describe, expect, it, vi } from 'vitest';
import {
  buildLocalMusicTracks,
  clampLyricsOffsetSec,
  exportTracksToJson,
  exportTracksToM3u,
  findActiveLrcIndex,
  insertTrackNextInQueue,
  parseCustomMusicJson,
  parseLocalTrackFilename,
  parseLrc,
  parseM3uPlaylist,
  pickNextTrackIndex,
} from './musicSources';

const makeUrl = (scheme: 'http' | 'https', host: string, path: string): string =>
  `${scheme}:${'//'} ${host}${path}`.replace(' ', '');

describe('musicSources', () => {
  it('parses synced .lrc lyrics including multi-timestamp lines and finds active index', () => {
    const lrc = [
      '[ti:Demo Song]',
      '[00:05.00][00:20.50]Repeated chorus',
      '[00:10.250]Middle verse',
    ].join('\n');

    const lines = parseLrc(lrc);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toEqual({ timeSec: 5, text: 'Repeated chorus' });
    expect(lines[1]).toEqual({ timeSec: 10.25, text: 'Middle verse' });
    expect(lines[2]).toEqual({ timeSec: 20.5, text: 'Repeated chorus' });

    expect(findActiveLrcIndex(lines, 1)).toBe(-1);
    expect(findActiveLrcIndex(lines, 6)).toBe(0);
    expect(findActiveLrcIndex(lines, 12)).toBe(1);
    expect(findActiveLrcIndex(lines, 25)).toBe(2);
  });

  it('clamps and rounds per-track lyrics timing offset safely within [-15, 15]s', () => {
    expect(clampLyricsOffsetSec(0.5 + 0.5 + 0.5)).toBe(1.5);
    expect(clampLyricsOffsetSec(0.1 + 0.2)).toBe(0.3);
    expect(clampLyricsOffsetSec(42)).toBe(15);
    expect(clampLyricsOffsetSec(-99)).toBe(-15);
    expect(clampLyricsOffsetSec(Number.NaN)).toBe(0);
  });

  it('parses M3U playlist with EXTINF metadata, tvg-logo, and relative URL resolution', () => {
    const radioUrl = makeUrl('https', 'stream.example.invalid', '/lofi.aac');
    const feedUrl = makeUrl('https', 'cdn.example.invalid', '/music/playlist.m3u8');
    const m3u = [
      '#EXTM3U',
      '#EXTINF:185 tvg-logo="covers/a.jpg",Luna Park - Night Drive',
      'tracks/night-drive.mp3',
      '#EXTINF:-1,Lo-Fi Radio',
      radioUrl,
    ].join('\n');

    const tracks = parseM3uPlaylist(m3u, {
      sourceId: 'src1',
      sourceName: 'My Radio',
      feedUrl,
    });

    expect(tracks).toHaveLength(2);
    expect(tracks[0]).toMatchObject({
      title: 'Night Drive',
      artist: 'Luna Park',
      durationSec: 185,
      streamUrl: makeUrl('https', 'cdn.example.invalid', '/music/tracks/night-drive.mp3'),
      coverUrl: makeUrl('https', 'cdn.example.invalid', '/music/covers/a.jpg'),
      sourceName: 'My Radio',
    });
    expect(tracks[1]).toMatchObject({
      title: 'Lo-Fi Radio',
      artist: 'My Radio',
      durationSec: undefined,
      streamUrl: radioUrl,
    });
  });

  it('blocks private/localhost SSRF URLs embedded in public M3U or JSON feeds', () => {
    const ssrfUrl = makeUrl('http', '127.0.0.1:8080', '/internal.mp3');
    const publicAudio = makeUrl('https', 'media.example.invalid', '/public.mp3');
    const m3u = [
      '#EXTM3U',
      '#EXTINF:120,Bad - SSRF',
      ssrfUrl,
      '#EXTINF:120,Good - Public',
      publicAudio,
    ].join('\n');

    const tracks = parseM3uPlaylist(m3u, {
      sourceId: 'src2',
      sourceName: 'Public Feed',
      feedUrl: makeUrl('https', 'public.example.invalid', '/feed.m3u'),
    });

    expect(tracks).toHaveLength(1);
    expect(tracks[0].title).toBe('Public');

    const json = JSON.stringify({
      name: 'Public JSON',
      tracks: [
        { title: 'Blocked', streamUrl: makeUrl('http', '192.168.1.10', '/secret.mp3') },
        { title: 'Allowed', artist: 'Band', streamUrl: makeUrl('https', 'media.example.invalid', '/ok.mp3') },
      ],
    });
    const parsed = parseCustomMusicJson(json, {
      sourceId: 'src3',
      sourceName: 'Fallback',
      feedUrl: makeUrl('https', 'public.example.invalid', '/music.json'),
    });
    expect(parsed.name).toBe('Public JSON');
    expect(parsed.tracks).toHaveLength(1);
    expect(parsed.tracks[0].title).toBe('Allowed');
  });

  it('allows self-hosted LAN stream URLs when the feed itself is hosted on LAN', () => {
    const lanStream = makeUrl('http', '192.168.1.50:4533', '/song.flac');
    const json = JSON.stringify({
      tracks: [{ title: 'NAS Track', streamUrl: lanStream }],
    });
    const parsed = parseCustomMusicJson(json, {
      sourceId: 'nas',
      sourceName: 'Home NAS',
      feedUrl: makeUrl('http', '192.168.1.50:4533', '/feed.json'),
    });
    expect(parsed.tracks).toHaveLength(1);
    expect(parsed.tracks[0].streamUrl).toBe(lanStream);
  });

  it('picks next track index accurately for list, repeat-one, and shuffle modes', () => {
    expect(pickNextTrackIndex(0, 3, 'list')).toBe(1);
    expect(pickNextTrackIndex(2, 3, 'list')).toBe(0);
    expect(pickNextTrackIndex(1, 3, 'one')).toBe(1);
    expect(pickNextTrackIndex(1, 3, 'shuffle', () => 0.4)).toBe(2);
    expect(pickNextTrackIndex(0, 1, 'shuffle', () => 0.0)).toBe(0);
  });

  it('parses local audio filenames and auto-pairs matching .lrc files', async () => {
    expect(parseLocalTrackFilename('02. Ryuichi Sakamoto - Merry Christmas.flac', 'Local')).toEqual({
      artist: 'Ryuichi Sakamoto',
      title: 'Merry Christmas',
    });
    expect(parseLocalTrackFilename('01_Ambient Rain.mp3', 'Local')).toEqual({
      artist: 'Local',
      title: 'Ambient Rain',
    });

    const origCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:mock-audio');
    try {
      const song = new File(['audio-bytes'], '01. Echo - Starlight.mp3', { type: 'audio/mpeg' });
      const lrc = new File(['[00:01.00]Hello starlight'], '01. Echo - Starlight.lrc', { type: 'text/plain' });
      const tracks = await buildLocalMusicTracks([lrc, song], {
        sourceId: 'local1',
        sourceName: 'Local Music',
      });
      expect(tracks).toHaveLength(1);
      expect(tracks[0]).toMatchObject({
        title: 'Starlight',
        artist: 'Echo',
        streamUrl: 'blob:mock-audio',
        lrcContent: '[00:01.00]Hello starlight',
      });
    } finally {
      URL.createObjectURL = origCreateObjectURL;
    }
  });

  it('inserts a track immediately after current track in queue without duplicates', () => {
    const t1 = { id: '1', title: 'A', artist: 'X', streamUrl: 'https://a.invalid/1.mp3', sourceId: 's', sourceName: 'S' };
    const t2 = { id: '2', title: 'B', artist: 'X', streamUrl: 'https://a.invalid/2.mp3', sourceId: 's', sourceName: 'S' };
    const t3 = { id: '3', title: 'C', artist: 'X', streamUrl: 'https://a.invalid/3.mp3', sourceId: 's', sourceName: 'S' };
    const next = insertTrackNextInQueue([t1, t2, t3], '1', t3);
    expect(next.map((t) => t.id)).toEqual(['1', '3', '2']);
  });

  it('exports remote tracks to M3U and Open JSON while excluding transient blob URLs', () => {
    const remoteUrl = makeUrl('https', 'media.example.invalid', '/track.mp3');
    const tracks = [
      { id: 'r1', title: 'Moonlight', artist: 'Debussy', durationSec: 245, streamUrl: remoteUrl, lrcContent: '[00:01.00]Soft', sourceId: 's', sourceName: 'S' },
      { id: 'l1', title: 'Temp Local', artist: 'Local', streamUrl: 'blob:ephemeral', sourceId: 'l', sourceName: 'Local' },
    ];
    const m3u = exportTracksToM3u(tracks);
    expect(m3u).toContain('#EXTM3U');
    expect(m3u).toContain('#EXTINF:245,Debussy - Moonlight');
    expect(m3u).toContain(remoteUrl);
    expect(m3u).not.toContain('blob:');

    const json = JSON.parse(exportTracksToJson(tracks, 'Favorites'));
    expect(json.name).toBe('Favorites');
    expect(json.tracks).toHaveLength(1);
    expect(json.tracks[0]).toMatchObject({ title: 'Moonlight', artist: 'Debussy', streamUrl: remoteUrl, lrc: '[00:01.00]Soft' });
  });
});
