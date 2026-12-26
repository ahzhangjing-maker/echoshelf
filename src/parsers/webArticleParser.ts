import type { Book, BookChapter } from '../types/book';
import { estimateTextDurationSec, generateId, pickCoverPalette } from '../utils/format';
import { splitTextIntoChapters } from './localImport';

export interface ExtractedWebArticle {
  title: string;
  author: string;
  siteName: string;
  textContent: string;
  sourceUrl: string;
  excerpt: string;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : '';
    });
}

function extractMeta(html: string, attrName: string, attrValue: string): string {
  const re1 = new RegExp(
    `<meta[^>]+${attrName}=["']${attrValue}["'][^>]+content=["']([^"']+)["']`,
    'i'
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+${attrName}=["']${attrValue}["']`,
    'i'
  );
  const m = html.match(re1) || html.match(re2);
  return m ? decodeHtmlEntities(m[1]).trim() : '';
}

function stripNoiseBlocks(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|iframe|svg|canvas|template|nav|header|footer|aside|form|button)\b[^>]*>[\s\S]*?<\/\1>/gi, '\n');
}

function htmlToCleanParagraphs(fragment: string): string[] {
  const withBreaks = fragment
    .replace(/<(br|hr)\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|blockquote|section|article|tr)>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ');

  return decodeHtmlEntities(withBreaks)
    .split(/\n{2,}/)
    .map((block) => block.replace(/[ \t\r\n]+/g, ' ').trim())
    .filter((block) => block.length >= 8);
}

/**
 * Lightweight, zero-dependency Readability-style HTML article extractor.
 * Works identically in browser, Tauri WebView, and Node Vitest without external DOM dependencies.
 */
export function extractArticleFromHtml(html: string, sourceUrl: string): ExtractedWebArticle {
  const hostname = (() => {
    try {
      return new URL(sourceUrl).hostname.replace(/^www\./, '');
    } catch {
      return '网页文章';
    }
  })();

  const titleFromOg = extractMeta(html, 'property', 'og:title');
  const titleFromTag = (() => {
    const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    return m ? decodeHtmlEntities(m[1]).replace(/\s+/g, ' ').trim() : '';
  })();
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const titleFromH1 = h1Match
    ? decodeHtmlEntities(h1Match[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
    : '';

  const rawTitle = titleFromOg || titleFromH1 || titleFromTag || hostname;
  const title = rawTitle.replace(/\s*[|\-–—]\s*[^|\-–—]{2,30}$/, '').trim() || rawTitle;

  const author =
    extractMeta(html, 'name', 'author') ||
    extractMeta(html, 'property', 'article:author') ||
    extractMeta(html, 'property', 'og:site_name') ||
    hostname;

  const siteName = extractMeta(html, 'property', 'og:site_name') || hostname;

  const cleaned = stripNoiseBlocks(html);

  // Prefer <article> or <main> container if it holds substantial prose
  const articleMatches = Array.from(cleaned.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi));
  const mainMatch = cleaned.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const bodyMatch = cleaned.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);

  let bestParagraphs: string[] = [];
  for (const m of articleMatches) {
    const ps = htmlToCleanParagraphs(m[1]);
    if (ps.join('').length > bestParagraphs.join('').length) {
      bestParagraphs = ps;
    }
  }
  if (bestParagraphs.join('').length < 220 && mainMatch) {
    const mainPs = htmlToCleanParagraphs(mainMatch[1]);
    if (mainPs.join('').length > bestParagraphs.join('').length) {
      bestParagraphs = mainPs;
    }
  }
  if (bestParagraphs.join('').length < 180) {
    bestParagraphs = htmlToCleanParagraphs(bodyMatch ? bodyMatch[1] : cleaned);
  }

  // Deduplicate adjacent identical lines
  const deduped: string[] = [];
  for (const p of bestParagraphs) {
    if (deduped[deduped.length - 1] !== p) {
      deduped.push(p);
    }
  }

  const textContent = deduped.join('\n\n').trim();
  if (!textContent || textContent.length < 20) {
    throw new Error('未能从该网页提取到有效正文内容（可能是纯 JS 动态渲染或需要登录）。建议直接复制文章正文后使用「粘贴文本速听」。');
  }

  const excerpt = textContent.slice(0, 140).replace(/\s+/g, ' ') + (textContent.length > 140 ? '…' : '');
  return {
    title,
    author,
    siteName,
    textContent,
    sourceUrl,
    excerpt,
  };
}

/**
 * Strips light Markdown syntax into clean natural listening prose while preserving headings for chapters.
 */
export function cleanMarkdownForListening(rawText: string): string {
  return rawText
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, '\n[代码示例略]\n')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/[*_`~]{1,3}([^*_`~]+)[*_`~]{1,3}/g, '$1')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Builds a ready-to-listen EchoShelf Book from a pasted web article or raw text/Markdown snippet.
 */
export function buildQuickTextBook(params: {
  title: string;
  author?: string;
  text: string;
  sourceUrl?: string;
  isMarkdown?: boolean;
}): Book {
  const cleaned = params.isMarkdown ? cleanMarkdownForListening(params.text) : params.text.trim();
  if (!cleaned || cleaned.length < 10) {
    throw new Error('正文内容过短，请粘贴至少 10 个字以上的文章或笔记内容。');
  }

  const safeTitle =
    params.title.trim() ||
    cleaned.split(/\n+/)[0].slice(0, 28).trim() ||
    '速听文章';
  const safeAuthor = params.author?.trim() || (params.sourceUrl ? '网页摘录' : '文本速听');
  const isCjk = /[\u4e00-\u9fff]/.test(cleaned);
  const lang = isCjk ? 'zh-CN' : 'en-US';

  const rawChapters =
    cleaned.length > 4500
      ? splitTextIntoChapters(cleaned, safeTitle)
      : [{ title: safeTitle, text: cleaned }];

  const chapters: BookChapter[] = rawChapters.map((ch, idx) => ({
    id: generateId(`qt_${idx}`),
    index: idx,
    title: ch.title,
    textContent: ch.text,
    durationSec: estimateTextDurationSec(ch.text, lang),
  }));

  const totalDurationSec = chapters.reduce((sum, c) => sum + (c.durationSec ?? 30), 0);

  return {
    id: generateId('article'),
    title: safeTitle,
    author: safeAuthor,
    description: params.sourceUrl
      ? `来自网页 ${params.sourceUrl} 的速听文稿，共 ${cleaned.length.toLocaleString()} 字。`
      : `通过「文本速听」快速导入，共 ${cleaned.length.toLocaleString()} 字。`,
    language: lang,
    tags: params.sourceUrl ? ['网页速听', '文章'] : ['文本速听', '笔记'],
    sourceKind: 'local-txt',
    copyrightStatus: 'personal-local',
    sourceUrl: params.sourceUrl,
    coverPalette: pickCoverPalette(safeTitle + safeAuthor),
    chapters,
    totalDurationSec,
    isFavorite: false,
    addedAt: Date.now(),
    progress: {
      chapterIndex: 0,
      positionSec: 0,
      sentenceIndex: 0,
      mode: 'tts',
      completedChapters: [],
      percent: 0,
    },
  };
}
