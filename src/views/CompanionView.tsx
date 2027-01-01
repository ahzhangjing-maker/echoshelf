import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  GitBranch,
  Loader2,
  Send,
  Sparkles,
  Wifi,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { CompanionHeader } from './companion/CompanionHeader';
import { CompanionTabs, type CompanionTab } from './companion/CompanionTabs';
import {
  loadBookChapterText,
  loadBookChapterTexts,
  sanitizeFilename,
} from '../studio/audiobookBuilder';
import { buildBookMindMapTree, exportMindMapToMarkdown } from '../ai/bookMindMap';
import {
  analyzeCharactersOffline,
  type ChapterTextRecord,
  type GroundedQuote,
  organizeNotesOffline,
  retrieveGroundedPassages,
  summarizeBookOffline,
  summarizeChapterOffline,
} from '../ai/offlineAnalyzer';
import {
  chatComplete,
  LLM_ENDPOINT_PRESETS,
  testLlmConnection,
} from '../ai/llmClient';
import { copyTextToClipboard, exportTextFile } from '../utils/exportHelper';
import { clampCompanionPrompt } from '../ai/promptLimits';
import {
  consumePendingCompanionPrompt,
  locateQuoteParagraphIndex,
  setPendingReaderJump,
} from '../reader/readerPrefs';


/** Max chapters eagerly loaded for whole-book offline analysis (P2-09). */
export const COMPANION_CHAPTER_LOAD_LIMIT = 40;

export const CompanionView: React.FC = () => {
  const {
    books,
    notes,
    activeBook,
    activeChapterIndex,
    settings,
    updateSettings,
    openBookReader,
    resolvedLocale,
    t,
    showToast,
  } = useEchoShelf();
  const isEn = resolvedLocale === 'en';

  const [initialPrompt] = useState(() => consumePendingCompanionPrompt());
  const [selectedBookId, setSelectedBookId] = useState(
    initialPrompt?.bookId ?? activeBook?.id ?? books[0]?.id ?? ''
  );
  const [chapterIdx, setChapterIdx] = useState(
    initialPrompt?.chapterIndex ?? activeChapterIndex ?? 0
  );
  const [tab, setTab] = useState<CompanionTab>(initialPrompt ? 'qa' : 'summary');
  const [showModelConfig, setShowModelConfig] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);

  const [chapterRecords, setChapterRecords] = useState<ChapterTextRecord[]>([]);
  const [isLoadingBookText, setIsLoadingBookText] = useState(false);
  // On-demand text for the currently selected chapter when it lies beyond the
  // eagerly loaded first COMPANION_CHAPTER_LOAD_LIMIT chapters (P2-09).
  const [onDemandChapter, setOnDemandChapter] = useState<ChapterTextRecord | null>(null);

  // LLM connection & response states
  const [isTestingLlm, setIsTestingLlm] = useState(false);
  const [llmStatusMsg, setLlmStatusMsg] = useState<string | null>(null);
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);

  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const llmAbortRef = useRef<AbortController | null>(null);
  const llmRequestGenRef = useRef(0);
  const latestBookIdRef = useRef<string | null>(null);
  const [aiChapterSummary, setAiChapterSummary] = useState<string | null>(null);
  const [aiBookSummary, setAiBookSummary] = useState<string | null>(null);
  const [aiCharactersAnalysis, setAiCharactersAnalysis] = useState<string | null>(null);
  const [aiTakeaways, setAiTakeaways] = useState<string | null>(null);
  const [aiNotesDigest, setAiNotesDigest] = useState<string | null>(null);

  // Q&A state
  const [question, setQuestion] = useState(() => initialPrompt?.prompt ?? '');
  const [qaQuotes, setQaQuotes] = useState<GroundedQuote[]>([]);
  const [qaAiAnswer, setQaAiAnswer] = useState<string | null>(null);
  const [selectedCharacterName, setSelectedCharacterName] = useState<string | null>(null);
  const [mindMapFilter, setMindMapFilter] = useState('');

  const book = useMemo(
    () => books.find((b) => b.id === selectedBookId) ?? books[0] ?? null,
    [books, selectedBookId]
  );
  latestBookIdRef.current = book?.id ?? null;

  const bookNotes = useMemo(
    () => notes.filter((n) => n.bookId === book?.id),
    [notes, book?.id]
  );

  const mindMapTree = useMemo(() => {
    if (!book) return null;
    const textsByIdx = new Array<string>(book.chapters.length).fill('');
    for (const rec of chapterRecords) {
      if (rec.chapterIndex >= 0 && rec.chapterIndex < textsByIdx.length) {
        textsByIdx[rec.chapterIndex] = rec.text;
      }
    }
    return buildBookMindMapTree(book, textsByIdx);
  }, [book, chapterRecords]);

  const filteredMindMapBranches = useMemo(() => {
    if (!mindMapTree) return [];
    const q = mindMapFilter.trim().toLowerCase();
    if (!q) return mindMapTree.branches;
    return mindMapTree.branches.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.keyPoints.some((pt) => pt.toLowerCase().includes(q))
    );
  }, [mindMapTree, mindMapFilter]);

  useEffect(() => {
    // Switching books cancels any in-flight LLM request so stale answers cannot leak across books.
    llmRequestGenRef.current += 1;
    llmAbortRef.current?.abort();
    llmAbortRef.current = null;
    setChapterIdx(0);
    setAiChapterSummary(null);
    setAiBookSummary(null);
    setAiCharactersAnalysis(null);
    setAiTakeaways(null);
    setAiNotesDigest(null);
    setQaQuotes([]);
    setQaAiAnswer(null);
    setSelectedCharacterName(null);
    setMindMapFilter('');
  }, [book?.id]);

  useEffect(() => {
    return () => {
      llmRequestGenRef.current += 1;
      llmAbortRef.current?.abort();
      llmAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    setAiChapterSummary(null);
  }, [chapterIdx]);

  const bookRef = useRef(book);
  bookRef.current = book;

  // Stable content signature for the eagerly loaded first 40 chapters so 3s playback progress
  // saves or metadata edits never flash the loading spinner, re-read IndexedDB 40 times, or
  // re-run all offline NLP analyzers.
  const bookChaptersKey = useMemo(() => {
    if (!book) return '';
    const limit = Math.min(book.chapters.length, COMPANION_CHAPTER_LOAD_LIMIT);
    const parts: string[] = [book.id, String(book.chapters.length)];
    for (let i = 0; i < limit; i++) {
      const ch = book.chapters[i];
      parts.push(
        `${ch.id}:${ch.title}:${ch.hasStoredText ? 1 : 0}:${ch.textContent?.length ?? 0}`
      );
    }
    return parts.join('|');
  }, [book]);

  // Load up to 40 chapters of text in a single IndexedDB readonly transaction
  useEffect(() => {
    const curBook = bookRef.current;
    if (!bookChaptersKey || !curBook) {
      setChapterRecords([]);
      return;
    }
    let cancelled = false;
    setIsLoadingBookText(true);
    void (async () => {
      const slice = curBook.chapters.slice(0, COMPANION_CHAPTER_LOAD_LIMIT);
      const texts = await loadBookChapterTexts(curBook.id, slice).catch(() =>
        slice.map((ch) => ch.textContent ?? '')
      );
      if (cancelled) return;
      const records: ChapterTextRecord[] = [];
      for (let i = 0; i < slice.length; i++) {
        const ch = slice[i];
        const txt = texts[i] ?? '';
        if (txt.trim()) {
          records.push({ chapterIndex: i, chapterTitle: ch.title, text: txt });
        }
      }
      setChapterRecords(records);
      setIsLoadingBookText(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [bookChaptersKey]);

  // Single-chapter summary works for ANY chapter on demand, even when the
  // chapter is beyond the eagerly loaded 40-chapter window (P2-09).
  const onDemandTargetChapter = book?.chapters[chapterIdx] ?? null;
  const onDemandBookId = book?.id ?? '';
  const onDemandChapterId = onDemandTargetChapter?.id ?? '';
  const onDemandChapterTitle = onDemandTargetChapter?.title ?? '';
  const onDemandChapterHasStored = Boolean(onDemandTargetChapter?.hasStoredText);
  const onDemandChapterInlineLen = onDemandTargetChapter?.textContent?.length ?? 0;

  useEffect(() => {
    const curBook = bookRef.current;
    const ch = curBook?.chapters[chapterIdx];
    if (!onDemandBookId || !ch || chapterRecords.some((r) => r.chapterIndex === chapterIdx)) {
      setOnDemandChapter(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const txt = await loadBookChapterText(onDemandBookId, ch);
      if (cancelled) return;
      setOnDemandChapter(
        txt.trim()
          ? { chapterIndex: chapterIdx, chapterTitle: onDemandChapterTitle, text: txt }
          : null
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [
    onDemandBookId,
    chapterIdx,
    onDemandChapterId,
    onDemandChapterTitle,
    onDemandChapterHasStored,
    onDemandChapterInlineLen,
    chapterRecords,
  ]);

  const currentChapterRecord = useMemo(
    () =>
      chapterRecords.find((r) => r.chapterIndex === chapterIdx) ??
      (onDemandChapter?.chapterIndex === chapterIdx ? onDemandChapter : null) ??
      chapterRecords[0] ??
      null,
    [chapterRecords, onDemandChapter, chapterIdx]
  );

  const offlineChapterSum = useMemo(
    () =>
      currentChapterRecord
        ? summarizeChapterOffline(
            currentChapterRecord.chapterIndex,
            currentChapterRecord.chapterTitle,
            currentChapterRecord.text,
            4
          )
        : null,
    [currentChapterRecord]
  );

  const offlineBookSum = useMemo(() => summarizeBookOffline(chapterRecords, 8), [chapterRecords]);
  const offlineTakeaways = offlineBookSum.topTakeaways;
  const characterGraph = useMemo(() => analyzeCharactersOffline(chapterRecords), [chapterRecords]);
  const characterGraphLayout = useMemo(() => {
    const cx = 230;
    const cy = 160;
    const radius = 112;
    const count = characterGraph.nodes.length;
    const positions = new Map<string, { x: number; y: number }>();
    let maxMentions = 1;
    characterGraph.nodes.forEach((n, idx) => {
      if (n.mentions > maxMentions) maxMentions = n.mentions;
      const angle = (idx / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
      positions.set(n.name, {
        x: count === 1 ? cx : cx + Math.cos(angle) * radius,
        y: count === 1 ? cy : cy + Math.sin(angle) * radius,
      });
    });
    return { positions, maxMentions };
  }, [characterGraph.nodes]);
  const bookTitle = book?.title ?? '';
  const offlineNotesMd = useMemo(
    () => (bookTitle ? organizeNotesOffline(bookTitle, bookNotes) : ''),
    [bookTitle, bookNotes]
  );

  const updateAiConfig = (partial: Partial<typeof settings.aiConfig>) => {
    updateSettings({ aiConfig: { ...settings.aiConfig, ...partial } });
  };

  const handleTestLlm = async () => {
    if (isTestingLlm) return;
    setIsTestingLlm(true);
    try {
      const res = await testLlmConnection(settings.aiConfig);
      setLlmStatusMsg(res.message);
      if (res.models.length > 0) setDiscoveredModels(res.models);
      showToast(res.message, res.ok ? 'success' : 'error');
    } finally {
      setIsTestingLlm(false);
    }
  };

  const jumpToCitation = (q: GroundedQuote) => {
    if (!book) return;
    const matchedRec =
      (onDemandChapter?.chapterIndex === q.chapterIndex ? onDemandChapter : null) ??
      chapterRecords.find((r) => r.chapterIndex === q.chapterIndex);
    const chapterText = matchedRec?.text ?? book.chapters[q.chapterIndex]?.textContent ?? '';
    const paragraphIndex = locateQuoteParagraphIndex(chapterText, q.quote);
    setPendingReaderJump({
      bookId: book.id,
      chapterIndex: q.chapterIndex,
      paragraphIndex,
    });
    openBookReader(book.id);
  };

  const runLlmTask = async (
    systemPrompt: string,
    userPrompt: string,
    onDone: (text: string) => void
  ) => {
    if (settings.aiConfig.provider !== 'openai-compat') {
      showToast(t('companion.switchToLlmToast'), 'warning');
      setShowModelConfig(true);
      return;
    }
    // Cancel any previous in-flight request and tag this one with a generation + book id.
    llmAbortRef.current?.abort();
    const controller = new AbortController();
    llmAbortRef.current = controller;
    const gen = ++llmRequestGenRef.current;
    const bookIdAtStart = book?.id ?? null;

    setIsGeneratingAi(true);
    try {
      const answer = await chatComplete(
        settings.aiConfig,
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: clampCompanionPrompt(userPrompt) },
        ],
        controller.signal
      );
      // Drop stale responses from an aborted request or a book that has since changed.
      if (gen !== llmRequestGenRef.current) return;
      if ((latestBookIdRef.current ?? null) !== bookIdAtStart) return;
      onDone(answer);
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof Error && err.name === 'AbortError') return;
      showToast(err instanceof Error ? err.message : t('companion.llmGenerateFailed'), 'error');
    } finally {
      if (gen === llmRequestGenRef.current) {
        setIsGeneratingAi(false);
        if (llmAbortRef.current === controller) llmAbortRef.current = null;
      }
    }
  };

  const handleAskQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || !book) return;

    // Step 1: Always retrieve real grounded verbatim quotes from the book first!
    const retrieved = retrieveGroundedPassages(q, chapterRecords, 5);
    setQaQuotes(retrieved);
    setQaAiAnswer(null);

    if (retrieved.length === 0) {
      showToast(t('companion.qaNoMatchToast'), 'info');
      return;
    }

    // Step 2: If local Ollama / compatible LLM is enabled, synthesize an answer grounded ONLY on retrieved excerpts
    if (settings.aiConfig.provider === 'openai-compat') {
      const contextBlock = retrieved
        .map((r, i) =>
          t('companion.qaContextLine', { index: i + 1, chapter: r.chapterTitle, quote: r.quote })
        )
        .join('\n');
      await runLlmTask(
        t('companion.qaSystemPrompt'),
        t('companion.qaUserPrompt', { title: book.title, question: q, context: contextBlock }),
        (ans) => setQaAiAnswer(ans)
      );
    }
  };

  if (!book) {
    return (
      <div className="p-10 text-center rounded-3xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
        <p className="font-medium">{t('companion.noBookEmpty')}</p>
      </div>
    );
  }

  return (
    <div className="echo-page max-w-6xl">
      {/* Header & Controls */}
      <CompanionHeader
        isEn={isEn}
        book={book}
        books={books}
        onSelectBook={setSelectedBookId}
        settings={settings}
        onToggleModelConfig={() => setShowModelConfig((v) => !v)}
      />

      {/* Explicit notice when the book exceeds the eager offline-analysis window */}
      {book.chapters.length > COMPANION_CHAPTER_LOAD_LIMIT && (
        <div
          role="note"
          className="p-3 rounded-2xl border text-xs leading-relaxed"
          style={{
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--accent)',
            color: 'var(--text-secondary)',
          }}
        >
          {t('ui.thisBookHasChaptersWhole', { p0: book.chapters.length, p1: COMPANION_CHAPTER_LOAD_LIMIT })}
        </div>
      )}

      {/* Collapsible Model Configuration Drawer */}
      {showModelConfig && (
        <section
          className="rounded-3xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-sm flex items-center gap-1.5">
              <Bot className="w-4 h-4 text-[var(--accent-text)]" />
              <span>{t('companion.configTitle')}</span>
            </h3>
            <div className="inline-flex p-0.5 rounded-xl border text-xs" style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                aria-pressed={settings.aiConfig.provider === 'offline-extractive'}
                onClick={() => updateAiConfig({ provider: 'offline-extractive' })}
                className="px-3 py-1 rounded-lg font-medium cursor-pointer"
                style={
                  settings.aiConfig.provider === 'offline-extractive'
                    ? { backgroundColor: 'var(--accent)', color: '#fff' }
                    : { color: 'var(--text-secondary)' }
                }
              >
                {t('companion.modeOfflineBtn')}
              </button>
              <button
                type="button"
                aria-pressed={settings.aiConfig.provider === 'openai-compat'}
                onClick={() => updateAiConfig({ provider: 'openai-compat' })}
                className="px-3 py-1 rounded-lg font-medium cursor-pointer"
                style={
                  settings.aiConfig.provider === 'openai-compat'
                    ? { backgroundColor: 'var(--accent)', color: '#fff' }
                    : { color: 'var(--text-secondary)' }
                }
              >
                {t('companion.modeLlmBtn')}
              </button>
            </div>
          </div>

          {settings.aiConfig.provider === 'openai-compat' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {LLM_ENDPOINT_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => updateAiConfig({ baseUrl: p.baseUrl, model: p.model })}
                    className="p-2.5 rounded-xl border text-left cursor-pointer hover:border-[var(--accent)] transition-colors"
                    style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="text-xs font-semibold">{p.label}</div>
                    <div className="text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {p.hint}
                    </div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block mb-1" style={{ color: 'var(--text-secondary)' }}>
                    {t('companion.baseUrlLabel')}
                  </label>
                  <input
                    type="text"
                    aria-label={t('companion.baseUrlLabel')}
                    value={settings.aiConfig.baseUrl}
                    onChange={(e) => updateAiConfig({ baseUrl: e.target.value })}
                    placeholder="http://localhost:11434/v1"
                    className="w-full px-3 py-2 rounded-xl border font-mono outline-none"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div>
                  <label className="block mb-1" style={{ color: 'var(--text-secondary)' }}>
                    {t('companion.modelIdLabel')}
                  </label>
                  <input
                    type="text"
                    aria-label={t('companion.modelIdLabel')}
                    list="discovered-llm-models"
                    value={settings.aiConfig.model}
                    onChange={(e) => updateAiConfig({ model: e.target.value })}
                    placeholder="qwen2.5:7b"
                    className="w-full px-3 py-2 rounded-xl border font-mono outline-none"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  {discoveredModels.length > 0 && (
                    <datalist id="discovered-llm-models">
                      {discoveredModels.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  )}
                </div>
                <div>
                  <label className="block mb-1" style={{ color: 'var(--text-secondary)' }}>
                    {t('companion.apiKeyLabel')}
                  </label>
                  <div
                    className="flex items-center gap-1.5 px-3 py-1 rounded-xl border focus-within:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <input
                      type={showApiKey ? 'text' : 'password'}
                      aria-label={t('companion.apiKeyLabel')}
                      value={settings.aiConfig.apiKey}
                      onChange={(e) => updateAiConfig({ apiKey: e.target.value })}
                      placeholder={t('companion.apiKeyPlaceholder')}
                      className="flex-1 bg-transparent font-mono outline-none min-w-0 py-1"
                      style={{ color: 'var(--text-primary)' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey((v) => !v)}
                      aria-label={t('music.togglePasswordVisibility')}
                      className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {showApiKey ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={isTestingLlm}
                  onClick={() => void handleTestLlm()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  {isTestingLlm ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wifi className="w-3.5 h-3.5" />}
                  <span>{t('companion.testLlmBtn')}</span>
                </button>
                {llmStatusMsg && (
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {llmStatusMsg}
                  </span>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Companion Function Tabs */}
      <CompanionTabs
        tab={tab}
        onSelect={setTab}
        characterCount={characterGraph.nodes.length}
        noteCount={bookNotes.length}
      />

      {isLoadingBookText ? (
        <div className="py-16 flex flex-col items-center gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-[var(--accent-text)]" />
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {t('companion.loadingTextIndex')}
          </p>
        </div>
      ) : chapterRecords.length === 0 && tab !== 'notes' ? (
        <div className="echo-empty-state">
          <div
            className="w-11 h-11 rounded-2xl mx-auto flex items-center justify-center"
            style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
          >
            <BookOpen className="w-5 h-5" />
          </div>
          <p className="font-semibold text-sm">{t('companion.audioOnlyTitle', { title: book.title })}</p>
          <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
            {t('companion.audioOnlyDesc')}
          </p>
        </div>
      ) : (
        <>
          {/* TAB 1: Chapter & Full-Book Summaries */}
          {tab === 'summary' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Chapter Summary */}
              <section
                className="rounded-3xl border p-5 space-y-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-base">{t('companion.chapterSummaryTitle')}</h3>
                  <select
                    value={chapterIdx}
                    aria-label={t('companion.selectChapterAria')}
                    onChange={(e) => setChapterIdx(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-xl border text-xs outline-none max-w-[200px]"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {chapterRecords.map((r) => (
                      <option key={r.chapterIndex} value={r.chapterIndex}>
                        {r.chapterIndex + 1}. {r.chapterTitle}
                      </option>
                    ))}
                  </select>
                </div>

                {offlineChapterSum && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                        style={{ backgroundColor: 'rgba(47,125,87,0.14)', color: 'var(--success)' }}
                      >
                        {t('companion.extractiveQuotesBadge')}
                      </span>
                      {offlineChapterSum.keywords.slice(0, 5).map((kw) => (
                        <span
                          key={kw}
                          className="px-2 py-0.5 rounded-full text-[10px]"
                          style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                        >
                          #{kw}
                        </span>
                      ))}
                    </div>

                    <div className="space-y-2">
                      {offlineChapterSum.quotes.map((q, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => jumpToCitation(q)}
                          className="w-full text-left p-3 rounded-xl border-l-2 hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer text-xs sm:text-sm leading-relaxed font-serif-editorial"
                          style={{
                            backgroundColor: 'var(--bg-app)',
                            borderLeftColor: 'var(--success)',
                          }}
                        >
                          “{q.quote}”
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t space-y-3" style={{ borderColor: 'var(--border-subtle)' }}>
                  <button
                    type="button"
                    disabled={isGeneratingAi || !currentChapterRecord}
                    onClick={() =>
                      currentChapterRecord &&
                      void runLlmTask(
                        t('companion.chapterSummarySystemPrompt'),
                        t('companion.chapterSummaryUserPrompt', {
                          title: book.title,
                          chapter: currentChapterRecord.chapterTitle,
                          text: currentChapterRecord.text,
                        }),
                        setAiChapterSummary
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                  >
                    {isGeneratingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>{t('companion.chapterSummaryLlmBtn')}</span>
                  </button>

                  {aiChapterSummary && (
                    <div
                      className="p-3.5 rounded-2xl border space-y-2"
                      style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--accent)' }}
                    >
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                        style={{ backgroundColor: 'var(--accent)', color: '#fff' }}
                      >
                        <Sparkles className="w-2.5 h-2.5" />
                        {t('companion.aiGeneratedBadge', { model: settings.aiConfig.model })}
                      </span>
                      <div className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed">
                        {aiChapterSummary}
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Full-Book Summary */}
              <section
                className="rounded-3xl border p-5 space-y-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                <h3 className="font-semibold text-base">{t('companion.bookOverviewTitle')}</h3>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {offlineBookSum.overview}
                </p>

                <div className="space-y-2 max-h-[290px] overflow-y-auto pr-1">
                  {offlineBookSum.chapterDigests.map((d) => (
                    <div
                      key={d.chapterIndex}
                      className="p-3 rounded-xl border text-xs space-y-1"
                      style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="font-semibold" style={{ color: 'var(--accent-text)' }}>
                        {d.chapterIndex + 1}. {d.chapterTitle}
                      </div>
                      <div className="line-clamp-2 font-serif-editorial" style={{ color: 'var(--text-secondary)' }}>
                        📖 “{d.leadQuote}”
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t space-y-3" style={{ borderColor: 'var(--border-subtle)' }}>
                  <button
                    type="button"
                    disabled={isGeneratingAi}
                    onClick={() => {
                      const digestInput = offlineBookSum.chapterDigests
                        .map((d) => `${d.chapterTitle}: ${d.leadQuote}`)
                        .join('\n');
                      void runLlmTask(
                        t('companion.bookSummarySystemPrompt'),
                        t('companion.bookSummaryUserPrompt', {
                          title: book.title,
                          author: book.author,
                          digest: digestInput,
                        }),
                        setAiBookSummary
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                  >
                    {isGeneratingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>{t('companion.bookSummaryLlmBtn')}</span>
                  </button>

                  {aiBookSummary && (
                    <div
                      className="p-3.5 rounded-2xl border space-y-2"
                      style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--accent)' }}
                    >
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                        style={{ backgroundColor: 'var(--accent)', color: '#fff' }}
                      >
                        <Sparkles className="w-2.5 h-2.5" />
                        {t('companion.aiGeneratedBadge', { model: settings.aiConfig.model })}
                      </span>
                      <div className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed">
                        {aiBookSummary}
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Whole-book Offline Mind Map Outline + Markmap / XMind Export */}
              {mindMapTree && mindMapTree.branches.length > 0 && (
                <section
                  className="col-span-full rounded-3xl border p-5 sm:p-6 space-y-4"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <GitBranch className="w-4 h-4" style={{ color: 'var(--accent-text)' }} />
                      <h3 className="font-semibold text-base">
                        {t('companion.mindMapTitle')}
                      </h3>
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-medium font-tabular"
                        style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
                      >
                        {filteredMindMapBranches.length}/{mindMapTree.branches.length}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {mindMapTree.branches.length > 4 && (
                        <input
                          type="search"
                          value={mindMapFilter}
                          onChange={(e) => setMindMapFilter(e.target.value)}
                          placeholder={t('companion.mindMapFilterPlaceholder')}
                          aria-label={t('companion.mindMapFilterPlaceholder')}
                          className="px-2.5 py-1 rounded-xl border text-xs outline-none w-40 sm:w-48"
                          style={{
                            backgroundColor: 'var(--bg-app)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const md = exportMindMapToMarkdown(mindMapTree);
                          void copyTextToClipboard(md).then((ok) => {
                            showToast(
                              ok ? t('companion.mindMapCopied') : t('companion.copyFailedToast'),
                              ok ? 'success' : 'error'
                            );
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{t('companion.mindMapCopy')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const md = exportMindMapToMarkdown(mindMapTree);
                          void exportTextFile(
                            `${sanitizeFilename(book.title)}-mindmap.md`,
                            md,
                            'text/markdown;charset=utf-8'
                          ).then((result) => {
                            if (result !== 'cancelled') {
                              showToast(t('companion.mindMapExported'), 'success');
                            }
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--accent-text)',
                        }}
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{t('companion.mindMapExport')}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[360px] overflow-y-auto pr-1">
                    {filteredMindMapBranches.map((branch) => (
                      <div
                        key={branch.chapterIndex}
                        className="rounded-2xl border p-3.5 space-y-1.5"
                        style={{
                          backgroundColor: 'var(--bg-app)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setPendingReaderJump({
                              bookId: book.id,
                              chapterIndex: branch.chapterIndex,
                              paragraphIndex: 0,
                            });
                            openBookReader(book.id);
                          }}
                          className="text-left text-xs font-semibold hover:underline cursor-pointer flex items-center gap-1.5"
                          style={{ color: 'var(--accent-text)' }}
                        >
                          <span className="opacity-60">#{branch.chapterIndex + 1}</span>
                          <span className="line-clamp-1">{branch.title}</span>
                        </button>
                        {branch.keyPoints.length > 0 && (
                          <ul
                            className="space-y-1 pl-3 border-l-2 text-xs leading-relaxed"
                            style={{
                              borderColor: 'var(--border-strong)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            {branch.keyPoints.map((pt, idx) => (
                              <li key={idx} className="line-clamp-2">
                                {pt}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* TAB 2: Character Relationship Graph */}
          {tab === 'characters' && (
            <section
              className="rounded-3xl border p-5 sm:p-6 space-y-5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-base">{t('companion.charactersTitle')}</h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {t('companion.charactersSubtitle')}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isGeneratingAi || characterGraph.nodes.length === 0}
                  onClick={() => {
                    const summaryStr = characterGraph.nodes
                      .map((n) =>
                        t('companion.characterPromptLine', {
                          name: n.name,
                          mentions: n.mentions,
                          dialogue: n.dialogueLines,
                          quote: n.sampleQuote,
                        })
                      )
                      .join('\n');
                    const edgesStr = characterGraph.edges
                      .map((e) =>
                        t('companion.characterEdgeLine', {
                          source: e.source,
                          target: e.target,
                          weight: e.weight,
                        })
                      )
                      .join('\n');
                    void runLlmTask(
                      t('companion.charactersSystemPrompt'),
                      t('companion.charactersUserPrompt', {
                        title: book.title,
                        characters: summaryStr,
                        edges: edgesStr,
                      }),
                      setAiCharactersAnalysis
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t('companion.charactersLlmBtn')}</span>
                </button>
              </div>

              {characterGraph.nodes.length === 0 ? (
                <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  {t('companion.charactersEmpty')}
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                  {/* Adaptive SVG Radial Relationship Graph */}
                  <div
                    className="lg:col-span-7 rounded-2xl border p-3"
                    style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
                  >
                    <svg
                      viewBox="0 0 460 320"
                      className="w-full h-72"
                      role="img"
                      aria-label={t('companion.charactersGraphAria')}
                    >
                      {characterGraph.edges.map((edge) => {
                        const p1 = characterGraphLayout.positions.get(edge.source);
                        const p2 = characterGraphLayout.positions.get(edge.target);
                        if (!p1 || !p2) return null;
                        const highlighted =
                          selectedCharacterName === edge.source ||
                          selectedCharacterName === edge.target;
                        return (
                          <line
                            key={`${edge.source}-${edge.target}`}
                            x1={p1.x}
                            y1={p1.y}
                            x2={p2.x}
                            y2={p2.y}
                            stroke={highlighted ? 'var(--accent)' : 'var(--border-strong)'}
                            strokeWidth={Math.min(5, 1.2 + edge.weight * 0.7)}
                            strokeOpacity={highlighted ? 0.9 : 0.55}
                          />
                        );
                      })}
                      {characterGraph.nodes.map((node) => {
                        const pos = characterGraphLayout.positions.get(node.name);
                        if (!pos) return null;
                        const r =
                          16 +
                          Math.round((node.mentions / characterGraphLayout.maxMentions) * 14);
                        const active = selectedCharacterName === node.name;
                        return (
                          <g
                            key={node.name}
                            onClick={() => setSelectedCharacterName(node.name)}
                            className="cursor-pointer"
                          >
                            <circle
                              cx={pos.x}
                              cy={pos.y}
                              r={r}
                              fill={active ? 'var(--accent)' : 'var(--bg-surface)'}
                              stroke="var(--accent)"
                              strokeWidth={active ? 3 : 1.8}
                            />
                            <text
                              x={pos.x}
                              y={pos.y + 4}
                              textAnchor="middle"
                              fontSize="11"
                              fontWeight="600"
                              fill={active ? '#fff' : 'var(--text-primary)'}
                            >
                              {node.name.slice(0, 6)}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  {/* Character Details List */}
                  <div className="lg:col-span-5 space-y-2 max-h-72 overflow-y-auto pr-1">
                    {characterGraph.nodes.map((node) => {
                      const active = selectedCharacterName === node.name;
                      return (
                        <button
                          key={node.name}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSelectedCharacterName(node.name)}
                          className="w-full text-left p-3 rounded-2xl border cursor-pointer transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                            borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                          }}
                        >
                          <div className="flex items-center justify-between text-xs font-semibold">
                            <span>{node.name}</span>
                            <span style={{ color: 'var(--text-muted)' }}>
                              {t('companion.characterStats', { mentions: node.mentions, dialogue: node.dialogueLines })}
                            </span>
                          </div>
                          {node.sampleQuote && (
                            <p
                              className="text-[11px] mt-1 line-clamp-2 font-serif-editorial"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              📖 “{node.sampleQuote}”
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {aiCharactersAnalysis && (
                <div
                  className="p-4 rounded-2xl border space-y-2"
                  style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--accent)' }}
                >
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                    style={{ backgroundColor: 'var(--accent)', color: '#fff' }}
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    {t('companion.aiCharactersBadge', { model: settings.aiConfig.model })}
                  </span>
                  <div className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed">
                    {aiCharactersAnalysis}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* TAB 3: Key Takeaways */}
          {tab === 'takeaways' && (
            <section
              className="rounded-3xl border p-5 sm:p-6 space-y-4"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-base">{t('companion.takeawaysTitle')}</h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {t('companion.takeawaysSubtitle')}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isGeneratingAi || offlineTakeaways.length === 0}
                  onClick={() => {
                    const input = offlineTakeaways
                      .map((q, i) => `${i + 1}. [${q.chapterTitle}] ${q.quote}`)
                      .join('\n');
                    void runLlmTask(
                      t('companion.takeawaysSystemPrompt'),
                      t('companion.takeawaysUserPrompt', { title: book.title, quotes: input }),
                      setAiTakeaways
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t('companion.takeawaysLlmBtn')}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {offlineTakeaways.map((q, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => jumpToCitation(q)}
                    className="text-left p-4 rounded-2xl border hover:border-[var(--accent)] transition-colors cursor-pointer space-y-2"
                    style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold" style={{ color: 'var(--success)' }}>
                        {t('companion.quoteSourceBadge', { chapter: q.chapterTitle })}
                      </span>
                      <span style={{ color: 'var(--text-muted)' }}>{t('companion.clickToJump')}</span>
                    </div>
                    <p className="text-xs sm:text-sm leading-relaxed font-serif-editorial">
                      “{q.quote}”
                    </p>
                  </button>
                ))}
              </div>

              {aiTakeaways && (
                <div
                  className="p-4 rounded-2xl border space-y-2"
                  style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--accent)' }}
                >
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                    style={{ backgroundColor: 'var(--accent)', color: '#fff' }}
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    {t('companion.aiTakeawaysBadge', { model: settings.aiConfig.model })}
                  </span>
                  <div className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed">
                    {aiTakeaways}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* TAB 4: Grounded Book Q&A */}
          {tab === 'qa' && (
            <section
              className="rounded-3xl border p-5 sm:p-6 space-y-5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <div>
                <h3 className="font-semibold text-base">{t('companion.qaTitle')}</h3>
                <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                  {t('companion.qaSubtitle')}
                </p>
              </div>

              <form onSubmit={(e) => void handleAskQuestion(e)} className="flex gap-2">
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && question) {
                      e.stopPropagation();
                      setQuestion('');
                    }
                  }}
                  aria-label={t('companion.qaInputAria', { title: book.title })}
                  placeholder={t('companion.qaInputPlaceholder', { title: book.title })}
                  className="flex-1 px-4 py-2.5 rounded-xl border text-xs sm:text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="submit"
                  disabled={isGeneratingAi || !question.trim()}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  {isGeneratingAi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>{t('companion.qaSubmitBtn')}</span>
                </button>
              </form>

              {qaAiAnswer && (
                <div
                  className="p-4 rounded-2xl border space-y-2"
                  style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--accent)' }}
                >
                  <span
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                    style={{ backgroundColor: 'var(--accent)', color: '#fff' }}
                  >
                    <Sparkles className="w-3 h-3" />
                    {t('companion.qaAiAnswerBadge', { model: settings.aiConfig.model })}
                  </span>
                  <div className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed">
                    {qaAiAnswer}
                  </div>
                </div>
              )}

              {qaQuotes.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--success)' }}>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{t('companion.qaMatchesHeader', { count: qaQuotes.length })}</span>
                  </div>
                  {qaQuotes.map((q, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => jumpToCitation(q)}
                      className="w-full text-left p-3.5 rounded-2xl border-l-2 hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer space-y-1"
                      style={{
                        backgroundColor: 'var(--bg-app)',
                        borderLeftColor: 'var(--success)',
                      }}
                    >
                      <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        <span>
                          {t('companion.qaMatchMeta', {
                            index: idx + 1,
                            chapter: q.chapterTitle,
                            sentence: q.sentenceIndex + 1,
                          })}
                        </span>
                        <span style={{ color: 'var(--accent-text)' }}>{t('companion.qaJumpToLine')}</span>
                      </div>
                      <p className="text-xs sm:text-sm font-serif-editorial leading-relaxed">
                        “{q.quote}”
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* TAB 5: Notes Organizer */}
          {tab === 'notes' && (
            <section
              className="rounded-3xl border p-5 sm:p-6 space-y-4"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-base">{t('companion.notesTitle', { title: book.title })}</h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {t('companion.notesSubtitle')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void copyTextToClipboard(aiNotesDigest || offlineNotesMd).then((ok) => {
                        showToast(
                          ok ? t('companion.notesCopiedToast') : t('companion.copyFailedToast'),
                          ok ? 'success' : 'error'
                        );
                      });
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{t('companion.copyMarkdownBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void exportTextFile(
                        `${sanitizeFilename(book.title)}-study-notes.md`,
                        aiNotesDigest || offlineNotesMd,
                        'text/markdown;charset=utf-8'
                      ).then((result) => {
                        if (result !== 'cancelled') {
                          showToast(t('companion.notesExportedToast'), 'success');
                        }
                      });
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{t('companion.exportMdBtn')}</span>
                  </button>
                  {bookNotes.length > 0 && (
                    <button
                      type="button"
                      disabled={isGeneratingAi}
                      onClick={() =>
                        void runLlmTask(
                          t('companion.notesSystemPrompt'),
                          offlineNotesMd,
                          setAiNotesDigest
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{t('companion.notesLlmBtn')}</span>
                    </button>
                  )}
                </div>
              </div>

              <pre
                className="w-full max-h-[420px] overflow-y-auto p-4 rounded-2xl border text-xs whitespace-pre-wrap leading-relaxed font-mono"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                {aiNotesDigest || offlineNotesMd}
              </pre>
            </section>
          )}
        </>
      )}
    </div>
  );
};
