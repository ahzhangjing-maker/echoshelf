import type {
  MusicQuality,
  MusicSourceConfig,
  NativeOpenAdapterId,
} from '../../types/music';
import { nativeFetch } from '../../utils/nativeFetch';
import type {
  AdapterSearchOptions,
  AdapterSearchResult,
  EchoSong,
  MusicSourceAdapter,
  PlayableResource,
} from '../core/MusicTypes';

const AUDIUS_HOST = ['https:', '', 'discoveryprovider.audius.co'].join('/');
const ARCHIVE_HOST = ['https:', '', 'archive.org'].join('/');
const JAMENDO_HOST = ['https:', '', 'api.jamendo.com'].join('/');
const APP_NAME = 'EchoShelf';

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function asString(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

function asNumber(val: unknown): number | undefined {
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

async function fetchJsonWithSignal(url: string, signal?: AbortSignal): Promise<unknown> {
  const res = await nativeFetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from open music API`);
  }
  return res.json();
}

export function createAudiusAdapter(source: MusicSourceConfig): MusicSourceAdapter {
  const baseUrl = (source.url || AUDIUS_HOST).replace(/\/+$/, '');
  return {
    id: source.id,
    name: source.name,
    kind: 'native-open',
    capabilities: {
      search: true,
      resolveStream: true,
      lyrics: false,
      album: false,
      artist: false,
      playlist: false,
    },
    async searchSongs(opts: AdapterSearchOptions): Promise<AdapterSearchResult> {
      const limit = Math.max(1, Math.min(opts.limit ?? 20, 50));
      const offset = Math.max(0, ((opts.page ?? 1) - 1) * limit);
      const url = `${baseUrl}/v1/tracks/search?query=${encodeURIComponent(opts.query)}&app_name=${encodeURIComponent(APP_NAME)}&limit=${limit}&offset=${offset}`;
      const payload = asRecord(await fetchJsonWithSignal(url, opts.signal));
      const items = Array.isArray(payload?.data) ? payload.data : [];
      const songs: EchoSong[] = [];

      for (const raw of items) {
        const rec = asRecord(raw);
        if (!rec) continue;
        const trackId = asString(rec.id);
        const title = asString(rec.title);
        if (!trackId || !title) continue;
        const user = asRecord(rec.user);
        const artwork = asRecord(rec.artwork);
        const artist = asString(user?.name) || asString(user?.handle) || 'Audius 音乐人';
        const cover =
          asString(artwork?.['480x480']) ||
          asString(artwork?.['150x150']) ||
          asString(artwork?.['1000x1000']) ||
          undefined;
        const streamUrl = `${baseUrl}/v1/tracks/${encodeURIComponent(trackId)}/stream?app_name=${encodeURIComponent(APP_NAME)}`;

        songs.push({
          id: `${source.id}:${trackId}`,
          sourceId: source.id,
          sourceName: source.name,
          title,
          artist,
          album: asString(rec.mood) || asString(rec.genre) || 'Audius',
          cover,
          duration: asNumber(rec.duration),
          quality: 'high',
          availableQualities: ['standard', 'high'],
          isrc: asString(rec.isrc) || undefined,
          playable: rec.is_streamable !== false,
          copyrightStatus: 'free',
          platform: 'audius',
          streamUrl,
          lazyResolve: false,
          rawTrack: { audiusTrackId: trackId },
        });
      }

      return {
        songs,
        hasMore: items.length >= limit,
        total: songs.length,
      };
    },
    async resolvePlayableResource(
      song: EchoSong,
      quality: MusicQuality
    ): Promise<PlayableResource | null> {
      const audiusId =
        asString(song.rawTrack?.audiusTrackId) || song.id.replace(`${source.id}:`, '');
      if (!audiusId) return null;
      return {
        url: `${baseUrl}/v1/tracks/${encodeURIComponent(audiusId)}/stream?app_name=${encodeURIComponent(APP_NAME)}`,
        format: 'mp3',
        bitrate: 320,
        quality: quality === 'lossless' ? 'high' : quality,
        expiresAt: Date.now() + 30 * 60 * 1000,
      };
    },
  };
}

export function createInternetArchiveAdapter(source: MusicSourceConfig): MusicSourceAdapter {
  const baseUrl = (source.url || ARCHIVE_HOST).replace(/\/+$/, '');
  return {
    id: source.id,
    name: source.name,
    kind: 'native-open',
    capabilities: {
      search: true,
      resolveStream: true,
      lyrics: false,
      album: false,
      artist: false,
      playlist: false,
    },
    async searchSongs(opts: AdapterSearchOptions): Promise<AdapterSearchResult> {
      const limit = Math.max(1, Math.min(opts.limit ?? 20, 40));
      const page = Math.max(1, opts.page ?? 1);
      const safeQ = opts.query.replace(/["()[\]{}:]/g, ' ').trim();
      if (!safeQ) {
        return { songs: [], hasMore: false, total: 0 };
      }
      const qExpr = `mediatype:(audio) AND (${safeQ})`;
      const url =
        `${baseUrl}/advancedsearch.php?q=${encodeURIComponent(qExpr)}` +
        `&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=collection` +
        `&rows=${limit}&page=${page}&output=json`;
      const payload = asRecord(await fetchJsonWithSignal(url, opts.signal));
      const response = asRecord(payload?.response);
      const docs = Array.isArray(response?.docs) ? response.docs : [];
      const total = asNumber(response?.numFound);

      const songs: EchoSong[] = [];
      for (const raw of docs) {
        const doc = asRecord(raw);
        if (!doc) continue;
        const identifier = asString(doc.identifier);
        const title = asString(doc.title) || identifier;
        if (!identifier || !title) continue;
        const creatorRaw = doc.creator;
        const artist = Array.isArray(creatorRaw)
          ? asString(creatorRaw[0]) || 'Internet Archive'
          : asString(creatorRaw) || 'Internet Archive';

        songs.push({
          id: `${source.id}:${identifier}`,
          sourceId: source.id,
          sourceName: source.name,
          title,
          artist,
          album: 'Internet Archive 音频',
          cover: `${baseUrl}/services/img/${encodeURIComponent(identifier)}`,
          quality: 'high',
          availableQualities: ['standard', 'high', 'lossless'],
          playable: true,
          copyrightStatus: 'free',
          platform: 'archive',
          streamUrl: '',
          lazyResolve: true,
          rawTrack: { archiveIdentifier: identifier },
        });
      }

      return {
        songs,
        hasMore: typeof total === 'number' ? page * limit < total : docs.length >= limit,
        total,
      };
    },
    async resolvePlayableResource(
      song: EchoSong,
      quality: MusicQuality,
      signal?: AbortSignal
    ): Promise<PlayableResource | null> {
      const identifier =
        asString(song.rawTrack?.archiveIdentifier) || song.id.replace(`${source.id}:`, '');
      if (!identifier) return null;
      const meta = asRecord(
        await fetchJsonWithSignal(
          `${baseUrl}/metadata/${encodeURIComponent(identifier)}`,
          signal
        )
      );
      const files = Array.isArray(meta?.files) ? meta.files : [];
      const audioFiles = files
        .map((f) => asRecord(f))
        .filter((f): f is Record<string, unknown> => {
          if (!f) return false;
          const name = asString(f.name).toLowerCase();
          return /\.(mp3|flac|ogg|m4a|wav)$/i.test(name);
        });

      if (audioFiles.length === 0) return null;

      const preferred =
        (quality === 'lossless'
          ? audioFiles.find((f) => asString(f.name).toLowerCase().endsWith('.flac'))
          : null) ||
        audioFiles.find((f) => asString(f.name).toLowerCase().endsWith('.mp3')) ||
        audioFiles.find((f) => asString(f.name).toLowerCase().endsWith('.m4a')) ||
        audioFiles[0];

      const filename = asString(preferred.name);
      const ext = filename.split('.').pop()?.toLowerCase() || 'mp3';
      const encodedName = filename
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/');

      return {
        url: `${baseUrl}/download/${encodeURIComponent(identifier)}/${encodedName}`,
        format: ext,
        quality: ext === 'flac' ? 'lossless' : 'high',
        expiresAt: Date.now() + 60 * 60 * 1000,
      };
    },
  };
}

export function createJamendoAdapter(source: MusicSourceConfig): MusicSourceAdapter {
  const baseUrl = JAMENDO_HOST;
  const clientId = asString(source.username) || asString(source.url);
  return {
    id: source.id,
    name: source.name,
    kind: 'native-open',
    capabilities: {
      search: Boolean(clientId),
      resolveStream: Boolean(clientId),
      lyrics: false,
      album: false,
      artist: false,
      playlist: false,
    },
    async searchSongs(opts: AdapterSearchOptions): Promise<AdapterSearchResult> {
      if (!clientId) {
        throw new Error('Jamendo 需要填写免费的官方 Client ID。');
      }
      const limit = Math.max(1, Math.min(opts.limit ?? 20, 50));
      const offset = Math.max(0, ((opts.page ?? 1) - 1) * limit);
      const url =
        `${baseUrl}/v3.0/tracks/?client_id=${encodeURIComponent(clientId)}` +
        `&format=json&limit=${limit}&offset=${offset}&namesearch=${encodeURIComponent(opts.query)}`;
      const payload = asRecord(await fetchJsonWithSignal(url, opts.signal));
      const results = Array.isArray(payload?.results) ? payload.results : [];
      const songs: EchoSong[] = [];
      for (const raw of results) {
        const rec = asRecord(raw);
        if (!rec) continue;
        const id = asString(rec.id);
        const title = asString(rec.name);
        const audio = asString(rec.audio);
        if (!id || !title || !audio) continue;
        songs.push({
          id: `${source.id}:${id}`,
          sourceId: source.id,
          sourceName: source.name,
          title,
          artist: asString(rec.artist_name) || 'Jamendo 音乐人',
          album: asString(rec.album_name) || 'Jamendo',
          cover: asString(rec.album_image) || asString(rec.image) || undefined,
          duration: asNumber(rec.duration),
          quality: 'high',
          availableQualities: ['standard', 'high'],
          playable: true,
          copyrightStatus: 'free',
          platform: 'jamendo',
          streamUrl: audio,
          lazyResolve: false,
        });
      }
      return { songs, hasMore: results.length >= limit, total: songs.length };
    },
    async resolvePlayableResource(song: EchoSong): Promise<PlayableResource | null> {
      if (!song.streamUrl) return null;
      return {
        url: song.streamUrl,
        format: 'mp3',
        quality: 'high',
        expiresAt: Date.now() + 60 * 60 * 1000,
      };
    },
  };
}

export function createNativeOpenAdapter(source: MusicSourceConfig): MusicSourceAdapter | null {
  if (source.type !== 'native-open') return null;
  if (source.nativeAdapterId === 'audius') return createAudiusAdapter(source);
  if (source.nativeAdapterId === 'internet-archive') return createInternetArchiveAdapter(source);
  if (source.nativeAdapterId === 'jamendo') return createJamendoAdapter(source);
  return null;
}

export function createNativeOpenSourceConfig(
  adapterId: NativeOpenAdapterId
): MusicSourceConfig {
  const now = Date.now();
  if (adapterId === 'audius') {
    return {
      id: 'native:audius',
      name: 'Audius',
      type: 'native-open',
      enabled: true,
      nativeAdapterId: 'audius',
      originType: 'builtin-native',
      url: AUDIUS_HOST,
      version: '1.0.0',
      author: 'Audius Open API',
      description: '官方开放接口 · 独立与电子音乐曲库',
      capabilities: { search: true, resolveStream: true, lyrics: false },
      addedAt: now,
      lastSyncedAt: now,
      trackCount: 0,
    };
  }
  if (adapterId === 'internet-archive') {
    return {
      id: 'native:internet-archive',
      name: 'Internet Archive',
      type: 'native-open',
      enabled: true,
      nativeAdapterId: 'internet-archive',
      originType: 'builtin-native',
      url: ARCHIVE_HOST,
      version: '1.0.0',
      author: 'Internet Archive',
      description: '公版音频、现场演出与开放音乐典藏',
      capabilities: { search: true, resolveStream: true, lyrics: false },
      addedAt: now,
      lastSyncedAt: now,
      trackCount: 0,
    };
  }
  return {
    id: 'native:jamendo',
    name: 'Jamendo',
    type: 'native-open',
    enabled: true,
    nativeAdapterId: 'jamendo',
    originType: 'builtin-native',
    url: '',
    version: '1.0.0',
    author: 'Jamendo Open API',
    description: '知识共享独立音乐目录（需免费官方 Client ID）',
    capabilities: { search: true, resolveStream: true, lyrics: false },
    addedAt: now,
    lastSyncedAt: now,
    trackCount: 0,
  };
}
