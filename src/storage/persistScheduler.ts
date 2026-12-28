/**
 * Coalesces high-frequency localStorage persistence calls.
 *
 * During playback the library updates progress every ~3s and listening stats every 5s.
 * Serializing the full books / stats JSON synchronously on every tick blocks the main
 * thread and throws away work when ticks arrive faster than a debounce window.
 *
 * `schedulePersist(key, write, delayMs)` keeps the FIRST deadline for a key (so bursts
 * of updates coalesce into a single write at most once per `delayMs`) and always writes
 * the LATEST snapshot (the writer closure is replaced on every call). Pending writes are
 * flushed synchronously when the page is hidden / unloaded so nothing is lost.
 */

type PersistWriter = () => void;

const DEFAULT_DELAY_MS = 800;
const pending = new Map<string, PersistWriter>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let flushListenersInstalled = false;

function flushKey(key: string): void {
  const timer = timers.get(key);
  if (timer !== undefined) {
    clearTimeout(timer);
    timers.delete(key);
  }
  const write = pending.get(key);
  pending.delete(key);
  if (!write) return;
  try {
    write();
  } catch {
    // The save* helpers already surface quota errors through onStorageWriteError.
  }
}

/** Queue `write` under `key`, coalescing further calls until the first deadline fires. */
export function schedulePersist(
  key: string,
  write: PersistWriter,
  delayMs: number = DEFAULT_DELAY_MS
): void {
  pending.set(key, write);
  if (timers.has(key)) return;
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key);
      flushKey(key);
    }, delayMs)
  );
  installFlushListeners();
}

/** Write every pending snapshot immediately (page hide / unload / explicit flush). */
export function flushScheduledPersists(): void {
  for (const key of Array.from(pending.keys())) {
    flushKey(key);
  }
}

/** True while a debounced write for `key` (or any key when omitted) is still queued. */
export function hasPendingPersist(key?: string): boolean {
  if (key !== undefined) return pending.has(key);
  return pending.size > 0;
}

/** Cancel a queued write without executing it (used by tests). */
export function cancelScheduledPersist(key: string): void {
  const timer = timers.get(key);
  if (timer !== undefined) {
    clearTimeout(timer);
    timers.delete(key);
  }
  pending.delete(key);
}

function installFlushListeners(): void {
  if (flushListenersInstalled || typeof window === 'undefined') return;
  flushListenersInstalled = true;
  window.addEventListener('pagehide', flushScheduledPersists);
  window.addEventListener('beforeunload', flushScheduledPersists);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushScheduledPersists();
    });
  }
}
