import type { TTSEngineConfig, TTSEngineId } from '../types/book';
import { isAndroidNativeTtsAvailable, NativeTts } from '../player/nativeTts';
import { isTauriDesktop, nativeFetch } from '../utils/nativeFetch';
import {
  fetchNativeNeuralVoices,
  synthesizeNativeNeuralTts,
} from '../utils/desktopBridge';
import { ensureCloudConsentAsync } from '../utils/cloudConsent';
import { endpointHostLabel, isLocalEndpointUrl } from '../utils/networkSafety';

export { isLocalEndpointUrl } from '../utils/networkSafety';

export interface UnifiedVoice {
  id: string;
  name: string;
  engineId: TTSEngineId;
  lang: string;
  category: string;
  isLocal: boolean;
  supportsEmotion: boolean;
  supportsAudioExport: boolean;
}

export interface TTSEngineHealth {
  engineId: TTSEngineId;
  name: string;
  available: boolean;
  status: 'ready' | 'degraded' | 'unavailable';
  latencyMs?: number;
  voiceCount: number;
  supportsAudioExport: boolean;
  supportsEmotion: boolean;
  message: string;
}

export interface TTSAuditionParams {
  voiceId?: string;
  lang: string;
  rate: number;
  pitch: number;
  volume: number;
  emotion?: string;
}

export interface TTSSynthesizeParams {
  voiceId?: string;
  lang: string;
  rate: number;
  pitch?: number;
  emotion?: string;
  format?: 'mp3' | 'wav';
}

export interface TTSEngineAdapter {
  id: TTSEngineId;
  name: string;
  description: string;
  isLocal: boolean;
  supportsAudioExport: boolean;
  supportsEmotion: boolean;
  checkHealth: (config: TTSEngineConfig) => Promise<TTSEngineHealth>;
  listVoices: (config: TTSEngineConfig) => Promise<UnifiedVoice[]>;
  audition: (text: string, params: TTSAuditionParams, config: TTSEngineConfig) => Promise<void>;
  stopAudition: () => void;
  synthesizeAudio?: (
    text: string,
    params: TTSSynthesizeParams,
    config: TTSEngineConfig,
    signal?: AbortSignal
  ) => Promise<Blob>;
}

export interface CompatEndpointPreset {
  id: string;
  label: string;
  badge: string;
  baseUrl: string;
  model: string;
  defaultVoice: string;
  description: string;
  setupCommand: string;
  supportsEmotion: boolean;
}

export const COMPAT_TTS_PRESETS: CompatEndpointPreset[] = [
  {
    id: 'kokoro-local',
    label: 'Kokoro-FastAPI（本地开源免费）',
    badge: '本地开源推荐',
    baseUrl: 'http://localhost:8880/v1',
    model: 'kokoro',
    defaultVoice: 'zf_xiaobei',
    description: '82M 轻量开源神经语音模型，中英文自然度极高，CPU/GPU 均可本地部署。',
    setupCommand: 'docker run -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-cpu:latest',
    supportsEmotion: false,
  },
  {
    id: 'openedai-piper',
    label: 'OpenedAI-Speech / Piper（本地开源）',
    badge: '极速低内存',
    baseUrl: 'http://localhost:8000/v1',
    model: 'tts-1',
    defaultVoice: 'alloy',
    description: '兼容 OpenAI 接口的本地开源 Piper / XTTS 语音网关，适合低配置设备。',
    setupCommand: 'docker run -p 8000:8000 ghcr.io/matatonic/openedai-speech:latest',
    supportsEmotion: false,
  },
  {
    id: 'edge-tts-proxy',
    label: 'Edge-TTS OpenAI 本地代理',
    badge: '社区免费代理',
    baseUrl: 'http://localhost:5050/v1',
    model: 'tts-1',
    defaultVoice: 'zh-CN-XiaoxiaoNeural',
    description: '本地运行开源 openai-edge-tts 代理，使用中文晓晓/云希等神经音色。',
    setupCommand: 'docker run -p 5050:5050 travisvn/openai-edge-tts:latest',
    supportsEmotion: false,
  },
  {
    id: 'openai-compat-cloud',
    label: 'OpenAI / 兼容在线语音 API（可选）',
    badge: '可选付费扩展',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini-tts',
    defaultVoice: 'coral',
    description: '可选接入支持情感指令（instructions）的在线兼容语音接口，非基础功能必需。',
    setupCommand: '# 需在下方填写你自己的 API Key，仅保存在本机',
    supportsEmotion: true,
  },
];

const CURATED_COMPAT_VOICES: Record<string, UnifiedVoice[]> = {
  kokoro: [
    { id: 'zf_xiaobei', name: '小贝 (zf_xiaobei · 中文女声)', engineId: 'openai-compat', lang: 'zh-CN', category: '中文神经女声', isLocal: true, supportsEmotion: false, supportsAudioExport: true },
    { id: 'zf_xiaoni', name: '小妮 (zf_xiaoni · 中文女声)', engineId: 'openai-compat', lang: 'zh-CN', category: '中文神经女声', isLocal: true, supportsEmotion: false, supportsAudioExport: true },
    { id: 'zf_xiaoxiao', name: '晓晓 (zf_xiaoxiao · 中文女声)', engineId: 'openai-compat', lang: 'zh-CN', category: '中文神经女声', isLocal: true, supportsEmotion: false, supportsAudioExport: true },
    { id: 'zm_yunjian', name: '云健 (zm_yunjian · 中文男声)', engineId: 'openai-compat', lang: 'zh-CN', category: '中文神经男声', isLocal: true, supportsEmotion: false, supportsAudioExport: true },
    { id: 'zm_yunxi', name: '云希 (zm_yunxi · 中文男声)', engineId: 'openai-compat', lang: 'zh-CN', category: '中文神经男声', isLocal: true, supportsEmotion: false, supportsAudioExport: true },
    { id: 'af_bella', name: 'Bella (af_bella · 英文女声)', engineId: 'openai-compat', lang: 'en-US', category: '英文神经女声', isLocal: true, supportsEmotion: false, supportsAudioExport: true },
    { id: 'af_heart', name: 'Heart (af_heart · 英文女声)', engineId: 'openai-compat', lang: 'en-US', category: '英文神经女声', isLocal: true, supportsEmotion: false, supportsAudioExport: true },
    { id: 'am_adam', name: 'Adam (am_adam · 英文男声)', engineId: 'openai-compat', lang: 'en-US', category: '英文神经男声', isLocal: true, supportsEmotion: false, supportsAudioExport: true },
  ],
  default: [
    { id: 'zh-CN-XiaoxiaoNeural', name: '晓晓 Neural (中文女声)', engineId: 'openai-compat', lang: 'zh-CN', category: '中文神经女声', isLocal: false, supportsEmotion: true, supportsAudioExport: true },
    { id: 'zh-CN-YunxiNeural', name: '云希 Neural (中文男声)', engineId: 'openai-compat', lang: 'zh-CN', category: '中文神经男声', isLocal: false, supportsEmotion: true, supportsAudioExport: true },
    { id: 'zh-CN-YunjianNeural', name: '云健 Neural (中文播讲男声)', engineId: 'openai-compat', lang: 'zh-CN', category: '中文神经男声', isLocal: false, supportsEmotion: true, supportsAudioExport: true },
    { id: 'coral', name: 'Coral (多语种温暖女声)', engineId: 'openai-compat', lang: 'zh-CN', category: '多语种情感音色', isLocal: false, supportsEmotion: true, supportsAudioExport: true },
    { id: 'alloy', name: 'Alloy (多语种均衡)', engineId: 'openai-compat', lang: 'en-US', category: '多语种情感音色', isLocal: false, supportsEmotion: true, supportsAudioExport: true },
    { id: 'nova', name: 'Nova (明亮叙事)', engineId: 'openai-compat', lang: 'en-US', category: '多语种情感音色', isLocal: false, supportsEmotion: true, supportsAudioExport: true },
    { id: 'onyx', name: 'Onyx (低沉磁性)', engineId: 'openai-compat', lang: 'en-US', category: '多语种情感音色', isLocal: false, supportsEmotion: true, supportsAudioExport: true },
  ],
};

const ZH_MALE_NAME_RE = /yun|male|kangkang|yunjian|yunxi|男/i;
const ZH_FEMALE_NAME_RE = /ting|xiao|mei|sin|female|女/i;
const EMOTION_MODEL_RE = /gpt-4o|cosyvoice|indextts/i;
const KOKORO_MODEL_RE = /kokoro/i;

function classifyLangCategory(lang: string, name: string, isLocal: boolean): string {
  const lower = lang.toLowerCase();
  if (lower.startsWith('zh')) {
    if (ZH_MALE_NAME_RE.test(name)) return '中文男声';
    if (ZH_FEMALE_NAME_RE.test(name)) return '中文女声';
    return isLocal ? '中文系统音色' : '中文在线音色';
  }
  if (lower.startsWith('en')) return '英文音色';
  if (lower.startsWith('ja')) return '日语音色';
  return '其他语种';
}

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

// Track active audition audio element so stopAudition() can cancel cleanly
let activeAuditionAudio: HTMLAudioElement | null = null;
let activeAuditionObjectUrl: string | null = null;
let activeAuditionCancel: (() => void) | null = null;
let auditionSeq = 0;

function stopActiveAudioElement(): void {
  if (activeAuditionAudio) {
    activeAuditionAudio.onended = null;
    activeAuditionAudio.onerror = null;
    activeAuditionAudio.pause();
    activeAuditionAudio.src = '';
    activeAuditionAudio = null;
  }
  if (activeAuditionObjectUrl) {
    URL.revokeObjectURL(activeAuditionObjectUrl);
    activeAuditionObjectUrl = null;
  }
}

/** Resolve any in-flight audition Promise so callers never deadlock after stopAudition(). */
function cancelActiveAudition(): void {
  const cancel = activeAuditionCancel;
  activeAuditionCancel = null;
  if (cancel) cancel();
}

/** Play an audition blob with cancellation + guaranteed Promise settlement. */
async function playBlobAudition(blob: Blob, volume: number, errorMessage: string): Promise<void> {
  const objUrl = URL.createObjectURL(blob);
  activeAuditionObjectUrl = objUrl;
  const audio = new Audio(objUrl);
  audio.volume = Math.max(0, Math.min(1, volume));
  activeAuditionAudio = audio;

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (activeAuditionCancel === cancel) activeAuditionCancel = null;
      fn();
    };
    const cancel = () => finish(() => resolve());
    activeAuditionCancel = cancel;
    audio.onended = () => {
      stopActiveAudioElement();
      finish(() => resolve());
    };
    audio.onerror = () => {
      stopActiveAudioElement();
      finish(() => reject(new Error(errorMessage)));
    };
    void audio.play().catch((err) => {
      stopActiveAudioElement();
      finish(() => reject(err instanceof Error ? err : new Error(errorMessage)));
    });
  });
}

async function assertCloudTtsConsent(serviceId: string, label: string, baseUrl: string): Promise<void> {
  if (isLocalEndpointUrl(baseUrl)) return;
  await ensureCloudConsentAsync({
    serviceId,
    serviceLabel: label,
    host: endpointHostLabel(baseUrl),
    dataSummary: '待朗读的章节正文、音色与语速/情感参数',
  });
}

const DESKTOP_NEURAL_CONSENT = {
  serviceId: 'tts:desktop-neural:msedge',
  serviceLabel: '微软 Edge 神经语音（桌面内置）',
  host: 'speech.platform.bing.com',
  dataSummary: '待朗读的章节正文、音色与语速参数',
} as const;

export const browserWebSpeechAdapter: TTSEngineAdapter = {
  id: 'browser-web-speech',
  name: '系统 / 浏览器内置语音 (Web Speech)',
  description: '零配置免费使用操作系统自带语音包，支持实时逐句高亮朗读，受浏览器沙盒限制无法直接导出音频文件。',
  isLocal: true,
  supportsAudioExport: false,
  supportsEmotion: false,

  async checkHealth(): Promise<TTSEngineHealth> {
    const supported =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      'SpeechSynthesisUtterance' in window;
    if (!supported) {
      return {
        engineId: 'browser-web-speech',
        name: this.name,
        available: false,
        status: 'unavailable',
        voiceCount: 0,
        supportsAudioExport: false,
        supportsEmotion: false,
        message: '当前运行环境不支持 Web Speech API。',
      };
    }
    const voices = window.speechSynthesis.getVoices();
    return {
      engineId: 'browser-web-speech',
      name: this.name,
      available: true,
      status: voices.length > 0 ? 'ready' : 'degraded',
      latencyMs: 1,
      voiceCount: voices.length,
      supportsAudioExport: false,
      supportsEmotion: false,
      message:
        voices.length > 0
          ? `已就绪，检测到 ${voices.length} 个系统/浏览器音色。`
          : '引擎可用但暂未枚举到语音包，可稍候重试或在系统设置中安装语音包。',
    };
  },

  async listVoices(): Promise<UnifiedVoice[]> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    return window.speechSynthesis.getVoices().map((v) => ({
      id: v.voiceURI,
      name: v.name,
      engineId: 'browser-web-speech',
      lang: v.lang,
      category: classifyLangCategory(v.lang, v.name, v.localService),
      isLocal: v.localService,
      supportsEmotion: false,
      supportsAudioExport: false,
    }));
  },

  async audition(text, params): Promise<void> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      throw new Error('当前环境不支持 Web Speech 试听');
    }
    this.stopAudition();
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        if (activeAuditionCancel === cancel) activeAuditionCancel = null;
        fn();
      };
      const cancel = () => finish(() => resolve());
      activeAuditionCancel = cancel;
      const utt = new SpeechSynthesisUtterance(text);
      utt.lang = params.lang || 'zh-CN';
      utt.rate = Math.max(0.5, Math.min(2.5, params.rate));
      utt.pitch = Math.max(0.5, Math.min(1.8, params.pitch));
      utt.volume = Math.max(0, Math.min(1, params.volume));
      const voices = window.speechSynthesis.getVoices();
      if (params.voiceId) {
        const found = voices.find((v) => v.voiceURI === params.voiceId);
        if (found) utt.voice = found;
      }
      utt.onend = () => finish(() => resolve());
      utt.onerror = (ev) => {
        if (ev.error === 'canceled' || ev.error === 'interrupted') finish(() => resolve());
        else finish(() => reject(new Error(`系统语音试听失败：${ev.error}`)));
      };
      window.speechSynthesis.speak(utt);
    });
  },

  stopAudition() {
    auditionSeq += 1;
    cancelActiveAudition();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  },
};

export const androidNativeTtsAdapter: TTSEngineAdapter = {
  id: 'android-native',
  name: '移动端原生系统语音 (Android / iOS)',
  description: '在 Android / iOS 原生客户端内直接调用底层语音引擎（TextToSpeech / AVSpeechSynthesizer），锁屏和离线环境均可稳定朗读。',
  isLocal: true,
  supportsAudioExport: false,
  supportsEmotion: false,

  async checkHealth(): Promise<TTSEngineHealth> {
    if (!isAndroidNativeTtsAvailable()) {
      return {
        engineId: 'android-native',
        name: this.name,
        available: false,
        status: 'unavailable',
        voiceCount: 0,
        supportsAudioExport: false,
        supportsEmotion: false,
        message: '仅在 Android / iOS 原生 App 内可用。',
      };
    }
    const start = performance.now();
    try {
      const res = await NativeTts.getVoices();
      const voices = res.voices ?? [];
      return {
        engineId: 'android-native',
        name: this.name,
        available: true,
        status: voices.length > 0 ? 'ready' : 'degraded',
        latencyMs: Math.round(performance.now() - start),
        voiceCount: voices.length,
        supportsAudioExport: false,
        supportsEmotion: false,
        message: `移动端原生语音就绪（${voices.length} 个音色）。`,
      };
    } catch {
      return {
        engineId: 'android-native',
        name: this.name,
        available: false,
        status: 'unavailable',
        voiceCount: 0,
        supportsAudioExport: false,
        supportsEmotion: false,
        message: '移动端原生语音初始化失败，请检查系统文字转语音设置。',
      };
    }
  },

  async listVoices(): Promise<UnifiedVoice[]> {
    if (!isAndroidNativeTtsAvailable()) return [];
    const res = await NativeTts.getVoices();
    return (res.voices ?? []).map((v) => ({
      id: v.voiceURI,
      name: v.name,
      engineId: 'android-native',
      lang: v.lang,
      category: classifyLangCategory(v.lang, v.name, v.localService),
      isLocal: v.localService,
      supportsEmotion: false,
      supportsAudioExport: false,
    }));
  },

  async audition(text, params): Promise<void> {
    if (!isAndroidNativeTtsAvailable()) {
      throw new Error('Android 原生语音仅在安卓客户端内可用');
    }
    await NativeTts.speak({
      text,
      lang: params.lang || 'zh-CN',
      rate: Math.max(0.5, Math.min(2.5, params.rate)),
      pitch: Math.max(0.5, Math.min(1.8, params.pitch)),
      volume: Math.max(0, Math.min(1, params.volume)),
      voiceURI: params.voiceId || '',
      utteranceId: `audition_${Date.now()}`,
    });
  },

  stopAudition() {
    if (isAndroidNativeTtsAvailable()) {
      void NativeTts.stop().catch(() => {});
    }
  },
};

export const openAICompatibleTtsAdapter: TTSEngineAdapter = {
  id: 'openai-compat',
  name: '本地神经语音 / OpenAI 兼容引擎',
  description:
    '支持本地免费开源 Kokoro-FastAPI、Piper (OpenedAI-Speech)、Edge-TTS 本地代理及可选在线兼容接口；支持真实 MP3 音频导出与情感提示词。',
  isLocal: true,
  supportsAudioExport: true,
  supportsEmotion: true,

  async checkHealth(config): Promise<TTSEngineHealth> {
    const base = normalizeBaseUrl(config.compatBaseUrl);
    if (!base) {
      return {
        engineId: 'openai-compat',
        name: this.name,
        available: false,
        status: 'unavailable',
        voiceCount: 0,
        supportsAudioExport: true,
        supportsEmotion: true,
        message: '未填写接口地址（例如本地 Kokoro-FastAPI: http://localhost:8880/v1）。',
      };
    }

    const headers: Record<string, string> = {};
    if (config.compatApiKey.trim()) {
      headers.Authorization = `Bearer ${config.compatApiKey.trim()}`;
    }

    const start = performance.now();
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4500);
    try {
      // Probe /audio/voices first (Kokoro-FastAPI), fallback to /models (standard OpenAI-compat)
      let res = await nativeFetch(`${base}/audio/voices`, { headers, signal: controller.signal, timeoutMs: 4500 }).catch(
        () => null
      );
      let discoveredCount = 0;
      if (res && res.ok) {
        const data = (await res.json().catch(() => ({}))) as { voices?: unknown[] };
        if (Array.isArray(data.voices)) discoveredCount = data.voices.length;
      } else {
        res = await nativeFetch(`${base}/models`, { headers, signal: controller.signal, timeoutMs: 4500 });
      }

      const latencyMs = Math.round(performance.now() - start);
      if (!res.ok) {
        return {
          engineId: 'openai-compat',
          name: this.name,
          available: false,
          status: 'unavailable',
          latencyMs,
          voiceCount: 0,
          supportsAudioExport: true,
          supportsEmotion: true,
          message: `接口响应异常（HTTP ${res.status}），请核对地址或 API Key。`,
        };
      }

      const voiceCount =
        discoveredCount > 0 ? discoveredCount : (await this.listVoices(config)).length;
      return {
        engineId: 'openai-compat',
        name: this.name,
        available: true,
        status: 'ready',
        latencyMs,
        voiceCount,
        supportsAudioExport: true,
        supportsEmotion: EMOTION_MODEL_RE.test(config.compatModel),
        message: `连接成功（${latencyMs}ms · ${isLocalEndpointUrl(base) ? '本地服务' : '远程兼容服务'}），支持实时朗读与 MP3 批量合成。`,
      };
    } catch (err) {
      return {
        engineId: 'openai-compat',
        name: this.name,
        available: false,
        status: 'unavailable',
        voiceCount: 0,
        supportsAudioExport: true,
        supportsEmotion: true,
        message:
          err instanceof Error && err.name === 'AbortError'
            ? `连接超时（${base}），请确认本地语音服务已启动。`
            : `无法连接到 ${base}（未启动或未开启 CORS）。`,
      };
    } finally {
      window.clearTimeout(timer);
    }
  },

  async listVoices(config): Promise<UnifiedVoice[]> {
    const base = normalizeBaseUrl(config.compatBaseUrl);
    const local = isLocalEndpointUrl(base);
    const supportsEmotion = EMOTION_MODEL_RE.test(config.compatModel);
    const curated = KOKORO_MODEL_RE.test(config.compatModel)
      ? CURATED_COMPAT_VOICES.kokoro
      : CURATED_COMPAT_VOICES.default;

    if (!base) return curated;

    try {
      const headers: Record<string, string> = {};
      if (config.compatApiKey.trim()) {
        headers.Authorization = `Bearer ${config.compatApiKey.trim()}`;
      }
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 3000);
      let res: Response;
      try {
        res = await nativeFetch(`${base}/audio/voices`, {
          headers,
          signal: controller.signal,
          timeoutMs: 3000,
        });
      } finally {
        window.clearTimeout(timer);
      }
      if (res.ok) {
        const data = (await res.json()) as { voices?: string[] };
        if (Array.isArray(data.voices) && data.voices.length > 0) {
          return data.voices.map((id) => {
            const lang = id.startsWith('z') || /zh/i.test(id) ? 'zh-CN' : 'en-US';
            return {
              id,
              name: id,
              engineId: 'openai-compat',
              lang,
              category: lang === 'zh-CN' ? '中文神经音色' : '外语神经音色',
              isLocal: local,
              supportsEmotion,
              supportsAudioExport: true,
            };
          });
        }
      }
    } catch {
      // Fallback to curated voice list for offline editing
    }

    return curated.map((v) => ({ ...v, isLocal: local, supportsEmotion }));
  },

  async synthesizeAudio(text, params, config, signal): Promise<Blob> {
    const base = normalizeBaseUrl(config.compatBaseUrl);
    if (!base) {
      throw new Error('请先在 AI 音色工坊配置本地或兼容语音服务地址。');
    }
    await assertCloudTtsConsent(
      `tts:compat:${endpointHostLabel(base)}`,
      '第三方兼容 TTS 服务',
      base
    );

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (config.compatApiKey.trim()) {
      headers.Authorization = `Bearer ${config.compatApiKey.trim()}`;
    }

    const body: Record<string, unknown> = {
      model: config.compatModel || 'kokoro',
      input: text,
      voice: params.voiceId || config.compatDefaultVoice || 'alloy',
      speed: Math.max(0.5, Math.min(2.5, params.rate || 1.0)),
      response_format: params.format || 'mp3',
    };
    if (params.emotion && params.emotion.trim()) {
      body.instructions = params.emotion.trim();
    }

    const res = await nativeFetch(`${base}/audio/speech`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
      timeoutMs: 60000,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(
        `语音合成请求失败（HTTP ${res.status}）${errText ? `: ${errText.slice(0, 120)}` : ''}`
      );
    }

    const blob = await res.blob();
    if (blob.size < 128) {
      throw new Error('语音服务返回的音频数据为空。');
    }
    return blob;
  },

  async audition(text, params, config): Promise<void> {
    this.stopAudition();
    const seq = ++auditionSeq;
    const blob = await this.synthesizeAudio!(
      text,
      {
        voiceId: params.voiceId,
        lang: params.lang,
        rate: params.rate,
        emotion: params.emotion,
        format: 'mp3',
      },
      config
    );
    if (seq !== auditionSeq) return;
    await playBlobAudition(blob, params.volume, '合成音频解码播放失败');
  },

  stopAudition() {
    auditionSeq += 1;
    cancelActiveAudition();
    stopActiveAudioElement();
  },
};

export const CURATED_DESKTOP_NEURAL_VOICES: UnifiedVoice[] = [
  { id: 'zh-CN-XiaoxiaoNeural', name: '晓晓 Neural · 温暖自然中文女声', engineId: 'desktop-neural', lang: 'zh-CN', category: '桌面免费神经女声', isLocal: false, supportsEmotion: false, supportsAudioExport: true },
  { id: 'zh-CN-YunxiNeural', name: '云希 Neural · 阳光叙事中文男声', engineId: 'desktop-neural', lang: 'zh-CN', category: '桌面免费神经男声', isLocal: false, supportsEmotion: false, supportsAudioExport: true },
  { id: 'zh-CN-YunjianNeural', name: '云健 Neural · 沉稳评书/小说男声', engineId: 'desktop-neural', lang: 'zh-CN', category: '桌面免费神经男声', isLocal: false, supportsEmotion: false, supportsAudioExport: true },
  { id: 'zh-CN-XiaoyiNeural', name: '晓伊 Neural · 清甜故事女声', engineId: 'desktop-neural', lang: 'zh-CN', category: '桌面免费神经女声', isLocal: false, supportsEmotion: false, supportsAudioExport: true },
  { id: 'zh-CN-YunyangNeural', name: '云扬 Neural · 播音级新闻男声', engineId: 'desktop-neural', lang: 'zh-CN', category: '桌面免费神经男声', isLocal: false, supportsEmotion: false, supportsAudioExport: true },
  { id: 'zh-TW-HsiaoChenNeural', name: '曉臻 Neural · 台湾柔美中文女声', engineId: 'desktop-neural', lang: 'zh-TW', category: '桌面免费神经女声', isLocal: false, supportsEmotion: false, supportsAudioExport: true },
  { id: 'zh-HK-HiuMaanNeural', name: '曉曼 Neural · 粤语自然女声', engineId: 'desktop-neural', lang: 'zh-HK', category: '桌面免费神经女声', isLocal: false, supportsEmotion: false, supportsAudioExport: true },
  { id: 'en-US-AvaMultilingualNeural', name: 'Ava 多语种神经音色 · 自然英语女声', engineId: 'desktop-neural', lang: 'en-US', category: '英文神经音色', isLocal: false, supportsEmotion: false, supportsAudioExport: true },
  { id: 'en-US-AndrewMultilingualNeural', name: 'Andrew 多语种神经音色 · 温暖英语男声', engineId: 'desktop-neural', lang: 'en-US', category: '英文神经音色', isLocal: false, supportsEmotion: false, supportsAudioExport: true },
  { id: 'en-GB-SoniaNeural', name: 'Sonia 神经音色 · 英式英语女声', engineId: 'desktop-neural', lang: 'en-GB', category: '英文神经音色', isLocal: false, supportsEmotion: false, supportsAudioExport: true },
  { id: 'ja-JP-NanamiNeural', name: 'Nanami Neural · 日语自然女声', engineId: 'desktop-neural', lang: 'ja-JP', category: '日语音色', isLocal: false, supportsEmotion: false, supportsAudioExport: true },
];

let cachedDesktopNeuralVoices: UnifiedVoice[] | null = null;

export const desktopNeuralTtsAdapter: TTSEngineAdapter = {
  id: 'desktop-neural',
  name: '桌面内置免费神经语音 (零 Docker 直连)',
  description:
    '桌面客户端 Rust 原生内置免费神经人声（晓晓 / 云希 / 云健 / Ava 等），无需 Docker 或 API Key，开箱支持类真人朗读与 MP3/M4B 导出。',
  isLocal: false,
  supportsAudioExport: true,
  supportsEmotion: false,

  async checkHealth(): Promise<TTSEngineHealth> {
    if (!isTauriDesktop()) {
      return {
        engineId: 'desktop-neural',
        name: this.name,
        available: false,
        status: 'unavailable',
        voiceCount: CURATED_DESKTOP_NEURAL_VOICES.length,
        supportsAudioExport: true,
        supportsEmotion: false,
        message: '仅在 Windows / macOS / Linux 桌面客户端内置可用（网页版可改用系统语音或本地兼容引擎）。',
      };
    }
    const start = performance.now();
    try {
      const voices = await this.listVoices({} as TTSEngineConfig);
      return {
        engineId: 'desktop-neural',
        name: this.name,
        available: true,
        status: 'ready',
        latencyMs: Math.max(1, Math.round(performance.now() - start)),
        voiceCount: voices.length,
        supportsAudioExport: true,
        supportsEmotion: false,
        message: `零配置就绪（${voices.length} 个自然神经人声），支持实时朗读、广播剧混音与 MP3 导出。`,
      };
    } catch {
      return {
        engineId: 'desktop-neural',
        name: this.name,
        available: true,
        status: 'degraded',
        voiceCount: CURATED_DESKTOP_NEURAL_VOICES.length,
        supportsAudioExport: true,
        supportsEmotion: false,
        message: '使用内置精选神经音色列表（需联网合成，断网时自动降级到系统语音）。',
      };
    }
  },

  async listVoices(): Promise<UnifiedVoice[]> {
    if (!isTauriDesktop()) return [];
    if (cachedDesktopNeuralVoices) return cachedDesktopNeuralVoices;
    try {
      const remote = await fetchNativeNeuralVoices();
      if (remote.length > 0) {
        const curatedMap = new Map(CURATED_DESKTOP_NEURAL_VOICES.map((v) => [v.id, v]));
        const mapped: UnifiedVoice[] = remote
          .filter((v) => /^(zh|en|ja)-/i.test(v.locale))
          .slice(0, 60)
          .map((v) => {
            const curated = curatedMap.get(v.shortName);
            if (curated) return curated;
            return {
              id: v.shortName,
              name: v.friendlyName.replace(/^Microsoft\s+/i, ''),
              engineId: 'desktop-neural',
              lang: v.locale,
              category: classifyLangCategory(v.locale, `${v.shortName} ${v.gender}`, false),
              isLocal: false,
              supportsEmotion: false,
              supportsAudioExport: true,
            };
          });
        // Put curated top voices first
        const topIds = new Set(CURATED_DESKTOP_NEURAL_VOICES.map((v) => v.id));
        cachedDesktopNeuralVoices = [
          ...CURATED_DESKTOP_NEURAL_VOICES,
          ...mapped.filter((v) => !topIds.has(v.id)),
        ];
        return cachedDesktopNeuralVoices;
      }
    } catch {
      // Fallback to curated list
    }
    return CURATED_DESKTOP_NEURAL_VOICES;
  },

  async synthesizeAudio(text, params, config, signal): Promise<Blob> {
    if (signal?.aborted) {
      throw new DOMException('已取消合成任务', 'AbortError');
    }
    await ensureCloudConsentAsync(DESKTOP_NEURAL_CONSENT);
    const voiceName = params.voiceId || config.desktopNeuralVoice || 'zh-CN-XiaoxiaoNeural';
    const blob = await synthesizeNativeNeuralTts({
      text,
      voiceName,
      rate: params.rate ?? 1.0,
      pitch: params.pitch ?? 1.0,
    });
    if (signal?.aborted) {
      throw new DOMException('已取消合成任务', 'AbortError');
    }
    return blob;
  },

  async audition(text, params, config): Promise<void> {
    this.stopAudition();
    await ensureCloudConsentAsync(DESKTOP_NEURAL_CONSENT);
    const seq = ++auditionSeq;
    const blob = await synthesizeNativeNeuralTts({
      text,
      voiceName: params.voiceId || config.desktopNeuralVoice || 'zh-CN-XiaoxiaoNeural',
      rate: params.rate ?? 1.0,
      pitch: params.pitch ?? 1.0,
    });
    if (seq !== auditionSeq) return;
    await playBlobAudition(blob, params.volume, '内置神经语音解码播放失败');
  },

  stopAudition() {
    auditionSeq += 1;
    cancelActiveAudition();
    stopActiveAudioElement();
  },
};

export const ALL_TTS_ADAPTERS: Record<TTSEngineId, TTSEngineAdapter> = {
  'desktop-neural': desktopNeuralTtsAdapter,
  'browser-web-speech': browserWebSpeechAdapter,
  'android-native': androidNativeTtsAdapter,
  'openai-compat': openAICompatibleTtsAdapter,
};
