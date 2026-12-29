import type React from 'react';
import { translate } from '../i18n/index';
import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Copy,
  Download,
  Highlighter,
  Play,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { exportNotesToMarkdown, formatTime } from '../utils/format';
import { copyTextToClipboard, exportTextFile } from '../utils/exportHelper';
import { QuoteCardModal, type QuoteCardPayload } from '../components/QuoteCardModal';
import {
  exportAllHighlightsToMarkdown,
  HIGHLIGHT_PALETTE,
  type HighlightColor,
  loadAllHighlights,
  type ReaderHighlight,
  removeParagraphHighlight,
  setPendingReaderJump,
} from '../reader/readerPrefs';

const COLOR_FILTER_OPTIONS: {
  color: HighlightColor;
  labelKey:
    | 'reader.highlightYellow'
    | 'reader.highlightGreen'
    | 'reader.highlightPink'
    | 'reader.highlightBlue';
}[] = [
  { color: 'yellow', labelKey: 'reader.highlightYellow' },
  { color: 'green', labelKey: 'reader.highlightGreen' },
  { color: 'pink', labelKey: 'reader.highlightPink' },
  { color: 'blue', labelKey: 'reader.highlightBlue' },
];

export const NotesView: React.FC = () => {
  const {
    notes,
    books,
    deleteNote,
    jumpToNote,
    openBookReader,
    readerBookId,
    showToast,
    resolvedLocale,
  } = useEchoShelf();
  const [activeTab, setActiveTab] = useState<'bookmarks' | 'highlights'>('bookmarks');
  const [selectedBookId, setSelectedBookId] = useState<string>('all');
  const [selectedColor, setSelectedColor] = useState<'all' | HighlightColor>('all');
  const [query, setQuery] = useState('');
  const [quoteCard, setQuoteCard] = useState<QuoteCardPayload | null>(null);
  const [allHighlights, setAllHighlights] = useState<ReaderHighlight[]>(() => loadAllHighlights());

  // Refresh highlights whenever reader closes or opens
  useEffect(() => {
    setAllHighlights(loadAllHighlights());
  }, [readerBookId]);

  const bookMap = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  const noteCountByBookId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of notes) {
      counts.set(n.bookId, (counts.get(n.bookId) ?? 0) + 1);
    }
    return counts;
  }, [notes]);

  const highlightCountByBookId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const h of allHighlights) {
      counts.set(h.bookId, (counts.get(h.bookId) ?? 0) + 1);
    }
    return counts;
  }, [allHighlights]);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes.filter((n) => {
      if (selectedBookId !== 'all' && n.bookId !== selectedBookId) return false;
      if (!q) return true;
      return (
        n.bookTitle.toLowerCase().includes(q) ||
        n.excerpt.toLowerCase().includes(q) ||
        n.note.toLowerCase().includes(q) ||
        (n.tag && n.tag.toLowerCase().includes(q))
      );
    });
  }, [notes, query, selectedBookId]);

  const filteredHighlights = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allHighlights.filter((hl) => {
      if (selectedBookId !== 'all' && hl.bookId !== selectedBookId) return false;
      if (selectedColor !== 'all' && hl.color !== selectedColor) return false;
      if (!q) return true;
      const matchedBook = bookMap.get(hl.bookId);
      const bookTitle = matchedBook?.title ?? '';
      const chTitle = matchedBook?.chapters[hl.chapterIndex]?.title ?? '';
      return (
        hl.text.toLowerCase().includes(q) ||
        (hl.note && hl.note.toLowerCase().includes(q)) ||
        bookTitle.toLowerCase().includes(q) ||
        chTitle.toLowerCase().includes(q)
      );
    });
  }, [allHighlights, bookMap, query, selectedBookId, selectedColor]);

  const activeExportCount =
    activeTab === 'bookmarks' ? filteredNotes.length : filteredHighlights.length;

  const handleExportMarkdown = async () => {
    if (activeTab === 'highlights') {
      if (filteredHighlights.length === 0) {
        showToast(translate(resolvedLocale, 'notes.noHighlightsToExport'));
        return;
      }
      const md = exportAllHighlightsToMarkdown(books, filteredHighlights, resolvedLocale);
      const filename = `echoshelf-highlights-${new Date().toISOString().slice(0, 10)}.md`;
      const result = await exportTextFile(filename, md, 'text/markdown;charset=utf-8');
      if (result === 'cancelled') return;
      showToast(
        translate(
          resolvedLocale,
          result === 'copied' ? 'notes.copiedHighlightsMd' : 'notes.exportedHighlightsMd',
          { p0: filteredHighlights.length }
        ),
        'success'
      );
      return;
    }

    if (filteredNotes.length === 0) {
      showToast(translate(resolvedLocale, 'notes.noBookmarksToExportYet'));
      return;
    }
    const md = exportNotesToMarkdown(filteredNotes);
    const filename = `echoshelf-notes-${new Date().toISOString().slice(0, 10)}.md`;
    const result = await exportTextFile(filename, md, 'text/markdown;charset=utf-8');
    if (result === 'cancelled') return;
    if (result === 'copied') {
      showToast(
        translate(resolvedLocale, 'notes.copiedMarkdownNotesToClipboard', { p0: filteredNotes.length })
      );
    } else if (result === 'shared') {
      showToast(
        translate(resolvedLocale, 'notes.sharedNotes', { p0: filteredNotes.length })
      );
    } else {
      showToast(
        translate(resolvedLocale, 'notes.exportedNotesAsMarkdown', { p0: filteredNotes.length })
      );
    }
  };

  const handleCopyMarkdown = async () => {
    if (activeTab === 'highlights') {
      if (filteredHighlights.length === 0) {
        showToast(translate(resolvedLocale, 'notes.noHighlightsToExport'));
        return;
      }
      const md = exportAllHighlightsToMarkdown(books, filteredHighlights, resolvedLocale);
      const ok = await copyTextToClipboard(md);
      showToast(
        ok
          ? translate(resolvedLocale, 'notes.copiedHighlightsMd', { p0: filteredHighlights.length })
          : translate(resolvedLocale, 'notes.copyFailedPleaseRetry')
      );
      return;
    }

    if (filteredNotes.length === 0) {
      showToast(translate(resolvedLocale, 'notes.noBookmarksToCopyYet'));
      return;
    }
    const md = exportNotesToMarkdown(filteredNotes);
    const ok = await copyTextToClipboard(md);
    showToast(
      ok
        ? translate(resolvedLocale, 'notes.copiedMarkdownNotes', { p0: filteredNotes.length })
        : translate(resolvedLocale, 'notes.copyFailedPleaseRetry')
    );
  };

  const handleDeleteHighlight = (hl: ReaderHighlight) => {
    removeParagraphHighlight(hl.bookId, hl.chapterIndex, hl.paragraphIndex);
    setAllHighlights(loadAllHighlights());
  };

  const handleOpenHighlightInReader = (hl: ReaderHighlight) => {
    setPendingReaderJump({
      bookId: hl.bookId,
      chapterIndex: hl.chapterIndex,
      paragraphIndex: hl.paragraphIndex,
    });
    openBookReader(hl.bookId);
  };

  return (
    <div className="space-y-6 pb-32 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-serif-editorial text-2xl font-bold">
            {translate(resolvedLocale, 'notes.bookmarksListeningNotes')}
          </h2>
          <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            {translate(resolvedLocale, 'notes.jumpStraightBackToAny')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyMarkdown()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
          >
            <Copy className="w-4 h-4" />
            <span>{translate(resolvedLocale, 'notes.copyMarkdown')}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportMarkdown()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer hover:opacity-95"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Download className="w-4 h-4" />
            <span>
              {translate(resolvedLocale, 'notes.exportMarkdown', { p0: activeExportCount })}
            </span>
          </button>
        </div>
      </div>

      {/* Mode Switcher: Audio Bookmarks vs Cross-Book Reading Highlights */}
      <div
        className="inline-flex items-center gap-1 p-1 rounded-2xl border"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        <button
          type="button"
          onClick={() => setActiveTab('bookmarks')}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-medium cursor-pointer transition-colors"
          style={
            activeTab === 'bookmarks'
              ? { backgroundColor: 'var(--accent)', color: '#fff' }
              : { color: 'var(--text-secondary)' }
          }
        >
          <Bookmark className="w-3.5 h-3.5" />
          <span>{translate(resolvedLocale, 'notes.tabBookmarks')}</span>
          <span className="text-[11px] font-tabular opacity-80">({notes.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('highlights')}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-medium cursor-pointer transition-colors"
          style={
            activeTab === 'highlights'
              ? { backgroundColor: 'var(--accent)', color: '#fff' }
              : { color: 'var(--text-secondary)' }
          }
        >
          <Highlighter className="w-3.5 h-3.5" />
          <span>{translate(resolvedLocale, 'notes.tabHighlights')}</span>
          <span className="text-[11px] font-tabular opacity-80">({allHighlights.length})</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <select
            value={selectedBookId}
            onChange={(e) => setSelectedBookId(e.target.value)}
            className="px-3.5 py-2 rounded-xl border text-sm outline-none"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">
              {translate(resolvedLocale, 'notes.allBooks', {
                p0: activeTab === 'bookmarks' ? notes.length : allHighlights.length,
              })}
            </option>
            {books.map((b) => {
              const count =
                activeTab === 'bookmarks'
                  ? (noteCountByBookId.get(b.id) ?? 0)
                  : (highlightCountByBookId.get(b.id) ?? 0);
              if (count === 0) return null;
              return (
                <option key={b.id} value={b.id}>
                  {translate(resolvedLocale, 'notes.label', { p0: b.title, p1: count })}
                </option>
              );
            })}
          </select>

          <div
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl border flex-1 transition-colors focus-within:border-[var(--accent)]"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={translate(resolvedLocale, 'notes.searchQuotesPersonalNotesOr')}
              className="bg-transparent text-sm outline-none w-full"
              style={{ color: 'var(--text-primary)' }}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={translate(resolvedLocale, 'shelf.cancel')}
                className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Color Filter Pills for Reading Highlights */}
        {activeTab === 'highlights' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedColor('all')}
              className="px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors"
              style={
                selectedColor === 'all'
                  ? {
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent)',
                      color: 'var(--accent)',
                    }
                  : {
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              {translate(resolvedLocale, 'notes.allColors')}
            </button>
            {COLOR_FILTER_OPTIONS.map((opt) => {
              const pal = HIGHLIGHT_PALETTE[opt.color];
              const active = selectedColor === opt.color;
              return (
                <button
                  key={opt.color}
                  type="button"
                  onClick={() => setSelectedColor(active ? 'all' : opt.color)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: `color-mix(in srgb, ${pal.dot} 16%, transparent)`,
                          borderColor: pal.border,
                          color: 'var(--text-primary)',
                        }
                      : {
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }
                  }
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: pal.dot }}
                  />
                  <span>{translate(resolvedLocale, opt.labelKey)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Content List */}
      {activeTab === 'bookmarks' ? (
        filteredNotes.length === 0 ? (
          <div
            className="rounded-3xl border p-12 text-center space-y-2"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <Bookmark className="w-10 h-10 mx-auto opacity-30" />
            <p className="font-medium text-sm">
              {translate(resolvedLocale, 'notes.noBookmarksSavedYet')}
            </p>
            <p
              className="text-xs max-w-md mx-auto leading-relaxed"
              style={{ color: 'var(--text-muted)' }}
            >
              {translate(resolvedLocale, 'notes.pressBWhileListeningClick')}
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {filteredNotes.map((note) => {
              const matchedBook = bookMap.get(note.bookId);
              return (
                <article
                  key={note.id}
                  className="rounded-2xl border p-4 sm:p-5 space-y-3 transition-all hover:shadow-md hover:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-serif-editorial font-bold text-sm truncate">
                        {translate(resolvedLocale, 'fmt.bookTitle', { name: note.bookTitle })}
                      </span>
                      <span className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                        · {note.chapterTitle}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setQuoteCard({
                            excerpt: note.excerpt || note.note,
                            note: note.excerpt ? note.note : undefined,
                            bookTitle: note.bookTitle,
                            author: matchedBook?.author,
                            chapterTitle: note.chapterTitle,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                        title={translate(resolvedLocale, 'notes.createShareableQuoteCardPng')}
                      >
                        <Share2 className="w-3 h-3" />
                        <span className="hidden sm:inline">
                          {translate(resolvedLocale, 'notes.poster')}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => jumpToNote(note)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium tabular-nums cursor-pointer transition-opacity hover:opacity-90"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>
                          {note.mode === 'audio'
                            ? formatTime(note.positionSec)
                            : translate(resolvedLocale, 'pNotes.line', {
                                p0: note.sentenceIndex + 1,
                              })}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteNote(note.id)}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                        style={{ color: 'var(--text-muted)' }}
                        title={translate(resolvedLocale, 'pNotes.delete')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {note.excerpt && (
                    <blockquote
                      className="text-sm px-3.5 py-2 rounded-r-xl border-l-2 font-serif-editorial leading-relaxed"
                      style={{
                        borderColor: 'var(--accent)',
                        backgroundColor: 'color-mix(in srgb, var(--accent) 6%, transparent)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      “{note.excerpt}”
                    </blockquote>
                  )}

                  {note.note && (
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">{note.note}</p>
                  )}

                  <div
                    className="flex items-center justify-between text-[11px] pt-1"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <div>
                      {note.tag && (
                        <span
                          className="px-2 py-0.5 rounded-full font-medium"
                          style={{
                            backgroundColor: 'var(--bg-elevated)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          #{note.tag}
                        </span>
                      )}
                    </div>
                    <span className="font-tabular">
                      {new Date(note.createdAt).toLocaleString(
                        translate(resolvedLocale, 'onb.enUs')
                      )}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : filteredHighlights.length === 0 ? (
        <div
          className="rounded-3xl border p-12 text-center space-y-2"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <Highlighter className="w-10 h-10 mx-auto opacity-30" />
          <p className="font-medium text-sm">
            {translate(resolvedLocale, 'notes.noHighlightsYet')}
          </p>
          <p
            className="text-xs max-w-md mx-auto leading-relaxed"
            style={{ color: 'var(--text-muted)' }}
          >
            {translate(resolvedLocale, 'notes.noHighlightsHint')}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredHighlights.map((hl) => {
            const matchedBook = bookMap.get(hl.bookId);
            const pal = HIGHLIGHT_PALETTE[hl.color];
            const bookTitle = matchedBook?.title || hl.bookId;
            const chTitle =
              matchedBook?.chapters[hl.chapterIndex]?.title || `#${hl.chapterIndex + 1}`;
            return (
              <article
                key={hl.id}
                className="rounded-2xl border p-4 sm:p-5 space-y-3 transition-all hover:shadow-md"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  borderLeft: `4px solid ${pal.border}`,
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: pal.dot }}
                    />
                    <span className="font-serif-editorial font-bold text-sm truncate">
                      {translate(resolvedLocale, 'fmt.bookTitle', { name: bookTitle })}
                    </span>
                    <span className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                      · {chTitle}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setQuoteCard({
                          excerpt: hl.text,
                          note: hl.note,
                          bookTitle,
                          author: matchedBook?.author,
                          chapterTitle: chTitle,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                      title={translate(resolvedLocale, 'notes.createShareableQuoteCardPng')}
                    >
                      <Share2 className="w-3 h-3" />
                      <span className="hidden sm:inline">
                        {translate(resolvedLocale, 'notes.poster')}
                      </span>
                    </button>
                    {matchedBook && (
                      <button
                        type="button"
                        onClick={() => handleOpenHighlightInReader(hl)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-opacity hover:opacity-90"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        <BookOpen className="w-3 h-3" />
                        <span>{translate(resolvedLocale, 'notes.openInReader')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteHighlight(hl)}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                      title={translate(resolvedLocale, 'pNotes.delete')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <blockquote
                  className="text-sm px-3.5 py-2 rounded-r-xl font-serif-editorial leading-relaxed"
                  style={{
                    backgroundColor: `color-mix(in srgb, ${pal.dot} 14%, transparent)`,
                    color: 'var(--text-primary)',
                  }}
                >
                  “{hl.text}”
                </blockquote>

                {hl.note && (
                  <p className="text-sm leading-relaxed whitespace-pre-wrap">{hl.note}</p>
                )}

                <div className="flex justify-end text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  <span className="font-tabular">
                    {new Date(hl.createdAt).toLocaleString(translate(resolvedLocale, 'onb.enUs'))}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <QuoteCardModal payload={quoteCard} onClose={() => setQuoteCard(null)} />
    </div>
  );
};
