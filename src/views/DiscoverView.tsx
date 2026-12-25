import React, { useEffect, useState } from 'react';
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

const QUICK_KEYWORDS = ['Sherlock Holmes', 'Jules Verne', 'Jane Austen', 'Plato', 'Shakespeare', 'Fairy Tales'];

export const DiscoverView: React.FC = () => {
  const { books, addBook, showToast } = useEchoShelf();
  const providers = sourceRegistry.getAll();
  const [selectedProviderId, setSelectedProviderId] = useState(providers[0]?.id ?? 'librivox');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<CatalogBookItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const activeProvider = providers.find((p) => p.id === selectedProviderId) ?? providers[0];

  useEffect(() => {
    if (!activeProvider) return;
    let cancelled = false;
    setIsSearching(true);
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
      showToast('在线检索超时，已展示内置精选公版书目');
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
      showToast(err instanceof Error ? err.message : '解析公版书章节失败，请稍后重试');
    } finally {
      setResolvingId(null);
    }
  };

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
              <span>100% 合法公版开放书库 · Public Domain</span>
            </div>
            <h2 className="font-serif-editorial text-xl sm:text-2xl font-bold">
              发现免费公版有声书
            </h2>
            <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              直连 LibriVox / Internet Archive 开放目录，所有书籍均为免费公版（CC0），一键解析真实多章节音频流加入书架。
            </p>
          </div>

          {providers.length > 1 && (
            <div className="flex items-center gap-1.5">
              {providers.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedProviderId(p.id)}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                  style={
                    selectedProviderId === p.id
                      ? { backgroundColor: 'var(--accent)', color: '#fff' }
                      : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                  }
                >
                  {p.name}
                </button>
              ))}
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
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="输入英文书名或作者检索数万本 LibriVox 公版有声书（如 Sherlock、Tolstoy）..."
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
            <span>检索公版库</span>
          </button>
        </form>

        {/* Quick keyword pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs mr-1" style={{ color: 'var(--text-muted)' }}>
            热门探索：
          </span>
          {QUICK_KEYWORDS.map((kw) => (
            <button
              key={kw}
              type="button"
              onClick={() => void handleSearch(kw)}
              className="px-2.5 py-1 rounded-full text-xs cursor-pointer transition-colors hover:opacity-85"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-secondary)',
              }}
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
              恢复精选
            </button>
          )}
        </div>
      </section>

      {/* Catalog Results */}
      {isSearching ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-[var(--accent)]" />
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            正在从 Internet Archive / LibriVox 检索公版书目...
          </p>
        </div>
      ) : items.length === 0 ? (
        <div
          className="rounded-3xl border p-12 text-center"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <p className="font-medium text-sm">没有找到匹配的公版有声书</p>
          <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
            LibriVox 公版库以英文经典为主，建议使用英文作者名或书名关键词检索。
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((item) => {
            const alreadyAdded = books.some((b) => b.sourceUrl && b.sourceUrl === item.sourceUrl);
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
                    modeBadge="audio"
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
                        title="在 Internet Archive 查看原始公版条目"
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
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        color: 'var(--text-secondary)',
                      }}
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
                          ? {
                              backgroundColor: 'var(--bg-elevated)',
                              color: 'var(--text-primary)',
                            }
                          : { backgroundColor: 'var(--accent)', color: '#fff' }
                      }
                    >
                      {isResolving ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>解析章节中...</span>
                        </>
                      ) : alreadyAdded ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>已在书架（再次添加）</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          <span>加入书架并收听</span>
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
