import type React from 'react';

export interface BrandLogoProps {
  size?: number;
  variant?: 'standard' | 'flat' | 'light' | 'dark' | 'mono';
  className?: string;
  decorative?: boolean;
}

const BOOK_PATH =
  'M 17 28 Q 40.5 19 64 34 Q 87.5 19 111 28 L 111 95 Q 87.5 86 64 101 Q 40.5 86 17 95 Z';

const NOTES_5 = [
  { sx: 38.0, ty: 58.0, by: 74.5, color: '#5865F2' },
  { sx: 52.5, ty: 50.0, by: 80.0, color: '#5865F2' },
  { sx: 67.0, ty: 43.0, by: 84.5, color: '#FF622E' },
  { sx: 81.5, ty: 50.0, by: 80.0, color: '#5865F2' },
  { sx: 96.0, ty: 58.0, by: 74.5, color: '#5865F2' },
] as const;

const NOTES_3 = [
  { sx: 44.0, ty: 53.0, by: 78.0, color: '#5865F2' },
  { sx: 67.5, ty: 43.0, by: 83.5, color: '#FF622E' },
  { sx: 91.0, ty: 53.0, by: 78.0, color: '#5865F2' },
] as const;

/**
 * EchoShelf · 回声 Official Brand Mark (I2 Ink Book + 5-Note Waveform).
 * Automatically adapts between Ink Light (#FFFFFF / #18181B) and Night Dark (#17191D / #F5F2E8)
 * via CSS variables `--logo-plate` and `--logo-book-stroke`.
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
  const notes = isSmallOptical ? NOTES_3 : NOTES_5;
  const bookStrokeWidth = isSmallOptical ? 8.5 : size <= 36 ? 7.2 : 6.5;
  const stemWidth = isSmallOptical ? 7.2 : size <= 36 ? 5.8 : 5.4;
  const rx = isSmallOptical ? 7.8 : size <= 36 ? 6.5 : 6.3;
  const ry = isSmallOptical ? 5.7 : size <= 36 ? 4.8 : 4.6;

  const showPlate = variant === 'standard' || variant === 'flat' || variant === 'dark';
  const plateFill =
    variant === 'dark'
      ? '#17191D'
      : variant === 'flat'
        ? '#FFFFFF'
        : 'var(--logo-plate, #FFFFFF)';

  const bookStroke =
    variant === 'mono'
      ? 'currentColor'
      : variant === 'dark'
        ? '#F5F2E8'
        : variant === 'light' || variant === 'flat'
          ? '#18181B'
          : 'var(--logo-book-stroke, #18181B)';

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
      {notes.map((n) => {
        const col = variant === 'mono' ? 'currentColor' : n.color;
        const cx = Number((n.sx - rx * 0.56).toFixed(1));
        const cy = Number((n.by + 0.6).toFixed(1));
        return (
          <g key={n.sx}>
            <line
              x1={n.sx}
              y1={n.ty}
              x2={n.sx}
              y2={n.by}
              stroke={col}
              strokeWidth={stemWidth}
              strokeLinecap="round"
            />
            <ellipse
              cx={cx}
              cy={cy}
              rx={rx}
              ry={ry}
              transform={`rotate(-18 ${cx} ${cy})`}
              fill={col}
            />
          </g>
        );
      })}
    </svg>
  );
};
