import React from 'react';
import {
  BookmarkPlus,
  ChevronUp,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { BookCover } from './BookCover';
import { formatTime } from '../utils/format';

export const MiniPlayer: React.FC = () => {
  const {
    activeBook,
    activeChapter,
    mode,
    isPlaying,
    currentTime,
    duration,
    sentences,
    currentSentenceIndex,
    sleepTimer,
    sleepRemainingSec,
    settings,
    togglePlay,
    skipBy,
    setIsPlayerExpanded,
    setOpenQuickNoteModal,
  } = useEchoShelf();

  if (!activeBook || !activeChapter) return null;

  const progressRatio =
    mode === 'audio'
      ? duration > 0
        ? Math.min(100, (currentTime / duration) * 100)
        : 0
      : sentences.length > 0
        ? Math.min(100, ((currentSentenceIndex + 1) / sentences.length) * 100)
        : 0;

  return (
    <div
      className="fixed bottom-16 md:bottom-4 left-3 right-3 md:left-64 md:right-6 z-30 rounded-2xl border backdrop-blur-xl transition-all"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--shadow-float)',
      }}
    >
      {/* Top hairline progress */}
      <div
        className="h-1 w-full rounded-t-2xl overflow-hidden"
        style={{ backgroundColor: 'var(--bg-subtle)' }}
      >
        <div
          className="h-full transition-all duration-300"
          style={{
            width: `${progressRatio}%`,
            backgroundColor: 'var(--accent)',
          }}
        />
      </div>

      <div className="px-3 sm:px-4 py-2.5 flex items-center gap-3">
        {/* Clickable Book Info -> Expand Full Player */}
        <button
          type="button"
          onClick={() => setIsPlayerExpanded(true)}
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
                {mode === 'audio' ? `${settings.playbackRate}x 音频` : `${settings.ttsRate}x TTS`}
              </span>
              {sleepTimer.type !== 'off' && (
                <span
                  className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Moon className="w-2.5 h-2.5" />
                  {sleepTimer.type === 'end-of-chapter'
                    ? '本章末停'
                    : sleepRemainingSec !== null
                      ? formatTime(sleepRemainingSec)
                      : ''}
                </span>
              )}
            </div>
            <div className="text-xs truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {activeChapter.title}
              <span className="mx-1.5 opacity-40">·</span>
              {mode === 'audio'
                ? `${formatTime(currentTime)} / ${formatTime(duration)}`
                : sentences.length > 0
                  ? `第 ${currentSentenceIndex + 1} / ${sentences.length} 句`
                  : '准备就绪'}
            </div>
          </div>
        </button>

        {/* Playback Controls */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => skipBy(-settings.skipBackSec)}
            title={mode === 'audio' ? `快退 ${settings.skipBackSec} 秒` : '上一句'}
            className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? '暂停播放' : '开始播放'}
            className="flex items-center justify-center w-10 h-10 rounded-full text-white shadow-sm hover:scale-105 active:scale-95 transition-transform cursor-pointer"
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
            className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <RotateCw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setOpenQuickNoteModal(true)}
            title="记笔记 / 打书签 (快捷键 B)"
            className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <BookmarkPlus className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setIsPlayerExpanded(true)}
            title="展开沉浸听书台与同步文稿"
            className="flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ChevronUp className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
