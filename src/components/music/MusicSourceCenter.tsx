import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileCode2,
  FolderOpen,
  Globe,
  History,
  Layers,
  Link2,
  Loader2,
  MoreHorizontal,
  Plus,
  Power,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { I18nKey } from '../../i18n';
import {
  SOURCE_PLAZA_CATALOG,
  type SourcePlazaCatalogItem,
  type SourcePlazaCategory,
} from '../../music/adapters/sourceCatalog';
import type {
  SourceDiagnosticReport,
  SourceDiagnosticStatus,
} from '../../music/core/MusicTypes';
import { resolveEchoSourceStatus } from '../../music/core/SourceHealthMonitor';
import {
  clearPluginLogs,
  getPluginLogs,
  listPluginVersionHistory,
} from '../../music/plugin/PluginRegistry';
import { formatPluginSize } from '../../music/pluginSecurity';
import type {
  MusicSourceConfig,
  MusicSourceUpdateInfo,
  NativeOpenAdapterId,
} from '../../types/music';
import type { AddMusicSourceTab } from './MusicAddSourcePanel';

export type MusicSourceCenterTab = 'plaza' | 'mine' | 'add' | 'diagnostics';

interface MusicSourceCenterProps {
  open: boolean;
  activeTab: MusicSourceCenterTab;
  sources: MusicSourceConfig[];
  diagnosticsMap: Record<string, SourceDiagnosticReport>;
  sourceUpdateMap: Record<string, MusicSourceUpdateInfo>;
  isDiagnosingAll: boolean;
  diagnosingSourceId: string | null;
  checkingUpdateSourceId: string | null;
  locale: 'zh' | 'en';
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
  onTabChange: (tab: MusicSourceCenterTab) => void;
  onClose: () => void;
  onInstallNativeSource: (adapterId: NativeOpenAdapterId) => void;
  onOpenAddFlow: (tab: AddMusicSourceTab, triggerLocalFile?: 'plugin' | 'audio') => void;
  onToggleSourceEnabled: (sourceId: string) => void;
  onMoveSource: (sourceId: string, dir: 'up' | 'down') => void;
  onCheckUpdate: (src: MusicSourceConfig) => void;
  onApplyUpdate: (src: MusicSourceConfig) => void;
  onRollbackSource: (src: MusicSourceConfig) => void;
  onRemoveSource: (src: MusicSourceConfig) => void;
  onBatchEnable: (ids: string[], enabled: boolean) => void;
  onBatchDelete: (ids: string[]) => void;
  onDiagnoseSingle: (src: MusicSourceConfig) => void;
  onDiagnoseAll: () => void;
}

const CAP_LABEL_KEYS: Record<string, I18nKey> = {
  search: 'musicCenter.capSearch',
  stream: 'musicCenter.capStream',
  lyrics: 'musicCenter.capLyrics',
  playlist: 'musicCenter.capPlaylist',
};

const CHECK_LABEL_KEYS: Record<string, I18nKey> = {
  load: 'musicCenter.checkLoad',
  network: 'musicCenter.checkNetwork',
  search: 'musicCenter.checkSearch',
  stream: 'musicCenter.checkStream',
  lyrics: 'musicCenter.checkLyrics',
  playlist: 'musicCenter.checkPlaylist',
  update: 'musicCenter.checkUpdate',
};

export const MusicSourceCenter: React.FC<MusicSourceCenterProps> = ({
  open,
  activeTab,
  sources,
  diagnosticsMap,
  sourceUpdateMap,
  isDiagnosingAll,
  diagnosingSourceId,
  checkingUpdateSourceId,
  locale,
  t,
  onTabChange,
  onClose,
  onInstallNativeSource,
  onOpenAddFlow,
  onToggleSourceEnabled,
  onMoveSource,
  onCheckUpdate,
  onApplyUpdate,
  onRollbackSource,
  onRemoveSource,
  onBatchEnable,
  onBatchDelete,
  onDiagnoseSingle,
  onDiagnoseAll,
}) => {
  const [plazaCategory, setPlazaCategory] = useState<SourcePlazaCategory>('all');
  const [expandedLogSourceId, setExpandedLogSourceId] = useState<string | null>(null);
  const [logRefreshTick, setLogRefreshTick] = useState(0);
  const [batchMode, setBatchMode] = useState(false);
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [confirmDeleteSourceId, setConfirmDeleteSourceId] = useState<string | null>(null);
  const [copiedShaSourceId, setCopiedShaSourceId] = useState<string | null>(null);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const [diagFilter, setDiagFilter] = useState<'all' | SourceDiagnosticStatus>('all');
  const shaTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (shaTimerRef.current !== null) {
        window.clearTimeout(shaTimerRef.current);
      }
    };
  }, []);

  const installedIds = useMemo(() => new Set(sources.map((s) => s.id)), [sources]);

  const healthyCount = useMemo(() => {
    let count = 0;
    for (const s of sources) {
      const diag = diagnosticsMap[s.id];
      if (diag) {
        if (diag.status === 'healthy') count += 1;
      } else if (s.enabled !== false) {
        count += 1;
      }
    }
    return count;
  }, [sources, diagnosticsMap]);

  const filteredPlazaItems = useMemo(() => {
    if (plazaCategory === 'all') return SOURCE_PLAZA_CATALOG;
    return SOURCE_PLAZA_CATALOG.filter((item) => item.category === plazaCategory);
  }, [plazaCategory]);

  const diagSummary = useMemo(() => {
    let healthy = 0;
    let partial = 0;
    let error = 0;
    let untested = 0;
    for (const s of sources) {
      const st: SourceDiagnosticStatus = diagnosticsMap[s.id]?.status ?? 'untested';
      if (st === 'healthy') healthy += 1;
      else if (st === 'partial') partial += 1;
      else if (st === 'error') error += 1;
      else untested += 1;
    }
    return { healthy, partial, error, untested };
  }, [sources, diagnosticsMap]);

  const filteredDiagSources = useMemo(() => {
    if (diagFilter === 'all') return sources;
    return sources.filter((s) => (diagnosticsMap[s.id]?.status ?? 'untested') === diagFilter);
  }, [sources, diagnosticsMap, diagFilter]);

  const expandedLogs = useMemo(() => {
    void logRefreshTick;
    if (!expandedLogSourceId) return [];
    return getPluginLogs(expandedLogSourceId, 12);
  }, [expandedLogSourceId, logRefreshTick]);

  if (!open) return null;

  const isZh = locale === 'zh';

  const handlePlazaAction = (item: SourcePlazaCatalogItem) => {
    if (item.installKind === 'native-open' && item.nativeAdapterId) {
      onInstallNativeSource(item.nativeAdapterId);
      return;
    }
    if (item.installKind === 'import-local') {
      onOpenAddFlow('single-url', 'audio');
      return;
    }
    if (item.installKind === 'import-subsonic') {
      onOpenAddFlow('subsonic');
      return;
    }
    if (item.installKind === 'import-m3u') {
      onOpenAddFlow('m3u');
      return;
    }
    if (item.installKind === 'import-json') {
      onOpenAddFlow('custom-json');
      return;
    }
    onOpenAddFlow('single-url');
  };

  const renderCategoryIcon = (item: SourcePlazaCatalogItem) => {
    if (item.category === 'overseas') return <Globe className="w-4 h-4" />;
    if (item.category === 'self-hosted') return <Server className="w-4 h-4" />;
    if (item.category === 'open') return <Radio className="w-4 h-4" />;
    return <FileCode2 className="w-4 h-4" />;
  };

  const renderStatusPill = (
    status: SourceDiagnosticStatus,
    extra?: {
      source?: MusicSourceConfig;
      report?: SourceDiagnosticReport | null;
      updateInfo?: MusicSourceUpdateInfo | null;
    }
  ) => {
    const unified = extra?.source
      ? resolveEchoSourceStatus({
          source: extra.source,
          report: extra.report,
          updateInfo: extra.updateInfo,
        })
      : null;

    if (unified === 'disabled') {
      return (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
          style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
        >
          {t('musicCenter.diagDisabled')}
        </span>
      );
    }
    if (unified === 'outdated') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-sky-500/15 text-sky-600 dark:text-sky-400">
          <RefreshCw className="w-3 h-3" />
          {t('musicCenter.diagOutdated')}
        </span>
      );
    }
    if (unified === 'timeout') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-orange-500/15 text-orange-600 dark:text-orange-400">
          <Activity className="w-3 h-3" />
          {t('musicCenter.diagTimeout')}
        </span>
      );
    }
    if (status === 'healthy') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="w-3 h-3" />
          {t('musicCenter.diagHealthy')}
        </span>
      );
    }
    if (status === 'partial') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-600 dark:text-amber-400">
          <Activity className="w-3 h-3" />
          {t('musicCenter.diagPartial')}
        </span>
      );
    }
    if (status === 'error') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-500/15 text-rose-600 dark:text-rose-400">
          <XCircle className="w-3 h-3" />
          {t('musicCenter.diagError')}
        </span>
      );
    }
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
        style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
      >
        {t('musicCenter.diagUntested')}
      </span>
    );
  };

  const toggleBatchSelect = (id: string) => {
    setConfirmBatchDelete(false);
    setSelectedBatchIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <section
      className="rounded-3xl border p-4 sm:p-5 space-y-4 min-w-0 max-w-full"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="w-8 h-8 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent-text)',
              }}
            >
              <Layers className="w-4 h-4" />
            </div>
            <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              {t('musicCenter.title')}
            </h3>
            <span
              className="px-2.5 py-0.5 rounded-full text-[11px] font-medium"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-secondary)',
              }}
            >
              {t('musicCenter.installedCount', { count: sources.length })}
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              {t('musicCenter.healthyCount', { count: healthyCount })}
            </span>
          </div>
          <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
            {t('musicCenter.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenAddFlow('single-url')}
            className="echo-btn-primary !h-8 !px-3 !text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('music.addSource')}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            title={t('chapEd.close')}
            aria-label={t('chapEd.close')}
            className="echo-btn-secondary !h-8 !px-2.5 !text-xs"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 4 Navigation Tabs */}
      <div
        className="flex flex-wrap gap-1.5 p-1 rounded-2xl border"
        style={{
          backgroundColor: 'var(--bg-app)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {(
          [
            { id: 'plaza', label: t('musicCenter.tabPlaza'), icon: Sparkles },
            {
              id: 'mine',
              label: `${t('musicCenter.tabMine')} (${sources.length})`,
              icon: ShieldCheck,
            },
            { id: 'add', label: t('musicCenter.tabAdd'), icon: Plus },
            { id: 'diagnostics', label: t('musicCenter.tabDiagnostics'), icon: Wrench },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
              onClick={() => onTabChange(tab.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer"
              style={{
                backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
              }}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* A. Source Plaza */}
      {activeTab === 'plaza' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: t('musicCenter.catAll') },
                { id: 'domestic', label: t('musicCenter.catDomestic') },
                { id: 'overseas', label: t('musicCenter.catOverseas') },
                { id: 'open', label: t('musicCenter.catOpen') },
                { id: 'self-hosted', label: t('musicCenter.catSelfHosted') },
              ] as const
            ).map((cat) => {
              const active = plazaCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPlazaCategory(cat.id)}
                  className="px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                    borderColor: active
                      ? 'color-mix(in srgb, var(--accent) 40%, transparent)'
                      : 'var(--border-subtle)',
                    color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                  }}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredPlazaItems.map((item) => {
              const isNativeInstalled =
                item.installKind === 'native-open' && installedIds.has(item.id);
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-colors hover:border-[color-mix(in_srgb,var(--accent)_35%,transparent)]"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: 'var(--accent-soft)',
                            color: 'var(--accent-text)',
                          }}
                        >
                          {renderCategoryIcon(item)}
                        </div>
                        <div className="min-w-0">
                          <div
                            className="text-sm font-semibold truncate"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {isZh ? item.name : item.nameEn}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            <span>{isZh ? item.typeLabel : item.typeLabelEn}</span>
                            <span>·</span>
                            <span>{item.version}</span>
                          </div>
                        </div>
                      </div>
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0"
                        style={{
                          backgroundColor: isNativeInstalled
                            ? 'color-mix(in srgb, #10b981 15%, transparent)'
                            : 'var(--bg-surface)',
                          color: isNativeInstalled ? '#10b981' : 'var(--text-muted)',
                        }}
                      >
                        {isNativeInstalled
                          ? t('musicCenter.installedBadge')
                          : isZh
                            ? item.accessNote
                            : item.accessNoteEn}
                      </span>
                    </div>

                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {isZh ? item.description : item.descriptionEn}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap gap-1">
                      {item.capabilities.map((cap) => (
                        <span
                          key={cap}
                          className="px-2 py-0.5 rounded-md text-[10px] font-medium"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {CAP_LABEL_KEYS[cap] ? t(CAP_LABEL_KEYS[cap]) : cap}
                        </span>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={isNativeInstalled}
                      onClick={() => handlePlazaAction(item)}
                      className={
                        isNativeInstalled
                          ? 'echo-btn-secondary !h-7 !px-2.5 !text-[11px] opacity-60 cursor-default'
                          : 'echo-btn-primary !h-7 !px-3 !text-[11px]'
                      }
                    >
                      {isNativeInstalled ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>{t('musicCenter.installedBadge')}</span>
                        </>
                      ) : item.installKind === 'native-open' ? (
                        <>
                          <Download className="w-3 h-3" />
                          <span>{t('musicCenter.installBtn')}</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3 h-3" />
                          <span>{t('musicCenter.configureBtn')}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* B. My Sources */}
      {activeTab === 'mine' && (
        <div className="space-y-3">
          {sources.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setBatchMode((v) => !v);
                    setSelectedBatchIds([]);
                    setConfirmBatchDelete(false);
                    setConfirmDeleteSourceId(null);
                  }}
                  className="echo-btn-secondary !h-7 !px-2.5 !text-xs"
                >
                  {t('musicCenter.batchMode')}
                </button>
                {batchMode && (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmBatchDelete(false);
                      if (selectedBatchIds.length === sources.length) {
                        setSelectedBatchIds([]);
                      } else {
                        setSelectedBatchIds(sources.map((s) => s.id));
                      }
                    }}
                    className="echo-btn-secondary !h-7 !px-2.5 !text-xs"
                  >
                    {selectedBatchIds.length === sources.length
                      ? t('musicCenter.deselectAll')
                      : t('musicCenter.selectAll')}
                  </button>
                )}
              </div>

              {batchMode && selectedBatchIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onBatchEnable(selectedBatchIds, true);
                      setSelectedBatchIds([]);
                    }}
                    className="echo-btn-secondary !h-7 !px-2.5 !text-xs"
                  >
                    {t('musicCenter.batchEnable')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onBatchEnable(selectedBatchIds, false);
                      setSelectedBatchIds([]);
                    }}
                    className="echo-btn-secondary !h-7 !px-2.5 !text-xs"
                  >
                    {t('musicCenter.batchDisable')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!confirmBatchDelete) {
                        setConfirmBatchDelete(true);
                        return;
                      }
                      onBatchDelete(selectedBatchIds);
                      setSelectedBatchIds([]);
                      setConfirmBatchDelete(false);
                    }}
                    className="inline-flex items-center gap-1 h-7 px-2.5 rounded-xl text-xs font-medium bg-rose-500/15 text-rose-600 dark:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>
                      {confirmBatchDelete
                        ? t('musicCenter.batchDeleteConfirm', { count: selectedBatchIds.length })
                        : `${t('musicCenter.batchDelete')} (${selectedBatchIds.length})`}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {sources.length === 0 ? (
            <div
              className="rounded-2xl border border-dashed p-6 text-center text-xs"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              {t('musicCenter.emptyMine')}
            </div>
          ) : (
            <div className="space-y-2">
              {sources.map((src, idx) => {
                const enabled = src.enabled !== false;
                const diag = diagnosticsMap[src.id];
                const upd = sourceUpdateMap[src.id];
                const history = listPluginVersionHistory(src.id);
                const isExpanded = expandedLogSourceId === src.id;
                const isSelected = selectedBatchIds.includes(src.id);

                return (
                  <div
                    key={src.id}
                    className="rounded-2xl border p-3 space-y-2.5 transition-opacity"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      opacity: enabled ? 1 : 0.65,
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {batchMode && (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleBatchSelect(src.id)}
                            aria-label={src.name}
                            className="rounded cursor-pointer"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className="text-sm font-semibold truncate"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {src.name}
                            </span>
                            {src.version && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[10px] font-mono"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  color: 'var(--text-muted)',
                                }}
                              >
                                v{src.version.replace(/^v/i, '')}
                              </span>
                            )}
                            <span
                              className="px-2 py-0.5 rounded-full text-[10px] font-medium"
                              style={{
                                backgroundColor: enabled
                                  ? 'var(--accent-soft)'
                                  : 'var(--bg-elevated)',
                                color: enabled ? 'var(--accent-text)' : 'var(--text-muted)',
                              }}
                            >
                              {enabled
                                ? t('musicCenter.enabledBadge')
                                : t('musicCenter.disabledBadge')}
                            </span>
                            {renderStatusPill(diag?.status ?? 'untested', {
                              source: src,
                              report: diag,
                            })}
                          </div>
                          <div
                            className="text-[11px] flex flex-wrap items-center gap-2 mt-0.5"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <span>{src.pluginFormat ? src.pluginFormat.toUpperCase() : src.type}</span>
                            {src.pluginSizeBytes ? (
                              <span>{formatPluginSize(src.pluginSizeBytes)}</span>
                            ) : null}
                            {src.pluginSha256 ? (
                              <span className="font-mono">SHA {src.pluginSha256.slice(0, 8)}</span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      {/* Primary Controls: Enable/Disable + Test + More Actions Menu */}
                      <div className="relative flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleSourceEnabled(src.id)}
                          title={enabled ? t('musicCenter.disable') : t('musicCenter.enable')}
                          className="echo-btn-secondary !h-7 !px-2 !text-[11px]"
                        >
                          <Power className="w-3 h-3" />
                          <span>{enabled ? t('musicCenter.disable') : t('musicCenter.enable')}</span>
                        </button>
                        <button
                          type="button"
                          disabled={diagnosingSourceId === src.id}
                          onClick={() => onDiagnoseSingle(src)}
                          className="echo-btn-secondary !h-7 !px-2 !text-[11px]"
                        >
                          {diagnosingSourceId === src.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Activity className="w-3 h-3" />
                          )}
                          <span>{t('musicCenter.diagRunOne')}</span>
                        </button>
                        <div className="relative">
                          <button
                            type="button"
                            aria-expanded={openRowMenuId === src.id}
                            aria-haspopup="menu"
                            aria-label={t('musicCenter.moreActions')}
                            title={t('musicCenter.moreActions')}
                            onClick={() =>
                              setOpenRowMenuId((cur) => (cur === src.id ? null : src.id))
                            }
                            className="echo-btn-secondary !h-7 !px-2"
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>
                          {openRowMenuId === src.id && (
                            <div
                              role="menu"
                              aria-label={t('musicCenter.moreActions')}
                              className="absolute right-0 top-full mt-1.5 w-44 rounded-xl border p-1 shadow-xl z-30 space-y-0.5 text-[11px]"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                borderColor: 'var(--border-subtle)',
                              }}
                            >
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => {
                                  setOpenRowMenuId(null);
                                  onMoveSource(src.id, 'up');
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-40 text-left"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                <ArrowUp className="w-3 h-3" />
                                <span>{t('music.sourceMoveUp')}</span>
                              </button>
                              <button
                                type="button"
                                disabled={idx === sources.length - 1}
                                onClick={() => {
                                  setOpenRowMenuId(null);
                                  onMoveSource(src.id, 'down');
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-40 text-left"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                <ArrowDown className="w-3 h-3" />
                                <span>{t('music.sourceMoveDown')}</span>
                              </button>
                              {src.url && (src.type === 'plugin-js' || src.type === 'api-manifest') && (
                                <button
                                  type="button"
                                  disabled={checkingUpdateSourceId === src.id}
                                  onClick={() => {
                                    setOpenRowMenuId(null);
                                    if (upd?.hasUpdate) onApplyUpdate(src);
                                    else onCheckUpdate(src);
                                  }}
                                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-50 text-left"
                                  style={{ color: 'var(--text-primary)' }}
                                >
                                  {checkingUpdateSourceId === src.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <RefreshCw className="w-3 h-3" />
                                  )}
                                  <span>
                                    {upd?.hasUpdate
                                      ? t('music.sourceApplyUpdate', { version: upd.latestVersion })
                                      : t('music.sourceCheckUpdate')}
                                  </span>
                                </button>
                              )}
                              {history.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenRowMenuId(null);
                                    onRollbackSource(src);
                                  }}
                                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer text-left"
                                  style={{ color: 'var(--text-primary)' }}
                                >
                                  <History className="w-3 h-3" />
                                  <span>{t('musicCenter.rollback')}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenRowMenuId(null);
                                  setExpandedLogSourceId((cur) => (cur === src.id ? null : src.id));
                                  setLogRefreshTick((n) => n + 1);
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer text-left"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {isExpanded ? (
                                  <ChevronUp className="w-3 h-3" />
                                ) : (
                                  <ChevronDown className="w-3 h-3" />
                                )}
                                <span>{t('musicCenter.detailsLogs')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (confirmDeleteSourceId !== src.id) {
                                    setConfirmDeleteSourceId(src.id);
                                    return;
                                  }
                                  setConfirmDeleteSourceId(null);
                                  setOpenRowMenuId(null);
                                  onRemoveSource(src);
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-rose-500/10 cursor-pointer text-left text-rose-500"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>
                                  {confirmDeleteSourceId === src.id
                                    ? t('musicCenter.confirmDeleteOne')
                                    : t('music.removeSource')}
                                </span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Expandable Details & Run Logs */}
                    {isExpanded && (
                      <div
                        className="rounded-xl border p-3 space-y-2 text-[11px]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div
                          className="flex flex-wrap items-center gap-x-4 gap-y-1"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {src.author && (
                            <span>{t('musicCenter.metaAuthor', { author: src.author })}</span>
                          )}
                          {src.pluginIsolationMode && (
                            <span>
                              {t('musicCenter.metaIsolation', { mode: src.pluginIsolationMode })}
                            </span>
                          )}
                          {src.pluginSha256 && (
                            <span className="inline-flex items-center gap-1.5 font-mono break-all">
                              <span>{t('musicCenter.metaSha', { hash: src.pluginSha256 })}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  const hash = src.pluginSha256;
                                  if (!hash || !navigator.clipboard?.writeText) return;
                                  void navigator.clipboard
                                    .writeText(hash)
                                    .then(() => {
                                      setCopiedShaSourceId(src.id);
                                      if (shaTimerRef.current !== null) {
                                        window.clearTimeout(shaTimerRef.current);
                                      }
                                      shaTimerRef.current = window.setTimeout(() => {
                                        setCopiedShaSourceId((cur) => (cur === src.id ? null : cur));
                                        shaTimerRef.current = null;
                                      }, 1600);
                                    })
                                    .catch(() => {});
                                }}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-sans text-[10px] border cursor-pointer transition-colors"
                                style={{
                                  borderColor: 'var(--border-subtle)',
                                  color:
                                    copiedShaSourceId === src.id
                                      ? '#10b981'
                                      : 'var(--text-muted)',
                                }}
                                title={t('musicCenter.copySha')}
                              >
                                {copiedShaSourceId === src.id ? (
                                  <Check className="w-2.5 h-2.5" />
                                ) : (
                                  <Copy className="w-2.5 h-2.5" />
                                )}
                                <span>
                                  {copiedShaSourceId === src.id
                                    ? t('musicCenter.copiedSha')
                                    : t('musicCenter.copySha')}
                                </span>
                              </button>
                            </span>
                          )}
                          {src.url && (
                            <span className="break-all">
                              {t('musicCenter.metaUrl', { url: src.url })}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                            {t('musicCenter.detailsLogs')}
                          </span>
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => setLogRefreshTick((n) => n + 1)}
                              className="inline-flex items-center gap-1 text-[11px] cursor-pointer hover:underline"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <RefreshCw className="w-2.5 h-2.5" />
                              <span>{t('musicCenter.refreshLogs')}</span>
                            </button>
                            {expandedLogs.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  clearPluginLogs(src.id);
                                  setLogRefreshTick((n) => n + 1);
                                }}
                                className="text-[11px] underline cursor-pointer"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {t('musicCenter.clearLogs')}
                              </button>
                            )}
                          </div>
                        </div>

                        {expandedLogs.length === 0 ? (
                          <div style={{ color: 'var(--text-muted)' }}>{t('musicCenter.noLogs')}</div>
                        ) : (
                          <ul className="space-y-1 max-h-36 overflow-y-auto">
                            {expandedLogs.map((log) => (
                              <li
                                key={log.id}
                                className="flex items-center justify-between gap-2 py-0.5"
                              >
                                <span
                                  className="truncate"
                                  style={{
                                    color: log.ok ? 'var(--text-secondary)' : '#f43f5e',
                                  }}
                                >
                                  [{log.action}] {log.message}
                                </span>
                                <span className="shrink-0 font-mono" style={{ color: 'var(--text-muted)' }}>
                                  {typeof log.latencyMs === 'number' ? `${log.latencyMs}ms · ` : ''}
                                  {new Date(log.timestamp).toLocaleTimeString(
                                    isZh ? 'zh-CN' : 'en-US'
                                  )}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* C. Add Source Quick-Launcher */}
      {activeTab === 'add' && (
        <div className="space-y-3">
          <div>
            <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              {t('musicCenter.addGuideTitle')}
            </div>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {t('musicCenter.addGuideDesc')}
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onOpenAddFlow('single-url', 'plugin')}
              className="rounded-2xl border p-3.5 text-left flex items-center gap-3 hover:border-[color-mix(in_srgb,var(--accent)_40%,transparent)] transition-colors cursor-pointer"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <FolderOpen className="w-5 h-5 shrink-0" style={{ color: 'var(--accent-text)' }} />
              <div className="min-w-0">
                <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {t('musicCenter.addLocalPlugin')}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  LX Music / MusicFree / plugins.json
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenAddFlow('single-url')}
              className="rounded-2xl border p-3.5 text-left flex items-center gap-3 hover:border-[color-mix(in_srgb,var(--accent)_40%,transparent)] transition-colors cursor-pointer"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <Link2 className="w-5 h-5 shrink-0" style={{ color: 'var(--accent-text)' }} />
              <div className="min-w-0">
                <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {t('musicCenter.addOnlineLink')}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('musicCenter.addOnlineLinkDesc')}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenAddFlow('subsonic')}
              className="rounded-2xl border p-3.5 text-left flex items-center gap-3 hover:border-[color-mix(in_srgb,var(--accent)_40%,transparent)] transition-colors cursor-pointer"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <Server className="w-5 h-5 shrink-0" style={{ color: 'var(--accent-text)' }} />
              <div className="min-w-0">
                <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {t('musicCenter.addSubsonic')}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Navidrome / Airsonic / OpenSubsonic
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenAddFlow('m3u')}
              className="rounded-2xl border p-3.5 text-left flex items-center gap-3 hover:border-[color-mix(in_srgb,var(--accent)_40%,transparent)] transition-colors cursor-pointer"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <Radio className="w-5 h-5 shrink-0" style={{ color: 'var(--accent-text)' }} />
              <div className="min-w-0">
                <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {t('musicCenter.addM3uJson')}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  M3U / M3U8 / Custom JSON
                </div>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* D. Diagnostics */}
      {activeTab === 'diagnostics' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {(
                [
                  {
                    id: 'all' as const,
                    label: `${t('musicCenter.diagFilterAll')} ${sources.length}`,
                    tone: 'neutral',
                  },
                  {
                    id: 'healthy' as const,
                    label: `${t('musicCenter.diagHealthy')} ${diagSummary.healthy}`,
                    tone: 'emerald',
                  },
                  {
                    id: 'partial' as const,
                    label: `${t('musicCenter.diagPartial')} ${diagSummary.partial}`,
                    tone: 'amber',
                  },
                  {
                    id: 'error' as const,
                    label: `${t('musicCenter.diagError')} ${diagSummary.error}`,
                    tone: 'rose',
                  },
                  {
                    id: 'untested' as const,
                    label: `${t('musicCenter.diagUntested')} ${diagSummary.untested}`,
                    tone: 'muted',
                  },
                ] as const
              ).map((pill) => {
                const active = diagFilter === pill.id;
                const colorClass =
                  pill.tone === 'emerald'
                    ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                    : pill.tone === 'amber'
                      ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400'
                      : pill.tone === 'rose'
                        ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                        : '';
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setDiagFilter(pill.id)}
                    aria-pressed={active}
                    className={`px-2.5 py-1 rounded-full font-medium border transition-colors cursor-pointer ${colorClass}`}
                    style={{
                      backgroundColor:
                        pill.tone === 'neutral' || pill.tone === 'muted'
                          ? active
                            ? 'var(--accent-soft)'
                            : 'var(--bg-elevated)'
                          : undefined,
                      color:
                        pill.tone === 'neutral' || pill.tone === 'muted'
                          ? active
                            ? 'var(--accent-text)'
                            : 'var(--text-muted)'
                          : undefined,
                      borderColor: active
                        ? 'color-mix(in srgb, var(--accent) 55%, transparent)'
                        : 'transparent',
                    }}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={isDiagnosingAll || sources.length === 0}
              onClick={onDiagnoseAll}
              className="echo-btn-primary !h-8 !px-3 !text-xs disabled:opacity-50"
            >
              {isDiagnosingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wrench className="w-3.5 h-3.5" />
              )}
              <span>
                {isDiagnosingAll ? t('musicCenter.diagRunning') : t('musicCenter.diagRunAll')}
              </span>
            </button>
          </div>

          {sources.length === 0 ? (
            <div
              className="rounded-2xl border border-dashed p-6 text-center text-xs"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              {t('musicCenter.emptyMine')}
            </div>
          ) : filteredDiagSources.length === 0 ? (
            <div
              className="rounded-2xl border border-dashed p-5 text-center text-xs"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              {t('musicCenter.diagEmptyFilter')}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredDiagSources.map((src) => {
                const report = diagnosticsMap[src.id];
                const status: SourceDiagnosticStatus = report?.status ?? 'untested';
                const failedChecks = report
                  ? report.checks.filter((chk) => chk.state === 'fail' && chk.detail)
                  : [];
                return (
                  <div
                    key={src.id}
                    className="rounded-2xl border p-3 space-y-2"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span
                          className="text-sm font-semibold truncate"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {src.name}
                        </span>
                        {renderStatusPill(status, {
                          source: src,
                          report,
                        })}
                        {report && (
                          <span className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                            {report.latencyMs}ms
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={diagnosingSourceId === src.id || isDiagnosingAll}
                        onClick={() => onDiagnoseSingle(src)}
                        className="echo-btn-secondary !h-7 !px-2.5 !text-[11px]"
                      >
                        {diagnosingSourceId === src.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3 h-3" />
                        )}
                        <span>{t('musicCenter.diagRunOne')}</span>
                      </button>
                    </div>

                    {report && (
                      <>
                        <div className="flex flex-wrap gap-1.5">
                          {report.checks.map((chk) => (
                            <span
                              key={chk.key}
                              title={chk.detail}
                              className="px-2 py-0.5 rounded-md text-[10px] font-medium"
                              style={{
                                backgroundColor:
                                  chk.state === 'pass'
                                    ? 'color-mix(in srgb, #10b981 14%, transparent)'
                                    : chk.state === 'fail'
                                      ? 'color-mix(in srgb, #f43f5e 14%, transparent)'
                                      : 'var(--bg-surface)',
                                color:
                                  chk.state === 'pass'
                                    ? '#10b981'
                                    : chk.state === 'fail'
                                      ? '#f43f5e'
                                      : 'var(--text-muted)',
                              }}
                            >
                              {CHECK_LABEL_KEYS[chk.key] ? t(CHECK_LABEL_KEYS[chk.key]) : chk.key}
                              {chk.state === 'pass'
                                ? ' ✓'
                                : chk.state === 'fail'
                                  ? ' ✕'
                                  : ' —'}
                            </span>
                          ))}
                        </div>
                        {failedChecks.length > 0 && (
                          <ul className="space-y-1 pt-0.5">
                            {failedChecks.map((chk) => (
                              <li
                                key={chk.key}
                                className="text-[11px] rounded-lg px-2 py-1 bg-rose-500/8 text-rose-600 dark:text-rose-400 break-words"
                              >
                                <span className="font-medium">
                                  {CHECK_LABEL_KEYS[chk.key]
                                    ? t(CHECK_LABEL_KEYS[chk.key])
                                    : chk.key}
                                  :{' '}
                                </span>
                                <span>{chk.detail}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {report.summary}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
