import React, { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  ChevronUp,
  Disc3,
  Headphones,
  Heart,
  ListMusic,
  ListOrdered,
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
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { useMusicProgress } from '../context/MusicProgressContext';
import { usePlaybackProgress } from '../context/PlaybackProgressContext';
import { loadDesktopLyricsPrefs, saveDesktopLyricsPrefs } from '../music/desktopLyrics';
import { BookCover } from './BookCover';
import { formatTime } from '../utils/format';

/** Interactive QQ/Kugou-style top progress bar for Music (click anywhere to seek). */
const MusicMiniProgressBar: React.FC<{
  onSeek: (sec: number) => void;
  ariaLabel: string;
}> = ({ onSeek, ariaLabel }) => {
  const { currentTime, duration } = useMusicProgress();
  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * duration);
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
      className="group/prog relative h-[4px] hover:h-[6px] w-full rounded-t-2xl overflow-visible cursor-pointer transition-[height] duration-150"
      style={{ backgroundColor: 'var(--bg-subtle)' }}
    >
      <div
        className="h-full rounded-tl-2xl transition-all duration-200 relative"
        style={{
          width: `${progress}%`,
          backgroundColor: 'var(--brand-coral)',
        }}
      >
        <span
          aria-hidden="true"
          className="opacity-0 group-hover/prog:opacity-100 absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-2.5 h-2.5 rounded-full shadow transition-opacity"
          style={{ backgroundColor: 'var(--brand-coral)' }}
        />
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
      className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 font-tabular"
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

/** Isolated music elapsed/total time leaf. */
const MusicMiniTimeDisplay: React.FC<{ artist: string; album?: string }> = ({ artist, album }) => {
  const { currentTime, duration } = useMusicProgress();
  return (
    <div
      className="text-xs truncate mt-0.5 font-tabular"
      style={{ color: 'var(--text-secondary)' }}
    >
      {artist}
      {album ? (
        <>
          <span className="hidden lg:inline mx-1 opacity-40">·</span>
          <span className="hidden lg:inline opacity-80">{album}</span>
        </>
      ) : null}
      <span className="mx-1.5 opacity-40">·</span>
      {formatTime(currentTime)} / {duration > 0 ? formatTime(duration) : '--:--'}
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
      className="group/prog relative h-[4px] hover:h-[6px] w-full rounded-t-2xl overflow-visible cursor-pointer transition-[height] duration-150"
      style={{ backgroundColor: 'var(--bg-subtle)' }}
    >
      <div
        className="h-full rounded-tl-2xl transition-all duration-200 relative"
        style={{
          width: `${progressRatio}%`,
          background: isPodcast
            ? 'var(--brand-terracotta)'
            : 'linear-gradient(90deg, var(--accent) 0%, var(--brand-coral) 100%)',
        }}
      >
        <span
          aria-hidden="true"
          className="opacity-0 group-hover/prog:opacity-100 absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-2.5 h-2.5 rounded-full shadow transition-opacity"
          style={{ backgroundColor: barColor }}
        />
      </div>
    </div>
  );
};

/** Isolated audiobook/podcast sleep countdown badge. */
const BookMiniSleepBadge: React.FC<{
  sleepType: 'off' | 'minutes' | 'end-of-chapter';
  resolvedLocale: 'zh' | 'en';
}> = ({ sleepType, resolvedLocale }) => {
  const { sleepRemainingSec } = usePlaybackProgress();
  if (sleepType === 'off') return null;
  return (
    <span
      className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 font-tabular"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        color: 'var(--text-secondary)',
      }}
    >
      <Moon className="w-2.5 h-2.5" />
      {sleepType === 'end-of-chapter'
        ? resolvedLocale === 'en'
          ? 'End of Ch.'
          : '本章末停'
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
  resolvedLocale: 'zh' | 'en';
}> = ({ chapterTitle, mode, sentenceCount, resolvedLocale }) => {
  const { currentTime, duration, currentSentenceIndex } = usePlaybackProgress();
  return (
    <div className="text-xs truncate mt-0.5 font-tabular" style={{ color: 'var(--text-secondary)' }}>
      {chapterTitle}
      <span className="mx-1.5 opacity-40">·</span>
      {mode === 'audio'
        ? `${formatTime(currentTime)} / ${duration > 0 ? formatTime(duration) : '--:--'}`
        : sentenceCount > 0
          ? resolvedLocale === 'en'
            ? `Line ${currentSentenceIndex + 1} / ${sentenceCount}`
            : `第 ${currentSentenceIndex + 1} / ${sentenceCount} 句`
          : resolvedLocale === 'en'
            ? 'Ready'
            : '准备就绪'}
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
    playQueue,
    resolvedLocale,
    t,
    togglePlay,
    seekAudio,
    jumpToSentence,
    skipBy,
    prevChapter,
    nextChapter,
    setIsPlayerExpanded,
    toggleFavorite,
    updateSettings,
    toggleFloatingMiniBar,
    setOpenQuickNoteModal,
    showToast,
  } = useEchoShelf();
  const {
    currentTrack: currentMusicTrack,
    isPlaying: isMusicPlaying,
    lastPlayedAt: musicLastPlayedAt,
    queue: musicQueue,
    volume: musicVolume,
    muted: musicMuted,
    repeatMode: musicRepeatMode,
    audioQuality: musicAudioQuality,
    cycleAudioQuality: cycleMusicAudioQuality,
    desktopLyricsOpen,
    toggleDesktopLyrics,
    isFavorite: isMusicFavorite,
    toggleFavorite: toggleMusicFavorite,
    togglePlayPause: toggleMusicPlayPause,
    seekTo: seekMusicTo,
    playNext: playNextMusic,
    playPrev: playPrevMusic,
    setVolume: setMusicVolume,
    toggleMute: toggleMusicMute,
    cycleRepeatMode: cycleMusicRepeatMode,
    openImmersive: openMusicImmersive,
  } = useMusicPlayer();

  // Allow user to switch between Music and Audiobook/Podcast inside the unified bottom bar
  // while automatically prioritizing whichever media starts playing.
  const [manualMode, setManualMode] = useState<'auto' | 'book' | 'music'>('auto');

  useEffect(() => {
    if (isPlaying || isMusicPlaying) {
      setManualMode('auto');
    }
  }, [isPlaying, isMusicPlaying]);

  const isAudioPillar =
    activeTab === 'audiobooks' || activeTab === 'podcasts' || activeTab === 'music';
  const hasBook = Boolean(activeBook && activeChapter);
  const hasMusic = Boolean(currentMusicTrack);
  const canShowBook = hasBook && activeTab !== 'player';
  const canShowMusic = hasMusic && activeTab !== 'player';

  // Idle docked shared player bar when browsing Audiobooks, Podcasts, or Music before any media is loaded
  if (!canShowBook && !canShowMusic) {
    if (!isAudioPillar) return null;
    return (
      <aside
        aria-label={t('mini.unifiedAria')}
        className="fixed bottom-mini-safe echo-mini-offset z-30 rounded-2xl border backdrop-blur-xl transition-all"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 95%, transparent)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        <div
          className="h-[3px] w-full rounded-t-2xl"
          style={{ backgroundColor: 'var(--bg-subtle)' }}
        />
        <div className="px-3 sm:px-4 py-2 flex items-center justify-between gap-3 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
            >
              <Disc3 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold truncate">{t('mini.idleTitle')}</span>
              </div>
              <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {t('mini.idleHint')}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-center gap-1.5 shrink-0 opacity-45">
            <span className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full">
              <SkipBack className="w-4 h-4" />
            </span>
            <span
              className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full text-white"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Play className="w-4 h-4 fill-current ml-0.5" />
            </span>
            <span className="flex items-center justify-center w-8 h-8 rounded-full">
              <SkipForward className="w-4 h-4" />
            </span>
          </div>

          <div className="hidden md:flex items-center justify-end gap-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <Headphones className="w-3 h-3" />
              <span>{t('mini.channelAudiobook')}</span>
            </span>
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full"
              style={{ backgroundColor: 'var(--brand-terracotta-soft)', color: 'var(--brand-terracotta)' }}
            >
              <Rss className="w-3 h-3" />
              <span>{t('mini.channelPodcast')}</span>
            </span>
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full"
              style={{ backgroundColor: 'var(--brand-coral-soft)', color: 'var(--brand-coral)' }}
            >
              <Music className="w-3 h-3" />
              <span>{t('mini.channelMusic')}</span>
            </span>
          </div>
        </div>
      </aside>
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
    const RepeatIcon =
      musicRepeatMode === 'one'
        ? Repeat1
        : musicRepeatMode === 'shuffle'
          ? Shuffle
          : Repeat;

    return (
      <aside
        aria-label={t('mini.unifiedAria')}
        className="fixed bottom-mini-safe echo-mini-offset z-30 rounded-2xl border backdrop-blur-xl transition-all"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 95%, transparent)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        <MusicMiniProgressBar onSeek={seekMusicTo} ariaLabel={t('mini.seekAria')} />

        <div className="px-3 sm:px-4 py-2 flex items-center justify-between gap-2 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-2.5 lg:gap-4">
          {/* Left Zone: Click Cover or Title to Expand Full-Screen Player (QQ/Kugou style) */}
          <button
            type="button"
            onClick={openMusicImmersive}
            onContextMenu={(e) => {
              e.preventDefault();
              setActiveTab('music');
              showToast(
                resolvedLocale === 'en' ? 'Located in Music Space' : '已定位到音乐空间',
                'info'
              );
            }}
            title={
              resolvedLocale === 'en'
                ? `${t('mini.expandModal')} (Right-click to locate in Music)`
                : `${t('mini.expandModal')}（右键定位到音乐空间）`
            }
            aria-label={t('mini.expandModal')}
            className="flex items-center gap-2.5 sm:gap-3 min-w-0 text-left group cursor-pointer"
          >
            <div className="relative shrink-0">
              {currentMusicTrack.coverUrl ? (
                <img
                  src={currentMusicTrack.coverUrl}
                  alt={currentMusicTrack.title}
                  className="w-10 h-10 rounded-xl object-cover border"
                  style={{ borderColor: 'var(--border-subtle)' }}
                />
              ) : (
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center"
                  style={{ backgroundColor: 'var(--brand-coral-soft)', color: 'var(--brand-coral)' }}
                >
                  <Disc3 className={`w-5 h-5 ${isMusicPlaying ? 'animate-spin' : ''}`} />
                </div>
              )}
              {/* QQ/Kugou-style hover expand overlay on cover */}
              <div
                aria-hidden="true"
                className="absolute inset-0 rounded-xl bg-black/50 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
              >
                <ChevronUp className="w-4 h-4" />
              </div>
              {isMusicPlaying && (
                <div
                  className="absolute -bottom-1 -right-1 w-4.5 h-4.5 rounded-full flex items-center justify-center gap-[2px] text-white shadow"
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
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0"
                  style={{
                    backgroundColor: 'var(--brand-coral-soft)',
                    color: 'var(--brand-coral)',
                  }}
                >
                  <Music className="w-2.5 h-2.5" />
                  <span>{t('mini.channelMusic')}</span>
                </span>
                <MusicMiniSleepBadge />
              </div>
              <MusicMiniTimeDisplay
                artist={currentMusicTrack.artist}
                album={currentMusicTrack.album}
              />
            </div>
          </button>

          {/* Center Zone: Primary Music Transport Controls */}
          <div className="flex items-center justify-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={cycleMusicRepeatMode}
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
              onClick={playPrevMusic}
              aria-label={t('music.prevTrack')}
              className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => toggleMusicPlayPause()}
              aria-label={isMusicPlaying ? t('mini.pause') : t('mini.play')}
              className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full text-white shadow-sm hover:scale-105 active:scale-95 transition-transform cursor-pointer"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {isMusicPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={playNextMusic}
              aria-label={t('music.nextTrack')}
              className="flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <SkipForward className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => toggleMusicFavorite(currentMusicTrack.id)}
              aria-label={musicFav ? t('music.favoriteRemove') : t('music.favoriteAdd')}
              className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: musicFav ? 'var(--brand-coral)' : 'var(--text-secondary)' }}
            >
              <Heart className={`w-4 h-4 ${musicFav ? 'fill-current' : ''}`} />
            </button>
          </div>

          {/* Right Zone: Channel Switch + Quality + Volume + Lyrics + Expand */}
          <div className="flex items-center justify-end gap-1 sm:gap-1.5 shrink-0">
            {canSwitchMode && (
              <button
                type="button"
                onClick={() => setManualMode('book')}
                title={isBookPodcast ? t('mini.switchToPodcast') : t('mini.switchToBook')}
                aria-label={isBookPodcast ? t('mini.switchToPodcast') : t('mini.switchToBook')}
                className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-full border text-[11px] font-medium cursor-pointer hover:border-[var(--accent)] hover:text-[var(--accent-text)] transition-colors shrink-0"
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

            {musicQueue.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('music')}
                title={t('music.openMusicView')}
                className="hidden xl:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[11px] font-medium font-tabular hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                style={{ color: 'var(--text-secondary)' }}
              >
                <ListMusic className="w-3.5 h-3.5" />
                <span>{musicQueue.length}</span>
              </button>
            )}

            <div
              onWheel={(e) => {
                e.preventDefault();
                const delta = e.deltaY < 0 ? 0.05 : -0.05;
                const base = musicMuted ? 0 : musicVolume;
                const next = Math.max(0, Math.min(1, Number((base + delta).toFixed(2))));
                if (musicMuted && next > 0) toggleMusicMute();
                setMusicVolume(next);
              }}
              title={
                resolvedLocale === 'en'
                  ? `Volume ${Math.round((musicMuted ? 0 : musicVolume) * 100)}% (Scroll to adjust)`
                  : `音量 ${Math.round((musicMuted ? 0 : musicVolume) * 100)}%（滚轮调节）`
              }
              className="hidden xl:flex items-center gap-1 pl-0.5"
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
                aria-label={resolvedLocale === 'en' ? 'Volume' : '音量'}
                className="w-16 accent-[var(--accent)] cursor-pointer"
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
                  next.locked
                    ? resolvedLocale === 'en'
                      ? 'Desktop lyrics locked'
                      : '桌面歌词已锁定（防误触）'
                    : resolvedLocale === 'en'
                      ? 'Desktop lyrics unlocked'
                      : '桌面歌词已解锁',
                  'info'
                );
              }}
              title={
                resolvedLocale === 'en'
                  ? `${t('lyrics.desktopToggle')} (Right-click to lock/unlock)`
                  : `${t('lyrics.desktopToggle')}（右键快速锁定/解锁）`
              }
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
              onClick={openMusicImmersive}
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
    );
  }

  if (!activeBook || !activeChapter) return null;

  return (
    <aside
      aria-label={t('mini.unifiedAria')}
      className="fixed bottom-mini-safe echo-mini-offset z-30 rounded-2xl border backdrop-blur-xl transition-all"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-surface) 95%, transparent)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--shadow-float)',
      }}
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

      <div className="px-3 sm:px-4 py-2 flex items-center justify-between gap-2 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-2.5 lg:gap-4">
        {/* Left Zone: Click Cover or Title to Expand Full-Screen Overlay (QQ/Kugou style) */}
        <button
          type="button"
          onClick={() => setIsPlayerExpanded(true)}
          onContextMenu={(e) => {
            e.preventDefault();
            setActiveTab(isBookPodcast ? 'podcasts' : 'audiobooks');
            showToast(
              isBookPodcast
                ? resolvedLocale === 'en'
                  ? 'Located in Podcasts'
                  : '已定位到播客空间'
                : resolvedLocale === 'en'
                  ? 'Located in Audiobooks'
                  : '已定位到听书空间',
              'info'
            );
          }}
          title={
            resolvedLocale === 'en'
              ? `${t('mini.expandModal')} (Right-click to locate source)`
              : `${t('mini.expandModal')}（右键定位到所属板块）`
          }
          aria-label={t('mini.expandModal')}
          className="flex items-center gap-2.5 sm:gap-3 min-w-0 text-left group cursor-pointer"
        >
          <div className="relative shrink-0">
            <BookCover
              title={activeBook.title}
              coverUrl={activeBook.coverUrl}
              palette={activeBook.coverPalette}
              size="xs"
            />
            {/* QQ/Kugou-style hover expand overlay on cover */}
            <div
              aria-hidden="true"
              className="absolute inset-0 rounded-lg bg-black/50 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
            >
              <ChevronUp className="w-4 h-4" />
            </div>
            {isPlaying && (
              <div
                className="absolute -bottom-1 -right-1 w-4.5 h-4.5 rounded-full flex items-center justify-center gap-[2px] text-white shadow"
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
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0"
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
              <span
                className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 font-tabular"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  color: 'var(--text-secondary)',
                }}
              >
                {mode === 'audio' ? `${settings.playbackRate}x` : `${settings.ttsRate}x TTS`}
              </span>
              <BookMiniSleepBadge sleepType={sleepTimer.type} resolvedLocale={resolvedLocale} />
            </div>
            <BookMiniTimeDisplay
              chapterTitle={activeChapter.title}
              mode={mode}
              sentenceCount={sentences.length}
              resolvedLocale={resolvedLocale}
            />
          </div>
        </button>

        {/* Center Zone: Primary Audiobook / Podcast Transport Controls */}
        <div className="flex items-center justify-center gap-1 sm:gap-1.5 shrink-0">
          {activeBook.chapters.length > 1 && (
            <button
              type="button"
              onClick={prevChapter}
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
            onClick={() => skipBy(-settings.skipBackSec)}
            title={mode === 'audio' ? `快退 ${settings.skipBackSec} 秒` : '上一句'}
            aria-label={mode === 'audio' ? `快退 ${settings.skipBackSec} 秒` : '上一句'}
            className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? t('mini.pause') : t('mini.play')}
            className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full text-white shadow-sm hover:scale-105 active:scale-95 transition-transform cursor-pointer"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => skipBy(settings.skipForwardSec)}
            title={mode === 'audio' ? `快进 ${settings.skipForwardSec} 秒` : '下一句'}
            aria-label={mode === 'audio' ? `快进 ${settings.skipForwardSec} 秒` : '下一句'}
            className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <RotateCw className="w-4 h-4" />
          </button>

          {activeBook.chapters.length > 1 && (
            <button
              type="button"
              onClick={nextChapter}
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

        {/* Right Zone: Channel Switch + Volume + Queue + Note + MiniBar + Expand */}
        <div className="flex items-center justify-end gap-1 shrink-0">
          {canSwitchMode && (
            <button
              type="button"
              onClick={() => setManualMode('music')}
              title={t('mini.switchToMusic')}
              aria-label={t('mini.switchToMusic')}
              className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-full border text-[11px] font-medium cursor-pointer hover:border-[var(--brand-coral)] hover:text-[var(--brand-coral)] transition-colors shrink-0 mr-0.5"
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
            title={
              resolvedLocale === 'en'
                ? `Volume ${Math.round(settings.volume * 100)}% (Scroll to adjust)`
                : `音量 ${Math.round(settings.volume * 100)}%（滚轮调节）`
            }
            className="hidden xl:flex items-center gap-1 pl-0.5"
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
              className="w-16 accent-[var(--accent)] cursor-pointer"
            />
          </div>

          {playQueue.length > 0 && (
            <button
              type="button"
              onClick={() => setIsPlayerExpanded(true)}
              title={t('mini.openQueue')}
              className="hidden xl:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[11px] font-medium font-tabular hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors shrink-0"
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
            className="hidden xl:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <PictureInPicture2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setIsPlayerExpanded(true)}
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
  );
});
