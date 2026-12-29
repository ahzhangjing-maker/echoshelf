import { isDynamicSearchableSource, searchDynamicSource } from '../music/pluginEngine';
import type { Book } from '../types/book';
import type { MusicSourceConfig, MusicTrack } from '../types/music';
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
  actionType:
    | 'provider-book'
    | 'opds-book'
    | 'rss-podcast'
    | 'music-track'
    | 'music-search-chart'
    | 'shelf-book';
  providerId?: string;
  catalogItem?: CatalogBookItem;
  opdsEntry?: OpdsEntry;
  rssUrl?: string;
  musicTrack?: MusicTrack;
  shelfBookId?: string;
  searchQuery?: string;
}

const CJK_RE = /[\u4e00-\u9fff]/;

/** Returns true when text contains at least one CJK Chinese character. */
export function containsChineseText(value: string | undefined): boolean {
  return Boolean(value && CJK_RE.test(value));
}

function isForeignRadioTrack(track: MusicTrack): boolean {
  const hay = `${track.title} ${track.artist} ${track.sourceName} ${track.streamUrl}`.toLowerCase();
  return hay.includes('radioparadise') || hay.includes('radio paradise') || hay.includes('somafm');
}

const DOMESTIC_STORY_AUDIO_PRESET_IDS = new Set([
  'storyfm',
  'huzuohuyou',
  'ritangongyuan',
  'zhixingxiaojiuguan',
]);

interface CuratedChineseSong {
  id: string;
  title: string;
  artist: string;
  album: string;
  tag: string;
}

/**
 * Curated domestic Chinese hot songs list. Clicking Play searches & streams
 * directly through the user's configured single-URL dynamic music source.
 */
export const CURATED_CHINESE_MUSIC_CHART: CuratedChineseSong[] = [
  {
    id: 'cn_hot_01',
    title: '晴天',
    artist: '周杰伦',
    album: '叶惠美 · 华语经典热歌',
    tag: '华语热歌榜',
  },
  {
    id: 'cn_hot_02',
    title: '孤勇者',
    artist: '陈奕迅',
    album: '华语流行 · 全民传唱',
    tag: '华语热歌榜',
  },
  {
    id: 'cn_hot_03',
    title: '起风了',
    artist: '买辣椒也用券',
    album: '华语流行 · 治愈热播',
    tag: '华语热歌榜',
  },
  {
    id: 'cn_hot_04',
    title: '稻香',
    artist: '周杰伦',
    album: '魔杰座 · 华语经典',
    tag: '华语经典',
  },
  {
    id: 'cn_hot_05',
    title: '富士山下',
    artist: '陈奕迅',
    album: 'What’s Going On…? · 粤语金曲',
    tag: '粤语金曲',
  },
  {
    id: 'cn_hot_06',
    title: '光年之外',
    artist: 'G.E.M. 邓紫棋',
    album: '华语流行 · 影视金曲',
    tag: '华语热歌榜',
  },
  {
    id: 'cn_hot_07',
    title: '平凡之路',
    artist: '朴树',
    album: '猎户星座 · 国内民谣摇滚',
    tag: '华语民谣',
  },
  {
    id: 'cn_hot_08',
    title: '成都',
    artist: '赵雷',
    album: '无法长大 · 国内民谣代表作',
    tag: '华语民谣',
  },
  {
    id: 'cn_hot_09',
    title: '后来',
    artist: '刘若英',
    album: '我等你 · 华语抒情经典',
    tag: '华语经典',
  },
  {
    id: 'cn_hot_10',
    title: '海阔天空',
    artist: 'Beyond',
    album: '乐与怒 · 粤语摇滚经典',
    tag: '粤语金曲',
  },
  {
    id: 'cn_hot_11',
    title: '蓝莲花',
    artist: '许巍',
    album: '时光·漫步 · 国内摇滚经典',
    tag: '华语摇滚',
  },
  {
    id: 'cn_hot_12',
    title: '青花瓷',
    artist: '周杰伦',
    album: '我很忙 · 中国风代表作',
    tag: '中国风',
  },
];

/**
 * Load Books ranking: built-in Chinese public-domain classics + live Chinese OPDS catalog.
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
          badge: item.tags[0] || '中文经典',
          description: item.description,
          coverUrl: item.coverUrl,
          coverPalette: item.coverPalette,
          metricLabel: item.durationLabel || '全文可读可听',
          actionType: 'provider-book',
          providerId: zhProvider.id,
          catalogItem: item,
        });
      }
    } catch {
      // keep going
    }
  }

  const zhOpdsPreset = OPDS_PUBLIC_PRESETS.find((p) => p.id === 'gutenberg-chinese');
  if (includeLiveOpds && zhOpdsPreset) {
    try {
      const feed = await fetchOpdsCatalog(zhOpdsPreset.url);
      const downloadable = feed.entries
        .filter((e) => e.acquisitions.length > 0 && containsChineseText(e.title))
        .slice(0, 12);
      for (const opdsEntry of downloadable) {
        entries.push({
          id: `opds_${opdsEntry.id}`,
          rank: entries.length + 1,
          category: 'books',
          title: opdsEntry.title,
          subtitle: opdsEntry.author || '中文公版书库',
          badge: '中文公版热榜',
          description: opdsEntry.summary,
          coverUrl: opdsEntry.coverUrl,
          metricLabel: opdsEntry.acquisitions
            .map((a) => a.label)
            .slice(0, 2)
            .join(' / '),
          actionType: 'opds-book',
          opdsEntry,
        });
      }
    } catch {
      // Offline or CORS blocked — built-in Chinese classics remain available
    }
  }

  return entries.map((item, idx) => ({ ...item, rank: idx + 1 }));
}

/**
 * Load Audiobooks ranking: domestic Chinese storytelling audio programs,
 * user's Chinese audiobooks, and built-in Chinese classics with instant neural voice playback.
 */
export async function loadAudiobooksRanking(shelfBooks: Book[] = []): Promise<RankingEntry[]> {
  const entries: RankingEntry[] = [];
  const shelfByUrl = new Map<string, Book>();
  for (const b of shelfBooks) {
    if (b.sourceUrl) shelfByUrl.set(b.sourceUrl.trim().toLowerCase(), b);
  }

  // 1. User's Chinese audiobooks already on the shelf
  const localChineseAudioBooks = shelfBooks
    .filter(
      (b) =>
        b.chapters.some((c) => Boolean(c.audioUrl)) &&
        (b.language === 'zh' || containsChineseText(b.title))
    )
    .sort((a, b) => (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt))
    .slice(0, 4);

  for (const b of localChineseAudioBooks) {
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

  // 2. Domestic Chinese storytelling & narrative audio shows (1-click subscribe & listen)
  const storyPresets = RSS_PUBLIC_PRESETS.filter((p) => DOMESTIC_STORY_AUDIO_PRESET_IDS.has(p.id));
  for (const preset of storyPresets) {
    const existing = shelfByUrl.get(preset.url.trim().toLowerCase());
    if (existing && entries.some((e) => e.shelfBookId === existing.id)) continue;
    entries.push({
      id: `audio_story_${preset.id}`,
      rank: entries.length + 1,
      category: 'audiobooks',
      title: preset.name,
      subtitle: preset.category,
      badge: existing ? '已订阅' : '国内真人有声',
      description: preset.description,
      coverUrl: existing?.coverUrl,
      metricLabel: existing ? `${existing.chapters.length} 期已导入` : '真人原声 · 订阅直听',
      actionType: existing ? 'shelf-book' : 'rss-podcast',
      rssUrl: preset.url,
      shelfBookId: existing?.id,
    });
  }

  // 3. Built-in Chinese classics ready for instant neural voice listening
  const zhProvider = sourceRegistry.get('zh-public-domain');
  if (zhProvider) {
    try {
      const zhBooks = await zhProvider.getFeatured();
      for (const item of zhBooks) {
        entries.push({
          id: `audiobook_zh_${item.id}`,
          rank: entries.length + 1,
          category: 'audiobooks',
          title: item.title,
          subtitle: item.author,
          badge: '中文有声经典',
          description: item.description,
          coverUrl: item.coverUrl,
          coverPalette: item.coverPalette,
          metricLabel: item.durationLabel ? `${item.durationLabel} · 语音朗读` : 'AI 语音朗读',
          actionType: 'provider-book',
          providerId: zhProvider.id,
          catalogItem: item,
        });
      }
    } catch {
      // keep going
    }
  }

  return entries.map((item, idx) => ({ ...item, rank: idx + 1 }));
}

/**
 * Build Podcasts ranking: 100% domestic Chinese RSS podcasts + user's custom Chinese subscriptions.
 */
export function buildPodcastsRanking(shelfBooks: Book[] = []): RankingEntry[] {
  const shelfByUrl = new Map<string, Book>();
  for (const b of shelfBooks) {
    if (b.sourceKind === 'rss' && b.sourceUrl) {
      shelfByUrl.set(b.sourceUrl.trim().toLowerCase(), b);
    }
  }

  const domesticPresets = RSS_PUBLIC_PRESETS.filter((p) => p.id !== 'librivox-latest');

  const entries: RankingEntry[] = domesticPresets.map((preset, idx) => {
    const existing = shelfByUrl.get(preset.url.trim().toLowerCase());
    return {
      id: `podcast_${preset.id}`,
      rank: idx + 1,
      category: 'podcasts',
      title: preset.name,
      subtitle: preset.category,
      badge: existing ? '已订阅' : '国内热播',
      description: preset.description,
      coverUrl: existing?.coverUrl,
      metricLabel: existing ? `${existing.chapters.length} 期已导入` : '国内 RSS 直连',
      actionType: existing ? 'shelf-book' : 'rss-podcast',
      rssUrl: preset.url,
      shelfBookId: existing?.id,
    };
  });

  const presetUrls = new Set(domesticPresets.map((p) => p.url.trim().toLowerCase()));
  const customRss = shelfBooks
    .filter(
      (b) =>
        b.sourceKind === 'rss' &&
        b.sourceUrl &&
        !presetUrls.has(b.sourceUrl.trim().toLowerCase()) &&
        (b.language === 'zh' || containsChineseText(b.title))
    )
    .sort((a, b) => (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt));

  for (const b of customRss) {
    entries.push({
      id: `podcast_custom_${b.id}`,
      rank: entries.length + 1,
      category: 'podcasts',
      title: b.title,
      subtitle: b.author || '自订中文播客',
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
 * Build Music ranking synchronously: prioritizes user's Chinese favorite/recent tracks
 * (excluding foreign radio streams), followed by curated domestic Chinese hot songs.
 */
export function buildMusicRanking(params: {
  tracks: MusicTrack[];
  favoriteIds: string[];
  recentTrackIds: string[];
}): RankingEntry[] {
  const { tracks, favoriteIds, recentTrackIds } = params;
  const favSet = new Set(favoriteIds);
  const recentOrder = new Map<string, number>();
  recentTrackIds.forEach((id, idx) => {
    recentOrder.set(id, idx);
  });

  const nonForeignTracks = tracks.filter((tr) => !isForeignRadioTrack(tr));
  const chineseTracks = nonForeignTracks.filter(
    (tr) => containsChineseText(tr.title) || containsChineseText(tr.artist)
  );
  const candidateTracks = chineseTracks.length > 0 ? chineseTracks : [];

  const scoredUserTracks = candidateTracks
    .map((tr) => {
      const isFav = favSet.has(tr.id);
      const recIdx = recentOrder.get(tr.id);
      const score = (isFav ? 100 : 0) + (recIdx !== undefined ? Math.max(10, 60 - recIdx * 2) : 0);
      return { track: tr, score, isFav, isRecent: recIdx !== undefined };
    })
    .filter((x) => x.score > 0 || candidateTracks.length <= 12)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);

  const entries: RankingEntry[] = [];
  const seenKeys = new Set<string>();

  for (const item of scoredUserTracks) {
    seenKeys.add(`${item.track.title.trim().toLowerCase()}::${item.track.artist.trim().toLowerCase()}`);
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

  for (const song of CURATED_CHINESE_MUSIC_CHART) {
    const key = `${song.title.trim().toLowerCase()}::${song.artist.trim().toLowerCase()}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    entries.push({
      id: `music_chart_${song.id}`,
      rank: entries.length + 1,
      category: 'music',
      title: song.title,
      subtitle: song.artist,
      badge: song.tag,
      description: song.album,
      metricLabel: '华语热门 · 音源直搜播放',
      actionType: 'music-search-chart',
      searchQuery: `${song.title} ${song.artist}`,
    });
  }

  return entries.map((item, idx) => ({ ...item, rank: idx + 1 }));
}

/**
 * Load live Music ranking: if the user has configured a single-URL dynamic music source,
 * fetches live Chinese hot tracks from it first; otherwise merges user's Chinese tracks
 * with the curated domestic Chinese hot-song list.
 */
export async function loadMusicRanking(params: {
  tracks: MusicTrack[];
  favoriteIds: string[];
  recentTrackIds: string[];
  sources?: MusicSourceConfig[];
}): Promise<RankingEntry[]> {
  const baseEntries = buildMusicRanking(params);
  const searchableSources = (params.sources ?? []).filter((src) => isDynamicSearchableSource(src));

  if (searchableSources.length === 0) {
    return baseEntries;
  }

  const liveEntries: RankingEntry[] = [];
  const seenKeys = new Set<string>();

  for (const src of searchableSources.slice(0, 2)) {
    try {
      const results = await searchDynamicSource(src, '华语热歌', 1, 15);
      for (const tr of results) {
        if (isForeignRadioTrack(tr)) continue;
        const key = `${tr.title.trim().toLowerCase()}::${tr.artist.trim().toLowerCase()}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        liveEntries.push({
          id: `music_live_${src.id}_${tr.id}`,
          rank: liveEntries.length + 1,
          category: 'music',
          title: tr.title,
          subtitle: tr.artist,
          badge: '音源热歌',
          description: tr.album || src.name,
          coverUrl: tr.coverUrl,
          metricLabel: src.name,
          actionType: 'music-track',
          musicTrack: tr,
        });
      }
      if (liveEntries.length >= 10) break;
    } catch {
      // Try next dynamic source or keep curated chart
    }
  }

  if (liveEntries.length === 0) {
    return baseEntries;
  }

  const merged: RankingEntry[] = [...liveEntries];
  for (const entry of baseEntries) {
    const key = `${entry.title.trim().toLowerCase()}::${entry.subtitle.trim().toLowerCase()}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    merged.push(entry);
  }

  return merged.slice(0, 25).map((item, idx) => ({ ...item, rank: idx + 1 }));
}
