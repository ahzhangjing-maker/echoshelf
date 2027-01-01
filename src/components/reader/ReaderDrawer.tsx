import React, { useEffect, useRef } from 'react';
import { BookOpen, Download, Highlighter, Loader2, Search, Trash2, X } from 'lucide-react';
import type { I18nKey } from '../../i18n';
import {
  HIGHLIGHT_PALETTE,
  type ReaderHighlight,
  type ReaderThemeTokens,
} from '../../reader/readerPrefs';
import type { Book } from '../../types/book';

export interface ReaderSearchHit {
  chapterIndex: number;
  chapterTitle: string;
  paragraphIndex: number;
  text: string;
}

interface ReaderDrawerProps {
  book: Book;
  chapterIndex: number;
  drawerTab: 'toc' | 'highlights' | 'search';
  onChangeTab: (tab: 'toc' | 'highlights' | 'search') => void;
  onClose: () => void;
  tocQuery: string;
  onChangeTocQuery: (q: string) => void;
  visibleChapters: { ch: Book['chapters'][number]; idx: number }[];
  highlights: ReaderHighlight[];
  onExportHighlightsMd: () => void;
  onExportHighlightsObsidian?: () => void;
  onRemoveHighlight: (chapterIndex: number, paragraphIndex: number) => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  searching: boolean;
  searchRan: boolean;
  searchHits: ReaderSearchHit[];
  onRunSearch: () => void;
  onGoToChapter: (
    idx: number,
    opts?: { jumpPara?: number; startAtEnd?: boolean; fromSearchHitIndex?: number }
  ) => void;
  tokens: ReaderThemeTokens;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
}

function renderMatchSnippet(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const lower = text.toLowerCase();
  const idx = lower.indexOf(q.toLowerCase());
  if (idx < 0) return text;
  const start = Math.max(0, idx - 26);
  const end = Math.min(text.length, idx + q.length + 54);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  return (
    <>
      {prefix}
      {text.slice(start, idx)}
      <mark className="px-0.5 rounded bg-amber-300/60 text-inherit font-semibold">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length, end)}
      {suffix}
    </>
  );
}

export const ReaderDrawer: React.FC<ReaderDrawerProps> = React.memo(
  ({
    book,
    chapterIndex,
    drawerTab,
    onChangeTab,
    onClose,
    tocQuery,
    onChangeTocQuery,
    visibleChapters,
    highlights,
    onExportHighlightsMd,
    onExportHighlightsObsidian,
    onRemoveHighlight,
    searchQuery,
    onChangeSearchQuery,
    searchInputRef,
    searching,
    searchRan,
    searchHits,
    onRunSearch,
    onGoToChapter,
    tokens,
    t,
  }) => {
  const activeTocBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (drawerTab !== 'toc' || tocQuery.trim()) return;
    activeTocBtnRef.current?.scrollIntoView?.({ block: 'center', behavior: 'instant' });
  }, [drawerTab, chapterIndex, tocQuery]);

  return (
    <aside
      className="absolute inset-y-0 left-0 z-20 w-72 sm:w-80 border-r flex flex-col shadow-2xl"
      style={{ backgroundColor: tokens.surface, borderColor: tokens.border }}
    >
      <div
        className="p-2.5 border-b flex items-center justify-between gap-2"
        style={{ borderColor: tokens.border }}
      >
        <div
          className="grid grid-cols-3 gap-1 p-0.5 rounded-xl border flex-1"
          style={{ borderColor: tokens.border, backgroundColor: tokens.bg }}
        >
          <button
            type="button"
            aria-pressed={drawerTab === 'toc'}
            onClick={() => onChangeTab('toc')}
            className="py-1 rounded-lg text-[11px] font-medium cursor-pointer truncate px-1"
            style={
              drawerTab === 'toc'
                ? { backgroundColor: 'var(--accent)', color: '#fff' }
                : { color: tokens.muted }
            }
          >
            {t('reader.tabToc')} ({book.chapters.length})
          </button>
          <button
            type="button"
            aria-pressed={drawerTab === 'highlights'}
            onClick={() => onChangeTab('highlights')}
            className="py-1 rounded-lg text-[11px] font-medium cursor-pointer truncate px-1"
            style={
              drawerTab === 'highlights'
                ? { backgroundColor: 'var(--accent)', color: '#fff' }
                : { color: tokens.muted }
            }
          >
            {t('reader.tabHighlights')} ({highlights.length})
          </button>
          <button
            type="button"
            aria-pressed={drawerTab === 'search'}
            onClick={() => onChangeTab('search')}
            className="py-1 rounded-lg text-[11px] font-medium cursor-pointer truncate px-1"
            style={
              drawerTab === 'search'
                ? { backgroundColor: 'var(--accent)', color: '#fff' }
                : { color: tokens.muted }
            }
          >
            {t('reader.tabSearch')}
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('reader.close')}
          className="p-1 rounded-lg cursor-pointer shrink-0"
          style={{ color: tokens.muted }}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {drawerTab === 'toc' && (
        <>
          <div className="p-2.5 border-b" style={{ borderColor: tokens.border }}>
            <div
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs"
              style={{ backgroundColor: tokens.bg, borderColor: tokens.border }}
            >
              <Search className="w-3.5 h-3.5 shrink-0" style={{ color: tokens.muted }} />
              <input
                type="text"
                value={tocQuery}
                onChange={(e) => onChangeTocQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && tocQuery) {
                    e.stopPropagation();
                    onChangeTocQuery('');
                  }
                }}
                placeholder={t('reader.tocSearch')}
                aria-label={t('reader.tocSearch')}
                className="bg-transparent outline-none w-full min-w-0"
                style={{ color: tokens.text }}
              />
              {tocQuery && (
                <button
                  type="button"
                  aria-label={t('reader.clearTocSearch')}
                  onClick={() => onChangeTocQuery('')}
                  className="p-0.5 rounded-full hover:bg-black/10 cursor-pointer shrink-0"
                  style={{ color: tokens.muted }}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
            {visibleChapters.map(({ ch, idx }) => {
              const active = idx === chapterIndex;
              return (
                <button
                  key={ch.id}
                  ref={active ? activeTocBtnRef : undefined}
                  type="button"
                  aria-current={active ? 'true' : undefined}
                  onClick={() => onGoToChapter(idx)}
                  className="w-full text-left px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer flex items-center justify-between gap-2"
                  style={
                    active
                      ? {
                          backgroundColor: tokens.accentSoft,
                          color: 'var(--accent-text)',
                          fontWeight: 600,
                        }
                      : { color: tokens.text }
                  }
                >
                  <span className="truncate">
                    <span className="font-mono opacity-55 mr-1.5">{idx + 1}.</span>
                    {ch.title}
                  </span>
                  {active && <BookOpen className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
        </>
      )}

      {drawerTab === 'highlights' && (
        <>
          {highlights.length > 0 && (
            <div
              className="px-2.5 py-2 border-b flex items-center justify-between gap-2"
              style={{ borderColor: tokens.border }}
            >
              <span className="text-[11px]" style={{ color: tokens.muted }}>
                {highlights.length}
              </span>
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onExportHighlightsMd}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-opacity hover:opacity-85"
                  style={{
                    backgroundColor: tokens.bg,
                    color: tokens.text,
                    border: `1px solid ${tokens.border}`,
                  }}
                >
                  <Download className="w-3 h-3 text-[var(--accent-text)]" />
                  <span>{t('reader.exportNotesMd')}</span>
                </button>
                {onExportHighlightsObsidian && (
                  <button
                    type="button"
                    onClick={onExportHighlightsObsidian}
                    title="Obsidian Callout Markdown"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-opacity hover:opacity-85"
                    style={{
                      backgroundColor: tokens.bg,
                      color: tokens.text,
                      border: `1px solid ${tokens.border}`,
                    }}
                  >
                    <Download className="w-3 h-3 text-[var(--brand-coral)]" />
                    <span>Obsidian</span>
                  </button>
                )}
              </div>
            </div>
          )}
          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {highlights.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2">
                <Highlighter
                  className="w-7 h-7 mx-auto opacity-40"
                  style={{ color: tokens.muted }}
                />
                <p className="text-xs leading-relaxed" style={{ color: tokens.muted }}>
                  {t('reader.noHighlights')}
                </p>
              </div>
            ) : (
              highlights.map((hl) => {
                const pal = HIGHLIGHT_PALETTE[hl.color];
                const chTitle =
                  book.chapters[hl.chapterIndex]?.title || `#${hl.chapterIndex + 1}`;
                return (
                  <div
                    key={hl.id}
                    className="rounded-xl border p-2.5 space-y-1.5 transition-colors"
                    style={{
                      backgroundColor: tokens.bg,
                      borderColor: tokens.border,
                      borderLeft: `3px solid ${pal.border}`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onGoToChapter(hl.chapterIndex, { jumpPara: hl.paragraphIndex })
                        }
                        className="text-[11px] font-medium truncate text-left cursor-pointer hover:underline"
                        style={{ color: tokens.muted }}
                      >
                        {chTitle}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveHighlight(hl.chapterIndex, hl.paragraphIndex)}
                        aria-label={t('reader.highlightClear')}
                        className="p-1 rounded-md cursor-pointer opacity-60 hover:opacity-100 shrink-0"
                        style={{ color: tokens.muted }}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onGoToChapter(hl.chapterIndex, { jumpPara: hl.paragraphIndex })
                      }
                      className="block w-full text-left text-xs leading-relaxed line-clamp-3 cursor-pointer"
                      style={{ color: tokens.text }}
                    >
                      {hl.text}
                    </button>
                    {hl.note && (
                      <div
                        className="text-[11px] rounded-lg px-2 py-1.5 leading-relaxed"
                        style={{
                          backgroundColor: tokens.surface,
                          color: tokens.text,
                          borderLeft: `2px solid var(--accent)`,
                        }}
                      >
                        {hl.note}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {drawerTab === 'search' && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onRunSearch();
            }}
            className="p-2.5 border-b flex items-center gap-1.5"
            style={{ borderColor: tokens.border }}
          >
            <div
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs flex-1 min-w-0"
              style={{ backgroundColor: tokens.bg, borderColor: tokens.border }}
            >
              <Search className="w-3.5 h-3.5 shrink-0" style={{ color: tokens.muted }} />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => onChangeSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && searchQuery) {
                    e.stopPropagation();
                    onChangeSearchQuery('');
                  }
                }}
                placeholder={t('reader.searchPlaceholder')}
                aria-label={t('reader.searchPlaceholder')}
                className="bg-transparent outline-none w-full min-w-0"
                style={{ color: tokens.text }}
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label={t('reader.clearFullTextSearch')}
                  onClick={() => onChangeSearchQuery('')}
                  className="p-0.5 rounded-full hover:bg-black/10 cursor-pointer shrink-0"
                  style={{ color: tokens.muted }}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={searching || !searchQuery.trim()}
              className="px-2.5 py-1.5 rounded-xl text-xs font-medium text-white cursor-pointer disabled:opacity-40 shrink-0"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {t('reader.searchAction')}
            </button>
          </form>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {searching ? (
              <div className="py-12 flex flex-col items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--accent-text)' }} />
                <span className="text-xs" style={{ color: tokens.muted }}>
                  {t('reader.searching')}
                </span>
              </div>
            ) : !searchRan ? (
              <div className="py-12 px-4 text-center space-y-2">
                <Search className="w-7 h-7 mx-auto opacity-40" style={{ color: tokens.muted }} />
                <p className="text-xs leading-relaxed" style={{ color: tokens.muted }}>
                  {t('reader.searchEmptyHint')}
                </p>
              </div>
            ) : searchHits.length === 0 ? (
              <div className="py-12 px-4 text-center text-xs" style={{ color: tokens.muted }}>
                {t('reader.searchNoMatches')}
              </div>
            ) : (
              <>
                <div className="text-[11px] px-1" style={{ color: tokens.muted }}>
                  {t('reader.searchMatchCount', { count: searchHits.length })}
                </div>
                {searchHits.map((hit, idx) => (
                  <button
                    key={`${hit.chapterIndex}-${hit.paragraphIndex}-${idx}`}
                    type="button"
                    onClick={() =>
                      onGoToChapter(hit.chapterIndex, {
                        jumpPara: hit.paragraphIndex,
                        fromSearchHitIndex: idx,
                      })
                    }
                    className="w-full text-left rounded-xl border p-2.5 space-y-1 cursor-pointer transition-colors hover:opacity-90"
                    style={{
                      backgroundColor: tokens.bg,
                      borderColor: tokens.border,
                    }}
                  >
                    <div
                      className="text-[11px] font-medium truncate"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      {hit.chapterIndex + 1}. {hit.chapterTitle}
                    </div>
                    <div className="text-xs leading-relaxed" style={{ color: tokens.text }}>
                      {renderMatchSnippet(hit.text, searchQuery)}
                    </div>
                  </button>
                ))}
              </>
            )}
          </div>
        </>
      )}
    </aside>
  );
});
