import { describe, expect, it } from 'vitest';
import { evaluateHorizontalSwipe } from './useHorizontalSwipeTrack';

describe('evaluateHorizontalSwipe', () => {
  it('triggers next/prev when drag distance exceeds 28% width', () => {
    expect(evaluateHorizontalSwipe({ deltaX: -80, width: 240, durationMs: 300 })).toEqual({
      triggered: 'next',
    });
    expect(evaluateHorizontalSwipe({ deltaX: 85, width: 240, durationMs: 300 })).toEqual({
      triggered: 'prev',
    });
  });

  it('triggers on fast flick even with shorter distance', () => {
    expect(evaluateHorizontalSwipe({ deltaX: -48, width: 240, durationMs: 70 })).toEqual({
      triggered: 'next',
    });
  });

  it('snaps back when drag is below threshold and slow', () => {
    expect(evaluateHorizontalSwipe({ deltaX: -32, width: 240, durationMs: 400 })).toEqual({
      triggered: null,
    });
  });
});
