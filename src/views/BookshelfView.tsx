import type React from 'react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  BookOpen,
  CheckSquare,
  Disc3,
  FolderHeart,
  FolderPlus,
  LayoutGrid,
  List,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { BookCover } from '../components/BookCover';
import { BrandLogo } from '../components/BrandLogo';
import type { Book } from '../types/book';
import { hasReadableText } from '../reader/readerLight';
import { BookGridCard, BookListRow } from './bookshelf/BookCards';
import { HomeDiscoverySections } from './bookshelf/HomeDiscoverySections';

const EditBookModal = lazy(() =>
  import('../components/EditBookModal').then((m) => ({ default: m.EditBookModal }))
);

type ShelfFilter = 'all' | 'readable' | 'listening' | 'favorite' | 'local' | 'public';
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

const LOCAL_KINDS = new Set([
  'local-audio',
  'local-txt',
  'local-epub',
  'local-pdf',
  'local-docx',
  'local-mobi',
  'studio-synthesized',
]);

const PUBLIC_KINDS = new Set([
  'librivox',
  'builtin-demo',
  'rss',
  'audiobookshelf',
  'opds',
  'custom-provider',
]);

export interface BookshelfViewProps {
  onOpenSearch?: () => void;
  onOpenPreferences?: () => void;
}

export const BookshelfView: React.FC<BookshelfViewProps> = ({
  onOpenSearch,
  onOpenPreferences,
}) => {
  const {
    books,
    collections,
    activeBook,
    isPlaying,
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
    openImmersivePlayer,
    openBookReader,
  } = useEchoShelf();

  const {
    currentTrack: currentMusicTrack,
    isPlaying: isMusicPlaying,
    lastPlayedAt: musicLastPlayedAt,
    togglePlayPause: toggleMusicPlayPause,
    openImmersive: openMusicImmersive,
  } = useMusicPlayer();

  const shelfSectionRef = useRef<HTMLElement | null>(null);
  const [filter, setFilter] = useState<ShelfFilter>('all');
  const [sortBy, setSortBy] = useState<ShelfSortKey>('recent');
  const [selectedCollection, setSelectedCollection] = useState<string | null>(null);
  const [showNewCollection, setShowNewCollection] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [density, setDensity] = useState<ShelfDensity>(() => loadShelfDensity());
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

  const filteredBooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = books.filter((b) => {
      if (selectedCollection && !(b.collections ?? []).includes(selectedCollection)) return false;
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
  }, [books, filter, query, selectedCollection, sortBy]);

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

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

  const scrollToShelf = useCallback(() => {
    shelfSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const handleViewMoreListening = useCallback(() => {
    setFilter('listening');
    setSortBy('recent');
    setSelectedCollection(null);
    scrollToShelf();
  }, [scrollToShelf]);

  const handleViewMoreAdded = useCallback(() => {
    setFilter('all');
    setSortBy('added');
    setSelectedCollection(null);
    scrollToShelf();
  }, [scrollToShelf]);

  const { readableCount, collectionCountMap } = useMemo(() => {
    let readable = 0;
    const counts = new Map<string, number>();
    for (let i = 0; i < books.length; i++) {
      const book = books[i];
      if (hasReadableText(book)) readable++;
      const cols = book.collections;
      if (cols) {
        for (let j = 0; j < cols.length; j++) {
          const col = cols[j];
          counts.set(col, (counts.get(col) ?? 0) + 1);
        }
      }
    }
    return { readableCount: readable, collectionCountMap: counts };
  }, [books]);

  const activeBookReadable = useMemo(
    () => (activeBook ? hasReadableText(activeBook) : false),
    [activeBook]
  );

  const filterChips: { id: ShelfFilter; label: string }[] = [
    { id: 'all', label: `${t('shelf.filterAll')} (${books.length})` },
    { id: 'readable', label: `${t('shelf.filterReadable')} (${readableCount})` },
    { id: 'listening', label: t('shelf.filterListening') },
    { id: 'favorite', label: t('shelf.filterFavorite') },
    { id: 'local', label: t('shelf.filterLocal') },
    { id: 'public', label: t('shelf.filterPublic') },
  ];

  // Prioritize whichever media was active most recently in "Continue Last"
  const bookActivityTs = activeBook ? (activeBook.lastPlayedAt ?? activeBook.addedAt) : 0;
  const musicIsPrimaryContinue =
    Boolean(currentMusicTrack) &&
    (isMusicPlaying || (!isPlaying && (!activeBook || musicLastPlayedAt > bookActivityTs)));

  const gridDensityClass =
    density === 'large'
      ? 'shelf-grid-large'
      : density === 'compact'
        ? 'shelf-grid-compact'
        : 'shelf-grid-standard';

  const bookContinueCard = activeBook ? (
    <div
      className="rounded-2xl border px-4 py-3 sm:px-5 sm:py-3.5 relative overflow-hidden flex flex-col justify-between gap-3"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: isPlaying
          ? 'color-mix(in srgb, var(--accent) 40%, var(--border-subtle))'
          : 'var(--border-subtle)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      {isPlaying && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[2px]"
          style={{
            background: 'linear-gradient(90deg, var(--accent) 0%, var(--brand-coral) 100%)',
          }}
        />
      )}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3.5">
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div className="shrink-0">
            <BookCover
              title={activeBook.title}
              author={activeBook.author}
              coverUrl={activeBook.coverUrl}
              palette={activeBook.coverPalette}
              size="sm"
            />
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 text-[11px] font-medium">
              <span className="inline-flex items-center gap-1.5 text-[var(--accent)]">
                {isPlaying ? (
                  <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
                    <span className="w-[2px] h-2.5 rounded-full bg-[var(--brand-coral)] animate-eq-1" />
                    <span className="w-[2px] h-3 rounded-full bg-[var(--accent)] animate-eq-2" />
                    <span className="w-[2px] h-2 rounded-full bg-[var(--brand-coral)] animate-eq-3" />
                  </span>
                ) : (
                  <Sparkles className="w-3 h-3" />
                )}
                <span>{isPlaying ? t('shelf.playing') : t('shelf.resume')}</span>
              </span>
              <span style={{ color: 'var(--text-muted)' }}>·</span>
              <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                {activeBook.chapters[activeBook.progress.chapterIndex]?.title || activeBook.author}
              </span>
            </div>

            <h2 className="font-serif-editorial text-base sm:text-lg font-bold leading-snug truncate">
              {activeBook.title}
            </h2>

            <div className="flex items-center gap-2.5 max-w-md pt-0.5">
              <div
                className="flex-1 h-1.5 rounded-full overflow-hidden"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(2, activeBook.progress.percent)}%`,
                    background: 'linear-gradient(90deg, var(--accent) 0%, var(--brand-coral) 100%)',
                  }}
                />
              </div>
              <span
                className="text-[11px] font-medium font-tabular shrink-0"
                style={{ color: 'var(--text-muted)' }}
              >
                {activeBook.progress.percent}%
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => playBook(activeBook.id, { autoPlay: true, expandPlayer: true })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white shadow-sm hover:opacity-95 cursor-pointer transition-opacity"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{isPlaying ? t('shelf.enterPlayer') : t('shelf.continueListen')}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              activeBookReadable ? openBookReader(activeBook.id) : openImmersivePlayer()
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span className="hidden md:inline">
              {activeBookReadable ? t('reader.openBtn') : t('shelf.transcript')}
            </span>
          </button>
        </div>
      </div>
    </div>
  ) : null;

  const musicContinueCard = currentMusicTrack ? (
    <div
      className="rounded-2xl border px-4 py-3 sm:px-5 sm:py-3.5 relative overflow-hidden flex items-center justify-between gap-3"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: isMusicPlaying
          ? 'color-mix(in srgb, var(--brand-coral) 45%, var(--border-subtle))'
          : 'var(--border-subtle)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      {isMusicPlaying && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[2px]"
          style={{
            background: 'linear-gradient(90deg, var(--brand-coral) 0%, var(--accent) 100%)',
          }}
        />
      )}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <button
          type="button"
          onClick={openMusicImmersive}
          className="shrink-0 cursor-pointer hover:scale-105 transition-transform"
          aria-label={currentMusicTrack.title}
        >
          {currentMusicTrack.coverUrl ? (
            <img
              src={currentMusicTrack.coverUrl}
              alt={currentMusicTrack.title}
              className="w-12 h-12 rounded-xl object-cover border"
              style={{ borderColor: 'var(--border-subtle)' }}
            />
          ) : (
            <div
              className="w-12 h-12 rounded-xl flex items-center justify-center"
              style={{
                backgroundColor: 'var(--brand-coral-soft)',
                color: 'var(--brand-coral)',
              }}
            >
              <Disc3 className={`w-6 h-6 ${isMusicPlaying ? 'animate-spin' : ''}`} />
            </div>
          )}
        </button>

        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium">
            <Music className="w-3 h-3 shrink-0" style={{ color: 'var(--brand-coral)' }} />
            <span style={{ color: 'var(--brand-coral)' }}>{t('shelf.continueMusic')}</span>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('music')}
            className="block w-full text-left font-serif-editorial text-sm sm:text-base font-bold truncate hover:text-[var(--brand-coral)] transition-colors cursor-pointer"
          >
            {currentMusicTrack.title}
          </button>
          <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
            {currentMusicTrack.artist}
            {currentMusicTrack.album ? ` · ${currentMusicTrack.album}` : ''}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => toggleMusicPlayPause()}
          aria-label={isMusicPlaying ? t('mini.pause') : t('mini.play')}
          className="w-9 h-9 rounded-full flex items-center justify-center text-white shadow-sm hover:scale-105 active:scale-95 transition-transform cursor-pointer"
          style={{ backgroundColor: 'var(--brand-coral)' }}
        >
          {isMusicPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>
      </div>
    </div>
  ) : null;

  return (
    <div className="space-y-6">
      {/* 1. Top Brand & Quick Workspace Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 pb-1">
        <div className="flex items-center gap-3 min-w-0">
          <BrandLogo size={34} className="hidden sm:inline-flex shrink-0" decorative />
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <h1 className="font-serif-editorial text-xl sm:text-2xl font-bold tracking-tight truncate">
                {t('nav.shelf')}
              </h1>
              <span
                className="hidden sm:inline text-xs font-medium"
                style={{ color: 'var(--text-muted)' }}
              >
                {t('app.subtitle')}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenSearch && (
            <button
              type="button"
              onClick={onOpenSearch}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:border-[var(--accent)] transition-colors"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('app.searchPlaceholder')}</span>
              <kbd
                className="hidden sm:inline text-[10px] px-1.5 py-0.5 rounded font-mono"
                style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
              >
                ⌘K
              </kbd>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer hover:opacity-95 transition-opacity"
            style={{ backgroundColor: 'var(--accent)' }}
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
              className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-xl border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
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

      {/* 2. Continue Last Reading / Listening / Music */}
      {(bookContinueCard || musicContinueCard) && (
        <section aria-label={t('shelf.continueAria')} className="space-y-2.5">
          {bookContinueCard && musicContinueCard ? (
            <div
              className={`grid grid-cols-1 gap-3 ${
                musicIsPrimaryContinue
                  ? 'lg:grid-cols-[1.2fr_1.6fr]'
                  : 'lg:grid-cols-[1.6fr_1fr]'
              }`}
            >
              {musicIsPrimaryContinue ? (
                <>
                  {musicContinueCard}
                  {bookContinueCard}
                </>
              ) : (
                <>
                  {bookContinueCard}
                  {musicContinueCard}
                </>
              )}
            </div>
          ) : (
            bookContinueCard || musicContinueCard
          )}
        </section>
      )}

      {/* 3. My Bookshelf Section */}
      <section ref={shelfSectionRef} aria-label={t('nav.shelf')} className="space-y-4">
        {/* Search, Filter, Sort, Density & View Mode Toolbar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
            {filterChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilter(chip.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap border cursor-pointer transition-colors ${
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
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl border flex-1 min-w-[150px] md:w-48 transition-colors focus-within:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('shelf.searchPlaceholder')}
                aria-label={t('shelf.searchAria')}
                className="bg-transparent text-sm outline-none w-full"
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

            {/* Sort dropdown */}
            <div
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs shrink-0"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <ArrowUpDown className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ShelfSortKey)}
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

            {/* Cover Density Toggle (Large / Standard / Compact) — Grid mode */}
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
                    onClick={() => handleSetDensity(opt.id)}
                    className="px-2 py-1 rounded-lg font-medium cursor-pointer transition-colors"
                    style={
                      density === opt.id
                        ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                        : { color: 'var(--text-muted)' }
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {/* Batch Mode Toggle */}
            <button
              type="button"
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
                onClick={() => setViewMode('grid')}
                aria-label={t('shelf.gridView')}
                className="p-1.5 rounded-lg cursor-pointer"
                style={
                  viewMode === 'grid'
                    ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                    : { color: 'var(--text-muted)' }
                }
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label={t('shelf.listView')}
                className="p-1.5 rounded-lg cursor-pointer"
                style={
                  viewMode === 'list'
                    ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                    : { color: 'var(--text-muted)' }
                }
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Custom Collections / Booklists Row */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span
            className="inline-flex items-center gap-1 mr-1 font-medium"
            style={{ color: 'var(--text-muted)' }}
          >
            <FolderHeart className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>{t('shelf.collections')}</span>
          </span>
          {collections.map((col) => {
            const count = collectionCountMap.get(col) ?? 0;
            const active = selectedCollection === col;
            return (
              <div
                key={col}
                className="inline-flex items-center rounded-full border transition-colors"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  color: active ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setSelectedCollection(active ? null : col)}
                  className="px-2.5 py-1 text-xs font-medium cursor-pointer"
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
                  className="pr-2 pl-0.5 py-1 opacity-50 hover:opacity-100 cursor-pointer"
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
                placeholder={t('shelf.collectionPlaceholder')}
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
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-dashed text-xs cursor-pointer hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
              style={{ borderColor: 'var(--border-strong)', color: 'var(--text-muted)' }}
            >
              <Plus className="w-3 h-3" />
              <span>{t('shelf.newCollection')}</span>
            </button>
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
                onClick={() =>
                  setSelectedIds(
                    selectedIds.length === filteredBooks.length
                      ? []
                      : filteredBooks.map((b) => b.id)
                  )
                }
                className="px-2.5 py-1 rounded-lg font-medium cursor-pointer"
                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}
              >
                {selectedIds.length === filteredBooks.length
                  ? t('shelf.unselectAll')
                  : t('shelf.batchSelectAll')}
              </button>
              <span className="font-semibold" style={{ color: 'var(--accent)' }}>
                {t('shelf.batchSelected')} {selectedIds.length} / {filteredBooks.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {collections.length > 0 && (
                <div className="inline-flex items-center gap-1">
                  <select
                    value={batchTargetCollection || collections[0]}
                    onChange={(e) => setBatchTargetCollection(e.target.value)}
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
                    disabled={selectedIds.length === 0}
                    onClick={() => {
                      const targetCol = batchTargetCollection || collections[0];
                      if (targetCol) {
                        batchAddBooksToCollection(selectedIds, targetCol);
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
                    className="px-2.5 py-1 rounded-lg font-semibold bg-red-600 text-white cursor-pointer"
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
                  className="px-2.5 py-1 rounded-lg font-medium text-red-600 cursor-pointer disabled:opacity-40"
                  style={{ backgroundColor: 'var(--bg-surface)' }}
                >
                  {t('shelf.batchDelete')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Books Grid / List */}
        {filteredBooks.length === 0 ? (
          <div
            className="rounded-3xl border p-10 text-center space-y-3"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex justify-center opacity-50">
              <BrandLogo size={46} variant="mono" decorative />
            </div>
            <p className="font-medium">{t('shelf.emptyTitle')}</p>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('shelf.emptyHint')}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActiveTab('import')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Plus className="w-4 h-4" />
                <span>{t('shelf.importLocal')}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('discover')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium border cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <span>{t('shelf.browsePublic')}</span>
              </button>
              {books.length === 0 && (
                <button
                  type="button"
                  onClick={restoreSeedBooks}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium border cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--accent)' }}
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
                t={t}
                locale={resolvedLocale}
                onPlay={handlePlayBook}
                onRead={openBookReader}
                onEnqueue={enqueueBook}
                onEdit={setEditingBook}
                onToggleFavorite={toggleFavorite}
                isConfirmingDelete={confirmDeleteId === book.id}
                onRequestDelete={setConfirmDeleteId}
                onConfirmDelete={handleConfirmDelete}
                onCancelDelete={handleCancelDelete}
              />
            ))}
          </div>
        )}
      </section>

      {/* 4. Recently Listened, 5. Music Space Preview, 6. Recently Added */}
      <HomeDiscoverySections
        books={books}
        activeBookId={activeBook?.id ?? null}
        isBookPlaying={isPlaying}
        t={t}
        onPlayBook={handlePlayBook}
        onReadBook={openBookReader}
        onViewMoreListening={handleViewMoreListening}
        onViewMoreAdded={handleViewMoreAdded}
        onNavigateTab={setActiveTab}
      />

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
