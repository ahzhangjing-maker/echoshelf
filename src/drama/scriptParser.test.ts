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

  it('parses two-character Chinese speech verbs like 回答/解释/追问 without splitting the verb', () => {
    const { lines } = parseNovelToDramaScript(
      '林默回答：“引擎已完成校准。”苏晴追问：“确定吗？”张明解释：“是的，全部正常。”'
    );
    const dialogue = lines.filter((l) => l.type === 'dialogue');
    expect(dialogue.map((l) => l.role)).toEqual(['林默', '苏晴', '张明']);
  });

  it('allows long monologues beyond 400 characters', () => {
    const longQuote = '长'.repeat(520);
    const { lines } = parseNovelToDramaScript(`“${longQuote}”`);
    const dialogue = lines.find((l) => l.type === 'dialogue');
    expect(dialogue).toBeTruthy();
    expect(dialogue?.text.length).toBe(520);
  });

  it('parses explicit "角色：台词" script lines and infers emotion', () => {
    const { lines, roles } = parseNovelToDramaScript(
      '第一章：风起\n张三：你怎么才来！\n李四：别急，我一路赶来。'
    );
    const dialogue = lines.filter((l) => l.type === 'dialogue');
    expect(dialogue.map((l) => l.role)).toEqual(['张三', '李四']);
    expect(dialogue[0].text).toBe('你怎么才来！');
    expect(dialogue[0].emotion).toBeTruthy();
    expect(lines[0]).toMatchObject({ role: '旁白', type: 'narrator', text: '第一章：风起' });
    expect(roles.find((r) => r.role === '旁白')?.lineCount).toBe(1);
    expect(roles.filter((r) => r.role !== '旁白')).toHaveLength(2);
  });

  it('keeps narration around quotes and alternates between recent speakers', () => {
    const { lines, roles } = parseNovelToDramaScript(
      '屋内一片寂静。「我回来了。」王生说道。「快进来！」李娘笑道，随后关上了门。「外面下雪了。」'
    );
    expect(lines[0]).toMatchObject({ role: '旁白', type: 'narrator' });
    const dialogue = lines.filter((l) => l.type === 'dialogue');
    expect(dialogue.map((l) => l.role)).toEqual(['王生', '李娘', '王生']);
    expect(dialogue.map((l) => l.text)).toEqual(['我回来了。', '快进来！', '外面下雪了。']);
    expect(lines.some((l) => l.type === 'narrator' && l.text.includes('关上了门'))).toBe(true);
    expect(roles.reduce((sum, r) => sum + r.lineCount, 0)).toBe(lines.length);
    expect(new Set(roles.map((r) => r.pitch)).size).toBeGreaterThan(1);
  });

  it('handles English dialogue and unattributed quotes deterministically', () => {
    const { lines } = parseNovelToDramaScript(
      '"Wait for me!" Tom ran after her. "I cannot." she whispered.'
    );
    const dialogue = lines.filter((l) => l.type === 'dialogue');
    expect(dialogue).toHaveLength(2);
    expect(dialogue[0].text).toBe('Wait for me!');
    expect(dialogue[1].text).toBe('I cannot.');
    expect(dialogue[0].role).toBeTruthy();
    expect(lines.every((l, i) => l.index === i)).toBe(true);
  });
});
