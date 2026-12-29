import { createContext, useContext } from 'react';

/**
 * High-frequency music playback progress slice (currentTime / duration / sleep countdown).
 * Isolated from MusicPlayerContext so 4-10Hz audio timeupdate ticks never re-render
 * unrelated consumers such as AppShell or CommandPaletteModal.
 */
export interface MusicProgressValue {
  currentTime: number;
  duration: number;
  sleepRemainingSec: number | null;
}

export const MusicProgressContext = createContext<MusicProgressValue>({
  currentTime: 0,
  duration: 0,
  sleepRemainingSec: null,
});

export function useMusicProgress(): MusicProgressValue {
  return useContext(MusicProgressContext);
}
