import type { ResolvedLocale } from '../../i18n';
import React from 'react';
import { translate } from '../../i18n/index';
import { Bookmark, Share2, Trash2 } from 'lucide-react';
import type { BookmarkNote } from '../../types/book';
import { formatTime } from '../../utils/format';

interface PlayerNotesPaneProps {
  notes: BookmarkNote[];
  locale: ResolvedLocale;
  onOpenQuickNote: () => void;
  onJumpNote: (note: BookmarkNote) => void;
  onDeleteNote: (id: string) => void;
  onShareNote: (note: BookmarkNote) => void;
}

export const PlayerNotesPane: React.FC<PlayerNotesPaneProps> = React.memo(
  ({
    notes,
    locale,
    onOpenQuickNote,
    onJumpNote,
    onDeleteNote,
    onShareNote,
  }) => {
  return (
    <div className="max-w-2xl mx-auto space-y-3 pb-12">
      {notes.length === 0 ? (
        <div className="text-center py-16">
          <Bookmark className="w-10 h-10 mx-auto mb-3 opacity-35" style={{ color: 'var(--text-muted)' }} />
          <p className="text-sm font-medium mb-1">
            {translate(locale, 'pNotes.noBookmarksOrNotesFor')}
          </p>
          <p className="text-xs mb-4" style={{ color: 'var(--text-muted)' }}>
            {translate(locale, 'pNotes.pressBOrClickBookmark')}
          </p>
          <button
            type="button"
            onClick={onOpenQuickNote}
            className="px-4 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {translate(locale, 'pNotes.addFirstBookmark')}
          </button>
        </div>
      ) : (
        notes.map((note) => (
          <div
            key={note.id}
            className="p-4 rounded-2xl border space-y-2"
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onJumpNote(note)}
                className="text-xs font-semibold hover:underline cursor-pointer"
                style={{ color: 'var(--accent-text)' }}
              >
                {note.chapterTitle} ·{' '}
                {note.mode === 'audio'
                  ? formatTime(note.positionSec)
                  : translate(locale, 'pNotes.line', { p0: note.sentenceIndex + 1 })}
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onShareNote(note)}
                  className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                  title={translate(locale, 'pNotes.shareAsQuoteCardPng')}
                  aria-label={translate(locale, 'pNotes.shareAsQuoteCardPng')}
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteNote(note.id)}
                  className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                  title={translate(locale, 'pNotes.delete')}
                  aria-label={translate(locale, 'pNotes.delete')}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {note.excerpt && (
              <blockquote
                className="text-xs sm:text-sm pl-3 border-l-2 italic leading-relaxed"
                style={{ borderColor: 'var(--accent)', color: 'var(--text-secondary)' }}
              >
                “{note.excerpt}”
              </blockquote>
            )}
            {note.note && <p className="text-sm leading-relaxed">{note.note}</p>}
            {note.tag && (
              <span
                className="inline-block px-2 py-0.5 rounded-full text-[11px]"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
              >
                #{note.tag}
              </span>
            )}
          </div>
        ))
      )}
    </div>
  );
});
