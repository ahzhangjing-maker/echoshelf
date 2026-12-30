import type React from 'react';
import { useEffect, useRef } from 'react';

export interface AudioSpectrumBarProps {
  isPlaying: boolean;
  barCount?: number;
  className?: string;
}

/**
 * Lightweight 60fps Canvas 28-bar acoustic visualizer for the immersive player.
 * Smoothly animates organic vocal-band energy while playing, settles to resting baseline on pause,
 * and respects `prefers-reduced-motion`.
 */
export const AudioSpectrumBar: React.FC<AudioSpectrumBarProps> = ({
  isPlaying,
  barCount = 28,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const heightsRef = useRef<number[]>(Array.from({ length: barCount }, () => 0.12));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const resolveAccent = () => {
      try {
        const val = getComputedStyle(document.documentElement)
          .getPropertyValue('--accent')
          .trim();
        return val || '#4F46E5';
      } catch {
        return '#4F46E5';
      }
    };

    let rafId = 0;
    let phase = 0;

    const renderFrame = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const accent = resolveAccent();
      const gap = 4;
      const barW = Math.max(2, (w - gap * (barCount - 1)) / barCount);
      const heights = heightsRef.current;
      phase += 0.095;

      let stillMoving = false;
      for (let i = 0; i < barCount; i++) {
        // Bell-curve vocal band emphasis centered in the middle
        const norm = (i / Math.max(1, barCount - 1)) * 2 - 1;
        const envelope = Math.max(0.28, 1 - norm * norm * 0.72);
        const target =
          isPlaying && !reducedMotion
            ? Math.min(
                0.96,
                Math.max(
                  0.14,
                  (0.42 +
                    0.28 * Math.sin(phase * 1.4 + i * 0.55) +
                    0.22 * Math.cos(phase * 2.3 - i * 0.85)) *
                    envelope
                )
              )
            : 0.12;

        const next = heights[i] + (target - heights[i]) * (isPlaying ? 0.22 : 0.14);
        heights[i] = next;
        if (Math.abs(next - target) > 0.01) stillMoving = true;

        const bh = Math.max(3, Math.round(next * (h - 4)));
        const x = i * (barW + gap);
        const y = Math.round((h - bh) / 2);

        ctx.fillStyle = accent;
        ctx.globalAlpha = isPlaying ? 0.45 + next * 0.55 : 0.22;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, bh, barW / 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if ((isPlaying && !reducedMotion) || stillMoving) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [barCount, isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      width={280}
      height={32}
      className={`block ${className}`}
    />
  );
};
