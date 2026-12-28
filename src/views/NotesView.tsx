import type React from 'react';
import { useMemo, useState } from 'react';
import {
  Bookmark,
  Copy,
  Download,
  Play,
  Search,
  Share2,
  Trash2,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { exportNotesToMarkdown, formatTime } from '../utils/format';
import { copyTextToClipboard, exportTextFile } from '../utils/exportHelper';
import { QuoteCardModal, type QuoteCardPayload } from '../components/QuoteCardModal';

export const NotesView: React.FC = () => {
  const { notes, books, deleteNote, jumpToNote, showToast, resolvedLocale } = useEchoShelf();
  const isEn = resolvedLocale === 'en';
  const [selectedBookId, setSelectedBookId] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [quoteCard, setQuoteCard] = useState<QuoteCardPayload | null>(null);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes.filter((n) => {
      if (selectedBookId !== 'all' && n.bookId !== selectedBookId) return false;
      if (!q) return true;
      return (
        n.bookTitle.toLowerCase().includes(q) ||
        n.excerpt.toLowerCase().includes(q) ||
        n.note.toLowerCase().includes(q) ||
        (n.tag && n.tag.toLowerCase().includes(q))
      );
    });
  }, [notes, query, selectedBookId]);

  const handleExportMarkdown = async () => {
    if (filteredNotes.length === 0) {
      showToast(isEn ? 'No bookmarks to export yet' : '当前没有可导出的书签笔记');
      return;
    }
    const md = exportNotesToMarkdown(filteredNotes);
    const filename = `echoshelf-notes-${new Date().toISOString().slice(0, 10)}.md`;
    const result = await exportTextFile(filename, md, 'text/markdown;charset=utf-8');
    if (result === 'cancelled') return;
    if (result === 'copied') {
      showToast(
        isEn
          ? `Copied ${filteredNotes.length} Markdown notes to clipboard`
          : `已将 ${filteredNotes.length} 条 Markdown 笔记复制到剪贴板`
      );
    } else if (result === 'shared') {
      showToast(
        isEn
          ? `Shared ${filteredNotes.length} notes`
          : `已通过系统分享导出 ${filteredNotes.length} 条笔记`
      );
    } else {
      showToast(
        isEn
          ? `Exported ${filteredNotes.length} notes as Markdown`
          : `已导出 ${filteredNotes.length} 条听书笔记为 Markdown`
      );
    }
  };

  const handleCopyMarkdown = async () => {
    if (filteredNotes.length === 0) {
      showToast(isEn ? 'No bookmarks to copy yet' : '当前没有可复制的书签笔记');
      return;
    }
    const md = exportNotesToMarkdown(filteredNotes);
    const ok = await copyTextToClipboard(md);
    showToast(
      ok
        ? isEn
          ? `Copied ${filteredNotes.length} Markdown notes`
          : `已复制 ${filteredNotes.length} 条 Markdown 笔记到剪贴板`
        : isEn
          ? 'Copy failed, please retry'
          : '复制失败，请重试'
    );
  };

  return (
    <div className="space-y-6 pb-32 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-serif-editorial text-2xl font-bold">
            {isEn ? 'Bookmarks & Listening Notes' : '听书书签与灵感笔记'}
          </h2>
          <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            {isEn
              ? 'Jump straight back to any audio timestamp or sentence, generate shareable Quote Cards, or export Markdown to Obsidian / Notion.'
              : '点击任意条目的时间/句号即可回跳至原声或朗读原句，支持一键生成精美金句海报或导出 Markdown 同步至 Obsidian / Notion。'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyMarkdown()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
          >
            <Copy className="w-4 h-4" />
            <span>{isEn ? 'Copy Markdown' : '复制 Markdown'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportMarkdown()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer hover:opacity-95"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Download className="w-4 h-4" />
            <span>
              {isEn
                ? `Export Markdown (${filteredNotes.length})`
                : `导出 Markdown (${filteredNotes.length})`}
            </span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <select
          value={selectedBookId}
          onChange={(e) => setSelectedBookId(e.target.value)}
          className="px-3.5 py-2 rounded-xl border text-sm outline-none"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          <option value="all">
            {isEn ? `All Books (${notes.length})` : `全部书籍（${notes.length} 条）`}
          </option>
          {books.map((b) => {
            const count = notes.filter((n) => n.bookId === b.id).length;
            if (count === 0) return null;
            return (
              <option key={b.id} value={b.id}>
                {isEn ? `${b.title} (${count})` : `《${b.title}》（${count}）`}
              </option>
            );
          })}
        </select>

        <div
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl border flex-1"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isEn ? 'Search quotes, personal notes, or #tags...' : '搜索金句摘录、个人批注或 #标签...'
            }
            className="bg-transparent text-sm outline-none w-full"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>
      </div>

      {/* Notes List */}
      {filteredNotes.length === 0 ? (
        <div
          className="rounded-3xl border p-12 text-center space-y-2"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <Bookmark className="w-10 h-10 mx-auto opacity-30" />
          <p className="font-medium text-sm">
            {isEn ? 'No bookmarks saved yet' : '还没有保存的听书书签'}
          </p>
          <p className="text-xs max-w-md mx-auto leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {isEn
              ? 'Press B while listening, click the bookmark button in the mini player, or hover any sentence in the transcript to save quotes.'
              : '在听书过程中，随时点击迷你播放条的书签按钮、按键盘快捷键 B，或在文稿区悬停单句点击收藏即可沉淀您的听书知识库。'}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredNotes.map((note) => {
            const matchedBook = books.find((b) => b.id === note.bookId);
            return (
              <article
                key={note.id}
                className="rounded-2xl border p-4 sm:p-5 space-y-3 transition-shadow hover:shadow-md"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-serif-editorial font-bold text-sm truncate">
                      {isEn ? note.bookTitle : `《${note.bookTitle}》`}
                    </span>
                    <span className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                      · {note.chapterTitle}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setQuoteCard({
                          excerpt: note.excerpt || note.note,
                          note: note.excerpt ? note.note : undefined,
                          bookTitle: note.bookTitle,
                          author: matchedBook?.author,
                          chapterTitle: note.chapterTitle,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                      title={isEn ? 'Create Shareable Quote Card PNG' : '生成精美金句海报'}
                    >
                      <Share2 className="w-3 h-3" />
                      <span className="hidden sm:inline">{isEn ? 'Poster' : '金句海报'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => jumpToNote(note)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>
                        {note.mode === 'audio'
                          ? formatTime(note.positionSec)
                          : isEn
                            ? `Line ${note.sentenceIndex + 1}`
                            : `第 ${note.sentenceIndex + 1} 句`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteNote(note.id)}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                      title={isEn ? 'Delete' : '删除'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {note.excerpt && (
                  <blockquote
                    className="text-sm pl-3.5 py-0.5 border-l-2 font-serif-editorial leading-relaxed"
                    style={{ borderColor: 'var(--accent)', color: 'var(--text-secondary)' }}
                  >
                    “{note.excerpt}”
                  </blockquote>
                )}

                {note.note && (
                  <p className="text-sm leading-relaxed whitespace-pre-wrap">{note.note}</p>
                )}

                <div
                  className="flex items-center justify-between text-[11px] pt-1"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <div>
                    {note.tag && (
                      <span
                        className="px-2 py-0.5 rounded-full font-medium"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        #{note.tag}
                      </span>
                    )}
                  </div>
                  <span className="font-tabular">
                    {new Date(note.createdAt).toLocaleString(isEn ? 'en-US' : 'zh-CN')}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <QuoteCardModal payload={quoteCard} onClose={() => setQuoteCard(null)} />
    </div>
  );
};
