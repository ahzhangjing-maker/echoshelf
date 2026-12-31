import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderOpen,
  Keyboard,
  ListMusic,
  Music,
  Play,
  Plus,
  Sliders,
  Upload,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { type AddMusicSourceTab, MusicAddSourcePanel } from '../components/music/MusicAddSourcePanel';
import { MusicAlbumWall } from '../components/music/MusicAlbumWall';
import { MusicChartsSection } from '../components/music/MusicChartsSection';
import { MusicDownloadQueuePanel } from '../components/music/MusicDownloadQueuePanel';
import { MusicEqModal } from '../components/music/MusicEqModal';
import { MusicFilterBar } from '../components/music/MusicFilterBar';
import { MusicOnlineSearchBar } from '../components/music/MusicOnlineSearchBar';
import { MusicPlaylistsStrip } from '../components/music/MusicPlaylistsStrip';
import { MusicTrackRow } from '../components/music/MusicTrackRow';
import {
  buildMusicDownloadFilename,
  downloadTrackToLocal,
  type MusicDownloadTask,
} from '../music/musicDownloadQueue';
import {
  buildLocalMusicTracks,
  exportTracksToJson,
  exportTracksToM3u,
  fetchMusicSourceTracks,
  parseCustomMusicJson,
  parseM3uPlaylist,
} from '../music/musicSources';
import { moveMusicSourceOrder } from '../music/musicStore';
import { countDuplicateMusicTracks } from '../music/trackDeduplicator';
import {
  importExternalPlaylistFromInput,
  mergeIncrementalPlaylistTracks,
  PLAYLIST_IMPORT_SOURCE_ID,
  resolvePlaylistTracks,
} from '../music/playlistStore';
import {
  checkMusicSourceUpdate,
  clearPluginRuntimeCache,
  diagnoseMusicSourceError,
  findFallbackTrackStream,
  importSingleUrlSource,
  isDynamicSearchableSource,
  isResolveOnlyDynamicSource,
  probeAllMusicSourcesConcurrent,
  probeMusicSourceLive,
  promoteSourcePlatform,
  searchDynamicSource,
  searchPublicMusicCatalog,
  type SkippedPluginEntry,
  sortSourcesByProbeResults,
  toggleSourcePlatform,
} from '../music/pluginEngine';
import {
  addMusicSearchHistory,
  clearMusicSearchHistory,
  loadMusicSearchHistory,
  removeMusicSearchHistory,
} from '../music/searchHistory';
import {
  buildMusicRanking,
  loadMusicRanking,
  type RankingEntry,
} from '../sources/rankingsData';
import type {
  MusicPlaylist,
  MusicSourceConfig,
  MusicSourceProbeStatus,
  MusicSourceUpdateInfo,
  MusicTrack,
} from '../types/music';
import { formatTime, generateId } from '../utils/format';
import { exportTextFile } from '../utils/exportHelper';
import { sanitizeFilename } from '../studio/audiobookBuilder';
import { probeSourcesBatch, type SourceHealthResult } from '../utils/sourceHealth';


export const MusicView: React.FC = () => {
  const { t, showToast: notify } = useEchoShelf();
  const {
    sources,
    setSources,
    tracks,
    setTracks,
    favoriteIds,
    recentTrackIds,
    playlists,
    toggleFavorite,
    createPlaylist,
    importPlaylist,
    appendTracksToPlaylist,
    renamePlaylist,
    deletePlaylist,
    removeTrackFromPlaylist,
    moveTrackInPlaylist,
    currentTrackId,
    currentTrack,
    resolvingTrackId,
    audioQuality,
    setAudioQuality,
    isPlaying,
    playTrack,
    togglePlayPause,
    enqueueNext,
    attachLrcToCurrent,
    stopIfSource,
    musicShortcutsEnabled = true,
    toggleMusicShortcuts,
    crossfadeEnabled = true,
    toggleCrossfade,
    eqPreset = 'flat',
    deduplicateTracks,
    restoredTimeSec = 0,
  } = useMusicPlayer();
  const [eqModalOpen, setEqModalOpen] = useState(false);
  const duplicateTrackCount = useMemo(() => countDuplicateMusicTracks(tracks), [tracks]);

  const [selectedSourceId, setSelectedSourceId] = useState<string>('all');
  const [selectedAlbum, setSelectedAlbum] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewPlaylistForm, setShowNewPlaylistForm] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [renamingPlaylistId, setRenamingPlaylistId] = useState<string | null>(null);
  const [renamePlaylistDraft, setRenamePlaylistDraft] = useState('');
  const [importingPlaylist, setImportingPlaylist] = useState(false);
  const [importPlaylistError, setImportPlaylistError] = useState<string | null>(null);
  const [syncingPlaylistId, setSyncingPlaylistId] = useState<string | null>(null);
  const [repairingPlaylistId, setRepairingPlaylistId] = useState<string | null>(null);

  // Lightweight local download / offline cache queue
  const [downloadTasks, setDownloadTasks] = useState<MusicDownloadTask[]>([]);
  const [downloadIncludeLrc, setDownloadIncludeLrc] = useState(true);
  const downloadControllersRef = useRef<Map<string, AbortController>>(new Map());

  // Online dynamic source search state
  const [onlineQuery, setOnlineQuery] = useState('');
  const [onlineSearching, setOnlineSearching] = useState(false);
  const [onlineResults, setOnlineResults] = useState<MusicTrack[] | null>(null);
  const [onlineSearchErrors, setOnlineSearchErrors] = useState<Array<{ name: string; error: string }>>(
    []
  );

  // Add source form state
  const [showAddPanel, setShowAddPanel] = useState(() => sources.length === 0);
  const [sourceTab, setSourceTab] = useState<AddMusicSourceTab>('single-url');
  const [sourceName, setSourceName] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [subsonicUser, setSubsonicUser] = useState('');
  const [subsonicPass, setSubsonicPass] = useState('');
  const [inlinePayload, setInlinePayload] = useState('');
  const [addSourceError, setAddSourceError] = useState<string | null>(null);
  const [bundleSkippedItems, setBundleSkippedItems] = useState<SkippedPluginEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [refreshingSourceId, setRefreshingSourceId] = useState<string | null>(null);
  const [sourceHealthMap, setSourceHealthMap] = useState<Record<string, SourceHealthResult>>({});
  const [sourceProbeMap, setSourceProbeMap] = useState<Record<string, MusicSourceProbeStatus>>({});
  const [sourceUpdateMap, setSourceUpdateMap] = useState<Record<string, MusicSourceUpdateInfo>>({});
  const [checkingUpdateSourceId, setCheckingUpdateSourceId] = useState<string | null>(null);
  const [probingLiveSourceId, setProbingLiveSourceId] = useState<string | null>(null);
  const [isBatchProbing, setIsBatchProbing] = useState(false);
  const [isProbingSources, setIsProbingSources] = useState(false);
  const [searchHistory, setSearchHistory] = useState<string[]>(() => loadMusicSearchHistory());
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [confirmingRemoveSourceId, setConfirmingRemoveSourceId] = useState<string | null>(null);
  const confirmRemoveTimerRef = useRef<number | null>(null);
  const [confirmingDeletePlaylistId, setConfirmingDeletePlaylistId] = useState<string | null>(null);
  const confirmDeletePlaylistTimerRef = useRef<number | null>(null);

  // Hot Charts / Discovery state (reusing rankingsData music charts & live dynamic search)
  const [chartEntries, setChartEntries] = useState<RankingEntry[]>(() =>
    buildMusicRanking({ tracks, favoriteIds, recentTrackIds })
  );
  const [chartsLoading, setChartsLoading] = useState(false);
  const [busyChartEntryId, setBusyChartEntryId] = useState<string | null>(null);
  const chartsSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (confirmRemoveTimerRef.current !== null) {
        window.clearTimeout(confirmRemoveTimerRef.current);
      }
      if (confirmDeletePlaylistTimerRef.current !== null) {
        window.clearTimeout(confirmDeletePlaylistTimerRef.current);
      }
      for (const ctrl of downloadControllersRef.current.values()) {
        ctrl.abort();
      }
      downloadControllersRef.current.clear();
    };
  }, []);

  const duplicateSource = useMemo(() => {
    const trimmed = sourceUrl.trim();
    if (!trimmed) return null;
    return sources.find((s) => s.url?.trim() === trimmed) ?? null;
  }, [sourceUrl, sources]);

  const localFileInputRef = useRef<HTMLInputElement | null>(null);
  const pluginFileInputRef = useRef<HTMLInputElement | null>(null);
  const onlineSearchInputRef = useRef<HTMLInputElement | null>(null);

  const favoriteIdSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const activePlaylist = useMemo(() => {
    if (!selectedSourceId.startsWith('playlist:')) return null;
    const plId = selectedSourceId.slice('playlist:'.length);
    return playlists.find((pl) => pl.id === plId) ?? null;
  }, [selectedSourceId, playlists]);

  const searchableDynamicSources = useMemo(
    () => sources.filter((src) => isDynamicSearchableSource(src)),
    [sources]
  );

  const resolveOnlyDynamicSources = useMemo(
    () => sources.filter((src) => isResolveOnlyDynamicSource(src)),
    [sources]
  );

  const hasResolveOnlyDynamicSource = resolveOnlyDynamicSources.length > 0;

  const activePublicSearchResolver = useMemo(() => {
    if (searchableDynamicSources.length > 0 || resolveOnlyDynamicSources.length === 0) return null;
    const selected = resolveOnlyDynamicSources.find((s) => s.id === selectedSourceId);
    return selected ?? resolveOnlyDynamicSources[0];
  }, [searchableDynamicSources.length, resolveOnlyDynamicSources, selectedSourceId]);

  const chartDepsRef = useRef({ tracks, favoriteIds, recentTrackIds, sources });
  chartDepsRef.current = { tracks, favoriteIds, recentTrackIds, sources };

  const searchableSourcesKey = useMemo(
    () => searchableDynamicSources.map((s) => `${s.id}:${s.lastSyncedAt ?? 0}`).join('|'),
    [searchableDynamicSources]
  );

  const refreshCharts = useCallback(async () => {
    const seq = ++chartsSeqRef.current;
    setChartsLoading(true);
    try {
      const {
        tracks: latestTracks,
        favoriteIds: latestFavorites,
        recentTrackIds: latestRecent,
        sources: latestSources,
      } = chartDepsRef.current;
      const next = await loadMusicRanking({
        tracks: latestTracks,
        favoriteIds: latestFavorites,
        recentTrackIds: latestRecent,
        sources: latestSources,
      });
      if (seq === chartsSeqRef.current) {
        setChartEntries(next);
      }
    } finally {
      if (seq === chartsSeqRef.current) {
        setChartsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void searchableSourcesKey;
    void refreshCharts();
  }, [searchableSourcesKey, refreshCharts]);

  const remoteSourceUrls = useMemo(
    () =>
      Array.from(
        new Set(sources.map((s) => s.url?.trim()).filter((u): u is string => Boolean(u)))
      ),
    [sources]
  );

  const favoriteCount = useMemo(
    () => tracks.filter((tr) => favoriteIdSet.has(tr.id)).length,
    [tracks, favoriteIdSet]
  );

  const recentTracks = useMemo(() => {
    if (recentTrackIds.length === 0) return [];
    const byId = new Map(tracks.map((tr) => [tr.id, tr]));
    const list: MusicTrack[] = [];
    for (const id of recentTrackIds) {
      const tr = byId.get(id);
      if (tr) list.push(tr);
    }
    return list;
  }, [tracks, recentTrackIds]);

  const albums = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        title: string;
        artist: string;
        coverUrl?: string;
        tracks: MusicTrack[];
      }
    >();
    for (const tr of tracks) {
      const title = tr.album?.trim() || tr.sourceName;
      const existing = map.get(title);
      if (existing) {
        existing.tracks.push(tr);
        if (!existing.coverUrl && tr.coverUrl) existing.coverUrl = tr.coverUrl;
      } else {
        map.set(title, {
          key: title,
          title,
          artist: tr.artist,
          coverUrl: tr.coverUrl,
          tracks: [tr],
        });
      }
    }
    return Array.from(map.values()).slice(0, 12);
  }, [tracks]);

  const favoriteTracks = useMemo(
    () => tracks.filter((tr) => favoriteIdSet.has(tr.id)),
    [favoriteIdSet, tracks]
  );

  const handleShufflePlayTracks = useCallback(
    (list: MusicTrack[]) => {
      if (list.length === 0) return;
      const copy = [...list];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      playTrack(copy[0], copy);
    },
    [playTrack]
  );

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = activePlaylist
      ? resolvePlaylistTracks(activePlaylist, tracks)
      : selectedSourceId === 'recent'
        ? recentTracks
        : tracks;
    return base.filter((tr) => {
      if (activePlaylist) {
        // Scoped to custom playlist order
      } else if (selectedSourceId === 'favorites') {
        if (!favoriteIdSet.has(tr.id)) return false;
      } else if (
        selectedSourceId !== 'all' &&
        selectedSourceId !== 'recent' &&
        tr.sourceId !== selectedSourceId
      ) {
        return false;
      }
      if (selectedAlbum) {
        const albumKey = tr.album?.trim() || tr.sourceName;
        if (albumKey !== selectedAlbum) return false;
      }
      if (!q) return true;
      return (
        tr.title.toLowerCase().includes(q) ||
        tr.artist.toLowerCase().includes(q) ||
        (tr.album || '').toLowerCase().includes(q) ||
        tr.sourceName.toLowerCase().includes(q)
      );
    });
  }, [
    tracks,
    recentTracks,
    activePlaylist,
    selectedSourceId,
    selectedAlbum,
    searchQuery,
    favoriteIdSet,
  ]);

  const hasRemoteTracks = useMemo(
    () => filteredTracks.some((tr) => tr.streamUrl && !tr.streamUrl.startsWith('blob:')),
    [filteredTracks]
  );

  const handlePlayTrack = useCallback(
    (tr: MusicTrack) => playTrack(tr, filteredTracks),
    [playTrack, filteredTracks]
  );

  const handlePlayOnlineTrack = useCallback(
    (tr: MusicTrack) => {
      if (
        tr.sourceId === 'public-catalog' &&
        searchableDynamicSources.length === 0 &&
        resolveOnlyDynamicSources.length === 0
      ) {
        setSourceTab('single-url');
        setShowAddPanel(true);
        notify(t('music.chartsNoSourceHint'), 'info');
        return;
      }
      playTrack(tr, onlineResults ?? [tr]);
    },
    [
      notify,
      onlineResults,
      playTrack,
      resolveOnlyDynamicSources.length,
      searchableDynamicSources.length,
      t,
    ]
  );

  const handlePlayOnlineTrackList = useCallback(
    (list: MusicTrack[]) => {
      if (list.length === 0) return;
      if (
        list[0].sourceId === 'public-catalog' &&
        searchableDynamicSources.length === 0 &&
        resolveOnlyDynamicSources.length === 0
      ) {
        setSourceTab('single-url');
        setShowAddPanel(true);
        notify(t('music.chartsNoSourceHint'), 'info');
        return;
      }
      playTrack(list[0], list);
    },
    [notify, playTrack, resolveOnlyDynamicSources.length, searchableDynamicSources.length, t]
  );

  const runOnlineSearch = async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (!q) return;

    setSearchHistory((prev) => addMusicSearchHistory(q, prev));
    setOnlineSearching(true);
    setOnlineSearchErrors([]);
    try {
      if (searchableDynamicSources.length > 0) {
        const selectedDyn = searchableDynamicSources.find((s) => s.id === selectedSourceId);
        const targets = selectedDyn ? [selectedDyn] : searchableDynamicSources;
        const settled = await Promise.allSettled(
          targets.map((src) => searchDynamicSource(src, q, 1, 25))
        );
        const merged: MusicTrack[] = [];
        const failed: Array<{ name: string; error: string }> = [];
        settled.forEach((item, idx) => {
          if (item.status === 'fulfilled') {
            merged.push(...item.value);
          } else {
            failed.push({ name: targets[idx].name, error: diagnoseMusicSourceError(item.reason) });
          }
        });
        setOnlineResults(merged);
        setOnlineSearchErrors(failed);
        if (merged.length === 0 && failed.length > 0) {
          notify(failed[0].error, 'error');
        }
      } else {
        const resolverTarget: MusicSourceConfig = activePublicSearchResolver ?? {
          id: 'public-catalog',
          name: 'Public Catalog',
          type: 'api-manifest',
          addedAt: 0,
          trackCount: 0,
        };
        try {
          const found = await searchPublicMusicCatalog(q, resolverTarget, 25);
          setOnlineResults(found);
        } catch (err) {
          const msg = diagnoseMusicSourceError(err);
          setOnlineResults([]);
          setOnlineSearchErrors([{ name: resolverTarget.name, error: msg }]);
          notify(msg, 'error');
        }
      }
    } finally {
      setOnlineSearching(false);
    }
  };

  const handleOnlineSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await runOnlineSearch(onlineQuery);
  };

  const handleChartEntryAction = async (
    entry: RankingEntry,
    action: 'play' | 'enqueue' | 'favorite'
  ) => {
    const ensureTrackStored = (tr: MusicTrack) => {
      setTracks((prev) => (prev.some((existing) => existing.id === tr.id) ? prev : [tr, ...prev]));
    };

    if (entry.actionType === 'music-track' && entry.musicTrack) {
      const tr = entry.musicTrack;
      if (action === 'play') {
        const chartQueue = chartEntries
          .map((item) => item.musicTrack)
          .filter((item): item is MusicTrack => Boolean(item));
        playTrack(tr, chartQueue.length > 0 ? chartQueue : [tr]);
        notify(t('music.chartsPlaying', { title: tr.title }), 'success');
      } else if (action === 'enqueue') {
        enqueueNext(tr);
        notify(t('music.chartsQueuedNext', { title: tr.title }), 'success');
      } else {
        ensureTrackStored(tr);
        toggleFavorite(tr.id);
      }
      return;
    }

    if (searchableDynamicSources.length === 0 && !activePublicSearchResolver) {
      if (action === 'favorite' || action === 'enqueue') {
        const metaTrack: MusicTrack = {
          id: `chart_${entry.id}`,
          title: entry.title,
          artist: entry.subtitle || 'Unknown Artist',
          streamUrl: '',
          sourceId: 'public-catalog',
          sourceName: 'Public Catalog',
          lazyResolve: true,
        };
        ensureTrackStored(metaTrack);
        if (action === 'favorite') {
          toggleFavorite(metaTrack.id);
          notify(t('music.chartsFavorited', { title: metaTrack.title }), 'success');
        } else {
          enqueueNext(metaTrack);
          notify(t('music.chartsQueuedNext', { title: metaTrack.title }), 'success');
        }
        return;
      }
      setSourceTab('single-url');
      setShowAddPanel(true);
      notify(
        t(hasResolveOnlyDynamicSource ? 'music.chartsResolveOnlyHint' : 'music.chartsNoSourceHint'),
        'info'
      );
      return;
    }

    const query = entry.searchQuery || `${entry.title} ${entry.subtitle}`.trim();
    const selectedDyn = searchableDynamicSources.find((s) => s.id === selectedSourceId);
    const orderedSources = selectedDyn
      ? [selectedDyn, ...searchableDynamicSources.filter((s) => s.id !== selectedDyn.id)]
      : searchableDynamicSources;

    setBusyChartEntryId(entry.id);
    try {
      const applyMatched = (matched: MusicTrack, list: MusicTrack[]) => {
        setChartEntries((prev) =>
          prev.map((item) =>
            item.id === entry.id
              ? { ...item, actionType: 'music-track', musicTrack: matched }
              : item
          )
        );
        if (action === 'play') {
          playTrack(matched, list);
          notify(t('music.chartsPlaying', { title: matched.title }), 'success');
        } else if (action === 'enqueue') {
          enqueueNext(matched);
          notify(t('music.chartsQueuedNext', { title: matched.title }), 'success');
        } else {
          ensureTrackStored(matched);
          toggleFavorite(matched.id);
          notify(t('music.chartsFavorited', { title: matched.title }), 'success');
        }
      };

      for (const src of orderedSources) {
        try {
          const found = await searchDynamicSource(src, query, 1, 5);
          if (found.length > 0) {
            applyMatched(found[0], found);
            return;
          }
        } catch {
          // Try next searchable source
        }
      }
      if (orderedSources.length === 0 && activePublicSearchResolver) {
        try {
          const found = await searchPublicMusicCatalog(query, activePublicSearchResolver, 5);
          if (found.length > 0) {
            applyMatched(found[0], found);
            return;
          }
        } catch {
          // Fall through to not-found toast
        }
      }
      notify(t('music.chartsNotFound', { title: entry.title }), 'info');
    } finally {
      setBusyChartEntryId(null);
    }
  };

  const importLocalFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setBusy(true);
    try {
      // Allow dropping a single .lrc file to attach live lyrics to the currently playing track
      const onlyLrc = files.every((f) => f.name.toLowerCase().endsWith('.lrc'));
      if (onlyLrc && currentTrack) {
        const text = await files[0].text();
        if (attachLrcToCurrent(text)) return;
      }

      const id = generateId('mlocal');
      const name = t('music.localSourceName');
      const loaded = await buildLocalMusicTracks(files, {
        sourceId: id,
        sourceName: name,
      });
      if (loaded.length === 0) {
        notify(t('music.localNoAudioFound'), 'error');
        return;
      }
      setSources((prev) => [
        {
          id,
          name,
          type: 'local',
          addedAt: Date.now(),
          lastSyncedAt: Date.now(),
          trackCount: loaded.length,
        },
        ...prev,
      ]);
      setTracks((prev) => [...loaded, ...prev]);
      setSelectedSourceId(id);
      setShowAddPanel(false);
      notify(t('music.localImported', { count: loaded.length }), 'success');
      playTrack(loaded[0], loaded);
    } finally {
      setBusy(false);
    }
  };

  const applyImportedSingleUrlResult = (
    imported: Awaited<ReturnType<typeof importSingleUrlSource>>
  ) => {
    setSources((prev) => [...imported.sources, ...prev]);
    if (imported.tracks.length > 0) {
      setTracks((prev) => [...imported.tracks, ...prev]);
    }
    if (imported.sources[0]) {
      setSelectedSourceId(imported.sources[0].id);
    }
    setBundleSkippedItems(imported.skipped ?? []);
    setSourceName('');
    setSourceUrl('');
    setInlinePayload('');
    setShowAddPanel(false);

    const hasSearchableImported = imported.sources.some((s) => isDynamicSearchableSource(s));
    const hasResolveOnlyImported = imported.sources.some((s) => isResolveOnlyDynamicSource(s));
    const allResolveOnlyImported =
      imported.tracks.length === 0 &&
      imported.sources.length > 0 &&
      !hasSearchableImported &&
      hasResolveOnlyImported;

    if (hasSearchableImported || hasResolveOnlyImported) {
      window.setTimeout(() => onlineSearchInputRef.current?.focus(), 120);
    }

    if (imported.skipped && imported.skipped.length > 0) {
      const summary = imported.skipped
        .slice(0, 2)
        .map((item) => item.name)
        .join('、');
      notify(
        t('music.bundleImportPartial', {
          ok: imported.sources.length,
          skipped: imported.skipped.length,
          summary,
        }),
        'warning'
      );
    } else if (allResolveOnlyImported) {
      const first = imported.sources[0];
      const platText =
        first.supportedPlatforms && first.supportedPlatforms.length > 0
          ? first.supportedPlatforms.map((p) => p.toUpperCase()).join('/')
          : 'LX';
      notify(
        imported.sources.length > 1
          ? t('music.pluginsResolveOnlyAddedMulti', { count: imported.sources.length })
          : t('music.lxResolveOnlyReadyToast', { name: first.name, platforms: platText }),
        'success'
      );
    } else if (imported.sources.length > 1) {
      notify(t('music.pluginsAddedMulti', { count: imported.sources.length }), 'success');
    } else if (imported.tracks.length > 0) {
      notify(
        t('music.sourceAdded', {
          name: imported.sources[0].name,
          count: imported.tracks.length,
        }),
        'success'
      );
    } else {
      notify(t('music.pluginAdded', { name: imported.sources[0].name }), 'success');
    }
  };

  const importLocalPluginFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setAddSourceError(null);
    setBusy(true);
    try {
      for (const file of files) {
        const text = await file.text();
        const fallbackName = file.name.replace(/\.(js|json)$/i, '');
        const imported = await importSingleUrlSource({
          rawContent: text,
          name: sourceName.trim() || fallbackName,
        });
        applyImportedSingleUrlResult(imported);
      }
    } catch (err) {
      const message = diagnoseMusicSourceError(err);
      setAddSourceError(message);
      setShowAddPanel(true);
      notify(message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePluginFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await importLocalPluginFiles([file]);
    } finally {
      e.target.value = '';
    }
  };

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddSourceError(null);
    setBusy(true);
    try {
      if (sourceTab === 'single-url') {
        if (!sourceUrl.trim() && !inlinePayload.trim()) {
          throw new Error(t('music.enterUrlOrContent'));
        }
        const imported = await importSingleUrlSource({
          url: sourceUrl.trim() || undefined,
          rawContent: sourceUrl.trim() ? undefined : inlinePayload.trim(),
          name: sourceName.trim() || undefined,
        });
        applyImportedSingleUrlResult(imported);
        return;
      }

      const id = generateId('msrc');
      const fallbackName =
        sourceTab === 'subsonic'
          ? 'OpenSubsonic / Navidrome'
          : sourceTab === 'm3u'
            ? 'M3U Playlist'
            : 'Custom JSON Source';
      const name = sourceName.trim() || fallbackName;

      let loadedTracks: MusicTrack[] = [];
      let finalName = name;

      if (sourceTab === 'subsonic') {
        const cfg: MusicSourceConfig = {
          id,
          name,
          type: 'subsonic',
          url: sourceUrl.trim(),
          username: subsonicUser.trim(),
          password: subsonicPass,
          addedAt: Date.now(),
          lastSyncedAt: Date.now(),
          trackCount: 0,
        };
        loadedTracks = await fetchMusicSourceTracks(cfg);
        cfg.trackCount = loadedTracks.length;
        setSources((prev) => [cfg, ...prev]);
      } else if (sourceTab === 'm3u') {
        if (sourceUrl.trim()) {
          const cfg: MusicSourceConfig = {
            id,
            name,
            type: 'm3u',
            url: sourceUrl.trim(),
            addedAt: Date.now(),
            lastSyncedAt: Date.now(),
            trackCount: 0,
          };
          loadedTracks = await fetchMusicSourceTracks(cfg);
          cfg.trackCount = loadedTracks.length;
          setSources((prev) => [cfg, ...prev]);
        } else if (inlinePayload.trim()) {
          loadedTracks = parseM3uPlaylist(inlinePayload, { sourceId: id, sourceName: name });
          if (loadedTracks.length === 0) {
            throw new Error(t('music.noTracksFound'));
          }
          setSources((prev) => [
            {
              id,
              name,
              type: 'm3u',
              addedAt: Date.now(),
              lastSyncedAt: Date.now(),
              trackCount: loadedTracks.length,
            },
            ...prev,
          ]);
        } else {
          throw new Error(t('music.enterUrlOrContent'));
        }
      } else {
        if (sourceUrl.trim()) {
          const cfg: MusicSourceConfig = {
            id,
            name,
            type: 'custom-json',
            url: sourceUrl.trim(),
            addedAt: Date.now(),
            lastSyncedAt: Date.now(),
            trackCount: 0,
          };
          loadedTracks = await fetchMusicSourceTracks(cfg);
          cfg.trackCount = loadedTracks.length;
          setSources((prev) => [cfg, ...prev]);
        } else if (inlinePayload.trim()) {
          const parsed = parseCustomMusicJson(inlinePayload, { sourceId: id, sourceName: name });
          loadedTracks = parsed.tracks;
          finalName = parsed.name || name;
          setSources((prev) => [
            {
              id,
              name: finalName,
              type: 'custom-json',
              addedAt: Date.now(),
              lastSyncedAt: Date.now(),
              trackCount: loadedTracks.length,
            },
            ...prev,
          ]);
        } else {
          throw new Error(t('music.enterUrlOrContent'));
        }
      }

      setTracks((prev) => [...loadedTracks, ...prev]);
      setSelectedSourceId(id);
      setSourceName('');
      setSourceUrl('');
      setSubsonicUser('');
      setSubsonicPass('');
      setInlinePayload('');
      setShowAddPanel(false);
      notify(t('music.sourceAdded', { name: finalName, count: loadedTracks.length }), 'success');
    } catch (err) {
      const message = diagnoseMusicSourceError(err) || t('music.sourceFailed');
      setAddSourceError(message);
      notify(message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const downloadingTrackIdSet = useMemo(
    () =>
      new Set(
        downloadTasks
          .filter(
            (item) =>
              item.status === 'queued' ||
              item.status === 'resolving' ||
              item.status === 'downloading'
          )
          .map((item) => item.track.id)
      ),
    [downloadTasks]
  );

  const runDownloadTask = useCallback(
    async (taskId: string, track: MusicTrack, includeLrc: boolean) => {
      const controller = new AbortController();
      downloadControllersRef.current.set(taskId, controller);
      try {
        const outcome = await downloadTrackToLocal({
          track,
          sources,
          quality: audioQuality,
          includeLrc,
          signal: controller.signal,
          onStatus: (status, progress, filename) => {
            setDownloadTasks((prev) =>
              prev.map((item) =>
                item.id === taskId
                  ? {
                      ...item,
                      status,
                      progress,
                      filename: filename || item.filename,
                      error: undefined,
                    }
                  : item
              )
            );
          },
        });
        setDownloadTasks((prev) =>
          prev.map((item) =>
            item.id === taskId
              ? {
                  ...item,
                  status: 'done',
                  progress: 100,
                  filename: outcome.filename,
                  lrcExported: outcome.lrcExported,
                }
              : item
          )
        );
        notify(t('music.downloadDoneToast', { filename: outcome.filename }), 'success');
      } catch (err) {
        const isAbort =
          controller.signal.aborted ||
          (err instanceof Error && err.name === 'AbortError');
        if (isAbort) {
          setDownloadTasks((prev) =>
            prev.map((item) =>
              item.id === taskId ? { ...item, status: 'cancelled', error: undefined } : item
            )
          );
        } else {
          const msg = err instanceof Error ? err.message : t('music.sourceFailed');
          setDownloadTasks((prev) =>
            prev.map((item) =>
              item.id === taskId ? { ...item, status: 'error', error: msg } : item
            )
          );
          notify(t('music.downloadFailedToast', { title: track.title, msg }), 'error');
        }
      } finally {
        downloadControllersRef.current.delete(taskId);
      }
    },
    [audioQuality, notify, sources, t]
  );

  const handleDownloadTrack = useCallback(
    (track: MusicTrack) => {
      if (track.streamUrl.startsWith('blob:')) return;
      const taskId = generateId('mdl');
      const initialFilename = buildMusicDownloadFilename(track, 'mp3');
      const newTask: MusicDownloadTask = {
        id: taskId,
        track,
        status: 'queued',
        progress: 0,
        filename: initialFilename,
        includeLrc: downloadIncludeLrc,
        createdAt: Date.now(),
      };
      setDownloadTasks((prev) => [newTask, ...prev].slice(0, 30));
      void runDownloadTask(taskId, track, downloadIncludeLrc);
    },
    [downloadIncludeLrc, runDownloadTask]
  );

  const handleCancelDownload = useCallback((taskId: string) => {
    downloadControllersRef.current.get(taskId)?.abort();
  }, []);

  const handleRetryDownload = useCallback(
    (taskId: string) => {
      const target = downloadTasks.find((item) => item.id === taskId);
      if (!target) return;
      setDownloadTasks((prev) =>
        prev.map((item) =>
          item.id === taskId
            ? { ...item, status: 'queued', progress: 0, error: undefined, includeLrc: downloadIncludeLrc }
            : item
        )
      );
      void runDownloadTask(taskId, target.track, downloadIncludeLrc);
    },
    [downloadIncludeLrc, downloadTasks, runDownloadTask]
  );

  const handleRemoveDownload = useCallback((taskId: string) => {
    downloadControllersRef.current.get(taskId)?.abort();
    setDownloadTasks((prev) => prev.filter((item) => item.id !== taskId));
  }, []);

  const handleClearDoneDownloads = useCallback(() => {
    setDownloadTasks((prev) =>
      prev.filter((item) => item.status !== 'done' && item.status !== 'cancelled')
    );
  }, []);

  const handleImportExternalPlaylist = async (payload: {
    name: string;
    url: string;
    rawContent: string;
  }): Promise<boolean> => {
    setImportingPlaylist(true);
    setImportPlaylistError(null);
    try {
      const parsed = await importExternalPlaylistFromInput({
        name: payload.name,
        url: payload.url,
        rawContent: payload.rawContent,
      });
      const created = importPlaylist(
        parsed.name,
        parsed.tracks,
        parsed.metadataOnlyCount,
        parsed.sourceUrl
      );
      if (created) {
        setSelectedSourceId(`playlist:${created.id}`);
        setSelectedAlbum(null);
        return true;
      }
      return false;
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('music.sourceFailed');
      setImportPlaylistError(msg);
      notify(t('playlist.importFailed', { msg }), 'error');
      return false;
    } finally {
      setImportingPlaylist(false);
    }
  };

  const handleSyncPlaylist = async (playlist: MusicPlaylist) => {
    if (!playlist.sourceUrl) return;
    setSyncingPlaylistId(playlist.id);
    try {
      const parsed = await importExternalPlaylistFromInput({
        name: playlist.name,
        url: playlist.sourceUrl,
      });
      const { addedTracks, nextTrackIds } = mergeIncrementalPlaylistTracks(
        tracks,
        playlist.trackIds,
        parsed.tracks
      );
      appendTracksToPlaylist?.(playlist.id, addedTracks, nextTrackIds, Date.now());
      if (addedTracks.length > 0) {
        notify(
          t('playlist.syncDoneToast', { name: playlist.name, added: addedTracks.length }),
          'success'
        );
      } else {
        notify(t('playlist.syncUpToDateToast', { name: playlist.name }), 'info');
      }
    } catch (err) {
      const msg = diagnoseMusicSourceError(err);
      notify(t('playlist.importFailed', { msg }), 'error');
    } finally {
      setSyncingPlaylistId(null);
    }
  };

  const handleRepairPlaylist = async (playlist: MusicPlaylist, playlistTracks: MusicTrack[]) => {
    const validSourceIds = new Set(sources.map((s) => s.id));
    const candidates = playlistTracks.filter(
      (tr) =>
        !tr.streamUrl ||
        tr.sourceId === PLAYLIST_IMPORT_SOURCE_ID ||
        tr.sourceId === 'public-catalog' ||
        (!tr.streamUrl.startsWith('blob:') && !validSourceIds.has(tr.sourceId))
    );
    if (candidates.length === 0) {
      notify(t('playlist.repairNothingToast'), 'info');
      return;
    }
    setRepairingPlaylistId(playlist.id);
    let ok = 0;
    let fail = 0;
    const patchedMap = new Map<string, MusicTrack>();
    try {
      for (const tr of candidates) {
        try {
          const outcome = await findFallbackTrackStream({
            track: tr,
            sources,
            quality: audioQuality,
            failedSourceIds: new Set<string>(),
            maxAttempts: 3,
          });
          const hit = outcome.hit;
          if (hit?.streamUrl) {
            ok += 1;
            patchedMap.set(tr.id, {
              ...tr,
              streamUrl: hit.streamUrl,
              sourceId: hit.source.id,
              sourceName: hit.source.name,
              platform: hit.matchedTrack.platform ?? tr.platform,
              rawTrack: hit.matchedTrack.rawTrack ?? tr.rawTrack,
              coverUrl: tr.coverUrl || hit.matchedTrack.coverUrl,
              lazyResolve: true,
            });
          } else {
            fail += 1;
          }
        } catch {
          fail += 1;
        }
      }
      if (patchedMap.size > 0) {
        setTracks((prev) => prev.map((tr) => patchedMap.get(tr.id) ?? tr));
      }
      notify(t('playlist.repairDoneToast', { ok, fail }), ok > 0 ? 'success' : 'info');
    } finally {
      setRepairingPlaylistId(null);
    }
  };

  const handleDownloadPlaylist = useCallback(
    (playlistTracks: MusicTrack[]) => {
      const downloadable = playlistTracks.filter((tr) => !tr.streamUrl.startsWith('blob:'));
      if (downloadable.length === 0) return;
      for (const tr of downloadable.slice(0, 30)) {
        handleDownloadTrack(tr);
      }
      notify(
        t('playlist.downloadAllStarted', { count: Math.min(downloadable.length, 30) }),
        'success'
      );
    },
    [handleDownloadTrack, notify, t]
  );

  const handleMoveSource = useCallback(
    (sourceId: string, direction: 'up' | 'down') => {
      setSources((prev) => moveMusicSourceOrder(prev, sourceId, direction));
    },
    [setSources]
  );

  const handleCheckSourceUpdate = async (src: MusicSourceConfig) => {
    if (!src.url) return;
    setCheckingUpdateSourceId(src.id);
    try {
      const info = await checkMusicSourceUpdate(src);
      setSourceUpdateMap((prev) => ({ ...prev, [src.id]: info }));
      if (info.hasUpdate) {
        notify(
          t('music.sourceUpdateAvailable', {
            name: src.name,
            latest: info.latestVersion,
            current: info.currentVersion,
          }),
          'info'
        );
      } else {
        notify(
          t('music.sourceUpToDate', {
            name: src.name,
            version: info.currentVersion,
          }),
          'success'
        );
      }
    } catch (err) {
      notify(
        t('music.sourceCheckUpdateFailed', {
          msg: err instanceof Error ? err.message : t('music.sourceFailed'),
        }),
        'error'
      );
    } finally {
      setCheckingUpdateSourceId(null);
    }
  };

  const handleToggleSourcePlatform = (sourceId: string, platform: string) => {
    const target = sources.find((s) => s.id === sourceId);
    if (!target) return;
    const wasDisabled = (target.disabledPlatforms ?? [])
      .map((p) => p.toLowerCase())
      .includes(platform.toLowerCase());
    setSources((prev) =>
      prev.map((s) => (s.id === sourceId ? toggleSourcePlatform(s, platform) : s))
    );
    notify(
      t(wasDisabled ? 'music.platformEnabledToast' : 'music.platformDisabledToast', {
        source: target.name,
        platform: platform.toUpperCase(),
      }),
      'info'
    );
  };

  const handlePromoteSourcePlatform = (sourceId: string, platform: string) => {
    const target = sources.find((s) => s.id === sourceId);
    if (!target) return;
    setSources((prev) =>
      prev.map((s) => (s.id === sourceId ? promoteSourcePlatform(s, platform) : s))
    );
    notify(
      t('music.platformPromotedToast', {
        source: target.name,
        platform: platform.toUpperCase(),
      }),
      'info'
    );
  };

  const handleApplySourceUpdate = (src: MusicSourceConfig) => {
    const info = sourceUpdateMap[src.id];
    if (!info?.updatedSource) return;
    clearPluginRuntimeCache(src.id);
    setSources((prev) =>
      prev.map((item) => (item.id === src.id ? { ...info.updatedSource!, id: src.id } : item))
    );
    setSourceUpdateMap((prev) => {
      const next = { ...prev };
      delete next[src.id];
      return next;
    });
    notify(
      t('music.sourceUpdated', {
        name: info.updatedSource.name,
        version: info.latestVersion,
      }),
      'success'
    );
  };

  const handleProbeAllAndSort = async () => {
    if (isBatchProbing) return;
    const dynamicSources = sources.filter((s) => s.type === 'plugin-js' || s.type === 'api-manifest');
    if (dynamicSources.length === 0) return;
    setIsBatchProbing(true);
    setSourceProbeMap((prev) => {
      const next = { ...prev };
      for (const s of dynamicSources) {
        next[s.id] = { ...prev[s.id], resolveStatus: 'probing' };
      }
      return next;
    });
    try {
      const results = await probeAllMusicSourcesConcurrent(sources, (srcId, status) => {
        setSourceProbeMap((prev) => ({ ...prev, [srcId]: status }));
      });
      setSources((prev) => sortSourcesByProbeResults(prev, results));
      let okCount = 0;
      let failCount = 0;
      for (const st of Object.values(results)) {
        if (st.resolveStatus === 'ok' || st.resolveStatus === 'search-only') okCount += 1;
        else failCount += 1;
      }
      notify(
        t('music.probeAllAndSortDone', { ok: okCount, fail: failCount }),
        okCount > 0 ? 'success' : 'warning'
      );
    } finally {
      setIsBatchProbing(false);
    }
  };

  const handleProbeSourceLive = async (src: MusicSourceConfig) => {
    setProbingLiveSourceId(src.id);
    setSourceProbeMap((prev) => ({
      ...prev,
      [src.id]: { ...prev[src.id], resolveStatus: 'probing' },
    }));
    try {
      const status = await probeMusicSourceLive(src);
      setSourceProbeMap((prev) => ({ ...prev, [src.id]: status }));
      if (src.url && typeof status.urlReachable === 'boolean') {
        setSourceHealthMap((prev) => ({
          ...prev,
          [src.url!.trim()]: {
            status: status.urlReachable ? 'ok' : 'error',
            latencyMs: status.urlLatencyMs,
            checkedAt: status.probedAt ?? Date.now(),
          },
        }));
      }
      const statusText =
        status.resolveStatus === 'ok'
          ? t('music.probeResolveOk')
          : status.resolveStatus === 'search-only'
            ? t('music.probeResolveSearchOnly')
            : t('music.probeResolveFail');
      notify(
        t('music.sourceLiveProbeDone', { name: src.name, status: statusText }),
        status.resolveStatus === 'ok' ? 'success' : status.resolveStatus === 'search-only' ? 'info' : 'warning'
      );
    } finally {
      setProbingLiveSourceId(null);
    }
  };

  const handleRefreshSource = async (src: MusicSourceConfig) => {
    if (!src.url) {
      notify(t('music.inlineCannotRefresh'), 'info');
      return;
    }
    setBusy(true);
    setRefreshingSourceId(src.id);
    try {
      if (src.type === 'plugin-js' || src.type === 'api-manifest') {
        const refreshed = await importSingleUrlSource({
          url: src.url,
          name: src.name,
          idGenerator: () => src.id,
        });
        const updated = refreshed.sources[0];
        if (updated) {
          clearPluginRuntimeCache(src.id);
          setSources((prev) => prev.map((s) => (s.id === src.id ? { ...updated, id: src.id } : s)));
          notify(t('music.pluginAdded', { name: updated.name }), 'success');
        }
        return;
      }

      const fresh = await fetchMusicSourceTracks(src);
      setTracks((prev) => [...fresh, ...prev.filter((tr) => tr.sourceId !== src.id)]);
      setSources((prev) =>
        prev.map((s) =>
          s.id === src.id ? { ...s, trackCount: fresh.length, lastSyncedAt: Date.now() } : s
        )
      );
      notify(t('music.sourceRefreshed', { name: src.name, count: fresh.length }), 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : t('music.sourceFailed'), 'error');
    } finally {
      setBusy(false);
      setRefreshingSourceId(null);
    }
  };

  const handleRemoveSource = (src: MusicSourceConfig) => {
    if (confirmRemoveTimerRef.current !== null) {
      window.clearTimeout(confirmRemoveTimerRef.current);
      confirmRemoveTimerRef.current = null;
    }
    setConfirmingRemoveSourceId(null);
    if (src.type === 'local') {
      for (const tr of tracks) {
        if (tr.sourceId === src.id && tr.streamUrl.startsWith('blob:')) {
          try {
            URL.revokeObjectURL(tr.streamUrl);
          } catch {
            // Ignore revoke failures
          }
        }
      }
    }
    setSources((prev) => prev.filter((s) => s.id !== src.id));
    setTracks((prev) => prev.filter((tr) => tr.sourceId !== src.id));
    setOnlineResults((prev) => (prev ? prev.filter((tr) => tr.sourceId !== src.id) : null));
    if (selectedSourceId === src.id) setSelectedSourceId('all');
    stopIfSource(src.id);
    notify(t('music.sourceRemoved', { name: src.name }), 'info');
  };

  const handleRequestRemoveSource = (src: MusicSourceConfig) => {
    if (confirmingRemoveSourceId === src.id) {
      handleRemoveSource(src);
      return;
    }
    if (confirmRemoveTimerRef.current !== null) {
      window.clearTimeout(confirmRemoveTimerRef.current);
    }
    setConfirmingRemoveSourceId(src.id);
    notify(`再次点击确认移除音源「${src.name}」`, 'info');
    confirmRemoveTimerRef.current = window.setTimeout(() => {
      setConfirmingRemoveSourceId(null);
      confirmRemoveTimerRef.current = null;
    }, 3500);
  };

  const handleCheckAllMusicSources = async () => {
    if (remoteSourceUrls.length === 0 || isProbingSources) return;
    setIsProbingSources(true);
    setSourceHealthMap((prev) => {
      const next = { ...prev };
      for (const u of remoteSourceUrls) {
        next[u] = { status: 'checking' };
      }
      return next;
    });
    try {
      await probeSourcesBatch(remoteSourceUrls, (url, result) => {
        setSourceHealthMap((prev) => ({ ...prev, [url]: result }));
      });
    } finally {
      setIsProbingSources(false);
    }
  };

  const handleCopySourceUrl = (src: MusicSourceConfig) => {
    if (!src.url) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(src.url).then(() => {
        notify(`已复制音源地址：${src.name}`, 'success');
      });
    }
  };

  const handlePasteSourceUrl = async () => {
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (!clip) {
        notify('剪贴板为空', 'info');
        return;
      }
      setSourceUrl(clip);
      if (addSourceError) setAddSourceError(null);
      notify('已粘贴音源链接', 'info');
    } catch {
      notify('请直接在输入框按 Ctrl/Cmd+V 粘贴', 'info');
    }
  };

  const getSourceTooltip = (src: MusicSourceConfig): string => {
    const lines: string[] = [src.name];
    const typeLabel =
      src.type === 'api-manifest'
        ? 'API 清单源'
        : src.type === 'plugin-js'
          ? src.pluginFormat === 'lx'
            ? 'LX 音源脚本'
            : 'JS 插件音源'
          : src.type === 'subsonic'
            ? 'Subsonic / Navidrome'
            : src.type === 'm3u'
              ? 'M3U 播放列表'
              : src.type === 'custom-json'
                ? '自定义 JSON 源'
                : '本地音乐文件';
    lines.push(`类型：${typeLabel}`);
    if (src.version) lines.push(`版本：${src.version}`);
    if (src.author) lines.push(`作者：${src.author}`);
    if (src.type === 'plugin-js' || src.type === 'api-manifest') {
      const caps: string[] = [];
      if (src.capabilities?.search) caps.push('搜索');
      if (src.capabilities?.resolveStream) caps.push('解析播放');
      if (src.capabilities?.lyrics) caps.push('歌词');
      if (caps.length > 0) lines.push(`能力：${caps.join(' / ')}`);
      if (src.supportedPlatforms && src.supportedPlatforms.length > 0) {
        lines.push(`平台：${src.supportedPlatforms.join(', ')}`);
      }
    } else {
      lines.push(`曲目：${src.trackCount}`);
    }
    if (src.url) lines.push(`地址：${src.url}`);
    if (src.lastSyncedAt) {
      lines.push(`更新：${new Date(src.lastSyncedAt).toLocaleString()}`);
    }
    return lines.join('\n');
  };

  const handleLocalFilesPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    await importLocalFiles(Array.from(fileList));
    e.target.value = '';
  };


  const handleExportPlaylist = async (format: 'm3u' | 'json') => {
    const remoteCount = filteredTracks.filter(
      (tr) => tr.streamUrl && !tr.streamUrl.startsWith('blob:')
    ).length;
    if (remoteCount === 0) {
      notify(t('music.exportEmpty'), 'info');
      return;
    }
    const label = activePlaylist
      ? activePlaylist.name
      : selectedSourceId === 'favorites'
        ? 'EchoShelf Favorites'
        : selectedSourceId === 'all'
          ? 'EchoShelf Music'
          : sources.find((s) => s.id === selectedSourceId)?.name || 'EchoShelf Playlist';
    const content =
      format === 'm3u'
        ? exportTracksToM3u(filteredTracks)
        : exportTracksToJson(filteredTracks, label);
    const mime =
      format === 'm3u' ? 'audio/x-mpegurl;charset=utf-8' : 'application/json;charset=utf-8';
    const filename = `${sanitizeFilename(label)}.${format}`;
    const result = await exportTextFile(filename, content, mime);
    if (result === 'cancelled') return;
    notify(
      t('music.exportedPlaylist', { count: remoteCount, format: format.toUpperCase() }),
      'success'
    );
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDraggingOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    const dropped = Array.from(e.dataTransfer.files);
    const pluginFiles = dropped.filter((f) => /\.(js|json)$/i.test(f.name));
    const mediaFiles = dropped.filter((f) => !/\.(js|json)$/i.test(f.name));
    if (pluginFiles.length > 0) {
      void importLocalPluginFiles(pluginFiles);
    }
    if (mediaFiles.length > 0) {
      void importLocalFiles(mediaFiles);
    }
  };

  const getSourceBadge = (src: MusicSourceConfig): string | null => {
    if (src.type === 'api-manifest') return t('music.badgeApiManifest');
    if (src.type === 'plugin-js') {
      if (src.pluginFormat === 'lx') return t('music.badgeLxPlugin');
      return t('music.badgeJsPlugin');
    }
    return null;
  };

  return (
    <div
      className="relative echo-page"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {isDraggingOver && (
        <div
          className="fixed inset-4 z-40 rounded-3xl border-2 border-dashed flex flex-col items-center justify-center gap-3 backdrop-blur-md pointer-events-none"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--bg-app) 88%, transparent)',
            borderColor: 'var(--brand-coral)',
            color: 'var(--text-primary)',
          }}
        >
          <Upload className="w-10 h-10" style={{ color: 'var(--brand-coral)' }} />
          <div className="text-base font-semibold">{t('music.dropHintWithJs')}</div>
        </div>
      )}

      <input
        ref={localFileInputRef}
        type="file"
        multiple
        accept="audio/*,.mp3,.m4a,.flac,.wav,.ogg,.opus,.aac,.lrc"
        onChange={(e) => void handleLocalFilesPicked(e)}
        className="hidden"
      />

      <input
        ref={pluginFileInputRef}
        type="file"
        accept=".js,.json,application/json,text/javascript,application/javascript"
        onChange={(e) => void handlePluginFilePicked(e)}
        className="hidden"
      />

      {/* Header */}
      <header className="echo-page-header">
        <div>
          <div className="flex items-center gap-2">
            <Music className="w-5 h-5" style={{ color: 'var(--brand-coral)' }} />
            <h2 className="font-serif-editorial echo-page-title">{t('music.title')}</h2>
          </div>
          <p className="echo-page-desc">{t('music.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <button
            type="button"
            onClick={() => localFileInputRef.current?.click()}
            disabled={busy}
            className="echo-btn-secondary"
          >
            <FolderOpen className="w-4 h-4" style={{ color: 'var(--brand-coral)' }} />
            <span>{t('music.importLocal')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddPanel((v) => !v)}
            className="echo-btn-primary"
          >
            <Plus className="w-4 h-4" />
            <span>{t('music.addSource')}</span>
          </button>
        </div>
      </header>

      {/* One-click Resume Last Session + Desktop Shortcuts Toggle */}
      {(currentTrack && !isPlaying && restoredTimeSec > 0) || toggleMusicShortcuts ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {currentTrack && !isPlaying && restoredTimeSec > 0 ? (
            <button
              type="button"
              onClick={() => togglePlayPause?.()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors min-w-0 max-w-full"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
                color: 'var(--accent-text)',
              }}
            >
              <Play className="w-3.5 h-3.5 fill-current shrink-0" />
              <span className="truncate">
                {t('music.resumeLastSession', {
                  title: currentTrack.title,
                  time: formatTime(restoredTimeSec),
                })}
              </span>
            </button>
          ) : (
            <span />
          )}

          {toggleMusicShortcuts && (
            <div className="hidden sm:inline-flex items-center gap-2 ml-auto">
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {t('music.shortcutsHintBar')}
              </span>
              <button
                type="button"
                aria-pressed={musicShortcutsEnabled}
                onClick={toggleMusicShortcuts}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                style={{
                  backgroundColor: musicShortcutsEnabled ? 'var(--bg-surface)' : 'var(--bg-app)',
                  borderColor: musicShortcutsEnabled
                    ? 'var(--border-subtle)'
                    : 'color-mix(in srgb, var(--text-muted) 25%, transparent)',
                  color: musicShortcutsEnabled ? 'var(--text-secondary)' : 'var(--text-muted)',
                }}
              >
                <Keyboard className="w-3 h-3" />
                <span>
                  {musicShortcutsEnabled
                    ? t('music.shortcutsEnabled')
                    : t('music.shortcutsDisabled')}
                </span>
              </button>
              {toggleCrossfade && (
                <button
                  type="button"
                  aria-pressed={crossfadeEnabled}
                  onClick={toggleCrossfade}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                  style={{
                    backgroundColor: crossfadeEnabled ? 'var(--accent-soft)' : 'var(--bg-app)',
                    borderColor: crossfadeEnabled
                      ? 'color-mix(in srgb, var(--accent) 35%, transparent)'
                      : 'var(--border-subtle)',
                    color: crossfadeEnabled ? 'var(--accent-text)' : 'var(--text-muted)',
                  }}
                >
                  <span>{crossfadeEnabled ? t('music.crossfadeOn') : t('music.crossfadeOff')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setEqModalOpen(true)}
                title={t('music.eqTitle')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                style={{
                  backgroundColor: eqPreset !== 'flat' ? 'var(--accent-soft)' : 'var(--bg-app)',
                  borderColor:
                    eqPreset !== 'flat'
                      ? 'color-mix(in srgb, var(--accent) 35%, transparent)'
                      : 'var(--border-subtle)',
                  color: eqPreset !== 'flat' ? 'var(--accent-text)' : 'var(--text-muted)',
                }}
              >
                <Sliders className="w-3 h-3" />
                <span>{t('music.eqButton')}</span>
              </button>
              {duplicateTrackCount > 0 && deduplicateTracks && (
                <button
                  type="button"
                  onClick={() => deduplicateTracks()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
                    color: 'var(--accent-text)',
                  }}
                >
                  <span>{t('music.dedupBtn', { count: duplicateTrackCount })}</span>
                </button>
              )}
            </div>
          )}
        </div>
      ) : null}
      <MusicEqModal open={eqModalOpen} onClose={() => setEqModalOpen(false)} />

      {/* Add Music Source Panel */}
      {showAddPanel && (
        <MusicAddSourcePanel
          sourceTab={sourceTab}
          sourceName={sourceName}
          sourceUrl={sourceUrl}
          subsonicUser={subsonicUser}
          subsonicPass={subsonicPass}
          inlinePayload={inlinePayload}
          addSourceError={addSourceError}
          duplicateSource={duplicateSource}
          busy={busy}
          pluginFileInputRef={pluginFileInputRef}
          t={t}
          onSourceTabChange={setSourceTab}
          onSourceNameChange={setSourceName}
          onSourceUrlChange={setSourceUrl}
          onSubsonicUserChange={setSubsonicUser}
          onSubsonicPassChange={setSubsonicPass}
          onInlinePayloadChange={setInlinePayload}
          onClearError={() => setAddSourceError(null)}
          onCopyError={(msg) => {
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
              void navigator.clipboard.writeText(msg).then(() => {
                notify(t('music.copiedErrorInfo'), 'success');
              });
            }
          }}
          onPasteSourceUrl={() => void handlePasteSourceUrl()}
          onRefreshDuplicate={(src) => void handleRefreshSource(src)}
          onSubmit={(e) => void handleAddSource(e)}
          onClose={() => setShowAddPanel(false)}
        />
      )}

      {/* Subscription Bundle Partial Skipped Details */}
      {bundleSkippedItems.length > 0 && (
        <section
          role="status"
          className="rounded-2xl border px-4 py-3 space-y-2 text-xs min-w-0 max-w-full overflow-hidden"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--brand-coral) 7%, var(--bg-surface))',
            borderColor: 'color-mix(in srgb, var(--brand-coral) 32%, transparent)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              {t('music.bundleImportSkippedHeader', { count: bundleSkippedItems.length })}
            </span>
            <button
              type="button"
              onClick={() => setBundleSkippedItems([])}
              aria-label={t('toast.dismiss')}
              className="p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <ul className="space-y-1 max-h-32 overflow-y-auto pr-1">
            {bundleSkippedItems.map((item, i) => (
              <li
                key={`${item.name}:${i}`}
                className="leading-relaxed break-words [overflow-wrap:anywhere]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                  {item.name}
                </span>
                <span>：{item.reason}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Online Search Bar (always available for decoupled browsing/favoriting; resolves via LX/MusicFree on play) */}
      <MusicOnlineSearchBar
        onlineQuery={onlineQuery}
        onlineSearching={onlineSearching}
        onlineResults={onlineResults}
        onlineSearchErrors={onlineSearchErrors}
        publicSearchResolverName={activePublicSearchResolver?.name}
        browseOnlyMode={
          searchableDynamicSources.length === 0 && activePublicSearchResolver === null
        }
        searchHistory={searchHistory}
        playlists={playlists}
        allLibraryTracks={tracks}
        sourcePriorityOrder={sources.map((s) => s.id)}
        audioQuality={audioQuality}
        currentTrackId={currentTrackId}
        isPlaying={isPlaying}
        resolvingTrackId={resolvingTrackId}
        favoriteIdSet={favoriteIdSet}
        inputRef={onlineSearchInputRef}
        t={t}
        onOnlineQueryChange={setOnlineQuery}
        onOnlineSearch={(e) => void handleOnlineSearch(e)}
        onQuickSearch={(kw) => {
          setOnlineQuery(kw);
          void runOnlineSearch(kw);
        }}
        onRemoveSearchHistory={(kw) =>
          setSearchHistory((prev) => removeMusicSearchHistory(kw, prev))
        }
        onClearSearchHistory={() => setSearchHistory(clearMusicSearchHistory())}
        onClearAll={() => {
          setOnlineQuery('');
          setOnlineResults(null);
          setOnlineSearchErrors([]);
        }}
        onClearResults={() => {
          setOnlineResults(null);
          setOnlineSearchErrors([]);
        }}
        onAudioQualityChange={setAudioQuality}
        onPlayOnlineTrack={handlePlayOnlineTrack}
        onPlayTrackList={handlePlayOnlineTrackList}
        onEnqueueNext={enqueueNext}
        onToggleFavorite={(trackId) => {
          const hit = (onlineResults ?? []).find((item) => item.id === trackId);
          if (hit) {
            setTracks((prev) => (prev.some((x) => x.id === hit.id) ? prev : [hit, ...prev]));
          }
          toggleFavorite(trackId);
        }}
        onDownloadTrack={handleDownloadTrack}
        downloadingTrackIdSet={downloadingTrackIdSet}
      />

      {/* Lightweight Download & Offline Cache Queue */}
      <MusicDownloadQueuePanel
        tasks={downloadTasks}
        includeLrc={downloadIncludeLrc}
        t={t}
        onToggleIncludeLrc={setDownloadIncludeLrc}
        onCancelTask={handleCancelDownload}
        onRetryTask={handleRetryDownload}
        onRemoveTask={handleRemoveDownload}
        onClearDone={handleClearDoneDownloads}
      />

      {/* Hot Charts & Discovery Section */}
      <MusicChartsSection
        entries={chartEntries}
        loading={chartsLoading}
        searchableSourceCount={searchableDynamicSources.length}
        hasResolveOnlySource={hasResolveOnlyDynamicSource}
        busyEntryId={busyChartEntryId}
        currentTrackId={currentTrackId}
        isPlaying={isPlaying}
        favoriteIdSet={favoriteIdSet}
        t={t}
        onRefresh={() => void refreshCharts()}
        onOpenAddSource={() => {
          setSourceTab('single-url');
          setShowAddPanel(true);
        }}
        onPlayEntry={(entry) => void handleChartEntryAction(entry, 'play')}
        onEnqueueNextEntry={(entry) => void handleChartEntryAction(entry, 'enqueue')}
        onToggleFavoriteEntry={(entry) => void handleChartEntryAction(entry, 'favorite')}
      />

      {/* Album Cover Wall (derived from real tracks; hidden when empty) */}
      {albums.length > 0 && (
        <MusicAlbumWall
          albums={albums}
          selectedAlbum={selectedAlbum}
          currentTrackId={currentTrackId}
          isPlaying={isPlaying}
          t={t}
          onSelectAlbum={(key) => setSelectedAlbum(key)}
          onPlayAlbum={(alb) => playTrack(alb.tracks[0], alb.tracks)}
        />
      )}

      {/* Custom Playlists Strip */}
      <MusicPlaylistsStrip
        playlists={playlists}
        favoriteTracks={favoriteTracks}
        activePlaylist={activePlaylist}
        selectedSourceId={selectedSourceId}
        filteredTracks={filteredTracks}
        showNewPlaylistForm={showNewPlaylistForm}
        newPlaylistName={newPlaylistName}
        renamingPlaylistId={renamingPlaylistId}
        renamePlaylistDraft={renamePlaylistDraft}
        confirmingDeletePlaylistId={confirmingDeletePlaylistId}
        importingPlaylist={importingPlaylist}
        importPlaylistError={importPlaylistError}
        syncingPlaylistId={syncingPlaylistId}
        repairingPlaylistId={repairingPlaylistId}
        t={t}
        onToggleNewPlaylistForm={() => setShowNewPlaylistForm((v) => !v)}
        onNewPlaylistNameChange={setNewPlaylistName}
        onCreatePlaylist={() => {
          const created = createPlaylist(newPlaylistName);
          if (created) {
            setNewPlaylistName('');
            setShowNewPlaylistForm(false);
            setSelectedSourceId(`playlist:${created.id}`);
            setSelectedAlbum(null);
          }
        }}
        onCancelNewPlaylist={() => {
          setShowNewPlaylistForm(false);
          setNewPlaylistName('');
        }}
        onImportExternalPlaylist={handleImportExternalPlaylist}
        onClearImportError={() => setImportPlaylistError(null)}
        onSelectPlaylist={(key) => {
          setSelectedSourceId(key);
          setSelectedAlbum(null);
        }}
        onStartRename={(pl) => {
          setRenamingPlaylistId(pl.id);
          setRenamePlaylistDraft(pl.name);
        }}
        onRenameDraftChange={setRenamePlaylistDraft}
        onCommitRename={(playlistId) => {
          if (renamePlaylistDraft.trim()) {
            renamePlaylist(playlistId, renamePlaylistDraft);
            setRenamingPlaylistId(null);
            setRenamePlaylistDraft('');
          }
        }}
        onCancelRename={() => {
          setRenamingPlaylistId(null);
          setRenamePlaylistDraft('');
        }}
        onRequestDelete={(pl) => {
          if (confirmingDeletePlaylistId === pl.id) {
            if (confirmDeletePlaylistTimerRef.current !== null) {
              window.clearTimeout(confirmDeletePlaylistTimerRef.current);
              confirmDeletePlaylistTimerRef.current = null;
            }
            setConfirmingDeletePlaylistId(null);
            deletePlaylist(pl.id);
            setSelectedSourceId('all');
            return;
          }
          if (confirmDeletePlaylistTimerRef.current !== null) {
            window.clearTimeout(confirmDeletePlaylistTimerRef.current);
          }
          setConfirmingDeletePlaylistId(pl.id);
          notify(`再次点击确认删除歌单「${pl.name}」`, 'info');
          confirmDeletePlaylistTimerRef.current = window.setTimeout(() => {
            setConfirmingDeletePlaylistId(null);
            confirmDeletePlaylistTimerRef.current = null;
          }, 3500);
        }}
        onPlayAll={(tracks) => playTrack(tracks[0], tracks)}
        onShufflePlay={handleShufflePlayTracks}
        onExportPlaylistM3u={(name, list) => {
          if (list.length === 0) return;
          const safeName = name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'playlist';
          exportTextFile(
            exportTracksToM3u(list),
            `echoshelf-${safeName}.m3u`,
            'audio/x-mpegurl;charset=utf-8'
          );
          notify(t('music.exportPlaylistDone', { name, count: list.length }), 'success');
        }}
        onSyncPlaylist={(pl) => void handleSyncPlaylist(pl)}
        onRepairPlaylist={(pl, list) => void handleRepairPlaylist(pl, list)}
        onDownloadPlaylist={handleDownloadPlaylist}
      />

      {/* Sources Strip + Recently Played + Favorites Filter + Search */}
      <MusicFilterBar
        selectedSourceId={selectedSourceId}
        selectedAlbum={selectedAlbum}
        totalTrackCount={tracks.length}
        recentCount={recentTracks.length}
        favoriteCount={favoriteCount}
        sources={sources}
        sourceHealthMap={sourceHealthMap}
        sourceProbeMap={sourceProbeMap}
        sourceUpdateMap={sourceUpdateMap}
        checkingUpdateSourceId={checkingUpdateSourceId}
        probingLiveSourceId={probingLiveSourceId}
        confirmingRemoveSourceId={confirmingRemoveSourceId}
        refreshingSourceId={refreshingSourceId}
        remoteSourceCount={remoteSourceUrls.length}
        isProbingSources={isProbingSources}
        isBatchProbing={isBatchProbing}
        filteredTracks={filteredTracks}
        hasRemoteTracks={hasRemoteTracks}
        searchQuery={searchQuery}
        getSourceBadge={getSourceBadge}
        getSourceTooltip={getSourceTooltip}
        onSelectAll={() => {
          setSelectedSourceId('all');
          setSelectedAlbum(null);
        }}
        onSelectSource={(id) => setSelectedSourceId(id)}
        onToggleSourcePlatform={handleToggleSourcePlatform}
        onPromoteSourcePlatform={handlePromoteSourcePlatform}
        onMoveSource={handleMoveSource}
        onCheckSourceUpdate={(src) => void handleCheckSourceUpdate(src)}
        onApplySourceUpdate={handleApplySourceUpdate}
        onProbeSourceLive={(src) => void handleProbeSourceLive(src)}
        onCopySourceUrl={handleCopySourceUrl}
        onRefreshSource={(src) => void handleRefreshSource(src)}
        onRequestRemoveSource={handleRequestRemoveSource}
        onCheckAllSources={() => void handleCheckAllMusicSources()}
        onProbeAllAndSort={() => void handleProbeAllAndSort()}
        onPlayFirstFiltered={() => handlePlayTrack(filteredTracks[0])}
        onExportPlaylist={handleExportPlaylist}
        onSearchQueryChange={setSearchQuery}
        t={t}
      />

      {/* Track List */}
      {filteredTracks.length === 0 ? (
        <div className="echo-empty-state">
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center"
            style={{ backgroundColor: 'var(--brand-coral-soft)', color: 'var(--brand-coral)' }}
          >
            <ListMusic className="w-5 h-5" />
          </div>
          <div className="text-sm font-semibold">
            {tracks.length > 0 && (searchQuery.trim() || selectedAlbum || selectedSourceId !== 'all')
              ? '没有匹配的曲目'
              : activePlaylist
                ? activePlaylist.name
                : t('music.emptyTitle')}
          </div>
          <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
            {tracks.length > 0 && (searchQuery.trim() || selectedAlbum || selectedSourceId !== 'all')
              ? '试试更换关键词，或一键清空当前筛选条件查看全部曲目。'
              : activePlaylist
                ? t('playlist.emptyHint')
                : t('music.emptyHint')}
          </p>
          {tracks.length > 0 && (searchQuery.trim() || selectedAlbum || selectedSourceId !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedAlbum(null);
                setSelectedSourceId('all');
              }}
              className="echo-btn-secondary !h-8 !text-xs mt-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>清空筛选条件</span>
            </button>
          )}
        </div>
      ) : (
        <div
          className="rounded-2xl border divide-y"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {filteredTracks.map((tr, idx) => {
            const active = tr.id === currentTrackId;
            const fav = favoriteIdSet.has(tr.id);
            const canReorder = Boolean(activePlaylist) && !searchQuery.trim() && !selectedAlbum;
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
                isDownloading={downloadingTrackIdSet.has(tr.id)}
                moveUpLabel={t('playlist.moveUp')}
                moveDownLabel={t('playlist.moveDown')}
                removeFromPlaylistLabel={t('playlist.removeTrack')}
                onPlay={handlePlayTrack}
                onEnqueueNext={enqueueNext}
                onToggleFavorite={toggleFavorite}
                onDownload={handleDownloadTrack}
                onMoveUp={
                  canReorder && activePlaylist && idx > 0
                    ? () => moveTrackInPlaylist(activePlaylist.id, tr.id, 'up')
                    : undefined
                }
                onMoveDown={
                  canReorder && activePlaylist && idx < filteredTracks.length - 1
                    ? () => moveTrackInPlaylist(activePlaylist.id, tr.id, 'down')
                    : undefined
                }
                onRemoveFromPlaylist={
                  activePlaylist
                    ? () => removeTrackFromPlaylist(activePlaylist.id, tr.id)
                    : undefined
                }
              />
            );
          })}
        </div>
      )}
    </div>
  );
};
