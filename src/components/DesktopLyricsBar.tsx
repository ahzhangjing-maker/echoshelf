import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ALargeSmall,
  Copy,
  ExternalLink,
  GripHorizontal,
  Languages,
  Lock,
  Minus,
  Music2,
  Palette,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  Unlock,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useMusicPlayer } from '../context/MusicPlayerContext';
import { useMusicProgress } from '../context/MusicProgressContext';
import { translate } from '../i18n';
import {
  cycleDesktopLyricsColorTheme,
  cycleDesktopLyricsFontSize,
  DESKTOP_LYRICS_COLOR_VALUES,
  getEffectiveDesktopLyricsFontSizePx,
  loadDesktopLyricsPrefs,
  nudgeDesktopLyricsFontSizePx,
  resolveLyricsDisplayFromLines,
  saveDesktopLyricsPrefs,
  subscribeDesktopLyricsPrefs,
} from '../music/desktopLyrics';
import { parseLrc } from '../music/musicSources';
import {
  type DesktopLyricsSyncState,
  emitDesktopLyricsState,
  emitDesktopMusicAction,
  listenDesktopLyricsState,
  listenDesktopLyricsStateRequests,
  requestDesktopLyricsInitialState,
  setDesktopLyricsClickThrough,
  showDesktopMainWindow,
  toggleDesktopLyricsWindow,
} from '../utils/desktopBridge';
import { isTauriDesktop } from '../utils/nativeFetch';

function isUnlockLyricsHotkey(e: KeyboardEvent): boolean {
  return e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'l';
}

/**
 * Isolated Tauri Desktop Lyrics sync bridge.
 * Reads `useMusicProgress()` inside a leaf component so AppShell never re-renders on timeupdate.
 * Emits IPC state only when the displayed lyric line, track, play state, offset, or theme changes.
 */
export const DesktopLyricsSyncBridge: React.FC = () => {
  const { settings, resolvedLocale, showToast, t } = useEchoShelf();
  const { currentTrack, isPlaying, lyricsOffsetSec } = useMusicPlayer();
  const { currentTime } = useMusicProgress();

  const parsedLines = useMemo(
    () => (currentTrack?.lrcContent ? parseLrc(currentTrack.lrcContent) : []),
    [currentTrack?.lrcContent]
  );

  const display = useMemo(
    () =>
      resolveLyricsDisplayFromLines(
        parsedLines,
        currentTime,
        lyricsOffsetSec,
        currentTrack?.title ?? ''
      ),
    [parsedLines, currentTime, lyricsOffsetSec, currentTrack?.title]
  );

  const resolvedTheme: 'paper' | 'sepia' | 'vinyl' =
    settings.theme === 'system'
      ? typeof window !== 'undefined' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'vinyl'
        : 'paper'
      : settings.theme;

  const computedAccent =
    typeof document !== 'undefined'
      ? getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || undefined
      : undefined;

  const payload: DesktopLyricsSyncState = useMemo(
    () => ({
      trackId: currentTrack?.id ?? null,
      title: currentTrack?.title ?? `EchoShelf · ${t('lyrics.desktopTitle')}`,
      artist: currentTrack?.artist ?? '',
      currentLine: display.currentLine,
      translationLine: display.translationLine ?? '',
      nextLine: display.nextLine,
      hasLyrics: display.hasLyrics,
      isPlaying,
      theme: resolvedTheme,
      accentHex: computedAccent,
      lyricsOffsetSec,
      locale: resolvedLocale,
    }),
    [
      currentTrack?.id,
      currentTrack?.title,
      currentTrack?.artist,
      display.currentLine,
      display.translationLine,
      display.nextLine,
      display.hasLyrics,
      isPlaying,
      resolvedTheme,
      computedAccent,
      lyricsOffsetSec,
      resolvedLocale,
      t,
    ]
  );

  const payloadRef = useRef(payload);
  payloadRef.current = payload;
  const lastSigRef = useRef('');

  useEffect(() => {
    if (!isTauriDesktop()) return;
    const sig = JSON.stringify(payload);
    if (sig === lastSigRef.current) return;
    lastSigRef.current = sig;
    void emitDesktopLyricsState(payload);
  }, [payload]);

  const [locked, setLocked] = useState(() => loadDesktopLyricsPrefs().locked);
  useEffect(() => subscribeDesktopLyricsPrefs((next) => setLocked(next.locked)), []);

  useEffect(() => {
    if (!isTauriDesktop()) return;
    void setDesktopLyricsClickThrough(locked);
  }, [locked]);

  // Global Alt+Shift+L hotkey in main window to lock/unlock desktop lyrics click-through
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isUnlockLyricsHotkey(e)) return;
      e.preventDefault();
      const cur = loadDesktopLyricsPrefs();
      const nextLocked = !cur.locked;
      saveDesktopLyricsPrefs({ ...cur, locked: nextLocked });
      if (isTauriDesktop()) {
        void setDesktopLyricsClickThrough(nextLocked);
      }
      showToast(t(nextLocked ? 'lyrics.lockedToast' : 'lyrics.unlockedToast'), 'info');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showToast, t]);

  useEffect(() => {
    if (!isTauriDesktop()) return;
    let active = true;
    let unlisten: (() => void) | null = null;
    void listenDesktopLyricsStateRequests(() => {
      if (active) {
        void emitDesktopLyricsState(payloadRef.current);
        void setDesktopLyricsClickThrough(loadDesktopLyricsPrefs().locked);
      }
    }).then((fn) => {
      if (!active) {
        fn();
        return;
      }
      unlisten = fn;
    });
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  return null;
};

/**
 * In-app draggable floating lyrics bar for Web / PWA (and optional fallback).
 * Isolates `useMusicProgress()` inside itself so AppShell / MiniPlayer never re-render on ticks.
 */
export const WebFloatingLyricsBar: React.FC = () => {
  const { t, showToast } = useEchoShelf();
  const {
    currentTrack,
    isPlaying,
    lyricsOffsetSec,
    nudgeLyricsOffset,
    resetLyricsOffset,
    togglePlayPause,
    playPrev,
    playNext,
    openImmersive,
    closeDesktopLyrics,
  } = useMusicPlayer();
  const { currentTime } = useMusicProgress();

  const [prefs, setPrefs] = useState(() => loadDesktopLyricsPrefs());
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const draggingRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );
  const barRef = useRef<HTMLDivElement | null>(null);

  const updatePrefs = useCallback((patch: Partial<typeof prefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveDesktopLyricsPrefs(next);
      return next;
    });
  }, []);

  useEffect(() => subscribeDesktopLyricsPrefs(setPrefs), []);

  const parsedLines = useMemo(
    () => (currentTrack?.lrcContent ? parseLrc(currentTrack.lrcContent) : []),
    [currentTrack?.lrcContent]
  );

  const display = useMemo(
    () =>
      resolveLyricsDisplayFromLines(
        parsedLines,
        currentTime,
        lyricsOffsetSec,
        currentTrack?.title ?? ''
      ),
    [parsedLines, currentTime, lyricsOffsetSec, currentTrack?.title]
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefs.locked) return;
    if ((e.target as HTMLElement).closest('button')) return;
    const rect = barRef.current?.getBoundingClientRect();
    if (!rect) return;
    draggingRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = draggingRef.current;
    if (!d) return;
    const width = barRef.current?.offsetWidth ?? 480;
    const height = barRef.current?.offsetHeight ?? 96;
    const nextX = Math.max(8, Math.min(window.innerWidth - width - 8, d.origX + (e.clientX - d.startX)));
    const nextY = Math.max(8, Math.min(window.innerHeight - height - 8, d.origY + (e.clientY - d.startY)));
    setPos({ x: nextX, y: nextY });
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  if (!currentTrack) return null;

  const mainFontPx = getEffectiveDesktopLyricsFontSizePx(prefs);
  const subFontPx = Math.max(11, Math.round(mainFontPx * 0.68));
  const colorTheme = prefs.colorTheme ?? 'accent';
  const mainLyricColor = DESKTOP_LYRICS_COLOR_VALUES[colorTheme];
  const showTranslation = prefs.showTranslation !== false;

  return (
    <div
      ref={barRef}
      role="region"
      aria-label={t('lyrics.desktopTitle')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      className={`group fixed z-40 w-[min(92vw,600px)] rounded-2xl border backdrop-blur-xl px-4 py-2.5 select-none transition-shadow ${
        prefs.locked ? 'pointer-events-none' : 'cursor-grab active:cursor-grabbing'
      }`}
      style={{
        ...(pos
          ? { left: pos.x, top: pos.y }
          : { left: '50%', bottom: '92px', transform: 'translateX(-50%)' }),
        backgroundColor: 'color-mix(in srgb, var(--bg-surface) 90%, transparent)',
        borderColor: 'color-mix(in srgb, var(--accent) 32%, var(--border-subtle))',
        boxShadow: '0 14px 36px rgba(0,0,0,0.18)',
      }}
    >
      {/* Top slim bar: song info + controls */}
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-1.5 min-w-0 text-[11px]" style={{ color: 'var(--text-muted)' }}>
          {prefs.locked ? (
            <button
              type="button"
              onClick={() => updatePrefs({ locked: false })}
              title={t('lyrics.unlock')}
              aria-label={t('lyrics.unlock')}
              className="pointer-events-auto p-0.5 -ml-0.5 rounded hover:bg-[var(--bg-elevated)] cursor-pointer transition-opacity opacity-75 hover:opacity-100"
              style={{ color: 'var(--brand-coral)' }}
            >
              <Lock className="w-3 h-3 shrink-0" />
            </button>
          ) : (
            <GripHorizontal className="w-3.5 h-3.5 shrink-0 opacity-60" />
          )}
          <Music2 className="w-3 h-3 shrink-0" style={{ color: 'var(--brand-coral)' }} />
          <span className="truncate font-medium" style={{ color: 'var(--text-secondary)' }}>
            {currentTrack.title}
          </span>
          {currentTrack.artist && (
            <span className="truncate opacity-70 hidden sm:inline">· {currentTrack.artist}</span>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
          {display.hasLyrics && (
            <div
              className="hidden sm:inline-flex items-center gap-0.5 px-1 rounded-lg text-[10px] font-tabular mr-1"
              style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
            >
              <button
                type="button"
                onClick={() => nudgeLyricsOffset(-0.5)}
                title={t('music.lyricsOffsetEarly')}
                aria-label={t('music.lyricsOffsetEarly')}
                className="px-1 py-0.5 rounded hover:text-[var(--accent-text)] cursor-pointer"
              >
                -0.5s
              </button>
              <button
                type="button"
                onClick={resetLyricsOffset}
                title={t('music.lyricsOffsetReset')}
                aria-label={t('music.lyricsOffsetReset')}
                className="px-1 py-0.5 font-semibold cursor-pointer"
                style={{
                  color: lyricsOffsetSec !== 0 ? 'var(--brand-coral)' : 'var(--text-muted)',
                }}
              >
                {lyricsOffsetSec > 0 ? `+${lyricsOffsetSec.toFixed(1)}s` : `${lyricsOffsetSec.toFixed(1)}s`}
              </button>
              <button
                type="button"
                onClick={() => nudgeLyricsOffset(0.5)}
                title={t('music.lyricsOffsetLate')}
                aria-label={t('music.lyricsOffsetLate')}
                className="px-1 py-0.5 rounded hover:text-[var(--accent-text)] cursor-pointer"
              >
                +0.5s
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={playPrev}
            title={t('music.prevTrack')}
            aria-label={t('music.prevTrack')}
            className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => togglePlayPause()}
            title={isPlaying ? t('mini.pause') : t('mini.play')}
            aria-label={isPlaying ? t('mini.pause') : t('mini.play')}
            className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--accent-text)' }}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
          </button>
          <button
            type="button"
            onClick={playNext}
            title={t('music.nextTrack')}
            aria-label={t('music.nextTrack')}
            className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>

          {display.hasLyrics && display.currentLine && (
            <button
              type="button"
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                  void navigator.clipboard
                    .writeText(display.currentLine)
                    .then(() => {
                      showToast(t('lyrics.copiedCurrent'), 'success');
                    })
                    .catch(() => {
                      // ignore clipboard permission errors
                    });
                }
              }}
              title={t('lyrics.copyCurrent')}
              aria-label={t('lyrics.copyCurrent')}
              className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => updatePrefs(nudgeDesktopLyricsFontSizePx(prefs, -2))}
            title={t('lyrics.fontSmaller')}
            aria-label={t('lyrics.fontSmaller')}
            className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Minus className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() =>
              updatePrefs({
                fontSize: cycleDesktopLyricsFontSize(prefs.fontSize),
                fontSizePx: undefined,
              })
            }
            title={t('lyrics.fontSize')}
            aria-label={t('lyrics.fontSize')}
            className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ALargeSmall className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => updatePrefs(nudgeDesktopLyricsFontSizePx(prefs, 2))}
            title={t('lyrics.fontLarger')}
            aria-label={t('lyrics.fontLarger')}
            className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Plus className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() => updatePrefs({ colorTheme: cycleDesktopLyricsColorTheme(colorTheme) })}
            title={t('lyrics.colorTheme')}
            aria-label={t('lyrics.colorTheme')}
            className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: mainLyricColor }}
          >
            <Palette className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => updatePrefs({ showTranslation: !showTranslation })}
            title={t('lyrics.toggleTranslation')}
            aria-label={t('lyrics.toggleTranslation')}
            aria-pressed={showTranslation}
            className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: showTranslation ? 'var(--accent-text)' : 'var(--text-muted)' }}
          >
            <Languages className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              const nextLocked = !prefs.locked;
              updatePrefs({ locked: nextLocked });
              showToast(t(nextLocked ? 'lyrics.lockedToast' : 'lyrics.unlockedToast'), 'info');
            }}
            title={prefs.locked ? t('lyrics.unlock') : t('lyrics.lockShortcutHint')}
            aria-label={prefs.locked ? t('lyrics.unlock') : t('lyrics.lock')}
            aria-pressed={prefs.locked}
            className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: prefs.locked ? 'var(--brand-coral)' : 'var(--text-secondary)' }}
          >
            {prefs.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={openImmersive}
            title={t('music.immersiveOpen')}
            aria-label={t('music.immersiveOpen')}
            className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void closeDesktopLyrics()}
            title={t('lyrics.close')}
            aria-label={t('lyrics.close')}
            className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Synced lyric lines */}
      <div className="text-center px-2 py-0.5 space-y-0.5">
        <div
          className="font-bold tracking-tight leading-snug truncate transition-all duration-200"
          style={{ color: mainLyricColor, fontSize: `${mainFontPx}px` }}
        >
          {display.hasLyrics ? display.currentLine : currentTrack.title}
        </div>
        {display.hasLyrics && showTranslation && display.translationLine ? (
          <div
            className="truncate transition-opacity duration-200"
            style={{ color: 'var(--text-secondary)', fontSize: `${subFontPx}px` }}
          >
            {display.translationLine}
          </div>
        ) : prefs.showNextLine ? (
          <div
            className="truncate transition-opacity duration-200"
            style={{ color: 'var(--text-muted)', fontSize: `${subFontPx}px` }}
          >
            {display.hasLyrics
              ? display.nextLine || `${currentTrack.title} · ${currentTrack.artist}`
              : t('lyrics.noLrcHint')}
          </div>
        ) : null}
      </div>
    </div>
  );
};

/**
 * Standalone Tauri always-on-top frameless Desktop Lyrics window (`index.html?mode=desktop-lyrics`).
 */
export const DesktopLyricsWindowApp: React.FC = () => {
  const [state, setState] = useState<DesktopLyricsSyncState>(() => {
    const initialLocale: 'zh' | 'en' =
      typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('en')
        ? 'en'
        : 'zh';
    return {
      trackId: null,
      title: `EchoShelf · ${translate(initialLocale, 'lyrics.desktopTitle')}`,
      artist: '',
      currentLine: translate(initialLocale, 'lyrics.waiting'),
      nextLine: '',
      hasLyrics: false,
      isPlaying: false,
      theme: 'vinyl',
      lyricsOffsetSec: 0,
      locale: initialLocale,
    };
  });
  const [prefs, setPrefs] = useState(() => loadDesktopLyricsPrefs());

  const updatePrefs = useCallback((patch: Partial<typeof prefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveDesktopLyricsPrefs(next);
      return next;
    });
  }, []);

  useEffect(() => subscribeDesktopLyricsPrefs(setPrefs), []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme);
    if (state.accentHex) {
      document.documentElement.style.setProperty('--accent', state.accentHex);
    }
  }, [state.theme, state.accentHex]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    void listenDesktopLyricsState((next) => {
      setState(next);
    }).then((fn) => {
      if (disposed) {
        fn();
        return;
      }
      unlisten = fn;
      void requestDesktopLyricsInitialState();
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const locale = state.locale ?? 'zh';
  const mainFontPx = getEffectiveDesktopLyricsFontSizePx(prefs);
  const subFontPx = Math.max(11, Math.round(mainFontPx * 0.68));
  const colorTheme = prefs.colorTheme ?? 'accent';
  const mainLyricColor = DESKTOP_LYRICS_COLOR_VALUES[colorTheme];
  const showTranslation = prefs.showTranslation !== false;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isUnlockLyricsHotkey(e)) return;
      e.preventDefault();
      updatePrefs({ locked: !prefs.locked });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [prefs.locked, updatePrefs]);

  return (
    <div
      className="group h-screen w-screen flex flex-col justify-between px-4 py-2 select-none overflow-hidden border"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'color-mix(in srgb, var(--accent) 30%, var(--border-subtle))',
        color: 'var(--text-primary)',
      }}
    >
      {/* Draggable header strip */}
      <div
        data-tauri-drag-region={!prefs.locked ? true : undefined}
        className="flex items-center justify-between gap-2"
      >
        <div
          data-tauri-drag-region={!prefs.locked ? true : undefined}
          className="flex items-center gap-1.5 min-w-0 flex-1 text-[11px]"
          style={{ color: 'var(--text-muted)' }}
        >
          {prefs.locked && (
            <Lock
              className="w-3 h-3 shrink-0"
              style={{ color: 'var(--brand-coral)' }}
              aria-label={translate(locale, 'lyrics.lock')}
            />
          )}
          <Music2 className="w-3 h-3 shrink-0" style={{ color: 'var(--brand-coral)' }} />
          <span className="truncate font-medium" style={{ color: 'var(--text-secondary)' }}>
            {state.title}
          </span>
          {state.artist && <span className="truncate opacity-70">· {state.artist}</span>}
        </div>

        <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
          {state.hasLyrics && (
            <div
              className="inline-flex items-center gap-0.5 px-1 rounded text-[10px] font-tabular mr-1"
              style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
            >
              <button
                type="button"
                onClick={() => void emitDesktopMusicAction('nudge-early')}
                title={translate(locale, 'music.lyricsOffsetEarly')}
                aria-label={translate(locale, 'music.lyricsOffsetEarly')}
                className="px-1 py-0.5 hover:text-[var(--accent-text)] cursor-pointer"
              >
                -0.5s
              </button>
              <button
                type="button"
                onClick={() => void emitDesktopMusicAction('reset-offset')}
                title={translate(locale, 'music.lyricsOffsetReset')}
                aria-label={translate(locale, 'music.lyricsOffsetReset')}
                className="px-1 py-0.5 font-semibold cursor-pointer"
                style={{
                  color: state.lyricsOffsetSec !== 0 ? 'var(--brand-coral)' : 'var(--text-muted)',
                }}
              >
                {state.lyricsOffsetSec > 0
                  ? `+${state.lyricsOffsetSec.toFixed(1)}s`
                  : `${state.lyricsOffsetSec.toFixed(1)}s`}
              </button>
              <button
                type="button"
                onClick={() => void emitDesktopMusicAction('nudge-late')}
                title={translate(locale, 'music.lyricsOffsetLate')}
                aria-label={translate(locale, 'music.lyricsOffsetLate')}
                className="px-1 py-0.5 hover:text-[var(--accent-text)] cursor-pointer"
              >
                +0.5s
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => void emitDesktopMusicAction('prev-track')}
            title={translate(locale, 'music.prevTrack')}
            aria-label={translate(locale, 'music.prevTrack')}
            className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void emitDesktopMusicAction('toggle-play')}
            title={translate(locale, state.isPlaying ? 'mini.pause' : 'mini.play')}
            aria-label={translate(locale, state.isPlaying ? 'mini.pause' : 'mini.play')}
            className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--accent-text)' }}
          >
            {state.isPlaying ? (
              <Pause className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void emitDesktopMusicAction('next-track')}
            title={translate(locale, 'music.nextTrack')}
            aria-label={translate(locale, 'music.nextTrack')}
            className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => updatePrefs(nudgeDesktopLyricsFontSizePx(prefs, -2))}
            title={translate(locale, 'lyrics.fontSmaller')}
            aria-label={translate(locale, 'lyrics.fontSmaller')}
            className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Minus className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() =>
              updatePrefs({
                fontSize: cycleDesktopLyricsFontSize(prefs.fontSize),
                fontSizePx: undefined,
              })
            }
            title={translate(locale, 'lyrics.fontSize')}
            aria-label={translate(locale, 'lyrics.fontSize')}
            className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ALargeSmall className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => updatePrefs(nudgeDesktopLyricsFontSizePx(prefs, 2))}
            title={translate(locale, 'lyrics.fontLarger')}
            aria-label={translate(locale, 'lyrics.fontLarger')}
            className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Plus className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => updatePrefs({ colorTheme: cycleDesktopLyricsColorTheme(colorTheme) })}
            title={translate(locale, 'lyrics.colorTheme')}
            aria-label={translate(locale, 'lyrics.colorTheme')}
            className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: mainLyricColor }}
          >
            <Palette className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => updatePrefs({ showTranslation: !showTranslation })}
            title={translate(locale, 'lyrics.toggleTranslation')}
            aria-label={translate(locale, 'lyrics.toggleTranslation')}
            aria-pressed={showTranslation}
            className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: showTranslation ? 'var(--accent-text)' : 'var(--text-muted)' }}
          >
            <Languages className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => updatePrefs({ locked: !prefs.locked })}
            title={translate(locale, prefs.locked ? 'lyrics.unlock' : 'lyrics.lockShortcutHint')}
            aria-label={translate(locale, prefs.locked ? 'lyrics.unlock' : 'lyrics.lock')}
            aria-pressed={prefs.locked}
            className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: prefs.locked ? 'var(--brand-coral)' : 'var(--text-secondary)' }}
          >
            {prefs.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => void showDesktopMainWindow()}
            title={translate(locale, 'lyrics.openMainWindow')}
            aria-label={translate(locale, 'lyrics.openMainWindow')}
            className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              void emitDesktopMusicAction('close-lyrics');
              void toggleDesktopLyricsWindow(false);
            }}
            title={translate(locale, 'lyrics.close')}
            aria-label={translate(locale, 'lyrics.close')}
            className="p-1 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main synced lyric display */}
      <div
        data-tauri-drag-region={!prefs.locked ? true : undefined}
        className="flex-1 flex flex-col items-center justify-center text-center px-2"
      >
        <div
          className="font-bold tracking-tight leading-snug truncate max-w-full"
          style={{ color: mainLyricColor, fontSize: `${mainFontPx}px` }}
        >
          {state.hasLyrics
            ? state.currentLine
            : state.trackId
              ? state.title
              : translate(locale, 'lyrics.waiting')}
        </div>
        {state.hasLyrics && showTranslation && state.translationLine ? (
          <div
            className="truncate max-w-full mt-0.5"
            style={{ color: 'var(--text-secondary)', fontSize: `${subFontPx}px` }}
          >
            {state.translationLine}
          </div>
        ) : prefs.showNextLine ? (
          <div
            className="truncate max-w-full mt-0.5"
            style={{ color: 'var(--text-muted)', fontSize: `${subFontPx}px` }}
          >
            {state.hasLyrics
              ? state.nextLine || (state.artist ? `${state.title} · ${state.artist}` : '')
              : state.trackId
                ? translate(locale, 'lyrics.noLrcHint')
                : ''}
          </div>
        ) : null}
      </div>
    </div>
  );
};
