import type { PluginListenerHandle } from '@capacitor/core';
import type { TTSEngineConfig, TTSEngineId } from '../types/book';
import { isAndroidNativeTtsAvailable, NativeTts } from './nativeTts';
import { resolveNeuralFallbackEngine } from '../tts/engineRouting';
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
const ZH_CN_LANG_RE = /zh[-_]?cn/i;
const NATURAL_VOICE_RE = /online\s*\(natural\)|natural|neural/i;
const PREMIUM_VOICE_RE = /premium|enhanced|siri/i;
const QUALITY_VOICE_RE =
  /xiaoxiao|yunxi|yunjian|xiaoyi|yunyang|tingting|ting-ting|meijia|sinji|samantha|ava|daniel|google/i;
const LOW_QUALITY_VOICE_RE =
  /compact|espeak|robot|novelty|albert|bad news|bahh|bells|boing|bubbles|cellos|trinoids|whisper|zarvox/i;

export function scoreNaturalVoice(v: TTSVoiceOption, langPrefix = 'zh'): number {
  let score = 0;
  const name = v.name || '';
  const lang = (v.lang || '').toLowerCase();
  const prefix = langPrefix.toLowerCase().slice(0, 2);

  if (lang.startsWith(prefix)) score += 35;
  if (prefix === 'zh' && ZH_CN_LANG_RE.test(lang)) score += 12;

  if (NATURAL_VOICE_RE.test(name)) score += 100;
  else if (PREMIUM_VOICE_RE.test(name)) score += 75;
  else if (QUALITY_VOICE_RE.test(name)) score += 45;

  if (v.localService) score += 8;
  if (LOW_QUALITY_VOICE_RE.test(name)) score -= 40;
  return score;
}

export function pickBestNaturalSystemVoice<T extends TTSVoiceOption>(
  voices: readonly T[],
  langPrefix = 'zh'
): T | null {
  if (voices.length === 0) return null;
  const prefix = langPrefix.toLowerCase().slice(0, 2);
  let bestMatch: T | null = null;
  let bestMatchScore = -Infinity;
  let bestAny: T = voices[0];
  let bestAnyScore = -Infinity;

  for (let i = 0; i < voices.length; i++) {
    const v = voices[i];
    const s = scoreNaturalVoice(v, langPrefix);
    if (v.lang.toLowerCase().startsWith(prefix)) {
      if (s > bestMatchScore) {
        bestMatch = v;
        bestMatchScore = s;
      }
    } else if (bestMatch === null && s > bestAnyScore) {
      bestAny = v;
      bestAnyScore = s;
    }
  }
  return bestMatch ?? bestAny;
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
  private nativeHandles: PluginListenerHandle[] = [];
  private activeUtteranceId = '';

  // Neural HTTP TTS audio element + 1-sentence prefetch cache
  private httpAudio: HTMLAudioElement | null = null;
  private httpObjectUrl: string | null = null;
  private httpAbort: AbortController | null = null;
  private prefetchAbort: AbortController | null = null;
  private prefetchedIndex = -1;
  private prefetchedBlob: Blob | null = null;
  /** Keeps the current SpeechSynthesisUtterance alive (prevents GC dropping onend in Chrome). */
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private nativeListenersPromise: Promise<void> | null = null;
  private adaptersPromise: Promise<typeof import('../tts/adapters')> | null = null;
  private cachedVoiceKey = '';
  private cachedVoice: SpeechSynthesisVoice | null = null;
  /** Runtime output volume multiplier (0..1) for sleep fade-out applied to all TTS output. */
  private runtimeVolumeScale = 1;
  private currentAudioBaseVolume = 1;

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

  private ensureNativeListeners(): Promise<void> {
    if (!isAndroidNativeTtsAvailable()) return Promise.resolve();
    if (this.nativeListenersPromise) return this.nativeListenersPromise;
    this.nativeListenersPromise = (async () => {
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
    })().catch((err) => {
      this.nativeListenersPromise = null;
      throw err;
    });
    return this.nativeListenersPromise;
  }

  private pickVoice(lang: string, voiceURI?: string): SpeechSynthesisVoice | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    if (voices.length === 0) return null;

    const cacheKey = `${lang}|${voiceURI ?? ''}|${voices.length}`;
    if (this.cachedVoiceKey === cacheKey && this.cachedVoice) {
      return this.cachedVoice;
    }

    let resolved: SpeechSynthesisVoice | null = null;
    if (voiceURI) {
      resolved = voices.find((v) => v.voiceURI === voiceURI) ?? null;
    }
    if (!resolved) {
      resolved = pickBestNaturalSystemVoice(voices, lang) ?? voices[0];
    }
    this.cachedVoiceKey = cacheKey;
    this.cachedVoice = resolved;
    return resolved;
  }

  private startKeepAlive(): void {
    this.stopKeepAlive();
    if (isAndroidNativeTtsAvailable()) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    this.keepAliveTimer = window.setInterval(() => {
      // Chrome pauses long utterances around ~15s unless pause()+resume() is forced while speaking.
      if (!this.isActive || !this.activeUtterance) return;
      try {
        if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
          window.speechSynthesis.pause();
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
    if (this.prefetchAbort) {
      this.prefetchAbort.abort();
      this.prefetchAbort = null;
    }
    if (this.httpAudio) {
      this.httpAudio.onended = null;
      this.httpAudio.onerror = null;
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

  /** Lightweight runtime volume multiplier (0..1) used by sleep fade-out for TTS output. */
  setRuntimeVolume(scale: number): void {
    this.runtimeVolumeScale = Math.max(0, Math.min(1, scale));
    if (this.httpAudio) {
      this.httpAudio.volume = Math.max(
        0,
        Math.min(1, this.currentAudioBaseVolume * this.runtimeVolumeScale)
      );
    }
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
    const changed = (Object.keys(params) as Array<keyof typeof params>).some(
      (k) => params[k] !== this.currentOptions![k]
    );
    if (!changed) return;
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
    this.activeUtterance = null;
    this.cachedVoiceKey = '';
    this.cachedVoice = null;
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
    this.nativeListenersPromise = null;
  }

  private speakViaNeuralStream(
    gen: number,
    sentence: string,
    opts: TTSSpeakOptions,
    engine: 'desktop-neural' | 'openai-compat',
    triedEngines: Set<'desktop-neural' | 'openai-compat'> = new Set()
  ): void {
    const config = opts.ttsConfig;
    if (!config) {
      this.speakViaSystemEngine(gen, sentence, opts);
      return;
    }
    triedEngines.add(engine);
    if (engine === 'openai-compat' && !config.compatBaseUrl.trim()) {
      this.fallBackFromNeural(gen, sentence, opts, engine, config, triedEngines, '未配置兼容语音服务地址');
      return;
    }
    if (engine === 'desktop-neural' && !isTauriDesktop()) {
      this.fallBackFromNeural(gen, sentence, opts, engine, config, triedEngines, '桌面内置神经语音不可用');
      return;
    }

    const defaultVoice =
      engine === 'desktop-neural'
        ? config.desktopNeuralVoice || 'zh-CN-XiaoxiaoNeural'
        : config.compatDefaultVoice;

    // Abort any stale current fetch before starting this sentence.
    this.httpAbort?.abort();
    const abort = new AbortController();
    this.httpAbort = abort;

    const loadAdapterAndBlob = async () => {
      if (!this.adaptersPromise) {
        this.adaptersPromise = import('../tts/adapters');
      }
      const adapters = await this.adaptersPromise;
      const adapter =
        engine === 'desktop-neural'
          ? adapters.desktopNeuralTtsAdapter
          : adapters.openAICompatibleTtsAdapter;
      if (this.prefetchedIndex === this.currentIndex && this.prefetchedBlob) {
        const cached = this.prefetchedBlob;
        this.prefetchedIndex = -1;
        this.prefetchedBlob = null;
        return { adapter, blob: cached };
      }
      const blob = await adapter.synthesizeAudio!(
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
      return { adapter, blob };
    };

    void loadAdapterAndBlob()
      .then(({ adapter, blob }) => {
        if (!this.isActive || gen !== this.generation) return;

        // Quietly prefetch next sentence in parallel with its own AbortController.
        const nextIdx = this.currentIndex + 1;
        if (nextIdx < this.sentences.length) {
          if (this.prefetchAbort) this.prefetchAbort.abort();
          const prefetchCtl = new AbortController();
          this.prefetchAbort = prefetchCtl;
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
              prefetchCtl.signal
            )
            .then((nextBlob) => {
              if (this.prefetchAbort === prefetchCtl) this.prefetchAbort = null;
              // Guard against stale prefetched results polluting the cache.
              if (
                gen === this.generation &&
                this.isActive &&
                nextIdx === this.currentIndex + 1
              ) {
                this.prefetchedIndex = nextIdx;
                this.prefetchedBlob = nextBlob;
              }
            })
            .catch(() => {
              if (this.prefetchAbort === prefetchCtl) this.prefetchAbort = null;
            });
        }

        if (this.httpAudio) {
          this.httpAudio.onended = null;
          this.httpAudio.onerror = null;
          this.httpAudio.pause();
          this.httpAudio.src = '';
          this.httpAudio = null;
        }
        if (this.httpObjectUrl) {
          URL.revokeObjectURL(this.httpObjectUrl);
          this.httpObjectUrl = null;
        }
        const objUrl = URL.createObjectURL(blob);
        this.httpObjectUrl = objUrl;
        const audio = new Audio(objUrl);
        const baseVolume = Math.max(0, Math.min(1, opts.volume));
        this.currentAudioBaseVolume = baseVolume;
        audio.volume = Math.max(0, Math.min(1, baseVolume * this.runtimeVolumeScale));
        this.httpAudio = audio;

        const handlePlaybackFailure = (reason: string) => {
          if (!this.isActive || gen !== this.generation) return;
          this.releaseCurrentHttpAudio();
          this.fallBackFromNeural(
            gen,
            sentence,
            { ...opts, voiceURI: undefined },
            engine,
            config,
            triedEngines,
            reason
          );
        };

        audio.onended = () => {
          if (!this.isActive || gen !== this.generation) return;
          this.currentIndex++;
          this.speakCurrent(gen);
        };
        audio.onerror = () => handlePlaybackFailure('神经语音音频解码失败');
        void audio.play().catch(() => handlePlaybackFailure('浏览器阻止了神经语音自动播放'));
      })
      .catch((err) => {
        if (!this.isActive || gen !== this.generation) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const reason = err instanceof Error ? err.message : '本地神经语音服务不可达';
        this.fallBackFromNeural(
          gen,
          sentence,
          { ...opts, voiceURI: undefined },
          engine,
          config,
          triedEngines,
          reason
        );
      });
  }

  private releaseCurrentHttpAudio(): void {
    if (this.httpAudio) {
      this.httpAudio.onended = null;
      this.httpAudio.onerror = null;
      this.httpAudio.pause();
      this.httpAudio.src = '';
      this.httpAudio = null;
    }
    if (this.httpObjectUrl) {
      URL.revokeObjectURL(this.httpObjectUrl);
      this.httpObjectUrl = null;
    }
    if (this.httpAbort) {
      this.httpAbort.abort();
      this.httpAbort = null;
    }
  }

  private fallBackFromNeural(
    gen: number,
    sentence: string,
    opts: TTSSpeakOptions,
    engine: 'desktop-neural' | 'openai-compat',
    config: TTSEngineConfig,
    triedEngines: Set<'desktop-neural' | 'openai-compat'>,
    reason: string
  ): void {
    // 1) Try the configured fallback engine (e.g. openai-compat <-> desktop-neural) once.
    const nextNeural = resolveNeuralFallbackEngine(engine, config, isTauriDesktop(), triedEngines);
    if (nextNeural) {
      if (this.currentOptions) {
        this.currentOptions = {
          ...this.currentOptions,
          engineId: nextNeural,
          voiceURI: undefined,
        };
      }
      opts.onEngineFallback?.(
        `${reason}，已自动切换至${nextNeural === 'desktop-neural' ? '内置神经语音' : '兼容语音服务'}继续朗读`
      );
      this.speakViaNeuralStream(
        gen,
        sentence,
        { ...opts, engineId: nextNeural, voiceURI: undefined },
        nextNeural,
        triedEngines
      );
      return;
    }

    // 2) Final fallback: system voice (clear engineId + voiceURI so audio isn't misrouted).
    if (this.currentOptions) {
      this.currentOptions = {
        ...this.currentOptions,
        engineId: 'browser-web-speech',
        voiceURI: undefined,
      };
    }
    opts.onEngineFallback?.(`${reason}，已自动切换至系统备用语音继续朗读`);
    this.speakViaSystemEngine(
      gen,
      sentence,
      { ...opts, engineId: 'browser-web-speech', voiceURI: undefined }
    );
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
            volume: Math.max(0, Math.min(1, opts.volume * this.runtimeVolumeScale)),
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
    utterance.volume = Math.max(0, Math.min(1, opts.volume * this.runtimeVolumeScale));
    // Hold a reference so Chrome's GC cannot collect the utterance mid-speech (drops onend).
    this.activeUtterance = utterance;

    const voice = this.pickVoice(utterance.lang, opts.voiceURI);
    if (voice) utterance.voice = voice;

    utterance.onend = () => {
      if (gen !== this.generation || !this.isActive) return;
      if (this.activeUtterance === utterance) this.activeUtterance = null;
      this.currentIndex++;
      this.speakCurrent(gen);
    };

    utterance.onerror = (event) => {
      if (gen !== this.generation || !this.isActive) return;
      if (event.error === 'interrupted' || event.error === 'canceled') return;
      if (this.activeUtterance === utterance) this.activeUtterance = null;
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
      this.stopHttpAudio();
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
