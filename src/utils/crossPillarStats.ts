import type { Book } from '../types/book';
import type { MusicTrack } from '../types/music';

export interface PillarSlice {
  id: 'reading' | 'audiobook' | 'podcast' | 'music';
  count: number;
  activeCount: number;
  sharePercent: number;
}

export interface RankedEntry {
  name: string;
  count: number;
}

export interface CrossPillarAnalytics {
  totalItems: number;
  slices: PillarSlice[];
  topArtists: RankedEntry[];
  topPodcasts: RankedEntry[];
  likedMusicCount: number;
  playedPodcastEpisodes: number;
}

export function computeCrossPillarAnalytics(params: {
  books: readonly Book[];
  musicTracks: readonly MusicTrack[];
  favoriteMusicIds: readonly string[];
}): CrossPillarAnalytics {
  const { books, musicTracks, favoriteMusicIds } = params;

  let readingCount = 0;
  let readingActive = 0;
  let audiobookCount = 0;
  let audiobookActive = 0;
  let podcastCount = 0;
  let playedPodcastEpisodes = 0;
  const podcastRanks: RankedEntry[] = [];

  for (const book of books) {
    const hasProgress = (book.progress?.percent ?? 0) > 0;
    if (book.sourceKind === 'rss') {
      podcastCount += 1;
      const playedInShow = book.progress?.completedChapters?.length ?? 0;
      playedPodcastEpisodes += playedInShow;
      podcastRanks.push({
        name: book.title,
        count: playedInShow > 0 ? playedInShow : book.chapters.length,
      });
      continue;
    }

    const isAudio =
      book.sourceKind === 'librivox' ||
      book.sourceKind === 'audiobookshelf' ||
      book.sourceKind === 'local-audio' ||
      book.chapters.some((ch) => Boolean(ch.audioUrl || ch.localBlobKey || ch.localFilePath));
    if (isAudio) {
      audiobookCount += 1;
      if (hasProgress) audiobookActive += 1;
    } else {
      readingCount += 1;
      if (hasProgress) readingActive += 1;
    }
  }

  const artistMap = new Map<string, number>();
  for (const track of musicTracks) {
    const artist = (track.artist || '').trim();
    if (!artist || artist === '未知歌手' || artist === 'Unknown Artist') continue;
    artistMap.set(artist, (artistMap.get(artist) ?? 0) + 1);
  }

  const topArtists: RankedEntry[] = Array.from(artistMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 5);

  const topPodcasts: RankedEntry[] = podcastRanks
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 5);

  const musicCount = musicTracks.length;
  const totalItems = readingCount + audiobookCount + podcastCount + musicCount;

  const toPercent = (n: number) =>
    totalItems > 0 ? Math.round((n / totalItems) * 100) : 0;

  const slices: PillarSlice[] = [
    { id: 'reading', count: readingCount, activeCount: readingActive, sharePercent: toPercent(readingCount) },
    { id: 'audiobook', count: audiobookCount, activeCount: audiobookActive, sharePercent: toPercent(audiobookCount) },
    { id: 'podcast', count: podcastCount, activeCount: playedPodcastEpisodes, sharePercent: toPercent(podcastCount) },
    { id: 'music', count: musicCount, activeCount: favoriteMusicIds.length, sharePercent: toPercent(musicCount) },
  ];

  return {
    totalItems,
    slices,
    topArtists,
    topPodcasts,
    likedMusicCount: favoriteMusicIds.length,
    playedPodcastEpisodes,
  };
}
