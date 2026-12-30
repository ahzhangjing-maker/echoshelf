import type React from 'react';
import { translate } from '../i18n/index';
import { useEffect, useState } from 'react';
import { useModalEscape } from '../hooks/useModalEscape';
import {
  ArrowDown,
  ArrowUp,
  FileEdit,
  GitMerge,
  ListOrdered,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type { Book, BookChapter } from '../types/book';
import { useEchoShelf } from '../context/EchoShelfContext';
import {
  deleteBookChapter,
  mergeBookChapterWithNext,
  moveBookChapter,
  renameBookChapter,
} from '../context/bookStateHelpers';
import { chapterTextKey, getChapterText, getChapterTexts, saveChapterTexts } from '../storage/mediaDb';
import { estimateTextDurationSec, formatDurationHuman } from '../utils/format';

interface ChapterEditorModalProps {
  book: Book | null;
  onClose: () => void;
}

export const ChapterEditorModal: React.FC<ChapterEditorModalProps> = ({ book, onClose }) => {
  useModalEscape(Boolean(book), onClose);
  const { updateBookChapters, resolvedLocale, showToast } = useEchoShelf();

  const [draftChapters, setDraftChapters] = useState<BookChapter[]>(() =>
    book ? book.chapters.map((c) => ({ ...c })) : []
  );
  const [editingTextIndex, setEditingTextIndex] = useState<number | null>(null);
  const [editingTextValue, setEditingTextValue] = useState('');
  const [isLoadingText, setIsLoadingText] = useState(false);

  useEffect(() => {
    if (book) {
      setDraftChapters(book.chapters.map((c) => ({ ...c })));
      setEditingTextIndex(null);
      setEditingTextValue('');
    }
  }, [book?.id]);

  if (!book) return null;

  const openTextEditor = async (idx: number) => {
    const ch = draftChapters[idx];
    if (!ch) return;
    setEditingTextIndex(idx);
    if (ch.textContent !== undefined) {
      setEditingTextValue(ch.textContent);
      return;
    }
    if (ch.hasStoredText) {
      setIsLoadingText(true);
      try {
        const stored = await getChapterText(chapterTextKey(book.id, ch.id));
        setEditingTextValue(stored ?? '');
      } finally {
        setIsLoadingText(false);
      }
    } else {
      setEditingTextValue('');
    }
  };

  const applyInlineTextEdit = () => {
    if (editingTextIndex === null) return;
    const clean = editingTextValue.trim();
    setDraftChapters((prev) =>
      prev.map((ch, idx) =>
        idx === editingTextIndex
          ? {
              ...ch,
              textContent: clean,
              hasStoredText: false,
              durationSec:
                !ch.audioUrl && !ch.localBlobKey && !ch.localFilePath && clean
                  ? estimateTextDurationSec(clean, book.language)
                  : ch.durationSec,
            }
          : ch
      )
    );
    setEditingTextIndex(null);
  };

  const handleMergeNext = async (idx: number) => {
    const cur = draftChapters[idx];
    const next = draftChapters[idx + 1];
    if (!cur || !next) return;
    // Hydrate stored texts in a single IndexedDB transaction before merging so content is never lost
    const hydrated = [...draftChapters];
    const keysToFetch: string[] = [];
    const curKey = chapterTextKey(book.id, cur.id);
    const nextKey = chapterTextKey(book.id, next.id);
    if (cur.textContent === undefined && cur.hasStoredText) keysToFetch.push(curKey);
    if (next.textContent === undefined && next.hasStoredText) keysToFetch.push(nextKey);
    if (keysToFetch.length > 0) {
      const storedMap = await getChapterTexts(keysToFetch);
      if (cur.textContent === undefined && cur.hasStoredText) {
        hydrated[idx] = { ...cur, textContent: storedMap.get(curKey) ?? '' };
      }
      if (next.textContent === undefined && next.hasStoredText) {
        hydrated[idx + 1] = { ...next, textContent: storedMap.get(nextKey) ?? '' };
      }
    }
    setDraftChapters(mergeBookChapterWithNext(hydrated, idx, book.language));
    setEditingTextIndex(null);
  };

  const handleSaveAll = async () => {
    // Persist large edited texts cleanly to IndexedDB in a single transaction if chapter is large (>40k chars)
    const finalChapters: BookChapter[] = [];
    const entriesToSave: Array<[string, string]> = [];
    for (let i = 0; i < draftChapters.length; i++) {
      const ch = { ...draftChapters[i], index: i };
      if (ch.textContent && ch.textContent.length > 40_000) {
        entriesToSave.push([chapterTextKey(book.id, ch.id), ch.textContent]);
        finalChapters.push({ ...ch, textContent: undefined, hasStoredText: true });
      } else {
        finalChapters.push(ch);
      }
    }
    if (entriesToSave.length > 0) {
      await saveChapterTexts(entriesToSave);
    }
    updateBookChapters(book.id, () => finalChapters);
    showToast(
      translate(resolvedLocale, 'chapEd.savedChaptersFor', { p0: finalChapters.length, p1: book.title }),
      'success'
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={translate(resolvedLocale, 'chapEd.editBookChapters')}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-3xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-4 border-b shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="min-w-0">
            <h3 className="font-serif-editorial text-lg font-bold flex items-center gap-2">
              <ListOrdered className="w-5 h-5 text-[var(--accent-text)] shrink-0" />
              <span className="truncate">
                {translate(resolvedLocale, 'chapEd.chapterManager', { p0: book.title })}
              </span>
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {translate(resolvedLocale, 'chapEd.chaptersRenameReorderMergeAdjacent', { p0: draftChapters.length })}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={translate(resolvedLocale, 'chapEd.close')}
            className="p-1.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Chapter List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5">
          {draftChapters.map((ch, idx) => {
            const isEditingText = editingTextIndex === idx;
            const hasText = Boolean(ch.textContent || ch.hasStoredText);
            return (
              <div
                key={ch.id}
                className="rounded-2xl border p-3 space-y-2.5"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: isEditingText ? 'var(--accent)' : 'var(--border-subtle)',
                }}
              >
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <span
                    className="text-xs font-mono font-semibold w-7 text-center shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {idx + 1}
                  </span>
                  <input
                    type="text"
                    value={ch.title}
                    onChange={(e) =>
                      setDraftChapters((prev) => renameBookChapter(prev, idx, e.target.value))
                    }
                    aria-label={translate(resolvedLocale, 'chapEd.chapterTitle', { p0: idx + 1 })}
                    className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-xl border text-xs sm:text-sm font-medium outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <span
                    className="text-[11px] font-tabular shrink-0 px-2"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {formatDurationHuman(ch.durationSec ?? 0, resolvedLocale)}
                  </span>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => setDraftChapters((prev) => moveBookChapter(prev, idx, 'up'))}
                      title={translate(resolvedLocale, 'chapEd.moveUp')}
                      aria-label={translate(resolvedLocale, 'chapEd.moveUp')}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] disabled:opacity-30 cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === draftChapters.length - 1}
                      onClick={() => setDraftChapters((prev) => moveBookChapter(prev, idx, 'down'))}
                      title={translate(resolvedLocale, 'chapEd.moveDown')}
                      aria-label={translate(resolvedLocale, 'chapEd.moveDown')}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] disabled:opacity-30 cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx >= draftChapters.length - 1}
                      onClick={() => void handleMergeNext(idx)}
                      title={translate(resolvedLocale, 'chapEd.mergeWithNextChapter')}
                      aria-label={translate(resolvedLocale, 'chapEd.mergeWithNextChapter')}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] disabled:opacity-30 cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <GitMerge className="w-3.5 h-3.5" />
                    </button>
                    {hasText && (
                      <button
                        type="button"
                        onClick={() =>
                          isEditingText ? setEditingTextIndex(null) : void openTextEditor(idx)
                        }
                        title={translate(resolvedLocale, 'chapEd.editChapterText')}
                        aria-label={translate(resolvedLocale, 'chapEd.editChapterText')}
                        aria-pressed={isEditingText}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                        style={{
                          color: isEditingText ? 'var(--accent)' : 'var(--text-secondary)',
                        }}
                      >
                        <FileEdit className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={draftChapters.length <= 1}
                      onClick={() => {
                        setDraftChapters((prev) => deleteBookChapter(prev, idx));
                        if (editingTextIndex === idx) setEditingTextIndex(null);
                      }}
                      title={translate(resolvedLocale, 'chapEd.deleteChapter')}
                      aria-label={translate(resolvedLocale, 'chapEd.deleteChapter')}
                      className="p-1.5 rounded-lg hover:bg-red-500/10 text-red-600 dark:text-red-400 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {isEditingText && (
                  <div className="space-y-2 pt-1">
                    <textarea
                      rows={6}
                      disabled={isLoadingText}
                      value={isLoadingText ? (translate(resolvedLocale, 'chapEd.loadingChapterText')) : editingTextValue}
                      onChange={(e) => setEditingTextValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          setEditingTextIndex(null);
                        }
                      }}
                      aria-label={translate(resolvedLocale, 'chapEd.editChapterText')}
                      className="w-full px-3 py-2 rounded-xl border text-xs leading-relaxed outline-none resize-y font-serif-editorial"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingTextIndex(null)}
                        className="px-3 py-1 rounded-lg text-xs cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {translate(resolvedLocale, 'chapEd.cancel')}
                      </button>
                      <button
                        type="button"
                        onClick={applyInlineTextEdit}
                        className="px-3 py-1 rounded-lg text-xs font-medium text-white cursor-pointer"
                        style={{ backgroundColor: 'var(--accent)' }}
                      >
                        {translate(resolvedLocale, 'chapEd.applyTextEdit')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div
          className="px-5 py-3.5 border-t flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {translate(resolvedLocale, 'chapEd.changesTakeEffectAfterClicking')}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
            >
              {translate(resolvedLocale, 'chapEd.cancel')}
            </button>
            <button
              type="button"
              onClick={() => void handleSaveAll()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Save className="w-4 h-4" />
              <span>{translate(resolvedLocale, 'chapEd.saveChapters')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
