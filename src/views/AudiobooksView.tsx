import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Check,
  ClipboardPaste,
  Download,
  FolderOpen,
  Globe,
  Headphones,
  Loader2,
  Play,
  Plus,
  Search,
  Server,
  Wrench,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useModalEscape } from '../hooks/useModalEscape';
import { BookCover } from '../components/BookCover';
import { SourceHealthBadge } from '../components/SourceHealthBadge';
import { AUDIO_EXTENSIONS, importLocalAudioFiles } from '../parsers/localImport';
import {
  type AbsItemSummary,
  type AbsLibraryInfo,
  fetchAudiobookshelfItems,
  importAudiobookshelfItemToBook,
  testAudiobookshelfConnection,
} from '../sources/audiobookshelfProvider';
import { LibriVoxSearchError } from '../sources/librivoxProvider';
import { sourceRegistry } from '../sources/registry';
import type { CatalogBookItem } from '../sources/types';
import { RSS_PUBLIC_PRESETS } from '../sources/rssPresets';
import type { Book } from '../types/book';
import { formatTime } from '../utils/format';
import { probeSourcesBatch, type SourceHealthResult } from '../utils/sourceHealth';

const LIBRIVOX_HEALTH_URL = RSS_PUBLIC_PRESETS.find((p) => p.id === 'librivox-latest')?.url ?? '';

const LIBRIVOX_SUGGESTION_KEYWORDS = [
  'Chinese',
  'Lun Yu',
  'Dao De Jing',
  'Three Classic Chinese Texts',
] as const;

const AUDIOBOOK_SOURCE_KINDS = new Set([
  'local-audio',
  'audiobookshelf',
  'librivox',
  'studio-synthesized',
]);

function isAudiobookShelfItem(book: Book): boolean {
  return AUDIOBOOK_SOURCE_KINDS.has(book.sourceKind) || Boolean(book.sourceId?.startsWith('zh-pd-'));
}

type AudioSourceTab = 'abs' | 'librivox' | 'zh-public-domain' | 'local';

export const AudiobooksView: React.FC = () => {
  const {
    books,
    activeBook,
    settings,
    updateSettings,
    addBook,
    playBook,
    setActiveTab,
    showToast,
    t,
  } = useEchoShelf();

  const [query, setQuery] = useState('');
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [sourceTab, setSourceTab] = useState<AudioSourceTab>('abs');
  const [busy, setBusy] = useState(false);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  // Audiobookshelf dedicated state (scoped to Audiobooks pillar only)
  const [absUrl, setAbsUrl] = useState(settings.audiobookshelfConfig?.serverUrl || '');
  const [absToken, setAbsToken] = useState(settings.audiobookshelfConfig?.apiToken || '');
  const [absTesting, setAbsTesting] = useState(false);
  const [absLibraries, setAbsLibraries] = useState<AbsLibraryInfo[]>([]);
  const [absSelectedLib, setAbsSelectedLib] = useState(
    settings.audiobookshelfConfig?.libraryId || ''
  );
  const [absItems, setAbsItems] = useState<AbsItemSummary[]>([]);
  const [absLoadingItems, setAbsLoadingItems] = useState(false);
  const [absImportingId, setAbsImportingId] = useState<string | null>(null);
  const [absSearch, setAbsSearch] = useState('');

  // LibriVox public audiobooks state (scoped to Audiobooks pillar only)
  const [lvQuery, setLvQuery] = useState('');
  const [lvItems, setLvItems] = useState<CatalogBookItem[]>([]);
  const [lvLoading, setLvLoading] = useState(false);
  const [lvImportingId, setLvImportingId] = useState<string | null>(null);
  const lvLoadedOnceRef = useRef(false);
  const lvSearchSeqRef = useRef(0);

  // Built-in Chinese public-domain classics state (offline, zero-latency TTS listening)
  const [zhQuery, setZhQuery] = useState('');
  const [zhItems, setZhItems] = useState<CatalogBookItem[]>([]);
  const [zhLoading, setZhLoading] = useState(false);
  const [zhImportingId, setZhImportingId] = useState<string | null>(null);
  const zhLoadedOnceRef = useRef(false);

  const [sourceError, setSourceError] = useState<string | null>(null);
  const [sourceHealthMap, setSourceHealthMap] = useState<Record<string, SourceHealthResult>>({});
  const [isProbingSources, setIsProbingSources] = useState(false);
  const tRef = useRef(t);
  tRef.current = t;

  useModalEscape(showImportPanel, () => setShowImportPanel(false));

  useEffect(() => {
    if (!showImportPanel || sourceTab !== 'librivox' || lvLoadedOnceRef.current) return;
    const provider = sourceRegistry.get('librivox');
    if (!provider) return;
    let cancelled = false;
    setLvLoading(true);
    provider
      .getFeatured()
      .then((items) => {
        if (cancelled) return;
        lvLoadedOnceRef.current = true;
        setLvItems(items);
        setLvLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setSourceError(
          err instanceof Error ? err.message : tRef.current('audiobooks.librivoxLoadFailed')
        );
        setLvLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showImportPanel, sourceTab]);

  useEffect(() => {
    if (!showImportPanel || sourceTab !== 'zh-public-domain' || zhLoadedOnceRef.current) return;
    const provider = sourceRegistry.get('zh-public-domain');
    if (!provider) return;
    let cancelled = false;
    setZhLoading(true);
    provider
      .getFeatured()
      .then((items) => {
        if (cancelled) return;
        zhLoadedOnceRef.current = true;
        setZhItems(items);
        setZhLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setSourceError(
          err instanceof Error ? err.message : tRef.current('audiobooks.zhLoadFailed')
        );
        setZhLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showImportPanel, sourceTab]);

  const allNativeAudiobooksCount = useMemo(
    () => books.filter(isAudiobookShelfItem).length,
    [books]
  );

  const nativeAudiobooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return books
      .filter(
        (b) =>
          isAudiobookShelfItem(b) &&
          (!q ||
            b.title.toLowerCase().includes(q) ||
            b.author.toLowerCase().includes(q) ||
            (b.narrator || '').toLowerCase().includes(q) ||
            b.tags.some((tag) => tag.toLowerCase().includes(q)))
      )
      .sort((a, b) => (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt));
  }, [books, query]);

  const importedSourceIds = useMemo(() => {
    const ids = new Set<string>();
    for (const b of books) {
      if (b.sourceId) ids.add(b.sourceId);
    }
    return ids;
  }, [books]);

  const importedSourceUrls = useMemo(() => {
    const urls = new Set<string>();
    for (const b of books) {
      if (b.sourceUrl) urls.add(b.sourceUrl);
    }
    return urls;
  }, [books]);

  const handleLocalAudioPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    setBusy(true);
    try {
      const book = await importLocalAudioFiles(Array.from(list));
      addBook(book, false);
      setShowImportPanel(false);
      showToast(`已导入有声书「${book.title}」（${book.chapters.length} 章）`, 'success');
      playBook(book.id, { autoPlay: true, expandPlayer: false });
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入本地有声书失败', 'error');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handlePasteAbsUrl = async () => {
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (!clip) {
        showToast('剪贴板为空，请先复制服务器地址', 'info');
        return;
      }
      setAbsUrl(clip);
    } catch {
      showToast('无法读取剪贴板，请直接粘贴', 'error');
    }
  };

  const handleConnectAbs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSourceError(null);
    setAbsTesting(true);
    try {
      const res = await testAudiobookshelfConnection(absUrl, absToken);
      setAbsLibraries(res.libraries);
      const nextLibId =
        res.libraries.find((l) => l.id === absSelectedLib)?.id || res.libraries[0]?.id || '';
      setAbsSelectedLib(nextLibId);
      updateSettings({
        audiobookshelfConfig: {
          serverUrl: absUrl.trim(),
          apiToken: absToken.trim(),
          libraryId: nextLibId || '',
        },
      });
      const trimmedAbs = absUrl.trim();
      if (trimmedAbs) {
        setSourceHealthMap((prev) => ({
          ...prev,
          [trimmedAbs]: {
            status: 'ok',
            latencyMs: res.latencyMs,
            checkedAt: Date.now(),
          },
        }));
      }
      showToast(`已连接 Audiobookshelf（${res.libraries.length} 个书库，${res.latencyMs}ms）`, 'success');
      if (nextLibId) {
        setAbsLoadingItems(true);
        try {
          const items = await fetchAudiobookshelfItems(absUrl, absToken, nextLibId, absSearch);
          setAbsItems(items);
        } finally {
          setAbsLoadingItems(false);
        }
      }
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : 'Audiobookshelf 连接失败');
    } finally {
      setAbsTesting(false);
    }
  };

  const handleLoadAbsLibrary = async (libraryId: string, q = absSearch) => {
    setAbsSelectedLib(libraryId);
    setAbsLoadingItems(true);
    setSourceError(null);
    try {
      const items = await fetchAudiobookshelfItems(absUrl, absToken, libraryId, q);
      setAbsItems(items);
      updateSettings({
        audiobookshelfConfig: {
          serverUrl: absUrl.trim(),
          apiToken: absToken.trim(),
          libraryId: libraryId,
        },
      });
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : '拉取 Audiobookshelf 书库列表失败');
    } finally {
      setAbsLoadingItems(false);
    }
  };

  const handleImportAbsItem = async (item: AbsItemSummary) => {
    setAbsImportingId(item.id);
    setSourceError(null);
    try {
      const book = await importAudiobookshelfItemToBook(absUrl, absToken, item.id);
      addBook(book, false);
      showToast(`已导入有声书「${book.title}」（${book.chapters.length} 章）`, 'success');
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : '导入 Audiobookshelf 有声书失败');
    } finally {
      setAbsImportingId(null);
    }
  };

  const runLibriVoxSearch = async (rawQuery: string) => {
    const provider = sourceRegistry.get('librivox');
    if (!provider) return;
    const seq = ++lvSearchSeqRef.current;
    const trimmed = rawQuery.trim();
    setLvLoading(true);
    setSourceError(null);
    try {
      const items = trimmed ? await provider.search(trimmed) : await provider.getFeatured();
      if (seq !== lvSearchSeqRef.current) return;
      setLvItems(items);
      lvLoadedOnceRef.current = true;
    } catch (err) {
      if (seq !== lvSearchSeqRef.current) return;
      if (err instanceof LibriVoxSearchError) {
        setLvItems(err.fallbackItems);
        lvLoadedOnceRef.current = true;
        setSourceError(err.message);
      } else {
        setSourceError(err instanceof Error ? err.message : t('audiobooks.librivoxSearchFailed'));
      }
    } finally {
      if (seq === lvSearchSeqRef.current) {
        setLvLoading(false);
      }
    }
  };

  const handleSearchLibriVox = async (e: React.FormEvent) => {
    e.preventDefault();
    await runLibriVoxSearch(lvQuery);
  };

  const handleResetLibriVox = async () => {
    setLvQuery('');
    await runLibriVoxSearch('');
  };

  const runZhPublicDomainSearch = async (rawQuery: string) => {
    const provider = sourceRegistry.get('zh-public-domain');
    if (!provider) return;
    setZhLoading(true);
    setSourceError(null);
    try {
      const trimmed = rawQuery.trim();
      const items = trimmed ? await provider.search(trimmed) : await provider.getFeatured();
      setZhItems(items);
      zhLoadedOnceRef.current = true;
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : t('audiobooks.zhLoadFailed'));
    } finally {
      setZhLoading(false);
    }
  };

  const handleImportZhPublicDomain = async (item: CatalogBookItem) => {
    const existing = books.find((b) => b.sourceId === item.id || b.id === `zhpd_${item.id}`);
    if (existing) {
      playBook(existing.id, { autoPlay: true, expandPlayer: false });
      return;
    }
    const provider = sourceRegistry.get('zh-public-domain');
    if (!provider) return;
    setZhImportingId(item.id);
    setSourceError(null);
    try {
      const resolved = await provider.resolveBook(item);
      addBook(resolved, false);
      showToast(t('audiobooks.zhAddedToast', { title: resolved.title }), 'success');
      playBook(resolved.id, { autoPlay: true, expandPlayer: false });
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : t('audiobooks.zhImportFailed'));
    } finally {
      setZhImportingId(null);
    }
  };

  const handleCheckAudiobookSources = async () => {
    const urls = [absUrl.trim(), LIBRIVOX_HEALTH_URL].filter(Boolean);
    if (urls.length === 0 || isProbingSources) return;
    setIsProbingSources(true);
    setSourceHealthMap((prev) => {
      const next = { ...prev };
      for (const u of urls) {
        next[u] = { status: 'checking' };
      }
      return next;
    });
    try {
      await probeSourcesBatch(urls, (url, result) => {
        setSourceHealthMap((prev) => ({ ...prev, [url]: result }));
      });
    } finally {
      setIsProbingSources(false);
    }
  };

  const handleImportLibriVox = async (item: CatalogBookItem) => {
    const provider = sourceRegistry.get('librivox');
    if (!provider) return;
    setLvImportingId(item.id);
    setSourceError(null);
    try {
      const resolved = await provider.resolveBook(item);
      addBook(resolved, false);
      showToast(`已导入公版有声书「${resolved.title}」`, 'success');
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : '导入 LibriVox 有声书失败');
    } finally {
      setLvImportingId(null);
    }
  };

  return (
    <div className="echo-page">
      <input
        ref={audioInputRef}
        type="file"
        multiple
        accept={AUDIO_EXTENSIONS.join(',')}
        onChange={(e) => void handleLocalAudioPicked(e)}
        className="hidden"
      />

      {/* Header */}
      <header className="echo-page-header">
        <div>
          <div className="flex items-center gap-2">
            <Headphones className="w-5 h-5" style={{ color: 'var(--accent-text)' }} />
            <h2 className="font-serif-editorial echo-page-title">听书空间</h2>
          </div>
          <p className="echo-page-desc">
            独立管理本地有声书、Audiobookshelf 私有有声书库与 LibriVox 公开有声书源。
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => audioInputRef.current?.click()}
            disabled={busy}
            className="echo-btn-secondary"
          >
            {busy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FolderOpen className="w-4 h-4" style={{ color: 'var(--accent-text)' }} />
            )}
            <span>导入本地有声书</span>
          </button>
          <button
            type="button"
            onClick={() => setShowImportPanel((v) => !v)}
            className="echo-btn-primary"
          >
            <Plus className="w-4 h-4" />
            <span>导入听书源</span>
          </button>
        </div>
      </header>

      {/* Dedicated Audiobook Source Manager (Completely Separate from Reading Book Sources) */}
      {showImportPanel && (
        <section
          className="rounded-2xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Headphones className="w-4 h-4" style={{ color: 'var(--accent-text)' }} />
              <h3 className="text-sm font-semibold">专属听书源中心</h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCheckAudiobookSources()}
                disabled={isProbingSources}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-60 transition-colors"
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
                <span>{isProbingSources ? '检测中...' : '检测连通性'}</span>
              </button>
              <button
                type="button"
                aria-label="关闭导入面板"
                onClick={() => setShowImportPanel(false)}
                className="p-1.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
              <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>1</span>
              <span>{t('audiobooks.step1Hint')}</span>
            </span>
            <span aria-hidden="true">→</span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
              <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>2</span>
              <span>挑选有声书点「加入 / 导入」</span>
            </span>
            <span aria-hidden="true">→</span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
              <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>3</span>
              <span>回到听书页直接播放</span>
            </span>
          </div>

          {/* 4 Audiobook-only Source Tabs */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'abs', label: 'Audiobookshelf 私有书库', icon: Server },
                { id: 'librivox', label: 'LibriVox 公开有声书', icon: Globe },
                { id: 'zh-public-domain', label: t('audiobooks.tabZhPublicDomain'), icon: BookOpen },
                { id: 'local', label: '本地有声书 / AI 合成', icon: FolderOpen },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = sourceTab === item.id;
              const healthUrl =
                item.id === 'abs'
                  ? absUrl.trim()
                  : item.id === 'librivox'
                    ? LIBRIVOX_HEALTH_URL
                    : '';
              const health = healthUrl ? sourceHealthMap[healthUrl] : undefined;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSourceTab(item.id);
                    setSourceError(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer border transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--accent)',
                          borderColor: 'var(--accent)',
                          color: '#fff',
                        }
                      : {
                          backgroundColor: 'var(--bg-app)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }
                  }
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                  {health && (
                    <span
                      className={active ? 'rounded-full bg-white/90 px-1 py-0.5 inline-flex' : 'inline-flex'}
                    >
                      <SourceHealthBadge health={health} compact />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {sourceError && (
            <div
              role="alert"
              className="w-full max-w-full overflow-hidden rounded-xl border px-3.5 py-2.5 text-xs flex items-start justify-between gap-2"
              style={{
                backgroundColor: 'rgba(220, 76, 76, 0.08)',
                borderColor: 'rgba(220, 76, 76, 0.3)',
                color: 'var(--danger)',
              }}
            >
              <span className="flex-1 min-w-0 max-h-32 overflow-y-auto pr-1 leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                {sourceError}
              </span>
              <button
                type="button"
                aria-label="关闭错误提示"
                onClick={() => setSourceError(null)}
                className="p-0.5 rounded-full hover:bg-black/10 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* TAB 1: Audiobookshelf */}
          {sourceTab === 'abs' && (
            <div className="space-y-3.5">
              <form onSubmit={(e) => void handleConnectAbs(e)} className="space-y-3">
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  连接自托管 Audiobookshelf 有声书服务器，直连播放 M4B / MP3 章节并支持进度同步。
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border focus-within:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <input
                      type="text"
                      inputMode="url"
                      required
                      value={absUrl}
                      onChange={(e) => setAbsUrl(e.target.value)}
                      placeholder="服务器地址（如局域网 IP:13378）"
                      className="flex-1 bg-transparent text-xs font-mono outline-none min-w-0 py-0.5"
                      style={{ color: 'var(--text-primary)' }}
                    />
                    {absUrl && (
                      <button
                        type="button"
                        aria-label="清空服务器地址"
                        onClick={() => setAbsUrl('')}
                        className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="从剪贴板粘贴服务器地址"
                      title="从剪贴板粘贴"
                      onClick={() => void handlePasteAbsUrl()}
                      className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="password"
                    required
                    value={absToken}
                    onChange={(e) => setAbsToken(e.target.value)}
                    placeholder="API Token（网页端 设置 → 用户 中复制）"
                    className="px-3.5 py-2 rounded-xl border text-xs font-mono outline-none"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={absTesting}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    {absTesting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Server className="w-3.5 h-3.5" />
                    )}
                    <span>{absTesting ? '连接中...' : '连接并加载有声书库'}</span>
                  </button>
                  {absLibraries.length > 0 && (
                    <select
                      value={absSelectedLib}
                      onChange={(e) => void handleLoadAbsLibrary(e.target.value)}
                      className="px-3 py-2 rounded-xl border text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--bg-app)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {absLibraries.map((lib) => (
                        <option key={lib.id} value={lib.id}>
                          {lib.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {absLibraries.length > 0 && (
                    <div
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border flex-1 min-w-[140px] focus-within:border-[var(--accent)]"
                      style={{
                        backgroundColor: 'var(--bg-app)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <input
                        type="text"
                        value={absSearch}
                        onChange={(e) => {
                          setAbsSearch(e.target.value);
                          if (absSelectedLib) void handleLoadAbsLibrary(absSelectedLib, e.target.value);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape' && absSearch) {
                            e.stopPropagation();
                            setAbsSearch('');
                            if (absSelectedLib) void handleLoadAbsLibrary(absSelectedLib, '');
                          }
                        }}
                        placeholder="筛选有声书..."
                        aria-label="筛选有声书"
                        className="flex-1 bg-transparent text-xs outline-none min-w-0 py-0.5"
                        style={{ color: 'var(--text-primary)' }}
                      />
                      {absSearch && (
                        <button
                          type="button"
                          aria-label="清空有声书筛选"
                          onClick={() => {
                            setAbsSearch('');
                            if (absSelectedLib) void handleLoadAbsLibrary(absSelectedLib, '');
                          }}
                          className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </form>

              {absLoadingItems ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>正在加载书库条目...</span>
                </div>
              ) : absItems.length > 0 ? (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {absItems.map((item) => {
                    const added = importedSourceIds.has(item.id);
                    return (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl border flex items-center justify-between gap-3"
                        style={{
                          backgroundColor: 'var(--bg-app)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold truncate">{item.title}</div>
                          <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                            {item.author}
                            {item.narrator ? ` · 演播：${item.narrator}` : ''} · {item.numChapters} 章
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={absImportingId === item.id}
                          onClick={() => void handleImportAbsItem(item)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-60"
                          style={
                            added
                              ? { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                              : { backgroundColor: 'var(--accent)', color: '#fff' }
                          }
                        >
                          {absImportingId === item.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : added ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Download className="w-3 h-3" />
                          )}
                          <span>{added ? '已导入' : '导入'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          )}

          {/* TAB 2: LibriVox Public Audiobooks */}
          {sourceTab === 'librivox' && (
            <div className="space-y-3">
              <form onSubmit={(e) => void handleSearchLibriVox(e)} className="flex gap-2">
                <div
                  className="flex-1 flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border focus-within:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <input
                    type="text"
                    value={lvQuery}
                    onChange={(e) => setLvQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && lvQuery) {
                        e.stopPropagation();
                        void handleResetLibriVox();
                      }
                    }}
                    placeholder={t('audiobooks.librivoxSearchPlaceholder')}
                    aria-label={t('audiobooks.librivoxSearchPlaceholder')}
                    className="flex-1 bg-transparent text-xs outline-none min-w-0 py-0.5"
                    style={{ color: 'var(--text-primary)' }}
                  />
                  {lvQuery && (
                    <button
                      type="button"
                      aria-label="清空 LibriVox 搜索"
                      onClick={() => void handleResetLibriVox()}
                      className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={lvLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  {lvLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  <span>搜索</span>
                </button>
              </form>

              {lvLoading ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>正在加载 LibriVox 有声书目录...</span>
                </div>
              ) : lvItems.length === 0 ? (
                <div
                  className="rounded-xl border border-dashed p-5 text-center space-y-3"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {t('audiobooks.librivoxEmptyTitle')}
                  </div>
                  <p className="text-xs max-w-lg mx-auto leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    {t('audiobooks.librivoxEmptyHint')}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {LIBRIVOX_SUGGESTION_KEYWORDS.map((kw) => (
                      <button
                        key={kw}
                        type="button"
                        onClick={() => {
                          setLvQuery(kw);
                          void runLibriVoxSearch(kw);
                        }}
                        className="px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer hover:border-[var(--accent)] transition-colors"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {kw}
                      </button>
                    ))}
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={() => void handleResetLibriVox()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border hover:bg-[var(--bg-elevated)] transition-colors"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--accent-text)',
                      }}
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>{t('audiobooks.librivoxResetToFeatured')}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
                  {lvItems.map((item) => {
                    const added =
                      importedSourceIds.has(item.id) ||
                      importedSourceIds.has(item.externalId) ||
                      Boolean(item.sourceUrl && importedSourceUrls.has(item.sourceUrl));
                    return (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl border flex items-center justify-between gap-2.5"
                        style={{
                          backgroundColor: 'var(--bg-app)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold truncate">{item.title}</div>
                          <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                            {item.author}
                            {item.durationLabel ? ` · ${item.durationLabel}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={lvImportingId === item.id}
                          onClick={() => void handleImportLibriVox(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-60"
                          style={
                            added
                              ? { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                              : { backgroundColor: 'var(--accent)', color: '#fff' }
                          }
                        >
                          {lvImportingId === item.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : added ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Plus className="w-3 h-3" />
                          )}
                          <span>{added ? t('audiobooks.addedListenNow') : t('audiobooks.addToListening')}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Built-in Chinese Public-Domain Classics (Offline Built-in TTS) */}
          {sourceTab === 'zh-public-domain' && (
            <div className="space-y-3">
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {t('audiobooks.zhPublicDomainIntro')}
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runZhPublicDomainSearch(zhQuery);
                }}
                className="flex gap-2"
              >
                <div
                  className="flex-1 flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border focus-within:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    value={zhQuery}
                    onChange={(e) => {
                      const next = e.target.value;
                      setZhQuery(next);
                      void runZhPublicDomainSearch(next);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && zhQuery) {
                        e.stopPropagation();
                        setZhQuery('');
                        void runZhPublicDomainSearch('');
                      }
                    }}
                    placeholder={t('audiobooks.zhSearchPlaceholder')}
                    aria-label={t('audiobooks.zhSearchPlaceholder')}
                    className="flex-1 bg-transparent text-xs outline-none min-w-0 py-0.5"
                    style={{ color: 'var(--text-primary)' }}
                  />
                  {zhQuery && (
                    <button
                      type="button"
                      aria-label={t('audiobooks.zhClearSearch')}
                      onClick={() => {
                        setZhQuery('');
                        void runZhPublicDomainSearch('');
                      }}
                      className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </form>

              {zhLoading ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t('audiobooks.zhLoading')}</span>
                </div>
              ) : zhItems.length === 0 ? (
                <div
                  className="rounded-xl border border-dashed p-5 text-center space-y-2.5"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {t('audiobooks.zhEmptyTitle')}
                  </div>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {t('audiobooks.zhEmptyDesc')}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setZhQuery('');
                      void runZhPublicDomainSearch('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border hover:bg-[var(--bg-elevated)] transition-colors"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--accent-text)',
                    }}
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{t('audiobooks.librivoxResetToFeatured')}</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
                  {zhItems.map((item) => {
                    const added =
                      importedSourceIds.has(item.id) ||
                      books.some((b) => b.id === `zhpd_${item.id}`);
                    return (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl border flex items-start justify-between gap-2.5"
                        style={{
                          backgroundColor: 'var(--bg-app)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="text-xs font-semibold truncate">{item.title}</div>
                          <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                            {item.author}
                            {item.durationLabel ? ` · ${item.durationLabel}` : ''}
                          </div>
                          <p
                            className="text-[11px] line-clamp-2 leading-relaxed"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {item.description}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px]">
                            <span
                              className="px-1.5 py-0.5 rounded-md font-medium"
                              style={{
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--accent-text)',
                              }}
                            >
                              {t('audiobooks.zhOfflineTtsBadge')}
                            </span>
                            <span style={{ color: 'var(--text-muted)' }}>{item.license}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={zhImportingId === item.id}
                          onClick={() => void handleImportZhPublicDomain(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-60"
                          style={
                            added
                              ? { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                              : { backgroundColor: 'var(--accent)', color: '#fff' }
                          }
                        >
                          {zhImportingId === item.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : added ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Plus className="w-3 h-3" />
                          )}
                          <span>{added ? t('audiobooks.addedListenNow') : t('audiobooks.addToListening')}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Local Audio & AI Studio */}
          {sourceTab === 'local' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                className="p-4 rounded-xl border text-left hover:border-[var(--accent)] transition-colors cursor-pointer space-y-1.5"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <FolderOpen className="w-5 h-5" style={{ color: 'var(--accent-text)' }} />
                <div className="text-sm font-semibold">本地音频 / M4B 有声书</div>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  支持 MP3、M4B（自动解析原生章节）、M4A、FLAC、WAV 批量导入。
                </p>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('studio')}
                className="p-4 rounded-xl border text-left hover:border-[var(--accent)] transition-colors cursor-pointer space-y-1.5"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <Wrench className="w-5 h-5" style={{ color: 'var(--brand-coral)' }} />
                <div className="text-sm font-semibold">AI 有声书合成制作</div>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  将任意电子书章节批量合成为高质量离线 MP3 有声书。
                </p>
              </button>
            </div>
          )}
        </section>
      )}

      {/* Search */}
      <div className="flex items-center justify-end gap-3">
        <div
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl border w-full sm:w-64 focus-within:border-[var(--accent)]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && query) {
                e.stopPropagation();
                setQuery('');
              }
            }}
            placeholder="搜索有声书..."
            aria-label="搜索有声书"
            className="bg-transparent text-xs outline-none w-full"
            style={{ color: 'var(--text-primary)' }}
          />
          {query && (
            <button
              type="button"
              aria-label="清空搜索"
              onClick={() => setQuery('')}
              className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Native Audiobooks Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold flex items-center gap-1.5">
            <Headphones className="w-4 h-4" style={{ color: 'var(--accent-text)' }} />
            <span>原声有声书 ({nativeAudiobooks.length})</span>
          </h3>
        </div>

        {nativeAudiobooks.length === 0 ? (
          <div className="echo-empty-state">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <Headphones className="w-5 h-5" />
            </div>
            <div className="text-sm font-semibold">
              {allNativeAudiobooksCount > 0 && query.trim()
                ? '没有匹配的有声书'
                : '暂无原声有声书'}
            </div>
            <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
              {allNativeAudiobooksCount > 0 && query.trim()
                ? '试试更换书名、作者、演播者或标签关键词，或一键清空当前搜索。'
                : '没有现成的有声书文件？可以直接去免费公开库里挑，或者上传本地 MP3 / M4B 专辑。'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {allNativeAudiobooksCount > 0 && query.trim() ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="echo-btn-secondary !h-8 !text-xs"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>清空搜索条件</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setSourceTab('zh-public-domain');
                      setShowImportPanel(true);
                    }}
                    className="echo-btn-primary !h-8 !text-xs"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>{t('audiobooks.browseZhClassics')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSourceTab('librivox');
                      setShowImportPanel(true);
                    }}
                    className="echo-btn-secondary !h-8 !text-xs"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>浏览免费有声书</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => audioInputRef.current?.click()}
                    className="echo-btn-secondary !h-8 !text-xs"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>选择本地音频</span>
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {nativeAudiobooks.map((book) => {
              const isCurrent = activeBook?.id === book.id;
              return (
                <div
                  key={book.id}
                  className="rounded-2xl border p-4 flex items-center gap-3.5 transition-all hover:shadow-sm"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: isCurrent ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <div className="shrink-0">
                    <BookCover
                      title={book.title}
                      author={book.author}
                      coverUrl={book.coverUrl}
                      palette={book.coverPalette}
                      size="sm"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-sm font-bold truncate">{book.title}</div>
                    <div className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                      {book.author}
                    </div>
                    <div className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      <span>{book.chapters.length} 章</span>
                      {book.totalDurationSec > 0 && (
                        <>
                          <span>·</span>
                          <span className="font-tabular">{formatTime(book.totalDurationSec)}</span>
                        </>
                      )}
                      {book.progress.percent > 0 && (
                        <>
                          <span>·</span>
                          <span className="font-tabular" style={{ color: 'var(--accent-text)' }}>
                            {book.progress.percent}%
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => playBook(book.id, { autoPlay: true, expandPlayer: false })}
                    aria-label={`播放 ${book.title}`}
                    className="w-9 h-9 rounded-full flex items-center justify-center text-white shrink-0 cursor-pointer hover:scale-105 transition-transform"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
