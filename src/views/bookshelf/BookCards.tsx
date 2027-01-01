import React from 'react';
import {
  BookOpen,
  CheckSquare,
  Headphones,
  Heart,
  Pencil,
  Square,
  Trash2,
} from 'lucide-react';
import { BookCover } from '../../components/BookCover';
import type { Book, CopyrightStatus } from '../../types/book';
import type { I18nKey, ResolvedLocale } from '../../i18n';
import { formatDurationHuman, formatRelativeTime } from '../../utils/format';

type TranslateFn = (key: I18nKey, params?: Record<string, string | number>) => string;

const COPYRIGHT_BADGE: Record<CopyrightStatus, { key: I18nKey; tone: string }> = {
  'public-domain': { key: 'shelf.license.publicDomain', tone: 'var(--success)' },
  'cc-licensed': { key: 'shelf.license.cc', tone: 'var(--success)' },
  'personal-local': { key: 'shelf.license.personal', tone: 'var(--text-muted)' },
  'custom-source': { key: 'shelf.license.custom', tone: 'var(--text-muted)' },
};

interface BookCardBaseProps {
  book: Book;
  isCurrent: boolean;
  t: TranslateFn;
  locale: ResolvedLocale;
  onPlay: (bookId: string) => void;
  onRead?: (bookId: string) => void;
  onEnqueue: (bookId: string) => void;
  onEdit: (book: Book) => void;
  onToggleFavorite: (bookId: string) => void;
  isConfirmingDelete: boolean;
  onRequestDelete: (bookId: string) => void;
  onConfirmDelete: (bookId: string) => void;
  onCancelDelete: () => void;
}

export interface BookGridCardProps extends BookCardBaseProps {
  batchMode: boolean;
  isSelected: boolean;
  onToggleSelect: (bookId: string) => void;
}

/** Grid card for one book in the Reading shelf: cover, reading progress, and reading actions. */
export const BookGridCard: React.FC<BookGridCardProps> = React.memo(({
  book,
  isCurrent,
  isSelected,
  batchMode,
  t,
  locale,
  onPlay,
  onRead,
  onEdit,
  onToggleFavorite,
  onToggleSelect,
  isConfirmingDelete,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
}) => {
  const cr = book.copyrightStatus ? COPYRIGHT_BADGE[book.copyrightStatus] : null;
  const openPrimary = () => (onRead ? onRead(book.id) : onPlay(book.id));
  const lastActivityLabel = book.lastPlayedAt
    ? formatRelativeTime(book.lastPlayedAt, locale)
    : t('shelf.notReadYet');

  return (
    <article
      key={book.id}
      className="group book-card-hover echo-cv-card rounded-2xl border p-2.5 sm:p-3 flex flex-col relative"
      style={{
        backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--bg-surface)',
        borderColor:
          isSelected || isCurrent ? 'var(--accent)' : 'var(--border-subtle)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      {batchMode && (
        <button
          type="button"
          aria-pressed={isSelected}
          onClick={() => onToggleSelect(book.id)}
          aria-label={isSelected ? t('shelf.unselectBook') : t('shelf.selectBook')}
          className="absolute top-2 left-2 z-20 w-7 h-7 rounded-lg flex items-center justify-center shadow cursor-pointer"
          style={{
            backgroundColor: isSelected ? 'var(--accent)' : 'var(--bg-surface)',
            color: isSelected ? '#fff' : 'var(--text-secondary)',
          }}
        >
          {isSelected ? (
            <CheckSquare className="w-4 h-4" />
          ) : (
            <Square className="w-4 h-4" />
          )}
        </button>
      )}
      <div className="relative">
        <button
          type="button"
          onClick={() => (batchMode ? onToggleSelect(book.id) : openPrimary())}
          aria-label={
            batchMode
              ? isSelected
                ? t('shelf.unselectBook')
                : t('shelf.selectBook')
              : t('reader.openAria', { title: book.title })
          }
          className="relative cursor-pointer block w-full text-left"
        >
          <BookCover
            title={book.title}
            author={book.author}
            coverUrl={book.coverUrl}
            palette={book.coverPalette}
            locale={locale}
          />
          {/* Hover Scrim */}
          <div className="absolute inset-0 rounded-xl bg-black/0 group-hover:bg-black/32 transition-colors duration-200" />
        </button>
        {/* Hover Dual Quick Actions (Read + AI Listen) */}
        {!batchMode && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
            <button
              type="button"
              onClick={openPrimary}
              title={t('reader.openBtn')}
              aria-label={t('reader.openAria', { title: book.title })}
              className="pointer-events-auto w-10 h-10 rounded-full flex items-center justify-center text-white scale-90 group-hover:scale-100 hover:scale-105 hover:brightness-110 transition-all shadow-lg cursor-pointer"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {onRead ? <BookOpen className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}
            </button>
            {onRead && (
              <button
                type="button"
                onClick={() => onPlay(book.id)}
                title={t('mini.play')}
                aria-label={`${t('mini.play')} ${book.title}`}
                className="pointer-events-auto w-9 h-9 rounded-full flex items-center justify-center text-white bg-black/55 backdrop-blur-md border border-white/25 scale-90 group-hover:scale-100 hover:scale-105 hover:bg-black/75 transition-all shadow-lg cursor-pointer"
              >
                <Headphones className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="mt-2.5 flex-1 flex flex-col">
        <h3 className="font-semibold text-sm leading-snug line-clamp-2">
          <button
            type="button"
            onClick={openPrimary}
            className="text-left cursor-pointer hover:text-[var(--accent-text)] transition-colors"
          >
            {book.title}
          </button>
        </h3>
        <div className="flex items-center justify-between gap-1.5 mt-1">
          <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
            {book.author}
          </p>
          {cr && (
            <span
              className="text-[10px] px-1.5 py-0.5 rounded shrink-0"
              style={{ backgroundColor: 'var(--bg-elevated)', color: cr.tone }}
            >
              {t(cr.key)}
            </span>
          )}
        </div>
        {book.collections && book.collections.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1.5">
            {book.collections.slice(0, 2).map((col) => (
              <span
                key={col}
                className="text-[10px] px-1.5 py-0.5 rounded-full"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-text)',
                }}
              >
                {col}
              </span>
            ))}
          </div>
        )}

        {/* Mini Progress Bar */}
        <div className="mt-auto pt-2.5 space-y-1.5">
          <div
            className="flex items-center justify-between text-[11px]"
            style={{ color: 'var(--text-muted)' }}
          >
            <span className="truncate">
              {t('shelf.chaptersUnit', { n: book.chapters.length })} ·{' '}
              {formatDurationHuman(book.totalDurationSec, locale)}
            </span>
            <span className="font-tabular font-medium shrink-0 ml-1">{book.progress.percent}%</span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={book.progress.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={book.title}
            className="h-1 w-full rounded-full overflow-hidden"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{
                width: `${book.progress.percent}%`,
                background: 'linear-gradient(90deg, var(--accent) 0%, var(--brand-coral) 100%)',
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-1 pt-0.5 min-h-[26px]">
            <span className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
              {lastActivityLabel}
            </span>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={openPrimary}
                className="lg:hidden p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                style={{ color: 'var(--accent-text)' }}
                title={t('reader.openBtn')}
                aria-label={t('reader.openAria', { title: book.title })}
              >
                <BookOpen className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onEdit(book)}
                className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                style={{ color: 'var(--text-muted)' }}
                title={t('shelf.editTitle')}
                aria-label={t('shelf.editAria', { title: book.title })}
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-pressed={book.isFavorite}
                onClick={() => onToggleFavorite(book.id)}
                className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                style={{ color: book.isFavorite ? '#DC4C4C' : 'var(--text-muted)' }}
                title={book.isFavorite ? t('shelf.unfavorite') : t('shelf.favorite')}
                aria-label={book.isFavorite ? t('shelf.unfavorite') : t('shelf.favorite')}
              >
                <Heart
                  className={`w-3.5 h-3.5 ${book.isFavorite ? 'fill-current' : ''}`}
                />
              </button>
              {isConfirmingDelete ? (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onConfirmDelete(book.id)}
                    className="px-2 py-0.5 rounded text-[10px] font-medium text-white cursor-pointer"
                    style={{ backgroundColor: 'var(--danger)' }}
                  >
                    {t('shelf.confirm')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onCancelDelete()}
                    className="px-1.5 py-0.5 rounded text-[10px] cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {t('shelf.cancel')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onRequestDelete(book.id)}
                  className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                  style={{ color: 'var(--text-muted)' }}
                  title={t('shelf.removeTitle')}
                  aria-label={t('shelf.removeAria', { title: book.title })}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
});

export interface BookListRowProps extends BookCardBaseProps {
  batchMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (bookId: string) => void;
}

/** Compact list row for one book in the Reading shelf. */
export const BookListRow: React.FC<BookListRowProps> = React.memo(({
  book,
  isCurrent,
  batchMode = false,
  isSelected = false,
  onToggleSelect,
  t,
  locale,
  onPlay,
  onRead,
  onEdit,
  onToggleFavorite,
  isConfirmingDelete,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
}) => {
  const cr = book.copyrightStatus ? COPYRIGHT_BADGE[book.copyrightStatus] : null;
  const openPrimary = () => (onRead ? onRead(book.id) : onPlay(book.id));
  const lastActivityLabel = book.lastPlayedAt
    ? formatRelativeTime(book.lastPlayedAt, locale)
    : t('shelf.notReadYet');

  return (
    <article
      key={book.id}
      className="echo-cv-row rounded-2xl border p-2.5 sm:p-3.5 flex items-center gap-3 sm:gap-4 transition-all hover:border-[var(--border-strong)]"
      style={{
        backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--bg-surface)',
        borderColor: isSelected || isCurrent ? 'var(--accent)' : 'var(--border-subtle)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      {batchMode && onToggleSelect && (
        <button
          type="button"
          aria-pressed={isSelected}
          onClick={() => onToggleSelect(book.id)}
          aria-label={isSelected ? t('shelf.unselectBook') : t('shelf.selectBook')}
          className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 shadow-xs cursor-pointer"
          style={{
            backgroundColor: isSelected ? 'var(--accent)' : 'var(--bg-elevated)',
            color: isSelected ? '#fff' : 'var(--text-secondary)',
          }}
        >
          {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
        </button>
      )}
      <BookCover
        title={book.title}
        author={book.author}
        coverUrl={book.coverUrl}
        palette={book.coverPalette}
        size="sm"
      />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="font-semibold text-sm sm:text-base truncate">
            <button
              type="button"
              onClick={openPrimary}
              className="text-left cursor-pointer hover:text-[var(--accent-text)]"
            >
              {book.title}
            </button>
          </h3>
          <span
            className="px-2 py-0.5 rounded-full text-[10px] shrink-0"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-secondary)',
            }}
          >
            {t('shelf.chaptersUnit', { n: book.chapters.length })}
          </span>
          {cr && (
            <span
              className="px-2 py-0.5 rounded-full text-[10px] shrink-0"
              style={{ backgroundColor: 'var(--bg-elevated)', color: cr.tone }}
            >
              {t(cr.key)}
            </span>
          )}
        </div>
        <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
          {book.author} · {formatDurationHuman(book.totalDurationSec, locale)} ·{' '}
          {t('shelf.lastPlayed')}
          {lastActivityLabel}
        </p>
        <div className="mt-2 flex items-center gap-3 max-w-sm">
          <div
            role="progressbar"
            aria-valuenow={book.progress.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={book.title}
            className="flex-1 h-1.5 rounded-full overflow-hidden"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{
                width: `${book.progress.percent}%`,
                background: 'linear-gradient(90deg, var(--accent) 0%, var(--brand-coral) 100%)',
              }}
            />
          </div>
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {book.progress.percent}%
          </span>
        </div>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => onEdit(book)}
          className="hidden sm:inline-flex p-1.5 sm:p-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
          title={t('shelf.editInfoTitle')}
          aria-label={t('shelf.editAria', { title: book.title })}
        >
          <Pencil className="w-4 h-4" />
        </button>
        <button
          type="button"
          aria-pressed={book.isFavorite}
          onClick={() => onToggleFavorite(book.id)}
          className="p-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer"
          style={{ color: book.isFavorite ? '#DC4C4C' : 'var(--text-muted)' }}
          title={book.isFavorite ? t('shelf.unfavorite') : t('shelf.favorite')}
          aria-label={book.isFavorite ? t('shelf.unfavorite') : t('shelf.favorite')}
        >
          <Heart className={`w-4 h-4 ${book.isFavorite ? 'fill-current' : ''}`} />
        </button>
        {isConfirmingDelete ? (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => onConfirmDelete(book.id)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer"
              style={{ backgroundColor: 'var(--danger)' }}
            >
              {t('shelf.confirmDelete')}
            </button>
            <button
              type="button"
              onClick={() => onCancelDelete()}
              className="px-2 py-1.5 rounded-lg text-xs cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-secondary)',
              }}
            >
              {t('shelf.cancel')}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onRequestDelete(book.id)}
            className="p-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
            title={t('shelf.removeTitle')}
            aria-label={t('shelf.removeAria', { title: book.title })}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={openPrimary}
          aria-label={t('reader.openAria', { title: book.title })}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t('reader.openBtn')}</span>
        </button>
      </div>
    </article>
  );
});
