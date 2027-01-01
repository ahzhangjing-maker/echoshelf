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
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { translate } from '../i18n/index';
import type { I18nKey } from '../i18n/zh';
import {
  loadSavedBookSources,
  removeSavedBookSource,
  renameSavedBookSource,
  type SavedBookSource,
  saveBookSource,
} from '../sources/smartBookImport';
import { copyTextToClipboard } from '../utils/exportHelper';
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

const BOOK_KIND_LABEL_KEYS: Record<SavedBookSource['kind'], I18nKey> = {
  opds: 'sourceCenter.kindOpds',
  json: 'sourceCenter.kindJson',
  rss: 'sourceCenter.kindRss',
};

const MUSIC_TYPE_LABEL_KEYS: Record<string, I18nKey> = {
  'plugin-js': 'sourceCenter.musicPluginJs',
  'lx-script': 'sourceCenter.musicLxScript',
  'native-open': 'sourceCenter.musicNativeOpen',
  'api-manifest': 'sourceCenter.musicApiManifest',
  subsonic: 'sourceCenter.musicSubsonic',
  m3u: 'sourceCenter.musicM3u',
  'custom-json': 'sourceCenter.musicCustomJson',
  local: 'sourceCenter.musicLocal',
};

export const SourceManagementCenter: React.FC<{
  onBookSourcesChanged?: () => void;
}> = ({ onBookSourcesChanged }) => {
  const { books, removeBook, updateBookMeta, showToast, setActiveTab, resolvedLocale, t } =
    useEchoShelf();
  const { sources: musicSources, setSources: setMusicSources, stopIfSource } = useMusicPlayer();

  const tr = useCallback(
    (key: I18nKey, params?: Record<string, string | number>) =>
      typeof t === 'function' ? t(key, params) : translate(resolvedLocale ?? 'zh', key, params),
    [t, resolvedLocale]
  );

  const [savedBookSources, setSavedBookSources] = useState<SavedBookSource[]>(() =>
    loadSavedBookSources().filter((s) => s.kind !== 'rss')
  );
  const [filter, setFilter] = useState<FilterKind>('all');
  const [onlyFailed, setOnlyFailed] = useState(false);
  const [healthMap, setHealthMap] = useState<Record<string, SourceHealthResult>>({});
  const [isProbing, setIsProbing] = useState(false);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const confirmTimerRef = useRef<number | null>(null);

  const [searchQuery, setSearchQuery] = useState('');

  // Quick-add source inline state (supports Book OPDS/JSON + direct links for Podcast RSS / Music)
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickAddCategory, setQuickAddCategory] = useState<'book' | 'podcast' | 'music'>('book');
  const [quickAddMode, setQuickAddMode] = useState<'single' | 'batch'>('single');
  const [quickName, setQuickName] = useState('');
  const [quickUrl, setQuickUrl] = useState('');
  const [quickKind, setQuickKind] = useState<'opds' | 'json'>('opds');
  const [batchText, setBatchText] = useState('');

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
        badge: tr(BOOK_KIND_LABEL_KEYS[s.kind]),
        url: s.url,
      });
    }

    for (const m of musicSources) {
      const labelKey = MUSIC_TYPE_LABEL_KEYS[m.type];
      list.push({
        key: `music:${m.id}`,
        id: m.id,
        kind: 'music',
        name: m.name,
        badge: labelKey ? tr(labelKey) : m.type,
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
          badge: tr('sourceCenter.kindPodcastRss'),
          url: b.sourceUrl,
        });
      }
    }

    return list;
  }, [savedBookSources, musicSources, books, tr]);

  const counts = useMemo(
    () => ({
      all: rows.length,
      book: rows.filter((r) => r.kind === 'book').length,
      music: rows.filter((r) => r.kind === 'music').length,
      podcast: rows.filter((r) => r.kind === 'podcast').length,
    }),
    [rows]
  );

  const failedRows = useMemo(
    () =>
      rows.filter((r) => {
        if (!r.url) return false;
        const st = healthMap[r.url]?.status;
        return st === 'timeout' || st === 'error';
      }),
    [rows, healthMap]
  );

  useEffect(() => {
    if (onlyFailed && failedRows.length === 0) {
      setOnlyFailed(false);
    }
  }, [onlyFailed, failedRows.length]);

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter !== 'all' && r.kind !== filter) return false;
      if (onlyFailed) {
        const st = r.url ? healthMap[r.url]?.status : undefined;
        if (st !== 'timeout' && st !== 'error') return false;
      }
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.url || '').toLowerCase().includes(q) ||
        r.badge.toLowerCase().includes(q)
      );
    });
  }, [rows, filter, onlyFailed, healthMap, searchQuery]);

  const handleCopyFailedDiagnostics = async () => {
    if (failedRows.length === 0) return;
    const lines = failedRows.map((r) => {
      const h = r.url ? healthMap[r.url] : undefined;
      const statusLabel =
        h?.status === 'timeout'
          ? tr('sourceCenter.diagStatusTimeout')
          : tr('sourceCenter.diagStatusError');
      const code = h?.httpStatus ? `HTTP ${h.httpStatus}` : statusLabel;
      const reason = h?.message ? ` (${h.message})` : '';
      return `[${r.badge}] ${r.name} | ${code}${reason} | ${r.url || ''}`;
    });
    const report = `${tr('sourceCenter.diagHeader', { count: failedRows.length })}\n${lines.join('\n')}`;
    const ok = await copyTextToClipboard(report);
    if (ok) {
      showToast(tr('sourceCenter.diagCopiedToast', { count: failedRows.length }), 'success');
    } else {
      showToast(tr('sourceCenter.diagCopyFailedToast'), 'error');
    }
  };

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
      showToast(
        tr('sourceCenter.probeDoneToast', { ok: okCount, total: probeableUrls.length }),
        'info'
      );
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
      showToast(tr('sourceCenter.renamedToast', { name: trimmed }), 'success');
    }
    setEditingKey(null);
    setEditingName('');
  };

  const handleCopyUrl = async (row: UnifiedSourceRow) => {
    if (!row.url) return;
    const ok = await copyTextToClipboard(row.url);
    if (ok) {
      showToast(tr('sourceCenter.copiedUrlToast', { name: row.name }), 'success');
    } else {
      showToast(tr('sourceCenter.copyUrlFailedToast'), 'info');
    }
  };

  const handleRequestRemove = (row: UnifiedSourceRow) => {
    if (confirmKey === row.key) {
      if (confirmTimerRef.current !== null) {
        window.clearTimeout(confirmTimerRef.current);
        confirmTimerRef.current = null;
      }
      setConfirmKey(null);
      if (editingKey === row.key) {
        setEditingKey(null);
        setEditingName('');
      }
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
      showToast(tr('sourceCenter.removedToast', { name: row.name }), 'info');
      return;
    }

    if (confirmTimerRef.current !== null) {
      window.clearTimeout(confirmTimerRef.current);
    }
    setConfirmKey(row.key);
    showToast(tr('sourceCenter.removeConfirmToast', { name: row.name }), 'info');
    confirmTimerRef.current = window.setTimeout(() => {
      setConfirmKey(null);
      confirmTimerRef.current = null;
    }, 3500);
  };

  const handleQuickAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const url = quickUrl.trim();
    if (!url) {
      showToast(tr('sourceCenter.pasteUrlFirstToast'), 'info');
      return;
    }
    if (!/^https?:\/\//i.test(url)) {
      showToast(tr('sourceCenter.invalidUrlSchemeToast'), 'error');
      return;
    }
    const next = saveBookSource({
      name:
        quickName.trim() ||
        url.replace(/^https?:\/\//i, '').split('/')[0] ||
        tr('sourceCenter.defaultCustomSourceName'),
      url,
      kind: quickKind,
    }).filter((s) => s.kind !== 'rss');
    setSavedBookSources(next);
    onBookSourcesChanged?.();
    setQuickName('');
    setQuickUrl('');
    setShowQuickAdd(false);
    showToast(tr('sourceCenter.savedBookSourceToast'), 'success');
  };

  const handleBatchAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = batchText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));

    if (lines.length === 0) {
      showToast(tr('sourceCenter.batchPasteHintToast'), 'info');
      return;
    }

    const existingKeys = new Set(
      savedBookSources.map((s) => s.url.trim().replace(/\/+$/, '').toLowerCase())
    );
    let added = 0;
    let skippedDup = 0;
    let skippedInvalid = 0;
    let latest = savedBookSources;

    for (const line of lines) {
      if (!/^https?:\/\//i.test(line)) {
        skippedInvalid++;
        continue;
      }
      const key = line.replace(/\/+$/, '').toLowerCase();
      if (existingKeys.has(key)) {
        skippedDup++;
        continue;
      }
      existingKeys.add(key);
      const host =
        line.replace(/^https?:\/\//i, '').split('/')[0] ||
        tr('sourceCenter.defaultCustomSourceName');
      latest = saveBookSource({
        name: host,
        url: line,
        kind: quickKind,
      }).filter((s) => s.kind !== 'rss');
      added++;
    }

    if (added > 0) {
      setSavedBookSources(latest);
      onBookSourcesChanged?.();
      setBatchText('');
      setShowQuickAdd(false);
    }

    const parts = [tr('sourceCenter.batchAddedPart', { count: added })];
    if (skippedDup > 0) parts.push(tr('sourceCenter.batchDupPart', { count: skippedDup }));
    if (skippedInvalid > 0)
      parts.push(tr('sourceCenter.batchInvalidPart', { count: skippedInvalid }));
    showToast(
      tr('sourceCenter.batchDoneToast', { summary: parts.join(' · ') }),
      added > 0 ? 'success' : 'info'
    );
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
      className="rounded-xl border p-3.5 sm:p-4 space-y-3 min-w-0 max-w-full overflow-hidden"
      style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold">{tr('sourceCenter.title')}</div>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {tr('sourceCenter.subtitle')}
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
            <span>{tr('sourceCenter.quickAddBtn')}</span>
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
              <span>{isProbing ? tr('sourceCenter.probing') : tr('sourceCenter.checkAll')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline quick-add source panel (Book OPDS/JSON, Podcast RSS, Music) */}
      {showQuickAdd && (
        <div
          className="rounded-xl border p-3 space-y-2.5"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'book', label: tr('sourceCenter.quickTypeBook'), icon: BookOpen },
                  { id: 'podcast', label: tr('sourceCenter.quickTypePodcast'), icon: Rss },
                  { id: 'music', label: tr('sourceCenter.quickTypeMusic'), icon: Music },
                ] as const
              ).map((cat) => {
                const Icon = cat.icon;
                const active = quickAddCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setQuickAddCategory(cat.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium cursor-pointer transition-colors"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--accent)',
                            borderColor: 'var(--accent)',
                            color: '#fff',
                          }
                        : {
                            backgroundColor: 'var(--bg-app)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    <Icon className="w-3 h-3" />
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>
            {quickAddCategory === 'book' && (
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'single', label: tr('sourceCenter.modeSingle') },
                    { id: 'batch', label: tr('sourceCenter.modeBatch') },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setQuickAddMode(m.id)}
                    className="px-2 py-0.5 rounded-md border font-medium cursor-pointer transition-colors"
                    style={
                      quickAddMode === m.id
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
                    {m.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {quickAddCategory === 'podcast' ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <span style={{ color: 'var(--text-secondary)' }}>
                {tr('sourceCenter.goPodcastImport')}
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowQuickAdd(false);
                  setActiveTab('podcasts');
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <span>{tr('sourceCenter.quickTypePodcast')}</span>
                <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
          ) : quickAddCategory === 'music' ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <span style={{ color: 'var(--text-secondary)' }}>
                {tr('sourceCenter.goMusicImport')}
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowQuickAdd(false);
                  setActiveTab('music');
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <span>{tr('sourceCenter.quickTypeMusic')}</span>
                <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
          ) : quickAddMode === 'single' ? (
            <form onSubmit={handleQuickAddSubmit} className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  placeholder={tr('sourceCenter.namePlaceholder')}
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
                  placeholder={tr('sourceCenter.urlPlaceholder')}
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
                      { id: 'opds', label: tr('sourceCenter.kindOpds') },
                      { id: 'json', label: tr('sourceCenter.kindJson') },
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
                    {tr('sourceCenter.cancel')}
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1 rounded-lg text-[11px] font-semibold text-white cursor-pointer"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    {tr('sourceCenter.saveSource')}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <form onSubmit={handleBatchAddSubmit} className="space-y-2.5">
              <textarea
                rows={4}
                value={batchText}
                onChange={(e) => setBatchText(e.target.value)}
                placeholder={tr('sourceCenter.batchPlaceholder')}
                className="w-full px-2.5 py-2 rounded-lg border text-xs font-mono outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-[11px]">
                  {(
                    [
                      { id: 'opds', label: tr('sourceCenter.kindOpds') },
                      { id: 'json', label: tr('sourceCenter.kindJson') },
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
                    {tr('sourceCenter.cancel')}
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1 rounded-lg text-[11px] font-semibold text-white cursor-pointer"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    {tr('sourceCenter.batchSave')}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Filter pills & search */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: tr('sourceCenter.filterAll', { count: counts.all }) },
              { id: 'book', label: tr('sourceCenter.filterBook', { count: counts.book }) },
              { id: 'music', label: tr('sourceCenter.filterMusic', { count: counts.music }) },
              { id: 'podcast', label: tr('sourceCenter.filterPodcast', { count: counts.podcast }) },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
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
          {failedRows.length > 0 && (
            <>
              <button
                type="button"
                aria-pressed={onlyFailed}
                onClick={() => setOnlyFailed((v) => !v)}
                className="px-2.5 py-1 rounded-full text-[11px] font-medium font-tabular cursor-pointer transition-colors border"
                style={
                  onlyFailed
                    ? {
                        backgroundColor: 'var(--brand-coral)',
                        borderColor: 'var(--brand-coral)',
                        color: '#fff',
                      }
                    : {
                        backgroundColor:
                          'color-mix(in srgb, var(--brand-coral) 10%, var(--bg-surface))',
                        borderColor: 'color-mix(in srgb, var(--brand-coral) 35%, transparent)',
                        color: 'var(--brand-coral)',
                      }
                }
              >
                {tr('sourceCenter.filterFailed', { count: failedRows.length })}
              </button>
              <button
                type="button"
                onClick={() => void handleCopyFailedDiagnostics()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer transition-colors border hover:bg-[var(--bg-elevated)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Copy className="w-3 h-3" />
                <span>{tr('sourceCenter.copyDiagnostics')}</span>
              </button>
            </>
          )}
        </div>
        {rows.length > 5 && (
          <div
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl border w-full sm:w-48 focus-within:border-[var(--accent)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Search className="w-3 h-3 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && searchQuery) {
                  e.stopPropagation();
                  setSearchQuery('');
                }
              }}
              placeholder={tr('sourceCenter.searchPlaceholder')}
              aria-label={tr('sourceCenter.searchAria')}
              className="bg-transparent text-[11px] outline-none w-full min-w-0"
              style={{ color: 'var(--text-primary)' }}
            />
            {searchQuery && (
              <button
                type="button"
                aria-label={tr('sourceCenter.clearSearchAria')}
                onClick={() => setSearchQuery('')}
                className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Unified list */}
      {visibleRows.length === 0 ? (
        <div
          className="rounded-xl border border-dashed py-6 px-4 text-center space-y-2"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {onlyFailed || searchQuery.trim()
              ? tr('sourceCenter.emptyFiltered')
              : filter === 'all'
                ? tr('sourceCenter.emptyAll')
                : tr('sourceCenter.emptyCategory')}
          </p>
          {(onlyFailed || searchQuery.trim()) && (
            <button
              type="button"
              onClick={() => {
                setOnlyFailed(false);
                setSearchQuery('');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer border"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {tr('sourceCenter.clearFilters')}
            </button>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('import')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <span>{tr('sourceCenter.gotoFreeBooks')}</span>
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
              <span>{tr('sourceCenter.gotoAddMusic')}</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      ) : (
        <div
          className="rounded-xl border divide-y overflow-hidden max-h-[60vh] overflow-y-auto"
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
                          aria-label={tr('sourceCenter.saveNameAria')}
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
                      title={tr('sourceCenter.renameTitle', { name: row.name })}
                      aria-label={tr('sourceCenter.renameAria', { name: row.name })}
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
                      title={tr('sourceCenter.copyUrlTitle', { name: row.name })}
                      aria-label={tr('sourceCenter.copyUrlAria', { name: row.name })}
                      onClick={() => void handleCopyUrl(row)}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    title={
                      isConfirming
                        ? tr('sourceCenter.removeConfirmTitle', { name: row.name })
                        : tr('sourceCenter.removeTitle', { name: row.name })
                    }
                    aria-label={
                      isConfirming
                        ? tr('sourceCenter.removeConfirmAria', { name: row.name })
                        : tr('sourceCenter.removeAria', { name: row.name })
                    }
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
