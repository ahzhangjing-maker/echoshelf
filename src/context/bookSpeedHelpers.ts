const BOOK_SPEEDS_STORAGE_KEY = 'echoshelf_book_speeds_v1';

export interface BookSpeedOverride {
  playbackRate?: number;
  ttsRate?: number;
}

export function clampAudioPlaybackRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  return Math.max(0.5, Math.min(3.0, Math.round(rate * 100) / 100));
}

export function clampTtsRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  return Math.max(0.5, Math.min(2.5, Math.round(rate * 100) / 100));
}

export function loadBookSpeedMap(): Record<string, BookSpeedOverride> {
  try {
    const raw = localStorage.getItem(BOOK_SPEEDS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, BookSpeedOverride> = {};
    for (const [bookId, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const next: BookSpeedOverride = {};
      if (typeof rec.playbackRate === 'number' && Number.isFinite(rec.playbackRate)) {
        next.playbackRate = clampAudioPlaybackRate(rec.playbackRate);
      }
      if (typeof rec.ttsRate === 'number' && Number.isFinite(rec.ttsRate)) {
        next.ttsRate = clampTtsRate(rec.ttsRate);
      }
      if (next.playbackRate !== undefined || next.ttsRate !== undefined) {
        clean[bookId] = next;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function getBookSavedSpeed(bookId: string): BookSpeedOverride | null {
  if (!bookId) return null;
  const map = loadBookSpeedMap();
  return map[bookId] ?? null;
}

export function saveBookSpeed(bookId: string, partial: BookSpeedOverride): void {
  if (!bookId) return;
  if (partial.playbackRate === undefined && partial.ttsRate === undefined) return;
  try {
    const map = loadBookSpeedMap();
    const prev = map[bookId] ?? {};
    const next: BookSpeedOverride = { ...prev };
    if (partial.playbackRate !== undefined) {
      next.playbackRate = clampAudioPlaybackRate(partial.playbackRate);
    }
    if (partial.ttsRate !== undefined) {
      next.ttsRate = clampTtsRate(partial.ttsRate);
    }
    map[bookId] = next;
    localStorage.setItem(BOOK_SPEEDS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function restoreBookSpeedMap(
  incoming: Record<string, BookSpeedOverride> | undefined,
  strategy: 'merge' | 'replace'
): void {
  if (!incoming || typeof incoming !== 'object') return;
  try {
    const cleanIncoming: Record<string, BookSpeedOverride> = {};
    for (const [bookId, entry] of Object.entries(incoming)) {
      if (!entry || typeof entry !== 'object') continue;
      const next: BookSpeedOverride = {};
      if (typeof entry.playbackRate === 'number' && Number.isFinite(entry.playbackRate)) {
        next.playbackRate = clampAudioPlaybackRate(entry.playbackRate);
      }
      if (typeof entry.ttsRate === 'number' && Number.isFinite(entry.ttsRate)) {
        next.ttsRate = clampTtsRate(entry.ttsRate);
      }
      if (next.playbackRate !== undefined || next.ttsRate !== undefined) {
        cleanIncoming[bookId] = next;
      }
    }
    const merged =
      strategy === 'replace'
        ? cleanIncoming
        : { ...loadBookSpeedMap(), ...cleanIncoming };
    localStorage.setItem(BOOK_SPEEDS_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors
  }
}
