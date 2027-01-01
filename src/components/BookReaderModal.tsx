import type React from 'react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Minimize2,
  RotateCcw,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import {
  ambientEngine,
  type AmbientPreset,
  loadAmbientPrefs,
  saveAmbientPrefs,
} from '../audio/ambientEngine';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { bi } from '../i18n/bilingual';
import {
  usePlaybackProgress,
  usePlaybackSentenceIndex,
} from '../context/PlaybackProgressContext';
import {
  loadBookChapterText,
  loadBookChapterTexts,
  sanitizeFilename,
} from '../studio/audiobookBuilder';
import { copyTextToClipboard, exportTextFile } from '../utils/exportHelper';
import { splitIntoSentences } from '../utils/format';
import type { QuoteCardPayload } from './QuoteCardModal';
import { ReaderBottomBar } from './reader/ReaderBottomBar';
import type { ReaderSearchHit } from './reader/ReaderDrawer';
import { ReaderFooterNav } from './reader/ReaderFooterNav';
import { ReaderParagraphRow } from './reader/ReaderParagraphRow';
import type { TextSelectionState } from './reader/ReaderSelectionBar';
import { ReaderTopBar } from './reader/ReaderTopBar';
import { convertChineseScript } from '../reader/chineseScript';
import {
  loadChapterTranslations,
  removeParagraphTranslation,
  saveParagraphTranslation,
  translateReaderParagraph,
} from '../reader/paragraphTranslate';
import type { DictionaryEntryResult } from '../reader/dictionaryLookup';

const QuoteCardModal = lazy(() =>
  import('./QuoteCardModal').then((m) => ({ default: m.QuoteCardModal }))
);
const ReaderDrawer = lazy(() =>
  import('./reader/ReaderDrawer').then((m) => ({ default: m.ReaderDrawer }))
);
const ReaderSelectionBar = lazy(() =>
  import('./reader/ReaderSelectionBar').then((m) => ({ default: m.ReaderSelectionBar }))
);
import {
  clampReaderFontSize,
  computeCharsPerPage,
  consumePendingReaderJump,
  estimateReadingMinutes,
  exportHighlightsToMarkdown,
  exportHighlightsToObsidianMarkdown,
  findSpokenParagraphIndex,
  type HighlightColor,
  loadBookHighlights,
  loadReaderPosition,
  loadReaderPrefs,
  paginateParagraphs,
  READER_THEME_TOKENS,
  type ReaderTheme,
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

const ReaderAmbientSleepWatcher: React.FC<{ onExpire: () => void }> = ({ onExpire }) => {
  const { sleepRemainingSec } = usePlaybackProgress();
  useEffect(() => {
    if (sleepRemainingSec === 0) {
      onExpire();
    }
  }, [onExpire, sleepRemainingSec]);
  return null;
};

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
    setBookPlaybackRate,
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
  const [activeSearchHighlight, setActiveSearchHighlight] = useState('');
  const [activeSearchHitIdx, setActiveSearchHitIdx] = useState(-1);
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
  const [hudMessage, setHudMessage] = useState<string | null>(null);
  const [paraTranslations, setParaTranslations] = useState<Record<number, string>>({});
  const [translatingParaIdx, setTranslatingParaIdx] = useState<number | null>(null);
  const [autoScrollLevel, setAutoScrollLevel] = useState<0 | 1 | 2 | 3>(0);
  const [rulerY, setRulerY] = useState<number | null>(null);
  const [activeCustomFontFamily, setActiveCustomFontFamily] = useState<string | null>(null);

  useEffect(() => {
    if (!prefs.customFontId) {
      setActiveCustomFontFamily(null);
      return;
    }
    let cancelled = false;
    void import('../reader/customFontStore').then(async ({ listCustomFonts, registerCustomFontInDocument }) => {
      if (cancelled) return;
      const meta = listCustomFonts().find((f) => f.id === prefs.customFontId);
      if (!meta) {
        setActiveCustomFontFamily(null);
        return;
      }
      const ok = await registerCustomFontInDocument(meta);
      if (!cancelled) setActiveCustomFontFamily(ok ? meta.familyName : null);
    });
    return () => {
      cancelled = true;
    };
  }, [prefs.customFontId]);
  const [jumpBackOrigin, setJumpBackOrigin] = useState<{
    chapterIndex: number;
    scrollRatio: number;
    pageIndex: number;
  } | null>(null);
  const [dictState, setDictState] = useState<{
    word: string;
    loading: boolean;
    entry: DictionaryEntryResult | null;
    error: string | null;
    anchor?: { left: number; top: number };
  } | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const flashHud = useCallback((msg: string) => {
    setHudMessage(msg);
    if (hudTimerRef.current !== null) {
      globalThis.clearTimeout(hudTimerRef.current);
    }
    hudTimerRef.current = globalThis.setTimeout(() => {
      setHudMessage(null);
      hudTimerRef.current = null;
    }, 1200) as unknown as number;
  }, []);

  useEffect(() => {
    return () => {
      if (hudTimerRef.current !== null) {
        globalThis.clearTimeout(hudTimerRef.current);
      }
    };
  }, []);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const paragraphRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const pendingScrollRatioRef = useRef<number | null>(null);
  const pendingJumpParaRef = useRef<number | null>(null);
  const pendingEndPageRef = useRef<boolean>(false);
  const savePosTimerRef = useRef<number | null>(null);
  const searchRunIdRef = useRef<number>(0);
  const dictLookupRunIdRef = useRef<number>(0);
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
    setAutoScrollLevel(0);
    setJumpBackOrigin(null);
    setTranslatingParaIdx(null);
    setTocQuery('');
    setSearchQuery('');
    setSearchHits([]);
    setActiveSearchHighlight('');
    setActiveSearchHitIdx(-1);
    setSearchRan(false);
    setSearching(false);
    setDictState(null);
    searchRunIdRef.current += 1;
    dictLookupRunIdRef.current += 1;
  }, [book?.id]);

  const chapter = book?.chapters[chapterIndex] ?? null;
  const bookRef = useRef(book);
  bookRef.current = book;
  const chapterIndexRef = useRef(chapterIndex);
  chapterIndexRef.current = chapterIndex;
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
    const q = searchQuery.trim();
    if (!q) {
      setSearchHits([]);
      setActiveSearchHighlight('');
      setActiveSearchHitIdx(-1);
      setSearchRan(false);
      return;
    }
    const runId = ++searchRunIdRef.current;
    setSearching(true);
    setSearchRan(true);
    const [chapterTexts, { searchBookChapters }] = await Promise.all([
      loadBookChapterTexts(book.id, book.chapters),
      import('../reader/bookSearch'),
    ]);
    if (searchRunIdRef.current !== runId) return;
    const matches = searchBookChapters(
      {
        chapters: book.chapters.map((ch, idx) => ({
          ...ch,
          textContent: chapterTexts[idx] ?? '',
        })),
      },
      q,
      { maxResults: 150, contextRadius: 48 }
    );
    const hits: ReaderSearchHit[] = matches.map((m) => ({
      chapterIndex: m.chapterIndex,
      chapterTitle: m.chapterTitle,
      paragraphIndex: m.paragraphIndex,
      text: m.snippet,
    }));
    if (searchRunIdRef.current === runId) {
      setSearchHits(hits);
      setActiveSearchHitIdx(-1);
      if (hits.length === 0) {
        setActiveSearchHighlight('');
      }
      setSearching(false);
    }
  }, [book, searchQuery]);

  const goToChapter = useCallback(
    (
      nextIdx: number,
      opts?: {
        jumpPara?: number;
        startAtEnd?: boolean;
        skipJumpBackRecord?: boolean;
        fromSearchHitIndex?: number;
      }
    ) => {
      const curBook = bookRef.current;
      if (!curBook) return;
      if (opts?.fromSearchHitIndex !== undefined) {
        setActiveSearchHighlight(searchQuery.trim());
        setActiveSearchHitIdx(opts.fromSearchHitIndex);
      }
      const clamped = Math.max(0, Math.min(curBook.chapters.length - 1, nextIdx));
      if (!opts?.skipJumpBackRecord && clamped !== chapterIndex) {
        setJumpBackOrigin({
          chapterIndex,
          scrollRatio: ratioRef.current,
          pageIndex,
        });
      }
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
    [chapterIndex, pageIndex, pages, prefs.viewMode, searchQuery, syncReadingProgress]
  );

  const handleNavigateSearchHit = useCallback(
    (delta: number) => {
      if (searchHits.length === 0) return;
      const baseIdx = activeSearchHitIdx >= 0 ? activeSearchHitIdx : 0;
      const nextIdx = (baseIdx + delta + searchHits.length) % searchHits.length;
      const hit = searchHits[nextIdx];
      if (!hit) return;
      goToChapter(hit.chapterIndex, {
        jumpPara: hit.paragraphIndex,
        fromSearchHitIndex: nextIdx,
      });
    },
    [activeSearchHitIdx, goToChapter, searchHits]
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
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        setChromeHidden(false);
        setShowSettings(false);
        setShowAmbient(false);
        setDrawerTab('search');
        setShowDrawer(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 30);
        return;
      }
      if (e.key === 'F3' && activeSearchHighlight && searchHits.length > 0) {
        e.preventDefault();
        handleNavigateSearchHit(e.shiftKey ? -1 : 1);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        if (quotePayload) {
          setQuotePayload(null);
        } else if (dictState) {
          dictLookupRunIdRef.current += 1;
          setDictState(null);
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
      if (e.metaKey || e.ctrlKey || e.altKey) return;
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
        flashHud('18px');
        return;
      }
      if (e.key === '[' || e.key === '-') {
        e.preventDefault();
        const nextSize = clampReaderFontSize(prefs.fontSize - 1);
        updatePrefs({ fontSize: nextSize });
        flashHud(`${nextSize}px`);
        return;
      }
      if (e.key === ']' || e.key === '=' || e.key === '+') {
        e.preventDefault();
        const nextSize = clampReaderFontSize(prefs.fontSize + 1);
        updatePrefs({ fontSize: nextSize });
        flashHud(`${nextSize}px`);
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
        flashHud(`${chapterIndex} / ${book.chapters.length}`);
      } else if (e.key === 'ArrowRight' && chapterIndex < book.chapters.length - 1) {
        e.preventDefault();
        goToChapter(chapterIndex + 1);
        flashHud(`${chapterIndex + 2} / ${book.chapters.length}`);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeSearchHighlight,
    book,
    chapterIndex,
    chromeHidden,
    closeBookReader,
    dictState,
    drawerTab,
    editingNoteParaIdx,
    flashHud,
    goNextPage,
    goPrevPage,
    goToChapter,
    handleNavigateSearchHit,
    prefs.fontSize,
    prefs.viewMode,
    quotePayload,
    searchHits.length,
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
    const minLen = /[\u3400-\u9fff\uf900-\ufaff]/.test(text) ? 2 : 3;
    if (text.length < minLen) {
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

  const handleExportHighlightsMd = useCallback(async () => {
    const curBook = bookRef.current;
    if (!curBook || highlights.length === 0) return;
    const md = exportHighlightsToMarkdown(curBook, highlights, resolvedLocale);
    const safeTitle = sanitizeFilename(curBook.title).slice(0, 60) || 'echoshelf';
    const result = await exportTextFile(
      `${safeTitle}-highlights.md`,
      md,
      'text/markdown;charset=utf-8'
    );
    if (result === 'cancelled') return;
    showToast(t('reader.exportedNotesToast', { count: highlights.length }), 'success');
  }, [highlights, resolvedLocale, showToast, t]);

  const handleExportHighlightsObsidian = useCallback(async () => {
    const curBook = bookRef.current;
    if (!curBook || highlights.length === 0) return;
    const md = exportHighlightsToObsidianMarkdown(curBook, highlights, resolvedLocale);
    const safeTitle = sanitizeFilename(curBook.title).slice(0, 60) || 'echoshelf';
    const result = await exportTextFile(
      `${safeTitle}-obsidian.md`,
      md,
      'text/markdown;charset=utf-8'
    );
    if (result === 'cancelled') return;
    showToast(
      bi(
        `已导出 ${highlights.length} 条 Obsidian Callout 笔记`,
        `Exported ${highlights.length} Obsidian Callout notes`
      ),
      'success'
    );
  }, [highlights, resolvedLocale, showToast]);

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

  useEffect(() => {
    if (!book?.id) {
      setParaTranslations({});
      return;
    }
    setParaTranslations(loadChapterTranslations(book.id, chapterIndex));
    setTranslatingParaIdx(null);
  }, [book?.id, chapterIndex]);

  const handleTranslateParagraph = useCallback(
    async (idx: number, para: string) => {
      if (!book) return;
      const targetBookId = book.id;
      const targetChapterIdx = chapterIndex;
      setTranslatingParaIdx(idx);
      try {
        const translated = await translateReaderParagraph({
          text: para,
          aiConfig: settings.aiConfig,
        });
        saveParagraphTranslation(targetBookId, targetChapterIdx, idx, translated);
        if (bookRef.current?.id === targetBookId && chapterIndexRef.current === targetChapterIdx) {
          setParaTranslations((prev) => ({ ...prev, [idx]: translated }));
        }
      } catch (err) {
        if (bookRef.current?.id === targetBookId && chapterIndexRef.current === targetChapterIdx) {
          showToast(
            err instanceof Error ? err.message : t('reader.translateFailed'),
            'warning'
          );
        }
      } finally {
        if (bookRef.current?.id === targetBookId && chapterIndexRef.current === targetChapterIdx) {
          setTranslatingParaIdx((cur) => (cur === idx ? null : cur));
        }
      }
    },
    [book, chapterIndex, settings.aiConfig, showToast, t]
  );

  const handleDismissTranslation = useCallback(
    (idx: number) => {
      if (!book) return;
      removeParagraphTranslation(book.id, chapterIndex, idx);
      setParaTranslations((prev) => {
        const next = { ...prev };
        delete next[idx];
        return next;
      });
    },
    [book, chapterIndex]
  );

  const handleDefineWord = useCallback(
    async (word: string) => {
      let anchor: { left: number; top: number } | undefined;
      try {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const rect = sel.getRangeAt(0).getBoundingClientRect();
          if (rect.width > 0 || rect.height > 0) {
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const popW = Math.min(320, vw - 32);
            const popH = 240;
            const rawLeft = rect.left + rect.width / 2 - popW / 2;
            const clampedLeft = Math.max(16, Math.min(vw - popW - 16, rawLeft));
            const preferBelow = rect.bottom + 12 + popH <= vh - 80;
            const clampedTop = preferBelow
              ? Math.max(56, rect.bottom + 12)
              : Math.max(56, rect.top - popH - 12);
            if (clampedTop + 120 <= vh - 72) {
              anchor = { left: clampedLeft, top: clampedTop };
            }
          }
        }
      } catch {
        // Fallback to bottom-right placement
      }
      const runId = ++dictLookupRunIdRef.current;
      setTextSelection(null);
      setDictState({ word, loading: true, entry: null, error: null, anchor });
      try {
        const { extractChineseLookupTerm, lookupChineseTermWithAi, lookupEnglishWord } = await import(
          '../reader/dictionaryLookup'
        );
        const isChinese = Boolean(extractChineseLookupTerm(word));
        const entry = isChinese
          ? await lookupChineseTermWithAi({
              term: word,
              aiConfig: settings.aiConfig,
              bookTitle: bookRef.current?.title,
            })
          : await lookupEnglishWord(word);
        if (dictLookupRunIdRef.current !== runId) return;
        if (!entry) {
          setDictState({
            word,
            loading: false,
            entry: null,
            error: t('reader.lookupNotFound', { word }),
            anchor,
          });
          return;
        }
        setDictState({ word, loading: false, entry, error: null, anchor });
      } catch (err) {
        if (dictLookupRunIdRef.current !== runId) return;
        setDictState({
          word,
          loading: false,
          entry: null,
          error: err instanceof Error ? err.message : t('reader.lookupNotFound', { word }),
          anchor,
        });
      }
    },
    [settings.aiConfig, t]
  );

  const handleSaveDictVocab = useCallback(
    (entry: DictionaryEntryResult) => {
      const curBook = bookRef.current;
      if (!curBook) return;
      if (activeBook?.id !== curBook.id) {
        playBook(curBook.id, { chapterIndex, autoPlay: false, expandPlayer: false });
      }
      const defsText = entry.definitions
        .slice(0, 2)
        .map((d) => `${d.partOfSpeech ? `(${d.partOfSpeech}) ` : ''}${d.definition}`)
        .join('\n');
      const headword = `${entry.word}${entry.phonetic ? ` ${entry.phonetic}` : ''}`;
      addNote(defsText, 'vocabulary', headword);
      showToast(t('reader.lookupSaved', { word: entry.word }), 'success');
    },
    [activeBook?.id, addNote, chapterIndex, playBook, showToast, t]
  );

  const handleJumpBack = useCallback(() => {
    if (!jumpBackOrigin) return;
    const target = jumpBackOrigin;
    setJumpBackOrigin(null);
    pendingScrollRatioRef.current = target.scrollRatio;
    goToChapter(target.chapterIndex, { skipJumpBackRecord: true });
    if (prefs.viewMode === 'paged') {
      window.setTimeout(() => setPageIndex(target.pageIndex), 120);
    }
  }, [goToChapter, jumpBackOrigin, prefs.viewMode]);

  useEffect(() => {
    if (autoScrollLevel === 0 || prefs.viewMode !== 'scroll') return;
    const el = scrollContainerRef.current;
    if (!el) return;
    const pxPerSec = autoScrollLevel === 1 ? 22 : autoScrollLevel === 2 ? 44 : 76;
    let rafId = 0;
    let lastTs = performance.now();
    let carry = 0;

    const pauseAutoScroll = () => setAutoScrollLevel(0);
    el.addEventListener('wheel', pauseAutoScroll, { passive: true });
    el.addEventListener('touchstart', pauseAutoScroll, { passive: true });

    const step = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      carry += pxPerSec * dt;
      if (carry >= 1) {
        const delta = Math.floor(carry);
        carry -= delta;
        const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
        if (el.scrollTop >= maxScroll - 1) {
          setAutoScrollLevel(0);
          return;
        }
        el.scrollTop = Math.min(maxScroll, el.scrollTop + delta);
      }
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);

    return () => {
      window.cancelAnimationFrame(rafId);
      el.removeEventListener('wheel', pauseAutoScroll);
      el.removeEventListener('touchstart', pauseAutoScroll);
    };
  }, [autoScrollLevel, prefs.viewMode, chapterIndex]);

  useModalFocusTrap(Boolean(book && chapter), dialogRef);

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
        translation={paraTranslations[idx]}
        isTranslating={translatingParaIdx === idx}
        onTranslateParagraph={(i, p) => void handleTranslateParagraph(i, p)}
        onDismissTranslation={handleDismissTranslation}
        focusDimming={Boolean(prefs.focusDimming)}
        bionicReading={Boolean(prefs.bionicReading)}
        paragraphIndent={prefs.paragraphIndent !== false}
        cjkSpacing={Boolean(prefs.cjkSpacing)}
        searchHighlight={activeSearchHighlight || undefined}
        t={t}
      />
    );
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={book.title}
      className="fixed inset-0 z-50 flex flex-col transition-colors duration-200"
      style={{ backgroundColor: tokens.bg, color: tokens.text }}
    >
      {/* Top Progress Hairline (theme-aware single-color bar) */}
      <div
        aria-hidden="true"
        className="h-[2.5px] w-full shrink-0"
        style={{ backgroundColor: tokens.border }}
      >
        <div
          className="h-full transition-[width] duration-150"
          style={{
            width: `${Math.max(2, chapterPct)}%`,
            backgroundColor:
              effectiveTheme === 'eink'
                ? '#4A4A4A'
                : effectiveTheme === 'sage'
                  ? '#345448'
                  : 'var(--accent)',
          }}
        />
      </div>

      {/* Subtle Reader HUD Feedback Pill (Font Size / Chapter Jump) */}
      {hudMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-14 left-1/2 -translate-x-1/2 z-40 pointer-events-none px-3.5 py-1.5 rounded-full text-xs font-semibold font-tabular shadow-lg backdrop-blur-md"
          style={{
            backgroundColor: tokens.surface,
            color: tokens.text,
            border: `1px solid ${tokens.border}`,
          }}
        >
          {hudMessage}
        </div>
      )}

      {/* Ultra-thin Top Reading Progress Hairline + Exit-Zen Button when Toolbars are Hidden */}
      {chromeHidden && (
        <>
          <div
            aria-hidden="true"
            className="fixed top-0 left-0 right-0 z-30 h-[2px] pointer-events-none"
            style={{ backgroundColor: tokens.border }}
          >
            <div
              className="h-full transition-[width] duration-150"
              style={{
                width: `${Math.max(0, Math.min(100, Math.round(effectiveRatio * 100)))}%`,
                backgroundColor: 'var(--accent)',
                opacity: 0.8,
              }}
            />
          </div>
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
        </>
      )}

      {/* Top Reader Toolbar */}
      {!chromeHidden && (
        <ReaderTopBar
          displayBookTitle={displayBookTitle}
          displayChapterTitle={displayChapterTitle}
          chapterIndex={chapterIndex}
          chapterCount={book.chapters.length}
          highlightsCount={highlights.length}
          showDrawer={showDrawer}
          drawerTab={drawerTab}
          showAmbient={showAmbient}
          ambientPreset={ambientPrefs.preset}
          ambientVolume={ambientPrefs.volume}
          showSettings={showSettings}
          prefs={prefs}
          effectiveTheme={effectiveTheme}
          tokens={tokens}
          onCloseReader={closeBookReader}
          onToggleDrawerTab={(tab) => {
            setDrawerTab(tab);
            setShowDrawer((prev) => (drawerTab === tab ? !prev : true));
            setShowSettings(false);
            setShowAmbient(false);
          }}
          onToggleAmbient={() => {
            setShowAmbient((prev) => !prev);
            setShowSettings(false);
            setShowDrawer(false);
          }}
          onCloseAmbient={handleCloseAmbient}
          onSelectAmbient={handleSelectAmbient}
          onChangeAmbientVolume={handleChangeAmbientVolume}
          onToggleSettings={() => {
            setShowSettings((prev) => !prev);
            setShowAmbient(false);
            setShowDrawer(false);
          }}
          onCloseSettings={handleCloseSettings}
          onUpdatePrefs={updatePrefs}
          onEnterZen={() => {
            setChromeHidden(true);
            setShowSettings(false);
            setShowAmbient(false);
            setShowDrawer(false);
          }}
          onSwitchToPlayer={() => {
            playBook(book.id, { chapterIndex, autoPlay: false, expandPlayer: false });
            closeBookReader();
            openImmersivePlayer();
          }}
          t={t}
        />
      )}

      {/* Main Content + 3-Tab Slide-Over Drawer + Paged Edge Tap Zones */}
      <div className="flex-1 min-h-0 relative flex overflow-hidden">
        {showDrawer && (
          <Suspense fallback={null}>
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
              onExportHighlightsObsidian={handleExportHighlightsObsidian}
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
          </Suspense>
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

        {/* Reading Ruler Horizontal Guide Band */}
        {prefs.readingRuler && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-0 right-0 z-[5] transition-[top] duration-75"
            style={{
              top: rulerY !== null ? `${rulerY}px` : '42%',
              transform: 'translateY(-50%)',
              height: `${Math.round(prefs.fontSize * prefs.lineHeight * 1.35)}px`,
              backgroundColor:
                effectiveTheme === 'eink'
                  ? 'rgba(0, 0, 0, 0.06)'
                  : effectiveTheme === 'night'
                    ? 'rgba(255, 255, 255, 0.06)'
                    : 'rgba(245, 158, 11, 0.08)',
              borderTop: `1px solid ${tokens.border}`,
              borderBottom: `1px solid ${tokens.border}`,
            }}
          />
        )}

        {/* Paper Canvas */}
        <div
          ref={scrollContainerRef}
          onScroll={prefs.viewMode === 'scroll' ? handleScroll : undefined}
          onMouseMove={
            prefs.readingRuler
              ? (e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const y = Math.max(24, Math.min(rect.height - 24, e.clientY - rect.top));
                  setRulerY(y);
                }
              : undefined
          }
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
            style={
              activeCustomFontFamily
                ? {
                    fontFamily: `"${activeCustomFontFamily}", ${
                      prefs.fontFamily === 'serif' ? 'Georgia, serif' : 'system-ui, sans-serif'
                    }`,
                  }
                : undefined
            }
          >
            {/* Editorial Chapter Opening Header (shown always in scroll mode, or on page 1 in paged mode) */}
            {(prefs.viewMode === 'scroll' || pageIndex === 0) && (
              <header className="mb-10 pb-6 border-b" style={{ borderColor: tokens.border }}>
                <div className="flex items-center gap-2.5 mb-3">
                  <span
                    aria-hidden="true"
                    className="w-7 h-[2px] rounded-full"
                    style={{ backgroundColor: 'var(--accent)' }}
                  />
                  <span
                    className="text-[11px] font-semibold uppercase tracking-[0.16em]"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    {t('reader.chapterCounter', {
                      current: chapterIndex + 1,
                      total: book.chapters.length,
                    })}
                  </span>
                </div>
                <h1 className="font-serif-editorial text-2xl sm:text-[2rem] font-bold leading-snug tracking-tight">
                  {displayChapterTitle}
                </h1>
                {trimmedTextLen > 0 && (
                  <div
                    className="flex flex-wrap items-center gap-3 mt-3 text-xs"
                    style={{ color: tokens.muted }}
                  >
                    <span>
                      {t('reader.charCount', {
                        n: trimmedTextLen.toLocaleString(
                          resolvedLocale.startsWith('zh') ? 'zh-CN' : 'en-US'
                        ),
                      })}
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
            <ReaderFooterNav
              viewMode={prefs.viewMode}
              tokens={tokens}
              pageIndex={pageIndex}
              pageCount={pages.length}
              canPrevPage={canPrevPage}
              canNextPage={canNextPage}
              chapterIndex={chapterIndex}
              chapterCount={book.chapters.length}
              onPrevPage={goPrevPage}
              onNextPage={goNextPage}
              onGoToChapter={goToChapter}
              t={t}
            />
          </article>
        </div>
      </div>

      {/* Bottom Reading Status & Listen-Along Bar */}
      {!chromeHidden && (
        <ReaderBottomBar
          viewMode={prefs.viewMode}
          pageIndex={pageIndex}
          pageCount={pages.length}
          chapterPct={chapterPct}
          bookPct={bookPct}
          remainingMinLabel={(() => {
            if (!rawText) return undefined;
            const totalMin = estimateReadingMinutes(rawText);
            const rate = Math.max(0.5, book.ttsRate ?? settings.ttsRate ?? 1);
            const remMin = Math.round(((totalMin * Math.max(0, 100 - chapterPct)) / 100) / rate);
            if (remMin <= 0) return t('reader.chapterAlmostDone');
            return t('reader.chapterRemainingMin', { min: remMin });
          })()}
          isThisBookSpeaking={isThisBookSpeaking}
          isThisBookPlaying={isThisBookPlaying}
          autoFollow={autoFollow}
          ttsRate={book.ttsRate ?? settings.ttsRate ?? 1}
          sleepTimerType={sleepTimer.type}
          tokens={tokens}
          onScrub={(val) => {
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
          onToggleAutoFollow={() => setAutoFollow((prev) => !prev)}
          autoScrollLevel={autoScrollLevel}
          onCycleAutoScroll={() =>
            setAutoScrollLevel((prev) => ((prev + 1) % 4) as 0 | 1 | 2 | 3)
          }
          onCycleSpeed={() => {
            const speeds = [0.8, 1.0, 1.25, 1.5, 1.75, 2.0];
            const cur = book.ttsRate ?? settings.ttsRate ?? 1.0;
            const idx = speeds.findIndex((sp) => Math.abs(sp - cur) < 0.05);
            const next = speeds[(idx + 1) % speeds.length];
            setBookPlaybackRate(book.id, { ttsRate: next });
          }}
          onCycleSleepTimer={() => {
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
          onToggleListen={() => {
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
          t={t}
        />
      )}

      {textSelection && (
        <Suspense fallback={null}>
          <ReaderSelectionBar
            selection={textSelection}
            tokens={tokens}
            onAskAi={handleAskAiSelection}
            onDefineWord={(w) => void handleDefineWord(w)}
            onQuoteCard={handleQuoteCardSelection}
            onCopy={handleCopySelection}
            t={t}
          />
        </Suspense>
      )}

      {/* Active Full-Text Search Match Navigator Pill */}
      {activeSearchHighlight && searchHits.length > 0 && !textSelection && (
        <div
          role="region"
          aria-label={bi('搜索命中定位', 'Search hit navigation')}
          className="fixed left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 rounded-full border shadow-lg backdrop-blur-md px-3 py-1.5 text-xs font-sans"
          style={{
            bottom: jumpBackOrigin
              ? 'calc(7.5rem + env(safe-area-inset-bottom, 0px))'
              : 'calc(4.75rem + env(safe-area-inset-bottom, 0px))',
            backgroundColor: tokens.surface,
            borderColor: tokens.border,
            color: tokens.text,
          }}
        >
          <span className="max-w-[120px] truncate font-medium" style={{ color: 'var(--accent-text)' }}>
            “{activeSearchHighlight}”
          </span>
          <span className="font-tabular text-[11px]" style={{ color: tokens.muted }}>
            {(activeSearchHitIdx >= 0 ? activeSearchHitIdx : 0) + 1}/{searchHits.length}
          </span>
          <button
            type="button"
            onClick={() => handleNavigateSearchHit(-1)}
            className="p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            aria-label={bi('上一处命中', 'Previous match')}
            title={bi('上一处命中', 'Previous match')}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleNavigateSearchHit(1)}
            className="p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            aria-label={bi('下一处命中', 'Next match')}
            title={bi('下一处命中', 'Next match')}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveSearchHighlight('');
              setActiveSearchHitIdx(-1);
            }}
            className="p-0.5 rounded-full opacity-60 hover:opacity-100 cursor-pointer"
            aria-label={bi('清除搜索高亮', 'Clear search highlight')}
            title={bi('清除搜索高亮', 'Clear search highlight')}
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Jump-Back Origin Pill (safe-area aware, yields when selection toolbar is open) */}
      {jumpBackOrigin && !textSelection && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 rounded-full border shadow-lg backdrop-blur-md px-3 py-1.5 text-xs font-sans"
          style={{
            bottom: 'calc(4.75rem + env(safe-area-inset-bottom, 0px))',
            backgroundColor: tokens.surface,
            borderColor: tokens.border,
            color: tokens.text,
          }}
        >
          <button
            type="button"
            onClick={handleJumpBack}
            className="inline-flex items-center gap-1.5 font-medium cursor-pointer hover:opacity-85"
            style={{ color: 'var(--accent-text)' }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('reader.jumpBack', { chapter: jumpBackOrigin.chapterIndex + 1 })}</span>
          </button>
          <button
            type="button"
            onClick={() => setJumpBackOrigin(null)}
            className="p-0.5 rounded-full opacity-60 hover:opacity-100 cursor-pointer ml-1"
            aria-label={t('shelf.cancel')}
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Inline English Dictionary Lookup Popover (anchors near selection, falls back to bottom-right) */}
      {dictState && (
        <div
          role="dialog"
          aria-label={dictState.word}
          className={`fixed z-40 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border shadow-2xl p-4 space-y-2.5 text-xs font-sans ${
            dictState.anchor ? '' : 'right-4 sm:right-8'
          }`}
          style={{
            ...(dictState.anchor
              ? { left: `${dictState.anchor.left}px`, top: `${dictState.anchor.top}px` }
              : { bottom: 'calc(5.25rem + env(safe-area-inset-bottom, 0px))' }),
            backgroundColor: tokens.surface,
            borderColor: tokens.border,
            color: tokens.text,
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-bold text-sm truncate">{dictState.entry?.word ?? dictState.word}</span>
              {dictState.entry?.phonetic && (
                <span className="font-mono text-[11px]" style={{ color: tokens.muted }}>
                  {dictState.entry.phonetic}
                </span>
              )}
              {dictState.entry?.audioUrl && (
                <button
                  type="button"
                  onClick={() => {
                    if (dictState.entry?.audioUrl) {
                      void new Audio(dictState.entry.audioUrl).play().catch(() => {});
                    }
                  }}
                  className="p-1 rounded-full hover:opacity-80 cursor-pointer"
                  style={{ backgroundColor: tokens.accentSoft, color: 'var(--accent-text)' }}
                  aria-label={t('reader.playPronunciation')}
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                dictLookupRunIdRef.current += 1;
                setDictState(null);
              }}
              className="p-1 rounded-lg opacity-60 hover:opacity-100 cursor-pointer"
              aria-label={t('shelf.cancel')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {dictState.loading ? (
            <div className="flex items-center gap-2 py-2" style={{ color: tokens.muted }}>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{t('reader.lookupLoading')}</span>
            </div>
          ) : dictState.error ? (
            <p style={{ color: tokens.muted }}>{dictState.error}</p>
          ) : dictState.entry ? (
            <>
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {dictState.entry.definitions.map((def, i) => (
                  <div key={`${def.partOfSpeech}-${i}`} className="leading-relaxed">
                    {def.partOfSpeech && (
                      <span
                        className="italic mr-1.5 font-medium"
                        style={{ color: 'var(--accent-text)' }}
                      >
                        {def.partOfSpeech}
                      </span>
                    )}
                    <span>{def.definition}</span>
                    {def.example && (
                      <div className="text-[11px] mt-0.5 italic" style={{ color: tokens.muted }}>
                        “{def.example}”
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="pt-2 border-t flex justify-end" style={{ borderColor: tokens.border }}>
                <button
                  type="button"
                  onClick={() => {
                    if (dictState.entry) handleSaveDictVocab(dictState.entry);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-white font-medium cursor-pointer hover:opacity-90"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>{t('reader.lookupSaveVocab')}</span>
                </button>
              </div>
            </>
          ) : null}
        </div>
      )}

      {ambientPrefs.preset !== 'off' && (
        <ReaderAmbientSleepWatcher onExpire={handleAmbientSleepExpire} />
      )}

      {quotePayload && (
        <Suspense fallback={null}>
          <QuoteCardModal payload={quotePayload} onClose={handleCloseQuoteCard} />
        </Suspense>
      )}
    </div>
  );
};
