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
  SleepTimerMode,
} from '../types/book';
import {
  cleanupBookMedia,
  createLibraryBackup,
  type EchoShelfBackupPayload,
  loadActiveBookId,
  loadBooks,
  loadDailyStats,
  loadHistory,
  loadNotes,
  loadSettings,
  saveActiveBookId,
  saveBooks,
  saveDailyStats,
  saveHistory,
  saveNotes,
  saveSettings,
} from '../storage/libraryStore';
import { chapterTextKey, getAudioBlob, getChapterText } from '../storage/mediaDb';
import { TTSEngine, type TTSVoiceOption } from '../player/ttsEngine';
import { isAndroidNativeTtsAvailable, NativeTts } from '../player/nativeTts';
import {
  formatTime,
  generateId,
  getTodayDateKey,
  splitIntoSentences,
} from '../utils/format';
import { SEED_PUBLIC_DOMAIN_BOOKS } from '../data/seedBooks';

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
  isPlayerExpanded: boolean;
  setIsPlayerExpanded: (expanded: boolean) => void;
  toast: string | null;
  showToast: (message: string) => void;

  // Library Data
  books: Book[];
  notes: BookmarkNote[];
  dailyStats: DailyListeningStat[];
  history: ListeningHistoryEntry[];
  settings: PlayerSettings;
  updateSettings: (partial: Partial<PlayerSettings>) => void;

  // Library Mutations
  addBook: (book: Book, autoPlay?: boolean) => void;
  restoreSeedBooks: () => void;
  updateBookMeta: (
    bookId: string,
    updates: Partial<Pick<Book, 'title' | 'author' | 'narrator' | 'description' | 'tags' | 'coverUrl'>>
  ) => void;
  removeBook: (bookId: string) => Promise<void>;
  toggleFavorite: (bookId: string) => void;
  addNote: (noteText: string, tag?: string, customExcerpt?: string) => BookmarkNote | null;
  deleteNote: (noteId: string) => void;
  jumpToNote: (note: BookmarkNote) => void;
  exportBackupPayload: () => EchoShelfBackupPayload;
  restoreBackupPayload: (payload: EchoShelfBackupPayload, strategy: 'merge' | 'replace') => void;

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
  currentTime: number;
  duration: number;
  sentences: string[];
  currentSentenceIndex: number;
  availableVoices: TTSVoiceOption[];
  sleepTimer: SleepTimerMode;
  sleepRemainingSec: number | null;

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
  openQuickNoteModal: boolean;
  setOpenQuickNoteModal: (open: boolean) => void;
}

const EchoShelfContext = createContext<EchoShelfContextValue | null>(null);

function computeBookPercent(
  book: Book,
  chapterIndex: number,
  mode: PlaybackMode,
  positionSec: number,
  durationSec: number,
  sentenceIndex: number,
  totalSentences: number
): number {
  const count = book.chapters.length;
  if (count === 0) return 0;
  let chRatio = 0;
  if (mode === 'audio' && durationSec > 0) {
    chRatio = Math.min(1, Math.max(0, positionSec / durationSec));
  } else if (mode === 'tts' && totalSentences > 0) {
    chRatio = Math.min(1, Math.max(0, (sentenceIndex + 1) / totalSentences));
  }
  return Math.min(100, Math.round(((chapterIndex + chRatio) / count) * 100));
}

export const EchoShelfProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTab] = useState<ActiveTab>('shelf');
  const [isPlayerExpanded, setIsPlayerExpanded] = useState(false);
  const [openQuickNoteModal, setOpenQuickNoteModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [books, setBooks] = useState<Book[]>(() => loadBooks());
  const [notes, setNotes] = useState<BookmarkNote[]>(() => loadNotes());
  const [dailyStats, setDailyStats] = useState<DailyListeningStat[]>(() => loadDailyStats());
  const [history, setHistory] = useState<ListeningHistoryEntry[]>(() => loadHistory());
  const [settings, setSettings] = useState<PlayerSettings>(() => loadSettings());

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

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const ttsEngineRef = useRef<TTSEngine>(new TTSEngine());
  const loadTokenRef = useRef<number>(0);
  const sleepTimerRef = useRef<SleepTimerMode>(sleepTimer);
  sleepTimerRef.current = sleepTimer;

  const settingsRef = useRef<PlayerSettings>(settings);
  settingsRef.current = settings;

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Apply theme to document
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        settings.theme === 'vinyl' ? '#141311' : settings.theme === 'sepia' ? '#F3ECD8' : '#C85A32'
      );
    }
  }, [settings.theme]);

  // Persist core collections
  useEffect(() => saveBooks(books), [books]);
  useEffect(() => saveNotes(notes), [notes]);
  useEffect(() => saveDailyStats(dailyStats), [dailyStats]);
  useEffect(() => saveHistory(history), [history]);
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveActiveBookId(activeBookId), [activeBookId]);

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

  // Create singleton HTMLAudioElement
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.preservesPitch = true;
    audioRef.current = audio;

    return () => {
      audio.pause();
      audio.src = '';
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      }
      ttsEngineRef.current.dispose();
    };
  }, []);

  const canUseAudio = Boolean(activeChapter?.audioUrl || activeChapter?.localBlobKey);
  const canUseTts = Boolean(
    activeChapter?.textContent || activeChapter?.hasStoredText || sentences.length > 0
  );

  // Sync audio playback parameters when settings change
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.defaultPlaybackRate = settings.playbackRate;
      audio.playbackRate = settings.playbackRate;
      audio.volume = settings.volume;
    }
    ttsEngineRef.current.updateParams({
      rate: settings.ttsRate,
      pitch: settings.ttsPitch,
      volume: settings.volume,
      voiceURI: settings.ttsVoiceURI || undefined,
    });
  }, [
    settings.playbackRate,
    settings.volume,
    settings.ttsRate,
    settings.ttsPitch,
    settings.ttsVoiceURI,
  ]);

  const recordListeningDelta = useCallback(
    (deltaSec: number, completedChapter = false) => {
      if (deltaSec <= 0 && !completedChapter) return;
      const today = getTodayDateKey();
      setDailyStats((prev) => {
        const idx = prev.findIndex((s) => s.date === today);
        if (idx === -1) {
          return [
            ...prev,
            {
              date: today,
              seconds: deltaSec,
              sessions: 1,
              chaptersCompleted: completedChapter ? 1 : 0,
            },
          ];
        }
        const copy = [...prev];
        copy[idx] = {
          ...copy[idx],
          seconds: copy[idx].seconds + deltaSec,
          chaptersCompleted: copy[idx].chaptersCompleted + (completedChapter ? 1 : 0),
        };
        return copy;
      });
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
      const ch = book.chapters[chIndex];
      if (!ch) return;
      setHistory((prev) => {
        const recent = prev[0];
        if (
          recent &&
          recent.bookId === book.id &&
          recent.chapterIndex === chIndex &&
          Date.now() - recent.playedAt < 5 * 60 * 1000
        ) {
          return prev;
        }
        const entry: ListeningHistoryEntry = {
          id: generateId('hist'),
          bookId: book.id,
          bookTitle: book.title,
          chapterIndex: chIndex,
          chapterTitle: ch.title,
          mode: playMode,
          playedAt: Date.now(),
          durationSec: ch.durationSec ?? 0,
        };
        return [entry, ...prev].slice(0, 60);
      });
    },
    []
  );

  const stopAllEngines = useCallback(() => {
    ttsEngineRef.current.stop();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
    }
    setIsPlaying(false);
  }, []);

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
      const token = ++loadTokenRef.current;
      const chapter = book.chapters[chIndex];
      if (!chapter) return;

      stopAllEngines();
      setPlayerError(null);
      setIsLoadingChapter(true);

      // 1. Load text content (inline or IndexedDB)
      let rawText = chapter.textContent ?? '';
      if (!rawText && chapter.hasStoredText) {
        rawText = (await getChapterText(chapterTextKey(book.id, chapter.id))) ?? '';
      }
      if (token !== loadTokenRef.current) return;

      const parsedSentences = rawText ? splitIntoSentences(rawText) : [];
      setSentences(parsedSentences);

      const hasAud = Boolean(chapter.audioUrl || chapter.localBlobKey);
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

      // 2. Prepare Audio Element if chapter has audio
      const audio = audioRef.current;
      if (audio) {
        if (activeObjectUrlRef.current) {
          URL.revokeObjectURL(activeObjectUrlRef.current);
          activeObjectUrlRef.current = null;
        }
        if (hasAud) {
          let src = chapter.audioUrl ?? '';
          if (chapter.localBlobKey) {
            const blob = await getAudioBlob(chapter.localBlobKey);
            if (token !== loadTokenRef.current) return;
            if (blob) {
              const objUrl = URL.createObjectURL(blob);
              activeObjectUrlRef.current = objUrl;
              src = objUrl;
            } else {
              setPlayerError('本地音频缓存已丢失，请重新导入该音频文件。');
            }
          }
          audio.src = src;
          audio.defaultPlaybackRate = settingsRef.current.playbackRate;
          audio.playbackRate = settingsRef.current.playbackRate;
          audio.volume = settingsRef.current.volume;
          const targetSec = opts?.positionSec ?? 0;
          setCurrentTime(targetSec);
          setDuration(chapter.durationSec ?? 0);

          audio.onloadedmetadata = () => {
            if (token !== loadTokenRef.current) return;
            // Re-assert playbackRate after metadata loads (Safari/WebKit may reset to 1.0 on new src)
            audio.defaultPlaybackRate = settingsRef.current.playbackRate;
            audio.playbackRate = settingsRef.current.playbackRate;
            const realDur = Number.isFinite(audio.duration)
              ? audio.duration
              : chapter.durationSec ?? 0;
            setDuration(realDur);
            if (targetSec > 0 && targetSec < realDur - 1) {
              audio.currentTime = targetSec;
            }
          };
        } else {
          audio.src = '';
          setCurrentTime(0);
          setDuration(chapter.durationSec ?? 0);
        }
      }

      setIsLoadingChapter(false);

      // 3. Auto-play if requested
      if (opts?.autoPlay) {
        pushHistoryEntry(book, chIndex, resolvedMode);
        if (resolvedMode === 'audio' && audio && hasAud) {
          try {
            audio.defaultPlaybackRate = settingsRef.current.playbackRate;
            audio.playbackRate = settingsRef.current.playbackRate;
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
          setIsPlaying(true);
          ttsEngineRef.current.start(parsedSentences, startSent, {
            lang: book.language || 'zh-CN',
            rate: settingsRef.current.ttsRate,
            pitch: settingsRef.current.ttsPitch,
            volume: settingsRef.current.volume,
            voiceURI: settingsRef.current.ttsVoiceURI || undefined,
            onSentenceStart: (idx) => {
              setCurrentSentenceIndex(idx);
              persistProgress(
                book.id,
                chIndex,
                'tts',
                0,
                chapter.durationSec ?? 0,
                idx,
                parsedSentences.length
              );
            },
            onChapterComplete: () => {
              handleChapterEndedRef.current(book, chIndex, 'tts');
            },
            onError: (msg) => {
              setPlayerError(msg);
              setIsPlaying(false);
            },
          });
        }
      }
    },
    [persistProgress, pushHistoryEntry, stopAllEngines]
  );

  // Ref for chapter completion callback (avoid stale closures)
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
      showToast('本章已播完，睡眠定时器已自动暂停播放');
      return;
    }

    if (chIndex + 1 < book.chapters.length) {
      const nextIdx = chIndex + 1;
      setActiveChapterIndex(nextIdx);
      void loadChapterResources(book, nextIdx, playMode, {
        positionSec: 0,
        sentenceIndex: 0,
        autoPlay: true,
      });
    } else {
      stopAllEngines();
      showToast(`《${book.title}》全部章节已收听完毕`);
    }
  };

  // Wire audio element events
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    let lastSavedSec = 0;

    const onTimeUpdate = () => {
      const t = audio.currentTime;
      const d = Number.isFinite(audio.duration) ? audio.duration : duration;
      setCurrentTime(t);
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }

      // Sync approximate sentence highlight while audio is playing if chapter also has transcript
      if (sentences.length > 0 && d > 0) {
        const approxIdx = Math.min(
          sentences.length - 1,
          Math.floor((t / d) * sentences.length)
        );
        setCurrentSentenceIndex(approxIdx);
      }

      if (activeBook && Math.abs(t - lastSavedSec) >= 3) {
        lastSavedSec = t;
        persistProgress(
          activeBook.id,
          activeChapterIndex,
          'audio',
          t,
          d,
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
      if (mode === 'audio' && audio.src) {
        setIsPlaying(false);
        setPlayerError(
          canUseTts
            ? '音频流暂时无法连接（可能受网络环境影响），可点击上方切换「TTS 文本朗读」继续听书。'
            : '音频播放失败，请检查网络连接或音频文件格式。'
        );
      }
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);
    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, [activeBook, activeChapterIndex, canUseTts, duration, mode, persistProgress, sentences.length]);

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

  // Sleep timer countdown ticker
  useEffect(() => {
    if (sleepTimer.type !== 'minutes') {
      setSleepRemainingSec(null);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((sleepTimer.endsAt - Date.now()) / 1000));
      setSleepRemainingSec(rem);
      if (rem <= 0) {
        stopAllEngines();
        setSleepTimerState({ type: 'off' });
        setSleepRemainingSec(null);
        showToast('睡眠定时已到，已为您自动暂停播放，晚安');
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimer, showToast, stopAllEngines]);

  const pause = useCallback(() => {
    stopAllEngines();
    if (activeBook) {
      persistProgress(
        activeBook.id,
        activeChapterIndex,
        mode,
        audioRef.current?.currentTime ?? currentTime,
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
    pushHistoryEntry(activeBook, activeChapterIndex, mode);

    if (mode === 'audio') {
      const audio = audioRef.current;
      if (!audio || !audio.src) {
        if (canUseTts) {
          setMode('tts');
          return;
        }
        setPlayerError('当前章节没有音频流。');
        return;
      }
      try {
        audio.defaultPlaybackRate = settingsRef.current.playbackRate;
        audio.playbackRate = settingsRef.current.playbackRate;
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
        setPlayerError(
          canUseTts
            ? '无法播放远程音频流，建议切换至「TTS 文稿朗读」模式体验。'
            : '音频播放被浏览器拦截或加载失败，请再试一次。'
        );
      }
    } else {
      if (sentences.length === 0) {
        setPlayerError('当前章节暂无文本可供 TTS 朗读。');
        return;
      }
      setIsPlaying(true);
      ttsEngineRef.current.start(sentences, currentSentenceIndex, {
        lang: activeBook.language || 'zh-CN',
        rate: settingsRef.current.ttsRate,
        pitch: settingsRef.current.ttsPitch,
        volume: settingsRef.current.volume,
        voiceURI: settingsRef.current.ttsVoiceURI || undefined,
        onSentenceStart: (idx) => {
          setCurrentSentenceIndex(idx);
          persistProgress(
            activeBook.id,
            activeChapterIndex,
            'tts',
            0,
            activeChapter.durationSec ?? 0,
            idx,
            sentences.length
          );
        },
        onChapterComplete: () => {
          handleChapterEndedRef.current(activeBook, activeChapterIndex, 'tts');
        },
        onError: (msg) => {
          setPlayerError(msg);
          setIsPlaying(false);
        },
      });
    }
  }, [
    activeBook,
    activeChapter,
    activeChapterIndex,
    canUseTts,
    currentSentenceIndex,
    mode,
    persistProgress,
    pushHistoryEntry,
    sentences,
  ]);

  const togglePlay = useCallback(() => {
    if (isPlaying) pause();
    else void startCurrentPlayback();
  }, [isPlaying, pause, startCurrentPlayback]);

  const playBook = useCallback(
    (bookId: string, opts?: PlayBookOptions) => {
      const target = books.find((b) => b.id === bookId);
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
      if (opts?.expandPlayer) setIsPlayerExpanded(true);

      void loadChapterResources(target, chIdx, targetMode, {
        positionSec: posSec,
        sentenceIndex: sentIdx,
        autoPlay: opts?.autoPlay ?? true,
      });
    },
    [books, loadChapterResources]
  );

  const seekAudio = useCallback(
    (sec: number) => {
      const audio = audioRef.current;
      if (!audio || mode !== 'audio') return;
      const clamped = Math.max(0, Math.min(sec, duration || audio.duration || 0));
      audio.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [duration, mode]
  );

  const skipBy = useCallback(
    (deltaSec: number) => {
      if (mode === 'audio') {
        seekAudio(currentTime + deltaSec);
      } else if (sentences.length > 0) {
        // In TTS mode, skip forward/backward by 1 or 2 sentences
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
            ttsEngineRef.current.start(sentences, nextIdx, {
              lang: activeBook.language || 'zh-CN',
              rate: settingsRef.current.ttsRate,
              pitch: settingsRef.current.ttsPitch,
              volume: settingsRef.current.volume,
              voiceURI: settingsRef.current.ttsVoiceURI || undefined,
              onSentenceStart: (idx) => {
                setCurrentSentenceIndex(idx);
                persistProgress(
                  activeBook.id,
                  activeChapterIndex,
                  'tts',
                  0,
                  activeChapter.durationSec ?? 0,
                  idx,
                  sentences.length
                );
              },
              onChapterComplete: () =>
                handleChapterEndedRef.current(activeBook, activeChapterIndex, 'tts'),
              onError: (msg) => {
                setPlayerError(msg);
                setIsPlaying(false);
              },
            });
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
    ]
  );

  const jumpToSentence = useCallback(
    (index: number, autoPlay = true) => {
      if (!activeBook || !activeChapter || sentences.length === 0) return;
      const clamped = Math.max(0, Math.min(index, sentences.length - 1));
      setCurrentSentenceIndex(clamped);

      if (mode === 'audio' && duration > 0) {
        // Approximate seek in audio when clicking transcript
        const targetSec = (clamped / sentences.length) * duration;
        seekAudio(targetSec);
        return;
      }

      if (autoPlay || isPlaying) {
        setMode('tts');
        setIsPlaying(true);
        ttsEngineRef.current.start(sentences, clamped, {
          lang: activeBook.language || 'zh-CN',
          rate: settingsRef.current.ttsRate,
          pitch: settingsRef.current.ttsPitch,
          volume: settingsRef.current.volume,
          voiceURI: settingsRef.current.ttsVoiceURI || undefined,
          onSentenceStart: (idx) => {
            setCurrentSentenceIndex(idx);
            persistProgress(
              activeBook.id,
              activeChapterIndex,
              'tts',
              0,
              activeChapter.durationSec ?? 0,
              idx,
              sentences.length
            );
          },
          onChapterComplete: () =>
            handleChapterEndedRef.current(activeBook, activeChapterIndex, 'tts'),
          onError: (msg) => {
            setPlayerError(msg);
            setIsPlaying(false);
          },
        });
      }
    },
    [
      activeBook,
      activeChapter,
      activeChapterIndex,
      duration,
      isPlaying,
      mode,
      persistProgress,
      seekAudio,
      sentences,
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
      showToast('已经是最后一章了');
    }
  }, [activeBook, activeChapterIndex, isPlaying, selectChapter, showToast]);

  const prevChapter = useCallback(() => {
    if (!activeBook) return;
    if (activeChapterIndex > 0) {
      selectChapter(activeChapterIndex - 1, isPlaying);
    } else {
      showToast('已经是第一章了');
    }
  }, [activeBook, activeChapterIndex, isPlaying, selectChapter, showToast]);

  const switchMode = useCallback(
    (targetMode: PlaybackMode) => {
      if (!activeBook || !activeChapter || targetMode === mode) return;
      if (targetMode === 'audio' && !canUseAudio) {
        showToast('当前章节仅包含文稿，无法切换到原声音频');
        return;
      }
      if (targetMode === 'tts' && !canUseTts) {
        showToast('当前章节没有文稿文本，无法切换到 TTS 朗读');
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
      if (timer.type === 'off') showToast('已关闭睡眠定时');
      else if (timer.type === 'end-of-chapter') showToast('已设置：播完本章后自动暂停');
      else showToast(`已设置睡眠定时：${timer.totalMinutes} 分钟后暂停`);
    },
    [showToast]
  );

  const updateSettings = useCallback((partial: Partial<PlayerSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  const addBook = useCallback(
    (book: Book, autoPlay = false) => {
      setBooks((prev) => [book, ...prev]);
      showToast(`已将《${book.title}》加入书架`);
      if (autoPlay) {
        setActiveBookId(book.id);
        setActiveChapterIndex(0);
        setIsPlayerExpanded(true);
        void loadChapterResources(book, 0, book.progress.mode, {
          positionSec: 0,
          sentenceIndex: 0,
          autoPlay: true,
        });
      }
    },
    [loadChapterResources, showToast]
  );

  const updateBookMeta = useCallback(
    (
      bookId: string,
      updates: Partial<
        Pick<Book, 'title' | 'author' | 'narrator' | 'description' | 'tags' | 'coverUrl'>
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
      showToast('已更新书籍信息');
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
    });
  }, [books, dailyStats, history, notes, settings]);

  const restoreBackupPayload = useCallback(
    (payload: EchoShelfBackupPayload, strategy: 'merge' | 'replace') => {
      stopAllEngines();
      if (strategy === 'replace') {
        setBooks(payload.books);
        setNotes(payload.notes);
        setDailyStats(payload.dailyStats);
        setHistory(payload.history);
        setSettings(payload.settings);
        setActiveBookId(payload.books[0]?.id ?? null);
        showToast(`已覆盖恢复 ${payload.books.length} 本书与 ${payload.notes.length} 条笔记`);
        return;
      }

      // Merge mode: preserve existing items and merge non-duplicate records
      setBooks((prev) => {
        const map = new Map(prev.map((b) => [b.id, b]));
        for (const b of payload.books) {
          const existing = map.get(b.id);
          if (!existing || (b.lastPlayedAt ?? 0) > (existing.lastPlayedAt ?? 0)) {
            map.set(b.id, b);
          }
        }
        return Array.from(map.values());
      });
      setNotes((prev) => {
        const seen = new Set(prev.map((n) => n.id));
        const merged = [...prev];
        for (const n of payload.notes) {
          if (!seen.has(n.id)) merged.push(n);
        }
        return merged.sort((a, b) => b.createdAt - a.createdAt);
      });
      setDailyStats((prev) => {
        const map = new Map(prev.map((s) => [s.date, { ...s }]));
        for (const s of payload.dailyStats) {
          const cur = map.get(s.date);
          if (!cur) {
            map.set(s.date, { ...s });
          } else {
            cur.seconds = Math.max(cur.seconds, s.seconds);
            cur.sessions = Math.max(cur.sessions, s.sessions);
            cur.chaptersCompleted = Math.max(cur.chaptersCompleted, s.chaptersCompleted);
          }
        }
        return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
      });
      setHistory((prev) => {
        const seen = new Set(prev.map((h) => h.id));
        const merged = [...prev];
        for (const h of payload.history) {
          if (!seen.has(h.id)) merged.push(h);
        }
        return merged.sort((a, b) => b.playedAt - a.playedAt).slice(0, 60);
      });
      showToast(`已合并恢复 ${payload.books.length} 本书与 ${payload.notes.length} 条笔记`);
    },
    [showToast, stopAllEngines]
  );

  const restoreSeedBooks = useCallback(() => {
    setBooks((prev) => {
      const existingIds = new Set(prev.map((b) => b.id));
      const toAdd = SEED_PUBLIC_DOMAIN_BOOKS.filter((b) => !existingIds.has(b.id));
      if (toAdd.length === 0) return prev;
      return [...toAdd, ...prev];
    });
    showToast('已恢复内置公版经典示范书');
  }, [showToast]);

  const removeBook = useCallback(
    async (bookId: string) => {
      const target = books.find((b) => b.id === bookId);
      if (!target) return;
      const remaining = books.filter((b) => b.id !== bookId);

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
      showToast(`已从书架移除《${target.title}》`);
    },
    [activeBookId, books, loadChapterResources, showToast, stopAllEngines]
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
      showToast('已保存书签与听书笔记');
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
      showToast('已删除该条笔记');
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

  // Media Session API integration (lock-screen & hardware media keys)
  useEffect(() => {
    if (!('mediaSession' in navigator) || !activeBook || !activeChapter) return;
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

  // Global keyboard shortcuts when not typing in form controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        skipBy(-settingsRef.current.skipBackSec);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        skipBy(settingsRef.current.skipForwardSec);
      } else if (e.key === 'b' || e.key === 'B') {
        if (activeBook) {
          e.preventDefault();
          setOpenQuickNoteModal(true);
        }
      } else if (e.key === ']') {
        const key = mode === 'audio' ? 'playbackRate' : 'ttsRate';
        const cur = settingsRef.current[key];
        const next = Math.min(mode === 'audio' ? 3 : 2.5, Math.round((cur + 0.25) * 100) / 100);
        updateSettings({ [key]: next });
        showToast(`语速/倍速：${next}x`);
      } else if (e.key === '[') {
        const key = mode === 'audio' ? 'playbackRate' : 'ttsRate';
        const cur = settingsRef.current[key];
        const next = Math.max(0.5, Math.round((cur - 0.25) * 100) / 100);
        updateSettings({ [key]: next });
        showToast(`语速/倍速：${next}x`);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeBook, isPlayerExpanded, mode, openQuickNoteModal, showToast, skipBy, togglePlay, updateSettings]);

  const value: EchoShelfContextValue = {
    activeTab,
    setActiveTab,
    isPlayerExpanded,
    setIsPlayerExpanded,
    toast,
    showToast,
    books,
    notes,
    dailyStats,
    history,
    settings,
    updateSettings,
    addBook,
    restoreSeedBooks,
    updateBookMeta,
    removeBook,
    toggleFavorite,
    addNote,
    deleteNote,
    jumpToNote,
    exportBackupPayload,
    restoreBackupPayload,
    activeBook,
    activeChapter,
    activeChapterIndex,
    mode,
    canUseAudio,
    canUseTts,
    isPlaying,
    isLoadingChapter,
    playerError,
    currentTime,
    duration,
    sentences,
    currentSentenceIndex,
    availableVoices,
    sleepTimer,
    sleepRemainingSec,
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
    openQuickNoteModal,
    setOpenQuickNoteModal,
  };

  return <EchoShelfContext.Provider value={value}>{children}</EchoShelfContext.Provider>;
};

export function useEchoShelf(): EchoShelfContextValue {
  const ctx = useContext(EchoShelfContext);
  if (!ctx) throw new Error('useEchoShelf must be used within EchoShelfProvider');
  return ctx;
}
