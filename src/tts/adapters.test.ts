import { describe, expect, it } from 'vitest';
import type { TTSEngineConfig } from '../types/book';
import {
  ALL_TTS_ADAPTERS,
  COMPAT_TTS_PRESETS,
  CURATED_DESKTOP_NEURAL_VOICES,
  desktopNeuralTtsAdapter,
  openAICompatibleTtsAdapter,
} from './adapters';

const EMPTY_TTS_CONFIG: TTSEngineConfig = {
  primaryEngine: 'browser-web-speech',
  fallbackEngine: 'browser-web-speech',
  desktopNeuralVoice: 'zh-CN-XiaoxiaoNeural',
  compatBaseUrl: '',
  compatApiKey: '',
  compatModel: 'kokoro',
  compatDefaultVoice: 'zf_xiaobei',
  maxRetries: 1,
};

describe('TTS adapters metadata & Node-safe fallbacks', () => {
  it('exposes all four engine adapters and curated presets/voices', () => {
    expect(Object.keys(ALL_TTS_ADAPTERS).sort()).toEqual([
      'android-native',
      'browser-web-speech',
      'desktop-neural',
      'openai-compat',
    ]);
    expect(COMPAT_TTS_PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(CURATED_DESKTOP_NEURAL_VOICES.some((v) => v.id === 'zh-CN-XiaoxiaoNeural')).toBe(true);
  });

  it('reports unavailable cleanly when desktop neural or compat URL is unconfigured', async () => {
    const desktopHealth = await desktopNeuralTtsAdapter.checkHealth(EMPTY_TTS_CONFIG);
    expect(desktopHealth.available).toBe(false);
    expect(desktopHealth.status).toBe('unavailable');

    const compatHealth = await openAICompatibleTtsAdapter.checkHealth(EMPTY_TTS_CONFIG);
    expect(compatHealth.available).toBe(false);
    expect(compatHealth.status).toBe('unavailable');
    expect(compatHealth.message).toContain('未填写接口地址');
  });

  it('returns curated voices when compatBaseUrl is empty', async () => {
    const voices = await openAICompatibleTtsAdapter.listVoices(EMPTY_TTS_CONFIG);
    expect(voices.length).toBeGreaterThan(0);
    expect(voices.some((v) => v.id === 'zf_xiaobei')).toBe(true);
  });
});
