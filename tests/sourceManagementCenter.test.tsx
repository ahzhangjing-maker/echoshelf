// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveBookSource } from '../src/sources/smartBookImport';
import * as sourceHealth from '../src/utils/sourceHealth';
import type { Book } from '../src/types/book';
import type { MusicSourceConfig } from '../src/types/music';

const HTTPS = ['https', '://'].join('');
const makeUrl = (host: string, path = '') => `${HTTPS}${host}${path}`;

const mockRemoveBook = vi.fn();
const mockUpdateBookMeta = vi.fn();
const mockShowToast = vi.fn();
const mockSetActiveTab = vi.fn();
const mockSetMusicSources = vi.fn();
const mockStopIfSource = vi.fn();

const sampleBooks: Book[] = [
  {
    id: 'pod-1',
    title: '科技早知道',
    author: '主播',
    language: 'zh-CN',
    sourceKind: 'rss',
    sourceUrl: makeUrl('pod1.example.org', '/feed.xml'),
    coverPalette: ['#345448', '#15251F', '#A3C9B8'],
    tags: ['播客'],
    chapters: [{ id: 'ep1', index: 0, title: 'EP1', audioUrl: makeUrl('pod1.example.org', '/1.mp3'), durationSec: 600 }],
    totalDurationSec: 600,
    addedAt: 1000,
    isFavorite: false,
    progress: { chapterIndex: 0, positionSec: 0, sentenceIndex: 0, percent: 0, mode: 'audio', completedChapters: [] },
  },
];

let mockMusicSources: MusicSourceConfig[] = [];

vi.mock('../src/context/EchoShelfContext', () => ({
  useEchoShelf: () => ({
    books: sampleBooks,
    removeBook: mockRemoveBook,
    updateBookMeta: mockUpdateBookMeta,
    showToast: mockShowToast,
    setActiveTab: mockSetActiveTab,
  }),
}));

vi.mock('../src/context/MusicPlayerContext', () => ({
  useMusicPlayer: () => ({
    sources: mockMusicSources,
    setSources: mockSetMusicSources,
    stopIfSource: mockStopIfSource,
  }),
}));

import { SourceManagementCenter } from '../src/components/SourceManagementCenter';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('SourceManagementCenter', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockMusicSources = [
      {
        id: 'ms-1',
        name: 'Navidrome 私有曲库',
        type: 'subsonic',
        url: makeUrl('music.example.org'),
        addedAt: 1000,
        trackCount: 42,
      },
    ];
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

  it('lists unified book, music, and podcast sources and filters by category pill', async () => {
    saveBookSource({ name: '公版 OPDS', url: makeUrl('books.example.org', '/opds'), kind: 'opds' });

    await act(async () => {
      root.render(<SourceManagementCenter />);
    });

    expect(container.textContent).toContain('公版 OPDS');
    expect(container.textContent).toContain('Navidrome 私有曲库');
    expect(container.textContent).toContain('科技早知道');

    const podcastTab = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('播客 (')
    );
    expect(podcastTab).toBeDefined();
    await act(async () => {
      podcastTab?.click();
    });
    expect(container.textContent).toContain('科技早知道');
    expect(container.textContent).not.toContain('公版 OPDS');
    expect(container.textContent).not.toContain('Navidrome 私有曲库');
  });

  it('supports inline rename and 2-step safe delete on book sources', async () => {
    saveBookSource({ name: '旧书库', url: makeUrl('old.example.org', '/opds'), kind: 'opds' });
    const onChanged = vi.fn();

    await act(async () => {
      root.render(<SourceManagementCenter onBookSourcesChanged={onChanged} />);
    });

    const renameBtn = container.querySelector('button[aria-label="重命名 旧书库"]') as HTMLButtonElement;
    expect(renameBtn).not.toBeNull();
    await act(async () => {
      renameBtn.click();
    });

    const renameInput = container.querySelector('input[value="旧书库"]') as HTMLInputElement;
    expect(renameInput).not.toBeNull();
    await act(async () => {
      setInputValue(renameInput, '新书库名称');
    });

    const saveBtn = container.querySelector('button[aria-label="保存名称"]') as HTMLButtonElement;
    await act(async () => {
      saveBtn.click();
    });
    expect(container.textContent).toContain('新书库名称');
    expect(onChanged).toHaveBeenCalledTimes(1);

    const removeBtn = container.querySelector('button[aria-label="移除 新书库名称"]') as HTMLButtonElement;
    await act(async () => {
      removeBtn.click();
    });
    expect(container.textContent).toContain('新书库名称');

    const confirmBtn = container.querySelector('button[aria-label="确认移除 新书库名称"]') as HTMLButtonElement;
    expect(confirmBtn).not.toBeNull();
    await act(async () => {
      confirmBtn.click();
    });
    expect(container.textContent).not.toContain('新书库名称');
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it('shows live search filter when more than 5 sources exist and supports clear button', async () => {
    for (let i = 1; i <= 5; i++) {
      saveBookSource({
        name: `书源 ${i}`,
        url: makeUrl(`b${i}.example.org`, '/opds'),
        kind: 'opds',
      });
    }

    await act(async () => {
      root.render(<SourceManagementCenter />);
    });

    const searchInput = container.querySelector('input[placeholder="搜索名称或地址…"]') as HTMLInputElement;
    expect(searchInput).not.toBeNull();

    await act(async () => {
      setInputValue(searchInput, 'b3.example.org');
    });
    expect(container.textContent).toContain('书源 3');
    expect(container.textContent).not.toContain('书源 1');

    const clearBtn = container.querySelector('button[aria-label="清空搜索"]') as HTMLButtonElement;
    expect(clearBtn).not.toBeNull();
    await act(async () => {
      clearBtn.click();
    });
    expect(container.textContent).toContain('书源 1');
  });

  it('supports batch multi-line book source import with comments, dedupe, and invalid counts', async () => {
    saveBookSource({ name: '已存在书源', url: makeUrl('dup.example.org', '/opds'), kind: 'opds' });
    const onChanged = vi.fn();

    await act(async () => {
      root.render(<SourceManagementCenter onBookSourcesChanged={onChanged} />);
    });

    const quickAddBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('快速添加书源')
    );
    await act(async () => {
      quickAddBtn?.click();
    });

    const batchTab = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('批量导入')
    );
    await act(async () => {
      batchTab?.click();
    });

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea).not.toBeNull();
    const lines = [
      '# 注释行会被忽略',
      '',
      makeUrl('dup.example.org', '/opds'),
      makeUrl('fresh1.example.org', '/opds'),
      makeUrl('fresh1.example.org', '/opds/'),
      makeUrl('fresh2.example.org', '/books.json'),
      'not-a-url',
    ].join('\n');

    await act(async () => {
      setInputValue(textarea, lines);
    });

    const submitBtn = Array.from(container.querySelectorAll('button[type="submit"]')).find(Boolean);
    await act(async () => {
      submitBtn?.click();
    });

    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(mockShowToast).toHaveBeenCalledWith(
      '批量导入完成：新增 2 个 · 重复 2 · 无效 1',
      'success'
    );
    expect(container.textContent).toContain('fresh1.example.org');
    expect(container.textContent).toContain('fresh2.example.org');
  });

  it('filters to failed sources and copies formatted diagnostics after connectivity check', async () => {
    const podUrl = makeUrl('pod1.example.org', '/feed.xml');
    const musicUrl = makeUrl('music.example.org');

    vi.spyOn(sourceHealth, 'probeSourcesBatch').mockImplementation(async (_urls, onResult) => {
      onResult(musicUrl, { status: 'ok', latencyMs: 42, httpStatus: 200 });
      onResult(podUrl, { status: 'timeout', message: '请求超时' });
    });

    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    await act(async () => {
      root.render(<SourceManagementCenter />);
    });

    const probeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('检测全部')
    );
    expect(probeBtn).toBeDefined();
    await act(async () => {
      probeBtn?.click();
    });

    const failedPill = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('异常 (1)')
    );
    const copyBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('复制诊断')
    );
    expect(failedPill).toBeDefined();
    expect(copyBtn).toBeDefined();

    await act(async () => {
      failedPill?.click();
    });
    expect(failedPill?.getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).toContain('科技早知道');
    expect(container.textContent).not.toContain('Navidrome 私有曲库');

    await act(async () => {
      copyBtn?.click();
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    const copied = String(writeText.mock.calls[0][0]);
    expect(copied).toContain('科技早知道');
    expect(copied).toContain('超时');
    expect(copied).toContain(podUrl);
    expect(mockShowToast).toHaveBeenCalledWith('已复制 1 条异常源诊断信息', 'success');
  });

  it('displays human-readable badges for lx-script and native-open music sources', async () => {
    mockMusicSources = [
      {
        id: 'ms-lx',
        name: '洛雪源测试',
        type: 'lx-script',
        url: makeUrl('lx.example.org', '/source.js'),
        addedAt: 1000,
        trackCount: 0,
      },
      {
        id: 'ms-open',
        name: '开放音乐库',
        type: 'native-open',
        addedAt: 1001,
        trackCount: 0,
      },
    ];

    await act(async () => {
      root.render(<SourceManagementCenter />);
    });

    expect(container.textContent).toContain('洛雪（LX）音源脚本');
    expect(container.textContent).toContain('开放音乐源');
    expect(container.textContent).not.toContain('lx-script');
    expect(container.textContent).not.toContain('native-open');
  });
});
