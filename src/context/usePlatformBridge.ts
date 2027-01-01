import { bi } from '../i18n/bilingual';
import { useCallback, useEffect, useRef } from 'react';
import {
  emitMiniBarState,
  listenDesktopTrayActions,
  listenMiniBarStateRequests,
  syncDesktopCloseToTray,
  type NativeTrayAction,
} from '../utils/desktopBridge';
import {
  dispatchActiveMediaAction,
  updateMediaChannelState,
} from './activeMediaChannel';
import {
  listenMobileMediaActions,
  stopAndroidMediaNotification,
  updateAndroidMediaNotification,
} from '../player/androidMediaControl';
import { clearNativeNowPlaying, syncNativeNowPlaying } from '../utils/nativeBridgeIos';
import { isTauriDesktop } from '../utils/nativeFetch';
import { formatTime } from '../utils/format';
import { translate } from '../i18n';
import { matchesShortcut } from './contextHelpers';
import type { LibraryStore } from './useLibraryStore';
import type { UiShell } from './useUiShell';
import type { PlaybackEngine } from './usePlaybackEngine';
import type { PlaybackControls } from './usePlaybackControls';

/**
 * Platform integration: desktop tray / mini-bar sync, Android foreground media
 * notification & media-button bridge, Media Session API and global shortcuts.
 */
export function usePlatformBridge(
  store: LibraryStore,
  ui: UiShell,
  engine: PlaybackEngine,
  controls: PlaybackControls
) {
  const {
    activeBook,
    activeBookRef,
    activeChapter,
    mode,
    settings,
    settingsRef,
    updateSettings,
    setBookPlaybackRate,
  } = store;
  const {
    activeTab,
    openImmersivePlayer,
    closeImmersivePlayer,
    isPlayerExpanded,
    setIsPlayerExpanded,
    readerBookId,
    openQuickNoteModal,
    setOpenQuickNoteModal,
    resolvedTheme,
    resolvedLocale,
    showToast,
  } = ui;
  const {
    currentSentenceIndexRef,
    currentTimeRef,
    durationRef,
    currentTime,
    duration,
    currentSentenceIndex,
    sentences,
    isPlaying,
    effectivePlaybackRateRef,
    effectiveTtsRateRef,
    resetAutoRamp,
  } = engine;
  const { togglePlay, prevChapter, nextChapter, pause, skipBy, seekAudio, startCurrentPlayback } =
    controls;

  // Sync Desktop Close-to-Tray preference to Rust Tauri backend
  useEffect(() => {
    void syncDesktopCloseToTray(settings.closeToTray);
  }, [settings.closeToTray]);

  // Desktop System Tray + Global Media Hotkeys + Floating Mini-Bar & Android Foreground Media Service wiring
  const nativeActionHandlersRef = useRef({
    togglePlay,
    play: startCurrentPlayback,
    prevChapter,
    nextChapter,
    pause,
    skipBy,
    seekAudio,
  });
  nativeActionHandlersRef.current = {
    togglePlay,
    play: startCurrentPlayback,
    prevChapter,
    nextChapter,
    pause,
    skipBy,
    seekAudio,
  };

  const broadcastMiniBarState = useCallback(() => {
    if (!isTauriDesktop()) return;
    const book = activeBook;
    const ch = activeChapter;
    const curSent = sentences[currentSentenceIndexRef.current];
    const subtitle =
      curSent ||
      (ch
        ? `${ch.title} · ${formatTime(currentTimeRef.current)} / ${formatTime(durationRef.current)}`
        : translate(resolvedLocale, 'mini.readySubtitle'));
    void emitMiniBarState({
      title: book?.title || translate(resolvedLocale, 'mini.title'),
      chapterTitle: ch?.title || translate(resolvedLocale, 'mini.readyChapter'),
      subtitle,
      isPlaying,
      theme: resolvedTheme,
      accentHex: settings.customAccentHex,
      percent: book?.progress.percent ?? 0,
      locale: resolvedLocale,
    });
  }, [
    activeBook,
    activeChapter,
    isPlaying,
    resolvedTheme,
    resolvedLocale,
    sentences,
    settings.customAccentHex,
  ]);

  const broadcastMiniBarStateRef = useRef(broadcastMiniBarState);
  broadcastMiniBarStateRef.current = broadcastMiniBarState;

  useEffect(() => {
    broadcastMiniBarState();
  }, [broadcastMiniBarState, currentSentenceIndex]);

  // Keep unified active media channel synced for book/podcast playback + OS media hotkeys
  useEffect(() => {
    updateMediaChannelState('book', {
      hasItem: Boolean(activeBook),
      isPlaying,
      lastPlayedAt: activeBook?.lastPlayedAt ?? 0,
      handlers: {
        togglePlay: () => nativeActionHandlersRef.current.togglePlay(),
        play: () => {
          void nativeActionHandlersRef.current.play();
        },
        pause: () => nativeActionHandlersRef.current.pause(),
        prev: () => nativeActionHandlersRef.current.prevChapter(),
        next: () => nativeActionHandlersRef.current.nextChapter(),
        skipBack: () => nativeActionHandlersRef.current.skipBy(-settingsRef.current.skipBackSec),
        skipForward: () => nativeActionHandlersRef.current.skipBy(settingsRef.current.skipForwardSec),
        seekTo: (sec) => nativeActionHandlersRef.current.seekAudio(sec),
      },
    });
  }, [activeBook?.id, activeBook?.lastPlayedAt, isPlaying]);

  useEffect(() => {
    return () => {
      updateMediaChannelState('book', { isPlaying: false, handlers: null });
    };
  }, []);

  useEffect(() => {
    const dispatch = (action: NativeTrayAction, position?: number) => {
      dispatchActiveMediaAction(action, position);
    };
    let disposed = false;
    let unlistenDesktop: (() => void) | null = null;
    let unlistenAndroid: (() => void) | null = null;
    let unlistenMiniReq: (() => void) | null = null;
    // If a listener resolves after unmount (React StrictMode double-invoke), release it immediately.
    const track = (promise: Promise<() => void>, assign: (fn: () => void) => void) => {
      void promise.then((fn) => {
        if (disposed) {
          try {
            fn();
          } catch {
            // ignore
          }
        } else {
          assign(fn);
        }
      });
    };
    track(listenDesktopTrayActions(dispatch), (fn) => {
      unlistenDesktop = fn;
    });
    track(listenMobileMediaActions(dispatch), (fn) => {
      unlistenAndroid = fn;
    });
    track(listenMiniBarStateRequests(() => broadcastMiniBarStateRef.current()), (fn) => {
      unlistenMiniReq = fn;
    });
    return () => {
      disposed = true;
      unlistenDesktop?.();
      unlistenAndroid?.();
      unlistenMiniReq?.();
    };
  }, []);

  const hasPlayedOnceRef = useRef(false);
  useEffect(() => {
    if (isPlaying) {
      hasPlayedOnceRef.current = true;
    }
    if (!activeBook || !activeChapter) {
      if (hasPlayedOnceRef.current) {
        void stopAndroidMediaNotification();
        clearNativeNowPlaying();
      }
      return;
    }
    if (!hasPlayedOnceRef.current) return;
    void updateAndroidMediaNotification({
      title: activeBook.title,
      subtitle: `${activeChapter.title} · ${activeBook.author}`,
      isPlaying,
    });
    const rate =
      mode === 'audio' ? effectivePlaybackRateRef.current : effectiveTtsRateRef.current;
    syncNativeNowPlaying({
      title: activeChapter.title || activeBook.title,
      artist: activeBook.author || activeBook.title,
      album: activeBook.title,
      duration:
        Number.isFinite(durationRef.current) && durationRef.current > 0 ? durationRef.current : 1,
      elapsedTime:
        Number.isFinite(currentTimeRef.current) && currentTimeRef.current >= 0
          ? currentTimeRef.current
          : 0,
      rate: Math.max(0.5, Math.min(3, rate || 1)),
      isPlaying,
      artworkUrl: activeBook.coverUrl,
    });
    // Depend on the displayed fields instead of the whole book/chapter objects, which are
    // replaced on every ~3s progress tick and would re-post the notification constantly.
  }, [
    activeBook?.id,
    activeBook?.title,
    activeBook?.author,
    activeBook?.coverUrl,
    activeChapter?.id,
    activeChapter?.title,
    isPlaying,
    mode,
  ]);

  // Media Session API integration (lock-screen & hardware media keys)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    if (!activeBook || !activeChapter) {
      try {
        ms.metadata = null;
        ms.playbackState = 'none';
      } catch {
        // ignore
      }
      return;
    }
    try {
      if (typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title: activeChapter.title,
          artist: activeBook.author,
          album: activeBook.title,
          artwork: activeBook.coverUrl
            ? [{ src: activeBook.coverUrl, sizes: '512x512', type: 'image/jpeg' }]
            : [{ src: `${import.meta.env.BASE_URL}icons/icon-512.png`, sizes: '512x512', type: 'image/png' }],
        });
      }
      ms.playbackState = isPlaying ? 'playing' : 'paused';
      ms.setActionHandler('play', () => void nativeActionHandlersRef.current.play());
      ms.setActionHandler('pause', () => nativeActionHandlersRef.current.pause());
      ms.setActionHandler('seekbackward', () =>
        nativeActionHandlersRef.current.skipBy(-settingsRef.current.skipBackSec)
      );
      ms.setActionHandler('seekforward', () =>
        nativeActionHandlersRef.current.skipBy(settingsRef.current.skipForwardSec)
      );
      ms.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
          nativeActionHandlersRef.current.seekAudio(details.seekTime);
        }
      });
      ms.setActionHandler('previoustrack', () => nativeActionHandlersRef.current.prevChapter());
      ms.setActionHandler('nexttrack', () => nativeActionHandlersRef.current.nextChapter());
    } catch {
      // MediaSession partially unsupported in some browsers/WebViews
    }
  }, [
    activeBook?.id,
    activeBook?.title,
    activeBook?.author,
    activeBook?.coverUrl,
    activeChapter?.id,
    activeChapter?.title,
    isPlaying,
  ]);

  const mediaSessionSecond = Math.floor(currentTime);
  const lastIosSyncRef = useRef<{ sec: number; dur: number; rate: number; at: number }>({
    sec: -1,
    dur: -1,
    rate: -1,
    at: 0,
  });

  // Keep OS lock-screen / Control Center scrub bar in sync at ~1Hz during audiobook playback
  useEffect(() => {
    if (!activeBook || !activeChapter || !Number.isFinite(duration) || duration <= 0) {
      return;
    }
    const rate =
      mode === 'audio' ? effectivePlaybackRateRef.current : effectiveTtsRateRef.current;
    const clampedRate = Math.max(0.25, Math.min(4, rate || 1));
    const clampedPos = Math.max(0, Math.min(mediaSessionSecond, duration));

    // Sync iOS MPNowPlayingInfoCenter when duration first arrives, rate changes, user seeks/skips,
    // or every ~5s to keep lock-screen scrub bar accurate without flooding the native bridge.
    if (hasPlayedOnceRef.current) {
      const prev = lastIosSyncRef.current;
      const jumped = prev.sec >= 0 && Math.abs(clampedPos - prev.sec) >= 3;
      const durChanged = Math.abs(duration - prev.dur) >= 1;
      const rateChanged = Math.abs(clampedRate - prev.rate) >= 0.01;
      const now = Date.now();
      if (jumped || durChanged || rateChanged || now - prev.at >= 5000) {
        lastIosSyncRef.current = { sec: clampedPos, dur: duration, rate: clampedRate, at: now };
        syncNativeNowPlaying({
          title: activeChapter.title || activeBook.title,
          artist: activeBook.author || activeBook.title,
          album: activeBook.title,
          duration,
          elapsedTime: clampedPos,
          rate: Math.max(0.5, Math.min(3, clampedRate)),
          isPlaying,
          artworkUrl: activeBook.coverUrl,
        });
      }
    }

    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !isPlaying) return;
    const ms = navigator.mediaSession;
    if (typeof ms.setPositionState !== 'function') return;
    try {
      ms.setPositionState({
        duration,
        playbackRate: clampedRate,
        position: clampedPos,
      });
    } catch {
      // ignore invalid position state
    }
  }, [
    activeBook?.id,
    activeBook?.title,
    activeBook?.author,
    activeBook?.coverUrl,
    activeChapter?.id,
    activeChapter?.title,
    mediaSessionSecond,
    duration,
    isPlaying,
    mode,
  ]);

  // Customizable global keyboard shortcuts when not typing in form controls.
  // Read playback handlers through nativeActionHandlersRef and track `hasActiveBook`
  // so 3s progress ticks never tear down and re-register the global keydown listener.
  const hasActiveBook = Boolean(activeBook);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Escape') {
        if (openQuickNoteModal) {
          setOpenQuickNoteModal(false);
        } else if (isPlayerExpanded) {
          setIsPlayerExpanded(false);
        }
        return;
      }
      // Let BookReaderModal handle its own navigation keys without triggering audio playback,
      // and let MusicPlayerContext handle transport shortcuts when on the Music view.
      if (readerBookId || activeTab === 'music') return;
      const sc = settingsRef.current.shortcuts;
      if (matchesShortcut(e, sc.togglePlay)) {
        e.preventDefault();
        dispatchActiveMediaAction('toggle-play');
      } else if (matchesShortcut(e, sc.skipBack)) {
        e.preventDefault();
        nativeActionHandlersRef.current.skipBy(-settingsRef.current.skipBackSec);
      } else if (matchesShortcut(e, sc.skipForward)) {
        e.preventDefault();
        nativeActionHandlersRef.current.skipBy(settingsRef.current.skipForwardSec);
      } else if (matchesShortcut(e, sc.quickBookmark)) {
        if (hasActiveBook) {
          e.preventDefault();
          setOpenQuickNoteModal(true);
        }
      } else if (matchesShortcut(e, sc.speedUp)) {
        const key = mode === 'audio' ? 'playbackRate' : 'ttsRate';
        const cur = mode === 'audio' ? effectivePlaybackRateRef.current : effectiveTtsRateRef.current;
        const next = Math.min(mode === 'audio' ? 3 : 2.5, Math.round((cur + 0.25) * 100) / 100);
        resetAutoRamp();
        if (activeBookRef.current) {
          setBookPlaybackRate(activeBookRef.current.id, { [key]: next });
        } else {
          updateSettings({ [key]: next });
        }
        showToast(bi(`语速/倍速：${next}x`, `Speed: ${next}x`), 'info');
      } else if (matchesShortcut(e, sc.speedDown)) {
        const key = mode === 'audio' ? 'playbackRate' : 'ttsRate';
        const cur = mode === 'audio' ? effectivePlaybackRateRef.current : effectiveTtsRateRef.current;
        const next = Math.max(0.5, Math.round((cur - 0.25) * 100) / 100);
        resetAutoRamp();
        if (activeBookRef.current) {
          setBookPlaybackRate(activeBookRef.current.id, { [key]: next });
        } else {
          updateSettings({ [key]: next });
        }
        showToast(bi(`语速/倍速：${next}x`, `Speed: ${next}x`), 'info');
      } else if (matchesShortcut(e, sc.toggleImmersive)) {
        if (hasActiveBook) {
          e.preventDefault();
          if (activeTab === 'player') closeImmersivePlayer();
          else openImmersivePlayer();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    closeImmersivePlayer,
    hasActiveBook,
    isPlayerExpanded,
    mode,
    openImmersivePlayer,
    openQuickNoteModal,
    readerBookId,
    showToast,
    updateSettings,
  ]);
}
