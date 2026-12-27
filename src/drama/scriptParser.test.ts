import { describe, expect, it } from 'vitest';
import { parseNovelToDramaScript } from './scriptParser';

describe('scriptParser (P1-16)', () => {
  it('parses single-character dialogue and strips action words from post-quote speakers', () => {
    const { lines } = parseNovelToDramaScript('“好！”王生低声道。');
    const dialogue = lines.find((l) => l.type === 'dialogue');
    expect(dialogue?.text).toBe('好！');
    expect(dialogue?.role).toBe('王生');
  });

  it('handles post-quote speaker with trailing action modifier', () => {
    const { lines } = parseNovelToDramaScript('“走！”王生拱手笑道。');
    const dialogue = lines.find((l) => l.type === 'dialogue');
    expect(dialogue?.text).toBe('走！');
    expect(dialogue?.role).toBe('王生');
  });

  it('allows long monologues beyond 400 characters', () => {
    const longQuote = '长'.repeat(520);
    const { lines } = parseNovelToDramaScript(`“${longQuote}”`);
    const dialogue = lines.find((l) => l.type === 'dialogue');
    expect(dialogue).toBeTruthy();
    expect(dialogue?.text.length).toBe(520);
  });
});
