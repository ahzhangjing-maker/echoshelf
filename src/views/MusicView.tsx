import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Disc3,
  FileJson,
  ListMusic,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  Search,
  Server,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import {
  fetchMusicSourceTracks,
  findActiveLrcIndex,
  loadSavedMusicSources,
  loadSavedMusicTracks,
  parseCustomMusicJson,
  parseLrc,
  parseM3uPlaylist,
  pickNextTrackIndex,
  SAMPLE_MUSIC_JSON,
  saveMusicSources,
  saveMusicTracks,
} from '../music/musicSources';
import type {
  MusicRepeatMode,
  MusicSourceConfig,
  MusicSourceType,
  MusicTrack,
} from '../types/music';
import { formatTime, generateId } from '../utils/format';

export const MusicView: React.FC = () => {
  const { t, showToast: notify } = useEchoShelf();
  const [sources, setSources] = useState<MusicSourceConfig[]>(() => loadSavedMusicSources());
  const [tracks, setTracks] = useState<MusicTrack[]>(() => loadSavedMusicTracks());
  const [selectedSourceId, setSelectedSourceId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Add source form state
  const [showAddPanel, setShowAddPanel] = useState(() => loadSavedMusicSources().length === 0);
  const [sourceTab, setSourceTab] = useState<MusicSourceType>('subsonic');
  const [sourceName, setSourceName] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [subsonicUser, setSubsonicUser] = useState('');
  const [subsonicPass, setSubsonicPass] = useState('');
  const [inlinePayload, setInlinePayload] = useState('');
  const [busy, setBusy] = useState(false);

  // Playback state (dedicated music audio element)
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [repeatMode, setRepeatMode] = useState<MusicRepeatMode>('list');

  useEffect(() => {
    saveMusicSources(sources);
  }, [sources]);

  useEffect(() => {
    saveMusicTracks(tracks);
  }, [tracks]);

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tracks.filter((tr) => {
      if (selectedSourceId !== 'all' && tr.sourceId !== selectedSourceId) return false;
      if (!q) return true;
      return (
        tr.title.toLowerCase().includes(q) ||
        tr.artist.toLowerCase().includes(q) ||
        (tr.album || '').toLowerCase().includes(q) ||
        tr.sourceName.toLowerCase().includes(q)
      );
    });
  }, [tracks, selectedSourceId, searchQuery]);

  const currentTrackIndex = useMemo(
    () => filteredTracks.findIndex((tr) => tr.id === currentTrackId),
    [filteredTracks, currentTrackId]
  );

  const currentTrack = useMemo(
    () => tracks.find((tr) => tr.id === currentTrackId) ?? null,
    [tracks, currentTrackId]
  );

  const lrcLines = useMemo(
    () => (currentTrack?.lrcContent ? parseLrc(currentTrack.lrcContent) : []),
    [currentTrack?.lrcContent]
  );

  const activeLrcIdx = useMemo(
    () => findActiveLrcIndex(lrcLines, currentTime),
    [lrcLines, currentTime]
  );

  const playTrack = (track: MusicTrack) => {
    setCurrentTrackId(track.id);
    setCurrentTime(0);
    setDuration(track.durationSec ?? 0);
    const el = audioRef.current;
    if (!el) return;
    if (el.src !== track.streamUrl) {
      el.src = track.streamUrl;
    }
    el.volume = volume;
    void el
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => {
        setIsPlaying(false);
        notify(t('music.playError'), 'error');
      });
  };

  const togglePlayPause = () => {
    const el = audioRef.current;
    if (!el) return;
    if (!currentTrack && filteredTracks.length > 0) {
      playTrack(filteredTracks[0]);
      return;
    }
    if (!currentTrack) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      void el
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => notify(t('music.playError'), 'error'));
    }
  };

  const playNext = () => {
    if (filteredTracks.length === 0) return;
    const idx = currentTrackIndex >= 0 ? currentTrackIndex : 0;
    const nextIdx = pickNextTrackIndex(idx, filteredTracks.length, repeatMode);
    if (nextIdx >= 0 && filteredTracks[nextIdx]) {
      playTrack(filteredTracks[nextIdx]);
    }
  };

  const playPrev = () => {
    if (filteredTracks.length === 0) return;
    const idx = currentTrackIndex >= 0 ? currentTrackIndex : 0;
    const prevIdx = (idx - 1 + filteredTracks.length) % filteredTracks.length;
    playTrack(filteredTracks[prevIdx]);
  };

  const cycleRepeatMode = () => {
    setRepeatMode((prev) =>
      prev === 'list' ? 'one' : prev === 'one' ? 'shuffle' : 'list'
    );
  };

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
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
      notify(err instanceof Error ? err.message : t('music.sourceFailed'), 'error');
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
    try {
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
    }
  };

  const handleRemoveSource = (src: MusicSourceConfig) => {
    setSources((prev) => prev.filter((s) => s.id !== src.id));
    setTracks((prev) => prev.filter((tr) => tr.sourceId !== src.id));
    if (selectedSourceId === src.id) setSelectedSourceId('all');
    if (currentTrack?.sourceId === src.id) {
      audioRef.current?.pause();
      setIsPlaying(false);
      setCurrentTrackId(null);
    }
    notify(t('music.sourceRemoved', { name: src.name }), 'info');
  };

  return (
    <div className="space-y-6">
      {/* Hidden dedicated audio engine for Music mode */}
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) {
            setDuration(e.currentTarget.duration);
          }
        }}
        onEnded={() => {
          if (repeatMode === 'one' && audioRef.current) {
            audioRef.current.currentTime = 0;
            void audioRef.current.play();
          } else {
            playNext();
          }
        }}
        onError={() => {
          setIsPlaying(false);
        }}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Music className="w-6 h-6" style={{ color: 'var(--accent)' }} />
            <h2 className="text-2xl font-bold tracking-tight">{t('music.title')}</h2>
          </div>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            {t('music.subtitle')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddPanel((v) => !v)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white cursor-pointer hover:opacity-95 transition-opacity shrink-0"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          <Plus className="w-4 h-4" />
          <span>{t('music.addSource')}</span>
        </button>
      </div>

      {/* Add Music Source Panel */}
      {showAddPanel && (
        <form
          onSubmit={(e) => void handleAddSource(e)}
          className="rounded-2xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap gap-2">
            {(
              [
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
                  onClick={() => setSourceTab(tab.id)}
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
            {t('music.zeroBuiltinNotice')}
          </p>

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
            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder={
                sourceTab === 'subsonic'
                  ? t('music.subsonicUrlPlaceholder')
                  : sourceTab === 'm3u'
                    ? t('music.m3uUrlPlaceholder')
                    : t('music.jsonUrlPlaceholder')
              }
              className="px-3.5 py-2 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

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
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {sourceTab === 'm3u' ? t('music.pasteM3uLabel') : t('music.pasteJsonLabel')}
                </span>
                {sourceTab === 'custom-json' && (
                  <button
                    type="button"
                    onClick={() => setInlinePayload(SAMPLE_MUSIC_JSON)}
                    className="text-xs font-medium cursor-pointer hover:underline"
                    style={{ color: 'var(--accent)' }}
                  >
                    {t('music.loadSampleJson')}
                  </button>
                )}
              </div>
              <textarea
                rows={4}
                value={inlinePayload}
                onChange={(e) => setInlinePayload(e.target.value)}
                placeholder={
                  sourceTab === 'm3u'
                    ? '#EXTM3U\n#EXTINF:210,Artist - Song Title\nhttps://example.com/song.mp3'
                    : '{"name":"My Feed","tracks":[{"title":"Song","artist":"Artist","streamUrl":"https://..."}]}'
                }
                className="w-full px-3.5 py-2 rounded-xl border text-xs font-mono"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddPanel(false)}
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

      {/* Active Music Player + Synced Lyrics Bar */}
      {currentTrack && (
        <div
          className="rounded-2xl border p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="lg:col-span-5 flex items-center gap-3.5 min-w-0">
            {currentTrack.coverUrl ? (
              <img
                src={currentTrack.coverUrl}
                alt={currentTrack.title}
                className="w-14 h-14 rounded-xl object-cover shrink-0 border"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            ) : (
              <div
                className="w-14 h-14 rounded-xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <Disc3 className={`w-7 h-7 ${isPlaying ? 'animate-spin' : ''}`} />
              </div>
            )}
            <div className="min-w-0">
              <div className="font-semibold text-sm truncate">{currentTrack.title}</div>
              <div className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                {currentTrack.artist}
                {currentTrack.album ? ` · ${currentTrack.album}` : ''}
              </div>
              <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                {currentTrack.sourceName}
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 space-y-2">
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={cycleRepeatMode}
                title={t('music.repeatMode')}
                className="p-1.5 rounded-lg cursor-pointer hover:bg-[var(--bg-elevated)]"
                style={{ color: repeatMode === 'list' ? 'var(--text-secondary)' : 'var(--accent)' }}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="w-4 h-4" />
                ) : repeatMode === 'shuffle' ? (
                  <Shuffle className="w-4 h-4" />
                ) : (
                  <Repeat className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={playPrev}
                aria-label={t('music.prevTrack')}
                className="p-2 rounded-xl cursor-pointer hover:bg-[var(--bg-elevated)]"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isPlaying ? t('mini.pause') : t('mini.play')}
                className="w-10 h-10 rounded-full flex items-center justify-center text-white cursor-pointer hover:opacity-95"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={playNext}
                aria-label={t('music.nextTrack')}
                className="p-2 rounded-xl cursor-pointer hover:bg-[var(--bg-elevated)]"
              >
                <SkipForward className="w-4 h-4" />
              </button>
              <div className="hidden sm:flex items-center gap-1.5 ml-2">
                <Volume2 className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  aria-label={t('player.volumeAria')}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setVolume(v);
                    if (audioRef.current) audioRef.current.volume = v;
                  }}
                  className="w-16 accent-[var(--accent)]"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px] font-tabular" style={{ color: 'var(--text-muted)' }}>
              <span>{formatTime(currentTime)}</span>
              <input
                type="range"
                min={0}
                max={duration > 0 ? duration : 100}
                value={Math.min(currentTime, duration > 0 ? duration : 100)}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setCurrentTime(next);
                  if (audioRef.current) audioRef.current.currentTime = next;
                }}
                className="flex-1 accent-[var(--accent)]"
              />
              <span>{duration > 0 ? formatTime(duration) : '--:--'}</span>
            </div>
          </div>

          {/* Synced .lrc Lyrics Preview */}
          <div
            className="lg:col-span-3 rounded-xl px-3 py-2 max-h-24 overflow-y-auto text-xs space-y-1"
            style={{ backgroundColor: 'var(--bg-app)' }}
          >
            {lrcLines.length > 0 ? (
              lrcLines.map((line, i) => (
                <button
                  key={`${line.timeSec}-${i}`}
                  type="button"
                  onClick={() => {
                    if (audioRef.current) audioRef.current.currentTime = line.timeSec;
                    setCurrentTime(line.timeSec);
                  }}
                  className="block w-full text-left truncate cursor-pointer transition-colors"
                  style={{
                    color: i === activeLrcIdx ? 'var(--accent)' : 'var(--text-muted)',
                    fontWeight: i === activeLrcIdx ? 600 : 400,
                  }}
                >
                  {line.text}
                </button>
              ))
            ) : (
              <span style={{ color: 'var(--text-muted)' }}>{t('music.noLyrics')}</span>
            )}
          </div>
        </div>
      )}

      {/* Sources Strip + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedSourceId('all')}
            className="px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer"
            style={
              selectedSourceId === 'all'
                ? { backgroundColor: 'var(--accent)', color: '#fff' }
                : { backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }
            }
          >
            {t('music.allSources', { count: tracks.length })}
          </button>

          {sources.map((src) => {
            const active = selectedSourceId === src.id;
            return (
              <div
                key={src.id}
                className="inline-flex items-center gap-1 rounded-full pl-3 pr-1.5 py-1 text-xs border"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  color: active ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setSelectedSourceId(src.id)}
                  className="font-medium cursor-pointer"
                >
                  {src.name} ({src.trackCount})
                </button>
                {src.url && (
                  <button
                    type="button"
                    onClick={() => void handleRefreshSource(src)}
                    title={t('music.refreshSource')}
                    className="p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleRemoveSource(src)}
                  title={t('music.removeSource')}
                  className="p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('music.searchPlaceholder')}
            className="w-full pl-8 pr-3 py-1.5 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>
      </div>

      {/* Track List */}
      {filteredTracks.length === 0 ? (
        <div
          className="rounded-2xl border border-dashed py-14 px-6 text-center space-y-2"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <ListMusic className="w-8 h-8 mx-auto" style={{ color: 'var(--text-muted)' }} />
          <div className="text-sm font-semibold">{t('music.emptyTitle')}</div>
          <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
            {t('music.emptyHint')}
          </p>
        </div>
      ) : (
        <div
          className="rounded-2xl border divide-y overflow-hidden"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {filteredTracks.map((tr, idx) => {
            const active = tr.id === currentTrackId;
            return (
              <button
                key={tr.id}
                type="button"
                onClick={() => playTrack(tr)}
                className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                style={
                  active ? { backgroundColor: 'var(--accent-soft)' } : undefined
                }
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-6 text-xs text-center font-tabular shrink-0"
                    style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
                  >
                    {active && isPlaying ? '▶' : idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div
                      className="text-sm font-medium truncate"
                      style={{ color: active ? 'var(--accent)' : 'var(--text-primary)' }}
                    >
                      {tr.title}
                    </div>
                    <div className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                      {tr.artist}
                      {tr.album ? ` · ${tr.album}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 text-xs" style={{ color: 'var(--text-muted)' }}>
                  <span className="hidden sm:inline px-2 py-0.5 rounded-full" style={{ backgroundColor: 'var(--bg-app)' }}>
                    {tr.sourceName}
                  </span>
                  <span className="font-tabular">
                    {tr.durationSec ? formatTime(tr.durationSec) : '--:--'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
