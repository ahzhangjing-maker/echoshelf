import type React from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpCircle,
  Check,
  Clock,
  Copy,
  Download,
  FlaskConical,
  Heart,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { I18nKey } from '../../i18n';
import { getOrderedSourcePlatforms } from '../../music/pluginEngine';
import type {
  MusicSourceConfig,
  MusicSourceProbeStatus,
  MusicSourceUpdateInfo,
  MusicTrack,
} from '../../types/music';
import type { SourceHealthResult } from '../../utils/sourceHealth';
import { SourceHealthBadge } from '../SourceHealthBadge';

export interface MusicFilterBarProps {
  selectedSourceId: string;
  selectedAlbum: string | null;
  totalTrackCount: number;
  recentCount: number;
  favoriteCount: number;
  sources: MusicSourceConfig[];
  sourceHealthMap: Record<string, SourceHealthResult>;
  sourceProbeMap?: Record<string, MusicSourceProbeStatus>;
  sourceUpdateMap?: Record<string, MusicSourceUpdateInfo>;
  checkingUpdateSourceId?: string | null;
  probingLiveSourceId?: string | null;
  confirmingRemoveSourceId: string | null;
  refreshingSourceId: string | null;
  remoteSourceCount: number;
  isProbingSources: boolean;
  isBatchProbing?: boolean;
  filteredTracks: MusicTrack[];
  hasRemoteTracks: boolean;
  searchQuery: string;
  getSourceBadge: (src: MusicSourceConfig) => string | null;
  getSourceTooltip: (src: MusicSourceConfig) => string;
  onSelectAll: () => void;
  onSelectSource: (sourceId: string) => void;
  onToggleSourcePlatform?: (sourceId: string, platform: string) => void;
  onPromoteSourcePlatform?: (sourceId: string, platform: string) => void;
  onMoveSource?: (sourceId: string, direction: 'up' | 'down') => void;
  onCheckSourceUpdate?: (src: MusicSourceConfig) => void;
  onApplySourceUpdate?: (src: MusicSourceConfig) => void;
  onProbeSourceLive?: (src: MusicSourceConfig) => void;
  onCopySourceUrl: (src: MusicSourceConfig) => void;
  onRefreshSource: (src: MusicSourceConfig) => void;
  onRequestRemoveSource: (src: MusicSourceConfig) => void;
  onCheckAllSources: () => void;
  onProbeAllAndSort?: () => void;
  onPlayFirstFiltered: () => void;
  onExportPlaylist: (format: 'm3u' | 'json') => void;
  onSearchQueryChange: (val: string) => void;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
}

export const MusicFilterBar: React.FC<MusicFilterBarProps> = ({
  selectedSourceId,
  selectedAlbum,
  totalTrackCount,
  recentCount,
  favoriteCount,
  sources,
  sourceHealthMap,
  sourceProbeMap = {},
  sourceUpdateMap = {},
  checkingUpdateSourceId = null,
  probingLiveSourceId = null,
  confirmingRemoveSourceId,
  refreshingSourceId,
  remoteSourceCount,
  isProbingSources,
  isBatchProbing = false,
  filteredTracks,
  hasRemoteTracks,
  searchQuery,
  getSourceBadge,
  getSourceTooltip,
  onSelectAll,
  onSelectSource,
  onToggleSourcePlatform,
  onPromoteSourcePlatform,
  onMoveSource,
  onCheckSourceUpdate,
  onApplySourceUpdate,
  onProbeSourceLive,
  onCopySourceUrl,
  onRefreshSource,
  onRequestRemoveSource,
  onCheckAllSources,
  onProbeAllAndSort,
  onPlayFirstFiltered,
  onExportPlaylist,
  onSearchQueryChange,
  t,
}) => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        aria-pressed={selectedSourceId === 'all' && !selectedAlbum}
        onClick={onSelectAll}
        className="px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer"
        style={
          selectedSourceId === 'all' && !selectedAlbum
            ? { backgroundColor: 'var(--accent)', color: '#fff' }
            : { backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }
        }
      >
        {t('music.allSources', { count: totalTrackCount })}
      </button>

      {recentCount > 0 && (
        <button
          type="button"
          aria-pressed={selectedSourceId === 'recent'}
          onClick={() => onSelectSource('recent')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer border"
          style={
            selectedSourceId === 'recent'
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
          <Clock className="w-3 h-3" />
          <span>
            {t('music.recentPlayed')} ({recentCount})
          </span>
        </button>
      )}

      <button
        type="button"
        aria-pressed={selectedSourceId === 'favorites'}
        onClick={() => onSelectSource('favorites')}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer border"
        style={
          selectedSourceId === 'favorites'
            ? {
                backgroundColor: 'var(--brand-coral)',
                borderColor: 'var(--brand-coral)',
                color: '#fff',
              }
            : {
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }
        }
      >
        <Heart
          className={`w-3 h-3 ${selectedSourceId === 'favorites' ? 'fill-current' : ''}`}
          style={{ color: selectedSourceId === 'favorites' ? '#fff' : 'var(--brand-coral)' }}
        />
        <span>{t('music.favorites', { count: favoriteCount })}</span>
      </button>

      {sources.map((src, srcIndex) => {
        const active = selectedSourceId === src.id;
        const isDisabledSource = src.enabled === false;
        const badge = getSourceBadge(src);
        const isDynamic =
          src.type === 'plugin-js' || src.type === 'api-manifest' || src.type === 'native-open';
        const isConfirming = confirmingRemoveSourceId === src.id;
        const probe = sourceProbeMap[src.id];
        const updateInfo = sourceUpdateMap[src.id];
        const isCheckingUpdate = checkingUpdateSourceId === src.id;
        const isLiveProbing = probingLiveSourceId === src.id || probe?.resolveStatus === 'probing';
        const capabilityLabels: string[] = [];
        if (isDynamic) {
          if (src.capabilities?.search) capabilityLabels.push(t('music.capSearch'));
          if (src.capabilities?.resolveStream) capabilityLabels.push(t('music.capResolve'));
          if (src.capabilities?.lyrics) capabilityLabels.push(t('music.capLyrics'));
        }
        return (
          <div
            key={src.id}
            title={getSourceTooltip(src)}
            className={`w-full sm:w-auto flex flex-col sm:inline-flex sm:flex-row sm:flex-wrap sm:items-center gap-1.5 sm:gap-1 max-w-full min-w-0 rounded-2xl sm:rounded-full px-3 py-2 sm:pl-2.5 sm:pr-1.5 sm:py-1 text-xs border transition-colors ${
              isDisabledSource ? 'opacity-60' : ''
            }`}
            style={{
              backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
              borderColor: isConfirming
                ? 'var(--brand-coral)'
                : probe?.resolveStatus === 'fail'
                  ? 'var(--danger)'
                  : active
                    ? 'var(--accent)'
                    : 'var(--border-subtle)',
              color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
            }}
          >
            <div className="flex items-center justify-between sm:justify-start gap-1.5 min-w-0 w-full sm:w-auto">
              <div className="flex items-center gap-1.5 min-w-0 flex-1 sm:flex-initial">
                {sources.length > 1 && (
                  <span
                    className="text-[10px] font-mono font-semibold px-1 rounded shrink-0"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    #{srcIndex + 1}
                  </span>
                )}
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectSource(src.id)}
                  className="font-medium cursor-pointer inline-flex flex-wrap items-center gap-1.5 min-w-0 text-left"
                >
                  <span className="truncate max-w-[11rem] sm:max-w-[14rem]">
                    {src.name}
                    {!isDynamic ? ` (${src.trackCount})` : ''}
                  </span>
                  {src.version && (
                    <span
                      className="text-[10px] font-mono"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      v{src.version.replace(/^v/i, '')}
                    </span>
                  )}
                  {src.author && (
                    <span
                      className="hidden sm:inline text-[10px] truncate max-w-[7rem]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      @{src.author}
                    </span>
                  )}
                  {isDisabledSource && (
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {t('musicCenter.disabledBadge')}
                    </span>
                  )}
                  {badge && (
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold"
                      style={{
                        backgroundColor: active ? 'var(--accent)' : 'var(--bg-elevated)',
                        color: active ? '#fff' : 'var(--text-muted)',
                      }}
                    >
                      {badge}
                    </span>
                  )}
                  {capabilityLabels.map((capLabel) => (
                    <span
                      key={capLabel}
                      className="hidden sm:inline text-[10px] px-1.5 py-0.5 rounded-full font-medium"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {capLabel}
                    </span>
                  ))}
                  {isDynamic && !src.capabilities?.search && (
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
                      style={{
                        backgroundColor: 'color-mix(in srgb, var(--brand-coral) 14%, var(--bg-elevated))',
                        color: 'var(--brand-coral)',
                      }}
                    >
                      {t('music.pluginNoSearchBadge')}
                    </span>
                  )}
                </button>
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                {src.url && sourceHealthMap[src.url.trim()] && (
                  <span title={t('music.probeUrlOk')} className="inline-flex items-center">
                    <SourceHealthBadge health={sourceHealthMap[src.url.trim()]} compact />
                  </span>
                )}
                {probe && probe.resolveStatus && probe.resolveStatus !== 'idle' && probe.resolveStatus !== 'probing' && (
                  <span
                    title={probe.resolveDetail || undefined}
                    className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold"
                    style={
                      probe.resolveStatus === 'ok'
                        ? {
                            backgroundColor: 'color-mix(in srgb, var(--success) 16%, transparent)',
                            color: 'var(--success)',
                          }
                        : probe.resolveStatus === 'search-only'
                          ? {
                              backgroundColor: 'color-mix(in srgb, var(--warning) 16%, transparent)',
                              color: 'var(--warning)',
                            }
                          : {
                              backgroundColor: 'color-mix(in srgb, var(--danger) 16%, transparent)',
                              color: 'var(--danger)',
                            }
                    }
                  >
                    {probe.resolveStatus === 'ok'
                      ? `${t('music.probeResolveOk')}${typeof probe.resolveLatencyMs === 'number' ? ` ${probe.resolveLatencyMs}ms` : ''}`
                      : probe.resolveStatus === 'search-only'
                        ? `${t('music.probeResolveSearchOnly')}${typeof probe.resolveLatencyMs === 'number' ? ` ${probe.resolveLatencyMs}ms` : ''}`
                        : t('music.probeResolveFail')}
                  </span>
                )}
                {sources.length > 1 && onMoveSource && (
                  <>
                    <button
                      type="button"
                      disabled={srcIndex === 0}
                      onClick={() => onMoveSource(src.id, 'up')}
                      title={t('music.sourceMoveUp')}
                      aria-label={`${t('music.sourceMoveUp')} ${src.name}`}
                      className="hidden sm:inline-flex p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-30"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={srcIndex === sources.length - 1}
                      onClick={() => onMoveSource(src.id, 'down')}
                      title={t('music.sourceMoveDown')}
                      aria-label={`${t('music.sourceMoveDown')} ${src.name}`}
                      className="hidden sm:inline-flex p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-30"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </>
                )}
                {isDynamic && onProbeSourceLive && (
                  <button
                    type="button"
                    disabled={isLiveProbing}
                    onClick={() => onProbeSourceLive(src)}
                    title={t('music.sourceLiveProbe')}
                    aria-label={`${t('music.sourceLiveProbe')} ${src.name}`}
                    className="p-1.5 sm:p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-50"
                  >
                    {isLiveProbing ? (
                      <Loader2 className="w-3.5 h-3.5 sm:w-3 sm:h-3 animate-spin" />
                    ) : (
                      <FlaskConical className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                    )}
                  </button>
                )}
                {isDynamic && src.url && updateInfo?.hasUpdate && onApplySourceUpdate ? (
                  <button
                    type="button"
                    onClick={() => onApplySourceUpdate(src)}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold text-white cursor-pointer"
                    style={{ backgroundColor: 'var(--brand-coral)' }}
                  >
                    <ArrowUpCircle className="w-3 h-3" />
                    <span>{t('music.sourceApplyUpdate', { version: updateInfo.latestVersion })}</span>
                  </button>
                ) : isDynamic && src.url && onCheckSourceUpdate ? (
                  <button
                    type="button"
                    disabled={isCheckingUpdate}
                    onClick={() => onCheckSourceUpdate(src)}
                    title={t('music.sourceCheckUpdate')}
                    aria-label={`${t('music.sourceCheckUpdate')} ${src.name}`}
                    className="hidden sm:inline-flex p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-50"
                  >
                    {isCheckingUpdate ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <ArrowUpCircle className="w-3 h-3" />
                    )}
                  </button>
                ) : null}
                {src.url && (
                  <>
                    <button
                      type="button"
                      onClick={() => onCopySourceUrl(src)}
                      title={t('music.copySourceUrl', { name: src.name })}
                      aria-label={t('music.copySourceUrl', { name: src.name })}
                      className="hidden sm:inline-flex p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRefreshSource(src)}
                      disabled={refreshingSourceId === src.id}
                      title={t('music.refreshSource')}
                      aria-label={t('music.refreshSource')}
                      className="p-1.5 sm:p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 sm:w-3 sm:h-3 ${refreshingSourceId === src.id ? 'animate-spin' : ''}`}
                      />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => onRequestRemoveSource(src)}
                  title={
                    isConfirming
                      ? t('music.confirmRemoveSource', { name: src.name })
                      : t('music.removeSource')
                  }
                  aria-label={
                    isConfirming
                      ? t('music.confirmRemoveSource', { name: src.name })
                      : t('music.removeSource')
                  }
                  className="p-1.5 sm:p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                  style={isConfirming ? { color: 'var(--brand-coral)' } : undefined}
                >
                  {isConfirming ? (
                    <Check className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                  )}
                </button>
              </div>
            </div>
            {isDynamic &&
              (() => {
                const orderedPlats = getOrderedSourcePlatforms(src);
                if (orderedPlats.length === 0) return null;
                const disabledSet = new Set(
                  (src.disabledPlatforms ?? []).map((p) => p.trim().toLowerCase())
                );
                return (
                  <div className="flex flex-wrap items-center gap-1 min-w-0 w-full sm:w-auto">
                    {orderedPlats.slice(0, 6).map((plat, pIdx) => {
                      const isDisabled = disabledSet.has(plat);
                      const label = plat.toUpperCase();
                      return (
                        <span
                          key={`plat-ctrl:${plat}`}
                          className="inline-flex items-center rounded-full overflow-hidden border"
                          style={{
                            borderColor: isDisabled
                              ? 'var(--border-subtle)'
                              : 'color-mix(in srgb, var(--accent) 32%, transparent)',
                            backgroundColor: isDisabled
                              ? 'var(--bg-elevated)'
                              : 'color-mix(in srgb, var(--accent) 12%, var(--bg-elevated))',
                          }}
                        >
                          <button
                            type="button"
                            aria-pressed={!isDisabled}
                            title={t('music.platformToggleTooltip', { platform: label })}
                            onClick={() => onToggleSourcePlatform?.(src.id, plat)}
                            className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold cursor-pointer transition-opacity ${
                              isDisabled ? 'line-through opacity-45' : ''
                            }`}
                            style={{
                              color: isDisabled ? 'var(--text-muted)' : 'var(--accent-text)',
                            }}
                          >
                            {label}
                          </button>
                          {!isDisabled && pIdx > 0 && onPromoteSourcePlatform && (
                            <button
                              type="button"
                              title={t('music.platformPromoteTooltip', { platform: label })}
                              aria-label={t('music.platformPromoteTooltip', { platform: label })}
                              onClick={() => onPromoteSourcePlatform(src.id, plat)}
                              className="pr-1 py-0.5 text-[9px] cursor-pointer hover:opacity-100 opacity-70"
                              style={{ color: 'var(--accent-text)' }}
                            >
                              ↑
                            </button>
                          )}
                        </span>
                      );
                    })}
                  </div>
                );
              })()}
          </div>
        );
      })}

      {remoteSourceCount > 0 && (
        <button
          type="button"
          onClick={onCheckAllSources}
          disabled={isProbingSources}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-60 transition-colors"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          {isProbingSources ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Activity className="w-3 h-3" />
          )}
          <span>
            {isProbingSources ? t('music.checkingConnectivity') : t('music.checkConnectivity')}
          </span>
        </button>
      )}
      {onProbeAllAndSort &&
        sources.some(
          (s) =>
            s.enabled !== false &&
            (s.type === 'plugin-js' || s.type === 'api-manifest' || s.type === 'native-open')
        ) && (
          <button
            type="button"
            onClick={onProbeAllAndSort}
            disabled={isBatchProbing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer hover:border-[var(--accent)] disabled:opacity-60 transition-colors"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'color-mix(in srgb, var(--accent) 30%, transparent)',
              color: 'var(--accent-text)',
            }}
          >
            {isBatchProbing ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <FlaskConical className="w-3 h-3" />
            )}
            <span>
              {isBatchProbing ? t('music.probeAllAndSortRunning') : t('music.probeAllAndSortBtn')}
            </span>
          </button>
        )}
    </div>

    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
      {filteredTracks.length > 0 && (
        <button
          type="button"
          onClick={onPlayFirstFiltered}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer shrink-0 transition-opacity hover:opacity-90"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          <Play className="w-3 h-3 fill-current" />
          <span>{t('music.playAllCount', { count: filteredTracks.length })}</span>
        </button>
      )}
      {hasRemoteTracks && (
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onExportPlaylist('m3u')}
            title={t('music.exportM3u')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Download className="w-3 h-3" />
            <span>M3U</span>
          </button>
          <button
            type="button"
            onClick={() => onExportPlaylist('json')}
            title={t('music.exportJson')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Download className="w-3 h-3" />
            <span>JSON</span>
          </button>
        </div>
      )}
      <div
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl border flex-1 min-w-0 w-full sm:w-64 transition-colors focus-within:border-[var(--accent)]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && searchQuery) {
              e.stopPropagation();
              onSearchQueryChange('');
            }
          }}
          aria-label={t('music.searchPlaceholder')}
          placeholder={t('music.searchPlaceholder')}
          className="bg-transparent text-xs outline-none w-full"
          style={{ color: 'var(--text-primary)' }}
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchQueryChange('')}
            aria-label={t('shelf.cancel')}
            className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  </div>
);
