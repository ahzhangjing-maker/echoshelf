import type React from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useEchoShelf } from './EchoShelfContext';
import { MusicProgressContext, type MusicProgressValue } from './MusicProgressContext';
import {
  loadDesktopLyricsPrefs,
  saveDesktopLyricsPrefs,
} from '../music/desktopLyrics';
import {
  clampEqGainDb,
  cycleMusicEqPreset,
  getMusicEqBandGains,
  MusicEqProcessor,
  type MusicEqPreset,
  normalizeEqBands,
} from '../music/musicEq';
import { deduplicateMusicTracks } from '../music/trackDeduplicator';
import { triggerHaptic } from '../utils/haptics';
import { isLikelyLiveRadioStream, resolveAutoLyrics } from '../music/lyricsFetcher';
import {
  addTrackIdToPlaylist,
  createPlaylistItem,
  createPlaylistWithTracks,
  deletePlaylistItem,
  loadSavedPlaylists,
  moveTrackIdInPlaylist,
  removeTrackIdFromPlaylist,
  renamePlaylistItem,
  savePlaylists,
} from '../music/playlistStore';
import {
  clearPluginRuntimeCache,
  cycleMusicQuality,
  diagnoseMusicSourceError,
  findFallbackTrackStream,
  MAX_AUTO_FALLBACK_SOURCES,
  MAX_HOT_RERESOLVE_ATTEMPTS,
  resolveDynamicTrackStream,
} from '../music/pluginEngine';
import {
  clampLyricsOffsetSec,
  insertTrackNextInQueue,
  loadSavedMusicSources,
  loadSavedMusicTracks,
  pickNextTrackIndex,
  saveMusicSources,
  saveMusicTracks,
} from '../music/musicStore';
import { MUSIC_SYNC_RESTORED_EVENT } from '../storage/libraryStore';
import { schedulePersist } from '../storage/persistScheduler';
import type {
  MusicPlaylist,
  MusicQuality,
  MusicRepeatMode,
  MusicSourceConfig,
  MusicTrack,
} from '../types/music';
import {
  listenDesktopMusicActions,
  setDesktopLyricsClickThrough,
  showDesktopMainWindow,
  toggleDesktopLyricsWindow,
} from '../utils/desktopBridge';
import { isTauriDesktop } from '../utils/nativeFetch';
import {
  loadSavedFavoriteIds,
  loadSavedLyricsOffsets,
  loadSavedMusicSession,
  loadSavedPrefs,
  type MusicSessionState,
  recordRecentTrackId,
  saveFavoriteIds,
  saveLyricsOffsets,
  saveMusicSession,
  savePrefs,
} from './musicPlayerStorage';

export {
  loadSavedMusicSession,
  type MusicSessionState,
  recordRecentTrackId,
  saveMusicSession,
};

const SLEEP_PRESET_MINUTES = [15, 30, 45, 60] as const;

export interface MusicPlayerContextValue {
  sources: MusicSourceConfig[];
  setSources: React.Dispatch<React.SetStateAction<MusicSourceConfig[]>>;
  tracks: MusicTrack[];
  setTracks: React.Dispatch<React.SetStateAction<MusicTrack[]>>;
  queue: MusicTrack[];
  favoriteIds: string[];
  recentTrackIds: string[];
  lastPlayedAt: number;
  isFavorite: (trackId: string) => boolean;
  toggleFavorite: (trackId: string) => void;
  playlists: MusicPlaylist[];
  createPlaylist: (name: string, description?: string) => MusicPlaylist | null;
  importPlaylist: (
    name: string,
    importedTracks: MusicTrack[],
    metadataOnlyCount?: number,
    sourceUrl?: string
  ) => MusicPlaylist | null;
  appendTracksToPlaylist: (
    playlistId: string,
    addedTracks: MusicTrack[],
    nextTrackIds: string[],
    syncedAt?: number
  ) => void;
  renamePlaylist: (playlistId: string, name: string) => void;
  deletePlaylist: (playlistId: string) => void;
  addTrackToPlaylist: (playlistId: string, track: MusicTrack) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  moveTrackInPlaylist: (playlistId: string, trackId: string, direction: 'up' | 'down') => void;
  currentTrackId: string | null;
  currentTrack: MusicTrack | null;
  resolvingTrackId: string | null;
  matchingLyricsTrackId: string | null;
  autoMatchLyrics: (track?: MusicTrack, opts?: { silent?: boolean; skipCache?: boolean }) => Promise<boolean>;
  isPlaying: boolean;
  volume: number;
  muted: boolean;
  repeatMode: MusicRepeatMode;
  immersiveOpen: boolean;
  openImmersive: () => void;
  closeImmersive: () => void;
  desktopLyricsOpen: boolean;
  toggleDesktopLyrics: () => Promise<void>;
  closeDesktopLyrics: () => Promise<void>;
  cycleSleepTimer: () => void;
  setSleepMinutes: (minutes: number | null) => void;
  sleepAfterCurrentTrack: boolean;
  toggleSleepAfterTrack: () => void;
  deduplicateTracks: () => number;
  playTrack: (track: MusicTrack, queue?: MusicTrack[]) => void;
  enqueueNext: (track: MusicTrack) => void;
  removeFromQueue: (trackId: string) => void;
  attachLrcToCurrent: (lrcContent: string) => boolean;
  lyricsOffsetSec: number;
  nudgeLyricsOffset: (deltaSec: number) => void;
  resetLyricsOffset: () => void;
  eqPreset: MusicEqPreset;
  eqCustomBands: number[];
  setEqPreset: (preset: MusicEqPreset) => void;
  setEqBandGain: (bandIndex: number, gainDb: number) => void;
  resetEqBands: () => void;
  cycleEqPreset: () => void;
  audioQuality: MusicQuality;
  setAudioQuality: (quality: MusicQuality) => void;
  cycleAudioQuality: () => void;
  togglePlayPause: (fallbackQueue?: MusicTrack[]) => void;
  pauseMusic: () => void;
  playNext: () => void;
  playPrev: () => void;
  seekTo: (sec: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  cycleRepeatMode: () => void;
  stopIfSource: (sourceId: string) => void;
  musicShortcutsEnabled: boolean;
  toggleMusicShortcuts: () => void;
  crossfadeEnabled: boolean;
  toggleCrossfade: () => void;
  restoredTimeSec: number;
}

const MusicPlayerContext = createContext<MusicPlayerContextValue | null>(null);

export const MusicPlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    activeTab,
    isPlaying: isBookPlaying,
    isPlayerExpanded,
    setIsPlayerExpanded,
    pause: pauseBook,
    t,
    showToast,
  } = useEchoShelf();

  const initialPrefs = useMemo(() => loadSavedPrefs(), []);
  const initialSession = useMemo(() => loadSavedMusicSession(), []);
  const [sources, setSources] = useState<MusicSourceConfig[]>(() => loadSavedMusicSources());
  const sourcesRef = useRef<MusicSourceConfig[]>(sources);
  sourcesRef.current = sources;
  const [tracks, setTracks] = useState<MusicTrack[]>(() => loadSavedMusicTracks());
  const tracksRef = useRef<MusicTrack[]>(tracks);
  tracksRef.current = tracks;
  const [resolvingTrackId, setResolvingTrackId] = useState<string | null>(null);
  const [matchingLyricsTrackId, setMatchingLyricsTrackId] = useState<string | null>(null);
  const lyricRequestIdRef = useRef(0);
  const playRequestIdRef = useRef(0);
  const failedSourcesForPlayRef = useRef<Set<string>>(new Set());
  const fallbackAttemptsForPlayRef = useRef<number>(0);
  const fallbackInFlightRef = useRef<boolean>(false);
  const hotReResolveAttemptsRef = useRef<number>(0);
  const hotReResolveInFlightRef = useRef<boolean>(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadSavedFavoriteIds());
  const [playlists, setPlaylists] = useState<MusicPlaylist[]>(() => loadSavedPlaylists());
  const playlistsRef = useRef<MusicPlaylist[]>(playlists);
  playlistsRef.current = playlists;

  const initialTrackById = useMemo(() => {
    const map = new Map<string, MusicTrack>();
    for (const tr of tracks) map.set(tr.id, tr);
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const restoredTrack = initialSession.lastTrackId
    ? initialTrackById.get(initialSession.lastTrackId) ?? null
    : null;
  const restoredQueue = useMemo(() => {
    const list: MusicTrack[] = [];
    for (const id of initialSession.queueTrackIds) {
      const found = initialTrackById.get(id);
      if (found) list.push(found);
    }
    return list;
  }, [initialSession.queueTrackIds, initialTrackById]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [queue, setQueue] = useState<MusicTrack[]>(restoredQueue);
  const queueRef = useRef<MusicTrack[]>(restoredQueue);
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(restoredTrack?.id ?? null);
  const currentTrackIdRef = useRef<string | null>(currentTrackId);
  currentTrackIdRef.current = currentTrackId;
  const [recentTrackIds, setRecentTrackIds] = useState<string[]>(() =>
    initialSession.recentTrackIds.filter((id) => initialTrackById.has(id))
  );
  const recentTrackIdsRef = useRef<string[]>(recentTrackIds);
  recentTrackIdsRef.current = recentTrackIds;
  const [lastPlayedAt, setLastPlayedAt] = useState<number>(() => initialSession.lastPlayedAt);
  const lastPlayedAtRef = useRef<number>(lastPlayedAt);
  lastPlayedAtRef.current = lastPlayedAt;
  const pendingRestoreTimeRef = useRef<number | null>(
    restoredTrack && initialSession.lastTimeSec > 0 ? initialSession.lastTimeSec : null
  );
  const lastPersistedTimeRef = useRef<number>(
    restoredTrack ? initialSession.lastTimeSec : 0
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const [currentTime, setCurrentTime] = useState(() =>
    restoredTrack ? initialSession.lastTimeSec : 0
  );
  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;
  const [duration, setDuration] = useState(() => restoredTrack?.durationSec ?? 0);
  const [volume, setVolumeState] = useState(initialPrefs.volume);
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const [repeatMode, setRepeatMode] = useState<MusicRepeatMode>(initialPrefs.repeatMode);
  const [eqPreset, setEqPresetState] = useState<MusicEqPreset>(initialPrefs.eqPreset);
  const [eqCustomBands, setEqCustomBands] = useState<number[]>(initialPrefs.eqCustomBands);
  const [audioQuality, setAudioQualityState] = useState<MusicQuality>(initialPrefs.audioQuality);
  const audioQualityRef = useRef<MusicQuality>(audioQuality);
  audioQualityRef.current = audioQuality;
  const eqProcessorRef = useRef<MusicEqProcessor | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [sleepAfterCurrentTrack, setSleepAfterCurrentTrack] = useState(false);
  const sleepAfterCurrentTrackRef = useRef(false);
  sleepAfterCurrentTrackRef.current = sleepAfterCurrentTrack;
  const sleepRemainingSecRef = useRef<number | null>(null);
  sleepRemainingSecRef.current = sleepRemainingSec;
  const [immersiveOpen, setImmersiveOpen] = useState(false);
  const openImmersive = useCallback(() => {
    setIsPlayerExpanded(false);
    setImmersiveOpen(true);
  }, [setIsPlayerExpanded]);
  const closeImmersive = useCallback(() => setImmersiveOpen(false), []);

  // Ensure music & book/podcast full-screen overlays never stack on top of each other
  useEffect(() => {
    if (isPlayerExpanded) {
      setImmersiveOpen(false);
    }
  }, [isPlayerExpanded]);
  const [desktopLyricsOpen, setDesktopLyricsOpen] = useState(false);
  const desktopLyricsOpenRef = useRef(desktopLyricsOpen);
  desktopLyricsOpenRef.current = desktopLyricsOpen;
  const [musicShortcutsEnabled, setMusicShortcutsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('echoshelf_music_shortcuts_v1') !== '0';
    } catch {
      return true;
    }
  });
  const [crossfadeEnabled, setCrossfadeEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('echoshelf_music_crossfade_v1') !== '0';
    } catch {
      return true;
    }
  });
  const crossfadeEnabledRef = useRef(crossfadeEnabled);
  crossfadeEnabledRef.current = crossfadeEnabled;
  const toggleCrossfade = useCallback(() => {
    setCrossfadeEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('echoshelf_music_crossfade_v1', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const fadeTimerRef = useRef<number | null>(null);
  const fadeAudioVolume = useCallback(
    (el: HTMLAudioElement, fromVol: number, toVol: number, durationMs: number, onDone?: () => void) => {
      if (fadeTimerRef.current !== null) {
        window.clearInterval(fadeTimerRef.current);
        fadeTimerRef.current = null;
      }
      if (durationMs <= 0 || mutedRef.current) {
        el.volume = Math.max(0, Math.min(1, toVol));
        onDone?.();
        return;
      }
      const steps = Math.max(4, Math.round(durationMs / 30));
      let step = 0;
      el.volume = Math.max(0, Math.min(1, fromVol));
      fadeTimerRef.current = window.setInterval(() => {
        step += 1;
        const ratio = Math.min(1, step / steps);
        el.volume = Math.max(0, Math.min(1, fromVol + (toVol - fromVol) * ratio));
        if (ratio >= 1) {
          if (fadeTimerRef.current !== null) {
            window.clearInterval(fadeTimerRef.current);
            fadeTimerRef.current = null;
          }
          onDone?.();
        }
      }, 30);
    },
    []
  );

  const toggleMusicShortcuts = useCallback(() => {
    setMusicShortcutsEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('echoshelf_music_shortcuts_v1', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const toggleDesktopLyrics = useCallback(async () => {
    const next = !desktopLyricsOpenRef.current;
    if (isTauriDesktop()) {
      const opened = await toggleDesktopLyricsWindow(next);
      setDesktopLyricsOpen(opened);
    } else {
      setDesktopLyricsOpen(next);
    }
  }, []);

  const closeDesktopLyrics = useCallback(async () => {
    if (isTauriDesktop()) {
      await toggleDesktopLyricsWindow(false);
    }
    setDesktopLyricsOpen(false);
  }, []);
  const [lyricsOffsets, setLyricsOffsets] = useState<Record<string, number>>(() =>
    loadSavedLyricsOffsets()
  );
  const lyricsOffsetSec = currentTrackId ? (lyricsOffsets[currentTrackId] ?? 0) : 0;
  const nudgeLyricsOffset = useCallback(
    (deltaSec: number) => {
      if (!currentTrackId) return;
      setLyricsOffsets((prev) => {
        const nextVal = clampLyricsOffsetSec((prev[currentTrackId] ?? 0) + deltaSec);
        const next = { ...prev, [currentTrackId]: nextVal };
        if (nextVal === 0) delete next[currentTrackId];
        saveLyricsOffsets(next);
        return next;
      });
    },
    [currentTrackId]
  );
  const resetLyricsOffset = useCallback(() => {
    if (!currentTrackId) return;
    setLyricsOffsets((prev) => {
      if (!(currentTrackId in prev)) return prev;
      const next = { ...prev };
      delete next[currentTrackId];
      saveLyricsOffsets(next);
      return next;
    });
  }, [currentTrackId]);

  const updateQueue = useCallback((nextQueue: MusicTrack[]) => {
    queueRef.current = nextQueue;
    setQueue(nextQueue);
  }, []);

  // Reload in-memory music state immediately whenever WebDAV/backup restores musicSync
  useEffect(() => {
    const onMusicRestored = () => {
      const nextSources = loadSavedMusicSources();
      const nextTracks = loadSavedMusicTracks();
      const nextPlaylists = loadSavedPlaylists();
      const nextFavs = loadSavedFavoriteIds();
      sourcesRef.current = nextSources;
      setSources(nextSources);
      tracksRef.current = nextTracks;
      setTracks(nextTracks);
      playlistsRef.current = nextPlaylists;
      setPlaylists(nextPlaylists);
      setFavoriteIds(nextFavs);
    };
    window.addEventListener(MUSIC_SYNC_RESTORED_EVENT, onMusicRestored);
    return () => window.removeEventListener(MUSIC_SYNC_RESTORED_EVENT, onMusicRestored);
  }, []);

  // Skip redundant localStorage serialization on initial mount and coalesce rapid writes
  // (e.g. volume drags or batch track updates) via the shared persist scheduler.
  const sourcesHydratedRef = useRef(false);
  useEffect(() => {
    if (!sourcesHydratedRef.current) {
      sourcesHydratedRef.current = true;
      return;
    }
    schedulePersist('music_sources', () => saveMusicSources(sources), 400);
  }, [sources]);

  const tracksHydratedRef = useRef(false);
  useEffect(() => {
    if (!tracksHydratedRef.current) {
      tracksHydratedRef.current = true;
      return;
    }
    schedulePersist('music_tracks', () => saveMusicTracks(tracks), 400);
  }, [tracks]);

  const favoritesHydratedRef = useRef(false);
  useEffect(() => {
    if (!favoritesHydratedRef.current) {
      favoritesHydratedRef.current = true;
      return;
    }
    schedulePersist('music_favorites', () => saveFavoriteIds(favoriteIds), 400);
  }, [favoriteIds]);

  const playlistsHydratedRef = useRef(false);
  useEffect(() => {
    if (!playlistsHydratedRef.current) {
      playlistsHydratedRef.current = true;
      return;
    }
    schedulePersist('music_playlists', () => savePlaylists(playlists), 400);
  }, [playlists]);

  const prefsHydratedRef = useRef(false);
  useEffect(() => {
    if (!prefsHydratedRef.current) {
      prefsHydratedRef.current = true;
      return;
    }
    schedulePersist(
      'music_prefs',
      () => savePrefs({ volume, repeatMode, eqPreset, eqCustomBands, audioQuality }),
      400
    );
  }, [volume, repeatMode, eqPreset, eqCustomBands, audioQuality]);

  useEffect(() => {
    const eq = new MusicEqProcessor();
    eqProcessorRef.current = eq;
    if (audioRef.current) eq.attach(audioRef.current);
    return () => {
      eq.dispose();
      eqProcessorRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (audioRef.current && eqProcessorRef.current) {
      eqProcessorRef.current.attach(audioRef.current);
      eqProcessorRef.current.applyPreset(eqPreset, eqCustomBands);
    }
  }, [eqPreset, eqCustomBands, currentTrackId, isPlaying]);

  const getEqLabelKey = useCallback((preset: MusicEqPreset) => {
    switch (preset) {
      case 'bass':
        return 'music.eqBass' as const;
      case 'vocal':
        return 'music.eqVocal' as const;
      case 'theater':
        return 'music.eqTheater' as const;
      case 'night':
        return 'music.eqNight' as const;
      case 'pop':
        return 'music.eqPop' as const;
      case 'classical':
        return 'music.eqClassical' as const;
      case 'custom':
        return 'music.eqCustom' as const;
      default:
        return 'music.eqFlat' as const;
    }
  }, []);

  const setEqPreset = useCallback(
    (next: MusicEqPreset) => {
      setEqPresetState(next);
      showToast(t('music.eqToast', { preset: t(getEqLabelKey(next)) }), 'info');
    },
    [getEqLabelKey, showToast, t]
  );

  const setEqBandGain = useCallback(
    (bandIndex: number, gainDb: number) => {
      setEqCustomBands((prev) => {
        const base = eqPreset === 'custom' ? normalizeEqBands(prev) : getMusicEqBandGains(eqPreset);
        if (bandIndex >= 0 && bandIndex < base.length) {
          base[bandIndex] = clampEqGainDb(gainDb);
        }
        return base;
      });
      setEqPresetState('custom');
    },
    [eqPreset]
  );

  const resetEqBands = useCallback(() => {
    setEqCustomBands(normalizeEqBands());
    setEqPresetState('flat');
    showToast(t('music.eqToast', { preset: t('music.eqFlat') }), 'info');
  }, [showToast, t]);

  const cycleEqPreset = useCallback(() => {
    setEqPresetState((prev) => {
      const next = cycleMusicEqPreset(prev);
      showToast(t('music.eqToast', { preset: t(getEqLabelKey(next)) }), 'info');
      return next;
    });
  }, [getEqLabelKey, showToast, t]);

  const getQualityLabel = useCallback(
    (q: MusicQuality): string => {
      if (q === 'lossless') return t('music.qualityLossless');
      if (q === 'high') return t('music.qualityHigh');
      return t('music.qualityStandard');
    },
    [t]
  );

  const applyAudioQuality = useCallback(
    (nextQuality: MusicQuality) => {
      if (nextQuality === audioQualityRef.current) return;
      audioQualityRef.current = nextQuality;
      setAudioQualityState(nextQuality);
      showToast(t('music.qualityToast', { quality: getQualityLabel(nextQuality) }), 'info');

      const activeId = currentTrackIdRef.current;
      if (!activeId) return;
      const activeTrack = tracksRef.current.find((tr) => tr.id === activeId);
      if (!activeTrack) return;
      const source = sourcesRef.current.find((s) => s.id === activeTrack.sourceId);
      if (!source || (source.type !== 'plugin-js' && source.type !== 'api-manifest')) return;
      const el = audioRef.current;
      if (!el) return;

      const wasPlaying = isPlayingRef.current;
      const resumeSec = Number.isFinite(el.currentTime) ? el.currentTime : currentTimeRef.current;
      const reqId = ++playRequestIdRef.current;
      setResolvingTrackId(activeTrack.id);
      void resolveDynamicTrackStream(source, activeTrack, nextQuality, {
        onDowngrade: (_from, to) => {
          if (playRequestIdRef.current === reqId) {
            showToast(t('music.qualityDowngraded', { quality: getQualityLabel(to) }), 'info');
          }
        },
      })
        .then((resolvedUrl) => {
          if (playRequestIdRef.current !== reqId) return;
          setResolvingTrackId(null);
          setTracks((prev) =>
            prev.map((tr) => (tr.id === activeTrack.id ? { ...tr, streamUrl: resolvedUrl } : tr))
          );
          updateQueue(
            queueRef.current.map((tr) =>
              tr.id === activeTrack.id ? { ...tr, streamUrl: resolvedUrl } : tr
            )
          );
          if (el.src !== resolvedUrl) {
            pendingRestoreTimeRef.current = resumeSec > 0 ? resumeSec : null;
            el.src = resolvedUrl;
          }
          if (wasPlaying) {
            el.volume = volumeRef.current;
            el.muted = mutedRef.current;
            void el
              .play()
              .then(() => {
                if (playRequestIdRef.current === reqId) setIsPlaying(true);
              })
              .catch(() => {
                if (playRequestIdRef.current === reqId) {
                  setIsPlaying(false);
                  showToast(t('music.playError'), 'error');
                }
              });
          }
        })
        .catch((err) => {
          if (playRequestIdRef.current !== reqId) return;
          setResolvingTrackId(null);
          showToast(
            t('music.resolveStreamError', {
              msg: err instanceof Error ? err.message : t('music.playError'),
            }),
            'error'
          );
        });
    },
    [getQualityLabel, showToast, t, updateQueue]
  );

  const cycleAudioQuality = useCallback(() => {
    applyAudioQuality(cycleMusicQuality(audioQualityRef.current));
  }, [applyAudioQuality]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = muted;
    }
  }, [muted]);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const isFavorite = useCallback((trackId: string) => favoriteSet.has(trackId), [favoriteSet]);

  const toggleFavorite = useCallback((trackId: string) => {
    setFavoriteIds((prev) => {
      const removing = prev.includes(trackId);
      triggerHaptic(removing ? 'light' : 'success');
      return removing ? prev.filter((id) => id !== trackId) : [trackId, ...prev];
    });
  }, []);

  const createPlaylist = useCallback(
    (name: string, description?: string): MusicPlaylist | null => {
      const { next, created } = createPlaylistItem(playlistsRef.current, name, description);
      if (!created) return null;
      playlistsRef.current = next;
      setPlaylists(next);
      showToast(t('playlist.created', { name: created.name }), 'success');
      return created;
    },
    [showToast, t]
  );

  const importPlaylist = useCallback(
    (
      name: string,
      importedTracks: MusicTrack[],
      metadataOnlyCount = 0,
      sourceUrl?: string
    ): MusicPlaylist | null => {
      if (importedTracks.length === 0) return null;
      const existingIds = new Set(tracksRef.current.map((tr) => tr.id));
      const freshTracks = importedTracks.filter((tr) => !existingIds.has(tr.id));
      if (freshTracks.length > 0) {
        const nextTracks = [...freshTracks, ...tracksRef.current];
        tracksRef.current = nextTracks;
        setTracks(nextTracks);
      }
      const { next, created } = createPlaylistWithTracks(
        playlistsRef.current,
        name,
        importedTracks.map((tr) => tr.id),
        undefined,
        undefined,
        sourceUrl
      );
      if (!created) return null;
      playlistsRef.current = next;
      setPlaylists(next);
      if (metadataOnlyCount > 0) {
        showToast(
          t('playlist.importedMetadataToast', {
            name: created.name,
            count: importedTracks.length,
            meta: metadataOnlyCount,
          }),
          'success'
        );
      } else {
        showToast(
          t('playlist.importedToast', {
            name: created.name,
            count: importedTracks.length,
          }),
          'success'
        );
      }
      return created;
    },
    [showToast, t]
  );

  const appendTracksToPlaylist = useCallback(
    (
      playlistId: string,
      addedTracks: MusicTrack[],
      nextTrackIds: string[],
      syncedAt = Date.now()
    ) => {
      if (addedTracks.length > 0) {
        const existingIds = new Set(tracksRef.current.map((tr) => tr.id));
        const fresh = addedTracks.filter((tr) => !existingIds.has(tr.id));
        if (fresh.length > 0) {
          const nextTracks = [...fresh, ...tracksRef.current];
          tracksRef.current = nextTracks;
          setTracks(nextTracks);
        }
      }
      setPlaylists((prev) => {
        const next = prev.map((pl) =>
          pl.id === playlistId
            ? {
                ...pl,
                trackIds: nextTrackIds,
                lastSyncedAt: syncedAt,
                updatedAt: syncedAt,
              }
            : pl
        );
        playlistsRef.current = next;
        return next;
      });
    },
    []
  );

  const renamePlaylist = useCallback(
    (playlistId: string, name: string) => {
      const clean = name.trim();
      if (!clean) return;
      setPlaylists((prev) => renamePlaylistItem(prev, playlistId, clean));
      showToast(t('playlist.renamed', { name: clean }), 'success');
    },
    [showToast, t]
  );

  const deletePlaylist = useCallback(
    (playlistId: string) => {
      const target = playlistsRef.current.find((p) => p.id === playlistId);
      setPlaylists((prev) => deletePlaylistItem(prev, playlistId));
      if (target) showToast(t('playlist.deleted', { name: target.name }), 'info');
    },
    [showToast, t]
  );

  const addTrackToPlaylist = useCallback(
    (playlistId: string, track: MusicTrack) => {
      if (!tracksRef.current.some((tr) => tr.id === track.id)) {
        const nextTracks = [track, ...tracksRef.current];
        tracksRef.current = nextTracks;
        setTracks(nextTracks);
      }
      const target = playlistsRef.current.find((p) => p.id === playlistId);
      if (!target) return;
      if (target.trackIds.includes(track.id)) {
        showToast(t('playlist.alreadyIn', { name: target.name }), 'info');
        return;
      }
      setPlaylists((prev) => addTrackIdToPlaylist(prev, playlistId, track.id));
      showToast(t('playlist.trackAdded', { name: target.name }), 'success');
    },
    [showToast, t]
  );

  const removeTrackFromPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      setPlaylists((prev) => removeTrackIdFromPlaylist(prev, playlistId, trackId));
    },
    []
  );

  const moveTrackInPlaylist = useCallback(
    (playlistId: string, trackId: string, direction: 'up' | 'down') => {
      setPlaylists((prev) => moveTrackIdInPlaylist(prev, playlistId, trackId, direction));
    },
    []
  );

  const autoMatchLyrics = useCallback(
    async (
      targetTrack?: MusicTrack,
      opts?: { silent?: boolean; skipCache?: boolean }
    ): Promise<boolean> => {
      const track =
        targetTrack ??
        (currentTrackIdRef.current
          ? tracksRef.current.find((tr) => tr.id === currentTrackIdRef.current) ?? null
          : null);
      if (!track) return false;
      const reqId = ++lyricRequestIdRef.current;
      setMatchingLyricsTrackId(track.id);
      try {
        const source = sourcesRef.current.find((s) => s.id === track.sourceId);
        const result = await resolveAutoLyrics(track, source, {
          skipCache: opts?.skipCache,
        });
        if (lyricRequestIdRef.current !== reqId) return false;
        if (!result) {
          if (!opts?.silent) {
            showToast(t('lyrics.autoMatchNotFound'), 'info');
          }
          return false;
        }
        setTracks((prev) =>
          prev.map((tr) => (tr.id === track.id ? { ...tr, lrcContent: result.lrc } : tr))
        );
        updateQueue(
          queueRef.current.map((tr) =>
            tr.id === track.id ? { ...tr, lrcContent: result.lrc } : tr
          )
        );
        if (!opts?.silent) {
          showToast(
            t('lyrics.autoMatchSuccess', {
              source:
                result.provider === 'plugin'
                  ? t('lyrics.providerPlugin')
                  : result.provider === 'cache'
                    ? t('lyrics.providerCache')
                    : 'LRCLIB',
            }),
            'success'
          );
        }
        return true;
      } finally {
        if (lyricRequestIdRef.current === reqId) {
          setMatchingLyricsTrackId(null);
        }
      }
    },
    [showToast, t, updateQueue]
  );

  const currentTrack = useMemo(
    () => tracks.find((tr) => tr.id === currentTrackId) ?? null,
    [tracks, currentTrackId]
  );

  // Mutual exclusion: pause music automatically when audiobook playback starts
  useEffect(() => {
    if (isBookPlaying && isPlaying) {
      audioRef.current?.pause();
      setIsPlaying(false);
    }
  }, [isBookPlaying, isPlaying]);

  const persistSessionNow = useCallback(
    (overrides?: Partial<MusicSessionState>) => {
      const nextTime = overrides?.lastTimeSec ?? currentTimeRef.current;
      lastPersistedTimeRef.current = nextTime;
      const snapshot: MusicSessionState = {
        lastTrackId:
          overrides && 'lastTrackId' in overrides
            ? (overrides.lastTrackId ?? null)
            : currentTrackIdRef.current,
        lastTimeSec: Math.max(0, Math.floor(nextTime * 10) / 10),
        lastPlayedAt: overrides?.lastPlayedAt ?? lastPlayedAtRef.current,
        recentTrackIds: overrides?.recentTrackIds ?? recentTrackIdsRef.current,
        queueTrackIds:
          overrides?.queueTrackIds ?? queueRef.current.map((tr) => tr.id).slice(0, 200),
      };
      schedulePersist('music_session', () => saveMusicSession(snapshot), 600);
    },
    []
  );

  const pauseMusic = useCallback(() => {
    audioRef.current?.pause();
    setIsPlaying(false);
    persistSessionNow();
  }, [persistSessionNow]);

  // Two-way audio focus: automatically pause music whenever audiobook/podcast playback starts.
  useEffect(() => {
    if (isBookPlaying && isPlayingRef.current) {
      pauseMusic();
    }
  }, [isBookPlaying, pauseMusic]);

  const setSleepMinutes = useCallback(
    (minutes: number | null) => {
      if (!minutes || minutes <= 0) {
        setSleepRemainingSec(null);
        if (audioRef.current) audioRef.current.volume = volumeRef.current;
        showToast(t('music.sleepOff'), 'info');
        return;
      }
      setSleepRemainingSec(minutes * 60);
      showToast(t('music.sleepSet', { min: minutes }), 'info');
    },
    [showToast, t]
  );

  const cycleSleepTimer = useCallback(() => {
    const remaining = sleepRemainingSecRef.current;
    if (remaining === null) {
      setSleepMinutes(SLEEP_PRESET_MINUTES[0]);
      return;
    }
    const curMin = Math.ceil(remaining / 60);
    const next = SLEEP_PRESET_MINUTES.find((m) => m > curMin);
    setSleepMinutes(next ?? null);
  }, [setSleepMinutes]);

  const toggleSleepAfterTrack = useCallback(() => {
    setSleepAfterCurrentTrack((prev) => {
      const next = !prev;
      showToast(
        next ? t('music.sleepAfterTrackOn') : t('music.sleepAfterTrackOff'),
        'info'
      );
      return next;
    });
  }, [showToast, t]);

  const deduplicateTracks = useCallback((): number => {
    const { dedupedTracks, removedCount, idRemap } = deduplicateMusicTracks(
      tracksRef.current,
      favoriteIds
    );
    if (removedCount === 0) return 0;
    setTracks(dedupedTracks);
    setFavoriteIds((prev) => {
      const remapped = prev.map((id) => idRemap[id] ?? id);
      return Array.from(new Set(remapped));
    });
    setPlaylists((prev) =>
      prev.map((pl) => ({
        ...pl,
        trackIds: Array.from(new Set(pl.trackIds.map((id) => idRemap[id] ?? id))),
        updatedAt: Date.now(),
      }))
    );
    showToast(t('music.dedupDone', { count: removedCount }), 'success');
    return removedCount;
  }, [favoriteIds, showToast, t]);

  const sleepTimerActive = sleepRemainingSec !== null;

  // Smooth fade-out countdown for Music Sleep Timer (single interval while active)
  useEffect(() => {
    if (!sleepTimerActive || !isPlaying) return;
    const timer = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev === null) return null;
        const next = prev - 1;
        if (next <= 0) {
          audioRef.current?.pause();
          if (audioRef.current) audioRef.current.volume = volumeRef.current;
          setIsPlaying(false);
          showToast(t('music.sleepDone'), 'info');
          return null;
        }
        // Smooth 8-second linear volume fade-out before pausing
        if (next <= 8 && audioRef.current) {
          audioRef.current.volume = Math.max(0.02, volumeRef.current * (next / 8));
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isPlaying, sleepTimerActive, showToast, t]);

  const tryHotReResolveCurrentTrack = useCallback(
    async (track: MusicTrack, reqId: number, resumeSec: number): Promise<boolean> => {
      const el = audioRef.current;
      if (!el || playRequestIdRef.current !== reqId) return false;
      if (hotReResolveInFlightRef.current) return false;
      if (hotReResolveAttemptsRef.current >= MAX_HOT_RERESOLVE_ATTEMPTS) return false;
      if (track.streamUrl?.startsWith('blob:')) return false;

      const source = sourcesRef.current.find((s) => s.id === track.sourceId);
      if (
        !source ||
        (source.type !== 'plugin-js' && source.type !== 'api-manifest') ||
        !source.capabilities?.resolveStream
      ) {
        return false;
      }

      hotReResolveInFlightRef.current = true;
      hotReResolveAttemptsRef.current += 1;
      setResolvingTrackId(track.id);
      try {
        const freshUrl = await resolveDynamicTrackStream(source, track, audioQualityRef.current, {
          allowDowngrade: true,
        });
        if (playRequestIdRef.current !== reqId) return false;
        const patch = (tr: MusicTrack): MusicTrack =>
          tr.id === track.id ? { ...tr, streamUrl: freshUrl } : tr;
        tracksRef.current = tracksRef.current.map(patch);
        setTracks(tracksRef.current);
        updateQueue(queueRef.current.map(patch));

        if (resumeSec > 1) {
          pendingRestoreTimeRef.current = resumeSec;
        }
        el.src = freshUrl;
        el.volume = volumeRef.current;
        el.muted = mutedRef.current;
        try {
          await el.play();
          if (playRequestIdRef.current === reqId) {
            setIsPlaying(true);
          }
          return true;
        } catch {
          if (playRequestIdRef.current === reqId) setIsPlaying(false);
          return false;
        }
      } catch {
        return false;
      } finally {
        hotReResolveInFlightRef.current = false;
        if (playRequestIdRef.current === reqId) {
          setResolvingTrackId(null);
        }
      }
    },
    [updateQueue]
  );

  const tryAutoSwitchSource = useCallback(
    async (
      track: MusicTrack,
      reqId: number,
      opts?: { failedSourceId?: string; resumeSec?: number; silentSwitchToast?: boolean }
    ): Promise<boolean> => {
      const el = audioRef.current;
      if (!el || playRequestIdRef.current !== reqId) return false;
      if (fallbackInFlightRef.current) return false;
      if (track.streamUrl?.startsWith('blob:')) return false;

      if (opts?.failedSourceId) {
        failedSourcesForPlayRef.current.add(opts.failedSourceId);
      } else if (track.sourceId) {
        failedSourcesForPlayRef.current.add(track.sourceId);
      }

      const remaining = MAX_AUTO_FALLBACK_SOURCES - fallbackAttemptsForPlayRef.current;
      if (remaining <= 0) return false;

      fallbackInFlightRef.current = true;
      setResolvingTrackId(track.id);
      try {
        const outcome = await findFallbackTrackStream({
          track,
          sources: sourcesRef.current,
          quality: audioQualityRef.current,
          failedSourceIds: failedSourcesForPlayRef.current,
          maxAttempts: remaining,
        });
        fallbackAttemptsForPlayRef.current += outcome.attemptedSourceIds.length;

        if (playRequestIdRef.current !== reqId) return false;
        if (!outcome.hit) return false;

        const { hit } = outcome;
        const patchTrack = (tr: MusicTrack): MusicTrack =>
          tr.id === track.id
            ? {
                ...tr,
                streamUrl: hit.streamUrl,
                sourceId: hit.source.id,
                sourceName: hit.source.name,
                rawTrack: hit.matchedTrack.rawTrack,
                platform: hit.matchedTrack.platform,
                coverUrl: tr.coverUrl || hit.matchedTrack.coverUrl,
                lazyResolve: true,
              }
            : tr;

        tracksRef.current = tracksRef.current.map(patchTrack);
        setTracks(tracksRef.current);
        updateQueue(queueRef.current.map(patchTrack));

        if (opts?.resumeSec && opts.resumeSec > 1) {
          pendingRestoreTimeRef.current = opts.resumeSec;
        }
        if (el.src !== hit.streamUrl) {
          el.src = hit.streamUrl;
        }
        el.volume = volumeRef.current;
        el.muted = mutedRef.current;
        try {
          await el.play();
          if (playRequestIdRef.current === reqId) {
            setIsPlaying(true);
            if (!opts?.silentSwitchToast) {
              showToast(t('music.autoSwitchedSource', { name: hit.source.name }), 'info');
            }
          }
          return true;
        } catch {
          if (playRequestIdRef.current === reqId) {
            setIsPlaying(false);
          }
          return false;
        }
      } finally {
        fallbackInFlightRef.current = false;
        if (playRequestIdRef.current === reqId) {
          setResolvingTrackId(null);
        }
      }
    },
    [showToast, t, updateQueue]
  );

  const playTrack = useCallback(
    (track: MusicTrack, nextQueue?: MusicTrack[]) => {
      // Ensure dynamic search tracks are present in the active library so MiniPlayer & lyrics see them
      if (!tracksRef.current.some((tr) => tr.id === track.id)) {
        const nextTracks = [track, ...tracksRef.current];
        tracksRef.current = nextTracks;
        setTracks(nextTracks);
      }
      let resolvedQueue = queueRef.current;
      if (nextQueue && nextQueue.length > 0) {
        updateQueue(nextQueue);
        resolvedQueue = nextQueue;
      } else if (queueRef.current.length === 0) {
        const fallback = tracksRef.current.length > 0 ? tracksRef.current : [track];
        updateQueue(fallback);
        resolvedQueue = fallback;
      }
      if (isBookPlaying) {
        pauseBook();
      }
      const now = Date.now();
      const nextRecent = recordRecentTrackId(recentTrackIdsRef.current, track.id);
      recentTrackIdsRef.current = nextRecent;
      setRecentTrackIds(nextRecent);
      lastPlayedAtRef.current = now;
      setLastPlayedAt(now);
      pendingRestoreTimeRef.current = null;
      currentTrackIdRef.current = track.id;
      setCurrentTrackId(track.id);
      setCurrentTime(0);
      setDuration(track.durationSec ?? 0);
      persistSessionNow({
        lastTrackId: track.id,
        lastTimeSec: 0,
        lastPlayedAt: now,
        recentTrackIds: nextRecent,
        queueTrackIds: resolvedQueue.map((tr) => tr.id).slice(0, 200),
      });
      const el = audioRef.current;
      if (!el) return;

      const reqId = ++playRequestIdRef.current;
      failedSourcesForPlayRef.current = new Set<string>();
      fallbackAttemptsForPlayRef.current = 0;
      fallbackInFlightRef.current = false;
      hotReResolveAttemptsRef.current = 0;
      hotReResolveInFlightRef.current = false;

      const source = sourcesRef.current.find((s) => s.id === track.sourceId);
      const isDynamicSource = Boolean(
        source && (source.type === 'plugin-js' || source.type === 'api-manifest')
      );
      const isSearchOnlyDynamic = Boolean(
        isDynamicSource && !source?.capabilities?.resolveStream && !track.streamUrl
      );
      const needsResolve = Boolean(
        isDynamicSource &&
          source?.capabilities?.resolveStream &&
          (track.lazyResolve || !track.streamUrl)
      );
      const needsSearchMatch = (!isDynamicSource && !track.streamUrl) || isSearchOnlyDynamic;

      const startAudioPlayback = (streamUrl: string) => {
        if (playRequestIdRef.current !== reqId) return;
        if (el.src !== streamUrl) {
          el.src = streamUrl;
        }
        el.volume = volumeRef.current;
        el.muted = mutedRef.current;
        void el
          .play()
          .then(() => {
            if (playRequestIdRef.current === reqId) setIsPlaying(true);
          })
          .catch((playErr) => {
            if (playRequestIdRef.current !== reqId) return;
            const errName =
              playErr && typeof playErr === 'object' ? (playErr as { name?: string }).name : '';
            if (errName === 'AbortError') return;
            setIsPlaying(false);
            void tryAutoSwitchSource(track, reqId, {
              failedSourceId: track.sourceId,
              silentSwitchToast: true,
            }).then((switched) => {
              if (!switched && playRequestIdRef.current === reqId) {
                showToast(diagnoseMusicSourceError(playErr) || t('music.playError'), 'error');
              }
            });
          });
      };

      // Auto-match synced .lrc lyrics in the background (plugin -> LRCLIB -> cache)
      if (!track.lrcContent && !isLikelyLiveRadioStream(track)) {
        void autoMatchLyrics(track, { silent: true });
      }

      // Metadata-only track (e.g. imported "Title - Artist" playlist entry): match via enabled searchable sources
      if (needsSearchMatch) {
        el.pause();
        setIsPlaying(false);
        void tryAutoSwitchSource(track, reqId, { failedSourceId: track.sourceId }).then(
          (matched) => {
            if (!matched && playRequestIdRef.current === reqId) {
              showToast(t('music.autoFallbackExhausted'), 'error');
            }
          }
        );
        return;
      }

      if (!needsResolve) {
        setResolvingTrackId(null);
        startAudioPlayback(track.streamUrl);
        return;
      }

      el.pause();
      setIsPlaying(false);
      setResolvingTrackId(track.id);
      void resolveDynamicTrackStream(source!, track, audioQualityRef.current, {
        onDowngrade: (_from, to) => {
          if (playRequestIdRef.current === reqId) {
            showToast(t('music.qualityDowngraded', { quality: getQualityLabel(to) }), 'info');
          }
        },
      })
        .then((resolvedUrl) => {
          if (playRequestIdRef.current !== reqId) return;
          setResolvingTrackId(null);
          setTracks((prev) =>
            prev.map((tr) => (tr.id === track.id ? { ...tr, streamUrl: resolvedUrl } : tr))
          );
          updateQueue(
            queueRef.current.map((tr) =>
              tr.id === track.id ? { ...tr, streamUrl: resolvedUrl } : tr
            )
          );
          startAudioPlayback(resolvedUrl);
        })
        .catch((err) => {
          if (playRequestIdRef.current !== reqId) return;
          setResolvingTrackId(null);
          setIsPlaying(false);
          void tryAutoSwitchSource(track, reqId, {
            failedSourceId: source!.id,
            silentSwitchToast: true,
          }).then((switched) => {
            if (!switched && playRequestIdRef.current === reqId) {
              showToast(
                t('music.resolveStreamError', {
                  msg: diagnoseMusicSourceError(err),
                }),
                'error'
              );
            }
          });
        });
    },
    [
      autoMatchLyrics,
      getQualityLabel,
      isBookPlaying,
      pauseBook,
      persistSessionNow,
      showToast,
      t,
      tryAutoSwitchSource,
      updateQueue,
    ]
  );

  const enqueueNext = useCallback(
    (track: MusicTrack) => {
      if (!currentTrackId) {
        playTrack(track, [track]);
        return;
      }
      if (track.id === currentTrackId) return;
      const base = queueRef.current.length > 0 ? queueRef.current : tracksRef.current;
      const nextQueue = insertTrackNextInQueue(base, currentTrackId, track);
      updateQueue(nextQueue);
      persistSessionNow({ queueTrackIds: nextQueue.map((tr) => tr.id).slice(0, 200) });
      showToast(t('music.queuedNext', { title: track.title }), 'info');
    },
    [currentTrackId, persistSessionNow, playTrack, showToast, t, updateQueue]
  );

  const removeFromQueue = useCallback(
    (trackId: string) => {
      if (trackId === currentTrackId) return;
      const nextQueue = queueRef.current.filter((tr) => tr.id !== trackId);
      updateQueue(nextQueue);
      persistSessionNow({ queueTrackIds: nextQueue.map((tr) => tr.id).slice(0, 200) });
    },
    [currentTrackId, persistSessionNow, updateQueue]
  );

  const attachLrcToCurrent = useCallback(
    (lrcContent: string): boolean => {
      if (!currentTrackId || !lrcContent.trim()) return false;
      setTracks((prev) =>
        prev.map((tr) => (tr.id === currentTrackId ? { ...tr, lrcContent } : tr))
      );
      updateQueue(
        queueRef.current.map((tr) => (tr.id === currentTrackId ? { ...tr, lrcContent } : tr))
      );
      showToast(t('music.lrcAttached'), 'success');
      return true;
    },
    [currentTrackId, showToast, t, updateQueue]
  );

  const togglePlayPause = useCallback(
    (fallbackQueue?: MusicTrack[]) => {
      triggerHaptic('medium');
      const el = audioRef.current;
      if (!el) return;
      if (!currentTrack) {
        const list = fallbackQueue && fallbackQueue.length > 0 ? fallbackQueue : tracksRef.current;
        if (list.length > 0) {
          playTrack(list[0], list);
        }
        return;
      }
      if (isPlaying) {
        if (crossfadeEnabledRef.current && !mutedRef.current && el.volume > 0.05) {
          const savedVol = volumeRef.current;
          setIsPlaying(false);
          fadeAudioVolume(el, el.volume, 0, 220, () => {
            el.pause();
            el.volume = savedVol;
            persistSessionNow();
          });
        } else {
          el.pause();
          setIsPlaying(false);
          persistSessionNow();
        }
      } else {
        if (isBookPlaying) {
          pauseBook();
        }
        if (!currentTrack.streamUrl) {
          playTrack(currentTrack);
          return;
        }
        if (!el.src || el.src !== currentTrack.streamUrl) {
          el.src = currentTrack.streamUrl;
        }
        if (pendingRestoreTimeRef.current !== null && el.readyState >= 1) {
          const restoreTo = pendingRestoreTimeRef.current;
          pendingRestoreTimeRef.current = null;
          el.currentTime = restoreTo;
        }
        const now = Date.now();
        lastPlayedAtRef.current = now;
        setLastPlayedAt(now);
        persistSessionNow({ lastPlayedAt: now });
        el.volume = crossfadeEnabledRef.current && !mutedRef.current ? 0.05 : volumeRef.current;
        el.muted = mutedRef.current;
        void el
          .play()
          .then(() => {
            setIsPlaying(true);
            if (crossfadeEnabledRef.current && !mutedRef.current) {
              fadeAudioVolume(el, 0.05, volumeRef.current, 300);
            }
          })
          .catch(() => {
            const reqId = playRequestIdRef.current;
            const resumeSec = Math.max(el.currentTime || 0, currentTimeRef.current || 0);
            void tryHotReResolveCurrentTrack(currentTrack, reqId, resumeSec).then((refreshed) => {
              if (refreshed || playRequestIdRef.current !== reqId) return;
              void tryAutoSwitchSource(currentTrack, reqId, {
                failedSourceId: currentTrack.sourceId,
                resumeSec,
                silentSwitchToast: true,
              }).then((switched) => {
                if (!switched && playRequestIdRef.current === reqId) {
                  showToast(t('music.playError'), 'error');
                }
              });
            });
          });
      }
    },
    [currentTrack, isBookPlaying, isPlaying, pauseBook, persistSessionNow, playTrack, showToast, t]
  );

  const getActiveQueue = useCallback(() => {
    const q = queueRef.current;
    if (q.length > 0 && currentTrackId && q.some((tr) => tr.id === currentTrackId)) {
      return q;
    }
    return tracksRef.current;
  }, [currentTrackId]);

  const playNext = useCallback(() => {
    triggerHaptic('light');
    const list = getActiveQueue();
    if (list.length === 0) return;
    const idx = list.findIndex((tr) => tr.id === currentTrackId);
    const safeIdx = idx >= 0 ? idx : 0;
    const nextIdx = pickNextTrackIndex(safeIdx, list.length, repeatMode);
    if (nextIdx >= 0 && list[nextIdx]) {
      playTrack(list[nextIdx], list);
    }
  }, [currentTrackId, getActiveQueue, playTrack, repeatMode]);

  const playPrev = useCallback(() => {
    triggerHaptic('light');
    const list = getActiveQueue();
    if (list.length === 0) return;
    const idx = list.findIndex((tr) => tr.id === currentTrackId);
    const safeIdx = idx >= 0 ? idx : 0;
    const prevIdx = (safeIdx - 1 + list.length) % list.length;
    if (list[prevIdx]) {
      playTrack(list[prevIdx], list);
    }
  }, [currentTrackId, getActiveQueue, playTrack]);

  const seekTo = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, sec);
      pendingRestoreTimeRef.current = null;
      setCurrentTime(clamped);
      if (audioRef.current) {
        audioRef.current.currentTime = clamped;
      }
      persistSessionNow({ lastTimeSec: clamped });
    },
    [persistSessionNow]
  );

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    if (clamped > 0) setMuted(false);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
      if (clamped > 0) audioRef.current.muted = false;
    }
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => !prev);
  }, []);

  const cycleRepeatMode = useCallback(() => {
    setRepeatMode((prev) => (prev === 'list' ? 'one' : prev === 'one' ? 'shuffle' : 'list'));
  }, []);

  const stopIfSource = useCallback(
    (sourceId: string) => {
      clearPluginRuntimeCache(sourceId);
      const revoked = new Set<string>();
      for (const tr of [...tracks, ...queueRef.current]) {
        if (
          tr.sourceId === sourceId &&
          tr.streamUrl?.startsWith('blob:') &&
          !revoked.has(tr.streamUrl)
        ) {
          revoked.add(tr.streamUrl);
          try {
            URL.revokeObjectURL(tr.streamUrl);
          } catch {
            // ignore revoke errors
          }
        }
      }
      const nextQueue = queueRef.current.filter((tr) => tr.sourceId !== sourceId);
      updateQueue(nextQueue);
      if (currentTrack?.sourceId === sourceId) {
        audioRef.current?.pause();
        setIsPlaying(false);
        currentTrackIdRef.current = null;
        setCurrentTrackId(null);
        setCurrentTime(0);
        setDuration(0);
        setSleepRemainingSec(null);
        pendingRestoreTimeRef.current = null;
        persistSessionNow({
          lastTrackId: null,
          lastTimeSec: 0,
          queueTrackIds: nextQueue.map((tr) => tr.id).slice(0, 200),
        });
      }
    },
    [currentTrack?.sourceId, persistSessionNow, tracks, updateQueue]
  );

  // Keyboard shortcuts when viewing the Music workspace
  // Space = Play/Pause, Arrows = Seek ±5s, Shift+Arrows = Prev/Next, M = Mute, L = Desktop Lyrics
  useEffect(() => {
    if (activeTab !== 'music' || !musicShortcutsEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (
        typeof document !== 'undefined' &&
        document.querySelector('[role="dialog"][aria-modal="true"]:not([data-music-immersive="true"])')
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        if (e.shiftKey) playNext();
        else seekTo(currentTimeRef.current + 5);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        if (e.shiftKey) playPrev();
        else seekTo(Math.max(0, currentTimeRef.current - 5));
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
      } else if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        void toggleDesktopLyrics();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    musicShortcutsEnabled,
    playNext,
    playPrev,
    seekTo,
    toggleDesktopLyrics,
    toggleMute,
    togglePlayPause,
  ]);

  // Wire OS / Bluetooth / car / iOS Lock Screen MediaSession controls when a music track is loaded
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !currentTrack) {
      return;
    }
    if (isBookPlaying && !isPlaying) {
      return;
    }
    const ms = navigator.mediaSession;
    try {
      if (typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title: currentTrack.title,
          artist: currentTrack.artist,
          album: currentTrack.album || currentTrack.sourceName,
          artwork: currentTrack.coverUrl
            ? [{ src: currentTrack.coverUrl, sizes: '512x512', type: 'image/png' }]
            : [{ src: `${import.meta.env.BASE_URL}icons/icon-512.png`, sizes: '512x512', type: 'image/png' }],
        });
      }
      ms.playbackState = isPlaying ? 'playing' : 'paused';
      ms.setActionHandler('play', () => togglePlayPause());
      ms.setActionHandler('pause', () => pauseMusic());
      ms.setActionHandler('seekbackward', () => seekTo(Math.max(0, currentTimeRef.current - 15)));
      ms.setActionHandler('seekforward', () => seekTo(currentTimeRef.current + 15));
      ms.setActionHandler('previoustrack', () => playPrev());
      ms.setActionHandler('nexttrack', () => playNext());
      ms.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
          seekTo(details.seekTime);
        }
      });
    } catch {
      // MediaSession partially unsupported in some environments
    }
  }, [
    currentTrack,
    isBookPlaying,
    isPlaying,
    pauseMusic,
    playNext,
    playPrev,
    seekTo,
    togglePlayPause,
  ]);

  // Listen for actions emitted from the standalone Tauri Desktop Lyrics window
  useEffect(() => {
    if (!isTauriDesktop()) return;
    let unlisten: (() => void) | null = null;
    void listenDesktopMusicActions((action) => {
      if (action === 'toggle-play') togglePlayPause();
      else if (action === 'prev-track') playPrev();
      else if (action === 'next-track') playNext();
      else if (action === 'nudge-early') nudgeLyricsOffset(-0.5);
      else if (action === 'nudge-late') nudgeLyricsOffset(0.5);
      else if (action === 'reset-offset') resetLyricsOffset();
      else if (action === 'show-main') void showDesktopMainWindow();
      else if (action === 'unlock-lyrics') {
        const cur = loadDesktopLyricsPrefs();
        saveDesktopLyricsPrefs({ ...cur, locked: false });
        void setDesktopLyricsClickThrough(false);
        showToast(t('lyrics.unlockedToast'), 'info');
      } else if (action === 'close-lyrics') setDesktopLyricsOpen(false);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [nudgeLyricsOffset, playNext, playPrev, resetLyricsOffset, showToast, t, togglePlayPause]);

  const mediaSessionSecond = Math.floor(currentTime);

  // Keep OS lock-screen scrub bar synced at ~1Hz when a music track is active
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    if (!currentTrack || (isBookPlaying && !isPlaying) || !Number.isFinite(duration) || duration <= 0)
      return;
    const ms = navigator.mediaSession;
    if (typeof ms.setPositionState !== 'function') return;
    try {
      ms.setPositionState({
        duration,
        playbackRate: isPlaying ? 1 : 0,
        position: Math.max(0, Math.min(mediaSessionSecond, duration)),
      });
    } catch {
      // ignore invalid position state
    }
  }, [mediaSessionSecond, currentTrack?.id, duration, isBookPlaying, isPlaying]);

  const value: MusicPlayerContextValue = useMemo(
    () => ({
      sources,
      setSources,
      tracks,
      setTracks,
      queue,
      favoriteIds,
      recentTrackIds,
      lastPlayedAt,
      isFavorite,
      toggleFavorite,
      playlists,
      createPlaylist,
      importPlaylist,
      appendTracksToPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      moveTrackInPlaylist,
      currentTrackId,
      currentTrack,
      resolvingTrackId,
      matchingLyricsTrackId,
      autoMatchLyrics,
      isPlaying,
      volume,
      muted,
      repeatMode,
      immersiveOpen,
      openImmersive,
      closeImmersive,
      desktopLyricsOpen,
      toggleDesktopLyrics,
      closeDesktopLyrics,
      cycleSleepTimer,
      setSleepMinutes,
      sleepAfterCurrentTrack,
      toggleSleepAfterTrack,
      deduplicateTracks,
      playTrack,
      enqueueNext,
      removeFromQueue,
      attachLrcToCurrent,
      lyricsOffsetSec,
      nudgeLyricsOffset,
      resetLyricsOffset,
      eqPreset,
      eqCustomBands,
      setEqPreset,
      setEqBandGain,
      resetEqBands,
      cycleEqPreset,
      audioQuality,
      setAudioQuality: applyAudioQuality,
      cycleAudioQuality,
      togglePlayPause,
      pauseMusic,
      playNext,
      playPrev,
      seekTo,
      setVolume,
      toggleMute,
      cycleRepeatMode,
      stopIfSource,
      musicShortcutsEnabled,
      toggleMusicShortcuts,
      crossfadeEnabled,
      toggleCrossfade,
      restoredTimeSec: initialSession.lastTimeSec,
    }),
    [
      sources,
      tracks,
      queue,
      favoriteIds,
      recentTrackIds,
      lastPlayedAt,
      isFavorite,
      toggleFavorite,
      playlists,
      createPlaylist,
      importPlaylist,
      appendTracksToPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      moveTrackInPlaylist,
      currentTrackId,
      currentTrack,
      resolvingTrackId,
      matchingLyricsTrackId,
      autoMatchLyrics,
      isPlaying,
      volume,
      muted,
      repeatMode,
      eqPreset,
      eqCustomBands,
      setEqPreset,
      setEqBandGain,
      resetEqBands,
      cycleEqPreset,
      audioQuality,
      applyAudioQuality,
      cycleAudioQuality,
      immersiveOpen,
      openImmersive,
      closeImmersive,
      desktopLyricsOpen,
      toggleDesktopLyrics,
      closeDesktopLyrics,
      cycleSleepTimer,
      setSleepMinutes,
      sleepAfterCurrentTrack,
      toggleSleepAfterTrack,
      deduplicateTracks,
      playTrack,
      enqueueNext,
      removeFromQueue,
      attachLrcToCurrent,
      lyricsOffsetSec,
      nudgeLyricsOffset,
      resetLyricsOffset,
      togglePlayPause,
      pauseMusic,
      playNext,
      playPrev,
      seekTo,
      setVolume,
      toggleMute,
      cycleRepeatMode,
      stopIfSource,
      musicShortcutsEnabled,
      toggleMusicShortcuts,
      crossfadeEnabled,
      toggleCrossfade,
      initialSession.lastTimeSec,
    ]
  );

  const progressValue: MusicProgressValue = useMemo(
    () => ({
      currentTime,
      duration,
      sleepRemainingSec,
    }),
    [currentTime, duration, sleepRemainingSec]
  );

  return (
    <MusicPlayerContext.Provider value={value}>
      <MusicProgressContext.Provider value={progressValue}>
        {/* Persistent global music audio engine — stays mounted across tab switches */}
        <audio
          ref={audioRef}
          onTimeUpdate={(e) => {
            const nextSec = e.currentTarget.currentTime;
            setCurrentTime(nextSec);
            if (Math.abs(nextSec - lastPersistedTimeRef.current) >= 5) {
              persistSessionNow({ lastTimeSec: nextSec });
            }
          }}
          onLoadedMetadata={(e) => {
            const audioEl = e.currentTarget;
            if (Number.isFinite(audioEl.duration)) {
              setDuration(audioEl.duration);
            }
            if (pendingRestoreTimeRef.current !== null) {
              const targetSec = Math.min(
                pendingRestoreTimeRef.current,
                Number.isFinite(audioEl.duration) && audioEl.duration > 1
                  ? audioEl.duration - 1
                  : pendingRestoreTimeRef.current
              );
              pendingRestoreTimeRef.current = null;
              if (targetSec > 0) {
                audioEl.currentTime = targetSec;
                setCurrentTime(targetSec);
              }
            }
          }}
          onEnded={() => {
            if (sleepAfterCurrentTrackRef.current) {
              setSleepAfterCurrentTrack(false);
              setIsPlaying(false);
              showToast(t('music.sleepAfterTrackDone'), 'info');
              return;
            }
            if (repeatMode === 'one' && audioRef.current) {
              audioRef.current.currentTime = 0;
              void audioRef.current.play().catch(() => {
                setIsPlaying(false);
              });
            } else {
              playNext();
            }
          }}
          onError={(e) => {
            setIsPlaying(false);
            const activeId = currentTrackIdRef.current;
            const srcAttr = e.currentTarget.getAttribute('src');
            if (!activeId || !srcAttr) return;
            const activeTrack = tracksRef.current.find((tr) => tr.id === activeId);
            const reqId = playRequestIdRef.current;
            if (activeTrack && !srcAttr.startsWith('blob:')) {
              const resumeSec = Math.max(
                e.currentTarget.currentTime || 0,
                currentTimeRef.current || 0
              );
              void tryHotReResolveCurrentTrack(activeTrack, reqId, resumeSec).then((refreshed) => {
                if (refreshed || playRequestIdRef.current !== reqId) return;
                void tryAutoSwitchSource(activeTrack, reqId, {
                  failedSourceId: activeTrack.sourceId,
                  resumeSec,
                  silentSwitchToast: true,
                }).then((switched) => {
                  if (!switched && playRequestIdRef.current === reqId) {
                    showToast(t('music.streamLoadError'), 'warning');
                  }
                });
              });
              return;
            }
            showToast(t('music.streamLoadError'), 'warning');
          }}
        />
        {children}
      </MusicProgressContext.Provider>
    </MusicPlayerContext.Provider>
  );
};

export function useMusicPlayer(): MusicPlayerContextValue {
  const ctx = useContext(MusicPlayerContext);
  if (!ctx) throw new Error('useMusicPlayer must be used within MusicPlayerProvider');
  return ctx;
}
