// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isHapticsEnabled, setHapticsEnabled, triggerHaptic } from './haptics';

describe('haptics', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('defaults to enabled and persists user toggle', () => {
    expect(isHapticsEnabled()).toBe(true);
    setHapticsEnabled(false);
    expect(isHapticsEnabled()).toBe(false);
    setHapticsEnabled(true);
    expect(isHapticsEnabled()).toBe(true);
  });

  it('uses navigator.vibrate on web when enabled and stays silent when disabled', () => {
    const vibrateMock = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', {
      value: vibrateMock,
      configurable: true,
    });

    triggerHaptic('selection');
    expect(vibrateMock).toHaveBeenCalledWith(6);

    triggerHaptic('success');
    expect(vibrateMock).toHaveBeenCalledWith([10, 35, 14]);

    vibrateMock.mockClear();
    setHapticsEnabled(false);
    triggerHaptic('medium');
    expect(vibrateMock).not.toHaveBeenCalled();
  });
});
