import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  FileAudio,
  FolderArchive,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Save,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { translate } from '../i18n/index';
import { isTauriDesktop } from '../utils/nativeFetch';
import { chapterTextKey, saveChapterTexts } from '../storage/mediaDb';
import {
  cleanChapterTextForSpeech,
  DEFAULT_CLEANING_RULES,
  type TextCleaningRules,
} from '../studio/textCleaner';
import {
  estimateSynthesisJob,
  exportM4bChapterPackage,
  exportMergedBookMp3,
  loadBookChapterText,
  loadBookChapterTexts,
  sanitizeFilename,
  synthesizeChapterToMp3Blob,
  type SynthesisJobEstimate,
} from '../studio/audiobookBuilder';
import { exportChaptersToSrt, exportChaptersToVtt } from '../studio/subtitleExport';
import { copyTextToClipboard, exportTextFile } from '../utils/exportHelper';
import { formatDurationHuman } from '../utils/format';
import { COMPAT_TTS_PRESETS } from '../tts/adapters';
import { StudioChapterList, type ChapterJobState } from './studio/StudioChapterList';
import { StudioHeader } from './studio/StudioHeader';
import { StudioTabs, type StudioTab } from './studio/StudioTabs';

export const StudioView: React.FC = () => {
  const {
    books,
    activeBook,
    settings,
    attachChapterAudioBlob,
    updateBookChapters,
    setActiveTab,
    resolvedLocale,
    showToast,
  } = useEchoShelf();
  const isEn = resolvedLocale === 'en';

  const [selectedBookId, setSelectedBookId] = useState<string>(
    activeBook?.id ?? books[0]?.id ?? ''
  );
  const [studioTab, setStudioTab] = useState<StudioTab>('clean');

  const book = useMemo(
    () => books.find((b) => b.id === selectedBookId) ?? books[0] ?? null,
    [books, selectedBookId]
  );

  // Selected chapter indices for batch synthesis & export
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);

  // Text Cleaning state
  const [previewChapterIdx, setPreviewChapterIdx] = useState(0);
  const [rawPreviewText, setRawPreviewText] = useState('');
  const [cleaningRules, setCleaningRules] = useState<TextCleaningRules>(DEFAULT_CLEANING_RULES);
  const [isApplyingClean, setIsApplyingClean] = useState(false);

  // Batch Synthesis job runner state
  const resolveDefaultSynthVoice = (cfg: typeof settings.ttsConfig) =>
    cfg.primaryEngine === 'desktop-neural'
      ? cfg.desktopNeuralVoice || 'zh-CN-XiaoxiaoNeural'
      : cfg.compatDefaultVoice || 'zf_xiaobei';

  const [synthVoiceId, setSynthVoiceId] = useState(() =>
    resolveDefaultSynthVoice(settings.ttsConfig)
  );
  const [synthRate, setSynthRate] = useState(settings.ttsRate);
  const [synthEmotion, setSynthEmotion] = useState('');
  const [jobMap, setJobMap] = useState<Record<number, ChapterJobState>>({});
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const pauseFlagRef = useRef(false);
  const stopRequestedRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  // Keep the default synthesis voice aligned with the active TTS engine.
  useEffect(() => {
    setSynthVoiceId(resolveDefaultSynthVoice(settings.ttsConfig));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.ttsConfig.primaryEngine]);

  // Export state
  const [isExporting, setIsExporting] = useState(false);
  const [batchEstimate, setBatchEstimate] = useState<SynthesisJobEstimate | null>(null);

  useEffect(() => {
    if (!book || studioTab !== 'synthesize' || selectedIndices.length === 0) {
      setBatchEstimate(null);
      return;
    }
    let cancelled = false;
    const targets = selectedIndices
      .map((idx) => book.chapters[idx])
      .filter((ch): ch is NonNullable<typeof ch> => Boolean(ch));
    const cachedFlags = targets.map((ch) => Boolean(ch.cachedAudioKey || ch.localBlobKey));

    void loadBookChapterTexts(book.id, targets).then((texts) => {
      if (cancelled) return;
      const charCounts = texts.map((t) => t.trim().length);
      setBatchEstimate(
        estimateSynthesisJob({
          charCounts,
          cachedFlags,
          rate: synthRate,
          ttsConfig: settings.ttsConfig,
        })
      );
    });
    return () => {
      cancelled = true;
    };
  }, [book, studioTab, selectedIndices, synthRate, settings.ttsConfig]);

  useEffect(() => {
    if (!book) return;
    setSelectedIndices(book.chapters.map((_, i) => i));
    setPreviewChapterIdx(0);
    setJobMap({});
  }, [book?.id]);

  // Load raw text for selected preview chapter — depend on chapter text identity rather than
  // the whole `book` object so 3s playback progress saves or audio-blob attachments do not
  // redundantly reload IndexedDB text and re-run text cleaning.
  const previewChapter = book?.chapters[previewChapterIdx] ?? null;
  const previewBookId = book?.id ?? '';
  const previewChapterId = previewChapter?.id ?? '';
  const previewChapterInlineText = previewChapter?.textContent;
  const previewChapterHasStoredText = previewChapter?.hasStoredText;
  const previewChapterRef = useRef(previewChapter);
  previewChapterRef.current = previewChapter;

  useEffect(() => {
    const ch = previewChapterRef.current;
    if (!previewBookId || !ch) {
      setRawPreviewText('');
      return;
    }
    let cancelled = false;
    void loadBookChapterText(previewBookId, ch).then((txt) => {
      if (!cancelled) setRawPreviewText(txt);
    });
    return () => {
      cancelled = true;
    };
  }, [previewBookId, previewChapterId, previewChapterInlineText, previewChapterHasStoredText]);

  const cleanedPreview = useMemo(
    () => cleanChapterTextForSpeech(rawPreviewText, cleaningRules),
    [rawPreviewText, cleaningRules]
  );

  const audioReadyIndices = useMemo(() => {
    if (!book) return [];
    return selectedIndices.filter((idx) => {
      const ch = book.chapters[idx];
      return Boolean(ch && (ch.localBlobKey || ch.cachedAudioKey || ch.audioUrl));
    });
  }, [book, selectedIndices]);

  const toggleIndex = useCallback((idx: number) => {
    setSelectedIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx].sort((a, b) => a - b)
    );
  }, []);

  const chapterCount = book?.chapters.length ?? 0;
  const handleSelectAllChapters = useCallback(() => {
    setSelectedIndices(Array.from({ length: chapterCount }, (_, i) => i));
  }, [chapterCount]);

  const handleClearChapters = useCallback(() => {
    setSelectedIndices([]);
  }, []);

  const handleApplyCleanToBook = async () => {
    if (!book || selectedIndices.length === 0) return;
    setIsApplyingClean(true);
    let cleanedCount = 0;
    let totalRemovedLines = 0;
    try {
      const targetEntries = selectedIndices
        .map((idx) => ({ idx, ch: book.chapters[idx] }))
        .filter((item): item is { idx: number; ch: NonNullable<typeof item.ch> } => Boolean(item.ch));
      const rawTexts = await loadBookChapterTexts(
        book.id,
        targetEntries.map((item) => item.ch)
      );
      const updatedMap = new Map<number, string>();
      const storedEntriesToSave: Array<[string, string]> = [];
      const cleanedByIdx = new Map<number, string>();

      for (let i = 0; i < targetEntries.length; i++) {
        const { idx, ch } = targetEntries[i];
        const raw = rawTexts[i];
        if (!raw) continue;
        const res = cleanChapterTextForSpeech(raw, cleaningRules);
        totalRemovedLines += res.stats.removedLines;
        cleanedByIdx.set(idx, res.cleanedText);
        if (ch.hasStoredText) {
          storedEntriesToSave.push([chapterTextKey(book.id, ch.id), res.cleanedText]);
        } else {
          updatedMap.set(idx, res.cleanedText);
        }
        cleanedCount++;
      }

      if (storedEntriesToSave.length > 0) {
        await saveChapterTexts(storedEntriesToSave);
      }

      if (updatedMap.size > 0) {
        updateBookChapters(book.id, (chapters) =>
          chapters.map((ch, idx) =>
            updatedMap.has(idx) ? { ...ch, textContent: updatedMap.get(idx) } : ch
          )
        );
      }

      // Refresh preview without an extra IDB round-trip when already cleaned in memory
      const curCh = book.chapters[previewChapterIdx];
      if (curCh) {
        const latest =
          cleanedByIdx.get(previewChapterIdx) ?? (await loadBookChapterText(book.id, curCh));
        setRawPreviewText(latest);
      }
      showToast(`已清洗 ${cleanedCount} 个章节（移除 ${totalRemovedLines} 行页码/干扰文本）`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '文本清洗写入失败', 'error');
    } finally {
      setIsApplyingClean(false);
    }
  };

  const runBatchSynthesis = async (targetIndices: number[]) => {
    if (!book || targetIndices.length === 0) return;
    const canUseDesktopNeural = isTauriDesktop();
    if (!canUseDesktopNeural && !settings.ttsConfig.compatBaseUrl.trim()) {
      showToast('请先在 AI 音色工坊配置本地开源 Kokoro / Piper 接口，或在桌面端直接启用内置免费神经语音', 'warning');
      return;
    }

    // Skip chapters that already have synthesized/cached audio (resume + retry-failed friendly).
    const pendingIndices = targetIndices.filter((idx) => {
      const c = book.chapters[idx];
      return Boolean(c) && !c.cachedAudioKey;
    });
    if (pendingIndices.length === 0) {
      showToast('所选章节均已有合成缓存音频，无需重复合成（如需重做请先清除这些章节的缓存音频）', 'info');
      return;
    }

    setIsBatchRunning(true);
    setIsPaused(false);
    pauseFlagRef.current = false;
    stopRequestedRef.current = false;

    setJobMap((prev) => {
      const next = { ...prev };
      for (const idx of pendingIndices) {
        next[idx] = { status: 'queued', chunkDone: 0, chunkTotal: 1 };
      }
      return next;
    });

    let successCount = 0;
    let failCount = 0;

    for (const idx of pendingIndices) {
      if (stopRequestedRef.current) break;
      // Wait cleanly while user paused (stop request breaks out of the pause loop).
      while (pauseFlagRef.current && !stopRequestedRef.current) {
        await new Promise((r) => setTimeout(r, 250));
      }
      if (stopRequestedRef.current) break;
      const ch = book.chapters[idx];
      if (!ch) continue;

      setJobMap((prev) => ({
        ...prev,
        [idx]: { status: 'running', chunkDone: 0, chunkTotal: 1 },
      }));

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const raw = await loadBookChapterText(book.id, ch);
        const cleaned = cleanChapterTextForSpeech(raw, cleaningRules).cleanedText;
        if (!cleaned) throw new Error('该章节无文稿文本');

        const { blob, durationSec } = await synthesizeChapterToMp3Blob({
          book,
          chapterIndex: idx,
          text: cleaned,
          voiceId: synthVoiceId,
          rate: synthRate,
          emotion: synthEmotion || undefined,
          ttsConfig: settings.ttsConfig,
          pronunciationRules: settings.pronunciationRules,
          signal: controller.signal,
          onChunkProgress: (done, total) => {
            setJobMap((prev) => ({
              ...prev,
              [idx]: { status: 'running', chunkDone: done, chunkTotal: total },
            }));
          },
        });

        await attachChapterAudioBlob(book.id, idx, blob, durationSec);
        successCount++;
        setJobMap((prev) => ({
          ...prev,
          [idx]: { status: 'done', chunkDone: 1, chunkTotal: 1 },
        }));
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          setJobMap((prev) => ({
            ...prev,
            [idx]: { status: 'failed', chunkDone: 0, chunkTotal: 1, error: '已手动中止' },
          }));
          break;
        }
        failCount++;
        setJobMap((prev) => ({
          ...prev,
          [idx]: {
            status: 'failed',
            chunkDone: 0,
            chunkTotal: 1,
            error: err instanceof Error ? err.message : '合成失败',
          },
        }));
      } finally {
        abortRef.current = null;
      }
    }

    setIsBatchRunning(false);
    setIsPaused(false);
    pauseFlagRef.current = false;
    stopRequestedRef.current = false;

    if (successCount > 0) {
      showToast(
        `批量合成完成：成功 ${successCount} 章${failCount > 0 ? `，失败 ${failCount} 章（再次点击「批量合成」可仅重试失败章节，已缓存章节会自动跳过）` : '，已写入本地音频缓存！'}`,
        failCount > 0 ? 'warning' : 'success'
      );
    } else if (failCount > 0) {
      showToast('批量合成失败，请确认本地 Kokoro/Piper 语音服务已启动并允许跨域访问。', 'error');
    }
  };

  const handleTogglePause = () => {
    const next = !isPaused;
    setIsPaused(next);
    pauseFlagRef.current = next;
    showToast(next ? '当前分片完成后将暂停队列' : '已恢复批量合成队列', 'info');
  };

  const handleStopBatch = () => {
    stopRequestedRef.current = true;
    pauseFlagRef.current = false;
    setIsPaused(false);
    abortRef.current?.abort();
  };

  const handleExportSubtitles = async (format: 'srt' | 'vtt') => {
    if (!book || selectedIndices.length === 0) return;
    setIsExporting(true);
    try {
      const targets = selectedIndices
        .map((idx) => book.chapters[idx])
        .filter((ch): ch is NonNullable<typeof ch> => Boolean(ch));
      const texts = await loadBookChapterTexts(book.id, targets);
      const inputs = targets.map((ch, i) => ({
        title: ch.title,
        text: texts[i] ?? '',
        durationSec: ch.durationSec ?? 0,
      }));
      const res =
        format === 'srt' ? exportChaptersToSrt(inputs) : exportChaptersToVtt(inputs);
      if (res.cueCount === 0) {
        showToast('所选章节暂无文稿内容，无法生成字幕', 'warning');
        return;
      }
      const filename = `${sanitizeFilename(book.title)}.${format}`;
      const mime = format === 'srt' ? 'application/x-subrip;charset=utf-8' : 'text/vtt;charset=utf-8';
      const out = await exportTextFile(filename, res.content, mime);
      if (out !== 'cancelled') {
        showToast(
          translate(resolvedLocale, 'studio.exportedSubtitles', {
            format: format.toUpperCase(),
            cues: res.cueCount,
          }),
          'success'
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '字幕导出失败', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportMp3 = async () => {
    if (!book) return;
    setIsExporting(true);
    try {
      const res = await exportMergedBookMp3(book, selectedIndices);
      showToast(
        `已导出带封面与 ID3 元数据的 MP3（${res.exportedChapters} 章 · ${(res.sizeBytes / 1024 / 1024).toFixed(2)} MB）`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'MP3 导出失败', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportM4bBundle = async () => {
    if (!book) return;
    setIsExporting(true);
    try {
      const res = await exportM4bChapterPackage(book, selectedIndices);
      showToast(
        `已导出 M4B 章节制作包（${res.exportedChapters} 章 + 封面 + chapters.ffmetadata + 封装脚本）`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'M4B 制作包导出失败', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  if (!book) {
    return (
      <div className="p-10 text-center rounded-3xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
        <p className="font-medium">书架中还没有书籍，请先导入电子书或音频文件。</p>
      </div>
    );
  }

  const completedJobCount = selectedIndices.filter(
    (idx) => jobMap[idx]?.status === 'done'
  ).length;
  const failedIndices = selectedIndices.filter((idx) => jobMap[idx]?.status === 'failed');

  return (
    <div className="echo-page max-w-6xl">
      {/* Header + Book Picker */}
      {/* Header + Book Picker */}
      <StudioHeader isEn={isEn} book={book} books={books} onSelectBook={setSelectedBookId} />

      {/* Mode Switch Tabs */}
      {/* Mode Switch Tabs */}
      <StudioTabs studioTab={studioTab} onSelect={setStudioTab} isEn={isEn} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Chapter Selector */}
        {/* Left Column: Chapter Selector */}
        <StudioChapterList
          book={book}
          selectedIndices={selectedIndices}
          onToggleIndex={toggleIndex}
          onSelectAll={handleSelectAllChapters}
          onClear={handleClearChapters}
          studioTab={studioTab}
          previewChapterIdx={previewChapterIdx}
          onPreview={setPreviewChapterIdx}
          jobMap={jobMap}
        />

        {/* Right Column: Active Studio Tab */}
        <section
          className="lg:col-span-8 rounded-3xl border p-5 sm:p-6 space-y-5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          {/* TAB 1: Text Cleaning */}
          {studioTab === 'clean' && (
            <>
              <div>
                <h3 className="font-semibold text-base">朗读前文本清洗管线</h3>
                <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                  清除 PDF/TXT 常见页码、断行、水印广告与异常标点，显著提升 AI 语音断句自然度。点击左侧章节可实时对比清洗效果。
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {(
                  [
                    { key: 'removePageNumbers', label: '移除孤立页码行（如 - 12 - / 第12页 / Page 12）' },
                    { key: 'mergeBrokenLines', label: '智能合并 PDF 硬断行（保留真实自然段）' },
                    { key: 'stripBoilerplate', label: '过滤网址、扫码与常见广告水印行' },
                    { key: 'normalizePunctuation', label: '规范连续重复标点与多余空白' },
                    { key: 'removeFootnoteMarkers', label: '移除 [1]、① 等学术角标编号' },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
                  >
                    <input
                      type="checkbox"
                      checked={cleaningRules[item.key]}
                      onChange={(e) =>
                        setCleaningRules((prev) => ({ ...prev, [item.key]: e.target.checked }))
                      }
                      className="accent-[var(--accent)]"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>

              {/* Cleaning Metrics */}
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>原文字数</div>
                  <div className="font-bold text-sm mt-0.5">{cleanedPreview.stats.originalChars}</div>
                </div>
                <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>移除干扰行</div>
                  <div className="font-bold text-sm mt-0.5 text-[var(--accent-text)]">
                    {cleanedPreview.stats.removedLines} 行
                  </div>
                </div>
                <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>合并断行</div>
                  <div className="font-bold text-sm mt-0.5 text-[var(--success)]">
                    {cleanedPreview.stats.mergedLines} 处
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                  清洗后预览（第 {previewChapterIdx + 1} 章：{book.chapters[previewChapterIdx]?.title}）
                </div>
                <pre
                  className="w-full h-48 overflow-y-auto p-3.5 rounded-2xl border text-xs whitespace-pre-wrap leading-relaxed font-serif-editorial"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {cleanedPreview.cleanedText || '（当前章节暂无可清洗文本，纯音频章节可直接切至「打包导出」页）'}
                </pre>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isApplyingClean || selectedIndices.length === 0}
                  onClick={() => void handleApplyCleanToBook()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  {isApplyingClean ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>将清洗规则应用并写回已选 {selectedIndices.length} 章</span>
                </button>
              </div>
            </>
          )}

          {/* TAB 2: Batch Synthesis */}
          {studioTab === 'synthesize' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-base">章节语音批量合成（写入本地音频缓存）</h3>
                  <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    调用你配置的本地开源 Kokoro-FastAPI / Piper / Edge-TTS 代理或兼容语音引擎，按句自动分片合成并自动拼接成带 ID3 元数据的 MP3 存入本机 IndexedDB。合成后该书将自动支持「原声音频」离线播放与导出。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('voices')}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium shrink-0 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                >
                  配置语音引擎
                </button>
              </div>

              {/* Transparent Browser Sandbox Notice + Local Free Kokoro Hint */}
              <div
                className="p-3.5 rounded-2xl border text-xs space-y-2"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">
                    当前合成接口：<code className="font-mono text-[var(--accent-text)]">{settings.ttsConfig.compatBaseUrl || '未配置'}</code>
                    （模型：{settings.ttsConfig.compatModel}）
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void copyTextToClipboard(COMPAT_TTS_PRESETS[0].setupCommand);
                      showToast('已复制本地开源 Kokoro-FastAPI 启动命令', 'success');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                  >
                    <Copy className="w-3 h-3" />
                    <span>复制免费本地 Kokoro 命令</span>
                  </button>
                </div>
                <p style={{ color: 'var(--text-muted)' }}>
                  说明：受浏览器安全沙盒限制，系统内置 Web Speech 仅支持实时朗读而无法导出原始音频流；本工坊通过标准 OpenAI 兼容语音接口实现 100% 真实音频合成。
                </p>
              </div>

              {/* Synthesis Params */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                    合成音色 ID
                  </label>
                  <input
                    type="text"
                    value={synthVoiceId}
                    onChange={(e) => setSynthVoiceId(e.target.value)}
                    placeholder="zf_xiaobei / coral"
                    className="w-full px-3 py-2 rounded-xl border font-mono outline-none"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                    语速（{synthRate.toFixed(2)}x）
                  </label>
                  <input
                    type="range"
                    min={0.6}
                    max={2.0}
                    step={0.05}
                    value={synthRate}
                    onChange={(e) => setSynthRate(Number(e.target.value))}
                    className="echo-slider w-full mt-2"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                    情感提示（可选）
                  </label>
                  <input
                    type="text"
                    value={synthEmotion}
                    onChange={(e) => setSynthEmotion(e.target.value)}
                    placeholder="温暖从容、娓娓道来"
                    className="w-full px-3 py-2 rounded-xl border outline-none"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              </div>

              {/* Pre-synthesis Estimate Card */}
              {batchEstimate && (
                <div className="grid grid-cols-3 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--bg-app)' }}>
                    <div style={{ color: 'var(--text-muted)' }}>
                      {translate(resolvedLocale, 'studio.estPendingChars')}
                    </div>
                    <div className="font-bold text-sm mt-0.5 font-tabular">
                      {batchEstimate.totalChars.toLocaleString()}
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {translate(resolvedLocale, 'studio.estPendingMeta', {
                        pending: batchEstimate.pendingChapters,
                      })}
                      {batchEstimate.cachedChapters > 0
                        ? translate(resolvedLocale, 'studio.estSkippedCached', {
                            cached: batchEstimate.cachedChapters,
                          })
                        : ''}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--bg-app)' }}>
                    <div style={{ color: 'var(--text-muted)' }}>
                      {translate(resolvedLocale, 'studio.estDuration')}
                    </div>
                    <div className="font-bold text-sm mt-0.5 font-tabular">
                      {batchEstimate.estimatedDurationSec > 0
                        ? formatDurationHuman(batchEstimate.estimatedDurationSec, resolvedLocale)
                        : '0m'}
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {translate(resolvedLocale, 'studio.estRateMeta', {
                        rate: synthRate.toFixed(2),
                      })}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--bg-app)' }}>
                    <div style={{ color: 'var(--text-muted)' }}>
                      {translate(resolvedLocale, 'studio.estCost')}
                    </div>
                    <div
                      className="font-bold text-sm mt-0.5 font-tabular"
                      style={{ color: batchEstimate.isFreeLocal ? 'var(--success)' : 'var(--text-primary)' }}
                    >
                      {batchEstimate.isFreeLocal
                        ? translate(resolvedLocale, 'studio.estFreeLocal')
                        : `≈ $${batchEstimate.estimatedCostUsd.toFixed(3)}`}
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {translate(
                        resolvedLocale,
                        batchEstimate.isFreeLocal ? 'studio.estLocalHint' : 'studio.estCloudHint'
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Progress Bar & Controls */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span>
                    队列进度：{completedJobCount} / {selectedIndices.length} 章完成
                  </span>
                  {failedIndices.length > 0 && (
                    <span style={{ color: 'var(--danger)' }}>失败 {failedIndices.length} 章</span>
                  )}
                </div>
                <div
                  className="h-2.5 rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-subtle)' }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${
                        selectedIndices.length > 0
                          ? Math.round((completedJobCount / selectedIndices.length) * 100)
                          : 0
                      }%`,
                      backgroundColor: 'var(--accent)',
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {!isBatchRunning ? (
                    <button
                      type="button"
                      disabled={selectedIndices.length === 0}
                      onClick={() => void runBatchSynthesis(selectedIndices)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>开始批量合成（{selectedIndices.length} 章）</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={handleTogglePause}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer"
                        style={{ backgroundColor: 'var(--accent)' }}
                      >
                        {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                        <span>{isPaused ? '继续合成' : '暂停队列'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleStopBatch}
                        className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        中止任务
                      </button>
                    </>
                  )}

                  {!isBatchRunning && failedIndices.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void runBatchSynthesis(failedIndices)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium cursor-pointer"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>仅重试失败章节（{failedIndices.length}）</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Per-chapter Error Details if any */}
              {failedIndices.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  {failedIndices.slice(0, 4).map((idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2"
                      style={{
                        backgroundColor: 'rgba(201,59,59,0.08)',
                        borderColor: 'rgba(201,59,59,0.28)',
                      }}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <AlertCircle className="w-3.5 h-3.5 text-[var(--danger)] shrink-0" />
                        <span className="truncate">
                          第 {idx + 1} 章：{jobMap[idx]?.error}
                        </span>
                      </span>
                      <button
                        type="button"
                        disabled={isBatchRunning}
                        onClick={() => void runBatchSynthesis([idx])}
                        className="px-2 py-1 rounded-lg text-[11px] font-medium shrink-0 cursor-pointer"
                        style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--accent-text)' }}
                      >
                        单章重试
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* TAB 3: MP3 & M4B Export */}
          {studioTab === 'export' && (
            <>
              <div>
                <h3 className="font-semibold text-base">有声书音频与元数据导出</h3>
                <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  支持导出已合成或本地导入的有声书章节，自动写入 ID3v2.3 书名、作者、分章编号与封面图片（APIC），并提供标准 M4B 章节时间轴制作包。
                </p>
              </div>

              <div
                className="p-4 rounded-2xl border flex items-center justify-between gap-3 text-xs"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2
                    className="w-5 h-5 shrink-0"
                    style={{ color: audioReadyIndices.length > 0 ? 'var(--success)' : 'var(--text-muted)' }}
                  />
                  <div>
                    <div className="font-semibold text-sm">
                      已选章节中有 {audioReadyIndices.length} / {selectedIndices.length} 章具备可导出音频
                    </div>
                    <div style={{ color: 'var(--text-muted)' }}>
                      书籍元数据：《{book.title}》 · 作者：{book.author} · 封面：{book.coverUrl ? '已配置（将自动内嵌）' : '无外链/上传封面'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div
                  className="p-5 rounded-2xl border space-y-3 flex flex-col justify-between"
                  style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      <FileAudio className="w-4 h-4 text-[var(--accent-text)]" />
                      <span>导出合并 MP3（含 ID3v2.3 + 封面）</span>
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      纯前端合并所选章节并自动剥离中间冗余头，写入 UTF-16 Unicode 中文标题、作者、专辑与封面图，所有手机/车载播放器即拷即播。
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isExporting || audioReadyIndices.length === 0}
                    onClick={() => void handleExportMp3()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                    <span>导出完整 MP3</span>
                  </button>
                </div>

                <div
                  className="p-5 rounded-2xl border space-y-3 flex flex-col justify-between"
                  style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      <FolderArchive className="w-4 h-4 text-[var(--accent-text)]" />
                      <span>导出 M4B 章节制作包 (.zip)</span>
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      内含逐章 ID3v2 标注 MP3、原书封面、标准 <code className="font-mono">chapters.ffmetadata</code> 章节时间轴及一键无损封装 <code className="font-mono">build-m4b.sh / .ps1</code> 脚本，直接适配 Apple Books / Audiobookshelf。
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isExporting || audioReadyIndices.length === 0}
                    onClick={() => void handleExportM4bBundle()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-50"
                    style={{ borderColor: 'var(--accent)', color: 'var(--accent-text)' }}
                  >
                    {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderArchive className="w-4 h-4" />}
                    <span>导出 M4B 章节包</span>
                  </button>
                </div>
              </div>

              <div
                className="p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="min-w-0">
                  <div className="font-semibold text-sm">
                    {translate(resolvedLocale, 'studio.exportSrt')} / VTT
                  </div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    按所选章节时长与分句自动生成时间轴字幕，适用于外语精听与视频剪辑。
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isExporting || selectedIndices.length === 0}
                    onClick={() => void handleExportSubtitles('srt')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-medium cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-50"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.SRT</span>
                  </button>
                  <button
                    type="button"
                    disabled={isExporting || selectedIndices.length === 0}
                    onClick={() => void handleExportSubtitles('vtt')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-medium cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-50"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.VTT</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
