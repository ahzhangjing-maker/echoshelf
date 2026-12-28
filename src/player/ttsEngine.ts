import type { PluginListenerHandle } from '@capacitor/core';
import type { TTSEngineConfig, TTSEngineId } from '../types/book';
import { isAndroidNativeTtsAvailable, NativeTts } from './nativeTts';
import { desktopNeuralTtsAdapter, openAICompatibleTtsAdapter } from '../tts/adapters';
import { isTauriDesktop } from '../utils/nativeFetch';

export interface TTSVoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
}

/**
 * Score system/WebView TTS voices so EchoShelf automatically prefers high-quality neural/enhanced voices
 * (e.g. Windows Edge WebView2 Microsoft Xiaoxiao/Yunxi Online Natural, macOS Enhanced/Premium/Siri)
 * over robotic default voices.
 */
export function scoreNaturalVoice(v: TTSVoiceOption, langPrefix = 'zh'): number {
  let score = 0;
  const name = v.name || '';
  const lang = (v.lang || '').toLowerCase();
  const prefix = langPrefix.toLowerCase().slice(0, 2);

  if (lang.startsWith(prefix)) score += 35;
  if (prefix === 'zh' && /zh[-_]?cn/i.test(lang)) score += 12;

  if (/online\s*\(natural\)|natural|neural/i.test(name)) score += 100;
  else if (/premium|enhanced|siri/i.test(name)) score += 75;
  else if (/xiaoxiao|yunxi|yunjian|xiaoyi|yunyang|tingting|ting-ting|meijia|sinji|samantha|ava|daniel|google/i.test(name)) {
    score += 45;
  }

  if (v.localService) score += 8;
  if (/compact|espeak|robot|novelty|albert|bad news|bahh|bells|boing|bubbles|cellos|trinoids|whisper|zarvox/i.test(name)) {
    score -= 40;
  }
  return score;
}

export function pickBestNaturalSystemVoice(
  voices: TTSVoiceOption[],
  langPrefix = 'zh'
): TTSVoiceOption | null {
  if (voices.length === 0) return null;
  const prefix = langPrefix.toLowerCase().slice(0, 2);
  const matching = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
  const pool = matching.length > 0 ? matching : voices;
  let best = pool[0];
  let bestScore = scoreNaturalVoice(best, langPrefix);
  for (let i = 1; i < pool.length; i++) {
    const s = scoreNaturalVoice(pool[i], langPrefix);
    if (s > bestScore) {
      best = pool[i];
      bestScore = s;
    }
  }
  return best;
}

export interface TTSSpeakOptions {
  lang: string;
  rate: number;
  pitch: number;
  volume: number;
  voiceURI?: string;
  engineId?: TTSEngineId;
  emotion?: string;
  ttsConfig?: TTSEngineConfig;
  onSentenceStart: (index: number) => void;
  onChapterComplete: () => void;
  onError: (message: string) => void;
  onEngineFallback?: (reason: string) => void;
}

/**
 * Unified multi-backend sentence-by-sentence TTS playback controller:
 * 1. Local/OpenAI-compatible neural HTTP TTS (Kokoro-FastAPI / Piper / Edge-TTS / OpenAI) with next-sentence pre-fetching & automatic fallback.
 * 2. Android Capacitor native TextToSpeech bridge (NativeTtsPlugin).
 * 3. Browser Web Speech API with Chromium keep-alive.
 * Uses a monotonic generation token to avoid stale callbacks across skips/stops.
 */
export class TTSEngine {
  private generation = 0;
  private sentences: string[] = [];
  private currentIndex = 0;
  private isActive = false;
  private currentOptions: TTSSpeakOptions | null = null;
  private fallbackTimer: number | null = null;
  private keepAliveTimer: number | null = null;
  private nativeListenersAttached = false;
  private nativeHandles: PluginListenerHandle[] = [];
  private activeUtteranceId = '';

  // Neural HTTP TTS audio element + 1-sentence prefetch cache
  private httpAudio: HTMLAudioElement | null = null;
  private httpObjectUrl: string | null = null;
  private httpAbort: AbortController | null = null;
  private prefetchedIndex = -1;
  private prefetchedBlob: Blob | null = null;

  static isSupported(): boolean {
    if (isAndroidNativeTtsAvailable()) return true;
    return (
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      'SpeechSynthesisUtterance' in window
    );
  }

  static getVoices(): TTSVoiceOption[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    return window.speechSynthesis.getVoices().map((v) => ({
      voiceURI: v.voiceURI,
      name: v.name,
      lang: v.lang,
      localService: v.localService,
    }));
  }

  static async loadVoicesAsync(): Promise<TTSVoiceOption[]> {
    if (isAndroidNativeTtsAvailable()) {
      try {
        const res = await NativeTts.getVoices();
        return res.voices ?? [];
      } catch {
        return [];
      }
    }
    return TTSEngine.getVoices();
  }

  private async ensureNativeListeners(): Promise<void> {
    if (this.nativeListenersAttached || !isAndroidNativeTtsAvailable()) return;
    this.nativeListenersAttached = true;

    const doneHandle = await NativeTts.addListener('utteranceDone', ({ utteranceId }) => {
      if (!this.isActive || utteranceId !== this.activeUtteranceId) return;
      const gen = this.generation;
      this.currentIndex++;
      this.speakCurrent(gen);
    });

    const errHandle = await NativeTts.addListener('utteranceError', ({ utteranceId, error }) => {
      if (!this.isActive) return;
      if (utteranceId && utteranceId !== this.activeUtteranceId) return;
      this.isActive = false;
      this.currentOptions?.onError(
        `Android 系统语音朗读异常（${error}），请确认系统设置中已启用语音合成（TTS）引擎。`
      );
    });

    this.nativeHandles.push(doneHandle, errHandle);
  }

  private pickVoice(lang: string, voiceURI?: string): SpeechSynthesisVoice | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    if (voices.length === 0) return null;

    if (voiceURI) {
      const exact = voices.find((v) => v.voiceURI === voiceURI);
      if (exact) return exact;
    }

    const best = pickBestNaturalSystemVoice(
      voices.map((v) => ({
        voiceURI: v.voiceURI,
        name: v.name,
        lang: v.lang,
        localService: v.localService,
      })),
      lang
    );
    if (best) {
      const found = voices.find((v) => v.voiceURI === best.voiceURI);
      if (found) return found;
    }
    return voices[0];
  }

  private startKeepAlive(): void {
    this.stopKeepAlive();
    if (isAndroidNativeTtsAvailable()) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    this.keepAliveTimer = window.setInterval(() => {
      if (!this.isActive) return;
      try {
        if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
      } catch {
        // ignore browser-specific quirks
      }
    }, 10000);
  }

  private stopKeepAlive(): void {
    if (this.keepAliveTimer !== null) {
      window.clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
  }

  private stopHttpAudio(): void {
    if (this.httpAbort) {
      this.httpAbort.abort();
      this.httpAbort = null;
    }
    if (this.httpAudio) {
      this.httpAudio.pause();
      this.httpAudio.src = '';
      this.httpAudio = null;
    }
    if (this.httpObjectUrl) {
      URL.revokeObjectURL(this.httpObjectUrl);
      this.httpObjectUrl = null;
    }
    this.prefetchedIndex = -1;
    this.prefetchedBlob = null;
  }

  start(sentences: string[], startIndex: number, options: TTSSpeakOptions): void {
    this.stop();
    if (sentences.length === 0) {
      options.onError('当前章节没有可供朗读的文本内容。');
      return;
    }

    this.sentences = sentences;
    this.currentIndex = Math.max(0, Math.min(startIndex, sentences.length - 1));
    this.currentOptions = options;
    this.isActive = true;
    this.startKeepAlive();
    const gen = ++this.generation;
    this.speakCurrent(gen);
  }

  updateParams(
    params: Partial<
      Pick<TTSSpeakOptions, 'rate' | 'pitch' | 'volume' | 'voiceURI' | 'engineId' | 'ttsConfig'>
    >
  ): void {
    if (!this.currentOptions) return;
    this.currentOptions = { ...this.currentOptions, ...params };
    if (this.isActive) {
      const idx = this.currentIndex;
      const opts = this.currentOptions;
      this.start(this.sentences, idx, opts);
    }
  }

  stop(): void {
    this.generation++;
    this.isActive = false;
    this.activeUtteranceId = '';
    this.stopKeepAlive();
    this.stopHttpAudio();
    if (this.fallbackTimer !== null) {
      window.clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (isAndroidNativeTtsAvailable()) {
      void NativeTts.stop().catch(() => {});
      return;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  dispose(): void {
    this.stop();
    this.nativeHandles.forEach((h) => void h.remove());
    this.nativeHandles = [];
    this.nativeListenersAttached = false;
  }

  private speakViaNeuralStream(
    gen: number,
    sentence: string,
    opts: TTSSpeakOptions,
    engine: 'desktop-neural' | 'openai-compat'
  ): void {
    const config = opts.ttsConfig;
    if (!config) {
      this.speakViaSystemEngine(gen, sentence, opts);
      return;
    }
    if (engine === 'openai-compat' && !config.compatBaseUrl.trim()) {
      this.speakViaSystemEngine(gen, sentence, opts);
      return;
    }
    if (engine === 'desktop-neural' && !isTauriDesktop()) {
      this.speakViaSystemEngine(gen, sentence, opts);
      return;
    }

    const adapter = engine === 'desktop-neural' ? desktopNeuralTtsAdapter : openAICompatibleTtsAdapter;
    const defaultVoice =
      engine === 'desktop-neural'
        ? config.desktopNeuralVoice || 'zh-CN-XiaoxiaoNeural'
        : config.compatDefaultVoice;

    const abort = new AbortController();
    this.httpAbort = abort;

    const loadBlob = async (): Promise<Blob> => {
      if (this.prefetchedIndex === this.currentIndex && this.prefetchedBlob) {
        const cached = this.prefetchedBlob;
        this.prefetchedIndex = -1;
        this.prefetchedBlob = null;
        return cached;
      }
      return adapter.synthesizeAudio!(
        sentence,
        {
          voiceId: opts.voiceURI || defaultVoice,
          lang: opts.lang || 'zh-CN',
          rate: opts.rate,
          emotion: opts.emotion,
          format: 'mp3',
        },
        config,
        abort.signal
      );
    };

    void loadBlob()
      .then((blob) => {
        if (!this.isActive || gen !== this.generation) return;

        // Quietly prefetch next sentence in parallel
        const nextIdx = this.currentIndex + 1;
        if (nextIdx < this.sentences.length) {
          void adapter
            .synthesizeAudio!(
              this.sentences[nextIdx],
              {
                voiceId: opts.voiceURI || defaultVoice,
                lang: opts.lang || 'zh-CN',
                rate: opts.rate,
                emotion: opts.emotion,
                format: 'mp3',
              },
              config,
              abort.signal
            )
            .then((nextBlob) => {
              if (gen === this.generation && this.isActive) {
                this.prefetchedIndex = nextIdx;
                this.prefetchedBlob = nextBlob;
              }
            })
            .catch(() => {});
        }

        if (this.httpObjectUrl) URL.revokeObjectURL(this.httpObjectUrl);
        const objUrl = URL.createObjectURL(blob);
        this.httpObjectUrl = objUrl;
        const audio = new Audio(objUrl);
        audio.volume = Math.max(0, Math.min(1, opts.volume));
        this.httpAudio = audio;

        audio.onended = () => {
          if (!this.isActive || gen !== this.generation) return;
          this.currentIndex++;
          this.speakCurrent(gen);
        };
        audio.onerror = () => {
          if (!this.isActive || gen !== this.generation) return;
          opts.onEngineFallback?.('神经语音音频解码失败，已自动切回系统备用语音');
          this.speakViaSystemEngine(gen, sentence, opts);
        };
        void audio.play().catch(() => {
          if (!this.isActive || gen !== this.generation) return;
          opts.onEngineFallback?.('浏览器阻止了神经语音自动播放，已切回系统语音');
          this.speakViaSystemEngine(gen, sentence, opts);
        });
      })
      .catch((err) => {
        if (!this.isActive || gen !== this.generation) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        // Seamless automatic fallback to system voice!
        const reason = err instanceof Error ? err.message : '本地神经语音服务不可达';
        if (this.currentOptions) {
          this.currentOptions = { ...this.currentOptions, engineId: 'browser-web-speech' };
        }
        opts.onEngineFallback?.(`${reason}，已自动切换至系统备用语音继续朗读`);
        this.speakViaSystemEngine(gen, sentence, opts);
      });
  }

  private speakViaSystemEngine(gen: number, sentence: string, opts: TTSSpeakOptions): void {
    // Path 1: Android native Capacitor TextToSpeech bridge
    if (isAndroidNativeTtsAvailable()) {
      const uttId = `es_${gen}_${this.currentIndex}`;
      this.activeUtteranceId = uttId;
      void this.ensureNativeListeners()
        .then(() => {
          if (gen !== this.generation || !this.isActive) return;
          return NativeTts.speak({
            text: sentence,
            lang: opts.lang || 'zh-CN',
            rate: Math.max(0.5, Math.min(2.5, opts.rate)),
            pitch: Math.max(0.5, Math.min(1.8, opts.pitch)),
            volume: Math.max(0, Math.min(1, opts.volume)),
            voiceURI: opts.voiceURI || '',
            utteranceId: uttId,
          });
        })
        .catch(() => {
          if (gen !== this.generation || !this.isActive) return;
          this.isActive = false;
          opts.onError('调用系统原生语音引擎失败，请确认设备已启用语音合成服务。');
        });
      return;
    }

    // Path 2: Web Speech API (with silent timing fallback if headless/no voices)
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      window.speechSynthesis.getVoices().length === 0
    ) {
      const estimatedMs = Math.max(
        1400,
        Math.round((sentence.length * 140) / Math.max(0.5, opts.rate))
      );
      this.fallbackTimer = window.setTimeout(() => {
        if (gen !== this.generation || !this.isActive) return;
        this.currentIndex++;
        this.speakCurrent(gen);
      }, estimatedMs);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(sentence);
    utterance.lang = opts.lang || 'zh-CN';
    utterance.rate = Math.max(0.5, Math.min(2.5, opts.rate));
    utterance.pitch = Math.max(0.5, Math.min(1.8, opts.pitch));
    utterance.volume = Math.max(0, Math.min(1, opts.volume));

    const voice = this.pickVoice(utterance.lang, opts.voiceURI);
    if (voice) utterance.voice = voice;

    utterance.onend = () => {
      if (gen !== this.generation || !this.isActive) return;
      this.currentIndex++;
      this.speakCurrent(gen);
    };

    utterance.onerror = (event) => {
      if (gen !== this.generation || !this.isActive) return;
      if (event.error === 'interrupted' || event.error === 'canceled') return;
      this.currentIndex++;
      if (this.currentIndex < this.sentences.length) {
        this.speakCurrent(gen);
      } else {
        this.isActive = false;
        this.stopKeepAlive();
        opts.onError(
          `系统语音朗读中断（${event.error}），请尝试在 AI 音色工坊切换其他语音音色。`
        );
      }
    };

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      opts.onError('无法启动浏览器语音合成，请检查浏览器权限或语音包设置。');
      this.isActive = false;
      this.stopKeepAlive();
    }
  }

  private speakCurrent(gen: number): void {
    if (!this.isActive || gen !== this.generation || !this.currentOptions) return;

    if (this.currentIndex >= this.sentences.length) {
      this.isActive = false;
      this.stopKeepAlive();
      this.currentOptions.onChapterComplete();
      return;
    }

    const sentence = this.sentences[this.currentIndex];
    const opts = this.currentOptions;
    opts.onSentenceStart(this.currentIndex);

    if (opts.engineId === 'openai-compat' || opts.engineId === 'desktop-neural') {
      this.speakViaNeuralStream(gen, sentence, opts, opts.engineId);
      return;
    }

    this.speakViaSystemEngine(gen, sentence, opts);
  }
}
