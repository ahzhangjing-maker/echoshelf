import { chatComplete } from '../ai/llmClient';
import type { AICompanionConfig } from '../types/book';

const TRANS_CACHE_STORAGE_KEY = 'echoshelf_para_trans_v1';
const MAX_CACHED_PARAGRAPHS = 200;

interface TranslationCacheStore {
  order: string[];
  entries: Record<string, string>;
}

const CJK_CHAR_RE = /[\u3400-\u9fff\uf900-\ufaff]/g;

/**
 * Automatically pick target translation language:
 * - CJK-dominant text -> English ('en')
 * - Non-CJK text (English, etc.) -> Simplified Chinese ('zh')
 */
export function detectTargetTranslationLang(text: string): 'zh' | 'en' {
  const compact = text.replace(/\s+/g, '');
  if (!compact) return 'zh';
  const cjkMatches = compact.match(CJK_CHAR_RE);
  const cjkRatio = (cjkMatches?.length ?? 0) / compact.length;
  return cjkRatio >= 0.3 ? 'en' : 'zh';
}

export function translationCacheKey(
  bookId: string,
  chapterIndex: number,
  paraIndex: number
): string {
  return `${bookId}:${chapterIndex}:${paraIndex}`;
}

function readCacheStore(): TranslationCacheStore {
  if (typeof localStorage === 'undefined') return { order: [], entries: {} };
  try {
    const raw = localStorage.getItem(TRANS_CACHE_STORAGE_KEY);
    if (!raw) return { order: [], entries: {} };
    const parsed = JSON.parse(raw) as Partial<TranslationCacheStore>;
    const entries =
      parsed.entries && typeof parsed.entries === 'object' ? parsed.entries : {};
    const order = Array.isArray(parsed.order)
      ? parsed.order.filter((k): k is string => typeof k === 'string' && k in entries)
      : Object.keys(entries);
    return { order, entries };
  } catch {
    return { order: [], entries: {} };
  }
}

function writeCacheStore(store: TranslationCacheStore): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(TRANS_CACHE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
}

export function loadChapterTranslations(
  bookId: string,
  chapterIndex: number
): Record<number, string> {
  const store = readCacheStore();
  const prefix = `${bookId}:${chapterIndex}:`;
  const result: Record<number, string> = {};
  for (const [key, value] of Object.entries(store.entries)) {
    if (!key.startsWith(prefix)) continue;
    const idx = Number(key.slice(prefix.length));
    if (Number.isInteger(idx) && idx >= 0 && typeof value === 'string') {
      result[idx] = value;
    }
  }
  return result;
}

export function saveParagraphTranslation(
  bookId: string,
  chapterIndex: number,
  paraIndex: number,
  translated: string
): void {
  const store = readCacheStore();
  const key = translationCacheKey(bookId, chapterIndex, paraIndex);
  store.order = store.order.filter((k) => k !== key);
  store.order.push(key);
  store.entries[key] = translated;

  while (store.order.length > MAX_CACHED_PARAGRAPHS) {
    const oldest = store.order.shift();
    if (oldest) delete store.entries[oldest];
  }
  writeCacheStore(store);
}

export function removeParagraphTranslation(
  bookId: string,
  chapterIndex: number,
  paraIndex: number
): void {
  const store = readCacheStore();
  const key = translationCacheKey(bookId, chapterIndex, paraIndex);
  if (!(key in store.entries)) return;
  delete store.entries[key];
  store.order = store.order.filter((k) => k !== key);
  writeCacheStore(store);
}

export async function translateReaderParagraph(params: {
  text: string;
  aiConfig: AICompanionConfig;
  targetLang?: 'zh' | 'en';
  signal?: AbortSignal;
}): Promise<string> {
  const trimmed = params.text.trim();
  if (!trimmed) throw new Error('段落内容为空');
  if (!params.aiConfig.baseUrl.trim()) {
    throw new Error('请先在「设置 → AI 伴读」配置本地 Ollama 或兼容大模型接口后再使用段落翻译');
  }
  const target = params.targetLang ?? detectTargetTranslationLang(trimmed);
  const systemPrompt =
    target === 'zh'
      ? '你是一位精通文学翻译的译者。请将用户提供的段落准确、流畅地翻译为简体中文。只输出译文正文，不要加任何解释、引号或前缀。'
      : 'You are a literary translator. Translate the user paragraph accurately and naturally into English. Output only the translation text with no commentary, quotes, or prefixes.';

  return chatComplete(
    params.aiConfig,
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: trimmed.slice(0, 2400) },
    ],
    params.signal
  );
}
