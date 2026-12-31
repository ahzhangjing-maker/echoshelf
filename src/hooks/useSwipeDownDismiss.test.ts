// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeDampedDragOffset, useSwipeDownDismiss } from './useSwipeDownDismiss';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface SwipeDownHarnessProps {
  enabled: boolean;
  onDismiss: () => void;
  onResult: (res: ReturnType<typeof useSwipeDownDismiss>) => void;
}

const SwipeDownHarness: React.FC<SwipeDownHarnessProps> = ({ enabled, onDismiss, onResult }) => {
  const res = useSwipeDownDismiss({ enabled, thresholdPx: 70, onDismiss });
  onResult(res);
  return React.createElement('div', {
    ...res.handlers,
    style: res.dragStyle,
    'data-offset': res.dragOffsetY,
  });
};

describe('computeDampedDragOffset', () => {
  it('returns 0 for upward or non-finite deltas', () => {
    expect(computeDampedDragOffset(0)).toBe(0);
    expect(computeDampedDragOffset(-40)).toBe(0);
    expect(computeDampedDragOffset(Number.NaN)).toBe(0);
  });

  it('applies monotonic rubber-band damping bounded by maxOffset', () => {
    const a = computeDampedDragOffset(40);
    const b = computeDampedDragOffset(120);
    const c = computeDampedDragOffset(500);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    expect(c).toBeLessThanOrEqual(220);
  });
});

describe('useSwipeDownDismiss hook', () => {
  let container: HTMLDivElement | null = null;
  let root: ReturnType<typeof createRoot> | null = null;

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    container?.remove();
    container = null;
  });

  it('tracks damped downward drag, dismisses past threshold, and resets on cancel or short drag', () => {
    const onDismiss = vi.fn();
    let latest!: ReturnType<typeof useSwipeDownDismiss>;
    const setLatest = (r: ReturnType<typeof useSwipeDownDismiss>) => {
      latest = r;
    };

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() =>
      root?.render(
        React.createElement(SwipeDownHarness, {
          enabled: true,
          onDismiss,
          onResult: setLatest,
        })
      )
    );

    act(() => {
      latest.handlers.onTouchStart({
        touches: [{ clientY: 100 }],
      } as unknown as React.TouchEvent<HTMLDivElement>);
    });
    act(() => {
      latest.handlers.onTouchMove({
        touches: [{ clientY: 140 }],
      } as unknown as React.TouchEvent<HTMLDivElement>);
    });
    expect(latest.dragOffsetY).toBeGreaterThan(0);
    expect(latest.dragStyle.transform).toContain('translate3d');

    act(() => {
      latest.handlers.onTouchEnd({
        changedTouches: [{ clientY: 140 }],
      } as unknown as React.TouchEvent<HTMLDivElement>);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    expect(latest.dragOffsetY).toBe(0);

    act(() => {
      latest.handlers.onTouchStart({
        touches: [{ clientY: 100 }],
      } as unknown as React.TouchEvent<HTMLDivElement>);
    });
    act(() => {
      latest.handlers.onTouchEnd({
        changedTouches: [{ clientY: 210 }],
      } as unknown as React.TouchEvent<HTMLDivElement>);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);

    act(() => {
      latest.handlers.onTouchStart({
        touches: [{ clientY: 100 }],
      } as unknown as React.TouchEvent<HTMLDivElement>);
      latest.handlers.onTouchCancel();
    });
    expect(latest.dragging).toBe(false);

    act(() =>
      root?.render(
        React.createElement(SwipeDownHarness, {
          enabled: false,
          onDismiss,
          onResult: setLatest,
        })
      )
    );
    act(() => {
      latest.handlers.onTouchStart({
        touches: [{ clientY: 100 }],
      } as unknown as React.TouchEvent<HTMLDivElement>);
      latest.handlers.onTouchMove({
        touches: [{ clientY: 240 }],
      } as unknown as React.TouchEvent<HTMLDivElement>);
      latest.handlers.onTouchEnd({
        changedTouches: [{ clientY: 240 }],
      } as unknown as React.TouchEvent<HTMLDivElement>);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
