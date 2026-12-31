const CJK_CHAR = '[\\u4e00-\\u9fff\\u3400-\\u4dbf\\uf900-\\ufaff]';
const LATIN_OR_DIGIT = '[A-Za-z0-9]';

const CJK_BEFORE_LATIN_RE = new RegExp(`(${CJK_CHAR})(${LATIN_OR_DIGIT})`, 'g');
const LATIN_BEFORE_CJK_RE = new RegExp(`(${LATIN_OR_DIGIT})(${CJK_CHAR})`, 'g');

/**
 * Insert subtle spaces between CJK ideographs and ASCII letters/digits (Pangu spacing)
 * for cleaner mixed-script reading typography.
 */
export function applyCjkSpacing(text: string): string {
  if (!text) return text;
  return text.replace(CJK_BEFORE_LATIN_RE, '$1 $2').replace(LATIN_BEFORE_CJK_RE, '$1 $2');
}
