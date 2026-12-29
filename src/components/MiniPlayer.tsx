import React from 'react';
import {
  BookmarkPlus,
  BookOpen,
  Disc3,
  Heart,
  ListOrdered,
  Maximize2,
  Moon,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { useMusicProgress } from '../context/MusicProgressContext';
import { usePlaybackProgress } from '../context/PlaybackProgressContext';
import { hasReadableText } from '../reader/readerLight';
import { BookCover } from './BookCover';
import { formatTime } from '../utils/format';

/** Isolated 4-10Hz music progress bar leaf so MiniPlayer shell never re-renders on timeupdate. */
const MusicMiniProgressBar: React.FC = () => {
  const { currentTime, duration } = useMusicProgress();
  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  return (
    <div
      className="h-1 w-full rounded-t-2xl overflow-hidden"
      style={{ backgroundColor: 'var(--bg-subtle)' }}
    >
      <div
        className="h-full transition-all duration-300"
        style={{
          width: `${progress}%`,
          backgroundColor: 'var(--brand-coral)',
        }}
      />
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
const MusicMiniTimeDisplay: React.FC<{ artist: string }> = ({ artist }) => {
  const { currentTime, duration } = useMusicProgress();
  return (
    <div
      className="text-xs truncate mt-0.5 font-tabular"
      style={{ color: 'var(--text-secondary)' }}
    >
      {artist}
      <span className="mx-1.5 opacity-40">·</span>
      {formatTime(currentTime)} / {duration > 0 ? formatTime(duration) : '--:--'}
    </div>
  );
};

/** Isolated 4-10Hz audiobook/TTS progress bar leaf so MiniPlayer shell never re-renders on ticks. */
const BookMiniProgressBar: React.FC<{ mode: 'audio' | 'tts'; sentenceCount: number }> = ({
  mode,
  sentenceCount,
}) => {
  const { currentTime, duration, currentSentenceIndex } = usePlaybackProgress();
  const progressRatio =
    mode === 'audio'
      ? duration > 0
        ? Math.min(100, (currentTime / duration) * 100)
        : 0
      : sentenceCount > 0
        ? Math.min(100, ((currentSentenceIndex + 1) / sentenceCount) * 100)
        : 0;

  return (
    <div
      className="h-1 w-full rounded-t-2xl overflow-hidden"
      style={{ backgroundColor: 'var(--bg-subtle)' }}
    >
      <div
        className="h-full transition-all duration-300"
        style={{
          width: `${progressRatio}%`,
          background: 'linear-gradient(90deg, var(--accent) 0%, var(--brand-coral) 100%)',
        }}
      />
    </div>
  );
};

/** Isolated audiobook sleep countdown badge. */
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

/** Isolated audiobook/TTS chapter + elapsed time / sentence leaf. */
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
        ? `${formatTime(currentTime)} / ${formatTime(duration)}`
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
    skipBy,
    openImmersivePlayer,
    openBookReader,
    toggleFloatingMiniBar,
    setOpenQuickNoteModal,
  } = useEchoShelf();
  const {
    currentTrack: currentMusicTrack,
    isPlaying: isMusicPlaying,
    isFavorite: isMusicFavorite,
    toggleFavorite: toggleMusicFavorite,
    togglePlayPause: toggleMusicPlayPause,
    playNext: playNextMusic,
    playPrev: playPrevMusic,
    openImmersive: openMusicImmersive,
  } = useMusicPlayer();

  // Persistent Global Music MiniPlayer when music is active/playing outside the Music view
  const showMusicMini =
    Boolean(currentMusicTrack) &&
    activeTab !== 'music' &&
    (isMusicPlaying || !activeBook || activeTab === 'player');

  if (showMusicMini && currentMusicTrack) {
    const musicFav = isMusicFavorite(currentMusicTrack.id);

    return (
      <aside
        aria-label={t('music.miniPlayerAria')}
        className="fixed bottom-mini-safe left-3 right-3 md:left-64 md:right-6 z-30 rounded-2xl border backdrop-blur-xl transition-all"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 94%, transparent)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        <MusicMiniProgressBar />

        <div className="px-3 sm:px-4 py-2 flex items-center gap-3">
          <button
            type="button"
            onClick={openMusicImmersive}
            title={t('music.immersiveOpen')}
            aria-label={t('music.immersiveOpen')}
            className="relative shrink-0 cursor-pointer hover:scale-105 transition-transform"
          >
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
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <Disc3 className={`w-5 h-5 ${isMusicPlaying ? 'animate-spin' : ''}`} />
              </div>
            )}
            {isMusicPlaying && (
              <div
                className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center gap-[2px] text-white shadow"
                style={{ backgroundColor: 'var(--brand-coral)' }}
              >
                <span className="w-[2px] h-2.5 bg-white rounded-full animate-eq-1" />
                <span className="w-[2px] h-2.5 bg-white rounded-full animate-eq-2" />
                <span className="w-[2px] h-2.5 bg-white rounded-full animate-eq-3" />
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('music')}
            title={t('music.openMusicView')}
            className="flex items-center gap-3 min-w-0 flex-1 text-left group cursor-pointer"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm truncate group-hover:text-[var(--accent)] transition-colors">
                  {currentMusicTrack.title}
                </span>
                <span
                  className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0"
                  style={{
                    backgroundColor: 'var(--brand-coral-soft)',
                    color: 'var(--brand-coral)',
                  }}
                >
                  {t('nav.musicShort')}
                </span>
                <MusicMiniSleepBadge />
              </div>
              <MusicMiniTimeDisplay artist={currentMusicTrack.artist} />
            </div>
          </button>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => toggleMusicFavorite(currentMusicTrack.id)}
              aria-label={musicFav ? t('music.favoriteRemove') : t('music.favoriteAdd')}
              className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: musicFav ? 'var(--brand-coral)' : 'var(--text-secondary)' }}
            >
              <Heart className={`w-4 h-4 ${musicFav ? 'fill-current' : ''}`} />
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
              onClick={openMusicImmersive}
              title={t('music.immersiveOpen')}
              aria-label={t('music.immersiveOpen')}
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

  // Hide audiobook mini player when already inside the dedicated standalone immersive player page
  if (!activeBook || !activeChapter || activeTab === 'player') return null;

  return (
    <aside
      aria-label="全局播放控制条"
      className="fixed bottom-mini-safe left-3 right-3 md:left-64 md:right-6 z-30 rounded-2xl border backdrop-blur-xl transition-all"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-surface) 94%, transparent)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--shadow-float)',
      }}
    >
      {/* Top hairline progress */}
      <BookMiniProgressBar mode={mode} sentenceCount={sentences.length} />

      <div className="px-3 sm:px-4 py-2 flex items-center gap-3">
        {/* Clickable Book Info -> Open Standalone Immersive Player */}
        <button
          type="button"
          onClick={openImmersivePlayer}
          className="flex items-center gap-3 min-w-0 flex-1 text-left group cursor-pointer"
        >
          <div className="relative">
            <BookCover
              title={activeBook.title}
              coverUrl={activeBook.coverUrl}
              palette={activeBook.coverPalette}
              size="xs"
            />
            {isPlaying && (
              <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center gap-[2px] bg-[var(--accent)] text-white shadow">
                <span className="w-[2px] h-2.5 bg-white rounded-full animate-eq-1" />
                <span className="w-[2px] h-2.5 bg-white rounded-full animate-eq-2" />
                <span className="w-[2px] h-2.5 bg-white rounded-full animate-eq-3" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm truncate group-hover:text-[var(--accent)] transition-colors">
                {activeBook.title}
              </span>
              <span
                className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent)',
                }}
              >
                {mode === 'audio'
                  ? `${settings.playbackRate}x ${resolvedLocale === 'en' ? 'Audio' : '音频'}`
                  : `${settings.ttsRate}x TTS`}
              </span>
              {playQueue.length > 0 && (
                <span
                  className="hidden md:inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <ListOrdered className="w-2.5 h-2.5" />
                  <span>
                    {resolvedLocale === 'en' ? `Queue ${playQueue.length}` : `队列 ${playQueue.length}`}
                  </span>
                </span>
              )}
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

        {/* Playback Controls */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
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
            aria-label={isPlaying ? '暂停播放' : '开始播放'}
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

          {hasReadableText(activeBook) && (
            <button
              type="button"
              onClick={() => openBookReader(activeBook.id)}
              title={t('reader.openBtn')}
              aria-label={t('reader.openAria', { title: activeBook.title })}
              className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--accent)' }}
            >
              <BookOpen className="w-4 h-4" />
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
            className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <PictureInPicture2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={openImmersivePlayer}
            title="进入独立沉浸播放页 (快捷键 F)"
            aria-label="进入独立沉浸播放页"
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
