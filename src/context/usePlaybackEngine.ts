import { useCallback, useEffect, useRef, useState } from 'react';
import type { Book, SleepTimerMode } from '../types/book';
import type { AbLoopState } from './contextTypes';
import { TTSEngine, type TTSVoiceOption } from '../player/ttsEngine';
import { computeSleepFadeVolume } from '../utils/audioPlaybackHelpers';
import { isAndroidNativeTtsAvailable, NativeTts } from '../player/nativeTts';
import { AudiobookAudioProcessor } from '../player/audioProcessor';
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
  const { activeChapter, settings, settingsRef, voicePresetsRef, recordListeningDelta } = store;
  const { showToast } = ui;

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

  const currentTimeRef = useRef<number>(currentTime);
  currentTimeRef.current = currentTime;
  const durationRef = useRef<number>(duration);
  durationRef.current = duration;
  const currentSentenceIndexRef = useRef<number>(currentSentenceIndex);
  currentSentenceIndexRef.current = currentSentenceIndex;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const preloadAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioProcessorRef = useRef<AudiobookAudioProcessor>(new AudiobookAudioProcessor());
  const activeObjectUrlRef = useRef<string | null>(null);
  const loadedMediaKeyRef = useRef<string>('');
  const activeChapterBoundsRef = useRef<{ startSec: number; endSec?: number }>({ startSec: 0 });
  const m4bChapterEndFiredRef = useRef<boolean>(false);
  const lastPausedAtRef = useRef<number | null>(null);
  const retryCountRef = useRef<number>(0);
  const retryTimerRef = useRef<number | null>(null);
  const ttsEngineRef = useRef<TTSEngine>(new TTSEngine());
  const loadTokenRef = useRef<number>(0);
  const abLoopRef = useRef<AbLoopState>(abLoop);
  abLoopRef.current = abLoop;
  const sleepTimerRef = useRef<SleepTimerMode>(sleepTimer);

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
      audio.pause();
      audio.src = '';
      preloader.pause();
      preloader.src = '';
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      }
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
    if (book?.boundVoicePresetId) {
      const preset = voicePresetsRef.current.find((p) => p.id === book.boundVoicePresetId);
      if (preset) {
        return {
          engineId: preset.engineId,
          rate: preset.rate,
          pitch: preset.pitch,
          volume: Math.min(cur.volume, preset.volume),
          voiceURI: preset.voiceId || cur.ttsVoiceURI || undefined,
          emotion: preset.emotion,
          lang: preset.lang || book.language || 'zh-CN',
          ttsConfig: cur.ttsConfig,
        };
      }
    }
    return {
      engineId: cur.ttsConfig.primaryEngine,
      rate: cur.ttsRate,
      pitch: cur.ttsPitch,
      volume: cur.volume,
      voiceURI:
        cur.ttsConfig.primaryEngine === 'desktop-neural'
          ? cur.ttsConfig.desktopNeuralVoice || 'zh-CN-XiaoxiaoNeural'
          : cur.ttsConfig.primaryEngine === 'openai-compat'
            ? cur.ttsConfig.compatDefaultVoice || undefined
            : cur.ttsVoiceURI || undefined,
      emotion: undefined as string | undefined,
      lang: book?.language || 'zh-CN',
      ttsConfig: cur.ttsConfig,
    };
  }, []);

  // Sync audio playback parameters & Web Audio DSP when settings change
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.defaultPlaybackRate = settings.playbackRate;
      audio.playbackRate = settings.playbackRate;
      audio.volume = settings.volume;
    }
    audioProcessorRef.current.applyConfig({
      voiceBoost: settings.voiceBoost,
      trimSilence: settings.trimSilence,
      baseRate: settings.playbackRate,
    });
    ttsEngineRef.current.updateParams({
      rate: settings.ttsRate,
      pitch: settings.ttsPitch,
      volume: settings.volume,
      voiceURI: settings.ttsVoiceURI || undefined,
    });
  }, [
    settings.playbackRate,
    settings.volume,
    settings.voiceBoost,
    settings.trimSilence,
    settings.ttsRate,
    settings.ttsPitch,
    settings.ttsVoiceURI,
  ]);

  const stopAllEngines = useCallback(() => {
    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    ttsEngineRef.current.stop();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
    }
    setIsPlaying(false);
  }, []);

  // Preload next remote audio chapter quietly in background when enabled
  const preloadNextAudioChapter = useCallback((book: Book, currentIdx: number) => {
    const preloader = preloadAudioRef.current;
    if (!preloader) return;
    if (!settingsRef.current.preloadNextChapter) {
      preloader.src = '';
      return;
    }
    const nextCh = book.chapters[currentIdx + 1];
    if (nextCh?.audioUrl && !nextCh.localBlobKey && !nextCh.cachedAudioKey) {
      if (preloader.src !== nextCh.audioUrl) {
        preloader.src = nextCh.audioUrl;
        preloader.load();
      }
    } else {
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

  // Sleep timer countdown ticker with smooth volume fade-out during final N seconds
  useEffect(() => {
    if (sleepTimer.type !== 'minutes') {
      setSleepRemainingSec(null);
      if (audioRef.current) {
        audioRef.current.volume = settingsRef.current.volume;
      }
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((sleepTimer.endsAt - Date.now()) / 1000));
      setSleepRemainingSec(rem);
      const audio = audioRef.current;
      if (audio && rem > 0) {
        audio.volume = computeSleepFadeVolume({
          baseVolume: settingsRef.current.volume,
          remainingSec: rem,
          fadeOutSec: settingsRef.current.sleepFadeOutSec ?? 15,
        });
      }
      if (rem <= 0) {
        stopAllEngines();
        if (audioRef.current) {
          audioRef.current.volume = settingsRef.current.volume;
        }
        setSleepTimerState({ type: 'off' });
        setSleepRemainingSec(null);
        showToast('睡眠定时已到，已平滑淡出并暂停播放，晚安', 'info');
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => {
      window.clearInterval(id);
      if (audioRef.current) {
        audioRef.current.volume = settingsRef.current.volume;
      }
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
    ttsEngineRef,
    loadTokenRef,
    canUseAudio,
    canUseTts,
    resolveTtsParamsForBook,
    stopAllEngines,
    preloadNextAudioChapter,
  };
}

export type PlaybackEngine = ReturnType<typeof usePlaybackEngine>;
