import type { Book, BookChapter } from '../types/book';
import type { CustomJsonBookSpec } from './types';
import { estimateTextDurationSec, generateId, pickCoverPalette } from '../utils/format';
import { sanitizeRemoteHttpUrl } from '../utils/remoteUrlSafety';

function asTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function parseSingleCustomJsonObject(
  parsed: unknown,
  sourceUrl?: string
): Book {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('JSON 书源内容必须是一个对象，且包含必需的 `title` 字段。');
  }
  const spec = parsed as Partial<CustomJsonBookSpec>;
  const title = asTrimmedString(spec.title);
  if (!title) {
    throw new Error('JSON 书源缺少必需字段 `title`。');
  }

  if (!Array.isArray(spec.chapters) || spec.chapters.length === 0) {
    throw new Error('JSON 书源必须包含至少一个章节（`chapters` 数组）。');
  }

  // Type guard: `chapters` is user-supplied JSON; entries can be null or
  // primitives (`[null]` previously crashed on `ch.textContent`).
  const validChapters = spec.chapters.filter(
    (ch): ch is CustomJsonBookSpec['chapters'][number] =>
      Boolean(ch) && typeof ch === 'object' && !Array.isArray(ch)
  );
  if (validChapters.length === 0) {
    throw new Error('JSON 书源的 `chapters` 数组中没有任何有效的章节对象。');
  }

  const bookId = generateId('custom');
  const language = asTrimmedString(spec.language);
  const lang = language || (/[\u4e00-\u9fff]/.test(title) ? 'zh-CN' : 'en-US');

  const chapters: BookChapter[] = validChapters.map((ch, idx) => {
    const chTitle = asTrimmedString(ch.title);
    const audioUrl = asTrimmedString(ch.audioUrl);
    const text = asTrimmedString(ch.textContent);
    const durationSec =
      typeof ch.durationSec === 'number' && Number.isFinite(ch.durationSec)
        ? Math.max(0, ch.durationSec)
        : undefined;
    return {
      id: generateId(`cch${idx}`),
      index: idx,
      title: chTitle || `第 ${idx + 1} 章`,
      audioUrl: sanitizeRemoteHttpUrl(audioUrl),
      textContent: text || undefined,
      durationSec: durationSec ?? (text ? estimateTextDurationSec(text, lang) : 0),
    };
  });

  const hasAudio = chapters.some((c) => Boolean(c.audioUrl));
  const hasText = chapters.some((c) => Boolean(c.textContent));
  if (!hasAudio && !hasText) {
    throw new Error('章节中需至少提供 `audioUrl`（音频链接）或 `textContent`（文稿文本）。');
  }

  const totalDurationSec = chapters.reduce((acc, c) => acc + (c.durationSec ?? 0), 0);
  const tags = Array.isArray(spec.tags)
    ? spec.tags.map((t) => asTrimmedString(t)).filter(Boolean)
    : [];

  return {
    id: bookId,
    title,
    author: asTrimmedString(spec.author) || '自定义书源',
    narrator: asTrimmedString(spec.narrator) || (hasAudio ? '远程音频流' : 'Web Speech TTS'),
    description: asTrimmedString(spec.description) || '通过 EchoShelf 开放 JSON 书源规范导入。',
    language: lang,
    tags: tags.length ? tags : ['自定义书源'],
    sourceKind: 'custom-provider',
    sourceId: 'open-json-feed',
    sourceUrl: sanitizeRemoteHttpUrl(sourceUrl),
    coverUrl: sanitizeRemoteHttpUrl(asTrimmedString(spec.coverUrl)),
    coverPalette: pickCoverPalette(title),
    chapters,
    totalDurationSec,
    isFavorite: false,
    addedAt: Date.now(),
    progress: {
      chapterIndex: 0,
      positionSec: 0,
      sentenceIndex: 0,
      mode: hasAudio ? 'audio' : 'tts',
      completedChapters: [],
      percent: 0,
    },
  };
}

/**
 * Parses an EchoShelf Open JSON Book Specification into a Book object.
 * Designed so users can connect self-hosted Alist, WebDAV public links, or custom TTS collections.
 */
export function parseCustomJsonBook(rawJson: string): Book {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('JSON 格式有误，请检查语法后重试。');
  }
  return parseSingleCustomJsonObject(parsed);
}

/**
 * Parses a single-book JSON object, a `{ books: [...] }` / `{ items: [...] }` catalog,
 * or a top-level array of books into one or more EchoShelf Book objects.
 */
export function parseCustomJsonBooks(rawJson: string, sourceUrl?: string): Book[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('JSON 格式有误，请检查语法后重试。');
  }

  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      throw new Error('JSON 书单数组为空，未找到可导入的书籍。');
    }
    return parsed.map((entry) => parseSingleCustomJsonObject(entry, sourceUrl));
  }

  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const list = Array.isArray(obj.books)
      ? obj.books
      : Array.isArray(obj.items)
        ? obj.items
        : null;
    if (list) {
      if (list.length === 0) {
        throw new Error('JSON 书单为空，未找到可导入的书籍。');
      }
      return list.map((entry) => parseSingleCustomJsonObject(entry, sourceUrl));
    }
  }

  return [parseSingleCustomJsonObject(parsed, sourceUrl)];
}

export const SAMPLE_CUSTOM_JSON = JSON.stringify(
  {
    title: '古诗三首 · 声韵夜听',
    author: '李白 / 王维 / 苏轼（公版诗词）',
    description: '演示如何通过标准 JSON 结构快速接入自定义文本/音频书单（可对接自建 NAS、Alist 或静态托管）。',
    language: 'zh-CN',
    tags: ['JSON 书源示例', '公版诗词'],
    chapters: [
      {
        title: '一 · 静夜思（李白）',
        textContent:
          '床前明月光，疑是地上霜。举头望明月，低头思故乡。这首二十字小诗以澄澈如水的白描，将游子夜半望月的刹那乡愁凝练成跨越千年的共同记忆。',
      },
      {
        title: '二 · 山居秋暝（王维）',
        textContent:
          '空山新雨后，天气晚来秋。明月松间照，清泉石上流。竹喧归浣女，莲动下渔舟。随意春芳歇，王孙自可留。',
      },
    ],
  },
  null,
  2
);
