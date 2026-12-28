// @vitest-environment happy-dom
import { act, useCallback, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayerSettings } from '../types/book';
import { DEFAULT_SETTINGS, type EchoShelfBackupPayload } from '../storage/libraryStore';
import type { LibraryStore } from './useLibraryStore';
import type { UiShell } from './useUiShell';
import { useWebDavAutoSync } from './useWebDavAutoSync';

const { uploadMock, exportMock, showToastMock } = vi.hoisted(() => ({
  uploadMock: vi.fn(),
  exportMock: vi.fn(),
  showToastMock: vi.fn(),
}));

vi.mock('../sync/webdavSync', () => ({
  uploadBackupToWebDav: uploadMock,
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PAYLOAD = { books: [] } as unknown as EchoShelfBackupPayload;
const BASE_TIME = new Date('2026-06-01T00:00:00.000Z').getTime();

let container: HTMLDivElement;
let root: Root;
let latestSettings: PlayerSettings | null = null;

function makeSettings(webdav: Partial<PlayerSettings['webdavConfig']> = {}): PlayerSettings {
  return {
    ...DEFAULT_SETTINGS,
    webdavConfig: {
      ...DEFAULT_SETTINGS.webdavConfig,
      enabled: true,
      autoSyncEnabled: true,
      endpointUrl: 'https://dav.example.com/dav',
      remotePath: '/echo.json',
      autoSyncIntervalMin: 30,
      ...webdav,
    },
  };
}

function Harness({ initial, bookCount = 0 }: { initial: PlayerSettings; bookCount?: number }) {
  const [settings, setSettingsState] = useState(initial);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const setSettings = useCallback((updater: (prev: PlayerSettings) => PlayerSettings) => {
    setSettingsState((prev) => {
      const next = updater(prev);
      settingsRef.current = next;
      latestSettings = next;
      return next;
    });
  }, []);

  // Only the slices read by useWebDavAutoSync need to be present.
  const books = Array.from({ length: bookCount }, (_, i) => ({ id: `b${i}` }));
  const store = {
    books,
    collections: [],
    dailyStats: [],
    history: [],
    notes: [],
    playQueue: [],
    voicePresets: [],
    settings,
    settingsRef,
    setSettings,
    exportBackupPayload: exportMock,
  } as unknown as LibraryStore;
  const ui = { showToast: showToastMock } as unknown as UiShell;

  useWebDavAutoSync(store, ui);
  return null;
}

async function mount(settings: PlayerSettings, bookCount = 0): Promise<void> {
  latestSettings = settings;
  await act(async () => {
    root.render(<Harness initial={settings} bookCount={bookCount} />);
  });
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function emitVisibility(state: 'hidden' | 'visible'): Promise<void> {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  });
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
  });
}

function lastSyncedAt(): number | undefined {
  return latestSettings?.webdavConfig.lastSyncedAt;
}

describe('useWebDavAutoSync', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(BASE_TIME);
    localStorage.clear();
    latestSettings = null;
    uploadMock.mockReset().mockResolvedValue({ merged: false, synced: true });
    exportMock.mockReset().mockResolvedValue(PAYLOAD);
    showToastMock.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.useRealTimers();
  });

  it.each([
    ['webdav disabled', { enabled: false }],
    ['auto sync disabled', { autoSyncEnabled: false }],
    ['blank endpoint', { endpointUrl: '   ' }],
  ])('does nothing when %s', async (_label, webdav) => {
    await mount(makeSettings(webdav));
    await advance(30 * 60_000);
    await emitVisibility('hidden');
    expect(exportMock).not.toHaveBeenCalled();
    expect(uploadMock).not.toHaveBeenCalled();
    expect(showToastMock).not.toHaveBeenCalled();
  });

  it('pushes after the library settles for 20s and then respects the sync interval', async () => {
    await mount(makeSettings());

    await advance(19_999);
    expect(uploadMock).not.toHaveBeenCalled();

    await advance(1);
    expect(exportMock).toHaveBeenCalledTimes(1);
    expect(uploadMock).toHaveBeenCalledTimes(1);
    const [cfg, payload, options] = uploadMock.mock.calls[0];
    expect(cfg).toMatchObject({
      enabled: true,
      autoSyncEnabled: true,
      endpointUrl: 'https://dav.example.com/dav',
      remotePath: '/echo.json',
    });
    expect(payload).toBe(PAYLOAD);
    expect(options).toEqual({ keepalive: false });
    expect(lastSyncedAt()).toBe(BASE_TIME + 20_000);
    // Untouched config fields must survive the lastSyncedAt merge.
    expect(latestSettings?.webdavConfig.username).toBe(DEFAULT_SETTINGS.webdavConfig.username);
    expect(showToastMock).not.toHaveBeenCalled();

    // Interval ticks every minute, but the 30-minute minimum suppresses pushes.
    await advance(60_000);
    expect(uploadMock).toHaveBeenCalledTimes(1);

    // 30 minutes after the last sync the next interval tick pushes again.
    // lastSyncedAt = +20s; next allowed at +1820s; interval ticks at multiples of 60s.
    await advance(1_840_000 - 60_000);
    expect(uploadMock).toHaveBeenCalledTimes(2);
    expect(uploadMock.mock.calls[1][2]).toEqual({ keepalive: false });
    expect(lastSyncedAt()).toBe(BASE_TIME + 1_860_000);
  });

  it('re-arms the debounce when library data changes', async () => {
    await mount(makeSettings(), 0);
    await advance(15_000);
    await act(async () => {
      root.render(<Harness initial={makeSettings()} bookCount={1} />);
    });
    // 5s after the change is not enough: the 20s timer restarted.
    await advance(5_000);
    expect(uploadMock).not.toHaveBeenCalled();
    await advance(15_000);
    expect(uploadMock).toHaveBeenCalledTimes(1);
  });

  it('flushes with keepalive when the page becomes hidden, but not when visible again', async () => {
    await mount(makeSettings());

    await emitVisibility('visible');
    expect(uploadMock).not.toHaveBeenCalled();

    await emitVisibility('hidden');
    expect(uploadMock).toHaveBeenCalledTimes(1);
    expect(uploadMock.mock.calls[0][2]).toEqual({ keepalive: true });
    expect(lastSyncedAt()).toBe(BASE_TIME);

    // The successful flush counts as a sync, so another hide stays gated.
    await emitVisibility('hidden');
    expect(uploadMock).toHaveBeenCalledTimes(1);
  });

  it('backs off exponentially on failures and only warns once', async () => {
    const err = new Error('quota down');
    uploadMock
      .mockRejectedValueOnce(err)
      .mockRejectedValueOnce(err)
      .mockResolvedValueOnce({ merged: false, synced: true });
    await mount(makeSettings());

    // First failure at t=0 via visibility flush.
    await emitVisibility('hidden');
    expect(uploadMock).toHaveBeenCalledTimes(1);
    expect(showToastMock).toHaveBeenCalledTimes(1);
    expect(showToastMock.mock.calls[0][0]).toContain('quota down');
    expect(showToastMock.mock.calls[0][1]).toBe('warning');
    expect(lastSyncedAt()).toBeUndefined();

    // Backoff after 1 failure is 60s: immediate retry is skipped.
    await emitVisibility('hidden');
    expect(uploadMock).toHaveBeenCalledTimes(1);

    // At +60s the interval tick retries; a second failure backs off for 300s
    // and does not spam another toast.
    await advance(60_000);
    expect(uploadMock).toHaveBeenCalledTimes(2);
    expect(showToastMock).toHaveBeenCalledTimes(1);

    // Ticks inside the 300s window are skipped (at +120s, ..., +300s).
    await advance(240_000);
    expect(uploadMock).toHaveBeenCalledTimes(2);

    // At +360s the backoff expires and a successful retry resets state.
    await advance(60_000);
    expect(uploadMock).toHaveBeenCalledTimes(3);
    expect(lastSyncedAt()).toBe(BASE_TIME + 360_000);
    expect(latestSettings?.webdavConfig.lastSyncedAt).toBe(BASE_TIME + 360_000);
  });

  it('falls back to a generic message when the failure is not an Error', async () => {
    uploadMock.mockRejectedValueOnce('offline');
    await mount(makeSettings());
    await emitVisibility('hidden');
    expect(showToastMock).toHaveBeenCalledTimes(1);
    const message = String(showToastMock.mock.calls[0][0]);
    expect(message).toContain('WebDAV');
    expect(message).toContain('未知错误');
    expect(message).not.toContain('offline');
  });

  it('aborts silently when unmounted while exporting', async () => {
    let resolveExport: ((payload: EchoShelfBackupPayload) => void) | null = null;
    exportMock.mockImplementationOnce(
      () =>
        new Promise<EchoShelfBackupPayload>((resolve) => {
          resolveExport = resolve;
        })
    );
    await mount(makeSettings());
    await emitVisibility('hidden');
    expect(exportMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      root.unmount();
    });
    await act(async () => {
      resolveExport?.(PAYLOAD);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(uploadMock).not.toHaveBeenCalled();
    expect(lastSyncedAt()).toBeUndefined();
    // Re-create a root so afterEach can unmount without error.
    root = createRoot(container);
  });

  it('aborts silently when unmounted while uploading', async () => {
    let resolveUpload: ((result: { merged: boolean; synced: boolean }) => void) | null = null;
    uploadMock.mockImplementationOnce(
      () =>
        new Promise<{ merged: boolean; synced: boolean }>((resolve) => {
          resolveUpload = resolve;
        })
    );
    await mount(makeSettings());
    await emitVisibility('hidden');
    expect(uploadMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      root.unmount();
    });
    await act(async () => {
      resolveUpload?.({ merged: false, synced: true });
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(lastSyncedAt()).toBeUndefined();
    root = createRoot(container);
  });
});
