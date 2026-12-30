export interface MotionSample {
  x: number | null;
  y: number | null;
  z: number | null;
  includesGravity?: boolean;
  timestamp: number;
}

export interface ShakeDetectorOptions {
  /** Linear acceleration magnitude threshold in m/s² (default 15) */
  threshold?: number;
  /** Minimum cooldown between shake triggers in ms (default 6000) */
  cooldownMs?: number;
}

/**
 * Pure, deterministic shake detector for bedtime sleep-timer extension.
 * Safely subtracts standard gravity (9.81 m/s²) when only `accelerationIncludingGravity` is provided.
 */
export function createShakeDetector(options: ShakeDetectorOptions = {}) {
  const threshold = options.threshold ?? 15;
  const cooldownMs = options.cooldownMs ?? 6000;
  let lastTriggerAt = -Infinity;

  return (sample: MotionSample): boolean => {
    const x = sample.x ?? 0;
    const y = sample.y ?? 0;
    const z = sample.z ?? 0;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return false;
    }
    const magnitude = Math.sqrt(x * x + y * y + z * z);
    const netMagnitude = sample.includesGravity ? Math.abs(magnitude - 9.81) : magnitude;
    if (netMagnitude < threshold) return false;
    if (sample.timestamp - lastTriggerAt < cooldownMs) return false;
    lastTriggerAt = sample.timestamp;
    return true;
  };
}

/**
 * Attach a `devicemotion` shake listener on mobile/PWA devices.
 * Returns a cleanup function; no-ops gracefully on environments without DeviceMotionEvent.
 */
export function attachShakeToExtendListener(
  onShake: () => void,
  options?: ShakeDetectorOptions
): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return () => {};
  }
  if (!('DeviceMotionEvent' in window)) {
    return () => {};
  }

  const detect = createShakeDetector(options);
  const handler = (event: DeviceMotionEvent) => {
    const linear = event.acceleration;
    const withGravity = event.accelerationIncludingGravity;
    const hasLinear =
      linear &&
      (typeof linear.x === 'number' ||
        typeof linear.y === 'number' ||
        typeof linear.z === 'number');

    const triggered = detect({
      x: hasLinear ? linear.x : (withGravity?.x ?? null),
      y: hasLinear ? linear.y : (withGravity?.y ?? null),
      z: hasLinear ? linear.z : (withGravity?.z ?? null),
      includesGravity: !hasLinear,
      timestamp: Date.now(),
    });

    if (triggered) {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(60);
        } catch {
          // ignore vibration restrictions
        }
      }
      onShake();
    }
  };

  window.addEventListener('devicemotion', handler);
  return () => {
    window.removeEventListener('devicemotion', handler);
  };
}
