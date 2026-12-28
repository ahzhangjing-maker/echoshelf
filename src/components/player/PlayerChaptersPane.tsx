import type React from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  CloudDownload,
  Crosshair,
  Loader2,
  Search,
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
  locale: 'zh' | 'en';
  onQueryChange: (q: string) => void;
  onToggleDesc: () => void;
  onScrollToCurrent: () => void;
  onSelectChapter: (idx: number) => void;
  onCacheChapter: (idx: number) => void;
}

export const PlayerChaptersPane: React.FC<PlayerChaptersPaneProps> = ({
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
  const isEn = locale === 'en';
  return (
    <div className="max-w-2xl mx-auto space-y-3 pb-12">
      <div
        className="flex flex-wrap items-center gap-2 sticky top-0 z-10 py-1.5 backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
        }}
      >
        <div
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl border flex-1 min-w-[160px]"
          style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
        >
          <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={chapterQuery}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={
              isEn
                ? `Filter chapters (${book.chapters.length} total)...`
                : `搜索目录（共 ${book.chapters.length} 章）...`
            }
            className="bg-transparent text-xs outline-none w-full"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>
        <button
          type="button"
          onClick={onToggleDesc}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <ArrowUpDown className="w-3.5 h-3.5" />
          <span>{chapterDesc ? (isEn ? 'Desc' : '倒序') : isEn ? 'Asc' : '正序'}</span>
        </button>
        <button
          type="button"
          onClick={onScrollToCurrent}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
        >
          <Crosshair className="w-3.5 h-3.5" />
          <span>{isEn ? 'Locate' : '定位当前'}</span>
        </button>
      </div>

      {visibleChapters.length === 0 ? (
        <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
          {isEn ? `No chapters matching "${chapterQuery}"` : `未找到包含 “${chapterQuery}” 的章节`}
        </div>
      ) : (
        <div className="space-y-2">
          {visibleChapters.map(({ ch, idx }) => {
            const isCurrent = idx === activeChapterIndex;
            const isDone = book.progress.completedChapters.includes(idx);
            const isCached = Boolean(ch.localFilePath || ch.localBlobKey || ch.cachedAudioKey);
            const tag = `${book.id}:${idx}`;
            return (
              <div
                key={ch.id}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border transition-all"
                style={{
                  backgroundColor: isCurrent ? 'var(--accent-soft)' : 'var(--bg-app)',
                  borderColor: isCurrent ? 'var(--accent)' : 'var(--border-subtle)',
                }}
              >
                <button
                  ref={isCurrent ? activeChapterBtnRef : null}
                  type="button"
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
                      {ch.durationSec ? formatDurationHuman(ch.durationSec) : isEn ? 'Play' : '点击收听'}
                      {ch.localFilePath || ch.audioUrl || ch.localBlobKey || ch.cachedAudioKey
                        ? isEn ? ' · Audio' : ' · 音频'
                        : ''}
                      {ch.textContent || ch.hasStoredText ? (isEn ? ' · Text' : ' · 文稿') : ''}
                      {ch.localFilePath
                        ? isEn ? ' · Direct Disk' : ' · 硬盘直读'
                        : isCached
                          ? isEn ? ' · Offline' : ' · 已离线'
                          : ''}
                    </div>
                  </div>
                </button>

                <div className="shrink-0 flex items-center gap-1.5">
                  {ch.audioUrl && !isCached && (
                    <button
                      type="button"
                      disabled={cachingChapterKey === tag}
                      onClick={() => onCacheChapter(idx)}
                      title={isEn ? 'Cache chapter offline' : '离线缓存本章音频'}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-50"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {cachingChapterKey === tag ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CloudDownload className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                  {isDone && <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--success)' }} />}
                  {isCurrent && isPlaying && (
                    <div className="flex items-end gap-0.5 h-3.5">
                      <span className="w-0.5 h-full bg-[var(--accent)] rounded-full animate-eq-1" />
                      <span className="w-0.5 h-full bg-[var(--accent)] rounded-full animate-eq-2" />
                      <span className="w-0.5 h-full bg-[var(--accent)] rounded-full animate-eq-3" />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
