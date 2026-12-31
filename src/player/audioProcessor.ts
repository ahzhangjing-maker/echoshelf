/**
 * Real-time Web Audio DSP chain for audiobook playback:
 * 1. Voice Boost: 85Hz high-pass rumble cut + 2.8kHz vocal clarity boost + DynamicsCompressor loudness leveling.
 * 2. Trim Silence: RMS amplitude monitor that smoothly accelerates playback rate through long quiet pauses (>450ms)
 *    and snaps back to user's base playbackRate the instant narration resumes.
 */

export type VoiceEnhancementProfile = 'off' | 'clear' | 'night' | 'commute';

export interface VoiceProfileParams {
  highPassHz: number;
  lowPassHz: number;
  peakHz: number;
  peakGainDb: number;
  compRatio: number;
  compThresholdDb: number;
}

export const VOICE_PROFILE_ORDER: readonly VoiceEnhancementProfile[] = [
  'off',
  'clear',
  'night',
  'commute',
];

export const VOICE_PROFILE_PARAMS: Record<VoiceEnhancementProfile, VoiceProfileParams> = {
  off: {
    highPassHz: 20,
    lowPassHz: 20000,
    peakHz: 2800,
    peakGainDb: 0,
    compRatio: 1.0,
    compThresholdDb: -1,
  },
  clear: {
    highPassHz: 95,
    lowPassHz: 18000,
    peakHz: 2800,
    peakGainDb: 3.8,
    compRatio: 4.5,
    compThresholdDb: -26,
  },
  night: {
    highPassHz: 80,
    lowPassHz: 5800,
    peakHz: 2200,
    peakGainDb: 1.5,
    compRatio: 7.5,
    compThresholdDb: -32,
  },
  commute: {
    highPassHz: 145,
    lowPassHz: 16000,
    peakHz: 2500,
    peakGainDb: 5.2,
    compRatio: 5.5,
    compThresholdDb: -28,
  },
};

export function resolveVoiceProfile(config: Pick<AudioDspConfig, 'voiceBoost' | 'voiceProfile'>): VoiceEnhancementProfile {
  if (config.voiceProfile && config.voiceProfile in VOICE_PROFILE_PARAMS) {
    return config.voiceProfile;
  }
  return config.voiceBoost ? 'clear' : 'off';
}

export interface AudioDspConfig {
  voiceBoost: boolean;
  voiceProfile?: VoiceEnhancementProfile;
  trimSilence: boolean;
  baseRate: number;
  /** Current effective output volume (0..1) used to normalise silence detection */
  volumeScale?: number;
  /** True during sleep fade-out: trimSilence acceleration is suspended */
  fading?: boolean;
}

/**
 * A source is Web Audio safe when it is same-origin or an opaque blob/data URL.
 * Cross-origin HTTP(S) (including a different localhost port) is NOT safe unless served with
 * CORS + crossOrigin="anonymous"; routing it through Web Audio would silently output silence.
 */
export function isCorsSafeAudioSource(src: string, pageOrigin?: string): boolean {
  if (!src) return false;
  if (
    src.startsWith('blob:') ||
    src.startsWith('data:') ||
    src.startsWith('asset:') ||
    src.startsWith('http://asset.localhost') ||
    src.startsWith('https://asset.localhost')
  ) {
    return true;
  }
  try {
    const parsed = new URL(src);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return Boolean(pageOrigin) && parsed.origin === pageOrigin;
  } catch {
    return false;
  }
}

/**
 * Decide whether a sampled RMS frame should be treated as silence for trimSilence.
 * Normalises RMS by output volume so quiet playback / fade-out is not misclassified as silence
 * (which previously accelerated narration to 2.1x when volume was low).
 */
export function isTrimSilenceCandidate(
  rms: number,
  volumeScale = 1,
  fading = false
): boolean {
  if (fading) return false;
  const scale = Math.max(0.02, Math.min(1, volumeScale));
  return rms / scale < 0.012;
}

const SILENCE_SAVED_KEY = 'echoshelf_silence_saved_sec_v1';

/**
 * Compute real-time seconds saved during an interval when trimSilence boosts playback rate.
 */
export function computeSilenceSavedDeltaSec(
  intervalSec: number,
  baseRate: number,
  boostedRate: number
): number {
  if (intervalSec <= 0 || baseRate <= 0 || boostedRate <= baseRate) return 0;
  const normalWallSec = (intervalSec * boostedRate) / baseRate;
  return Math.max(0, normalWallSec - intervalSec);
}

export function getTotalSilenceSavedSec(): number {
  if (typeof localStorage === 'undefined') return 0;
  try {
    const raw = Number(localStorage.getItem(SILENCE_SAVED_KEY) ?? '0');
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  } catch {
    return 0;
  }
}

export function recordSilenceSavedSec(deltaSec: number): number {
  if (!Number.isFinite(deltaSec) || deltaSec <= 0) return getTotalSilenceSavedSec();
  const next = Math.round((getTotalSilenceSavedSec() + deltaSec) * 10) / 10;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(SILENCE_SAVED_KEY, String(next));
    } catch {
      // ignore quota errors
    }
  }
  return next;
}

export class AudiobookAudioProcessor {
  private audioEl: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private highPass: BiquadFilterNode | null = null;
  private lowPass: BiquadFilterNode | null = null;
  private voicePeak: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private timeData: Float32Array<ArrayBuffer> | null = null;
  private silenceTimer: number | null = null;

  private config: AudioDspConfig = {
    voiceBoost: false,
    trimSilence: false,
    baseRate: 1.0,
  };
  private attached = false;
  private silentFrames = 0;
  private isSkippingSilence = false;
  private pendingSavedSec = 0;

  /**
   * Check whether it's safe to route an audio src through Web Audio without triggering CORS zero-audio muting.
   */
  static isCorsSafeSource(src: string): boolean {
    return isCorsSafeAudioSource(
      src,
      typeof window !== 'undefined' && window.location ? window.location.origin : undefined
    );
  }

  attach(audioEl: HTMLAudioElement): void {
    this.audioEl = audioEl;
  }

  isAttached(): boolean {
    return this.attached;
  }

  private ensureGraph(): boolean {
    if (this.attached) return true;
    if (!this.audioEl || typeof window === 'undefined') return false;
    if (!AudiobookAudioProcessor.isCorsSafeSource(this.audioEl.src)) {
      return false;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(this.audioEl);

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 85;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 20000;

      const peak = ctx.createBiquadFilter();
      peak.type = 'peaking';
      peak.frequency.value = 2800;
      peak.Q.value = 1.1;
      peak.gain.value = 0;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -24;
      comp.knee.value = 20;
      comp.ratio.value = 4;
      comp.attack.value = 0.006;
      comp.release.value = 0.18;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;

      source.connect(hp);
      hp.connect(lp);
      lp.connect(peak);
      peak.connect(comp);
      comp.connect(analyser);
      analyser.connect(ctx.destination);

      this.ctx = ctx;
      this.sourceNode = source;
      this.highPass = hp;
      this.lowPass = lp;
      this.voicePeak = peak;
      this.compressor = comp;
      this.analyser = analyser;
      this.timeData = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
      this.attached = true;
      return true;
    } catch {
      return false;
    }
  }

  applyConfig(next: AudioDspConfig): void {
    this.config = { ...next };
    const profile = resolveVoiceProfile(next);

    // Only instantiate Web Audio graph once the user actually turns on Voice Enhancement or Trim Silence on a CORS-safe track
    if ((profile !== 'off' || next.trimSilence) && !this.attached) {
      this.ensureGraph();
    }

    // Always resume a suspended context (even when DSP toggles are being turned off), otherwise the
    // graph stays suspended and the audio output goes permanently silent.
    if (this.ctx && this.attached && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    if (this.voicePeak && this.compressor && this.highPass && this.lowPass && this.ctx) {
      const now = this.ctx.currentTime;
      const params = VOICE_PROFILE_PARAMS[profile];
      this.highPass.frequency.setTargetAtTime(params.highPassHz, now, 0.05);
      this.lowPass.frequency.setTargetAtTime(params.lowPassHz, now, 0.05);
      this.voicePeak.frequency.setTargetAtTime(params.peakHz, now, 0.05);
      this.voicePeak.gain.setTargetAtTime(params.peakGainDb, now, 0.05);
      this.compressor.ratio.setTargetAtTime(params.compRatio, now, 0.05);
      this.compressor.threshold.setTargetAtTime(params.compThresholdDb, now, 0.05);
    }

    if (next.trimSilence && this.attached) {
      this.startSilenceMonitor();
    } else {
      this.stopSilenceMonitor();
    }
  }

  private startSilenceMonitor(): void {
    if (this.silenceTimer !== null) return;
    this.silentFrames = 0;
    this.isSkippingSilence = false;

    this.silenceTimer = window.setInterval(() => {
      const audio = this.audioEl;
      if (!audio || audio.paused || !this.analyser || !this.timeData || !this.config.trimSilence) {
        if (this.isSkippingSilence && audio) {
          audio.playbackRate = this.config.baseRate;
          this.isSkippingSilence = false;
        }
        return;
      }

      this.analyser.getFloatTimeDomainData(this.timeData);
      let sumSq = 0;
      for (let i = 0; i < this.timeData.length; i++) {
        sumSq += this.timeData[i] * this.timeData[i];
      }
      const rms = Math.sqrt(sumSq / this.timeData.length);

      // Threshold ~ -38 dBFS (normalised by current volume; never accelerate during sleep fade-out)
      if (
        isTrimSilenceCandidate(
          rms,
          this.config.volumeScale ?? 1,
          Boolean(this.config.fading)
        )
      ) {
        this.silentFrames++;
        // ~480ms continuous silence (6 * 80ms) -> smoothly accelerate through pause
        if (this.silentFrames >= 6 && !this.isSkippingSilence) {
          this.isSkippingSilence = true;
          audio.playbackRate = Math.min(3.5, Math.round(this.config.baseRate * 2.1 * 100) / 100);
        }
        if (this.isSkippingSilence) {
          this.pendingSavedSec += computeSilenceSavedDeltaSec(
            0.08,
            this.config.baseRate,
            audio.playbackRate
          );
          if (this.pendingSavedSec >= 1) {
            recordSilenceSavedSec(this.pendingSavedSec);
            this.pendingSavedSec = 0;
          }
        }
      } else {
        this.silentFrames = 0;
        if (this.isSkippingSilence) {
          this.isSkippingSilence = false;
          audio.playbackRate = this.config.baseRate;
          if (this.pendingSavedSec >= 0.2) {
            recordSilenceSavedSec(this.pendingSavedSec);
            this.pendingSavedSec = 0;
          }
        }
      }
    }, 80);
  }

  private stopSilenceMonitor(): void {
    if (this.silenceTimer !== null) {
      window.clearInterval(this.silenceTimer);
      this.silenceTimer = null;
    }
    if (this.pendingSavedSec >= 0.2) {
      recordSilenceSavedSec(this.pendingSavedSec);
      this.pendingSavedSec = 0;
    }
    this.silentFrames = 0;
    if (this.isSkippingSilence && this.audioEl) {
      this.audioEl.playbackRate = this.config.baseRate;
      this.isSkippingSilence = false;
    }
  }

  dispose(): void {
    this.stopSilenceMonitor();
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // ignore
      }
    }
    this.sourceNode = null;
    this.highPass = null;
    this.lowPass = null;
    this.voicePeak = null;
    this.compressor = null;
    this.analyser = null;
    this.timeData = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.attached = false;
  }
}
