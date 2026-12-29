import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  Loader2,
  Music,
  Pencil,
  Plus,
  Rss,
  Trash2,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import {
  loadSavedBookSources,
  removeSavedBookSource,
  renameSavedBookSource,
  type SavedBookSource,
  saveBookSource,
} from '../sources/smartBookImport';
import { probeSourcesBatch, type SourceHealthResult } from '../utils/sourceHealth';
import { SourceHealthBadge } from './SourceHealthBadge';

type FilterKind = 'all' | 'book' | 'music' | 'podcast';

interface UnifiedSourceRow {
  key: string;
  id: string;
  kind: 'book' | 'music' | 'podcast';
  name: string;
  badge: string;
  url?: string;
}

const BOOK_KIND_LABELS: Record<SavedBookSource['kind'], string> = {
  opds: 'OPDS 书库',
  json: 'JSON 书单',
  rss: 'RSS 源',
};

const MUSIC_TYPE_LABELS: Record<string, string> = {
  'plugin-js': 'JS 插件音源',
  'api-manifest': 'API 清单音源',
  subsonic: 'Subsonic',
  m3u: 'M3U 歌单',
  'custom-json': 'JSON 音源',
  local: '本地音乐',
};

export const SourceManagementCenter: React.FC<{
  onBookSourcesChanged?: () => void;
}> = ({ onBookSourcesChanged }) => {
  const { books, removeBook, updateBookMeta, showToast, setActiveTab } = useEchoShelf();
  const { sources: musicSources, setSources: setMusicSources, stopIfSource } = useMusicPlayer();

  const [savedBookSources, setSavedBookSources] = useState<SavedBookSource[]>(() =>
    loadSavedBookSources().filter((s) => s.kind !== 'rss')
  );
  const [filter, setFilter] = useState<FilterKind>('all');
  const [healthMap, setHealthMap] = useState<Record<string, SourceHealthResult>>({});
  const [isProbing, setIsProbing] = useState(false);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const confirmTimerRef = useRef<number | null>(null);

  // Quick-add book source inline state
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickName, setQuickName] = useState('');
  const [quickUrl, setQuickUrl] = useState('');
  const [quickKind, setQuickKind] = useState<'opds' | 'json'>('opds');

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current !== null) {
        window.clearTimeout(confirmTimerRef.current);
      }
    };
  }, []);

  const rows = useMemo<UnifiedSourceRow[]>(() => {
    const list: UnifiedSourceRow[] = [];

    for (const s of savedBookSources) {
      list.push({
        key: `book:${s.id}`,
        id: s.id,
        kind: 'book',
        name: s.name,
        badge: BOOK_KIND_LABELS[s.kind],
        url: s.url,
      });
    }

    for (const m of musicSources) {
      list.push({
        key: `music:${m.id}`,
        id: m.id,
        kind: 'music',
        name: m.name,
        badge: MUSIC_TYPE_LABELS[m.type] || m.type,
        url: m.url?.trim() || undefined,
      });
    }

    for (const b of books) {
      if (b.sourceKind === 'rss' && b.sourceUrl) {
        list.push({
          key: `podcast:${b.id}`,
          id: b.id,
          kind: 'podcast',
          name: b.title,
          badge: '播客 RSS',
          url: b.sourceUrl,
        });
      }
    }

    return list;
  }, [savedBookSources, musicSources, books]);

  const counts = useMemo(
    () => ({
      all: rows.length,
      book: rows.filter((r) => r.kind === 'book').length,
      music: rows.filter((r) => r.kind === 'music').length,
      podcast: rows.filter((r) => r.kind === 'podcast').length,
    }),
    [rows]
  );

  const visibleRows = useMemo(
    () => (filter === 'all' ? rows : rows.filter((r) => r.kind === filter)),
    [rows, filter]
  );

  const probeableUrls = useMemo(
    () => Array.from(new Set(rows.map((r) => r.url).filter((u): u is string => Boolean(u)))),
    [rows]
  );

  const handleCheckAll = async () => {
    if (isProbing || probeableUrls.length === 0) return;
    setIsProbing(true);
    setHealthMap((prev) => {
      const next = { ...prev };
      for (const u of probeableUrls) {
        next[u] = { status: 'checking' };
      }
      return next;
    });
    let okCount = 0;
    try {
      await probeSourcesBatch(probeableUrls, (url, result) => {
        if (result.status === 'ok') okCount++;
        setHealthMap((prev) => ({ ...prev, [url]: result }));
      });
      showToast(`检测完成：${okCount} / ${probeableUrls.length} 个远程源可用`, 'info');
    } finally {
      setIsProbing(false);
    }
  };

  const handleCommitRename = (row: UnifiedSourceRow) => {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setEditingKey(null);
      return;
    }
    if (trimmed !== row.name) {
      if (row.kind === 'book') {
        const next = renameSavedBookSource(row.id, trimmed).filter((s) => s.kind !== 'rss');
        setSavedBookSources(next);
        onBookSourcesChanged?.();
      } else if (row.kind === 'music') {
        setMusicSources((prev) =>
          prev.map((s) => (s.id === row.id ? { ...s, name: trimmed } : s))
        );
      } else {
        updateBookMeta(row.id, { title: trimmed });
      }
      showToast(`已重命名为「${trimmed}」`, 'success');
    }
    setEditingKey(null);
    setEditingName('');
  };

  const handleCopyUrl = async (row: UnifiedSourceRow) => {
    if (!row.url) return;
    try {
      await navigator.clipboard.writeText(row.url);
      showToast(`已复制地址：${row.name}`, 'success');
    } catch {
      showToast('剪贴板写入失败，请手动复制', 'info');
    }
  };

  const handleRequestRemove = (row: UnifiedSourceRow) => {
    if (confirmKey === row.key) {
      if (confirmTimerRef.current !== null) {
        window.clearTimeout(confirmTimerRef.current);
        confirmTimerRef.current = null;
      }
      setConfirmKey(null);
      if (row.kind === 'book') {
        const next = removeSavedBookSource(row.id).filter((s) => s.kind !== 'rss');
        setSavedBookSources(next);
        onBookSourcesChanged?.();
      } else if (row.kind === 'music') {
        setMusicSources((prev) => prev.filter((s) => s.id !== row.id));
        stopIfSource(row.id);
      } else {
        void removeBook(row.id);
      }
      showToast(`已移除「${row.name}」`, 'info');
      return;
    }

    if (confirmTimerRef.current !== null) {
      window.clearTimeout(confirmTimerRef.current);
    }
    setConfirmKey(row.key);
    showToast(`再次点击确认移除「${row.name}」`, 'info');
    confirmTimerRef.current = window.setTimeout(() => {
      setConfirmKey(null);
      confirmTimerRef.current = null;
    }, 3500);
  };

  const handleQuickAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const url = quickUrl.trim();
    if (!url) {
      showToast('请先粘贴书源链接', 'info');
      return;
    }
    if (!/^https?:\/\//i.test(url)) {
      showToast('链接需要以 http:// 或 https:// 开头', 'error');
      return;
    }
    const next = saveBookSource({
      name: quickName.trim() || url.replace(/^https?:\/\//i, '').split('/')[0] || '自定义书源',
      url,
      kind: quickKind,
    }).filter((s) => s.kind !== 'rss');
    setSavedBookSources(next);
    onBookSourcesChanged?.();
    setQuickName('');
    setQuickUrl('');
    setShowQuickAdd(false);
    showToast('已保存到书源列表，前往「导入书源」即可打开', 'success');
  };

  const renderKindIcon = (kind: UnifiedSourceRow['kind']) => {
    if (kind === 'book') {
      return <BookOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-text)' }} />;
    }
    if (kind === 'music') {
      return <Music className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--brand-coral)' }} />;
    }
    return <Rss className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-text)' }} />;
  };

  return (
    <div
      className="rounded-xl border p-4 space-y-3"
      style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold">源管理中心</div>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            集中查看、检测连通性、复制或移除已保存的书源、音源与播客订阅。
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowQuickAdd((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer hover:border-[var(--accent)] transition-colors"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Plus className="w-3 h-3" />
            <span>快速加书源</span>
          </button>
          {probeableUrls.length > 0 && (
            <button
              type="button"
              disabled={isProbing}
              onClick={() => void handleCheckAll()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer hover:border-[var(--accent)] disabled:opacity-60 transition-colors"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {isProbing ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Activity className="w-3 h-3" />
              )}
              <span>{isProbing ? '检测中...' : '检测全部'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline quick-add book source form */}
      {showQuickAdd && (
        <form
          onSubmit={handleQuickAddSubmit}
          className="rounded-xl border p-3 space-y-2.5"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={quickName}
              onChange={(e) => setQuickName(e.target.value)}
              placeholder="名称（可选）"
              className="px-2.5 py-1.5 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <input
              type="text"
              inputMode="url"
              value={quickUrl}
              onChange={(e) => setQuickUrl(e.target.value)}
              placeholder="粘贴 OPDS / JSON 书源链接..."
              className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border text-xs outline-none focus:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-[11px]">
              {(
                [
                  { id: 'opds', label: 'OPDS 书库' },
                  { id: 'json', label: 'JSON 书单' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setQuickKind(opt.id)}
                  className="px-2 py-0.5 rounded-md border cursor-pointer transition-colors"
                  style={
                    quickKind === opt.id
                      ? {
                          backgroundColor: 'var(--accent-soft)',
                          borderColor: 'var(--accent)',
                          color: 'var(--accent-text)',
                        }
                      : {
                          backgroundColor: 'var(--bg-app)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-muted)',
                        }
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowQuickAdd(false)}
                className="px-2.5 py-1 rounded-lg text-[11px] cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                取消
              </button>
              <button
                type="submit"
                className="px-3 py-1 rounded-lg text-[11px] font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                保存书源
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filter pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'all', label: `全部 (${counts.all})` },
            { id: 'book', label: `书源 (${counts.book})` },
            { id: 'music', label: `音源 (${counts.music})` },
            { id: 'podcast', label: `播客 (${counts.podcast})` },
          ] as const
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className="px-2.5 py-1 rounded-full text-[11px] font-medium font-tabular cursor-pointer transition-colors border"
              style={
                active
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
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Unified list */}
      {visibleRows.length === 0 ? (
        <div
          className="rounded-xl border border-dashed py-6 px-4 text-center space-y-2"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {filter === 'all'
              ? '还没有添加任何源，点下方按钮直接去选免费书库或添加音源。'
              : '当前分类下暂时没有已保存的源。'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('import')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <span>去挑免费书库</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('music')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer border"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <span>去添加音源</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      ) : (
        <div
          className="rounded-xl border divide-y overflow-hidden max-h-72 overflow-y-auto"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {visibleRows.map((row) => {
            const isConfirming = confirmKey === row.key;
            const isEditing = editingKey === row.key;
            return (
              <div
                key={row.key}
                className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {renderKindIcon(row.kind)}
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleCommitRename(row);
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.stopPropagation();
                              setEditingKey(null);
                            }
                          }}
                          autoFocus
                          className="flex-1 min-w-0 px-2 py-0.5 rounded-md border text-xs outline-none focus:border-[var(--accent)]"
                          style={{
                            backgroundColor: 'var(--bg-app)',
                            borderColor: 'var(--accent)',
                            color: 'var(--text-primary)',
                          }}
                        />
                        <button
                          type="submit"
                          aria-label="保存名称"
                          className="p-1 rounded-md cursor-pointer"
                          style={{ color: 'var(--accent-text)' }}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-medium truncate">{row.name}</span>
                        <span
                          className="px-1.5 py-0.5 rounded text-[10px] shrink-0"
                          style={{
                            backgroundColor: 'var(--bg-elevated)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {row.badge}
                        </span>
                      </div>
                    )}
                    {row.url && (
                      <div
                        className="text-[11px] font-mono truncate"
                        style={{ color: 'var(--text-muted)' }}
                        title={row.url}
                      >
                        {row.url}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {row.url && <SourceHealthBadge health={healthMap[row.url]} compact />}
                  {!isEditing && (
                    <button
                      type="button"
                      title={`重命名：${row.name}`}
                      aria-label={`重命名 ${row.name}`}
                      onClick={() => {
                        setEditingKey(row.key);
                        setEditingName(row.name);
                      }}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {row.url && (
                    <button
                      type="button"
                      title={`复制地址：${row.name}`}
                      aria-label={`复制地址 ${row.name}`}
                      onClick={() => void handleCopyUrl(row)}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    title={isConfirming ? `再次点击确认移除「${row.name}」` : `移除「${row.name}」`}
                    aria-label={isConfirming ? `确认移除 ${row.name}` : `移除 ${row.name}`}
                    onClick={() => handleRequestRemove(row)}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                    style={{ color: isConfirming ? 'var(--brand-coral)' : 'var(--text-muted)' }}
                  >
                    {isConfirming ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
