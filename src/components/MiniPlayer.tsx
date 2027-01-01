import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  ChevronUp,
  Disc3,
  Headphones,
  Heart,
  ListMusic,
  ListOrdered,
  Loader2,
  Maximize2,
  Moon,
  Music,
  Pause,
  PictureInPicture2,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Rss,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useModalEscape } from '../hooks/useModalEscape';
import { useHorizontalSwipeTrack } from '../hooks/useHorizontalSwipeTrack';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { useMusicProgress } from '../context/MusicProgressContext';
import { usePlaybackProgress } from '../context/PlaybackProgressContext';
import { loadDesktopLyricsPrefs, saveDesktopLyricsPrefs } from '../music/desktopLyrics';
import { findActiveLrcIndex, parseLrc } from '../music/musicSources';
import { triggerHaptic } from '../utils/haptics';
import { captureSharedExpandOrigin } from '../utils/sharedExpandRect';
import { BookCover } from './BookCover';
import { formatTime } from '../utils/format';

/** Interactive QQ/Kugou-style top progress bar for Music (click anywhere to seek). */
const MusicMiniProgressBar: React.FC<{
  onSeek: (sec: number) => void;
  ariaLabel: string;
}> = ({ onSeek, ariaLabel }) => {
  const { currentTime, duration } = useMusicProgress();
  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const [hoverInfo, setHoverInfo] = useState<{ pct: number; sec: number } | null>(null);

  const calcRatio = (clientX: number, el: HTMLDivElement) => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    onSeek(calcRatio(e.clientX, e.currentTarget) * duration);
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(currentTime)}
      onClick={handleClick}
      onPointerMove={(e) => {
        if (duration <= 0) return;
        const ratio = calcRatio(e.clientX, e.currentTarget);
        setHoverInfo({ pct: ratio * 100, sec: ratio * duration });
      }}
      onPointerLeave={() => setHoverInfo(null)}
      onKeyDown={(e) => {
        if (duration <= 0) return;
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          onSeek(Math.min(duration, currentTime + 5));
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onSeek(Math.max(0, currentTime - 5));
        }
      }}
      className="group/prog relative pt-0 pb-2.5 -mb-2.5 w-full cursor-pointer touch-none z-20"
    >
      <div
        className="relative h-[3.5px] group-hover/prog:h-[7px] w-full transition-[height] duration-150"
        style={{ backgroundColor: 'color-mix(in srgb, var(--border-strong) 55%, transparent)' }}
      >
        {hoverInfo && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-7 z-30 -translate-x-1/2 px-2 py-0.5 rounded-md text-[10px] font-semibold font-tabular shadow-md whitespace-nowrap"
            style={{
              left: `${Math.max(8, Math.min(92, hoverInfo.pct))}%`,
              backgroundColor: 'var(--text-primary)',
              color: 'var(--bg-app)',
            }}
          >
            {formatTime(hoverInfo.sec)}
          </div>
        )}
        <div
          className="h-full transition-all duration-200 relative"
          style={{
            width: `${progress}%`,
            backgroundColor: 'var(--brand-coral)',
          }}
        >
          <span
            aria-hidden="true"
            className="opacity-0 group-hover/prog:opacity-100 absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-3.5 h-3.5 rounded-full shadow-md ring-2 ring-[var(--bg-surface)] transition-opacity"
            style={{ backgroundColor: 'var(--brand-coral)' }}
          />
        </div>
      </div>
    </div>
  );
};

/** Isolated music sleep countdown badge. */
const MusicMiniSleepBadge: React.FC = () => {
  const { sleepRemainingSec } = useMusicProgress();
  if (sleepRemainingSec === null) return null;
  return (
    <span
      className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium shrink-0 font-tabular"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        color: 'var(--text-secondary)',
      }}
    >
      <Moon className="w-2.5 h-2.5" />
      <span>{formatTime(sleepRemainingSec)}</span>
    </span>
  );
};

/** Isolated music sleep button so active timer highlights without re-rendering MiniPlayer each second. */
const MusicMiniSleepButton: React.FC<{
  onClick: () => void;
  title: string;
  className: string;
  iconClassName: string;
}> = ({ onClick, title, className, iconClassName }) => {
  const { sleepRemainingSec } = useMusicProgress();
  const active = sleepRemainingSec !== null;
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={className}
      style={{ color: active ? 'var(--brand-coral)' : 'var(--text-secondary)' }}
    >
      <Moon className={iconClassName} />
    </button>
  );
};

/** Isolated music subtitle with live synced lyric line (falls back to artist · album) + elapsed time. */
const MusicMiniSubtitle: React.FC<{
  artist: string;
  album?: string;
  lrcContent?: string;
  lyricsOffsetSec: number;
}> = ({ artist, album, lrcContent, lyricsOffsetSec }) => {
  const { currentTime, duration } = useMusicProgress();
  const lrcLines = useMemo(() => (lrcContent ? parseLrc(lrcContent) : []), [lrcContent]);
  const activeIdx = lrcLines.length > 0 ? findActiveLrcIndex(lrcLines, currentTime + lyricsOffsetSec) : -1;
  const activeLyric = activeIdx >= 0 ? lrcLines[activeIdx]?.text : '';

  return (
    <div
      className="flex items-center gap-1.5 text-xs truncate mt-0.5 font-tabular"
      style={{ color: 'var(--text-secondary)' }}
    >
      {activeLyric ? (
        <span className="truncate font-medium" style={{ color: 'var(--accent-text)' }}>
          ♪ {activeLyric}
        </span>
      ) : (
        <span className="truncate">
          {artist}
          {album ? (
            <>
              <span className="hidden lg:inline mx-1 opacity-40">·</span>
              <span className="hidden lg:inline opacity-80">{album}</span>
            </>
          ) : null}
        </span>
      )}
      <span className="opacity-35 shrink-0">·</span>
      <span className="shrink-0 text-[11px]" style={{ color: 'var(--text-muted)' }}>
        {formatTime(currentTime)} / {duration > 0 ? formatTime(duration) : '--:--'}
      </span>
    </div>
  );
};

/** Interactive QQ/Kugou-style top progress bar for Audiobooks & Podcasts. */
const BookMiniProgressBar: React.FC<{
  mode: 'audio' | 'tts';
  sentenceCount: number;
  isPodcast: boolean;
  onSeekAudio: (sec: number) => void;
  onJumpSentence: (idx: number, autoPlay?: boolean) => void;
  ariaLabel: string;
}> = ({ mode, sentenceCount, isPodcast, onSeekAudio, onJumpSentence, ariaLabel }) => {
  const { currentTime, duration, currentSentenceIndex } = usePlaybackProgress();
  const progressRatio =
    mode === 'audio'
      ? duration > 0
        ? Math.min(100, (currentTime / duration) * 100)
        : 0
      : sentenceCount > 0
        ? Math.min(100, ((currentSentenceIndex + 1) / sentenceCount) * 100)
        : 0;

  const barColor = isPodcast ? 'var(--brand-terracotta)' : 'var(--accent)';

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    if (mode === 'audio' && duration > 0) {
      onSeekAudio(ratio * duration);
    } else if (mode === 'tts' && sentenceCount > 0) {
      const targetIdx = Math.min(sentenceCount - 1, Math.floor(ratio * sentenceCount));
      onJumpSentence(targetIdx, true);
    }
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={mode === 'audio' ? Math.round(duration) : Math.max(0, sentenceCount - 1)}
      aria-valuenow={mode === 'audio' ? Math.round(currentTime) : currentSentenceIndex}
      onClick={handleClick}
      onKeyDown={(e) => {
        if (mode === 'audio' && duration > 0) {
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            onSeekAudio(Math.min(duration, currentTime + 10));
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onSeekAudio(Math.max(0, currentTime - 10));
          }
        }
      }}
      className="group/prog relative pt-0 pb-2.5 -mb-2.5 w-full cursor-pointer touch-none z-20"
    >
      <div
        className="relative h-[3.5px] group-hover/prog:h-[6px] w-full overflow-hidden transition-[height] duration-150"
        style={{ backgroundColor: 'color-mix(in srgb, var(--border-strong) 55%, transparent)' }}
      >
        <div
          className="h-full transition-all duration-200 relative"
          style={{
            width: `${progressRatio}%`,
            backgroundColor: barColor,
          }}
        >
          <span
            aria-hidden="true"
            className="opacity-0 group-hover/prog:opacity-100 absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-3 h-3 rounded-full shadow-md ring-2 ring-[var(--bg-surface)] transition-opacity"
            style={{ backgroundColor: barColor }}
          />
        </div>
      </div>
    </div>
  );
};

/** Isolated audiobook/podcast sleep countdown badge. */
const BookMiniSleepBadge: React.FC<{
  sleepType: 'off' | 'minutes' | 'end-of-chapter';
  endOfChapterLabel: string;
}> = ({ sleepType, endOfChapterLabel }) => {
  const { sleepRemainingSec } = usePlaybackProgress();
  if (sleepType === 'off') return null;
  return (
    <span
      className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium shrink-0 font-tabular"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        color: 'var(--text-secondary)',
      }}
    >
      <Moon className="w-2.5 h-2.5" />
      {sleepType === 'end-of-chapter'
        ? endOfChapterLabel
        : sleepRemainingSec !== null
          ? formatTime(sleepRemainingSec)
          : ''}
    </span>
  );
};

/** Isolated audiobook/podcast chapter + elapsed time / sentence leaf. */
const BookMiniTimeDisplay: React.FC<{
  chapterTitle: string;
  mode: 'audio' | 'tts';
  sentenceCount: number;
  formatLineLabel: (current: number, total: number) => string;
  readyLabel: string;
}> = ({ chapterTitle, mode, sentenceCount, formatLineLabel, readyLabel }) => {
  const { currentTime, duration, currentSentenceIndex } = usePlaybackProgress();
  return (
    <div
      className="flex items-center gap-1.5 text-xs truncate mt-0.5 font-tabular"
      style={{ color: 'var(--text-secondary)' }}
    >
      <span className="truncate">{chapterTitle}</span>
      <span className="opacity-35 shrink-0">·</span>
      <span className="shrink-0 text-[11px]" style={{ color: 'var(--text-muted)' }}>
        {mode === 'audio'
          ? `${formatTime(currentTime)} / ${duration > 0 ? formatTime(duration) : '--:--'}`
          : sentenceCount > 0
            ? formatLineLabel(currentSentenceIndex + 1, sentenceCount)
            : readyLabel}
      </span>
    </div>
  );
};

export const MiniPlayer: React.FC = React.memo(() => {
  const {
    activeTab,
    setActiveTab,
    activeBook,
    activeChapter,
    mode,
    isPlaying,
    sentences,
    sleepTimer,
    settings,
    effectivePlaybackRate,
    effectiveTtsRate,
    setBookPlaybackRate,
    playQueue,
    t,
    togglePlay,
    seekAudio,
    jumpToSentence,
    skipBy,
    prevChapter,
    nextChapter,
    setIsPlayerExpanded,
    setSleepTimer,
    toggleFavorite,
    updateSettings,
    toggleFloatingMiniBar,
    setOpenQuickNoteModal,
    showToast,
  } = useEchoShelf();
  const {
    currentTrack: currentMusicTrack,
    currentTrackId: currentMusicTrackId,
    resolvingTrackId: resolvingMusicTrackId,
    switchingSourceId: switchingMusicSourceId,
    isPlaying: isMusicPlaying,
    lastPlayedAt: musicLastPlayedAt,
    queue: musicQueue,
    volume: musicVolume,
    muted: musicMuted,
    repeatMode: musicRepeatMode,
    audioQuality: musicAudioQuality,
    lyricsOffsetSec: musicLyricsOffsetSec,
    cycleAudioQuality: cycleMusicAudioQuality,
    desktopLyricsOpen,
    toggleDesktopLyrics,
    isFavorite: isMusicFavorite,
    toggleFavorite: toggleMusicFavorite,
    togglePlayPause: toggleMusicPlayPause,
    playTrack: playMusicTrack,
    removeFromQueue: removeMusicFromQueue,
    seekTo: seekMusicTo,
    playNext: playNextMusic,
    playPrev: playPrevMusic,
    setVolume: setMusicVolume,
    toggleMute: toggleMusicMute,
    cycleRepeatMode: cycleMusicRepeatMode,
    cycleSleepTimer: cycleMusicSleepTimer,
    openImmersive: openMusicImmersive,
  } = useMusicPlayer();

  // Allow user to switch between Music and Audiobook/Podcast inside the unified bottom bar
  // while automatically prioritizing whichever media starts playing.
  const [manualMode, setManualMode] = useState<'auto' | 'book' | 'music'>('auto');
  const [showMusicQueue, setShowMusicQueue] = useState(false);
  const queuePopoverRef = useRef<HTMLDivElement | null>(null);

  const musicSwipe = useHorizontalSwipeTrack({
    enabled: Boolean(currentMusicTrack),
    onPrev: playPrevMusic,
    onNext: playNextMusic,
  });

  const bookSwipe = useHorizontalSwipeTrack({
    enabled: Boolean(activeBook && activeBook.chapters.length > 1),
    onPrev: prevChapter,
    onNext: nextChapter,
  });

  useEffect(() => {
    if (isPlaying || isMusicPlaying) {
      setManualMode('auto');
    }
  }, [isPlaying, isMusicPlaying]);

  useModalEscape(showMusicQueue, () => setShowMusicQueue(false));

  useEffect(() => {
    if (!showMusicQueue) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        queuePopoverRef.current &&
        !queuePopoverRef.current.contains(e.target as Node)
      ) {
        setShowMusicQueue(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [showMusicQueue]);

  const isAudioPillar =
    activeTab === 'audiobooks' || activeTab === 'podcasts' || activeTab === 'music';
  const hasBook = Boolean(activeBook && activeChapter);
  const hasMusic = Boolean(currentMusicTrack);
  const canShowBook = hasBook && activeTab !== 'player';
  const canShowMusic = hasMusic && activeTab !== 'player';

  const dockStyle: React.CSSProperties = {
    backgroundColor: 'color-mix(in srgb, var(--bg-surface) 95%, transparent)',
    borderColor: 'color-mix(in srgb, var(--border-strong) 84%, transparent)',
    boxShadow: 'var(--shadow-float), inset 0 1px 0 rgba(255, 255, 255, 0.14)',
  };

  // Idle docked shared player bar when browsing Audiobooks, Podcasts, or Music before any media is loaded
  if (!canShowBook && !canShowMusic) {
    if (!isAudioPillar) return null;
    return (
      <>
        <div aria-hidden="true" className="pointer-events-none fixed z-[19] echo-mini-scrim" />
        <aside
          aria-label={t('mini.unifiedAria')}
          className="fixed bottom-mini-safe echo-mini-offset z-30 rounded-2xl border backdrop-blur-2xl overflow-hidden transition-all"
          style={dockStyle}
        >
        <div
          className="h-[3.5px] w-full"
          style={{ backgroundColor: 'color-mix(in srgb, var(--border-strong) 45%, transparent)' }}
        />
        <div className="h-[58px] px-3 sm:px-5 flex items-center justify-between gap-2.5 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              <Disc3 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{t('mini.idleTitle')}</div>
              <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {t('mini.idleHint')}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-center gap-2 shrink-0 opacity-45">
            <span className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full">
              <SkipBack className="w-4 h-4" />
            </span>
            <span
              className="flex items-center justify-center w-10 h-10 rounded-full text-white shadow-sm"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Play className="w-4 h-4 fill-current ml-0.5" />
            </span>
            <span className="flex items-center justify-center w-8 h-8 rounded-full">
              <SkipForward className="w-4 h-4" />
            </span>
          </div>

          <div className="hidden md:flex items-center justify-end gap-1.5 text-[11px]">
            <span
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <Headphones className="w-3 h-3" />
              <span>{t('mini.channelAudiobook')}</span>
            </span>
            <span
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium"
              style={{
                backgroundColor: 'var(--brand-terracotta-soft)',
                color: 'var(--brand-terracotta)',
              }}
            >
              <Rss className="w-3 h-3" />
              <span>{t('mini.channelPodcast')}</span>
            </span>
            <span
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium"
              style={{ backgroundColor: 'var(--brand-coral-soft)', color: 'var(--brand-coral)' }}
            >
              <Music className="w-3 h-3" />
              <span>{t('mini.channelMusic')}</span>
            </span>
          </div>
        </div>
      </aside>
      </>
    );
  }

  let activeSurface: 'book' | 'music';
  if (manualMode === 'music' && canShowMusic) {
    activeSurface = 'music';
  } else if (manualMode === 'book' && canShowBook) {
    activeSurface = 'book';
  } else if (isMusicPlaying && canShowMusic) {
    activeSurface = 'music';
  } else if (isPlaying && canShowBook) {
    activeSurface = 'book';
  } else if (canShowMusic && canShowBook) {
    const bookTs = activeBook?.lastPlayedAt ?? activeBook?.addedAt ?? 0;
    activeSurface = musicLastPlayedAt > bookTs ? 'music' : 'book';
  } else {
    activeSurface = canShowMusic ? 'music' : 'book';
  }

  const canSwitchMode = canShowBook && canShowMusic;
  const isBookPodcast = activeBook?.sourceKind === 'rss';

  if (activeSurface === 'music' && currentMusicTrack) {
    const musicFav = isMusicFavorite(currentMusicTrack.id);
    const isMusicResolving =
      resolvingMusicTrackId === currentMusicTrack.id || Boolean(switchingMusicSourceId);
    const RepeatIcon =
      musicRepeatMode === 'one'
        ? Repeat1
        : musicRepeatMode === 'shuffle'
          ? Shuffle
          : Repeat;

    return (
      <>
        <div aria-hidden="true" className="pointer-events-none fixed z-[19] echo-mini-scrim" />
        <aside
          aria-label={t('mini.unifiedAria')}
          className="fixed bottom-mini-safe echo-mini-offset z-30"
        >
          {/* QQ/Kugou-style Floating Music Queue Popover (outside overflow-hidden card so it never clips) */}
          {showMusicQueue && (
            <div
              ref={queuePopoverRef}
              role="dialog"
              aria-label={t('music.queueTitle')}
              className="absolute bottom-[calc(100%+10px)] right-0 w-80 sm:w-96 max-w-[calc(100vw-1.5rem)] rounded-2xl border backdrop-blur-2xl p-3.5 space-y-2.5 z-40 animate-toast-in"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--bg-surface) 97%, transparent)',
                borderColor: 'var(--border-strong)',
                boxShadow: 'var(--shadow-float)',
              }}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <ListMusic className="w-3.5 h-3.5" style={{ color: 'var(--brand-coral)' }} />
                  <span>
                    {t('music.queueTitle')} ({musicQueue.length})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMusicQueue(false)}
                  aria-label={t('shelf.cancel')}
                  className="p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
            </div>
            {musicQueue.length === 0 ? (
              <p className="text-xs py-4 text-center" style={{ color: 'var(--text-muted)' }}>
                {t('music.queueEmpty')}
              </p>
            ) : (
              <div
                className="max-h-64 overflow-y-auto divide-y"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                {musicQueue.map((qTrack, qIdx) => {
                  const isCur = qTrack.id === currentMusicTrackId;
                  return (
                    <div
                      key={qTrack.id}
                      className="flex items-center justify-between gap-2 py-2 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => playMusicTrack(qTrack, musicQueue)}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer hover:opacity-80"
                      >
                        <span
                          className="w-5 text-center font-tabular shrink-0 font-semibold"
                          style={{ color: isCur ? 'var(--brand-coral)' : 'var(--text-muted)' }}
                        >
                          {isCur ? '▶' : qIdx + 1}
                        </span>
                        <span
                          className="truncate font-medium"
                          style={{ color: isCur ? 'var(--accent-text)' : 'var(--text-primary)' }}
                        >
                          {qTrack.title}
                        </span>
                        <span className="truncate shrink-0" style={{ color: 'var(--text-muted)' }}>
                          · {qTrack.artist}
                        </span>
                      </button>
                      {!isCur && (
                        <button
                          type="button"
                          onClick={() => removeMusicFromQueue(qTrack.id)}
                          title={t('music.removeFromQueue')}
                          aria-label={t('music.removeFromQueue')}
                          className="p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div
          className="rounded-2xl border backdrop-blur-2xl overflow-hidden transition-all"
          style={dockStyle}
        >
          <MusicMiniProgressBar onSeek={seekMusicTo} ariaLabel={t('mini.seekAria')} />

          <div className="h-[56px] sm:h-[60px] md:h-[58px] px-2.5 sm:px-5 flex items-center justify-between gap-2 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-3 lg:gap-4">
          {/* Left Zone: Click Cover or Title/Lyrics to Expand Full-Screen Player; Swipe Left/Right to Switch Track */}
          <button
            type="button"
            {...musicSwipe.handlers}
            onClick={(e) => {
              if (musicSwipe.consumeSuppressClick()) return;
              triggerHaptic('light');
              captureSharedExpandOrigin(e.currentTarget);
              setShowMusicQueue(false);
              openMusicImmersive();
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              setActiveTab('music');
              showToast(t('mini.locatedMusic'), 'info');
            }}
            title={t('mini.expandMusicHint')}
            aria-label={t('mini.expandModal')}
            style={musicSwipe.swipeTransformStyle}
            className="flex items-center gap-3 min-w-0 text-left group cursor-pointer touch-pan-y select-none"
          >
            <div className="relative shrink-0">
              {isMusicPlaying && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-1 rounded-2xl blur-md opacity-45"
                  style={{ backgroundColor: 'var(--brand-coral)' }}
                />
              )}
              {currentMusicTrack.coverUrl ? (
                <img
                  src={currentMusicTrack.coverUrl}
                  alt={currentMusicTrack.title}
                  className="relative z-10 w-10 h-10 rounded-xl object-cover border shadow-xs transition-transform duration-200 group-hover:scale-[1.03]"
                  style={{ borderColor: 'var(--border-subtle)' }}
                />
              ) : (
                <div
                  className="relative z-10 w-10 h-10 rounded-xl flex items-center justify-center shadow-xs transition-transform duration-200 group-hover:scale-[1.03]"
                  style={{ backgroundColor: 'var(--brand-coral-soft)', color: 'var(--brand-coral)' }}
                >
                  <Disc3 className={`w-5 h-5 ${isMusicPlaying ? 'animate-spin' : ''}`} />
                </div>
              )}
              {/* QQ/Kugou-style hover expand overlay on cover */}
              <div
                aria-hidden="true"
                className="absolute inset-0 z-20 rounded-xl bg-black/55 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
              >
                <ChevronUp className="w-4 h-4" />
              </div>
              {isMusicPlaying && (
                <div
                  className="absolute -bottom-1 -right-1 z-20 w-4.5 h-4.5 rounded-full flex items-center justify-center gap-[2px] text-white shadow"
                  style={{ backgroundColor: 'var(--brand-coral)' }}
                >
                  <span className="w-[2px] h-2 bg-white rounded-full animate-eq-1" />
                  <span className="w-[2px] h-2 bg-white rounded-full animate-eq-2" />
                  <span className="w-[2px] h-2 bg-white rounded-full animate-eq-3" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-sm truncate group-hover:text-[var(--accent-text)] transition-colors">
                  {currentMusicTrack.title}
                </span>
                <span
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                  style={{
                    backgroundColor: 'var(--brand-coral-soft)',
                    color: 'var(--brand-coral)',
                  }}
                >
                  <Music className="w-2.5 h-2.5" />
                  <span>{t('mini.channelMusic')}</span>
                </span>
                {currentMusicTrack.sourceName && (
                  <span
                    className="hidden lg:inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-medium max-w-[110px] truncate shrink-0"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent-text)',
                    }}
                  >
                    {currentMusicTrack.sourceName}
                  </span>
                )}
                <MusicMiniSleepBadge />
              </div>
              <MusicMiniSubtitle
                artist={currentMusicTrack.artist}
                album={currentMusicTrack.album}
                lrcContent={currentMusicTrack.lrcContent}
                lyricsOffsetSec={musicLyricsOffsetSec}
              />
            </div>
          </button>

          {/* Center Zone: Primary Music Transport Controls (mobile: Play/Pause + Next only, >=44px hit targets) */}
          <div className="flex items-center justify-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                cycleMusicRepeatMode();
              }}
              title={t('music.repeatMode')}
              aria-label={t('music.repeatMode')}
              className="hidden md:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{
                color:
                  musicRepeatMode === 'list' ? 'var(--text-secondary)' : 'var(--accent-text)',
              }}
            >
              <RepeatIcon className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                playPrevMusic();
              }}
              aria-label={t('music.prevTrack')}
              className="hidden md:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                toggleMusicPlayPause();
              }}
              aria-label={isMusicPlaying ? t('mini.pause') : t('mini.play')}
              className="flex items-center justify-center w-11 h-11 md:w-10 md:h-10 rounded-full text-white hover:scale-105 active:scale-95 transition-transform cursor-pointer"
              style={{
                backgroundColor: 'var(--brand-coral)',
                boxShadow: '0 4px 14px color-mix(in srgb, var(--brand-coral) 34%, transparent)',
              }}
            >
              {isMusicResolving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isMusicPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                playNextMusic();
              }}
              aria-label={t('music.nextTrack')}
              className="flex items-center justify-center w-10 h-10 md:w-9 md:h-9 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <SkipForward className="w-4 h-4" />
            </button>

            {/* Mobile-only compact Sleep + Queue + Channel Switch */}
            <MusicMiniSleepButton
              onClick={() => {
                triggerHaptic('selection');
                cycleMusicSleepTimer();
              }}
              title={t('reader.sleepTitle')}
              className="flex md:hidden items-center justify-center w-9 h-9 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              iconClassName="w-4 h-4"
            />
            <button
              type="button"
              onClick={() => setShowMusicQueue((v) => !v)}
              aria-label={t('music.queueTitle')}
              aria-expanded={showMusicQueue}
              className="flex md:hidden items-center justify-center w-9 h-9 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: showMusicQueue ? 'var(--accent-text)' : 'var(--text-secondary)' }}
            >
              <ListMusic className="w-4 h-4" />
            </button>
            {canSwitchMode && (
              <button
                type="button"
                onClick={() => {
                  setShowMusicQueue(false);
                  setManualMode('book');
                }}
                title={isBookPodcast ? t('mini.switchToPodcast') : t('mini.switchToBook')}
                aria-label={isBookPodcast ? t('mini.switchToPodcast') : t('mini.switchToBook')}
                className="flex md:hidden items-center justify-center w-9 h-9 rounded-full border cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {isBookPodcast ? <Rss className="w-3.5 h-3.5" /> : <Headphones className="w-3.5 h-3.5" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                triggerHaptic(musicFav ? 'light' : 'success');
                toggleMusicFavorite(currentMusicTrack.id);
              }}
              aria-label={musicFav ? t('music.favoriteRemove') : t('music.favoriteAdd')}
              className="hidden md:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: musicFav ? 'var(--brand-coral)' : 'var(--text-secondary)' }}
            >
              <Heart className={`w-4 h-4 ${musicFav ? 'fill-current' : ''}`} />
            </button>
          </div>

          {/* Right Zone: Desktop-only Channel Switch + Sleep + Quality + Queue Popover + Volume + Lyrics + Expand */}
          <div className="hidden md:flex items-center justify-end gap-1 sm:gap-1.5 shrink-0">
            {canSwitchMode && (
              <button
                type="button"
                onClick={() => {
                  setShowMusicQueue(false);
                  setManualMode('book');
                }}
                title={isBookPodcast ? t('mini.switchToPodcast') : t('mini.switchToBook')}
                aria-label={isBookPodcast ? t('mini.switchToPodcast') : t('mini.switchToBook')}
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer hover:border-[var(--accent)] hover:text-[var(--accent-text)] transition-colors shrink-0"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {isBookPodcast ? (
                  <Rss className="w-3 h-3" />
                ) : (
                  <Headphones className="w-3 h-3" />
                )}
                <span>{isBookPodcast ? t('mini.switchToPodcast') : t('mini.switchToBook')}</span>
              </button>
            )}

            <MusicMiniSleepButton
              onClick={() => {
                triggerHaptic('selection');
                cycleMusicSleepTimer();
              }}
              title={t('reader.sleepTitle')}
              className="flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              iconClassName="w-3.5 h-3.5"
            />

            <button
              type="button"
              onClick={cycleMusicAudioQuality}
              title={t('music.qualityTitle')}
              aria-label={t('music.qualityTitle')}
              className="hidden md:inline-flex items-center justify-center px-2 py-0.5 rounded-full border text-[10px] font-semibold font-tabular cursor-pointer hover:border-[var(--accent)] transition-colors shrink-0"
              style={
                musicAudioQuality === 'lossless'
                  ? {
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent)',
                      color: 'var(--accent-text)',
                    }
                  : {
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              {musicAudioQuality === 'lossless'
                ? t('music.qualityShortLossless')
                : musicAudioQuality === 'high'
                  ? t('music.qualityShortHigh')
                  : t('music.qualityShortStandard')}
            </button>

            <button
              type="button"
              onClick={() => setShowMusicQueue((v) => !v)}
              title={t('music.queueTitle')}
              aria-label={t('music.queueTitle')}
              aria-expanded={showMusicQueue}
              className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium font-tabular hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
              style={
                showMusicQueue
                  ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }
                  : { color: 'var(--text-secondary)' }
              }
            >
              <ListMusic className="w-3.5 h-3.5" />
              <span>{musicQueue.length}</span>
            </button>

            <div
              onWheel={(e) => {
                e.preventDefault();
                const delta = e.deltaY < 0 ? 0.05 : -0.05;
                const base = musicMuted ? 0 : musicVolume;
                const next = Math.max(0, Math.min(1, Number((base + delta).toFixed(2))));
                if (musicMuted && next > 0) toggleMusicMute();
                setMusicVolume(next);
              }}
              title={t('mini.volumeWheelHint', {
                pct: Math.round((musicMuted ? 0 : musicVolume) * 100),
              })}
              className="hidden lg:flex items-center gap-1 pl-0.5"
            >
              <button
                type="button"
                onClick={toggleMusicMute}
                title={t('music.muteToggle')}
                aria-label={t('music.muteToggle')}
                className="flex items-center justify-center w-7 h-7 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                {musicMuted || musicVolume === 0 ? (
                  <VolumeX className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={musicMuted ? 0 : musicVolume}
                onChange={(e) => setMusicVolume(Number(e.target.value))}
                aria-label={t('player.volumeAria')}
                className="w-16 echo-slider cursor-pointer"
              />
            </div>

            <button
              type="button"
              onClick={() => void toggleDesktopLyrics()}
              onContextMenu={(e) => {
                e.preventDefault();
                const current = loadDesktopLyricsPrefs();
                const next = { ...current, locked: !current.locked };
                saveDesktopLyricsPrefs(next);
                showToast(
                  next.locked ? t('mini.lyricsLockedToast') : t('mini.lyricsUnlockedToast'),
                  'info'
                );
              }}
              title={t('mini.desktopLyricsHint')}
              aria-label={t('lyrics.desktopToggle')}
              className="flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={
                desktopLyricsOpen
                  ? {
                      backgroundColor: 'var(--brand-coral-soft)',
                      color: 'var(--brand-coral)',
                    }
                  : { color: 'var(--text-secondary)' }
              }
            >
              {t('lyrics.shortBadge')}
            </button>

            <button
              type="button"
              onClick={(e) => {
                captureSharedExpandOrigin(e.currentTarget);
                openMusicImmersive();
              }}
              title={t('mini.expandModal')}
              aria-label={t('mini.expandModal')}
              className="flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>
        </div>
      </aside>
      </>
    );
  }

  if (!activeBook || !activeChapter) return null;

  return (
    <>
      <div aria-hidden="true" className="pointer-events-none fixed z-[19] echo-mini-scrim" />
      <aside
        aria-label={t('mini.unifiedAria')}
        className="fixed bottom-mini-safe echo-mini-offset z-30 rounded-2xl border backdrop-blur-2xl overflow-hidden transition-all"
        style={dockStyle}
      >
      {/* Interactive Top Progress Bar */}
      <BookMiniProgressBar
        mode={mode}
        sentenceCount={sentences.length}
        isPodcast={isBookPodcast}
        onSeekAudio={seekAudio}
        onJumpSentence={jumpToSentence}
        ariaLabel={t('mini.seekAria')}
      />

      <div className="h-[56px] sm:h-[60px] md:h-[58px] px-2.5 sm:px-5 flex items-center justify-between gap-2 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-3 lg:gap-4">
        {/* Left Zone: Click Cover or Title to Expand Full-Screen Overlay; Swipe Left/Right to Switch Chapter */}
        <button
          type="button"
          {...bookSwipe.handlers}
          onClick={(e) => {
            if (bookSwipe.consumeSuppressClick()) return;
            triggerHaptic('light');
            captureSharedExpandOrigin(e.currentTarget);
            setIsPlayerExpanded(true);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            setActiveTab(isBookPodcast ? 'podcasts' : 'audiobooks');
            showToast(
              isBookPodcast ? t('mini.locatedPodcasts') : t('mini.locatedAudiobooks'),
              'info'
            );
          }}
          title={t('mini.expandSourceHint')}
          aria-label={t('mini.expandModal')}
          style={bookSwipe.swipeTransformStyle}
          className="flex items-center gap-3 min-w-0 text-left group cursor-pointer touch-pan-y select-none"
        >
          <div className="relative shrink-0">
            {isPlaying && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-1 rounded-2xl blur-md opacity-40"
                style={{
                  backgroundColor: isBookPodcast ? 'var(--brand-terracotta)' : 'var(--accent)',
                }}
              />
            )}
            <div className="relative z-10 transition-transform duration-200 group-hover:scale-[1.03]">
              <BookCover
                title={activeBook.title}
                coverUrl={activeBook.coverUrl}
                palette={activeBook.coverPalette}
                size="xs"
              />
            </div>
            {/* QQ/Kugou-style hover expand overlay on cover */}
            <div
              aria-hidden="true"
              className="absolute inset-0 z-20 rounded-lg bg-black/55 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
            >
              <ChevronUp className="w-4 h-4" />
            </div>
            {isPlaying && (
              <div
                className="absolute -bottom-1 -right-1 z-20 w-4.5 h-4.5 rounded-full flex items-center justify-center gap-[2px] text-white shadow"
                style={{
                  backgroundColor: isBookPodcast ? 'var(--brand-terracotta)' : 'var(--accent)',
                }}
              >
                <span className="w-[2px] h-2 bg-white rounded-full animate-eq-1" />
                <span className="w-[2px] h-2 bg-white rounded-full animate-eq-2" />
                <span className="w-[2px] h-2 bg-white rounded-full animate-eq-3" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-sm truncate group-hover:text-[var(--accent-text)] transition-colors">
                {activeBook.title}
              </span>
              <span
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                style={
                  isBookPodcast
                    ? {
                        backgroundColor: 'var(--brand-terracotta-soft)',
                        color: 'var(--brand-terracotta)',
                      }
                    : {
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent-text)',
                      }
                }
              >
                {isBookPodcast ? (
                  <Rss className="w-2.5 h-2.5" />
                ) : (
                  <Headphones className="w-2.5 h-2.5" />
                )}
                <span>
                  {isBookPodcast ? t('mini.channelPodcast') : t('mini.channelAudiobook')}
                </span>
              </span>
              <BookMiniSleepBadge
                sleepType={sleepTimer.type}
                endOfChapterLabel={t('mini.endOfChapterShort')}
              />
            </div>
            <BookMiniTimeDisplay
              chapterTitle={activeChapter.title}
              mode={mode}
              sentenceCount={sentences.length}
              formatLineLabel={(current, total) => t('player.lineOf', { current, total })}
              readyLabel={t('mini.readyChapter')}
            />
          </div>
        </button>

        {/* Center Zone: Primary Audiobook / Podcast Transport Controls */}
        <div className="flex items-center justify-center gap-1.5 sm:gap-2 shrink-0">
          {activeBook.chapters.length > 1 && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                prevChapter();
              }}
              title={t('player.prevChapter')}
              aria-label={t('player.prevChapter')}
              className="hidden lg:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              skipBy(-settings.skipBackSec);
            }}
            title={
              mode === 'audio'
                ? t('player.rewindSec', { sec: settings.skipBackSec })
                : t('player.prevSentence')
            }
            aria-label={
              mode === 'audio'
                ? t('player.rewindSec', { sec: settings.skipBackSec })
                : t('player.prevSentence')
            }
            className="hidden md:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              togglePlay();
            }}
            aria-label={isPlaying ? t('mini.pause') : t('mini.play')}
            className="flex items-center justify-center w-11 h-11 md:w-10 md:h-10 rounded-full text-white hover:scale-105 active:scale-95 transition-transform cursor-pointer"
            style={{
              backgroundColor: isBookPodcast ? 'var(--brand-terracotta)' : 'var(--accent)',
              boxShadow: isBookPodcast
                ? '0 4px 14px color-mix(in srgb, var(--brand-terracotta) 36%, transparent)'
                : '0 4px 14px color-mix(in srgb, var(--accent) 34%, transparent)',
            }}
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              skipBy(settings.skipForwardSec);
            }}
            title={
              mode === 'audio'
                ? t('player.forwardSec', { sec: settings.skipForwardSec })
                : t('player.nextSentence')
            }
            aria-label={
              mode === 'audio'
                ? t('player.forwardSec', { sec: settings.skipForwardSec })
                : t('player.nextSentence')
            }
            className="flex items-center justify-center w-10 h-10 md:w-9 md:h-9 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <RotateCw className="w-4 h-4" />
          </button>

          {/* Mobile-only compact Sleep Timer + Channel Switch */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              const presets: (number | null)[] = [15, 30, 45, 60, null];
              const cur = sleepTimer.type === 'minutes' ? sleepTimer.totalMinutes : null;
              const next = presets[(presets.indexOf(cur) + 1) % presets.length];
              if (next === null) {
                setSleepTimer({ type: 'off' });
              } else {
                setSleepTimer({
                  type: 'minutes',
                  totalMinutes: next,
                  endsAt: Date.now() + next * 60_000,
                });
              }
            }}
            title={t('reader.sleepTitle')}
            aria-label={t('reader.sleepTitle')}
            className="flex md:hidden items-center justify-center w-9 h-9 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: sleepTimer.type !== 'off' ? 'var(--accent-text)' : 'var(--text-secondary)' }}
          >
            <Moon className="w-4 h-4" />
          </button>
          {canSwitchMode && (
            <button
              type="button"
              onClick={() => setManualMode('music')}
              title={t('mini.switchToMusic')}
              aria-label={t('mini.switchToMusic')}
              className="flex md:hidden items-center justify-center w-9 h-9 rounded-full border cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--brand-coral)',
              }}
            >
              <Disc3 className="w-3.5 h-3.5" />
            </button>
          )}

          {activeBook.chapters.length > 1 && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                nextChapter();
              }}
              title={t('player.nextChapter')}
              aria-label={t('player.nextChapter')}
              className="hidden lg:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => toggleFavorite(activeBook.id)}
            aria-label={activeBook.isFavorite ? t('player.favRemove') : t('player.favAdd')}
            className="hidden md:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: activeBook.isFavorite ? 'var(--brand-coral)' : 'var(--text-secondary)' }}
          >
            <Heart className={`w-4 h-4 ${activeBook.isFavorite ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Right Zone: Desktop-only Speed + Channel Switch + Volume + Queue + Note + MiniBar + Expand */}
        <div className="hidden md:flex items-center justify-end gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              const presets = [0.75, 1.0, 1.25, 1.5, 2.0];
              const cur =
                mode === 'audio'
                  ? (effectivePlaybackRate ?? settings.playbackRate)
                  : (effectiveTtsRate ?? settings.ttsRate);
              const next = presets.find((p) => p > cur + 0.01) ?? presets[0];
              if (activeBook && setBookPlaybackRate) {
                setBookPlaybackRate(
                  activeBook.id,
                  mode === 'audio' ? { playbackRate: next } : { ttsRate: next }
                );
              } else {
                updateSettings(mode === 'audio' ? { playbackRate: next } : { ttsRate: next });
              }
            }}
            title={mode === 'tts' ? `${t('reader.speedTitle')} (TTS)` : t('reader.speedTitle')}
            aria-label={t('reader.speedTitle')}
            className="hidden sm:inline-flex items-center px-2 py-1 rounded-full border text-[11px] font-mono font-medium cursor-pointer hover:border-[var(--accent)] hover:text-[var(--accent-text)] transition-colors shrink-0"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            {mode === 'audio'
              ? `${effectivePlaybackRate ?? settings.playbackRate}x`
              : `${effectiveTtsRate ?? settings.ttsRate}x TTS`}
          </button>

          {canSwitchMode && (
            <button
              type="button"
              onClick={() => setManualMode('music')}
              title={t('mini.switchToMusic')}
              aria-label={t('mini.switchToMusic')}
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer hover:border-[var(--brand-coral)] hover:text-[var(--brand-coral)] transition-colors shrink-0 mr-0.5"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <Disc3 className="w-3 h-3" />
              <span>{t('mini.switchToMusic')}</span>
            </button>
          )}

          <div
            onWheel={(e) => {
              e.preventDefault();
              const delta = e.deltaY < 0 ? 0.05 : -0.05;
              const next = Math.max(0, Math.min(1, Number((settings.volume + delta).toFixed(2))));
              updateSettings({ volume: next });
            }}
            title={t('mini.volumeWheelHint', {
              pct: Math.round(settings.volume * 100),
            })}
            className="hidden lg:flex items-center gap-1 pl-0.5"
          >
            <button
              type="button"
              onClick={() => updateSettings({ volume: settings.volume > 0 ? 0 : 0.9 })}
              aria-label={t('player.muteAria')}
              className="flex items-center justify-center w-7 h-7 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              {settings.volume === 0 ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.volume}
              onChange={(e) => updateSettings({ volume: Number(e.target.value) })}
              aria-label={t('player.volumeAria')}
              className="w-16 echo-slider cursor-pointer"
            />
          </div>

          {playQueue.length > 0 && (
            <button
              type="button"
              onClick={(e) => {
            captureSharedExpandOrigin(e.currentTarget);
            setIsPlayerExpanded(true);
          }}
              title={t('mini.openQueue')}
              className="hidden lg:inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium font-tabular hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors shrink-0"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ListOrdered className="w-3 h-3" />
              <span>{playQueue.length}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setOpenQuickNoteModal(true)}
            title={t('player.addNote')}
            aria-label={t('player.addNote')}
            className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <BookmarkPlus className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void toggleFloatingMiniBar()}
            title={t('player.miniBar')}
            aria-label={t('player.miniBar')}
            className="hidden lg:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <PictureInPicture2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={(e) => {
            captureSharedExpandOrigin(e.currentTarget);
            setIsPlayerExpanded(true);
          }}
            title={t('mini.expandModal')}
            aria-label={t('mini.expandModal')}
            className="flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>
      </aside>
    </>
  );
});
