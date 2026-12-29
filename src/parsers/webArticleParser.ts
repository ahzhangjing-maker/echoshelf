import type { Book, BookChapter } from '../types/book';
import { estimateTextDurationSec, generateId, pickCoverPalette } from '../utils/format';
import { sanitizeRemoteHttpUrl } from '../utils/remoteUrlSafety';
import { splitTextIntoChapters } from './localImport';

export const MAX_HTML_INPUT_CHARS = 5 * 1024 * 1024;

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  laquo: '«',
  raquo: '»',
  middot: '·',
  bull: '•',
  copy: '©',
  reg: '®',
  trade: '™',
  times: '×',
  divide: '÷',
  deg: '°',
  sect: '§',
  para: '¶',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
};

function decodeNumericEntity(code: number): string {
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return '';
  // Reject UTF-16 surrogate range (0xD800..0xDFFF) — lone surrogates break TTS/JSON
  if (code >= 0xd800 && code <= 0xdfff) return '';
  if (code < 0x20 && code !== 9 && code !== 10 && code !== 13) return '';
  return String.fromCodePoint(code);
}

/** Single-pass HTML entity decoder: never double-decodes `&amp;lt;`. */
export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (full, body: string) => {
    const token = body.toLowerCase();
    if (token.startsWith('#x')) return decodeNumericEntity(parseInt(token.slice(2), 16));
    if (token.startsWith('#')) return decodeNumericEntity(Number(token.slice(1)));
    return NAMED_HTML_ENTITIES[token] ?? full;
  });
}

export interface ExtractedWebArticle {
  title: string;
  author: string;
  siteName: string;
  textContent: string;
  sourceUrl: string;
  excerpt: string;
}

const META_REGEX_CACHE = new Map<string, readonly [RegExp, RegExp]>();

function extractMeta(html: string, attrName: string, attrValue: string): string {
  const key = `${attrName}:${attrValue}`;
  let pair = META_REGEX_CACHE.get(key);
  if (!pair) {
    pair = [
      new RegExp(
        `<meta[^>]+${attrName}=["']${attrValue}["'][^>]+content=["']([^"']+)["']`,
        'i'
      ),
      new RegExp(
        `<meta[^>]+content=["']([^"']+)["'][^>]+${attrName}=["']${attrValue}["']`,
        'i'
      ),
    ] as const;
    META_REGEX_CACHE.set(key, pair);
  }
  const m = html.match(pair[0]) || html.match(pair[1]);
  return m ? decodeHtmlEntities(m[1]).trim() : '';
}

function totalChars(list: string[]): number {
  let sum = 0;
  for (let i = 0; i < list.length; i++) sum += list[i].length;
  return sum;
}

function stripNoiseBlocks(html: string): string {
  // Prefer an inert DOM tree: handles nested / unclosed tags without regex backtracking
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    if (typeof doc.createTreeWalker === 'function') {
      const comments: Node[] = [];
      const walker = doc.createTreeWalker(doc, 128 /* NodeFilter.SHOW_COMMENT */);
      let current = walker.nextNode();
      while (current) {
        comments.push(current);
        current = walker.nextNode();
      }
      for (const c of comments) {
        c.parentNode?.removeChild(c);
      }
    }
    doc.body
      .querySelectorAll('script,style,noscript,iframe,svg,canvas,template,nav,header,footer,aside,form,button')
      .forEach((el) => {
        el.remove();
      });
    return doc.body.innerHTML;
  }

  // Node fallback: linear time, bounded input already enforced at entry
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
  if (html.length > MAX_HTML_INPUT_CHARS) {
    throw new Error('网页 HTML 体积超过 5MB 安全上限，已拒绝解析。');
  }
  const safeSourceUrl = sanitizeRemoteHttpUrl(sourceUrl) || '';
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
  let bestLen = 0;
  for (const m of articleMatches) {
    const ps = htmlToCleanParagraphs(m[1]);
    const len = totalChars(ps);
    if (len > bestLen) {
      bestParagraphs = ps;
      bestLen = len;
    }
  }
  if (bestLen < 220 && mainMatch) {
    const mainPs = htmlToCleanParagraphs(mainMatch[1]);
    const mainLen = totalChars(mainPs);
    if (mainLen > bestLen) {
      bestParagraphs = mainPs;
      bestLen = mainLen;
    }
  }
  if (bestLen < 180) {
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
    sourceUrl: safeSourceUrl,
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

  const safeSourceUrl = sanitizeRemoteHttpUrl(params.sourceUrl);
  const safeTitle =
    params.title.trim() ||
    cleaned.split(/\n+/)[0].slice(0, 28).trim() ||
    '速听文章';
  const safeAuthor = params.author?.trim() || (safeSourceUrl ? '网页摘录' : '文本速听');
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
    description: safeSourceUrl
      ? `来自网页 ${safeSourceUrl} 的速听文稿，共 ${cleaned.length.toLocaleString()} 字。`
      : `通过「文本速听」快速导入，共 ${cleaned.length.toLocaleString()} 字。`,
    language: lang,
    tags: safeSourceUrl ? ['网页速听', '文章'] : ['文本速听', '笔记'],
    sourceKind: 'local-txt',
    copyrightStatus: 'personal-local',
    sourceUrl: safeSourceUrl,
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
