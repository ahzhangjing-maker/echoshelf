/**
 * Pure Web Audio API procedural ambient soundscape generator for Radio Drama mode.
 * 100% offline, zero external audio files, zero copyright risk.
 */

export type AmbientPresetId = 'off' | 'rain' | 'fireplace' | 'night-wind' | 'tranquil';

export const AMBIENT_PRESETS: { id: AmbientPresetId; label: string; desc: string }[] = [
  { id: 'off', label: '关闭音效', desc: '纯人声演绎' },
  { id: 'rain', label: '窗外细雨', desc: '柔和粉噪雨声' },
  { id: 'fireplace', label: '炉火暖声', desc: '低频暖意微鸣' },
  { id: 'night-wind', label: '山谷夜风', desc: '轻缓起伏微风' },
  { id: 'tranquil', label: '静谧氛围', desc: '极轻和声铺底' },
];

export class AmbientSoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeNodes: AudioNode[] = [];
  private currentPreset: AmbientPresetId = 'off';
  private volume = 0.22;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds = 3, color: 'pink' | 'brown' = 'pink'): AudioBuffer {
    const length = ctx.sampleRate * seconds;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    if (color === 'brown') {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 2.8;
      }
    } else {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
        b6 = white * 0.115926;
      }
    }
    return buffer;
  }

  start(preset: AmbientPresetId, volume = this.volume): void {
    this.stop();
    this.currentPreset = preset;
    this.volume = Math.max(0, Math.min(0.6, volume));
    if (preset === 'off') return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(Math.max(0.002, this.volume), ctx.currentTime + 0.6);
    master.connect(ctx.destination);
    this.masterGain = master;

    if (preset === 'rain') {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, 4, 'pink');
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1100;
      filter.Q.value = 0.65;

      src.connect(filter);
      filter.connect(master);
      src.start();
      this.activeNodes.push(src, filter, master);
    } else if (preset === 'fireplace') {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, 4, 'brown');
      src.loop = true;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 280;

      src.connect(lowpass);
      lowpass.connect(master);
      src.start();
      this.activeNodes.push(src, lowpass, master);
    } else if (preset === 'night-wind') {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, 4, 'pink');
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 420;
      filter.Q.value = 2.4;

      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.14;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 180;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      src.connect(filter);
      filter.connect(master);
      src.start();
      lfo.start();
      this.activeNodes.push(src, filter, lfo, lfoGain, master);
    } else if (preset === 'tranquil') {
      const freqs = [174.61, 220.0, 261.63]; // Soft F3-A3-C4 warm chord
      for (const f of freqs) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = f;
        const g = ctx.createGain();
        g.gain.value = 0.08;
        osc.connect(g);
        g.connect(master);
        osc.start();
        this.activeNodes.push(osc, g);
      }
      this.activeNodes.push(master);
    }
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(0.6, vol));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(Math.max(0.001, this.volume), this.ctx.currentTime, 0.15);
    }
  }

  stop(): void {
    for (const node of this.activeNodes) {
      try {
        if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
          (node as AudioScheduledSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // ignore already stopped nodes
      }
    }
    this.activeNodes = [];
    this.masterGain = null;
    this.currentPreset = 'off';
  }

  getPreset(): AmbientPresetId {
    return this.currentPreset;
  }

  dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
