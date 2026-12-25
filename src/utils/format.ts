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

export function formatDurationHuman(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '约 1 分钟';
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${Math.max(1, mins)} 分钟`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${h} 小时 ${rem} 分钟` : `${h} 小时`;
}

export function getTodayDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPastDateKeys(days: number): string[] {
  const result: string[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    result.push(getTodayDateKey(d));
  }
  return result;
}

export function formatRelativeTime(timestamp?: number): string {
  if (!timestamp) return '尚未收听';
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)} 天前`;
  const d = new Date(timestamp);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

/**
 * Split chapter prose into readable, TTS-friendly sentences while preserving natural rhythm.
 * Handles both CJK punctuation (。！？；) and Latin punctuation (. ! ?).
 */
export function splitIntoSentences(text: string): string[] {
  if (!text || !text.trim()) return [];
  const normalized = text
    .replace(/\r\n/g, '\n')
    .replace(/\u3000/g, ' ')
    .trim();

  const paragraphs = normalized
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const sentences: string[] = [];

  for (const para of paragraphs) {
    // Split on Chinese sentence-ending punctuation or English sentence boundaries
    const rawParts = para
      .split(/(?<=[。！？；!?])|(?<=\.)\s+(?=[A-Z“"‘'(\[])/g)
      .map((s) => s.trim())
      .filter(Boolean);

    // Keep closing quotation marks/brackets attached to the preceding sentence
    const parts: string[] = [];
    for (const chunk of rawParts) {
      const m = chunk.match(/^([”’"'」』）)]+)(.*)$/);
      if (m && parts.length > 0) {
        parts[parts.length - 1] += m[1];
        const rest = m[2].trim();
        if (rest) parts.push(rest);
      } else {
        parts.push(chunk);
      }
    }

    for (const part of parts) {
      // If a single chunk is very long (>180 chars without punctuation), split gently on commas/spaces
      if (part.length > 180) {
        const subParts = part
          .split(/(?<=[，,、;：:])\s*/g)
          .map((s) => s.trim())
          .filter(Boolean);

        let buffer = '';
        for (const sub of subParts) {
          if ((buffer + sub).length > 120 && buffer.length > 35) {
            sentences.push(buffer.trim());
            buffer = sub;
          } else {
            buffer = buffer ? `${buffer}${sub}` : sub;
          }
        }
        if (buffer.trim()) sentences.push(buffer.trim());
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
  // ~150 English words / min => 2.5 words / sec
  const words = clean.split(/\s+/).filter(Boolean).length;
  return Math.max(15, Math.round(words / 2.5));
}

export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

const COVER_PALETTES: [string, string, string][] = [
  ['#C85A32', '#8B3318', '#F6DFD4'],
  ['#2C5E50', '#18382F', '#D4EAE2'],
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
