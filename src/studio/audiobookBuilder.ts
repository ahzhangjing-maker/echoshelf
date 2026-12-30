import type { Book, BookChapter, PronunciationRule, TTSEngineConfig } from '../types/book';
import { applyPronunciationRules } from '../tts/pronunciation';
import {
  chapterTextKey,
  getAudioBlob,
  getChapterText,
  getChapterTexts,
} from '../storage/mediaDb';
import {
  getLifeGuideChapterText,
  getLifeGuideChapterTexts,
  LIFE_GUIDE_BOOK_ID,
} from '../data/howToLiveBetter';
import { synthesizeAudioWithRetry } from '../tts/manager';
import { resolveCoverImageBytes, writeId3v2Tag } from './id3Writer';
import { prepareMp3Stream } from './mp3Utils';

const UNSAFE_FILENAME_RE = /[\\/:*?"<>|]+/g;
const WHITESPACE_RUN_RE = /\s+/g;
const SYNTH_LINE_SPLIT_RE = /[\r\n]+/;
const SYNTH_SENTENCE_RE = /[^。！？.!?…]+[。！？.!?…]*/g;
const FFMETA_ESC_RE = /[=;#\\\n]/g;

export function sanitizeFilename(name: string): string {
  return (
    name.replace(UNSAFE_FILENAME_RE, '_').replace(WHITESPACE_RUN_RE, ' ').trim().slice(0, 80) ||
    'audiobook'
  );
}

export interface SynthesisJobEstimate {
  totalChars: number;
  pendingChapters: number;
  cachedChapters: number;
  estimatedDurationSec: number;
  estimatedCostUsd: number;
  isFreeLocal: boolean;
}

/**
 * Estimate total characters, output audio duration, and API cost before running a batch synthesis job.
 */
export function estimateSynthesisJob(params: {
  charCounts: ReadonlyArray<number>;
  cachedFlags: ReadonlyArray<boolean>;
  rate: number;
  ttsConfig: TTSEngineConfig;
}): SynthesisJobEstimate {
  const safeRate = Math.max(0.5, Math.min(2.5, Number.isFinite(params.rate) ? params.rate : 1));
  let totalChars = 0;
  let pendingChapters = 0;
  let cachedChapters = 0;

  for (let i = 0; i < params.charCounts.length; i++) {
    if (params.cachedFlags[i]) {
      cachedChapters++;
    } else {
      pendingChapters++;
      totalChars += Math.max(0, params.charCounts[i] ?? 0);
    }
  }

  // ~4.2 CJK chars/sec (250 chars/min) baseline at 1.0x
  const estimatedDurationSec =
    totalChars > 0 ? Math.max(1, Math.round(totalChars / (4.2 * safeRate))) : 0;

  const engine = params.ttsConfig.primaryEngine;
  let usdPer1kChars = 0;
  let isFreeLocal = true;

  if (engine === 'openai-compat') {
    const endpoint = (params.ttsConfig.compatBaseUrl || '').toLowerCase();
    const isLocalHost =
      !endpoint ||
      endpoint.includes('localhost') ||
      endpoint.includes('127.0.0.1') ||
      endpoint.includes('0.0.0.0') ||
      endpoint.includes('.local');
    if (!isLocalHost) {
      isFreeLocal = false;
      const model = (params.ttsConfig.compatModel || '').toLowerCase();
      usdPer1kChars = model.includes('hd') ? 0.03 : 0.015;
    }
  }

  const estimatedCostUsd = isFreeLocal
    ? 0
    : Math.round((totalChars / 1000) * usdPer1kChars * 10000) / 10000;

  return {
    totalChars,
    pendingChapters,
    cachedChapters,
    estimatedDurationSec,
    estimatedCostUsd,
    isFreeLocal,
  };
}

/**
 * Load chapter plain text from inline `textContent`, IndexedDB, or lazy-loaded guide bundle.
 */
export async function loadBookChapterText(
  bookId: string,
  chapter: BookChapter
): Promise<string> {
  if (chapter.textContent) return chapter.textContent;
  if (bookId === LIFE_GUIDE_BOOK_ID) {
    return getLifeGuideChapterText(chapter.id);
  }
  if (chapter.hasStoredText) {
    return (await getChapterText(chapterTextKey(bookId, chapter.id))) ?? '';
  }
  return '';
}

/**
 * Batch-load plain text for multiple chapters of a book in a single IndexedDB readonly transaction.
 * Returns an array aligned 1-to-1 with `chapters`.
 */
export async function loadBookChapterTexts(
  bookId: string,
  chapters: ReadonlyArray<BookChapter>
): Promise<string[]> {
  if (bookId === LIFE_GUIDE_BOOK_ID) {
    return getLifeGuideChapterTexts(chapters);
  }
  const keysToFetch: string[] = [];
  for (const ch of chapters) {
    if (!ch.textContent && ch.hasStoredText) {
      keysToFetch.push(chapterTextKey(bookId, ch.id));
    }
  }
  const storedMap =
    keysToFetch.length > 0
      ? await getChapterTexts(keysToFetch).catch(() => new Map<string, string>())
      : new Map<string, string>();
  return chapters.map((ch) => {
    if (ch.textContent) return ch.textContent;
    if (ch.hasStoredText) return storedMap.get(chapterTextKey(bookId, ch.id)) ?? '';
    return '';
  });
}

/**
 * Split long chapter text into synthesis-friendly chunks (~500 chars) on sentence boundaries.
 */
export function splitTextIntoSynthesisChunks(text: string, maxChars = 520): string[] {
  const rawLines = text.split(SYNTH_LINE_SPLIT_RE);
  const chunks: string[] = [];
  let buffer = '';

  const flush = () => {
    const trimmed = buffer.trim();
    if (trimmed) {
      chunks.push(trimmed);
      buffer = '';
    }
  };

  for (let li = 0; li < rawLines.length; li++) {
    const para = rawLines[li].trim();
    if (!para) continue;
    if (para.length <= maxChars) {
      if (buffer.length + para.length + 1 > maxChars) flush();
      buffer = buffer ? `${buffer}\n${para}` : para;
      continue;
    }
    // Split long paragraph by sentence terminators
    const parts = para.match(SYNTH_SENTENCE_RE) ?? [para];
    for (let pi = 0; pi < parts.length; pi++) {
      const part = parts[pi];
      if (part.length > maxChars) {
        flush();
        for (let i = 0; i < part.length; i += maxChars) {
          chunks.push(part.slice(i, i + maxChars));
        }
      } else {
        if (buffer.length + part.length > maxChars) flush();
        buffer += part;
      }
    }
    flush();
  }
  flush();
  return chunks;
}

/**
 * Synthesize an entire chapter into a single MP3 Blob via OpenAI-compatible/local TTS server.
 */
export async function synthesizeChapterToMp3Blob(params: {
  book: Book;
  chapterIndex: number;
  text: string;
  voiceId: string;
  rate: number;
  emotion?: string;
  ttsConfig: TTSEngineConfig;
  pronunciationRules?: PronunciationRule[];
  signal?: AbortSignal;
  onChunkProgress?: (done: number, total: number) => void;
}): Promise<{ blob: Blob; durationSec: number }> {
  const spokenText = applyPronunciationRules(
    params.text,
    params.pronunciationRules,
    params.book.id
  );
  const chunks = splitTextIntoSynthesisChunks(spokenText, 520);
  if (chunks.length === 0) {
    throw new Error('章节正文为空，无法合成音频');
  }

  const parts: Uint8Array[] = [];
  for (let i = 0; i < chunks.length; i++) {
    params.onChunkProgress?.(i, chunks.length);
    const { blob: chunkBlob } = await synthesizeAudioWithRetry(
      chunks[i],
      {
        voiceId: params.voiceId,
        lang: params.book.language || 'zh-CN',
        rate: params.rate,
        emotion: params.emotion,
        format: 'mp3',
      },
      params.ttsConfig,
      params.signal
    );
    const bytes = new Uint8Array(await chunkBlob.arrayBuffer());
    parts.push(prepareMp3Stream(bytes));
  }
  params.onChunkProgress?.(chunks.length, chunks.length);

  const totalLen = parts.reduce((sum, p) => sum + p.length, 0);
  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (const p of parts) {
    merged.set(p, offset);
    offset += p.length;
  }

  const cover = await resolveCoverImageBytes(params.book.coverUrl);
  const chapter = params.book.chapters[params.chapterIndex];
  const tagged = writeId3v2Tag(merged, {
    title: chapter?.title || `第 ${params.chapterIndex + 1} 章`,
    artist: params.book.author,
    album: params.book.title,
    track: `${params.chapterIndex + 1}/${params.book.chapters.length}`,
    genre: 'Audiobook',
    coverBytes: cover?.bytes,
    coverMime: cover?.mime,
  });

  const blob = new Blob([tagged.buffer as ArrayBuffer], { type: 'audio/mpeg' });
  const durationSec = await measureAudioBlobDurationSec(blob, params.text.length);
  return { blob, durationSec };
}

async function measureAudioBlobDurationSec(blob: Blob, fallbackChars: number): Promise<number> {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') {
    return Math.max(10, Math.round(fallbackChars / 4));
  }
  return new Promise<number>((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    audio.preload = 'metadata';
    const done = (sec: number) => {
      URL.revokeObjectURL(url);
      resolve(sec);
    };
    const timer = window.setTimeout(() => done(Math.max(10, Math.round(fallbackChars / 4))), 3500);
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      done(
        Number.isFinite(audio.duration) && audio.duration > 0
          ? Math.round(audio.duration)
          : Math.max(10, Math.round(fallbackChars / 4))
      );
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      done(Math.max(10, Math.round(fallbackChars / 4)));
    };
    audio.src = url;
  });
}

async function resolveChapterAudioBytes(chapter: BookChapter): Promise<Uint8Array | null> {
  const blobKey = chapter.localBlobKey || chapter.cachedAudioKey;
  if (blobKey) {
    const blob = await getAudioBlob(blobKey);
    if (blob) return new Uint8Array(await blob.arrayBuffer());
  }
  if (chapter.audioUrl) {
    try {
      const res = await fetch(chapter.audioUrl);
      if (res.ok) {
        return new Uint8Array(await res.arrayBuffer());
      }
    } catch {
      return null;
    }
  }
  return null;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Generate standard FFmpeg FFMETADATA1 chapter markers for lossless M4B packaging.
 */
export function buildFfmetadataText(
  book: Book,
  exportedChapters: { title: string; durationSec: number }[]
): string {
  const esc = (s: string) => s.replace(FFMETA_ESC_RE, (m) => (m === '\n' ? ' ' : `\\${m}`));
  const lines = [
    ';FFMETADATA1',
    `title=${esc(book.title)}`,
    `artist=${esc(book.author)}`,
    `album=${esc(book.title)}`,
    `genre=Audiobook`,
    `comment=${esc(book.description || 'Exported by EchoShelf')}`,
    '',
  ];

  let cursorMs = 0;
  for (const ch of exportedChapters) {
    const durMs = Math.max(1000, Math.round((ch.durationSec || 60) * 1000));
    lines.push('[CHAPTER]');
    lines.push('TIMEBASE=1/1000');
    lines.push(`START=${cursorMs}`);
    lines.push(`END=${cursorMs + durMs}`);
    lines.push(`title=${esc(ch.title)}`);
    lines.push('');
    cursorMs += durMs;
  }

  return lines.join('\n');
}

/**
 * Validate a chapter's audio is really MP3 (not M4A/M4B/WAV/OGG/FLAC) and return a
 * concatenation-safe stream; throws a chapter-labelled error instead of producing corrupt output.
 */
function prepareChapterMp3(bytes: Uint8Array, chapter: BookChapter, chapterIndex: number): Uint8Array {
  try {
    return prepareMp3Stream(bytes);
  } catch (err) {
    const label = chapter.title || `第 ${chapterIndex + 1} 章`;
    const reason = err instanceof Error ? err.message : '音频格式不受支持';
    throw new Error(`《${label}》：${reason}`);
  }
}

/**
 * Metadata for a merged MP3 export. When exactly one chapter is actually
 * exported, derive title/track from that exported chapter index — not
 * `chapterIndices[0]`, which may have had no audio while a later selected
 * chapter did (P2-08).
 */
export function pickSingleChapterTrackMeta(
  book: Book,
  exportedIndices: number[]
): { title: string; track: string } {
  if (exportedIndices.length !== 1) {
    return { title: book.title, track: '1/1' };
  }
  const idx = exportedIndices[0];
  return {
    title: book.chapters[idx]?.title || book.title,
    track: `${idx + 1}/${book.chapters.length}`,
  };
}

/**
 * Export selected audio chapters merged into a single ID3v2.3 tagged MP3 with cover art.
 */
export async function exportMergedBookMp3(
  book: Book,
  chapterIndices: number[]
): Promise<{ exportedChapters: number; sizeBytes: number }> {
  const rawParts: Uint8Array[] = [];
  const exportedIndices: number[] = [];
  let exportedChapters = 0;

  for (const idx of chapterIndices) {
    const ch = book.chapters[idx];
    if (!ch) continue;
    const bytes = await resolveChapterAudioBytes(ch);
    if (!bytes || bytes.length === 0) continue;
    rawParts.push(prepareChapterMp3(bytes, ch, idx));
    exportedIndices.push(idx);
    exportedChapters++;
  }

  if (exportedChapters === 0) {
    throw new Error('所选章节中暂无已合成或本地缓存的音频，请先完成语音合成或导入本地音频。');
  }

  const totalLen = rawParts.reduce((s, p) => s + p.length, 0);
  const merged = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of rawParts) {
    merged.set(p, pos);
    pos += p.length;
  }

  const cover = await resolveCoverImageBytes(book.coverUrl);
  const singleMeta = pickSingleChapterTrackMeta(book, exportedIndices);
  const tagged = writeId3v2Tag(merged, {
    title: singleMeta.title,
    artist: book.author,
    album: book.title,
    track: singleMeta.track,
    genre: 'Audiobook',
    coverBytes: cover?.bytes,
    coverMime: cover?.mime,
  });

  const outBlob = new Blob([tagged.buffer as ArrayBuffer], { type: 'audio/mpeg' });
  triggerBlobDownload(outBlob, `${sanitizeFilename(book.title)}.mp3`);
  return { exportedChapters, sizeBytes: outBlob.size };
}

/**
 * Export a complete M4B audiobook production bundle (.zip):
 * - Individually ID3v2.3 tagged chapter MP3 files
 * - cover.jpg (if available)
 * - chapters.ffmetadata (standard FFmpeg chapter timeline + metadata)
 * - concat.txt + one-click build-m4b.sh / build-m4b.ps1 scripts for native M4B assembly
 */
export async function exportM4bChapterPackage(
  book: Book,
  chapterIndices: number[]
): Promise<{ exportedChapters: number; sizeBytes: number }> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const cover = await resolveCoverImageBytes(book.coverUrl);

  const exportedMeta: { title: string; durationSec: number; file: string }[] = [];

  for (let i = 0; i < chapterIndices.length; i++) {
    const idx = chapterIndices[i];
    const ch = book.chapters[idx];
    if (!ch) continue;
    const bytes = await resolveChapterAudioBytes(ch);
    if (!bytes || bytes.length === 0) continue;

    const tagged = writeId3v2Tag(prepareChapterMp3(bytes, ch, idx), {
      title: ch.title,
      artist: book.author,
      album: book.title,
      track: `${i + 1}/${chapterIndices.length}`,
      genre: 'Audiobook',
      coverBytes: cover?.bytes,
      coverMime: cover?.mime,
    });
    const fileName = `${String(i + 1).padStart(3, '0')}_${sanitizeFilename(ch.title)}.mp3`;
    zip.file(fileName, tagged);
    exportedMeta.push({
      title: ch.title,
      durationSec: ch.durationSec ?? 60,
      file: fileName,
    });
  }

  if (exportedMeta.length === 0) {
    throw new Error('没有可导出的音频章节，请先批量合成音频或选择本地有声书。');
  }

  if (cover) {
    const ext = cover.mime.includes('png') ? 'png' : 'jpg';
    zip.file(`cover.${ext}`, cover.bytes);
  }

  const ffmetadata = buildFfmetadataText(book, exportedMeta);
  zip.file('chapters.ffmetadata', ffmetadata);

  const concatTxt = exportedMeta.map((m) => `file '${m.file.replace(/'/g, "'\\''")}'`).join('\n');
  zip.file('concat.txt', concatTxt);

  const coverExt = cover ? (cover.mime.includes('png') ? 'png' : 'jpg') : null;
  const outM4b = `${sanitizeFilename(book.title)}.m4b`;
  const buildSh = [
    '#!/usr/bin/env bash',
    'set -e',
    '# One-click M4B audiobook packaging with chapters & cover (requires ffmpeg)',
    coverExt
      ? `ffmpeg -y -f concat -safe 0 -i concat.txt -i chapters.ffmetadata -i cover.${coverExt} -map 0:a -map 2:v -map_metadata 1 -c:a aac -b:a 96k -c:v copy -disposition:v:0 attached_pic "${outM4b}"`
      : `ffmpeg -y -f concat -safe 0 -i concat.txt -i chapters.ffmetadata -map 0:a -map_metadata 1 -c:a aac -b:a 96k "${outM4b}"`,
    `echo "Done: ${outM4b}"`,
    '',
  ].join('\n');
  zip.file('build-m4b.sh', buildSh);

  const buildPs1 = [
    '$ErrorActionPreference = "Stop"',
    coverExt
      ? `ffmpeg -y -f concat -safe 0 -i concat.txt -i chapters.ffmetadata -i cover.${coverExt} -map 0:a -map 2:v -map_metadata 1 -c:a aac -b:a 96k -c:v copy -disposition:v:0 attached_pic "${outM4b}"`
      : `ffmpeg -y -f concat -safe 0 -i concat.txt -i chapters.ffmetadata -map 0:a -map_metadata 1 -c:a aac -b:a 96k "${outM4b}"`,
    `Write-Host "Done: ${outM4b}"`,
    '',
  ].join('\r\n');
  zip.file('build-m4b.ps1', buildPs1);

  zip.file(
    'metadata.json',
    JSON.stringify(
      {
        title: book.title,
        author: book.author,
        narrator: book.narrator,
        language: book.language,
        exportedAt: new Date().toISOString(),
        chapters: exportedMeta,
      },
      null,
      2
    )
  );

  const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  triggerBlobDownload(zipBlob, `${sanitizeFilename(book.title)}-m4b-bundle.zip`);
  return { exportedChapters: exportedMeta.length, sizeBytes: zipBlob.size };
}
