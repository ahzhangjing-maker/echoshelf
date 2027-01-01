import {
  Award,
  BookOpen,
  BookOpenCheck,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Database,
  DatabaseBackup,
  Download,
  Eye,
  EyeOff,
  Flame,
  History,
  Loader2,
  Play,
  RotateCcw,
  Share2,
  ShieldCheck,
  Target,
  Trash2,
  Upload,
  Wifi,
} from 'lucide-react';
import type React from 'react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ListeningHeatmap } from '../components/ListeningHeatmap';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useListeningStats } from '../context/ListeningStatsContext';
import { computeMediaDurationBreakdown } from '../context/playbackStatsHelpers';
import {
  hasReadableText,
  loadAllHighlights,
  loadDailyGoalMinutes,
  saveDailyGoalMinutes,
} from '../reader/readerPrefs';
import { disableStoragePersistence, parseLibraryBackup } from '../storage/libraryStore';
import {
  type BookCacheUsage,
  clearAllCachedAudio,
  clearBookCachedAudio,
  getCachedAudioBreakdown,
  getMediaDbSummary,
  type MediaDbSummary,
} from '../storage/mediaDb';
import {
  CURRENT_SCHEMA_VERSION,
  getV1MigrationSnapshot,
  rollbackStorageToV1,
} from '../storage/migrations';
import { bi } from '../i18n/bilingual';
import {
  downloadBackupFromWebDav,
  previewWebDavSyncDiff,
  testWebDavConnection,
  uploadBackupToWebDav,
  type WebDavSyncDiffPreview,
} from '../sync/webdavSync';
import { copyTextToClipboard, exportBinaryFile, exportTextFile } from '../utils/exportHelper';
import {
  formatDurationHuman,
  formatRelativeTime,
  getPastDateKeys,
  getTodayDateKey,
} from '../utils/format';
const CrossPillarAnalyticsCard = lazy(() =>
  import('./stats/CrossPillarAnalyticsCard').then((m) => ({
    default: m.CrossPillarAnalyticsCard,
  }))
);
import { StatsOverview } from './stats/StatsOverview';

/**
 * Isolated live-stats dashboard subscribing to ListeningStatsContext (5s ticks while playing)
 * so the Backup/Restore, WebDAV Sync, and Storage Health sections below never re-render on ticks.
 */
const StatsLiveDashboard: React.FC = () => {
  const { dailyStats, history } = useListeningStats();
  const { books, notes, playBook, openBookReader, resolvedLocale, showToast, t } = useEchoShelf();
  const [dailyGoalMin, setDailyGoalMin] = useState<number>(() => loadDailyGoalMinutes());
  const [exportingPoster, setExportingPoster] = useState(false);
  const totalHighlightsCount = useMemo(() => loadAllHighlights().length, [books.length]);
  const durationBreakdown = useMemo(
    () => computeMediaDurationBreakdown(dailyStats, books),
    [dailyStats, books]
  );

  const summary = useMemo(() => {
    const totalSeconds = dailyStats.reduce((sum, d) => sum + d.seconds, 0);
    const totalChapters = dailyStats.reduce((sum, d) => sum + d.chaptersCompleted, 0);
    const todayKey = getTodayDateKey();
    const todaySeconds = dailyStats.find((d) => d.date === todayKey)?.seconds ?? 0;

    const activeDates = new Set(dailyStats.filter((d) => d.seconds > 0).map((d) => d.date));
    let streak = 0;
    const cursor = new Date();
    if (!activeDates.has(getTodayDateKey(cursor))) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (activeDates.has(getTodayDateKey(cursor))) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }

    return {
      totalSeconds,
      todaySeconds,
      totalChapters,
      streak,
    };
  }, [dailyStats]);

  const last7Days = useMemo(() => {
    const keys = getPastDateKeys(7);
    const map = new Map(dailyStats.map((d) => [d.date, d.seconds]));
    return keys.map((key) => {
      const secs = map.get(key) ?? 0;
      const mins = Math.round((secs / 60) * 10) / 10;
      const parts = key.split('-');
      return {
        date: key,
        label: `${Number(parts[1])}/${Number(parts[2])}`,
        seconds: secs,
        minutes: mins,
      };
    });
  }, [dailyStats]);

  const maxMinutes = Math.max(10, ...last7Days.map((d) => d.minutes));

  const metricCards = useMemo(
    () => [
      {
        label: t('stats.listenedToday'),
        value:
          summary.todaySeconds >= 60
            ? formatDurationHuman(summary.todaySeconds, resolvedLocale)
            : t('stats.s', { p0: summary.todaySeconds }),
        icon: Clock,
      },
      {
        label: t('stats.totalListening'),
        value:
          summary.totalSeconds >= 60
            ? formatDurationHuman(summary.totalSeconds, resolvedLocale)
            : t('stats.s', { p0: summary.totalSeconds }),
        icon: Award,
      },
      {
        label: t('stats.currentStreak'),
        value: t('stats.days', { p0: summary.streak }),
        icon: Flame,
      },
      {
        label: t('stats.libraryNotes'),
        value: t('stats.booksNotes', {
          p0: books.length,
          p1: notes.length + totalHighlightsCount,
        }),
        icon: BookOpenCheck,
      },
    ],
    [
      books.length,
      notes.length,
      resolvedLocale,
      summary.streak,
      summary.todaySeconds,
      summary.totalSeconds,
      t,
      totalHighlightsCount,
    ]
  );

  const todayMinutes = Math.round(summary.todaySeconds / 60);
  const goalPct = Math.min(100, Math.round((todayMinutes / Math.max(1, dailyGoalMin)) * 100));
  const goalReached = todayMinutes >= dailyGoalMin;
  const goalRemaining = Math.max(0, dailyGoalMin - todayMinutes);
  const bookById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  const handleExportReportPoster = async () => {
    if (exportingPoster) return;
    setExportingPoster(true);
    try {
      const topTitles = [...books]
        .sort((a, b) => (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt))
        .slice(0, 3)
        .map((b) => b.title);
      const { generateListeningReportPosterBlob } = await import(
        '../utils/listeningReportPoster'
      );
      const blob = await generateListeningReportPosterBlob({
        totalSeconds: summary.totalSeconds,
        streakDays: summary.streak,
        completedChapters: summary.totalChapters,
        bookCount: books.length,
        notesCount: notes.length,
        highlightsCount: totalHighlightsCount,
        last7Days: last7Days.map((d) => ({ label: d.label, minutes: d.minutes })),
        topBookTitles: topTitles,
        locale: resolvedLocale === 'en' ? 'en' : 'zh',
      });
      const result = await exportBinaryFile(`echoshelf-report-${getTodayDateKey()}.png`, blob);
      if (result === 'cancelled') return;
      showToast(t('stats.reportPosterReady'), 'success');
    } catch {
      showToast(t('quote.failedToExportQuoteCard'), 'error');
    } finally {
      setExportingPoster(false);
    }
  };

  return (
    <>
      {/* Daily Listening & Reading Goal Card */}
      <section
        className="rounded-3xl border p-3.5 sm:p-5 space-y-3 min-w-0 max-w-full overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: goalReached ? 'var(--success)' : 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {goalReached ? (
              <CheckCircle2 className="w-4 h-4 text-[var(--success)]" />
            ) : (
              <Target className="w-4 h-4 text-[var(--accent-text)]" />
            )}
            <span className="font-semibold text-sm">{t('stats.dailyGoalTitle')}</span>
            <span
              className="text-xs font-tabular font-medium px-2 py-0.5 rounded-full"
              style={{
                backgroundColor: goalReached ? 'rgba(47,125,87,0.12)' : 'var(--accent-soft)',
                color: goalReached ? 'var(--success)' : 'var(--accent)',
              }}
            >
              {t('stats.dailyGoalProgress', {
                done: todayMinutes,
                target: dailyGoalMin,
              })}
            </span>
          </div>
          <div className="inline-flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={exportingPoster}
              onClick={() => void handleExportReportPoster()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-60 mr-1"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--accent-text)' }}
            >
              {exportingPoster ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Share2 className="w-3 h-3" />
              )}
              <span>{t('stats.exportReportPoster')}</span>
            </button>
            {[15, 30, 45, 60].map((min) => (
              <button
                key={min}
                type="button"
                aria-pressed={dailyGoalMin === min}
                onClick={() => {
                  setDailyGoalMin(min);
                  saveDailyGoalMinutes(min);
                }}
                className="px-2.5 py-1 rounded-lg text-[11px] font-mono font-medium cursor-pointer transition-colors"
                style={
                  dailyGoalMin === min
                    ? { backgroundColor: 'var(--accent)', color: '#fff' }
                    : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                }
              >
                {min}m
              </button>
            ))}
          </div>
        </div>
        <div
          className="h-2 w-full rounded-full overflow-hidden"
          style={{ backgroundColor: 'var(--bg-subtle)' }}
        >
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${Math.max(goalPct, todayMinutes > 0 ? 4 : 0)}%`,
              background: goalReached
                ? 'var(--success)'
                : 'var(--accent)',
            }}
          />
        </div>
        <div
          className="flex items-center justify-between text-[11px]"
          style={{ color: 'var(--text-muted)' }}
        >
          <span>
            {goalReached
              ? t('stats.dailyGoalReached')
              : t('stats.dailyGoalRemaining', { rem: goalRemaining })}
          </span>
          <span className="font-mono font-semibold">{goalPct}%</span>
        </div>
      </section>

      {/* KPI Metric Grid & 7-Day Trend */}
      <StatsOverview
        metricCards={metricCards}
        last7Days={last7Days}
        maxMinutes={maxMinutes}
        totalChapters={summary.totalChapters}
      />

      {/* Reading / Audiobook & Podcast / Music Duration Share */}
      {durationBreakdown.totalSeconds > 0 && (
        <section
          className="rounded-3xl border p-3.5 sm:p-5 space-y-3 min-w-0 max-w-full overflow-hidden"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <h3 className="font-semibold text-sm">{t('stats.durationBreakdownTitle')}</h3>
            <span className="font-tabular" style={{ color: 'var(--text-muted)' }}>
              {t('stats.durationTotalLabel', {
                total: formatDurationHuman(durationBreakdown.totalSeconds, resolvedLocale),
              })}
            </span>
          </div>
          <div
            className="h-2.5 w-full rounded-full overflow-hidden flex"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            {durationBreakdown.readingSeconds > 0 && (
              <div
                style={{
                  width: `${Math.max(4, durationBreakdown.readingPct)}%`,
                  backgroundColor: '#2f7d57',
                }}
              />
            )}
            {durationBreakdown.audioPodcastSeconds > 0 && (
              <div
                style={{
                  width: `${Math.max(4, durationBreakdown.audioPodcastPct)}%`,
                  backgroundColor: 'var(--accent)',
                }}
              />
            )}
            {durationBreakdown.musicSeconds > 0 && (
              <div
                style={{
                  width: `${Math.max(4, durationBreakdown.musicPct)}%`,
                  backgroundColor: 'var(--brand-coral)',
                }}
              />
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            {(
              [
                {
                  label: t('stats.durationReading'),
                  sec: durationBreakdown.readingSeconds,
                  pct: durationBreakdown.readingPct,
                  color: '#2f7d57',
                },
                {
                  label: t('stats.durationAudioPodcast'),
                  sec: durationBreakdown.audioPodcastSeconds,
                  pct: durationBreakdown.audioPodcastPct,
                  color: 'var(--accent)',
                },
                {
                  label: t('stats.durationMusic'),
                  sec: durationBreakdown.musicSeconds,
                  pct: durationBreakdown.musicPct,
                  color: 'var(--brand-coral)',
                },
              ] as const
            ).map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl"
                style={{ backgroundColor: 'var(--bg-app)' }}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="truncate font-medium">{item.label}</span>
                </span>
                <span className="font-tabular shrink-0" style={{ color: 'var(--text-secondary)' }}>
                  {item.sec > 0 ? formatDurationHuman(item.sec, resolvedLocale) : '0m'} · {item.pct}%
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 52-Week Listening Heatmap Calendar */}
      <ListeningHeatmap dailyStats={dailyStats} locale={resolvedLocale} />

      {/* Recent Listening History */}
      <section
        className="rounded-3xl border p-3.5 sm:p-6 space-y-4 min-w-0 max-w-full overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2 font-semibold text-base">
          <History className="w-4 h-4 text-[var(--accent-text)]" />
          <span>{t('stats.recentHistoryTitle')}</span>
        </div>

        {history.length === 0 ? (
          <p className="text-xs py-6 text-center" style={{ color: 'var(--text-muted)' }}>
            {t('stats.recentHistoryEmpty')}
          </p>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {history.slice(0, 15).map((entry) => {
              const matchedBook = bookById.get(entry.bookId);
              return (
                <div
                  key={entry.id}
                  className="py-3 -mx-2 px-2 rounded-xl flex items-center justify-between gap-3 transition-colors hover:bg-[var(--bg-elevated)]/60"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div className="min-w-0">
                    <div className="font-medium text-sm truncate">
                      {t('fmt.bookTitle', { name: entry.bookTitle })}
                    </div>
                    <div className="text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {entry.chapterTitle} ·{' '}
                      {entry.mode === 'audio' ? t('stats.modeAudio') : t('stats.modeTts')} ·{' '}
                      {formatRelativeTime(entry.playedAt, resolvedLocale)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {matchedBook && hasReadableText(matchedBook) && (
                      <button
                        type="button"
                        onClick={() => openBookReader(entry.bookId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--accent-text)',
                        }}
                      >
                        <BookOpen className="w-3 h-3" />
                        <span>{t('reader.openBtn')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        playBook(entry.bookId, {
                          chapterIndex: entry.chapterIndex,
                          mode: entry.mode,
                          autoPlay: true,
                          expandPlayer: true,
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium shrink-0 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>{t('stats.resumeListenBtn')}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
};

export const StatsView: React.FC = () => {
  const {
    books,
    notes,
    settings,
    updateSettings,
    pause,
    exportBackupPayload,
    restoreBackupPayload,
    resolvedLocale,
    showToast,
    t,
  } = useEchoShelf();

  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [restoreStrategy, setRestoreStrategy] = useState<'merge' | 'replace'>('merge');
  const [showPasteRestore, setShowPasteRestore] = useState(false);
  const [pastedBackupJson, setPastedBackupJson] = useState('');
  const [includeStoredText, setIncludeStoredText] = useState(false);
  const [includeSyncSecrets, setIncludeSyncSecrets] = useState(false);
  const [isBackupBusy, setIsBackupBusy] = useState(false);

  // Storage & Migration state
  const [mediaSummary, setMediaSummary] = useState<MediaDbSummary | null>(null);
  const [confirmRollback, setConfirmRollback] = useState(false);
  const v1Snapshot = useMemo(() => getV1MigrationSnapshot(), []);

  // Optional WebDAV sync state
  const [isSyncingDav, setIsSyncingDav] = useState(false);
  const [isPreviewingDav, setIsPreviewingDav] = useState(false);
  const [davDiffPreview, setDavDiffPreview] = useState<WebDavSyncDiffPreview | null>(null);
  const [davStatusMsg, setDavStatusMsg] = useState<string | null>(null);
  const [davConflictMsg, setDavConflictMsg] = useState<string | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('echoshelf_last_backup_at_v1');
      const num = raw ? Number(raw) : 0;
      return Number.isFinite(num) && num > 0 ? num : 0;
    } catch {
      return 0;
    }
  });
  const [dismissedBackupReminder, setDismissedBackupReminder] = useState(false);
  const recordBackupTimestamp = () => {
    const now = Date.now();
    setLastBackupAt(now);
    try {
      localStorage.setItem('echoshelf_last_backup_at_v1', String(now));
    } catch {
      // ignore storage quota errors
    }
  };
  const syncMusicCounts = useMemo(() => {
    try {
      const rawSrc = localStorage.getItem('echoshelf_music_sources_v1');
      const rawPl = localStorage.getItem('echoshelf_music_playlists_v1');
      const parsedSrc = rawSrc ? JSON.parse(rawSrc) : [];
      const parsedPl = rawPl ? JSON.parse(rawPl) : [];
      return {
        musicSources: Array.isArray(parsedSrc) ? parsedSrc.length : 0,
        playlists: Array.isArray(parsedPl) ? parsedPl.length : 0,
      };
    } catch {
      return { musicSources: 0, playlists: 0 };
    }
  }, [davStatusMsg]);
  const [cacheBreakdown, setCacheBreakdown] = useState<BookCacheUsage[]>([]);
  const [clearingBookId, setClearingBookId] = useState<string | null>(null);
  const [clearingAllCache, setClearingAllCache] = useState(false);
  const [showWebdavPass, setShowWebdavPass] = useState(false);

  const bookTitleById = useMemo(() => new Map(books.map((b) => [b.id, b.title])), [books]);

  const formatCacheBytes = (bytes: number): string =>
    bytes >= 1024 * 1024
      ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getMediaDbSummary(), getCachedAudioBreakdown()]).then(
      ([summary, breakdown]) => {
        if (cancelled) return;
        setMediaSummary(summary);
        setCacheBreakdown(breakdown);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [books.length]);

  const handleClearBookCache = async (item: BookCacheUsage, displayTitle: string) => {
    if (clearingBookId || clearingAllCache) return;
    setClearingBookId(item.bookId);
    try {
      const res = await clearBookCachedAudio(item.bookId);
      const [summary, breakdown] = await Promise.all([
        getMediaDbSummary(),
        getCachedAudioBreakdown(),
      ]);
      setMediaSummary(summary);
      setCacheBreakdown(breakdown);
      showToast(
        t('stats.clearBookCacheSuccess', {
          title: displayTitle,
          count: res.deletedCount,
          size: formatCacheBytes(res.freedBytes),
        }),
        'success'
      );
    } catch {
      showToast(t('stats.clearCacheFailed'), 'error');
    } finally {
      setClearingBookId(null);
    }
  };

  const handleClearAllCache = async () => {
    if (clearingAllCache || clearingBookId) return;
    setClearingAllCache(true);
    try {
      const res = await clearAllCachedAudio();
      const [summary, breakdown] = await Promise.all([
        getMediaDbSummary(),
        getCachedAudioBreakdown(),
      ]);
      setMediaSummary(summary);
      setCacheBreakdown(breakdown);
      showToast(
        t('stats.clearAllCacheSuccess', {
          count: res.deletedCount,
          size: formatCacheBytes(res.freedBytes),
        }),
        'success'
      );
    } catch {
      showToast(t('stats.clearCacheFailed'), 'error');
    } finally {
      setClearingAllCache(false);
    }
  };

  const updateWebdav = (partial: Partial<typeof settings.webdavConfig>) => {
    updateSettings({
      webdavConfig: {
        ...settings.webdavConfig,
        ...partial,
      },
    });
  };

  const handleTestWebDav = async () => {
    if (isSyncingDav) return;
    setIsSyncingDav(true);
    try {
      const res = await testWebDavConnection(settings.webdavConfig);
      setDavStatusMsg(res.message);
      showToast(res.message, res.ok ? 'success' : 'error');
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('stats.webdavSyncFailed');
      setDavStatusMsg(msg);
      showToast(msg, 'error');
    } finally {
      setIsSyncingDav(false);
    }
  };

  const handlePreviewWebDavDiff = async () => {
    if (isPreviewingDav || isSyncingDav) return;
    setIsPreviewingDav(true);
    setDavStatusMsg(null);
    try {
      const payload = await exportBackupPayload({ includeSecrets: includeSyncSecrets });
      const preview = await previewWebDavSyncDiff(settings.webdavConfig, payload);
      setDavDiffPreview(preview);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('stats.webdavSyncFailed');
      setDavStatusMsg(msg);
      showToast(msg, 'error');
    } finally {
      setIsPreviewingDav(false);
    }
  };

  const handleSyncNowWebDav = async () => {
    if (isSyncingDav) return;
    setIsSyncingDav(true);
    setDavConflictMsg(null);
    try {
      const payload = await exportBackupPayload({ includeSecrets: includeSyncSecrets });
      const res = await uploadBackupToWebDav(settings.webdavConfig, payload);
      if (res.merged) {
        await restoreBackupPayload(res.mergedPayload, 'merge');
      }
      updateWebdav({ lastSyncedAt: Date.now() });
      recordBackupTimestamp();
      setDavDiffPreview(null);
      const mergedMusicSources = res.mergedPayload.musicSync?.sources.length ?? 0;
      const mergedPlaylists = res.mergedPayload.musicSync?.playlists.length ?? 0;
      const msg = t('webdav.syncNowDone', {
        books: res.mergedPayload.books.length,
        musicSources: mergedMusicSources,
        playlists: mergedPlaylists,
      });
      setDavStatusMsg(msg);
      if (res.conflictSummary?.hasConflicts) {
        const conflictNotice = t('webdav.conflictMergedNotice', {
          remoteBooks: res.conflictSummary.newerRemoteBooks,
          localBooks: res.conflictSummary.newerLocalBooks,
          remotePlaylists: res.conflictSummary.remoteOnlyPlaylists,
        });
        setDavConflictMsg(conflictNotice);
        showToast(conflictNotice, 'info');
      } else {
        showToast(msg, 'success');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('stats.webdavSyncFailed');
      setDavStatusMsg(msg);
      showToast(msg, 'error');
    } finally {
      setIsSyncingDav(false);
    }
  };

  const handlePushWebDav = async () => {
    if (isSyncingDav) return;
    setIsSyncingDav(true);
    setDavConflictMsg(null);
    try {
      const payload = await exportBackupPayload({ includeSecrets: includeSyncSecrets });
      await uploadBackupToWebDav(settings.webdavConfig, payload, { forceOverwrite: true });
      updateWebdav({ lastSyncedAt: Date.now() });
      recordBackupTimestamp();
      setDavDiffPreview(null);
      const msg = t('webdav.pushOverwriteDone', {
        books: payload.books.length,
        musicSources: payload.musicSync?.sources.length ?? 0,
        playlists: payload.musicSync?.playlists.length ?? 0,
      });
      setDavStatusMsg(msg);
      showToast(msg, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('stats.webdavPushFailed');
      setDavStatusMsg(msg);
      showToast(msg, 'error');
    } finally {
      setIsSyncingDav(false);
    }
  };

  const handlePullWebDav = async () => {
    if (isSyncingDav) return;
    setIsSyncingDav(true);
    setDavConflictMsg(null);
    try {
      const payload = await downloadBackupFromWebDav(settings.webdavConfig);
      await restoreBackupPayload(payload, 'replace');
      updateWebdav({ lastSyncedAt: Date.now() });
      recordBackupTimestamp();
      setDavDiffPreview(null);
      const msg = t('webdav.pullOverwriteDone');
      setDavStatusMsg(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('stats.webdavPullFailed');
      setDavStatusMsg(msg);
      showToast(msg, 'error');
    } finally {
      setIsSyncingDav(false);
    }
  };

  const handleRollbackToV1 = () => {
    const ok = rollbackStorageToV1();
    if (ok) {
      // Freeze localStorage writes + pause playback so nothing overwrites the restored snapshot
      // during the reload window.
      disableStoragePersistence();
      pause();
      showToast(t('stats.rollbackSuccess'), 'info');
      window.setTimeout(() => window.location.reload(), 900);
    } else {
      showToast(t('stats.rollbackFailed'), 'warning');
    }
  };

  const handleExportBackup = async () => {
    if (isBackupBusy) return;
    setIsBackupBusy(true);
    try {
      const payload = await exportBackupPayload({ includeStoredText });
      const json = JSON.stringify(payload, null, 2);
      const filename = `echoshelf-backup-${getTodayDateKey()}.json`;
      const result = await exportTextFile(filename, json, 'application/json;charset=utf-8');
      if (result === 'cancelled') return;
      recordBackupTimestamp();
      if (result === 'copied') {
        showToast(
          t('settings.backupCopiedToast', {
            books: payload.books.length,
            notes: payload.notes.length,
          }),
          'success'
        );
      } else if (result === 'shared') {
        showToast(
          t('settings.backupSharedToast', {
            books: payload.books.length,
            notes: payload.notes.length,
          }),
          'success'
        );
      } else {
        showToast(
          t('settings.backupExportedToast', {
            books: payload.books.length,
            notes: payload.notes.length,
          }),
          'success'
        );
      }
    } catch {
      showToast(t('settings.backupFailedToast'), 'error');
    } finally {
      setIsBackupBusy(false);
    }
  };

  const handleCopyBackup = async () => {
    if (isBackupBusy) return;
    setIsBackupBusy(true);
    try {
      const payload = await exportBackupPayload({ includeStoredText });
      const ok = await copyTextToClipboard(JSON.stringify(payload, null, 2));
      showToast(
        ok
          ? t('stats.backupCopiedShort', { books: payload.books.length })
          : t('stats.copyBackupFailed'),
        ok ? 'success' : 'error'
      );
    } catch {
      showToast(t('stats.copyBackupFailed'), 'error');
    } finally {
      setIsBackupBusy(false);
    }
  };

  const handleRestoreRawJson = async (rawText: string) => {
    if (isBackupBusy) return;
    setIsBackupBusy(true);
    try {
      const payload = parseLibraryBackup(rawText);
      await restoreBackupPayload(payload, restoreStrategy);
      setPastedBackupJson('');
      setShowPasteRestore(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('stats.restoreBackupFailed'), 'error');
    } finally {
      setIsBackupBusy(false);
    }
  };

  const handleRestoreFile = async (file: File) => {
    if (isBackupBusy) return;
    setIsBackupBusy(true);
    try {
      const text = await file.text();
      const payload = parseLibraryBackup(text);
      await restoreBackupPayload(payload, restoreStrategy);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('stats.restoreBackupFailed'), 'error');
    } finally {
      setIsBackupBusy(false);
    }
  };

  return (
    <div className="echo-page max-w-5xl">
      <header className="echo-page-header">
        <div>
          <h2 className="font-serif-editorial echo-page-title">
            {t('stats.listeningStatsLocalData')}
          </h2>
          <p className="echo-page-desc">{t('stats.allListeningHistoryBackupsAnd')}</p>
        </div>
      </header>

      <StatsLiveDashboard />
      <Suspense fallback={null}>
        <CrossPillarAnalyticsCard />
      </Suspense>

      {/* Local Data Backup & Restore */}
      <section
        className="rounded-3xl border p-3.5 sm:p-6 space-y-4 min-w-0 max-w-full overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="font-semibold text-base flex items-center gap-2">
              <DatabaseBackup className="w-4 h-4 text-[var(--accent-text)]" />
              <span>{t('stats.backupTitle')}</span>
            </h3>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {t('stats.backupDesc')}
            </p>
          </div>
        </div>

        {(() => {
          const latestProtectionAt = Math.max(lastBackupAt, settings.webdavConfig.lastSyncedAt ?? 0);
          const daysAgo =
            latestProtectionAt > 0
              ? Math.floor((Date.now() - latestProtectionAt) / (24 * 60 * 60 * 1000))
              : null;
          const shouldRemind =
            !dismissedBackupReminder && books.length >= 3 && (daysAgo === null || daysAgo >= 7);
          if (!shouldRemind) return null;
          return (
            <div
              role="status"
              className="rounded-2xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              style={{
                backgroundColor: 'color-mix(in srgb, #d97706 10%, var(--bg-app))',
                borderColor: 'color-mix(in srgb, #d97706 32%, transparent)',
                color: 'var(--text-primary)',
              }}
            >
              <span className="leading-relaxed">
                {daysAgo === null
                  ? bi(
                      `当前书架已有 ${books.length} 项内容，尚未导出过本地备份或云同步，建议定期留存一份快照。`,
                      `You have ${books.length} items with no local backup or cloud sync yet. Export a snapshot to keep your library safe.`
                    )
                  : bi(
                      `距离上次备份或云同步已超过 ${daysAgo} 天，建议及时备份以防浏览器清理缓存导致数据丢失。`,
                      `It has been ${daysAgo} days since your last backup or sync. Consider saving a fresh snapshot.`
                    )}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isBackupBusy}
                  onClick={() => void handleExportBackup()}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white cursor-pointer disabled:opacity-60"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  {bi('立即备份', 'Backup Now')}
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedBackupReminder(true)}
                  className="px-2 py-1 rounded-lg text-[11px] cursor-pointer hover:underline"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {bi('暂不提醒', 'Dismiss')}
                </button>
              </div>
            </div>
          );
        })()}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isBackupBusy}
            onClick={() => void handleExportBackup()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer hover:opacity-95 disabled:opacity-60"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Download className="w-4 h-4" />
            <span>{t('stats.exportJsonBtn')}</span>
          </button>

          <button
            type="button"
            disabled={isBackupBusy}
            onClick={() => void handleCopyBackup()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors disabled:opacity-60"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Copy className="w-4 h-4" />
            <span>{t('stats.copyJsonBtn')}</span>
          </button>

          <label
            className="inline-flex items-center gap-1.5 text-xs cursor-pointer select-none"
            style={{ color: 'var(--text-secondary)' }}
            title={t('stats.embedTextTitle')}
          >
            <input
              type="checkbox"
              checked={includeStoredText}
              onChange={(e) => setIncludeStoredText(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>{t('stats.embedTextLabel')}</span>
          </label>

          <div
            className="inline-flex items-center rounded-xl border p-0.5 text-xs"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <button
              type="button"
              aria-pressed={restoreStrategy === 'merge'}
              onClick={() => setRestoreStrategy('merge')}
              className="px-2.5 py-1.5 rounded-lg cursor-pointer font-medium"
              style={
                restoreStrategy === 'merge'
                  ? {
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--accent-text)',
                      boxShadow: 'var(--shadow-card)',
                    }
                  : { color: 'var(--text-muted)' }
              }
            >
              {t('stats.strategyMerge')}
            </button>
            <button
              type="button"
              aria-pressed={restoreStrategy === 'replace'}
              onClick={() => setRestoreStrategy('replace')}
              className="px-2.5 py-1.5 rounded-lg cursor-pointer font-medium"
              style={
                restoreStrategy === 'replace'
                  ? {
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--accent-text)',
                      boxShadow: 'var(--shadow-card)',
                    }
                  : { color: 'var(--text-muted)' }
              }
            >
              {t('stats.strategyReplace')}
            </button>
          </div>

          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json,*/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleRestoreFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={isBackupBusy}
            onClick={() => backupInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors disabled:opacity-60"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Upload className="w-4 h-4" />
            <span>{t('stats.restoreFromFileBtn')}</span>
          </button>

          <button
            type="button"
            aria-pressed={showPasteRestore}
            onClick={() => setShowPasteRestore((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={{
              borderColor: showPasteRestore ? 'var(--accent)' : 'var(--border-subtle)',
              color: showPasteRestore ? 'var(--accent)' : 'var(--text-primary)',
            }}
          >
            <ClipboardPaste className="w-4 h-4" />
            <span>{t('stats.pasteJsonRestoreBtn')}</span>
          </button>
        </div>

        {showPasteRestore && (
          <div className="space-y-2.5 pt-2">
            <textarea
              rows={5}
              value={pastedBackupJson}
              onChange={(e) => setPastedBackupJson(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setShowPasteRestore(false);
                }
              }}
              aria-label={t('stats.pasteBackupAria')}
              placeholder={t('stats.pasteBackupPlaceholder')}
              className="w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPasteRestore(false)}
                className="px-3.5 py-1.5 rounded-xl text-xs cursor-pointer"
                style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
              >
                {t('stats.cancel')}
              </button>
              <button
                type="button"
                disabled={isBackupBusy || !pastedBackupJson.trim()}
                onClick={() => void handleRestoreRawJson(pastedBackupJson)}
                className="px-4 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {restoreStrategy === 'merge'
                  ? t('stats.confirmMergeRestore')
                  : t('stats.confirmReplaceRestore')}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Optional Privacy-First WebDAV Sync */}
      <section
        className="rounded-3xl border p-3.5 sm:p-6 space-y-4 min-w-0 max-w-full overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold text-base flex items-center gap-2">
              <Cloud className="w-4 h-4 text-[var(--accent-text)]" />
              <span>{t('stats.webdavTitle')}</span>
            </h3>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {t('stats.webdavDesc')}
            </p>
          </div>
          <div className="inline-flex items-center gap-2 text-xs font-medium shrink-0">
            <span>{t('stats.webdavEnableLabel')}</span>
            <button
              type="button"
              role="switch"
              aria-checked={settings.webdavConfig.enabled}
              aria-label={t('stats.webdavEnableLabel')}
              onClick={() => updateWebdav({ enabled: !settings.webdavConfig.enabled })}
              className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer"
              style={{
                backgroundColor: settings.webdavConfig.enabled
                  ? 'var(--accent)'
                  : 'var(--bg-subtle)',
              }}
            >
              <span
                aria-hidden="true"
                className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                  settings.webdavConfig.enabled ? 'translate-x-[18px]' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        </div>

        {settings.webdavConfig.enabled && (
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label
                  htmlFor="webdav-endpoint-url"
                  className="block mb-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t('stats.webdavServerUrlLabel')}
                </label>
                <input
                  id="webdav-endpoint-url"
                  type="url"
                  value={settings.webdavConfig.endpointUrl}
                  onChange={(e) => updateWebdav({ endpointUrl: e.target.value })}
                  placeholder="https://dav.jianguoyun.com/dav/EchoShelf"
                  className="w-full px-3 py-2 rounded-xl border font-mono outline-none"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div>
                <label
                  htmlFor="webdav-remote-path"
                  className="block mb-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t('stats.webdavRemotePathLabel')}
                </label>
                <input
                  id="webdav-remote-path"
                  type="text"
                  value={settings.webdavConfig.remotePath}
                  onChange={(e) => updateWebdav({ remotePath: e.target.value })}
                  placeholder="/echoshelf-sync.json"
                  className="w-full px-3 py-2 rounded-xl border font-mono outline-none"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div>
                <label
                  htmlFor="webdav-username"
                  className="block mb-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t('stats.webdavUsernameLabel')}
                </label>
                <input
                  id="webdav-username"
                  type="text"
                  value={settings.webdavConfig.username}
                  onChange={(e) => updateWebdav({ username: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border outline-none"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div>
                <label
                  htmlFor="webdav-password"
                  className="block mb-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t('stats.webdavPasswordLabel')}
                </label>
                <div
                  className="flex items-center gap-1.5 px-3 py-1 rounded-xl border focus-within:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <input
                    id="webdav-password"
                    type={showWebdavPass ? 'text' : 'password'}
                    value={settings.webdavConfig.password}
                    onChange={(e) => updateWebdav({ password: e.target.value })}
                    className="flex-1 bg-transparent outline-none min-w-0 py-1"
                    style={{ color: 'var(--text-primary)' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowWebdavPass((v) => !v)}
                    aria-label={t('music.togglePasswordVisibility')}
                    className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {showWebdavPass ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Opt-in Background Auto-Sync Controls */}
            <div
              className="p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-start gap-2.5">
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(settings.webdavConfig.autoSyncEnabled)}
                  aria-label={t('stats.silentBackgroundAutoSync')}
                  onClick={() =>
                    updateWebdav({ autoSyncEnabled: !settings.webdavConfig.autoSyncEnabled })
                  }
                  className="relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer"
                  style={{
                    backgroundColor: settings.webdavConfig.autoSyncEnabled
                      ? 'var(--accent)'
                      : 'var(--bg-subtle)',
                  }}
                >
                  <span
                    aria-hidden="true"
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                      settings.webdavConfig.autoSyncEnabled
                        ? 'translate-x-[18px]'
                        : 'translate-x-0.5'
                    }`}
                  />
                </button>
                <span>
                  <strong className="block font-semibold">
                    {t('stats.silentBackgroundAutoSync')}
                  </strong>
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {t('stats.automaticallyPushesSanitizedProgressNotes')}
                  </span>
                </span>
              </div>

              {settings.webdavConfig.autoSyncEnabled && (
                <div className="inline-flex items-center gap-1 shrink-0">
                  {[15, 30, 60, 180].map((min) => (
                    <button
                      key={min}
                      type="button"
                      aria-pressed={(settings.webdavConfig.autoSyncIntervalMin ?? 30) === min}
                      onClick={() => updateWebdav({ autoSyncIntervalMin: min })}
                      className="px-2 py-1 rounded-lg text-[11px] font-medium font-tabular cursor-pointer"
                      style={
                        (settings.webdavConfig.autoSyncIntervalMin ?? 30) === min
                          ? { backgroundColor: 'var(--accent)', color: '#fff' }
                          : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                      }
                    >
                      {min >= 60 ? `${min / 60}h` : `${min}m`}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Sync Scope Summary & Opt-in Secrets */}
            <div
              className="p-3.5 rounded-2xl border space-y-2 text-xs min-w-0 max-w-full"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                {t('webdav.syncScopeTitle')}
              </div>
              <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {t('webdav.syncScopeItems', {
                  books: books.length,
                  notes: notes.length,
                  musicSources: syncMusicCounts.musicSources,
                  playlists: syncMusicCounts.playlists,
                })}
              </p>
              <label className="flex items-start gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={includeSyncSecrets}
                  onChange={(e) => setIncludeSyncSecrets(e.target.checked)}
                  className="mt-0.5 accent-[var(--accent)] cursor-pointer shrink-0"
                />
                <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('webdav.includeSecretsLabel')}
                </span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isSyncingDav}
                onClick={() => void handleTestWebDav()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border cursor-pointer disabled:opacity-60"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                {isSyncingDav ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wifi className="w-3.5 h-3.5" />
                )}
                <span>{t('stats.webdavTestBtn')}</span>
              </button>
              <button
                type="button"
                disabled={isPreviewingDav || isSyncingDav}
                onClick={() => void handlePreviewWebDavDiff()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border cursor-pointer disabled:opacity-60"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              >
                {isPreviewingDav ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
                <span>{bi('同步前差异预览', 'Preview Sync Diff')}</span>
              </button>
              <button
                type="button"
                disabled={isSyncingDav}
                onClick={() => void handleSyncNowWebDav()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>{t('webdav.syncNowBtn')}</span>
              </button>
              <button
                type="button"
                disabled={isSyncingDav}
                onClick={() => void handlePullWebDav()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border cursor-pointer disabled:opacity-60"
                style={{ borderColor: 'var(--accent)', color: 'var(--accent-text)' }}
              >
                <CloudDownload className="w-3.5 h-3.5" />
                <span>{t('webdav.pullOverwriteBtn')}</span>
              </button>
              <button
                type="button"
                disabled={isSyncingDav}
                onClick={() => void handlePushWebDav()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border cursor-pointer disabled:opacity-60"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>{t('webdav.pushOverwriteBtn')}</span>
              </button>
              {settings.webdavConfig.lastSyncedAt && (
                <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('stats.webdavLastSynced', {
                    time: formatRelativeTime(settings.webdavConfig.lastSyncedAt, resolvedLocale),
                  })}
                </span>
              )}
            </div>

            <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {t('webdav.actionsExplain')}
            </p>

            {davDiffPreview && (
              <div
                role="region"
                aria-label={bi('WebDAV 同步前差异预览', 'WebDAV Sync Diff Preview')}
                className="rounded-2xl border p-3.5 space-y-2.5 text-xs"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'color-mix(in srgb, var(--accent) 35%, var(--border-subtle))',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>
                    {davDiffPreview.remoteExists
                      ? bi('远端快照差异预览（未写入）', 'Remote Diff Preview (Read-Only)')
                      : bi('远端尚无同步文件，首次同步将上传本地全部内容', 'No remote file yet — first sync will upload local library')}
                  </span>
                  {davDiffPreview.remoteExportedAt && (
                    <span className="text-[11px] font-tabular" style={{ color: 'var(--text-muted)' }}>
                      {bi('远端时间：', 'Remote: ')}
                      {formatRelativeTime(Date.parse(davDiffPreview.remoteExportedAt) || Date.now(), resolvedLocale)}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div className="rounded-xl px-2.5 py-2 border" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div style={{ color: 'var(--text-muted)' }}>{bi('本地 / 远端书目', 'Local / Remote Books')}</div>
                    <div className="font-semibold font-tabular mt-0.5">
                      {davDiffPreview.localBooksCount} / {davDiffPreview.remoteBooksCount}
                    </div>
                  </div>
                  <div className="rounded-xl px-2.5 py-2 border" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div style={{ color: 'var(--text-muted)' }}>{bi('仅本地 / 仅远端', 'Local-Only / Remote-Only')}</div>
                    <div className="font-semibold font-tabular mt-0.5">
                      +{davDiffPreview.localOnlyBooks} / +{davDiffPreview.remoteOnlyBooks}
                    </div>
                  </div>
                  <div className="rounded-xl px-2.5 py-2 border" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div style={{ color: 'var(--text-muted)' }}>{bi('本地 / 远端笔记', 'Local / Remote Notes')}</div>
                    <div className="font-semibold font-tabular mt-0.5">
                      {davDiffPreview.localNotesCount} / {davDiffPreview.remoteNotesCount}
                    </div>
                  </div>
                  <div className="rounded-xl px-2.5 py-2 border" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div style={{ color: 'var(--text-muted)' }}>{bi('进度差异合并项', 'Progress Conflicts')}</div>
                    <div className="font-semibold font-tabular mt-0.5">
                      {davDiffPreview.conflictSummary?.hasConflicts
                        ? bi(
                            `远端较新 ${davDiffPreview.conflictSummary.newerRemoteBooks} · 本地较新 ${davDiffPreview.conflictSummary.newerLocalBooks}`,
                            `Remote ${davDiffPreview.conflictSummary.newerRemoteBooks} · Local ${davDiffPreview.conflictSummary.newerLocalBooks}`
                          )
                        : bi('无冲突', 'None')}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={isSyncingDav}
                    onClick={() => void handleSyncNowWebDav()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold text-white cursor-pointer disabled:opacity-60"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <CloudUpload className="w-3 h-3" />
                    <span>{bi('确认执行智能同步', 'Confirm Smart Sync')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDavDiffPreview(null)}
                    className="px-2.5 py-1.5 rounded-xl text-[11px] border cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                  >
                    {bi('关闭预览', 'Close')}
                  </button>
                </div>
              </div>
            )}

            {davConflictMsg && (
              <div
                role="status"
                className="rounded-xl border px-3 py-2 text-xs leading-relaxed"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--accent) 8%, var(--bg-app))',
                  borderColor: 'color-mix(in srgb, var(--accent) 30%, transparent)',
                  color: 'var(--text-primary)',
                }}
              >
                {davConflictMsg}
              </div>
            )}

            {davStatusMsg && (
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {davStatusMsg}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Local Storage Health & Schema Migration / Rollback */}
      <section
        className="rounded-3xl border p-3.5 sm:p-6 space-y-3 min-w-0 max-w-full overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-base flex items-center gap-2">
            <Database className="w-4 h-4 text-[var(--accent-text)]" />
            <span>{t('stats.storageHealthTitle')}</span>
          </h3>
          <span
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium"
            style={{ backgroundColor: 'rgba(47,125,87,0.12)', color: 'var(--success)' }}
          >
            <ShieldCheck className="w-3 h-3" />
            <span>Schema v{CURRENT_SCHEMA_VERSION}</span>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--bg-app)' }}>
            <div style={{ color: 'var(--text-muted)' }}>{t('stats.cachedAudioItems')}</div>
            <div className="font-bold text-sm mt-0.5">
              {t('stats.countItems', { count: mediaSummary?.audioCount ?? 0 })}
            </div>
          </div>
          <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--bg-app)' }}>
            <div style={{ color: 'var(--text-muted)' }}>{t('stats.offlineTextChapters')}</div>
            <div className="font-bold text-sm mt-0.5">
              {t('stats.countChapters', { count: mediaSummary?.textCount ?? 0 })}
            </div>
          </div>
          <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--bg-app)' }}>
            <div style={{ color: 'var(--text-muted)' }}>{t('stats.localStorageUsed')}</div>
            <div className="font-bold text-sm mt-0.5">
              {mediaSummary?.estimatedUsageBytes
                ? `${(mediaSummary.estimatedUsageBytes / 1024 / 1024).toFixed(1)} MB`
                : t('stats.storageLight')}
            </div>
          </div>
          <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--bg-app)' }}>
            <div style={{ color: 'var(--text-muted)' }}>{t('stats.v1SnapshotLabel')}</div>
            <div className="font-bold text-sm mt-0.5">
              {v1Snapshot ? t('stats.v1SnapshotAvailable') : t('stats.v1SnapshotFresh')}
            </div>
          </div>
        </div>

        {mediaSummary?.estimatedUsageBytes !== undefined &&
          mediaSummary?.estimatedQuotaBytes !== undefined &&
          mediaSummary.estimatedQuotaBytes > 0 &&
          (() => {
            const pct = Math.min(
              100,
              Math.max(
                1,
                Math.round(
                  (mediaSummary.estimatedUsageBytes / mediaSummary.estimatedQuotaBytes) * 100
                )
              )
            );
            return (
              <div className="space-y-1.5 text-xs">
                <div
                  className="flex items-center justify-between gap-2 text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span>
                    {t('stats.storageQuotaBar', {
                      used: formatCacheBytes(mediaSummary.estimatedUsageBytes),
                      quota: formatCacheBytes(mediaSummary.estimatedQuotaBytes),
                      percent: pct,
                    })}
                  </span>
                </div>
                <div
                  className="w-full h-2 rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-app)' }}
                >
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: pct >= 85 ? 'var(--danger)' : 'var(--accent)',
                    }}
                  />
                </div>
              </div>
            );
          })()}

        {/* Per-book regenerable offline audio cache breakdown (strictly `cache:*` keys only) */}
        {cacheBreakdown.length > 0 && (
          <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium">
                {t('stats.cacheBreakdownTitle', {
                  count: cacheBreakdown.length,
                })}
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('stats.cacheSafeNote')}
                </span>
                <button
                  type="button"
                  disabled={clearingAllCache || Boolean(clearingBookId)}
                  onClick={() => void handleClearAllCache()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer disabled:opacity-60"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--danger)' }}
                >
                  {clearingAllCache ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Trash2 className="w-3 h-3" />
                  )}
                  <span>{t('stats.clearAllCache')}</span>
                </button>
              </div>
            </div>
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
              {cacheBreakdown.map((item) => {
                const matchedTitle = bookTitleById.get(item.bookId);
                const displayTitle = matchedTitle ?? t('stats.orphanCacheTitle');
                const isClearing = clearingBookId === item.bookId;
                return (
                  <div
                    key={item.bookId}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs"
                    style={{ backgroundColor: 'var(--bg-app)' }}
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate">{displayTitle}</div>
                      <div
                        className="text-[11px] font-tabular"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {t('stats.cachedChaptersMeta', {
                          count: item.keyCount,
                          size: formatCacheBytes(item.bytes),
                        })}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isClearing || clearingAllCache}
                      onClick={() => void handleClearBookCache(item, displayTitle)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium shrink-0 cursor-pointer disabled:opacity-60"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--danger)' }}
                    >
                      {isClearing ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Trash2 className="w-3 h-3" />
                      )}
                      <span>{t('stats.clearCache')}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {v1Snapshot && (
          <div
            className="pt-2 border-t flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <span style={{ color: 'var(--text-muted)' }}>
              {t('stats.v1SnapshotNotice', {
                time: new Date(v1Snapshot.migratedAt).toLocaleString(
                  resolvedLocale === 'en' ? 'en-US' : 'zh-CN'
                ),
              })}
            </span>
            {confirmRollback ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRollbackToV1}
                  className="px-3 py-1.5 rounded-lg font-semibold text-white cursor-pointer"
                  style={{ backgroundColor: 'var(--danger)' }}
                >
                  {t('stats.confirmRollbackBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmRollback(false)}
                  className="px-2.5 py-1.5 rounded-lg cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                >
                  {t('stats.cancel')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmRollback(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border font-medium cursor-pointer hover:bg-[var(--bg-elevated)]"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('stats.rollbackBtn')}</span>
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
