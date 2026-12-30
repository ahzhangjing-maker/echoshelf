import type React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { I18nKey } from '../../i18n';
import type { ReaderThemeTokens } from '../../reader/readerPrefs';

export interface ReaderFooterNavProps {
  viewMode: 'scroll' | 'paged';
  tokens: ReaderThemeTokens;
  pageIndex: number;
  pageCount: number;
  canPrevPage: boolean;
  canNextPage: boolean;
  chapterIndex: number;
  chapterCount: number;
  onPrevPage: () => void;
  onNextPage: () => void;
  onGoToChapter: (index: number) => void;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
}

export const ReaderFooterNav: React.FC<ReaderFooterNavProps> = ({
  viewMode,
  tokens,
  pageIndex,
  pageCount,
  canPrevPage,
  canNextPage,
  chapterIndex,
  chapterCount,
  onPrevPage,
  onNextPage,
  onGoToChapter,
  t,
}) => {
  if (viewMode === 'paged') {
    return (
      <footer
        className="mt-10 pt-5 border-t flex items-center justify-between gap-3 font-sans"
        style={{ borderColor: tokens.border }}
      >
        <button
          type="button"
          disabled={!canPrevPage}
          onClick={onPrevPage}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs sm:text-sm font-medium cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
          style={{
            backgroundColor: tokens.surface,
            borderColor: tokens.border,
            color: tokens.text,
          }}
        >
          <ChevronLeft className="w-4 h-4" />
          <span>{pageIndex === 0 ? t('reader.prevChapter') : t('reader.prevPage')}</span>
        </button>

        <div className="text-center">
          <div className="text-xs font-mono font-medium" style={{ color: tokens.text }}>
            {t('reader.pageCounter', {
              current: pageCount > 0 ? pageIndex + 1 : 0,
              total: pageCount,
            })}
          </div>
          <div className="text-[10px] hidden sm:block mt-0.5" style={{ color: tokens.muted }}>
            {t('reader.pagedHint')}
          </div>
        </div>

        <button
          type="button"
          disabled={!canNextPage}
          onClick={onNextPage}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-white cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-opacity"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          <span>
            {pageIndex >= Math.max(0, pageCount - 1)
              ? t('reader.nextChapter')
              : t('reader.nextPage')}
          </span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </footer>
    );
  }

  return (
    <footer
      className="mt-12 pt-6 border-t flex items-center justify-between gap-3 font-sans"
      style={{ borderColor: tokens.border }}
    >
      <button
        type="button"
        disabled={chapterIndex <= 0}
        onClick={() => onGoToChapter(chapterIndex - 1)}
        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs sm:text-sm font-medium cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
        style={{
          backgroundColor: tokens.surface,
          borderColor: tokens.border,
          color: tokens.text,
        }}
      >
        <ChevronLeft className="w-4 h-4" />
        <span>{t('reader.prevChapter')}</span>
      </button>

      <span className="text-xs font-mono" style={{ color: tokens.muted }}>
        {chapterIndex + 1} / {chapterCount}
      </span>

      <button
        type="button"
        disabled={chapterIndex >= chapterCount - 1}
        onClick={() => onGoToChapter(chapterIndex + 1)}
        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-white cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-opacity"
        style={{ backgroundColor: 'var(--accent)' }}
      >
        <span>{t('reader.nextChapter')}</span>
        <ChevronRight className="w-4 h-4" />
      </button>
    </footer>
  );
};
