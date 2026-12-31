import { describe, expect, it } from 'vitest';
import { applyCjkSpacing } from './typographyHelpers';

describe('applyCjkSpacing', () => {
  it('adds spaces between CJK ideographs and ASCII letters or digits', () => {
    expect(applyCjkSpacing('EchoShelf回声v3.2.0正式发布')).toBe('EchoShelf 回声 v3.2.0 正式发布');
    expect(applyCjkSpacing('第1章AI时代2026年')).toBe('第 1 章 AI 时代 2026 年');
    expect(applyCjkSpacing('已经有空格 EchoShelf 2026')).toBe('已经有空格 EchoShelf 2026');
  });
});
