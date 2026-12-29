import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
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
  FileText,
  FolderOpen,
  FolderSearch,
  FolderUp,
  HardDrive,
  Library,
  Link2,
  Loader2,
  Search,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { importEpubFile, importTxtFile } from '../parsers/localImport';
import { importDocxFile, importMobiFile, importPdfFile } from '../parsers/ebookParsers';
import { pickAndImportDesktopFolder } from '../parsers/desktopFolderImport';
import {
  downloadOpdsAcquisitionToBook,
  fetchOpdsCatalog,
  OPDS_PUBLIC_PRESETS,
  type OpdsAcquisitionLink,
  type OpdsEntry,
  type OpdsFeed,
} from '../sources/opdsProvider';
import { isTauriDesktop } from '../utils/nativeFetch';
import { parseCustomJsonBooks, SAMPLE_CUSTOM_JSON } from '../sources/customJsonProvider';
import {
  detectAndImportBookUrl,
  loadSavedBookSources,
  removeSavedBookSource,
  type SavedBookSource,
  saveBookSource,
} from '../sources/smartBookImport';
import { QuickWebTextImportPanel } from '../components/QuickWebTextImportPanel';
import { SourceHealthBadge } from '../components/SourceHealthBadge';
import { probeSourcesBatch, type SourceHealthResult } from '../utils/sourceHealth';
import {
  ImportCapabilityMatrix,
  ImportErrorBanner,
  type ImportMode,
  ImportSourceTabs,
} from './import/ImportSourceTabs';

const SOURCE_KIND_LABELS: Record<SavedBookSource['kind'], string> = {
  opds: 'OPDS',
  rss: 'RSS',
  json: 'JSON',
};

export const ImportSourcesView: React.FC = () => {
  const { addBook, showToast, setActiveTab, t } = useEchoShelf();
  const [tab, setTab] = useState<ImportMode>('smart');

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

  useEffect(() => {
    if (opdsFeed && opdsPanelRef.current) {
      opdsPanelRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [opdsFeed]);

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
      setImportError('请先粘贴一个电子书源或网页文章链接。');
      return;
    }
    setImportError(null);
    setSmartLoading(true);
    setActiveLoadingUrl(trimmed);
    try {
      const result = await detectAndImportBookUrl(trimmed);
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
          `已打开电子书库「${result.feed.title}」（${result.feed.entries.length} 项），点击任意书籍即可导入`,
          'success'
        );
        return;
      }

      if (result.sourceType === 'rss') {
        setImportError('检测到这是播客 / 音频 RSS 源，请前往左侧「播客」板块订阅管理。');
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

      const typeLabel = result.sourceType === 'json' ? '开放 JSON 书单' : '网页文章';
      showToast(
        result.books.length === 1
          ? `已识别为${typeLabel}并导入《${result.books[0].title}》`
          : `已识别为${typeLabel}并导入 ${result.books.length} 本书籍`,
        'success'
      );
      setSmartUrl('');
      setActiveTab('shelf');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '书源识别或导入失败，请检查链接。');
    } finally {
      setSmartLoading(false);
      setActiveLoadingUrl(null);
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (!clip) {
        showToast('剪贴板为空', 'info');
        return;
      }
      setSmartUrl(clip);
      showToast('已粘贴链接，点击「一键识别导入」即可', 'info');
    } catch {
      showToast('请直接在输入框按 Ctrl/Cmd+V 粘贴', 'info');
    }
  };

  const handleCopyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      showToast(label, 'success');
    } catch {
      showToast('剪贴板写入失败，请手动复制', 'info');
    }
  };

  const handleRequestRemoveSavedSource = (src: SavedBookSource) => {
    if (confirmingRemoveSourceId === src.id) {
      if (confirmRemoveTimerRef.current !== null) {
        window.clearTimeout(confirmRemoveTimerRef.current);
        confirmRemoveTimerRef.current = null;
      }
      setConfirmingRemoveSourceId(null);
      setSavedSources(removeSavedBookSource(src.id).filter((s) => s.kind !== 'rss'));
      showToast(`已移除书源「${src.name}」`, 'info');
      return;
    }
    if (confirmRemoveTimerRef.current !== null) {
      window.clearTimeout(confirmRemoveTimerRef.current);
    }
    setConfirmingRemoveSourceId(src.id);
    showToast(`再次点击确认移除书源「${src.name}」`, 'info');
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
      await probeSourcesBatch(allUrls, (url, result) => {
        if (result.status === 'ok') okCount++;
        setSourceHealthMap((prev) => ({ ...prev, [url]: result }));
      });
      showToast(`连通性检测完成：${okCount} / ${allUrls.length} 个书源可用`, 'info');
    } finally {
      setIsProbingSources(false);
    }
  };

  const handlePasteRawSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    try {
      const books = parseCustomJsonBooks(pasteContent);
      books.forEach((b) => {
        b.copyrightStatus = 'custom-source';
        addBook(b, false);
      });
      showToast(
        books.length === 1
          ? `已导入 JSON 书籍《${books[0].title}》`
          : `已导入 ${books.length} 本 JSON 书籍`,
        'success'
      );
      setPasteContent('');
      setActiveTab('shelf');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'JSON 书单解析失败，请检查格式。');
    }
  };

  const handleFetchOpds = async (targetUrl = opdsUrl, pushHistory = false, saveToList = false) => {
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
      showToast(`已加载书库：${feed.title}（${feed.entries.length} 项）`, 'success');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'OPDS 书库加载失败');
    } finally {
      setOpdsLoading(false);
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
      setImportError(err instanceof Error ? err.message : 'OPDS 电子书下载解析失败');
    } finally {
      setOpdsDownloadingHref(null);
    }
  };

  const handleDesktopFolderScan = async () => {
    setImportError(null);
    setIsImporting(true);
    setImportProgressText('等待选择本机电子书文件夹...');
    try {
      const res = await pickAndImportDesktopFolder((msg) => setImportProgressText(msg));
      if (!res) return;
      const ebookBooks = res.books.filter(
        (b) => b.sourceKind !== 'local-audio' && b.sourceKind !== 'rss'
      );
      if (ebookBooks.length === 0) {
        setImportError('所选文件夹内未解析到可入库的电子书文件（EPUB / TXT / PDF / DOCX / MOBI）。');
        return;
      }
      ebookBooks.forEach((book) => {
        addBook(book, false);
      });
      showToast(`扫描完成：已入库 ${ebookBooks.length} 本电子书`, 'success');
      setActiveTab('shelf');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '本机文件夹扫描失败');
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
    setImportProgressText('正在识别电子书格式并本地解析...');

    try {
      const epubFiles = files.filter((f) => f.name.toLowerCase().endsWith('.epub'));
      const txtFiles = files.filter((f) => f.name.toLowerCase().endsWith('.txt'));
      const pdfFiles = files.filter((f) => f.name.toLowerCase().endsWith('.pdf'));
      const docxFiles = files.filter((f) => f.name.toLowerCase().endsWith('.docx'));
      const mobiFiles = files.filter((f) => /\.(mobi|prc)$/i.test(f.name));

      let importedCount = 0;

      for (const epub of epubFiles) {
        setImportProgressText(`正在解包 EPUB：${epub.name}...`);
        const book = await importEpubFile(epub, {
          title: epubFiles.length === 1 && customTitle ? customTitle : undefined,
          author: epubFiles.length === 1 && customAuthor ? customAuthor : undefined,
        });
        book.copyrightStatus = 'personal-local';
        addBook(book, false);
        importedCount++;
      }

      for (const txt of txtFiles) {
        setImportProgressText(`正在识别编码并分章：${txt.name}...`);
        const book = await importTxtFile(txt, {
          title: txtFiles.length === 1 && customTitle ? customTitle : undefined,
          author: txtFiles.length === 1 && customAuthor ? customAuthor : undefined,
        });
        book.copyrightStatus = 'personal-local';
        addBook(book, false);
        importedCount++;
      }

      for (const pdf of pdfFiles) {
        setImportProgressText(`正在解析 PDF：${pdf.name}...`);
        const book = await importPdfFile(
          pdf,
          {
            title: pdfFiles.length === 1 && customTitle ? customTitle : undefined,
            author: pdfFiles.length === 1 && customAuthor ? customAuthor : undefined,
          },
          (cur, total) =>
            setImportProgressText(`正在提取 PDF 文本层：${pdf.name}（第 ${cur}/${total} 页）`)
        );
        addBook(book, false);
        importedCount++;
      }

      for (const docx of docxFiles) {
        setImportProgressText(`正在解析 DOCX 文档：${docx.name}...`);
        const book = await importDocxFile(docx, {
          title: docxFiles.length === 1 && customTitle ? customTitle : undefined,
          author: docxFiles.length === 1 && customAuthor ? customAuthor : undefined,
        });
        addBook(book, false);
        importedCount++;
      }

      for (const mobi of mobiFiles) {
        setImportProgressText(`正在解压 PalmDOC/MOBI：${mobi.name}...`);
        const book = await importMobiFile(mobi, {
          title: mobiFiles.length === 1 && customTitle ? customTitle : undefined,
          author: mobiFiles.length === 1 && customAuthor ? customAuthor : undefined,
        });
        addBook(book, false);
        importedCount++;
      }

      if (importedCount === 0) {
        setImportError(
          '当前阅读板块仅支持电子书格式：EPUB、TXT、PDF、DOCX、无 DRM 的 MOBI。音频有声书请前往左侧「听书」板块导入。'
        );
      } else {
        setCustomTitle('');
        setCustomAuthor('');
        setActiveTab('shelf');
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '文件解析失败，请确认文件未损坏。');
    } finally {
      setIsImporting(false);
      setImportProgressText('');
    }
  };

  const renderOpdsCatalogPanel = () => {
    if (!opdsFeed) return null;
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
                <span>返回上级</span>
              </button>
            )}
            <Library className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
            <h3 className="font-semibold text-sm truncate">
              {opdsFeed.title}（
              {opdsFilterQuery.trim()
                ? `${filteredOpdsEntries.length} / ${opdsFeed.entries.length}`
                : opdsFeed.entries.length}{' '}
              项）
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
                  showToast(`已收藏书源「${opdsFeed.title}」`, 'success');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer hover:border-[var(--accent)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--accent-text)',
                }}
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>收藏书源</span>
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
              <span>收起</span>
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
                if (e.key === 'Escape' && opdsFilterQuery) setOpdsFilterQuery('');
              }}
              placeholder="在当前书库目录内筛选书名、作者或简介..."
              aria-label="在当前书库目录内筛选书名、作者或简介"
              className="flex-1 bg-transparent text-xs outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
            {opdsFilterQuery && (
              <button
                type="button"
                aria-label="清空筛选"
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
              <div>没有匹配「{opdsFilterQuery}」的书目，换个关键词试试</div>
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
                  <span>清空筛选条件</span>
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
                    进入目录 →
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
                    <span>导入 {acq.label}</span>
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
        onCopy={(msg) => void handleCopyText(msg, '已复制报错信息')}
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
                  <span>粘贴电子书源链接，自动识别导入</span>
                </h2>
                <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                  不知道去哪找链接？直接点下面「精选免费书库」就行，点进去选书就能读。
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handlePasteFromClipboard()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium shrink-0 cursor-pointer border hover:border-[var(--accent)] transition-colors"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>粘贴剪贴板</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>1</span>
                <span>点下方免费书库或贴链接</span>
              </span>
              <span aria-hidden="true">→</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>2</span>
                <span>在弹出的目录里点「导入」</span>
              </span>
              <span aria-hidden="true">→</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>3</span>
                <span>自动回到书架开始看书</span>
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div
                className="flex-1 flex items-center gap-2 px-4 py-2.5 rounded-2xl border transition-colors focus-within:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: duplicateSavedSource ? 'var(--brand-coral)' : 'var(--border-subtle)',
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
                  placeholder="粘贴 OPDS 电子书库、开放 JSON 书单或网页文章链接..."
                  className="flex-1 bg-transparent text-sm outline-none min-w-0"
                  style={{ color: 'var(--text-primary)' }}
                />
                {smartUrl && (
                  <button
                    type="button"
                    aria-label="清空链接"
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
                <span>{smartLoading ? '识别导入中...' : '一键识别导入'}</span>
              </button>
            </div>

            {duplicateSavedSource && (
              <div
                className="flex flex-wrap items-center gap-2 text-xs"
                style={{ color: 'var(--brand-terracotta)' }}
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>该地址已保存在「{duplicateSavedSource.name}」</span>
                <button
                  type="button"
                  disabled={smartLoading || opdsLoading}
                  onClick={() =>
                    void handleSmartImportUrl(duplicateSavedSource.url, duplicateSavedSource.name)
                  }
                  className="underline font-medium cursor-pointer disabled:opacity-60"
                  style={{ color: 'var(--accent-text)' }}
                >
                  直接打开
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
                    <span>我保存的电子书源（点一下直接打开）</span>
                  </div>
                  <button
                    type="button"
                    disabled={isProbingSources}
                    onClick={() => void handleCheckAllSources()}
                    className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-medium border cursor-pointer hover:border-[var(--accent)] disabled:opacity-60 transition-colors"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {isProbingSources ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Activity className="w-3 h-3" />
                    )}
                    <span>{isProbingSources ? '检测中...' : '检测连通性'}</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {savedSources.map((src) => {
                    const isConfirming = confirmingRemoveSourceId === src.id;
                    const tooltip = [
                      src.name,
                      `类型：${SOURCE_KIND_LABELS[src.kind]}`,
                      `地址：${src.url}`,
                      src.lastUsedAt ? `最近使用：${new Date(src.lastUsedAt).toLocaleString()}` : '',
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
                          title={`复制书源地址：${src.name}`}
                          aria-label={`复制书源地址 ${src.name}`}
                          onClick={() => void handleCopyText(src.url, `已复制书源地址：${src.name}`)}
                          className="p-1 rounded-md hover:bg-black/10 cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title={isConfirming ? `再次点击确认移除「${src.name}」` : `移除书源 ${src.name}`}
                          aria-label={isConfirming ? `确认移除书源 ${src.name}` : `移除书源 ${src.name}`}
                          onClick={() => handleRequestRemoveSavedSource(src)}
                          className="p-1 rounded-md hover:bg-black/10 cursor-pointer"
                          style={{ color: isConfirming ? 'var(--brand-coral)' : 'var(--text-muted)' }}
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
                  <span>精选公版与开放电子书库（点一下即用）</span>
                </h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  覆盖中文公版古籍、全球经典名著、精排英文与开放获取学术专著，纯书籍内容无播客干扰
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isProbingSources}
                  onClick={() => void handleCheckAllSources()}
                  className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full font-medium border cursor-pointer hover:border-[var(--accent)] disabled:opacity-60 transition-colors"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {isProbingSources ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Activity className="w-3 h-3" />
                  )}
                  <span>{isProbingSources ? '检测中...' : '检测连通性'}</span>
                </button>
                <span
                  className="text-[11px] px-2.5 py-1 rounded-full font-medium"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                >
                  {OPDS_PUBLIC_PRESETS.length} 个开放书库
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
                        title={`复制地址：${preset.name}`}
                        aria-label={`复制地址 ${preset.name}`}
                        onClick={() => void handleCopyText(preset.url, `已复制地址：${preset.name}`)}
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
                  <div className="text-[10px] font-medium mt-0.5" style={{ color: 'var(--accent-text)' }}>
                    {isCardLoading ? '正在打开书目...' : '点这里浏览书目 →'}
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
                <span className="font-semibold text-sm">
                  高级：手动粘贴开放 JSON 书单原文（离线可用）
                </span>
              </div>
              <ChevronDown className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
            </summary>

            <form onSubmit={handlePasteRawSubmit} className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  支持单本 JSON 对象、数组或 &#123;&quot;books&quot;: [...]&#125; 批量书单
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPasteContent(SAMPLE_CUSTOM_JSON);
                    showToast('已填入公版诗词 JSON 示例书单', 'info');
                  }}
                  className="text-xs font-medium cursor-pointer hover:underline"
                  style={{ color: 'var(--accent-text)' }}
                >
                  填入示例 JSON
                </button>
              </div>

              <textarea
                rows={7}
                required
                value={pasteContent}
                onChange={(e) => setPasteContent(e.target.value)}
                placeholder='{"title": "我的书单", "author": "作者", "chapters": [{"title": "第一章", "textContent": "..."}]}'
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
                <span>解析并加入书架</span>
              </button>
            </form>
          </details>
        </div>
      )}

      {/* TAB 2: Local Ebook Files */}
      {tab === 'local' && (
        <div className="space-y-5">
          {isDesktop && (
            <section
              className="rounded-3xl border p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent)',
              }}
            >
              <div className="space-y-1">
                <div
                  className="inline-flex items-center gap-1.5 text-xs font-semibold"
                  style={{ color: 'var(--accent-text)' }}
                >
                  <HardDrive className="w-3.5 h-3.5" />
                  <span>桌面端专属 · 批量扫描本地书库</span>
                </div>
                <h3 className="font-serif-editorial text-lg font-bold">
                  一键扫描本机电子书文件夹
                </h3>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  批量扫描电脑硬盘里的 EPUB / TXT / PDF / DOCX / MOBI 电子书目录，自动提取书名、作者与章节目录。
                </p>
              </div>
              <button
                type="button"
                disabled={isImporting}
                onClick={() => void handleDesktopFolderScan()}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl text-sm font-semibold text-white shrink-0 cursor-pointer hover:opacity-95 disabled:opacity-60 shadow-sm"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {isImporting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FolderSearch className="w-4 h-4" />
                )}
                <span>选择本机文件夹</span>
              </button>
            </section>
          )}

          <div className="echo-card p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-serif-editorial text-xl font-bold">本地电子书拖拽导入</h2>
                <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                  所有电子书均在本地离线解析，不上传任何个人文件。
                </p>
              </div>
              <span
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs shrink-0"
                style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
              >
                <Shield className="w-3.5 h-3.5 text-[var(--success)]" />
                <span>100% 本地解析</span>
              </span>
            </div>

            {/* Drag & Drop Zone */}
            <div
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                void processFiles(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-2xl border-2 border-dashed p-8 sm:p-10 text-center cursor-pointer transition-all hover:border-[var(--accent)]"
              style={{
                borderColor: isDragging ? 'var(--accent)' : 'var(--border-strong)',
                backgroundColor: isDragging ? 'var(--accent-soft)' : 'var(--bg-app)',
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={
                  Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
                    ? '*/*'
                    : '.txt,.epub,.pdf,.docx,.mobi,.prc'
                }
                onChange={(e) => {
                  if (e.target.files) void processFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />

              {isImporting ? (
                <div className="flex flex-col items-center gap-3">
                  <Loader2 className="w-8 h-8 animate-spin text-[var(--accent-text)]" />
                  <p className="text-sm font-medium">{importProgressText || '正在本地解析...'}</p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <div
                    className="w-14 h-14 rounded-2xl flex items-center justify-center"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                  >
                    <FolderUp className="w-7 h-7" />
                  </div>
                  <div>
                    <p className="font-semibold text-base">拖拽电子书到这里，或点击选择本地文件</p>
                    <p className="text-xs mt-1.5" style={{ color: 'var(--text-muted)' }}>
                      支持 EPUB / TXT / PDF / DOCX / 无 DRM MOBI
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Optional metadata overrides */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="自定义书名（可选，留空自动识别）"
                className="w-full px-3.5 py-2 rounded-xl border text-xs outline-none"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <input
                type="text"
                value={customAuthor}
                onChange={(e) => setCustomAuthor(e.target.value)}
                placeholder="作者（可选）"
                className="w-full px-3.5 py-2 rounded-xl border text-xs outline-none"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            {/* Quick Capabilities */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="p-3.5 rounded-2xl" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <div className="flex items-center gap-2 font-medium text-xs mb-1">
                  <FileText className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>五种主流电子书格式</span>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  支持 EPUB / TXT / PDF / DOCX / 无 DRM MOBI 智能分章与目录提取。
                </p>
              </div>
              <div className="p-3.5 rounded-2xl" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <div className="flex items-center gap-2 font-medium text-xs mb-1">
                  <Sparkles className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>沉浸阅读与 AI 伴读</span>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  导入后即可享受双页排版、高亮笔记划线与 AI 伴读总结。
                </p>
              </div>
            </div>
          </div>

          <ImportCapabilityMatrix />
        </div>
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
                <span>私有 OPDS 电子书库（Calibre-Web / Kavita / Komga）</span>
              </h2>
              <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                直连自托管 NAS / Docker 部署的电子书库，支持 Basic Auth 账号密码认证。公开 OPDS 书库直接在「一键链接」粘贴即可。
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
                  placeholder="输入私有 OPDS 目录地址（如局域网 IP:8083/opds）"
                  className="flex-1 bg-transparent text-xs font-mono outline-none min-w-0"
                  style={{ color: 'var(--text-primary)' }}
                />
                {opdsUrl && (
                  <button
                    type="button"
                    aria-label="清空 OPDS 地址"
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
                <span>连接书库</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={opdsUser}
                onChange={(e) => setOpdsUser(e.target.value)}
                placeholder="用户名（可选）"
                className="px-3 py-2 rounded-xl border text-xs outline-none"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <input
                type="password"
                value={opdsPass}
                onChange={(e) => setOpdsPass(e.target.value)}
                placeholder="密码（可选，不保存）"
                className="px-3 py-2 rounded-xl border text-xs outline-none"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          </form>

          {renderOpdsCatalogPanel()}
        </div>
      )}

      {/* TAB 4: Paste Text / Web Article */}
      {tab === 'web' && <QuickWebTextImportPanel />}
    </div>
  );
};
