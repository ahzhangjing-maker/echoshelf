import type React from 'react';
import { useId } from 'react';

export interface BrandLogoProps {
  size?: number;
  variant?: 'standard' | 'flat' | 'light' | 'dark' | 'mono';
  className?: string;
  decorative?: boolean;
}

const BARS = [
  { x: 13.95, y: 42.5, h: 43 },
  { x: 35.35, y: 30.5, h: 67 },
  { x: 56.75, y: 20.5, h: 87 },
  { x: 78.15, y: 30.5, h: 67 },
  { x: 99.55, y: 42.5, h: 43 },
] as const;

/**
 * EchoShelf · 回声 Official Brand Mark (5-Bar Blue-Indigo Acoustic Waveform).
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 36,
  variant = 'standard',
  className = '',
  decorative = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `es-wave-${uid}`;

  const ariaProps = decorative
    ? { 'aria-hidden': true as const }
    : { role: 'img', 'aria-label': 'EchoShelf · 回声' };

  const fill =
    variant === 'standard'
      ? `url(#${gradId})`
      : variant === 'flat'
        ? '#6366F1'
        : variant === 'light'
          ? '#4F46E5'
          : variant === 'dark'
            ? '#E0E7FF'
            : 'currentColor';

  const showPlate = variant === 'standard' || variant === 'flat';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      width={size}
      height={size}
      fill="none"
      className={`shrink-0 ${className}`}
      {...ariaProps}
    >
      {variant === 'standard' && (
        <defs>
          <linearGradient id={gradId} gradientUnits="userSpaceOnUse" x1="14" y1="108" x2="114" y2="20">
            <stop offset="0%" stopColor="#8B5CF6" />
            <stop offset="45%" stopColor="#6366F1" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
        </defs>
      )}
      {showPlate && <rect width="128" height="128" rx="28" fill="#FFFFFF" />}
      {BARS.map((bar) => (
        <rect
          key={bar.x}
          x={bar.x}
          y={bar.y}
          width="14.5"
          height={bar.h}
          rx="7.25"
          fill={fill}
        />
      ))}
    </svg>
  );
};
