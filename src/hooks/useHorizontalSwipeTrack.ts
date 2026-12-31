import type React from 'react';
import { useCallback, useRef, useState } from 'react';
import { triggerHaptic } from '../utils/haptics';
import { prefersReducedMotion } from '../utils/sharedExpandRect';

export interface HorizontalSwipeDecision {
  triggered: 'prev' | 'next' | null;
}

export function evaluateHorizontalSwipe(params: {
  deltaX: number;
  width: number;
  durationMs: number;
}): HorizontalSwipeDecision {
  const { deltaX, width, durationMs } = params;
  const safeWidth = Math.max(160, width || 240);
  const absX = Math.abs(deltaX);
  const velocity = durationMs > 0 ? absX / durationMs : 0;
  const thresholdPx = Math.max(64, safeWidth * 0.28);

  if (absX >= thresholdPx || (absX >= 36 && velocity >= 0.45)) {
    return { triggered: deltaX < 0 ? 'next' : 'prev' };
  }
  return { triggered: null };
}

export interface HorizontalSwipeTrackOptions {
  enabled: boolean;
  onPrev: () => void;
  onNext: () => void;
}

/**
 * 1:1 pointer/touch horizontal drag gesture for artwork track/chapter switching.
 * Locks horizontal axis once movement exceeds 10px so vertical swipe-down dismiss
 * and simple tap-to-toggle-lyrics never conflict.
 */
export function useHorizontalSwipeTrack({
  enabled,
  onPrev,
  onNext,
}: HorizontalSwipeTrackOptions) {
  const startRef = useRef<{ x: number; y: number; time: number; width: number } | null>(null);
  const axisLockRef = useRef<'none' | 'x' | 'y'>('none');
  const suppressClickRef = useRef(false);

  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (!enabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      startRef.current = {
        x: e.clientX,
        y: e.clientY,
        time: Date.now(),
        width: rect.width || 240,
      };
      axisLockRef.current = 'none';
      suppressClickRef.current = false;
    },
    [enabled]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (!enabled || !startRef.current) return;
      const dx = e.clientX - startRef.current.x;
      const dy = e.clientY - startRef.current.y;

      if (axisLockRef.current === 'none') {
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          axisLockRef.current = 'x';
          suppressClickRef.current = true;
          setIsDragging(true);
        } else if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          axisLockRef.current = 'y';
          return;
        } else {
          return;
        }
      }

      if (axisLockRef.current === 'x') {
        e.stopPropagation();
        const maxDrag = Math.min(180, startRef.current.width * 0.85);
        const clamped = Math.max(-maxDrag, Math.min(maxDrag, dx));
        setDragX(clamped);
      }
    },
    [enabled]
  );

  const finishPointer = useCallback(
    (clientX?: number) => {
      const start = startRef.current;
      const locked = axisLockRef.current;
      startRef.current = null;
      axisLockRef.current = 'none';
      setIsDragging(false);
      setDragX(0);

      if (!enabled || locked !== 'x' || !start || typeof clientX !== 'number') return;
      const dx = clientX - start.x;
      const decision = evaluateHorizontalSwipe({
        deltaX: dx,
        width: start.width,
        durationMs: Math.max(1, Date.now() - start.time),
      });

      if (decision.triggered === 'next') {
        triggerHaptic('light');
        onNext();
      } else if (decision.triggered === 'prev') {
        triggerHaptic('light');
        onPrev();
      }
    },
    [enabled, onNext, onPrev]
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      finishPointer(e.clientX);
    },
    [finishPointer]
  );

  const onPointerCancel = useCallback(() => {
    finishPointer(undefined);
  }, [finishPointer]);

  const consumeSuppressClick = useCallback((): boolean => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return true;
    }
    return false;
  }, []);

  const reduced = prefersReducedMotion();
  const rotationDeg = reduced ? 0 : Math.max(-6, Math.min(6, dragX * 0.035));
  const opacity = reduced ? 1 : Math.max(0.72, 1 - Math.abs(dragX) / 360);
  const directionHint: 'prev' | 'next' | null =
    Math.abs(dragX) >= 24 ? (dragX < 0 ? 'next' : 'prev') : null;

  const swipeTransformStyle: React.CSSProperties =
    dragX !== 0
      ? {
          transform: `translate3d(${dragX}px, 0, 0) rotate(${rotationDeg}deg)`,
          opacity,
          transition: 'none',
        }
      : {
          transition: isDragging
            ? 'none'
            : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease-out',
        };

  return {
    dragX,
    isDragging,
    directionHint,
    swipeTransformStyle,
    consumeSuppressClick,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
    },
  };
}
