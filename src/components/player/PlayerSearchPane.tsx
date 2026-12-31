import type { ResolvedLocale } from '../../i18n';
import React from 'react';
import { translate } from '../../i18n/index';
import { Loader2, Search, X } from 'lucide-react';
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
  locale: ResolvedLocale;
  onQueryChange: (q: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onJumpHit: (hit: InBookSearchHit) => void;
}

export const PlayerSearchPane: React.FC<PlayerSearchPaneProps> = React.memo(
  ({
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
  return (
    <div className="max-w-2xl mx-auto space-y-4 pb-12">
      <form onSubmit={onSubmit} className="flex items-center gap-2">
        <div
          className="flex items-center gap-2 px-3 py-2 rounded-xl border flex-1 focus-within:border-[var(--accent)]"
          style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && query) {
                e.stopPropagation();
                onQueryChange('');
              }
            }}
            aria-label={translate(locale, 'pSearch.searchKeywordsAcrossAllChapters')}
            placeholder={
              translate(locale, 'pSearch.searchKeywordsAcrossAllChapters')
            }
            className="bg-transparent text-xs sm:text-sm outline-none w-full"
            style={{ color: 'var(--text-primary)' }}
          />
          {query && (
            <button
              type="button"
              aria-label={translate(locale, 'pal.clearSearch')}
              onClick={() => onQueryChange('')}
              className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={isSearching}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          {isSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
          <span>{translate(locale, 'pSearch.search')}</span>
        </button>
      </form>

      {isSearching ? (
        <div className="py-12 flex flex-col items-center gap-2">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-text)]" />
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {translate(locale, 'pSearch.searchingAllChaptersOf', { p0: book.chapters.length, p1: book.title })}
          </span>
        </div>
      ) : !hasSearched ? (
        <div className="py-14 text-center space-y-1.5">
          <Search className="w-9 h-9 mx-auto opacity-30" />
          <p className="text-sm font-medium">{translate(locale, 'pSearch.inBookFullTextSearch')}</p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {translate(locale, 'pSearch.findCharactersQuotesOrPhrases')}
          </p>
        </div>
      ) : hits.length === 0 ? (
        <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
          {translate(locale, 'pSearch.noSentencesMatchingIn', { p0: query, p1: book.title })}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {translate(locale, 'pSearch.matches', {
                count: hits.length,
                truncated: hits.length >= 120 ? translate(locale, 'pSearch.first120') : '',
              })}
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
                <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>
                  {translate(locale, 'pSearch.ch', { p0: hit.chapterIndex + 1 })} · {hit.chapterTitle}
                </span>
                <span className="font-tabular" style={{ color: 'var(--text-muted)' }}>
                  {translate(locale, 'pNotes.line', { p0: hit.sentenceIndex + 1 })}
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
});
