import type React from 'react';
import { translate } from '../../i18n/index';
import { Brain, Settings2 } from 'lucide-react';
import type { Book, PlayerSettings } from '../../types/book';

interface CompanionHeaderProps {
  isEn: boolean;
  book: Book;
  books: Book[];
  onSelectBook: (bookId: string) => void;
  settings: PlayerSettings;
  onToggleModelConfig: () => void;
}

/** Title, book picker and LLM-mode toggle of the AI Companion page. */
export const CompanionHeader: React.FC<CompanionHeaderProps> = ({
  isEn,
  book,
  books,
  onSelectBook,
  settings,
  onToggleModelConfig,
}) => (
<section
  className="relative overflow-hidden rounded-3xl border p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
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
      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
    >
      <Brain className="w-5 h-5" />
    </div>
    <div className="min-w-0">
      <h2 className="font-serif-editorial text-xl sm:text-2xl font-bold leading-tight">
        {translate(isEn ? 'en' : 'zh', 'compHdr.aiReadingCompanion')}
      </h2>
      <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
        {translate(isEn ? 'en' : 'zh', 'compHdr.builtIn100OfflineExtractive')}
      </p>
    </div>
  </div>

  <div className="flex flex-wrap items-center gap-2 shrink-0">
    <select
      value={book.id}
      onChange={(e) => onSelectBook(e.target.value)}
      className="px-3 py-2 rounded-xl border text-xs font-medium outline-none max-w-[200px]"
      style={{
        backgroundColor: 'var(--bg-app)',
        borderColor: 'var(--border-subtle)',
        color: 'var(--text-primary)',
      }}
    >
      {books.map((b) => (
        <option key={b.id} value={b.id}>
          {translate(isEn ? 'en' : 'zh', 'fmt.bookTitle', { name: b.title })}
        </option>
      ))}
    </select>

    <button
      type="button"
      onClick={onToggleModelConfig}
      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors hover:border-[var(--accent)]"
      style={{
        backgroundColor:
          settings.aiConfig.provider === 'openai-compat'
            ? 'var(--accent-soft)'
            : 'var(--bg-app)',
        borderColor:
          settings.aiConfig.provider === 'openai-compat'
            ? 'var(--accent)'
            : 'var(--border-subtle)',
        color:
          settings.aiConfig.provider === 'openai-compat'
            ? 'var(--accent)'
            : 'var(--text-primary)',
      }}
    >
      <Settings2 className="w-3.5 h-3.5" />
      <span>
        {settings.aiConfig.provider === 'openai-compat'
          ? `${translate(isEn ? 'en' : 'zh', 'compHdr.llm')}${settings.aiConfig.model}`
          : translate(isEn ? 'en' : 'zh', 'compHdr.modeOfflineExtractive')}
      </span>
    </button>
  </div>
</section>
);
