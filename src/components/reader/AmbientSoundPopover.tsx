import type React from 'react';
import { CloudRain, Coffee, Flame, Volume2, VolumeX, Waves, X } from 'lucide-react';
import type { AmbientPreset } from '../../audio/ambientEngine';
import type { I18nKey } from '../../i18n';
import type { ReaderThemeTokens } from '../../reader/readerPrefs';

interface AmbientSoundPopoverProps {
  preset: AmbientPreset;
  volume: number;
  tokens: ReaderThemeTokens;
  onSelectPreset: (preset: AmbientPreset) => void;
  onChangeVolume: (vol: number) => void;
  onClose: () => void;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
}

const PRESET_OPTIONS: {
  id: AmbientPreset;
  labelKey: I18nKey;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'off', labelKey: 'reader.ambientOff', icon: VolumeX },
  { id: 'rain', labelKey: 'reader.ambientRain', icon: CloudRain },
  { id: 'fireplace', labelKey: 'reader.ambientFireplace', icon: Flame },
  { id: 'cafe', labelKey: 'reader.ambientCafe', icon: Coffee },
  { id: 'whitenoise', labelKey: 'reader.ambientWhiteNoise', icon: Waves },
];

export const AmbientSoundPopover: React.FC<AmbientSoundPopoverProps> = ({
  preset,
  volume,
  tokens,
  onSelectPreset,
  onChangeVolume,
  onClose,
  t,
}) => {
  return (
    <div
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
      className="absolute right-4 sm:right-6 top-full mt-2 w-72 rounded-2xl border p-4 shadow-2xl space-y-3.5 z-30"
      style={{
        backgroundColor: tokens.surface,
        borderColor: tokens.border,
        color: tokens.text,
      }}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold">{t('reader.ambientTitle')}</span>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('reader.close')}
          className="p-1 rounded-lg cursor-pointer hover:opacity-75"
          style={{ color: tokens.muted }}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {PRESET_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = preset === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectPreset(opt.id)}
              className="flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl border text-[11px] cursor-pointer transition-all"
              style={
                active
                  ? {
                      borderColor: 'var(--accent)',
                      backgroundColor: tokens.accentSoft,
                      color: 'var(--accent-text)',
                      fontWeight: 600,
                    }
                  : {
                      borderColor: tokens.border,
                      backgroundColor: tokens.bg,
                      color: tokens.text,
                    }
              }
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-full">{t(opt.labelKey)}</span>
            </button>
          );
        })}
      </div>

      {preset !== 'off' && (
        <div className="space-y-1.5 pt-1 border-t" style={{ borderColor: tokens.border }}>
          <div className="flex items-center justify-between text-[11px]" style={{ color: tokens.muted }}>
            <span className="inline-flex items-center gap-1">
              <Volume2 className="w-3 h-3" />
              <span>{t('reader.ambientVolume')}</span>
            </span>
            <span className="font-mono">{Math.round(volume * 100)}%</span>
          </div>
          <input
            type="range"
            min={5}
            max={80}
            value={Math.round(volume * 100)}
            aria-label={t('reader.ambientVolume')}
            onChange={(e) => onChangeVolume(Number(e.target.value) / 100)}
            className="w-full echo-reader-slider"
          />
        </div>
      )}
    </div>
  );
};
