/**
 * Pure, deterministic playback ergonomics helpers:
 * - Smart Rewind after extended pause (>= 5 min)
 * - Sleep Timer smooth volume fade-out curve
 * - Per-book Intro / Outro skip boundary calculations
 */

export const SMART_REWIND_PAUSE_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes

export function computeSmartRewindTarget(params: {
  pausedAtMs: number | null;
  nowMs: number;
  currentTimeSec: number;
  chapterStartSec: number;
  smartRewindSec: number;
}): { shouldRewind: boolean; targetSec: number; rewoundBySec: number } {
  const { pausedAtMs, nowMs, currentTimeSec, chapterStartSec, smartRewindSec } = params;
  if (!pausedAtMs || smartRewindSec <= 0) {
    return { shouldRewind: false, targetSec: currentTimeSec, rewoundBySec: 0 };
  }
  const elapsedMs = nowMs - pausedAtMs;
  if (elapsedMs < SMART_REWIND_PAUSE_THRESHOLD_MS) {
    return { shouldRewind: false, targetSec: currentTimeSec, rewoundBySec: 0 };
  }
  const targetSec = Math.max(chapterStartSec, currentTimeSec - smartRewindSec);
  const rewoundBySec = Math.max(0, Math.round(currentTimeSec - targetSec));
  return {
    shouldRewind: rewoundBySec >= 1,
    targetSec,
    rewoundBySec,
  };
}

/**
 * Computes smoothly faded output volume during the final `fadeOutSec` of a timed sleep timer.
 * Uses a gentle ease-out quadratic curve for natural human loudness perception.
 */
export function computeSleepFadeVolume(params: {
  baseVolume: number;
  remainingSec: number | null;
  fadeOutSec: number;
}): number {
  const base = Math.max(0, Math.min(1, params.baseVolume));
  if (params.remainingSec === null || params.fadeOutSec <= 0) return base;
  if (params.remainingSec >= params.fadeOutSec) return base;
  if (params.remainingSec <= 0) return 0;
  const ratio = params.remainingSec / params.fadeOutSec;
  // Quadratic loudness taper sounds smoother to human ears than linear ramp
  return Math.max(0, Math.min(base, base * ratio * ratio));
}

/**
 * Computes effective start position and early-outro trigger timestamp for an audio chapter.
 * Guards against skipping an entire short chapter if skipIntro + skipOutro exceeds chapter length.
 */
export function computeChapterSkipBounds(params: {
  chapterStartSec: number;
  chapterDurationSec: number;
  skipIntroSec?: number;
  skipOutroSec?: number;
}): { effectiveStartSec: number; outroTriggerSec: number | null } {
  const start = Math.max(0, params.chapterStartSec);
  const dur = Math.max(0, params.chapterDurationSec);
  const intro = Math.max(0, params.skipIntroSec ?? 0);
  const outro = Math.max(0, params.skipOutroSec ?? 0);

  if (dur <= 0 || intro + outro + 8 >= dur) {
    return { effectiveStartSec: start, outroTriggerSec: null };
  }

  return {
    effectiveStartSec: start + intro,
    outroTriggerSec: outro > 0 ? start + dur - outro : null,
  };
}
