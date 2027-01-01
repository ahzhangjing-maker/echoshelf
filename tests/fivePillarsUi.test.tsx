// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { translate, type I18nKey } from '../src/i18n';
import { LibriVoxSearchError } from '../src/sources/librivoxProvider';
import { sourceRegistry } from '../src/sources/registry';
import { DEFAULT_SETTINGS } from '../src/storage/libraryStore';
import type { Book, UserSettings } from '../src/types/book';

const mockAddBook = vi.fn();
const mockRemoveBook = vi.fn();
const mockPlayBook = vi.fn();
const mockTogglePlay = vi.fn();
const mockCacheChapterAudio = vi.fn(async () => true);
const mockSetBookPlaybackRate = vi.fn();
const mockOpenBookReader = vi.fn();
const mockSetActiveTab = vi.fn();
const mockShowToast = vi.fn();
const mockUpdateSettings = vi.fn();
const mockUpdateBookChapters = vi.fn();
const mockExportBackupPayload = vi.fn(async () => ({
  schemaVersion: 2,
  exportedAt: Date.now(),
  books: [],
  notes: [],
  settings: DEFAULT_SETTINGS,
}));

const sampleBooks: Book[] = [
  {
    id: 'book-ebook-1',
    title: '三体',
    author: '刘慈欣',
    language: 'zh-CN',
    sourceKind: 'local-epub',
    coverPalette: ['#4F46E5', '#1E1B4B', '#A5B4FC'],
    tags: ['科幻'],
    chapters: [{ id: 'c1', title: '第一章', textContent: '科学边界', durationSec: 180 }],
    totalDurationSec: 180,
    addedAt: 1000,
    isFavorite: false,
    progress: { chapterIndex: 0, positionSec: 0, sentenceIndex: 0, percent: 10, mode: 'tts', updatedAt: 1000 },
  },
  {
    id: 'book-audio-1',
    title: '明朝那些事儿（有声版）',
    author: '当年明月',
    language: 'zh-CN',
    sourceKind: 'local-audio',
    coverPalette: ['#C45D35', '#3B1D12', '#F3B89A'],
    tags: ['历史'],
    collections: ['睡前经典'],
    playbackRate: 1.25,
    chapters: [{ id: 'a1', title: '第 1 集', audioUrl: 'blob:audio-1', durationSec: 600 }],
    totalDurationSec: 600,
    addedAt: 2000,
    lastPlayedAt: 2500,
    isFavorite: true,
    progress: { chapterIndex: 0, positionSec: 60, sentenceIndex: 0, mode: 'audio', completedChapters: [], percent: 10 },
  },
  {
    id: 'book-librivox-1',
    title: '论语有声公版',
    author: '孔子',
    language: 'zh-CN',
    sourceKind: 'librivox',
    coverPalette: ['#2E5C4E', '#132821', '#A6D1C2'],
    tags: ['国学'],
    chapters: [
      { id: 'lv1', index: 0, title: '学而第一', audioUrl: 'https://archive.org/download/lv/1.mp3', durationSec: 300, cachedAudioKey: 'cache:book-librivox-1:lv1' },
      { id: 'lv2', index: 1, title: '为政第二', audioUrl: 'https://archive.org/download/lv/2.mp3', durationSec: 400 },
    ],
    totalDurationSec: 700,
    addedAt: 1500,
    isFavorite: false,
    progress: { chapterIndex: 0, positionSec: 0, sentenceIndex: 0, mode: 'audio', completedChapters: [], percent: 0 },
  },
  {
    id: 'book-podcast-1',
    title: '硅谷早知道',
    author: '声动活泼',
    language: 'zh-CN',
    sourceKind: 'rss',
    sourceUrl: 'local-rss/feed.xml',
    coverPalette: ['#345448', '#15251F', '#A3C9B8'],
    tags: ['科技', '播客'],
    chapters: [
      { id: 'p1', title: 'EP101 AI 时代的产品设计', audioUrl: 'blob:ep101', durationSec: 1800 },
      { id: 'p2', title: 'EP100 年度回顾', audioUrl: 'blob:ep100', durationSec: 1500 },
    ],
    totalDurationSec: 3300,
    addedAt: 3000,
    isFavorite: false,
    progress: { chapterIndex: 0, positionSec: 0, sentenceIndex: 0, percent: 0, mode: 'audio', updatedAt: 3000 },
  },
];

let mockSettings: UserSettings = { ...DEFAULT_SETTINGS };

vi.mock('../src/context/EchoShelfContext', () => ({
  useEchoShelf: () => ({
    books: sampleBooks,
    collections: ['每日必读', '睡前经典', '精读收藏'],
    activeBook: sampleBooks[0],
    isPlaying: false,
    settings: mockSettings,
    effectivePlaybackRate: 1.0,
    effectiveTtsRate: 1.0,
    autoRampBonus: 0,
    cachingChapterKey: null,
    cacheChapterAudio: mockCacheChapterAudio,
    setBookPlaybackRate: mockSetBookPlaybackRate,
    resolvedLocale: 'zh' as const,
    addBook: mockAddBook,
    removeBook: mockRemoveBook,
    playBook: mockPlayBook,
    togglePlay: mockTogglePlay,
    enqueueBook: vi.fn(),
    toggleFavorite: vi.fn(),
    restoreSeedBooks: vi.fn(),
    createCollection: vi.fn(),
    deleteCollection: vi.fn(),
    batchAddBooksToCollection: vi.fn(),
    batchSetFavorite: vi.fn(),
    batchRemoveBooks: vi.fn(),
    openBookReader: mockOpenBookReader,
    setActiveTab: mockSetActiveTab,
    showToast: mockShowToast,
    updateSettings: mockUpdateSettings,
    updateBookChapters: mockUpdateBookChapters,
    exportBackupPayload: mockExportBackupPayload,
    t: (key: I18nKey, params?: Record<string, string | number>) => translate('zh', key, params),
  }),
}));

vi.mock('../src/context/MusicPlayerContext', () => ({
  useMusicPlayer: () => ({
    sources: [
      { id: 'src-1', name: 'Local Music', type: 'local' },
      { id: 'src-2', name: 'LX Plugin', type: 'plugin' },
    ],
  }),
}));

import { AudiobooksView } from '../src/views/AudiobooksView';
import { BookshelfView } from '../src/views/BookshelfView';
import { PodcastsView } from '../src/views/PodcastsView';
import { SettingsView } from '../src/views/SettingsView';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Five-Pillar UI Architecture (Reading, Audiobooks, Podcasts, Music, Settings)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSettings = { ...DEFAULT_SETTINGS };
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

  it('AudiobooksView shows only native audiobooks, excludes ebooks & podcasts, and closes import drawer on Escape', async () => {
    await act(async () => {
      root.render(<AudiobooksView />);
    });

    const text = container.textContent ?? '';
    expect(text).toContain('明朝那些事儿（有声版）');
    expect(text).not.toContain('三体');
    expect(text).not.toContain('硅谷早知道');

    const importBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('导入听书源')
    );
    expect(importBtn).toBeDefined();

    await act(async () => {
      importBtn?.click();
    });
    expect(container.textContent).toContain('专属听书源中心');
    expect(container.textContent).toContain('Audiobookshelf 私有书库');
    expect(container.textContent).toContain('LibriVox 公开有声书');
    expect(container.textContent).toContain('中文公版书库');
    expect(mockSetActiveTab).not.toHaveBeenCalledWith('import');

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.textContent).not.toContain('专属听书源中心');
  });

  it('AudiobooksView renders Continue Listening Hero card, listened/remaining durations, collection filters, and remote offline chapter caching', async () => {
    await act(async () => {
      root.render(<AudiobooksView />);
    });

    const text = container.textContent ?? '';
    // Hero card with per-book speed badge, listened & remaining duration, and Continue CTA
    expect(text).toContain('继续收听');
    expect(text).toContain('独立倍速 1.25x');
    expect(text).toContain('剩余 09:00');
    expect(text).toContain('已听 01:00');
    expect(text).toContain('继续播放');

    // Category filter pills including custom collections
    expect(text).toContain('全部');
    expect(text).toContain('在听');
    expect(text).toContain('已完成');
    expect(text).toContain('收藏');
    expect(text).toContain('睡前经典');

    // Remote audiobook offline status badge + expandable chapter drawer
    expect(text).toContain('已离线 1/2 章');
    const expandBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('离线缓存')
    );
    expect(expandBtn).toBeDefined();
    await act(async () => {
      expandBtn?.click();
    });
    expect(container.textContent).toContain('学而第一');
    expect(container.textContent).toContain('为政第二');
    expect(container.textContent).toContain('已离线');

    const cacheChapterBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === '缓存'
    );
    expect(cacheChapterBtn).toBeDefined();
    await act(async () => {
      cacheChapterBtn?.click();
    });
    expect(mockCacheChapterAudio).toHaveBeenCalledWith('book-librivox-1', 1);

    // Filter by custom collection narrows list cleanly
    const colPill = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('睡前经典')
    );
    await act(async () => {
      colPill?.click();
    });
    expect(container.textContent).toContain('原声有声书 (1)');
  });

  it('AudiobooksView supports Chinese public-domain classics tab and LibriVox empty-state & fallback error UI', async () => {
    await act(async () => {
      root.render(<AudiobooksView />);
    });

    const importBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('导入听书源')
    );
    await act(async () => {
      importBtn?.click();
    });

    // Switch to built-in Chinese public-domain classics tab
    const zhTab = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('中文公版书库')
    );
    expect(zhTab).toBeDefined();
    await act(async () => {
      zhTab?.click();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(container.textContent).toContain('道德经');
    expect(container.textContent).toContain('红楼梦');

    const addButtons = Array.from(container.querySelectorAll('button')).filter(
      (b) => b.textContent?.trim() === '加入听书'
    );
    expect(addButtons.length).toBeGreaterThanOrEqual(11);
    await act(async () => {
      addButtons[0].click();
      await Promise.resolve();
    });
    expect(mockAddBook).toHaveBeenCalledTimes(1);
    expect(mockPlayBook).toHaveBeenCalledTimes(1);

    // Switch to LibriVox tab and verify empty state + reset + network fallback error banner
    const lvProvider = sourceRegistry.get('librivox')!;
    const searchSpy = vi.spyOn(lvProvider, 'search');

    const lvTab = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('LibriVox 公开有声书')
    );
    await act(async () => {
      lvTab?.click();
      await Promise.resolve();
    });
    expect(container.textContent).toContain('三字经·百家姓·千字文');

    // Empty search result renders suggestions + reset button
    searchSpy.mockResolvedValueOnce([]);
    const lvInput = container.querySelector(
      'input[aria-label*="LibriVox"]'
    ) as HTMLInputElement;
    expect(lvInput).not.toBeNull();
    const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    await act(async () => {
      nativeSetter?.call(lvInput, 'no-match-xyz');
      lvInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const searchForm = lvInput.closest('form')!;
    await act(async () => {
      searchForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    expect(container.textContent).toContain('未搜索到匹配的 LibriVox 有声书');
    expect(container.textContent).toContain('Dao De Jing');
    expect(container.textContent).toContain('清空搜索，回到精选列表');

    // Reset button brings back featured classics
    const resetBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('清空搜索，回到精选列表')
    );
    await act(async () => {
      resetBtn?.click();
      await Promise.resolve();
    });
    expect(container.textContent).toContain('三字经·百家姓·千字文');

    // Network error surfaces readable fallback banner + fallback items
    const featured = await lvProvider.getFeatured();
    searchSpy.mockRejectedValueOnce(
      new LibriVoxSearchError(
        '无法连接 archive.org（可能受网络环境影响），已展示本地精选（请求超时）',
        featured,
        '请求超时'
      )
    );
    await act(async () => {
      nativeSetter?.call(lvInput, 'three_chinese_classics_0907_librivox');
      lvInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      searchForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('无法连接 archive.org');
    expect(container.textContent).toContain('三字经·百家姓·千字文');

    searchSpy.mockRestore();
  });

  it('PodcastsView lists only RSS podcasts and requires 2-click confirmation to unsubscribe', async () => {
    await act(async () => {
      root.render(<PodcastsView />);
    });

    const text = container.textContent ?? '';
    expect(text).toContain('硅谷早知道');
    expect(text).toContain('EP101 AI 时代的产品设计');
    expect(text).not.toContain('三体');
    expect(text).not.toContain('明朝那些事儿（有声版）');

    const removeBtn = container.querySelector('button[aria-label="取消订阅"]');
    expect(removeBtn).not.toBeNull();

    await act(async () => {
      (removeBtn as HTMLButtonElement).click();
    });
    expect(mockRemoveBook).not.toHaveBeenCalled();

    const confirmBtn = container.querySelector('button[aria-label="确认取消订阅"]');
    expect(confirmBtn).not.toBeNull();
    await act(async () => {
      (confirmBtn as HTMLButtonElement).click();
    });
    expect(mockRemoveBook).toHaveBeenCalledWith('book-podcast-1');
  });

  it('SettingsView uses left navigation tabs and exposes dropdowns for theme, 12+ languages, custom AI API, and 4-pillar sources', async () => {
    mockSettings = {
      ...DEFAULT_SETTINGS,
      webdavConfig: {
        enabled: true,
        endpointUrl: 'dav.local/echoshelf/',
        username: 'user',
        password: 'secret',
        remotePath: '/backup.json',
      },
    };

    await act(async () => {
      root.render(
        <SettingsView
          onOpenAbout={vi.fn()}
          onOpenUpdate={vi.fn()}
          onReplayOnboarding={vi.fn()}
        />
      );
    });

    // Default tab is 基本设置: shows visual theme cards, accent swatches, and 12+ language dropdown (no redundant theme/accent selects)
    const themeGroup = container.querySelector('[role="group"][aria-label="外观主题"]');
    const accentGroup = container.querySelector('[role="group"][aria-label="主题强调色"]');
    const langSelect = container.querySelector('select[aria-label="界面语言"]') as HTMLSelectElement;
    expect(themeGroup).not.toBeNull();
    expect(accentGroup).not.toBeNull();
    expect(container.querySelector('select[aria-label="外观主题"]')).toBeNull();
    expect(container.querySelector('select[aria-label="主题强调色"]')).toBeNull();
    expect(langSelect).not.toBeNull();
    expect(langSelect.options.length).toBeGreaterThanOrEqual(13);

    const vinylBtn = Array.from(themeGroup?.querySelectorAll('button') ?? []).find((b) =>
      b.textContent?.includes('深夜夜读')
    );
    expect(vinylBtn).toBeDefined();
    await act(async () => {
      vinylBtn?.click();
    });
    expect(mockUpdateSettings).toHaveBeenCalledWith({ theme: 'vinyl' });

    // 2. Switch left nav to 自定义 AI API
    const aiBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('自定义 AI API')
    );
    expect(aiBtn).toBeDefined();
    await act(async () => {
      aiBtn?.click();
    });
    for (let i = 0; i < 40 && !(container.textContent ?? '').includes('AI 封面更新'); i++) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 25));
      });
    }
    expect(container.textContent).toContain('AI 封面更新');
    expect(container.textContent).toContain('AI 语音转文字');

    // 3. Switch left nav to 数据源与备份
    const sourcesBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('数据源与备份')
    );
    expect(sourcesBtn).toBeDefined();
    await act(async () => {
      sourcesBtn?.click();
    });
    for (let i = 0; i < 40 && !(container.textContent ?? '').includes('导入书源'); i++) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 25));
      });
    }

    const text = container.textContent ?? '';
    expect(text).toContain('1 本');
    expect(text).toContain('2 部');
    expect(text).toContain('1 档');
    expect(text).toContain('2 个');
    expect(text).toContain('dav.local');

    const importSourceBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('导入书源')
    );
    await act(async () => {
      importSourceBtn?.click();
    });
    expect(mockSetActiveTab).toHaveBeenCalledWith('import');

    const webdavBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('WebDAV 与恢复')
    );
    await act(async () => {
      webdavBtn?.click();
    });
    expect(mockSetActiveTab).toHaveBeenCalledWith('stats');
  });

  it('wires all 5 primary pillars in App.tsx and CommandPaletteModal.tsx', () => {
    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    const paletteSrc = readFileSync(
      resolve(process.cwd(), 'src/components/CommandPaletteModal.tsx'),
      'utf-8'
    );

    for (const pillarId of ["'shelf'", "'audiobooks'", "'podcasts'", "'music'", "'settings'"]) {
      expect(appSrc).toContain(`id: ${pillarId}`);
      expect(paletteSrc).toContain(`id: ${pillarId}`);
    }
  });

  it('BookshelfView stays strictly reading-only with zero audio/music labels or sections', async () => {
    await act(async () => {
      root.render(<BookshelfView />);
    });

    const text = container.textContent ?? '';
    expect(text).toContain('三体');
    expect(text).toContain('继续上次阅读');
    expect(text).toContain('最近阅读');
    expect(text).toContain('尚未阅读');
    expect(text).toContain('每日必读');
    expect(text).not.toContain('明朝那些事儿（有声版）');
    expect(text).not.toContain('硅谷早知道');
    expect(text).not.toContain('继续听书');
    expect(text).not.toContain('继续上次收听');
    expect(text).not.toContain('最近收听');
    expect(text).not.toContain('音乐空间');
    expect(text).not.toContain('通勤必听');
    expect(text).not.toContain('尚未收听');
  });
});
