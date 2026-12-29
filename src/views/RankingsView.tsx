import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Disc3,
  FolderPlus,
  Headphones,
  Loader2,
  Music,
  Play,
  Podcast,
  RefreshCw,
  Trophy,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { BookCover } from '../components/BookCover';
import { isDynamicSearchableSource, searchDynamicSource } from '../music/pluginEngine';
import { downloadOpdsAcquisitionToBook } from '../sources/opdsProvider';
import { sourceRegistry } from '../sources/registry';
import { fetchAndParseRssBooks } from '../sources/rssParser';
import {
  buildMusicRanking,
  buildPodcastsRanking,
  loadAudiobooksRanking,
  loadBooksRanking,
  loadMusicRanking,
  type RankingCategory,
  type RankingEntry,
} from '../sources/rankingsData';

const RANK_TABS: {
  id: RankingCategory;
  labelKey: 'rankings.tabBooks' | 'rankings.tabAudiobooks' | 'rankings.tabPodcasts' | 'rankings.tabMusic';
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'books', labelKey: 'rankings.tabBooks', icon: BookOpen },
  { id: 'audiobooks', labelKey: 'rankings.tabAudiobooks', icon: Headphones },
  { id: 'podcasts', labelKey: 'rankings.tabPodcasts', icon: Podcast },
  { id: 'music', labelKey: 'rankings.tabMusic', icon: Music },
];

function getRankBadgeStyle(rank: number): React.CSSProperties {
  if (rank === 1) {
    return {
      background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
      color: '#fff',
    };
  }
  if (rank === 2) {
    return {
      background: 'linear-gradient(135deg, #94a3b8 0%, #64748b 100%)',
      color: '#fff',
    };
  }
  if (rank === 3) {
    return {
      background: 'linear-gradient(135deg, #ea580c 0%, #c2410c 100%)',
      color: '#fff',
    };
  }
  return {
    backgroundColor: 'var(--bg-elevated)',
    color: 'var(--text-secondary)',
  };
}

export const RankingsView: React.FC = () => {
  const { books, addBook, playBook, setActiveTab, t, showToast } = useEchoShelf();
  const {
    sources,
    tracks,
    favoriteIds,
    recentTrackIds,
    currentTrackId,
    isPlaying: isMusicPlaying,
    playTrack,
  } = useMusicPlayer();

  const [category, setCategory] = useState<RankingCategory>('books');
  const [booksRank, setBooksRank] = useState<RankingEntry[]>([]);
  const [audiobooksRank, setAudiobooksRank] = useState<RankingEntry[]>([]);
  const [musicRank, setMusicRank] = useState<RankingEntry[]>(() =>
    buildMusicRanking({ tracks, favoriteIds, recentTrackIds })
  );
  const [loadedLive, setLoadedLive] = useState<Record<RankingCategory, boolean>>({
    books: false,
    audiobooks: false,
    podcasts: true,
    music: false,
  });
  const [loadingMap, setLoadingMap] = useState<Record<RankingCategory, boolean>>({
    books: false,
    audiobooks: false,
    podcasts: false,
    music: false,
  });
  const [busyEntryId, setBusyEntryId] = useState<string | null>(null);

  const searchableMusicSources = useMemo(
    () => sources.filter((src) => isDynamicSearchableSource(src)),
    [sources]
  );

  const podcastsRank = useMemo(() => buildPodcastsRanking(books), [books]);

  const fetchCategory = useCallback(
    async (cat: RankingCategory) => {
      if (cat === 'podcasts') return;
      setLoadingMap((prev) => ({ ...prev, [cat]: true }));
      try {
        if (cat === 'books') {
          const list = await loadBooksRanking(true);
          setBooksRank(list);
        } else if (cat === 'audiobooks') {
          const list = await loadAudiobooksRanking(books);
          setAudiobooksRank(list);
        } else if (cat === 'music') {
          const list = await loadMusicRanking({
            tracks,
            favoriteIds,
            recentTrackIds,
            sources,
          });
          setMusicRank(list);
        }
        setLoadedLive((prev) => ({ ...prev, [cat]: true }));
      } finally {
        setLoadingMap((prev) => ({ ...prev, [cat]: false }));
      }
    },
    [books, tracks, favoriteIds, recentTrackIds, sources]
  );

  useEffect(() => {
    if (!loadedLive[category]) {
      void fetchCategory(category);
    }
  }, [category, loadedLive, fetchCategory]);

  const activeEntries = useMemo(() => {
    if (category === 'books') return booksRank;
    if (category === 'audiobooks') return audiobooksRank;
    if (category === 'podcasts') return podcastsRank;
    return musicRank;
  }, [category, booksRank, audiobooksRank, podcastsRank, musicRank]);

  const shelfTitleSet = useMemo(
    () => new Set(books.map((b) => b.title.trim().toLowerCase())),
    [books]
  );

  const handleAction = async (entry: RankingEntry) => {
    if (busyEntryId) return;

    if (entry.actionType === 'shelf-book' && entry.shelfBookId) {
      playBook(entry.shelfBookId, { autoPlay: true, expandPlayer: true });
      return;
    }

    if (entry.actionType === 'music-track' && entry.musicTrack) {
      const musicQueue = musicRank
        .map((e) => e.musicTrack)
        .filter((tr): tr is NonNullable<typeof tr> => Boolean(tr));
      playTrack(entry.musicTrack, musicQueue);
      showToast(t('rankings.playingTrack', { title: entry.title }), 'success');
      return;
    }

    setBusyEntryId(entry.id);
    try {
      if (entry.actionType === 'provider-book' && entry.providerId && entry.catalogItem) {
        const provider = sourceRegistry.get(entry.providerId);
        if (!provider) throw new Error('Provider unavailable');
        const resolved = await provider.resolveBook(entry.catalogItem);
        addBook(resolved, true);
        setActiveTab('player');
        showToast(t('rankings.addedToShelf', { title: resolved.title }), 'success');
      } else if (entry.actionType === 'opds-book' && entry.opdsEntry) {
        const preferred =
          entry.opdsEntry.acquisitions.find((a) => a.label === 'EPUB') ??
          entry.opdsEntry.acquisitions.find((a) => a.label === 'TXT') ??
          entry.opdsEntry.acquisitions[0];
        if (!preferred) throw new Error('No downloadable format available');
        const downloaded = await downloadOpdsAcquisitionToBook(entry.opdsEntry, preferred);
        addBook(downloaded, true);
        setActiveTab('player');
        showToast(t('rankings.addedToShelf', { title: downloaded.title }), 'success');
      } else if (entry.actionType === 'rss-podcast' && entry.rssUrl) {
        const imported = await fetchAndParseRssBooks(entry.rssUrl);
        if (imported.length === 0) throw new Error('No playable episodes found in feed');
        imported.forEach((b, idx) => {
          addBook(b, idx === 0);
        });
        setActiveTab('player');
        showToast(t('rankings.subscribedPodcast', { title: imported[0].title }), 'success');
      } else if (entry.actionType === 'music-search-chart') {
        if (searchableMusicSources.length === 0) {
          showToast(t('rankings.needMusicSource'), 'info');
          setActiveTab('music');
          return;
        }
        const query = entry.searchQuery || `${entry.title} ${entry.subtitle}`.trim();
        for (const src of searchableMusicSources) {
          try {
            const found = await searchDynamicSource(src, query, 1, 5);
            if (found.length > 0) {
              playTrack(found[0], found);
              showToast(t('rankings.playingTrack', { title: found[0].title }), 'success');
              return;
            }
          } catch {
            // Try next configured source
          }
        }
        showToast(t('rankings.trackNotFoundInSource', { title: entry.title }), 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('rankings.actionFailed'), 'error');
    } finally {
      setBusyEntryId(null);
    }
  };

  const isLoading = loadingMap[category];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div
            className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider mb-1"
            style={{ color: 'var(--brand-coral)' }}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>{t('rankings.eyebrow')}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">{t('rankings.title')}</h2>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            {t('rankings.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {category !== 'podcasts' && (
            <button
              type="button"
              onClick={() => void fetchCategory(category)}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer hover:border-[var(--accent)] transition-colors disabled:opacity-50"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>{t('rankings.refresh')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab(category === 'music' ? 'music' : 'import')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer hover:border-[var(--accent)] transition-colors"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--accent)',
            }}
          >
            {category === 'music' ? (
              <Music className="w-3.5 h-3.5" />
            ) : (
              <FolderPlus className="w-3.5 h-3.5" />
            )}
            <span>
              {category === 'music' ? t('rankings.gotoMusicSources') : t('rankings.gotoBookSources')}
            </span>
          </button>
        </div>
      </div>

      {/* 4-Category Segmented Tabs */}
      <div
        role="tablist"
        aria-label={t('rankings.title')}
        className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1.5 rounded-2xl border"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {RANK_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = category === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={active}
              type="button"
              onClick={() => setCategory(tab.id)}
              className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer"
              style={
                active
                  ? {
                      backgroundColor: 'var(--accent)',
                      color: '#fff',
                      boxShadow: 'var(--shadow-card)',
                    }
                  : {
                      backgroundColor: 'transparent',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{t(tab.labelKey)}</span>
            </button>
          );
        })}
      </div>

      {/* Ranked List */}
      {isLoading && activeEntries.length === 0 ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2.5">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--accent)]" />
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {t('rankings.loading')}
          </span>
        </div>
      ) : activeEntries.length === 0 ? (
        <div
          className="rounded-2xl border p-10 text-center space-y-2"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Trophy className="w-8 h-8 mx-auto opacity-35" style={{ color: 'var(--text-muted)' }} />
          <p className="text-sm font-medium">{t('rankings.empty')}</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {activeEntries.map((entry) => {
            const isBusy = busyEntryId === entry.id;
            const isCurrentMusic =
              entry.actionType === 'music-track' && entry.musicTrack?.id === currentTrackId;
            const alreadyOnShelf =
              entry.actionType === 'shelf-book' ||
              (entry.actionType !== 'music-track' &&
                entry.actionType !== 'music-search-chart' &&
                shelfTitleSet.has(entry.title.trim().toLowerCase()));

            return (
              <div
                key={entry.id}
                className="rounded-2xl border p-3.5 sm:p-4 flex items-center gap-3.5 sm:gap-4 transition-all hover:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: isCurrentMusic ? 'var(--brand-coral)' : 'var(--border-subtle)',
                }}
              >
                {/* Rank Badge */}
                <div
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-sm font-bold font-tabular shrink-0 shadow-xs"
                  style={getRankBadgeStyle(entry.rank)}
                >
                  {entry.rank}
                </div>

                {/* Cover / Icon */}
                <div className="shrink-0">
                  {entry.category === 'music' ? (
                    entry.coverUrl ? (
                      <img
                        src={entry.coverUrl}
                        alt={entry.title}
                        className="w-12 h-12 rounded-xl object-cover border"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      />
                    ) : (
                      <div
                        className="w-12 h-12 rounded-xl flex items-center justify-center"
                        style={{
                          backgroundColor: 'var(--brand-coral-soft)',
                          color: 'var(--brand-coral)',
                        }}
                      >
                        <Disc3
                          className={`w-6 h-6 ${isCurrentMusic && isMusicPlaying ? 'animate-spin' : ''}`}
                        />
                      </div>
                    )
                  ) : entry.category === 'podcasts' ? (
                    entry.coverUrl ? (
                      <img
                        src={entry.coverUrl}
                        alt={entry.title}
                        className="w-12 h-12 rounded-xl object-cover border"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      />
                    ) : (
                      <div
                        className="w-12 h-12 rounded-xl flex items-center justify-center"
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent)',
                        }}
                      >
                        <Podcast className="w-6 h-6" />
                      </div>
                    )
                  ) : (
                    <BookCover
                      title={entry.title}
                      coverUrl={entry.coverUrl}
                      palette={entry.coverPalette ?? ['#4f46e5', '#6366f1', '#ec4899']}
                      size="xs"
                    />
                  )}
                </div>

                {/* Info */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold text-sm sm:text-base truncate">{entry.title}</h3>
                    {entry.badge && (
                      <span
                        className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                        style={{
                          backgroundColor:
                            entry.rank <= 3 ? 'var(--brand-coral-soft)' : 'var(--accent-soft)',
                          color: entry.rank <= 3 ? 'var(--brand-coral)' : 'var(--accent)',
                        }}
                      >
                        {entry.badge}
                      </span>
                    )}
                  </div>
                  <div
                    className="text-xs truncate mt-0.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {entry.subtitle}
                    {entry.metricLabel ? ` · ${entry.metricLabel}` : ''}
                  </div>
                  {entry.description && (
                    <p
                      className="text-xs line-clamp-1 mt-1 hidden sm:block"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {entry.description}
                    </p>
                  )}
                </div>

                {/* Action Button */}
                <button
                  type="button"
                  onClick={() => void handleAction(entry)}
                  disabled={Boolean(busyEntryId)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 cursor-pointer transition-all hover:opacity-90 disabled:opacity-50"
                  style={
                    isCurrentMusic
                      ? {
                          backgroundColor: 'var(--brand-coral)',
                          color: '#fff',
                        }
                      : alreadyOnShelf
                        ? {
                            backgroundColor: 'var(--bg-elevated)',
                            color: 'var(--accent)',
                          }
                        : {
                            backgroundColor: 'var(--accent)',
                            color: '#fff',
                          }
                  }
                >
                  {isBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : isCurrentMusic ? (
                    <Disc3 className={`w-3.5 h-3.5 ${isMusicPlaying ? 'animate-spin' : ''}`} />
                  ) : alreadyOnShelf ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current" />
                  )}
                  <span>
                    {isBusy
                      ? t('rankings.loadingAction')
                      : entry.actionType === 'music-track' ||
                          entry.actionType === 'music-search-chart'
                        ? isCurrentMusic
                          ? t('rankings.playingNow')
                          : t('rankings.playNow')
                        : entry.actionType === 'rss-podcast'
                          ? t('rankings.subscribeAndListen')
                          : alreadyOnShelf
                            ? t('rankings.openNow')
                            : t('rankings.addAndPlay')}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
