import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { translate } from '../i18n/index';
import {
  CloudRain,
  Download,
  Drama,
  FileAudio,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Square,
  Users,
  Volume2,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { autoAssignDramaVoices } from '../drama/autoCastVoices';
import {
  type DramaRoleCast,
  type DramaScriptLine,
  parseNovelToDramaScript,
} from '../drama/scriptParser';
import {
  AMBIENT_PRESETS,
  type AmbientPresetId,
  AmbientSoundscapeEngine,
} from '../drama/ambientAudio';
import { renderAndExportDramaAudio } from '../drama/dramaRenderer';
import { loadBookChapterText, sanitizeFilename } from '../studio/audiobookBuilder';
import { auditionWithFallback, listAllUnifiedVoices, stopAllTtsAuditions } from '../tts/manager';
import { applyPronunciationRules } from '../tts/pronunciation';
import type { UnifiedVoice } from '../tts/adapters';
import { exportTextFile } from '../utils/exportHelper';

const DramaRoleCard = React.memo<{
  role: DramaRoleCast;
  voices: UnifiedVoice[];
  onUpdateCast: (roleName: string, partial: Partial<DramaRoleCast>) => void;
  onAuditionRole: (roleName: string) => void;
}>(({ role: r, voices, onUpdateCast, onAuditionRole }) => (
  <div
    className="p-3 rounded-2xl border space-y-2"
    style={{
      backgroundColor: 'var(--bg-app)',
      borderColor: 'var(--border-subtle)',
    }}
  >
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: r.color }} />
        <span className="font-semibold text-xs sm:text-sm truncate">{r.role}</span>
        <span
          className="text-[10px] px-1.5 py-0.5 rounded-full"
          style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
        >
          {r.lineCount} 句
        </span>
      </div>
      <button
        type="button"
        onClick={() => onAuditionRole(r.role)}
        title={`试听 ${r.role} 音色`}
        aria-label={`试听 ${r.role} 音色`}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] shrink-0 transition-colors"
        style={{
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-secondary)',
        }}
      >
        <Volume2 className="w-3 h-3" />
        <span>试听</span>
      </button>
    </div>

    <select
      value={r.voiceId}
      onChange={(e) => onUpdateCast(r.role, { voiceId: e.target.value })}
      aria-label={`${r.role} 配音音色`}
      className="w-full px-2.5 py-1.5 rounded-xl border text-xs outline-none"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
        color: 'var(--text-primary)',
      }}
    >
      <option value="">跟随默认语音（自动区分音调）</option>
      {voices.map((v) => (
        <option key={`${v.engineId}:${v.id}`} value={v.id}>
          {v.name} ({v.lang})
        </option>
      ))}
    </select>

    <div className="grid grid-cols-2 gap-2.5 text-[11px]">
      <label className="flex items-center gap-1.5 min-w-0">
        <span className="whitespace-nowrap shrink-0" style={{ color: 'var(--text-muted)' }}>
          语速 {r.rate.toFixed(2)}x
        </span>
        <input
          type="range"
          min={0.7}
          max={1.6}
          step={0.05}
          value={r.rate}
          onChange={(e) => onUpdateCast(r.role, { rate: Number(e.target.value) })}
          className="echo-slider flex-1 min-w-0"
        />
      </label>
      <label className="flex items-center gap-1.5 min-w-0">
        <span className="whitespace-nowrap shrink-0" style={{ color: 'var(--text-muted)' }}>
          音调 {r.pitch.toFixed(2)}
        </span>
        <input
          type="range"
          min={0.7}
          max={1.4}
          step={0.05}
          value={r.pitch}
          onChange={(e) => onUpdateCast(r.role, { pitch: Number(e.target.value) })}
          className="echo-slider flex-1 min-w-0"
        />
      </label>
    </div>
  </div>
));

const DramaScriptLineRow = React.memo<{
  line: DramaScriptLine;
  idx: number;
  roleColor: string;
  roleNames: string[];
  isActive: boolean;
  activeLineElRef: React.MutableRefObject<HTMLDivElement | null>;
  onUpdateLineRole: (lineId: string, nextRole: string) => void;
  onPreviewLine: (line: DramaScriptLine) => void;
  onStartFrom: (idx: number) => void;
}>(
  ({
    line,
    idx,
    roleColor,
    roleNames,
    isActive,
    activeLineElRef,
    onUpdateLineRole,
    onPreviewLine,
    onStartFrom,
  }) => (
    <div
      ref={isActive ? activeLineElRef : null}
      className="p-3 rounded-2xl border transition-all space-y-1.5"
      style={{
        backgroundColor: isActive ? 'var(--accent-soft)' : 'var(--bg-app)',
        borderColor: isActive ? 'var(--accent)' : 'var(--border-subtle)',
        borderLeftWidth: '3px',
        borderLeftColor: roleColor,
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
            #{idx + 1}
          </span>
          <select
            value={line.role}
            onChange={(e) => onUpdateLineRole(line.id, e.target.value)}
            aria-label={`第 ${idx + 1} 句归属角色`}
            className="px-2 py-0.5 rounded-lg text-xs font-semibold border outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: roleColor,
            }}
          >
            {roleNames.map((roleName) => (
              <option key={roleName} value={roleName}>
                {roleName}
              </option>
            ))}
          </select>
          {line.emotion && (
            <span
              className="text-[10px] px-1.5 py-0.5 rounded-full"
              style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
            >
              {line.emotion}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPreviewLine(line)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)]"
            style={{ color: 'var(--accent-text)' }}
          >
            <Play className="w-3 h-3 fill-current" />
            <span>试听</span>
          </button>
          <button
            type="button"
            onClick={() => onStartFrom(idx)}
            className="px-2 py-1 rounded-lg text-[11px] cursor-pointer hover:bg-[var(--bg-elevated)]"
            style={{ color: 'var(--text-muted)' }}
          >
            从此演播
          </button>
        </div>
      </div>

      <p
        className={`text-xs sm:text-sm leading-relaxed font-serif-editorial ${
          line.type === 'dialogue' ? 'font-medium' : ''
        }`}
      >
        {line.type === 'dialogue' ? `“${line.text}”` : line.text}
      </p>
    </div>
  )
);

export const DramaView: React.FC = () => {
  const { books, activeBook, activeChapterIndex, settings, resolvedLocale, showToast } =
    useEchoShelf();

  const [selectedBookId, setSelectedBookId] = useState(activeBook?.id ?? books[0]?.id ?? '');
  const [chapterIdx, setChapterIdx] = useState(activeChapterIndex || 0);
  const [isLoadingText, setIsLoadingText] = useState(false);

  const [lines, setLines] = useState<DramaScriptLine[]>([]);
  const [roles, setRoles] = useState<DramaRoleCast[]>([]);
  const [voices, setVoices] = useState<UnifiedVoice[]>([]);
  const [newRoleName, setNewRoleName] = useState('');

  // Ambient soundscape state
  const [ambientPreset, setAmbientPreset] = useState<AmbientPresetId>('off');
  const [ambientVolume, setAmbientVolume] = useState(0.2);
  const ambientEngineRef = useRef<AmbientSoundscapeEngine | null>(null);

  // Multi-role playback state
  const [isPlayingDrama, setIsPlayingDrama] = useState(false);
  const [isPausedDrama, setIsPausedDrama] = useState(false);
  const [activeLineIdx, setActiveLineIdx] = useState<number>(-1);
  const playbackGenRef = useRef(0);
  const pauseRef = useRef(false);
  const activeLineElRef = useRef<HTMLDivElement | null>(null);

  // Full-chapter mixed audio export state
  const [isRenderingAudio, setIsRenderingAudio] = useState(false);
  const [renderProgress, setRenderProgress] = useState<{ done: number; total: number } | null>(null);
  const renderAbortRef = useRef<AbortController | null>(null);
  const loadGenRef = useRef(0);

  const book = useMemo(
    () => books.find((b) => b.id === selectedBookId) ?? books[0] ?? null,
    [books, selectedBookId]
  );

  // Initialize ambient Web Audio engine & load voices
  useEffect(() => {
    ambientEngineRef.current = new AmbientSoundscapeEngine();
    void listAllUnifiedVoices(settings.ttsConfig).then(setVoices);
    return () => {
      playbackGenRef.current++;
      stopAllTtsAuditions();
      ambientEngineRef.current?.dispose();
    };
  }, [settings.ttsConfig]);

  // Reset chapter index when book changes
  useEffect(() => {
    setChapterIdx(0);
  }, [book?.id]);

  // Load & parse chapter text into Radio Drama script
  const loadAndParseChapter = async () => {
    const gen = ++loadGenRef.current;
    if (!book) return;
    const ch = book.chapters[chapterIdx];
    if (!ch) {
      setLines([]);
      setRoles([]);
      return;
    }
    stopDramaPlayback();
    setIsLoadingText(true);
    try {
      const text = await loadBookChapterText(book.id, ch);
      if (loadGenRef.current !== gen) return;
      if (!text.trim()) {
        setLines([]);
        setRoles([]);
        return;
      }
      const parsed = parseNovelToDramaScript(text);
      setLines(parsed.lines);
      setRoles(parsed.roles);
    } finally {
      if (loadGenRef.current === gen) {
        setIsLoadingText(false);
      }
    }
  };

  useEffect(() => {
    void loadAndParseChapter();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book?.id, chapterIdx]);

  useEffect(() => {
    if (activeLineIdx >= 0 && activeLineElRef.current) {
      activeLineElRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLineIdx]);

  const roleMap = useMemo(() => {
    const map = new Map<string, DramaRoleCast>();
    roles.forEach((r) => {
      map.set(r.role, r);
    });
    return map;
  }, [roles]);

  // Keep roleNames referentially stable when only voice/rate/pitch change so 400+ script
  // line rows do not re-render when dragging a role's sliders.
  const roleNamesKey = roles.map((r) => r.role).join('\0');
  const roleNames = useMemo(
    () => (roleNamesKey ? roleNamesKey.split('\0') : []),
    [roleNamesKey]
  );

  const voiceById = useMemo(() => {
    const map = new Map<string, UnifiedVoice>();
    voices.forEach((v) => {
      if (!map.has(v.id)) map.set(v.id, v);
    });
    return map;
  }, [voices]);

  const stopDramaPlayback = () => {
    playbackGenRef.current++;
    pauseRef.current = false;
    setIsPlayingDrama(false);
    setIsPausedDrama(false);
    setActiveLineIdx(-1);
    stopAllTtsAuditions();
    ambientEngineRef.current?.stop();
  };

  const speakSingleLine = async (line: DramaScriptLine) => {
    const cast = roleMap.get(line.role);
    const matchedVoice = cast?.voiceId ? voiceById.get(cast.voiceId) : undefined;
    const engineId = matchedVoice?.engineId ?? settings.ttsConfig.primaryEngine;

    const spokenText = applyPronunciationRules(line.text, settings.pronunciationRules, book?.id);

    await auditionWithFallback(
      spokenText,
      engineId,
      {
        voiceId: cast?.voiceId || undefined,
        lang: book?.language || 'zh-CN',
        rate: cast?.rate ?? 1.0,
        pitch: cast?.pitch ?? 1.0,
        volume: settings.volume,
        emotion: line.emotion || cast?.emotion,
      },
      settings.ttsConfig
    );
  };

  const startDramaPlayback = async (startFromIdx = 0) => {
    if (lines.length === 0) return;
    stopDramaPlayback();
    const gen = ++playbackGenRef.current;
    setIsPlayingDrama(true);
    setIsPausedDrama(false);
    pauseRef.current = false;

    if (ambientPreset !== 'off') {
      ambientEngineRef.current?.start(ambientPreset, ambientVolume);
    }

    for (let i = startFromIdx; i < lines.length; i++) {
      while (pauseRef.current && gen === playbackGenRef.current) {
        await new Promise((r) => setTimeout(r, 200));
      }
      if (gen !== playbackGenRef.current) return;

      setActiveLineIdx(i);
      try {
        await speakSingleLine(lines[i]);
      } catch (err) {
        if (gen !== playbackGenRef.current) return;
        showToast(
          `第 ${i + 1} 句演播异常：${err instanceof Error ? err.message : '跳过继续'}`,
          'warning'
        );
      }
      if (gen !== playbackGenRef.current) return;
      // If the user paused while this line was speaking, replay the interrupted line on resume
      // instead of skipping ahead to the next line.
      if (pauseRef.current) {
        i -= 1;
        continue;
      }
      // Short dramatic pause between speakers
      await new Promise((r) => setTimeout(r, lines[i].type === 'dialogue' ? 240 : 160));
    }

    if (gen === playbackGenRef.current) {
      stopDramaPlayback();
      showToast('本章广播剧演播完毕', 'success');
    }
  };

  const handleTogglePauseDrama = () => {
    if (!isPlayingDrama) return;
    const next = !isPausedDrama;
    pauseRef.current = next;
    setIsPausedDrama(next);
    if (next) {
      stopAllTtsAuditions();
      ambientEngineRef.current?.stop();
    } else if (ambientPreset !== 'off') {
      ambientEngineRef.current?.start(ambientPreset, ambientVolume);
    }
  };

  const handlePreviewLine = async (line: DramaScriptLine) => {
    stopAllTtsAuditions();
    setActiveLineIdx(line.index);
    try {
      await speakSingleLine(line);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '单句预览失败', 'error');
    }
  };

  const handlePreviewLineRef = useRef(handlePreviewLine);
  handlePreviewLineRef.current = handlePreviewLine;
  const startDramaPlaybackRef = useRef(startDramaPlayback);
  startDramaPlaybackRef.current = startDramaPlayback;
  const linesRef = useRef(lines);
  linesRef.current = lines;

  const onPreviewLineStable = useCallback((line: DramaScriptLine) => {
    void handlePreviewLineRef.current(line);
  }, []);

  const onStartFromStable = useCallback((idx: number) => {
    void startDramaPlaybackRef.current(idx);
  }, []);

  const updateRoleCast = useCallback((roleName: string, partial: Partial<DramaRoleCast>) => {
    setRoles((prev) =>
      prev.map((r) => (r.role === roleName ? { ...r, ...partial } : r))
    );
  }, []);

  const updateLineRole = useCallback((lineId: string, nextRole: string) => {
    const updated = linesRef.current.map((l) =>
      l.id === lineId
        ? { ...l, role: nextRole, type: nextRole === '旁白' ? ('narrator' as const) : ('dialogue' as const) }
        : l
    );
    setLines(updated);
    // Recount role line counts outside the state updater (no side effects inside render phase).
    const counts = new Map<string, number>();
    updated.forEach((l) => {
      counts.set(l.role, (counts.get(l.role) ?? 0) + 1);
    });
    setRoles((prevRoles) =>
      prevRoles.map((r) => ({ ...r, lineCount: counts.get(r.role) ?? 0 }))
    );
  }, []);

  const handleAddCustomRole = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newRoleName.trim();
    if (!name) return;
    if (roles.some((r) => r.role === name)) {
      showToast(`角色「${name}」已存在`, 'warning');
      return;
    }
    const palette = ['#C45D35', '#345448', '#3B5BDB', '#8B4367', '#B86B1A', '#0E7490'];
    setRoles((prev) => [
      ...prev,
      {
        role: name,
        lineCount: 0,
        color: palette[prev.length % palette.length],
        voiceId: '',
        rate: 1.0,
        pitch: 1.05,
        emotion: '自然对话',
      },
    ]);
    setNewRoleName('');
    showToast(`已新增角色「${name}」，可在右侧台词列表中指派`, 'success');
  };

  const handleAmbientChange = (preset: AmbientPresetId) => {
    setAmbientPreset(preset);
    if (isPlayingDrama && !isPausedDrama) {
      if (preset === 'off') ambientEngineRef.current?.stop();
      else ambientEngineRef.current?.start(preset, ambientVolume);
    }
  };

  const handleExportScript = async () => {
    if (!book || lines.length === 0) return;
    const payload = {
      bookTitle: book.title,
      chapterTitle: book.chapters[chapterIdx]?.title ?? `第 ${chapterIdx + 1} 章`,
      ambientPreset,
      roles,
      lines,
    };
    const res = await exportTextFile(
      `${sanitizeFilename(book.title)}-drama-ch${chapterIdx + 1}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
    if (res === 'cancelled') return;
    showToast(res === 'copied' ? '已复制广播剧剧本 JSON 到剪贴板' : '已导出广播剧剧本 JSON', 'success');
  };

  const handleRenderMixedAudio = async () => {
    if (!book || lines.length === 0) return;
    stopDramaPlayback();
    const controller = new AbortController();
    renderAbortRef.current = controller;
    setIsRenderingAudio(true);
    setRenderProgress({ done: 0, total: lines.length });
    try {
      const res = await renderAndExportDramaAudio({
        book,
        chapterTitle: book.chapters[chapterIdx]?.title ?? `第 ${chapterIdx + 1} 章`,
        lines,
        roles,
        ambientPreset,
        ambientVolume,
        ttsConfig: settings.ttsConfig,
        pronunciationRules: settings.pronunciationRules,
        signal: controller.signal,
        onProgress: (done, total) => setRenderProgress({ done, total }),
      });
      showToast(
        `已导出广播剧音频 ${res.filename}（${(res.sizeBytes / 1024 / 1024).toFixed(2)} MB）`,
        'success'
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        showToast(err instanceof Error ? err.message : '广播剧音频渲染失败', 'error');
      } else {
        showToast('已取消广播剧音频渲染', 'info');
      }
    } finally {
      renderAbortRef.current = null;
      setIsRenderingAudio(false);
      setRenderProgress(null);
    }
  };

  if (!book) {
    return (
      <div className="p-10 text-center rounded-3xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
        <p className="font-medium">
          {translate(resolvedLocale, 'drama.importOrSelectABook')}
        </p>
      </div>
    );
  }

  return (
    <div className="echo-page max-w-6xl">
      {/* Header & Book/Chapter Selector */}
      <section
        className="echo-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
          >
            <Drama className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-serif-editorial text-xl sm:text-2xl font-bold leading-tight">
              {translate(resolvedLocale, 'drama.aiRadioDramaStage')}
            </h2>
            <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              {translate(resolvedLocale, 'drama.autoDetectsNarrationAndDialogue')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={book.id}
            onChange={(e) => setSelectedBookId(e.target.value)}
            className="px-3 py-2 rounded-xl border text-xs font-medium outline-none max-w-[180px]"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                《{b.title}》
              </option>
            ))}
          </select>
          <select
            value={chapterIdx}
            onChange={(e) => setChapterIdx(Number(e.target.value))}
            className="px-3 py-2 rounded-xl border text-xs font-medium outline-none max-w-[200px]"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            {book.chapters.map((ch, idx) => (
              <option key={ch.id} value={idx}>
                {idx + 1}. {ch.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadAndParseChapter()}
            title="重新解析本章对话"
            aria-label="重新解析本章对话"
            className="p-2 rounded-xl border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Transport & Ambient Soundscape Control Bar */}
      <section
        className="rounded-2xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          {!isPlayingDrama ? (
            <button
              type="button"
              disabled={lines.length === 0}
              onClick={() => void startDramaPlayback(Math.max(0, activeLineIdx))}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Play className="w-4 h-4 fill-current" />
              <span>
                {translate(resolvedLocale, 'drama.playMultiRoleDramaLines', { p0: lines.length })}
              </span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleTogglePauseDrama}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {isPausedDrama ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                <span>
                  {isPausedDrama ? (translate(resolvedLocale, 'drama.resume')) : translate(resolvedLocale, 'drama.pause')}
                </span>
              </button>
              <button
                type="button"
                onClick={stopDramaPlayback}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>{translate(resolvedLocale, 'drama.stop')}</span>
              </button>
            </>
          )}
          <button
            type="button"
            disabled={lines.length === 0 || isRenderingAudio}
            onClick={() => void handleExportScript()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-50"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{translate(resolvedLocale, 'drama.exportScriptJson')}</span>
          </button>
          {isRenderingAudio ? (
            <button
              type="button"
              onClick={() => renderAbortRef.current?.abort()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border cursor-pointer"
              style={{ borderColor: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>
                渲染中 {renderProgress ? `${renderProgress.done}/${renderProgress.total}` : ''} · 点击取消
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled={lines.length === 0}
              onClick={() => void handleRenderMixedAudio()}
              title="使用本地 Kokoro / Piper 等兼容神经语音合成全章多角色台词，并在开启背景音效时自动离线混音导出 WAV"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-50"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent)',
                color: 'var(--accent-text)',
              }}
            >
              <FileAudio className="w-3.5 h-3.5" />
              <span>{ambientPreset !== 'off' ? '导出混音 WAV' : '导出广播剧 MP3'}</span>
            </button>
          )}
        </div>

        {/* Pure Web Audio Offline Ambient Soundscape */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 font-medium" style={{ color: 'var(--text-secondary)' }}>
            <CloudRain className="w-3.5 h-3.5 text-[var(--accent-text)]" />
            <span>背景音效：</span>
          </span>
          <div className="flex flex-wrap gap-1">
            {AMBIENT_PRESETS.map((ap) => (
              <button
                key={ap.id}
                type="button"
                aria-pressed={ambientPreset === ap.id}
                onClick={() => handleAmbientChange(ap.id)}
                title={ap.desc}
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                style={
                  ambientPreset === ap.id
                    ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }
                    : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                }
              >
                {ap.label}
              </button>
            ))}
          </div>
          {ambientPreset !== 'off' && (
            <div className="flex items-center gap-1.5 w-24">
              <Volume2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                type="range"
                min={0.05}
                max={0.5}
                step={0.02}
                value={ambientVolume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setAmbientVolume(v);
                  ambientEngineRef.current?.setVolume(v);
                }}
                className="echo-slider w-full"
                aria-label="背景音效音量"
              />
            </div>
          )}
        </div>
      </section>

      {isLoadingText ? (
        <div className="py-16 flex flex-col items-center gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-[var(--accent-text)]" />
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            正在解析章节人物与对话结构...
          </p>
        </div>
      ) : lines.length === 0 ? (
        <div className="echo-empty-state">
          <div
            className="w-11 h-11 rounded-2xl mx-auto flex items-center justify-center"
            style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
          >
            <Drama className="w-5 h-5" />
          </div>
          <p className="font-semibold text-sm">当前章节没有文本内容</p>
          <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
            请选择包含文稿的章节（如内置的《聊斋志异》《爱丽丝梦游仙境》或本地导入的 TXT/EPUB/PDF/DOCX/MOBI）。
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Character Role Casting */}
          <section
            className="lg:col-span-5 rounded-3xl border p-4 sm:p-5 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-sm sm:text-base flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[var(--accent-text)]" />
                <span>角色配音表（识别出 {roles.length} 个声部）</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  const langPrefix = (book?.language || 'zh').slice(0, 2);
                  setRoles((prev) => autoAssignDramaVoices(prev, voices, langPrefix));
                  showToast(`导演模式：已为 ${roles.length} 个声部智能分配专属音色与语速`, 'success');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-text)',
                }}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{translate(resolvedLocale, 'drama.autoDirectorCast')}</span>
              </button>
            </div>

            <form onSubmit={handleAddCustomRole} className="flex items-center gap-2">
              <input
                type="text"
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && newRoleName) {
                    e.stopPropagation();
                    setNewRoleName('');
                  }
                }}
                placeholder="手动新增角色名（如：老道士）..."
                aria-label="手动新增角色名"
                className="flex-1 px-3 py-1.5 rounded-xl border text-xs outline-none"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer shrink-0"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新增角色</span>
              </button>
            </form>

            <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
              {roles.map((r) => (
                <DramaRoleCard
                  key={r.role}
                  role={r}
                  voices={voices}
                  onUpdateCast={updateRoleCast}
                  onAuditionRole={(roleName) => {
                    const sampleLine = lines.find((l) => l.role === roleName) ?? {
                      id: `audition-${roleName}`,
                      index: 0,
                      role: roleName,
                      type: 'dialogue' as const,
                      text: `你好，我是${roleName}，这是我的广播剧角色试听音色。`,
                    };
                    void handlePreviewLine(sampleLine);
                  }}
                />
              ))}
            </div>
          </section>

          {/* Right: Interactive Editable Drama Script Preview */}
          <section
            className="lg:col-span-7 rounded-3xl border p-4 sm:p-5 space-y-3"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-sm">
                台词剧本与手动纠偏（演播前可任意修改归属角色并单句试听）
              </span>
              <span style={{ color: 'var(--text-muted)' }}>共 {lines.length} 句</span>
            </div>

            <div className="space-y-2 max-h-[570px] overflow-y-auto pr-1">
              {lines.map((line, idx) => {
                const cast = roleMap.get(line.role);
                return (
                  <DramaScriptLineRow
                    key={line.id}
                    line={line}
                    idx={idx}
                    roleColor={cast?.color ?? '#6E665C'}
                    roleNames={roleNames}
                    isActive={idx === activeLineIdx}
                    activeLineElRef={activeLineElRef}
                    onUpdateLineRole={updateLineRole}
                    onPreviewLine={onPreviewLineStable}
                    onStartFrom={onStartFromStable}
                  />
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
