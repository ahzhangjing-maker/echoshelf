// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  detectTargetTranslationLang,
  loadChapterTranslations,
  removeParagraphTranslation,
  saveParagraphTranslation,
  translateReaderParagraph,
} from './paragraphTranslate';
import { DEFAULT_SETTINGS } from '../storage/libraryStore';

describe('paragraphTranslate (AI bilingual reading)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('auto-detects target translation language from CJK character ratio', () => {
    expect(detectTargetTranslationLang('The quick brown fox jumps over the lazy dog.')).toBe('zh');
    expect(detectTargetTranslationLang('这是一段用于测试中英互译方向的中文段落。')).toBe('en');
    expect(detectTargetTranslationLang('Reading EchoShelf in 2026 with AI')).toBe('zh');
  });

  it('persists, loads, and removes per-chapter paragraph translations', () => {
    saveParagraphTranslation('book-1', 2, 0, '第一段译文');
    saveParagraphTranslation('book-1', 2, 3, '第四段译文');
    saveParagraphTranslation('book-1', 3, 0, '另一章译文');

    expect(loadChapterTranslations('book-1', 2)).toEqual({
      0: '第一段译文',
      3: '第四段译文',
    });

    removeParagraphTranslation('book-1', 2, 0);
    expect(loadChapterTranslations('book-1', 2)).toEqual({ 3: '第四段译文' });
  });

  it('fails fast with a clear message when no LLM baseUrl is configured', async () => {
    await expect(
      translateReaderParagraph({
        text: 'Hello world',
        aiConfig: { ...DEFAULT_SETTINGS.aiConfig, baseUrl: '' },
      })
    ).rejects.toThrow(/Ollama/);
  });
});
