import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  BookOpen,
  CheckSquare,
  FolderHeart,
  Heart,
  LayoutGrid,
  List,
  ListPlus,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { BookCover, getBookModeBadge } from '../components/BookCover';
import { BrandLogo } from '../components/BrandLogo';
import { EditBookModal } from '../components/EditBookModal';
import type { Book, CopyrightStatus } from '../types/book';
import type { I18nKey } from '../i18n';
import { formatDurationHuman, formatRelativeTime } from '../utils/format';

type ShelfFilter = 'all' | 'listening' | 'favorite' | 'local' | 'public';
export type ShelfSortKey = 'recent' | 'added' | 'title' | 'progress' | 'duration';

export function sortBooksList(list: Book[], sortBy: ShelfSortKey): Book[] {
  const copy = [...list];
  if (sortBy === 'recent') {
    return copy.sort((a, b) => (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt));
  }
  if (sortBy === 'added') {
    return copy.sort((a, b) => b.addedAt - a.addedAt);
  }
  if (sortBy === 'title') {
    return copy.sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
  }
  if (sortBy === 'progress') {
    return copy.sort((a, b) => b.progress.percent - a.progress.percent);
  }
  return copy.sort((a, b) => b.totalDurationSec - a.totalDurationSec);
}

const COPYRIGHT_BADGE: Record<CopyrightStatus, { key: I18nKey; tone: string }> = {
  'public-domain': { key: 'shelf.license.publicDomain', tone: 'var(--success)' },
  'cc-licensed': { key: 'shelf.license.cc', tone: 'var(--success)' },
  'personal-local': { key: 'shelf.license.personal', tone: 'var(--text-muted)' },
  'custom-source': { key: 'shelf.license.custom', tone: 'var(--text-muted)' },
};

const LOCAL_KINDS = new Set([
  'local-audio',
  'local-txt',
  'local-epub',
  'local-pdf',
  'local-docx',
  'local-mobi',
  'studio-synthesized',
]);

export const BookshelfView: React.FC = () => {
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
  } = useEchoShelf();

  const [filter, setFilter] = useState<ShelfFilter>('all');
  const [sortBy, setSortBy] = useState<ShelfSortKey>('recent');
  const [selectedCollection, setSelectedCollection] = useState<string | null>(null);
  const [showNewCollection, setShowNewCollection] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingBook, setEditingBook] = useState<Book | null>(null);

  // Batch multi-select mode
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [batchTargetCollection, setBatchTargetCollection] = useState('');

  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = window.setTimeout(() => setConfirmDeleteId(null), 5000);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteId]);

  const filteredBooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = books.filter((b) => {
      if (selectedCollection && !(b.collections ?? []).includes(selectedCollection)) return false;
      if (filter === 'listening' && b.progress.percent === 0 && !b.lastPlayedAt) return false;
      if (filter === 'favorite' && !b.isFavorite) return false;
      if (filter === 'local' && !LOCAL_KINDS.has(b.sourceKind)) return false;
      if (
        filter === 'public' &&
        !['librivox', 'builtin-demo', 'rss', 'audiobookshelf', 'opds', 'custom-provider'].includes(
          b.sourceKind
        )
      ) {
        return false;
      }
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.tags.some((t) => t.toLowerCase().includes(q)) ||
        (b.collections ?? []).some((c) => c.toLowerCase().includes(q))
      );
    });
    return sortBooksList(matched, sortBy);
  }, [books, filter, query, selectedCollection, sortBy]);

  const toggleSelectBook = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const filterChips: { id: ShelfFilter; label: string }[] = [
    { id: 'all', label: `${t('shelf.filterAll')} (${books.length})` },
    { id: 'listening', label: t('shelf.filterListening') },
    { id: 'favorite', label: t('shelf.filterFavorite') },
    { id: 'local', label: t('shelf.filterLocal') },
    { id: 'public', label: t('shelf.filterPublic') },
  ];

  return (
    <div className="space-y-5">
      {/* Compact Continue Listening Strip (Space-efficient Hero) */}
      {activeBook && (
        <section
          aria-label={t('shelf.continueAria')}
          className="rounded-2xl border px-4 py-2.5 sm:px-5 sm:py-3 relative overflow-hidden"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-3.5 sm:gap-4">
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
                  <span className="inline-flex items-center gap-1 text-[var(--accent)]">
                    <Sparkles className="w-3 h-3" />
                    <span>{isPlaying ? t('shelf.playing') : t('shelf.resume')}</span>
                  </span>
                  <span style={{ color: 'var(--text-muted)' }}>·</span>
                  <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                    {activeBook.chapters[activeBook.progress.chapterIndex]?.title ||
                      activeBook.author}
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
                        backgroundColor: 'var(--accent)',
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
                onClick={openImmersivePlayer}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span className="hidden md:inline">{t('shelf.transcript')}</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          {filterChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setFilter(chip.id)}
              className="px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors"
              style={
                filter === chip.id
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }
              }
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl border flex-1 min-w-[160px] md:w-52"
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
          const count = books.filter((b) => (b.collections ?? []).includes(col)).length;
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
        <div className="shelf-grid">
          {filteredBooks.map((book) => {
            const isCurrent = activeBook?.id === book.id;
            const isSelected = selectedIds.includes(book.id);
            const cr = book.copyrightStatus ? COPYRIGHT_BADGE[book.copyrightStatus] : null;
            return (
              <article
                key={book.id}
                className="group book-card-hover rounded-2xl border p-3 flex flex-col relative"
                style={{
                  backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor:
                    isSelected || isCurrent ? 'var(--accent)' : 'var(--border-subtle)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                {batchMode && (
                  <button
                    type="button"
                    onClick={() => toggleSelectBook(book.id)}
                    aria-label={isSelected ? t('shelf.unselectBook') : t('shelf.selectBook')}
                    className="absolute top-2 left-2 z-20 w-7 h-7 rounded-lg flex items-center justify-center shadow cursor-pointer"
                    style={{
                      backgroundColor: isSelected ? 'var(--accent)' : 'var(--bg-surface)',
                      color: isSelected ? '#fff' : 'var(--text-secondary)',
                    }}
                  >
                    {isSelected ? (
                      <CheckSquare className="w-4 h-4" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    batchMode
                      ? toggleSelectBook(book.id)
                      : playBook(book.id, { autoPlay: true, expandPlayer: true })
                  }
                  aria-label={
                    batchMode
                      ? isSelected
                        ? t('shelf.unselectBook')
                        : t('shelf.selectBook')
                      : t('shelf.playAria', { title: book.title })
                  }
                  className="relative cursor-pointer block w-full text-left"
                >
                  <BookCover
                    title={book.title}
                    author={book.author}
                    coverUrl={book.coverUrl}
                    palette={book.coverPalette}
                    modeBadge={getBookModeBadge(book)}
                    locale={resolvedLocale}
                  />
                  {/* Hover Play Overlay */}
                  <div className="absolute inset-0 rounded-xl bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center">
                    <div
                      className="w-11 h-11 rounded-full flex items-center justify-center text-white opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100 transition-all shadow-lg"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    </div>
                  </div>
                </button>

                <div className="mt-2.5 flex-1 flex flex-col">
                  <h3 className="font-semibold text-sm leading-snug line-clamp-2">
                    <button
                      type="button"
                      onClick={() => playBook(book.id, { autoPlay: true, expandPlayer: true })}
                      className="text-left cursor-pointer hover:text-[var(--accent)] transition-colors"
                    >
                      {book.title}
                    </button>
                  </h3>
                  <div className="flex items-center justify-between gap-1.5 mt-1">
                    <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                      {book.author}
                    </p>
                    {cr && (
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded shrink-0"
                        style={{ backgroundColor: 'var(--bg-elevated)', color: cr.tone }}
                      >
                        {t(cr.key)}
                      </span>
                    )}
                  </div>
                  {book.collections && book.collections.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {book.collections.slice(0, 2).map((col) => (
                        <span
                          key={col}
                          className="text-[10px] px-1.5 py-0.5 rounded-full"
                          style={{
                            backgroundColor: 'var(--accent-soft)',
                            color: 'var(--accent)',
                          }}
                        >
                          {col}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Mini Progress Bar */}
                  <div className="mt-auto pt-2.5 space-y-2">
                    <div
                      className="flex items-center justify-between text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span>
                        {t('shelf.chaptersUnit', { n: book.chapters.length })} ·{' '}
                        {formatDurationHuman(book.totalDurationSec, resolvedLocale)}
                      </span>
                      <span>{book.progress.percent}%</span>
                    </div>
                    <div
                      className="h-1.5 w-full rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--bg-subtle)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${book.progress.percent}%`,
                          backgroundColor: 'var(--accent)',
                        }}
                      />
                    </div>

                    <div className="flex items-center justify-between pt-0.5">
                      <span className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {formatRelativeTime(book.lastPlayedAt, resolvedLocale)}
                      </span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => enqueueBook(book.id)}
                          className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                          title={t('shelf.addQueueTitle')}
                          aria-label={t('shelf.addQueueAria', { title: book.title })}
                        >
                          <ListPlus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingBook(book)}
                          className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                          title={t('shelf.editTitle')}
                          aria-label={t('shelf.editAria', { title: book.title })}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleFavorite(book.id)}
                          className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                          style={{ color: book.isFavorite ? '#DC4C4C' : 'var(--text-muted)' }}
                          title={book.isFavorite ? t('shelf.unfavorite') : t('shelf.favorite')}
                          aria-label={book.isFavorite ? t('shelf.unfavorite') : t('shelf.favorite')}
                        >
                          <Heart
                            className={`w-3.5 h-3.5 ${book.isFavorite ? 'fill-current' : ''}`}
                          />
                        </button>
                        {confirmDeleteId === book.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                void removeBook(book.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-0.5 rounded text-[10px] font-medium bg-red-600 text-white cursor-pointer"
                            >
                              {t('shelf.confirm')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-0.5 rounded text-[10px] cursor-pointer"
                              style={{
                                backgroundColor: 'var(--bg-elevated)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {t('shelf.cancel')}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(book.id)}
                            className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                            title={t('shelf.removeTitle')}
                            aria-label={t('shelf.removeAria', { title: book.title })}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredBooks.map((book) => {
            const isCurrent = activeBook?.id === book.id;
            const cr = book.copyrightStatus ? COPYRIGHT_BADGE[book.copyrightStatus] : null;
            return (
              <article
                key={book.id}
                className="rounded-2xl border p-3.5 flex items-center gap-4 transition-colors"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: isCurrent ? 'var(--accent)' : 'var(--border-subtle)',
                }}
              >
                <BookCover
                  title={book.title}
                  author={book.author}
                  coverUrl={book.coverUrl}
                  palette={book.coverPalette}
                  size="sm"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold text-sm sm:text-base truncate">
                      <button
                        type="button"
                        onClick={() => playBook(book.id, { autoPlay: true, expandPlayer: true })}
                        className="text-left cursor-pointer hover:text-[var(--accent)]"
                      >
                        {book.title}
                      </button>
                    </h3>
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] shrink-0"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {t('shelf.chaptersUnit', { n: book.chapters.length })}
                    </span>
                    {cr && (
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] shrink-0"
                        style={{ backgroundColor: 'var(--bg-elevated)', color: cr.tone }}
                      >
                        {t(cr.key)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {book.author} · {formatDurationHuman(book.totalDurationSec, resolvedLocale)} ·{' '}
                    {t('shelf.lastPlayed')}
                    {formatRelativeTime(book.lastPlayedAt, resolvedLocale)}
                  </p>
                  <div className="mt-2 flex items-center gap-3 max-w-sm">
                    <div
                      className="flex-1 h-1.5 rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--bg-subtle)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${book.progress.percent}%`,
                          backgroundColor: 'var(--accent)',
                        }}
                      />
                    </div>
                    <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {book.progress.percent}%
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => enqueueBook(book.id)}
                    className="p-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                    title={t('shelf.addQueueTitle')}
                    aria-label={t('shelf.addQueueAria', { title: book.title })}
                  >
                    <ListPlus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingBook(book)}
                    className="p-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                    title={t('shelf.editInfoTitle')}
                    aria-label={t('shelf.editAria', { title: book.title })}
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleFavorite(book.id)}
                    className="p-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer"
                    style={{ color: book.isFavorite ? '#DC4C4C' : 'var(--text-muted)' }}
                    title={book.isFavorite ? t('shelf.unfavorite') : t('shelf.favorite')}
                    aria-label={book.isFavorite ? t('shelf.unfavorite') : t('shelf.favorite')}
                  >
                    <Heart className={`w-4 h-4 ${book.isFavorite ? 'fill-current' : ''}`} />
                  </button>
                  {confirmDeleteId === book.id ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          void removeBook(book.id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-red-600 text-white cursor-pointer"
                      >
                        {t('shelf.confirmDelete')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1.5 rounded-lg text-xs cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {t('shelf.cancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(book.id)}
                      className="p-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                      title={t('shelf.removeTitle')}
                      aria-label={t('shelf.removeAria', { title: book.title })}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => playBook(book.id, { autoPlay: true, expandPlayer: true })}
                    aria-label={t('shelf.listenBookAria', { title: book.title })}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span className="hidden sm:inline">{t('shelf.listen')}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editingBook && (
        <EditBookModal
          key={editingBook.id}
          book={editingBook}
          onClose={() => setEditingBook(null)}
        />
      )}
    </div>
  );
};
