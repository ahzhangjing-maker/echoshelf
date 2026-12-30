import type React from 'react';
import { translate } from '../i18n/index';
import { useEffect, useRef, useState } from 'react';
import { FolderUp, Loader2 } from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { BrandLogo } from './BrandLogo';
import type { Book } from '../types/book';
import { registerPwaFileLaunchConsumer } from '../utils/pwaLaunch';
import { parseSingleBookBundle } from '../storage/singleBookBundle';
import { chapterTextKey, saveChapterTexts } from '../storage/mediaDb';
import { upsertParagraphHighlight } from '../reader/readerPrefs';

const AUDIO_EXTS = ['.mp3', '.m4b', '.m4a', '.wav', '.ogg', '.flac'];
const EBOOK_EXTS = ['.txt', '.epub', '.pdf', '.docx', '.mobi'];

export const GlobalDropOverlay: React.FC = () => {
  const { activeTab, addBook, showToast, resolvedLocale } = useEchoShelf();
  const [isDragging, setIsDragging] = useState(false);
  const [busyText, setBusyText] = useState<string | null>(null);
  const dragCounterRef = useRef(0);

  useEffect(() => {
    const hasFiles = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const isTabSelfHandled = () => activeTab === 'import' || activeTab === 'music';

    const onDragEnter = (e: DragEvent) => {
      if (isTabSelfHandled() || !hasFiles(e)) return;
      e.preventDefault();
      dragCounterRef.current += 1;
      setIsDragging(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (isTabSelfHandled() || !hasFiles(e)) return;
      e.preventDefault();
    };

    const onDragLeave = (e: DragEvent) => {
      if (isTabSelfHandled()) return;
      e.preventDefault();
      dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
      if (dragCounterRef.current === 0) {
        setIsDragging(false);
      }
    };

    const processFiles = async (files: File[]) => {
      if (files.length === 0) return;

      const audioFiles: File[] = [];
      const ebookFiles: File[] = [];
      const bundleFiles: File[] = [];

      for (const f of files) {
        const lower = f.name.toLowerCase();
        if (lower.endsWith('.echoshelf.json')) {
          bundleFiles.push(f);
        } else if (AUDIO_EXTS.some((ext) => lower.endsWith(ext))) {
          audioFiles.push(f);
        } else if (EBOOK_EXTS.some((ext) => lower.endsWith(ext))) {
          ebookFiles.push(f);
        }
      }

      if (audioFiles.length === 0 && ebookFiles.length === 0 && bundleFiles.length === 0) {
        showToast(
          translate(resolvedLocale, 'drop.unsupportedFileTypeDropMp3'),
          'warning'
        );
        return;
      }

      try {
        let importedCount = 0;
        const needsLocalImport =
          audioFiles.length > 0 ||
          ebookFiles.some((f) => {
            const l = f.name.toLowerCase();
            return l.endsWith('.txt') || l.endsWith('.epub');
          });
        const needsEbookParsers = ebookFiles.some((f) => {
          const l = f.name.toLowerCase();
          return l.endsWith('.docx') || l.endsWith('.pdf') || l.endsWith('.mobi');
        });

        const [localImportMod, ebookParsersMod] = await Promise.all([
          needsLocalImport ? import('../parsers/localImport') : Promise.resolve(null),
          needsEbookParsers ? import('../parsers/ebookParsers') : Promise.resolve(null),
        ]);

        if (audioFiles.length > 0 && localImportMod) {
          setBusyText(
            translate(resolvedLocale, 'drop.importingAudioFileS', { p0: audioFiles.length })
          );
          const book = await localImportMod.importLocalAudioFiles(audioFiles);
          addBook(book, ebookFiles.length === 0);
          importedCount++;
        }

        for (let i = 0; i < ebookFiles.length; i++) {
          const f = ebookFiles[i];
          const lower = f.name.toLowerCase();
          setBusyText(translate(resolvedLocale, 'drop.parsing', { p0: f.name }));
          let book: Book | null = null;
          if (lower.endsWith('.txt') && localImportMod) book = await localImportMod.importTxtFile(f);
          else if (lower.endsWith('.epub') && localImportMod) book = await localImportMod.importEpubFile(f);
          else if (lower.endsWith('.docx') && ebookParsersMod) book = await ebookParsersMod.importDocxFile(f);
          else if (lower.endsWith('.pdf') && ebookParsersMod) book = await ebookParsersMod.importPdfFile(f);
          else if (lower.endsWith('.mobi') && ebookParsersMod) book = await ebookParsersMod.importMobiFile(f);
          if (book) {
            addBook(book, false);
            importedCount++;
          }
        }

        for (const bf of bundleFiles) {
          setBusyText(translate(resolvedLocale, 'drop.parsing', { p0: bf.name }));
          const bundle = parseSingleBookBundle(await bf.text());
          const textEntries: Array<[string, string]> = [];
          for (const [chId, text] of Object.entries(bundle.chapterTexts)) {
            if (text) textEntries.push([chapterTextKey(bundle.book.id, chId), text]);
          }
          if (textEntries.length > 0) {
            await saveChapterTexts(textEntries);
          }
          for (const hl of bundle.highlights) {
            upsertParagraphHighlight({
              bookId: bundle.book.id,
              chapterIndex: hl.chapterIndex,
              paragraphIndex: hl.paragraphIndex,
              text: hl.text,
              color: hl.color,
              note: hl.note,
            });
          }
          addBook(bundle.book, false);
          importedCount++;
          showToast(
            translate(resolvedLocale, 'book.importedSingleBundle', {
              title: bundle.book.title,
              notes: bundle.notes.length,
              highlights: bundle.highlights.length,
            }),
            'success'
          );
        }

        if (importedCount > 0 && bundleFiles.length === 0) {
          showToast(
            translate(resolvedLocale, 'drop.importedBookSViaDrag', { p0: importedCount }),
            'success'
          );
        }
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : translate(resolvedLocale, 'drop.failedToImportDroppedFiles'),
          'error'
        );
      } finally {
        setBusyText(null);
      }
    };

    registerPwaFileLaunchConsumer((launchedFiles) => {
      if (launchedFiles[0]) {
        showToast(
          translate(resolvedLocale, 'pwa.fileOpening', { name: launchedFiles[0].name }),
          'info'
        );
      }
      void processFiles(launchedFiles);
    });

    const onDrop = async (e: DragEvent) => {
      if (isTabSelfHandled() || !hasFiles(e)) return;
      e.preventDefault();
      dragCounterRef.current = 0;
      setIsDragging(false);
      await processFiles(Array.from(e.dataTransfer?.files ?? []));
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
  }, [activeTab, addBook, resolvedLocale, showToast]);

  if (!isDragging && !busyText) return null;

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-6 bg-black/50 backdrop-blur-sm pointer-events-none"
      aria-live="polite"
    >
      <div
        className="relative overflow-hidden w-full max-w-md rounded-3xl border-2 border-dashed p-8 text-center space-y-3"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--accent)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1"
          style={{
            background: 'linear-gradient(90deg, var(--brand-indigo-i2, var(--accent)), var(--brand-coral, #FF622E))',
          }}
        />
        <div className="relative flex justify-center pt-1">
          <div
            aria-hidden="true"
            className="absolute w-24 h-24 rounded-full blur-2xl opacity-30 -top-4"
            style={{
              background: 'radial-gradient(circle, var(--brand-indigo-i2, var(--accent)) 0%, var(--brand-coral, #FF622E) 100%)',
            }}
          />
          <div className="relative">
            {busyText ? (
              <Loader2 className="w-11 h-11 animate-spin text-[var(--accent-text)]" />
            ) : (
              <BrandLogo size={56} decorative />
            )}
          </div>
        </div>
        <h3 className="font-serif-editorial text-lg font-bold flex items-center justify-center gap-2">
          {!busyText && <FolderUp className="w-5 h-5 text-[var(--accent-text)]" />}
          <span>
            {busyText || (translate(resolvedLocale, 'drop.dropToImportIntoEchoshelf'))}
          </span>
        </h3>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {translate(resolvedLocale, 'drop.supportsMp3M4bNativeChapters')}
        </p>
      </div>
    </div>
  );
};
