import type { PronunciationRule } from '../types/book';
import { generateId } from '../utils/format';

/**
 * Curated optional example rules users can import with 1 click in Voice Workshop.
 */
export const STARTER_PRONUNCIATION_EXAMPLES: Omit<PronunciationRule, 'id'>[] = [
  {
    pattern: '重生',
    replacement: '虫生',
    isRegex: false,
    scope: 'global',
    enabled: true,
    note: '中文多音字示例：纠正重(chóng)生误读为 zhòng',
  },
  {
    pattern: '长老',
    replacement: '掌老',
    isRegex: false,
    scope: 'global',
    enabled: true,
    note: '网文/古风常见多音字：长(zhǎng)老',
  },
  {
    pattern: '\\bSQL\\b',
    replacement: 'sequel',
    isRegex: true,
    scope: 'global',
    enabled: true,
    note: '技术文档英文缩写发音示例',
  },
  {
    pattern: '\\bTauri\\b',
    replacement: 'Tow-ree',
    isRegex: true,
    scope: 'global',
    enabled: true,
    note: '专有名词英文读音示例',
  },
];

export function createPronunciationRule(
  input: Omit<PronunciationRule, 'id'>
): PronunciationRule {
  return {
    ...input,
    id: generateId('pron'),
    pattern: input.pattern.trim(),
    replacement: input.replacement,
  };
}

/**
 * Validates whether a user-entered rule compiles cleanly (especially regex rules).
 */
export function validatePronunciationRule(
  pattern: string,
  isRegex?: boolean
): { valid: boolean; error?: string } {
  const trimmed = pattern.trim();
  if (!trimmed) {
    return { valid: false, error: '匹配词条不能为空' };
  }
  if (isRegex) {
    try {
      // eslint-disable-next-line no-new
      new RegExp(trimmed, 'gu');
    } catch (err) {
      return {
        valid: false,
        error: err instanceof Error ? `正则表达式语法有误：${err.message}` : '无效正则表达式',
      };
    }
  }
  return { valid: true };
}

/**
 * Applies active global + book-specific pronunciation rules strictly to the spoken TTS text.
 * Book-specific rules run first so per-book character/term overrides take precedence over global ones.
 * Original transcript displayed to the user is never modified.
 */
export function applyPronunciationRules(
  text: string,
  rules: PronunciationRule[] | undefined,
  bookId?: string
): string {
  if (!text || !rules || rules.length === 0) return text;

  const activeBookRules: PronunciationRule[] = [];
  const activeGlobalRules: PronunciationRule[] = [];

  for (const r of rules) {
    if (!r.enabled || !r.pattern.trim()) continue;
    if (bookId && r.scope === bookId) {
      activeBookRules.push(r);
    } else if (r.scope === 'global') {
      activeGlobalRules.push(r);
    }
  }

  let output = text;
  const ordered = [...activeBookRules, ...activeGlobalRules];

  for (const rule of ordered) {
    try {
      if (rule.isRegex) {
        const re = new RegExp(rule.pattern, 'gu');
        output = output.replace(re, rule.replacement);
      } else {
        output = output.split(rule.pattern).join(rule.replacement);
      }
    } catch {
      // Safely ignore malformed regex rules so playback never interrupts
    }
  }

  return output;
}
