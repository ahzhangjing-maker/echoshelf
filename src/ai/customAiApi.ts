import type { AICompanionConfig, CoverAiStyle } from '../types/book';
import { compressImageBlobToDataUrl } from '../utils/imageHelper';

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

function buildAuthHeaders(apiKey: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const clean = apiKey.trim();
  if (clean) {
    headers.Authorization = `Bearer ${clean}`;
  }
  return headers;
}

const COVER_STYLE_PROMPTS: Record<CoverAiStyle, string> = {
  editorial: 'clean modern editorial book cover art, balanced typography-free composition, warm paper texture',
  'oil-painting': 'classic fine-art oil painting book cover illustration, rich brushwork, dramatic soft lighting, no text',
  watercolor: 'delicate minimalist watercolor illustration book cover, airy paper grain, serene tones, no text',
  minimalist: 'refined Swiss minimalist geometric graphic design book cover, bold focal symbol, clean negative space, no text',
  cyberpunk: 'atmospheric sci-fi neon cinematic illustration book cover, moody lighting, crisp details, no text',
};

export interface CustomAiTestResult {
  ok: boolean;
  message: string;
  modelsCount?: number;
}

/** Verify an OpenAI-compatible API endpoint by querying GET /models. */
export async function testCustomAiApi(config: AICompanionConfig): Promise<CustomAiTestResult> {
  const baseUrl = normalizeBaseUrl(config.baseUrl);
  if (!baseUrl) {
    return { ok: false, message: '请先填写自定义 API 地址（例如 https://api.openai.com/v1）' };
  }
  try {
    const res = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      headers: buildAuthHeaders(config.apiKey),
    });
    if (!res.ok) {
      return { ok: false, message: `接口返回 HTTP ${res.status}，请检查地址与 API Key` };
    }
    const json = (await res.json().catch(() => null)) as { data?: unknown[] } | null;
    const count = Array.isArray(json?.data) ? json.data.length : undefined;
    return {
      ok: true,
      modelsCount: count,
      message:
        typeof count === 'number'
          ? `连接成功，检测到 ${count} 个可用模型`
          : '连接成功，API 端点响应正常',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? `连接失败：${err.message}` : '无法连接到自定义 API',
    };
  }
}

export interface GenerateCoverParams {
  title: string;
  author?: string;
  description?: string;
}

/** Generate a book / audiobook cover image via OpenAI-compatible POST /images/generations. */
export async function generateCoverWithAi(
  config: AICompanionConfig,
  params: GenerateCoverParams
): Promise<string> {
  const baseUrl = normalizeBaseUrl(config.baseUrl);
  if (!baseUrl) {
    throw new Error('请先在「设置 → 自定义 AI API」填写 API 地址与密钥');
  }
  const style = config.coverStyle ?? 'editorial';
  const model = (config.coverModel || 'gpt-image-1').trim();
  const promptParts = [
    `Book cover artwork inspired by "${params.title}"`,
    params.author ? `by ${params.author}` : '',
    params.description ? `Theme: ${params.description.slice(0, 180)}` : '',
    COVER_STYLE_PROMPTS[style],
    'Portrait 3:4 aspect ratio, high visual aesthetic, strictly no embedded words or watermarks.',
  ].filter(Boolean);

  const res = await fetch(`${baseUrl}/images/generations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...buildAuthHeaders(config.apiKey),
    },
    body: JSON.stringify({
      model,
      prompt: promptParts.join('. '),
      n: 1,
      size: '1024x1024',
      response_format: 'b64_json',
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`封面生成失败 (HTTP ${res.status})${errText ? `: ${errText.slice(0, 120)}` : ''}`);
  }

  const data = (await res.json()) as {
    data?: Array<{ b64_json?: string; url?: string }>;
  };
  const first = data.data?.[0];
  if (first?.b64_json) {
    const rawDataUrl = `data:image/png;base64,${first.b64_json}`;
    try {
      const blob = await (await fetch(rawDataUrl)).blob();
      return await compressImageBlobToDataUrl(blob, 480, 0.85);
    } catch {
      return rawDataUrl;
    }
  }
  if (first?.url) {
    return first.url;
  }
  throw new Error('接口未返回有效的封面图片数据');
}

/** Transcribe an audio file or Blob to text via OpenAI-compatible POST /audio/transcriptions. */
export async function transcribeAudioWithAi(
  config: AICompanionConfig,
  audio: File | Blob,
  filename?: string
): Promise<string> {
  const baseUrl = normalizeBaseUrl(config.baseUrl);
  if (!baseUrl) {
    throw new Error('请先在「设置 → 自定义 AI API」填写 API 地址与密钥');
  }
  const model = (config.sttModel || 'whisper-1').trim();
  const form = new FormData();
  const safeName = filename || (audio instanceof File ? audio.name : 'audio.mp3');
  form.append('file', audio, safeName);
  form.append('model', model);
  if (config.sttLanguage && config.sttLanguage !== 'auto') {
    form.append('language', config.sttLanguage);
  }

  const res = await fetch(`${baseUrl}/audio/transcriptions`, {
    method: 'POST',
    headers: buildAuthHeaders(config.apiKey),
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`语音转文字失败 (HTTP ${res.status})${errText ? `: ${errText.slice(0, 120)}` : ''}`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const json = (await res.json()) as { text?: string };
    return (json.text || '').trim();
  }
  return (await res.text()).trim();
}
