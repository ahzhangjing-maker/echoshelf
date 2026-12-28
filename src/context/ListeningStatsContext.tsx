import { createContext, useContext } from 'react';
import type { DailyListeningStat, ListeningHistoryEntry } from '../types/book';

export interface ListeningStatsValue {
  dailyStats: DailyListeningStat[];
  history: ListeningHistoryEntry[];
}

export const ListeningStatsContext = createContext<ListeningStatsValue>({
  dailyStats: [],
  history: [],
});

/**
 * Subscribe only to listening stats / history (updated every 5s during playback).
 * Keeping it separate from EchoShelfContext prevents bookshelf and settings
 * consumers from re-rendering on every listening-duration tick.
 */
export function useListeningStats(): ListeningStatsValue {
  return useContext(ListeningStatsContext);
}
