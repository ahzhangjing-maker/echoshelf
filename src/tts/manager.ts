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
import { resolveNeuralEngineChain, type NeuralEngineId } from './engineRouting';

export interface AuditionResult {
  usedEngineId: TTSEngineId;
  fellBack: boolean;
  fallbackReason?: string;
}

export interface SynthesizeAudioResult {
  blob: Blob;
  usedEngineId: TTSEngineId;
  usedFallback: boolean;
  attempts: number;
  fallbackReason?: string;
}

function createAbortError(): Error {
  return new DOMException('已取消合成任务', 'AbortError');
}

/** Sleep that rejects immediately when the AbortSignal fires (no waiting out the backoff). */
export function waitWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      cleanup();
      reject(createAbortError());
    };
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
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
  Object.values(ALL_TTS_ADAPTERS).forEach((a) => {
    a.stopAudition();
  });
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

function resolvePreferredSynthesisEngine(
  config: TTSEngineConfig,
  isDesktop: boolean
): NeuralEngineId | null {
  const hasCompat = config.compatBaseUrl.trim().length > 0;
  if (config.primaryEngine === 'desktop-neural') {
    if (isDesktop) return 'desktop-neural';
    return hasCompat ? 'openai-compat' : null;
  }
  if (config.primaryEngine === 'openai-compat') {
    if (hasCompat) return 'openai-compat';
    return isDesktop ? 'desktop-neural' : null;
  }
  if (hasCompat) return 'openai-compat';
  return isDesktop ? 'desktop-neural' : null;
}

/** Ordered synthesis engines for the current environment (primary -> fallback -> rest). */
export function resolveSynthesisEngineChain(
  config: TTSEngineConfig,
  isDesktop: boolean = isTauriDesktop()
): NeuralEngineId[] {
  return resolveNeuralEngineChain(resolvePreferredSynthesisEngine(config, isDesktop), config, isDesktop);
}

/**
 * Synthesize real audio blob with exponential backoff retry and automatic cross-engine
 * fallback (primary -> fallbackEngine -> other usable engine). The backoff wait aborts
 * immediately when `signal` fires.
 */
export async function synthesizeAudioWithRetry(
  text: string,
  params: TTSSynthesizeParams,
  config: TTSEngineConfig,
  signal?: AbortSignal
): Promise<SynthesizeAudioResult> {
  const chain = resolveSynthesisEngineChain(config);
  if (chain.length === 0) {
    throw new Error('当前所选引擎不支持音频文件导出，请配置本地兼容语音服务或使用桌面端内置神经语音');
  }

  const maxRetries = Math.max(0, Math.min(3, config.maxRetries ?? 2));
  let lastError: unknown;
  let primaryFailure: string | undefined;
  let attempts = 0;

  for (let ci = 0; ci < chain.length; ci++) {
    const engineId = chain[ci];
    const adapter = getTtsAdapter(engineId);
    if (!adapter.synthesizeAudio) continue;
    const usedFallback = ci > 0;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (signal?.aborted) throw createAbortError();
      attempts += 1;
      try {
        const blob = await adapter.synthesizeAudio(text, params, config, signal);
        return {
          blob,
          usedEngineId: engineId,
          usedFallback,
          attempts,
          fallbackReason: usedFallback ? primaryFailure : undefined,
        };
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        if (signal?.aborted) throw createAbortError();
        lastError = err;
        if (!primaryFailure) {
          primaryFailure = err instanceof Error ? err.message : '合成失败';
        }
        if (attempt < maxRetries) {
          await waitWithAbort((attempt + 1) * 900, signal);
        }
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('批量合成音频失败');
}
