import type { TTSEngineConfig, TTSEngineId } from '../types/book';

export type NeuralEngineId = 'desktop-neural' | 'openai-compat';

/**
 * Pick the next neural TTS engine to try after `currentEngine` failed.
 * Honors the user's configured `fallbackEngine`, then the remaining usable engine.
 */
export function resolveNeuralFallbackEngine(
  currentEngine: NeuralEngineId,
  config: TTSEngineConfig | undefined,
  isDesktop: boolean,
  tried?: ReadonlySet<TTSEngineId>
): NeuralEngineId | null {
  if (!config) return null;
  const candidates: TTSEngineId[] = [];
  if (config.fallbackEngine) candidates.push(config.fallbackEngine);
  candidates.push(currentEngine === 'desktop-neural' ? 'openai-compat' : 'desktop-neural');
  for (const id of candidates) {
    if (id === currentEngine || tried?.has(id)) continue;
    if (id === 'desktop-neural' && isDesktop) return id;
    if (id === 'openai-compat' && config.compatBaseUrl.trim()) return id;
  }
  return null;
}

/**
 * Ordered list of engines capable of exporting audio (MP3) for the current environment.
 * `preferred` is the primary engine chosen for synthesis.
 */
export function resolveNeuralEngineChain(
  preferred: NeuralEngineId | null,
  config: TTSEngineConfig,
  isDesktop: boolean
): NeuralEngineId[] {
  const hasCompat = config.compatBaseUrl.trim().length > 0;
  const usable = (id: NeuralEngineId): boolean =>
    id === 'desktop-neural' ? isDesktop : hasCompat;
  const chain: NeuralEngineId[] = [];
  const push = (id: NeuralEngineId | undefined) => {
    if (!id || chain.includes(id) || !usable(id)) return;
    chain.push(id);
  };
  push(preferred ?? undefined);
  if (preferred === 'desktop-neural') push('openai-compat');
  if (preferred === 'openai-compat') push('desktop-neural');
  const fb = config.fallbackEngine;
  if (fb === 'desktop-neural' || fb === 'openai-compat') push(fb);
  push('desktop-neural');
  push('openai-compat');
  return chain;
}
