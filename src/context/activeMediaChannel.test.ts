import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  dispatchActiveMediaAction,
  resetMediaChannelsForTest,
  resolveActiveMediaChannel,
  updateMediaChannelState,
} from './activeMediaChannel';

const { syncHotkeysMock, showMainMock } = vi.hoisted(() => ({
  syncHotkeysMock: vi.fn(),
  showMainMock: vi.fn(),
}));

vi.mock('../utils/desktopBridge', () => ({
  syncDesktopMediaHotkeys: syncHotkeysMock,
  showDesktopMainWindow: showMainMock,
}));

function makeHandlers() {
  return {
    togglePlay: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    prev: vi.fn(),
    next: vi.fn(),
    skipBack: vi.fn(),
    skipForward: vi.fn(),
  };
}

beforeEach(() => {
  resetMediaChannelsForTest();
  syncHotkeysMock.mockReset();
  showMainMock.mockReset();
});

describe('activeMediaChannel (R3 P0)', () => {
  it('routes tray/media actions to music when music is playing and registers OS hotkeys', () => {
    const bookH = makeHandlers();
    const musicH = makeHandlers();

    updateMediaChannelState('book', { hasItem: true, isPlaying: false, handlers: bookH });
    updateMediaChannelState('music', { hasItem: true, isPlaying: true, handlers: musicH });

    expect(resolveActiveMediaChannel()).toBe('music');
    expect(syncHotkeysMock).toHaveBeenLastCalledWith(true);

    dispatchActiveMediaAction('toggle-play');
    dispatchActiveMediaAction('next-chapter');
    dispatchActiveMediaAction('prev-chapter');

    expect(musicH.togglePlay).toHaveBeenCalledTimes(1);
    expect(musicH.next).toHaveBeenCalledTimes(1);
    expect(musicH.prev).toHaveBeenCalledTimes(1);
    expect(bookH.togglePlay).not.toHaveBeenCalled();
  });

  it('picks the most recently played channel when both channels are paused', () => {
    const bookH = makeHandlers();
    const musicH = makeHandlers();

    updateMediaChannelState('book', {
      hasItem: true,
      isPlaying: false,
      lastPlayedAt: 1000,
      handlers: bookH,
    });
    updateMediaChannelState('music', {
      hasItem: true,
      isPlaying: false,
      lastPlayedAt: 2000,
      handlers: musicH,
    });

    expect(resolveActiveMediaChannel()).toBe('music');
    dispatchActiveMediaAction('toggle-play');
    expect(musicH.togglePlay).toHaveBeenCalledTimes(1);
    expect(bookH.togglePlay).not.toHaveBeenCalled();

    updateMediaChannelState('book', { lastPlayedAt: 3000 });
    expect(resolveActiveMediaChannel()).toBe('book');
    dispatchActiveMediaAction('toggle-play');
    expect(bookH.togglePlay).toHaveBeenCalledTimes(1);
  });

  it('unregisters OS media hotkeys only when both book and music stop playing', () => {
    updateMediaChannelState('book', { hasItem: true, isPlaying: true, handlers: makeHandlers() });
    expect(syncHotkeysMock).toHaveBeenLastCalledWith(true);

    updateMediaChannelState('music', { hasItem: true, isPlaying: true, handlers: makeHandlers() });
    updateMediaChannelState('book', { isPlaying: false });
    // Still playing music -> hotkeys remain active
    expect(syncHotkeysMock).toHaveBeenLastCalledWith(true);

    updateMediaChannelState('music', { isPlaying: false });
    expect(syncHotkeysMock).toHaveBeenLastCalledWith(false);
  });
});
