import type { NativeTrayAction } from '../utils/desktopBridge';
import { showDesktopMainWindow, syncDesktopMediaHotkeys } from '../utils/desktopBridge';

export type MediaChannelKind = 'book' | 'music';

export interface MediaChannelHandlers {
  togglePlay: () => void;
  play: () => void;
  pause: () => void;
  prev: () => void;
  next: () => void;
  skipBack?: () => void;
  skipForward?: () => void;
  seekTo?: (seconds: number) => void;
}

interface ChannelSlot {
  hasItem: boolean;
  isPlaying: boolean;
  lastPlayedAt: number;
  handlers: MediaChannelHandlers | null;
}

const slots: Record<MediaChannelKind, ChannelSlot> = {
  book: { hasItem: false, isPlaying: false, lastPlayedAt: 0, handlers: null },
  music: { hasItem: false, isPlaying: false, lastPlayedAt: 0, handlers: null },
};

let lastSyncedHotkeyActive: boolean | null = null;

function syncCombinedMediaHotkeys(): void {
  const anyPlaying = slots.book.isPlaying || slots.music.isPlaying;
  if (lastSyncedHotkeyActive === anyPlaying) return;
  lastSyncedHotkeyActive = anyPlaying;
  void syncDesktopMediaHotkeys(anyPlaying);
}

/**
 * Registers or updates a media channel's playback state and action handlers.
 */
export function updateMediaChannelState(
  channel: MediaChannelKind,
  patch: {
    hasItem?: boolean;
    isPlaying?: boolean;
    lastPlayedAt?: number;
    handlers?: MediaChannelHandlers | null;
  }
): void {
  const slot = slots[channel];
  const prevPlaying = slot.isPlaying;
  if (patch.hasItem !== undefined) slot.hasItem = patch.hasItem;
  if (patch.isPlaying !== undefined) {
    slot.isPlaying = patch.isPlaying;
    if (patch.isPlaying && !prevPlaying) {
      slot.lastPlayedAt = Math.max(slot.lastPlayedAt, Date.now());
    }
  }
  if (patch.lastPlayedAt !== undefined && patch.lastPlayedAt > slot.lastPlayedAt) {
    slot.lastPlayedAt = patch.lastPlayedAt;
  }
  if (patch.handlers !== undefined) slot.handlers = patch.handlers;
  syncCombinedMediaHotkeys();
}

export function resetMediaChannelsForTest(): void {
  slots.book = { hasItem: false, isPlaying: false, lastPlayedAt: 0, handlers: null };
  slots.music = { hasItem: false, isPlaying: false, lastPlayedAt: 0, handlers: null };
  lastSyncedHotkeyActive = null;
}

/**
 * Determines which media channel (book/podcast vs music) currently holds audio focus:
 * 1. Whichever channel is actively playing wins.
 * 2. If both are paused, whichever played most recently (`lastPlayedAt`) wins.
 * 3. Falls back to whichever channel has a loaded item (`book` preferred on tie).
 */
export function resolveActiveMediaChannel(): MediaChannelKind {
  const { book, music } = slots;
  if (music.isPlaying && !book.isPlaying) return 'music';
  if (book.isPlaying && !music.isPlaying) return 'book';
  if (music.lastPlayedAt > book.lastPlayedAt && music.hasItem) return 'music';
  if (book.lastPlayedAt > music.lastPlayedAt && book.hasItem) return 'book';
  if (music.hasItem && !book.hasItem) return 'music';
  return 'book';
}

/**
 * Routes a system tray / global media hotkey / Space action to the currently active media channel.
 */
export function dispatchActiveMediaAction(
  action: NativeTrayAction,
  position?: number
): boolean {
  if (action === 'show-main') {
    void showDesktopMainWindow();
    return true;
  }
  const channel = resolveActiveMediaChannel();
  const h = slots[channel].handlers ?? slots.book.handlers ?? slots.music.handlers;
  if (!h) return false;

  if (action === 'toggle-play') {
    h.togglePlay();
    return true;
  }
  if (action === 'play') {
    h.play();
    return true;
  }
  if (action === 'pause' || action === 'stop') {
    h.pause();
    return true;
  }
  if (action === 'prev-chapter') {
    h.prev();
    return true;
  }
  if (action === 'next-chapter') {
    h.next();
    return true;
  }
  if (action === 'skip-back') {
    if (h.skipBack) {
      h.skipBack();
      return true;
    }
    return false;
  }
  if (action === 'skip-forward') {
    if (h.skipForward) {
      h.skipForward();
      return true;
    }
    return false;
  }
  if (action === 'seek-to' && typeof position === 'number' && Number.isFinite(position)) {
    if (h.seekTo) {
      h.seekTo(Math.max(0, position));
      return true;
    }
    return false;
  }
  return false;
}
