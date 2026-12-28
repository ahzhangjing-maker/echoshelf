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
<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
  <div>
    <h2 className="font-serif-editorial text-2xl font-bold flex items-center gap-2">
      <Wrench className="w-6 h-6 text-[var(--accent)]" />
      <span>{translate(isEn ? 'en' : 'zh', 'studioHdr.audiobookProductionStudio')}</span>
    </h2>
    <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
      {translate(isEn ? 'en' : 'zh', 'studioHdr.cleanChapterTextBatchSynthesize')}
    </p>
  </div>
  <div className="flex items-center gap-2">
    <label className="text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>
      {translate(isEn ? 'en' : 'zh', 'studioHdr.targetBook')}
    </label>
    <select
      value={book.id}
      onChange={(e) => onSelectBook(e.target.value)}
      className="px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium outline-none max-w-[240px]"
      style={{
        backgroundColor: 'var(--bg-surface)',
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
</div>
);
