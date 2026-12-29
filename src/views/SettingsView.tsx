import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Cloud,
  Compass,
  Download,
  Globe,
  HardDriveDownload,
  Headphones,
  Info,
  Keyboard,
  Monitor,
  Moon,
  Music,
  Palette,
  Power,
  RefreshCw,
  RotateCcw,
  Rss,
  ScrollText,
  Settings,
  Sliders,
  Sun,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { DEFAULT_SETTINGS } from '../storage/libraryStore';
import { exportTextFile } from '../utils/exportHelper';
import { getTodayDateKey } from '../utils/format';
import { isTauriDesktop } from '../utils/nativeFetch';
import { quitDesktopApp } from '../utils/desktopBridge';
import { APP_VERSION } from '../utils/updater';
import type { AccentPresetId, AppLocale, AppTheme, KeyboardShortcutMap } from '../types/book';

export interface SettingsViewProps {
  onOpenAbout: () => void;
  onOpenUpdate: () => void;
  onOpenInstall?: () => void;
  onReplayOnboarding: () => void;
}

const THEME_OPTIONS: {
  id: AppTheme;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'system', label: '跟随系统', desc: '自动切换浅 / 深色', icon: Monitor },
  { id: 'paper', label: '纸墨浅色', desc: '温暖宣纸与声波蓝', icon: Sun },
  { id: 'sepia', label: '护眼森绿', desc: '森林绿低蓝光舒缓', icon: ScrollText },
  { id: 'vinyl', label: '夜读深夜', desc: '深夜黑低眩光沉浸', icon: Moon },
];

const ACCENT_PRESETS: { id: AccentPresetId; label: string; color: string }[] = [
  { id: 'terracotta', label: '品牌声波蓝', color: '#4F46E5' },
  { id: 'clay', label: '陶土橙', color: '#C45D35' },
  { id: 'coral', label: '珊瑚橙', color: '#FF622E' },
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
  if (codeOrKey === 'Space') return '空格';
  if (codeOrKey === 'ArrowLeft') return '←';
  if (codeOrKey === 'ArrowRight') return '→';
  if (codeOrKey === 'ArrowUp') return '↑';
  if (codeOrKey === 'ArrowDown') return '↓';
  return codeOrKey.toUpperCase();
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  onOpenAbout,
  onOpenUpdate,
  onOpenInstall,
  onReplayOnboarding,
}) => {
  const { settings, updateSettings, showToast, books, setActiveTab, exportBackupPayload } = useEchoShelf();
  const { sources: musicSources } = useMusicPlayer();
  const [recordingKey, setRecordingKey] = useState<keyof KeyboardShortcutMap | null>(null);
  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const isDesktop = isTauriDesktop();

  const handleQuickBackup = async () => {
    if (isExportingBackup) return;
    setIsExportingBackup(true);
    try {
      const payload = await exportBackupPayload({ includeStoredText: false });
      const json = JSON.stringify(payload, null, 2);
      const filename = `echoshelf-backup-${getTodayDateKey()}.json`;
      const result = await exportTextFile(filename, json, 'application/json;charset=utf-8');
      if (result === 'cancelled') return;
      if (result === 'copied') {
        showToast(`已复制备份 JSON（${payload.books.length} 本书 · ${payload.notes.length} 条笔记）`, 'success');
      } else if (result === 'shared') {
        showToast(`已分享备份文件（${payload.books.length} 本书 · ${payload.notes.length} 条笔记）`, 'success');
      } else {
        showToast(`已导出完整备份（${payload.books.length} 本书 · ${payload.notes.length} 条笔记）`, 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出备份失败', 'error');
    } finally {
      setIsExportingBackup(false);
    }
  };

  useEffect(() => {
    if (!recordingKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecordingKey(null);
        return;
      }
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      const captured =
        e.code === 'Space' || e.code.startsWith('Arrow') ? e.code : e.key.toLowerCase();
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
  }, [recordingKey, settings.shortcuts, showToast, updateSettings]);

  const moduleCounts = useMemo(() => {
    let reading = 0;
    let audiobooks = 0;
    let podcasts = 0;
    for (const b of books) {
      if (b.sourceKind === 'rss') podcasts++;
      else if (
        b.sourceKind === 'local-audio' ||
        b.sourceKind === 'audiobookshelf' ||
        b.sourceKind === 'librivox' ||
        b.sourceKind === 'studio-synthesized'
      ) {
        audiobooks++;
      } else {
        reading++;
      }
    }
    return { reading, audiobooks, podcasts, music: musicSources.length };
  }, [books, musicSources.length]);

  return (
    <div className="echo-page">
      {/* Header */}
      <header className="echo-page-header">
        <div>
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5" style={{ color: 'var(--accent-text)' }} />
            <h2 className="font-serif-editorial echo-page-title">设置中心</h2>
          </div>
          <p className="echo-page-desc">
            集中管理外观主题、播放手感、快捷键、四大内容板块数据源与应用更新。
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('stats')}
            className="echo-btn-secondary"
          >
            <BarChart3 className="w-4 h-4" style={{ color: 'var(--accent-text)' }} />
            <span>听读统计</span>
          </button>
          <button type="button" onClick={onOpenUpdate} className="echo-btn-secondary">
            <RefreshCw className="w-4 h-4" />
            <span>v{APP_VERSION}</span>
          </button>
        </div>
      </header>

      {/* Four Modules Source Overview */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {(
          [
            {
              label: '阅读书库',
              count: `${moduleCounts.reading} 本`,
              formats: 'EPUB / TXT / PDF / OPDS / Legado',
              icon: BookOpen,
              tab: 'shelf' as const,
              sourceTab: 'import' as const,
              sourceActionLabel: '导入书源',
              color: 'var(--accent-text)',
            },
            {
              label: '听书空间',
              count: `${moduleCounts.audiobooks} 部`,
              formats: 'MP3 / M4B / FLAC / Audiobookshelf',
              icon: Headphones,
              tab: 'audiobooks' as const,
              sourceTab: 'audiobooks' as const,
              sourceActionLabel: '管理听书源',
              color: 'var(--brand-terracotta)',
            },
            {
              label: '播客订阅',
              count: `${moduleCounts.podcasts} 档`,
              formats: 'RSS 2.0 / XML / 精选预设',
              icon: Rss,
              tab: 'podcasts' as const,
              sourceTab: 'podcasts' as const,
              sourceActionLabel: '订阅播客源',
              color: 'var(--brand-terracotta)',
            },
            {
              label: '音乐音源',
              count: `${moduleCounts.music} 个`,
              formats: 'LX / 插件 / Subsonic / M3U / 本地',
              icon: Music,
              tab: 'music' as const,
              sourceTab: 'music' as const,
              sourceActionLabel: '管理音源',
              color: 'var(--brand-coral)',
            },
          ] as const
        ).map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-colors hover:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <button
                type="button"
                onClick={() => setActiveTab(card.tab)}
                className="text-left cursor-pointer space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {card.label}
                  </span>
                  <Icon className="w-4 h-4" style={{ color: card.color }} />
                </div>
                <div className="text-lg font-bold font-tabular">{card.count}</div>
                <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                  {card.formats}
                </div>
              </button>
              <div className="pt-2 border-t flex items-center justify-between" style={{ borderColor: 'var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => setActiveTab(card.sourceTab)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline cursor-pointer"
                  style={{ color: 'var(--accent-text)' }}
                >
                  <span>{card.sourceActionLabel}</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
      </section>

      {/* Appearance & Language Card */}
      <section
        className="rounded-2xl border p-5 space-y-5"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="space-y-2.5">
          <h3
            className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"
            style={{ color: 'var(--text-muted)' }}
          >
            <Sun className="w-3.5 h-3.5" />
            <span>外观主题</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {THEME_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = settings.theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateSettings({ theme: opt.id })}
                  className="p-3.5 rounded-2xl border text-left transition-all cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                    borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <span style={{ color: active ? 'var(--accent-text)' : 'var(--text-secondary)' }}>
                    <Icon className="w-4 h-4 mb-1.5" />
                  </span>
                  <div className="text-xs font-semibold">{opt.label}</div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {opt.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3
              className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"
              style={{ color: 'var(--text-muted)' }}
            >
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
                style={{ color: 'var(--accent-text)' }}
              >
                恢复默认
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
                    color: active ? 'var(--accent-text)' : 'var(--text-primary)',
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
                value={settings.customAccentHex || '#4F46E5'}
                onChange={(e) => updateSettings({ customAccentHex: e.target.value })}
                className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0"
                aria-label="自定义主题色"
              />
              <span>自定义色</span>
            </label>
          </div>
        </div>

        <div className="space-y-2.5">
          <h3
            className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"
            style={{ color: 'var(--text-muted)' }}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>界面语言</span>
          </h3>
          <div className="grid grid-cols-3 gap-2 max-w-md">
            {(
              [
                { id: 'auto' as AppLocale, label: '跟随系统' },
                { id: 'zh' as AppLocale, label: '简体中文' },
                { id: 'en' as AppLocale, label: 'English' },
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
                    color: active ? 'var(--accent-text)' : 'var(--text-primary)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Playback & Ergonomics Card */}
      <section
        className="rounded-2xl border p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        <h3
          className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"
          style={{ color: 'var(--text-muted)' }}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>播放与收听体验</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div
            className="p-3.5 rounded-2xl border flex items-center justify-between"
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
          >
            <div>
              <div className="text-xs font-semibold">快退步长</div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                每次点击快退的秒数
              </div>
            </div>
            <div className="inline-flex gap-1">
              {[15, 30].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => updateSettings({ skipBackSec: sec })}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer font-tabular"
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
              <div className="text-xs font-semibold">快进步长</div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                每次点击快进的秒数
              </div>
            </div>
            <div className="inline-flex gap-1">
              {[15, 30].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => updateSettings({ skipForwardSec: sec })}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer font-tabular"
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
              <div className="text-xs font-semibold">睡眠定时淡出</div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                结束前平缓降低音量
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
                  {sec === 0 ? '关闭' : `${sec}s`}
                </button>
              ))}
            </div>
          </div>

          <div
            className="p-3.5 rounded-2xl border flex items-center justify-between gap-3"
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold">暂停后智能回退</div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                暂停超过 5 分钟续播自动回退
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
                  {sec === 0 ? '关闭' : `${sec}s`}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label
            className="flex items-center justify-between p-3.5 rounded-2xl border cursor-pointer"
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
          >
            <div>
              <div className="text-xs font-semibold">自动预加载下一章音频</div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                减少章节切换等待，听书更连贯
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
              <div className="text-xs font-semibold">启动时自动检查新版本</div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                严格离线使用时可关闭此项
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.autoCheckUpdate ?? true}
              onChange={(e) => updateSettings({ autoCheckUpdate: e.target.checked })}
              className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
            />
          </label>
        </div>

        {isDesktop && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <label className="flex items-center gap-2.5 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={settings.closeToTray}
                onChange={(e) => updateSettings({ closeToTray: e.target.checked })}
                className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
              />
              <span className="font-medium">点击关闭按钮时最小化到系统托盘后台继续播放</span>
            </label>
            <button
              type="button"
              onClick={() => void quitDesktopApp()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-red-500/10"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--brand-coral)' }}
            >
              <Power className="w-3.5 h-3.5" />
              <span>彻底退出应用</span>
            </button>
          </div>
        )}
      </section>

      {/* Keyboard Shortcuts Card */}
      <section
        className="rounded-2xl border p-5 space-y-3"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center justify-between">
          <h3
            className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"
            style={{ color: 'var(--text-muted)' }}
          >
            <Keyboard className="w-3.5 h-3.5" />
            <span>全局快捷键（点击按键即可重新录制）</span>
          </h3>
          <button
            type="button"
            onClick={() => {
              updateSettings({ shortcuts: { ...DEFAULT_SETTINGS.shortcuts } });
              showToast('已恢复默认快捷键', 'info');
            }}
            className="inline-flex items-center gap-1 text-xs cursor-pointer hover:underline"
            style={{ color: 'var(--text-secondary)' }}
          >
            <RotateCcw className="w-3 h-3" />
            <span>恢复默认</span>
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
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

      {/* Data Backup & WebDAV Sync Card */}
      <section
        className="rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="space-y-1">
          <h3
            className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"
            style={{ color: 'var(--text-muted)' }}
          >
            <Cloud className="w-3.5 h-3.5" />
            <span>数据备份与 WebDAV 云同步</span>
          </h3>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {settings.webdavConfig?.enabled && settings.webdavConfig?.endpointUrl
              ? `已连接 WebDAV（${settings.webdavConfig.endpointUrl.replace(/^https?:\/\//, '').split('/')[0]}）${
                  settings.webdavConfig.lastSyncedAt
                    ? ` · 上次同步 ${new Date(settings.webdavConfig.lastSyncedAt).toLocaleString()}`
                    : ''
                }`
              : '支持一键导出全库 JSON 备份（书架、进度、笔记、设置），或在统计页配置 WebDAV 自动同步。'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isExportingBackup}
            onClick={() => void handleQuickBackup()}
            className="echo-btn-secondary !h-8 !text-xs disabled:opacity-60"
          >
            <HardDriveDownload className="w-3.5 h-3.5" />
            <span>{isExportingBackup ? '导出中...' : '一键导出备份'}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('stats')}
            className="echo-btn-secondary !h-8 !text-xs"
          >
            <Cloud className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
            <span>WebDAV 与恢复</span>
          </button>
        </div>
      </section>

      {/* About & Quick Actions Footer Card */}
      <section
        className="rounded-2xl border p-5 flex flex-wrap items-center justify-between gap-3"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="space-y-0.5">
          <div className="text-sm font-semibold">EchoShelf · 回声 v{APP_VERSION}</div>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            开源跨平台阅读、听书、播客与音乐工作台
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onReplayOnboarding} className="echo-btn-secondary !h-8 !text-xs">
            <Compass className="w-3.5 h-3.5" />
            <span>快速引导</span>
          </button>
          {onOpenInstall && (
            <button type="button" onClick={onOpenInstall} className="echo-btn-secondary !h-8 !text-xs">
              <Download className="w-3.5 h-3.5" />
              <span>客户端下载</span>
            </button>
          )}
          <button type="button" onClick={onOpenAbout} className="echo-btn-secondary !h-8 !text-xs">
            <Info className="w-3.5 h-3.5" />
            <span>关于应用</span>
          </button>
        </div>
      </section>
    </div>
  );
};
