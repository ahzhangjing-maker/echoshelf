import { Gauge, HardDrive, Headphones, Pause, Play } from 'lucide-react';
import React from 'react';
import type { I18nKey } from '../../i18n';
import type { Book } from '../../types/book';
import type { BookListeningMetrics } from '../../utils/audioPlaybackHelpers';
import { formatTime } from '../../utils/format';
import { triggerHaptic } from '../../utils/haptics';
import { BookCover } from '../BookCover';

export interface AudiobookContinueHeroProps {
  book: Book;
  metrics: BookListeningMetrics;
  isCurrentlyPlaying: boolean;
  displayRate: number;
  onToggleOrPlay: () => void;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
}

export const AudiobookContinueHero: React.FC<AudiobookContinueHeroProps> = React.memo(
  ({ book, metrics, isCurrentlyPlaying, displayRate, onToggleOrPlay, t }) => {
    return (
      <section
        aria-label={t('audiobooks.heroContinue')}
        className="relative overflow-hidden rounded-3xl border p-3.5 sm:p-6 transition-colors min-w-0 max-w-full"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          backgroundImage: `radial-gradient(ellipse 60% 80% at 10% 20%, ${book.coverPalette[0]}14, transparent 70%)`,
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-3.5 sm:gap-5">
          <div className="flex flex-row items-start sm:items-center gap-3.5 sm:gap-5 min-w-0 flex-1">
            <div className="shrink-0 w-20 sm:w-auto">
              <div className="sm:hidden">
                <BookCover
                  title={book.title}
                  author={book.author}
                  coverUrl={book.coverUrl}
                  palette={book.coverPalette}
                  size="sm"
                />
              </div>
              <div className="hidden sm:block">
                <BookCover
                  title={book.title}
                  author={book.author}
                  coverUrl={book.coverUrl}
                  palette={book.coverPalette}
                  size="md"
                />
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[11px]">
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-text)',
                  }}
                >
                  <Headphones className="w-3 h-3" />
                  <span>
                    {isCurrentlyPlaying
                      ? t('audiobooks.heroNowPlaying')
                      : t('audiobooks.heroContinue')}
                  </span>
                </span>
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium font-tabular"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Gauge className="w-3 h-3" />
                  <span>{t('audiobooks.heroSpeedBadge', { rate: displayRate })}</span>
                </span>
                {metrics.remoteChaptersCount > 0 && (
                  <span
                    className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium font-tabular"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color:
                        metrics.cachedChaptersCount > 0 ? 'var(--accent-text)' : 'var(--text-muted)',
                    }}
                  >
                    <HardDrive className="w-3 h-3" />
                    <span>
                      {t('audiobooks.offlineSummary', {
                        cached: metrics.cachedChaptersCount,
                        total: metrics.remoteChaptersCount,
                      })}
                    </span>
                  </span>
                )}
              </div>

              <div className="space-y-0.5 min-w-0">
                <h3 className="font-serif-editorial text-base sm:text-xl font-bold truncate">
                  {book.title}
                </h3>
                <p className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                  {book.narrator && book.narrator !== book.author
                    ? `${book.author} · ${book.narrator}`
                    : book.author}
                </p>
                {metrics.currentChapterTitle && (
                  <p className="text-xs truncate pt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {t('audiobooks.heroChapterMeta', {
                      current: metrics.currentChapterIndex + 1,
                      total: book.chapters.length,
                      title: metrics.currentChapterTitle,
                    })}
                  </p>
                )}
              </div>

              <div className="space-y-1 pt-0.5 max-w-xl">
                <div
                  role="progressbar"
                  aria-valuenow={Math.round(metrics.percent)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={book.title}
                  className="h-1.5 w-full rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-elevated)' }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(metrics.percent, metrics.listenedSec > 0 ? 2 : 0)}%`,
                      backgroundColor: 'var(--accent)',
                    }}
                  />
                </div>
                <div
                  className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-tabular"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span>
                    {metrics.totalSec > 0
                      ? t('audiobooks.heroListened', { time: formatTime(metrics.listenedSec) })
                      : `${metrics.percent}%`}
                  </span>
                  <div className="flex items-center gap-2">
                    {metrics.totalSec > 0 && (
                      <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {t('audiobooks.heroRemaining', { time: formatTime(metrics.remainingSec) })}
                      </span>
                    )}
                    <span>{metrics.percent}%</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="shrink-0 w-full sm:w-auto flex sm:flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                onToggleOrPlay();
              }}
              className="echo-btn-primary w-full sm:w-auto justify-center !px-5 !h-9 sm:!h-10 shadow-sm"
            >
              {isCurrentlyPlaying ? (
                <>
                  <Pause className="w-4 h-4 fill-current" />
                  <span>{t('audiobooks.heroPauseBtn')}</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>{t('audiobooks.heroContinueBtn')}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>
    );
  }
);
