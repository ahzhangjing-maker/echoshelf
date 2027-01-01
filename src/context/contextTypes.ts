import type {
  ActiveTab,
  Book,
  BookChapter,
  BookmarkNote,
  PlaybackMode,
  PlayerSettings,
  PlayQueueItem,
  SleepTimerMode,
  ToastLevel,
  VoicePreset,
} from '../types/book';
import type { TTSVoiceOption } from '../player/ttsEngine';
import type { EchoShelfBackupPayload } from '../storage/libraryStore';
import type { SingleBookBundlePayload } from '../storage/singleBookBundle';
import type { I18nKey, ResolvedLocale } from '../i18n';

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

export interface EchoShelfContextValue {
  // Navigation & UI
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  openImmersivePlayer: () => void;
  closeImmersivePlayer: () => void;
  isPlayerExpanded: boolean;
  setIsPlayerExpanded: (expanded: boolean) => void;
  readerBookId: string | null;
  openBookReader: (bookId: string) => void;
  closeBookReader: () => void;
  resolvedTheme: 'paper' | 'sepia' | 'vinyl';
  resolvedLocale: ResolvedLocale;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
  showFloatingMiniBar: boolean;
  toggleFloatingMiniBar: () => Promise<void>;
  showToast: (message: string, level?: ToastLevel) => void;
  dismissToast: (id: string) => void;

  // Library Data
  books: Book[];
  collections: string[];
  notes: BookmarkNote[];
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
        | 'boundVoiceId'
        | 'skipIntroSec'
        | 'skipOutroSec'
        | 'playbackRate'
        | 'ttsRate'
      >
    >
  ) => void;
  setBookPlaybackRate: (
    bookId: string,
    rates: { playbackRate?: number; ttsRate?: number; resetToDefault?: boolean }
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
  syncReadingProgress: (
    bookId: string,
    chapterIndex: number,
    chapterRatio: number,
    deltaReadSec?: number
  ) => void;
  toggleChapterCompleted: (bookId: string, chapterIndex: number) => void;
  markAllChaptersCompleted: (bookId: string) => void;
  addNote: (noteText: string, tag?: string, customExcerpt?: string) => BookmarkNote | null;
  updateNote: (noteId: string, updates: { note?: string; tag?: string }) => void;
  deleteNote: (noteId: string) => void;
  jumpToNote: (note: BookmarkNote) => void;
  recordMusicListeningDelta?: (deltaSec: number) => void;
  exportBackupPayload: (options?: {
    includeStoredText?: boolean;
    includeSecrets?: boolean;
  }) => Promise<EchoShelfBackupPayload>;
  restoreBackupPayload: (payload: EchoShelfBackupPayload, strategy: 'merge' | 'replace') => Promise<void>;
  importSingleBookBundle: (bundle: SingleBookBundlePayload) => Promise<void>;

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
  uncacheChapterAudio?: (bookId: string, chapterIndex: number) => Promise<boolean>;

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
  /** Live effective audio playback speed (per-book rate + optional auto-ramp bonus, fallback to global setting) */
  effectivePlaybackRate: number;
  /** Live effective TTS reading speed (per-book rate + optional auto-ramp bonus, fallback to global setting) */
  effectiveTtsRate: number;
  /** Current temporary progressive auto-ramp delta (+0.1x steps; 0 when inactive) */
  autoRampBonus: number;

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
