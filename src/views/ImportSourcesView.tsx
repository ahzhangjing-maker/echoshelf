import type React from 'react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  BookDown,
  Bookmark,
  Check,
  ChevronDown,
  ClipboardPaste,
  Code2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Library,
  Link2,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import {
  downloadOpdsAcquisitionToBook,
  fetchOpdsCatalog,
  OPDS_PUBLIC_PRESETS,
  type OpdsAcquisitionLink,
  type OpdsEntry,
  type OpdsFeed,
} from '../sources/opdsProvider';
import { isTauriDesktop } from '../utils/nativeFetch';
import {
  detectAndImportBookUrl,
  loadSavedBookSources,
  removeSavedBookSource,
  type SavedBookSource,
  saveBookSource,
} from '../sources/smartBookImport';
import { SourceHealthBadge } from '../components/SourceHealthBadge';
import { copyTextToClipboard } from '../utils/exportHelper';
import type { SourceHealthResult } from '../utils/sourceHealth';
import {
  ImportErrorBanner,
  type ImportMode,
  ImportSourceTabs,
} from './import/ImportSourceTabs';

const QuickWebTextImportPanel = lazy(() =>
  import('../components/QuickWebTextImportPanel').then((m) => ({
    default: m.QuickWebTextImportPanel,
  }))
);
const LocalEbookImportPanel = lazy(() =>
  import('./import/LocalEbookImportPanel').then((m) => ({
    default: m.LocalEbookImportPanel,
  }))
);

const SOURCE_KIND_LABELS: Record<SavedBookSource['kind'], string> = {
  opds: 'OPDS',
  rss: 'RSS',
  json: 'JSON',
};

export const ImportSourcesView: React.FC = () => {
  const { addBook, importSingleBookBundle, showToast, setActiveTab, t } = useEchoShelf();
  const [tab, setTab] = useState<ImportMode>('smart');
  const [showOpdsPass, setShowOpdsPass] = useState(false);

  // Smart single-URL & saved book sources state (pure book sources only; RSS podcasts live in Podcasts pillar)
  const [smartUrl, setSmartUrl] = useState('');
  const [smartLoading, setSmartLoading] = useState(false);
  const [savedSources, setSavedSources] = useState<SavedBookSource[]>(() =>
    loadSavedBookSources().filter((s) => s.kind !== 'rss')
  );
  const [sourceHealthMap, setSourceHealthMap] = useState<Record<string, SourceHealthResult>>({});
  const [isProbingSources, setIsProbingSources] = useState(false);
  const [pasteContent, setPasteContent] = useState('');

  // Local ebook import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importProgressText, setImportProgressText] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customAuthor, setCustomAuthor] = useState('');
  const [normalizeText, setNormalizeText] = useState(true);
  const [importError, setImportError] = useState<string | null>(null);

  // OPDS Catalog state (shared between Smart Link auto-detect & Private NAS OPDS)
  const [opdsUrl, setOpdsUrl] = useState('');
  const [opdsUser, setOpdsUser] = useState('');
  const [opdsPass, setOpdsPass] = useState('');
  const [opdsHistory, setOpdsHistory] = useState<string[]>([]);
  const [opdsFeed, setOpdsFeed] = useState<OpdsFeed | null>(null);
  const [opdsLoading, setOpdsLoading] = useState(false);
  const [opdsDownloadingHref, setOpdsDownloadingHref] = useState<string | null>(null);
  const [opdsFilterQuery, setOpdsFilterQuery] = useState('');
  const [activeLoadingUrl, setActiveLoadingUrl] = useState<string | null>(null);
  const [confirmingRemoveSourceId, setConfirmingRemoveSourceId] = useState<string | null>(null);
  const confirmRemoveTimerRef = useRef<number | null>(null);
  const opdsPanelRef = useRef<HTMLElement | null>(null);
  const opdsFetchSeqRef = useRef(0);

  useEffect(() => {
    if (opdsFeed && opdsPanelRef.current) {
      opdsPanelRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [opdsFeed]);

  useEffect(() => {
    const consumePendingShare = () => {
      try {
        const raw = sessionStorage.getItem('echoshelf_pending_share_v1');
        if (!raw) return;
        sessionStorage.removeItem('echoshelf_pending_share_v1');
        const payload = JSON.parse(raw) as { url?: string; text?: string; title?: string };
        setTab('smart');
        if (payload.url) {
          setSmartUrl(payload.url);
        } else if (payload.text) {
          setPasteContent(payload.text);
        }
        if (payload.title) {
          setCustomTitle(payload.title);
        }
      } catch {
        // ignore storage errors
      }
    };
    consumePendingShare();
    window.addEventListener('echoshelf:prefill-share', consumePendingShare);
    return () => window.removeEventListener('echoshelf:prefill-share', consumePendingShare);
  }, []);

  useEffect(() => {
    return () => {
      if (confirmRemoveTimerRef.current !== null) {
        window.clearTimeout(confirmRemoveTimerRef.current);
      }
    };
  }, []);

  const isDesktop = isTauriDesktop();

  const normalizeKey = (u: string) => u.trim().replace(/\/+$/, '').toLowerCase();

  const duplicateSavedSource = useMemo(() => {
    const trimmed = smartUrl.trim();
    if (!trimmed) return null;
    const key = normalizeKey(trimmed);
    return savedSources.find((s) => normalizeKey(s.url) === key) ?? null;
  }, [smartUrl, savedSources]);

  const isCurrentOpdsSaved = useMemo(() => {
    if (!opdsFeed?.feedUrl) return false;
    const key = normalizeKey(opdsFeed.feedUrl);
    return savedSources.some((s) => normalizeKey(s.url) === key);
  }, [opdsFeed, savedSources]);

  const filteredOpdsEntries = useMemo(() => {
    if (!opdsFeed) return [];
    const q = opdsFilterQuery.trim().toLowerCase();
    if (!q) return opdsFeed.entries;
    return opdsFeed.entries.filter(
      (entry) =>
        entry.title.toLowerCase().includes(q) ||
        entry.author.toLowerCase().includes(q) ||
        (entry.summary || '').toLowerCase().includes(q)
    );
  }, [opdsFeed, opdsFilterQuery]);

  const handleSmartImportUrl = async (targetUrl = smartUrl, customName?: string) => {
    const trimmed = targetUrl.trim();
    if (!trimmed) {
      setImportError(t('import.enterUrlError'));
      return;
    }
    const reqSeq = ++opdsFetchSeqRef.current;
    setImportError(null);
    setSmartLoading(true);
    setActiveLoadingUrl(trimmed);
    try {
      const result = await detectAndImportBookUrl(trimmed);
      if (reqSeq !== opdsFetchSeqRef.current) return;
      if (result.kind === 'opds') {
        setOpdsHistory([]);
        setOpdsFilterQuery('');
        setOpdsUrl(result.sourceUrl);
        setOpdsFeed(result.feed);
        setSavedSources(
          saveBookSource({
            name: customName || result.sourceName,
            url: result.sourceUrl,
            kind: 'opds',
          }).filter((s) => s.kind !== 'rss')
        );
        showToast(
          t('import.opdsOpenedToast', {
            title: result.feed.title,
            count: result.feed.entries.length,
          }),
          'success'
        );
        return;
      }

      if (result.sourceType === 'rss') {
        setImportError(t('import.rssPodcastRedirectError'));
        return;
      }

      result.books.forEach((book) => {
        addBook(book, false);
      });

      if (result.sourceType === 'json') {
        setSavedSources(
          saveBookSource({
            name: customName || result.sourceName,
            url: result.sourceUrl,
            kind: 'json',
          }).filter((s) => s.kind !== 'rss')
        );
      }

      const typeLabel =
        result.sourceType === 'json' ? t('import.typeJsonBooklist') : t('import.typeWebArticle');
      showToast(
        result.books.length === 1
          ? t('import.importedSingleBookToast', { type: typeLabel, title: result.books[0].title })
          : t('import.importedMultiBooksToast', { type: typeLabel, count: result.books.length }),
        'success'
      );
      setSmartUrl('');
      setActiveTab('shelf');
    } catch (err) {
      if (reqSeq !== opdsFetchSeqRef.current) return;
      setImportError(err instanceof Error ? err.message : t('import.detectFailedError'));
    } finally {
      if (reqSeq === opdsFetchSeqRef.current) {
        setSmartLoading(false);
        setActiveLoadingUrl(null);
      }
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (!clip) {
        showToast(t('import.clipboardEmptyToast'), 'info');
        return;
      }
      setSmartUrl(clip);
      showToast(t('import.pastedLinkToast'), 'info');
    } catch {
      showToast(t('import.pasteManualToast'), 'info');
    }
  };

  const handleCopyText = async (value: string, label: string) => {
    const ok = await copyTextToClipboard(value);
    showToast(ok ? label : t('import.copyFailedToast'), ok ? 'success' : 'info');
  };

  const handleRequestRemoveSavedSource = (src: SavedBookSource) => {
    if (confirmingRemoveSourceId === src.id) {
      if (confirmRemoveTimerRef.current !== null) {
        window.clearTimeout(confirmRemoveTimerRef.current);
        confirmRemoveTimerRef.current = null;
      }
      setConfirmingRemoveSourceId(null);
      setSavedSources(removeSavedBookSource(src.id).filter((s) => s.kind !== 'rss'));
      showToast(t('import.removedSourceToast', { name: src.name }), 'info');
      return;
    }
    if (confirmRemoveTimerRef.current !== null) {
      window.clearTimeout(confirmRemoveTimerRef.current);
    }
    setConfirmingRemoveSourceId(src.id);
    showToast(t('import.confirmRemoveSourceToast', { name: src.name }), 'info');
    confirmRemoveTimerRef.current = window.setTimeout(() => {
      setConfirmingRemoveSourceId(null);
      confirmRemoveTimerRef.current = null;
    }, 3500);
  };

  const handleCheckAllSources = async () => {
    if (isProbingSources) return;
    const allUrls = Array.from(
      new Set([...savedSources.map((s) => s.url), ...OPDS_PUBLIC_PRESETS.map((p) => p.url)])
    );
    if (allUrls.length === 0) return;
    setIsProbingSources(true);
    setSourceHealthMap((prev) => {
      const next = { ...prev };
      for (const u of allUrls) {
        next[u] = { status: 'checking' };
      }
      return next;
    });
    let okCount = 0;
    try {
      const { probeSourcesBatch } = await import('../utils/sourceHealth');
      await probeSourcesBatch(allUrls, (url, result) => {
        if (result.status === 'ok') okCount++;
        setSourceHealthMap((prev) => ({ ...prev, [url]: result }));
      });
      showToast(t('import.probeDoneToast', { ok: okCount, total: allUrls.length }), 'info');
    } finally {
      setIsProbingSources(false);
    }
  };

  const handlePasteRawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    try {
      const { parseCustomJsonBooks } = await import('../sources/customJsonProvider');
      const books = parseCustomJsonBooks(pasteContent);
      books.forEach((b) => {
        b.copyrightStatus = 'custom-source';
        addBook(b, false);
      });
      showToast(
        books.length === 1
          ? t('import.jsonSingleImportedToast', { title: books[0].title })
          : t('import.jsonMultiImportedToast', { count: books.length }),
        'success'
      );
      setPasteContent('');
      setActiveTab('shelf');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : t('import.jsonParseFailedError'));
    }
  };

  const handleFetchOpds = async (targetUrl = opdsUrl, pushHistory = false, saveToList = false) => {
    const reqSeq = ++opdsFetchSeqRef.current;
    setOpdsLoading(true);
    setImportError(null);
    try {
      if (pushHistory && opdsFeed?.feedUrl) {
        setOpdsHistory((prev) => [...prev, opdsFeed.feedUrl]);
      }
      const feed = await fetchOpdsCatalog(
        targetUrl,
        opdsUser.trim() ? { username: opdsUser, password: opdsPass } : undefined,
        pushHistory ? opdsFeed?.feedUrl || opdsUrl : targetUrl
      );
      if (reqSeq !== opdsFetchSeqRef.current) return;
      setOpdsUrl(targetUrl);
      setOpdsFilterQuery('');
      setOpdsFeed(feed);
      if (saveToList) {
        setSavedSources(
          saveBookSource({
            name: feed.title,
            url: feed.feedUrl,
            kind: 'opds',
          }).filter((s) => s.kind !== 'rss')
        );
      }
      showToast(
        t('import.opdsLoadedToast', { title: feed.title, count: feed.entries.length }),
        'success'
      );
    } catch (err) {
      if (reqSeq !== opdsFetchSeqRef.current) return;
      setImportError(err instanceof Error ? err.message : t('import.opdsLoadFailedError'));
    } finally {
      if (reqSeq === opdsFetchSeqRef.current) {
        setOpdsLoading(false);
      }
    }
  };

  const handleDownloadOpdsBook = async (entry: OpdsEntry, link: OpdsAcquisitionLink) => {
    setOpdsDownloadingHref(link.href);
    setImportError(null);
    try {
      const book = await downloadOpdsAcquisitionToBook(
        entry,
        link,
        opdsUser.trim() ? { username: opdsUser, password: opdsPass } : undefined,
        opdsFeed?.feedUrl || opdsUrl
      );
      addBook(book, false);
      setActiveTab('shelf');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : t('import.opdsDownloadFailedError'));
    } finally {
      setOpdsDownloadingHref(null);
    }
  };

  const handleDesktopFolderScan = async () => {
    setImportError(null);
    setIsImporting(true);
    setImportProgressText(t('import.progressWaitFolder'));
    try {
      const { pickAndImportDesktopFolder } = await import('../parsers/desktopFolderImport');
      const res = await pickAndImportDesktopFolder((msg) => setImportProgressText(msg));
      if (!res) return;
      const ebookBooks = res.books.filter(
        (b) => b.sourceKind !== 'local-audio' && b.sourceKind !== 'rss'
      );
      if (ebookBooks.length === 0) {
        setImportError(t('import.folderNoEbooksError'));
        return;
      }
      ebookBooks.forEach((book) => {
        addBook(book, false);
      });
      showToast(t('import.folderScanDoneToast', { count: ebookBooks.length }), 'success');
      setActiveTab('shelf');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : t('import.folderScanFailedError'));
    } finally {
      setIsImporting(false);
      setImportProgressText('');
    }
  };

  const processFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setImportError(null);
    setIsImporting(true);
    setImportProgressText(t('import.progressDetecting'));

    try {
      const epubFiles = files.filter((f) => f.name.toLowerCase().endsWith('.epub'));
      const txtFiles = files.filter((f) => f.name.toLowerCase().endsWith('.txt'));
      const pdfFiles = files.filter((f) => f.name.toLowerCase().endsWith('.pdf'));
      const docxFiles = files.filter((f) => f.name.toLowerCase().endsWith('.docx'));
      const mobiFiles = files.filter((f) => /\.(mobi|prc)$/i.test(f.name));
      const bundleFiles = files.filter((f) => f.name.toLowerCase().endsWith('.echoshelf.json'));

      let importedCount = 0;

      if (epubFiles.length > 0 || txtFiles.length > 0) {
        const { importEpubFile, importTxtFile } = await import('../parsers/localImport');
        for (const epub of epubFiles) {
          setImportProgressText(t('import.progressUnpackEpub', { name: epub.name }));
          const book = await importEpubFile(epub, {
            title: epubFiles.length === 1 && customTitle ? customTitle : undefined,
            author: epubFiles.length === 1 && customAuthor ? customAuthor : undefined,
            normalizeText,
          });
          book.copyrightStatus = 'personal-local';
          addBook(book, false);
          importedCount++;
        }

        for (const txt of txtFiles) {
          setImportProgressText(t('import.progressParseTxt', { name: txt.name }));
          const book = await importTxtFile(txt, {
            title: txtFiles.length === 1 && customTitle ? customTitle : undefined,
            author: txtFiles.length === 1 && customAuthor ? customAuthor : undefined,
            normalizeText,
          });
          book.copyrightStatus = 'personal-local';
          addBook(book, false);
          importedCount++;
        }
      }

      if (pdfFiles.length > 0 || docxFiles.length > 0 || mobiFiles.length > 0) {
        const { importDocxFile, importMobiFile, importPdfFile } = await import(
          '../parsers/ebookParsers'
        );
        for (const pdf of pdfFiles) {
          setImportProgressText(t('import.progressParsePdf', { name: pdf.name }));
          const book = await importPdfFile(
            pdf,
            {
              title: pdfFiles.length === 1 && customTitle ? customTitle : undefined,
              author: pdfFiles.length === 1 && customAuthor ? customAuthor : undefined,
            },
            (cur, total) =>
              setImportProgressText(
                t('import.progressParsePdfPage', { name: pdf.name, cur, total })
              )
          );
          addBook(book, false);
          importedCount++;
        }

        for (const docx of docxFiles) {
          setImportProgressText(t('import.progressParseDocx', { name: docx.name }));
          const book = await importDocxFile(docx, {
            title: docxFiles.length === 1 && customTitle ? customTitle : undefined,
            author: docxFiles.length === 1 && customAuthor ? customAuthor : undefined,
          });
          addBook(book, false);
          importedCount++;
        }

        for (const mobi of mobiFiles) {
          setImportProgressText(t('import.progressParseMobi', { name: mobi.name }));
          const book = await importMobiFile(mobi, {
            title: mobiFiles.length === 1 && customTitle ? customTitle : undefined,
            author: mobiFiles.length === 1 && customAuthor ? customAuthor : undefined,
          });
          addBook(book, false);
          importedCount++;
        }
      }

      if (bundleFiles.length > 0) {
        const { parseSingleBookBundle } = await import('../storage/singleBookBundle');
        for (const bf of bundleFiles) {
          setImportProgressText(t('import.progressRestoreBundle', { name: bf.name }));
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
      }

      if (importedCount === 0) {
        setImportError(t('import.unsupportedFormatError'));
      } else {
        setCustomTitle('');
        setCustomAuthor('');
        setActiveTab('shelf');
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : t('import.fileParseFailedError'));
    } finally {
      setIsImporting(false);
      setImportProgressText('');
    }
  };

  const renderOpdsCatalogPanel = () => {
    if (!opdsFeed) return null;
    const opdsCountText = opdsFilterQuery.trim()
      ? `${filteredOpdsEntries.length} / ${opdsFeed.entries.length}`
      : String(opdsFeed.entries.length);
    return (
      <section
        ref={opdsPanelRef}
        className="rounded-3xl border p-5 space-y-4 scroll-mt-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {opdsHistory.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const prevUrl = opdsHistory[opdsHistory.length - 1];
                  setOpdsHistory((h) => h.slice(0, -1));
                  void handleFetchOpds(prevUrl, false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{t('import.opdsBackParent')}</span>
              </button>
            )}
            <Library className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
            <h3 className="font-semibold text-sm truncate">
              {t('import.opdsTitleCount', { title: opdsFeed.title, count: opdsCountText })}
            </h3>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {opdsFeed.feedUrl && !isCurrentOpdsSaved && (
              <button
                type="button"
                onClick={() => {
                  setSavedSources(
                    saveBookSource({
                      name: opdsFeed.title,
                      url: opdsFeed.feedUrl,
                      kind: 'opds',
                    }).filter((s) => s.kind !== 'rss')
                  );
                  showToast(t('import.savedSourceToast', { title: opdsFeed.title }), 'success');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer hover:border-[var(--accent)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--accent-text)',
                }}
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>{t('import.saveSourceBtn')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setOpdsFeed(null);
                setOpdsHistory([]);
                setOpdsFilterQuery('');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs cursor-pointer hover:opacity-80"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="w-3.5 h-3.5" />
              <span>{t('import.collapseBtn')}</span>
            </button>
          </div>
        </div>

        {opdsFeed.entries.length > 5 && (
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-xl border transition-colors focus-within:border-[var(--accent)]"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={opdsFilterQuery}
              onChange={(e) => setOpdsFilterQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && opdsFilterQuery) {
                  e.stopPropagation();
                  setOpdsFilterQuery('');
                }
              }}
              placeholder={t('import.opdsFilterPlaceholder')}
              aria-label={t('import.opdsFilterAria')}
              className="flex-1 bg-transparent text-xs outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
            {opdsFilterQuery && (
              <button
                type="button"
                aria-label={t('import.clearFilterAria')}
                onClick={() => setOpdsFilterQuery('')}
                className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
          {filteredOpdsEntries.length === 0 && (
            <div
              className="rounded-2xl border border-dashed py-8 text-center text-xs space-y-2.5"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              <div>{t('import.opdsFilterEmpty', { query: opdsFilterQuery })}</div>
              {opdsFilterQuery && (
                <button
                  type="button"
                  onClick={() => setOpdsFilterQuery('')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--accent-text)',
                  }}
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t('import.clearFilterBtn')}</span>
                </button>
              )}
            </div>
          )}
          {filteredOpdsEntries.map((entry) => (
            <div
              key={entry.id}
              className="p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {entry.coverUrl ? (
                  <img
                    src={entry.coverUrl}
                    alt={entry.title}
                    className="w-10 h-14 object-cover rounded-lg shrink-0"
                  />
                ) : (
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--accent-text)' }}
                  >
                    {entry.navigationHref ? (
                      <FolderOpen className="w-5 h-5" />
                    ) : (
                      <BookDown className="w-5 h-5" />
                    )}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-sm truncate">{entry.title}</div>
                  <div className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                    {entry.author}
                  </div>
                  {entry.summary && (
                    <div
                      className="text-[11px] line-clamp-1 mt-0.5"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {entry.summary}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {entry.navigationHref && (
                  <button
                    type="button"
                    disabled={opdsLoading}
                    onClick={() => void handleFetchOpds(entry.navigationHref!, true)}
                    className="px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-60"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                  >
                    {t('import.opdsEnterFolder')}
                  </button>
                )}
                {entry.acquisitions
                  .filter((acq) => acq.label !== 'AUDIO')
                  .slice(0, 3)
                  .map((acq) => (
                    <button
                      key={acq.href}
                      type="button"
                      disabled={opdsDownloadingHref === acq.href}
                      onClick={() => void handleDownloadOpdsBook(entry, acq)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      {opdsDownloadingHref === acq.href ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Download className="w-3 h-3" />
                      )}
                      <span>{t('import.opdsImportFormat', { label: acq.label })}</span>
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  };

  return (
    <div className="echo-page max-w-5xl">
      {/* Streamlined 4-Tab Bar */}
      <ImportSourceTabs
        tab={tab}
        onSelect={(next) => {
          setTab(next);
          setImportError(null);
        }}
        t={t}
      />

      <ImportErrorBanner
        message={importError}
        onDismiss={() => setImportError(null)}
        onCopy={(msg) => void handleCopyText(msg, t('import.copiedErrorToast'))}
        t={t}
      />

      {/* TAB 1 (Default): Smart Single-URL & Online Ebook Sources (Book-only) */}
      {tab === 'smart' && (
        <div className="space-y-5">
          {/* Hero Single-URL Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSmartImportUrl(smartUrl);
            }}
            className="echo-card p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-serif-editorial text-xl font-bold flex items-center gap-2">
                  <Link2 className="w-5 h-5 text-[var(--accent-text)]" />
                  <span>{t('import.smartHeroTitle')}</span>
                </h2>
                <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                  {t('import.smartHeroDesc')}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isProbingSources}
                  onClick={() => void handleCheckAllSources()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer border hover:border-[var(--accent)] disabled:opacity-60 transition-colors"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {isProbingSources ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Activity className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isProbingSources
                      ? t('import.checkingSources')
                      : t('import.checkConnectivity')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handlePasteFromClipboard()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer border hover:border-[var(--accent)] transition-colors"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>{t('import.pasteClipboardBtn')}</span>
                </button>
              </div>
            </div>

            {savedSources.length === 0 && (
            <div
              className="flex flex-wrap items-center gap-2 text-[11px]"
              style={{ color: 'var(--text-muted)' }}
            >
              <span
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full"
                style={{ backgroundColor: 'var(--bg-elevated)' }}
              >
                <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>
                  1
                </span>
                <span>{t('import.step1Hint')}</span>
              </span>
              <span aria-hidden="true">→</span>
              <span
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full"
                style={{ backgroundColor: 'var(--bg-elevated)' }}
              >
                <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>
                  2
                </span>
                <span>{t('import.step2Hint')}</span>
              </span>
              <span aria-hidden="true">→</span>
              <span
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full"
                style={{ backgroundColor: 'var(--bg-elevated)' }}
              >
                <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>
                  3
                </span>
                <span>{t('import.step3Hint')}</span>
              </span>
            </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div
                className="flex-1 flex items-center gap-2 px-4 py-2.5 rounded-2xl border transition-colors focus-within:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: duplicateSavedSource
                    ? 'var(--brand-coral)'
                    : 'var(--border-subtle)',
                }}
              >
                <input
                  type="text"
                  inputMode="url"
                  value={smartUrl}
                  onChange={(e) => {
                    setSmartUrl(e.target.value);
                    if (importError) setImportError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && smartUrl) {
                      e.stopPropagation();
                      setSmartUrl('');
                    }
                  }}
                  placeholder={t('import.smartUrlPlaceholder')}
                  aria-label={t('import.smartUrlAria')}
                  className="flex-1 bg-transparent text-sm outline-none min-w-0"
                  style={{ color: 'var(--text-primary)' }}
                />
                {smartUrl && (
                  <button
                    type="button"
                    aria-label={t('import.clearUrlAria')}
                    onClick={() => setSmartUrl('')}
                    className="p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={smartLoading}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl text-sm font-semibold text-white shrink-0 cursor-pointer hover:opacity-95 disabled:opacity-60 shadow-sm"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {smartLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>
                  {smartLoading ? t('import.smartImportingBtn') : t('import.smartImportBtn')}
                </span>
              </button>
            </div>

            {duplicateSavedSource && (
              <div
                className="flex flex-wrap items-center gap-2 text-xs"
                style={{ color: 'var(--brand-terracotta)' }}
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {t('import.duplicateSourceNotice', { name: duplicateSavedSource.name })}
                </span>
                <button
                  type="button"
                  disabled={smartLoading || opdsLoading}
                  onClick={() =>
                    void handleSmartImportUrl(duplicateSavedSource.url, duplicateSavedSource.name)
                  }
                  className="underline font-medium cursor-pointer disabled:opacity-60"
                  style={{ color: 'var(--accent-text)' }}
                >
                  {t('import.openDirectlyBtn')}
                </button>
              </div>
            )}

            {/* Saved Book Sources Strip */}
            {savedSources.length > 0 && (
              <div className="pt-1 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    className="flex items-center gap-1.5 text-xs font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Bookmark className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                    <span>{t('import.savedSourcesHeading')}</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {savedSources.map((src) => {
                    const isConfirming = confirmingRemoveSourceId === src.id;
                    const lastUsedText = src.lastUsedAt
                      ? new Date(src.lastUsedAt).toLocaleString()
                      : '';
                    const tooltip = [
                      src.name,
                      t('import.tooltipType', { kind: SOURCE_KIND_LABELS[src.kind] }),
                      t('import.tooltipUrl', { url: src.url }),
                      lastUsedText ? t('import.tooltipLastUsed', { time: lastUsedText }) : '',
                    ]
                      .filter(Boolean)
                      .join('\n');
                    return (
                      <div
                        key={src.id}
                        title={tooltip}
                        className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1.5 rounded-xl border text-xs transition-colors hover:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-app)',
                          borderColor: isConfirming
                            ? 'var(--brand-coral)'
                            : 'var(--border-subtle)',
                        }}
                      >
                        <button
                          type="button"
                          disabled={smartLoading || opdsLoading}
                          onClick={() => {
                            setSmartUrl(src.url);
                            void handleSmartImportUrl(src.url, src.name);
                          }}
                          className="inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                            style={{
                              backgroundColor: 'var(--accent-soft)',
                              color: 'var(--accent-text)',
                            }}
                          >
                            {SOURCE_KIND_LABELS[src.kind]}
                          </span>
                          <span className="font-medium max-w-[180px] truncate">{src.name}</span>
                          <SourceHealthBadge health={sourceHealthMap[src.url]} compact />
                        </button>
                        <button
                          type="button"
                          title={t('import.copySourceUrlTitle', { name: src.name })}
                          aria-label={t('import.copySourceUrlAria', { name: src.name })}
                          onClick={() =>
                            void handleCopyText(
                              src.url,
                              t('import.copiedSourceUrlToast', { name: src.name })
                            )
                          }
                          className="p-1 rounded-md hover:bg-black/10 cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title={
                            isConfirming
                              ? t('import.removeSourceConfirmTitle', { name: src.name })
                              : t('import.removeSourceTitle', { name: src.name })
                          }
                          aria-label={
                            isConfirming
                              ? t('import.removeSourceConfirmAria', { name: src.name })
                              : t('import.removeSourceAria', { name: src.name })
                          }
                          onClick={() => handleRequestRemoveSavedSource(src)}
                          className="p-1 rounded-md hover:bg-black/10 cursor-pointer"
                          style={{
                            color: isConfirming ? 'var(--brand-coral)' : 'var(--text-muted)',
                          }}
                        >
                          {isConfirming ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </form>

          {/* Inline OPDS Browser (opens directly when any OPDS link/preset is clicked) */}
          {renderOpdsCatalogPanel()}

          {/* Comprehensive Public Ebook Catalog Presets (Books Only) */}
          <section
            className="rounded-3xl border p-5 sm:p-6 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-sm flex items-center gap-1.5">
                  <Library className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>{t('import.presetsTitle')}</span>
                </h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {t('import.presetsDesc')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className="text-[11px] px-2.5 py-1 rounded-full font-medium"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                >
                  {t('import.presetsCountBadge', { count: OPDS_PUBLIC_PRESETS.length })}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {OPDS_PUBLIC_PRESETS.map((preset) => {
                const isCardLoading = activeLoadingUrl === preset.url;
                return (
                  <div
                    key={preset.id}
                    title={`${preset.name}\n${preset.url}`}
                    className="p-3.5 rounded-2xl border text-left hover:border-[var(--accent)] transition-colors flex flex-col gap-1"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: isCardLoading ? 'var(--accent)' : 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={smartLoading || opdsLoading}
                        onClick={() => {
                          setSmartUrl(preset.url);
                          void handleSmartImportUrl(preset.url, preset.name);
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)] text-left truncate cursor-pointer disabled:opacity-60 flex-1"
                      >
                        {isCardLoading && <Loader2 className="w-3 h-3 animate-spin shrink-0" />}
                        <span className="truncate">{preset.name}</span>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <SourceHealthBadge health={sourceHealthMap[preset.url]} compact />
                        {preset.category && (
                          <span
                            className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
                            style={{
                              backgroundColor: 'var(--bg-elevated)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {preset.category}
                          </span>
                        )}
                        <button
                          type="button"
                          title={t('import.copyPresetUrlTitle', { name: preset.name })}
                          aria-label={t('import.copyPresetUrlAria', { name: preset.name })}
                          onClick={() =>
                            void handleCopyText(
                              preset.url,
                              t('import.copiedPresetUrlToast', { name: preset.name })
                            )
                          }
                          className="p-1 rounded-md hover:bg-black/10 cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={smartLoading || opdsLoading}
                      onClick={() => {
                        setSmartUrl(preset.url);
                        void handleSmartImportUrl(preset.url, preset.name);
                      }}
                      className="text-[11px] text-left line-clamp-2 cursor-pointer disabled:opacity-60"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {preset.description}
                    </button>
                    <div
                      className="text-[10px] font-medium mt-0.5"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      {isCardLoading ? t('import.openingCatalog') : t('import.browseCatalogCta')}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Collapsible Advanced Raw Paste (Open JSON Booklist) */}
          <details
            className="rounded-3xl border p-5 sm:p-6"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <summary className="flex items-center justify-between gap-2 cursor-pointer list-none">
              <div className="flex items-center gap-2">
                <Code2 className="w-4 h-4 text-[var(--accent-text)]" />
                <span className="font-semibold text-sm">{t('import.rawJsonSummary')}</span>
              </div>
              <ChevronDown className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
            </summary>

            <form onSubmit={(e) => void handlePasteRawSubmit(e)} className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {t('import.rawJsonHint')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void import('../sources/customJsonProvider').then(
                      ({ SAMPLE_CUSTOM_JSON }) => {
                        setPasteContent(SAMPLE_CUSTOM_JSON);
                        showToast(t('import.sampleJsonLoadedToast'), 'info');
                      }
                    );
                  }}
                  className="text-xs font-medium cursor-pointer hover:underline"
                  style={{ color: 'var(--accent-text)' }}
                >
                  {t('import.fillSampleJsonBtn')}
                </button>
              </div>

              <textarea
                rows={7}
                required
                value={pasteContent}
                onChange={(e) => setPasteContent(e.target.value)}
                placeholder={t('import.rawJsonPlaceholder')}
                aria-label={t('import.rawJsonAria')}
                className="w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono outline-none"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />

              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Sparkles className="w-4 h-4" />
                <span>{t('import.parseAndAddBtn')}</span>
              </button>
            </form>
          </details>
        </div>
      )}

      {/* TAB 2: Local Ebook Files */}
      {tab === 'local' && (
        <Suspense fallback={null}>
          <LocalEbookImportPanel
            isDesktop={isDesktop}
            isImporting={isImporting}
            isDragging={isDragging}
            importProgressText={importProgressText}
            customTitle={customTitle}
            customAuthor={customAuthor}
            normalizeText={normalizeText}
            fileInputRef={fileInputRef}
            onDesktopFolderScan={() => void handleDesktopFolderScan()}
            onSetDragging={setIsDragging}
            onProcessFiles={(files) => void processFiles(files)}
            onChangeCustomTitle={setCustomTitle}
            onChangeCustomAuthor={setCustomAuthor}
            onChangeNormalizeText={setNormalizeText}
          />
        </Suspense>
      )}

      {/* TAB 3: Self-Hosted Private OPDS Ebook Library */}
      {tab === 'abs' && (
        <div className="space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setOpdsHistory([]);
              void handleFetchOpds(opdsUrl, false, true);
            }}
            className="rounded-3xl border p-6 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <div>
              <h2 className="font-serif-editorial text-xl font-bold flex items-center gap-2">
                <Library className="w-5 h-5 text-[var(--accent-text)]" />
                <span>{t('import.privateOpdsTitle')}</span>
              </h2>
              <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                {t('import.privateOpdsDesc')}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div
                className="flex-1 flex items-center gap-2 px-3.5 py-2 rounded-xl border transition-colors focus-within:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <input
                  type="text"
                  inputMode="url"
                  required
                  value={opdsUrl}
                  onChange={(e) => setOpdsUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && opdsUrl) {
                      e.stopPropagation();
                      setOpdsUrl('');
                    }
                  }}
                  placeholder={t('import.privateOpdsUrlPlaceholder')}
                  aria-label={t('import.privateOpdsUrlAria')}
                  className="flex-1 bg-transparent text-xs font-mono outline-none min-w-0"
                  style={{ color: 'var(--text-primary)' }}
                />
                {opdsUrl && (
                  <button
                    type="button"
                    aria-label={t('import.clearOpdsUrlAria')}
                    onClick={() => setOpdsUrl('')}
                    className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={opdsLoading}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {opdsLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Library className="w-4 h-4" />
                )}
                <span>{t('import.connectOpdsBtn')}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={opdsUser}
                onChange={(e) => setOpdsUser(e.target.value)}
                placeholder={t('import.opdsUserPlaceholder')}
                aria-label={t('import.opdsUserAria')}
                className="px-3 py-2 rounded-xl border text-xs outline-none"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <div
                className="flex items-center gap-1.5 px-3 py-1 rounded-xl border focus-within:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <input
                  type={showOpdsPass ? 'text' : 'password'}
                  value={opdsPass}
                  onChange={(e) => setOpdsPass(e.target.value)}
                  placeholder={t('import.opdsPassPlaceholder')}
                  aria-label={t('import.opdsPassAria')}
                  className="flex-1 bg-transparent text-xs outline-none min-w-0 py-1"
                  style={{ color: 'var(--text-primary)' }}
                />
                <button
                  type="button"
                  onClick={() => setShowOpdsPass((v) => !v)}
                  aria-label={t('music.togglePasswordVisibility')}
                  className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {showOpdsPass ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </form>

          {renderOpdsCatalogPanel()}
        </div>
      )}

      {/* TAB 4: Paste Text / Web Article */}
      {tab === 'web' && (
        <Suspense fallback={null}>
          <QuickWebTextImportPanel />
        </Suspense>
      )}
    </div>
  );
};
