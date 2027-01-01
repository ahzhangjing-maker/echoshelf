import { Bot, Eye, EyeOff, Loader2, Wifi } from 'lucide-react';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { LLM_ENDPOINT_PRESETS, testLlmConnection } from '../../ai/llmClient';
import type { I18nKey } from '../../i18n';
import type { AICompanionConfig, ToastLevel } from '../../types/book';

interface CompanionModelConfigDrawerProps {
  aiConfig: AICompanionConfig;
  onUpdateAiConfig: (partial: Partial<AICompanionConfig>) => void;
  showToast: (message: string, level?: ToastLevel) => void;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
}

export const CompanionModelConfigDrawer: React.FC<CompanionModelConfigDrawerProps> = ({
  aiConfig,
  onUpdateAiConfig,
  showToast,
  t,
}) => {
  const [showApiKey, setShowApiKey] = useState(false);
  const [isTestingLlm, setIsTestingLlm] = useState(false);
  const [llmStatusMsg, setLlmStatusMsg] = useState<string | null>(null);
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleTestLlm = async () => {
    if (isTestingLlm) return;
    setIsTestingLlm(true);
    try {
      const res = await testLlmConnection(aiConfig);
      if (!mountedRef.current) return;
      setLlmStatusMsg(res.message);
      if (res.models.length > 0) setDiscoveredModels(res.models);
      showToast(res.message, res.ok ? 'success' : 'error');
    } finally {
      if (mountedRef.current) setIsTestingLlm(false);
    }
  };

  return (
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
        <div
          className="inline-flex p-0.5 rounded-xl border text-xs"
          style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
        >
          <button
            type="button"
            aria-pressed={aiConfig.provider === 'offline-extractive'}
            onClick={() => onUpdateAiConfig({ provider: 'offline-extractive' })}
            className="px-3 py-1 rounded-lg font-medium cursor-pointer"
            style={
              aiConfig.provider === 'offline-extractive'
                ? { backgroundColor: 'var(--accent)', color: '#fff' }
                : { color: 'var(--text-secondary)' }
            }
          >
            {t('companion.modeOfflineBtn')}
          </button>
          <button
            type="button"
            aria-pressed={aiConfig.provider === 'openai-compat'}
            onClick={() => onUpdateAiConfig({ provider: 'openai-compat' })}
            className="px-3 py-1 rounded-lg font-medium cursor-pointer"
            style={
              aiConfig.provider === 'openai-compat'
                ? { backgroundColor: 'var(--accent)', color: '#fff' }
                : { color: 'var(--text-secondary)' }
            }
          >
            {t('companion.modeLlmBtn')}
          </button>
        </div>
      </div>

      {aiConfig.provider === 'openai-compat' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {LLM_ENDPOINT_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onUpdateAiConfig({ baseUrl: p.baseUrl, model: p.model })}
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
                value={aiConfig.baseUrl}
                onChange={(e) => onUpdateAiConfig({ baseUrl: e.target.value })}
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
                value={aiConfig.model}
                onChange={(e) => onUpdateAiConfig({ model: e.target.value })}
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
                  value={aiConfig.apiKey}
                  onChange={(e) => onUpdateAiConfig({ apiKey: e.target.value })}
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
                  {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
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
              {isTestingLlm ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wifi className="w-3.5 h-3.5" />
              )}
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
  );
};
