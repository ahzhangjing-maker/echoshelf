import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Copy,
  Disc3,
  FileText,
  Heart,
  Loader2,
  Moon,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { useMusicProgress } from '../context/MusicProgressContext';
import { findActiveLrcIndex, parseLrc } from '../music/musicSources';
import type { LrcLine } from '../types/music';
import { formatTime } from '../utils/format';
import { copyTextToClipboard } from '../utils/exportHelper';
import { AudioSpectrumBar } from './AudioSpectrumBar';

const LYRICS_SCALE_KEY = 'echoshelf_music_lyrics_scale_v1';
type LyricsScale = 'sm' | 'md' | 'lg';

function loadLyricsScale(): LyricsScale {
  try {
    const raw = localStorage.getItem(LYRICS_SCALE_KEY);
    if (raw === 'sm' || raw === 'md' || raw === 'lg') return raw;
  } catch {
    // ignore storage errors
  }
  return 'md';
}

interface ImmersiveMusicModalProps {
  open: boolean;
  onClose: () => void;
}

const ImmersiveMusicScrubber: React.FC<{ onSeek: (sec: number) => void; ariaLabel: string }> = ({
  onSeek,
  ariaLabel,
}) => {
  const { currentTime, duration } = useMusicProgress();
  const maxDur = duration > 0 ? duration : 100;
  return (
    <div className="w-full max-w-sm space-y-2">
      <input
        type="range"
        min={0}
        max={maxDur}
        value={Math.min(currentTime, maxDur)}
        onChange={(e) => onSeek(Number(e.target.value))}
        aria-label={ariaLabel}
        className="w-full echo-slider"
      />
      <div
        className="flex items-center justify-between text-xs font-tabular"
        style={{ color: 'var(--text-muted)' }}
      >
        <span>{formatTime(currentTime)}</span>
        <span>{duration > 0 ? formatTime(duration) : '--:--'}</span>
      </div>
    </div>
  );
};

const ImmersiveMusicSleepButton: React.FC<{ onCycle: () => void; title: string }> = ({
  onCycle,
  title,
}) => {
  const { sleepRemainingSec } = useMusicProgress();
  return (
    <button
      type="button"
      onClick={onCycle}
      title={title}
      aria-label={title}
      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-tabular cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
      style={
        sleepRemainingSec !== null
          ? {
              backgroundColor: 'var(--brand-coral-soft)',
              color: 'var(--brand-coral)',
              fontWeight: 600,
            }
          : { color: 'var(--text-secondary)' }
      }
    >
      <Moon className="w-4 h-4" />
      {sleepRemainingSec !== null && <span>{formatTime(sleepRemainingSec)}</span>}
    </button>
  );
};

interface ImmersiveLyricsPanelProps {
  open: boolean;
  lrcContent?: string;
  lyricsOffsetSec: number;
  isMatchingLyrics: boolean;
  onSeek: (sec: number) => void;
  onNudgeOffset: (delta: number) => void;
  onResetOffset: () => void;
  onAttachLrc: (text: string) => void;
  onAutoMatchLyrics: () => void;
  onCopyLyrics: (plainText: string) => void;
  labels: {
    clickToSeek: string;
    offsetEarly: string;
    offsetReset: string;
    offsetLate: string;
    noLyrics: string;
    loadLrc: string;
    autoMatch: string;
    autoMatching: string;
    copyLyrics: string;
    lyricsFontSize: string;
    bilingualOn: string;
    bilingualOff: string;
    bilingualToggle: string;
  };
}

interface ImmersiveLyricsListProps {
  open: boolean;
  lrcLines: LrcLine[];
  activeLrcIdx: number;
  lyricsOffsetSec: number;
  isMatchingLyrics: boolean;
  onSeek: (sec: number) => void;
  onNudgeOffset: (delta: number) => void;
  onResetOffset: () => void;
  onAttachLrc: (text: string) => void;
  onAutoMatchLyrics: () => void;
  onCopyLyrics: (plainText: string) => void;
  labels: ImmersiveLyricsPanelProps['labels'];
}

/**
 * Memoized lyrics DOM list: only reconciles when `activeLrcIdx` actually changes
 * (~every 3–5s) instead of on every 4–10Hz audio `timeupdate` tick.
 */
const ImmersiveLyricsList = React.memo<ImmersiveLyricsListProps>(
  ({
    open,
    lrcLines,
    activeLrcIdx,
    lyricsOffsetSec,
    isMatchingLyrics,
    onSeek,
    onNudgeOffset,
    onResetOffset,
    onAttachLrc,
    onAutoMatchLyrics,
    onCopyLyrics,
    labels,
  }) => {
    const lrcRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const lrcInputRef = useRef<HTMLInputElement | null>(null);
    const [lyricsScale, setLyricsScale] = useState<LyricsScale>(loadLyricsScale);
    const [showTranslation, setShowTranslation] = useState(true);
    const hasTranslations = useMemo(
      () => lrcLines.some((l) => Boolean(l.translation)),
      [lrcLines]
    );

    const cycleLyricsScale = () => {
      setLyricsScale((prev) => {
        const next: LyricsScale = prev === 'sm' ? 'md' : prev === 'md' ? 'lg' : 'sm';
        try {
          localStorage.setItem(LYRICS_SCALE_KEY, next);
        } catch {
          // ignore storage errors
        }
        return next;
      });
    };

    useEffect(() => {
      if (!open || activeLrcIdx < 0) return;
      const el = lrcRefs.current[activeLrcIdx];
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, [open, activeLrcIdx]);

    return (
      <div
        className="lg:col-span-7 rounded-2xl border backdrop-blur-xl p-6 sm:p-8 h-[46vh] lg:h-[64vh] overflow-y-auto flex flex-col shadow-sm"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 78%, transparent)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {lrcLines.length > 0 ? (
          <div className="space-y-3 my-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {labels.clickToSeek}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={cycleLyricsScale}
                  title={labels.lyricsFontSize}
                  aria-label={labels.lyricsFontSize}
                  className="px-2 py-0.5 rounded-full border text-[11px] font-semibold cursor-pointer hover:bg-[var(--bg-elevated)]"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {lyricsScale === 'sm' ? 'A-' : lyricsScale === 'lg' ? 'A+' : 'A'}
                </button>
                {hasTranslations && (
                  <button
                    type="button"
                    aria-pressed={showTranslation}
                    onClick={() => setShowTranslation((v) => !v)}
                    title={labels.bilingualToggle}
                    aria-label={labels.bilingualToggle}
                    className="px-2 py-0.5 rounded-full border text-[11px] font-semibold cursor-pointer transition-colors"
                    style={
                      showTranslation
                        ? {
                            backgroundColor: 'var(--accent-soft)',
                            borderColor: 'var(--accent)',
                            color: 'var(--accent-text)',
                          }
                        : {
                            backgroundColor: 'var(--bg-app)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    {showTranslation ? labels.bilingualOn : labels.bilingualOff}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onCopyLyrics(
                      lrcLines
                        .map((l) => l.text.trim())
                        .filter(Boolean)
                        .join('\n')
                    )
                  }
                  title={labels.copyLyrics}
                  aria-label={labels.copyLyrics}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] cursor-pointer hover:bg-[var(--bg-elevated)]"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Copy className="w-3 h-3" />
                  <span>{labels.copyLyrics}</span>
                </button>
                <div
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[11px] tabular-nums"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onNudgeOffset(-0.5)}
                    title={labels.offsetEarly}
                    className="px-1.5 py-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    -0.5s
                  </button>
                  <button
                    type="button"
                    onClick={onResetOffset}
                    title={labels.offsetReset}
                    className="px-1.5 py-0.5 rounded-full font-semibold cursor-pointer"
                    style={{
                      color:
                        lyricsOffsetSec !== 0
                          ? 'var(--brand-coral, #FF622E)'
                          : 'var(--text-muted)',
                    }}
                  >
                    {lyricsOffsetSec > 0
                      ? `+${lyricsOffsetSec.toFixed(1)}s`
                      : `${lyricsOffsetSec.toFixed(1)}s`}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNudgeOffset(0.5)}
                    title={labels.offsetLate}
                    className="px-1.5 py-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    +0.5s
                  </button>
                </div>
              </div>
            </div>
            {lrcLines.map((line, idx) => {
              const active = idx === activeLrcIdx;
              const near = activeLrcIdx >= 0 && Math.abs(idx - activeLrcIdx) === 1;
              const activeSizeClass =
                lyricsScale === 'sm'
                  ? 'text-lg sm:text-xl font-bold'
                  : lyricsScale === 'lg'
                    ? 'text-2xl sm:text-3xl font-bold'
                    : 'text-xl sm:text-2xl font-bold';
              const idleSizeClass =
                lyricsScale === 'sm'
                  ? 'text-sm sm:text-base'
                  : lyricsScale === 'lg'
                    ? 'text-lg sm:text-xl'
                    : 'text-base sm:text-lg';
              return (
                <button
                  key={`${line.timeSec}-${idx}`}
                  ref={(el) => {
                    lrcRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={() => onSeek(Math.max(0, line.timeSec - lyricsOffsetSec))}
                  className={`block w-full text-left cursor-pointer transition-all duration-200 leading-relaxed rounded-xl px-3 py-1.5 -mx-3 ${
                    active
                      ? activeSizeClass
                      : near
                        ? `${idleSizeClass} opacity-75 hover:opacity-100`
                        : `${idleSizeClass} opacity-50 hover:opacity-95`
                  }`}
                  style={{
                    color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                    backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                    borderLeft: active ? '3px solid var(--accent)' : '3px solid transparent',
                  }}
                >
                  <div>{line.text}</div>
                  {showTranslation && line.translation && (
                    <div
                      className="text-xs sm:text-sm font-normal mt-0.5 opacity-80"
                      style={{ color: active ? 'var(--text-primary)' : 'var(--text-muted)' }}
                    >
                      {line.translation}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="m-auto text-center space-y-3">
            <Disc3 className="w-10 h-10 mx-auto opacity-40" style={{ color: 'var(--text-muted)' }} />
            <p className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
              {labels.noLyrics}
            </p>
            <input
              ref={lrcInputRef}
              type="file"
              accept=".lrc,text/plain"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                void f.text().then((text) => onAttachLrc(text));
                e.target.value = '';
              }}
              className="hidden"
            />
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={isMatchingLyrics}
                onClick={onAutoMatchLyrics}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-60 hover:opacity-95 transition-opacity"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {isMatchingLyrics ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{isMatchingLyrics ? labels.autoMatching : labels.autoMatch}</span>
              </button>
              <button
                type="button"
                onClick={() => lrcInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--accent-text)',
                }}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{labels.loadLrc}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
);

const ImmersiveLyricsPanel: React.FC<ImmersiveLyricsPanelProps> = ({
  open,
  lrcContent,
  lyricsOffsetSec,
  isMatchingLyrics,
  onSeek,
  onNudgeOffset,
  onResetOffset,
  onAttachLrc,
  onAutoMatchLyrics,
  onCopyLyrics,
  labels,
}) => {
  const { currentTime } = useMusicProgress();
  const lrcLines = useMemo(() => (lrcContent ? parseLrc(lrcContent) : []), [lrcContent]);
  const activeLrcIdx = findActiveLrcIndex(lrcLines, currentTime + lyricsOffsetSec);

  return (
    <ImmersiveLyricsList
      open={open}
      lrcLines={lrcLines}
      activeLrcIdx={activeLrcIdx}
      lyricsOffsetSec={lyricsOffsetSec}
      isMatchingLyrics={isMatchingLyrics}
      onSeek={onSeek}
      onNudgeOffset={onNudgeOffset}
      onResetOffset={onResetOffset}
      onAttachLrc={onAttachLrc}
      onAutoMatchLyrics={onAutoMatchLyrics}
      onCopyLyrics={onCopyLyrics}
      labels={labels}
    />
  );
};

export const ImmersiveMusicModal: React.FC<ImmersiveMusicModalProps> = React.memo(({ open, onClose }) => {
  const { t, showToast } = useEchoShelf();
  const {
    currentTrack,
    isPlaying,
    volume,
    muted,
    repeatMode,
    cycleSleepTimer,
    eqPreset,
    cycleEqPreset,
    audioQuality,
    cycleAudioQuality,
    desktopLyricsOpen,
    toggleDesktopLyrics,
    matchingLyricsTrackId,
    autoMatchLyrics,
    isFavorite,
    toggleFavorite,
    attachLrcToCurrent,
    lyricsOffsetSec,
    nudgeLyricsOffset,
    resetLyricsOffset,
    togglePlayPause,
    playNext,
    playPrev,
    seekTo,
    setVolume,
    toggleMute,
    cycleRepeatMode,
  } = useMusicPlayer();

  const lyricsLabels = useMemo(
    () => ({
      clickToSeek: t('music.lyricsClickToSeek'),
      offsetEarly: t('music.lyricsOffsetEarly'),
      offsetReset: t('music.lyricsOffsetReset'),
      offsetLate: t('music.lyricsOffsetLate'),
      noLyrics: t('music.noLyrics'),
      loadLrc: t('music.loadLrc'),
      autoMatch: t('lyrics.autoMatchBtn'),
      autoMatching: t('lyrics.autoMatching'),
      copyLyrics: t('music.copyLyrics'),
      lyricsFontSize: t('music.lyricsFontSize'),
      bilingualOn: t('music.lyricsBilingualOn'),
      bilingualOff: t('music.lyricsBilingualOff'),
      bilingualToggle: t('music.lyricsBilingualToggle'),
    }),
    [t]
  );

  useEffect(() => {
    if (!open || !currentTrack) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'l') {
        e.preventDefault();
        toggleFavorite(currentTrack.id);
      } else if (k === 'd') {
        e.preventDefault();
        void toggleDesktopLyrics();
      } else if (k === 'r') {
        e.preventDefault();
        cycleRepeatMode();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (muted) toggleMute();
        setVolume(Math.min(1, Math.round((volume + 0.05) * 100) / 100));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setVolume(Math.max(0, Math.round((volume - 0.05) * 100) / 100));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    open,
    currentTrack,
    onClose,
    toggleFavorite,
    toggleDesktopLyrics,
    cycleRepeatMode,
    muted,
    toggleMute,
    volume,
    setVolume,
  ]);

  if (!open || !currentTrack) return null;

  const fav = isFavorite(currentTrack.id);

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-music-immersive="true"
      aria-label={t('music.immersiveTitle')}
      className="fixed inset-0 z-50 flex flex-col backdrop-blur-2xl animate-player-sheet-up overflow-hidden"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-app) 94%, transparent)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Full-bleed Ambient Cover Glow Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 transition-opacity duration-700"
        style={{
          opacity: isPlaying ? 0.9 : 0.45,
          background:
            'radial-gradient(ellipse 65% 55% at 24% 38%, color-mix(in srgb, var(--accent) 22%, transparent), transparent 72%), radial-gradient(ellipse 55% 50% at 78% 68%, color-mix(in srgb, var(--brand-coral) 16%, transparent), transparent 72%)',
        }}
      />
      {/* Top Bar */}
      <div
        className="flex items-center justify-between gap-4 px-5 sm:px-8 py-3.5 border-b"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            title={`${t('player.collapse')} (Esc)`}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-medium hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer shrink-0"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ChevronDown className="w-4 h-4" />
            <span className="hidden sm:inline">{t('player.collapse')}</span>
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold"
                style={{
                  backgroundColor: 'var(--brand-coral-soft)',
                  color: 'var(--brand-coral)',
                }}
              >
                {t('mini.channelMusic')}
              </span>
              <span
                className="text-[11px] font-semibold uppercase tracking-wider truncate"
                style={{ color: 'var(--text-muted)' }}
              >
                {t('music.immersiveTitle')}
              </span>
            </div>
            <div className="text-sm font-semibold truncate mt-0.5">{currentTrack.sourceName}</div>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span
            className="hidden lg:inline-block text-[11px] px-2.5 py-1 rounded-full border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            {t('music.immersiveShortcutsHint')}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('music.immersiveClose')}
            title={`${t('music.immersiveClose')} (Esc)`}
            className="p-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Split Stage */}
      <div className="flex-1 overflow-y-auto px-5 sm:px-10 py-6 max-w-6xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left: Vinyl Cover + Controls */}
        <div className="lg:col-span-5 flex flex-col items-center text-center space-y-6">
          <div className="relative">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-6 rounded-full blur-3xl transition-opacity duration-700"
              style={{
                background:
                  'radial-gradient(circle at 30% 30%, color-mix(in srgb, var(--brand-indigo-i2) 28%, transparent), transparent 62%), radial-gradient(circle at 75% 75%, color-mix(in srgb, var(--brand-coral) 26%, transparent), transparent 60%)',
                opacity: isPlaying ? 0.95 : 0.45,
              }}
            />
            {currentTrack.coverUrl ? (
              <img
                src={currentTrack.coverUrl}
                alt={currentTrack.title}
                className="relative z-10 w-56 h-56 sm:w-68 sm:h-68 rounded-3xl object-cover shadow-2xl border"
                style={{
                  borderColor: isPlaying ? 'var(--brand-coral)' : 'var(--border-subtle)',
                }}
              />
            ) : (
              <div
                className="relative z-10 w-56 h-56 sm:w-68 sm:h-68 rounded-full flex items-center justify-center shadow-2xl border-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: isPlaying ? 'var(--brand-coral)' : 'var(--border-subtle)',
                  color: 'var(--accent-text)',
                }}
              >
                <Disc3
                  className={`w-28 h-28 ${isPlaying ? 'animate-vinyl-spin' : 'animate-vinyl-spin animate-vinyl-paused'}`}
                />
              </div>
            )}
          </div>

          <div className="space-y-1 max-w-sm w-full">
            <div className="flex items-center justify-center gap-2">
              <h3 className="text-xl font-bold tracking-tight truncate">{currentTrack.title}</h3>
              <button
                type="button"
                onClick={() => toggleFavorite(currentTrack.id)}
                aria-label={fav ? t('music.favoriteRemove') : t('music.favoriteAdd')}
                className="p-1.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                style={{ color: fav ? 'var(--brand-coral)' : 'var(--text-muted)' }}
              >
                <Heart className={`w-5 h-5 ${fav ? 'fill-current' : ''}`} />
              </button>
            </div>
            <p className="text-sm truncate" style={{ color: 'var(--text-secondary)' }}>
              {currentTrack.artist}
              {currentTrack.album ? ` · ${currentTrack.album}` : ''}
            </p>
          </div>

          {/* Live audio spectrum */}
          <div className="flex justify-center">
            <AudioSpectrumBar isPlaying={isPlaying} className="h-7 w-56 sm:w-64" />
          </div>

          {/* Progress */}
          <ImmersiveMusicScrubber onSeek={seekTo} ariaLabel={t('mini.seekAria')} />

          {/* Row 1: Primary Centered Playback Transport */}
          <div className="flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={cycleRepeatMode}
              title={`${t('music.repeatMode')} (R)`}
              className="p-2.5 rounded-full cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{ color: repeatMode === 'list' ? 'var(--text-secondary)' : 'var(--accent-text)' }}
            >
              {repeatMode === 'one' ? (
                <Repeat1 className="w-5 h-5" />
              ) : repeatMode === 'shuffle' ? (
                <Shuffle className="w-5 h-5" />
              ) : (
                <Repeat className="w-5 h-5" />
              )}
            </button>
            <button
              type="button"
              onClick={playPrev}
              title={`${t('music.prevTrack')} (Shift+←)`}
              aria-label={t('music.prevTrack')}
              className="p-2.5 rounded-full cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            >
              <SkipBack className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => togglePlayPause()}
              title={`${isPlaying ? t('mini.pause') : t('mini.play')} (Space)`}
              aria-label={isPlaying ? t('mini.pause') : t('mini.play')}
              className="w-14 h-14 rounded-full flex items-center justify-center text-white shadow-lg cursor-pointer hover:scale-105 active:scale-95 transition-transform"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {isPlaying ? (
                <Pause className="w-6 h-6 fill-current" />
              ) : (
                <Play className="w-6 h-6 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={playNext}
              title={`${t('music.nextTrack')} (Shift+→)`}
              aria-label={t('music.nextTrack')}
              className="p-2.5 rounded-full cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            >
              <SkipForward className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => toggleFavorite(currentTrack.id)}
              title={`${fav ? t('music.favoriteRemove') : t('music.favoriteAdd')} (L)`}
              aria-label={fav ? t('music.favoriteRemove') : t('music.favoriteAdd')}
              className="p-2.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
              style={{ color: fav ? 'var(--brand-coral)' : 'var(--text-secondary)' }}
            >
              <Heart className={`w-5 h-5 ${fav ? 'fill-current' : ''}`} />
            </button>
          </div>

          {/* Row 2: Secondary Utility Pill Bar */}
          <div
            className="w-full max-w-md flex flex-wrap items-center justify-center gap-1.5 px-3 py-2 rounded-2xl border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <ImmersiveMusicSleepButton
              onCycle={cycleSleepTimer}
              title={t('music.sleepTimer')}
            />
            <button
              type="button"
              onClick={cycleAudioQuality}
              title={t('music.qualityTitle')}
              aria-label={t('music.qualityTitle')}
              className="inline-flex items-center px-2.5 py-1.5 rounded-xl text-xs font-semibold font-tabular cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={
                audioQuality === 'lossless'
                  ? {
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent-text)',
                    }
                  : { color: 'var(--text-secondary)' }
              }
            >
              {audioQuality === 'lossless'
                ? t('music.qualityLossless')
                : audioQuality === 'high'
                  ? t('music.qualityHigh')
                  : t('music.qualityStandard')}
            </button>
            <button
              type="button"
              onClick={() => void toggleDesktopLyrics()}
              title={`${t('lyrics.desktopToggle')} (D)`}
              aria-label={t('lyrics.desktopToggle')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={
                desktopLyricsOpen
                  ? {
                      backgroundColor: 'var(--brand-coral-soft)',
                      color: 'var(--brand-coral)',
                    }
                  : { color: 'var(--text-secondary)' }
              }
            >
              <span>{t('lyrics.desktopShort')}</span>
            </button>
            <button
              type="button"
              onClick={cycleEqPreset}
              title={t('music.eqTitle')}
              aria-label={t('music.eqTitle')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={
                eqPreset !== 'flat'
                  ? {
                      backgroundColor: 'var(--brand-coral-soft)',
                      color: 'var(--brand-coral)',
                      fontWeight: 600,
                    }
                  : { color: 'var(--text-secondary)' }
              }
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                {eqPreset === 'bass'
                  ? t('music.eqBass')
                  : eqPreset === 'vocal'
                    ? t('music.eqVocal')
                    : eqPreset === 'theater'
                      ? t('music.eqTheater')
                      : t('music.eqFlat')}
              </span>
            </button>
            <div className="hidden sm:flex items-center gap-1.5 pl-1.5 ml-0.5 border-l" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                onClick={toggleMute}
                title={t('music.muteToggle')}
                aria-label={t('music.muteToggle')}
                className="p-1.5 rounded-lg cursor-pointer hover:bg-[var(--bg-elevated)]"
                style={{ color: muted ? 'var(--brand-coral)' : 'var(--text-muted)' }}
              >
                {muted || volume === 0 ? (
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
                value={muted ? 0 : volume}
                aria-label={t('player.volumeAria')}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-20 echo-slider"
              />
            </div>
          </div>
        </div>

        {/* Right: Large Auto-Scrolling Synced Lyrics */}
        <ImmersiveLyricsPanel
          open={open}
          lrcContent={currentTrack.lrcContent}
          lyricsOffsetSec={lyricsOffsetSec}
          isMatchingLyrics={matchingLyricsTrackId === currentTrack.id}
          onSeek={seekTo}
          onNudgeOffset={nudgeLyricsOffset}
          onResetOffset={resetLyricsOffset}
          onAttachLrc={attachLrcToCurrent}
          onAutoMatchLyrics={() => void autoMatchLyrics(currentTrack, { skipCache: true })}
          onCopyLyrics={(plainText) => {
            void copyTextToClipboard(plainText).then((ok) => {
              if (ok) showToast(t('music.copiedLyrics'), 'success');
            });
          }}
          labels={lyricsLabels}
        />
      </div>
    </div>
  );
});
