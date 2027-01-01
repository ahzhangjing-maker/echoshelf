import React from 'react';
import {
  BookmarkPlus,
  Eraser,
  Languages,
  Loader2,
  MessageSquarePlus,
  Quote,
  Volume2,
  X,
} from 'lucide-react';
import type { I18nKey } from '../../i18n';
import { splitBionicSegments } from '../../reader/bionicReading';
import { applyCjkSpacing } from '../../reader/typographyHelpers';
import {
  HIGHLIGHT_PALETTE,
  type HighlightColor,
  type ReaderHighlight,
  type ReaderThemeTokens,
} from '../../reader/readerPrefs';

const HIGHLIGHT_OPTIONS: {
  color: HighlightColor;
  labelKey:
    | 'reader.highlightYellow'
    | 'reader.highlightGreen'
    | 'reader.highlightPink'
    | 'reader.highlightBlue';
}[] = [
  { color: 'yellow', labelKey: 'reader.highlightYellow' },
  { color: 'green', labelKey: 'reader.highlightGreen' },
  { color: 'pink', labelKey: 'reader.highlightPink' },
  { color: 'blue', labelKey: 'reader.highlightBlue' },
];

export interface ReaderParagraphRowProps {
  idx: number;
  para: string;
  selected: boolean;
  editingNote: boolean;
  isSpoken: boolean;
  hl?: ReaderHighlight;
  isNight: boolean;
  tokens: ReaderThemeTokens;
  noteDraft: string;
  chapterIndex: number;
  paragraphRefs: React.MutableRefObject<Record<number, HTMLDivElement | null>>;
  onSelectPara: (idx: number) => void;
  onOpenNoteEditor: (idx: number, existingNote: string) => void;
  onToggleNoteEditor: (idx: number, existingNote: string) => void;
  onChangeNoteDraft: (val: string) => void;
  onCancelNoteEditor: () => void;
  onSaveHighlightNote: (idx: number, para: string) => void;
  onHighlightParagraph: (idx: number, para: string, color: HighlightColor) => void;
  onRemoveHighlight: (chapterIndex: number, idx: number) => void;
  onSaveExcerpt: (para: string) => void;
  onOpenQuoteCard: (para: string) => void;
  onListenFromParagraph: (para: string) => void;
  translation?: string;
  isTranslating?: boolean;
  onTranslateParagraph?: (idx: number, para: string) => void;
  onDismissTranslation?: (idx: number) => void;
  focusDimming?: boolean;
  bionicReading?: boolean;
  paragraphIndent?: boolean;
  cjkSpacing?: boolean;
  searchHighlight?: string;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
}

function renderHighlightedText(text: string, query?: string): React.ReactNode {
  const q = query?.trim();
  if (!q) return text;
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  if (!lower.includes(needle)) return text;
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let matchIdx = lower.indexOf(needle, cursor);
  let key = 0;
  while (matchIdx !== -1) {
    if (matchIdx > cursor) {
      nodes.push(text.slice(cursor, matchIdx));
    }
    nodes.push(
      <mark
        key={key++}
        className="px-0.5 rounded bg-amber-300/75 text-inherit font-semibold"
      >
        {text.slice(matchIdx, matchIdx + needle.length)}
      </mark>
    );
    cursor = matchIdx + needle.length;
    matchIdx = lower.indexOf(needle, cursor);
  }
  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return nodes;
}

export const ReaderParagraphRow: React.FC<ReaderParagraphRowProps> = React.memo(
  ({
    idx,
    para,
    selected,
    editingNote,
    isSpoken,
    hl,
    isNight,
    tokens,
    noteDraft,
    chapterIndex,
    paragraphRefs,
    onSelectPara,
    onOpenNoteEditor,
    onToggleNoteEditor,
    onChangeNoteDraft,
    onCancelNoteEditor,
    onSaveHighlightNote,
    onHighlightParagraph,
    onRemoveHighlight,
    onSaveExcerpt,
    onOpenQuoteCard,
    onListenFromParagraph,
    translation,
    isTranslating,
    onTranslateParagraph,
    onDismissTranslation,
    focusDimming,
    bionicReading,
    paragraphIndent = true,
    cjkSpacing = false,
    searchHighlight,
    t,
  }) => {
    const displayPara = cjkSpacing ? applyCjkSpacing(para) : para;
    const hlPal = hl ? HIGHLIGHT_PALETTE[hl.color] : null;
    const setRowRef = React.useCallback(
      (el: HTMLDivElement | null) => {
        paragraphRefs.current[idx] = el;
      },
      [idx, paragraphRefs]
    );
    return (
      <div
        ref={setRowRef}
        className={`group${selected || editingNote ? '' : ' echo-cv-paragraph'}`}
      >
        {isSpoken && (
          <div
            className="inline-flex items-center gap-1 px-2 py-0.5 mb-1 rounded-full text-[10px] font-sans font-medium"
            style={{ backgroundColor: tokens.accentSoft, color: 'var(--accent-text)' }}
          >
            <Volume2 className="w-3 h-3 animate-pulse" />
            <span>{t('reader.speakingNow')}</span>
          </div>
        )}
        <p
          onClick={() => {
            const selText = window.getSelection()?.toString().trim();
            if (selText && selText.length >= 4) return;
            onSelectPara(idx);
          }}
          className={`rounded-xl px-3 py-1.5 -mx-3 cursor-pointer transition-all ${
            focusDimming && !selected && !isSpoken ? 'opacity-45 hover:opacity-100' : ''
          }`}
          style={{
            backgroundColor: hlPal
              ? isNight
                ? hlPal.nightBg
                : hlPal.lightBg
              : isSpoken || selected
                ? tokens.accentSoft
                : 'transparent',
            borderLeft: isSpoken
              ? '3px solid var(--accent)'
              : hlPal
                ? `3px solid ${hlPal.border}`
                : undefined,
            textIndent: paragraphIndent && para.length > 40 ? '2em' : undefined,
          }}
        >
          {bionicReading && !searchHighlight
            ? splitBionicSegments(displayPara).map((seg, si) => (
                <React.Fragment key={si}>
                  {seg.bold && <strong className="font-bold">{seg.bold}</strong>}
                  {seg.rest}
                </React.Fragment>
              ))
            : renderHighlightedText(displayPara, searchHighlight)}
        </p>

        {translation && (
          <div
            className="mt-1.5 rounded-xl px-3 py-2 text-[0.9em] leading-relaxed flex items-start justify-between gap-2"
            style={{
              backgroundColor: tokens.surface,
              color: tokens.muted,
              border: `1px solid ${tokens.border}`,
            }}
          >
            <span className="min-w-0 whitespace-pre-wrap">{translation}</span>
            {onDismissTranslation && (
              <button
                type="button"
                onClick={() => onDismissTranslation(idx)}
                className="p-0.5 rounded opacity-60 hover:opacity-100 shrink-0 cursor-pointer"
                aria-label={t('reader.closeTranslation')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {hl?.note && !editingNote && (
          <button
            type="button"
            onClick={() => onOpenNoteEditor(idx, hl.note ?? '')}
            className="mt-1.5 block w-full text-left rounded-xl px-3 py-2 text-xs font-sans leading-relaxed cursor-pointer transition-opacity hover:opacity-90"
            style={{
              backgroundColor: tokens.surface,
              color: tokens.text,
              border: `1px solid ${tokens.border}`,
              borderLeft: `3px solid ${hlPal?.border ?? 'var(--accent)'}`,
            }}
          >
            {hl.note}
          </button>
        )}

        {selected && (
          <div className="mt-1.5 mb-2 flex flex-wrap items-center gap-1.5 text-xs font-sans">
            <div
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border"
              style={{ backgroundColor: tokens.surface, borderColor: tokens.border }}
            >
              {HIGHLIGHT_OPTIONS.map((opt) => (
                <button
                  key={opt.color}
                  type="button"
                  onClick={() => onHighlightParagraph(idx, para, opt.color)}
                  title={t(opt.labelKey)}
                  aria-label={t(opt.labelKey)}
                  aria-pressed={hl?.color === opt.color}
                  className="w-4 h-4 rounded-full cursor-pointer transition-transform hover:scale-125"
                  style={{
                    backgroundColor: HIGHLIGHT_PALETTE[opt.color].dot,
                    outline: hl?.color === opt.color ? `2px solid ${tokens.text}` : 'none',
                    outlineOffset: '1px',
                  }}
                />
              ))}
              {hl && (
                <button
                  type="button"
                  onClick={() => onRemoveHighlight(chapterIndex, idx)}
                  title={t('reader.highlightClear')}
                  aria-label={t('reader.highlightClear')}
                  className="p-0.5 ml-0.5 rounded cursor-pointer hover:opacity-75"
                  style={{ color: tokens.muted }}
                >
                  <Eraser className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => onToggleNoteEditor(idx, hl?.note ?? '')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer hover:opacity-85"
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.border,
                color: tokens.text,
              }}
            >
              <MessageSquarePlus className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>{hl?.note ? t('reader.editNote') : t('reader.addNote')}</span>
            </button>

            <button
              type="button"
              onClick={() => onSaveExcerpt(para)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer hover:opacity-85"
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.border,
                color: tokens.text,
              }}
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>{t('reader.saveExcerpt')}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenQuoteCard(para)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer hover:opacity-85"
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.border,
                color: tokens.text,
              }}
            >
              <Quote className="w-3.5 h-3.5 text-[var(--brand-coral)]" />
              <span>{t('reader.quoteCard')}</span>
            </button>

            {onTranslateParagraph && (
              <button
                type="button"
                disabled={isTranslating}
                onClick={() => onTranslateParagraph(idx, para)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer hover:opacity-85 disabled:opacity-60"
                style={{
                  backgroundColor: tokens.surface,
                  borderColor: tokens.border,
                  color: tokens.text,
                }}
              >
                {isTranslating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-text)]" />
                ) : (
                  <Languages className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                )}
                <span>{translation ? t('reader.retranslate') : t('reader.translate')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onListenFromParagraph(para)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-white cursor-pointer hover:opacity-90"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>{t('reader.readFromHere')}</span>
            </button>
          </div>
        )}

        {editingNote && (
          <div
            className="mt-2 mb-3 rounded-xl border p-2.5 space-y-2 font-sans"
            style={{
              backgroundColor: tokens.surface,
              borderColor: tokens.border,
            }}
          >
            <textarea
              rows={2}
              value={noteDraft}
              onChange={(e) => onChangeNoteDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  onSaveHighlightNote(idx, para);
                } else if (e.key === 'Escape') {
                  e.stopPropagation();
                  onCancelNoteEditor();
                }
              }}
              placeholder={t('reader.notePlaceholder')}
              aria-label={t('reader.notePlaceholder')}
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none resize-none"
              style={{
                backgroundColor: tokens.bg,
                borderColor: tokens.border,
                color: tokens.text,
              }}
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onCancelNoteEditor}
                className="px-2.5 py-1 rounded-lg text-xs cursor-pointer hover:opacity-80"
                style={{ color: tokens.muted }}
              >
                {t('shelf.cancel')}
              </button>
              <button
                type="button"
                onClick={() => onSaveHighlightNote(idx, para)}
                className="px-3 py-1 rounded-lg text-xs font-medium text-white cursor-pointer hover:opacity-90"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {t('reader.saveNote')}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
);
