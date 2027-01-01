import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { useModalEscape } from '../hooks/useModalEscape';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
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
import { chapterTextKey, saveChapterTexts } from '../storage/mediaDb';
import { loadBookChapterText, loadBookChapterTexts } from '../studio/audiobookBuilder';
import { estimateTextDurationSec, formatDurationHuman } from '../utils/format';

interface ChapterEditorModalProps {
  book: Book | null;
  onClose: () => void;
}

export const ChapterEditorModal: React.FC<ChapterEditorModalProps> = ({ book, onClose }) => {
  const { updateBookChapters, resolvedLocale, t, showToast } = useEchoShelf();

  const [draftChapters, setDraftChapters] = useState<BookChapter[]>(() =>
    book ? book.chapters.map((c) => ({ ...c })) : []
  );
  const [editingTextIndex, setEditingTextIndex] = useState<number | null>(null);
  const [editingTextValue, setEditingTextValue] = useState('');
  const [isLoadingText, setIsLoadingText] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap(Boolean(book), dialogRef);
  useModalEscape(Boolean(book), () => {
    if (editingTextIndex !== null) {
      setEditingTextIndex(null);
    } else {
      onClose();
    }
  });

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
    setIsLoadingText(true);
    try {
      const loaded = await loadBookChapterText(book.id, ch);
      setEditingTextValue(loaded);
    } finally {
      setIsLoadingText(false);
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
    // Hydrate lazy/stored texts before merging so content is never lost
    const hydrated = [...draftChapters];
    const toLoad: BookChapter[] = [];
    if (cur.textContent === undefined) toLoad.push(cur);
    if (next.textContent === undefined) toLoad.push(next);
    if (toLoad.length > 0) {
      const texts = await loadBookChapterTexts(book.id, toLoad).catch(() =>
        toLoad.map(() => '')
      );
      let cursor = 0;
      if (cur.textContent === undefined) {
        hydrated[idx] = { ...cur, textContent: texts[cursor++] ?? '' };
      }
      if (next.textContent === undefined) {
        hydrated[idx + 1] = { ...next, textContent: texts[cursor++] ?? '' };
      }
    }
    setDraftChapters(mergeBookChapterWithNext(hydrated, idx, book.language));
    setEditingTextIndex(null);
  };

  const handleSaveAll = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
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
        t('chapEd.savedChaptersFor', { p0: finalChapters.length, p1: book.title }),
        'success'
      );
      onClose();
    } catch {
      showToast(t('chapEd.saveFailed'), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t('chapEd.editBookChapters')}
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
                {t('chapEd.chapterManager', { p0: book.title })}
              </span>
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {t('chapEd.chaptersRenameReorderMergeAdjacent', { p0: draftChapters.length })}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('chapEd.close')}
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
                    aria-label={t('chapEd.chapterTitle', { p0: idx + 1 })}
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
                      title={t('chapEd.moveUp')}
                      aria-label={t('chapEd.moveUp')}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] disabled:opacity-30 cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === draftChapters.length - 1}
                      onClick={() => setDraftChapters((prev) => moveBookChapter(prev, idx, 'down'))}
                      title={t('chapEd.moveDown')}
                      aria-label={t('chapEd.moveDown')}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] disabled:opacity-30 cursor-pointer"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx >= draftChapters.length - 1}
                      onClick={() => void handleMergeNext(idx)}
                      title={t('chapEd.mergeWithNextChapter')}
                      aria-label={t('chapEd.mergeWithNextChapter')}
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
                        title={t('chapEd.editChapterText')}
                        aria-label={t('chapEd.editChapterText')}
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
                      title={t('chapEd.deleteChapter')}
                      aria-label={t('chapEd.deleteChapter')}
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
                      value={isLoadingText ? t('chapEd.loadingChapterText') : editingTextValue}
                      onChange={(e) => setEditingTextValue(e.target.value)}
                      aria-label={t('chapEd.editChapterText')}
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
                        {t('chapEd.cancel')}
                      </button>
                      <button
                        type="button"
                        disabled={isLoadingText}
                        onClick={applyInlineTextEdit}
                        className="px-3 py-1 rounded-lg text-xs font-medium text-white cursor-pointer disabled:opacity-50"
                        style={{ backgroundColor: 'var(--accent)' }}
                      >
                        {t('chapEd.applyTextEdit')}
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
            {t('chapEd.changesTakeEffectAfterClicking')}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
            >
              {t('chapEd.cancel')}
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSaveAll()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Save className="w-4 h-4" />
              <span>{t('chapEd.saveChapters')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
