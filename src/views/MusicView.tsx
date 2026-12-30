import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Clock,
  Copy,
  Download,
  FolderOpen,
  Heart,
  ListMusic,
  Loader2,
  Music,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { type AddMusicSourceTab, MusicAddSourcePanel } from '../components/music/MusicAddSourcePanel';
import { MusicAlbumWall } from '../components/music/MusicAlbumWall';
import { MusicOnlineSearchBar } from '../components/music/MusicOnlineSearchBar';
import { MusicPlaylistsStrip } from '../components/music/MusicPlaylistsStrip';
import { MusicTrackRow } from '../components/music/MusicTrackRow';
import { SourceHealthBadge } from '../components/SourceHealthBadge';
import {
  buildLocalMusicTracks,
  exportTracksToJson,
  exportTracksToM3u,
  fetchMusicSourceTracks,
  parseCustomMusicJson,
  parseM3uPlaylist,
} from '../music/musicSources';
import { resolvePlaylistTracks } from '../music/playlistStore';
import {
  clearPluginRuntimeCache,
  importSingleUrlSource,
  isDynamicSearchableSource,
  searchDynamicSource,
} from '../music/pluginEngine';
import type { MusicSourceConfig, MusicTrack } from '../types/music';
import { generateId } from '../utils/format';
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
  const [sourceTab, setSourceTab] = useState<AddMusicSourceTab>('single-url');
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
                notify('已复制报错信息', 'success');
              });
            }
          }}
          onPasteSourceUrl={() => void handlePasteSourceUrl()}
          onRefreshDuplicate={(src) => void handleRefreshSource(src)}
          onSubmit={(e) => void handleAddSource(e)}
          onClose={() => setShowAddPanel(false)}
        />
      )}

      {/* Online Search Bar for Single-URL Dynamic Sources */}
      {searchableDynamicSources.length > 0 && (
        <MusicOnlineSearchBar
          onlineQuery={onlineQuery}
          onlineSearching={onlineSearching}
          onlineResults={onlineResults}
          onlineSearchErrors={onlineSearchErrors}
          audioQuality={audioQuality}
          currentTrackId={currentTrackId}
          isPlaying={isPlaying}
          resolvingTrackId={resolvingTrackId}
          favoriteIdSet={favoriteIdSet}
          inputRef={onlineSearchInputRef}
          t={t}
          onOnlineQueryChange={setOnlineQuery}
          onOnlineSearch={(e) => void handleOnlineSearch(e)}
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
          onEnqueueNext={enqueueNext}
          onToggleFavorite={toggleFavorite}
        />
      )}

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
        activePlaylist={activePlaylist}
        selectedSourceId={selectedSourceId}
        filteredTracks={filteredTracks}
        showNewPlaylistForm={showNewPlaylistForm}
        newPlaylistName={newPlaylistName}
        renamingPlaylistId={renamingPlaylistId}
        renamePlaylistDraft={renamePlaylistDraft}
        confirmingDeletePlaylistId={confirmingDeletePlaylistId}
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
      />

      {/* Sources Strip + Recently Played + Favorites Filter + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={selectedSourceId === 'all' && !selectedAlbum}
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
              aria-pressed={selectedSourceId === 'recent'}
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
            aria-pressed={selectedSourceId === 'favorites'}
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
                  aria-pressed={active}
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

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {filteredTracks.length > 0 && (
            <button
              type="button"
              onClick={() => handlePlayTrack(filteredTracks[0])}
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
              onKeyDown={(e) => {
                if (e.key === 'Escape' && searchQuery) {
                  e.stopPropagation();
                  setSearchQuery('');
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
