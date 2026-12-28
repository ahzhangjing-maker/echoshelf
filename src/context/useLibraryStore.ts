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
  createLibraryBackup,
  type EchoShelfBackupPayload,
  loadInitialSnapshot,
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
import { chapterTextKey, getChapterText } from '../storage/mediaDb';
import {
  accumulateDailyStat,
  appendListeningHistory,
  computeBookPercent,
} from './playbackStatsHelpers';
import { generateId, getTodayDateKey } from '../utils/format';
import { SEED_PUBLIC_DOMAIN_BOOKS } from '../data/seedBooks';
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

  const [activeBookId, setActiveBookId] = useState<string | null>(
    () => initial.activeBookId
  );

  const activeBook = useMemo(
    () => books.find((b) => b.id === activeBookId) ?? null,
    [books, activeBookId]
  );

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
  const playQueueRef = useRef<PlayQueueItem[]>(playQueue);
  playQueueRef.current = playQueue;
  const voicePresetsRef = useRef<VoicePreset[]>(voicePresets);
  voicePresetsRef.current = voicePresets;
  const collectionsRef = useRef<string[]>(collections);
  collectionsRef.current = collections;

  // Persist core collections
  useEffect(() => saveBooks(books), [books]);
  useEffect(() => saveCollections(collections), [collections]);
  useEffect(() => saveNotes(notes), [notes]);
  useEffect(() => saveDailyStats(dailyStats), [dailyStats]);
  useEffect(() => saveHistory(history), [history]);
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveActiveBookId(activeBookId), [activeBookId]);
  useEffect(() => savePlayQueue(playQueue), [playQueue]);
  useEffect(() => saveVoicePresets(voicePresets), [voicePresets]);

  const recordListeningDelta = useCallback(
    (deltaSec: number, completedChapter = false) => {
      if (deltaSec <= 0 && !completedChapter) return;
      const today = getTodayDateKey();
      setDailyStats((prev) => accumulateDailyStat(prev, today, deltaSec, completedChapter));
    },
    []
  );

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
      setBooks((prev) =>
        prev.map((book) => {
          if (book.id !== bookId) return book;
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
          return {
            ...book,
            lastPlayedAt: Date.now(),
            progress: {
              chapterIndex: chIndex,
              positionSec: Math.round(posSec),
              sentenceIndex: sentIdx,
              mode: playMode,
              completedChapters: Array.from(completed),
              percent,
            },
          };
        })
      );
    },
    []
  );

  const pushHistoryEntry = useCallback(
    (book: Book, chIndex: number, playMode: PlaybackMode) => {
      setHistory((prev) => appendListeningHistory(prev, book, chIndex, playMode));
    },
    []
  );

  const updateSettings = useCallback((partial: Partial<PlayerSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  // Custom Collections CRUD
  const createCollection = useCallback(
    (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      // Read current collections via ref so toasts fire OUTSIDE the state updater.
      if (collectionsRef.current.includes(clean)) {
        showToast(`书单「${clean}」已存在`, 'warning');
        return;
      }
      setCollections((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
      showToast(`已新建书单「${clean}」`, 'success');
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
      showToast(`已删除书单「${name}」`, 'info');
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
      showToast(`已将 ${bookIds.length} 本书加入书单「${collectionName}」`, 'success');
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
        favorite ? `已收藏 ${bookIds.length} 本书` : `已取消 ${bookIds.length} 本书的收藏`,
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
          | 'skipIntroSec'
          | 'skipOutroSec'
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
      showToast('已更新书籍信息', 'success');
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
      showToast(`已将《${book.title}》加入播放队列`, 'success');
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
      showToast(`已将《${book.title}》设为下一首播放`, 'success');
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
    showToast('已清空播放队列', 'info');
  }, [showToast]);

  // Voice Presets actions
  const saveVoicePreset = useCallback(
    (preset: VoicePreset) => {
      setVoicePresets((prev) => {
        const exists = prev.some((p) => p.id === preset.id);
        return exists ? prev.map((p) => (p.id === preset.id ? preset : p)) : [preset, ...prev];
      });
      showToast(`已保存音色预设「${preset.name}」`, 'success');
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
      showToast('已删除该音色预设', 'info');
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
      showToast(`已启用音色预设「${preset.name}」`, 'success');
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
            ? `已将《${book.title}》绑定到音色预设「${preset.name}」`
            : `已取消《${book.title}》的专属音色绑定`,
          'success'
        );
      }
    },
    [showToast]
  );

  const exportBackupPayload = useCallback(
    async (options?: { includeStoredText?: boolean }): Promise<EchoShelfBackupPayload> => {
      let booksForExport = books;
      if (options?.includeStoredText) {
        // Hydrate IndexedDB-stored chapter texts so the exported JSON is self-contained.
        booksForExport = await Promise.all(
          books.map(async (book) => {
            const chapters = await Promise.all(
              book.chapters.map(async (ch) => {
                if (ch.hasStoredText && ch.textContent === undefined) {
                  const text = await getChapterText(chapterTextKey(book.id, ch.id)).catch(
                    () => null
                  );
                  // Embed as inline text so the restored device does not depend on local IDB.
                  if (text !== null) return { ...ch, textContent: text, hasStoredText: false };
                }
                return ch;
              })
            );
            return { ...book, chapters };
          })
        );
      }
      return createLibraryBackup({
        books: booksForExport,
        notes,
        dailyStats,
        history,
        settings,
        playQueue,
        voicePresets,
        collections,
      });
    },
    [books, collections, dailyStats, history, notes, playQueue, settings, voicePresets]
  );

  const restoreSeedBooks = useCallback(() => {
    setBooks((prev) => {
      const existingIds = new Set(prev.map((b) => b.id));
      const toAdd = SEED_PUBLIC_DOMAIN_BOOKS.filter((b) => !existingIds.has(b.id)).map((b) => ({
        ...b,
        copyrightStatus: 'public-domain' as const,
      }));
      if (toAdd.length === 0) return prev;
      return [...toAdd, ...prev];
    });
    showToast('已恢复内置公版经典示范书', 'success');
  }, [showToast]);

  const toggleFavorite = useCallback((bookId: string) => {
    setBooks((prev) =>
      prev.map((b) => (b.id === bookId ? { ...b, isFavorite: !b.isFavorite } : b))
    );
  }, []);

  const deleteNote = useCallback(
    (noteId: string) => {
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      showToast('已删除该条笔记', 'info');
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
    activeChapterIndex,
    setActiveChapterIndex,
    activeChapter,
    mode,
    setMode,
    recordListeningDelta,
    persistProgress,
    pushHistoryEntry,
    updateSettings,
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
    deleteNote,
    storageQuotaExceeded,
    storageErrorDismissed,
    dismissStorageError,
  };
}

export type LibraryStore = ReturnType<typeof useLibraryStore>;
