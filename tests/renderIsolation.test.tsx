// @vitest-environment happy-dom
import type React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EchoShelfProvider, useEchoShelf } from '../src/context/EchoShelfContext';
import { MusicPlayerProvider, useMusicPlayer } from '../src/context/MusicPlayerContext';
import { useMusicProgress } from '../src/context/MusicProgressContext';
import { useToastState } from '../src/context/ToastContext';
import { useListeningStats } from '../src/context/ListeningStatsContext';
import {
  usePlaybackProgress,
  usePlaybackSentenceIndex,
} from '../src/context/PlaybackProgressContext';
import { MiniPlayer } from '../src/components/MiniPlayer';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class FakeAudio {
  src = '';
  preload = '';
  preservesPitch = true;
  currentTime = 0;
  duration = 120;
  volume = 1;
  playbackRate = 1;
  defaultPlaybackRate = 1;
  onloadedmetadata: (() => void) | null = null;
  private listeners = new Map<string, Set<() => void>>();

  constructor() {
    fakeAudios.push(this);
  }

  addEventListener(type: string, fn: () => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(fn);
  }

  removeEventListener(type: string, fn: () => void): void {
    this.listeners.get(type)?.delete(fn);
  }

  dispatch(type: string): void {
    for (const fn of this.listeners.get(type) ?? []) fn();
  }

  pause(): void {}
  load(): void {}
  play(): Promise<void> {
    this.onloadedmetadata?.();
    return Promise.resolve();
  }
}

let fakeAudios: FakeAudio[] = [];
const OriginalAudio = globalThis.Audio;

const counts = { shelf: 0, toast: 0, stats: 0, progress: 0, sentence: 0 };
let triggerShowToast: ((message: string) => void) | null = null;
let triggerSyncReadingProgress: ((bookId: string, ch: number, ratio: number, deltaSec?: number) => void) | null = null;
let latestExportBackupPayload: unknown = null;
let mainContextKeys: string[] = [];

const ShelfProbe: React.FC = () => {
  counts.shelf += 1;
  const { books } = useEchoShelf();
  return <div data-testid="shelf">{books.length}</div>;
};

const ToastProbe: React.FC = () => {
  counts.toast += 1;
  const { toasts } = useToastState();
  return <div data-testid="toast">{toasts.length}</div>;
};

const StatsProbe: React.FC = () => {
  counts.stats += 1;
  const { dailyStats, history } = useListeningStats();
  return (
    <div data-testid="stats">
      {dailyStats.length}:{history.length}
    </div>
  );
};

const ProgressProbe: React.FC = () => {
  counts.progress += 1;
  const { currentTime } = usePlaybackProgress();
  return <div data-testid="progress">{currentTime}</div>;
};

const SentenceIndexProbe: React.FC = () => {
  counts.sentence += 1;
  const sentenceIndex = usePlaybackSentenceIndex();
  return <div data-testid="sentence">{sentenceIndex}</div>;
};

const ActionProbe: React.FC = () => {
  const ctx = useEchoShelf();
  triggerShowToast = ctx.showToast;
  triggerSyncReadingProgress = ctx.syncReadingProgress;
  latestExportBackupPayload = ctx.exportBackupPayload;
  mainContextKeys = Object.keys(ctx);
  return null;
};

const musicCounts = { shell: 0, progress: 0 };
let musicCtxKeys: string[] = [];
let triggerMusicSleepMinutes: ((min: number | null) => void) | null = null;
let triggerMusicCycleSleep: (() => void) | null = null;

const MusicShellProbe: React.FC = () => {
  musicCounts.shell += 1;
  const ctx = useMusicPlayer();
  musicCtxKeys = Object.keys(ctx);
  triggerMusicSleepMinutes = ctx.setSleepMinutes;
  triggerMusicCycleSleep = ctx.cycleSleepTimer;
  return <div data-testid="music-shell">{ctx.isPlaying ? '1' : '0'}</div>;
};

const MusicProgressProbe: React.FC = () => {
  musicCounts.progress += 1;
  const { currentTime, sleepRemainingSec } = useMusicProgress();
  return (
    <div data-testid="music-progress" data-sleep={sleepRemainingSec ?? ''}>
      {currentTime}
    </div>
  );
};

function seedLibrary(): void {
  const book = {
    id: 'test-book',
    title: 'Test Book',
    author: 'Author',
    description: '',
    language: 'zh-CN',
    tags: [],
    sourceKind: 'local-audio',
    coverPalette: ['#000000', '#111111', '#222222'],
    chapters: [
      {
        id: 'ch1',
        index: 0,
        title: 'Chapter 1',
        audioUrl: 'https://example.com/ch1.mp3',
        durationSec: 100,
      },
    ],
    totalDurationSec: 100,
    isFavorite: false,
    addedAt: 1,
    lastPlayedAt: Date.now(),
    progress: {
      chapterIndex: 0,
      positionSec: 0,
      sentenceIndex: 0,
      mode: 'audio',
      completedChapters: [],
      percent: 0,
    },
  };
  localStorage.setItem('echoshelf_books_v1', JSON.stringify([book]));
  localStorage.setItem('echoshelf_active_book_v1', 'test-book');
}

let container: HTMLDivElement;
let root: Root;

describe('EchoShelfContext render isolation', () => {
  beforeEach(() => {
    fakeAudios = [];
    counts.shelf = 0;
    counts.toast = 0;
    counts.stats = 0;
    counts.progress = 0;
    counts.sentence = 0;
    triggerShowToast = null;
    mainContextKeys = [];
    localStorage.clear();
    seedLibrary();
    globalThis.Audio = FakeAudio as unknown as typeof Audio;
    window.Audio = FakeAudio as unknown as typeof Audio;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    globalThis.Audio = OriginalAudio;
  });

  async function mountProvider(): Promise<void> {
    await act(async () => {
      root.render(
        <EchoShelfProvider>
          <ShelfProbe />
          <ToastProbe />
          <StatsProbe />
          <ProgressProbe />
          <SentenceIndexProbe />
          <ActionProbe />
        </EchoShelfProvider>
      );
    });
    // flush hydrate + async chapter loading effects
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  it('keeps high-frequency slices out of the main context value', async () => {
    await mountProvider();
    expect(mainContextKeys).not.toContain('toasts');
    expect(mainContextKeys).not.toContain('dailyStats');
    expect(mainContextKeys).not.toContain('history');
    expect(mainContextKeys).toContain('books');
  });

  it('does not re-render library consumers when a toast is shown', async () => {
    await mountProvider();
    const baseline = { ...counts };
    expect(triggerShowToast).toBeTypeOf('function');

    await act(async () => {
      triggerShowToast!('render isolation check');
    });

    expect(counts.toast).toBeGreaterThan(baseline.toast);
    expect(container.querySelector('[data-testid="toast"]')?.textContent).toBe('1');
    expect(counts.shelf).toBe(baseline.shelf);
    expect(counts.stats).toBe(baseline.stats);
    expect(counts.progress).toBe(baseline.progress);
  });

  it('does not re-render library/settings/toast consumers on playback ticks', async () => {
    await mountProvider();
    const baseline = { ...counts };
    const audioEl = fakeAudios.find((a) => a.src.includes('example.com/ch1.mp3'));
    expect(audioEl).toBeTruthy();

    await act(async () => {
      // 1.2s keeps progress persistence throttled (>= 3s would touch books state)
      audioEl!.currentTime = 1.2;
      audioEl!.dispatch('timeupdate');
    });

    expect(counts.progress).toBeGreaterThan(baseline.progress);
    expect(Number(container.querySelector('[data-testid="progress"]')?.textContent)).toBeGreaterThan(
      0
    );
    expect(counts.shelf).toBe(baseline.shelf);
    expect(counts.toast).toBe(baseline.toast);
    expect(counts.stats).toBe(baseline.stats);
    expect(counts.sentence).toBe(baseline.sentence);
  });

  it('isolates high-frequency music timeupdate ticks from MusicPlayerContext consumers', async () => {
    musicCounts.shell = 0;
    musicCounts.progress = 0;
    musicCtxKeys = [];

    await act(async () => {
      root.render(
        <EchoShelfProvider>
          <MusicPlayerProvider>
            <MusicShellProbe />
            <MusicProgressProbe />
          </MusicPlayerProvider>
        </EchoShelfProvider>
      );
    });

    expect(musicCtxKeys).not.toContain('currentTime');
    expect(musicCtxKeys).not.toContain('duration');
    expect(musicCtxKeys).not.toContain('sleepRemainingSec');

    const baseShell = musicCounts.shell;
    const baseProgress = musicCounts.progress;
    const audioEl = container.querySelector('audio');
    expect(audioEl).toBeTruthy();

    await act(async () => {
      Object.defineProperty(audioEl!, 'currentTime', { value: 12.5, configurable: true });
      audioEl!.dispatchEvent(new Event('timeupdate'));
    });

    expect(musicCounts.progress).toBeGreaterThan(baseProgress);
    expect(container.querySelector('[data-testid="music-progress"]')?.textContent).toBe('12.5');
    expect(musicCounts.shell).toBe(baseShell);

    // Music sleep timer changes must also stay isolated from MusicPlayerContext consumers
    const beforeSleepShell = musicCounts.shell;
    const beforeSleepProgress = musicCounts.progress;
    await act(async () => {
      triggerMusicSleepMinutes?.(15);
    });
    expect(musicCounts.progress).toBeGreaterThan(beforeSleepProgress);
    expect(container.querySelector('[data-testid="music-progress"]')?.getAttribute('data-sleep')).toBe(
      '900'
    );
    expect(musicCounts.shell).toBe(beforeSleepShell);

    await act(async () => {
      triggerMusicCycleSleep?.();
    });
    expect(container.querySelector('[data-testid="music-progress"]')?.getAttribute('data-sleep')).toBe(
      '1800'
    );
    expect(musicCounts.shell).toBe(beforeSleepShell);
  });

  it('updates MiniPlayer progress leaf on audio ticks without re-rendering shelf consumers', async () => {
    await act(async () => {
      root.render(
        <EchoShelfProvider>
          <MusicPlayerProvider>
            <ShelfProbe />
            <MiniPlayer />
          </MusicPlayerProvider>
        </EchoShelfProvider>
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const baseShelf = counts.shelf;
    const aside = container.querySelector('aside');
    expect(aside).toBeTruthy();

    const audioEl = fakeAudios.find((a) => a.src.includes('example.com/ch1.mp3'));
    expect(audioEl).toBeTruthy();

    await act(async () => {
      audioEl!.currentTime = 2;
      audioEl!.dispatch('timeupdate');
    });

    expect(aside!.textContent).toContain('00:02');
    expect(counts.shelf).toBe(baseShelf);
  });

  it('keeps exportBackupPayload stable and skips EchoShelfContext re-renders on dailyStats ticks', async () => {
    await mountProvider();
    const baseShelf = counts.shelf;
    const baseStats = counts.stats;
    const initialExportFn = latestExportBackupPayload;

    await act(async () => {
      // Identical reading progress (0%) bails out of books update while recording +5s listening delta
      triggerSyncReadingProgress?.('test-book', 0, 0, 5);
    });

    expect(counts.stats).toBeGreaterThan(baseStats);
    expect(counts.shelf).toBe(baseShelf);
    expect(latestExportBackupPayload).toBe(initialExportFn);
  });
});
