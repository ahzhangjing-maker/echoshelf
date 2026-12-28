import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AudioWaveform,
  BookMarked,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Play,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  Wand2,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { PronunciationManagerPanel } from '../components/PronunciationManagerPanel';
import type { TTSEngineId, VoicePreset } from '../types/book';
import {
  COMPAT_TTS_PRESETS,
  type TTSEngineHealth,
  type UnifiedVoice,
} from '../tts/adapters';
import {
  auditionWithFallback,
  checkAllTtsEnginesHealth,
  listAllUnifiedVoices,
  stopAllTtsAuditions,
} from '../tts/manager';
import { pickBestNaturalSystemVoice } from '../player/ttsEngine';
import { isTauriDesktop, nativeFetch } from '../utils/nativeFetch';
import { copyTextToClipboard } from '../utils/exportHelper';
import { generateId } from '../utils/format';

interface DiscoveredLocalService {
  id: string;
  kind: 'tts' | 'llm';
  label: string;
  baseUrl: string;
  model: string;
  defaultVoice?: string;
  latencyMs: number;
}

const LOCAL_PROBE_TARGETS: {
  id: string;
  kind: 'tts' | 'llm';
  label: string;
  probeUrl: string;
  baseUrl: string;
  model: string;
  defaultVoice?: string;
}[] = [
  {
    id: 'kokoro',
    kind: 'tts',
    label: 'Kokoro-FastAPI (本地开源神经语音)',
    probeUrl: 'http://127.0.0.1:8880/v1/models',
    baseUrl: 'http://127.0.0.1:8880/v1',
    model: 'kokoro',
    defaultVoice: 'zf_xiaobei',
  },
  {
    id: 'piper',
    kind: 'tts',
    label: 'OpenedAI-Speech / Piper (轻量本地 TTS)',
    probeUrl: 'http://127.0.0.1:8000/v1/models',
    baseUrl: 'http://127.0.0.1:8000/v1',
    model: 'tts-1',
    defaultVoice: 'alloy',
  },
  {
    id: 'edge-tts',
    kind: 'tts',
    label: 'Edge-TTS OpenAI 兼容代理',
    probeUrl: 'http://127.0.0.1:5050/v1/models',
    baseUrl: 'http://127.0.0.1:5050/v1',
    model: 'tts-1',
    defaultVoice: 'zh-CN-XiaoxiaoNeural',
  },
  {
    id: 'ollama',
    kind: 'llm',
    label: 'Ollama 本地开源大模型 (AI 伴读)',
    probeUrl: 'http://127.0.0.1:11434/api/tags',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'qwen2.5:7b',
  },
  {
    id: 'lmstudio',
    kind: 'llm',
    label: 'LM Studio 本地大模型 (AI 伴读)',
    probeUrl: 'http://127.0.0.1:1234/v1/models',
    baseUrl: 'http://127.0.0.1:1234/v1',
    model: 'local-model',
  },
];

const DEFAULT_AUDITION_TEXT =
  '欢迎来到 EchoShelf · 回声。让每一本书，都被听见。窗外细雨微凉，翻开一页好书，让声音陪你慢慢沉入故事之中。';

const EMOTION_CHIPS = [
  '温暖从容、富有叙事感',
  '轻柔舒缓、适合深夜助眠',
  '悬疑低沉、节奏紧凑',
  '明快生动、富有对话表现力',
];

export const VoiceWorkshopView: React.FC = () => {
  const {
    books,
    settings,
    voicePresets,
    availableVoices,
    updateSettings,
    saveVoicePreset,
    deleteVoicePreset,
    applyVoicePreset,
    bindVoicePresetToBook,
    resolvedLocale,
    showToast,
  } = useEchoShelf();
  const isEn = resolvedLocale === 'en';

  const [healthList, setHealthList] = useState<TTSEngineHealth[]>([]);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);
  const [voices, setVoices] = useState<UnifiedVoice[]>([]);
  const [isProbingLocal, setIsProbingLocal] = useState(false);
  const [discoveredServices, setDiscoveredServices] = useState<DiscoveredLocalService[]>([]);
  const [hasProbedLocal, setHasProbedLocal] = useState(false);
  const isDesktop = isTauriDesktop();

  // Voice explorer filters
  const [engineFilter, setEngineFilter] = useState<'all' | TTSEngineId>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [voiceQuery, setVoiceQuery] = useState('');

  // Audition & Preset composer state
  const [selectedVoice, setSelectedVoice] = useState<UnifiedVoice | null>(null);
  const [auditionText, setAuditionText] = useState(DEFAULT_AUDITION_TEXT);
  const [draftRate, setDraftRate] = useState(settings.ttsRate);
  const [draftPitch, setDraftPitch] = useState(settings.ttsPitch);
  const [draftVolume, setDraftVolume] = useState(settings.volume);
  const [draftEmotion, setDraftEmotion] = useState('温暖从容、富有叙事感');
  const [presetName, setPresetName] = useState('');
  const [isAuditioning, setIsAuditioning] = useState(false);
  const [auditionNote, setAuditionNote] = useState<string | null>(null);

  const runHealthAndVoicesRefresh = useCallback(async () => {
    setIsCheckingHealth(true);
    try {
      const [h, v] = await Promise.all([
        checkAllTtsEnginesHealth(settings.ttsConfig),
        listAllUnifiedVoices(settings.ttsConfig),
      ]);
      setHealthList(h);
      setVoices(v);
    } finally {
      setIsCheckingHealth(false);
    }
  }, [settings.ttsConfig]);

  useEffect(() => {
    void runHealthAndVoicesRefresh();
    return () => stopAllTtsAuditions();
  }, [runHealthAndVoicesRefresh]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    voices.forEach((v) => set.add(v.category));
    return ['all', ...Array.from(set)];
  }, [voices]);

  const filteredVoices = useMemo(() => {
    const q = voiceQuery.trim().toLowerCase();
    return voices.filter((v) => {
      if (engineFilter !== 'all' && v.engineId !== engineFilter) return false;
      if (categoryFilter !== 'all' && v.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.lang.toLowerCase().includes(q) ||
        v.id.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, engineFilter, voiceQuery, voices]);

  const handleAudition = async (voiceOverride?: UnifiedVoice) => {
    const targetVoice = voiceOverride ?? selectedVoice;
    const engineId: TTSEngineId = targetVoice?.engineId ?? settings.ttsConfig.primaryEngine;
    const sample = auditionText.trim() || DEFAULT_AUDITION_TEXT;
    setIsAuditioning(true);
    setAuditionNote(null);
    try {
      const res = await auditionWithFallback(
        sample,
        engineId,
        {
          voiceId: targetVoice?.id || undefined,
          lang: targetVoice?.lang || 'zh-CN',
          rate: draftRate,
          pitch: draftPitch,
          volume: draftVolume,
          emotion: targetVoice?.supportsEmotion ? draftEmotion : undefined,
        },
        settings.ttsConfig
      );
      if (res.fellBack) {
        const msg = `主引擎暂不可用（${res.fallbackReason || '连接失败'}），已自动切换备用引擎完成试听。`;
        setAuditionNote(msg);
        showToast(msg, 'warning');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '语音试听失败';
      setAuditionNote(msg);
      showToast(msg, 'error');
    } finally {
      setIsAuditioning(false);
    }
  };

  const handleStopAudition = () => {
    stopAllTtsAuditions();
    setIsAuditioning(false);
  };

  const handleSavePreset = (e: React.FormEvent) => {
    e.preventDefault();
    const name = presetName.trim() || `${selectedVoice?.name.slice(0, 14) || '自定义'} · ${draftRate}x`;
    const newPreset: VoicePreset = {
      id: generateId('vp'),
      name,
      engineId: selectedVoice?.engineId ?? settings.ttsConfig.primaryEngine,
      voiceId: selectedVoice?.id ?? settings.ttsVoiceURI,
      lang: selectedVoice?.lang || 'zh-CN',
      rate: draftRate,
      pitch: draftPitch,
      volume: draftVolume,
      emotion: draftEmotion.trim() || undefined,
      tags: [
        selectedVoice?.engineId === 'openai-compat' ? '神经语音' : '系统音色',
        `${draftRate}x`,
      ],
    };
    saveVoicePreset(newPreset);
    setPresetName('');
  };

  const updateTtsConfig = (partial: Partial<typeof settings.ttsConfig>) => {
    updateSettings({
      ttsConfig: {
        ...settings.ttsConfig,
        ...partial,
      },
    });
  };

  const handleAutoPickNaturalVoice = () => {
    const best = pickBestNaturalSystemVoice(availableVoices, 'zh');
    if (!best) {
      showToast('当前环境未检测到可用系统音色', 'warning');
      return;
    }
    updateSettings({ ttsVoiceURI: best.voiceURI });
    const match = voices.find((v) => v.id === best.voiceURI);
    if (match) setSelectedVoice(match);
    showToast(`已为你优选当前最自然系统人声：${best.name}`, 'success');
  };

  const handleAutoProbeLocalServices = async () => {
    setIsProbingLocal(true);
    setHasProbedLocal(true);
    try {
      const results = await Promise.all(
        LOCAL_PROBE_TARGETS.map(async (target): Promise<DiscoveredLocalService | null> => {
          const t0 = performance.now();
          const controller = new AbortController();
          const timer = window.setTimeout(() => controller.abort(), 2200);
          try {
            const res = await nativeFetch(target.probeUrl, {
              method: 'GET',
              signal: controller.signal,
              timeoutMs: 2200,
            });
            if (!res.ok) return null;
            let detectedModel = target.model;
            try {
              const json = (await res.json()) as {
                models?: { name?: string }[];
                data?: { id?: string }[];
              };
              const firstModel = json.models?.[0]?.name || json.data?.[0]?.id;
              if (firstModel) detectedModel = firstModel;
            } catch {
              // keep default model
            }
            return {
              id: target.id,
              kind: target.kind,
              label: target.label,
              baseUrl: target.baseUrl,
              model: detectedModel,
              defaultVoice: target.defaultVoice,
              latencyMs: Math.max(1, Math.round(performance.now() - t0)),
            };
          } catch {
            return null;
          } finally {
            window.clearTimeout(timer);
          }
        })
      );
      const found = results.filter((x): x is DiscoveredLocalService => x !== null);
      setDiscoveredServices(found);
      if (found.length > 0) {
        showToast(`探测到 ${found.length} 个正在运行的本机开源 AI 服务，点击即可一键接入`, 'success');
      } else {
        showToast('本机未探测到运行中的 Kokoro / Piper / Ollama 服务，可先使用优选系统自然语音或按下方 Docker 模板部署', 'info');
      }
    } finally {
      setIsProbingLocal(false);
    }
  };

  const handleApplyDiscoveredService = (svc: DiscoveredLocalService) => {
    if (svc.kind === 'tts') {
      updateTtsConfig({
        primaryEngine: 'openai-compat',
        compatBaseUrl: svc.baseUrl,
        compatModel: svc.model,
        compatDefaultVoice: svc.defaultVoice || settings.ttsConfig.compatDefaultVoice,
      });
      showToast(`已一键接入并启用本地语音引擎：${svc.label}`, 'success');
    } else {
      updateSettings({
        aiConfig: {
          ...settings.aiConfig,
          provider: 'openai-compat',
          baseUrl: svc.baseUrl,
          model: svc.model,
        },
      });
      showToast(`已一键接入本地 AI 伴读大模型：${svc.label}（${svc.model}）`, 'success');
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-serif-editorial text-2xl font-bold flex items-center gap-2">
            <AudioWaveform className="w-6 h-6 text-[var(--accent)]" />
            <span>{isEn ? 'AI Voice Workshop' : 'AI 音色工坊'}</span>
          </h2>
          <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            {isEn
              ? 'Unified orchestration for desktop built-in neural voices, system speech, local open-source Kokoro/Piper, and OpenAI-compatible TTS with pronunciation lexicon & auto-failover.'
              : '统一调度系统语音、本地免费开源神经语音（Kokoro / Piper / Edge-TTS 代理）与可选兼容接口；支持音色试听、预设管理、按书绑定与故障自动降级。'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleAutoPickNaturalVoice}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Wand2 className="w-4 h-4" />
            <span>{isEn ? 'Auto-Pick Best Voice' : '一键优选自然人声'}</span>
          </button>
          <button
            type="button"
            disabled={isProbingLocal}
            onClick={() => void handleAutoProbeLocalServices()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-60"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {isProbingLocal ? (
              <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
            ) : (
              <Radar className="w-4 h-4 text-[var(--accent)]" />
            )}
            <span>{isEn ? 'Scan Local AI Services' : '探测本机 AI 服务'}</span>
          </button>
          <button
            type="button"
            disabled={isCheckingHealth}
            onClick={() => void runHealthAndVoicesRefresh()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <RefreshCw className={`w-4 h-4 ${isCheckingHealth ? 'animate-spin' : ''}`} />
            <span>{isEn ? 'Check Health' : '检测引擎状态'}</span>
          </button>
        </div>
      </div>

      {/* Auto-Discovered Local Open-Source AI Services Banner */}
      {hasProbedLocal && (
        <section
          className="rounded-2xl border p-4 space-y-2.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: discoveredServices.length > 0 ? 'var(--accent)' : 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold flex items-center gap-1.5">
              <Radar className="w-4 h-4 text-[var(--accent)]" />
              <span>
                {discoveredServices.length > 0
                  ? `已自动发现 ${discoveredServices.length} 个本机运行中的开源 AI 服务`
                  : '本机常用开源 AI 端口（8880 / 8000 / 5050 / 11434 / 1234）暂未检测到运行服务'}
              </span>
            </span>
          </div>
          {discoveredServices.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {discoveredServices.map((svc) => (
                <div
                  key={svc.id}
                  className="p-3 rounded-xl border flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{svc.label}</div>
                    <div className="text-[11px] font-mono truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {svc.baseUrl} · {svc.model} · {svc.latencyMs}ms
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleApplyDiscoveredService(svc)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white shrink-0 cursor-pointer"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    一键接入
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              提示：Windows 桌面版内置 Edge WebView2 通常自带高质量的 Microsoft Xiaoxiao / Yunxi Neural 自然人声，点击上方「一键优选自然人声」即可免费启用；如需离线自托管神经引擎，可在下方一键复制 Kokoro-FastAPI 或 Piper 的 Docker 命令。
            </p>
          )}
        </section>
      )}

      {/* Desktop Zero-Docker Built-in Free Neural Voice Spotlight */}
      {isDesktop && (
        <section
          className="rounded-3xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
          style={{
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--accent)',
          }}
        >
          <div className="space-y-1">
            <div
              className="inline-flex items-center gap-1.5 text-xs font-semibold"
              style={{ color: 'var(--accent)' }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>桌面端专属 · 零 Docker 开箱免费神经真人声</span>
            </div>
            <h3 className="font-serif-editorial text-base sm:text-lg font-bold">
              无需配置 Docker 或 API Key，直接启用内置自然神经人声（晓晓 / 云希 / 云健 / Ava）
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Rust 原生直连免费神经语音，同时支持实时逐句朗读、有声书工坊导出带封面 MP3/M4B 与广播剧整章混音；断网时自动降级到本机系统语音。
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              updateTtsConfig({
                primaryEngine: 'desktop-neural',
                desktopNeuralVoice:
                  settings.ttsConfig.desktopNeuralVoice || 'zh-CN-XiaoxiaoNeural',
              });
              showToast('已启用桌面内置免费神经人声（晓晓 Neural）为默认主引擎', 'success');
            }}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white shrink-0 cursor-pointer shadow-sm hover:opacity-95"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {settings.ttsConfig.primaryEngine === 'desktop-neural'
                ? '已启用内置神经人声 ✓'
                : '一键启用免费真人声'}
            </span>
          </button>
        </section>
      )}

      {/* 1. Engine Health Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {healthList.map((h) => {
          const isPrimary = settings.ttsConfig.primaryEngine === h.engineId;
          const statusColor =
            h.status === 'ready'
              ? 'var(--success)'
              : h.status === 'degraded'
                ? 'var(--warning)'
                : 'var(--text-muted)';
          return (
            <div
              key={h.engineId}
              className="rounded-2xl border p-4 flex flex-col justify-between gap-3"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: isPrimary ? 'var(--accent)' : 'var(--border-subtle)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm">{h.name}</span>
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                    style={{ backgroundColor: 'var(--bg-elevated)', color: statusColor }}
                  >
                    <Activity className="w-2.5 h-2.5" />
                    {h.status === 'ready'
                      ? `就绪${h.latencyMs ? ` · ${h.latencyMs}ms` : ''}`
                      : h.status === 'degraded'
                        ? '待加载音色'
                        : '未连接'}
                  </span>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {h.message}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-[11px]" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="flex flex-wrap gap-1.5">
                  <span
                    className="px-2 py-0.5 rounded-md"
                    style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                  >
                    {h.voiceCount} 音色
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-md"
                    style={{
                      backgroundColor: h.supportsAudioExport
                        ? 'rgba(47,125,87,0.12)'
                        : 'var(--bg-elevated)',
                      color: h.supportsAudioExport ? 'var(--success)' : 'var(--text-muted)',
                    }}
                  >
                    {h.supportsAudioExport ? '可导出 MP3' : '仅实时朗读'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    updateTtsConfig({ primaryEngine: h.engineId });
                    showToast(`已将默认主语音引擎设为：${h.name}`, 'success');
                  }}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer"
                  style={
                    isPrimary
                      ? { backgroundColor: 'var(--accent)', color: '#fff' }
                      : { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                  }
                >
                  {isPrimary ? '当前主引擎' : '设为主引擎'}
                </button>
              </div>
            </div>
          );
        })}
      </section>

      {/* 2. Local / Compatible Neural TTS Engine Config & Failover */}
      <section
        className="rounded-3xl border p-5 sm:p-6 space-y-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-base flex items-center gap-2">
              <Server className="w-4 h-4 text-[var(--accent)]" />
              <span>本地开源神经语音 / 兼容引擎与故障降级配置</span>
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              基础听书零配置免费使用系统语音；接入本地开源 Kokoro / Piper 等服务后即可解锁电影级音色与有声书 MP3 导出。
            </p>
          </div>
        </div>

        {/* One-click local open-source presets */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {COMPAT_TTS_PRESETS.map((preset) => {
            const active =
              settings.ttsConfig.compatBaseUrl.trim() === preset.baseUrl &&
              settings.ttsConfig.compatModel === preset.model;
            return (
              <div
                key={preset.id}
                className="p-3 rounded-2xl border flex flex-col justify-between gap-2"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                }}
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold leading-snug">{preset.label}</span>
                  </div>
                  <span
                    className="inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-medium"
                    style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--accent)' }}
                  >
                    {preset.badge}
                  </span>
                  <p className="text-[11px] mt-1.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    {preset.description}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      updateTtsConfig({
                        compatBaseUrl: preset.baseUrl,
                        compatModel: preset.model,
                        compatDefaultVoice: preset.defaultVoice,
                      });
                      showToast(`已载入「${preset.label}」连接模板`, 'info');
                    }}
                    className="flex-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}
                  >
                    填入模板
                  </button>
                  {preset.setupCommand.startsWith('docker') && (
                    <button
                      type="button"
                      onClick={() => {
                        void copyTextToClipboard(preset.setupCommand);
                        showToast('已复制本地 Docker 启动命令', 'success');
                      }}
                      title="复制本地 Docker 一键部署命令"
                      className="p-1.5 rounded-lg cursor-pointer"
                      style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Endpoint form */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              兼容接口 Base URL
            </label>
            <input
              type="text"
              value={settings.ttsConfig.compatBaseUrl}
              onChange={(e) => updateTtsConfig({ compatBaseUrl: e.target.value })}
              placeholder="http://localhost:8880/v1"
              className="w-full px-3 py-2 rounded-xl border text-xs font-mono outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              模型名称 (model)
            </label>
            <input
              type="text"
              value={settings.ttsConfig.compatModel}
              onChange={(e) => updateTtsConfig({ compatModel: e.target.value })}
              placeholder="kokoro / tts-1 / gpt-4o-mini-tts"
              className="w-full px-3 py-2 rounded-xl border text-xs font-mono outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              默认音色 ID (voice)
            </label>
            <input
              type="text"
              value={settings.ttsConfig.compatDefaultVoice}
              onChange={(e) => updateTtsConfig({ compatDefaultVoice: e.target.value })}
              placeholder="zf_xiaobei"
              className="w-full px-3 py-2 rounded-xl border text-xs font-mono outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              API Key（本地服务可留空）
            </label>
            <input
              type="password"
              value={settings.ttsConfig.compatApiKey}
              onChange={(e) => updateTtsConfig({ compatApiKey: e.target.value })}
              placeholder="仅保存在本机，不会随备份导出"
              className="w-full px-3 py-2 rounded-xl border text-xs font-mono outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>

        {/* Fallback & retry settings */}
        <div className="flex flex-wrap items-center gap-4 pt-2 border-t text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center gap-2">
            <span style={{ color: 'var(--text-secondary)' }}>故障自动备用引擎：</span>
            <select
              value={settings.ttsConfig.fallbackEngine}
              onChange={(e) => updateTtsConfig({ fallbackEngine: e.target.value as TTSEngineId })}
              className="px-2.5 py-1.5 rounded-lg border text-xs outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="browser-web-speech">系统 / 浏览器语音 (Web Speech)</option>
              <option value="desktop-neural">桌面内置免费神经语音 (零 Docker)</option>
              <option value="android-native">Android 原生语音</option>
              <option value="openai-compat">本地神经语音 / 兼容引擎</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <span style={{ color: 'var(--text-secondary)' }}>失败自动重试次数：</span>
            {[0, 1, 2, 3].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => updateTtsConfig({ maxRetries: n })}
                className="px-2.5 py-1 rounded-lg font-medium cursor-pointer"
                style={
                  settings.ttsConfig.maxRetries === n
                    ? { backgroundColor: 'var(--accent)', color: '#fff' }
                    : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                }
              >
                {n} 次
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Voice Browser & Live Audition Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Voice Catalog */}
        <section
          className="lg:col-span-7 rounded-3xl border p-5 space-y-4 flex flex-col"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-base">音色库分类浏览（{filteredVoices.length}）</h3>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'all', label: '全部引擎' },
                  { id: 'desktop-neural', label: '桌面免费神经' },
                  { id: 'browser-web-speech', label: '系统语音' },
                  { id: 'openai-compat', label: '本地/兼容' },
                ] as const
              ).map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => setEngineFilter(e.id)}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer"
                  style={
                    engineFilter === e.id
                      ? { backgroundColor: 'var(--accent)', color: '#fff' }
                      : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                  }
                >
                  {e.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl border flex-1"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
            >
              <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={voiceQuery}
                onChange={(e) => setVoiceQuery(e.target.value)}
                placeholder="筛选音色名称或语言（zh / en / Xiaoxiao）..."
                className="bg-transparent text-xs outline-none w-full"
                style={{ color: 'var(--text-primary)' }}
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border text-xs outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'all' ? '全部分类' : cat}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {filteredVoices.length === 0 ? (
              <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                未找到匹配的音色，请调整筛选条件或点击右上角「检测引擎状态」刷新。
              </div>
            ) : (
              filteredVoices.map((v) => {
                const isSelected = selectedVoice?.id === v.id && selectedVoice?.engineId === v.engineId;
                return (
                  <div
                    key={`${v.engineId}:${v.id}`}
                    onClick={() => setSelectedVoice(v)}
                    className="p-3 rounded-2xl border flex items-center justify-between gap-3 cursor-pointer transition-all"
                    style={{
                      backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--bg-app)',
                      borderColor: isSelected ? 'var(--accent)' : 'var(--border-subtle)',
                    }}
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-xs sm:text-sm truncate">{v.name}</div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px]">
                        <span
                          className="px-1.5 py-0.5 rounded"
                          style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                        >
                          {v.category}
                        </span>
                        <span style={{ color: 'var(--text-muted)' }}>{v.lang}</span>
                        {v.isLocal && (
                          <span style={{ color: 'var(--success)' }}>· 本地</span>
                        )}
                        {v.supportsAudioExport && (
                          <span style={{ color: 'var(--accent)' }}>· 可导出MP3</span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedVoice(v);
                        void handleAudition(v);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium shrink-0 cursor-pointer"
                      style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--accent)' }}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>试听</span>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Right: Audition Console & Preset Builder */}
        <section
          className="lg:col-span-5 rounded-3xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-base flex items-center gap-1.5">
              <Volume2 className="w-4 h-4 text-[var(--accent)]" />
              <span>参数调校、试听与预设保存</span>
            </h3>
            {selectedVoice && (
              <span
                className="text-[11px] px-2 py-0.5 rounded-full truncate max-w-[150px]"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {selectedVoice.name}
              </span>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              试听文案
            </label>
            <textarea
              rows={3}
              value={auditionText}
              onChange={(e) => setAuditionText(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-xs leading-relaxed outline-none resize-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center gap-3">
              <span className="w-16 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                语速 {draftRate.toFixed(2)}x
              </span>
              <input
                type="range"
                min={0.5}
                max={2.25}
                step={0.05}
                value={draftRate}
                onChange={(e) => setDraftRate(Number(e.target.value))}
                className="echo-slider flex-1"
              />
            </div>
            <div className="flex items-center gap-3">
              <span className="w-16 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                音调 {draftPitch.toFixed(1)}
              </span>
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.1}
                value={draftPitch}
                onChange={(e) => setDraftPitch(Number(e.target.value))}
                className="echo-slider flex-1"
              />
            </div>
            <div className="flex items-center gap-3">
              <span className="w-16 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                音量 {Math.round(draftVolume * 100)}%
              </span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={draftVolume}
                onChange={(e) => setDraftVolume(Number(e.target.value))}
                className="echo-slider flex-1"
              />
            </div>
          </div>

          {/* Emotion / style instruction (transparently states engine support) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span style={{ color: 'var(--text-secondary)' }}>情感 / 风格指令</span>
              <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {selectedVoice?.supportsEmotion
                  ? '当前引擎支持情感指令'
                  : '仅支持 instructions 的神经引擎生效'}
              </span>
            </div>
            <input
              type="text"
              value={draftEmotion}
              onChange={(e) => setDraftEmotion(e.target.value)}
              placeholder="如：温暖从容、娓娓道来..."
              className="w-full px-3 py-2 rounded-xl border text-xs outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <div className="flex flex-wrap gap-1">
              {EMOTION_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setDraftEmotion(chip)}
                  className="px-2 py-0.5 rounded-full text-[10px] cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>

          {auditionNote && (
            <div
              className="p-2.5 rounded-xl border text-xs flex items-start gap-2"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent)',
              }}
            >
              <ShieldAlert className="w-4 h-4 shrink-0 text-[var(--accent)] mt-0.5" />
              <span>{auditionNote}</span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isAuditioning}
              onClick={() => void handleAudition()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {isAuditioning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
              <span>{isAuditioning ? '正在试听...' : '试听当前调音'}</span>
            </button>
            {isAuditioning && (
              <button
                type="button"
                onClick={handleStopAudition}
                className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl text-xs font-medium border cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>停止</span>
              </button>
            )}
          </div>

          {/* Save as Custom Preset */}
          <form
            onSubmit={handleSavePreset}
            className="pt-3 border-t flex items-center gap-2"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="输入预设名（如：悬疑深夜男声）"
              className="flex-1 px-3 py-2 rounded-xl border text-xs outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer shrink-0"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>存为预设</span>
            </button>
          </form>
        </section>
      </div>

      {/* 4. Saved Voice Presets & Per-Book Voice Binding */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section
          className="lg:col-span-6 rounded-3xl border p-5 space-y-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <h3 className="font-semibold text-base flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--accent)]" />
            <span>我的音色预设（{voicePresets.length}）</span>
          </h3>
          <div className="space-y-2">
            {voicePresets.map((preset) => {
              const isCurrent = settings.activeVoicePresetId === preset.id;
              return (
                <div
                  key={preset.id}
                  className="p-3 rounded-2xl border flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: isCurrent ? 'var(--accent-soft)' : 'var(--bg-app)',
                    borderColor: isCurrent ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-xs sm:text-sm truncate">
                        {preset.name}
                      </span>
                      {isCurrent && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                      )}
                    </div>
                    <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                      {preset.engineId === 'openai-compat' ? '神经/兼容引擎' : '系统语音'} ·{' '}
                      {preset.rate}x · 音调 {preset.pitch}
                      {preset.emotion ? ` · ${preset.emotion}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => applyVoicePreset(preset.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                      style={
                        isCurrent
                          ? { backgroundColor: 'var(--accent)', color: '#fff' }
                          : { backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }
                      }
                    >
                      {isCurrent && <Check className="w-3 h-3" />}
                      <span>{isCurrent ? '已启用' : '全局启用'}</span>
                    </button>
                    {!preset.builtIn && (
                      <button
                        type="button"
                        onClick={() => deleteVoicePreset(preset.id)}
                        aria-label="删除预设"
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Per-Book Voice Binding */}
        <section
          className="lg:col-span-6 rounded-3xl border p-5 space-y-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div>
            <h3 className="font-semibold text-base flex items-center gap-2">
              <BookMarked className="w-4 h-4 text-[var(--accent)]" />
              <span>按书籍绑定专属音色</span>
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              为不同题材书籍指定独立音色与语速，打开该书时自动切换。
            </p>
          </div>
          <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
            {books.map((book) => (
              <div
                key={book.id}
                className="p-3 rounded-2xl border flex items-center justify-between gap-3"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="min-w-0">
                  <div className="font-medium text-xs sm:text-sm truncate">{book.title}</div>
                  <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                    {book.author} · {book.chapters.length} 章
                  </div>
                </div>
                <select
                  value={book.boundVoicePresetId ?? ''}
                  onChange={(e) => bindVoicePresetToBook(book.id, e.target.value || undefined)}
                  aria-label={`为《${book.title}》绑定音色`}
                  className="px-2.5 py-1.5 rounded-xl border text-xs outline-none max-w-[165px]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="">跟随全局默认</option>
                  {voicePresets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Pronunciation & Polyphone Correction Dictionary */}
      <PronunciationManagerPanel />
    </div>
  );
};
