import type React from 'react';
import { useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  ArrowLeft,
  BookDown,
  Bookmark,
  ChevronDown,
  ClipboardPaste,
  Code2,
  Download,
  FileAudio,
  FileText,
  FolderOpen,
  FolderSearch,
  FolderUp,
  HardDrive,
  Library,
  Link2,
  Loader2,
  Rss,
  Search,
  Server,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import {
  AUDIO_EXTENSIONS,
  importEpubFile,
  importLocalAudioFiles,
  importTxtFile,
} from '../parsers/localImport';
import {
  importDocxFile,
  importMobiFile,
  importPdfFile,
} from '../parsers/ebookParsers';
import { pickAndImportDesktopFolder } from '../parsers/desktopFolderImport';
import {
  type AbsItemSummary,
  type AbsLibraryInfo,
  fetchAudiobookshelfItems,
  importAudiobookshelfItemToBook,
  testAudiobookshelfConnection,
} from '../sources/audiobookshelfProvider';
import {
  downloadOpdsAcquisitionToBook,
  fetchOpdsCatalog,
  OPDS_PUBLIC_PRESETS,
  type OpdsAcquisitionLink,
  type OpdsEntry,
  type OpdsFeed,
} from '../sources/opdsProvider';
import { isTauriDesktop } from '../utils/nativeFetch';
import { formatDurationHuman } from '../utils/format';
import {
  parseRssXmlToBook,
  SAMPLE_RSS_XML,
} from '../sources/rssParser';
import { RSS_PUBLIC_PRESETS } from '../sources/rssPresets';
import {
  parseCustomJsonBooks,
  SAMPLE_CUSTOM_JSON,
} from '../sources/customJsonProvider';
import {
  detectAndImportBookUrl,
  loadSavedBookSources,
  removeSavedBookSource,
  type SavedBookSource,
  saveBookSource,
} from '../sources/smartBookImport';
import { QuickWebTextImportPanel } from '../components/QuickWebTextImportPanel';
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
  const { addBook, settings, updateSettings, showToast, setActiveTab, t } = useEchoShelf();
  const [tab, setTab] = useState<ImportMode>('smart');

  // Smart single-URL & saved sources state
  const [smartUrl, setSmartUrl] = useState('');
  const [smartLoading, setSmartLoading] = useState(false);
  const [savedSources, setSavedSources] = useState<SavedBookSource[]>(() =>
    loadSavedBookSources()
  );
  const [presetGroup, setPresetGroup] = useState<'rss' | 'opds'>('rss');
  const [pasteMode, setPasteMode] = useState<'rss' | 'json'>('json');
  const [pasteContent, setPasteContent] = useState('');

  // Local import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importProgressText, setImportProgressText] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customAuthor, setCustomAuthor] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  // Audiobookshelf NAS state
  const [absServerUrl, setAbsServerUrl] = useState(settings.audiobookshelfConfig?.serverUrl ?? '');
  const [absToken, setAbsToken] = useState(settings.audiobookshelfConfig?.apiToken ?? '');
  const [absLibraries, setAbsLibraries] = useState<AbsLibraryInfo[]>([]);
  const [absSelectedLibId, setAbsSelectedLibId] = useState(
    settings.audiobookshelfConfig?.libraryId ?? ''
  );
  const [absItems, setAbsItems] = useState<AbsItemSummary[]>([]);
  const [absQuery, setAbsQuery] = useState('');
  const [absLoading, setAbsLoading] = useState(false);
  const [absImportingId, setAbsImportingId] = useState<string | null>(null);

  // OPDS Catalog state (shared between Smart Link auto-detect & Private NAS OPDS)
  const [opdsUrl, setOpdsUrl] = useState('');
  const [opdsUser, setOpdsUser] = useState('');
  const [opdsPass, setOpdsPass] = useState('');
  const [opdsHistory, setOpdsHistory] = useState<string[]>([]);
  const [opdsFeed, setOpdsFeed] = useState<OpdsFeed | null>(null);
  const [opdsLoading, setOpdsLoading] = useState(false);
  const [opdsDownloadingHref, setOpdsDownloadingHref] = useState<string | null>(null);

  const isDesktop = isTauriDesktop();

  const handleSmartImportUrl = async (targetUrl = smartUrl, customName?: string) => {
    const trimmed = targetUrl.trim();
    if (!trimmed) {
      setImportError('请先粘贴一个书源或网页链接。');
      return;
    }
    setImportError(null);
    setSmartLoading(true);
    try {
      const result = await detectAndImportBookUrl(trimmed);
      if (result.kind === 'opds') {
        setOpdsHistory([]);
        setOpdsUrl(result.sourceUrl);
        setOpdsFeed(result.feed);
        setSavedSources(
          saveBookSource({
            name: customName || result.sourceName,
            url: result.sourceUrl,
            kind: 'opds',
          })
        );
        showToast(
          `已打开电子书库「${result.feed.title}」（${result.feed.entries.length} 项），点击任意书籍即可导入`,
          'success'
        );
        return;
      }

      result.books.forEach((book, idx) => {
        addBook(book, idx === 0);
      });

      if (result.sourceType === 'rss' || result.sourceType === 'json') {
        setSavedSources(
          saveBookSource({
            name: customName || result.sourceName,
            url: result.sourceUrl,
            kind: result.sourceType,
          })
        );
      }

      const typeLabel =
        result.sourceType === 'rss'
          ? '播客 / 有声书'
          : result.sourceType === 'json'
            ? 'JSON 书单'
            : '网页文章';
      showToast(
        result.books.length === 1
          ? `已识别为${typeLabel}并导入《${result.books[0].title}》`
          : `已识别为${typeLabel}并导入 ${result.books.length} 本书籍`,
        'success'
      );
      setSmartUrl('');
      setActiveTab('shelf');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '链接识别或导入失败，请检查地址。');
    } finally {
      setSmartLoading(false);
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

  const handleRemoveSavedSource = (id: string) => {
    setSavedSources(removeSavedBookSource(id));
    showToast('已移出已保存书源', 'info');
  };

  const handlePasteRawSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    try {
      if (pasteMode === 'rss') {
        const book = parseRssXmlToBook(pasteContent);
        book.copyrightStatus = 'custom-source';
        addBook(book, true);
        showToast(`已解析 RSS 并导入《${book.title}》`, 'success');
      } else {
        const books = parseCustomJsonBooks(pasteContent);
        books.forEach((b, idx) => {
          b.copyrightStatus = 'custom-source';
          addBook(b, idx === 0);
        });
        showToast(
          books.length === 1
            ? `已导入 JSON 书籍《${books[0].title}》`
            : `已导入 ${books.length} 本 JSON 书籍`,
          'success'
        );
      }
      setPasteContent('');
      setActiveTab('shelf');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '原文解析失败，请检查格式。');
    }
  };

  const handleConnectAbs = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setImportError(null);
    setAbsLoading(true);
    try {
      const { libraries, latencyMs } = await testAudiobookshelfConnection(absServerUrl, absToken);
      setAbsLibraries(libraries);
      const chosenId =
        libraries.find((l) => l.id === absSelectedLibId)?.id || libraries[0]?.id || '';
      setAbsSelectedLibId(chosenId);
      updateSettings({
        audiobookshelfConfig: {
          serverUrl: absServerUrl.trim(),
          apiToken: absToken.trim(),
          libraryId: chosenId,
        },
      });
      showToast(`已连接 Audiobookshelf（${latencyMs}ms，发现 ${libraries.length} 个媒体库）`, 'success');
      if (chosenId) {
        const items = await fetchAudiobookshelfItems(absServerUrl, absToken, chosenId, absQuery);
        setAbsItems(items);
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Audiobookshelf 连接失败');
    } finally {
      setAbsLoading(false);
    }
  };

  const handleLoadAbsLibrary = async (libId: string, q = absQuery) => {
    setAbsSelectedLibId(libId);
    setAbsLoading(true);
    setImportError(null);
    try {
      updateSettings({
        audiobookshelfConfig: {
          serverUrl: absServerUrl.trim(),
          apiToken: absToken.trim(),
          libraryId: libId,
        },
      });
      const items = await fetchAudiobookshelfItems(absServerUrl, absToken, libId, q);
      setAbsItems(items);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '加载 Audiobookshelf 书籍失败');
    } finally {
      setAbsLoading(false);
    }
  };

  const handleImportAbsItem = async (item: AbsItemSummary) => {
    setAbsImportingId(item.id);
    setImportError(null);
    try {
      const book = await importAudiobookshelfItemToBook(absServerUrl, absToken, item.id);
      addBook(book, true);
      setActiveTab('shelf');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '导入 Audiobookshelf 书籍失败');
    } finally {
      setAbsImportingId(null);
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
      setOpdsFeed(feed);
      if (saveToList) {
        setSavedSources(
          saveBookSource({
            name: feed.title,
            url: feed.feedUrl,
            kind: 'opds',
          })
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
      addBook(book, true);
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
    setImportProgressText('等待选择本机文件夹...');
    try {
      const res = await pickAndImportDesktopFolder((msg) => setImportProgressText(msg));
      if (!res) return;
      if (res.books.length === 0) {
        setImportError('所选文件夹内未解析到可入库的音频或电子书文件。');
        return;
      }
      res.books.forEach((book, idx) => {
        addBook(book, idx === 0);
      });
      showToast(`零拷贝扫描完成：已入库 ${res.books.length} 本书籍`, 'success');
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
    setImportProgressText('正在识别文件格式并本地解析...');

    try {
      const audioFiles = files.filter((f) =>
        AUDIO_EXTENSIONS.some((ext) => f.name.toLowerCase().endsWith(ext))
      );
      const epubFiles = files.filter((f) => f.name.toLowerCase().endsWith('.epub'));
      const txtFiles = files.filter((f) => f.name.toLowerCase().endsWith('.txt'));
      const pdfFiles = files.filter((f) => f.name.toLowerCase().endsWith('.pdf'));
      const docxFiles = files.filter((f) => f.name.toLowerCase().endsWith('.docx'));
      const mobiFiles = files.filter((f) => /\.(mobi|prc)$/i.test(f.name));

      let importedCount = 0;

      if (audioFiles.length > 0) {
        setImportProgressText(`正在解析 ${audioFiles.length} 个音频章节与时长...`);
        const book = await importLocalAudioFiles(audioFiles, {
          title: customTitle || undefined,
          author: customAuthor || undefined,
        });
        book.copyrightStatus = 'personal-local';
        addBook(book, importedCount === 0);
        importedCount++;
      }

      for (const epub of epubFiles) {
        setImportProgressText(`正在解包 EPUB：${epub.name}...`);
        const book = await importEpubFile(epub, {
          title: epubFiles.length === 1 && customTitle ? customTitle : undefined,
          author: epubFiles.length === 1 && customAuthor ? customAuthor : undefined,
        });
        book.copyrightStatus = 'personal-local';
        addBook(book, importedCount === 0);
        importedCount++;
      }

      for (const txt of txtFiles) {
        setImportProgressText(`正在识别编码并分章：${txt.name}...`);
        const book = await importTxtFile(txt, {
          title: txtFiles.length === 1 && customTitle ? customTitle : undefined,
          author: txtFiles.length === 1 && customAuthor ? customAuthor : undefined,
        });
        book.copyrightStatus = 'personal-local';
        addBook(book, importedCount === 0);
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
        addBook(book, importedCount === 0);
        importedCount++;
      }

      for (const docx of docxFiles) {
        setImportProgressText(`正在解析 DOCX 文档：${docx.name}...`);
        const book = await importDocxFile(docx, {
          title: docxFiles.length === 1 && customTitle ? customTitle : undefined,
          author: docxFiles.length === 1 && customAuthor ? customAuthor : undefined,
        });
        addBook(book, importedCount === 0);
        importedCount++;
      }

      for (const mobi of mobiFiles) {
        setImportProgressText(`正在解压 PalmDOC/MOBI：${mobi.name}...`);
        const book = await importMobiFile(mobi, {
          title: mobiFiles.length === 1 && customTitle ? customTitle : undefined,
          author: mobiFiles.length === 1 && customAuthor ? customAuthor : undefined,
        });
        addBook(book, importedCount === 0);
        importedCount++;
      }

      if (importedCount === 0) {
        setImportError(
          '不支持的文件格式。支持 MP3/M4B/M4A/WAV/OGG/FLAC 音频，以及 TXT、EPUB、PDF、DOCX、无 DRM 的 MOBI 电子书。'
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
        className="rounded-3xl border p-5 space-y-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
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
            <Library className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <h3 className="font-semibold text-sm truncate">
              {opdsFeed.title}（{opdsFeed.entries.length} 项）
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              setOpdsFeed(null);
              setOpdsHistory([]);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs cursor-pointer hover:opacity-80"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-3.5 h-3.5" />
            <span>收起</span>
          </button>
        </div>

        <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
          {opdsFeed.entries.map((entry) => (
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
                    style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--accent)' }}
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
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    进入目录 →
                  </button>
                )}
                {entry.acquisitions.slice(0, 3).map((acq) => (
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

      <ImportErrorBanner message={importError} />

      {/* TAB 1 (Default): Smart Single-URL & Online Book/Audiobook Sources */}
      {tab === 'smart' && (
        <div className="space-y-5">
          {/* Hero Single-URL Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSmartImportUrl(smartUrl);
            }}
            className="relative overflow-hidden rounded-3xl border p-6 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-[3px]"
              style={{
                background:
                  'linear-gradient(90deg, var(--brand-indigo-i2, var(--accent)), var(--brand-coral, #FF622E))',
              }}
            />

            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-serif-editorial text-xl font-bold flex items-center gap-2">
                  <Link2 className="w-5 h-5 text-[var(--accent)]" />
                  <span>粘贴一个链接，自动识别导入</span>
                </h2>
                <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                  不用区分协议：支持播客 / 有声书 RSS、OPDS 电子书库、开放 JSON 书单或任意网页文章，填好链接一键搞定。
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

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="url"
                required
                value={smartUrl}
                onChange={(e) => setSmartUrl(e.target.value)}
                placeholder="粘贴播客 RSS、OPDS 书库、JSON 书单或网页文章链接..."
                className="flex-1 px-4 py-3 rounded-2xl border text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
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

            {/* Saved Book Sources Strip */}
            {savedSources.length > 0 && (
              <div className="pt-1 space-y-2">
                <div
                  className="flex items-center gap-1.5 text-xs font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Bookmark className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>我保存的书源 / 订阅（点一下直接打开或更新）</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {savedSources.map((src) => (
                    <div
                      key={src.id}
                      className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1.5 rounded-xl border text-xs transition-colors hover:border-[var(--accent)]"
                      style={{
                        backgroundColor: 'var(--bg-app)',
                        borderColor: 'var(--border-subtle)',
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
                            color: 'var(--accent)',
                          }}
                        >
                          {SOURCE_KIND_LABELS[src.kind]}
                        </span>
                        <span className="font-medium max-w-[180px] truncate">{src.name}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`移除书源 ${src.name}`}
                        onClick={() => handleRemoveSavedSource(src.id)}
                        className="p-0.5 rounded-md hover:bg-black/10 cursor-pointer"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </form>

          {/* Inline OPDS Browser (opens directly when any OPDS link/preset is clicked) */}
          {renderOpdsCatalogPanel()}

          {/* Curated 1-Click Presets */}
          <section
            className="rounded-3xl border p-5 sm:p-6 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-sm">精选公版书库与中文播客（点一下即用）</h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  均为合法公版书库或公开播客源，免手动找链接
                </p>
              </div>
              <div
                className="inline-flex p-1 rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setPresetGroup('rss')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors"
                  style={
                    presetGroup === 'rss'
                      ? { backgroundColor: 'var(--accent)', color: '#fff' }
                      : { color: 'var(--text-secondary)' }
                  }
                >
                  <Rss className="w-3.5 h-3.5" />
                  <span>播客 / 有声书</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPresetGroup('opds')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors"
                  style={
                    presetGroup === 'opds'
                      ? { backgroundColor: 'var(--accent)', color: '#fff' }
                      : { color: 'var(--text-secondary)' }
                  }
                >
                  <Library className="w-3.5 h-3.5" />
                  <span>公版电子书库</span>
                </button>
              </div>
            </div>

            {presetGroup === 'rss' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {RSS_PUBLIC_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={smartLoading}
                    onClick={() => {
                      setSmartUrl(preset.url);
                      void handleSmartImportUrl(preset.url, preset.name);
                    }}
                    className="p-3.5 rounded-2xl border text-left hover:border-[var(--accent)] transition-colors cursor-pointer disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--accent)]">
                        {preset.name}
                      </span>
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {preset.category}
                      </span>
                    </div>
                    <div
                      className="text-[11px] mt-1 line-clamp-2"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {preset.description}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {OPDS_PUBLIC_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={smartLoading || opdsLoading}
                    onClick={() => {
                      setSmartUrl(preset.url);
                      void handleSmartImportUrl(preset.url, preset.name);
                    }}
                    className="p-3.5 rounded-2xl border text-left hover:border-[var(--accent)] transition-colors cursor-pointer disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="text-xs font-semibold text-[var(--accent)]">{preset.name}</div>
                    <div
                      className="text-[11px] mt-1 line-clamp-2"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {preset.description}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Collapsible Advanced Raw Paste (RSS XML / Open JSON) */}
          <details
            className="rounded-3xl border p-5 sm:p-6"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <summary className="flex items-center justify-between gap-2 cursor-pointer list-none">
              <div className="flex items-center gap-2">
                <Code2 className="w-4 h-4 text-[var(--accent)]" />
                <span className="font-semibold text-sm">
                  高级：手动粘贴 JSON 书单 / RSS XML 原文
                </span>
              </div>
              <ChevronDown className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
            </summary>

            <form onSubmit={handlePasteRawSubmit} className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPasteMode('json')}
                    className="px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                    style={
                      pasteMode === 'json'
                        ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                        : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                    }
                  >
                    开放 JSON 书单（支持单本 / 多本）
                  </button>
                  <button
                    type="button"
                    onClick={() => setPasteMode('rss')}
                    className="px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                    style={
                      pasteMode === 'rss'
                        ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                        : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                    }
                  >
                    RSS XML 原文（无 CORS 限制）
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (pasteMode === 'json') {
                      setPasteContent(SAMPLE_CUSTOM_JSON);
                      showToast('已填入公版古诗 JSON 示例', 'info');
                    } else {
                      setPasteContent(SAMPLE_RSS_XML);
                      showToast('已填入 LibriVox 公版播客 XML 示例', 'info');
                    }
                  }}
                  className="text-xs font-medium cursor-pointer hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  填入示例
                </button>
              </div>

              <textarea
                rows={7}
                required
                value={pasteContent}
                onChange={(e) => setPasteContent(e.target.value)}
                placeholder={
                  pasteMode === 'json'
                    ? '{"title": "我的书单", "chapters": [{"title": "第一章", "textContent": "..."}]}'
                    : "<rss version='2.0'>...</rss>"
                }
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

      {/* TAB 2: Local Files */}
      {tab === 'local' && (
        <div className="space-y-5">
          {/* Desktop Zero-Copy Local Folder Scanner */}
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
                  style={{ color: 'var(--accent)' }}
                >
                  <HardDrive className="w-3.5 h-3.5" />
                  <span>桌面端专属 · 零拷贝硬盘直读</span>
                </div>
                <h3 className="font-serif-editorial text-lg font-bold">
                  一键扫描本机有声书文件夹（免重复拷贝）
                </h3>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  直接绑定电脑硬盘里的音频目录（支持按子文件夹自动分专辑、拆解 M4B 内嵌章节），GB 级有声书秒入库。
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

          <div
            className="relative overflow-hidden rounded-3xl border p-6 space-y-5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-[3px]"
              style={{
                background:
                  'linear-gradient(90deg, var(--brand-indigo-i2, var(--accent)), var(--brand-coral, #FF622E))',
              }}
            />
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-serif-editorial text-xl font-bold">本地文件拖拽导入</h2>
                <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                  音频与电子书全部在本地离线解析，不上传任何个人文件。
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
                    : '.mp3,.m4b,.m4a,.wav,.ogg,.flac,.aac,.opus,.txt,.epub,.pdf,.docx,.mobi,.prc'
                }
                onChange={(e) => {
                  if (e.target.files) void processFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />

              {isImporting ? (
                <div className="flex flex-col items-center gap-3">
                  <Loader2 className="w-8 h-8 animate-spin text-[var(--accent)]" />
                  <p className="text-sm font-medium">{importProgressText || '正在本地解析...'}</p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <div
                    className="w-14 h-14 rounded-2xl flex items-center justify-center"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <FolderUp className="w-7 h-7" />
                  </div>
                  <div>
                    <p className="font-semibold text-base">拖拽文件到这里，或点击选择本地文件</p>
                    <p className="text-xs mt-1.5" style={{ color: 'var(--text-muted)' }}>
                      音频（MP3 / M4B / M4A / WAV / OGG / FLAC） · 电子书（TXT / EPUB / PDF / DOCX / MOBI）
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
                placeholder="作者 / 播讲者（可选）"
                className="w-full px-3.5 py-2 rounded-xl border text-xs outline-none"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            {/* Quick Capabilities */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="p-3.5 rounded-2xl" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <div className="flex items-center gap-2 font-medium text-xs mb-1">
                  <FileAudio className="w-4 h-4 text-[var(--accent)]" />
                  <span>多集音频自动合并</span>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  一次选中多集音频文件，自动排序并提取时长合并为专辑。
                </p>
              </div>
              <div className="p-3.5 rounded-2xl" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <div className="flex items-center gap-2 font-medium text-xs mb-1">
                  <FileText className="w-4 h-4 text-[var(--accent)]" />
                  <span>五种主流电子书格式</span>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  支持 TXT / EPUB / PDF / DOCX / 无 DRM MOBI 智能分章。
                </p>
              </div>
              <div className="p-3.5 rounded-2xl" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <div className="flex items-center gap-2 font-medium text-xs mb-1">
                  <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                  <span>导入即享 AI 听读</span>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  解析后可立即 TTS 同步朗读、送入有声书工坊或 AI 智能伴读。
                </p>
              </div>
            </div>
          </div>

          <ImportCapabilityMatrix />
        </div>
      )}

      {/* TAB 3: Self-Hosted NAS (Audiobookshelf + Private OPDS with Auth) */}
      {tab === 'abs' && (
        <div className="space-y-5">
          <form
            onSubmit={(e) => void handleConnectAbs(e)}
            className="rounded-3xl border p-6 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <div>
              <h2 className="font-serif-editorial text-xl font-bold flex items-center gap-2">
                <Server className="w-5 h-5 text-[var(--accent)]" />
                <span>连接 Audiobookshelf 有声书服务器</span>
              </h2>
              <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                直连 NAS / Docker 部署的 Audiobookshelf，读取封面、内嵌章节与音频流（Token 仅存本机）。
                {isDesktop ? ' 桌面端支持直连局域网 HTTP。' : ''}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  className="block text-xs font-medium mb-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  服务器地址
                </label>
                <input
                  type="url"
                  required
                  value={absServerUrl}
                  onChange={(e) => setAbsServerUrl(e.target.value)}
                  placeholder="输入服务器地址（如局域网 IP:13378）"
                  className="w-full px-3.5 py-2 rounded-xl border text-xs font-mono outline-none"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div>
                <label
                  className="block text-xs font-medium mb-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  API Token（ABS 设置 → 用户中复制）
                </label>
                <input
                  type="password"
                  required
                  value={absToken}
                  onChange={(e) => setAbsToken(e.target.value)}
                  placeholder="eyJhbGciOi..."
                  className="w-full px-3.5 py-2 rounded-xl border text-xs font-mono outline-none"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={absLoading}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {absLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Server className="w-4 h-4" />
                )}
                <span>连接并拉取媒体库</span>
              </button>

              {absLibraries.length > 0 && (
                <select
                  value={absSelectedLibId}
                  onChange={(e) => void handleLoadAbsLibrary(e.target.value)}
                  className="px-3 py-2 rounded-xl border text-xs font-medium outline-none"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {absLibraries.map((lib) => (
                    <option key={lib.id} value={lib.id}>
                      媒体库：{lib.name} ({lib.mediaType})
                    </option>
                  ))}
                </select>
              )}
            </div>
          </form>

          {absItems.length > 0 && (
            <section
              className="rounded-3xl border p-5 space-y-4"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="font-semibold text-sm">
                  发现 {absItems.length} 部有声书（点击导入书架）
                </h3>
                <div
                  className="flex items-center gap-2 px-3 py-1.5 rounded-xl border sm:w-64"
                  style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
                >
                  <Search className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    value={absQuery}
                    onChange={(e) => setAbsQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && absSelectedLibId) {
                        void handleLoadAbsLibrary(absSelectedLibId, absQuery);
                      }
                    }}
                    placeholder="过滤书名或作者..."
                    className="bg-transparent text-xs outline-none w-full"
                    style={{ color: 'var(--text-primary)' }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {absItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl border flex items-center gap-3"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    {item.coverUrl ? (
                      <img
                        src={item.coverUrl}
                        alt={item.title}
                        className="w-12 h-16 object-cover rounded-lg shrink-0 bg-black/10"
                      />
                    ) : (
                      <div
                        className="w-12 h-16 rounded-lg shrink-0 flex items-center justify-center"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        <FileAudio className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-sm truncate">{item.title}</div>
                      <div
                        className="text-xs truncate mt-0.5"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {item.author}
                        {item.narrator ? ` · ${item.narrator}` : ''}
                      </div>
                      <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                        {item.numChapters} 章节 · {formatDurationHuman(item.durationSec)}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={absImportingId === item.id}
                      onClick={() => void handleImportAbsItem(item)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-white shrink-0 cursor-pointer disabled:opacity-60"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      {absImportingId === item.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>导入</span>
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Private OPDS (Calibre-Web / Kavita / Komga with Basic Auth) */}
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
            }}
          >
            <div>
              <h3 className="font-serif-editorial text-lg font-bold flex items-center gap-2">
                <Library className="w-5 h-5 text-[var(--accent)]" />
                <span>私有 OPDS 电子书库（Calibre-Web / Kavita / Komga）</span>
              </h3>
              <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                如果书库需要账号密码认证，请在这里连接；公开 OPDS 书库直接在「一键链接」粘贴即可。
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                required
                value={opdsUrl}
                onChange={(e) => setOpdsUrl(e.target.value)}
                placeholder="输入私有 OPDS 目录地址（如局域网 IP:8083/opds）"
                className="flex-1 px-3.5 py-2 rounded-xl border text-xs font-mono outline-none"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="submit"
                disabled={opdsLoading}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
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
                className="px-3 py-1.5 rounded-xl border text-xs outline-none"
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
                className="px-3 py-1.5 rounded-xl border text-xs outline-none"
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
