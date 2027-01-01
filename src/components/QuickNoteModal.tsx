import { BookmarkPlus, X } from 'lucide-react';
import type React from 'react';
import { useRef, useState } from 'react';
import { useEchoShelf } from '../context/EchoShelfContext';
import {
  usePlaybackProgress,
  usePlaybackSentenceIndex,
} from '../context/PlaybackProgressContext';
import { useModalEscape } from '../hooks/useModalEscape';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { useSwipeDownDismiss } from '../hooks/useSwipeDownDismiss';
import type { I18nKey } from '../i18n/zh';
import { formatTime } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';

const QUICK_TAG_KEYS: I18nKey[] = [
  'quickNote.tagQuote',
  'quickNote.tagIdea',
  'quickNote.tagReplay',
  'quickNote.tagForeshadow',
  'quickNote.tagReview',
];

const QuickNoteTimeBadge: React.FC<{ timeRef: React.MutableRefObject<number> }> = ({
  timeRef,
}) => {
  const { currentTime } = usePlaybackProgress();
  timeRef.current = currentTime;
  return <>{formatTime(currentTime)}</>;
};

const QuickNoteFallbackExcerpt: React.FC<{ chapterTitle: string }> = ({ chapterTitle }) => {
  const { currentTime } = usePlaybackProgress();
  return (
    <>
      “{chapterTitle} ({formatTime(currentTime)})”
    </>
  );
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
    t,
  } = useEchoShelf();
  const currentSentenceIndex = usePlaybackSentenceIndex();
  const latestTimeRef = useRef(0);

  const [noteText, setNoteText] = useState('');
  const [selectedTagIdx, setSelectedTagIdx] = useState<number | null>(0);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const isVisible = Boolean(openQuickNoteModal && activeBook && activeChapter);
  useModalEscape(isVisible, () => setOpenQuickNoteModal(false));
  useModalFocusTrap(isVisible, dialogRef);
  const swipeDismiss = useSwipeDownDismiss({
    enabled: isVisible,
    thresholdPx: 64,
    onDismiss: () => setOpenQuickNoteModal(false),
  });

  if (!isVisible || !activeBook || !activeChapter) return null;

  const matchedSentence = sentences[currentSentenceIndex];
  const selectedTag = selectedTagIdx !== null ? t(QUICK_TAG_KEYS[selectedTagIdx]) : '';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const autoExcerpt =
      matchedSentence || `${activeChapter.title} (${formatTime(latestTimeRef.current)})`;
    addNote(noteText, selectedTag, autoExcerpt);
    triggerHaptic('success');
    setNoteText('');
    setOpenQuickNoteModal(false);
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('quickNote.title')}
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-sm"
      onClick={() => setOpenQuickNoteModal(false)}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        style={swipeDismiss.dragStyle}
        className="echo-modal-panel w-full max-w-lg max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 pb-safe sm:pb-6 space-y-4"
      >
        <div
          {...swipeDismiss.handlers}
          className="sm:hidden flex justify-center -mt-2 pb-2 touch-none cursor-grab"
          aria-hidden="true"
        >
          <span
            className="w-10 h-1 rounded-full opacity-35"
            style={{ backgroundColor: 'var(--text-muted)' }}
          />
        </div>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-base">
            <BookmarkPlus className="w-5 h-5 text-[var(--accent-text)]" />
            <span>{t('quickNote.title')}</span>
          </div>
          <button
            type="button"
            onClick={() => setOpenQuickNoteModal(false)}
            aria-label={t('quickNote.close')}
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
            {t('fmt.bookTitle', { name: activeBook.title })} · {activeChapter.title}
          </span>
          <span className="font-mono shrink-0 ml-2 text-[var(--accent-text)]">
            {mode === 'audio' ? (
              <QuickNoteTimeBadge timeRef={latestTimeRef} />
            ) : (
              t('quickNote.sentenceIndex', { index: currentSentenceIndex + 1 })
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
            {t('quickNote.myThoughtsLabel')}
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
            placeholder={t('quickNote.placeholder')}
            className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)] resize-none"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_TAG_KEYS.map((tagKey, idx) => {
            const label = t(tagKey);
            const active = selectedTagIdx === idx;
            return (
              <button
                key={tagKey}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedTagIdx(active ? null : idx)}
                className="px-2.5 py-1 rounded-full text-xs cursor-pointer transition-colors"
                style={
                  active
                    ? { backgroundColor: 'var(--accent)', color: '#fff' }
                    : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                }
              >
                #{label}
              </button>
            );
          })}
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => setOpenQuickNoteModal(false)}
            className="echo-btn-secondary"
          >
            {t('quickNote.cancel')}
          </button>
          <button type="submit" className="echo-btn-primary">
            {t('quickNote.save')}
          </button>
        </div>
      </form>
    </div>
  );
};
