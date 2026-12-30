// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayerSettings } from '../types/book';
import { DEFAULT_SETTINGS } from '../storage/libraryStore';
import { getRuntimeLocale } from '../i18n/bilingual';
import type { ToastCenter } from './useToastCenter';
import { useUiShell, type UiShell } from './useUiShell';

const toggleDesktopMiniBarMock = vi.hoisted(() =>
  vi.fn<(show: boolean) => Promise<boolean>>(async () => true)
);

vi.mock('../utils/desktopBridge', () => ({
  toggleDesktopMiniBar: toggleDesktopMiniBarMock,
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let latest: UiShell | null = null;
let rafCallbacks: FrameRequestCallback[] = [];
let mqMatches = false;
const mqListeners = new Set<(event: MediaQueryListEvent) => void>();

function makeSettings(overrides: Partial<PlayerSettings> = {}): PlayerSettings {
  return {
    ...DEFAULT_SETTINGS,
    locale: 'zh',
    theme: 'paper',
    ...overrides,
  };
}

const toastStub: ToastCenter = {
  toasts: [],
  showToast: vi.fn(),
  dismissToast: vi.fn(),
};

function Harness({
  settings,
  toast = toastStub,
}: {
  settings: PlayerSettings;
  toast?: ToastCenter;
}) {
  latest = useUiShell(settings, toast);
  return null;
}

async function renderShell(settings: PlayerSettings): Promise<void> {
  await act(async () => {
    root.render(<Harness settings={settings} />);
  });
}

function current(): UiShell {
  if (!latest) throw new Error('hook not mounted');
  return latest;
}

function flushRaf(): void {
  const queued = rafCallbacks;
  rafCallbacks = [];
  for (const cb of queued) cb(0);
}

function setSystemDark(matches: boolean): void {
  mqMatches = matches;
  for (const listener of mqListeners) {
    listener({ matches } as MediaQueryListEvent);
  }
}

describe('useUiShell', () => {
  beforeEach(() => {
    latest = null;
    rafCallbacks = [];
    mqMatches = false;
    mqListeners.clear();
    toggleDesktopMiniBarMock.mockClear();
    const doc = document.documentElement;
    doc.removeAttribute('data-theme');
    doc.removeAttribute('data-accent');
    doc.removeAttribute('class');
    doc.removeAttribute('style');
    doc.removeAttribute('lang');
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.remove();
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);

    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: mqMatches,
      media: query,
      onchange: null,
      addEventListener: (_type: string, fn: (event: MediaQueryListEvent) => void) =>
        mqListeners.add(fn),
      removeEventListener: (_type: string, fn: (event: MediaQueryListEvent) => void) =>
        mqListeners.delete(fn),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    vi.restoreAllMocks();
  });

  it('applies theme, accent, meta and locale side effects on mount', async () => {
    await renderShell(
      makeSettings({
        theme: 'sepia',
        accentPreset: 'forest',
        customAccentHex: '#336699',
        locale: 'zh',
      })
    );
    const shell = current();
    expect(shell.activeTab).toBe('shelf');
    expect(shell.isPlayerExpanded).toBe(false);
    expect(shell.readerBookId).toBeNull();
    expect(shell.resolvedTheme).toBe('sepia');
    expect(shell.resolvedLocale).toBe('zh');
    expect(shell.t('nav.shelf')).toBe('我的书架');
    expect(shell.t('shelf.chaptersUnit', { n: 3 })).toBe('3 章');

    const doc = document.documentElement;
    expect(doc.getAttribute('data-theme')).toBe('sepia');
    expect(doc.getAttribute('data-accent')).toBe('forest');
    expect(doc.lang).toBe('zh-CN');
    expect(doc.style.colorScheme).toBe('light');
    expect(doc.style.getPropertyValue('--accent')).toBe('#336699');
    expect(doc.style.getPropertyValue('--accent-hover')).toBe('rgb(31, 82, 133)');
    expect(doc.style.getPropertyValue('--accent-soft')).toBe('rgba(51, 102, 153, 0.15)');
    expect(doc.style.getPropertyValue('--accent-ring')).toBe('rgba(51, 102, 153, 0.32)');
    expect(getRuntimeLocale()).toBe('zh');

    const meta = document.querySelector('meta[name="theme-color"]');
    expect(meta?.getAttribute('content')).toBe('#345448');

    // Switching theme flashes `theme-switching` and clears it on the next frame.
    expect(doc.classList.contains('theme-switching')).toBe(true);
    await act(async () => {
      flushRaf();
    });
    expect(doc.classList.contains('theme-switching')).toBe(false);
  });

  it('updates locale, theme and clears a removed custom accent on rerender', async () => {
    await renderShell(
      makeSettings({ locale: 'zh', theme: 'paper', customAccentHex: '#336699' })
    );
    await act(async () => {
      flushRaf();
    });
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#336699');

    await renderShell(
      makeSettings({
        locale: 'en',
        theme: 'vinyl',
        accentPreset: 'amber',
        customAccentHex: undefined,
      })
    );
    await act(async () => {
      await vi.waitFor(() => {
        expect(current().t('nav.shelf')).toBe('Bookshelf');
      });
    });
    const shell = current();
    expect(shell.resolvedLocale).toBe('en');
    expect(shell.t('nav.shelf')).toBe('Bookshelf');
    expect(getRuntimeLocale()).toBe('en');
    const doc = document.documentElement;
    expect(doc.lang).toBe('en');
    expect(doc.getAttribute('data-theme')).toBe('vinyl');
    expect(doc.getAttribute('data-accent')).toBe('amber');
    expect(doc.style.colorScheme).toBe('dark');
    expect(doc.style.getPropertyValue('--accent')).toBe('');
    expect(doc.style.getPropertyValue('--accent-hover')).toBe('');
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
      '#17191D'
    );
  });

  it('ignores malformed custom accent hex values', async () => {
    await renderShell(makeSettings({ customAccentHex: '#xyz' }));
    await act(async () => {
      flushRaf();
    });
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('');
  });

  it('resolves system theme from prefers-color-scheme and reacts to changes', async () => {
    mqMatches = true;
    await renderShell(makeSettings({ theme: 'system' }));
    expect(current().resolvedTheme).toBe('vinyl');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
      '#17191D'
    );

    await act(async () => {
      setSystemDark(false);
    });
    expect(current().resolvedTheme).toBe('paper');
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
      '#4F46E5'
    );
    expect(mqListeners.size).toBe(1);

    await act(async () => {
      root.unmount();
    });
    expect(mqListeners.size).toBe(0);
    // Re-create a root so afterEach can unmount without error.
    root = createRoot(container);
  });

  it('tracks tab navigation and restores the previous tab when leaving the player', async () => {
    await renderShell(makeSettings());
    await act(async () => {
      current().setActiveTab('notes');
    });
    expect(current().activeTab).toBe('notes');

    await act(async () => {
      current().setActiveTab('player');
    });
    expect(current().activeTab).toBe('player');
    await act(async () => {
      current().closeImmersivePlayer();
    });
    expect(current().activeTab).toBe('notes');

    // Selecting the player again remembers the tab to restore.
    await act(async () => {
      current().setActiveTab('player');
      current().setActiveTab('player');
    });
    await act(async () => {
      current().closeImmersivePlayer();
    });
    expect(current().activeTab).toBe('notes');

    await act(async () => {
      current().setActiveTab('player');
      current().openImmersivePlayer();
    });
    expect(current().activeTab).toBe('player');
    expect(current().isPlayerExpanded).toBe(false);

    await act(async () => {
      current().setIsPlayerExpanded(true);
      current().openImmersivePlayer();
    });
    expect(current().isPlayerExpanded).toBe(false);
  });

  it('opens and closes the book reader and quick-note modal', async () => {
    await renderShell(makeSettings());
    await act(async () => {
      current().openBookReader('book-42');
    });
    expect(current().readerBookId).toBe('book-42');
    await act(async () => {
      current().setIsPlayerExpanded(true);
      current().openBookReader('book-43');
    });
    expect(current().readerBookId).toBe('book-43');
    expect(current().isPlayerExpanded).toBe(false);
    await act(async () => {
      current().closeBookReader();
    });
    expect(current().readerBookId).toBeNull();

    expect(current().openQuickNoteModal).toBe(false);
    await act(async () => {
      current().setOpenQuickNoteModal(true);
    });
    expect(current().openQuickNoteModal).toBe(true);
    expect(current().showToast).toBe(toastStub.showToast);
    expect(current().dismissToast).toBe(toastStub.dismissToast);
  });

  it('toggles the floating mini bar locally outside Tauri', async () => {
    await renderShell(makeSettings());
    expect(current().showFloatingMiniBar).toBe(false);
    await act(async () => {
      await current().toggleFloatingMiniBar();
    });
    expect(current().showFloatingMiniBar).toBe(true);
    expect(toggleDesktopMiniBarMock).not.toHaveBeenCalled();
    await act(async () => {
      await current().toggleFloatingMiniBar();
    });
    expect(current().showFloatingMiniBar).toBe(false);
  });

  it('delegates the floating mini bar toggle to the desktop bridge in Tauri', async () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    await renderShell(makeSettings());
    toggleDesktopMiniBarMock.mockResolvedValueOnce(true);
    await act(async () => {
      await current().toggleFloatingMiniBar();
    });
    expect(toggleDesktopMiniBarMock).toHaveBeenCalledWith(true);
    expect(current().showFloatingMiniBar).toBe(true);

    // The native side is the source of truth for the resulting visibility.
    toggleDesktopMiniBarMock.mockResolvedValueOnce(false);
    await act(async () => {
      await current().toggleFloatingMiniBar();
    });
    expect(toggleDesktopMiniBarMock).toHaveBeenLastCalledWith(false);
    expect(current().showFloatingMiniBar).toBe(false);
  });
});
