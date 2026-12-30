import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Captions,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Download,
  FileText,
  Globe,
  Heart,
  Inbox,
  ListOrdered,
  ListPlus,
  Loader2,
  Moon,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Rss,
  Scissors,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { transcribeAudioWithAi } from '../ai/customAiApi';
import { useEchoShelf } from '../context/EchoShelfContext';
import { usePlaybackProgress } from '../context/PlaybackProgressContext';
import { translate } from '../i18n/index';
import { BookCover } from '../components/BookCover';
import { SourceHealthBadge } from '../components/SourceHealthBadge';
import { exportPodcastsToOpml, parseOpmlFeeds } from '../sources/opmlParser';
import { buildPodcastInbox, parseShownotesSegments } from '../sources/podcastHelpers';
import { type PodcastSearchResult, searchPodcastsByName } from '../sources/podcastSearch';
import {
  loadPodcastNewEpisodeCounts,
  markSilentPodcastRefreshRan,
  savePodcastNewEpisodeCounts,
  shouldRunSilentPodcastRefresh,
} from '../sources/podcastUpdateTracker';
import { getAudioBlob } from '../storage/mediaDb';
import { exportTextFile } from '../utils/exportHelper';
import {
  fetchAndParseRssBooks,
  parseRssXmlToBook,
  SAMPLE_RSS_XML,
} from '../sources/rssParser';
import { RSS_PUBLIC_PRESETS } from '../sources/rssPresets';
import type { Book, BookChapter } from '../types/book';
import { formatTime } from '../utils/format';
import { probeSourcesBatch, type SourceHealthResult } from '../utils/sourceHealth';

const PodcastTimestampNoteButton: React.FC<{
  showTitle: string;
  chapterTitle: string;
  fallbackSec: number;
  label: string;
  onSave: (sec: number, showTitle: string, chapterTitle: string) => void;
}> = ({ showTitle, chapterTitle, fallbackSec, label, onSave }) => {
  const { currentTime } = usePlaybackProgress();
  const sec = currentTime > 0 ? currentTime : fallbackSec;
  return (
    <button
      type="button"
      onClick={() => onSave(sec, showTitle, chapterTitle)}
      title={label}
      aria-label={label}
      className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
      style={{ color: 'var(--text-muted)' }}
    >
      <BookmarkPlus className="w-3.5 h-3.5" />
    </button>
  );
};

export const PodcastsView: React.FC = () => {
  const {
    books,
    activeBook,
    isPlaying,
    settings,
    resolvedLocale,
    cachingChapterKey = null,
    cacheChapterAudio,
    addBook,
    addNote,
    updateBookMeta,
    updateBookChapters,
    removeBook,
    toggleFavorite,
    playBook,
    playNextInQueue,
    playQueue = [],
    playQueueItem,
    moveQueueItem,
    removeFromQueue,
    clearQueue,
    toggleChapterCompleted,
    markAllChaptersCompleted,
    seekAudio,
    sleepTimer = { type: 'off' as const },
    setSleepTimer,
    showToast,
  } = useEchoShelf();

  const podcastBooks = useMemo(
    () =>
      books
        .filter((b) => b.sourceKind === 'rss')
        .sort((a, b) => (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt)),
    [books]
  );

  const [showImportPanel, setShowImportPanel] = useState(() => podcastBooks.length === 0);
  const [viewMode, setViewMode] = useState<'shows' | 'inbox'>('shows');
  const [inboxUnplayedOnly, setInboxUnplayedOnly] = useState(true);
  const [directoryQuery, setDirectoryQuery] = useState('');
  const [directorySearching, setDirectorySearching] = useState(false);
  const [directorySearched, setDirectorySearched] = useState(false);
  const [directoryResults, setDirectoryResults] = useState<PodcastSearchResult[]>([]);
  const [expandedNotesKey, setExpandedNotesKey] = useState<string | null>(null);
  const [transcribingKey, setTranscribingKey] = useState<string | null>(null);
  const [transcriptByKey, setTranscriptByKey] = useState<Record<string, string>>({});

  const handleSaveTimestampNote = (sec: number, showTitle: string, chapterTitle: string) => {
    const label = formatTime(Math.max(0, Math.floor(sec)));
    addNote(`[${label}] ${showTitle} · ${chapterTitle}`, 'podcast', chapterTitle);
    showToast(
      translate(resolvedLocale, 'podcasts.quickNoteSaved', { time: label }),
      'success'
    );
  };

  const handleTranscribeEpisode = async (show: Book, ch: BookChapter) => {
    const noteKey = `${show.id}:${ch.id}`;
    if (transcribingKey) return;
    if (!settings.aiConfig?.baseUrl?.trim()) {
      showToast(translate(resolvedLocale, 'podcasts.transcribeNeedApi'), 'warning');
      return;
    }
    const blobKey = ch.cachedAudioKey || ch.localBlobKey;
    if (!blobKey) {
      showToast(translate(resolvedLocale, 'podcasts.transcribeNoAudio'), 'info');
      return;
    }
    setTranscribingKey(noteKey);
    try {
      const blob = await getAudioBlob(blobKey);
      if (!blob) {
        showToast(translate(resolvedLocale, 'podcasts.transcribeNoAudio'), 'warning');
        return;
      }
      const text = await transcribeAudioWithAi(
        settings.aiConfig,
        blob,
        `${ch.id}.mp3`
      );
      setTranscriptByKey((prev) => ({ ...prev, [noteKey]: text.trim() }));
      setExpandedNotesKey(noteKey);
      showToast(
        translate(resolvedLocale, 'podcasts.transcribeDone', { title: ch.title }),
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : translate(resolvedLocale, 'podcasts.transcribeNeedApi'),
        'error'
      );
    } finally {
      setTranscribingKey(null);
    }
  };
  const [feedUrl, setFeedUrl] = useState('');
  const [xmlPayload, setXmlPayload] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [activePresetUrl, setActivePresetUrl] = useState<string | null>(null);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [sourceHealthMap, setSourceHealthMap] = useState<Record<string, SourceHealthResult>>({});
  const [isProbingSources, setIsProbingSources] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedShowId, setExpandedShowId] = useState<string | null>(
    () => podcastBooks[0]?.id ?? null
  );
  const [episodeLimitByShow, setEpisodeLimitByShow] = useState<Record<string, number>>({});
  const [episodeDescByShow, setEpisodeDescByShow] = useState<Record<string, boolean>>({});
  const [unplayedOnlyByShow, setUnplayedOnlyByShow] = useState<Record<string, boolean>>({});
  const [newEpCounts, setNewEpCounts] = useState<Record<string, number>>(() =>
    loadPodcastNewEpisodeCounts()
  );

  const podcastBookById = useMemo(
    () => new Map(podcastBooks.map((b) => [b.id, b])),
    [podcastBooks]
  );

  const podcastUpNextItems = useMemo(
    () =>
      playQueue
        .map((item) => {
          const show = podcastBookById.get(item.bookId);
          if (!show) return null;
          const chapter = show.chapters[item.chapterIndex];
          if (!chapter) return null;
          return { item, show, chapter };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    [playQueue, podcastBookById]
  );

  const clearNewEpsForShow = (showId: string) => {
    setNewEpCounts((prev) => {
      if (!prev[showId]) return prev;
      const next = { ...prev };
      delete next[showId];
      savePodcastNewEpisodeCounts(next);
      return next;
    });
  };

  // Debounced silent background RSS check (non-blocking, 30-min cooldown)
  const silentCheckTriggeredRef = useRef(false);
  useEffect(() => {
    if (silentCheckTriggeredRef.current) return;
    const remoteShows = podcastBooks.filter((b) => Boolean(b.sourceUrl));
    if (remoteShows.length === 0) return;
    if (!shouldRunSilentPodcastRefresh()) return;
    silentCheckTriggeredRef.current = true;
    const timer = window.setTimeout(() => {
      markSilentPodcastRefreshRan();
      void (async () => {
        let totalAdded = 0;
        const nextCounts = { ...loadPodcastNewEpisodeCounts() };
        for (const show of remoteShows.slice(0, 6)) {
          if (!show.sourceUrl) continue;
          try {
            const refreshed = await fetchAndParseRssBooks(show.sourceUrl);
            const latest = refreshed[0];
            if (!latest || latest.chapters.length === 0) continue;
            const existingUrls = new Set(
              show.chapters.map((c) => c.audioUrl || c.title).filter(Boolean)
            );
            const fresh = latest.chapters.filter(
              (c) => !existingUrls.has(c.audioUrl || c.title)
            );
            if (fresh.length > 0) {
              totalAdded += fresh.length;
              nextCounts[show.id] = (nextCounts[show.id] ?? 0) + fresh.length;
              updateBookChapters(
                show.id,
                (prev) => [...fresh, ...prev].map((ch, i) => ({ ...ch, index: i })),
                {
                  totalDurationSec:
                    show.totalDurationSec +
                    fresh.reduce((acc, c) => acc + (c.durationSec ?? 0), 0),
                }
              );
            }
          } catch {
            // Silent check ignores transient network errors
          }
        }
        if (totalAdded > 0) {
          savePodcastNewEpisodeCounts(nextCounts);
          setNewEpCounts(nextCounts);
          showToast(
            translate(resolvedLocale, 'podcasts.autoRefreshedToast', { count: totalAdded }),
            'info'
          );
        }
      })();
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [podcastBooks, resolvedLocale, showToast, updateBookChapters]);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const confirmTimerRef = useRef<number | null>(null);
  const opmlInputRef = useRef<HTMLInputElement | null>(null);
  const [importingOpml, setImportingOpml] = useState(false);

  const subscribedFeedUrlSet = useMemo(
    () =>
      new Set(
        podcastBooks
          .map((b) => b.sourceUrl?.trim())
          .filter((u): u is string => Boolean(u))
      ),
    [podcastBooks]
  );

  const inboxItems = useMemo(
    () =>
      buildPodcastInbox(podcastBooks, {
        unplayedOnly: inboxUnplayedOnly,
        query: searchQuery,
        activeBookId: activeBook?.id,
        activeChapterIndex: activeBook?.progress.chapterIndex,
        perShowLimit: 6,
        maxTotal: 80,
      }),
    [activeBook?.id, activeBook?.progress.chapterIndex, inboxUnplayedOnly, podcastBooks, searchQuery]
  );

  const handleSearchDirectory = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = directoryQuery.trim();
    if (!q || directorySearching) return;
    setDirectorySearching(true);
    setDirectorySearched(true);
    setImportError(null);
    try {
      const results = await searchPodcastsByName(q, { limit: 8 });
      setDirectoryResults(results);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '播客搜索失败，请稍后重试。';
      setImportError(msg);
      setDirectoryResults([]);
    } finally {
      setDirectorySearching(false);
    }
  };

  const handleJumpTimestamp = (showId: string, chapterIndex: number, seconds: number, label: string) => {
    playBook(showId, {
      chapterIndex,
      autoPlay: true,
      expandPlayer: false,
    });
    const isSame = activeBook?.id === showId && activeBook.progress.chapterIndex === chapterIndex;
    window.setTimeout(
      () => {
        seekAudio(seconds);
      },
      isSame ? 40 : 280
    );
    showToast(
      translate(resolvedLocale, 'podcasts.jumpTimestampToast', { time: label }),
      'success'
    );
  };

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current !== null) {
        window.clearTimeout(confirmTimerRef.current);
      }
    };
  }, []);

  const filteredShows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return podcastBooks;
    return podcastBooks.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q) ||
        b.chapters.some((c) => c.title.toLowerCase().includes(q))
    );
  }, [podcastBooks, searchQuery]);

  const handleImportRss = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    const urlTrimmed = feedUrl.trim();
    const xmlTrimmed = xmlPayload.trim();
    if (!urlTrimmed && !xmlTrimmed) {
      setImportError('请输入播客 RSS 订阅链接，或粘贴 RSS XML 内容。');
      return;
    }

    setImporting(true);
    try {
      let imported: Book[] = [];
      if (urlTrimmed) {
        imported = await fetchAndParseRssBooks(urlTrimmed);
      } else {
        imported = [parseRssXmlToBook(xmlTrimmed)];
      }
      for (const b of imported) {
        addBook(b);
      }
      if (imported[0]) {
        setExpandedShowId(imported[0].id);
      }
      setFeedUrl('');
      setXmlPayload('');
      setShowImportPanel(false);
      showToast(
        imported.length > 1
          ? `已订阅 ${imported.length} 档播客节目`
          : `已订阅播客「${imported[0].title}」（${imported[0].chapters.length} 集）`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '播客 RSS 导入失败，请检查链接是否有效。';
      setImportError(msg);
      showToast(msg, 'error');
    } finally {
      setImporting(false);
    }
  };

  const handlePasteFeedUrl = async () => {
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (!clip) {
        showToast('剪贴板为空', 'info');
        return;
      }
      setFeedUrl(clip);
      if (importError) setImportError(null);
      showToast('已粘贴订阅链接', 'info');
    } catch {
      showToast('请直接在输入框按 Ctrl/Cmd+V 粘贴', 'info');
    }
  };

  const handleQuickSubscribePreset = async (url: string, name: string) => {
    setImportError(null);
    setImporting(true);
    setActivePresetUrl(url);
    try {
      const imported = await fetchAndParseRssBooks(url);
      for (const b of imported) {
        addBook(b);
      }
      if (imported[0]) {
        setExpandedShowId(imported[0].id);
      }
      setShowImportPanel(false);
      showToast(`已订阅「${imported[0]?.title || name}」`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : `订阅「${name}」失败`;
      setImportError(msg);
      showToast(msg, 'error');
    } finally {
      setImporting(false);
      setActivePresetUrl(null);
    }
  };

  const handleRefreshShow = async (show: Book) => {
    if (!show.sourceUrl) {
      showToast('该节目由本地 XML 导入，无法自动联网刷新。', 'info');
      return;
    }
    setRefreshingId(show.id);
    try {
      const freshList = await fetchAndParseRssBooks(show.sourceUrl);
      const fresh = freshList[0];
      if (fresh && fresh.chapters.length > 0) {
        updateBookChapters(show.id, () => fresh.chapters);
        showToast(`「${show.title}」已更新，共 ${fresh.chapters.length} 集`, 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : `刷新「${show.title}」失败`, 'error');
    } finally {
      setRefreshingId(null);
    }
  };

  const handleCheckPodcastSources = async (urls: string[]) => {
    const unique = Array.from(new Set(urls.map((u) => u.trim()).filter(Boolean)));
    if (unique.length === 0 || isProbingSources) return;
    setIsProbingSources(true);
    setSourceHealthMap((prev) => {
      const next = { ...prev };
      for (const u of unique) {
        next[u] = { status: 'checking' };
      }
      return next;
    });
    try {
      await probeSourcesBatch(unique, (url, result) => {
        setSourceHealthMap((prev) => ({ ...prev, [url]: result }));
      });
    } finally {
      setIsProbingSources(false);
    }
  };

  const handleRefreshAll = async () => {
    const refreshable = podcastBooks.filter((b) => Boolean(b.sourceUrl));
    if (refreshable.length === 0) {
      showToast('当前没有可联网刷新的播客订阅。', 'info');
      return;
    }
    setRefreshingAll(true);
    let updatedCount = 0;
    try {
      const settled = await Promise.allSettled(
        refreshable.map(async (show) => {
          const freshList = await fetchAndParseRssBooks(show.sourceUrl!);
          const fresh = freshList[0];
          if (fresh && fresh.chapters.length > 0) {
            updateBookChapters(show.id, () => fresh.chapters);
            updatedCount++;
          }
        })
      );
      const failedCount = settled.filter((s) => s.status === 'rejected').length;
      showToast(
        failedCount > 0
          ? `已更新 ${updatedCount} 档播客，${failedCount} 档刷新失败`
          : `已全部刷新 ${updatedCount} 档播客`,
        failedCount > 0 ? 'warning' : 'success'
      );
    } finally {
      setRefreshingAll(false);
    }
  };

  const handleExportOpml = async () => {
    const opml = exportPodcastsToOpml(podcastBooks);
    const result = await exportTextFile(
      'echoshelf-podcasts.opml',
      opml,
      'application/xml;charset=utf-8'
    );
    if (result === 'cancelled') return;
    const count = podcastBooks.filter((b) => Boolean(b.sourceUrl?.trim())).length;
    showToast(`已导出 ${count} 档播客订阅为 OPML 文件`, 'success');
  };

  const handleImportOpmlFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    setImportingOpml(true);
    try {
      const text = await file.text();
      const feeds = parseOpmlFeeds(text);
      if (feeds.length === 0) {
        setImportError('未在 OPML 文件中识别到有效的播客 RSS 订阅链接。');
        return;
      }
      const existingUrls = new Set(
        podcastBooks.map((b) => b.sourceUrl?.trim()).filter((u): u is string => Boolean(u))
      );
      const pending = feeds.filter((f) => !existingUrls.has(f.xmlUrl));
      const skipped = feeds.length - pending.length;
      if (pending.length === 0) {
        showToast(`OPML 中的 ${feeds.length} 档播客均已在订阅列表中`, 'info');
        return;
      }
      let addedCount = 0;
      let failedCount = 0;
      for (const feed of pending) {
        try {
          const imported = await fetchAndParseRssBooks(feed.xmlUrl);
          for (const b of imported) {
            addBook(b);
            addedCount++;
          }
        } catch {
          failedCount++;
        }
      }
      setShowImportPanel(false);
      showToast(
        `OPML 导入完成：新增 ${addedCount} 档${skipped > 0 ? `，跳过已有 ${skipped} 档` : ''}${failedCount > 0 ? `，失败 ${failedCount} 档` : ''}`,
        failedCount > 0 ? 'warning' : 'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'OPML 文件解析失败';
      setImportError(msg);
      showToast(msg, 'error');
    } finally {
      setImportingOpml(false);
    }
  };

  const handleRequestRemove = (show: Book) => {
    if (confirmRemoveId === show.id) {
      if (confirmTimerRef.current !== null) {
        window.clearTimeout(confirmTimerRef.current);
        confirmTimerRef.current = null;
      }
      setConfirmRemoveId(null);
      void removeBook(show.id);
      return;
    }
    if (confirmTimerRef.current !== null) {
      window.clearTimeout(confirmTimerRef.current);
    }
    setConfirmRemoveId(show.id);
    showToast(`再次点击确认取消订阅「${show.title}」`, 'info');
    confirmTimerRef.current = window.setTimeout(() => {
      setConfirmRemoveId(null);
      confirmTimerRef.current = null;
    }, 3500);
  };

  return (
    <div className="echo-page">
      {/* Header */}
      <header className="echo-page-header">
        <div>
          <div className="flex items-center gap-2">
            <Rss className="w-5 h-5" style={{ color: 'var(--brand-terracotta)' }} />
            <h2 className="font-serif-editorial echo-page-title">播客与订阅</h2>
          </div>
          <p className="echo-page-desc">
            通过标准 RSS 2.0 源订阅中文与全球播客、音频博客与专栏，随时刷新追更。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 max-w-full">
          {podcastBooks.some((b) => Boolean(b.sourceUrl)) && (
            <button
              type="button"
              onClick={() =>
                void handleCheckPodcastSources(
                  podcastBooks.map((b) => b.sourceUrl ?? '').filter(Boolean)
                )
              }
              disabled={isProbingSources}
              className="echo-btn-secondary"
            >
              {isProbingSources ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Activity className="w-4 h-4" />
              )}
              <span>{isProbingSources ? '检测中...' : '检测连通性'}</span>
            </button>
          )}
          {podcastBooks.length > 0 && (
            <button
              type="button"
              aria-pressed={sleepTimer.type === 'end-of-chapter'}
              onClick={() => {
                if (sleepTimer.type === 'end-of-chapter') {
                  setSleepTimer({ type: 'off' });
                } else {
                  setSleepTimer({ type: 'end-of-chapter' });
                  showToast(translate(resolvedLocale, 'podcasts.sleepEndOfEpisodeToast'), 'info');
                }
              }}
              title={translate(resolvedLocale, 'podcasts.sleepFadeHint')}
              className="echo-btn-secondary"
              style={
                sleepTimer.type === 'end-of-chapter'
                  ? {
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent)',
                      color: 'var(--accent-text)',
                    }
                  : undefined
              }
            >
              <Moon className="w-4 h-4" />
              <span>{translate(resolvedLocale, 'podcasts.sleepEndOfEpisode')}</span>
            </button>
          )}
          {podcastBooks.length > 0 && (
            <button
              type="button"
              onClick={() => void handleRefreshAll()}
              disabled={refreshingAll}
              className="echo-btn-secondary"
            >
              <RefreshCw className={`w-4 h-4 ${refreshingAll ? 'animate-spin' : ''}`} />
              <span>刷新全部</span>
            </button>
          )}
          {podcastBooks.some((b) => Boolean(b.sourceUrl)) && (
            <button
              type="button"
              onClick={handleExportOpml}
              className="echo-btn-secondary"
              title="导出当前所有播客订阅为标准 OPML 2.0 文件"
            >
              <Download className="w-4 h-4" />
              <span>{translate(resolvedLocale, 'podcasts.exportOpml')}</span>
            </button>
          )}
          <input
            ref={opmlInputRef}
            type="file"
            accept=".opml,.xml,text/xml,application/xml"
            className="hidden"
            onChange={(e) => void handleImportOpmlFile(e)}
          />
          <button
            type="button"
            onClick={() => opmlInputRef.current?.click()}
            disabled={importingOpml}
            className="echo-btn-secondary"
            title="OPML 2.0"
          >
            {importingOpml ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            <span>
              {translate(
                resolvedLocale,
                importingOpml ? 'podcasts.importingOpml' : 'podcasts.importOpml'
              )}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowImportPanel((v) => !v);
              setImportError(null);
            }}
            className="echo-btn-primary"
          >
            <Plus className="w-4 h-4" />
            <span>导入播客源</span>
          </button>
        </div>
      </header>

      {/* Import Podcast RSS Source Panel */}
      {showImportPanel && (
        <section
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setShowImportPanel(false);
            }
          }}
          className="rounded-2xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <form onSubmit={(e) => void handleImportRss(e)} className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4" style={{ color: 'var(--accent-text)' }} />
                <h3 className="text-sm font-semibold">添加播客 / 博客 RSS 订阅源</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowImportPanel(false)}
                aria-label="关闭导入面板"
                className="p-1.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>1</span>
                <span>点下方精选播客或贴链接</span>
              </span>
              <span aria-hidden="true">→</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>2</span>
                <span>点「解析并订阅」</span>
              </span>
              <span aria-hidden="true">→</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>3</span>
                <span>自动展开单集直接听</span>
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border flex-1 focus-within:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <Globe className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  inputMode="url"
                  aria-label="播客 RSS 订阅链接"
                  value={feedUrl}
                  onChange={(e) => {
                    setFeedUrl(e.target.value);
                    if (importError) setImportError(null);
                  }}
                  placeholder="粘贴播客 RSS 订阅链接（不知道找哪条？点下面精选播客就行）"
                  className="bg-transparent text-sm outline-none w-full min-w-0 py-0.5"
                  style={{ color: 'var(--text-primary)' }}
                />
                {feedUrl && (
                  <button
                    type="button"
                    aria-label="清空订阅链接"
                    onClick={() => setFeedUrl('')}
                    className="p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  title="粘贴剪贴板链接"
                  aria-label="粘贴剪贴板链接"
                  onClick={() => void handlePasteFeedUrl()}
                  className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="submit"
                disabled={importing}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-50 shrink-0"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {importing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>解析并订阅</span>
              </button>
            </div>

            <details
              className="rounded-xl border px-3.5 py-2.5"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
              }}
              open={xmlPayload.length > 0}
            >
              <summary
                className="text-xs font-medium cursor-pointer select-none"
                style={{ color: 'var(--text-secondary)' }}
              >
                高级选项：没有链接？直接粘贴 RSS XML 内容（无跨域限制）
              </summary>
              <div className="mt-2.5 space-y-1.5">
                <div className="flex items-center justify-end text-xs">
                  <button
                    type="button"
                    onClick={() => setXmlPayload(SAMPLE_RSS_XML)}
                    className="font-medium cursor-pointer hover:underline"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    载入示例 RSS
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={xmlPayload}
                  onChange={(e) => {
                    setXmlPayload(e.target.value);
                    if (importError) setImportError(null);
                  }}
                  placeholder="粘贴完整 RSS XML 内容..."
                  className="w-full px-3.5 py-2 rounded-xl border text-xs font-mono"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </details>

            {importError && (
              <div
                role="alert"
                className="flex items-start justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--brand-coral) 8%, var(--bg-app))',
                  borderColor: 'color-mix(in srgb, var(--brand-coral) 40%, transparent)',
                  color: 'var(--text-primary)',
                }}
              >
                <div className="flex items-start gap-2 min-w-0">
                  <AlertCircle
                    className="w-3.5 h-3.5 shrink-0 mt-0.5"
                    style={{ color: 'var(--brand-coral)' }}
                  />
                  <span className="break-words">{importError}</span>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    aria-label="复制报错信息"
                    onClick={() => {
                      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                        void navigator.clipboard.writeText(importError).then(() => {
                          showToast('已复制报错信息', 'success');
                        });
                      }
                    }}
                    title="复制报错信息"
                    className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    aria-label="关闭错误提示"
                    title="关闭"
                    onClick={() => setImportError(null)}
                    className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}
          </form>

          {/* Search Podcasts by Name (Apple Podcasts Directory -> RSS Feed) */}
          <div className="pt-3 border-t space-y-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Search className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
              <span>{translate(resolvedLocale, 'podcasts.searchByNameLabel')}</span>
            </div>
            <form onSubmit={(e) => void handleSearchDirectory(e)} className="flex flex-col sm:flex-row gap-2">
              <div
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border flex-1 focus-within:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  value={directoryQuery}
                  onChange={(e) => setDirectoryQuery(e.target.value)}
                  placeholder={translate(resolvedLocale, 'podcasts.searchByNamePlaceholder')}
                  aria-label={translate(resolvedLocale, 'podcasts.searchByNameLabel')}
                  className="bg-transparent text-xs outline-none w-full min-w-0 py-0.5"
                  style={{ color: 'var(--text-primary)' }}
                />
                {directoryQuery && (
                  <button
                    type="button"
                    aria-label="清空"
                    onClick={() => {
                      setDirectoryQuery('');
                      setDirectoryResults([]);
                      setDirectorySearched(false);
                    }}
                    className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={directorySearching || !directoryQuery.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border hover:border-[var(--accent)] cursor-pointer disabled:opacity-50 shrink-0"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                {directorySearching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Search className="w-3.5 h-3.5" />
                )}
                <span>
                  {translate(
                    resolvedLocale,
                    directorySearching ? 'podcasts.searchingShows' : 'podcasts.searchByNameBtn'
                  )}
                </span>
              </button>
            </form>
            {directorySearched && !directorySearching && directoryResults.length === 0 && (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {translate(resolvedLocale, 'podcasts.searchEmpty')}
              </p>
            )}
            {directoryResults.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {directoryResults.map((item) => {
                  const isSubbed = subscribedFeedUrlSet.has(item.feedUrl.trim());
                  const isSubLoading = activePresetUrl === item.feedUrl;
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl border"
                      style={{
                        backgroundColor: 'var(--bg-app)',
                        borderColor: isSubLoading ? 'var(--accent)' : 'var(--border-subtle)',
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold truncate">{item.title}</div>
                        <div
                          className="text-[11px] truncate mt-0.5"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {item.author || item.genre || 'Podcast'}
                          {typeof item.episodeCount === 'number' && item.episodeCount > 0
                            ? ` · ${translate(resolvedLocale, 'podcasts.episodeCountShort', { count: item.episodeCount })}`
                            : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={importing || isSubbed}
                        onClick={() => void handleQuickSubscribePreset(item.feedUrl, item.title)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-60 shrink-0"
                        style={
                          isSubbed
                            ? {
                                backgroundColor: 'var(--bg-elevated)',
                                color: 'var(--text-muted)',
                              }
                            : {
                                backgroundColor: 'var(--accent)',
                                color: '#fff',
                              }
                        }
                      >
                        {isSubLoading ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : isSubbed ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Plus className="w-3 h-3" />
                        )}
                        <span>
                          {translate(
                            resolvedLocale,
                            isSubbed ? 'podcasts.subscribedTag' : 'podcasts.subscribeBtn'
                          )}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Curated Chinese & Public Podcast RSS Presets */}
          <div className="pt-3 border-t space-y-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
                <span>精选中文播客 · 一键订阅</span>
              </span>
              <button
                type="button"
                onClick={() =>
                  void handleCheckPodcastSources(RSS_PUBLIC_PRESETS.slice(0, 6).map((p) => p.url))
                }
                disabled={isProbingSources}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {isProbingSources ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Activity className="w-3 h-3" />
                )}
                <span>检测预设</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {RSS_PUBLIC_PRESETS.slice(0, 6).map((preset) => {
                const isCardLoading = activePresetUrl === preset.url;
                return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={importing}
                  onClick={() => void handleQuickSubscribePreset(preset.url, preset.name)}
                  className="text-left p-3 rounded-xl border hover:border-[var(--accent)] transition-colors cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: isCardLoading ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold truncate">
                      {isCardLoading && <Loader2 className="w-3 h-3 animate-spin shrink-0" />}
                      <span className="truncate">{preset.name}</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {sourceHealthMap[preset.url.trim()] && (
                        <SourceHealthBadge health={sourceHealthMap[preset.url.trim()]} compact />
                      )}
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {preset.category.split('/')[0].trim()}
                      </span>
                    </div>
                  </div>
                  <p
                    className="text-[11px] mt-1 line-clamp-1"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {preset.description}
                  </p>
                </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Search, View Switcher & Count Strip */}
      {podcastBooks.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className="inline-flex items-center p-0.5 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <button
                type="button"
                aria-pressed={viewMode === 'shows'}
                onClick={() => setViewMode('shows')}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors"
                style={
                  viewMode === 'shows'
                    ? { backgroundColor: 'var(--accent)', color: '#fff' }
                    : { color: 'var(--text-secondary)' }
                }
              >
                <Rss className="w-3.5 h-3.5" />
                <span>{translate(resolvedLocale, 'podcasts.viewShows')}</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'inbox'}
                onClick={() => setViewMode('inbox')}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors"
                style={
                  viewMode === 'inbox'
                    ? { backgroundColor: 'var(--accent)', color: '#fff' }
                    : { color: 'var(--text-secondary)' }
                }
              >
                <Inbox className="w-3.5 h-3.5" />
                <span>{translate(resolvedLocale, 'podcasts.viewInbox')}</span>
              </button>
            </div>
            {viewMode === 'shows' ? (
              <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                已订阅 <span className="font-semibold font-tabular">{podcastBooks.length}</span> 档节目
              </div>
            ) : (
              <button
                type="button"
                aria-pressed={inboxUnplayedOnly}
                onClick={() => setInboxUnplayedOnly((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-medium cursor-pointer transition-colors"
                style={{
                  borderColor: inboxUnplayedOnly ? 'var(--accent)' : 'var(--border-subtle)',
                  backgroundColor: inboxUnplayedOnly ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  color: inboxUnplayedOnly ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                <span>{translate(resolvedLocale, 'podcasts.unplayedOnly')}</span>
              </button>
            )}
          </div>
          <div
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl border w-full sm:w-64 focus-within:border-[var(--accent)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && searchQuery) {
                  e.stopPropagation();
                  setSearchQuery('');
                }
              }}
              placeholder="筛选节目或单集标题..."
              aria-label="筛选节目或单集标题"
              className="bg-transparent text-xs outline-none w-full"
              style={{ color: 'var(--text-primary)' }}
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setSearchQuery('')}
                className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Podcast Inbox View */}
      {podcastBooks.length > 0 && viewMode === 'inbox' ? (
        inboxItems.length === 0 ? (
          <div className="echo-empty-state">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <Inbox className="w-5 h-5" />
            </div>
            <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
              {translate(resolvedLocale, 'podcasts.inboxEmpty')}
            </p>
          </div>
        ) : (
          <div
            className="rounded-2xl border divide-y overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {inboxItems.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-elevated)] transition-colors"
                style={item.isCurrent ? { backgroundColor: 'var(--accent-soft)' } : undefined}
              >
                <button
                  type="button"
                  onClick={() =>
                    playBook(item.bookId, {
                      chapterIndex: item.chapterIndex,
                      autoPlay: true,
                      expandPlayer: false,
                    })
                  }
                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="shrink-0">
                    <BookCover
                      title={item.showTitle}
                      author={item.author}
                      coverUrl={item.coverUrl}
                      palette={item.coverPalette}
                      size="sm"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div
                      className="text-xs sm:text-sm font-semibold truncate"
                      style={{
                        color: item.isCurrent ? 'var(--accent-text)' : 'var(--text-primary)',
                      }}
                    >
                      {item.episodeTitle}
                    </div>
                    <div
                      className="text-[11px] truncate mt-0.5"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {item.showTitle} · {item.author}
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleChapterCompleted(item.bookId, item.chapterIndex)}
                    title={translate(
                      resolvedLocale,
                      item.isCompleted ? 'podcasts.markEpUnplayed' : 'podcasts.markEpPlayed'
                    )}
                    aria-label={translate(
                      resolvedLocale,
                      item.isCompleted ? 'podcasts.markEpUnplayed' : 'podcasts.markEpPlayed'
                    )}
                    aria-pressed={item.isCompleted}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                    style={{
                      color: item.isCompleted ? 'var(--accent-text)' : 'var(--text-muted)',
                    }}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playNextInQueue(item.bookId, item.chapterIndex);
                      showToast(
                        translate(resolvedLocale, 'podcasts.queuedNext', {
                          title: item.episodeTitle,
                        }),
                        'success'
                      );
                    }}
                    title={translate(resolvedLocale, 'podcasts.playNext')}
                    aria-label={translate(resolvedLocale, 'podcasts.playNext')}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <ListPlus className="w-3.5 h-3.5" />
                  </button>
                  <span
                    className="text-xs font-tabular"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {item.durationSec ? formatTime(item.durationSec) : '--:--'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
      <>
      {/* Podcast Up Next Queue */}
      {podcastUpNextItems.length > 0 && (
        <section
          aria-label={translate(resolvedLocale, 'podcasts.upNextTitle')}
          className="rounded-2xl border p-4 space-y-2.5 min-w-0 max-w-full overflow-hidden"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <ListOrdered className="w-4 h-4" style={{ color: 'var(--accent-text)' }} />
              <span>{translate(resolvedLocale, 'podcasts.upNextTitle')}</span>
              <span className="font-tabular" style={{ color: 'var(--text-muted)' }}>
                ({podcastUpNextItems.length})
              </span>
            </div>
            {clearQueue && (
              <button
                type="button"
                onClick={clearQueue}
                className="text-[11px] font-medium px-2 py-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                {translate(resolvedLocale, 'podcasts.upNextClear')}
              </button>
            )}
          </div>
          <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {podcastUpNextItems.map(({ item, show, chapter }, qIdx) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 py-2 text-xs min-w-0"
              >
                <button
                  type="button"
                  onClick={() => playQueueItem?.(item.id)}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer hover:opacity-85"
                >
                  <span
                    className="w-5 text-center font-tabular font-semibold shrink-0"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    {qIdx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium truncate">{chapter.title}</div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                      {show.title}
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-0.5 shrink-0">
                  {moveQueueItem && (
                    <>
                      <button
                        type="button"
                        disabled={qIdx === 0}
                        onClick={() => moveQueueItem(item.id, 'up')}
                        aria-label="上移"
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-30"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={qIdx === podcastUpNextItems.length - 1}
                        onClick={() => moveQueueItem(item.id, 'down')}
                        aria-label="下移"
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-30"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  {removeFromQueue && (
                    <button
                      type="button"
                      onClick={() => removeFromQueue(item.id)}
                      aria-label="移除"
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Podcast Shows List */}
      {filteredShows.length === 0 ? (
        <div className="echo-empty-state">
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
          >
            <Rss className="w-5 h-5" />
          </div>
          <div className="text-sm font-semibold">
            {podcastBooks.length === 0 ? '还没有订阅任何播客源' : '没有匹配的播客或单集'}
          </div>
          <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
            {podcastBooks.length === 0
              ? '点击上方「导入播客源」，粘贴任意 RSS 2.0 订阅链接或从精选中文播客一键订阅。'
              : '试试更换关键词，或清空当前筛选查看全部已订阅节目。'}
          </p>
          {podcastBooks.length > 0 && searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="echo-btn-secondary !h-8 !text-xs mt-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>清空筛选条件</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredShows.map((show) => {
            const isExpanded = expandedShowId === show.id;
            const isCurrentShow = activeBook?.id === show.id;
            const isConfirming = confirmRemoveId === show.id;
            return (
              <article
                key={show.id}
                className="rounded-2xl border overflow-hidden transition-colors"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: isCurrentShow ? 'var(--accent)' : 'var(--border-subtle)',
                }}
              >
                <div className="p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div className="shrink-0">
                      <BookCover
                        title={show.title}
                        author={show.author}
                        coverUrl={show.coverUrl}
                        palette={show.coverPalette}
                        size="sm"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm sm:text-base font-bold truncate">{show.title}</h3>
                        {(newEpCounts[show.id] ?? 0) > 0 && (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold text-white shrink-0"
                            style={{ backgroundColor: 'var(--brand-coral)' }}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-white" aria-hidden="true" />
                            <span>
                              {translate(resolvedLocale, 'podcasts.newEpisodesBadge', {
                                count: newEpCounts[show.id],
                              })}
                            </span>
                          </span>
                        )}
                        <span
                          className="text-[11px] px-2 py-0.5 rounded-full font-tabular shrink-0"
                          style={{
                            backgroundColor: 'var(--bg-elevated)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {show.chapters.length} 集
                        </span>
                        {show.sourceUrl && sourceHealthMap[show.sourceUrl.trim()] && (
                          <SourceHealthBadge
                            health={sourceHealthMap[show.sourceUrl.trim()]}
                            compact
                          />
                        )}
                      </div>
                      <p className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                        {show.author}
                      </p>
                      <p
                        className="text-xs line-clamp-2"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {show.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        playBook(show.id, {
                          chapterIndex: show.progress.chapterIndex,
                          autoPlay: true,
                          expandPlayer: false,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{isCurrentShow && isPlaying ? '正在播放' : '继续收听'}</span>
                    </button>
                    {show.sourceUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                            void navigator.clipboard.writeText(show.sourceUrl!).then(() => {
                              showToast(`已复制播客 RSS 链接：${show.title}`, 'success');
                            });
                          }
                        }}
                        title="复制 RSS 订阅链接"
                        aria-label={`复制 ${show.title} RSS 链接`}
                        className="p-2 rounded-xl border hover:bg-[var(--bg-elevated)] cursor-pointer"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {show.sourceUrl && (
                      <button
                        type="button"
                        onClick={() => void handleRefreshShow(show)}
                        disabled={refreshingId === show.id}
                        title="刷新单集列表"
                        aria-label={`刷新 ${show.title}`}
                        className="p-2 rounded-xl border hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-50"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${refreshingId === show.id ? 'animate-spin' : ''}`}
                        />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleFavorite(show.id)}
                      title={show.isFavorite ? '取消收藏' : '收藏节目'}
                      aria-label={show.isFavorite ? '取消收藏' : '收藏节目'}
                      className="p-2 rounded-xl border hover:bg-[var(--bg-elevated)] cursor-pointer"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        color: show.isFavorite ? 'var(--brand-coral)' : 'var(--text-secondary)',
                      }}
                    >
                      <Heart className={`w-3.5 h-3.5 ${show.isFavorite ? 'fill-current' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRequestRemove(show)}
                      title={isConfirming ? '再次点击确认取消订阅' : '取消订阅'}
                      aria-label={isConfirming ? '确认取消订阅' : '取消订阅'}
                      className="p-2 rounded-xl border hover:bg-[var(--bg-elevated)] cursor-pointer"
                      style={{
                        borderColor: isConfirming ? 'var(--brand-coral)' : 'var(--border-subtle)',
                        color: isConfirming ? 'var(--brand-coral)' : 'var(--text-secondary)',
                      }}
                    >
                      {isConfirming ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nextOpen = isExpanded ? null : show.id;
                        setExpandedShowId(nextOpen);
                        if (nextOpen) clearNewEpsForShow(show.id);
                      }}
                      aria-expanded={isExpanded}
                      aria-label={isExpanded ? '收起单集' : '展开单集'}
                      className="p-2 rounded-xl border hover:bg-[var(--bg-elevated)] cursor-pointer"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {isExpanded && (() => {
                  const q = searchQuery.trim().toLowerCase();
                  const showMatchesDirectly =
                    !q ||
                    show.title.toLowerCase().includes(q) ||
                    show.author.toLowerCase().includes(q) ||
                    show.description.toLowerCase().includes(q);
                  const indexedEps = show.chapters.map((ch, idx) => ({ ch, idx }));
                  const matchedEps =
                    q && !showMatchesDirectly
                      ? indexedEps.filter(({ ch }) => ch.title.toLowerCase().includes(q))
                      : indexedEps;
                  const completedSet = new Set(show.progress.completedChapters ?? []);
                  const unplayedOnly = Boolean(unplayedOnlyByShow[show.id]);
                  const filteredByPlayed = unplayedOnly
                    ? matchedEps.filter(({ idx }) => !completedSet.has(idx))
                    : matchedEps;
                  const isReversed = Boolean(episodeDescByShow[show.id]);
                  const orderedEps = isReversed
                    ? [...filteredByPlayed].reverse()
                    : filteredByPlayed;
                  const limit = episodeLimitByShow[show.id] ?? 40;
                  const visibleEps = orderedEps.slice(0, limit);

                  return (
                    <div
                      className="border-t"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-app)',
                      }}
                    >
                      {/* Per-Show Skip Intro / Outro Quick Presets & Custom Seconds */}
                      <div
                        className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 border-b text-[11px] min-w-0"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 72%, var(--bg-app))',
                        }}
                      >
                        <div className="inline-flex items-center gap-1 font-semibold shrink-0" style={{ color: 'var(--text-secondary)' }}>
                          <Scissors className="w-3 h-3" style={{ color: 'var(--accent-text)' }} />
                          <span>{translate(resolvedLocale, 'podcasts.skipIntroOutroTitle')}</span>
                        </div>
                        {(['intro', 'outro'] as const).map((edge) => {
                          const currentSec =
                            edge === 'intro' ? (show.skipIntroSec ?? 0) : (show.skipOutroSec ?? 0);
                          const applySkip = (sec: number) => {
                            const clamped = Math.max(0, Math.min(600, Math.round(sec)));
                            const nextIntro = edge === 'intro' ? clamped : (show.skipIntroSec ?? 0);
                            const nextOutro = edge === 'outro' ? clamped : (show.skipOutroSec ?? 0);
                            updateBookMeta(show.id, {
                              skipIntroSec: nextIntro,
                              skipOutroSec: nextOutro,
                            });
                            showToast(
                              translate(resolvedLocale, 'podcasts.skipSavedToast', {
                                title: show.title,
                                intro: nextIntro,
                                outro: nextOutro,
                              }),
                              'success'
                            );
                          };
                          return (
                            <div key={edge} className="inline-flex flex-wrap items-center gap-1 min-w-0">
                              <span style={{ color: 'var(--text-muted)' }}>
                                {translate(
                                  resolvedLocale,
                                  edge === 'intro'
                                    ? 'podcasts.skipIntroLabel'
                                    : 'podcasts.skipOutroLabel'
                                )}
                                :
                              </span>
                              {[0, 15, 30, 60].map((preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  aria-pressed={currentSec === preset}
                                  onClick={() => applySkip(preset)}
                                  className="px-1.5 py-0.5 rounded-md border font-tabular cursor-pointer transition-colors"
                                  style={
                                    currentSec === preset
                                      ? {
                                          backgroundColor: 'var(--accent)',
                                          borderColor: 'var(--accent)',
                                          color: '#fff',
                                        }
                                      : {
                                          backgroundColor: 'var(--bg-surface)',
                                          borderColor: 'var(--border-subtle)',
                                          color: 'var(--text-secondary)',
                                        }
                                  }
                                >
                                  {preset}s
                                </button>
                              ))}
                              <input
                                type="number"
                                min={0}
                                max={600}
                                step={5}
                                value={currentSec}
                                aria-label={translate(
                                  resolvedLocale,
                                  edge === 'intro'
                                    ? 'podcasts.skipIntroLabel'
                                    : 'podcasts.skipOutroLabel'
                                )}
                                placeholder={translate(resolvedLocale, 'podcasts.skipCustomPlaceholder')}
                                onChange={(e) => {
                                  const num = Number(e.target.value);
                                  if (Number.isFinite(num)) {
                                    updateBookMeta(show.id, {
                                      ...(edge === 'intro'
                                        ? { skipIntroSec: Math.max(0, Math.min(600, Math.round(num))) }
                                        : { skipOutroSec: Math.max(0, Math.min(600, Math.round(num))) }),
                                    });
                                  }
                                }}
                                className="w-14 px-1.5 py-0.5 rounded-md border font-tabular text-[11px] outline-none"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  borderColor: 'var(--border-subtle)',
                                  color: 'var(--text-primary)',
                                }}
                              />
                            </div>
                          );
                        })}
                      </div>

                      <div
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b text-[11px]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        <span>
                          {q && !showMatchesDirectly
                            ? `匹配 ${matchedEps.length} / ${show.chapters.length} 集`
                            : `共 ${show.chapters.length} 集`}
                          {completedSet.size > 0 ? ` · 已听 ${completedSet.size} 集` : ''}
                        </span>
                        <div className="inline-flex flex-wrap items-center gap-1.5">
                          {completedSet.size > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setUnplayedOnlyByShow((prev) => ({
                                  ...prev,
                                  [show.id]: !prev[show.id],
                                }))
                              }
                              aria-pressed={unplayedOnly}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                              style={{
                                borderColor: unplayedOnly
                                  ? 'var(--accent)'
                                  : 'var(--border-subtle)',
                                backgroundColor: unplayedOnly
                                  ? 'var(--accent-soft)'
                                  : 'transparent',
                                color: unplayedOnly
                                  ? 'var(--accent-text)'
                                  : 'var(--text-secondary)',
                              }}
                            >
                              <span>{translate(resolvedLocale, 'podcasts.unplayedOnly')}</span>
                            </button>
                          )}
                          {show.chapters.length > 0 && completedSet.size < show.chapters.length && (
                            <button
                              type="button"
                              onClick={() => {
                                markAllChaptersCompleted(show.id);
                                showToast(
                                  translate(resolvedLocale, 'podcasts.markedAllPlayed', {
                                    title: show.title,
                                    count: show.chapters.length,
                                  }),
                                  'success'
                                );
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                              style={{
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              <CheckCheck className="w-3 h-3" />
                              <span>{translate(resolvedLocale, 'podcasts.markAllPlayed')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setEpisodeDescByShow((prev) => ({
                                ...prev,
                                [show.id]: !prev[show.id],
                              }))
                            }
                            aria-pressed={isReversed}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                            style={{
                              borderColor: 'var(--border-subtle)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            <span>{isReversed ? '倒序' : '正序'}</span>
                          </button>
                        </div>
                      </div>
                      <div
                        className="divide-y max-h-[21.5rem] overflow-y-auto overscroll-contain"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        {visibleEps.length === 0 && unplayedOnly && (
                          <div
                            className="px-4 py-6 text-center text-xs space-y-2"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <p>{translate(resolvedLocale, 'podcasts.allEpisodesPlayedHint')}</p>
                            <button
                              type="button"
                              onClick={() =>
                                setUnplayedOnlyByShow((prev) => ({ ...prev, [show.id]: false }))
                              }
                              className="px-3 py-1 rounded-lg border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)]"
                              style={{
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--accent-text)',
                              }}
                            >
                              {translate(resolvedLocale, 'podcasts.showAllEpisodes')}
                            </button>
                          </div>
                        )}
                        {visibleEps.map(({ ch, idx }) => {
                          const isActiveEp = isCurrentShow && show.progress.chapterIndex === idx;
                          const isCompleted = completedSet.has(idx);
                          const isRemoteEp = Boolean(
                            ch.audioUrl && !ch.localBlobKey && !ch.localFilePath
                          );
                          const isCachedEp = Boolean(ch.cachedAudioKey);
                          const isCachingEp = cachingChapterKey === `${show.id}:${idx}`;
                          const noteKey = `${show.id}:${ch.id}`;
                          const isNoteOpen = expandedNotesKey === noteKey;
                          return (
                            <div
                              key={ch.id}
                              style={
                                isActiveEp ? { backgroundColor: 'var(--accent-soft)' } : undefined
                              }
                            >
                              <div className="w-full flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-[var(--bg-elevated)] transition-colors">
                                <button
                                  type="button"
                                  onClick={() =>
                                    playBook(show.id, {
                                      chapterIndex: idx,
                                      autoPlay: true,
                                      expandPlayer: false,
                                    })
                                  }
                                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  <span
                                    className="w-6 text-xs font-tabular shrink-0 text-center font-semibold"
                                    style={{
                                      color: isActiveEp ? 'var(--accent-text)' : 'var(--text-muted)',
                                    }}
                                  >
                                    {idx + 1}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span
                                        className="text-xs sm:text-sm font-medium truncate"
                                        style={{
                                          color: isActiveEp
                                            ? 'var(--accent-text)'
                                            : 'var(--text-primary)',
                                        }}
                                      >
                                        {ch.title}
                                      </span>
                                      {isCompleted && (
                                        <span
                                          className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
                                          style={{
                                            backgroundColor: 'var(--bg-elevated)',
                                            color: 'var(--text-muted)',
                                          }}
                                        >
                                          已听
                                        </span>
                                      )}
                                    </div>
                                    {ch.textContent && !isNoteOpen && (
                                      <div
                                        className="text-[11px] truncate mt-0.5"
                                        style={{ color: 'var(--text-muted)' }}
                                      >
                                        {ch.textContent}
                                      </div>
                                    )}
                                  </div>
                                </button>
                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  {ch.textContent && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedNotesKey(isNoteOpen ? null : noteKey)
                                      }
                                      aria-expanded={isNoteOpen}
                                      title={translate(
                                        resolvedLocale,
                                        isNoteOpen
                                          ? 'podcasts.shownotesHide'
                                          : 'podcasts.shownotesToggle'
                                      )}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium border hover:border-[var(--accent)] cursor-pointer transition-colors"
                                      style={{
                                        backgroundColor: isNoteOpen
                                          ? 'var(--accent-soft)'
                                          : 'var(--bg-surface)',
                                        borderColor: isNoteOpen
                                          ? 'var(--accent)'
                                          : 'var(--border-subtle)',
                                        color: isNoteOpen
                                          ? 'var(--accent-text)'
                                          : 'var(--text-secondary)',
                                      }}
                                    >
                                      <FileText className="w-3 h-3" />
                                      <span className="hidden sm:inline">
                                        {translate(
                                          resolvedLocale,
                                          isNoteOpen
                                            ? 'podcasts.shownotesHide'
                                            : 'podcasts.shownotesToggle'
                                        )}
                                      </span>
                                    </button>
                                  )}
                                  {isRemoteEp && (
                                    isCachedEp ? (
                                      <span
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold"
                                        style={{
                                          backgroundColor: 'var(--accent-soft)',
                                          color: 'var(--accent-text)',
                                        }}
                                      >
                                        <Check className="w-3 h-3" />
                                        <span>
                                          {translate(resolvedLocale, 'audiobooks.offlineCachedTag')}
                                        </span>
                                      </span>
                                    ) : cacheChapterAudio ? (
                                      <button
                                        type="button"
                                        disabled={isCachingEp}
                                        onClick={() => void cacheChapterAudio(show.id, idx)}
                                        title={translate(resolvedLocale, 'audiobooks.offlineCacheBtn')}
                                        aria-label={translate(
                                          resolvedLocale,
                                          isCachingEp
                                            ? 'audiobooks.offlineCachingBtn'
                                            : 'audiobooks.offlineCacheBtn'
                                        )}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium border hover:border-[var(--accent)] cursor-pointer disabled:opacity-60 transition-colors"
                                        style={{
                                          backgroundColor: 'var(--bg-surface)',
                                          borderColor: 'var(--border-subtle)',
                                          color: 'var(--text-secondary)',
                                        }}
                                      >
                                        {isCachingEp ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <Download className="w-3 h-3" />
                                        )}
                                        <span>
                                          {translate(
                                            resolvedLocale,
                                            isCachingEp
                                              ? 'audiobooks.offlineCachingBtn'
                                              : 'audiobooks.offlineCacheBtn'
                                          )}
                                        </span>
                                      </button>
                                    ) : null
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => toggleChapterCompleted(show.id, idx)}
                                    title={translate(
                                      resolvedLocale,
                                      isCompleted ? 'podcasts.markEpUnplayed' : 'podcasts.markEpPlayed'
                                    )}
                                    aria-label={translate(
                                      resolvedLocale,
                                      isCompleted ? 'podcasts.markEpUnplayed' : 'podcasts.markEpPlayed'
                                    )}
                                    aria-pressed={isCompleted}
                                    className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                                    style={{
                                      color: isCompleted ? 'var(--accent-text)' : 'var(--text-muted)',
                                    }}
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  {(isCachedEp || Boolean(ch.localBlobKey)) && (
                                    <button
                                      type="button"
                                      disabled={transcribingKey === noteKey}
                                      onClick={() => void handleTranscribeEpisode(show, ch)}
                                      title={translate(
                                        resolvedLocale,
                                        transcribingKey === noteKey
                                          ? 'podcasts.transcribingBtn'
                                          : 'podcasts.transcribeBtn'
                                      )}
                                      aria-label={translate(
                                        resolvedLocale,
                                        transcribingKey === noteKey
                                          ? 'podcasts.transcribingBtn'
                                          : 'podcasts.transcribeBtn'
                                      )}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium border hover:border-[var(--accent)] cursor-pointer disabled:opacity-60 transition-colors"
                                      style={{
                                        backgroundColor: transcriptByKey[noteKey]
                                          ? 'var(--accent-soft)'
                                          : 'var(--bg-surface)',
                                        borderColor: transcriptByKey[noteKey]
                                          ? 'var(--accent)'
                                          : 'var(--border-subtle)',
                                        color: transcriptByKey[noteKey]
                                          ? 'var(--accent-text)'
                                          : 'var(--text-secondary)',
                                      }}
                                    >
                                      {transcribingKey === noteKey ? (
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                      ) : (
                                        <Captions className="w-3 h-3" />
                                      )}
                                      <span className="hidden sm:inline">
                                        {translate(
                                          resolvedLocale,
                                          transcribingKey === noteKey
                                            ? 'podcasts.transcribingBtn'
                                            : 'podcasts.transcribeBtn'
                                        )}
                                      </span>
                                    </button>
                                  )}
                                  {isActiveEp ? (
                                    <PodcastTimestampNoteButton
                                      showTitle={show.title}
                                      chapterTitle={ch.title}
                                      fallbackSec={show.progress.positionSec ?? 0}
                                      label={translate(resolvedLocale, 'podcasts.quickNoteBtn')}
                                      onSave={handleSaveTimestampNote}
                                    />
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleSaveTimestampNote(
                                          show.progress.chapterIndex === idx
                                            ? (show.progress.positionSec ?? 0)
                                            : 0,
                                          show.title,
                                          ch.title
                                        )
                                      }
                                      title={translate(resolvedLocale, 'podcasts.quickNoteBtn')}
                                      aria-label={translate(resolvedLocale, 'podcasts.quickNoteBtn')}
                                      className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                                      style={{ color: 'var(--text-muted)' }}
                                    >
                                      <BookmarkPlus className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      playNextInQueue(show.id, idx);
                                      showToast(
                                        translate(resolvedLocale, 'podcasts.queuedNext', {
                                          title: ch.title,
                                        }),
                                        'success'
                                      );
                                    }}
                                    title={translate(resolvedLocale, 'podcasts.playNext')}
                                    aria-label={translate(resolvedLocale, 'podcasts.playNext')}
                                    className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                                    style={{ color: 'var(--text-muted)' }}
                                  >
                                    <ListPlus className="w-3.5 h-3.5" />
                                  </button>
                                  <span
                                    className="text-xs font-tabular"
                                    style={{ color: 'var(--text-muted)' }}
                                  >
                                    {ch.durationSec ? formatTime(ch.durationSec) : '--:--'}
                                  </span>
                                </div>
                              </div>
                              {isNoteOpen && (ch.textContent || transcriptByKey[noteKey]) && (
                                <div
                                  className="px-4 pb-3 pl-13 text-xs leading-relaxed whitespace-pre-wrap break-words border-t space-y-2.5"
                                  style={{
                                    borderColor: 'var(--border-subtle)',
                                    color: 'var(--text-secondary)',
                                    backgroundColor: 'var(--bg-surface)',
                                  }}
                                >
                                  {ch.textContent && (
                                    <div className="pt-2.5">
                                      {parseShownotesSegments(ch.textContent).map((seg, segIdx) =>
                                        seg.type === 'timestamp' && typeof seg.seconds === 'number' ? (
                                          <button
                                            key={`${seg.value}-${segIdx}`}
                                            type="button"
                                            onClick={() =>
                                              handleJumpTimestamp(
                                                show.id,
                                                idx,
                                                seg.seconds!,
                                                seg.value
                                              )
                                            }
                                            className="inline px-1 py-0.25 mx-0.5 rounded font-mono text-[11px] font-semibold cursor-pointer hover:opacity-85 transition-opacity"
                                            style={{
                                              backgroundColor: 'var(--accent-soft)',
                                              color: 'var(--accent-text)',
                                            }}
                                          >
                                            {seg.value}
                                          </button>
                                        ) : (
                                          <span key={`txt-${segIdx}`}>{seg.value}</span>
                                        )
                                      )}
                                    </div>
                                  )}
                                  {transcriptByKey[noteKey] && (
                                    <div
                                      className="rounded-xl border p-3 space-y-1.5"
                                      style={{
                                        borderColor: 'var(--border-subtle)',
                                        backgroundColor: 'var(--bg-app)',
                                      }}
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span
                                          className="text-[11px] font-semibold"
                                          style={{ color: 'var(--accent-text)' }}
                                        >
                                          {translate(resolvedLocale, 'podcasts.transcriptLabel')}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (
                                              typeof navigator !== 'undefined' &&
                                              navigator.clipboard?.writeText
                                            ) {
                                              void navigator.clipboard
                                                .writeText(transcriptByKey[noteKey])
                                                .then(() => {
                                                  showToast(
                                                    translate(
                                                      resolvedLocale,
                                                      'podcasts.copyTranscript'
                                                    ),
                                                    'success'
                                                  );
                                                });
                                            }
                                          }}
                                          className="inline-flex items-center gap-1 text-[10px] font-medium cursor-pointer hover:opacity-80"
                                          style={{ color: 'var(--text-secondary)' }}
                                        >
                                          <Copy className="w-3 h-3" />
                                          <span>
                                            {translate(resolvedLocale, 'podcasts.copyTranscript')}
                                          </span>
                                        </button>
                                      </div>
                                      <div className="text-xs leading-relaxed">
                                        {transcriptByKey[noteKey]}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      {orderedEps.length > visibleEps.length && (
                        <div
                          className="relative z-10 flex flex-wrap items-center justify-center gap-2 px-4 py-2.5 border-t text-xs"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'color-mix(in srgb, var(--bg-surface) 96%, transparent)',
                            boxShadow: '0 -8px 16px -10px rgba(0, 0, 0, 0.16)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setEpisodeLimitByShow((prev) => ({
                                ...prev,
                                [show.id]: (prev[show.id] ?? 40) + 40,
                              }))
                            }
                            className="px-3 py-1 rounded-lg border hover:bg-[var(--bg-elevated)] cursor-pointer font-medium"
                            style={{
                              borderColor: 'var(--border-subtle)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            加载更多（剩余 {orderedEps.length - visibleEps.length} 集）
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setEpisodeLimitByShow((prev) => ({
                                ...prev,
                                [show.id]: orderedEps.length,
                              }))
                            }
                            className="px-3 py-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                            style={{ color: 'var(--accent-text)' }}
                          >
                            显示全部
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </article>
            );
          })}
        </div>
      )}
      </>
      )}
    </div>
  );
};
