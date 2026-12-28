import type React from 'react';
import { AudioWaveform, Loader2, Radar, RefreshCw, Wand2 } from 'lucide-react';

interface VoiceWorkshopHeaderProps {
  isEn: boolean;
  isProbingLocal: boolean;
  isCheckingHealth: boolean;
  onAutoPickNaturalVoice: () => void;
  onAutoProbeLocalServices: () => void;
  onRefreshHealthAndVoices: () => void;
}

/** Title, description and the three primary actions of the Voice Workshop page. */
export const VoiceWorkshopHeader: React.FC<VoiceWorkshopHeaderProps> = ({
  isEn,
  isProbingLocal,
  isCheckingHealth,
  onAutoPickNaturalVoice,
  onAutoProbeLocalServices,
  onRefreshHealthAndVoices,
}) => (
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
      onClick={onAutoPickNaturalVoice}
      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer"
      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
    >
      <Wand2 className="w-4 h-4" />
      <span>{isEn ? 'Auto-Pick Best Voice' : '一键优选自然人声'}</span>
    </button>
    <button
      type="button"
      disabled={isProbingLocal}
      onClick={() => void onAutoProbeLocalServices()}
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
      onClick={() => void onRefreshHealthAndVoices()}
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
);
