import { describe, expect, it } from 'vitest';
import { createShakeDetector } from './shakeToExtend';

describe('createShakeDetector (bedtime shake-to-extend sleep timer)', () => {
  it('ignores resting gravity and gentle movement, triggers on brisk shake', () => {
    const detect = createShakeDetector({ threshold: 14, cooldownMs: 5000 });

    // Resting phone on bedside table (gravity ~9.81)
    expect(detect({ x: 0, y: 0, z: 9.81, includesGravity: true, timestamp: 1000 })).toBe(false);
    // Gentle linear shift
    expect(detect({ x: 3, y: 2, z: 1, includesGravity: false, timestamp: 1500 })).toBe(false);
    // Brisk shake (> 14 m/s²)
    expect(detect({ x: 12, y: 10, z: 4, includesGravity: false, timestamp: 2000 })).toBe(true);
    // Immediately repeated frame inside cooldown is suppressed
    expect(detect({ x: 16, y: 8, z: 2, includesGravity: false, timestamp: 3000 })).toBe(false);
    // After cooldown expires, another brisk shake triggers again
    expect(detect({ x: 0, y: 25, z: 9.81, includesGravity: true, timestamp: 7500 })).toBe(true);
  });
});
