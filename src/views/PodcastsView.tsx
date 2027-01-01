import { bi } from '../i18n/bilingual';
import { triggerHaptic } from '../utils/haptics';
import {
  Activity,
  BookmarkPlus,
  Captions,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Heart,
  Inbox,
  ListPlus,
  Loader2,
  Moon,
  MoreHorizontal,
  Play,
  Plus,
  RefreshCw,
  Rss,
  Scissors,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type React from 'react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { BookCover } from '../components/BookCover';
import { SourceHealthBadge } from '../components/SourceHealthBadge';
import { useEchoShelf } from '../context/EchoShelfContext';
import { usePlaybackProgress } from '../context/PlaybackProgressContext';
import { useModalEscape } from '../hooks/useModalEscape';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { buildPodcastInbox, parseShownotesSegments } from '../sources/podcastHelpers';
import type { PodcastSearchResult } from '../sources/podcastSearch';
import {
  loadPodcastNewEpisodeCounts,
  markSilentPodcastRefreshRan,
  savePodcastNewEpisodeCounts,
  shouldRunSilentPodcastRefresh,
} from '../sources/podcastUpdateTracker';
import { getAudioBlob } from '../storage/mediaDb';
import type { Book, BookChapter } from '../types/book';
import { copyTextToClipboard, exportTextFile } from '../utils/exportHelper';
import { formatTime } from '../utils/format';
import type { SourceHealthResult } from '../utils/sourceHealth';

const PodcastImportPanel = lazy(() =>
  import('../components/podcasts/PodcastImportPanel').then((m) => ({
    default: m.PodcastImportPanel,
  }))
);
const PodcastUpNextPanel = lazy(() =>
  import('../components/podcasts/PodcastUpNextPanel').then((m) => ({
    default: m.PodcastUpNextPanel,
  }))
);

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
    updateSettings,
    resolvedLocale,
    t,
    cachingChapterKey = null,
    cacheChapterAudio,
    uncacheChapterAudio,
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

  const [showImportPanel, setShowImportPanel] = useState(false);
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
    showToast(t('podcasts.quickNoteSaved', { time: label }), 'success');
  };

  const handleTranscribeEpisode = async (show: Book, ch: BookChapter) => {
    const noteKey = `${show.id}:${ch.id}`;
    if (transcribingKey) return;
    if (!settings.aiConfig?.baseUrl?.trim()) {
      showToast(t('podcasts.transcribeNeedApi'), 'warning');
      return;
    }
    const blobKey = ch.cachedAudioKey || ch.localBlobKey;
    if (!blobKey) {
      showToast(t('podcasts.transcribeNoAudio'), 'info');
      return;
    }
    setTranscribingKey(noteKey);
    try {
      const blob = await getAudioBlob(blobKey);
      if (!blob) {
        showToast(t('podcasts.transcribeNoAudio'), 'warning');
        return;
      }
      const { transcribeAudioWithAi } = await import('../ai/customAiApi');
      const text = await transcribeAudioWithAi(settings.aiConfig, blob, `${ch.id}.mp3`);
      setTranscriptByKey((prev) => ({ ...prev, [noteKey]: text.trim() }));
      setExpandedNotesKey(noteKey);
      showToast(t('podcasts.transcribeDone', { title: ch.title }), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('podcasts.transcribeNeedApi'), 'error');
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
  const [episodeFilterByShow, setEpisodeFilterByShow] = useState<
    Record<string, 'all' | 'unplayed' | 'played'>
  >({});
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
        const { fetchAndParseRssBooks } = await import('../sources/rssParser');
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
          showToast(t('podcasts.autoRefreshedToast', { count: totalAdded }), 'info');
        }
      })();
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [podcastBooks, showToast, t, updateBookChapters]);

  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [showHeaderMoreMenu, setShowHeaderMoreMenu] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement | null>(null);
  const [importTab, setImportTab] = useState<'search' | 'curated' | 'rss'>('search');
  const [openSkipShowId, setOpenSkipShowId] = useState<string | null>(null);
  const [openEpMenuKey, setOpenEpMenuKey] = useState<string | null>(null);
  const confirmTimerRef = useRef<number | null>(null);
  const seekTimerRef = useRef<number | null>(null);
  const opmlInputRef = useRef<HTMLInputElement | null>(null);
  const importPanelModalRef = useRef<HTMLDivElement | null>(null);
  const [importingOpml, setImportingOpml] = useState(false);
  const [batchShowId, setBatchShowId] = useState<string | null>(null);
  const [selectedEpisodeIdxSet, setSelectedEpisodeIdxSet] = useState<Set<number>>(() => new Set());
  const [batchWorking, setBatchWorking] = useState(false);

  const toggleBatchMode = (showId: string) => {
    setBatchShowId((prev) => (prev === showId ? null : showId));
    setSelectedEpisodeIdxSet(new Set());
  };

  const toggleBatchEpisode = (idx: number) => {
    setSelectedEpisodeIdxSet((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleBatchMarkPlayed = (showId: string, completedSet: Set<number>) => {
    const targets = Array.from(selectedEpisodeIdxSet).filter((idx) => !completedSet.has(idx));
    if (targets.length === 0) {
      showToast(bi('所选单集均已标记为已播', 'Selected episodes are already played'), 'info');
      return;
    }
    triggerHaptic('medium');
    for (const idx of targets) {
      toggleChapterCompleted(showId, idx);
    }
    showToast(
      bi(`已批量标记 ${targets.length} 集为已播`, `Marked ${targets.length} episodes as played`),
      'success'
    );
    setSelectedEpisodeIdxSet(new Set());
    setBatchShowId(null);
  };

  const handleBatchEnqueueNext = (showId: string) => {
    const targets = Array.from(selectedEpisodeIdxSet).sort((a, b) => b - a);
    if (targets.length === 0) return;
    triggerHaptic('medium');
    for (const idx of targets) {
      playNextInQueue(showId, idx);
    }
    showToast(
      bi(`已将 ${targets.length} 集加入稍后播放`, `Added ${targets.length} episodes to Up Next`),
      'success'
    );
    setSelectedEpisodeIdxSet(new Set());
    setBatchShowId(null);
  };

  const handleBatchCache = async (show: (typeof podcastBooks)[number]) => {
    if (batchWorking) return;
    const targets = Array.from(selectedEpisodeIdxSet)
      .sort((a, b) => a - b)
      .filter((idx) => {
        const ch = show.chapters[idx];
        return Boolean(ch && ch.audioUrl && !ch.localBlobKey && !ch.localFilePath && !ch.cachedAudioKey);
      });
    if (targets.length === 0) {
      showToast(bi('所选单集均已缓存或为本地音频', 'Selected episodes are already cached or local'), 'info');
      return;
    }
    setBatchWorking(true);
    let okCount = 0;
    try {
      for (const idx of targets) {
        const ok = await cacheChapterAudio(show.id, idx);
        if (ok) okCount += 1;
      }
      showToast(
        bi(`已离线缓存 ${okCount}/${targets.length} 集`, `Cached ${okCount}/${targets.length} episodes offline`),
        okCount > 0 ? 'success' : 'warning'
      );
    } finally {
      setBatchWorking(false);
      setSelectedEpisodeIdxSet(new Set());
      setBatchShowId(null);
    }
  };

  const handleBatchClearCache = async (show: (typeof podcastBooks)[number]) => {
    if (!uncacheChapterAudio || batchWorking) return;
    const targets = Array.from(selectedEpisodeIdxSet)
      .sort((a, b) => a - b)
      .filter((idx) => Boolean(show.chapters[idx]?.cachedAudioKey));
    if (targets.length === 0) {
      showToast(bi('所选单集中没有离线缓存', 'No cached episodes selected'), 'info');
      return;
    }
    setBatchWorking(true);
    try {
      for (const idx of targets) {
        await uncacheChapterAudio(show.id, idx);
      }
      showToast(
        bi(`已清理 ${targets.length} 集离线缓存`, `Cleared cache for ${targets.length} episodes`),
        'success'
      );
    } finally {
      setBatchWorking(false);
      setSelectedEpisodeIdxSet(new Set());
      setBatchShowId(null);
    }
  };

  useModalEscape(showHeaderMoreMenu, () => setShowHeaderMoreMenu(false));
  useModalEscape(showImportPanel, () => setShowImportPanel(false));
  useModalFocusTrap(showImportPanel, importPanelModalRef);

  useEffect(() => {
    if (!showHeaderMoreMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setShowHeaderMoreMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showHeaderMoreMenu]);

  const subscribedFeedUrlSet = useMemo(
    () =>
      new Set(
        podcastBooks
          .map((b) => b.sourceUrl?.trim().replace(/\/+$/, '').toLowerCase())
          .filter((u): u is string => Boolean(u))
      ),
    [podcastBooks]
  );

  const duplicatePodcastShow = useMemo(() => {
    const normalized = feedUrl.trim().replace(/\/+$/, '').toLowerCase();
    if (!normalized) return null;
    return (
      podcastBooks.find(
        (b) => b.sourceUrl?.trim().replace(/\/+$/, '').toLowerCase() === normalized
      ) ?? null
    );
  }, [feedUrl, podcastBooks]);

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
      const { searchPodcastsByName } = await import('../sources/podcastSearch');
      const results = await searchPodcastsByName(q, { limit: 8 });
      setDirectoryResults(results);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('podcasts.searchFailed');
      setImportError(msg);
      setDirectoryResults([]);
    } finally {
      setDirectorySearching(false);
    }
  };

  const handleJumpTimestamp = (
    showId: string,
    chapterIndex: number,
    seconds: number,
    label: string
  ) => {
    playBook(showId, {
      chapterIndex,
      autoPlay: true,
      expandPlayer: false,
    });
    const isSame = activeBook?.id === showId && activeBook.progress.chapterIndex === chapterIndex;
    if (seekTimerRef.current !== null) {
      window.clearTimeout(seekTimerRef.current);
    }
    seekTimerRef.current = window.setTimeout(
      () => {
        seekAudio(seconds);
        seekTimerRef.current = null;
      },
      isSame ? 40 : 280
    );
    showToast(t('podcasts.jumpTimestampToast', { time: label }), 'success');
  };

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current !== null) {
        window.clearTimeout(confirmTimerRef.current);
      }
      if (seekTimerRef.current !== null) {
        window.clearTimeout(seekTimerRef.current);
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
      setImportError(t('podcasts.enterUrlOrXmlError'));
      return;
    }

    setImporting(true);
    try {
      const { fetchAndParseRssBooks, parseRssXmlToBook } = await import('../sources/rssParser');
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
          ? t('podcasts.subscribedMultiToast', { count: imported.length })
          : t('podcasts.subscribedSingleToast', {
              title: imported[0].title,
              count: imported[0].chapters.length,
            }),
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('podcasts.importRssFailed');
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
        showToast(t('podcasts.clipboardEmptyToast'), 'info');
        return;
      }
      setFeedUrl(clip);
      if (importError) setImportError(null);
      showToast(t('podcasts.pastedFeedUrlToast'), 'info');
    } catch {
      showToast(t('podcasts.pasteManuallyToast'), 'info');
    }
  };

  const handleQuickSubscribePreset = async (url: string, name: string) => {
    setImportError(null);
    setImporting(true);
    setActivePresetUrl(url);
    try {
      const { fetchAndParseRssBooks } = await import('../sources/rssParser');
      const imported = await fetchAndParseRssBooks(url);
      for (const b of imported) {
        addBook(b);
      }
      if (imported[0]) {
        setExpandedShowId(imported[0].id);
      }
      setShowImportPanel(false);
      showToast(
        t('podcasts.subscribedPresetToast', { title: imported[0]?.title || name }),
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('podcasts.subscribePresetFailed', { name });
      setImportError(msg);
      showToast(msg, 'error');
    } finally {
      setImporting(false);
      setActivePresetUrl(null);
    }
  };

  const handleRefreshShow = async (show: Book) => {
    if (!show.sourceUrl) {
      showToast(t('podcasts.localXmlNoRefreshToast'), 'info');
      return;
    }
    setRefreshingId(show.id);
    try {
      const { fetchAndParseRssBooks } = await import('../sources/rssParser');
      const freshList = await fetchAndParseRssBooks(show.sourceUrl);
      const fresh = freshList[0];
      if (fresh && fresh.chapters.length > 0) {
        updateBookChapters(show.id, () => fresh.chapters);
        showToast(
          t('podcasts.refreshedShowToast', { title: show.title, count: fresh.chapters.length }),
          'success'
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t('podcasts.refreshShowFailed', { title: show.title }),
        'error'
      );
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
      const { probeSourcesBatch } = await import('../utils/sourceHealth');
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
      showToast(t('podcasts.noRefreshableShowsToast'), 'info');
      return;
    }
    setRefreshingAll(true);
    let updatedCount = 0;
    try {
      const { fetchAndParseRssBooks } = await import('../sources/rssParser');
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
          ? t('podcasts.refreshAllPartialToast', { updated: updatedCount, failed: failedCount })
          : t('podcasts.refreshAllSuccessToast', { updated: updatedCount }),
        failedCount > 0 ? 'warning' : 'success'
      );
    } finally {
      setRefreshingAll(false);
    }
  };

  const handleExportOpml = async () => {
    const { exportPodcastsToOpml } = await import('../sources/opmlParser');
    const opml = exportPodcastsToOpml(podcastBooks);
    const result = await exportTextFile(
      'echoshelf-podcasts.opml',
      opml,
      'application/xml;charset=utf-8'
    );
    if (result === 'cancelled') return;
    const count = podcastBooks.filter((b) => Boolean(b.sourceUrl?.trim())).length;
    showToast(t('podcasts.exportedOpmlToast', { count }), 'success');
  };

  const handleImportOpmlFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    setImportingOpml(true);
    try {
      const text = await file.text();
      const { parseOpmlFeeds } = await import('../sources/opmlParser');
      const feeds = parseOpmlFeeds(text);
      if (feeds.length === 0) {
        setImportError(t('podcasts.opmlNoFeedsError'));
        return;
      }
      const existingUrls = new Set(
        podcastBooks.map((b) => b.sourceUrl?.trim()).filter((u): u is string => Boolean(u))
      );
      const pending = feeds.filter((f) => !existingUrls.has(f.xmlUrl));
      const skipped = feeds.length - pending.length;
      if (pending.length === 0) {
        showToast(t('podcasts.opmlAllSubscribedToast', { count: feeds.length }), 'info');
        return;
      }
      const { fetchAndParseRssBooks } = await import('../sources/rssParser');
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
      const skippedPart = skipped > 0 ? t('podcasts.opmlSkippedPart', { count: skipped }) : '';
      const failedPart = failedCount > 0 ? t('podcasts.opmlFailedPart', { count: failedCount }) : '';
      showToast(
        t('podcasts.opmlImportDoneToast', {
          added: addedCount,
          skippedPart,
          failedPart,
        }),
        failedCount > 0 ? 'warning' : 'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('podcasts.opmlParseFailed');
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
      triggerHaptic('warning');
      void removeBook(show.id);
      return;
    }
    if (confirmTimerRef.current !== null) {
      window.clearTimeout(confirmTimerRef.current);
    }
    setConfirmRemoveId(show.id);
    showToast(t('podcasts.unsubscribeConfirmToast', { title: show.title }), 'info');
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
            <h2 className="font-serif-editorial echo-page-title">{t('podcasts.title')}</h2>
          </div>
          <p className="echo-page-desc">{t('podcasts.subtitle')}</p>
        </div>

        <div className="relative flex flex-wrap items-center gap-2 max-w-full">
          <input
            ref={opmlInputRef}
            type="file"
            accept=".opml,.xml,text/xml,application/xml"
            className="hidden"
            onChange={(e) => void handleImportOpmlFile(e)}
          />
          {podcastBooks.length > 0 && (
            <button
              type="button"
              onClick={() => void handleRefreshAll()}
              disabled={refreshingAll}
              className="echo-btn-secondary"
            >
              <RefreshCw className={`w-4 h-4 ${refreshingAll ? 'animate-spin' : ''}`} />
              <span>{t('podcasts.refreshAll')}</span>
            </button>
          )}
          <div ref={headerMenuRef} className="relative">
            <button
              type="button"
              aria-expanded={showHeaderMoreMenu}
              aria-haspopup="menu"
              onClick={() => setShowHeaderMoreMenu((v) => !v)}
              className="echo-btn-secondary"
              style={
                showHeaderMoreMenu || sleepTimer.type === 'end-of-chapter'
                  ? {
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'color-mix(in srgb, var(--accent) 40%, transparent)',
                      color: 'var(--accent-text)',
                    }
                  : undefined
              }
            >
              <MoreHorizontal className="w-4 h-4" />
              <span>{t('podcasts.moreActions')}</span>
            </button>
            {showHeaderMoreMenu && (
              <div
                role="menu"
                aria-label={t('podcasts.moreActions')}
                className="absolute right-0 top-full mt-2 w-52 rounded-2xl border p-1.5 shadow-xl z-40 space-y-0.5 text-xs"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {podcastBooks.some((b) => Boolean(b.sourceUrl)) && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowHeaderMoreMenu(false);
                      void handleCheckPodcastSources(
                        podcastBooks.map((b) => b.sourceUrl ?? '').filter(Boolean)
                      );
                    }}
                    disabled={isProbingSources}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer text-left disabled:opacity-50"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {isProbingSources ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <Activity className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {isProbingSources
                        ? t('podcasts.checkingSources')
                        : t('podcasts.checkConnectivity')}
                    </span>
                  </button>
                )}
                {podcastBooks.length > 0 && (
                  <button
                    type="button"
                    aria-pressed={sleepTimer.type === 'end-of-chapter'}
                    onClick={() => {
                      setShowHeaderMoreMenu(false);
                      if (sleepTimer.type === 'end-of-chapter') {
                        setSleepTimer({ type: 'off' });
                      } else {
                        setSleepTimer({ type: 'end-of-chapter' });
                        showToast(t('podcasts.sleepEndOfEpisodeToast'), 'info');
                      }
                    }}
                    title={t('podcasts.sleepFadeHint')}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer text-left"
                    style={{
                      color:
                        sleepTimer.type === 'end-of-chapter'
                          ? 'var(--accent-text)'
                          : 'var(--text-primary)',
                      backgroundColor:
                        sleepTimer.type === 'end-of-chapter' ? 'var(--accent-soft)' : undefined,
                    }}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Moon className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('podcasts.sleepEndOfEpisode')}</span>
                    </span>
                    {sleepTimer.type === 'end-of-chapter' && <Check className="w-3.5 h-3.5" />}
                  </button>
                )}
                {podcastBooks.some((b) => Boolean(b.sourceUrl)) && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowHeaderMoreMenu(false);
                      handleExportOpml();
                    }}
                    title={t('podcasts.exportOpmlTitle')}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer text-left"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('podcasts.exportOpml')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowHeaderMoreMenu(false);
                    opmlInputRef.current?.click();
                  }}
                  disabled={importingOpml}
                  title="OPML 2.0"
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer text-left disabled:opacity-50"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {importingOpml ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {importingOpml ? t('podcasts.importingOpml') : t('podcasts.importOpml')}
                  </span>
                </button>
                <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
                <button
                  type="button"
                  aria-pressed={Boolean(settings.podcastAutoCacheNext)}
                  onClick={() => {
                    const next = !settings.podcastAutoCacheNext;
                    updateSettings({ podcastAutoCacheNext: next });
                    showToast(
                      next
                        ? bi('已开启：播放时自动离线缓存下一集', 'Enabled: auto-cache next episode')
                        : bi('已关闭自动缓存下一集', 'Disabled auto-cache next episode'),
                      'info'
                    );
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer text-left"
                  style={{
                    color: settings.podcastAutoCacheNext ? 'var(--accent-text)' : 'var(--text-primary)',
                    backgroundColor: settings.podcastAutoCacheNext ? 'var(--accent-soft)' : undefined,
                  }}
                >
                  <span className="inline-flex items-center gap-2">
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>{bi('自动缓存下一集', 'Auto-cache next')}</span>
                  </span>
                  {settings.podcastAutoCacheNext && <Check className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  aria-pressed={Boolean(settings.podcastAutoCleanPlayed)}
                  onClick={() => {
                    const next = !settings.podcastAutoCleanPlayed;
                    updateSettings({ podcastAutoCleanPlayed: next });
                    showToast(
                      next
                        ? bi('已开启：播完自动清理离线缓存', 'Enabled: auto-clean played cache')
                        : bi('已关闭播完自动清理缓存', 'Disabled auto-clean played cache'),
                      'info'
                    );
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer text-left"
                  style={{
                    color: settings.podcastAutoCleanPlayed ? 'var(--accent-text)' : 'var(--text-primary)',
                    backgroundColor: settings.podcastAutoCleanPlayed ? 'var(--accent-soft)' : undefined,
                  }}
                >
                  <span className="inline-flex items-center gap-2">
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{bi('播完自动清缓存', 'Auto-clean played')}</span>
                  </span>
                  {settings.podcastAutoCleanPlayed && <Check className="w-3.5 h-3.5" />}
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setShowImportPanel((v) => !v);
              setImportError(null);
            }}
            className="echo-btn-primary"
          >
            <Plus className="w-4 h-4" />
            <span>{t('podcasts.importSourceBtn')}</span>
          </button>
        </div>
      </header>

      {/* Lazy-loaded Import Podcast RSS Source Modal (Search -> Curated -> RSS / XML / OPML) */}
      {showImportPanel && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('podcasts.importSourceBtn')}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowImportPanel(false)}
        >
          <div
            ref={importPanelModalRef}
            className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <Suspense fallback={null}>
              <PodcastImportPanel
                t={t}
                showToast={showToast}
                importTab={importTab}
                onChangeImportTab={setImportTab}
                onClose={() => setShowImportPanel(false)}
                importError={importError}
                onClearImportError={() => setImportError(null)}
                importing={importing}
                importingOpml={importingOpml}
                directoryQuery={directoryQuery}
                onChangeDirectoryQuery={setDirectoryQuery}
                directorySearching={directorySearching}
                directorySearched={directorySearched}
                directoryResults={directoryResults}
                onClearDirectory={() => {
                  setDirectoryQuery('');
                  setDirectoryResults([]);
                  setDirectorySearched(false);
                }}
                onSearchDirectory={(e) => void handleSearchDirectory(e)}
                subscribedFeedUrlSet={subscribedFeedUrlSet}
                activePresetUrl={activePresetUrl}
                onQuickSubscribePreset={(url, name) => void handleQuickSubscribePreset(url, name)}
                isProbingSources={isProbingSources}
                sourceHealthMap={sourceHealthMap}
                onCheckPodcastSources={(urls) => void handleCheckPodcastSources(urls)}
                feedUrl={feedUrl}
                onChangeFeedUrl={setFeedUrl}
                onPasteFeedUrl={() => void handlePasteFeedUrl()}
                duplicatePodcastShow={duplicatePodcastShow}
                xmlPayload={xmlPayload}
                onChangeXmlPayload={setXmlPayload}
                onImportRss={(e) => void handleImportRss(e)}
                onTriggerOpmlPicker={() => opmlInputRef.current?.click()}
              />
            </Suspense>
          </div>
        </div>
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
                <span>{t('podcasts.viewShows')}</span>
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
                <span>{t('podcasts.viewInbox')}</span>
              </button>
            </div>
            {viewMode === 'shows' ? (
              <div
                className="text-xs font-medium font-tabular"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t('podcasts.subscribedCountLabel', { count: podcastBooks.length })}
              </div>
            ) : (
              <button
                type="button"
                aria-pressed={inboxUnplayedOnly}
                onClick={() => {
                  triggerHaptic('selection');
                  setInboxUnplayedOnly((v) => !v);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-medium cursor-pointer transition-colors"
                style={{
                  borderColor: inboxUnplayedOnly ? 'var(--accent)' : 'var(--border-subtle)',
                  backgroundColor: inboxUnplayedOnly ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  color: inboxUnplayedOnly ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                <span>{t('podcasts.unplayedOnly')}</span>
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
              placeholder={t('podcasts.filterPlaceholder')}
              aria-label={t('podcasts.filterAria')}
              className="bg-transparent text-xs outline-none w-full"
              style={{ color: 'var(--text-primary)' }}
            />
            {searchQuery && (
              <button
                type="button"
                aria-label={t('podcasts.clearSearchAria')}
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
              {t('podcasts.inboxEmpty')}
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
            {inboxItems.map((item) => {
              const show = podcastBookById.get(item.bookId);
              const ch = show?.chapters[item.chapterIndex];
              const isRemoteEp = Boolean(ch?.audioUrl && !ch.localBlobKey && !ch.localFilePath);
              const isCachedEp = Boolean(ch?.cachedAudioKey);
              const isCachingEp = cachingChapterKey === `${item.bookId}:${item.chapterIndex}`;
              const noteKey = `inbox:${item.key}`;
              const isNoteOpen = expandedNotesKey === noteKey;
              return (
                <div
                  key={item.key}
                  style={item.isCurrent ? { backgroundColor: 'var(--accent-soft)' } : undefined}
                >
                  <div className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-elevated)] transition-colors">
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
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="text-xs sm:text-sm font-semibold truncate"
                            style={{
                              color: item.isCurrent ? 'var(--accent-text)' : 'var(--text-primary)',
                            }}
                          >
                            {item.episodeTitle}
                          </span>
                          {isRemoteEp && isCachedEp && (
                            <span
                              className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0 font-medium"
                              style={{
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--accent-text)',
                              }}
                            >
                              {t('audiobooks.offlineCachedTag')}
                            </span>
                          )}
                        </div>
                        <div
                          className="text-[11px] truncate mt-0.5"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {item.showTitle} · {item.author}
                        </div>
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      {ch?.textContent && (
                        <button
                          type="button"
                          onClick={() => setExpandedNotesKey(isNoteOpen ? null : noteKey)}
                          aria-expanded={isNoteOpen}
                          title={isNoteOpen ? t('podcasts.shownotesHide') : t('podcasts.shownotesToggle')}
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                          style={{ color: isNoteOpen ? 'var(--accent-text)' : 'var(--text-muted)' }}
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isRemoteEp && !isCachedEp && cacheChapterAudio && (
                        <button
                          type="button"
                          disabled={isCachingEp}
                          onClick={() => {
                            triggerHaptic('light');
                            void cacheChapterAudio(item.bookId, item.chapterIndex).then((ok) => {
                              if (ok) triggerHaptic('success');
                            });
                          }}
                          title={t('audiobooks.offlineCacheBtn')}
                          aria-label={t('audiobooks.offlineCacheBtn')}
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer disabled:opacity-60 transition-colors"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {isCachingEp ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      {isRemoteEp && isCachedEp && uncacheChapterAudio && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            void uncacheChapterAudio(item.bookId, item.chapterIndex);
                          }}
                          title={bi('移除离线缓存', 'Remove offline cache')}
                          aria-label={bi('移除离线缓存', 'Remove offline cache')}
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                          style={{ color: 'var(--brand-coral)' }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {item.isCurrent ? (
                        <PodcastTimestampNoteButton
                          showTitle={item.showTitle}
                          chapterTitle={item.episodeTitle}
                          fallbackSec={show?.progress.positionSec ?? 0}
                          label={t('podcasts.quickNoteBtn')}
                          onSave={handleSaveTimestampNote}
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            handleSaveTimestampNote(
                              show?.progress.chapterIndex === item.chapterIndex
                                ? (show.progress.positionSec ?? 0)
                                : 0,
                              item.showTitle,
                              item.episodeTitle
                            )
                          }
                          title={t('podcasts.quickNoteBtn')}
                          aria-label={t('podcasts.quickNoteBtn')}
                          className="hidden sm:inline-flex p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('medium');
                          toggleChapterCompleted(item.bookId, item.chapterIndex);
                        }}
                        title={
                          item.isCompleted ? t('podcasts.markEpUnplayed') : t('podcasts.markEpPlayed')
                        }
                        aria-label={
                          item.isCompleted ? t('podcasts.markEpUnplayed') : t('podcasts.markEpPlayed')
                        }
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
                          showToast(t('podcasts.queuedNext', { title: item.episodeTitle }), 'success');
                        }}
                        title={t('podcasts.playNext')}
                        aria-label={t('podcasts.playNext')}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <ListPlus className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-xs font-tabular pl-0.5" style={{ color: 'var(--text-muted)' }}>
                        {item.durationSec ? formatTime(item.durationSec) : '--:--'}
                      </span>
                    </div>
                  </div>
                  {isNoteOpen && ch?.textContent && (
                    <div
                      className="px-4 pb-3 pt-2 text-xs leading-relaxed whitespace-pre-wrap break-words border-t"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                        backgroundColor: 'var(--bg-app)',
                      }}
                    >
                      {parseShownotesSegments(ch.textContent).map((seg, segIdx) =>
                        seg.type === 'timestamp' && typeof seg.seconds === 'number' ? (
                          <button
                            key={`${seg.value}-${segIdx}`}
                            type="button"
                            onClick={() =>
                              handleJumpTimestamp(
                                item.bookId,
                                item.chapterIndex,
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
                </div>
              );
            })}
          </div>
        )
      ) : (
        <>
          {/* Podcast Up Next Queue */}
          {podcastUpNextItems.length > 0 && (
            <Suspense fallback={null}>
              <PodcastUpNextPanel
                items={podcastUpNextItems}
                resolvedLocale={resolvedLocale}
                onPlayItem={playQueueItem}
                onMoveItem={moveQueueItem}
                onRemoveItem={removeFromQueue}
                onClearQueue={clearQueue}
              />
            </Suspense>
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
                {podcastBooks.length === 0
                  ? t('podcasts.emptyNoShowsTitle')
                  : t('podcasts.emptyNoMatchTitle')}
              </div>
              <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
                {podcastBooks.length === 0
                  ? t('podcasts.emptyNoShowsDesc')
                  : t('podcasts.emptyNoMatchDesc')}
              </p>
              {podcastBooks.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowImportPanel(true);
                    setImportError(null);
                  }}
                  className="echo-btn-primary !h-9 !text-xs mt-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('podcasts.importSourceBtn')}</span>
                </button>
              )}
              {podcastBooks.length > 0 && searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="echo-btn-secondary !h-8 !text-xs mt-1"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t('podcasts.clearFilterBtn')}</span>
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
                            <h3 className="text-sm sm:text-base font-bold truncate">
                              {show.title}
                            </h3>
                            {(newEpCounts[show.id] ?? 0) > 0 && (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold text-white shrink-0"
                                style={{ backgroundColor: 'var(--brand-coral)' }}
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full bg-white"
                                  aria-hidden="true"
                                />
                                <span>
                                  {t('podcasts.newEpisodesBadge', { count: newEpCounts[show.id] })}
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
                              {t('podcasts.episodeCountShort', { count: show.chapters.length })}
                            </span>
                            {show.sourceUrl && sourceHealthMap[show.sourceUrl.trim()] && (
                              <SourceHealthBadge
                                health={sourceHealthMap[show.sourceUrl.trim()]}
                                compact
                              />
                            )}
                          </div>
                          <p
                            className="text-xs truncate"
                            style={{ color: 'var(--text-secondary)' }}
                          >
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
                          <span>
                            {isCurrentShow && isPlaying
                              ? t('podcasts.playingNow')
                              : t('podcasts.continueListen')}
                          </span>
                        </button>
                        {show.sourceUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              void copyTextToClipboard(show.sourceUrl!).then((ok) => {
                                showToast(
                                  ok
                                    ? t('podcasts.copiedRssToast', { title: show.title })
                                    : t('podcasts.copyFailedToast'),
                                  ok ? 'success' : 'error'
                                );
                              });
                            }}
                            title={t('podcasts.copyRssTitle')}
                            aria-label={t('podcasts.copyRssAria', { title: show.title })}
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
                            title={t('podcasts.refreshShowTitle')}
                            aria-label={t('podcasts.refreshShowAria', { title: show.title })}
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
                          title={
                            show.isFavorite
                              ? t('podcasts.unfavoriteShow')
                              : t('podcasts.favoriteShow')
                          }
                          aria-label={
                            show.isFavorite
                              ? t('podcasts.unfavoriteShow')
                              : t('podcasts.favoriteShow')
                          }
                          className="p-2 rounded-xl border hover:bg-[var(--bg-elevated)] cursor-pointer"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            color: show.isFavorite ? 'var(--brand-coral)' : 'var(--text-secondary)',
                          }}
                        >
                          <Heart
                            className={`w-3.5 h-3.5 ${show.isFavorite ? 'fill-current' : ''}`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRequestRemove(show)}
                          title={
                            isConfirming
                              ? t('podcasts.unsubscribeConfirmTitle')
                              : t('podcasts.unsubscribeTitle')
                          }
                          aria-label={
                            isConfirming
                              ? t('podcasts.unsubscribeConfirmAria')
                              : t('podcasts.unsubscribeAria')
                          }
                          className="p-2 rounded-xl border hover:bg-[var(--bg-elevated)] cursor-pointer"
                          style={{
                            borderColor: isConfirming
                              ? 'var(--brand-coral)'
                              : 'var(--border-subtle)',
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
                          aria-label={
                            isExpanded
                              ? t('podcasts.collapseEpisodesAria')
                              : t('podcasts.expandEpisodesAria')
                          }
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

                    {isExpanded &&
                      (() => {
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
                        const epFilter = episodeFilterByShow[show.id] ?? 'all';
                        const filteredByPlayed =
                          epFilter === 'unplayed'
                            ? matchedEps.filter(({ idx }) => !completedSet.has(idx))
                            : epFilter === 'played'
                              ? matchedEps.filter(({ idx }) => completedSet.has(idx))
                              : matchedEps;
                        const unplayedCount = matchedEps.filter(
                          ({ idx }) => !completedSet.has(idx)
                        ).length;
                        const playedCount = matchedEps.length - unplayedCount;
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
                            {/* Collapsible Per-Show Skip Intro / Outro Panel */}
                            {openSkipShowId === show.id && (
                              <div
                                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 border-b text-[11px] min-w-0"
                                style={{
                                  borderColor: 'var(--border-subtle)',
                                  backgroundColor:
                                    'color-mix(in srgb, var(--bg-surface) 72%, var(--bg-app))',
                                }}
                              >
                                <div
                                  className="inline-flex items-center gap-1 font-semibold shrink-0"
                                  style={{ color: 'var(--text-secondary)' }}
                                >
                                  <Scissors
                                    className="w-3 h-3"
                                    style={{ color: 'var(--accent-text)' }}
                                  />
                                  <span>{t('podcasts.skipIntroOutroTitle')}</span>
                                </div>
                                {(['intro', 'outro'] as const).map((edge) => {
                                  const currentSec =
                                    edge === 'intro'
                                      ? (show.skipIntroSec ?? 0)
                                      : (show.skipOutroSec ?? 0);
                                  const applySkip = (sec: number) => {
                                    const clamped = Math.max(0, Math.min(600, Math.round(sec)));
                                    const nextIntro =
                                      edge === 'intro' ? clamped : (show.skipIntroSec ?? 0);
                                    const nextOutro =
                                      edge === 'outro' ? clamped : (show.skipOutroSec ?? 0);
                                    updateBookMeta(show.id, {
                                      skipIntroSec: nextIntro,
                                      skipOutroSec: nextOutro,
                                    });
                                    showToast(
                                      t('podcasts.skipSavedToast', {
                                        title: show.title,
                                        intro: nextIntro,
                                        outro: nextOutro,
                                      }),
                                      'success'
                                    );
                                  };
                                  return (
                                    <div
                                      key={edge}
                                      className="inline-flex flex-wrap items-center gap-1 min-w-0"
                                    >
                                      <span style={{ color: 'var(--text-muted)' }}>
                                        {edge === 'intro'
                                          ? t('podcasts.skipIntroLabel')
                                          : t('podcasts.skipOutroLabel')}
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
                                        aria-label={
                                          edge === 'intro'
                                            ? t('podcasts.skipIntroLabel')
                                            : t('podcasts.skipOutroLabel')
                                        }
                                        placeholder={t('podcasts.skipCustomPlaceholder')}
                                        onChange={(e) => {
                                          const num = Number(e.target.value);
                                          if (Number.isFinite(num)) {
                                            updateBookMeta(show.id, {
                                              ...(edge === 'intro'
                                                ? {
                                                    skipIntroSec: Math.max(
                                                      0,
                                                      Math.min(600, Math.round(num))
                                                    ),
                                                  }
                                                : {
                                                    skipOutroSec: Math.max(
                                                      0,
                                                      Math.min(600, Math.round(num))
                                                    ),
                                                  }),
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
                            )}

                            <div
                              className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b text-[11px]"
                              style={{
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              <span>
                                {q && !showMatchesDirectly
                                  ? t('podcasts.matchedEpisodesCount', {
                                      matched: matchedEps.length,
                                      total: show.chapters.length,
                                    })
                                  : t('podcasts.totalEpisodesCount', {
                                      total: show.chapters.length,
                                    })}
                                {completedSet.size > 0
                                  ? t('podcasts.playedEpisodesSuffix', { count: completedSet.size })
                                  : ''}
                              </span>
                              <div className="inline-flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-expanded={openSkipShowId === show.id}
                                  onClick={() =>
                                    setOpenSkipShowId((prev) => (prev === show.id ? null : show.id))
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                                  style={{
                                    borderColor:
                                      openSkipShowId === show.id ||
                                      (show.skipIntroSec ?? 0) > 0 ||
                                      (show.skipOutroSec ?? 0) > 0
                                        ? 'var(--accent)'
                                        : 'var(--border-subtle)',
                                    backgroundColor:
                                      openSkipShowId === show.id ||
                                      (show.skipIntroSec ?? 0) > 0 ||
                                      (show.skipOutroSec ?? 0) > 0
                                        ? 'var(--accent-soft)'
                                        : 'transparent',
                                    color:
                                      openSkipShowId === show.id ||
                                      (show.skipIntroSec ?? 0) > 0 ||
                                      (show.skipOutroSec ?? 0) > 0
                                        ? 'var(--accent-text)'
                                        : 'var(--text-secondary)',
                                  }}
                                >
                                  <Scissors className="w-3 h-3" />
                                  <span>
                                    {(show.skipIntroSec ?? 0) > 0 || (show.skipOutroSec ?? 0) > 0
                                      ? `${show.skipIntroSec ?? 0}s / ${show.skipOutroSec ?? 0}s`
                                      : t('podcasts.skipIntroOutroTitle')}
                                  </span>
                                </button>
                                <div
                                  className="inline-flex items-center rounded-lg border p-0.5"
                                  style={{
                                    borderColor: 'var(--border-subtle)',
                                    backgroundColor: 'var(--bg-surface)',
                                  }}
                                >
                                  {(
                                    [
                                      { id: 'all', label: t('podcasts.filterAllEps') },
                                      {
                                        id: 'unplayed',
                                        label: `${t('podcasts.filterUnplayedEps')} (${unplayedCount})`,
                                      },
                                      {
                                        id: 'played',
                                        label: `${t('podcasts.filterPlayedEps')} (${playedCount})`,
                                      },
                                    ] as const
                                  ).map((opt) => (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      aria-pressed={epFilter === opt.id}
                                      onClick={() =>
                                        setEpisodeFilterByShow((prev) => ({
                                          ...prev,
                                          [show.id]: opt.id,
                                        }))
                                      }
                                      className="px-2 py-0.5 rounded-md font-medium cursor-pointer transition-colors"
                                      style={
                                        epFilter === opt.id
                                          ? {
                                              backgroundColor: 'var(--accent)',
                                              color: '#fff',
                                            }
                                          : { color: 'var(--text-secondary)' }
                                      }
                                    >
                                      {opt.label}
                                    </button>
                                  ))}
                                </div>
                                {show.chapters.length > 0 &&
                                  completedSet.size < show.chapters.length && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        triggerHaptic('medium');
                                        markAllChaptersCompleted(show.id);
                                        showToast(
                                          t('podcasts.markedAllPlayed', {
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
                                      <span>{t('podcasts.markAllPlayed')}</span>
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
                                  <span>
                                    {isReversed ? t('podcasts.orderDesc') : t('podcasts.orderAsc')}
                                  </span>
                                </button>
                                {visibleEps.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => toggleBatchMode(show.id)}
                                    aria-pressed={batchShowId === show.id}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                                    style={{
                                      borderColor:
                                        batchShowId === show.id
                                          ? 'var(--accent)'
                                          : 'var(--border-subtle)',
                                      backgroundColor:
                                        batchShowId === show.id
                                          ? 'var(--accent-soft)'
                                          : 'transparent',
                                      color:
                                        batchShowId === show.id
                                          ? 'var(--accent-text)'
                                          : 'var(--text-secondary)',
                                    }}
                                  >
                                    <span>
                                      {batchShowId === show.id
                                        ? bi('退出批量', 'Exit Batch')
                                        : bi('批量管理', 'Batch')}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>
                            {batchShowId === show.id && (
                              <div
                                className="px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-[11px]"
                                style={{
                                  backgroundColor: 'var(--accent-soft)',
                                  borderColor: 'var(--border-subtle)',
                                }}
                              >
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const allVisibleSelected =
                                        visibleEps.length > 0 &&
                                        visibleEps.every(({ idx }) =>
                                          selectedEpisodeIdxSet.has(idx)
                                        );
                                      if (allVisibleSelected) {
                                        setSelectedEpisodeIdxSet(new Set());
                                      } else {
                                        setSelectedEpisodeIdxSet(
                                          new Set(visibleEps.map(({ idx }) => idx))
                                        );
                                      }
                                    }}
                                    className="px-2 py-1 rounded-lg border font-medium cursor-pointer"
                                    style={{
                                      backgroundColor: 'var(--bg-surface)',
                                      borderColor: 'var(--border-subtle)',
                                      color: 'var(--text-primary)',
                                    }}
                                  >
                                    {visibleEps.length > 0 &&
                                    visibleEps.every(({ idx }) => selectedEpisodeIdxSet.has(idx))
                                      ? bi('取消全选', 'Unselect All')
                                      : bi('全选当前', 'Select Visible')}
                                  </button>
                                  <span
                                    className="font-tabular font-semibold"
                                    style={{ color: 'var(--accent-text)' }}
                                  >
                                    {bi(
                                      `已选 ${selectedEpisodeIdxSet.size} 集`,
                                      `${selectedEpisodeIdxSet.size} selected`
                                    )}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={selectedEpisodeIdxSet.size === 0 || batchWorking}
                                    onClick={() => handleBatchMarkPlayed(show.id, completedSet)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border cursor-pointer disabled:opacity-40"
                                    style={{
                                      backgroundColor: 'var(--bg-surface)',
                                      borderColor: 'var(--border-subtle)',
                                      color: 'var(--text-primary)',
                                    }}
                                  >
                                    <CheckCheck className="w-3 h-3" />
                                    <span>{bi('标为已播', 'Mark Played')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={selectedEpisodeIdxSet.size === 0 || batchWorking}
                                    onClick={() => handleBatchEnqueueNext(show.id)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border cursor-pointer disabled:opacity-40"
                                    style={{
                                      backgroundColor: 'var(--bg-surface)',
                                      borderColor: 'var(--border-subtle)',
                                      color: 'var(--text-primary)',
                                    }}
                                  >
                                    <ListPlus className="w-3 h-3" />
                                    <span>{bi('稍后播放', 'Up Next')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={selectedEpisodeIdxSet.size === 0 || batchWorking}
                                    onClick={() => void handleBatchCache(show)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border cursor-pointer disabled:opacity-40"
                                    style={{
                                      backgroundColor: 'var(--bg-surface)',
                                      borderColor: 'var(--border-subtle)',
                                      color: 'var(--text-primary)',
                                    }}
                                  >
                                    {batchWorking ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Download className="w-3 h-3" />
                                    )}
                                    <span>{bi('离线缓存', 'Cache')}</span>
                                  </button>
                                  {uncacheChapterAudio && (
                                    <button
                                      type="button"
                                      disabled={selectedEpisodeIdxSet.size === 0 || batchWorking}
                                      onClick={() => void handleBatchClearCache(show)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border cursor-pointer disabled:opacity-40"
                                      style={{
                                        backgroundColor: 'var(--bg-surface)',
                                        borderColor: 'var(--border-subtle)',
                                        color: 'var(--brand-coral)',
                                      }}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>{bi('清缓存', 'Clear Cache')}</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                            <div
                              className="divide-y max-h-[21.5rem] overflow-y-auto overscroll-contain"
                              style={{ borderColor: 'var(--border-subtle)' }}
                            >
                              {visibleEps.length === 0 && epFilter !== 'all' && (
                                <div
                                  className="px-4 py-6 text-center text-xs space-y-2"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  <p>
                                    {epFilter === 'played'
                                      ? t('podcasts.noPlayedEpisodesHint')
                                      : t('podcasts.allEpisodesPlayedHint')}
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEpisodeFilterByShow((prev) => ({
                                        ...prev,
                                        [show.id]: 'all',
                                      }))
                                    }
                                    className="px-3 py-1 rounded-lg border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)]"
                                    style={{
                                      borderColor: 'var(--border-subtle)',
                                      color: 'var(--accent-text)',
                                    }}
                                  >
                                    {t('podcasts.showAllEpisodes')}
                                  </button>
                                </div>
                              )}
                              {visibleEps.map(({ ch, idx }) => {
                                const isActiveEp =
                                  isCurrentShow && show.progress.chapterIndex === idx;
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
                                      isActiveEp
                                        ? { backgroundColor: 'var(--accent-soft)' }
                                        : undefined
                                    }
                                  >
                                    <div className="group/ep w-full flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-[var(--bg-elevated)] transition-colors">
                                      {batchShowId === show.id && (
                                        <input
                                          type="checkbox"
                                          checked={selectedEpisodeIdxSet.has(idx)}
                                          onChange={() => toggleBatchEpisode(idx)}
                                          aria-label={ch.title}
                                          className="w-4 h-4 accent-[var(--accent)] cursor-pointer shrink-0"
                                        />
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (batchShowId === show.id) {
                                            toggleBatchEpisode(idx);
                                            return;
                                          }
                                          playBook(show.id, {
                                            chapterIndex: idx,
                                            autoPlay: true,
                                            expandPlayer: false,
                                          });
                                        }}
                                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                                      >
                                        <span
                                          className="w-6 text-xs font-tabular shrink-0 text-center font-semibold"
                                          style={{
                                            color: isActiveEp
                                              ? 'var(--accent-text)'
                                              : 'var(--text-muted)',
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
                                                {t('podcasts.playedBadge')}
                                              </span>
                                            )}
                                            {isRemoteEp && isCachedEp && (
                                              <span
                                                className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0 font-medium"
                                                style={{
                                                  backgroundColor: 'var(--accent-soft)',
                                                  color: 'var(--accent-text)',
                                                }}
                                              >
                                                {t('audiobooks.offlineCachedTag')}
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
                                      <div className="flex items-center gap-1 shrink-0">
                                        {/* Secondary Actions: hover-revealed on desktop or toggled via ··· menu */}
                                        <div
                                          className={`${
                                            openEpMenuKey === noteKey
                                              ? 'flex'
                                              : 'hidden sm:flex sm:opacity-0 sm:group-hover/ep:opacity-100 sm:focus-within:opacity-100'
                                          } items-center gap-1 transition-opacity`}
                                        >
                                          {ch.textContent && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setExpandedNotesKey(isNoteOpen ? null : noteKey)
                                              }
                                              aria-expanded={isNoteOpen}
                                              title={
                                                isNoteOpen
                                                  ? t('podcasts.shownotesHide')
                                                  : t('podcasts.shownotesToggle')
                                              }
                                              className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                                              style={{
                                                color: isNoteOpen
                                                  ? 'var(--accent-text)'
                                                  : 'var(--text-muted)',
                                              }}
                                            >
                                              <FileText className="w-3.5 h-3.5" />
                                            </button>
                                          )}
                                          {isRemoteEp && !isCachedEp && cacheChapterAudio && (
                                            <button
                                              type="button"
                                              disabled={isCachingEp}
                                              onClick={() => {
                                                triggerHaptic('light');
                                                void cacheChapterAudio(show.id, idx).then((ok) => {
                                                  if (ok) triggerHaptic('success');
                                                });
                                              }}
                                              title={t('audiobooks.offlineCacheBtn')}
                                              aria-label={
                                                isCachingEp
                                                  ? t('audiobooks.offlineCachingBtn')
                                                  : t('audiobooks.offlineCacheBtn')
                                              }
                                              className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer disabled:opacity-60 transition-colors"
                                              style={{ color: 'var(--text-muted)' }}
                                            >
                                              {isCachingEp ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                              ) : (
                                                <Download className="w-3.5 h-3.5" />
                                              )}
                                            </button>
                                          )}
                                          {isRemoteEp && isCachedEp && uncacheChapterAudio && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                triggerHaptic('light');
                                                void uncacheChapterAudio(show.id, idx);
                                              }}
                                              title={bi('移除离线缓存', 'Remove offline cache')}
                                              aria-label={bi('移除离线缓存', 'Remove offline cache')}
                                              className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                                              style={{ color: 'var(--brand-coral)' }}
                                            >
                                              <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => {
                                              triggerHaptic('medium');
                                              toggleChapterCompleted(show.id, idx);
                                            }}
                                            title={
                                              isCompleted
                                                ? t('podcasts.markEpUnplayed')
                                                : t('podcasts.markEpPlayed')
                                            }
                                            aria-label={
                                              isCompleted
                                                ? t('podcasts.markEpUnplayed')
                                                : t('podcasts.markEpPlayed')
                                            }
                                            aria-pressed={isCompleted}
                                            className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                                            style={{
                                              color: isCompleted
                                                ? 'var(--accent-text)'
                                                : 'var(--text-muted)',
                                            }}
                                          >
                                            <Check className="w-3.5 h-3.5" />
                                          </button>
                                          {(isCachedEp || Boolean(ch.localBlobKey)) && (
                                            <button
                                              type="button"
                                              disabled={transcribingKey === noteKey}
                                              onClick={() => void handleTranscribeEpisode(show, ch)}
                                              title={
                                                transcribingKey === noteKey
                                                  ? t('podcasts.transcribingBtn')
                                                  : t('podcasts.transcribeBtn')
                                              }
                                              aria-label={
                                                transcribingKey === noteKey
                                                  ? t('podcasts.transcribingBtn')
                                                  : t('podcasts.transcribeBtn')
                                              }
                                              className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer disabled:opacity-60 transition-colors"
                                              style={{
                                                color: transcriptByKey[noteKey]
                                                  ? 'var(--accent-text)'
                                                  : 'var(--text-muted)',
                                              }}
                                            >
                                              {transcribingKey === noteKey ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                              ) : (
                                                <Captions className="w-3.5 h-3.5" />
                                              )}
                                            </button>
                                          )}
                                          {isActiveEp ? (
                                            <PodcastTimestampNoteButton
                                              showTitle={show.title}
                                              chapterTitle={ch.title}
                                              fallbackSec={show.progress.positionSec ?? 0}
                                              label={t('podcasts.quickNoteBtn')}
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
                                              title={t('podcasts.quickNoteBtn')}
                                              aria-label={t('podcasts.quickNoteBtn')}
                                              className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                                              style={{ color: 'var(--text-muted)' }}
                                            >
                                              <BookmarkPlus className="w-3.5 h-3.5" />
                                            </button>
                                          )}
                                        </div>
                                        {/* Always-visible Primary Row Actions: Enqueue Next + More Toggle + Duration */}
                                        <button
                                          type="button"
                                          onClick={() => {
                                            playNextInQueue(show.id, idx);
                                            showToast(
                                              t('podcasts.queuedNext', { title: ch.title }),
                                              'success'
                                            );
                                          }}
                                          title={t('podcasts.playNext')}
                                          aria-label={t('podcasts.playNext')}
                                          className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                                          style={{ color: 'var(--text-muted)' }}
                                        >
                                          <ListPlus className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setOpenEpMenuKey((prev) =>
                                              prev === noteKey ? null : noteKey
                                            )
                                          }
                                          aria-expanded={openEpMenuKey === noteKey}
                                          aria-label={t('podcasts.episodeMoreActions')}
                                          title={t('podcasts.episodeMoreActions')}
                                          className="sm:hidden p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                                          style={{
                                            color:
                                              openEpMenuKey === noteKey
                                                ? 'var(--accent-text)'
                                                : 'var(--text-muted)',
                                          }}
                                        >
                                          <MoreHorizontal className="w-3.5 h-3.5" />
                                        </button>
                                        <span
                                          className="text-xs font-tabular pl-0.5"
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
                                            {parseShownotesSegments(ch.textContent).map(
                                              (seg, segIdx) =>
                                                seg.type === 'timestamp' &&
                                                typeof seg.seconds === 'number' ? (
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
                                                {t('podcasts.transcriptLabel')}
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  void copyTextToClipboard(
                                                    transcriptByKey[noteKey]
                                                  ).then((ok) => {
                                                    showToast(
                                                      ok
                                                        ? t('podcasts.copiedTranscriptToast')
                                                        : t('podcasts.copyFailedToast'),
                                                      ok ? 'success' : 'error'
                                                    );
                                                  });
                                                }}
                                                className="inline-flex items-center gap-1 text-[10px] font-medium cursor-pointer hover:opacity-80"
                                                style={{ color: 'var(--text-secondary)' }}
                                              >
                                                <Copy className="w-3 h-3" />
                                                <span>{t('podcasts.copyTranscript')}</span>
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
                                  backgroundColor:
                                    'color-mix(in srgb, var(--bg-surface) 96%, transparent)',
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
                                  {t('podcasts.loadMoreRemaining', {
                                    count: orderedEps.length - visibleEps.length,
                                  })}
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
                                  {t('podcasts.showAll')}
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
