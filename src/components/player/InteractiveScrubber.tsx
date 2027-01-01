import type React from 'react';
import { useCallback, useRef, useState } from 'react';
import { formatTime } from '../../utils/format';
import { triggerHaptic } from '../../utils/haptics';

export interface InteractiveScrubberProps {
  value: number;
  max: number;
  step?: number;
  ariaLabel: string;
  accentColor?: string;
  formatTooltip?: (val: number) => string;
  onChange: (nextValue: number) => void;
  overlay?: React.ReactNode;
}

/**
 * High-craft interactive scrubber with tactile press/drag feedback:
 * - Track smoothly thickens from 4px -> 7px while scrubbing
 * - Thumb slightly enlarges while scrubbing
 * - High-contrast floating time tooltip above thumb with horizontal edge clamping
 */
export const InteractiveScrubber: React.FC<InteractiveScrubberProps> = ({
  value,
  max,
  step = 0.5,
  ariaLabel,
  accentColor = 'var(--accent)',
  formatTooltip,
  onChange,
  overlay,
}) => {
  const safeMax = Math.max(0.0001, max);
  const [scrubbing, setScrubbing] = useState(false);
  const [draftValue, setDraftValue] = useState<number | null>(null);
  const lastHapticBucketRef = useRef<number | null>(null);

  const effectiveVal = scrubbing && draftValue !== null ? draftValue : value;
  const pct = Math.max(0, Math.min(100, (effectiveVal / safeMax) * 100));
  const clampedBubbleLeftPct = Math.max(7, Math.min(93, pct));
  const tooltipText = formatTooltip
    ? formatTooltip(effectiveVal)
    : formatTime(Math.max(0, effectiveVal));

  const maybeTriggerTickHaptic = useCallback(
    (nextVal: number) => {
      const nextPct = Math.max(0, Math.min(100, (nextVal / safeMax) * 100));
      // Snap endpoints (0% / 100%) and every 5% progress step trigger crisp selection haptics
      const bucket = nextPct <= 0.5 ? 0 : nextPct >= 99.5 ? 20 : Math.floor(nextPct / 5);
      if (lastHapticBucketRef.current !== null && bucket !== lastHapticBucketRef.current) {
        triggerHaptic('selection');
      }
      lastHapticBucketRef.current = bucket;
    },
    [safeMax]
  );

  const commitEnd = useCallback(() => {
    setScrubbing(false);
    setDraftValue(null);
    lastHapticBucketRef.current = null;
  }, []);

  return (
    <div className="relative flex items-center h-9 select-none group" data-echo-scrubber="true">
      {/* Floating high-contrast time tooltip while scrubbing */}
      {scrubbing && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-6 z-20 -translate-x-1/2 px-2 py-0.5 rounded-lg text-[11px] font-semibold font-tabular shadow-lg whitespace-nowrap"
          style={{
            left: `${clampedBubbleLeftPct}%`,
            backgroundColor: 'var(--text-primary)',
            color: 'var(--bg-app)',
          }}
        >
          {tooltipText}
        </div>
      )}

      {/* Visual track (thickens 4px -> 7px during scrub; strictly centered vertically across WebKit/Blink) */}
      <div
        aria-hidden="true"
        data-echo-scrubber-track="true"
        className="w-full rounded-full overflow-hidden transition-[height] duration-150"
        style={{
          height: scrubbing ? '7px' : '4px',
          backgroundColor: 'var(--bg-elevated)',
        }}
      >
        <div
          className="h-full rounded-full"
          style={{
            width: `${pct}%`,
            backgroundColor: accentColor,
          }}
        />
      </div>

      {/* Visual thumb (strictly centered on track via top:50% + translate(-50%,-50%)) */}
      <div
        aria-hidden="true"
        data-echo-scrubber-thumb="true"
        className="pointer-events-none absolute top-1/2 rounded-full shadow-md transition-transform duration-150"
        style={{
          left: `${pct}%`,
          width: '16px',
          height: '16px',
          backgroundColor: accentColor,
          transform: `translate(-50%, -50%) scale(${scrubbing ? 1.25 : 1})`,
          border: '2px solid var(--bg-app)',
        }}
      />

      {overlay}

      {/* Native accessible range input overlay */}
      <input
        type="range"
        min={0}
        max={max > 0 ? max : 1}
        step={step}
        value={Math.min(effectiveVal, max > 0 ? max : 1)}
        aria-label={ariaLabel}
        aria-valuetext={tooltipText}
        onPointerDown={() => {
          setScrubbing(true);
          setDraftValue(value);
          const initPct = Math.max(0, Math.min(100, (value / safeMax) * 100));
          lastHapticBucketRef.current =
            initPct <= 0.5 ? 0 : initPct >= 99.5 ? 20 : Math.floor(initPct / 5);
        }}
        onTouchStart={() => {
          setScrubbing(true);
          setDraftValue(value);
          const initPct = Math.max(0, Math.min(100, (value / safeMax) * 100));
          lastHapticBucketRef.current =
            initPct <= 0.5 ? 0 : initPct >= 99.5 ? 20 : Math.floor(initPct / 5);
        }}
        onChange={(e) => {
          const next = Number(e.target.value);
          setDraftValue(next);
          maybeTriggerTickHaptic(next);
          onChange(next);
        }}
        onPointerUp={commitEnd}
        onPointerCancel={commitEnd}
        onTouchEnd={commitEnd}
        onTouchCancel={commitEnd}
        onBlur={commitEnd}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 m-0"
      />
    </div>
  );
};
