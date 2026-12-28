import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  Brain,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Lightbulb,
  Loader2,
  MessageSquareQuote,
  Network,
  Send,
  Settings2,
  Sparkles,
  Wifi,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { loadBookChapterText } from '../studio/audiobookBuilder';
import {
  analyzeCharactersOffline,
  type ChapterTextRecord,
  extractKeyTakeawaysOffline,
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

type CompanionTab = 'summary' | 'characters' | 'takeaways' | 'qa' | 'notes';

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
    playBook,
    resolvedLocale,
    showToast,
  } = useEchoShelf();
  const isEn = resolvedLocale === 'en';

  const [selectedBookId, setSelectedBookId] = useState(activeBook?.id ?? books[0]?.id ?? '');
  const [chapterIdx, setChapterIdx] = useState(activeChapterIndex || 0);
  const [tab, setTab] = useState<CompanionTab>('summary');
  const [showModelConfig, setShowModelConfig] = useState(false);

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
  const [question, setQuestion] = useState('');
  const [qaQuotes, setQaQuotes] = useState<GroundedQuote[]>([]);
  const [qaAiAnswer, setQaAiAnswer] = useState<string | null>(null);
  const [selectedCharacterName, setSelectedCharacterName] = useState<string | null>(null);

  const book = useMemo(
    () => books.find((b) => b.id === selectedBookId) ?? books[0] ?? null,
    [books, selectedBookId]
  );
  latestBookIdRef.current = book?.id ?? null;

  const bookNotes = useMemo(
    () => notes.filter((n) => n.bookId === book?.id),
    [notes, book?.id]
  );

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

  // Load up to 40 chapters of text for offline & grounded analysis
  useEffect(() => {
    if (!book) {
      setChapterRecords([]);
      return;
    }
    let cancelled = false;
    setIsLoadingBookText(true);
    void (async () => {
      const records: ChapterTextRecord[] = [];
      const limit = Math.min(book.chapters.length, COMPANION_CHAPTER_LOAD_LIMIT);
      for (let i = 0; i < limit; i++) {
        const ch = book.chapters[i];
        const txt = await loadBookChapterText(book.id, ch);
        if (txt.trim()) {
          records.push({ chapterIndex: i, chapterTitle: ch.title, text: txt });
        }
      }
      if (!cancelled) {
        setChapterRecords(records);
        setIsLoadingBookText(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [book]);

  // Single-chapter summary works for ANY chapter on demand, even when the
  // chapter is beyond the eagerly loaded 40-chapter window (P2-09).
  useEffect(() => {
    if (!book) {
      setOnDemandChapter(null);
      return;
    }
    const ch = book.chapters[chapterIdx];
    if (!ch || chapterRecords.some((r) => r.chapterIndex === chapterIdx)) {
      setOnDemandChapter(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const txt = await loadBookChapterText(book.id, ch);
      if (cancelled) return;
      setOnDemandChapter(
        txt.trim() ? { chapterIndex: chapterIdx, chapterTitle: ch.title, text: txt } : null
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [book, chapterIdx, chapterRecords]);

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

  const offlineBookSum = useMemo(() => summarizeBookOffline(chapterRecords), [chapterRecords]);
  const characterGraph = useMemo(() => analyzeCharactersOffline(chapterRecords), [chapterRecords]);
  const offlineTakeaways = useMemo(
    () => extractKeyTakeawaysOffline(chapterRecords, 8),
    [chapterRecords]
  );
  const offlineNotesMd = useMemo(
    () => (book ? organizeNotesOffline(book.title, bookNotes) : ''),
    [book, bookNotes]
  );

  const updateAiConfig = (partial: Partial<typeof settings.aiConfig>) => {
    updateSettings({ aiConfig: { ...settings.aiConfig, ...partial } });
  };

  const handleTestLlm = async () => {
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
    playBook(book.id, {
      chapterIndex: q.chapterIndex,
      sentenceIndex: q.sentenceIndex,
      mode: 'tts',
      autoPlay: true,
      expandPlayer: true,
    });
  };

  const runLlmTask = async (
    systemPrompt: string,
    userPrompt: string,
    onDone: (text: string) => void
  ) => {
    if (settings.aiConfig.provider !== 'openai-compat') {
      showToast('请先切换到「本地 Ollama / 兼容大模型」模式并配置连接', 'warning');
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
      showToast(err instanceof Error ? err.message : '大模型生成失败', 'error');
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
      showToast('在当前书籍原文中未检索到与该问题直接相关的段落', 'info');
      return;
    }

    // Step 2: If local Ollama / compatible LLM is enabled, synthesize an answer grounded ONLY on retrieved excerpts
    if (settings.aiConfig.provider === 'openai-compat') {
      const contextBlock = retrieved
        .map((r, i) => `[原文${i + 1} · ${r.chapterTitle}] ${r.quote}`)
        .join('\n');
      await runLlmTask(
        '你是严谨的阅读伴读助手。请严格基于用户提供的书籍原文片段作答，明确标出引用的编号（如[原文1]），切勿编造原文未提及的事实。使用简体中文回答。',
        `书名：《${book.title}》\n问题：${q}\n\n检索到的书籍原文片段：\n${contextBlock}`,
        (ans) => setQaAiAnswer(ans)
      );
    }
  };

  if (!book) {
    return (
      <div className="p-10 text-center rounded-3xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
        <p className="font-medium">请先导入或选择一本书籍以启用 AI 智能伴读。</p>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-6xl">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="font-serif-editorial text-2xl font-bold flex items-center gap-2">
            <Brain className="w-6 h-6 text-[var(--accent)]" />
            <span>{isEn ? 'AI Reading Companion' : 'AI 智能伴读'}</span>
          </h2>
          <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            {isEn
              ? 'Built-in 100% offline extractive analysis (zero API) or connect local Ollama / LM Studio / OpenAI-compatible LLMs. Strictly distinguishes verbatim quotes from AI synthesis.'
              : '默认内置 100% 离线原文抽取分析（零 API），也可接入本地 Ollama / LM Studio 或兼容大模型；所有结果严格区分「📖 原文引用」与「✨ AI 生成」。'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={book.id}
            onChange={(e) => setSelectedBookId(e.target.value)}
            className="px-3 py-2 rounded-xl border text-xs font-medium outline-none max-w-[200px]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                {isEn ? b.title : `《${b.title}》`}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowModelConfig((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer"
            style={{
              backgroundColor:
                settings.aiConfig.provider === 'openai-compat'
                  ? 'var(--accent-soft)'
                  : 'var(--bg-surface)',
              borderColor:
                settings.aiConfig.provider === 'openai-compat'
                  ? 'var(--accent)'
                  : 'var(--border-subtle)',
              color:
                settings.aiConfig.provider === 'openai-compat'
                  ? 'var(--accent)'
                  : 'var(--text-primary)',
            }}
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>
              {settings.aiConfig.provider === 'openai-compat'
                ? `${isEn ? 'LLM: ' : '大模型：'}${settings.aiConfig.model}`
                : isEn
                  ? 'Mode: Offline Extractive'
                  : '当前：纯离线模式'}
            </span>
          </button>
        </div>
      </div>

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
          {isEn
            ? `This book has ${book.chapters.length} chapters. Whole-book offline analysis loads the first ${COMPANION_CHAPTER_LOAD_LIMIT} chapters; chapter summaries still load any selected chapter on demand.`
            : `本书共 ${book.chapters.length} 章，全书离线分析仅加载前 ${COMPANION_CHAPTER_LOAD_LIMIT} 章；选中任意章节时会按需加载该章全文用于单章总结。`}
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
              <Bot className="w-4 h-4 text-[var(--accent)]" />
              <span>AI 伴读引擎配置（优先本地运行，绝不默认上传原文）</span>
            </h3>
            <div className="inline-flex p-0.5 rounded-xl border text-xs" style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                onClick={() => updateAiConfig({ provider: 'offline-extractive' })}
                className="px-3 py-1 rounded-lg font-medium cursor-pointer"
                style={
                  settings.aiConfig.provider === 'offline-extractive'
                    ? { backgroundColor: 'var(--accent)', color: '#fff' }
                    : { color: 'var(--text-secondary)' }
                }
              >
                纯离线抽取分析（免费）
              </button>
              <button
                type="button"
                onClick={() => updateAiConfig({ provider: 'openai-compat' })}
                className="px-3 py-1 rounded-lg font-medium cursor-pointer"
                style={
                  settings.aiConfig.provider === 'openai-compat'
                    ? { backgroundColor: 'var(--accent)', color: '#fff' }
                    : { color: 'var(--text-secondary)' }
                }
              >
                本地 Ollama / 兼容大模型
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
                    OpenAI 兼容 Base URL
                  </label>
                  <input
                    type="text"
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
                    模型 ID
                  </label>
                  <input
                    type="text"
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
                    API Key（本地 Ollama 留空即可）
                  </label>
                  <input
                    type="password"
                    value={settings.aiConfig.apiKey}
                    onChange={(e) => updateAiConfig({ apiKey: e.target.value })}
                    placeholder="仅保存在本机"
                    className="w-full px-3 py-2 rounded-xl border font-mono outline-none"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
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
                  <span>测试连接并拉取模型列表</span>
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
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'summary', label: '章节与全文总结', icon: FileText },
            { id: 'characters', label: `人物关系图谱 (${characterGraph.nodes.length})`, icon: Network },
            { id: 'takeaways', label: '核心观点提取', icon: Lightbulb },
            { id: 'qa', label: '原文溯源问答', icon: MessageSquareQuote },
            { id: 'notes', label: `笔记整理 (${bookNotes.length})`, icon: BookOpen },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer transition-colors"
              style={
                active
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }
              }
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {isLoadingBookText ? (
        <div className="py-16 flex flex-col items-center gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-[var(--accent)]" />
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            正在载入本书文本索引...
          </p>
        </div>
      ) : chapterRecords.length === 0 && tab !== 'notes' ? (
        <div
          className="rounded-3xl border p-10 text-center space-y-2"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <BookOpen className="w-10 h-10 mx-auto opacity-30" />
          <p className="font-medium text-sm">《{book.title}》为纯音频书籍，暂无文稿文本可供分析</p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            请选择含文本的电子书（TXT / EPUB / PDF / DOCX / MOBI）或内置示范书使用伴读分析；纯音频书仍可在「笔记整理」中汇总时间戳笔记。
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
                  <h3 className="font-semibold text-base">单章要点总结</h3>
                  <select
                    value={chapterIdx}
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
                        📖 原文关键句抽取（点击可跳读）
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
                        '你是精炼的书籍伴读助手。请用简体中文对给定章节做结构化总结：1) 一句话主旨 2) 3-5条核心情节/观点 3) 一个值得思考的问题。',
                        `书名：《${book.title}》\n章节：${currentChapterRecord.chapterTitle}\n\n原文：\n${currentChapterRecord.text}`,
                        setAiChapterSummary
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    {isGeneratingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>调用本地/兼容大模型生成章节深度总结</span>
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
                        AI 生成内容 · {settings.aiConfig.model}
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
                <h3 className="font-semibold text-base">全书脉络概览</h3>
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
                      <div className="font-semibold" style={{ color: 'var(--accent)' }}>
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
                        '你是资深书评人与知识架构师。请基于各章摘录，用简体中文输出全书核心主题、脉络结构与阅读收获建议。',
                        `书名：《${book.title}》 作者：${book.author}\n\n各章核心摘录：\n${digestInput}`,
                        setAiBookSummary
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    {isGeneratingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>调用大模型生成全书总览</span>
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
                        AI 生成内容 · {settings.aiConfig.model}
                      </span>
                      <div className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed">
                        {aiBookSummary}
                      </div>
                    </div>
                  )}
                </div>
              </section>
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
                  <h3 className="font-semibold text-base">人物共现关系图谱（基于原文对话与段落共现）</h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    节点大小代表提及频次，连线粗细代表同段共现强度。点击任意人物查看原文出处。
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isGeneratingAi || characterGraph.nodes.length === 0}
                  onClick={() => {
                    const summaryStr = characterGraph.nodes
                      .map((n) => `${n.name}(提及${n.mentions}次,对话${n.dialogueLines}句): ${n.sampleQuote}`)
                      .join('\n');
                    const edgesStr = characterGraph.edges
                      .map((e) => `${e.source} <-> ${e.target} (共现${e.weight}次)`)
                      .join('\n');
                    void runLlmTask(
                      '你是文学分析助手。请基于给出的人物频次与共现关系，用简体中文清晰梳理主要人物性格定位与彼此关系。',
                      `书名：《${book.title}》\n人物：\n${summaryStr}\n\n共现关系：\n${edgesStr}`,
                      setAiCharactersAnalysis
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>大模型解读人物关系</span>
                </button>
              </div>

              {characterGraph.nodes.length === 0 ? (
                <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  本书偏议论/散文体裁，未检测到高频叙事人物对话（小说类作品如《聊斋志异》《爱丽丝梦游仙境》可自动呈现图谱）。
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
                      aria-label="书籍人物关系网络图"
                    >
                      {(() => {
                        const cx = 230;
                        const cy = 160;
                        const radius = 112;
                        const count = characterGraph.nodes.length;
                        const positions = new Map<string, { x: number; y: number }>();
                        characterGraph.nodes.forEach((n, idx) => {
                          const angle = (idx / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
                          positions.set(n.name, {
                            x: count === 1 ? cx : cx + Math.cos(angle) * radius,
                            y: count === 1 ? cy : cy + Math.sin(angle) * radius,
                          });
                        });
                        const maxMentions = Math.max(1, ...characterGraph.nodes.map((n) => n.mentions));

                        return (
                          <>
                            {characterGraph.edges.map((edge) => {
                              const p1 = positions.get(edge.source);
                              const p2 = positions.get(edge.target);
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
                              const pos = positions.get(node.name)!;
                              const r = 16 + Math.round((node.mentions / maxMentions) * 14);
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
                          </>
                        );
                      })()}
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
                              提及 {node.mentions} · 对话 {node.dialogueLines}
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
                    AI 生成人物分析 · {settings.aiConfig.model}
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
                  <h3 className="font-semibold text-base">核心观点与金句提取</h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    以下条目均直接抽取自书籍原文，点击任意卡片即可立即跳到对应句子朗读。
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
                      '你是思想提炼专家。请基于给定的书籍原文摘录，用简体中文提炼出 5 条结构化核心观点，每条均给出简要现实启发。',
                      `书名：《${book.title}》\n\n原文高权重句：\n${input}`,
                      setAiTakeaways
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>大模型提炼结构化观点</span>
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
                        📖 原文引用 · {q.chapterTitle}
                      </span>
                      <span style={{ color: 'var(--text-muted)' }}>点击跳读</span>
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
                    AI 提炼观点 · {settings.aiConfig.model}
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
                <h3 className="font-semibold text-base">基于书籍原文的溯源问答</h3>
                <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                  提问后首先在本地检索最相关的原文句子（零幻觉、可点击跳读）；若已启用本地 Ollama 或兼容模型，还将仅依据检索到的原文生成综合解答。
                </p>
              </div>

              <form onSubmit={(e) => void handleAskQuestion(e)} className="flex gap-2">
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder={`向《${book.title}》提问，例如：道士教了王生什么法术？ / What did the White Rabbit say?`}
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
                  <span>检索并解答</span>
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
                    AI 综合回答（严格基于下方检索原文 · {settings.aiConfig.model}）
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
                    <span>📖 原文依据（共命中 {qaQuotes.length} 处，点击跳转原句播放）</span>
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
                          [原文 {idx + 1}] {q.chapterTitle} · 第 {q.sentenceIndex + 1} 句
                        </span>
                        <span style={{ color: 'var(--accent)' }}>跳转听此句 →</span>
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
                  <h3 className="font-semibold text-base">《{book.title}》听读笔记结构化整理</h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    自动按章节与标签归整你的书签与批注，可一键复制或导出 Markdown。
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void copyTextToClipboard(aiNotesDigest || offlineNotesMd);
                      showToast('已复制整理后的 Markdown 笔记', 'success');
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>复制 Markdown</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void exportTextFile(
                        `${book.title}-study-notes.md`,
                        aiNotesDigest || offlineNotesMd,
                        'text/markdown;charset=utf-8'
                      ).then((result) => {
                        if (result !== 'cancelled') {
                          showToast('已导出整理后的笔记文件', 'success');
                        }
                      });
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>导出 .md</span>
                  </button>
                  {bookNotes.length > 0 && (
                    <button
                      type="button"
                      disabled={isGeneratingAi}
                      onClick={() =>
                        void runLlmTask(
                          '你是知识管理助手。请将用户的零散听书笔记整理为一份条理清晰的 Markdown 复盘提纲，保留原文引用并明确标注「AI 归纳」。',
                          offlineNotesMd,
                          setAiNotesDigest
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>大模型润色提纲</span>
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
