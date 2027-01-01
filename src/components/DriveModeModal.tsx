import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import {
  Car,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Sun,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useModalEscape } from '../hooks/useModalEscape';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { formatTime } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';

export interface DriveModeModalProps {
  open: boolean;
  kind: 'music' | 'audiobook' | 'podcast';
  title: string;
  subtitle: string;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  skipBackSec?: number;
  skipForwardSec?: number;
  onTogglePlay: () => void;
  onPrevOrRewind: () => void;
  onNextOrForward: () => void;
  onClose: () => void;
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
  addEventListener?: (type: 'release', listener: () => void) => void;
  removeEventListener?: (type: 'release', listener: () => void) => void;
}

/**
 * High-contrast, oversized-button Drive / Sport Mode overlay with optional Screen Wake Lock.
 * Shared across Music (Prev / Play / Next) and Audiobook/Podcast (-15s / Play / +30s).
 */
export const DriveModeModal: React.FC<DriveModeModalProps> = ({
  open,
  kind,
  title,
  subtitle,
  isPlaying,
  currentTime,
  duration,
  skipBackSec = 15,
  skipForwardSec = 30,
  onTogglePlay,
  onPrevOrRewind,
  onNextOrForward,
  onClose,
}) => {
  const { t } = useEchoShelf();
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalEscape(open, onClose);
  useModalFocusTrap(open, dialogRef);

  useEffect(() => {
    if (!open) return;
    let sentinel: WakeLockSentinelLike | null = null;
    let disposed = false;

    const handleRelease = () => {
      sentinel = null;
      if (!disposed) {
        setWakeLockActive(false);
      }
    };

    const requestLock = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
        };
        if (!nav.wakeLock?.request) {
          setWakeLockActive(false);
          return;
        }
        const lock = await nav.wakeLock.request('screen');
        if (disposed) {
          await lock.release().catch(() => {});
          return;
        }
        sentinel = lock;
        lock.addEventListener?.('release', handleRelease);
        setWakeLockActive(true);
      } catch {
        setWakeLockActive(false);
      }
    };

    void requestLock();

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !sentinel && !disposed) {
        void requestLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      setWakeLockActive(false);
      if (sentinel) {
        sentinel.removeEventListener?.('release', handleRelease);
        void sentinel.release().catch(() => {});
        sentinel = null;
      }
    };
  }, [open]);

  if (!open) return null;

  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const isMusic = kind === 'music';

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('drive.title')}
      className="fixed inset-0 z-[70] h-[100dvh] flex flex-col justify-between px-5 sm:px-8 pt-safe pb-safe overflow-hidden select-none"
      style={{ backgroundColor: '#0B0D12', color: '#F9FAFB' }}
    >
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-3 py-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold shrink-0"
            style={{ backgroundColor: 'rgba(255,255,255,0.12)', color: '#F9FAFB' }}
          >
            <Car className="w-4 h-4" />
            <span>{t('drive.title')}</span>
          </span>
          <span
            className="hidden sm:inline-flex items-center gap-1 text-xs truncate"
            style={{ color: wakeLockActive ? '#34D399' : '#9CA3AF' }}
          >
            <Sun className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {wakeLockActive ? t('drive.wakeLockOn') : t('drive.wakeLockUnavailable')}
            </span>
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-2xl text-sm font-semibold cursor-pointer shrink-0 transition-colors"
          style={{ backgroundColor: 'rgba(255,255,255,0.14)', color: '#FFFFFF' }}
        >
          <X className="w-4 h-4" />
          <span>{t('drive.exitBtn')}</span>
        </button>
      </header>

      {/* Center: Oversized Title + High-Contrast Progress */}
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center gap-5 max-w-xl w-full mx-auto">
        <div className="space-y-2 w-full">
          <h2 className="text-2xl sm:text-4xl font-bold tracking-tight line-clamp-2 leading-tight">
            {title}
          </h2>
          <p className="text-base sm:text-lg truncate" style={{ color: '#9CA3AF' }}>
            {subtitle}
          </p>
        </div>

        <div className="w-full space-y-2.5">
          <div
            role="progressbar"
            aria-valuenow={Math.round(progressPct)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={title}
            className="h-3 w-full rounded-full overflow-hidden"
            style={{ backgroundColor: 'rgba(255,255,255,0.14)' }}
          >
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${progressPct}%`,
                backgroundColor: isMusic ? '#FF622E' : '#818CF8',
              }}
            />
          </div>
          <div
            className="flex items-center justify-between text-base sm:text-lg font-mono font-tabular"
            style={{ color: '#D1D5DB' }}
          >
            <span>{formatTime(currentTime)}</span>
            <span>{duration > 0 ? formatTime(duration) : '--:--'}</span>
          </div>
        </div>
      </div>

      {/* Bottom: Oversized Anti-Mistouch Transport Controls */}
      <div className="flex items-center justify-center gap-6 sm:gap-10 py-6 shrink-0">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onPrevOrRewind();
          }}
          aria-label={isMusic ? t('music.prevTrack') : t('player.rewindSec', { sec: skipBackSec })}
          className="flex flex-col items-center justify-center w-20 h-20 sm:w-24 sm:h-24 rounded-full cursor-pointer active:scale-95 transition-transform"
          style={{ backgroundColor: 'rgba(255,255,255,0.14)', color: '#FFFFFF' }}
        >
          {isMusic ? (
            <SkipBack className="w-9 h-9" />
          ) : (
            <>
              <RotateCcw className="w-8 h-8" />
              <span className="text-xs font-bold font-tabular mt-0.5">{skipBackSec}s</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('medium');
            onTogglePlay();
          }}
          aria-label={isPlaying ? t('mini.pause') : t('mini.play')}
          className="flex items-center justify-center w-28 h-28 sm:w-32 sm:h-32 rounded-full text-white shadow-2xl cursor-pointer active:scale-95 transition-transform"
          style={{ backgroundColor: isMusic ? '#FF622E' : '#4F46E5' }}
        >
          {isPlaying ? (
            <Pause className="w-12 h-12 fill-current" />
          ) : (
            <Play className="w-12 h-12 fill-current ml-1.5" />
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onNextOrForward();
          }}
          aria-label={isMusic ? t('music.nextTrack') : t('player.forwardSec', { sec: skipForwardSec })}
          className="flex flex-col items-center justify-center w-20 h-20 sm:w-24 sm:h-24 rounded-full cursor-pointer active:scale-95 transition-transform"
          style={{ backgroundColor: 'rgba(255,255,255,0.14)', color: '#FFFFFF' }}
        >
          {isMusic ? (
            <SkipForward className="w-9 h-9" />
          ) : (
            <>
              <RotateCw className="w-8 h-8" />
              <span className="text-xs font-bold font-tabular mt-0.5">{skipForwardSec}s</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
