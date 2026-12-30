import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  isNativePlatform: vi.fn(),
  getPlatform: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: mocks.isNativePlatform,
    getPlatform: mocks.getPlatform,
  },
  registerPlugin: () => ({}),
}));

import { isAndroidNativeTtsAvailable, isMobileNativeTtsAvailable } from './nativeTts';

describe('nativeTts platform detection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns false on web and true on native Android/iOS', () => {
    mocks.isNativePlatform.mockReturnValue(false);
    mocks.getPlatform.mockReturnValue('web');
    expect(isMobileNativeTtsAvailable()).toBe(false);
    expect(isAndroidNativeTtsAvailable()).toBe(false);

    mocks.isNativePlatform.mockReturnValue(true);
    mocks.getPlatform.mockReturnValue('android');
    expect(isMobileNativeTtsAvailable()).toBe(true);
    expect(isAndroidNativeTtsAvailable()).toBe(true);

    mocks.getPlatform.mockReturnValue('ios');
    expect(isMobileNativeTtsAvailable()).toBe(true);
    expect(isAndroidNativeTtsAvailable()).toBe(true);
  });
});
