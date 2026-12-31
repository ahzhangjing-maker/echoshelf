// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { evaluateHorizontalSwipe, useHorizontalSwipeTrack } from './useHorizontalSwipeTrack';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface HorizontalSwipeHarnessProps {
  enabled: boolean;
  onPrev: () => void;
  onNext: () => void;
  onResult: (res: ReturnType<typeof useHorizontalSwipeTrack>) => void;
}

const HorizontalSwipeHarness: React.FC<HorizontalSwipeHarnessProps> = ({
  enabled,
  onPrev,
  onNext,
  onResult,
}) => {
  const res = useHorizontalSwipeTrack({ enabled, onPrev, onNext });
  onResult(res);
  return React.createElement('div', { ...res.handlers, style: res.swipeTransformStyle });
};

describe('evaluateHorizontalSwipe', () => {
  it('triggers next/prev when drag distance exceeds 28% width', () => {
    expect(evaluateHorizontalSwipe({ deltaX: -80, width: 240, durationMs: 300 })).toEqual({
      triggered: 'next',
    });
    expect(evaluateHorizontalSwipe({ deltaX: 85, width: 240, durationMs: 300 })).toEqual({
      triggered: 'prev',
    });
  });

  it('triggers on fast flick even with shorter distance', () => {
    expect(evaluateHorizontalSwipe({ deltaX: -48, width: 240, durationMs: 70 })).toEqual({
      triggered: 'next',
    });
  });

  it('snaps back when drag is below threshold and slow', () => {
    expect(evaluateHorizontalSwipe({ deltaX: -32, width: 240, durationMs: 400 })).toEqual({
      triggered: null,
    });
  });
});

describe('useHorizontalSwipeTrack hook', () => {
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

  it('handles horizontal swipe next/prev, suppresses click after drag, and ignores vertical drags', () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();
    let latest!: ReturnType<typeof useHorizontalSwipeTrack>;
    const setLatest = (r: ReturnType<typeof useHorizontalSwipeTrack>) => {
      latest = r;
    };

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() =>
      root?.render(
        React.createElement(HorizontalSwipeHarness, {
          enabled: true,
          onPrev,
          onNext,
          onResult: setLatest,
        })
      )
    );

    const makeEvt = (clientX: number, clientY: number, button = 0, pointerType = 'touch') =>
      ({
        clientX,
        clientY,
        button,
        pointerType,
        stopPropagation: vi.fn(),
        currentTarget: { getBoundingClientRect: () => ({ width: 240 }) },
      }) as unknown as React.PointerEvent<HTMLElement>;

    act(() => latest.handlers.onPointerDown(makeEvt(200, 100)));
    act(() => latest.handlers.onPointerMove(makeEvt(120, 104)));
    expect(latest.isDragging).toBe(true);
    expect(latest.directionHint).toBe('next');
    expect(latest.swipeTransformStyle.transform).toContain('translate3d');
    act(() => latest.handlers.onPointerUp(makeEvt(100, 104)));
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(latest.consumeSuppressClick()).toBe(true);
    expect(latest.consumeSuppressClick()).toBe(false);

    act(() => latest.handlers.onPointerDown(makeEvt(100, 100)));
    act(() => latest.handlers.onPointerMove(makeEvt(190, 102)));
    expect(latest.directionHint).toBe('prev');
    act(() => latest.handlers.onPointerUp(makeEvt(200, 102)));
    expect(onPrev).toHaveBeenCalledTimes(1);

    act(() => latest.handlers.onPointerDown(makeEvt(100, 100)));
    act(() => latest.handlers.onPointerMove(makeEvt(102, 160)));
    act(() => latest.handlers.onPointerUp(makeEvt(102, 180)));
    expect(onPrev).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);

    act(() => latest.handlers.onPointerDown(makeEvt(100, 100, 2, 'mouse')));
    act(() => latest.handlers.onPointerCancel());
    expect(latest.dragX).toBe(0);

    act(() =>
      root?.render(
        React.createElement(HorizontalSwipeHarness, {
          enabled: false,
          onPrev,
          onNext,
          onResult: setLatest,
        })
      )
    );
    act(() => {
      latest.handlers.onPointerDown(makeEvt(200, 100));
      latest.handlers.onPointerMove(makeEvt(80, 100));
      latest.handlers.onPointerUp(makeEvt(60, 100));
    });
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});
