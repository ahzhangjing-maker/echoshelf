import type { MusicTrack } from '../types/music';
import {
  sanitizeRemoteHttpUrl,
  sanitizeUrlFromFeed,
} from '../utils/remoteUrlSafety';

const HTTP_SCHEME_RE = /^https?:\/\//i;
const TEMPLATE_TOKEN_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export function getByDotPath(obj: unknown, path?: string): unknown {
  if (!path || !obj || typeof obj !== 'object') return undefined;
  const parts = path.split('.').filter(Boolean);
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

export function resolveTemplateUrl(
  template: string,
  params: Record<string, string | number | undefined>,
  baseUrl?: string
): string {
  const interpolated = template.replace(TEMPLATE_TOKEN_RE, (_match, key: string) => {
    const val = params[key];
    return val === undefined || val === null ? '' : encodeURIComponent(String(val));
  });
  let resolved = interpolated.trim();
  if (baseUrl && !HTTP_SCHEME_RE.test(resolved)) {
    try {
      resolved = new URL(resolved, baseUrl).toString();
    } catch {
      return '';
    }
  }
  return (
    (baseUrl
      ? sanitizeUrlFromFeed(resolved, baseUrl)
      : sanitizeRemoteHttpUrl(resolved, { allowLocal: true })) ?? ''
  );
}

export function safeOutboundUrl(raw: string, sourceUrl?: string): string {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('Empty request URL.');
  const safe = sourceUrl
    ? sanitizeUrlFromFeed(trimmed, sourceUrl)
    : sanitizeRemoteHttpUrl(trimmed, { allowLocal: true });
  if (!safe) {
    throw new Error('Blocked unsafe or private network request URL.');
  }
  return safe;
}

export function appendQueryParams(url: string, params?: Record<string, unknown>): string {
  if (!params || typeof params !== 'object') return url;
  const parsed = new URL(url);
  for (const [key, val] of Object.entries(params)) {
    if (val === undefined || val === null) continue;
    parsed.searchParams.set(key, String(val));
  }
  return parsed.toString();
}

export function normalizeDurationSec(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    // Handle milliseconds (e.g. NetEase `dt` = 245000) vs seconds (245)
    return raw > 10_000 ? Math.round(raw / 1000) : Math.round(raw);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    if (trimmed.includes(':')) {
      const parts = trimmed.split(':').map((p) => Number(p));
      if (parts.every((n) => Number.isFinite(n))) {
        if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1]);
        if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
      }
    }
    const num = Number(trimmed);
    if (Number.isFinite(num) && num > 0) {
      return num > 10_000 ? Math.round(num / 1000) : Math.round(num);
    }
  }
  return undefined;
}

export function extractArtistString(rec: Record<string, unknown>, fallback: string): string {
  const direct = rec.artist ?? rec.singer ?? rec.author;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const arr = rec.artists ?? rec.ar ?? rec.singers;
  if (Array.isArray(arr)) {
    const names = arr
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          const name = (item as Record<string, unknown>).name;
          return typeof name === 'string' ? name.trim() : '';
        }
        return '';
      })
      .filter(Boolean);
    if (names.length > 0) return names.join(' / ');
  }
  return fallback;
}

export function extractAlbumString(rec: Record<string, unknown>): string | undefined {
  const direct = rec.album ?? rec.albumName;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const al = rec.al ?? rec.album;
  if (al && typeof al === 'object') {
    const name = (al as Record<string, unknown>).name;
    if (typeof name === 'string' && name.trim()) return name.trim();
  }
  return undefined;
}

export function normalizePluginTrack(
  raw: unknown,
  idx: number,
  opts: {
    sourceId: string;
    sourceName: string;
    sourceUrl?: string;
    canResolveStream: boolean;
    defaultPlatform?: string;
  }
): MusicTrack | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;

  const titleRaw = rec.title ?? rec.name ?? rec.songname;
  const title =
    typeof titleRaw === 'string' && titleRaw.trim() ? titleRaw.trim() : `Track ${idx + 1}`;
  const artist = extractArtistString(rec, opts.sourceName);
  const album = extractAlbumString(rec);
  const durationSec = normalizeDurationSec(
    rec.durationSec ?? rec.duration ?? rec.dt ?? rec.interval
  );

  const rawId = rec.id ?? rec.songmid ?? rec.hash ?? rec.rid ?? `${idx}`;
  const idPart = String(rawId).trim() || `${idx}`;

  const rawStream =
    typeof rec.streamUrl === 'string'
      ? rec.streamUrl
      : typeof rec.url === 'string'
        ? rec.url
        : '';
  const streamUrl = rawStream
    ? (opts.sourceUrl
        ? sanitizeUrlFromFeed(rawStream, opts.sourceUrl)
        : sanitizeRemoteHttpUrl(rawStream, { allowLocal: true })) ?? ''
    : '';

  if (!streamUrl && !opts.canResolveStream) {
    return null;
  }

  const rawCover =
    typeof rec.coverUrl === 'string'
      ? rec.coverUrl
      : typeof rec.artwork === 'string'
        ? rec.artwork
        : typeof rec.cover === 'string'
          ? rec.cover
          : typeof rec.pic === 'string'
            ? rec.pic
            : typeof rec.img === 'string'
              ? rec.img
              : typeof (rec.al as Record<string, unknown> | undefined)?.picUrl === 'string'
                ? ((rec.al as Record<string, unknown>).picUrl as string)
                : '';
  const coverUrl = rawCover
    ? opts.sourceUrl
      ? sanitizeUrlFromFeed(rawCover, opts.sourceUrl)
      : sanitizeRemoteHttpUrl(rawCover, { allowLocal: true })
    : undefined;

  const lrcContent =
    typeof rec.lrcContent === 'string' && rec.lrcContent.trim()
      ? rec.lrcContent
      : typeof rec.lrc === 'string' && rec.lrc.trim()
        ? rec.lrc
        : typeof rec.rawLrc === 'string' && rec.rawLrc.trim()
          ? rec.rawLrc
          : undefined;

  const platform =
    typeof rec.platform === 'string' && rec.platform.trim()
      ? rec.platform.trim()
      : typeof rec.source === 'string' && rec.source.trim()
        ? rec.source.trim()
        : opts.defaultPlatform;

  return {
    id: `${opts.sourceId}_dyn_${idPart}_${idx}`,
    title,
    artist,
    album,
    durationSec,
    streamUrl,
    coverUrl,
    lrcContent,
    sourceId: opts.sourceId,
    sourceName: opts.sourceName,
    rawTrack: rec,
    platform,
    lazyResolve: !streamUrl && opts.canResolveStream,
  };
}

export function autoExtractTrackList(payload: unknown, tracksPath?: string): unknown[] {
  if (tracksPath) {
    const picked = getByDotPath(payload, tracksPath);
    if (Array.isArray(picked)) return picked;
  }
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  const obj = payload as Record<string, unknown>;
  const candidates = [
    obj.data,
    obj.tracks,
    obj.items,
    obj.songs,
    obj.list,
    getByDotPath(obj, 'data.list'),
    getByDotPath(obj, 'data.tracks'),
    getByDotPath(obj, 'data.songs'),
    getByDotPath(obj, 'data.items'),
    getByDotPath(obj, 'result.songs'),
    getByDotPath(obj, 'result.tracks'),
  ];
  for (const c of candidates) {
    if (Array.isArray(c)) return c;
  }
  return [];
}
