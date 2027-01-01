import { chatComplete } from '../ai/llmClient';
import type { AICompanionConfig } from '../types/book';
import { nativeFetch } from '../utils/nativeFetch';

export interface DictionaryDefinition {
  partOfSpeech: string;
  definition: string;
  example?: string;
}

export interface DictionaryEntryResult {
  word: string;
  phonetic?: string;
  audioUrl?: string;
  definitions: DictionaryDefinition[];
}

const SINGLE_ENGLISH_WORD_RE = /^[A-Za-z][A-Za-z'-]{0,38}$/;
const CJK_TERM_RE = /^[\u3400-\u9fff\uf900-\ufaff]{1,12}$/;

/**
 * Extract a clean single English word from selected reader text, or return null if not a single word.
 */
export function extractLookupWord(rawSelection: string): string | null {
  const cleaned = rawSelection
    .trim()
    .replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '')
    .toLowerCase();
  if (!cleaned || !SINGLE_ENGLISH_WORD_RE.test(cleaned)) return null;
  return cleaned;
}

/**
 * Extract a clean Chinese word/idiom (1–12 CJK chars) from selected reader text.
 */
export function extractChineseLookupTerm(rawSelection: string): string | null {
  const cleaned = rawSelection
    .trim()
    .replace(/^[^\u3400-\u9fff\uf900-\ufaff]+|[^\u3400-\u9fff\uf900-\ufaff]+$/g, '');
  if (!cleaned || !CJK_TERM_RE.test(cleaned)) return null;
  return cleaned;
}

/**
 * Extract either a single English word or a short Chinese word/idiom for inline lookup.
 */
export function extractLookupTerm(
  rawSelection: string
): { lang: 'en' | 'zh'; term: string } | null {
  const en = extractLookupWord(rawSelection);
  if (en) return { lang: 'en', term: en };
  const zh = extractChineseLookupTerm(rawSelection);
  if (zh) return { lang: 'zh', term: zh };
  return null;
}

interface RawDictEntry {
  word?: string;
  phonetic?: string;
  phonetics?: Array<{ text?: string; audio?: string }>;
  meanings?: Array<{
    partOfSpeech?: string;
    definitions?: Array<{ definition?: string; example?: string }>;
  }>;
}

/**
 * Query the free, open Dictionary API (`dictionaryapi.dev`) for phonetics, audio, and definitions.
 */
export async function lookupEnglishWord(
  rawWord: string,
  signal?: AbortSignal
): Promise<DictionaryEntryResult | null> {
  const word = extractLookupWord(rawWord);
  if (!word) return null;

  const res = await nativeFetch(
    `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,
    { signal, timeoutMs: 8000 }
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`词典查询失败（HTTP ${res.status}）`);

  const json = (await res.json()) as RawDictEntry[];
  const first = Array.isArray(json) ? json[0] : null;
  if (!first) return null;

  const phonetic =
    first.phonetic || first.phonetics?.find((p) => p.text?.trim())?.text || undefined;
  const rawAudio = first.phonetics?.find((p) => p.audio?.trim())?.audio;
  const audioUrl = rawAudio && /^https?:\/\//i.test(rawAudio) ? rawAudio : undefined;

  const definitions: DictionaryDefinition[] = [];
  for (const meaning of first.meanings ?? []) {
    const pos = meaning.partOfSpeech ?? '';
    for (const def of meaning.definitions ?? []) {
      if (def.definition) {
        definitions.push({
          partOfSpeech: pos,
          definition: def.definition,
          example: def.example,
        });
      }
      if (definitions.length >= 4) break;
    }
    if (definitions.length >= 4) break;
  }

  if (definitions.length === 0) return null;
  return {
    word: first.word || word,
    phonetic,
    audioUrl,
    definitions,
  };
}

/**
 * Lightweight inline AI explanation for Chinese words, idioms, or literary terms.
 */
export async function lookupChineseTermWithAi(params: {
  term: string;
  aiConfig: AICompanionConfig;
  bookTitle?: string;
  signal?: AbortSignal;
}): Promise<DictionaryEntryResult> {
  const term = extractChineseLookupTerm(params.term) ?? params.term.trim();
  if (!params.aiConfig.baseUrl.trim()) {
    throw new Error('请先在「设置 → AI 伴读」配置本地 Ollama 或兼容大模型接口后再使用中文释义');
  }
  const reply = await chatComplete(
    params.aiConfig,
    [
      {
        role: 'system',
        content:
          '你是一位精炼的中文词典与文献注释助手。请用简体中文解释用户选中的词语、成语或典故。格式要求：\n第1行：拼音（仅拼音，如 chéng yǔ）\n第2行起：1~2条简洁释义（每行一条，不超过50字，可附简短出处或语境说明）。不要输出多余寒暄或 Markdown 标题。',
      },
      {
        role: 'user',
        content: params.bookTitle
          ? `出自《${params.bookTitle}》，请解释：「${term}」`
          : `请解释：「${term}」`,
      },
    ],
    params.signal
  );

  const lines = reply
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•\d.\s]+/, '').trim())
    .filter(Boolean);

  let phonetic: string | undefined;
  let defLines = lines;
  if (lines.length >= 2 && lines[0].length <= 40 && !/[\u3400-\u9fff]/.test(lines[0])) {
    phonetic = lines[0];
    defLines = lines.slice(1);
  }

  const definitions: DictionaryDefinition[] =
    defLines.length > 0
      ? defLines.slice(0, 3).map((line) => ({ partOfSpeech: '释义', definition: line }))
      : [{ partOfSpeech: '释义', definition: reply.trim() || term }];

  return {
    word: term,
    phonetic,
    definitions,
  };
}
