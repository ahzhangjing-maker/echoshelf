import type React from 'react';
import { useId } from 'react';

export interface BrandLogoProps {
  size?: number;
  variant?: 'standard' | 'flat' | 'light' | 'dark' | 'mono';
  className?: string;
  decorative?: boolean;
}

/**
 * EchoShelf · 回声 Official Brand Mark (Confirmed Scheme B: Integrated Open Book + Acoustic Wave).
 * Three optical stroke grades (<=24px, <=48px, >48px) ensure razor-sharp clarity across all DPI scales.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 36,
  variant = 'standard',
  className = '',
  decorative = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `es-logo-grad-${uid}`;

  const ariaProps = decorative
    ? { 'aria-hidden': true as const }
    : { role: 'img', 'aria-label': 'EchoShelf · 回声' };

  if (variant === 'light' || variant === 'dark' || variant === 'mono') {
    const bookStroke =
      variant === 'light' ? '#C45D35' : variant === 'dark' ? '#FFF7E8' : 'currentColor';
    const waveStroke =
      variant === 'light' ? '#B44426' : variant === 'dark' ? '#E88649' : 'currentColor';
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
        <path
          d="M14 30.5 C31.5 24.5 50 28.5 64 40.5 C78 28.5 96.5 24.5 114 30.5 V94 C96.5 89 78 92 64 105.5 C50 92 31.5 89 14 94 Z"
          stroke={bookStroke}
          strokeWidth={size <= 24 ? 8.5 : 6.8}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <path
          d="M64 40.5 V105.5"
          stroke={bookStroke}
          strokeWidth={size <= 24 ? 6.8 : 5.6}
          strokeLinecap="round"
        />
        <path
          d="M22.5 63.5 H33.5 L42.5 47.5 L53 79.5 L64 53 L75 79.5 L85.5 47.5 L94.5 63.5 H105.5"
          stroke={waveStroke}
          strokeWidth={size <= 24 ? 7.4 : 6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  const isTiny = size <= 24;
  const isMedium = !isTiny && size <= 48;

  const rectInset = isTiny ? 1 : isMedium ? 2 : 3;
  const rectSize = 128 - rectInset * 2;
  const rectRx = isTiny ? 28 : isMedium ? 27.5 : 27;

  const bookStrokeW = isTiny ? 9 : isMedium ? 7.2 : 6.2;
  const spineStrokeW = isTiny ? 7 : isMedium ? 5.8 : 5.2;
  const waveStrokeW = isTiny ? 7.8 : isMedium ? 6.2 : 5.4;

  const bookPath = isTiny
    ? 'M16 32 C33 26.5 50.5 30 64 41.5 C77.5 30 95 26.5 112 32 V92.5 C95 87.5 77.5 90.5 64 103.5 C50.5 90.5 33 87.5 16 92.5 Z'
    : 'M18 33.5 C34 28 51 31.5 64 42.5 C77 31.5 94 28 110 33.5 V91 C94 86.5 77 89.5 64 102 C51 89.5 34 86.5 18 91 Z';
  const spinePath = isTiny ? 'M64 41.5 V103.5' : 'M64 42.5 V102';
  const wavePath = isTiny
    ? 'M24 64 H35 L44.5 47 L54 79.5 L64 52.5 L74 79.5 L83.5 47 L93 64 H104'
    : 'M25.5 63.5 H35.5 L44 48.5 L53.5 78 L64 53.5 L74.5 78 L84 48.5 L92.5 63.5 H102.5';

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
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#E88649" />
            <stop offset="100%" stopColor="#B44426" />
          </linearGradient>
        </defs>
      )}
      <rect
        x={rectInset}
        y={rectInset}
        width={rectSize}
        height={rectSize}
        rx={rectRx}
        fill={variant === 'flat' ? '#C45D35' : `url(#${gradId})`}
      />
      <path
        d={bookPath}
        stroke="#FFF7E8"
        strokeWidth={bookStrokeW}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path
        d={spinePath}
        stroke="#FFF7E8"
        strokeWidth={spineStrokeW}
        strokeLinecap="round"
      />
      <path
        d={wavePath}
        stroke="#FFF7E8"
        strokeWidth={waveStrokeW}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};
