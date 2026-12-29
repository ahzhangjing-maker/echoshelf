import { type MutableRefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { ToastItem, ToastLevel } from '../types/book';
import { generateId } from '../utils/format';

export function useToastCenter() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastTimersInitRef = useRef<Map<string, number> | null>(null);
  if (!toastTimersInitRef.current) {
    toastTimersInitRef.current = new Map();
  }
  const toastTimersRef = toastTimersInitRef as MutableRefObject<Map<string, number>>;

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, level: ToastLevel = 'info') => {
      const id = generateId('toast');
      const item: ToastItem = { id, message, level, createdAt: Date.now() };
      setToasts((prev) => [...prev.slice(-3), item]);
      const durationMs = level === 'error' ? 4600 : 3400;
      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
      toastTimersRef.current.set(id, timer);
    },
    []
  );

  // Clean up pending toast timers on unmount
  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((t) => {
        window.clearTimeout(t);
      });
      timers.clear();
    };
  }, []);

  return { toasts, showToast, dismissToast };
}

export type ToastCenter = ReturnType<typeof useToastCenter>;
