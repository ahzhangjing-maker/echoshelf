import React, { useEffect, useState } from 'react';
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
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'system', label: '跟随系统', desc: '自动切换浅/深色', icon: Monitor },
  { id: 'paper', label: '纸墨浅色', desc: '温暖宣纸与暖橙调', icon: Sun },
  { id: 'sepia', label: '护眼森绿', desc: '森林绿低蓝光舒缓', icon: ScrollText },
  { id: 'vinyl', label: '夜读深夜', desc: '深夜黑低眩光沉浸', icon: Moon },
];

const ACCENT_PRESETS: { id: AccentPresetId; label: string; color: string }[] = [
  { id: 'terracotta', label: '品牌暖橙（默认）', color: '#C45D35' },
  { id: 'forest', label: '森林绿', color: '#345448' },
  { id: 'indigo', label: '靛青蓝', color: '#3B5BDB' },
  { id: 'plum', label: '暮梅紫', color: '#8B4367' },
  { id: 'amber', label: '琥珀金', color: '#B86B1A' },
];

const SHORTCUT_FIELDS: { key: keyof KeyboardShortcutMap; label: string }[] = [
  { key: 'togglePlay', label: '播放 / 暂停' },
  { key: 'skipBack', label: '快退 / 上一句' },
  { key: 'skipForward', label: '快进 / 下一句' },
  { key: 'quickBookmark', label: '快速添加书签笔记' },
  { key: 'speedDown', label: '降低播放语速' },
  { key: 'speedUp', label: '提高播放语速' },
  { key: 'toggleImmersive', label: '进入 / 退出沉浸播放页' },
];

function formatKeyLabel(codeOrKey: string): string {
  if (codeOrKey === 'Space') return '空格 Space';
  if (codeOrKey === 'ArrowLeft') return '左方向键 ←';
  if (codeOrKey === 'ArrowRight') return '右方向键 →';
  if (codeOrKey === 'ArrowUp') return '上方向键 ↑';
  if (codeOrKey === 'ArrowDown') return '下方向键 ↓';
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
            <span>阅读主题</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {THEME_OPTIONS.map((t) => {
              const Icon = t.icon;
              const active = settings.theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => updateSettings({ theme: t.id })}
                  className="p-3 rounded-2xl border text-left transition-all cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                    borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <span style={{ color: active ? 'var(--accent)' : 'var(--text-secondary)' }}>
                    <Icon className="w-4 h-4 mb-1.5" />
                  </span>
                  <div className="text-xs font-semibold">{t.label}</div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {t.desc}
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
              <span>主题强调色</span>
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
                恢复暖陶橙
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
                  <span>{preset.label}</span>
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
                aria-label="自定义强调色"
              />
              <span>自定义色值</span>
            </label>
          </div>
        </section>

        {/* Playback Controls Section */}
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
            <Sliders className="w-3.5 h-3.5" />
            <span>播放与缓存策略</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div
              className="p-3.5 rounded-2xl border flex items-center justify-between"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <div className="text-xs font-semibold">快退步长</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  每次回退秒数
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
                    {sec}秒
                  </button>
                ))}
              </div>
            </div>

            <div
              className="p-3.5 rounded-2xl border flex items-center justify-between"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <div className="text-xs font-semibold">快进步长</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  每次前进秒数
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
                    {sec}秒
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
              <div className="text-xs font-semibold">预加载下一章音频</div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                听完当前章自动无缝切换至下一章，减少网络缓冲等待
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.preloadNextChapter}
              onChange={(e) => updateSettings({ preloadNextChapter: e.target.checked })}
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
              <span>桌面端系统托盘与后台常驻</span>
            </h3>
            <label
              className="flex items-center justify-between p-3.5 rounded-2xl border cursor-pointer"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <div className="text-xs font-semibold">关闭窗口时最小化到右下角系统托盘</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  点击右上角关闭按钮时不中断听书，可在托盘右键播控，或按系统媒体键 / Ctrl+Alt+Space 全局暂停与续播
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
                <span>完全退出 EchoShelf</span>
              </button>
            </div>
          </section>
        )}

        {/* Keyboard Shortcuts Section */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
              <Keyboard className="w-3.5 h-3.5" />
              <span>全局快捷键（点击右侧按键自定义）</span>
            </h3>
            <button
              type="button"
              onClick={() => {
                updateSettings({ shortcuts: { ...DEFAULT_SETTINGS.shortcuts } });
                showToast('已恢复默认快捷键配置', 'info');
              }}
              className="inline-flex items-center gap-1 text-xs cursor-pointer hover:underline"
              style={{ color: 'var(--text-secondary)' }}
            >
              <RotateCcw className="w-3 h-3" />
              <span>恢复默认</span>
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
                  <span className="text-xs">{item.label}</span>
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
                    {isRecording ? '请按键...' : formatKeyLabel(settings.shortcuts[item.key])}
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
            <span style={{ color: 'var(--text-muted)' }}>想重新了解 EchoShelf 核心玩法？</span>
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
              <span>重新打开 30 秒新手引导</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
