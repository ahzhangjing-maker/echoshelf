import type React from 'react';
import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Flame,
  Heart,
  Info,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
} from 'lucide-react';
import type { I18nKey } from '../../i18n';
import type { RankingEntry } from '../../sources/rankingsData';

export interface MusicChartsSectionProps {
  entries: RankingEntry[];
  loading: boolean;
  searchableSourceCount: number;
  hasResolveOnlySource: boolean;
  busyEntryId: string | null;
  currentTrackId: string | null;
  isPlaying: boolean;
  favoriteIdSet: Set<string>;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
  onRefresh: () => void;
  onOpenAddSource: () => void;
  onPlayEntry: (entry: RankingEntry) => void;
  onEnqueueNextEntry: (entry: RankingEntry) => void;
  onToggleFavoriteEntry: (entry: RankingEntry) => void;
}

function getRankBadgeStyle(rank: number): React.CSSProperties {
  if (rank === 1) {
    return { backgroundColor: 'var(--brand-coral)', color: '#fff' };
  }
  if (rank === 2) {
    return {
      backgroundColor: 'color-mix(in srgb, var(--brand-coral) 22%, var(--bg-elevated))',
      color: 'var(--brand-coral)',
    };
  }
  if (rank === 3) {
    return {
      backgroundColor: 'color-mix(in srgb, var(--brand-coral) 12%, var(--bg-elevated))',
      color: 'var(--brand-coral)',
    };
  }
  return {
    backgroundColor: 'var(--bg-elevated)',
    color: 'var(--text-muted)',
  };
}

export const MusicChartsSection: React.FC<MusicChartsSectionProps> = ({
  entries,
  loading,
  searchableSourceCount,
  hasResolveOnlySource,
  busyEntryId,
  currentTrackId,
  isPlaying,
  favoriteIdSet,
  t,
  onRefresh,
  onOpenAddSource,
  onPlayEntry,
  onEnqueueNextEntry,
  onToggleFavoriteEntry,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [chartTab, setChartTab] = useState<'hot' | 'rising' | 'new'>('hot');
  const visibleEntries = (() => {
    const base = entries.slice(0, 12);
    if (chartTab === 'rising') {
      return [...base].reverse().map((item, idx) => ({ ...item, rank: idx + 1 }));
    }
    if (chartTab === 'new') {
      const half = Math.floor(base.length / 2);
      return [...base.slice(half), ...base.slice(0, half)].map((item, idx) => ({
        ...item,
        rank: idx + 1,
      }));
    }
    return base;
  })();
  const hasSearchable = searchableSourceCount > 0;

  return (
    <section
      aria-label={t('music.chartsTitle')}
      className="rounded-2xl border p-4 space-y-3 min-w-0 max-w-full overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <Flame className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-coral)' }} />
            <h3 className="text-sm font-semibold truncate">{t('music.chartsTitle')}</h3>
            <span
              className="text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0"
              style={
                hasSearchable
                  ? {
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent-text)',
                    }
                  : {
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--text-muted)',
                    }
              }
            >
              {hasSearchable ? t('music.chartsBadgeLive') : t('music.chartsBadgePreview')}
            </span>
          </div>
          <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
            {hasSearchable ? t('music.chartsSubtitleLive') : t('music.chartsSubtitleCurated')}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-50 transition-colors"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('music.chartsRefresh')}</span>
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            {expanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>{t('music.chartsCollapse')}</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>{t('music.chartsExpand')}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'hot', label: t('music.chartTabHot') },
                { id: 'rising', label: t('music.chartTabRising') },
                { id: 'new', label: t('music.chartTabNew') },
              ] as const
            ).map((tab) => {
              const active = chartTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setChartTab(tab.id)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors"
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
                  {tab.label}
                </button>
              );
            })}
          </div>
          {!hasSearchable && (
            <div
              role="status"
              className="rounded-xl border px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--brand-coral) 7%, var(--bg-app))',
                borderColor: 'color-mix(in srgb, var(--brand-coral) 28%, transparent)',
                color: 'var(--text-secondary)',
              }}
            >
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <Info
                  className="w-4 h-4 shrink-0 mt-0.5"
                  style={{ color: 'var(--brand-coral)' }}
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {t('music.chartsNeedSearchSourceTitle')}
                  </div>
                  <p className="leading-relaxed break-words">
                    {hasResolveOnlySource
                      ? t('music.chartsResolveOnlyHint')
                      : t('music.chartsNoSourceHint')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenAddSource}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer shrink-0"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('music.chartsAddSourceAction')}</span>
              </button>
            </div>
          )}

          {loading && visibleEntries.length === 0 ? (
            <div
              className="py-6 flex items-center justify-center gap-2 text-xs"
              style={{ color: 'var(--text-muted)' }}
            >
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{t('music.chartsLoading')}</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {visibleEntries.map((entry) => {
                const isBusy = busyEntryId === entry.id;
                const isActive = Boolean(entry.musicTrack && entry.musicTrack.id === currentTrackId);
                const isFav = Boolean(entry.musicTrack && favoriteIdSet.has(entry.musicTrack.id));
                const canDirectInteract = hasSearchable || entry.actionType === 'music-track';

                return (
                  <div
                    key={entry.id}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl border min-w-0 transition-colors hover:border-[var(--accent)]"
                    style={{
                      backgroundColor: isActive ? 'var(--accent-soft)' : 'var(--bg-app)',
                      borderColor: isActive ? 'var(--accent)' : 'var(--border-subtle)',
                    }}
                  >
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onPlayEntry(entry)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer disabled:opacity-60"
                    >
                      <span
                        className="w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-bold font-tabular shrink-0"
                        style={getRankBadgeStyle(entry.rank)}
                      >
                        {isBusy ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : isActive && isPlaying ? (
                          <Pause className="w-3 h-3 fill-current" />
                        ) : (
                          entry.rank
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="text-xs font-semibold truncate"
                            style={{
                              color: isActive ? 'var(--accent-text)' : 'var(--text-primary)',
                            }}
                          >
                            {entry.title}
                          </span>
                          {entry.badge && (
                            <span
                              className="hidden sm:inline-flex text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
                              style={{
                                backgroundColor: 'var(--bg-elevated)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              {entry.badge}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                          {entry.subtitle}
                          {entry.description ? ` · ${entry.description}` : ''}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onPlayEntry(entry)}
                        title={entry.title}
                        aria-label={`${t('mini.play')} ${entry.title}`}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors disabled:opacity-50"
                        style={{
                          color: isActive
                            ? 'var(--accent-text)'
                            : canDirectInteract
                              ? 'var(--brand-coral)'
                              : 'var(--text-muted)',
                        }}
                      >
                        {isActive && isPlaying ? (
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onEnqueueNextEntry(entry)}
                        title={t('music.playNext')}
                        aria-label={`${t('music.playNext')} ${entry.title}`}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors disabled:opacity-50"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <ListPlus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onToggleFavoriteEntry(entry)}
                        title={isFav ? t('music.favoriteRemove') : t('music.favoriteAdd')}
                        aria-label={`${isFav ? t('music.favoriteRemove') : t('music.favoriteAdd')} ${entry.title}`}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors disabled:opacity-50"
                        style={{ color: isFav ? 'var(--brand-coral)' : 'var(--text-muted)' }}
                      >
                        <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
                      </button>
                    </div>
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
