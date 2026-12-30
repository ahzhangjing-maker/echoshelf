import type React from 'react';
import { BookA, Copy, Quote, Sparkles } from 'lucide-react';
import type { I18nKey } from '../../i18n';
import { extractLookupWord } from '../../reader/dictionaryLookup';
import type { ReaderThemeTokens } from '../../reader/readerPrefs';

export interface TextSelectionState {
  text: string;
  x: number;
  y: number;
}

interface ReaderSelectionBarProps {
  selection: TextSelectionState | null;
  tokens: ReaderThemeTokens;
  onAskAi: (text: string) => void;
  onDefineWord?: (word: string) => void;
  onQuoteCard: (text: string) => void;
  onCopy: (text: string) => void;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
}

export const ReaderSelectionBar: React.FC<ReaderSelectionBarProps> = ({
  selection,
  tokens,
  onAskAi,
  onDefineWord,
  onQuoteCard,
  onCopy,
  t,
}) => {
  if (!selection) return null;
  const lookupWord = onDefineWord ? extractLookupWord(selection.text) : null;

  return (
    <div
      role="toolbar"
      aria-label={t('reader.selAskAi')}
      onMouseDown={(e) => e.preventDefault()}
      className="fixed z-40 -translate-x-1/2 -translate-y-full flex items-center gap-1 px-1.5 py-1 rounded-full border shadow-xl backdrop-blur-md text-xs font-sans"
      style={{
        left: `${selection.x}px`,
        top: `${selection.y}px`,
        backgroundColor: tokens.surface,
        borderColor: tokens.border,
        color: tokens.text,
      }}
    >
      <button
        type="button"
        onClick={() => onAskAi(selection.text)}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium text-white cursor-pointer hover:opacity-90 transition-opacity"
        style={{ backgroundColor: 'var(--accent)' }}
      >
        <Sparkles className="w-3 h-3" />
        <span>{t('reader.selAskAi')}</span>
      </button>
      {lookupWord && onDefineWord && (
        <button
          type="button"
          onClick={() => onDefineWord(lookupWord)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium cursor-pointer hover:opacity-80 transition-opacity"
          style={{ color: tokens.text }}
        >
          <BookA className="w-3 h-3 text-[var(--accent-text)]" />
          <span>{t('reader.lookupWord')}</span>
        </button>
      )}
      <button
        type="button"
        onClick={() => onQuoteCard(selection.text)}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium cursor-pointer hover:opacity-80 transition-opacity"
        style={{ color: tokens.text }}
      >
        <Quote className="w-3 h-3 text-[var(--brand-coral)]" />
        <span>{t('reader.selQuote')}</span>
      </button>
      <button
        type="button"
        onClick={() => onCopy(selection.text)}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium cursor-pointer hover:opacity-80 transition-opacity"
        style={{ color: tokens.text }}
      >
        <Copy className="w-3 h-3" style={{ color: tokens.muted }} />
        <span>{t('reader.selCopy')}</span>
      </button>
    </div>
  );
};
