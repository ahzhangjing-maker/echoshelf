import { type ResolvedLocale, translate } from '../i18n';
import React, { useState } from 'react';
import { Headphones, FileText } from 'lucide-react';
import type { Book } from '../types/book';

interface BookCoverProps {
  title: string;
  author?: string;
  coverUrl?: string;
  palette: [string, string, string];
  size?: 'xs' | 'sm' | 'md' | 'lg';
  modeBadge?: 'audio' | 'tts' | 'dual';
  locale?: ResolvedLocale;
  className?: string;
}

export function getBookModeBadge(book: Book): 'audio' | 'tts' | 'dual' {
  const hasAudio = book.chapters.some((c) =>
    Boolean(c.audioUrl || c.localBlobKey || c.localFilePath || c.cachedAudioKey)
  );
  const hasText = book.chapters.some((c) => Boolean(c.textContent || c.hasStoredText));
  if (hasAudio && hasText) return 'dual';
  return hasAudio ? 'audio' : 'tts';
}

export const BookCover: React.FC<BookCoverProps> = React.memo(({
  title,
  author,
  coverUrl,
  palette,
  size = 'md',
  modeBadge,
  locale = 'zh',
  className = '',
}) => {
  const [failedUrl, setFailedUrl] = useState<string | undefined>(undefined);
  const [primary, deep, tint] = palette;

  const sizeClass =
    size === 'xs'
      ? 'w-11 h-11 rounded-lg'
      : size === 'sm'
        ? 'w-14 h-20 rounded-lg'
        : size === 'lg'
          ? 'w-52 h-68 sm:w-60 sm:h-76 rounded-2xl'
          : 'aspect-[3/4] w-full rounded-xl';

  const showImg = Boolean(coverUrl && failedUrl !== coverUrl);

  return (
    <div
      className={`relative overflow-hidden select-none shrink-0 ring-1 ring-inset ring-white/15 ${sizeClass} ${className}`}
      style={{
        background: `linear-gradient(145deg, ${primary} 0%, ${deep} 100%)`,
        boxShadow:
          size === 'lg'
            ? '0 18px 36px -10px rgba(0,0,0,0.34), 0 6px 14px -4px rgba(0,0,0,0.18)'
            : '0 6px 16px -4px rgba(37, 35, 33, 0.18), 0 2px 6px rgba(37, 35, 33, 0.08)',
      }}
    >
      {showImg ? (
        <img
          src={coverUrl}
          alt={title}
          loading="lazy"
          decoding="async"
          onError={() => setFailedUrl(coverUrl)}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="relative w-full h-full flex flex-col justify-between p-3 sm:p-4 text-white">
          {/* Subtle decorative acoustic rings */}
          <div
            className="absolute -right-8 -bottom-8 w-28 h-28 rounded-full border-2 opacity-15"
            style={{ borderColor: tint }}
          />
          <div
            className="absolute -right-3 -bottom-3 w-16 h-16 rounded-full border-2 opacity-20"
            style={{ borderColor: tint }}
          />

          {size !== 'xs' ? (
            <>
              <div className="pl-2 flex items-center gap-1 opacity-80">
                <span
                  className="inline-block w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: tint }}
                />
                <span className="text-[10px] tracking-widest uppercase font-medium opacity-90">
                  EchoShelf
                </span>
              </div>

              <div className="pl-2 my-auto">
                <div
                  className={`font-serif-editorial font-semibold leading-snug line-clamp-3 ${
                    size === 'lg'
                      ? 'text-xl sm:text-2xl'
                      : size === 'sm'
                        ? 'text-[11px]'
                        : 'text-sm sm:text-base'
                  }`}
                >
                  {title}
                </div>
              </div>

              {author && size !== 'sm' && (
                <div
                  className="pl-2 text-[11px] opacity-80 truncate border-t pt-1.5"
                  style={{ borderColor: 'rgba(255,255,255,0.2)' }}
                >
                  {author}
                </div>
              )}
            </>
          ) : (
            <div className="w-full h-full flex items-center justify-center font-serif-editorial font-bold text-sm">
              {title.slice(0, 1)}
            </div>
          )}
        </div>
      )}

      {/* Authentic hardcover spine crease & page-edge specular overlay */}
      {size !== 'xs' && <div className="echo-book-spine-overlay" aria-hidden="true" />}

      {modeBadge && size !== 'xs' && size !== 'sm' && (
        <div className="absolute top-2 right-2 flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium backdrop-blur-md bg-black/50 text-white">
          {modeBadge === 'dual' ? (
            <>
              <Headphones className="w-3 h-3" />
              <span>{translate(locale, 'bookCover.dual')}</span>
            </>
          ) : modeBadge === 'audio' ? (
            <>
              <Headphones className="w-3 h-3" />
              <span>{translate(locale, 'bookCover.audio')}</span>
            </>
          ) : (
            <>
              <FileText className="w-3 h-3" />
              <span>TTS</span>
            </>
          )}
        </div>
      )}
    </div>
  );
});
