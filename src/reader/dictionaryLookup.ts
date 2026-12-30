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
  if (!res.ok) throw new Error(`Dictionary request failed (HTTP ${res.status})`);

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
