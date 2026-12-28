import type React from 'react';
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
      <span>{isEn ? 'Audiobook Production Studio' : '有声书制作工坊'}</span>
    </h2>
    <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
      {isEn
        ? 'Clean chapter text, batch-synthesize speech with pause/resume/cache, and export tagged MP3 / M4B packages with cover art & chapters.'
        : '章节文本清洗、批量语音合成（暂停/恢复/重试/缓存）与带封面及章节元数据的 MP3 / M4B 制作包导出。'}
    </p>
  </div>
  <div className="flex items-center gap-2">
    <label className="text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>
      {isEn ? 'Target Book:' : '目标书籍：'}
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
          {isEn
            ? `${b.title} (${b.chapters.length} ch)`
            : `《${b.title}》（${b.chapters.length} 章）`}
        </option>
      ))}
    </select>
  </div>
</div>
);
