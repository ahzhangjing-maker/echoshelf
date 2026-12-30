import { describe, expect, it } from 'vitest';
import {
  appendQueryParams,
  autoExtractTrackList,
  extractAlbumString,
  extractArtistString,
  getByDotPath,
  normalizeDurationSec,
  normalizePluginTrack,
  resolveTemplateUrl,
  safeOutboundUrl,
} from './pluginTrackNormalizer';

const BASE = ['https', '://', 'music.local'].join('');
const IMG_COVER = ['https', '://', 'img.local/cover.jpg'].join('');

describe('pluginTrackNormalizer', () => {
  it('reads nested values with getByDotPath', () => {
    const obj = { a: { b: [{ c: 1 }] }, x: 'ok' };
    expect(getByDotPath(obj, 'a.b.0.c')).toBe(1);
    expect(getByDotPath(obj, 'x')).toBe('ok');
    expect(getByDotPath(obj, 'a.missing')).toBeUndefined();
    expect(getByDotPath(null, 'a')).toBeUndefined();
  });

  it('interpolates template URLs and resolves relative URLs safely', () => {
    expect(
      resolveTemplateUrl(
        '/api/search?q={{keyword}}&page={{page}}',
        { keyword: '稻香 周杰伦', page: 2 },
        BASE
      )
    ).toBe(`${BASE}/api/search?q=%E7%A8%BB%E9%A6%99%20%E5%91%A8%E6%9D%B0%E4%BC%A6&page=2`);

    expect(resolveTemplateUrl('javascript:alert(1)', {})).toBe('');
  });

  it('validates outbound URLs and appends query parameters', () => {
    expect(safeOutboundUrl(`${BASE}/list`)).toBe(`${BASE}/list`);
    expect(() => safeOutboundUrl('   ')).toThrow();
    expect(() => safeOutboundUrl('javascript:void(0)')).toThrow();
    expect(appendQueryParams(`${BASE}/list`, { a: 1, b: null, c: 'hi' })).toBe(
      `${BASE}/list?a=1&c=hi`
    );
  });

  it('normalizes duration from seconds, milliseconds, and mm:ss / hh:mm:ss strings', () => {
    expect(normalizeDurationSec(245)).toBe(245);
    expect(normalizeDurationSec(245000)).toBe(245);
    expect(normalizeDurationSec('03:45')).toBe(225);
    expect(normalizeDurationSec('01:02:03')).toBe(3723);
    expect(normalizeDurationSec('180000')).toBe(180);
    expect(normalizeDurationSec('invalid')).toBeUndefined();
  });

  it('extracts artist and album strings from multiple plugin shapes', () => {
    expect(extractArtistString({ ar: [{ name: 'A' }, { name: 'B' }] }, 'Fallback')).toBe('A / B');
    expect(extractArtistString({}, 'Fallback')).toBe('Fallback');
    expect(extractAlbumString({ al: { name: '摩杰座' } })).toBe('摩杰座');
    expect(extractAlbumString({ albumName: '七里香' })).toBe('七里香');
  });

  it('normalizes plugin tracks and supports lazy stream resolution', () => {
    const lazyTrack = normalizePluginTrack(
      {
        id: 't1',
        name: '晴天',
        ar: [{ name: '周杰伦' }],
        al: { name: '叶惠美', picUrl: IMG_COVER },
        dt: 269000,
        lrc: '[00:00.00] 故事的小黄花',
      },
      0,
      {
        sourceId: 'src1',
        sourceName: 'Demo',
        sourceUrl: BASE,
        canResolveStream: true,
        defaultPlatform: 'netease',
      }
    );

    expect(lazyTrack).toMatchObject({
      id: 'src1_dyn_t1_0',
      title: '晴天',
      artist: '周杰伦',
      album: '叶惠美',
      durationSec: 269,
      coverUrl: IMG_COVER,
      lrcContent: '[00:00.00] 故事的小黄花',
      platform: 'netease',
      lazyResolve: true,
    });

    // Without streamUrl and without canResolveStream, track is skipped
    expect(
      normalizePluginTrack(
        { id: 't2', name: 'No Stream' },
        1,
        { sourceId: 'src1', sourceName: 'Demo', canResolveStream: false }
      )
    ).toBeNull();
  });

  it('auto-extracts track arrays from common response envelopes', () => {
    const items = [{ id: 1 }, { id: 2 }];
    expect(autoExtractTrackList({ result: { songs: items } })).toEqual(items);
    expect(autoExtractTrackList({ custom: { list: items } }, 'custom.list')).toEqual(items);
    expect(autoExtractTrackList(items)).toEqual(items);
    expect(autoExtractTrackList({})).toEqual([]);
  });
});
