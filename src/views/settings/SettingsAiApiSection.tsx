import type React from 'react';
import { useRef, useState } from 'react';
import { Check, Copy, Eye, EyeOff, FileAudio, Loader2, Sparkles } from 'lucide-react';
import { testCustomAiApi, transcribeAudioWithAi } from '../../ai/customAiApi';
import type { CoverAiStyle, PlayerSettings } from '../../types/book';

type CustomAiConfig = PlayerSettings['aiConfig'];

const COVER_MODEL_PRESETS = [
  { value: 'gpt-image-1', label: 'gpt-image-1（OpenAI）' },
  { value: 'dall-e-3', label: 'dall-e-3（OpenAI）' },
  { value: 'black-forest-labs/FLUX.1-schnell', label: 'FLUX.1-schnell（硅基流动 / 开源）' },
  { value: 'Kwai-Kolors/Kolors', label: 'Kolors 可图（硅基流动）' },
  { value: '__custom__', label: '自定义模型名称...' },
];

const COVER_STYLE_OPTIONS: { id: CoverAiStyle; label: string }[] = [
  { id: 'editorial', label: '现代出版书封（默认）' },
  { id: 'oil-painting', label: '经典复古油画' },
  { id: 'watercolor', label: '清雅水彩插画' },
  { id: 'minimalist', label: '极简几何排版' },
  { id: 'cyberpunk', label: '科幻霓虹光影' },
];

const STT_MODEL_PRESETS = [
  { value: 'whisper-1', label: 'whisper-1（OpenAI）' },
  { value: 'gpt-4o-mini-transcribe', label: 'gpt-4o-mini-transcribe（OpenAI）' },
  { value: 'FunAudioLLM/SenseVoiceSmall', label: 'SenseVoiceSmall（硅基流动 / 中文优选）' },
  { value: 'whisper-large-v3', label: 'whisper-large-v3（Groq / 自托管）' },
  { value: '__custom__', label: '自定义模型名称...' },
];

const STT_LANGUAGE_OPTIONS = [
  { value: 'auto', label: '自动检测语言' },
  { value: 'zh', label: '中文 (zh)' },
  { value: 'en', label: 'English (en)' },
  { value: 'ja', label: '日本語 (ja)' },
  { value: 'ko', label: '한국어 (ko)' },
  { value: 'es', label: 'Español (es)' },
  { value: 'fr', label: 'Français (fr)' },
  { value: 'de', label: 'Deutsch (de)' },
];

const inputClass =
  'w-full px-3 py-2 rounded-xl border text-xs sm:text-sm outline-none transition-colors focus:border-[var(--accent)]';

export interface SettingsAiApiSectionProps {
  aiConfig: CustomAiConfig;
  onUpdateAiConfig: (partial: Partial<CustomAiConfig>) => void;
  showToast: (message: string, tone?: 'success' | 'info' | 'warning' | 'error') => void;
  renderSectionTitle: (title: string, subtitle?: string) => React.ReactNode;
}

export const SettingsAiApiSection: React.FC<SettingsAiApiSectionProps> = ({
  aiConfig,
  onUpdateAiConfig,
  showToast,
  renderSectionTitle,
}) => {
  const [showApiKey, setShowApiKey] = useState(false);
  const [isTestingApi, setIsTestingApi] = useState(false);
  const [apiTestStatus, setApiTestStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcriptPreview, setTranscriptPreview] = useState('');
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const sttFileInputRef = useRef<HTMLInputElement | null>(null);

  const coverModelVal = aiConfig.coverModel || 'gpt-image-1';
  const isCustomCoverModel = !COVER_MODEL_PRESETS.some(
    (p) => p.value !== '__custom__' && p.value === coverModelVal
  );
  const sttModelVal = aiConfig.sttModel || 'whisper-1';
  const isCustomSttModel = !STT_MODEL_PRESETS.some(
    (p) => p.value !== '__custom__' && p.value === sttModelVal
  );

  const handleTestApi = async () => {
    setIsTestingApi(true);
    setApiTestStatus(null);
    try {
      const res = await testCustomAiApi(aiConfig);
      setApiTestStatus({ ok: res.ok, message: res.message });
      showToast(res.message, res.ok ? 'success' : 'error');
    } finally {
      setIsTestingApi(false);
    }
  };

  const handleQuickTranscribeFile = async (file: File) => {
    setIsTranscribing(true);
    setTranscriptPreview('');
    try {
      const text = await transcribeAudioWithAi(aiConfig, file, file.name);
      setTranscriptPreview(text || '（识别完成，返回文本为空）');
      showToast(`已完成《${file.name}》语音转文字`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '语音转文字失败', 'error');
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleCopyTranscript = async () => {
    if (!transcriptPreview) return;
    try {
      await navigator.clipboard.writeText(transcriptPreview);
      setCopiedTranscript(true);
      showToast('已复制转写文本', 'success');
      window.setTimeout(() => setCopiedTranscript(false), 1800);
    } catch {
      showToast('复制失败，请手动选中复制', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {renderSectionTitle(
        '自定义 AI API',
        '兼容 OpenAI / 硅基流动 / Groq / 本地网关，用于 AI 更新书籍封面与音频语音转文字。'
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <label className="space-y-1.5 block">
          <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            API Base URL
          </span>
          <input
            type="url"
            value={aiConfig.baseUrl}
            onChange={(e) => onUpdateAiConfig({ baseUrl: e.target.value })}
            placeholder="https://api.openai.com/v1"
            className={inputClass}
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </label>

        <label className="space-y-1.5 block">
          <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            API Key（Bearer Token）
          </span>
          <div className="relative">
            <input
              type={showApiKey ? 'text' : 'password'}
              value={aiConfig.apiKey}
              onChange={(e) => onUpdateAiConfig({ apiKey: e.target.value })}
              placeholder="sk-..."
              className={`${inputClass} pr-9`}
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="button"
              onClick={() => setShowApiKey((v) => !v)}
              aria-label={showApiKey ? '隐藏密钥' : '显示密钥'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={isTestingApi}
          onClick={() => void handleTestApi()}
          className="echo-btn-secondary !h-8 !text-xs disabled:opacity-60"
        >
          {isTestingApi ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
          )}
          <span>测试 API 连通性</span>
        </button>
        {apiTestStatus && (
          <span
            className="text-xs font-medium"
            style={{ color: apiTestStatus.ok ? 'var(--success)' : 'var(--danger)' }}
          >
            {apiTestStatus.message}
          </span>
        )}
      </div>

      {/* Cover Generation */}
      <div
        className="rounded-xl border p-4 space-y-3"
        style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="text-xs font-semibold">1. AI 封面更新（/images/generations）</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="block">
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                图像生成模型
              </span>
              <select
                aria-label="封面生成模型"
                value={isCustomCoverModel ? '__custom__' : coverModelVal}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdateAiConfig({ coverModel: val === '__custom__' ? '' : val });
                }}
                className="w-full px-3 py-2 mt-1 rounded-xl border text-xs font-medium outline-none cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                {COVER_MODEL_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            {isCustomCoverModel && (
              <input
                type="text"
                value={aiConfig.coverModel ?? ''}
                onChange={(e) => onUpdateAiConfig({ coverModel: e.target.value })}
                placeholder="输入自定义生图模型 ID..."
                className={inputClass}
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            )}
          </div>

          <label className="block space-y-1.5">
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              默认封面艺术风格
            </span>
            <select
              aria-label="封面艺术风格"
              value={aiConfig.coverStyle ?? 'editorial'}
              onChange={(e) => onUpdateAiConfig({ coverStyle: e.target.value as CoverAiStyle })}
              className="w-full px-3 py-2 mt-1 rounded-xl border text-xs font-medium outline-none cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {COVER_STYLE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Speech-to-Text */}
      <div
        className="rounded-xl border p-4 space-y-3"
        style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold">
            2. AI 语音转文字（/audio/transcriptions）
          </div>
          <div>
            <input
              ref={sttFileInputRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleQuickTranscribeFile(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={isTranscribing}
              onClick={() => sttFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              {isTranscribing ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <FileAudio className="w-3 h-3" />
              )}
              <span>{isTranscribing ? '正在识别转写...' : '选择音频立即转文字'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="block">
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                语音识别模型
              </span>
              <select
                aria-label="语音转文字模型"
                value={isCustomSttModel ? '__custom__' : sttModelVal}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdateAiConfig({ sttModel: val === '__custom__' ? '' : val });
                }}
                className="w-full px-3 py-2 mt-1 rounded-xl border text-xs font-medium outline-none cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                {STT_MODEL_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            {isCustomSttModel && (
              <input
                type="text"
                value={aiConfig.sttModel ?? ''}
                onChange={(e) => onUpdateAiConfig({ sttModel: e.target.value })}
                placeholder="输入自定义语音转文字模型 ID..."
                className={inputClass}
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            )}
          </div>

          <label className="block space-y-1.5">
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              默认识别语言
            </span>
            <select
              aria-label="语音转文字语言"
              value={aiConfig.sttLanguage ?? 'auto'}
              onChange={(e) => onUpdateAiConfig({ sttLanguage: e.target.value })}
              className="w-full px-3 py-2 mt-1 rounded-xl border text-xs font-medium outline-none cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {STT_LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {transcriptPreview && (
          <div
            className="rounded-xl border p-3 space-y-2"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between">
              <span
                className="text-[11px] font-semibold"
                style={{ color: 'var(--accent-text)' }}
              >
                转写结果
              </span>
              <button
                type="button"
                onClick={() => void handleCopyTranscript()}
                className="inline-flex items-center gap-1 text-[11px] cursor-pointer hover:underline"
                style={{ color: 'var(--text-secondary)' }}
              >
                {copiedTranscript ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedTranscript ? '已复制' : '复制全文'}</span>
              </button>
            </div>
            <p className="text-xs leading-relaxed whitespace-pre-wrap max-h-40 overflow-y-auto">
              {transcriptPreview}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
