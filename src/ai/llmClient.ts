import type { AICompanionConfig } from '../types/book';
import { nativeFetch } from '../utils/nativeFetch';
import { ensureCloudConsentAsync } from '../utils/cloudConsent';
import { endpointHostLabel, isLocalEndpointUrl } from '../utils/networkSafety';

export interface LlmEndpointPreset {
  id: string;
  label: string;
  badge: string;
  baseUrl: string;
  model: string;
  hint: string;
}

export const LLM_ENDPOINT_PRESETS: LlmEndpointPreset[] = [
  {
    id: 'ollama-local',
    label: 'Ollama（本地开源免费）',
    badge: '本地隐私首选',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5:7b',
    hint: '若浏览器跨域受限，启动时设置 OLLAMA_ORIGINS="*" ollama serve',
  },
  {
    id: 'lm-studio',
    label: 'LM Studio（本地桌面模型）',
    badge: '零代码本地',
    baseUrl: 'http://localhost:1234/v1',
    model: 'local-model',
    hint: '在 LM Studio Local Server 中开启 CORS 即可直连。',
  },
  {
    id: 'openai-compat-cloud',
    label: 'OpenAI / DeepSeek / 兼容 API（可选）',
    badge: '可选云端扩展',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    hint: '非必需；仅在需要更强长文理解时自行填入 API Key（仅存于本机）。',
  },
];

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export async function testLlmConnection(config: AICompanionConfig): Promise<{
  ok: boolean;
  latencyMs: number;
  models: string[];
  message: string;
}> {
  const base = normalizeUrl(config.baseUrl);
  if (!base) {
    return { ok: false, latencyMs: 0, models: [], message: '请先填写兼容 API Base URL。' };
  }
  const headers: Record<string, string> = {};
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }
  const start = performance.now();
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 5000);
  try {
    const res = await nativeFetch(`${base}/models`, { headers, signal: controller.signal, timeoutMs: 5000 });
    const latencyMs = Math.round(performance.now() - start);
    if (!res.ok) {
      return {
        ok: false,
        latencyMs,
        models: [],
        message: `连接失败（HTTP ${res.status}），请核对地址或密钥。`,
      };
    }
    const json = (await res.json().catch(() => ({}))) as {
      data?: { id?: string }[];
    };
    const models = (json.data ?? [])
      .map((m) => m.id || '')
      .filter(Boolean)
      .slice(0, 30);
    return {
      ok: true,
      latencyMs,
      models,
      message: `连接成功（${latencyMs}ms），发现 ${models.length} 个可用模型。`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - start),
      models: [],
      message:
        err instanceof Error && err.name === 'AbortError'
          ? '连接超时，请确认本地 Ollama / LM Studio 已启动。'
          : '无法连接到模型服务（请检查地址、端口及 CORS 跨域设置）。',
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function chatComplete(
  config: AICompanionConfig,
  messages: ChatMessage[],
  signal?: AbortSignal
): Promise<string> {
  const base = normalizeUrl(config.baseUrl);
  if (!base) {
    throw new Error('未配置大模型接口地址');
  }
  if (!isLocalEndpointUrl(base)) {
    await ensureCloudConsentAsync({
      serviceId: `llm:${endpointHostLabel(base)}`,
      serviceLabel: '云端大模型接口',
      host: endpointHostLabel(base),
      dataSummary: '用于本次提问/总结的书籍章节正文片段、书名与笔记内容',
    });
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }

  const res = await nativeFetch(`${base}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: config.model || 'qwen2.5:7b',
      messages,
      temperature: config.temperature ?? 0.3,
    }),
    signal,
    timeoutMs: 90000,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`大模型请求失败（HTTP ${res.status}）${errText ? `: ${errText.slice(0, 140)}` : ''}`);
  }

  let data: {
    choices?: { message?: { content?: string } }[];
  };
  try {
    data = (await res.json()) as typeof data;
  } catch {
    throw new Error(
      '大模型接口返回了非 JSON 内容（可能被反向代理或登录页拦截），请检查 Base URL、代理与 CORS 配置。'
    );
  }
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error('模型返回为空，请检查模型名称是否正确。');
  }
  return content;
}
