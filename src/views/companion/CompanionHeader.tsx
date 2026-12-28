import type React from 'react';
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
<div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
  <div>
    <h2 className="font-serif-editorial text-2xl font-bold flex items-center gap-2">
      <Brain className="w-6 h-6 text-[var(--accent)]" />
      <span>{isEn ? 'AI Reading Companion' : 'AI 智能伴读'}</span>
    </h2>
    <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
      {isEn
        ? 'Built-in 100% offline extractive analysis (zero API) or connect local Ollama / LM Studio / OpenAI-compatible LLMs. Strictly distinguishes verbatim quotes from AI synthesis.'
        : '默认内置 100% 离线原文抽取分析（零 API），也可接入本地 Ollama / LM Studio 或兼容大模型；所有结果严格区分「📖 原文引用」与「✨ AI 生成」。'}
    </p>
  </div>

  <div className="flex flex-wrap items-center gap-2">
    <select
      value={book.id}
      onChange={(e) => onSelectBook(e.target.value)}
      className="px-3 py-2 rounded-xl border text-xs font-medium outline-none max-w-[200px]"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
        color: 'var(--text-primary)',
      }}
    >
      {books.map((b) => (
        <option key={b.id} value={b.id}>
          {isEn ? b.title : `《${b.title}》`}
        </option>
      ))}
    </select>

    <button
      type="button"
      onClick={onToggleModelConfig}
      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer"
      style={{
        backgroundColor:
          settings.aiConfig.provider === 'openai-compat'
            ? 'var(--accent-soft)'
            : 'var(--bg-surface)',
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
          ? `${isEn ? 'LLM: ' : '大模型：'}${settings.aiConfig.model}`
          : isEn
            ? 'Mode: Offline Extractive'
            : '当前：纯离线模式'}
      </span>
    </button>
  </div>
</div>
);
