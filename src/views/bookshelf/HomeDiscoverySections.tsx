import React, { useMemo } from 'react';
import {
  BookOpen,
  ChevronRight,
  Clock,
  Disc3,
  Heart,
  Headphones,
  Music,
  Pause,
  Play,
  Plus,
  Sparkles,
} from 'lucide-react';
import { BookCover } from '../../components/BookCover';
import { useMusicPlayer } from '../../context/MusicPlayerContext';
import type { I18nKey } from '../../i18n';
import { hasReadableText } from '../../reader/readerLight';
import type { ActiveTab, Book } from '../../types/book';
import type { MusicTrack } from '../../types/music';

interface HomeDiscoverySectionsProps {
  books: Book[];
  activeBookId: string | null;
  isBookPlaying: boolean;
  t: (key: I18nKey, vars?: Record<string, string | number>) => string;
  onPlayBook: (id: string) => void;
  onReadBook: (id: string) => void;
  onViewMoreListening: () => void;
  onViewMoreAdded: () => void;
  onNavigateTab: (tab: ActiveTab) => void;
}

export const HomeDiscoverySections: React.FC<HomeDiscoverySectionsProps> = React.memo(
  ({
    books,
    activeBookId,
    isBookPlaying,
    t,
    onPlayBook,
    onReadBook,
    onViewMoreListening,
    onViewMoreAdded,
    onNavigateTab,
  }) => {
    const {
      tracks,
      sources,
      favoriteIds,
      recentTrackIds,
      currentTrackId,
      isPlaying: isMusicPlaying,
      isFavorite: isMusicFavorite,
      toggleFavorite: toggleMusicFavorite,
      playTrack,
      togglePlayPause,
    } = useMusicPlayer();

    const recentlyListened = useMemo(
      () =>
        books
          .filter((b) => Boolean(b.lastPlayedAt) || b.progress.percent > 0)
          .sort((a, b) => (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt))
          .slice(0, 6),
      [books]
    );

    const recentlyAdded = useMemo(
      () => [...books].sort((a, b) => b.addedAt - a.addedAt).slice(0, 6),
      [books]
    );

    // Prioritize recently played tracks, then favorite tracks, then latest tracks (max 6)
    const previewTracks = useMemo<MusicTrack[]>(() => {
      if (tracks.length === 0) return [];
      const byId = new Map<string, MusicTrack>();
      for (const tr of tracks) byId.set(tr.id, tr);

      const seen = new Set<string>();
      const ordered: MusicTrack[] = [];
      const push = (id: string) => {
        if (seen.has(id) || ordered.length >= 6) return;
        const found = byId.get(id);
        if (found) {
          seen.add(id);
          ordered.push(found);
        }
      };

      for (const id of recentTrackIds) push(id);
      for (const id of favoriteIds) push(id);
      for (const tr of tracks) {
        if (ordered.length >= 6) break;
        if (!seen.has(tr.id)) {
          seen.add(tr.id);
          ordered.push(tr);
        }
      }
      return ordered;
    }, [favoriteIds, recentTrackIds, tracks]);

    return (
      <div className="space-y-8 pt-2">
        {/* 1. Recently Listened Audiobooks */}
        <section aria-label={t('shelf.sectionRecentListen')} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Headphones className="w-4 h-4 text-[var(--accent-text)]" />
              <h2 className="font-serif-editorial text-base sm:text-lg font-bold tracking-tight">
                {t('shelf.sectionRecentListen')}
              </h2>
              {recentlyListened.length > 0 && (
                <span
                  className="text-[11px] px-2 py-0.5 rounded-full font-tabular"
                  style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
                >
                  {recentlyListened.length}
                </span>
              )}
            </div>
            {recentlyListened.length > 0 && (
              <button
                type="button"
                onClick={onViewMoreListening}
                className="inline-flex items-center gap-0.5 text-xs font-medium cursor-pointer hover:underline"
                style={{ color: 'var(--accent-text)' }}
              >
                <span>{t('shelf.viewMore')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {recentlyListened.length === 0 ? (
            <div
              className="rounded-2xl border px-4 py-5 flex items-center justify-between gap-3"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <p className="text-xs sm:text-sm" style={{ color: 'var(--text-muted)' }}>
                {t('shelf.recentListenEmpty')}
              </p>
              <button
                type="button"
                onClick={() => onNavigateTab('discover')}
                className="shrink-0 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              >
                {t('shelf.browsePublic')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {recentlyListened.map((book) => {
                const isCurrent = book.id === activeBookId;
                const chapterTitle =
                  book.chapters[book.progress.chapterIndex]?.title || book.author;
                return (
                  <div
                    key={book.id}
                    className="group rounded-2xl border p-3 flex items-center gap-3 transition-all hover:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: isCurrent
                        ? 'color-mix(in srgb, var(--accent) 45%, var(--border-subtle))'
                        : 'var(--border-subtle)',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => onPlayBook(book.id)}
                      className="shrink-0 cursor-pointer"
                      aria-label={book.title}
                    >
                      <BookCover
                        title={book.title}
                        coverUrl={book.coverUrl}
                        palette={book.coverPalette}
                        size="xs"
                      />
                    </button>
                    <div className="min-w-0 flex-1 space-y-1">
                      <button
                        type="button"
                        onClick={() => onPlayBook(book.id)}
                        className="block w-full text-left font-semibold text-sm truncate group-hover:text-[var(--accent-text)] transition-colors cursor-pointer"
                      >
                        {book.title}
                      </button>
                      <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {chapterTitle}
                      </p>
                      <div className="flex items-center gap-2 pt-0.5">
                        <div
                          role="progressbar"
                          aria-valuenow={book.progress.percent}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={book.title}
                          className="flex-1 h-1 rounded-full overflow-hidden"
                          style={{ backgroundColor: 'var(--bg-subtle)' }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(2, book.progress.percent)}%`,
                              backgroundColor: 'var(--accent)',
                            }}
                          />
                        </div>
                        <span
                          className="text-[10px] font-tabular shrink-0"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {book.progress.percent}%
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onPlayBook(book.id)}
                      aria-label={t('shelf.continueListen')}
                      className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform hover:scale-105"
                      style={{
                        backgroundColor:
                          isCurrent && isBookPlaying ? 'var(--accent)' : 'var(--accent-soft)',
                        color: isCurrent && isBookPlaying ? '#fff' : 'var(--accent)',
                      }}
                    >
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. Music Space Preview */}
        <section aria-label={t('shelf.sectionMusicSpace')} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Music className="w-4 h-4" style={{ color: 'var(--brand-coral)' }} />
              <h2 className="font-serif-editorial text-base sm:text-lg font-bold tracking-tight">
                {t('shelf.sectionMusicSpace')}
              </h2>
              {tracks.length > 0 && (
                <span
                  className="text-[11px] px-2 py-0.5 rounded-full font-tabular"
                  style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
                >
                  {t('music.tracksCount', { n: tracks.length })}
                </span>
              )}
              {sources.length > 0 && (
                <span
                  className="hidden sm:inline-flex text-[11px] px-2 py-0.5 rounded-full font-tabular"
                  style={{
                    backgroundColor: 'var(--brand-coral-soft)',
                    color: 'var(--brand-coral)',
                  }}
                >
                  {sources.length} {t('nav.musicShort')}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('music')}
              className="inline-flex items-center gap-0.5 text-xs font-medium cursor-pointer hover:underline"
              style={{ color: 'var(--accent-text)' }}
            >
              <span>{t('shelf.viewMore')}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {previewTracks.length === 0 ? (
            <div
              className="rounded-2xl border px-4 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--brand-coral-soft)',
                    color: 'var(--brand-coral)',
                  }}
                >
                  <Disc3 className="w-5 h-5" />
                </div>
                <p className="text-xs sm:text-sm" style={{ color: 'var(--text-muted)' }}>
                  {t('shelf.musicSpaceEmpty')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('music')}
                className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer hover:opacity-95 transition-opacity"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('nav.music')}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {previewTracks.map((track) => {
                const isCur = track.id === currentTrackId;
                const fav = isMusicFavorite(track.id);
                return (
                  <div
                    key={track.id}
                    className="group rounded-2xl border p-3 flex items-center gap-3 transition-all hover:border-[var(--brand-coral)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: isCur
                        ? 'color-mix(in srgb, var(--brand-coral) 45%, var(--border-subtle))'
                        : 'var(--border-subtle)',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => (isCur ? togglePlayPause() : playTrack(track, previewTracks))}
                      className="relative shrink-0 cursor-pointer"
                      aria-label={track.title}
                    >
                      {track.coverUrl ? (
                        <img
                          src={track.coverUrl}
                          alt={track.title}
                          className="w-11 h-11 rounded-xl object-cover border"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        />
                      ) : (
                        <div
                          className="w-11 h-11 rounded-xl flex items-center justify-center"
                          style={{
                            backgroundColor: 'var(--brand-coral-soft)',
                            color: 'var(--brand-coral)',
                          }}
                        >
                          <Disc3
                            className={`w-5 h-5 ${isCur && isMusicPlaying ? 'animate-spin' : ''}`}
                          />
                        </div>
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() =>
                          isCur ? togglePlayPause() : playTrack(track, previewTracks)
                        }
                        className="block w-full text-left font-semibold text-sm truncate group-hover:text-[var(--brand-coral)] transition-colors cursor-pointer"
                      >
                        {track.title}
                      </button>
                      <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {track.artist}
                        {track.album ? ` · ${track.album}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-pressed={fav}
                        onClick={() => toggleMusicFavorite(track.id)}
                        aria-label={fav ? t('music.favoriteRemove') : t('music.favoriteAdd')}
                        className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-[var(--bg-elevated)] cursor-pointer"
                        style={{ color: fav ? 'var(--brand-coral)' : 'var(--text-muted)' }}
                      >
                        <Heart className={`w-3.5 h-3.5 ${fav ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          isCur ? togglePlayPause() : playTrack(track, previewTracks)
                        }
                        aria-label={isCur && isMusicPlaying ? t('mini.pause') : t('mini.play')}
                        className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
                        style={{
                          backgroundColor:
                            isCur && isMusicPlaying
                              ? 'var(--brand-coral)'
                              : 'var(--brand-coral-soft)',
                          color: isCur && isMusicPlaying ? '#fff' : 'var(--brand-coral)',
                        }}
                      >
                        {isCur && isMusicPlaying ? (
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. Recently Added */}
        {recentlyAdded.length > 0 && (
          <section aria-label={t('shelf.sectionRecentAdded')} className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[var(--accent-text)]" />
                <h2 className="font-serif-editorial text-base sm:text-lg font-bold tracking-tight">
                  {t('shelf.sectionRecentAdded')}
                </h2>
              </div>
              <button
                type="button"
                onClick={onViewMoreAdded}
                className="inline-flex items-center gap-0.5 text-xs font-medium cursor-pointer hover:underline"
                style={{ color: 'var(--accent-text)' }}
              >
                <span>{t('shelf.viewMore')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {recentlyAdded.map((book) => {
                const readable = hasReadableText(book);
                return (
                  <div
                    key={book.id}
                    className="group rounded-2xl border p-2.5 flex flex-col gap-2 transition-all hover:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => (readable ? onReadBook(book.id) : onPlayBook(book.id))}
                      aria-label={book.title}
                      className="w-full flex justify-center cursor-pointer"
                    >
                      <BookCover
                        title={book.title}
                        author={book.author}
                        coverUrl={book.coverUrl}
                        palette={book.coverPalette}
                        size="sm"
                      />
                    </button>
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => (readable ? onReadBook(book.id) : onPlayBook(book.id))}
                        className="block w-full text-left text-xs font-semibold truncate group-hover:text-[var(--accent-text)] cursor-pointer"
                      >
                        {book.title}
                      </button>
                      <p className="text-[10px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {book.author}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-1 pt-0.5">
                      <span
                        className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {readable ? (
                          <BookOpen className="w-2.5 h-2.5" />
                        ) : (
                          <Sparkles className="w-2.5 h-2.5" />
                        )}
                        <span>{book.chapters.length}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onPlayBook(book.id)}
                        aria-label={`${t('mini.play')} ${book.title}`}
                        className="w-6 h-6 rounded-full flex items-center justify-center cursor-pointer hover:scale-105 transition-transform"
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent-text)',
                        }}
                      >
                        <Play className="w-3 h-3 fill-current ml-0.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    );
  }
);
