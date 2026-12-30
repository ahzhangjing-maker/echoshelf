import type React from 'react';
import { translate } from '../i18n/index';
import { useEffect, useState } from 'react';
import { Check, Copy, Download, Image as ImageIcon, X } from 'lucide-react';
import { useModalEscape } from '../hooks/useModalEscape';
import {
  renderQuoteCardPngBlob,
  renderQuoteCardToCanvas,
  type QuoteCardTheme,
} from '../utils/quoteCardGenerator';
import { useEchoShelf } from '../context/EchoShelfContext';

export interface QuoteCardPayload {
  excerpt: string;
  note?: string;
  bookTitle: string;
  author?: string;
  chapterTitle?: string;
}

interface QuoteCardModalProps {
  payload: QuoteCardPayload | null;
  onClose: () => void;
}

const THEME_CHIPS: { id: QuoteCardTheme; labelZh: string; labelEn: string; swatch: string }[] = [
  { id: 'paper', labelZh: '纸墨清蓝', labelEn: 'Paper', swatch: '#4F46E5' },
  { id: 'forest', labelZh: '护眼森绿', labelEn: 'Forest', swatch: '#345448' },
  { id: 'night', labelZh: '深夜暗黑', labelEn: 'Midnight', swatch: '#17191D' },
];

export const QuoteCardModal: React.FC<QuoteCardModalProps> = ({ payload, onClose }) => {
  useModalEscape(Boolean(payload), onClose);
  const { resolvedLocale, showToast } = useEchoShelf();
  const isEn = resolvedLocale === 'en';
  const [theme, setTheme] = useState<QuoteCardTheme>('paper');
  const [showNote, setShowNote] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!payload) return;
    const canvas = renderQuoteCardToCanvas({
      ...payload,
      theme,
      showNote,
      locale: resolvedLocale,
    });
    setPreviewUrl(canvas.toDataURL('image/png'));
  }, [payload, theme, showNote, resolvedLocale]);

  if (!payload) return null;

  const handleDownload = async () => {
    try {
      const blob = await renderQuoteCardPngBlob({
        ...payload,
        theme,
        showNote,
        locale: resolvedLocale,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeName = payload.bookTitle.replace(/[\\/:*?"<>|]/g, '_').slice(0, 28);
      a.href = url;
      a.download = `EchoShelf-${safeName}-quote.png`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast(translate(resolvedLocale, 'quote.quoteCardPngDownloaded'), 'success');
    } catch {
      showToast(translate(resolvedLocale, 'quote.failedToExportQuoteCard'), 'error');
    }
  };

  const handleCopyImage = async () => {
    try {
      const blob = await renderQuoteCardPngBlob({
        ...payload,
        theme,
        showNote,
        locale: resolvedLocale,
      });
      if (navigator.clipboard && 'ClipboardItem' in window) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopied(true);
        showToast(translate(resolvedLocale, 'quote.quoteCardImageCopiedTo'), 'success');
        window.setTimeout(() => setCopied(false), 2200);
      } else {
        await handleDownload();
      }
    } catch {
      await handleDownload();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[76] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={translate(resolvedLocale, 'quote.generateShareableQuoteCard')}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-3xl border p-5 sm:p-6 grid grid-cols-1 md:grid-cols-[1.05fr_0.95fr] gap-5 relative overflow-hidden max-h-[92vh] overflow-y-auto"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1"
          style={{
            background: 'linear-gradient(90deg, var(--brand-indigo-i2, var(--accent)), var(--brand-coral, #FF622E))',
          }}
        />
        <button
          type="button"
          onClick={onClose}
          aria-label={translate(resolvedLocale, 'chapEd.close')}
          className="absolute top-4 right-4 p-2 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
        >
          <X className="w-4 h-4" />
        </button>

        {/* Live 1080x1350 Poster Preview */}
        <div
          className="rounded-2xl p-3 flex items-center justify-center border ring-1 ring-inset ring-black/5"
          style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
        >
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Quote Card Preview"
              className="w-full max-h-[420px] object-contain rounded-xl shadow-md"
            />
          ) : (
            <div className="py-24 text-xs" style={{ color: 'var(--text-muted)' }}>
              {translate(resolvedLocale, 'quote.renderingPoster')}
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="flex flex-col justify-between gap-4 pt-1">
          <div className="space-y-4">
            <div className="flex items-center gap-2 pr-8">
              <ImageIcon className="w-5 h-5" style={{ color: 'var(--accent-text)' }} />
              <div>
                <h2 className="font-serif-editorial text-lg font-bold leading-tight">
                  {translate(resolvedLocale, 'quote.shareableQuoteCard')}
                </h2>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {translate(resolvedLocale, 'quote.10801350OfflinePngReady')}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                {translate(resolvedLocale, 'quote.posterTheme')}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {THEME_CHIPS.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    aria-pressed={theme === ch.id}
                    onClick={() => setTheme(ch.id)}
                    className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors"
                    style={
                      theme === ch.id
                        ? {
                            backgroundColor: 'var(--accent-soft)',
                            borderColor: 'var(--accent)',
                            color: 'var(--accent-text)',
                          }
                        : {
                            backgroundColor: 'var(--bg-app)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                      style={{ backgroundColor: ch.swatch }}
                    />
                    <span>{isEn ? ch.labelEn : ch.labelZh}</span>
                  </button>
                ))}
              </div>
            </div>

            {payload.note?.trim() && (
              <label className="flex items-center justify-between p-3 rounded-xl border text-xs cursor-pointer" style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}>
                <span>{translate(resolvedLocale, 'quote.includePersonalNoteOnPoster')}</span>
                <input
                  type="checkbox"
                  checked={showNote}
                  onChange={(e) => setShowNote(e.target.checked)}
                  className="accent-[var(--accent)] w-4 h-4"
                />
              </label>
            )}

            <div
              className="p-3 rounded-xl text-xs leading-relaxed line-clamp-4 font-serif-editorial"
              style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-secondary)' }}
            >
              “{payload.excerpt}”
            </div>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => void handleDownload()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer hover:opacity-95 transition-opacity"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Download className="w-4 h-4" />
              <span>{translate(resolvedLocale, 'quote.saveHdPng10801350')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyImage()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? (translate(resolvedLocale, 'quote.copied')) : translate(resolvedLocale, 'quote.copyImageToClipboard')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
