import { bi } from '../i18n/bilingual';
import { type MutableRefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Book, PlaybackMode, SleepTimerMode } from '../types/book';
import type { AbLoopState } from './contextTypes';
import { TTSEngine, type TTSVoiceOption } from '../player/ttsEngine';
import { computeSleepFadeVolume } from '../utils/audioPlaybackHelpers';
import { isAndroidNativeTtsAvailable, NativeTts } from '../player/nativeTts';
import { AudiobookAudioProcessor } from '../player/audioProcessor';
import { attachShakeToExtendListener } from '../player/shakeToExtend';
import {
  applyAutoRampBonus,
  AUTO_RAMP_INTERVAL_SEC,
  AUTO_RAMP_MAX_RATE,
  AUTO_RAMP_STEP,
  computeNextAutoRampStep,
  resolveEffectiveBookRates,
} from './bookSpeedHelpers';
import { accumulateDailyStat } from './playbackStatsHelpers';
import { getTodayDateKey } from '../utils/format';
import type { LibraryStore } from './useLibraryStore';
import type { UiShell } from './useUiShell';

/**
 * Playback engine state owner: player state slices, singleton audio / TTS refs,
 * voice discovery, per-setting audio parameter sync, engine stop/preload,
 * listening duration tracker and sleep-timer ticker.
 *
 * Chapter resource loading and audio event wiring live in useChapterPipeline.
 */
export function usePlaybackEngine(store: LibraryStore, ui: UiShell) {
  const {
    activeBook,
    activeChapter,
    mode,
    settings,
    settingsRef,
    voicePresetsRef,
    recordListeningDelta,
    setDailyStats,
  } = store;
  const { showToast, t } = ui;
  const tRef = useRef(t);
  tRef.current = t;
  const modeRef = useRef<PlaybackMode>(mode);
  modeRef.current = mode;

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingChapter, setIsLoadingChapter] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [sentences, setSentences] = useState<string[]>([]);
  const [currentSentenceIndex, setCurrentSentenceIndex] = useState<number>(0);
  const [availableVoices, setAvailableVoices] = useState<TTSVoiceOption[]>([]);
  const [sleepTimer, setSleepTimerState] = useState<SleepTimerMode>({ type: 'off' });
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [abLoop, setAbLoop] = useState<AbLoopState>({ a: null, b: null, active: false });
  const [isCurrentAudioCorsSafe, setIsCurrentAudioCorsSafe] = useState<boolean>(true);
  const [audioElVersion, setAudioElVersion] = useState<number>(0);
  const [autoRampBonus, setAutoRampBonus] = useState<number>(0);
  const autoRampBonusRef = useRef<number>(autoRampBonus);
  autoRampBonusRef.current = autoRampBonus;
  const autoRampElapsedSecRef = useRef<number>(0);

  const resetAutoRamp = useCallback(() => {
    autoRampElapsedSecRef.current = 0;
    autoRampBonusRef.current = 0;
    setAutoRampBonus(0);
  }, []);

  const baseBookRates = useMemo(
    () => resolveEffectiveBookRates(activeBook, settings),
    [activeBook?.id, activeBook?.playbackRate, activeBook?.ttsRate, settings.playbackRate, settings.ttsRate]
  );

  const effectivePlaybackRate = useMemo(
    () => applyAutoRampBonus(baseBookRates.playbackRate, autoRampBonus, 'audio'),
    [baseBookRates.playbackRate, autoRampBonus]
  );
  const effectiveTtsRate = useMemo(
    () => applyAutoRampBonus(baseBookRates.ttsRate, autoRampBonus, 'tts'),
    [baseBookRates.ttsRate, autoRampBonus]
  );
  const effectivePlaybackRateRef = useRef<number>(effectivePlaybackRate);
  effectivePlaybackRateRef.current = effectivePlaybackRate;
  const effectiveTtsRateRef = useRef<number>(effectiveTtsRate);
  effectiveTtsRateRef.current = effectiveTtsRate;

  const currentTimeRef = useRef<number>(currentTime);
  currentTimeRef.current = currentTime;
  const durationRef = useRef<number>(duration);
  durationRef.current = duration;
  const currentSentenceIndexRef = useRef<number>(currentSentenceIndex);
  currentSentenceIndexRef.current = currentSentenceIndex;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const preloadAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioProcessorInitRef = useRef<AudiobookAudioProcessor | null>(null);
  if (!audioProcessorInitRef.current) {
    audioProcessorInitRef.current = new AudiobookAudioProcessor();
  }
  const audioProcessorRef = audioProcessorInitRef as MutableRefObject<AudiobookAudioProcessor>;
  const activeObjectUrlRef = useRef<string | null>(null);
  const loadedMediaKeyRef = useRef<string>('');
  const activeChapterBoundsRef = useRef<{ startSec: number; endSec?: number }>({ startSec: 0 });
  const m4bChapterEndFiredRef = useRef<boolean>(false);
  // Persist across listener re-registration so the 3s progress-save throttle is not reset on every timeupdate
  const lastSavedSecRef = useRef<number>(0);
  const activeChapterIdentityRef = useRef<string>('');
  const lastPausedAtRef = useRef<number | null>(null);
  const retryCountRef = useRef<number>(0);
  const retryTimerRef = useRef<number | null>(null);
  const ttsLoopTimerRef = useRef<number | null>(null);
  const ttsEngineInitRef = useRef<TTSEngine | null>(null);
  if (!ttsEngineInitRef.current) {
    ttsEngineInitRef.current = new TTSEngine();
  }
  const ttsEngineRef = ttsEngineInitRef as MutableRefObject<TTSEngine>;
  const loadTokenRef = useRef<number>(0);
  const hydratedRef = useRef(false);
  const autoContinueAtRef = useRef(0);
  const prevIsPlayingRef = useRef(false);
  const abLoopRef = useRef<AbLoopState>(abLoop);
  abLoopRef.current = abLoop;
  const sleepTimerRef = useRef<SleepTimerMode>(sleepTimer);
  sleepTimerRef.current = sleepTimer;
  const sleepFadeActiveRef = useRef(false);

  // Load TTS voices (supports both Web Speech API and Android native TextToSpeech)
  useEffect(() => {
    let disposed = false;
    const refresh = () => {
      void TTSEngine.loadVoicesAsync().then((list) => {
        if (!disposed && list.length > 0) setAvailableVoices(list);
      });
    };
    refresh();

    if (isAndroidNativeTtsAvailable()) {
      const handlePromise = NativeTts.addListener('ttsReady', refresh);
      return () => {
        disposed = true;
        void handlePromise.then((h) => h.remove());
      };
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener('voiceschanged', refresh);
      return () => {
        disposed = true;
        window.speechSynthesis.removeEventListener('voiceschanged', refresh);
      };
    }
    return () => {
      disposed = true;
    };
  }, []);

  // Create singleton HTMLAudioElement & next-chapter preloader
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.preservesPitch = true;
    audioRef.current = audio;
    audioProcessorRef.current.attach(audio);

    const preloader = new Audio();
    preloader.preload = 'auto';
    preloadAudioRef.current = preloader;

    return () => {
      audioProcessorRef.current.dispose();
      // Use the live ref: the element may have been replaced with a fresh Audio crossing CORS
      // boundaries, so the original closure's `audio` could be stale.
      const liveAudio = audioRef.current ?? audio;
      liveAudio.pause();
      liveAudio.src = '';
      preloader.pause();
      preloader.src = '';
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
      if (ttsLoopTimerRef.current) window.clearTimeout(ttsLoopTimerRef.current);
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }
      ttsEngineRef.current.stop();
      ttsEngineRef.current.dispose();
    };
  }, []);

  const canUseAudio = Boolean(
    activeChapter?.localFilePath ||
      activeChapter?.audioUrl ||
      activeChapter?.localBlobKey ||
      activeChapter?.cachedAudioKey
  );
  const canUseTts = Boolean(
    activeChapter?.textContent || activeChapter?.hasStoredText || sentences.length > 0
  );

  const resolveTtsParamsForBook = useCallback((book: Book | null) => {
    const cur = settingsRef.current;
    const bookRates = resolveEffectiveBookRates(book, cur);
    const sameActiveBook = Boolean(book && activeBook?.id === book.id);
    const activeBonus = sameActiveBook ? autoRampBonusRef.current : 0;
    const rememberedVoiceId = book?.boundVoiceId?.trim() || undefined;
    if (book?.boundVoicePresetId) {
      const preset = voicePresetsRef.current.find((p) => p.id === book.boundVoicePresetId);
      if (preset) {
        const baseRate = bookRates.hasCustomTtsRate ? bookRates.ttsRate : preset.rate;
        return {
          engineId: preset.engineId,
          rate: applyAutoRampBonus(baseRate, activeBonus, 'tts'),
          pitch: preset.pitch,
          volume: Math.min(cur.volume, preset.volume),
          voiceURI: rememberedVoiceId || preset.voiceId || cur.ttsVoiceURI || undefined,
          emotion: preset.emotion,
          lang: preset.lang || book.language || 'zh-CN',
          ttsConfig: cur.ttsConfig,
        };
      }
    }
    return {
      engineId: cur.ttsConfig.primaryEngine,
      rate: applyAutoRampBonus(bookRates.ttsRate, activeBonus, 'tts'),
      pitch: cur.ttsPitch,
      volume: cur.volume,
      voiceURI:
        rememberedVoiceId ||
        (cur.ttsConfig.primaryEngine === 'desktop-neural'
          ? cur.ttsConfig.desktopNeuralVoice || 'zh-CN-XiaoxiaoNeural'
          : cur.ttsConfig.primaryEngine === 'openai-compat'
            ? cur.ttsConfig.compatDefaultVoice || undefined
            : cur.ttsVoiceURI || undefined),
      emotion: undefined as string | undefined,
      lang: book?.language || 'zh-CN',
      ttsConfig: cur.ttsConfig,
    };
  }, [activeBook?.id]);

  // Sync audio playback parameters & Web Audio DSP when audio settings or active book speed change.
  // Kept separate from the TTS param effect below so toggling DSP options never restarts TTS.
  useEffect(() => {
    const audio = audioRef.current;
    const base = settings.volume;
    const st = sleepTimerRef.current;
    let effVolume = base;
    let fading = false;
    if (st.type === 'minutes') {
      const rem = Math.max(0, Math.ceil((st.endsAt - Date.now()) / 1000));
      effVolume = computeSleepFadeVolume({
        baseVolume: base,
        remainingSec: rem,
        fadeOutSec: settings.sleepFadeOutSec ?? 15,
      });
      fading = rem > 0 && rem <= (settings.sleepFadeOutSec ?? 15);
    }
    if (audio) {
      audio.defaultPlaybackRate = effectivePlaybackRate;
      audio.playbackRate = effectivePlaybackRate;
      audio.volume = Math.max(0, Math.min(1, effVolume));
    }
    audioProcessorRef.current.applyConfig({
      voiceBoost: settings.voiceBoost,
      voiceProfile: settings.voiceProfile,
      trimSilence: settings.trimSilence,
      baseRate: effectivePlaybackRate,
      volumeScale: base,
      fading,
    });
  }, [
    effectivePlaybackRate,
    settings.volume,
    settings.voiceBoost,
    settings.voiceProfile,
    settings.trimSilence,
    settings.sleepFadeOutSec,
  ]);

  // Sync TTS params (rate/pitch/voice only). Volume fade is handled via setRuntimeVolume.
  useEffect(() => {
    ttsEngineRef.current.updateParams({
      rate: effectiveTtsRate,
      pitch: settings.ttsPitch,
      voiceURI: activeBook?.boundVoiceId || settings.ttsVoiceURI || undefined,
    });
  }, [activeBook?.boundVoiceId, effectiveTtsRate, settings.ttsPitch, settings.ttsVoiceURI]);

  // Reset progressive auto-ramp when switching books, changing manual speed, or disabling auto-ramp.
  useEffect(() => {
    resetAutoRamp();
  }, [
    activeBook?.id,
    baseBookRates.playbackRate,
    baseBookRates.ttsRate,
    settings.autoRampSpeed,
    resetAutoRamp,
  ]);

  // Optional Bookava-style progressive speed ramp: +0.1x every 10 min of continuous playback (max 2.5x).
  useEffect(() => {
    if (!isPlaying) {
      const isAutoContinue = Date.now() - autoContinueAtRef.current < 5_000;
      if (!isAutoContinue && (autoRampBonusRef.current > 0 || autoRampElapsedSecRef.current > 0)) {
        resetAutoRamp();
      }
      return;
    }
    if (!settings.autoRampSpeed || !activeBook?.id) return;

    const timer = window.setInterval(() => {
      autoRampElapsedSecRef.current += 5;
      if (autoRampElapsedSecRef.current < AUTO_RAMP_INTERVAL_SEC) return;
      autoRampElapsedSecRef.current -= AUTO_RAMP_INTERVAL_SEC;
      const curLiveRate =
        modeRef.current === 'audio'
          ? effectivePlaybackRateRef.current
          : effectiveTtsRateRef.current;
      const stepRes = computeNextAutoRampStep(curLiveRate, AUTO_RAMP_STEP, AUTO_RAMP_MAX_RATE);
      if (stepRes.stepped) {
        setAutoRampBonus((prev) => Math.round((prev + stepRes.delta) * 100) / 100);
        showToast(
          tRef.current('player.autoRampSteppedToast', { rate: stepRes.nextRate }),
          'info'
        );
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [isPlaying, settings.autoRampSpeed, activeBook?.id, resetAutoRamp, showToast]);

  const stopAllEngines = useCallback(() => {
    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (ttsLoopTimerRef.current) {
      window.clearTimeout(ttsLoopTimerRef.current);
      ttsLoopTimerRef.current = null;
    }
    ttsEngineRef.current.stop();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
    }
    setIsPlaying(false);
  }, []);

  /**
   * Fully reset active playback state: cancel in-flight loads, revoke object URLs, detach
   * audio sources and clear transcript/position state. Used when deleting the last book or
   * replacing the library from a backup.
   */
  const clearActiveMedia = useCallback(() => {
    loadTokenRef.current += 1;
    stopAllEngines();
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
    loadedMediaKeyRef.current = '';
    m4bChapterEndFiredRef.current = false;
    activeChapterBoundsRef.current = { startSec: 0 };
    const audio = audioRef.current;
    if (audio) {
      audio.onloadedmetadata = null;
      audio.pause();
      audio.src = '';
    }
    const preloader = preloadAudioRef.current;
    if (preloader) {
      preloadedUrlRef.current = '';
      preloader.pause();
      preloader.src = '';
    }
    setSentences([]);
    setCurrentSentenceIndex(0);
    setCurrentTime(0);
    setDuration(0);
    setIsLoadingChapter(false);
  }, [stopAllEngines]);

  // Preload next remote audio chapter quietly in background when enabled.
  // Track raw URL in a ref because browsers normalize `HTMLAudioElement.src`.
  const preloadedUrlRef = useRef<string>('');
  const preloadNextAudioChapter = useCallback((book: Book, currentIdx: number) => {
    const preloader = preloadAudioRef.current;
    if (!preloader) return;
    if (!settingsRef.current.preloadNextChapter) {
      if (preloadedUrlRef.current) {
        preloadedUrlRef.current = '';
        preloader.src = '';
      }
      return;
    }
    const nextCh = book.chapters[currentIdx + 1];
    if (nextCh?.audioUrl && !nextCh.localBlobKey && !nextCh.cachedAudioKey) {
      if (preloadedUrlRef.current !== nextCh.audioUrl) {
        preloadedUrlRef.current = nextCh.audioUrl;
        preloader.src = nextCh.audioUrl;
        preloader.load();
      }
    } else if (preloadedUrlRef.current) {
      preloadedUrlRef.current = '';
      preloader.src = '';
    }
  }, []);

  // Listening duration tracker (every 5s while playing)
  useEffect(() => {
    if (!isPlaying) return;
    const interval = window.setInterval(() => {
      recordListeningDelta(5, false);
    }, 5000);
    return () => window.clearInterval(interval);
  }, [isPlaying, recordListeningDelta]);

  // P2-03: count a listening session explicitly on each user-initiated start
  // (stopped -> playing transition). Auto chapter/queue continuation briefly
  // toggles isPlaying through stopAllEngines(), so those internal handoffs are
  // suppressed via autoContinueAtRef and do NOT spawn a new session; pausing
  // then resuming still does.
  useEffect(() => {
    if (isPlaying && !prevIsPlayingRef.current) {
      const isAutoContinue = Date.now() - autoContinueAtRef.current < 30_000;
      if (isAutoContinue) {
        autoContinueAtRef.current = 0;
      } else {
        const today = getTodayDateKey();
        setDailyStats((prev) => accumulateDailyStat(prev, today, 0, false, true));
      }
    }
    prevIsPlayingRef.current = isPlaying;
  }, [isPlaying, setDailyStats]);

  // Sleep timer countdown ticker with smooth volume fade-out during final N seconds
  // (applies to BOTH audio element output and TTS via TTSEngine.setRuntimeVolume).
  useEffect(() => {
    const resetFade = () => {
      sleepFadeActiveRef.current = false;
      ttsEngineRef.current.setRuntimeVolume(1);
      if (audioRef.current) {
        audioRef.current.volume = settingsRef.current.volume;
      }
      audioProcessorRef.current.applyConfig({
        voiceBoost: settingsRef.current.voiceBoost,
        voiceProfile: settingsRef.current.voiceProfile,
        trimSilence: settingsRef.current.trimSilence,
        baseRate: effectivePlaybackRateRef.current,
        volumeScale: settingsRef.current.volume,
        fading: false,
      });
    };

    if (sleepTimer.type === 'end-of-chapter') {
      setSleepRemainingSec(null);
      // Smooth 5-second fade-out as the current podcast episode / chapter approaches its end
      const END_FADE_SEC = 5;
      const tickEndFade = () => {
        const audio = audioRef.current;
        if (!audio || audio.paused || !Number.isFinite(audio.duration) || audio.duration <= 0) {
          if (sleepFadeActiveRef.current) resetFade();
          return;
        }
        const outroSkip = Math.max(0, store.activeBookRef.current?.skipOutroSec ?? 0);
        const chapterEnd = activeChapterBoundsRef.current.endSec ?? audio.duration;
        const effectiveEnd = Math.max(0, chapterEnd - outroSkip);
        const rem = Math.max(0, effectiveEnd - audio.currentTime);
        const base = settingsRef.current.volume;
        const shouldFade = rem > 0 && rem <= END_FADE_SEC;
        if (shouldFade) {
          const eff = computeSleepFadeVolume({
            baseVolume: base,
            remainingSec: rem,
            fadeOutSec: END_FADE_SEC,
          });
          audio.volume = Math.max(0, Math.min(1, eff));
          if (!sleepFadeActiveRef.current) {
            sleepFadeActiveRef.current = true;
            audioProcessorRef.current.applyConfig({
              voiceBoost: settingsRef.current.voiceBoost,
        voiceProfile: settingsRef.current.voiceProfile,
              trimSilence: settingsRef.current.trimSilence,
              baseRate: effectivePlaybackRateRef.current,
              volumeScale: base,
              fading: true,
            });
          }
        } else if (sleepFadeActiveRef.current) {
          resetFade();
        }
      };
      const endFadeTimer = window.setInterval(tickEndFade, 250);
      return () => {
        window.clearInterval(endFadeTimer);
        resetFade();
      };
    }

    if (sleepTimer.type !== 'minutes') {
      setSleepRemainingSec(null);
      resetFade();
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((sleepTimer.endsAt - Date.now()) / 1000));
      setSleepRemainingSec(rem);
      const base = settingsRef.current.volume;
      const fadeOutSec = settingsRef.current.sleepFadeOutSec ?? 15;
      const eff =
        rem > 0
          ? computeSleepFadeVolume({ baseVolume: base, remainingSec: rem, fadeOutSec })
          : 0;
      const audio = audioRef.current;
      if (audio) {
        audio.volume = Math.max(0, Math.min(1, eff));
      }
      const fadeScale = base > 0 ? Math.max(0, Math.min(1, eff / base)) : 1;
      ttsEngineRef.current.setRuntimeVolume(fadeScale);

      const shouldFade = rem > 0 && rem <= fadeOutSec;
      if (sleepFadeActiveRef.current !== shouldFade) {
        sleepFadeActiveRef.current = shouldFade;
        audioProcessorRef.current.applyConfig({
          voiceBoost: settingsRef.current.voiceBoost,
        voiceProfile: settingsRef.current.voiceProfile,
          trimSilence: settingsRef.current.trimSilence,
          baseRate: effectivePlaybackRateRef.current,
          volumeScale: base,
          fading: shouldFade,
        });
      }

      if (rem <= 0) {
        stopAllEngines();
        resetFade();
        setSleepTimerState({ type: 'off' });
        setSleepRemainingSec(null);
        showToast(bi('睡眠定时已到，已平滑淡出并暂停播放，晚安', 'Sleep timer finished — faded out and paused. Good night.'), 'info');
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    const detachShake = attachShakeToExtendListener(() => {
      resetFade();
      setSleepTimerState((prev) => {
        if (prev.type !== 'minutes') return prev;
        const baseEndsAt = Math.max(prev.endsAt, Date.now());
        return {
          type: 'minutes',
          totalMinutes: prev.totalMinutes + 10,
          endsAt: baseEndsAt + 10 * 60_000,
        };
      });
      showToast(
        bi('检测到摇一摇，睡眠定时已顺延 +10 分钟', 'Shake detected — sleep timer extended by +10 min'),
        'info'
      );
    });
    return () => {
      window.clearInterval(id);
      detachShake();
      resetFade();
    };
  }, [sleepTimer, showToast, stopAllEngines]);

  return {
    isPlaying,
    setIsPlaying,
    isLoadingChapter,
    setIsLoadingChapter,
    playerError,
    setPlayerError,
    currentTime,
    setCurrentTime,
    currentTimeRef,
    duration,
    setDuration,
    durationRef,
    sentences,
    setSentences,
    currentSentenceIndex,
    setCurrentSentenceIndex,
    currentSentenceIndexRef,
    availableVoices,
    sleepTimer,
    setSleepTimerState,
    sleepTimerRef,
    sleepRemainingSec,
    setSleepRemainingSec,
    abLoop,
    setAbLoop,
    abLoopRef,
    isCurrentAudioCorsSafe,
    setIsCurrentAudioCorsSafe,
    audioElVersion,
    setAudioElVersion,
    audioRef,
    preloadAudioRef,
    audioProcessorRef,
    activeObjectUrlRef,
    loadedMediaKeyRef,
    activeChapterBoundsRef,
    m4bChapterEndFiredRef,
    lastPausedAtRef,
    retryCountRef,
    retryTimerRef,
    ttsLoopTimerRef,
    ttsEngineRef,
    loadTokenRef,
    hydratedRef,
    autoContinueAtRef,
    lastSavedSecRef,
    activeChapterIdentityRef,
    sleepFadeActiveRef,
    canUseAudio,
    canUseTts,
    effectivePlaybackRate,
    effectivePlaybackRateRef,
    effectiveTtsRate,
    effectiveTtsRateRef,
    autoRampBonus,
    autoRampBonusRef,
    resetAutoRamp,
    resolveTtsParamsForBook,
    stopAllEngines,
    clearActiveMedia,
    preloadNextAudioChapter,
  };
}

export type PlaybackEngine = ReturnType<typeof usePlaybackEngine>;
