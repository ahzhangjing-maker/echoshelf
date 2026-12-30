import type React from 'react';
import {
  Activity,
  Check,
  Clock,
  Copy,
  Download,
  Heart,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { I18nKey } from '../../i18n';
import type { MusicSourceConfig, MusicTrack } from '../../types/music';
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
  confirmingRemoveSourceId: string | null;
  refreshingSourceId: string | null;
  remoteSourceCount: number;
  isProbingSources: boolean;
  filteredTracks: MusicTrack[];
  hasRemoteTracks: boolean;
  searchQuery: string;
  getSourceBadge: (src: MusicSourceConfig) => string | null;
  getSourceTooltip: (src: MusicSourceConfig) => string;
  onSelectAll: () => void;
  onSelectSource: (sourceId: string) => void;
  onCopySourceUrl: (src: MusicSourceConfig) => void;
  onRefreshSource: (src: MusicSourceConfig) => void;
  onRequestRemoveSource: (src: MusicSourceConfig) => void;
  onCheckAllSources: () => void;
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
  confirmingRemoveSourceId,
  refreshingSourceId,
  remoteSourceCount,
  isProbingSources,
  filteredTracks,
  hasRemoteTracks,
  searchQuery,
  getSourceBadge,
  getSourceTooltip,
  onSelectAll,
  onSelectSource,
  onCopySourceUrl,
  onRefreshSource,
  onRequestRemoveSource,
  onCheckAllSources,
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

      {sources.map((src) => {
        const active = selectedSourceId === src.id;
        const badge = getSourceBadge(src);
        const isDynamic = src.type === 'plugin-js' || src.type === 'api-manifest';
        const isConfirming = confirmingRemoveSourceId === src.id;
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
            className="inline-flex flex-wrap items-center gap-1 max-w-full rounded-full pl-3 pr-1.5 py-1 text-xs border transition-colors"
            style={{
              backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
              borderColor: isConfirming
                ? 'var(--brand-coral)'
                : active
                  ? 'var(--accent)'
                  : 'var(--border-subtle)',
              color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
            }}
          >
            <button
              type="button"
              aria-pressed={active}
              onClick={() => onSelectSource(src.id)}
              className="font-medium cursor-pointer inline-flex flex-wrap items-center gap-1.5 min-w-0"
            >
              <span className="truncate max-w-[14rem]">
                {src.name}
                {!isDynamic ? ` (${src.trackCount})` : ''}
              </span>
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
                  className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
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
            {src.url && sourceHealthMap[src.url.trim()] && (
              <SourceHealthBadge health={sourceHealthMap[src.url.trim()]} compact />
            )}
            {src.url && (
              <>
                <button
                  type="button"
                  onClick={() => onCopySourceUrl(src)}
                  title={`复制音源地址：${src.name}`}
                  aria-label={`复制音源地址：${src.name}`}
                  className="p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onRefreshSource(src)}
                  disabled={refreshingSourceId === src.id}
                  title={t('music.refreshSource')}
                  aria-label={t('music.refreshSource')}
                  className="p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${refreshingSourceId === src.id ? 'animate-spin' : ''}`}
                  />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => onRequestRemoveSource(src)}
              title={isConfirming ? `再次点击确认移除「${src.name}」` : t('music.removeSource')}
              aria-label={isConfirming ? `确认移除「${src.name}」` : t('music.removeSource')}
              className="p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
              style={isConfirming ? { color: 'var(--brand-coral)' } : undefined}
            >
              {isConfirming ? <Check className="w-3 h-3" /> : <Trash2 className="w-3 h-3" />}
            </button>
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
          <span>{isProbingSources ? '检测中...' : '检测连通性'}</span>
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
          <span>播放全部 ({filteredTracks.length})</span>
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
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl border flex-1 sm:w-64 transition-colors focus-within:border-[var(--accent)]"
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
