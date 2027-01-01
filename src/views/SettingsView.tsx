import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  ChevronRight,
  Cloud,
  Compass,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  HardDriveDownload,
  Headphones,
  Info,
  Keyboard,
  Loader2,
  Music,
  Palette,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Rss,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type React from 'react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { SUPPORTED_LOCALES } from '../i18n';
import { bi } from '../i18n/bilingual';
import type { I18nKey } from '../i18n/zh';
import { loadSavedBookSources, saveSavedBookSources } from '../sources/smartBookImport';
import { DEFAULT_SETTINGS } from '../storage/libraryStore';
import type { AccentPresetId, AppLocale, AppTheme, KeyboardShortcutMap } from '../types/book';
import {
  buildConfigBundle,
  mergeAiConfigSafe,
  mergeAudiobookshelfConfigSafe,
  mergeBookSourcesForImport,
  mergeMusicSourcesForImport,
  parseConfigBundle,
} from '../utils/configBundle';
import {
  listAuthorizedDesktopFolders,
  quitDesktopApp,
  revokeAuthorizedDesktopFolder,
} from '../utils/desktopBridge';
import {
  pickAndImportDesktopFolder,
  scanAndImportDesktopFolder,
} from '../parsers/desktopFolderImport';
import { copyTextToClipboard, exportTextFile } from '../utils/exportHelper';
import { getTodayDateKey } from '../utils/format';
import { isHapticsEnabled, setHapticsEnabled, triggerHaptic } from '../utils/haptics';
import { isTauriDesktop } from '../utils/nativeFetch';
import {
  ALTSTORE_SOURCE_URL,
  APP_VERSION,
  type AvailableUpdateInfo,
  checkForAppUpdate,
  detectClientChannel,
  isUpdateVersionIgnored,
  RELEASES_LATEST_URL,
  setIgnoredUpdateVersion,
} from '../utils/updater';

const SourceManagementCenter = lazy(() =>
  import('../components/SourceManagementCenter').then((m) => ({
    default: m.SourceManagementCenter,
  }))
);
const SettingsAiApiSection = lazy(() =>
  import('./settings/SettingsAiApiSection').then((m) => ({
    default: m.SettingsAiApiSection,
  }))
);

export interface SettingsViewProps {
  updateInfo?: AvailableUpdateInfo | null;
  onOpenAbout: () => void;
  onOpenUpdate: () => void;
  onOpenInstall?: () => void;
  onOpenStorageManager?: () => void;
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
  labelKey: I18nKey;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'basic', labelKey: 'settings.navBasic', icon: Palette },
  { id: 'aiApi', labelKey: 'settings.navAiApi', icon: Sparkles },
  { id: 'playback', labelKey: 'settings.navPlayback', icon: Sliders },
  { id: 'shortcuts', labelKey: 'settings.navShortcuts', icon: Keyboard },
  { id: 'sources', labelKey: 'settings.navSources', icon: Cloud },
  { id: 'update', labelKey: 'settings.navUpdate', icon: RefreshCw },
  { id: 'about', labelKey: 'settings.navAbout', icon: Info },
];

const THEME_OPTIONS: {
  id: AppTheme;
  labelKey: I18nKey;
  shortLabelKey: I18nKey;
  bg: string;
  surface: string;
  text: string;
}[] = [
  {
    id: 'system',
    labelKey: 'settings.themeSystem',
    shortLabelKey: 'settings.themeSystemShort',
    bg: 'linear-gradient(135deg, #F7F3EB 50%, #17191D 50%)',
    surface: '#FFFCF7',
    text: '#242220',
  },
  {
    id: 'paper',
    labelKey: 'settings.themePaper',
    shortLabelKey: 'settings.themePaperShort',
    bg: '#F7F3EB',
    surface: '#FFFCF7',
    text: '#242220',
  },
  {
    id: 'sepia',
    labelKey: 'settings.themeSepia',
    shortLabelKey: 'settings.themeSepiaShort',
    bg: '#EEF2EC',
    surface: '#F9FBF7',
    text: '#1F2B26',
  },
  {
    id: 'vinyl',
    labelKey: 'settings.themeVinyl',
    shortLabelKey: 'settings.themeVinylShort',
    bg: '#17191D',
    surface: '#23262B',
    text: '#F7F3EB',
  },
];

const ACCENT_PRESETS: { id: AccentPresetId | 'custom'; labelKey: I18nKey; swatch?: string }[] = [
  { id: 'wave', labelKey: 'settings.accentWave', swatch: '#4F46E5' },
  { id: 'terracotta', labelKey: 'settings.accentTerracotta', swatch: '#C45D35' },
  { id: 'coral', labelKey: 'settings.accentCoral', swatch: '#FF622E' },
  { id: 'forest', labelKey: 'settings.accentForest', swatch: '#345448' },
  { id: 'indigo', labelKey: 'settings.accentIndigo', swatch: '#3B5BDB' },
  { id: 'plum', labelKey: 'settings.accentPlum', swatch: '#8B4367' },
  { id: 'amber', labelKey: 'settings.accentAmber', swatch: '#B86B1A' },
  { id: 'custom', labelKey: 'settings.accentCustom' },
];

const SHORTCUT_FIELDS: { key: keyof KeyboardShortcutMap; labelKey: I18nKey }[] = [
  { key: 'togglePlay', labelKey: 'settings.shortcutTogglePlay' },
  { key: 'skipBack', labelKey: 'settings.shortcutSkipBack' },
  { key: 'skipForward', labelKey: 'settings.shortcutSkipForward' },
  { key: 'quickBookmark', labelKey: 'settings.shortcutQuickBookmark' },
  { key: 'speedDown', labelKey: 'settings.shortcutSpeedDown' },
  { key: 'speedUp', labelKey: 'settings.shortcutSpeedUp' },
  { key: 'toggleImmersive', labelKey: 'settings.shortcutToggleImmersive' },
];

const selectClass =
  'block w-full min-w-0 max-w-full sm:max-w-sm px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium outline-none cursor-pointer transition-colors focus:border-[var(--accent)]';

export const SettingsView: React.FC<SettingsViewProps> = ({
  updateInfo,
  onOpenAbout,
  onOpenUpdate,
  onOpenInstall,
  onOpenStorageManager,
  onReplayOnboarding,
  onUpdateInfoChange,
}) => {
  const {
    settings,
    updateSettings,
    showToast,
    books,
    addBook,
    setActiveTab,
    exportBackupPayload,
    t,
  } = useEchoShelf();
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

  const formatKeyLabel = (codeOrKey: string): string => {
    if (codeOrKey === 'Space') return t('settings.keySpace');
    if (codeOrKey === 'ArrowLeft') return '←';
    if (codeOrKey === 'ArrowRight') return '→';
    if (codeOrKey === 'ArrowUp') return '↑';
    if (codeOrKey === 'ArrowDown') return '↓';
    return codeOrKey.toUpperCase();
  };

  useEffect(() => {
    setLocalUpdateInfo(updateInfo ?? null);
  }, [updateInfo]);

  const isDesktop = isTauriDesktop();
  const [authorizedFolders, setAuthorizedFolders] = useState<string[]>([]);
  const [rescanningFolder, setRescanningFolder] = useState<string | null>(null);

  useEffect(() => {
    if (!isDesktop || activeSection !== 'sources') return;
    void listAuthorizedDesktopFolders().then(setAuthorizedFolders);
  }, [isDesktop, activeSection]);

  const handleRescanAuthorizedFolder = async (folderPath: string) => {
    if (rescanningFolder) return;
    setRescanningFolder(folderPath);
    try {
      const { books: scanned } = await scanAndImportDesktopFolder(folderPath);
      const existingPaths = new Set<string>();
      for (const b of books) {
        for (const ch of b.chapters) {
          if (ch.localFilePath) existingPaths.add(ch.localFilePath);
        }
      }
      let added = 0;
      let skipped = 0;
      for (const b of scanned) {
        const hasDup = b.chapters.some(
          (ch) => ch.localFilePath && existingPaths.has(ch.localFilePath)
        );
        if (hasDup) {
          skipped += 1;
        } else {
          addBook(b, false);
          added += 1;
        }
      }
      showToast(t('settings.rescanFolderResult', { added, skipped }), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setRescanningFolder(null);
    }
  };

  const handleAddAuthorizedFolder = async () => {
    try {
      const result = await pickAndImportDesktopFolder();
      if (!result) return;
      const next = await listAuthorizedDesktopFolders();
      setAuthorizedFolders(next);
      for (const b of result.books) {
        addBook(b, false);
      }
      showToast(
        t('settings.rescanFolderResult', { added: result.books.length, skipped: 0 }),
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const handleRevokeAuthorizedFolder = async (folderPath: string) => {
    try {
      const remaining = await revokeAuthorizedDesktopFolder(folderPath);
      setAuthorizedFolders(remaining);
      showToast(t('settings.folderRevokedToast'), 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), 'error');
    }
  };
  const clientChannel = detectClientChannel();
  const isIosClient = clientChannel === 'capacitor-ios';
  const currentUpdateInfo = localUpdateInfo ?? updateInfo ?? null;
  const updateAvailable = Boolean(currentUpdateInfo?.hasUpdate && !currentUpdateInfo?.ignored);
  const updateLatestVersion = currentUpdateInfo?.latestVersion || null;
  const updateDownloadUrl =
    currentUpdateInfo?.directDownloadUrl || currentUpdateInfo?.releaseUrl || RELEASES_LATEST_URL;
  const supportedLanguageCount = Math.max(1, SUPPORTED_LOCALES.length - 1);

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
        showToast(t('settings.toastUpToDate', { version: APP_VERSION }), 'success');
      } else if (next.ignored) {
        showToast(t('settings.toastIgnored', { version: next.latestVersion }), 'info');
      } else {
        showToast(t('settings.toastFound', { version: next.latestVersion }), 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('updateModal.checkFailed'), 'error');
    } finally {
      setIsCheckingUpdate(false);
    }
  };

  const handleIgnoreUpdate = () => {
    if (!updateLatestVersion) return;
    setIgnoredUpdateVersion(updateLatestVersion);
    applyUpdateInfo(currentUpdateInfo ? { ...currentUpdateInfo, ignored: true } : null);
    showToast(t('settings.toastIgnored', { version: updateLatestVersion }), 'info');
  };

  const handleRestoreUpdate = () => {
    setIgnoredUpdateVersion(null);
    applyUpdateInfo(currentUpdateInfo ? { ...currentUpdateInfo, ignored: false } : null);
    showToast(t('settings.toastRestored'), 'info');
  };

  const handleCopyAltStoreSource = async () => {
    const ok = await copyTextToClipboard(ALTSTORE_SOURCE_URL);
    showToast(
      ok ? t('settings.toastCopiedAltStore') : t('settings.toastCopyAltStoreFailed'),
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
      const secretNote = includeSecretsInBundle
        ? t('settings.secretNoteIncluded')
        : t('settings.secretNoteRedacted');
      showToast(
        t('settings.exportedConfigToast', {
          books: bundle.bookSources.length,
          music: bundle.musicSources.length,
          secretNote,
        }),
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('settings.exportConfigFailed'), 'error');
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

      const parts = [
        t('settings.importedBooksPart', { count: bookMerge.added }),
        t('settings.importedMusicPart', { count: musicMerge.added }),
      ];
      if (bundle.aiConfig) parts.push(t('settings.importedAiPart'));
      if (bundle.audiobookshelfConfig) parts.push(t('settings.importedAbsPart'));
      showToast(t('settings.importedConfigToast', { summary: parts.join(' · ') }), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('settings.importConfigFailed'), 'error');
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
      const booksCount = payload.books.length;
      const notesCount = payload.notes.length;
      if (result === 'copied') {
        showToast(
          t('settings.backupCopiedToast', { books: booksCount, notes: notesCount }),
          'success'
        );
      } else if (result === 'shared') {
        showToast(
          t('settings.backupSharedToast', { books: booksCount, notes: notesCount }),
          'success'
        );
      } else {
        showToast(
          t('settings.backupExportedToast', { books: booksCount, notes: notesCount }),
          'success'
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('settings.backupFailedToast'), 'error');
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
      showToast(
        t('settings.shortcutUpdatedToast', {
          key:
            captured === 'Space'
              ? t('settings.keySpace')
              : captured === 'ArrowLeft'
                ? '←'
                : captured === 'ArrowRight'
                  ? '→'
                  : captured === 'ArrowUp'
                    ? '↑'
                    : captured === 'ArrowDown'
                      ? '↓'
                      : captured.toUpperCase(),
        }),
        'success'
      );
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recordingKey, settings.shortcuts, showToast, t, updateSettings]);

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
          aria-label={t('settings.navAria')}
          className="w-full min-w-0 max-w-full md:w-52 shrink-0 border-b md:border-b-0 md:border-r p-2.5 flex md:flex-col gap-1 overflow-x-auto md:overflow-visible no-scrollbar overscroll-x-contain echo-scroll-fade-x"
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
                onClick={() => {
                  triggerHaptic('selection');
                  setActiveSection(item.id);
                }}
                className={`${
                  item.id === 'shortcuts' ? 'hidden md:flex' : 'flex'
                } items-center justify-between gap-2 px-3 py-2.5 min-h-[40px] rounded-xl text-xs sm:text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-colors text-left`}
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
                  <span>{t(item.labelKey)}</span>
                </span>
                {item.id === 'update' && updateAvailable && updateLatestVersion && (
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: 'var(--accent)' }}
                    title={t('updateModal.newVersionFound', { version: updateLatestVersion })}
                  />
                )}
              </button>
            );
          })}
        </aside>

        {/* Right Detail Panel */}
        <div className="flex-1 min-w-0 w-full max-w-full p-5 sm:p-6 overflow-y-auto overflow-x-clip">
          {/* 1. Basic Settings */}
          {activeSection === 'basic' && (
            <div className="space-y-5 min-w-0 max-w-full">
              {renderSectionTitle(
                t('settings.navBasic'),
                t('settings.basicSubtitle', { count: supportedLanguageCount })
              )}

              <div className="space-y-4 min-w-0 max-w-full">
                <div className="space-y-2 min-w-0 max-w-full">
                  <div
                    className="text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('settings.themeLabel')}
                  </div>
                  <div
                    role="group"
                    aria-label={t('settings.themeLabel')}
                    className="grid grid-cols-2 sm:grid-cols-4 gap-2 w-full min-w-0 max-w-full"
                  >
                    {THEME_OPTIONS.map((opt) => {
                      const active = settings.theme === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            triggerHaptic('selection');
                            updateSettings({ theme: opt.id });
                          }}
                          aria-pressed={active}
                          title={t(opt.labelKey)}
                          className="flex items-center gap-2 min-w-0 max-w-full overflow-hidden px-2.5 py-2.5 rounded-xl border text-left text-xs font-medium cursor-pointer transition-all hover:border-[var(--accent)]"
                          style={{
                            backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                            borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                            color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                          }}
                        >
                          <span
                            aria-hidden="true"
                            className="w-5 h-5 rounded-full shrink-0 border border-black/20 dark:border-white/25 shadow-inner"
                            style={{
                              background: opt.bg,
                            }}
                          />
                          <span className="min-w-0 truncate">{t(opt.shortLabelKey)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2 min-w-0 max-w-full">
                  <div
                    className="text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('settings.accentLabel')}
                  </div>
                  <div
                    role="group"
                    aria-label={t('settings.accentLabel')}
                    className="flex flex-wrap items-center gap-2 w-full min-w-0 max-w-full"
                  >
                    {ACCENT_PRESETS.filter((p) => p.swatch).map((preset) => {
                      const active =
                        !settings.customAccentHex &&
                        (settings.accentPreset === preset.id ||
                          (preset.id === 'terracotta' && settings.accentPreset === 'clay'));
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            triggerHaptic('selection');
                            updateSettings({
                              accentPreset: preset.id as AccentPresetId,
                              customAccentHex: undefined,
                            });
                          }}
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
                          <span className="min-w-0 break-words text-left">
                            {t(preset.labelKey)}
                          </span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({
                          customAccentHex: settings.customAccentHex || '#4F46E5',
                        })
                      }
                      aria-pressed={Boolean(settings.customAccentHex)}
                      className="inline-flex items-center gap-1.5 min-w-0 max-w-full px-2.5 py-1.5 rounded-full border text-xs font-medium cursor-pointer transition-all hover:scale-[1.02]"
                      style={{
                        backgroundColor: settings.customAccentHex
                          ? 'var(--accent-soft)'
                          : 'var(--bg-app)',
                        borderColor: settings.customAccentHex
                          ? 'var(--accent)'
                          : 'var(--border-subtle)',
                        color: settings.customAccentHex
                          ? 'var(--accent-text)'
                          : 'var(--text-secondary)',
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="w-3.5 h-3.5 rounded-full shrink-0 ring-1 ring-black/10"
                        style={{
                          background:
                            settings.customAccentHex ||
                            'conic-gradient(#4F46E5, #C45D35, #FF622E, #345448, #4F46E5)',
                        }}
                      />
                      <span className="min-w-0 break-words text-left">
                        {t('settings.accentCustom')}
                      </span>
                    </button>
                  </div>
                  {settings.customAccentHex && (
                    <div className="flex items-center gap-2 pt-1 min-w-0 max-w-full">
                      <input
                        type="color"
                        value={settings.customAccentHex}
                        onChange={(e) => updateSettings({ customAccentHex: e.target.value })}
                        className="w-7 h-7 rounded-lg cursor-pointer border-0 bg-transparent p-0"
                        aria-label={t('settings.customAccentAria')}
                      />
                      <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                        {settings.customAccentHex}
                      </span>
                    </div>
                  )}
                </div>

                <label className="block min-w-0 max-w-full space-y-1.5">
                  <span
                    className="text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('settings.languageLabel', { count: supportedLanguageCount })}
                  </span>
                  <select
                    aria-label={t('settings.languageAria')}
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
                  <div
                    className="pt-4 space-y-4 border-t"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex items-center justify-between gap-3 min-w-0 max-w-full">
                      <span className="text-xs leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                        {t('settings.closeToTrayDesc')}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={settings.closeToTray}
                        aria-label={t('settings.closeToTrayDesc')}
                        onClick={() => {
                          triggerHaptic('selection');
                          updateSettings({ closeToTray: !settings.closeToTray });
                        }}
                        className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer"
                        style={{
                          backgroundColor: settings.closeToTray
                            ? 'var(--accent)'
                            : 'var(--bg-subtle)',
                        }}
                      >
                        <span
                          aria-hidden="true"
                          className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                            settings.closeToTray ? 'translate-x-[18px]' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>

                    <div
                      className="pt-4 mt-2 border-t space-y-2.5"
                      style={{ borderColor: 'color-mix(in srgb, var(--danger) 24%, var(--border-subtle))' }}
                    >
                      <div
                        className="text-[11px] font-semibold uppercase tracking-wider"
                        style={{ color: 'var(--danger)' }}
                      >
                        {t('settings.dangerZoneTitle')}
                      </div>
                      <button
                        type="button"
                        onClick={() => void quitDesktopApp()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border cursor-pointer hover:bg-rose-500/10 transition-colors"
                        style={{
                          borderColor: 'color-mix(in srgb, var(--danger) 35%, transparent)',
                          color: 'var(--danger)',
                        }}
                      >
                        <Power className="w-3.5 h-3.5" />
                        <span>{t('settings.quitCompletely')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. Custom AI API */}
          {activeSection === 'aiApi' && (
            <Suspense fallback={null}>
              <SettingsAiApiSection
                aiConfig={settings.aiConfig}
                onUpdateAiConfig={updateAiConfig}
                showToast={showToast}
                renderSectionTitle={renderSectionTitle}
              />
            </Suspense>
          )}

          {/* 3. Playback Settings */}
          {activeSection === 'playback' && (
            <div className="space-y-5">
              {renderSectionTitle(t('settings.navPlayback'), t('settings.playbackSubtitle'))}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5 block">
                  <span
                    className="text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('settings.skipBackLabel')}
                  </span>
                  <select
                    aria-label={t('settings.skipBackLabel')}
                    value={settings.skipBackSec}
                    onChange={(e) => updateSettings({ skipBackSec: Number(e.target.value) })}
                    className={selectClass}
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value={10}>{t('settings.secondsOption', { sec: 10 })}</option>
                    <option value={15}>{t('settings.secondsOption', { sec: 15 })}</option>
                    <option value={30}>{t('settings.secondsOption', { sec: 30 })}</option>
                  </select>
                </label>

                <label className="space-y-1.5 block">
                  <span
                    className="text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('settings.skipForwardLabel')}
                  </span>
                  <select
                    aria-label={t('settings.skipForwardLabel')}
                    value={settings.skipForwardSec}
                    onChange={(e) => updateSettings({ skipForwardSec: Number(e.target.value) })}
                    className={selectClass}
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value={15}>{t('settings.secondsOption', { sec: 15 })}</option>
                    <option value={30}>{t('settings.secondsOption', { sec: 30 })}</option>
                    <option value={60}>{t('settings.secondsOption', { sec: 60 })}</option>
                  </select>
                </label>

                <label className="space-y-1.5 block">
                  <span
                    className="text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('settings.sleepFadeLabel')}
                  </span>
                  <select
                    aria-label={t('settings.sleepFadeLabel')}
                    value={settings.sleepFadeOutSec ?? 15}
                    onChange={(e) => updateSettings({ sleepFadeOutSec: Number(e.target.value) })}
                    className={selectClass}
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value={0}>{t('settings.sleepFadeOff')}</option>
                    <option value={10}>{t('settings.sleepFadeOption', { sec: 10 })}</option>
                    <option value={15}>{t('settings.sleepFadeOption', { sec: 15 })}</option>
                    <option value={30}>{t('settings.sleepFadeOption', { sec: 30 })}</option>
                  </select>
                </label>

                <label className="space-y-1.5 block">
                  <span
                    className="text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('settings.smartRewindLabel')}
                  </span>
                  <select
                    aria-label={t('settings.smartRewindLabel')}
                    value={settings.smartRewindSec ?? 8}
                    onChange={(e) => updateSettings({ smartRewindSec: Number(e.target.value) })}
                    className={selectClass}
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value={0}>{t('settings.smartRewindOff')}</option>
                    <option value={5}>{t('settings.smartRewindOption', { sec: 5 })}</option>
                    <option value={8}>{t('settings.smartRewindOption', { sec: 8 })}</option>
                    <option value={15}>{t('settings.smartRewindOption', { sec: 15 })}</option>
                  </select>
                </label>
              </div>

              <label
                className="flex items-center justify-between p-3.5 rounded-xl border cursor-pointer max-w-md"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div>
                  <div className="text-xs font-semibold">{t('settings.preloadNextTitle')}</div>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {t('settings.preloadNextDesc')}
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

          {/* 4. Keyboard Shortcuts */}
          {activeSection === 'shortcuts' && (
            <div className="space-y-4">
              {renderSectionTitle(t('settings.navShortcuts'), t('settings.shortcutsSubtitle'))}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    updateSettings({ shortcuts: { ...DEFAULT_SETTINGS.shortcuts } });
                    showToast(t('settings.resetShortcutsToast'), 'info');
                  }}
                  className="inline-flex items-center gap-1 text-xs cursor-pointer hover:underline"
                  style={{ color: 'var(--accent-text)' }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('settings.resetShortcuts')}</span>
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
                      <span className="text-xs font-medium">{t(item.labelKey)}</span>
                      <button
                        type="button"
                        aria-pressed={isRecording}
                        onClick={() => setRecordingKey(isRecording ? null : item.key)}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold cursor-pointer"
                        style={
                          isRecording
                            ? { backgroundColor: 'var(--accent)', color: '#fff' }
                            : {
                                backgroundColor: 'var(--bg-elevated)',
                                color: 'var(--text-primary)',
                              }
                        }
                      >
                        {isRecording
                          ? t('settings.pressKey')
                          : formatKeyLabel(settings.shortcuts[item.key])}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5. Sources & Backup */}
          {activeSection === 'sources' && (
            <div className="space-y-5">
              {renderSectionTitle(t('settings.navSources'), t('settings.sourcesSubtitle'))}

              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    {
                      label: t('settings.cardReading'),
                      count: t('settings.countBooks', { count: moduleCounts.reading }),
                      icon: BookOpen,
                      sourceTab: 'import' as const,
                      action: t('settings.actionImportBooks'),
                    },
                    {
                      label: t('settings.cardAudiobooks'),
                      count: t('settings.countAudiobooks', { count: moduleCounts.audiobooks }),
                      icon: Headphones,
                      sourceTab: 'audiobooks' as const,
                      action: t('settings.actionManageAudiobooks'),
                    },
                    {
                      label: t('settings.cardPodcasts'),
                      count: t('settings.countPodcasts', { count: moduleCounts.podcasts }),
                      icon: Rss,
                      sourceTab: 'podcasts' as const,
                      action: t('settings.actionSubscribePodcasts'),
                    },
                    {
                      label: t('settings.cardMusic'),
                      count: t('settings.countMusic', { count: moduleCounts.music }),
                      icon: Music,
                      sourceTab: 'music' as const,
                      action: t('settings.actionManageMusic'),
                    },
                  ] as const
                ).map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.sourceTab}
                      type="button"
                      onClick={() => setActiveTab(card.sourceTab)}
                      className="p-3.5 rounded-xl border text-left cursor-pointer hover:border-[var(--accent)] transition-colors space-y-1"
                      style={{
                        backgroundColor: 'var(--bg-app)',
                        borderColor: 'var(--border-subtle)',
                      }}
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
                    ? t('settings.webdavConnected', {
                        host: settings.webdavConfig.endpointUrl
                          .replace(/^https?:\/\//, '')
                          .split('/')[0],
                      })
                    : t('settings.webdavDisconnected')}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isExportingBackup}
                    onClick={() => void handleQuickBackup()}
                    className="echo-btn-secondary !h-9 !text-xs disabled:opacity-60"
                  >
                    <HardDriveDownload className="w-3.5 h-3.5" />
                    <span>
                      {isExportingBackup
                        ? t('settings.exportingBackup')
                        : t('settings.exportBackupBtn')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('stats')}
                    className="echo-btn-secondary !h-9 !text-xs"
                  >
                    <Cloud className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
                    <span>{t('settings.webdavAndRestore')}</span>
                  </button>
                  {onOpenStorageManager && (
                    <button
                      type="button"
                      onClick={onOpenStorageManager}
                      className="echo-btn-secondary !h-9 !text-xs"
                    >
                      <HardDrive className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
                      <span>{bi('离线缓存与存储管理', 'Offline Cache & Storage')}</span>
                    </button>
                  )}
                </div>
              </div>

              <Suspense fallback={null}>
                <SourceManagementCenter
                  key={bookSourcesRevision}
                  onBookSourcesChanged={() => setBookSourcesRevision((v) => v + 1)}
                />
              </Suspense>

              {isDesktop && (
                <div
                  className="rounded-xl border p-4 space-y-3"
                  style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-semibold flex items-center gap-1.5">
                        <FolderOpen
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: 'var(--accent-text)' }}
                        />
                        <span>{t('settings.authorizedFoldersTitle')}</span>
                      </div>
                      <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {t('settings.authorizedFoldersDesc')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleAddAuthorizedFolder()}
                      className="echo-btn-secondary !h-8 !px-2.5 !text-[11px] shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t('settings.addAuthorizedFolder')}</span>
                    </button>
                  </div>

                  {authorizedFolders.length === 0 ? (
                    <div
                      className="rounded-lg border border-dashed py-4 px-3 text-center text-[11px]"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                    >
                      {t('settings.authorizedFoldersEmpty')}
                    </div>
                  ) : (
                    <div
                      className="rounded-lg border divide-y overflow-hidden"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      {authorizedFolders.map((dir) => {
                        const busy = rescanningFolder === dir;
                        return (
                          <div
                            key={dir}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                          >
                            <span className="font-mono text-[11px] truncate min-w-0 flex-1">
                              {dir}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={Boolean(rescanningFolder)}
                                onClick={() => void handleRescanAuthorizedFolder(dir)}
                                className="echo-btn-secondary !h-7 !px-2 !text-[11px] disabled:opacity-50"
                              >
                                {busy ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <RefreshCw className="w-3 h-3" />
                                )}
                                <span>
                                  {busy
                                    ? t('settings.rescanningFolder')
                                    : t('settings.rescanFolder')}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleRevokeAuthorizedFolder(dir)}
                                aria-label={t('settings.revokeFolder')}
                                title={t('settings.revokeFolder')}
                                className="echo-btn-secondary !h-7 !px-2 !text-[11px] text-rose-500"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>{t('settings.revokeFolder')}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div
                className="rounded-xl border p-4 space-y-3"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold">{t('settings.migrationTitle')}</div>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {t('settings.migrationDesc')}
                  </p>
                  <div
                    key={bookSourcesRevision}
                    className="text-[11px] font-tabular pt-0.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('settings.migrationExportable', {
                      books: loadSavedBookSources().length,
                      music: musicSources.filter((m) => m.type !== 'local').length,
                    })}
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
                    {t('settings.includeSecretsLabel')}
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
                    <span>{t('settings.exportConfigBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => configBundleInputRef.current?.click()}
                    className="echo-btn-secondary !h-9 !text-xs"
                  >
                    <Upload className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
                    <span>{t('settings.importConfigBtn')}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 6. Software Update */}
          {activeSection === 'update' && (
            <div className="space-y-5 min-w-0 max-w-full">
              {renderSectionTitle(t('settings.navUpdate'), t('settings.updateSubtitle'))}

              <div
                className="rounded-xl border p-4 space-y-3 w-full min-w-0 max-w-lg"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <div className="text-sm font-bold">{t('mini.title')}</div>
                    <div
                      className="text-xs mt-0.5 font-tabular"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {t('settings.currentVersionLabel', { version: APP_VERSION })}
                    </div>
                  </div>
                  {updateAvailable && updateLatestVersion && (
                    <span
                      className="text-xs px-2.5 py-1 rounded-full font-semibold shrink-0"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent-text)',
                      }}
                    >
                      {t('update.newVersionShort', { version: updateLatestVersion })}
                    </span>
                  )}
                  {currentUpdateInfo?.ignored && (
                    <span
                      className="text-[11px] px-2 py-1 rounded-full font-medium shrink-0"
                      style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
                    >
                      {t('settings.ignoredBadge', { version: currentUpdateInfo.latestVersion })}
                    </span>
                  )}
                </div>

                {isCheckingUpdate && (
                  <div
                    className="flex items-center gap-1.5 text-xs"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>{t('settings.checkingReleases')}</span>
                  </div>
                )}

                {!isCheckingUpdate && currentUpdateInfo && (
                  <div
                    className="text-xs leading-relaxed break-words"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {updateAvailable && updateLatestVersion
                      ? t('settings.updateFoundDesc', {
                          latest: updateLatestVersion,
                          current: APP_VERSION,
                        })
                      : currentUpdateInfo.ignored
                        ? t('settings.updateIgnoredDesc', {
                            version: currentUpdateInfo.latestVersion,
                          })
                        : t('settings.updateUpToDateDesc', {
                            version: currentUpdateInfo.latestVersion,
                          })}
                  </div>
                )}

                {updateAvailable && updateLatestVersion && (
                  <div
                    className="rounded-lg border p-3 space-y-2 min-w-0 max-w-full"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="text-xs font-semibold">{t('settings.updateEntryTitle')}</div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={onOpenUpdate}
                        className="echo-btn-primary !h-9 !text-xs"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        <span>{t('settings.viewUpdateDetails')}</span>
                      </button>
                      <a
                        href={updateDownloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="echo-btn-secondary !h-9 !text-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>
                          {isIosClient
                            ? t('updateModal.downloadLatestIpa')
                            : t('updateModal.goDownloadNew')}
                        </span>
                      </a>
                      {isIosClient && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleCopyAltStoreSource()}
                            className="echo-btn-secondary !h-9 !text-xs"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>{t('settings.copyAltStoreShort')}</span>
                          </button>
                          <a
                            href={ALTSTORE_SOURCE_URL}
                            target="_blank"
                            rel="noreferrer"
                            className="echo-btn-secondary !h-9 !text-xs"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>{t('updateModal.openAltStoreSource')}</span>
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
                        {t('updateModal.ignoreVersion', { version: updateLatestVersion })}
                      </button>
                    </div>
                  </div>
                )}

                {currentUpdateInfo?.ignored && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span style={{ color: 'var(--text-muted)' }}>
                      {t('settings.updateIgnoredShortDesc', {
                        version: currentUpdateInfo.latestVersion,
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={handleRestoreUpdate}
                      className="underline cursor-pointer"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      {t('settings.restoreReminderShort')}
                    </button>
                  </div>
                )}

                {isIosClient && (
                  <div
                    className="rounded-lg border p-3 space-y-2 min-w-0 max-w-full"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="text-xs font-semibold">{t('updateModal.iosGuideTitle')}</div>
                    <p
                      className="text-[11px] leading-relaxed break-words"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {t('settings.iosUpdateDesc')}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={updateDownloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="echo-btn-secondary !h-9 !text-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{t('updateModal.downloadLatestIpa')}</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleCopyAltStoreSource()}
                        className="echo-btn-secondary !h-9 !text-xs"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{t('updateModal.copyAltStoreSource')}</span>
                      </button>
                      <a
                        href={ALTSTORE_SOURCE_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="echo-btn-secondary !h-9 !text-xs"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{t('updateModal.openAltStoreSource')}</span>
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
                  <span>{t('settings.autoCheckUpdateLabel')}</span>
                </label>

                <div className="pt-1 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isCheckingUpdate}
                    onClick={() => void handleCheckUpdate(true)}
                    className="echo-btn-primary !h-9 !text-xs disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isCheckingUpdate ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {isCheckingUpdate
                        ? t('settings.checkingShort')
                        : t('settings.checkUpdateNow')}
                    </span>
                  </button>
                  {onOpenInstall && (
                    <button
                      type="button"
                      onClick={onOpenInstall}
                      className="echo-btn-secondary !h-9 !text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t('settings.clientDownloads')}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 7. About EchoShelf */}
          {activeSection === 'about' && (
            <div className="space-y-5 min-w-0 max-w-full">
              {renderSectionTitle(t('settings.navAbout'), t('settings.aboutSubtitle'))}

              <div
                className="rounded-xl border p-4 space-y-3 w-full min-w-0 max-w-lg"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div
                  className="text-xs leading-relaxed break-words"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t('settings.aboutIntro', { version: APP_VERSION })}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('stats')}
                    className="echo-btn-secondary !h-9 !text-xs"
                  >
                    <BarChart3 className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
                    <span>{t('settings.listeningStats')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onReplayOnboarding}
                    className="echo-btn-secondary !h-9 !text-xs"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>{t('settings.quickGuide')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenAbout}
                    className="echo-btn-secondary !h-9 !text-xs"
                  >
                    <Info className="w-3.5 h-3.5" />
                    <span>{t('settings.versionAndLicense')}</span>
                  </button>
                </div>
              </div>

              <div
                className="rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 w-full min-w-0 max-w-lg"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <span>{t('settings.currentVersionShort', { version: APP_VERSION })}</span>
                    {updateAvailable && updateLatestVersion && (
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                      >
                        {t('updateModal.newVersionFound', { version: updateLatestVersion })}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {t('settings.navUpdate')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSection('update')}
                  className="echo-btn-secondary !h-9 !text-xs shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t('settings.goCheckUpdate')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
