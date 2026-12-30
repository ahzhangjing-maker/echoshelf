import type { Book, BookChapter } from '../types/book';
import {
  audioBlobKey,
  chapterTextKey,
  saveAudioBlob,
  saveAudioBlobs,
  saveChapterTexts,
} from '../storage/mediaDb';
import {
  estimateTextDurationSec,
  generateId,
  naturalCompare,
  pickCoverPalette,
} from '../utils/format';
import { compressImageBlobToDataUrl } from '../utils/imageHelper';
import { parseM4bBuffer } from './m4bParser';
import { createSafeZipReader, isSafeZipEntryPath, type SafeZipLimits } from './zipSafety';

export const AUDIO_EXTENSIONS = ['.mp3', '.m4b', '.m4a', '.wav', '.ogg', '.flac', '.aac', '.opus'];

/** Safe budget for local .zip audiobook archives (prevents Zip Bomb / browser OOM). */
export const AUDIOBOOK_ZIP_LIMITS: Required<SafeZipLimits> = {
  maxEntryBytes: 80 * 1024 * 1024,
  maxTotalBytes: 300 * 1024 * 1024,
  maxEntries: 500,
};

export function isAudiobookZipFile(file: Pick<File, 'name'>): boolean {
  return file.name.toLowerCase().endsWith('.zip');
}

function getBaseFilename(path: string): string {
  const parts = path.split(/[/\\]/);
  return parts[parts.length - 1] ?? path;
}

function inferAudioMime(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.m4b') || lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.opus')) return 'audio/opus';
  if (lower.endsWith('.aac')) return 'audio/aac';
  return 'audio/mpeg';
}

function inferCoverMime(filename: string): string | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return null;
}

function isZipSystemJunk(entryPath: string): boolean {
  const base = getBaseFilename(entryPath);
  if (!base || base.startsWith('._') || base === '.DS_Store') return true;
  return entryPath.split(/[/\\]/).some((seg) => seg === '__MACOSX');
}

function stripExtension(filename: string): string {
  return filename.replace(/\.[^.]+$/, '').trim();
}

export function probeAudioDuration(file: Blob, timeoutMs = 6000): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const cleanup = () => {
      if (timer !== null) clearTimeout(timer);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      URL.revokeObjectURL(url);
      audio.src = '';
    };
    const finish = (dur: number) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(dur);
    };
    timer = setTimeout(() => finish(0), timeoutMs);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      finish(Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0);
    };
    audio.onerror = () => finish(0);
    audio.src = url;
  });
}

/**
 * Read only the head/tail ranges where an MP4 `moov` atom normally lives, instead of
 * loading a multi-hundred-MB M4B entirely into WebView memory just to parse metadata.
 */
async function readM4bMetadataRange(file: Blob): Promise<ArrayBuffer> {
  const size = file.size;
  const headStep = Math.min(size, 2 * 1024 * 1024);
  const head = await file.slice(0, headStep).arrayBuffer();
  if (containsMoovAtom(head)) return head;

  const tailStep = Math.min(size, 8 * 1024 * 1024);
  const tail = await file.slice(Math.max(0, size - tailStep), size).arrayBuffer();
  if (containsMoovAtom(tail)) return tail;

  // Larger head window for unusual layouts with big cover art before `moov`
  const wideHead = Math.min(size, 24 * 1024 * 1024);
  if (wideHead > headStep) {
    const headWide = await file.slice(0, wideHead).arrayBuffer();
    if (containsMoovAtom(headWide)) return headWide;
    return headWide;
  }
  return tail;
}

function containsMoovAtom(buf: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buf);
  for (let i = 0; i + 8 <= bytes.length; i++) {
    if (
      bytes[i + 4] === 0x6d &&
      bytes[i + 5] === 0x6f &&
      bytes[i + 6] === 0x6f &&
      bytes[i + 7] === 0x76
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Safely unpacks a local `.zip` audiobook archive using `createSafeZipReader` (Zip Bomb &
 * path-traversal guarded). Extracts audio files sorted by `naturalCompare` as chapters and
 * extracts `cover.jpg` / `cover.png` / `cover.webp` if present.
 */
export async function importLocalAudioZip(
  file: File,
  meta?: { title?: string; author?: string },
  limits?: SafeZipLimits
): Promise<Book> {
  const effectiveLimits: Required<SafeZipLimits> = {
    ...AUDIOBOOK_ZIP_LIMITS,
    ...limits,
  };
  const limitMb = Math.round(effectiveLimits.maxTotalBytes / (1024 * 1024));
  if (file.size > effectiveLimits.maxTotalBytes) {
    const actualMb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(
      `有声书压缩包「${file.name}」（${actualMb}MB）超出单次安全导入上限（${limitMb}MB），为避免浏览器卡死已拒绝导入。建议拆分后分批导入。`
    );
  }

  const reader = await createSafeZipReader(file, effectiveLimits);
  const allFiles = Object.values(reader.zip.files).filter(
    (entry) => !entry.dir && isSafeZipEntryPath(entry.name) && !isZipSystemJunk(entry.name)
  );

  const audioEntries = allFiles
    .filter((entry) => {
      const lower = getBaseFilename(entry.name).toLowerCase();
      return AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext));
    })
    .sort((a, b) => naturalCompare(a.name, b.name));

  if (audioEntries.length === 0) {
    throw new Error(
      `压缩包「${file.name}」内未找到支持的音频文件（MP3 / M4A / M4B / FLAC / WAV / OGG / OPUS）。`
    );
  }

  const bookId = generateId('audio');
  const inferredTitle = meta?.title?.trim() || stripExtension(file.name) || 'ZIP 有声书';
  const inferredAuthor = meta?.author?.trim() || '本地 ZIP 导入';

  // Prefer cover.jpg / cover.jpeg / cover.png / cover.webp at shallowest archive depth
  const coverCandidates = allFiles
    .filter((entry) => /^cover\.(jpe?g|png|webp)$/i.test(getBaseFilename(entry.name)))
    .sort((a, b) => {
      const depthDiff = a.name.split('/').length - b.name.split('/').length;
      return depthDiff !== 0 ? depthDiff : naturalCompare(a.name, b.name);
    });

  let extractedCoverUrl: string | undefined;
  if (coverCandidates[0]) {
    const coverEntry = coverCandidates[0];
    const mime = inferCoverMime(coverEntry.name);
    if (mime) {
      try {
        const coverBytes = await reader.readUint8Array(coverEntry.name);
        const coverBuf = coverBytes.buffer.slice(
          coverBytes.byteOffset,
          coverBytes.byteOffset + coverBytes.byteLength
        ) as ArrayBuffer;
        const coverBlob = new Blob([coverBuf], { type: mime });
        extractedCoverUrl = await compressImageBlobToDataUrl(coverBlob, 360, 0.82);
      } catch {
        // Cover art is optional; keep importing audio chapters
      }
    }
  }

  const prepared: Array<{ blob: Blob; title: string; chId: string; key: string }> = [];
  for (let i = 0; i < audioEntries.length; i++) {
    const entry = audioEntries[i];
    const bytes = await reader.readUint8Array(entry.name);
    const audioBuf = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    ) as ArrayBuffer;
    const baseName = getBaseFilename(entry.name);
    const blob = new Blob([audioBuf], { type: inferAudioMime(baseName) });
    const chId = generateId(`zipch${i}`);
    const key = audioBlobKey(bookId, chId);
    prepared.push({
      blob,
      title: stripExtension(baseName) || `第 ${i + 1} 章`,
      chId,
      key,
    });
  }

  await saveAudioBlobs(prepared.map((item) => [item.key, item.blob] as const));

  const durations = new Array<number>(prepared.length).fill(0);
  const CONCURRENCY = 4;
  let cursor = 0;
  const worker = async () => {
    while (cursor < prepared.length) {
      const idx = cursor++;
      durations[idx] = await probeAudioDuration(prepared[idx].blob);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, prepared.length) }, () => worker())
  );

  const chapters: BookChapter[] = prepared.map((item, idx) => ({
    id: item.chId,
    index: idx,
    title: item.title,
    durationSec: durations[idx],
    localBlobKey: item.key,
  }));

  const totalDurationSec = chapters.reduce((acc, c) => acc + (c.durationSec ?? 0), 0);

  return {
    id: bookId,
    title: inferredTitle,
    author: inferredAuthor,
    narrator: '原声本地音频',
    description: `从本地 ZIP 压缩包自动提取 ${chapters.length} 个音频章节，已安全缓存至本地 IndexedDB，支持离线断点续播。`,
    language: /[\u4e00-\u9fff]/.test(inferredTitle) ? 'zh-CN' : 'en-US',
    tags: ['ZIP 有声书', `${chapters.length} 章`],
    sourceKind: 'local-audio',
    copyrightStatus: 'personal-local',
    coverUrl: extractedCoverUrl,
    coverPalette: pickCoverPalette(inferredTitle),
    chapters,
    totalDurationSec,
    isFavorite: false,
    addedAt: Date.now(),
    progress: {
      chapterIndex: 0,
      positionSec: 0,
      sentenceIndex: 0,
      mode: 'audio',
      completedChapters: [],
      percent: 0,
    },
  };
}

/**
 * Import one or multiple local audio files (MP3/M4B/M4A/WAV/OGG/FLAC) or a `.zip` audiobook
 * archive into a single audiobook. Audio blobs are safely persisted in browser IndexedDB for
 * offline resumption.
 */
export async function importLocalAudioFiles(
  files: File[],
  meta?: { title?: string; author?: string }
): Promise<Book> {
  if (files.length === 1 && isAudiobookZipFile(files[0])) {
    return importLocalAudioZip(files[0], meta);
  }
  const sorted = [...files].sort((a, b) => naturalCompare(a.name, b.name));
  const bookId = generateId('audio');
  let inferredTitle =
    meta?.title?.trim() ||
    (sorted.length === 1
      ? stripExtension(sorted[0].name)
      : stripExtension(sorted[0].name).replace(
          /[\s_-]*(第?\d+[章集回话]?|ch(apter)?\s*\d+|part\s*\d+)$/i,
          ''
        ) || '本地有声书专辑');
  let inferredAuthor = meta?.author?.trim() || '本地导入';
  let extractedCoverUrl: string | undefined;

  const chapters: BookChapter[] = [];

  // Single M4B/M4A file: automatically unpack native embedded chapters & cover art (sharing 1 blob!)
  if (sorted.length === 1 && /\.(m4b|m4a)$/i.test(sorted[0].name)) {
    const file = sorted[0];
    const sharedKey = audioBlobKey(bookId, 'm4b_master');
    await saveAudioBlob(sharedKey, file);
    const probeDur = await probeAudioDuration(file);
    try {
      const buf = await readM4bMetadataRange(file);
      const parsed = parseM4bBuffer(buf);
      if (!meta?.title?.trim() && parsed.title) inferredTitle = parsed.title;
      if (!meta?.author?.trim() && parsed.author) inferredAuthor = parsed.author;
      if (parsed.coverBytes) {
        try {
          const coverBlob = new Blob([parsed.coverBytes.buffer as ArrayBuffer], {
            type: parsed.coverMime || 'image/jpeg',
          });
          extractedCoverUrl = await compressImageBlobToDataUrl(coverBlob, 360, 0.82);
        } catch {
          // cover optional
        }
      }
      if (parsed.chapters.length > 1) {
        parsed.chapters.forEach((ch, idx) => {
          chapters.push({
            id: generateId(`m4b${idx}`),
            index: idx,
            title: ch.title,
            startSec: ch.startSec,
            endSec: ch.endSec,
            durationSec: ch.durationSec,
            localBlobKey: sharedKey,
          });
        });
      }
    } catch {
      // Fallback to single chapter below
    }
    if (chapters.length === 0) {
      chapters.push({
        id: generateId('ch0'),
        index: 0,
        title: inferredTitle,
        durationSec: probeDur,
        localBlobKey: sharedKey,
      });
    }
  } else {
    const prepared = sorted.map((file, i) => {
      const chId = generateId(`ch${i}`);
      const key = audioBlobKey(bookId, chId);
      return { file, i, chId, key };
    });
    // Persist all audio files in a single IndexedDB transaction instead of N sequential ones.
    await saveAudioBlobs(prepared.map((item) => [item.key, item.file] as const));
    // Probe durations with bounded concurrency (4) so multi-chapter albums import much faster
    // without spawning dozens of simultaneous <audio> decoders.
    const durations = new Array<number>(prepared.length).fill(0);
    const CONCURRENCY = 4;
    let cursor = 0;
    const worker = async () => {
      while (cursor < prepared.length) {
        const idx = cursor++;
        durations[idx] = await probeAudioDuration(prepared[idx].file);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, prepared.length) }, () => worker())
    );
    for (let i = 0; i < prepared.length; i++) {
      const { file, chId, key } = prepared[i];
      chapters.push({
        id: chId,
        index: i,
        title: stripExtension(file.name),
        durationSec: durations[i],
        localBlobKey: key,
      });
    }
  }

  const totalDurationSec = chapters.reduce((acc, c) => acc + (c.durationSec ?? 0), 0);

  return {
    id: bookId,
    title: inferredTitle,
    author: inferredAuthor,
    narrator: '原声本地音频',
    description:
      sorted.length === 1 && chapters.length > 1
        ? `由单个 M4B 文件自动解析出 ${chapters.length} 个原生内嵌章节，已缓存至本地 IndexedDB。`
        : `包含 ${chapters.length} 个本地音频文件，已安全缓存在浏览器本地 IndexedDB 中，支持离线断点续播。`,
    language: /[\u4e00-\u9fff]/.test(inferredTitle) ? 'zh-CN' : 'en-US',
    tags:
      sorted.length === 1 && chapters.length > 1
        ? ['M4B 原生分章', `${chapters.length} 章`]
        : ['本地音频', `${chapters.length} 集`],
    sourceKind: 'local-audio',
    copyrightStatus: 'personal-local',
    coverUrl: extractedCoverUrl,
    coverPalette: pickCoverPalette(inferredTitle),
    chapters,
    totalDurationSec,
    isFavorite: false,
    addedAt: Date.now(),
    progress: {
      chapterIndex: 0,
      positionSec: 0,
      sentenceIndex: 0,
      mode: 'audio',
      completedChapters: [],
      percent: 0,
    },
  };
}

/**
 * Decode text buffer with automatic BOM + UTF-8 / UTF-16 / GB18030 detection
 * to avoid Chinese mojibake. BOMs (UTF-8 / UTF-16LE / UTF-16BE) are stripped
 * explicitly so they never reach the chapter splitter or TTS engine.
 */
const UTF8_DECODER = new TextDecoder('utf-8');
const UTF8_FATAL_DECODER = new TextDecoder('utf-8', { fatal: true });
const UTF16LE_DECODER = new TextDecoder('utf-16le');
const UTF16BE_DECODER = new TextDecoder('utf-16be');
let gb18030Decoder: TextDecoder | null | undefined;

export async function decodeSmartText(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);

  // 1) Explicit BOM is a definitive signal — honor it first.
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return UTF16LE_DECODER.decode(buf).replace(/^\uFEFF/, '');
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return UTF16BE_DECODER.decode(buf).replace(/^\uFEFF/, '');
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return UTF8_DECODER.decode(buf).replace(/^\uFEFF/, '');
  }

  // 2) Try strict UTF-8 first; a valid UTF-8 file (incl. Chinese) wins.
  try {
    return UTF8_FATAL_DECODER.decode(buf);
  } catch {
    // 3) No BOM + not valid UTF-8. If the buffer shows the NUL-byte pattern
    //    of a UTF-16LE stream (data at even offsets, 0x00 at odd offsets),
    //    decode as UTF-16LE; otherwise fall back to GB18030 for legacy CJK.
    const nuls =
      bytes.length >= 8 &&
      bytes[1] === 0 &&
      bytes[3] === 0 &&
      bytes[0] !== 0 &&
      bytes[2] !== 0;
    if (nuls) {
      return UTF16LE_DECODER.decode(buf);
    }
    if (gb18030Decoder === undefined) {
      try {
        gb18030Decoder = new TextDecoder('gb18030');
      } catch {
        gb18030Decoder = null;
      }
    }
    return gb18030Decoder ? gb18030Decoder.decode(buf) : UTF8_DECODER.decode(buf);
  }
}

const INVISIBLE_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200D\u2060\uFEFF\u00AD]/g;

/**
 * Normalizes imported TXT / EPUB text:
 * - unifies line endings to `\n`,
 * - strips invisible control characters, BOM, zero-width joiners, and soft hyphens,
 * - trims trailing whitespace per line and collapses 3+ consecutive newlines to `\n\n`.
 */
export function normalizeImportedText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(INVISIBLE_CONTROL_RE, '')
    .split('\n')
    .map((line) => line.replace(/[ \t\u3000]+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const CHAPTER_HEADING_RE =
  /^[\s\u3000]*(?:第[\s\u3000]*[零〇一二三四五六七八九十百千万两0-9]+[\s\u3000]*[章回节卷集部篇幕折](?:$|\s|[\u3000:：·、\-—(（])[^\n]{0,44}|卷[\s\u3000]*[零〇一二三四五六七八九十百千万两0-9]+(?:$|\s|[\u3000:：·、\-—(（])[^\n]{0,36}|Chapter\s+[0-9IVXLC]+[^\n]{0,50}|CHAPTER\s+[0-9IVXLC]+[^\n]{0,50}|(?:序章|序言|前言|楔子|引子|终章|尾声|番外|后记|附录)(?:$|\s|[\u3000:：·、\-—(（])[^\n]{0,30}|(?:Prologue|Epilogue)(?:$|\s|[:：\-—])[^\n]{0,30})[\s\u3000]*$/m;

const SENTENCE_ENDING_RE = /[。！？!?；;，,]$/;

export function splitTextIntoChapters(
  rawText: string,
  fallbackTitle: string,
  opts?: { normalizeText?: boolean }
): { title: string; text: string }[] {
  const shouldNormalize = opts?.normalizeText ?? true;
  const clean = shouldNormalize
    ? normalizeImportedText(rawText)
    : rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!clean) return [{ title: fallbackTitle, text: '' }];

  const lines = clean.split('\n');
  const chapters: { title: string; text: string }[] = [];
  let currentTitle = '前言 / 序章';
  let currentLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (
      trimmed.length > 0 &&
      trimmed.length <= 60 &&
      !SENTENCE_ENDING_RE.test(trimmed) &&
      CHAPTER_HEADING_RE.test(trimmed)
    ) {
      const body = currentLines.join('\n').trim();
      if (body.length > 0) {
        chapters.push({ title: currentTitle, text: body });
      }
      currentTitle = trimmed;
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }

  const tail = currentLines.join('\n').trim();
  if (tail.length > 0) {
    chapters.push({
      title: chapters.length === 0 ? fallbackTitle : currentTitle,
      text: tail,
    });
  }

  // If no chapter headings were detected and text is long, chunk into ~3500-char chapters
  if (chapters.length === 1 && chapters[0].text.length > 4200) {
    const paragraphs = chapters[0].text.split(/\n+/).filter(Boolean);
    const chunked: { title: string; text: string }[] = [];
    let buf: string[] = [];
    let len = 0;
    let idx = 1;
    for (const p of paragraphs) {
      buf.push(p);
      len += p.length;
      if (len >= 3200) {
        chunked.push({ title: `第 ${idx} 节`, text: buf.join('\n\n') });
        buf = [];
        len = 0;
        idx++;
      }
    }
    if (buf.length > 0) {
      chunked.push({ title: `第 ${idx} 节`, text: buf.join('\n\n') });
    }
    return chunked;
  }

  return chapters;
}

/**
 * Extract plain-text lines from a parsed XHTML/HTML document, taking ONLY
 * leaf block elements. A container block (e.g. `<blockquote>` or `<div>`
 * that itself contains `<p>`/heading children) is skipped so its text is
 * never emitted twice — once for the container and once for its children —
 * which previously caused TTS to read the same passage twice.
 */
export function extractLeafBlockLines(doc: Document, selector: string): string[] {
  const els = doc.querySelectorAll(selector);
  const lines: string[] = [];
  const len = els.length;
  for (let i = 0; i < len; i++) {
    const el = els[i];
    // querySelectorAll returns nodes in pre-order tree order: el has a matching descendant
    // if and only if the immediately following matched element is contained inside el.
    if (i + 1 < len && el.contains(els[i + 1])) continue;
    const t = el.textContent?.replace(/\s+/g, ' ').trim();
    if (t) lines.push(t);
  }
  return lines;
}

/**
 * Import a local .txt ebook with automatic encoding detection & smart chapter segmentation.
 */
export async function importTxtFile(
  file: File,
  meta?: { title?: string; author?: string; normalizeText?: boolean }
): Promise<Book> {
  const text = await decodeSmartText(file);
  if (!/\S/.test(text)) {
    throw new Error('该 TXT 文件没有可朗读的正文内容（空文件），请换一个文件。');
  }
  const title = meta?.title?.trim() || stripExtension(file.name);
  const lang = /[\u4e00-\u9fff]/.test(text.slice(0, 1000)) ? 'zh-CN' : 'en-US';
  const rawChapters = splitTextIntoChapters(text, title, {
    normalizeText: meta?.normalizeText ?? true,
  });

  const bookId = generateId('txt');
  const chapters: BookChapter[] = [];
  const textEntries: Array<[string, string]> = [];

  for (let i = 0; i < rawChapters.length; i++) {
    const chId = generateId(`tch${i}`);
    textEntries.push([chapterTextKey(bookId, chId), rawChapters[i].text]);
    chapters.push({
      id: chId,
      index: i,
      title: rawChapters[i].title,
      durationSec: estimateTextDurationSec(rawChapters[i].text, lang),
      hasStoredText: true,
    });
  }
  await saveChapterTexts(textEntries);

  const totalDurationSec = chapters.reduce((acc, c) => acc + (c.durationSec ?? 0), 0);

  return {
    id: bookId,
    title,
    author: meta?.author?.trim() || '本地 TXT 导入',
    narrator: 'Web Speech TTS 朗读',
    description: `由本地 TXT 文档解析生成，共自动切分为 ${chapters.length} 个章节，全文保存在本地 IndexedDB，支持逐句同步高亮朗读。`,
    language: lang,
    tags: ['TXT 电子书', 'TTS 听书'],
    sourceKind: 'local-txt',
    coverPalette: pickCoverPalette(title),
    chapters,
    totalDurationSec,
    isFavorite: false,
    addedAt: Date.now(),
    progress: {
      chapterIndex: 0,
      positionSec: 0,
      sentenceIndex: 0,
      mode: 'tts',
      completedChapters: [],
      percent: 0,
    },
  };
}

export function resolveZipPath(baseDir: string, relativePath: string): string {
  const withoutFragment = relativePath.split('#')[0];
  let decoded = withoutFragment;
  try {
    decoded = decodeURIComponent(withoutFragment);
  } catch {
    // keep raw path if malformed percent-encoding
  }
  const combined = baseDir ? `${baseDir}/${decoded}` : decoded;
  const parts = combined.split('/');
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
}

/**
 * DOMParser does not throw on malformed XML — it returns a document whose
 * `parsererror` pseudo-element carries the failure. Callers that read
 * structure from an XML parse MUST check this first, otherwise they silently
 * work on an empty tree.
 */
export function hasXmlParserError(doc: Document): boolean {
  return doc.querySelector('parsererror') !== null;
}

/**
 * Pure helper to parse EPUB 2 (toc.ncx) XML into a normalized path -> chapter title map.
 */
export function parseNcxTocXml(ncxXml: string, ncxBaseDir: string): Map<string, string> {
  const tocMap = new Map<string, string>();
  const parser = new DOMParser();
  const doc = parser.parseFromString(ncxXml, 'application/xml');
  if (hasXmlParserError(doc)) return tocMap;
  const navPoints = Array.from(doc.getElementsByTagName('navPoint'));
  for (const np of navPoints) {
    const label = np.getElementsByTagName('text')[0]?.textContent?.replace(/\s+/g, ' ').trim();
    const src = np.getElementsByTagName('content')[0]?.getAttribute('src')?.trim();
    if (label && src) {
      const normalizedPath = resolveZipPath(ncxBaseDir, src);
      if (!tocMap.has(normalizedPath)) {
        tocMap.set(normalizedPath, label);
      }
    }
  }
  return tocMap;
}

/**
 * Pure helper to parse EPUB 3 (nav.xhtml) into a normalized path -> chapter title map.
 */
export function parseNavXhtmlToc(navXhtml: string, navBaseDir: string): Map<string, string> {
  const tocMap = new Map<string, string>();
  const parser = new DOMParser();
  const doc = parser.parseFromString(navXhtml, 'application/xhtml+xml');
  const htmlDoc = doc.querySelector('parsererror')
    ? parser.parseFromString(navXhtml, 'text/html')
    : doc;

  const navs = Array.from(htmlDoc.querySelectorAll('nav'));
  const tocNav =
    navs.find((n) => (n.getAttribute('epub:type') || n.getAttribute('role') || '').includes('toc')) ||
    navs[0];
  const scope = tocNav ?? htmlDoc;

  const links = Array.from(scope.querySelectorAll('a[href]'));
  for (const a of links) {
    const href = a.getAttribute('href')?.trim();
    const label = a.textContent?.replace(/\s+/g, ' ').trim();
    if (href && label) {
      const normalizedPath = resolveZipPath(navBaseDir, href);
      if (!tocMap.has(normalizedPath)) {
        tocMap.set(normalizedPath, label);
      }
    }
  }
  return tocMap;
}

const EPUB_BLOCK_SELECTOR = 'p, h1, h2, h3, h4, li, blockquote, div';

function extractReadableTextFromXhtml(
  xhtml: string,
  bookTitle: string,
  parser = new DOMParser()
): { heading?: string; text: string } {
  const doc = parser.parseFromString(xhtml, 'application/xhtml+xml');
  const parseError = doc.querySelector('parsererror');
  const htmlDoc = parseError ? parser.parseFromString(xhtml, 'text/html') : doc;

  // Remove script/style/nav noise
  htmlDoc.querySelectorAll('script, style, nav').forEach((el) => {
    el.remove();
  });

  const hEl = htmlDoc.querySelector('h1, h2, h3');
  const titleEl = htmlDoc.querySelector('title');
  const rawHeading = hEl?.textContent?.replace(/\s+/g, ' ').trim();
  const rawDocTitle = titleEl?.textContent?.replace(/\s+/g, ' ').trim();
  const heading =
    rawHeading ||
    (rawDocTitle && rawDocTitle.toLowerCase() !== bookTitle.toLowerCase() ? rawDocTitle : undefined);

  const leafLines = extractLeafBlockLines(htmlDoc, EPUB_BLOCK_SELECTOR);
  const paragraphs: string[] = [];
  for (const txt of leafLines) {
    if (txt.length > 1) paragraphs.push(txt);
  }

  const text =
    paragraphs.length > 0
      ? paragraphs.join('\n\n')
      : (htmlDoc.body?.textContent ?? '').replace(/\s+/g, ' ').trim();

  return { heading, text };
}

/**
 * Pure client-side EPUB parser powered by lazy-loaded JSZip (keeps initial bundle slim).
 * Extracts metadata, cover image (as DataURL), EPUB 2/3 TOC chapter titles, and ordered spine chapters.
 */
export async function importEpubFile(
  file: File,
  metaOverride?: { title?: string; author?: string; normalizeText?: boolean }
): Promise<Book> {
  const zip = await createSafeZipReader(file);
  const parser = new DOMParser();

  // 1. Locate OPF package path from META-INF/container.xml
  if (!zip.file('META-INF/container.xml')) {
    throw new Error('无效的 EPUB 文件：缺少 META-INF/container.xml');
  }
  const containerXml = await zip.readText('META-INF/container.xml');
  const containerDoc = parser.parseFromString(containerXml, 'application/xml');
  if (hasXmlParserError(containerDoc)) {
    throw new Error('无效的 EPUB 文件：META-INF/container.xml 不是合法 XML。');
  }
  const opfPath = containerDoc.querySelector('rootfile')?.getAttribute('full-path') ?? '';
  if (!zip.file(opfPath)) {
    throw new Error('无效的 EPUB 文件：未找到 OPF 清单文件');
  }

  const opfBaseDir = opfPath.includes('/')
    ? opfPath.slice(0, opfPath.lastIndexOf('/'))
    : '';
  const opfXml = await zip.readText(opfPath);
  const opfDoc = parser.parseFromString(opfXml, 'application/xml');
  if (hasXmlParserError(opfDoc)) {
    throw new Error('无效的 EPUB 文件：OPF 清单（.opf）不是合法 XML。');
  }

  const getMetaText = (tag: string) => {
    const el =
      opfDoc.getElementsByTagName(`dc:${tag}`)[0] ?? opfDoc.getElementsByTagName(tag)[0];
    return el?.textContent?.trim() || '';
  };

  const title = metaOverride?.title?.trim() || getMetaText('title') || stripExtension(file.name);
  const author = metaOverride?.author?.trim() || getMetaText('creator') || '未知作者';
  const description =
    getMetaText('description') ||
    '由本地 EPUB 电子书完整解析，支持标准 TOC 目录导航与 TTS 逐句同步听书。';
  const rawLang = getMetaText('language') || '';

  // 2. Build manifest map
  const manifest = new Map<string, { href: string; mediaType: string; properties: string }>();
  const itemEls = Array.from(opfDoc.getElementsByTagName('item'));
  for (const el of itemEls) {
    const id = el.getAttribute('id') ?? '';
    const href = el.getAttribute('href') ?? '';
    const mediaType = el.getAttribute('media-type') ?? '';
    const properties = el.getAttribute('properties') ?? '';
    if (id && href) manifest.set(id, { href, mediaType, properties });
  }

  // 3. Parse standard TOC (EPUB 3 nav.xhtml first, then EPUB 2 toc.ncx fallback)
  const tocTitles = new Map<string, string>();
  const navItem = Array.from(manifest.values()).find((m) =>
    m.properties.split(/\s+/).includes('nav')
  );
  if (navItem) {
    const navPath = resolveZipPath(opfBaseDir, navItem.href);
    if (zip.file(navPath)) {
      const navBaseDir = navPath.includes('/') ? navPath.slice(0, navPath.lastIndexOf('/')) : '';
      const navMap = parseNavXhtmlToc(await zip.readText(navPath), navBaseDir);
      navMap.forEach((label, key) => {
        tocTitles.set(key, label);
      });
    }
  }

  const spineEl = opfDoc.getElementsByTagName('spine')[0];
  const ncxId = spineEl?.getAttribute('toc') ?? '';
  const ncxItem =
    (ncxId ? manifest.get(ncxId) : undefined) ||
    Array.from(manifest.values()).find((m) => m.mediaType === 'application/x-dtbncx+xml');
  if (ncxItem) {
    const ncxPath = resolveZipPath(opfBaseDir, ncxItem.href);
    if (zip.file(ncxPath)) {
      const ncxBaseDir = ncxPath.includes('/') ? ncxPath.slice(0, ncxPath.lastIndexOf('/')) : '';
      const ncxMap = parseNcxTocXml(await zip.readText(ncxPath), ncxBaseDir);
      ncxMap.forEach((label, key) => {
        if (!tocTitles.has(key)) tocTitles.set(key, label);
      });
    }
  }

  // 4. Try extracting cover image
  let coverUrl: string | undefined;
  let coverHref: string | undefined;
  let coverMime = 'image/jpeg';

  const metaEls = Array.from(opfDoc.getElementsByTagName('meta'));
  const coverMeta = metaEls.find((m) => m.getAttribute('name') === 'cover');
  if (coverMeta) {
    const coverId = coverMeta.getAttribute('content') ?? '';
    const item = manifest.get(coverId);
    if (item) {
      coverHref = item.href;
      coverMime = item.mediaType || coverMime;
    }
  }
  if (!coverHref) {
    for (const item of manifest.values()) {
      if (
        item.properties.includes('cover-image') ||
        (item.mediaType.startsWith('image/') && /cover/i.test(item.href))
      ) {
        coverHref = item.href;
        coverMime = item.mediaType || coverMime;
        break;
      }
    }
  }
  if (coverHref) {
    const resolvedCover = resolveZipPath(opfBaseDir, coverHref);
    if (zip.file(resolvedCover)) {
      try {
        const rawBuf = await zip.readArrayBuffer(resolvedCover);
        const coverBlob = new Blob([rawBuf], { type: coverMime || 'image/jpeg' });
        coverUrl = await compressImageBlobToDataUrl(coverBlob, 360, 0.82);
      } catch {
        // Gracefully fall back to typographic cover if image is corrupt or oversized
        coverUrl = undefined;
      }
    }
  }

  // 5. Read spine items in reading order
  const spineRefs = Array.from(opfDoc.getElementsByTagName('itemref'))
    .map((el) => el.getAttribute('idref') ?? '')
    .filter(Boolean);

  const bookId = generateId('epub');
  const chapters: BookChapter[] = [];
  const textEntries: Array<[string, string]> = [];
  let sampleText = '';

  for (const idref of spineRefs) {
    const item = manifest.get(idref);
    if (!item) continue;
    // Skip navigation document if accidentally listed in spine
    if (item.properties.split(/\s+/).includes('nav')) continue;

    const path = resolveZipPath(opfBaseDir, item.href);
    if (!zip.file(path)) continue;

    const xhtml = await zip.readText(path);
    const extracted = extractReadableTextFromXhtml(xhtml, title, parser);
    const heading = extracted.heading;
    const text =
      (metaOverride?.normalizeText ?? true)
        ? normalizeImportedText(extracted.text)
        : extracted.text;
    if (text.length < 30) continue;

    if (!sampleText) sampleText = text.slice(0, 600);
    const chIndex = chapters.length;
    const chId = generateId(`ech${chIndex}`);
    textEntries.push([chapterTextKey(bookId, chId), text]);

    const tocLabel = tocTitles.get(path);
    const chTitle =
      (tocLabel && tocLabel.length <= 90 ? tocLabel : undefined) ||
      (heading && heading.length <= 80 && !/^unknown$/i.test(heading) ? heading : undefined) ||
      `第 ${chIndex + 1} 章`;

    chapters.push({
      id: chId,
      index: chIndex,
      title: chTitle,
      durationSec: estimateTextDurationSec(text, rawLang || 'zh-CN'),
      hasStoredText: true,
    });
  }
  await saveChapterTexts(textEntries);

  if (chapters.length === 0) {
    throw new Error('未能从该 EPUB 文件中提取到可读文本章节（可能为纯扫描图片版或加密 DRM 文件）。');
  }

  const detectedLang = rawLang || (/[\u4e00-\u9fff]/.test(sampleText) ? 'zh-CN' : 'en-US');
  const totalDurationSec = chapters.reduce((acc, c) => acc + (c.durationSec ?? 0), 0);

  return {
    id: bookId,
    title,
    author,
    narrator: 'Web Speech TTS 朗读',
    description,
    language: detectedLang,
    tags: ['EPUB 电子书', 'TTS 听书', `${chapters.length} 章`],
    sourceKind: 'local-epub',
    coverUrl,
    coverPalette: pickCoverPalette(title),
    chapters,
    totalDurationSec,
    isFavorite: false,
    addedAt: Date.now(),
    progress: {
      chapterIndex: 0,
      positionSec: 0,
      sentenceIndex: 0,
      mode: 'tts',
      completedChapters: [],
      percent: 0,
    },
  };
}
