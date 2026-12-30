// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Book, TTSEngineConfig } from '../types/book';
import { DEFAULT_SETTINGS } from '../storage/libraryStore';

const mocks = vi.hoisted(() => ({
  synthesizeAudioWithRetry: vi.fn(),
  isTauriDesktop: vi.fn(),
  resolveCoverImageBytes: vi.fn(),
}));

vi.mock('../tts/manager', () => ({
  synthesizeAudioWithRetry: mocks.synthesizeAudioWithRetry,
}));

vi.mock('../utils/nativeFetch', () => ({
  isTauriDesktop: mocks.isTauriDesktop,
}));

vi.mock('../studio/id3Writer', async () => {
  const actual = await vi.importActual<typeof import('../studio/id3Writer')>('../studio/id3Writer');
  return {
    ...actual,
    resolveCoverImageBytes: mocks.resolveCoverImageBytes,
  };
});

import { renderAndExportDramaAudio } from './dramaRenderer';

function makeBook(): Book {
  return {
    id: 'drama-bk-1',
    title: '三体',
    author: '刘慈欣',
    narrator: 'AI 广播剧',
    description: '',
    language: 'zh-CN',
    tags: [],
    sourceKind: 'local-txt',
    copyrightStatus: 'personal-local',
    coverPalette: ['#4F46E5', '#1E1B4B', '#EEF2FF'],
    chapters: [],
    totalDurationSec: 60,
    isFavorite: false,
    addedAt: 1700000000000,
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

function makeFakeMp3FrameWithId3(payloadByte: number): Blob {
  // Minimal ID3v2 header (10 bytes + 4 bytes body) followed by a valid MP3 frame sync (0xFF 0xFB)
  const bytes = new Uint8Array([
    0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x04,
    0x00, 0x00, 0x00, 0x00,
    0xff, 0xfb, 0x90, 0x64, payloadByte, payloadByte,
  ]);
  return new Blob([bytes], { type: 'audio/mpeg' });
}

describe('renderAndExportDramaAudio', () => {
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isTauriDesktop.mockReturnValue(false);
    mocks.resolveCoverImageBytes.mockResolvedValue(null);
    URL.createObjectURL = vi.fn(() => 'blob:mock-drama');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
  });

  it('rejects when neither desktop neural TTS nor compatBaseUrl is configured', async () => {
    const ttsConfig: TTSEngineConfig = { ...DEFAULT_SETTINGS.ttsConfig, compatBaseUrl: '' };
    await expect(
      renderAndExportDramaAudio({
        book: makeBook(),
        chapterTitle: '第一章',
        lines: [{ id: 'l1', index: 0, role: '旁白', type: 'narrator', text: '夜幕降临。' }],
        roles: [],
        ambientPreset: 'off',
        ambientVolume: 0.2,
        ttsConfig,
      })
    ).rejects.toThrow(/配置本地/);
  });

  it('rejects when lines array is empty', async () => {
    const ttsConfig: TTSEngineConfig = {
      ...DEFAULT_SETTINGS.ttsConfig,
      compatBaseUrl: 'http://127.0.0.1:8880',
    };
    await expect(
      renderAndExportDramaAudio({
        book: makeBook(),
        chapterTitle: '第一章',
        lines: [],
        roles: [],
        ambientPreset: 'off',
        ambientVolume: 0.2,
        ttsConfig,
      })
    ).rejects.toThrow(/没有可合成/);
  });

  it('merges multi-line MP3s cleanly via prepareMp3Stream and exports ID3-tagged MP3 when ambient is off', async () => {
    const ttsConfig: TTSEngineConfig = {
      ...DEFAULT_SETTINGS.ttsConfig,
      compatBaseUrl: 'http://127.0.0.1:8880',
    };
    mocks.synthesizeAudioWithRetry
      .mockResolvedValueOnce({ blob: makeFakeMp3FrameWithId3(0xaa), engineUsed: 'compat-api' })
      .mockResolvedValueOnce({ blob: makeFakeMp3FrameWithId3(0xbb), engineUsed: 'compat-api' });

    const progressSteps: Array<[number, number]> = [];
    const result = await renderAndExportDramaAudio({
      book: makeBook(),
      chapterTitle: '第一章 科学边界',
      lines: [
        { id: 'l1', index: 0, role: '旁白', type: 'narrator', text: '夜幕降临。' },
        { id: 'l2', index: 1, role: '汪淼', type: 'dialogue', text: '这不可能。' },
      ],
      roles: [{ role: '汪淼', color: '#4F46E5', voiceId: 'zm_yunxi', rate: 1.05, pitch: 1.0, lineCount: 1 }],
      ambientPreset: 'off',
      ambientVolume: 0.2,
      ttsConfig,
      onProgress: (done, total) => progressSteps.push([done, total]),
    });

    expect(result.format).toBe('mp3');
    expect(result.filename).toContain('三体');
    expect(result.filename.endsWith('.mp3')).toBe(true);
    expect(result.sizeBytes).toBeGreaterThan(20);
    expect(progressSteps).toEqual([
      [0, 2],
      [1, 2],
      [2, 2],
    ]);
    expect(mocks.synthesizeAudioWithRetry).toHaveBeenCalledTimes(2);
  });

  it('aborts cleanly when signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const ttsConfig: TTSEngineConfig = {
      ...DEFAULT_SETTINGS.ttsConfig,
      compatBaseUrl: 'http://127.0.0.1:8880',
    };

    await expect(
      renderAndExportDramaAudio({
        book: makeBook(),
        chapterTitle: '第一章',
        lines: [{ id: 'l1', index: 0, role: '旁白', type: 'narrator', text: '测试' }],
        roles: [],
        ambientPreset: 'off',
        ambientVolume: 0.2,
        ttsConfig,
        signal: controller.signal,
      })
    ).rejects.toThrow(/取消/);
  });
});
