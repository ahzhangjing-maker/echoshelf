import {
  ArrowUpRight,
  BookOpen,
  Cloud,
  Download,
  FolderOpen,
  HardDrive,
  HardDriveDownload,
  Headphones,
  Loader2,
  Music,
  Plus,
  RefreshCw,
  Rss,
  Trash2,
  Upload,
} from 'lucide-react';
import type React from 'react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useEchoShelf } from '../../context/EchoShelfContext';
import { useMusicPlayer } from '../../context/MusicPlayerContext';
import { bi } from '../../i18n/bilingual';
import { loadSavedBookSources, saveSavedBookSources } from '../../sources/smartBookImport';
import { getTodayDateKey } from '../../utils/format';

const SourceManagementCenter = lazy(() =>
  import('../../components/SourceManagementCenter').then((m) => ({
    default: m.SourceManagementCenter,
  }))
);

interface SettingsSourcesSectionProps {
  isDesktop: boolean;
  onOpenStorageManager?: () => void;
  renderSectionTitle: (title: string, subtitle?: string) => React.ReactNode;
}

export const SettingsSourcesSection: React.FC<SettingsSourcesSectionProps> = ({
  isDesktop,
  onOpenStorageManager,
  renderSectionTitle,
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

  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const [includeSecretsInBundle, setIncludeSecretsInBundle] = useState(false);
  const [bookSourcesRevision, setBookSourcesRevision] = useState(0);
  const [authorizedFolders, setAuthorizedFolders] = useState<string[]>([]);
  const [rescanningFolder, setRescanningFolder] = useState<string | null>(null);
  const configBundleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isDesktop) return;
    let cancelled = false;
    void import('../../utils/desktopBridge').then(async ({ listAuthorizedDesktopFolders }) => {
      const dirs = await listAuthorizedDesktopFolders();
      if (!cancelled) setAuthorizedFolders(dirs);
    });
    return () => {
      cancelled = true;
    };
  }, [isDesktop]);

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

  const handleRescanAuthorizedFolder = async (folderPath: string) => {
    if (rescanningFolder) return;
    setRescanningFolder(folderPath);
    try {
      const { scanAndImportDesktopFolder } = await import('../../parsers/desktopFolderImport');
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
      const [{ pickAndImportDesktopFolder }, { listAuthorizedDesktopFolders }] = await Promise.all([
        import('../../parsers/desktopFolderImport'),
        import('../../utils/desktopBridge'),
      ]);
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
      const { revokeAuthorizedDesktopFolder } = await import('../../utils/desktopBridge');
      const remaining = await revokeAuthorizedDesktopFolder(folderPath);
      setAuthorizedFolders(remaining);
      showToast(t('settings.folderRevokedToast'), 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const handleExportConfigBundle = async () => {
    try {
      const [{ buildConfigBundle }, { exportTextFile }] = await Promise.all([
        import('../../utils/configBundle'),
        import('../../utils/exportHelper'),
      ]);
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
      const {
        mergeAiConfigSafe,
        mergeAudiobookshelfConfigSafe,
        mergeBookSourcesForImport,
        mergeMusicSourcesForImport,
        parseConfigBundle,
      } = await import('../../utils/configBundle');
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
      const [payload, { exportTextFile }] = await Promise.all([
        exportBackupPayload({ includeStoredText: false }),
        import('../../utils/exportHelper'),
      ]);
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

  return (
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
                          {busy ? t('settings.rescanningFolder') : t('settings.rescanFolder')}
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
  );
};
