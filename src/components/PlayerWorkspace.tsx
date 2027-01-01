import type React from 'react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  BookmarkPlus,
  Car,
  ChevronDown,
  ChevronRight,
  FileText,
  Gauge,
  Headphones,
  ListMusic,
  ListOrdered,
  Loader2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Rss,
  Scissors,
  Search,
  SkipBack,
  SkipForward,
  Sparkles,
  Type,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { resolveEffectiveBookRates } from '../context/bookSpeedHelpers';
import {
  usePlaybackProgress,
  usePlaybackSentenceIndex,
} from '../context/PlaybackProgressContext';
import { BookCover } from './BookCover';
import { useSwipeDownDismiss } from '../hooks/useSwipeDownDismiss';
import { useHorizontalSwipeTrack } from '../hooks/useHorizontalSwipeTrack';
import {
  buildAmbientMeshBackground,
  useCoverAmbientPalette,
} from '../utils/coverPalette';
import { useSharedExpandStyle } from '../utils/sharedExpandRect';
import { InteractiveScrubber } from './player/InteractiveScrubber';
import { triggerHaptic } from '../utils/haptics';
import type { QuoteCardPayload } from './QuoteCardModal';
import { PlayerTranscriptPane } from './player/PlayerTranscriptPane';
import { PlayerTopBar } from './player/PlayerTopBar';
import type { InBookSearchHit } from './player/PlayerSearchPane';
import {
  type BookmarkPinMarker,
  computeBookmarkPinPositions,
} from '../utils/audioPlaybackHelpers';
import { formatDurationHuman, formatTime, splitIntoSentences } from '../utils/format';
import type { BookmarkNote, TranscriptFontSize } from '../types/book';

const DriveModeModal = lazy(() =>
  import('./DriveModeModal').then((m) => ({ default: m.DriveModeModal }))
);
const QuoteCardModal = lazy(() =>
  import('./QuoteCardModal').then((m) => ({ default: m.QuoteCardModal }))
);
const PlayerChaptersPane = lazy(() =>
  import('./player/PlayerChaptersPane').then((m) => ({ default: m.PlayerChaptersPane }))
);
const PlayerSearchPane = lazy(() =>
  import('./player/PlayerSearchPane').then((m) => ({ default: m.PlayerSearchPane }))
);
const PlayerQueuePane = lazy(() =>
  import('./player/PlayerQueuePane').then((m) => ({ default: m.PlayerQueuePane }))
);
const PlayerNotesPane = lazy(() =>
  import('./player/PlayerNotesPane').then((m) => ({ default: m.PlayerNotesPane }))
);
const PlayerControlSheets = lazy(() =>
  import('./player/PlayerControlSheets').then((m) => ({ default: m.PlayerControlSheets }))
);

type SidePanelTab = 'transcript' | 'chapters' | 'search' | 'queue' | 'notes';

const LONG_TRANSCRIPT_THRESHOLD = 260;
const WINDOW_BEFORE = 90;
const WINDOW_AFTER = 140;

const AUDIO_RATES = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0];
const TTS_RATES = [0.6, 0.8, 1.0, 1.2, 1.4, 1.6, 1.8, 2.0, 2.25];
const SLEEP_PRESETS = [15, 30, 45, 60];

interface PlayerWorkspaceProps {
  variant: 'page' | 'modal';
  onBack: () => void;
}

const ScrubberBookmarkPins: React.FC<{
  pins: ReadonlyArray<BookmarkPinMarker>;
  onSelectPin: (pin: BookmarkPinMarker) => void;
  getPinTitle: (pin: BookmarkPinMarker) => string;
  emptyExcerptLabel: string;
}> = ({ pins, onSelectPin, getPinTitle, emptyExcerptLabel }) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  if (pins.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-4">
      {pins.map((pin) => {
        const isHovered = hoveredId === pin.id;
        const previewText = pin.note || pin.excerpt || emptyExcerptLabel;
        const tooltipAlign =
          pin.percent < 18
            ? 'left-0 translate-x-0'
            : pin.percent > 82
              ? 'right-0 translate-x-0'
              : 'left-1/2 -translate-x-1/2';
        return (
          <div
            key={pin.id}
            className="pointer-events-auto absolute top-1/2 -translate-y-1/2 -translate-x-1/2"
            style={{ left: `${pin.percent}%` }}
          >
            <button
              type="button"
              onClick={() => onSelectPin(pin)}
              onMouseEnter={() => setHoveredId(pin.id)}
              onMouseLeave={() => setHoveredId((prev) => (prev === pin.id ? null : prev))}
              onFocus={() => setHoveredId(pin.id)}
              onBlur={() => setHoveredId((prev) => (prev === pin.id ? null : prev))}
              title={getPinTitle(pin)}
              aria-label={getPinTitle(pin)}
              className="w-2.5 h-2.5 rounded-full border border-white shadow-sm cursor-pointer transition-transform hover:scale-150 focus:scale-150 outline-none block"
              style={{ backgroundColor: 'var(--brand-coral)' }}
            />
            {isHovered && (
              <div
                role="tooltip"
                className={`pointer-events-none absolute bottom-full mb-2.5 z-30 w-52 max-w-[70vw] rounded-xl border px-2.5 py-2 text-left shadow-lg ${tooltipAlign}`}
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <div className="flex items-center justify-between gap-1.5 text-[10px] font-medium mb-0.5">
                  <span className="font-tabular" style={{ color: 'var(--accent-text)' }}>
                    {pin.timeLabel}
                  </span>
                  {pin.tag && (
                    <span
                      className="px-1.5 py-0.5 rounded-md truncate max-w-[110px]"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent-text)',
                      }}
                    >
                      {pin.tag}
                    </span>
                  )}
                </div>
                <p
                  className="text-[11px] leading-snug line-clamp-2 break-words"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {previewText}
                </p>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

const PlayerAudioScrubber: React.FC<{
  onSeek: (sec: number) => void;
  ariaLabel: string;
  accentColor?: string;
  notes: ReadonlyArray<BookmarkNote>;
  chapterIndex: number;
  getPinTitle: (pin: BookmarkPinMarker) => string;
  emptyExcerptLabel: string;
}> = ({ onSeek, ariaLabel, accentColor, notes, chapterIndex, getPinTitle, emptyExcerptLabel }) => {
  const { currentTime, duration } = usePlaybackProgress();
  const maxDur = Math.max(1, duration);
  const pins = useMemo(
    () =>
      computeBookmarkPinPositions({
        notes,
        chapterIndex,
        mode: 'audio',
        totalDurationSec: duration,
      }),
    [notes, chapterIndex, duration]
  );

  return (
    <>
      <InteractiveScrubber
        value={Math.min(currentTime, maxDur)}
        max={maxDur}
        step={0.5}
        ariaLabel={ariaLabel}
        accentColor={accentColor}
        onChange={onSeek}
        overlay={
          <ScrubberBookmarkPins
            pins={pins}
            onSelectPin={(pin) => onSeek(pin.targetSec)}
            getPinTitle={getPinTitle}
            emptyExcerptLabel={emptyExcerptLabel}
          />
        }
      />
      <div
        className="flex justify-between text-xs mt-1 font-mono font-tabular"
        style={{ color: 'var(--text-muted)' }}
      >
        <span>{formatTime(currentTime)}</span>
        <span>-{formatTime(Math.max(0, duration - currentTime))}</span>
      </div>
    </>
  );
};

const PlayerSleepCountdownLabel: React.FC<{ fallbackLabel: string }> = ({ fallbackLabel }) => {
  const { sleepRemainingSec } = usePlaybackProgress();
  return <>{sleepRemainingSec !== null ? formatTime(sleepRemainingSec) : fallbackLabel}</>;
};

export const PlayerWorkspace: React.FC<PlayerWorkspaceProps> = ({ variant, onBack }) => {
  const {
    books,
    activeBook,
    activeChapter,
    activeChapterIndex,
    mode,
    canUseAudio,
    canUseTts,
    isPlaying,
    isLoadingChapter,
    playerError,
    sentences,
    availableVoices,
    sleepTimer,
    abLoop,
    isCurrentAudioCorsSafe,
    effectivePlaybackRate,
    effectiveTtsRate,
    autoRampBonus,
    setBookPlaybackRate,
    settings,
    notes,
    playQueue,
    voicePresets,
    cachingChapterKey,
    cacheChapterAudio,
    resolvedLocale,
    t,
    openBookReader,
    toggleFloatingMiniBar,
    playBook,
    togglePlay,
    seekAudio,
    skipBy,
    jumpToSentence,
    selectChapter,
    switchMode,
    setSleepTimer,
    setLoopPointA,
    setLoopPointB,
    clearAbLoop,
    updateSettings,
    updateBookMeta,
    showToast,
    toggleFavorite,
    addNote,
    deleteNote,
    jumpToNote,
    setOpenQuickNoteModal,
    playQueueItem,
    removeFromQueue,
    moveQueueItem,
    clearQueue,
  } = useEchoShelf();
  const currentSentenceIndex = usePlaybackSentenceIndex();

  const [panelTab, setPanelTab] = useState<SidePanelTab>('transcript');
  const [stageView, setStageView] = useState<'cover' | 'panel'>('cover');
  const [driveModeOpen, setDriveModeOpen] = useState(false);
  const [openPopover, setOpenPopover] = useState<'none' | 'speed' | 'sleep' | 'voice' | 'fx'>('none');
  const [showPodcastSkipSheet, setShowPodcastSkipSheet] = useState(false);
  const swipeDismiss = useSwipeDownDismiss({
    enabled: stageView === 'cover' && variant === 'modal',
    onDismiss: onBack,
  });
  const sharedExpandStyle = useSharedExpandStyle(variant === 'modal');
  const ambientPalette = useCoverAmbientPalette(
    activeBook?.coverUrl,
    activeBook?.title ?? '',
    activeBook?.coverPalette
  );
  const horizontalSwipe = useHorizontalSwipeTrack({
    enabled: stageView === 'cover' && (activeBook?.chapters.length ?? 0) > 1,
    onPrev: () => {
      if (activeBook && activeChapterIndex > 0) {
        selectChapter(activeChapterIndex - 1, isPlaying);
      }
    },
    onNext: () => {
      if (activeBook && activeChapterIndex < activeBook.chapters.length - 1) {
        selectChapter(activeChapterIndex + 1, isPlaying);
      }
    },
  });
  const [chapterQuery, setChapterQuery] = useState('');
  const [chapterDesc, setChapterDesc] = useState(false);

  // Windowed long-chapter rendering state (keeps 50k+ char chapters 60fps)
  const [windowAnchor, setWindowAnchor] = useState(0);
  const [showFullTranscript, setShowFullTranscript] = useState(false);

  // In-book full-text search state
  const [fullTextQuery, setFullTextQuery] = useState('');
  const [isSearchingBook, setIsSearchingBook] = useState(false);
  const [searchHits, setSearchHits] = useState<InBookSearchHit[]>([]);
  const [hasSearchedBook, setHasSearchedBook] = useState(false);
  const [quoteCardPayload, setQuoteCardPayload] = useState<QuoteCardPayload | null>(null);

  const activeSentenceRef = useRef<HTMLDivElement | null>(null);
  const activeChapterBtnRef = useRef<HTMLButtonElement | null>(null);
  const searchRunIdRef = useRef(0);

  const bookNotes = useMemo(
    () => notes.filter((n) => n.bookId === activeBook?.id),
    [notes, activeBook?.id]
  );

  const boundPreset = useMemo(
    () =>
      activeBook?.boundVoicePresetId
        ? voicePresets.find((p) => p.id === activeBook.boundVoicePresetId) ?? null
        : null,
    [activeBook?.boundVoicePresetId, voicePresets]
  );

  const groupedVoices = useMemo(() => {
    const langPrefix = (activeBook?.language || 'zh-CN').toLowerCase().slice(0, 2);
    const recommended = availableVoices.filter((v) =>
      v.lang.toLowerCase().startsWith(langPrefix)
    );
    const others = availableVoices.filter((v) => !v.lang.toLowerCase().startsWith(langPrefix));
    return { recommended, others, langPrefix };
  }, [activeBook?.language, availableVoices]);

  const activeBookChapters = activeBook?.chapters;
  const visibleChapters = useMemo(() => {
    if (!activeBookChapters) return [];
    const q = chapterQuery.trim().toLowerCase();
    const list = activeBookChapters
      .map((ch, idx) => ({ ch, idx }))
      .filter(({ ch, idx }) => {
        if (!q) return true;
        return ch.title.toLowerCase().includes(q) || String(idx + 1).includes(q);
      });
    return chapterDesc ? [...list].reverse() : list;
  }, [activeBookChapters, chapterDesc, chapterQuery]);

  const scrollToCurrentChapter = useCallback(() => {
    setChapterQuery('');
    window.setTimeout(() => {
      activeChapterBtnRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 30);
  }, []);

  // Keyboard ergonomics inside immersive player workspace (panels 1-5, S sleep, V voice, R reader, L favorite, Esc popover)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (openPopover !== 'none' || showPodcastSkipSheet)) {
        e.preventDefault();
        e.stopPropagation();
        setOpenPopover('none');
        setShowPodcastSkipSheet(false);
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
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const openDialogCount = document.querySelectorAll('[role="dialog"]').length;
      if (openDialogCount > (variant === 'modal' ? 1 : 0)) return;

      const k = e.key.toLowerCase();
      if (k === '1') {
        e.preventDefault();
        setPanelTab('transcript');
        setStageView('panel');
      } else if (k === '2') {
        e.preventDefault();
        setPanelTab('chapters');
        setStageView('panel');
      } else if (k === '3') {
        e.preventDefault();
        setPanelTab('search');
        setStageView('panel');
      } else if (k === '4') {
        e.preventDefault();
        setPanelTab('queue');
        setStageView('panel');
      } else if (k === '5') {
        e.preventDefault();
        setPanelTab('notes');
        setStageView('panel');
      } else if (k === 's') {
        e.preventDefault();
        setShowPodcastSkipSheet(false);
        setOpenPopover((prev) => (prev === 'sleep' ? 'none' : 'sleep'));
      } else if (k === 'v' && mode === 'tts') {
        e.preventDefault();
        setShowPodcastSkipSheet(false);
        setOpenPopover((prev) => (prev === 'voice' ? 'none' : 'voice'));
      } else if (k === 'r' && canUseTts && activeBook?.id) {
        e.preventDefault();
        openBookReader(activeBook.id);
      } else if (k === 'l' && activeBook?.id) {
        e.preventDefault();
        toggleFavorite(activeBook.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    openPopover,
    showPodcastSkipSheet,
    variant,
    mode,
    canUseTts,
    activeBook?.id,
    openBookReader,
    toggleFavorite,
  ]);

  useEffect(() => {
    setShowFullTranscript(false);
    setWindowAnchor(currentSentenceIndex);
  }, [activeBook?.id, activeChapterIndex]);

  useEffect(() => {
    // Switching books clears stale chapter filter, in-book search hits, and cancels any in-flight search
    searchRunIdRef.current += 1;
    setChapterQuery('');
    setChapterDesc(false);
    setFullTextQuery('');
    setSearchHits([]);
    setHasSearchedBook(false);
    setIsSearchingBook(false);
    setOpenPopover('none');
    setShowPodcastSkipSheet(false);
    setDriveModeOpen(false);
    setStageView('cover');
  }, [activeBook?.id]);

  useEffect(() => {
    if (settings.autoScrollTranscript) {
      setWindowAnchor(currentSentenceIndex);
    }
  }, [currentSentenceIndex, settings.autoScrollTranscript]);

  useEffect(() => {
    if (panelTab !== 'transcript' || !settings.autoScrollTranscript) return;
    if (activeSentenceRef.current) {
      activeSentenceRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [currentSentenceIndex, panelTab, settings.autoScrollTranscript]);

  useEffect(() => {
    if (sentences.length === 0 && panelTab === 'transcript') {
      setPanelTab('chapters');
    }
  }, [sentences.length, panelTab]);

  const handleInBookSearch = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      if (!activeBook) return;
      const q = fullTextQuery.trim().toLowerCase();
      if (!q) {
        setSearchHits([]);
        setHasSearchedBook(false);
        return;
      }
      const runId = ++searchRunIdRef.current;
      setIsSearchingBook(true);
      setHasSearchedBook(true);
      try {
        const hits: InBookSearchHit[] = [];
        const { loadBookChapterTexts } = await import('../studio/audiobookBuilder');
        const chapterTexts = await loadBookChapterTexts(activeBook.id, activeBook.chapters);
        if (searchRunIdRef.current !== runId) return;
        for (let ci = 0; ci < activeBook.chapters.length; ci++) {
          const raw = chapterTexts[ci];
          if (!raw || !raw.toLowerCase().includes(q)) continue;
          const ch = activeBook.chapters[ci];
          const chSents = splitIntoSentences(raw);
          for (let si = 0; si < chSents.length; si++) {
            if (chSents[si].toLowerCase().includes(q)) {
              hits.push({
                chapterIndex: ci,
                chapterTitle: ch.title,
                sentenceIndex: si,
                text: chSents[si],
              });
              if (hits.length >= 120) break;
            }
          }
          if (hits.length >= 120) break;
        }
        if (searchRunIdRef.current === runId) {
          setSearchHits(hits);
        }
      } finally {
        if (searchRunIdRef.current === runId) {
          setIsSearchingBook(false);
        }
      }
    },
    [activeBook, fullTextQuery]
  );

  const activeBookId = activeBook?.id;
  const activeBookTitle = activeBook?.title;
  const activeBookAuthor = activeBook?.author;
  const activeChapterTitle = activeChapter?.title;

  const handleOpenReader = useCallback(() => {
    if (!activeBookId) return;
    openBookReader(activeBookId);
  }, [activeBookId, openBookReader]);
  const handleSubmitInBookSearch = useCallback(
    (e: React.FormEvent) => {
      void handleInBookSearch(e);
    },
    [handleInBookSearch]
  );
  const handleJumpSearchHit = useCallback(
    (hit: InBookSearchHit) => {
      if (!activeBookId) return;
      setPanelTab('transcript');
      playBook(activeBookId, {
        chapterIndex: hit.chapterIndex,
        sentenceIndex: hit.sentenceIndex,
        mode: 'tts',
        autoPlay: true,
      });
    },
    [activeBookId, playBook]
  );
  const handleOpenQuickNote = useCallback(
    () => setOpenQuickNoteModal(true),
    [setOpenQuickNoteModal]
  );
  const handleShareNote = useCallback(
    (note: BookmarkNote) => {
      if (!activeBookAuthor) return;
      setQuoteCardPayload({
        excerpt: note.excerpt || note.note,
        note: note.excerpt ? note.note : undefined,
        bookTitle: note.bookTitle,
        author: activeBookAuthor,
        chapterTitle: note.chapterTitle,
      });
    },
    [activeBookAuthor]
  );

  const handleShowFullTranscript = useCallback(() => setShowFullTranscript(true), []);
  const handleJumpSentence = useCallback((idx: number) => jumpToSentence(idx, true), [jumpToSentence]);
  const handleBookmarkSentence = useCallback(
    (sentence: string) => addNote('', t('player.quoteTag'), sentence),
    [addNote, t]
  );
  const handleShareQuote = useCallback(
    (sentence: string) => {
      if (!activeBookTitle || !activeChapterTitle) return;
      setQuoteCardPayload({
        excerpt: sentence,
        bookTitle: activeBookTitle,
        author: activeBookAuthor ?? '',
        chapterTitle: activeChapterTitle,
      });
    },
    [activeBookAuthor, activeBookTitle, activeChapterTitle]
  );
  const handleToggleChapterDesc = useCallback(() => setChapterDesc((prev) => !prev), []);
  const handleSelectChapter = useCallback((idx: number) => selectChapter(idx, true), [selectChapter]);
  const handleCacheChapter = useCallback(
    (idx: number) => {
      if (!activeBookId) return;
      void cacheChapterAudio(activeBookId, idx);
    },
    [activeBookId, cacheChapterAudio]
  );
  const handleCloseQuoteCard = useCallback(() => setQuoteCardPayload(null), []);

  // Compute windowed slice for huge chapters (memoized to preserve PlayerTranscriptPane React.memo)
  const { isWindowed, winStart, winEnd, renderedSentences } = useMemo(() => {
    const windowed = sentences.length > LONG_TRANSCRIPT_THRESHOLD && !showFullTranscript;
    const start = windowed ? Math.max(0, windowAnchor - WINDOW_BEFORE) : 0;
    const end = windowed
      ? Math.min(sentences.length, Math.max(windowAnchor + WINDOW_AFTER, start + 180))
      : sentences.length;
    return {
      isWindowed: windowed,
      winStart: start,
      winEnd: end,
      renderedSentences: windowed ? sentences.slice(start, end) : sentences,
    };
  }, [sentences, showFullTranscript, windowAnchor]);

  const bookRates = useMemo(
    () => resolveEffectiveBookRates(activeBook, settings),
    [activeBook, settings]
  );

  const ttsPins = useMemo(
    () =>
      computeBookmarkPinPositions({
        notes: bookNotes,
        chapterIndex: activeChapterIndex,
        mode: 'tts',
        totalDurationSec: activeChapter?.durationSec ?? 0,
        totalSentences: sentences.length,
      }),
    [bookNotes, activeChapterIndex, activeChapter?.durationSec, sentences.length]
  );

  if (!activeBook || !activeChapter) return null;

  const activeRate =
    mode === 'audio'
      ? (effectivePlaybackRate ?? bookRates.playbackRate)
      : (effectiveTtsRate ?? bookRates.ttsRate);
  const bookSavedRate = mode === 'audio' ? bookRates.playbackRate : bookRates.ttsRate;
  const hasCustomBookRate =
    mode === 'audio' ? bookRates.hasCustomAudioRate : bookRates.hasCustomTtsRate;
  const defaultRate = mode === 'audio' ? settings.playbackRate : settings.ttsRate;
  const rateOptions = mode === 'audio' ? AUDIO_RATES : TTS_RATES;
  const isCurrentChapterCached = Boolean(
    activeChapter.localFilePath || activeChapter.localBlobKey || activeChapter.cachedAudioKey
  );
  const currentCacheTag = `${activeBook.id}:${activeChapterIndex}`;
  const handleSetRate = (rate: number) => {
    if (setBookPlaybackRate) {
      setBookPlaybackRate(
        activeBook.id,
        mode === 'audio' ? { playbackRate: rate } : { ttsRate: rate }
      );
    } else if (mode === 'audio') {
      updateSettings({ playbackRate: rate });
    } else {
      updateSettings({ ttsRate: rate });
    }
  };
  const handleResetBookRate = () => {
    if (!setBookPlaybackRate) return;
    setBookPlaybackRate(
      activeBook.id,
      mode === 'audio'
        ? { playbackRate: settings.playbackRate, resetToDefault: true }
        : { ttsRate: settings.ttsRate, resetToDefault: true }
    );
  };
  const isPodcast = activeBook.sourceKind === 'rss';
  const currentPreviewLine =
    sentences.length > 0
      ? sentences[Math.min(currentSentenceIndex, sentences.length - 1)] || ''
      : activeChapter.textContent?.trim().slice(0, 140) || '';
  const openPanelWithTab = (tab: SidePanelTab) => {
    setPanelTab(tab);
    setOpenPopover('none');
    setShowPodcastSkipSheet(false);
    setStageView('panel');
  };
  const toggleCoverPanel = (preferredTab: SidePanelTab = 'transcript') => {
    if (stageView === 'panel' && panelTab === preferredTab) {
      setStageView('cover');
    } else {
      openPanelWithTab(preferredTab);
    }
  };
  const handleQuickTimestampNote = () => {
    triggerHaptic('success');
    const excerpt = currentPreviewLine || activeChapter.title;
    addNote(activeChapter.title, isPodcast ? 'podcast' : 'bookmark', excerpt);
    showToast(t('player.bookmarkSaved'), 'success');
  };
  const skipBackSec = settings.skipBackSec || 15;
  const skipForwardSec = settings.skipForwardSec || 30;

  return (
    <div
      {...swipeDismiss.handlers}
      className={
        variant === 'modal'
          ? 'fixed inset-0 z-50 h-[100dvh] flex flex-col overflow-hidden'
          : 'relative flex flex-col h-[calc(100dvh-8.5rem-env(safe-area-inset-bottom))] md:h-[calc(100dvh-3rem)] rounded-3xl border overflow-hidden'
      }
      style={{
        backgroundColor: 'var(--bg-app)',
        color: 'var(--text-primary)',
        borderColor: variant === 'page' ? 'var(--border-subtle)' : undefined,
        boxShadow: variant === 'page' ? 'var(--shadow-card)' : undefined,
        ...(variant === 'modal' ? sharedExpandStyle : {}),
        ...(variant === 'modal' ? swipeDismiss.dragStyle : {}),
      }}
    >
      {/* Full-bleed Dynamic Cover Ambient Color Mesh */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-[opacity,background] duration-700"
        style={{
          opacity: isPlaying ? 0.92 : 0.52,
          background: buildAmbientMeshBackground(ambientPalette),
        }}
      />

      {/* Unified Compact Top Bar (Modal uses unified swipe-down header; Page keeps full top bar) */}
      {variant === 'modal' ? (
        <header
          className="relative z-10 flex flex-col px-3 sm:px-6 pt-safe pb-2 border-b shrink-0"
          style={{ borderColor: 'color-mix(in srgb, var(--border-subtle) 75%, transparent)' }}
        >
          {/* Independent swipe-down handle bar above the header row on mobile */}
          <div className="lg:hidden flex justify-center mb-2" aria-hidden="true">
            <span
              className="w-9 h-1 rounded-full opacity-35"
              style={{ backgroundColor: 'var(--text-muted)' }}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={stageView === 'panel' ? () => setStageView('cover') : onBack}
              aria-label={stageView === 'panel' ? t('player.backToCover') : t('player.collapse')}
              className="inline-flex lg:hidden items-center justify-center gap-1 min-w-[44px] min-h-[44px] px-2 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer shrink-0"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ChevronDown className="w-5 h-5" />
              {stageView === 'panel' && (
                <span className="text-xs font-medium">{t('player.backToCover')}</span>
              )}
            </button>

            <div className="flex items-center justify-center lg:justify-start gap-1.5 min-w-0 flex-1">
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                style={
                  isPodcast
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
                {isPodcast ? <Rss className="w-2.5 h-2.5" /> : <Headphones className="w-2.5 h-2.5" />}
                <span>{isPodcast ? t('mini.channelPodcast') : t('mini.channelAudiobook')}</span>
              </span>
              <span className="lg:hidden text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                {t('player.swipeDownHint')}
              </span>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setDriveModeOpen(true)}
                aria-label={t('drive.enterBtn')}
                title={t('drive.enterBtn')}
                className="inline-flex lg:hidden items-center justify-center min-w-[44px] min-h-[44px] rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer shrink-0"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Car className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onBack}
                aria-label={t('player.collapse')}
                className="hidden lg:inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer shrink-0"
                style={{ color: 'var(--text-secondary)' }}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </header>
      ) : (
        <PlayerTopBar
          variant={variant}
          onBack={onBack}
          t={t}
          mode={mode}
          canUseAudio={canUseAudio}
          canUseTts={canUseTts}
          switchMode={switchMode}
          activeBook={activeBook}
          activeChapter={activeChapter}
          activeChapterIndex={activeChapterIndex}
          isCurrentChapterCached={isCurrentChapterCached}
          cachingChapterKey={cachingChapterKey}
          currentCacheTag={currentCacheTag}
          cacheChapterAudio={cacheChapterAudio}
          toggleFloatingMiniBar={toggleFloatingMiniBar}
          toggleFavorite={toggleFavorite}
          setOpenQuickNoteModal={setOpenQuickNoteModal}
          onOpenReader={canUseTts ? handleOpenReader : undefined}
        />
      )}

      {/* Unified Responsive Stage: Mobile Single-Column Toggle ↔ Desktop Widescreen Two-Column Split */}
      <div
        className={`relative z-10 flex-1 min-h-0 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 sm:py-5 lg:py-6 ${
          variant === 'modal' ? 'pb-safe' : 'pb-3'
        } grid grid-cols-1 lg:grid-cols-[minmax(340px,420px)_1fr] gap-6 lg:gap-10 items-center overflow-hidden`}
      >
        {/* Left Column: Cover + Title + Preview + Scrubber + Transport + Desktop Volume + Toolbar */}
        <div
          className={`${
            stageView === 'cover' ? 'flex' : 'hidden lg:flex'
          } flex-col items-center justify-between h-full min-h-0 w-full max-w-lg mx-auto overflow-hidden`}
        >
          {/* 1. Centered Adaptive Square Cover (Pause Scale + Horizontal Swipe Chapter + Tap to Transcript/Shownotes) */}
          <div className="relative flex-1 min-h-0 flex items-center justify-center w-full py-1 touch-pan-y">
            <div
              {...horizontalSwipe.handlers}
              style={horizontalSwipe.swipeTransformStyle}
              className="will-change-transform"
            >
              <button
                type="button"
                onClick={() => {
                  if (horizontalSwipe.consumeSuppressClick()) return;
                  toggleCoverPanel('transcript');
                }}
                aria-label={isPodcast ? t('player.tapToViewShownotes') : t('player.tapToViewTranscript')}
                className="echo-cover-scale group relative w-44 h-44 sm:w-56 sm:h-56 lg:w-64 lg:h-64 max-h-[28dvh] max-w-[28dvh] sm:max-h-[34dvh] sm:max-w-[34dvh] lg:max-h-[36dvh] lg:max-w-[36dvh] aspect-square rounded-2xl overflow-hidden border cursor-pointer"
                style={{
                  borderColor: isPlaying
                    ? isPodcast
                      ? 'var(--brand-terracotta)'
                      : 'var(--accent)'
                    : 'var(--border-subtle)',
                  transform: isPlaying ? 'scale(1)' : 'scale(0.85)',
                  boxShadow: isPlaying
                    ? `0 24px 48px -12px color-mix(in srgb, ${ambientPalette[0]} 40%, rgba(0,0,0,0.42))`
                    : '0 8px 20px -8px rgba(0,0,0,0.22)',
                  transition:
                    'transform 360ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 360ms ease, border-color 300ms ease',
                }}
              >
                {activeBook.coverUrl ? (
                  <img
                    src={activeBook.coverUrl}
                    alt={activeBook.title}
                    draggable={false}
                    className="w-full h-full object-cover select-none"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <BookCover
                      title={activeBook.title}
                      author={activeBook.author}
                      palette={activeBook.coverPalette}
                      size="lg"
                    />
                  </div>
                )}
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 py-1.5 text-[10px] font-medium text-white bg-black/45 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  {isPodcast ? t('player.tapToViewShownotes') : t('player.tapToViewTranscript')}
                </span>
              </button>
            </div>
          </div>

          {/* 2. Title + Subtitle / Chapter (Podcast prioritizes episode title with 2-line clamp) */}
          <div className="w-full text-center space-y-1 shrink-0 mt-1">
            <h2
              className={`font-serif-editorial text-lg sm:text-xl font-bold leading-snug ${
                isPodcast ? 'line-clamp-2' : 'line-clamp-1'
              }`}
            >
              {isPodcast ? activeChapter.title : activeBook.title}
            </h2>
            <p className="text-xs sm:text-sm truncate" style={{ color: 'var(--text-secondary)' }}>
              {isPodcast
                ? `${activeBook.title}${activeBook.author ? ` · ${activeBook.author}` : ''}`
                : `${activeChapter.title}${activeBook.author ? ` · ${activeBook.author}` : ''}`}
            </p>
            {boundPreset && mode === 'tts' && (
              <div className="flex justify-center pt-0.5">
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                >
                  <Sparkles className="w-2.5 h-2.5" />
                  <span>{t('player.voiceBound', { name: boundPreset.name })}</span>
                </span>
              </div>
            )}
          </div>

          {/* 3. Minimal 1–2 Line Subtitle / Shownotes Preview (Tap to expand full text) */}
          <button
            type="button"
            onClick={() => toggleCoverPanel('transcript')}
            className="group/preview w-full my-2 px-3.5 py-2 rounded-xl border text-left cursor-pointer hover:bg-[var(--bg-elevated)] hover:border-[var(--accent)] transition-colors shrink-0 min-h-[44px] flex items-center justify-between gap-2"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--bg-surface) 75%, transparent)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <span
              className="text-xs leading-relaxed line-clamp-2 flex-1 text-center"
              style={{ color: currentPreviewLine ? 'var(--text-primary)' : 'var(--text-muted)' }}
            >
              {currentPreviewLine ||
                (isPodcast ? t('player.tapToViewShownotes') : t('player.tapToViewTranscript'))}
            </span>
            <ChevronRight
              aria-hidden="true"
              className="w-4 h-4 shrink-0 opacity-55 group-hover/preview:opacity-100 group-hover/preview:translate-x-0.5 transition-all"
              style={{ color: 'var(--text-muted)' }}
            />
          </button>

          {/* Error Banner (compact) */}
          {playerError && (
            <div
              role="alert"
              className="w-full mb-2 px-3 py-1.5 rounded-xl text-xs flex items-center gap-2 border shrink-0"
              style={{
                backgroundColor: 'rgba(200, 90, 50, 0.1)',
                borderColor: 'rgba(200, 90, 50, 0.35)',
                color: 'var(--text-primary)',
              }}
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[var(--accent-text)]" />
              <div className="flex-1 truncate">{playerError}</div>
            </div>
          )}

          {/* 4. Unified Progress Bar (with Channel Accent Color & Bookmark Pins) */}
          <div className="w-full shrink-0 my-1.5">
            {mode === 'audio' ? (
              <PlayerAudioScrubber
                onSeek={seekAudio}
                ariaLabel={t('player.audioProgressAria')}
                accentColor={isPodcast ? 'var(--brand-terracotta)' : 'var(--accent)'}
                notes={bookNotes}
                chapterIndex={activeChapterIndex}
                emptyExcerptLabel={t('player.bookmarkPinNoExcerpt')}
                getPinTitle={(pin) =>
                  t('player.bookmarkPinTitle', {
                    time: pin.timeLabel,
                    text: (pin.note || pin.excerpt || '').slice(0, 40),
                  })
                }
              />
            ) : (
              <>
                <InteractiveScrubber
                  value={currentSentenceIndex}
                  max={Math.max(1, sentences.length - 1)}
                  step={1}
                  ariaLabel={t('player.ttsProgressAria')}
                  accentColor={isPodcast ? 'var(--brand-terracotta)' : 'var(--accent)'}
                  formatTooltip={(val) =>
                    t('player.lineOf', {
                      current: sentences.length > 0 ? Math.round(val) + 1 : 0,
                      total: sentences.length,
                    })
                  }
                  onChange={(next) => jumpToSentence(Math.round(next), isPlaying)}
                  overlay={
                    <ScrubberBookmarkPins
                      pins={ttsPins}
                      onSelectPin={(pin) => jumpToSentence(pin.targetSentenceIndex, isPlaying)}
                      emptyExcerptLabel={t('player.bookmarkPinNoExcerpt')}
                      getPinTitle={(pin) =>
                        t('player.bookmarkPinSentenceTitle', {
                          sentence: pin.targetSentenceIndex + 1,
                          text: (pin.note || pin.excerpt || '').slice(0, 40),
                        })
                      }
                    />
                  }
                />
                <div
                  className="flex justify-between text-xs mt-1 font-tabular"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span>
                    {t('player.lineOf', {
                      current: sentences.length > 0 ? currentSentenceIndex + 1 : 0,
                      total: sentences.length,
                    })}
                  </span>
                  <span>
                    {t('player.estPrefix')}
                    {formatDurationHuman(activeChapter.durationSec ?? 0, resolvedLocale)}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* 5. Centered Primary Transport Controls (Desktop adds Prev/Next Chapter + Volume) */}
          <div className="flex items-center justify-center gap-4 sm:gap-6 my-2 shrink-0">
            {activeBook.chapters.length > 1 && (
              <button
                type="button"
                disabled={activeChapterIndex <= 0}
                onClick={() => {
                  triggerHaptic('light');
                  selectChapter(Math.max(0, activeChapterIndex - 1), isPlaying);
                }}
                title={t('player.prevChapter')}
                aria-label={t('player.prevChapter')}
                className="hidden lg:flex items-center justify-center w-10 h-10 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                style={{ color: 'var(--text-secondary)' }}
              >
                <SkipBack className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                skipBy(-skipBackSec);
              }}
              title={mode === 'audio' ? t('player.rewindSec', { sec: skipBackSec }) : t('player.prevSentence')}
              aria-label={mode === 'audio' ? t('player.rewindSec', { sec: skipBackSec }) : t('player.prevSentence')}
              className="flex flex-col items-center justify-center min-w-[48px] min-h-[48px] rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <RotateCcw className="w-6 h-6" />
              <span className="text-[10px] font-semibold font-tabular -mt-0.5">
                {mode === 'audio' ? `${skipBackSec}s` : t('player.prevSentenceShort')}
              </span>
            </button>

            <button
              type="button"
              disabled={isLoadingChapter}
              onClick={() => {
                triggerHaptic('medium');
                togglePlay();
              }}
              className="flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 rounded-full text-white shadow-lg hover:scale-105 active:scale-95 transition-transform cursor-pointer disabled:opacity-60"
              style={{
                backgroundColor: isPodcast ? 'var(--brand-terracotta)' : 'var(--accent)',
              }}
              aria-label={isPlaying ? t('player.pausePlaybackAria') : t('player.startPlaybackAria')}
            >
              {isLoadingChapter ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-7 h-7 fill-current" />
              ) : (
                <Play className="w-7 h-7 fill-current ml-1" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                skipBy(skipForwardSec);
              }}
              title={mode === 'audio' ? t('player.forwardSec', { sec: skipForwardSec }) : t('player.nextSentence')}
              aria-label={mode === 'audio' ? t('player.forwardSec', { sec: skipForwardSec }) : t('player.nextSentence')}
              className="flex flex-col items-center justify-center min-w-[48px] min-h-[48px] rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <RotateCw className="w-6 h-6" />
              <span className="text-[10px] font-semibold font-tabular -mt-0.5">
                {mode === 'audio' ? `${skipForwardSec}s` : t('player.nextSentenceShort')}
              </span>
            </button>

            {activeBook.chapters.length > 1 && (
              <button
                type="button"
                disabled={activeChapterIndex >= activeBook.chapters.length - 1}
                onClick={() => {
                  triggerHaptic('light');
                  selectChapter(
                    Math.min(activeBook.chapters.length - 1, activeChapterIndex + 1),
                    isPlaying
                  );
                }}
                title={t('player.nextChapter')}
                aria-label={t('player.nextChapter')}
                className="hidden lg:flex items-center justify-center w-10 h-10 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                style={{ color: 'var(--text-secondary)' }}
              >
                <SkipForward className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Desktop Volume Slider */}
          <div className="hidden lg:flex items-center gap-2.5 w-full max-w-[240px] mx-auto mb-1.5 shrink-0">
            <button
              type="button"
              onClick={() => updateSettings({ volume: settings.volume > 0 ? 0 : 0.9 })}
              aria-label={t('player.muteAria')}
              className="flex items-center justify-center w-7 h-7 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer shrink-0"
              style={{ color: 'var(--text-secondary)' }}
            >
              {settings.volume === 0 ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.volume}
              onChange={(e) => updateSettings({ volume: Number(e.target.value) })}
              aria-label={t('player.volumeAria')}
              className="flex-1 echo-slider cursor-pointer"
            />
            <span
              className="text-[11px] font-tabular w-8 text-right shrink-0"
              style={{ color: 'var(--text-muted)' }}
            >
              {Math.round(settings.volume * 100)}%
            </span>
          </div>

          {/* Inline Popover Sheet (Speed / Sleep / Podcast Skip Intro-Outro) */}
          {openPopover !== 'none' && (
            <div className="w-full shrink-0 mb-2 max-h-[28dvh] overflow-y-auto">
              <Suspense fallback={null}>
                <PlayerControlSheets
                  openPopover={openPopover}
                  mode={mode}
                  rateOptions={rateOptions}
                  activeRate={activeRate}
                  bookSavedRate={bookSavedRate}
                  hasCustomBookRate={hasCustomBookRate}
                  defaultRate={defaultRate}
                  autoRampBonus={autoRampBonus ?? 0}
                  sleepPresets={SLEEP_PRESETS}
                  sleepTimer={sleepTimer}
                  settings={settings}
                  bookBoundVoiceId={activeBook?.boundVoiceId}
                  availableVoices={availableVoices}
                  groupedVoices={groupedVoices}
                  isCurrentAudioCorsSafe={isCurrentAudioCorsSafe}
                  abLoop={abLoop}
                  t={t}
                  onSetRate={handleSetRate}
                  onResetBookRate={handleResetBookRate}
                  onRememberBookVoice={(nextVoice) => {
                    if (!activeBook) return;
                    updateBookMeta(activeBook.id, { boundVoiceId: nextVoice || undefined });
                    if (nextVoice) {
                      const matched = availableVoices.find((v) => v.voiceURI === nextVoice);
                      showToast(
                        t('reader.bookVoiceRemembered', { voice: matched?.name || nextVoice }),
                        'info'
                      );
                    }
                  }}
                  onUpdateSettings={updateSettings}
                  onSetSleepTimer={setSleepTimer}
                  onSetLoopPointA={setLoopPointA}
                  onSetLoopPointB={setLoopPointB}
                  onClearAbLoop={clearAbLoop}
                />
              </Suspense>
            </div>
          )}

          {showPodcastSkipSheet && isPodcast && (
            <div
              className="w-full shrink-0 mb-2 p-3 rounded-2xl border space-y-2 text-xs"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {t('player.podcastSkipSheetTitle')}
                </span>
                <button
                  type="button"
                  onClick={() => setShowPodcastSkipSheet(false)}
                  aria-label={t('chapEd.close')}
                  className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {(['intro', 'outro'] as const).map((edge) => {
                const curSec =
                  edge === 'intro' ? (activeBook.skipIntroSec ?? 0) : (activeBook.skipOutroSec ?? 0);
                return (
                  <div key={edge} className="flex flex-wrap items-center gap-1.5">
                    <span className="w-14 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                      {edge === 'intro'
                        ? t('podcasts.skipIntroLabel')
                        : t('podcasts.skipOutroLabel')}
                    </span>
                    {[0, 15, 30, 60].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        aria-pressed={curSec === sec}
                        onClick={() => {
                          const nextIntro =
                            edge === 'intro' ? sec : (activeBook.skipIntroSec ?? 0);
                          const nextOutro =
                            edge === 'outro' ? sec : (activeBook.skipOutroSec ?? 0);
                          updateBookMeta(activeBook.id, {
                            skipIntroSec: nextIntro,
                            skipOutroSec: nextOutro,
                          });
                          showToast(
                            t('podcasts.skipSavedToast', {
                              title: activeBook.title,
                              intro: nextIntro,
                              outro: nextOutro,
                            }),
                            'success'
                          );
                        }}
                        className="px-2.5 py-1 rounded-lg border font-tabular cursor-pointer"
                        style={
                          curSec === sec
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
                        {sec}s
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          )}

          {/* 6. Unified Bottom Single-Row 5-Icon Toolbar (strictly 5 items, >=44px hit targets) */}
          <div
            className="w-full grid grid-cols-5 gap-1 pt-2 border-t shrink-0"
            style={{ borderColor: 'color-mix(in srgb, var(--border-subtle) 75%, transparent)' }}
          >
            {/* Slot 1: Speed */}
            <button
              type="button"
              aria-haspopup="true"
              aria-expanded={openPopover === 'speed'}
              onClick={() => {
                setShowPodcastSkipSheet(false);
                setOpenPopover((p) => (p === 'speed' ? 'none' : 'speed'));
              }}
              className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl text-[10px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{
                color: openPopover === 'speed' ? 'var(--accent-text)' : 'var(--text-secondary)',
              }}
            >
              <Gauge className="w-4 h-4" />
              <span className="font-tabular truncate max-w-full">{activeRate}x</span>
            </button>

            {/* Slot 2: Chapters (Audiobook) OR Skip Intro/Outro (Podcast) */}
            {isPodcast ? (
              <button
                type="button"
                aria-haspopup="true"
                aria-expanded={showPodcastSkipSheet}
                onClick={() => {
                  setOpenPopover('none');
                  setShowPodcastSkipSheet((v) => !v);
                }}
                className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl text-[10px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                style={{
                  color:
                    showPodcastSkipSheet ||
                    (activeBook.skipIntroSec ?? 0) > 0 ||
                    (activeBook.skipOutroSec ?? 0) > 0
                      ? 'var(--accent-text)'
                      : 'var(--text-secondary)',
                }}
              >
                <Scissors className="w-4 h-4" />
                <span className="truncate max-w-full">{t('player.toolSkipIntroOutro')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openPanelWithTab('chapters')}
                className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl text-[10px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                style={{ color: 'var(--text-secondary)' }}
              >
                <ListMusic className="w-4 h-4" />
                <span className="truncate max-w-full">{t('player.toolChapters')}</span>
              </button>
            )}

            {/* Slot 3: Transcript / Shownotes */}
            <button
              type="button"
              onClick={() => openPanelWithTab('transcript')}
              className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl text-[10px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{ color: 'var(--text-secondary)' }}
            >
              <FileText className="w-4 h-4" />
              <span className="truncate max-w-full">
                {isPodcast ? t('player.toolShownotes') : t('player.toolTranscript')}
              </span>
            </button>

            {/* Slot 4: Sleep Timer */}
            <button
              type="button"
              aria-haspopup="true"
              aria-expanded={openPopover === 'sleep'}
              onClick={() => {
                setShowPodcastSkipSheet(false);
                setOpenPopover((p) => (p === 'sleep' ? 'none' : 'sleep'));
              }}
              className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl text-[10px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{
                color:
                  sleepTimer.type !== 'off' || openPopover === 'sleep'
                    ? 'var(--accent-text)'
                    : 'var(--text-secondary)',
              }}
            >
              <Moon className="w-4 h-4" />
              <span className="truncate max-w-full">
                {sleepTimer.type === 'minutes' ? (
                  <PlayerSleepCountdownLabel fallbackLabel={t('player.toolSleep')} />
                ) : (
                  t('player.toolSleep')
                )}
              </span>
            </button>

            {/* Slot 5: Bookmark (Audiobook) OR Timestamp Note (Podcast) */}
            <button
              type="button"
              onClick={handleQuickTimestampNote}
              className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl text-[10px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{ color: 'var(--text-secondary)' }}
            >
              <BookmarkPlus className="w-4 h-4" />
              <span className="truncate max-w-full">
                {isPodcast ? t('player.toolTimestampNote') : t('player.toolBookmark')}
              </span>
            </button>
          </div>
        </div>
        {/* Right Column: Persistent Switchable Transcript / Chapters / Notes Panel on lg+, Full-stage on <lg */}
        <section
          className={`${
            stageView === 'panel' ? 'flex' : 'hidden lg:flex'
          } flex-col h-full min-h-0 w-full rounded-2xl border overflow-hidden backdrop-blur-md`}
          style={{
            backgroundColor: 'color-mix(in srgb, var(--bg-surface) 84%, transparent)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {/* Sub-Tabs Bar + Back to Cover */}
          <div
            className="flex flex-wrap items-center justify-between px-3.5 sm:px-6 py-2 border-b shrink-0 gap-2"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0" role="tablist">
              {(
                [
                  { id: 'transcript', label: t('player.tabTranscript'), icon: FileText },
                  { id: 'chapters', label: `${t('player.tabChapters')} (${activeBook.chapters.length})`, icon: ListMusic },
                  { id: 'search', label: t('player.tabSearch'), icon: Search },
                  { id: 'queue', label: `${t('player.tabQueue')} (${playQueue.length})`, icon: ListOrdered },
                  { id: 'notes', label: `${t('player.tabNotes')} (${bookNotes.length})`, icon: Bookmark },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = panelTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPanelTab(tab.id)}
                    className="relative inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors whitespace-nowrap hover:bg-[var(--bg-elevated)]"
                    style={
                      active
                        ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)', fontWeight: 600 }
                        : { color: 'var(--text-secondary)' }
                    }
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {panelTab === 'transcript' && sentences.length > 0 && (
                <div
                  className="inline-flex items-center rounded-lg border p-0.5"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <Type className="w-3 h-3 mx-1" style={{ color: 'var(--text-muted)' }} />
                  {(['sm', 'md', 'lg', 'xl'] as TranscriptFontSize[]).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      aria-pressed={settings.transcriptFontSize === sz}
                      onClick={() => updateSettings({ transcriptFontSize: sz })}
                      className="px-1.5 py-0.5 rounded text-[10px] uppercase cursor-pointer"
                      style={
                        settings.transcriptFontSize === sz
                          ? { backgroundColor: 'var(--accent)', color: '#fff' }
                          : { color: 'var(--text-secondary)' }
                      }
                    >
                      {sz === 'sm' ? t('player.fontSm') : sz === 'md' ? t('player.fontMd') : sz === 'lg' ? t('player.fontLg') : t('player.fontXl')}
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => setStageView('cover')}
                className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <span>{t('player.backToCover')}</span>
              </button>
            </div>
          </div>

          {/* Scrollable Panel Body */}
          <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-7 py-4">
            {panelTab === 'transcript' && (
              <PlayerTranscriptPane
                sentences={sentences}
                renderedSentences={renderedSentences}
                winStart={winStart}
                winEnd={winEnd}
                isWindowed={isWindowed}
                currentSentenceIndex={currentSentenceIndex}
                mode={mode}
                abLoop={abLoop}
                fontSize={settings.transcriptFontSize}
                activeSentenceRef={activeSentenceRef}
                locale={resolvedLocale}
                onShowFull={handleShowFullTranscript}
                onShiftWindow={setWindowAnchor}
                onJumpSentence={handleJumpSentence}
                onBookmarkSentence={handleBookmarkSentence}
                onShareQuote={handleShareQuote}
              />
            )}

            {panelTab === 'chapters' && (
              <Suspense fallback={null}>
                <PlayerChaptersPane
                  book={activeBook}
                  activeChapterIndex={activeChapterIndex}
                  isPlaying={isPlaying}
                  chapterQuery={chapterQuery}
                  chapterDesc={chapterDesc}
                  visibleChapters={visibleChapters}
                  cachingChapterKey={cachingChapterKey}
                  activeChapterBtnRef={activeChapterBtnRef}
                  locale={resolvedLocale}
                  onQueryChange={setChapterQuery}
                  onToggleDesc={handleToggleChapterDesc}
                  onScrollToCurrent={scrollToCurrentChapter}
                  onSelectChapter={(idx) => {
                    handleSelectChapter(idx);
                    setStageView('cover');
                  }}
                  onCacheChapter={handleCacheChapter}
                />
              </Suspense>
            )}

            {panelTab === 'search' && (
              <Suspense fallback={null}>
                <PlayerSearchPane
                  book={activeBook}
                  query={fullTextQuery}
                  isSearching={isSearchingBook}
                  hasSearched={hasSearchedBook}
                  hits={searchHits}
                  locale={resolvedLocale}
                  onQueryChange={setFullTextQuery}
                  onSubmit={handleSubmitInBookSearch}
                  onJumpHit={handleJumpSearchHit}
                />
              </Suspense>
            )}

            {panelTab === 'queue' && (
              <Suspense fallback={null}>
                <PlayerQueuePane
                  books={books}
                  playQueue={playQueue}
                  locale={resolvedLocale}
                  onPlayItem={playQueueItem}
                  onMoveItem={moveQueueItem}
                  onRemoveItem={removeFromQueue}
                  onClearQueue={clearQueue}
                />
              </Suspense>
            )}

            {panelTab === 'notes' && (
              <Suspense fallback={null}>
                <PlayerNotesPane
                  notes={bookNotes}
                  locale={resolvedLocale}
                  onOpenQuickNote={handleOpenQuickNote}
                  onJumpNote={jumpToNote}
                  onDeleteNote={deleteNote}
                  onShareNote={handleShareNote}
                />
              </Suspense>
            )}
          </div>

          {/* Compact Docked Transport Bar in Mobile Panel Mode */}
          <div
            className="flex lg:hidden items-center justify-between gap-3 px-4 sm:px-6 py-2.5 border-t shrink-0"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <button
              type="button"
              onClick={() => setStageView('cover')}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{activeBook.title}</div>
                <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                  {activeChapter.title}
                </div>
              </div>
            </button>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => skipBy(-skipBackSec)}
                aria-label={t('player.rewindSec', { sec: skipBackSec })}
                className="flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? t('player.pausePlaybackAria') : t('player.startPlaybackAria')}
                className="flex items-center justify-center w-11 h-11 rounded-full text-white cursor-pointer"
                style={{ backgroundColor: isPodcast ? 'var(--brand-terracotta)' : 'var(--accent)' }}
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => skipBy(skipForwardSec)}
                aria-label={t('player.forwardSec', { sec: skipForwardSec })}
                className="flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      </div>
      {quoteCardPayload && (
        <Suspense fallback={null}>
          <QuoteCardModal
            payload={quoteCardPayload}
            onClose={handleCloseQuoteCard}
          />
        </Suspense>
      )}
      {driveModeOpen && (
        <Suspense fallback={null}>
          <BookDriveModeBridge
            kind={isPodcast ? 'podcast' : 'audiobook'}
            title={activeBook.title}
            subtitle={activeChapter.title}
            isPlaying={isPlaying}
            skipBackSec={skipBackSec}
            skipForwardSec={skipForwardSec}
            onTogglePlay={togglePlay}
            onRewind={() => skipBy(-skipBackSec)}
            onForward={() => skipBy(skipForwardSec)}
            onClose={() => setDriveModeOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
};

const BookDriveModeBridge: React.FC<{
  kind: 'audiobook' | 'podcast';
  title: string;
  subtitle: string;
  isPlaying: boolean;
  skipBackSec: number;
  skipForwardSec: number;
  onTogglePlay: () => void;
  onRewind: () => void;
  onForward: () => void;
  onClose: () => void;
}> = ({
  kind,
  title,
  subtitle,
  isPlaying,
  skipBackSec,
  skipForwardSec,
  onTogglePlay,
  onRewind,
  onForward,
  onClose,
}) => {
  const { currentTime, duration } = usePlaybackProgress();
  return (
    <DriveModeModal
      open
      kind={kind}
      title={title}
      subtitle={subtitle}
      isPlaying={isPlaying}
      currentTime={currentTime}
      duration={duration}
      skipBackSec={skipBackSec}
      skipForwardSec={skipForwardSec}
      onTogglePlay={onTogglePlay}
      onPrevOrRewind={onRewind}
      onNextOrForward={onForward}
      onClose={onClose}
    />
  );
};
