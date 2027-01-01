import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  HardDrive,
  Loader2,
  RefreshCw,
  Rss,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useModalEscape } from '../hooks/useModalEscape';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { useSwipeDownDismiss } from '../hooks/useSwipeDownDismiss';
import { bi } from '../i18n/bilingual';
import {
  clearAllCachedAudio,
  clearBookCachedAudio,
  deleteAudioBlobs,
  getCachedAudioBreakdown,
  getMediaDbSummary,
  type BookCacheUsage,
  type MediaDbSummary,
} from '../storage/mediaDb';

interface StorageManagerModalProps {
  open: boolean;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export const StorageManagerModal: React.FC<StorageManagerModalProps> = ({ open, onClose }) => {
  const { books, updateBookChapters, showToast, dismissStorageError } = useEchoShelf();
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [summary, setSummary] = useState<MediaDbSummary | null>(null);
  const [breakdown, setBreakdown] = useState<BookCacheUsage[]>([]);

  const panelRef = useRef<HTMLDivElement | null>(null);

  useModalEscape(open, onClose);
  useModalFocusTrap(open, panelRef);
  const swipeDismiss = useSwipeDownDismiss({
    enabled: open,
    thresholdPx: 64,
    onDismiss: onClose,
  });

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [sum, list] = await Promise.all([getMediaDbSummary(), getCachedAudioBreakdown()]);
      setSummary(sum);
      setBreakdown(list);
    } catch {
      // ignore IndexedDB inspection errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      setConfirmClearAll(false);
      return;
    }
    void refresh();
  }, [open, refresh]);

  const bookMap = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  const totalCacheBytes = useMemo(
    () => breakdown.reduce((acc, item) => acc + item.bytes, 0),
    [breakdown]
  );
  const totalCacheItems = useMemo(
    () => breakdown.reduce((acc, item) => acc + item.keyCount, 0),
    [breakdown]
  );

  // Played remote chapters that still hold an offline cachedAudioKey
  const playedCacheTargets = useMemo(() => {
    const keys: string[] = [];
    const byBook = new Map<string, Set<string>>();
    for (const book of books) {
      const completed = new Set(book.progress.completedChapters);
      if (completed.size === 0) continue;
      for (let idx = 0; idx < book.chapters.length; idx++) {
        const ch = book.chapters[idx];
        if (completed.has(idx) && ch.audioUrl && ch.cachedAudioKey) {
          keys.push(ch.cachedAudioKey);
          const set = byBook.get(book.id) ?? new Set<string>();
          set.add(ch.id);
          byBook.set(book.id, set);
        }
      }
    }
    return { keys, byBook };
  }, [books]);

  const usagePercent = useMemo(() => {
    if (!summary?.estimatedUsageBytes || !summary?.estimatedQuotaBytes) return null;
    if (summary.estimatedQuotaBytes <= 0) return null;
    return Math.min(100, Math.round((summary.estimatedUsageBytes / summary.estimatedQuotaBytes) * 100));
  }, [summary]);

  const handleClearBook = async (bookId: string) => {
    if (busyKey) return;
    setBusyKey(`book:${bookId}`);
    try {
      const res = await clearBookCachedAudio(bookId);
      const book = bookMap.get(bookId);
      if (book) {
        updateBookChapters(bookId, (chapters) =>
          chapters.map((ch) =>
            ch.audioUrl && ch.cachedAudioKey ? { ...ch, cachedAudioKey: undefined } : ch
          )
        );
      }
      if (res.deletedCount > 0) {
        dismissStorageError();
      }
      showToast(
        bi(
          `已清理 ${res.deletedCount} 个离线音频缓存，释放 ${formatBytes(res.freedBytes)}`,
          `Cleared ${res.deletedCount} cached audio item(s), freed ${formatBytes(res.freedBytes)}`
        ),
        'success'
      );
      await refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : bi('清理缓存失败', 'Failed to clear cache'), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleClearPlayed = async () => {
    if (busyKey || playedCacheTargets.keys.length === 0) return;
    setBusyKey('played');
    try {
      const deleted = await deleteAudioBlobs(playedCacheTargets.keys);
      for (const [bookId, chIds] of playedCacheTargets.byBook.entries()) {
        updateBookChapters(bookId, (chapters) =>
          chapters.map((ch) =>
            chIds.has(ch.id) && ch.audioUrl ? { ...ch, cachedAudioKey: undefined } : ch
          )
        );
      }
      if (deleted > 0) {
        dismissStorageError();
      }
      showToast(
        bi(
          `已清理 ${deleted} 个已播单集/章节的离线缓存`,
          `Cleaned offline cache for ${deleted} played episode(s)/chapter(s)`
        ),
        'success'
      );
      await refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : bi('清理已播缓存失败', 'Failed to clean played cache'), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleClearAll = async () => {
    if (busyKey) return;
    setBusyKey('all');
    try {
      const res = await clearAllCachedAudio();
      for (const book of books) {
        const hasRemoteCache = book.chapters.some((ch) => Boolean(ch.audioUrl && ch.cachedAudioKey));
        if (hasRemoteCache) {
          updateBookChapters(book.id, (chapters) =>
            chapters.map((ch) =>
              ch.audioUrl && ch.cachedAudioKey ? { ...ch, cachedAudioKey: undefined } : ch
            )
          );
        }
      }
      setConfirmClearAll(false);
      dismissStorageError();
      showToast(
        bi(
          `已清空全部 ${res.deletedCount} 个离线缓存，释放 ${formatBytes(res.freedBytes)}`,
          `Cleared all ${res.deletedCount} cached item(s), freed ${formatBytes(res.freedBytes)}`
        ),
        'success'
      );
      await refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : bi('清空缓存失败', 'Failed to clear all cache'), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={bi('离线缓存与存储管理', 'Offline Cache & Storage Manager')}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
        style={swipeDismiss.dragStyle}
        className="echo-modal-panel relative w-full max-w-xl max-h-[88dvh] overflow-hidden rounded-t-3xl sm:rounded-2xl pb-safe sm:pb-0 flex flex-col"
      >
        <div
          {...swipeDismiss.handlers}
          className="sm:hidden flex justify-center pt-2.5 pb-1.5 shrink-0 touch-none cursor-grab"
          aria-hidden="true"
        >
          <span
            className="w-10 h-1 rounded-full opacity-35"
            style={{ backgroundColor: 'var(--text-muted)' }}
          />
        </div>

        {/* Header */}
        <div
          className="flex items-center justify-between gap-3 px-5 py-3.5 border-b shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <HardDrive className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">
                {bi('离线缓存与存储管理', 'Offline Cache & Storage')}
              </h2>
              <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                {bi(
                  '清理播客与远程音频缓存，不会删除本地导入的书籍与音频',
                  'Manage cached streams safely without deleting your local imported library'
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              title={bi('刷新存储统计', 'Refresh storage stats')}
              aria-label={bi('刷新存储统计', 'Refresh storage stats')}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer disabled:opacity-50"
              style={{ color: 'var(--text-muted)' }}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={bi('关闭', 'Close')}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Storage Quota Overview */}
          <div
            className="rounded-xl border p-4 space-y-3"
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Database className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
                <span>{bi('本地存储概览', 'Local Storage Overview')}</span>
              </span>
              {summary?.estimatedUsageBytes !== undefined && summary?.estimatedQuotaBytes ? (
                <span className="font-tabular text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {formatBytes(summary.estimatedUsageBytes)} / {formatBytes(summary.estimatedQuotaBytes)}
                  {usagePercent !== null ? ` (${usagePercent}%)` : ''}
                </span>
              ) : (
                <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {bi('IndexedDB 媒体库', 'IndexedDB Media Store')}
                </span>
              )}
            </div>

            {usagePercent !== null && (
              <div
                className="h-2 w-full rounded-full overflow-hidden"
                style={{ backgroundColor: 'var(--bg-elevated)' }}
              >
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.max(usagePercent, 2)}%`,
                    backgroundColor: usagePercent >= 85 ? 'var(--danger, #e11d48)' : 'var(--accent)',
                  }}
                />
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 pt-0.5">
              <div
                className="rounded-lg p-2.5 border"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  {bi('可清理离线缓存', 'Clearable Cache')}
                </div>
                <div className="text-sm font-bold font-tabular mt-0.5">
                  {formatBytes(totalCacheBytes)}
                </div>
                <div className="text-[10px] font-tabular" style={{ color: 'var(--text-muted)' }}>
                  {bi(`${totalCacheItems} 个单集/章节`, `${totalCacheItems} item(s)`)}
                </div>
              </div>
              <div
                className="rounded-lg p-2.5 border"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  {bi('音频存储对象', 'Audio Entries')}
                </div>
                <div className="text-sm font-bold font-tabular mt-0.5">
                  {summary?.audioCount ?? '—'}
                </div>
                <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  {bi('含本地导入', 'Incl. local')}
                </div>
              </div>
              <div
                className="rounded-lg p-2.5 border"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  {bi('离线章节文本', 'Text Chapters')}
                </div>
                <div className="text-sm font-bold font-tabular mt-0.5">
                  {summary?.textCount ?? '—'}
                </div>
                <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  {bi('电子书正文', 'E-book text')}
                </div>
              </div>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={Boolean(busyKey) || playedCacheTargets.keys.length === 0}
              onClick={() => void handleClearPlayed()}
              className="echo-btn-secondary !h-9 !text-xs disabled:opacity-50"
            >
              {busyKey === 'played' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
              )}
              <span>
                {bi(
                  `清理已播缓存 (${playedCacheTargets.keys.length})`,
                  `Clean Played Cache (${playedCacheTargets.keys.length})`
                )}
              </span>
            </button>

            {breakdown.length > 0 && !confirmClearAll && (
              <button
                type="button"
                disabled={Boolean(busyKey)}
                onClick={() => setConfirmClearAll(true)}
                className="echo-btn-secondary !h-9 !text-xs text-rose-500 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{bi('清空全部离线缓存', 'Clear All Offline Cache')}</span>
              </button>
            )}

            {confirmClearAll && (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={Boolean(busyKey)}
                  onClick={() => void handleClearAll()}
                  className="h-9 px-3 rounded-xl text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  {busyKey === 'all' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>{bi('确认清空全部', 'Confirm Clear All')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="echo-btn-secondary !h-9 !text-xs"
                >
                  {bi('取消', 'Cancel')}
                </button>
              </div>
            )}
          </div>

          {/* Per-book / Per-podcast Breakdown */}
          <div className="space-y-2">
            <div className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              {bi('按播客 / 书籍分布', 'Cache Breakdown by Show / Book')}
            </div>

            {loading && breakdown.length === 0 ? (
              <div
                className="py-10 flex items-center justify-center gap-2 text-xs"
                style={{ color: 'var(--text-muted)' }}
              >
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{bi('正在扫描本地离线缓存…', 'Scanning offline cache…')}</span>
              </div>
            ) : breakdown.length === 0 ? (
              <div
                className="rounded-xl border border-dashed py-8 px-4 text-center space-y-1.5"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
              >
                <CheckCircle2 className="w-6 h-6 mx-auto opacity-60" />
                <div className="text-xs font-medium">
                  {bi('当前没有可清理的离线音频缓存', 'No cached remote audio stored')}
                </div>
                <div className="text-[11px]">
                  {bi(
                    '在播客或远程有声书中点击离线缓存后，可在此统一查看与释放空间。',
                    'Cached podcast episodes and remote chapters will appear here for easy cleanup.'
                  )}
                </div>
              </div>
            ) : (
              <div
                className="rounded-xl border divide-y overflow-hidden"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              >
                {breakdown.map((item) => {
                  const book = bookMap.get(item.bookId);
                  const isPodcast = book?.sourceKind === 'rss';
                  const isOrphan = !book;
                  const clearing = busyKey === `book:${item.bookId}`;
                  return (
                    <div
                      key={item.bookId}
                      className="flex items-center justify-between gap-3 px-3.5 py-3"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isPodcast && (
                            <Rss
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: 'var(--brand-terracotta, var(--accent-text))' }}
                            />
                          )}
                          <span className="text-xs font-semibold truncate">
                            {book?.title || bi(`已移除项目 (${item.bookId.slice(0, 8)})`, `Removed item (${item.bookId.slice(0, 8)})`)}
                          </span>
                          {isOrphan && (
                            <span
                              className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
                              style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
                            >
                              {bi('孤立缓存', 'Orphan')}
                            </span>
                          )}
                        </div>
                        <div
                          className="text-[11px] font-tabular mt-0.5 flex items-center gap-2"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <span>{formatBytes(item.bytes)}</span>
                          <span>·</span>
                          <span>
                            {bi(`${item.keyCount} 个缓存文件`, `${item.keyCount} cached file(s)`)}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => void handleClearBook(item.bookId)}
                        className="echo-btn-secondary !h-8 !px-2.5 !text-[11px] text-rose-500 shrink-0 disabled:opacity-50"
                      >
                        {clearing ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Trash2 className="w-3 h-3" />
                        )}
                        <span>{bi('清除', 'Clear')}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
