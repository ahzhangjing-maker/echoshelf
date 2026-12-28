import type React from 'react';
import { useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { sourceRegistry } from '../sources/registry';
import type { CatalogBookItem } from '../sources/types';
import { useEchoShelf } from '../context/EchoShelfContext';
import { BookCover } from '../components/BookCover';

const EN_KEYWORDS = ['Sherlock Holmes', 'Jules Verne', 'Jane Austen', 'Plato', 'Shakespeare', 'Fairy Tales'];
const ZH_KEYWORDS = ['苏轼', '世说新语', '陶渊明', '唐诗', '王国维', '庄子'];

export const DiscoverView: React.FC = () => {
  const { books, addBook, showToast, resolvedLocale } = useEchoShelf();
  const isEn = resolvedLocale === 'en';
  const providers = sourceRegistry.getAll();
  const defaultProviderId = isEn
    ? providers.find((p) => p.id === 'librivox')?.id ?? providers[0]?.id ?? 'librivox'
    : providers.find((p) => p.id === 'zh-public-domain')?.id ?? providers[0]?.id ?? 'librivox';

  const [selectedProviderId, setSelectedProviderId] = useState(defaultProviderId);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<CatalogBookItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const activeProvider = providers.find((p) => p.id === selectedProviderId) ?? providers[0];
  const isZhCatalog = activeProvider?.id === 'zh-public-domain';

  useEffect(() => {
    if (!activeProvider) return;
    let cancelled = false;
    setIsSearching(true);
    setQuery('');
    activeProvider
      .getFeatured()
      .then((res) => {
        if (!cancelled) setItems(res);
      })
      .finally(() => {
        if (!cancelled) setIsSearching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProvider]);

  const handleSearch = async (term: string) => {
    if (!activeProvider) return;
    setQuery(term);
    setIsSearching(true);
    try {
      const res = term.trim()
        ? await activeProvider.search(term)
        : await activeProvider.getFeatured();
      setItems(res);
    } catch {
      showToast(
        isEn
          ? 'Catalog search timed out; showing curated public-domain picks'
          : '在线检索超时，已展示内置精选公版书目'
      );
    } finally {
      setIsSearching(false);
    }
  };

  const handleAddCatalogBook = async (item: CatalogBookItem) => {
    if (!activeProvider) return;
    setResolvingId(item.id);
    try {
      const resolved = await activeProvider.resolveBook(item);
      addBook(resolved, true);
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to resolve chapters, please retry'
            : '解析公版书章节失败，请稍后重试'
      );
    } finally {
      setResolvingId(null);
    }
  };

  const quickKeywords = isZhCatalog ? ZH_KEYWORDS : EN_KEYWORDS;

  return (
    <div className="space-y-6 pb-32">
      {/* Header Banner */}
      <section
        className="rounded-3xl border p-5 sm:p-6 space-y-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] mb-1">
              <ShieldCheck className="w-4 h-4" />
              <span>
                {isEn
                  ? '100% Legal Public Domain Library (CC0)'
                  : '100% 合法公版开放书库 · Public Domain'}
              </span>
            </div>
            <h2 className="font-serif-editorial text-xl sm:text-2xl font-bold">
              {isEn ? 'Discover Free Public-Domain Classics' : '发现免费公版有声书与古籍名篇'}
            </h2>
            <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              {isZhCatalog
                ? isEn
                  ? 'Curated classical Chinese public-domain texts ready for instant 1-click free neural TTS playback.'
                  : '精选合法中文公版古籍与宋词散文名篇，免下载大文件，加入书架即刻享受免费神经人声朗读与原文同步高亮。'
                : isEn
                  ? 'Connected to LibriVox & Internet Archive public-domain audiobooks — 1-click multi-chapter streaming.'
                  : '直连 LibriVox / Internet Archive 开放目录，所有书籍均为免费公版（CC0），一键解析真实多章节原声音频流加入书架。'}
            </p>
          </div>

          {providers.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {providers.map((p) => {
                const label =
                  p.id === 'zh-public-domain'
                    ? isEn ? 'Chinese Classics (TTS)' : '中文公版古籍'
                    : isEn ? 'LibriVox (English Audio)' : 'LibriVox 英文有声';
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedProviderId(p.id)}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                    style={
                      selectedProviderId === p.id
                        ? { backgroundColor: 'var(--accent)', color: '#fff' }
                        : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                    }
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Search Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSearch(query);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div
            className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl border flex-1"
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
          >
            <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isZhCatalog
                  ? isEn
                    ? 'Search curated Chinese classics (e.g. Su Shi, Tang poetry)...'
                    : '搜索中文公版古籍书名、作者或标签（如 苏轼、唐诗、庄子）...'
                  : isEn
                    ? 'Search thousands of free LibriVox audiobooks (e.g. Sherlock, Tolstoy)...'
                    : '输入英文书名或作者检索数万本 LibriVox 公版有声书（如 Sherlock、Tolstoy）...'
              }
              className="bg-transparent text-sm outline-none w-full"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>
          <button
            type="submit"
            disabled={isSearching}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white cursor-pointer hover:opacity-95 disabled:opacity-60"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Globe className="w-4 h-4" />}
            <span>{isEn ? 'Search Catalog' : '检索公版库'}</span>
          </button>
        </form>

        {/* Quick keyword pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs mr-1" style={{ color: 'var(--text-muted)' }}>
            {isEn ? 'Popular:' : '热门探索：'}
          </span>
          {quickKeywords.map((kw) => (
            <button
              key={kw}
              type="button"
              onClick={() => void handleSearch(kw)}
              className="px-2.5 py-1 rounded-full text-xs cursor-pointer transition-colors hover:opacity-85"
              style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
            >
              {kw}
            </button>
          ))}
          {query && (
            <button
              type="button"
              onClick={() => void handleSearch('')}
              className="px-2.5 py-1 rounded-full text-xs cursor-pointer"
              style={{ color: 'var(--accent)' }}
            >
              {isEn ? 'Reset' : '恢复精选'}
            </button>
          )}
        </div>
      </section>

      {/* Catalog Results */}
      {isSearching ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-[var(--accent)]" />
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            {isEn ? 'Loading public-domain catalog...' : '正在检索公版书目...'}
          </p>
        </div>
      ) : items.length === 0 ? (
        <div
          className="rounded-3xl border p-12 text-center"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <p className="font-medium text-sm">
            {isEn ? 'No matching public-domain titles found' : '没有找到匹配的公版书目'}
          </p>
          <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
            {isZhCatalog
              ? isEn
                ? 'Try switching to LibriVox for English audiobooks.'
                : '可尝试更换关键词或切换至「LibriVox 英文有声」检索海外经典。'
              : isEn
                ? 'Try searching by English author or title keywords.'
                : 'LibriVox 公版库以英文经典为主，建议使用英文作者名或书名检索。'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((item) => {
            const alreadyAdded = books.some(
              (b) =>
                (b.sourceUrl && item.sourceUrl && b.sourceUrl === item.sourceUrl) ||
                (b.sourceId && b.sourceId === item.id)
            );
            const isResolving = resolvingId === item.id;

            return (
              <article
                key={item.id}
                className="rounded-2xl border p-4 flex gap-4 transition-all"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                <div className="w-24 sm:w-28 shrink-0">
                  <BookCover
                    title={item.title}
                    author={item.author}
                    coverUrl={item.coverUrl}
                    palette={item.coverPalette}
                    modeBadge={isZhCatalog ? 'tts' : 'audio'}
                  />
                </div>

                <div className="flex-1 min-w-0 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-serif-editorial font-bold text-base leading-snug line-clamp-2">
                      {item.title}
                    </h3>
                    {item.sourceUrl && (
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        title={isEn ? 'View source on Internet Archive' : '在 Internet Archive 查看原始公版条目'}
                        className="p-1 rounded hover:bg-[var(--bg-elevated)] shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>

                  <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                    {item.author}
                    {item.durationLabel ? ` · ${item.durationLabel}` : ''}
                  </p>

                  <p
                    className="text-xs mt-2 line-clamp-3 leading-relaxed"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {item.description}
                  </p>

                  <div className="mt-auto pt-3 flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="text-[11px] px-2 py-0.5 rounded-full"
                      style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                    >
                      {item.license}
                    </span>

                    <button
                      type="button"
                      disabled={isResolving}
                      onClick={() => void handleAddCatalogBook(item)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-opacity disabled:opacity-60"
                      style={
                        alreadyAdded
                          ? { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
                          : { backgroundColor: 'var(--accent)', color: '#fff' }
                      }
                    >
                      {isResolving ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>{isEn ? 'Loading...' : '解析章节中...'}</span>
                        </>
                      ) : alreadyAdded ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>{isEn ? 'In Library' : '已在书架（再次添加）'}</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Add & Listen' : '加入书架并收听'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
