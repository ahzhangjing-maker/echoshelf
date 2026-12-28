import type React from 'react';
import { translate } from '../../i18n/index';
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
<section
  className="relative overflow-hidden rounded-3xl border p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
  style={{
    backgroundColor: 'var(--bg-surface)',
    borderColor: 'var(--border-subtle)',
    boxShadow: 'var(--shadow-card)',
  }}
>
  <div
    aria-hidden="true"
    className="absolute inset-x-0 top-0 h-[3px]"
    style={{
      background: 'linear-gradient(90deg, var(--brand-indigo-i2, var(--accent)), var(--brand-coral, #FF622E))',
    }}
  />
  <div className="flex items-start gap-3.5 min-w-0">
    <div
      className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
    >
      <AudioWaveform className="w-5 h-5" />
    </div>
    <div className="min-w-0">
      <h2 className="font-serif-editorial text-xl sm:text-2xl font-bold leading-tight">
        {translate(isEn ? 'en' : 'zh', 'voiceHdr.aiVoiceWorkshop')}
      </h2>
      <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
        {translate(isEn ? 'en' : 'zh', 'voiceHdr.unifiedOrchestrationForDesktopBuilt')}
      </p>
    </div>
  </div>
  <div className="flex flex-wrap items-center gap-2 shrink-0">
    <button
      type="button"
      onClick={onAutoPickNaturalVoice}
      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer transition-opacity hover:opacity-90"
      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
    >
      <Wand2 className="w-4 h-4" />
      <span>{translate(isEn ? 'en' : 'zh', 'voiceHdr.autoPickBestVoice')}</span>
    </button>
    <button
      type="button"
      disabled={isProbingLocal}
      onClick={() => void onAutoProbeLocalServices()}
      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors disabled:opacity-60"
      style={{
        backgroundColor: 'var(--bg-app)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {isProbingLocal ? (
        <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
      ) : (
        <Radar className="w-4 h-4 text-[var(--accent)]" />
      )}
      <span>{translate(isEn ? 'en' : 'zh', 'voiceHdr.scanLocalAiServices')}</span>
    </button>
    <button
      type="button"
      disabled={isCheckingHealth}
      onClick={() => void onRefreshHealthAndVoices()}
      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
      style={{
        backgroundColor: 'var(--bg-app)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <RefreshCw className={`w-4 h-4 ${isCheckingHealth ? 'animate-spin' : ''}`} />
      <span>{translate(isEn ? 'en' : 'zh', 'voiceHdr.checkHealth')}</span>
    </button>
  </div>
</section>
);
