import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Disc3,
  Flame,
  Globe,
  Layers,
  ListMusic,
  Loader2,
  Play,
  RotateCw,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type { I18nKey } from '../../i18n';
import {
  deduplicateSearchTracks,
  filterOnlineSearchTracks,
  formatMusicPlatformLabel,
  MUSIC_QUALITIES,
} from '../../music/pluginEngine';
import {
  groupSearchResultsByAlbum,
  groupSearchResultsByArtist,
  HOT_SEARCH_KEYWORDS,
} from '../../music/searchHistory';
import type { MusicPlaylist, MusicQuality, MusicTrack } from '../../types/music';
import { triggerHaptic } from '../../utils/haptics';
import { MusicTrackRow } from './MusicTrackRow';

type OnlineResultFilter =
  | { type: 'all' }
  | { type: 'source'; sourceId: string }
  | { type: 'platform'; platform: string };

type SearchResultTab = 'songs' | 'artists' | 'albums' | 'playlists';

export interface MusicOnlineSearchBarProps {
  onlineQuery: string;
  onlineSearching: boolean;
  onlineResults: MusicTrack[] | null;
  onlineSearchErrors: Array<{ sourceId?: string; name: string; error: string }>;
  retryingSourceId?: string | null;
  onRetryFailedSource?: (sourceId: string) => void;
  hasMoreOnlineResults?: boolean;
  onlineLoadingMore?: boolean;
  onLoadMoreOnlineResults?: () => void;
  publicSearchResolverName?: string;
  browseOnlyMode?: boolean;
  searchHistory?: string[];
  playlists?: MusicPlaylist[];
  allLibraryTracks?: MusicTrack[];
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
  onCancelOnlineSearch?: () => void;
  onQuickSearch?: (keyword: string) => void;
  onRemoveSearchHistory?: (keyword: string) => void;
  onClearSearchHistory?: () => void;
  onClearAll: () => void;
  onClearResults: () => void;
  onAudioQualityChange: (q: MusicQuality) => void;
  onPlayOnlineTrack: (track: MusicTrack) => void;
  onPlayTrackList?: (tracks: MusicTrack[]) => void;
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
  retryingSourceId = null,
  onRetryFailedSource,
  hasMoreOnlineResults = false,
  onlineLoadingMore = false,
  onLoadMoreOnlineResults,
  publicSearchResolverName,
  browseOnlyMode = false,
  searchHistory = [],
  playlists = [],
  allLibraryTracks = [],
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
  onCancelOnlineSearch,
  onQuickSearch,
  onRemoveSearchHistory,
  onClearSearchHistory,
  onClearAll,
  onClearResults,
  onAudioQualityChange,
  onPlayOnlineTrack,
  onPlayTrackList,
  onEnqueueNext,
  onToggleFavorite,
  onDownloadTrack,
  downloadingTrackIdSet,
}) => {
  const [activeFilter, setActiveFilter] = useState<OnlineResultFilter>({ type: 'all' });
  const [qualityFilter, setQualityFilter] = useState<'all' | 'high' | 'lossless'>('all');
  const [activeTab, setActiveTab] = useState<SearchResultTab>('songs');
  const [selectedArtistName, setSelectedArtistName] = useState<string | null>(null);
  const [selectedAlbumName, setSelectedAlbumName] = useState<string | null>(null);
  const [dedupEnabled, setDedupEnabled] = useState(true);

  const hasOnlineResults = onlineResults !== null;
  useEffect(() => {
    if (!hasOnlineResults) {
      setActiveFilter({ type: 'all' });
      setQualityFilter('all');
      setActiveTab('songs');
      setSelectedArtistName(null);
      setSelectedAlbumName(null);
    }
  }, [hasOnlineResults]);

  const filterFacets = useMemo(() => {
    const raw = onlineResults ?? [];
    const platformCounts = new Map<string, number>();
    const sourceMap = new Map<string, { id: string; name: string; count: number }>();

    for (const tr of raw) {
      const plat = (tr.platform || '').trim().toLowerCase();
      if (plat) {
        platformCounts.set(plat, (platformCounts.get(plat) ?? 0) + 1);
      }
      const seenSourcesForTrack = new Set<string>([tr.sourceId]);
      const existing = sourceMap.get(tr.sourceId);
      if (existing) {
        existing.count += 1;
      } else {
        sourceMap.set(tr.sourceId, { id: tr.sourceId, name: tr.sourceName, count: 1 });
      }
      for (const alt of tr.alternateSources ?? []) {
        if (!alt.sourceId || seenSourcesForTrack.has(alt.sourceId)) continue;
        seenSourcesForTrack.add(alt.sourceId);
        const altExisting = sourceMap.get(alt.sourceId);
        if (altExisting) {
          altExisting.count += 1;
        } else {
          sourceMap.set(alt.sourceId, { id: alt.sourceId, name: alt.sourceName, count: 1 });
        }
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

    let highCount = 0;
    let losslessCount = 0;
    for (const tr of raw) {
      const qs = new Set<MusicQuality>([...(tr.availableQualities ?? []), ...(tr.quality ? [tr.quality] : [])]);
      if (qs.has('lossless')) losslessCount += 1;
      if (qs.has('lossless') || qs.has('high')) highCount += 1;
    }

    return { sources, platforms, highCount, losslessCount };
  }, [onlineResults, sourcePriorityOrder]);

  const displayRows = useMemo(() => {
    const raw = onlineResults ?? [];
    const scoped =
      activeFilter.type === 'source'
        ? raw.filter(
            (tr) =>
              tr.sourceId === activeFilter.sourceId ||
              (tr.alternateSources?.some((alt) => alt.sourceId === activeFilter.sourceId) ?? false)
          )
        : activeFilter.type === 'platform'
          ? filterOnlineSearchTracks(raw, { platform: activeFilter.platform })
          : raw;

    const matchesQuality = (tr: MusicTrack): boolean => {
      if (qualityFilter === 'all') return true;
      const qs = new Set<MusicQuality>([...(tr.availableQualities ?? []), ...(tr.quality ? [tr.quality] : [])]);
      if (qualityFilter === 'lossless') return qs.has('lossless');
      return qs.has('lossless') || qs.has('high');
    };

    if (!dedupEnabled) {
      const filtered = scoped.filter(matchesQuality);
      return {
        rows: filtered.map((tr) => ({ track: tr, altCount: tr.alternateSources?.length ?? 0 })),
        mergedCount: 0,
      };
    }

    const groups = deduplicateSearchTracks(scoped, sourcePriorityOrder);
    const enrichedRows = groups.map((g) => {
      if (g.alternatives.length === 0) {
        return { track: g.primary, altCount: g.primary.alternateSources?.length ?? 0 };
      }
      const existingAlts = g.primary.alternateSources ?? [];
      const seenSourceIds = new Set<string>([
        g.primary.sourceId,
        ...existingAlts.map((a) => a.sourceId),
      ]);
      const mergedAlts = [...existingAlts];
      const mergedQualities = new Set<MusicQuality>([
        ...(g.primary.availableQualities ?? []),
        ...(g.primary.quality ? [g.primary.quality] : []),
      ]);
      for (const alt of g.alternatives) {
        if (alt.quality) mergedQualities.add(alt.quality);
        for (const q of alt.availableQualities ?? []) mergedQualities.add(q);
        if (!alt.sourceId || seenSourceIds.has(alt.sourceId)) continue;
        seenSourceIds.add(alt.sourceId);
        mergedAlts.push({
          sourceId: alt.sourceId,
          sourceName: alt.sourceName,
          platform: alt.platform,
          quality: alt.quality,
          track: { ...alt, alternateSources: undefined },
        });
      }
      const enrichedPrimary: MusicTrack = {
        ...g.primary,
        availableQualities: mergedQualities.size > 0 ? Array.from(mergedQualities) : g.primary.availableQualities,
        alternateSources: mergedAlts.length > 0 ? mergedAlts : undefined,
      };
      return { track: enrichedPrimary, altCount: mergedAlts.length };
    });
    return {
      rows: enrichedRows.filter((r) => matchesQuality(r.track)),
      mergedCount: Math.max(0, scoped.length - groups.length),
    };
  }, [onlineResults, activeFilter, qualityFilter, dedupEnabled, sourcePriorityOrder]);

  const artistGroups = useMemo(
    () => groupSearchResultsByArtist(displayRows.rows.map((r) => r.track)),
    [displayRows.rows]
  );

  const albumGroups = useMemo(
    () => groupSearchResultsByAlbum(displayRows.rows.map((r) => r.track)),
    [displayRows.rows]
  );

  const matchedPlaylists = useMemo(() => {
    const q = onlineQuery.trim().toLowerCase();
    const byId = new Map(allLibraryTracks.map((tr) => [tr.id, tr]));
    return playlists
      .map((pl) => {
        const plTracks = pl.trackIds
          .map((id) => byId.get(id))
          .filter((tr): tr is MusicTrack => Boolean(tr));
        return { playlist: pl, tracks: plTracks };
      })
      .filter(
        ({ playlist, tracks: plTracks }) =>
          !q ||
          playlist.name.toLowerCase().includes(q) ||
          plTracks.some(
            (tr) =>
              tr.title.toLowerCase().includes(q) || tr.artist.toLowerCase().includes(q)
          )
      );
  }, [playlists, allLibraryTracks, onlineQuery]);

  const showFilterPills =
    onlineResults !== null &&
    onlineResults.length > 0 &&
    activeTab === 'songs' &&
    (filterFacets.platforms.length > 0 ||
      filterFacets.sources.length > 1 ||
      filterFacets.highCount > 0 ||
      filterFacets.losslessCount > 0);

  return (
    <section
      className="rounded-2xl border p-4 space-y-3 min-w-0 max-w-full overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {publicSearchResolverName ? (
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
      ) : browseOnlyMode ? (
        <div
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px]"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            color: 'var(--text-secondary)',
          }}
        >
          <Globe className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-text)' }} />
          <span className="min-w-0 break-words">{t('music.searchPublicCatalogOnlyBanner')}</span>
        </div>
      ) : null}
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
                if (e.key === 'Escape') {
                  if (onlineSearching && onCancelOnlineSearch) {
                    e.stopPropagation();
                    onCancelOnlineSearch();
                  } else if (onlineQuery || onlineResults !== null) {
                    e.stopPropagation();
                    onClearAll();
                  }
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
          {onlineSearching && onCancelOnlineSearch && (
            <button
              type="button"
              onClick={onCancelOnlineSearch}
              aria-label={t('music.cancelSearch')}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors shrink-0"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <X className="w-3.5 h-3.5" />
              <span>{t('music.cancelSearch')}</span>
            </button>
          )}
        </form>

        <div
          role="group"
          aria-label={t('music.qualityLabel')}
          className="inline-flex items-center gap-0.5 p-1 rounded-xl border shrink-0 self-start sm:self-auto w-full sm:w-auto justify-start overflow-x-auto no-scrollbar"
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
                onClick={() => {
                  triggerHaptic('selection');
                  onAudioQualityChange(q);
                }}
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

      {onlineResults === null && (
        <div className="space-y-2 pt-0.5">
          {searchHistory.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span
                className="inline-flex items-center gap-1 font-medium mr-0.5"
                style={{ color: 'var(--text-muted)' }}
              >
                <Clock className="w-3 h-3" />
                <span>{t('music.searchHistoryLabel')}</span>
              </span>
              {searchHistory.map((kw) => (
                <span
                  key={`hist:${kw}`}
                  className="inline-flex items-center gap-1 rounded-full border pl-2.5 pr-1.5 py-0.5"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onQuickSearch?.(kw)}
                    className="cursor-pointer hover:text-[var(--accent-text)] transition-colors"
                  >
                    {kw}
                  </button>
                  {onRemoveSearchHistory && (
                    <button
                      type="button"
                      aria-label={`${t('toast.dismiss')} ${kw}`}
                      onClick={() => onRemoveSearchHistory(kw)}
                      className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer opacity-70 hover:opacity-100"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}
                </span>
              ))}
              {onClearSearchHistory && (
                <button
                  type="button"
                  onClick={onClearSearchHistory}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] cursor-pointer hover:bg-[var(--bg-elevated)]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{t('music.searchHistoryClear')}</span>
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span
              className="inline-flex items-center gap-1 font-medium mr-0.5"
              style={{ color: 'var(--text-muted)' }}
            >
              <Flame className="w-3 h-3" style={{ color: 'var(--brand-coral)' }} />
              <span>{t('music.searchHotLabel')}</span>
            </span>
            {HOT_SEARCH_KEYWORDS.map((kw) => (
              <button
                key={`hot:${kw}`}
                type="button"
                onClick={() => onQuickSearch?.(kw)}
                className="px-2.5 py-0.5 rounded-full border cursor-pointer hover:border-[var(--accent)] hover:text-[var(--accent-text)] transition-colors"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {kw}
              </button>
            ))}
          </div>
        </div>
      )}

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
              {filterFacets.highCount > 0 && (
                <button
                  type="button"
                  aria-pressed={qualityFilter === 'high'}
                  onClick={() => setQualityFilter((prev) => (prev === 'high' ? 'all' : 'high'))}
                  className="px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold border cursor-pointer transition-colors"
                  style={
                    qualityFilter === 'high'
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
                  HQ+ ({filterFacets.highCount})
                </button>
              )}
              {filterFacets.losslessCount > 0 && (
                <button
                  type="button"
                  aria-pressed={qualityFilter === 'lossless'}
                  onClick={() => setQualityFilter((prev) => (prev === 'lossless' ? 'all' : 'lossless'))}
                  className="px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold border cursor-pointer transition-colors"
                  style={
                    qualityFilter === 'lossless'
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
                  SQ / FLAC ({filterFacets.losslessCount})
                </button>
              )}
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
              <div className="min-w-0 flex-1 max-h-32 overflow-y-auto pr-1 space-y-1.5">
                {onlineSearchErrors.map((item) => {
                  const isRetrying = Boolean(item.sourceId && retryingSourceId === item.sourceId);
                  return (
                    <div
                      key={item.sourceId || item.name}
                      className="flex items-start justify-between gap-2 leading-relaxed"
                    >
                      <div className="min-w-0 flex-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                        <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                          {item.name}：
                        </span>
                        {item.error}
                      </div>
                      {item.sourceId && onRetryFailedSource && (
                        <button
                          type="button"
                          disabled={Boolean(retryingSourceId)}
                          onClick={() => onRetryFailedSource(item.sourceId!)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-medium cursor-pointer disabled:opacity-50 shrink-0 hover:bg-[var(--bg-elevated)]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--accent-text)',
                          }}
                        >
                          {isRetrying ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RotateCw className="w-3 h-3" />
                          )}
                          <span>{t('musicCenter.retrySource')}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {onlineResults !== null && onlineResults.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5" role="tablist">
              {(
                [
                  { id: 'songs', label: t('music.searchTabSongs'), count: displayRows.rows.length },
                  { id: 'artists', label: t('music.searchTabArtists'), count: artistGroups.length },
                  { id: 'albums', label: t('music.searchTabAlbums'), count: albumGroups.length },
                  {
                    id: 'playlists',
                    label: t('music.searchTabPlaylists'),
                    count: matchedPlaylists.length,
                  },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setActiveTab(tab.id);
                      setSelectedArtistName(null);
                      setSelectedAlbumName(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors"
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
                    <span>{tab.label}</span>
                    <span className="text-[10px] font-tabular opacity-80">{tab.count}</span>
                  </button>
                );
              })}
            </div>
          )}

          {displayRows.rows.length === 0 ? (
            <div
              className="rounded-xl border border-dashed py-6 px-4 text-center text-xs"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              {t('music.onlineSearchEmpty')}
            </div>
          ) : activeTab === 'songs' ? (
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
              {hasMoreOnlineResults && onLoadMoreOnlineResults && (
                <div className="p-2.5 flex justify-center">
                  <button
                    type="button"
                    disabled={onlineLoadingMore || onlineSearching}
                    onClick={onLoadMoreOnlineResults}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer disabled:opacity-50 hover:bg-[var(--bg-elevated)] transition-colors"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--accent-text)',
                    }}
                  >
                    {onlineLoadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>
                      {onlineLoadingMore
                        ? t('musicCenter.loadingMore')
                        : t('musicCenter.loadMore')}
                    </span>
                  </button>
                </div>
              )}
            </div>
          ) : activeTab === 'artists' ? (
            (() => {
              const activeArtist = selectedArtistName
                ? artistGroups.find((g) => g.name === selectedArtistName) ?? null
                : null;
              if (activeArtist) {
                return (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedArtistName(null)}
                        className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer hover:underline"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>{t('music.searchBackToList')}</span>
                      </button>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold">{activeArtist.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            onPlayTrackList
                              ? onPlayTrackList(activeArtist.tracks)
                              : onPlayOnlineTrack(activeArtist.tracks[0])
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white cursor-pointer"
                          style={{ backgroundColor: 'var(--accent)' }}
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>{t('music.searchPlayAll')}</span>
                        </button>
                      </div>
                    </div>
                    <div
                      className="rounded-xl border divide-y overflow-hidden max-h-80 overflow-y-auto"
                      style={{
                        backgroundColor: 'var(--bg-app)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      {activeArtist.tracks.map((tr, idx) => {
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
                            downloadLabel={t('music.downloadTrack')}
                            isDownloading={Boolean(downloadingTrackIdSet?.has(tr.id))}
                            onPlay={(item) =>
                              onPlayTrackList
                                ? onPlayTrackList([
                                    item,
                                    ...activeArtist.tracks.filter((x) => x.id !== item.id),
                                  ])
                                : onPlayOnlineTrack(item)
                            }
                            onEnqueueNext={onEnqueueNext}
                            onToggleFavorite={onToggleFavorite}
                            onDownload={onDownloadTrack}
                          />
                        );
                      })}
                    </div>
                  </div>
                );
              }
              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {artistGroups.map((group) => (
                    <div
                      key={group.name}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl border"
                      style={{
                        backgroundColor: 'var(--bg-app)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedArtistName(group.name)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div
                          className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: 'var(--accent-soft)',
                            color: 'var(--accent-text)',
                          }}
                        >
                          <User className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{group.name}</div>
                          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {t('music.searchTrackCount', { count: group.tracks.length })}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onPlayTrackList
                            ? onPlayTrackList(group.tracks)
                            : onPlayOnlineTrack(group.tracks[0])
                        }
                        title={t('music.searchPlayAll')}
                        aria-label={`${t('music.searchPlayAll')} ${group.name}`}
                        className="p-1.5 rounded-full text-white cursor-pointer shrink-0"
                        style={{ backgroundColor: 'var(--accent)' }}
                      >
                        <Play className="w-3 h-3 fill-current" />
                      </button>
                    </div>
                  ))}
                </div>
              );
            })()
          ) : activeTab === 'albums' ? (
            albumGroups.length === 0 ? (
              <div
                className="rounded-xl border border-dashed py-5 px-4 text-center text-xs"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
              >
                {t('music.searchNoMatchingGroup')}
              </div>
            ) : (
              (() => {
                const activeAlbum = selectedAlbumName
                  ? albumGroups.find((g) => g.name === selectedAlbumName) ?? null
                  : null;
                if (activeAlbum) {
                  return (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedAlbumName(null)}
                          className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer hover:underline"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>{t('music.searchBackToList')}</span>
                        </button>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold truncate max-w-[14rem]">
                            {activeAlbum.name}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onPlayTrackList
                                ? onPlayTrackList(activeAlbum.tracks)
                                : onPlayOnlineTrack(activeAlbum.tracks[0])
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white cursor-pointer"
                            style={{ backgroundColor: 'var(--accent)' }}
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>{t('music.searchPlayAll')}</span>
                          </button>
                        </div>
                      </div>
                      <div
                        className="rounded-xl border divide-y overflow-hidden max-h-80 overflow-y-auto"
                        style={{
                          backgroundColor: 'var(--bg-app)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        {activeAlbum.tracks.map((tr, idx) => {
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
                    </div>
                  );
                }
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                    {albumGroups.map((group) => (
                      <div
                        key={group.name}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl border"
                        style={{
                          backgroundColor: 'var(--bg-app)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedAlbumName(group.name)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div
                            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: 'var(--bg-elevated)',
                              color: 'var(--accent-text)',
                            }}
                          >
                            <Disc3 className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{group.name}</div>
                            <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                              {group.subtitle ? `${group.subtitle} · ` : ''}
                              {t('music.searchTrackCount', { count: group.tracks.length })}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onPlayTrackList
                              ? onPlayTrackList(group.tracks)
                              : onPlayOnlineTrack(group.tracks[0])
                          }
                          title={t('music.searchPlayAll')}
                          aria-label={`${t('music.searchPlayAll')} ${group.name}`}
                          className="p-1.5 rounded-full text-white cursor-pointer shrink-0"
                          style={{ backgroundColor: 'var(--accent)' }}
                        >
                          <Play className="w-3 h-3 fill-current" />
                        </button>
                      </div>
                    ))}
                  </div>
                );
              })()
            )
          ) : matchedPlaylists.length === 0 ? (
            <div
              className="rounded-xl border border-dashed py-5 px-4 text-center text-xs"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              {t('music.searchNoMatchingGroup')}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {matchedPlaylists.map(({ playlist, tracks: plTracks }) => (
                <div
                  key={playlist.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent-text)',
                      }}
                    >
                      <ListMusic className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{playlist.name}</div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {t('music.searchTrackCount', { count: plTracks.length })}
                      </div>
                    </div>
                  </div>
                  {plTracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onPlayTrackList
                          ? onPlayTrackList(plTracks)
                          : onPlayOnlineTrack(plTracks[0])
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white cursor-pointer shrink-0"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>{t('music.searchPlayAll')}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
