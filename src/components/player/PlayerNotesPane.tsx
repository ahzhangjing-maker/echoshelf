import type React from 'react';
import { Bookmark, Share2, Trash2 } from 'lucide-react';
import type { BookmarkNote } from '../../types/book';
import { formatTime } from '../../utils/format';

interface PlayerNotesPaneProps {
  notes: BookmarkNote[];
  locale: 'zh' | 'en';
  onOpenQuickNote: () => void;
  onJumpNote: (note: BookmarkNote) => void;
  onDeleteNote: (id: string) => void;
  onShareNote: (note: BookmarkNote) => void;
}

export const PlayerNotesPane: React.FC<PlayerNotesPaneProps> = ({
  notes,
  locale,
  onOpenQuickNote,
  onJumpNote,
  onDeleteNote,
  onShareNote,
}) => {
  const isEn = locale === 'en';
  return (
    <div className="max-w-2xl mx-auto space-y-3 pb-12">
      {notes.length === 0 ? (
        <div className="text-center py-16">
          <Bookmark className="w-10 h-10 mx-auto mb-3 opacity-35" style={{ color: 'var(--text-muted)' }} />
          <p className="text-sm font-medium mb-1">
            {isEn ? 'No bookmarks or notes for this book yet' : '这本书还没有书签或笔记'}
          </p>
          <p className="text-xs mb-4" style={{ color: 'var(--text-muted)' }}>
            {isEn
              ? 'Press B or click Bookmark anytime to capture timestamps and quotes'
              : '随时按键盘 B 键或点击「记一笔」，自动记录当前时间戳与朗读金句'}
          </p>
          <button
            type="button"
            onClick={onOpenQuickNote}
            className="px-4 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {isEn ? 'Add First Bookmark' : '立即添加第一条书签'}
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
                style={{ color: 'var(--accent)' }}
              >
                {note.chapterTitle} ·{' '}
                {note.mode === 'audio'
                  ? formatTime(note.positionSec)
                  : isEn
                    ? `Line ${note.sentenceIndex + 1}`
                    : `第 ${note.sentenceIndex + 1} 句`}
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onShareNote(note)}
                  className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                  title={isEn ? 'Share as Quote Card PNG' : '生成精美金句海报'}
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteNote(note.id)}
                  className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                  title={isEn ? 'Delete' : '删除'}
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
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                #{note.tag}
              </span>
            )}
          </div>
        ))
      )}
    </div>
  );
};
