import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Copy,
  Loader2,
  Play,
  Plus,
  Radar,
  Search,
  Server,
  ShieldAlert,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import type { I18nKey } from '../i18n';
import { VoiceWorkshopHeader } from './voice/VoiceWorkshopHeader';
import type { TTSEngineId, VoicePreset } from '../types/book';

const PronunciationManagerPanel = lazy(() =>
  import('../components/PronunciationManagerPanel').then((m) => ({
    default: m.PronunciationManagerPanel,
  }))
);
const VoicePresetBindingPanel = lazy(() =>
  import('./voice/VoicePresetBindingPanel').then((m) => ({
    default: m.VoicePresetBindingPanel,
  }))
);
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
  labelKey: I18nKey;
  baseUrl: string;
  model: string;
  defaultVoice?: string;
  latencyMs: number;
}

const LOCAL_PROBE_TARGETS: {
  id: string;
  kind: 'tts' | 'llm';
  labelKey: I18nKey;
  probeUrl: string;
  baseUrl: string;
  model: string;
  defaultVoice?: string;
}[] = [
  {
    id: 'kokoro',
    kind: 'tts',
    labelKey: 'voice.probeKokoro',
    probeUrl: 'http://127.0.0.1:8880/v1/models',
    baseUrl: 'http://127.0.0.1:8880/v1',
    model: 'kokoro',
    defaultVoice: 'zf_xiaobei',
  },
  {
    id: 'piper',
    kind: 'tts',
    labelKey: 'voice.probePiper',
    probeUrl: 'http://127.0.0.1:8000/v1/models',
    baseUrl: 'http://127.0.0.1:8000/v1',
    model: 'tts-1',
    defaultVoice: 'alloy',
  },
  {
    id: 'edge-tts',
    kind: 'tts',
    labelKey: 'voice.probeEdgeTts',
    probeUrl: 'http://127.0.0.1:5050/v1/models',
    baseUrl: 'http://127.0.0.1:5050/v1',
    model: 'tts-1',
    defaultVoice: 'zh-CN-XiaoxiaoNeural',
  },
  {
    id: 'ollama',
    kind: 'llm',
    labelKey: 'voice.probeOllama',
    probeUrl: 'http://127.0.0.1:11434/api/tags',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'qwen2.5:7b',
  },
  {
    id: 'lmstudio',
    kind: 'llm',
    labelKey: 'voice.probeLmStudio',
    probeUrl: 'http://127.0.0.1:1234/v1/models',
    baseUrl: 'http://127.0.0.1:1234/v1',
    model: 'local-model',
  },
];

const EMOTION_CHIP_KEYS: I18nKey[] = [
  'voice.emotionWarm',
  'voice.emotionSleep',
  'voice.emotionSuspense',
  'voice.emotionLively',
];

const VoiceCatalogRow = React.memo<{
  voice: UnifiedVoice;
  isSelected: boolean;
  onSelect: (voice: UnifiedVoice) => void;
  onAudition: (voice: UnifiedVoice) => void;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
}>(({ voice: v, isSelected, onSelect, onAudition, t }) => (
  <div
    onClick={() => onSelect(v)}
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
        {v.isLocal && <span style={{ color: 'var(--success)' }}>{t('voice.badgeLocal')}</span>}
        {v.supportsAudioExport && (
          <span style={{ color: 'var(--accent-text)' }}>{t('voice.badgeExportMp3')}</span>
        )}
      </div>
    </div>
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onAudition(v);
      }}
      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium shrink-0 cursor-pointer"
      style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--accent-text)' }}
    >
      <Play className="w-3 h-3 fill-current" />
      <span>{t('voice.auditionBtn')}</span>
    </button>
  </div>
));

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
    t,
    showToast,
  } = useEchoShelf();
  const isEn = resolvedLocale === 'en';
  const defaultLang = resolvedLocale === 'en' ? 'en-US' : 'zh-CN';
  const preferredVoiceLang = resolvedLocale === 'en' ? 'en' : 'zh';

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
  const [auditionText, setAuditionText] = useState(() => t('voice.defaultAuditionText'));
  const [draftRate, setDraftRate] = useState(settings.ttsRate);
  const [draftPitch, setDraftPitch] = useState(settings.ttsPitch);
  const [draftVolume, setDraftVolume] = useState(settings.volume);
  const [draftEmotion, setDraftEmotion] = useState(() => t('voice.emotionWarm'));
  const [presetName, setPresetName] = useState('');
  const [isAuditioning, setIsAuditioning] = useState(false);
  const [auditionNote, setAuditionNote] = useState<string | null>(null);

  const refreshSeqRef = useRef(0);

  const runHealthAndVoicesRefresh = useCallback(async () => {
    const seq = ++refreshSeqRef.current;
    setIsCheckingHealth(true);
    try {
      const [h, v] = await Promise.all([
        checkAllTtsEnginesHealth(settings.ttsConfig),
        listAllUnifiedVoices(settings.ttsConfig),
      ]);
      if (seq !== refreshSeqRef.current) return;
      setHealthList(h);
      setVoices(v);
    } finally {
      if (seq === refreshSeqRef.current) {
        setIsCheckingHealth(false);
      }
    }
  }, [settings.ttsConfig]);

  useEffect(() => {
    void runHealthAndVoicesRefresh();
    return () => stopAllTtsAuditions();
  }, [runHealthAndVoicesRefresh]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    voices.forEach((v) => {
      set.add(v.category);
    });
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
    const sample = auditionText.trim() || t('voice.defaultAuditionText');
    setIsAuditioning(true);
    setAuditionNote(null);
    try {
      const res = await auditionWithFallback(
        sample,
        engineId,
        {
          voiceId: targetVoice?.id || undefined,
          lang: targetVoice?.lang || defaultLang,
          rate: draftRate,
          pitch: draftPitch,
          volume: draftVolume,
          emotion: targetVoice?.supportsEmotion ? draftEmotion : undefined,
        },
        settings.ttsConfig
      );
      if (res.fellBack) {
        const reason = res.fallbackReason || t('voice.auditionFallbackReason');
        const msg = t('voice.auditionFallbackToast', { reason });
        setAuditionNote(msg);
        showToast(msg, 'warning');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('voice.auditionFailed');
      setAuditionNote(msg);
      showToast(msg, 'error');
    } finally {
      setIsAuditioning(false);
    }
  };

  const handleAuditionRef = useRef(handleAudition);
  handleAuditionRef.current = handleAudition;

  const handleAuditionVoice = useCallback((v: UnifiedVoice) => {
    setSelectedVoice(v);
    void handleAuditionRef.current(v);
  }, []);

  const handleStopAudition = () => {
    stopAllTtsAuditions();
    setIsAuditioning(false);
  };

  const handleSavePreset = (e: React.FormEvent) => {
    e.preventDefault();
    const fallbackName = selectedVoice?.name.slice(0, 14) || t('voice.customPresetFallback');
    const name = presetName.trim() || `${fallbackName} · ${draftRate}x`;
    const newPreset: VoicePreset = {
      id: generateId('vp'),
      name,
      engineId: selectedVoice?.engineId ?? settings.ttsConfig.primaryEngine,
      voiceId: selectedVoice?.id ?? settings.ttsVoiceURI,
      lang: selectedVoice?.lang || defaultLang,
      rate: draftRate,
      pitch: draftPitch,
      volume: draftVolume,
      emotion: draftEmotion.trim() || undefined,
      tags: [
        selectedVoice?.engineId === 'openai-compat'
          ? t('voice.tagNeural')
          : t('voice.tagSystem'),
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
    const best = pickBestNaturalSystemVoice(availableVoices, preferredVoiceLang);
    if (!best) {
      showToast(t('voice.noSystemVoicesToast'), 'warning');
      return;
    }
    updateSettings({ ttsVoiceURI: best.voiceURI });
    const match = voices.find((v) => v.id === best.voiceURI);
    if (match) setSelectedVoice(match);
    showToast(t('voice.pickedNaturalVoiceToast', { name: best.name }), 'success');
  };

  const handleAutoProbeLocalServices = async () => {
    if (isProbingLocal) return;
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
              labelKey: target.labelKey,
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
        showToast(t('voice.probeFoundToast', { count: found.length }), 'success');
      } else {
        showToast(t('voice.probeNoneToast'), 'info');
      }
    } finally {
      setIsProbingLocal(false);
    }
  };

  const handleApplyDiscoveredService = (svc: DiscoveredLocalService) => {
    const label = t(svc.labelKey);
    if (svc.kind === 'tts') {
      updateTtsConfig({
        primaryEngine: 'openai-compat',
        compatBaseUrl: svc.baseUrl,
        compatModel: svc.model,
        compatDefaultVoice: svc.defaultVoice || settings.ttsConfig.compatDefaultVoice,
      });
      showToast(t('voice.appliedLocalTtsToast', { label }), 'success');
    } else {
      updateSettings({
        aiConfig: {
          ...settings.aiConfig,
          provider: 'openai-compat',
          baseUrl: svc.baseUrl,
          model: svc.model,
        },
      });
      showToast(t('voice.appliedLocalLlmToast', { label, model: svc.model }), 'success');
    }
  };

  return (
    <div className="echo-page max-w-6xl">
      {/* Header */}
      <VoiceWorkshopHeader
        isEn={isEn}
        isProbingLocal={isProbingLocal}
        isCheckingHealth={isCheckingHealth}
        onAutoPickNaturalVoice={() => void handleAutoPickNaturalVoice()}
        onAutoProbeLocalServices={() => void handleAutoProbeLocalServices()}
        onRefreshHealthAndVoices={() => void runHealthAndVoicesRefresh()}
      />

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
              <Radar className="w-4 h-4 text-[var(--accent-text)]" />
              <span>
                {discoveredServices.length > 0
                  ? t('voice.discoveredFoundTitle', { count: discoveredServices.length })
                  : t('voice.discoveredNoneTitle')}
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
                    <div className="text-xs font-semibold truncate">{t(svc.labelKey)}</div>
                    <div
                      className="text-[11px] font-mono truncate mt-0.5"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {svc.baseUrl} · {svc.model} · {svc.latencyMs}ms
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleApplyDiscoveredService(svc)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white shrink-0 cursor-pointer"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    {t('voice.connectOneClick')}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {t('voice.discoveredHint')}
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
              style={{ color: 'var(--accent-text)' }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('voice.desktopBadge')}</span>
            </div>
            <h3 className="font-serif-editorial text-base sm:text-lg font-bold">
              {t('voice.desktopTitle')}
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {t('voice.desktopDesc')}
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
              showToast(t('voice.desktopEnabledToast'), 'success');
            }}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white shrink-0 cursor-pointer shadow-sm hover:opacity-95"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {settings.ttsConfig.primaryEngine === 'desktop-neural'
                ? t('voice.desktopBtnActive')
                : t('voice.desktopBtnEnable')}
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
          const statusLabel =
            h.status === 'ready'
              ? h.latencyMs
                ? t('voice.statusReadyLatency', { ms: h.latencyMs })
                : t('voice.statusReady')
              : h.status === 'degraded'
                ? t('voice.statusDegraded')
                : t('voice.statusOffline');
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
                    {statusLabel}
                  </span>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {h.message}
                </p>
              </div>

              <div
                className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-[11px]"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex flex-wrap gap-1.5">
                  <span
                    className="px-2 py-0.5 rounded-md"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {t('voice.voiceCountBadge', { count: h.voiceCount })}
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
                    {h.supportsAudioExport
                      ? t('voice.exportableBadge')
                      : t('voice.realtimeOnlyBadge')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    updateTtsConfig({ primaryEngine: h.engineId });
                    showToast(t('voice.primarySetToast', { name: h.name }), 'success');
                  }}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer"
                  style={
                    isPrimary
                      ? { backgroundColor: 'var(--accent)', color: '#fff' }
                      : { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }
                  }
                >
                  {isPrimary ? t('voice.primaryActiveBtn') : t('voice.setPrimaryBtn')}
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
              <Server className="w-4 h-4 text-[var(--accent-text)]" />
              <span>{t('voice.compatTitle')}</span>
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {t('voice.compatSubtitle')}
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
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--accent-text)',
                    }}
                  >
                    {preset.badge}
                  </span>
                  <p
                    className="text-[11px] mt-1.5 leading-relaxed"
                    style={{ color: 'var(--text-muted)' }}
                  >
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
                      showToast(t('voice.presetLoadedToast', { label: preset.label }), 'info');
                    }}
                    className="flex-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}
                  >
                    {t('voice.fillTemplateBtn')}
                  </button>
                  {preset.setupCommand.startsWith('docker') && (
                    <button
                      type="button"
                      onClick={() => {
                        void copyTextToClipboard(preset.setupCommand).then((copied) => {
                          showToast(
                            copied
                              ? t('voice.dockerCopiedToast')
                              : t('voice.dockerCopyFailedToast'),
                            copied ? 'success' : 'error'
                          );
                        });
                      }}
                      title={t('voice.dockerCopyTitle')}
                      aria-label={t('voice.dockerCopyTitle')}
                      className="p-1.5 rounded-lg cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-secondary)',
                      }}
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
            <label
              className="block text-xs font-medium mb-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('voice.compatBaseUrlLabel')}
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
            <label
              className="block text-xs font-medium mb-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('voice.compatModelLabel')}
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
            <label
              className="block text-xs font-medium mb-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('voice.compatDefaultVoiceLabel')}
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
            <label
              className="block text-xs font-medium mb-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('voice.compatApiKeyLabel')}
            </label>
            <input
              type="password"
              value={settings.ttsConfig.compatApiKey}
              onChange={(e) => updateTtsConfig({ compatApiKey: e.target.value })}
              placeholder={t('voice.compatApiKeyPlaceholder')}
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
        <div
          className="flex flex-wrap items-center gap-4 pt-2 border-t text-xs"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <span style={{ color: 'var(--text-secondary)' }}>
              {t('voice.fallbackEngineLabel')}
            </span>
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
              <option value="browser-web-speech">{t('voice.fallbackBrowser')}</option>
              <option value="desktop-neural">{t('voice.fallbackDesktop')}</option>
              <option value="android-native">{t('voice.fallbackAndroid')}</option>
              <option value="openai-compat">{t('voice.fallbackCompat')}</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <span style={{ color: 'var(--text-secondary)' }}>{t('voice.maxRetriesLabel')}</span>
            {[0, 1, 2, 3].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={settings.ttsConfig.maxRetries === n}
                onClick={() => updateTtsConfig({ maxRetries: n })}
                className="px-2.5 py-1 rounded-lg font-medium cursor-pointer"
                style={
                  settings.ttsConfig.maxRetries === n
                    ? { backgroundColor: 'var(--accent)', color: '#fff' }
                    : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                }
              >
                {t('voice.retryTimes', { count: n })}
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
            <h3 className="font-semibold text-base">
              {t('voice.catalogTitle', { count: filteredVoices.length })}
            </h3>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'all', labelKey: 'voice.filterAllEngines' },
                  { id: 'desktop-neural', labelKey: 'voice.filterDesktopNeural' },
                  { id: 'browser-web-speech', labelKey: 'voice.filterSystem' },
                  { id: 'openai-compat', labelKey: 'voice.filterCompat' },
                ] as const
              ).map((e) => (
                <button
                  key={e.id}
                  type="button"
                  aria-pressed={engineFilter === e.id}
                  onClick={() => setEngineFilter(e.id)}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer"
                  style={
                    engineFilter === e.id
                      ? { backgroundColor: 'var(--accent)', color: '#fff' }
                      : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                  }
                >
                  {t(e.labelKey)}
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
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && voiceQuery) {
                    e.stopPropagation();
                    setVoiceQuery('');
                  }
                }}
                placeholder={t('voice.searchPlaceholder')}
                aria-label={t('voice.searchAria')}
                className="bg-transparent text-xs outline-none w-full"
                style={{ color: 'var(--text-primary)' }}
              />
              {voiceQuery && (
                <button
                  type="button"
                  aria-label={t('voice.clearSearchAria')}
                  onClick={() => setVoiceQuery('')}
                  className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label={t('voice.categoryFilterAria')}
              className="px-3 py-1.5 rounded-xl border text-xs outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'all' ? t('voice.allCategories') : cat}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {filteredVoices.length === 0 ? (
              <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                {t('voice.catalogEmpty')}
              </div>
            ) : (
              filteredVoices.map((v) => (
                <VoiceCatalogRow
                  key={`${v.engineId}:${v.id}`}
                  voice={v}
                  isSelected={
                    selectedVoice?.id === v.id && selectedVoice?.engineId === v.engineId
                  }
                  onSelect={setSelectedVoice}
                  onAudition={handleAuditionVoice}
                  t={t}
                />
              ))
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
              <Volume2 className="w-4 h-4 text-[var(--accent-text)]" />
              <span>{t('voice.auditionTitle')}</span>
            </h3>
            {selectedVoice && (
              <span
                className="text-[11px] px-2 py-0.5 rounded-full truncate max-w-[150px]"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
              >
                {selectedVoice.name}
              </span>
            )}
          </div>

          <div>
            <label
              className="block text-xs font-medium mb-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('voice.auditionTextLabel')}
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
              <span className="w-20 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                {t('voice.rateLabel', { rate: draftRate.toFixed(2) })}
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
              <span className="w-20 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                {t('voice.pitchLabel', { pitch: draftPitch.toFixed(1) })}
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
              <span className="w-20 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                {t('voice.volumeLabel', { pct: Math.round(draftVolume * 100) })}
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
              <span style={{ color: 'var(--text-secondary)' }}>{t('voice.emotionLabel')}</span>
              <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {selectedVoice?.supportsEmotion
                  ? t('voice.emotionSupported')
                  : t('voice.emotionUnsupported')}
              </span>
            </div>
            <input
              type="text"
              value={draftEmotion}
              onChange={(e) => setDraftEmotion(e.target.value)}
              placeholder={t('voice.emotionPlaceholder')}
              className="w-full px-3 py-2 rounded-xl border text-xs outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <div className="flex flex-wrap gap-1">
              {EMOTION_CHIP_KEYS.map((chipKey) => {
                const chip = t(chipKey);
                return (
                  <button
                    key={chipKey}
                    type="button"
                    onClick={() => setDraftEmotion(chip)}
                    className="px-2 py-0.5 rounded-full text-[10px] cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {chip}
                  </button>
                );
              })}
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
              <ShieldAlert className="w-4 h-4 shrink-0 text-[var(--accent-text)] mt-0.5" />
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
              <span>{isAuditioning ? t('voice.auditioningBtn') : t('voice.auditionNowBtn')}</span>
            </button>
            {isAuditioning && (
              <button
                type="button"
                onClick={handleStopAudition}
                className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl text-xs font-medium border cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>{t('voice.stopBtn')}</span>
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
              placeholder={t('voice.presetNamePlaceholder')}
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
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('voice.savePresetBtn')}</span>
            </button>
          </form>
        </section>
      </div>

      {/* 4. Saved Voice Presets & Per-Book Voice Binding */}
      <Suspense fallback={null}>
        <VoicePresetBindingPanel
          voicePresets={voicePresets}
          settings={settings}
          books={books}
          applyVoicePreset={applyVoicePreset}
          deleteVoicePreset={deleteVoicePreset}
          bindVoicePresetToBook={bindVoicePresetToBook}
          t={t}
        />

        {/* Pronunciation & Polyphone Correction Dictionary */}
        <PronunciationManagerPanel />
      </Suspense>
    </div>
  );
};
