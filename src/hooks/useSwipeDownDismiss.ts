import type React from 'react';
import { useCallback, useRef, useState } from 'react';
import { triggerHaptic } from '../utils/haptics';

export function computeDampedDragOffset(rawDeltaY: number, maxOffset = 220): number {
  if (!Number.isFinite(rawDeltaY) || rawDeltaY <= 0) return 0;
  // Smooth rubber-band damping so downward drags feel physical and controlled.
  return Math.round(maxOffset * (1 - Math.exp(-rawDeltaY / 180)));
}

export interface SwipeDownDismissOptions {
  enabled: boolean;
  thresholdPx?: number;
  onDismiss: () => void;
}

export function useSwipeDownDismiss({
  enabled,
  thresholdPx = 76,
  onDismiss,
}: SwipeDownDismissOptions) {
  const startYRef = useRef<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [dragging, setDragging] = useState(false);

  const onTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (!enabled) return;
      startYRef.current = e.touches[0]?.clientY ?? null;
      setDragging(true);
    },
    [enabled]
  );

  const onTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (!enabled || startYRef.current === null) return;
      const curY = e.touches[0]?.clientY ?? startYRef.current;
      const rawDelta = curY - startYRef.current;
      setDragOffsetY(computeDampedDragOffset(rawDelta));
    },
    [enabled]
  );

  const finishDrag = useCallback(
    (endY?: number) => {
      const startY = startYRef.current;
      startYRef.current = null;
      setDragging(false);
      setDragOffsetY(0);
      if (!enabled || startY === null || typeof endY !== 'number') return;
      if (endY - startY >= thresholdPx) {
        triggerHaptic('light');
        onDismiss();
      }
    },
    [enabled, onDismiss, thresholdPx]
  );

  const onTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      finishDrag(e.changedTouches[0]?.clientY);
    },
    [finishDrag]
  );

  const onTouchCancel = useCallback(() => {
    finishDrag(undefined);
  }, [finishDrag]);

  const dragStyle: React.CSSProperties =
    dragOffsetY > 0
      ? {
          transform: `translate3d(0, ${dragOffsetY}px, 0)`,
          opacity: Math.max(0.72, 1 - dragOffsetY / 520),
          transition: dragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
        }
      : {
          transition: dragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
        };

  return {
    dragOffsetY,
    dragging,
    dragStyle,
    handlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel,
    },
  };
}
