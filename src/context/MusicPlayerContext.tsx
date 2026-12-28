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
import {
  loadSavedMusicSources,
  loadSavedMusicTracks,
  pickNextTrackIndex,
  saveMusicSources,
  saveMusicTracks,
} from '../music/musicSources';
import type { MusicRepeatMode, MusicSourceConfig, MusicTrack } from '../types/music';

const FAVORITES_STORAGE_KEY = 'echoshelf_music_favorites_v1';

function loadSavedFavoriteIds(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function saveFavoriteIds(ids: string[]): void {
  try {
    localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

export interface MusicPlayerContextValue {
  sources: MusicSourceConfig[];
  setSources: React.Dispatch<React.SetStateAction<MusicSourceConfig[]>>;
  tracks: MusicTrack[];
  setTracks: React.Dispatch<React.SetStateAction<MusicTrack[]>>;
  favoriteIds: string[];
  isFavorite: (trackId: string) => boolean;
  toggleFavorite: (trackId: string) => void;
  currentTrackId: string | null;
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  repeatMode: MusicRepeatMode;
  playTrack: (track: MusicTrack, queue?: MusicTrack[]) => void;
  togglePlayPause: (fallbackQueue?: MusicTrack[]) => void;
  pauseMusic: () => void;
  playNext: () => void;
  playPrev: () => void;
  seekTo: (sec: number) => void;
  setVolume: (vol: number) => void;
  cycleRepeatMode: () => void;
  stopIfSource: (sourceId: string) => void;
}

const MusicPlayerContext = createContext<MusicPlayerContextValue | null>(null);

export const MusicPlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isPlaying: isBookPlaying, pause: pauseBook, t, showToast } = useEchoShelf();

  const [sources, setSources] = useState<MusicSourceConfig[]>(() => loadSavedMusicSources());
  const [tracks, setTracks] = useState<MusicTrack[]>(() => loadSavedMusicTracks());
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadSavedFavoriteIds());

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const queueRef = useRef<MusicTrack[]>([]);
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.9);
  const [repeatMode, setRepeatMode] = useState<MusicRepeatMode>('list');

  useEffect(() => {
    saveMusicSources(sources);
  }, [sources]);

  useEffect(() => {
    saveMusicTracks(tracks);
  }, [tracks]);

  useEffect(() => {
    saveFavoriteIds(favoriteIds);
  }, [favoriteIds]);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const isFavorite = useCallback((trackId: string) => favoriteSet.has(trackId), [favoriteSet]);

  const toggleFavorite = useCallback((trackId: string) => {
    setFavoriteIds((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [trackId, ...prev]
    );
  }, []);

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

  const pauseMusic = useCallback(() => {
    audioRef.current?.pause();
    setIsPlaying(false);
  }, []);

  const playTrack = useCallback(
    (track: MusicTrack, queue?: MusicTrack[]) => {
      if (queue && queue.length > 0) {
        queueRef.current = queue;
      } else if (queueRef.current.length === 0) {
        queueRef.current = tracks;
      }
      if (isBookPlaying) {
        pauseBook();
      }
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
          showToast(t('music.playError'), 'error');
        });
    },
    [isBookPlaying, pauseBook, showToast, t, tracks, volume]
  );

  const togglePlayPause = useCallback(
    (fallbackQueue?: MusicTrack[]) => {
      const el = audioRef.current;
      if (!el) return;
      if (!currentTrack) {
        const list = fallbackQueue && fallbackQueue.length > 0 ? fallbackQueue : tracks;
        if (list.length > 0) {
          playTrack(list[0], list);
        }
        return;
      }
      if (isPlaying) {
        el.pause();
        setIsPlaying(false);
      } else {
        if (isBookPlaying) {
          pauseBook();
        }
        void el
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => showToast(t('music.playError'), 'error'));
      }
    },
    [currentTrack, isBookPlaying, isPlaying, pauseBook, playTrack, showToast, t, tracks]
  );

  const getActiveQueue = useCallback(() => {
    const q = queueRef.current;
    if (q.length > 0 && currentTrackId && q.some((tr) => tr.id === currentTrackId)) {
      return q;
    }
    return tracks;
  }, [currentTrackId, tracks]);

  const playNext = useCallback(() => {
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
    const list = getActiveQueue();
    if (list.length === 0) return;
    const idx = list.findIndex((tr) => tr.id === currentTrackId);
    const safeIdx = idx >= 0 ? idx : 0;
    const prevIdx = (safeIdx - 1 + list.length) % list.length;
    if (list[prevIdx]) {
      playTrack(list[prevIdx], list);
    }
  }, [currentTrackId, getActiveQueue, playTrack]);

  const seekTo = useCallback((sec: number) => {
    const clamped = Math.max(0, sec);
    setCurrentTime(clamped);
    if (audioRef.current) {
      audioRef.current.currentTime = clamped;
    }
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
  }, []);

  const cycleRepeatMode = useCallback(() => {
    setRepeatMode((prev) => (prev === 'list' ? 'one' : prev === 'one' ? 'shuffle' : 'list'));
  }, []);

  const stopIfSource = useCallback(
    (sourceId: string) => {
      queueRef.current = queueRef.current.filter((tr) => tr.sourceId !== sourceId);
      if (currentTrack?.sourceId === sourceId) {
        audioRef.current?.pause();
        setIsPlaying(false);
        setCurrentTrackId(null);
        setCurrentTime(0);
        setDuration(0);
      }
    },
    [currentTrack?.sourceId]
  );

  // Wire OS / Bluetooth / car MediaSession controls when music is actively playing
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !currentTrack) {
      return;
    }
    if (!isPlaying) return;
    const ms = navigator.mediaSession;
    try {
      if (typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title: currentTrack.title,
          artist: currentTrack.artist,
          album: currentTrack.album || currentTrack.sourceName,
          artwork: currentTrack.coverUrl
            ? [{ src: currentTrack.coverUrl, sizes: '512x512', type: 'image/png' }]
            : undefined,
        });
      }
      ms.playbackState = 'playing';
      ms.setActionHandler('play', () => togglePlayPause());
      ms.setActionHandler('pause', () => pauseMusic());
      ms.setActionHandler('previoustrack', () => playPrev());
      ms.setActionHandler('nexttrack', () => playNext());
      ms.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          seekTo(details.seekTime);
        }
      });
    } catch {
      // MediaSession partially unsupported in some environments
    }
  }, [currentTrack, isPlaying, pauseMusic, playNext, playPrev, seekTo, togglePlayPause]);

  const value: MusicPlayerContextValue = useMemo(
    () => ({
      sources,
      setSources,
      tracks,
      setTracks,
      favoriteIds,
      isFavorite,
      toggleFavorite,
      currentTrackId,
      currentTrack,
      isPlaying,
      currentTime,
      duration,
      volume,
      repeatMode,
      playTrack,
      togglePlayPause,
      pauseMusic,
      playNext,
      playPrev,
      seekTo,
      setVolume,
      cycleRepeatMode,
      stopIfSource,
    }),
    [
      sources,
      tracks,
      favoriteIds,
      isFavorite,
      toggleFavorite,
      currentTrackId,
      currentTrack,
      isPlaying,
      currentTime,
      duration,
      volume,
      repeatMode,
      playTrack,
      togglePlayPause,
      pauseMusic,
      playNext,
      playPrev,
      seekTo,
      setVolume,
      cycleRepeatMode,
      stopIfSource,
    ]
  );

  return (
    <MusicPlayerContext.Provider value={value}>
      {/* Persistent global music audio engine — stays mounted across tab switches */}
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
      {children}
    </MusicPlayerContext.Provider>
  );
};

export function useMusicPlayer(): MusicPlayerContextValue {
  const ctx = useContext(MusicPlayerContext);
  if (!ctx) throw new Error('useMusicPlayer must be used within MusicPlayerProvider');
  return ctx;
}
