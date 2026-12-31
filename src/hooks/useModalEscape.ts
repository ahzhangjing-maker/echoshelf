import { useLayoutEffect, useRef } from 'react';

/**
 * Closes a modal when the user presses Escape.
 * Uses useLayoutEffect so the listener is attached synchronously on DOM commit,
 * preventing race windows right after a dialog becomes visible.
 * Keeps `onClose` in a ref so callers don't need to memoize it to avoid re-subscribing.
 */
export function useModalEscape(active: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [active]);
}
