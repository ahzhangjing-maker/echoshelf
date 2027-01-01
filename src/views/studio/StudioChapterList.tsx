import React, { useMemo } from 'react';
import { HardDrive } from 'lucide-react';
import { useEchoShelf } from '../../context/EchoShelfContext';
import type { Book } from '../../types/book';
import { formatDurationHuman } from '../../utils/format';

export interface ChapterJobState {
  status: 'idle' | 'queued' | 'running' | 'done' | 'failed';
  chunkDone: number;
  chunkTotal: number;
  error?: string;
}

interface StudioChapterListProps {
  book: Book;
  selectedIndices: number[];
  onToggleIndex: (idx: number) => void;
  onSelectAll: () => void;
  onClear: () => void;
  studioTab: 'clean' | 'synthesize' | 'export';
  previewChapterIdx: number;
  onPreview: (idx: number) => void;
  jobMap: Record<number, ChapterJobState>;
}

/** Left column of the studio: chapter selection with per-chapter synthesis status. */
export const StudioChapterList: React.FC<StudioChapterListProps> = React.memo(
  ({
    book,
    selectedIndices,
    onToggleIndex,
    onSelectAll,
    onClear,
    studioTab,
    previewChapterIdx,
    onPreview,
    jobMap,
  }) => {
    const { t, resolvedLocale } = useEchoShelf();
    const selectedSet = useMemo(() => new Set(selectedIndices), [selectedIndices]);

    return (
      <section
        className="lg:col-span-4 rounded-3xl border p-4 space-y-3 flex flex-col"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold">
            {t('studio.chapterSelectHeading', {
              selected: selectedIndices.length,
              total: book.chapters.length,
            })}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSelectAll}
              className="hover:underline cursor-pointer"
              style={{ color: 'var(--accent-text)' }}
            >
              {t('studio.selectAll')}
            </button>
            <button
              type="button"
              onClick={onClear}
              className="hover:underline cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              {t('studio.clear')}
            </button>
          </div>
        </div>

        <div className="space-y-1.5 max-h-[460px] overflow-y-auto pr-1">
          {book.chapters.map((ch, idx) => {
            const checked = selectedSet.has(idx);
            const hasAudio = Boolean(ch.localBlobKey || ch.cachedAudioKey || ch.audioUrl);
            const job = jobMap[idx];
            return (
              <div
                key={ch.id}
                className="p-2.5 rounded-xl border flex items-center gap-2.5 text-xs"
                style={{
                  backgroundColor:
                    studioTab === 'clean' && previewChapterIdx === idx
                      ? 'var(--accent-soft)'
                      : 'var(--bg-app)',
                  borderColor:
                    studioTab === 'clean' && previewChapterIdx === idx
                      ? 'var(--accent)'
                      : 'var(--border-subtle)',
                }}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleIndex(idx)}
                  className="accent-[var(--accent)] cursor-pointer shrink-0"
                  aria-label={t('studio.selectChapterAria', { title: ch.title })}
                />
                <button
                  type="button"
                  onClick={() => onPreview(idx)}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="font-medium truncate">
                    {idx + 1}. {ch.title}
                  </div>
                  <div
                    className="text-[10px] mt-0.5 flex items-center gap-1.5"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <span>
                      {ch.durationSec
                        ? formatDurationHuman(ch.durationSec, resolvedLocale)
                        : t('studio.durationPending')}
                    </span>
                    {hasAudio && (
                      <span className="inline-flex items-center gap-0.5 text-[var(--success)]">
                        <HardDrive className="w-2.5 h-2.5" />
                        {t('studio.hasAudio')}
                      </span>
                    )}
                    {job?.status === 'running' && (
                      <span className="text-[var(--accent-text)]">
                        {t('studio.synthesizingProgress', {
                          done: job.chunkDone,
                          total: job.chunkTotal,
                        })}
                      </span>
                    )}
                    {job?.status === 'done' && (
                      <span className="text-[var(--success)]">{t('studio.cachedDone')}</span>
                    )}
                    {job?.status === 'failed' && (
                      <span className="text-[var(--danger)]">{t('studio.jobFailed')}</span>
                    )}
                  </div>
                </button>
              </div>
            );
          })}
        </div>
      </section>
    );
  }
);
