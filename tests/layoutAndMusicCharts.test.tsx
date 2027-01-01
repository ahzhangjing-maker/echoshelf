// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { translate, type I18nKey } from '../src/i18n';
import type { MusicSourceConfig, MusicTrack } from '../src/types/music';

const mockNotify = vi.fn();
const mockPlayTrack = vi.fn();
const mockEnqueueNext = vi.fn();
const mockToggleFavorite = vi.fn();
const mockSetSources = vi.fn();
const mockSetTracks = vi.fn();
const mockSearchDynamicSource = vi.fn();

let mockSources: MusicSourceConfig[] = [];
let mockTracks: MusicTrack[] = [];
let mockFavoriteIds: string[] = [];
const EMPTY_RECENT: string[] = [];
const EMPTY_PLAYLISTS: never[] = [];

vi.mock('../src/context/EchoShelfContext', () => ({
  useEchoShelf: () => ({
    t: (key: I18nKey, params?: Record<string, string | number>) => translate('zh', key, params),
    showToast: mockNotify,
  }),
}));

vi.mock('../src/context/MusicPlayerContext', () => ({
  useMusicPlayer: () => ({
    sources: mockSources,
    setSources: mockSetSources,
    tracks: mockTracks,
    setTracks: mockSetTracks,
    favoriteIds: mockFavoriteIds,
    recentTrackIds: EMPTY_RECENT,
    playlists: EMPTY_PLAYLISTS,
    toggleFavorite: mockToggleFavorite,
    createPlaylist: vi.fn(),
    importPlaylist: vi.fn(),
    appendTracksToPlaylist: vi.fn(),
    renamePlaylist: vi.fn(),
    deletePlaylist: vi.fn(),
    removeTrackFromPlaylist: vi.fn(),
    moveTrackInPlaylist: vi.fn(),
    currentTrackId: null,
    currentTrack: null,
    resolvingTrackId: null,
    audioQuality: 'high' as const,
    setAudioQuality: vi.fn(),
    isPlaying: false,
    playTrack: mockPlayTrack,
    togglePlayPause: vi.fn(),
    enqueueNext: mockEnqueueNext,
    attachLrcToCurrent: vi.fn(),
    stopIfSource: vi.fn(),
    musicShortcutsEnabled: true,
    toggleMusicShortcuts: vi.fn(),
    restoredTimeSec: 0,
  }),
}));

vi.mock('../src/music/pluginEngine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/music/pluginEngine')>();
  return {
    ...actual,
    searchDynamicSource: (...args: unknown[]) => mockSearchDynamicSource(...args),
  };
});

import { MusicView } from '../src/views/MusicView';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Layout overflow guards, MiniPlayer scrim/clipping, and MusicView charts', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSources = [];
    mockTracks = [];
    mockFavoriteIds = [];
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

  it('guards desktop main-content width, PodcastsView episode rows, and MiniPlayer scrim/overflow clipping', () => {
    const repoRoot = resolve(process.cwd());
    const appSrc = readFileSync(resolve(repoRoot, 'src/App.tsx'), 'utf8');
    const mainTag = appSrc.match(/<main\s+id="main-content"[^>]*>/)?.[0] ?? '';
    expect(mainTag).toContain('echo-main-offset');
    expect(mainTag).toContain('min-w-0');
    expect(mainTag).not.toContain('w-full');
    expect(appSrc).toContain('pb-48 md:pb-32');

    const cssSrc = readFileSync(resolve(repoRoot, 'src/index.css'), 'utf8');
    expect(cssSrc).toContain('max-width: calc(100% - var(--sidebar-width, 15rem))');
    expect(cssSrc).toContain('.echo-mini-scrim');

    const miniSrc = readFileSync(resolve(repoRoot, 'src/components/MiniPlayer.tsx'), 'utf8');
    expect(miniSrc.match(/echo-mini-scrim/g)?.length).toBe(3);
    expect(miniSrc.match(/overflow-hidden/g)?.length).toBeGreaterThanOrEqual(5);
    expect(miniSrc).toContain('var(--bg-surface) 95%');

    const podcastsSrc = readFileSync(resolve(repoRoot, 'src/views/PodcastsView.tsx'), 'utf8');
    expect(podcastsSrc).toContain('<div className="min-w-0 flex-1">');
  });

  it('MusicView surfaces resolve-only source guidance in Hot Charts and displays explicit capability badges', async () => {
    mockSources = [
      {
        id: 'lx-only',
        name: '落雪解析源',
        type: 'plugin-js',
        pluginFormat: 'lx',
        capabilities: { search: false, resolveStream: true, lyrics: false },
        addedAt: 1000,
        trackCount: 0,
      },
    ];

    await act(async () => {
      root.render(<MusicView />);
    });
    for (let i = 0; i < 40 && !(container.textContent ?? '').includes('热门榜单 · 发现'); i++) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 25));
      });
    }

    const text = container.textContent ?? '';
    expect(text).toContain('热门榜单 · 发现');
    expect(text).toContain('当前暂无可搜索音源');
    expect(text).toContain('洛雪 / 纯解析型 JS 音源仅支持解析播放');
    expect(text).toContain('解析播放');
    expect(text).toContain('仅取流');
    expect(text).toContain('晴天');
  });

  it('MusicView shows Search/Stream/Lyrics capability badges and plays chart tracks via searchable dynamic sources', async () => {
    const matchedTrack: MusicTrack = {
      id: 'dyn-track-1',
      title: '晴天',
      artist: '周杰伦',
      album: '叶惠美',
      streamUrl: 'https://stream.example.invalid/qingtian.mp3',
      sourceId: 'mf-1',
      sourceName: 'MusicFree 全能源',
    };
    mockSearchDynamicSource.mockImplementation(async (_src: unknown, query: string) => {
      if (query === '华语热歌') return [];
      return [matchedTrack];
    });

    mockSources = [
      {
        id: 'mf-1',
        name: 'MusicFree 全能源',
        type: 'plugin-js',
        pluginFormat: 'musicfree',
        pluginCode: 'module.exports = { search: async () => ({ data: [] }) };',
        capabilities: { search: true, resolveStream: true, lyrics: true },
        addedAt: 1000,
        trackCount: 0,
      },
    ];

    await act(async () => {
      root.render(<MusicView />);
    });
    for (let i = 0; i < 40 && !(container.textContent ?? '').includes('热门榜单 · 发现'); i++) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 25));
      });
    }

    const text = container.textContent ?? '';
    expect(text).toContain('热门榜单 · 发现');
    expect(text).toContain('在线直搜就绪');
    expect(text).toContain('搜索');
    expect(text).toContain('解析播放');
    expect(text).toContain('歌词');

    const playBtn = container.querySelector('button[aria-label="播放 晴天"]') as HTMLButtonElement;
    expect(playBtn).not.toBeNull();
    await act(async () => {
      playBtn.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockPlayTrack).toHaveBeenCalledWith(matchedTrack, [matchedTrack]);
  });
});
