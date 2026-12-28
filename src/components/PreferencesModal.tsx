import type React from 'react';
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
  { id: 'paper', zh: '纸墨浅色', en: 'Paper Ink', descZh: '温暖宣纸与暖橙调', descEn: 'Warm paper & terracotta', icon: Sun },
  { id: 'sepia', zh: '护眼森绿', en: 'Forest Eye-Care', descZh: '森林绿低蓝光舒缓', descEn: 'Calm low-glare sage', icon: ScrollText },
  { id: 'vinyl', zh: '夜读深夜', en: 'Midnight', descZh: '深夜黑低眩光沉浸', descEn: 'Deep charcoal dark mode', icon: Moon },
];

const ACCENT_PRESETS: { id: AccentPresetId; zh: string; en: string; color: string }[] = [
  { id: 'terracotta', zh: '品牌暖橙（默认）', en: 'Terracotta (Default)', color: '#C45D35' },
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
  if (codeOrKey === 'Space') return isEn ? 'Space' : '空格 Space';
  if (codeOrKey === 'ArrowLeft') return isEn ? 'Left ←' : '左方向键 ←';
  if (codeOrKey === 'ArrowRight') return isEn ? 'Right →' : '右方向键 →';
  if (codeOrKey === 'ArrowUp') return isEn ? 'Up ↑' : '上方向键 ↑';
  if (codeOrKey === 'ArrowDown') return isEn ? 'Down ↓' : '下方向键 ↓';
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
        className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-3xl border p-5 sm:p-6 space-y-6"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-float)',
        }}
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
            <span>{isEn ? 'Reading Theme' : '阅读主题'}</span>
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
              <span>{isEn ? 'Accent Color' : '主题强调色'}</span>
            </h3>
            {settings.customAccentHex && (
              <button
                type="button"
                onClick={() =>
                  updateSettings({ accentPreset: 'terracotta', customAccentHex: undefined })
                }
                className="text-xs hover:underline cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                {isEn ? 'Reset Terracotta' : '恢复暖陶橙'}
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
                value={settings.customAccentHex || '#C45D35'}
                onChange={(e) => updateSettings({ customAccentHex: e.target.value })}
                className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0"
                aria-label={isEn ? 'Custom Accent Color' : '自定义强调色'}
              />
              <span>{isEn ? 'Custom Hex' : '自定义色值'}</span>
            </label>
          </div>
        </section>

        {/* Playback Controls Section */}
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
            <Sliders className="w-3.5 h-3.5" />
            <span>{isEn ? 'Playback & Ergonomics' : '播放与缓存策略'}</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div
              className="p-3.5 rounded-2xl border flex items-center justify-between"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <div className="text-xs font-semibold">{isEn ? 'Skip Back' : '快退步长'}</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {isEn ? 'Seconds per rewind' : '每次回退秒数'}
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
                <div className="text-xs font-semibold">{isEn ? 'Skip Forward' : '快进步长'}</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {isEn ? 'Seconds per jump' : '每次前进秒数'}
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
              className="p-3.5 rounded-2xl border flex items-center justify-between"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <div className="text-xs font-semibold">
                  {isEn ? 'Sleep Timer Fade-Out' : '睡眠定时淡出时长'}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {isEn ? 'Gentle volume taper before pause' : '定时结束前平滑降低音量'}
                </div>
              </div>
              <div className="inline-flex gap-1">
                {[0, 10, 15, 30].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => updateSettings({ sleepFadeOutSec: sec })}
                    className="px-2 py-1 rounded-lg text-xs font-medium cursor-pointer font-tabular"
                    style={
                      (settings.sleepFadeOutSec ?? 15) === sec
                        ? { backgroundColor: 'var(--accent)', color: '#fff' }
                        : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                    }
                  >
                    {sec === 0 ? (isEn ? 'Off' : '关闭') : `${sec}s`}
                  </button>
                ))}
              </div>
            </div>

            <div
              className="p-3.5 rounded-2xl border flex items-center justify-between"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <div className="text-xs font-semibold">
                  {isEn ? 'Smart Rewind' : '久停智能回退'}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {isEn ? 'Auto-rewind after ≥5m pause' : '暂停超 5 分钟续播自动回退'}
                </div>
              </div>
              <div className="inline-flex gap-1">
                {[0, 5, 8, 15].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => updateSettings({ smartRewindSec: sec })}
                    className="px-2 py-1 rounded-lg text-xs font-medium cursor-pointer font-tabular"
                    style={
                      (settings.smartRewindSec ?? 8) === sec
                        ? { backgroundColor: 'var(--accent)', color: '#fff' }
                        : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                    }
                  >
                    {sec === 0 ? (isEn ? 'Off' : '关闭') : `${sec}s`}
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
                {isEn ? 'Preload Next Chapter Audio' : '预加载下一章音频'}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {isEn
                  ? 'Seamless chapter transitions with reduced buffering delay'
                  : '听完当前章自动无缝切换至下一章，减少网络缓冲等待'}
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
                {isEn ? 'Auto-Check Updates on Startup' : '启动时自动检查更新'}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {isEn
                  ? 'Check for a newer version automatically after launch (turn off for strict offline use)'
                  : '启动约 3.5 秒后自动检查新版本；关闭后仅在你手动点击版本号时检查，适合纯离线环境'}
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
              <span>{isEn ? 'Desktop System Tray & Background' : '桌面端系统托盘与后台常驻'}</span>
            </h3>
            <label
              className="flex items-center justify-between p-3.5 rounded-2xl border cursor-pointer"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <div className="text-xs font-semibold">
                  {isEn ? 'Minimize to System Tray on Close' : '关闭窗口时最小化到右下角系统托盘'}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {isEn
                    ? 'Keep listening in the background; control via tray menu or media keys / Ctrl+Alt+Space'
                    : '点击右上角关闭按钮时不中断听书，可在托盘右键播控，或按系统媒体键 / Ctrl+Alt+Space 全局暂停与续播'}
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
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-red-500/10 text-red-500"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <Power className="w-3.5 h-3.5" />
                <span>{isEn ? 'Quit EchoShelf Completely' : '完全退出 EchoShelf'}</span>
              </button>
            </div>
          </section>
        )}

        {/* Keyboard Shortcuts Section */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
              <Keyboard className="w-3.5 h-3.5" />
              <span>{isEn ? 'Keyboard Shortcuts (Click to Rebind)' : '全局快捷键（点击右侧按键自定义）'}</span>
            </h3>
            <button
              type="button"
              onClick={() => {
                updateSettings({ shortcuts: { ...DEFAULT_SETTINGS.shortcuts } });
                showToast(isEn ? 'Shortcuts reset to defaults' : '已恢复默认快捷键配置', 'info');
              }}
              className="inline-flex items-center gap-1 text-xs cursor-pointer hover:underline"
              style={{ color: 'var(--text-secondary)' }}
            >
              <RotateCcw className="w-3 h-3" />
              <span>{isEn ? 'Reset Defaults' : '恢复默认'}</span>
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
                      ? isEn
                        ? 'Press key...'
                        : '请按键...'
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
              {isEn ? 'Want a quick tour of EchoShelf?' : '想重新了解 EchoShelf 核心玩法？'}
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onReplayOnboarding();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{isEn ? 'Replay Quick Tour' : '重新打开 30 秒新手引导'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
