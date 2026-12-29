import type { BookmarkNote } from '../types/book';

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (h > 0) {
    return `${h}:${pad(m)}:${pad(s)}`;
  }
  return `${pad(m)}:${pad(s)}`;
}

export function formatDurationHuman(seconds: number, locale: string = 'zh'): string {
  const isZh = locale === 'zh' || locale === 'zh-TW';
  if (!Number.isFinite(seconds) || seconds <= 0) return isZh ? '约 1 分钟' : '~1 min';
  const mins = Math.round(seconds / 60);
  if (mins < 60) return isZh ? `${Math.max(1, mins)} 分钟` : `${Math.max(1, mins)} min`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  if (!isZh) {
    return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
  }
  return rem > 0 ? `${h} 小时 ${rem} 分钟` : `${h} 小时`;
}

export function getTodayDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPastDateKeys(days: number): string[] {
  if (days <= 0) return [];
  const result: string[] = [];
  const cursor = new Date();
  cursor.setDate(cursor.getDate() - (days - 1));
  for (let i = 0; i < days; i++) {
    result.push(getTodayDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return result;
}

export function formatRelativeTime(timestamp?: number, locale: string = 'zh'): string {
  const isZh = locale === 'zh' || locale === 'zh-TW';
  if (!timestamp) return isZh ? '尚未收听' : 'Not played yet';
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 60) return isZh ? '刚刚' : 'Just now';
  if (diffSec < 3600) {
    const m = Math.floor(diffSec / 60);
    return isZh ? `${m} 分钟前` : `${m}m ago`;
  }
  if (diffSec < 86400) {
    const h = Math.floor(diffSec / 3600);
    return isZh ? `${h} 小时前` : `${h}h ago`;
  }
  if (diffSec < 86400 * 7) {
    const d = Math.floor(diffSec / 86400);
    return isZh ? `${d} 天前` : `${d}d ago`;
  }
  const d = new Date(timestamp);
  return !isZh
    ? d.toLocaleDateString(locale || 'en-US', { month: 'short', day: 'numeric' })
    : `${d.getMonth() + 1}月${d.getDate()}日`;
}

const SENTENCE_SPLIT_RE = /(?<=[。！？；!?])|(?<=\.)\s+(?=[A-Z“"‘'([])/g;
const CLOSING_PUNCT_RE = /^([”’"'」』）)]+)(.*)$/;
const CLAUSE_SPLIT_RE = /(?<=[，,、;：:])\s*/g;

/**
 * Split chapter prose into readable, TTS-friendly sentences while preserving natural rhythm.
 * Handles both CJK punctuation (。！？；) and Latin punctuation (. ! ?).
 */
export function splitIntoSentences(text: string): string[] {
  if (!text) return [];
  const normalized = text
    .replace(/\r\n/g, '\n')
    .replace(/\u3000/g, ' ')
    .trim();
  if (!normalized) return [];

  const paragraphs = normalized.split(/\n+/);
  const sentences: string[] = [];

  for (let p = 0; p < paragraphs.length; p++) {
    const para = paragraphs[p].trim();
    if (!para) continue;

    // Split on Chinese sentence-ending punctuation or English sentence boundaries
    const rawParts = para.split(SENTENCE_SPLIT_RE);

    // Keep closing quotation marks/brackets attached to the preceding sentence
    const parts: string[] = [];
    for (let i = 0; i < rawParts.length; i++) {
      const chunk = rawParts[i].trim();
      if (!chunk) continue;
      const m = chunk.match(CLOSING_PUNCT_RE);
      if (m && parts.length > 0) {
        parts[parts.length - 1] += m[1];
        const rest = m[2].trim();
        if (rest) parts.push(rest);
      } else {
        parts.push(chunk);
      }
    }

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      // If a single chunk is very long (>180 chars without punctuation), split gently on commas/spaces
      if (part.length > 180) {
        const subParts = part.split(CLAUSE_SPLIT_RE);
        let buffer = '';
        for (let j = 0; j < subParts.length; j++) {
          const sub = subParts[j].trim();
          if (!sub) continue;
          if (buffer.length + sub.length > 120 && buffer.length > 35) {
            sentences.push(buffer.trim());
            buffer = sub;
          } else {
            buffer = buffer ? `${buffer}${sub}` : sub;
          }
        }
        const tail = buffer.trim();
        if (tail) sentences.push(tail);
      } else {
        sentences.push(part);
      }
    }
  }

  return sentences;
}

export function estimateTextDurationSec(text: string, lang = 'zh-CN'): number {
  const clean = text.trim();
  if (!clean) return 30;
  const isCjk = /[\u4e00-\u9fff]/.test(clean) || lang.startsWith('zh');
  if (isCjk) {
    // ~240 Chinese chars / min => 4 chars / sec
    return Math.max(15, Math.round(clean.length / 4));
  }
  // ~150 English words / min => 2.5 words / sec (zero-alloc word count)
  let words = 0;
  let inWord = false;
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    const isWs =
      code <= 0x20 ||
      code === 0x00a0 ||
      code === 0x3000 ||
      code === 0xfeff ||
      (code >= 0x2000 && code <= 0x200b);
    if (isWs) {
      inWord = false;
    } else if (!inWord) {
      words++;
      inWord = true;
    }
  }
  return Math.max(15, Math.round(words / 2.5));
}

const NATURAL_COLLATOR = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

export function naturalCompare(a: string, b: string): number {
  return NATURAL_COLLATOR.compare(a, b);
}

const COVER_PALETTES: [string, string, string][] = [
  ['#C45D35', '#A34128', '#F7E7DD'],
  ['#345448', '#1F362E', '#DCE8E2'],
  ['#3B4F73', '#22314A', '#DCE6F7'],
  ['#7B4B6A', '#4D2B42', '#F3E1EC'],
  ['#9C6B30', '#634118', '#F7EAD5'],
  ['#4B5B45', '#2C3728', '#E2EBD9'],
  ['#8F3D3D', '#592020', '#F7DCDC'],
  ['#2E5B74', '#1A384A', '#D6EAF4'],
];

export function pickCoverPalette(seed: string): [string, string, string] {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return COVER_PALETTES[hash % COVER_PALETTES.length];
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function exportNotesToMarkdown(notes: BookmarkNote[]): string {
  const grouped = new Map<string, BookmarkNote[]>();
  for (const note of notes) {
    const list = grouped.get(note.bookTitle) ?? [];
    list.push(note);
    grouped.set(note.bookTitle, list);
  }

  const lines: string[] = [
    '# EchoShelf 听书书签与笔记导出',
    '',
    `> 导出时间：${new Date().toLocaleString('zh-CN')} · 共 ${notes.length} 条记录`,
    '',
  ];

  for (const [bookTitle, items] of grouped.entries()) {
    lines.push(`## 《${bookTitle}》`, '');
    for (const item of items) {
      const locator =
        item.mode === 'audio'
          ? `音频 ${formatTime(item.positionSec)}`
          : `第 ${item.sentenceIndex + 1} 句`;
      const tagBadge = item.tag ? ` \`#${item.tag}\`` : '';
      lines.push(`### ${item.chapterTitle}（${locator}）${tagBadge}`);
      if (item.excerpt) {
        lines.push(`> ${item.excerpt}`);
      }
      if (item.note) {
        lines.push('', item.note);
      }
      lines.push(
        '',
        `*记录于 ${new Date(item.createdAt).toLocaleString('zh-CN')}*`,
        '',
        '---',
        ''
      );
    }
  }

  return lines.join('\n');
}
