import { isCorsSafeAudioSource } from '../player/audioProcessor';

export type MusicEqPreset = 'flat' | 'bass' | 'vocal' | 'theater';

export interface MusicEqGains {
  lowDb: number;
  midDb: number;
  highDb: number;
}

export const MUSIC_EQ_ORDER: readonly MusicEqPreset[] = ['flat', 'bass', 'vocal', 'theater'];

const EQ_GAIN_MAP: Record<MusicEqPreset, MusicEqGains> = {
  flat: { lowDb: 0, midDb: 0, highDb: 0 },
  bass: { lowDb: 5, midDb: -1, highDb: 1 },
  vocal: { lowDb: -1.5, midDb: 4, highDb: 2 },
  theater: { lowDb: 3.5, midDb: -1.5, highDb: 4 },
};

export function isMusicEqPreset(value: unknown): value is MusicEqPreset {
  return value === 'flat' || value === 'bass' || value === 'vocal' || value === 'theater';
}

export function getMusicEqGains(preset: MusicEqPreset): MusicEqGains {
  return EQ_GAIN_MAP[preset] ?? EQ_GAIN_MAP.flat;
}

export function cycleMusicEqPreset(current: MusicEqPreset): MusicEqPreset {
  const idx = MUSIC_EQ_ORDER.indexOf(current);
  return MUSIC_EQ_ORDER[(idx + 1) % MUSIC_EQ_ORDER.length];
}

/**
 * Lightweight 3-band Web Audio equalizer for EchoShelf's Music Player.
 * Only attaches to CORS-safe audio sources (local blob/asset/same-origin) so
 * remote cross-origin streams without CORS headers are never silently muted.
 */
export class MusicEqProcessor {
  private audioEl: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private low: BiquadFilterNode | null = null;
  private mid: BiquadFilterNode | null = null;
  private high: BiquadFilterNode | null = null;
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

      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 100;

      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1200;
      mid.Q.value = 1.0;

      const high = ctx.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 6500;

      source.connect(low);
      low.connect(mid);
      mid.connect(high);
      high.connect(ctx.destination);

      this.ctx = ctx;
      this.low = low;
      this.mid = mid;
      this.high = high;
      this.attached = true;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Apply a preset. Returns true if Web Audio EQ is actively applied to the current source.
   */
  applyPreset(preset: MusicEqPreset): boolean {
    if (preset === 'flat' && !this.attached) {
      return true;
    }
    if (!this.ensureGraph() || !this.ctx || !this.low || !this.mid || !this.high) {
      return false;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    const { lowDb, midDb, highDb } = getMusicEqGains(preset);
    const now = this.ctx.currentTime;
    this.low.gain.setTargetAtTime(lowDb, now, 0.04);
    this.mid.gain.setTargetAtTime(midDb, now, 0.04);
    this.high.gain.setTargetAtTime(highDb, now, 0.04);
    return true;
  }

  dispose(): void {
    try {
      void this.ctx?.close();
    } catch {
      // Ignore close errors
    }
    this.ctx = null;
    this.low = null;
    this.mid = null;
    this.high = null;
    this.attached = false;
  }
}
