/**
 * Editorial 1080x1350 Shareable Quote Card PNG Generator (pure HTML5 Canvas, 100% offline).
 * Features authentic EchoShelf · 回声 Scheme B brand mark & Paper / Forest / Midnight themes.
 */

export type QuoteCardTheme = 'paper' | 'forest' | 'night';

export interface QuoteCardOptions {
  excerpt: string;
  note?: string;
  bookTitle: string;
  author?: string;
  chapterTitle?: string;
  theme: QuoteCardTheme;
  showNote?: boolean;
  locale?: 'zh' | 'en';
}

interface ThemeStyle {
  bgOuter: string;
  bgCard: string;
  border: string;
  quoteMark: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  divider: string;
  noteBg: string;
}

const CARD_THEMES: Record<QuoteCardTheme, ThemeStyle> = {
  paper: {
    bgOuter: '#EFE9DD',
    bgCard: '#FFFCF7',
    border: 'rgba(37, 35, 33, 0.10)',
    quoteMark: 'rgba(196, 93, 53, 0.22)',
    textPrimary: '#252321',
    textSecondary: '#5B564F',
    textMuted: '#827D75',
    accent: '#C45D35',
    divider: 'rgba(37, 35, 33, 0.09)',
    noteBg: '#F7F3EB',
  },
  forest: {
    bgOuter: '#DCE5DA',
    bgCard: '#F9FBF7',
    border: 'rgba(52, 84, 72, 0.14)',
    quoteMark: 'rgba(52, 84, 72, 0.22)',
    textPrimary: '#1F2B26',
    textSecondary: '#465A51',
    textMuted: '#6C7D75',
    accent: '#345448',
    divider: 'rgba(52, 84, 72, 0.12)',
    noteBg: '#EEF2EC',
  },
  night: {
    bgOuter: '#101215',
    bgCard: '#17191D',
    border: 'rgba(247, 243, 235, 0.10)',
    quoteMark: 'rgba(232, 148, 89, 0.28)',
    textPrimary: '#F7F3EB',
    textSecondary: '#C5C0B7',
    textMuted: '#8E8980',
    accent: '#E89459',
    divider: 'rgba(247, 243, 235, 0.10)',
    noteBg: '#23262B',
  },
};

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Character-aware CJK & Latin line wrapper for crisp typography on HTML5 Canvas.
 */
function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const paragraphs = text.replace(/\r\n/g, '\n').split(/\n+/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const tokens = para.split(/(\s+)/).filter(Boolean);
    let current = '';

    for (const token of tokens) {
      // If token contains CJK or exceeds line width on its own, wrap char-by-char
      if (/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(token) || ctx.measureText(token).width > maxWidth) {
        for (const ch of token) {
          const next = current + ch;
          if (ctx.measureText(next).width > maxWidth && current.length > 0) {
            lines.push(current.trimEnd());
            current = ch.trimStart();
          } else {
            current = next;
          }
        }
      } else {
        const next = current + token;
        if (ctx.measureText(next).width > maxWidth && current.trim().length > 0) {
          lines.push(current.trimEnd());
          current = token.trimStart();
        } else {
          current = next;
        }
      }
    }
    if (current.trim()) lines.push(current.trimEnd());
  }

  if (lines.length > maxLines) {
    const trimmed = lines.slice(0, maxLines);
    trimmed[maxLines - 1] = trimmed[maxLines - 1].replace(/.$/, '') + '…';
    return trimmed;
  }
  return lines;
}

/**
 * Draws the finalized Scheme B EchoShelf Book+Wave brand mark directly on Canvas.
 */
function drawSchemeBLogo(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  const scale = size / 128;
  ctx.scale(scale, scale);

  const grad = ctx.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, '#E88649');
  grad.addColorStop(1, '#B44426');
  roundRectPath(ctx, 3, 3, 122, 122, 27);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.strokeStyle = '#FFF7E8';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Open book outline
  ctx.lineWidth = 6.2;
  ctx.beginPath();
  ctx.moveTo(18, 33.5);
  ctx.bezierCurveTo(34, 28, 51, 31.5, 64, 42.5);
  ctx.bezierCurveTo(77, 31.5, 94, 28, 110, 33.5);
  ctx.lineTo(110, 91);
  ctx.bezierCurveTo(94, 86.5, 77, 89.5, 64, 102);
  ctx.bezierCurveTo(51, 89.5, 34, 86.5, 18, 91);
  ctx.closePath();
  ctx.stroke();

  // Spine
  ctx.lineWidth = 5.2;
  ctx.beginPath();
  ctx.moveTo(64, 42.5);
  ctx.lineTo(64, 102);
  ctx.stroke();

  // Integrated acoustic waveform
  ctx.lineWidth = 5.4;
  ctx.beginPath();
  ctx.moveTo(25.5, 63.5);
  ctx.lineTo(35.5, 63.5);
  ctx.lineTo(44, 48.5);
  ctx.lineTo(53.5, 78);
  ctx.lineTo(64, 53.5);
  ctx.lineTo(74.5, 78);
  ctx.lineTo(84, 48.5);
  ctx.lineTo(92.5, 63.5);
  ctx.lineTo(102.5, 63.5);
  ctx.stroke();

  ctx.restore();
}

export function renderQuoteCardToCanvas(options: QuoteCardOptions): HTMLCanvasElement {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const st = CARD_THEMES[options.theme];

  // Outer frame
  ctx.fillStyle = st.bgOuter;
  ctx.fillRect(0, 0, W, H);

  // Inner editorial card
  const pad = 56;
  roundRectPath(ctx, pad, pad, W - pad * 2, H - pad * 2, 42);
  ctx.fillStyle = st.bgCard;
  ctx.fill();
  ctx.strokeStyle = st.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Subtle top accent bar
  roundRectPath(ctx, pad + 64, pad + 68, 72, 8, 4);
  ctx.fillStyle = st.accent;
  ctx.fill();

  // Decorative quotation mark
  ctx.fillStyle = st.quoteMark;
  ctx.font = '700 130px Georgia, "Source Han Serif SC", serif';
  ctx.fillText('“', pad + 54, pad + 215);

  // Main excerpt text
  const cleanExcerpt = options.excerpt.trim() || options.note?.trim() || '让每一本书，都被听见。';
  const isLong = cleanExcerpt.length > 130;
  const fontSize = isLong ? 38 : cleanExcerpt.length > 70 ? 44 : 50;
  const lineHeight = Math.round(fontSize * 1.62);
  ctx.fillStyle = st.textPrimary;
  ctx.font = `600 ${fontSize}px "Source Han Serif SC", "Songti SC", Georgia, serif`;

  const maxTextWidth = W - (pad + 64) * 2;
  const excerptLines = wrapText(ctx, cleanExcerpt, maxTextWidth, isLong ? 11 : 8);
  let y = pad + 260;
  for (const line of excerptLines) {
    ctx.fillText(line, pad + 64, y);
    y += lineHeight;
  }

  // Optional personal reflection note box
  const noteText = options.showNote && options.note?.trim() ? options.note.trim() : '';
  if (noteText) {
    ctx.font = '400 28px "Inter", "PingFang SC", "Source Han Sans SC", sans-serif';
    const noteLines = wrapText(ctx, noteText, maxTextWidth - 56, 4);
    const boxH = noteLines.length * 44 + 44;
    const boxY = Math.min(H - pad - 320 - boxH, y + 28);
    roundRectPath(ctx, pad + 64, boxY, maxTextWidth, boxH, 22);
    ctx.fillStyle = st.noteBg;
    ctx.fill();

    ctx.fillStyle = st.textSecondary;
    let ny = boxY + 52;
    for (const nl of noteLines) {
      ctx.fillText(nl, pad + 92, ny);
      ny += 44;
    }
  }

  // Book attribution section
  const metaY = H - pad - 245;
  ctx.fillStyle = st.textPrimary;
  ctx.font = '700 32px "Source Han Serif SC", "Songti SC", Georgia, serif';
  const bookLine = `《${options.bookTitle}》`;
  ctx.fillText(bookLine.slice(0, 32), pad + 64, metaY);

  const subMeta = [options.author, options.chapterTitle].filter(Boolean).join(' · ');
  if (subMeta) {
    ctx.fillStyle = st.textMuted;
    ctx.font = '500 24px "Inter", "PingFang SC", "Source Han Sans SC", sans-serif';
    ctx.fillText(subMeta.slice(0, 48), pad + 64, metaY + 42);
  }

  // Footer divider
  const footDivY = H - pad - 156;
  ctx.strokeStyle = st.divider;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad + 64, footDivY);
  ctx.lineTo(W - pad - 64, footDivY);
  ctx.stroke();

  // Official Scheme B Brand Footer
  const logoY = footDivY + 34;
  drawSchemeBLogo(ctx, pad + 64, logoY, 64);

  ctx.fillStyle = st.textPrimary;
  ctx.font = '700 28px "Inter", -apple-system, "PingFang SC", sans-serif';
  ctx.fillText('EchoShelf', pad + 148, logoY + 29);

  const enWidth = ctx.measureText('EchoShelf').width;
  ctx.fillStyle = st.accent;
  ctx.font = '600 26px "PingFang SC", "Source Han Sans SC", sans-serif';
  ctx.fillText(' · 回声', pad + 148 + enWidth, logoY + 29);

  ctx.fillStyle = st.textMuted;
  ctx.font = '500 21px "Inter", "PingFang SC", sans-serif';
  const slogan =
    options.locale === 'en'
      ? 'Every book deserves a voice. · Open-source AI Audiobook Workspace'
      : '让每一本书，都被听见。 · 开源 AI 有声阅读工作台';
  ctx.fillText(slogan, pad + 148, logoY + 60);

  return canvas;
}

export async function renderQuoteCardPngBlob(options: QuoteCardOptions): Promise<Blob> {
  const canvas = renderQuoteCardToCanvas(options);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('生成图片失败'));
    }, 'image/png');
  });
}
