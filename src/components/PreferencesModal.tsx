import type React from 'react';
import { translate } from '../i18n/index';
import { useEffect, useState } from 'react';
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
  zh: string;
  en: string;
  descZh: string;
  descEn: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'system', zh: '跟随系统', en: 'System', descZh: '自动切换浅/深色', descEn: 'Match OS appearance', icon: Monitor },
  { id: 'paper', zh: '纸墨浅色', en: 'Paper Ink', descZh: '温暖宣纸与声波蓝', descEn: 'Warm paper & wave blue', icon: Sun },
  { id: 'sepia', zh: '护眼森绿', en: 'Forest Eye-Care', descZh: '森林绿低蓝光舒缓', descEn: 'Calm low-glare sage', icon: ScrollText },
  { id: 'vinyl', zh: '夜读深夜', en: 'Midnight', descZh: '深夜黑低眩光沉浸', descEn: 'Deep charcoal dark mode', icon: Moon },
];

const ACCENT_PRESETS: { id: AccentPresetId; zh: string; en: string; color: string }[] = [
  { id: 'terracotta', zh: '品牌声波蓝（默认）', en: 'Wave Blue (Default)', color: '#4F46E5' },
  { id: 'clay', zh: '陶土橙', en: 'Terracotta', color: '#C45D35' },
  { id: 'coral', zh: '珊瑚橙', en: 'Coral Orange', color: '#FF622E' },
  { id: 'forest', zh: '森林绿', en: 'Forest', color: '#345448' },
  { id: 'indigo', zh: '靛青蓝', en: 'Indigo', color: '#3B5BDB' },
  { id: 'plum', zh: '暮梅紫', en: 'Plum', color: '#8B4367' },
  { id: 'amber', zh: '琥珀金', en: 'Amber', color: '#B86B1A' },
];

const SHORTCUT_FIELDS: { key: keyof KeyboardShortcutMap; zh: string; en: string }[] = [
  { key: 'togglePlay', zh: '播放 / 暂停', en: 'Play / Pause' },
  { key: 'skipBack', zh: '快退 / 上一句', en: 'Skip Back / Prev Line' },
  { key: 'skipForward', zh: '快进 / 下一句', en: 'Skip Forward / Next Line' },
  { key: 'quickBookmark', zh: '快速添加书签笔记', en: 'Quick Bookmark & Note' },
  { key: 'speedDown', zh: '降低播放语速', en: 'Decrease Speed' },
  { key: 'speedUp', zh: '提高播放语速', en: 'Increase Speed' },
  { key: 'toggleImmersive', zh: '进入 / 退出沉浸播放页', en: 'Toggle Immersive Player' },
];

function formatKeyLabel(codeOrKey: string, isEn = false): string {
  const locale = isEn ? 'en' : 'zh';
  if (codeOrKey === 'Space') return translate(locale, 'pref.space');
  if (codeOrKey === 'ArrowLeft') return translate(locale, 'pref.left');
  if (codeOrKey === 'ArrowRight') return translate(locale, 'pref.right');
  if (codeOrKey === 'ArrowUp') return translate(locale, 'pref.up');
  if (codeOrKey === 'ArrowDown') return translate(locale, 'pref.down');
  return codeOrKey.toUpperCase();
}

export const PreferencesModal: React.FC<PreferencesModalProps> = ({
  open,
  onClose,
  onReplayOnboarding,
}) => {
  const { settings, updateSettings, showToast, resolvedLocale, t } = useEchoShelf();
  const isEn = resolvedLocale === 'en';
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
      showToast(`已更新快捷键为 ${formatKeyLabel(captured)}`, 'success');
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, recordingKey, settings.shortcuts, showToast, updateSettings]);

  useEffect(() => {
    if (!open || recordingKey) return;
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [open, recordingKey, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="外观、播放与快捷键设置"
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
            aria-label="关闭设置"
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
            <span>{translate(resolvedLocale, 'pref.readingTheme')}</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {THEME_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = settings.theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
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
                  <div className="text-xs font-semibold">{isEn ? opt.en : opt.zh}</div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {isEn ? opt.descEn : opt.descZh}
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
              <span>{translate(resolvedLocale, 'pref.accentColor')}</span>
            </h3>
            {settings.customAccentHex && (
              <button
                type="button"
                onClick={() =>
                  updateSettings({ accentPreset: 'terracotta', customAccentHex: undefined })
                }
                className="text-xs hover:underline cursor-pointer"
                style={{ color: 'var(--accent-text)' }}
              >
                {translate(resolvedLocale, 'pref.resetTerracotta')}
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {ACCENT_PRESETS.map((preset) => {
              const active = !settings.customAccentHex && settings.accentPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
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
                  <span>{isEn ? preset.en : preset.zh}</span>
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
                aria-label={translate(resolvedLocale, 'pref.customAccentColor')}
              />
              <span>{translate(resolvedLocale, 'pref.customHex')}</span>
            </label>
          </div>
        </section>

        {/* Playback Controls Section */}
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
            <Sliders className="w-3.5 h-3.5" />
            <span>{translate(resolvedLocale, 'pref.playbackErgonomics')}</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div
              className="p-3.5 rounded-2xl border flex items-center justify-between"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <div className="text-xs font-semibold">{translate(resolvedLocale, 'pref.skipBack')}</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {translate(resolvedLocale, 'pref.secondsPerRewind')}
                </div>
              </div>
              <div className="inline-flex gap-1">
                {[15, 30].map((sec) => (
                  <button
                    key={sec}
                    type="button"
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
                <div className="text-xs font-semibold">{translate(resolvedLocale, 'pref.skipForward')}</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {translate(resolvedLocale, 'pref.secondsPerJump')}
                </div>
              </div>
              <div className="inline-flex gap-1">
                {[15, 30].map((sec) => (
                  <button
                    key={sec}
                    type="button"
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
                  {translate(resolvedLocale, 'pref.sleepTimerFadeOut')}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {translate(resolvedLocale, 'pref.gentleVolumeTaperBeforePause')}
                </div>
              </div>
              <div className="inline-flex gap-1 shrink-0">
                {[0, 10, 15, 30].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => updateSettings({ sleepFadeOutSec: sec })}
                    className="px-2 py-1 rounded-lg text-xs font-medium cursor-pointer font-tabular whitespace-nowrap"
                    style={
                      (settings.sleepFadeOutSec ?? 15) === sec
                        ? { backgroundColor: 'var(--accent)', color: '#fff' }
                        : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                    }
                  >
                    {sec === 0 ? (translate(resolvedLocale, 'pref.off')) : `${sec}s`}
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
                  {translate(resolvedLocale, 'pref.smartRewind')}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {translate(resolvedLocale, 'pref.autoRewindAfter5mPause')}
                </div>
              </div>
              <div className="inline-flex gap-1 shrink-0">
                {[0, 5, 8, 15].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => updateSettings({ smartRewindSec: sec })}
                    className="px-2 py-1 rounded-lg text-xs font-medium cursor-pointer font-tabular whitespace-nowrap"
                    style={
                      (settings.smartRewindSec ?? 8) === sec
                        ? { backgroundColor: 'var(--accent)', color: '#fff' }
                        : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                    }
                  >
                    {sec === 0 ? (translate(resolvedLocale, 'pref.off')) : `${sec}s`}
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
                {translate(resolvedLocale, 'pref.preloadNextChapterAudio')}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {translate(resolvedLocale, 'pref.seamlessChapterTransitionsWithReduced')}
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
                {translate(resolvedLocale, 'pref.autoCheckUpdatesOnStartup')}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {translate(resolvedLocale, 'pref.checkForANewerVersion')}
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
              <span>{translate(resolvedLocale, 'pref.desktopSystemTrayBackground')}</span>
            </h3>
            <label
              className="flex items-center justify-between p-3.5 rounded-2xl border cursor-pointer"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <div className="text-xs font-semibold">
                  {translate(resolvedLocale, 'pref.minimizeToSystemTrayOn')}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {translate(resolvedLocale, 'pref.keepListeningInTheBackground')}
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
                <span>{translate(resolvedLocale, 'pref.quitEchoshelfCompletely')}</span>
              </button>
            </div>
          </section>
        )}

        {/* Keyboard Shortcuts Section */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
              <Keyboard className="w-3.5 h-3.5" />
              <span>{translate(resolvedLocale, 'pref.keyboardShortcutsClickToRebind')}</span>
            </h3>
            <button
              type="button"
              onClick={() => {
                updateSettings({ shortcuts: { ...DEFAULT_SETTINGS.shortcuts } });
                showToast(translate(resolvedLocale, 'pref.shortcutsResetToDefaults'), 'info');
              }}
              className="inline-flex items-center gap-1 text-xs cursor-pointer hover:underline"
              style={{ color: 'var(--text-secondary)' }}
            >
              <RotateCcw className="w-3 h-3" />
              <span>{translate(resolvedLocale, 'pref.resetDefaults')}</span>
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
                  <span className="text-xs">{isEn ? item.en : item.zh}</span>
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
                      ? translate(resolvedLocale, 'pref.pressKey')
                      : formatKeyLabel(settings.shortcuts[item.key], isEn)}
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
              {translate(resolvedLocale, 'pref.wantAQuickTourOf')}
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
              <span>{translate(resolvedLocale, 'pref.replayQuickTour')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
