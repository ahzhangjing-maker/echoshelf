import React from 'react';
import {
  ArrowLeft,
  BookmarkPlus,
  BookOpen,
  ChevronDown,
  CloudDownload,
  HardDrive,
  Headphones,
  Heart,
  Loader2,
  PictureInPicture2,
  Rss,
  Sparkles,
} from 'lucide-react';
import type { Book, BookChapter, PlaybackMode } from '../../types/book';
import type { I18nKey } from '../../i18n';

interface PlayerTopBarProps {
  variant: 'page' | 'modal';
  onBack: () => void;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
  mode: PlaybackMode;
  canUseAudio: boolean;
  canUseTts: boolean;
  switchMode: (mode: PlaybackMode) => void;
  activeBook: Book;
  activeChapter: BookChapter;
  activeChapterIndex: number;
  isCurrentChapterCached: boolean;
  cachingChapterKey: string | null;
  currentCacheTag: string;
  cacheChapterAudio: (bookId: string, chapterIndex: number) => Promise<boolean>;
  toggleFloatingMiniBar: () => Promise<void> | void;
  toggleFavorite: (bookId: string) => void;
  setOpenQuickNoteModal: (open: boolean) => void;
  onOpenReader?: () => void;
}

/** Player header: back / collapse, audio↔TTS switcher, offline-cache, mini-bar, favorite, note. */
export const PlayerTopBar: React.FC<PlayerTopBarProps> = React.memo(
  ({
    variant,
    onBack,
    t,
    mode,
    canUseAudio,
    canUseTts,
    switchMode,
    activeBook,
    activeChapter,
    activeChapterIndex,
    isCurrentChapterCached,
    cachingChapterKey,
    currentCacheTag,
    cacheChapterAudio,
    toggleFloatingMiniBar,
    toggleFavorite,
    setOpenQuickNoteModal,
    onOpenReader,
  }) => (
<header
  className={`flex items-center justify-between px-4 sm:px-6 pb-3 border-b shrink-0 gap-2 ${
    variant === 'modal' ? 'pt-safe' : 'pt-3'
  }`}
  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
>
  <div className="flex items-center gap-2">
    <button
      type="button"
      onClick={onBack}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs sm:text-sm font-medium hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
      style={{ color: 'var(--text-secondary)' }}
    >
      {variant === 'modal' ? (
        <ChevronDown className="w-4 h-4" />
      ) : (
        <ArrowLeft className="w-4 h-4" />
      )}
      <span>
        {variant === 'modal' ? t('player.collapse') : t('player.back')}
      </span>
    </button>
    <span
      className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold"
      style={
        activeBook.sourceKind === 'rss'
          ? {
              backgroundColor: 'var(--brand-terracotta-soft)',
              color: 'var(--brand-terracotta)',
            }
          : {
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent-text)',
            }
      }
    >
      {activeBook.sourceKind === 'rss' ? (
        <Rss className="w-3 h-3" />
      ) : (
        <Headphones className="w-3 h-3" />
      )}
      <span>
        {activeBook.sourceKind === 'rss'
          ? t('mini.channelPodcast')
          : t('mini.channelAudiobook')}
      </span>
    </span>
  </div>

  {/* Dual-Mode Switcher */}
  <div
    className="inline-flex items-center p-1 rounded-full border text-xs font-medium"
    style={{
      backgroundColor: 'var(--bg-elevated)',
      borderColor: 'var(--border-subtle)',
    }}
    role="tablist"
    aria-label={t('player.modeAria')}
  >
    <button
      type="button"
      role="tab"
      aria-selected={mode === 'audio'}
      disabled={!canUseAudio}
      onClick={() => switchMode('audio')}
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition-all ${
        !canUseAudio ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
      }`}
      style={
        mode === 'audio'
          ? {
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--accent-text)',
              boxShadow: 'var(--shadow-card)',
            }
          : { color: 'var(--text-secondary)' }
      }
    >
      <Headphones className="w-3.5 h-3.5" />
      <span>{t('player.modeAudio')}</span>
    </button>
    <button
      type="button"
      role="tab"
      aria-selected={mode === 'tts'}
      disabled={!canUseTts}
      onClick={() => switchMode('tts')}
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition-all ${
        !canUseTts ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
      }`}
      style={
        mode === 'tts'
          ? {
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--accent-text)',
              boxShadow: 'var(--shadow-card)',
            }
          : { color: 'var(--text-secondary)' }
      }
    >
      <Sparkles className="w-3.5 h-3.5" />
      <span>{t('player.modeTts')}</span>
    </button>
  </div>

  <div className="flex items-center gap-1.5">
    {mode === 'audio' && activeChapter.audioUrl && !isCurrentChapterCached && (
      <button
        type="button"
        disabled={cachingChapterKey === currentCacheTag}
        onClick={() => void cacheChapterAudio(activeBook.id, activeChapterIndex)}
        title={t('player.cacheTitle')}
        aria-label={t('player.cacheTitle')}
        className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-60 transition-colors"
        style={{ color: 'var(--text-secondary)' }}
      >
        {cachingChapterKey === currentCacheTag ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <CloudDownload className="w-3.5 h-3.5" />
        )}
        <span className="hidden lg:inline">{t('player.cache')}</span>
      </button>
    )}
    {mode === 'audio' && isCurrentChapterCached && (
      <span
        className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium"
        style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--success)' }}
        title={
          activeChapter.localFilePath
            ? t('player.diskDirectTip')
            : t('player.offlineCachedTip')
        }
      >
        <HardDrive className="w-3 h-3" />
        <span>
          {activeChapter.localFilePath
            ? t('player.diskDirect')
            : t('player.offlineReady')}
        </span>
      </span>
    )}
    <button
      type="button"
      onClick={() => void toggleFloatingMiniBar()}
      title={t('player.miniBar')}
      aria-label={t('player.miniBar')}
      className="hidden sm:inline-flex items-center justify-center p-2 rounded-xl text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
      style={{ color: 'var(--text-secondary)' }}
    >
      <PictureInPicture2 className="w-4 h-4" />
    </button>
    <button
      type="button"
      onClick={() => toggleFavorite(activeBook.id)}
      title={`${activeBook.isFavorite ? t('player.favRemove') : t('player.favAdd')} (L)`}
      aria-label={activeBook.isFavorite ? t('player.favRemove') : t('player.favAdd')}
      aria-pressed={activeBook.isFavorite}
      className="p-2 rounded-xl hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
      style={{ color: activeBook.isFavorite ? '#DC4C4C' : 'var(--text-secondary)' }}
    >
      <Heart className={`w-4 h-4 ${activeBook.isFavorite ? 'fill-current' : ''}`} />
    </button>

    <span
      aria-hidden="true"
      className="hidden sm:inline-block w-px h-4 mx-0.5"
      style={{ backgroundColor: 'var(--border-subtle)' }}
    />

    {canUseTts && onOpenReader && (
      <button
        type="button"
        onClick={onOpenReader}
        title={`${t('reader.openBtn')} (R)`}
        aria-label={t('reader.openAria', { title: activeBook.title })}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors hover:opacity-90"
        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
      >
        <BookOpen className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">{t('reader.openBtn')}</span>
      </button>
    )}
    <button
      type="button"
      onClick={() => setOpenQuickNoteModal(true)}
      title={`${t('player.addNote')} (B)`}
      aria-label={t('player.addNote')}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-white cursor-pointer hover:opacity-90 transition-opacity"
      style={{ backgroundColor: 'var(--accent)' }}
    >
      <BookmarkPlus className="w-3.5 h-3.5" />
      <span className="hidden sm:inline">{t('player.addNote')}</span>
    </button>
  </div>
</header>
  )
);
