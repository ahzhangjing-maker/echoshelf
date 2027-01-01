import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Car,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Disc3,
  FileText,
  Heart,
  ListMusic,
  Loader2,
  Moon,
  Music,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { useMusicProgress } from '../context/MusicProgressContext';
import { canDynamicallyResolveSource, isTrackStreamExpired } from '../music/core/MusicService';
import { findActiveLrcIndex, parseLrc } from '../music/musicSources';
import type { LrcLine, MusicQuality } from '../types/music';
import { formatTime } from '../utils/format';
import { copyTextToClipboard } from '../utils/exportHelper';
import { triggerHaptic } from '../utils/haptics';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { useSwipeDownDismiss } from '../hooks/useSwipeDownDismiss';
import { useHorizontalSwipeTrack } from '../hooks/useHorizontalSwipeTrack';
import {
  buildAmbientMeshBackground,
  useCoverAmbientPalette,
} from '../utils/coverPalette';
import { useSharedExpandStyle } from '../utils/sharedExpandRect';
import { InteractiveScrubber } from './player/InteractiveScrubber';
import type { QuoteCardPayload } from './QuoteCardModal';

const DriveModeModal = lazy(() =>
  import('./DriveModeModal').then((m) => ({ default: m.DriveModeModal }))
);
const MusicEqModal = lazy(() =>
  import('./music/MusicEqModal').then((m) => ({ default: m.MusicEqModal }))
);
const QuoteCardModal = lazy(() =>
  import('./QuoteCardModal').then((m) => ({ default: m.QuoteCardModal }))
);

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
    <div className="w-full space-y-1">
      <InteractiveScrubber
        value={Math.min(currentTime, maxDur)}
        max={maxDur}
        step={0.5}
        ariaLabel={ariaLabel}
        accentColor="var(--brand-coral)"
        onChange={onSeek}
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

const ImmersiveMusicLyricPreview: React.FC<{
  lrcContent?: string;
  lyricsOffsetSec: number;
  fallbackText: string;
  onClick: () => void;
}> = ({ lrcContent, lyricsOffsetSec, fallbackText, onClick }) => {
  const { currentTime } = useMusicProgress();
  const lrcLines = useMemo(() => (lrcContent ? parseLrc(lrcContent) : []), [lrcContent]);
  const activeIdx =
    lrcLines.length > 0 ? findActiveLrcIndex(lrcLines, currentTime + lyricsOffsetSec) : -1;
  const activeLine = activeIdx >= 0 ? lrcLines[activeIdx] : null;
  const text = activeLine?.text || '';
  const translation = activeLine?.translation || '';

  return (
    <button
      type="button"
      onClick={onClick}
      className="group/preview w-full my-2 px-3.5 py-2 rounded-xl border text-center cursor-pointer hover:bg-[var(--bg-elevated)] hover:border-[var(--brand-coral)] transition-colors shrink-0 min-h-[44px] flex items-center justify-between gap-2"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-surface) 75%, transparent)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="min-w-0 flex-1 flex flex-col items-center justify-center">
        <span
          className="text-xs leading-relaxed line-clamp-2"
          style={{ color: text ? 'var(--text-primary)' : 'var(--text-muted)' }}
        >
          {text || fallbackText}
        </span>
        {translation && (
          <span className="text-[11px] truncate max-w-full mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {translation}
          </span>
        )}
      </div>
      <ChevronRight
        aria-hidden="true"
        className="w-4 h-4 shrink-0 opacity-55 group-hover/preview:opacity-100 group-hover/preview:translate-x-0.5 transition-all"
        style={{ color: 'var(--text-muted)' }}
      />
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
  onShareLyricsPoster?: (selectedText: string) => void;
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
    sharePoster: string;
    selectHint: (count: number) => string;
    generatePoster: string;
    selectAtLeastOne: string;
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
  onShareLyricsPoster?: (selectedText: string) => void;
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
    onShareLyricsPoster,
    labels,
  }) => {
    const lrcRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const lrcInputRef = useRef<HTMLInputElement | null>(null);
    const [lyricsScale, setLyricsScale] = useState<LyricsScale>(loadLyricsScale);
    const [showTranslation, setShowTranslation] = useState(true);
    const [selectingPoster, setSelectingPoster] = useState(false);
    const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
    const hasTranslations = useMemo(
      () => lrcLines.some((l) => Boolean(l.translation)),
      [lrcLines]
    );

    const toggleSelectLyricLine = (idx: number) => {
      setSelectedIndices((prev) => {
        if (prev.includes(idx)) return prev.filter((i) => i !== idx);
        if (prev.length >= 4) return [...prev.slice(1), idx];
        return [...prev, idx].sort((a, b) => a - b);
      });
    };

    const startPosterSelection = () => {
      if (selectingPoster) {
        setSelectingPoster(false);
        setSelectedIndices([]);
        return;
      }
      const start = Math.max(0, activeLrcIdx >= 0 ? activeLrcIdx : 0);
      const defaults: number[] = [];
      for (let i = start; i < Math.min(lrcLines.length, start + 3); i++) {
        defaults.push(i);
      }
      setSelectedIndices(defaults);
      setSelectingPoster(true);
    };

    const confirmPosterSelection = () => {
      if (!onShareLyricsPoster) return;
      const ordered = [...selectedIndices].sort((a, b) => a - b);
      const lines = ordered
        .map((i) => lrcLines[i]?.text?.trim())
        .filter((s): s is string => Boolean(s));
      if (lines.length === 0) return;
      onShareLyricsPoster(lines.join('\n'));
      setSelectingPoster(false);
      setSelectedIndices([]);
    };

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
        className="flex-1 min-h-0 rounded-2xl border backdrop-blur-xl p-4 sm:p-6 overflow-y-auto flex flex-col shadow-sm"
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
                {onShareLyricsPoster && (
                  <button
                    type="button"
                    aria-pressed={selectingPoster}
                    onClick={startPosterSelection}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                    style={
                      selectingPoster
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
                    <Share2 className="w-3 h-3" />
                    <span>{labels.sharePoster}</span>
                  </button>
                )}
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
            {selectingPoster && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
                  color: 'var(--accent-text)',
                }}
              >
                <span className="font-medium">{labels.selectHint(selectedIndices.length)}</span>
                <button
                  type="button"
                  disabled={selectedIndices.length === 0}
                  onClick={confirmPosterSelection}
                  className="px-3 py-1 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  {labels.generatePoster}
                </button>
              </div>
            )}
            {lrcLines.map((line, idx) => {
              const active = idx === activeLrcIdx;
              const isSelectedForPoster = selectingPoster && selectedIndices.includes(idx);
              const dist = activeLrcIdx >= 0 ? Math.abs(idx - activeLrcIdx) : 99;
              const progressiveOpacity =
                active || isSelectedForPoster
                  ? 1
                  : dist === 1
                    ? 0.74
                    : dist === 2
                      ? 0.52
                      : 0.34;
              const progressiveScale =
                active || isSelectedForPoster
                  ? 1.02
                  : dist === 1
                    ? 0.98
                    : dist === 2
                      ? 0.96
                      : 0.94;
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
                  onClick={() =>
                    selectingPoster
                      ? toggleSelectLyricLine(idx)
                      : onSeek(Math.max(0, line.timeSec - lyricsOffsetSec))
                  }
                  className={`flex items-start gap-2 w-full text-left cursor-pointer transition-[transform,opacity,background-color,color] duration-300 origin-left leading-relaxed rounded-xl px-3 py-1.5 -mx-3 hover:!opacity-100 ${
                    active || isSelectedForPoster ? activeSizeClass : idleSizeClass
                  }`}
                  style={{
                    opacity: progressiveOpacity,
                    transform: `scale(${progressiveScale})`,
                    color:
                      active || isSelectedForPoster
                        ? 'var(--accent-text)'
                        : 'var(--text-secondary)',
                    backgroundColor:
                      active || isSelectedForPoster ? 'var(--accent-soft)' : 'transparent',
                    borderLeft:
                      active || isSelectedForPoster
                        ? '3px solid var(--accent)'
                        : '3px solid transparent',
                  }}
                >
                  {selectingPoster && (
                    <span
                      className="mt-1 w-4 h-4 rounded-md border flex items-center justify-center shrink-0"
                      style={{
                        borderColor: isSelectedForPoster
                          ? 'var(--accent)'
                          : 'var(--border-strong)',
                        backgroundColor: isSelectedForPoster ? 'var(--accent)' : 'transparent',
                        color: '#fff',
                      }}
                    >
                      {isSelectedForPoster && <Check className="w-3 h-3" />}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div>{line.text}</div>
                    {showTranslation && line.translation && (
                      <div
                        className="text-xs sm:text-sm font-normal mt-0.5 opacity-80"
                        style={{ color: active ? 'var(--text-primary)' : 'var(--text-muted)' }}
                      >
                        {line.translation}
                      </div>
                    )}
                  </div>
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
  onShareLyricsPoster,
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
      onShareLyricsPoster={onShareLyricsPoster}
      labels={labels}
    />
  );
};

export const ImmersiveMusicModal: React.FC<ImmersiveMusicModalProps> = React.memo(({ open, onClose }) => {
  const { t, showToast } = useEchoShelf();
  const {
    sources,
    currentTrack,
    queue,
    resolvingTrackId,
    switchingSourceId,
    refreshCurrentTrackStream,
    switchCurrentTrackSource,
    switchToNextFallbackSource,
    isPlaying,
    volume,
    muted,
    repeatMode,
    audioQuality,
    setAudioQuality,
    cycleAudioQuality,
    toggleDesktopLyrics,
    matchingLyricsTrackId,
    autoMatchLyrics,
    isFavorite,
    toggleFavorite,
    attachLrcToCurrent,
    lyricsOffsetSec,
    nudgeLyricsOffset,
    resetLyricsOffset,
    playTrack,
    removeFromQueue,
    togglePlayPause,
    playNext,
    playPrev,
    seekTo,
    setVolume,
    toggleMute,
    cycleRepeatMode,
    setSleepMinutes,
    sleepAfterCurrentTrack = false,
    toggleSleepAfterTrack,
  } = useMusicPlayer();

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [stageView, setStageView] = useState<'cover' | 'lyrics' | 'queue' | 'source'>('cover');
  const [driveModeOpen, setDriveModeOpen] = useState(false);
  const [eqModalOpen, setEqModalOpen] = useState(false);
  const [sleepMenuOpen, setSleepMenuOpen] = useState(false);
  const [lyricPosterPayload, setLyricPosterPayload] = useState<QuoteCardPayload | null>(null);
  useModalFocusTrap(open && Boolean(currentTrack), dialogRef);
  const swipeDismiss = useSwipeDownDismiss({
    enabled: stageView === 'cover',
    onDismiss: onClose,
  });
  const horizontalSwipe = useHorizontalSwipeTrack({
    enabled: stageView === 'cover',
    onPrev: playPrev,
    onNext: playNext,
  });
  const sharedExpandStyle = useSharedExpandStyle(open);
  const ambientPalette = useCoverAmbientPalette(
    currentTrack?.coverUrl,
    `${currentTrack?.title ?? ''}-${currentTrack?.artist ?? ''}`
  );

  // Reset sub-view whenever modal re-opens so previous lyrics/queue sheet never leaks across sessions
  useEffect(() => {
    if (!open) {
      setStageView('cover');
    }
  }, [open]);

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
      sharePoster: t('music.shareLyricsPoster'),
      selectHint: (count: number) => t('music.selectLyricsHint', { count }),
      generatePoster: t('music.generateLyricsPoster'),
      selectAtLeastOne: t('music.selectAtLeastOneLyric'),
    }),
    [t]
  );

  useEffect(() => {
    if (!open || !currentTrack) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (stageView !== 'cover') {
          setStageView('cover');
        } else {
          onClose();
        }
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
    stageView,
    onClose,
    toggleFavorite,
    toggleDesktopLyrics,
    cycleRepeatMode,
    muted,
    toggleMute,
    volume,
    setVolume,
  ]);

  const matchedSourceIds = useMemo(
    () => new Set((currentTrack?.alternateSources ?? []).map((a) => a.sourceId)),
    [currentTrack?.alternateSources]
  );
  const switchableSources = useMemo(
    () =>
      sources.filter(
        (src) =>
          src.enabled !== false &&
          (src.id === currentTrack?.sourceId ||
            canDynamicallyResolveSource(src) ||
            matchedSourceIds.has(src.id))
      ),
    [sources, currentTrack?.sourceId, matchedSourceIds]
  );

  if (!open || !currentTrack) return null;

  const fav = isFavorite(currentTrack.id);

  const qualityLabel =
    audioQuality === 'lossless'
      ? t('music.qualityLossless')
      : audioQuality === 'high'
        ? t('music.qualityHigh')
        : t('music.qualityStandard');

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      data-music-immersive="true"
      aria-label={t('music.immersiveTitle')}
      {...swipeDismiss.handlers}
      className="fixed inset-0 z-50 h-[100dvh] flex flex-col overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-app)',
        color: 'var(--text-primary)',
        ...sharedExpandStyle,
        ...swipeDismiss.dragStyle,
      }}
    >
      {/* Full-bleed Dynamic Cover Ambient Color Mesh */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 transition-[opacity,background] duration-700"
        style={{
          opacity: isPlaying ? 0.92 : 0.56,
          background: buildAmbientMeshBackground(ambientPalette),
        }}
      />

      {/* Unified Compact Top Bar (matches Audiobook & Podcast Player) */}
      <header
        className="flex items-center justify-between gap-2 px-3 sm:px-6 pt-safe pb-2 border-b shrink-0"
        style={{ borderColor: 'color-mix(in srgb, var(--border-subtle) 75%, transparent)' }}
      >
        <button
          type="button"
          onClick={stageView !== 'cover' ? () => setStageView('cover') : onClose}
          title={`${t('player.collapse')} (Esc)`}
          aria-label={stageView !== 'cover' ? t('player.backToCover') : t('player.collapse')}
          className="inline-flex lg:hidden items-center justify-center gap-1 min-w-[44px] min-h-[44px] px-2 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer shrink-0"
          style={{ color: 'var(--text-secondary)' }}
        >
          <ChevronDown className="w-5 h-5" />
          {stageView !== 'cover' && (
            <span className="text-xs font-medium">{t('player.backToCover')}</span>
          )}
        </button>

        <div className="flex flex-col items-center lg:items-start min-w-0 flex-1">
          <span
            aria-hidden="true"
            className="lg:hidden w-8 h-1 rounded-full mb-1 opacity-35"
            style={{ backgroundColor: 'var(--text-muted)' }}
          />
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
              style={{
                backgroundColor: 'var(--brand-coral-soft)',
                color: 'var(--brand-coral)',
              }}
            >
              <Music className="w-2.5 h-2.5" />
              <span>{t('mini.channelMusic')}</span>
            </span>
            <span className="lg:hidden text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
              {t('player.swipeDownHint')}
            </span>
          </div>
        </div>

        <div className="relative flex items-center gap-0.5 shrink-0">
          <MusicImmersiveSleepTrigger
            sleepAfterCurrentTrack={sleepAfterCurrentTrack}
            menuOpen={sleepMenuOpen}
            onToggleMenu={() => setSleepMenuOpen((v) => !v)}
            label={t('music.sleepMenuTitle')}
          />
          {sleepMenuOpen && (
            <div
              role="menu"
              aria-label={t('music.sleepMenuTitle')}
              className="absolute right-0 top-full mt-1.5 w-44 rounded-2xl border p-1.5 shadow-xl z-40 space-y-0.5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {toggleSleepAfterTrack && (
                <button
                  type="button"
                  onClick={() => {
                    toggleSleepAfterTrack();
                    setSleepMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs cursor-pointer hover:bg-[var(--bg-elevated)]"
                  style={{
                    color: sleepAfterCurrentTrack ? 'var(--accent-text)' : 'var(--text-primary)',
                    backgroundColor: sleepAfterCurrentTrack ? 'var(--accent-soft)' : undefined,
                  }}
                >
                  <span>{t('music.sleepAfterTrack')}</span>
                  {sleepAfterCurrentTrack && <Check className="w-3.5 h-3.5" />}
                </button>
              )}
              {[15, 30, 60].map((min) => (
                <button
                  key={min}
                  type="button"
                  onClick={() => {
                    setSleepMinutes(min);
                    setSleepMenuOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-xl text-xs cursor-pointer hover:bg-[var(--bg-elevated)]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {t('music.sleepMinOption', { min })}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setSleepMinutes(null);
                  if (sleepAfterCurrentTrack) toggleSleepAfterTrack?.();
                  setSleepMenuOpen(false);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-xl text-xs cursor-pointer hover:bg-[var(--bg-elevated)]"
                style={{ color: 'var(--text-muted)' }}
              >
                {t('player.toggleOff')}
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => setEqModalOpen(true)}
            aria-label={t('music.eqPanelTitle')}
            title={t('music.eqTitle')}
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors shrink-0"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Sliders className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setDriveModeOpen(true)}
            aria-label={t('drive.enterBtn')}
            title={t('drive.enterBtn')}
            className="inline-flex lg:hidden items-center justify-center min-w-[44px] min-h-[44px] rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors shrink-0"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Car className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('music.immersiveClose')}
            title={`${t('music.immersiveClose')} (Esc)`}
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors shrink-0"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Unified Responsive Stage: Mobile Single-Column Toggle ↔ Desktop Widescreen Two-Column Split */}
      <div className="relative z-10 flex-1 min-h-0 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 sm:py-5 lg:py-6 pb-safe grid grid-cols-1 lg:grid-cols-[minmax(340px,420px)_1fr] gap-6 lg:gap-10 items-center overflow-hidden">
        {/* Left Column: Cover + Metadata + Scrubber + Transport + Desktop Volume + Toolbar */}
        <div
          className={`${
            stageView === 'cover' ? 'flex' : 'hidden lg:flex'
          } flex-col items-center justify-between h-full min-h-0 w-full max-w-lg mx-auto overflow-hidden`}
        >
          {/* 1. Centered Adaptive Square Cover (Pause Scale + Horizontal Swipe Track Switch + Tap to Lyrics) */}
          <div className="relative flex-1 min-h-0 flex items-center justify-center w-full py-1 touch-pan-y">
            {horizontalSwipe.directionHint && (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-10 px-2.5 py-1 rounded-full text-[11px] font-semibold shadow-md backdrop-blur-md transition-opacity ${
                  horizontalSwipe.directionHint === 'next' ? 'right-1' : 'left-1'
                }`}
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--bg-surface) 88%, transparent)',
                  color: 'var(--accent-text)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {horizontalSwipe.directionHint === 'next' ? t('music.nextTrack') : t('music.prevTrack')}
              </div>
            )}
            <div
              {...horizontalSwipe.handlers}
              style={horizontalSwipe.swipeTransformStyle}
              className="will-change-transform"
            >
              <button
                type="button"
                onClick={() => {
                  if (horizontalSwipe.consumeSuppressClick()) return;
                  setStageView('lyrics');
                }}
                aria-label={t('player.tapToViewLyrics')}
                className="echo-cover-scale group relative w-44 h-44 sm:w-56 sm:h-56 lg:w-64 lg:h-64 max-h-[28dvh] max-w-[28dvh] sm:max-h-[34dvh] sm:max-w-[34dvh] lg:max-h-[36dvh] lg:max-w-[36dvh] aspect-square rounded-2xl overflow-hidden border cursor-pointer"
                style={{
                  borderColor: isPlaying ? 'var(--brand-coral)' : 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  transform: isPlaying ? 'scale(1)' : 'scale(0.85)',
                  boxShadow: isPlaying
                    ? `0 24px 48px -12px color-mix(in srgb, ${ambientPalette[0]} 42%, rgba(0,0,0,0.45))`
                    : '0 8px 20px -8px rgba(0,0,0,0.22)',
                  transition:
                    'transform 360ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 360ms ease, border-color 300ms ease',
                }}
              >
                {currentTrack.coverUrl ? (
                  <img
                    src={currentTrack.coverUrl}
                    alt={currentTrack.title}
                    draggable={false}
                    className="w-full h-full object-cover select-none"
                  />
                ) : (
                  <div
                    className="w-full h-full flex items-center justify-center"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    <Disc3
                      className={`w-24 h-24 ${isPlaying ? 'animate-vinyl-spin' : 'animate-vinyl-spin animate-vinyl-paused'}`}
                    />
                  </div>
                )}
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 py-1.5 text-[10px] font-medium text-white bg-black/45 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  {t('player.tapToViewLyrics')}
                </span>
              </button>
            </div>
          </div>

          {/* 2. Title + Artist / Album + Active Source Pill */}
          <div className="w-full text-center space-y-1 shrink-0 mt-1">
            <h3 className="font-serif-editorial text-lg sm:text-xl font-bold leading-snug line-clamp-1">
              {currentTrack.title}
            </h3>
            <p className="text-xs sm:text-sm truncate" style={{ color: 'var(--text-secondary)' }}>
              {currentTrack.artist}
              {currentTrack.album ? ` · ${currentTrack.album}` : ''}
            </p>
            <div className="flex items-center justify-center pt-0.5">
              <button
                type="button"
                onClick={() => setStageView('source')}
                title={t('music.switchSourceTitle')}
                aria-label={t('music.switchSourceTitle')}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors max-w-[260px]"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--accent-soft) 72%, transparent)',
                  borderColor: 'color-mix(in srgb, var(--accent) 32%, transparent)',
                  color: 'var(--accent-text)',
                }}
              >
                {resolvingTrackId === currentTrack.id || switchingSourceId ? (
                  <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                ) : (
                  <Radio className="w-3 h-3 shrink-0" />
                )}
                <span className="truncate">{currentTrack.sourceName}</span>
                {matchedSourceIds.size > 0 && (
                  <span
                    className="px-1.5 py-0 rounded-full text-[10px] font-semibold font-tabular shrink-0"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: '#fff',
                    }}
                  >
                    +{matchedSourceIds.size}
                  </span>
                )}
                <ArrowLeftRight className="w-3 h-3 opacity-75 shrink-0" />
              </button>
            </div>
          </div>

          {/* 3. Minimal 1–2 Line Current Lyric Preview (Tap to expand full lyrics) */}
          <ImmersiveMusicLyricPreview
            lrcContent={currentTrack.lrcContent}
            lyricsOffsetSec={lyricsOffsetSec}
            fallbackText={t('player.tapToViewLyrics')}
            onClick={() => setStageView('lyrics')}
          />

          {/* 4. Unified Progress Bar */}
          <div className="w-full shrink-0 my-1.5">
            <ImmersiveMusicScrubber onSeek={seekTo} ariaLabel={t('mini.seekAria')} />
          </div>

          {/* 5. Centered Primary Transport Controls (Prev / Play-Pause / Next; >=44x44px hit targets) */}
          <div className="flex items-center justify-center gap-6 sm:gap-8 my-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                playPrev();
              }}
              title={`${t('music.prevTrack')} (Shift+←)`}
              aria-label={t('music.prevTrack')}
              className="flex items-center justify-center min-w-[48px] min-h-[48px] rounded-full cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{ color: 'var(--text-primary)' }}
            >
              <SkipBack className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                togglePlayPause();
              }}
              title={`${isPlaying ? t('mini.pause') : t('mini.play')} (Space)`}
              aria-label={isPlaying ? t('mini.pause') : t('mini.play')}
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center text-white shadow-lg cursor-pointer hover:scale-105 active:scale-95 transition-transform"
              style={{ backgroundColor: 'var(--brand-coral)' }}
            >
              {isPlaying ? (
                <Pause className="w-7 h-7 fill-current" />
              ) : (
                <Play className="w-7 h-7 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                playNext();
              }}
              title={`${t('music.nextTrack')} (Shift+→)`}
              aria-label={t('music.nextTrack')}
              className="flex items-center justify-center min-w-[48px] min-h-[48px] rounded-full cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{ color: 'var(--text-primary)' }}
            >
              <SkipForward className="w-6 h-6" />
            </button>
          </div>

          {/* Desktop Volume Slider */}
          <div className="hidden lg:flex items-center gap-2.5 w-full max-w-[240px] mx-auto mb-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleMute}
              title={t('music.muteToggle')}
              aria-label={t('music.muteToggle')}
              className="flex items-center justify-center w-7 h-7 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer shrink-0"
              style={{ color: 'var(--text-secondary)' }}
            >
              {muted || volume === 0 ? (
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
              value={muted ? 0 : volume}
              onChange={(e) => {
                if (muted) toggleMute();
                setVolume(Number(e.target.value));
              }}
              aria-label={t('player.volumeAria')}
              className="flex-1 echo-slider cursor-pointer"
            />
            <span
              className="text-[11px] font-tabular w-8 text-right shrink-0"
              style={{ color: 'var(--text-muted)' }}
            >
              {Math.round((muted ? 0 : volume) * 100)}%
            </span>
          </div>

          {/* 6. Unified Bottom Single-Row 5-Icon Toolbar (Quality · Repeat · Lyrics · Favorite · Queue) */}
          <div
            className="w-full grid grid-cols-5 gap-1 pt-2 border-t shrink-0"
            style={{ borderColor: 'color-mix(in srgb, var(--border-subtle) 75%, transparent)' }}
          >
            {/* Slot 1: Quality / Source */}
            <button
              type="button"
              onClick={cycleAudioQuality}
              title={t('music.qualityTitle')}
              aria-label={t('music.qualityTitle')}
              className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl text-[10px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{
                color: audioQuality === 'lossless' ? 'var(--accent-text)' : 'var(--text-secondary)',
              }}
            >
              <Sparkles className="w-4 h-4" />
              <span className="truncate max-w-full">{qualityLabel}</span>
            </button>

            {/* Slot 2: Repeat / Shuffle */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                cycleRepeatMode();
              }}
              title={`${t('music.repeatMode')} (R)`}
              aria-label={t('music.repeatMode')}
              className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl text-[10px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{
                color: repeatMode === 'list' ? 'var(--text-secondary)' : 'var(--accent-text)',
              }}
            >
              {repeatMode === 'one' ? (
                <Repeat1 className="w-4 h-4" />
              ) : repeatMode === 'shuffle' ? (
                <Shuffle className="w-4 h-4" />
              ) : (
                <Repeat className="w-4 h-4" />
              )}
              <span className="truncate max-w-full">{t('player.toolRepeat')}</span>
            </button>

            {/* Slot 3: Full Lyrics */}
            <button
              type="button"
              onClick={() => setStageView('lyrics')}
              className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl text-[10px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{ color: 'var(--text-secondary)' }}
            >
              <FileText className="w-4 h-4" />
              <span className="truncate max-w-full">{t('player.toolLyrics')}</span>
            </button>

            {/* Slot 4: Favorite */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic(fav ? 'light' : 'success');
                toggleFavorite(currentTrack.id);
              }}
              title={`${fav ? t('music.favoriteRemove') : t('music.favoriteAdd')} (L)`}
              aria-label={fav ? t('music.favoriteRemove') : t('music.favoriteAdd')}
              className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl text-[10px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{ color: fav ? 'var(--brand-coral)' : 'var(--text-secondary)' }}
            >
              <Heart className={`w-4 h-4 ${fav ? 'fill-current' : ''}`} />
              <span className="truncate max-w-full">{t('player.toolFavorite')}</span>
            </button>

            {/* Slot 5: Queue */}
            <button
              type="button"
              onClick={() => setStageView('queue')}
              className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl text-[10px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ListMusic className="w-4 h-4" />
              <span className="truncate max-w-full">{t('player.toolQueue')}</span>
            </button>
          </div>
        </div>

        {/* Right Column: Persistent Switchable Lyrics / Queue / Source Panel on lg+, Full-stage on <lg */}
        <div
          className={`${
            stageView !== 'cover' ? 'flex' : 'hidden lg:flex'
          } flex-col h-full min-h-0 w-full gap-3 overflow-hidden`}
        >
          {/* Desktop Widescreen Right-Column Tab Switcher */}
          <div
            className="hidden lg:flex items-center gap-1 p-1 rounded-2xl border shrink-0 self-start"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--bg-surface) 80%, transparent)',
              borderColor: 'var(--border-subtle)',
            }}
            role="tablist"
          >
            {(
              [
                { id: 'lyrics', label: t('player.toolLyrics'), icon: FileText },
                { id: 'queue', label: `${t('music.queueTitle')} (${queue.length})`, icon: ListMusic },
                { id: 'source', label: t('music.switchSourceTitle'), icon: ArrowLeftRight },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = (stageView === 'cover' ? 'lyrics' : stageView) === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStageView(tab.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors"
                  style={
                    active
                      ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)', fontWeight: 600 }
                      : { color: 'var(--text-secondary)' }
                  }
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {(stageView === 'cover' || stageView === 'lyrics') ? (
            <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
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
                onShareLyricsPoster={(selectedText) => {
                  setLyricPosterPayload({
                    excerpt: selectedText,
                    bookTitle: currentTrack.title,
                    author: currentTrack.artist,
                    chapterTitle: currentTrack.album || currentTrack.sourceName,
                  });
                }}
                labels={lyricsLabels}
              />
              <div className="flex lg:hidden items-center justify-between gap-3 shrink-0 pt-1">
                <button
                  type="button"
                  onClick={() => setStageView('cover')}
                  className="px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {t('player.backToCover')}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={playPrev}
                    aria-label={t('music.prevTrack')}
                    className="flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => togglePlayPause()}
                    aria-label={isPlaying ? t('mini.pause') : t('mini.play')}
                    className="flex items-center justify-center w-11 h-11 rounded-full text-white cursor-pointer"
                    style={{ backgroundColor: 'var(--brand-coral)' }}
                  >
                    {isPlaying ? (
                      <Pause className="w-5 h-5 fill-current" />
                    ) : (
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={playNext}
                    aria-label={t('music.nextTrack')}
                    className="flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ) : stageView === 'source' ? (
            <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
              <div className="flex lg:hidden items-center justify-between shrink-0">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <ArrowLeftRight className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                  <span>{t('music.switchSourceTitle')}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setStageView('cover')}
                  className="px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {t('player.backToCover')}
                </button>
              </div>

          {/* Active Source Status & Quick Actions */}
          <div
            className="rounded-2xl border p-3.5 space-y-3 shrink-0"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  {t('music.currentSourceLabel')}
                </div>
                <div className="text-sm font-semibold truncate mt-0.5">
                  {currentTrack.sourceName}
                </div>
                <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {(() => {
                    const activeSrc = sources.find((s) => s.id === currentTrack.sourceId);
                    if (!canDynamicallyResolveSource(activeSrc)) {
                      return t('music.streamStatusDirect');
                    }
                    if (isTrackStreamExpired(currentTrack)) {
                      return t('music.streamStatusExpired');
                    }
                    const mins = currentTrack.expiresAt
                      ? Math.max(1, Math.round((currentTrack.expiresAt - Date.now()) / 60_000))
                      : 15;
                    return t('music.streamStatusValid', { min: mins });
                  })()}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={Boolean(switchingSourceId)}
                  onClick={() => void refreshCurrentTrackStream()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-50 transition-colors"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${switchingSourceId === 'refresh' ? 'animate-spin' : ''}`}
                  />
                  <span>{t('music.refreshStreamBtn')}</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(switchingSourceId) || switchableSources.length <= 1}
                  onClick={() => void switchToNextFallbackSource()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer hover:opacity-95 disabled:opacity-50 transition-opacity"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  {switchingSourceId === 'auto' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                  )}
                  <span>{t('music.autoFallbackBtn')}</span>
                </button>
              </div>
            </div>

            {/* Quality Segmented Selector */}
            <div className="flex items-center gap-1.5 pt-1 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              {(['standard', 'high', 'lossless'] as MusicQuality[]).map((q) => {
                const active = audioQuality === q;
                const label =
                  q === 'lossless'
                    ? t('music.qualityLossless')
                    : q === 'high'
                      ? t('music.qualityHigh')
                      : t('music.qualityStandard');
                return (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setAudioQuality(q)}
                    className="flex-1 py-1.5 px-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors"
                    style={
                      active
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
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Switchable Enabled Sources List */}
          <div
            className="flex-1 min-h-0 overflow-y-auto rounded-2xl border divide-y px-3"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {switchableSources.length === 0 ? (
              <p className="py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                {t('music.noOtherSources')}
              </p>
            ) : (
              switchableSources.map((src) => {
                const isCurrent = src.id === currentTrack.sourceId;
                const isSwitching = switchingSourceId === src.id;
                const isMatched = !isCurrent && matchedSourceIds.has(src.id);
                return (
                  <button
                    key={src.id}
                    type="button"
                    disabled={Boolean(switchingSourceId)}
                    onClick={() => {
                      void switchCurrentTrackSource(src.id).then((ok) => {
                        if (ok) setStageView('cover');
                      });
                    }}
                    className="w-full flex items-center justify-between gap-2.5 py-2.5 text-left cursor-pointer hover:opacity-85 disabled:opacity-60"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="text-xs font-semibold truncate"
                          style={{
                            color: isCurrent ? 'var(--accent-text)' : 'var(--text-primary)',
                          }}
                        >
                          {src.name}
                        </span>
                        {isMatched && (
                          <span
                            className="px-1.5 py-0.5 rounded-full text-[10px] font-medium shrink-0"
                            style={{
                              backgroundColor: 'var(--accent-soft)',
                              color: 'var(--accent-text)',
                            }}
                          >
                            {t('music.sourceMatchedBadge')}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {src.pluginFormat ? src.pluginFormat.toUpperCase() : src.type}
                        {src.version ? ` · v${src.version}` : ''}
                      </div>
                    </div>
                    <div className="shrink-0">
                      {isSwitching ? (
                        <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--accent)' }} />
                      ) : isCurrent ? (
                        <Check className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                      ) : (
                        <span
                          className="text-[11px] font-medium px-2 py-0.5 rounded-lg border"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {t('music.switchSourceBtn')}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
              <div className="flex lg:hidden items-center justify-between shrink-0">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <ListMusic className="w-4 h-4" style={{ color: 'var(--brand-coral)' }} />
                  <span>
                    {t('music.queueTitle')} ({queue.length})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setStageView('cover')}
                  className="px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {t('player.backToCover')}
                </button>
              </div>
          <div
            className="flex-1 min-h-0 overflow-y-auto rounded-2xl border divide-y px-3"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {queue.length === 0 ? (
              <p className="py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                {t('music.queueEmpty')}
              </p>
            ) : (
              queue.map((qTrack, idx) => {
                const isCur = qTrack.id === currentTrack.id;
                return (
                  <div
                    key={qTrack.id}
                    className="flex items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        playTrack(qTrack, queue);
                        setStageView('cover');
                      }}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <span
                        className="w-5 text-center font-tabular shrink-0 font-semibold"
                        style={{ color: isCur ? 'var(--brand-coral)' : 'var(--text-muted)' }}
                      >
                        {isCur ? '▶' : idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div
                          className="truncate font-medium"
                          style={{ color: isCur ? 'var(--accent-text)' : 'var(--text-primary)' }}
                        >
                          {qTrack.title}
                        </div>
                        <div className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {qTrack.artist}
                        </div>
                      </div>
                    </button>
                    {!isCur && (
                      <button
                        type="button"
                        onClick={() => removeFromQueue(qTrack.id)}
                        aria-label={t('music.removeFromQueue')}
                        className="p-2 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
              </div>
            </div>
          )}
        </div>
      </div>
      {lyricPosterPayload && (
        <Suspense fallback={null}>
          <QuoteCardModal
            payload={lyricPosterPayload}
            onClose={() => setLyricPosterPayload(null)}
          />
        </Suspense>
      )}
      {eqModalOpen && (
        <Suspense fallback={null}>
          <MusicEqModal open={eqModalOpen} onClose={() => setEqModalOpen(false)} />
        </Suspense>
      )}
      {driveModeOpen && (
        <Suspense fallback={null}>
          <MusicDriveModeBridge
            title={currentTrack.title}
            subtitle={`${currentTrack.artist}${currentTrack.album ? ` · ${currentTrack.album}` : ''}`}
            isPlaying={isPlaying}
            onTogglePlay={() => togglePlayPause()}
            onPrev={playPrev}
            onNext={playNext}
            onClose={() => setDriveModeOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
});

const MusicImmersiveSleepTrigger: React.FC<{
  sleepAfterCurrentTrack: boolean;
  menuOpen: boolean;
  onToggleMenu: () => void;
  label: string;
}> = ({ sleepAfterCurrentTrack, menuOpen, onToggleMenu, label }) => {
  const { sleepRemainingSec } = useMusicProgress();
  const isActive = sleepAfterCurrentTrack || sleepRemainingSec !== null;
  return (
    <button
      type="button"
      onClick={onToggleMenu}
      aria-expanded={menuOpen}
      aria-label={label}
      title={label}
      className="inline-flex items-center justify-center gap-1 min-w-[44px] min-h-[44px] px-2 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors shrink-0"
      style={{
        color: isActive ? 'var(--accent-text)' : 'var(--text-secondary)',
        backgroundColor: isActive ? 'var(--accent-soft)' : undefined,
      }}
    >
      <Moon className="w-4 h-4" />
      {sleepRemainingSec !== null && (
        <span className="text-[10px] font-tabular font-semibold">
          {formatTime(sleepRemainingSec)}
        </span>
      )}
    </button>
  );
};

const MusicDriveModeBridge: React.FC<{
  title: string;
  subtitle: string;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}> = ({ title, subtitle, isPlaying, onTogglePlay, onPrev, onNext, onClose }) => {
  const { currentTime, duration } = useMusicProgress();
  return (
    <DriveModeModal
      open
      kind="music"
      title={title}
      subtitle={subtitle}
      isPlaying={isPlaying}
      currentTime={currentTime}
      duration={duration}
      onTogglePlay={onTogglePlay}
      onPrevOrRewind={onPrev}
      onNextOrForward={onNext}
      onClose={onClose}
    />
  );
};
