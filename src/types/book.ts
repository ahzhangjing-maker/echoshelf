export type PlaybackMode = 'audio' | 'tts';

export type SourceKind =
  | 'builtin-demo'
  | 'local-audio'
  | 'local-txt'
  | 'local-epub'
  | 'local-pdf'
  | 'local-docx'
  | 'local-mobi'
  | 'librivox'
  | 'rss'
  | 'audiobookshelf'
  | 'opds'
  | 'custom-provider'
  | 'studio-synthesized';

export type AppLocale =
  | 'auto'
  | 'zh'
  | 'zh-TW'
  | 'en'
  | 'ja'
  | 'ko'
  | 'es'
  | 'fr'
  | 'de'
  | 'pt'
  | 'ru'
  | 'ar'
  | 'it';

export type CopyrightStatus =
  | 'public-domain'
  | 'cc-licensed'
  | 'personal-local'
  | 'custom-source';

export type AppTheme = 'system' | 'paper' | 'sepia' | 'vinyl';

export type AccentPresetId = 'wave' | 'terracotta' | 'clay' | 'coral' | 'forest' | 'indigo' | 'plum' | 'amber';

export type TranscriptFontSize = 'sm' | 'md' | 'lg' | 'xl';

export type ToastLevel = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  level: ToastLevel;
  createdAt: number;
}

export type SleepTimerMode =
  | { type: 'off' }
  | { type: 'minutes'; endsAt: number; totalMinutes: number }
  | { type: 'end-of-chapter' };

export interface BookChapter {
  id: string;
  index: number;
  title: string;
  durationSec?: number;
  /** Optional chapter boundaries inside a single multi-chapter audio container (e.g., M4B) */
  startSec?: number;
  endSec?: number;
  audioUrl?: string;
  localBlobKey?: string;
  /** Desktop zero-copy local file path (played via Tauri asset protocol without copying into IndexedDB) */
  localFilePath?: string;
  /** Optional offline cached audio blob key for remote streams or studio-synthesized chapters */
  cachedAudioKey?: string;
  /** Inline or cached chapter text content (large local books can also load from IndexedDB) */
  textContent?: string;
  /** True if text content is stored in IndexedDB under txt:<bookId>:<chapterId> */
  hasStoredText?: boolean;
}

export interface BookProgress {
  chapterIndex: number;
  positionSec: number;
  sentenceIndex: number;
  mode: PlaybackMode;
  completedChapters: number[];
  percent: number;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  narrator?: string;
  description: string;
  language: string;
  tags: string[];
  /** Custom user collections / booklists (e.g. 通勤必听, 睡前经典) */
  collections?: string[];
  sourceKind: SourceKind;
  copyrightStatus?: CopyrightStatus;
  sourceId?: string;
  sourceUrl?: string;
  coverUrl?: string;
  coverPalette: [string, string, string];
  chapters: BookChapter[];
  totalDurationSec: number;
  isFavorite: boolean;
  addedAt: number;
  lastPlayedAt?: number;
  /** Last metadata/content edit timestamp (used to pick newer metadata when merging backups) */
  updatedAt?: number;
  /** Bound voice preset ID from AI Voice Workshop */
  boundVoicePresetId?: string;
  /** Per-book remembered TTS voice URI / neural voice ID (independent across books) */
  boundVoiceId?: string;
  /** Per-book skip intro duration in seconds (applied to audio chapters) */
  skipIntroSec?: number;
  /** Per-book skip outro duration in seconds before auto-advancing */
  skipOutroSec?: number;
  /** Per-book remembered audio playback speed (falls back to global settings.playbackRate when unset) */
  playbackRate?: number;
  /** Per-book remembered TTS reading speed (falls back to global settings.ttsRate when unset) */
  ttsRate?: number;
  progress: BookProgress;
}

export interface PronunciationRule {
  id: string;
  /** Original word or regex pattern shown in transcript */
  pattern: string;
  /** Spoken replacement text sent only to TTS engines */
  replacement: string;
  isRegex?: boolean;
  /** 'global' applies to all books; otherwise a specific bookId */
  scope: 'global' | string;
  enabled: boolean;
  note?: string;
}

export interface PlayQueueItem {
  id: string;
  bookId: string;
  chapterIndex: number;
  addedAt: number;
}

export interface BookmarkNote {
  id: string;
  bookId: string;
  bookTitle: string;
  chapterIndex: number;
  chapterTitle: string;
  mode: PlaybackMode;
  positionSec: number;
  sentenceIndex: number;
  excerpt: string;
  note: string;
  tag?: string;
  createdAt: number;
}

export interface DailyListeningStat {
  date: string; // YYYY-MM-DD
  seconds: number;
  sessions: number;
  chaptersCompleted: number;
  musicSeconds?: number;
}

export interface ListeningHistoryEntry {
  id: string;
  bookId: string;
  bookTitle: string;
  chapterIndex: number;
  chapterTitle: string;
  mode: PlaybackMode;
  playedAt: number;
  durationSec: number;
}

export type TTSEngineId =
  | 'browser-web-speech'
  | 'android-native'
  | 'desktop-neural'
  | 'openai-compat';

export interface VoicePreset {
  id: string;
  name: string;
  engineId: TTSEngineId;
  voiceId: string;
  lang: string;
  rate: number;
  pitch: number;
  volume: number;
  /** Emotion / speaking style hint for engines that support style instructions (e.g. OpenAI-compat / Kokoro / CosyVoice) */
  emotion?: string;
  tags: string[];
  builtIn?: boolean;
}

export interface TTSEngineConfig {
  primaryEngine: TTSEngineId;
  fallbackEngine: TTSEngineId;
  /** Built-in zero-Docker desktop neural voice ShortName (e.g. zh-CN-XiaoxiaoNeural) */
  desktopNeuralVoice: string;
  /** Base URL for local/remote OpenAI-compatible TTS servers (e.g. Kokoro-FastAPI, Piper-HTTP, Edge-TTS proxy, OpenAI) */
  compatBaseUrl: string;
  compatApiKey: string;
  compatModel: string;
  compatDefaultVoice: string;
  maxRetries: number;
}

export interface AudiobookshelfConfig {
  serverUrl: string;
  apiToken: string;
  libraryId: string;
}

export type CoverAiStyle = 'editorial' | 'oil-painting' | 'watercolor' | 'minimalist' | 'cyberpunk';

export interface AICompanionConfig {
  /** 'offline-extractive' works 100% offline with zero API; 'openai-compat' connects to local Ollama/LM Studio or compatible cloud API */
  provider: 'offline-extractive' | 'openai-compat';
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
  /** Image generation model for book / audiobook / album cover updates */
  coverModel?: string;
  /** Visual style preset for AI cover generation */
  coverStyle?: CoverAiStyle;
  /** Speech-to-Text model for audio transcription (e.g. whisper-1, gpt-4o-mini-transcribe, SenseVoiceSmall) */
  sttModel?: string;
  /** Preferred language hint for speech-to-text ('auto' | 'zh' | 'en' | 'ja' | ...) */
  sttLanguage?: string;
}

export interface WebDAVConfig {
  enabled: boolean;
  endpointUrl: string;
  username: string;
  password: string;
  remotePath: string;
  lastSyncedAt?: number;
  /** Opt-in silent background WebDAV sync while app is open */
  autoSyncEnabled?: boolean;
  /** Minimum interval in minutes between background auto-sync pushes (default 30) */
  autoSyncIntervalMin?: number;
}

export interface KeyboardShortcutMap {
  togglePlay: string;
  skipBack: string;
  skipForward: string;
  quickBookmark: string;
  speedDown: string;
  speedUp: string;
  toggleImmersive: string;
}

export interface PlayerSettings {
  locale: AppLocale;
  theme: AppTheme;
  accentPreset: AccentPresetId;
  customAccentHex?: string;
  playbackRate: number;
  ttsRate: number;
  ttsPitch: number;
  ttsVoiceURI: string;
  activeVoicePresetId?: string;
  volume: number;
  skipBackSec: number;
  skipForwardSec: number;
  transcriptFontSize: TranscriptFontSize;
  autoScrollTranscript: boolean;
  preloadNextChapter: boolean;
  /** Podcasts: automatically cache the next unplayed remote episode when listening */
  podcastAutoCacheNext?: boolean;
  /** Podcasts: automatically delete offline audio cache after an episode finishes playing */
  podcastAutoCleanPlayed?: boolean;
  /** Startup: automatically check for a newer release (disable for strict offline use) */
  autoCheckUpdate: boolean;
  /** Desktop: minimize to system tray instead of exiting when clicking window close (X) */
  closeToTray: boolean;
  /** Web Audio DSP: vocal clarity EQ + loudness compression */
  voiceBoost: boolean;
  /** Optional multi-mode vocal DSP profile (off / clear / night / commute) */
  voiceProfile?: 'off' | 'clear' | 'night' | 'commute';
  /** Web Audio DSP: smoothly speed through long silent pauses */
  trimSilence: boolean;
  /** Smoothly ramp volume down during final N seconds of timed sleep timer (0 = instant stop) */
  sleepFadeOutSec: number;
  /** Automatically rewind N seconds when resuming audio after >5 min pause (0 = disabled) */
  smartRewindSec: number;
  /** Optional progressive speed ramp: +0.1x every 10 min of continuous playback (up to 2.5x); resets on stop/book switch */
  autoRampSpeed?: boolean;
  /** Global & per-book TTS pronunciation / polyphone correction lexicon */
  pronunciationRules: PronunciationRule[];
  shortcuts: KeyboardShortcutMap;
  ttsConfig: TTSEngineConfig;
  aiConfig: AICompanionConfig;
  webdavConfig: WebDAVConfig;
  audiobookshelfConfig: AudiobookshelfConfig;
}

export type ActiveTab =
  | 'shelf'
  | 'audiobooks'
  | 'podcasts'
  | 'player'
  | 'music'
  | 'settings'
  | 'discover'
  | 'rankings'
  | 'import'
  | 'voices'
  | 'studio'
  | 'drama'
  | 'companion'
  | 'notes'
  | 'stats';
