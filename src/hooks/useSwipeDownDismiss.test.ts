import { describe, expect, it } from 'vitest';
import { computeDampedDragOffset } from './useSwipeDownDismiss';

describe('computeDampedDragOffset', () => {
  it('returns 0 for upward or non-finite deltas', () => {
    expect(computeDampedDragOffset(0)).toBe(0);
    expect(computeDampedDragOffset(-40)).toBe(0);
    expect(computeDampedDragOffset(Number.NaN)).toBe(0);
  });

  it('applies monotonic rubber-band damping bounded by maxOffset', () => {
    const a = computeDampedDragOffset(40);
    const b = computeDampedDragOffset(120);
    const c = computeDampedDragOffset(500);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    expect(c).toBeLessThanOrEqual(220);
  });
});
