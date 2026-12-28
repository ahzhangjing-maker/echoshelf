import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  ActiveTab,
  Book,
  BookChapter,
  BookmarkNote,
  DailyListeningStat,
  ListeningHistoryEntry,
  PlaybackMode,
  PlayerSettings,
  PlayQueueItem,
  SleepTimerMode,
  ToastItem,
  ToastLevel,
  VoicePreset,
} from '../types/book';
import {
  cleanupBookMedia,
  cleanupChapterMediaDiff,
  cleanupOrphanedMedia,
  createLibraryBackup,
  type EchoShelfBackupPayload,
  loadInitialSnapshot,
  saveActiveBookId,
  saveBooks,
  saveCollections,
  saveDailyStats,
  saveHistory,
  saveNotes,
  savePlayQueue,
  saveSettings,
  saveVoicePresets,
  onStorageWriteError,
} from '../storage/libraryStore';
import {
  cachedAudioKey,
  chapterTextKey,
  deleteAudioBlob,
  getAudioBlob,
  getChapterText,
  saveAudioBlob,
} from '../storage/mediaDb';
import { TTSEngine, type TTSVoiceOption } from '../player/ttsEngine';
import { applyPronunciationRules } from '../tts/pronunciation';
import {
  computeChapterSkipBounds,
  computeSleepFadeVolume,
  computeSmartRewindTarget,
} from '../utils/audioPlaybackHelpers';
import { isAndroidNativeTtsAvailable, NativeTts } from '../player/nativeTts';
import { AudiobookAudioProcessor } from '../player/audioProcessor';
import {
  applyBookChapterEdits,
  chapterPlaybackContentChanged,
  mapChapterIndexAfterEdit,
} from './bookStateHelpers';
import {
  computeWebDavBackoffMs,
  mergeBooksByRecency,
  mergeDailyStatsMax,
  mergeHistoryUnique,
  mergeNotesUnique,
  mergeVoicePresetsUnique,
  preserveLocalSecretsOnReplace,
  shouldTriggerAutoWebDavSync,
} from './backupHelpers';
import {
  accumulateDailyStat,
  appendListeningHistory,
  computeBookPercent,
} from './playbackStatsHelpers';
import { uploadBackupToWebDav } from '../sync/webdavSync';
import { attachAbsTokenToBooks } from '../sources/audiobookshelfProvider';
import {
  convertDesktopFileToSrc,
  emitMiniBarState,
  listenDesktopTrayActions,
  listenMiniBarStateRequests,
  showDesktopMainWindow,
  syncDesktopCloseToTray,
  syncDesktopMediaHotkeys,
  toggleDesktopMiniBar,
  type NativeTrayAction,
} from '../utils/desktopBridge';
import {
  listenMobileMediaActions,
  stopAndroidMediaNotification,
  updateAndroidMediaNotification,
} from '../player/androidMediaControl';
import { isTauriDesktop, nativeFetch } from '../utils/nativeFetch';
import {
  PlaybackProgressContext,
  type PlaybackProgressValue,
} from './PlaybackProgressContext';
import {
  type I18nKey,
  type ResolvedLocale,
  resolveLocale,
  translate,
} from '../i18n';
import {
  formatTime,
  generateId,
  getTodayDateKey,
  splitIntoSentences,
} from '../utils/format';
import { SEED_PUBLIC_DOMAIN_BOOKS } from '../data/seedBooks';

export interface AbLoopState {
  /** Seconds (in audio mode) or sentence index (in tts mode) */
  a: number | null;
  b: number | null;
  active: boolean;
}

export interface PlayBookOptions {
  chapterIndex?: number;
  positionSec?: number;
  sentenceIndex?: number;
  mode?: PlaybackMode;
  autoPlay?: boolean;
  expandPlayer?: boolean;
}

interface EchoShelfContextValue {
  // Navigation & UI
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  openImmersivePlayer: () => void;
  closeImmersivePlayer: () => void;
  isPlayerExpanded: boolean;
  setIsPlayerExpanded: (expanded: boolean) => void;
  resolvedTheme: 'paper' | 'sepia' | 'vinyl';
  resolvedLocale: ResolvedLocale;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
  showFloatingMiniBar: boolean;
  toggleFloatingMiniBar: () => Promise<void>;
  toasts: ToastItem[];
  showToast: (message: string, level?: ToastLevel) => void;
  dismissToast: (id: string) => void;

  // Library Data
  books: Book[];
  collections: string[];
  notes: BookmarkNote[];
  dailyStats: DailyListeningStat[];
  history: ListeningHistoryEntry[];
  settings: PlayerSettings;
  playQueue: PlayQueueItem[];
  voicePresets: VoicePreset[];
  updateSettings: (partial: Partial<PlayerSettings>) => void;

  // Collections & Batch Ops
  createCollection: (name: string) => void;
  deleteCollection: (name: string) => void;
  toggleBookCollection: (bookId: string, collectionName: string) => void;
  batchAddBooksToCollection: (bookIds: string[], collectionName: string) => void;
  batchSetFavorite: (bookIds: string[], favorite: boolean) => void;
  batchRemoveBooks: (bookIds: string[]) => Promise<void>;

  // Library Mutations
  addBook: (book: Book, autoPlay?: boolean) => void;
  restoreSeedBooks: () => void;
  updateBookMeta: (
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
  ) => void;
  updateBookChapters: (
    bookId: string,
    updater: (chapters: BookChapter[]) => BookChapter[],
    extra?: Partial<Pick<Book, 'totalDurationSec' | 'sourceKind'>>
  ) => void;
  attachChapterAudioBlob: (
    bookId: string,
    chapterIndex: number,
    blob: Blob,
    durationSec?: number
  ) => Promise<void>;
  removeBook: (bookId: string) => Promise<void>;
  toggleFavorite: (bookId: string) => void;
  addNote: (noteText: string, tag?: string, customExcerpt?: string) => BookmarkNote | null;
  deleteNote: (noteId: string) => void;
  jumpToNote: (note: BookmarkNote) => void;
  exportBackupPayload: (options?: {
    includeStoredText?: boolean;
  }) => Promise<EchoShelfBackupPayload>;
  restoreBackupPayload: (payload: EchoShelfBackupPayload, strategy: 'merge' | 'replace') => void;

  // Play Queue
  enqueueBook: (bookId: string, chapterIndex?: number) => void;
  playNextInQueue: (bookId: string, chapterIndex?: number) => void;
  removeFromQueue: (itemId: string) => void;
  moveQueueItem: (itemId: string, direction: 'up' | 'down') => void;
  clearQueue: () => void;
  playQueueItem: (itemId: string) => void;

  // Offline Chapter Audio Cache
  cachingChapterKey: string | null;
  cacheChapterAudio: (bookId: string, chapterIndex: number) => Promise<boolean>;

  // Voice Presets
  saveVoicePreset: (preset: VoicePreset) => void;
  deleteVoicePreset: (presetId: string) => void;
  applyVoicePreset: (presetId: string) => void;
  bindVoicePresetToBook: (bookId: string, presetId?: string) => void;

  // Active Player State
  activeBook: Book | null;
  activeChapter: BookChapter | null;
  activeChapterIndex: number;
  mode: PlaybackMode;
  canUseAudio: boolean;
  canUseTts: boolean;
  isPlaying: boolean;
  isLoadingChapter: boolean;
  playerError: string | null;
  sentences: string[];
  availableVoices: TTSVoiceOption[];
  sleepTimer: SleepTimerMode;
  abLoop: AbLoopState;
  isCurrentAudioCorsSafe: boolean;

  // Storage persistence health (P0-02)
  storageQuotaExceeded: boolean;
  storageErrorDismissed: boolean;
  dismissStorageError: () => void;

  // Player Actions
  playBook: (bookId: string, opts?: PlayBookOptions) => void;
  togglePlay: () => void;
  pause: () => void;
  seekAudio: (sec: number) => void;
  skipBy: (deltaSec: number) => void;
  jumpToSentence: (index: number, autoPlay?: boolean) => void;
  selectChapter: (chapterIndex: number, autoPlay?: boolean) => void;
  nextChapter: () => void;
  prevChapter: () => void;
  switchMode: (targetMode: PlaybackMode) => void;
  setSleepTimer: (timer: SleepTimerMode) => void;
  setLoopPointA: () => void;
  setLoopPointB: () => void;
  clearAbLoop: () => void;
  openQuickNoteModal: boolean;
  setOpenQuickNoteModal: (open: boolean) => void;
}

const EchoShelfContext = createContext<EchoShelfContextValue | null>(null);

function hexToRgb(hex: string): [number, number, number] | null {
  const m = hex.trim().match(/^#([0-9a-fA-F]{6})$/);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function matchesShortcut(e: KeyboardEvent, binding: string): boolean {
  if (!binding) return false;
  if (binding === 'Space' || binding.startsWith('Arrow')) {
    return e.code === binding;
  }
  return e.key.toLowerCase() === binding.toLowerCase();
}

export const EchoShelfProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTabState] = useState<ActiveTab>('shelf');
  const previousTabRef = useRef<ActiveTab>('shelf');
  const [isPlayerExpanded, setIsPlayerExpanded] = useState(false);
  const [openQuickNoteModal, setOpenQuickNoteModal] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastTimersRef = useRef<Map<string, number>>(new Map());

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

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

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

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingChapter, setIsLoadingChapter] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);
  // Persistent banner: shown when a localStorage write (e.g. quota exceeded) fails so the
  // user is not left believing "已保存" while data is actually being silently lost (P0-02).
  const [storageQuotaExceeded, setStorageQuotaExceeded] = useState<boolean>(false);
  const [storageErrorDismissed, setStorageErrorDismissed] = useState<boolean>(false);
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
  const [showFloatingMiniBar, setShowFloatingMiniBar] = useState<boolean>(false);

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
  // Persist across listener re-registration so the 3s progress-save throttle is not reset on every timeupdate
  const lastSavedSecRef = useRef<number>(0);
  const activeChapterIdentityRef = useRef<string>('');
  const lastPausedAtRef = useRef<number | null>(null);
  const retryCountRef = useRef<number>(0);
  const retryTimerRef = useRef<number | null>(null);
  const ttsLoopTimerRef = useRef<number | null>(null);
  const ttsEngineRef = useRef<TTSEngine>(new TTSEngine());
  const loadTokenRef = useRef<number>(0);

  const abLoopRef = useRef<AbLoopState>(abLoop);
  abLoopRef.current = abLoop;
  const sleepTimerRef = useRef<SleepTimerMode>(sleepTimer);
  sleepTimerRef.current = sleepTimer;
  const sleepFadeActiveRef = useRef(false);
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

  const setActiveTab = useCallback((tab: ActiveTab) => {
    setActiveTabState((prev) => {
      if (prev !== 'player' && tab === 'player') {
        previousTabRef.current = prev;
      }
      return tab;
    });
  }, []);

  const openImmersivePlayer = useCallback(() => {
    setIsPlayerExpanded(false);
    setActiveTab('player');
  }, [setActiveTab]);

  const closeImmersivePlayer = useCallback(() => {
    setIsPlayerExpanded(false);
    setActiveTabState((cur) => (cur === 'player' ? previousTabRef.current || 'shelf' : cur));
  }, []);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, level: ToastLevel = 'info') => {
      const id = generateId('toast');
      const item: ToastItem = { id, message, level, createdAt: Date.now() };
      setToasts((prev) => [...prev.slice(-3), item]);
      const durationMs = level === 'error' ? 4600 : 3400;
      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
      toastTimersRef.current.set(id, timer);
    },
    []
  );

  // Listen to OS color-scheme changes when theme === 'system'
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    setSystemPrefersDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: 'paper' | 'sepia' | 'vinyl' =
    settings.theme === 'system' ? (systemPrefersDark ? 'vinyl' : 'paper') : settings.theme;

  const resolvedLocale: ResolvedLocale = useMemo(
    () => resolveLocale(settings.locale),
    [settings.locale]
  );

  const t = useCallback(
    (key: I18nKey, params?: Record<string, string | number>) =>
      translate(resolvedLocale, key, params),
    [resolvedLocale]
  );

  useEffect(() => {
    document.documentElement.lang = resolvedLocale === 'en' ? 'en' : 'zh-CN';
  }, [resolvedLocale]);

  const toggleFloatingMiniBar = useCallback(async () => {
    if (isTauriDesktop()) {
      const next = !showFloatingMiniBar;
      const opened = await toggleDesktopMiniBar(next);
      setShowFloatingMiniBar(opened);
    } else {
      setShowFloatingMiniBar((prev) => !prev);
    }
  }, [showFloatingMiniBar]);

  // Apply theme, accent preset & optional custom accent hex to document
  // Temporarily disables transitions during theme flips to prevent WebKit/WKWebView CSS-var desync
  useEffect(() => {
    const root = document.documentElement;
    const prevTheme = root.getAttribute('data-theme');
    const themeChanged = prevTheme !== resolvedTheme;
    if (themeChanged) {
      root.classList.add('theme-switching');
    }

    root.setAttribute('data-theme', resolvedTheme);
    root.setAttribute('data-accent', settings.accentPreset || 'terracotta');
    root.style.colorScheme = resolvedTheme === 'vinyl' ? 'dark' : 'light';

    const rgb = settings.customAccentHex ? hexToRgb(settings.customAccentHex) : null;
    if (rgb && settings.customAccentHex) {
      const [r, g, b] = rgb;
      const hoverRgb = [Math.max(0, r - 20), Math.max(0, g - 20), Math.max(0, b - 20)];
      root.style.setProperty('--accent', settings.customAccentHex);
      root.style.setProperty('--accent-hover', `rgb(${hoverRgb[0]}, ${hoverRgb[1]}, ${hoverRgb[2]})`);
      root.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.15)`);
      root.style.setProperty('--accent-ring', `rgba(${r}, ${g}, ${b}, 0.32)`);
    } else {
      root.style.removeProperty('--accent');
      root.style.removeProperty('--accent-hover');
      root.style.removeProperty('--accent-soft');
      root.style.removeProperty('--accent-ring');
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        resolvedTheme === 'vinyl' ? '#17191D' : resolvedTheme === 'sepia' ? '#345448' : '#C45D35'
      );
    }

    if (themeChanged) {
      void root.offsetHeight;
      const raf = window.requestAnimationFrame(() => {
        root.classList.remove('theme-switching');
      });
      return () => window.cancelAnimationFrame(raf);
    }
  }, [resolvedTheme, settings.accentPreset, settings.customAccentHex]);

  // Surface failed localStorage writes (P0-02): quota exceeded or other persist failures must
  // not silently lose data — show a dismissible, persistent banner instead of "已保存".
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

  // Persist core collections
  useEffect(() => saveBooks(books), [books]);  useEffect(() => saveCollections(collections), [collections]);
  useEffect(() => saveNotes(notes), [notes]);
  useEffect(() => saveDailyStats(dailyStats), [dailyStats]);
  useEffect(() => saveHistory(history), [history]);
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveActiveBookId(activeBookId), [activeBookId]);
  useEffect(() => savePlayQueue(playQueue), [playQueue]);
  useEffect(() => saveVoicePresets(voicePresets), [voicePresets]);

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

    const timers = toastTimersRef.current;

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
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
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

  // Helper: resolve effective TTS parameters honoring book's bound voice preset & primary engine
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

  // Sync audio playback parameters & Web Audio DSP when audio settings change.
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
      audio.defaultPlaybackRate = settings.playbackRate;
      audio.playbackRate = settings.playbackRate;
      audio.volume = Math.max(0, Math.min(1, effVolume));
    }
    audioProcessorRef.current.applyConfig({
      voiceBoost: settings.voiceBoost,
      trimSilence: settings.trimSilence,
      baseRate: settings.playbackRate,
      volumeScale: base,
      fading,
    });
  }, [
    settings.playbackRate,
    settings.volume,
    settings.voiceBoost,
    settings.trimSilence,
    settings.sleepFadeOutSec,
  ]);

  // Sync TTS params (rate/pitch/voice only). Volume fade is handled via setRuntimeVolume.
  useEffect(() => {
    ttsEngineRef.current.updateParams({
      rate: settings.ttsRate,
      pitch: settings.ttsPitch,
      voiceURI: settings.ttsVoiceURI || undefined,
    });
  }, [settings.ttsRate, settings.ttsPitch, settings.ttsVoiceURI]);

  // Sync Desktop Close-to-Tray preference to Rust Tauri backend
  useEffect(() => {
    void syncDesktopCloseToTray(settings.closeToTray);
  }, [settings.closeToTray]);

  const recordListeningDelta = useCallback(
    (deltaSec: number, completedChapter = false) => {
      if (deltaSec <= 0 && !completedChapter) return;
      const today = getTodayDateKey();
      setDailyStats((prev) => accumulateDailyStat(prev, today, deltaSec, completedChapter));
    },
    []
  );

  // P2-03: count a listening session explicitly on each user-initiated start
  // (stopped -> playing transition). Auto chapter/queue continuation briefly
  // toggles isPlaying through stopAllEngines(), so those internal handoffs are
  // suppressed via autoContinueAtRef and do NOT spawn a new session; pausing
  // then resuming still does.
  const prevIsPlayingRef = useRef(false);
  const autoContinueAtRef = useRef(0);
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
  }, [isPlaying]);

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
      preloader.pause();
      preloader.src = '';
    }
    setSentences([]);
    setCurrentSentenceIndex(0);
    setCurrentTime(0);
    setDuration(0);
    setIsLoadingChapter(false);
  }, [stopAllEngines]);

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

  // Unified TTS starter supporting A-B loop & progress persistence
  const startTtsFrom = useCallback(
    (
      book: Book,
      chIndex: number,
      chapter: BookChapter,
      sents: string[],
      startIdx: number
    ) => {
      const ttsParams = resolveTtsParamsForBook(book);
      const spokenSents = sents.map((s) =>
        applyPronunciationRules(s, settingsRef.current.pronunciationRules, book.id)
      );

      // Cancelable A-B loop restart (cleared by stopAllEngines) using the latest book snapshot.
      const scheduleLoopRestart = (sentenceIdx: number) => {
        if (ttsLoopTimerRef.current) window.clearTimeout(ttsLoopTimerRef.current);
        ttsLoopTimerRef.current = window.setTimeout(() => {
          ttsLoopTimerRef.current = null;
          const latestBook = booksRef.current.find((b) => b.id === book.id) ?? book;
          const latestChapter = latestBook.chapters[chIndex] ?? chapter;
          startTtsFrom(latestBook, chIndex, latestChapter, sents, sentenceIdx);
        }, 0);
      };

      setIsPlaying(true);
      ttsEngineRef.current.start(spokenSents, startIdx, {
        lang: ttsParams.lang,
        rate: ttsParams.rate,
        pitch: ttsParams.pitch,
        volume: ttsParams.volume,
        voiceURI: ttsParams.voiceURI,
        engineId: ttsParams.engineId,
        emotion: ttsParams.emotion,
        ttsConfig: ttsParams.ttsConfig,
        onEngineFallback: (reason) => showToast(reason, 'warning'),
        onSentenceStart: (idx) => {
          const loop = abLoopRef.current;
          if (loop.active && loop.a !== null && loop.b !== null && idx > loop.b) {
            scheduleLoopRestart(loop.a);
            return;
          }
          setCurrentSentenceIndex(idx);
          persistProgress(
            book.id,
            chIndex,
            'tts',
            0,
            chapter.durationSec ?? 0,
            idx,
            sents.length
          );
        },
        onChapterComplete: () => {
          const loop = abLoopRef.current;
          if (loop.active && loop.a !== null && loop.b !== null) {
            scheduleLoopRestart(loop.a);
            return;
          }
          const latestBook = booksRef.current.find((b) => b.id === book.id) ?? book;
          handleChapterEndedRef.current(latestBook, chIndex, 'tts');
        },
        onError: (msg) => {
          setPlayerError(msg);
          setIsPlaying(false);
        },
      });
    },
    [persistProgress, resolveTtsParamsForBook, showToast]
  );

  // Load chapter text & audio source whenever activeBook / activeChapterIndex changes
  const loadChapterResources = useCallback(
    async (
      book: Book,
      chIndex: number,
      preferredMode: PlaybackMode,
      opts?: {
        positionSec?: number;
        sentenceIndex?: number;
        autoPlay?: boolean;
      }
    ) => {
      const chapter = book.chapters[chIndex];
      if (!chapter) {
        setIsLoadingChapter(false);
        return;
      }
      const token = ++loadTokenRef.current;

      stopAllEngines();
      retryCountRef.current = 0;
      m4bChapterEndFiredRef.current = false;
      setAbLoop({ a: null, b: null, active: false });
      setPlayerError(null);
      setIsLoadingChapter(true);

      try {
      // 1. Load text content (inline or IndexedDB)
      let rawText = chapter.textContent ?? '';
      if (!rawText && chapter.hasStoredText) {
        rawText = (await getChapterText(chapterTextKey(book.id, chapter.id))) ?? '';
      }
      if (token !== loadTokenRef.current) return;

      const parsedSentences = rawText ? splitIntoSentences(rawText) : [];
      setSentences(parsedSentences);

      const hasAud = Boolean(
        chapter.localFilePath ||
          chapter.audioUrl ||
          chapter.localBlobKey ||
          chapter.cachedAudioKey
      );
      const hasTxt = parsedSentences.length > 0;

      let resolvedMode: PlaybackMode = preferredMode;
      if (resolvedMode === 'audio' && !hasAud && hasTxt) resolvedMode = 'tts';
      if (resolvedMode === 'tts' && !hasTxt && hasAud) resolvedMode = 'audio';
      setMode(resolvedMode);

      const startSent = Math.max(
        0,
        Math.min(opts?.sentenceIndex ?? 0, Math.max(0, parsedSentences.length - 1))
      );
      setCurrentSentenceIndex(startSent);

      // Compute chapter bounds for single-file M4B embedded chapters
      const chStart = typeof chapter.startSec === 'number' && Number.isFinite(chapter.startSec) ? chapter.startSec : 0;
      const chEnd =
        typeof chapter.endSec === 'number' && Number.isFinite(chapter.endSec) && chapter.endSec > chStart
          ? chapter.endSec
          : undefined;
      activeChapterBoundsRef.current = { startSec: chStart, endSec: chEnd };

      // 2. Prepare Audio Element (Priority: localFilePath > localBlobKey > cachedAudioKey > audioUrl)
      let audio = audioRef.current;
      if (audio) {
        if (hasAud) {
          const mediaKey = chapter.localFilePath
            ? `file:${chapter.localFilePath}`
            : chapter.localBlobKey
              ? `blob:${chapter.localBlobKey}`
              : chapter.cachedAudioKey
                ? `blob:${chapter.cachedAudioKey}`
                : `url:${chapter.audioUrl ?? ''}`;

          const rawTargetRel = opts?.positionSec ?? 0;
          const skipBounds = computeChapterSkipBounds({
            chapterStartSec: chStart,
            chapterDurationSec:
              chEnd !== undefined ? Math.max(0, chEnd - chStart) : chapter.durationSec ?? 0,
            skipIntroSec: book.skipIntroSec,
            skipOutroSec: book.skipOutroSec,
          });
          // Apply per-book Skip Intro only when starting a fresh chapter near 0s
          const targetRel =
            rawTargetRel <= 0.5 && (book.skipIntroSec ?? 0) > 0
              ? Math.max(0, skipBounds.effectiveStartSec - chStart)
              : rawTargetRel;
          const targetAbs = chStart + targetRel;

          // Fast path: switching chapters inside the SAME single-file M4B -> instant zero-reload seek!
          if (mediaKey && mediaKey === loadedMediaKeyRef.current && audio.src) {
            const rawDur = Number.isFinite(audio.duration) ? audio.duration : chapter.durationSec ?? 0;
            const chDur =
              chEnd !== undefined ? Math.max(0, chEnd - chStart) : Math.max(0, rawDur - chStart);
            setDuration(chDur || chapter.durationSec || 0);
            setCurrentTime(targetRel);
            if (Number.isFinite(targetAbs) && targetAbs >= 0) {
              try {
                audio.currentTime = targetAbs;
              } catch {
                // ignore if media not yet seekable
              }
            }
          } else {
            if (activeObjectUrlRef.current) {
              URL.revokeObjectURL(activeObjectUrlRef.current);
              activeObjectUrlRef.current = null;
            }
            loadedMediaKeyRef.current = '';

            let src = chapter.audioUrl ?? '';
            if (chapter.localFilePath) {
              try {
                src = await convertDesktopFileToSrc(chapter.localFilePath);
              } catch {
                setPlayerError('无法读取本地硬盘路径音频，请确认文件未被移动或删除。');
              }
            } else {
              const blobKey = chapter.localBlobKey || chapter.cachedAudioKey;
              if (blobKey) {
                const blob = await getAudioBlob(blobKey);
                if (token !== loadTokenRef.current) return;
                if (blob) {
                  const objUrl = URL.createObjectURL(blob);
                  activeObjectUrlRef.current = objUrl;
                  src = objUrl;
                } else if (!chapter.audioUrl) {
                  setPlayerError('本地音频缓存已丢失，请重新导入或重新合成该章节音频。');
                }
              }
            }

            if (token !== loadTokenRef.current) return;

            const corsSafe = AudiobookAudioProcessor.isCorsSafeSource(src);
            setIsCurrentAudioCorsSafe(corsSafe);

            // Prevent Web Audio CORS-muting if switching from a DSP-attached local track to a remote non-CORS track
            if (!corsSafe && audioProcessorRef.current.isAttached()) {
              audioProcessorRef.current.dispose();
              audio.pause();
              audio.src = '';
              const fresh = new Audio();
              fresh.preload = 'metadata';
              fresh.preservesPitch = true;
              audioRef.current = fresh;
              audioProcessorRef.current.attach(fresh);
              audio = fresh;
              setAudioElVersion((v) => v + 1);
            }

            audio.src = src;
            loadedMediaKeyRef.current = mediaKey;
            audio.defaultPlaybackRate = settingsRef.current.playbackRate;
            audio.playbackRate = settingsRef.current.playbackRate;
            audio.volume = settingsRef.current.volume;

            setCurrentTime(targetRel);
            setDuration(chEnd !== undefined ? chEnd - chStart : chapter.durationSec ?? 0);

            const targetAudioEl = audio;
            targetAudioEl.onloadedmetadata = () => {
              if (token !== loadTokenRef.current) return;
              targetAudioEl.defaultPlaybackRate = settingsRef.current.playbackRate;
              targetAudioEl.playbackRate = settingsRef.current.playbackRate;
              const rawDur = Number.isFinite(targetAudioEl.duration)
                ? targetAudioEl.duration
                : chapter.durationSec ?? 0;
              const chDur =
                chEnd !== undefined ? Math.max(0, chEnd - chStart) : Math.max(0, rawDur - chStart);
              setDuration(chDur);
              if (targetAbs > 0 && (rawDur === 0 || targetAbs < rawDur - 0.5)) {
                targetAudioEl.currentTime = targetAbs;
              }
            };
          }

          preloadNextAudioChapter(book, chIndex);
        } else {
          if (activeObjectUrlRef.current) {
            URL.revokeObjectURL(activeObjectUrlRef.current);
            activeObjectUrlRef.current = null;
          }
          loadedMediaKeyRef.current = '';
          setIsCurrentAudioCorsSafe(true);
          audio.src = '';
          setCurrentTime(0);
          setDuration(chapter.durationSec ?? 0);
        }
      }

      if (token === loadTokenRef.current) {
        setIsLoadingChapter(false);
      }

      // 3. Auto-play if requested
      if (opts?.autoPlay) {
        pushHistoryEntry(book, chIndex, resolvedMode);
        if (resolvedMode === 'audio' && audio && hasAud) {
          try {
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
                hasTxt
                  ? '音频流加载受限或需手动触发播放，您可点击播放重试，或切换为「TTS 文稿朗读」模式。'
                  : '音频加载失败或网络受限，请检查网络后重试。'
              );
            }
          }
        } else if (resolvedMode === 'tts' && hasTxt) {
          startTtsFrom(book, chIndex, chapter, parsedSentences, startSent);
        }
      }
      } catch (err) {
        if (token === loadTokenRef.current) {
          setPlayerError(
            err instanceof Error && err.message
              ? `章节资源加载失败：${err.message}`
              : '章节资源加载失败，请稍后重试。'
          );
        }
      } finally {
        if (token === loadTokenRef.current) {
          setIsLoadingChapter(false);
        }
      }
    },
    [
      preloadNextAudioChapter,
      pushHistoryEntry,
      startTtsFrom,
      stopAllEngines,
    ]
  );

  // Ref for chapter completion callback (supports auto-next chapter & Play Queue handoff)
  const handleChapterEndedRef = useRef<
    (book: Book, chIndex: number, playMode: PlaybackMode) => void
  >(() => {});

  handleChapterEndedRef.current = (book, chIndex, playMode) => {
    recordListeningDelta(0, true);
    persistProgress(
      book.id,
      chIndex,
      playMode,
      0,
      book.chapters[chIndex]?.durationSec ?? 0,
      0,
      sentences.length,
      chIndex
    );

    if (sleepTimerRef.current.type === 'end-of-chapter') {
      setSleepTimerState({ type: 'off' });
      setSleepRemainingSec(null);
      stopAllEngines();
      showToast('本章已播完，睡眠定时器已自动暂停播放', 'info');
      return;
    }

    if (chIndex + 1 < book.chapters.length) {
      const nextIdx = chIndex + 1;
      setActiveChapterIndex(nextIdx);
      autoContinueAtRef.current = Date.now();
      void loadChapterResources(book, nextIdx, playMode, {
        positionSec: 0,
        sentenceIndex: 0,
        autoPlay: true,
      });
      return;
    }

    // Current book finished -> check Play Queue for automatic handoff
    const nextQueued = playQueueRef.current[0];
    if (nextQueued) {
      const queuedBook = booksRef.current.find((b) => b.id === nextQueued.bookId);
      setPlayQueue((prev) => prev.filter((item) => item.id !== nextQueued.id));
      if (queuedBook) {
        const targetCh = Math.min(
          nextQueued.chapterIndex,
          Math.max(0, queuedBook.chapters.length - 1)
        );
        setActiveBookId(queuedBook.id);
        setActiveChapterIndex(targetCh);
        showToast(`队列续播：《${queuedBook.title}》`, 'info');
        autoContinueAtRef.current = Date.now();
        void loadChapterResources(queuedBook, targetCh, queuedBook.progress.mode, {
          positionSec: targetCh === queuedBook.progress.chapterIndex ? queuedBook.progress.positionSec : 0,
          sentenceIndex:
            targetCh === queuedBook.progress.chapterIndex ? queuedBook.progress.sentenceIndex : 0,
          autoPlay: true,
        });
        return;
      }
    }

    stopAllEngines();
    showToast(`《${book.title}》全部章节已收听完毕`, 'success');
  };

  // Wire audio element events (with automatic exponential backoff retry for remote streams)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    // Reset the 3s progress-save throttle only when the active chapter actually changes,
    // so high-frequency timeupdate ticks no longer re-arm it on every listener re-registration.
    const chapterIdentity = `${activeBook?.id ?? ''}:${activeChapterIndex}`;
    if (chapterIdentity !== activeChapterIdentityRef.current) {
      activeChapterIdentityRef.current = chapterIdentity;
      lastSavedSecRef.current = 0;
    }

    const onTimeUpdate = () => {
      const bounds = activeChapterBoundsRef.current;
      const absT = audio.currentTime;
      const relT = Math.max(0, absT - bounds.startSec);
      const rawDur = Number.isFinite(audio.duration) ? audio.duration : 0;
      const chDur =
        bounds.endSec !== undefined
          ? Math.max(0, bounds.endSec - bounds.startSec)
          : rawDur > 0
            ? Math.max(0, rawDur - bounds.startSec)
            : durationRef.current;

      // A-B Loop check in audio mode
      const loop = abLoopRef.current;
      if (loop.active && loop.a !== null && loop.b !== null && relT >= loop.b) {
        audio.currentTime = bounds.startSec + loop.a;
        setCurrentTime(loop.a);
        return;
      }

      // Single-file M4B embedded chapter end boundary check + Per-book Skip Outro check
      const skipBounds = activeBook
        ? computeChapterSkipBounds({
            chapterStartSec: bounds.startSec,
            chapterDurationSec: chDur,
            skipIntroSec: activeBook.skipIntroSec,
            skipOutroSec: activeBook.skipOutroSec,
          })
        : { effectiveStartSec: bounds.startSec, outroTriggerSec: null };

      const hitM4bEnd = bounds.endSec !== undefined && absT >= bounds.endSec - 0.18;
      const hitSkipOutro =
        skipBounds.outroTriggerSec !== null &&
        absT >= skipBounds.outroTriggerSec &&
        !abLoopRef.current.active;

      if ((hitM4bEnd || hitSkipOutro) && !m4bChapterEndFiredRef.current) {
        m4bChapterEndFiredRef.current = true;
        if (activeBook) {
          handleChapterEndedRef.current(activeBook, activeChapterIndex, 'audio');
        }
        return;
      }

      setCurrentTime(relT);
      if (chDur > 0) {
        setDuration(chDur);
      }

      if (sentences.length > 0 && chDur > 0) {
        const approxIdx = Math.min(
          sentences.length - 1,
          Math.floor((relT / chDur) * sentences.length)
        );
        setCurrentSentenceIndex(approxIdx);
      }

      if (activeBook && Math.abs(relT - lastSavedSecRef.current) >= 3) {
        lastSavedSecRef.current = relT;
        persistProgress(
          activeBook.id,
          activeChapterIndex,
          'audio',
          relT,
          chDur,
          0,
          sentences.length
        );
      }
    };

    const onEnded = () => {
      if (activeBook) {
        handleChapterEndedRef.current(activeBook, activeChapterIndex, 'audio');
      }
    };

    const onError = () => {
      if (mode !== 'audio' || !audio.src) return;
      const isRemote = /^https?:\/\//i.test(audio.src);
      const maxRetries = Math.max(0, Math.min(3, settingsRef.current.ttsConfig?.maxRetries ?? 2));
      if (isRemote && retryCountRef.current < maxRetries) {
        retryCountRef.current += 1;
        const attempt = retryCountRef.current;
        const delayMs = attempt * 1200;
        const resumeAt = audio.currentTime || currentTimeRef.current;
        setPlayerError(`网络音频流中断，${(delayMs / 1000).toFixed(1)} 秒后自动重连（第 ${attempt}/${maxRetries} 次）...`);
        if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = window.setTimeout(() => {
          retryTimerRef.current = null;
          const target = audioRef.current;
          if (!target || !target.src) return;
          const url = target.src;
          target.src = '';
          target.src = url;
          // Setting currentTime before metadata is loaded is ignored by browsers; seek on loadedmetadata.
          const restorePosition = () => {
            target.removeEventListener('loadedmetadata', restorePosition);
            try {
              target.currentTime = resumeAt;
            } catch {
              // ignore if media not seekable yet
            }
          };
          target.addEventListener('loadedmetadata', restorePosition);
          target.load();
          void target
            .play()
            .then(() => {
              setPlayerError(null);
              setIsPlaying(true);
            })
            .catch(() => {
              setIsPlaying(false);
            });
        }, delayMs);
        return;
      }

      setIsPlaying(false);
      setPlayerError(
        canUseTts
          ? '音频流多次重连失败（可能受网络环境影响），可点击上方切换「TTS 文本朗读」继续听书。'
          : '音频播放失败，请检查网络连接、音频缓存或稍后重试。'
      );
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);
    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, [
    activeBook,
    activeChapterIndex,
    audioElVersion,
    canUseTts,
    mode,
    persistProgress,
    sentences.length,
  ]);

  // Initial hydrate active book chapter on first mount (without autoPlay)
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current || !activeBook) return;
    hydratedRef.current = true;
    const idx = Math.min(
      activeBook.progress.chapterIndex,
      Math.max(0, activeBook.chapters.length - 1)
    );
    setActiveChapterIndex(idx);
    void loadChapterResources(activeBook, idx, activeBook.progress.mode, {
      positionSec: activeBook.progress.positionSec,
      sentenceIndex: activeBook.progress.sentenceIndex,
      autoPlay: false,
    });
  }, [activeBook, loadChapterResources]);

  // Listening duration tracker (every 5s while playing)
  useEffect(() => {
    if (!isPlaying) return;
    const interval = window.setInterval(() => {
      recordListeningDelta(5, false);
    }, 5000);
    return () => window.clearInterval(interval);
  }, [isPlaying, recordListeningDelta]);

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
        trimSilence: settingsRef.current.trimSilence,
        baseRate: settingsRef.current.playbackRate,
        volumeScale: settingsRef.current.volume,
        fading: false,
      });
    };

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
          trimSilence: settingsRef.current.trimSilence,
          baseRate: settingsRef.current.playbackRate,
          volumeScale: base,
          fading: shouldFade,
        });
      }

      if (rem <= 0) {
        stopAllEngines();
        resetFade();
        setSleepTimerState({ type: 'off' });
        setSleepRemainingSec(null);
        showToast('睡眠定时已到，已平滑淡出并暂停播放，晚安', 'info');
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => {
      window.clearInterval(id);
      resetFade();
    };
  }, [sleepTimer, showToast, stopAllEngines]);

  const pause = useCallback(() => {
    lastPausedAtRef.current = Date.now();
    stopAllEngines();
    if (activeBook) {
      const relPos =
        mode === 'audio' && audioRef.current
          ? Math.max(0, audioRef.current.currentTime - activeChapterBoundsRef.current.startSec)
          : currentTime;
      persistProgress(
        activeBook.id,
        activeChapterIndex,
        mode,
        relPos,
        duration,
        currentSentenceIndex,
        sentences.length
      );
    }
  }, [
    activeBook,
    activeChapterIndex,
    currentSentenceIndex,
    currentTime,
    duration,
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
              currentSentenceIndex
            );
          } else {
            void loadChapterResources(activeBook, activeChapterIndex, 'tts', {
              positionSec: currentTimeRef.current,
              sentenceIndex: currentSentenceIndex,
              autoPlay: true,
            });
          }
          return;
        }
        setPlayerError('当前章节没有音频流。');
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
          showToast(`久停续播：已自动智能回退 ${rewind.rewoundBySec} 秒`, 'info');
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
              ? '无法播放远程音频流，建议切换至「TTS 文稿朗读」模式体验。'
              : '音频播放被浏览器拦截或加载失败，请再试一次。'
          );
        }
      }
    } else {
      if (sentences.length === 0) {
        setPlayerError('当前章节暂无文本可供 TTS 朗读。');
        return;
      }
      startTtsFrom(activeBook, activeChapterIndex, activeChapter, sentences, currentSentenceIndex);
    }
  }, [
    activeBook,
    activeChapter,
    activeChapterIndex,
    canUseTts,
    currentSentenceIndex,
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
      if (opts?.expandPlayer) {
        openImmersivePlayer();
      }

      void loadChapterResources(target, chIdx, targetMode, {
        positionSec: posSec,
        sentenceIndex: sentIdx,
        autoPlay: opts?.autoPlay ?? true,
      });
    },
    [loadChapterResources, openImmersivePlayer]
  );

  const seekAudio = useCallback(
    (sec: number) => {
      const audio = audioRef.current;
      if (!audio || mode !== 'audio') return;
      const bounds = activeChapterBoundsRef.current;
      const maxDur =
        bounds.endSec !== undefined
          ? Math.max(0, bounds.endSec - bounds.startSec)
          : duration || Math.max(0, (audio.duration || 0) - bounds.startSec);
      const clamped = Math.max(0, Math.min(sec, maxDur));
      audio.currentTime = bounds.startSec + clamped;
      setCurrentTime(clamped);
    },
    [duration, mode]
  );

  const skipBy = useCallback(
    (deltaSec: number) => {
      if (mode === 'audio') {
        seekAudio(currentTime + deltaSec);
      } else if (sentences.length > 0) {
        const step = deltaSec > 0 ? 1 : -1;
        const nextIdx = Math.max(0, Math.min(sentences.length - 1, currentSentenceIndex + step));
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
      currentSentenceIndex,
      currentTime,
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

      if (mode === 'audio' && duration > 0) {
        const targetSec = (clamped / sentences.length) * duration;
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
      duration,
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
      showToast('已经是最后一章了', 'info');
    }
  }, [activeBook, activeChapterIndex, isPlaying, selectChapter, showToast]);

  const prevChapter = useCallback(() => {
    if (!activeBook) return;
    if (activeChapterIndex > 0) {
      selectChapter(activeChapterIndex - 1, isPlaying);
    } else {
      showToast('已经是第一章了', 'info');
    }
  }, [activeBook, activeChapterIndex, isPlaying, selectChapter, showToast]);

  const switchMode = useCallback(
    (targetMode: PlaybackMode) => {
      if (!activeBook || !activeChapter || targetMode === mode) return;
      if (targetMode === 'audio' && !canUseAudio) {
        showToast('当前章节仅包含文稿，无法切换到原声音频', 'warning');
        return;
      }
      if (targetMode === 'tts' && !canUseTts) {
        showToast('当前章节没有文稿文本，无法切换到 TTS 朗读', 'warning');
        return;
      }
      const wasPlaying = isPlaying;
      stopAllEngines();
      setMode(targetMode);
      setPlayerError(null);
      if (wasPlaying) {
        void loadChapterResources(activeBook, activeChapterIndex, targetMode, {
          positionSec: currentTime,
          sentenceIndex: currentSentenceIndex,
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
      currentSentenceIndex,
      currentTime,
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
      if (timer.type === 'off') showToast('已关闭睡眠定时', 'info');
      else if (timer.type === 'end-of-chapter') showToast('已设置：播完本章后自动暂停', 'success');
      else showToast(`已设置睡眠定时：${timer.totalMinutes} 分钟后暂停`, 'success');
    },
    [showToast]
  );

  // A-B Loop controls (works in both Audio seconds & TTS sentence ranges)
  const setLoopPointA = useCallback(() => {
    if (mode === 'audio') {
      const pt = Math.max(0, Math.round(currentTime * 10) / 10);
      setAbLoop({ a: pt, b: null, active: false });
      showToast(`已设 A 点（${formatTime(pt)}），请继续播放到终点后点击「设 B 点」`, 'info');
    } else {
      setAbLoop({ a: currentSentenceIndex, b: null, active: false });
      showToast(`已设 A 点（第 ${currentSentenceIndex + 1} 句），请定位到结束句后点击「设 B 点」`, 'info');
    }
  }, [currentSentenceIndex, currentTime, mode, showToast]);

  const setLoopPointB = useCallback(() => {
    const cur = abLoopRef.current;
    if (cur.a === null) {
      showToast('请先点击「设 A 点」确定复读起点', 'warning');
      return;
    }
    if (mode === 'audio') {
      const pt = Math.max(0, Math.round(currentTime * 10) / 10);
      if (pt <= cur.a + 0.5) {
        showToast('B 点必须晚于 A 点至少 0.5 秒', 'warning');
        return;
      }
      setAbLoop({ a: cur.a, b: pt, active: true });
      seekAudio(cur.a);
      showToast(`已开启 A-B 复读（${formatTime(cur.a)} → ${formatTime(pt)}）`, 'success');
    } else {
      if (currentSentenceIndex < cur.a) {
        showToast('B 点句号需大于或等于 A 点', 'warning');
        return;
      }
      setAbLoop({ a: cur.a, b: currentSentenceIndex, active: true });
      jumpToSentence(cur.a, isPlaying);
      showToast(`已开启 A-B 句段复读（第 ${cur.a + 1} ~ ${currentSentenceIndex + 1} 句）`, 'success');
    }
  }, [currentSentenceIndex, currentTime, isPlaying, jumpToSentence, mode, seekAudio, showToast]);

  const clearAbLoop = useCallback(() => {
    setAbLoop({ a: null, b: null, active: false });
    showToast('已取消 A-B 复读区间', 'info');
  }, [showToast]);

  const updateSettings = useCallback((partial: Partial<PlayerSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  // Custom Collections CRUD
  const createCollection = useCallback(
    (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      // Read current collections via ref so we can fire the toast OUTSIDE of
      // the state updater (the previous version called showToast inside the
      // updater, which is a side-effect inside a React render-phase function).
      if (collectionsRef.current.includes(clean)) {
        showToast(`书单「${clean}」已存在`, 'warning');
        return;
      }
      setCollections((prev) =>
        prev.includes(clean) ? prev : [...prev, clean]
      );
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
      for (const t of targets) {
        await cleanupBookMedia(t, remaining);
      }
      // Functional update avoids overwriting concurrent changes / resurrecting deleted books.
      setBooks((prev) => prev.filter((b) => !idSet.has(b.id)));
      setNotes((prev) => prev.filter((n) => !idSet.has(n.bookId)));
      setPlayQueue((prev) => prev.filter((q) => !idSet.has(q.bookId)));
      showToast(`已批量移出 ${targets.length} 本书籍`, 'info');
    },
    [activeBookId, clearActiveMedia, loadChapterResources, showToast, stopAllEngines]
  );

  const addBook = useCallback(
    (book: Book, autoPlay = false) => {
      setBooks((prev) => [{ ...book, updatedAt: book.updatedAt ?? Date.now() }, ...prev]);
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
    [activeBookId, activeChapterIndex, isPlaying, loadChapterResources]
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

  const restoreBackupPayload = useCallback(
    (payload: EchoShelfBackupPayload, strategy: 'merge' | 'replace') => {
      stopAllEngines();
      // Re-attach the local Audiobookshelf token to any sanitized ABS books so a restored
      // backup (where ?token= was stripped on export) stays playable when a server is configured.
      const incomingBooks = attachAbsTokenToBooks(payload.books, settingsRef.current.audiobookshelfConfig);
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
        const firstBook = payload.books[0] ?? null;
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
        void cleanupOrphanedMedia(payload.books).catch(() => {});
        showToast(`已覆盖恢复 ${payload.books.length} 本书与 ${payload.notes.length} 条笔记`, 'success');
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
      showToast(`已合并恢复 ${payload.books.length} 本书与 ${payload.notes.length} 条笔记`, 'success');
    },
    [clearActiveMedia, loadChapterResources, showToast, stopAllEngines]
  );

  // Opt-in silent background WebDAV auto-sync scheduler.
  // - Refs keep the interval stable so frequent playback state updates never reset it.
  // - A debounced pass after library changes + periodic interval + visibility flush (keepalive).
  // - Exponential backoff (1m -> 5m -> 15m -> 60m) after consecutive failures.
  const autoWebDavBusyRef = useRef(false);
  const autoWebDavFailureCountRef = useRef(0);
  const autoWebDavNextAllowedAtRef = useRef(0);
  const exportBackupPayloadRef = useRef(exportBackupPayload);
  exportBackupPayloadRef.current = exportBackupPayload;
  const runSilentWebDavPushRef = useRef<
    (reason?: 'interval' | 'debounce' | 'visibility') => Promise<void>
  >(async () => {});
  const webdavAutoSyncEnabled = settings.webdavConfig.enabled;
  const webdavAutoSyncFlag = settings.webdavConfig.autoSyncEnabled;
  const webdavAutoSyncEndpoint = settings.webdavConfig.endpointUrl;
  const webdavAutoSyncIntervalMin = settings.webdavConfig.autoSyncIntervalMin;

  useEffect(() => {
    if (!webdavAutoSyncEnabled || !webdavAutoSyncFlag || !webdavAutoSyncEndpoint.trim()) return;
    let disposed = false;

    const runSilentPush = async (
      reason: 'interval' | 'debounce' | 'visibility' = 'interval'
    ) => {
      if (disposed || autoWebDavBusyRef.current) return;
      const now = Date.now();
      if (now < autoWebDavNextAllowedAtRef.current) return;
      const cfg = settingsRef.current.webdavConfig;
      if (!shouldTriggerAutoWebDavSync(cfg, now)) return;
      autoWebDavBusyRef.current = true;
      try {
        const payload = await exportBackupPayloadRef.current();
        if (disposed) return;
        await uploadBackupToWebDav(cfg, payload, { keepalive: reason === 'visibility' });
        if (disposed) return;
        autoWebDavFailureCountRef.current = 0;
        autoWebDavNextAllowedAtRef.current = 0;
        setSettings((prev) => ({
          ...prev,
          webdavConfig: {
            ...prev.webdavConfig,
            lastSyncedAt: Date.now(),
          },
        }));
      } catch (err) {
        autoWebDavFailureCountRef.current += 1;
        const failures = autoWebDavFailureCountRef.current;
        autoWebDavNextAllowedAtRef.current = Date.now() + computeWebDavBackoffMs(failures);
        if (failures === 1 && !disposed) {
          const msg = err instanceof Error && err.message ? err.message : '未知错误';
          showToast(`WebDAV 自动同步失败：${msg}（将自动退避重试）`, 'warning');
        }
      } finally {
        autoWebDavBusyRef.current = false;
      }
    };
    runSilentWebDavPushRef.current = runSilentPush;

    const interval = window.setInterval(() => {
      void runSilentPush('interval');
    }, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void runSilentPush('visibility');
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    showToast,
    webdavAutoSyncEnabled,
    webdavAutoSyncEndpoint,
    webdavAutoSyncFlag,
    webdavAutoSyncIntervalMin,
  ]);

  // Debounced sync after library data settles (does not touch the sync interval above).
  useEffect(() => {
    if (!webdavAutoSyncEnabled || !webdavAutoSyncFlag || !webdavAutoSyncEndpoint.trim()) return;
    const timer = window.setTimeout(() => {
      void runSilentWebDavPushRef.current('debounce');
    }, 20_000);
    return () => window.clearTimeout(timer);
  }, [
    collections,
    dailyStats,
    history,
    notes,
    playQueue,
    voicePresets,
    books,
    webdavAutoSyncEnabled,
    webdavAutoSyncEndpoint,
    webdavAutoSyncFlag,
  ]);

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
      showToast(`已从书架移除《${target.title}》`, 'info');
    },
    [activeBookId, clearActiveMedia, loadChapterResources, showToast, stopAllEngines]
  );

  const toggleFavorite = useCallback((bookId: string) => {
    setBooks((prev) =>
      prev.map((b) => (b.id === bookId ? { ...b, isFavorite: !b.isFavorite } : b))
    );
  }, []);

  const addNote = useCallback(
    (noteText: string, tag?: string, customExcerpt?: string): BookmarkNote | null => {
      if (!activeBook || !activeChapter) return null;
      const excerpt =
        customExcerpt ??
        (sentences[currentSentenceIndex] ||
          `${activeChapter.title} · ${formatTime(currentTime)}`);

      const newNote: BookmarkNote = {
        id: generateId('note'),
        bookId: activeBook.id,
        bookTitle: activeBook.title,
        chapterIndex: activeChapterIndex,
        chapterTitle: activeChapter.title,
        mode,
        positionSec: Math.round(currentTime),
        sentenceIndex: currentSentenceIndex,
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
      currentSentenceIndex,
      currentTime,
      mode,
      sentences,
      showToast,
    ]
  );

  const deleteNote = useCallback(
    (noteId: string) => {
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      showToast('已删除该条笔记', 'info');
    },
    [showToast]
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

  // Desktop System Tray + Global Media Hotkeys + Floating Mini-Bar & Android Foreground Media Service wiring
  const nativeActionHandlersRef = useRef({
    togglePlay,
    play: startCurrentPlayback,
    prevChapter,
    nextChapter,
    pause,
    skipBy,
  });
  nativeActionHandlersRef.current = {
    togglePlay,
    play: startCurrentPlayback,
    prevChapter,
    nextChapter,
    pause,
    skipBy,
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
  }, [activeBook, activeChapter, isPlaying, resolvedTheme, sentences, settings.customAccentHex, resolvedLocale]);

  const broadcastMiniBarStateRef = useRef(broadcastMiniBarState);
  broadcastMiniBarStateRef.current = broadcastMiniBarState;

  useEffect(() => {
    broadcastMiniBarState();
  }, [broadcastMiniBarState, currentSentenceIndex]);

  useEffect(() => {
    const dispatch = (action: NativeTrayAction) => {
      const h = nativeActionHandlersRef.current;
      if (action === 'play') void h.play();
      else if (action === 'pause') h.pause();
      else if (action === 'toggle-play') h.togglePlay();
      else if (action === 'prev-chapter') h.prevChapter();
      else if (action === 'next-chapter') h.nextChapter();
      else if (action === 'skip-back') h.skipBy(-settingsRef.current.skipBackSec);
      else if (action === 'skip-forward') h.skipBy(settingsRef.current.skipForwardSec);
      else if (action === 'show-main') void showDesktopMainWindow();
      else if (action === 'stop') h.pause();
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

  // Register OS media keys only during active playback so idle EchoShelf never hijacks
  // Spotify / browser media keys (P1-24).
  useEffect(() => {
    void syncDesktopMediaHotkeys(isPlaying);
    return () => {
      void syncDesktopMediaHotkeys(false);
    };
  }, [isPlaying]);

  const hasPlayedOnceRef = useRef(false);
  useEffect(() => {
    if (isPlaying) {
      hasPlayedOnceRef.current = true;
    }
    if (!activeBook || !activeChapter) {
      if (hasPlayedOnceRef.current) {
        void stopAndroidMediaNotification();
      }
      return;
    }
    if (!hasPlayedOnceRef.current) return;
    void updateAndroidMediaNotification({
      title: activeBook.title,
      subtitle: `${activeChapter.title} · ${activeBook.author}`,
      isPlaying,
    });
  }, [activeBook, activeChapter, isPlaying]);

  // Media Session API integration (lock-screen & hardware media keys)
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    if (!activeBook || !activeChapter) {
      try {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = 'none';
      } catch {
        // ignore
      }
      return;
    }
    navigator.mediaSession.metadata = new MediaMetadata({
      title: activeChapter.title,
      artist: activeBook.author,
      album: activeBook.title,
      artwork: activeBook.coverUrl
        ? [{ src: activeBook.coverUrl, sizes: '512x512', type: 'image/jpeg' }]
        : [],
    });
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

    navigator.mediaSession.setActionHandler('play', () => void startCurrentPlayback());
    navigator.mediaSession.setActionHandler('pause', () => pause());
    navigator.mediaSession.setActionHandler('seekbackward', () =>
      skipBy(-settingsRef.current.skipBackSec)
    );
    navigator.mediaSession.setActionHandler('seekforward', () =>
      skipBy(settingsRef.current.skipForwardSec)
    );
    navigator.mediaSession.setActionHandler('previoustrack', () => prevChapter());
    navigator.mediaSession.setActionHandler('nexttrack', () => nextChapter());
  }, [
    activeBook,
    activeChapter,
    isPlaying,
    nextChapter,
    pause,
    prevChapter,
    skipBy,
    startCurrentPlayback,
  ]);

  // Customizable global keyboard shortcuts when not typing in form controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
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
      const sc = settingsRef.current.shortcuts;
      if (matchesShortcut(e, sc.togglePlay)) {
        e.preventDefault();
        togglePlay();
      } else if (matchesShortcut(e, sc.skipBack)) {
        e.preventDefault();
        skipBy(-settingsRef.current.skipBackSec);
      } else if (matchesShortcut(e, sc.skipForward)) {
        e.preventDefault();
        skipBy(settingsRef.current.skipForwardSec);
      } else if (matchesShortcut(e, sc.quickBookmark)) {
        if (activeBook) {
          e.preventDefault();
          setOpenQuickNoteModal(true);
        }
      } else if (matchesShortcut(e, sc.speedUp)) {
        const key = mode === 'audio' ? 'playbackRate' : 'ttsRate';
        const cur = settingsRef.current[key];
        const next = Math.min(mode === 'audio' ? 3 : 2.5, Math.round((cur + 0.25) * 100) / 100);
        updateSettings({ [key]: next });
        showToast(`语速/倍速：${next}x`, 'info');
      } else if (matchesShortcut(e, sc.speedDown)) {
        const key = mode === 'audio' ? 'playbackRate' : 'ttsRate';
        const cur = settingsRef.current[key];
        const next = Math.max(0.5, Math.round((cur - 0.25) * 100) / 100);
        updateSettings({ [key]: next });
        showToast(`语速/倍速：${next}x`, 'info');
      } else if (matchesShortcut(e, sc.toggleImmersive)) {
        if (activeBook) {
          e.preventDefault();
          if (activeTab === 'player') closeImmersivePlayer();
          else openImmersivePlayer();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeBook,
    activeTab,
    closeImmersivePlayer,
    isPlayerExpanded,
    mode,
    openImmersivePlayer,
    openQuickNoteModal,
    showToast,
    skipBy,
    togglePlay,
    updateSettings,
  ]);

  const progressValue: PlaybackProgressValue = useMemo(
    () => ({
      currentTime,
      duration,
      currentSentenceIndex,
      sleepRemainingSec,
    }),
    [currentSentenceIndex, currentTime, duration, sleepRemainingSec]
  );

  const value: EchoShelfContextValue = useMemo(
    () => ({
      activeTab,
      setActiveTab,
      openImmersivePlayer,
      closeImmersivePlayer,
      isPlayerExpanded,
      setIsPlayerExpanded,
      resolvedTheme,
      resolvedLocale,
      t,
      showFloatingMiniBar,
      toggleFloatingMiniBar,
      toasts,
      showToast,
      dismissToast,
      books,
      collections,
      notes,
      dailyStats,
      history,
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
      updateBookChapters,
      attachChapterAudioBlob,
      removeBook,
      toggleFavorite,
      addNote,
      deleteNote,
      jumpToNote,
      exportBackupPayload,
      restoreBackupPayload,
      enqueueBook,
      playNextInQueue,
      removeFromQueue,
      moveQueueItem,
      clearQueue,
      playQueueItem,
      cachingChapterKey,
      cacheChapterAudio,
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
      openQuickNoteModal,
      setOpenQuickNoteModal,
      storageQuotaExceeded,
      storageErrorDismissed,
      dismissStorageError: () => setStorageErrorDismissed(true),
    }),
    [
      abLoop,
      activeBook,
      activeChapter,
      activeChapterIndex,
      activeTab,
      addBook,
      addNote,
      applyVoicePreset,
      attachChapterAudioBlob,
      availableVoices,
      batchAddBooksToCollection,
      batchRemoveBooks,
      batchSetFavorite,
      bindVoicePresetToBook,
      books,
      cacheChapterAudio,
      cachingChapterKey,
      canUseAudio,
      canUseTts,
      clearAbLoop,
      clearQueue,
      closeImmersivePlayer,
      collections,
      createCollection,
      dailyStats,
      deleteCollection,
      deleteNote,
      deleteVoicePreset,
      dismissToast,
      enqueueBook,
      exportBackupPayload,
      history,
      isCurrentAudioCorsSafe,
      isLoadingChapter,
      isPlayerExpanded,
      isPlaying,
      jumpToNote,
      jumpToSentence,
      mode,
      moveQueueItem,
      nextChapter,
      notes,
      openImmersivePlayer,
      openQuickNoteModal,
      pause,
      playBook,
      playNextInQueue,
      playQueue,
      playQueueItem,
      playerError,
      prevChapter,
      removeBook,
      removeFromQueue,
      resolvedLocale,
      resolvedTheme,
      restoreBackupPayload,
      restoreSeedBooks,
      saveVoicePreset,
      seekAudio,
      selectChapter,
      sentences,
      setActiveTab,
      setLoopPointA,
      setLoopPointB,
      setSleepTimer,
      settings,
      showFloatingMiniBar,
      storageQuotaExceeded,
      storageErrorDismissed,
      showToast,
      skipBy,
      sleepTimer,
      switchMode,
      t,
      toasts,
      toggleBookCollection,
      toggleFavorite,
      toggleFloatingMiniBar,
      togglePlay,
      updateBookChapters,
      updateBookMeta,
      updateSettings,
      voicePresets,
    ]
  );

  return (
    <EchoShelfContext.Provider value={value}>
      <PlaybackProgressContext.Provider value={progressValue}>
        {children}
      </PlaybackProgressContext.Provider>
    </EchoShelfContext.Provider>
  );
};

export function useEchoShelf(): EchoShelfContextValue {
  const ctx = useContext(EchoShelfContext);
  if (!ctx) throw new Error('useEchoShelf must be used within EchoShelfProvider');
  return ctx;
}
