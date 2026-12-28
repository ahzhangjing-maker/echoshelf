import type React from 'react';
import { useEffect, useState } from 'react';
import { Check, Copy, Download, Image as ImageIcon, X } from 'lucide-react';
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
  { id: 'paper', labelZh: '纸墨暖橙', labelEn: 'Paper', swatch: '#C45D35' },
  { id: 'forest', labelZh: '护眼森绿', labelEn: 'Forest', swatch: '#345448' },
  { id: 'night', labelZh: '深夜暗黑', labelEn: 'Midnight', swatch: '#17191D' },
];

export const QuoteCardModal: React.FC<QuoteCardModalProps> = ({ payload, onClose }) => {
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
      showToast(isEn ? 'Quote card PNG downloaded!' : '金句海报 PNG 已保存到本地', 'success');
    } catch {
      showToast(isEn ? 'Failed to export quote card' : '生成海报失败，请重试', 'error');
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
        showToast(isEn ? 'Quote card image copied to clipboard!' : '海报图片已复制到剪贴板，可直接粘贴分享', 'success');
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
      aria-label={isEn ? 'Generate Shareable Quote Card' : '生成精美金句海报'}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-3xl border p-5 sm:p-6 grid grid-cols-1 md:grid-cols-[1.05fr_0.95fr] gap-5 relative max-h-[92vh] overflow-y-auto"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={isEn ? 'Close' : '关闭'}
          className="absolute top-4 right-4 p-2 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
        >
          <X className="w-4 h-4" />
        </button>

        {/* Live 1080x1350 Poster Preview */}
        <div
          className="rounded-2xl p-3 flex items-center justify-center border"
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
              {isEn ? 'Rendering poster...' : '正在渲染高清海报...'}
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="flex flex-col justify-between gap-4 pt-1">
          <div className="space-y-4">
            <div className="flex items-center gap-2 pr-8">
              <ImageIcon className="w-5 h-5" style={{ color: 'var(--accent)' }} />
              <div>
                <h2 className="font-serif-editorial text-lg font-bold leading-tight">
                  {isEn ? 'Shareable Quote Card' : '生成精美金句海报'}
                </h2>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {isEn ? '1080×1350 offline PNG · Ready for X, WeChat & RedNote' : '1080×1350 高清离线生成 · 适合朋友圈、小红书与 X 分享'}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                {isEn ? 'Poster Theme' : '选择海报主题'}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {THEME_CHIPS.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setTheme(ch.id)}
                    className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors"
                    style={
                      theme === ch.id
                        ? {
                            backgroundColor: 'var(--accent-soft)',
                            borderColor: 'var(--accent)',
                            color: 'var(--accent)',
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
                <span>{isEn ? 'Include personal note on poster' : '在海报中显示个人批注'}</span>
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
              <span>{isEn ? 'Save HD PNG (1080×1350)' : '保存高清 PNG 海报'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyImage()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? (isEn ? 'Copied!' : '已复制图片') : isEn ? 'Copy Image to Clipboard' : '复制图片到剪贴板'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
