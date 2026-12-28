import { bi } from '../i18n/bilingual';
import { useCallback } from 'react';
import type { PlaybackMode, SleepTimerMode } from '../types/book';
import { computeSmartRewindTarget } from '../utils/audioPlaybackHelpers';
import { formatTime } from '../utils/format';
import { getBookSavedSpeed } from './bookSpeedHelpers';
import type { PlayBookOptions } from './contextTypes';
import type { LibraryStore } from './useLibraryStore';
import type { UiShell } from './useUiShell';
import type { PlaybackEngine } from './usePlaybackEngine';
import type { ChapterPipeline } from './useChapterPipeline';

/**
 * Playback controls / user intents layered on top of the engine. All callbacks
 * read high-frequency tick values (currentTime, duration, sentence index) via
 * refs so their identities stay stable across ticks — the main EchoShelf context
 * value therefore never changes while audio is playing.
 */
export function usePlaybackControls(
  store: LibraryStore,
  ui: UiShell,
  engine: PlaybackEngine,
  pipeline: ChapterPipeline
) {
  const {
    activeBook,
    activeChapter,
    activeChapterIndex,
    setActiveBookId,
    setActiveChapterIndex,
    mode,
    setMode,
    settingsRef,
    booksRef,
    updateSettings,
    persistProgress,
    pushHistoryEntry,
  } = store;
  const { openImmersivePlayer, showToast } = ui;
  const {
    audioRef,
    audioProcessorRef,
    activeChapterBoundsRef,
    lastPausedAtRef,
    retryCountRef,
    currentTimeRef,
    durationRef,
    currentSentenceIndexRef,
    sentences,
    setCurrentSentenceIndex,
    setCurrentTime,
    setPlayerError,
    setIsPlaying,
    isPlaying,
    canUseAudio,
    canUseTts,
    setSleepTimerState,
    setAbLoop,
    abLoopRef,
    stopAllEngines,
    loadTokenRef,
  } = engine;
  const { startTtsFrom, loadChapterResources } = pipeline;
  const pause = useCallback(() => {
    lastPausedAtRef.current = Date.now();
    stopAllEngines();
    if (activeBook) {
      const relPos =
        mode === 'audio' && audioRef.current
          ? Math.max(0, audioRef.current.currentTime - activeChapterBoundsRef.current.startSec)
          : currentTimeRef.current;
      persistProgress(
        activeBook.id,
        activeChapterIndex,
        mode,
        relPos,
        durationRef.current,
        currentSentenceIndexRef.current,
        sentences.length
      );
    }
  }, [
    activeBook,
    activeChapterIndex,
    mode,
    persistProgress,
    sentences.length,
    stopAllEngines,
  ]);

  const startCurrentPlayback = useCallback(async () => {
    if (!activeBook || !activeChapter) return;
    setPlayerError(null);
    retryCountRef.current = 0;
    pushHistoryEntry(activeBook, activeChapterIndex, mode);

    if (mode === 'audio') {
      const audio = audioRef.current;
      if (!audio || !audio.src) {
        if (canUseTts) {
          setMode('tts');
          // Actually start TTS instead of only changing the mode state.
          if (sentences.length > 0) {
            startTtsFrom(
              activeBook,
              activeChapterIndex,
              activeChapter,
              sentences,
              currentSentenceIndexRef.current
            );
          } else {
            void loadChapterResources(activeBook, activeChapterIndex, 'tts', {
              positionSec: currentTimeRef.current,
              sentenceIndex: currentSentenceIndexRef.current,
              autoPlay: true,
            });
          }
          return;
        }
        setPlayerError(bi('当前章节没有音频流。', 'This chapter has no audio stream.'));
        return;
      }
      const token = loadTokenRef.current;
      try {
        // Smart Rewind: if paused for >= 5 minutes, gently rewind N seconds to restore context
        const rewind = computeSmartRewindTarget({
          pausedAtMs: lastPausedAtRef.current,
          nowMs: Date.now(),
          currentTimeSec: audio.currentTime,
          chapterStartSec: activeChapterBoundsRef.current.startSec,
          smartRewindSec: settingsRef.current.smartRewindSec ?? 8,
        });
        lastPausedAtRef.current = null;
        if (rewind.shouldRewind) {
          audio.currentTime = rewind.targetSec;
          setCurrentTime(Math.max(0, rewind.targetSec - activeChapterBoundsRef.current.startSec));
          showToast(bi(`久停续播：已自动智能回退 ${rewind.rewoundBySec} 秒`, `Welcome back — rewound ${rewind.rewoundBySec}s`), 'info');
        }
        audio.volume = settingsRef.current.volume;
        audio.defaultPlaybackRate = settingsRef.current.playbackRate;
        audio.playbackRate = settingsRef.current.playbackRate;
        audioProcessorRef.current.applyConfig({
          voiceBoost: settingsRef.current.voiceBoost,
          trimSilence: settingsRef.current.trimSilence,
          baseRate: settingsRef.current.playbackRate,
        });
        await audio.play();
        if (token === loadTokenRef.current) {
          setIsPlaying(true);
        }
      } catch {
        if (token === loadTokenRef.current) {
          setIsPlaying(false);
          setPlayerError(
            canUseTts
              ? bi(
                  '无法播放远程音频流，建议切换至「TTS 文稿朗读」模式体验。',
                  'Cannot play the remote audio stream — try switching to TTS reading.'
                )
              : bi(
                  '音频播放被浏览器拦截或加载失败，请再试一次。',
                  'Playback was blocked or failed to load — please try again.'
                )
          );
        }
      }
    } else {
      if (sentences.length === 0) {
        setPlayerError(bi('当前章节暂无文本可供 TTS 朗读。', 'This chapter has no text available for TTS.'));
        return;
      }
      startTtsFrom(
        activeBook,
        activeChapterIndex,
        activeChapter,
        sentences,
        currentSentenceIndexRef.current
      );
    }
  }, [
    activeBook,
    activeChapter,
    activeChapterIndex,
    canUseTts,
    loadChapterResources,
    mode,
    pushHistoryEntry,
    sentences,
    startTtsFrom,
  ]);

  const togglePlay = useCallback(() => {
    if (isPlaying) pause();
    else void startCurrentPlayback();
  }, [isPlaying, pause, startCurrentPlayback]);

  const playBook = useCallback(
    (bookId: string, opts?: PlayBookOptions) => {
      const target = booksRef.current.find((b) => b.id === bookId);
      if (!target) return;
      const chIdx = Math.min(
        opts?.chapterIndex ?? target.progress.chapterIndex,
        Math.max(0, target.chapters.length - 1)
      );
      const targetMode = opts?.mode ?? target.progress.mode;
      const posSec =
        opts?.positionSec !== undefined
          ? opts.positionSec
          : chIdx === target.progress.chapterIndex
            ? target.progress.positionSec
            : 0;
      const sentIdx =
        opts?.sentenceIndex !== undefined
          ? opts.sentenceIndex
          : chIdx === target.progress.chapterIndex
            ? target.progress.sentenceIndex
            : 0;

      setActiveBookId(target.id);
      setActiveChapterIndex(chIdx);
      const savedSpeed = getBookSavedSpeed(target.id);
      if (savedSpeed) {
        const patch: { playbackRate?: number; ttsRate?: number } = {};
        if (
          savedSpeed.playbackRate !== undefined &&
          savedSpeed.playbackRate !== settingsRef.current.playbackRate
        ) {
          patch.playbackRate = savedSpeed.playbackRate;
        }
        if (
          savedSpeed.ttsRate !== undefined &&
          savedSpeed.ttsRate !== settingsRef.current.ttsRate
        ) {
          patch.ttsRate = savedSpeed.ttsRate;
        }
        if (patch.playbackRate !== undefined || patch.ttsRate !== undefined) {
          updateSettings(patch);
        }
      }
      if (opts?.expandPlayer) {
        openImmersivePlayer();
      }

      void loadChapterResources(target, chIdx, targetMode, {
        positionSec: posSec,
        sentenceIndex: sentIdx,
        autoPlay: opts?.autoPlay ?? true,
      });
    },
    [loadChapterResources, openImmersivePlayer, settingsRef, updateSettings]
  );

  const seekAudio = useCallback(
    (sec: number) => {
      const audio = audioRef.current;
      if (!audio || mode !== 'audio') return;
      const bounds = activeChapterBoundsRef.current;
      const maxDur =
        bounds.endSec !== undefined
          ? Math.max(0, bounds.endSec - bounds.startSec)
          : durationRef.current || Math.max(0, (audio.duration || 0) - bounds.startSec);
      const clamped = Math.max(0, Math.min(sec, maxDur));
      audio.currentTime = bounds.startSec + clamped;
      setCurrentTime(clamped);
    },
    [mode]
  );

  const skipBy = useCallback(
    (deltaSec: number) => {
      if (mode === 'audio') {
        seekAudio(currentTimeRef.current + deltaSec);
      } else if (sentences.length > 0) {
        const step = deltaSec > 0 ? 1 : -1;
        const nextIdx = Math.max(
          0,
          Math.min(sentences.length - 1, currentSentenceIndexRef.current + step)
        );
        setCurrentSentenceIndex(nextIdx);
        if (activeBook && activeChapter) {
          persistProgress(
            activeBook.id,
            activeChapterIndex,
            'tts',
            0,
            activeChapter.durationSec ?? 0,
            nextIdx,
            sentences.length
          );
          if (isPlaying) {
            startTtsFrom(activeBook, activeChapterIndex, activeChapter, sentences, nextIdx);
          }
        }
      }
    },
    [
      activeBook,
      activeChapter,
      activeChapterIndex,
      isPlaying,
      mode,
      persistProgress,
      seekAudio,
      sentences,
      startTtsFrom,
    ]
  );

  const jumpToSentence = useCallback(
    (index: number, autoPlay = true) => {
      if (!activeBook || !activeChapter || sentences.length === 0) return;
      const clamped = Math.max(0, Math.min(index, sentences.length - 1));
      setCurrentSentenceIndex(clamped);

      if (mode === 'audio' && durationRef.current > 0) {
        const targetSec = (clamped / sentences.length) * durationRef.current;
        seekAudio(targetSec);
        return;
      }

      if (autoPlay || isPlaying) {
        setMode('tts');
        startTtsFrom(activeBook, activeChapterIndex, activeChapter, sentences, clamped);
      }
    },
    [
      activeBook,
      activeChapter,
      activeChapterIndex,
      isPlaying,
      mode,
      seekAudio,
      sentences,
      startTtsFrom,
    ]
  );

  const selectChapter = useCallback(
    (chapterIndex: number, autoPlay = true) => {
      if (!activeBook) return;
      const clamped = Math.max(0, Math.min(chapterIndex, activeBook.chapters.length - 1));
      setActiveChapterIndex(clamped);
      void loadChapterResources(activeBook, clamped, mode, {
        positionSec: 0,
        sentenceIndex: 0,
        autoPlay,
      });
    },
    [activeBook, loadChapterResources, mode]
  );

  const nextChapter = useCallback(() => {
    if (!activeBook) return;
    if (activeChapterIndex + 1 < activeBook.chapters.length) {
      selectChapter(activeChapterIndex + 1, isPlaying);
    } else {
      showToast(bi('已经是最后一章了', 'This is already the last chapter'), 'info');
    }
  }, [activeBook, activeChapterIndex, isPlaying, selectChapter, showToast]);

  const prevChapter = useCallback(() => {
    if (!activeBook) return;
    if (activeChapterIndex > 0) {
      selectChapter(activeChapterIndex - 1, isPlaying);
    } else {
      showToast(bi('已经是第一章了', 'This is already the first chapter'), 'info');
    }
  }, [activeBook, activeChapterIndex, isPlaying, selectChapter, showToast]);

  const switchMode = useCallback(
    (targetMode: PlaybackMode) => {
      if (!activeBook || !activeChapter || targetMode === mode) return;
      if (targetMode === 'audio' && !canUseAudio) {
        showToast(bi('当前章节仅包含文稿，无法切换到原声音频', 'This chapter only has text — no original audio to switch to'), 'warning');
        return;
      }
      if (targetMode === 'tts' && !canUseTts) {
        showToast(bi('当前章节没有文稿文本，无法切换到 TTS 朗读', 'This chapter has no text — cannot switch to TTS reading'), 'warning');
        return;
      }
      const wasPlaying = isPlaying;
      stopAllEngines();
      setMode(targetMode);
      setPlayerError(null);
      if (wasPlaying) {
        void loadChapterResources(activeBook, activeChapterIndex, targetMode, {
          positionSec: currentTimeRef.current,
          sentenceIndex: currentSentenceIndexRef.current,
          autoPlay: true,
        });
      }
    },
    [
      activeBook,
      activeChapter,
      activeChapterIndex,
      canUseAudio,
      canUseTts,
      isPlaying,
      loadChapterResources,
      mode,
      showToast,
      stopAllEngines,
    ]
  );

  const setSleepTimer = useCallback(
    (timer: SleepTimerMode) => {
      setSleepTimerState(timer);
      if (timer.type === 'off') showToast(bi('已关闭睡眠定时', 'Sleep timer off'), 'info');
      else if (timer.type === 'end-of-chapter')
        showToast(bi('已设置：播完本章后自动暂停', 'Sleep timer set: pause after this chapter'), 'success');
      else
        showToast(
          bi(`已设置睡眠定时：${timer.totalMinutes} 分钟后暂停`, `Sleep timer set: pause in ${timer.totalMinutes} min`),
          'success'
        );
    },
    [showToast]
  );

  // A-B Loop controls (works in both Audio seconds & TTS sentence ranges)
  const setLoopPointA = useCallback(() => {
    if (mode === 'audio') {
      const pt = Math.max(0, Math.round(currentTimeRef.current * 10) / 10);
      setAbLoop({ a: pt, b: null, active: false });
      showToast(
        bi(
          `已设 A 点（${formatTime(pt)}），请继续播放到终点后点击「设 B 点」`,
          `Point A set (${formatTime(pt)}) — play to the end point and set B`
        ),
        'info'
      );
    } else {
      setAbLoop({ a: currentSentenceIndexRef.current, b: null, active: false });
      showToast(
        bi(
          `已设 A 点（第 ${currentSentenceIndexRef.current + 1} 句），请定位到结束句后点击「设 B 点」`,
          `Point A set (sentence ${currentSentenceIndexRef.current + 1}) — move to the end sentence and set B`
        ),
        'info'
      );
    }
  }, [mode, showToast]);

  const setLoopPointB = useCallback(() => {
    const cur = abLoopRef.current;
    if (cur.a === null) {
      showToast(bi('请先点击「设 A 点」确定复读起点', 'Set point A first to mark the loop start'), 'warning');
      return;
    }
    if (mode === 'audio') {
      const pt = Math.max(0, Math.round(currentTimeRef.current * 10) / 10);
      if (pt <= cur.a + 0.5) {
        showToast(bi('B 点必须晚于 A 点至少 0.5 秒', 'Point B must be at least 0.5s after point A'), 'warning');
        return;
      }
      setAbLoop({ a: cur.a, b: pt, active: true });
      seekAudio(cur.a);
      showToast(
        bi(
          `已开启 A-B 复读（${formatTime(cur.a)} → ${formatTime(pt)}）`,
          `A-B loop on (${formatTime(cur.a)} → ${formatTime(pt)})`
        ),
        'success'
      );
    } else {
      if (currentSentenceIndexRef.current < cur.a) {
        showToast(bi('B 点句号需大于或等于 A 点', 'Point B must be at or after point A'), 'warning');
        return;
      }
      setAbLoop({ a: cur.a, b: currentSentenceIndexRef.current, active: true });
      jumpToSentence(cur.a, isPlaying);
      showToast(
        bi(
          `已开启 A-B 句段复读（第 ${cur.a + 1} ~ ${currentSentenceIndexRef.current + 1} 句）`,
          `A-B sentence loop on (sentences ${cur.a + 1}–${currentSentenceIndexRef.current + 1})`
        ),
        'success'
      );
    }
  }, [isPlaying, jumpToSentence, mode, seekAudio, showToast]);

  const clearAbLoop = useCallback(() => {
    setAbLoop({ a: null, b: null, active: false });
    showToast(bi('已取消 A-B 复读区间', 'A-B loop cleared'), 'info');
  }, [showToast]);

  return {
    pause,
    startCurrentPlayback,
    togglePlay,
    playBook,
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
  };
}

export type PlaybackControls = ReturnType<typeof usePlaybackControls>;
