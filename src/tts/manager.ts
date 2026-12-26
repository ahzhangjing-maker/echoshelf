import type { TTSEngineConfig, TTSEngineId } from '../types/book';
import { isTauriDesktop } from '../utils/nativeFetch';
import {
  ALL_TTS_ADAPTERS,
  type TTSAuditionParams,
  type TTSEngineAdapter,
  type TTSEngineHealth,
  type TTSSynthesizeParams,
  type UnifiedVoice,
} from './adapters';

export interface AuditionResult {
  usedEngineId: TTSEngineId;
  fellBack: boolean;
  fallbackReason?: string;
}

export function getTtsAdapter(engineId: TTSEngineId): TTSEngineAdapter {
  return ALL_TTS_ADAPTERS[engineId] ?? ALL_TTS_ADAPTERS['browser-web-speech'];
}

export async function checkAllTtsEnginesHealth(
  config: TTSEngineConfig
): Promise<TTSEngineHealth[]> {
  const adapters = Object.values(ALL_TTS_ADAPTERS);
  return Promise.all(adapters.map((a) => a.checkHealth(config)));
}

export async function listAllUnifiedVoices(
  config: TTSEngineConfig
): Promise<UnifiedVoice[]> {
  const results = await Promise.all(
    Object.values(ALL_TTS_ADAPTERS).map((a) => a.listVoices(config).catch(() => []))
  );
  return results.flat();
}

export function stopAllTtsAuditions(): void {
  Object.values(ALL_TTS_ADAPTERS).forEach((a) => a.stopAudition());
}

/**
 * Audition text with automatic retry on primary engine and automatic fallback to fallbackEngine.
 */
export async function auditionWithFallback(
  text: string,
  engineId: TTSEngineId,
  params: TTSAuditionParams,
  config: TTSEngineConfig
): Promise<AuditionResult> {
  const primary = getTtsAdapter(engineId);
  const retries = Math.max(0, Math.min(3, config.maxRetries ?? 1));
  let lastErr: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      await primary.audition(text, params, config);
      return { usedEngineId: primary.id, fellBack: false };
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, (attempt + 1) * 350));
      }
    }
  }

  const fallbackId = config.fallbackEngine;
  if (fallbackId && fallbackId !== primary.id) {
    const fallback = getTtsAdapter(fallbackId);
    await fallback.audition(text, { ...params, voiceId: undefined }, config);
    return {
      usedEngineId: fallback.id,
      fellBack: true,
      fallbackReason: lastErr instanceof Error ? lastErr.message : '主引擎不可用',
    };
  }

  throw lastErr instanceof Error ? lastErr : new Error('语音试听失败');
}

/**
 * Synthesize real audio blob with exponential backoff retry (used by Audiobook Production Studio).
 */
export async function synthesizeAudioWithRetry(
  text: string,
  params: TTSSynthesizeParams,
  config: TTSEngineConfig,
  signal?: AbortSignal
): Promise<Blob> {
  const preferredId: TTSEngineId =
    config.primaryEngine === 'desktop-neural' && isTauriDesktop()
      ? 'desktop-neural'
      : config.compatBaseUrl.trim()
        ? 'openai-compat'
        : isTauriDesktop()
          ? 'desktop-neural'
          : 'openai-compat';
  const adapter = getTtsAdapter(preferredId);
  if (!adapter.synthesizeAudio) {
    throw new Error('当前所选引擎不支持音频文件导出');
  }

  const maxRetries = Math.max(0, Math.min(3, config.maxRetries ?? 2));
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new DOMException('已取消合成任务', 'AbortError');
    }
    try {
      return await adapter.synthesizeAudio(text, params, config, signal);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      lastError = err;
      if (attempt < maxRetries) {
        const delay = (attempt + 1) * 900;
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('批量合成音频失败');
}
