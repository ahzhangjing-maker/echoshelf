import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Bookmark,
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  CloudDownload,
  Crosshair,
  FileText,
  Gauge,
  HardDrive,
  Headphones,
  Heart,
  ListMusic,
  ListOrdered,
  Loader2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Search,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Type,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { BookCover } from './BookCover';
import { formatDurationHuman, formatTime } from '../utils/format';
import type { TranscriptFontSize } from '../types/book';

type SidePanelTab = 'transcript' | 'chapters' | 'queue' | 'notes';

const AUDIO_RATES = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0];
const TTS_RATES = [0.6, 0.8, 1.0, 1.2, 1.4, 1.6, 1.8, 2.0, 2.25];
const SLEEP_PRESETS = [15, 30, 45, 60];

const FONT_SIZE_CLASS: Record<TranscriptFontSize, string> = {
  sm: 'text-sm leading-7',
  md: 'text-[15.5px] leading-8',
  lg: 'text-lg leading-9',
  xl: 'text-xl leading-10',
};

interface PlayerWorkspaceProps {
  variant: 'page' | 'modal';
  onBack: () => void;
}

export const PlayerWorkspace: React.FC<PlayerWorkspaceProps> = ({ variant, onBack }) => {
  const {
    books,
    activeBook,
    activeChapter,
    activeChapterIndex,
    mode,
    canUseAudio,
    canUseTts,
    isPlaying,
    isLoadingChapter,
    playerError,
    currentTime,
    duration,
    sentences,
    currentSentenceIndex,
    availableVoices,
    sleepTimer,
    sleepRemainingSec,
    settings,
    notes,
    playQueue,
    voicePresets,
    cachingChapterKey,
    cacheChapterAudio,
    togglePlay,
    seekAudio,
    skipBy,
    jumpToSentence,
    selectChapter,
    nextChapter,
    prevChapter,
    switchMode,
    setSleepTimer,
    updateSettings,
    toggleFavorite,
    addNote,
    deleteNote,
    jumpToNote,
    setOpenQuickNoteModal,
    playQueueItem,
    removeFromQueue,
    moveQueueItem,
    clearQueue,
  } = useEchoShelf();

  const [panelTab, setPanelTab] = useState<SidePanelTab>('transcript');
  const [openPopover, setOpenPopover] = useState<'none' | 'speed' | 'sleep' | 'voice'>('none');
  const [chapterQuery, setChapterQuery] = useState('');
  const [chapterDesc, setChapterDesc] = useState(false);
  const activeSentenceRef = useRef<HTMLDivElement | null>(null);
  const activeChapterBtnRef = useRef<HTMLButtonElement | null>(null);

  const bookNotes = useMemo(
    () => notes.filter((n) => n.bookId === activeBook?.id),
    [notes, activeBook?.id]
  );

  const boundPreset = useMemo(
    () =>
      activeBook?.boundVoicePresetId
        ? voicePresets.find((p) => p.id === activeBook.boundVoicePresetId) ?? null
        : null,
    [activeBook?.boundVoicePresetId, voicePresets]
  );

  const groupedVoices = useMemo(() => {
    const langPrefix = (activeBook?.language || 'zh-CN').toLowerCase().slice(0, 2);
    const recommended = availableVoices.filter((v) =>
      v.lang.toLowerCase().startsWith(langPrefix)
    );
    const others = availableVoices.filter((v) => !v.lang.toLowerCase().startsWith(langPrefix));
    return { recommended, others, langPrefix };
  }, [activeBook?.language, availableVoices]);

  const visibleChapters = useMemo(() => {
    if (!activeBook) return [];
    const q = chapterQuery.trim().toLowerCase();
    const list = activeBook.chapters
      .map((ch, idx) => ({ ch, idx }))
      .filter(({ ch, idx }) => {
        if (!q) return true;
        return ch.title.toLowerCase().includes(q) || String(idx + 1).includes(q);
      });
    return chapterDesc ? [...list].reverse() : list;
  }, [activeBook, chapterDesc, chapterQuery]);

  const scrollToCurrentChapter = () => {
    setChapterQuery('');
    window.setTimeout(() => {
      activeChapterBtnRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 30);
  };

  useEffect(() => {
    setChapterQuery('');
    setChapterDesc(false);
  }, [activeBook?.id]);

  useEffect(() => {
    if (panelTab !== 'transcript' || !settings.autoScrollTranscript) return;
    if (activeSentenceRef.current) {
      activeSentenceRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [currentSentenceIndex, panelTab, settings.autoScrollTranscript]);

  useEffect(() => {
    if (sentences.length === 0 && panelTab === 'transcript') {
      setPanelTab('chapters');
    }
  }, [sentences.length, panelTab]);

  if (!activeBook || !activeChapter) return null;

  const activeRate = mode === 'audio' ? settings.playbackRate : settings.ttsRate;
  const rateOptions = mode === 'audio' ? AUDIO_RATES : TTS_RATES;
  const isCurrentChapterCached = Boolean(activeChapter.localBlobKey || activeChapter.cachedAudioKey);
  const currentCacheTag = `${activeBook.id}:${activeChapterIndex}`;

  const handleSetRate = (rate: number) => {
    if (mode === 'audio') updateSettings({ playbackRate: rate });
    else updateSettings({ ttsRate: rate });
  };

  return (
    <div
      className={
        variant === 'modal'
          ? 'fixed inset-0 z-50 flex flex-col overflow-hidden'
          : 'flex flex-col h-[calc(100vh-3.5rem)] md:h-[calc(100vh-3rem)] rounded-3xl border overflow-hidden'
      }
      style={{
        backgroundColor: 'var(--bg-app)',
        color: 'var(--text-primary)',
        borderColor: variant === 'page' ? 'var(--border-subtle)' : undefined,
        boxShadow: variant === 'page' ? 'var(--shadow-card)' : undefined,
      }}
    >
      {/* Top Bar */}
      <header
        className={`flex items-center justify-between px-4 sm:px-6 pb-3 border-b shrink-0 gap-2 ${
          variant === 'modal' ? 'pt-safe' : 'pt-3'
        }`}
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs sm:text-sm font-medium hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
        >
          {variant === 'modal' ? (
            <ChevronDown className="w-4 h-4" />
          ) : (
            <ArrowLeft className="w-4 h-4" />
          )}
          <span>{variant === 'modal' ? '收起播放台' : '返回书架'}</span>
        </button>

        {/* Dual-Mode Switcher */}
        <div
          className="inline-flex items-center p-1 rounded-full border text-xs font-medium"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)',
          }}
          role="tablist"
          aria-label="播放模式切换"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'audio'}
            disabled={!canUseAudio}
            onClick={() => switchMode('audio')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition-all ${
              !canUseAudio ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
            }`}
            style={
              mode === 'audio'
                ? {
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--accent)',
                    boxShadow: 'var(--shadow-card)',
                  }
                : { color: 'var(--text-secondary)' }
            }
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>原声音频</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'tts'}
            disabled={!canUseTts}
            onClick={() => switchMode('tts')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition-all ${
              !canUseTts ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
            }`}
            style={
              mode === 'tts'
                ? {
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--accent)',
                    boxShadow: 'var(--shadow-card)',
                  }
                : { color: 'var(--text-secondary)' }
            }
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>TTS 朗读</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {mode === 'audio' && activeChapter.audioUrl && !isCurrentChapterCached && (
            <button
              type="button"
              disabled={cachingChapterKey === currentCacheTag}
              onClick={() => void cacheChapterAudio(activeBook.id, activeChapterIndex)}
              title="将本章远程音频缓存到本地离线播放"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-60"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              {cachingChapterKey === currentCacheTag ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CloudDownload className="w-3.5 h-3.5" />
              )}
              <span>缓存本章</span>
            </button>
          )}
          {mode === 'audio' && isCurrentChapterCached && (
            <span
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium"
              style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--success)' }}
              title="本章音频已保存在本地 IndexedDB，可离线播放"
            >
              <HardDrive className="w-3 h-3" />
              <span>本地离线</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => toggleFavorite(activeBook.id)}
            title={activeBook.isFavorite ? '取消收藏' : '加入收藏'}
            aria-label={activeBook.isFavorite ? '取消收藏' : '加入收藏'}
            className="p-2 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: activeBook.isFavorite ? '#DC4C4C' : 'var(--text-secondary)' }}
          >
            <Heart className={`w-4 h-4 ${activeBook.isFavorite ? 'fill-current' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setOpenQuickNoteModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-white cursor-pointer hover:opacity-90 transition-opacity"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">记一笔</span>
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
        {/* Left: Vinyl Cover & Core Playback Console */}
        <section
          className="lg:col-span-5 flex flex-col items-center justify-center px-5 sm:px-6 py-5 sm:py-6 lg:border-r relative overflow-y-auto"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {/* Vinyl Disc + Book Cover Art */}
          <div className="relative flex items-center justify-center mb-5 mt-1">
            <div
              className={`hidden sm:flex items-center justify-center w-44 h-44 rounded-full -mr-32 translate-x-9 transition-transform duration-500 ${
                isPlaying
                  ? 'translate-x-12 animate-vinyl-spin'
                  : 'animate-vinyl-spin animate-vinyl-paused'
              }`}
              style={{
                background:
                  'radial-gradient(circle at center, #2d2a26 0%, #171513 24%, #25221e 25%, #12110f 48%, #221f1c 50%, #141210 100%)',
                boxShadow: '0 10px 30px rgba(0,0,0,0.28)',
              }}
              aria-hidden="true"
            >
              <div
                className="w-14 h-14 rounded-full flex items-center justify-center"
                style={{ backgroundColor: activeBook.coverPalette[0] }}
              >
                <div className="w-3.5 h-3.5 rounded-full bg-[#FAF8F4]" />
              </div>
            </div>

            <div className="relative z-10">
              <BookCover
                title={activeBook.title}
                author={activeBook.author}
                coverUrl={activeBook.coverUrl}
                palette={activeBook.coverPalette}
                size="lg"
              />
            </div>
          </div>

          {/* Title & Meta */}
          <div className="text-center max-w-md w-full mb-4">
            <h2 className="font-serif-editorial text-xl sm:text-2xl font-bold leading-tight">
              {activeBook.title}
            </h2>
            <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              {activeBook.author}
              {activeBook.narrator ? ` · ${activeBook.narrator}` : ''}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-1.5 mt-2">
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium"
                style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
              >
                <span>
                  第 {activeChapterIndex + 1} / {activeBook.chapters.length} 章
                </span>
                <span className="opacity-40">|</span>
                <span className="truncate max-w-[200px]">{activeChapter.title}</span>
              </span>
              {boundPreset && mode === 'tts' && (
                <span
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>专属音色：{boundPreset.name}</span>
                </span>
              )}
            </div>
          </div>

          {/* Error Banner */}
          {playerError && (
            <div
              role="alert"
              className="w-full max-w-md mb-4 px-3.5 py-2.5 rounded-xl text-xs flex items-start gap-2 border"
              style={{
                backgroundColor: 'rgba(200, 90, 50, 0.1)',
                borderColor: 'rgba(200, 90, 50, 0.35)',
                color: 'var(--text-primary)',
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--accent)]" />
              <div className="flex-1 leading-relaxed">{playerError}</div>
            </div>
          )}

          {/* Scrubber / Sentence Progress Bar */}
          <div className="w-full max-w-md mb-4">
            {mode === 'audio' ? (
              <>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, duration)}
                  step={0.5}
                  value={Math.min(currentTime, Math.max(1, duration))}
                  onChange={(e) => seekAudio(Number(e.target.value))}
                  className="echo-slider w-full"
                  aria-label="音频播放进度"
                />
                <div
                  className="flex justify-between text-xs mt-1.5 font-mono"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span>{formatTime(currentTime)}</span>
                  <span>-{formatTime(Math.max(0, duration - currentTime))}</span>
                </div>
              </>
            ) : (
              <>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, sentences.length - 1)}
                  step={1}
                  value={currentSentenceIndex}
                  onChange={(e) => jumpToSentence(Number(e.target.value), isPlaying)}
                  className="echo-slider w-full"
                  aria-label="文稿朗读进度"
                />
                <div
                  className="flex justify-between text-xs mt-1.5"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span>
                    第 {sentences.length > 0 ? currentSentenceIndex + 1 : 0} / {sentences.length} 句
                  </span>
                  <span>预计本章 {formatDurationHuman(activeChapter.durationSec ?? 0)}</span>
                </div>
              </>
            )}
          </div>

          {/* Primary Transport Controls */}
          <div className="flex items-center justify-center gap-3 sm:gap-5 mb-5">
            <button
              type="button"
              onClick={prevChapter}
              title="上一章"
              aria-label="上一章"
              className="p-2.5 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <SkipBack className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => skipBy(-settings.skipBackSec)}
              title={mode === 'audio' ? `快退 ${settings.skipBackSec} 秒` : '上一句'}
              aria-label={mode === 'audio' ? `快退 ${settings.skipBackSec} 秒` : '上一句'}
              className="flex flex-col items-center justify-center w-12 h-12 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <RotateCcw className="w-5 h-5" />
              <span className="text-[9px] font-semibold -mt-0.5">
                {mode === 'audio' ? `${settings.skipBackSec}s` : '上句'}
              </span>
            </button>

            <button
              type="button"
              disabled={isLoadingChapter}
              onClick={togglePlay}
              className="flex items-center justify-center w-16 h-16 rounded-full text-white shadow-lg hover:scale-105 active:scale-95 transition-transform cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--accent)' }}
              aria-label={isPlaying ? '暂停播放' : '开始播放'}
            >
              {isLoadingChapter ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-7 h-7 fill-current" />
              ) : (
                <Play className="w-7 h-7 fill-current ml-1" />
              )}
            </button>

            <button
              type="button"
              onClick={() => skipBy(settings.skipForwardSec)}
              title={mode === 'audio' ? `快进 ${settings.skipForwardSec} 秒` : '下一句'}
              aria-label={mode === 'audio' ? `快进 ${settings.skipForwardSec} 秒` : '下一句'}
              className="flex flex-col items-center justify-center w-12 h-12 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <RotateCw className="w-5 h-5" />
              <span className="text-[9px] font-semibold -mt-0.5">
                {mode === 'audio' ? `${settings.skipForwardSec}s` : '下句'}
              </span>
            </button>

            <button
              type="button"
              onClick={nextChapter}
              title="下一章"
              aria-label="下一章"
              className="p-2.5 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <SkipForward className="w-5 h-5" />
            </button>
          </div>

          {/* Secondary Controls */}
          <div className="w-full max-w-md space-y-3">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setOpenPopover(openPopover === 'speed' ? 'none' : 'speed')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer transition-colors"
                style={{
                  backgroundColor:
                    openPopover === 'speed' ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor:
                    openPopover === 'speed' ? 'var(--accent)' : 'var(--border-subtle)',
                  color: openPopover === 'speed' ? 'var(--accent)' : 'var(--text-primary)',
                }}
              >
                <Gauge className="w-3.5 h-3.5" />
                <span>{activeRate}x 倍速</span>
              </button>

              <button
                type="button"
                onClick={() => setOpenPopover(openPopover === 'sleep' ? 'none' : 'sleep')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer transition-colors"
                style={{
                  backgroundColor:
                    sleepTimer.type !== 'off' || openPopover === 'sleep'
                      ? 'var(--accent-soft)'
                      : 'var(--bg-surface)',
                  borderColor:
                    sleepTimer.type !== 'off' || openPopover === 'sleep'
                      ? 'var(--accent)'
                      : 'var(--border-subtle)',
                  color:
                    sleepTimer.type !== 'off' || openPopover === 'sleep'
                      ? 'var(--accent)'
                      : 'var(--text-primary)',
                }}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>
                  {sleepTimer.type === 'off'
                    ? '睡眠定时'
                    : sleepTimer.type === 'end-of-chapter'
                      ? '本章末暂停'
                      : sleepRemainingSec !== null
                        ? formatTime(sleepRemainingSec)
                        : '定时中'}
                </span>
              </button>

              {mode === 'tts' && (
                <button
                  type="button"
                  onClick={() => setOpenPopover(openPopover === 'voice' ? 'none' : 'voice')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer transition-colors"
                  style={{
                    backgroundColor:
                      openPopover === 'voice' ? 'var(--accent-soft)' : 'var(--bg-surface)',
                    borderColor:
                      openPopover === 'voice' ? 'var(--accent)' : 'var(--border-subtle)',
                    color: openPopover === 'voice' ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>语音音色</span>
                </button>
              )}
            </div>

            {openPopover === 'speed' && (
              <div
                className="p-3 rounded-2xl border space-y-2.5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  选择{mode === 'audio' ? '音频播放倍速' : 'TTS 朗读语速'}
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {rateOptions.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => handleSetRate(r)}
                      className="py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors"
                      style={
                        activeRate === r
                          ? { backgroundColor: 'var(--accent)', color: '#fff' }
                          : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
                      }
                    >
                      {r}x
                    </button>
                  ))}
                </div>
                {mode === 'audio' && (
                  <div className="flex items-center justify-between pt-2 border-t text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
                    <span style={{ color: 'var(--text-muted)' }}>快退 / 快进步长</span>
                    <div className="inline-flex gap-1.5">
                      {[15, 30].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => updateSettings({ skipBackSec: sec, skipForwardSec: sec })}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                          style={
                            settings.skipBackSec === sec && settings.skipForwardSec === sec
                              ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                              : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                          }
                        >
                          ±{sec}秒
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {openPopover === 'sleep' && (
              <div
                className="p-3 rounded-2xl border"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="text-xs font-medium mb-2" style={{ color: 'var(--text-secondary)' }}>
                  睡前定时自动暂停
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSleepTimer({ type: 'off' })}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                    style={
                      sleepTimer.type === 'off'
                        ? { backgroundColor: 'var(--accent)', color: '#fff' }
                        : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
                    }
                  >
                    关闭
                  </button>
                  {SLEEP_PRESETS.map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() =>
                        setSleepTimer({
                          type: 'minutes',
                          totalMinutes: min,
                          endsAt: Date.now() + min * 60 * 1000,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                      style={
                        sleepTimer.type === 'minutes' && sleepTimer.totalMinutes === min
                          ? { backgroundColor: 'var(--accent)', color: '#fff' }
                          : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
                      }
                    >
                      {min} 分钟
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setSleepTimer({ type: 'end-of-chapter' })}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                    style={
                      sleepTimer.type === 'end-of-chapter'
                        ? { backgroundColor: 'var(--accent)', color: '#fff' }
                        : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
                    }
                  >
                    播完本章
                  </button>
                </div>
              </div>
            )}

            {openPopover === 'voice' && mode === 'tts' && (
              <div
                className="p-3 rounded-2xl border space-y-2.5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  选择浏览器 / 系统语音（当前检测到 {availableVoices.length} 个音色）
                </div>
                <select
                  value={settings.ttsVoiceURI}
                  onChange={(e) => updateSettings({ ttsVoiceURI: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl text-xs border outline-none"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="">自动匹配书籍语言（推荐）</option>
                  {groupedVoices.recommended.length > 0 && (
                    <optgroup
                      label={`推荐：匹配本书语言 (${groupedVoices.langPrefix.toUpperCase()} · ${groupedVoices.recommended.length})`}
                    >
                      {groupedVoices.recommended.map((v) => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {v.name} ({v.lang}){v.localService ? ' · 本地' : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {groupedVoices.others.length > 0 && (
                    <optgroup label={`其他语言音色 (${groupedVoices.others.length})`}>
                      {groupedVoices.others.map((v) => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {v.name} ({v.lang}){v.localService ? ' · 本地' : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                <div className="flex items-center gap-3 text-xs">
                  <span style={{ color: 'var(--text-secondary)' }}>
                    音调 {settings.ttsPitch.toFixed(1)}
                  </span>
                  <input
                    type="range"
                    min={0.7}
                    max={1.4}
                    step={0.1}
                    value={settings.ttsPitch}
                    onChange={(e) => updateSettings({ ttsPitch: Number(e.target.value) })}
                    className="echo-slider flex-1"
                    aria-label="TTS 朗读音调"
                  />
                </div>
              </div>
            )}

            {/* Volume slider */}
            <div className="flex items-center gap-2.5 px-2 pt-1">
              <button
                type="button"
                onClick={() => updateSettings({ volume: settings.volume > 0 ? 0 : 0.9 })}
                className="cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
                aria-label="静音切换"
              >
                {settings.volume === 0 ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.volume}
                onChange={(e) => updateSettings({ volume: Number(e.target.value) })}
                className="echo-slider flex-1"
                aria-label="播放音量"
              />
              <span
                className="text-[11px] font-mono w-8 text-right"
                style={{ color: 'var(--text-muted)' }}
              >
                {Math.round(settings.volume * 100)}%
              </span>
            </div>
          </div>
        </section>

        {/* Right: Synced Transcript, Chapters, Play Queue & Book Notes */}
        <section
          className="lg:col-span-7 flex flex-col min-h-[420px] lg:min-h-0 overflow-hidden"
          style={{ backgroundColor: 'var(--bg-surface)' }}
        >
          {/* Right Panel Tabs */}
          <div
            className="flex flex-wrap items-center justify-between px-4 sm:px-6 py-2.5 border-b shrink-0 gap-2"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-1 overflow-x-auto" role="tablist">
              {(
                [
                  { id: 'transcript', label: '同步文稿', icon: FileText },
                  { id: 'chapters', label: `目录 (${activeBook.chapters.length})`, icon: ListMusic },
                  { id: 'queue', label: `队列 (${playQueue.length})`, icon: ListOrdered },
                  { id: 'notes', label: `笔记 (${bookNotes.length})`, icon: Bookmark },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = panelTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPanelTab(tab.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium cursor-pointer transition-colors whitespace-nowrap"
                    style={
                      active
                        ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                        : { color: 'var(--text-secondary)' }
                    }
                  >
                    <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {panelTab === 'transcript' && sentences.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateSettings({ autoScrollTranscript: !settings.autoScrollTranscript })
                  }
                  className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer"
                  style={{
                    borderColor: settings.autoScrollTranscript
                      ? 'var(--accent)'
                      : 'var(--border-subtle)',
                    color: settings.autoScrollTranscript ? 'var(--accent)' : 'var(--text-muted)',
                  }}
                >
                  {settings.autoScrollTranscript ? '自动跟随：开' : '自动跟随：关'}
                </button>
                <div
                  className="inline-flex items-center rounded-lg border p-0.5"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <Type className="w-3.5 h-3.5 mx-1.5" style={{ color: 'var(--text-muted)' }} />
                  {(['sm', 'md', 'lg', 'xl'] as TranscriptFontSize[]).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => updateSettings({ transcriptFontSize: sz })}
                      className="px-1.5 py-0.5 rounded text-[11px] uppercase cursor-pointer"
                      style={
                        settings.transcriptFontSize === sz
                          ? { backgroundColor: 'var(--accent)', color: '#fff' }
                          : { color: 'var(--text-secondary)' }
                      }
                    >
                      {sz === 'sm' ? '小' : sz === 'md' ? '中' : sz === 'lg' ? '大' : '特'}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Panel Scroll Body */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-7 py-5">
            {panelTab === 'transcript' && (
              <>
                {sentences.length > 0 ? (
                  <div className="max-w-2xl mx-auto space-y-2 pb-16">
                    <div
                      className="text-xs pb-2.5 mb-3 border-b flex items-center justify-between"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <span>点击任意句子跳转朗读 · 悬停右侧一键摘录书签</span>
                      <span>共 {sentences.length} 句</span>
                    </div>
                    {sentences.map((sentence, idx) => {
                      const isCurrent = idx === currentSentenceIndex;
                      return (
                        <div
                          key={idx}
                          ref={isCurrent ? activeSentenceRef : null}
                          onClick={() => jumpToSentence(idx, true)}
                          className={`group relative rounded-xl px-4 py-2.5 transition-all cursor-pointer font-serif-editorial ${
                            FONT_SIZE_CLASS[settings.transcriptFontSize]
                          }`}
                          style={
                            isCurrent
                              ? {
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--text-primary)',
                                  boxShadow: 'inset 3px 0 0 var(--accent)',
                                }
                              : { color: 'var(--text-secondary)' }
                          }
                        >
                          <span>{sentence}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              addNote('', '金句摘录', sentence);
                            }}
                            title="收藏此句为书签"
                            className="opacity-0 group-hover:opacity-100 focus:opacity-100 absolute right-2 top-2 p-1.5 rounded-lg transition-opacity cursor-pointer"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              color: 'var(--accent)',
                              boxShadow: 'var(--shadow-card)',
                            }}
                          >
                            <BookmarkPlus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-center py-16 px-6">
                    <FileText
                      className="w-10 h-10 mb-3 opacity-35"
                      style={{ color: 'var(--text-muted)' }}
                    />
                    <p className="font-medium text-sm mb-1">当前章节暂无同步文稿</p>
                    <p className="text-xs max-w-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      纯音频有声书可直接聆听并随时打时间戳书签；导入 TXT / EPUB / PDF / DOCX / MOBI 电子书可享逐句同步高亮。
                    </p>
                  </div>
                )}
              </>
            )}

            {panelTab === 'chapters' && (
              <div className="max-w-2xl mx-auto space-y-3 pb-12">
                <div
                  className="flex flex-wrap items-center gap-2 sticky top-0 z-10 py-1.5 backdrop-blur-md"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
                  }}
                >
                  <div
                    className="flex items-center gap-2 px-3 py-1.5 rounded-xl border flex-1 min-w-[160px]"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                    <input
                      type="text"
                      value={chapterQuery}
                      onChange={(e) => setChapterQuery(e.target.value)}
                      placeholder={`搜索目录（共 ${activeBook.chapters.length} 章）...`}
                      className="bg-transparent text-xs outline-none w-full"
                      style={{ color: 'var(--text-primary)' }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setChapterDesc((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <ArrowUpDown className="w-3.5 h-3.5" />
                    <span>{chapterDesc ? '倒序' : '正序'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={scrollToCurrentChapter}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>定位当前</span>
                  </button>
                </div>

                {visibleChapters.length === 0 ? (
                  <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                    未找到包含 “{chapterQuery}” 的章节
                  </div>
                ) : (
                  <div className="space-y-2">
                    {visibleChapters.map(({ ch, idx }) => {
                      const isCurrent = idx === activeChapterIndex;
                      const isDone = activeBook.progress.completedChapters.includes(idx);
                      const isCached = Boolean(ch.localBlobKey || ch.cachedAudioKey);
                      const tag = `${activeBook.id}:${idx}`;
                      return (
                        <div
                          key={ch.id}
                          className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border transition-all"
                          style={{
                            backgroundColor: isCurrent ? 'var(--accent-soft)' : 'var(--bg-app)',
                            borderColor: isCurrent ? 'var(--accent)' : 'var(--border-subtle)',
                          }}
                        >
                          <button
                            ref={isCurrent ? activeChapterBtnRef : null}
                            type="button"
                            onClick={() => selectChapter(idx, true)}
                            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <span
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-semibold shrink-0"
                              style={
                                isCurrent
                                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                                  : {
                                      backgroundColor: 'var(--bg-elevated)',
                                      color: 'var(--text-secondary)',
                                    }
                              }
                            >
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div
                                className="text-sm font-medium truncate"
                                style={{
                                  color: isCurrent ? 'var(--accent)' : 'var(--text-primary)',
                                }}
                              >
                                {ch.title}
                              </div>
                              <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                                {ch.durationSec ? formatDurationHuman(ch.durationSec) : '点击收听'}
                                {ch.audioUrl || ch.localBlobKey || ch.cachedAudioKey ? ' · 音频' : ''}
                                {ch.textContent || ch.hasStoredText ? ' · 文稿' : ''}
                                {isCached ? ' · 已离线' : ''}
                              </div>
                            </div>
                          </button>

                          <div className="shrink-0 flex items-center gap-1.5">
                            {ch.audioUrl && !isCached && (
                              <button
                                type="button"
                                disabled={cachingChapterKey === tag}
                                onClick={() => void cacheChapterAudio(activeBook.id, idx)}
                                title="离线缓存本章音频"
                                className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-50"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {cachingChapterKey === tag ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <CloudDownload className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                            {isDone && (
                              <CheckCircle2
                                className="w-4 h-4"
                                style={{ color: 'var(--success)' }}
                              />
                            )}
                            {isCurrent && isPlaying && (
                              <div className="flex items-end gap-0.5 h-3.5">
                                <span className="w-0.5 h-full bg-[var(--accent)] rounded-full animate-eq-1" />
                                <span className="w-0.5 h-full bg-[var(--accent)] rounded-full animate-eq-2" />
                                <span className="w-0.5 h-full bg-[var(--accent)] rounded-full animate-eq-3" />
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {panelTab === 'queue' && (
              <div className="max-w-2xl mx-auto space-y-3 pb-12">
                <div className="flex items-center justify-between">
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    当前书目播完后将自动按顺序续播队列中的书籍
                  </div>
                  {playQueue.length > 0 && (
                    <button
                      type="button"
                      onClick={clearQueue}
                      className="text-xs px-2.5 py-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      清空队列
                    </button>
                  )}
                </div>

                {playQueue.length === 0 ? (
                  <div className="text-center py-14">
                    <ListOrdered
                      className="w-10 h-10 mx-auto mb-3 opacity-35"
                      style={{ color: 'var(--text-muted)' }}
                    />
                    <p className="text-sm font-medium mb-1">播放队列为空</p>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      在「我的书架」任意书籍卡片上点击「加入队列」即可排入连播清单
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {playQueue.map((item, idx) => {
                      const qBook = books.find((b) => b.id === item.bookId);
                      if (!qBook) return null;
                      const qCh = qBook.chapters[item.chapterIndex];
                      return (
                        <div
                          key={item.id}
                          className="p-3 rounded-xl border flex items-center gap-3"
                          style={{
                            backgroundColor: 'var(--bg-app)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          <span
                            className="w-6 h-6 rounded-md flex items-center justify-center text-xs font-mono shrink-0"
                            style={{
                              backgroundColor: 'var(--bg-elevated)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {idx + 1}
                          </span>
                          <BookCover
                            title={qBook.title}
                            coverUrl={qBook.coverUrl}
                            palette={qBook.coverPalette}
                            size="xs"
                          />
                          <button
                            type="button"
                            onClick={() => playQueueItem(item.id)}
                            className="min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <div className="text-sm font-semibold truncate hover:text-[var(--accent)]">
                              {qBook.title}
                            </div>
                            <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                              {qCh ? qCh.title : `第 ${item.chapterIndex + 1} 章`}
                            </div>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveQueueItem(item.id, 'up')}
                              aria-label="上移"
                              className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] disabled:opacity-30 cursor-pointer"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === playQueue.length - 1}
                              onClick={() => moveQueueItem(item.id, 'down')}
                              aria-label="下移"
                              className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] disabled:opacity-30 cursor-pointer"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeFromQueue(item.id)}
                              aria-label="移出队列"
                              className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {panelTab === 'notes' && (
              <div className="max-w-2xl mx-auto space-y-3 pb-12">
                {bookNotes.length === 0 ? (
                  <div className="text-center py-16">
                    <Bookmark
                      className="w-10 h-10 mx-auto mb-3 opacity-35"
                      style={{ color: 'var(--text-muted)' }}
                    />
                    <p className="text-sm font-medium mb-1">这本书还没有书签或笔记</p>
                    <p className="text-xs mb-4" style={{ color: 'var(--text-muted)' }}>
                      随时按键盘 B 键或点击「记一笔」，自动记录当前时间戳与朗读金句
                    </p>
                    <button
                      type="button"
                      onClick={() => setOpenQuickNoteModal(true)}
                      className="px-4 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      立即添加第一条书签
                    </button>
                  </div>
                ) : (
                  bookNotes.map((note) => (
                    <div
                      key={note.id}
                      className="p-4 rounded-2xl border space-y-2"
                      style={{
                        backgroundColor: 'var(--bg-app)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => jumpToNote(note)}
                          className="text-xs font-semibold hover:underline cursor-pointer"
                          style={{ color: 'var(--accent)' }}
                        >
                          {note.chapterTitle} ·{' '}
                          {note.mode === 'audio'
                            ? formatTime(note.positionSec)
                            : `第 ${note.sentenceIndex + 1} 句`}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteNote(note.id)}
                          className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                          title="删除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {note.excerpt && (
                        <blockquote
                          className="text-xs sm:text-sm pl-3 border-l-2 italic leading-relaxed"
                          style={{
                            borderColor: 'var(--accent)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          “{note.excerpt}”
                        </blockquote>
                      )}
                      {note.note && <p className="text-sm leading-relaxed">{note.note}</p>}
                      {note.tag && (
                        <span
                          className="inline-block px-2 py-0.5 rounded-full text-[11px]"
                          style={{
                            backgroundColor: 'var(--accent-soft)',
                            color: 'var(--accent)',
                          }}
                        >
                          #{note.tag}
                        </span>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
