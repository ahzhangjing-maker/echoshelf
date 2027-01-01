import type React from 'react';
import { ChevronsDown, Gauge, LocateFixed, Moon, Pause, Play } from 'lucide-react';
import { usePlaybackProgress } from '../../context/PlaybackProgressContext';
import type { I18nKey } from '../../i18n';
import type { ReaderThemeTokens } from '../../reader/readerPrefs';
import { formatTime } from '../../utils/format';

const ReaderSleepCountdown: React.FC = () => {
  const { sleepRemainingSec } = usePlaybackProgress();
  if (sleepRemainingSec === null || sleepRemainingSec <= 0) return null;
  return <span>{formatTime(sleepRemainingSec)}</span>;
};

export interface ReaderBottomBarProps {
  viewMode: 'scroll' | 'paged';
  pageIndex: number;
  pageCount: number;
  chapterPct: number;
  bookPct: number;
  remainingMinLabel?: string;
  isThisBookSpeaking: boolean;
  isThisBookPlaying: boolean;
  autoFollow: boolean;
  ttsRate: number;
  sleepTimerType: 'off' | 'minutes' | 'end-of-chapter';
  tokens: ReaderThemeTokens;
  onScrub: (val: number) => void;
  onToggleAutoFollow: () => void;
  autoScrollLevel?: 0 | 1 | 2 | 3;
  onCycleAutoScroll?: () => void;
  onCycleSpeed: () => void;
  onCycleSleepTimer: () => void;
  onToggleListen: () => void;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
}

export const ReaderBottomBar: React.FC<ReaderBottomBarProps> = ({
  viewMode,
  pageIndex,
  pageCount,
  chapterPct,
  bookPct,
  remainingMinLabel,
  isThisBookSpeaking,
  isThisBookPlaying,
  autoFollow,
  ttsRate,
  sleepTimerType,
  tokens,
  onScrub,
  onToggleAutoFollow,
  autoScrollLevel = 0,
  onCycleAutoScroll,
  onCycleSpeed,
  onCycleSleepTimer,
  onToggleListen,
  t,
}) => {
  return (
    <footer
      className="px-3 sm:px-6 pt-2 pb-safe border-t flex flex-col gap-1.5 text-xs shrink-0 backdrop-blur-xl min-w-0 max-w-full"
      style={{
        backgroundColor: `color-mix(in srgb, ${tokens.surface} 88%, transparent)`,
        borderColor: tokens.border,
      }}
    >
      {/* Mobile / Compact Tablet Touch Chapter Progress Scrubber */}
      <div className="flex md:hidden items-center gap-2.5 w-full">
        <span className="text-[11px] font-tabular shrink-0" style={{ color: tokens.muted }}>
          {viewMode === 'paged' && pageCount > 0
            ? `${pageIndex + 1}/${pageCount}`
            : `${chapterPct}%`}
        </span>
        <input
          type="range"
          min={0}
          max={viewMode === 'paged' ? Math.max(0, pageCount - 1) : 100}
          value={viewMode === 'paged' ? pageIndex : chapterPct}
          aria-label={t('reader.progressScrubberAria')}
          onChange={(e) => onScrub(Number(e.target.value))}
          className="flex-1 echo-reader-slider"
        />
        <span className="text-[11px] font-tabular shrink-0" style={{ color: tokens.muted }}>
          {t('reader.bookProgress', { pct: bookPct })}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 sm:gap-3 min-w-0 w-full">
        <div
          className="flex items-center gap-2.5 sm:gap-3 font-tabular min-w-0 flex-1"
          style={{ color: tokens.muted }}
        >
          {viewMode === 'paged' && pageCount > 0 ? (
            <span className="shrink-0">
              {t('reader.pageCounter', { current: pageIndex + 1, total: pageCount })}
            </span>
          ) : (
            <span className="shrink-0">{t('reader.chapterProgress', { pct: chapterPct })}</span>
          )}
          <input
            type="range"
            min={0}
            max={viewMode === 'paged' ? Math.max(0, pageCount - 1) : 100}
            value={viewMode === 'paged' ? pageIndex : chapterPct}
            aria-label={t('reader.progressScrubberAria')}
            onChange={(e) => onScrub(Number(e.target.value))}
            className="hidden md:block w-28 lg:w-44 echo-reader-slider"
          />
          <span className="hidden sm:inline shrink-0">·</span>
          <span className="hidden sm:inline shrink-0">
            {t('reader.bookProgress', { pct: bookPct })}
          </span>
          {remainingMinLabel && (
            <>
              <span className="hidden lg:inline shrink-0">·</span>
              <span className="hidden lg:inline shrink-0">{remainingMinLabel}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {isThisBookSpeaking && (
            <button
              type="button"
              onClick={onToggleAutoFollow}
              aria-pressed={autoFollow}
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-medium cursor-pointer border transition-colors"
              style={
                autoFollow
                  ? {
                      backgroundColor: tokens.accentSoft,
                      borderColor: 'var(--accent)',
                      color: 'var(--accent-text)',
                    }
                  : {
                      backgroundColor: tokens.bg,
                      borderColor: tokens.border,
                      color: tokens.muted,
                    }
              }
            >
              <LocateFixed className="w-3 h-3" />
              <span>{autoFollow ? t('reader.autoFollowOn') : t('reader.autoFollowOff')}</span>
            </button>
          )}

          {viewMode === 'scroll' && onCycleAutoScroll && (
            <button
              type="button"
              onClick={onCycleAutoScroll}
              title={t('reader.autoScrollTitle')}
              aria-label={t('reader.autoScrollTitle')}
              aria-pressed={autoScrollLevel > 0}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-medium cursor-pointer border transition-colors"
              style={
                autoScrollLevel > 0
                  ? {
                      backgroundColor: tokens.accentSoft,
                      borderColor: 'var(--accent)',
                      color: 'var(--accent-text)',
                    }
                  : {
                      backgroundColor: tokens.bg,
                      borderColor: tokens.border,
                      color: tokens.muted,
                    }
              }
            >
              <ChevronsDown className={`w-3 h-3 ${autoScrollLevel > 0 ? 'animate-bounce' : ''}`} />
              <span>
                {autoScrollLevel === 1
                  ? t('reader.autoScrollSlow')
                  : autoScrollLevel === 2
                    ? t('reader.autoScrollMed')
                    : autoScrollLevel === 3
                      ? t('reader.autoScrollFast')
                      : t('reader.autoScrollOff')}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onCycleSpeed}
            title={t('reader.speedTitle')}
            aria-label={t('reader.speedTitle')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-mono font-medium cursor-pointer border transition-colors"
            style={{
              backgroundColor: tokens.bg,
              borderColor: tokens.border,
              color: tokens.text,
            }}
          >
            <Gauge className="w-3 h-3" style={{ color: tokens.muted }} />
            <span>{(ttsRate || 1).toFixed(2).replace(/\.00$/, '')}x</span>
          </button>

          <button
            type="button"
            onClick={onCycleSleepTimer}
            title={t('reader.sleepTitle')}
            aria-label={t('reader.sleepTitle')}
            aria-pressed={sleepTimerType !== 'off'}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-mono font-medium cursor-pointer border transition-colors"
            style={
              sleepTimerType !== 'off'
                ? {
                    backgroundColor: tokens.accentSoft,
                    borderColor: 'var(--accent)',
                    color: 'var(--accent-text)',
                  }
                : {
                    backgroundColor: tokens.bg,
                    borderColor: tokens.border,
                    color: tokens.muted,
                  }
            }
          >
            <Moon className="w-3 h-3" />
            {sleepTimerType !== 'off' && <ReaderSleepCountdown />}
          </button>

          <button
            type="button"
            onClick={onToggleListen}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors"
            style={
              isThisBookPlaying
                ? { backgroundColor: 'var(--brand-coral)', color: '#fff' }
                : { backgroundColor: 'var(--accent)', color: '#fff' }
            }
          >
            {isThisBookPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5 fill-current" />
                <span>{t('reader.pauseListen')}</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{t('reader.listenHere')}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </footer>
  );
};
