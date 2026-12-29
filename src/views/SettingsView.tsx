import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Check,
  ChevronRight,
  Cloud,
  Compass,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileAudio,
  HardDriveDownload,
  Headphones,
  Info,
  Keyboard,
  Loader2,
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
import { exportTextFile } from '../utils/exportHelper';
import { getTodayDateKey } from '../utils/format';
import { isTauriDesktop } from '../utils/nativeFetch';
import { quitDesktopApp } from '../utils/desktopBridge';
import { APP_VERSION, type AvailableUpdateInfo } from '../utils/updater';
import { SUPPORTED_LOCALES } from '../i18n';
import { testCustomAiApi, transcribeAudioWithAi } from '../ai/customAiApi';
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
  CoverAiStyle,
  KeyboardShortcutMap,
} from '../types/book';

export interface SettingsViewProps {
  updateInfo?: AvailableUpdateInfo | null;
  onOpenAbout: () => void;
  onOpenUpdate: () => void;
  onOpenInstall?: () => void;
  onReplayOnboarding: () => void;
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

const THEME_OPTIONS: { id: AppTheme; label: string }[] = [
  { id: 'system', label: '跟随系统（自动浅/深色）' },
  { id: 'paper', label: '纸墨浅色（温暖宣纸）' },
  { id: 'sepia', label: '护眼森绿（低蓝光舒缓）' },
  { id: 'vinyl', label: '夜读深夜（深黑低眩光）' },
];

const ACCENT_PRESETS: { id: AccentPresetId | 'custom'; label: string }[] = [
  { id: 'terracotta', label: '品牌声波蓝' },
  { id: 'clay', label: '陶土橙' },
  { id: 'coral', label: '珊瑚橙' },
  { id: 'forest', label: '森林绿' },
  { id: 'indigo', label: '靛青蓝' },
  { id: 'plum', label: '暮梅紫' },
  { id: 'amber', label: '琥珀金' },
  { id: 'custom', label: '自定义色值...' },
];

const COVER_MODEL_PRESETS = [
  { value: 'gpt-image-1', label: 'gpt-image-1（OpenAI）' },
  { value: 'dall-e-3', label: 'dall-e-3（OpenAI）' },
  { value: 'black-forest-labs/FLUX.1-schnell', label: 'FLUX.1-schnell（硅基流动 / 开源）' },
  { value: 'Kwai-Kolors/Kolors', label: 'Kolors 可图（硅基流动）' },
  { value: '__custom__', label: '自定义模型名称...' },
];

const COVER_STYLE_OPTIONS: { id: CoverAiStyle; label: string }[] = [
  { id: 'editorial', label: '现代出版书封（默认）' },
  { id: 'oil-painting', label: '经典复古油画' },
  { id: 'watercolor', label: '清雅水彩插画' },
  { id: 'minimalist', label: '极简几何排版' },
  { id: 'cyberpunk', label: '科幻霓虹光影' },
];

const STT_MODEL_PRESETS = [
  { value: 'whisper-1', label: 'whisper-1（OpenAI）' },
  { value: 'gpt-4o-mini-transcribe', label: 'gpt-4o-mini-transcribe（OpenAI）' },
  { value: 'FunAudioLLM/SenseVoiceSmall', label: 'SenseVoiceSmall（硅基流动 / 中文优选）' },
  { value: 'whisper-large-v3', label: 'whisper-large-v3（Groq / 自托管）' },
  { value: '__custom__', label: '自定义模型名称...' },
];

const STT_LANGUAGE_OPTIONS = [
  { value: 'auto', label: '自动检测语言' },
  { value: 'zh', label: '中文 (zh)' },
  { value: 'en', label: 'English (en)' },
  { value: 'ja', label: '日本語 (ja)' },
  { value: 'ko', label: '한국어 (ko)' },
  { value: 'es', label: 'Español (es)' },
  { value: 'fr', label: 'Français (fr)' },
  { value: 'de', label: 'Deutsch (de)' },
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
  'w-full max-w-sm px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium outline-none cursor-pointer transition-colors focus:border-[var(--accent)]';

const inputClass =
  'w-full px-3 py-2 rounded-xl border text-xs sm:text-sm outline-none transition-colors focus:border-[var(--accent)]';

export const SettingsView: React.FC<SettingsViewProps> = ({
  updateInfo,
  onOpenAbout,
  onOpenUpdate,
  onOpenInstall,
  onReplayOnboarding,
}) => {
  const { settings, updateSettings, showToast, books, setActiveTab, exportBackupPayload } =
    useEchoShelf();
  const { sources: musicSources, setSources: setMusicSources } = useMusicPlayer();

  const [activeSection, setActiveSection] = useState<SettingsSectionId>('basic');
  const [recordingKey, setRecordingKey] = useState<keyof KeyboardShortcutMap | null>(null);
  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const [includeSecretsInBundle, setIncludeSecretsInBundle] = useState(false);
  const [bookSourcesRevision, setBookSourcesRevision] = useState(0);
  const configBundleInputRef = useRef<HTMLInputElement | null>(null);

  // Custom AI API states
  const [showApiKey, setShowApiKey] = useState(false);
  const [isTestingApi, setIsTestingApi] = useState(false);
  const [apiTestStatus, setApiTestStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcriptPreview, setTranscriptPreview] = useState('');
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const sttFileInputRef = useRef<HTMLInputElement | null>(null);

  const isDesktop = isTauriDesktop();

  const updateAiConfig = (partial: Partial<typeof settings.aiConfig>) => {
    updateSettings({
      aiConfig: {
        ...settings.aiConfig,
        ...partial,
      },
    });
  };

  const handleTestApi = async () => {
    setIsTestingApi(true);
    setApiTestStatus(null);
    try {
      const res = await testCustomAiApi(settings.aiConfig);
      setApiTestStatus({ ok: res.ok, message: res.message });
      showToast(res.message, res.ok ? 'success' : 'error');
    } finally {
      setIsTestingApi(false);
    }
  };

  const handleQuickTranscribeFile = async (file: File) => {
    setIsTranscribing(true);
    setTranscriptPreview('');
    try {
      const text = await transcribeAudioWithAi(settings.aiConfig, file, file.name);
      setTranscriptPreview(text || '（识别完成，返回文本为空）');
      showToast(`已完成《${file.name}》语音转文字`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '语音转文字失败', 'error');
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleCopyTranscript = async () => {
    if (!transcriptPreview) return;
    try {
      await navigator.clipboard.writeText(transcriptPreview);
      setCopiedTranscript(true);
      showToast('已复制转写文本', 'success');
      window.setTimeout(() => setCopiedTranscript(false), 1800);
    } catch {
      showToast('复制失败，请手动选中复制', 'error');
    }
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
  const coverModelVal = settings.aiConfig.coverModel || 'gpt-image-1';
  const isCustomCoverModel = !COVER_MODEL_PRESETS.some(
    (p) => p.value !== '__custom__' && p.value === coverModelVal
  );
  const sttModelVal = settings.aiConfig.sttModel || 'whisper-1';
  const isCustomSttModel = !STT_MODEL_PRESETS.some(
    (p) => p.value !== '__custom__' && p.value === sttModelVal
  );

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
        <p className="text-xs mt-1 pl-3" style={{ color: 'var(--text-muted)' }}>
          {subtitle}
        </p>
      )}
    </div>
  );

  return (
    <div className="echo-page max-w-5xl">
      <div
        className="rounded-2xl border overflow-hidden flex flex-col md:flex-row min-h-[560px]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        {/* Left Navigation Column (LX Music Style) */}
        <aside
          aria-label="设置导航"
          className="w-full md:w-52 shrink-0 border-b md:border-b-0 md:border-r p-2.5 flex md:flex-col gap-1 overflow-x-auto md:overflow-visible no-scrollbar"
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
                {item.id === 'update' && updateInfo?.hasUpdate && (
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: 'var(--accent)' }}
                    title={`发现新版本 v${updateInfo.latestVersion}`}
                  />
                )}
              </button>
            );
          })}
        </aside>

        {/* Right Detail Panel */}
        <div className="flex-1 p-5 sm:p-6 overflow-y-auto">
          {/* 1. 基本设置：外观主题、主题色、多国语言 */}
          {activeSection === 'basic' && (
            <div className="space-y-5">
              {renderSectionTitle(
                '基本设置',
                '自定义外观主题、品牌强调色与多国界面语言（支持 12 种语言）。'
              )}

              <div className="space-y-4">
                <label className="block space-y-1.5">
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

                <div className="space-y-1.5">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      主题强调色
                    </span>
                    <select
                      aria-label="主题强调色"
                      value={currentAccentSelectValue}
                      onChange={(e) => {
                        const val = e.target.value as AccentPresetId | 'custom';
                        if (val === 'custom') {
                          updateSettings({ customAccentHex: settings.customAccentHex || '#4F46E5' });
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
                  {settings.customAccentHex && (
                    <div className="flex items-center gap-2 pt-1">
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

                <label className="block space-y-1.5">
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
                    <label className="flex items-center gap-2.5 text-xs cursor-pointer">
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
            <div className="space-y-5">
              {renderSectionTitle(
                '自定义 AI API',
                '兼容 OpenAI / 硅基流动 / Groq / 本地网关，用于 AI 更新书籍封面与音频语音转文字。'
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="space-y-1.5 block">
                  <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    API Base URL
                  </span>
                  <input
                    type="url"
                    value={settings.aiConfig.baseUrl}
                    onChange={(e) => updateAiConfig({ baseUrl: e.target.value })}
                    placeholder="https://api.openai.com/v1"
                    className={inputClass}
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    API Key（Bearer Token）
                  </span>
                  <div className="relative">
                    <input
                      type={showApiKey ? 'text' : 'password'}
                      value={settings.aiConfig.apiKey}
                      onChange={(e) => updateAiConfig({ apiKey: e.target.value })}
                      placeholder="sk-..."
                      className={`${inputClass} pr-9`}
                      style={{
                        backgroundColor: 'var(--bg-app)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey((v) => !v)}
                      aria-label={showApiKey ? '隐藏密钥' : '显示密钥'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={isTestingApi}
                  onClick={() => void handleTestApi()}
                  className="echo-btn-secondary !h-8 !text-xs disabled:opacity-60"
                >
                  {isTestingApi ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
                  )}
                  <span>测试 API 连通性</span>
                </button>
                {apiTestStatus && (
                  <span
                    className="text-xs font-medium"
                    style={{ color: apiTestStatus.ok ? 'var(--success)' : 'var(--danger)' }}
                  >
                    {apiTestStatus.message}
                  </span>
                )}
              </div>

              {/* Cover Generation */}
              <div
                className="rounded-xl border p-4 space-y-3"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="text-xs font-semibold">1. AI 封面更新（/images/generations）</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block">
                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        图像生成模型
                      </span>
                      <select
                        aria-label="封面生成模型"
                        value={isCustomCoverModel ? '__custom__' : coverModelVal}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateAiConfig({ coverModel: val === '__custom__' ? '' : val });
                        }}
                        className="w-full px-3 py-2 mt-1 rounded-xl border text-xs font-medium outline-none cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {COVER_MODEL_PRESETS.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {isCustomCoverModel && (
                      <input
                        type="text"
                        value={settings.aiConfig.coverModel ?? ''}
                        onChange={(e) => updateAiConfig({ coverModel: e.target.value })}
                        placeholder="输入自定义生图模型 ID..."
                        className={inputClass}
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    )}
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      默认封面艺术风格
                    </span>
                    <select
                      aria-label="封面艺术风格"
                      value={settings.aiConfig.coverStyle ?? 'editorial'}
                      onChange={(e) =>
                        updateAiConfig({ coverStyle: e.target.value as CoverAiStyle })
                      }
                      className="w-full px-3 py-2 mt-1 rounded-xl border text-xs font-medium outline-none cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {COVER_STYLE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              {/* Speech-to-Text */}
              <div
                className="rounded-xl border p-4 space-y-3"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold">
                    2. AI 语音转文字（/audio/transcriptions）
                  </div>
                  <div>
                    <input
                      ref={sttFileInputRef}
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleQuickTranscribeFile(file);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      disabled={isTranscribing}
                      onClick={() => sttFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer disabled:opacity-60"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                    >
                      {isTranscribing ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <FileAudio className="w-3 h-3" />
                      )}
                      <span>{isTranscribing ? '正在识别转写...' : '选择音频立即转文字'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block">
                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        语音识别模型
                      </span>
                      <select
                        aria-label="语音转文字模型"
                        value={isCustomSttModel ? '__custom__' : sttModelVal}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateAiConfig({ sttModel: val === '__custom__' ? '' : val });
                        }}
                        className="w-full px-3 py-2 mt-1 rounded-xl border text-xs font-medium outline-none cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {STT_MODEL_PRESETS.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {isCustomSttModel && (
                      <input
                        type="text"
                        value={settings.aiConfig.sttModel ?? ''}
                        onChange={(e) => updateAiConfig({ sttModel: e.target.value })}
                        placeholder="输入自定义语音转文字模型 ID..."
                        className={inputClass}
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    )}
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      默认识别语言
                    </span>
                    <select
                      aria-label="语音转文字语言"
                      value={settings.aiConfig.sttLanguage ?? 'auto'}
                      onChange={(e) => updateAiConfig({ sttLanguage: e.target.value })}
                      className="w-full px-3 py-2 mt-1 rounded-xl border text-xs font-medium outline-none cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {STT_LANGUAGE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {transcriptPreview && (
                  <div
                    className="rounded-xl border p-3 space-y-2"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="text-[11px] font-semibold"
                        style={{ color: 'var(--accent-text)' }}
                      >
                        转写结果
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyTranscript()}
                        className="inline-flex items-center gap-1 text-[11px] cursor-pointer hover:underline"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {copiedTranscript ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedTranscript ? '已复制' : '复制全文'}</span>
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed whitespace-pre-wrap max-h-40 overflow-y-auto">
                      {transcriptPreview}
                    </p>
                  </div>
                )}
              </div>
            </div>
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
            <div className="space-y-5">
              {renderSectionTitle('软件更新', '查看当前版本并检查 GitHub Releases 最新稳定版。')}

              <div
                className="rounded-xl border p-4 space-y-3 max-w-lg"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold">EchoShelf · 回声</div>
                    <div className="text-xs mt-0.5 font-tabular" style={{ color: 'var(--text-muted)' }}>
                      当前版本：v{APP_VERSION}
                    </div>
                  </div>
                  {updateInfo?.hasUpdate && (
                    <span
                      className="text-xs px-2.5 py-1 rounded-full font-semibold"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                    >
                      发现新版 v{updateInfo.latestVersion}
                    </span>
                  )}
                </div>

                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.autoCheckUpdate ?? true}
                    onChange={(e) => updateSettings({ autoCheckUpdate: e.target.checked })}
                    className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                  />
                  <span>启动时自动检查新版本更新</span>
                </label>

                <div className="pt-1 flex flex-wrap gap-2">
                  <button type="button" onClick={onOpenUpdate} className="echo-btn-primary !h-9 !text-xs">
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>立即检查更新</span>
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
            <div className="space-y-5">
              {renderSectionTitle('关于 EchoShelf', '开源跨平台数字阅读、有声书、播客与音乐工作空间。')}

              <div
                className="rounded-xl border p-4 space-y-3 max-w-lg"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
