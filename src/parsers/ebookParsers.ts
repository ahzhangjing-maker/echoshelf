import type { Book, BookChapter } from '../types/book';
import { chapterTextKey, saveChapterTexts } from '../storage/mediaDb';
import {
  estimateTextDurationSec,
  generateId,
  pickCoverPalette,
} from '../utils/format';
import { hasXmlParserError, splitTextIntoChapters } from './localImport';
import { stripPdfHeadersAndFooters } from './pdfCleaner';
import { createSafeZipReader } from './zipSafety';

export interface FormatSupportSpec {
  ext: string;
  label: string;
  level: 'full' | 'partial';
  details: string;
}

/**
 * Transparent capability declaration for every supported ebook & audio format.
 */
export const EBOOK_FORMAT_MATRIX: FormatSupportSpec[] = [
  {
    ext: 'MP3 / M4B / M4A / WAV / OGG / FLAC',
    label: '本地音频专辑 & 原生 M4B 章节',
    level: 'full',
    details: '完整支持多集自然排序合并、单文件 M4B 内嵌章节与封面自动拆解；桌面端支持本地目录零拷贝直读。',
  },
  {
    ext: 'TXT',
    label: '纯文本电子书',
    level: 'full',
    details: '完整支持 UTF-8 / GB18030 防乱码自动检测与中英文章节正则智能切分。',
  },
  {
    ext: 'EPUB',
    label: '标准 EPUB 2/3',
    level: 'full',
    details: '纯离线 JSZip 解包，支持 nav.xhtml / toc.ncx 标准目录、元信息与封面自动压缩。DRM 加密文件除外。',
  },
  {
    ext: 'DOCX',
    label: 'Word 文档',
    level: 'full',
    details: '纯离线解析 word/document.xml 段落与 Heading 标题层级自动分章，提取文档作者与标题。',
  },
  {
    ext: 'PDF',
    label: '文字版 PDF',
    level: 'partial',
    details: '基于本地懒加载 pdf.js 提取文字与大纲并智能清洗断行；纯扫描图片版 PDF 需先 OCR 转为文字版。',
  },
  {
    ext: 'MOBI',
    label: '无 DRM MOBI',
    level: 'partial',
    details: '支持无压缩与 PalmDOC LZ77 压缩的无 DRM MOBI 文件（含 EXTH 标题/作者）；HUFF/CDIC 或加密 AZW3 建议用 Calibre 转为 EPUB。',
  },
];

const ASCII_DECODER = new TextDecoder('ascii');

function isAsciiAlnumCode(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122)
  );
}

function stripExt(name: string): string {
  return name.replace(/\.[^.]+$/, '').trim();
}

function trimLineEndSpaces(line: string): string {
  let end = line.length;
  while (end > 0 && (line[end - 1] === ' ' || line[end - 1] === '\t')) end--;
  return end === line.length ? line : line.slice(0, end);
}

function isStandalonePageNumber(line: string): boolean {
  let i = 0;
  const end = line.length;
  const skipSpaces = () => {
    while (i < end && (line[i] === ' ' || line[i] === '\t')) i++;
  };
  const skipDash = () => {
    const c = line[i];
    if (c === '-' || c === '—' || c === '–') i++;
  };
  skipSpaces();
  skipDash();
  skipSpaces();
  const digitStart = i;
  while (i < end && line[i] >= '0' && line[i] <= '9') i++;
  if (i - digitStart < 1 || i - digitStart > 4) return false;
  skipSpaces();
  skipDash();
  skipSpaces();
  return i === end;
}

/**
 * Clean common ebook extraction artifacts (duplicate spaces, standalone page numbers, soft hyphens).
 * Uses a linear-time per-line check for page numbers so very long whitespace lines cannot trigger ReDoS.
 */
export function cleanExtractedEbookText(raw: string): string {
  const normalized = raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00AD/g, '') // soft hyphen
    .replace(/\uFEFF/g, ''); // BOM

  // Line-wise linear-time processing avoids V8 quadratic backtracking on long whitespace runs
  return normalized
    .split('\n')
    .map((line) => (isStandalonePageNumber(line) ? '' : trimLineEndSpaces(line)))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Pure client-side DOCX parser using lazy-loaded JSZip.
 * Reads Heading1/Heading2 paragraph styles for accurate chapter splitting.
 */
export async function importDocxFile(
  file: File,
  metaOverride?: { title?: string; author?: string }
): Promise<Book> {
  const reader = await createSafeZipReader(file);
  if (!reader.file('word/document.xml')) {
    throw new Error('无效的 DOCX 文件：缺少 word/document.xml');
  }

  const parser = new DOMParser();

  // Optional core metadata
  let coreTitle = '';
  let coreAuthor = '';
  if (reader.file('docProps/core.xml')) {
    const coreDoc = parser.parseFromString(await reader.readText('docProps/core.xml'), 'application/xml');
    coreTitle = coreDoc.getElementsByTagName('dc:title')[0]?.textContent?.trim() || '';
    coreAuthor = coreDoc.getElementsByTagName('dc:creator')[0]?.textContent?.trim() || '';
  }

  const title = metaOverride?.title?.trim() || coreTitle || stripExt(file.name);
  const author = metaOverride?.author?.trim() || coreAuthor || 'DOCX 本地导入';

  const xmlText = await reader.readText('word/document.xml');
  const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
  if (hasXmlParserError(xmlDoc)) {
    throw new Error('无效的 DOCX 文件：word/document.xml 不是合法 XML。');
  }
  // Only leaf paragraphs: a `<w:p>` that itself contains another `<w:p>`
  // (e.g. a Word text-box `w:txbxContent`) would otherwise emit its inner
  // paragraphs twice — once as part of the container's text and once on its
  // own — causing the TTS engine to read the passage repeatedly.
  const allParagraphs = Array.from(xmlDoc.getElementsByTagNameNS('*', 'p'));
  const paragraphs = allParagraphs.filter((p) => !p.getElementsByTagNameNS('*', 'p').length);

  const sections: { title: string; lines: string[] }[] = [];
  let current: { title: string; lines: string[] } = { title: '正文', lines: [] };

  for (const p of paragraphs) {
    const textNodes = Array.from(p.getElementsByTagNameNS('*', 't'));
    const line = textNodes.map((t) => t.textContent ?? '').join('').trim();
    if (!line) continue;

    const pStyleEl = p.getElementsByTagNameNS('*', 'pStyle')[0];
    const styleVal = pStyleEl?.getAttribute('w:val') || pStyleEl?.getAttribute('val') || '';
    const isHeading = /^(Heading[12]|标题\s*[12]|Title|1|2)$/i.test(styleVal) && line.length <= 70;

    if (isHeading) {
      if (current.lines.length > 0) sections.push(current);
      current = { title: line, lines: [] };
    } else {
      current.lines.push(line);
    }
  }
  if (current.lines.length > 0) sections.push(current);

  const rawChapters =
    sections.length > 1
      ? sections.map((s) => ({ title: s.title, text: cleanExtractedEbookText(s.lines.join('\n\n')) }))
      : splitTextIntoChapters(
          cleanExtractedEbookText(sections.flatMap((s) => s.lines).join('\n\n')),
          title
        );

  const validChapters = rawChapters.filter((c) => c.text.length > 0);
  if (validChapters.length === 0) {
    throw new Error('未能从该 DOCX 文件中提取到可读正文内容。');
  }

  const sample = validChapters[0].text.slice(0, 600);
  const lang = /[\u4e00-\u9fff]/.test(sample) ? 'zh-CN' : 'en-US';
  const bookId = generateId('docx');
  const chapters: BookChapter[] = [];
  const textEntries: Array<[string, string]> = [];

  for (let i = 0; i < validChapters.length; i++) {
    const chId = generateId(`dch${i}`);
    textEntries.push([chapterTextKey(bookId, chId), validChapters[i].text]);
    chapters.push({
      id: chId,
      index: i,
      title: validChapters[i].title,
      durationSec: estimateTextDurationSec(validChapters[i].text, lang),
      hasStoredText: true,
    });
  }
  await saveChapterTexts(textEntries);

  const totalDurationSec = chapters.reduce((acc, c) => acc + (c.durationSec ?? 0), 0);

  return {
    id: bookId,
    title,
    author,
    narrator: 'AI 语音朗读',
    description: `由本地 DOCX 文档离线解析，共 ${chapters.length} 个章节，全文保存在本地 IndexedDB。`,
    language: lang,
    tags: ['DOCX 文档', `${chapters.length} 章`],
    sourceKind: 'local-docx',
    copyrightStatus: 'personal-local',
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

export const PDF_MAX_PAGES = 3000;

/**
 * Pure client-side PDF parser using lazy-loaded pdfjs-dist with local bundled worker.
 * Clearly detects scanned image-only PDFs rather than silently producing empty books.
 */
export async function importPdfFile(
  file: File,
  metaOverride?: { title?: string; author?: string },
  onProgress?: (page: number, totalPages: number) => void
): Promise<Book> {
  const [pdfjs, workerMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;

  const buf = await file.arrayBuffer();

  const { title, author, totalPages, combinedText, rawChapters } = await (async () => {
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buf),
      isEvalSupported: false,
    } as Parameters<typeof pdfjs.getDocument>[0]);
    try {
      const pdf = await loadingTask.promise;

      let pdfTitle = '';
      let pdfAuthor = '';
      try {
        const meta = await pdf.getMetadata();
        const info = meta.info as Record<string, unknown> | undefined;
        if (info && typeof info.Title === 'string') pdfTitle = info.Title.trim();
        if (info && typeof info.Author === 'string') pdfAuthor = info.Author.trim();
      } catch {
        // metadata optional
      }

      const docTitle = metaOverride?.title?.trim() || pdfTitle || stripExt(file.name);
      const docAuthor = metaOverride?.author?.trim() || pdfAuthor || 'PDF 本地导入';
      const numPages = pdf.numPages;
      if (numPages > PDF_MAX_PAGES) {
        throw new Error(`PDF 页数超过安全上限（${PDF_MAX_PAGES} 页），请拆分后再导入。`);
      }

      const pageTexts: string[] = [];
      for (let p = 1; p <= numPages; p++) {
        onProgress?.(p, numPages);
        const page = await pdf.getPage(p);
        try {
          const content = await page.getTextContent();
          let lastY: number | null = null;
          const pageParts: string[] = [];
          let lastCharCode = 0;
          for (const item of content.items) {
            if (!('str' in item)) continue;
            const str = item.str;
            const y = Array.isArray(item.transform) ? item.transform[5] : null;
            if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
              pageParts.push('\n');
              lastCharCode = 10;
            } else if (
              lastCharCode !== 0 &&
              lastCharCode !== 32 &&
              lastCharCode !== 10 &&
              str.length > 0 &&
              str.charCodeAt(0) !== 32 &&
              isAsciiAlnumCode(lastCharCode) &&
              isAsciiAlnumCode(str.charCodeAt(0))
            ) {
              pageParts.push(' ');
            }
            if (str.length > 0) {
              pageParts.push(str);
              lastCharCode = str.charCodeAt(str.length - 1);
            }
            lastY = y;
          }
          pageTexts.push(cleanExtractedEbookText(pageParts.join('')));
        } finally {
          await page.cleanup?.();
        }
      }

      const cleanedPageTexts = stripPdfHeadersAndFooters(pageTexts);
      const textAll = cleanExtractedEbookText(cleanedPageTexts.filter(Boolean).join('\n\n'));
      if (textAll.length < 40) {
        throw new Error(
          '未能从该 PDF 提取出有效文字（它可能是纯扫描图片版 PDF）。请先通过 OCR 工具转换为可搜索文字版 PDF、TXT 或 EPUB 后再导入。'
        );
      }

      // Try using PDF outline bookmarks for chapter boundaries if available
      const outlineSections: { title: string; pageIndex: number }[] = [];
      try {
        const outline = await pdf.getOutline();
        if (outline && outline.length > 0) {
          for (const node of outline) {
            if (!node.title || !node.dest) continue;
            try {
              const dest =
                typeof node.dest === 'string' ? await pdf.getDestination(node.dest) : node.dest;
              if (Array.isArray(dest) && dest[0]) {
                const pageIdx = await pdf.getPageIndex(
                  dest[0] as Parameters<typeof pdf.getPageIndex>[0]
                );
                if (pageIdx >= 0 && pageIdx < numPages) {
                  outlineSections.push({ title: node.title.trim(), pageIndex: pageIdx });
                }
              }
            } catch {
              // ignore unresolvable outline dest
            }
          }
        }
      } catch {
        // outline optional
      }

      const chaptersFromOutline: { title: string; text: string }[] = [];
      if (outlineSections.length >= 2) {
        outlineSections.sort((a, b) => a.pageIndex - b.pageIndex);
        // Merge bookmarks pointing to the same page so they never create empty duplicate chapters
        const boundaries: { title: string; pageIndex: number }[] = [];
        for (const section of outlineSections) {
          const last = boundaries[boundaries.length - 1];
          if (last && last.pageIndex === section.pageIndex) {
            if (section.title && !last.title.includes(section.title)) {
              last.title = `${last.title} / ${section.title}`;
            }
          } else {
            boundaries.push({ ...section });
          }
        }
        if (boundaries.length >= 2) {
          // Preserve preface pages before the first bookmark
          if (boundaries[0].pageIndex > 0) {
            const preface = cleanExtractedEbookText(
              pageTexts.slice(0, boundaries[0].pageIndex).filter(Boolean).join('\n\n')
            );
            if (preface.length > 10) chaptersFromOutline.push({ title: '前言', text: preface });
          }
          for (let i = 0; i < boundaries.length; i++) {
            const start = boundaries[i].pageIndex;
            const end =
              i + 1 < boundaries.length ? boundaries[i + 1].pageIndex : numPages;
            const body = cleanExtractedEbookText(
              pageTexts.slice(start, Math.max(start + 1, end)).filter(Boolean).join('\n\n')
            );
            if (body.length > 10) {
              chaptersFromOutline.push({ title: boundaries[i].title, text: body });
            }
          }
        }
      }

      return {
        title: docTitle,
        author: docAuthor,
        totalPages: numPages,
        combinedText: textAll,
        rawChapters:
          chaptersFromOutline.length > 0
            ? chaptersFromOutline
            : splitTextIntoChapters(textAll, docTitle),
      };
    } catch (err) {
      if (err instanceof Error && (err.name === 'PasswordException' || /password/i.test(err.message))) {
        throw new Error('该 PDF 已设置打开密码，请解除密码后再导入。');
      }
      throw err;
    } finally {
      // Always release the worker/document, including on early throws
      await loadingTask.destroy().catch(() => {});
    }
  })();

  const lang = /[\u4e00-\u9fff]/.test(combinedText.slice(0, 1000)) ? 'zh-CN' : 'en-US';
  const bookId = generateId('pdf');
  const chapters: BookChapter[] = [];
  const textEntries: Array<[string, string]> = [];

  for (let i = 0; i < rawChapters.length; i++) {
    const chId = generateId(`pch${i}`);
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
    author,
    narrator: 'AI 语音朗读',
    description: `由本地文字版 PDF（共 ${totalPages} 页）离线解析提取，切分为 ${chapters.length} 个章节。`,
    language: lang,
    tags: ['PDF 文档', `${totalPages} 页`, `${chapters.length} 章`],
    sourceKind: 'local-pdf',
    copyrightStatus: 'personal-local',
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

/**
 * PalmDOC LZ77 decompressor used by standard DRM-free MOBI files (compression = 2).
 */
export const MOBI_MAX_RECORD_OUTPUT_BYTES = 64 * 1024;
export const MOBI_MAX_TOTAL_TEXT_BYTES = 50 * 1024 * 1024;

export function decompressPalmDoc(
  input: Uint8Array,
  maxOutputBytes = MOBI_MAX_RECORD_OUTPUT_BYTES
): Uint8Array {
  const cap = Math.max(1, maxOutputBytes);
  let out = new Uint8Array(Math.min(cap, Math.max(4096, input.length * 2)));
  let len = 0;

  const ensureCapacity = (needed: number) => {
    if (needed > cap) throw new Error('MOBI 记录解压体积超出安全上限');
    if (needed <= out.length) return;
    let nextSize = out.length * 2;
    while (nextSize < needed) nextSize *= 2;
    if (nextSize > cap) nextSize = cap;
    const grown = new Uint8Array(nextSize);
    grown.set(out.subarray(0, len));
    out = grown;
  };

  let i = 0;
  while (i < input.length) {
    const byte = input[i++];
    if (byte === 0) {
      ensureCapacity(len + 1);
      out[len++] = 0;
    } else if (byte >= 1 && byte <= 8) {
      const count = Math.min(byte, input.length - i);
      ensureCapacity(len + count);
      for (let k = 0; k < count; k++) {
        out[len++] = input[i++];
      }
    } else if (byte <= 0x7f) {
      ensureCapacity(len + 1);
      out[len++] = byte;
    } else if (byte >= 0xc0) {
      ensureCapacity(len + 2);
      out[len++] = 0x20;
      out[len++] = byte ^ 0x80;
    } else {
      // 0x80..0xbf: LZ77 back-reference pair
      if (i >= input.length) break;
      const next = input[i++];
      const combined = ((byte << 8) | next) & 0x3fff;
      const distance = combined >> 3;
      const length = (combined & 0x07) + 3;
      if (distance === 0 || distance > len) continue;
      ensureCapacity(len + length);
      for (let k = 0; k < length; k++) {
        out[len] = out[len - distance];
        len++;
      }
    }
  }
  return len === out.length ? out : out.subarray(0, len);
}

/**
 * Pure TypeScript DRM-free MOBI parser (PalmDB + PalmDOC compression 1/2 + EXTH metadata).
 * Explicitly reports unsupported DRM or HUFF/CDIC compression rather than failing silently.
 */
export async function importMobiFile(
  file: File,
  metaOverride?: { title?: string; author?: string }
): Promise<Book> {
  const buf = await file.arrayBuffer();
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  if (bytes.length < 100) {
    throw new Error('无效的 MOBI 文件（文件头过短）。');
  }

  const numRecords = view.getUint16(76, false);
  if (numRecords < 2) {
    throw new Error('无效的 MOBI 文件：记录数不足。');
  }
  const recordTableEnd = 78 + numRecords * 8;
  if (recordTableEnd > bytes.length) {
    throw new Error('无效的 MOBI 文件：记录表越界或文件被截断。');
  }

  const offsets: number[] = [];
  for (let i = 0; i < numRecords; i++) {
    const off = view.getUint32(78 + i * 8, false);
    if (off < recordTableEnd || off > bytes.length || (i > 0 && off < offsets[i - 1])) {
      throw new Error('无效的 MOBI 文件：记录偏移越界或顺序重叠。');
    }
    offsets.push(off);
  }
  offsets.push(bytes.length);

  const rec0Start = offsets[0];
  const rec0End = offsets[1];
  if (rec0End - rec0Start < 132) {
    throw new Error('无效的 MOBI 文件：首记录长度不足（缺少 MOBI 头）。');
  }
  const rec0 = new DataView(buf, rec0Start, rec0End - rec0Start);

  const compression = rec0.getUint16(0, false);
  const textRecordCount = rec0.getUint16(8, false);
  const encryption = rec0.getUint16(12, false);

  if (encryption !== 0) {
    throw new Error('该 MOBI 文件受 DRM 加密保护，EchoShelf 仅支持无 DRM 的个人合法电子书。');
  }

  if (compression !== 1 && compression !== 2) {
    throw new Error(
      `该 MOBI 使用了暂不支持的高级压缩格式（compression=${compression}，如 HUFF/CDIC）。建议先用开源工具 Calibre 转为 EPUB 后导入。`
    );
  }

  // Check MOBI header signature
  const mobiSig = ASCII_DECODER.decode(bytes.subarray(rec0Start + 16, rec0Start + 20));
  if (mobiSig !== 'MOBI') {
    throw new Error('未能识别标准 MOBI 文件头（缺少 MOBI 标识）。');
  }

  const mobiHeaderLen = rec0.getUint32(20, false);
  const textEncodingCode = rec0.getUint32(28, false); // 65001 = UTF-8, 1252 = CP1252
  const fullNameOffset = rec0.getUint32(84, false);
  const fullNameLength = rec0.getUint32(88, false);
  const exthFlags = rec0.getUint32(128, false);
  const extraDataFlags = mobiHeaderLen >= 228 ? rec0.getUint16(242, false) : 0;

  const decoder = new TextDecoder(textEncodingCode === 65001 ? 'utf-8' : 'windows-1252');

  let mobiTitle = '';
  if (fullNameOffset > 0 && fullNameLength > 0 && rec0Start + fullNameOffset + fullNameLength <= rec0End) {
    mobiTitle = decoder
      .decode(bytes.subarray(rec0Start + fullNameOffset, rec0Start + fullNameOffset + fullNameLength))
      .trim();
  }

  let mobiAuthor = '';
  if ((exthFlags & 0x40) !== 0) {
    const exthStart = rec0Start + 16 + mobiHeaderLen;
    if (exthStart + 12 <= rec0End) {
      const exthSig = ASCII_DECODER.decode(bytes.subarray(exthStart, exthStart + 4));
      if (exthSig === 'EXTH') {
        const exthCount = view.getUint32(exthStart + 8, false);
        if (exthCount > 1024) {
          throw new Error('无效的 MOBI 文件：EXTH 元数据记录数量异常。');
        }
        let cursor = exthStart + 12;
        for (let r = 0; r < exthCount && cursor + 8 <= rec0End; r++) {
          const recType = view.getUint32(cursor, false);
          const recLen = view.getUint32(cursor + 4, false);
          if (recLen < 8 || cursor + recLen > rec0End) break;
          const valBytes = bytes.subarray(cursor + 8, cursor + recLen);
          if (recType === 100 && !mobiAuthor) mobiAuthor = decoder.decode(valBytes).trim();
          if (recType === 503) mobiTitle = decoder.decode(valBytes).trim();
          cursor += recLen;
        }
      }
    }
  }

  // Decompress text records (1 .. textRecordCount)
  const chunks: Uint8Array[] = [];
  const maxRec = Math.min(textRecordCount, numRecords - 1);
  let totalLen = 0;
  for (let r = 1; r <= maxRec; r++) {
    let recSlice = bytes.subarray(offsets[r], offsets[r + 1]);
    // Trim trailing extra data entries if flagged
    if (extraDataFlags > 0 && recSlice.length > 0) {
      let end = recSlice.length;
      for (let bit = 15; bit >= 1; bit--) {
        if ((extraDataFlags & (1 << bit)) !== 0 && end > 0) {
          let size = 0;
          let shift = 0;
          let varintBytes = 0;
          while (end > 0 && varintBytes < 4) {
            const b = recSlice[--end];
            size |= (b & 0x7f) << shift;
            shift += 7;
            varintBytes++;
            if ((b & 0x80) !== 0) break;
          }
          if (size < 0 || size > recSlice.length + 1) {
            throw new Error('无效的 MOBI 文件：尾部扩展数据长度异常。');
          }
          end = Math.max(0, end - Math.max(0, size - 1));
        }
      }
      if ((extraDataFlags & 1) !== 0 && end > 0) {
        const multibyte = (recSlice[end - 1] & 0x03) + 1;
        end = Math.max(0, end - multibyte);
      }
      recSlice = recSlice.subarray(0, end);
    }
    if (compression === 2 && recSlice.length > MOBI_MAX_RECORD_OUTPUT_BYTES) {
      throw new Error('无效的 MOBI 文件：单条压缩记录过大，已拒绝解压。');
    }
    const decoded =
      compression === 2
        ? decompressPalmDoc(recSlice, Math.min(MOBI_MAX_RECORD_OUTPUT_BYTES, MOBI_MAX_TOTAL_TEXT_BYTES - totalLen))
        : recSlice;
    totalLen += decoded.length;
    if (totalLen > MOBI_MAX_TOTAL_TEXT_BYTES) {
      throw new Error('MOBI 解压后正文超过 50MB 安全上限，已中止导入。');
    }
    chunks.push(decoded);
  }
  const merged = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    merged.set(c, pos);
    pos += c.length;
  }

  const rawHtml = decoder.decode(merged);
  const domParser = new DOMParser();
  const htmlDoc = domParser.parseFromString(rawHtml, 'text/html');
  htmlDoc.querySelectorAll('script, style').forEach((el) => {
    el.remove();
  });

  const blocks = Array.from(htmlDoc.querySelectorAll('p, h1, h2, h3, h4, div, blockquote'));
  const lines: string[] = [];
  for (const el of blocks) {
    if (el.querySelector('p, h1, h2, h3, h4, div, blockquote')) continue; // leaf blocks only
    const t = el.textContent?.replace(/\s+/g, ' ').trim();
    if (t) lines.push(t);
  }
  const plainText = cleanExtractedEbookText(
    lines.length > 0 ? lines.join('\n\n') : (htmlDoc.body?.textContent ?? '')
  );

  if (plainText.length < 30) {
    throw new Error('未能从该 MOBI 文件提取出有效正文，建议用 Calibre 转换为 EPUB 后再试。');
  }

  const title = metaOverride?.title?.trim() || mobiTitle || stripExt(file.name);
  const author = metaOverride?.author?.trim() || mobiAuthor || 'MOBI 本地导入';
  const lang = /[\u4e00-\u9fff]/.test(plainText.slice(0, 1000)) ? 'zh-CN' : 'en-US';
  const rawChapters = splitTextIntoChapters(plainText, title);

  const bookId = generateId('mobi');
  const chapters: BookChapter[] = [];
  const textEntries: Array<[string, string]> = [];
  for (let i = 0; i < rawChapters.length; i++) {
    const chId = generateId(`mch${i}`);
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
    author,
    narrator: 'AI 语音朗读',
    description: `由无 DRM MOBI 电子书离线解包，共自动切分为 ${chapters.length} 个章节。`,
    language: lang,
    tags: ['MOBI 电子书', `${chapters.length} 章`],
    sourceKind: 'local-mobi',
    copyrightStatus: 'personal-local',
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
