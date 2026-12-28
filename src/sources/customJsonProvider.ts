import type { Book, BookChapter } from '../types/book';
import type { CustomJsonBookSpec } from './types';
import { estimateTextDurationSec, generateId, pickCoverPalette } from '../utils/format';
import { sanitizeRemoteHttpUrl } from '../utils/remoteUrlSafety';

/**
 * Parses an EchoShelf Open JSON Book Specification into a Book object.
 * Designed so users can connect self-hosted Alist, WebDAV public links, or custom TTS collections.
 */
export function parseCustomJsonBook(rawJson: string): Book {
  let parsed: CustomJsonBookSpec;
  try {
    parsed = JSON.parse(rawJson) as CustomJsonBookSpec;
  } catch {
    throw new Error('JSON 格式有误，请检查语法后重试。');
  }

  if (!parsed || typeof parsed.title !== 'string' || !parsed.title.trim()) {
    throw new Error('JSON 书源缺少必需字段 `title`。');
  }

  if (!Array.isArray(parsed.chapters) || parsed.chapters.length === 0) {
    throw new Error('JSON 书源必须包含至少一个章节（`chapters` 数组）。');
  }

  const bookId = generateId('custom');
  const lang = parsed.language || (/[\u4e00-\u9fff]/.test(parsed.title) ? 'zh-CN' : 'en-US');

  const chapters: BookChapter[] = parsed.chapters.map((ch, idx) => {
    const text = ch.textContent?.trim();
    return {
      id: generateId(`cch${idx}`),
      index: idx,
      title: ch.title?.trim() || `第 ${idx + 1} 章`,
      audioUrl: sanitizeRemoteHttpUrl(ch.audioUrl),
      textContent: text || undefined,
      durationSec:
        ch.durationSec ?? (text ? estimateTextDurationSec(text, lang) : 0),
    };
  });

  const hasAudio = chapters.some((c) => Boolean(c.audioUrl));
  const hasText = chapters.some((c) => Boolean(c.textContent));
  if (!hasAudio && !hasText) {
    throw new Error('章节中需至少提供 `audioUrl`（音频链接）或 `textContent`（文稿文本）。');
  }

  const totalDurationSec = chapters.reduce((acc, c) => acc + (c.durationSec ?? 0), 0);

  return {
    id: bookId,
    title: parsed.title.trim(),
    author: parsed.author?.trim() || '自定义书源',
    narrator: parsed.narrator?.trim() || (hasAudio ? '远程音频流' : 'Web Speech TTS'),
    description: parsed.description?.trim() || '通过 EchoShelf 开放 JSON 书源规范导入。',
    language: lang,
    tags: parsed.tags?.length ? parsed.tags : ['自定义书源'],
    sourceKind: 'custom-provider',
    sourceId: 'open-json-feed',
    coverUrl: sanitizeRemoteHttpUrl(parsed.coverUrl),
    coverPalette: pickCoverPalette(parsed.title),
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
