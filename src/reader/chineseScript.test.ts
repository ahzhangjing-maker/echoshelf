import { describe, expect, it } from 'vitest';
import { convertChineseScript } from './chineseScript';

describe('convertChineseScript', () => {
  it('returns original text unchanged in original mode', () => {
    const sample = '阅读与听书，讓世界聽見。';
    expect(convertChineseScript(sample, 'original')).toBe(sample);
  });

  it('converts simplified text to traditional characters', () => {
    const trad = convertChineseScript('阅读书库与听书空间，开启全新体验。', 'traditional');
    expect(trad).toContain('閱讀');
    expect(trad).toContain('書庫');
    expect(trad).toContain('與');
    expect(trad).toContain('聽書');
    expect(trad).toContain('開啟');
  });

  it('converts traditional text to simplified characters', () => {
    const simp = convertChineseScript('閱讀書庫與聽書空間，開啟全新體驗。', 'simplified');
    expect(simp).toContain('阅读');
    expect(simp).toContain('书库');
    expect(simp).toContain('与');
    expect(simp).toContain('听书');
    expect(simp).toContain('开启');
  });
});
