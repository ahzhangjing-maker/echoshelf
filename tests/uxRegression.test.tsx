// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookGridCard, BookListRow } from '../src/views/bookshelf/BookCards';
import { translate, type I18nKey } from '../src/i18n';
import { DEFAULT_SETTINGS } from '../src/storage/libraryStore';
import type { Book } from '../src/types/book';

vi.mock('../src/context/EchoShelfContext', () => ({
  useEchoShelf: () => ({
    settings: DEFAULT_SETTINGS,
    updateSettings: vi.fn(),
    resolvedLocale: 'zh',
    showToast: vi.fn(),
    t: (key: I18nKey, params?: Record<string, string | number>) =>
      translate('zh', key, params),
  }),
}));

import { PreferencesModal } from '../src/components/PreferencesModal';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const t = (key: I18nKey, params?: Record<string, string | number>) =>
  translate('zh', key, params);

const sampleBook: Book = {
  id: 'book-ux-1',
  title: '红楼梦',
  author: '曹雪芹',
  language: 'zh-CN',
  sourceKind: 'local-txt',
  coverPalette: ['#4F46E5', '#1E1B4B', '#A5B4FC'],
  tags: ['古典'],
  chapters: [
    {
      id: 'ch-1',
      title: '第一回',
      textContent: '满纸荒唐言，一把辛酸泪。',
      durationSec: 120,
    },
  ],
  totalDurationSec: 120,
  addedAt: Date.now() - 86_400_000,
  lastPlayedAt: Date.now() - 3_600_000,
  isFavorite: false,
  progress: {
    chapterIndex: 0,
    positionSec: 30,
    sentenceIndex: 0,
    percent: 25,
    mode: 'tts',
    updatedAt: Date.now(),
  },
};

describe('Wave 7–8 UI/UX & Performance Regressions', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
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

  it('closes PreferencesModal when pressing Escape outside shortcut recording', async () => {
    const onClose = vi.fn();
    await act(async () => {
      root.render(<PreferencesModal open={true} onClose={onClose} />);
    });

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('prevents vertical wrapping on sleep fade-out and smart rewind pills in PreferencesModal', async () => {
    await act(async () => {
      root.render(<PreferencesModal open={true} onClose={vi.fn()} />);
    });

    const offButtons = Array.from(container.querySelectorAll('button')).filter(
      (b) => b.textContent?.trim() === '关闭'
    );
    expect(offButtons.length).toBeGreaterThanOrEqual(2);
    for (const btn of offButtons) {
      expect(btn.className).toContain('whitespace-nowrap');
    }
  });

  it('applies content-visibility optimization classes on BookGridCard and BookListRow', async () => {
    const noop = vi.fn();
    await act(async () => {
      root.render(
        <>
          <BookGridCard
            book={sampleBook}
            isCurrent={false}
            isSelected={false}
            batchMode={false}
            t={t}
            locale="zh"
            onPlay={noop}
            onRead={noop}
            onEnqueue={noop}
            onEdit={noop}
            onToggleFavorite={noop}
            onToggleSelect={noop}
            isConfirmingDelete={false}
            onRequestDelete={noop}
            onConfirmDelete={noop}
            onCancelDelete={noop}
          />
          <BookListRow
            book={sampleBook}
            isCurrent={false}
            t={t}
            locale="zh"
            onPlay={noop}
            onRead={noop}
            onEnqueue={noop}
            onEdit={noop}
            onToggleFavorite={noop}
            isConfirmingDelete={false}
            onRequestDelete={noop}
            onConfirmDelete={noop}
            onCancelDelete={noop}
          />
        </>
      );
    });

    const articles = Array.from(container.querySelectorAll('article'));
    expect(articles.length).toBe(2);
    expect(articles[0].className).toContain('echo-cv-card');
    expect(articles[1].className).toContain('echo-cv-row');
  });

  it('keeps content-visibility, night --accent-text, and async image decode guards in source', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(css).toContain('.echo-cv-paragraph');
    expect(css).toContain('.echo-cv-card');
    expect(css).toContain('.echo-cv-row');
    expect(css).toContain('--accent-text:');

    const readerSrc = readFileSync(resolve(process.cwd(), 'src/components/BookReaderModal.tsx'), 'utf8');
    const readerRowSrc = readFileSync(
      resolve(process.cwd(), 'src/components/reader/ReaderParagraphRow.tsx'),
      'utf8'
    );
    expect(readerRowSrc).toContain("selected || editingNote ? '' : ' echo-cv-paragraph'");
    expect(readerSrc).toContain("e.key === 't' || e.key === 'T'");
    expect(readerSrc).toContain("e.key === 'h' || e.key === 'H'");
    expect(readerSrc).toContain("e.key === 'a' || e.key === 'A'");

    const coverSrc = readFileSync(resolve(process.cwd(), 'src/components/BookCover.tsx'), 'utf8');
    expect(coverSrc).toContain('decoding="async"');

    const pipelineSrc = readFileSync(resolve(process.cwd(), 'src/context/useChapterPipeline.ts'), 'utf8');
    expect(pipelineSrc).toContain('Promise.all([textPromise, audioFetchPromise])');

    const engineSrc = readFileSync(resolve(process.cwd(), 'src/context/usePlaybackEngine.ts'), 'utf8');
    expect(engineSrc).toContain('preloadedUrlRef');
  });

  it('guards Wave 11-13 LX Music-inspired interactions and lyrics click-through', () => {
    const miniPlayerSrc = readFileSync(resolve(process.cwd(), 'src/components/MiniPlayer.tsx'), 'utf8');
    expect(miniPlayerSrc).toContain('onContextMenu');
    expect(miniPlayerSrc).toContain('onWheel');
    expect(miniPlayerSrc).toContain('saveDesktopLyricsPrefs');

    const lyricsBarSrc = readFileSync(
      resolve(process.cwd(), 'src/components/DesktopLyricsBar.tsx'),
      'utf8'
    );
    expect(lyricsBarSrc).toContain('subscribeDesktopLyricsPrefs');
    expect(lyricsBarSrc).toContain('setDesktopLyricsClickThrough');
    expect(lyricsBarSrc).toContain('pointer-events-none');
    expect(lyricsBarSrc).toContain('group-hover:opacity-100');
    expect(lyricsBarSrc).toContain('navigator.clipboard');

    const lyricsHelperSrc = readFileSync(resolve(process.cwd(), 'src/music/desktopLyrics.ts'), 'utf8');
    expect(lyricsHelperSrc).toContain('DESKTOP_LYRICS_PREFS_EVENT');
    expect(lyricsHelperSrc).toContain('subscribeDesktopLyricsPrefs');

    const nowPlayingSrc = readFileSync(
      resolve(process.cwd(), 'src/components/music/MusicNowPlayingBar.tsx'),
      'utf8'
    );
    expect(nowPlayingSrc).toContain("color: i === activeLrcIdx ? 'var(--accent-text)'");
    expect(nowPlayingSrc).toContain("color: isCur ? 'var(--accent-text)'");
  });
});
