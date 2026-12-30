import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AudioLines,
  Bookmark,
  FileText,
  Gauge,
  ListMusic,
  ListOrdered,
  Loader2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Search,
  SkipBack,
  SkipForward,
  Sparkles,
  Type,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { resolveEffectiveBookRates } from '../context/bookSpeedHelpers';
import {
  usePlaybackProgress,
  usePlaybackSentenceIndex,
} from '../context/PlaybackProgressContext';
import { BookCover } from './BookCover';
import { AudioSpectrumBar } from './AudioSpectrumBar';
import { QuoteCardModal, type QuoteCardPayload } from './QuoteCardModal';
import { PlayerTranscriptPane } from './player/PlayerTranscriptPane';
import { PlayerTopBar } from './player/PlayerTopBar';
import { PlayerChaptersPane } from './player/PlayerChaptersPane';
import { PlayerSearchPane, type InBookSearchHit } from './player/PlayerSearchPane';
import { PlayerQueuePane } from './player/PlayerQueuePane';
import { PlayerNotesPane } from './player/PlayerNotesPane';
import { PlayerControlSheets } from './player/PlayerControlSheets';
import {
  type BookmarkPinMarker,
  computeBookmarkPinPositions,
} from '../utils/audioPlaybackHelpers';
import { formatDurationHuman, formatTime, splitIntoSentences } from '../utils/format';
import { loadBookChapterTexts } from '../studio/audiobookBuilder';
import type { BookmarkNote, TranscriptFontSize } from '../types/book';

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
  notes: ReadonlyArray<BookmarkNote>;
  chapterIndex: number;
  getPinTitle: (pin: BookmarkPinMarker) => string;
  emptyExcerptLabel: string;
}> = ({ onSeek, ariaLabel, notes, chapterIndex, getPinTitle, emptyExcerptLabel }) => {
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
      <div className="relative flex items-center">
        <input
          type="range"
          min={0}
          max={maxDur}
          step={0.5}
          value={Math.min(currentTime, maxDur)}
          onChange={(e) => onSeek(Number(e.target.value))}
          className="echo-slider w-full"
          aria-label={ariaLabel}
        />
        <ScrubberBookmarkPins
          pins={pins}
          onSelectPin={(pin) => onSeek(pin.targetSec)}
          getPinTitle={getPinTitle}
          emptyExcerptLabel={emptyExcerptLabel}
        />
      </div>
      <div
        className="flex justify-between text-xs mt-1.5 font-mono font-tabular"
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
    nextChapter,
    prevChapter,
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
  const [openPopover, setOpenPopover] = useState<'none' | 'speed' | 'sleep' | 'voice' | 'fx'>('none');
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

  useEffect(() => {
    setChapterQuery('');
    setChapterDesc(false);
    setFullTextQuery('');
    setSearchHits([]);
    setHasSearchedBook(false);
  }, [activeBook?.id]);

  // Keyboard ergonomics inside immersive player workspace (panels 1-5, S sleep, V voice, R reader, L favorite, Esc popover)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openPopover !== 'none') {
        e.preventDefault();
        e.stopPropagation();
        setOpenPopover('none');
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
      if (document.querySelector('[role="dialog"]')) return;

      const k = e.key.toLowerCase();
      if (k === '1') {
        e.preventDefault();
        setPanelTab('transcript');
      } else if (k === '2') {
        e.preventDefault();
        setPanelTab('chapters');
      } else if (k === '3') {
        e.preventDefault();
        setPanelTab('search');
      } else if (k === '4') {
        e.preventDefault();
        setPanelTab('queue');
      } else if (k === '5') {
        e.preventDefault();
        setPanelTab('notes');
      } else if (k === 's') {
        e.preventDefault();
        setOpenPopover((prev) => (prev === 'sleep' ? 'none' : 'sleep'));
      } else if (k === 'v' && mode === 'tts') {
        e.preventDefault();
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
  }, [openPopover, mode, canUseTts, activeBook?.id, openBookReader, toggleFavorite]);

  useEffect(() => {
    setShowFullTranscript(false);
    setWindowAnchor(currentSentenceIndex);
  }, [activeBook?.id, activeChapterIndex]);

  useEffect(() => {
    // Switching books clears stale chapter filter, in-book search hits, and cancels any in-flight search
    searchRunIdRef.current += 1;
    setChapterQuery('');
    setFullTextQuery('');
    setSearchHits([]);
    setHasSearchedBook(false);
    setIsSearchingBook(false);
    setOpenPopover('none');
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
  const isFxActive =
    (mode === 'audio' && (settings.voiceBoost || settings.trimSilence)) ||
    abLoop.active ||
    abLoop.a !== null;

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

  return (
    <div
      className={
        variant === 'modal'
          ? 'fixed inset-0 z-50 flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]'
          : 'relative flex flex-col h-[calc(100dvh-8.5rem-env(safe-area-inset-bottom))] md:h-[calc(100dvh-3rem)] rounded-3xl border overflow-hidden'
      }
      style={{
        backgroundColor: 'var(--bg-app)',
        color: 'var(--text-primary)',
        borderColor: variant === 'page' ? 'var(--border-subtle)' : undefined,
        boxShadow: variant === 'page' ? 'var(--shadow-card)' : undefined,
      }}
    >
      {/* Full-bleed Ambient Cover-Palette Lighting Layer */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-700"
        style={{
          opacity: isPlaying ? 0.95 : 0.45,
          background: `radial-gradient(ellipse 68% 58% at 22% 36%, ${activeBook.coverPalette[0]}29, transparent 72%), radial-gradient(ellipse 52% 48% at 78% 72%, ${activeBook.coverPalette[1]}20, transparent 72%)`,
        }}
      />
      {/* Top Bar */}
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

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
        {/* Left: Vinyl Cover & Core Playback Console */}
        <section
          className="lg:col-span-5 flex flex-col items-center justify-center px-4 sm:px-5 py-3 xl:py-4 lg:border-r relative overflow-y-auto"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {/* Vinyl Disc + Book Cover Art */}
          <div className="relative flex items-center justify-center mb-2.5 xl:mb-4 scale-90 lg:scale-95 xl:scale-100 origin-center">
            <div
              className={`hidden sm:flex items-center justify-center w-44 h-44 rounded-full -mr-32 translate-x-9 transition-transform duration-500 ${
                isPlaying
                  ? 'translate-x-12 animate-vinyl-spin'
                  : 'animate-vinyl-spin animate-vinyl-paused'
              }`}
              style={{
                background:
                  'radial-gradient(circle at center, #2d2a26 0%, #171513 24%, #25221e 25%, #12110f 48%, #221f1c 50%, #141210 100%)',
                boxShadow: '0 10px 30px rgba(0,0,0,0.28)',
              }}
              aria-hidden="true"
            >
              <div
                className="w-14 h-14 rounded-full flex items-center justify-center"
                style={{ backgroundColor: activeBook.coverPalette[0] }}
              >
                <div className="w-3.5 h-3.5 rounded-full bg-[#F7F3EB]" />
              </div>
            </div>

            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-8 rounded-full blur-3xl transition-opacity duration-700"
              style={{
                background: `radial-gradient(circle at 40% 40%, ${activeBook.coverPalette[0]}40, transparent 65%), radial-gradient(circle at 75% 75%, color-mix(in srgb, var(--brand-coral) 18%, transparent), transparent 60%)`,
                opacity: isPlaying ? 0.9 : 0.4,
              }}
            />
            <div className="relative z-10">
              <BookCover
                title={activeBook.title}
                author={activeBook.author}
                coverUrl={activeBook.coverUrl}
                palette={activeBook.coverPalette}
                size="lg"
              />
            </div>
          </div>

          {/* Title & Meta */}
          <div className="text-center max-w-md w-full mb-2.5 xl:mb-4">
            <h2 className="font-serif-editorial text-lg sm:text-xl xl:text-2xl font-bold leading-tight">
              {activeBook.title}
            </h2>
            <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              {activeBook.author}
              {activeBook.narrator ? ` · ${activeBook.narrator}` : ''}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-1.5 mt-2">
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium"
                style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
              >
                <span>
                  {t('player.chapterOf', { current: activeChapterIndex + 1, total: activeBook.chapters.length })}
                </span>
                <span className="opacity-40">|</span>
                <span className="truncate max-w-[200px]">{activeChapter.title}</span>
              </span>
              {boundPreset && mode === 'tts' && (
                <span
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>{t('player.voiceBound', { name: boundPreset.name })}</span>
                </span>
              )}
            </div>
          </div>

          {/* Error Banner */}
          {playerError && (
            <div
              role="alert"
              className="w-full max-w-md mb-4 px-3.5 py-2.5 rounded-xl text-xs flex items-start gap-2 border"
              style={{
                backgroundColor: 'rgba(200, 90, 50, 0.1)',
                borderColor: 'rgba(200, 90, 50, 0.35)',
                color: 'var(--text-primary)',
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--accent-text)]" />
              <div className="flex-1 leading-relaxed">{playerError}</div>
            </div>
          )}

          {/* Live Acoustic Spectrum Visualizer */}
          <div className="mb-2 flex justify-center">
            <AudioSpectrumBar isPlaying={isPlaying} className="h-7 w-56 sm:w-64" />
          </div>

          {/* Scrubber / Sentence Progress Bar */}
          <div className="w-full max-w-md mb-2.5 xl:mb-4">
            {mode === 'audio' ? (
              <PlayerAudioScrubber
                onSeek={seekAudio}
                ariaLabel={t('player.audioProgressAria')}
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
                <div className="relative flex items-center">
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, sentences.length - 1)}
                    step={1}
                    value={currentSentenceIndex}
                    onChange={(e) => jumpToSentence(Number(e.target.value), isPlaying)}
                    className="echo-slider w-full"
                    aria-label={t('player.ttsProgressAria')}
                  />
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
                </div>
                <div
                  className="flex justify-between text-xs mt-1.5"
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

          {/* Primary Transport Controls */}
          <div className="flex items-center justify-center gap-2.5 sm:gap-4 xl:gap-5 mb-3 xl:mb-5">
            <button
              type="button"
              onClick={prevChapter}
              title={t('player.prevChapter')}
              aria-label={t('player.prevChapter')}
              className="p-2 sm:p-2.5 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <SkipBack className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => skipBy(-settings.skipBackSec)}
              title={mode === 'audio' ? t('player.rewindSec', { sec: settings.skipBackSec }) : t('player.prevSentence')}
              aria-label={mode === 'audio' ? t('player.rewindSec', { sec: settings.skipBackSec }) : t('player.prevSentence')}
              className="flex flex-col items-center justify-center w-11 h-11 xl:w-12 xl:h-12 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <RotateCcw className="w-5 h-5" />
              <span className="text-[9px] font-semibold -mt-0.5">
                {mode === 'audio' ? `${settings.skipBackSec}s` : t('player.prevSentenceShort')}
              </span>
            </button>

            <button
              type="button"
              disabled={isLoadingChapter}
              onClick={togglePlay}
              className="flex items-center justify-center w-14 h-14 xl:w-16 xl:h-16 rounded-full text-white shadow-lg hover:scale-105 active:scale-95 transition-transform cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--accent)' }}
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
              onClick={() => skipBy(settings.skipForwardSec)}
              title={mode === 'audio' ? t('player.forwardSec', { sec: settings.skipForwardSec }) : t('player.nextSentence')}
              aria-label={mode === 'audio' ? t('player.forwardSec', { sec: settings.skipForwardSec }) : t('player.nextSentence')}
              className="flex flex-col items-center justify-center w-12 h-12 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <RotateCw className="w-5 h-5" />
              <span className="text-[9px] font-semibold -mt-0.5">
                {mode === 'audio' ? `${settings.skipForwardSec}s` : t('player.nextSentenceShort')}
              </span>
            </button>

            <button
              type="button"
              onClick={nextChapter}
              title={t('player.nextChapter')}
              aria-label={t('player.nextChapter')}
              className="p-2.5 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <SkipForward className="w-5 h-5" />
            </button>
          </div>

          {/* Secondary Controls */}
          <div className="w-full max-w-md space-y-2 xl:space-y-3">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                aria-haspopup="true"
                aria-expanded={openPopover === 'speed'}
                onClick={() => setOpenPopover(openPopover === 'speed' ? 'none' : 'speed')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer transition-colors"
                style={{
                  backgroundColor:
                    openPopover === 'speed' || (autoRampBonus ?? 0) > 0
                      ? 'var(--accent-soft)'
                      : 'var(--bg-surface)',
                  borderColor:
                    openPopover === 'speed' || (autoRampBonus ?? 0) > 0
                      ? 'var(--accent)'
                      : 'var(--border-subtle)',
                  color:
                    openPopover === 'speed' || (autoRampBonus ?? 0) > 0
                      ? 'var(--accent)'
                      : 'var(--text-primary)',
                }}
              >
                <Gauge className="w-3.5 h-3.5" />
                <span className="font-tabular">{t('player.speedValue', { rate: activeRate })}</span>
              </button>

              <button
                type="button"
                aria-haspopup="true"
                aria-expanded={openPopover === 'sleep'}
                onClick={() => setOpenPopover(openPopover === 'sleep' ? 'none' : 'sleep')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer transition-colors"
                style={{
                  backgroundColor:
                    sleepTimer.type !== 'off' || openPopover === 'sleep'
                      ? 'var(--accent-soft)'
                      : 'var(--bg-surface)',
                  borderColor:
                    sleepTimer.type !== 'off' || openPopover === 'sleep'
                      ? 'var(--accent)'
                      : 'var(--border-subtle)',
                  color:
                    sleepTimer.type !== 'off' || openPopover === 'sleep'
                      ? 'var(--accent)'
                      : 'var(--text-primary)',
                }}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>
                  {sleepTimer.type === 'off' ? (
                    t('player.sleep')
                  ) : sleepTimer.type === 'end-of-chapter' ? (
                    t('player.endOfChapter')
                  ) : (
                    <PlayerSleepCountdownLabel fallbackLabel={t('player.timerActive')} />
                  )}
                </span>
              </button>

              {mode === 'tts' && (
                <button
                  type="button"
                  aria-haspopup="true"
                  aria-expanded={openPopover === 'voice'}
                  onClick={() => setOpenPopover(openPopover === 'voice' ? 'none' : 'voice')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer transition-colors"
                  style={{
                    backgroundColor:
                      openPopover === 'voice' ? 'var(--accent-soft)' : 'var(--bg-surface)',
                    borderColor:
                      openPopover === 'voice' ? 'var(--accent)' : 'var(--border-subtle)',
                    color: openPopover === 'voice' ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t('player.voice')}</span>
                </button>
              )}

              <button
                type="button"
                aria-haspopup="true"
                aria-expanded={openPopover === 'fx'}
                onClick={() => setOpenPopover(openPopover === 'fx' ? 'none' : 'fx')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer transition-colors"
                style={{
                  backgroundColor:
                    isFxActive || openPopover === 'fx'
                      ? 'var(--accent-soft)'
                      : 'var(--bg-surface)',
                  borderColor:
                    isFxActive || openPopover === 'fx'
                      ? 'var(--accent)'
                      : 'var(--border-subtle)',
                  color:
                    isFxActive || openPopover === 'fx' ? 'var(--accent)' : 'var(--text-primary)',
                }}
              >
                <AudioLines className="w-3.5 h-3.5" />
                <span>
                  {abLoop.active ? t('player.abActive') : t('player.fx')}
                </span>
              </button>
            </div>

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

            {/* Volume slider */}
            <div className="flex items-center gap-2.5 px-2 pt-1">
              <button
                type="button"
                onClick={() => updateSettings({ volume: settings.volume > 0 ? 0 : 0.9 })}
                className="cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
                aria-label={t('player.muteAria')}
              >
                {settings.volume === 0 ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.volume}
                onChange={(e) => updateSettings({ volume: Number(e.target.value) })}
                className="echo-slider flex-1"
                aria-label={t('player.volumeAria')}
              />
              <span
                className="text-[11px] font-mono w-8 text-right"
                style={{ color: 'var(--text-muted)' }}
              >
                {Math.round(settings.volume * 100)}%
              </span>
            </div>

            {/* Subtle desktop keyboard shortcut micro-hint */}
            <p
              className="hidden lg:block text-center text-[10.5px] pt-1 select-none"
              style={{ color: 'var(--text-muted)' }}
            >
              {t('player.shortcutsHint')}
            </p>
          </div>
        </section>

        {/* Right: Synced Transcript, Chapters, Play Queue & Book Notes */}
        <section
          className="relative z-10 lg:col-span-7 flex flex-col min-h-[380px] lg:min-h-0 overflow-hidden backdrop-blur-md"
          style={{ backgroundColor: 'color-mix(in srgb, var(--bg-surface) 86%, transparent)' }}
        >
          {/* Right Panel Tabs */}
          <div
            className="flex flex-wrap items-center justify-between px-3.5 sm:px-5 xl:px-6 py-2 xl:py-2.5 border-b shrink-0 gap-2"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-1 overflow-x-auto" role="tablist">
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
                    className="relative inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium cursor-pointer transition-colors whitespace-nowrap hover:bg-[var(--bg-elevated)]"
                    style={
                      active
                        ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)', fontWeight: 600 }
                        : { color: 'var(--text-secondary)' }
                    }
                  >
                    <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    <span>{tab.label}</span>
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0 left-3 right-3 h-[2px] rounded-full"
                        style={{ backgroundColor: 'var(--accent)' }}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {panelTab === 'transcript' && sentences.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateSettings({ autoScrollTranscript: !settings.autoScrollTranscript })
                  }
                  className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer"
                  style={{
                    borderColor: settings.autoScrollTranscript
                      ? 'var(--accent)'
                      : 'var(--border-subtle)',
                    color: settings.autoScrollTranscript ? 'var(--accent)' : 'var(--text-muted)',
                  }}
                >
                  {settings.autoScrollTranscript ? t('player.autoScrollOn') : t('player.autoScrollOff')}
                </button>
                <div
                  className="inline-flex items-center rounded-lg border p-0.5"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <Type className="w-3.5 h-3.5 mx-1.5" style={{ color: 'var(--text-muted)' }} />
                  {(['sm', 'md', 'lg', 'xl'] as TranscriptFontSize[]).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => updateSettings({ transcriptFontSize: sz })}
                      className="px-1.5 py-0.5 rounded text-[11px] uppercase cursor-pointer"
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
              </div>
            )}
          </div>

          {/* Right Panel Scroll Body (Modular Sub-Panes) */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-7 py-5">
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
                onSelectChapter={handleSelectChapter}
                onCacheChapter={handleCacheChapter}
              />
            )}

            {panelTab === 'search' && (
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
            )}

            {panelTab === 'queue' && (
              <PlayerQueuePane
                books={books}
                playQueue={playQueue}
                locale={resolvedLocale}
                onPlayItem={playQueueItem}
                onMoveItem={moveQueueItem}
                onRemoveItem={removeFromQueue}
                onClearQueue={clearQueue}
              />
            )}

            {panelTab === 'notes' && (
              <PlayerNotesPane
                notes={bookNotes}
                locale={resolvedLocale}
                onOpenQuickNote={handleOpenQuickNote}
                onJumpNote={jumpToNote}
                onDeleteNote={deleteNote}
                onShareNote={handleShareNote}
              />
            )}
          </div>
        </section>
      </div>
      <QuoteCardModal
        payload={quoteCardPayload}
        onClose={handleCloseQuoteCard}
      />
    </div>
  );
};
