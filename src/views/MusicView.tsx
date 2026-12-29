import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  ClipboardPaste,
  Clock,
  Copy,
  Disc3,
  Download,
  FileCode2,
  FileJson,
  FolderOpen,
  Globe,
  Heart,
  Link2,
  ListMusic,
  ListPlus,
  Loader2,
  Music,
  Pencil,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Server,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { AddToPlaylistButton } from '../components/music/AddToPlaylistButton';
import { SourceHealthBadge } from '../components/SourceHealthBadge';
import {
  buildLocalMusicTracks,
  exportTracksToJson,
  exportTracksToM3u,
  fetchMusicSourceTracks,
  parseCustomMusicJson,
  parseM3uPlaylist,
  SAMPLE_MUSIC_JSON,
} from '../music/musicSources';
import { resolvePlaylistTracks } from '../music/playlistStore';
import {
  clearPluginRuntimeCache,
  importSingleUrlSource,
  isDynamicSearchableSource,
  MUSIC_QUALITIES,
  SAMPLE_API_MANIFEST_JSON,
  SAMPLE_PLUGIN_JS,
  searchDynamicSource,
} from '../music/pluginEngine';
import type { MusicQuality, MusicSourceConfig, MusicTrack } from '../types/music';
import { formatTime, generateId } from '../utils/format';
import { probeSourcesBatch, type SourceHealthResult } from '../utils/sourceHealth';

type AddSourceTab = 'single-url' | 'subsonic' | 'm3u' | 'custom-json';

interface MusicTrackRowProps {
  track: MusicTrack;
  index: number;
  active: boolean;
  isPlayingTrack: boolean;
  isResolving: boolean;
  isFav: boolean;
  playNextLabel: string;
  favAriaLabel: string;
  resolvingLabel: string;
  moveUpLabel?: string;
  moveDownLabel?: string;
  removeFromPlaylistLabel?: string;
  onPlay: (track: MusicTrack) => void;
  onEnqueueNext: (track: MusicTrack) => void;
  onToggleFavorite: (trackId: string) => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onRemoveFromPlaylist?: () => void;
}

const MusicTrackRow: React.FC<MusicTrackRowProps> = React.memo(
  ({
    track,
    index,
    active,
    isPlayingTrack,
    isResolving,
    isFav,
    playNextLabel,
    favAriaLabel,
    resolvingLabel,
    moveUpLabel,
    moveDownLabel,
    removeFromPlaylistLabel,
    onPlay,
    onEnqueueNext,
    onToggleFavorite,
    onMoveUp,
    onMoveDown,
    onRemoveFromPlaylist,
  }) => (
    <div
      className="w-full flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-[var(--bg-elevated)] transition-colors"
      style={active ? { backgroundColor: 'var(--accent-soft)' } : undefined}
    >
      <button
        type="button"
        onClick={() => onPlay(track)}
        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
      >
        <span
          className="w-6 text-xs flex items-center justify-center font-tabular shrink-0 font-semibold"
          style={{
            color: active
              ? isPlayingTrack
                ? 'var(--brand-coral)'
                : 'var(--accent-text)'
              : 'var(--text-muted)',
          }}
        >
          {isResolving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: 'var(--accent-text)' }} />
          ) : isPlayingTrack ? (
            <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
              <span className="w-[2px] h-2.5 rounded-full bg-[var(--brand-coral)] animate-eq-1" />
              <span className="w-[2px] h-3 rounded-full bg-[var(--accent)] animate-eq-2" />
              <span className="w-[2px] h-2 rounded-full bg-[var(--brand-coral)] animate-eq-3" />
            </span>
          ) : (
            index + 1
          )}
        </span>
        <div className="min-w-0">
          <div
            className="text-sm font-medium truncate"
            style={{ color: active ? 'var(--accent-text)' : 'var(--text-primary)' }}
          >
            {track.title}
          </div>
          <div className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
            {isResolving ? (
              <span style={{ color: 'var(--accent-text)' }}>{resolvingLabel}</span>
            ) : (
              <>
                {track.artist}
                {track.album ? ` · ${track.album}` : ''}
              </>
            )}
          </div>
        </div>
      </button>

      <div
        className="flex items-center gap-1 sm:gap-1.5 shrink-0 text-xs"
        style={{ color: 'var(--text-muted)' }}
      >
        <span
          className="hidden sm:inline px-2 py-0.5 rounded-full"
          style={{ backgroundColor: 'var(--bg-app)' }}
        >
          {track.sourceName}
        </span>
        <span className="font-tabular">
          {track.durationSec ? formatTime(track.durationSec) : '--:--'}
        </span>
        {onMoveUp && (
          <button
            type="button"
            onClick={onMoveUp}
            title={moveUpLabel}
            aria-label={moveUpLabel}
            className="p-1.5 rounded-full hover:bg-[var(--bg-app)] cursor-pointer transition-colors"
            style={{ color: 'var(--text-muted)' }}
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
        )}
        {onMoveDown && (
          <button
            type="button"
            onClick={onMoveDown}
            title={moveDownLabel}
            aria-label={moveDownLabel}
            className="p-1.5 rounded-full hover:bg-[var(--bg-app)] cursor-pointer transition-colors"
            style={{ color: 'var(--text-muted)' }}
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
        )}
        <AddToPlaylistButton track={track} />
        {!active && (
          <button
            type="button"
            onClick={() => onEnqueueNext(track)}
            title={playNextLabel}
            aria-label={playNextLabel}
            className="p-1.5 rounded-full hover:bg-[var(--bg-app)] cursor-pointer transition-colors"
            style={{ color: 'var(--text-muted)' }}
          >
            <ListPlus className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => onToggleFavorite(track.id)}
          aria-label={favAriaLabel}
          className="p-1.5 rounded-full hover:bg-[var(--bg-app)] cursor-pointer transition-colors"
          style={{ color: isFav ? 'var(--brand-coral)' : 'var(--text-muted)' }}
        >
          <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
        </button>
        {onRemoveFromPlaylist && (
          <button
            type="button"
            onClick={onRemoveFromPlaylist}
            title={removeFromPlaylistLabel}
            aria-label={removeFromPlaylistLabel}
            className="p-1.5 rounded-full hover:bg-[var(--bg-app)] cursor-pointer transition-colors"
            style={{ color: 'var(--brand-coral)' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  )
);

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
    enqueueNext,
    attachLrcToCurrent,
    stopIfSource,
  } = useMusicPlayer();

  const [selectedSourceId, setSelectedSourceId] = useState<string>('all');
  const [selectedAlbum, setSelectedAlbum] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewPlaylistForm, setShowNewPlaylistForm] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [renamingPlaylistId, setRenamingPlaylistId] = useState<string | null>(null);
  const [renamePlaylistDraft, setRenamePlaylistDraft] = useState('');

  // Online dynamic source search state
  const [onlineQuery, setOnlineQuery] = useState('');
  const [onlineSearching, setOnlineSearching] = useState(false);
  const [onlineResults, setOnlineResults] = useState<MusicTrack[] | null>(null);
  const [onlineSearchErrors, setOnlineSearchErrors] = useState<Array<{ name: string; error: string }>>(
    []
  );

  // Add source form state
  const [showAddPanel, setShowAddPanel] = useState(() => sources.length === 0);
  const [sourceTab, setSourceTab] = useState<AddSourceTab>('single-url');
  const [sourceName, setSourceName] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [subsonicUser, setSubsonicUser] = useState('');
  const [subsonicPass, setSubsonicPass] = useState('');
  const [inlinePayload, setInlinePayload] = useState('');
  const [addSourceError, setAddSourceError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshingSourceId, setRefreshingSourceId] = useState<string | null>(null);
  const [sourceHealthMap, setSourceHealthMap] = useState<Record<string, SourceHealthResult>>({});
  const [isProbingSources, setIsProbingSources] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [confirmingRemoveSourceId, setConfirmingRemoveSourceId] = useState<string | null>(null);
  const confirmRemoveTimerRef = useRef<number | null>(null);
  const [confirmingDeletePlaylistId, setConfirmingDeletePlaylistId] = useState<string | null>(null);
  const confirmDeletePlaylistTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (confirmRemoveTimerRef.current !== null) {
        window.clearTimeout(confirmRemoveTimerRef.current);
      }
      if (confirmDeletePlaylistTimerRef.current !== null) {
        window.clearTimeout(confirmDeletePlaylistTimerRef.current);
      }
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
      playTrack(tr, onlineResults ?? [tr]);
    },
    [playTrack, onlineResults]
  );


  const handleOnlineSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = onlineQuery.trim();
    if (!q || searchableDynamicSources.length === 0) return;

    const selectedDyn = searchableDynamicSources.find((s) => s.id === selectedSourceId);
    const targets = selectedDyn ? [selectedDyn] : searchableDynamicSources;

    setOnlineSearching(true);
    setOnlineSearchErrors([]);
    try {
      const settled = await Promise.allSettled(
        targets.map((src) => searchDynamicSource(src, q, 1, 25))
      );
      const merged: MusicTrack[] = [];
      const failed: Array<{ name: string; error: string }> = [];
      settled.forEach((item, idx) => {
        if (item.status === 'fulfilled') {
          merged.push(...item.value);
        } else {
          const msg = item.reason instanceof Error ? item.reason.message : String(item.reason);
          failed.push({ name: targets[idx].name, error: msg });
        }
      });
      setOnlineResults(merged);
      setOnlineSearchErrors(failed);
      if (merged.length === 0 && failed.length > 0) {
        notify(failed[0].error, 'error');
      }
    } finally {
      setOnlineSearching(false);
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

  const handlePluginFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setInlinePayload(text);
      if (!sourceName.trim()) {
        setSourceName(file.name.replace(/\.(js|json)$/i, ''));
      }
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
        setSources((prev) => [...imported.sources, ...prev]);
        if (imported.tracks.length > 0) {
          setTracks((prev) => [...imported.tracks, ...prev]);
        }
        if (imported.sources[0]) {
          setSelectedSourceId(imported.sources[0].id);
        }
        setSourceName('');
        setSourceUrl('');
        setInlinePayload('');
        setShowAddPanel(false);
        if (imported.sources.some((s) => isDynamicSearchableSource(s))) {
          window.setTimeout(() => onlineSearchInputRef.current?.focus(), 120);
        }
        if (imported.sources.length > 1) {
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
      const message = err instanceof Error ? err.message : t('music.sourceFailed');
      setAddSourceError(message);
      notify(message, 'error');
    } finally {
      setBusy(false);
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


  const handleExportPlaylist = (format: 'm3u' | 'json') => {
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
    const blob = new Blob([content], {
      type: format === 'm3u' ? 'audio/x-mpegurl;charset=utf-8' : 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `echoshelf-playlist.${format}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
    void importLocalFiles(Array.from(e.dataTransfer.files));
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
          <div className="text-base font-semibold">{t('music.dropHint')}</div>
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

        <div className="flex items-center gap-2 shrink-0">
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

      {/* Add Music Source Panel */}
      {showAddPanel && (
        <form
          onSubmit={(e) => void handleAddSource(e)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              setShowAddPanel(false);
            }
          }}
          className="rounded-2xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'single-url', icon: Link2, label: t('music.tabSingleUrl') },
                { id: 'subsonic', icon: Server, label: t('music.tabSubsonic') },
                { id: 'm3u', icon: Radio, label: t('music.tabM3u') },
                { id: 'custom-json', icon: FileJson, label: t('music.tabJson') },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = sourceTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setSourceTab(tab.id);
                    setAddSourceError(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                  style={
                    active
                      ? { backgroundColor: 'var(--accent)', color: '#fff' }
                      : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                  }
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {sourceTab === 'single-url'
              ? '大多数人选这个就够了：只要贴一个音源链接，自动识别并开启搜歌。'
              : sourceTab === 'subsonic'
                ? '用来连接你自己搭的音乐服务器（如 Navidrome / Subsonic），需要填地址、账号和密码。'
                : sourceTab === 'm3u'
                  ? '用来导入现成的 M3U 歌单链接，或者直接把歌单文本粘进来。'
                  : '用来导入自定义 JSON 曲库清单（适合整理好歌曲直链的高阶用户）。'}
          </p>

          {sourceTab === 'single-url' && (
            <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>1</span>
                <span>粘贴音源链接</span>
              </span>
              <span aria-hidden="true">→</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>2</span>
                <span>点下方「连接并导入」</span>
              </span>
              <span aria-hidden="true">→</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>3</span>
                <span>回到上方直接搜歌听</span>
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={sourceName}
              onChange={(e) => setSourceName(e.target.value)}
              placeholder={t('music.namePlaceholder')}
              className="px-3.5 py-2 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <div
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border transition-colors focus-within:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: duplicateSource ? 'var(--brand-coral)' : 'var(--border-subtle)',
              }}
            >
              <input
                type="text"
                inputMode="url"
                value={sourceUrl}
                onChange={(e) => {
                  setSourceUrl(e.target.value);
                  if (addSourceError) setAddSourceError(null);
                }}
                placeholder={
                  sourceTab === 'single-url'
                    ? t('music.singleUrlPlaceholder')
                    : sourceTab === 'subsonic'
                      ? t('music.subsonicUrlPlaceholder')
                      : sourceTab === 'm3u'
                        ? t('music.m3uUrlPlaceholder')
                        : t('music.jsonUrlPlaceholder')
                }
                className="flex-1 bg-transparent text-sm outline-none min-w-0 py-0.5"
                style={{ color: 'var(--text-primary)' }}
              />
              {sourceUrl && (
                <button
                  type="button"
                  aria-label="清空音源地址"
                  onClick={() => setSourceUrl('')}
                  className="p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                title="粘贴剪贴板链接"
                aria-label="粘贴剪贴板链接"
                onClick={() => void handlePasteSourceUrl()}
                className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                style={{ color: 'var(--text-secondary)' }}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {duplicateSource && (
            <div
              className="flex flex-wrap items-center gap-2 text-xs"
              style={{ color: 'var(--brand-terracotta)' }}
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>已存在相同地址的音源「{duplicateSource.name}」</span>
              {duplicateSource.url && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRefreshSource(duplicateSource)}
                  className="underline font-medium cursor-pointer disabled:opacity-60"
                  style={{ color: 'var(--accent-text)' }}
                >
                  立即刷新该音源
                </button>
              )}
            </div>
          )}

          {sourceTab === 'subsonic' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                type="text"
                value={subsonicUser}
                onChange={(e) => setSubsonicUser(e.target.value)}
                placeholder={t('music.usernamePlaceholder')}
                required
                className="px-3.5 py-2 rounded-xl border text-sm"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <input
                type="password"
                value={subsonicPass}
                onChange={(e) => setSubsonicPass(e.target.value)}
                placeholder={t('music.passwordPlaceholder')}
                className="px-3.5 py-2 rounded-xl border text-sm"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          ) : sourceTab === 'single-url' ? (
            <details
              className="rounded-xl border px-3.5 py-2.5"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
              }}
              open={inlinePayload.length > 0}
            >
              <summary
                className="text-xs font-medium cursor-pointer select-none"
                style={{ color: 'var(--text-secondary)' }}
              >
                高级选项：没有链接？粘贴脚本 / 清单内容，或上传本地 .js / .json 文件
              </summary>
              <div className="mt-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {t('music.pastePluginLabel')}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => pluginFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer hover:underline"
                      style={{ color: 'var(--brand-terracotta)' }}
                    >
                      <FileCode2 className="w-3.5 h-3.5" />
                      <span>{t('music.uploadPluginFile')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInlinePayload(SAMPLE_API_MANIFEST_JSON)}
                      className="text-xs font-medium cursor-pointer hover:underline"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      {t('music.loadSampleManifest')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setInlinePayload(SAMPLE_PLUGIN_JS)}
                      className="text-xs font-medium cursor-pointer hover:underline"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      {t('music.loadSamplePlugin')}
                    </button>
                  </div>
                </div>
                <textarea
                  rows={4}
                  value={inlinePayload}
                  onChange={(e) => {
                    setInlinePayload(e.target.value);
                    if (addSourceError) setAddSourceError(null);
                  }}
                  placeholder="粘贴音源脚本或 API 清单 JSON 内容..."
                  className="w-full px-3.5 py-2 rounded-xl border text-xs font-mono"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                {inlinePayload.length > 0 && (
                  <div
                    className="flex items-center justify-between text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <span className="font-tabular">已输入 {inlinePayload.length} 字符</span>
                    <button
                      type="button"
                      onClick={() => setInlinePayload('')}
                      className="cursor-pointer hover:underline"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      清空内容
                    </button>
                  </div>
                )}
              </div>
            </details>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {sourceTab === 'm3u' ? t('music.pasteM3uLabel') : t('music.pasteJsonLabel')}
                </span>
                {sourceTab === 'custom-json' && (
                  <button
                    type="button"
                    onClick={() => setInlinePayload(SAMPLE_MUSIC_JSON)}
                    className="text-xs font-medium cursor-pointer hover:underline"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    {t('music.loadSampleJson')}
                  </button>
                )}
              </div>
              <textarea
                rows={4}
                value={inlinePayload}
                onChange={(e) => {
                  setInlinePayload(e.target.value);
                  if (addSourceError) setAddSourceError(null);
                }}
                placeholder={
                  sourceTab === 'm3u'
                    ? '#EXTM3U\n#EXTINF:210,歌手 - 歌名\n音频直链...'
                    : '{"name":"我的歌单","tracks":[{"title":"歌名","artist":"歌手","streamUrl":"音频直链..."}]}'
                }
                className="w-full px-3.5 py-2 rounded-xl border text-xs font-mono"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              {inlinePayload.length > 0 && (
                <div
                  className="flex items-center justify-between text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span className="font-tabular">已输入 {inlinePayload.length} 字符</span>
                  <button
                    type="button"
                    onClick={() => setInlinePayload('')}
                    className="cursor-pointer hover:underline"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    清空内容
                  </button>
                </div>
              )}
            </div>
          )}

          {addSourceError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--brand-coral) 8%, var(--bg-app))',
                borderColor: 'color-mix(in srgb, var(--brand-coral) 40%, transparent)',
                color: 'var(--text-primary)',
              }}
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle
                  className="w-3.5 h-3.5 shrink-0 mt-0.5"
                  style={{ color: 'var(--brand-coral)' }}
                />
                <span className="break-words">{addSourceError}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(addSourceError).then(() => {
                      notify('已复制报错信息', 'success');
                    });
                  }
                }}
                title="复制报错信息"
                aria-label="复制报错信息"
                className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Copy className="w-3 h-3" />
              </button>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowAddPanel(false);
                setAddSourceError(null);
              }}
              className="px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
            >
              {t('shelf.cancel')}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{t('music.connectAndImport')}</span>
            </button>
          </div>
        </form>
      )}


      {/* Online Search Bar for Single-URL Dynamic Sources */}
      {searchableDynamicSources.length > 0 && (
        <section
          className="rounded-2xl border p-4 space-y-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <form
              onSubmit={(e) => void handleOnlineSearch(e)}
              className="flex items-center gap-2 flex-1"
            >
              <div
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl border flex-1 transition-colors focus-within:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <Globe className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-text)' }} />
                <input
                  ref={onlineSearchInputRef}
                  type="text"
                  value={onlineQuery}
                  onChange={(e) => setOnlineQuery(e.target.value)}
                  placeholder={t('music.onlineSearchPlaceholder')}
                  className="bg-transparent text-sm outline-none w-full"
                  style={{ color: 'var(--text-primary)' }}
                />
                {onlineQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setOnlineQuery('');
                      setOnlineResults(null);
                    }}
                    aria-label={t('shelf.cancel')}
                    className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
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
                <span>
                  {onlineSearching ? t('music.onlineSearching') : t('music.onlineSearchBtn')}
                </span>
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
                    onClick={() => setAudioQuality(q)}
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
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {t('music.onlineResultsTitle', { count: onlineResults.length })}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setOnlineResults(null);
                    setOnlineSearchErrors([]);
                  }}
                  className="text-xs font-medium cursor-pointer hover:underline"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {t('music.onlineSearchClear')}
                </button>
              </div>

              {onlineSearchErrors.length > 0 && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border px-3 py-2 text-xs"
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
                  <div className="min-w-0 flex-1 space-y-0.5">
                    {onlineSearchErrors.map((item) => (
                      <div key={item.name} className="truncate">
                        <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                          {item.name}：
                        </span>
                        {item.error}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {onlineResults.length === 0 ? (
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
                  {onlineResults.map((tr, idx) => {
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
                        onPlay={handlePlayOnlineTrack}
                        onEnqueueNext={enqueueNext}
                        onToggleFavorite={toggleFavorite}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Album Cover Wall (derived from real tracks; hidden when empty) */}
      {albums.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3
              className="text-sm font-semibold tracking-tight flex items-center gap-1.5"
              style={{ color: 'var(--text-primary)' }}
            >
              <Disc3 className="w-4 h-4" style={{ color: 'var(--brand-terracotta)' }} />
              <span>{t('music.albumWall')}</span>
            </h3>
            {selectedAlbum && (
              <button
                type="button"
                onClick={() => setSelectedAlbum(null)}
                className="text-xs font-medium px-2.5 py-1 rounded-full cursor-pointer transition-colors"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
              >
                {t('music.allAlbums')}
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {albums.map((alb) => {
              const active = selectedAlbum === alb.key;
              const isAlbumPlaying =
                isPlaying && alb.tracks.some((tr) => tr.id === currentTrackId);
              return (
                <div
                  key={alb.key}
                  className="group rounded-2xl border p-2.5 transition-all hover:shadow-md"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                    borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <div className="relative aspect-square rounded-xl overflow-hidden mb-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedAlbum((prev) => (prev === alb.key ? null : alb.key))
                      }
                      className="w-full h-full block cursor-pointer"
                      aria-label={alb.title}
                    >
                      {alb.coverUrl ? (
                        <img
                          src={alb.coverUrl}
                          alt={alb.title}
                          loading="lazy"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div
                          className="w-full h-full flex items-center justify-center"
                          style={{
                            background:
                              'linear-gradient(135deg, color-mix(in srgb, var(--accent) 18%, var(--bg-elevated)), color-mix(in srgb, var(--brand-terracotta) 22%, var(--bg-elevated)))',
                          }}
                        >
                          <Disc3
                            className={`w-10 h-10 opacity-75 ${isAlbumPlaying ? 'animate-spin' : ''}`}
                            style={{
                              color: active ? 'var(--accent-text)' : 'var(--brand-terracotta)',
                              animationDuration: '8s',
                            }}
                          />
                        </div>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => playTrack(alb.tracks[0], alb.tracks)}
                      aria-label={`${t('player.startPlaybackAria')} ${alb.title}`}
                      className="absolute bottom-2 right-2 w-8 h-8 rounded-full flex items-center justify-center text-white shadow-md opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedAlbum((prev) => (prev === alb.key ? null : alb.key))
                    }
                    className="w-full text-left cursor-pointer"
                  >
                    <div
                      className="text-xs font-semibold truncate"
                      style={{ color: active ? 'var(--accent-text)' : 'var(--text-primary)' }}
                    >
                      {alb.title}
                    </div>
                    <div
                      className="text-[11px] truncate mt-0.5"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {alb.artist} · {t('music.tracksCount', { n: alb.tracks.length })}
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Custom Playlists Strip */}
      <section
        className="rounded-2xl border p-4 space-y-3"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ListMusic className="w-4 h-4" style={{ color: 'var(--accent-text)' }} />
            <h3 className="text-sm font-semibold tracking-tight">{t('playlist.sectionTitle')}</h3>
            <span className="text-xs font-tabular" style={{ color: 'var(--text-muted)' }}>
              ({playlists.length})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowNewPlaylistForm((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
            <span>{t('playlist.newBtn')}</span>
          </button>
        </div>

        {showNewPlaylistForm && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const created = createPlaylist(newPlaylistName);
              if (created) {
                setNewPlaylistName('');
                setShowNewPlaylistForm(false);
                setSelectedSourceId(`playlist:${created.id}`);
                setSelectedAlbum(null);
              }
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setShowNewPlaylistForm(false);
                  setNewPlaylistName('');
                }
              }}
              placeholder={t('playlist.namePlaceholder')}
              className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border text-xs outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="submit"
              disabled={!newPlaylistName.trim()}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {t('playlist.createConfirm')}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowNewPlaylistForm(false);
                setNewPlaylistName('');
              }}
              className="px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
            >
              {t('shelf.cancel')}
            </button>
          </form>
        )}

        {playlists.length === 0 ? (
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {t('playlist.noPlaylistsYet')}
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {playlists.map((pl) => {
              const key = `playlist:${pl.id}`;
              const active = selectedSourceId === key;
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    setSelectedSourceId(active ? 'all' : key);
                    setSelectedAlbum(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer transition-colors"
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
                  <ListMusic className="w-3 h-3" />
                  <span>{pl.name}</span>
                  <span className="text-[11px] font-tabular opacity-80">
                    ({pl.trackIds.length})
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {activePlaylist && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {renamingPlaylistId === activePlaylist.id ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (renamePlaylistDraft.trim()) {
                    renamePlaylist(activePlaylist.id, renamePlaylistDraft);
                    setRenamingPlaylistId(null);
                    setRenamePlaylistDraft('');
                  }
                }}
                className="flex items-center gap-2 flex-1 min-w-[200px]"
              >
                <input
                  type="text"
                  value={renamePlaylistDraft}
                  onChange={(e) => setRenamePlaylistDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setRenamingPlaylistId(null);
                      setRenamePlaylistDraft('');
                    }
                  }}
                  className="flex-1 min-w-0 px-3 py-1 rounded-xl border text-xs outline-none"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--accent)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="submit"
                  disabled={!renamePlaylistDraft.trim()}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  {t('playlist.rename')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenamingPlaylistId(null);
                    setRenamePlaylistDraft('');
                  }}
                  className="px-2 py-1 rounded-lg text-xs cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                >
                  {t('shelf.cancel')}
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-sm font-semibold truncate">{activePlaylist.name}</span>
                <span className="text-xs font-tabular" style={{ color: 'var(--text-muted)' }}>
                  · {t('music.tracksCount', { n: filteredTracks.length })}
                </span>
              </div>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              {filteredTracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => playTrack(filteredTracks[0], filteredTracks)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>{t('playlist.playAll')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setRenamingPlaylistId(activePlaylist.id);
                  setRenamePlaylistDraft(activePlaylist.name);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Pencil className="w-3 h-3" />
                <span>{t('playlist.rename')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmingDeletePlaylistId === activePlaylist.id) {
                    if (confirmDeletePlaylistTimerRef.current !== null) {
                      window.clearTimeout(confirmDeletePlaylistTimerRef.current);
                      confirmDeletePlaylistTimerRef.current = null;
                    }
                    setConfirmingDeletePlaylistId(null);
                    deletePlaylist(activePlaylist.id);
                    setSelectedSourceId('all');
                    return;
                  }
                  if (confirmDeletePlaylistTimerRef.current !== null) {
                    window.clearTimeout(confirmDeletePlaylistTimerRef.current);
                  }
                  setConfirmingDeletePlaylistId(activePlaylist.id);
                  notify(`再次点击确认删除歌单「${activePlaylist.name}」`, 'info');
                  confirmDeletePlaylistTimerRef.current = window.setTimeout(() => {
                    setConfirmingDeletePlaylistId(null);
                    confirmDeletePlaylistTimerRef.current = null;
                  }, 3500);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
                style={{
                  backgroundColor:
                    confirmingDeletePlaylistId === activePlaylist.id
                      ? 'color-mix(in srgb, var(--brand-coral) 12%, var(--bg-app))'
                      : 'var(--bg-app)',
                  borderColor:
                    confirmingDeletePlaylistId === activePlaylist.id
                      ? 'var(--brand-coral)'
                      : 'var(--border-subtle)',
                  color: 'var(--brand-coral)',
                }}
              >
                {confirmingDeletePlaylistId === activePlaylist.id ? (
                  <Check className="w-3 h-3" />
                ) : (
                  <Trash2 className="w-3 h-3" />
                )}
                <span>
                  {confirmingDeletePlaylistId === activePlaylist.id
                    ? '确认删除'
                    : t('playlist.delete')}
                </span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Sources Strip + Recently Played + Favorites Filter + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedSourceId('all');
              setSelectedAlbum(null);
            }}
            className="px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer"
            style={
              selectedSourceId === 'all' && !selectedAlbum
                ? { backgroundColor: 'var(--accent)', color: '#fff' }
                : { backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }
            }
          >
            {t('music.allSources', { count: tracks.length })}
          </button>

          {recentTracks.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedSourceId('recent')}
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
                {t('music.recentPlayed')} ({recentTracks.length})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSelectedSourceId('favorites')}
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
            return (
              <div
                key={src.id}
                title={getSourceTooltip(src)}
                className="inline-flex items-center gap-1 rounded-full pl-3 pr-1.5 py-1 text-xs border transition-colors"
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
                  onClick={() => setSelectedSourceId(src.id)}
                  className="font-medium cursor-pointer inline-flex items-center gap-1.5"
                >
                  <span>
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
                  {isDynamic && !src.capabilities?.search && (
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded-full"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        color: 'var(--text-muted)',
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
                      onClick={() => handleCopySourceUrl(src)}
                      title={`复制音源地址：${src.name}`}
                      aria-label={`复制音源地址：${src.name}`}
                      className="p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRefreshSource(src)}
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
                  onClick={() => handleRequestRemoveSource(src)}
                  title={isConfirming ? `再次点击确认移除「${src.name}」` : t('music.removeSource')}
                  aria-label={isConfirming ? `确认移除「${src.name}」` : t('music.removeSource')}
                  className="p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                  style={isConfirming ? { color: 'var(--brand-coral)' } : undefined}
                >
                  {isConfirming ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Trash2 className="w-3 h-3" />
                  )}
                </button>
              </div>
            );
          })}

          {remoteSourceUrls.length > 0 && (
            <button
              type="button"
              onClick={() => void handleCheckAllMusicSources()}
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

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {hasRemoteTracks && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => handleExportPlaylist('m3u')}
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
                onClick={() => handleExportPlaylist('json')}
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
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('music.searchPlaceholder')}
              className="bg-transparent text-xs outline-none w-full"
              style={{ color: 'var(--text-primary)' }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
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
            {activePlaylist ? activePlaylist.name : t('music.emptyTitle')}
          </div>
          <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
            {activePlaylist ? t('playlist.emptyHint') : t('music.emptyHint')}
          </p>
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
                moveUpLabel={t('playlist.moveUp')}
                moveDownLabel={t('playlist.moveDown')}
                removeFromPlaylistLabel={t('playlist.removeTrack')}
                onPlay={handlePlayTrack}
                onEnqueueNext={enqueueNext}
                onToggleFavorite={toggleFavorite}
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
