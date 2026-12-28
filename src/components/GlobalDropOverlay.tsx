import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { FolderUp, Loader2 } from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { BrandLogo } from './BrandLogo';
import {
  AUDIO_EXTENSIONS,
  importEpubFile,
  importLocalAudioFiles,
  importTxtFile,
} from '../parsers/localImport';
import type { Book } from '../types/book';
import {
  importDocxFile,
  importMobiFile,
  importPdfFile,
} from '../parsers/ebookParsers';

const EBOOK_EXTS = ['.txt', '.epub', '.pdf', '.docx', '.mobi'];

export const GlobalDropOverlay: React.FC = () => {
  const { activeTab, addBook, showToast, resolvedLocale } = useEchoShelf();
  const isEn = resolvedLocale === 'en';
  const [isDragging, setIsDragging] = useState(false);
  const [busyText, setBusyText] = useState<string | null>(null);
  const dragCounterRef = useRef(0);

  useEffect(() => {
    const hasFiles = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types ?? []).includes('Files');

    const onDragEnter = (e: DragEvent) => {
      if (activeTab === 'import' || !hasFiles(e)) return;
      e.preventDefault();
      dragCounterRef.current += 1;
      setIsDragging(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (activeTab === 'import' || !hasFiles(e)) return;
      e.preventDefault();
    };

    const onDragLeave = (e: DragEvent) => {
      if (activeTab === 'import') return;
      e.preventDefault();
      dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
      if (dragCounterRef.current === 0) {
        setIsDragging(false);
      }
    };

    const onDrop = async (e: DragEvent) => {
      if (activeTab === 'import' || !hasFiles(e)) return;
      e.preventDefault();
      dragCounterRef.current = 0;
      setIsDragging(false);

      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length === 0) return;

      const audioFiles: File[] = [];
      const ebookFiles: File[] = [];

      for (const f of files) {
        const lower = f.name.toLowerCase();
        if (AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
          audioFiles.push(f);
        } else if (EBOOK_EXTS.some((ext) => lower.endsWith(ext))) {
          ebookFiles.push(f);
        }
      }

      if (audioFiles.length === 0 && ebookFiles.length === 0) {
        showToast(
          isEn
            ? 'Unsupported file type. Drop MP3/M4B/M4A/WAV/FLAC or TXT/EPUB/PDF/DOCX/MOBI.'
            : '不支持的文件格式。支持拖放 MP3/M4B/M4A/WAV/FLAC 或 TXT/EPUB/PDF/DOCX/MOBI。',
          'warning'
        );
        return;
      }

      try {
        let importedCount = 0;
        if (audioFiles.length > 0) {
          setBusyText(
            isEn
              ? `Importing ${audioFiles.length} audio file(s)...`
              : `正在导入 ${audioFiles.length} 个音频文件...`
          );
          const book = await importLocalAudioFiles(audioFiles);
          addBook(book, ebookFiles.length === 0);
          importedCount++;
        }

        for (let i = 0; i < ebookFiles.length; i++) {
          const f = ebookFiles[i];
          const lower = f.name.toLowerCase();
          setBusyText(isEn ? `Parsing ${f.name}...` : `正在解析 ${f.name}...`);
          let book: Book | null = null;
          if (lower.endsWith('.txt')) book = await importTxtFile(f);
          else if (lower.endsWith('.epub')) book = await importEpubFile(f);
          else if (lower.endsWith('.docx')) book = await importDocxFile(f);
          else if (lower.endsWith('.pdf')) book = await importPdfFile(f);
          else if (lower.endsWith('.mobi')) book = await importMobiFile(f);
          if (book) {
            addBook(book, i === ebookFiles.length - 1);
            importedCount++;
          }
        }

        if (importedCount > 0) {
          showToast(
            isEn
              ? `Imported ${importedCount} book(s) via drag & drop!`
              : `已通过全局拖放成功导入 ${importedCount} 本书籍`,
            'success'
          );
        }
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : isEn ? 'Failed to import dropped files' : '拖放导入失败，请检查文件是否完整或受 DRM 保护',
          'error'
        );
      } finally {
        setBusyText(null);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [activeTab, addBook, isEn, showToast]);

  if (!isDragging && !busyText) return null;

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-6 bg-black/50 backdrop-blur-sm pointer-events-none"
      aria-live="polite"
    >
      <div
        className="w-full max-w-md rounded-3xl border-2 border-dashed p-8 text-center space-y-3"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--accent)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        <div className="flex justify-center">
          {busyText ? (
            <Loader2 className="w-11 h-11 animate-spin text-[var(--accent)]" />
          ) : (
            <BrandLogo size={56} decorative />
          )}
        </div>
        <h3 className="font-serif-editorial text-lg font-bold flex items-center justify-center gap-2">
          {!busyText && <FolderUp className="w-5 h-5 text-[var(--accent)]" />}
          <span>
            {busyText || (isEn ? 'Drop to Import into EchoShelf' : '松开鼠标，立即导入到 EchoShelf')}
          </span>
        </h3>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {isEn
            ? 'Supports MP3 / M4B (native chapters) / M4A / WAV / FLAC / TXT / EPUB / PDF / DOCX / DRM-free MOBI'
            : '支持 MP3 / M4B（自动拆章）/ M4A / WAV / FLAC / TXT / EPUB / PDF / DOCX / 无 DRM MOBI'}
        </p>
      </div>
    </div>
  );
};
