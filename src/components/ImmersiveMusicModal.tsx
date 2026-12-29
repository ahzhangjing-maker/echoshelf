import type React from 'react';
import { useEffect, useMemo, useRef } from 'react';
import {
  Disc3,
  FileText,
  Heart,
  Moon,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { useMusicProgress } from '../context/MusicProgressContext';
import { findActiveLrcIndex, parseLrc } from '../music/musicSources';
import { formatTime } from '../utils/format';

interface ImmersiveMusicModalProps {
  open: boolean;
  onClose: () => void;
}

export const ImmersiveMusicModal: React.FC<ImmersiveMusicModalProps> = ({ open, onClose }) => {
  const { t } = useEchoShelf();
  const {
    currentTrack,
    isPlaying,
    volume,
    muted,
    repeatMode,
    cycleSleepTimer,
    eqPreset,
    cycleEqPreset,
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
  const { currentTime, duration, sleepRemainingSec } = useMusicProgress();

  const lrcRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const lrcInputRef = useRef<HTMLInputElement | null>(null);

  const lrcLines = useMemo(
    () => (currentTrack?.lrcContent ? parseLrc(currentTrack.lrcContent) : []),
    [currentTrack?.lrcContent]
  );

  const activeLrcIdx = useMemo(
    () => findActiveLrcIndex(lrcLines, currentTime + lyricsOffsetSec),
    [lrcLines, currentTime, lyricsOffsetSec]
  );

  useEffect(() => {
    if (!open || activeLrcIdx < 0) return;
    const el = lrcRefs.current[activeLrcIdx];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [open, activeLrcIdx]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !currentTrack) return null;

  const fav = isFavorite(currentTrack.id);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('music.immersiveTitle')}
      className="fixed inset-0 z-50 flex flex-col backdrop-blur-2xl"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-app) 96%, transparent)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Top Bar */}
      <div
        className="flex items-center justify-between px-5 sm:px-8 py-4 border-b"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="min-w-0">
          <div
            className="text-xs font-medium uppercase tracking-wider"
            style={{ color: 'var(--brand-coral)' }}
          >
            {t('music.immersiveTitle')}
          </div>
          <div className="text-sm font-semibold truncate mt-0.5">{currentTrack.sourceName}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('music.immersiveClose')}
          className="p-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
          style={{ color: 'var(--text-secondary)' }}
        >
          <X className="w-5 h-5" />
        </button>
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
                  color: 'var(--accent)',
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

          {/* Progress */}
          <div className="w-full max-w-sm space-y-2">
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 100}
              value={Math.min(currentTime, duration > 0 ? duration : 100)}
              onChange={(e) => seekTo(Number(e.target.value))}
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

          {/* Transport */}
          <div className="flex items-center justify-center gap-3.5 flex-wrap">
            <button
              type="button"
              onClick={cycleRepeatMode}
              title={t('music.repeatMode')}
              className="p-2 rounded-xl cursor-pointer hover:bg-[var(--bg-elevated)]"
              style={{ color: repeatMode === 'list' ? 'var(--text-secondary)' : 'var(--accent)' }}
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
              aria-label={t('music.prevTrack')}
              className="p-2.5 rounded-xl cursor-pointer hover:bg-[var(--bg-elevated)]"
            >
              <SkipBack className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => togglePlayPause()}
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
              aria-label={t('music.nextTrack')}
              className="p-2.5 rounded-xl cursor-pointer hover:bg-[var(--bg-elevated)]"
            >
              <SkipForward className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={cycleSleepTimer}
              title={t('music.sleepTimer')}
              aria-label={t('music.sleepTimer')}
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
              <SlidersHorizontal className="w-4 h-4" />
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
            <div className="hidden sm:flex items-center gap-1.5 ml-1">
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
        <div
          className="lg:col-span-7 rounded-3xl border p-6 sm:p-8 h-[46vh] lg:h-[64vh] overflow-y-auto flex flex-col"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {lrcLines.length > 0 ? (
            <div className="space-y-4 my-auto">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('music.lyricsClickToSeek')}
                </span>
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
                    onClick={() => nudgeLyricsOffset(-0.5)}
                    title={t('music.lyricsOffsetEarly')}
                    className="px-1.5 py-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    -0.5s
                  </button>
                  <button
                    type="button"
                    onClick={resetLyricsOffset}
                    title={t('music.lyricsOffsetReset')}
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
                    onClick={() => nudgeLyricsOffset(0.5)}
                    title={t('music.lyricsOffsetLate')}
                    className="px-1.5 py-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    +0.5s
                  </button>
                </div>
              </div>
              {lrcLines.map((line, idx) => {
                const active = idx === activeLrcIdx;
                return (
                  <button
                    key={`${line.timeSec}-${idx}`}
                    ref={(el) => {
                      lrcRefs.current[idx] = el;
                    }}
                    type="button"
                    onClick={() => seekTo(Math.max(0, line.timeSec - lyricsOffsetSec))}
                    className={`block w-full text-left cursor-pointer transition-all duration-200 leading-relaxed ${
                      active
                        ? 'text-xl sm:text-2xl font-bold'
                        : 'text-base sm:text-lg opacity-65 hover:opacity-100'
                    }`}
                    style={{
                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    {line.text}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="m-auto text-center space-y-3">
              <Disc3 className="w-10 h-10 mx-auto opacity-40" style={{ color: 'var(--text-muted)' }} />
              <p className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
                {t('music.noLyrics')}
              </p>
              <input
                ref={lrcInputRef}
                type="file"
                accept=".lrc,text/plain"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  void f.text().then((text) => attachLrcToCurrent(text));
                  e.target.value = '';
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => lrcInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--accent)',
                }}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{t('music.loadLrc')}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
