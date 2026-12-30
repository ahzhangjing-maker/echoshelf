import { describe, expect, it } from 'vitest';
import { clampCompanionPrompt, COMPANION_PROMPT_MAX_CHARS } from './promptLimits';

describe('clampCompanionPrompt', () => {
  it('returns the original text unchanged when within the limit', () => {
    const text = '你好，世界';
    expect(clampCompanionPrompt(text)).toBe(text);
    expect(clampCompanionPrompt('a'.repeat(COMPANION_PROMPT_MAX_CHARS))).toHaveLength(
      COMPANION_PROMPT_MAX_CHARS
    );
  });

  it('truncates oversized text and appends an explicit notice', () => {
    const input = 'x'.repeat(50);
    const out = clampCompanionPrompt(input, 20);
    expect(out.startsWith('x'.repeat(20))).toBe(true);
    expect(out).toContain('20');
    expect(out).toContain('已自动截断');
  });

  it('uses COMPANION_PROMPT_MAX_CHARS by default', () => {
    const input = 'z'.repeat(COMPANION_PROMPT_MAX_CHARS + 10);
    const out = clampCompanionPrompt(input);
    expect(out.startsWith('z'.repeat(COMPANION_PROMPT_MAX_CHARS))).toBe(true);
    expect(out).toContain(String(COMPANION_PROMPT_MAX_CHARS));
  });
});
