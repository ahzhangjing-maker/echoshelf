import { describe, expect, it } from 'vitest';
import {
  buildLifeGuideBook,
  formatLifeGuideVersionLabel,
  hasLifeGuideUpstreamUpdate,
  LIFE_GUIDE_BOOK_ID,
  type LifeGuidePayload,
} from './howToLiveBetter';

const samplePayload: LifeGuidePayload = {
  id: LIFE_GUIDE_BOOK_ID,
  title: '高性价比人生指南',
  author: 'eternity4719（CC BY 4.0）',
  narrator: '系统 TTS 语音朗读',
  description: '开源循证生活指南',
  language: 'zh-CN',
  license: 'CC BY 4.0',
  sourceUrl: ['https', '://', 'github.com/eternity4719/HowToLiveBetter'].join(''),
  commitSha: 'f815023febc29efecb7e128aa744b50437d8b2f7',
  commitDate: '2026-12-29T20:15:52+08:00',
  commitMessage: '第 1、13 节：更正急救口径\n详细说明',
  syncedAt: '2026-12-30T00:00:00Z',
  chapterCount: 2,
  totalDurationSec: 600,
  chapters: [
    { id: 'hltb-01', index: 0, title: '1. 不要早死', durationSec: 300, text: '第一章正文' },
    { id: 'hltb-02', index: 1, title: '2. 不要慢慢死', durationSec: 300, text: '第二章正文' },
  ],
};

describe('buildLifeGuideBook', () => {
  it('creates a lazy-loaded CC BY 4.0 book with sync metadata and commit summary', () => {
    const book = buildLifeGuideBook(samplePayload);
    expect(book.id).toBe(LIFE_GUIDE_BOOK_ID);
    expect(book.copyrightStatus).toBe('cc-licensed');
    expect(book.chapters).toHaveLength(2);
    expect(book.chapters[0].textContent).toBeUndefined();
    expect(book.description).toContain('2026-12-29 · f815023');
    expect(book.description).toContain('最新修订：第 1、13 节：更正急救口径');
    expect(book.description).not.toContain('详细说明');
  });

  it('preserves user progress, favorite and collections when updating', () => {
    const initial = buildLifeGuideBook(samplePayload);
    const existing = {
      ...initial,
      isFavorite: true,
      collections: ['常读清单'],
      progress: {
        ...initial.progress,
        chapterIndex: 1,
        percent: 55,
        completedChapters: [0],
      },
    };
    const updated = buildLifeGuideBook(
      { ...samplePayload, commitSha: 'abcdef1234567' },
      existing
    );
    expect(updated.isFavorite).toBe(true);
    expect(updated.collections).toEqual(['常读清单']);
    expect(updated.progress.chapterIndex).toBe(1);
    expect(updated.progress.percent).toBe(55);
    expect(updated.description).toContain('abcdef1');
  });

  it('formats version labels and detects upstream commit updates accurately', () => {
    expect(formatLifeGuideVersionLabel(samplePayload)).toBe('2026-12-29 · f815023');
    expect(hasLifeGuideUpstreamUpdate(null, samplePayload)).toBe(false);
    expect(hasLifeGuideUpstreamUpdate(samplePayload.commitSha, samplePayload)).toBe(false);
    expect(hasLifeGuideUpstreamUpdate('oldsha000', samplePayload)).toBe(true);
    expect(hasLifeGuideUpstreamUpdate('oldsha000', { commitSha: 'unknown' })).toBe(false);
  });
});
