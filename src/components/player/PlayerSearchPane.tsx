import type React from 'react';
import { Loader2, Search } from 'lucide-react';
import type { Book } from '../../types/book';

export interface InBookSearchHit {
  chapterIndex: number;
  chapterTitle: string;
  sentenceIndex: number;
  text: string;
}

interface PlayerSearchPaneProps {
  book: Book;
  query: string;
  isSearching: boolean;
  hasSearched: boolean;
  hits: InBookSearchHit[];
  locale: 'zh' | 'en';
  onQueryChange: (q: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onJumpHit: (hit: InBookSearchHit) => void;
}

export const PlayerSearchPane: React.FC<PlayerSearchPaneProps> = ({
  book,
  query,
  isSearching,
  hasSearched,
  hits,
  locale,
  onQueryChange,
  onSubmit,
  onJumpHit,
}) => {
  const isEn = locale === 'en';
  return (
    <div className="max-w-2xl mx-auto space-y-4 pb-12">
      <form onSubmit={onSubmit} className="flex items-center gap-2">
        <div
          className="flex items-center gap-2 px-3 py-2 rounded-xl border flex-1"
          style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={
              isEn
                ? 'Search keywords across all chapters...'
                : '输入关键词，跨全书所有章节精准搜词跳读...'
            }
            className="bg-transparent text-xs sm:text-sm outline-none w-full"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>
        <button
          type="submit"
          disabled={isSearching}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          {isSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
          <span>{isEn ? 'Search' : '全书搜索'}</span>
        </button>
      </form>

      {isSearching ? (
        <div className="py-12 flex flex-col items-center gap-2">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--accent)]" />
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {isEn
              ? `Searching all ${book.chapters.length} chapters of "${book.title}"...`
              : `正在检索《${book.title}》全部 ${book.chapters.length} 个章节...`}
          </span>
        </div>
      ) : !hasSearched ? (
        <div className="py-14 text-center space-y-1.5">
          <Search className="w-9 h-9 mx-auto opacity-30" />
          <p className="text-sm font-medium">{isEn ? 'In-Book Full-Text Search' : '书内全文检索'}</p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {isEn
              ? 'Find characters, quotes, or phrases across every chapter and jump straight to playback'
              : '支持跨所有章节搜索人物名、金句或关键词，点击命中段落直接跳转朗读'}
          </p>
        </div>
      ) : hits.length === 0 ? (
        <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
          {isEn
            ? `No sentences matching "${query}" in "${book.title}"`
            : `在《${book.title}》文稿中未找到包含 “${query}” 的句子（纯音频无文稿书籍无法全文搜词）`}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {isEn
              ? `${hits.length} matches${hits.length >= 120 ? ' (first 120 shown)' : ''} — click to jump:`
              : `共命中 ${hits.length} 处${hits.length >= 120 ? '（仅展示前 120 条）' : ''}，点击直接跳转朗读：`}
          </div>
          {hits.map((hit, i) => (
            <button
              key={`${hit.chapterIndex}:${hit.sentenceIndex}:${i}`}
              type="button"
              onClick={() => onJumpHit(hit)}
              className="w-full text-left p-3.5 rounded-2xl border space-y-1 hover:border-[var(--accent)] transition-colors cursor-pointer"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold" style={{ color: 'var(--accent)' }}>
                  {isEn ? `Ch ${hit.chapterIndex + 1}` : `第 ${hit.chapterIndex + 1} 章`} · {hit.chapterTitle}
                </span>
                <span className="font-tabular" style={{ color: 'var(--text-muted)' }}>
                  {isEn ? `Line ${hit.sentenceIndex + 1}` : `第 ${hit.sentenceIndex + 1} 句`}
                </span>
              </div>
              <p className="text-xs sm:text-sm leading-relaxed font-serif-editorial line-clamp-3">
                {hit.text}
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
