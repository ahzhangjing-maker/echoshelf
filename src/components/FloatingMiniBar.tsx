import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import {
  GripVertical,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import {
  emitDesktopTrayAction,
  listenMiniBarState,
  type MiniBarSyncState,
  requestMiniBarInitialState,
  showDesktopMainWindow,
  toggleDesktopMiniBar,
} from '../utils/desktopBridge';
import { useEchoShelf } from '../context/EchoShelfContext';
import { usePlaybackSentenceIndex } from '../context/PlaybackProgressContext';
import { resolveLocale, translate, type I18nKey } from '../i18n';

/**
 * Standalone Always-On-Top Desktop Floating Mini-Bar Window (loaded when ?mode=mini-bar).
 * Syncs live title, current TTS sentence / chapter subtitle, theme, and transport controls with the main window via Tauri events.
 */
export const DesktopMiniBarWindowApp: React.FC = () => {
  const initialLocale = resolveLocale();
  const [state, setState] = useState<MiniBarSyncState>({
    title: translate(initialLocale, 'mini.title'),
    chapterTitle: translate(initialLocale, 'mini.readyChapter'),
    subtitle: translate(initialLocale, 'mini.readySubtitle'),
    isPlaying: false,
    theme: 'vinyl',
    percent: 0,
    locale: initialLocale,
  });
  const tr = (key: I18nKey) =>
    translate(state.locale === 'en' || state.locale === 'zh' ? state.locale : initialLocale, key);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    void listenMiniBarState((next) => setState(next)).then((fn) => {
      if (disposed) {
        fn();
        return;
      }
      unlisten = fn;
      void requestMiniBarInitialState();
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme || 'vinyl');
    if (state.accentHex) {
      document.documentElement.style.setProperty('--accent', state.accentHex);
    }
  }, [state.accentHex, state.theme]);

  return (
    <div
      data-tauri-drag-region
      className="w-screen h-screen flex flex-col justify-between overflow-hidden select-none border"
      style={{
        backgroundColor: 'var(--bg-surface)',
        color: 'var(--text-primary)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Top progress hairline */}
      <div
        role="progressbar"
        aria-valuenow={Math.round(Math.max(0, Math.min(100, state.percent)))}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={tr('mini.title')}
        className="h-1 w-full shrink-0"
        style={{ backgroundColor: 'var(--bg-subtle)' }}
      >
        <div
          className="h-full transition-all duration-300"
          style={{
            width: `${Math.max(2, Math.min(100, state.percent))}%`,
            backgroundColor: 'var(--accent)',
          }}
        />
      </div>

      <div data-tauri-drag-region className="flex-1 px-3 flex items-center gap-2.5 min-w-0">
        <div
          data-tauri-drag-region
          title={tr('mini.dragWindow')}
          className="p-1 cursor-move shrink-0 opacity-50 hover:opacity-100"
          style={{ color: 'var(--text-muted)' }}
        >
          <GripVertical className="w-4 h-4" />
        </div>

        <div data-tauri-drag-region className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold truncate">
            <span className="truncate">{state.title}</span>
            <span className="opacity-40 shrink-0">·</span>
            <span className="truncate font-normal" style={{ color: 'var(--text-muted)' }}>
              {state.chapterTitle}
            </span>
          </div>
          <div
            data-tauri-drag-region
            className="text-xs sm:text-[13px] font-serif-editorial truncate mt-0.5 leading-snug"
            style={{ color: 'var(--text-secondary)' }}
            title={state.subtitle}
          >
            {state.subtitle}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void emitDesktopTrayAction('skip-back')}
            title={tr('mini.skipBack')}
            aria-label={tr('mini.skipBack')}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void emitDesktopTrayAction('prev-chapter')}
            title={tr('mini.prevChapter')}
            aria-label={tr('mini.prevChapter')}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void emitDesktopTrayAction('toggle-play')}
            title={state.isPlaying ? tr('mini.pause') : tr('mini.play')}
            aria-label={state.isPlaying ? tr('mini.pause') : tr('mini.play')}
            className="w-8 h-8 rounded-full flex items-center justify-center text-white cursor-pointer hover:opacity-95"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {state.isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void emitDesktopTrayAction('next-chapter')}
            title={tr('mini.nextChapter')}
            aria-label={tr('mini.nextChapter')}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void showDesktopMainWindow()}
            title={tr('mini.showMain')}
            aria-label={tr('mini.showMain')}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void toggleDesktopMiniBar(false)}
            title={tr('mini.close')}
            aria-label={tr('mini.close')}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * In-page draggable Floating Subtitle & Mini Playback Bar for Web/PWA clients.
 */
export const WebFloatingMiniBar: React.FC = () => {
  const {
    showFloatingMiniBar,
    toggleFloatingMiniBar,
    activeBook,
    activeChapter,
    isPlaying,
    sentences,
    togglePlay,
    skipBy,
    settings,
    openImmersivePlayer,
    t,
  } = useEchoShelf();
  const currentSentenceIndex = usePlaybackSentenceIndex();

  const [pos, setPos] = useState({ x: 24, y: 24 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  if (!showFloatingMiniBar || !activeBook || !activeChapter) return null;

  const liveLine = sentences[currentSentenceIndex] || activeChapter.title;

  const onPointerDown = (e: React.PointerEvent) => {
    dragCleanupRef.current?.();
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y };
    const onMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      const dx = ev.clientX - dragRef.current.startX;
      const dy = ev.clientY - dragRef.current.startY;
      const maxX = Math.max(8, window.innerWidth - 160);
      const maxY = Math.max(8, window.innerHeight - 160);
      setPos({
        x: Math.min(maxX, Math.max(8, dragRef.current.origX - dx)),
        y: Math.min(maxY, Math.max(8, dragRef.current.origY - dy)),
      });
    };
    const cleanup = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      if (dragCleanupRef.current === cleanup) {
        dragCleanupRef.current = null;
      }
    };
    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  return (
    <div
      role="region"
      aria-label={t('mini.title')}
      className="fixed z-50 hidden md:flex w-[340px] sm:w-[440px] rounded-2xl border backdrop-blur-xl p-2.5 items-center gap-2.5 select-none max-w-[calc(100vw-2rem)]"
      style={{
        right: `${pos.x}px`,
        bottom: `${pos.y + 84}px`,
        backgroundColor: 'color-mix(in srgb, var(--bg-surface) 95%, transparent)',
        borderColor: 'var(--accent)',
        boxShadow: 'var(--shadow-float)',
      }}
    >
      <div
        onPointerDown={onPointerDown}
        onDoubleClick={() => setPos({ x: 24, y: 24 })}
        title={t('mini.dragBar')}
        className="p-1 cursor-grab active:cursor-grabbing shrink-0"
        style={{ color: 'var(--text-muted)' }}
      >
        <GripVertical className="w-4 h-4" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="text-[10px] font-semibold truncate" style={{ color: 'var(--accent-text)' }}>
          {activeBook.title} · {activeChapter.title}
        </div>
        <div className="text-xs font-serif-editorial truncate mt-0.5" title={liveLine}>
          {liveLine}
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => skipBy(-settings.skipBackSec)}
          title={t('mini.skipBackBtn')}
          aria-label={t('mini.skipBackBtn')}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
          style={{ color: 'var(--text-secondary)' }}
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={togglePlay}
          title={isPlaying ? t('mini.pause') : t('mini.play')}
          aria-label={isPlaying ? t('mini.pause') : t('mini.play')}
          className="w-7 h-7 rounded-full flex items-center justify-center text-white cursor-pointer"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          {isPlaying ? (
            <Pause className="w-3.5 h-3.5 fill-current" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
          )}
        </button>
        <button
          type="button"
          onClick={openImmersivePlayer}
          title={t('mini.openPlayer')}
          aria-label={t('mini.openPlayer')}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void toggleFloatingMiniBar()}
          title={t('mini.closeBar')}
          aria-label={t('mini.closeBar')}
          className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
