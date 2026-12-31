import type React from 'react';
import { useLayoutEffect, useState } from 'react';

export interface SharedExpandRect {
  left: number;
  top: number;
  width: number;
  height: number;
  capturedAt: number;
}

let pendingOriginRect: SharedExpandRect | null = null;
const MAX_ORIGIN_AGE_MS = 600;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function captureSharedExpandOrigin(el: HTMLElement | null | undefined): void {
  if (!el || typeof el.getBoundingClientRect !== 'function') return;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return;
  pendingOriginRect = {
    left: r.left,
    top: r.top,
    width: r.width,
    height: r.height,
    capturedAt: Date.now(),
  };
}

export function consumeSharedExpandOrigin(): SharedExpandRect | null {
  const rect = pendingOriginRect;
  pendingOriginRect = null;
  if (!rect) return null;
  if (Date.now() - rect.capturedAt > MAX_ORIGIN_AGE_MS) return null;
  return rect;
}

/**
 * Lightweight FLIP-inspired shared-element expand entrance from the MiniPlayer
 * into a full-screen player sheet. Respects prefers-reduced-motion and only animates
 * GPU-composited transform + opacity.
 */
export function useSharedExpandStyle(active: boolean): React.CSSProperties {
  const [style, setStyle] = useState<React.CSSProperties>({});

  useLayoutEffect(() => {
    if (!active || prefersReducedMotion() || typeof window === 'undefined') {
      setStyle({});
      return;
    }

    const origin = consumeSharedExpandOrigin();
    const vw = window.innerWidth || 390;
    const vh = window.innerHeight || 844;

    const initialTransform = origin
      ? `translate3d(${Math.round(origin.left + origin.width / 2 - vw / 2)}px, ${Math.round(
          origin.top + origin.height / 2 - vh / 2
        )}px, 0) scale(${Math.max(0.86, Math.min(0.96, origin.width / vw))})`
      : 'translate3d(0, 28px, 0) scale(0.97)';

    setStyle({
      transform: initialTransform,
      opacity: 0.72,
      transition: 'none',
    });

    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setStyle({
          transform: 'translate3d(0, 0, 0) scale(1)',
          opacity: 1,
          transition:
            'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease-out',
        });
      });
    });

    const clearTimer = window.setTimeout(() => {
      setStyle({});
    }, 380);

    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      window.clearTimeout(clearTimer);
    };
  }, [active]);

  return style;
}
