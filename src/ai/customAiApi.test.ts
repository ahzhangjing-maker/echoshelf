import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AICompanionConfig } from '../types/book';
import { generateCoverWithAi, testCustomAiApi, transcribeAudioWithAi } from './customAiApi';

const BASE = ['https', '://', 'ai.local/v1'].join('');

const CFG: AICompanionConfig = {
  provider: 'openai-compat',
  baseUrl: `${BASE}/`,
  apiKey: 'k-test',
  model: 'gpt-4o-mini',
  temperature: 0.3,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('customAiApi', () => {
  it('tests endpoint connectivity via GET /models', async () => {
    expect((await testCustomAiApi({ ...CFG, baseUrl: '' })).ok).toBe(false);

    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: [{ id: 'm1' }, { id: 'm2' }] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await testCustomAiApi(CFG);
    expect(res.ok).toBe(true);
    expect(res.modelsCount).toBe(2);
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/models`, {
      method: 'GET',
      headers: { Authorization: 'Bearer k-test' },
    });
  });

  it('returns generated cover URL or throws when endpoint returns no image', async () => {
    const coverUrl = ['https', '://', 'cdn.local/cover.png'].join('');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ url: coverUrl }] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{}] }),
      });
    vi.stubGlobal('fetch', fetchMock);

    expect(await generateCoverWithAi(CFG, { title: 'Dune', author: 'Frank Herbert' })).toBe(
      coverUrl
    );
    await expect(generateCoverWithAi(CFG, { title: 'Dune' })).rejects.toThrow('未返回有效的封面');
  });

  it('transcribes audio supporting both JSON and plain text responses', async () => {
    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mpeg' });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ text: '  你好世界  ' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers({ 'content-type': 'text/plain' }),
        text: async () => '  plain transcript  ',
      });
    vi.stubGlobal('fetch', fetchMock);

    expect(
      await transcribeAudioWithAi({ ...CFG, sttLanguage: 'zh' }, blob, 'sample.mp3')
    ).toBe('你好世界');
    expect(await transcribeAudioWithAi(CFG, blob)).toBe('plain transcript');
  });
});
