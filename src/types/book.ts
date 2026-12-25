export type PlaybackMode = 'audio' | 'tts';

export type SourceKind =
  | 'builtin-demo'
  | 'local-audio'
  | 'local-txt'
  | 'local-epub'
  | 'librivox'
  | 'rss'
  | 'custom-provider';

export type AppTheme = 'paper' | 'sepia' | 'vinyl';

export type TranscriptFontSize = 'sm' | 'md' | 'lg' | 'xl';

export type SleepTimerMode =
  | { type: 'off' }
  | { type: 'minutes'; endsAt: number; totalMinutes: number }
  | { type: 'end-of-chapter' };

export interface BookChapter {
  id: string;
  index: number;
  title: string;
  durationSec?: number;
  audioUrl?: string;
  localBlobKey?: string;
  /** Inline or cached chapter text content (large local books can also load from IndexedDB) */
  textContent?: string;
  /** True if text content is stored in IndexedDB under chapterText:<bookId>:<chapterId> */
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
  sourceKind: SourceKind;
  sourceId?: string;
  sourceUrl?: string;
  coverUrl?: string;
  coverPalette: [string, string, string];
  chapters: BookChapter[];
  totalDurationSec: number;
  isFavorite: boolean;
  addedAt: number;
  lastPlayedAt?: number;
  progress: BookProgress;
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

export interface PlayerSettings {
  theme: AppTheme;
  playbackRate: number;
  ttsRate: number;
  ttsPitch: number;
  ttsVoiceURI: string;
  volume: number;
  skipBackSec: number;
  skipForwardSec: number;
  transcriptFontSize: TranscriptFontSize;
  autoScrollTranscript: boolean;
}

export type ActiveTab = 'shelf' | 'discover' | 'import' | 'notes' | 'stats';
