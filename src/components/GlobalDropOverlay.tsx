import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { FolderUp, Loader2 } from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { BrandLogo } from './BrandLogo';
import type { Book } from '../types/book';
import { registerPwaFileLaunchConsumer } from '../utils/pwaLaunch';
import { subscribeNativeOpenFiles } from '../utils/nativeBridgeIos';
import { subscribeDesktopOpenFiles } from '../utils/desktopBridge';
import { triggerHaptic } from '../utils/haptics';
import { parseSingleBookBundle } from '../storage/singleBookBundle';

const AUDIO_EXTS = ['.mp3', '.m4b', '.m4a', '.wav', '.ogg', '.flac', '.aac', '.opus'];
const EBOOK_EXTS = ['.txt', '.md', '.markdown', '.epub', '.pdf', '.docx', '.mobi'];

export const GlobalDropOverlay: React.FC = () => {
  const { activeTab, addBook, importSingleBookBundle, showToast, t } = useEchoShelf();
  const [isDragging, setIsDragging] = useState(false);
  const [busyText, setBusyText] = useState<string | null>(null);
  const dragCounterRef = useRef(0);
  const processFilesRef = useRef<(files: File[]) => Promise<void>>(async () => {});
  const showToastRef = useRef(showToast);
  const tRef = useRef(t);
  showToastRef.current = showToast;
  tRef.current = t;

  useEffect(() => {
    const hasFiles = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const isTabSelfHandled = () =>
      activeTab === 'import' || activeTab === 'music' || activeTab === 'audiobooks';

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
      const zipAudioFiles: File[] = [];
      const ebookFiles: File[] = [];
      const bundleFiles: File[] = [];
      const opmlFiles: File[] = [];

      for (const f of files) {
        const lower = f.name.toLowerCase();
        if (lower.endsWith('.echoshelf.json')) {
          bundleFiles.push(f);
        } else if (lower.endsWith('.opml')) {
          opmlFiles.push(f);
        } else if (lower.endsWith('.zip')) {
          zipAudioFiles.push(f);
        } else if (AUDIO_EXTS.some((ext) => lower.endsWith(ext))) {
          audioFiles.push(f);
        } else if (EBOOK_EXTS.some((ext) => lower.endsWith(ext))) {
          ebookFiles.push(f);
        }
      }

      if (
        audioFiles.length === 0 &&
        zipAudioFiles.length === 0 &&
        ebookFiles.length === 0 &&
        bundleFiles.length === 0 &&
        opmlFiles.length === 0
      ) {
        showToast(t('drop.unsupportedFileTypeDropMp3'), 'warning');
        return;
      }

      try {
        let importedCount = 0;
        const needsLocalImport =
          audioFiles.length > 0 ||
          zipAudioFiles.length > 0 ||
          ebookFiles.some((f) => {
            const l = f.name.toLowerCase();
            return l.endsWith('.txt') || l.endsWith('.md') || l.endsWith('.markdown') || l.endsWith('.epub');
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
          setBusyText(t('drop.importingAudioFileS', { p0: audioFiles.length }));
          const book = await localImportMod.importLocalAudioFiles(audioFiles);
          addBook(book, ebookFiles.length === 0 && zipAudioFiles.length === 0);
          importedCount++;
        }

        for (let i = 0; i < zipAudioFiles.length; i++) {
          const zf = zipAudioFiles[i];
          setBusyText(t('drop.parsing', { p0: zf.name }));
          if (localImportMod) {
            const book = await localImportMod.importLocalAudioZip(zf);
            addBook(book, i === 0 && audioFiles.length === 0 && ebookFiles.length === 0);
            importedCount++;
          }
        }

        for (let i = 0; i < ebookFiles.length; i++) {
          const f = ebookFiles[i];
          const lower = f.name.toLowerCase();
          setBusyText(t('drop.parsing', { p0: f.name }));
          let book: Book | null = null;
          if ((lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.markdown')) && localImportMod) {
            book = await localImportMod.importTxtFile(f);
          } else if (lower.endsWith('.epub') && localImportMod) book = await localImportMod.importEpubFile(f);
          else if (lower.endsWith('.docx') && ebookParsersMod) book = await ebookParsersMod.importDocxFile(f);
          else if (lower.endsWith('.pdf') && ebookParsersMod) book = await ebookParsersMod.importPdfFile(f);
          else if (lower.endsWith('.mobi') && ebookParsersMod) book = await ebookParsersMod.importMobiFile(f);
          if (book) {
            addBook(book, false);
            importedCount++;
          }
        }

        if (opmlFiles.length > 0) {
          const [{ parseOpmlFeeds }, { fetchAndParseRssBooks }] = await Promise.all([
            import('../sources/opmlParser'),
            import('../sources/rssParser'),
          ]);
          for (const ofile of opmlFiles) {
            setBusyText(t('drop.parsing', { p0: ofile.name }));
            const feeds = parseOpmlFeeds(await ofile.text());
            for (const feed of feeds) {
              try {
                const imported = await fetchAndParseRssBooks(feed.xmlUrl);
                for (const b of imported) {
                  addBook(b, false);
                  importedCount++;
                }
              } catch {
                // Skip unreachable RSS feeds in batch OPML open-in
              }
            }
          }
        }

        for (const bf of bundleFiles) {
          setBusyText(t('drop.parsing', { p0: bf.name }));
          const bundle = parseSingleBookBundle(await bf.text());
          await importSingleBookBundle(bundle);
          importedCount++;
          showToast(
            t('book.importedSingleBundle', {
              title: bundle.book.title,
              notes: bundle.notes.length,
              highlights: bundle.highlights.length,
            }),
            'success'
          );
        }

        if (importedCount > 0 && bundleFiles.length === 0) {
          triggerHaptic('success');
          showToast(t('drop.importedBookSViaDrag', { p0: importedCount }), 'success');
        }
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : t('drop.failedToImportDroppedFiles'),
          'error'
        );
      } finally {
        setBusyText(null);
      }
    };

    processFilesRef.current = processFiles;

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
      dragCounterRef.current = 0;
      setIsDragging(false);
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [activeTab, addBook, importSingleBookBundle, showToast, t]);

  useEffect(() => {
    registerPwaFileLaunchConsumer((launchedFiles) => {
      if (launchedFiles[0]) {
        showToastRef.current(tRef.current('pwa.fileOpening', { name: launchedFiles[0].name }), 'info');
      }
      void processFilesRef.current(launchedFiles);
    });

    const unsubscribeIosOpenFile = subscribeNativeOpenFiles((file) => {
      showToastRef.current(tRef.current('pwa.fileOpening', { name: file.name }), 'info');
      void processFilesRef.current([file]);
    });

    const unsubscribeDesktopOpenFile = subscribeDesktopOpenFiles((file) => {
      showToastRef.current(tRef.current('pwa.fileOpening', { name: file.name }), 'info');
      void processFilesRef.current([file]);
    });

    return () => {
      unsubscribeIosOpenFile();
      unsubscribeDesktopOpenFile();
    };
  }, []);

  if (!isDragging && !busyText) return null;

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-6 bg-black/50 backdrop-blur-sm pointer-events-none"
      role="status"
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
          <span>{busyText || t('drop.dropToImportIntoEchoshelf')}</span>
        </h3>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {t('drop.supportsMp3M4bNativeChapters')}
        </p>
      </div>
    </div>
  );
};
