import type React from 'react';
import { BookmarkPlus, Loader2, Volume2, X } from 'lucide-react';
import type { I18nKey } from '../../i18n';
import type { DictionaryEntryResult } from '../../reader/dictionaryLookup';
import type { ReaderThemeTokens } from '../../reader/readerPrefs';

export interface ReaderDictPopoverState {
  word: string;
  loading: boolean;
  entry: DictionaryEntryResult | null;
  error: string | null;
  anchor?: { left: number; top: number };
}

interface ReaderDictionaryPopoverProps {
  dictState: ReaderDictPopoverState;
  tokens: ReaderThemeTokens;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
  onClose: () => void;
  onSaveVocab: (entry: DictionaryEntryResult) => void;
}

export const ReaderDictionaryPopover: React.FC<ReaderDictionaryPopoverProps> = ({
  dictState,
  tokens,
  t,
  onClose,
  onSaveVocab,
}) => {
  return (
    <div
      role="dialog"
      aria-label={dictState.word}
      className={`fixed z-40 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border shadow-2xl p-4 space-y-2.5 text-xs font-sans ${
        dictState.anchor ? '' : 'right-4 sm:right-8'
      }`}
      style={{
        ...(dictState.anchor
          ? { left: `${dictState.anchor.left}px`, top: `${dictState.anchor.top}px` }
          : { bottom: 'calc(5.25rem + env(safe-area-inset-bottom, 0px))' }),
        backgroundColor: tokens.surface,
        borderColor: tokens.border,
        color: tokens.text,
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-bold text-sm truncate">
            {dictState.entry?.word ?? dictState.word}
          </span>
          {dictState.entry?.phonetic && (
            <span className="font-mono text-[11px]" style={{ color: tokens.muted }}>
              {dictState.entry.phonetic}
            </span>
          )}
          {dictState.entry?.audioUrl && (
            <button
              type="button"
              onClick={() => {
                if (dictState.entry?.audioUrl) {
                  void new Audio(dictState.entry.audioUrl).play().catch(() => {});
                }
              }}
              className="p-1 rounded-full hover:opacity-80 cursor-pointer"
              style={{ backgroundColor: tokens.accentSoft, color: 'var(--accent-text)' }}
              aria-label={t('reader.playPronunciation')}
            >
              <Volume2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg opacity-60 hover:opacity-100 cursor-pointer"
          aria-label={t('shelf.cancel')}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {dictState.loading ? (
        <div className="flex items-center gap-2 py-2" style={{ color: tokens.muted }}>
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>{t('reader.lookupLoading')}</span>
        </div>
      ) : dictState.error ? (
        <p style={{ color: tokens.muted }}>{dictState.error}</p>
      ) : dictState.entry ? (
        <>
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {dictState.entry.definitions.map((def, i) => (
              <div key={`${def.partOfSpeech}-${i}`} className="leading-relaxed">
                {def.partOfSpeech && (
                  <span
                    className="italic mr-1.5 font-medium"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    {def.partOfSpeech}
                  </span>
                )}
                <span>{def.definition}</span>
                {def.example && (
                  <div className="text-[11px] mt-0.5 italic" style={{ color: tokens.muted }}>
                    “{def.example}”
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="pt-2 border-t flex justify-end" style={{ borderColor: tokens.border }}>
            <button
              type="button"
              onClick={() => {
                if (dictState.entry) onSaveVocab(dictState.entry);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-white font-medium cursor-pointer hover:opacity-90"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>{t('reader.lookupSaveVocab')}</span>
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
};
