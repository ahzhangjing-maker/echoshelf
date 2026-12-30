import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AICompanionConfig } from '../types/book';

const nativeFetchMock = vi.hoisted(() => vi.fn());
const ensureCloudConsentMock = vi.hoisted(() => vi.fn(async () => {}));

vi.mock('../utils/nativeFetch', () => ({
  nativeFetch: nativeFetchMock,
}));

vi.mock('../utils/cloudConsent', () => ({
  ensureCloudConsentAsync: ensureCloudConsentMock,
}));

import { chatComplete, LLM_ENDPOINT_PRESETS, testLlmConnection } from './llmClient';

const LOCAL_BASE = ['http', '://', 'localhost:11434/v1'].join('');
const REMOTE_BASE = ['https', '://', 'api.local/v1'].join('');

const BASE_CONFIG: AICompanionConfig = {
  provider: 'openai-compat',
  baseUrl: `${LOCAL_BASE}/`,
  apiKey: 'secret-key',
  model: 'qwen2.5:7b',
  temperature: 0.3,
};

describe('llmClient', () => {
  beforeEach(() => {
    nativeFetchMock.mockReset();
    ensureCloudConsentMock.mockClear();
  });

  it('exposes local and optional cloud presets', () => {
    expect(LLM_ENDPOINT_PRESETS.length).toBeGreaterThanOrEqual(3);
    expect(LLM_ENDPOINT_PRESETS.some((p) => p.id === 'ollama-local')).toBe(true);
  });

  it('validates baseUrl and parses models in testLlmConnection', async () => {
    const missing = await testLlmConnection({ ...BASE_CONFIG, baseUrl: '  ' });
    expect(missing.ok).toBe(false);

    nativeFetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: [{ id: 'qwen2.5:7b' }, { id: '' }, { id: 'llama3' }] }),
    });
    const ok = await testLlmConnection(BASE_CONFIG);
    expect(ok.ok).toBe(true);
    expect(ok.models).toEqual(['qwen2.5:7b', 'llama3']);
    expect(nativeFetchMock).toHaveBeenCalledWith(
      `${LOCAL_BASE}/models`,
      expect.objectContaining({
        headers: { Authorization: 'Bearer secret-key' },
      })
    );

    nativeFetchMock.mockResolvedValueOnce({ ok: false, status: 401 });
    const denied = await testLlmConnection(BASE_CONFIG);
    expect(denied.ok).toBe(false);
    expect(denied.message).toContain('HTTP 401');
  });

  it('skips cloud consent for localhost and requires it for remote endpoints in chatComplete', async () => {
    nativeFetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '  本地回答  ' } }] }),
    });
    const localReply = await chatComplete(BASE_CONFIG, [{ role: 'user', content: 'hi' }]);
    expect(localReply).toBe('本地回答');
    expect(ensureCloudConsentMock).not.toHaveBeenCalled();

    nativeFetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '远端回答' } }] }),
    });
    const remoteReply = await chatComplete(
      { ...BASE_CONFIG, baseUrl: REMOTE_BASE },
      [{ role: 'user', content: 'hi' }]
    );
    expect(remoteReply).toBe('远端回答');
    expect(ensureCloudConsentMock).toHaveBeenCalledTimes(1);
  });

  it('throws friendly errors on non-JSON or empty responses', async () => {
    nativeFetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    });
    await expect(
      chatComplete(BASE_CONFIG, [{ role: 'user', content: 'hi' }])
    ).rejects.toThrow('非 JSON 内容');

    nativeFetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '   ' } }] }),
    });
    await expect(
      chatComplete(BASE_CONFIG, [{ role: 'user', content: 'hi' }])
    ).rejects.toThrow('模型返回为空');
  });
});
