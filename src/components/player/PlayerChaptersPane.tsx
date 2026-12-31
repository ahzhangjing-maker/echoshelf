import type { ResolvedLocale } from '../../i18n';
import React, { useMemo } from 'react';
import { translate } from '../../i18n/index';
import {
  ArrowUpDown,
  CheckCircle2,
  CloudDownload,
  Crosshair,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import type { Book, BookChapter } from '../../types/book';
import { formatDurationHuman } from '../../utils/format';

interface PlayerChaptersPaneProps {
  book: Book;
  activeChapterIndex: number;
  isPlaying: boolean;
  chapterQuery: string;
  chapterDesc: boolean;
  visibleChapters: { ch: BookChapter; idx: number }[];
  cachingChapterKey: string | null;
  activeChapterBtnRef: React.RefObject<HTMLButtonElement | null>;
  locale: ResolvedLocale;
  onQueryChange: (q: string) => void;
  onToggleDesc: () => void;
  onScrollToCurrent: () => void;
  onSelectChapter: (idx: number) => void;
  onCacheChapter: (idx: number) => void;
}

interface ChapterRowProps {
  ch: BookChapter;
  idx: number;
  isCurrent: boolean;
  isPlayingCurrent: boolean;
  isDone: boolean;
  isCaching: boolean;
  activeChapterBtnRef: React.RefObject<HTMLButtonElement | null>;
  locale: ResolvedLocale;
  onSelectChapter: (idx: number) => void;
  onCacheChapter: (idx: number) => void;
}

const ChapterRow: React.FC<ChapterRowProps> = React.memo(
  ({
    ch,
    idx,
    isCurrent,
    isPlayingCurrent,
    isDone,
    isCaching,
    activeChapterBtnRef,
    locale,
    onSelectChapter,
    onCacheChapter,
  }) => {
    const isCached = Boolean(ch.localFilePath || ch.localBlobKey || ch.cachedAudioKey);
    return (
      <div
        className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border transition-all"
        style={{
          backgroundColor: isCurrent ? 'var(--accent-soft)' : 'var(--bg-app)',
          borderColor: isCurrent ? 'var(--accent)' : 'var(--border-subtle)',
        }}
      >
        <button
          ref={isCurrent ? activeChapterBtnRef : null}
          type="button"
          aria-current={isCurrent ? 'true' : undefined}
          onClick={() => onSelectChapter(idx)}
          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
        >
          <span
            className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-semibold font-tabular shrink-0"
            style={
              isCurrent
                ? { backgroundColor: 'var(--accent)', color: '#fff' }
                : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
            }
          >
            {idx + 1}
          </span>
          <div className="min-w-0">
            <div
              className="text-sm font-medium truncate"
              style={{ color: isCurrent ? 'var(--accent)' : 'var(--text-primary)' }}
            >
              {ch.title}
            </div>
            <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {ch.durationSec ? formatDurationHuman(ch.durationSec) : translate(locale, 'pChapters.play')}
              {ch.localFilePath || ch.audioUrl || ch.localBlobKey || ch.cachedAudioKey
                ? translate(locale, 'pChapters.audio')
                : ''}
              {ch.textContent || ch.hasStoredText ? translate(locale, 'pChapters.text') : ''}
              {ch.localFilePath
                ? translate(locale, 'pChapters.directDisk')
                : isCached
                  ? translate(locale, 'pChapters.offline')
                  : ''}
            </div>
          </div>
        </button>

        <div className="shrink-0 flex items-center gap-1.5">
          {ch.audioUrl && !isCached && (
            <button
              type="button"
              disabled={isCaching}
              onClick={() => onCacheChapter(idx)}
              title={translate(locale, 'pChapters.cacheChapterOffline')}
              aria-label={translate(locale, 'pChapters.cacheChapterOffline')}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-50"
              style={{ color: 'var(--text-muted)' }}
            >
              {isCaching ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CloudDownload className="w-3.5 h-3.5" />
              )}
            </button>
          )}
          {isDone && <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--success)' }} />}
          {isPlayingCurrent && (
            <div className="flex items-end gap-0.5 h-3.5">
              <span className="w-0.5 h-full bg-[var(--accent)] rounded-full animate-eq-1" />
              <span className="w-0.5 h-full bg-[var(--accent)] rounded-full animate-eq-2" />
              <span className="w-0.5 h-full bg-[var(--accent)] rounded-full animate-eq-3" />
            </div>
          )}
        </div>
      </div>
    );
  }
);

export const PlayerChaptersPane: React.FC<PlayerChaptersPaneProps> = React.memo(({
  book,
  activeChapterIndex,
  isPlaying,
  chapterQuery,
  chapterDesc,
  visibleChapters,
  cachingChapterKey,
  activeChapterBtnRef,
  locale,
  onQueryChange,
  onToggleDesc,
  onScrollToCurrent,
  onSelectChapter,
  onCacheChapter,
}) => {
  const completedChapterSet = useMemo(
    () => new Set(book.progress.completedChapters),
    [book.progress.completedChapters]
  );
  return (
    <div className="max-w-2xl mx-auto space-y-3 pb-12">
      <div
        className="flex flex-wrap items-center gap-2 sticky top-0 z-10 py-1.5 backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
        }}
      >
        <div
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl border flex-1 min-w-[160px] focus-within:border-[var(--accent)]"
          style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
        >
          <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={chapterQuery}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && chapterQuery) {
                e.stopPropagation();
                onQueryChange('');
              }
            }}
            aria-label={translate(locale, 'pChapters.filterChaptersTotal', { p0: book.chapters.length })}
            placeholder={
              translate(locale, 'pChapters.filterChaptersTotal', { p0: book.chapters.length })
            }
            className="bg-transparent text-xs outline-none w-full"
            style={{ color: 'var(--text-primary)' }}
          />
          {chapterQuery && (
            <button
              type="button"
              aria-label={translate(locale, 'pal.clearSearch')}
              onClick={() => onQueryChange('')}
              className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
        <button
          type="button"
          aria-pressed={chapterDesc}
          onClick={onToggleDesc}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <ArrowUpDown className="w-3.5 h-3.5" />
          <span>{chapterDesc ? (translate(locale, 'pChapters.desc')) : translate(locale, 'pChapters.asc')}</span>
        </button>
        <button
          type="button"
          onClick={onScrollToCurrent}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
        >
          <Crosshair className="w-3.5 h-3.5" />
          <span>{translate(locale, 'pChapters.locate')}</span>
        </button>
      </div>

      {visibleChapters.length === 0 ? (
        <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
          {translate(locale, 'pChapters.noChaptersMatching', { p0: chapterQuery })}
        </div>
      ) : (
        <div className="space-y-2">
          {visibleChapters.map(({ ch, idx }) => {
            const isCurrent = idx === activeChapterIndex;
            const tag = `${book.id}:${idx}`;
            return (
              <ChapterRow
                key={ch.id}
                ch={ch}
                idx={idx}
                isCurrent={isCurrent}
                isPlayingCurrent={isCurrent && isPlaying}
                isDone={completedChapterSet.has(idx)}
                isCaching={cachingChapterKey === tag}
                activeChapterBtnRef={activeChapterBtnRef}
                locale={locale}
                onSelectChapter={onSelectChapter}
                onCacheChapter={onCacheChapter}
              />
            );
          })}
        </div>
      )}
    </div>
  );
});
