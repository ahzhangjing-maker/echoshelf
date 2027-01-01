import React from 'react';
import { ArrowDown, ArrowUp, Download, Heart, ListPlus, Loader2, X } from 'lucide-react';
import { AddToPlaylistButton } from './AddToPlaylistButton';
import type { MusicTrack } from '../../types/music';
import { formatTime } from '../../utils/format';
import { triggerHaptic } from '../../utils/haptics';

export interface MusicTrackRowProps {
  track: MusicTrack;
  index: number;
  active: boolean;
  isPlayingTrack: boolean;
  isResolving: boolean;
  isFav: boolean;
  playNextLabel: string;
  favAriaLabel: string;
  resolvingLabel: string;
  altSourcesBadge?: string;
  downloadLabel?: string;
  isDownloading?: boolean;
  moveUpLabel?: string;
  moveDownLabel?: string;
  removeFromPlaylistLabel?: string;
  onPlay: (track: MusicTrack) => void;
  onEnqueueNext: (track: MusicTrack) => void;
  onToggleFavorite: (trackId: string) => void;
  onDownload?: (track: MusicTrack) => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onRemoveFromPlaylist?: () => void;
}

export const MusicTrackRow: React.FC<MusicTrackRowProps> = React.memo(
  ({
    track,
    index,
    active,
    isPlayingTrack,
    isResolving,
    isFav,
    playNextLabel,
    favAriaLabel,
    resolvingLabel,
    altSourcesBadge,
    downloadLabel,
    isDownloading = false,
    moveUpLabel,
    moveDownLabel,
    removeFromPlaylistLabel,
    onPlay,
    onEnqueueNext,
    onToggleFavorite,
    onDownload,
    onMoveUp,
    onMoveDown,
    onRemoveFromPlaylist,
  }) => (
    <div
      className="w-full flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-elevated)] transition-colors"
      style={active ? { backgroundColor: 'var(--accent-soft)' } : undefined}
    >
      <button
        type="button"
        onClick={() => {
          triggerHaptic('light');
          onPlay(track);
        }}
        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer active:scale-[0.99] transition-transform duration-100"
      >
        <span
          className="w-6 text-xs flex items-center justify-center font-tabular shrink-0 font-semibold"
          style={{
            color: active
              ? isPlayingTrack
                ? 'var(--brand-coral)'
                : 'var(--accent-text)'
              : 'var(--text-muted)',
          }}
        >
          {isResolving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: 'var(--accent-text)' }} />
          ) : isPlayingTrack ? (
            <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
              <span className="w-[2px] h-2.5 rounded-full bg-[var(--brand-coral)] animate-eq-1" />
              <span className="w-[2px] h-3 rounded-full bg-[var(--accent)] animate-eq-2" />
              <span className="w-[2px] h-2 rounded-full bg-[var(--brand-coral)] animate-eq-3" />
            </span>
          ) : (
            index + 1
          )}
        </span>
        {track.coverUrl && (
          <img
            src={track.coverUrl}
            alt=""
            loading="lazy"
            className="w-9 h-9 rounded-lg object-cover shrink-0 border"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
        )}
        <div className="min-w-0">
          <div
            className="text-sm font-medium truncate"
            style={{ color: active ? 'var(--accent-text)' : 'var(--text-primary)' }}
          >
            {track.title}
          </div>
          <div className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
            {isResolving ? (
              <span style={{ color: 'var(--accent-text)' }}>{resolvingLabel}</span>
            ) : (
              <>
                {track.artist}
                {track.album ? ` · ${track.album}` : ''}
              </>
            )}
          </div>
        </div>
      </button>

      <div
        className="flex items-center gap-1 sm:gap-1.5 shrink-0 text-xs"
        style={{ color: 'var(--text-muted)' }}
      >
        {(() => {
          const bestQ = track.availableQualities?.includes('lossless') || track.quality === 'lossless'
            ? 'lossless'
            : track.availableQualities?.includes('high') || track.quality === 'high'
              ? 'high'
              : null;
          if (!bestQ) return null;
          return (
            <span
              className="hidden sm:inline px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold tracking-tight shrink-0"
              style={
                bestQ === 'lossless'
                  ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }
                  : { backgroundColor: 'var(--bg-app)', color: 'var(--text-secondary)' }
              }
            >
              {bestQ === 'lossless' ? 'SQ' : 'HQ'}
            </span>
          );
        })()}
        {track.platform && (
          <span
            className="hidden sm:inline px-1.5 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent-text)',
            }}
          >
            {track.platform}
          </span>
        )}
        <span
          className="hidden sm:inline px-2 py-0.5 rounded-full max-w-[9rem] truncate"
          style={{ backgroundColor: 'var(--bg-app)' }}
        >
          {track.sourceName}
        </span>
        {altSourcesBadge && (
          <span
            className="hidden md:inline px-1.5 py-0.5 rounded-full text-[10px] font-medium"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-secondary)',
            }}
          >
            {altSourcesBadge}
          </span>
        )}
        <span className="font-tabular">
          {track.durationSec ? formatTime(track.durationSec) : '--:--'}
        </span>
        {onMoveUp && (
          <button
            type="button"
            onClick={onMoveUp}
            title={moveUpLabel}
            aria-label={moveUpLabel}
            className="p-1.5 rounded-full hover:bg-[var(--bg-app)] cursor-pointer transition-colors"
            style={{ color: 'var(--text-muted)' }}
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
        )}
        {onMoveDown && (
          <button
            type="button"
            onClick={onMoveDown}
            title={moveDownLabel}
            aria-label={moveDownLabel}
            className="p-1.5 rounded-full hover:bg-[var(--bg-app)] cursor-pointer transition-colors"
            style={{ color: 'var(--text-muted)' }}
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
        )}
        <AddToPlaylistButton track={track} />
        {onDownload && !track.streamUrl.startsWith('blob:') && (
          <button
            type="button"
            disabled={isDownloading}
            onClick={() => onDownload(track)}
            title={downloadLabel}
            aria-label={downloadLabel}
            className="p-1.5 rounded-full hover:bg-[var(--bg-app)] cursor-pointer transition-colors disabled:opacity-50"
            style={{ color: isDownloading ? 'var(--accent-text)' : 'var(--text-muted)' }}
          >
            {isDownloading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
          </button>
        )}
        {!active && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              onEnqueueNext(track);
            }}
            title={playNextLabel}
            aria-label={playNextLabel}
            className="p-1.5 rounded-full hover:bg-[var(--bg-app)] cursor-pointer transition-colors"
            style={{ color: 'var(--text-muted)' }}
          >
            <ListPlus className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            triggerHaptic('medium');
            onToggleFavorite(track.id);
          }}
          aria-label={favAriaLabel}
          className="p-1.5 rounded-full hover:bg-[var(--bg-app)] cursor-pointer transition-colors"
          style={{ color: isFav ? 'var(--brand-coral)' : 'var(--text-muted)' }}
        >
          <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
        </button>
        {onRemoveFromPlaylist && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('warning');
              onRemoveFromPlaylist();
            }}
            title={removeFromPlaylistLabel}
            aria-label={removeFromPlaylistLabel}
            className="p-1.5 rounded-full hover:bg-[var(--bg-app)] cursor-pointer transition-colors"
            style={{ color: 'var(--brand-coral)' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  )
);

MusicTrackRow.displayName = 'MusicTrackRow';
