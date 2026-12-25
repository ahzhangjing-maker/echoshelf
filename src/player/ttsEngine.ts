export interface TTSVoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
}

export interface TTSSpeakOptions {
  lang: string;
  rate: number;
  pitch: number;
  volume: number;
  voiceURI?: string;
  onSentenceStart: (index: number) => void;
  onChapterComplete: () => void;
  onError: (message: string) => void;
}

/**
 * Robust Web Speech API sentence-by-sentence TTS playback controller.
 * - Uses a monotonic generation token to avoid stale callbacks across skips/stops.
 * - Includes a lightweight Chrome speechSynthesis keep-alive ticker to mitigate
 *   Chromium's known ~15s silent stall bug on long utterances.
 */
export class TTSEngine {
  private generation = 0;
  private sentences: string[] = [];
  private currentIndex = 0;
  private isActive = false;
  private currentOptions: TTSSpeakOptions | null = null;
  private fallbackTimer: number | null = null;
  private keepAliveTimer: number | null = null;

  static isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      'SpeechSynthesisUtterance' in window
    );
  }

  static getVoices(): TTSVoiceOption[] {
    if (!TTSEngine.isSupported()) return [];
    return window.speechSynthesis.getVoices().map((v) => ({
      voiceURI: v.voiceURI,
      name: v.name,
      lang: v.lang,
      localService: v.localService,
    }));
  }

  private pickVoice(lang: string, voiceURI?: string): SpeechSynthesisVoice | null {
    if (!TTSEngine.isSupported()) return null;
    const voices = window.speechSynthesis.getVoices();
    if (voices.length === 0) return null;

    if (voiceURI) {
      const exact = voices.find((v) => v.voiceURI === voiceURI);
      if (exact) return exact;
    }

    const prefix = lang.toLowerCase().slice(0, 2);
    const matching = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
    if (matching.length > 0) {
      const preferred =
        matching.find((v) =>
          /natural|premium|enhanced|tingting|xiaoxiao|samantha|google/i.test(v.name)
        ) ||
        matching.find((v) => v.localService) ||
        matching[0];
      return preferred;
    }
    return voices[0];
  }

  private startKeepAlive(): void {
    this.stopKeepAlive();
    if (!TTSEngine.isSupported()) return;
    // Periodically nudge Chromium speechSynthesis so long passages never silently freeze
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
    params: Partial<Pick<TTSSpeakOptions, 'rate' | 'pitch' | 'volume' | 'voiceURI'>>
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
    this.stopKeepAlive();
    if (this.fallbackTimer !== null) {
      window.clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (TTSEngine.isSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore cancel errors in restricted environments
      }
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

    // Graceful simulation fallback if browser lacks Web Speech voices (e.g. headless browser)
    if (!TTSEngine.isSupported() || window.speechSynthesis.getVoices().length === 0) {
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
          `系统语音朗读中断（${event.error}），请尝试在播放器中切换其他语音音色。`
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
}
