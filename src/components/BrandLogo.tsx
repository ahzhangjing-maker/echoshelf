import React, { useId } from 'react';

export interface BrandLogoProps {
  size?: number;
  variant?: 'standard' | 'flat' | 'light' | 'dark' | 'mono';
  className?: string;
  decorative?: boolean;
}

/**
 * EchoShelf · 回声 Official Geometric Brand Mark (Concept A: Open Book + Rising Acoustic Wave).
 * Renders crisp inline SVG vectors across all DPI scales with zero network or image flash.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 36,
  variant = 'standard',
  className = '',
  decorative = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `es-logo-grad-${uid}`;
  const isTiny = size <= 24;

  const ariaProps = decorative
    ? { 'aria-hidden': true as const }
    : { role: 'img', 'aria-label': 'EchoShelf · 回声' };

  if (variant === 'light' || variant === 'dark' || variant === 'mono') {
    const pageFill =
      variant === 'light' ? '#C45D35' : variant === 'dark' ? '#FFFCF7' : 'currentColor';
    const waveFill =
      variant === 'light' ? '#A34128' : variant === 'dark' ? '#E89459' : 'currentColor';
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 512 512"
        width={size}
        height={size}
        fill="none"
        className={`shrink-0 ${className}`}
        {...ariaProps}
      >
        <rect x="171" y="136" width="22" height="36" rx="11" fill={waveFill} opacity="0.88" />
        <rect x="208" y="114" width="22" height="72" rx="11" fill={waveFill} opacity="0.95" />
        <rect x="245" y="88" width="22" height="114" rx="11" fill={waveFill} />
        <rect x="282" y="114" width="22" height="72" rx="11" fill={waveFill} opacity="0.95" />
        <rect x="319" y="136" width="22" height="36" rx="11" fill={waveFill} opacity="0.88" />
        <path
          d="M104 222 C104 214 110 208 118 207 C168 201 214 214 246 246 L246 398 C246 403 241 406 236 404 C203 386 164 378 118 382 C110 383 104 377 104 369 Z"
          fill={pageFill}
        />
        <path
          d="M408 222 C408 214 402 208 394 207 C344 201 298 214 266 246 L266 398 C266 403 271 406 276 404 C309 386 348 378 394 382 C402 383 408 377 408 369 Z"
          fill={pageFill}
        />
      </svg>
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      fill="none"
      className={`shrink-0 ${className}`}
      {...ariaProps}
    >
      {variant === 'standard' && (
        <defs>
          <linearGradient id={gradId} x1="48" y1="36" x2="464" y2="476" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E89459" />
            <stop offset="48%" stopColor="#C45D35" />
            <stop offset="100%" stopColor="#A34128" />
          </linearGradient>
        </defs>
      )}
      <rect
        x={isTiny ? 16 : 24}
        y={isTiny ? 16 : 24}
        width={isTiny ? 480 : 464}
        height={isTiny ? 480 : 464}
        rx={isTiny ? 116 : 112}
        fill={variant === 'flat' ? '#C45D35' : `url(#${gradId})`}
      />
      {isTiny ? (
        <>
          <rect x="158" y="132" width="44" height="72" rx="22" fill="#FFFCF7" />
          <rect x="234" y="88" width="44" height="132" rx="22" fill="#FFFCF7" />
          <rect x="310" y="132" width="44" height="72" rx="22" fill="#FFFCF7" />
          <path
            d="M90 236 C90 225 99 218 110 217 C164 212 212 226 240 258 L240 404 C240 411 233 415 227 412 C192 394 152 387 106 391 C97 392 90 385 90 376 Z"
            fill="#FFFCF7"
          />
          <path
            d="M422 236 C422 225 413 218 402 217 C348 212 300 226 272 258 L272 404 C272 411 279 415 285 412 C320 394 360 387 406 391 C415 392 422 385 422 376 Z"
            fill="#FFFCF7"
          />
        </>
      ) : (
        <>
          <rect x="171" y="150" width="22" height="36" rx="11" fill="#FFFCF7" opacity="0.92" />
          <rect x="208" y="128" width="22" height="72" rx="11" fill="#FFFCF7" opacity="0.96" />
          <rect x="245" y="102" width="22" height="114" rx="11" fill="#FFFCF7" />
          <rect x="282" y="128" width="22" height="72" rx="11" fill="#FFFCF7" opacity="0.96" />
          <rect x="319" y="150" width="22" height="36" rx="11" fill="#FFFCF7" opacity="0.92" />
          <path
            d="M112 232 C112 224 118 218 126 217 C174 211 217 224 246 254 L246 396 C246 401 241 404 236 402 C205 385 168 377 125 381 C118 382 112 376 112 369 Z"
            fill="#FFFCF7"
          />
          <path
            d="M400 232 C400 224 394 218 386 217 C338 211 295 224 266 254 L266 396 C266 401 271 404 276 402 C307 385 344 377 387 381 C394 382 400 376 400 369 Z"
            fill="#FFFCF7"
          />
        </>
      )}
    </svg>
  );
};
