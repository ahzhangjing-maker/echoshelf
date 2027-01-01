import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  isNativePlatform: vi.fn(),
  getPlatform: vi.fn(),
  updateNotification: vi.fn(),
  stopNotification: vi.fn(),
  mediaAddListener: vi.fn(),
  ttsAddListener: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: mocks.isNativePlatform,
    getPlatform: mocks.getPlatform,
  },
  registerPlugin: () => ({
    updateNotification: mocks.updateNotification,
    stopNotification: mocks.stopNotification,
    addListener: mocks.mediaAddListener,
  }),
}));

vi.mock('./nativeTts', () => ({
  NativeTts: {
    addListener: mocks.ttsAddListener,
  },
}));

import {
  isAndroidMediaServiceAvailable,
  listenMobileMediaActions,
  stopAndroidMediaNotification,
  updateAndroidMediaNotification,
} from './androidMediaControl';

describe('androidMediaControl', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isNativePlatform.mockReturnValue(false);
    mocks.getPlatform.mockReturnValue('web');
  });

  it('no-ops safely on web platform', async () => {
    expect(isAndroidMediaServiceAvailable()).toBe(false);
    await updateAndroidMediaNotification({ title: 'T', subtitle: 'S', isPlaying: true });
    await stopAndroidMediaNotification();
    expect(mocks.updateNotification).not.toHaveBeenCalled();
    expect(mocks.stopNotification).not.toHaveBeenCalled();

    const unsub = await listenMobileMediaActions(vi.fn());
    expect(typeof unsub).toBe('function');
    unsub();
  });

  it('updates notifications and subscribes to MediaControl on Android', async () => {
    mocks.isNativePlatform.mockReturnValue(true);
    mocks.getPlatform.mockReturnValue('android');
    const remove = vi.fn();
    mocks.mediaAddListener.mockImplementation(async (_ev: string, cb: (d: { action: string }) => void) => {
      cb({ action: 'toggle-play' });
      return { remove };
    });

    expect(isAndroidMediaServiceAvailable()).toBe(true);
    await updateAndroidMediaNotification({ title: 'Book', subtitle: 'Ch 1', isPlaying: true });
    expect(mocks.updateNotification).toHaveBeenCalledWith({
      title: 'Book',
      subtitle: 'Ch 1',
      isPlaying: true,
    });

    const handler = vi.fn();
    const unsub = await listenMobileMediaActions(handler);
    expect(handler).toHaveBeenCalledWith('toggle-play');
    unsub();
    expect(remove).toHaveBeenCalledOnce();
  });

  it('routes mediaAction listener to NativeTts on iOS', async () => {
    mocks.isNativePlatform.mockReturnValue(true);
    mocks.getPlatform.mockReturnValue('ios');
    const remove = vi.fn();
    mocks.ttsAddListener.mockImplementation(async (_ev: string, cb: (d: { action: string }) => void) => {
      cb({ action: 'next-chapter' });
      return { remove };
    });

    const handler = vi.fn();
    const unsub = await listenMobileMediaActions(handler);
    expect(mocks.ttsAddListener).toHaveBeenCalledOnce();
    expect(handler).toHaveBeenCalledWith('next-chapter');
    unsub();
    expect(remove).toHaveBeenCalledOnce();
  });

  it('forwards numeric seek-to position from iOS lock-screen scrub bar', async () => {
    mocks.isNativePlatform.mockReturnValue(true);
    mocks.getPlatform.mockReturnValue('ios');
    const remove = vi.fn();
    mocks.ttsAddListener.mockImplementation(
      async (_ev: string, cb: (d: { action: string; position?: number }) => void) => {
        cb({ action: 'seek-to', position: 42.5 });
        return { remove };
      }
    );

    const handler = vi.fn();
    const unsub = await listenMobileMediaActions(handler);
    expect(handler).toHaveBeenCalledWith('seek-to', 42.5);
    unsub();
  });
});
