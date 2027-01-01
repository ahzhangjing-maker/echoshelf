import type React from 'react';
import { translate } from '../../i18n/index';
import { Wrench } from 'lucide-react';
import type { Book } from '../../types/book';

interface StudioHeaderProps {
  isEn: boolean;
  book: Book;
  books: Book[];
  onSelectBook: (bookId: string) => void;
}

/** Title, description and target-book picker of the production studio. */
export const StudioHeader: React.FC<StudioHeaderProps> = ({ isEn, book, books, onSelectBook }) => (
<section
  className="relative overflow-hidden rounded-3xl border p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
  style={{
    backgroundColor: 'var(--bg-surface)',
    borderColor: 'var(--border-subtle)',
    boxShadow: 'var(--shadow-card)',
  }}
>
  <div
    aria-hidden="true"
    className="absolute inset-x-0 top-0 h-[3px]"
    style={{
      background: 'linear-gradient(90deg, var(--brand-indigo-i2, var(--accent)), var(--brand-coral, #FF622E))',
    }}
  />
  <div className="flex items-start gap-3.5 min-w-0">
    <div
      className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
    >
      <Wrench className="w-5 h-5" />
    </div>
    <div className="min-w-0">
      <h2 className="font-serif-editorial text-xl sm:text-2xl font-bold leading-tight">
        {translate(isEn ? 'en' : 'zh', 'studioHdr.audiobookProductionStudio')}
      </h2>
      <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
        {translate(isEn ? 'en' : 'zh', 'studioHdr.cleanChapterTextBatchSynthesize')}
      </p>
    </div>
  </div>
  <div className="flex items-center gap-2 shrink-0">
    <label className="text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>
      {translate(isEn ? 'en' : 'zh', 'studioHdr.targetBook')}
    </label>
    <select
      aria-label={translate(isEn ? 'en' : 'zh', 'studioHdr.targetBook')}
      value={book.id}
      onChange={(e) => onSelectBook(e.target.value)}
      className="px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium outline-none max-w-[240px]"
      style={{
        backgroundColor: 'var(--bg-app)',
        borderColor: 'var(--border-subtle)',
        color: 'var(--text-primary)',
      }}
    >
      {books.map((b) => (
        <option key={b.id} value={b.id}>
          {translate(isEn ? 'en' : 'zh', 'studioHdr.ch', { p0: b.title, p1: b.chapters.length })}
        </option>
      ))}
    </select>
  </div>
</section>
);
