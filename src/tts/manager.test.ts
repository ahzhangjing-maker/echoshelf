import { describe, expect, it } from 'vitest';
import type { TTSEngineConfig } from '../types/book';
import { resolveSynthesisEngineChain, waitWithAbort } from './manager';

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

describe('synthesizeAudioWithRetry helpers (P1-12)', () => {
  it('builds an exportable engine chain for desktop and web', () => {
    const cfg = makeConfig({ fallbackEngine: 'desktop-neural' });
    expect(resolveSynthesisEngineChain(cfg, true)).toEqual(['openai-compat', 'desktop-neural']);
    expect(resolveSynthesisEngineChain(cfg, false)).toEqual(['openai-compat']);
    // No compat URL on desktop -> desktop-neural
    expect(
      resolveSynthesisEngineChain(makeConfig({ compatBaseUrl: '' }), true)
    ).toEqual(['desktop-neural']);
    // Browser without compat service cannot export audio
    expect(resolveSynthesisEngineChain(makeConfig({ compatBaseUrl: '' }), false)).toEqual([]);
  });

  it('waitWithAbort rejects immediately when the signal aborts during backoff', async () => {
    const controller = new AbortController();
    const start = Date.now();
    const p = waitWithAbort(10_000, controller.signal);
    controller.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(Date.now() - start).toBeLessThan(1000);
  });

  it('waitWithAbort rejects immediately for an already-aborted signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(waitWithAbort(50, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});
