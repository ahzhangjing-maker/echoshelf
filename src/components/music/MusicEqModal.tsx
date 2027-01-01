import { RotateCcw, Sliders, X } from 'lucide-react';
import type React from 'react';
import { useMemo } from 'react';
import { useEchoShelf } from '../../context/EchoShelfContext';
import { useMusicPlayer } from '../../context/MusicPlayerContext';
import { useModalEscape } from '../../hooks/useModalEscape';
import { useSwipeDownDismiss } from '../../hooks/useSwipeDownDismiss';
import { triggerHaptic } from '../../utils/haptics';
import {
  EQ_BAND_LABELS,
  EQ_MAX_DB,
  EQ_MIN_DB,
  getMusicEqBandGains,
  MUSIC_EQ_ALL_PRESETS,
  type MusicEqPreset,
} from '../../music/musicEq';

interface MusicEqModalProps {
  open: boolean;
  onClose: () => void;
}

export const MusicEqModal: React.FC<MusicEqModalProps> = ({ open, onClose }) => {
  const { t } = useEchoShelf();
  const { eqPreset, eqCustomBands, setEqPreset, setEqBandGain, resetEqBands } = useMusicPlayer();

  useModalEscape(open, onClose);
  const swipeDismiss = useSwipeDownDismiss({
    enabled: open,
    thresholdPx: 64,
    onDismiss: onClose,
  });

  const activeBands = useMemo(
    () => getMusicEqBandGains(eqPreset, eqCustomBands),
    [eqPreset, eqCustomBands]
  );

  if (!open) return null;

  const presetLabel = (preset: MusicEqPreset): string => {
    switch (preset) {
      case 'bass':
        return t('music.eqBass');
      case 'vocal':
        return t('music.eqVocal');
      case 'theater':
        return t('music.eqTheater');
      case 'night':
        return t('music.eqNight');
      case 'pop':
        return t('music.eqPop');
      case 'classical':
        return t('music.eqClassical');
      case 'custom':
        return t('music.eqCustom');
      default:
        return t('music.eqFlat');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={t('music.eqPanelTitle')}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border shadow-2xl pb-safe sm:pb-0"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          ...swipeDismiss.dragStyle,
        }}
      >
        <div
          {...swipeDismiss.handlers}
          className="sm:hidden flex justify-center pt-2.5 pb-1.5 touch-none cursor-grab"
          aria-hidden="true"
        >
          <span
            className="w-10 h-1 rounded-full opacity-35"
            style={{ backgroundColor: 'var(--text-muted)' }}
          />
        </div>
        <div
          className="flex items-center justify-between gap-3 px-4 py-3.5 border-b"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Sliders className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-text)' }} />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                {t('music.eqPanelTitle')}
              </h3>
              <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                {t('music.eqPanelDesc')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                resetEqBands();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border transition-colors hover:bg-[var(--bg-elevated)] cursor-pointer"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('music.eqReset')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('chapEd.close')}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {MUSIC_EQ_ALL_PRESETS.map((preset) => {
              const active = eqPreset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setEqPreset(preset);
                  }}
                  className="px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer"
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
                  {presetLabel(preset)}
                </button>
              );
            })}
          </div>

          <div className="overflow-x-auto -mx-1 px-1 pb-1">
            <div className="grid grid-cols-10 gap-1.5 min-w-[310px] pt-2">
              {EQ_BAND_LABELS.map((label, idx) => {
                const gain = activeBands[idx] ?? 0;
                return (
                  <div key={label} className="flex flex-col items-center gap-1.5">
                    <span
                      className="text-[10px] font-tabular leading-none"
                      style={{
                        color: Math.abs(gain) >= 0.5 ? 'var(--accent-text)' : 'var(--text-muted)',
                      }}
                    >
                      {gain > 0 ? `+${gain}` : `${gain}`}
                    </span>
                    <div className="h-28 flex items-center justify-center">
                      <input
                        type="range"
                        min={EQ_MIN_DB}
                        max={EQ_MAX_DB}
                        step={0.5}
                        value={gain}
                        aria-label={`${label}Hz`}
                        onChange={(e) => setEqBandGain(idx, Number(e.target.value))}
                        className="w-24 accent-[var(--accent)] cursor-pointer"
                        style={{ transform: 'rotate(-90deg)' }}
                      />
                    </div>
                    <span
                      className="text-[10px] font-tabular leading-none"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
