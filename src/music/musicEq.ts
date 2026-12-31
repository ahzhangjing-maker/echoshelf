import { isCorsSafeAudioSource } from '../player/audioProcessor';

export type MusicEqPreset =
  | 'flat'
  | 'bass'
  | 'vocal'
  | 'theater'
  | 'night'
  | 'pop'
  | 'classical'
  | 'custom';

export interface MusicEqGains {
  lowDb: number;
  midDb: number;
  highDb: number;
}

export const EQ_BAND_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;
export const EQ_BAND_LABELS = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'] as const;
export const EQ_MIN_DB = -12;
export const EQ_MAX_DB = 12;

export const MUSIC_EQ_ORDER: readonly MusicEqPreset[] = ['flat', 'bass', 'vocal', 'theater'];

export const MUSIC_EQ_ALL_PRESETS: readonly MusicEqPreset[] = [
  'flat',
  'bass',
  'vocal',
  'theater',
  'night',
  'pop',
  'classical',
  'custom',
];

const EQ_BAND_PRESET_MAP: Record<Exclude<MusicEqPreset, 'custom'>, readonly number[]> = {
  flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  bass: [5.5, 5, 3.5, 1.5, 0, -1, -0.5, 0.5, 1, 1],
  vocal: [-2, -1.5, -0.5, 1, 2.5, 4, 3.5, 2, 1, 0],
  theater: [4, 3.5, 2, 0, -1.5, -1, 1, 3, 4, 3.5],
  night: [-4, -3, -1, 1, 2, 2.5, 1.5, -1, -3, -4],
  pop: [-1, 1.5, 3, 2, 0, -0.5, 1.5, 3, 2.5, 1.5],
  classical: [2.5, 2, 1, 0, -0.5, 0, 1, 2, 3, 3.5],
};

const EQ_GAIN_MAP: Record<MusicEqPreset, MusicEqGains> = {
  flat: { lowDb: 0, midDb: 0, highDb: 0 },
  bass: { lowDb: 5, midDb: -1, highDb: 1 },
  vocal: { lowDb: -1.5, midDb: 4, highDb: 2 },
  theater: { lowDb: 3.5, midDb: -1.5, highDb: 4 },
  night: { lowDb: -3, midDb: 2, highDb: -3 },
  pop: { lowDb: 2, midDb: 0.5, highDb: 2.5 },
  classical: { lowDb: 2, midDb: 0, highDb: 3 },
  custom: { lowDb: 0, midDb: 0, highDb: 0 },
};

export function clampEqGainDb(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(EQ_MIN_DB, Math.min(EQ_MAX_DB, Math.round(value * 2) / 2));
}

export function normalizeEqBands(bands?: readonly number[] | null): number[] {
  return EQ_BAND_FREQUENCIES.map((_, idx) => clampEqGainDb(bands?.[idx] ?? 0));
}

export function isMusicEqPreset(value: unknown): value is MusicEqPreset {
  return (
    value === 'flat' ||
    value === 'bass' ||
    value === 'vocal' ||
    value === 'theater' ||
    value === 'night' ||
    value === 'pop' ||
    value === 'classical' ||
    value === 'custom'
  );
}

export function getMusicEqGains(preset: MusicEqPreset): MusicEqGains {
  return EQ_GAIN_MAP[preset] ?? EQ_GAIN_MAP.flat;
}

export function getMusicEqBandGains(
  preset: MusicEqPreset,
  customBands?: readonly number[] | null
): number[] {
  if (preset === 'custom') {
    return normalizeEqBands(customBands);
  }
  const curve = EQ_BAND_PRESET_MAP[preset] ?? EQ_BAND_PRESET_MAP.flat;
  return [...curve];
}

export function cycleMusicEqPreset(current: MusicEqPreset): MusicEqPreset {
  const idx = MUSIC_EQ_ORDER.indexOf(current);
  if (idx === -1) return 'flat';
  return MUSIC_EQ_ORDER[(idx + 1) % MUSIC_EQ_ORDER.length];
}

/**
 * 10-band Web Audio graphic equalizer for EchoShelf's Music Player.
 * Only attaches to CORS-safe audio sources (local blob/asset/same-origin) so
 * remote cross-origin streams without CORS headers are never silently muted.
 */
export class MusicEqProcessor {
  private audioEl: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private attached = false;

  attach(audioEl: HTMLAudioElement): void {
    this.audioEl = audioEl;
  }

  private ensureGraph(): boolean {
    if (this.attached) return true;
    if (!this.audioEl || typeof window === 'undefined') return false;
    const origin = window.location ? window.location.origin : undefined;
    if (!isCorsSafeAudioSource(this.audioEl.src, origin)) {
      return false;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(this.audioEl);
      const filters: BiquadFilterNode[] = EQ_BAND_FREQUENCIES.map((freq, idx) => {
        const filter = ctx.createBiquadFilter();
        if (idx === 0) {
          filter.type = 'lowshelf';
        } else if (idx === EQ_BAND_FREQUENCIES.length - 1) {
          filter.type = 'highshelf';
        } else {
          filter.type = 'peaking';
          filter.Q.value = 1.4;
        }
        filter.frequency.value = freq;
        filter.gain.value = 0;
        return filter;
      });

      let prev: AudioNode = source;
      for (const filter of filters) {
        prev.connect(filter);
        prev = filter;
      }
      prev.connect(ctx.destination);

      this.ctx = ctx;
      this.sourceNode = source;
      this.filters = filters;
      this.attached = true;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Apply a 10-band gain array. Returns true if Web Audio EQ is actively applied.
   */
  applyBandGains(bands: readonly number[]): boolean {
    const normalized = normalizeEqBands(bands);
    const isAllZero = normalized.every((g) => Math.abs(g) < 0.05);
    if (isAllZero && !this.attached) {
      return true;
    }
    if (!this.ensureGraph() || !this.ctx || this.filters.length !== EQ_BAND_FREQUENCIES.length) {
      return false;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime;
    for (let i = 0; i < this.filters.length; i++) {
      this.filters[i].gain.setTargetAtTime(normalized[i], now, 0.04);
    }
    return true;
  }

  /**
   * Apply a preset (with optional custom 10-band gains).
   */
  applyPreset(preset: MusicEqPreset, customBands?: readonly number[] | null): boolean {
    return this.applyBandGains(getMusicEqBandGains(preset, customBands));
  }

  dispose(): void {
    try {
      this.sourceNode?.disconnect();
      for (const filter of this.filters) {
        filter.disconnect();
      }
      void this.ctx?.close().catch(() => {});
    } catch {
      // Ignore disconnect/close errors
    }
    this.ctx = null;
    this.sourceNode = null;
    this.filters = [];
    this.attached = false;
  }
}
