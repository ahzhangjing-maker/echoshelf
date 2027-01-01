import type React from 'react';
import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { triggerHaptic } from '../utils/haptics';
import {
  ArrowUpDown,
  BookOpen,
  CheckSquare,
  FolderHeart,
  FolderPlus,
  Headphones,
  LayoutGrid,
  List,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { BookCover } from '../components/BookCover';
import { pickRandomBook } from '../utils/randomBookPicker';
import { BrandLogo } from '../components/BrandLogo';
import type { Book } from '../types/book';
import { hasReadableText } from '../reader/readerLight';
import { BookGridCard, BookListRow } from './bookshelf/BookCards';

const EditBookModal = lazy(() =>
  import('../components/EditBookModal').then((m) => ({ default: m.EditBookModal }))
);

type ShelfFilter = 'all' | 'readable' | 'listening' | 'favorite' | 'local' | 'public';
type ReadingStatusFilter = 'all' | 'reading' | 'unread' | 'finished';
export type ShelfSortKey = 'recent' | 'added' | 'title' | 'progress' | 'duration';
type ShelfDensity = 'large' | 'standard' | 'compact';

const DENSITY_STORAGE_KEY = 'echoshelf_shelf_density_v1';
const ZH_TITLE_COLLATOR = new Intl.Collator('zh-CN');

function loadShelfDensity(): ShelfDensity {
  try {
    const raw = localStorage.getItem(DENSITY_STORAGE_KEY);
    if (raw === 'large' || raw === 'standard' || raw === 'compact') return raw;
  } catch {
    // ignore storage errors
  }
  return 'standard';
}

export function sortBooksList(list: Book[], sortBy: ShelfSortKey): Book[] {
  const copy = [...list];
  if (sortBy === 'recent') {
    return copy.sort((a, b) => (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt));
  }
  if (sortBy === 'added') {
    return copy.sort((a, b) => b.addedAt - a.addedAt);
  }
  if (sortBy === 'title') {
    return copy.sort((a, b) => ZH_TITLE_COLLATOR.compare(a.title, b.title));
  }
  if (sortBy === 'progress') {
    return copy.sort((a, b) => b.progress.percent - a.progress.percent);
  }
  return copy.sort((a, b) => b.totalDurationSec - a.totalDurationSec);
}

const EXCLUDED_FROM_READING_KINDS = new Set([
  'rss',
  'local-audio',
  'audiobookshelf',
  'librivox',
  'studio-synthesized',
]);

const LOCAL_KINDS = new Set([
  'local-txt',
  'local-epub',
  'local-pdf',
  'local-docx',
  'local-mobi',
]);

const PUBLIC_KINDS = new Set([
  'builtin-demo',
  'opds',
  'custom-provider',
]);

export interface BookshelfViewProps {
  onOpenSearch?: () => void;
  onOpenPreferences?: () => void;
  hideContinueCard?: boolean;
}

export const BookshelfView: React.FC<BookshelfViewProps> = ({
  onOpenSearch,
  onOpenPreferences,
  hideContinueCard = false,
}) => {
  const {
    books,
    collections,
    activeBook,
    resolvedLocale,
    t,
    playBook,
    enqueueBook,
    toggleFavorite,
    removeBook,
    restoreSeedBooks,
    createCollection,
    deleteCollection,
    batchAddBooksToCollection,
    batchSetFavorite,
    batchRemoveBooks,
    setActiveTab,
    openBookReader,
    showToast,
  } = useEchoShelf();


  const shelfSectionRef = useRef<HTMLElement | null>(null);
  const [filter, setFilter] = useState<ShelfFilter>('all');
  const [statusFilter, setStatusFilter] = useState<ReadingStatusFilter>('all');
  const [sortBy, setSortBy] = useState<ShelfSortKey>('recent');
  const [selectedCollection, setSelectedCollection] = useState<string | null>(null);
  const [showNewCollection, setShowNewCollection] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [density, setDensity] = useState<ShelfDensity>(() => loadShelfDensity());
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingBook, setEditingBook] = useState<Book | null>(null);

  // Batch multi-select mode
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [batchTargetCollection, setBatchTargetCollection] = useState('');

  const handleSetDensity = useCallback((next: ShelfDensity) => {
    setDensity(next);
    try {
      localStorage.setItem(DENSITY_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = window.setTimeout(() => setConfirmDeleteId(null), 5000);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteId]);

  const deferredQuery = useDeferredValue(query);

  const shelfBooks = useMemo(
    () => books.filter((book) => !EXCLUDED_FROM_READING_KINDS.has(book.sourceKind)),
    [books]
  );

  const filteredBooks = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const matched = shelfBooks.filter((b) => {
      if (selectedCollection && !(b.collections ?? []).includes(selectedCollection)) return false;
      if (statusFilter === 'unread' && b.progress.percent > 0) return false;
      if (statusFilter === 'reading' && (b.progress.percent <= 0 || b.progress.percent >= 100)) {
        return false;
      }
      if (statusFilter === 'finished' && b.progress.percent < 100) return false;
      if (filter === 'readable' && !hasReadableText(b)) return false;
      if (filter === 'listening' && b.progress.percent === 0 && !b.lastPlayedAt) return false;
      if (filter === 'favorite' && !b.isFavorite) return false;
      if (filter === 'local' && !LOCAL_KINDS.has(b.sourceKind)) return false;
      if (filter === 'public' && !PUBLIC_KINDS.has(b.sourceKind)) {
        return false;
      }
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.tags.some((tag) => tag.toLowerCase().includes(q)) ||
        (b.collections ?? []).some((c) => c.toLowerCase().includes(q))
      );
    });
    return sortBooksList(matched, sortBy);
  }, [shelfBooks, filter, statusFilter, deferredQuery, selectedCollection, sortBy]);

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const allFilteredSelected =
    filteredBooks.length > 0 && filteredBooks.every((b) => selectedIdSet.has(b.id));

  const effectiveBatchCollection = collections.includes(batchTargetCollection)
    ? batchTargetCollection
    : (collections[0] ?? '');

  useEffect(() => {
    if (selectedIds.length === 0) setConfirmBatchDelete(false);
  }, [selectedIds.length]);

  const toggleSelectBook = useCallback((id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const handlePlayBook = useCallback(
    (id: string) => playBook(id, { autoPlay: true, expandPlayer: true }),
    [playBook]
  );

  const handleConfirmDelete = useCallback(
    (id: string) => {
      void removeBook(id);
      setConfirmDeleteId(null);
    },
    [removeBook]
  );

  const handleCancelDelete = useCallback(() => setConfirmDeleteId(null), []);
  const handleCloseEditBook = useCallback(() => setEditingBook(null), []);


  const { readableCount, readingCount, unreadCount, finishedCount, collectionCountMap } = useMemo(() => {
    let readable = 0;
    let reading = 0;
    let unread = 0;
    let finished = 0;
    const counts = new Map<string, number>();
    for (let i = 0; i < shelfBooks.length; i++) {
      const book = shelfBooks[i];
      if (hasReadableText(book)) readable++;
      if (book.progress.percent >= 100) finished++;
      else if (book.progress.percent > 0) reading++;
      else unread++;
      const cols = book.collections;
      if (cols) {
        for (let j = 0; j < cols.length; j++) {
          const col = cols[j];
          counts.set(col, (counts.get(col) ?? 0) + 1);
        }
      }
    }
    return {
      readableCount: readable,
      readingCount: reading,
      unreadCount: unread,
      finishedCount: finished,
      collectionCountMap: counts,
    };
  }, [shelfBooks]);

  const readingActiveBook =
    !hideContinueCard && activeBook && !EXCLUDED_FROM_READING_KINDS.has(activeBook.sourceKind)
      ? activeBook
      : null;

  const activeBookReadable = useMemo(
    () => (readingActiveBook ? hasReadableText(readingActiveBook) : false),
    [readingActiveBook]
  );

  const filterChips: { id: ShelfFilter; label: string }[] = [
    { id: 'all', label: `${t('shelf.filterAll')} (${shelfBooks.length})` },
    { id: 'readable', label: `${t('shelf.filterReadable')} (${readableCount})` },
    { id: 'favorite', label: t('shelf.filterFavorite') },
    { id: 'local', label: t('shelf.filterLocal') },
    { id: 'public', label: t('shelf.filterPublic') },
  ];

  const gridDensityClass =
    density === 'large'
      ? 'shelf-grid-large'
      : density === 'compact'
        ? 'shelf-grid-compact'
        : 'shelf-grid-standard';

  const bookContinueCard =
    readingActiveBook && activeBookReadable ? (
      <div
        className="rounded-2xl border px-4 py-3.5 sm:px-5 sm:py-4 relative overflow-hidden flex flex-col justify-between gap-3 transition-shadow"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'color-mix(in srgb, var(--accent) 22%, var(--border-subtle))',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-65"
          style={{
            background: `radial-gradient(ellipse 52% 95% at 8% 50%, ${readingActiveBook.coverPalette[0]}22, transparent 70%), radial-gradient(ellipse 40% 80% at 92% 20%, ${readingActiveBook.coverPalette[1]}14, transparent 72%)`,
          }}
        />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center gap-3.5">
          <div className="flex items-center gap-3.5 min-w-0 flex-1">
            <div className="shrink-0">
              <BookCover
                title={readingActiveBook.title}
                author={readingActiveBook.author}
                coverUrl={readingActiveBook.coverUrl}
                palette={readingActiveBook.coverPalette}
                size="sm"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2 text-[11px] font-medium">
                <span className="inline-flex items-center gap-1.5 text-[var(--accent-text)]">
                  <Sparkles className="w-3 h-3" />
                  <span>{t('shelf.continueReading')}</span>
                </span>
                <span style={{ color: 'var(--text-muted)' }}>·</span>
                <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                  {readingActiveBook.chapters[readingActiveBook.progress.chapterIndex]?.title ||
                    readingActiveBook.author}
                </span>
              </div>
              <h2 className="font-serif-editorial text-base sm:text-lg font-bold leading-snug truncate">
                {readingActiveBook.title}
              </h2>
              <div className="flex items-center gap-2.5 max-w-md pt-0.5">
                <div
                  role="progressbar"
                  aria-valuenow={readingActiveBook.progress.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={readingActiveBook.title}
                  className="flex-1 h-1.5 rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-subtle)' }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(2, readingActiveBook.progress.percent)}%`,
                      backgroundColor: 'var(--accent)',
                    }}
                  />
                </div>
                <span
                  className="text-[11px] font-medium font-tabular shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {readingActiveBook.progress.percent}%
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openBookReader(readingActiveBook.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white shadow-sm hover:opacity-95 cursor-pointer transition-opacity"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{t('reader.openBtn')}</span>
            </button>
            <button
              type="button"
              onClick={() => playBook(readingActiveBook.id, { autoPlay: true, expandPlayer: true })}
              aria-label={`${t('mini.play')} ${readingActiveBook.title}`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--bg-surface) 80%, transparent)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>{t('mini.play')}</span>
            </button>
          </div>
        </div>
      </div>
    ) : null;

  return (
    <div className="echo-page">
      {/* 1. Compact Workspace Header (desktop sidebar already displays BrandLogo) */}
      <header className="echo-page-header">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2.5">
            <h1 className="font-serif-editorial echo-page-title truncate">
              {t('nav.shelf')}
            </h1>
            <span
              className="hidden sm:inline text-xs font-medium"
              style={{ color: 'var(--text-muted)' }}
            >
              {t('shelf.readingSubtitle')}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenSearch && (
            <button
              type="button"
              onClick={onOpenSearch}
              className="md:hidden echo-btn-secondary !h-9 !px-3 !text-xs"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('app.searchPlaceholder')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className="echo-btn-primary !h-9 !px-3.5 !text-xs"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>{t('shelf.quickImport')}</span>
          </button>

          {onOpenPreferences && (
            <button
              type="button"
              onClick={onOpenPreferences}
              title={t('theme.prefs')}
              aria-label={t('app.prefsAria')}
              className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-xl border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* 2. Continue Last Reading (suppressed when App renders CrossPillarResumeStrip above) */}
      {bookContinueCard && (
        <section aria-label={t('shelf.continueAria')} className="space-y-2.5">
          {bookContinueCard}
        </section>
      )}

      {/* 3. My Bookshelf Section */}
      <section ref={shelfSectionRef} aria-label={t('nav.shelf')} className="space-y-4">
        {/* Unified Frosted Search, Filter, Sort, Density & View Mode Control Bar */}
        <div className="echo-glass-bar rounded-2xl p-2.5 sm:p-3 space-y-2">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
          <div className="no-scrollbar echo-scroll-fade-x flex items-center gap-1.5 overflow-x-auto pb-0.5 pr-5 sm:pr-0 lg:pb-0">
            {filterChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                aria-pressed={filter === chip.id}
                onClick={() => {
                  triggerHaptic('selection');
                  setFilter(chip.id);
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap border cursor-pointer transition-colors ${
                  filter === chip.id ? '' : 'hover:bg-[var(--bg-elevated)]'
                }`}
                style={
                  filter === chip.id
                    ? {
                        backgroundColor: 'var(--accent)',
                        borderColor: 'var(--accent)',
                        color: '#fff',
                      }
                    : {
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }
                }
              >
                {chip.label}
              </button>
            ))}
            {shelfBooks.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const picked = pickRandomBook(shelfBooks, activeBook?.id);
                  if (picked) {
                    openBookReader(picked.id);
                    showToast(t('shelf.luckyPicked', { title: picked.title }), 'info');
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap border cursor-pointer transition-colors hover:bg-[var(--bg-elevated)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--accent-text)',
                }}
              >
                <Sparkles className="w-3 h-3" />
                <span>{t('shelf.luckyPick')}</span>
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto min-w-0">
            <div className="echo-input-wrap !h-9 sm:!h-8 w-full sm:flex-1 lg:w-48 xl:w-56 min-w-0">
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
                placeholder={t('shelf.searchPlaceholder')}
                aria-label={t('shelf.searchAria')}
                className="bg-transparent text-xs sm:text-sm outline-none w-full min-w-0"
                style={{ color: 'var(--text-primary)' }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label={t('shelf.cancel')}
                  className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between sm:justify-start gap-1.5 w-full sm:w-auto">
              <button
                type="button"
                aria-expanded={showAdvancedFilters}
                onClick={() => setShowAdvancedFilters((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer shrink-0 transition-colors hover:bg-[var(--bg-elevated)]"
                style={
                  showAdvancedFilters || statusFilter !== 'all' || sortBy !== 'recent'
                    ? {
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--accent)',
                        color: 'var(--accent-text)',
                      }
                    : {
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }
                }
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>
                  {t(
                    sortBy === 'recent'
                      ? 'shelf.sortRecent'
                      : sortBy === 'added'
                        ? 'shelf.sortAdded'
                        : sortBy === 'title'
                          ? 'shelf.sortTitle'
                          : sortBy === 'progress'
                            ? 'shelf.sortProgress'
                            : 'shelf.sortDuration'
                  )}
                </span>
                {(statusFilter !== 'all' || sortBy !== 'recent') && (
                  <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />
                )}
              </button>

            {/* Batch Mode Toggle */}
            <button
              type="button"
              aria-pressed={batchMode}
              onClick={() => {
                setBatchMode((prev) => !prev);
                setSelectedIds([]);
                setConfirmBatchDelete(false);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer shrink-0 transition-colors"
              style={
                batchMode
                  ? {
                      backgroundColor: 'var(--accent)',
                      borderColor: 'var(--accent)',
                      color: '#fff',
                    }
                  : {
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>{batchMode ? t('shelf.batchExit') : t('shelf.batchManage')}</span>
            </button>

            <div
              className="inline-flex rounded-xl border p-0.5 shrink-0"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <button
                type="button"
                aria-pressed={viewMode === 'grid'}
                onClick={() => setViewMode('grid')}
                aria-label={t('shelf.gridView')}
                className="p-1.5 rounded-lg cursor-pointer"
                style={
                  viewMode === 'grid'
                    ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }
                    : { color: 'var(--text-muted)' }
                }
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'list'}
                onClick={() => setViewMode('list')}
                aria-label={t('shelf.listView')}
                className="p-1.5 rounded-lg cursor-pointer"
                style={
                  viewMode === 'list'
                    ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }
                    : { color: 'var(--text-muted)' }
                }
              >
                <List className="w-4 h-4" />
              </button>
            </div>
            {collections.length === 0 && !showNewCollection && (
              <button
                type="button"
                onClick={() => setShowNewCollection(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-dashed text-xs cursor-pointer hover:border-[var(--accent)] hover:text-[var(--accent-text)] transition-colors shrink-0"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-muted)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('shelf.newCollection')}</span>
              </button>
            )}
            </div>
          </div>
        </div>

        {showAdvancedFilters && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-xs"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: t('shelf.statusAll') },
                  { id: 'reading', label: `${t('shelf.statusReading')} (${readingCount})` },
                  { id: 'unread', label: `${t('shelf.statusUnread')} (${unreadCount})` },
                  { id: 'finished', label: `${t('shelf.statusFinished')} (${finishedCount})` },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  aria-pressed={statusFilter === st.id}
                  onClick={() => {
                    triggerHaptic('selection');
                    setStatusFilter(st.id);
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap border cursor-pointer transition-colors ${
                    statusFilter === st.id ? '' : 'hover:bg-[var(--bg-elevated)]'
                  }`}
                  style={
                    statusFilter === st.id
                      ? {
                          backgroundColor: 'var(--accent-soft)',
                          borderColor: 'var(--accent)',
                          color: 'var(--accent-text)',
                        }
                      : {
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-muted)',
                        }
                  }
                >
                  {st.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs shrink-0"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <ArrowUpDown className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                <select
                  value={sortBy}
                  onChange={(e) => {
                    triggerHaptic('selection');
                    setSortBy(e.target.value as ShelfSortKey);
                  }}
                  aria-label={t('shelf.sortAria')}
                  className="bg-transparent outline-none cursor-pointer text-xs font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <option value="recent">{t('shelf.sortRecent')}</option>
                  <option value="added">{t('shelf.sortAdded')}</option>
                  <option value="title">{t('shelf.sortTitle')}</option>
                  <option value="progress">{t('shelf.sortProgress')}</option>
                  <option value="duration">{t('shelf.sortDuration')}</option>
                </select>
              </div>
              {viewMode === 'grid' && (
                <div
                  className="hidden sm:inline-flex rounded-xl border p-0.5 shrink-0 text-[11px]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  {(
                    [
                      { id: 'large', label: t('shelf.densityLarge') },
                      { id: 'standard', label: t('shelf.densityStandard') },
                      { id: 'compact', label: t('shelf.densityCompact') },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={density === opt.id}
                      onClick={() => handleSetDensity(opt.id)}
                      className="px-2 py-1 rounded-lg font-medium cursor-pointer transition-colors"
                      style={
                        density === opt.id
                          ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }
                          : { color: 'var(--text-muted)' }
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Custom Collections / Booklists Row (only shown when collections exist or creating one) */}
        {(collections.length > 0 || showNewCollection) && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs pt-1 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          <span
            className="inline-flex items-center gap-1 mr-1 font-medium"
            style={{ color: 'var(--text-muted)' }}
          >
            <FolderHeart className="w-3.5 h-3.5 text-[var(--accent-text)]" />
            <span>{t('shelf.collections')}</span>
          </span>
          {collections.map((col) => {
            const count = collectionCountMap.get(col) ?? 0;
            const active = selectedCollection === col;
            return (
              <div
                key={col}
                className="group/col inline-flex items-center rounded-full border transition-colors"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedCollection(active ? null : col)}
                  className="pl-2.5 pr-1 py-1 text-xs font-medium cursor-pointer"
                >
                  {col} ({count})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedCollection === col) setSelectedCollection(null);
                    deleteCollection(col);
                  }}
                  title={t('shelf.deleteCollectionTitle', { name: col })}
                  aria-label={t('shelf.deleteCollectionAria', { name: col })}
                  className="inline-flex items-center justify-center w-6 h-6 mr-0.5 rounded-full opacity-60 hover:opacity-100 hover:bg-[var(--bg-elevated)] focus-visible:opacity-100 transition-opacity cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}

          {showNewCollection ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newCollectionName.trim()) {
                  createCollection(newCollectionName.trim());
                  setNewCollectionName('');
                }
                setShowNewCollection(false);
              }}
              className="inline-flex items-center gap-1"
            >
              <input
                type="text"
                autoFocus
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setShowNewCollection(false);
                    setNewCollectionName('');
                  }
                }}
                placeholder={t('shelf.collectionPlaceholder')}
                aria-label={t('shelf.collectionPlaceholder')}
                className="px-2.5 py-1 rounded-full border text-xs outline-none w-36"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--accent)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="submit"
                className="px-2.5 py-1 rounded-full text-xs font-medium text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {t('shelf.add')}
              </button>
              <button
                type="button"
                aria-label={t('shelf.cancel')}
                onClick={() => {
                  setShowNewCollection(false);
                  setNewCollectionName('');
                }}
                className="p-1 rounded-full cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowNewCollection(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-dashed text-xs cursor-pointer hover:border-[var(--accent)] hover:text-[var(--accent-text)] transition-colors"
              style={{ borderColor: 'var(--border-strong)', color: 'var(--text-muted)' }}
            >
              <Plus className="w-3 h-3" />
              <span>{t('shelf.newCollection')}</span>
            </button>
          )}
        </div>
        )}
        </div>

        {/* Batch Selection Action Bar */}
        {batchMode && (
          <div
            className="rounded-2xl border p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--accent)',
            }}
          >
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={filteredBooks.length === 0}
                onClick={() =>
                  setSelectedIds(
                    allFilteredSelected ? [] : filteredBooks.map((b) => b.id)
                  )
                }
                className="px-2.5 py-1 rounded-lg font-medium cursor-pointer disabled:opacity-40"
                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}
              >
                {allFilteredSelected
                  ? t('shelf.unselectAll')
                  : t('shelf.batchSelectAll')}
              </button>
              <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>
                {t('shelf.batchSelected')} {selectedIds.length} / {filteredBooks.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {collections.length > 0 && (
                <div className="inline-flex items-center gap-1">
                  <select
                    value={effectiveBatchCollection}
                    onChange={(e) => setBatchTargetCollection(e.target.value)}
                    aria-label={t('shelf.collections')}
                    className="px-2 py-1 rounded-lg border text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {collections.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={selectedIds.length === 0 || !effectiveBatchCollection}
                    onClick={() => {
                      if (effectiveBatchCollection) {
                        batchAddBooksToCollection(selectedIds, effectiveBatchCollection);
                        setSelectedIds([]);
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg font-medium text-white cursor-pointer disabled:opacity-40"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    {t('shelf.batchAddToCol')}
                  </button>
                </div>
              )}
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={() => {
                  batchSetFavorite(selectedIds, true);
                  setSelectedIds([]);
                }}
                className="px-2.5 py-1 rounded-lg font-medium cursor-pointer disabled:opacity-40"
                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}
              >
                {t('shelf.batchFav')}
              </button>
              {confirmBatchDelete ? (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      void batchRemoveBooks(selectedIds);
                      setSelectedIds([]);
                      setConfirmBatchDelete(false);
                      setBatchMode(false);
                    }}
                    className="px-2.5 py-1 rounded-lg font-semibold text-white cursor-pointer"
                    style={{ backgroundColor: 'var(--danger)' }}
                  >
                    {t('shelf.batchRemoveConfirm', { n: selectedIds.length })}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmBatchDelete(false)}
                    className="px-2 py-1 rounded-lg cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }}
                  >
                    {t('shelf.cancel')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={selectedIds.length === 0}
                  onClick={() => setConfirmBatchDelete(true)}
                  className="px-2.5 py-1 rounded-lg font-medium cursor-pointer disabled:opacity-40"
                  style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--danger)' }}
                >
                  {t('shelf.batchDelete')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Books Grid / List */}
        {filteredBooks.length === 0 ? (
          <div className="echo-empty-state">
            <div className="flex justify-center opacity-55">
              <BrandLogo size={38} variant="mono" decorative />
            </div>
            <p className="font-semibold text-sm">{t('shelf.emptyTitle')}</p>
            <p className="text-xs max-w-md" style={{ color: 'var(--text-muted)' }}>
              {t('shelf.emptyHint')}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('import')}
                className="echo-btn-primary !h-8 !px-3.5 !text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('shelf.importLocal')}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('discover')}
                className="echo-btn-secondary !h-8 !px-3.5 !text-xs"
              >
                <span>{t('shelf.browsePublic')}</span>
              </button>
              {books.length > 0 &&
                (query || filter !== 'all' || statusFilter !== 'all' || selectedCollection !== null) && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setFilter('all');
                    setStatusFilter('all');
                    setSelectedCollection(null);
                  }}
                  className="echo-btn-secondary !h-8 !px-3.5 !text-xs"
                  style={{ color: 'var(--accent-text)' }}
                >
                  <span>{t('shelf.clearFilters')}</span>
                </button>
              )}
              {books.length === 0 && (
                <button
                  type="button"
                  onClick={restoreSeedBooks}
                  className="echo-btn-secondary !h-8 !px-3.5 !text-xs"
                  style={{ color: 'var(--accent-text)' }}
                >
                  <span>{t('shelf.restoreDemo')}</span>
                </button>
              )}
            </div>
          </div>
        ) : viewMode === 'grid' ? (
          <div className={gridDensityClass}>
            {filteredBooks.map((book) => (
              <BookGridCard
                key={book.id}
                book={book}
                isCurrent={activeBook?.id === book.id}
                isSelected={selectedIdSet.has(book.id)}
                batchMode={batchMode}
                t={t}
                locale={resolvedLocale}
                onPlay={handlePlayBook}
                onRead={openBookReader}
                onEnqueue={enqueueBook}
                onEdit={setEditingBook}
                onToggleFavorite={toggleFavorite}
                onToggleSelect={toggleSelectBook}
                isConfirmingDelete={confirmDeleteId === book.id}
                onRequestDelete={setConfirmDeleteId}
                onConfirmDelete={handleConfirmDelete}
                onCancelDelete={handleCancelDelete}
              />
            ))}
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredBooks.map((book) => (
              <BookListRow
                key={book.id}
                book={book}
                isCurrent={activeBook?.id === book.id}
                isSelected={selectedIdSet.has(book.id)}
                batchMode={batchMode}
                t={t}
                locale={resolvedLocale}
                onPlay={handlePlayBook}
                onRead={openBookReader}
                onEnqueue={enqueueBook}
                onEdit={setEditingBook}
                onToggleFavorite={toggleFavorite}
                onToggleSelect={toggleSelectBook}
                isConfirmingDelete={confirmDeleteId === book.id}
                onRequestDelete={setConfirmDeleteId}
                onConfirmDelete={handleConfirmDelete}
                onCancelDelete={handleCancelDelete}
              />
            ))}
          </div>
        )}
      </section>


      {editingBook && (
        <Suspense fallback={null}>
          <EditBookModal
            key={editingBook.id}
            book={editingBook}
            onClose={handleCloseEditBook}
          />
        </Suspense>
      )}
    </div>
  );
};
