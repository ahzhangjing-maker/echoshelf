import { createContext, useContext } from 'react';
import type { ToastItem } from '../types/book';

export interface ToastStateValue {
  toasts: ToastItem[];
  dismissToast: (id: string) => void;
}

export const ToastStateContext = createContext<ToastStateValue>({
  toasts: [],
  dismissToast: () => {},
});

/** Subscribe only to toast state so unrelated library/player consumers skip re-renders. */
export function useToastState(): ToastStateValue {
  return useContext(ToastStateContext);
}
