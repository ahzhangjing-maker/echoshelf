import { describe, expect, it } from 'vitest';
import type { Book } from '../types/book';
import {
  buildFfmetadataText,
  estimateSynthesisJob,
  pickSingleChapterTrackMeta,
  sanitizeFilename,
  splitTextIntoSynthesisChunks,
} from './audiobookBuilder';
import { DEFAULT_SETTINGS } from '../storage/libraryStore';

function makeBook(): Book {
  return {
    id: 'b1',
    title: '星海:航程/第一部',
    author: '张景',
    description: '第一行\n第二行=测试;注释#号\\斜杠',
    language: 'zh-CN',
    tags: [],
    sourceKind: 'local-txt',
    coverPalette: ['#111', '#222', '#333'],
    chapters: [
      { id: 'c0', index: 0, title: '序章' },
      { id: 'c1', index: 1, title: '第一章' },
      { id: 'c2', index: 2, title: '第二章' },
    ],
    totalDurationSec: 300,
    isFavorite: false,
    addedAt: 1,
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

describe('audiobookBuilder helpers', () => {
  it('sanitizes unsafe filename characters and falls back for empty names', () => {
    expect(sanitizeFilename('  a/b\\c:d*e?f"g<h>i|j  ')).toBe('a_b_c_d_e_f_g_h_i_j');
    expect(sanitizeFilename('   ')).toBe('audiobook');
    expect(sanitizeFilename('长'.repeat(120)).length).toBe(80);
  });

  it('splits long text on sentence boundaries and hard-wraps oversized sentences', () => {
    const short = '第一段。\n\n第二段。';
    expect(splitTextIntoSynthesisChunks(short, 50)).toEqual(['第一段。\n第二段。']);

    const longSent = '这是一句很长的句子。'.repeat(6);
    const chunks = splitTextIntoSynthesisChunks(longSent, 25);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length <= 25)).toBe(true);

    const noPunct = '字'.repeat(55);
    const hardChunks = splitTextIntoSynthesisChunks(noPunct, 20);
    expect(hardChunks.map((c) => c.length)).toEqual([20, 20, 15]);
  });

  it('builds escaped FFMETADATA1 chapter markers with cumulative millisecond timestamps', () => {
    const meta = buildFfmetadataText(makeBook(), [
      { title: '第一章=开始', durationSec: 12.4 },
      { title: '第二章;继续', durationSec: 0 }, // falls back to 60s (60000ms) default
    ]);

    expect(meta).toContain(';FFMETADATA1');
    expect(meta).toContain('comment=第一行 第二行\\=测试\\;注释\\#号\\\\斜杠');
    expect(meta).toContain('START=0\nEND=12400\ntitle=第一章\\=开始');
    expect(meta).toContain('START=12400\nEND=72400\ntitle=第二章\\;继续');
  });

  it('picks single exported chapter metadata using actual exported index (P2-08)', () => {
    const book = makeBook();
    expect(pickSingleChapterTrackMeta(book, [2])).toEqual({
      title: '第二章',
      track: '3/3',
    });
    expect(pickSingleChapterTrackMeta(book, [0, 2])).toEqual({
      title: book.title,
      track: '1/1',
    });
  });

  it('estimates pending chars, duration, and free vs cloud TTS cost accurately', () => {
    const localEst = estimateSynthesisJob({
      charCounts: [4200, 2100, 1000],
      cachedFlags: [false, true, false],
      rate: 1.0,
      ttsConfig: {
        ...DEFAULT_SETTINGS.ttsConfig,
        primaryEngine: 'openai-compat',
        compatBaseUrl: 'http://localhost:8880/v1',
      },
    });
    expect(localEst.pendingChapters).toBe(2);
    expect(localEst.cachedChapters).toBe(1);
    expect(localEst.totalChars).toBe(5200);
    expect(localEst.isFreeLocal).toBe(true);
    expect(localEst.estimatedCostUsd).toBe(0);
    expect(localEst.estimatedDurationSec).toBeGreaterThan(1000);

    const cloudEst = estimateSynthesisJob({
      charCounts: [10000],
      cachedFlags: [false],
      rate: 1.25,
      ttsConfig: {
        ...DEFAULT_SETTINGS.ttsConfig,
        primaryEngine: 'openai-compat',
        compatBaseUrl: 'https://api.openai.com/v1',
        compatModel: 'tts-1',
      },
    });
    expect(cloudEst.isFreeLocal).toBe(false);
    expect(cloudEst.estimatedCostUsd).toBeCloseTo(0.15, 4);
  });
});
