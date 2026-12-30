import type { Book, PlaybackMode, PlayerSettings } from '../types/book';

const BOOK_SPEEDS_STORAGE_KEY = 'echoshelf_book_speeds_v1';

/** Default progressive speed ramp cadence: +0.1x every 10 minutes up to 2.5x. */
export const AUTO_RAMP_INTERVAL_SEC = 600;
export const AUTO_RAMP_STEP = 0.1;
export const AUTO_RAMP_MAX_RATE = 2.5;

export interface BookSpeedOverride {
  playbackRate?: number;
  ttsRate?: number;
}

export interface EffectiveBookRates {
  playbackRate: number;
  ttsRate: number;
  hasCustomAudioRate: boolean;
  hasCustomTtsRate: boolean;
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

export function clearBookSavedSpeed(bookId: string, target: 'audio' | 'tts' | 'both' = 'both'): void {
  if (!bookId) return;
  try {
    const map = loadBookSpeedMap();
    const prev = map[bookId];
    if (!prev) return;
    if (target === 'both') {
      delete map[bookId];
    } else {
      const next: BookSpeedOverride = { ...prev };
      if (target === 'audio') delete next.playbackRate;
      if (target === 'tts') delete next.ttsRate;
      if (next.playbackRate === undefined && next.ttsRate === undefined) {
        delete map[bookId];
      } else {
        map[bookId] = next;
      }
    }
    localStorage.setItem(BOOK_SPEEDS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Resolves the effective audio & TTS playback rates for a book:
 * 1. Explicit fields stored on `Book` (`book.playbackRate` / `book.ttsRate`)
 * 2. Legacy/sidecar per-book speed map (`getBookSavedSpeed(book.id)`)
 * 3. Global fallback (`settings.playbackRate` / `settings.ttsRate`)
 */
export function resolveEffectiveBookRates(
  book: Pick<Book, 'id' | 'playbackRate' | 'ttsRate'> | null | undefined,
  settings: Pick<PlayerSettings, 'playbackRate' | 'ttsRate'>,
  savedOverride?: BookSpeedOverride | null
): EffectiveBookRates {
  const fallbackAudio = clampAudioPlaybackRate(settings.playbackRate);
  const fallbackTts = clampTtsRate(settings.ttsRate);
  if (!book) {
    return {
      playbackRate: fallbackAudio,
      ttsRate: fallbackTts,
      hasCustomAudioRate: false,
      hasCustomTtsRate: false,
    };
  }
  const sidecar = savedOverride !== undefined ? savedOverride : getBookSavedSpeed(book.id);
  const rawAudio =
    typeof book.playbackRate === 'number' && Number.isFinite(book.playbackRate)
      ? book.playbackRate
      : sidecar?.playbackRate;
  const rawTts =
    typeof book.ttsRate === 'number' && Number.isFinite(book.ttsRate)
      ? book.ttsRate
      : sidecar?.ttsRate;
  return {
    playbackRate: rawAudio !== undefined ? clampAudioPlaybackRate(rawAudio) : fallbackAudio,
    ttsRate: rawTts !== undefined ? clampTtsRate(rawTts) : fallbackTts,
    hasCustomAudioRate: rawAudio !== undefined,
    hasCustomTtsRate: rawTts !== undefined,
  };
}

/**
 * Applies a temporary progressive ramp delta on top of a book's base speed without exceeding maxRate
 * (unless the user explicitly chose a baseRate already higher than maxRate, which is preserved).
 */
export function applyAutoRampBonus(
  baseRate: number,
  rampBonus: number,
  mode: PlaybackMode = 'audio',
  maxRate = AUTO_RAMP_MAX_RATE
): number {
  const clampFn = mode === 'audio' ? clampAudioPlaybackRate : clampTtsRate;
  const base = clampFn(baseRate);
  if (!Number.isFinite(rampBonus) || rampBonus <= 0) return base;
  if (base >= maxRate) return base;
  return clampFn(Math.min(maxRate, Math.round((base + rampBonus) * 100) / 100));
}

/**
 * Computes the next progressive auto-ramp step (+0.1x up to 2.5x).
 */
export function computeNextAutoRampStep(
  currentEffectiveRate: number,
  step = AUTO_RAMP_STEP,
  maxRate = AUTO_RAMP_MAX_RATE
): { stepped: boolean; nextRate: number; delta: number } {
  const cur = Number.isFinite(currentEffectiveRate) ? Math.round(currentEffectiveRate * 100) / 100 : 1;
  if (cur >= maxRate - 1e-6) {
    return { stepped: false, nextRate: cur, delta: 0 };
  }
  const nextRate = Math.min(maxRate, Math.round((cur + step) * 100) / 100);
  const delta = Math.round((nextRate - cur) * 100) / 100;
  return {
    stepped: delta > 0,
    nextRate,
    delta,
  };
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
