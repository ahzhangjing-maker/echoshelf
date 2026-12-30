import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Globe, Layers, Loader2, Search, X } from 'lucide-react';
import type { I18nKey } from '../../i18n';
import {
  deduplicateSearchTracks,
  filterOnlineSearchTracks,
  formatMusicPlatformLabel,
  MUSIC_QUALITIES,
} from '../../music/pluginEngine';
import type { MusicQuality, MusicTrack } from '../../types/music';
import { MusicTrackRow } from './MusicTrackRow';

type OnlineResultFilter =
  | { type: 'all' }
  | { type: 'source'; sourceId: string }
  | { type: 'platform'; platform: string };

export interface MusicOnlineSearchBarProps {
  onlineQuery: string;
  onlineSearching: boolean;
  onlineResults: MusicTrack[] | null;
  onlineSearchErrors: Array<{ name: string; error: string }>;
  publicSearchResolverName?: string;
  sourcePriorityOrder?: string[];
  audioQuality: MusicQuality;
  currentTrackId: string | null;
  isPlaying: boolean;
  resolvingTrackId: string | null;
  favoriteIdSet: Set<string>;
  inputRef: React.RefObject<HTMLInputElement | null>;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
  onOnlineQueryChange: (val: string) => void;
  onOnlineSearch: (e: React.FormEvent) => void;
  onClearAll: () => void;
  onClearResults: () => void;
  onAudioQualityChange: (q: MusicQuality) => void;
  onPlayOnlineTrack: (track: MusicTrack) => void;
  onEnqueueNext: (track: MusicTrack) => void;
  onToggleFavorite: (trackId: string) => void;
  onDownloadTrack?: (track: MusicTrack) => void;
  downloadingTrackIdSet?: Set<string>;
}

export const MusicOnlineSearchBar: React.FC<MusicOnlineSearchBarProps> = ({
  onlineQuery,
  onlineSearching,
  onlineResults,
  onlineSearchErrors,
  publicSearchResolverName,
  sourcePriorityOrder = [],
  audioQuality,
  currentTrackId,
  isPlaying,
  resolvingTrackId,
  favoriteIdSet,
  inputRef,
  t,
  onOnlineQueryChange,
  onOnlineSearch,
  onClearAll,
  onClearResults,
  onAudioQualityChange,
  onPlayOnlineTrack,
  onEnqueueNext,
  onToggleFavorite,
  onDownloadTrack,
  downloadingTrackIdSet,
}) => {
  const [activeFilter, setActiveFilter] = useState<OnlineResultFilter>({ type: 'all' });
  const [dedupEnabled, setDedupEnabled] = useState(true);

  useEffect(() => {
    setActiveFilter({ type: 'all' });
  }, [onlineResults]);

  const filterFacets = useMemo(() => {
    const raw = onlineResults ?? [];
    const platformCounts = new Map<string, number>();
    const sourceMap = new Map<string, { id: string; name: string; count: number }>();

    for (const tr of raw) {
      const plat = (tr.platform || '').trim().toLowerCase();
      if (plat) {
        platformCounts.set(plat, (platformCounts.get(plat) ?? 0) + 1);
      }
      const existing = sourceMap.get(tr.sourceId);
      if (existing) {
        existing.count += 1;
      } else {
        sourceMap.set(tr.sourceId, { id: tr.sourceId, name: tr.sourceName, count: 1 });
      }
    }

    const orderMap = new Map(sourcePriorityOrder.map((id, i) => [id, i]));
    const sources = Array.from(sourceMap.values()).sort(
      (a, b) => (orderMap.get(a.id) ?? 999) - (orderMap.get(b.id) ?? 999)
    );
    const platforms = Array.from(platformCounts.entries()).map(([code, count]) => ({
      code,
      label: formatMusicPlatformLabel(code),
      count,
    }));

    return { sources, platforms };
  }, [onlineResults, sourcePriorityOrder]);

  const displayRows = useMemo(() => {
    const raw = onlineResults ?? [];
    const scoped =
      activeFilter.type === 'source'
        ? filterOnlineSearchTracks(raw, { sourceId: activeFilter.sourceId })
        : activeFilter.type === 'platform'
          ? filterOnlineSearchTracks(raw, { platform: activeFilter.platform })
          : raw;

    if (!dedupEnabled) {
      return {
        rows: scoped.map((tr) => ({ track: tr, altCount: 0 })),
        mergedCount: 0,
      };
    }

    const groups = deduplicateSearchTracks(scoped, sourcePriorityOrder);
    return {
      rows: groups.map((g) => ({ track: g.primary, altCount: g.alternatives.length })),
      mergedCount: Math.max(0, scoped.length - groups.length),
    };
  }, [onlineResults, activeFilter, dedupEnabled, sourcePriorityOrder]);

  const showFilterPills =
    onlineResults !== null &&
    onlineResults.length > 0 &&
    (filterFacets.platforms.length > 0 || filterFacets.sources.length > 1);

  return (
    <section
      className="rounded-2xl border p-4 space-y-3 min-w-0 max-w-full overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {publicSearchResolverName && (
        <div
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-medium"
          style={{
            backgroundColor: 'var(--accent-soft)',
            color: 'var(--accent-text)',
          }}
        >
          <Globe className="w-3.5 h-3.5 shrink-0" />
          <span className="min-w-0 break-words">
            {t('music.lxPublicSearchBanner', { name: publicSearchResolverName })}
          </span>
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <form onSubmit={onOnlineSearch} className="flex items-center gap-2 flex-1 min-w-0">
          <div
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl border flex-1 min-w-0 transition-colors focus-within:border-[var(--accent)]"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Globe className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-text)' }} />
            <input
              ref={inputRef}
              type="text"
              value={onlineQuery}
              onChange={(e) => onOnlineQueryChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && (onlineQuery || onlineResults !== null)) {
                  e.stopPropagation();
                  onClearAll();
                }
              }}
              placeholder={t('music.onlineSearchPlaceholder')}
              aria-label={t('music.onlineSearchPlaceholder')}
              className="bg-transparent text-sm outline-none w-full min-w-0"
              style={{ color: 'var(--text-primary)' }}
            />
            {onlineQuery && (
              <button
                type="button"
                onClick={onClearAll}
                aria-label={t('shelf.cancel')}
                className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={onlineSearching || !onlineQuery.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-50 shrink-0"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {onlineSearching ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Search className="w-3.5 h-3.5" />
            )}
            <span>{onlineSearching ? t('music.onlineSearching') : t('music.onlineSearchBtn')}</span>
          </button>
        </form>

        <div
          role="group"
          aria-label={t('music.qualityLabel')}
          className="inline-flex items-center gap-0.5 p-1 rounded-xl border shrink-0 self-end sm:self-auto"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {MUSIC_QUALITIES.map((q: MusicQuality) => {
            const active = audioQuality === q;
            const label =
              q === 'lossless'
                ? t('music.qualityLossless')
                : q === 'high'
                  ? t('music.qualityHigh')
                  : t('music.qualityStandard');
            return (
              <button
                key={q}
                type="button"
                onClick={() => onAudioQualityChange(q)}
                aria-pressed={active}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                style={
                  active
                    ? {
                        backgroundColor: 'var(--accent)',
                        color: '#fff',
                      }
                    : {
                        color: 'var(--text-secondary)',
                      }
                }
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {onlineResults !== null && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                {t('music.onlineResultsTitle', { count: displayRows.rows.length })}
              </span>
              {displayRows.mergedCount > 0 && (
                <span
                  className="text-[11px] px-2 py-0.5 rounded-full"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-text)',
                  }}
                >
                  {t('music.onlineDedupMerged', { count: displayRows.mergedCount })}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {onlineResults.length > 1 && (
                <button
                  type="button"
                  aria-pressed={dedupEnabled}
                  onClick={() => setDedupEnabled((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors"
                  style={
                    dedupEnabled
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
                  <Layers className="w-3 h-3" />
                  <span>{t('music.onlineDedupToggle')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClearResults}
                className="text-xs font-medium cursor-pointer hover:underline"
                style={{ color: 'var(--text-muted)' }}
              >
                {t('music.onlineSearchClear')}
              </button>
            </div>
          </div>

          {showFilterPills && (
            <div
              role="group"
              aria-label={t('music.onlineFilterAria')}
              className="flex flex-wrap items-center gap-1.5"
            >
              <button
                type="button"
                aria-pressed={activeFilter.type === 'all'}
                onClick={() => setActiveFilter({ type: 'all' })}
                className="px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer transition-colors"
                style={
                  activeFilter.type === 'all'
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
                {t('music.onlineFilterAll', { count: onlineResults.length })}
              </button>
              {filterFacets.platforms.map((plat) => {
                const isActive =
                  activeFilter.type === 'platform' && activeFilter.platform === plat.code;
                return (
                  <button
                    key={`plat:${plat.code}`}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setActiveFilter({ type: 'platform', platform: plat.code })}
                    className="px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold border cursor-pointer transition-colors"
                    style={
                      isActive
                        ? {
                            backgroundColor: 'var(--brand-coral)',
                            borderColor: 'var(--brand-coral)',
                            color: '#fff',
                          }
                        : {
                            backgroundColor: 'var(--bg-app)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    {plat.label} ({plat.count})
                  </button>
                );
              })}
              {filterFacets.sources.length > 1 &&
                filterFacets.sources.map((src) => {
                  const isActive =
                    activeFilter.type === 'source' && activeFilter.sourceId === src.id;
                  return (
                    <button
                      key={`src:${src.id}`}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setActiveFilter({ type: 'source', sourceId: src.id })}
                      className="px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer transition-colors max-w-[12rem] truncate"
                      style={
                        isActive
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
                      {src.name} ({src.count})
                    </button>
                  );
                })}
            </div>
          )}

          {onlineSearchErrors.length > 0 && (
            <div
              role="alert"
              className="w-full max-w-full overflow-hidden flex items-start gap-2 rounded-xl border px-3 py-2 text-xs"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--brand-coral) 8%, var(--bg-app))',
                borderColor: 'color-mix(in srgb, var(--brand-coral) 35%, transparent)',
                color: 'var(--text-secondary)',
              }}
            >
              <AlertCircle
                className="w-3.5 h-3.5 shrink-0 mt-0.5"
                style={{ color: 'var(--brand-coral)' }}
              />
              <div className="min-w-0 flex-1 max-h-32 overflow-y-auto pr-1 space-y-1">
                {onlineSearchErrors.map((item) => (
                  <div
                    key={item.name}
                    className="leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]"
                  >
                    <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      {item.name}：
                    </span>
                    {item.error}
                  </div>
                ))}
              </div>
            </div>
          )}

          {displayRows.rows.length === 0 ? (
            <div
              className="rounded-xl border border-dashed py-6 px-4 text-center text-xs"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              {t('music.onlineSearchEmpty')}
            </div>
          ) : (
            <div
              className="rounded-xl border divide-y overflow-hidden max-h-96 overflow-y-auto"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {displayRows.rows.map(({ track: tr, altCount }, idx) => {
                const active = tr.id === currentTrackId;
                const fav = favoriteIdSet.has(tr.id);
                return (
                  <MusicTrackRow
                    key={tr.id}
                    track={tr}
                    index={idx}
                    active={active}
                    isPlayingTrack={active && isPlaying}
                    isResolving={resolvingTrackId === tr.id}
                    isFav={fav}
                    playNextLabel={t('music.playNext')}
                    favAriaLabel={fav ? t('music.favoriteRemove') : t('music.favoriteAdd')}
                    resolvingLabel={t('music.resolvingStream')}
                    altSourcesBadge={
                      altCount > 0
                        ? t('music.onlineAltSourcesBadge', { count: altCount })
                        : undefined
                    }
                    downloadLabel={t('music.downloadTrack')}
                    isDownloading={Boolean(downloadingTrackIdSet?.has(tr.id))}
                    onPlay={onPlayOnlineTrack}
                    onEnqueueNext={onEnqueueNext}
                    onToggleFavorite={onToggleFavorite}
                    onDownload={onDownloadTrack}
                  />
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
