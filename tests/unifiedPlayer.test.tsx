// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { translate, type I18nKey } from '../src/i18n';
import { DEFAULT_SETTINGS } from '../src/storage/libraryStore';
import type { ActiveTab, Book } from '../src/types/book';
import type { MusicTrack } from '../src/types/music';

const mockSetActiveTab = vi.fn();
const mockTogglePlay = vi.fn();
const mockSeekAudio = vi.fn();
const mockJumpToSentence = vi.fn();
const mockSkipBy = vi.fn();
const mockPrevChapter = vi.fn();
const mockNextChapter = vi.fn();
const mockSetIsPlayerExpanded = vi.fn();
const mockToggleFavorite = vi.fn();
const mockUpdateSettings = vi.fn();
const mockToggleFloatingMiniBar = vi.fn();
const mockSetOpenQuickNoteModal = vi.fn();
const mockShowToast = vi.fn();

const mockOpenMusicImmersive = vi.fn();
const mockToggleMusicPlayPause = vi.fn();
const mockSeekMusicTo = vi.fn();
const mockPlayNextMusic = vi.fn();
const mockPlayPrevMusic = vi.fn();
const mockSetMusicVolume = vi.fn();
const mockToggleMusicMute = vi.fn();
const mockCycleMusicRepeatMode = vi.fn();
const mockCycleMusicAudioQuality = vi.fn();
const mockToggleDesktopLyrics = vi.fn();
const mockToggleMusicFavorite = vi.fn();
const mockPlayMusicTrack = vi.fn();
const mockRemoveFromMusicQueue = vi.fn();

const audiobookSample: Book = {
  id: 'ab-1',
  title: '明朝那些事儿',
  author: '当年明月',
  language: 'zh-CN',
  sourceKind: 'local-audio',
  coverPalette: ['#4F46E5', '#1E1B4B', '#A5B4FC'],
  tags: ['历史'],
  chapters: [{ id: 'c1', title: '第 1 集', audioUrl: 'blob:ab-1', durationSec: 600 }],
  totalDurationSec: 600,
  addedAt: 2000,
  lastPlayedAt: 2000,
  isFavorite: false,
  progress: { chapterIndex: 0, positionSec: 120, sentenceIndex: 0, percent: 20, mode: 'audio', updatedAt: 2000 },
};

const podcastSample: Book = {
  id: 'pod-1',
  title: '硅谷早知道',
  author: '声动活泼',
  language: 'zh-CN',
  sourceKind: 'rss',
  coverPalette: ['#C45D35', '#3B1D12', '#F3B89A'],
  tags: ['播客'],
  chapters: [{ id: 'p1', title: 'EP101 AI 产品设计', audioUrl: 'blob:ep101', durationSec: 1200 }],
  totalDurationSec: 1200,
  addedAt: 3000,
  lastPlayedAt: 3000,
  isFavorite: true,
  progress: { chapterIndex: 0, positionSec: 300, sentenceIndex: 0, percent: 25, mode: 'audio', updatedAt: 3000 },
};

const musicSample: MusicTrack = {
  id: 'trk-1',
  title: '夜曲',
  artist: '周杰伦',
  album: '十一月的萧邦',
  sourceId: 'src-1',
  sourceName: '本地音乐',
  audioUrl: 'blob:trk-1',
  durationSec: 226,
  addedAt: 4000,
  lrcContent: '[00:00.00]一群嗜血的蚂蚁\n[00:55.00]为你弹奏萧邦的夜曲',
};

const state: {
  activeTab: ActiveTab;
  activeBook: Book | null;
  isPlaying: boolean;
  currentMusicTrack: MusicTrack | null;
  isMusicPlaying: boolean;
  musicLastPlayedAt: number;
} = {
  activeTab: 'audiobooks',
  activeBook: null,
  isPlaying: false,
  currentMusicTrack: null,
  isMusicPlaying: false,
  musicLastPlayedAt: 0,
};

vi.mock('../src/context/EchoShelfContext', () => ({
  useEchoShelf: () => ({
    activeTab: state.activeTab,
    setActiveTab: mockSetActiveTab,
    activeBook: state.activeBook,
    activeChapter: state.activeBook?.chapters[0] ?? null,
    mode: 'audio' as const,
    isPlaying: state.isPlaying,
    sentences: [],
    sleepTimer: { type: 'off' as const },
    settings: DEFAULT_SETTINGS,
    playQueue: [],
    resolvedLocale: 'zh' as const,
    t: (key: I18nKey, params?: Record<string, string | number>) => translate('zh', key, params),
    togglePlay: mockTogglePlay,
    seekAudio: mockSeekAudio,
    jumpToSentence: mockJumpToSentence,
    skipBy: mockSkipBy,
    prevChapter: mockPrevChapter,
    nextChapter: mockNextChapter,
    setIsPlayerExpanded: mockSetIsPlayerExpanded,
    toggleFavorite: mockToggleFavorite,
    updateSettings: mockUpdateSettings,
    toggleFloatingMiniBar: mockToggleFloatingMiniBar,
    setOpenQuickNoteModal: mockSetOpenQuickNoteModal,
    showToast: mockShowToast,
  }),
}));

vi.mock('../src/context/MusicPlayerContext', () => ({
  useMusicPlayer: () => ({
    currentTrack: state.currentMusicTrack,
    currentTrackId: state.currentMusicTrack?.id ?? null,
    isPlaying: state.isMusicPlaying,
    lastPlayedAt: state.musicLastPlayedAt,
    queue: state.currentMusicTrack ? [state.currentMusicTrack] : [],
    lyricsOffsetSec: 0,
    volume: 0.8,
    muted: false,
    repeatMode: 'list' as const,
    audioQuality: 'high' as const,
    cycleAudioQuality: mockCycleMusicAudioQuality,
    desktopLyricsOpen: false,
    toggleDesktopLyrics: mockToggleDesktopLyrics,
    isFavorite: () => false,
    toggleFavorite: mockToggleMusicFavorite,
    togglePlayPause: mockToggleMusicPlayPause,
    seekTo: mockSeekMusicTo,
    playTrack: mockPlayMusicTrack,
    removeFromQueue: mockRemoveFromMusicQueue,
    playNext: mockPlayNextMusic,
    playPrev: mockPlayPrevMusic,
    setVolume: mockSetMusicVolume,
    toggleMute: mockToggleMusicMute,
    cycleRepeatMode: mockCycleMusicRepeatMode,
    openImmersive: mockOpenMusicImmersive,
  }),
}));

vi.mock('../src/context/MusicProgressContext', () => ({
  useMusicProgress: () => ({
    currentTime: 60,
    duration: 226,
    sleepRemainingSec: null,
  }),
}));

vi.mock('../src/context/PlaybackProgressContext', () => ({
  usePlaybackProgress: () => ({
    currentTime: 120,
    duration: 600,
    currentSentenceIndex: 0,
    sleepRemainingSec: null,
  }),
}));

import { MiniPlayer } from '../src/components/MiniPlayer';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Unified Shared MiniPlayer (Audiobooks, Podcasts & Music)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    state.activeTab = 'audiobooks';
    state.activeBook = null;
    state.isPlaying = false;
    state.currentMusicTrack = null;
    state.isMusicPlaying = false;
    state.musicLastPlayedAt = 0;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('shows docked idle shared player on audio pillars and hides on Reading shelf when idle', async () => {
    state.activeTab = 'podcasts';
    await act(async () => {
      root.render(<MiniPlayer />);
    });
    expect(container.textContent).toContain('听书 · 播客 · 音乐共享播放器');

    state.activeTab = 'shelf';
    await act(async () => {
      root.render(<MiniPlayer key="shelf" />);
    });
    expect(container.textContent).toBe('');
  });

  it('shows Audiobook badge and expands full-screen modal on click without changing tab', async () => {
    state.activeTab = 'audiobooks';
    state.activeBook = audiobookSample;

    await act(async () => {
      root.render(<MiniPlayer />);
    });

    expect(container.textContent).toContain('明朝那些事儿');
    expect(container.textContent).toContain('听书');

    const expandButtons = container.querySelectorAll('button[aria-label="点击放大播放器"]');
    expect(expandButtons.length).toBeGreaterThanOrEqual(2);

    await act(async () => {
      (expandButtons[0] as HTMLButtonElement).click();
    });
    expect(mockSetIsPlayerExpanded).toHaveBeenCalledWith(true);
    expect(mockSetActiveTab).not.toHaveBeenCalled();
  });

  it('shows Podcast badge for RSS shows and supports channel switching between Music and Podcast', async () => {
    state.activeTab = 'podcasts';
    state.activeBook = podcastSample;
    state.currentMusicTrack = musicSample;
    state.musicLastPlayedAt = 5000; // Music is newer -> shown first

    await act(async () => {
      root.render(<MiniPlayer />);
    });

    expect(container.textContent).toContain('夜曲');
    expect(container.textContent).toContain('音乐');

    // Click expand in Music mode -> opens ImmersiveMusicModal
    const musicExpandBtn = container.querySelector('button[aria-label="点击放大播放器"]');
    await act(async () => {
      (musicExpandBtn as HTMLButtonElement).click();
    });
    expect(mockOpenMusicImmersive).toHaveBeenCalledTimes(1);

    // Switch channel to Podcast inside the shared bottom bar
    const switchBtn = container.querySelector('button[aria-label="切回播客"]');
    expect(switchBtn).not.toBeNull();
    await act(async () => {
      (switchBtn as HTMLButtonElement).click();
    });

    expect(container.textContent).toContain('硅谷早知道');
    expect(container.textContent).toContain('播客');
  });

  it('renders live synced lyric line and opens floating music queue popover inside MiniPlayer', async () => {
    state.activeTab = 'music';
    state.currentMusicTrack = musicSample;
    state.isMusicPlaying = true;
    state.musicLastPlayedAt = 6000;

    await act(async () => {
      root.render(<MiniPlayer />);
    });

    expect(container.textContent).toContain('为你弹奏萧邦的夜曲');

    const queueBtn = container.querySelector('button[aria-label="播放队列"]');
    expect(queueBtn).not.toBeNull();
    await act(async () => {
      (queueBtn as HTMLButtonElement).click();
    });

    const queueDialog = container.querySelector('[role="dialog"][aria-label="播放队列"]');
    expect(queueDialog).not.toBeNull();
    expect(queueDialog?.textContent).toContain('夜曲');
  });

  it('enforces unified 100dvh full-screen player skeleton, 5-icon toolbars, >=44px targets & compact MiniPlayer', () => {
    const rootDir = resolve(process.cwd());
    const bookPlayerSrc = readFileSync(resolve(rootDir, 'src/components/PlayerWorkspace.tsx'), 'utf8');
    const musicPlayerSrc = readFileSync(
      resolve(rootDir, 'src/components/ImmersiveMusicModal.tsx'),
      'utf8'
    );
    const miniSrc = readFileSync(resolve(rootDir, 'src/components/MiniPlayer.tsx'), 'utf8');

    for (const src of [bookPlayerSrc, musicPlayerSrc]) {
      expect(src).toContain('h-[100dvh] flex flex-col');
      expect(src).toContain('pt-safe');
      expect(src).toContain('pb-safe');
      expect(src).toContain('line-clamp-2');
      expect(src).toContain('grid-cols-5');
      expect(src).toContain('min-h-[44px]');
      expect(src).toContain('min-w-[48px] min-h-[48px]');
      expect(src).toContain('useSwipeDownDismiss');
    }

    expect(miniSrc.match(/h-\[58px\]/g)?.length).toBe(3);
    expect(miniSrc).toContain('w-11 h-11');
  });
});
