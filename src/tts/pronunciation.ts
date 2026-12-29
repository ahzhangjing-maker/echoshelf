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

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Reject user-supplied regex patterns prone to catastrophic backtracking (ReDoS), such as
 * nested quantifiers `(a+)+$`, which can freeze the UI thread during TTS playback.
 */
export function isUnsafeRegexPattern(pattern: string): boolean {
  const p = pattern.trim();
  if (!p) return false;
  if (p.length > 200) return true;
  // Nested quantifiers: (a+)+, (a*)*, (a{1,5})+, (?:x+)+ ...
  if (/\((?:\?:|\?<[=!]|\?=|\?!)?[^()]*[+*}][^()]*\)\s*[+*{]/.test(p)) return true;
  if (/\((?:\?:|\?<[=!]|\?=|\?!)?[^()]*\{\d+(?:,\d*)?\}[^()]*\)\s*[+*{]/.test(p)) return true;
  // Repeated quantifiers like a** / a++ / a+*
  if (/([+*])\s*\1/.test(p)) return true;
  return false;
}

/**
 * Validates whether a user-entered rule compiles cleanly and is safe to execute.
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
    if (isUnsafeRegexPattern(trimmed)) {
      return {
        valid: false,
        error: '该正则包含可能导致界面卡顿的嵌套量词，请简化表达式或改用普通文本匹配。',
      };
    }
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

interface CompiledRule {
  re: RegExp;
  replacement: string;
  isRegex: boolean;
}

interface CompiledRuleSet {
  rules: CompiledRule[];
  /**
   * Combined alternation scanner (`gu`) that jumps directly to the next candidate match position
   * in native regex speed instead of testing every rule at every character index.
   * Null when any regex rule uses backreferences or named capture groups that cannot be merged.
   */
  scanRe: RegExp | null;
}

/** Detect backreferences (`\1`, `\k<name>`) or named capture groups (`(?<name>...)`) that can collide when merged. */
const UNMERGEABLE_REGEX_FEATURE_RE = /\\[1-9]|\\k<|\(\?<(?![=!])/;

/** Expand `$&`, `$$`, `$1..$99`, `$<name>` for regex rules (same semantics as String.replace). */
function expandRegexReplacement(template: string, match: RegExpExecArray): string {
  return template.replace(/\$(\$|&|\d{1,2}|<[^>]*>)/g, (whole, token: string) => {
    if (token === '$') return '$';
    if (token === '&') return match[0];
    if (token.startsWith('<')) {
      const name = token.slice(1, -1);
      return match.groups && name in match.groups ? match.groups[name] ?? '' : whole;
    }
    const idx = Number(token);
    if (idx >= 1 && idx < match.length) return match[idx] ?? '';
    return whole;
  });
}

const compiledRuleCache = new Map<string, CompiledRuleSet>();

/** Clear compiled rule cache (tests / rule edits). */
export function clearPronunciationRuleCache(): void {
  compiledRuleCache.clear();
}

function getCompiledRuleSet(rules: PronunciationRule[], bookId?: string): CompiledRuleSet | null {
  // Priority: book-specific rules first, then global rules.
  const ordered: PronunciationRule[] = [];
  for (const r of rules) {
    if (!r.enabled || !r.pattern.trim()) continue;
    if (bookId && r.scope === bookId) ordered.push(r);
  }
  for (const r of rules) {
    if (!r.enabled || !r.pattern.trim()) continue;
    if (r.scope === 'global') ordered.push(r);
  }
  if (ordered.length === 0) return null;

  const cacheKey =
    `${bookId ?? ''}|` +
    ordered
      .map((r) => `${r.id}:${r.pattern}:${r.replacement}:${r.isRegex ? 1 : 0}`)
      .join('\u0001');
  const cached = compiledRuleCache.get(cacheKey);
  if (cached) return cached;

  const compiled: CompiledRule[] = [];
  const scanSources: string[] = [];
  let canBuildScanner = true;

  for (const rule of ordered) {
    try {
      if (rule.isRegex) {
        if (isUnsafeRegexPattern(rule.pattern)) continue;
        compiled.push({
          re: new RegExp(rule.pattern, 'uy'),
          replacement: rule.replacement,
          isRegex: true,
        });
        if (UNMERGEABLE_REGEX_FEATURE_RE.test(rule.pattern)) {
          canBuildScanner = false;
        } else {
          scanSources.push(`(?:${rule.pattern})`);
        }
      } else {
        const escaped = escapeRegExp(rule.pattern);
        compiled.push({
          re: new RegExp(escaped, 'uy'),
          replacement: rule.replacement,
          isRegex: false,
        });
        scanSources.push(`(?:${escaped})`);
      }
    } catch {
      // Safely ignore malformed regex rules so playback never interrupts
    }
  }

  let scanRe: RegExp | null = null;
  if (canBuildScanner && scanSources.length > 0) {
    try {
      scanRe = new RegExp(scanSources.join('|'), 'gu');
    } catch {
      scanRe = null;
    }
  }

  const entry: CompiledRuleSet = { rules: compiled, scanRe };
  if (compiledRuleCache.size >= 40) compiledRuleCache.clear();
  compiledRuleCache.set(cacheKey, entry);
  return entry;
}

/**
 * Applies active global + book-specific pronunciation rules strictly to the spoken TTS text.
 *
 * Single-pass left-to-right application:
 * - At each position rules are tried in priority order (book rules first, then global rules),
 *   and the matched span is consumed, so global rules can never rewrite text produced by a
 *   book-specific replacement.
 * - Replacements are always literal (no `$&` / `$1` substitution side effects).
 * - Dangerous ReDoS patterns are skipped, and compiled regexes are cached per rule set.
 * Original transcript displayed to the user is never modified.
 */
export function applyPronunciationRules(
  text: string,
  rules: PronunciationRule[] | undefined,
  bookId?: string
): string {
  if (!text || !rules || rules.length === 0) return text;
  const ruleSet = getCompiledRuleSet(rules, bookId);
  if (!ruleSet || ruleSet.rules.length === 0) return text;

  const { rules: compiled, scanRe } = ruleSet;

  // Fast path: jump directly between candidate match offsets using the combined scanner regex.
  // Returns the original string with zero allocations when no rule matches anywhere in `text`.
  if (scanRe) {
    scanRe.lastIndex = 0;
    const firstScan = scanRe.exec(text);
    if (!firstScan) return text;

    let output = '';
    let copiedUntil = 0;
    let scan: RegExpExecArray | null = firstScan;

    while (scan) {
      const idx = scan.index;
      let matchedLen = 0;
      for (const rule of compiled) {
        rule.re.lastIndex = idx;
        const match = rule.re.exec(text);
        if (match && match[0].length > 0) {
          if (idx > copiedUntil) output += text.slice(copiedUntil, idx);
          output += rule.isRegex
            ? expandRegexReplacement(rule.replacement, match)
            : rule.replacement;
          matchedLen = match[0].length;
          copiedUntil = idx + matchedLen;
          break;
        }
      }
      scanRe.lastIndex = matchedLen > 0 ? idx + matchedLen : idx + 1;
      scan = scanRe.exec(text);
    }

    if (copiedUntil === 0) return text;
    if (copiedUntil < text.length) output += text.slice(copiedUntil);
    return output;
  }

  let output = '';
  let pos = 0;
  while (pos < text.length) {
    let matched = false;
    for (const rule of compiled) {
      rule.re.lastIndex = pos;
      const match = rule.re.exec(text);
      if (match && match[0].length > 0) {
        // Regex rules keep capture-group substitution ($1, $&, $$); literal rules are literal.
        output += rule.isRegex
          ? expandRegexReplacement(rule.replacement, match)
          : rule.replacement;
        pos += match[0].length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      output += text[pos];
      pos += 1;
    }
  }
  return output;
}
