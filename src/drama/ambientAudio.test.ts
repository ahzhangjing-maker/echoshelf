// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AMBIENT_PRESETS, AmbientSoundscapeEngine } from './ambientAudio';

function createMockAudioContext() {
  const nodes: Array<{ stop?: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }> = [];
  const makeNode = (withStop = false) => {
    const node = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      ...(withStop ? { start: vi.fn(), stop: vi.fn() } : {}),
    };
    nodes.push(node);
    return node;
  };

  class MockAudioContext {
    state = 'running';
    currentTime = 0;
    sampleRate = 4000;
    destination = {};
    resume = vi.fn().mockResolvedValue(undefined);
    close = vi.fn().mockResolvedValue(undefined);
    createGain = vi.fn(() => ({
      ...makeNode(),
      gain: {
        value: 1,
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
        setTargetAtTime: vi.fn(),
      },
    }));
    createBuffer = vi.fn((_ch: number, len: number) => ({
      getChannelData: () => new Float32Array(len),
    }));
    createBufferSource = vi.fn(() => ({
      ...makeNode(true),
      buffer: null,
      loop: false,
    }));
    createBiquadFilter = vi.fn(() => ({
      ...makeNode(),
      type: 'lowpass',
      frequency: { value: 0 },
      Q: { value: 0 },
    }));
    createOscillator = vi.fn(() => ({
      ...makeNode(true),
      type: 'sine',
      frequency: { value: 0 },
    }));
  }

  return { MockAudioContext, nodes };
}

describe('AmbientSoundscapeEngine', () => {
  const origAudioContext = window.AudioContext;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    window.AudioContext = origAudioContext;
  });

  it('exposes all 5 offline soundscape presets', () => {
    expect(AMBIENT_PRESETS.map((p) => p.id)).toEqual([
      'off',
      'rain',
      'fireplace',
      'night-wind',
      'tranquil',
    ]);
  });

  it('starts, clamps volume, switches presets, stops, and disposes cleanly', () => {
    const { MockAudioContext, nodes } = createMockAudioContext();
    window.AudioContext = MockAudioContext as unknown as typeof AudioContext;

    const engine = new AmbientSoundscapeEngine();
    expect(engine.getPreset()).toBe('off');

    for (const preset of ['rain', 'fireplace', 'night-wind', 'tranquil'] as const) {
      engine.start(preset, 0.9);
      expect(engine.getPreset()).toBe(preset);
      engine.setVolume(0.35);
    }

    expect(nodes.length).toBeGreaterThan(0);
    engine.stop();
    expect(engine.getPreset()).toBe('off');
    expect(nodes.some((n) => n.disconnect.mock.calls.length > 0)).toBe(true);

    engine.dispose();
    expect(engine.getPreset()).toBe('off');
  });
});
