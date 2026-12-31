import type { Book, BookChapter } from '../types/book';
import {
  pickDesktopFolder,
  readDesktopFileBytes,
  readDesktopM4bMetadataBytes,
  scanDesktopFolder,
  type ScannedLocalFile,
} from '../utils/desktopBridge';
import { generateId, naturalCompare, pickCoverPalette } from '../utils/format';
import { compressImageBlobToDataUrl } from '../utils/imageHelper';
import { parseM4bBuffer } from './m4bParser';
import { importEpubFile, importTxtFile } from './localImport';
import { importDocxFile, importMobiFile, importPdfFile } from './ebookParsers';

const AUDIO_EXT_SET = new Set(['mp3', 'm4b', 'm4a', 'wav', 'ogg', 'flac', 'aac', 'opus']);

function stripExt(name: string): string {
  return name.replace(/\.[^.]+$/, '').trim();
}

/**
 * Zero-copy Desktop Local Folder Importer:
 * - Scans chosen folder up to 3 levels deep via Rust walkdir.
 * - Audio files are grouped by parent folder and referenced via `localFilePath` (zero copying into IndexedDB!).
 * - Single M4B/M4A files automatically unpack their embedded chapters & cover art.
 * - Ebook files (TXT/EPUB/PDF/DOCX/MOBI) are parsed locally into chapters.
 */
export async function pickAndImportDesktopFolder(
  onProgress?: (status: string) => void
): Promise<{ folderPath: string; books: Book[] } | null> {
  const folderPath = await pickDesktopFolder();
  if (!folderPath) return null;
  return scanAndImportDesktopFolder(folderPath, onProgress);
}

export async function scanAndImportDesktopFolder(
  folderPath: string,
  onProgress?: (status: string) => void
): Promise<{ folderPath: string; books: Book[] }> {
  onProgress?.('正在通过原生文件系统扫描目录...');
  const files = await scanDesktopFolder(folderPath);
  if (files.length === 0) {
    throw new Error('所选文件夹内未发现受支持的音频或电子书文件。');
  }

  const audioByDir = new Map<string, ScannedLocalFile[]>();
  const ebookFiles: ScannedLocalFile[] = [];

  for (const f of files) {
    if (AUDIO_EXT_SET.has(f.ext)) {
      const groupKey = f.parentDir || '本地音频书库';
      const list = audioByDir.get(groupKey) ?? [];
      list.push(f);
      audioByDir.set(groupKey, list);
    } else {
      ebookFiles.push(f);
    }
  }

  const importedBooks: Book[] = [];

  // 1. Build zero-copy audio books (grouped by subdirectory)
  for (const [dirName, group] of audioByDir.entries()) {
    const sorted = [...group].sort((a, b) => naturalCompare(a.name, b.name));

    // Check if this folder contains a single M4B/M4A file with native embedded chapters
    if (sorted.length === 1 && (sorted[0].ext === 'm4b' || sorted[0].ext === 'm4a')) {
      const m4bFile = sorted[0];
      onProgress?.(`正在解析 M4B 原生内嵌章节（零拷贝）：${m4bFile.name}`);
      try {
        // Bounded head/tail range reads locate `moov` even in >40MB tail-moov M4B files
        const bytes = await readDesktopM4bMetadataBytes(m4bFile.path, m4bFile.sizeBytes);
        const parsed = parseM4bBuffer(bytes);
        if (parsed.chapters.length > 1) {
          let coverUrl: string | undefined;
          if (parsed.coverBytes) {
            try {
              const blob = new Blob([parsed.coverBytes.buffer as ArrayBuffer], {
                type: parsed.coverMime || 'image/jpeg',
              });
              coverUrl = await compressImageBlobToDataUrl(blob, 360, 0.82);
            } catch {
              // optional cover
            }
          }
          const title = parsed.title || stripExt(m4bFile.name);
          const chapters: BookChapter[] = parsed.chapters.map((ch, idx) => ({
            id: generateId(`m4bch${idx}`),
            index: idx,
            title: ch.title,
            startSec: ch.startSec,
            endSec: ch.endSec,
            durationSec: ch.durationSec,
            localFilePath: m4bFile.path,
          }));
          importedBooks.push({
            id: generateId('disk'),
            title,
            author: parsed.author || '本地磁盘直读 (M4B)',
            narrator: '原声音频',
            description: `零拷贝直读本地 M4B 有声书，自动识别 ${chapters.length} 个原生内嵌章节。`,
            language: /[\u4e00-\u9fff]/.test(title) ? 'zh-CN' : 'en-US',
            tags: ['本地零拷贝', 'M4B 原生分章', `${chapters.length} 章`],
            sourceKind: 'local-audio',
            copyrightStatus: 'personal-local',
            coverUrl,
            coverPalette: pickCoverPalette(title),
            chapters,
            totalDurationSec:
              Math.round(parsed.durationSec ?? chapters.reduce((s, c) => s + (c.durationSec ?? 0), 0)),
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
          });
          continue;
        }
      } catch {
        // Fallback to single chapter zero-copy reference below
      }
    }

    const title = sorted.length === 1 ? stripExt(sorted[0].name) : dirName;
    const chapters: BookChapter[] = sorted.map((f, idx) => ({
      id: generateId(`dch${idx}`),
      index: idx,
      title: stripExt(f.name) || `第 ${idx + 1} 集`,
      localFilePath: f.path,
      durationSec: Math.max(60, Math.round(f.sizeBytes / 16000)), // rough initial estimate until metadata loads
    }));
    const totalDurationSec = chapters.reduce((s, c) => s + (c.durationSec ?? 0), 0);

    importedBooks.push({
      id: generateId('disk'),
      title,
      author: '本地磁盘文件夹直读',
      narrator: '原声音频',
      description: `零拷贝直读本机磁盘目录「${dirName}」（共 ${chapters.length} 集，不占用额外缓存空间）。`,
      language: /[\u4e00-\u9fff]/.test(title) ? 'zh-CN' : 'en-US',
      tags: ['本地零拷贝', `${chapters.length} 集`],
      sourceKind: 'local-audio',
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
        mode: 'audio',
        completedChapters: [],
        percent: 0,
      },
    });
  }

  // 2. Import discovered ebooks (capped cleanly at 20 per batch so huge folders don't freeze UI)
  for (const eb of ebookFiles.slice(0, 20)) {
    onProgress?.(`正在解析目录中的电子书：${eb.name}`);
    try {
      const bytes = await readDesktopFileBytes(eb.path, 50 * 1024 * 1024);
      const file = new File([bytes.buffer as ArrayBuffer], eb.name);
      let book: Book | null = null;
      if (eb.ext === 'txt') book = await importTxtFile(file);
      else if (eb.ext === 'epub') book = await importEpubFile(file);
      else if (eb.ext === 'pdf') book = await importPdfFile(file);
      else if (eb.ext === 'docx') book = await importDocxFile(file);
      else if (eb.ext === 'mobi' || eb.ext === 'prc') book = await importMobiFile(file);
      if (book) {
        book.copyrightStatus = 'personal-local';
        importedBooks.push(book);
      }
    } catch {
      // Skip unreadable individual file without aborting the entire folder scan
    }
  }

  return { folderPath, books: importedBooks };
}
