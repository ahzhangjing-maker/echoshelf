import { bi } from '../i18n/bilingual';
import { useCallback } from 'react';
import type { Book, BookChapter, BookmarkNote } from '../types/book';
import {
  cleanupBookMedia,
  cleanupBooksMedia,
  cleanupChapterMediaDiff,
  cleanupOrphanedMedia,
  restoreLyricsOffsetsFromBackup,
  restoreMusicBackupSlice,
  type EchoShelfBackupPayload,
} from '../storage/libraryStore';
import { restoreBookSpeedMap } from './bookSpeedHelpers';
import {
  cachedAudioKey,
  chapterTextKey,
  deleteAudioBlob,
  saveAudioBlob,
  saveChapterTexts,
} from '../storage/mediaDb';
import type { SingleBookBundlePayload } from '../storage/singleBookBundle';
import { upsertParagraphHighlight } from '../reader/readerPrefs';
import {
  applyBookChapterEdits,
  chapterPlaybackContentChanged,
  mapChapterIndexAfterEdit,
} from './bookStateHelpers';
import { formatTime, generateId } from '../utils/format';
import { nativeFetch } from '../utils/nativeFetch';
import type { LibraryStore } from './useLibraryStore';
import type { UiShell } from './useUiShell';
import type { PlaybackEngine } from './usePlaybackEngine';
import type { PlaybackControls } from './usePlaybackControls';
import type { ChapterPipeline } from './useChapterPipeline';

/**
 * Library mutations that need to coordinate playback/UI (removing books, adding
 * books, chapter edits/media cache, restoring backups, notes tied to playback).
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
    setCachingChapterKey,
    mode,
  } = store;
  const { showToast, openImmersivePlayer, openBookReader, setIsPlayerExpanded } = ui;
  const {
    stopAllEngines,
    clearActiveMedia,
    isPlaying,
    hydratedRef,
    sentences,
    currentTimeRef,
    currentSentenceIndexRef,
  } = engine;
  const { loadChapterResources } = pipeline;
  const { playBook } = controls;

  const updateBookChapters = useCallback(
    (
      bookId: string,
      updater: (chapters: BookChapter[]) => BookChapter[],
      extra?: Partial<Pick<Book, 'totalDurationSec' | 'sourceKind'>>
    ) => {
      const prevBook = booksRef.current.find((b) => b.id === bookId);
      const nextBook = prevBook ? applyBookChapterEdits(prevBook, updater, extra) : null;

      setBooks((prev) =>
        prev.map((book) => {
          if (book.id !== bookId) return book;
          if (nextBook && book === prevBook) return nextBook;
          return applyBookChapterEdits(book, updater, extra);
        })
      );

      if (!prevBook || !nextBook) return;

      // Remap notes / play queue chapter indexes by stable chapter id (not clamping).
      setNotes((prev) =>
        prev.map((note) => {
          if (note.bookId !== bookId) return note;
          const mapped = mapChapterIndexAfterEdit(
            prevBook.chapters,
            nextBook.chapters,
            note.chapterIndex
          );
          const mappedTitle = nextBook.chapters[mapped]?.title ?? note.chapterTitle;
          if (mapped === note.chapterIndex && mappedTitle === note.chapterTitle) return note;
          return { ...note, chapterIndex: mapped, chapterTitle: mappedTitle };
        })
      );
      setPlayQueue((prev) =>
        prev.map((item) => {
          if (item.bookId !== bookId) return item;
          const mapped = mapChapterIndexAfterEdit(
            prevBook.chapters,
            nextBook.chapters,
            item.chapterIndex
          );
          return mapped === item.chapterIndex ? item : { ...item, chapterIndex: mapped };
        })
      );

      if (activeBookId === bookId) {
        const nextIdx = nextBook.progress.chapterIndex;
        if (nextIdx !== activeChapterIndex) {
          setActiveChapterIndex(nextIdx);
        }
        const prevActive = prevBook.chapters[activeChapterIndex];
        const nextActive = nextBook.chapters[nextIdx];
        if (chapterPlaybackContentChanged(prevActive, nextActive)) {
          // Active chapter was deleted/merged or its text/audio changed: reload it immediately.
          void loadChapterResources(nextBook, nextIdx, nextBook.progress.mode, {
            positionSec: nextBook.progress.positionSec,
            sentenceIndex: nextBook.progress.sentenceIndex,
            autoPlay: isPlaying,
          });
        }
      }

      // Remove IDB media orphaned by chapter deletion / merge / reorder / text-in-DB -> inline.
      const otherBooks = booksRef.current.filter((b) => b.id !== bookId);
      void cleanupChapterMediaDiff(bookId, prevBook.chapters, nextBook.chapters, otherBooks).catch(
        () => {}
      );
    },
    [activeBookId, activeChapterIndex, booksRef, isPlaying, loadChapterResources, setBooks, setNotes, setPlayQueue]
  );

  const attachChapterAudioBlob = useCallback(
    async (bookId: string, chapterIndex: number, blob: Blob, durationSec?: number) => {
      const targetBook = booksRef.current.find((b) => b.id === bookId);
      const targetChapter = targetBook?.chapters[chapterIndex];
      if (!targetBook || !targetChapter) return;
      // Key the write by stable chapter id so concurrent edits that shift indexes cannot
      // attach the blob to the wrong chapter.
      const chapterId = targetChapter.id;
      const key = cachedAudioKey(bookId, chapterId);
      await saveAudioBlob(key, blob);

      const stillExists = booksRef.current.some(
        (b) => b.id === bookId && b.chapters.some((ch) => ch.id === chapterId)
      );
      if (!stillExists) {
        // Chapter was deleted while the blob was being saved; don't leave an orphan behind.
        await deleteAudioBlob(key).catch(() => {});
        return;
      }

      updateBookChapters(bookId, (chapters) =>
        chapters.map((ch) =>
          ch.id === chapterId
            ? {
                ...ch,
                cachedAudioKey: key,
                durationSec: durationSec ?? ch.durationSec,
              }
            : ch
        )
      );
    },
    [booksRef, updateBookChapters]
  );

  const cacheChapterAudio = useCallback(
    async (bookId: string, chapterIndex: number): Promise<boolean> => {
      const targetBook = booksRef.current.find((b) => b.id === bookId);
      const chapter = targetBook?.chapters[chapterIndex];
      if (!targetBook || !chapter || !chapter.audioUrl) {
        showToast(bi('当前章节不支持远程离线缓存', 'This chapter has no remote audio to cache offline'), 'warning');
        return false;
      }
      const cacheTag = `${bookId}:${chapterIndex}`;
      setCachingChapterKey(cacheTag);
      try {
        const res = await nativeFetch(chapter.audioUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (blob.size < 1024) throw new Error(bi('下载内容为空', 'Downloaded content is empty'));
        await attachChapterAudioBlob(bookId, chapterIndex, blob);
        showToast(
          bi(
            `已离线缓存「${chapter.title}」（${(blob.size / 1024 / 1024).toFixed(1)} MB）`,
            `Cached "${chapter.title}" offline (${(blob.size / 1024 / 1024).toFixed(1)} MB)`
          ),
          'success'
        );
        return true;
      } catch (err) {
        showToast(
          bi(
            `离线缓存失败：${err instanceof Error ? err.message : '音频源不支持跨域抓取'}`,
            `Offline cache failed: ${err instanceof Error ? err.message : 'audio source does not allow cross-origin fetch'}`
          ),
          'error'
        );
        return false;
      } finally {
        setCachingChapterKey(null);
      }
    },
    [attachChapterAudioBlob, booksRef, setCachingChapterKey, showToast]
  );

  const uncacheChapterAudio = useCallback(
    async (bookId: string, chapterIndex: number): Promise<boolean> => {
      const targetBook = booksRef.current.find((b) => b.id === bookId);
      const chapter = targetBook?.chapters[chapterIndex];
      // Never delete cachedAudioKey if no remote audioUrl exists (protects local-only audio).
      if (!targetBook || !chapter || !chapter.audioUrl || !chapter.cachedAudioKey) return false;
      const keyToDelete = chapter.cachedAudioKey;
      const chapterId = chapter.id;
      try {
        await deleteAudioBlob(keyToDelete).catch(() => {});
        updateBookChapters(bookId, (chapters) =>
          chapters.map((ch) =>
            ch.id === chapterId ? { ...ch, cachedAudioKey: undefined } : ch
          )
        );
        showToast(
          bi(`已移除「${chapter.title}」离线缓存`, `Removed offline cache for "${chapter.title}"`),
          'info'
        );
        return true;
      } catch {
        return false;
      }
    },
    [booksRef, showToast, updateBookChapters]
  );

  const batchRemoveBooks = useCallback(
    async (bookIds: string[]) => {
      if (bookIds.length === 0) return;
      const idSet = new Set(bookIds);
      const targets = booksRef.current.filter((b) => idSet.has(b.id));
      const remaining = booksRef.current.filter((b) => !idSet.has(b.id));
      if (activeBookId && idSet.has(activeBookId)) {
        const nextBook = remaining[0] ?? null;
        setActiveBookId(nextBook?.id ?? null);
        if (nextBook) {
          stopAllEngines();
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
          clearActiveMedia();
          setIsPlayerExpanded(false);
          setActiveChapterIndex(0);
        }
      }
      await cleanupBooksMedia(targets, remaining);
      // Functional update avoids overwriting concurrent changes / resurrecting deleted books.
      setBooks((prev) => prev.filter((b) => !idSet.has(b.id)));
      setNotes((prev) => prev.filter((n) => !idSet.has(n.bookId)));
      setPlayQueue((prev) => prev.filter((q) => !idSet.has(q.bookId)));
      showToast(bi(`已批量移出 ${targets.length} 本书籍`, `Removed ${targets.length} book(s) from the shelf`), 'info');
    },
    [
      activeBookId,
      booksRef,
      clearActiveMedia,
      loadChapterResources,
      setActiveBookId,
      setActiveChapterIndex,
      setBooks,
      setNotes,
      setPlayQueue,
      setIsPlayerExpanded,
      showToast,
      stopAllEngines,
    ]
  );

  const addBook = useCallback(
    (book: Book, autoPlay = false) => {
      setBooks((prev) => [{ ...book, updatedAt: book.updatedAt ?? Date.now() }, ...prev]);
      showToast(bi(`已将《${book.title}》加入书架`, `Added "${book.title}" to your shelf`), 'success');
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
    [
      loadChapterResources,
      openImmersivePlayer,
      setActiveBookId,
      setActiveChapterIndex,
      setBooks,
      showToast,
    ]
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
    [playBook, playQueueRef, setPlayQueue]
  );

  const restoreBackupPayload = useCallback(
    async (payload: EchoShelfBackupPayload, strategy: 'merge' | 'replace') => {
      stopAllEngines();
      const [
        { restoreReaderBackupSlice },
        { attachAbsTokenToBooks },
        {
          mergeBooksByRecency,
          mergeDailyStatsMax,
          mergeHistoryUnique,
          mergeNotesUnique,
          mergeVoicePresetsUnique,
          preserveLocalSecretsOnReplace,
        },
      ] = await Promise.all([
        import('../reader/readerPrefs'),
        import('../sources/audiobookshelfProvider'),
        import('./backupHelpers'),
      ]);
      restoreReaderBackupSlice(payload.readerState, strategy);
      restoreBookSpeedMap(payload.bookSpeeds, strategy);
      restoreLyricsOffsetsFromBackup(payload.lyricsOffsets, strategy);
      restoreMusicBackupSlice(payload.musicSync, strategy);
      // Re-attach the local Audiobookshelf token to any sanitized ABS books so a restored
      // backup (where ?token= was stripped on export) stays playable when a server is configured.
      const incomingBooks = attachAbsTokenToBooks(
        payload.books,
        store.settingsRef.current.audiobookshelfConfig
      );
      if (strategy === 'replace') {
        setBooks(incomingBooks);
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
        const firstBook = incomingBooks[0] ?? null;
        setActiveBookId(firstBook?.id ?? null);
        hydratedRef.current = true;
        if (firstBook) {
          // Force-reload the restored first book: stops old audio, clears stale transcript /
          // object URLs and loads the restored chapter without auto-playing.
          const firstIdx = Math.min(
            firstBook.progress.chapterIndex,
            Math.max(0, firstBook.chapters.length - 1)
          );
          setActiveChapterIndex(firstIdx);
          void loadChapterResources(firstBook, firstIdx, firstBook.progress.mode, {
            positionSec: firstBook.progress.positionSec,
            sentenceIndex: firstBook.progress.sentenceIndex,
            autoPlay: false,
          });
        } else {
          clearActiveMedia();
          setActiveChapterIndex(0);
        }
        // Old library media that the restored snapshot no longer references must not linger in IDB.
        void cleanupOrphanedMedia(incomingBooks).catch(() => {});
        showToast(
          bi(
            `已覆盖恢复 ${payload.books.length} 本书与 ${payload.notes.length} 条笔记`,
            `Restored ${payload.books.length} book(s) and ${payload.notes.length} note(s) (replaced)`
          ),
          'success'
        );
        return;
      }

      setBooks((prev) => mergeBooksByRecency(prev, incomingBooks));
      setNotes((prev) => mergeNotesUnique(prev, payload.notes));
      setDailyStats((prev) => mergeDailyStatsMax(prev, payload.dailyStats));
      setHistory((prev) => mergeHistoryUnique(prev, payload.history));
      if (payload.voicePresets && payload.voicePresets.length > 0) {
        setVoicePresets((prev) => mergeVoicePresetsUnique(prev, payload.voicePresets!));
      }
      if (payload.collections && payload.collections.length > 0) {
        setCollections((prev) => Array.from(new Set([...prev, ...payload.collections!])));
      }
      showToast(
        bi(
          `已合并恢复 ${payload.books.length} 本书与 ${payload.notes.length} 条笔记`,
          `Merged ${payload.books.length} book(s) and ${payload.notes.length} note(s)`
        ),
        'success'
      );
    },
    [
      clearActiveMedia,
      hydratedRef,
      loadChapterResources,
      setActiveBookId,
      setActiveChapterIndex,
      setBooks,
      setCollections,
      setDailyStats,
      setHistory,
      setNotes,
      setPlayQueue,
      setSettings,
      setVoicePresets,
      showToast,
      stopAllEngines,
      store.settingsRef,
    ]
  );

  const removeBook = useCallback(
    async (bookId: string) => {
      const target = booksRef.current.find((b) => b.id === bookId);
      if (!target) return;
      const remaining = booksRef.current.filter((b) => b.id !== bookId);

      if (activeBookId === bookId) {
        const nextBook = remaining[0] ?? null;
        setActiveBookId(nextBook?.id ?? null);
        if (nextBook) {
          stopAllEngines();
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
          clearActiveMedia();
          setIsPlayerExpanded(false);
          setActiveChapterIndex(0);
        }
      }
      await cleanupBookMedia(target, remaining);
      setBooks((prev) => prev.filter((b) => b.id !== bookId));
      setNotes((prev) => prev.filter((n) => n.bookId !== bookId));
      setPlayQueue((prev) => prev.filter((q) => q.bookId !== bookId));
      showToast(bi(`已从书架移除《${target.title}》`, `Removed "${target.title}" from your shelf`), 'info');
    },
    [
      activeBookId,
      booksRef,
      clearActiveMedia,
      loadChapterResources,
      setActiveBookId,
      setActiveChapterIndex,
      setBooks,
      setNotes,
      setPlayQueue,
      setIsPlayerExpanded,
      showToast,
      stopAllEngines,
    ]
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
      showToast(bi('已保存书签与听书笔记', 'Bookmark and note saved'), 'success');
      return newNote;
    },
    [
      activeBook,
      activeChapter,
      activeChapterIndex,
      mode,
      sentences,
      showToast,
      currentSentenceIndexRef,
      currentTimeRef,
      setNotes,
    ]
  );

  const jumpToNote = useCallback(
    (note: BookmarkNote) => {
      if (note.mode === 'tts') {
        openBookReader(note.bookId);
        return;
      }
      playBook(note.bookId, {
        chapterIndex: note.chapterIndex,
        positionSec: note.positionSec,
        sentenceIndex: note.sentenceIndex,
        mode: note.mode,
        autoPlay: true,
        expandPlayer: true,
      });
    },
    [openBookReader, playBook]
  );

  const importSingleBookBundle = useCallback(
    async (bundle: SingleBookBundlePayload) => {
      const textEntries: Array<[string, string]> = [];
      for (const [chId, text] of Object.entries(bundle.chapterTexts)) {
        if (text) textEntries.push([chapterTextKey(bundle.book.id, chId), text]);
      }
      if (textEntries.length > 0) {
        await saveChapterTexts(textEntries);
      }
      for (const hl of bundle.highlights) {
        upsertParagraphHighlight({
          bookId: bundle.book.id,
          chapterIndex: hl.chapterIndex,
          paragraphIndex: hl.paragraphIndex,
          text: hl.text,
          color: hl.color,
          note: hl.note,
        });
      }
      if (bundle.notes.length > 0) {
        setNotes((prev) => {
          const existingIds = new Set(prev.map((n) => n.id));
          const incoming = bundle.notes.filter((n) => !existingIds.has(n.id));
          return incoming.length > 0 ? [...incoming, ...prev] : prev;
        });
      }
      if (bundle.pronunciationRules.length > 0) {
        setSettings((prev) => {
          const existing = prev.pronunciationRules ?? [];
          const existingKeys = new Set(
            existing.map((r) => `${r.scope ?? ''}::${r.pattern}`)
          );
          const incoming = bundle.pronunciationRules.filter(
            (r) => !existingKeys.has(`${r.scope ?? ''}::${r.pattern}`)
          );
          if (incoming.length === 0) return prev;
          return {
            ...prev,
            pronunciationRules: [...existing, ...incoming],
          };
        });
      }
      addBook(bundle.book, false);
    },
    [addBook, setNotes, setSettings]
  );

  return {
    updateBookChapters,
    attachChapterAudioBlob,
    cacheChapterAudio,
    uncacheChapterAudio,
    batchRemoveBooks,
    addBook,
    playQueueItem,
    restoreBackupPayload,
    importSingleBookBundle,
    removeBook,
    addNote,
    jumpToNote,
  };
}

export type LibraryActions = ReturnType<typeof useLibraryActions>;
