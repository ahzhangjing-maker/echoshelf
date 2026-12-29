import type { Book } from '../types/book';
import type { MusicTrack } from '../types/music';
import { fetchOpdsCatalog, OPDS_PUBLIC_PRESETS, type OpdsEntry } from './opdsProvider';
import { sourceRegistry } from './registry';
import { RSS_PUBLIC_PRESETS } from './rssPresets';
import type { CatalogBookItem } from './types';

export type RankingCategory = 'books' | 'audiobooks' | 'podcasts' | 'music';

export interface RankingEntry {
  id: string;
  rank: number;
  category: RankingCategory;
  title: string;
  subtitle: string;
  badge?: string;
  description?: string;
  coverUrl?: string;
  coverPalette?: [string, string, string];
  metricLabel?: string;
  actionType: 'provider-book' | 'opds-book' | 'rss-podcast' | 'music-track' | 'shelf-book';
  providerId?: string;
  catalogItem?: CatalogBookItem;
  opdsEntry?: OpdsEntry;
  rssUrl?: string;
  musicTrack?: MusicTrack;
  shelfBookId?: string;
}

const RP_HOST = ['https:', '', 'stream.radioparadise.com'].join('/');
const SOMA_HOST = ['https:', '', 'ice2.somafm.com'].join('/');

/**
 * Curated open-access, ad-free hi-fi public radio channels for the Music chart
 * when the user has not yet imported tracks (or alongside their own top tracks).
 */
export const OPEN_MUSIC_CHART_TRACKS: MusicTrack[] = [
  {
    id: 'chart_rp_main_flac',
    title: 'Radio Paradise · Main Mix (FLAC)',
    artist: 'Radio Paradise',
    album: '无损主频道 · 全球听众热播',
    streamUrl: `${RP_HOST}/flac`,
    sourceId: 'open-rankings-radio',
    sourceName: '开放无损电台榜',
  },
  {
    id: 'chart_rp_mellow_flac',
    title: 'Radio Paradise · Mellow Mix (FLAC)',
    artist: 'Radio Paradise',
    album: '轻柔治愈 · 阅读伴听',
    streamUrl: `${RP_HOST}/mellow-flac`,
    sourceId: 'open-rankings-radio',
    sourceName: '开放无损电台榜',
  },
  {
    id: 'chart_rp_rock_flac',
    title: 'Radio Paradise · Rock Mix (FLAC)',
    artist: 'Radio Paradise',
    album: '摇滚精选 · 无损流',
    streamUrl: `${RP_HOST}/rock-flac`,
    sourceId: 'open-rankings-radio',
    sourceName: '开放无损电台榜',
  },
  {
    id: 'chart_rp_world_flac',
    title: 'Radio Paradise · World / Etc (FLAC)',
    artist: 'Radio Paradise',
    album: '世界音乐 · 跨界精选',
    streamUrl: `${RP_HOST}/world-etc-flac`,
    sourceId: 'open-rankings-radio',
    sourceName: '开放无损电台榜',
  },
  {
    id: 'chart_somafm_groove',
    title: 'SomaFM · Groove Salad',
    artist: 'SomaFM (San Francisco)',
    album: 'Ambient / Downtempo 专注背景音',
    streamUrl: `${SOMA_HOST}/groovesalad-128-mp3`,
    sourceId: 'open-rankings-radio',
    sourceName: '开放无损电台榜',
  },
  {
    id: 'chart_somafm_dronezone',
    title: 'SomaFM · Drone Zone',
    artist: 'SomaFM (San Francisco)',
    album: '深空氛围 · 夜间助眠',
    streamUrl: `${SOMA_HOST}/dronezone-128-mp3`,
    sourceId: 'open-rankings-radio',
    sourceName: '开放无损电台榜',
  },
];

/**
 * Load Books ranking: combines built-in Chinese public-domain classics + live Project Gutenberg popular OPDS feed.
 */
export async function loadBooksRanking(includeLiveOpds = true): Promise<RankingEntry[]> {
  const entries: RankingEntry[] = [];

  const zhProvider = sourceRegistry.get('zh-public-domain');
  if (zhProvider) {
    try {
      const zhBooks = await zhProvider.getFeatured();
      for (const item of zhBooks) {
        entries.push({
          id: `book_${item.id}`,
          rank: entries.length + 1,
          category: 'books',
          title: item.title,
          subtitle: item.author,
          badge: item.tags[0] || '中文公版',
          description: item.description,
          coverUrl: item.coverUrl,
          coverPalette: item.coverPalette,
          metricLabel: item.durationLabel || '全文可听可读',
          actionType: 'provider-book',
          providerId: zhProvider.id,
          catalogItem: item,
        });
      }
    } catch {
      // keep going
    }
  }

  if (includeLiveOpds && OPDS_PUBLIC_PRESETS[0]) {
    try {
      const feed = await fetchOpdsCatalog(OPDS_PUBLIC_PRESETS[0].url);
      const downloadable = feed.entries
        .filter((e) => e.acquisitions.length > 0)
        .slice(0, 10);
      for (const opdsEntry of downloadable) {
        entries.push({
          id: `opds_${opdsEntry.id}`,
          rank: entries.length + 1,
          category: 'books',
          title: opdsEntry.title,
          subtitle: opdsEntry.author || 'Project Gutenberg',
          badge: 'Gutenberg 热门榜',
          description: opdsEntry.summary,
          coverUrl: opdsEntry.coverUrl,
          metricLabel: opdsEntry.acquisitions.map((a) => a.label).slice(0, 2).join(' / '),
          actionType: 'opds-book',
          opdsEntry,
        });
      }
    } catch {
      // Offline or CORS blocked — gracefully show built-in public-domain books
    }
  }

  return entries.map((item, idx) => ({ ...item, rank: idx + 1 }));
}

/**
 * Load Audiobooks ranking: LibriVox popular public-domain audiobooks + user's top listened audiobooks.
 */
export async function loadAudiobooksRanking(shelfBooks: Book[] = []): Promise<RankingEntry[]> {
  const entries: RankingEntry[] = [];

  // 1. User's top listened audiobooks (if any with real audio chapters)
  const localAudioBooks = shelfBooks
    .filter((b) => b.chapters.some((c) => Boolean(c.audioUrl)))
    .sort((a, b) => (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt))
    .slice(0, 3);

  for (const b of localAudioBooks) {
    entries.push({
      id: `shelf_audio_${b.id}`,
      rank: entries.length + 1,
      category: 'audiobooks',
      title: b.title,
      subtitle: b.author,
      badge: '本机常听',
      description: b.description,
      coverUrl: b.coverUrl,
      coverPalette: b.coverPalette,
      metricLabel: `${b.chapters.length} 章节`,
      actionType: 'shelf-book',
      shelfBookId: b.id,
    });
  }

  // 2. LibriVox public-domain audiobook chart
  const librivox = sourceRegistry.get('librivox');
  if (librivox) {
    try {
      const items = await librivox.getFeatured();
      for (const item of items) {
        entries.push({
          id: `audiobook_${item.id}`,
          rank: entries.length + 1,
          category: 'audiobooks',
          title: item.title,
          subtitle: item.author,
          badge: 'LibriVox 热门',
          description: item.description,
          coverUrl: item.coverUrl,
          coverPalette: item.coverPalette,
          metricLabel: item.durationLabel || '真人朗读',
          actionType: 'provider-book',
          providerId: librivox.id,
          catalogItem: item,
        });
      }
    } catch {
      // offline fallback
    }
  }

  return entries.map((item, idx) => ({ ...item, rank: idx + 1 }));
}

/**
 * Load Podcasts ranking: curated Chinese & global RSS podcasts with 1-click subscribe & play.
 */
export function buildPodcastsRanking(shelfBooks: Book[] = []): RankingEntry[] {
  const shelfByUrl = new Map<string, Book>();
  for (const b of shelfBooks) {
    if (b.sourceKind === 'rss' && b.sourceUrl) {
      shelfByUrl.set(b.sourceUrl.trim().toLowerCase(), b);
    }
  }

  const entries: RankingEntry[] = RSS_PUBLIC_PRESETS.map((preset, idx) => {
    const existing = shelfByUrl.get(preset.url.trim().toLowerCase());
    return {
      id: `podcast_${preset.id}`,
      rank: idx + 1,
      category: 'podcasts',
      title: preset.name,
      subtitle: preset.category,
      badge: existing ? '已订阅' : '精选播客',
      description: preset.description,
      coverUrl: existing?.coverUrl,
      metricLabel: existing ? `${existing.chapters.length} 期已导入` : 'RSS 订阅直达',
      actionType: existing ? 'shelf-book' : 'rss-podcast',
      rssUrl: preset.url,
      shelfBookId: existing?.id,
    };
  });

  // Also include any custom RSS podcasts already imported by the user
  const presetUrls = new Set(RSS_PUBLIC_PRESETS.map((p) => p.url.trim().toLowerCase()));
  const customRss = shelfBooks
    .filter(
      (b) =>
        b.sourceKind === 'rss' &&
        b.sourceUrl &&
        !presetUrls.has(b.sourceUrl.trim().toLowerCase())
    )
    .sort((a, b) => (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt));

  for (const b of customRss) {
    entries.push({
      id: `podcast_custom_${b.id}`,
      rank: entries.length + 1,
      category: 'podcasts',
      title: b.title,
      subtitle: b.author || '自订 RSS 播客',
      badge: '我的订阅',
      description: b.description,
      coverUrl: b.coverUrl,
      metricLabel: `${b.chapters.length} 期`,
      actionType: 'shelf-book',
      shelfBookId: b.id,
    });
  }

  return entries.map((item, idx) => ({ ...item, rank: idx + 1 }));
}

/**
 * Build Music ranking: ranks user's favorites & recently played tracks first,
 * followed by curated open hi-fi public radio channels.
 */
export function buildMusicRanking(params: {
  tracks: MusicTrack[];
  favoriteIds: string[];
  recentTrackIds: string[];
}): RankingEntry[] {
  const { tracks, favoriteIds, recentTrackIds } = params;
  const trackById = new Map<string, MusicTrack>();
  for (const tr of tracks) trackById.set(tr.id, tr);

  const favSet = new Set(favoriteIds);
  const recentOrder = new Map<string, number>();
  recentTrackIds.forEach((id, idx) => {
    recentOrder.set(id, idx);
  });

  const scoredUserTracks = tracks
    .map((tr) => {
      const isFav = favSet.has(tr.id);
      const recIdx = recentOrder.get(tr.id);
      const score = (isFav ? 100 : 0) + (recIdx !== undefined ? Math.max(10, 60 - recIdx * 2) : 0);
      return { track: tr, score, isFav, isRecent: recIdx !== undefined };
    })
    .filter((x) => x.score > 0 || tracks.length <= 12)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);

  const entries: RankingEntry[] = [];
  const seenUrls = new Set<string>();

  for (const item of scoredUserTracks) {
    if (item.track.streamUrl) seenUrls.add(item.track.streamUrl);
    entries.push({
      id: `music_user_${item.track.id}`,
      rank: entries.length + 1,
      category: 'music',
      title: item.track.title,
      subtitle: item.track.artist,
      badge: item.isFav ? '我喜欢' : item.isRecent ? '最近常听' : item.track.sourceName,
      description: item.track.album || item.track.sourceName,
      coverUrl: item.track.coverUrl,
      metricLabel: item.track.lrcContent ? '含同步歌词' : item.track.sourceName,
      actionType: 'music-track',
      musicTrack: item.track,
    });
  }

  for (const radio of OPEN_MUSIC_CHART_TRACKS) {
    if (seenUrls.has(radio.streamUrl)) continue;
    entries.push({
      id: `music_open_${radio.id}`,
      rank: entries.length + 1,
      category: 'music',
      title: radio.title,
      subtitle: radio.artist,
      badge: '开放无损电台',
      description: radio.album,
      metricLabel: radio.title.includes('FLAC') ? 'FLAC 无损' : '开放直播流',
      actionType: 'music-track',
      musicTrack: radio,
    });
  }

  return entries.map((item, idx) => ({ ...item, rank: idx + 1 }));
}
