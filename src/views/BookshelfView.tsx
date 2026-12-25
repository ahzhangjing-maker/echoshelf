import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Headphones,
  Heart,
  LayoutGrid,
  List,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { BookCover, getBookModeBadge } from '../components/BookCover';
import { EditBookModal } from '../components/EditBookModal';
import type { Book } from '../types/book';
import { formatDurationHuman, formatRelativeTime } from '../utils/format';

type ShelfFilter = 'all' | 'listening' | 'favorite' | 'local' | 'public';

export const BookshelfView: React.FC = () => {
  const {
    books,
    activeBook,
    isPlaying,
    playBook,
    toggleFavorite,
    removeBook,
    restoreSeedBooks,
    setActiveTab,
    setIsPlayerExpanded,
  } = useEchoShelf();

  const [filter, setFilter] = useState<ShelfFilter>('all');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingBook, setEditingBook] = useState<Book | null>(null);

  // Auto-reset delete confirmation after 5s so touch users never stay stuck in confirm state
  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = window.setTimeout(() => setConfirmDeleteId(null), 5000);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteId]);

  const filteredBooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return books.filter((b) => {
      if (filter === 'listening' && b.progress.percent === 0 && !b.lastPlayedAt) return false;
      if (filter === 'favorite' && !b.isFavorite) return false;
      if (
        filter === 'local' &&
        !['local-audio', 'local-txt', 'local-epub'].includes(b.sourceKind)
      ) {
        return false;
      }
      if (
        filter === 'public' &&
        !['librivox', 'builtin-demo', 'rss', 'custom-provider'].includes(b.sourceKind)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [books, filter, query]);

  const filterChips: { id: ShelfFilter; label: string }[] = [
    { id: 'all', label: `全部 (${books.length})` },
    { id: 'listening', label: '最近收听' },
    { id: 'favorite', label: '我的收藏' },
    { id: 'local', label: '本地导入' },
    { id: 'public', label: '公版 / 订阅' },
  ];

  return (
    <div className="space-y-6 pb-32">
      {/* Hero: Continue Listening Card */}
      {activeBook && (
        <section
          className="rounded-3xl border p-5 sm:p-6 relative overflow-hidden"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
            <div className="w-24 sm:w-28 shrink-0">
              <BookCover
                title={activeBook.title}
                author={activeBook.author}
                coverUrl={activeBook.coverUrl}
                palette={activeBook.coverPalette}
                modeBadge={getBookModeBadge(activeBook)}
              />
            </div>

            <div className="flex-1 min-w-0 space-y-2.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isPlaying ? '正在播放中' : '继续上次收听'}</span>
              </div>
              <h2 className="font-serif-editorial text-xl sm:text-2xl font-bold leading-snug truncate">
                {activeBook.title}
              </h2>
              <p className="text-xs sm:text-sm line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                {activeBook.chapters[activeBook.progress.chapterIndex]?.title || activeBook.description}
              </p>

              {/* Progress bar */}
              <div className="flex items-center gap-3 pt-1 max-w-md">
                <div
                  className="flex-1 h-2 rounded-full overflow-hidden"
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
                <span className="text-xs font-medium shrink-0" style={{ color: 'var(--text-muted)' }}>
                  已听 {activeBook.progress.percent}%
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    playBook(activeBook.id, { autoPlay: true, expandPlayer: true })
                  }
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white shadow-sm hover:opacity-95 cursor-pointer transition-opacity"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{isPlaying ? '打开沉浸听书台' : '继续听书'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPlayerExpanded(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <BookOpen className="w-4 h-4" />
                  <span>查看文稿与目录</span>
                </button>
              </div>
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

        <div className="flex items-center gap-2">
          <div
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl border flex-1 md:w-60"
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
              placeholder="搜索书名、作者或标签..."
              className="bg-transparent text-sm outline-none w-full"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>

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
              aria-label="网格视图"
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
              aria-label="列表视图"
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

      {/* Books Grid / List */}
      {filteredBooks.length === 0 ? (
        <div
          className="rounded-3xl border p-10 text-center space-y-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Headphones className="w-10 h-10 mx-auto opacity-30" />
          <p className="font-medium">这里还没有匹配的书籍</p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            你可以拖拽本地 MP3/M4B/TXT/EPUB 进来，或去「发现」页免费添加 LibriVox 公版经典有声书。
          </p>
          <div className="flex items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => setActiveTab('import')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Plus className="w-4 h-4" />
              <span>导入本地书籍</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('discover')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium border cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <span>浏览公版书库</span>
            </button>
            {books.length === 0 && (
              <button
                type="button"
                onClick={restoreSeedBooks}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium border cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--accent)' }}
              >
                <span>恢复公版示例书</span>
              </button>
            )}
          </div>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5">
          {filteredBooks.map((book) => {
            const isCurrent = activeBook?.id === book.id;
            return (
              <div
                key={book.id}
                className="group rounded-2xl border p-3 flex flex-col transition-all hover:-translate-y-0.5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: isCurrent ? 'var(--accent)' : 'var(--border-subtle)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                <div
                  onClick={() => playBook(book.id, { autoPlay: true, expandPlayer: true })}
                  className="relative cursor-pointer"
                >
                  <BookCover
                    title={book.title}
                    author={book.author}
                    coverUrl={book.coverUrl}
                    palette={book.coverPalette}
                    modeBadge={getBookModeBadge(book)}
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
                </div>

                <div className="mt-3 flex-1 flex flex-col">
                  <h3
                    onClick={() => playBook(book.id, { autoPlay: true, expandPlayer: true })}
                    className="font-semibold text-sm leading-snug line-clamp-2 cursor-pointer hover:text-[var(--accent)] transition-colors"
                  >
                    {book.title}
                  </h3>
                  <p className="text-xs truncate mt-1" style={{ color: 'var(--text-muted)' }}>
                    {book.author}
                  </p>

                  {/* Mini Progress Bar */}
                  <div className="mt-auto pt-3 space-y-2">
                    <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      <span>{book.chapters.length} 章 · {formatDurationHuman(book.totalDurationSec)}</span>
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

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {formatRelativeTime(book.lastPlayedAt)}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditingBook(book)}
                          className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                          title="编辑书名、作者与封面"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleFavorite(book.id)}
                          className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                          style={{ color: book.isFavorite ? '#DC4C4C' : 'var(--text-muted)' }}
                          title={book.isFavorite ? '取消收藏' : '收藏'}
                        >
                          <Heart className={`w-3.5 h-3.5 ${book.isFavorite ? 'fill-current' : ''}`} />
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
                              确认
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
                              取消
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(book.id)}
                            className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                            title="移出书架"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredBooks.map((book) => {
            const isCurrent = activeBook?.id === book.id;
            return (
              <div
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
                  <div className="flex items-center gap-2">
                    <h3
                      onClick={() => playBook(book.id, { autoPlay: true, expandPlayer: true })}
                      className="font-semibold text-sm sm:text-base truncate cursor-pointer hover:text-[var(--accent)]"
                    >
                      {book.title}
                    </h3>
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] shrink-0"
                      style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                    >
                      {book.chapters.length} 章
                    </span>
                  </div>
                  <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {book.author} · {formatDurationHuman(book.totalDurationSec)} · 上次收听：
                    {formatRelativeTime(book.lastPlayedAt)}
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
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditingBook(book)}
                    className="p-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                    title="编辑书籍信息"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleFavorite(book.id)}
                    className="p-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer"
                    style={{ color: book.isFavorite ? '#DC4C4C' : 'var(--text-muted)' }}
                    title={book.isFavorite ? '取消收藏' : '收藏'}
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
                        确认删除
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
                        取消
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(book.id)}
                      className="p-2 rounded-xl hover:bg-[var(--bg-elevated)] cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                      title="移出书架"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => playBook(book.id, { autoPlay: true, expandPlayer: true })}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span className="hidden sm:inline">收听</span>
                  </button>
                </div>
              </div>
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
