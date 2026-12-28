import { describe, expect, it } from 'vitest';
import { isCorsSafeAudioSource, isTrimSilenceCandidate } from './audioProcessor';

describe('AudioProcessor safety helpers (P1-11)', () => {
  it('treats only same-origin / blob / data / asset sources as Web Audio safe', () => {
    expect(isCorsSafeAudioSource('blob:https://app.example/1')).toBe(true);
    expect(isCorsSafeAudioSource('data:audio/mp3;base64,AAA')).toBe(true);
    expect(isCorsSafeAudioSource('asset://localhost/file.mp3')).toBe(true);
    expect(isCorsSafeAudioSource('http://asset.localhost/file.mp3')).toBe(true);

    expect(isCorsSafeAudioSource('http://localhost:5173/a.mp3', 'http://localhost:5173')).toBe(
      true
    );
    // Different port on localhost is cross-origin -> must not be routed through Web Audio.
    expect(isCorsSafeAudioSource('http://127.0.0.1:8880/a.mp3', 'http://localhost:5173')).toBe(
      false
    );
    expect(isCorsSafeAudioSource('https://cdn.example.com/a.mp3', 'https://app.example')).toBe(
      false
    );
    expect(isCorsSafeAudioSource('http://localhost.evil.com/a.mp3', 'http://localhost:5173')).toBe(
      false
    );
    expect(isCorsSafeAudioSource('http://localhost:5173/a.mp3')).toBe(false);
  });

  it('does not treat low-volume or sleep-fading playback as silence', () => {
    // Normal speech at low output volume: raw RMS is small but normalised RMS is above threshold.
    expect(isTrimSilenceCandidate(0.003, 0.2, false)).toBe(false);
    expect(isTrimSilenceCandidate(0.003, 1, false)).toBe(true);
    // Sleep fade-out never accelerates narration.
    expect(isTrimSilenceCandidate(0.003, 1, true)).toBe(false);
    expect(isTrimSilenceCandidate(0.0005, 0.2, false)).toBe(true);
  });
});
