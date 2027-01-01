// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __resetHapticsForTests,
  isHapticsEnabled,
  setHapticsEnabled,
  triggerHaptic,
  warmupHaptics,
  type CapacitorHapticsLike,
} from './haptics';

type CapWindow = Window & {
  Capacitor?: { isNativePlatform?: () => boolean };
};

describe('haptics utility', () => {
  const originalVibrate = navigator.vibrate;

  beforeEach(() => {
    localStorage.clear();
    __resetHapticsForTests(undefined);
    delete (window as CapWindow).Capacitor;
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    __resetHapticsForTests(undefined);
    delete (window as CapWindow).Capacitor;
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      writable: true,
      value: originalVibrate,
    });
    vi.restoreAllMocks();
  });

  it('respects persisted enabled toggle', () => {
    expect(isHapticsEnabled()).toBe(true);
    setHapticsEnabled(false);
    expect(isHapticsEnabled()).toBe(false);
    triggerHaptic('medium');
    expect(navigator.vibrate).not.toHaveBeenCalled();

    setHapticsEnabled(true);
    expect(isHapticsEnabled()).toBe(true);
    triggerHaptic('medium');
    expect(navigator.vibrate).toHaveBeenCalledWith(16);
  });

  it('throttles rapid selection haptics within 25ms window', () => {
    let now = 1_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);

    triggerHaptic('selection');
    expect(navigator.vibrate).toHaveBeenCalledTimes(1);

    now += 10;
    triggerHaptic('selection');
    expect(navigator.vibrate).toHaveBeenCalledTimes(1);

    now += 20;
    triggerHaptic('selection');
    expect(navigator.vibrate).toHaveBeenCalledTimes(2);
  });

  it('uses native Capacitor plugin when preloaded and falls back to navigator.vibrate on failure', async () => {
    (window as CapWindow).Capacitor = { isNativePlatform: () => true };

    const mockPlugin: CapacitorHapticsLike = {
      impact: vi.fn().mockRejectedValueOnce(new Error('bridge unavailable')),
      notification: vi.fn().mockResolvedValue(undefined),
      selectionChanged: vi.fn().mockResolvedValue(undefined),
    };
    __resetHapticsForTests(mockPlugin);

    // Preloaded warmup resolves true immediately
    await expect(warmupHaptics()).resolves.toBe(true);

    // Failed native impact should gracefully fall back to navigator.vibrate
    triggerHaptic('medium');
    await Promise.resolve();
    await Promise.resolve();
    expect(mockPlugin.impact).toHaveBeenCalledWith({ style: 'MEDIUM' });
    expect(navigator.vibrate).toHaveBeenCalledWith(16);

    // Successful notification should not trigger web vibrate again
    (navigator.vibrate as ReturnType<typeof vi.fn>).mockClear();
    triggerHaptic('success');
    await Promise.resolve();
    expect(mockPlugin.notification).toHaveBeenCalledWith({ type: 'SUCCESS' });
    expect(navigator.vibrate).not.toHaveBeenCalled();
  });

  it('falls back to navigator.vibrate when Capacitor native bridge has no haptics plugin', () => {
    (window as CapWindow).Capacitor = { isNativePlatform: () => true };
    __resetHapticsForTests(null);

    triggerHaptic('warning');
    expect(navigator.vibrate).toHaveBeenCalledWith([16, 40, 16]);
  });

  it('warmupHaptics resolves false on non-Capacitor web runtimes', async () => {
    await expect(warmupHaptics()).resolves.toBe(false);
  });
});
