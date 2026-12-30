import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Compass,
  Copy,
  Download,
  ExternalLink,
  HardDriveDownload,
  Headphones,
  Info,
  Keyboard,
  Music,
  Palette,
  Power,
  RefreshCw,
  RotateCcw,
  Rss,
  Sliders,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { DEFAULT_SETTINGS } from '../storage/libraryStore';
import { copyTextToClipboard, exportTextFile } from '../utils/exportHelper';
import { getTodayDateKey } from '../utils/format';
import { isTauriDesktop } from '../utils/nativeFetch';
import { isHapticsEnabled, setHapticsEnabled, triggerHaptic } from '../utils/haptics';
import { quitDesktopApp } from '../utils/desktopBridge';
import {
  ALTSTORE_SOURCE_URL,
  APP_VERSION,
  checkForAppUpdate,
  detectClientChannel,
  isUpdateVersionIgnored,
  RELEASES_LATEST_URL,
  setIgnoredUpdateVersion,
  type AvailableUpdateInfo,
} from '../utils/updater';
import { SUPPORTED_LOCALES } from '../i18n';
import { SourceManagementCenter } from '../components/SourceManagementCenter';
import { loadSavedBookSources, saveSavedBookSources } from '../sources/smartBookImport';
import {
  buildConfigBundle,
  mergeAiConfigSafe,
  mergeAudiobookshelfConfigSafe,
  mergeBookSourcesForImport,
  mergeMusicSourcesForImport,
  parseConfigBundle,
} from '../utils/configBundle';
import type {
  AccentPresetId,
  AppLocale,
  AppTheme,
  KeyboardShortcutMap,
} from '../types/book';
import { SettingsAiApiSection } from './settings/SettingsAiApiSection';

export interface SettingsViewProps {
  updateInfo?: AvailableUpdateInfo | null;
  onOpenAbout: () => void;
  onOpenUpdate: () => void;
  onOpenInstall?: () => void;
  onReplayOnboarding: () => void;
  onUpdateInfoChange?: (info: AvailableUpdateInfo | null) => void;
}

type SettingsSectionId =
  | 'basic'
  | 'aiApi'
  | 'playback'
  | 'shortcuts'
  | 'sources'
  | 'update'
  | 'about';

const NAV_ITEMS: {
  id: SettingsSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'basic', label: '基本设置', icon: Palette },
  { id: 'aiApi', label: '自定义 AI API', icon: Sparkles },
  { id: 'playback', label: '播放设置', icon: Sliders },
  { id: 'shortcuts', label: '快捷键设置', icon: Keyboard },
  { id: 'sources', label: '数据源与备份', icon: Cloud },
  { id: 'update', label: '软件更新', icon: RefreshCw },
  { id: 'about', label: '关于 EchoShelf', icon: Info },
];

const THEME_OPTIONS: {
  id: AppTheme;
  label: string;
  shortLabel: string;
  bg: string;
  surface: string;
  text: string;
}[] = [
  { id: 'system', label: '跟随系统（自动浅/深色）', shortLabel: '跟随系统', bg: 'linear-gradient(135deg, #F7F3EB 50%, #17191D 50%)', surface: '#FFFCF7', text: '#242220' },
  { id: 'paper', label: '纸墨浅色（温暖宣纸）', shortLabel: '纸墨浅色', bg: '#F7F3EB', surface: '#FFFCF7', text: '#242220' },
  { id: 'sepia', label: '护眼森绿（低蓝光舒缓）', shortLabel: '护眼森绿', bg: '#EEF2EC', surface: '#F9FBF7', text: '#1F2B26' },
  { id: 'vinyl', label: '夜读深夜（深黑低眩光）', shortLabel: '夜读深夜', bg: '#17191D', surface: '#23262B', text: '#F7F3EB' },
];

const ACCENT_PRESETS: { id: AccentPresetId | 'custom'; label: string; swatch?: string }[] = [
  { id: 'clay', label: '陶土橙（品牌同源）', swatch: '#C45D35' },
  { id: 'terracotta', label: '品牌声波蓝', swatch: '#4F46E5' },
  { id: 'coral', label: '珊瑚橙', swatch: '#FF622E' },
  { id: 'forest', label: '森林绿', swatch: '#345448' },
  { id: 'indigo', label: '靛青蓝', swatch: '#3B5BDB' },
  { id: 'plum', label: '暮梅紫', swatch: '#8B4367' },
  { id: 'amber', label: '琥珀金', swatch: '#B86B1A' },
  { id: 'custom', label: '自定义色值...' },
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

const selectClass =
  'block w-full min-w-0 max-w-full sm:max-w-sm px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium outline-none cursor-pointer transition-colors focus:border-[var(--accent)]';


export const SettingsView: React.FC<SettingsViewProps> = ({
  updateInfo,
  onOpenAbout,
  onOpenUpdate,
  onOpenInstall,
  onReplayOnboarding,
  onUpdateInfoChange,
}) => {
  const { settings, updateSettings, showToast, books, setActiveTab, exportBackupPayload, t } =
    useEchoShelf();
  const { sources: musicSources, setSources: setMusicSources } = useMusicPlayer();

  const [activeSection, setActiveSection] = useState<SettingsSectionId>('basic');
  const [recordingKey, setRecordingKey] = useState<keyof KeyboardShortcutMap | null>(null);
  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const [includeSecretsInBundle, setIncludeSecretsInBundle] = useState(false);
  const [bookSourcesRevision, setBookSourcesRevision] = useState(0);
  const [hapticsOn, setHapticsOn] = useState<boolean>(() => isHapticsEnabled());
  const [localUpdateInfo, setLocalUpdateInfo] = useState<AvailableUpdateInfo | null>(
    updateInfo ?? null
  );
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const configBundleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setLocalUpdateInfo(updateInfo ?? null);
  }, [updateInfo]);

  const isDesktop = isTauriDesktop();
  const clientChannel = detectClientChannel();
  const isIosClient = clientChannel === 'capacitor-ios';
  const currentUpdateInfo = localUpdateInfo ?? updateInfo ?? null;
  const updateAvailable = Boolean(currentUpdateInfo?.hasUpdate && !currentUpdateInfo?.ignored);
  const updateLatestVersion = currentUpdateInfo?.latestVersion || null;
  const updateDownloadUrl =
    currentUpdateInfo?.directDownloadUrl || currentUpdateInfo?.releaseUrl || RELEASES_LATEST_URL;

  const applyUpdateInfo = (next: AvailableUpdateInfo | null) => {
    setLocalUpdateInfo(next);
    onUpdateInfoChange?.(next);
  };

  const handleCheckUpdate = async (force = false) => {
    if (isCheckingUpdate) return;
    setIsCheckingUpdate(true);
    try {
      const res = await checkForAppUpdate({ force });
      const next: AvailableUpdateInfo = {
        ...res,
        ignored: res.hasUpdate && isUpdateVersionIgnored(res.latestVersion),
      };
      applyUpdateInfo(next);
      if (!next.hasUpdate) {
        showToast(`当前已是最新版本 v${APP_VERSION}`, 'success');
      } else if (next.ignored) {
        showToast(`已忽略新版 v${next.latestVersion} 的更新提醒`, 'info');
      } else {
        showToast(`发现新版本 v${next.latestVersion}`, 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '检查更新失败，请检查网络连接', 'error');
    } finally {
      setIsCheckingUpdate(false);
    }
  };

  const handleIgnoreUpdate = () => {
    if (!updateLatestVersion) return;
    setIgnoredUpdateVersion(updateLatestVersion);
    applyUpdateInfo(currentUpdateInfo ? { ...currentUpdateInfo, ignored: true } : null);
    showToast(`已忽略新版 v${updateLatestVersion} 的更新提醒`, 'info');
  };

  const handleRestoreUpdate = () => {
    setIgnoredUpdateVersion(null);
    applyUpdateInfo(currentUpdateInfo ? { ...currentUpdateInfo, ignored: false } : null);
    showToast('已恢复新版本更新提醒', 'info');
  };

  const handleCopyAltStoreSource = async () => {
    const ok = await copyTextToClipboard(ALTSTORE_SOURCE_URL);
    showToast(
      ok ? '已复制 AltStore / SideStore 源地址' : '复制失败，请手动复制源地址',
      ok ? 'success' : 'error'
    );
  };

  const updateAiConfig = (partial: Partial<typeof settings.aiConfig>) => {
    updateSettings({
      aiConfig: {
        ...settings.aiConfig,
        ...partial,
      },
    });
  };

  const handleExportConfigBundle = async () => {
    try {
      const bundle = buildConfigBundle({
        bookSources: loadSavedBookSources(),
        musicSources,
        aiConfig: settings.aiConfig,
        audiobookshelfConfig: settings.audiobookshelfConfig,
        includeSecrets: includeSecretsInBundle,
      });
      const json = JSON.stringify(bundle, null, 2);
      const filename = `echoshelf-sources-ai-${getTodayDateKey()}.json`;
      const result = await exportTextFile(filename, json, 'application/json;charset=utf-8');
      if (result === 'cancelled') return;
      const secretNote = includeSecretsInBundle ? '含密钥' : '已脱敏';
      showToast(
        `已导出源与 AI 配置（${bundle.bookSources.length} 个书源 · ${bundle.musicSources.length} 个音源 · ${secretNote}）`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出配置失败', 'error');
    }
  };

  const handleImportConfigBundle = async (file: File) => {
    try {
      const text = await file.text();
      const bundle = parseConfigBundle(text);

      const bookMerge = mergeBookSourcesForImport(loadSavedBookSources(), bundle.bookSources);
      if (bookMerge.added > 0) {
        saveSavedBookSources(bookMerge.merged);
        setBookSourcesRevision((v) => v + 1);
      }

      const musicMerge = mergeMusicSourcesForImport(musicSources, bundle.musicSources);
      if (musicMerge.added > 0) {
        setMusicSources(musicMerge.merged);
      }

      const nextPatch: Partial<typeof settings> = {};
      if (bundle.aiConfig) {
        nextPatch.aiConfig = mergeAiConfigSafe(settings.aiConfig, bundle.aiConfig);
      }
      if (bundle.audiobookshelfConfig) {
        const mergedAbs = mergeAudiobookshelfConfigSafe(
          settings.audiobookshelfConfig,
          bundle.audiobookshelfConfig
        );
        if (mergedAbs) nextPatch.audiobookshelfConfig = mergedAbs;
      }
      if (Object.keys(nextPatch).length > 0) {
        updateSettings(nextPatch);
      }

      const parts = [`书源 +${bookMerge.added}`, `音源 +${musicMerge.added}`];
      if (bundle.aiConfig) parts.push('AI 配置已合并');
      if (bundle.audiobookshelfConfig) parts.push('Audiobookshelf 已合并');
      showToast(`已导入配置：${parts.join(' · ')}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入配置失败', 'error');
    }
  };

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
        showToast(
          `已复制备份 JSON（${payload.books.length} 本书 · ${payload.notes.length} 条笔记）`,
          'success'
        );
      } else if (result === 'shared') {
        showToast(
          `已分享备份文件（${payload.books.length} 本书 · ${payload.notes.length} 条笔记）`,
          'success'
        );
      } else {
        showToast(
          `已导出完整备份（${payload.books.length} 本书 · ${payload.notes.length} 条笔记）`,
          'success'
        );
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

  const currentAccentSelectValue = settings.customAccentHex ? 'custom' : settings.accentPreset;

  const renderSectionTitle = (title: string, subtitle?: string) => (
    <div className="pb-3 mb-4 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="w-1 h-4 rounded-full shrink-0"
          style={{ backgroundColor: 'var(--accent)' }}
        />
        <h3 className="text-base font-bold">{title}</h3>
      </div>
      {subtitle && (
        <p
          className="text-xs mt-1 pl-3 min-w-0 max-w-full break-words leading-relaxed"
          style={{ color: 'var(--text-muted)' }}
        >
          {subtitle}
        </p>
      )}
    </div>
  );

  return (
    <div className="echo-page max-w-5xl w-full min-w-0 max-w-full">
      <div
        className="w-full min-w-0 max-w-full rounded-2xl border overflow-hidden flex flex-col md:flex-row min-h-[560px]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        {/* Left Navigation Column (LX Music Style) */}
        <aside
          aria-label="设置导航"
          className="w-full min-w-0 max-w-full md:w-52 shrink-0 border-b md:border-b-0 md:border-r p-2.5 flex md:flex-col gap-1 overflow-x-auto md:overflow-visible no-scrollbar overscroll-x-contain"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {NAV_ITEMS.map((item) => {
            const active = activeSection === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveSection(item.id)}
                className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs sm:text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-colors text-left"
                style={
                  active
                    ? {
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent-text)',
                        fontWeight: 600,
                      }
                    : {
                        backgroundColor: 'transparent',
                        color: 'var(--text-secondary)',
                      }
                }
              >
                <span className="inline-flex items-center gap-2">
                  {active ? (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Icon className="w-3.5 h-3.5 shrink-0 opacity-75" />
                  )}
                  <span>{item.label}</span>
                </span>
                {item.id === 'update' && updateAvailable && (
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: 'var(--accent)' }}
                    title={`发现新版本 v${updateLatestVersion}`}
                  />
                )}
              </button>
            );
          })}
        </aside>

        {/* Right Detail Panel */}
        <div className="flex-1 min-w-0 w-full max-w-full p-5 sm:p-6 overflow-y-auto overflow-x-clip">
          {/* 1. 基本设置：外观主题、主题色、多国语言 */}
          {activeSection === 'basic' && (
            <div className="space-y-5 min-w-0 max-w-full">
              {renderSectionTitle(
                '基本设置',
                '自定义外观主题、品牌强调色与多国界面语言（支持 12 种语言）。'
              )}

              <div className="space-y-4 min-w-0 max-w-full">
                <div className="space-y-2.5 min-w-0 max-w-full">
                  <label className="block min-w-0 max-w-full space-y-1.5">
                    <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      外观主题
                    </span>
                    <select
                      aria-label="外观主题"
                      value={settings.theme}
                      onChange={(e) => updateSettings({ theme: e.target.value as AppTheme })}
                      className={selectClass}
                      style={{
                        backgroundColor: 'var(--bg-app)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {THEME_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 w-full min-w-0 max-w-full">
                    {THEME_OPTIONS.map((opt) => {
                      const active = settings.theme === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateSettings({ theme: opt.id })}
                          aria-pressed={active}
                          className="flex items-center gap-2 min-w-0 max-w-full overflow-hidden px-2.5 py-2 rounded-xl border text-left text-xs font-medium cursor-pointer transition-all hover:border-[var(--accent)]"
                          style={{
                            backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                            borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                            color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                          }}
                        >
                          <span
                            aria-hidden="true"
                            className="w-5 h-5 rounded-full shrink-0 border shadow-inner"
                            style={{
                              background: opt.bg,
                              borderColor: 'var(--border-strong)',
                            }}
                          />
                          <span className="min-w-0 truncate">{opt.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2.5 min-w-0 max-w-full">
                  <label className="block min-w-0 max-w-full space-y-1.5">
                    <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      主题强调色
                    </span>
                    <select
                      aria-label="主题强调色"
                      value={currentAccentSelectValue}
                      onChange={(e) => {
                        const val = e.target.value as AccentPresetId | 'custom';
                        if (val === 'custom') {
                          updateSettings({ customAccentHex: settings.customAccentHex || '#C45D35' });
                        } else {
                          updateSettings({ accentPreset: val, customAccentHex: undefined });
                        }
                      }}
                      className={selectClass}
                      style={{
                        backgroundColor: 'var(--bg-app)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {ACCENT_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="flex flex-wrap items-center gap-2 w-full min-w-0 max-w-full">
                    {ACCENT_PRESETS.filter((p) => p.swatch).map((preset) => {
                      const active = !settings.customAccentHex && settings.accentPreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            updateSettings({
                              accentPreset: preset.id as AccentPresetId,
                              customAccentHex: undefined,
                            })
                          }
                          aria-pressed={active}
                          className="inline-flex items-center gap-1.5 min-w-0 max-w-full px-2.5 py-1.5 rounded-full border text-xs font-medium cursor-pointer transition-all hover:scale-[1.02]"
                          style={{
                            backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                            borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                            color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                          }}
                        >
                          <span
                            aria-hidden="true"
                            className="w-3.5 h-3.5 rounded-full shrink-0 ring-1 ring-black/10"
                            style={{ backgroundColor: preset.swatch }}
                          />
                          <span className="min-w-0 break-words text-left">{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  {settings.customAccentHex && (
                    <div className="flex items-center gap-2 pt-1 min-w-0 max-w-full">
                      <input
                        type="color"
                        value={settings.customAccentHex}
                        onChange={(e) => updateSettings({ customAccentHex: e.target.value })}
                        className="w-7 h-7 rounded-lg cursor-pointer border-0 bg-transparent p-0"
                        aria-label="自定义主题色"
                      />
                      <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                        {settings.customAccentHex}
                      </span>
                    </div>
                  )}
                </div>

                <label className="block min-w-0 max-w-full space-y-1.5">
                  <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    界面语言（12 国语言）
                  </span>
                  <select
                    aria-label="界面语言"
                    value={settings.locale ?? 'auto'}
                    onChange={(e) => updateSettings({ locale: e.target.value as AppLocale })}
                    className={selectClass}
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {SUPPORTED_LOCALES.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.nativeName}
                        {loc.id !== 'auto' && loc.nativeName !== loc.englishName
                          ? ` (${loc.englishName})`
                          : ''}
                      </option>
                    ))}
                  </select>
                </label>

                {isDesktop && (
                  <div className="pt-2 space-y-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <label className="flex items-start gap-2.5 text-xs cursor-pointer min-w-0 max-w-full">
                      <input
                        type="checkbox"
                        checked={settings.closeToTray}
                        onChange={(e) => updateSettings({ closeToTray: e.target.checked })}
                        className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                      />
                      <span>关闭窗口时不退出软件，将其最小化到系统托盘</span>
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
              </div>
            </div>
          )}

          {/* 2. 自定义 AI API（封面更新 + 语音转文字） */}
          {activeSection === 'aiApi' && (
            <SettingsAiApiSection
              aiConfig={settings.aiConfig}
              onUpdateAiConfig={updateAiConfig}
              showToast={showToast}
              renderSectionTitle={renderSectionTitle}
            />
          )}

          {/* 3. 播放设置 */}
          {activeSection === 'playback' && (
            <div className="space-y-5">
              {renderSectionTitle('播放设置', '调整听书与播客的快进快退步长、定时淡出与预加载策略。')}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5 block">
                  <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    快退步长
                  </span>
                  <select
                    aria-label="快退步长"
                    value={settings.skipBackSec}
                    onChange={(e) => updateSettings({ skipBackSec: Number(e.target.value) })}
                    className={selectClass}
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value={10}>10 秒</option>
                    <option value={15}>15 秒</option>
                    <option value={30}>30 秒</option>
                  </select>
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    快进步长
                  </span>
                  <select
                    aria-label="快进步长"
                    value={settings.skipForwardSec}
                    onChange={(e) => updateSettings({ skipForwardSec: Number(e.target.value) })}
                    className={selectClass}
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value={15}>15 秒</option>
                    <option value={30}>30 秒</option>
                    <option value={60}>60 秒</option>
                  </select>
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    睡眠定时淡出
                  </span>
                  <select
                    aria-label="睡眠定时淡出"
                    value={settings.sleepFadeOutSec ?? 15}
                    onChange={(e) => updateSettings({ sleepFadeOutSec: Number(e.target.value) })}
                    className={selectClass}
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value={0}>关闭（立即暂停）</option>
                    <option value={10}>10 秒平滑淡出</option>
                    <option value={15}>15 秒平滑淡出</option>
                    <option value={30}>30 秒平滑淡出</option>
                  </select>
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    久停智能回退
                  </span>
                  <select
                    aria-label="久停智能回退"
                    value={settings.smartRewindSec ?? 8}
                    onChange={(e) => updateSettings({ smartRewindSec: Number(e.target.value) })}
                    className={selectClass}
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value={0}>关闭</option>
                    <option value={5}>回退 5 秒</option>
                    <option value={8}>回退 8 秒</option>
                    <option value={15}>回退 15 秒</option>
                  </select>
                </label>
              </div>

              <label
                className="flex items-center justify-between p-3.5 rounded-xl border cursor-pointer max-w-md"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div>
                  <div className="text-xs font-semibold">自动预加载下一章音频</div>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    切换章节时无缝衔接，减少等待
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
                className="flex items-center justify-between gap-3 p-3.5 rounded-xl border cursor-pointer max-w-md"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold">{t('settings.hapticsTitle')}</div>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {t('settings.hapticsDesc')}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={hapticsOn}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setHapticsOn(next);
                    setHapticsEnabled(next);
                    if (next) triggerHaptic('medium');
                  }}
                  className="w-4 h-4 accent-[var(--accent)] cursor-pointer shrink-0"
                />
              </label>
            </div>
          )}

          {/* 4. 快捷键设置 */}
          {activeSection === 'shortcuts' && (
            <div className="space-y-4">
              {renderSectionTitle('快捷键设置', '点击右侧按键即可重新录制，按 Esc 取消录制。')}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    updateSettings({ shortcuts: { ...DEFAULT_SETTINGS.shortcuts } });
                    showToast('已恢复默认快捷键', 'info');
                  }}
                  className="inline-flex items-center gap-1 text-xs cursor-pointer hover:underline"
                  style={{ color: 'var(--accent-text)' }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>恢复默认快捷键</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {SHORTCUT_FIELDS.map((item) => {
                  const isRecording = recordingKey === item.key;
                  return (
                    <div
                      key={item.key}
                      className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border"
                      style={{
                        backgroundColor: 'var(--bg-app)',
                        borderColor: isRecording ? 'var(--accent)' : 'var(--border-subtle)',
                      }}
                    >
                      <span className="text-xs font-medium">{item.label}</span>
                      <button
                        type="button"
                        aria-pressed={isRecording}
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
            </div>
          )}

          {/* 5. 数据源与备份 */}
          {activeSection === 'sources' && (
            <div className="space-y-5">
              {renderSectionTitle('数据源与备份', '统一管理四大板块的内容来源与全库云端同步备份。')}

              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    {
                      label: '阅读书库',
                      count: `${moduleCounts.reading} 本`,
                      icon: BookOpen,
                      sourceTab: 'import' as const,
                      action: '导入书源',
                    },
                    {
                      label: '听书空间',
                      count: `${moduleCounts.audiobooks} 部`,
                      icon: Headphones,
                      sourceTab: 'audiobooks' as const,
                      action: '管理听书源',
                    },
                    {
                      label: '播客订阅',
                      count: `${moduleCounts.podcasts} 档`,
                      icon: Rss,
                      sourceTab: 'podcasts' as const,
                      action: '订阅播客源',
                    },
                    {
                      label: '音乐音源',
                      count: `${moduleCounts.music} 个`,
                      icon: Music,
                      sourceTab: 'music' as const,
                      action: '管理音源',
                    },
                  ] as const
                ).map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.label}
                      type="button"
                      onClick={() => setActiveTab(card.sourceTab)}
                      className="p-3.5 rounded-xl border text-left cursor-pointer hover:border-[var(--accent)] transition-colors space-y-1"
                      style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
                    >
                      <div
                        className="flex items-center justify-between text-xs"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <span>{card.label}</span>
                        <Icon className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
                      </div>
                      <div className="text-lg font-bold font-tabular">{card.count}</div>
                      <div
                        className="inline-flex items-center gap-0.5 text-[11px]"
                        style={{ color: 'var(--accent-text)' }}
                      >
                        <span>{card.action}</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </div>
                    </button>
                  );
                })}
              </div>

              <div
                className="rounded-xl border p-4 space-y-3"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {settings.webdavConfig?.enabled && settings.webdavConfig?.endpointUrl
                    ? `已连接 WebDAV（${settings.webdavConfig.endpointUrl.replace(/^https?:\/\//, '').split('/')[0]}）`
                    : '支持一键导出全库 JSON 备份，或前往配置 WebDAV 云同步。'}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isExportingBackup}
                    onClick={() => void handleQuickBackup()}
                    className="echo-btn-secondary !h-9 !text-xs disabled:opacity-60"
                  >
                    <HardDriveDownload className="w-3.5 h-3.5" />
                    <span>{isExportingBackup ? '导出中...' : '一键导出备份'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('stats')}
                    className="echo-btn-secondary !h-9 !text-xs"
                  >
                    <Cloud className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
                    <span>WebDAV 与恢复</span>
                  </button>
                </div>
              </div>

              <SourceManagementCenter
                key={bookSourcesRevision}
                onBookSourcesChanged={() => setBookSourcesRevision((v) => v + 1)}
              />

              <div
                className="rounded-xl border p-4 space-y-3"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold">书源 / 音源 / 自定义 AI API 迁移</div>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    仅导出与合并已保存的书源、远程音源、AI API 与 Audiobookshelf 配置，方便多设备快速迁移；导入时自动去重且不会覆盖本地已有密钥。
                  </p>
                  <div
                    key={bookSourcesRevision}
                    className="text-[11px] font-tabular pt-0.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    当前可导出：{loadSavedBookSources().length} 个已存书源 ·{' '}
                    {musicSources.filter((m) => m.type !== 'local').length} 个远程音源
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSecretsInBundle}
                    onChange={(e) => setIncludeSecretsInBundle(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[var(--accent)] cursor-pointer"
                  />
                  <span style={{ color: 'var(--text-secondary)' }}>
                    导出时包含 API Key / Token / 密码（默认脱敏）
                  </span>
                </label>

                <input
                  ref={configBundleInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleImportConfigBundle(file);
                    e.target.value = '';
                  }}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleExportConfigBundle()}
                    className="echo-btn-secondary !h-9 !text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>导出源与 AI 配置</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => configBundleInputRef.current?.click()}
                    className="echo-btn-secondary !h-9 !text-xs"
                  >
                    <Upload className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
                    <span>导入源与 AI 配置</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 6. 软件更新 */}
          {activeSection === 'update' && (
            <div className="space-y-5 min-w-0 max-w-full">
              {renderSectionTitle(
                '软件更新',
                '查看当前版本并检查 GitHub Releases 最新稳定版；iOS 侧载版不支持后台静默自更新，需下载新版 IPA 覆盖安装。'
              )}

              <div
                className="rounded-xl border p-4 space-y-3 w-full min-w-0 max-w-lg"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <div className="text-sm font-bold">EchoShelf · 回声</div>
                    <div className="text-xs mt-0.5 font-tabular" style={{ color: 'var(--text-muted)' }}>
                      当前版本：v{APP_VERSION}
                    </div>
                  </div>
                  {updateAvailable && (
                    <span
                      className="text-xs px-2.5 py-1 rounded-full font-semibold shrink-0"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                    >
                      发现新版 v{updateLatestVersion}
                    </span>
                  )}
                  {currentUpdateInfo?.ignored && (
                    <span
                      className="text-[11px] px-2 py-1 rounded-full font-medium shrink-0"
                      style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
                    >
                      已忽略 v{currentUpdateInfo.latestVersion}
                    </span>
                  )}
                </div>

                {isCheckingUpdate && (
                  <div
                    className="flex items-center gap-1.5 text-xs"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>正在检查 GitHub Releases 最新版本...</span>
                  </div>
                )}

                {!isCheckingUpdate && currentUpdateInfo && (
                  <div
                    className="text-xs leading-relaxed break-words"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {updateAvailable
                      ? `发现新版本 v${updateLatestVersion}（当前 v${APP_VERSION}），可通过下方入口下载并覆盖安装。`
                      : currentUpdateInfo.ignored
                        ? `已忽略新版 v${currentUpdateInfo.latestVersion} 的更新提醒，可在下方恢复。`
                        : `当前已是最新版本（v${currentUpdateInfo.latestVersion}）。`}
                  </div>
                )}

                {updateAvailable && (
                  <div
                    className="rounded-lg border p-3 space-y-2 min-w-0 max-w-full"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="text-xs font-semibold">更新入口</div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={onOpenUpdate}
                        className="echo-btn-primary !h-9 !text-xs"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        <span>查看更新详情</span>
                      </button>
                      <a
                        href={updateDownloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="echo-btn-secondary !h-9 !text-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isIosClient ? '下载最新 IPA' : '前往下载新版'}</span>
                      </a>
                      {isIosClient && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleCopyAltStoreSource()}
                            className="echo-btn-secondary !h-9 !text-xs"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>复制 AltStore 源</span>
                          </button>
                          <a
                            href={ALTSTORE_SOURCE_URL}
                            target="_blank"
                            rel="noreferrer"
                            className="echo-btn-secondary !h-9 !text-xs"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>打开 AltStore 源</span>
                          </a>
                        </>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleIgnoreUpdate}
                        className="text-[11px] underline cursor-pointer"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        忽略此版本（不再提醒 v{updateLatestVersion}）
                      </button>
                    </div>
                  </div>
                )}

                {currentUpdateInfo?.ignored && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span style={{ color: 'var(--text-muted)' }}>
                      已忽略新版 v{currentUpdateInfo.latestVersion} 的提醒。
                    </span>
                    <button
                      type="button"
                      onClick={handleRestoreUpdate}
                      className="underline cursor-pointer"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      恢复提醒
                    </button>
                  </div>
                )}

                {isIosClient && (
                  <div
                    className="rounded-lg border p-3 space-y-2 min-w-0 max-w-full"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="text-xs font-semibold">iOS 侧载版更新说明</div>
                    <p
                      className="text-[11px] leading-relaxed break-words"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      iOS 侧载 .ipa 无法后台静默自更新。请下载新版 IPA 后使用 AltStore / SideStore 或
                      iloader 覆盖安装（保留本地数据）。
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={updateDownloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="echo-btn-secondary !h-9 !text-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>下载最新 IPA</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleCopyAltStoreSource()}
                        className="echo-btn-secondary !h-9 !text-xs"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>复制 AltStore 源地址</span>
                      </button>
                      <a
                        href={ALTSTORE_SOURCE_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="echo-btn-secondary !h-9 !text-xs"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>打开 AltStore 源</span>
                      </a>
                    </div>
                    <div
                      className="text-[11px] font-mono break-all"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {ALTSTORE_SOURCE_URL}
                    </div>
                  </div>
                )}

                <label className="flex items-start gap-2 text-xs cursor-pointer min-w-0 max-w-full">
                  <input
                    type="checkbox"
                    checked={settings.autoCheckUpdate ?? true}
                    onChange={(e) => updateSettings({ autoCheckUpdate: e.target.checked })}
                    className="w-4 h-4 accent-[var(--accent)] cursor-pointer shrink-0"
                  />
                  <span>启动时自动检查新版本更新</span>
                </label>

                <div className="pt-1 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isCheckingUpdate}
                    onClick={() => void handleCheckUpdate(true)}
                    className="echo-btn-primary !h-9 !text-xs disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
                    <span>{isCheckingUpdate ? '检查中...' : '立即检查更新'}</span>
                  </button>
                  {onOpenInstall && (
                    <button
                      type="button"
                      onClick={onOpenInstall}
                      className="echo-btn-secondary !h-9 !text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>客户端下载</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 7. 关于 EchoShelf */}
          {activeSection === 'about' && (
            <div className="space-y-5 min-w-0 max-w-full">
              {renderSectionTitle('关于 EchoShelf', '开源跨平台数字阅读、有声书、播客与音乐工作空间。')}

              <div
                className="rounded-xl border p-4 space-y-3 w-full min-w-0 max-w-lg"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div
                  className="text-xs leading-relaxed break-words"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  EchoShelf · 回声（v{APP_VERSION}）将电子书阅读、有声书聆听、播客订阅与音乐播放整合在统一轻盈的本地优先体验中。
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('stats')}
                    className="echo-btn-secondary !h-9 !text-xs"
                  >
                    <BarChart3 className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
                    <span>听读统计</span>
                  </button>
                  <button
                    type="button"
                    onClick={onReplayOnboarding}
                    className="echo-btn-secondary !h-9 !text-xs"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>快速引导</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenAbout}
                    className="echo-btn-secondary !h-9 !text-xs"
                  >
                    <Info className="w-3.5 h-3.5" />
                    <span>版本详情与开源协议</span>
                  </button>
                </div>
              </div>

              <div
                className="rounded-xl border p-4 space-y-3 w-full min-w-0 max-w-lg"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold min-w-0">
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-text)' }} />
                    <span>检查更新</span>
                  </div>
                  <span
                    className="text-[11px] font-tabular shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    当前 v{APP_VERSION}
                  </span>
                </div>

                {updateAvailable ? (
                  <div className="space-y-2 min-w-0 max-w-full">
                    <div
                      className="flex items-center gap-1.5 text-xs font-semibold"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>发现新版本 v{updateLatestVersion}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={onOpenUpdate}
                        className="echo-btn-primary !h-9 !text-xs"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        <span>查看更新详情</span>
                      </button>
                      <a
                        href={updateDownloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="echo-btn-secondary !h-9 !text-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isIosClient ? '下载最新 IPA' : '前往下载新版'}</span>
                      </a>
                      {isIosClient && (
                        <a
                          href={ALTSTORE_SOURCE_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="echo-btn-secondary !h-9 !text-xs"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>AltStore / SideStore 源</span>
                        </a>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleIgnoreUpdate}
                        className="text-[11px] underline cursor-pointer"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        忽略此版本
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2 min-w-0 max-w-full">
                    <p
                      className="text-[11px] leading-relaxed break-words"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {isCheckingUpdate
                        ? '正在检查 GitHub Releases 最新版本...'
                        : currentUpdateInfo?.ignored
                          ? `已忽略新版 v${currentUpdateInfo.latestVersion} 的提醒。`
                          : currentUpdateInfo
                            ? `当前已是最新版本（v${currentUpdateInfo.latestVersion}）。`
                            : '点击下方按钮检查新版 IPA / 客户端更新。'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isCheckingUpdate}
                        onClick={() => void handleCheckUpdate(true)}
                        className="echo-btn-secondary !h-9 !text-xs disabled:opacity-60"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
                        <span>{isCheckingUpdate ? '检查中...' : '检查更新'}</span>
                      </button>
                      {currentUpdateInfo?.ignored && (
                        <button
                          type="button"
                          onClick={handleRestoreUpdate}
                          className="text-[11px] underline cursor-pointer"
                          style={{ color: 'var(--accent-text)' }}
                        >
                          恢复提醒
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {isIosClient && (
                  <div
                    className="text-[11px] font-mono break-all pt-1 border-t"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                  >
                    AltStore / SideStore 源：{ALTSTORE_SOURCE_URL}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
