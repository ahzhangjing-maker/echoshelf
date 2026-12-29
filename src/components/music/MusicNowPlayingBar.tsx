import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Disc3,
  FileText,
  Heart,
  ListMusic,
  Maximize2,
  Moon,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../../context/EchoShelfContext';
import { useMusicPlayer } from '../../context/MusicPlayerContext';
import { useMusicProgress } from '../../context/MusicProgressContext';
import { findActiveLrcIndex, parseLrc } from '../../music/musicSources';
import type { LrcLine, MusicTrack } from '../../types/music';
import { formatTime } from '../../utils/format';

interface MusicNowPlayingBarProps {
  filteredTracks: MusicTrack[];
  onPickLrcFile: () => void;
}

/**
 * Isolated now-playing card + synced lyrics preview + collapsible queue drawer.
 * Subscribes to MusicProgressContext here so 4-10Hz audio timeupdate ticks never
 * re-render the surrounding MusicView track list or source filters.
 */
const NowPlayingSleepButton: React.FC<{ onCycle: () => void; title: string }> = ({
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
      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-tabular cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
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
      <Moon className="w-3.5 h-3.5" />
      {sleepRemainingSec !== null && <span>{formatTime(sleepRemainingSec)}</span>}
    </button>
  );
};

const NowPlayingScrubber: React.FC<{ onSeek: (sec: number) => void }> = ({ onSeek }) => {
  const { currentTime, duration } = useMusicProgress();
  const maxDur = duration > 0 ? duration : 100;
  return (
    <div
      className="flex items-center gap-2 text-[11px] font-tabular"
      style={{ color: 'var(--text-muted)' }}
    >
      <span>{formatTime(currentTime)}</span>
      <input
        type="range"
        min={0}
        max={maxDur}
        value={Math.min(currentTime, maxDur)}
        onChange={(e) => onSeek(Number(e.target.value))}
        className="flex-1 echo-slider"
      />
      <span>{duration > 0 ? formatTime(duration) : '--:--'}</span>
    </div>
  );
};

const NowPlayingLyricsList = React.memo<{
  lrcLines: LrcLine[];
  activeLrcIdx: number;
  onSeek: (sec: number) => void;
  onPickLrcFile: () => void;
  noLyricsLabel: string;
  loadLrcLabel: string;
}>(({ lrcLines, activeLrcIdx, onSeek, onPickLrcFile, noLyricsLabel, loadLrcLabel }) => {
  const lrcLineRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (activeLrcIdx < 0) return;
    const el = lrcLineRefs.current[activeLrcIdx];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeLrcIdx]);

  return (
    <div
      className="lg:col-span-3 rounded-xl px-3 py-2 max-h-24 overflow-y-auto text-xs space-y-1"
      style={{ backgroundColor: 'var(--bg-app)' }}
    >
      {lrcLines.length > 0 ? (
        lrcLines.map((line, i) => (
          <button
            key={`${line.timeSec}-${i}`}
            ref={(el) => {
              lrcLineRefs.current[i] = el;
            }}
            type="button"
            onClick={() => onSeek(line.timeSec)}
            className="block w-full text-left truncate cursor-pointer transition-colors"
            style={{
              color: i === activeLrcIdx ? 'var(--accent)' : 'var(--text-muted)',
              fontWeight: i === activeLrcIdx ? 600 : 400,
            }}
          >
            {line.text}
          </button>
        ))
      ) : (
        <div className="flex items-center justify-between gap-2">
          <span style={{ color: 'var(--text-muted)' }}>{noLyricsLabel}</span>
          <button
            type="button"
            onClick={onPickLrcFile}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] shrink-0"
            style={{ color: 'var(--accent)' }}
          >
            <FileText className="w-3 h-3" />
            <span>{loadLrcLabel}</span>
          </button>
        </div>
      )}
    </div>
  );
});

const NowPlayingLyricsPreview: React.FC<{
  lrcContent?: string;
  lyricsOffsetSec: number;
  onSeek: (sec: number) => void;
  onPickLrcFile: () => void;
  noLyricsLabel: string;
  loadLrcLabel: string;
}> = ({ lrcContent, lyricsOffsetSec, onSeek, onPickLrcFile, noLyricsLabel, loadLrcLabel }) => {
  const { currentTime } = useMusicProgress();
  const lrcLines = useMemo(() => (lrcContent ? parseLrc(lrcContent) : []), [lrcContent]);
  const activeLrcIdx = findActiveLrcIndex(lrcLines, currentTime + lyricsOffsetSec);

  return (
    <NowPlayingLyricsList
      lrcLines={lrcLines}
      activeLrcIdx={activeLrcIdx}
      onSeek={onSeek}
      onPickLrcFile={onPickLrcFile}
      noLyricsLabel={noLyricsLabel}
      loadLrcLabel={loadLrcLabel}
    />
  );
};

export const MusicNowPlayingBar: React.FC<MusicNowPlayingBarProps> = React.memo(({
  filteredTracks,
  onPickLrcFile,
}) => {
  const { t } = useEchoShelf();
  const {
    queue,
    isFavorite,
    toggleFavorite,
    currentTrackId,
    currentTrack,
    isPlaying,
    volume,
    muted,
    repeatMode,
    openImmersive,
    cycleSleepTimer,
    playTrack,
    removeFromQueue,
    lyricsOffsetSec,
    togglePlayPause,
    playNext,
    playPrev,
    seekTo,
    setVolume,
    toggleMute,
    cycleRepeatMode,
  } = useMusicPlayer();

  const [showQueue, setShowQueue] = useState(false);

  if (!currentTrack) return null;

  return (
    <div
      className="relative overflow-hidden rounded-2xl border p-4 space-y-3"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: isPlaying
          ? 'color-mix(in srgb, var(--brand-coral) 38%, var(--border-subtle))'
          : 'var(--border-subtle)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      {isPlaying && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[2px]"
          style={{
            background: 'linear-gradient(90deg, var(--accent) 0%, var(--brand-coral) 100%)',
          }}
        />
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div className="lg:col-span-5 flex items-center gap-3.5 min-w-0">
          <button
            type="button"
            onClick={openImmersive}
            title={t('music.immersiveOpen')}
            aria-label={t('music.immersiveOpen')}
            className="relative shrink-0 cursor-pointer group"
          >
            {currentTrack.coverUrl ? (
              <img
                src={currentTrack.coverUrl}
                alt={currentTrack.title}
                className="w-14 h-14 rounded-xl object-cover border group-hover:opacity-90 transition-opacity"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            ) : (
              <div
                className="w-14 h-14 rounded-xl flex items-center justify-center group-hover:opacity-90 transition-opacity"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <Disc3 className={`w-7 h-7 ${isPlaying ? 'animate-spin' : ''}`} />
              </div>
            )}
            <span
              className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center text-white shadow opacity-90 group-hover:scale-110 transition-transform"
              style={{ backgroundColor: 'var(--brand-coral)' }}
            >
              <Maximize2 className="w-2.5 h-2.5" />
            </span>
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm truncate">{currentTrack.title}</span>
              <button
                type="button"
                onClick={() => toggleFavorite(currentTrack.id)}
                aria-label={
                  isFavorite(currentTrack.id)
                    ? t('music.favoriteRemove')
                    : t('music.favoriteAdd')
                }
                className="p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0 transition-colors"
                style={{
                  color: isFavorite(currentTrack.id)
                    ? 'var(--brand-coral)'
                    : 'var(--text-muted)',
                }}
              >
                <Heart
                  className={`w-4 h-4 ${isFavorite(currentTrack.id) ? 'fill-current' : ''}`}
                />
              </button>
            </div>
            <div className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
              {currentTrack.artist}
              {currentTrack.album ? ` · ${currentTrack.album}` : ''}
            </div>
            <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
              {currentTrack.sourceName}
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 space-y-2">
          <div className="flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={cycleRepeatMode}
              title={t('music.repeatMode')}
              className="p-1.5 rounded-lg cursor-pointer hover:bg-[var(--bg-elevated)]"
              style={{ color: repeatMode === 'list' ? 'var(--text-secondary)' : 'var(--accent)' }}
            >
              {repeatMode === 'one' ? (
                <Repeat1 className="w-4 h-4" />
              ) : repeatMode === 'shuffle' ? (
                <Shuffle className="w-4 h-4" />
              ) : (
                <Repeat className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={playPrev}
              aria-label={t('music.prevTrack')}
              className="p-2 rounded-xl cursor-pointer hover:bg-[var(--bg-elevated)]"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => togglePlayPause(filteredTracks)}
              aria-label={isPlaying ? t('mini.pause') : t('mini.play')}
              className="w-10 h-10 rounded-full flex items-center justify-center text-white cursor-pointer hover:opacity-95"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={playNext}
              aria-label={t('music.nextTrack')}
              className="p-2 rounded-xl cursor-pointer hover:bg-[var(--bg-elevated)]"
            >
              <SkipForward className="w-4 h-4" />
            </button>
            <NowPlayingSleepButton onCycle={cycleSleepTimer} title={t('music.sleepTimer')} />
            <button
              type="button"
              onClick={() => setShowQueue((v) => !v)}
              title={t('music.queueTitle')}
              aria-label={t('music.queueTitle')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-tabular cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={
                showQueue
                  ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 600 }
                  : { color: 'var(--text-secondary)' }
              }
            >
              <ListMusic className="w-3.5 h-3.5" />
              {queue.length > 0 && <span>{queue.length}</span>}
            </button>
            <div className="hidden sm:flex items-center gap-1 ml-0.5">
              <button
                type="button"
                onClick={toggleMute}
                title={t('music.muteToggle')}
                aria-label={t('music.muteToggle')}
                className="p-1 rounded-lg cursor-pointer hover:bg-[var(--bg-elevated)]"
                style={{ color: muted ? 'var(--brand-coral)' : 'var(--text-muted)' }}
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
                aria-label={t('player.volumeAria')}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-14 echo-slider"
              />
            </div>
          </div>

          <NowPlayingScrubber onSeek={seekTo} />
        </div>

        {/* Auto-Scrolling Synced .lrc Lyrics Preview */}
        <NowPlayingLyricsPreview
          lrcContent={currentTrack.lrcContent}
          lyricsOffsetSec={lyricsOffsetSec}
          onSeek={seekTo}
          onPickLrcFile={onPickLrcFile}
          noLyricsLabel={t('music.noLyrics')}
          loadLrcLabel={t('music.loadLrc')}
        />
      </div>

      {/* Collapsible Up Next Queue Drawer */}
      {showQueue && (
        <div
          className="rounded-xl border p-3 space-y-2"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>
              {t('music.queueTitle')} ({queue.length})
            </span>
            <span className="hidden sm:inline font-normal text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {t('music.shortcutsHint')}
            </span>
          </div>
          {queue.length === 0 ? (
            <p className="text-xs py-2" style={{ color: 'var(--text-muted)' }}>
              {t('music.queueEmpty')}
            </p>
          ) : (
            <div className="max-h-44 overflow-y-auto divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {queue.map((qTrack, qIdx) => {
                const isCur = qTrack.id === currentTrackId;
                return (
                  <div
                    key={qTrack.id}
                    className="flex items-center justify-between gap-2 py-1.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => playTrack(qTrack, queue)}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer hover:opacity-80"
                    >
                      <span
                        className="w-5 text-center font-tabular shrink-0"
                        style={{ color: isCur ? 'var(--brand-coral)' : 'var(--text-muted)' }}
                      >
                        {isCur ? '▶' : qIdx + 1}
                      </span>
                      <span
                        className="truncate font-medium"
                        style={{ color: isCur ? 'var(--accent)' : 'var(--text-primary)' }}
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
                        onClick={() => removeFromQueue(qTrack.id)}
                        title={t('music.removeFromQueue')}
                        aria-label={t('music.removeFromQueue')}
                        className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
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
    </div>
  );
});
