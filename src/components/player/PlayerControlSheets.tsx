import type React from 'react';
import { Repeat, X } from 'lucide-react';
import type { AbLoopState } from '../../context/contextTypes';
import type { I18nKey } from '../../i18n';
import type { TTSVoiceOption } from '../../player/ttsEngine';
import { getTotalSilenceSavedSec } from '../../player/audioProcessor';
import type { PlayerSettings, SleepTimerMode } from '../../types/book';
import { formatTime } from '../../utils/format';

export type PlayerPopoverKind = 'none' | 'speed' | 'sleep' | 'voice' | 'fx';

export interface GroupedSystemVoices {
  langPrefix: string;
  recommended: TTSVoiceOption[];
  others: TTSVoiceOption[];
}

interface PlayerControlSheetsProps {
  openPopover: PlayerPopoverKind;
  mode: 'audio' | 'tts';
  rateOptions: number[];
  activeRate: number;
  bookSavedRate?: number;
  hasCustomBookRate?: boolean;
  defaultRate?: number;
  autoRampBonus?: number;
  sleepPresets: number[];
  sleepTimer: SleepTimerMode;
  settings: PlayerSettings;
  bookBoundVoiceId?: string;
  availableVoices: TTSVoiceOption[];
  groupedVoices: GroupedSystemVoices;
  isCurrentAudioCorsSafe: boolean;
  abLoop: AbLoopState;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
  onSetRate: (rate: number) => void;
  onResetBookRate?: () => void;
  onRememberBookVoice?: (voiceId: string) => void;
  onUpdateSettings: (patch: Partial<PlayerSettings>) => void;
  onSetSleepTimer: (timer: SleepTimerMode) => void;
  onSetLoopPointA: () => void;
  onSetLoopPointB: () => void;
  onClearAbLoop: () => void;
}

export const PlayerControlSheets: React.FC<PlayerControlSheetsProps> = ({
  openPopover,
  mode,
  rateOptions,
  activeRate,
  bookSavedRate,
  hasCustomBookRate = false,
  defaultRate,
  autoRampBonus = 0,
  sleepPresets,
  sleepTimer,
  settings,
  bookBoundVoiceId,
  availableVoices,
  groupedVoices,
  isCurrentAudioCorsSafe,
  abLoop,
  t,
  onSetRate,
  onResetBookRate,
  onRememberBookVoice,
  onUpdateSettings,
  onSetSleepTimer,
  onSetLoopPointA,
  onSetLoopPointB,
  onClearAbLoop,
}) => {
  if (openPopover === 'none') return null;

  return (
    <>
      {openPopover === 'speed' && (
        <div
          className="p-3 rounded-2xl border space-y-2.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              {mode === 'audio' ? t('player.speedPickAudio') : t('player.speedPickTts')}
            </div>
            <div className="flex items-center gap-1.5">
              {autoRampBonus > 0 && (
                <span
                  className="px-1.5 py-0.5 rounded-md text-[10px] font-medium font-tabular"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-text)',
                  }}
                >
                  {t('player.autoRampActiveBadge', { delta: autoRampBonus })}
                </span>
              )}
              <span
                className="text-[11px] font-tabular"
                style={{ color: 'var(--text-muted)' }}
              >
                {hasCustomBookRate
                  ? t('player.bookSpeedSavedHint', { rate: bookSavedRate ?? activeRate })
                  : t('player.bookSpeedDefaultHint', {
                      rate: defaultRate ?? (mode === 'audio' ? settings.playbackRate : settings.ttsRate),
                    })}
              </span>
              {hasCustomBookRate && onResetBookRate && (
                <button
                  type="button"
                  onClick={onResetBookRate}
                  className="px-1.5 py-0.5 rounded-md text-[10px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                  style={{ color: 'var(--accent-text)' }}
                >
                  {t('player.bookSpeedResetDefault')}
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {rateOptions.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={Math.abs(activeRate - r) < 0.01}
                onClick={() => onSetRate(r)}
                className="py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors font-tabular"
                style={
                  Math.abs(activeRate - r) < 0.01
                    ? { backgroundColor: 'var(--accent)', color: '#fff' }
                    : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
                }
              >
                {r}x
              </button>
            ))}
          </div>

          {/* Optional Bookava-style progressive auto speed ramp (+0.1x / 10 min, max 2.5x) */}
          <div
            className="flex items-center justify-between gap-3 pt-2 border-t text-xs"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="min-w-0 flex-1">
              <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                {t('player.autoRampTitle')}
              </div>
              <div className="text-[11px] leading-snug mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {t('player.autoRampDesc')}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(settings.autoRampSpeed)}
              aria-label={t('player.autoRampTitle')}
              onClick={() => onUpdateSettings({ autoRampSpeed: !settings.autoRampSpeed })}
              className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer"
              style={{
                backgroundColor: settings.autoRampSpeed ? 'var(--accent)' : 'var(--border-strong)',
              }}
            >
              <span
                aria-hidden="true"
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                  settings.autoRampSpeed ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          {mode === 'audio' && (
            <div
              className="flex items-center justify-between pt-2 border-t text-xs"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <span style={{ color: 'var(--text-muted)' }}>{t('player.skipStepLabel')}</span>
              <div className="inline-flex gap-1.5">
                {[15, 30].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    aria-pressed={settings.skipBackSec === sec && settings.skipForwardSec === sec}
                    onClick={() => onUpdateSettings({ skipBackSec: sec, skipForwardSec: sec })}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                    style={
                      settings.skipBackSec === sec && settings.skipForwardSec === sec
                        ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }
                        : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                    }
                  >
                    {t('player.secUnit', { sec })}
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
            {t('player.sleepPopupTitle')}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-pressed={sleepTimer.type === 'off'}
              onClick={() => onSetSleepTimer({ type: 'off' })}
              className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
              style={
                sleepTimer.type === 'off'
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
              }
            >
              {t('player.off')}
            </button>
            {sleepPresets.map((min) => (
              <button
                key={min}
                type="button"
                aria-pressed={sleepTimer.type === 'minutes' && sleepTimer.totalMinutes === min}
                onClick={() =>
                  onSetSleepTimer({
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
                {t('player.minutesN', { n: min })}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={sleepTimer.type === 'end-of-chapter'}
              onClick={() => onSetSleepTimer({ type: 'end-of-chapter' })}
              className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
              style={
                sleepTimer.type === 'end-of-chapter'
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
              }
            >
              {t('player.endOfChapterBtn')}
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
            {t('player.voicePickTitle', { n: availableVoices.length })}
          </div>
          <select
            aria-label={t('player.voicePickTitle', { n: availableVoices.length })}
            value={bookBoundVoiceId ?? settings.ttsVoiceURI}
            onChange={(e) => {
              const nextVoice = e.target.value;
              onUpdateSettings({ ttsVoiceURI: nextVoice });
              onRememberBookVoice?.(nextVoice);
            }}
            className="w-full min-w-0 max-w-full px-3 py-2 rounded-xl text-xs border outline-none"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="">{t('player.voiceAuto')}</option>
            {groupedVoices.recommended.length > 0 && (
              <optgroup
                label={t('player.voiceRecommended', {
                  lang: groupedVoices.langPrefix.toUpperCase(),
                  n: groupedVoices.recommended.length,
                })}
              >
                {groupedVoices.recommended.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                    {v.localService ? ` · ${t('player.voiceLocal')}` : ''}
                  </option>
                ))}
              </optgroup>
            )}
            {groupedVoices.others.length > 0 && (
              <optgroup label={t('player.voiceOthers', { n: groupedVoices.others.length })}>
                {groupedVoices.others.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                    {v.localService ? ` · ${t('player.voiceLocal')}` : ''}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <div className="flex items-center gap-3 text-xs">
            <span style={{ color: 'var(--text-secondary)' }}>
              {t('player.pitch', { value: settings.ttsPitch.toFixed(1) })}
            </span>
            <input
              type="range"
              min={0.7}
              max={1.4}
              step={0.1}
              value={settings.ttsPitch}
              onChange={(e) => onUpdateSettings({ ttsPitch: Number(e.target.value) })}
              className="echo-slider flex-1"
              aria-label={t('player.pitchAria')}
            />
          </div>
        </div>
      )}

      {openPopover === 'fx' && (
        <div
          className="p-3.5 rounded-2xl border space-y-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {/* Web Audio DSP (Audio mode) */}
          {mode === 'audio' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">{t('player.dspTitle')}</span>
                {!isCurrentAudioCorsSafe && (
                  <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {t('player.dspLocalOnly')}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={Boolean(settings.voiceBoost)}
                  onClick={() =>
                    onUpdateSettings({
                      voiceBoost: !settings.voiceBoost,
                      voiceProfile: !settings.voiceBoost ? 'clear' : 'off',
                    })
                  }
                  className="px-3 py-2 rounded-xl border text-left cursor-pointer transition-all"
                  style={{
                    backgroundColor: settings.voiceBoost
                      ? 'var(--accent-soft)'
                      : 'var(--bg-app)',
                    borderColor: settings.voiceBoost
                      ? 'var(--accent)'
                      : 'var(--border-subtle)',
                  }}
                >
                  <div
                    className="text-xs font-semibold"
                    style={{
                      color: settings.voiceBoost ? 'var(--accent)' : 'var(--text-primary)',
                    }}
                  >
                    {t('player.voiceBoost')}{' '}
                    {settings.voiceBoost ? t('player.toggleOn') : t('player.toggleOff')}
                  </div>
                  <div className="text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {t('player.boostDesc')}
                  </div>
                </button>
                <button
                  type="button"
                  aria-pressed={Boolean(settings.trimSilence)}
                  onClick={() => onUpdateSettings({ trimSilence: !settings.trimSilence })}
                  className="px-3 py-2 rounded-xl border text-left cursor-pointer transition-all"
                  style={{
                    backgroundColor: settings.trimSilence
                      ? 'var(--accent-soft)'
                      : 'var(--bg-app)',
                    borderColor: settings.trimSilence
                      ? 'var(--accent)'
                      : 'var(--border-subtle)',
                  }}
                >
                  <div
                    className="text-xs font-semibold"
                    style={{
                      color: settings.trimSilence ? 'var(--accent)' : 'var(--text-primary)',
                    }}
                  >
                    {t('player.trimSilence')}{' '}
                    {settings.trimSilence ? t('player.toggleOn') : t('player.toggleOff')}
                  </div>
                  <div className="text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {t('player.trimDesc')}
                    {getTotalSilenceSavedSec() >= 5 && (
                      <span className="ml-1 font-tabular font-medium" style={{ color: 'var(--accent-text)' }}>
                        · -{Math.floor(getTotalSilenceSavedSec() / 60)}m{' '}
                        {Math.floor(getTotalSilenceSavedSec() % 60)}s
                      </span>
                    )}
                  </div>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  {t('player.voiceProfileLabel')}:
                </span>
                {(
                  [
                    { id: 'off', label: t('player.voiceProfileOff') },
                    { id: 'clear', label: t('player.voiceProfileClear') },
                    { id: 'night', label: t('player.voiceProfileNight') },
                    { id: 'commute', label: t('player.voiceProfileCommute') },
                  ] as const
                ).map((prof) => {
                  const activeProfile =
                    settings.voiceProfile ?? (settings.voiceBoost ? 'clear' : 'off');
                  const isActive = activeProfile === prof.id;
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() =>
                        onUpdateSettings({
                          voiceProfile: prof.id,
                          voiceBoost: prof.id !== 'off',
                        })
                      }
                      className="px-2 py-0.5 rounded-full border text-[10px] font-medium cursor-pointer transition-colors"
                      style={
                        isActive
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
                      {prof.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* A-B Loop (Works in BOTH Audio & TTS modes) */}
          <div
            className={mode === 'audio' ? 'pt-2.5 border-t space-y-2' : 'space-y-2'}
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold flex items-center gap-1">
                <Repeat className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>{t('player.abTitle')}</span>
              </span>
              {abLoop.a !== null && (
                <span className="text-[11px] font-mono" style={{ color: 'var(--accent-text)' }}>
                  {mode === 'audio'
                    ? `${formatTime(abLoop.a)} → ${abLoop.b !== null ? formatTime(abLoop.b) : '?'}`
                    : t('player.abSentenceRange', {
                        a: abLoop.a + 1,
                        b: abLoop.b !== null ? abLoop.b + 1 : '?',
                      })}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onSetLoopPointA}
                className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                style={
                  abLoop.a !== null
                    ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }
                    : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
                }
              >
                {t('player.setA')}
              </button>
              <button
                type="button"
                disabled={abLoop.a === null}
                onClick={onSetLoopPointB}
                className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-40"
                style={
                  abLoop.active
                    ? { backgroundColor: 'var(--accent)', color: '#fff' }
                    : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
                }
              >
                {t('player.setB')}
              </button>
              {(abLoop.a !== null || abLoop.active) && (
                <button
                  type="button"
                  onClick={onClearAbLoop}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <X className="w-3 h-3" />
                  <span>{t('player.cancel')}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
