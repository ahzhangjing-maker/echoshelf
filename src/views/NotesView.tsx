import type React from 'react';
import { translate } from '../i18n/index';
import { useMemo, useState } from 'react';
import {
  Bookmark,
  Copy,
  Download,
  Play,
  Search,
  Share2,
  Trash2,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { exportNotesToMarkdown, formatTime } from '../utils/format';
import { copyTextToClipboard, exportTextFile } from '../utils/exportHelper';
import { QuoteCardModal, type QuoteCardPayload } from '../components/QuoteCardModal';

export const NotesView: React.FC = () => {
  const { notes, books, deleteNote, jumpToNote, showToast, resolvedLocale } = useEchoShelf();
  const [selectedBookId, setSelectedBookId] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [quoteCard, setQuoteCard] = useState<QuoteCardPayload | null>(null);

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

  const handleExportMarkdown = async () => {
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
              {translate(resolvedLocale, 'notes.exportMarkdown', { p0: filteredNotes.length })}
            </span>
          </button>
        </div>
      </div>

      {/* Filters */}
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
            {translate(resolvedLocale, 'notes.allBooks', { p0: notes.length })}
          </option>
          {books.map((b) => {
            const count = notes.filter((n) => n.bookId === b.id).length;
            if (count === 0) return null;
            return (
              <option key={b.id} value={b.id}>
                {translate(resolvedLocale, 'notes.label', { p0: b.title, p1: count })}
              </option>
            );
          })}
        </select>

        <div
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl border flex-1"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              translate(resolvedLocale, 'notes.searchQuotesPersonalNotesOr')
            }
            className="bg-transparent text-sm outline-none w-full"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>
      </div>

      {/* Notes List */}
      {filteredNotes.length === 0 ? (
        <div
          className="rounded-3xl border p-12 text-center space-y-2"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <Bookmark className="w-10 h-10 mx-auto opacity-30" />
          <p className="font-medium text-sm">
            {translate(resolvedLocale, 'notes.noBookmarksSavedYet')}
          </p>
          <p className="text-xs max-w-md mx-auto leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {translate(resolvedLocale, 'notes.pressBWhileListeningClick')}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredNotes.map((note) => {
            const matchedBook = books.find((b) => b.id === note.bookId);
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
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                      title={translate(resolvedLocale, 'notes.createShareableQuoteCardPng')}
                    >
                      <Share2 className="w-3 h-3" />
                      <span className="hidden sm:inline">{translate(resolvedLocale, 'notes.poster')}</span>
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
                          : translate(resolvedLocale, 'pNotes.line', { p0: note.sentenceIndex + 1 })}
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
                    {new Date(note.createdAt).toLocaleString(translate(resolvedLocale, 'onb.enUs'))}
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
