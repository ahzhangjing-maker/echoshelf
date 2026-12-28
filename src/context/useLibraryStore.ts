import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Book,
  BookChapter,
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
  loadActiveBookId,
  loadBooks,
  loadCollections,
  loadDailyStats,
  loadHistory,
  loadNotes,
  loadPlayQueue,
  loadSettings,
  loadVoicePresets,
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
import { cachedAudioKey, saveAudioBlob } from '../storage/mediaDb';
import { applyBookChapterEdits } from './bookStateHelpers';
import { accumulateDailyStat, appendListeningHistory } from './playbackStatsHelpers';
import { computeBookPercent } from './contextHelpers';
import { generateId, getTodayDateKey } from '../utils/format';
import { nativeFetch } from '../utils/nativeFetch';
import { SEED_PUBLIC_DOMAIN_BOOKS } from '../data/seedBooks';
import type { ToastCenter } from './useToastCenter';

/**
 * Owns every persisted library-level state slice (books, notes, stats, settings,
 * queue, voice presets, active selection) plus the pure mutations that only
 * touch those slices. Playback, sync and platform modules consume this hook.
 */
export function useLibraryStore(toast: ToastCenter) {
  const { showToast } = toast;

  const [books, setBooks] = useState<Book[]>(() => loadBooks());
  const [collections, setCollections] = useState<string[]>(() => loadCollections());
  const [notes, setNotes] = useState<BookmarkNote[]>(() => loadNotes());
  const [dailyStats, setDailyStats] = useState<DailyListeningStat[]>(() => loadDailyStats());
  const [history, setHistory] = useState<ListeningHistoryEntry[]>(() => loadHistory());
  const [settings, setSettings] = useState<PlayerSettings>(() => loadSettings());
  const [playQueue, setPlayQueue] = useState<PlayQueueItem[]>(() => loadPlayQueue());
  const [voicePresets, setVoicePresets] = useState<VoicePreset[]>(() => loadVoicePresets());
  const [cachingChapterKey, setCachingChapterKey] = useState<string | null>(null);

  const [activeBookId, setActiveBookId] = useState<string | null>(() => {
    const saved = loadActiveBookId();
    const initialBooks = loadBooks();
    if (saved && initialBooks.some((b) => b.id === saved)) return saved;
    return initialBooks[0]?.id ?? null;
  });

  const activeBook = useMemo(
    () => books.find((b) => b.id === activeBookId) ?? null,
    [books, activeBookId]
  );

  const [activeChapterIndex, setActiveChapterIndex] = useState<number>(() => {
    const b = loadBooks().find((x) => x.id === loadActiveBookId()) ?? loadBooks()[0];
    return b?.progress.chapterIndex ?? 0;
  });

  const activeChapter = useMemo(
    () => activeBook?.chapters[activeChapterIndex] ?? null,
    [activeBook, activeChapterIndex]
  );

  const [mode, setMode] = useState<PlaybackMode>(() => {
    const b = loadBooks().find((x) => x.id === loadActiveBookId()) ?? loadBooks()[0];
    return b?.progress.mode ?? 'tts';
  });

  const settingsRef = useRef<PlayerSettings>(settings);
  settingsRef.current = settings;
  const booksRef = useRef<Book[]>(books);
  booksRef.current = books;
  const playQueueRef = useRef<PlayQueueItem[]>(playQueue);
  playQueueRef.current = playQueue;
  const voicePresetsRef = useRef<VoicePreset[]>(voicePresets);
  voicePresetsRef.current = voicePresets;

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
            totalSent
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
      setCollections((prev) => {
        if (prev.includes(clean)) {
          showToast(`书单「${clean}」已存在`, 'warning');
          return prev;
        }
        showToast(`已新建书单「${clean}」`, 'success');
        return [...prev, clean];
      });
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

  const updateBookChapters = useCallback(
    (
      bookId: string,
      updater: (chapters: BookChapter[]) => BookChapter[],
      extra?: Partial<Pick<Book, 'totalDurationSec' | 'sourceKind'>>
    ) => {
      let clampedActiveIdx: number | null = null;
      setBooks((prev) =>
        prev.map((book) => {
          if (book.id !== bookId) return book;
          const updated = applyBookChapterEdits(book, updater, extra);
          if (book.id === activeBookId) {
            clampedActiveIdx = Math.min(activeChapterIndex, Math.max(0, updated.chapters.length - 1));
          }
          return updated;
        })
      );
      if (clampedActiveIdx !== null && clampedActiveIdx !== activeChapterIndex) {
        setActiveChapterIndex(clampedActiveIdx);
      }
    },
    [activeBookId, activeChapterIndex]
  );

  const attachChapterAudioBlob = useCallback(
    async (bookId: string, chapterIndex: number, blob: Blob, durationSec?: number) => {
      const targetBook = booksRef.current.find((b) => b.id === bookId);
      const targetChapter = targetBook?.chapters[chapterIndex];
      if (!targetBook || !targetChapter) return;
      const key = cachedAudioKey(bookId, targetChapter.id);
      await saveAudioBlob(key, blob);
      updateBookChapters(bookId, (chapters) =>
        chapters.map((ch, idx) =>
          idx === chapterIndex
            ? {
                ...ch,
                cachedAudioKey: key,
                durationSec: durationSec ?? ch.durationSec,
              }
            : ch
        )
      );
    },
    [updateBookChapters]
  );

  const cacheChapterAudio = useCallback(
    async (bookId: string, chapterIndex: number): Promise<boolean> => {
      const targetBook = booksRef.current.find((b) => b.id === bookId);
      const chapter = targetBook?.chapters[chapterIndex];
      if (!targetBook || !chapter || !chapter.audioUrl) {
        showToast('当前章节不支持远程离线缓存', 'warning');
        return false;
      }
      const cacheTag = `${bookId}:${chapterIndex}`;
      setCachingChapterKey(cacheTag);
      try {
        const res = await nativeFetch(chapter.audioUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (blob.size < 1024) throw new Error('下载内容为空');
        await attachChapterAudioBlob(bookId, chapterIndex, blob);
        showToast(`已离线缓存「${chapter.title}」（${(blob.size / 1024 / 1024).toFixed(1)} MB）`, 'success');
        return true;
      } catch (err) {
        showToast(
          `离线缓存失败：${err instanceof Error ? err.message : '音频源不支持跨域抓取'}`,
          'error'
        );
        return false;
      } finally {
        setCachingChapterKey(null);
      }
    },
    [attachChapterAudioBlob, showToast]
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

  const exportBackupPayload = useCallback((): EchoShelfBackupPayload => {
    return createLibraryBackup({
      books,
      notes,
      dailyStats,
      history,
      settings,
      playQueue,
      voicePresets,
      collections,
    });
  }, [books, collections, dailyStats, history, notes, playQueue, settings, voicePresets]);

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
    updateBookChapters,
    attachChapterAudioBlob,
    cacheChapterAudio,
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
  };
}

export type LibraryStore = ReturnType<typeof useLibraryStore>;
