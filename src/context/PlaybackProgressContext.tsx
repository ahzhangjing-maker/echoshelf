import { createContext, useContext } from 'react';

export interface PlaybackProgressValue {
  currentTime: number;
  duration: number;
  currentSentenceIndex: number;
  sleepRemainingSec: number | null;
}

export const PlaybackProgressContext = createContext<PlaybackProgressValue>({
  currentTime: 0,
  duration: 0,
  currentSentenceIndex: 0,
  sleepRemainingSec: null,
});

/**
 * Subscribe specifically to high-frequency playback ticks (currentTime, duration, sentence index, sleep countdown).
 * Keeping this separate from EchoShelfContext prevents bookshelf, sidebar, and other views from re-rendering every 250ms while audio plays.
 */
export function usePlaybackProgress(): PlaybackProgressValue {
  return useContext(PlaybackProgressContext);
}

export const PlaybackSentenceContext = createContext<number>(0);

/**
 * Subscribe only to the active TTS sentence index (primitive number).
 * Consumers stay completely isolated from 4-10Hz audio currentTime ticks and 1Hz sleep countdowns.
 */
export function usePlaybackSentenceIndex(): number {
  return useContext(PlaybackSentenceContext);
}
