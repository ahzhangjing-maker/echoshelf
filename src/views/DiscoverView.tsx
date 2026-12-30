import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { translate, type ResolvedLocale } from '../i18n/index';
import {
  Check,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { sourceRegistry } from '../sources/registry';
import type { CatalogBookItem } from '../sources/types';
import { useEchoShelf } from '../context/EchoShelfContext';
import { BookCover } from '../components/BookCover';

const EN_KEYWORDS = ['Sherlock Holmes', 'Jules Verne', 'Jane Austen', 'Plato', 'Shakespeare', 'Fairy Tales'];
const ZH_KEYWORDS = ['苏轼', '世说新语', '陶渊明', '唐诗', '王国维', '庄子'];

interface DiscoverBookCardProps {
  item: CatalogBookItem;
  alreadyAdded: boolean;
  isResolving: boolean;
  resolvedLocale: ResolvedLocale;
  onAdd: (item: CatalogBookItem) => void;
}

const DiscoverBookCard = React.memo<DiscoverBookCardProps>(
  ({ item, alreadyAdded, isResolving, resolvedLocale, onAdd }) => (
    <article
      className="rounded-2xl border p-4 flex gap-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-[var(--accent)]"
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
          locale={resolvedLocale}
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
              title={translate(resolvedLocale, 'discover.viewSourceOnInternetArchive')}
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
            onClick={() => onAdd(item)}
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
                <span>{translate(resolvedLocale, 'discover.loading')}</span>
              </>
            ) : alreadyAdded ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>{translate(resolvedLocale, 'discover.inLibrary')}</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" />
                <span>{translate(resolvedLocale, 'discover.addListen')}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  )
);

export const DiscoverView: React.FC = () => {
  const { books, addBook, openBookReader, showToast, resolvedLocale } = useEchoShelf();
  const providers = sourceRegistry.getAll().filter((p) => p.id !== 'librivox');
  const defaultProviderId =
    providers.find((p) => p.id === 'zh-public-domain')?.id ?? providers[0]?.id ?? 'zh-public-domain';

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
      .catch(() => {
        if (!cancelled) {
          setItems([]);
          showToast(translate(resolvedLocale, 'discover.catalogSearchTimedOutShowing'));
        }
      })
      .finally(() => {
        if (!cancelled) setIsSearching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProvider, resolvedLocale, showToast]);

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
        translate(resolvedLocale, 'discover.catalogSearchTimedOutShowing')
      );
    } finally {
      setIsSearching(false);
    }
  };

  const addedSets = useMemo(() => {
    const urls = new Set<string>();
    const ids = new Set<string>();
    for (const b of books) {
      if (b.sourceUrl) urls.add(b.sourceUrl);
      if (b.sourceId) ids.add(b.sourceId);
    }
    return { urls, ids };
  }, [books]);

  const handleAddCatalogBook = useCallback(
    async (item: CatalogBookItem) => {
      if (!activeProvider) return;
      const existing = books.find(
        (b) =>
          (item.sourceUrl && b.sourceUrl === item.sourceUrl) ||
          (item.id && b.sourceId === item.id)
      );
      if (existing) {
        openBookReader(existing.id);
        return;
      }
      setResolvingId(item.id);
      try {
        const resolved = await activeProvider.resolveBook(item);
        addBook(resolved, false);
        openBookReader(resolved.id);
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : translate(resolvedLocale, 'discover.failedToResolveChaptersPlease')
        );
      } finally {
        setResolvingId(null);
      }
    },
    [activeProvider, addBook, books, openBookReader, resolvedLocale, showToast]
  );

  const quickKeywords = isZhCatalog ? ZH_KEYWORDS : EN_KEYWORDS;

  return (
    <div className="echo-page">
      {/* Compact Header + Search Card */}
      <section className="echo-card p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--success)] mb-0.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {translate(resolvedLocale, 'discover.100LegalPublicDomainLibrary')}
              </span>
            </div>
            <h2 className="font-serif-editorial echo-page-title">
              {translate(resolvedLocale, 'discover.discoverFreePublicDomainClassics')}
            </h2>
            <p className="echo-page-desc">
              {isZhCatalog
                ? translate(resolvedLocale, 'discover.curatedClassicalChinesePublicDomain')
                : translate(resolvedLocale, 'discover.connectedToLibrivoxInternetArchive')}
            </p>
          </div>

          {providers.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {providers.map((p) => {
                const label =
                  p.id === 'zh-public-domain'
                    ? translate(resolvedLocale, 'discover.chineseClassicsTts')
                    : translate(resolvedLocale, 'discover.librivoxEnglishAudio');
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={selectedProviderId === p.id}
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
            className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl border flex-1 transition-colors focus-within:border-[var(--accent)]"
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
          >
            <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && query) {
                  e.stopPropagation();
                  void handleSearch('');
                }
              }}
              aria-label={
                isZhCatalog
                  ? translate(resolvedLocale, 'discover.searchCuratedChineseClassicsE')
                  : translate(resolvedLocale, 'discover.searchThousandsOfFreeLibrivox')
              }
              placeholder={
                isZhCatalog
                  ? translate(resolvedLocale, 'discover.searchCuratedChineseClassicsE')
                  : translate(resolvedLocale, 'discover.searchThousandsOfFreeLibrivox')
              }
              className="bg-transparent text-sm outline-none w-full"
              style={{ color: 'var(--text-primary)' }}
            />
            {query && (
              <button
                type="button"
                onClick={() => void handleSearch('')}
                aria-label={translate(resolvedLocale, 'discover.reset')}
                className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={isSearching}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white cursor-pointer hover:opacity-95 disabled:opacity-60"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Globe className="w-4 h-4" />}
            <span>{translate(resolvedLocale, 'discover.searchCatalog')}</span>
          </button>
        </form>

        {/* Quick keyword pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs mr-1" style={{ color: 'var(--text-muted)' }}>
            {translate(resolvedLocale, 'discover.popular')}
          </span>
          {quickKeywords.map((kw) => {
            const isActiveKw = query.trim().toLowerCase() === kw.toLowerCase();
            return (
              <button
                key={kw}
                type="button"
                aria-pressed={isActiveKw}
                onClick={() => void handleSearch(kw)}
                className="px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors hover:opacity-90"
                style={
                  isActiveKw
                    ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }
                    : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                }
              >
                {kw}
              </button>
            );
          })}
          {query && (
            <button
              type="button"
              onClick={() => void handleSearch('')}
              className="px-2.5 py-1 rounded-full text-xs cursor-pointer"
              style={{ color: 'var(--accent-text)' }}
            >
              {translate(resolvedLocale, 'discover.reset')}
            </button>
          )}
        </div>
      </section>

      {/* Catalog Results */}
      {isSearching ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-[var(--accent-text)]" />
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            {translate(resolvedLocale, 'discover.loadingPublicDomainCatalog')}
          </p>
        </div>
      ) : items.length === 0 ? (
        <div className="echo-empty-state">
          <div
            className="w-11 h-11 rounded-2xl mx-auto flex items-center justify-center"
            style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
          >
            <Globe className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="font-semibold text-sm">
              {translate(resolvedLocale, 'discover.noMatchingPublicDomainTitles')}
            </p>
            <p className="text-xs max-w-sm mx-auto" style={{ color: 'var(--text-muted)' }}>
              {isZhCatalog
                ? translate(resolvedLocale, 'discover.trySwitchingToLibrivoxFor')
                : translate(resolvedLocale, 'discover.trySearchingByEnglishAuthor')}
            </p>
          </div>
          {query && (
            <button
              type="button"
              onClick={() => void handleSearch('')}
              className="echo-btn-secondary mx-auto"
            >
              {translate(resolvedLocale, 'discover.reset')}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((item) => {
            const alreadyAdded =
              (Boolean(item.sourceUrl) && addedSets.urls.has(item.sourceUrl!)) ||
              addedSets.ids.has(item.id);
            return (
              <DiscoverBookCard
                key={item.id}
                item={item}
                alreadyAdded={alreadyAdded}
                isResolving={resolvingId === item.id}
                resolvedLocale={resolvedLocale}
                onAdd={handleAddCatalogBook}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};
