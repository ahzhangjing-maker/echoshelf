import type React from 'react';

export interface BrandLogoProps {
  size?: number;
  variant?: 'standard' | 'flat' | 'light' | 'dark' | 'mono';
  className?: string;
  decorative?: boolean;
}

const BOOK_PATH =
  'M 17 28 Q 40.5 19 64 34 Q 87.5 19 111 28 L 111 95 Q 87.5 86 64 101 Q 40.5 86 17 95 Z';

// Seamless open book + 5-bar symmetrical acoustic waveform (no notes, no headphones)
const WAVES_5 = [
  { x: 36, y1: 58, y2: 74, accent: false },
  { x: 50, y1: 49, y2: 81, accent: false },
  { x: 64, y1: 41, y2: 87, accent: true },
  { x: 78, y1: 49, y2: 81, accent: false },
  { x: 92, y1: 58, y2: 74, accent: false },
] as const;

// 16px-20px optical grade: 3 bold rounded acoustic pillars
const WAVES_3 = [
  { x: 42, y1: 52, y2: 78, accent: false },
  { x: 64, y1: 42, y2: 86, accent: true },
  { x: 86, y1: 52, y2: 78, accent: false },
] as const;

/**
 * EchoShelf · 回声 Official Brand Mark (Book + Soundwave Fusion).
 * Seamlessly integrates an open book contour with a symmetrical acoustic waveform,
 * representing Reading, Audiobook Listening, and Music in one crisp mark.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 36,
  variant = 'standard',
  className = '',
  decorative = false,
}) => {
  const ariaProps = decorative
    ? { 'aria-hidden': true as const }
    : { role: 'img', 'aria-label': 'EchoShelf · 回声' };

  const isSmallOptical = size <= 20;
  const waves = isSmallOptical ? WAVES_3 : WAVES_5;
  const bookStrokeWidth = isSmallOptical ? 8.5 : size <= 36 ? 7.2 : 6.4;
  const waveStrokeWidth = isSmallOptical ? 8.2 : size <= 36 ? 6.6 : 6.0;

  const showPlate = variant === 'standard' || variant === 'flat' || variant === 'dark';
  const plateFill =
    variant === 'dark'
      ? '#17191D'
      : variant === 'flat'
        ? '#FFFCF7'
        : 'var(--logo-plate, #FFFCF7)';

  const bookStroke =
    variant === 'mono'
      ? 'currentColor'
      : variant === 'dark'
        ? '#F7F3EB'
        : variant === 'light' || variant === 'flat'
          ? '#252321'
          : 'var(--logo-book-stroke, #252321)';

  const primaryWaveColor =
    variant === 'mono'
      ? 'currentColor'
      : variant === 'dark'
        ? '#60A5FA'
        : '#4F46E5';

  const centerWaveColor =
    variant === 'mono'
      ? 'currentColor'
      : variant === 'dark'
        ? '#E07A52'
        : '#C45D35';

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
      {showPlate && <rect width="128" height="128" rx="28" fill={plateFill} />}
      <path
        d={BOOK_PATH}
        stroke={bookStroke}
        strokeWidth={bookStrokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {waves.map((bar) => (
        <line
          key={bar.x}
          x1={bar.x}
          y1={bar.y1}
          x2={bar.x}
          y2={bar.y2}
          stroke={bar.accent ? centerWaveColor : primaryWaveColor}
          strokeWidth={waveStrokeWidth}
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
};
