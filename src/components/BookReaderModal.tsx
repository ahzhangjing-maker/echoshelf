import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookmarkPlus,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Headphones,
  List,
  Loader2,
  Minus,
  Pause,
  Play,
  Plus,
  Quote,
  Search,
  Sparkles,
  Type,
  Volume2,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { loadBookChapterText } from '../studio/audiobookBuilder';
import { splitIntoSentences } from '../utils/format';
import { QuoteCardModal, type QuoteCardPayload } from './QuoteCardModal';
import {
  clampReaderFontSize,
  estimateReadingMinutes,
  loadReaderPosition,
  loadReaderPrefs,
  READER_THEME_TOKENS,
  READER_WIDTH_CLASS,
  type ReaderPrefs,
  type ReaderTheme,
  type ReaderWidth,
  saveReaderPosition,
  saveReaderPrefs,
  splitChapterParagraphs,
} from '../reader/readerPrefs';

const THEME_OPTIONS: { id: ReaderTheme; labelKey: 'reader.themePaper' | 'reader.themeSepia' | 'reader.themeSage' | 'reader.themeNight' }[] = [
  { id: 'paper', labelKey: 'reader.themePaper' },
  { id: 'sepia', labelKey: 'reader.themeSepia' },
  { id: 'sage', labelKey: 'reader.themeSage' },
  { id: 'night', labelKey: 'reader.themeNight' },
];

const LINE_HEIGHT_OPTIONS: { value: number; labelKey: 'reader.lineCompact' | 'reader.lineNormal' | 'reader.lineRelaxed' }[] = [
  { value: 1.6, labelKey: 'reader.lineCompact' },
  { value: 1.85, labelKey: 'reader.lineNormal' },
  { value: 2.1, labelKey: 'reader.lineRelaxed' },
];

const WIDTH_OPTIONS: { id: ReaderWidth; labelKey: 'reader.widthNarrow' | 'reader.widthMedium' | 'reader.widthWide' }[] = [
  { id: 'narrow', labelKey: 'reader.widthNarrow' },
  { id: 'medium', labelKey: 'reader.widthMedium' },
  { id: 'wide', labelKey: 'reader.widthWide' },
];

export const BookReaderModal: React.FC = () => {
  const {
    books,
    activeBook,
    isPlaying,
    readerBookId,
    closeBookReader,
    openImmersivePlayer,
    playBook,
    togglePlay,
    addNote,
    showToast,
    t,
  } = useEchoShelf();

  const book = useMemo(
    () => (readerBookId ? books.find((b) => b.id === readerBookId) ?? null : null),
    [books, readerBookId]
  );

  const [prefs, setPrefs] = useState<ReaderPrefs>(() => loadReaderPrefs());
  const [chapterIndex, setChapterIndex] = useState(0);
  const [rawText, setRawText] = useState('');
  const [loadingText, setLoadingText] = useState(false);
  const [scrollRatio, setScrollRatio] = useState(0);
  const [showToc, setShowToc] = useState(false);
  const [tocQuery, setTocQuery] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [selectedParaIdx, setSelectedParaIdx] = useState<number | null>(null);
  const [quotePayload, setQuotePayload] = useState<QuoteCardPayload | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollRatioRef = useRef<number | null>(null);
  const savePosTimerRef = useRef<number | null>(null);

  const updatePrefs = useCallback((patch: Partial<ReaderPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveReaderPrefs(next);
      return next;
    });
  }, []);

  // Initialize chapter & saved scroll ratio when opening a book
  useEffect(() => {
    if (!book) return;
    const saved = loadReaderPosition(book.id);
    const maxIdx = Math.max(0, book.chapters.length - 1);
    const initialIdx = saved
      ? Math.min(maxIdx, saved.chapterIndex)
      : Math.min(maxIdx, book.progress.chapterIndex || 0);
    setChapterIndex(initialIdx);
    pendingScrollRatioRef.current = saved && saved.chapterIndex === initialIdx ? saved.scrollRatio : 0;
    setScrollRatio(pendingScrollRatioRef.current ?? 0);
    setSelectedParaIdx(null);
    setShowToc(false);
    setShowSettings(false);
    setTocQuery('');
  }, [book?.id]);

  const chapter = book?.chapters[chapterIndex] ?? null;

  // Load chapter text asynchronously (supports inline text & IndexedDB stored text)
  useEffect(() => {
    if (!book || !chapter) {
      setRawText('');
      return;
    }
    let cancelled = false;
    setLoadingText(true);
    setSelectedParaIdx(null);
    void loadBookChapterText(book.id, chapter)
      .then((text) => {
        if (cancelled) return;
        setRawText(text);
        setLoadingText(false);
        const targetRatio = pendingScrollRatioRef.current;
        pendingScrollRatioRef.current = null;
        window.requestAnimationFrame(() => {
          const el = scrollContainerRef.current;
          if (!el) return;
          if (targetRatio && targetRatio > 0) {
            const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
            el.scrollTop = Math.round(maxScroll * targetRatio);
            setScrollRatio(targetRatio);
          } else {
            el.scrollTop = 0;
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
  }, [book, chapter]);

  const paragraphs = useMemo(() => splitChapterParagraphs(rawText), [rawText]);
  const estMinutes = useMemo(() => estimateReadingMinutes(rawText), [rawText]);

  const visibleChapters = useMemo(() => {
    if (!book) return [];
    const q = tocQuery.trim().toLowerCase();
    return book.chapters
      .map((ch, idx) => ({ ch, idx }))
      .filter(({ ch, idx }) => {
        if (!q) return true;
        return ch.title.toLowerCase().includes(q) || String(idx + 1).includes(q);
      });
  }, [book, tocQuery]);

  const goToChapter = useCallback(
    (nextIdx: number) => {
      if (!book) return;
      const clamped = Math.max(0, Math.min(book.chapters.length - 1, nextIdx));
      pendingScrollRatioRef.current = 0;
      setChapterIndex(clamped);
      saveReaderPosition(book.id, clamped, 0);
      setShowToc(false);
    },
    [book]
  );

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
        } else if (showSettings) {
          setShowSettings(false);
        } else if (showToc) {
          setShowToc(false);
        } else {
          closeBookReader();
        }
        return;
      }
      if (inInput) return;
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
  }, [book, chapterIndex, closeBookReader, goToChapter, quotePayload, showSettings, showToc]);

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
    if (!el || !book) return;
    const maxScroll = el.scrollHeight - el.clientHeight;
    const ratio = maxScroll > 0 ? Math.max(0, Math.min(1, el.scrollTop / maxScroll)) : 1;
    setScrollRatio(ratio);
    if (savePosTimerRef.current !== null) {
      window.clearTimeout(savePosTimerRef.current);
    }
    savePosTimerRef.current = window.setTimeout(() => {
      saveReaderPosition(book.id, chapterIndex, ratio);
    }, 250);
  }, [book, chapterIndex]);

  const handleListenFromParagraph = useCallback(
    (paraText: string) => {
      if (!book) return;
      const allSentences = splitIntoSentences(rawText);
      const snippet = paraText.slice(0, 24);
      const matchedIdx = Math.max(
        0,
        allSentences.findIndex((s) => s.includes(snippet) || paraText.includes(s.slice(0, 18)))
      );
      playBook(book.id, {
        chapterIndex,
        sentenceIndex: matchedIdx,
        mode: 'tts',
        autoPlay: true,
        expandPlayer: false,
      });
      setSelectedParaIdx(null);
    },
    [book, chapterIndex, playBook, rawText]
  );

  const handleSaveExcerpt = useCallback(
    (paraText: string) => {
      if (!book) return;
      if (activeBook?.id !== book.id) {
        playBook(book.id, { chapterIndex, autoPlay: false, expandPlayer: false });
      }
      addNote('', t('reader.excerptTag'), paraText);
      showToast(t('reader.savedExcerptToast'), 'success');
      setSelectedParaIdx(null);
    },
    [activeBook?.id, addNote, book, chapterIndex, playBook, showToast, t]
  );

  if (!book || !chapter) return null;

  const tokens = READER_THEME_TOKENS[prefs.theme];
  const isThisBookPlaying = activeBook?.id === book.id && isPlaying;
  const chapterPct = Math.round(scrollRatio * 100);
  const bookPct =
    book.chapters.length > 0
      ? Math.min(100, Math.round(((chapterIndex + scrollRatio) / book.chapters.length) * 100))
      : 0;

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

      {/* Top Reader Toolbar */}
      <header
        className="flex items-center justify-between gap-2 px-4 sm:px-6 py-2.5 border-b shrink-0 relative z-20"
        style={{
          backgroundColor: tokens.surface,
          borderColor: tokens.border,
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={closeBookReader}
            aria-label={t('reader.closeAria')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer hover:opacity-80 transition-opacity shrink-0"
            style={{ backgroundColor: tokens.bg, color: tokens.text, border: `1px solid ${tokens.border}` }}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('player.back')}</span>
          </button>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold truncate">{book.title}</div>
            <div className="text-[11px] truncate" style={{ color: tokens.muted }}>
              {t('reader.chapterCounter', {
                current: chapterIndex + 1,
                total: book.chapters.length,
              })}
              {' · '}
              {chapter.title}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowToc((prev) => !prev);
              setShowSettings(false);
            }}
            aria-label={t('reader.tocTitle')}
            title={t('reader.tocTitle')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors"
            style={
              showToc
                ? { backgroundColor: 'var(--accent)', color: '#fff' }
                : { backgroundColor: tokens.bg, color: tokens.text, border: `1px solid ${tokens.border}` }
            }
          >
            <List className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('reader.tocTitle')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowSettings((prev) => !prev);
              setShowToc(false);
            }}
            aria-label={t('reader.settingsTitle')}
            title={t('reader.settingsTitle')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors"
            style={
              showSettings
                ? { backgroundColor: 'var(--accent)', color: '#fff' }
                : { backgroundColor: tokens.bg, color: tokens.text, border: `1px solid ${tokens.border}` }
            }
          >
            <Type className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('reader.settingsTitle')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playBook(book.id, { chapterIndex, autoPlay: false, expandPlayer: false });
              closeBookReader();
              openImmersivePlayer();
            }}
            title={t('reader.switchToPlayer')}
            className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors"
            style={{ backgroundColor: tokens.bg, color: tokens.text, border: `1px solid ${tokens.border}` }}
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>{t('reader.switchToPlayer')}</span>
          </button>
        </div>

        {/* Typography & Paper Settings Popover */}
        {showSettings && (
          <div
            className="absolute right-4 sm:right-6 top-full mt-2 w-72 sm:w-80 rounded-2xl border p-4 shadow-2xl space-y-4 z-30"
            style={{
              backgroundColor: tokens.surface,
              borderColor: tokens.border,
              color: tokens.text,
            }}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">{t('reader.settingsTitle')}</span>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="p-1 rounded-lg cursor-pointer hover:opacity-75"
                style={{ color: tokens.muted }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Paper Theme Swatches */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium" style={{ color: tokens.muted }}>
                {t('reader.themeLabel')}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {THEME_OPTIONS.map((opt) => {
                  const active = prefs.theme === opt.id;
                  const swatch = READER_THEME_TOKENS[opt.id].swatch;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updatePrefs({ theme: opt.id })}
                      className="flex flex-col items-center gap-1 p-1.5 rounded-xl border text-[11px] cursor-pointer transition-all"
                      style={{
                        borderColor: active ? 'var(--accent)' : tokens.border,
                        backgroundColor: active ? tokens.accentSoft : 'transparent',
                        fontWeight: active ? 600 : 400,
                      }}
                    >
                      <span
                        className="w-5 h-5 rounded-full border"
                        style={{
                          backgroundColor: swatch,
                          borderColor: active ? 'var(--accent)' : tokens.border,
                        }}
                      />
                      <span>{t(opt.labelKey)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Typeface & Font Size */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium" style={{ color: tokens.muted }}>
                  {t('reader.fontLabel')}
                </div>
                <div
                  className="grid grid-cols-2 gap-1 p-0.5 rounded-xl border"
                  style={{ borderColor: tokens.border, backgroundColor: tokens.bg }}
                >
                  {(['serif', 'sans'] as const).map((ff) => (
                    <button
                      key={ff}
                      type="button"
                      onClick={() => updatePrefs({ fontFamily: ff })}
                      className="py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                      style={
                        prefs.fontFamily === ff
                          ? { backgroundColor: 'var(--accent)', color: '#fff' }
                          : { color: tokens.muted }
                      }
                    >
                      {ff === 'serif' ? t('reader.fontSerif') : t('reader.fontSans')}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium" style={{ color: tokens.muted }}>
                  {t('reader.sizeLabel')}
                </div>
                <div
                  className="flex items-center justify-between px-1.5 py-0.5 rounded-xl border"
                  style={{ borderColor: tokens.border, backgroundColor: tokens.bg }}
                >
                  <button
                    type="button"
                    onClick={() => updatePrefs({ fontSize: clampReaderFontSize(prefs.fontSize - 1) })}
                    className="p-1 rounded-lg cursor-pointer hover:opacity-75"
                    aria-label="Decrease font size"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-xs font-mono font-semibold">{prefs.fontSize}</span>
                  <button
                    type="button"
                    onClick={() => updatePrefs({ fontSize: clampReaderFontSize(prefs.fontSize + 1) })}
                    className="p-1 rounded-lg cursor-pointer hover:opacity-75"
                    aria-label="Increase font size"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Line Height */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium" style={{ color: tokens.muted }}>
                {t('reader.lineHeightLabel')}
              </div>
              <div
                className="grid grid-cols-3 gap-1 p-0.5 rounded-xl border"
                style={{ borderColor: tokens.border, backgroundColor: tokens.bg }}
              >
                {LINE_HEIGHT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updatePrefs({ lineHeight: opt.value })}
                    className="py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                    style={
                      Math.abs(prefs.lineHeight - opt.value) < 0.05
                        ? { backgroundColor: 'var(--accent)', color: '#fff' }
                        : { color: tokens.muted }
                    }
                  >
                    {t(opt.labelKey)}
                  </button>
                ))}
              </div>
            </div>

            {/* Page Width */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium" style={{ color: tokens.muted }}>
                {t('reader.widthLabel')}
              </div>
              <div
                className="grid grid-cols-3 gap-1 p-0.5 rounded-xl border"
                style={{ borderColor: tokens.border, backgroundColor: tokens.bg }}
              >
                {WIDTH_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updatePrefs({ width: opt.id })}
                    className="py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                    style={
                      prefs.width === opt.id
                        ? { backgroundColor: 'var(--accent)', color: '#fff' }
                        : { color: tokens.muted }
                    }
                  >
                    {t(opt.labelKey)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Main Content + Slide-Over TOC */}
      <div className="flex-1 min-h-0 relative flex overflow-hidden">
        {/* TOC Drawer */}
        {showToc && (
          <aside
            className="absolute inset-y-0 left-0 z-20 w-72 sm:w-80 border-r flex flex-col shadow-2xl"
            style={{ backgroundColor: tokens.surface, borderColor: tokens.border }}
          >
            <div
              className="p-3 border-b flex items-center justify-between gap-2"
              style={{ borderColor: tokens.border }}
            >
              <span className="text-xs font-semibold">
                {t('reader.tocTitle')} ({book.chapters.length})
              </span>
              <button
                type="button"
                onClick={() => setShowToc(false)}
                className="p-1 rounded-lg cursor-pointer"
                style={{ color: tokens.muted }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-2.5 border-b" style={{ borderColor: tokens.border }}>
              <div
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs"
                style={{ backgroundColor: tokens.bg, borderColor: tokens.border }}
              >
                <Search className="w-3.5 h-3.5 shrink-0" style={{ color: tokens.muted }} />
                <input
                  type="text"
                  value={tocQuery}
                  onChange={(e) => setTocQuery(e.target.value)}
                  placeholder={t('reader.tocSearch')}
                  className="bg-transparent outline-none w-full"
                  style={{ color: tokens.text }}
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {visibleChapters.map(({ ch, idx }) => {
                const active = idx === chapterIndex;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => goToChapter(idx)}
                    className="w-full text-left px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer flex items-center justify-between gap-2"
                    style={
                      active
                        ? {
                            backgroundColor: tokens.accentSoft,
                            color: 'var(--accent)',
                            fontWeight: 600,
                          }
                        : { color: tokens.text }
                    }
                  >
                    <span className="truncate">
                      <span className="font-mono opacity-55 mr-1.5">{idx + 1}.</span>
                      {ch.title}
                    </span>
                    {active && <BookOpen className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </aside>
        )}

        {/* Scrollable Paper Canvas */}
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          onClick={() => {
            if (showSettings) setShowSettings(false);
          }}
          className="flex-1 overflow-y-auto px-5 sm:px-10 py-8 sm:py-12"
        >
          <article
            className={`mx-auto w-full ${READER_WIDTH_CLASS[prefs.width]} ${
              prefs.fontFamily === 'serif' ? 'font-serif-editorial' : 'font-sans'
            }`}
          >
            {/* Chapter Title Header */}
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
                {chapter.title}
              </h1>
              {rawText.trim().length > 0 && (
                <div className="flex items-center gap-3 mt-2.5 text-xs" style={{ color: tokens.muted }}>
                  <span>{t('reader.charCount', { n: rawText.trim().length.toLocaleString() })}</span>
                  <span>·</span>
                  <span>{t('reader.estMinutes', { n: estMinutes })}</span>
                </div>
              )}
            </header>

            {/* Body Paragraphs */}
            {loadingText ? (
              <div className="py-20 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--accent)' }} />
                <span className="text-xs" style={{ color: tokens.muted }}>
                  {t('reader.loading')}
                </span>
              </div>
            ) : paragraphs.length === 0 ? (
              <div
                className="rounded-2xl border p-8 text-center space-y-3"
                style={{ backgroundColor: tokens.surface, borderColor: tokens.border }}
              >
                <Sparkles className="w-8 h-8 mx-auto opacity-50" style={{ color: tokens.muted }} />
                <p className="text-sm font-semibold">{t('reader.noTextTitle')}</p>
                <p className="text-xs max-w-md mx-auto leading-relaxed" style={{ color: tokens.muted }}>
                  {t('reader.noTextHint')}
                </p>
              </div>
            ) : (
              <div
                className="space-y-5"
                style={{
                  fontSize: `${prefs.fontSize}px`,
                  lineHeight: prefs.lineHeight,
                }}
              >
                {paragraphs.map((para, idx) => {
                  const selected = selectedParaIdx === idx;
                  return (
                    <div key={idx} className="group">
                      <p
                        onClick={() => setSelectedParaIdx(selected ? null : idx)}
                        className="rounded-xl px-2.5 py-1.5 -mx-2.5 cursor-pointer transition-colors"
                        style={{
                          backgroundColor: selected ? tokens.accentSoft : 'transparent',
                          textIndent: para.length > 40 ? '2em' : undefined,
                        }}
                      >
                        {para}
                      </p>
                      {selected && (
                        <div className="mt-1.5 mb-2 flex flex-wrap items-center gap-1.5 text-xs font-sans">
                          <button
                            type="button"
                            onClick={() => handleSaveExcerpt(para)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer hover:opacity-85"
                            style={{
                              backgroundColor: tokens.surface,
                              borderColor: tokens.border,
                              color: tokens.text,
                            }}
                          >
                            <BookmarkPlus className="w-3.5 h-3.5 text-[var(--accent)]" />
                            <span>{t('reader.saveExcerpt')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setQuotePayload({
                                excerpt: para,
                                bookTitle: book.title,
                                author: book.author,
                                chapterTitle: chapter.title,
                              });
                              setSelectedParaIdx(null);
                            }}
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
                            onClick={() => handleListenFromParagraph(para)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-white cursor-pointer hover:opacity-90"
                            style={{ backgroundColor: 'var(--accent)' }}
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>{t('reader.readFromHere')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* End-of-Chapter Navigation */}
            <footer
              className="mt-12 pt-6 border-t flex items-center justify-between gap-3 font-sans"
              style={{ borderColor: tokens.border }}
            >
              <button
                type="button"
                disabled={chapterIndex <= 0}
                onClick={() => goToChapter(chapterIndex - 1)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs sm:text-sm font-medium cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                style={{ backgroundColor: tokens.surface, borderColor: tokens.border, color: tokens.text }}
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
          </article>
        </div>
      </div>

      {/* Bottom Reading Status & Listen-Along Bar */}
      <footer
        className="px-4 sm:px-6 py-2 border-t flex items-center justify-between gap-3 text-xs shrink-0"
        style={{ backgroundColor: tokens.surface, borderColor: tokens.border }}
      >
        <div className="flex items-center gap-3 font-tabular" style={{ color: tokens.muted }}>
          <span>{t('reader.chapterProgress', { pct: chapterPct })}</span>
          <span>·</span>
          <span>{t('reader.bookProgress', { pct: bookPct })}</span>
        </div>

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
      </footer>

      <QuoteCardModal payload={quotePayload} onClose={() => setQuotePayload(null)} />
    </div>
  );
};
