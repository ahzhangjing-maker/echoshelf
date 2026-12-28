import type React from 'react';
import { BookmarkPlus, FileText, Share2 } from 'lucide-react';
import type { PlaybackMode, TranscriptFontSize } from '../../types/book';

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
  locale: 'zh' | 'en';
  onShowFull: () => void;
  onShiftWindow: (anchor: number) => void;
  onJumpSentence: (idx: number) => void;
  onBookmarkSentence: (sentence: string) => void;
  onShareQuote: (sentence: string) => void;
}

export const PlayerTranscriptPane: React.FC<PlayerTranscriptPaneProps> = ({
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
  const isEn = locale === 'en';

  if (sentences.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center py-16 px-6">
        <FileText className="w-10 h-10 mb-3 opacity-35" style={{ color: 'var(--text-muted)' }} />
        <p className="font-medium text-sm mb-1">
          {isEn ? 'No synced transcript for this chapter' : '当前章节暂无同步文稿'}
        </p>
        <p className="text-xs max-w-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {isEn
            ? 'Listen directly and add timestamped bookmarks anytime; import TXT/EPUB/PDF/DOCX/MOBI or web articles for sentence-synced highlighting.'
            : '纯音频有声书可直接聆听并随时打时间戳书签；导入 TXT / EPUB / PDF / DOCX / MOBI 或网页文章可享逐句同步高亮。'}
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
          {isEn
            ? 'Click any sentence to jump · Hover to bookmark or create quote card'
            : '点击任意句子跳转朗读 · 悬停右侧一键摘录书签或生成金句海报'}
        </span>
        <div className="flex items-center gap-2 font-tabular">
          {isWindowed ? (
            <button
              type="button"
              onClick={onShowFull}
              className="text-[11px] font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--accent)' }}
            >
              {isEn
                ? `Windowed (${winStart + 1}–${winEnd}/${sentences.length}) · Expand all`
                : `已智能分窗 (${winStart + 1}~${winEnd}/${sentences.length}) · 展开全文`}
            </button>
          ) : (
            <span>{isEn ? `${sentences.length} sentences` : `共 ${sentences.length} 句`}</span>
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
          {isEn
            ? `↑ Load earlier paragraphs (${winStart} above)`
            : `↑ 加载更早段落（前方还有 ${winStart} 句）`}
        </button>
      )}

      {renderedSentences.map((sentence, offset) => {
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
          <div
            key={idx}
            ref={isCurrent ? activeSentenceRef : null}
            onClick={() => onJumpSentence(idx)}
            className={`group relative rounded-xl px-4 py-2.5 pr-16 transition-all cursor-pointer font-serif-editorial ${FONT_SIZE_CLASS[fontSize]}`}
            style={
              isCurrent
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
                  : { color: 'var(--text-secondary)' }
            }
          >
            <span>{sentence}</span>
            <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 absolute right-2 top-2 flex items-center gap-1 transition-opacity">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onShareQuote(sentence);
                }}
                title={isEn ? 'Create Quote Card PNG' : '生成精美金句海报'}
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
                title={isEn ? 'Save sentence as bookmark' : '收藏此句为书签'}
                className="p-1.5 rounded-lg cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--accent)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })}

      {isWindowed && winEnd < sentences.length && (
        <button
          type="button"
          onClick={() => onShiftWindow(Math.min(sentences.length - 1, winEnd + 60))}
          className="w-full py-2 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)]"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
        >
          {isEn
            ? `↓ Load following paragraphs (${sentences.length - winEnd} below)`
            : `↓ 加载后续段落（下方还有 ${sentences.length - winEnd} 句）`}
        </button>
      )}
    </div>
  );
};
