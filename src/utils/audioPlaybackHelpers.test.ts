import { describe, expect, it } from 'vitest';
import {
  computeChapterSkipBounds,
  computeSleepFadeVolume,
  computeSmartRewindTarget,
  SMART_REWIND_PAUSE_THRESHOLD_MS,
} from './audioPlaybackHelpers';

describe('audioPlaybackHelpers', () => {
  it('computes smart rewind only after extended pause (>= 5 min) and clamps to chapter start', () => {
    expect(
      computeSmartRewindTarget({
        pausedAtMs: 1000,
        nowMs: 1000 + SMART_REWIND_PAUSE_THRESHOLD_MS - 1,
        currentTimeSec: 60,
        chapterStartSec: 0,
        smartRewindSec: 15,
      })
    ).toEqual({ shouldRewind: false, targetSec: 60, rewoundBySec: 0 });

    expect(
      computeSmartRewindTarget({
        pausedAtMs: 1000,
        nowMs: 1000 + SMART_REWIND_PAUSE_THRESHOLD_MS,
        currentTimeSec: 60,
        chapterStartSec: 0,
        smartRewindSec: 15,
      })
    ).toEqual({ shouldRewind: true, targetSec: 45, rewoundBySec: 15 });

    // Clamped to chapterStartSec
    expect(
      computeSmartRewindTarget({
        pausedAtMs: 1000,
        nowMs: 1000 + SMART_REWIND_PAUSE_THRESHOLD_MS + 5000,
        currentTimeSec: 105,
        chapterStartSec: 100,
        smartRewindSec: 15,
      })
    ).toEqual({ shouldRewind: true, targetSec: 100, rewoundBySec: 5 });

    // Disabled when smartRewindSec is 0
    expect(
      computeSmartRewindTarget({
        pausedAtMs: 1000,
        nowMs: 1000 + SMART_REWIND_PAUSE_THRESHOLD_MS * 2,
        currentTimeSec: 60,
        chapterStartSec: 0,
        smartRewindSec: 0,
      })
    ).toEqual({ shouldRewind: false, targetSec: 60, rewoundBySec: 0 });
  });

  it('computes quadratic sleep fade-out volume curve', () => {
    expect(computeSleepFadeVolume({ baseVolume: 0.8, remainingSec: null, fadeOutSec: 30 })).toBe(0.8);
    expect(computeSleepFadeVolume({ baseVolume: 0.8, remainingSec: 45, fadeOutSec: 30 })).toBe(0.8);
    expect(computeSleepFadeVolume({ baseVolume: 0.8, remainingSec: 15, fadeOutSec: 30 })).toBeCloseTo(
      0.8 * 0.25,
      5
    );
    expect(computeSleepFadeVolume({ baseVolume: 0.8, remainingSec: 0, fadeOutSec: 30 })).toBe(0);
    expect(computeSleepFadeVolume({ baseVolume: 1.5, remainingSec: 30, fadeOutSec: 0 })).toBe(1);
  });

  it('computes intro/outro skip bounds and guards short chapters', () => {
    expect(
      computeChapterSkipBounds({
        chapterStartSec: 100,
        chapterDurationSec: 300,
        skipIntroSec: 15,
        skipOutroSec: 20,
      })
    ).toEqual({ effectiveStartSec: 115, outroTriggerSec: 380 });

    // Guard when intro + outro + 8 >= duration
    expect(
      computeChapterSkipBounds({
        chapterStartSec: 100,
        chapterDurationSec: 40,
        skipIntroSec: 20,
        skipOutroSec: 15,
      })
    ).toEqual({ effectiveStartSec: 100, outroTriggerSec: null });

    expect(
      computeChapterSkipBounds({
        chapterStartSec: 0,
        chapterDurationSec: 120,
        skipIntroSec: 10,
        skipOutroSec: 0,
      })
    ).toEqual({ effectiveStartSec: 10, outroTriggerSec: null });
  });
});
