// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cancelScheduledPersist,
  flushScheduledPersists,
  hasPendingPersist,
  schedulePersist,
} from './persistScheduler';

describe('persistScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    flushScheduledPersists();
  });

  afterEach(() => {
    flushScheduledPersists();
    vi.useRealTimers();
  });

  it('coalesces bursts into one write at the first deadline with the latest snapshot', () => {
    const writes: string[] = [];
    schedulePersist('books', () => writes.push('v1'), 5000);
    vi.advanceTimersByTime(3000);
    schedulePersist('books', () => writes.push('v2'), 5000);
    vi.advanceTimersByTime(1000);
    schedulePersist('books', () => writes.push('v3'), 5000);

    expect(writes).toEqual([]);
    expect(hasPendingPersist('books')).toBe(true);

    vi.advanceTimersByTime(1000); // first deadline (5000ms) reached
    expect(writes).toEqual(['v3']);
    expect(hasPendingPersist('books')).toBe(false);
  });

  it('keeps independent deadlines per key', () => {
    const writes: string[] = [];
    schedulePersist('books', () => writes.push('books'), 5000);
    schedulePersist('settings', () => writes.push('settings'), 400);

    vi.advanceTimersByTime(400);
    expect(writes).toEqual(['settings']);
    expect(hasPendingPersist('books')).toBe(true);

    vi.advanceTimersByTime(4600);
    expect(writes).toEqual(['settings', 'books']);
    expect(hasPendingPersist()).toBe(false);
  });

  it('flushScheduledPersists writes every pending key immediately and cancels timers', () => {
    const writes: string[] = [];
    schedulePersist('books', () => writes.push('books'), 5000);
    schedulePersist('dailyStats', () => writes.push('dailyStats'), 5000);

    flushScheduledPersists();
    expect(writes.sort()).toEqual(['books', 'dailyStats']);
    expect(hasPendingPersist()).toBe(false);

    // Timers were cancelled — nothing else is written later.
    vi.advanceTimersByTime(10_000);
    expect(writes).toHaveLength(2);
  });

  it('cancelScheduledPersist drops a queued write without executing it', () => {
    const write = vi.fn();
    schedulePersist('notes', write, 400);
    cancelScheduledPersist('notes');
    expect(hasPendingPersist('notes')).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(write).not.toHaveBeenCalled();
  });

  it('isolates throwing writers so other keys still persist', () => {
    const writes: string[] = [];
    schedulePersist(
      'broken',
      () => {
        throw new Error('quota');
      },
      100
    );
    schedulePersist('healthy', () => writes.push('healthy'), 100);

    expect(() => vi.advanceTimersByTime(100)).not.toThrow();
    expect(writes).toEqual(['healthy']);
  });

  it('flushes pending writes on pagehide and when the document becomes hidden', () => {
    const writes: string[] = [];
    schedulePersist('books', () => writes.push('pagehide'), 5000);
    window.dispatchEvent(new Event('pagehide'));
    expect(writes).toEqual(['pagehide']);

    schedulePersist('books', () => writes.push('hidden'), 5000);
    Object.defineProperty(document, 'visibilityState', {
      value: 'hidden',
      configurable: true,
    });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(writes).toEqual(['pagehide', 'hidden']);
  });
});
