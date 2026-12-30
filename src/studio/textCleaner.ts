export interface TextCleaningRules {
  removePageNumbers: boolean;
  mergeBrokenLines: boolean;
  stripBoilerplate: boolean;
  normalizePunctuation: boolean;
  removeFootnoteMarkers: boolean;
}

export const DEFAULT_CLEANING_RULES: TextCleaningRules = {
  removePageNumbers: true,
  mergeBrokenLines: true,
  stripBoilerplate: true,
  normalizePunctuation: true,
  removeFootnoteMarkers: false,
};

export interface TextCleaningResult {
  cleanedText: string;
  stats: {
    originalChars: number;
    cleanedChars: number;
    removedLines: number;
    mergedLines: number;
  };
}

const PAGE_NUM_REGEX =
  /^\s*(?:[-—–·•]*\s*\d{1,5}\s*[-—–·•]*|第\s*\d{1,5}\s*页|page\s*\d{1,5}(?:\s*of\s*\d{1,5})?)\s*$/i;

const BOILERPLATE_REGEX =
  /(?:关注微信|公众号|扫码下载|手机阅读|本书由.{0,20}整理|版权所有|全网首发|最新章节请访问)/i;

// A line that consists of ONLY a URL (optionally prefixed with a short label
// such as "来源：" / "Source:") is a promo/spam footer. A URL embedded inside
// an ordinary paragraph is legitimate content and must NOT remove the line
// (P2-09: previously `https?://\S+` in BOILERPLATE_REGEX deleted whole
// paragraphs that merely mentioned a link).
const STANDALONE_URL_LINE_REGEX =
  /^(?:(?:来源|原文|链接|地址|官网|source|url|link)\s*[:：]?\s*)?(?:https?:\/\/|www\.)\S+$/i;

/**
 * Deterministic, pure text cleaning pipeline preparing raw TXT/PDF/MOBI chapters for TTS & audio synthesis.
 */
export function cleanChapterTextForSpeech(
  rawText: string,
  rules: TextCleaningRules
): TextCleaningResult {
  const originalChars = rawText.length;
  let text = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\uFEFF|\u00AD/g, '');

  let removedLines = 0;
  let mergedLines = 0;

  const rawLines = text.split('\n');
  const keptLines: string[] = [];

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) {
      keptLines.push('');
      continue;
    }
    if (rules.removePageNumbers && PAGE_NUM_REGEX.test(trimmed)) {
      removedLines++;
      continue;
    }
    if (
      rules.stripBoilerplate &&
      (BOILERPLATE_REGEX.test(trimmed) || STANDALONE_URL_LINE_REGEX.test(trimmed))
    ) {
      removedLines++;
      continue;
    }
    keptLines.push(trimmed);
  }

  // Merge PDF-style hard-wrapped mid-sentence lines while preserving true paragraph breaks & chapter headings
  const chapterHeadingRe = /^(?:第[零一二三四五六七八九十百千万0-9]+[章节回卷]|Chapter\s+\d+)/i;
  let processedLines = keptLines;
  if (rules.mergeBrokenLines) {
    const merged: string[] = [];
    for (const line of keptLines) {
      if (line === '') {
        merged.push('');
        continue;
      }
      const prev = merged[merged.length - 1];
      if (
        prev &&
        prev !== '' &&
        !/[。！？.!?…」』”"：:;；]$/.test(prev) &&
        !chapterHeadingRe.test(prev) &&
        !chapterHeadingRe.test(line)
      ) {
        const needsSpace = /[A-Za-z0-9]$/.test(prev) && /^[A-Za-z0-9]/.test(line);
        merged[merged.length - 1] = `${prev}${needsSpace ? ' ' : ''}${line}`;
        mergedLines++;
      } else {
        merged.push(line);
      }
    }
    processedLines = merged;
  }

  text = processedLines.join('\n').replace(/\n{3,}/g, '\n\n');

  if (rules.removeFootnoteMarkers) {
    text = text
      .replace(/\[\d{1,3}\]/g, '')
      .replace(/[①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳]/g, '');
  }

  if (rules.normalizePunctuation) {
    text = text
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/([。！？!?])\1{2,}/g, '$1')
      .replace(/\.{4,}/g, '……')
      .replace(/…{3,}/g, '……');
  }

  const cleanedText = text.trim();
  return {
    cleanedText,
    stats: {
      originalChars,
      cleanedChars: cleanedText.length,
      removedLines,
      mergedLines,
    },
  };
}

const INLINE_URL_REGEX = /(?:https?:\/\/|www\.)[^\s\u4e00-\u9fa5)\]}>"'）」，。！？；：、]+/gi;
const DECORATIVE_DIVIDER_REGEX = /[*=_~—\-·•─━═]{4,}/g;
const FOOTNOTE_MARKER_REGEX = /\[\d{1,3}\]|[①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳]/g;

/**
 * Lightweight, index-preserving speech sanitizer for live TTS playback:
 * removes awkward inline URLs, footnote markers, and decorative dividers from
 * the spoken utterance while leaving the visible transcript sentence untouched.
 */
export function sanitizeSentenceForSpeech(sentence: string): string {
  if (!sentence) return '';
  const cleaned = sentence
    .replace(INLINE_URL_REGEX, '')
    .replace(FOOTNOTE_MARKER_REGEX, '')
    .replace(DECORATIVE_DIVIDER_REGEX, ' ')
    .replace(/\(\s*\)|（\s*）|\[\s*\]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return cleaned;
}
