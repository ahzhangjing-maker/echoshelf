import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Eraser,
  Gauge,
  Headphones,
  Highlighter,
  List,
  Loader2,
  LocateFixed,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Moon,
  Pause,
  Play,
  Quote,
  Search,
  Sparkles,
  Type,
  Volume2,
} from 'lucide-react';
import {
  ambientEngine,
  type AmbientPreset,
  loadAmbientPrefs,
  saveAmbientPrefs,
} from '../audio/ambientEngine';
import { useEchoShelf } from '../context/EchoShelfContext';
import {
  usePlaybackProgress,
  usePlaybackSentenceIndex,
} from '../context/PlaybackProgressContext';
import { loadBookChapterText, loadBookChapterTexts } from '../studio/audiobookBuilder';
import { copyTextToClipboard } from '../utils/exportHelper';
import { formatTime, splitIntoSentences } from '../utils/format';
import { QuoteCardModal, type QuoteCardPayload } from './QuoteCardModal';
import { AmbientSoundPopover } from './reader/AmbientSoundPopover';
import { ReaderDrawer, type ReaderSearchHit } from './reader/ReaderDrawer';
import { ReaderSelectionBar, type TextSelectionState } from './reader/ReaderSelectionBar';
import { ReaderSettingsPopover } from './reader/ReaderSettingsPopover';
import { convertChineseScript } from '../reader/chineseScript';
import type { I18nKey } from '../i18n';
import {
  clampReaderFontSize,
  computeCharsPerPage,
  consumePendingReaderJump,
  estimateReadingMinutes,
  exportHighlightsToMarkdown,
  findSpokenParagraphIndex,
  HIGHLIGHT_PALETTE,
  type HighlightColor,
  loadBookHighlights,
  loadReaderPosition,
  loadReaderPrefs,
  paginateParagraphs,
  READER_THEME_TOKENS,
  type ReaderTheme,
  type ReaderThemeTokens,
  READER_WIDTH_CLASS,
  type ReaderHighlight,
  type ReaderPrefs,
  removeParagraphHighlight,
  saveReaderPosition,
  saveReaderPrefs,
  setPendingCompanionPrompt,
  splitChapterParagraphs,
  updateHighlightNote,
  upsertParagraphHighlight,
} from '../reader/readerPrefs';

const HIGHLIGHT_OPTIONS: {
  color: HighlightColor;
  labelKey:
    | 'reader.highlightYellow'
    | 'reader.highlightGreen'
    | 'reader.highlightPink'
    | 'reader.highlightBlue';
}[] = [
  { color: 'yellow', labelKey: 'reader.highlightYellow' },
  { color: 'green', labelKey: 'reader.highlightGreen' },
  { color: 'pink', labelKey: 'reader.highlightPink' },
  { color: 'blue', labelKey: 'reader.highlightBlue' },
];

const ReaderAmbientSleepWatcher: React.FC<{ onExpire: () => void }> = ({ onExpire }) => {
  const { sleepRemainingSec } = usePlaybackProgress();
  useEffect(() => {
    if (sleepRemainingSec === 0) {
      onExpire();
    }
  }, [onExpire, sleepRemainingSec]);
  return null;
};

const ReaderSleepCountdown: React.FC = () => {
  const { sleepRemainingSec } = usePlaybackProgress();
  if (sleepRemainingSec === null || sleepRemainingSec <= 0) return null;
  return <span>{formatTime(sleepRemainingSec)}</span>;
};

interface ReaderParagraphRowProps {
  idx: number;
  para: string;
  selected: boolean;
  editingNote: boolean;
  isSpoken: boolean;
  hl?: ReaderHighlight;
  isNight: boolean;
  tokens: ReaderThemeTokens;
  noteDraft: string;
  chapterIndex: number;
  paragraphRefs: React.MutableRefObject<Record<number, HTMLDivElement | null>>;
  onSelectPara: (idx: number) => void;
  onOpenNoteEditor: (idx: number, existingNote: string) => void;
  onToggleNoteEditor: (idx: number, existingNote: string) => void;
  onChangeNoteDraft: (val: string) => void;
  onCancelNoteEditor: () => void;
  onSaveHighlightNote: (idx: number, para: string) => void;
  onHighlightParagraph: (idx: number, para: string, color: HighlightColor) => void;
  onRemoveHighlight: (chapterIndex: number, idx: number) => void;
  onSaveExcerpt: (para: string) => void;
  onOpenQuoteCard: (para: string) => void;
  onListenFromParagraph: (para: string) => void;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
}

const ReaderParagraphRow: React.FC<ReaderParagraphRowProps> = React.memo(
  ({
    idx,
    para,
    selected,
    editingNote,
    isSpoken,
    hl,
    isNight,
    tokens,
    noteDraft,
    chapterIndex,
    paragraphRefs,
    onSelectPara,
    onOpenNoteEditor,
    onToggleNoteEditor,
    onChangeNoteDraft,
    onCancelNoteEditor,
    onSaveHighlightNote,
    onHighlightParagraph,
    onRemoveHighlight,
    onSaveExcerpt,
    onOpenQuoteCard,
    onListenFromParagraph,
    t,
  }) => {
    const hlPal = hl ? HIGHLIGHT_PALETTE[hl.color] : null;
    const setRowRef = React.useCallback(
      (el: HTMLDivElement | null) => {
        paragraphRefs.current[idx] = el;
      },
      [idx, paragraphRefs]
    );
    return (
      <div
        ref={setRowRef}
        className={`group${selected || editingNote ? '' : ' echo-cv-paragraph'}`}
      >
        {isSpoken && (
          <div
            className="inline-flex items-center gap-1 px-2 py-0.5 mb-1 rounded-full text-[10px] font-sans font-medium"
            style={{ backgroundColor: tokens.accentSoft, color: 'var(--accent-text)' }}
          >
            <Volume2 className="w-3 h-3 animate-pulse" />
            <span>{t('reader.speakingNow')}</span>
          </div>
        )}
        <p
          onClick={() => {
            const selText = window.getSelection()?.toString().trim();
            if (selText && selText.length >= 4) return;
            onSelectPara(idx);
          }}
          className="rounded-xl px-3 py-1.5 -mx-3 cursor-pointer transition-colors"
          style={{
            backgroundColor: hlPal
              ? isNight
                ? hlPal.nightBg
                : hlPal.lightBg
              : isSpoken || selected
                ? tokens.accentSoft
                : 'transparent',
            borderLeft: isSpoken
              ? '3px solid var(--accent)'
              : hlPal
                ? `3px solid ${hlPal.border}`
                : undefined,
            textIndent: para.length > 40 ? '2em' : undefined,
          }}
        >
          {para}
        </p>

        {hl?.note && !editingNote && (
          <button
            type="button"
            onClick={() => onOpenNoteEditor(idx, hl.note ?? '')}
            className="mt-1.5 block w-full text-left rounded-xl px-3 py-2 text-xs font-sans leading-relaxed cursor-pointer transition-opacity hover:opacity-90"
            style={{
              backgroundColor: tokens.surface,
              color: tokens.text,
              border: `1px solid ${tokens.border}`,
              borderLeft: `3px solid ${hlPal?.border ?? 'var(--accent)'}`,
            }}
          >
            {hl.note}
          </button>
        )}

        {selected && (
          <div className="mt-1.5 mb-2 flex flex-wrap items-center gap-1.5 text-xs font-sans">
            <div
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border"
              style={{ backgroundColor: tokens.surface, borderColor: tokens.border }}
            >
              {HIGHLIGHT_OPTIONS.map((opt) => (
                <button
                  key={opt.color}
                  type="button"
                  onClick={() => onHighlightParagraph(idx, para, opt.color)}
                  title={t(opt.labelKey)}
                  aria-label={t(opt.labelKey)}
                  className="w-4 h-4 rounded-full cursor-pointer transition-transform hover:scale-125"
                  style={{
                    backgroundColor: HIGHLIGHT_PALETTE[opt.color].dot,
                    outline: hl?.color === opt.color ? `2px solid ${tokens.text}` : 'none',
                    outlineOffset: '1px',
                  }}
                />
              ))}
              {hl && (
                <button
                  type="button"
                  onClick={() => onRemoveHighlight(chapterIndex, idx)}
                  title={t('reader.highlightClear')}
                  aria-label={t('reader.highlightClear')}
                  className="p-0.5 ml-0.5 rounded cursor-pointer hover:opacity-75"
                  style={{ color: tokens.muted }}
                >
                  <Eraser className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => onToggleNoteEditor(idx, hl?.note ?? '')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer hover:opacity-85"
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.border,
                color: tokens.text,
              }}
            >
              <MessageSquarePlus className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>{hl?.note ? t('reader.editNote') : t('reader.addNote')}</span>
            </button>

            <button
              type="button"
              onClick={() => onSaveExcerpt(para)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer hover:opacity-85"
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.border,
                color: tokens.text,
              }}
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>{t('reader.saveExcerpt')}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenQuoteCard(para)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer hover:opacity-85"
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.border,
                color: tokens.text,
              }}
            >
              <Quote className="w-3.5 h-3.5 text-[var(--brand-coral)]" />
              <span>{t('reader.quoteCard')}</span>
            </button>

            <button
              type="button"
              onClick={() => onListenFromParagraph(para)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-white cursor-pointer hover:opacity-90"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>{t('reader.readFromHere')}</span>
            </button>
          </div>
        )}

        {editingNote && (
          <div
            className="mt-2 mb-3 rounded-xl border p-2.5 space-y-2 font-sans"
            style={{
              backgroundColor: tokens.surface,
              borderColor: tokens.border,
            }}
          >
            <textarea
              rows={2}
              value={noteDraft}
              onChange={(e) => onChangeNoteDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  onSaveHighlightNote(idx, para);
                }
              }}
              placeholder={t('reader.notePlaceholder')}
              className="w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none resize-none"
              style={{
                backgroundColor: tokens.bg,
                borderColor: tokens.border,
                color: tokens.text,
              }}
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onCancelNoteEditor}
                className="px-2.5 py-1 rounded-lg text-xs cursor-pointer hover:opacity-80"
                style={{ color: tokens.muted }}
              >
                {t('shelf.cancel')}
              </button>
              <button
                type="button"
                onClick={() => onSaveHighlightNote(idx, para)}
                className="px-3 py-1 rounded-lg text-xs font-medium text-white cursor-pointer hover:opacity-90"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {t('reader.saveNote')}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
);

export const BookReaderModal: React.FC = () => {
  const {
    books,
    activeBook,
    activeChapterIndex,
    mode,
    sentences,
    settings,
    sleepTimer,
    isPlaying,
    resolvedLocale,
    readerBookId,
    closeBookReader,
    openImmersivePlayer,
    setActiveTab,
    playBook,
    togglePlay,
    updateSettings,
    setSleepTimer,
    addNote,
    syncReadingProgress,
    showToast,
    t,
  } = useEchoShelf();
  const currentSentenceIndex = usePlaybackSentenceIndex();

  const book = useMemo(
    () => (readerBookId ? books.find((b) => b.id === readerBookId) ?? null : null),
    [books, readerBookId]
  );

  const [prefs, setPrefs] = useState<ReaderPrefs>(() => loadReaderPrefs());
  const [chapterIndex, setChapterIndex] = useState(0);
  const [rawText, setRawText] = useState('');
  const [loadingText, setLoadingText] = useState(false);
  const [scrollRatio, setScrollRatio] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
  const [showDrawer, setShowDrawer] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'toc' | 'highlights' | 'search'>('toc');
  const [tocQuery, setTocQuery] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchRan, setSearchRan] = useState(false);
  const [searchHits, setSearchHits] = useState<ReaderSearchHit[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [showAmbient, setShowAmbient] = useState(false);
  const [ambientPrefs, setAmbientPrefs] = useState(() => loadAmbientPrefs());
  const [chromeHidden, setChromeHidden] = useState(false);
  const [autoFollow, setAutoFollow] = useState(true);
  const [selectedParaIdx, setSelectedParaIdx] = useState<number | null>(null);
  const [editingNoteParaIdx, setEditingNoteParaIdx] = useState<number | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [highlights, setHighlights] = useState<ReaderHighlight[]>([]);
  const [quotePayload, setQuotePayload] = useState<QuoteCardPayload | null>(null);
  const [textSelection, setTextSelection] = useState<TextSelectionState | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const paragraphRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const pendingScrollRatioRef = useRef<number | null>(null);
  const pendingJumpParaRef = useRef<number | null>(null);
  const pendingEndPageRef = useRef<boolean>(false);
  const savePosTimerRef = useRef<number | null>(null);
  const searchRunIdRef = useRef<number>(0);
  const ratioRef = useRef<number>(0);
  const lastScrollPctRef = useRef<number>(-1);

  const updatePrefs = useCallback((patch: Partial<ReaderPrefs>) => {
    setPrefs((prev) => {
      const next: ReaderPrefs = {
        ...prev,
        ...patch,
        ...('theme' in patch && !('followAppTheme' in patch) ? { followAppTheme: false } : {}),
      };
      saveReaderPrefs(next);
      return next;
    });
  }, []);

  const handleSelectAmbient = useCallback((preset: AmbientPreset) => {
    setAmbientPrefs((prev) => {
      const next = { ...prev, preset };
      saveAmbientPrefs(next);
      ambientEngine.start(preset, next.volume);
      return next;
    });
  }, []);

  const handleChangeAmbientVolume = useCallback((volume: number) => {
    setAmbientPrefs((prev) => {
      const next = { ...prev, volume };
      saveAmbientPrefs(next);
      ambientEngine.setVolume(volume);
      return next;
    });
  }, []);

  // Stop ambient soundscape cleanly when closing reader or when sleep timer expires
  useEffect(() => {
    return () => {
      ambientEngine.stop();
    };
  }, []);

  const handleAmbientSleepExpire = useCallback(() => {
    ambientEngine.stop();
    setAmbientPrefs((prev) => (prev.preset === 'off' ? prev : { ...prev, preset: 'off' }));
  }, []);

  // Initialize chapter, saved position & highlights when opening a book
  useEffect(() => {
    if (!book) return;
    const jump = consumePendingReaderJump(book.id);
    const saved = loadReaderPosition(book.id);
    const maxIdx = Math.max(0, book.chapters.length - 1);
    const initialIdx = jump
      ? Math.min(maxIdx, jump.chapterIndex)
      : saved
        ? Math.min(maxIdx, saved.chapterIndex)
        : Math.min(maxIdx, book.progress.chapterIndex || 0);
    setChapterIndex(initialIdx);
    pendingScrollRatioRef.current = jump
      ? 0
      : saved && saved.chapterIndex === initialIdx
        ? saved.scrollRatio
        : 0;
    pendingJumpParaRef.current = jump ? jump.paragraphIndex : null;
    pendingEndPageRef.current = false;
    setScrollRatio(pendingScrollRatioRef.current ?? 0);
    setPageIndex(0);
    setHighlights(loadBookHighlights(book.id));
    setSelectedParaIdx(null);
    setEditingNoteParaIdx(null);
    setNoteDraft('');
    setShowDrawer(false);
    setDrawerTab('toc');
    setShowSettings(false);
    setShowAmbient(false);
    setTextSelection(null);
    setChromeHidden(false);
    setTocQuery('');
    setSearchQuery('');
    setSearchHits([]);
    setSearchRan(false);
    searchRunIdRef.current += 1;
  }, [book?.id]);

  const chapter = book?.chapters[chapterIndex] ?? null;
  const bookRef = useRef(book);
  bookRef.current = book;
  const chapterRef = useRef(chapter);
  chapterRef.current = chapter;
  const rawTextRef = useRef(rawText);
  rawTextRef.current = rawText;

  const scriptMode = prefs.scriptMode ?? 'original';
  const displayBookTitle = useMemo(
    () => (book ? convertChineseScript(book.title, scriptMode) : ''),
    [book, scriptMode]
  );
  const displayChapterTitle = useMemo(
    () => (chapter ? convertChineseScript(chapter.title, scriptMode) : ''),
    [chapter, scriptMode]
  );
  const paragraphs = useMemo(
    () => {
      const list = splitChapterParagraphs(rawText);
      if (scriptMode === 'original') return list;
      return list.map((p) => convertChineseScript(p, scriptMode));
    },
    [rawText, scriptMode]
  );
  const trimmedTextLen = useMemo(() => rawText.trim().length, [rawText]);
  const estMinutes = useMemo(() => estimateReadingMinutes(rawText), [rawText]);
  const pages = useMemo(
    () =>
      prefs.viewMode === 'paged'
        ? paginateParagraphs(paragraphs, computeCharsPerPage(prefs.fontSize, prefs.width))
        : [],
    [paragraphs, prefs.fontSize, prefs.viewMode, prefs.width]
  );

  const isSpreadMode = prefs.viewMode === 'paged' && Boolean(prefs.twoPageSpread);
  const pageStep =
    isSpreadMode && typeof window !== 'undefined' && window.innerWidth >= 1024 ? 2 : 1;

  // Keep pageIndex clamped when font size / width changes
  useEffect(() => {
    if (pages.length === 0) {
      setPageIndex(0);
      return;
    }
    if (pendingEndPageRef.current) {
      pendingEndPageRef.current = false;
      setPageIndex(pages.length - 1);
      return;
    }
    setPageIndex((prev) => Math.max(0, Math.min(pages.length - 1, prev)));
  }, [pages.length]);

  const isThisBookSpeaking =
    Boolean(book) &&
    activeBook?.id === book?.id &&
    isPlaying &&
    activeChapterIndex === chapterIndex &&
    mode === 'tts';

  const spokenParaIdx = useMemo(() => {
    if (!isThisBookSpeaking) return -1;
    return findSpokenParagraphIndex(paragraphs, sentences[currentSentenceIndex]);
  }, [currentSentenceIndex, isThisBookSpeaking, paragraphs, sentences]);

  // Auto-follow TTS chapter changes when active playback crosses a chapter boundary
  useEffect(() => {
    if (
      !autoFollow ||
      !book ||
      activeBook?.id !== book.id ||
      !isPlaying ||
      mode !== 'tts' ||
      activeChapterIndex === chapterIndex
    ) {
      return;
    }
    const clamped = Math.max(0, Math.min(book.chapters.length - 1, activeChapterIndex));
    pendingScrollRatioRef.current = 0;
    pendingJumpParaRef.current = null;
    pendingEndPageRef.current = false;
    setChapterIndex(clamped);
  }, [activeBook?.id, activeChapterIndex, autoFollow, book, chapterIndex, isPlaying, mode]);

  // Auto-follow live TTS reading position in both scroll & paged modes
  useEffect(() => {
    if (!autoFollow || spokenParaIdx < 0) return;
    if (prefs.viewMode === 'paged') {
      const targetPage = pages.findIndex((p) => p.items.some((it) => it.idx === spokenParaIdx));
      if (targetPage >= 0 && targetPage !== pageIndex) {
        setPageIndex(targetPage);
      }
    } else {
      paragraphRefs.current[spokenParaIdx]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [autoFollow, pageIndex, pages, prefs.viewMode, spokenParaIdx]);

  const effectiveRatio = useMemo(() => {
    if (prefs.viewMode === 'paged') {
      if (pages.length <= 1) return 1;
      return Math.max(0, Math.min(1, pageIndex / (pages.length - 1)));
    }
    return scrollRatio;
  }, [pageIndex, pages.length, prefs.viewMode, scrollRatio]);

  ratioRef.current = effectiveRatio;

  // Load chapter text asynchronously (supports inline text & IndexedDB stored text).
  // Depend on stable book/chapter identity fields rather than the whole `book` object,
  // which is replaced on progress ticks and would otherwise reload IDB and reset scroll.
  const activeReaderBookId = book?.id ?? null;
  const activeReaderChapterId = chapter?.id ?? null;
  const activeReaderChapterText = chapter?.textContent;
  const activeReaderChapterHasStored = chapter?.hasStoredText;
  useEffect(() => {
    if (!book || !chapter) {
      setRawText('');
      return;
    }
    let cancelled = false;
    setLoadingText(true);
    setSelectedParaIdx(null);
    setEditingNoteParaIdx(null);
    setTextSelection(null);
    paragraphRefs.current = {};
    void loadBookChapterText(book.id, chapter)
      .then((text) => {
        if (cancelled) return;
        setRawText(text);
        setLoadingText(false);
        const targetPara = pendingJumpParaRef.current;
        pendingJumpParaRef.current = null;
        const targetRatio = pendingScrollRatioRef.current;
        pendingScrollRatioRef.current = null;
        if (prefs.viewMode === 'paged') {
          const nextParas = splitChapterParagraphs(text);
          const nextPages = paginateParagraphs(
            nextParas,
            computeCharsPerPage(prefs.fontSize, prefs.width)
          );
          if (targetPara !== null) {
            const foundPage = nextPages.findIndex((p) =>
              p.items.some((item) => item.idx === targetPara)
            );
            setPageIndex(foundPage >= 0 ? foundPage : 0);
            setSelectedParaIdx(targetPara);
          } else if (pendingEndPageRef.current) {
            pendingEndPageRef.current = false;
            setPageIndex(Math.max(0, nextPages.length - 1));
          } else if (targetRatio && targetRatio > 0 && nextPages.length > 1) {
            setPageIndex(
              Math.min(nextPages.length - 1, Math.round(targetRatio * (nextPages.length - 1)))
            );
          } else {
            setPageIndex(0);
          }
          return;
        }
        window.requestAnimationFrame(() => {
          const el = scrollContainerRef.current;
          if (!el) return;
          if (targetPara !== null && paragraphRefs.current[targetPara]) {
            paragraphRefs.current[targetPara]?.scrollIntoView({
              behavior: 'smooth',
              block: 'center',
            });
            setSelectedParaIdx(targetPara);
          } else if (targetRatio && targetRatio > 0) {
            const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
            el.scrollTop = Math.round(maxScroll * targetRatio);
            lastScrollPctRef.current = Math.round(targetRatio * 100);
            setScrollRatio(targetRatio);
          } else {
            el.scrollTop = 0;
            lastScrollPctRef.current = 0;
            setScrollRatio(0);
          }
        });
      })
      .catch(() => {
        if (!cancelled) {
          setRawText('');
          setLoadingText(false);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeReaderBookId, activeReaderChapterId, activeReaderChapterText, activeReaderChapterHasStored]);

  // Active reading time stat ticker (every 30s while visible in reader)
  useEffect(() => {
    if (!activeReaderBookId) return;
    const interval = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      syncReadingProgress(activeReaderBookId, chapterIndex, ratioRef.current, 30);
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [activeReaderBookId, chapterIndex, syncReadingProgress]);

  const chapterHighlightMap = useMemo(() => {
    const map = new Map<number, ReaderHighlight>();
    for (const h of highlights) {
      if (h.chapterIndex === chapterIndex) {
        map.set(h.paragraphIndex, h);
      }
    }
    return map;
  }, [chapterIndex, highlights]);

  const bookChapters = book?.chapters;
  const visibleChapters = useMemo(() => {
    if (!bookChapters) return [];
    const q = tocQuery.trim().toLowerCase();
    return bookChapters
      .map((ch, idx) => ({ ch, idx }))
      .filter(({ ch, idx }) => {
        if (!q) return true;
        return ch.title.toLowerCase().includes(q) || String(idx + 1).includes(q);
      });
  }, [bookChapters, tocQuery]);

  const runBookSearch = useCallback(async () => {
    if (!book) return;
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      setSearchHits([]);
      setSearchRan(false);
      return;
    }
    const runId = ++searchRunIdRef.current;
    setSearching(true);
    setSearchRan(true);
    const hits: ReaderSearchHit[] = [];
    const chapterTexts = await loadBookChapterTexts(book.id, book.chapters);
    if (searchRunIdRef.current !== runId) return;
    for (let i = 0; i < book.chapters.length; i++) {
      const text = chapterTexts[i];
      if (!text || !text.toLowerCase().includes(q)) continue;
      const ch = book.chapters[i];
      const paras = splitChapterParagraphs(text);
      for (let pIdx = 0; pIdx < paras.length; pIdx++) {
        if (paras[pIdx].toLowerCase().includes(q)) {
          hits.push({
            chapterIndex: i,
            chapterTitle: ch.title,
            paragraphIndex: pIdx,
            text: paras[pIdx],
          });
          if (hits.length >= 150) break;
        }
      }
      if (hits.length >= 150) break;
    }
    if (searchRunIdRef.current === runId) {
      setSearchHits(hits);
      setSearching(false);
    }
  }, [book, searchQuery]);

  const goToChapter = useCallback(
    (nextIdx: number, opts?: { jumpPara?: number; startAtEnd?: boolean }) => {
      const curBook = bookRef.current;
      if (!curBook) return;
      const clamped = Math.max(0, Math.min(curBook.chapters.length - 1, nextIdx));
      pendingScrollRatioRef.current = opts?.startAtEnd ? 1 : 0;
      pendingJumpParaRef.current = opts?.jumpPara ?? null;
      pendingEndPageRef.current = Boolean(opts?.startAtEnd);
      setTextSelection(null);
      if (clamped === chapterIndex) {
        if (opts?.jumpPara !== undefined) {
          if (prefs.viewMode === 'paged') {
            const pIdx = pages.findIndex((p) => p.items.some((item) => item.idx === opts.jumpPara));
            if (pIdx >= 0) setPageIndex(pIdx);
          } else {
            paragraphRefs.current[opts.jumpPara]?.scrollIntoView({
              behavior: 'smooth',
              block: 'center',
            });
          }
          setSelectedParaIdx(opts.jumpPara);
        }
        setShowDrawer(false);
        return;
      }
      setChapterIndex(clamped);
      saveReaderPosition(curBook.id, clamped, opts?.startAtEnd ? 1 : 0);
      syncReadingProgress(curBook.id, clamped, opts?.startAtEnd ? 1 : 0, 0);
      setShowDrawer(false);
    },
    [chapterIndex, pages, prefs.viewMode, syncReadingProgress]
  );

  const goPrevPage = useCallback(() => {
    if (!book) return;
    setTextSelection(null);
    if (pageIndex > 0) {
      const next = Math.max(0, pageIndex - pageStep);
      setPageIndex(next);
      setSelectedParaIdx(null);
      setEditingNoteParaIdx(null);
      const ratio = pages.length > 1 ? next / (pages.length - 1) : 0;
      saveReaderPosition(book.id, chapterIndex, ratio);
      syncReadingProgress(book.id, chapterIndex, ratio, 0);
    } else if (chapterIndex > 0) {
      goToChapter(chapterIndex - 1, { startAtEnd: true });
    }
  }, [book, chapterIndex, goToChapter, pageIndex, pageStep, pages.length, syncReadingProgress]);

  const goNextPage = useCallback(() => {
    if (!book) return;
    setTextSelection(null);
    if (pageIndex + pageStep < pages.length) {
      const next = pageIndex + pageStep;
      setPageIndex(next);
      setSelectedParaIdx(null);
      setEditingNoteParaIdx(null);
      const ratio = pages.length > 1 ? next / (pages.length - 1) : 1;
      saveReaderPosition(book.id, chapterIndex, ratio);
      syncReadingProgress(book.id, chapterIndex, ratio, 0);
    } else if (pageIndex < pages.length - 1) {
      const next = pages.length - 1;
      setPageIndex(next);
      setSelectedParaIdx(null);
      setEditingNoteParaIdx(null);
      saveReaderPosition(book.id, chapterIndex, 1);
      syncReadingProgress(book.id, chapterIndex, 1, 0);
    } else if (chapterIndex < book.chapters.length - 1) {
      goToChapter(chapterIndex + 1);
    }
  }, [book, chapterIndex, goToChapter, pageIndex, pageStep, pages.length, syncReadingProgress]);

  // Keyboard navigation inside reader
  useEffect(() => {
    if (!book) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (e.key === 'Escape') {
        e.preventDefault();
        if (quotePayload) {
          setQuotePayload(null);
        } else if (textSelection) {
          setTextSelection(null);
        } else if (editingNoteParaIdx !== null) {
          setEditingNoteParaIdx(null);
        } else if (showSettings) {
          setShowSettings(false);
        } else if (showAmbient) {
          setShowAmbient(false);
        } else if (showDrawer) {
          setShowDrawer(false);
        } else if (chromeHidden) {
          setChromeHidden(false);
        } else {
          closeBookReader();
        }
        return;
      }
      if (inInput) return;
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setChromeHidden((prev) => {
          const next = !prev;
          if (next) {
            setShowSettings(false);
            setShowAmbient(false);
            setShowDrawer(false);
          }
          return next;
        });
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        setChromeHidden(false);
        setShowSettings(false);
        setShowAmbient(false);
        setDrawerTab('search');
        setShowDrawer(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 30);
        return;
      }
      if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        setChromeHidden(false);
        setShowSettings(false);
        setShowAmbient(false);
        setShowDrawer((prev) => (drawerTab === 'toc' ? !prev : true));
        setDrawerTab('toc');
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        setChromeHidden(false);
        setShowSettings(false);
        setShowAmbient(false);
        setShowDrawer((prev) => (drawerTab === 'highlights' ? !prev : true));
        setDrawerTab('highlights');
        return;
      }
      if (e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        setChromeHidden(false);
        setShowDrawer(false);
        setShowAmbient(false);
        setShowSettings((prev) => !prev);
        return;
      }
      if (e.shiftKey && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        updatePrefs({ viewMode: prefs.viewMode === 'paged' ? 'scroll' : 'paged' });
        return;
      }
      if (e.key === '0') {
        e.preventDefault();
        updatePrefs({ fontSize: 18 });
        return;
      }
      if (e.key === '[') {
        e.preventDefault();
        updatePrefs({ fontSize: clampReaderFontSize(prefs.fontSize - 1) });
        return;
      }
      if (e.key === ']') {
        e.preventDefault();
        updatePrefs({ fontSize: clampReaderFontSize(prefs.fontSize + 1) });
        return;
      }
      if (prefs.viewMode === 'paged') {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          goPrevPage();
        } else if (e.key === 'ArrowRight' || e.key === ' ') {
          e.preventDefault();
          goNextPage();
        }
        return;
      }
      if (e.key === 'ArrowLeft' && chapterIndex > 0) {
        e.preventDefault();
        goToChapter(chapterIndex - 1);
      } else if (e.key === 'ArrowRight' && chapterIndex < book.chapters.length - 1) {
        e.preventDefault();
        goToChapter(chapterIndex + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    book,
    chapterIndex,
    chromeHidden,
    closeBookReader,
    drawerTab,
    editingNoteParaIdx,
    goNextPage,
    goPrevPage,
    goToChapter,
    prefs.fontSize,
    prefs.viewMode,
    quotePayload,
    showAmbient,
    showDrawer,
    showSettings,
    textSelection,
    updatePrefs,
  ]);

  // Cleanup position save timer
  useEffect(() => {
    return () => {
      if (savePosTimerRef.current !== null) {
        window.clearTimeout(savePosTimerRef.current);
      }
    };
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el || !activeReaderBookId) return;
    setTextSelection((prev) => (prev === null ? prev : null));
    const maxScroll = el.scrollHeight - el.clientHeight;
    const ratio = maxScroll > 0 ? Math.max(0, Math.min(1, el.scrollTop / maxScroll)) : 1;
    ratioRef.current = ratio;
    // Quantize UI progress state to integer percent so 60Hz scrolling doesn't re-render
    // the full chapter DOM on every pixel while keeping exact ratio for persistence.
    const pct = Math.round(ratio * 100);
    if (pct !== lastScrollPctRef.current) {
      lastScrollPctRef.current = pct;
      setScrollRatio(pct / 100);
    }
    if (savePosTimerRef.current !== null) {
      window.clearTimeout(savePosTimerRef.current);
    }
    savePosTimerRef.current = window.setTimeout(() => {
      saveReaderPosition(activeReaderBookId, chapterIndex, ratio);
      syncReadingProgress(activeReaderBookId, chapterIndex, ratio, 0);
    }, 300);
  }, [activeReaderBookId, chapterIndex, syncReadingProgress]);

  const handleTextSelectionCapture = useCallback(() => {
    if (typeof window === 'undefined') return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setTextSelection(null);
      return;
    }
    const text = sel.toString().replace(/\s+/g, ' ').trim();
    if (text.length < 4) {
      setTextSelection(null);
      return;
    }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setTextSelection(null);
      return;
    }
    const x = Math.max(120, Math.min(window.innerWidth - 120, rect.left + rect.width / 2));
    const y = Math.max(64, rect.top - 10);
    setTextSelection({ text: text.slice(0, 480), x, y });
  }, []);

  const handleAskAiSelection = useCallback(
    (selectedText: string) => {
      const curBook = bookRef.current;
      const curChapter = chapterRef.current;
      if (!curBook || !curChapter) return;
      const prompt = t('reader.selAskAiPrompt', {
        book: curBook.title,
        chapter: curChapter.title,
        quote: selectedText,
      });
      setPendingCompanionPrompt({
        bookId: curBook.id,
        chapterIndex,
        prompt,
      });
      setTextSelection(null);
      window.getSelection()?.removeAllRanges();
      closeBookReader();
      setActiveTab('companion');
    },
    [chapterIndex, closeBookReader, setActiveTab, t]
  );

  const handleCopySelection = useCallback(
    (selectedText: string) => {
      void copyTextToClipboard(selectedText);
      showToast(t('reader.selCopied'), 'success');
      setTextSelection(null);
      window.getSelection()?.removeAllRanges();
    },
    [showToast, t]
  );

  const handleQuoteCardSelection = useCallback((selectedText: string) => {
    const curBook = bookRef.current;
    const curChapter = chapterRef.current;
    if (!curBook || !curChapter) return;
    setQuotePayload({
      excerpt: selectedText,
      bookTitle: curBook.title,
      author: curBook.author,
      chapterTitle: curChapter.title,
    });
    setTextSelection(null);
    window.getSelection()?.removeAllRanges();
  }, []);

  const handleListenFromParagraph = useCallback(
    (paraText: string) => {
      const curBook = bookRef.current;
      if (!curBook) return;
      const allSentences = splitIntoSentences(rawTextRef.current);
      const snippet = paraText.slice(0, 24);
      const matchedIdx = Math.max(
        0,
        allSentences.findIndex((s) => s.includes(snippet) || paraText.includes(s.slice(0, 18)))
      );
      playBook(curBook.id, {
        chapterIndex,
        sentenceIndex: matchedIdx,
        mode: 'tts',
        autoPlay: true,
        expandPlayer: false,
      });
      setSelectedParaIdx(null);
    },
    [chapterIndex, playBook]
  );

  const handleSaveExcerpt = useCallback(
    (paraText: string) => {
      const curBook = bookRef.current;
      if (!curBook) return;
      if (activeBook?.id !== curBook.id) {
        playBook(curBook.id, { chapterIndex, autoPlay: false, expandPlayer: false });
      }
      addNote('', t('reader.excerptTag'), paraText);
      showToast(t('reader.savedExcerptToast'), 'success');
      setSelectedParaIdx(null);
    },
    [activeBook?.id, addNote, chapterIndex, playBook, showToast, t]
  );

  const handleHighlightParagraph = useCallback(
    (paraIdx: number, paraText: string, color: HighlightColor) => {
      const curBook = bookRef.current;
      if (!curBook) return;
      const next = upsertParagraphHighlight({
        bookId: curBook.id,
        chapterIndex,
        paragraphIndex: paraIdx,
        text: paraText,
        color,
      });
      setHighlights(next);
      setSelectedParaIdx(null);
    },
    [chapterIndex]
  );

  const noteDraftRef = useRef(noteDraft);
  noteDraftRef.current = noteDraft;

  const handleSaveHighlightNote = useCallback(
    (paraIdx: number, paraText: string) => {
      const curBook = bookRef.current;
      if (!curBook) return;
      const currentDraft = noteDraftRef.current;
      const next = updateHighlightNote({
        bookId: curBook.id,
        chapterIndex,
        paragraphIndex: paraIdx,
        note: currentDraft,
        fallbackText: paraText,
      });
      setHighlights(next);
      setEditingNoteParaIdx(null);
      setSelectedParaIdx(null);
      if (currentDraft.trim()) {
        showToast(t('reader.noteSavedToast'), 'success');
      }
    },
    [chapterIndex, showToast, t]
  );

  const handleRemoveHighlight = useCallback((chIdx: number, paraIdx: number) => {
    const curBook = bookRef.current;
    if (!curBook) return;
    const next = removeParagraphHighlight(curBook.id, chIdx, paraIdx);
    setHighlights(next);
    setSelectedParaIdx(null);
    setEditingNoteParaIdx(null);
  }, []);

  const handleExportHighlightsMd = useCallback(() => {
    const curBook = bookRef.current;
    if (!curBook || highlights.length === 0) return;
    const md = exportHighlightsToMarkdown(curBook, highlights, resolvedLocale);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const safeTitle = curBook.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || 'echoshelf';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeTitle}-highlights.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(t('reader.exportedNotesToast', { count: highlights.length }), 'success');
  }, [highlights, resolvedLocale, showToast, t]);

  const handleSelectPara = useCallback((idx: number) => {
    setSelectedParaIdx((prev) => {
      const closing = prev === idx;
      if (closing) setEditingNoteParaIdx(null);
      return closing ? null : idx;
    });
  }, []);

  const handleOpenNoteEditor = useCallback((idx: number, existingNote: string) => {
    setSelectedParaIdx(idx);
    setEditingNoteParaIdx(idx);
    setNoteDraft(existingNote);
  }, []);

  const handleToggleNoteEditor = useCallback((idx: number, existingNote: string) => {
    setEditingNoteParaIdx((prev) => {
      if (prev === idx) return null;
      setNoteDraft(existingNote);
      return idx;
    });
  }, []);

  const handleCancelNoteEditor = useCallback(() => {
    setEditingNoteParaIdx(null);
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setShowDrawer(false);
  }, []);

  const handleCloseSettings = useCallback(() => {
    setShowSettings(false);
  }, []);

  const handleCloseAmbient = useCallback(() => {
    setShowAmbient(false);
  }, []);

  const handleCloseQuoteCard = useCallback(() => {
    setQuotePayload(null);
  }, []);

  const handleRunSearch = useCallback(() => {
    void runBookSearch();
  }, [runBookSearch]);

  const handleOpenQuoteCard = useCallback((para: string) => {
    const curBook = bookRef.current;
    const curChapter = chapterRef.current;
    if (!curBook || !curChapter) return;
    setQuotePayload({
      excerpt: para,
      bookTitle: curBook.title,
      author: curBook.author,
      chapterTitle: curChapter.title,
    });
    setSelectedParaIdx(null);
  }, []);

  const scrollItems = useMemo(
    () => paragraphs.map((text, idx) => ({ idx, text })),
    [paragraphs]
  );

  if (!book || !chapter) return null;

  const effectiveTheme: ReaderTheme = (() => {
    if (prefs.followAppTheme === false) return prefs.theme;
    const appTheme = settings.theme;
    if (appTheme === 'vinyl') return 'night';
    if (appTheme === 'sepia') return 'sage';
    if (appTheme === 'paper') return 'sepia';
    const domTheme =
      typeof document !== 'undefined' ? document.documentElement.getAttribute('data-theme') : null;
    if (domTheme === 'vinyl') return 'night';
    if (domTheme === 'sepia') return 'sage';
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      return 'night';
    }
    return 'sepia';
  })();

  const tokens = READER_THEME_TOKENS[effectiveTheme];
  const isNight = effectiveTheme === 'night';
  const isThisBookPlaying = activeBook?.id === book.id && isPlaying;
  const chapterPct = Math.round(effectiveRatio * 100);
  const bookPct =
    book.chapters.length > 0
      ? Math.min(100, Math.round(((chapterIndex + effectiveRatio) / book.chapters.length) * 100))
      : 0;

  const leftItems =
    prefs.viewMode === 'paged' ? (pages[pageIndex]?.items ?? []) : scrollItems;
  const rightItems = isSpreadMode ? (pages[pageIndex + 1]?.items ?? []) : [];

  const canPrevPage = pageIndex > 0 || chapterIndex > 0;
  const canNextPage =
    pageIndex < Math.max(0, pages.length - 1) || chapterIndex < book.chapters.length - 1;

  const renderParagraphBlock = ({ idx, text: para }: { idx: number; text: string }) => {
    const isEditing = editingNoteParaIdx === idx;
    return (
      <ReaderParagraphRow
        key={idx}
        idx={idx}
        para={para}
        selected={selectedParaIdx === idx}
        editingNote={isEditing}
        isSpoken={spokenParaIdx === idx}
        hl={chapterHighlightMap.get(idx)}
        isNight={isNight}
        tokens={tokens}
        noteDraft={isEditing ? noteDraft : ''}
        chapterIndex={chapterIndex}
        paragraphRefs={paragraphRefs}
        onSelectPara={handleSelectPara}
        onOpenNoteEditor={handleOpenNoteEditor}
        onToggleNoteEditor={handleToggleNoteEditor}
        onChangeNoteDraft={setNoteDraft}
        onCancelNoteEditor={handleCancelNoteEditor}
        onSaveHighlightNote={handleSaveHighlightNote}
        onHighlightParagraph={handleHighlightParagraph}
        onRemoveHighlight={handleRemoveHighlight}
        onSaveExcerpt={handleSaveExcerpt}
        onOpenQuoteCard={handleOpenQuoteCard}
        onListenFromParagraph={handleListenFromParagraph}
        t={t}
      />
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={book.title}
      className="fixed inset-0 z-50 flex flex-col transition-colors duration-200"
      style={{ backgroundColor: tokens.bg, color: tokens.text }}
    >
      {/* Top Progress Hairline */}
      <div
        aria-hidden="true"
        className="h-[2.5px] w-full shrink-0"
        style={{ backgroundColor: tokens.border }}
      >
        <div
          className="h-full transition-[width] duration-150"
          style={{
            width: `${Math.max(2, chapterPct)}%`,
            background: 'linear-gradient(90deg, var(--accent) 0%, var(--brand-coral) 100%)',
          }}
        />
      </div>

      {/* Floating Exit-Zen Button when Toolbars are Hidden */}
      {chromeHidden && (
        <button
          type="button"
          onClick={() => setChromeHidden(false)}
          className="fixed top-3 right-4 z-30 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium shadow-lg backdrop-blur-md cursor-pointer opacity-70 hover:opacity-100 transition-opacity"
          style={{
            backgroundColor: tokens.surface,
            color: tokens.text,
            border: `1px solid ${tokens.border}`,
          }}
        >
          <Minimize2 className="w-3.5 h-3.5" />
          <span>{t('reader.exitDistractionFree')}</span>
        </button>
      )}

      {/* Top Reader Toolbar */}
      {!chromeHidden && (
        <header
          className="flex items-center justify-between gap-3 px-4 sm:px-6 py-2 border-b shrink-0 relative z-20 backdrop-blur-md"
          style={{
            backgroundColor: `color-mix(in srgb, ${tokens.surface} 94%, transparent)`,
            borderColor: tokens.border,
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={closeBookReader}
              aria-label={t('reader.closeAria')}
              title={`${t('player.back')} (Esc)`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer hover:opacity-80 transition-opacity shrink-0"
              style={{
                backgroundColor: tokens.bg,
                color: tokens.text,
                border: `1px solid ${tokens.border}`,
              }}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('player.back')}</span>
            </button>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-semibold truncate leading-tight">{displayBookTitle}</div>
              <div className="text-[11px] truncate mt-0.5" style={{ color: tokens.muted }}>
                {t('reader.chapterCounter', {
                  current: chapterIndex + 1,
                  total: book.chapters.length,
                })}
                {' · '}
                {displayChapterTitle}
              </div>
            </div>
          </div>

          {/* Grouped Low-Noise Toolbar: Navigation | Reading Experience | Listen */}
          <div className="flex items-center gap-1 shrink-0">
            {/* Group 1: Content Navigation (TOC, Highlights, Search) */}
            <button
              type="button"
              onClick={() => {
                setDrawerTab('toc');
                setShowDrawer((prev) => (drawerTab === 'toc' ? !prev : true));
                setShowSettings(false);
                setShowAmbient(false);
              }}
              aria-label={t('reader.tocTitle')}
              title={`${t('reader.tocTitle')} (T)`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors hover:opacity-85"
              style={
                showDrawer && drawerTab === 'toc'
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { color: tokens.text }
              }
            >
              <List className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('reader.tocTitle')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDrawerTab('highlights');
                setShowDrawer((prev) => (drawerTab === 'highlights' ? !prev : true));
                setShowSettings(false);
                setShowAmbient(false);
              }}
              aria-label={t('reader.tabHighlights')}
              title={`${t('reader.tabHighlights')} (H)`}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors hover:opacity-85"
              style={
                showDrawer && drawerTab === 'highlights'
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { color: tokens.text }
              }
            >
              <Highlighter className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('reader.tabHighlights')}</span>
              {highlights.length > 0 && (
                <span className="text-[10px] font-mono opacity-80">({highlights.length})</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setDrawerTab('search');
                setShowDrawer((prev) => (drawerTab === 'search' ? !prev : true));
                setShowSettings(false);
                setShowAmbient(false);
              }}
              aria-label={t('reader.tabSearch')}
              title={`${t('reader.tabSearch')} (/)`}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors hover:opacity-85"
              style={
                showDrawer && drawerTab === 'search'
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { color: tokens.text }
              }
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{t('reader.tabSearch')}</span>
            </button>

            <span
              aria-hidden="true"
              className="hidden sm:inline-block w-px h-4 mx-1"
              style={{ backgroundColor: tokens.border }}
            />

            {/* Group 2: Reading Environment (Ambient, Typography, Zen) */}
            <button
              type="button"
              onClick={() => {
                setShowAmbient((prev) => !prev);
                setShowSettings(false);
                setShowDrawer(false);
              }}
              aria-label={t('reader.ambientTitle')}
              title={t('reader.ambientTitle')}
              className="inline-flex items-center justify-center p-1.5 rounded-xl text-xs cursor-pointer transition-colors hover:opacity-85"
              style={
                showAmbient || ambientPrefs.preset !== 'off'
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { color: tokens.text }
              }
            >
              <CloudRain className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setShowSettings((prev) => !prev);
                setShowAmbient(false);
                setShowDrawer(false);
              }}
              aria-label={t('reader.settingsTitle')}
              title={`${t('reader.settingsTitle')} (A)`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors hover:opacity-85"
              style={
                showSettings
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { color: tokens.text }
              }
            >
              <Type className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('reader.settingsTitle')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setChromeHidden(true);
                setShowSettings(false);
                setShowAmbient(false);
                setShowDrawer(false);
              }}
              aria-label={t('reader.distractionFree')}
              title={`${t('reader.distractionFree')} (F)`}
              className="inline-flex items-center justify-center p-1.5 rounded-xl text-xs cursor-pointer transition-colors hover:opacity-85"
              style={{ color: tokens.text }}
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>

            <span
              aria-hidden="true"
              className="hidden md:inline-block w-px h-4 mx-1"
              style={{ backgroundColor: tokens.border }}
            />

            {/* Group 3: Primary Mode Switch to Audiobook Player */}
            <button
              type="button"
              onClick={() => {
                playBook(book.id, { chapterIndex, autoPlay: false, expandPlayer: false });
                closeBookReader();
                openImmersivePlayer();
              }}
              title={t('reader.switchToPlayer')}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors hover:opacity-90"
              style={{
                backgroundColor: tokens.accentSoft,
                color: 'var(--accent-text)',
              }}
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>{t('reader.switchToPlayer')}</span>
            </button>
          </div>

          {showSettings && (
            <ReaderSettingsPopover
              prefs={{ ...prefs, theme: effectiveTheme }}
              tokens={tokens}
              onUpdatePrefs={updatePrefs}
              onClose={handleCloseSettings}
              t={t}
            />
          )}

          {showAmbient && (
            <AmbientSoundPopover
              preset={ambientPrefs.preset}
              volume={ambientPrefs.volume}
              tokens={tokens}
              onSelectPreset={handleSelectAmbient}
              onChangeVolume={handleChangeAmbientVolume}
              onClose={handleCloseAmbient}
              t={t}
            />
          )}
        </header>
      )}

      {/* Main Content + 3-Tab Slide-Over Drawer + Paged Edge Tap Zones */}
      <div className="flex-1 min-h-0 relative flex overflow-hidden">
        {showDrawer && (
          <ReaderDrawer
            book={book}
            chapterIndex={chapterIndex}
            drawerTab={drawerTab}
            onChangeTab={setDrawerTab}
            onClose={handleCloseDrawer}
            tocQuery={tocQuery}
            onChangeTocQuery={setTocQuery}
            visibleChapters={visibleChapters}
            highlights={highlights}
            onExportHighlightsMd={handleExportHighlightsMd}
            onRemoveHighlight={handleRemoveHighlight}
            searchQuery={searchQuery}
            onChangeSearchQuery={setSearchQuery}
            searchInputRef={searchInputRef}
            searching={searching}
            searchRan={searchRan}
            searchHits={searchHits}
            onRunSearch={handleRunSearch}
            onGoToChapter={goToChapter}
            tokens={tokens}
            t={t}
          />
        )}

        {/* Edge Tap Page-Turn Zones (Paged Mode Only) */}
        {prefs.viewMode === 'paged' && !loadingText && (
          <>
            <button
              type="button"
              disabled={!canPrevPage}
              onClick={goPrevPage}
              aria-label={t('reader.edgePrevAria')}
              className="absolute inset-y-0 left-0 z-10 w-10 sm:w-16 flex items-center justify-center opacity-0 hover:opacity-80 focus-visible:opacity-90 disabled:pointer-events-none cursor-pointer transition-opacity"
              style={{ color: tokens.muted }}
            >
              <span
                className="p-2 rounded-full border shadow-sm"
                style={{ backgroundColor: tokens.surface, borderColor: tokens.border }}
              >
                <ChevronLeft className="w-4 h-4" />
              </span>
            </button>
            <button
              type="button"
              disabled={!canNextPage}
              onClick={goNextPage}
              aria-label={t('reader.edgeNextAria')}
              className="absolute inset-y-0 right-0 z-10 w-10 sm:w-16 flex items-center justify-center opacity-0 hover:opacity-80 focus-visible:opacity-90 disabled:pointer-events-none cursor-pointer transition-opacity"
              style={{ color: tokens.muted }}
            >
              <span
                className="p-2 rounded-full border shadow-sm"
                style={{ backgroundColor: tokens.surface, borderColor: tokens.border }}
              >
                <ChevronRight className="w-4 h-4" />
              </span>
            </button>
          </>
        )}

        {/* Paper Canvas */}
        <div
          ref={scrollContainerRef}
          onScroll={prefs.viewMode === 'scroll' ? handleScroll : undefined}
          onMouseUp={handleTextSelectionCapture}
          onTouchStart={(e) => {
            if (prefs.viewMode !== 'paged' || e.touches.length !== 1) return;
            touchStartRef.current = {
              x: e.touches[0].clientX,
              y: e.touches[0].clientY,
            };
          }}
          onTouchEnd={(e) => {
            const start = touchStartRef.current;
            touchStartRef.current = null;
            if (!start || prefs.viewMode !== 'paged' || e.changedTouches.length !== 1) return;
            const dx = e.changedTouches[0].clientX - start.x;
            const dy = e.changedTouches[0].clientY - start.y;
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) {
              if (dx < 0) goNextPage();
              else goPrevPage();
            }
          }}
          onClick={(e) => {
            if (showSettings || showAmbient) {
              setShowSettings(false);
              setShowAmbient(false);
              return;
            }
            if (e.target === e.currentTarget) {
              setTextSelection(null);
              setChromeHidden((prev) => !prev);
            }
          }}
          className="flex-1 overflow-y-auto px-5 sm:px-12 py-8 sm:py-12"
        >
          <article
            className={`mx-auto w-full ${
              isSpreadMode ? 'max-w-[740px] lg:max-w-5xl' : READER_WIDTH_CLASS[prefs.width]
            } ${prefs.fontFamily === 'serif' ? 'font-serif-editorial' : 'font-sans'}`}
          >
            {/* Chapter Title Header (shown always in scroll mode, or on page 1 in paged mode) */}
            {(prefs.viewMode === 'scroll' || pageIndex === 0) && (
              <header className="mb-8 pb-5 border-b" style={{ borderColor: tokens.border }}>
                <div
                  className="text-xs font-medium uppercase tracking-wider mb-2"
                  style={{ color: 'var(--brand-coral)' }}
                >
                  {t('reader.chapterCounter', {
                    current: chapterIndex + 1,
                    total: book.chapters.length,
                  })}
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold leading-snug tracking-tight">
                  {displayChapterTitle}
                </h1>
                {trimmedTextLen > 0 && (
                  <div
                    className="flex items-center gap-3 mt-2.5 text-xs"
                    style={{ color: tokens.muted }}
                  >
                    <span>
                      {t('reader.charCount', { n: trimmedTextLen.toLocaleString() })}
                    </span>
                    <span>·</span>
                    <span>{t('reader.estMinutes', { n: estMinutes })}</span>
                  </div>
                )}
              </header>
            )}

            {/* Body Paragraphs (Single-Column or Desktop 2-Page Spread) */}
            {loadingText ? (
              <div className="py-20 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--accent-text)' }} />
                <span className="text-xs" style={{ color: tokens.muted }}>
                  {t('reader.loading')}
                </span>
              </div>
            ) : leftItems.length === 0 ? (
              <div
                className="rounded-2xl border p-8 text-center space-y-3"
                style={{ backgroundColor: tokens.surface, borderColor: tokens.border }}
              >
                <Sparkles className="w-8 h-8 mx-auto opacity-50" style={{ color: tokens.muted }} />
                <p className="text-sm font-semibold">{t('reader.noTextTitle')}</p>
                <p
                  className="text-xs max-w-md mx-auto leading-relaxed"
                  style={{ color: tokens.muted }}
                >
                  {t('reader.noTextHint')}
                </p>
              </div>
            ) : isSpreadMode ? (
              <div
                className="lg:grid lg:grid-cols-2 lg:gap-12 relative tracking-[0.015em]"
                style={{
                  fontSize: `${prefs.fontSize}px`,
                  lineHeight: prefs.lineHeight,
                }}
              >
                <div className="space-y-6">{leftItems.map(renderParagraphBlock)}</div>
                {rightItems.length > 0 && (
                  <div
                    className="hidden lg:block space-y-6 lg:pl-12 lg:border-l"
                    style={{ borderColor: tokens.border }}
                  >
                    {rightItems.map(renderParagraphBlock)}
                  </div>
                )}
              </div>
            ) : (
              <div
                className="space-y-6 tracking-[0.015em]"
                style={{
                  fontSize: `${prefs.fontSize}px`,
                  lineHeight: prefs.lineHeight,
                }}
              >
                {leftItems.map(renderParagraphBlock)}
              </div>
            )}

            {/* Footer Navigation: Paged Turn Controls vs Chapter Controls */}
            {prefs.viewMode === 'paged' ? (
              <footer
                className="mt-10 pt-5 border-t flex items-center justify-between gap-3 font-sans"
                style={{ borderColor: tokens.border }}
              >
                <button
                  type="button"
                  disabled={!canPrevPage}
                  onClick={goPrevPage}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs sm:text-sm font-medium cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                  style={{
                    backgroundColor: tokens.surface,
                    borderColor: tokens.border,
                    color: tokens.text,
                  }}
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{pageIndex === 0 ? t('reader.prevChapter') : t('reader.prevPage')}</span>
                </button>

                <div className="text-center">
                  <div className="text-xs font-mono font-medium" style={{ color: tokens.text }}>
                    {t('reader.pageCounter', {
                      current: pages.length > 0 ? pageIndex + 1 : 0,
                      total: pages.length,
                    })}
                  </div>
                  <div
                    className="text-[10px] hidden sm:block mt-0.5"
                    style={{ color: tokens.muted }}
                  >
                    {t('reader.pagedHint')}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!canNextPage}
                  onClick={goNextPage}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-white cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-opacity"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <span>
                    {pageIndex >= Math.max(0, pages.length - 1)
                      ? t('reader.nextChapter')
                      : t('reader.nextPage')}
                  </span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </footer>
            ) : (
              <footer
                className="mt-12 pt-6 border-t flex items-center justify-between gap-3 font-sans"
                style={{ borderColor: tokens.border }}
              >
                <button
                  type="button"
                  disabled={chapterIndex <= 0}
                  onClick={() => goToChapter(chapterIndex - 1)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs sm:text-sm font-medium cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                  style={{
                    backgroundColor: tokens.surface,
                    borderColor: tokens.border,
                    color: tokens.text,
                  }}
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{t('reader.prevChapter')}</span>
                </button>

                <span className="text-xs font-mono" style={{ color: tokens.muted }}>
                  {chapterIndex + 1} / {book.chapters.length}
                </span>

                <button
                  type="button"
                  disabled={chapterIndex >= book.chapters.length - 1}
                  onClick={() => goToChapter(chapterIndex + 1)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-white cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-opacity"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <span>{t('reader.nextChapter')}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </footer>
            )}
          </article>
        </div>
      </div>

      {/* Bottom Reading Status & Listen-Along Bar */}
      {!chromeHidden && (
        <footer
          className="px-4 sm:px-6 py-2 border-t flex items-center justify-between gap-3 text-xs shrink-0"
          style={{ backgroundColor: tokens.surface, borderColor: tokens.border }}
        >
          <div
            className="flex items-center gap-2.5 sm:gap-3 font-tabular min-w-0 flex-1"
            style={{ color: tokens.muted }}
          >
            {prefs.viewMode === 'paged' && pages.length > 0 ? (
              <span className="shrink-0">
                {t('reader.pageCounter', { current: pageIndex + 1, total: pages.length })}
              </span>
            ) : (
              <span className="shrink-0">{t('reader.chapterProgress', { pct: chapterPct })}</span>
            )}
            <input
              type="range"
              min={0}
              max={prefs.viewMode === 'paged' ? Math.max(0, pages.length - 1) : 100}
              value={prefs.viewMode === 'paged' ? pageIndex : chapterPct}
              aria-label={t('reader.progressScrubberAria')}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (prefs.viewMode === 'paged') {
                  const nextPage = Math.max(0, Math.min(Math.max(0, pages.length - 1), val));
                  setPageIndex(nextPage);
                  const ratio = pages.length > 1 ? nextPage / (pages.length - 1) : 1;
                  saveReaderPosition(book.id, chapterIndex, ratio);
                  syncReadingProgress(book.id, chapterIndex, ratio, 0);
                } else {
                  const ratio = Math.max(0, Math.min(1, val / 100));
                  setScrollRatio(ratio);
                  const el = scrollContainerRef.current;
                  if (el) {
                    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
                    el.scrollTop = Math.round(maxScroll * ratio);
                  }
                  saveReaderPosition(book.id, chapterIndex, ratio);
                  syncReadingProgress(book.id, chapterIndex, ratio, 0);
                }
              }}
              className="hidden md:block w-28 lg:w-44 echo-reader-slider"
            />
            <span className="hidden sm:inline shrink-0">·</span>
            <span className="hidden sm:inline shrink-0">
              {t('reader.bookProgress', { pct: bookPct })}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {isThisBookSpeaking && (
              <button
                type="button"
                onClick={() => setAutoFollow((prev) => !prev)}
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-medium cursor-pointer border transition-colors"
                style={
                  autoFollow
                    ? {
                        backgroundColor: tokens.accentSoft,
                        borderColor: 'var(--accent)',
                        color: 'var(--accent-text)',
                      }
                    : {
                        backgroundColor: tokens.bg,
                        borderColor: tokens.border,
                        color: tokens.muted,
                      }
                }
              >
                <LocateFixed className="w-3 h-3" />
                <span>{autoFollow ? t('reader.autoFollowOn') : t('reader.autoFollowOff')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const speeds = [0.8, 1.0, 1.25, 1.5, 1.75, 2.0];
                const cur = settings.ttsRate || 1.0;
                const idx = speeds.findIndex((s) => Math.abs(s - cur) < 0.05);
                const next = speeds[(idx + 1) % speeds.length];
                updateSettings({ ttsRate: next });
              }}
              title={t('reader.speedTitle')}
              aria-label={t('reader.speedTitle')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-mono font-medium cursor-pointer border transition-colors"
              style={{
                backgroundColor: tokens.bg,
                borderColor: tokens.border,
                color: tokens.text,
              }}
            >
              <Gauge className="w-3 h-3" style={{ color: tokens.muted }} />
              <span>{(settings.ttsRate || 1).toFixed(2).replace(/\.00$/, '')}x</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const presets: (number | null)[] = [15, 30, 45, 60, null];
                const cur = sleepTimer.type === 'minutes' ? sleepTimer.totalMinutes : null;
                const idx = presets.indexOf(cur);
                const next = presets[(idx + 1) % presets.length];
                if (next === null) {
                  setSleepTimer({ type: 'off' });
                } else {
                  setSleepTimer({
                    type: 'minutes',
                    totalMinutes: next,
                    endsAt: Date.now() + next * 60_000,
                  });
                }
              }}
              title={t('reader.sleepTitle')}
              aria-label={t('reader.sleepTitle')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-mono font-medium cursor-pointer border transition-colors"
              style={
                sleepTimer.type !== 'off'
                  ? {
                      backgroundColor: tokens.accentSoft,
                      borderColor: 'var(--accent)',
                      color: 'var(--accent-text)',
                    }
                  : {
                      backgroundColor: tokens.bg,
                      borderColor: tokens.border,
                      color: tokens.muted,
                    }
              }
            >
              <Moon className="w-3 h-3" />
              {sleepTimer.type !== 'off' && <ReaderSleepCountdown />}
            </button>

            <button
              type="button"
              onClick={() => {
                if (isThisBookPlaying) {
                  togglePlay();
                } else {
                  playBook(book.id, {
                    chapterIndex,
                    mode: 'tts',
                    autoPlay: true,
                    expandPlayer: false,
                  });
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors"
              style={
                isThisBookPlaying
                  ? { backgroundColor: 'var(--brand-coral)', color: '#fff' }
                  : { backgroundColor: 'var(--accent)', color: '#fff' }
              }
            >
              {isThisBookPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span>{t('reader.pauseListen')}</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{t('reader.listenHere')}</span>
                </>
              )}
            </button>
          </div>
        </footer>
      )}

      <ReaderSelectionBar
        selection={textSelection}
        tokens={tokens}
        onAskAi={handleAskAiSelection}
        onQuoteCard={handleQuoteCardSelection}
        onCopy={handleCopySelection}
        t={t}
      />

      {ambientPrefs.preset !== 'off' && (
        <ReaderAmbientSleepWatcher onExpire={handleAmbientSleepExpire} />
      )}

      <QuoteCardModal payload={quotePayload} onClose={handleCloseQuoteCard} />
    </div>
  );
};
