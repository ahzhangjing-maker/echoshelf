import type React from 'react';
import { createContext, useContext, useMemo } from 'react';
import {
  PlaybackProgressContext,
  PlaybackSentenceContext,
  type PlaybackProgressValue,
} from './PlaybackProgressContext';
import { ToastStateContext } from './ToastContext';
import { ListeningStatsContext } from './ListeningStatsContext';
import type { EchoShelfContextValue } from './contextTypes';
import { useToastCenter } from './useToastCenter';
import { useLibraryStore } from './useLibraryStore';
import { useUiShell } from './useUiShell';
import { usePlaybackEngine } from './usePlaybackEngine';
import { useChapterPipeline } from './useChapterPipeline';
import { usePlaybackControls } from './usePlaybackControls';
import { useLibraryActions } from './useLibraryActions';
import { useWebDavAutoSync } from './useWebDavAutoSync';
import { usePlatformBridge } from './usePlatformBridge';

export type { AbLoopState, PlayBookOptions } from './contextTypes';

const EchoShelfContext = createContext<EchoShelfContextValue | null>(null);

/**
 * Composition root for the EchoShelf domain modules.
 *
 * The former 2,600-line god component is now assembled from focused hooks:
 *   - useToastCenter        toast queue (isolated in ToastStateContext)
 *   - useLibraryStore       persisted library state + pure mutations (+ ListeningStatsContext)
 *   - useUiShell            navigation / theme / locale / mini-bar
 *   - usePlaybackEngine     audio + TTS engine, chapter loading, timers
 *   - usePlaybackControls   stable user-intent callbacks (ref-backed tick reads)
 *   - useLibraryActions     cross-cutting library mutations that touch playback
 *   - useWebDavAutoSync     background WebDAV scheduler
 *   - usePlatformBridge     tray / Android / Media Session / shortcuts
 *
 * High-frequency slices are exposed through dedicated contexts so unrelated
 * consumers do not re-render:
 *   - PlaybackProgressContext  currentTime / duration / sentence / sleep countdown
 *   - ToastStateContext        toast list
 *   - ListeningStatsContext    dailyStats / history
 */
export const EchoShelfProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const toast = useToastCenter();
  const store = useLibraryStore(toast);
  const ui = useUiShell(store.settings, toast);
  const engine = usePlaybackEngine(store, ui);
  const pipeline = useChapterPipeline(store, ui, engine);
  const controls = usePlaybackControls(store, ui, engine, pipeline);
  const actions = useLibraryActions(store, ui, engine, pipeline, controls);
  useWebDavAutoSync(store, ui);
  usePlatformBridge(store, ui, engine, controls);

  const {
    activeTab,
    setActiveTab,
    openImmersivePlayer,
    closeImmersivePlayer,
    isPlayerExpanded,
    setIsPlayerExpanded,
    readerBookId,
    openBookReader,
    closeBookReader,
    resolvedTheme,
    resolvedLocale,
    t,
    showFloatingMiniBar,
    toggleFloatingMiniBar,
    showToast,
    dismissToast,
    openQuickNoteModal,
    setOpenQuickNoteModal,
  } = ui;
  const {
    books,
    collections,
    notes,
    settings,
    playQueue,
    voicePresets,
    updateSettings,
    setBookPlaybackRate,
    createCollection,
    deleteCollection,
    toggleBookCollection,
    batchAddBooksToCollection,
    batchSetFavorite,
    updateBookMeta,
    toggleFavorite,
    syncReadingProgress,
    toggleChapterCompleted,
    markAllChaptersCompleted,
    recordMusicListeningDelta,
    exportBackupPayload,
    enqueueBook,
    playNextInQueue,
    removeFromQueue,
    moveQueueItem,
    clearQueue,
    cachingChapterKey,
    saveVoicePreset,
    deleteVoicePreset,
    applyVoicePreset,
    bindVoicePresetToBook,
    activeBook,
    activeChapter,
    activeChapterIndex,
    mode,
    restoreSeedBooks,
    updateNote,
    deleteNote,
    storageQuotaExceeded,
    storageErrorDismissed,
    dismissStorageError,
  } = store;
  const {
    canUseAudio,
    canUseTts,
    isPlaying,
    isLoadingChapter,
    playerError,
    sentences,
    availableVoices,
    sleepTimer,
    abLoop,
    isCurrentAudioCorsSafe,
    effectivePlaybackRate,
    effectiveTtsRate,
    autoRampBonus,
  } = engine;
  const {
    updateBookChapters,
    attachChapterAudioBlob,
    cacheChapterAudio,
    uncacheChapterAudio,
    batchRemoveBooks,
    addBook,
    removeBook,
    addNote,
    jumpToNote,
    restoreBackupPayload,
    importSingleBookBundle,
    playQueueItem,
  } = actions;
  const {
    playBook,
    togglePlay,
    pause,
    seekAudio,
    skipBy,
    jumpToSentence,
    selectChapter,
    nextChapter,
    prevChapter,
    switchMode,
    setSleepTimer,
    setLoopPointA,
    setLoopPointB,
    clearAbLoop,
  } = controls;

  const value: EchoShelfContextValue = useMemo(
    () => ({
      // UI shell
      activeTab,
      setActiveTab,
      openImmersivePlayer,
      closeImmersivePlayer,
      isPlayerExpanded,
      setIsPlayerExpanded,
      readerBookId,
      openBookReader,
      closeBookReader,
      resolvedTheme,
      resolvedLocale,
      t,
      showFloatingMiniBar,
      toggleFloatingMiniBar,
      showToast,
      dismissToast,
      openQuickNoteModal,
      setOpenQuickNoteModal,
      // Library data
      books,
      collections,
      notes,
      settings,
      playQueue,
      voicePresets,
      updateSettings,
      // Collections & batch ops
      createCollection,
      deleteCollection,
      toggleBookCollection,
      batchAddBooksToCollection,
      batchSetFavorite,
      batchRemoveBooks,
      // Library mutations
      addBook,
      restoreSeedBooks,
      updateBookMeta,
      setBookPlaybackRate,
      updateBookChapters,
      attachChapterAudioBlob,
      removeBook,
      toggleFavorite,
      syncReadingProgress,
      toggleChapterCompleted,
      markAllChaptersCompleted,
      addNote,
      updateNote,
      deleteNote,
      jumpToNote,
      recordMusicListeningDelta,
      exportBackupPayload,
      restoreBackupPayload,
      importSingleBookBundle,
      // Play queue
      enqueueBook,
      playNextInQueue,
      removeFromQueue,
      moveQueueItem,
      clearQueue,
      playQueueItem,
      // Offline cache
      cachingChapterKey,
      cacheChapterAudio,
      uncacheChapterAudio,
      // Voice presets
      saveVoicePreset,
      deleteVoicePreset,
      applyVoicePreset,
      bindVoicePresetToBook,
      // Active player state
      activeBook,
      activeChapter,
      activeChapterIndex,
      mode,
      canUseAudio,
      canUseTts,
      isPlaying,
      isLoadingChapter,
      playerError,
      sentences,
      availableVoices,
      sleepTimer,
      abLoop,
      isCurrentAudioCorsSafe,
      effectivePlaybackRate,
      effectiveTtsRate,
      autoRampBonus,
      // Storage persistence health (P0-02)
      storageQuotaExceeded,
      storageErrorDismissed,
      dismissStorageError,
      // Player actions
      playBook,
      togglePlay,
      pause,
      seekAudio,
      skipBy,
      jumpToSentence,
      selectChapter,
      nextChapter,
      prevChapter,
      switchMode,
      setSleepTimer,
      setLoopPointA,
      setLoopPointB,
      clearAbLoop,
    }),
    [
      activeTab,
      setActiveTab,
      openImmersivePlayer,
      closeImmersivePlayer,
      isPlayerExpanded,
      setIsPlayerExpanded,
      readerBookId,
      openBookReader,
      closeBookReader,
      resolvedTheme,
      resolvedLocale,
      t,
      showFloatingMiniBar,
      toggleFloatingMiniBar,
      showToast,
      dismissToast,
      openQuickNoteModal,
      setOpenQuickNoteModal,
      books,
      collections,
      notes,
      settings,
      playQueue,
      voicePresets,
      updateSettings,
      createCollection,
      deleteCollection,
      toggleBookCollection,
      batchAddBooksToCollection,
      batchSetFavorite,
      batchRemoveBooks,
      addBook,
      restoreSeedBooks,
      updateBookMeta,
      setBookPlaybackRate,
      updateBookChapters,
      attachChapterAudioBlob,
      removeBook,
      toggleFavorite,
      syncReadingProgress,
      toggleChapterCompleted,
      markAllChaptersCompleted,
      addNote,
      updateNote,
      deleteNote,
      jumpToNote,
      recordMusicListeningDelta,
      exportBackupPayload,
      restoreBackupPayload,
      importSingleBookBundle,
      enqueueBook,
      playNextInQueue,
      removeFromQueue,
      moveQueueItem,
      clearQueue,
      playQueueItem,
      cachingChapterKey,
      cacheChapterAudio,
      uncacheChapterAudio,
      saveVoicePreset,
      deleteVoicePreset,
      applyVoicePreset,
      bindVoicePresetToBook,
      activeBook,
      activeChapter,
      activeChapterIndex,
      mode,
      canUseAudio,
      canUseTts,
      isPlaying,
      isLoadingChapter,
      playerError,
      sentences,
      availableVoices,
      sleepTimer,
      abLoop,
      isCurrentAudioCorsSafe,
      effectivePlaybackRate,
      effectiveTtsRate,
      autoRampBonus,
      storageQuotaExceeded,
      storageErrorDismissed,
      dismissStorageError,
      playBook,
      togglePlay,
      pause,
      seekAudio,
      skipBy,
      jumpToSentence,
      selectChapter,
      nextChapter,
      prevChapter,
      switchMode,
      setSleepTimer,
      setLoopPointA,
      setLoopPointB,
      clearAbLoop,
    ]
  );

  const progressValue: PlaybackProgressValue = useMemo(
    () => ({
      currentTime: engine.currentTime,
      duration: engine.duration,
      currentSentenceIndex: engine.currentSentenceIndex,
      sleepRemainingSec: engine.sleepRemainingSec,
    }),
    [engine.currentSentenceIndex, engine.currentTime, engine.duration, engine.sleepRemainingSec]
  );

  const toastStateValue = useMemo(
    () => ({ toasts: toast.toasts, dismissToast: toast.dismissToast }),
    [toast.toasts, toast.dismissToast]
  );

  const statsValue = useMemo(
    () => ({ dailyStats: store.dailyStats, history: store.history }),
    [store.dailyStats, store.history]
  );

  return (
    <EchoShelfContext.Provider value={value}>
      <ToastStateContext.Provider value={toastStateValue}>
        <ListeningStatsContext.Provider value={statsValue}>
          <PlaybackSentenceContext.Provider value={engine.currentSentenceIndex}>
            <PlaybackProgressContext.Provider value={progressValue}>
              {children}
            </PlaybackProgressContext.Provider>
          </PlaybackSentenceContext.Provider>
        </ListeningStatsContext.Provider>
      </ToastStateContext.Provider>
    </EchoShelfContext.Provider>
  );
};

export function useEchoShelf(): EchoShelfContextValue {
  const ctx = useContext(EchoShelfContext);
  if (!ctx) throw new Error('useEchoShelf must be used within EchoShelfProvider');
  return ctx;
}
