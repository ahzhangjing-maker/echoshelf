import type { ResolvedLocale } from '../../i18n';
import React, { useState } from 'react';
import { translate } from '../../i18n/index';
import { BookmarkPlus, Eye, FileText, Share2 } from 'lucide-react';
import type { PlaybackMode, TranscriptFontSize } from '../../types/book';

const FOCUS_READING_STORAGE_KEY = 'echoshelf_focus_reading_v1';

const FONT_SIZE_CLASS: Record<TranscriptFontSize, string> = {
  sm: 'text-sm leading-7',
  md: 'text-[15.5px] leading-8',
  lg: 'text-lg leading-9',
  xl: 'text-xl leading-10',
};

interface PlayerTranscriptPaneProps {
  sentences: string[];
  renderedSentences: string[];
  winStart: number;
  winEnd: number;
  isWindowed: boolean;
  currentSentenceIndex: number;
  mode: PlaybackMode;
  abLoop: { a: number | null; b: number | null; active: boolean };
  fontSize: TranscriptFontSize;
  activeSentenceRef: React.RefObject<HTMLDivElement | null>;
  locale: ResolvedLocale;
  onShowFull: () => void;
  onShiftWindow: (anchor: number) => void;
  onJumpSentence: (idx: number) => void;
  onBookmarkSentence: (sentence: string) => void;
  onShareQuote: (sentence: string) => void;
}

interface TranscriptSentenceRowProps {
  idx: number;
  sentence: string;
  isCurrent: boolean;
  distanceFromCurrent: number;
  inTtsLoop: boolean;
  focusMode: boolean;
  fontSizeClass: string;
  activeSentenceRef: React.RefObject<HTMLDivElement | null>;
  shareTitle: string;
  bookmarkTitle: string;
  onJumpSentence: (idx: number) => void;
  onBookmarkSentence: (sentence: string) => void;
  onShareQuote: (sentence: string) => void;
}

const TranscriptSentenceRow: React.FC<TranscriptSentenceRowProps> = React.memo(
  ({
    idx,
    sentence,
    isCurrent,
    distanceFromCurrent,
    inTtsLoop,
    focusMode,
    fontSizeClass,
    activeSentenceRef,
    shareTitle,
    bookmarkTitle,
    onJumpSentence,
    onBookmarkSentence,
    onShareQuote,
  }) => (
    <div
      ref={isCurrent ? activeSentenceRef : null}
      role="button"
      tabIndex={0}
      aria-current={isCurrent ? 'true' : undefined}
      onClick={() => onJumpSentence(idx)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onJumpSentence(idx);
        }
      }}
      className={`group relative rounded-xl px-4 py-2.5 pr-16 transition-[opacity,background-color,color] duration-300 cursor-pointer font-serif-editorial ${fontSizeClass} hover:!opacity-100 ${
        isCurrent ? 'font-semibold' : ''
      }`}
      style={{
        opacity: isCurrent
          ? 1
          : focusMode
            ? 0.34
            : distanceFromCurrent === 1
              ? 0.78
              : distanceFromCurrent === 2
                ? 0.62
                : 0.48,
        ...(isCurrent
          ? {
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--text-primary)',
              boxShadow: 'inset 3px 0 0 var(--accent)',
            }
          : inTtsLoop
            ? {
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-primary)',
                boxShadow: 'inset 2px 0 0 var(--accent)',
              }
            : { color: 'var(--text-secondary)' }),
      }}
    >
      <span>{sentence}</span>
      <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 absolute right-2 top-2 flex items-center gap-1 transition-opacity">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onShareQuote(sentence);
          }}
          title={shareTitle}
          aria-label={shareTitle}
          className="p-1.5 rounded-lg cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--text-secondary)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <Share2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onBookmarkSentence(sentence);
          }}
          title={bookmarkTitle}
          aria-label={bookmarkTitle}
          className="p-1.5 rounded-lg cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--accent-text)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <BookmarkPlus className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  )
);

export const PlayerTranscriptPane: React.FC<PlayerTranscriptPaneProps> = React.memo(({
  sentences,
  renderedSentences,
  winStart,
  winEnd,
  isWindowed,
  currentSentenceIndex,
  mode,
  abLoop,
  fontSize,
  activeSentenceRef,
  locale,
  onShowFull,
  onShiftWindow,
  onJumpSentence,
  onBookmarkSentence,
  onShareQuote,
}) => {
  const [focusMode, setFocusMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(FOCUS_READING_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const toggleFocusMode = () => {
    setFocusMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(FOCUS_READING_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  if (sentences.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center py-16 px-6">
        <FileText className="w-10 h-10 mb-3 opacity-35" style={{ color: 'var(--text-muted)' }} />
        <p className="font-medium text-sm mb-1">
          {translate(locale, 'pTranscript.noSyncedTranscriptForThis')}
        </p>
        <p className="text-xs max-w-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {translate(locale, 'pTranscript.listenDirectlyAndAddTimestamped')}
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-2 pb-16">
      <div
        className="text-xs pb-2.5 mb-3 border-b flex flex-wrap items-center justify-between gap-2"
        style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
      >
        <span>
          {translate(locale, 'pTranscript.clickAnySentenceToJump')}
        </span>
        <div className="flex flex-wrap items-center gap-2 font-tabular">
          <button
            type="button"
            onClick={toggleFocusMode}
            aria-pressed={focusMode}
            title={translate(locale, 'pTranscript.focusModeTitle')}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            style={
              focusMode
                ? {
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent)',
                    color: 'var(--accent-text)',
                  }
                : {
                    backgroundColor: 'transparent',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-muted)',
                  }
            }
          >
            <Eye className="w-3 h-3 shrink-0" />
            <span>{translate(locale, 'pTranscript.focusMode')}</span>
          </button>
          {isWindowed ? (
            <button
              type="button"
              onClick={onShowFull}
              className="text-[11px] font-medium hover:underline cursor-pointer text-left"
              style={{ color: 'var(--accent-text)' }}
            >
              {translate(locale, 'pTranscript.windowedExpandAll', { p0: winStart + 1, p1: winEnd, p2: sentences.length })}
            </button>
          ) : (
            <span>{translate(locale, 'pTranscript.sentences', { p0: sentences.length })}</span>
          )}
        </div>
      </div>

      {isWindowed && winStart > 0 && (
        <button
          type="button"
          onClick={() => onShiftWindow(Math.max(0, winStart - 60))}
          className="w-full py-2 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)]"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
        >
          {translate(locale, 'pTranscript.loadEarlierParagraphsAbove', { p0: winStart })}
        </button>
      )}

      {(() => {
        const shareTitle = translate(locale, 'pTranscript.createQuoteCardPng');
        const bookmarkTitle = translate(locale, 'pTranscript.saveSentenceAsBookmark');
        const fontSizeClass = FONT_SIZE_CLASS[fontSize];
        return renderedSentences.map((sentence, offset) => {
          const idx = winStart + offset;
          const isCurrent = idx === currentSentenceIndex;
          const inTtsLoop =
            mode === 'tts' &&
            abLoop.active &&
            abLoop.a !== null &&
            abLoop.b !== null &&
            idx >= abLoop.a &&
            idx <= abLoop.b;
          return (
            <TranscriptSentenceRow
              key={idx}
              idx={idx}
              sentence={sentence}
              isCurrent={isCurrent}
              distanceFromCurrent={Math.abs(idx - currentSentenceIndex)}
              inTtsLoop={inTtsLoop}
              focusMode={focusMode}
              fontSizeClass={fontSizeClass}
              activeSentenceRef={activeSentenceRef}
              shareTitle={shareTitle}
              bookmarkTitle={bookmarkTitle}
              onJumpSentence={onJumpSentence}
              onBookmarkSentence={onBookmarkSentence}
              onShareQuote={onShareQuote}
            />
          );
        });
      })()}

      {isWindowed && winEnd < sentences.length && (
        <button
          type="button"
          onClick={() => onShiftWindow(Math.min(sentences.length - 1, winEnd + 60))}
          className="w-full py-2 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)]"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
        >
          {translate(locale, 'pTranscript.loadFollowingParagraphsBelow', { p0: sentences.length - winEnd })}
        </button>
      )}
    </div>
  );
});
