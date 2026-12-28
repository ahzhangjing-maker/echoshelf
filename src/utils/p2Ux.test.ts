import { describe, expect, it } from 'vitest';
import { clampCompanionPrompt, COMPANION_PROMPT_MAX_CHARS } from '../ai/promptLimits';
import { analyzeCharactersOffline } from '../ai/offlineAnalyzer';
import { cleanChapterTextForSpeech, DEFAULT_CLEANING_RULES } from '../studio/textCleaner';

describe('P2-09 companion & text-cleaning boundaries', () => {
  it('keeps paragraphs that merely mention a legitimate URL; removes only standalone promo URL lines', () => {
    const raw = [
      '本文参考了 https://example.org/article 的公开资料。',
      'https://example.org/promo-only',
      '来源：https://example.org/promo2',
    ].join('\n');
    const res = cleanChapterTextForSpeech(raw, { ...DEFAULT_CLEANING_RULES });
    expect(res.cleanedText).toContain('本文参考了 https://example.org/article 的公开资料。');
    expect(res.cleanedText).not.toContain('promo-only');
    expect(res.cleanedText).not.toContain('promo2');
    expect(res.stats.removedLines).toBe(2);
  });

  it('counts character mentions exactly once (no dialogue-line double counting)', () => {
    const chText = [
      '王生说：“我要学穿墙术。”',
      '道士说：“你心浮气躁。”',
      '王生说：“我一定能学会。”',
      '王生与道士在松下对坐论道。',
    ].join('\n');
    const graph = analyzeCharactersOffline([
      { chapterIndex: 0, chapterTitle: '崂山道士', text: chText },
    ]);
    const wang = graph.nodes.find((n) => n.name === '王生');
    expect(wang).toBeDefined();
    const paragraphs = chText.split(/\n+/).filter(Boolean);
    expect(wang!.mentions).toBe(paragraphs.filter((p) => p.includes('王生')).length);
    expect(wang!.mentions).toBe(3);
  });

  it('clamps oversized companion prompts with an explicit truncation notice', () => {
    const short = 'short prompt';
    expect(clampCompanionPrompt(short, 100)).toBe(short);
    const long = '字'.repeat(120);
    const clamped = clampCompanionPrompt(long, 100);
    expect(clamped.startsWith('字'.repeat(100))).toBe(true);
    expect(clamped).toContain('已自动截断');
    expect(clampCompanionPrompt('x'.repeat(COMPANION_PROMPT_MAX_CHARS + 5))).toContain(
      `超过 ${COMPANION_PROMPT_MAX_CHARS} 字符上限`
    );
  });
});
