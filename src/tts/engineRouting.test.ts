import { describe, expect, it } from 'vitest';
import type { TTSEngineConfig } from '../types/book';
import { resolveNeuralEngineChain, resolveNeuralFallbackEngine } from './engineRouting';

function makeConfig(overrides: Partial<TTSEngineConfig> = {}): TTSEngineConfig {
  return {
    primaryEngine: 'openai-compat',
    fallbackEngine: 'browser-web-speech',
    desktopNeuralVoice: 'zh-CN-XiaoxiaoNeural',
    compatBaseUrl: 'http://localhost:8880/v1',
    compatApiKey: '',
    compatModel: 'kokoro',
    compatDefaultVoice: 'zf_xiaobei',
    maxRetries: 2,
    ...overrides,
  };
}

describe('TTS engine routing (P1-12 / P1-13)', () => {
  it('honors the configured fallbackEngine first', () => {
    const cfg = makeConfig({ fallbackEngine: 'desktop-neural' });
    expect(resolveNeuralFallbackEngine('openai-compat', cfg, true)).toBe('desktop-neural');
    // Desktop engine unavailable off-desktop -> no usable fallback among neural engines
    expect(resolveNeuralFallbackEngine('openai-compat', cfg, false)).toBeNull();
  });

  it('falls back to the other neural engine when fallbackEngine is not usable', () => {
    const cfg = makeConfig({
      fallbackEngine: 'desktop-neural',
      compatBaseUrl: 'http://localhost:8880/v1',
    });
    expect(resolveNeuralFallbackEngine('desktop-neural', cfg, true)).toBe('openai-compat');
    // Without compat URL, openai-compat is not usable
    expect(
      resolveNeuralFallbackEngine('desktop-neural', makeConfig({ compatBaseUrl: '' }), true)
    ).toBeNull();
  });

  it('skips already-tried engines and respects maxRetries chain order', () => {
    const cfg = makeConfig({ fallbackEngine: 'desktop-neural' });
    expect(
      resolveNeuralFallbackEngine(
        'openai-compat',
        cfg,
        true,
        new Set(['desktop-neural'])
      )
    ).toBeNull();

    expect(resolveNeuralEngineChain('openai-compat', cfg, true)).toEqual([
      'openai-compat',
      'desktop-neural',
    ]);
    expect(resolveNeuralEngineChain('desktop-neural', cfg, false)).toEqual(['openai-compat']);
    expect(
      resolveNeuralEngineChain('desktop-neural', makeConfig({ compatBaseUrl: '' }), true)
    ).toEqual(['desktop-neural']);
  });
});
