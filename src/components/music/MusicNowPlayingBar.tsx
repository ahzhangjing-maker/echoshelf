import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  ListMusic,
  Maximize2,
  Moon,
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
      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-tabular cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors shrink-0"
      style={
        sleepRemainingSec !== null
          ? {
              backgroundColor: 'var(--brand-coral-soft)',
              borderColor: 'var(--brand-coral)',
              color: 'var(--brand-coral)',
              fontWeight: 600,
            }
          : {
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }
      }
    >
      <Moon className="w-3.5 h-3.5" />
      {sleepRemainingSec !== null && <span>{formatTime(sleepRemainingSec)}</span>}
    </button>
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
      className="flex-1 min-w-0 rounded-xl px-3 py-2 max-h-20 overflow-y-auto text-xs space-y-1"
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
          <span className="truncate" style={{ color: 'var(--text-muted)' }}>
            {noLyricsLabel}
          </span>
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

/**
 * Slim contextual lyrics & queue strip for MusicView.
 * Playback transport controls live exclusively in the unified bottom MiniPlayer
 * so there is never a second competing player bar on screen.
 */
export const MusicNowPlayingBar: React.FC<MusicNowPlayingBarProps> = React.memo(({
  onPickLrcFile,
}) => {
  const { t } = useEchoShelf();
  const {
    queue,
    currentTrackId,
    currentTrack,
    audioQuality,
    cycleAudioQuality,
    openImmersive,
    cycleSleepTimer,
    playTrack,
    removeFromQueue,
    lyricsOffsetSec,
    seekTo,
  } = useMusicPlayer();

  const [showQueue, setShowQueue] = useState(false);

  if (!currentTrack) return null;

  return (
    <div
      className="rounded-2xl border p-3 space-y-2.5"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        <NowPlayingLyricsPreview
          lrcContent={currentTrack.lrcContent}
          lyricsOffsetSec={lyricsOffsetSec}
          onSeek={seekTo}
          onPickLrcFile={onPickLrcFile}
          noLyricsLabel={t('music.noLyrics')}
          loadLrcLabel={t('music.loadLrc')}
        />

        <div className="flex items-center gap-1.5 shrink-0 justify-end">
          <button
            type="button"
            onClick={cycleAudioQuality}
            title={t('music.qualityTitle')}
            aria-label={t('music.qualityTitle')}
            className="inline-flex items-center px-2.5 py-1 rounded-xl border text-xs font-semibold font-tabular cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors shrink-0"
            style={
              audioQuality === 'lossless'
                ? {
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent)',
                    color: 'var(--accent)',
                  }
                : {
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }
            }
          >
            {audioQuality === 'lossless'
              ? t('music.qualityShortLossless')
              : audioQuality === 'high'
                ? t('music.qualityShortHigh')
                : t('music.qualityShortStandard')}
          </button>
          <NowPlayingSleepButton onCycle={cycleSleepTimer} title={t('music.sleepTimer')} />
          <button
            type="button"
            onClick={() => setShowQueue((v) => !v)}
            title={t('music.queueTitle')}
            aria-label={t('music.queueTitle')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-tabular cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={
              showQueue
                ? {
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent)',
                    color: 'var(--accent)',
                    fontWeight: 600,
                  }
                : {
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }
            }
          >
            <ListMusic className="w-3.5 h-3.5" />
            <span>{queue.length}</span>
          </button>
          <button
            type="button"
            onClick={openImmersive}
            title={t('music.immersiveOpen')}
            aria-label={t('music.immersiveOpen')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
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
            <span
              className="hidden sm:inline font-normal text-[11px]"
              style={{ color: 'var(--text-muted)' }}
            >
              {t('music.shortcutsHint')}
            </span>
          </div>
          {queue.length === 0 ? (
            <p className="text-xs py-2" style={{ color: 'var(--text-muted)' }}>
              {t('music.queueEmpty')}
            </p>
          ) : (
            <div
              className="max-h-44 overflow-y-auto divide-y"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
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
