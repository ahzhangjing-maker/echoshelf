import { bi } from '../i18n/bilingual';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Book,
  BookmarkNote,
  DailyListeningStat,
  ListeningHistoryEntry,
  PlaybackMode,
  PlayerSettings,
  PlayQueueItem,
  VoicePreset,
} from '../types/book';
import {
  type EchoShelfBackupPayload,
  applySettingsSecrets,
  loadInitialSnapshot,
  migrateDesktopSecrets,
  onStorageWriteError,
  saveActiveBookId,
  saveBooks,
  saveCollections,
  saveDailyStats,
  saveHistory,
  saveNotes,
  savePlayQueue,
  saveSettings,
  saveVoicePresets,
} from '../storage/libraryStore';
import { chapterTextKey, getChapterTexts } from '../storage/mediaDb';
import { flushScheduledPersists, schedulePersist } from '../storage/persistScheduler';
import {
  clampAudioPlaybackRate,
  clampTtsRate,
  clearBookSavedSpeed,
  saveBookSpeed,
} from './bookSpeedHelpers';
import {
  accumulateDailyStat,
  accumulateMusicDailyStat,
  appendListeningHistory,
  computeBookPercent,
} from './playbackStatsHelpers';
import { generateId, getTodayDateKey } from '../utils/format';
import { syncKeychainSecrets } from '../utils/secretStorage';
import {
  buildLifeGuideBook,
  fetchLifeGuidePayload,
  formatLifeGuideVersionLabel,
  getSavedLifeGuideSha,
  hasLifeGuideUpstreamUpdate,
  LIFE_GUIDE_BOOK_ID,
  saveLifeGuideSha,
} from '../data/howToLiveBetter';
import type { ToastCenter } from './useToastCenter';

/**
 * Owns every persisted library-level state slice (books, notes, stats, settings,
 * queue, voice presets, active selection) plus the pure mutations that only
 * touch those slices. Playback, sync and platform modules consume this hook.
 */
export function useLibraryStore(toast: ToastCenter) {
  const { showToast } = toast;

  // Storage persistence health (P0-02): surface failed localStorage writes.
  const [storageQuotaExceeded, setStorageQuotaExceeded] = useState<boolean>(false);
  const [storageErrorDismissed, setStorageErrorDismissed] = useState<boolean>(false);

  // Hydrate all top-level state from a single localStorage snapshot instead of
  // re-parsing the same keys 6+ times during mount (P2-03).
  const [initial] = useState(loadInitialSnapshot);

  const [books, setBooks] = useState<Book[]>(initial.books);
  const [collections, setCollections] = useState<string[]>(initial.collections);
  const [notes, setNotes] = useState<BookmarkNote[]>(initial.notes);
  const [dailyStats, setDailyStats] = useState<DailyListeningStat[]>(initial.dailyStats);
  const [history, setHistory] = useState<ListeningHistoryEntry[]>(initial.history);
  const [settings, setSettings] = useState<PlayerSettings>(initial.settings);
  const [playQueue, setPlayQueue] = useState<PlayQueueItem[]>(initial.playQueue);
  const [voicePresets, setVoicePresets] = useState<VoicePreset[]>(initial.voicePresets);
  const [cachingChapterKey, setCachingChapterKey] = useState<string | null>(null);

  const [activeBookId, setActiveBookIdState] = useState<string | null>(
    () => initial.activeBookId
  );
  const activeBookIdRef = useRef<string | null>(activeBookId);
  activeBookIdRef.current = activeBookId;
  const setActiveBookId = useCallback((next: string | null | ((prev: string | null) => string | null)) => {
    if (typeof next !== 'function') {
      activeBookIdRef.current = next;
    }
    setActiveBookIdState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      activeBookIdRef.current = resolved;
      return resolved;
    });
  }, []);

  const activeBook = useMemo(
    () => books.find((b) => b.id === activeBookId) ?? null,
    [books, activeBookId]
  );
  const activeBookRef = useRef<Book | null>(activeBook);
  activeBookRef.current = activeBook;

  const [activeChapterIndex, setActiveChapterIndex] = useState<number>(
    () => initial.activeBook?.progress.chapterIndex ?? 0
  );

  const activeChapter = useMemo(
    () => activeBook?.chapters[activeChapterIndex] ?? null,
    [activeBook, activeChapterIndex]
  );

  const [mode, setMode] = useState<PlaybackMode>(
    () => initial.activeBook?.progress.mode ?? 'tts'
  );

  // Surface failed localStorage writes (P0-02): quota exceeded must not silently lose data.
  useEffect(
    () =>
      onStorageWriteError((result) => {
        if (result.ok) return;
        if (result.quotaExceeded) {
          setStorageQuotaExceeded(true);
          setStorageErrorDismissed(false);
        }
      }),
    []
  );

  const dismissStorageError = useCallback(() => setStorageErrorDismissed(true), []);

  const settingsRef = useRef<PlayerSettings>(settings);
  settingsRef.current = settings;
  const booksRef = useRef<Book[]>(books);
  booksRef.current = books;
  const notesRef = useRef<BookmarkNote[]>(notes);
  notesRef.current = notes;
  const dailyStatsRef = useRef<DailyListeningStat[]>(dailyStats);
  dailyStatsRef.current = dailyStats;
  const historyRef = useRef<ListeningHistoryEntry[]>(history);
  historyRef.current = history;
  const playQueueRef = useRef<PlayQueueItem[]>(playQueue);
  playQueueRef.current = playQueue;
  const voicePresetsRef = useRef<VoicePreset[]>(voicePresets);
  voicePresetsRef.current = voicePresets;
  const collectionsRef = useRef<string[]>(collections);
  collectionsRef.current = collections;

  // Persist core collections. High-frequency slices (progress ticks every 3s, listening
  // stats every 5s) go through the coalescing scheduler so we never serialize the whole
  // library to localStorage on every tick; page hide/unload flushes anything pending.
  const HIGH_FREQ_PERSIST_DELAY_MS = 5000;
  useEffect(() => {
    schedulePersist('books', () => saveBooks(books), HIGH_FREQ_PERSIST_DELAY_MS);
  }, [books]);
  useEffect(() => {
    schedulePersist('collections', () => saveCollections(collections), 400);
  }, [collections]);
  useEffect(() => {
    schedulePersist('notes', () => saveNotes(notes), 400);
  }, [notes]);
  useEffect(() => {
    schedulePersist('dailyStats', () => saveDailyStats(dailyStats), HIGH_FREQ_PERSIST_DELAY_MS);
  }, [dailyStats]);
  useEffect(() => {
    schedulePersist('history', () => saveHistory(history), HIGH_FREQ_PERSIST_DELAY_MS);
  }, [history]);
  useEffect(() => {
    schedulePersist('settings', () => saveSettings(settings), 400);
  }, [settings]);

  // Desktop credentials are stored in the OS keychain. Hydrate (and migrate any legacy
  // plaintext localStorage secrets) once on mount before syncing keychain changes.
  const secretsReadyRef = useRef(false);
  useEffect(() => {
    let cancelled = false;
    void migrateDesktopSecrets(settingsRef.current).then((secrets) => {
      if (cancelled) return;
      secretsReadyRef.current = true;
      if (!secrets) return;
      setSettings((prev) => applySettingsSecrets(prev, secrets));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const previousSettingsRef = useRef<PlayerSettings>(settings);
  useEffect(() => {
    const prev = previousSettingsRef.current;
    previousSettingsRef.current = settings;
    if (!secretsReadyRef.current) return;
    void syncKeychainSecrets(prev, settings);
  }, [settings]);
  useEffect(() => saveActiveBookId(activeBookId), [activeBookId]);
  useEffect(() => {
    schedulePersist('playQueue', () => savePlayQueue(playQueue), 400);
  }, [playQueue]);
  useEffect(() => {
    schedulePersist('voicePresets', () => saveVoicePresets(voicePresets), 400);
  }, [voicePresets]);
  // Flush pending debounced writes when the provider unmounts.
  useEffect(() => () => flushScheduledPersists(), []);

  // Auto-sync the CC BY 4.0 "高性价比人生指南" book into the shelf and refresh metadata
  // whenever the bundled/hosted JSON carries a newer upstream commit SHA, while preserving
  // the user's reading progress, favorites, collections, and notes.
  useEffect(() => {
    let cancelled = false;
    void fetchLifeGuidePayload().then((payload) => {
      if (cancelled || !payload) return;
      const savedSha = getSavedLifeGuideSha();
      const hadExisting = booksRef.current.some((b) => b.id === LIFE_GUIDE_BOOK_ID);
      const didUpdate = hadExisting && hasLifeGuideUpstreamUpdate(savedSha, payload);
      setBooks((prev) => {
        const idx = prev.findIndex((b) => b.id === LIFE_GUIDE_BOOK_ID);
        if (idx >= 0 && savedSha === payload.commitSha && prev[idx].chapters.length === payload.chapters.length) {
          return prev;
        }
        const existing = idx >= 0 ? prev[idx] : undefined;
        const nextBook = buildLifeGuideBook(payload, existing);
        if (idx >= 0) {
          const copy = prev.slice();
          copy[idx] = nextBook;
          return copy;
        }
        return [nextBook, ...prev];
      });
      saveLifeGuideSha(payload.commitSha);
      if (didUpdate) {
        const label = formatLifeGuideVersionLabel(payload);
        showToast(
          label
            ? bi(
                `《高性价比人生指南》已同步至最新版（${label}）`,
                `HowToLiveBetter updated to the latest revision (${label})`
              )
            : bi(
                '《高性价比人生指南》已同步至最新版',
                'HowToLiveBetter updated to the latest revision'
              ),
          'info'
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  const recordListeningDelta = useCallback(
    (deltaSec: number, completedChapter = false) => {
      if (deltaSec <= 0 && !completedChapter) return;
      const today = getTodayDateKey();
      setDailyStats((prev) => accumulateDailyStat(prev, today, deltaSec, completedChapter));
    },
    []
  );

  const recordMusicListeningDelta = useCallback((deltaSec: number) => {
    if (deltaSec <= 0) return;
    const today = getTodayDateKey();
    setDailyStats((prev) => accumulateMusicDailyStat(prev, today, deltaSec));
  }, []);

  const persistProgress = useCallback(
    (
      bookId: string,
      chIndex: number,
      playMode: PlaybackMode,
      posSec: number,
      durSec: number,
      sentIdx: number,
      totalSent: number,
      markCompleted?: number
    ) => {
      setBooks((prev) => {
        const idx = prev.findIndex((b) => b.id === bookId);
        if (idx === -1) return prev;
        const book = prev[idx];
        const completed = new Set(book.progress.completedChapters);
        if (typeof markCompleted === 'number') completed.add(markCompleted);
        const percent = computeBookPercent(
          book,
          chIndex,
          playMode,
          posSec,
          durSec,
          sentIdx,
          totalSent,
          completed.size
        );
        const roundedPos = Math.round(posSec);
        // Progress ticks arrive every ~3s. Rewriting `lastPlayedAt` on every tick would
        // force needless object churn (and downstream re-renders); refreshing it at most
        // once a minute — plus whenever a chapter completes — keeps "recently played"
        // ordering accurate without touching every tick.
        const now = Date.now();
        const touchLastPlayed =
          typeof markCompleted === 'number' || now - (book.lastPlayedAt ?? 0) > 60_000;
        if (
          book.progress.chapterIndex === chIndex &&
          book.progress.positionSec === roundedPos &&
          book.progress.sentenceIndex === sentIdx &&
          book.progress.mode === playMode &&
          book.progress.percent === percent &&
          book.progress.completedChapters.length === completed.size &&
          !touchLastPlayed
        ) {
          return prev;
        }
        const next = prev.slice();
        next[idx] = {
          ...book,
          lastPlayedAt: touchLastPlayed ? now : book.lastPlayedAt,
          progress: {
            chapterIndex: chIndex,
            positionSec: roundedPos,
            sentenceIndex: sentIdx,
            mode: playMode,
            completedChapters: Array.from(completed),
            percent,
          },
        };
        return next;
      });
    },
    []
  );

  const syncReadingProgress = useCallback(
    (bookId: string, chIndex: number, chapterRatio: number, deltaReadSec = 0) => {
      const clampedRatio = Math.max(0, Math.min(1, chapterRatio));
      const markCompleted = clampedRatio >= 0.95 ? chIndex : undefined;
      setBooks((prev) => {
        const idx = prev.findIndex((b) => b.id === bookId);
        if (idx === -1) return prev;
        const book = prev[idx];
        const totalChapters = Math.max(1, book.chapters.length);
        const clampedCh = Math.max(0, Math.min(totalChapters - 1, chIndex));
        const completed = new Set(book.progress.completedChapters);
        if (typeof markCompleted === 'number') completed.add(markCompleted);
        const computedPct = Math.min(
          100,
          Math.max(0, Math.round(((clampedCh + clampedRatio) / totalChapters) * 100))
        );
        const now = Date.now();
        const touchLastPlayed =
          typeof markCompleted === 'number' || now - (book.lastPlayedAt ?? 0) > 60_000;
        if (
          book.progress.chapterIndex === clampedCh &&
          book.progress.percent === computedPct &&
          book.progress.completedChapters.length === completed.size &&
          !touchLastPlayed
        ) {
          return prev;
        }
        const next = prev.slice();
        next[idx] = {
          ...book,
          lastPlayedAt: touchLastPlayed ? now : book.lastPlayedAt,
          progress: {
            ...book.progress,
            chapterIndex: clampedCh,
            completedChapters: Array.from(completed),
            percent: computedPct,
          },
        };
        return next;
      });
      if (deltaReadSec > 0) {
        recordListeningDelta(deltaReadSec, typeof markCompleted === 'number');
      }
    },
    [recordListeningDelta]
  );

  const toggleChapterCompleted = useCallback((bookId: string, chIndex: number) => {
    setBooks((prev) => {
      const idx = prev.findIndex((b) => b.id === bookId);
      if (idx === -1) return prev;
      const book = prev[idx];
      const totalChapters = Math.max(1, book.chapters.length);
      if (chIndex < 0 || chIndex >= totalChapters) return prev;
      const completed = new Set(book.progress.completedChapters);
      if (completed.has(chIndex)) completed.delete(chIndex);
      else completed.add(chIndex);
      const now = Date.now();
      const computedPct = Math.min(100, Math.round((completed.size / totalChapters) * 100));
      const next = prev.slice();
      next[idx] = {
        ...book,
        lastPlayedAt: now,
        progress: {
          ...book.progress,
          completedChapters: Array.from(completed).sort((a, b) => a - b),
          percent: computedPct,
        },
      };
      return next;
    });
  }, []);

  const markAllChaptersCompleted = useCallback((bookId: string) => {
    setBooks((prev) => {
      const idx = prev.findIndex((b) => b.id === bookId);
      if (idx === -1) return prev;
      const book = prev[idx];
      const totalChapters = book.chapters.length;
      if (totalChapters === 0) return prev;
      const allCompleted = Array.from({ length: totalChapters }, (_, i) => i);
      const now = Date.now();
      const next = prev.slice();
      next[idx] = {
        ...book,
        lastPlayedAt: now,
        progress: {
          ...book.progress,
          chapterIndex: totalChapters - 1,
          completedChapters: allCompleted,
          percent: 100,
        },
      };
      return next;
    });
  }, []);

  const pushHistoryEntry = useCallback(
    (book: Book, chIndex: number, playMode: PlaybackMode) => {
      setHistory((prev) => appendListeningHistory(prev, book, chIndex, playMode));
    },
    []
  );

  const updateSettings = useCallback((partial: Partial<PlayerSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  const setBookPlaybackRate = useCallback(
    (
      bookId: string,
      rates: { playbackRate?: number; ttsRate?: number; resetToDefault?: boolean }
    ) => {
      if (!bookId) return;
      if (rates.resetToDefault) {
        const clearAudio = rates.playbackRate !== undefined || rates.ttsRate === undefined;
        const clearTts = rates.ttsRate !== undefined || rates.playbackRate === undefined;
        clearBookSavedSpeed(bookId, clearAudio && clearTts ? 'both' : clearAudio ? 'audio' : 'tts');
        setBooks((prev) =>
          prev.map((book) => {
            if (book.id !== bookId) return book;
            const next = { ...book };
            if (clearAudio) delete next.playbackRate;
            if (clearTts) delete next.ttsRate;
            return next;
          })
        );
        return;
      }

      const nextAudio =
        rates.playbackRate !== undefined ? clampAudioPlaybackRate(rates.playbackRate) : undefined;
      const nextTts = rates.ttsRate !== undefined ? clampTtsRate(rates.ttsRate) : undefined;
      if (nextAudio === undefined && nextTts === undefined) return;

      saveBookSpeed(bookId, {
        playbackRate: nextAudio,
        ttsRate: nextTts,
      });
      setBooks((prev) =>
        prev.map((book) => {
          if (book.id !== bookId) return book;
          return {
            ...book,
            ...(nextAudio !== undefined ? { playbackRate: nextAudio } : {}),
            ...(nextTts !== undefined ? { ttsRate: nextTts } : {}),
          };
        })
      );
    },
    []
  );

  // Custom Collections CRUD
  const createCollection = useCallback(
    (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      // Read current collections via ref so toasts fire OUTSIDE the state updater.
      if (collectionsRef.current.includes(clean)) {
        showToast(bi(`书单「${clean}」已存在`, `Collection "${clean}" already exists`), 'warning');
        return;
      }
      setCollections((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
      showToast(bi(`已新建书单「${clean}」`, `Created collection "${clean}"`), 'success');
    },
    [showToast]
  );

  const deleteCollection = useCallback(
    (name: string) => {
      setCollections((prev) => prev.filter((c) => c !== name));
      setBooks((prev) =>
        prev.map((b) =>
          b.collections?.includes(name)
            ? { ...b, collections: b.collections.filter((c) => c !== name) }
            : b
        )
      );
      showToast(bi(`已删除书单「${name}」`, `Deleted collection "${name}"`), 'info');
    },
    [showToast]
  );

  const toggleBookCollection = useCallback(
    (bookId: string, collectionName: string) => {
      setBooks((prev) =>
        prev.map((b) => {
          if (b.id !== bookId) return b;
          const cur = b.collections ?? [];
          const exists = cur.includes(collectionName);
          return {
            ...b,
            collections: exists
              ? cur.filter((c) => c !== collectionName)
              : [...cur, collectionName],
          };
        })
      );
    },
    []
  );

  const batchAddBooksToCollection = useCallback(
    (bookIds: string[], collectionName: string) => {
      if (bookIds.length === 0 || !collectionName.trim()) return;
      const idSet = new Set(bookIds);
      setBooks((prev) =>
        prev.map((b) => {
          if (!idSet.has(b.id)) return b;
          const cur = b.collections ?? [];
          if (cur.includes(collectionName)) return b;
          return { ...b, collections: [...cur, collectionName] };
        })
      );
      showToast(
        bi(
          `已将 ${bookIds.length} 本书加入书单「${collectionName}」`,
          `Added ${bookIds.length} book(s) to "${collectionName}"`
        ),
        'success'
      );
    },
    [showToast]
  );

  const batchSetFavorite = useCallback(
    (bookIds: string[], favorite: boolean) => {
      if (bookIds.length === 0) return;
      const idSet = new Set(bookIds);
      setBooks((prev) =>
        prev.map((b) => (idSet.has(b.id) ? { ...b, isFavorite: favorite } : b))
      );
      showToast(
        favorite
          ? bi(`已收藏 ${bookIds.length} 本书`, `Favorited ${bookIds.length} book(s)`)
          : bi(`已取消 ${bookIds.length} 本书的收藏`, `Unfavorited ${bookIds.length} book(s)`),
        'success'
      );
    },
    [showToast]
  );

  const updateBookMeta = useCallback(
    (
      bookId: string,
      updates: Partial<
        Pick<
          Book,
          | 'title'
          | 'author'
          | 'narrator'
          | 'description'
          | 'tags'
          | 'collections'
          | 'coverUrl'
          | 'copyrightStatus'
          | 'boundVoicePresetId'
          | 'boundVoiceId'
          | 'skipIntroSec'
          | 'skipOutroSec'
          | 'playbackRate'
          | 'ttsRate'
        >
      >
    ) => {
      setBooks((prev) =>
        prev.map((book) => {
          if (book.id !== bookId) return book;
          return {
            ...book,
            ...updates,
            title: updates.title?.trim() || book.title,
            author: updates.author?.trim() || book.author,
            updatedAt: Date.now(),
          };
        })
      );
      if (updates.title?.trim()) {
        const nextTitle = updates.title.trim();
        setNotes((prev) =>
          prev.map((n) => (n.bookId === bookId ? { ...n, bookTitle: nextTitle } : n))
        );
      }
      showToast(bi('已更新书籍信息', 'Book details updated'), 'success');
    },
    [showToast]
  );

  // Play Queue actions
  const enqueueBook = useCallback(
    (bookId: string, chapterIndex?: number) => {
      const book = booksRef.current.find((b) => b.id === bookId);
      if (!book) return;
      const chIdx = chapterIndex ?? book.progress.chapterIndex ?? 0;
      const item: PlayQueueItem = {
        id: generateId('q'),
        bookId,
        chapterIndex: chIdx,
        addedAt: Date.now(),
      };
      setPlayQueue((prev) => [...prev, item]);
      showToast(bi(`已将《${book.title}》加入播放队列`, `Added "${book.title}" to the play queue`), 'success');
    },
    [showToast]
  );

  const playNextInQueue = useCallback(
    (bookId: string, chapterIndex?: number) => {
      const book = booksRef.current.find((b) => b.id === bookId);
      if (!book) return;
      const chIdx = chapterIndex ?? book.progress.chapterIndex ?? 0;
      const item: PlayQueueItem = {
        id: generateId('q'),
        bookId,
        chapterIndex: chIdx,
        addedAt: Date.now(),
      };
      setPlayQueue((prev) => [item, ...prev]);
      showToast(bi(`已将《${book.title}》设为下一首播放`, `"${book.title}" will play next`), 'success');
    },
    [showToast]
  );

  const removeFromQueue = useCallback((itemId: string) => {
    setPlayQueue((prev) => prev.filter((item) => item.id !== itemId));
  }, []);

  const moveQueueItem = useCallback((itemId: string, direction: 'up' | 'down') => {
    setPlayQueue((prev) => {
      const idx = prev.findIndex((item) => item.id === itemId);
      if (idx === -1) return prev;
      const nextIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  }, []);

  const clearQueue = useCallback(() => {
    setPlayQueue([]);
    showToast(bi('已清空播放队列', 'Play queue cleared'), 'info');
  }, [showToast]);

  // Voice Presets actions
  const saveVoicePreset = useCallback(
    (preset: VoicePreset) => {
      setVoicePresets((prev) => {
        const exists = prev.some((p) => p.id === preset.id);
        return exists ? prev.map((p) => (p.id === preset.id ? preset : p)) : [preset, ...prev];
      });
      showToast(bi(`已保存音色预设「${preset.name}」`, `Saved voice preset "${preset.name}"`), 'success');
    },
    [showToast]
  );

  const deleteVoicePreset = useCallback(
    (presetId: string) => {
      setVoicePresets((prev) => prev.filter((p) => p.id !== presetId));
      setBooks((prev) =>
        prev.map((b) =>
          b.boundVoicePresetId === presetId ? { ...b, boundVoicePresetId: undefined } : b
        )
      );
      showToast(bi('已删除该音色预设', 'Voice preset deleted'), 'info');
    },
    [showToast]
  );

  const applyVoicePreset = useCallback(
    (presetId: string) => {
      const preset = voicePresetsRef.current.find((p) => p.id === presetId);
      if (!preset) return;
      updateSettings({
        activeVoicePresetId: preset.id,
        ttsRate: preset.rate,
        ttsPitch: preset.pitch,
        volume: preset.volume,
        ttsVoiceURI: preset.engineId === 'openai-compat' ? settingsRef.current.ttsVoiceURI : preset.voiceId,
        ttsConfig: {
          ...settingsRef.current.ttsConfig,
          primaryEngine: preset.engineId,
          compatDefaultVoice:
            preset.engineId === 'openai-compat' && preset.voiceId
              ? preset.voiceId
              : settingsRef.current.ttsConfig.compatDefaultVoice,
          desktopNeuralVoice:
            preset.engineId === 'desktop-neural' && preset.voiceId
              ? preset.voiceId
              : settingsRef.current.ttsConfig.desktopNeuralVoice,
        },
      });
      showToast(bi(`已启用音色预设「${preset.name}」`, `Activated voice preset "${preset.name}"`), 'success');
    },
    [showToast, updateSettings]
  );

  const bindVoicePresetToBook = useCallback(
    (bookId: string, presetId?: string) => {
      setBooks((prev) =>
        prev.map((b) => (b.id === bookId ? { ...b, boundVoicePresetId: presetId || undefined } : b))
      );
      const book = booksRef.current.find((b) => b.id === bookId);
      const preset = voicePresetsRef.current.find((p) => p.id === presetId);
      if (book) {
        showToast(
          preset
            ? bi(
                `已将《${book.title}》绑定到音色预设「${preset.name}」`,
                `Bound "${book.title}" to voice preset "${preset.name}"`
              )
            : bi(`已取消《${book.title}》的专属音色绑定`, `Removed voice preset binding for "${book.title}"`),
          'success'
        );
      }
    },
    [showToast]
  );

  // Read all slices via refs so 5s dailyStats ticks and history updates never invalidate
  // exportBackupPayload's identity or re-render EchoShelfContext consumers.
  const exportBackupPayload = useCallback(
    async (options?: {
      includeStoredText?: boolean;
      includeSecrets?: boolean;
    }): Promise<EchoShelfBackupPayload> => {
      const currentBooks = booksRef.current;
      let booksForExport = currentBooks;
      if (options?.includeStoredText) {
        // Hydrate all IndexedDB-stored chapter texts in a single readonly transaction.
        const keysToFetch: string[] = [];
        for (const book of currentBooks) {
          for (const ch of book.chapters) {
            if (ch.hasStoredText && ch.textContent === undefined) {
              keysToFetch.push(chapterTextKey(book.id, ch.id));
            }
          }
        }
        const storedMap = await getChapterTexts(keysToFetch).catch(() => new Map<string, string>());
        booksForExport = currentBooks.map((book) => {
          let changed = false;
          const chapters = book.chapters.map((ch) => {
            if (ch.hasStoredText && ch.textContent === undefined) {
              const text = storedMap.get(chapterTextKey(book.id, ch.id));
              if (text !== undefined) {
                changed = true;
                return { ...ch, textContent: text, hasStoredText: false };
              }
            }
            return ch;
          });
          return changed ? { ...book, chapters } : book;
        });
      }
      const { createLibraryBackup } = await import('../storage/libraryBackup');
      return createLibraryBackup({
        books: booksForExport,
        notes: notesRef.current,
        dailyStats: dailyStatsRef.current,
        history: historyRef.current,
        settings: settingsRef.current,
        playQueue: playQueueRef.current,
        voicePresets: voicePresetsRef.current,
        collections: collectionsRef.current,
        includeSecrets: options?.includeSecrets,
      });
    },
    []
  );

  const restoreSeedBooks = useCallback(() => {
    void import('../data/seedBooks').then(({ SEED_PUBLIC_DOMAIN_BOOKS }) => {
      setBooks((prev) => {
        const existingIds = new Set(prev.map((b) => b.id));
        const toAdd = SEED_PUBLIC_DOMAIN_BOOKS.filter((b) => !existingIds.has(b.id)).map((b) => ({
          ...b,
          copyrightStatus: 'public-domain' as const,
        }));
        if (toAdd.length === 0) return prev;
        return [...toAdd, ...prev];
      });
      showToast(bi('已恢复内置公版经典示范书', 'Built-in public-domain demo books restored'), 'success');
    });
  }, [showToast]);

  const toggleFavorite = useCallback((bookId: string) => {
    setBooks((prev) =>
      prev.map((b) => (b.id === bookId ? { ...b, isFavorite: !b.isFavorite } : b))
    );
  }, []);

  const updateNote = useCallback(
    (noteId: string, updates: { note?: string; tag?: string }) => {
      setNotes((prev) =>
        prev.map((n) =>
          n.id === noteId
            ? {
                ...n,
                ...(updates.note !== undefined ? { note: updates.note } : {}),
                ...(updates.tag !== undefined ? { tag: updates.tag.trim() || undefined } : {}),
              }
            : n
        )
      );
      showToast(bi('已保存笔记修改', 'Note updated'), 'success');
    },
    [showToast]
  );

  const deleteNote = useCallback(
    (noteId: string) => {
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      showToast(bi('已删除该条笔记', 'Note deleted'), 'info');
    },
    [showToast]
  );

  return {
    books,
    setBooks,
    booksRef,
    collections,
    setCollections,
    notes,
    setNotes,
    dailyStats,
    setDailyStats,
    history,
    setHistory,
    settings,
    setSettings,
    settingsRef,
    playQueue,
    setPlayQueue,
    playQueueRef,
    voicePresets,
    setVoicePresets,
    voicePresetsRef,
    cachingChapterKey,
    setCachingChapterKey,
    activeBookId,
    setActiveBookId,
    activeBook,
    activeBookRef,
    activeChapterIndex,
    setActiveChapterIndex,
    activeChapter,
    mode,
    setMode,
    recordListeningDelta,
    recordMusicListeningDelta,
    persistProgress,
    syncReadingProgress,
    toggleChapterCompleted,
    markAllChaptersCompleted,
    pushHistoryEntry,
    updateSettings,
    setBookPlaybackRate,
    createCollection,
    deleteCollection,
    toggleBookCollection,
    batchAddBooksToCollection,
    batchSetFavorite,
    updateBookMeta,
    enqueueBook,
    playNextInQueue,
    removeFromQueue,
    moveQueueItem,
    clearQueue,
    saveVoicePreset,
    deleteVoicePreset,
    applyVoicePreset,
    bindVoicePresetToBook,
    exportBackupPayload,
    restoreSeedBooks,
    toggleFavorite,
    updateNote,
    deleteNote,
    storageQuotaExceeded,
    storageErrorDismissed,
    dismissStorageError,
  };
}

export type LibraryStore = ReturnType<typeof useLibraryStore>;
