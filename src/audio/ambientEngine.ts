export type AmbientPreset = 'off' | 'rain' | 'fireplace' | 'cafe' | 'whitenoise';

export interface AmbientPrefs {
  preset: AmbientPreset;
  volume: number;
}

export const AMBIENT_PREFS_KEY = 'echoshelf_ambient_v1';

export const DEFAULT_AMBIENT_PREFS: AmbientPrefs = {
  preset: 'off',
  volume: 0.25,
};

export function isAmbientPreset(value: unknown): value is AmbientPreset {
  return (
    value === 'off' ||
    value === 'rain' ||
    value === 'fireplace' ||
    value === 'cafe' ||
    value === 'whitenoise'
  );
}

export function clampAmbientVolume(vol: number): number {
  if (!Number.isFinite(vol)) return DEFAULT_AMBIENT_PREFS.volume;
  return Math.max(0.02, Math.min(0.8, Math.round(vol * 100) / 100));
}

export function loadAmbientPrefs(): AmbientPrefs {
  if (typeof window === 'undefined') return DEFAULT_AMBIENT_PREFS;
  try {
    const raw = localStorage.getItem(AMBIENT_PREFS_KEY);
    if (!raw) return DEFAULT_AMBIENT_PREFS;
    const parsed = JSON.parse(raw) as Partial<AmbientPrefs>;
    return {
      preset: isAmbientPreset(parsed.preset) ? parsed.preset : DEFAULT_AMBIENT_PREFS.preset,
      volume: clampAmbientVolume(parsed.volume ?? DEFAULT_AMBIENT_PREFS.volume),
    };
  } catch {
    return DEFAULT_AMBIENT_PREFS;
  }
}

export function saveAmbientPrefs(prefs: AmbientPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      AMBIENT_PREFS_KEY,
      JSON.stringify({
        preset: isAmbientPreset(prefs.preset) ? prefs.preset : 'off',
        volume: clampAmbientVolume(prefs.volume),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Generates a seamless 4-second procedural noise buffer tailored per ambient preset.
 * Pure Web Audio synthesis: zero external files, zero network calls, zero copyright risk.
 */
function buildNoiseBuffer(ctx: AudioContext, preset: Exclude<AmbientPreset, 'off'>): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const length = sampleRate * 4;
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let lastBrown = 0;

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (preset === 'fireplace') {
        lastBrown = (lastBrown + 0.02 * white) / 1.02;
        const crackle = Math.random() > 0.9994 ? (Math.random() * 2 - 1) * 0.45 : 0;
        data[i] = Math.max(-1, Math.min(1, lastBrown * 3.2 + crackle));
      } else {
        // Paul Kellet's pink-noise filter approximation
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;

        if (preset === 'rain') {
          const drop = Math.random() > 0.9991 ? (Math.random() * 2 - 1) * 0.18 : 0;
          data[i] = Math.max(-1, Math.min(1, pink * 0.95 + drop));
        } else if (preset === 'cafe') {
          // Gentle slow envelope modulation to emulate soft background room ambience
          const mod = 0.78 + 0.22 * Math.sin((i / sampleRate) * (ch === 0 ? 1.1 : 1.45));
          data[i] = Math.max(-1, Math.min(1, pink * mod * 0.9));
        } else {
          data[i] = Math.max(-1, Math.min(1, pink * 0.85));
        }
      }
    }

    // Cross-fade the final 4096 samples with the start for click-free looping
    const fadeSamples = Math.min(4096, Math.floor(length / 8));
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const tailIdx = length - fadeSamples + i;
      data[tailIdx] = data[tailIdx] * (1 - t) + data[i] * t;
    }
  }
  return buffer;
}

class AmbientSoundscapeEngine {
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;
  private currentPreset: AmbientPreset = 'off';
  private currentVolume = DEFAULT_AMBIENT_PREFS.volume;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      this.ctx = new AudioCtx();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tearDownNodes(): void {
    try {
      this.source?.stop();
    } catch {
      // ignore
    }
    try {
      this.source?.disconnect();
      this.filter?.disconnect();
      this.gain?.disconnect();
    } catch {
      // ignore
    }
    this.source = null;
    this.filter = null;
    this.gain = null;
  }

  start(preset: AmbientPreset, volume?: number): void {
    const nextVol = clampAmbientVolume(volume ?? this.currentVolume);
    this.currentVolume = nextVol;

    if (preset === 'off') {
      this.stop();
      return;
    }

    const ctx = this.ensureContext();
    this.currentPreset = preset;
    if (!ctx) return;

    this.tearDownNodes();

    try {
      const source = ctx.createBufferSource();
      source.buffer = buildNoiseBuffer(ctx, preset);
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      if (preset === 'rain') {
        filter.type = 'bandpass';
        filter.frequency.value = 1150;
        filter.Q.value = 0.65;
      } else if (preset === 'fireplace') {
        filter.type = 'lowpass';
        filter.frequency.value = 460;
        filter.Q.value = 0.8;
      } else if (preset === 'cafe') {
        filter.type = 'bandpass';
        filter.frequency.value = 680;
        filter.Q.value = 0.9;
      } else {
        filter.type = 'lowpass';
        filter.frequency.value = 1800;
        filter.Q.value = 0.5;
      }

      const gain = ctx.createGain();
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(nextVol * 0.55, now + 0.35);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();

      this.source = source;
      this.filter = filter;
      this.gain = gain;
    } catch {
      this.tearDownNodes();
    }
  }

  setVolume(volume: number): void {
    this.currentVolume = clampAmbientVolume(volume);
    if (this.gain && this.ctx) {
      try {
        const now = this.ctx.currentTime;
        this.gain.gain.cancelScheduledValues(now);
        this.gain.gain.setTargetAtTime(this.currentVolume * 0.55, now, 0.08);
      } catch {
        // ignore
      }
    }
  }

  stop(): void {
    this.currentPreset = 'off';
    if (this.gain && this.ctx) {
      try {
        const now = this.ctx.currentTime;
        this.gain.gain.cancelScheduledValues(now);
        this.gain.gain.linearRampToValueAtTime(0.0001, now + 0.2);
        const src = this.source;
        const flt = this.filter;
        const gn = this.gain;
        this.source = null;
        this.filter = null;
        this.gain = null;
        window.setTimeout(() => {
          try {
            src?.stop();
            src?.disconnect();
            flt?.disconnect();
            gn?.disconnect();
          } catch {
            // ignore
          }
        }, 230);
        return;
      } catch {
        // fall through to immediate teardown
      }
    }
    this.tearDownNodes();
  }

  getState(): AmbientPrefs {
    return {
      preset: this.currentPreset,
      volume: this.currentVolume,
    };
  }
}

export const ambientEngine = new AmbientSoundscapeEngine();
