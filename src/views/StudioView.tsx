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
    t,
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

  // Abort any in-flight synthesis cleanly if the user navigates away.
  useEffect(() => {
    return () => {
      stopRequestedRef.current = true;
      pauseFlagRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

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
      const charCounts = texts.map((text) => text.trim().length);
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
    if (!book || selectedIndices.length === 0 || isApplyingClean) return;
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
      showToast(
        t('studio.cleanSuccessToast', { cleaned: cleanedCount, removed: totalRemovedLines }),
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('studio.cleanFailedError'), 'error');
    } finally {
      setIsApplyingClean(false);
    }
  };

  const runBatchSynthesis = async (targetIndices: number[]) => {
    if (!book || targetIndices.length === 0 || isBatchRunning) return;
    const canUseDesktopNeural = isTauriDesktop();
    if (!canUseDesktopNeural && !settings.ttsConfig.compatBaseUrl.trim()) {
      showToast(t('studio.needEngineWarning'), 'warning');
      return;
    }

    // Skip chapters that already have synthesized/cached audio (resume + retry-failed friendly).
    const pendingIndices = targetIndices.filter((idx) => {
      const c = book.chapters[idx];
      return Boolean(c) && !c.cachedAudioKey;
    });
    if (pendingIndices.length === 0) {
      showToast(t('studio.allCachedInfo'), 'info');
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
        if (!cleaned) throw new Error(t('studio.chapterEmptyTextError'));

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
            [idx]: {
              status: 'failed',
              chunkDone: 0,
              chunkTotal: 1,
              error: t('studio.abortedError'),
            },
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
            error: err instanceof Error ? err.message : t('studio.synthFailedError'),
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
        failCount > 0
          ? t('studio.batchDonePartial', { success: successCount, fail: failCount })
          : t('studio.batchDoneSuccess', { success: successCount }),
        failCount > 0 ? 'warning' : 'success'
      );
    } else if (failCount > 0) {
      showToast(t('studio.batchAllFailedError'), 'error');
    }
  };

  const handleTogglePause = () => {
    const next = !isPaused;
    setIsPaused(next);
    pauseFlagRef.current = next;
    showToast(next ? t('studio.pauseQueuedToast') : t('studio.resumeQueueToast'), 'info');
  };

  const handleStopBatch = () => {
    stopRequestedRef.current = true;
    pauseFlagRef.current = false;
    setIsPaused(false);
    abortRef.current?.abort();
  };

  const handleExportSubtitles = async (format: 'srt' | 'vtt') => {
    if (!book || selectedIndices.length === 0 || isExporting) return;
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
        showToast(t('studio.subtitlesNoTextWarning'), 'warning');
        return;
      }
      const filename = `${sanitizeFilename(book.title)}.${format}`;
      const mime = format === 'srt' ? 'application/x-subrip;charset=utf-8' : 'text/vtt;charset=utf-8';
      const out = await exportTextFile(filename, res.content, mime);
      if (out !== 'cancelled') {
        showToast(
          t('studio.exportedSubtitles', {
            format: format.toUpperCase(),
            cues: res.cueCount,
          }),
          'success'
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('studio.subtitlesFailedError'), 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportMp3 = async () => {
    if (!book || isExporting) return;
    setIsExporting(true);
    try {
      const res = await exportMergedBookMp3(book, selectedIndices);
      showToast(
        t('studio.mp3ExportSuccess', {
          chapters: res.exportedChapters,
          mb: (res.sizeBytes / 1024 / 1024).toFixed(2),
        }),
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('studio.mp3ExportFailed'), 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportM4bBundle = async () => {
    if (!book || isExporting) return;
    setIsExporting(true);
    try {
      const res = await exportM4bChapterPackage(book, selectedIndices);
      showToast(
        t('studio.m4bExportSuccess', { chapters: res.exportedChapters }),
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('studio.m4bExportFailed'), 'error');
    } finally {
      setIsExporting(false);
    }
  };

  if (!book) {
    return (
      <div className="p-10 text-center rounded-3xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
        <p className="font-medium">{t('studio.noBookEmpty')}</p>
      </div>
    );
  }

  const completedJobCount = selectedIndices.filter(
    (idx) => jobMap[idx]?.status === 'done'
  ).length;
  const failedIndices = selectedIndices.filter((idx) => jobMap[idx]?.status === 'failed');
  const coverStatusLabel = book.coverUrl ? t('studio.coverConfigured') : t('studio.coverNone');

  return (
    <div className="echo-page max-w-6xl">
      {/* Header + Book Picker */}
      <StudioHeader isEn={isEn} book={book} books={books} onSelectBook={setSelectedBookId} />

      {/* Mode Switch Tabs */}
      <StudioTabs studioTab={studioTab} onSelect={setStudioTab} isEn={isEn} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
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
                <h3 className="font-semibold text-base">{t('studio.cleanTitle')}</h3>
                <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                  {t('studio.cleanDesc')}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {(
                  [
                    { key: 'removePageNumbers', label: t('studio.ruleRemovePageNumbers') },
                    { key: 'mergeBrokenLines', label: t('studio.ruleMergeBrokenLines') },
                    { key: 'stripBoilerplate', label: t('studio.ruleStripBoilerplate') },
                    { key: 'normalizePunctuation', label: t('studio.ruleNormalizePunctuation') },
                    { key: 'removeFootnoteMarkers', label: t('studio.ruleRemoveFootnoteMarkers') },
                  ] as const
                ).map((item) => {
                  const enabled = cleaningRules[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      onClick={() =>
                        setCleaningRules((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                      }
                      className="flex items-center justify-between gap-2.5 p-3 rounded-xl border cursor-pointer text-left hover:border-[var(--accent)] transition-colors"
                      style={{
                        backgroundColor: enabled ? 'var(--accent-soft)' : 'var(--bg-app)',
                        borderColor: enabled
                          ? 'color-mix(in srgb, var(--accent) 40%, transparent)'
                          : 'var(--border-subtle)',
                      }}
                    >
                      <span
                        className="text-xs font-medium"
                        style={{ color: enabled ? 'var(--accent-text)' : 'var(--text-primary)' }}
                      >
                        {item.label}
                      </span>
                      <span
                        aria-hidden="true"
                        className="relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors"
                        style={{
                          backgroundColor: enabled ? 'var(--accent)' : 'var(--bg-subtle)',
                        }}
                      >
                        <span
                          className={`inline-block h-3 w-3 rounded-full bg-white shadow transition-transform ${
                            enabled ? 'translate-x-3.5' : 'translate-x-0.5'
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Cleaning Metrics */}
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {t('studio.metricOriginalChars')}
                  </div>
                  <div className="font-bold text-sm mt-0.5">{cleanedPreview.stats.originalChars}</div>
                </div>
                <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {t('studio.metricRemovedLines')}
                  </div>
                  <div className="font-bold text-sm mt-0.5 text-[var(--accent-text)]">
                    {t('studio.metricRemovedLinesVal', { count: cleanedPreview.stats.removedLines })}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {t('studio.metricMergedLines')}
                  </div>
                  <div className="font-bold text-sm mt-0.5 text-[var(--success)]">
                    {t('studio.metricMergedLinesVal', { count: cleanedPreview.stats.mergedLines })}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                  {t('studio.cleanPreviewLabel', {
                    num: previewChapterIdx + 1,
                    title: book.chapters[previewChapterIdx]?.title ?? '',
                  })}
                </div>
                <pre
                  className="w-full h-48 overflow-y-auto p-3.5 rounded-2xl border text-xs whitespace-pre-wrap leading-relaxed font-serif-editorial"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {cleanedPreview.cleanedText || t('studio.cleanPreviewEmpty')}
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
                  <span>{t('studio.applyCleanBtn', { count: selectedIndices.length })}</span>
                </button>
              </div>
            </>
          )}

          {/* TAB 2: Batch Synthesis */}
          {studioTab === 'synthesize' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-base">{t('studio.synthTitle')}</h3>
                  <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    {t('studio.synthDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('voices')}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium shrink-0 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                >
                  {t('studio.configureEngineBtn')}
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
                    {t('studio.currentEndpointPrefix')}
                    <code className="font-mono text-[var(--accent-text)]">
                      {settings.ttsConfig.compatBaseUrl || t('studio.endpointUnconfigured')}
                    </code>
                    {t('studio.endpointModelSuffix', { model: settings.ttsConfig.compatModel })}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyTextToClipboard(COMPAT_TTS_PRESETS[0].setupCommand);
                      showToast(
                        ok ? t('studio.kokoroCopiedToast') : t('studio.copyFailedToast'),
                        ok ? 'success' : 'error'
                      );
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                  >
                    <Copy className="w-3 h-3" />
                    <span>{t('studio.copyKokoroBtn')}</span>
                  </button>
                </div>
                <p style={{ color: 'var(--text-muted)' }}>{t('studio.sandboxNotice')}</p>
              </div>

              {/* Synthesis Params */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                    {t('studio.voiceIdLabel')}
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
                    {t('studio.rateLabel', { rate: synthRate.toFixed(2) })}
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
                    {t('studio.emotionLabel')}
                  </label>
                  <input
                    type="text"
                    value={synthEmotion}
                    onChange={(e) => setSynthEmotion(e.target.value)}
                    placeholder={t('studio.emotionPlaceholder')}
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
                      {t('studio.estPendingChars')}
                    </div>
                    <div className="font-bold text-sm mt-0.5 font-tabular">
                      {batchEstimate.totalChars.toLocaleString()}
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {t('studio.estPendingMeta', {
                        pending: batchEstimate.pendingChapters,
                      })}
                      {batchEstimate.cachedChapters > 0
                        ? t('studio.estSkippedCached', {
                            cached: batchEstimate.cachedChapters,
                          })
                        : ''}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--bg-app)' }}>
                    <div style={{ color: 'var(--text-muted)' }}>
                      {t('studio.estDuration')}
                    </div>
                    <div className="font-bold text-sm mt-0.5 font-tabular">
                      {batchEstimate.estimatedDurationSec > 0
                        ? formatDurationHuman(batchEstimate.estimatedDurationSec, resolvedLocale)
                        : '0m'}
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {t('studio.estRateMeta', {
                        rate: synthRate.toFixed(2),
                      })}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl" style={{ backgroundColor: 'var(--bg-app)' }}>
                    <div style={{ color: 'var(--text-muted)' }}>
                      {t('studio.estCost')}
                    </div>
                    <div
                      className="font-bold text-sm mt-0.5 font-tabular"
                      style={{ color: batchEstimate.isFreeLocal ? 'var(--success)' : 'var(--text-primary)' }}
                    >
                      {batchEstimate.isFreeLocal
                        ? t('studio.estFreeLocal')
                        : `≈ $${batchEstimate.estimatedCostUsd.toFixed(3)}`}
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {t(batchEstimate.isFreeLocal ? 'studio.estLocalHint' : 'studio.estCloudHint')}
                    </div>
                  </div>
                </div>
              )}

              {/* Progress Bar & Controls */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span>
                    {t('studio.queueProgress', {
                      done: completedJobCount,
                      total: selectedIndices.length,
                    })}
                  </span>
                  {failedIndices.length > 0 && (
                    <span style={{ color: 'var(--danger)' }}>
                      {t('studio.queueFailedCount', { count: failedIndices.length })}
                    </span>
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
                      <span>{t('studio.startBatchBtn', { count: selectedIndices.length })}</span>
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
                        <span>{isPaused ? t('studio.resumeBatchBtn') : t('studio.pauseBatchBtn')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleStopBatch}
                        className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        {t('studio.abortBatchBtn')}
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
                      <span>{t('studio.retryFailedBtn', { count: failedIndices.length })}</span>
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
                          {t('studio.chapterErrorRow', {
                            num: idx + 1,
                            error: jobMap[idx]?.error ?? '',
                          })}
                        </span>
                      </span>
                      <button
                        type="button"
                        disabled={isBatchRunning}
                        onClick={() => void runBatchSynthesis([idx])}
                        className="px-2 py-1 rounded-lg text-[11px] font-medium shrink-0 cursor-pointer"
                        style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--accent-text)' }}
                      >
                        {t('studio.retrySingleBtn')}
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
                <h3 className="font-semibold text-base">{t('studio.exportTitle')}</h3>
                <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {t('studio.exportDesc')}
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
                      {t('studio.exportReadySummary', {
                        ready: audioReadyIndices.length,
                        total: selectedIndices.length,
                      })}
                    </div>
                    <div style={{ color: 'var(--text-muted)' }}>
                      {t('studio.exportBookMeta', {
                        title: book.title,
                        author: book.author,
                        cover: coverStatusLabel,
                      })}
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
                      <span>{t('studio.exportMp3Title')}</span>
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {t('studio.exportMp3Desc')}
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
                    <span>{t('studio.exportMp3Btn')}</span>
                  </button>
                </div>

                <div
                  className="p-5 rounded-2xl border space-y-3 flex flex-col justify-between"
                  style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      <FolderArchive className="w-4 h-4 text-[var(--accent-text)]" />
                      <span>{t('studio.exportM4bTitle')}</span>
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {t('studio.exportM4bDesc')}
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
                    <span>{t('studio.exportM4bBtn')}</span>
                  </button>
                </div>
              </div>

              <div
                className="p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="min-w-0">
                  <div className="font-semibold text-sm">
                    {t('studio.exportSrt')} / VTT
                  </div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {t('studio.exportSubtitleDesc')}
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
