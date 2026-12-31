export type HapticStyle = 'light' | 'medium' | 'heavy' | 'selection' | 'success' | 'warning' | 'error';

const HAPTICS_ENABLED_KEY = 'echoshelf_haptics_enabled_v1';

const WEB_VIBRATE_PATTERNS: Record<HapticStyle, number | number[]> = {
  selection: 6,
  light: 10,
  medium: 16,
  heavy: 24,
  success: [10, 35, 14],
  warning: [16, 40, 16],
  error: [22, 45, 22, 45, 22],
};

interface CapacitorHapticsLike {
  impact: (opts: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void>;
  notification: (opts: { type: 'SUCCESS' | 'WARNING' | 'ERROR' }) => Promise<void>;
  selectionChanged: () => Promise<void>;
}

let cachedCapHaptics: CapacitorHapticsLike | null | undefined;
let loadingCapHaptics: Promise<CapacitorHapticsLike | null> | null = null;

function isCapacitorNativeRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

async function resolveCapacitorHaptics(): Promise<CapacitorHapticsLike | null> {
  if (cachedCapHaptics !== undefined) return cachedCapHaptics;
  if (!isCapacitorNativeRuntime()) {
    cachedCapHaptics = null;
    return null;
  }
  if (!loadingCapHaptics) {
    loadingCapHaptics = import('@capacitor/haptics')
      .then((mod) => {
        const plugin = mod.Haptics as unknown as CapacitorHapticsLike | undefined;
        cachedCapHaptics = plugin ?? null;
        return cachedCapHaptics;
      })
      .catch(() => {
        cachedCapHaptics = null;
        return null;
      });
  }
  return loadingCapHaptics;
}

export function isHapticsEnabled(): boolean {
  if (typeof localStorage === 'undefined') return true;
  try {
    const raw = localStorage.getItem(HAPTICS_ENABLED_KEY);
    if (raw === null) return true;
    return raw !== '0' && raw !== 'false';
  } catch {
    return true;
  }
}

export function setHapticsEnabled(enabled: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(HAPTICS_ENABLED_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Trigger subtle, cross-platform tactile feedback:
 * - iOS / Android Capacitor native builds: true Taptic Engine / native Haptics via @capacitor/haptics
 * - Mobile Web / PWA: graceful fallback to navigator.vibrate()
 * - Desktop / disabled: silent no-op
 */
export function triggerHaptic(style: HapticStyle = 'light'): void {
  if (!isHapticsEnabled()) return;

  if (isCapacitorNativeRuntime()) {
    void resolveCapacitorHaptics().then((haptics) => {
      if (!haptics) return;
      try {
        if (style === 'selection') {
          void haptics.selectionChanged().catch(() => {});
        } else if (style === 'success' || style === 'warning' || style === 'error') {
          void haptics
            .notification({
              type: style === 'success' ? 'SUCCESS' : style === 'warning' ? 'WARNING' : 'ERROR',
            })
            .catch(() => {});
        } else {
          void haptics
            .impact({
              style: style === 'heavy' ? 'HEAVY' : style === 'medium' ? 'MEDIUM' : 'LIGHT',
            })
            .catch(() => {});
        }
      } catch {
        // ignore native bridge errors
      }
    });
    return;
  }

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(WEB_VIBRATE_PATTERNS[style] ?? 10);
    } catch {
      // ignore unsupported vibration errors
    }
  }
}
