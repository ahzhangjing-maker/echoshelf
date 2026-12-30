import type React from 'react';
import { useRef, useState } from 'react';
import { BookmarkPlus, X } from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useModalEscape } from '../hooks/useModalEscape';
import {
  usePlaybackProgress,
  usePlaybackSentenceIndex,
} from '../context/PlaybackProgressContext';
import { formatTime } from '../utils/format';

const QUICK_TAGS = ['金句', '灵感', '重点回听', '人物伏笔', '书评'];

const QuickNoteTimeBadge: React.FC<{ timeRef: React.MutableRefObject<number> }> = ({
  timeRef,
}) => {
  const { currentTime } = usePlaybackProgress();
  timeRef.current = currentTime;
  return <>{formatTime(currentTime)}</>;
};

const QuickNoteFallbackExcerpt: React.FC<{ chapterTitle: string }> = ({ chapterTitle }) => {
  const { currentTime } = usePlaybackProgress();
  return <>“{chapterTitle}（{formatTime(currentTime)}）” </>;
};

export const QuickNoteModal: React.FC = () => {
  const {
    openQuickNoteModal,
    setOpenQuickNoteModal,
    activeBook,
    activeChapter,
    mode,
    sentences,
    addNote,
  } = useEchoShelf();
  const currentSentenceIndex = usePlaybackSentenceIndex();
  const latestTimeRef = useRef(0);

  const [noteText, setNoteText] = useState('');
  const [selectedTag, setSelectedTag] = useState('金句');

  const isVisible = Boolean(openQuickNoteModal && activeBook && activeChapter);
  useModalEscape(isVisible, () => setOpenQuickNoteModal(false));

  if (!isVisible || !activeBook || !activeChapter) return null;

  const matchedSentence = sentences[currentSentenceIndex];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const autoExcerpt =
      matchedSentence || `${activeChapter.title}（${formatTime(latestTimeRef.current)}）`;
    addNote(noteText, selectedTag, autoExcerpt);
    setNoteText('');
    setOpenQuickNoteModal(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="添加听书书签与笔记"
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={() => setOpenQuickNoteModal(false)}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="echo-modal-panel w-full max-w-lg p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-base">
            <BookmarkPlus className="w-5 h-5 text-[var(--accent-text)]" />
            <span>添加听书书签与笔记</span>
          </div>
          <button
            type="button"
            onClick={() => setOpenQuickNoteModal(false)}
            aria-label="关闭"
            className="p-1.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          className="text-xs px-3 py-2 rounded-xl flex items-center justify-between"
          style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
        >
          <span className="truncate">
            《{activeBook.title}》 · {activeChapter.title}
          </span>
          <span className="font-mono shrink-0 ml-2 text-[var(--accent-text)]">
            {mode === 'audio' ? (
              <QuickNoteTimeBadge timeRef={latestTimeRef} />
            ) : (
              `第 ${currentSentenceIndex + 1} 句`
            )}
          </span>
        </div>

        <blockquote
          className="text-xs sm:text-sm pl-3 py-1 border-l-2 leading-relaxed max-h-24 overflow-y-auto"
          style={{ borderColor: 'var(--accent)', color: 'var(--text-secondary)' }}
        >
          {matchedSentence ? (
            `“${matchedSentence}”`
          ) : (
            <QuickNoteFallbackExcerpt chapterTitle={activeChapter.title} />
          )}
        </blockquote>

        <div>
          <label
            htmlFor="quick-note-textarea"
            className="block text-xs font-medium mb-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            我的想法 / 听后感（可选）
          </label>
          <textarea
            id="quick-note-textarea"
            rows={3}
            autoFocus
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                handleSubmit(e);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setOpenQuickNoteModal(false);
              }
            }}
            placeholder="记录此刻触动你的片段、思考或待查资料...（⌘/Ctrl + Enter 快捷保存）"
            className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)] resize-none"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_TAGS.map((tag) => (
            <button
              key={tag}
              type="button"
              aria-pressed={selectedTag === tag}
              onClick={() => setSelectedTag(selectedTag === tag ? '' : tag)}
              className="px-2.5 py-1 rounded-full text-xs cursor-pointer transition-colors"
              style={
                selectedTag === tag
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
              }
            >
              #{tag}
            </button>
          ))}
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => setOpenQuickNoteModal(false)}
            className="echo-btn-secondary"
          >
            取消
          </button>
          <button
            type="submit"
            className="echo-btn-primary"
          >
            保存书签
          </button>
        </div>
      </form>
    </div>
  );
};
