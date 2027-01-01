import type React from 'react';
import { useMemo } from 'react';
import { BookOpen, Headphones, Music, Play, Rss } from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { hasReadableText } from '../reader/readerPrefs';
import type { Book } from '../types/book';
import { BookCover } from './BookCover';

interface ResumeCardItem {
  key: 'reading' | 'audiobook' | 'podcast' | 'music';
  labelKey:
    | 'resume.typeReading'
    | 'resume.typeAudiobook'
    | 'resume.typePodcast'
    | 'resume.typeMusic';
  title: string;
  subtitle: string;
  accentBg: string;
  accentColor: string;
  icon: React.ComponentType<{ className?: string }>;
  book?: Book;
  coverUrl?: string;
  onResume: () => void;
}

/**
 * Compact cross-pillar "Continue Reading / Listening" strip surfacing the most recent
 * Reading book, Audiobook, Podcast episode, and Music track in one responsive row.
 */
export const CrossPillarResumeStrip: React.FC = () => {
  const { books, playBook, openBookReader, setActiveTab, t } = useEchoShelf();
  const { currentTrack, playTrack, openImmersive } = useMusicPlayer();

  const items = useMemo<ResumeCardItem[]>(() => {
    const out: ResumeCardItem[] = [];
    const byRecent = (
      a: { lastPlayedAt?: number; addedAt: number },
      b: { lastPlayedAt?: number; addedAt: number }
    ) => (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt);

    const recentReading = books
      .filter((b) => hasReadableText(b) && b.sourceKind !== 'rss')
      .sort(byRecent)[0];
    if (recentReading) {
      out.push({
        key: 'reading',
        labelKey: 'resume.typeReading',
        title: recentReading.title,
        subtitle: `${recentReading.progress.percent}% · ${recentReading.author}`,
        accentBg: 'var(--accent-soft)',
        accentColor: 'var(--accent-text)',
        icon: BookOpen,
        book: recentReading,
        onResume: () => openBookReader(recentReading.id),
      });
    }

    const recentAudiobook = books
      .filter((b) => !hasReadableText(b) && b.sourceKind !== 'rss')
      .sort(byRecent)[0];
    if (recentAudiobook) {
      out.push({
        key: 'audiobook',
        labelKey: 'resume.typeAudiobook',
        title: recentAudiobook.title,
        subtitle: `${recentAudiobook.progress.percent}% · ${
          recentAudiobook.chapters[recentAudiobook.progress.chapterIndex]?.title ||
          recentAudiobook.author
        }`,
        accentBg: 'var(--accent-soft)',
        accentColor: 'var(--accent-text)',
        icon: Headphones,
        book: recentAudiobook,
        onResume: () => playBook(recentAudiobook.id, { autoPlay: true, expandPlayer: true }),
      });
    }

    const recentPodcast = books.filter((b) => b.sourceKind === 'rss').sort(byRecent)[0];
    if (recentPodcast) {
      out.push({
        key: 'podcast',
        labelKey: 'resume.typePodcast',
        title: recentPodcast.title,
        subtitle:
          recentPodcast.chapters[recentPodcast.progress.chapterIndex]?.title ||
          recentPodcast.author,
        accentBg: 'var(--brand-terracotta-soft)',
        accentColor: 'var(--brand-terracotta)',
        icon: Rss,
        book: recentPodcast,
        onResume: () => playBook(recentPodcast.id, { autoPlay: true, expandPlayer: true }),
      });
    }

    if (currentTrack) {
      out.push({
        key: 'music',
        labelKey: 'resume.typeMusic',
        title: currentTrack.title,
        subtitle: currentTrack.artist,
        accentBg: 'var(--brand-coral-soft)',
        accentColor: 'var(--brand-coral)',
        icon: Music,
        coverUrl: currentTrack.coverUrl,
        onResume: () => {
          playTrack(currentTrack);
          setActiveTab('music');
          openImmersive();
        },
      });
    }

    return out;
  }, [books, currentTrack, openBookReader, openImmersive, playBook, playTrack, setActiveTab]);

  if (items.length === 0) return null;

  const gridClass =
    items.length === 1
      ? 'grid-cols-1 max-w-xl'
      : items.length === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : items.length === 3
          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';

  return (
    <section aria-label={t('resume.stripTitle')} className="space-y-2 min-w-0 max-w-full">
      <div className="flex items-center justify-between gap-2">
        <h2
          className="text-xs font-semibold tracking-wide uppercase"
          style={{ color: 'var(--text-muted)' }}
        >
          {t('resume.stripTitle')}
        </h2>
      </div>
      <div className={`grid ${gridClass} gap-2.5 min-w-0 max-w-full`}>
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={item.onResume}
              className="group flex items-center gap-2.5 p-2.5 sm:p-3 rounded-2xl border text-left cursor-pointer hover:border-[var(--accent)] transition-colors min-w-0 max-w-full overflow-hidden"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {item.book ? (
                <div className="shrink-0">
                  <BookCover
                    title={item.book.title}
                    coverUrl={item.book.coverUrl}
                    palette={item.book.coverPalette}
                    size="xs"
                  />
                </div>
              ) : item.coverUrl ? (
                <img
                  src={item.coverUrl}
                  alt={item.title}
                  className="w-10 h-10 rounded-xl object-cover border shrink-0"
                  style={{ borderColor: 'var(--border-subtle)' }}
                />
              ) : (
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: item.accentBg, color: item.accentColor }}
                >
                  <Icon className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.accentBg, color: item.accentColor }}
                  >
                    <Icon className="w-2.5 h-2.5" />
                    <span>{t(item.labelKey)}</span>
                  </span>
                  <span className="text-xs font-semibold truncate">{item.title}</span>
                </div>
                <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {item.subtitle}
                </p>
              </div>
              <span
                className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 opacity-75 group-hover:opacity-100 transition-opacity"
                style={{ backgroundColor: item.accentBg, color: item.accentColor }}
                aria-hidden="true"
              >
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
