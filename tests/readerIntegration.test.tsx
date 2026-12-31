// @vitest-environment happy-dom
import type React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AmbientSoundPopover } from '../src/components/reader/AmbientSoundPopover';
import { ReaderSelectionBar } from '../src/components/reader/ReaderSelectionBar';
import { ReaderSettingsPopover } from '../src/components/reader/ReaderSettingsPopover';
import { useOnlineStatus } from '../src/hooks/useOnlineStatus';
import { type I18nKey, translate } from '../src/i18n';
import {
  consumePendingCompanionPrompt,
  DEFAULT_READER_PREFS,
  loadReaderPrefs,
  READER_THEME_TOKENS,
  saveReaderPrefs,
  setPendingCompanionPrompt,
} from '../src/reader/readerPrefs';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const t = (key: I18nKey, params?: Record<string, string | number>) =>
  translate('zh', key, params);

const OnlineStatusProbe: React.FC = () => {
  const online = useOnlineStatus();
  return <div data-testid="online-probe">{online ? 'online' : 'offline'}</div>;
};

let container: HTMLDivElement;
let root: Root;

function findButtonByText(rootEl: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(rootEl.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(text)
  );
}

describe('Reader Pro & Offline Integration', () => {
  beforeEach(() => {
    localStorage.clear();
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

  it('toggles paged & two-page spread settings via ReaderSettingsPopover and persists prefs', async () => {
    const onUpdate = vi.fn();
    const onClose = vi.fn();

    await act(async () => {
      root.render(
        <ReaderSettingsPopover
          prefs={{ ...DEFAULT_READER_PREFS, viewMode: 'paged', twoPageSpread: false }}
          tokens={READER_THEME_TOKENS.sepia}
          onUpdatePrefs={onUpdate}
          onClose={onClose}
          t={t}
        />
      );
    });

    const twoPageBtn = findButtonByText(container, '双页对开');
    expect(twoPageBtn).toBeTruthy();
    await act(async () => {
      twoPageBtn!.click();
    });
    expect(onUpdate).toHaveBeenCalledWith({ twoPageSpread: true });

    const incBtn = container.querySelector(
      `button[aria-label="${t('reader.increaseFontSize')}"]`
    ) as HTMLButtonElement | null;
    expect(incBtn).toBeTruthy();
    await act(async () => {
      incBtn!.click();
    });
    expect(onUpdate).toHaveBeenCalledWith({ fontSize: 19 });

    saveReaderPrefs({ ...DEFAULT_READER_PREFS, viewMode: 'paged', twoPageSpread: true });
    expect(loadReaderPrefs().twoPageSpread).toBe(true);
  });

  it('switches ambient soundscape presets and exposes volume slider in AmbientSoundPopover', async () => {
    const onSelectPreset = vi.fn();
    const onChangeVolume = vi.fn();

    await act(async () => {
      root.render(
        <AmbientSoundPopover
          preset="off"
          volume={0.25}
          tokens={READER_THEME_TOKENS.paper}
          onSelectPreset={onSelectPreset}
          onChangeVolume={onChangeVolume}
          onClose={vi.fn()}
          t={t}
        />
      );
    });

    expect(container.querySelector('input[type="range"]')).toBeNull();
    const rainBtn = findButtonByText(container, '细雨');
    expect(rainBtn).toBeTruthy();
    await act(async () => {
      rainBtn!.click();
    });
    expect(onSelectPreset).toHaveBeenCalledWith('rain');

    await act(async () => {
      root.render(
        <AmbientSoundPopover
          preset="rain"
          volume={0.4}
          tokens={READER_THEME_TOKENS.paper}
          onSelectPreset={onSelectPreset}
          onChangeVolume={onChangeVolume}
          onClose={vi.fn()}
          t={t}
        />
      );
    });

    const slider = container.querySelector('input[type="range"]') as HTMLInputElement | null;
    expect(slider).toBeTruthy();
    expect(slider!.value).toBe('40');
  });

  it('fires Ask AI, Quote Card, and Copy actions from ReaderSelectionBar', async () => {
    const onAskAi = vi.fn();
    const onQuoteCard = vi.fn();
    const onCopy = vi.fn();

    await act(async () => {
      root.render(
        <ReaderSelectionBar
          selection={null}
          tokens={READER_THEME_TOKENS.night}
          onAskAi={onAskAi}
          onQuoteCard={onQuoteCard}
          onCopy={onCopy}
          t={t}
        />
      );
    });
    expect(container.firstChild).toBeNull();

    await act(async () => {
      root.render(
        <ReaderSelectionBar
          selection={{ text: '子曰：学而时习之，不亦说乎。', x: 240, y: 180 }}
          tokens={READER_THEME_TOKENS.night}
          onAskAi={onAskAi}
          onQuoteCard={onQuoteCard}
          onCopy={onCopy}
          t={t}
        />
      );
    });

    await act(async () => {
      findButtonByText(container, '问 AI')!.click();
      findButtonByText(container, '金句卡')!.click();
      findButtonByText(container, '复制')!.click();
    });

    expect(onAskAi).toHaveBeenCalledWith('子曰：学而时习之，不亦说乎。');
    expect(onQuoteCard).toHaveBeenCalledWith('子曰：学而时习之，不亦说乎。');
    expect(onCopy).toHaveBeenCalledWith('子曰：学而时习之，不亦说乎。');
  });

  it('hands off a one-shot pending prompt to CompanionView cleanly', () => {
    setPendingCompanionPrompt({
      bookId: 'book-1',
      chapterIndex: 2,
      prompt: '请解读这段话',
    });
    expect(consumePendingCompanionPrompt()).toEqual({
      bookId: 'book-1',
      chapterIndex: 2,
      prompt: '请解读这段话',
    });
    expect(consumePendingCompanionPrompt()).toBeNull();
  });

  it('reactively updates online/offline status on browser network events', async () => {
    await act(async () => {
      root.render(<OnlineStatusProbe />);
    });
    expect(container.querySelector('[data-testid="online-probe"]')?.textContent).toBe('online');

    await act(async () => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(container.querySelector('[data-testid="online-probe"]')?.textContent).toBe('offline');

    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(container.querySelector('[data-testid="online-probe"]')?.textContent).toBe('online');
  });
});
