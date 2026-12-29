import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioWaveform,
  BookOpen,
  Disc3,
  Drama,
  FolderOpen,
  Headphones,
  Loader2,
  Play,
  Plus,
  Search,
  Server,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { BookCover } from '../components/BookCover';
import { AUDIO_EXTENSIONS, importLocalAudioFiles } from '../parsers/localImport';
import { formatTime } from '../utils/format';

const AUDIOBOOK_SOURCE_KINDS = new Set([
  'local-audio',
  'audiobookshelf',
  'librivox',
  'studio-synthesized',
  'builtin-demo',
]);

export const AudiobooksView: React.FC = () => {
  const {
    books,
    activeBook,
    isPlaying,
    addBook,
    playBook,
    openBookReader,
    setActiveTab,
    showToast,
  } = useEchoShelf();

  const [query, setQuery] = useState('');
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [busy, setBusy] = useState(false);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!showImportPanel) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowImportPanel(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showImportPanel]);

  const { nativeAudiobooks, ttsReadableBooks } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (title: string, author: string) =>
      !q || title.toLowerCase().includes(q) || author.toLowerCase().includes(q);

    const native = books
      .filter((b) => AUDIOBOOK_SOURCE_KINDS.has(b.sourceKind) && matches(b.title, b.author))
      .sort((a, b) => (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt));

    const tts = books
      .filter(
        (b) =>
          !AUDIOBOOK_SOURCE_KINDS.has(b.sourceKind) &&
          b.sourceKind !== 'rss' &&
          matches(b.title, b.author)
      )
      .sort((a, b) => (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt));

    return { nativeAudiobooks: native, ttsReadableBooks: tts };
  }, [books, query]);

  const handleLocalAudioPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    setBusy(true);
    try {
      const book = await importLocalAudioFiles(Array.from(list));
      addBook(book);
      setShowImportPanel(false);
      showToast(`已导入有声书「${book.title}」（${book.chapters.length} 章）`, 'success');
      playBook(book.id, { autoPlay: true, expandPlayer: true });
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入本地有声书失败', 'error');
    } finally {
      setBusy(false);
      e.target.value = '';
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
            集中管理本地有声书、Audiobookshelf 书库与 AI 语音朗读书籍，支持一键沉浸听书。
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

      {/* Import Audiobook Source Quick Drawer */}
      {showImportPanel && (
        <section
          className="rounded-2xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">选择听书源导入方式</h3>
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
              onClick={() => setActiveTab('import')}
              className="p-4 rounded-xl border text-left hover:border-[var(--accent)] transition-colors cursor-pointer space-y-1.5"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <Server className="w-5 h-5" style={{ color: 'var(--brand-terracotta)' }} />
              <div className="text-sm font-semibold">Audiobookshelf / 智能单链</div>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                连接私有 Audiobookshelf 服务器，或导入公版有声书与自定义书源。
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
        </section>
      )}

      {/* Search & Quick Audio Workbench Links */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('player')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium cursor-pointer hover:border-[var(--accent)] transition-colors"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Disc3 className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
            <span>沉浸播放页</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('voices')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium cursor-pointer hover:border-[var(--accent)] transition-colors"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <AudioWaveform className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
            <span>AI 音色工坊</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('drama')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium cursor-pointer hover:border-[var(--accent)] transition-colors"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Drama className="w-3.5 h-3.5" style={{ color: 'var(--brand-terracotta)' }} />
            <span>多人广播剧</span>
          </button>
        </div>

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
            placeholder="搜索有声书或朗读书籍..."
            className="bg-transparent text-xs outline-none w-full"
            style={{ color: 'var(--text-primary)' }}
          />
          {query && (
            <button
              type="button"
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
            <div className="text-sm font-semibold">暂无原声有声书</div>
            <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
              点击上方「导入本地有声书」上传 MP3 / M4B 专辑，或通过「导入听书源」连接
              Audiobookshelf 服务器。
            </p>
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
                    onClick={() => playBook(book.id, { autoPlay: true, expandPlayer: true })}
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

      {/* Ebooks Ready for AI TTS Listening */}
      {ttsReadableBooks.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" style={{ color: 'var(--brand-terracotta)' }} />
              <span>AI 语音听书 · 来自阅读书架 ({ttsReadableBooks.length})</span>
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {ttsReadableBooks.slice(0, 9).map((book) => {
              const isCurrent = activeBook?.id === book.id;
              return (
                <div
                  key={book.id}
                  className="rounded-2xl border p-3.5 flex items-center justify-between gap-3"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: isCurrent ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold truncate">{book.title}</div>
                    <div className="text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {book.author} · {book.chapters.length} 章
                      {book.progress.percent > 0 ? ` · ${book.progress.percent}%` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openBookReader(book.id)}
                      title="阅读原文"
                      className="p-2 rounded-xl border hover:bg-[var(--bg-elevated)] cursor-pointer"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => playBook(book.id, { autoPlay: true, expandPlayer: true })}
                      title={isCurrent && isPlaying ? '正在朗读' : 'AI 语音听书'}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>听书</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
