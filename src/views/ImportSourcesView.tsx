import React, { useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  ArrowLeft,
  Blocks,
  BookDown,
  CheckCircle2,
  Code2,
  Download,
  FileAudio,
  FileText,
  FolderOpen,
  FolderSearch,
  FolderUp,
  Globe,
  HardDrive,
  Info,
  Library,
  Loader2,
  Rss,
  Search,
  Server,
  Shield,
  Sparkles,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import {
  AUDIO_EXTENSIONS,
  importEpubFile,
  importLocalAudioFiles,
  importTxtFile,
} from '../parsers/localImport';
import {
  EBOOK_FORMAT_MATRIX,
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
  fetchAndParseRssUrl,
  parseRssXmlToBook,
  SAMPLE_RSS_XML,
} from '../sources/rssParser';
import {
  parseCustomJsonBook,
  SAMPLE_CUSTOM_JSON,
} from '../sources/customJsonProvider';
import { sourceRegistry } from '../sources/registry';
import { QuickWebTextImportPanel } from '../components/QuickWebTextImportPanel';

type ImportMode = 'local' | 'web' | 'abs' | 'opds' | 'rss' | 'plugins';

export const ImportSourcesView: React.FC = () => {
  const { addBook, settings, updateSettings, showToast, setActiveTab, t } = useEchoShelf();
  const [tab, setTab] = useState<ImportMode>('local');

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

  // OPDS Catalog state
  const [opdsUrl, setOpdsUrl] = useState(OPDS_PUBLIC_PRESETS[0].url);
  const [opdsUser, setOpdsUser] = useState('');
  const [opdsPass, setOpdsPass] = useState('');
  const [opdsHistory, setOpdsHistory] = useState<string[]>([]);
  const [opdsFeed, setOpdsFeed] = useState<OpdsFeed | null>(null);
  const [opdsLoading, setOpdsLoading] = useState(false);
  const [opdsDownloadingHref, setOpdsDownloadingHref] = useState<string | null>(null);

  // RSS state
  const [rssInputMode, setRssInputMode] = useState<'url' | 'xml'>('url');
  const [rssUrl, setRssUrl] = useState('');
  const [rssXml, setRssXml] = useState('');

  // Custom JSON feed state
  const [customJson, setCustomJson] = useState('');

  const registeredProviders = sourceRegistry.getAll();
  const isDesktop = isTauriDesktop();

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

  const handleFetchOpds = async (targetUrl = opdsUrl, pushHistory = false) => {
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
      showToast(`已加载 OPDS 目录：${feed.title}（${feed.entries.length} 项）`, 'success');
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
      res.books.forEach((book, idx) => addBook(book, idx === 0));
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
      const mobiFiles = files.filter((f) =>
        /\.(mobi|prc)$/i.test(f.name)
      );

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

  const handleRssImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    setIsImporting(true);
    try {
      const book =
        rssInputMode === 'url'
          ? await fetchAndParseRssUrl(rssUrl)
          : parseRssXmlToBook(rssXml);
      book.copyrightStatus = 'custom-source';
      addBook(book, true);
      setRssUrl('');
      setRssXml('');
      setActiveTab('shelf');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'RSS 导入失败');
    } finally {
      setIsImporting(false);
    }
  };

  const handleCustomJsonImport = (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    try {
      const book = parseCustomJsonBook(customJson);
      book.copyrightStatus = 'custom-source';
      addBook(book, true);
      setCustomJson('');
      setActiveTab('shelf');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'JSON 书源解析失败');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Section Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setTab('local');
            setImportError(null);
          }}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer transition-colors"
          style={
            tab === 'local'
              ? { backgroundColor: 'var(--accent)', color: '#fff' }
              : { backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }
          }
        >
          <FolderUp className="w-4 h-4" />
          <span>{t('import.tabLocal')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab('web');
            setImportError(null);
          }}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer transition-colors"
          style={
            tab === 'web'
              ? { backgroundColor: 'var(--accent)', color: '#fff' }
              : { backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }
          }
        >
          <Globe className="w-4 h-4" />
          <span>{t('import.tabWeb')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab('abs');
            setImportError(null);
          }}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer transition-colors"
          style={
            tab === 'abs'
              ? { backgroundColor: 'var(--accent)', color: '#fff' }
              : { backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }
          }
        >
          <Server className="w-4 h-4" />
          <span>{t('import.tabAbs')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab('opds');
            setImportError(null);
          }}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer transition-colors"
          style={
            tab === 'opds'
              ? { backgroundColor: 'var(--accent)', color: '#fff' }
              : { backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }
          }
        >
          <Library className="w-4 h-4" />
          <span>{t('import.tabOpds')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab('rss');
            setImportError(null);
          }}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer transition-colors"
          style={
            tab === 'rss'
              ? { backgroundColor: 'var(--accent)', color: '#fff' }
              : { backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }
          }
        >
          <Rss className="w-4 h-4" />
          <span>{t('import.tabRss')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab('plugins');
            setImportError(null);
          }}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer transition-colors"
          style={
            tab === 'plugins'
              ? { backgroundColor: 'var(--accent)', color: '#fff' }
              : { backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }
          }
        >
          <Blocks className="w-4 h-4" />
          <span>{t('import.tabJson')}</span>
        </button>
      </div>

      {importError && (
        <div
          role="alert"
          className="p-4 rounded-2xl border text-sm"
          style={{
            backgroundColor: 'rgba(200, 90, 50, 0.1)',
            borderColor: 'rgba(200, 90, 50, 0.35)',
          }}
        >
          {importError}
        </div>
      )}

      {/* TAB 1b: Web Article URL & Quick Text */}
      {tab === 'web' && <QuickWebTextImportPanel />}

      {/* TAB 1: Local Files */}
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
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                  <HardDrive className="w-3.5 h-3.5" />
                  <span>桌面端专属 · 零拷贝硬盘直读</span>
                </div>
                <h3 className="font-serif-editorial text-lg font-bold">
                  一键扫描本机有声书文件夹（免重复拷贝）
                </h3>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  直接绑定电脑硬盘里的音频目录（支持自动按子文件夹分专辑、自动拆解单文件 M4B 原生内嵌章节），GB 级有声书零复制秒入库，不额外占双份磁盘空间。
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
            className="rounded-3xl border p-6 space-y-5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-serif-editorial text-xl font-bold">纯本地离线导入</h2>
                <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                  所有文件均在你的本机浏览器 / 客户端内离线解析并保存至本地 IndexedDB，绝不上传任何个人书籍。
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

            {/* Optional metadata overrides */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  自定义书名（可选，留空自动识别）
                </label>
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="例如：人类简史（有声版）"
                  className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  作者 / 播讲者（可选）
                </label>
                <input
                  type="text"
                  value={customAuthor}
                  onChange={(e) => setCustomAuthor(e.target.value)}
                  placeholder="例如：尤瓦尔·赫拉利"
                  className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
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
              className="rounded-2xl border-2 border-dashed p-8 sm:p-10 text-center cursor-pointer transition-all"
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

            {/* Quick Capabilities */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="p-3.5 rounded-2xl" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <div className="flex items-center gap-2 font-medium text-xs mb-1">
                  <FileAudio className="w-4 h-4 text-[var(--accent)]" />
                  <span>多集音频自动合并</span>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  一次选中多集音频文件，自动自然排序并提取时长合并为专辑。
                </p>
              </div>
              <div className="p-3.5 rounded-2xl" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <div className="flex items-center gap-2 font-medium text-xs mb-1">
                  <FileText className="w-4 h-4 text-[var(--accent)]" />
                  <span>五种主流电子书格式</span>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  支持 TXT / EPUB / PDF / DOCX / 无 DRM MOBI 智能分章与文本清洗。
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

          {/* Transparent Format Capability Matrix */}
          <section
            className="rounded-3xl border p-5 sm:p-6 space-y-3"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center gap-2">
              <Info className="w-4 h-4 text-[var(--accent)]" />
              <h3 className="font-semibold text-sm">电子书格式实际解析能力与支持边界说明</h3>
            </div>
            <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {EBOOK_FORMAT_MATRIX.map((row) => (
                <div
                  key={row.ext}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-1.5 text-xs"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div className="flex items-center gap-2 shrink-0 sm:w-52">
                    <span className="font-bold font-mono">{row.ext}</span>
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0"
                      style={
                        row.level === 'full'
                          ? { backgroundColor: 'rgba(47,125,87,0.14)', color: 'var(--success)' }
                          : { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                      }
                    >
                      {row.level === 'full' && <CheckCircle2 className="w-2.5 h-2.5" />}
                      {row.level === 'full' ? '完整支持' : '基础支持'}
                    </span>
                  </div>
                  <div className="flex-1 space-y-0.5">
                    <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      {row.label}
                    </div>
                    <div style={{ color: 'var(--text-muted)' }}>{row.details}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB: Audiobookshelf Self-Hosted NAS Client */}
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
                <span>直连自托管 Audiobookshelf 有声书服务器</span>
              </h2>
              <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                连接家中 NAS / Docker 部署的 Audiobookshelf，自动读取封面、内嵌章节时间轴与多轨音频流（Token 仅留存本机，导出备份时自动清除）。
                {isDesktop ? ' 桌面端已自动走 Rust 无 CORS 通道，支持直连局域网 HTTP。' : ''}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  服务器地址 (Server URL)
                </label>
                <input
                  type="url"
                  required
                  value={absServerUrl}
                  onChange={(e) => setAbsServerUrl(e.target.value)}
                  placeholder="http://192.168.1.10:13378 或 https://abs.yourdomain.com"
                  className="w-full px-3.5 py-2 rounded-xl border text-xs font-mono outline-none"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  API Token（ABS 网页端 → 设置 → 用户中复制）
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
                {absLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Server className="w-4 h-4" />}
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
                  发现 {absItems.length} 部有声书（点击立即导入书架收听）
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
                      <div className="text-xs truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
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
        </div>
      )}

      {/* TAB: OPDS 1.2 / 2.0 Catalog Browser */}
      {tab === 'opds' && (
        <div className="space-y-5">
          <section
            className="rounded-3xl border p-6 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <div>
              <h2 className="font-serif-editorial text-xl font-bold flex items-center gap-2">
                <Library className="w-5 h-5 text-[var(--accent)]" />
                <span>OPDS 1.2 / 2.0 电子书库浏览与一键下载</span>
              </h2>
              <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                兼容自托管 Calibre-Web、Kavita、Komga 及 Standard Ebooks / 古登堡计划等标准 OPDS 目录，下载 EPUB / PDF / TXT / MOBI 直接入库朗读。
              </p>
            </div>

            {/* Public OPDS Presets */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {OPDS_PUBLIC_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setOpdsHistory([]);
                    void handleFetchOpds(preset.url, false);
                  }}
                  className="p-3 rounded-2xl border text-left hover:border-[var(--accent)] transition-colors cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
                >
                  <div className="text-xs font-semibold text-[var(--accent)]">{preset.name}</div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {preset.description}
                  </div>
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setOpdsHistory([]);
                void handleFetchOpds(opdsUrl, false);
              }}
              className="space-y-3"
            >
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  required
                  value={opdsUrl}
                  onChange={(e) => setOpdsUrl(e.target.value)}
                  placeholder="https://standardebooks.org/feeds/opds 或 http://nas:8083/opds"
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
                  {opdsLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Library className="w-4 h-4" />}
                  <span>加载 OPDS 目录</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={opdsUser}
                  onChange={(e) => setOpdsUser(e.target.value)}
                  placeholder="Basic Auth 用户名（公开目录留空，Calibre-Web 私有库可填）"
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
                  placeholder="Basic Auth 密码（可选，不保存）"
                  className="px-3 py-1.5 rounded-xl border text-xs outline-none"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </form>
          </section>

          {opdsFeed && (
            <section
              className="rounded-3xl border p-5 space-y-4"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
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
                      <span>上级目录</span>
                    </button>
                  )}
                  <h3 className="font-semibold text-sm truncate">
                    {opdsFeed.title}（{opdsFeed.entries.length} 项）
                  </h3>
                </div>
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
                          <div className="text-[11px] line-clamp-1 mt-0.5" style={{ color: 'var(--text-muted)' }}>
                            {entry.summary}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {entry.navigationHref && (
                        <button
                          type="button"
                          onClick={() => void handleFetchOpds(entry.navigationHref!, true)}
                          className="px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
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
          )}
        </div>
      )}

      {/* TAB 2: RSS Podcast */}
      {tab === 'rss' && (
        <form
          onSubmit={(e) => void handleRssImport(e)}
          className="rounded-3xl border p-6 space-y-5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div>
            <h2 className="font-serif-editorial text-xl font-bold">导入标准 RSS 2.0 播客 / 有声书</h2>
            <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              兼容标准 Podcast RSS / LibriVox RSS Feed（解析{' '}
              <code className="text-xs">&lt;enclosure&gt;</code> 音频流与节目简介）。
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRssInputMode('url')}
              className="px-3.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
              style={
                rssInputMode === 'url'
                  ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                  : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
              }
            >
              通过 RSS 链接抓取
            </button>
            <button
              type="button"
              onClick={() => setRssInputMode('xml')}
              className="px-3.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
              style={
                rssInputMode === 'xml'
                  ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                  : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
              }
            >
              粘贴 RSS XML 原文（无 CORS 限制）
            </button>
          </div>

          {rssInputMode === 'url' ? (
            <div className="space-y-2">
              <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                RSS Feed URL
              </label>
              <input
                type="url"
                required
                value={rssUrl}
                onChange={(e) => setRssUrl(e.target.value)}
                placeholder="https://example.com/podcast/feed.xml"
                className="w-full px-4 py-2.5 rounded-xl border text-sm outline-none"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {isDesktop
                  ? '桌面端已内置 Rust 原生网络代理，可直接抓取任意播客 RSS 链接，无浏览器 CORS 跨域限制。'
                  : '提示：如果目标播客站点未开启浏览器 CORS 跨域头，可切换为「粘贴 RSS XML 原文」直接导入。'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  粘贴 RSS 2.0 XML 内容
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setRssXml(SAMPLE_RSS_XML);
                    showToast('已填充 LibriVox 公版播客示例 XML', 'info');
                  }}
                  className="text-xs font-medium cursor-pointer hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  一键填入公版示例 XML
                </button>
              </div>
              <textarea
                rows={8}
                required
                value={rssXml}
                onChange={(e) => setRssXml(e.target.value)}
                placeholder="<rss version='2.0'>...</rss>"
                className="w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono outline-none"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          )}

          <button
            type="submit"
            disabled={isImporting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {isImporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rss className="w-4 h-4" />}
            <span>解析并加入书架</span>
          </button>
        </form>
      )}

      {/* TAB 3: Custom JSON & Open Provider Architecture */}
      {tab === 'plugins' && (
        <div className="space-y-5">
          <form
            onSubmit={handleCustomJsonImport}
            className="rounded-3xl border p-6 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-serif-editorial text-xl font-bold flex items-center gap-2">
                  <Code2 className="w-5 h-5 text-[var(--accent)]" />
                  <span>EchoShelf 开放 JSON 书单导入</span>
                </h2>
                <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                  支持导入自定义音频直链（如自建 Alist / WebDAV / 对象存储）或纯文本章节集合。
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCustomJson(SAMPLE_CUSTOM_JSON);
                  showToast('已载入公版古诗 JSON 示例', 'info');
                }}
                className="px-3 py-1.5 rounded-xl text-xs font-medium shrink-0 cursor-pointer"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                填入示例 JSON
              </button>
            </div>

            <textarea
              rows={9}
              required
              value={customJson}
              onChange={(e) => setCustomJson(e.target.value)}
              placeholder='{"title": "我的书单", "chapters": [{"title": "第一章", "textContent": "..."}]}'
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
              <span>导入自定义 JSON 书籍</span>
            </button>
          </form>

          <section
            className="rounded-3xl border p-6 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div>
              <h3 className="font-serif-editorial text-lg font-bold">
                已注册书源插件（BookSourceProvider）
              </h3>
              <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                EchoShelf 采用松耦合插件接口（见 <code className="font-mono">src/sources/types.ts</code>），社区开发者可扩展 Audiobookshelf、WebDAV、OPDS 等后端适配器。
              </p>
            </div>

            <div className="space-y-2.5">
              {registeredProviders.map((provider) => (
                <div
                  key={provider.id}
                  className="p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{provider.name}</span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-mono"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        id: {provider.id}
                      </span>
                    </div>
                    <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                      {provider.description}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1 shrink-0">
                    {provider.capabilities.map((cap) => (
                      <span
                        key={cap}
                        className="px-2 py-0.5 rounded text-[10px] uppercase font-medium"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {cap}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
