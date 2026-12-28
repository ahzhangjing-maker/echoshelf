import { useCallback } from 'react';
import type { Book, BookmarkNote } from '../types/book';
import { cleanupBookMedia, type EchoShelfBackupPayload } from '../storage/libraryStore';
import {
  mergeBooksByRecency,
  mergeDailyStatsMax,
  mergeHistoryUnique,
  mergeNotesUnique,
  mergeVoicePresetsUnique,
  preserveLocalSecretsOnReplace,
} from './backupHelpers';
import { formatTime, generateId } from '../utils/format';
import type { LibraryStore } from './useLibraryStore';
import type { UiShell } from './useUiShell';
import type { PlaybackEngine } from './usePlaybackEngine';
import type { PlaybackControls } from './usePlaybackControls';
import type { ChapterPipeline } from './useChapterPipeline';

/**
 * Library mutations that need to coordinate playback/UI (removing books, adding
 * books, restoring backups, notes tied to the current playback position).
 */
export function useLibraryActions(
  store: LibraryStore,
  ui: UiShell,
  engine: PlaybackEngine,
  pipeline: ChapterPipeline,
  controls: PlaybackControls
) {
  const {
    activeBook,
    activeBookId,
    setActiveBookId,
    activeChapter,
    activeChapterIndex,
    setActiveChapterIndex,
    setBooks,
    setNotes,
    setDailyStats,
    setHistory,
    setSettings,
    setPlayQueue,
    setVoicePresets,
    setCollections,
    booksRef,
    playQueueRef,
    mode,
  } = store;
  const { showToast, openImmersivePlayer, setIsPlayerExpanded } = ui;
  const {
    stopAllEngines,
    audioRef,
    setSentences,
    setCurrentSentenceIndex,
    setCurrentTime,
    setDuration,
    sentences,
    currentTimeRef,
    currentSentenceIndexRef,
  } = engine;
  const { loadChapterResources } = pipeline;
  const { playBook } = controls;

  const batchRemoveBooks = useCallback(
    async (bookIds: string[]) => {
      if (bookIds.length === 0) return;
      const idSet = new Set(bookIds);
      const targets = booksRef.current.filter((b) => idSet.has(b.id));
      const remaining = booksRef.current.filter((b) => !idSet.has(b.id));
      if (activeBookId && idSet.has(activeBookId)) {
        stopAllEngines();
        const nextBook = remaining[0] ?? null;
        setActiveBookId(nextBook?.id ?? null);
        if (nextBook) {
          const nextIdx = Math.min(
            nextBook.progress.chapterIndex,
            Math.max(0, nextBook.chapters.length - 1)
          );
          setActiveChapterIndex(nextIdx);
          void loadChapterResources(nextBook, nextIdx, nextBook.progress.mode, {
            positionSec: nextBook.progress.positionSec,
            sentenceIndex: nextBook.progress.sentenceIndex,
            autoPlay: false,
          });
        } else {
          setIsPlayerExpanded(false);
          setSentences([]);
          setCurrentSentenceIndex(0);
          setCurrentTime(0);
          setDuration(0);
          if (audioRef.current) audioRef.current.src = '';
        }
      }
      for (const t of targets) {
        await cleanupBookMedia(t);
      }
      setBooks(remaining);
      setNotes((prev) => prev.filter((n) => !idSet.has(n.bookId)));
      setPlayQueue((prev) => prev.filter((q) => !idSet.has(q.bookId)));
      showToast(`已批量移出 ${targets.length} 本书籍`, 'info');
    },
    [activeBookId, loadChapterResources, showToast, stopAllEngines]
  );

  const addBook = useCallback(
    (book: Book, autoPlay = false) => {
      setBooks((prev) => [book, ...prev]);
      showToast(`已将《${book.title}》加入书架`, 'success');
      if (autoPlay) {
        setActiveBookId(book.id);
        setActiveChapterIndex(0);
        openImmersivePlayer();
        void loadChapterResources(book, 0, book.progress.mode, {
          positionSec: 0,
          sentenceIndex: 0,
          autoPlay: true,
        });
      }
    },
    [loadChapterResources, openImmersivePlayer, showToast]
  );

  const playQueueItem = useCallback(
    (itemId: string) => {
      const item = playQueueRef.current.find((q) => q.id === itemId);
      if (!item) return;
      setPlayQueue((prev) => prev.filter((q) => q.id !== itemId));
      playBook(item.bookId, {
        chapterIndex: item.chapterIndex,
        autoPlay: true,
        expandPlayer: true,
      });
    },
    [playBook]
  );

  const restoreBackupPayload = useCallback(
    (payload: EchoShelfBackupPayload, strategy: 'merge' | 'replace') => {
      stopAllEngines();
      if (strategy === 'replace') {
        setBooks(payload.books);
        setNotes(payload.notes);
        setDailyStats(payload.dailyStats);
        setHistory(payload.history);
        setSettings((prev) => preserveLocalSecretsOnReplace(prev, payload.settings));
        if (payload.playQueue) setPlayQueue(payload.playQueue);
        if (payload.voicePresets && payload.voicePresets.length > 0) {
          setVoicePresets(payload.voicePresets);
        }
        if (payload.collections && payload.collections.length > 0) {
          setCollections(payload.collections);
        }
        setActiveBookId(payload.books[0]?.id ?? null);
        showToast(`已覆盖恢复 ${payload.books.length} 本书与 ${payload.notes.length} 条笔记`, 'success');
        return;
      }

      setBooks((prev) => mergeBooksByRecency(prev, payload.books));
      setNotes((prev) => mergeNotesUnique(prev, payload.notes));
      setDailyStats((prev) => mergeDailyStatsMax(prev, payload.dailyStats));
      setHistory((prev) => mergeHistoryUnique(prev, payload.history));
      if (payload.voicePresets && payload.voicePresets.length > 0) {
        setVoicePresets((prev) => mergeVoicePresetsUnique(prev, payload.voicePresets!));
      }
      if (payload.collections && payload.collections.length > 0) {
        setCollections((prev) => Array.from(new Set([...prev, ...payload.collections!])));
      }
      showToast(`已合并恢复 ${payload.books.length} 本书与 ${payload.notes.length} 条笔记`, 'success');
    },
    [showToast, stopAllEngines]
  );

  const removeBook = useCallback(
    async (bookId: string) => {
      const target = booksRef.current.find((b) => b.id === bookId);
      if (!target) return;
      const remaining = booksRef.current.filter((b) => b.id !== bookId);

      if (activeBookId === bookId) {
        stopAllEngines();
        const nextBook = remaining[0] ?? null;
        setActiveBookId(nextBook?.id ?? null);
        if (nextBook) {
          const nextIdx = Math.min(
            nextBook.progress.chapterIndex,
            Math.max(0, nextBook.chapters.length - 1)
          );
          setActiveChapterIndex(nextIdx);
          void loadChapterResources(nextBook, nextIdx, nextBook.progress.mode, {
            positionSec: nextBook.progress.positionSec,
            sentenceIndex: nextBook.progress.sentenceIndex,
            autoPlay: false,
          });
        } else {
          setIsPlayerExpanded(false);
          setSentences([]);
          setCurrentSentenceIndex(0);
          setCurrentTime(0);
          setDuration(0);
          if (audioRef.current) audioRef.current.src = '';
        }
      }
      await cleanupBookMedia(target);
      setBooks(remaining);
      setNotes((prev) => prev.filter((n) => n.bookId !== bookId));
      setPlayQueue((prev) => prev.filter((q) => q.bookId !== bookId));
      showToast(`已从书架移除《${target.title}》`, 'info');
    },
    [activeBookId, loadChapterResources, showToast, stopAllEngines]
  );

  const addNote = useCallback(
    (noteText: string, tag?: string, customExcerpt?: string): BookmarkNote | null => {
      if (!activeBook || !activeChapter) return null;
      const excerpt =
        customExcerpt ??
        (sentences[currentSentenceIndexRef.current] ||
          `${activeChapter.title} · ${formatTime(currentTimeRef.current)}`);

      const newNote: BookmarkNote = {
        id: generateId('note'),
        bookId: activeBook.id,
        bookTitle: activeBook.title,
        chapterIndex: activeChapterIndex,
        chapterTitle: activeChapter.title,
        mode,
        positionSec: Math.round(currentTimeRef.current),
        sentenceIndex: currentSentenceIndexRef.current,
        excerpt,
        note: noteText.trim(),
        tag: tag?.trim() || undefined,
        createdAt: Date.now(),
      };
      setNotes((prev) => [newNote, ...prev]);
      showToast('已保存书签与听书笔记', 'success');
      return newNote;
    },
    [
      activeBook,
      activeChapter,
      activeChapterIndex,
      mode,
      sentences,
      showToast,
    ]
  );

  const jumpToNote = useCallback(
    (note: BookmarkNote) => {
      playBook(note.bookId, {
        chapterIndex: note.chapterIndex,
        positionSec: note.positionSec,
        sentenceIndex: note.sentenceIndex,
        mode: note.mode,
        autoPlay: true,
        expandPlayer: true,
      });
    },
    [playBook]
  );

  return {
    batchRemoveBooks,
    addBook,
    playQueueItem,
    restoreBackupPayload,
    removeBook,
    addNote,
    jumpToNote,
  };
}

export type LibraryActions = ReturnType<typeof useLibraryActions>;
