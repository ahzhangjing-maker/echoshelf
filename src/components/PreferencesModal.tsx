import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import {
  Compass,
  Globe,
  Keyboard,
  Monitor,
  Moon,
  Palette,
  Power,
  RotateCcw,
  ScrollText,
  Sliders,
  Sun,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useModalEscape } from '../hooks/useModalEscape';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import type { I18nKey } from '../i18n/zh';
import { DEFAULT_SETTINGS } from '../storage/libraryStore';
import { isTauriDesktop } from '../utils/nativeFetch';
import { quitDesktopApp } from '../utils/desktopBridge';
import type { AccentPresetId, AppLocale, AppTheme, KeyboardShortcutMap } from '../types/book';

interface PreferencesModalProps {
  open: boolean;
  onClose: () => void;
  onReplayOnboarding?: () => void;
}

const THEME_OPTIONS: {
  id: AppTheme;
  labelKey: I18nKey;
  descKey: I18nKey;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'system', labelKey: 'pref.themeSystem', descKey: 'pref.themeSystemDesc', icon: Monitor },
  { id: 'paper', labelKey: 'pref.themePaper', descKey: 'pref.themePaperDesc', icon: Sun },
  { id: 'sepia', labelKey: 'pref.themeSepia', descKey: 'pref.themeSepiaDesc', icon: ScrollText },
  { id: 'vinyl', labelKey: 'pref.themeVinyl', descKey: 'pref.themeVinylDesc', icon: Moon },
];

const ACCENT_PRESETS: { id: AccentPresetId; labelKey: I18nKey; color: string }[] = [
  { id: 'wave', labelKey: 'pref.accentWave', color: '#4F46E5' },
  { id: 'terracotta', labelKey: 'pref.accentTerracotta', color: '#C45D35' },
  { id: 'coral', labelKey: 'pref.accentCoral', color: '#FF622E' },
  { id: 'forest', labelKey: 'pref.accentForest', color: '#345448' },
  { id: 'indigo', labelKey: 'pref.accentIndigo', color: '#3B5BDB' },
  { id: 'plum', labelKey: 'pref.accentPlum', color: '#8B4367' },
  { id: 'amber', labelKey: 'pref.accentAmber', color: '#B86B1A' },
];

const SHORTCUT_FIELDS: { key: keyof KeyboardShortcutMap; labelKey: I18nKey }[] = [
  { key: 'togglePlay', labelKey: 'pref.shortcutTogglePlay' },
  { key: 'skipBack', labelKey: 'pref.shortcutSkipBack' },
  { key: 'skipForward', labelKey: 'pref.shortcutSkipForward' },
  { key: 'quickBookmark', labelKey: 'pref.shortcutQuickBookmark' },
  { key: 'speedDown', labelKey: 'pref.shortcutSpeedDown' },
  { key: 'speedUp', labelKey: 'pref.shortcutSpeedUp' },
  { key: 'toggleImmersive', labelKey: 'pref.shortcutToggleImmersive' },
];

function formatKeyLabel(codeOrKey: string, t: (key: I18nKey) => string): string {
  if (codeOrKey === 'Space') return t('pref.space');
  if (codeOrKey === 'ArrowLeft') return t('pref.left');
  if (codeOrKey === 'ArrowRight') return t('pref.right');
  if (codeOrKey === 'ArrowUp') return t('pref.up');
  if (codeOrKey === 'ArrowDown') return t('pref.down');
  return codeOrKey.toUpperCase();
}

export const PreferencesModal: React.FC<PreferencesModalProps> = ({
  open,
  onClose,
  onReplayOnboarding,
}) => {
  const { settings, updateSettings, showToast, t } = useEchoShelf();
  const [recordingKey, setRecordingKey] = useState<keyof KeyboardShortcutMap | null>(null);
  const isDesktop = isTauriDesktop();

  useEffect(() => {
    if (!open || !recordingKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecordingKey(null);
        return;
      }
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      const captured = e.code === 'Space' || e.code.startsWith('Arrow') ? e.code : e.key.toLowerCase();
      updateSettings({
        shortcuts: {
          ...settings.shortcuts,
          [recordingKey]: captured,
        },
      });
      setRecordingKey(null);
      const keyLabel = formatKeyLabel(captured, t);
      showToast(t('pref.shortcutUpdated', { p0: keyLabel }), 'success');
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, recordingKey, settings.shortcuts, showToast, updateSettings, t]);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalEscape(open && !recordingKey, onClose);
  useModalFocusTrap(open && !recordingKey, dialogRef);

  if (!open) return null;

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t('pref.dialogAria')}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="echo-modal-panel w-full max-w-2xl max-h-[88vh] overflow-y-auto p-5 sm:p-6 space-y-6"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-serif-editorial text-xl font-bold">{t('prefs.title')}</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {t('prefs.subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('pref.closeAria')}
            className="p-2 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Language Section */}
        <section className="space-y-2.5">
          <h3
            className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"
            style={{ color: 'var(--text-muted)' }}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{t('prefs.language')}</span>
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'auto' as AppLocale, label: t('prefs.langAuto') },
                { id: 'zh' as AppLocale, label: t('prefs.langZh') },
                { id: 'en' as AppLocale, label: t('prefs.langEn') },
              ] as const
            ).map((opt) => {
              const active = (settings.locale ?? 'auto') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateSettings({ locale: opt.id })}
                  className="py-2 px-3 rounded-xl border text-xs font-semibold cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                    borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                    color: active ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Theme Section */}
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
            <Sun className="w-3.5 h-3.5" />
            <span>{t('pref.readingTheme')}</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {THEME_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = settings.theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateSettings({ theme: opt.id })}
                  className="p-3 rounded-2xl border text-left transition-all cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                    borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <span style={{ color: active ? 'var(--accent)' : 'var(--text-secondary)' }}>
                    <Icon className="w-4 h-4 mb-1.5" />
                  </span>
                  <div className="text-xs font-semibold">{t(opt.labelKey)}</div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {t(opt.descKey)}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Accent Color Section */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
              <Palette className="w-3.5 h-3.5" />
              <span>{t('pref.accentColor')}</span>
            </h3>
            {settings.customAccentHex && (
              <button
                type="button"
                onClick={() =>
                  updateSettings({ accentPreset: 'wave', customAccentHex: undefined })
                }
                className="text-xs hover:underline cursor-pointer"
                style={{ color: 'var(--accent-text)' }}
              >
                {t('pref.resetTerracotta')}
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {ACCENT_PRESETS.map((preset) => {
              const active =
                !settings.customAccentHex &&
                (settings.accentPreset === preset.id ||
                  (preset.id === 'terracotta' && settings.accentPreset === 'clay'));
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    updateSettings({ accentPreset: preset.id, customAccentHex: undefined })
                  }
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition-all"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                    borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                    color: active ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15"
                    style={{ backgroundColor: preset.color }}
                  />
                  <span>{t(preset.labelKey)}</span>
                </button>
              );
            })}
            <label
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: settings.customAccentHex ? 'var(--accent-soft)' : 'var(--bg-app)',
                borderColor: settings.customAccentHex ? 'var(--accent)' : 'var(--border-subtle)',
              }}
            >
              <input
                type="color"
                value={settings.customAccentHex || '#4F46E5'}
                onChange={(e) => updateSettings({ customAccentHex: e.target.value })}
                className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0"
                aria-label={t('pref.customAccentColor')}
              />
              <span>{t('pref.customHex')}</span>
            </label>
          </div>
        </section>

        {/* Playback Controls Section */}
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
            <Sliders className="w-3.5 h-3.5" />
            <span>{t('pref.playbackErgonomics')}</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div
              className="p-3.5 rounded-2xl border flex items-center justify-between"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <div className="text-xs font-semibold">{t('pref.skipBack')}</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('pref.secondsPerRewind')}
                </div>
              </div>
              <div className="inline-flex gap-1">
                {[15, 30].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    aria-pressed={settings.skipBackSec === sec}
                    onClick={() => updateSettings({ skipBackSec: sec })}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer"
                    style={
                      settings.skipBackSec === sec
                        ? { backgroundColor: 'var(--accent)', color: '#fff' }
                        : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                    }
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            <div
              className="p-3.5 rounded-2xl border flex items-center justify-between"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <div className="text-xs font-semibold">{t('pref.skipForward')}</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('pref.secondsPerJump')}
                </div>
              </div>
              <div className="inline-flex gap-1">
                {[15, 30].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    aria-pressed={settings.skipForwardSec === sec}
                    onClick={() => updateSettings({ skipForwardSec: sec })}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer"
                    style={
                      settings.skipForwardSec === sec
                        ? { backgroundColor: 'var(--accent)', color: '#fff' }
                        : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                    }
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>
            <div
              className="p-3.5 rounded-2xl border flex items-center justify-between gap-3"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold">
                  {t('pref.sleepTimerFadeOut')}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('pref.gentleVolumeTaperBeforePause')}
                </div>
              </div>
              <div className="inline-flex gap-1 shrink-0">
                {[0, 10, 15, 30].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    aria-pressed={(settings.sleepFadeOutSec ?? 15) === sec}
                    onClick={() => updateSettings({ sleepFadeOutSec: sec })}
                    className="px-2 py-1 rounded-lg text-xs font-medium cursor-pointer font-tabular whitespace-nowrap"
                    style={
                      (settings.sleepFadeOutSec ?? 15) === sec
                        ? { backgroundColor: 'var(--accent)', color: '#fff' }
                        : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                    }
                  >
                    {sec === 0 ? t('pref.off') : `${sec}s`}
                  </button>
                ))}
              </div>
            </div>

            <div
              className="p-3.5 rounded-2xl border flex items-center justify-between gap-3"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold">
                  {t('pref.smartRewind')}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('pref.autoRewindAfter5mPause')}
                </div>
              </div>
              <div className="inline-flex gap-1 shrink-0">
                {[0, 5, 8, 15].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    aria-pressed={(settings.smartRewindSec ?? 8) === sec}
                    onClick={() => updateSettings({ smartRewindSec: sec })}
                    className="px-2 py-1 rounded-lg text-xs font-medium cursor-pointer font-tabular whitespace-nowrap"
                    style={
                      (settings.smartRewindSec ?? 8) === sec
                        ? { backgroundColor: 'var(--accent)', color: '#fff' }
                        : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                    }
                  >
                    {sec === 0 ? t('pref.off') : `${sec}s`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <label
            className="flex items-center justify-between p-3.5 rounded-2xl border cursor-pointer"
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
          >
            <div>
              <div className="text-xs font-semibold">
                {t('pref.preloadNextChapterAudio')}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {t('pref.seamlessChapterTransitionsWithReduced')}
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.preloadNextChapter}
              onChange={(e) => updateSettings({ preloadNextChapter: e.target.checked })}
              className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
            />
          </label>

          <label
            className="flex items-center justify-between p-3.5 rounded-2xl border cursor-pointer"
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
          >
            <div>
              <div className="text-xs font-semibold">
                {t('pref.autoCheckUpdatesOnStartup')}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {t('pref.checkForANewerVersion')}
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.autoCheckUpdate ?? true}
              onChange={(e) => updateSettings({ autoCheckUpdate: e.target.checked })}
              className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
            />
          </label>
        </section>

        {/* Desktop Tray & Background Playback Section */}
        {isDesktop && (
          <section className="space-y-2.5">
            <h3
              className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"
              style={{ color: 'var(--text-muted)' }}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>{t('pref.desktopSystemTrayBackground')}</span>
            </h3>
            <label
              className="flex items-center justify-between p-3.5 rounded-2xl border cursor-pointer"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <div className="text-xs font-semibold">
                  {t('pref.minimizeToSystemTrayOn')}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('pref.keepListeningInTheBackground')}
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.closeToTray}
                onChange={(e) => updateSettings({ closeToTray: e.target.checked })}
                className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
              />
            </label>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void quitDesktopApp()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-red-500/10 text-red-600 dark:text-red-400"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <Power className="w-3.5 h-3.5" />
                <span>{t('pref.quitEchoshelfCompletely')}</span>
              </button>
            </div>
          </section>
        )}

        {/* Keyboard Shortcuts Section */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
              <Keyboard className="w-3.5 h-3.5" />
              <span>{t('pref.keyboardShortcutsClickToRebind')}</span>
            </h3>
            <button
              type="button"
              onClick={() => {
                updateSettings({ shortcuts: { ...DEFAULT_SETTINGS.shortcuts } });
                showToast(t('pref.shortcutsResetToDefaults'), 'info');
              }}
              className="inline-flex items-center gap-1 text-xs cursor-pointer hover:underline"
              style={{ color: 'var(--text-secondary)' }}
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t('pref.resetDefaults')}</span>
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {SHORTCUT_FIELDS.map((item) => {
              const isRecording = recordingKey === item.key;
              return (
                <div
                  key={item.key}
                  className="flex items-center justify-between px-3 py-2 rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: isRecording ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <span className="text-xs">{t(item.labelKey)}</span>
                  <button
                    type="button"
                    onClick={() => setRecordingKey(isRecording ? null : item.key)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold cursor-pointer"
                    style={
                      isRecording
                        ? { backgroundColor: 'var(--accent)', color: '#fff' }
                        : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
                    }
                  >
                    {isRecording
                      ? t('pref.pressKey')
                      : formatKeyLabel(settings.shortcuts[item.key], t)}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {onReplayOnboarding && (
          <div
            className="pt-3 border-t flex items-center justify-between text-xs"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <span style={{ color: 'var(--text-muted)' }}>
              {t('pref.wantAQuickTourOf')}
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onReplayOnboarding();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{t('pref.replayQuickTour')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
