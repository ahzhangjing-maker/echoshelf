import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Disc3,
  FolderPlus,
  Loader2,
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
  const { books, addBook, openBookReader, setActiveTab, t, showToast } = useEchoShelf();
  const {
    sources,
    tracks,
    favoriteIds,
    recentTrackIds,
    currentTrackId,
    isPlaying: isMusicPlaying,
    playTrack,
  } = useMusicPlayer();

  const category: RankingCategory = 'books';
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
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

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
          if (!mountedRef.current) return;
          setBooksRank(list);
        } else if (cat === 'audiobooks') {
          const list = await loadAudiobooksRanking(books);
          if (!mountedRef.current) return;
          setAudiobooksRank(list);
        } else if (cat === 'music') {
          const list = await loadMusicRanking({
            tracks,
            favoriteIds,
            recentTrackIds,
            sources,
          });
          if (!mountedRef.current) return;
          setMusicRank(list);
        }
        if (!mountedRef.current) return;
        setLoadedLive((prev) => ({ ...prev, [cat]: true }));
      } catch (err) {
        if (!mountedRef.current) return;
        showToast(err instanceof Error ? err.message : t('rankings.actionFailed'), 'error');
      } finally {
        if (mountedRef.current) {
          setLoadingMap((prev) => ({ ...prev, [cat]: false }));
        }
      }
    },
    [books, tracks, favoriteIds, recentTrackIds, sources, showToast, t]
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
      openBookReader(entry.shelfBookId);
      return;
    }

    if (entry.actionType === 'provider-book' || entry.actionType === 'opds-book') {
      const normalizedTitle = entry.title.trim().toLowerCase();
      const existing = books.find(
        (b) =>
          b.title.trim().toLowerCase() === normalizedTitle ||
          (entry.catalogItem?.id && b.sourceId === entry.catalogItem.id)
      );
      if (existing) {
        openBookReader(existing.id);
        return;
      }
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
        addBook(resolved, false);
        openBookReader(resolved.id);
        showToast(t('rankings.addedToShelf', { title: resolved.title }), 'success');
      } else if (entry.actionType === 'opds-book' && entry.opdsEntry) {
        const preferred =
          entry.opdsEntry.acquisitions.find((a) => a.label === 'EPUB') ??
          entry.opdsEntry.acquisitions.find((a) => a.label === 'TXT') ??
          entry.opdsEntry.acquisitions.find((a) => a.label !== 'AUDIO');
        if (!preferred) throw new Error('No downloadable format available');
        const downloaded = await downloadOpdsAcquisitionToBook(entry.opdsEntry, preferred);
        addBook(downloaded, false);
        openBookReader(downloaded.id);
        showToast(t('rankings.addedToShelf', { title: downloaded.title }), 'success');
      } else if (entry.actionType === 'rss-podcast' && entry.rssUrl) {
        const imported = await fetchAndParseRssBooks(entry.rssUrl);
        if (imported.length === 0) throw new Error('No playable episodes found in feed');
        imported.forEach((b) => {
          addBook(b, false);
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
      if (mountedRef.current) {
        setBusyEntryId(null);
      }
    }
  };

  const isLoading = loadingMap[category];

  return (
    <div className="echo-page max-w-5xl">
      {/* Header */}
      <div className="echo-page-header">
        <div>
          <div
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider mb-0.5"
            style={{ color: 'var(--brand-coral)' }}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>{t('rankings.eyebrow')}</span>
          </div>
          <h2 className="font-serif-editorial echo-page-title">{t('rankings.title')}</h2>
          <p className="echo-page-desc">{t('rankings.subtitle')}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void fetchCategory(category)}
            disabled={isLoading}
            aria-busy={isLoading}
            className="echo-btn-secondary disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{t('rankings.refresh')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className="echo-btn-secondary"
            style={{ color: 'var(--accent-text)' }}
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>{t('rankings.gotoBookSources')}</span>
          </button>
        </div>
      </div>


      {/* Ranked List */}
      {isLoading && activeEntries.length === 0 ? (
        <div role="status" className="py-16 flex flex-col items-center justify-center gap-2.5">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-text)]" />
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {t('rankings.loading')}
          </span>
        </div>
      ) : activeEntries.length === 0 ? (
        <div className="echo-empty-state">
          <div
            className="w-11 h-11 rounded-2xl mx-auto flex items-center justify-center"
            style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
          >
            <Trophy className="w-5 h-5" />
          </div>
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
                          color: 'var(--accent-text)',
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
                  aria-busy={isBusy}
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
                            color: 'var(--accent-text)',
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
