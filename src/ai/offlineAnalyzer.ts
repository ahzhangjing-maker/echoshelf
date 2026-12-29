import type { BookmarkNote } from '../types/book';
import { splitIntoSentences } from '../utils/format';
import { parseNovelToDramaScript } from '../drama/scriptParser';

export interface ChapterTextRecord {
  chapterIndex: number;
  chapterTitle: string;
  text: string;
}

export interface GroundedQuote {
  chapterIndex: number;
  chapterTitle: string;
  sentenceIndex: number;
  quote: string;
  score: number;
}

export interface CharacterNode {
  name: string;
  mentions: number;
  dialogueLines: number;
  sampleQuote: string;
}

export interface CharacterEdge {
  source: string;
  target: string;
  weight: number;
  sampleContext: string;
}

export interface CharacterGraphData {
  nodes: CharacterNode[];
  edges: CharacterEdge[];
}

export interface OfflineSummaryResult {
  bullets: string[];
  keywords: string[];
  charCount: number;
  sentenceCount: number;
  quotes: GroundedQuote[];
}

const STOPWORDS = new Set([
  '的', '了', '在', '是', '我', '有', '和', '就', '不', '人', '都', '一', '一个', '上', '也',
  '很', '到', '说', '要', '去', '你', '会', '着', '没有', '看', '好', '自己', '这', '那',
  '之', '乎', '者', '也', '而', '以', '其', '于', '为', '则', '故', '曰', '与', '乃', '此',
  'the', 'and', 'that', 'with', 'for', 'from', 'this', 'have', 'were', 'been', 'they',
  'their', 'there', 'what', 'when', 'where', 'which', 'about', 'into', 'would', 'could',
  'should', 'very', 'just', 'like', 'said', 'she', 'her', 'his', 'him', 'was', 'are', 'not',
  'but', 'you', 'your', 'all', 'out', 'one', 'had', 'some', 'more', 'only',
]);

const ASCII_LETTER_RE = /[A-Za-z]/;
const EN_WORD_RE = /[a-z]{3,}/g;
const ZH_RUN_RE = /[\u4e00-\u9fff]{2,}/g;
const EN_CHAR_NAME_RE = /\b[A-Z][a-z]{2,14}(?:\s+[A-Z][a-z]{2,14})?\b/g;
const EN_NON_CHARACTER_RE =
  /^(Chapter|Part|Book|The|And|But|She|Her|His|They|What|When|Where|There|Here|Then|Now|Well|Very|Alice's)$/i;

function forEachToken(text: string, visit: (token: string) => void): void {
  let match: RegExpExecArray | null;
  // English words (>= 3 chars); skip toLowerCase() allocation on pure-CJK text
  if (ASCII_LETTER_RE.test(text)) {
    const lower = text.toLowerCase();
    EN_WORD_RE.lastIndex = 0;
    while ((match = EN_WORD_RE.exec(lower)) !== null) {
      const w = match[0];
      if (!STOPWORDS.has(w)) visit(w);
    }
  }
  // Chinese 2-char bigrams for topic salience
  ZH_RUN_RE.lastIndex = 0;
  while ((match = ZH_RUN_RE.exec(text)) !== null) {
    const run = match[0];
    for (let i = 0; i < run.length - 1; i++) {
      const bg = run.slice(i, i + 2);
      if (!STOPWORDS.has(bg) && !STOPWORDS.has(bg[0]) && !STOPWORDS.has(bg[1])) {
        visit(bg);
      }
    }
  }
}

function tokenize(text: string): string[] {
  const tokens: string[] = [];
  forEachToken(text, (tok) => tokens.push(tok));
  return tokens;
}

function addTermFreq(text: string, freq: Map<string, number>): void {
  forEachToken(text, (tok) => {
    freq.set(tok, (freq.get(tok) ?? 0) + 1);
  });
}

function buildTermFreq(text: string): Map<string, number> {
  const freq = new Map<string, number>();
  addTermFreq(text, freq);
  return freq;
}

function summarizeChapterWithFreq(
  chapterIndex: number,
  chapterTitle: string,
  text: string,
  maxSentences: number,
  globalFreq?: Map<string, number>
): OfflineSummaryResult {
  const sentences = splitIntoSentences(text);
  const freq = buildTermFreq(text);
  if (globalFreq) {
    for (const [tok, count] of freq.entries()) {
      globalFreq.set(tok, (globalFreq.get(tok) ?? 0) + count);
    }
  }

  const keywords = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([w]) => w);

  if (sentences.length === 0) {
    return { bullets: [], keywords: [], charCount: 0, sentenceCount: 0, quotes: [] };
  }

  const scored = sentences.map((s, idx) => {
    let tfSum = 0;
    let tokCount = 0;
    forEachToken(s, (t) => {
      tfSum += freq.get(t) ?? 0;
      tokCount += 1;
    });
    const tfScore = tfSum / Math.max(4, tokCount);
    const positionBonus = idx === 0 ? 1.3 : idx === sentences.length - 1 ? 1.15 : 1.0;
    const lengthPenalty = s.length < 14 ? 0.55 : s.length > 180 ? 0.85 : 1.0;
    return {
      idx,
      sentence: s,
      score: tfScore * positionBonus * lengthPenalty,
    };
  });

  const top = [...scored]
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(maxSentences, sentences.length))
    .sort((a, b) => a.idx - b.idx);

  return {
    bullets: top.map((t) => t.sentence),
    keywords,
    charCount: text.length,
    sentenceCount: sentences.length,
    quotes: top.map((t) => ({
      chapterIndex,
      chapterTitle,
      sentenceIndex: t.idx,
      quote: t.sentence,
      score: Math.round(t.score * 100) / 100,
    })),
  };
}

/**
 * 100% offline extractive chapter summary & key sentence scoring (TF salience + position bias).
 */
export function summarizeChapterOffline(
  chapterIndex: number,
  chapterTitle: string,
  text: string,
  maxSentences = 4
): OfflineSummaryResult {
  return summarizeChapterWithFreq(chapterIndex, chapterTitle, text, maxSentences);
}

/**
 * 100% offline full-book digest across all loaded chapters.
 * Computes chapter digests, global keywords, and top takeaways in a single pass
 * (avoids re-tokenizing the entire book twice).
 */
export function summarizeBookOffline(
  chapters: ChapterTextRecord[],
  takeawaysLimit = 8
): {
  overview: string;
  keywords: string[];
  chapterDigests: { chapterIndex: number; chapterTitle: string; leadQuote: string }[];
  topTakeaways: GroundedQuote[];
  totalChars: number;
} {
  const globalFreq = new Map<string, number>();
  const allTakeaways: GroundedQuote[] = [];
  let totalChars = 0;

  const chapterDigests = chapters.map((ch) => {
    totalChars += ch.text.length;
    const sum = summarizeChapterWithFreq(ch.chapterIndex, ch.chapterTitle, ch.text, 2, globalFreq);
    allTakeaways.push(...sum.quotes);
    return {
      chapterIndex: ch.chapterIndex,
      chapterTitle: ch.chapterTitle,
      leadQuote: sum.bullets[0] || '（本章为纯音频或暂无文稿）',
    };
  });

  const keywords = Array.from(globalFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([w]) => w);

  const topTakeaways = allTakeaways
    .sort((a, b) => b.score - a.score)
    .slice(0, takeawaysLimit);

  const overview = `全书共分析 ${chapters.length} 个文本章节（约 ${totalChars.toLocaleString()} 字），高频核心意象与关键词为：${
    keywords.slice(0, 6).join('、') || '暂无'
  }。以下为基于原文逐章抽取的核心脉络摘录：`;

  return { overview, keywords, chapterDigests, topTakeaways, totalChars };
}

/**
 * Extract characters & co-occurrence relationship graph purely offline from dialogue speakers & named mentions.
 */
export function analyzeCharactersOffline(chapters: ChapterTextRecord[]): CharacterGraphData {
  const fullText = chapters.map((c) => c.text).join('\n\n');
  const { roles } = parseNovelToDramaScript(fullText);

  const candidateMap = new Map<string, { dialogueLines: number; mentions: number; sampleQuote: string }>();

  // Seed from dialogue roles discovered by script parser.
  // `mentions` starts at 0 and is counted ONCE in the paragraph scan below
  // (P2-09: previously seeded with lineCount / enNameCounts and then
  // incremented again per paragraph, double-counting mentions).
  for (const r of roles) {
    if (r.role === '旁白' || r.role.startsWith('角色 ')) continue;
    candidateMap.set(r.role, { dialogueLines: r.lineCount, mentions: 0, sampleQuote: '' });
  }

  // Also scan English capitalized multi-occurrence character names (for English classics like Alice)
  const enNameCounts = new Map<string, number>();
  EN_CHAR_NAME_RE.lastIndex = 0;
  let enMatch: RegExpExecArray | null;
  while ((enMatch = EN_CHAR_NAME_RE.exec(fullText)) !== null) {
    const m = enMatch[0];
    if (STOPWORDS.has(m.toLowerCase()) || EN_NON_CHARACTER_RE.test(m)) {
      continue;
    }
    enNameCounts.set(m, (enNameCounts.get(m) ?? 0) + 1);
  }
  for (const [name, count] of enNameCounts.entries()) {
    if (count >= 3 && !candidateMap.has(name)) {
      candidateMap.set(name, { dialogueLines: 0, mentions: 0, sampleQuote: '' });
    }
  }

  const paragraphs = fullText.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const names = Array.from(candidateMap.keys());
  const multiHitParagraphs: Array<{ para: string; hits: string[] }> = [];

  // Single paragraph scan: count mentions, capture sample context, and cache multi-character paragraphs
  for (const para of paragraphs) {
    let hits: string[] | null = null;
    for (const name of names) {
      if (para.includes(name)) {
        const entry = candidateMap.get(name)!;
        entry.mentions += 1;
        if (!entry.sampleQuote) {
          entry.sampleQuote = para.slice(0, 90) + (para.length > 90 ? '…' : '');
        }
        if (!hits) hits = [name];
        else hits.push(name);
      }
    }
    if (hits && hits.length >= 2) {
      multiHitParagraphs.push({ para, hits });
    }
  }

  const nodes: CharacterNode[] = Array.from(candidateMap.entries())
    .map(([name, info]) => ({
      name,
      mentions: info.mentions,
      dialogueLines: info.dialogueLines,
      sampleQuote: info.sampleQuote,
    }))
    .sort((a, b) => b.mentions + b.dialogueLines * 2 - (a.mentions + a.dialogueLines * 2))
    .slice(0, 10);

  const nodeOrder = new Map(nodes.map((n, idx) => [n.name, idx]));
  const edgeMap = new Map<string, CharacterEdge>();

  // Compute co-occurrence strictly from cached multi-hit paragraphs (no second full-text scan)
  for (const { para, hits } of multiHitParagraphs) {
    const present: string[] = [];
    for (const n of hits) {
      if (nodeOrder.has(n)) present.push(n);
    }
    if (present.length < 2) continue;
    present.sort((a, b) => nodeOrder.get(a)! - nodeOrder.get(b)!);
    for (let i = 0; i < present.length; i++) {
      for (let j = i + 1; j < present.length; j++) {
        const key = `${present[i]}::${present[j]}`;
        const existing = edgeMap.get(key);
        if (existing) {
          existing.weight += 1;
        } else {
          edgeMap.set(key, {
            source: present[i],
            target: present[j],
            weight: 1,
            sampleContext: para.slice(0, 88) + (para.length > 88 ? '…' : ''),
          });
        }
      }
    }
  }

  const edges = Array.from(edgeMap.values())
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 18);

  return { nodes, edges };
}

/**
 * Retrieve real verbatim source quotes matching a user question (grounded retrieval for Book Q&A).
 */
export function retrieveGroundedPassages(
  question: string,
  chapters: ChapterTextRecord[],
  topK = 5
): GroundedQuote[] {
  const q = question.trim();
  if (!q) return [];

  const queryTokens = new Set<string>(tokenize(q));
  // Include individual CJK characters for short 1-word queries
  const zhChars = q.match(/[\u4e00-\u9fff]/g) ?? [];
  zhChars.forEach((c) => {
    if (!STOPWORDS.has(c)) queryTokens.add(c);
  });
  const lowerQ = q.toLowerCase();

  const candidates: GroundedQuote[] = [];

  for (const ch of chapters) {
    const sents = splitIntoSentences(ch.text);
    for (let i = 0; i < sents.length; i++) {
      const s = sents[i];
      const lowerS = s.toLowerCase();
      let score = 0;
      if (lowerS.includes(lowerQ) && lowerQ.length >= 2) {
        score += 10;
      }
      for (const tok of queryTokens) {
        if (lowerS.includes(tok)) {
          score += tok.length >= 2 ? 2.5 : 0.7;
        }
      }
      if (score > 0) {
        candidates.push({
          chapterIndex: ch.chapterIndex,
          chapterTitle: ch.chapterTitle,
          sentenceIndex: i,
          quote: s,
          score: Math.round(score * 10) / 10,
        });
      }
    }
  }

  return candidates.sort((a, b) => b.score - a.score).slice(0, topK);
}

/**
 * Extract key philosophical / memorable takeaways purely offline.
 */
export function extractKeyTakeawaysOffline(
  chapters: ChapterTextRecord[],
  limit = 8
): GroundedQuote[] {
  const all: GroundedQuote[] = [];
  for (const ch of chapters) {
    const res = summarizeChapterOffline(ch.chapterIndex, ch.chapterTitle, ch.text, 2);
    all.push(...res.quotes);
  }
  return all.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Organize a book's bookmarks & notes into clean structured Markdown study outline offline.
 */
export function organizeNotesOffline(bookTitle: string, bookNotes: BookmarkNote[]): string {
  if (bookNotes.length === 0) {
    return `# 《${bookTitle}》阅读笔记整理\n\n本书尚无书签与听书笔记。收听时随时按 \`B\` 键即可记录金句与批注。`;
  }

  const byChapter = new Map<string, BookmarkNote[]>();
  for (const n of bookNotes) {
    const key = n.chapterTitle || `第 ${n.chapterIndex + 1} 章`;
    const list = byChapter.get(key) ?? [];
    list.push(n);
    byChapter.set(key, list);
  }

  const tags = Array.from(new Set(bookNotes.map((n) => n.tag).filter(Boolean))) as string[];
  const lines: string[] = [
    `# 《${bookTitle}》听读笔记整理`,
    '',
    `- 共收录 **${bookNotes.length}** 条书签与笔记，覆盖 **${byChapter.size}** 个章节`,
    tags.length > 0 ? `- 核心标签：${tags.map((t) => `\`#${t}\``).join(' ')}` : '- 核心标签：未分类',
    '',
  ];

  for (const [chapterTitle, list] of byChapter.entries()) {
    lines.push(`## ${chapterTitle}`);
    lines.push('');
    for (const item of list) {
      if (item.excerpt) lines.push(`> 📖 原文摘录：${item.excerpt}`);
      if (item.note) lines.push(`- 批注：${item.note}`);
      if (item.tag) lines.push(`- 标签：\`#${item.tag}\``);
      lines.push('');
    }
  }

  return lines.join('\n').trim();
}
