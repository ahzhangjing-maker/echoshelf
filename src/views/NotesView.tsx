import {
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Download,
  Highlighter,
  Pencil,
  Play,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { QuoteCardModal, type QuoteCardPayload } from '../components/QuoteCardModal';
import { useEchoShelf } from '../context/EchoShelfContext';
import {
  exportAllHighlightsToMarkdown,
  HIGHLIGHT_PALETTE,
  type HighlightColor,
  loadAllHighlights,
  type ReaderHighlight,
  removeParagraphHighlight,
  setPendingReaderJump,
  updateHighlightNote,
} from '../reader/readerPrefs';
import type { BookmarkNote } from '../types/book';
import { pickDailyReviewItems } from '../utils/dailyReview';
import { copyTextToClipboard, exportTextFile } from '../utils/exportHelper';
import { exportNotesToMarkdown, formatTime, getTodayDateKey } from '../utils/format';
import { exportToAnkiTsv, exportToObsidianMarkdown } from '../utils/pkmExport';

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

const NoteCard = React.memo<{
  note: BookmarkNote;
  author?: string;
  onShare: (payload: QuoteCardPayload) => void;
  onCopy: (note: BookmarkNote) => void;
  onJump: (note: BookmarkNote) => void;
  onUpdate: (id: string, updates: { note?: string; tag?: string }) => void;
  onDelete: (id: string) => void;
}>(({ note, author, onShare, onCopy, onJump, onUpdate, onDelete }) => {
  const { t } = useEchoShelf();
  const [editing, setEditing] = useState(false);
  const [draftNote, setDraftNote] = useState(note.note);
  const [draftTag, setDraftTag] = useState(note.tag ?? '');

  const startEdit = () => {
    setDraftNote(note.note);
    setDraftTag(note.tag ?? '');
    setEditing(true);
  };

  const commitEdit = () => {
    onUpdate(note.id, { note: draftNote.trim(), tag: draftTag.trim() });
    setEditing(false);
  };

  return (
    <article className="group/note echo-card book-card-hover p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-serif-editorial font-bold text-sm truncate">
            {t('fmt.bookTitle', { name: note.bookTitle })}
          </span>
          <span className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
            · {note.chapterTitle}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() =>
              onShare({
                excerpt: note.excerpt || note.note,
                note: note.excerpt ? note.note : undefined,
                bookTitle: note.bookTitle,
                author,
                chapterTitle: note.chapterTitle,
              })
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
            title={t('notes.createShareableQuoteCardPng')}
          >
            <Share2 className="w-3 h-3" />
            <span className="hidden sm:inline">{t('notes.poster')}</span>
          </button>
          <button
            type="button"
            onClick={() => onJump(note)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium font-tabular cursor-pointer transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
          >
            <Play className="w-3 h-3 fill-current" />
            <span>
              {note.mode === 'audio'
                ? formatTime(note.positionSec)
                : t('pNotes.line', { p0: note.sentenceIndex + 1 })}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onCopy(note)}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-all cursor-pointer md:opacity-70 md:group-hover/note:opacity-100 focus-visible:opacity-100"
            style={{ color: 'var(--text-muted)' }}
            title={t('notes.copyNoteBtn')}
            aria-label={t('notes.copyNoteBtn')}
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={startEdit}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-all cursor-pointer md:opacity-70 md:group-hover/note:opacity-100 focus-visible:opacity-100"
            style={{ color: 'var(--text-muted)' }}
            title={t('notes.editNoteBtn')}
            aria-label={t('notes.editNoteBtn')}
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(note.id)}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-all cursor-pointer md:opacity-70 md:group-hover/note:opacity-100 focus-visible:opacity-100"
            style={{ color: 'var(--text-muted)' }}
            title={t('pNotes.delete')}
            aria-label={t('pNotes.delete')}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {note.excerpt && (
        <blockquote
          className="text-sm sm:text-[15px] px-4 py-2.5 rounded-r-xl border-l-[3px] font-serif-editorial leading-[1.8]"
          style={{
            borderColor: 'var(--accent)',
            backgroundColor: 'color-mix(in srgb, var(--accent) 6%, var(--bg-app))',
            color: 'var(--text-primary)',
          }}
        >
          “{note.excerpt}”
        </blockquote>
      )}

      {editing ? (
        <div className="space-y-2.5 pt-1">
          <textarea
            value={draftNote}
            onChange={(e) => setDraftNote(e.target.value)}
            rows={3}
            placeholder={t('notes.noteEditPlaceholder')}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') commitEdit();
              if (e.key === 'Escape') {
                e.stopPropagation();
                setEditing(false);
              }
            }}
            className="w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-[var(--accent)] resize-y"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="text"
              value={draftTag}
              onChange={(e) => setDraftTag(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setEditing(false);
                }
              }}
              placeholder={t('notes.tagPlaceholder')}
              className="px-2.5 py-1 rounded-lg border text-xs outline-none focus:border-[var(--accent)] w-44"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-2.5 py-1 rounded-lg text-xs border cursor-pointer hover:bg-[var(--bg-elevated)]"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
              >
                {t('shelf.cancel')}
              </button>
              <button
                type="button"
                onClick={commitEdit}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Check className="w-3 h-3" />
                <span>{t('notes.saveBtn')}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        note.note && <p className="text-sm leading-relaxed whitespace-pre-wrap">{note.note}</p>
      )}

      <div
        className="flex items-center justify-between text-[11px] pt-0.5"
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
          {new Date(note.createdAt).toLocaleString(t('onb.enUs'))}
        </span>
      </div>
    </article>
  );
});

const HighlightCard = React.memo<{
  hl: ReaderHighlight;
  bookTitle: string;
  author?: string;
  chTitle: string;
  hasBook: boolean;
  onShare: (payload: QuoteCardPayload) => void;
  onOpenInReader: (hl: ReaderHighlight) => void;
  onUpdateNote: (hl: ReaderHighlight, nextNote: string) => void;
  onDelete: (hl: ReaderHighlight) => void;
}>(
  ({
    hl,
    bookTitle,
    author,
    chTitle,
    hasBook,
    onShare,
    onOpenInReader,
    onUpdateNote,
    onDelete,
  }) => {
    const { t } = useEchoShelf();
    const pal = HIGHLIGHT_PALETTE[hl.color];
    const [editing, setEditing] = useState(false);
    const [draftNote, setDraftNote] = useState(hl.note ?? '');

    const startEdit = () => {
      setDraftNote(hl.note ?? '');
      setEditing(true);
    };

    const commitEdit = () => {
      onUpdateNote(hl, draftNote.trim());
      setEditing(false);
    };

    return (
      <article
        className="group/hl echo-card book-card-hover p-4 sm:p-5 space-y-3"
        style={{
          borderLeft: `4px solid ${pal.border}`,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: pal.dot }}
            />
            <span className="font-serif-editorial font-bold text-sm truncate">
              {t('fmt.bookTitle', { name: bookTitle })}
            </span>
            <span className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
              · {chTitle}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() =>
                onShare({
                  excerpt: hl.text,
                  note: hl.note,
                  bookTitle,
                  author,
                  chapterTitle: chTitle,
                })
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
              title={t('notes.createShareableQuoteCardPng')}
            >
              <Share2 className="w-3 h-3" />
              <span className="hidden sm:inline">{t('notes.poster')}</span>
            </button>
            {hasBook && (
              <button
                type="button"
                onClick={() => onOpenInReader(hl)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-opacity hover:opacity-90"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
              >
                <BookOpen className="w-3 h-3" />
                <span>{t('notes.openInReader')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={startEdit}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-all cursor-pointer md:opacity-70 md:group-hover/hl:opacity-100 focus-visible:opacity-100"
              style={{ color: 'var(--text-muted)' }}
              title={t('notes.editAnnotationBtn')}
              aria-label={t('notes.editAnnotationBtn')}
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(hl)}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-all cursor-pointer md:opacity-70 md:group-hover/hl:opacity-100 focus-visible:opacity-100"
              style={{ color: 'var(--text-muted)' }}
              title={t('pNotes.delete')}
              aria-label={t('pNotes.delete')}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <blockquote
          className="text-sm sm:text-[15px] px-4 py-2.5 rounded-r-xl font-serif-editorial leading-[1.8]"
          style={{
            backgroundColor: `color-mix(in srgb, ${pal.dot} 12%, var(--bg-app))`,
            color: 'var(--text-primary)',
          }}
        >
          “{hl.text}”
        </blockquote>

        {editing ? (
          <div className="space-y-2 pt-1">
            <textarea
              value={draftNote}
              onChange={(e) => setDraftNote(e.target.value)}
              rows={2}
              placeholder={t('notes.annotationPlaceholder')}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') commitEdit();
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setEditing(false);
                }
              }}
              className="w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-[var(--accent)] resize-y"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-2.5 py-1 rounded-lg text-xs border cursor-pointer hover:bg-[var(--bg-elevated)]"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
              >
                {t('shelf.cancel')}
              </button>
              <button
                type="button"
                onClick={commitEdit}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Check className="w-3 h-3" />
                <span>{t('notes.saveBtn')}</span>
              </button>
            </div>
          </div>
        ) : (
          hl.note && <p className="text-sm leading-relaxed whitespace-pre-wrap">{hl.note}</p>
        )}

        <div className="flex justify-end text-[11px]" style={{ color: 'var(--text-muted)' }}>
          <span className="font-tabular">
            {new Date(hl.createdAt).toLocaleString(t('onb.enUs'))}
          </span>
        </div>
      </article>
    );
  }
);

export const NotesView: React.FC = () => {
  const {
    notes,
    books,
    updateNote,
    deleteNote,
    jumpToNote,
    openBookReader,
    setActiveTab: setAppTab,
    readerBookId,
    showToast,
    resolvedLocale,
    t,
  } = useEchoShelf();
  const [activeTab, setActiveTab] = useState<'bookmarks' | 'highlights'>('bookmarks');
  const [selectedBookId, setSelectedBookId] = useState<string>('all');
  const [selectedColor, setSelectedColor] = useState<'all' | HighlightColor>('all');
  const [query, setQuery] = useState('');
  const [quoteCard, setQuoteCard] = useState<QuoteCardPayload | null>(null);
  const [allHighlights, setAllHighlights] = useState<ReaderHighlight[]>(() => loadAllHighlights());
  const [isExporting, setIsExporting] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);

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
    if (isExporting) return;
    if (activeTab === 'highlights') {
      if (filteredHighlights.length === 0) {
        showToast(t('notes.noHighlightsToExport'), 'warning');
        return;
      }
      setIsExporting(true);
      try {
        const md = exportAllHighlightsToMarkdown(books, filteredHighlights, resolvedLocale);
        const filename = `echoshelf-highlights-${getTodayDateKey()}.md`;
        const result = await exportTextFile(filename, md, 'text/markdown;charset=utf-8');
        if (result === 'cancelled') return;
        showToast(
          result === 'copied'
            ? t('notes.copiedHighlightsMd', { p0: filteredHighlights.length })
            : t('notes.exportedHighlightsMd', { p0: filteredHighlights.length }),
          'success'
        );
      } catch {
        showToast(t('notes.exportFailedToast'), 'error');
      } finally {
        setIsExporting(false);
      }
      return;
    }

    if (filteredNotes.length === 0) {
      showToast(t('notes.noBookmarksToExportYet'), 'warning');
      return;
    }
    setIsExporting(true);
    try {
      const md = exportNotesToMarkdown(filteredNotes);
      const filename = `echoshelf-notes-${getTodayDateKey()}.md`;
      const result = await exportTextFile(filename, md, 'text/markdown;charset=utf-8');
      if (result === 'cancelled') return;
      if (result === 'copied') {
        showToast(
          t('notes.copiedMarkdownNotesToClipboard', { p0: filteredNotes.length }),
          'success'
        );
      } else if (result === 'shared') {
        showToast(t('notes.sharedNotes', { p0: filteredNotes.length }), 'success');
      } else {
        showToast(t('notes.exportedNotesAsMarkdown', { p0: filteredNotes.length }), 'success');
      }
    } catch {
      showToast(t('notes.exportFailedToast'), 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyMarkdown = async () => {
    if (isExporting) return;
    if (activeTab === 'highlights') {
      if (filteredHighlights.length === 0) {
        showToast(t('notes.noHighlightsToExport'), 'warning');
        return;
      }
      setIsExporting(true);
      try {
        const md = exportAllHighlightsToMarkdown(books, filteredHighlights, resolvedLocale);
        const ok = await copyTextToClipboard(md);
        showToast(
          ok
            ? t('notes.copiedHighlightsMd', { p0: filteredHighlights.length })
            : t('notes.copyFailedPleaseRetry'),
          ok ? 'success' : 'error'
        );
      } finally {
        setIsExporting(false);
      }
      return;
    }

    if (filteredNotes.length === 0) {
      showToast(t('notes.noBookmarksToCopyYet'), 'warning');
      return;
    }
    setIsExporting(true);
    try {
      const md = exportNotesToMarkdown(filteredNotes);
      const ok = await copyTextToClipboard(md);
      showToast(
        ok
          ? t('notes.copiedMarkdownNotes', { p0: filteredNotes.length })
          : t('notes.copyFailedPleaseRetry'),
        ok ? 'success' : 'error'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleUpdateHighlightNote = useCallback(
    (hl: ReaderHighlight, nextNote: string) => {
      updateHighlightNote({
        bookId: hl.bookId,
        chapterIndex: hl.chapterIndex,
        paragraphIndex: hl.paragraphIndex,
        fallbackText: hl.text,
        note: nextNote,
      });
      setAllHighlights(loadAllHighlights());
      showToast(t('notes.annotationSavedToast'), 'success');
    },
    [showToast, t]
  );

  const handleDeleteHighlight = useCallback((hl: ReaderHighlight) => {
    removeParagraphHighlight(hl.bookId, hl.chapterIndex, hl.paragraphIndex);
    setAllHighlights(loadAllHighlights());
  }, []);

  const handleOpenHighlightInReader = useCallback(
    (hl: ReaderHighlight) => {
      setPendingReaderJump({
        bookId: hl.bookId,
        chapterIndex: hl.chapterIndex,
        paragraphIndex: hl.paragraphIndex,
      });
      openBookReader(hl.bookId);
    },
    [openBookReader]
  );

  const handleCopySingleNote = useCallback(
    (n: BookmarkNote) => {
      const parts = [
        n.excerpt ? `“${n.excerpt}”` : '',
        n.note || '',
        `—— ${t('fmt.bookTitle', { name: n.bookTitle })} · ${n.chapterTitle}`,
      ].filter(Boolean);
      void copyTextToClipboard(parts.join('\n')).then((ok) => {
        showToast(
          ok ? t('notes.copiedExcerptNoteToast') : t('notes.copyFailedPleaseRetry'),
          ok ? 'success' : 'error'
        );
      });
    },
    [showToast, t]
  );

  const handleCloseQuoteCard = useCallback(() => setQuoteCard(null), []);
  const [reviewSalt, setReviewSalt] = useState(0);
  const dailyReviewItems = useMemo(
    () =>
      pickDailyReviewItems({
        notes,
        highlights: allHighlights,
        bookTitleById: new Map(books.map((b) => [b.id, b.title])),
        dateKey: getTodayDateKey(),
        salt: reviewSalt,
        limit: 3,
      }),
    [allHighlights, books, notes, reviewSalt]
  );

  const handleExportObsidian = async () => {
    if (isExporting) return;
    const targetNotes = activeTab === 'bookmarks' ? filteredNotes : [];
    const targetHighlights = activeTab === 'highlights' ? filteredHighlights : [];
    const count = targetNotes.length + targetHighlights.length;
    if (count === 0) {
      showToast(t('notes.noBookmarksToExportYet'), 'warning');
      return;
    }
    setIsExporting(true);
    try {
      const md = exportToObsidianMarkdown({
        notes: targetNotes,
        highlights: targetHighlights,
        books,
      });
      const filename = `echoshelf-obsidian-${getTodayDateKey()}.md`;
      const result = await exportTextFile(filename, md, 'text/markdown;charset=utf-8');
      if (result === 'cancelled') return;
      showToast(t('notes.exportedObsidianToast', { count }), 'success');
    } catch {
      showToast(t('notes.exportFailedToast'), 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportAnki = async () => {
    if (isExporting) return;
    const targetNotes = activeTab === 'bookmarks' ? filteredNotes : [];
    const targetHighlights = activeTab === 'highlights' ? filteredHighlights : [];
    const count = targetNotes.length + targetHighlights.length;
    if (count === 0) {
      showToast(t('notes.noBookmarksToExportYet'), 'warning');
      return;
    }
    setIsExporting(true);
    try {
      const tsv = exportToAnkiTsv({
        notes: targetNotes,
        highlights: targetHighlights,
        books,
      });
      const filename = `echoshelf-anki-${getTodayDateKey()}.tsv`;
      const result = await exportTextFile(filename, tsv, 'text/tab-separated-values;charset=utf-8');
      if (result === 'cancelled') return;
      showToast(t('notes.exportedAnkiToast', { count }), 'success');
    } catch {
      showToast(t('notes.exportFailedToast'), 'error');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="echo-page max-w-5xl">
      {/* Header */}
      <header className="echo-page-header lg:flex-nowrap">
        <div className="min-w-0 flex-1">
          <h2 className="font-serif-editorial echo-page-title">
            {t('notes.bookmarksListeningNotes')}
          </h2>
          <p className="echo-page-desc">{t('notes.jumpStraightBackToAny')}</p>
        </div>

        <div className="relative flex flex-wrap items-center gap-2 shrink-0">
          <div className="relative">
            <button
              type="button"
              disabled={isExporting}
              aria-expanded={showExportMenu}
              aria-haspopup="menu"
              onClick={() => setShowExportMenu((v) => !v)}
              className="echo-btn-secondary disabled:opacity-60"
            >
              <span>{t('notes.exportMoreMenu')}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {showExportMenu && (
              <div
                role="menu"
                aria-label={t('notes.exportMoreMenu')}
                className="absolute right-0 top-full mt-1.5 w-48 rounded-xl border p-1 shadow-xl z-30 space-y-0.5 text-xs"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => {
                    setShowExportMenu(false);
                    void handleCopyMarkdown();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer text-left"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('notes.copyMarkdown')}</span>
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => {
                    setShowExportMenu(false);
                    void handleExportObsidian();
                  }}
                  title={t('notes.exportObsidianTitle')}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer text-left"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Obsidian (.md)</span>
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => {
                    setShowExportMenu(false);
                    void handleExportAnki();
                  }}
                  title={t('notes.exportAnkiTitle')}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer text-left"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Anki (.tsv)</span>
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            disabled={isExporting}
            onClick={() => void handleExportMarkdown()}
            className="echo-btn-primary disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t('notes.exportMarkdown', { p0: activeExportCount })}</span>
          </button>
        </div>
      </header>

      {/* Daily Review Card (up to 3 date-seeded highlights & podcast timestamp notes) */}
      {dailyReviewItems.length > 0 && (
        <section
          aria-label={t('notes.dailyReviewTitle')}
          className="rounded-2xl border p-4 space-y-3 min-w-0 max-w-full overflow-hidden"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--accent-soft) 36%, var(--bg-surface))',
            borderColor: 'color-mix(in srgb, var(--accent) 26%, var(--border-subtle))',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-text)' }} />
              <h2 className="text-sm font-semibold truncate">{t('notes.dailyReviewTitle')}</h2>
              <span
                className="text-[11px] truncate hidden sm:inline"
                style={{ color: 'var(--text-muted)' }}
              >
                {t('notes.dailyReviewSubtitle')}
              </span>
            </div>
            {notes.length + allHighlights.length > 3 && (
              <button
                type="button"
                onClick={() => setReviewSalt((s) => s + 1)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors shrink-0"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <RefreshCw className="w-3 h-3" />
                <span>{t('notes.dailyReviewShuffle')}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {dailyReviewItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.sourceNote) {
                    jumpToNote(item.sourceNote);
                  } else if (item.sourceHighlight) {
                    handleOpenHighlightInReader(item.sourceHighlight);
                  }
                }}
                className="group flex flex-col justify-between gap-2 p-3 rounded-xl border text-left cursor-pointer hover:border-[var(--accent)] transition-colors min-w-0"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <p
                  className="text-xs leading-relaxed line-clamp-3"
                  style={{ color: 'var(--text-primary)' }}
                >
                  “{item.excerpt}”
                </p>
                <div className="flex items-center justify-between gap-2 text-[11px] pt-1">
                  <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                    {item.title}
                  </span>
                  <span
                    className="inline-flex items-center gap-0.5 font-medium shrink-0"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    <Play className="w-2.5 h-2.5 fill-current" />
                    <span>
                      {item.positionSec !== undefined
                        ? formatTime(item.positionSec)
                        : t('notes.dailyReviewJump')}
                    </span>
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Unified Toolbar: Tabs + Book Filter + Search */}
      <div className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          {/* Mode Switcher */}
          <div
            className="inline-flex items-center gap-1 p-1 rounded-xl border shrink-0 self-start"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              aria-pressed={activeTab === 'bookmarks'}
              onClick={() => setActiveTab('bookmarks')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors"
              style={
                activeTab === 'bookmarks'
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { color: 'var(--text-secondary)' }
              }
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>{t('notes.tabBookmarks')}</span>
              <span className="text-[11px] font-tabular opacity-80">({notes.length})</span>
            </button>
            <button
              type="button"
              aria-pressed={activeTab === 'highlights'}
              onClick={() => setActiveTab('highlights')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors"
              style={
                activeTab === 'highlights'
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { color: 'var(--text-secondary)' }
              }
            >
              <Highlighter className="w-3.5 h-3.5" />
              <span>{t('notes.tabHighlights')}</span>
              <span className="text-[11px] font-tabular opacity-80">({allHighlights.length})</span>
            </button>
          </div>

          {/* Book Selector & Search */}
          <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
            <select
              value={selectedBookId}
              onChange={(e) => setSelectedBookId(e.target.value)}
              aria-label={t('notes.filterByBookAria')}
              className="h-[var(--control-h-md)] px-3 rounded-xl border text-xs sm:text-sm outline-none shrink-0"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="all">
                {t('notes.allBooks', {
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
                    {t('notes.label', { p0: b.title, p1: count })}
                  </option>
                );
              })}
            </select>

            <div className="echo-input-wrap flex-1">
              <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && query) {
                    e.stopPropagation();
                    setQuery('');
                  }
                }}
                aria-label={t('notes.searchQuotesPersonalNotesOr')}
                placeholder={t('notes.searchQuotesPersonalNotesOr')}
                className="bg-transparent text-sm outline-none w-full"
                style={{ color: 'var(--text-primary)' }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label={t('shelf.cancel')}
                  className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Color Filter Pills for Reading Highlights */}
        {activeTab === 'highlights' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-pressed={selectedColor === 'all'}
              onClick={() => setSelectedColor('all')}
              className="px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors"
              style={
                selectedColor === 'all'
                  ? {
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent)',
                      color: 'var(--accent-text)',
                    }
                  : {
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              {t('notes.allColors')}
            </button>
            {COLOR_FILTER_OPTIONS.map((opt) => {
              const pal = HIGHLIGHT_PALETTE[opt.color];
              const active = selectedColor === opt.color;
              return (
                <button
                  key={opt.color}
                  type="button"
                  aria-pressed={active}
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
                  <span>{t(opt.labelKey)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Content List */}
      {activeTab === 'bookmarks' ? (
        filteredNotes.length === 0 ? (
          <div className="echo-empty-state">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <Bookmark className="w-5 h-5" />
            </div>
            <p className="font-semibold text-sm">{t('notes.noBookmarksSavedYet')}</p>
            <p
              className="text-xs max-w-md mx-auto leading-relaxed"
              style={{ color: 'var(--text-muted)' }}
            >
              {t('notes.pressBWhileListeningClick')}
            </p>
            <div className="flex items-center gap-2 pt-1">
              {(query || selectedBookId !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSelectedBookId('all');
                  }}
                  className="echo-btn-secondary !h-8 !px-3.5 !text-xs"
                  style={{ color: 'var(--accent-text)' }}
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t('shelf.clearFilters')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setAppTab('player')}
                className="echo-btn-primary !h-8 !px-3.5 !text-xs"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{t('nav.player')}</span>
              </button>
              <button
                type="button"
                onClick={() => setAppTab('shelf')}
                className="echo-btn-secondary !h-8 !px-3.5 !text-xs"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>{t('nav.shelf')}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {filteredNotes.map((note) => {
              const matchedBook = bookMap.get(note.bookId);
              return (
                <NoteCard
                  key={note.id}
                  note={note}
                  author={matchedBook?.author}
                  onShare={setQuoteCard}
                  onCopy={handleCopySingleNote}
                  onJump={jumpToNote}
                  onUpdate={updateNote}
                  onDelete={deleteNote}
                />
              );
            })}
          </div>
        )
      ) : filteredHighlights.length === 0 ? (
        <div className="echo-empty-state">
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
          >
            <Highlighter className="w-5 h-5" />
          </div>
          <p className="font-semibold text-sm">{t('notes.noHighlightsYet')}</p>
          <p
            className="text-xs max-w-md mx-auto leading-relaxed"
            style={{ color: 'var(--text-muted)' }}
          >
            {t('notes.noHighlightsHint')}
          </p>
          <div className="flex items-center gap-2 pt-1">
            {(query || selectedBookId !== 'all' || selectedColor !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSelectedBookId('all');
                  setSelectedColor('all');
                }}
                className="echo-btn-secondary !h-8 !px-3.5 !text-xs"
                style={{ color: 'var(--accent-text)' }}
              >
                <X className="w-3.5 h-3.5" />
                <span>{t('shelf.clearFilters')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setAppTab('shelf')}
              className="echo-btn-primary !h-8 !px-3.5 !text-xs"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{t('nav.shelf')}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filteredHighlights.map((hl) => {
            const matchedBook = bookMap.get(hl.bookId);
            const bookTitle = matchedBook?.title || hl.bookId;
            const chTitle =
              matchedBook?.chapters[hl.chapterIndex]?.title || `#${hl.chapterIndex + 1}`;
            return (
              <HighlightCard
                key={hl.id}
                hl={hl}
                bookTitle={bookTitle}
                author={matchedBook?.author}
                chTitle={chTitle}
                hasBook={Boolean(matchedBook)}
                onShare={setQuoteCard}
                onOpenInReader={handleOpenHighlightInReader}
                onUpdateNote={handleUpdateHighlightNote}
                onDelete={handleDeleteHighlight}
              />
            );
          })}
        </div>
      )}

      <QuoteCardModal payload={quoteCard} onClose={handleCloseQuoteCard} />
    </div>
  );
};
